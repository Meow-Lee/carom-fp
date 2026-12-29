import type { Point } from './physics/ball.ts';
import type { Table } from './physics/constants.ts';

export const CUE_LENGTH = 1.4;
export const TIP_RADIUS = 0.006;
export const BUTT_RADIUS = 0.0145;
/** 쿠션 고무의 폭과, 그 바깥 나무틀 윗면의 높이(천 기준) */
export const CUSHION_WIDTH = 0.05;
export const RAIL_TOP = 0.042;

const MIN_DEG = 2, MAX_DEG = 60;

/** 큐가 쿠션이나 뒤에 있는 공에 걸리지 않는 가장 낮은 각도(라디안). dir은 단위 벡터다. */
export function minCueLift(table: Table, balls: readonly Point[], cueBall: number, dir: Point, side: number, top: number): number {
  const R = table.radius, ball = balls[cueBall];
  const depth = Math.sqrt(Math.max(0, 1 - side * side - top * top));
  // 공 중심에서 큐 뒤쪽으로 쿠션 날까지의 거리
  const rail = Math.min(
    dir.x === 0 ? Infinity : (table.length / 2 + Math.sign(dir.x) * ball.x) / Math.abs(dir.x),
    dir.y === 0 ? Infinity : (table.width / 2 + Math.sign(dir.y) * ball.y) / Math.abs(dir.y),
  );
  const behind = balls.filter((_, i) => i !== cueBall).map(b => {
    const dx = b.x - ball.x, dy = b.y - ball.y;
    return { along: -(dx * dir.x + dy * dir.y), across: dx * dir.y - dy * dir.x - side * R };
  }).filter(b => b.along > 0 && b.along < CUE_LENGTH);

  for (let deg = MIN_DEG; deg < MAX_DEG; deg += 0.5) {
    const a = deg * Math.PI / 180, sin = Math.sin(a), cos = Math.cos(a);
    const tipBack = R * (depth * cos - top * sin), tipUp = R * (1 + top * cos + depth * sin);
    const radius = (s: number) => TIP_RADIUS + (BUTT_RADIUS - TIP_RADIUS) * Math.max(0, s) / CUE_LENGTH;
    const height = (s: number) => tipUp + Math.max(0, s - tipBack) * sin / cos;
    const clearsRail = height(rail) - radius(rail) >= table.cushionHeight
      && height(rail + CUSHION_WIDTH) - radius(rail + CUSHION_WIDTH) >= RAIL_TOP;
    if (clearsRail && behind.every(b => {
      const reach = R + radius(b.along);
      return Math.abs(b.across) >= reach || height(b.along) >= R + Math.sqrt(reach * reach - b.across * b.across) / cos;
    })) return a;
  }
  return MAX_DEG * Math.PI / 180;
}
