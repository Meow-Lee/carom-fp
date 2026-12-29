// 화면 없는 브라우저를 띄워 조작하는 공용 도구. 임시 프로필을 쓰므로 사용자의 브라우저와 섞이지 않는다.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const BROWSERS = {
  chrome: 'C:/Program Files/Google/Chrome/Application/chrome.exe',
  edge: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
};
/**
 * 마우스 가두기를 흉내만 낸다. 진짜로 가두면 Windows에서는 화면 없는 브라우저에도
 * 사용자의 실제 마우스 움직임이 들어와 결과가 달라진다.
 */
const FAKE_LOCK = `{
  let locked = null;
  Object.defineProperty(document, 'pointerLockElement', { get: () => locked });
  const set = el => { locked = el; document.dispatchEvent(new Event('pointerlockchange')); };
  Element.prototype.requestPointerLock = async function () { set(this); };
  document.exitPointerLock = () => set(null);
}`;

export type Send = (method: string, params?: object) => Promise<any>;
export interface Page { send: Send; run: (js: string) => Promise<any>; errors: string[] }

export async function withBrowser<T>(name: keyof typeof BROWSERS, size: string, use: (page: Page) => Promise<T>, flags: string[] = []): Promise<T> {
  const profile = mkdtempSync(join(tmpdir(), `carom-${name}-`));
  const child = spawn(BROWSERS[name], ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', `--window-size=${size}`, ...flags, 'about:blank'], { stdio: 'ignore' });
  process.on('exit', () => child.kill());
  try {
    const portFile = join(profile, 'DevToolsActivePort');
    const port = await until(() => existsSync(portFile) && readFileSync(portFile, 'utf8').split('\n')[0]);
    const page = await until(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json() as { type: string; webSocketDebuggerUrl: string }[]).find(t => t.type === 'page'));
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((ok, fail) => { ws.onopen = ok; ws.onerror = fail; });
    let id = 0;
    const waiting = new Map<number, (v: any) => void>();
    const errors: string[] = [];
    ws.onmessage = e => {
      const m = JSON.parse(String(e.data));
      if (m.id) waiting.get(m.id)?.(m.result);
      if (m.method === 'Runtime.consoleAPICalled' && ['warning', 'error'].includes(m.params.type)) console.log(`[${name}] 콘솔:`, m.params.args.map((a: any) => a.value ?? a.description).join(' '));
      if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    };
    const send: Send = (method, params = {}) => new Promise(ok => { waiting.set(++id, ok); ws.send(JSON.stringify({ id, method, params })); });
    const run = async (expression: string) => {
      const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? r.exceptionDetails.text);
      return r.result.value;
    };
    await send('Runtime.enable');
    await send('Page.enable');
    await send('Page.addScriptToEvaluateOnNewDocument', { source: FAKE_LOCK });
    await send('Page.bringToFront');
    await send('Emulation.setFocusEmulationEnabled', { enabled: true });
    const result = await use({ send, run, errors });
    await Promise.race([send('Browser.close'), new Promise(ok => setTimeout(ok, 2000))]);
    return result;
  } finally {
    child.kill();
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); } catch { /* 임시 폴더라 남아도 괜찮다 */ }
  }
}

export async function until<T>(get: () => T | Promise<T>, seconds = 10): Promise<NonNullable<Exclude<T, false>>> {
  for (let i = 0; i < seconds * 10; i++) {
    const v = await Promise.resolve().then(get).catch(() => null);
    if (v) return v as NonNullable<Exclude<T, false>>;
    await new Promise(ok => setTimeout(ok, 100));
  }
  throw new Error(`${seconds}초 동안 응답이 없습니다`);
}
