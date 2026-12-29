import { describe, expect, it } from 'vitest';
import { afterDrink, afterShot, canDrink, FATIGUE, haze, HAZE_PERIOD, rested, sober, tremor } from '../shared/fatigue.ts';
import { atFridge, FRIDGE, ROOM, walk } from '../src/game/player.ts';
import { SETUPS } from '../shared/setups.ts';

describe('피로도', () => {
  it('세게 칠수록 더 지치고 100을 넘지 않는다', () => {
    expect(afterShot(rested(), 7).fatigue).toBe(10);
    expect(afterShot(rested(), 0.7).fatigue).toBeCloseTo(5.5);
    let c = rested();
    for (let i = 0; i < 40; i++) c = afterShot(c, 7);
    expect(c.fatigue).toBe(FATIGUE.max);
  });
  it('맥주가 더 회복되지만 흐림을 끄면 음료와 같다', () => {
    const c = { fatigue: 60, drunk: 0, wait: 0 };
    expect([afterDrink(c, 'soda', 1), afterDrink(c, 'beer', 1), afterDrink(c, 'beer', 0.5), afterDrink(c, 'beer', 0)].map(a => a.fatigue)).toEqual([45, 25, 35, 45]);
    expect(afterDrink(rested(), 'soda', 1).fatigue).toBe(0);
  });
  it('마신 뒤 두 번 쳐야 다시 마신다', () => {
    let c = afterDrink(rested(), 'soda', 1);
    expect(canDrink(c)).toBe(false);
    c = afterShot(c, 1); expect(canDrink(c)).toBe(false);
    c = afterShot(c, 1); expect(canDrink(c)).toBe(true);
  });
  it('연달아 마시면 취기가 한도까지 쌓이고 시간이 지나면 깬다', () => {
    let c = rested();
    for (let i = 0; i < 5; i++) c = afterDrink(c, 'beer', 1);
    expect(c.drunk).toBe(FATIGUE.drunkMax);
    expect(sober(c, 100).drunk).toBe(200);
    expect(sober(c, 9999).drunk).toBe(0);
  });
  it('피로가 적으면 떨지 않고, 많아도 정한 폭을 넘지 않는다', () => {
    let peak = 0;
    for (let t = 0; t < 120; t += 0.02) {
      expect(tremor(FATIGUE.steady, t)).toEqual({ aim: 0, side: 0, top: 0 });
      const full = tremor(100, t);
      peak = Math.max(peak, Math.abs(full.aim));
      expect(Math.abs(full.aim)).toBeLessThanOrEqual(FATIGUE.aim);
      expect(Math.max(Math.abs(full.side), Math.abs(full.top))).toBeLessThanOrEqual(FATIGUE.tip);
      expect(Math.abs(tremor(50, t).aim)).toBeLessThanOrEqual(Math.abs(full.aim));
    }
    expect(peak).toBeGreaterThan(FATIGUE.aim * 0.9);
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
