import type { Hand, Posture } from './people.ts';
import { ANKLE } from './postures.ts';
import type { Frame } from './postures.ts';
import { ease } from './shapes.ts';

/** 구경꾼이 한 번에 하는 동작. 어느 것이든 팔을 든 채 멈춰 있지 않게 끝까지 조금씩 움직인다(test/antics.test.ts가 확인한다). */
export interface Antic {
  time: readonly [least: number, most: number];
  /** 앉아서만, 서서만 하는 동작 */
  only?: 'sit' | 'stand';
  /** 바라보는 곳. 비우면 공을 본다 */
  look?: 'mate' | 'around' | 'down' | 'up';
  /** 손에 맥주병을 든다 */
  bottle?: boolean;
  /** 발이 바닥에서 뜬 높이(키에 대한 비율) */
  hop?: (t: number) => number;
  /** t는 시작한 뒤 지난 시간(초), span은 전체 길이 */
  pose: (f: Frame, me: Stature, t: number, span: number) => Posture;
}
/** 몸의 높이(키에 대한 비율). seat는 앉는 면이고 서 있으면 null */
export interface Stature { chest: number; seat: number | null }

type Spot = readonly [right: number, up: number, front: number];
const { sin, cos, abs, PI } = Math;
/** 0에서 1로 갔다가 돌아오는 물결 */
const wave = (t: number, perSecond: number) => 0.5 - 0.5 * cos(t * perSecond * 2 * PI);
/** 한 손. s가 1이면 오른손, -1이면 왼손이고, 방향은 오른손 기준으로 적는다 */
const hand = (f: Frame, s: number, at: Spot, dir: Spot, more: { palm?: Spot; elbow?: Spot; fist?: boolean } = {}): Hand => {
  const turn = ([r, u, a]: Spot) => f.dir(r * s, u, a);
  return { at: f.at(at[0] * s, at[1], at[2]), dir: turn(dir), palm: more.palm && turn(more.palm), elbow: more.elbow && turn(more.elbow), fist: more.fist };
};
const pair = (make: (s: number) => Hand): Pick<Posture, 'hands'> => ({ hands: [make(-1), make(1)] });
/** 서 있으면 골반을 옆으로 밀고 앞뒤로 숙인다. 앉아 있으면 숙이기만 한다. */
const body = (f: Frame, me: Stature, side: number, lean: number, drop = 0): Pick<Posture, 'hip' | 'spine' | 'feet'> => me.seat === null
  ? { hip: f.at(side, 0.473 - drop, -lean * 0.12), spine: f.dir(-side * 1.2, 1, lean), feet: [f.at(-0.075, ANKLE, 0), f.at(0.075, ANKLE, 0.01)] }
  : { spine: f.dir(side, 1, lean + 0.1) };

