import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { RAIL_TOP } from '../../shared/cue-lift.ts';
import type { Body } from '../../shared/protocol.ts';
import { stanceUp, TABLE_EDGE, TABLE_HEIGHT } from './player.ts';

// 엎드려 칠 때 몸과 손을 둘 자리를 고른다. 물리엔진처럼 겹침을 확인하지만 힘은 계산하지 않는다.
// 모습일 뿐이라 샷에는 영향이 없다. 좌표는 물리와 같고 z는 바닥에서의 높이다.

/** open: 천 위에 손을 붙임. rail: 나무틀에 손을 얹음. high: 손끝으로 높이 세움 */
export type Bridge = 'open' | 'rail' | 'high';
export interface Spot extends Point { z: number }
/** 바라는 자세. body를 비우면 닿는 자세를 알아서 고른다 */
export interface Form { left?: boolean; body?: Body | null }
export interface Stand {
  /** 왼손으로 큐를 쥐고 오른손으로 받친다 */
  left: boolean;
  body: Body;
  bridge: Bridge;
  /** 큐를 받치는 자리와 쥐는 자리: 공 중심에서 큐를 따라 뒤로(m) */
  hand: number;
  grip: number;
  /** 받치는 자리의 바닥(천이나 나무틀) */
  under: number;
  /** 바닥을 딛는 자리. 한 발은 늘 바닥에 있다 */
  feet: Point;
  /** 들어 올린 다리(0이 왼쪽)와, 골반에서 그 발목까지 */
  raised: { leg: 0 | 1; by: Spot } | null;
  hip: Spot;
  neck: Spot;
  /** 골반이 향하는 쪽 */
  facing: number;
}

/** 엉덩이에서 목까지(키에 대한 비율) */
export const TORSO = 0.311;
const NEAR = 0.13, FAR = 0.38;
/** 큐를 이보다 높이 받치면 손끝으로 세운다(바닥에서, m) */
const HIGH = 0.075;
const turn = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));
const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));

/** 쿠션 날에서 바깥으로 얼마나 나갔는지. 안쪽이면 음수 */
const beyond = (t: Table, p: Point) => Math.max(Math.abs(p.x) - t.length / 2, Math.abs(p.y) - t.width / 2);

type Torso = Omit<Stand, 'left' | 'bridge' | 'hand' | 'under'>;
const flip = <T extends Point>(p: T): T => ({ ...p, y: -p.y });
/** 테이블이 좌우로 같으므로 왼손 자세는 뒤집어서 오른손 자세로 계산한다 */
const mirror = (s: Stand): Stand => ({ ...s, left: !s.left, feet: flip(s.feet), hip: flip(s.hip), neck: flip(s.neck), facing: -s.facing, raised: s.raised && { leg: s.raised.leg ? 0 : 1, by: flip(s.raised.by) } });

/** top은 당점, last는 바로 앞의 자세다. 비슷하면 앞의 자세를 지켜 깜빡이지 않게 한다. mine이면 팔 길이와 상관없이 내 화면에 보이는 가까운 곳을 짚는다. */
export function takeStance(table: Table, balls: readonly Point[], cueBall: number, yaw: number, lift: number, top: number, cm: number, last: Stand | null = null, mine = false, form: Form = {}): Stand {
  if (last && last.left !== !!form.left) last = null;
  if (form.left) return mirror(takeStance(table, balls.map(flip), cueBall, -yaw, lift, top, cm, last && mirror(last), mine, { body: form.body }));
  const ball = balls[cueBall], d = { x: Math.cos(yaw), y: Math.sin(yaw) }, back = (s: number): Point => ({ x: ball.x - d.x * s, y: ball.y - d.y * s });
  const body = torso(table, ball, yaw, lift, cm / 100, form.body ?? null, last);
  // 머리가 공에서 멀면 손도 덜 뻗는다
  const near = 0.115 * cm / 100, reach = Math.hypot(body.neck.x - ball.x, body.neck.y - ball.y) - 0.285 * cm / 100;
  return { ...support(table, balls, cueBall, back, s => table.radius * (1 + top) + s * Math.tan(lift), mine ? near : clamp(reach, near, FAR), last), ...body, left: false };
}

/** 이 방향으로 칠 때 할 수 있는 자세 */
export function bodiesFor(table: Table, ball: Point, yaw: number, lift: number, cm: number, left: boolean): Body[] {
  const p = left ? flip(ball) : ball, a = left ? -yaw : yaw, h = cm / 100, can: Body[] = [];
  if (stand(table, p, a, lift, h, null)) can.push('stand');
  for (const b of ['sit', 'leg'] as const) if (perch(table, p, a, lift, h, b, null).fits) can.push(b);
  return can;
}

