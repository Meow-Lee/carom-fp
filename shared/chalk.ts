import type { Condition } from './condition.ts';
import { CUE } from './physics/constants.ts';

/** 초크칠을 거르면 삑사리가 나는 정도는 모두 여기서 조정한다. */
export const CHALK = {
  /** 초크칠 한 번으로 마음 놓고 칠 수 있는 샷과, 확률이 가장 높아지는 샷 */
  safe: 2, worst: 8,
  /** 가장 높을 때의 확률과, 그중 가운데를 쳐도 남는 몫 */
  chance: 0.5, center: 0.16,
  /** 취했을 때 확률에 곱하는 값 */
  drunk: 0.5,
} as const;

/** 큐 끝의 초크가 옅어진 정도 0~1. 확률이 가장 높아질 때 다 바랜다. 말로는 알려 주지 않고 색으로만 보인다. */
export const faded = (c: Condition): number => Math.min(1, c.worn / (CHALK.worst - 1));

/** 이번 샷이 삑사리가 날 확률 0~1. 가운데에서 멀리 칠수록 위험하다. */
export function slipChance(c: Condition, side: number, top: number): number {
  const wear = Math.min(1, Math.max(0, (c.worn + 1 - CHALK.safe) / (CHALK.worst - CHALK.safe)));
  const far = Math.min(1, (side * side + top * top) / (CUE.maxOffset * CUE.maxOffset));
  return CHALK.chance * wear * (CHALK.center + (1 - CHALK.center) * far) * (c.drunk > 0 ? CHALK.drunk : 1);
}

/** luck은 이번 샷의 난수(0~1)다. 온라인에서는 서버가 미리 뽑아 양쪽이 같은 결과를 낸다. */
export const slips = (c: Condition, side: number, top: number, luck: number) => luck < slipChance(c, side, top);
