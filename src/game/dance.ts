import { TAUNT } from '../../shared/protocol.ts';
import type { Dance } from '../../shared/protocol.ts';
import type { Hand, Posture } from './people.ts';
import { ANKLE } from './postures.ts';
import type { Frame } from './postures.ts';

/**
 * 상대가 실수했을 때 추는 세러머니. 모두 새로 만든 동작이고, 하카도 분위기만 빌렸을 뿐 실제 하카의 동작 순서나 가사는 옮기지 않았다.
 * 시간만으로 정해지므로 추는 사람과 보는 사람의 화면이 같다. 서버가 제한 시간을 같은 만큼 늘리도록 길이도 모두 같다.
 */
export const DANCE_TIME = TAUNT.time;

type Spot = readonly [right: number, up: number, front: number];
/** 손 모양. 방향은 오른손 기준이고 왼손은 좌우를 뒤집는다 */
interface Grip { dir: Spot; palm?: Spot; elbow?: Spot; fist?: boolean }
const GRIPS = {
  fist: { dir: [-0.4, 0.8, 0.5], fist: true },
  slap: { dir: [-0.2, -0.5, 1], palm: [0, -1, -0.4] },
  open: { dir: [0.15, 0.1, 1], palm: [0, -1, 0] },
  /** 하늘 찌르기, 바닥 찌르기 */
  up: { dir: [0.35, 1, 0.1], palm: [0, 0, 1], elbow: [1, -0.3, 0] },
  down: { dir: [-0.5, -1, 0.5], palm: [0, 0, -1], elbow: [1, 0.2, -0.2] },
  /** 허리에 손 */
  waist: { dir: [-0.6, -0.5, 0.5], palm: [-1, 0, 0], fist: true, elbow: [1, 0, -0.5] },
  /** 알통 */
  biceps: { dir: [-0.5, 0.75, 0.1], palm: [-1, 0, 0], fist: true, elbow: [1, -0.05, 0.05] },
  /** 배 앞에서 힘주기 */
  crab: { dir: [-1, -0.25, 0.2], palm: [0, 0, -1], fist: true, elbow: [1, 0.35, -0.1] },
  /** 날개. 팔꿈치를 들고 내린다 */
  wingUp: { dir: [-0.7, -0.5, 0.4], palm: [0, -1, 0], fist: true, elbow: [1, 0.55, -0.2] },
  wingDown: { dir: [-0.7, 0.2, 0.4], palm: [0, -1, 0], fist: true, elbow: [0.6, -1, -0.2] },
  clap: { dir: [-0.15, 0.75, 0.6], palm: [-1, 0, 0] },
  /** 옆으로 뻗어 활을 쥔 손과, 시위를 당기는 손 */
  bow: { dir: [1, 0.15, 0], palm: [0, 0, 1], fist: true, elbow: [0, -1, -0.3] },
  string: { dir: [-1, 0, 0.1], palm: [0, 0, -1], fist: true, elbow: [1, 0.35, -0.3] },
  /** 옆으로 활짝 편 손과 배에 얹은 손 */
  wide: { dir: [1, 0.15, 0.25], palm: [0, 0.6, 1] },
  belly: { dir: [-1, 0, 0.25], palm: [0, 0, -1], elbow: [1, -0.4, 0] },
} satisfies Record<string, Grip>;
type GripName = keyof typeof GRIPS;

interface Key {
  t: number; hip: number; lean: number; left: Spot; right: Spot;
  /** 왼손과 오른손의 모양 */
  grips?: readonly [GripName, GripName];
  /** 발을 드는 높이, 골반을 오른쪽으로 미는 거리, 몸을 왼쪽으로 돌린 각도, 뛰어오른 높이 */
  lift?: readonly [number, number]; sway?: number; turn?: number; hop?: number;
  /** 고개를 몸보다 왼쪽으로 돌리고 든 각도 */
  look?: readonly [number, number];
  /** 힘을 주어 떤다 */
  tense?: boolean;
}
type Beat = { t: number; sound: 'stomp' | 'slap' | 'shout' | 'beat' | 'hat' | 'cluck' | 'draw' | 'twang' };
interface Routine { keys: readonly Key[]; beats: readonly Beat[]; /** 두 발을 벌린 정도와 무릎이 벌어지는 정도 */ wide: number; knees: number }

const both = (r: number, u: number, f: number): { left: Spot; right: Spot } => ({ left: [-r, u, f], right: [r, u, f] });
const two = (g: GripName): readonly [GripName, GripName] => [g, g];
const START: Key = { t: 0, hip: 0.475, lean: 0.02, ...both(0.19, 0.44, 0.04) };

