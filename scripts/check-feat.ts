// 상대가 쿠션을 세 번 이상 돌아 득점하면 글자와 소리, 구경꾼의 환호가 나오는지, 벽의 점수판이 점수를 보여 주는지 본다. DB는 임시다.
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
const { expect, finish } = checklist(60);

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
let shooter = false;
ws.on('message', d => {
  const m = JSON.parse(String(d));
  if (m.type === 'beat') send({ type: 'beat' });
  if (m.type === 'welcome') send({ type: 'create', options: { kind: 'three', seconds: 40, size: 2, team: false, ranked: false, rules: { finish: true, missPenalty: true } }, target: 10, height: 170 });
  if (m.type === 'state') shooter = m.state?.phase === 'aim';
});
await new Promise(ok => ws.once('open', ok));
send({ type: 'login', nick: '철수', password: PASSWORD, v: VERSION });

await withBrowser('chrome', '1280,900', async page => {
  const { run, errors } = page, u = user(page, shots), score = () => run(`document.querySelector('.score')?.textContent ?? ''`) as Promise<string>;
  await page.send('Page.addScriptToEvaluateOnNewDocument', { source: `window.tones = 0; window.OscillatorNode = class extends OscillatorNode { constructor(...a) { super(...a); window.tones++; } };` });
  await u.open(app.url, { mode: 'online' });
  await u.login('영희');
  await u.join('철수');
  await until(() => shooter);
  await u.press('경기장으로');
  await u.sees('철수 님이 칠 차례');
  await u.turn(260, -60);
  send({ type: 'shot', shot });
  await until(() => run(`!!document.querySelector('.feat')`), t + 4);
  const said = await run(`document.querySelector('.feat').textContent`) as string;
  expect(said.includes(`${cushions}쿠션!`), `두 번째 공에 닿는 순간 알린다: ${said}`);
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
  for (const e of errors) console.error(e);
  expect(errors.length === 0, '오류 없음');
});
ws.close();
await app.close();
finish();
