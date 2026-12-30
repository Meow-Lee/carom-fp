// 실제 브라우저(Chrome, Edge)에서 계산 결과가 Node와 같은지 보고, Chrome에서는 키 입력부터 샷까지 게임을 조작해 본다.
// 사용: node scripts/check-browser.ts [스크린샷 폴더]
import { existsSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { BROWSERS, until, withBrowser } from './browser.ts';
import type { Send } from './browser.ts';

const shots = process.argv[2];
setTimeout(() => { console.error('70초 안에 끝나지 않아 중단합니다'); process.exit(1); }, 70_000).unref();

const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
const { url } = app;
const names = (Object.keys(BROWSERS) as (keyof typeof BROWSERS)[]).filter(n => existsSync(BROWSERS[n]));
const results = await Promise.all(names.map(check));
await app.close();
process.exit(results.length && results.every(Boolean) && !process.exitCode ? 0 : 1);

function check(name: keyof typeof BROWSERS): Promise<boolean> {
  return withBrowser(name, '1280,1000', async ({ send, run, errors }) => {
    await send('Page.navigate', { url: `${url}debug.html` });
    const same: string = await until(() => run(`document.getElementById('same')?.textContent`));
    console.log(`[${name}] ${same}`);
    if (name === 'chrome') await play(send, run);
    for (const e of errors) console.error(`[${name}] 오류: ${e}`);
    return same.includes('일치') && errors.length === 0;
  });
}

async function play(send: Send, run: (js: string) => Promise<any>): Promise<void> {
  const wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));
  const shot = async (name: string) => {
    if (shots) writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  };
  const key = (type: 'keyDown' | 'keyUp', code: string) => send('Input.dispatchKeyEvent', { type, code, key: code.replace('Key', '').toLowerCase() });
  const hold = async (code: string, ms: number) => { await key('keyDown', code); await wait(ms); await key('keyUp', code); };
  const mouse = (type: string, x: number, y: number, button = 'none') => send('Input.dispatchMouseEvent', { type, x, y, button, buttons: button === 'left' || type === 'drag' ? 1 : 0, clickCount: 1 });
  const text = () => run(`document.querySelector('.hud')?.innerText.replace(/\\s+/g, ' ') ?? '(메뉴)'`);
  const expect = (ok: unknown, what: string) => { console.log(`  ${ok ? '통과' : '실패'}: ${what}`); if (!ok) process.exitCode = 1; };

  await send('Page.navigate', { url });
  await until(() => run(`document.querySelector('#height')?.value`));
  for (const cm of [140, 170, 200]) {
    await run(`{ const i = document.querySelector('#height'); i.focus(); i.select(); }`);
    await send('Input.insertText', { text: String(cm) });
    await wait(700);
    await shot(`stand-${cm}`);
  }
  expect(await run(`JSON.parse(localStorage['carom.settings']).height`) === 200, '입력한 키가 저장된다');
  const fps = await run(`new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 1500 ? requestAnimationFrame(f) : ok(n / 1.5); }; requestAnimationFrame(f); })`);
  console.log(`  초당 화면 수: ${fps.toFixed(0)}, 그래픽: ${await run(`{ const g = document.createElement('canvas').getContext('webgl2'); g.getParameter(g.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL) }`)}`);

  /** 하던 경기를 그만두고 설정으로 돌아간다 */
  const leave = () => run(`[...document.querySelectorAll('.menu button')].find(b => b.textContent === '경기 그만두고 설정으로').click()`).then(() => until(() => run(`!!document.querySelector('#height')`)));
  for (const cm of [140, 200]) {
    if (await run(`!document.querySelector('.menu')`)) { await run('document.exitPointerLock()'); await wait(1600); await leave(); }
    await run(`{ const i = document.querySelector('#height'); i.focus(); i.select(); }`);
    await send('Input.insertText', { text: String(cm) });
    const at = await run(`{ const b = document.querySelector('.menu button[type=submit]').getBoundingClientRect(); [b.x + 50, b.y + 10] }`);
    await mouse('mousePressed', at[0], at[1], 'left');
    await mouse('mouseReleased', at[0], at[1], 'left');
    await wait(400);
    expect(await run('!!document.pointerLockElement'), `키 ${cm}cm로 시작`);
    await hold('KeyW', 900); console.log('  걷기:', await text()); await shot(`walk-${cm}`); await hold('KeyE', 30);
    await wait(700);
    await shot(`stance-${cm}`);
  }
  expect((await text()).includes('왼쪽 버튼'), '엎드리기');
  await hold('KeyA', 500);
  console.log('  당점 이동 뒤:', await text());
  await mouse('mousePressed', 640, 400, 'left');
  let y = 400;
  for (let i = 0; i < 12; i++) { await mouse('mouseMoved', 640, y += 20, 'left'); await wait(8); }
  await shot('pull');
  for (let i = 0; i < 12 && !(await text()).includes('멈추면'); i++) { await mouse('mouseMoved', 640, y -= 60, 'left'); await wait(8); }
  await mouse('mouseReleased', 640, y, 'left');
  const after = await text();
  expect(after.includes('방금 샷'), `마우스로 치기: ${after}`);
  await wait(1200);
  await shot('rolling');

  const click = (js: string) => run(`(${js}).click()`);
  const start = async () => {
    const at = await run(`{ const b = document.querySelector('.menu button[type=submit]'); b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); [r.x + 50, r.y + 10] }`);
    await mouse('mousePressed', at[0], at[1], 'left');
    await mouse('mouseReleased', at[0], at[1], 'left');
    await wait(400);
  };
  const stroke = async () => {
    await mouse('mousePressed', 640, 400, 'left');
    let y = 400;
    for (let i = 0; i < 12; i++) { await mouse('mouseMoved', 640, y += 20, 'left'); await wait(8); }
    for (let i = 0; i < 14; i++) { await mouse('mouseMoved', 640, y -= 25, 'left'); await wait(8); }
    await mouse('mouseReleased', 640, y, 'left');
  };

  await key('keyDown', 'KeyQ'); await key('keyUp', 'KeyQ');
  await wait(150); await shot('chalk-1'); await wait(550); await shot('chalk-2');
  await run('document.exitPointerLock()');
  await until(() => run(`!!document.querySelector('.menu')`));
  await leave();
  await click(`document.querySelector('input[value=four]')`);
  await wait(1600);
  await shot('ai-menu');
  await start();
  expect(/나 0 .*AI 0 /.test(await text()), 'AI와 대결 시작');
  await hold('KeyW', 900);
  await hold('KeyE', 30);
  await wait(600);
  await stroke();
  await until(() => run(`!!document.querySelector('.call')`), 25);
  await shot('match-call');
  const board = await text();
  expect(/차례|마무리/.test(board), `판정과 차례 표시: ${board}`);
}
