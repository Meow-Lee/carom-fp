import { describe, expect, it } from 'vitest';
import { minCueLift } from '../shared/cue-lift.ts';
import { CHANCE, planGust, QUIET_SHOTS } from '../shared/intruder.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { GUST } from '../shared/physics/gust.ts';
import { FRAME_STRIDE, FRAME_TIME, simulate } from '../shared/physics/simulate.ts';
import { SETUPS } from '../shared/setups.ts';
import { Playback } from '../src/game/playback.ts';

/** 늘 같은 순서로 나오는 난수 */
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
/** 난입은 꼭 뽑히고 나머지는 난수를 쓴다 */
const always = (seed: number) => { const r = random(seed); let first = true; return () => { if (first) { first = false; return 0; } return r(); }; };

const T = SETUPS.three.table, BALLS = SETUPS.three.balls;
const shot = (angle: number, speed = 3): Shot => {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  return { dirX: dir.x, dirY: dir.y, side: 0.1, top: 0.1, speed, lift: Math.sin(minCueLift(T, BALLS, 0, dir, 0.1, 0.1)) };
};
const cases = Array.from({ length: 24 }, (_, i) => {
  const s = shot(i * 0.83 + 0.2, 2 + i % 3), base = simulate(T, BALLS, 0, s);
  return { s, base, gust: planGust('often', 9, T, base, 0, s, always(i + 1)) };
});

describe('바람', () => {
  it('불기 전까지의 궤적은 끝자리까지 같고, 분 뒤에는 달라진다', () => {
    for (const { s, base, gust } of cases) {
      if (!gust) continue;
      const blown = simulate(T, BALLS, 0, s, true, gust), same = Math.floor(gust.t / FRAME_TIME) * 3 * FRAME_STRIDE;
      expect(blown.frames.slice(0, same)).toEqual(base.frames.slice(0, same));
      expect(blown.final).not.toEqual(base.final);
      expect(simulate(T, BALLS, 0, s, false, gust).final).toEqual(blown.final);
    }
  });
  it('공이 테이블 밖으로 나가거나 겹치지 않는다', () => {
    for (const { s, gust } of cases) {
      const { final } = simulate(T, BALLS, 0, s, false, gust);
      for (const [i, p] of final.entries()) {
        expect(Math.abs(p.x)).toBeLessThan(T.length / 2);
        expect(Math.abs(p.y)).toBeLessThan(T.width / 2);
        for (const q of final.slice(i + 1)) expect(Math.hypot(p.x - q.x, p.y - q.y)).toBeGreaterThan(2 * T.radius - 1e-6);
      }
    }
  });
  it('밀리는 거리는 대체로 몇 cm에서 십몇 cm다', () => {
    const moved = cases.filter(c => c.gust).map(({ s, base, gust }) => Math.max(...simulate(T, BALLS, 0, s, false, gust).final.map((p, i) => Math.hypot(p.x - base.final[i].x, p.y - base.final[i].y)))).sort((a, b) => a - b);
    const middle = moved[moved.length >> 1];
    expect(middle).toBeGreaterThan(0.03);
    expect(middle).toBeLessThan(0.18);
  });
  it('재생 도중에 결과를 바꿔 끼워도 지나간 충돌이 다시 나오지 않는다', () => {
    const { s, base, gust } = cases.find(c => c.gust && c.base.events.length > 3)!, blown = simulate(T, BALLS, 0, s, true, gust);
    const p = new Playback(base), seen = [...p.advance(1)];
    p.swap(blown);
    while (!p.done) seen.push(...p.advance(0.05));
    expect(seen).toEqual(blown.events);
    expect(p.ball(0).x).toBeCloseTo(blown.final[0].x, 5);
  });
});

describe('난입', () => {
  it('친 지 2초 뒤부터 불고, 분 뒤에도 공이 구르며, 테이블 가에 선다', () => {
    expect(cases.filter(c => c.gust).length).toBeGreaterThan(15);
    for (const { base, gust } of cases) if (gust) {
      expect(gust.t).toBeGreaterThanOrEqual(2);
      expect(gust.t + GUST.time).toBeLessThan(base.duration);
      expect(Math.abs(gust.x) === T.length / 2 || Math.abs(gust.y) === T.width / 2).toBe(true);
      expect(Math.hypot(gust.dirX, gust.dirY)).toBeCloseTo(1);
    }
  });
  it('치는 사람 쪽 가장자리로는 오지 않는다', () => {
    const s = shot(0, 4), base = simulate(T, BALLS, 0, s); // +x로 치면 사람은 -x 쪽에 있다
    for (let i = 1; i < 60; i++) { const g = planGust('often', 9, T, base, 0, s, always(i)); if (g) expect(g.x).not.toBe(-T.length / 2); }
  });
  it('짧은 샷에는 나오지 않는다', () => { const s = shot(1, 0.12), base = simulate(T, BALLS, 0, s); expect(base.duration).toBeLessThan(3.5); expect(planGust('often', 9, T, base, 0, s, always(1))).toBeNull(); });
  it('정한 확률로 나오고, 껐거나 막 나왔으면 나오지 않는다', () => {
    const { s, base } = cases.find(c => c.gust)!, r = random(77);
    const share = (mode: 'off' | 'rare' | 'often', quiet: number, n = 3000) => { let c = 0; for (let i = 0; i < n; i++) if (planGust(mode, quiet, T, base, 0, s, r)) c++; return c / n; };
    expect(Math.abs(share('often', QUIET_SHOTS) - CHANCE.often)).toBeLessThan(0.03);
    expect(Math.abs(share('rare', QUIET_SHOTS) - CHANCE.rare)).toBeLessThan(0.02);
    expect(share('off', 99, 200)).toBe(0);
    expect(share('often', QUIET_SHOTS - 1, 200)).toBe(0);
  });
});
