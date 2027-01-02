// 인물의 얼굴(faces), 입모양(mouths), 말하는 모습(talk)을 찍는다. 눈으로 보고 고칠 때 쓴다.
// 사용: node scripts/check-face.ts <스크린샷 폴더> [faces|mouths|talk] [모습] [할 말]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';

const [folder, sheet = 'faces', look = 'seorin', text = '나이스 샷! 아깝다 ㅋㅋ'] = process.argv.slice(2);
if (!folder) throw new Error('저장할 폴더를 적어 주세요');
const call = { faces: 'draw()', mouths: `mouths(${JSON.stringify(look)}, 0.4, ${look === 'seorin' ? 7 : 10})`, talk: `talk(${JSON.stringify(look)}, ${JSON.stringify(text)})` }[sheet];
if (!call) throw new Error(`모르는 이름입니다: ${sheet}`);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1000,800', async ({ send, run, errors }) => {
  await send('Page.navigate', { url: `${app.url}/debug.html` });
  await until(() => run('document.readyState === "complete"'));
  const data: string = await run(`import('/src/debug/faces.ts').then(m => m.${call})`);
  writeFileSync(join(folder, `${sheet}-${look}.jpg`), Buffer.from(data.split(',')[1], 'base64'));
  for (const e of errors) console.error(e);
});
await app.close();
process.exit(0);