/** 공이 구를 때도 하는, 경기를 지켜보는 동작 */
export const WATCHING = {
  /** 팔짱 끼기 */
  crossed: {
    time: [4, 8],
    pose: (f, me, t) => {
      const breath = 0.006 * sin(t * 1.7), rock = 0.016 * sin(t * 0.8);
      return { ...body(f, me, rock, 0.02 + 0.03 * sin(t * 0.5)), ...pair(s => hand(f, s, [-0.055, me.chest + 0.015 * s + breath, 0.125 + 0.022 * s], [-1, 0.2, 0.05], { palm: [0, -0.2, -1], elbow: [0.9, -0.6, 0.25] })) };
    },
  },
  /** 한 손으로 턱을 괴고 고개를 끄덕이기 */
  chin: {
    time: [4, 7],
    pose: (f, me, t) => {
      const rub = 0.007 * sin(t * 3.1), sway = 0.012 * sin(t * 0.9);
      return { ...body(f, me, sway, 0.08 + 0.03 * sin(t * 0.7)), hands: [hand(f, -1, [-0.05, me.chest - 0.03, 0.12], [-1, 0.1, 0.1], { palm: [0, 0, -1], elbow: [0.8, -0.7, 0.2] }), hand(f, 1, [0.018, me.chest + 0.165 + rub, 0.12], [-0.35, 1, -0.15], { palm: [-0.3, 0, -1], fist: true, elbow: [0.35, -1, 0.35] })] };
    },
  },
  /** 허리에 손을 얹고 무게를 이 다리 저 다리로 옮기기 */
  hips: {
    time: [4, 8], only: 'stand',
    pose: (f, me, t) => {
      const side = 0.034 * sin(t * 1.1);
      return { ...body(f, me, side, 0.02), ...pair(s => hand(f, s, [0.125 + side * s, 0.525, 0.015], [-0.6, -0.5, 0.45], { palm: [-1, 0, 0], elbow: [1, 0, -0.5] })) };
    },
  },
  /** 무릎에 팔꿈치를 대고 몸을 내밀어 보기 */
  lean: {
    time: [4, 7], only: 'sit',
    pose: (f, me, t) => {
      const rub = 0.012 * sin(t * 4);
      return { spine: f.dir(0.03 * sin(t * 0.9), 1, 0.62 + 0.05 * sin(t * 0.7)), ...pair(s => hand(f, s, [0.018, me.seat! + 0.17 + rub * s, 0.31], [-0.25, 0.15, 1], { palm: [-1, 0, 0], elbow: [1, -0.4, 0] })) };
    },
  },
  /** 목을 빼고 공을 따라 몸을 기울이기 */
  crane: {
    time: [2.5, 4.5],
    pose: (f, me, t) => body(f, me, 0.045 * sin(t * 1.6), 0.2 + 0.08 * sin(t * 2.1)),
  },
} satisfies Record<string, Antic>;

/** 공이 멈춰 있을 때 하는 딴짓 */
export const IDLING = {
  /** 옆 사람에게 손짓하며 말하기 */
  talk: {
    time: [3, 6], look: 'mate',
    pose: (f, me, t) => {
      const beat = 0.035 * sin(t * 5.3) + 0.02 * sin(t * 8.1);
      return { ...body(f, me, 0.02 * sin(t * 1.3), 0.06), hands: [null, hand(f, 1, [0.15 + 0.02 * sin(t * 3.7), me.chest - 0.03 + beat, 0.2], [0.15, 0.35, 1], { palm: [-0.5, 1, 0] })] };
    },
  },
  /** 몸을 뒤로 젖혀 가며 옆 사람과 웃기 */
  chuckle: {
    time: [2, 3.2], look: 'mate',
    pose: (f, me, t) => ({ ...body(f, me, 0, -0.06 + 0.035 * sin(t * 17)), hands: [null, hand(f, 1, [0.01, me.chest - 0.11 + 0.01 * sin(t * 17), 0.115], [-1, 0.1, 0.25], { palm: [0, 0, -1] })] }),
  },
  /** 뒷머리 긁기 */
  scratch: {
    time: [1.8, 2.8], look: 'down',
    pose: (f, me, t) => ({ ...body(f, me, 0, 0.05), hands: [null, hand(f, 1, [0.075 + 0.012 * sin(t * 15), me.chest + 0.275 + 0.014 * cos(t * 15), -0.03], [-0.6, 0.65, -0.35], { palm: [-1, -0.3, 0.3], elbow: [1, 0.25, 0.25] })] }),
  },
  /** 기지개. 두 손을 모아 올렸다가 옆으로 천천히 내린다 */
  stretch: {
    time: [2.6, 3.2], look: 'up',
    pose: (f, me, t, span) => {
      const p = t / span, open = ease((p - 0.55) / 0.45), rise = ease(p / 0.35), side = 0.035 * sin(t * 2.4);
      return { ...body(f, me, side, -0.06 * rise), ...pair(s => hand(f, s, [0.025 + 0.3 * sin(open * PI * 0.8) + 1.4 * side * s, me.chest + 0.1 + 0.36 * rise - 0.42 * open, 0.05], [0.8 * open, 1 - open, 0], { palm: [0, 0.4, 1], elbow: [1, 0, 0] })) };
    },
  },
  /** 맥주 한 모금 */
  drink: {
    time: [3.2, 4], bottle: true,
    pose: (f, me, t, span) => {
      const sip = Math.min(ease((t - 0.7) / 0.4), ease((span - 0.9 - t) / 0.4)), wag = 0.01 * sin(t * 4);
      return { ...body(f, me, 0, 0.04 - 0.1 * sip), hands: [null, hand(f, 1, [0.11 - 0.08 * sip, me.chest - 0.04 + 0.225 * sip + wag * (1 - sip), 0.2 - 0.035 * sip], [-1, 0.25 * sip, 0.35], { palm: [0, 0, -1], fist: true, elbow: [1, -0.5 + 0.4 * sip, 0] })] };
    },
  },
  /** 두리번거리기 */
  browse: { time: [2.5, 4], look: 'around', pose: (f, me, t) => body(f, me, 0.02 * sin(t * 1.4), 0.03) },
  /** 테이블을 가리키며 훈수 두기 */
  advise: {
    time: [2.2, 3.6],
    pose: (f, me, t) => {
      const jab = 0.045 * wave(t, 1.5);
      return { ...body(f, me, 0.01, 0.1), hands: [null, hand(f, 1, [0.09 + 0.05 * sin(t * 1.9), me.chest + 0.05 + 0.02 * sin(t * 3), 0.25 + jab], [0.1 * sin(t * 1.9), -0.12, 1], { palm: [-1, 0, 0], elbow: [0.5, -1, 0] })] };
    },
  },
  /** 손목시계 보기 */
  clock: {
    time: [1.8, 2.6], look: 'down',
    pose: (f, me, t) => ({ ...body(f, me, 0, 0.06), hands: [hand(f, -1, [-0.01, me.chest + 0.02 + 0.006 * sin(t * 5), 0.17], [-1, 0.1, 0.15], { palm: [0, -1, 0], fist: true, elbow: [1, 0, 0] }), hand(f, 1, [0.055 + 0.012 * sin(t * 9), me.chest + 0.03, 0.18], [-0.8, 0, 0.3], { palm: [0, -1, 0] })] }),
  },
} satisfies Record<string, Antic>;

