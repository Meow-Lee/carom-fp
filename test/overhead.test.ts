import { describe, expect, it, vi } from 'vitest';
import { SETUPS } from '../shared/setups.ts';
import { frameOf, pushAcross, spotAt, topPose, topYaw } from '../src/game/overhead.ts';
import { loadSettings } from '../src/game/settings.ts';
import { widen } from '../src/game/shapes.ts';

const { table } = SETUPS.three;
/** 천 위의 점이 화면의 어디에 보이는지. 카메라를 거꾸로 계산해 spotAt과 맞춰 본다 */
function seen(x: number, y: number, w: number, h: number, touch: boolean, yaw: number) {
  const eye = topPose(table, frameOf(w, h, touch), yaw), px = h / 2 / ((eye.z - 0.77) * Math.tan(widen(eye.fov, w / h) * Math.PI / 360)), dx = x - eye.x, dy = y - eye.y;
  return { x: w / 2 + (Math.sin(yaw) * dx - Math.cos(yaw) * dy) * px, y: h / 2 - (Math.cos(yaw) * dx + Math.sin(yaw) * dy) * px };
}

describe('위에서 내려다보기', () => {
  for (const [name, w, h, touch] of [['PC', 1600, 900, false], ['휴대폰 가로', 667, 375, true], ['휴대폰 세로', 375, 667, true], ['긴 휴대폰 세로', 390, 844, true]] as const) for (const yaw of [Math.PI / 2, -Math.PI / 2]) {
    it(`${name}: 테이블이 글자와 버튼 사이에 다 들어온다(${yaw > 0 ? '위' : '아래'}쪽에서)`, () => {
      const f = frameOf(w, h, touch);
      for (const sx of [-1, 1]) for (const sy of [-1, 1]) {
        const p = seen(sx * table.length / 2, sy * table.width / 2, w, h, touch, yaw);
        expect(p.x).toBeGreaterThan(f.left); expect(p.x).toBeLessThan(w - f.right);
        expect(p.y).toBeGreaterThan(f.top); expect(p.y).toBeLessThan(h - f.bottom);
      }
    });
    it(`${name}: 누른 자리가 테이블의 그 자리다(${yaw > 0 ? '위' : '아래'}쪽에서)`, () => {
      for (const [x, y] of [[0, 0], [1.1, -0.5], [-0.7, 0.6]]) {
        const p = seen(x, y, w, h, touch, yaw), back = spotAt(table, frameOf(w, h, touch), yaw, p.x, p.y);
        expect(back.x).toBeCloseTo(x, 6); expect(back.y).toBeCloseTo(y, 6);
      }
    });
  }
  it('보던 쪽이 화면의 위가 된다', () => {
    expect(topYaw(0.6)).toBe(Math.PI / 2);
    expect(topYaw(-2)).toBe(-Math.PI / 2);
  });
  it('겨냥선의 끝이 미는 쪽으로 간다', () => {
    const north = Math.PI / 2;
    expect(pushAcross(10, 0, north, north)).toBeCloseTo(10); // 위를 겨냥할 때 오른쪽으로 밀면 오른쪽으로 돈다
    expect(pushAcross(10, 0, -north, north)).toBeCloseTo(-10); // 아래를 겨냥할 때는 반대로 돌아야 끝이 오른쪽으로 간다
    expect(pushAcross(0, 10, 0, north)).toBeCloseTo(10); // 오른쪽을 겨냥할 때 아래로 밀기
    expect(pushAcross(0, 10, north, north)).toBeCloseTo(0); // 겨냥한 방향으로 밀면 돌지 않는다
  });
});

describe('혼자 치기 설정', () => {
  it('예전에 혼자 연습을 골랐던 사람은 혼자 치기로 이어진다', () => {
    const load = (s: object) => { vi.stubGlobal('localStorage', { getItem: () => JSON.stringify(s) }); const { mode, solo } = loadSettings(); vi.unstubAllGlobals(); return { mode, solo }; };
    expect(load({ mode: 'practice' })).toEqual({ mode: 'ai', solo: true });
    expect(load({ solo: true })).toEqual({ mode: 'ai', solo: true });
    expect(load({})).toEqual({ mode: 'ai', solo: false });
  });
});
