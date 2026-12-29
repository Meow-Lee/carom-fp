import type { BallIndex, GameKind } from '../setups.ts';
import type { Judgement } from './types.ts';

/** 4구는 한 번 성공을 10점으로 부른다. 안에서는 종목과 상관없이 성공 한 번을 1로 센다. */
export const POINT_LABEL: Record<GameKind, number> = { three: 1, four: 10 };
export const MAX_PLAYERS = 4;

export interface MatchRules {
  /** 4구: 목표 점수를 채운 뒤 3쿠션으로 끝내야 이긴다 */
  finish: boolean;
  /** 4구: 아무 공도 맞히지 못하면 감점한다 */
  missPenalty: boolean;
}

/** side는 편의 번호, gone은 도중에 빠졌는지 */
export interface MatchPlayer { name: string; side: number; target: number; score: number; innings: number; fouls: number; run: number; highRun: number; gone: boolean }
/** 한 편. 개인전에서는 한 사람이 한 편이다. up은 이 편에서 마지막으로 차례를 받은 사람 */
export interface MatchSide { score: number; target: number; up: number }

export interface Match {
  kind: GameKind;
  rules: MatchRules;
  players: MatchPlayer[];
  sides: MatchSide[];
  /** 지금 칠 사람 */
  turn: number;
  /** 지금 칠 공. 두 편이면 편마다 정해져 있고, 셋 이상이면 차례마다 번갈아 쓴다 */
  ball: BallIndex;
  /** 선공이 먼저 끝내서 후공이 마지막 이닝(후구)을 치는 중인지 */
  last: boolean;
  /** 이긴 편 */
  winner: number | 'draw' | null;
}

/** continue: 이어 친다. switch: 차례가 바뀐다. last: 후구를 처음 배치에서 친다. over: 끝 */
export type Change = 'continue' | 'switch' | 'last' | 'over';

/** team이면 번갈아 두 팀으로 나누고, 팀의 목표는 두 사람의 목표를 더한 값이다. */
export function newMatch(kind: GameKind, rules: MatchRules, players: readonly { name: string; target: number }[], team = false): Match {
  const list = players.map((p, i): MatchPlayer => ({ name: p.name, side: team ? i % 2 : i, target: p.target, score: 0, innings: 0, fouls: 0, run: 0, highRun: 0, gone: false }));
  const sides = Array.from({ length: team ? 2 : list.length }, (_, s): MatchSide => ({ score: 0, target: list.reduce((n, p) => p.side === s ? n + p.target : n, 0), up: s === 0 ? 0 : -1 }));
  return { kind, rules, players: list, sides, turn: 0, ball: 0, last: false, winner: null };
}

/** 두 팀으로 나눈 경기인지 */
export const isTeam = (m: Match) => m.players.length > m.sides.length;
/** 두 편의 경기에만 후구가 있다. 셋 이상이면 먼저 끝낸 사람이 바로 이긴다 */
const isDuel = (m: Match) => m.sides.length === 2;

/** 점수는 다 채웠고 마무리 3쿠션만 남았는지 */
export function needsFinish(m: Match, side: number = m.players[m.turn].side): boolean {
  return m.kind === 'four' && m.rules.finish && m.sides[side].score >= m.sides[side].target;
}

/** 이 편에서 다음에 칠 사람. 모두 빠졌으면 null */
function nextOf(m: Match, side: number): number | null {
  const left = m.players.flatMap((p, i) => p.side === side && !p.gone ? [i] : []);
  return left.find(i => i > m.sides[side].up) ?? left[0] ?? null;
}

const give = (m: Match, turn: number, ball: BallIndex): Match => ({ ...m, turn, ball, sides: m.sides.with(m.players[turn].side, { ...m.sides[m.players[turn].side], up: turn }) });

/** 다음 편으로 차례를 넘긴다. */
function pass(m: Match): Match {
  const from = m.players[m.turn].side;
  for (let k = 1; k <= m.sides.length; k++) {
    const side = (from + k) % m.sides.length, turn = nextOf(m, side);
    if (turn !== null) return give(m, turn, isDuel(m) ? side as BallIndex : m.ball === 0 ? 1 : 0);
  }
  return m;
}

export function applyShot(m: Match, j: Judgement): { match: Match; change: Change } {
  if (m.winner !== null) return { match: m, change: 'over' };
  const p = { ...m.players[m.turn] }, side = { ...m.sides[p.side] };
  let success: boolean, done: boolean;
  if (needsFinish(m)) {
    success = done = j.scored && j.cushions >= 3;
  } else {
    success = j.scored;
    if (success) { side.score++; p.score++; p.run++; p.highRun = Math.max(p.highRun, p.run); }
    done = side.score >= side.target && !(m.kind === 'four' && m.rules.finish);
  }
  if (j.foul === 'opponent' || (j.foul === 'nothing' && m.kind === 'four' && m.rules.missPenalty)) {
    p.fouls++;
    p.score = Math.max(0, p.score - 1);
    side.score = Math.max(0, side.score - 1);
  }
  const ends = done || !success;
  if (ends) { p.innings++; p.run = 0; }

  const next = { ...m, players: m.players.with(m.turn, p), sides: m.sides.with(p.side, side) };
  if (!ends) return { match: next, change: 'continue' };
  if (m.last) return { match: { ...next, winner: done ? 'draw' : 0 }, change: 'over' };
  if (done && (!isDuel(m) || p.side === 1)) return { match: { ...next, winner: p.side }, change: 'over' };
  if (done) return { match: { ...pass(next), last: true }, change: 'last' };
  return { match: pass(next), change: 'switch' };
}

/** 한 사람이 도중에 빠진다. 한 편만 남으면 그 편이 이긴다. 치던 중이었으면 같은 팀, 없으면 다음 편이 이어받는다. */
export function withdraw(m: Match, i: number): { match: Match; change: Change } {
  if (m.winner !== null) return { match: m, change: 'over' };
  if (m.players[i].gone) return { match: m, change: 'continue' };
  const next = { ...m, players: m.players.with(i, { ...m.players[i], gone: true, run: 0 }) };
  const left = new Set(next.players.filter(p => !p.gone).map(p => p.side));
  if (left.size === 1) return { match: { ...next, winner: [...left][0] }, change: 'over' };
  if (m.turn !== i) return { match: next, change: 'continue' };
  const mate = nextOf(next, m.players[i].side);
  return { match: mate === null ? pass(next) : give(next, mate, m.ball), change: 'switch' };
}

/** 끝난 경기의 편마다의 등수. 1등이 아니면 목표를 얼마나 채웠는지로 정하고, 모두 빠진 편이 맨 뒤다. */
export function ranks(m: Match): number[] {
  const worth = m.sides.map((s, i) => m.winner === i || m.winner === 'draw' ? 2 : m.players.every(p => p.side !== i || p.gone) ? -1 : s.score / s.target);
  return worth.map(w => 1 + worth.filter(o => o > w).length);
}

/** 편의 이름. 팀이면 두 사람을 함께 부른다. */
export const sideName = (m: Match, side: number) => m.players.filter(p => p.side === side).map(p => p.name).join(' · ');

/** 이닝당 평균 득점 */
export const average = (p: { score: number; innings: number }) => p.innings ? p.score / p.innings : 0;
