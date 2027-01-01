// 상대가 엎드려 치는 모습을 여러 배치와 방향에서 찍어 한 장으로 모은다. 눈으로 보고 고칠 때 쓴다.
// 사용: node scripts/check-pose.ts <스크린샷 폴더> [이름] [places|motion|heights|mine|forms|swap|hands|dances|chalk|crowd|board] [모습]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';

const [folder, name = 'pose', only, look = 'hoodie'] = process.argv.slice(2);
if (!folder) throw new Error('저장할 폴더를 적어 주세요');
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1000,800', async ({ send, run, errors }) => {
  await send('Page.navigate', { url: `${app.url}/debug.html` });
  await until(() => run('document.readyState === "complete"'));
  for (const sheet of only ? [only] : ['places', 'motion', 'heights', 'mine', 'forms', 'swap', 'hands', 'dances', 'chalk', 'crowd', 'board']) {
    const data: string = await run(`import('/src/debug/poses.ts').then(m => m.draw('${sheet}', '${look}'))`);
    writeFileSync(join(folder, `${name}-${sheet}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
  }
  for (const e of errors) console.error(e);
});
await app.close();
process.exit(0);
