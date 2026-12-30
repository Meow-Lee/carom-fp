import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../shared/physics/simulate.ts';
import { featOf, praise } from '../src/game/feat.ts';

const ball = (t: number, b: number, a = 0): SimEvent => ({ type: 'ball', t, a, b, speed: 1 });
const cushion = (t: number, n = 0): SimEvent => ({ type: 'cushion', t, ball: n, side: 0, speed: 1 });

describe('쿠션을 세 번 이상 돈 득점', () => {
  it('두 번째 공에 닿는 때와 쿠션 수를 알려 준다', () => {
    expect(featOf('three', [ball(0.2, 1), cushion(0.5), cushion(0.8), cushion(1.1), ball(1.4, 1), ball(1.9, 2), cushion(2.2), ball(2.5, 1)], 0)).toEqual({ t: 1.9, cushions: 3 });
    expect(featOf('four', [cushion(0.1), cushion(0.2), cushion(0.3), cushion(0.4), ball(0.6, 2), ball(1, 3)], 0)).toEqual({ t: 1, cushions: 4 });
  });
  it('득점이 아니거나 쿠션이 모자라면 없다', () => {
    expect(featOf('three', [ball(0.2, 1), cushion(0.5), cushion(0.8), ball(1.9, 2)], 0)).toBeNull();
    expect(featOf('four', [ball(0.6, 2), ball(1, 3)], 0)).toBeNull();
    // 4구에서 나중에라도 상대 공을 맞히면 파울이다
    expect(featOf('four', [cushion(0.1), cushion(0.2), cushion(0.3), ball(0.6, 2), ball(1, 3), ball(2, 1)], 0)).toBeNull();
    expect(featOf('three', [], 0)).toBeNull();
  });
  it('쿠션이 많을수록 다른 말로 칭찬하고, 아무리 많아도 말이 있다', () => {
    expect(new Set([3, 4, 5, 6].map(praise)).size).toBe(4);
    expect(praise(11)).toBe(praise(6));
  });
});
