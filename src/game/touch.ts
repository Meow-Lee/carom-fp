/** 손가락으로 조작하는 휴대폰이나 태블릿. 마우스를 붙잡는 기능과 키보드가 없다고 본다. */
export const TOUCH = matchMedia('(pointer: coarse)').matches;
const portrait = matchMedia('(orientation: portrait)');
/** 휴대폰을 세로로 들어 칠 수 없는 상태 */
export const upright = () => TOUCH && portrait.matches;

/** 시작 버튼을 누른 순간에만 할 수 있다. 아이폰처럼 지원하지 않는 곳에서는 그대로 둔다. */
export async function fillScreen(): Promise<void> {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    await (screen.orientation as ScreenOrientation & { lock(to: string): Promise<void> }).lock('landscape');
  } catch { /* 세로로 들고 있으면 돌려 달라고 안내한다 */ }
}

/** 치는 동안 화면이 꺼지지 않게 한다. 다른 앱에 다녀오면 풀리므로 다시 건다. */
export class Awake {
  private lock: WakeLockSentinel | null = null;
  private wanted = false;

  constructor(signal: AbortSignal) { document.addEventListener('visibilitychange', () => { if (this.wanted && !document.hidden) void this.take(); }, { signal }); }

  set(on: boolean): void {
    this.wanted = on;
    if (on) void this.take(); else { void this.lock?.release(); this.lock = null; }
  }

  private async take(): Promise<void> {
    try { this.lock = await navigator.wakeLock.request('screen'); } catch { return; } // 절전 모드나 지원하지 않는 브라우저
    if (!this.wanted) this.set(false);
  }
}
