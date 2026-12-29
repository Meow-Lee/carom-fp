import { describe, expect, it } from 'vitest';
import { minCueLift, RAIL_TOP } from '../shared/cue-lift.ts';
import type { Point } from '../shared/physics/ball.ts';
import { SETUPS } from '../shared/setups.ts';
import type { GameKind } from '../shared/setups.ts';
import { around, bodiesFor, CLIMB, riseFrom, takeStance, TORSO } from '../src/game/bridge.ts';
import type { Form, Stand } from '../src/game/bridge.ts';
import { ROOM, TABLE_EDGE, TABLE_HEIGHT, WALKWAY } from '../src/game/player.ts';

interface Case { stand: Stand; balls: Point[]; yaw: number; h: number; kind: GameKind; lift: number }
let seed = 4242;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const FORMS: Form[] = [{}, { left: true }, { body: 'sit' }, { body: 'leg' }, { left: true, body: 'sit' }, { left: true, body: 'leg' }];
function some(kind: GameKind, h = 1.2 + rnd() * 0.9, form: Form = {}): Case {
  const { table: T, balls: { length } } = SETUPS[kind], R = T.radius, balls: Point[] = [], yaw = rnd() * 2 * Math.PI;
  while (balls.length < length) {
    const p = { x: (rnd() - 0.5) * (T.length - 2 * R), y: (rnd() - 0.5) * (T.width - 2 * R) };
    if (balls.every(b => Math.hypot(b.x - p.x, b.y - p.y) > 2 * R)) balls.push(p);
  }
  const lift = minCueLift(T, balls, 0, { x: Math.cos(yaw), y: Math.sin(yaw) }, 0, 0);
  return { stand: takeStance(T, balls, 0, yaw, lift, 0, h * 100, null, false, form), balls, yaw, h, kind, lift };
}
const cases = Array.from({ length: 10_000 }, (_, i) => some(i % 2 ? 'four' : 'three', undefined, FORMS[i % FORMS.length]));
const share = (ok: (c: Case) => boolean, of = cases) => of.filter(ok).length / of.length;
const outside = (kind: GameKind, p: Point) => Math.max(Math.abs(p.x) - SETUPS[kind].table.length / 2, Math.abs(p.y) - SETUPS[kind].table.width / 2) - TABLE_EDGE;