const THIGH = { ...both(0.16, 0.375, 0.17), grips: two('slap') }, RAISED = both(0.24, 0.6, 0.24), OUT = both(0.36, 0.68, 0.12), LOW = { ...both(0.4, 0.5, 0.2), grips: two('open'), tense: true }, PUSH = { ...both(0.13, 0.64, 0.44), grips: two('open'), tense: true };
const HAKA: Routine = {
  wide: 0.18, knees: 0.75,
  keys: [
    START,
    { t: 0.55, hip: 0.375, lean: 0.22, ...THIGH },
    { t: 0.85, hip: 0.395, lean: 0.18, ...RAISED, lift: [0, 0.15] },
    { t: 1.02, hip: 0.345, lean: 0.3, ...THIGH },
    { t: 1.32, hip: 0.395, lean: 0.18, ...RAISED, lift: [0.15, 0] },
    { t: 1.5, hip: 0.345, lean: 0.3, ...THIGH },
    { t: 1.75, hip: 0.365, lean: 0.12, ...OUT },
    { t: 1.92, hip: 0.355, lean: 0.12, left: OUT.left, right: [-0.03, 0.65, 0.13] },
    { t: 2.16, hip: 0.365, lean: 0.12, ...OUT },
    { t: 2.32, hip: 0.355, lean: 0.12, left: [0.03, 0.65, 0.13], right: OUT.right },
    { t: 2.6, hip: 0.385, lean: 0.05, ...both(0.3, 0.75, 0) },
    { t: 2.8, hip: 0.345, lean: 0.36, ...PUSH },
    { t: 3.35, hip: 0.345, lean: 0.36, ...PUSH },
    { t: 3.62, hip: 0.395, lean: 0.18, ...RAISED, lift: [0, 0.17] },
    { t: 3.8, hip: 0.335, lean: 0.3, ...THIGH },
    { t: 4.1, hip: 0.395, lean: 0.18, ...RAISED, lift: [0.17, 0] },
    { t: 4.28, hip: 0.335, lean: 0.3, ...THIGH },
    { t: 4.62, hip: 0.445, lean: -0.04, ...both(0.2, 1.08, 0.06) },
    { t: 4.86, hip: 0.315, lean: 0.42, ...LOW },
    { t: DANCE_TIME, hip: 0.315, lean: 0.42, ...LOW },
  ],
  beats: [
    { t: 0.5, sound: 'shout' },
    { t: 1.02, sound: 'stomp' }, { t: 1.02, sound: 'slap' }, { t: 1.5, sound: 'stomp' }, { t: 1.5, sound: 'slap' },
    { t: 1.92, sound: 'slap' }, { t: 2.32, sound: 'slap' }, { t: 2.8, sound: 'shout' },
    { t: 3.8, sound: 'stomp' }, { t: 3.8, sound: 'slap' }, { t: 4.28, sound: 'stomp' }, { t: 4.28, sound: 'slap' },
    { t: 4.86, sound: 'stomp' }, { t: 4.86, sound: 'shout' },
  ],
};

/** 손가락으로 하늘과 바닥을 번갈아 찌르다가 한 바퀴 돈다. s가 1이면 오른손, -1이면 왼손으로 찌른다 */
const point = (t: number, s: 1 | -1, high: boolean, turn = 0): Key => {
  const far: Spot = high ? [0.3 * s, 1.12, 0.06] : [-0.12 * s, 0.5, 0.17], near: Spot = [-0.17 * s, 0.56, 0.03], reach = high ? 'up' : 'down';
  return { t, hip: high ? 0.475 : 0.445, lean: high ? 0 : 0.12, sway: (high ? 0.045 : -0.045) * s, turn, look: high ? [-0.45 * s, 0.35] : [0.3 * s, -0.25], ...(s > 0 ? { left: near, right: far, grips: ['waist', reach] } : { left: far, right: near, grips: [reach, 'waist'] }) };
};
const DISCO: Routine = {
  wide: 0.12, knees: 0.3,
  keys: [
    START,
    ...[1, 2, 3, 4].map(i => point(0.45 * i + 0.1, 1, i % 2 === 1)),
    ...[1, 2, 3, 4].map(i => point(0.45 * i + 1.9, -1, i % 2 === 1)),
    { t: 4.0, hip: 0.45, lean: 0.05, ...both(0.1, 0.68, 0.16), grips: two('crab') },
    { t: 4.7, hip: 0.475, lean: 0, ...both(0.1, 0.68, 0.16), grips: two('crab'), turn: 2 * Math.PI },
    point(5.0, 1, true, 2 * Math.PI), point(DANCE_TIME, 1, true, 2 * Math.PI),
  ],
  beats: Array.from({ length: 14 }, (_, i) => ({ t: 0.1 + i * 0.45, sound: i % 2 ? 'hat' as const : 'beat' as const })).concat({ t: 5, sound: 'beat' }),
};

