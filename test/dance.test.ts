import { describe, expect, it } from 'vitest';
import { DANCES, parseClient } from '../shared/protocol.ts';
import { beatsOf, dance, DANCE_TIME, danceTurn, pickDance } from '../src/game/dance.ts';
import { frame } from '../src/game/postures.ts';

describe('세러머니', () => {
  it('모든 종류가 나오고, 같은 것이 이어서 나오지 않는다', () => {
    const seen = new Set<string>();
    let last = null;
    for (let i = 0; i < 300; i++) { const next = pickDance(last); expect(next).not.toBe(last); seen.add(last = next); }
    expect([...seen].sort()).toEqual([...DANCES].sort());
  });
  it('손과 발이 몸에서 닿을 곳에 있고 갑자기 튀지 않는다', () => {
    for (const kind of DANCES) {
      let before: ReturnType<typeof dance> | null = null;
      for (let t = 0; t <= DANCE_TIME + 0.2; t += 1 / 60) {
        const turn = danceTurn(kind, t), p = dance(kind, frame(0, 0, turn, 1), turn, t), spots = [p.hip!, ...p.feet!.map(f => f!), ...p.hands!.map(h => h!.at)];
        for (const [i, s] of spots.entries()) {
          expect(s.y, `${kind} ${t}`).toBeGreaterThan(0);
          if (i > 2) expect(s.distanceTo(p.hip!), `${kind} ${t}`).toBeLessThan(0.85);
        }
        const was = before && [before.hip!, ...before.feet!.map(f => f!), ...before.hands!.map(h => h!.at)];
        was?.forEach((s, i) => expect(s.distanceTo(spots[i]), `${kind} ${t}`).toBeLessThan(0.16));
        before = p;
      }
      for (const b of beatsOf(kind)) expect(b.t).toBeLessThan(DANCE_TIME);
    }
  });
  it('모르는 종류는 받지 않는다', () => {
    expect(parseClient(JSON.stringify({ type: 'taunt', dance: 'bow' }))).toEqual({ type: 'taunt', dance: 'bow' });
    for (const bad of ['beer', 'x', undefined, 3]) expect(parseClient(JSON.stringify({ type: 'taunt', dance: bad }))).toBeNull();
  });
});