describe('엎드린 자세', () => {
  it('발은 늘 테이블 바깥, 방 안에 있고, 테이블에 올라앉을 때만 골반이 천 위로 넘어간다', () => {
    for (const { stand: s, kind } of cases) {
      expect(outside(kind, s.feet)).toBeGreaterThan(0.05);
      // 멀리 숙일 때만 골반을 나무틀에 걸친다. 천 위로는 가지 않는다
      expect(outside(kind, s.hip)).toBeGreaterThan(s.hip.z > TABLE_HEIGHT + RAIL_TOP + 0.05 ? (s.body !== 'stand' ? -0.06 - CLIMB : -0.06) : 0.05);
      expect(Math.abs(s.feet.x)).toBeLessThan(ROOM.length / 2 - 0.2);
      expect(Math.abs(s.feet.y)).toBeLessThan(ROOM.width / 2 - 0.2);
    }
  });
  it('몸통이 늘어나지 않고 나무틀을 파고들지 않는다', () => {
    for (const { stand: { hip, neck }, h, kind } of cases) {
      const v = { x: neck.x - hip.x, y: neck.y - hip.y, z: neck.z - hip.z };
      expect(Math.hypot(v.x, v.y, v.z)).toBeLessThan(TORSO * h * 1.01);
      for (let t = 0; t <= 1; t += 0.05) if (outside(kind, { x: hip.x + v.x * t, y: hip.y + v.y * t }) < 0) expect(hip.z + v.z * t).toBeGreaterThan(TABLE_HEIGHT + RAIL_TOP);
    }
  });
  it('큐걸이가 다른 공이나 쿠션 날과 겹치는 일은 100번에 2번이 안 된다', () => {
    const clear = ({ stand: s, balls, yaw, kind }: Case) => {
      const p = { x: balls[0].x - Math.cos(yaw) * s.hand, y: balls[0].y - Math.sin(yaw) * s.hand }, out = outside(kind, p) + TABLE_EDGE;
      return balls.slice(1).every(b => Math.hypot(b.x - p.x, b.y - p.y) > SETUPS[kind].table.radius + 0.02) && (out < -0.02 || (out > 0.045 && out < 0.13));
    };
    expect(share(clear)).toBeGreaterThan(0.98);
  });
  it('세 가지 큐걸이와 세 가지 자세를 모두 쓰고, 키가 170cm면 대부분 서서 친다', () => {
    for (const b of ['open', 'rail', 'high'] as const) expect(share(c => c.stand.bridge === b)).toBeGreaterThan(0.002);
    const adults = Array.from({ length: 2000 }, () => some('three', 1.7)), of = (b: string) => share(c => c.stand.body === b, adults);
    expect(of('stand')).toBeGreaterThan(0.75);
    for (const b of ['sit', 'leg']) expect(of(b)).toBeGreaterThan(0.01);
  });
  it('왼손 자세는 오른손 자세를 뒤집은 것이다', () => {
    const { table: T, balls } = SETUPS.three, up = balls.map(b => ({ ...b, y: -b.y }));
    for (const body of ['stand', 'sit', 'leg'] as const) for (let yaw = 0; yaw < 6.28; yaw += 0.3) {
      const r = takeStance(T, balls, 0, yaw, 0.05, 0, 170, null, false, { body }), l = takeStance(T, up, 0, -yaw, 0.05, 0, 170, null, false, { left: true, body });
      expect(l.left).toBe(true);
      expect(l.body).toBe(r.body);
      expect([l.hip.x, l.hip.y, l.neck.x, l.neck.y, l.facing, l.hand]).toEqual([r.hip.x, -r.hip.y, r.neck.x, -r.neck.y, -r.facing, r.hand].map(v => expect.closeTo(v)));
      if (r.raised) expect(l.raised!.leg).toBe(1 - r.raised.leg);
    }
  });
  it('된다고 한 자세는 그대로 되고, 큐걸이와 큐를 쥔 손에 팔이 닿는다', () => {
    let far = 0, all = 0;
    for (const { balls, yaw, lift, h, kind } of cases.slice(0, 2000)) for (const left of [false, true]) for (const body of bodiesFor(SETUPS[kind].table, balls[0], yaw, lift, h * 100, left)) {
      const s = takeStance(SETUPS[kind].table, balls, 0, yaw, lift, 0, h * 100, null, false, { left, body });
      if (body !== 'stand') expect(s.body).toBe(body);
      for (const d of [s.hand, s.grip]) { all++; if (Math.hypot(balls[0].x - Math.cos(yaw) * d - s.neck.x, balls[0].y - Math.sin(yaw) * d - s.neck.y) > 0.5 * h) far++; }
    }
    expect(far / all).toBeLessThan(0.05);
  });
  it('나무틀에 오른 다리는 천 위로 가지 않고 한 발은 바닥을 딛는다', () => {
    for (const { stand: s, kind, h } of cases) if (s.raised) {
      const foot = { x: s.hip.x + s.raised.by.x, y: s.hip.y + s.raised.by.y };
      expect(outside(kind, foot) + TABLE_EDGE).toBeGreaterThan(0.03);
      if (h > 1.6) expect(Math.hypot(s.hip.x - s.feet.x, s.hip.y - s.feet.y, s.hip.z)).toBeLessThan(0.65 * h);
    }
  });
  it('조준을 조금씩 돌릴 때 자세가 왔다 갔다 하지 않는다', () => {
    const { table: T, balls } = SETUPS.three;
    let last: Stand | null = null, changes = 0;
    for (let i = 0; i < 3600; i++) {
      // 앞뒤로 떨리며 천천히 한 바퀴 돈다
      const yaw = i / 3600 * 2 * Math.PI + (i % 2) * 0.004, next: Stand = takeStance(T, balls, 0, yaw, 0.05, 0, 170, last);
      if (last && (next.bridge !== last.bridge || Math.hypot(next.hip.x - last.hip.x, next.hip.y - last.hip.y) > 0.3)) changes++;
      last = next;
    }
    expect(changes).toBeLessThan(16);
  });
  it('일어난 자리는 걸어 다닐 수 있는 곳이다', () => { for (const { stand, kind } of cases) expect(outside(kind, riseFrom(stand, SETUPS[kind].table, WALKWAY)) + TABLE_EDGE).toBeGreaterThanOrEqual(WALKWAY - 1e-9); });
  it('자리를 옮길 때 테이블을 가로지르지 않는다', () => {
    const { table: T } = SETUPS.three;
    for (let i = 0; i < 300; i++) {
      const a = cases[i * 2].stand.feet, b = cases[i * 2 + 2].stand.feet;
      for (let t = 0; t <= 1; t += 0.1) expect(outside('three', around(a, b, t, T))).toBeGreaterThan(-0.01);
      expect(around(a, b, 1, T).x).toBeCloseTo(b.x); expect(around(a, b, 1, T).y).toBeCloseTo(b.y);
    }
  });
});
