import { needsFinish, POINT_LABEL } from '../../shared/rules/match.ts';
import type { Match } from '../../shared/rules/match.ts';
import type { Judgement } from '../../shared/rules/types.ts';
import type { GameKind } from '../../shared/setups.ts';

export interface Call { text: string; tone: 'good' | 'bad' | 'plain' }

/** 샷 결과를 한 줄로 알려 준다. before는 치기 전의 경기 상태(연습이면 null)다. */
export function callShot(kind: GameKind, j: Judgement, before: Match | null, after: Match | null): Call {
  if (j.miscue && !j.scored) return { ...callPlain(kind, j, before, after), text: `삑사리! ${callPlain(kind, j, before, after).text}`, tone: 'bad' };
  return callPlain(kind, j, before, after);
}

function callPlain(kind: GameKind, j: Judgement, before: Match | null, after: Match | null): Call {
  const fouled = before && after && after.players[before.turn].fouls > before.players[before.turn].fouls;
  if (j.foul === 'opponent') return { text: `파울: 상대 공을 맞혔습니다${fouled ? ` (-${POINT_LABEL[kind]})` : ''}`, tone: 'bad' };
  if (j.foul === 'nothing') return { text: `아무 공도 맞히지 못했습니다${fouled ? ` (-${POINT_LABEL[kind]})` : ''}`, tone: 'bad' };
  if (before && needsFinish(before)) {
    return j.scored && j.cushions >= 3 ? { text: '마무리 3쿠션 성공', tone: 'good' }
      : { text: j.scored ? `마무리 실패: 쿠션 ${j.cushions}번` : '마무리 실패', tone: 'plain' };
  }
  if (j.scored) return { text: `득점 +${POINT_LABEL[kind]}${kind === 'three' ? ` (쿠션 ${j.cushions}번)` : ''}`, tone: 'good' };
  if (kind === 'three' && j.hits === 2) return { text: `쿠션 ${j.cushions}번: 3번이 되어야 득점입니다`, tone: 'plain' };
  return { text: '공을 하나만 맞혔습니다', tone: 'plain' };
}
