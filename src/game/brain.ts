import { minCueLift } from '../../shared/cue-lift.ts';
import type { Point } from '../../shared/physics/ball.ts';
import { simulate } from '../../shared/physics/simulate.ts';
import { judge } from '../../shared/rules/judge.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { BallIndex, GameKind } from '../../shared/setups.ts';

// AI의 머리. 게임과 같은 물리로 여러 샷을 미리 쳐 보고, 조금 빗나가도 맞을 샷을 고른다.
// 마지막에 손의 오차를 더하므로 고른 대로 정확히 치지는 못한다.

export const LEVELS = ['easy', 'normal', 'hard'] as const;
export type Level = typeof LEVELS[number];

/** tries: 떠올리는 샷의 수, hand: 겨냥(라디안) · 세기(비율) · 당점의 오차, keep: 다시 따져 보는 샷의 수, check: 하나를 다시 따져 보는 횟수 */
const SKILL: Record<Level, { tries: number; hand: { aim: number; speed: number; tip: number }; keep: number; check: number }> = {
  easy: { tries: 120, hand: { aim: 0.018, speed: 0.1, tip: 0.05 }, keep: 1, check: 0 },
  normal: { tries: 260, hand: { aim: 0.01, speed: 0.05, tip: 0.025 }, keep: 6, check: 6 },
  hard: { tries: 400, hand: { aim: 0.0045, speed: 0.03, tip: 0.015 }, keep: 10, check: 9 },
};

export interface Question { kind: GameKind; balls: Point[]; cue: BallIndex; /** 마무리 3쿠션을 쳐야 하는지 */ finishing: boolean; level: Level }
/** yaw는 치는 방향, lift는 큐를 세운 각도(라디안) */
export interface Plan { yaw: number; side: number; top: number; speed: number; lift: number }

const SPEED = { three: [1.6, 5], four: [0.7, 3.5] } as const;

export function choose({ kind, balls, cue, finishing, level }: Question, random: () => number = Math.random): Plan {
  const { table } = SETUPS[kind], { tries, hand, keep, check } = SKILL[level], ball = balls[cue];
  const targets = kind === 'three' ? [1 - cue, 2] : [2, 3], [slow, fast] = SPEED[finishing ? 'three' : kind];
  /** 평균 0, 표준편차 1에 가까운 난수 */
  const normal = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const fit = (yaw: number, side: number, top: number, speed: number): Plan => {
    const k = Math.min(1, 0.45 / Math.max(1e-9, Math.hypot(side, top)));
    return { yaw, side: side * k, top: top * k, speed, lift: minCueLift(table, balls, cue, { x: Math.cos(yaw), y: Math.sin(yaw) }, side * k, top * k) };
  };
  const shaky = (p: Plan) => fit(p.yaw + normal() * hand.aim, p.side + normal() * hand.tip, p.top + normal() * hand.tip, p.speed * Math.max(0.5, 1 + normal() * hand.speed));
  /** 득점이면 1. 아니면 얼마나 가까웠는지 */
  const worth = (p: Plan): number => {
    const j = judge(kind, simulate(table, balls, cue, { dirX: Math.cos(p.yaw), dirY: Math.sin(p.yaw), side: p.side, top: p.top, speed: p.speed, lift: Math.sin(p.lift) }, false).events, cue);
    if (j.scored && (!finishing || j.cushions >= 3)) return 1;
    return j.foul ? 0 : 0.1 * j.hits + (kind === 'three' || finishing ? 0.02 * Math.min(3, j.cushions) : 0);
  };

  const good: Plan[] = [];
  let best = fit(random() * 2 * Math.PI, 0, 0, slow), most = -1;
  for (let i = 0; i < tries && good.length < keep; i++) {
    // 목적구를 두께를 달리해 맞히거나, 가끔은 쿠션부터 친다
    const to = balls[targets[random() < 0.5 ? 0 : 1]], away = Math.hypot(to.x - ball.x, to.y - ball.y);
    const yaw = kind === 'three' && random() < 0.15 ? random() * 2 * Math.PI
      : Math.atan2(to.y - ball.y, to.x - ball.x) + Math.asin(Math.min(1, 2 * table.radius / away)) * (random() * 1.96 - 0.98);
    const p = fit(yaw, random() * 0.8 - 0.4, random() * 0.7 - 0.3, slow + random() * (fast - slow)), v = worth(p);
    if (v > most) { most = v; best = p; }
    if (v === 1) good.push(p);
  }
  if (good.length > 1) {
    let least = -Infinity;
    for (const p of good) {
      let sum = 0;
      for (let i = 0; i < check; i++) sum += worth(shaky(p)) === 1 ? 1 : 0;
      // 비슷하면 약하고 큐를 덜 세우는 샷이 쉽다
      sum -= 0.05 * p.speed + p.lift;
      if (sum > least) { least = sum; best = p; }
    }
  }
  return shaky(best);
}
