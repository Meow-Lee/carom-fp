export type P3 = [number, number, number];

export const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** 세로 화면은 좌우가 좁아 테이블이 잘리므로 위아래 시야를 넓힌다. 너무 넓히면 가운데가 작아져 겨냥하기 어렵다. */
export function widen(fov: number, aspect: number): number {
  if (aspect >= 1) return fov;
  return 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.6, aspect ** -0.75)) * 180 / Math.PI;
}
