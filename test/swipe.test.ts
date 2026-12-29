import { describe, expect, it } from 'vitest';
import { SETUPS } from '../shared/setups.ts';
import { BENCH, FRIDGE, WALKWAY } from '../src/game/player.ts';
import { Route } from '../src/game/route.ts';
import { Stroke } from '../src/game/stroke.ts';
import { aimGain, cuePixels } from '../src/game/swipe.ts';

/** 큐 자리를 절반 당겼다가, 1초에 자리 높이의 rate배로 민다. */
function flick(height: number, rate: number, every: number): number | null {
  const s = new Stroke();
  s.begin('shoot', 0);
  let t = 0;
  for (let i = 0; i < 20; i++) s.move(cuePixels(height / 40, height), t += 16);
  for (let i = 0; i < 500; i++) { const v = s.move(-cuePixels(height * rate * every / 1000, height), t += every); if (v !== null) return v; }
  return null;
}

describe('손가락 조작', () => {
  it('화면 크기와 움직임을 알려 주는 간격이 달라도 같은 손놀림은 같은 세기다', () => {
    const base = flick(300, 5, 16)!;
    expect(base).toBeGreaterThan(2);
    for (const [height, every] of [[260, 8], [420, 16], [700, 4]]) expect(Math.abs(flick(height, 5, every)! / base - 1)).toBeLessThan(0.1);
    expect(flick(300, 1, 16)!).toBeLessThan(1);
  });
  it('천천히 밀면 세밀하게, 빠르게 밀면 크게 돈다', () => {
    expect(aimGain(1, 16) * 10).toBeLessThan(aimGain(30, 16));
    expect(aimGain(-30, 16)).toBe(aimGain(30, 16));
  });
});

describe('저절로 걸어가는 길', () => {
  it('냉장고까지 테이블과 의자를 지나지 않고 간다', () => {
    const { table } = SETUPS.three, x = table.length / 2 + WALKWAY, y = table.width / 2 + WALKWAY, front = { x: FRIDGE.x, y: FRIDGE.y - 0.9 };
    for (const from of [{ x: -2.1, y: -1.5 }, { x: 0, y: -y }, { x: -x, y: 0 }, { x: 0, y }]) {
      const path = new Route([from, { x, y }, front], table, 2.6);
      let at = from, steps = 0;
      while (!path.done && steps++ < 2000) {
        const next = path.step(1 / 60);
        expect(Math.hypot(next.x - at.x, next.y - at.y)).toBeLessThan(0.12);
        at = next;
        expect(Math.abs(at.x) > table.length / 2 + 0.2 || Math.abs(at.y) > table.width / 2 + 0.2).toBe(true);
        expect(Math.abs(at.x - BENCH.x) < BENCH.w / 2 && at.y > BENCH.y - BENCH.d / 2 - 0.2).toBe(false);
      }
      expect(at).toEqual(front);
    }
  });
});
