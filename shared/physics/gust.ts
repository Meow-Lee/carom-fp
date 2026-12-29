import type { Ball } from './ball.ts';

/** 구경꾼이 테이블 가에서 분 바람 */
export interface Gust {
  /** 친 뒤 불기 시작하는 때(초) */
  t: number;
  /** 입의 자리와 부는 방향(단위 벡터) */
  x: number; y: number; dirX: number; dirY: number;
}

/** 부는 시간(초), 바로 앞에서의 세기(m/s²), 세기가 반이 되는 거리(m), 부채꼴의 반각(코사인) */
export const GUST = { time: 0.8, power: 0.11, half: 0.45, cone: 0.8 };

/** 부채꼴 안의 공을 입에서 멀어지는 쪽으로 민다. */
export function applyGust(b: Ball, g: Gust, time: number, dt: number): void {
  if (time < g.t || time >= g.t + GUST.time) return;
  const dx = b.x - g.x, dy = b.y - g.y, distance = Math.sqrt(dx * dx + dy * dy);
  if (distance < 0.01) return;
  const facing = (dx * g.dirX + dy * g.dirY) / distance;
  if (facing <= GUST.cone) return;
  const ratio = distance / GUST.half;
  const dv = GUST.power * (facing - GUST.cone) / (1 - GUST.cone) / (1 + ratio * ratio) * dt;
  b.vx += dx / distance * dv;
  b.vy += dy / distance * dv;
}
