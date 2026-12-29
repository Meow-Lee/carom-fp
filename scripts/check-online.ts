// 실제 서버에 Chrome과 Edge를 다른 플레이어로 접속시켜 초대, 샷, 재접속, 기권을 조작해 본다. DB는 임시다.
// 사용: node scripts/check-online.ts [--cloud | https://주소] [스크린샷 폴더]
// --cloud: 먼저 빌드한 배포용 화면을 Cloudflare 실행 환경에서 연다.
// 주소: 배포한 곳을 연다. check-live.ts가 만들어 둔 점검용 플레이어로 접속하므로 그것을 먼저 돌린다.
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { BOTS, CODES } from './check-live.ts';
import { remove, startCloud } from './cloud.ts';
import { checklist, user, wait } from './user.ts';

const args = process.argv.slice(2), cloud = args.includes('--cloud'), live = args.find(a => a.startsWith('https://')), shots = args.find(a => !a.startsWith('--') && a !== live);
const [A, B] = live ? BOTS : ['민수', '영희'], codes: string[] = live ? JSON.parse(readFileSync(CODES, 'utf8')) : [];
const { expect, finish } = checklist(cloud ? 110 : 50);
const data = mkdtempSync(join(tmpdir(), 'carom-online-'));

let app = live ? { url: new URL('/', live).href, close: async () => {} } : cloud ? await startCloud(data) : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1280,900', host => withBrowser('edge', '1280,900', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  await host.send('Page.navigate', { url: app.url });
  await until(() => host.run(`!!document.querySelector('input[value=online]')`));
  await host.run(`document.querySelector('input[value=online]').click()`);
  await a.models();
  if (live) { await host.run(`localStorage['carom.code'] = ${JSON.stringify(codes[0])}`); await host.send('Page.reload'); await wait(500); }
  else {
    await a.fill('nick', A);
    await a.press('시작');
    await a.sees('복구 코드를 적어 두세요');
    await a.capture('code');
    await a.press('적어 두었습니다');
  }
  await a.sees('방 만들기');
  await a.capture('create');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  const link: string = await host.run(`document.querySelector('input[readonly]').value`);

  await guest.send('Page.navigate', { url: link });
  if (live) {
    await until(() => guest.run(`!!document.querySelector('.menu')`));
    await guest.run(`localStorage['carom.code'] = ${JSON.stringify(codes[1])}`);
    await guest.send('Page.navigate', { url: `${link}&again` });
  } else {
    await b.fill('nick', B);
    await b.press('시작');
    await b.press('적어 두었습니다');
  }
  await b.sees(`${A} 님의 초대`);
  await b.capture('join');
  await b.press('대결 참가');
  await b.sees(B); await a.sees(`${B} 님과 대결 중`);
  expect(true, '초대 링크로 대결 시작');

  await b.press('경기장으로');
  await a.press('경기장으로');
  await b.sees(`${A} 님이 칠 차례`);
  await a.hold('KeyW', 900);
  expect((await a.text()).includes('E 엎드리기'), `방장 화면: ${await a.text()}`);
  await wait(300);
  await b.capture('guest-sees-walk');
  await a.hold('KeyE', 30);
  await wait(700);
  await a.stroke(25, async () => { await wait(500); await b.capture('guest-sees-aim'); });
  await wait(500);
  expect((await a.text()).includes('공이 멈추면') && (await b.text()).includes('공이 멈추면'), '한쪽이 치면 양쪽에서 공이 구른다');
  await b.sees(`${B} 차례`);
  await a.sees(`${B} 차례`);
  await a.sees(`${B} 님이 칠 차례`);
  expect(true, `차례 교대: ${await b.text()}`);
  await b.capture('guest-turn');
  const score = (t: string) => t.match(new RegExp(`${A}.*?0이닝`))?.[0];
  expect(score(await a.text()) && score(await a.text()) === score(await b.text()), '양쪽 점수판이 같다');

  await guest.send('Page.navigate', { url: app.url });
  await b.press('경기장으로');
  await b.sees('노란 공');
  expect((await b.text()).includes('1이닝'), `새로고침 뒤 이어하기: ${await b.text()}`);

  await guest.run('document.exitPointerLock()');
  await b.press('기권'); await b.press('기권하기');
  await a.sees(`${A} 승리`); await b.sees(`${A} 승리`);
  await a.capture('result');
  expect((await a.text()).includes('기권으로'), `기권: ${await a.text()}`);
  // 새로 배포하면 서버가 다시 켜진다. 개발 모드에서는 Vite가 화면을 새로 고치므로 배포용 화면에서만 본다
  if (cloud) {
    await host.run('document.exitPointerLock()');
    await a.press('다시 대결 신청'); await b.press('다시 대결 받아들이기');
    await a.press('경기장으로');
    await a.sees(`${B} 님이 칠 차례`);
    await app.close();
    await a.sees('연결이 끊겼습니다');
    app = await startCloud(data, Number(new URL(app.url).port));
    await a.sees('하던 경기가 사라졌습니다', 20); await b.sees('하던 경기가 사라졌습니다', 20);
    expect((await a.text()).includes('방 만들기') && !(await a.text()).includes('칠 차례'), `서버가 다시 켜지면 메뉴로 돌아온다: ${await a.text()}`);
    await a.capture('restarted');
  }
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
remove(data);
finish();
