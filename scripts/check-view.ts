// 혼자 치기, 위에서 내려다보기, 겨냥은 그대로 두고 시점만 돌리기를 휴대폰과 PC 화면에서 조작해 본다.
// 사용: node scripts/check-view.ts [https://주소] [스크린샷 폴더]
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import type { Page } from './browser.ts';
import { phone } from './phone.ts';
import { checklist, user, wait } from './user.ts';

const args = process.argv.slice(2), live = args.find(a => a.startsWith('https://')), shots = args.find(a => a !== live);
const { expect, finish } = checklist(120);
const app = live ? { url: live, close: async () => {} } : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
const clean = (page: Page, where: string) => { for (const e of page.errors) console.error(e); expect(page.errors.length === 0, `${where} 오류 없음`); };
/** 시점을 돌려도 겨냥이 그대로인지는 예상 경로를 묻는 메시지로 안다. 겨냥이 바뀌면 다시 묻는다 */
const COUNT = `{ window.asked = []; const post = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, ...r) { if (m?.aim?.shot) window.asked.push(Math.atan2(m.aim.shot.dirY, m.aim.shot.dirX)); return post.call(this, m, ...r); }; }`;
/** 공이 구르는 소리는 되풀이하는 긴 잡음이다. 켠 것 가운데 아직 나고 있는 것을 센다 */
const ROLLS = `{ window.rolls = new Set(); window.AudioBufferSourceNode = class extends AudioBufferSourceNode { start(...a) { super.start(...a); if (this.buffer.duration > 1) { rolls.add(this); this.addEventListener('ended', () => rolls.delete(this)); } } }; }`;

const touch = withBrowser('chrome', '1000,800', async page => {
  const p = await phone(page, 375, 667, shots);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: COUNT });
  const aim = (): Promise<number> => page.run('asked.at(-1)'), count = (): Promise<number> => page.run('asked.length');
  const off = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  await p.open(app.url, { kind: 'three', level: 'easy', guide: true });
  await page.run(`document.querySelector('input[name="방식"][value=solo]').click()`);
  expect(await page.run(`!document.getElementById('target') && !document.querySelector('input[name="AI 실력"]') && JSON.parse(localStorage['carom.settings']).solo`), '방식에서 혼자 치기를 고르면 목표와 AI 실력을 묻지 않는다');
  await p.tap('혼자 치기'); await p.sees('흰 공');
  expect(await page.run(`!document.querySelector('.score')`), '혼자 칠 때는 점수판이 없다');
  await p.tap('공치기'); await p.sees('일어나기', 8); await wait(700);

  // 시점만 돌린다
  const pad = await p.box(`document.querySelector('.gaze')`), before = await count();
  await p.capture('view-stance');
  const tip = (): Promise<string> => page.run(`getComputedStyle(document.querySelector('.cue i'), '::after').backgroundColor`), fresh = await tip();
  await p.press(pad.x + pad.w - 12, pad.y + pad.h / 2, 700); await p.capture('view-gaze');
  expect(await count() === before, '방향 패드로 시점을 돌려도 겨냥은 그대로다');
  await p.press(pad.x + pad.w / 2, pad.y + pad.h / 2, 60); await wait(600); await p.capture('view-gaze-back');

  // 위에서 보며 누르면 그쪽을 겨냥한다
  await p.tap('위에서'); await wait(700);
  expect(await page.run(`!document.querySelector('.gaze')`) && (await p.text()).includes('테이블을 누르거나'), '위에서 내려다본다');
  const first = await aim();
  await p.press(300, 200, 50); await wait(900);
  const right = await aim();
  expect(off(first, right) > 0.3, `테이블을 누르면 그쪽을 겨냥한다: ${first.toFixed(2)} → ${right.toFixed(2)}`);
  await p.press(60, 200, 50); await wait(900);
  expect(off(await aim(), right) > 1.5, '반대쪽을 누르면 반대쪽을 겨냥한다');
  await p.press(300, 200, 50); await wait(900);
  await p.swipe(180, 230, 0, 60, 10); await wait(200);
  // 처음에 겨냥하던 쪽이 화면의 위다
  const pushed = await aim(), north = Math.sin(first);
  expect(off(pushed, right) > 0.01 && Math.sin(pushed) < Math.sin(right) === north > 0, `아래로 밀면 겨냥선의 끝이 아래로 간다: ${right.toFixed(3)} → ${pushed.toFixed(3)}`);
  await p.capture('view-above');
  await p.shoot(9); await wait(300);
  const info = await p.box(`document.querySelector('.speed')`), sights = await p.box(p.button('점수판')), stick = await p.box(`document.querySelector('.stick')`).catch(() => null);
  expect(info.x > 375 / 2 && info.y < 50, `세로에서 방금 샷은 오른쪽 위에 있다: ${Math.round(info.x)}, ${Math.round(info.y)}`);
  expect(stick && sights.y + sights.h <= stick.y && sights.x < 375 / 2, '점수판 버튼은 걷는 원 위에 있다');
  await p.capture('view-rolling');
  await until(() => page.run(`!!(${p.button('공치기')})`), 20);
  expect(!/차례입니다.*차례/.test(await p.text()), '친 뒤에도 내가 이어서 친다');
  await p.tap('공치기'); await p.sees('일어나기', 8);
  const worn = await tip();
  expect(worn !== fresh, `한 번 치면 큐 끝의 초크 색이 옅어진다: ${fresh} → ${worn}`);
  await p.tap('되돌리기'); await until(() => page.run(`!!document.querySelector('.stick')`));
  expect(!await page.run(`!!(${p.button('되돌리기')})`), '방금 친 샷을 한 번 되돌린다');
  await p.tap('위에서'); await wait(600);
  await p.tap('메뉴'); expect((await p.text()).includes('점수를 세지 않고'), '메뉴로 나온다');
  clean(page, '휴대폰');
});

