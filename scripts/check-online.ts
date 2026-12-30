// 실제 서버에 Chrome과 Edge를 다른 플레이어로 접속시켜 방 목록, 샷, 재접속, 기권을 조작해 본다. DB는 임시다.
// 사용: node scripts/check-online.ts [--cloud | https://주소] [스크린샷 폴더]
// --cloud: 먼저 빌드한 배포용 화면을 Cloudflare 실행 환경에서 연다.
// 주소: 배포한 곳을 연다. check-live.ts가 만들어 둔 점검용 플레이어로 접속하므로 그것을 먼저 돌린다.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import type { Page } from './browser.ts';
import { BOTS, botPassword } from './check-live.ts';
import { remove, startCloud } from './cloud.ts';
import { checklist, PASSWORD, user, wait } from './user.ts';

const args = process.argv.slice(2), cloud = args.includes('--cloud'), live = args.find(a => a.startsWith('https://')), shots = args.find(a => !a.startsWith('--') && a !== live);
const [A, B] = live ? BOTS : ['민수', '영희'], password = live ? botPassword() : PASSWORD;
const { expect, finish } = checklist(cloud ? 110 : 50);
const data = mkdtempSync(join(tmpdir(), 'carom-online-'));

let app = live ? { url: live, close: async () => {} } : cloud ? await startCloud(data) : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1280,900', host => withBrowser('edge', '1280,900', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  const go = async (page: Page, p: typeof a) => {
    await page.send('Page.navigate', { url: app.url });
    await until(() => page.run(`!!document.querySelector('input[value=online]')`));
    await page.run(`document.querySelector('input[value=online]').click()`);
    await p.models();
  };
  await Promise.all([go(host, a), go(guest, b)]);
  await a.fill('nick', A);
  await a.capture('login');
  await a.login(A, password); await b.login(B, password);
  if (!live) {
    await a.sees('닉네임을 새로 만들었습니다');
    await b.sees('지금은 기다리는 방이 없습니다');
    await b.capture('rooms-empty');
  }
  await a.host(() => a.capture('create'));
  await a.capture('waiting');
  // 새로 고치지 않아도 목록에 나타난다
  await b.sees(`${A} 1/2명`, 3);
  await b.capture('rooms');
  await b.join(A, () => b.capture('join'));
  await b.sees(B); await a.sees(`${B} 님과 대결 중`);
  expect(true, '방 목록에서 골라 대결 시작');

  await b.press('경기장으로');
  await a.press('경기장으로');
  await b.sees(`${A} 님이 칠 차례`);
  await a.hold('KeyW', 900);
  expect((await a.text()).includes('E 엎드리기'), `방장 화면: ${await a.text()}`);
  await wait(300);
  await b.capture('guest-sees-walk');
  await a.hold('KeyE', 30);
  await wait(700);
  await a.hold('KeyG'); await wait(300);
  expect(!(await a.text()).includes('예상 경로'), '온라인에서는 G를 눌러도 예상 경로가 나오지 않는다');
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
  // 방에 있을 때 방장이 나가면 목록에서 사라지고, 다른 기기에서는 비밀번호로 이어서 한다
  if (!live && !cloud) {
    await host.run('document.exitPointerLock()');
    await a.press('방 나가기'); await b.press('방 나가기');
    await a.host();
    await b.press(`${A} 님의 방에 참가`); await b.sees(`${A} 님의 방 (`);
    await a.press('방 닫기');
    await b.sees('이미 시작했거나 없어졌습니다', 3);
    expect((await b.text()).includes('지금은 기다리는 방이 없습니다'), '고르는 사이 없어진 방은 목록으로 돌아와 알려 준다');
    await a.press('내 설정'); await a.press('비밀번호 바꾸기'); await a.fill('new-password', '새비밀번호'); await a.press('바꾸기');
    await a.sees('비밀번호를 바꿨습니다');
    await b.press('내 설정'); await b.press('로그아웃');
    await b.fill('nick', A); await b.fill('password', PASSWORD); await b.press('접속하기');
    await b.sees('비밀번호가 다릅니다');
    await b.capture('wrong-password');
    await b.login(A, '새비밀번호');
    await b.press('전적과 순위표'); await b.sees('최근 경기');
    expect((await b.text()).includes(`${B}`), '다른 기기에서 비밀번호로 들어와도 전적이 보인다');
    await a.sees('다른 창에서 접속해');
  }
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
remove(data);
finish();
