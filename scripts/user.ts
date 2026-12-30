// 화면 없는 브라우저의 게임을 사람처럼 다루는 도구
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { until } from './browser.ts';
import type { Page } from './browser.ts';

export const wait = (ms: number) => new Promise(ok => setTimeout(ok, ms));

/** 검사가 만드는 닉네임의 비밀번호 */
export const PASSWORD = 'check1234';

/** 통과와 실패를 적어 두었다가 끝낸다. 정한 시간 안에 끝나지 않으면 중단한다. */
export function checklist(seconds: number) {
  let failed = false;
  setTimeout(() => { console.error(`${seconds}초 안에 끝나지 않아 중단합니다`); process.exit(1); }, seconds * 1000).unref();
  return {
    expect: (ok: unknown, what: string) => { console.log(`${ok ? '통과' : '실패'}: ${what}`); if (!ok) failed = true; },
    finish: () => process.exit(failed ? 1 : 0),
  };
}

/** shots가 있으면 capture한 화면을 그 폴더에 저장한다. */
export function user({ send, run }: Page, shots?: string) {
  const mouse = (type: string, x: number, y: number, held = false) => send('Input.dispatchMouseEvent', { type, x, y, button: held ? 'left' : 'none', buttons: held ? 1 : 0, clickCount: 1 });
  const u = {
    text: (): Promise<string> => run(`(document.querySelector('.hud, .menu')?.innerText ?? '').replace(/\\s+/g, ' ')`),
    sees: (what: string, seconds = 12) => until(async () => (await u.text()).includes(what), seconds),
    fill: async (id: string, value: string) => {
      await until(() => run(`!!document.getElementById('${id}')`));
      await run(`{ const i = document.getElementById('${id}'); i.focus(); i.select(); }`);
      await send('Input.insertText', { text: value });
    },
    press: async (label: string) => {
      const [x, y] = await until(() => run(`{ const b = [...document.querySelectorAll('button')].find(b => [b.textContent, b.ariaLabel].includes(${JSON.stringify(label)})); if (b) { b.scrollIntoView({ block: 'center' }); const r = b.getBoundingClientRect(); [r.x + 20, r.y + 10] } }`));
      await mouse('mousePressed', x, y, true);
      await mouse('mouseReleased', x, y, true);
    },
    /** 온라인 화면에서 닉네임으로 들어간다. 없으면 새로 만들어진다 */
    login: async (nick: string, password = PASSWORD) => {
      await u.fill('nick', nick); await u.fill('password', password);
      await u.press('접속하기');
      await u.sees(`${nick} 님으로 접속했습니다`);
    },
    /** 방을 만들어 목록에 올린다. pick에서 옵션을 고른다 */
    host: async (pick?: () => Promise<unknown>) => {
      await u.press('새 방 만들기');
      await u.sees('샷 제한 시간');
      await pick?.();
      await u.press('방 만들기');
      await u.sees('방 목록에 올렸습니다');
    },
    /** 방 목록에서 그 사람의 방을 골라 들어간다. ready는 참가를 누르기 직전에 할 일 */
    join: async (host: string, ready?: () => Promise<unknown>) => {
      await u.press(`${host} 님의 방에 참가`);
      await u.sees(`${host} 님의 방 (`);
      await ready?.();
      await u.press('대결 참가');
    },
    hold: async (code: string, ms = 30) => {
      await send('Input.dispatchKeyEvent', { type: 'keyDown', code, key: code });
      await wait(ms);
      await send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: code });
    },
    /** 글자를 넣고 Enter를 누른다 */
    say: async (value: string) => {
      const enter = { code: 'Enter', key: 'Enter', windowsVirtualKeyCode: 13 };
      const press = async () => { await send('Input.dispatchKeyEvent', { type: 'keyDown', text: '\r', ...enter }); await send('Input.dispatchKeyEvent', { type: 'keyUp', ...enter }); };
      if (await run(`!!document.querySelector('.hud')`)) { await press(); await until(() => run(`document.activeElement?.ariaLabel === '채팅'`)); }
      else await run(`document.querySelector('.talk input').focus()`);
      await send('Input.insertText', { text: value });
      await press();
    },
    turn: async (dx: number, dy = 0) => {
      // 창 밖으로 나가는 움직임은 브라우저가 버리므로 이벤트를 바로 만들어 보낸다
      if (Math.abs(dx) > 700) return void await run(`document.querySelector('canvas').dispatchEvent(new MouseEvent('mousemove', { bubbles: true, movementX: ${dx}, movementY: ${dy} }))`);
      await mouse('mouseMoved', 800, 500); await mouse('mouseMoved', 800 + dx, 500 + dy);
    },
    /** 당겼다가 step만큼씩 밀어 친다. step이 클수록 세다 */
    stroke: async (step: number, drawn?: () => Promise<void>) => {
      let y = 300;
      await mouse('mousePressed', 800, y, true);
      for (let i = 0; i < 12; i++) { await mouse('mouseMoved', 800, y += 20, true); await wait(8); }
      await drawn?.();
      for (let i = 0; i < 90 && !/멈추면|삑사리!/.test(await u.text()); i++) { await mouse('mouseMoved', 800, y -= step, true); await wait(8); }
      await mouse('mouseReleased', 800, y, true);
    },
    fps: (): Promise<number> => run(`new Promise(ok => { let n = 0; const t = performance.now(); const f = () => { n++; performance.now() - t < 1000 ? requestAnimationFrame(f) : ok(n); }; requestAnimationFrame(f); })`),
    capture: async (name: string) => { if (shots) writeFileSync(join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).data, 'base64')); },
    /** 설정을 저장한 채로 시작 화면을 열고 사람 모델을 다 읽을 때까지 기다린다. */
    open: async (url: string, settings: object) => {
      await send('Page.navigate', { url });
      await until(() => run(`!!document.querySelector('.menu')`), 25); // 여러 검사를 함께 돌리면 오래 걸린다
      await run(`localStorage['carom.settings'] = ${JSON.stringify(JSON.stringify(settings))}`);
      await send('Page.reload');
      await wait(300);
      await until(() => run(`!!document.querySelector('.menu')`));
      await u.models();
    },
    models: async () => {
      await until(() => run(`performance.getEntriesByType('resource').filter(r => /models\\/\\w+\\.glb$/.test(r.name) && r.responseEnd > 0).length >= 8`), 20);
      await wait(500);
    },
    enter: () => run(`document.querySelector('.menu button[type=submit]').click()`),
  };
  return u;
}
