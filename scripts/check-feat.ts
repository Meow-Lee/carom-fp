// 상대가 쿠션을 세 번 이상 돌아 득점하면 글자와 소리, 구경꾼이 숨을 죽였다가 환호하는지, 경기가 끝나면 일어나는지, 벽의 점수판이 점수를 보여 주는지 본다. DB는 임시다.
// 사용: node scripts/check-feat.ts [스크린샷 폴더]
import WebSocket from 'ws';
import { startApp } from '../server/app.ts';
import { minCueLift } from '../shared/cue-lift.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { VERSION } from '../shared/protocol.ts';
import type { ClientMsg } from '../shared/protocol.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import { featOf } from '../src/game/feat.ts';
import { until, withBrowser } from './browser.ts';
import { checklist, PASSWORD, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(90);

/** 처음 배치에서 쿠션을 세 번 이상 돌아 득점하는 샷을 찾는다. */
function find(): { shot: Shot; t: number; cushions: number } {
  const balls = openingBalls('three', 0), { table } = SETUPS.three;
  for (let i = 0; i < 4000; i++) {
    const a = i * 2.399963, dir = { x: Math.cos(a), y: Math.sin(a) }, speed = 3 + i % 4;
    const shot = { dirX: dir.x, dirY: dir.y, side: 0.1, top: 0.1, speed, lift: Math.sin(minCueLift(table, balls, 0, dir, 0.1, 0.1)) };
    const feat = featOf('three', simulate(table, balls, 0, shot, false).events, 0);
    if (feat) return { shot, ...feat };
  }
  throw new Error('득점하는 샷을 찾지 못했다');
}
const { shot, t, cushions } = find();

const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
const ws = new WebSocket(app.url.replace('http', 'ws') + 'ws'), send = (m: ClientMsg) => ws.send(JSON.stringify(m));
let shooter = false, over = false;
ws.on('message', d => {
  const m = JSON.parse(String(d));
  if (m.type === 'beat') send({ type: 'beat' });
  if (m.type === 'welcome') send({ type: 'create', options: { kind: 'three', seconds: 40, size: 2, team: false, ranked: false, rules: { finish: true, missPenalty: true } }, target: 1, height: 170 });
  if (m.type === 'state') { shooter = m.state?.phase === 'aim'; over = m.state?.phase === 'over'; }
});
await new Promise(ok => ws.once('open', ok));
send({ type: 'login', nick: '철수', password: PASSWORD, v: VERSION });

await withBrowser('chrome', '1280,900', async page => {
  const { run, errors } = page, u = user(page, shots), look = (x: number, y: number) => run(`document.querySelector('canvas').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: ${x}, movementY: ${y} }))`), score = () => run(`document.querySelector('.score')?.textContent ?? ''`) as Promise<string>;
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.tones = 0; window.OscillatorNode = class extends OscillatorNode { constructor(...a) { super(...a); window.tones++; } };` });
  await u.open(app.url, { mode: 'online' });
  await u.login('영희');
  await u.join('철수');
  await until(() => shooter);
  await u.press('경기장으로');
  await u.sees('철수 님이 칠 차례');
  await look(260, -60);
  // 구경꾼의 반응은 화면의 글자로 나오지 않으므로 불린 순서를 적어 둔다
  await run(`import('/src/game/crowd.ts').then(({ Crowd: { prototype: c } }) => { const { react } = c; window.moods = []; c.react = function (kind, ...a) { window.moods.push(kind); react.call(this, kind, ...a); }; })`);
  const moods = () => run('window.moods.join()') as Promise<string>;
  send({ type: 'shot', shot });
  await until(() => run(`!!document.querySelector('.feat')`), t + 4);
  const said = await run(`document.querySelector('.feat').textContent`) as string;
  expect(said.includes(`${cushions}쿠션!`), `두 번째 공에 닿는 순간 알린다: ${said}`);
  expect(await moods() === 'hush,wow', `숨을 죽이고 보다가 환호한다: ${await moods()}`);
  await wait(450);
  await u.capture('feat');
  await wait(900);
  await u.capture('feat-crowd');
  await until(() => run(`!document.querySelector('.feat')`), 4);
  expect(true, '글자는 저절로 사라진다');
  await u.sees('득점 +1', 25);
  expect(await run('window.tones') > 4, '소리를 낸다');
  expect(/철수1/.test(await score()), `점수가 오른다: ${await score()}`);

  await u.hold('Tab');
  await wait(800);
  expect(await score() === '' && (await u.text()).includes('Tab'), '점수판에 다가가면 위쪽 점수는 감춘다');
  await u.capture('board');
  await u.hold('KeyS', 60); await wait(600);
  expect((await score()).includes('철수'), '움직이면 돌아온다');
  await u.hold('Tab'); await wait(100); await u.hold('Tab'); await wait(600);
  expect((await score()).includes('철수'), '한 번 더 눌러도 돌아온다');
  await u.capture('board-back');

  // 먼저 친 철수가 1점을 채웠으니 영희의 마지막 이닝이다. 이 샷이 빗나가든 들어가든 경기가 끝난다
  await look(-260, 60);
  for (let i = 0; i < 12 && (await u.text()).includes('가까이 걸어가세요'); i++) await u.hold('KeyW', 450);
  await u.hold('KeyE');
  await wait(700);
  await u.capture('last-aim');
  await u.stroke(20);
  expect((await u.text()).includes('멈추면'), `마지막 샷을 친다: ${await u.text()}`);
  await until(async () => (await moods()).endsWith('win'), 30).catch(async () => { console.error(await u.text()); await u.capture('win-missing'); });
  expect((await moods()).endsWith('win'), `경기가 끝나면 모두 일어난다: ${await moods()}`);
  await wait(1100);
  await u.capture('win');

  // 기권이나 시간 초과로 끝난 경기도 반긴다
  await until(() => over, 10);
  await run('window.moods = []');
  send({ type: 'rematch' });
  await u.hold('KeyR');
  await until(() => shooter, 10);
  await wait(300);
  send({ type: 'resign' });
  await until(async () => (await moods()) !== '', 5).catch(() => {});
  expect(await moods() === 'win', `기권으로 끝나도 일어난다: ${await moods()}`);
  for (const e of errors) console.error(e);
  expect(errors.length === 0, '오류 없음');
});
ws.close();
await app.close();
finish();
