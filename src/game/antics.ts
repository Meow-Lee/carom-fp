import type { Hand, Mouth, Posture } from './people.ts';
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
  /** 오른손에 드는 것 */
  prop?: 'bottle' | 'phone';
  /** 앉아 있던 사람은 일어나서 한다 */
  rise?: boolean;
  /** 제자리에서 도는 각도(라디안). 끝나면 처음 쪽을 봐야 한다 */
  turn?: (t: number, span: number) => number;
  /** 이 동작에만 쓰는 입모양. 비우면 분위기에 맞는 입을 쓴다 */
  face?: (t: number, span: number) => Mouth;
  /** 휘파람을 부는 때(초) */
  whistle?: readonly number[];
  /** 발이 바닥에서 뜬 높이(키에 대한 비율) */
  hop?: (t: number) => number;
  /** t는 시작한 뒤 지난 시간(초), span은 전체 길이 */
  pose: (f: Frame, me: Stature, t: number, span: number) => Posture;
}
/** 몸의 높이(키에 대한 비율). seat는 앉는 면이고 서 있으면 null. order는 파도타기의 차례 */
export interface Stature { chest: number; seat: number | null; order?: number }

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

/** 손바닥을 마주 붙이듯 모은 팔짱. 왼팔이 오른 팔꿈치를 받친다 */
const prop = (f: Frame, me: Stature): Hand => hand(f, -1, [-0.05, me.chest - 0.03, 0.12], [-1, 0.1, 0.1], { palm: [0, 0, -1], elbow: [0.8, -0.7, 0.2] });
/** 휴대폰을 눈높이로 들고 찍기. 아래쪽만 쥐어 휴대폰이 손 위로 보이고, 왼손은 손목을 받쳐 얼굴을 가리지 않는다 */
const film: Antic = {
  time: [3, 5], prop: 'phone',
  pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 1.7), -0.02), hands: [hand(f, -1, [0.02 - 0.016 * sin(t * 2.3), me.chest + 0.06 + 0.014 * sin(t * 2.7), 0.235], [-0.9, 0.15, 0.3], { palm: [0, 1, 0], elbow: [0.7, -1, 0] }), hand(f, 1, [0.015 + 0.016 * sin(t * 2.3), me.chest + 0.165 + 0.014 * sin(t * 2.7), 0.25], [-0.4, 0.5, 0.8], { palm: [-1, 0, 0], fist: true, elbow: [0.7, -1, 0] })] }),
};

