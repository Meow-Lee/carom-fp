import type { Point } from './physics/ball.ts';
import { FOUR_BALL_TABLE, THREE_CUSHION_TABLE } from './physics/constants.ts';
import type { Table } from './physics/constants.ts';

export type GameKind = 'three' | 'four';
/** 칠 수 있는 공: 0 흰 공, 1 노란 공 */
export type BallIndex = 0 | 1;
export type BallColor = 'white' | 'yellow' | 'red';

export interface Setup { name: string; table: Table; colors: BallColor[]; balls: Point[] }

/** 종목별 테이블과 처음 공 배치. 0번이 흰 공이다. */
export const SETUPS: Record<GameKind, Setup> = {
  three: {
    name: '3쿠션 (대대)', table: THREE_CUSHION_TABLE, colors: ['white', 'yellow', 'red'],
    balls: [{ x: -0.711, y: -0.18 }, { x: -0.711, y: 0 }, { x: 0.711, y: 0 }],
  },
  four: {
    name: '4구 (중대)', table: FOUR_BALL_TABLE, colors: ['white', 'yellow', 'red', 'red'],
    balls: [{ x: -0.635, y: -0.15 }, { x: 0.95, y: 0 }, { x: 0.635, y: 0 }, { x: -0.635, y: 0 }],
  },
};

/** 처음 배치. 후공이 처음 배치에서 칠 때는 흰 공과 노란 공의 자리를 바꾼다. */
export function openingBalls(kind: GameKind, starter: 0 | 1): Point[] {
  const [white, yellow, ...reds] = SETUPS[kind].balls;
  return starter === 0 ? [white, yellow, ...reds] : [yellow, white, ...reds];
}

/** 한국식 4구의 초구는 보통 건너편 빨간 공부터 맞힌다. 초구이면 처음 겨냥할 그 공의 번호, 아니면 null */
export function openingTarget(kind: GameKind, balls: readonly Point[], cue: BallIndex): number | null {
  if (kind !== 'four') return null;
  return openingBalls(kind, cue).every((p, i) => p.x === balls[i].x && p.y === balls[i].y) ? 2 : null;
}