const clapAt = (f: Frame, chest: number, up: number, front: number, gap: number) => pair(s => hand(f, s, [gap, chest + up, front], [-0.15, 0.75, 0.6], { palm: [-1, 0, 0] }));
/** 무릎을 굽혔다가 뛰는 높이. 1초에 한 번 반 */
const bounce = (t: number) => 0.05 * Math.max(0, sin(t * 9.4));

/** 득점에 보내는 박수와 환호 */
const PRAISE = {
  clap: { time: [1.8, 2.6], pose: (f, me, t) => ({ ...body(f, me, 0.012 * sin(t * 3), 0.05), ...clapAt(f, me.chest, 0.015 * sin(t * 2.6), 0.2, 0.018 + 0.075 * abs(sin(t * 11))) }) },
  /** 고개를 끄덕이며 천천히 치는 박수 */
  slow: { time: [2, 2.8], pose: (f, me, t) => ({ ...body(f, me, 0, 0.06 + 0.05 * wave(t, 1.6)), ...clapAt(f, me.chest, -0.02, 0.21, 0.018 + 0.14 * wave(t, 1.6)) }) },
  /** 머리 위로 치는 박수 */
  high: { time: [1.6, 2.4], pose: (f, me, t) => ({ ...body(f, me, 0.025 * sin(t * 6), -0.02), ...pair(s => hand(f, s, [0.018 + 0.13 * abs(sin(t * 7)), me.chest + 0.37 - 0.05 * abs(sin(t * 7)), 0.07], [-0.1, 1, 0.1], { palm: [-1, 0, 0], elbow: [1, 0, 0.1] })) }) },
  /** 주먹을 쥐고 당기기: 좋아! */
  yes: {
    time: [1.4, 2], pose: (f, me, t) => {
      const pull = wave(t, 1.4);
      return { ...body(f, me, 0.01, 0.12 * pull, 0.02 * pull), hands: [null, hand(f, 1, [0.17, me.chest + 0.17 - 0.24 * pull, 0.23 - 0.1 * pull], [-0.1, 0.85, 0.5], { palm: [-1, 0, 0], fist: true, elbow: [0.4, -1, -0.5] })] };
    },
  },
  /** 엄지 척 대신 손을 앞으로 내밀어 흔들기 */
  salute: { time: [1.6, 2.4], pose: (f, me, t) => ({ ...body(f, me, 0.015 * sin(t * 4), 0.05), hands: [null, hand(f, 1, [0.17 + 0.075 * sin(t * 10), me.chest + 0.29, 0.14], [0.35 * sin(t * 10), 1, 0.15], { palm: [0, 0, 1], elbow: [1, -0.5, 0] })] }) },
} satisfies Record<string, Antic>;