/** 보디빌더처럼 알통, 옆모습, 앞모습을 차례로 보여 준다 */
const BICEPS = { ...both(0.27, 0.95, 0.02), grips: two('biceps') }, SIDE = { left: [0.02, 0.62, 0.17] as Spot, right: [0.07, 0.62, 0.17] as Spot, grips: two('crab'), turn: 0.95, look: [-0.9, 0] as const }, CRAB = { ...both(0.11, 0.55, 0.2), grips: two('crab') };
const FLEX: Routine = {
  wide: 0.13, knees: 0.35,
  keys: [
    START,
    { t: 0.35, hip: 0.45, lean: 0.12, ...both(0.3, 0.6, 0.12) },
    { t: 0.7, hip: 0.47, lean: -0.05, ...BICEPS },
    { t: 1.8, hip: 0.47, lean: -0.05, ...BICEPS, tense: true, look: [0.7, 0.1] },
    { t: 2.1, hip: 0.45, lean: 0.05, ...both(0.25, 0.6, 0.15), turn: 0.6 },
    { t: 2.4, hip: 0.455, lean: 0, ...SIDE },
    { t: 3.3, hip: 0.455, lean: 0, ...SIDE, tense: true },
    { t: 3.6, hip: 0.47, lean: -0.05, ...both(0.33, 0.85, 0.05) },
    { t: 3.85, hip: 0.42, lean: 0.38, ...CRAB },
    { t: 4.7, hip: 0.42, lean: 0.38, ...CRAB, tense: true },
    { t: 5.05, hip: 0.475, lean: -0.06, ...BICEPS },
    { t: DANCE_TIME, hip: 0.475, lean: -0.06, ...BICEPS, tense: true, look: [-0.7, 0.1] },
  ],
  beats: [{ t: 0.7, sound: 'shout' }, { t: 0.7, sound: 'stomp' }, { t: 2.4, sound: 'slap' }, { t: 2.4, sound: 'stomp' }, { t: 3.85, sound: 'shout' }, { t: 3.85, sound: 'stomp' }, { t: 5.05, sound: 'shout' }, { t: 5.05, sound: 'slap' }],
};

/** 날개를 퍼덕이며 한 바퀴 돌고, 엉덩이를 흔든 뒤 손뼉을 친다 */
const flap = (t: number, i: number, turn = 0): Key => ({ t, ...both(0.15, 0.73, 0.06), grips: two(i % 2 ? 'wingUp' : 'wingDown'), hip: i % 2 ? 0.465 : 0.42, lean: i % 2 ? 0.12 : 0.24, turn, look: [0, i % 2 ? 0.12 : -0.22], lift: turn > 0 && turn < 2 * Math.PI ? (i % 2 ? [0.07, 0] : [0, 0.07]) : undefined });
const CHICKEN: Routine = {
  wide: 0.09, knees: 0.5,
  keys: [
    START,
    ...Array.from({ length: 8 }, (_, i) => flap(0.3 + 0.22 * i, i)),
    ...Array.from({ length: 8 }, (_, i) => flap(2.06 + 0.22 * i, i, 2 * Math.PI * (i + 1) / 8)),
    ...Array.from({ length: 6 }, (_, i): Key => ({ t: 3.85 + 0.2 * i, hip: 0.4, lean: 0.55, ...both(0.15, 0.68, 0.17), grips: two(i % 2 ? 'wingUp' : 'wingDown'), sway: i % 2 ? 0.065 : -0.065, turn: 2 * Math.PI, look: [0, 0.35] })),
    ...Array.from({ length: 6 }, (_, i): Key => ({ t: 5.08 + 0.2 * i, hip: 0.47, lean: 0.05, ...both(i % 2 ? 0.014 : 0.13, 0.72, 0.21), grips: two('clap'), turn: 2 * Math.PI })),
    { t: DANCE_TIME, hip: 0.475, lean: 0, ...both(0.32, 1.02, 0.04), grips: two('up'), turn: 2 * Math.PI },
  ],
  beats: [...[0.52, 0.96, 1.4, 1.84, 2.28, 2.72, 3.16, 3.6].map(t => ({ t, sound: 'cluck' as const })), ...[4.05, 4.45, 4.85].map(t => ({ t, sound: 'beat' as const })), ...[5.28, 5.68, 6.08].map(t => ({ t, sound: 'slap' as const }))],
};