/** 바라는 자세가 되면 그것을, 아니면 서서 닿는지 먼저 보고 안 되면 나무틀에 올라가는 자세 가운데 편한 것을 고른다. */
function torso(table: Table, ball: Point, yaw: number, lift: number, h: number, wish: Body | null, last: Stand | null): Torso {
  const up = (b: 'sit' | 'leg') => perch(table, ball, yaw, lift, h, b, last);
  if (wish && wish !== 'stand') { const p = up(wish); if (p.fits) return p.torso; }
  const s = stand(table, ball, yaw, lift, h, last);
  if (s) return s;
  const [a, b] = [up('sit'), up('leg')], cost = (p: typeof a) => p.cost + (p.fits ? 0 : 1) - (last?.body === p.torso.body ? 0.08 : 0);
  return cost(a) <= cost(b) ? a.torso : b.torso;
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

const gripOf = (h: number) => clamp(0.6 * h, 0.75, 1.12) + 0.04;
/** 머리가 갈 자리(목): 큐 바로 위, 공 뒤 */
const goalOf = (ball: Point, d: Point, left: Point, z: number, h: number, lift: number): Spot => ({ x: ball.x - d.x * 0.4 * h + left.x * 0.02 * h, y: ball.y - d.y * 0.4 * h + left.y * 0.02 * h, z: Math.min(z + TORSO * h * 0.97, TABLE_HEIGHT + stanceUp(h, 1, lift) - 0.055 * h) });

/** 선분이 큐의 선(공에서 뒤로 1.47m)과 바닥에서 보아 얼마나 떨어져 있는지 */
function clearance(a: Point, b: Point, ball: Point, d: Point): number {
  let least = Infinity;
  for (let t = 0.1; t <= 1.001; t += 0.15) {
    const x = a.x + (b.x - a.x) * t - ball.x, y = a.y + (b.y - a.y) * t - ball.y, s = clamp(-(x * d.x + y * d.y), 0, 1.47);
    least = Math.min(least, Math.hypot(x + d.x * s, y + d.y * s));
  }
  return least;
}

/** 서는 자리. 테이블 네 변 가운데 큐를 쥔 손에서 가까운 쪽에 선다. 몸을 숙여도 닿지 않으면 null */
function stand(table: Table, ball: Point, yaw: number, lift: number, h: number, last: Stand | null): Torso | null {
  const d = { x: Math.cos(yaw), y: Math.sin(yaw) }, left = { x: -d.y, y: d.x }, edge = [table.length / 2 + TABLE_EDGE, table.width / 2 + TABLE_EDGE];
  const thick = 0.075 * h, torso = TORSO * h, z = 0.53 * h;
  const goal = goalOf(ball, d, left, z, h, lift);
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
  // 몸통 길이보다 멀면 머리를 몸 쪽으로 당긴다. 너무 멀면 서서는 칠 수 없다
  if (away > flat) {
    if (away > flat + (last?.body === 'stand' ? 0.15 : 0.13) * h) return null;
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
  return { body: 'stand', grip: gripOf(h), hip: { ...hip, z }, neck, facing, feet, raised: null };
}

/** 나무틀 위 골반이 놓이는 자리: 쿠션 날에서 바깥으로(m). 앉을 때는 다리가 틀에 걸리지 않게 모서리에 걸친다 */
const PERCH = { sit: 0.16, leg: 0.1 };
/** 그보다 안으로 더 올라갈 수 있는 거리(m) */
export const CLIMB = 0.3;

/**
 * 나무틀에 걸터앉거나 한 다리를 걸친 자리. 서서 닿지 않는 공도 몸을 테이블 위로 넣어 친다.
 * fits는 무리 없는 자세인지, cost는 불편한 정도다.
 */
function perch(table: Table, ball: Point, yaw: number, lift: number, h: number, body: 'sit' | 'leg', last: Stand | null): { torso: Torso; fits: boolean; cost: number } {
  const d = { x: Math.cos(yaw), y: Math.sin(yaw) }, left = { x: -d.y, y: d.x }, half = [table.length / 2, table.width / 2], rail = TABLE_HEIGHT + RAIL_TOP;
  // 앉으면 엉덩이가 나무틀에 닿고, 다리를 걸치면 선 높이에서 골반만 얹는다
  const z = body === 'sit' ? rail + 0.055 * h : Math.max(0.53 * h, rail + 0.045 * h), size = TORSO * h, goal = goalOf(ball, d, left, z, h, lift);
  const flat = Math.sqrt(Math.max(0.0025, size * size - (goal.z - z) ** 2));
  let least = Infinity, hip: Point = goal, out: Point = d, beside = 0, short = 0, cross = 0;
  for (const [axis, sign] of [[0, 1], [0, -1], [1, 1], [1, -1]] as const) for (let s = -half[1 - axis]; s <= half[1 - axis]; s += 0.04) {
    const edge = sign * (half[axis] + PERCH[body]), p = axis === 0 ? { x: edge, y: s } : { x: s, y: edge }, o = axis === 0 ? { x: sign, y: 0 } : { x: 0, y: sign };
    const far = Math.hypot(p.x - goal.x, p.y - goal.y), off = (p.x - ball.x) * left.x + (p.y - ball.y) * left.y, ahead = (p.x - ball.x) * d.x + (p.y - ball.y) * d.y;
    // 앉으면 치는 쪽이 나무틀과 나란할수록, 다리를 걸치면 테이블 안쪽을 볼수록 편하다
    const across = Math.abs(o.x * d.x + o.y * d.y), into = -(o.x * d.x + o.y * d.y);
    let cost = Math.max(0, far - flat) * 1.5 + Math.abs(far - flat * 0.85) * 0.25 + Math.max(0, 0.15 - off) * 4 + Math.max(0, ahead + 0.25) * 2 + (body === 'sit' ? across * 0.25 : Math.max(0, 0.35 - into) * 0.35);
    if (last && last.body === body) cost += Math.min(0.12, Math.hypot(last.hip.x - p.x, last.hip.y - p.y) * 0.3);
    if (cost < least) { least = cost; hip = p; out = o; beside = off; short = far - flat; cross = across; }
  }
  const fits = Math.max(Math.abs(goal.x) - half[0], Math.abs(goal.y) - half[1]) < -0.03 && beside > 0.09 && short < 0.16 * h && (body === 'sit' ? cross < 0.55 : 0.53 * h > rail + 0.03);
  // 키가 작아 팔이 닿지 않으면 엉덩이를 천 위까지 끌어 올린다
  const climb = Math.min(CLIMB, Math.max(0, short - 0.1 * h));
  if (climb > 0) hip = { x: hip.x - out.x * climb, y: hip.y - out.y * climb };
  const inward = Math.atan2(-out.y, -out.x), away = Math.hypot(goal.x - hip.x, goal.y - hip.y), pull = Math.min(1, flat / Math.max(1e-6, away));
  const neck = { x: hip.x + (goal.x - hip.x) * pull, y: hip.y + (goal.y - hip.y) * pull, z: goal.z };
  // 앉으면 나무틀을 따라 앞을 보고, 다리를 걸치면 테이블 안쪽을 본다
  const off = turn(inward, yaw), side = Math.abs(off) > 0.12 || !last ? Math.sign(off) || 1 : Math.sign(turn(inward, last.facing)) || 1;
  const facing = body === 'sit' ? inward + side * clamp(Math.abs(off), 1.95, 2.2) : inward + clamp(turn(inward, yaw - 0.45), -0.75, 0.75);
  const face = { x: Math.cos(facing), y: Math.sin(facing) }, port = { x: -face.y, y: face.x };
  let feet: Point, raised: NonNullable<Stand['raised']>;
  if (body === 'sit') {
    // 바깥 다리는 바닥을 딛고, 테이블 쪽 다리는 나무틀 밖으로 늘어뜨린다. 안으로 올라앉으면 발을 테이블에 붙인다
    const step = Math.max(0.21, 0.08 + climb);
    feet = { x: hip.x + out.x * step + face.x * 0.1 * h, y: hip.y + out.y * step + face.y * 0.1 * h };
    raised = { leg: port.x * out.x + port.y * out.y < 0 ? 0 : 1, by: { x: out.x * (0.16 + climb) + face.x * 0.22 * h, y: out.y * (0.16 + climb) + face.y * 0.22 * h, z: -0.3 * h } };
  } else {
    // 나무틀을 따라 치는 쪽 뒤로, 안쪽으로 칠 때는 큐가 없는 쪽으로 다리를 얹는다
    const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y, edge = { x: -out.y, y: out.x }, along = dot(edge, d), usual = Math.abs(along) > 0.5 ? -Math.sign(along) : Math.sign(dot(edge, port)) || 1;
    // 그쪽에서 다리가 큐에 걸리면 반대쪽으로 얹는다
    const room = (w: number) => clearance(hip, { x: hip.x + edge.x * w * 0.4 * h, y: hip.y + edge.y * w * 0.4 * h }, ball, d), way = room(usual) < 0.2 && room(-usual) > room(usual) ? -usual : usual, run = { x: edge.x * way, y: edge.y * way };
    const step = Math.max(0.24, 0.14 + climb);
    feet = { x: hip.x + out.x * step, y: hip.y + out.y * step };
    raised = { leg: dot(run, port) > 0 ? 0 : 1, by: { x: run.x * 0.4 * h + out.x * (climb - 0.01), y: run.y * 0.4 * h + out.y * (climb - 0.01), z: rail + 0.03 * h - z } };
  }
  // 다리가 큐에 걸리는 자리에서는 이 자세를 쓰지 않는다
  const clear = clearance(hip, { x: hip.x + raised.by.x, y: hip.y + raised.by.y }, ball, d) > (body === 'leg' ? 0.2 : 0.1) && clearance(hip, feet, ball, d) > 0.1;
  return { torso: { body, grip: gripOf(h), hip: { ...hip, z }, neck, facing, feet, raised }, fits: fits && clear, cost: least + (clear ? 0 : 0.5) };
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
