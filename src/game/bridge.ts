import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { RAIL_TOP } from '../../shared/cue-lift.ts';
import { stanceUp, TABLE_EDGE, TABLE_HEIGHT } from './player.ts';

// 엎드려 칠 때 몸과 손을 둘 자리를 고른다. 물리엔진처럼 겹침을 확인하지만 힘은 계산하지 않는다.
// 모습일 뿐이라 샷에는 영향이 없다. 좌표는 물리와 같고 z는 바닥에서의 높이다.

/** open: 천 위에 손을 붙임. rail: 나무틀에 손을 얹음. high: 손끝으로 높이 세움. rest: 받침 달린 막대(레스트) */
export type Bridge = 'open' | 'rail' | 'high' | 'rest';
export interface Spot extends Point { z: number }
export interface Stand {
  bridge: Bridge;
  /** 큐를 받치는 자리와 쥐는 자리: 공 중심에서 큐를 따라 뒤로(m) */
  hand: number;
  grip: number;
  /** 받치는 자리의 바닥(천이나 나무틀) */
  under: number;
  feet: Point;
  hip: Spot;
  neck: Spot;
  /** 골반이 향하는 쪽 */
  facing: number;
}

/** 엉덩이에서 목까지(키에 대한 비율) */
export const TORSO = 0.311;
const NEAR = 0.13, FAR = 0.38, IDEAL = 0.23;
/** 큐를 이보다 높이 받치면 손끝으로 세운다(바닥에서, m) */
const HIGH = 0.075;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** 쿠션 날에서 바깥으로 얼마나 나갔는지. 안쪽이면 음수 */
const beyond = (t: Table, p: Point) => Math.max(Math.abs(p.x) - t.length / 2, Math.abs(p.y) - t.width / 2);

/** top은 당점, last는 바로 앞의 자세다. 비슷하면 앞의 자세를 지켜 깜빡이지 않게 한다. mine이면 팔 길이와 상관없이 내 화면에 보이는 가까운 곳을 짚는다. */
export function takeStance(table: Table, balls: readonly Point[], cueBall: number, yaw: number, lift: number, top: number, cm: number, last: Stand | null = null, mine = false): Stand {
  const ball = balls[cueBall], d = { x: Math.cos(yaw), y: Math.sin(yaw) }, back = (s: number): Point => ({ x: ball.x - d.x * s, y: ball.y - d.y * s });
  const body = stand(table, ball, yaw, lift, cm / 100, false, last) ?? stand(table, ball, yaw, lift, cm / 100, true, last)!;
  // 머리가 공에서 멀면 손도 덜 뻗는다
  const near = 0.115 * cm / 100, reach = Math.hypot(body.neck.x - ball.x, body.neck.y - ball.y) - 0.285 * cm / 100;
  const spot = support(table, balls, cueBall, back, s => table.radius * (1 + top) + s * Math.tan(lift), body.grip > 1.2 ? IDEAL : mine ? near : clamp(reach, near, FAR), last);
  return { ...spot, ...body, bridge: body.grip > 1.2 ? 'rest' : spot.bridge };
}

/** 큐를 받칠 자리: 쿠션 날이나 다른 공과 겹치지 않으면서 가장 알맞은 거리 */
function support(table: Table, balls: readonly Point[], cueBall: number, back: (s: number) => Point, height: (s: number) => number, ideal: number, last: Stand | null): Pick<Stand, 'bridge' | 'hand' | 'under'> {
  let best: Pick<Stand, 'bridge' | 'hand' | 'under'> | null = null, least = Infinity;
  for (let s = NEAR; s <= FAR + 1e-9; s += 0.01) {
    const p = back(s), out = beyond(table, p), rail = out > 0.045, up = height(s) - (rail ? RAIL_TOP : 0);
    const bridge = rail ? 'rail' : up > HIGH ? 'high' : 'open';
    const room = bridge === 'high' ? 0.035 : 0.05;
    const close = balls.reduce((n, b, i) => i === cueBall ? n : Math.min(n, Math.hypot(b.x - p.x, b.y - p.y) - table.radius), Infinity);
    let cost = Math.abs(s - ideal);
    // 자리가 모자란 만큼 크게 손해로 친다. 어디에도 없으면 가장 덜 겹치는 곳을 쓴다
    if (rail) cost += Math.max(0, out - 0.125) * 40; else cost += Math.max(0, out + room) * 40;
    cost += Math.max(0, room - close) * 40;
    if (last && Math.abs(last.hand - s) < 0.011) cost -= 0.03;
    if (cost < least) { least = cost; best = { bridge, hand: s, under: TABLE_HEIGHT + (rail ? RAIL_TOP : 0) }; }
  }
  return best!;
}