/** 신나서 하는 큰 동작 */
const THRILL = {
  /** 두 주먹을 번갈아 내지르며 뛰기 */
  jump: { time: [1.6, 2.4], only: 'stand', hop: bounce, pose: (f, me, t) => ({ ...pair(s => hand(f, s, [0.18, me.chest + 0.27 + 0.11 * sin(t * 9.4 + s * 1.2), 0.08], [0.1, 1, 0.1], { palm: [0, 0, 1], fist: true, elbow: [1, -0.4, 0.2] })) }) },
  /** 두 팔을 들어 좌우로 크게 흔들기 */
  sway: {
    time: [2, 3], pose: (f, me, t) => {
      const side = sin(t * 4.6);
      return { ...body(f, me, 0.035 * side, 0), hands: [-1, 1].map(s => ({ at: f.at(0.14 * s + 0.14 * side, me.chest + 0.36 - 0.04 * abs(side), 0.06), dir: f.dir(0.5 * side, 1, 0), palm: f.dir(0, 0, 1) })) as [Hand, Hand] };
    },
  },
  /** 한쪽 주먹을 돌리기 */
  whirl: { time: [1.8, 2.6], pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 6), 0.02), hands: [null, hand(f, 1, [0.14 + 0.08 * cos(t * 11), me.chest + 0.33 + 0.04 * sin(t * 11), 0.05 + 0.08 * sin(t * 11)], [0.1, 1, 0], { palm: [0, 0, 1], fist: true, elbow: [1, -0.2, 0] })] }) },
  /** 앉은 채 무릎을 두드리기 */
  drum: { time: [1.8, 2.6], only: 'sit', pose: (f, me, t) => ({ spine: f.dir(0.03 * sin(t * 6), 1, 0.3), ...pair(s => hand(f, s, [0.09, me.seat! + 0.125 + 0.1 * Math.max(0, sin(t * 13 + (s > 0 ? PI : 0))), 0.21], [-0.1, -0.1, 1], { palm: [0, -1, 0] })) }) },
} satisfies Record<string, Antic>;

