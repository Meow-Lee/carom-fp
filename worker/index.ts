// Cloudflare에서 도는 서버. 화면 파일은 Cloudflare가 dist에서 바로 주고, 여기로는 그 밖의 요청만 온다.
import { DurableObject } from 'cloudflare:workers';
import { Feedback } from '../server/feedback.ts';
import { Hub } from '../server/hub.ts';
import { toGitHub } from '../server/issues.ts';
import { Players } from '../server/players.ts';
import { Records } from '../server/records.ts';
import { CloudDb } from './db.ts';

interface Env {
  CLUB: DurableObjectNamespace<Club>;
  /** 화면을 올려 둔 다른 주소(GitHub Pages) */
  PAGE_ORIGIN: string;
  /** 배포 작업만 아는 열쇠. 배포할 때 함께 올린다 */
  UPDATE_KEY?: string;
  /** 의견을 이슈로 올릴 GitHub 저장소와, 그 저장소의 이슈만 쓸 수 있는 토큰. 토큰은 배포할 때 함께 올린다 */
  FEEDBACK_REPO?: string;
  FEEDBACK_TOKEN?: string;
}

/** 모든 방과 전적을 맡는 하나뿐인 객체. 방은 메모리에만 있어서 새로 배포하면 사라진다. */
export class Club extends DurableObject<Env> {
  private readonly hub: Hub;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    const db = new CloudDb(ctx.storage);
    this.hub = new Hub(new Players(db), new Records(db), new Feedback(db, toGitHub(env.FEEDBACK_TOKEN, env.FEEDBACK_REPO)));
  }

  prepare(): number { return this.hub.prepare(); }

  override fetch(req: Request): Response {
    const ip = req.headers.get('cf-connecting-ip') ?? '';
    if (this.hub.full(ip)) return new Response('접속이 너무 많습니다', { status: 503 });
    const { 0: browser, 1: ws } = new WebSocketPair();
    ws.accept();
    const close = (code?: number) => { try { ws.close(code); } catch { /* 이미 닫혔다 */ } };
    const conn = this.hub.connect({ send: t => { if (ws.readyState === WebSocket.OPEN) ws.send(t); }, close }, ip);
    ws.addEventListener('message', e => { if (typeof e.data === 'string') conn.message(e.data); });
    ws.addEventListener('close', () => { conn.close(); close(); });
    ws.addEventListener('error', () => conn.close());
    return new Response(null, { status: 101, webSocket: browser });
  }
}

const club = (env: Env) => env.CLUB.get(env.CLUB.idFromName('main'), { locationHint: 'apac-ne' });

function allowed(req: Request, key: string | undefined): boolean {
  const text = new TextEncoder(), given = text.encode(req.headers.get('authorization') ?? ''), want = text.encode(`Bearer ${key}`);
  return !!key && given.length === want.length && crypto.subtle.timingSafeEqual(given, want);
}

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (url.pathname === '/prepare-update' && req.method === 'POST') {
      return allowed(req, env.UPDATE_KEY) ? Response.json({ playing: await club(env).prepare() }) : new Response(null, { status: 403 });
    }
    if (url.pathname !== '/ws') return new Response('없는 파일입니다', { status: 404 });
    if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response(null, { status: 426 });
    const origin = req.headers.get('origin');
    if (origin && origin !== env.PAGE_ORIGIN && URL.parse(origin)?.host !== url.host) return new Response(null, { status: 403 }); // 다른 사이트에서 연 연결
    return club(env).fetch(req);
  },
} satisfies ExportedHandler<Env>;
