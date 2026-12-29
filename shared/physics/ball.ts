import { BALL } from './constants.ts';

export interface Point { x: number; y: number }

/** z축은 위쪽이고 공은 늘 바닥에 붙어 있다(점프 없음). w는 각속도(rad/s). */
export interface Ball extends Point {
  vx: number; vy: number;
  wx: number; wy: number; wz: number;
}

/** a와 b가 닿은 순간의 충돌을 처리하고, 부딪힌 속도를 돌려준다. */
export function collideBalls(a: Ball, b: Ball, R: number): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const nx = dx / d, ny = dy / d;
  const vn = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
  if (vn <= 0) return 0;

  // 질량을 1로 둔 충격량. 두 공의 무게가 같으므로 결과는 같다.
  const jn = (1 + BALL.restitution) * vn / 2;

  // 접촉면에서 a가 b에 대해 미끄러지는 속도: 수평 접선 t = (-ny, nx)과 수직 z
  const st = (a.vy - b.vy) * nx - (a.vx - b.vx) * ny + R * (a.wz + b.wz);
  const sz = R * ((a.wx + b.wx) * ny - (a.wy + b.wy) * nx);
  const slip = Math.sqrt(st * st + sz * sz);
  let jt = 0, jz = 0;
  if (slip > 0) {
    const mu = BALL.frictionBase + BALL.frictionExtra / (1 + BALL.frictionFalloff * slip);
    const j = Math.min(mu * jn, slip / 7); // slip / 7이면 미끄럼이 딱 멈춘다
    jt = j * st / slip;
    jz = j * sz / slip;
  }

  a.vx -= jn * nx - jt * ny; a.vy -= jn * ny + jt * nx;
  b.vx += jn * nx - jt * ny; b.vy += jn * ny + jt * nx;

  // 두 공 모두 같은 방향의 토크를 받는다. 수직 충격량은 회전에만 반영한다.
  const k = 5 / (2 * R);
  a.wx -= k * jz * ny; a.wy += k * jz * nx; a.wz -= k * jt;
  b.wx -= k * jz * ny; b.wy += k * jz * nx; b.wz -= k * jt;
  return vn;
}
