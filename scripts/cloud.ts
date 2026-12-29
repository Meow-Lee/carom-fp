// Cloudflare와 같은 실행 환경(workerd)을 이 PC에서 켠다. 먼저 빌드되어 있어야 한다.
import { spawn, spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { createServer } from 'node:net';
import type { AddressInfo } from 'node:net';
import { until } from './browser.ts';

/** 임시 폴더를 지운다. 방금 끈 프로그램이 아직 붙잡고 있으면 그대로 둔다. */
export function remove(dir: string): void {
  try { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* 임시 폴더라 남아도 괜찮다 */ }
}

const freePort = () => new Promise<number>(ok => { const s = createServer().listen(0, '127.0.0.1', () => { const { port } = s.address() as AddressInfo; s.close(() => ok(port)); }); });

/** data는 DB를 둘 폴더. 같은 폴더로 다시 켜면 이어진다. port를 주면 같은 주소로 켠다. extra는 wrangler에 더 넘길 값. */
export async function startCloud(data: string, port?: number, extra: string[] = []): Promise<{ url: string; close(): Promise<void> }> {
  port ??= await freePort();
  const url = `http://localhost:${port}/`;
  // 기본값이면 Cloudflare 계정에 접속해 볼 수 있으므로 모두 이 PC에서만 돌린다
  const child = spawn(process.execPath, ['node_modules/wrangler/bin/wrangler.js', 'dev', '--local', '--ip', '127.0.0.1', '--port', String(port), '--inspector-port', '0', '--persist-to', data, '--show-interactive-dev-session=false', ...extra],
    { stdio: ['pipe', 'pipe', 'pipe'], env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' } });
  let log = '';
  for (const s of [child.stdout, child.stderr]) s.on('data', d => { log = (log + d).slice(-5000); });
  const ended = new Promise<void>(ok => child.once('exit', () => ok()));
  const stop = () => {
    process.off('exit', stop);
    // Windows에서는 부모만 끄면 workerd가 남는다
    if (process.platform === 'win32') spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' }); else child.kill('SIGTERM');
  };
  // 검사가 중간에 멈춰도 서버가 남지 않게 한다
  process.on('exit', stop);
  try { await until(async () => (await fetch(url.replace('localhost', '127.0.0.1'))).ok, 40); } catch (e) { stop(); throw new Error(`wrangler dev가 켜지지 않았습니다\n${log}`, { cause: e }); }
  return { url, close: async () => { stop(); await ended; } };
}
