import { METERS_PER_PIXEL } from './stroke.ts';

// 손가락의 움직임을 시선, 겨냥, 큐의 움직임으로 바꾸는 값

/** 둘러볼 때 1px에 도는 각도(라디안) */
export const LOOK = 0.005;
/** 겨냥 버튼을 누르고 있을 때 1초에 도는 각도(라디안) */
export const NUDGE = 0.02;
/** 큐 자리를 끝에서 끝까지 밀 때 큐가 움직이는 거리(m) */
const TRAVEL = 0.6;

/** 겨냥할 때 1px에 도는 각도. 천천히 밀면 세밀하게, 빠르게 밀면 크게 돈다. ms는 앞 움직임과의 간격 */
export function aimGain(dx: number, ms: number): number {
  const speed = Math.abs(dx) / Math.max(4, ms), k = Math.min(1, Math.max(0, (speed - 0.08) / 1.1));
  return 0.0005 + 0.005 * k;
}

/** 큐 자리에서 움직인 거리를 같은 세기의 마우스 움직임(px)으로 바꾼다. 화면 크기가 달라도 같은 손놀림이면 같은 세기다. */
export const cuePixels = (dy: number, height: number) => dy / height * TRAVEL / METERS_PER_PIXEL;
