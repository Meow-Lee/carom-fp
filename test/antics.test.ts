import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { BORED, IDLING, OPENER, pick, REACTIONS, WATCHING } from '../src/game/antics.ts';
import type { Antic, Stature } from '../src/game/antics.ts';
import { frame } from '../src/game/postures.ts';

const all = [...new Set<Antic>([...Object.values(WATCHING), ...Object.values(IDLING), ...Object.values(BORED), ...Object.values(OPENER), ...Object.values(REACTIONS).flat()])];
const SIT: Stature = { seat: 0.27, chest: 0.52 }, STAND: Stature = { seat: null, chest: 0.668 };
const bodies = (a: Antic) => [SIT, STAND].filter(b => a.only !== (b.seat === null ? 'sit' : 'stand'));

describe('구경꾼의 동작', () => {
  it('손을 가슴 위로 든 채 0.6초 넘게 멈춰 있지 않는다', () => {
    for (const a of all) for (const me of bodies(a)) for (const s of [0, 1]) {
      const span = a.time[1], spot = (t: number) => a.pose(frame(0, 0, 0, 1.7, (a.hop?.(t) ?? 0) * 1.7), me, t, span).hands?.[s]?.at;
      for (let t = 0.4; t < span - 1; t += 0.2) {
        const near = Array.from({ length: 13 }, (_, i) => spot(t + i * 0.05)), first = near[0];
        if (!first || first.y < (me.chest + 0.2) * 1.7) continue;
        expect(Math.max(...near.map(p => p!.distanceTo(first))), JSON.stringify({ t, name: all.indexOf(a) })).toBeGreaterThan(0.01);
      }
    }
  });
  it('손과 골반이 한 화면 사이에 튀지 않는다', () => {
    for (const a of all) for (const me of bodies(a)) {
      const span = a.time[0], at = (t: number) => { const p = a.pose(frame(0, 0, 0, 1.7), me, t, span); return [p.hands?.[0]?.at, p.hands?.[1]?.at, p.hip].filter(v => v) as THREE.Vector3[]; };
      for (let t = 0; t < span; t += 1 / 60) at(t).forEach((p, i) => { const d = p.distanceTo(at(t + 1 / 60)[i]); expect(d, String(all.indexOf(a))).toBeLessThan(0.06); });
    }
  });
  it('제자리에서 도는 동작은 처음 쪽을 보며 시작하고 끝난다', () => {
    for (const a of all) if (a.turn) for (const span of a.time) { expect(a.turn(0, span)).toBeCloseTo(0); expect(Math.abs(Math.sin(a.turn(span, span) / 2))).toBeLessThan(1e-6); }
  });
  it('휘파람은 동작이 끝나기 전에 다 분다', () => {
    for (const a of all) for (const t of a.whistle ?? []) expect(t).toBeLessThan(a.time[0] - 0.3);
  });
  it('파도타기는 순서가 빠른 사람부터 팔을 올린다', () => {
    const wave = OPENER.win!, peak = (order: number) => { let best = 0, when = 0; for (let t = 0; t < 2.2; t += 0.05) { const y = wave.pose(frame(0, 0, 0, 1.7), { ...STAND, order }, t, 4).hands![1]!.at.y; if (y > best + 1e-6) { best = y; when = t; } } return when; };
    const peaks = [0, 1, 2, 3, 4].map(peak);
    expect(peaks).toEqual([...peaks].sort((a, b) => a - b));
    expect(new Set(peaks).size).toBe(5);
  });
  it('반응마다 앉은 사람과 선 사람 모두 셋 넘게 고를 수 있고, 직전 것은 다시 하지 않는다', () => {
    for (const list of Object.values(REACTIONS)) for (const seated of [true, false]) {
      const seen = new Set<Antic>();
      let last: Antic | null = null;
      for (let i = 0; i < 200; i++) { const a = pick(list, seated, last, Math.random); expect(a).not.toBe(last); expect(a.only).not.toBe(seated ? 'stand' : 'sit'); seen.add(a); last = a; }
      expect(seen.size).toBeGreaterThanOrEqual(3);
    }
  });
});
