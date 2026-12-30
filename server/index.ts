import { join, resolve } from 'node:path';
import { startApp } from './app.ts';
import { toGitHub } from './issues.ts';

const { env, argv } = process, port = Number(env.PORT ?? 5290), dev = argv.includes('--dev');
// 기본은 이 PC에서만 접속할 수 있다. 같은 공유기의 다른 PC나 인터넷에서 접속하려면 HOST=0.0.0.0으로 실행한다.
const host = env.HOST ?? '127.0.0.1';
const data = env.DATA_DIR ? resolve(env.DATA_DIR) : join(resolve(import.meta.dirname, '..'), 'data');
try {
  const app = await startApp({ port, host, dev, db: join(data, 'carom.db'), backups: join(data, 'backups'), ipHeader: env.IP_HEADER, post: toGitHub(env.FEEDBACK_TOKEN, env.FEEDBACK_REPO) });
  console.log(`1인칭 당구: ${app.url}`);
  for (const s of ['SIGINT', 'SIGTERM'] as const) process.on(s, () => void app.close().then(() => process.exit(0)));
} catch (e) {
  console.error((e as NodeJS.ErrnoException).code === 'EADDRINUSE' ? `포트 ${port}을 이미 쓰고 있습니다. PORT 환경 변수로 다른 포트를 지정해 주세요.` : e);
  process.exit(1);
}