/** 공이 구를 때도 하는, 경기를 지켜보는 동작 */
export const WATCHING = {
  /** 주먹을 입에 대고 초조하게 보기 */
  nibble: {
    time: [3, 5],
    pose: (f, me, t) => ({ ...body(f, me, 0.012 * sin(t * 2.2), 0.1 + 0.02 * sin(t * 1.3)), hands: [prop(f, me), hand(f, 1, [0.012 + 0.006 * sin(t * 7), me.chest + 0.172 + 0.007 * sin(t * 9), 0.125], [-0.5, 0.8, -0.2], { palm: [-0.2, 0, -1], fist: true, elbow: [0.4, -1, 0.3] })] }),
  },
  /** 뒷짐 지고 보기 */
  behind: {
    time: [4, 7], only: 'stand',
    pose: (f, me, t) => { const side = 0.022 * sin(t * 0.9); return { ...body(f, me, side, 0.05 + 0.03 * sin(t * 0.6)), ...pair(s => hand(f, s, [0.02 + side * s, 0.5 + 0.012 * s, -0.095], [-0.9, -0.4, -0.1], { palm: [0, 0, -1], elbow: [1, 0, -0.7] })) }; },
  },
  /** 까치발을 들고 넘겨다보기 */
  peek: {
    time: [2, 3.5], only: 'stand',
    pose: (f, _me, t, span) => { const up = 0.022 * Math.min(ease(t / 0.5), ease((span - t) / 0.5)), side = 0.02 * sin(t * 2.3); return { hip: f.at(side, 0.473 + up, 0), spine: f.dir(-side, 1, 0.16), feet: [f.at(-0.07, ANKLE + up, 0), f.at(0.07, ANKLE + up, 0)] }; },
  },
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

/** 기다리다 지루해지면 하는 동작 */
export const BORED = {
  /** 입을 가리고 하품하기 */
  yawn: {
    time: [2.6, 3.2], look: 'up', face: (t, span) => ({ open: 0.95 * Math.min(ease((t - 0.5) / 0.5), ease((span - 0.6 - t) / 0.4)), round: 0.35, smile: -0.1 }),
    pose: (f, me, t, span) => { const k = Math.min(ease((t - 0.2) / 0.5), ease((span - 0.4 - t) / 0.5)); return { ...body(f, me, 0, 0.04 - 0.14 * k), hands: [null, hand(f, 1, [0.1 - 0.08 * k + 0.008 * sin(t * 10), me.chest - 0.02 + 0.2 * k, 0.16 - 0.01 * k], [-0.7, 0.7, -0.05], { palm: [0, 0, -1], elbow: [0.9, -0.6, 0.2] })] }; },
  },
  /** 꾸벅꾸벅 졸다가 화들짝 깨기 */
  doze: {
    time: [4.2, 6], only: 'sit', look: 'down', face: () => ({ open: 0.12, round: 0, smile: 0 }),
    pose: (f, _me, t) => { const u = t % 2.1, nod = Math.min(ease(u / 1.7), ease((2.1 - u) / 0.35)); return { spine: f.dir(0.07 * nod, 1, 0.12 + 0.34 * nod) }; },
  },
  /** 휴대폰 들여다보기 */
  phone: {
    time: [4, 7], look: 'down', prop: 'phone',
    pose: (f, me, t) => ({ ...body(f, me, 0.01 * sin(t * 0.9), 0.1), hands: [hand(f, -1, [0.005 + 0.012 * abs(sin(t * 5)), me.chest - 0.015, 0.2], [-0.9, 0.35, 0.3], { palm: [0, 0.4, -1] }), hand(f, 1, [0.035, me.chest - 0.03 + 0.005 * sin(t * 3), 0.185], [-0.5, 0.3, 0.9], { palm: [-1, 0.2, 0], fist: true })] }),
  },
  /** 손부채질 */
  fan: {
    time: [2, 3.2],
    pose: (f, me, t) => ({ ...body(f, me, 0.01 * sin(t * 2), -0.04), hands: [null, hand(f, 1, [0.075 + 0.045 * sin(t * 13), me.chest + 0.13, 0.17], [-0.5 + 0.35 * sin(t * 13), 1, 0], { palm: [-0.2, 0, -1], elbow: [0.8, -0.8, 0.2] })] }),
  },
  /** 팔짱을 끼고 발끝으로 바닥을 두드리기 */
  tap: {
    time: [2.5, 4], only: 'stand',
    pose: (f, me, t) => ({ hip: f.at(-0.03, 0.47, 0), spine: f.dir(0.05, 1, 0.02), feet: [f.at(-0.075, ANKLE, 0), f.at(0.085, ANKLE + 0.02 * abs(sin(t * 8)), 0.05)], ...pair(s => hand(f, s, [-0.055, me.chest + 0.015 * s, 0.125 + 0.022 * s], [-1, 0.2, 0.05], { palm: [0, -0.2, -1], elbow: [0.9, -0.6, 0.25] })) }),
  },
} satisfies Record<string, Antic>;

/** 공이 멈춰 있을 때 하는 딴짓 */
export const IDLING = {
  /** 허공에 큐를 치는 시늉 */
  mime: {
    time: [2.6, 4],
    pose: (f, me, t) => { const pull = sin(t * 3.6); return { ...body(f, me, 0.02, 0.34 + 0.02 * pull, 0.02), hands: [hand(f, -1, [0.01, me.chest - 0.09, 0.33], [0.1, -0.1, 1], { palm: [0, -1, 0], elbow: [0.6, -1, 0] }), hand(f, 1, [0.12, me.chest - 0.1, 0.06 - 0.085 * pull], [-0.1, -0.5, 0.6], { palm: [-1, 0, 0], fist: true, elbow: [0.5, 0.6, -1] })] }; },
  },
  /** 입가를 가리고 옆 사람에게 귓속말하기 */
  whisper: {
    time: [2.2, 3.4], look: 'mate', face: t => ({ open: 0.16 + 0.14 * sin(t * 13), round: 0.25 * sin(t * 5), smile: 0.3 }),
    pose: (f, me, t) => ({ ...body(f, me, 0.03, 0.12 + 0.02 * sin(t * 2.5)), hands: [null, hand(f, 1, [0.055 + 0.008 * sin(t * 4), me.chest + 0.175 + 0.008 * sin(t * 6), 0.125], [-0.2, 1, 0.15], { palm: [-1, 0, -0.3], elbow: [0.7, -1, 0.2] })] }),
  },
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
    time: [3.2, 4], prop: 'bottle',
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

/** 들어갈 듯한 공을 숨죽여 지켜보기 */
const HUSH = {
  /** 두 손을 모으고 빌기 */
  pray: { time: [2, 4], pose: (f, me, t) => ({ ...body(f, me, 0, 0.14 + 0.03 * sin(t * 2.1)), ...pair(s => hand(f, s, [0.013, me.chest + 0.05 + 0.006 * sin(t * 14), 0.165], [-0.12, 1, 0.25], { palm: [-1, 0, 0], elbow: [0.8, -1, 0] })) }) },
  /** 두 손으로 입 가리기 */
  cover: { time: [2, 4], pose: (f, me, t) => ({ ...body(f, me, 0.01 * sin(t * 2), 0.08), ...pair(s => hand(f, s, [0.012, me.chest + 0.175 + 0.006 * sin(t * 8) + 0.006 * s, 0.122 + 0.008 * s], [-0.7, 0.75, -0.1], { palm: [0, 0, -1], elbow: [0.9, -0.7, 0.2] })) }) },
  /** 두 주먹을 꼭 쥐고 움찔거리기 */
  clench: { time: [2, 4], pose: (f, me, t) => ({ ...body(f, me, 0.018 * sin(t * 3.4), 0.16 + 0.05 * sin(t * 3.4)), ...pair(s => hand(f, s, [0.075, me.chest + 0.07 + 0.016 * sin(t * 11), 0.16], [-0.15, 0.9, 0.3], { palm: [-1, 0, 0], fist: true, elbow: [0.7, -1, 0] })) }) },
  /** 의자 끝까지 나와 앉기 */
  edge: { time: [2, 4], only: 'sit', pose: (f, me, t) => ({ hip: f.at(0, me.seat! + 0.055, 0.05), spine: f.dir(0.03 * sin(t * 2.6), 1, 0.7 + 0.05 * sin(t * 3)), ...pair(s => hand(f, s, [0.1, me.seat! + 0.13, 0.25], [-0.2, -0.2, 1], { palm: [0, -1, 0] })) }) },
  film,
} satisfies Record<string, Antic>;

/** 난입한 사람을 보고 놀라기 */
const GASPING = {
  cover: { ...HUSH.cover, time: [1.2, 2] },
  /** 저 사람 좀 보라고 가리키기 */
  alarm: { time: [1.2, 2], pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 5), 0.12), hands: [null, hand(f, 1, [0.11, me.chest + 0.12 + 0.03 * sin(t * 9), 0.3], [0, 0.1 + 0.15 * sin(t * 9), 1], { palm: [-1, 0, 0] })] }) },
  /** 두 손바닥을 내밀며 몸을 뒤로 빼기 */
  recoil: { time: [1.2, 2], pose: (f, me, t) => ({ ...body(f, me, 0, -0.16 + 0.02 * sin(t * 7)), ...pair(s => hand(f, s, [0.15, me.chest + 0.03 + 0.02 * sin(t * 8 + s), 0.23], [0.2, 1, 0.15], { palm: [0, 0, 1], elbow: [1, -0.6, 0] })) }) },
} satisfies Record<string, Antic>;