/** 서는 자리. 테이블 네 변 가운데 큐를 쥔 손에서 가까운 쪽에 선다. 몸을 숙여도 닿지 않으면 null */
function stand(table: Table, ball: Point, yaw: number, lift: number, h: number, rest: boolean, last: Stand | null): Omit<Stand, 'bridge' | 'hand' | 'under'> | null {
  const d = { x: Math.cos(yaw), y: Math.sin(yaw) }, left = { x: -d.y, y: d.x }, edge = [table.length / 2 + TABLE_EDGE, table.width / 2 + TABLE_EDGE];
  const thick = 0.075 * h, torso = TORSO * h, grip = rest ? 1.32 : clamp(0.6 * h, 0.75, 1.12) + 0.04;
  const headBack = rest ? grip - 0.28 * h : 0.4 * h, z = 0.53 * h;
  const goal: Spot = { x: ball.x - d.x * headBack + left.x * 0.02 * h, y: ball.y - d.y * headBack + left.y * 0.02 * h, z: Math.min(z + torso * 0.97, TABLE_HEIGHT + (rest ? 0.24 * h : stanceUp(h, 1, lift) - 0.055 * h)) };
  // 머리 뒤, 큐의 왼쪽에 골반이 오는 것이 가장 편하다
  const flat = Math.sqrt(Math.max(0.0025, torso * torso - (goal.z - z) ** 2));
  const ease = { x: goal.x - d.x * flat * 0.94 + left.x * flat * 0.3, y: goal.y - d.y * flat * 0.94 + left.y * flat * 0.3 };

  let hip: Point = ease, least = Infinity, inward = yaw;
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) {
    const limit = edge[axis] + thick + 0.02, p = { ...ease };
    if (axis === 0) p.x = sign * Math.max(limit, sign * p.x); else p.y = sign * Math.max(limit, sign * p.y);
    const dx = p.x - ease.x, dy = p.y - ease.y;
    let cost = Math.hypot(dx, dy);
    // 큐가 몸의 왼쪽에 오면 오른손으로 치기 어렵다. 공보다 앞에 설 수도 없다
    cost += Math.max(0, -(dx * left.x + dy * left.y)) * 0.35 + Math.max(0, (p.x - ball.x) * d.x + (p.y - ball.y) * d.y + 0.25) * 3;
    if (last && Math.hypot(last.hip.x - p.x, last.hip.y - p.y) < 0.35) cost -= 0.12;
    if (cost < least) { least = cost; hip = p; inward = axis === 0 ? (sign > 0 ? Math.PI : 0) : -sign * Math.PI / 2; }
  }

  const neck = { ...goal }, outward = { x: -Math.cos(inward), y: -Math.sin(inward) };
  const feet = { x: hip.x + outward.x * 0.03, y: hip.y + outward.y * 0.03 };
  let away = Math.hypot(neck.x - hip.x, neck.y - hip.y);
  // 멀면 발은 바닥에 둔 채 골반을 나무틀에 걸치고 더 숙인다. 키가 작으면 나무틀에 오르지 못한다
  if (away > flat && z > TABLE_HEIGHT + RAIL_TOP + 0.05) {
    const lean = Math.min(away - flat, thick + 0.07);
    hip = { x: hip.x - outward.x * lean, y: hip.y - outward.y * lean };
    away = Math.hypot(neck.x - hip.x, neck.y - hip.y);
  }
  // 몸통 길이보다 멀면 머리를 몸 쪽으로 당긴다. 너무 멀면 레스트를 쓴다
  if (away > flat) {
    if (!rest && away > flat + 0.13 * h) return null;
    neck.x = hip.x + (neck.x - hip.x) * flat / away; neck.y = hip.y + (neck.y - hip.y) * flat / away;
    away = flat;
  }
  // 몸이 나무틀을 파고들지 않게, 가장자리를 지나는 곳에서 충분히 높이 든다
  const cos = Math.max(0.05, away), to = { x: (neck.x - hip.x) / cos, y: (neck.y - hip.y) / cos };
  const cross = Math.min(...[[to.x, hip.x, edge[0]], [to.y, hip.y, edge[1]]].map(([v, p, e]) => Math.abs(p) <= e || v * Math.sign(p) >= 0 ? 0 : (Math.abs(p) - e) / Math.abs(v)).filter(s => s > 0), Infinity);
  if (cross < away) {
    const need = TABLE_HEIGHT + RAIL_TOP + thick;
    for (let n = 0; n < 40; n++) {
      const run = Math.hypot(neck.x - hip.x, neck.y - hip.y);
      if (z + (neck.z - z) * cross / Math.max(cross, run) >= need || neck.z >= z + torso * 0.97) break;
      neck.z += 0.01;
      const keep = Math.sqrt(Math.max(0, torso * torso - (neck.z - z) ** 2)) / Math.max(1e-6, run);
      if (keep < 1) { neck.x = hip.x + (neck.x - hip.x) * keep; neck.y = hip.y + (neck.y - hip.y) * keep; }
    }
  }
  // 오른발을 뒤로 빼면 골반은 오른쪽으로 열린다. 옆에 설 때도 테이블 쪽을 본다
  const facing = inward + clamp(turn(inward, yaw - 0.55), -0.9, 0.9);
  return { grip, hip: { ...hip, z }, neck, facing, feet };
}

