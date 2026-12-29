import { readFileSync, readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Ball } from '../shared/physics/ball.ts';
import { collideBalls } from '../shared/physics/ball.ts';
import { applyCloth } from '../shared/physics/cloth.ts';
import { BALL, CUE, FOUR_BALL_TABLE, THREE_CUSHION_TABLE as T } from '../shared/physics/constants.ts';
import type { Table } from '../shared/physics/constants.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { strike } from '../shared/physics/cue.ts';
import { collideCushion, cushionContact } from '../shared/physics/cushion.ts';
import { FRAME_STRIDE, FRAME_TIME, simulate } from '../shared/physics/simulate.ts';
import { EXPECTED, EXPECTED_GUST, fingerprint } from './golden.ts';

const ball = (p: Partial<Ball> = {}): Ball => ({ x: 0, y: 0, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, ...p });
const shot = (p: Partial<Shot> = {}): Shot => ({ dirX: 1, dirY: 0, side: 0, top: 0, speed: 2, lift: 0, ...p });
const energy = (b: Ball, R: number) =>
  (b.vx ** 2 + b.vy ** 2) / 2 + 0.2 * R * R * (b.wx ** 2 + b.wy ** 2 + b.wz ** 2);

/** 재현 가능한 난수 */
function random(seed: number) {
  let s = seed;
  return () => (s = (s * 48271) % 2147483647) / 2147483647;
}

describe('큐', () => {
  it('중심을 치면 회전 없이 나간다', () => {
    const b = ball();
    strike(b, shot(), T);
    expect(b.vx).toBeGreaterThan(2);
    expect([b.vy, b.wx, b.wy, b.wz].map(Math.abs)).toEqual([0, 0, 0, 0]);
  });
  it('당점 0.4R 위를 치면 바로 구른다', () => {
    const b = ball();
    strike(b, shot({ top: 0.4 }), T);
    expect(b.wy * T.radius).toBeCloseTo(b.vx, 10);
  });
  it('오른쪽을 치면 위에서 볼 때 반시계로 돈다', () => {
    const b = ball();
    strike(b, shot({ side: 0.3 }), T);
    expect(b.wz).toBeGreaterThan(0);
  });
  it('한계를 넘은 당점은 미스큐다', () => {
    const b = ball();
    expect(strike(b, shot({ side: 0.45, top: 0.45 }), T)).toBe(true);
    expect(Math.hypot(b.vx, b.vy)).toBeLessThan(1);
  });
});

describe('천', () => {
  it('회전 없이 미끄러진 공은 처음 속도의 5/7에서 구르기 시작한다', () => {
    const b = ball({ vx: 3 });
    let steps = 0;
    while (Math.abs(b.vx - T.radius * b.wy) > 1e-9) { applyCloth(b, T.radius, 1e-5); steps++; }
    expect(b.vx).toBeCloseTo(3 * 5 / 7, 3);
    expect(steps).toBeGreaterThan(1000);
  });
  it('끌어친 공은 목적구를 맞힌 뒤 뒤로, 밀어친 공은 앞으로 간다', () => {
    // 목적구가 돌아와 다시 부딪히기 전, 충돌 1초 뒤에 큐볼이 충돌 지점에서 얼마나 움직였는지 본다
    const after = (top: number) => {
      const r = simulate(T, [{ x: -0.3, y: 0 }, { x: 0, y: 0 }], 0, shot({ top, speed: 1.5 }));
      return r.frames[Math.round((r.events[0].t + 1) / FRAME_TIME) * 2 * FRAME_STRIDE] + 2 * T.radius;
    };
    expect(after(-0.45)).toBeLessThan(-0.05);
    expect(after(0.45)).toBeGreaterThan(0.05);
  });
});

describe('공끼리', () => {
  it('정면으로 맞히면 속도가 거의 다 넘어가고 운동량이 보존된다', () => {
    const a = ball({ vx: 2 }), b = ball({ x: 2 * T.radius });
    expect(collideBalls(a, b, T.radius)).toBe(2);
    expect(b.vx).toBeCloseTo(2 * (1 + BALL.restitution) / 2, 10);
    expect(a.vx + b.vx).toBeCloseTo(2, 10);
  });
  it('얇게 맞히면 약 90도로 갈라진다', () => {
    const R = T.radius, a = ball({ vx: 2 }), b = ball({ x: R * Math.sqrt(3), y: R });
    collideBalls(a, b, R);
    const cos = (a.vx * b.vx + a.vy * b.vy) / Math.hypot(a.vx, a.vy) / Math.hypot(b.vx, b.vy);
    expect(Math.acos(cos) * 180 / Math.PI).toBeGreaterThan(80);
    expect(Math.acos(cos) * 180 / Math.PI).toBeLessThan(95);
  });
  it('회전이 있어도 에너지가 늘지 않는다', () => {
    const rnd = random(7), r = (k: number) => (rnd() - 0.5) * k;
    for (let i = 0; i < 2000; i++) {
      const a = ball({ vx: r(12), vy: r(12), wx: r(400), wy: r(400), wz: r(400) });
      const b = ball({ x: 2 * T.radius, vx: r(12), vy: r(12), wx: r(400), wy: r(400), wz: r(400) });
      const before = energy(a, T.radius) + energy(b, T.radius);
      collideBalls(a, b, T.radius);
      expect(energy(a, T.radius) + energy(b, T.radius)).toBeLessThanOrEqual(before * (1 + 1e-12));
    }
  });
});

