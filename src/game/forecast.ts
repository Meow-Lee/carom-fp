import type { Point } from '../../shared/physics/ball.ts';
import { CUE } from '../../shared/physics/constants.ts';
import type { Shot } from '../../shared/physics/cue.ts';
import { simulate } from '../../shared/physics/simulate.ts';
import { judge } from '../../shared/rules/judge.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { BallIndex, GameKind } from '../../shared/setups.ts';
import { Playback } from './playback.ts';

/** 지금 겨냥대로 치면 내 공이 어디로 갈지 묻는다. shot.speed는 기준으로 삼는 세기다. */
export interface Aim { kind: GameKind; balls: readonly Point[]; cue: BallIndex; shot: Shot }
/** 길을 따라 고르게 놓은 점과, 쿠션이나 공에 닿는 자리 */
export interface Trace { dots: Point[]; marks: Point[] }
/** 약하게 치든 세게 치든 지나는 길과, 거기서 갈라진 약한 길과 센 길 */
export interface Forecast { both: Trace; weak: Trace; strong: Trace }

/** 처음 놓인 공에서 이만큼(공 반지름의 배수) 안에는 점을 두지 않는다 */
const CLEAR = 1.6;
/** 점 사이의 간격(m)과 한 길에 가장 많은 수. 길이 길면 간격을 넓힌다 */
const GAP = 0.036;
export const MAX_DOTS = 360, MAX_MARKS = 40;
/** 두 길의 점이 이만큼(m) 벌어지면 갈라진 것으로 본다. 점의 지름보다 조금 작다 */
const SPLIT = 0.014;
/** 기준으로 삼는 세기(m/s): 이번 경기에서 아직 치지 않았을 때와, 이보다 약하게 쳤을 때 */
export const PACE = { first: 3, least: 1.5 };
/** 기준보다 이만큼 약하게 칠 때와 세게 칠 때를 보여 준다. 손으로 치면 세기가 이쯤은 달라진다 */
export const paces = (pace: number) => ({ weak: pace * 0.7, strong: Math.min(CUE.maxSpeed, pace * 1.3) });
/** 길의 색. 천이 파란색이라 파란 계열은 쓰지 않는다 */
export const PATH_COLOR = { both: '#ffffff', weak: '#5dff7e', strong: '#ffa02e' };

/** 실제 샷과 같은 계산으로 내 공의 길을 구한다. 두 목적구를 다 맞히는 곳이나 멈추는 곳까지다. */
function run({ kind, balls, cue, shot }: Aim): { path: Point[]; length: number; marks: Point[] } {
  const result = simulate(SETUPS[kind].table, balls, cue, { ...shot, slip: false }), { events } = result;
  const last = events.findIndex((e, i) => e.type === 'ball' && judge(kind, events.slice(0, i + 1), cue).hits === 2);
  const end = last < 0 ? result.duration : events[last].t, view = new Playback(result);
  const at = (t: number): Point => { view.time = t; const { x, y } = view.ball(cue); return { x, y }; };
  const mine = events.filter((e, i) => (last < 0 || i <= last) && (e.type === 'cushion' ? e.ball === cue : e.type === 'ball' && (e.a === cue || e.b === cue)));
  // 닿는 순간에 길이 꺾이므로 그 자리를 빠뜨리지 않는다
  const path = [...Array.from({ length: Math.ceil(end / 0.01) }, (_, i) => i * 0.01), ...mine.map(e => e.t), end].sort((a, b) => a - b).map(at);
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  return { path, length, marks: mine.slice(0, MAX_MARKS).map(e => at(e.t)) };
}

/** 길을 따라 gap마다 점을 놓는다. */
function spread(path: readonly Point[], gap: number): Point[] {
  const dots: Point[] = [];
  let left = gap;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left <= d; left += gap) dots.push({ x: a.x + (b.x - a.x) * left / d, y: a.y + (b.y - a.y) * left / d });
    left -= d;
  }
  return dots.slice(0, MAX_DOTS);
}

/** 두 길이 처음부터 몇 번째까지 겹치는지 */
function shared(a: readonly Point[], b: readonly Point[]): number {
  const n = a.findIndex((p, i) => !b[i] || Math.hypot(p.x - b[i].x, p.y - b[i].y) > SPLIT);
  return n < 0 ? a.length : n;
}

/**
 * 세기는 치기 전에 알 수 없으므로 기준보다 약하게 칠 때와 세게 칠 때의 길을 함께 구한다.
 * 삑사리와 난입은 치기 전에 알려 주지 않기로 했으므로 넣지 않는다.
 */
export function forecast(aim: Aim): Forecast {
  const { kind, balls, cue, shot } = aim, { weak, strong } = paces(shot.speed);
  const a = run({ ...aim, shot: { ...shot, speed: weak } }), b = run({ ...aim, shot: { ...shot, speed: strong } });
  // 간격이 같아야 같은 차례의 점끼리 견줄 수 있다
  const gap = Math.max(GAP, Math.max(a.length, b.length) / (MAX_DOTS - 1)), slow = spread(a.path, gap), fast = spread(b.path, gap);
  const dots = shared(slow, fast), marks = shared(a.marks, b.marks);
  // 돌아온 길이 처음 자리를 지날 때도 있다. 공은 아직 그 자리에 보이므로, 길이 내 공에 부딪히는 것처럼 보이지 않게 비운다
  const from = balls[cue], clear = CLEAR * SETUPS[kind].table.radius, open = (list: Point[]) => list.filter(p => Math.hypot(p.x - from.x, p.y - from.y) > clear);
  return {
    both: { dots: open(slow.slice(0, dots)), marks: a.marks.slice(0, marks) },
    weak: { dots: open(slow.slice(dots)), marks: a.marks.slice(marks) },
    strong: { dots: open(fast.slice(dots)), marks: b.marks.slice(marks) },
  };
}
