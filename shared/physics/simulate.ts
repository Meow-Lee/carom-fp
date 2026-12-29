import { collideBalls } from './ball.ts';
import type { Ball, Point } from './ball.ts';
import { applyCloth, isMoving } from './cloth.ts';
import type { Table } from './constants.ts';
import { strike } from './cue.ts';
import type { Shot } from './cue.ts';
import { collideCushion, cushionContact } from './cushion.ts';
import { applyGust } from './gust.ts';
import type { Gust } from './gust.ts';

// 서버와 브라우저가 같은 결과를 내야 하므로 이 폴더에서는 사칙연산과 Math.sqrt, min, max, abs만 쓴다.
// 다른 Math 함수는 브라우저마다 끝자리가 다를 수 있다. (test/physics.test.ts가 검사한다)

export const STEP = 0.0005;
/** 재생용 기록 간격 */
export const FRAME_STEPS = 10;
export const FRAME_TIME = STEP * FRAME_STEPS;
/** 한 프레임에서 공 하나가 차지하는 값: x, y, wx, wy, wz */
export const FRAME_STRIDE = 5;
const MAX_STEPS = 60 / STEP;

/** 쿠션 번호: 0 = +x, 1 = +y, 2 = -x, 3 = -y */
export type SimEvent =
  | { type: 'miscue'; t: number }
  | { type: 'ball'; t: number; a: number; b: number; speed: number }
  | { type: 'cushion'; t: number; ball: number; side: number; speed: number };

export interface SimResult {
  events: SimEvent[];
  final: Point[];
  duration: number;
  /** 프레임 × 공 × FRAME_STRIDE. record가 false면 비어 있다. */
  frames: Float32Array;
}

const NORMALS = [[1, 0], [0, 1], [-1, 0], [0, -1]] as const;

export function simulate(table: Table, points: readonly Point[], cueBall: number, shot: Shot, record = true, gust: Gust | null = null): SimResult {
  const R = table.radius;
  const balls: Ball[] = points.map(p => ({ x: p.x, y: p.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0 }));
  const events: SimEvent[] = [];
  const frames: number[] = [];
  const reach = R * cushionContact(table).c;
  const limitX = table.length / 2 - reach, limitY = table.width / 2 - reach;

  if (strike(balls[cueBall], shot, table)) events.push({ type: 'miscue', t: 0 });

  const snapshot = () => { for (const b of balls) frames.push(b.x, b.y, b.wx, b.wy, b.wz); };
  if (record) snapshot();

  let step = 0;
  while (step < MAX_STEPS && balls.some(isMoving)) {
    advance(step * STEP);
    if (gust) for (const b of balls) applyGust(b, gust, step * STEP, STEP);
    for (const b of balls) applyCloth(b, R, STEP);
    step++;
    if (record && step % FRAME_STEPS === 0) snapshot();
  }
  if (record && step % FRAME_STEPS !== 0) snapshot();

  return { events, final: balls.map(b => ({ x: b.x, y: b.y })), duration: step * STEP, frames: Float32Array.from(frames) };

  /** STEP만큼 움직이되, 그 안의 충돌을 일어난 순서대로 처리한다. */
  function advance(start: number): void {
    let left = STEP;
    for (let n = 0; n < 64; n++) {
      let time = left, hitA = -1, hitB = -1, hitSide = -1;
      for (let i = 0; i < balls.length; i++) {
        const a = balls[i];
        for (let side = 0; side < 4; side++) {
          const t = cushionTime(a, side);
          if (t < time) { time = t; hitA = i; hitB = -1; hitSide = side; }
        }
        for (let j = i + 1; j < balls.length; j++) {
          const t = ballTime(a, balls[j], time);
          if (t < time) { time = t; hitA = i; hitB = j; hitSide = -1; }
        }
      }
      for (const b of balls) { b.x += b.vx * time; b.y += b.vy * time; }
      if (hitA < 0) return;
      left -= time;
      const t = start + STEP - left;
      if (hitB >= 0) {
        events.push({ type: 'ball', t, a: hitA, b: hitB, speed: collideBalls(balls[hitA], balls[hitB], R) });
      } else {
        const [nx, ny] = NORMALS[hitSide];
        events.push({ type: 'cushion', t, ball: hitA, side: hitSide, speed: collideCushion(balls[hitA], nx, ny, table) });
      }
    }
  }

  function cushionTime(b: Ball, side: number): number {
    const [nx, ny] = NORMALS[side];
    const v = b.vx * nx + b.vy * ny;
    if (v <= 0) return Infinity;
    return Math.max(0, ((side % 2 === 0 ? limitX : limitY) - (b.x * nx + b.y * ny)) / v);
  }

  function ballTime(a: Ball, b: Ball, within: number): number {
    const dx = b.x - a.x, dy = b.y - a.y;
    const vx = b.vx - a.vx, vy = b.vy - a.vy;
    const closing = dx * vx + dy * vy;
    if (closing >= 0) return Infinity;
    const gap = dx * dx + dy * dy - 4 * R * R;
    if (gap <= 0) return 0;
    const vv = vx * vx + vy * vy;
    if (gap > -2 * closing * within) return Infinity;
    const disc = closing * closing - vv * gap;
    return disc < 0 ? Infinity : gap / (-closing + Math.sqrt(disc));
  }
}
