// 화면 없는 브라우저를 휴대폰처럼 보이게 하고 손가락으로 다루는 도구
import { until } from './browser.ts';
import type { Page } from './browser.ts';
import { user, wait } from './user.ts';

/** 게임이 만든 소리 장치와, 장치마다 낸 소리의 수를 센다. */
const LISTEN = `{
  const all = window.sounds = [];
  window.AudioContext = class extends AudioContext { played = 0; constructor(...a) { super(...a); all.push(this); } };
  window.AudioBufferSourceNode = class extends AudioBufferSourceNode { start(...a) { super.start(...a); this.context.played++; } };
}`;
/** 휴대폰처럼 보이게 하고 손가락으로 누르고 민다. */
export async function phone(page: Page, width: number, height: number, shots?: string) {
  const { send, run } = page, u = user(page, shots);
  const hold = (w: number, h: number) => send('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 3, mobile: true, screenOrientation: w > h ? { type: 'landscapePrimary', angle: 90 } : { type: 'portraitPrimary', angle: 0 } });
  await hold(width, height);
  await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: LISTEN });
  const touch = (type: string, points: { x: number; y: number }[]) => send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const box = (what: string): Promise<{ x: number; y: number; w: number; h: number }> => until(() => run(`{ const e = ${what}; if (e) { if (e.closest('.menu')) e.scrollIntoView({ block: 'center' }); const r = e.getBoundingClientRect(); ({ x: r.x, y: r.y, w: r.width, h: r.height }) } }`));
  const button = (label: string) => `[...document.querySelectorAll('button')].find(b => (b.textContent || b.ariaLabel) === '${label}' && b.checkVisibility({ visibilityProperty: true }) && !b.disabled)`;
  return {
    ...u, hold, box, button,
    tap: async (label: string) => { const b = await box(button(label)), p = [{ x: b.x + b.w / 2, y: b.y + b.h / 2 }]; await touch('touchStart', p); await touch('touchEnd', []); },
    press: async (x: number, y: number, ms: number) => { await touch('touchStart', [{ x, y }]); await wait(ms); await touch('touchEnd', []); },
    swipe: async (x: number, y: number, dx: number, dy: number, steps = 12) => {
      await touch('touchStart', [{ x, y }]);
      for (let i = 1; i <= steps; i++) { await touch('touchMove', [{ x: x + dx * i / steps, y: y + dy * i / steps }]); await wait(12); }
      await touch('touchEnd', []);
    },
    /** 큐 자리를 당겼다가 민다. push는 한 번에 미는 거리(px) */
    shoot: async (push: number) => {
      const c = await box(`document.querySelector('.cue')`), x = c.x + c.w / 2, top = c.y + 30;
      let y = top;
      await touch('touchStart', [{ x, y }]);
      for (; y < top + c.h * 0.5; y += 12) { await touch('touchMove', [{ x, y }]); await wait(12); }
      await u.capture('touch-pull');
      for (let i = 0; i < 40 && await run(`!!document.querySelector('.cue')`); i++) { y -= push; await touch('touchMove', [{ x, y }]); await wait(12); }
      await touch('touchEnd', []);
    },
    aim: (): Promise<number> => run(`Number(document.querySelector('.spin figcaption')?.textContent.match(/\\d+/)?.[0] ?? -1)`),
  };
}
