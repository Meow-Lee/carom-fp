// 장소를 여러 자리에서 찍고 그리는 데 드는 양을 잰다.
// 사용: node scripts/check-venues.ts <스크린샷 폴더> [장소,장소] [shots|cost|phone]
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';

const [folder, only = 'club,rooftop,hanok', what = 'shots'] = process.argv.slice(2);
if (!folder) throw new Error('저장할 폴더를 적어 주세요');
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
for (const venue of only.split(',')) await withBrowser('chrome', '1400,900', async ({ send, run, errors }) => {
  await send('Page.navigate', { url: `${app.url}/debug.html` });
  await until(() => run('document.readyState === "complete"'));
  if (what === 'cost') console.log(venue, JSON.stringify(await run(`import('/src/debug/venues.ts').then(m => m.cost('${venue}', 1280, 720))`)));
  else {
    const names = what === 'phone' ? ['start', 'stance'] : ['start', 'back', 'left', 'right', 'stance', 'edge'], [w, h] = what === 'phone' ? [390, 844] : [1280, 720];
    const list: string[] = await run(`import('/src/debug/venues.ts').then(m => m.shots('${venue}', ${JSON.stringify(names)}, ${w}, ${h}))`);
    list.forEach((d, i) => writeFileSync(join(folder, `${venue}-${what === 'phone' ? 'phone-' : ''}${names[i]}.jpg`), Buffer.from(d.split(',')[1], 'base64')));
  }
  for (const e of errors) { console.error(e); process.exitCode = 1; }
});
await app.close();
process.exit();
