import type { GameKind } from '../setups.ts';
import type { Judgement } from './types.ts';

/** 4구는 한 번 성공을 10점으로 부른다. 안에서는 종목과 상관없이 성공 한 번을 1로 센다. */
export const POINT_LABEL: Record<GameKind, number> = { three: 1, four: 10 };

export interface MatchRules {
  /** 4구: 목표 점수를 채운 뒤 3쿠션으로 끝내야 이긴다 */
  finish: boolean;
  /** 4구: 아무 공도 맞히지 못하면 감점한다 */
  missPenalty: boolean;
}

export interface MatchPlayer { name: string; target: number; score: number; innings: number; fouls: number; run: number; highRun: number }

export interface Match {
  kind: GameKind;
  rules: MatchRules;
  players: [MatchPlayer, MatchPlayer];
  /** 0은 선공(흰 공), 1은 후공(노란 공) */
  turn: 0 | 1;
  /** 선공이 먼저 끝내서 후공이 마지막 이닝(후구)을 치는 중인지 */
  last: boolean;
  winner: 0 | 1 | 'draw' | null;
}

/** continue: 이어 친다. switch: 차례가 바뀐다. last: 후구를 처음 배치에서 친다. over: 끝 */
export type Change = 'continue' | 'switch' | 'last' | 'over';

export function newMatch(kind: GameKind, rules: MatchRules, players: readonly { name: string; target: number }[]): Match {
  const [a, b] = players.map(p => ({ name: p.name, target: p.target, score: 0, innings: 0, fouls: 0, run: 0, highRun: 0 }));
  return { kind, rules, players: [a, b], turn: 0, last: false, winner: null };
}

/** 점수는 다 채웠고 마무리 3쿠션만 남았는지 */
export function needsFinish(m: Match, player: 0 | 1 = m.turn): boolean {
  return m.kind === 'four' && m.rules.finish && m.players[player].score >= m.players[player].target;
}

export function applyShot(m: Match, j: Judgement): { match: Match; change: Change } {
  if (m.winner !== null) return { match: m, change: 'over' };
  const p = { ...m.players[m.turn] };
  let success: boolean, done: boolean;
  if (needsFinish(m)) {
    success = done = j.scored && j.cushions >= 3;
  } else {
    success = j.scored;
    if (success) { p.score++; p.run++; p.highRun = Math.max(p.highRun, p.run); }
    done = p.score >= p.target && !(m.kind === 'four' && m.rules.finish);
  }
  if (j.foul === 'opponent' || (j.foul === 'nothing' && m.kind === 'four' && m.rules.missPenalty)) {
    p.fouls++;
    p.score = Math.max(0, p.score - 1);
  }
  const ends = done || !success;
  if (ends) { p.innings++; p.run = 0; }

  const players: Match['players'] = m.turn === 0 ? [p, m.players[1]] : [m.players[0], p];
  const next = { ...m, players };
  if (!ends) return { match: next, change: 'continue' };
  if (m.last) return { match: { ...next, winner: done ? 'draw' : 0 }, change: 'over' };
  if (done && m.turn === 1) return { match: { ...next, winner: 1 }, change: 'over' };
  if (done) return { match: { ...next, turn: 1, last: true }, change: 'last' };
  return { match: { ...next, turn: m.turn === 0 ? 1 : 0 }, change: 'switch' };
}

/** 이닝당 평균 득점 */
export const average = (p: MatchPlayer) => p.innings ? p.score / p.innings : 0;
