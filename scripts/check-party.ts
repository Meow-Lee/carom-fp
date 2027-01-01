// 온라인 대결에서 채팅, 맥주, 하카, 삑사리, 난입이 두 화면에서 같은지 Chrome과 Edge로 확인한다. DB는 임시다.
// 사용: node scripts/check-party.ts [스크린샷 폴더]
import { SETUPS } from '../shared/setups.ts';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(100);
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
const { random } = Math;
await withBrowser('chrome', '1280,900', host => withBrowser('edge', '1280,900', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  const board = async (p: typeof a) => (await p.text()).match(/민수.*?이닝.*?이닝/)?.[0];

  await Promise.all([a, b].map(p => p.open(app.url, { mode: 'online' })));
  await a.login('민수'); await b.login('영희');
  await a.host();
  await a.say('먼저 와서 기다려요');
  await a.sees('먼저 와서 기다려요');
  await a.capture('chat-waiting');
  await b.join('민수');
  await a.sees('영희 님과 대결 중');
  await b.sees('먼저 와서 기다려요');
  expect(true, '기다리며 한 말을 들어온 사람도 본다');
  await Promise.all([a.press('경기장으로'), b.press('경기장으로')]);
  await b.sees('민수 님이 칠 차례');

  // 손님이 냉장고까지 물러나 맥주를 마신다. 방장은 그쪽을 본다
  await b.hold('KeyS', 400);
  await b.sees('1 맥주');
  await a.hold('KeyW', 700);
  await b.say('안녕하세요 <b>반갑습니다</b> 🎱');
  await a.sees('영희안녕하세요 <b>반갑습니다</b> 🎱');
  await b.hold('Digit1');
  await wait(1300);
  await a.capture('rival-drinks');
  expect(true, '채팅이 상대 화면에 글자 그대로 보인다');
  await b.sees('취기');
  expect(true, '상대 차례에도 마신다');

  // 쓰는 동안에는 단축키가 듣지 않는다
  await a.sees('E 엎드리기');
  await host.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Enter', key: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
  await until(() => host.run(`document.activeElement?.ariaLabel === '채팅'`));
  await a.hold('KeyE'); await a.hold('KeyW', 300);
  expect((await a.text()).includes('E 엎드리기'), '채팅을 쓰는 동안 단축키가 멈춘다');
  await a.capture('chat-typing');
  await host.send('Input.dispatchKeyEvent', { type: 'keyDown', code: 'Enter', key: 'Enter', text: '\r', windowsVirtualKeyCode: 13 });
  await until(() => host.run(`!document.querySelector('.feed input')`));

  /** 공이 없는 쪽으로 약하게 치거나(빡), 그대로 세게 친다. spin이면 회전을 끝까지 준다 */
  const play = async (p: typeof a, hard = false, spin = false) => {
    // 앞서 친 공이 멀리 갔으면 친 방향으로 따라 걷는다
    await until(async () => /E 엎드리기|가까이 걸어가세요/.test(await p.text()), 15);
    for (let i = 0; i < 6 && (await p.text()).includes('가까이 걸어가세요'); i++) await p.hold('KeyW', 450);
    await p.sees('E 엎드리기', 2).catch(async e => { console.error(await p.text()); await p.capture('party-lost'); throw e; });
    await p.hold('KeyE');
    await wait(550);
    if (!hard) await p.turn(1400);
    if (spin) await p.hold('KeyD', 1100);
    await p.stroke(hard ? 55 : 5);
  };
  await play(a);
  await b.sees('T 세러머니');
  await b.hold('KeyT');
  await a.sees('영희 님이 도발합니다');
  // 추는 사람은 걷고 뛸 수 있고, 나머지는 끝날 때까지 움직이거나 엎드릴 수 없다
  const WATCH = '세러머니가 끝나면';
  for (const page of [host, guest]) await page.run(`{ const send = WebSocket.prototype.send; WebSocket.prototype.send = function (d) { const m = JSON.parse(d); if (m.type === 'pose') { window.pose = m.pose; window.top0 = Math.max(window.top0 ?? 0, m.pose.up); } return send.call(this, d); }; }`);
  const spot = async (p: typeof host) => { await until(() => p.run('!!window.pose')); await wait(1100); return p.run('[pose.fx, pose.fy]') as Promise<[number, number]>; };
  const [still, danced] = await Promise.all([spot(host), spot(guest)]);
  await Promise.all([b.hold('KeyA', 700), a.hold('KeyW', 700)]);
  await b.hold('Space'); await a.hold('KeyE'); await a.hold('Space');
  await wait(450);
  await Promise.all([a.capture('rival-haka'), b.capture('my-haka')]);
  expect((await b.text()).includes('세러머니 중'), '상대가 하는 세러머니가 보인다');
  const moved = (from: [number, number], to: [number, number]) => Math.hypot(to[0] - from[0], to[1] - from[1]), [stay, went] = await Promise.all([host, guest].map(p => p.run('[pose.fx, pose.fy]')));
  expect(moved(danced, went) > 0.5 && await guest.run('top0 > 0.2 && pose.act !== null'), `추면서 걷고 뛴다: ${moved(danced, went).toFixed(2)}m`);
  expect((await a.text()).includes(WATCH) && !(await a.text()).includes('일어나기') && moved(still, stay) < 0.01 && await host.run('top0 === 0'), '보는 사람은 끝날 때까지 움직이지 못하고 춤추는 사람을 본다');
  await b.hold('KeyD', 700);
  await until(async () => !(await a.text()).includes(WATCH), 6);
  const back = await host.run('[pose.fx, pose.fy]');
  await a.hold('KeyS', 250); await wait(150);
  expect(moved(back, await host.run('[pose.fx, pose.fy]')) > 0.1, '끝나면 다시 움직인다');
  await a.hold('KeyW', 250);
  await a.capture('rival-haka-back');

  // 초크칠을 거른 방장의 세 번째 샷에서 삑사리를, 이어서 손님에게 난입을 일으킨다
  // 추면서 걸으면 몸이 가는 쪽을 보므로, 칠 공(노란 공) 옆의 통로로 돌아서서 걷는다
  await wait(1100);
  const { fx, fy, yaw } = await guest.run('pose'), beside = { x: SETUPS.three.balls[1].x, y: 1.3 }, left = Math.atan2(beside.y - fy, beside.x - fx) - yaw;
  // turn은 마우스를 가운데로 옮기는 만큼도 돌므로 쓰지 않는다
  await guest.run(`document.querySelector('canvas').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: ${Math.round(-Math.atan2(Math.sin(left), Math.cos(left)) / 0.0022)} }))`);
  await b.hold('KeyW', 1700);
  await play(b);
  Math.random = () => random() * 0.0005;
  await play(a);
  await until(async () => /E 엎드리기|가까이 걸어가세요/.test(await b.text()), 15);
  Math.random = () => 0.5 + random() * 0.4;
  await play(b);
  await play(a, false, true);
  const slip = await Promise.all([a, b].map(p => p.sees('삑사리!', 3).then(() => true, () => false)));
  expect(slip.every(Boolean), `삑사리가 양쪽 화면에 나온다: ${slip}`);
  let first = true;
  Math.random = () => { if (!first) return random(); first = false; return 0.01; }; // 첫 난수가 난입할지를 정한다
  await play(b, true);
  await Promise.all([a.sees('난입!'), b.sees('난입!')]).catch(async e => { console.error(await a.text(), '|', await b.text()); await b.capture('raid-missing'); throw e; });
  Math.random = random;
  await wait(400);
  await Promise.all([a.capture('raid-host'), b.capture('raid-guest')]);
  expect(true, '난입이 양쪽 화면에 나온다');
  await Promise.all([a, b].map(p => until(async () => !/멈추면|삑사리!/.test(await p.text()), 15)));
  await wait(300);
  expect(await board(a) && await board(a) === await board(b), `점수가 같다: ${await board(a)} / ${await board(b)}`);

  await host.send('Page.navigate', { url: app.url });
  await a.sees('경기장으로');
  await until(() => host.run(`!!document.querySelector('.talk')`));
  expect((await a.text()).includes('먼저 와서 기다려요') && (await a.text()).includes('반갑습니다'), '새로고침해도 채팅이 남는다');
  await a.press('경기장으로');
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
finish();
