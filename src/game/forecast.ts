import type { Point } from '../../shared/physics/ball.ts';
import type { Shot } from '../../shared/physics/cue.ts';
import { simulate } from '../../shared/physics/simulate.ts';
import { judge } from '../../shared/rules/judge.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { BallIndex, GameKind } from '../../shared/setups.ts';
import { Playback } from './playback.ts';

/** 지금 겨냥대로 speed의 세기로 치면 내 공이 어디로 갈지 묻는다. */
export interface Aim { kind: GameKind; balls: readonly Point[]; cue: BallIndex; shot: Shot }
/** 길을 따라 고르게 놓은 점과, 쿠션이나 공에 닿는 자리 */
export interface Forecast { dots: Point[]; marks: Point[] }

/** 처음 놓인 공에서 이만큼(공 반지름의 배수) 안에는 점을 두지 않는다 */
const CLEAR = 1.6;
/** 점 사이의 간격(m)과 가장 많은 수. 길이 길면 간격을 넓힌다 */
const GAP = 0.036;
export const MAX_DOTS = 360, MAX_MARKS = 40;
/** 예상에 쓰는 세기(m/s): 이번 경기에서 아직 치지 않았을 때와, 이보다 약하게 쳤을 때 */
export const PACE = { first: 3, least: 1.5 };

/**
 * 실제 샷과 같은 계산으로 내 공의 길을 구한다. 두 목적구를 다 맞히는 곳이나 멈추는 곳까지다.
 * 삑사리와 난입은 치기 전에 알려 주지 않기로 했으므로 넣지 않는다.
 */
export function forecast({ kind, balls, cue, shot }: Aim): Forecast {
  const result = simulate(SETUPS[kind].table, balls, cue, { ...shot, slip: false }), { events } = result;
  const last = events.findIndex((e, i) => e.type === 'ball' && judge(kind, events.slice(0, i + 1), cue).hits === 2);
  const end = last < 0 ? result.duration : events[last].t, view = new Playback(result);
  const at = (t: number): Point => { view.time = t; const { x, y } = view.ball(cue); return { x, y }; };
  const mine = events.filter((e, i) => (last < 0 || i <= last) && (e.type === 'cushion' ? e.ball === cue : e.type === 'ball' && (e.a === cue || e.b === cue)));
  // 닿는 순간에 길이 꺾이므로 그 자리를 빠뜨리지 않는다
  const times = [...Array.from({ length: Math.ceil(end / 0.01) }, (_, i) => i * 0.01), ...mine.map(e => e.t), end].sort((a, b) => a - b), path = times.map(at);
  let length = 0;
  for (let i = 1; i < path.length; i++) length += Math.hypot(path[i].x - path[i - 1].x, path[i].y - path[i - 1].y);
  const gap = Math.max(GAP, length / (MAX_DOTS - 1)), dots: Point[] = [];
  let left = gap;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = Math.hypot(b.x - a.x, b.y - a.y);
    for (; left <= d; left += gap) dots.push({ x: a.x + (b.x - a.x) * left / d, y: a.y + (b.y - a.y) * left / d });
    left -= d;
  }
  // 돌아온 길이 처음 자리를 지날 때도 있다. 공은 아직 그 자리에 보이므로, 길이 내 공에 부딪히는 것처럼 보이지 않게 비운다
  const from = balls[cue], clear = CLEAR * SETUPS[kind].table.radius;
  return { dots: dots.slice(0, MAX_DOTS).filter(p => Math.hypot(p.x - from.x, p.y - from.y) > clear), marks: mine.slice(0, MAX_MARKS).map(e => at(e.t)) };
}
