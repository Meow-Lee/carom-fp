import { describe, expect, it } from 'vitest';
import { minCueLift } from '../shared/cue-lift.ts';
import { CUE, THREE_CUSHION_TABLE as T } from '../shared/physics/constants.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { Playback } from '../src/game/playback.ts';
import { blendPose, clampHeight, eyeHeight, HEIGHT, standBehind, stancePose, standingPose, TABLE_HEIGHT, viewOf, VIEWS, walk } from '../src/game/player.ts';
import { Stroke } from '../src/game/stroke.ts';

const deg = (r: number) => r * 180 / Math.PI;

describe('키에 따른 시점', () => {
  it('서 있을 때 눈높이가 키에 비례한다', () => {
    expect(standingPose({ x: 0, y: 2 }, 0, 0, 150).z).toBeCloseTo(1.40, 2);
    expect(standingPose({ x: 0, y: 2 }, 0, 0, 190).z).toBeCloseTo(1.78, 2);
  });
  it('엎드렸을 때 키가 크면 눈이 더 높고 더 뒤에 있다', () => {
    const short = stancePose({ x: 0, y: 0 }, 0, 150, 1, 0.035, 0), tall = stancePose({ x: 0, y: 0 }, 0, 190, 1, 0.035, 0);
    expect(tall.z).toBeGreaterThan(short.z + 0.05);
    expect(tall.x).toBeLessThan(short.x - 0.1);
  });
  it('어떤 키로도 엎드리면 서 있을 때보다 낮고 천보다 높다', () => {
    for (let cm = HEIGHT.min; cm <= HEIGHT.max; cm += 10) {
      const { z } = stancePose({ x: 0, y: 0 }, 0, cm, 1, 0.035, 0);
      expect(z).toBeLessThan(eyeHeight(cm));
      expect(z).toBeGreaterThan(TABLE_HEIGHT + 0.1);
    }
  });
  it('걸터앉으면 더 높고 넓게, 다리를 걸치면 더 낮고 가깝게 보며, 눈은 늘 큐보다 위에 있다', () => {
    for (let cm = HEIGHT.min; cm <= HEIGHT.max; cm += 10) for (const lift of [0.035, 0.3, 0.8]) {
      const at = (body: keyof typeof VIEWS) => stancePose({ x: 0, y: 0 }, 0, cm, 1, lift, 0, viewOf(body, false)), [stand, sit, leg] = [at('stand'), at('sit'), at('leg')];
      expect(sit.z).toBeGreaterThan(stand.z);
      expect(leg.z).toBeLessThanOrEqual(stand.z);
      expect(sit.fov).toBeGreaterThan(stand.fov);
      expect(leg.fov).toBeLessThan(stand.fov);
      for (const p of [stand, sit, leg]) { expect(p.y).toBeCloseTo(0); expect(p.z - TABLE_HEIGHT).toBeGreaterThan(-p.x * Math.tan(lift) + 0.1); }
    }
    expect(viewOf('sit', true).roll).toBe(-viewOf('sit', false).roll);
  });
  it('잘못된 키는 쓸 수 있는 값으로 바꾼다', () => {
    expect([clampHeight(NaN), clampHeight(0), clampHeight(999), clampHeight(172.4)]).toEqual([HEIGHT.initial, HEIGHT.min, HEIGHT.max, 172]);
  });
  it('시점 전환은 가까운 쪽으로 돈다', () => {
    const at = (yaw: number) => standingPose({ x: 0, y: 0 }, yaw, 0, 170);
    expect(Math.abs(blendPose(at(3), at(-3), 0.5).yaw)).toBeCloseTo(Math.PI, 5);
  });
});

