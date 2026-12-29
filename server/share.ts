// 이 PC의 게임을 임시 인터넷 주소로 연다. 끄면 주소도 없어진다. cloudflared가 필요하다.
import { spawn } from 'node:child_process';
import { join, resolve } from 'node:path';
import { startApp } from './app.ts';

const data = join(resolve(import.meta.dirname, '..'), 'data');
const app = await startApp({ port: Number(process.env.PORT ?? 5290), host: '127.0.0.1', dev: false, db: join(data, 'carom.db'), backups: join(data, 'backups'), ipHeader: 'cf-connecting-ip' }).catch(e => {
  console.error(e.code === 'EADDRINUSE' ? '게임 서버가 이미 켜져 있습니다. 먼저 끄고 다시 실행해 주세요.' : e);
  process.exit(1);
});
const tunnel = spawn('cloudflared', ['tunnel', '--no-autoupdate', '--url', app.url.replace('localhost', '127.0.0.1').replace(/\/$/, '')], { stdio: ['ignore', 'ignore', 'pipe'] });
const stop = (code: number) => { tunnel.kill(); void app.close().then(() => process.exit(code)); };
let log = '';
tunnel.stderr.on('data', (d: Buffer) => {
  if (app.publicUrl) return;
  log = (log + d).slice(-20_000);
  const found = log.match(/https:\/\/[a-z0-9]+(?:-[a-z0-9]+)+\.trycloudflare\.com/)?.[0];
  if (!found) return;
  app.publicUrl = found;
  console.log(`\n게임을 인터넷에 열었습니다.\n  나:   ${app.url}\n  친구: 방을 만들면 나오는 초대 링크를 보내 주세요 (${found})\n\n주소를 아는 사람은 누구나 들어올 수 있습니다. 끝나면 Ctrl+C로 끄세요.`);
});
tunnel.on('error', e => {
  console.error((e as NodeJS.ErrnoException).code === 'ENOENT' ? 'cloudflared가 없습니다. winget install Cloudflare.cloudflared 로 설치하고 터미널을 새로 열어 주세요.' : e);
  stop(1);
});
tunnel.on('exit', code => { if (code !== null) { console.error(`터널이 끊겼습니다.\n${log.slice(-1500)}`); stop(1); } });
for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => stop(0));
