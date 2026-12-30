// 맥주, 초크와 삑사리, 구경꾼 난입, 하카 세러머니를 실제 화면에서 조작해 본다.
// 사용: node scripts/check-extras.ts [스크린샷 폴더]
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { phone } from './phone.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(230);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });

const drinking = withBrowser('chrome', '1600,1000', async page => {
  const { run, errors } = page, { text, hold, turn, capture, fps, open, enter } = user(page, shots);
  const blur = (): Promise<string> => run(`document.querySelector('canvas').style.filter`);
  await open(app.url, { kind: 'three' });
  await capture('extras-menu');
  await enter();
  await until(async () => (await text()).includes('초크'));

  await turn(282);
  await hold('KeyA', 1900);
  await hold('KeyW', 2450);
  await turn(-600);
  await until(async () => (await text()).includes('1 맥주'));
  await capture('fridge');
  await hold('Digit1');
  await wait(1300);
  await capture('drinking');
  await until(async () => (await text()).includes('취기'));
  expect((await text()).includes('번 더 친 뒤에'), `맥주를 마심: ${await text()}`);
  await turn(1300);
  await until(async () => /blur/.test(await blur()));
  let most = 0;
  for (let i = 0; i < 30; i++) { most = Math.max(most, Number((await blur()).match(/[\d.]+/)?.[0] ?? 0)); if (most > 4 && i > 10) break; await wait(100); }
  await capture('haze');
  console.log(`가장 흐릴 때 ${most}px, 흐린 동안 초당 ${await fps()}장`);
  await until(async () => (await blur()) === '');
  expect(true, '흐려졌다가 다시 또렷해진다');

  for (const e of errors) console.error(e);
  expect(errors.length === 0, '오류 없음');
});

const party = withBrowser('edge', '1600,1000', async page => {
  const { run, errors } = page, { text, sees, hold, turn, capture, fps, open, enter, stroke } = user(page, shots);
  await open(app.url, { kind: 'three' });
  await enter();
  await turn(-350, -60);
  await wait(300);
  await capture('crowd');
  console.log(`구경꾼이 보일 때 초당 ${await fps()}장`);

  // 세러머니: 공이 없는 쪽으로 약하게 쳐서 아무 공도 맞히지 않으면 AI가 춘다. 내가 추는 것은 check-party.ts가 본다
  await open(app.url, { mode: 'ai', kind: 'three' });
  await run('Math.random = () => 0.2');
  await enter();
  await hold('KeyW', 700);
  await hold('KeyE');
  await wait(550);
  await turn(1400); // 바로 앞에는 노란 공이 있어 살짝만 쳐도 닿는다
  await stroke(5);
  await sees('AI가 도발합니다').catch(async e => { await capture('haka-missing'); console.error(await text()); throw e; });
  for (const [name, ms] of [['haka-1', 900], ['haka-2', 1750], ['haka-3', 2200]] as const) { await wait(ms); await capture(name); }
  await until(async () => !(await text()).includes('도발'));
  expect(true, '내가 실수하면 AI가 세러머니를 한다');
  for (const e of errors) console.error(e);
  expect(errors.length === 0, '오류 없음');
});
await Promise.all([drinking, party]);

// 여러 번 쳐야 하는 것은 휴대폰으로 본다. '공치기'가 공까지 데려다주므로 AI와 번갈아 쳐도 공을 찾아 걷지 않아도 된다
const chalk = withBrowser('chrome', '1000,800', async page => {
  const p = await phone(page, 844, 390, shots), said: string[] = [];
  /** 회전을 끝까지 주고 공이 없는 옆으로 약하게 친다 */
  const shoot = async () => {
    await until(() => page.run(`!!(${p.button('공치기')})`), 60).catch(async e => { console.error(said, await p.text()); await p.capture('chalk-lost'); throw e; });
    await p.tap('공치기'); await p.sees('일어나기', 10); await wait(600);
    await p.swipe(200, 200, 330, 0, 8);
    const b = await p.box(`document.querySelector('.spin svg')`);
    await p.swipe(b.x + b.w / 2, b.y + b.h / 2, 120, 0);
    if (said.length === 3) expect(!/확률|%|초크칠하세요/.test(await p.text()), `초크 상태는 알려 주지 않는다: ${await p.text()}`);
    await p.shoot(7);
    if (!/방금 샷/.test(await p.text())) throw new Error(`큐가 공에 닿지 않았다: ${await p.text()}`);
    const result = (await p.text()).includes('삑사리!') ? '삑사리' : '정상';
    return result;
  };
  await p.open(app.url, { kind: 'three', level: 'easy' });
  // 네 번째 샷에서는 삑사리가 나고(0.167보다 작다) 난입은 하지 않는(0.08보다 크다) 난수. 샷의 난수는 앞 사람이 칠 때 미리 뽑는다
  await page.run('{ const r = Math.random; Math.random = () => 0.1 + r() * 0.04; }');
  await p.tap('대결 시작');
  for (let i = 0; i < 4; i++) said.push(await shoot());
  expect(said.slice(0, 2).join() === '정상,정상' && said[3] === '삑사리', `초크칠을 거르고 회전을 줌: ${said}`);
  await until(() => page.run(`!!(${p.button('공치기')})`), 60);
  await p.tap('초크칠'); await p.sees('초크칠하는 중'); await wait(2400);
  expect(await shoot() === '정상', '초크칠하면 다시 안전하다');
  for (const e of page.errors) console.error(e);
  expect(page.errors.length === 0, '오류 없음');
});
const raid = withBrowser('edge', '1000,800', async page => {
  const p = await phone(page, 844, 390, shots);
  await p.open(app.url, { kind: 'three', level: 'easy' });
  await p.tap('대결 시작');
  // 난입이 자주 뽑히게 한다. 앞의 세 샷에는 나오지 않고, AI의 샷에도 나올 수 있어 경기 내내 지켜본다
  await page.run('{ const r = Math.random; Math.random = () => r() < 0.7 ? r() * 0.079 : r(); }');
  let came = false, over = false;
  const watching = p.sees('난입!', 110).then(() => { came = true; }, () => {}).finally(() => { over = true; });
  while (!over) {
    if (!await page.run(`!!(${p.button('공치기')})`)) { await wait(100); continue; }
    await p.tap('공치기');
    if (!await p.sees('일어나기', 10).then(() => true, () => false)) continue;
    await wait(600);
    await p.shoot(14);
  }
  await watching;
  await wait(450); await p.capture('raid');
  await wait(900); await p.capture('raid-after');
  expect(came, '구경꾼이 난입해 분다');
  for (const e of page.errors) console.error(e);
  expect(page.errors.length === 0, '오류 없음');
});
await Promise.all([chalk, raid]);
await app.close();
finish();
