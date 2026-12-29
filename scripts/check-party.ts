// 온라인 대결에서 마시기, 하카, 난입이 상대 화면에도 보이는지 Chrome과 Edge로 확인한다. DB는 임시다.
// 사용: node scripts/check-party.ts [스크린샷 폴더]
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(75);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
await withBrowser('chrome', '1280,900', host => withBrowser('edge', '1280,900', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  const join = async (p: typeof a, nick: string) => { await p.fill('nick', nick); await p.press('시작'); await p.press('적어 두었습니다'); };
  const meters = (run: typeof host.run): Promise<number[]> => run(`[...document.querySelectorAll('.body meter')].map(m => Math.round(m.value))`);
  const board = async (p: typeof a) => (await p.text()).match(/민수.*?이닝.*?이닝/)?.[0];

  await a.open(app.url, { fatigue: true, intruder: 'often' });
  await host.run(`document.querySelector('input[value=online]').click()`);
  await join(a, '민수');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  await guest.send('Page.navigate', { url: await host.run(`document.querySelector('input[readonly]').value`) });
  await join(b, '영희');
  expect((await b.sees('민수 님의 초대')) && (await b.text()).includes('구경꾼 난입 자주'), '초대 화면에 방의 옵션이 보인다');
  await b.press('대결 참가');
  await a.sees('영희 님과 대결 중');
  await b.models();
  await Promise.all([a.press('경기장으로'), b.press('경기장으로')]);
  await b.sees('민수 님이 칠 차례');

  // 손님이 냉장고까지 물러나 맥주를 마신다. 방장은 그쪽을 본다
  await b.hold('KeyS', 400);
  await b.sees('2 맥주');
  await a.hold('KeyW', 700);
  await b.hold('Digit2');
  await wait(1300);
  await a.capture('rival-drinks');
  await b.sees('취기');
  expect(true, '상대 차례에도 마신다');

  /** 공이 없는 쪽으로 약하게 치거나(빡), 그대로 세게 친다. */
  const play = async (p: typeof a, hard = false) => {
    await p.sees('E 엎드리기', 15);
    await p.hold('KeyE');
    await wait(550);
    if (!hard) await p.turn(1400);
    await p.stroke(hard ? 55 : 5);
  };
  await play(a);
  await until(async () => (await meters(host.run))[0] > 0);
  expect((await meters(host.run))[0] === (await meters(guest.run))[1], `피로도가 양쪽 화면에서 같다: ${await meters(host.run)} / ${await meters(guest.run)}`);
  await b.sees('T 세러머니');
  await b.hold('KeyT');
  await a.sees('영희 님이 도발합니다');
  await wait(2700);
  await Promise.all([a.capture('rival-haka'), b.capture('my-haka')]);
  expect((await b.text()).includes('세러머니 중'), '상대가 추는 하카가 보인다');

  // 네 번째 샷에서 난입시킨다
  await b.hold('KeyW', 2100);
  await play(b);
  await play(a);
  const { random } = Math;
  Math.random = () => random() * 0.149;
  await play(b, true);
  await Promise.all([a.sees('난입!'), b.sees('난입!')]).catch(async e => { console.error(await a.text(), '|', await b.text()); await b.capture('raid-missing'); throw e; });
  Math.random = random;
  await wait(400);
  await Promise.all([a.capture('raid-host'), b.capture('raid-guest')]);
  expect(true, '난입이 양쪽 화면에 나온다');
  await Promise.all([a, b].map(p => until(async () => !(await p.text()).includes('멈추면'), 15)));
  await wait(300);
  expect(await board(a) && await board(a) === await board(b), `점수가 같다: ${await board(a)} / ${await board(b)}`);

  const before = await meters(host.run);
  await host.send('Page.navigate', { url: app.url });
  await a.press('경기장으로');
  await until(async () => (await meters(host.run)).length === 2);
  expect(before[0] > 0 && String(before) === String(await meters(host.run)), `새로고침해도 피로도가 남는다: ${before} / ${await meters(host.run)}`);
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
finish();
