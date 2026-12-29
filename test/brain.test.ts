import { describe, expect, it } from 'vitest';
import { minCueLift } from '../shared/cue-lift.ts';
import { CUE } from '../shared/physics/constants.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { judge } from '../shared/rules/judge.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import type { GameKind } from '../shared/setups.ts';
import { choose } from '../src/game/brain.ts';
import type { Level, Plan } from '../src/game/brain.ts';

/** 씨앗이 같으면 늘 같은 난수 */
function seeded(seed: number): () => number {
  return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const play = (kind: GameKind, p: Plan) => judge(kind, simulate(SETUPS[kind].table, openingBalls(kind, 0), 0, { dirX: Math.cos(p.yaw), dirY: Math.sin(p.yaw), side: p.side, top: p.top, speed: p.speed, lift: Math.sin(p.lift) }, false).events, 0);
const think = (kind: GameKind, level: Level, seed: number, finishing = false) => choose({ kind, balls: openingBalls(kind, 0), cue: 0, finishing, level }, seeded(seed));

describe('AI의 샷', () => {
  it('실력이 좋을수록 처음 배치에서 자주 득점한다', () => {
    const wins = (level: Level, n: number) => Array.from({ length: n }, (_, i) => play('four', think('four', level, i)).scored).filter(Boolean).length / n;
    expect(wins('hard', 4)).toBeGreaterThan(wins('easy', 12));
  }, 60_000);

  it('칠 수 있는 샷만 고른다', () => {
    for (const kind of ['three', 'four'] as const) for (let seed = 0; seed < 10; seed++) {
      const p = think(kind, 'easy', seed, seed % 2 === 1), { table } = SETUPS[kind];
      expect(Math.hypot(p.side, p.top)).toBeLessThan(CUE.maxOffset);
      expect(p.speed).toBeGreaterThan(0);
      expect(p.speed).toBeLessThanOrEqual(CUE.maxSpeed);
      expect(p.lift).toBe(minCueLift(table, openingBalls(kind, 0), 0, { x: Math.cos(p.yaw), y: Math.sin(p.yaw) }, p.side, p.top));
    }
  }, 60_000);
});
