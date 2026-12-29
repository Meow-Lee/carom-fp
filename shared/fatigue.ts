import { CUE } from './physics/constants.ts';

export type Drink = 'soda' | 'beer';

/** 한 사람의 몸 상태 */
export interface Condition {
  /** 피로도 0~100 */
  fatigue: number;
  /** 취기가 가실 때까지 남은 시간(초) */
  drunk: number;
  /** 다시 마실 수 있을 때까지 쳐야 하는 샷 */
  wait: number;
}

/** 피로도와 음료의 세기는 모두 여기서 조정한다. */
export const FATIGUE = {
  max: 100,
  /** 샷마다 늘어나는 양: base + power × (속도 ÷ 최고 속도) */
  base: 5, power: 5,
  /** 이 값까지는 손이 떨리지 않는다 */
  steady: 30,
  /** 피로가 끝까지 찼을 때의 떨림: 조준(라디안)과 당점(반지름 비율) */
  aim: 0.35 * Math.PI / 180, tip: 0.04,
  /** 회복량. 맥주는 흐림 세기가 0이면 음료와 같다 */
  soda: 15, beer: 35,
  /** 맥주 한 병의 취기(초)와 한도 */
  drunk: 100, drunkMax: 300,
  /** 마신 뒤 쳐야 하는 샷 */
  wait: 2,
} as const;
/** 흐려졌다 또렷해지는 주기(초) */
export const HAZE_PERIOD = 9;

export const rested = (): Condition => ({ fatigue: 0, drunk: 0, wait: 0 });

export function afterShot(c: Condition, speed: number): Condition {
  const more = FATIGUE.base + FATIGUE.power * Math.min(1, speed / CUE.maxSpeed);
  return { ...c, fatigue: Math.min(FATIGUE.max, c.fatigue + more), wait: Math.max(0, c.wait - 1) };
}

export const canDrink = (c: Condition) => c.wait === 0;

/** blur는 이 사람이 고른 흐림 세기(0~1). 낮출수록 맥주의 회복량도 줄어든다. */
export function afterDrink(c: Condition, kind: Drink, blur: number): Condition {
  const gain = kind === 'soda' ? FATIGUE.soda : FATIGUE.soda + (FATIGUE.beer - FATIGUE.soda) * blur;
  return {
    fatigue: Math.max(0, c.fatigue - gain),
    drunk: kind === 'beer' ? Math.min(FATIGUE.drunkMax, c.drunk + FATIGUE.drunk) : c.drunk,
    wait: FATIGUE.wait,
  };
}

/** seconds만큼 시간이 지나 술이 깬다. */
export const sober = (c: Condition, seconds: number): Condition => c.drunk > 0 ? { ...c, drunk: Math.max(0, c.drunk - seconds) } : c;

/** 지금 순간의 손떨림. 박자가 다른 물결을 겹쳐, 지켜보면 흔들림이 가운데를 지나는 때를 노릴 수 있다. */
export function tremor(fatigue: number, seconds: number): { aim: number; side: number; top: number } {
  const k = Math.max(0, (fatigue - FATIGUE.steady) / (FATIGUE.max - FATIGUE.steady));
  if (k === 0) return { aim: 0, side: 0, top: 0 };
  const wave = (a: number, b: number, shift: number) => 0.65 * Math.sin(seconds * a + shift) + 0.35 * Math.sin(seconds * b + shift * 2);
  return { aim: k * FATIGUE.aim * wave(4.3, 10.7, 0), side: k * FATIGUE.tip * wave(3.7, 9.1, 1.3), top: k * FATIGUE.tip * wave(5.1, 11.9, 2.6) };
}

/** 지금 순간의 흐림 0~1. 많이 취할수록 진하고 길지만, 또렷한 때가 주기마다 꼭 온다. */
export function haze(drunk: number, seconds: number): number {
  if (drunk <= 0) return 0;
  const k = Math.min(1, drunk / FATIGUE.drunkMax), clear = 0.6 - 0.35 * k;
  const wave = 0.5 - 0.5 * Math.cos(seconds * 2 * Math.PI / HAZE_PERIOD), edge = 0.5 - 0.5 * Math.cos(Math.PI * clear);
  return Math.max(0, (wave - edge) / (1 - edge)) * (0.45 + 0.55 * k) * Math.min(1, drunk / 5);
}
