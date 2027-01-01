// 휴대폰 크기의 화면을 손가락 입력으로 조작해 본다. 온라인은 PC 화면과 대결한다. DB는 임시다.
// 사용: node scripts/check-touch.ts [https://주소] [스크린샷 폴더]   주소를 주면 AI 대전만 본다
import WebSocket from 'ws';
import { startApp } from '../server/app.ts';
import type { Note } from '../server/feedback.ts';
import { VERSION } from '../shared/protocol.ts';
import type { ClientMsg } from '../shared/protocol.ts';
import { until, withBrowser } from './browser.ts';
import type { Page } from './browser.ts';
import { phone } from './phone.ts';
import { checklist, PASSWORD, user, wait } from './user.ts';

const args = process.argv.slice(2), live = args.find(a => a.startsWith('https://')), shots = args.find(a => a !== live);
const { expect, finish } = checklist(170);
const notes: Note[] = [];
const app = live ? { url: live, close: async () => {} } : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:', post: async n => { notes.push(n); return true; } });

/** 버튼과 글이 화면 밖으로 나가거나 서로 겹치는 것을 찾는다. */
const overlaps = (page: Page) => page.run(`{
  const boxes = [...document.querySelectorAll('.hud :is(button, .cue, .stick, .gaze, .spin, .score, .clock, .call, .hint, .speed, .drunk)')].filter(e => e.checkVisibility({ visibilityProperty: true }) && (e.innerText?.trim() !== '' || e.ariaLabel)).map(e => [e.className || e.textContent || e.ariaLabel, e.getBoundingClientRect()]);
  const out = boxes.filter(([, r]) => r.left < 0 || r.top < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1).map(([n]) => n + ' 밖');
  for (const [i, [a, p]] of boxes.entries()) for (const [b, q] of boxes.slice(i + 1)) if (Math.min(p.right, q.right) - Math.max(p.left, q.left) > 2 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 2) out.push(a + ' × ' + b);
  out.join(', ')
}`) as Promise<string>;