/** 득점에 보내는 박수와 환호 */
const PRAISE = {
  /** 두 손으로 친 사람 가리키기 */
  point: { time: [1.5, 2.3], pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 4.5), 0.1 + 0.04 * sin(t * 9)), ...pair(s => hand(f, s, [0.07, me.chest + 0.06 + 0.025 * sin(t * 9), 0.3 + 0.025 * sin(t * 9)], [-0.1, 0.1, 1], { palm: [-1, 0, 0] })) }) },
  /** 손가락을 물고 휘파람 불기 */
  whistle: { time: [1.5, 2], whistle: [0.45, 1.05], face: () => ({ open: 0.18, round: 1, smile: 0 }), pose: (f, me, t) => ({ ...body(f, me, 0.01 * sin(t * 4), -0.03), hands: [null, hand(f, 1, [0.015 + 0.006 * sin(t * 9), me.chest + 0.18 + 0.006 * sin(t * 7), 0.13], [-0.8, 0.45, -0.25], { palm: [0, -0.3, -1], fist: true, elbow: [1, -0.4, 0.2] })] }) },
  /** 두 팔을 올렸다 내리며 절하기 */
  bow: { time: [2.6, 3.4], pose: (f, me, t) => { const down = wave(t, 0.6); return { ...body(f, me, 0, 0.02 + 0.55 * down, 0.015 * down), ...pair(s => hand(f, s, [0.13, me.chest + 0.33 - 0.36 * down, 0.1 + 0.2 * down], [0, 1 - 1.3 * down, 0.2 + down], { palm: [0, -0.4, 1] })) }; } },
  /** 일어나서 박수 */
  ovation: { time: [2.4, 3.4], rise: true, pose: (f, me, t) => ({ ...body(f, me, 0.015 * sin(t * 3), 0.03), ...clapAt(f, me.chest, 0.06 + 0.02 * sin(t * 2.6), 0.2, 0.018 + 0.08 * abs(sin(t * 10))) }) },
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

