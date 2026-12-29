import type { Ball } from './ball.ts';
import { CUE } from './constants.ts';
import type { Table } from './constants.ts';

export interface Shot {
  /** 치는 방향(수평 단위 벡터). 삼각함수 오차를 피하려고 각도 대신 벡터로 받는다. */
  dirX: number; dirY: number;
  /** 당점: 치는 사람이 볼 때 오른쪽(+), 위(+). 공 반지름에 대한 비율 */
  side: number; top: number;
  /** 큐 속도(m/s) */
  speed: number;
  /** 큐를 세운 각도의 사인값. 0이면 수평 */
  lift: number;
}

/** 큐로 공을 친다. 당점이 한계를 넘으면 미스큐로 처리하고 true를 돌려준다. */
export function strike(b: Ball, shot: Shot, table: Table): boolean {
  const R = table.radius;
  const len = Math.sqrt(shot.dirX * shot.dirX + shot.dirY * shot.dirY);
  const dx = shot.dirX / len, dy = shot.dirY / len;
  const offset = Math.sqrt(shot.side * shot.side + shot.top * shot.top);
  const miscue = offset > CUE.maxOffset;
  const fit = miscue ? CUE.maxOffset / offset : 1;
  const side = shot.side * fit, top = shot.top * fit;
  const speed = miscue ? shot.speed * 0.25 : shot.speed;

  const s = shot.lift, c = Math.sqrt(1 - s * s);
  // 큐 방향 d = (dx c, dy c, -s), 오른쪽 r = (dy, -dx, 0), 위 u = r × d = (dx s, dy s, c)
  const v = (1 + CUE.restitution) * speed / (1 + table.mass / CUE.mass + 2.5 * (side * side + top * top));
  b.vx = v * c * dx;
  b.vy = v * c * dy;
  // 각속도 = 5v/2R · (side·u + top·(u × d)), 여기서 u × d = -r
  const k = 2.5 * v / R;
  b.wx = k * (side * dx * s - top * dy);
  b.wy = k * (side * dy * s + top * dx);
  b.wz = k * side * c;
  return miscue;
}