const desk = withBrowser('edge', '1600,1000', async page => {
  const p = user(page, shots);
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: COUNT + ROLLS });
  const count = (): Promise<number> => page.run('asked.length'), rolling = (): Promise<number> => page.run('rolls.size');
  await p.open(app.url, { mode: 'practice', kind: 'four', guide: true });
  expect((await p.text()).includes('점수를 세지 않고'), '예전에 혼자 연습을 골랐던 사람은 혼자 치기가 골라져 있다');
  await p.enter();
  await p.hold('KeyW', 700); await p.hold('KeyE'); await p.sees('E 일어나기'); await wait(800);
  const words = await page.run(`{ const h = document.querySelector('.hint'), r = document.createRange(); r.selectNodeContents(h); r.getBoundingClientRect().right / innerWidth }`);
  expect(words < 0.37, `엎드리면 안내 글이 큐를 받치는 손을 비켜 왼쪽에 있다: ${words.toFixed(2)}`);
  const before = await count();
  await page.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Space', key: ' ' });
  await p.turn(260); await wait(300); await p.capture('view-desk-gaze');
  expect(await count() === before, 'Space를 누른 채 둘러봐도 겨냥은 그대로다');
  await page.send('Input.dispatchKeyEvent', { type: 'keyUp', code: 'Space', key: ' ' });
  await wait(600); await p.capture('view-desk-back');
  await p.turn(60); await wait(200);
  expect(await count() > before, '놓으면 다시 겨냥한다');
  await p.hold('Digit2'); await p.sees('2 내 시점으로'); await wait(600); await p.capture('view-desk-above');
  expect(await rolling() === 0, '치기 전에는 구르는 소리가 없다');
  await p.stroke(14); await wait(400); await p.capture('view-desk-rolling');
  expect(await rolling() === 1, '공이 구르는 동안 구르는 소리가 난다');
  await page.run('document.exitPointerLock()'); await wait(600);
  expect(await rolling() === 0, '메뉴를 열면 구르는 소리가 그친다');
  await page.run(`document.querySelector('canvas').requestPointerLock()`);
  await p.sees('Z 되돌리기', 20); await wait(600);
  expect(await rolling() === 0, '공이 멈추면 구르는 소리도 그친다');
  await p.hold('KeyZ'); await until(async () => !(await p.text()).includes('Z 되돌리기'));
  expect(true, 'Z로 되돌린다');
  await p.hold('KeyW', 500); await wait(300); await p.capture('view-desk-walk');
  clean(page, 'PC');
});
await Promise.all([touch, desk]);
await app.close();
finish();