/** 상대 쪽으로 활을 두 번 쏘고 뛰어오르며 주먹을 든다. 몸은 옆으로 서고 얼굴만 상대를 본다 */
const ASIDE = { turn: -1.25, look: [1.25, 0.05] as const }, HOLD: Spot = [-0.4, 0.8, 0.08];
const DRAWN = { left: HOLD, right: [0.02, 0.82, 0.1] as Spot, grips: ['bow', 'string'] as const, ...ASIDE };
const shotAt = (t: number): Key[] => [
  { t, hip: 0.455, lean: 0.02, ...DRAWN, right: [-0.34, 0.79, 0.11] },
  { t: t + 0.6, hip: 0.44, lean: -0.05, ...DRAWN },
  { t: t + 1.05, hip: 0.44, lean: -0.05, ...DRAWN, tense: true },
  { t: t + 1.13, hip: 0.45, lean: -0.02, ...DRAWN, right: [0.3, 0.86, -0.04] },
  { t: t + 1.45, hip: 0.45, lean: 0, ...DRAWN, right: [0.3, 0.86, -0.04] },
];
const ARCHER: Routine = {
  wide: 0.14, knees: 0.3,
  keys: [
    START, ...shotAt(0.6), ...shotAt(2.45),
    { t: 4.35, hip: 0.4, lean: 0.25, ...both(0.2, 0.55, 0.1) },
    { t: 4.62, hip: 0.49, lean: -0.04, left: [-0.17, 0.56, 0.03], right: [0.2, 1.14, 0.06], grips: ['waist', 'fist'], hop: 0.11 },
    { t: 4.86, hip: 0.42, lean: 0.08, left: [-0.17, 0.56, 0.03], right: [0.2, 1.05, 0.08], grips: ['waist', 'fist'] },
    { t: 5.2, hip: 0.47, lean: -0.03, left: [-0.17, 0.56, 0.03], right: [0.2, 1.14, 0.06], grips: ['waist', 'fist'] },
    { t: DANCE_TIME, hip: 0.47, lean: -0.03, left: [-0.17, 0.56, 0.03], right: [0.2, 1.14, 0.06], grips: ['waist', 'fist'], tense: true },
  ],
  beats: [{ t: 0.75, sound: 'draw' }, { t: 1.66, sound: 'twang' }, { t: 2.6, sound: 'draw' }, { t: 3.51, sound: 'twang' }, { t: 4.4, sound: 'shout' }, { t: 4.86, sound: 'stomp' }],
};

/** 지나치게 정중한 인사를 양쪽으로 한 번씩 하고 느릿느릿 손뼉을 친다 */
const sweep = (t: number, s: 1 | -1): Key[] => {
  const pose = (t: number, hip: number, lean: number, near: Spot, far: Spot, grips: readonly [GripName, GripName], look: number): Key => ({ t, hip, lean, look: [0, look], sway: 0.02 * s, ...(s > 0 ? { left: far, right: near, grips } : { left: [-near[0], near[1], near[2]], right: [-far[0], far[1], far[2]], grips: [grips[1], grips[0]] }) });
  return [
    pose(t, 0.48, -0.05, [0.4, 0.92, 0.1], [-0.2, 0.5, 0.02], ['waist', 'wide'], 0.1),
    pose(t + 0.55, 0.44, 0.95, [0.02, 0.6, 0.24], [-0.4, 0.66, -0.02], ['wide', 'belly'], -0.6),
    pose(t + 1.2, 0.435, 1.05, [0.02, 0.58, 0.26], [-0.4, 0.68, -0.04], ['wide', 'belly'], -0.7),
  ];
};
const BOW: Routine = {
  wide: 0.05, knees: 0.15,
  keys: [
    START, ...sweep(0.5, 1), ...sweep(2.3, -1),
    ...Array.from({ length: 7 }, (_, i): Key => ({ t: 4.0 + 0.33 * i, hip: 0.478, lean: 0, ...both(i % 2 ? 0.014 : 0.15, 0.7, 0.2), grips: two('clap'), look: [0, 0.08] })),
    { t: DANCE_TIME, hip: 0.478, lean: 0, ...both(0.15, 0.7, 0.2), grips: two('clap'), look: [0, 0.08] },
  ],
  beats: [{ t: 0.55, sound: 'draw' }, { t: 2.35, sound: 'draw' }, ...[4.33, 4.99, 5.65].map(t => ({ t, sound: 'slap' as const }))],
};