describe('이동', () => {
  it('테이블과 벽을 통과하지 못한다', () => {
    let p = { x: 0, y: -2 };
    for (let i = 0; i < 300; i++) p = walk(p, Math.PI / 2, 1, 0, 1 / 60, T);
    expect(p.y).toBeLessThan(-T.width / 2 - 0.3);
    for (let i = 0; i < 600; i++) p = walk(p, -Math.PI / 2, 1, 0, 1 / 60, T);
    expect(p.y).toBeCloseTo(-3.25, 5);
  });
  it('오른쪽으로 걸으면 보는 방향의 오른쪽으로 간다', () => {
    expect(walk({ x: 0, y: -2 }, Math.PI / 2, 0, 1, 0.1, T).x).toBeGreaterThan(0);
  });
  it('겨냥한 뒤 서는 자리는 테이블 밖이고 공 뒤쪽이다', () => {
    for (let yaw = -3; yaw < 3; yaw += 0.25) {
      const p = standBehind({ x: 0.4, y: -0.3 }, yaw, T);
      expect(Math.abs(p.x) > T.length / 2 + 0.3 || Math.abs(p.y) > T.width / 2 + 0.3).toBe(true);
      expect((0.4 - p.x) * Math.cos(yaw) + (-0.3 - p.y) * Math.sin(yaw)).toBeGreaterThan(0);
    }
  });
});

describe('스트로크', () => {
  /** 당긴 뒤 pxPerMs 속도로 민다 */
  function flick(pxPerMs: number, every: number) {
    const s = new Stroke();
    s.begin('shoot', 0);
    let t = 0;
    for (let i = 0; i < 20; i++) s.move(15, t += every);
    for (let i = 0; i < 500; i++) { const v = s.move(-pxPerMs * every, t += every); if (v !== null) return v; }
    return null;
  }
  it('세기는 미는 속도로 정해지고 마우스 보고율에 거의 좌우되지 않는다', () => {
    expect(flick(5, 16)).toBeCloseTo(3, 1);
    expect(flick(5, 4)).toBeCloseTo(3, 1);
    expect(flick(2, 8)).toBeCloseTo(1.2, 1);
    expect(flick(100, 16)).toBe(CUE.maxSpeed);
  });
  it('당기지 않으면 치지 않는다', () => {
    const s = new Stroke();
    s.begin('shoot', 0);
    expect(s.move(-500, 10)).toBeNull();
    expect(s.gap).toBeGreaterThan(0);
  });
  it('연습 스트로크는 공에 닿지 않는다', () => {
    const s = new Stroke();
    s.begin('practice', 0);
    s.move(300, 10);
    expect(s.move(-900, 30)).toBeNull();
    expect(s.gap).toBeGreaterThan(0);
  });
});

describe('큐 각도', () => {
  const dir = { x: 1, y: 0 };
  it('열린 자리에서는 거의 눕힌다', () => expect(deg(minCueLift(T, [{ x: 0, y: 0 }], 0, dir, 0, 0))).toBeLessThan(4));
  it('쿠션에 붙은 공은 큐를 세운다', () => {
    const ball = { x: -T.length / 2 + T.radius, y: 0 };
    expect(deg(minCueLift(T, [ball], 0, dir, 0, 0))).toBeGreaterThan(15);
    expect(deg(minCueLift(T, [ball], 0, dir, 0, 0.4))).toBeLessThan(deg(minCueLift(T, [ball], 0, dir, 0, 0)));
  });
  it('바로 뒤에 공이 있으면 세우고, 앞에 있으면 그대로다', () => {
    expect(deg(minCueLift(T, [{ x: 0, y: 0 }, { x: -0.15, y: 0 }], 0, dir, 0, 0))).toBeGreaterThan(10);
    expect(deg(minCueLift(T, [{ x: 0, y: 0 }, { x: 0.15, y: 0 }], 0, dir, 0, 0))).toBeLessThan(4);
  });
});

it('재생은 모든 충돌을 한 번씩 알리고 최종 위치에서 끝난다', () => {
  const r = simulate(T, [{ x: -0.7, y: 0 }, { x: 0.3, y: 0.01 }], 0, { dirX: 1, dirY: 0, side: 0.2, top: 0, speed: 3, lift: 0 });
  const p = new Playback(r);
  let seen = 0, last = p.speed(0);
  expect(last).toBeGreaterThan(1); // 구르는 소리의 세기가 된다
  while (!p.done) { seen += p.advance(1 / 60).length; if (p.time > r.duration - 0.2 && !p.done) last = Math.max(p.speed(0), p.speed(1)); }
  expect(last).toBeLessThan(0.1);
  expect(p.speed(0) + p.speed(1)).toBe(0);
  expect(seen).toBe(r.events.length);
  for (const [i, b] of r.final.entries()) { expect(p.ball(i).x).toBeCloseTo(b.x, 5); expect(p.ball(i).y).toBeCloseTo(b.y, 5); }
});
