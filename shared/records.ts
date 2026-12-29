// 전적과 순위표에서 서버와 브라우저가 함께 쓰는 형식
import type { Ending } from './protocol.ts';
import type { GameKind } from './setups.ts';

/** 순위에 들어가는 경기의 조건. 실력만 겨루도록 규칙과 목표를 똑같이 맞춘다. */
export const RANKED = {
  /** 한두 점짜리 경기로 순위 점수를 모으지 못하게 한다(성공 횟수) */
  minTarget: 5,
  /** 같은 상대와 하루에 반영하는 경기 수 */
  perDay: 3,
  /** 순위표에 오르는 데 필요한 경기 수와 서로 다른 상대 수 */
  games: 10, rivals: 3,
  /** 순위표에 보여 주는 사람 수 */
  shown: 100,
};
export const RATING = { start: 1500, k: 32 };

/** Elo 방식으로 a의 새 점수 변화를 구한다. score는 a의 결과: 승 1, 무 0.5, 패 0. b는 같은 크기로 반대다. */
export function ratingChange(a: number, b: number, score: number): number {
  return Math.round(RATING.k * (score - 1 / (1 + 10 ** ((b - a) / 400))));
}

export interface Tally { wins: number; losses: number; draws: number }
export type Outcome = 'win' | 'loss' | 'draw';

export interface Side { score: number; target: number; innings: number; highRun: number }
export interface MatchRow {
  id: number;
  /** 끝난 때(ms) */
  at: number;
  rival: string;
  result: Outcome;
  ending: Ending;
  ranked: boolean;
  me: Side;
  other: Side;
  /** 순위 점수의 변화. 반영하지 않은 경기는 null */
  change: number | null;
}

/** 점수와 이닝은 모두 성공 횟수로 센다(4구 화면에서는 10을 곱한다). */
export interface Totals extends Tally { score: number; innings: number; highRun: number }
export interface Standing {
  rating: number;
  /** 순위에 반영된 경기 수와 서로 다른 상대 수 */
  games: number; rivals: number;
  /** 아직 순위표에 오르지 못했으면 null */
  rank: number | null;
}
/** 셋 이상이 한 경기. 1:1 전적, 순위와는 따로 센다 */
export interface PartyRow {
  id: number;
  at: number;
  team: boolean;
  /** 내 편의 등수 */
  rank: number;
  /** 친 순서대로. side는 편의 번호 */
  players: { nick: string; side: number; rank: number; score: number; target: number }[];
}
export interface Party { games: number; wins: number; recent: PartyRow[] }
export interface Profile { kind: GameKind; nick: string; totals: Totals; party: Party; standing: Standing; recent: MatchRow[]; rivals: (Tally & { nick: string })[] }
export interface Versus { kind: GameKind; nick: string; tally: Tally; matches: MatchRow[] }
export interface RankRow extends Totals { rank: number; nick: string; rating: number }
export interface Ranking { kind: GameKind; rows: RankRow[]; mine: Standing | null }

/** 경기가 끝난 뒤 두 사람의 순위 점수: [전, 후] */
export type RatingResult = [[number, number], [number, number]];