const ROUTINES: Record<Dance, Routine> = { haka: HAKA, disco: DISCO, flex: FLEX, chicken: CHICKEN, archer: ARCHER, bow: BOW };

export const beatsOf = (dance: Dance): readonly Beat[] => ROUTINES[dance].beats;

/** 앞에 춘 것과 다른 세러머니를 무작위로 고른다. */
export function pickDance(last: Dance | null, random: () => number = Math.random): Dance {
  const rest = (Object.keys(ROUTINES) as Dance[]).filter(d => d !== last);
  return rest[Math.floor(random() * rest.length)];
}

/** 지금 시각의 앞뒤 자세와 그 사이의 정도 */
function between(keys: readonly Key[], time: number): { a: Key; b: Key; k: number } {
  const next = keys.findIndex(key => key.t >= time), i = next < 0 ? keys.length - 1 : Math.max(1, next), a = keys[i - 1], b = keys[i];
  const raw = Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t)));
  // 내려칠 때 점점 빨라져 박자에 딱 멈춘다
  return { a, b, k: raw * raw * (2.2 - 1.2 * raw) };
}

/** 춤추는 사람이 처음 보던 쪽에서 왼쪽으로 돈 각도. 몸을 놓을 때와 frame을 만들 때 yaw에 더한다. */
export function danceTurn(dance: Dance, time: number): number {
  const { a, b, k } = between(ROUTINES[dance].keys, time), from = a.turn ?? 0, to = b.turn ?? 0;
  return from + (to - from) * k;
}

/** f는 danceTurn만큼 돌린 추는 사람, yaw는 그때 몸이 보는 방향이다. */
export function dance(kind: Dance, f: Frame, yaw: number, time: number): Posture {
  const { keys, wide, knees } = ROUTINES[kind], { a, b, k } = between(keys, time);
  const mix = (p: number, q: number) => p + (q - p) * k, spot = (p: Spot, q: Spot): Spot => [mix(p[0], q[0]), mix(p[1], q[1]), mix(p[2], q[2])];
  const tremble = a.tense || b.tense ? 0.005 * Math.sin(time * 48) * (a.tense && b.tense ? 1.4 : k) : 0, hop = mix(a.hop ?? 0, b.hop ?? 0);
  const hand = (i: 0 | 1): Hand => {
    const side = i ? 'right' : 'left', s = i ? 1 : -1, from: Grip = GRIPS[a.grips?.[i] ?? 'fist'], to: Grip = GRIPS[b.grips?.[i] ?? 'fist'];
    const at = spot(a[side], b[side]), turn = (p: Spot | undefined, q: Spot | undefined) => { const v = p && q ? spot(p, q) : q; return v && f.dir(v[0] * s, v[1], v[2]); };
    return { at: f.at(at[0], at[1] + hop + tremble * s, at[2]), dir: turn(from.dir, to.dir), palm: turn(from.palm, to.palm), elbow: turn(from.elbow, to.elbow), fist: to.fist };
  };
  const lift = (i: 0 | 1) => mix(a.lift?.[i] ?? 0, b.lift?.[i] ?? 0) + hop, stance = 0.05 + (wide - 0.05) * Math.min(1, time / 0.5);
  // 하카의 마지막에는 눈을 부릅뜨고 고개를 턴다
  const glare = kind === 'haka' && time > 4.86 ? 0.13 * Math.sin((time - 4.86) * 14) * Math.max(0, 1 - (time - 4.86) / 0.9) : 0;
  return {
    hip: f.at(mix(a.sway ?? 0, b.sway ?? 0), mix(a.hip, b.hip) + hop, -0.02), spine: f.dir(0, 1, mix(a.lean, b.lean)), knees,
    feet: [f.at(-stance, ANKLE + lift(0), 0), f.at(stance, ANKLE + lift(1), 0)],
    hands: [hand(0), hand(1)],
    look: { yaw: yaw + mix(a.look?.[0] ?? 0, b.look?.[0] ?? 0) + glare, pitch: -0.02 + mix(a.look?.[1] ?? 0, b.look?.[1] ?? 0) },
  };
}
