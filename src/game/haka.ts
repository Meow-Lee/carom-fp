import { TAUNT } from '../../shared/protocol.ts';
import type { Hand, Posture } from './people.ts';
import { ANKLE } from './postures.ts';
import type { Frame } from './postures.ts';

/**
 * 하카에서 분위기만 빌려 새로 만든 도발 춤이다. 실제 하카의 동작 순서나 가사는 옮기지 않았다.
 * 시간만으로 정해지므로 추는 사람과 보는 사람의 화면이 같다.
 */
export const HAKA_TIME = TAUNT.time;

type Spot = readonly [right: number, up: number, front: number];
interface Key { t: number; hip: number; lean: number; left: Spot; right: Spot; lift?: readonly [number, number]; open?: boolean }

const both = (r: number, u: number, f: number): { left: Spot; right: Spot } => ({ left: [-r, u, f], right: [r, u, f] });
const THIGH = both(0.16, 0.375, 0.17), RAISED = both(0.24, 0.6, 0.24), OUT = both(0.36, 0.68, 0.12), LOW = both(0.4, 0.5, 0.2);

const KEYS: readonly Key[] = [
  { t: 0, hip: 0.475, lean: 0.02, ...both(0.19, 0.44, 0.04) },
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
  { t: 2.8, hip: 0.345, lean: 0.36, ...both(0.13, 0.64, 0.44), open: true },
  { t: 3.35, hip: 0.345, lean: 0.36, ...both(0.13, 0.64, 0.44), open: true },
  { t: 3.62, hip: 0.395, lean: 0.18, ...RAISED, lift: [0, 0.17] },
  { t: 3.8, hip: 0.335, lean: 0.3, ...THIGH },
  { t: 4.1, hip: 0.395, lean: 0.18, ...RAISED, lift: [0.17, 0] },
  { t: 4.28, hip: 0.335, lean: 0.3, ...THIGH },
  { t: 4.62, hip: 0.445, lean: -0.04, ...both(0.2, 1.08, 0.06) },
  { t: 4.86, hip: 0.315, lean: 0.42, ...LOW, open: true },
  { t: HAKA_TIME, hip: 0.315, lean: 0.42, ...LOW, open: true },
];

/** 소리가 나는 때 */
export const HAKA_BEATS: readonly { t: number; sound: 'stomp' | 'slap' | 'shout' }[] = [
  { t: 0.5, sound: 'shout' },
  { t: 1.02, sound: 'stomp' }, { t: 1.02, sound: 'slap' }, { t: 1.5, sound: 'stomp' }, { t: 1.5, sound: 'slap' },
  { t: 1.92, sound: 'slap' }, { t: 2.32, sound: 'slap' }, { t: 2.8, sound: 'shout' },
  { t: 3.8, sound: 'stomp' }, { t: 3.8, sound: 'slap' }, { t: 4.28, sound: 'stomp' }, { t: 4.28, sound: 'slap' },
  { t: 4.86, sound: 'stomp' }, { t: 4.86, sound: 'shout' },
];

/** f는 추는 사람, yaw는 노려볼 방향 */
export function haka(f: Frame, yaw: number, time: number): Posture {
  const next = Math.max(1, KEYS.findIndex(k => k.t >= time)), b = KEYS[next === 0 ? 1 : next] ?? KEYS[KEYS.length - 1], a = KEYS[KEYS.indexOf(b) - 1];
  const raw = Math.min(1, Math.max(0, (time - a.t) / (b.t - a.t)));
  // 내려칠 때 점점 빨라져 박자에 딱 멈춘다
  const k = raw * raw * (2.2 - 1.2 * raw);
  const mix = (p: number, q: number) => p + (q - p) * k;
  const tremble = a.open && b.open ? 0.007 * Math.sin(time * 48) : 0;
  const hand = (side: 'left' | 'right', s: number): Hand => {
    const at = f.at(mix(a[side][0], b[side][0]), mix(a[side][1], b[side][1]) + tremble * s, mix(a[side][2], b[side][2]));
    if (b.open) return { at, dir: f.dir(s * 0.15, 0.1, 1), palm: f.dir(0, -1, 0) };
    if (b[side] === THIGH[side]) return { at, dir: f.dir(-s * 0.2, -0.5, 1), palm: f.dir(0, -1, -0.4) };
    return { at, dir: f.dir(-s * 0.4, 0.8, 0.5), fist: true };
  };
  const lift = (i: 0 | 1) => mix(a.lift?.[i] ?? 0, b.lift?.[i] ?? 0), wide = 0.05 + 0.13 * Math.min(1, time / 0.5);
  const glare = time > 4.86 ? 0.13 * Math.sin((time - 4.86) * 14) * Math.max(0, 1 - (time - 4.86) / 0.9) : 0;
  return {
    hip: f.at(0, mix(a.hip, b.hip), -0.02), spine: f.dir(0, 1, mix(a.lean, b.lean)), knees: 0.75,
    feet: [f.at(-wide, ANKLE + lift(0), 0), f.at(wide, ANKLE + lift(1), 0)],
    hands: [hand('left', -1), hand('right', 1)],
    look: { yaw: yaw + glare, pitch: -0.02 },
  };
}