const alone = withBrowser('chrome', '1000,800', async page => {
  const p = await phone(page, 667, 375, shots), clean = async (when: string) => { const bad = await overlaps(page); expect(!bad, `작은 화면에서 겹치지 않는다(${when})${bad && `: ${bad}`}`); };
  await p.open(app.url, { kind: 'three', level: 'easy' });
  /** 내 차례가 되어 칠 수 있을 때까지. AI가 이어서 득점하면 오래 걸린다 */
  const myTurn = () => until(() => page.run(`!!(${p.button('공치기')})`), 60);
  expect(await page.run(`[...document.querySelectorAll('input[name="방식"]')].map(i => i.value).join()`) === 'solo,ai,online', '방식은 혼자 치기, AI 대전, 온라인 셋이다');
  await p.capture('touch-menu');
  expect(await page.run(`[...document.querySelectorAll('.menu fieldset label')].every(l => l.getBoundingClientRect().width > l.getBoundingClientRect().height)`), '메뉴의 고르는 글자가 세로로 꺾이지 않는다');
  expect(!(await p.text()).includes('WASD') && (await p.text()).includes('화면 밀기'), '메뉴에 손동작을 알려 준다');
  expect(!/삑사리|난입/.test(await p.text()), '메뉴에서 돌발 상황을 미리 알려 주지 않는다');
  const full = (on: boolean) => until(() => page.run(`!!document.fullscreenElement === ${on}`));
  await p.tap('전체 화면'); await full(true);
  await p.tap('전체 화면 끄기'); await full(false);
  // 장소를 바꾸면 저장되고, 그 모델을 읽는다
  const pickVenue = (v: string) => page.run(`document.querySelector('input[name="장소"][value=${v}]').click()`), loaded = (v: string) => until(() => page.run(`performance.getEntriesByType('resource').some(e => e.name.endsWith('venues/${v}.glb') && e.responseEnd > 0)`), 20);
  for (const v of ['rooftop', 'hanok']) { await pickVenue(v); await loaded(v); await wait(700); await p.capture(`touch-menu-${v}`); }
  expect(await page.run(`JSON.parse(localStorage['carom.settings']).venue`) === 'hanok', '장소를 고르면 저장된다');
  await p.tap('대결 시작');
  await p.sees('흰 공을 칠 차례');
  await wait(500);
  expect(!await page.run('!!document.fullscreenElement'), '전체 화면을 끄면 시작할 때도 켜지 않는다');
  await p.tap('전체 화면'); await full(true);
  await p.capture('touch-full');
  await p.tap('메뉴'); await p.tap('이어서 하기'); await p.sees('흰 공을 칠 차례'); await full(true);
  await p.tap('전체 화면 끄기'); await full(false);
  expect(true, '경기 화면에서도 전체 화면을 켜고 끈다');
  // 전화가 오거나 화면이 잠겨 소리가 멈춘 것처럼 한다
  const playing = () => until(() => page.run(`sounds.at(-1).state === 'running'`));
  await playing();
  await page.run(`sounds.at(-1).suspend()`); await playing();
  expect(await page.run('sounds.length') === 1, '소리가 멈추면 다시 켠다');
  await page.run(`{ const s = sounds.at(-1); s.resume = () => new Promise(() => {}); s.suspend(); }`);
  await p.press(333, 90, 30); await wait(1100); await p.press(333, 90, 30);
  await playing();
  expect(await page.run(`sounds.length === 2 && sounds[0].state === 'closed'`), '눌러도 켜지지 않으면 소리 장치를 새로 만든다');
  await clean('서 있을 때');
  const places = () => page.run(`JSON.stringify([...document.querySelectorAll('.ring button')].map(b => [b.textContent, b.getBoundingClientRect().x, b.getBoundingClientRect().y]))`), before = await places();
  await p.capture('touch-walk');
  // 조이스틱으로 공 가까이 걸어가 그 자리에서 엎드린다
  const stick = await p.box(`document.querySelector('.stick')`), cx = stick.x + stick.w / 2, cy = stick.y + stick.h / 2;
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
  await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - 50 }] });
  await wait(500);
  // 조이스틱을 놓지 않은 채 다른 손가락으로 누른다. 휴대폰은 이럴 때 click을 보내지 않는다
  for (const label of ['점프', '초크칠']) {
    const b = await p.box(p.button(label)), walking = { x: cx, y: cy - 50, id: 0 };
    await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [walking, { x: b.x + b.w / 2, y: b.y + b.h / 2, id: 1 }] });
    await wait(60);
    await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    expect(await until(() => page.run(`[...document.querySelectorAll('button')].find(b => b.textContent === '${label}').disabled`), 1).then(() => true, () => false), `걸으면서 ${label} 버튼을 누른다`);
    await until(() => page.run(`!!(${p.button(label)})`), 5);
  }
  await clean('공 가까이');
  expect(await places() === before, '할 수 있는 것이 달라져도 버튼은 자리를 옮기지 않는다');
  await p.tap('점프');
  await until(() => page.run(`[...document.querySelectorAll('button')].find(b => b.textContent === '점프').disabled`));
  await until(() => page.run(`!!(${p.button('점프')})`), 3);
  expect(true, '뛰어올랐다 내려온다');
  await p.tap('공치기');
  await p.sees('일어나기', 1.5); // 공이 가까우면 걷지 않고 바로 엎드린다. 다 엎드릴 때까지 기다리지 않고 눌러도 바뀌어야 한다
  await p.tap('왼손으로');
  await until(() => page.run(`!!(${p.button('오른손으로')})`));
  await wait(500);
  await clean('왼손');
  await p.capture('touch-left');
  await p.tap('일어나기');
  await until(() => page.run(`!!document.querySelector('.stick')`));
  expect(true, '걸어 다니다 그 자리에서 엎드리고, 손을 바꾼다');
  // 공에서 멀어진 뒤 누르면 걸어가서 엎드린다. 걸어가는 동안에도 뛰고 초크칠할 수 있다
  await p.hold(667, 375);
  await page.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
  await page.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy + 50 }] });
  await wait(1500);
  await page.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await p.tap('공치기');
  await p.tap('초크칠');
  await p.sees('초크칠하는 중', 1.5);
  await p.tap('점프');
  await p.sees('일어나기', 8);
  expect(true, '걸어가는 동안 초크칠하고 뛴 뒤 엎드린다');
  await wait(600);
  await clean('엎드렸을 때');
  await p.capture('touch-stance');
  await p.swipe(200, 180, 160, 0);
  await p.press(40, 340, 300);
  const ball = await p.box(`document.querySelector('.spin svg')`);
  const tip = (): Promise<string> => page.run(`document.querySelector('.spin > svg').ariaLabel`), finger = (type: string, x = 0, y = 0) => page.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
  // 가장자리를 잡아도 점이 튀지 않고, 민 만큼만 움직인다. 누르는 동안 손가락 위쪽에 크게 보인다
  const ex = ball.x + ball.w * 0.8, ey = ball.y + ball.h * 0.75;
  await finger('touchStart', ex, ey); await wait(80);
  expect(await tip() === '당점 좌우 0, 상하 0', `눌러도 당점이 튀지 않는다: ${await tip()}`);
  for (let i = 1; i <= 6; i++) { await finger('touchMove', ex + ball.w * 0.025 * i, ey + ball.h * 0.1 / 6 * i); await wait(16); }
  await wait(60);
  expect(/좌우 0\.(19|2)\d*, 상하 -0\.1[23]/.test(await tip()), `민 만큼만 당점을 옮긴다: ${await tip()}`);
  const loupe = await p.box(`document.querySelector('.loupe')`);
  expect(loupe.y >= 0 && loupe.x >= 0 && loupe.y + loupe.h < ball.y && /오른쪽 0\.\d+\s+아래 0\.\d+/.test(await page.run(`document.querySelector('.loupe').innerText`)), `누르는 동안 위쪽에 크게 보인다: ${await page.run(`document.querySelector('.loupe').innerText`)}`);
  await p.capture('touch-loupe');
  await finger('touchMove', ex + 300, ey); await wait(60);
  const far = await tip();
  await finger('touchMove', ex + 290, ey); await wait(60);
  expect(await tip() !== far, `끝까지 밀었다가 되돌리면 바로 따라온다: ${far} → ${await tip()}`);
  await finger('touchEnd'); await wait(80);
  expect(!await page.run(`!!document.querySelector('.loupe')`), '떼면 큰 그림이 사라진다');
  await wait(400);
  for (let i = 0; i < 2; i++) { await finger('touchStart', ex, ey); await finger('touchMove', ex + 1, ey + 1); await finger('touchEnd'); await wait(60); }
  expect(await tip() === '당점 좌우 0, 상하 0', '두 번 누르면 가운데로 돌아간다');
  await p.tap('예상 경로'); await p.sees('예상 경로 ● 약하게 2.1 ● 세게 3.9 m/s', 3); await wait(500);
  await clean('예상 경로를 켰을 때');
  await p.capture('touch-forecast');
  await p.tap('예상 경로'); await wait(200);
  expect(!(await p.text()).includes('약하게'), '예상 경로를 켜고 끈다');
  await p.shoot(9);
  expect(/방금 샷 [\d.]+ m\/s/.test(await p.text()), `당겼다가 밀어 친다: ${await p.text()}`);
  await wait(700);
  expect(await page.run('sounds.at(-1).played > 0'), '새로 만든 장치로 소리를 낸다');
  await p.capture('touch-rolling');
  await myTurn();
  await p.tap('초크칠');
  await p.sees('초크칠하는 중');
  await p.tap('맥주');
  await p.sees('마시는 중', 8);
  await p.capture('touch-beer');
  await p.sees('취기');
  expect(true, '냉장고까지 걸어가 맥주를 마신다');
  await p.hold(375, 667);
  await wait(500);
  await clean('세로로 서 있을 때');
  await p.capture('touch-portrait');
  // 카메라 구멍이 위쪽을 가리는 휴대폰
  await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 47, bottom: 34 } }); await wait(300);
  const menu = await p.box(p.button('메뉴')), hit = await p.box(p.button('공치기'));
  expect(menu.y >= 47 && hit.y + hit.h <= 667 - 34, `카메라 구멍과 아래쪽 막대를 피한다: 메뉴 ${menu.y}, 공치기 아래 ${hit.y + hit.h}`);
  await clean('카메라 구멍이 있을 때');
  await p.capture('touch-notch');
  await page.send('Emulation.setSafeAreaInsetsOverride', { insets: { top: 0, bottom: 0 } }); await wait(300);
  await p.tap('공치기'); await p.sees('일어나기', 8); await wait(600);
  await clean('세로로 엎드렸을 때');
  await p.capture('touch-portrait-stance');
  const low = await p.box(`document.querySelector('.spin svg')`);
  await finger('touchStart', low.x + 30, low.y + 60); await finger('touchMove', low.x + 45, low.y + 40); await wait(80);
  const tall = await p.box(`document.querySelector('.loupe')`);
  expect(tall.x >= 0 && tall.x + tall.w <= 375 && tall.y >= 0, '세로에서도 큰 그림이 화면 안에 있다');
  await p.capture('touch-portrait-loupe');
  await finger('touchEnd');
  await p.tap('예상 경로'); await wait(500); await clean('세로, 예상 경로'); await p.capture('touch-portrait-forecast');
  await p.shoot(9);
  expect(/방금 샷 [\d.]+ m\/s/.test(await p.text()), '세로로 들고도 친다');
  await myTurn();
  await clean('세로로 친 뒤');
  await p.hold(667, 375); await wait(400);
  await p.tap('메뉴');
  await until(() => page.run(`!!document.querySelector('.menu')`));
  await p.hold(375, 667);
  await wait(300);
  await p.capture('touch-menu-portrait');
  expect(true, '세로에서도 메뉴로 나온다');
  await p.hold(667, 375);

  await p.tap('경기 그만두고 설정으로');
  // 온라인에 접속하지 않은 사람도 의견을 보낼 수 있다
  if (!live) {
    await p.tap('의견 보내기');
    await p.fill('feedback', '큐가 조금 짧아요');
    await p.capture('touch-feedback');
    await p.tap('보내기');
    await p.sees('보냈습니다');
    await until(() => notes.length);
    expect(notes[0].text === '큐가 조금 짧아요' && notes[0].touch && notes[0].nick === null, '접속하지 않고도 의견을 보낸다');
  }

  // AI와 한 번씩 주고받는다
  await p.open(app.url, { mode: 'ai', kind: 'four', level: 'easy' });
  await p.tap('대결 시작');
  await p.tap('공치기');
  await p.sees('일어나기', 8);
  await wait(600);
  await p.capture('touch-opening');
  await clean('4구 초구');
  await p.tap('공 바꾸기'); await wait(900);
  await p.capture('touch-opening-near');
  await p.tap('공 바꾸기'); await wait(900);
  expect(true, '초구에 맞힐 공을 바꾼다');
  await p.swipe(150, 180, 220, 0, 8);
  await p.shoot(5);
  await p.sees('AI가 칠 차례', 15);
  await clean('AI 차례');
  expect(await page.run(`[...document.querySelectorAll('button')].find(b => b.textContent === '공치기')?.disabled === true`), '내 차례가 아니면 공치기 버튼이 흐리게 남는다');
  await p.tap('점수판'); await wait(700);
  expect(await page.run(`!document.querySelector('.score')`), '점수판을 가까이서 본다');
  await p.capture('touch-board');
  await p.hold(375, 667); await wait(500); await p.capture('touch-board-portrait');
  await p.hold(667, 375); await wait(300);
  await p.tap('닫기'); await wait(600);
  await p.hold(375, 667); await wait(400);
  await clean('세로, AI 차례');
  await p.capture('touch-ai-portrait');
  await p.hold(667, 375); await wait(400);
  console.log(`AI가 칠 때 초당 ${await p.fps()}장`);
  await p.sees('칠 차례입니다', 30);
  expect(true, 'AI와 대결한다');
  for (const e of page.errors) console.error(e);
  expect(page.errors.length === 0, '오류 없음');
});