/** 파도타기에서 한 사람이 팔을 올렸다 내리는 동안. 차례가 오기 전에는 0이다 */
const surge = (t: number) => t < 0 ? 0 : Math.min(ease((t % 2.4) / 0.55), ease((1.3 - t % 2.4) / 0.6));

/** 신나서 하는 큰 동작 */
const THRILL = {
  /** 손나팔을 하고 외치기 */
  shout: { time: [1.6, 2.4], face: t => ({ open: 0.55 + 0.4 * abs(sin(t * 4.5)), round: 0.35, smile: 0.2 }), pose: (f, me, t) => ({ ...body(f, me, 0.012 * sin(t * 4), 0.02 + 0.1 * abs(sin(t * 4.5))), ...pair(s => hand(f, s, [0.052, me.chest + 0.175 + 0.008 * sin(t * 9), 0.14], [-0.2, 0.55, 0.8], { palm: [-1, 0, 0], elbow: [1, -0.7, 0] })) }) },
  /** 벌떡 일어나 두 주먹을 머리 위로 뻗기 */
  rocket: { time: [1.8, 2.6], rise: true, hop: bounce, pose: (f, me, t) => ({ ...pair(s => hand(f, s, [0.14, me.chest + 0.33 + 0.06 * sin(t * 9.4), 0.04], [0.08, 1, 0], { palm: [0, 0, 1], fist: true, elbow: [1, 0, 0.1] })) }) },
  /** 파도타기: 차례대로 일어나 두 팔을 올린다 */
  ripple: { time: [3.4, 4.4], rise: true, pose: (f, me, t) => { const up = surge(t - (me.order ?? 0) * 0.3); return { ...body(f, me, 0, 0.14 - 0.16 * up, 0.03 * (1 - up)), ...pair(s => hand(f, s, [0.15, me.chest - 0.17 + 0.53 * up, 0.14 - 0.08 * up], [0.1, 0.2 + up, 0.6 - 0.6 * up], { palm: [0, 0, 1], elbow: [1, -0.3, 0] })) }; } },
  /** 팔을 벌리고 제자리에서 한 바퀴 돌기 */
  spin: { time: [1.8, 2.4], only: 'stand', turn: (t, span) => 2 * PI * ease((t - 0.3) / (span - 0.7)), pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 7), 0), ...pair(s => hand(f, s, [0.27, me.chest + 0.14 + 0.05 * sin(t * 7), 0.05], [1, 0.6, 0.1], { palm: [0, 0.2, 1] })) }) },
  film,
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
  /** 웃다가 눈물 닦기 */
  tears: { time: [1.8, 2.6], look: 'down', pose: (f, me, t) => { const shake = 0.01 * sin(t * 25); return { ...body(f, me, 0, 0.16 + shake * 3), hands: [hand(f, -1, [0.012, me.chest - 0.14 + shake, 0.115], [-1, 0.1, 0.25], { palm: [0, 0, -1] }), hand(f, 1, [0.035 + 0.014 * sin(t * 9), me.chest + 0.21, 0.11], [-0.65, 0.75, -0.1], { palm: [0, 0, -1], elbow: [0.9, -0.6, 0.2] })] }; } },
  /** 무릎을 짚고 허리 숙여 웃기 */
  double: { time: [1.8, 2.6], only: 'stand', look: 'down', pose: (f, me, t) => ({ ...body(f, me, 0, 0.62 + 0.05 * sin(t * 24), 0.035), ...pair(s => hand(f, s, [0.085, 0.31, 0.12], [0.1, -0.7, 0.5], { palm: [0, -0.6, -1], elbow: [1, 0, -0.2] })) }) },
  /** 옆 사람을 치며 웃기 */
  nudge: { time: [1.6, 2.4], look: 'mate', pose: (f, me, t) => { const shake = 0.01 * sin(t * 24); return { ...body(f, me, 0.02, 0.08 + shake * 3), hands: [null, hand(f, 1, [0.25 + 0.045 * sin(t * 9), me.chest - 0.02, 0.1], [1, 0.1, 0.3], { palm: [0.3, -1, 0] })] }; } },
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
  /** 의자에 축 늘어지기 */
  slump: { time: [1.6, 2.2], only: 'sit', look: 'up', pose: (f, me, t) => ({ hip: f.at(0, me.seat! + 0.045, 0.04), spine: f.dir(0.02 * sin(t * 2), 1, -0.24), ...pair(s => hand(f, s, [0.17, me.seat! + 0.03, 0.08], [0.2, -1, 0.2], { palm: [-1, 0, 0] })) }) },
  /** 팔을 늘어뜨리고 고개 숙이기 */
  droop: { time: [1.6, 2.2], only: 'stand', look: 'down', pose: (f, me, t) => ({ ...body(f, me, 0.015 * sin(t * 2.5), 0.5 + 0.03 * sin(t * 2), 0.02), ...pair(s => hand(f, s, [0.1, 0.33 + 0.012 * sin(t * 2.5 + s), 0.19], [0, -1, 0.1], { palm: [-0.4, 0, -1] })) }) },
  /** 가슴을 부여잡기 */
  heart: { time: [1.4, 2], pose: (f, me, t) => ({ ...body(f, me, 0.02 * sin(t * 3), -0.08 + 0.05 * sin(t * 3)), ...pair(s => hand(f, s, [-0.015, me.chest - 0.01 + 0.012 * s, 0.112 + 0.012 * s], [-0.9, 0.5, 0], { palm: [0, 0, -1], elbow: [0.9, -0.8, 0.1] })) }) },
  /** 허공에 주먹을 내리치며 발 구르기 */
  stomp: { time: [1.4, 2], only: 'stand', pose: (f, me, t) => { const down = wave(t, 1.3); return { hip: f.at(-0.02, 0.468, 0), spine: f.dir(0.03, 1, 0.1 + 0.1 * down), feet: [f.at(-0.075, ANKLE, 0), f.at(0.08, ANKLE + 0.07 * (1 - down), 0.04)], hands: [null, hand(f, 1, [0.15, me.chest + 0.08 - 0.2 * down, 0.2], [0, 0.4 - 0.6 * down, 1], { palm: [-1, 0, 0], fist: true, elbow: [0.6, -1, -0.4] })] }; } },
  /** 머리를 감싸 쥐기 */
  grab: { time: [1.4, 2], look: 'up', pose: (f, me, t) => ({ ...body(f, me, 0.03 * sin(t * 3.2), -0.05 + 0.05 * sin(t * 2.5)), ...pair(s => hand(f, s, [0.07, me.chest + 0.285 + 0.012 * sin(t * 5), 0.0], [-0.6, 0.7, -0.1], { palm: [-1, -0.4, 0], elbow: [1, 0.2, 0.15 + 0.2 * sin(t * 3.2)] })) }) },
  /** 이마 짚기 */
  palm: { time: [1.4, 2], look: 'down', pose: (f, me, t) => ({ ...body(f, me, 0.012 * sin(t * 4), 0.16 + 0.03 * sin(t * 2)), hands: [null, hand(f, 1, [0.01 + 0.012 * sin(t * 6), me.chest + 0.245, 0.105], [-0.65, 0.7, -0.15], { palm: [0, -0.1, -1], elbow: [0.9, -0.5, 0.3] })] }) },
  /** 어깨를 으쓱하며 두 손 펴기 */
  shrug: { time: [1.2, 1.8], pose: (f, me, t) => { const up = wave(t, 0.8); return { ...body(f, me, 0, 0.03), ...pair(s => hand(f, s, [0.17 + 0.04 * up, me.chest - 0.09 + 0.07 * up, 0.14], [0.75, 0.1, 0.7], { palm: [0, 1, 0.1], elbow: [0.2, -1, -0.2] })) }; } },
} satisfies Record<string, Antic>;

