// 맥주, 초크와 삑사리, 구경꾼 난입, 하카 세러머니를 실제 화면에서 조작해 본다.
// 사용: node scripts/check-extras.ts [스크린샷 폴더]
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(75);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });

const drinking = withBrowser('chrome', '1600,1000', async page => {
  const { run, errors } = page, { text, sees, hold, turn, capture, fps, open, enter, stroke } = user(page, shots);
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

  // 초크: 거르고 회전을 주면 삑사리가 나고, 칠하면 다시 안전하다
  await open(app.url, { kind: 'three' });
  await run('Math.random = () => 0.05');
  await enter();
  await hold('KeyW', 700);
  const said: string[] = [];
  for (let i = 0; i < 4; i++) {
    await sees('E 엎드리기').catch(async e => { console.error(i, await text()); await capture('chalk-lost'); throw e; });
    await hold('KeyE');
    await wait(550);
    await turn(i % 2 ? -1400 : 1400); // 공이 멀리 가지 않게 옆으로 친다
    await hold('KeyD', 1100);
    if (i === 3) { await capture('chalk-low'); expect(!/확률|%|초크칠하세요/.test(await text()), `초크 상태는 알려 주지 않는다: ${await text()}`); }
    await stroke(4);
    said.push((await text()).includes('삑사리!') ? '삑사리' : '정상');
  }
  await sees('E 엎드리기');
  expect(said.slice(0, 2).join() === '정상,정상' && said[3] === '삑사리', `초크칠을 거르고 회전을 줌: ${said}`);
  await hold('KeyQ');
  await wait(2400);
  await hold('KeyE'); await wait(550); await turn(1400); await hold('KeyD', 1100); await stroke(4);
  expect(!(await text()).includes('삑사리!'), `초크칠한 뒤: ${await text()}`);
  expect(true, '초크칠하면 다시 안전하다');
  for (const e of errors) console.error(e);
  expect(errors.length === 0, '오류 없음');
});

const party = withBrowser('edge', '1600,1000', async page => {
  const { run, errors } = page, { text, sees, hold, turn, capture, fps, open, enter, stroke } = user(page, shots);
  // 난입: 늘 뽑히도록 작은 난수만 주고 네 번째 샷을 본다
  await open(app.url, { kind: 'three' });
  await run(`{ const r = Math.random; Math.random = () => r() * 0.079; }`);
  await enter();
  await turn(-350, -60);
  await wait(300);
  await capture('crowd');
  console.log(`구경꾼이 보일 때 초당 ${await fps()}장`);
  await turn(350, 60);
  await hold('KeyW', 700);
  for (let i = 0; i < 4; i++) {
    await hold('KeyE');
    await wait(550);
    await stroke(i < 3 ? 15 : 55);
    console.log(`  ${i + 1}번째: ${await text()}`);
    if (i < 3) { await hold('KeyZ'); await wait(100); }
  }
  await wait(500); // 친 뒤 저절로 일어난다
  await turn(-150);
  // 약하게 나가 구경꾼이 닿을 공이 없으면 난입하지 않는다. 그때는 되돌리고 다시 친다
  for (let i = 0; !await sees('난입!').then(() => true, () => false); i++) {
    console.log(`  난입하지 않음: ${await text()}`);
    if (i === 2) { await capture('raid-missing'); throw new Error('세 번 쳐도 난입하지 않는다'); }
    await turn(150);
    await hold('KeyZ'); await wait(100); await hold('KeyE'); await wait(550); await stroke(55); await wait(500); await turn(-150);
  }
  await wait(450);
  await capture('raid');
  await wait(900);
  await capture('raid-after');
  expect(true, '구경꾼이 난입해 분다');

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
await app.close();
finish();
