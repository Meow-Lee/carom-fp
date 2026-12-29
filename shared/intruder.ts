import type { Point } from './physics/ball.ts';
import type { Table } from './physics/constants.ts';
import type { Shot } from './physics/cue.ts';
import type { Gust } from './physics/gust.ts';
import { GUST } from './physics/gust.ts';
import { FRAME_STRIDE, FRAME_TIME } from './physics/simulate.ts';
import type { SimResult } from './physics/simulate.ts';

export const INTRUDERS = ['off', 'rare', 'often'] as const;
export type IntruderMode = typeof INTRUDERS[number];
/** 샷 하나에 난입할 확률 */
export const CHANCE: Record<IntruderMode, number> = { off: 0, rare: 0.05, often: 0.15 };
/** 난입한 뒤 다시 나오지 않는 샷의 수 */
export const QUIET_SHOTS = 3;
/** 친 뒤 뛰어나올 시간(초)과, 분 뒤 공이 더 굴러야 하는 시간 */
const RUN_UP = 2, ROLL_ON = 0.7;
/** 입에서 이보다 먼 공은 불지 않는다(m) */
const REACH = 0.75;

/** 구경꾼이 설 수 있는 네 변: 바깥쪽 방향 */
const SIDES = [{ x: 1, y: 0 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 0, y: -1 }];

/**
 * 이번 샷에 난입할지, 한다면 언제 어디서 불지 정한다. result는 바람 없이 계산한 기록(record)이다.
 * 누구의 샷이고 잘 가는 공인지는 보지 않는다. quiet는 마지막 난입 뒤에 친 샷의 수다.
 */
export function planGust(mode: IntruderMode, quiet: number, table: Table, result: SimResult, cueBall: number, shot: Shot, random: () => number): Gust | null {
  if (quiet < QUIET_SHOTS || random() >= CHANCE[mode]) return null;
  const last = result.duration - GUST.time - ROLL_ON;
  if (last < RUN_UP) return null;
  const count = result.final.length, frames = result.frames.length / (count * FRAME_STRIDE);
  const at = (ball: number, time: number): Point => {
    const i = (Math.min(frames - 1, Math.round(time / FRAME_TIME)) * count + ball) * FRAME_STRIDE;
    return { x: result.frames[i], y: result.frames[i + 1] };
  };
  const behind = shooterSide(table, at(cueBall, 0), shot);

  // 몇 번 골라 보고 공에 가장 가까이 갈 수 있는 때와 자리를 쓴다
  let best: Gust | null = null, nearest = REACH;
  for (let n = 0; n < 8; n++) {
    const t = RUN_UP + random() * (last - RUN_UP), half = GUST.time / 2;
    for (let ball = 0; ball < count; ball++) {
      const from = at(ball, t), to = at(ball, t + GUST.time), middle = at(ball, t + half);
      if (Math.hypot(to.x - from.x, to.y - from.y) < 0.05) continue; // 거의 멈춘 공
      SIDES.forEach((s, side) => {
        if (side === behind) return;
        // 공보다 조금 옆에 서서 비스듬히 분다
        const aside = (random() - 0.5) * 0.3;
        const x = s.x ? s.x * table.length / 2 : clamp(middle.x + aside, table.length / 2 - 0.1), y = s.y ? s.y * table.width / 2 : clamp(middle.y + aside, table.width / 2 - 0.1);
        const dx = middle.x - x, dy = middle.y - y, distance = Math.hypot(dx, dy);
        if (distance < 0.12 || distance >= nearest) return;
        nearest = distance;
        best = { t, x, y, dirX: dx / distance, dirY: dy / distance };
      });
    }
  }
  return best;
}

const clamp = (v: number, limit: number) => Math.max(-limit, Math.min(limit, v));

/** 치는 사람이 서 있는 변 */
function shooterSide(table: Table, ball: Point, shot: Shot): number {
  const tx = (table.length / 2 + Math.sign(shot.dirX) * ball.x) / Math.max(1e-9, Math.abs(shot.dirX));
  const ty = (table.width / 2 + Math.sign(shot.dirY) * ball.y) / Math.max(1e-9, Math.abs(shot.dirY));
  return tx < ty ? (shot.dirX > 0 ? 2 : 0) : (shot.dirY > 0 ? 3 : 1);
}
