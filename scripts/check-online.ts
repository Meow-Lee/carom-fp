// 실제 서버에 Chrome과 Edge를 다른 플레이어로 접속시켜 초대, 샷, 재접속, 기권을 조작해 본다. DB는 임시다.
// 사용: node scripts/check-online.ts [--cloud] [스크린샷 폴더]
// --cloud: 먼저 빌드한 배포용 화면을 Cloudflare 실행 환경에서 연다.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { remove, startCloud } from './cloud.ts';
import { checklist, user, wait } from './user.ts';

const args = process.argv.slice(2), cloud = args.includes('--cloud'), shots = args.find(a => !a.startsWith('--'));
const { expect, finish } = checklist(cloud ? 75 : 50);
const data = mkdtempSync(join(tmpdir(), 'carom-online-'));

const app = cloud ? await startCloud(data) : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1280,900', host => withBrowser('edge', '1280,900', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  await host.send('Page.navigate', { url: app.url });
  await until(() => host.run(`!!document.querySelector('input[value=online]')`));
  await host.run(`document.querySelector('input[value=online]').click()`);
  await a.models();
  await a.fill('nick', '민수');
  await a.press('시작');
  await a.sees('복구 코드를 적어 두세요');
  await a.capture('code');
  await a.press('적어 두었습니다');
  await a.sees('방 만들기');
  await a.capture('create');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  const link: string = await host.run(`document.querySelector('input[readonly]').value`);

  await guest.send('Page.navigate', { url: link });
  await b.fill('nick', '영희');
  await b.press('시작');
  await b.press('적어 두었습니다');
  await b.sees('민수 님의 초대');
  await b.capture('join');
  await b.press('대결 참가');
  await b.sees('영희'); await a.sees('영희 님과 대결 중');
  expect(true, '초대 링크로 대결 시작');

  await b.press('경기장으로');
  await a.press('경기장으로');
  await b.sees('민수 님이 칠 차례');
  await a.hold('KeyW', 900);
  expect((await a.text()).includes('E 엎드리기'), `방장 화면: ${await a.text()}`);
  await wait(300);
  await b.capture('guest-sees-walk');
  await a.hold('KeyE', 30);
  await wait(700);
  await a.stroke(25, async () => { await wait(500); await b.capture('guest-sees-aim'); });
  await wait(500);
  expect((await a.text()).includes('공이 멈추면') && (await b.text()).includes('공이 멈추면'), '한쪽이 치면 양쪽에서 공이 구른다');
  await b.sees('영희 차례');
  await a.sees('영희 차례');
  await a.sees('영희 님이 칠 차례');
  expect(true, `차례 교대: ${await b.text()}`);
  await b.capture('guest-turn');
  const score = (t: string) => t.match(/민수.*?0이닝/)?.[0];
  expect(score(await a.text()) && score(await a.text()) === score(await b.text()), '양쪽 점수판이 같다');

  await guest.send('Page.navigate', { url: app.url });
  await b.press('경기장으로');
  await b.sees('노란 공');
  expect((await b.text()).includes('1이닝'), `새로고침 뒤 이어하기: ${await b.text()}`);

  await guest.run('document.exitPointerLock()');
  await b.press('기권'); await b.press('기권하기');
  await a.sees('민수 승리'); await b.sees('민수 승리');
  await a.capture('result');
  expect((await a.text()).includes('기권으로'), `기권: ${await a.text()}`);
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
remove(data);
finish();
