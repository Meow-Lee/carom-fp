import type { SimEvent } from '../../shared/physics/simulate.ts';
import { judge } from '../../shared/rules/judge.ts';
import type { BallIndex, GameKind } from '../../shared/setups.ts';

/** 쿠션을 세 번 이상 돌아 득점한 샷. t는 두 번째 목적구에 닿는 때(친 뒤, 초) */
export interface Feat { t: number; cushions: number }

/** 쿠션을 세 번 넘게 거쳐 득점하는 샷이면 언제 성공하는지 알려 준다. 치는 순간 결과가 정해져 있어 공이 닿는 때에 맞춰 축하할 수 있다. */
export function featOf(kind: GameKind, events: readonly SimEvent[], cue: BallIndex): Feat | null {
  const { scored, cushions } = judge(kind, events, cue);
  if (!scored || cushions < 3) return null;
  const last = events.findIndex((e, i) => e.type === 'ball' && judge(kind, events.slice(0, i + 1), cue).hits === 2);
  return { t: events[last].t, cushions };
}

/**
 * 구경꾼이 숨을 죽이기 시작하는 때(친 뒤, 초). 쿠션을 두 번 이상 돌았고 공 하나만 더 맞히면 되는 순간이다.
 * 그때까지 일어난 일만 보므로, 들어갈지 빗나갈지는 구경꾼의 모습으로 미리 알 수 없다.
 */
export function suspenseOf(kind: GameKind, events: readonly SimEvent[], cue: BallIndex): number | null {
  for (let i = 0; i < events.length; i++) {
    const { hits, cushions, foul } = judge(kind, events.slice(0, i + 1), cue);
    // 아직 아무것도 맞히지 못한 동안은 파울로 나오지만, 끝난 것이 아니다
    if (hits === 0) continue;
    if (foul || hits >= 2) return null;
    if (hits === 1 && cushions >= 2) return events[i].t;
  }
  return null;
}

const PRAISE = ['나이스 샷', '멋진 샷!', '환상적인 샷!', '믿을 수 없는 샷!'] as const;
export const praise = (cushions: number) => PRAISE[Math.min(PRAISE.length, cushions - 2) - 1];
/** 화면에 띄워 두는 시간(초). style.css의 .feat 애니메이션과 같다 */
export const FEAT_TIME = 2.6;
