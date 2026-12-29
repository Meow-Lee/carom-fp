import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, resolve, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { createGzip } from 'node:zlib';
import { WebSocketServer } from 'ws';
import { keepBackups } from './backup.ts';
import { NodeDb } from './db-node.ts';
import { Feedback } from './feedback.ts';
import { Hub } from './hub.ts';
import { Players } from './players.ts';
import { Records } from './records.ts';

const ROOT = resolve(import.meta.dirname, '..');
const DIST = join(ROOT, 'dist');
const TYPES: Record<string, string> = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.webmanifest': 'application/manifest+json', '.glb': 'model/gltf-binary' };

// Cloudflare에서는 public/_headers가 같은 일을 한다. 다른 사이트가 이 게임을 자기 화면에 끼워 넣거나, 이 화면에 다른 곳의 코드가 섞이지 않게 한다
export const HEADERS = {
  'content-security-policy': "default-src 'self'; connect-src 'self' ws: wss: blob:; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
};

export interface AppOptions {
  port: number; host: string; dev: boolean; db: string;
  /** 백업을 둘 폴더. 없으면 백업하지 않는다. */
  backups?: string;
  /** 앞단 서버가 접속자의 주소를 적어 주는 헤더. 앞단이 없을 때 쓰면 주소를 속일 수 있다. */
  ipHeader?: string;
  /** 주인 코드의 해시. scripts/owner-code.ts로 만든다 */
  ownerHash?: string;
}
export interface App {
  url: string;
  /** 초대 링크에 쓸 바깥 주소. 정하지 않으면 브라우저가 연 주소를 쓴다. */
  publicUrl: string | null;
  close(): Promise<void>;
}

async function sendFile(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  let path: string;
  try { path = decodeURIComponent(pathname); } catch { res.writeHead(400).end(); return; }
  const file = resolve(DIST, '.' + (path === '/' ? '/index.html' : path));
  const info = file.startsWith(DIST + sep) ? await stat(file).catch(() => null) : null;
  if (!info?.isFile()) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('없는 파일입니다'); return; }
  const tag = `"${info.size.toString(36)}-${Math.round(info.mtimeMs).toString(36)}"`, cache = { etag: tag, 'cache-control': path.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache' };
  if (req.headers['if-none-match'] === tag) { res.writeHead(304, cache).end(); return; }
  const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
  res.writeHead(200, {
    'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
    ...HEADERS, ...cache,
    ...(gzip ? { 'content-encoding': 'gzip', vary: 'accept-encoding' } : {}),
  });
  // 받는 쪽이 중간에 끊는 것은 정상이다
  await (gzip ? pipeline(createReadStream(file), createGzip({ level: 4 }), res) : pipeline(createReadStream(file), res)).catch(() => {});
}

export async function startApp(o: AppOptions): Promise<App> {
  const db = new NodeDb(o.db);
  const stopBackups = o.backups ? keepBackups(db, o.backups) : () => {};
  const hub = new Hub(new Players(db), new Records(db), new Feedback(db), o.ownerHash);
  let page: (req: IncomingMessage, res: ServerResponse) => unknown = (req, res) => sendFile(req, res).catch(e => { console.error(e); res.destroy(); });
  const http = createServer((req, res) => {
    // 배포한 곳에서 서버가 살아 있는지 확인하는 주소
    if (req.url === '/healthz') { res.writeHead(200, { 'content-type': 'text/plain' }).end('ok'); return; }
    page(req, res);
  });
  const address = (req: IncomingMessage) => { const h = o.ipHeader && req.headers[o.ipHeader]; return (typeof h === 'string' && h) || (req.socket.remoteAddress ?? ''); };

  // 경로를 정해 서버에 바로 붙이면 Vite의 새로고침 연결까지 거절하므로 /ws만 골라 받는다
  const wss = new WebSocketServer({ noServer: true, maxPayload: 4096 });
  http.on('upgrade', (req, socket, head) => {
    if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/ws') { if (!o.dev) socket.destroy(); return; }
    const { origin, host } = req.headers;
    if (origin && URL.parse(origin)?.host !== host) { socket.destroy(); return; } // 다른 사이트에서 연 연결
    if (hub.full(address(req))) { socket.end('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n'); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });
  wss.on('connection', (ws, req) => {
    const conn = hub.connect({ send: t => { if (ws.readyState === ws.OPEN) ws.send(t); }, close: c => ws.close(c) }, address(req));
    ws.on('message', (data, binary) => { if (!binary) conn.message(String(data)); });
    ws.on('close', () => conn.close());
    ws.on('error', () => ws.terminate());
  });

  let vite: { close(): Promise<void> } | null = null;
  if (o.dev) {
    const v = await (await import('vite')).createServer({ root: ROOT, server: { middlewareMode: true, ws: { server: http } } });
    vite = v;
    page = (req, res) => v.middlewares(req, res);
  }
  await new Promise<void>((ok, fail) => { http.once('error', fail); http.listen(o.port, o.host, ok); });
  return {
    url: `http://localhost:${(http.address() as AddressInfo).port}/`,
    get publicUrl() { return hub.publicUrl; },
    set publicUrl(url) { hub.publicUrl = url; },
    async close() {
      stopBackups();
      hub.close();
      for (const ws of wss.clients) ws.terminate();
      await vite?.close();
      http.closeAllConnections();
      await new Promise(ok => http.close(ok));
      db.close();
    },
  };
}
