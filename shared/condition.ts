/** 한 사람의 상태 */
export interface Condition {
  /** 취기가 가실 때까지 남은 시간(초) */
  drunk: number;
  /** 다시 마실 수 있을 때까지 쳐야 하는 샷 */
  wait: number;
  /** 마지막 초크칠 뒤에 친 샷 */
  worn: number;
}

/** 맥주의 세기는 모두 여기서 조정한다. */
export const BEER = {
  /** 한 병의 취기(초)와 한도 */
  drunk: 100, max: 300,
  /** 마신 뒤 쳐야 하는 샷 */
  wait: 2,
} as const;
/** 흐려졌다 또렷해지는 주기(초) */
export const HAZE_PERIOD = 9;

export const rested = (): Condition => ({ drunk: 0, wait: 0, worn: 0 });
export const afterShot = (c: Condition): Condition => ({ ...c, wait: Math.max(0, c.wait - 1), worn: c.worn + 1 });
export const afterChalk = (c: Condition): Condition => ({ ...c, worn: 0 });
export const afterBeer = (c: Condition): Condition => ({ ...c, drunk: Math.min(BEER.max, c.drunk + BEER.drunk), wait: BEER.wait });
export const canDrink = (c: Condition) => c.wait === 0;

/** seconds만큼 시간이 지나 술이 깬다. */
export const sober = (c: Condition, seconds: number): Condition => c.drunk > 0 ? { ...c, drunk: Math.max(0, c.drunk - seconds) } : c;

/** 지금 순간의 흐림 0~1. 많이 취할수록 진하고 길지만, 또렷한 때가 주기마다 꼭 온다. */
export function haze(drunk: number, seconds: number): number {
  if (drunk <= 0) return 0;
  const k = Math.min(1, drunk / BEER.max), clear = 0.6 - 0.35 * k;
  const wave = 0.5 - 0.5 * Math.cos(seconds * 2 * Math.PI / HAZE_PERIOD), edge = 0.5 - 0.5 * Math.cos(Math.PI * clear);
  return Math.max(0, (wave - edge) / (1 - edge)) * (0.45 + 0.55 * k) * Math.min(1, drunk / 5);
}
