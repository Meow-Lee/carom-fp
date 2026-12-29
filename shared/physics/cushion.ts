import type { Ball } from './ball.ts';
import { CLOTH, CUSHION } from './constants.ts';
import type { Table } from './constants.ts';

const STEPS = 400;

/** 쿠션 날이 공 중심보다 얼마나 위에 닿는지: 접촉 방향의 수직(s)과 수평(c) 성분 */
export function cushionContact(table: Table): { s: number; c: number } {
  const s = (table.cushionHeight - table.radius) / table.radius;
  return { s, c: Math.sqrt(1 - s * s) };
}

/**
 * 쿠션 충돌. (nx, ny)는 쿠션을 향한 수평 단위 벡터다.
 * 접촉 중 미끄럼 방향이 계속 바뀌므로 충격량을 잘게 나눠 쌓는다(Mathavan 2010 방식).
 * 날이 공을 아래로 누르기 때문에 바닥 천의 마찰도 함께 작용한다.
 */
export function collideCushion(b: Ball, nx: number, ny: number, table: Table): number {
  const R = table.radius;
  const { s, c } = cushionContact(table);
  const speed = b.vx * nx + b.vy * ny;
  if (speed <= 0) return 0;

  const e = Math.max(CUSHION.restitutionMin, CUSHION.restitutionMax - CUSHION.restitutionPerSpeed * speed);
  const cx = nx * c, cy = ny * c;
  const h = speed / STEPS;
  const k = 5 / (2 * R);
  const minSlip = 3.5 * h; // 이보다 느린 미끄럼은 한 걸음에 멈출 수 있으므로 마찰을 줄인다
  let work = 0, target = 0, rebound = false;

  for (let i = 0; i < STEPS * 20; i++) {
    const vn = (b.vx * nx + b.vy * ny) * c;
    if (!rebound && vn <= 0) { rebound = true; target = e * e * work; work = 0; }
    if (rebound) { if (work >= target) break; work -= vn * h; } else work += vn * h;

    // 쿠션 접촉점의 미끄럼 속도 (접촉 방향 성분은 뺀다)
    let px = b.vx + R * (b.wy * s - b.wz * cy) - vn * cx;
    let py = b.vy + R * (b.wz * cx - b.wx * s) - vn * cy;
    let pz = R * (b.wx * cy - b.wy * cx) - vn * s;
    const f = -CUSHION.friction / Math.max(Math.sqrt(px * px + py * py + pz * pz), minSlip * CUSHION.friction);
    px *= f; py *= f; pz *= f;

    // 바닥이 되받치는 힘과 그 마찰
    const press = Math.max(0, s - pz);
    const ux = b.vx - R * b.wy, uy = b.vy + R * b.wx;
    const g = -CLOTH.slide * press / Math.max(Math.sqrt(ux * ux + uy * uy), minSlip * CLOTH.slide);
    const gx = ux * g, gy = uy * g;

    b.vx += h * (px - cx + gx);
    b.vy += h * (py - cy + gy);
    b.wx += h * k * (cy * pz - s * py + gy);
    b.wy += h * k * (s * px - cx * pz - gx);
    b.wz += h * k * (cx * py - cy * px);
  }
  return speed;
}