/** 화면 없이, 목록의 첫 방에 들어오는 사람 */
function extra(nick: string): Promise<{ send(m: ClientMsg): void; close(): void }> {
  const ws = new WebSocket(app.url.replace('http', 'ws') + 'ws'), send = (m: ClientMsg) => ws.send(JSON.stringify(m));
  return new Promise(ok => ws.on('message', d => {
    const m = JSON.parse(String(d));
    if (m.type === 'beat') send({ type: 'beat' });
    if (m.type === 'rooms' && m.rooms[0]) { send({ type: 'join', room: m.rooms[0].room, target: 10, height: 170 }); ok({ send, close: () => ws.close() }); }
  }).on('open', () => send({ type: 'login', nick, password: PASSWORD, v: VERSION })));
}

const together = live ? null : withBrowser('chrome', '1000,800', mobile => withBrowser('edge', '1200,800', async desk => {
  const p = await phone(mobile, 844, 390, shots), d = user(desk, shots);
  await p.open(app.url, { mode: 'online', size: 4, guide: true, venue: 'rooftop' });
  const enter = async (nick: string) => { await p.fill('nick', nick); await p.fill('password', PASSWORD); await p.tap('접속하기'); };
  await enter('Admin'); await p.sees('쓸 수 없는 닉네임');
  await p.capture('touch-login');
  await enter('민준'); await p.sees('민준 님으로 접속했습니다');
  await p.tap('내 설정'); await p.tap('닉네임 바꾸기'); await p.fill('rename', '민수');
  await p.capture('touch-rename');
  await p.tap('바꾸기'); await p.sees('민수 님으로 접속했습니다');
  expect(true, 'Admin은 쓸 수 없고, 닉네임을 바꿀 수 있다');
  await d.open(app.url, { mode: 'online', guide: true, venue: 'hanok' });
  await d.login('영희');
  await d.host();
  await p.sees('영희 1/2명', 3);
  await p.capture('touch-rooms');
  await p.tap('참가'); await p.sees('영희 님의 방 (');
  await p.capture('touch-join');
  await p.tap('방 목록으로'); await d.press('방 닫기'); await p.sees('지금은 기다리는 방이 없습니다', 3);
  expect(true, '방 목록이 저절로 바뀐다');
  await p.tap('새 방 만들기'); await p.tap('방 만들기'); await p.sees('방 목록에 올렸습니다');
  await d.join('민수');
  await p.sees('영희');
  const others = [await extra('철수'), await extra('지우')];
  await p.tap('경기장으로'); await d.press('경기장으로');
  await p.sees('흰 공을 칠 차례');
  others[0].send({ type: 'chat', text: '휴대폰으로도 되네요' });
  await p.sees('휴대폰으로도 되네요');
  const bad = await overlaps(mobile);
  expect(!bad, `네 명 점수판이 겹치지 않는다${bad && `: ${bad}`}`);
  await p.capture('touch-four');
  await p.tap('채팅');
  await until(() => mobile.run(`document.activeElement?.ariaLabel === '채팅'`));
  // 자판이 올라오며 화면을 줄이는 브라우저처럼 한다
  const tall = () => mobile.run(`document.querySelector('canvas').clientHeight`), full = await tall();
  await p.hold(844, 180); await wait(200);
  expect(await tall() === full, '채팅을 쓰는 동안 화면이 납작해지지 않는다');
  await p.capture('touch-typing');
  await mobile.send('Input.insertText', { text: '안녕하세요' });
  await mobile.send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 });
  await d.sees('안녕하세요');
  await p.hold(844, 390); await wait(700);
  expect(await tall() === full && await mobile.run(`document.querySelector('canvas').style.height === ''`), '다 쓰면 화면 크기가 돌아온다');
  await p.hold(390, 844); await wait(400);
  const upright = await overlaps(mobile);
  expect(!upright, `세로에서 네 명 점수판이 겹치지 않는다${upright && `: ${upright}`}`);
  await p.capture('touch-four-portrait');
  await p.hold(844, 390); await wait(300);
  expect(true, '채팅을 주고받는다');
  await p.tap('공치기');
  await p.sees('일어나기', 8);
  await wait(600);
  // 설정이 켜져 있어도 온라인에서는 예상 경로가 없다
  expect(!/예상 경로/.test(await p.text()) && !await mobile.run(`[...document.querySelectorAll('button')].some(b => b.textContent === '예상 경로')`), '온라인에는 예상 경로가 없다');
  await p.swipe(200, 200, 200, 0);
  await d.capture('touch-seen');
  await p.shoot(5);
  await Promise.all([p.sees('영희 님이 칠 차례', 20), d.sees('영희 차례', 20)]);
  const board = (page: Page) => page.run(`document.querySelector('.score').textContent`);
  expect(await board(mobile) === await board(desk), '휴대폰에서 친 샷이 PC 화면과 같다');
  for (const page of [mobile, desk]) { for (const e of page.errors) console.error(e); expect(page.errors.length === 0, '온라인 화면 오류 없음'); }
  for (const o of others) o.close();
}));
await Promise.all([alone, together]);
await app.close();
finish();
