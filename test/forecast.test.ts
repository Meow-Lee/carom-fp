import { afterEach, describe, expect, it, vi } from 'vitest';
import { minCueLift } from '../shared/cue-lift.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { judge } from '../shared/rules/judge.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import type { GameKind } from '../shared/setups.ts';
import { forecast, MAX_DOTS, MAX_MARKS } from '../src/game/forecast.ts';
import { loadSettings } from '../src/game/settings.ts';

const shotOf = (kind: GameKind, angle: number, speed: number): Shot => {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  return { dirX: dir.x, dirY: dir.y, side: 0.15, top: 0.1, speed, lift: Math.sin(minCueLift(SETUPS[kind].table, openingBalls(kind, 0), 0, dir, 0.15, 0.1)) };
};
const all = (['three', 'four'] as const).flatMap(kind => Array.from({ length: 240 }, (_, i) => {
  const balls = openingBalls(kind, 0), shot = shotOf(kind, i * 2.399963, 1.5 + i % 6);
  return { kind, balls, shot, real: simulate(SETUPS[kind].table, balls, 0, shot), told: forecast({ kind, balls, cue: 0, shot }) };
}));
const apart = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y);

describe('예상 경로', () => {
  it('목적구를 다 맞히지 못하면 실제로 멈추는 곳까지 간다', () => {
    const short = all.filter(c => judge(c.kind, c.real.events, 0).hits < 2);
    expect(short.length).toBeGreaterThan(10);
    for (const { told, real } of short) expect(apart(told.dots.at(-1)!, real.final[0])).toBeLessThan(0.08);
  });
  it('두 목적구를 다 맞히면 두 번째 공 바로 앞에서 끝난다', () => {
    const scored = all.filter(c => judge(c.kind, c.real.events, 0).hits === 2);
    expect(scored.length).toBeGreaterThan(5);
    for (const { kind, real, told } of scored) {
      const n = real.events.findIndex((e, i) => judge(kind, real.events.slice(0, i + 1), 0).hits === 2 && e.type === 'ball');
      const mine = real.events.slice(0, n + 1).filter(e => e.type === 'cushion' ? e.ball === 0 : e.type === 'ball' && (e.a === 0 || e.b === 0));
      expect(told.marks.length).toBe(Math.min(MAX_MARKS, mine.length));
      expect(apart(told.dots.at(-1)!, told.marks.at(-1)!)).toBeLessThan(0.08);
    }
  });
  it('길이 처음 자리로 돌아와도 내 공 위에는 점을 두지 않는다', () => {
    const back = all.filter(c => c.told.dots.some((p, i) => i > 0 && apart(p, c.told.dots[i - 1]) > 0.09));
    expect(back.length).toBeGreaterThan(3);
    for (const { told, balls, kind } of all) for (const p of told.dots) expect(apart(p, balls[0])).toBeGreaterThan(SETUPS[kind].table.radius * 1.5);
  });
  it('점은 테이블 안에 고르게 놓이고 정한 수를 넘지 않는다', () => {
    for (const { kind, told, balls } of all) {
      const { length, width } = SETUPS[kind].table;
      expect(told.dots.length).toBeLessThanOrEqual(MAX_DOTS);
      told.dots.forEach((p, i) => {
        expect(Math.abs(p.x) < length / 2 && Math.abs(p.y) < width / 2).toBe(true);
        // 처음 공이 놓인 자리를 지날 때만 비운다
        if (i && Math.min(apart(p, balls[0]), apart(told.dots[i - 1], balls[0])) > 0.1) expect(apart(p, told.dots[i - 1])).toBeLessThan(0.08);
      });
    }
  });
  it('삑사리가 날 샷이어도 알려 주지 않는다', () => {
    const { kind, balls, shot, told } = all[0];
    expect(forecast({ kind, balls, cue: 0, shot: { ...shot, slip: true } })).toEqual(told);
  });
});

describe('저장한 설정', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  it('예전에 고른 혼자 연습은 AI 대전으로 바뀌고, 온라인은 그대로다', () => {
    for (const [saved, mode] of [['practice', 'ai'], [undefined, 'ai'], ['ai', 'ai'], ['online', 'online']]) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ mode: saved, guide: true }) });
      expect(loadSettings()).toMatchObject({ mode, guide: true });
    }
  });
  it('없어진 장소나 잘못된 값이면 기본 당구장으로 돌아간다', () => {
    for (const [saved, venue] of [[undefined, 'club'], ['beach', 'club'], ['rooftop', 'rooftop'], ['hanok', 'hanok']]) {
      vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ venue: saved }) });
      expect(loadSettings().venue).toBe(venue);
    }
  });
});