/** 무슨 일이 있었는지: 득점, 멋진 득점, 실수, 아까운 샷, 세러머니, 들어갈 듯한 공, 난입, 경기 끝 */
export type Reaction = 'clap' | 'wow' | 'laugh' | 'sigh' | 'party' | 'hush' | 'gasp' | 'win';
const { clap, slow, high, yes, salute, point, whistle, bow, ovation } = PRAISE, { shout, rocket, ripple, spin } = THRILL;
export const REACTIONS: Record<Reaction, readonly Antic[]> = {
  clap: [clap, slow, yes, clap, salute, point, whistle],
  wow: [THRILL.jump, high, THRILL.drum, yes, THRILL.whirl, ovation, rocket, shout, whistle, bow, point, film],
  laugh: Object.values(LAUGHING),
  sigh: Object.values(SIGHING),
  party: [high, THRILL.sway, THRILL.jump, clap, THRILL.whirl, THRILL.drum, LAUGHING.tease, shout, film, rocket, spin, whistle],
  hush: Object.values(HUSH),
  gasp: [...Object.values(GASPING), SIGHING.grab],
  win: [ovation, rocket, shout, spin, whistle, THRILL.sway, film, high, bow],
};
/** 경기가 끝나면 모두 함께 파도타기부터 한다 */
export const OPENER: Partial<Record<Reaction, Antic>> = { win: ripple };

/** 이 사람이 할 수 있는 것 가운데 직전 것과 다른 동작을 고른다. */
export function pick(list: readonly Antic[], seated: boolean, last: Antic | null, random: () => number): Antic {
  const can = list.filter(a => a !== last && a.only !== (seated ? 'stand' : 'sit'));
  return can[Math.min(can.length - 1, Math.floor(random() * can.length))];
}