describe('쿠션', () => {
  const rolling = (vx: number, vy: number, wz = 0) => ball({ vx, vy, wx: -vy / T.radius, wy: vx / T.radius, wz });
  /** +y 쿠션에 45도로 들어간 공의 반사 기울기(vx / -vy) */
  const slope = (wz: number) => { const b = rolling(1.5, 1.5, wz); collideCushion(b, 0, 1, T); return b.vx / -b.vy; };

  it('순회전은 길게, 역회전은 짧게 반사한다', () => {
    expect(slope(60)).toBeGreaterThan(slope(0) + 0.1);
    // 회전이 없어도 마찰이 이미 한계에 가까워 역회전 쪽 차이는 더 작다
    expect(slope(-60)).toBeLessThan(slope(0) - 0.05);
  });
  it('좌우 대칭이다', () => {
    const a = rolling(1.2, 2, 30), b = rolling(-1.2, 2, -30);
    collideCushion(a, 0, 1, T); collideCushion(b, 0, 1, T);
    expect(b.vx).toBeCloseTo(-a.vx, 10);
    expect(b.vy).toBeCloseTo(a.vy, 10);
    expect(b.wz).toBeCloseTo(-a.wz, 8);
  });
  it('늘 튀어나오고 에너지가 늘지 않는다', () => {
    const rnd = random(11), r = (k: number) => (rnd() - 0.5) * k;
    for (let i = 0; i < 1000; i++) {
      const b = ball({ vx: r(12), vy: 0.01 + rnd() * 6, wx: r(400), wy: r(400), wz: r(400) });
      const before = energy(b, T.radius);
      collideCushion(b, 0, 1, T);
      expect(b.vy).toBeLessThan(0);
      expect(energy(b, T.radius)).toBeLessThanOrEqual(before * 1.005);
    }
  });
});

describe('simulate', () => {
  function check(table: Table, count: number, seed: number) {
    const rnd = random(seed), R = table.radius, { c } = cushionContact(table);
    const maxX = table.length / 2 - R * c + 1e-9, maxY = table.width / 2 - R * c + 1e-9;
    for (let n = 0; n < 60; n++) {
      const points: { x: number; y: number }[] = [];
      while (points.length < count) {
        const p = { x: (rnd() - 0.5) * (table.length - 2 * R), y: (rnd() - 0.5) * (table.width - 2 * R) };
        if (points.every(q => Math.hypot(p.x - q.x, p.y - q.y) > 2 * R)) points.push(p);
      }
      const s = shot({ dirX: rnd() - 0.5, dirY: rnd() - 0.5, side: rnd() - 0.5, top: rnd() - 0.5, speed: rnd() * CUE.maxSpeed, lift: rnd() * 0.3 });
      const { final, frames, events, duration } = simulate(table, points, 0, s);
      expect(duration).toBeLessThan(40);
      for (let i = 0; i < frames.length; i += 5) {
        if (Math.abs(frames[i]) > maxX + 1e-6 || Math.abs(frames[i + 1]) > maxY + 1e-6) throw new Error(`테이블 밖: 샷 ${n}`);
      }
      for (let i = 0; i < count; i++) for (let j = 0; j < i; j++) {
        expect(Math.hypot(final[i].x - final[j].x, final[i].y - final[j].y)).toBeGreaterThan(2 * R - 1e-6);
      }
      for (let i = 1; i < events.length; i++) expect(events[i].t).toBeGreaterThanOrEqual(events[i - 1].t);
    }
  }
  it('무작위 샷에서도 공이 나가거나 겹치지 않는다 (3쿠션)', () => check(T, 3, 3));
  it('무작위 샷에서도 공이 나가거나 겹치지 않는다 (4구)', () => check(FOUR_BALL_TABLE, 4, 5));

  it('붙어 있는 공을 쳐도 멈추지 않고 끝난다', () => {
    const R = T.radius;
    const r = simulate(T, [{ x: 0, y: 0 }, { x: 2 * R, y: 0 }, { x: 4 * R, y: 0 }], 0, shot({ speed: 4 }));
    expect(r.duration).toBeLessThan(40);
    expect(r.events.some(e => e.type === 'ball' && e.b === 2)).toBe(true);
  });

  it('정해 둔 샷의 결과가 저장된 값과 끝자리까지 같다', () => {
    // 물리나 계수를 일부러 바꿨다면 test/golden.ts의 EXPECTED를 새 값으로 고친다
    expect(fingerprint()).toBe(EXPECTED);
    expect(fingerprint(true)).toBe(EXPECTED_GUST);
  });

  it('물리 코드는 결과가 브라우저마다 다를 수 있는 Math 함수를 쓰지 않는다', () => {
    const dir = new URL('../shared/physics/', import.meta.url);
    for (const f of readdirSync(dir)) {
      const used = readFileSync(new URL(f, dir), 'utf8').match(/Math\.\w+(?=\()/g) ?? [];
      expect(used.filter(m => !['Math.sqrt', 'Math.min', 'Math.max', 'Math.abs'].includes(m)), f).toEqual([]);
      expect(readFileSync(new URL(f, dir), 'utf8'), f).not.toMatch(/\w \*\* /);
    }
  });
});
