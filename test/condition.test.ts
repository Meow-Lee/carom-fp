import { describe, expect, it } from 'vitest';
import { CHALK, faded, slipChance, slips } from '../shared/chalk.ts';
import { afterBeer, afterChalk, afterShot, BEER, canDrink, haze, HAZE_PERIOD, rested, sober } from '../shared/condition.ts';
import { atFridge, FRIDGE, ROOM, walk } from '../src/game/player.ts';
import { SETUPS } from '../shared/setups.ts';

const after = (shots: number) => { let c = rested(); for (let i = 0; i < shots; i++) c = afterShot(c); return c; };

describe('초크', () => {
  /** 초크칠 뒤 n번째 샷의 확률(%) */
  const chance = (n: number, side: number, c = after(n - 1)) => Math.round(slipChance(c, side, 0) * 100);
  it('두 번째 샷까지는 안전하고, 거를수록, 가운데에서 멀리 칠수록 위험하다', () => {
    expect([1, 2, 4, 8, 20].map(n => chance(n, 0))).toEqual([0, 0, 3, 8, 8]);
    expect([1, 2, 4, 8, 20].map(n => chance(n, 0.5))).toEqual([0, 0, 17, 50, 50]);
    expect(chance(8, 0.25)).toBeLessThan(chance(8, -0.4));
  });
  it('초크칠하면 다시 안전하고, 취한 동안은 확률이 절반이다', () => {
    expect(slipChance(afterChalk(after(20)), 0.5, 0)).toBe(0);
    expect(slipChance(afterBeer(after(7)), 0.5, 0)).toBe(slipChance(after(7), 0.5, 0) * CHALK.drunk);
  });
  it('칠수록 색이 옅어지다가 확률이 가장 높아질 때 다 바래고, 초크칠하면 돌아온다', () => {
    const tints = [0, 1, 2, 4, 7, 20].map(n => faded(after(n)));
    expect(tints).toEqual([...tints].sort((a, b) => a - b));
    expect([tints[0], tints[4], tints[5]]).toEqual([0, 1, 1]);
    expect(chance(8, 0.5)).toBe(CHALK.chance * 100);
    expect(chance(7, 0.5)).toBeLessThan(CHALK.chance * 100);
    expect(faded(afterChalk(after(20)))).toBe(0);
  });
  it('난수가 확률보다 작을 때만 삑사리가 난다', () => { expect([0, 0.49, 0.5, 0.9].map(luck => slips(after(9), 0.5, 0, luck))).toEqual([true, true, false, false]); expect(slips(after(1), 0.5, 0, 0)).toBe(false); });
});

describe('맥주', () => {
  it('마신 뒤 두 번 쳐야 다시 마신다', () => { const c = afterBeer(rested()); expect([c, afterShot(c), afterShot(afterShot(c))].map(canDrink)).toEqual([false, false, true]); });
  it('연달아 마시면 취기가 한도까지 쌓이고 시간이 지나면 깬다', () => {
    let c = rested();
    for (let i = 0; i < 5; i++) c = afterBeer(c);
    expect([c, sober(c, 100), sober(c, 9999)].map(x => x.drunk)).toEqual([BEER.max, 200, 0]);
  });
  it('많이 취해도 주기마다 20% 이상은 완전히 또렷하고, 취할수록 진하다', () => {
    const cycle = (drunk: number) => Array.from({ length: 900 }, (_, i) => haze(drunk, i / 900 * HAZE_PERIOD));
    const clear = (drunk: number) => cycle(drunk).filter(h => h === 0).length / 900;
    expect(clear(300)).toBeGreaterThan(0.2);
    expect(clear(100)).toBeGreaterThan(clear(300));
    expect(Math.max(...cycle(300))).toBeGreaterThan(Math.max(...cycle(100)));
    expect(Math.max(...cycle(300))).toBeLessThanOrEqual(1);
    expect(clear(0)).toBe(1);
  });
});

describe('냉장고', () => {
  const T = SETUPS.three.table;
  const go = (from: { x: number; y: number }, yaw: number, seconds: number) => { let p = from; for (let t = 0; t < seconds; t += 0.02) p = walk(p, yaw, 1, 0, 0.02, T, [FRIDGE]); return p; };
  it('앞까지 걸어갈 수 있고 뚫고 지나가지는 못한다', () => {
    const p = go({ x: FRIDGE.x, y: 1.5 }, Math.PI / 2, 5);
    expect(p.y).toBeLessThan(FRIDGE.y - FRIDGE.d / 2);
    expect(atFridge(p)).toBe(true);
    expect(atFridge({ x: 0, y: 2 })).toBe(false);
  });
  it('냉장고 자리에 서 있었어도 걸어 나올 수 있다', () => { expect(go({ x: FRIDGE.x, y: ROOM.width / 2 - 0.3 }, -Math.PI / 2, 1).y).toBeLessThan(2.5); });
});