/** 실수를 보고 웃기 */
const LAUGHING = {
  /** 배를 잡고 웃기 */
  belly: { time: [1.8, 2.6], pose: (f, me, t) => { const shake = 0.012 * sin(t * 26); return { ...body(f, me, 0, 0.2 + 0.1 * wave(t, 0.7) + shake * 3), ...pair(s => hand(f, s, [0.012, me.chest - 0.14 + shake, 0.115], [-1, 0.1, 0.25], { palm: [0, 0, -1] })) }; } },
  /** 손가락질하며 웃기 */
  tease: { time: [1.6, 2.4], pose: (f, me, t) => { const shake = 0.012 * sin(t * 24); return { ...body(f, me, 0, 0.1 + shake * 3), hands: [hand(f, -1, [0.012, me.chest - 0.14 + shake, 0.115], [-1, 0.1, 0.25], { palm: [0, 0, -1] }), hand(f, 1, [0.1, me.chest + 0.08 + 0.05 * sin(t * 8), 0.3], [0, 0.1 + 0.3 * sin(t * 8), 1], { palm: [-1, 0, 0] })] }; } },
  /** 입을 가리고 킥킥거리기 */
  giggle: { time: [1.6, 2.4], look: 'mate', pose: (f, me, t) => { const shake = 0.009 * sin(t * 28); return { ...body(f, me, 0.012 * sin(t * 3), 0.1 + shake * 3), hands: [null, hand(f, 1, [0.0, me.chest + 0.19 + shake, 0.115], [-0.75, 0.6, -0.1], { palm: [0, 0, -1], elbow: [0.8, -0.7, 0.1] })] }; } },
  /** 허벅지를 치며 웃기 */
  slap: { time: [1.6, 2.4], pose: (f, me, t) => { const hit = abs(sin(t * 7)), thigh = me.seat === null ? 0.4 : me.seat + 0.125; return { ...body(f, me, 0, 0.34 + 0.05 * sin(t * 24), 0.03), hands: [hand(f, -1, [0.1, me.seat === null ? 0.44 : thigh, 0.13], [-0.1, -0.3, 1], { palm: [0, -1, 0] }), hand(f, 1, [0.1, thigh + 0.13 * hit, 0.14], [-0.1, -0.2, 1], { palm: [0, -1, 0] })] }; } },
} satisfies Record<string, Antic>;

/** 아깝게 빗나갔을 때 */
const SIGHING = {
  /** 머리를 감싸 쥐기 */
  grab: { time: [1.4, 2], look: 'up', pose: (f, me, t) => ({ ...body(f, me, 0.03 * sin(t * 3.2), -0.05 + 0.05 * sin(t * 2.5)), ...pair(s => hand(f, s, [0.07, me.chest + 0.285 + 0.012 * sin(t * 5), 0.0], [-0.6, 0.7, -0.1], { palm: [-1, -0.4, 0], elbow: [1, 0.2, 0.15 + 0.2 * sin(t * 3.2)] })) }) },
  /** 이마 짚기 */
  palm: { time: [1.4, 2], look: 'down', pose: (f, me, t) => ({ ...body(f, me, 0.012 * sin(t * 4), 0.16 + 0.03 * sin(t * 2)), hands: [null, hand(f, 1, [0.01 + 0.012 * sin(t * 6), me.chest + 0.245, 0.105], [-0.65, 0.7, -0.15], { palm: [0, -0.1, -1], elbow: [0.9, -0.5, 0.3] })] }) },
  /** 어깨를 으쓱하며 두 손 펴기 */
  shrug: { time: [1.2, 1.8], pose: (f, me, t) => { const up = wave(t, 0.8); return { ...body(f, me, 0, 0.03), ...pair(s => hand(f, s, [0.17 + 0.04 * up, me.chest - 0.09 + 0.07 * up, 0.14], [0.75, 0.1, 0.7], { palm: [0, 1, 0.1], elbow: [0.2, -1, -0.2] })) }; } },
} satisfies Record<string, Antic>;

/** 무슨 일이 있었는지: 득점, 멋진 득점, 실수, 아까운 샷, 세러머니 */
export type Reaction = 'clap' | 'wow' | 'laugh' | 'sigh' | 'party';
const { clap, slow, high, yes, salute } = PRAISE;
export const REACTIONS: Record<Reaction, readonly Antic[]> = {
  clap: [clap, slow, yes, clap, salute],
  wow: [THRILL.jump, high, THRILL.drum, yes, THRILL.whirl, clap],
  laugh: Object.values(LAUGHING),
  sigh: Object.values(SIGHING),
  party: [high, THRILL.sway, THRILL.jump, clap, THRILL.whirl, THRILL.drum, LAUGHING.tease],
};

/** 이 사람이 할 수 있는 것 가운데 직전 것과 다른 동작을 고른다. */
export function pick(list: readonly Antic[], seated: boolean, last: Antic | null, random: () => number): Antic {
  const can = list.filter(a => a !== last && a.only !== (seated ? 'stand' : 'sit'));
  return can[Math.min(can.length - 1, Math.floor(random() * can.length))];
}
