import type { Ball } from './ball.ts';
import { CLOTH, GRAVITY } from './constants.ts';

/** 천의 마찰을 dt만큼 적용한다: 미끄럼 → 구름 → 정지 */
export function applyCloth(b: Ball, R: number, dt: number): void {
  const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
  const slip = Math.sqrt(ux * ux + uy * uy);
  const dv = CLOTH.slide * GRAVITY * dt;

  if (slip > 3.5 * dv) {
    const ax = -dv * ux / slip, ay = -dv * uy / slip;
    b.vx += ax; b.vy += ay;
    b.wx += 2.5 / R * ay; b.wy -= 2.5 / R * ax;
  } else {
    // 이 간격 안에 미끄럼이 끝나 구르기 시작한다.
    b.vx -= ux * 2 / 7; b.vy -= uy * 2 / 7;
    const speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
    const loss = CLOTH.roll * GRAVITY * dt;
    const keep = speed > loss ? 1 - loss / speed : 0;
    b.vx *= keep; b.vy *= keep;
    b.wx = -b.vy / R; b.wy = b.vx / R;
  }

  const ds = CLOTH.spinDecel * dt;
  b.wz = b.wz > ds ? b.wz - ds : b.wz < -ds ? b.wz + ds : 0;
}

export function isMoving(b: Ball): boolean {
  return b.vx !== 0 || b.vy !== 0 || b.wx !== 0 || b.wy !== 0;
}
