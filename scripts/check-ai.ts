// 빌드한 화면에서 AI와 대결해 본다. 별도 스레드가 보안 정책에 막히지 않는지도 함께 본다.
// 사용: npm run check:ai -- [스크린샷 폴더]
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(110);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: false, db: ':memory:' });

const play = (browser: 'chrome' | 'edge', kind: 'three' | 'four') => withBrowser(browser, '1600,1000', async page => {
  const { run, errors } = page, u = user(page, shots), name = `${kind} `;
  await u.open(app.url, { mode: 'ai', kind, level: 'hard', height: 175, target: { three: 1, four: 1 }, rules: { finish: false, missPenalty: false } });
  await u.capture(`ai-menu-${kind}`);
  await run('Math.random = () => 0.5'); // 난입과 도발 없이 본다
  await u.enter();
  /** 옆으로 약하게 쳐서 차례를 넘긴다 */
  const pass = async () => {
    for (let i = 0; i < 8 && !(await u.text()).includes('E 엎드리기'); i++) await u.hold('KeyW', 450);
    await u.hold('KeyE');
    await wait(550);
    await u.turn(1400);
    await u.stroke(5);
  };
  await pass();
  await u.sees('AI가 칠 차례입니다');
  console.log(`${name}AI가 생각하는 동안 초당 ${await u.fps()}장`);
  await wait(1200);
  await u.capture(`ai-walks-${kind}`);
  // 메뉴를 열면 기다려 준다
  await run('document.exitPointerLock()');
  await until(() => run(`!!document.querySelector('.menu')`));
  const board = () => run(`document.querySelector('.score')?.innerText`) as Promise<string>, before = await board();
  await wait(8000);
  expect(await board() === before, `${name}메뉴를 연 동안 AI가 기다린다`);
  await u.enter();
  for (let i = 0; i < 80 && !/멈추면/.test(await u.text()); i++) { await wait(200); await u.capture(`ai-aims-${kind}`); } // 마지막 장이 치기 직전이다
  expect((await u.text()).includes('멈추면'), `${name}AI가 친다: ${await u.text()}`);
  for (let turn = 0; turn < 6; turn++) {
    const now = await until(async () => { const t = await u.text(); return /승리|무승부|E 엎드리기|가까이 걸어가세요/.test(t) && t; }, 45);
    if (/승리|무승부/.test(now)) break;
    if (kind === 'three') break; // 한 번 주고받으면 충분하다
    await pass();
  }
  if (kind === 'four') {
    expect((await u.text()).includes('AI 승리'), `${name}결과: ${await u.text()}`);
    await u.capture('ai-wins');
    await u.hold('KeyR');
    await u.sees('AI가 칠 차례입니다');
    expect(/AI 0 .*나 0 /.test(await u.text()), `${name}다시 하면 AI가 먼저 친다`);
  }
  for (const e of errors) console.error(e);
  expect(errors.length === 0, `${name}오류 없음`);
});
await Promise.all([play('chrome', 'four'), play('edge', 'three')]);
await app.close();
finish();