/** 일어난 뒤 서 있을 자리. 걸어 다닐 수 있는 곳까지 물러선다. */
export function riseFrom(s: Stand, table: Table, room: number): Point {
  const x = table.length / 2 + room, y = table.width / 2 + room, { feet } = s;
  if (Math.abs(feet.x) >= x || Math.abs(feet.y) >= y) return feet;
  return x - Math.abs(feet.x) < y - Math.abs(feet.y) ? { x: Math.sign(feet.x) * x, y: feet.y } : { x: feet.x, y: Math.sign(feet.y) * y };
}

/** 두 자리 사이를 테이블을 둘러서 간다. t는 0~1 */
export function around(a: Point, b: Point, t: number, table: Table): Point {
  const ex = table.length / 2 + TABLE_EDGE, ey = table.width / 2 + TABLE_EDGE;
  const ring = (p: Point): [number, number] => {
    const x = p.x / ex, y = p.y / ey, r = Math.max(Math.abs(x), Math.abs(y), 1e-6);
    // 네모 둘레를 0~8로 센다: 오른쪽 변 -1~1, 위 1~3, 왼쪽 3~5, 아래 5~7
    return [r, Math.abs(x) >= Math.abs(y) ? (x > 0 ? y / r : 4 - y / r) : y > 0 ? 2 - x / r : 6 + x / r];
  };
  const [ra, sa] = ring(a), [rb, sb] = ring(b);
  const way = ((sb - sa + 12) % 8 + 8) % 8 - 4;
  if (Math.abs(way) < 0.5) return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const r = ra + (rb - ra) * t, s = ((sa + way * t + 1) % 8 + 8) % 8 - 1;
  const [x, y] = s < 1 ? [1, s] : s < 3 ? [2 - s, 1] : s < 5 ? [-1, 4 - s] : [s - 6, -1];
  return { x: x * r * ex, y: y * r * ey };
}
