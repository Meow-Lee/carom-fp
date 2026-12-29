import type { SimEvent } from '../physics/simulate.ts';
import type { GameKind } from '../setups.ts';
import type { Judgement } from './types.ts';

/** 큐볼이 두 목적구를 맞히는 과정을 따라가며, 두 번째 목적구 전까지의 쿠션을 센다. */
function follow(events: readonly SimEvent[], cue: number, targets: readonly number[]) {
  const hit = new Set<number>();
  let cushions = 0;
  for (const e of events) {
    if (hit.size === 2) break;
    if (e.type === 'cushion' && e.ball === cue) cushions++;
    if (e.type === 'ball' && (e.a === cue || e.b === cue)) {
      const other = e.a === cue ? e.b : e.a;
      if (targets.includes(other)) hit.add(other);
    }
  }
  return { cushions, hits: hit.size };
}

const touched = (events: readonly SimEvent[], cue: number, ball?: number) =>
  events.some(e => e.type === 'ball' && (e.a === cue || e.b === cue) && (ball === undefined || e.a === ball || e.b === ball));

/** cue는 친 공의 번호(0 흰 공, 1 노란 공)다. */
export function judge(kind: GameKind, events: readonly SimEvent[], cue: 0 | 1): Judgement {
  const opponent = 1 - cue;
  const { cushions, hits } = follow(events, cue, kind === 'three' ? [opponent, 2] : [2, 3]);
  const foul = kind === 'four' && touched(events, cue, opponent) ? 'opponent' : touched(events, cue) ? null : 'nothing';
  return { scored: hits === 2 && !foul && (kind === 'four' || cushions >= 3), foul, cushions, hits, miscue: events[0]?.type === 'miscue' };
}

/** 상대가 세러머니를 할 만한 실수(빡)인지: 파울, 아무 공도 못 맞힘, 미스큐 */
export const canTaunt = (j: Judgement) => !j.scored && (j.foul !== null || j.miscue);
