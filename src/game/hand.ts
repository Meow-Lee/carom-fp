import * as THREE from 'three';
import { toThree } from './coords.ts';
import type { Stand } from './bridge.ts';
import type { Arm, ArmModel, Finger, Grip, Tint } from './arm.ts';
import { ease } from './shapes.ts';
import type { P3 } from './shapes.ts';

type Finger3 = readonly [P3, P3, P3];
/** 손 모양에서 큐가 얹히는 높이(m) */
const SEAT = { open: 0.036, high: 0.088 };

/** 내가 엎드렸을 때 보이는, 큐를 받치는 손. 보통은 왼손이고, 왼손으로 칠 때는 오른손이다. 원점은 큐 바로 아래 바닥이고 -z가 치는 쪽이다. */
export class BridgeView {
  readonly group = new THREE.Group();
  private arms: Record<'open' | 'high', Arm> | null = null;
  private tint: Tint | null = null;
  private readonly hand = new THREE.Group();
  /** 부드럽게 옮기는 자리 */
  private at: { hand: number; under: number } | null = null;
  /** 보이는 손과, 손을 바꿀 때 빠졌다 들어오는 정도 */
  private left = false;
  private inside = 1;

  constructor() {
    this.group.add(this.hand);
    this.group.visible = false;
  }

  /** 내 모습에 맞는 손을 붙인다. */
  wear(model: ArmModel, tint: Tint): void {
    if (!this.arms) { this.arms = { open: model.build(OPEN).shadows(), high: model.build(HIGH).shadows() }; this.hand.add(this.arms.open.group, this.arms.high.group); }
    this.tint = tint;
  }

  /** shown은 손이 자리로 들어온 정도 0~1. height는 천에서 큐 중심까지의 높이를 거리로 구하는 식이다. */
  update(s: Stand | null, ball: { x: number; y: number }, yaw: number, height: (back: number) => number, table: number, shown: number, dt: number): boolean {
    this.group.visible = s !== null && shown > 0;
    if (!s || !this.group.visible) { this.at = null; this.inside = 1; this.left = !!s?.left; return false; }
    this.inside = Math.max(0, Math.min(1, this.inside + (this.left === s.left ? dt : -dt) / 0.16));
    if (this.inside === 0) this.left = s.left;
    shown *= ease(this.inside);
    const k = this.at ? 1 - Math.exp(-dt * 12) : 1, from = this.at ?? s;
    const at = this.at = { hand: from.hand + (s.hand - from.hand) * k, under: from.under + (s.under - from.under) * k };
    const cos = Math.cos(yaw), sin = Math.sin(yaw), high = s.bridge === 'high';
    const spot = toThree(ball.x - cos * at.hand, ball.y - sin * at.hand, at.under);
    const seat = Math.max(0.012, table + height(at.hand) - at.under - 0.008);
    if (this.arms) for (const [name, arm] of Object.entries(this.arms)) { arm.group.visible = (name === 'high') === high; arm.wear(this.tint!, !this.left); }
    this.hand.position.copy(spot).add(new THREE.Vector3(0, (1 - ease(shown)) * 0.12, 0)).addScaledVector(toThree(-cos, -sin, 0), (1 - ease(shown)) * 0.3);
    this.hand.rotation.y = yaw - Math.PI / 2;
    this.hand.scale.set(this.left ? 1 : -1, Math.max(0.5, Math.min(1.8, seat / (high ? SEAT.high : SEAT.open))), 1);
    return true;
  }
}

/** 왼손으로 적은 자리를 오른손으로 뒤집고, 끝의 두 마디를 살짝 굽힌다. 큐는 엄지와 검지 사이에 놓인다. */
const right = ([x, y, z]: P3): P3 => [0.013 - x, y, z];
const grip = (fingers: readonly Finger3[], wrist: P3, elbow: P3): Grip => ({
  fingers: fingers.map(([a, b, c]): Finger => [right(a), right(b), right([(b[0] + c[0]) / 2, (b[1] + c[1]) / 2 + 0.002, (b[2] + c[2]) / 2]), right(c)]),
  wrist: right(wrist), elbow: right(elbow), hold: [0, 1, 2, 3],
});

/** 손바닥을 천에 붙이고 엄지를 세워 골을 만든다. */
const OPEN = grip([
  [[0, 0.024, 0.052], [0.009, 0.022, 0.012], [0.012, 0.007, -0.022]],
  [[-0.019, 0.023, 0.048], [-0.018, 0.02, 0.002], [-0.015, 0.007, -0.036]],
  [[-0.037, 0.021, 0.05], [-0.039, 0.016, 0.006], [-0.037, 0.007, -0.028]],
  [[-0.053, 0.017, 0.058], [-0.061, 0.012, 0.024], [-0.064, 0.006, -0.004]],
  [[0.006, 0.022, 0.1], [0.031, 0.024, 0.066], [0.027, 0.038, 0.036]],
], [-0.03, 0.022, 0.13], [-0.17, 0.13, 0.52]);

/** 손끝만 천에 대고 손등을 높이 세운다. */
const HIGH = grip([
  [[0, 0.078, 0.04], [0.006, 0.055, 0.006], [0.01, 0.007, -0.01]],
  [[-0.019, 0.08, 0.037], [-0.02, 0.056, -0.004], [-0.018, 0.007, -0.02]],
  [[-0.037, 0.077, 0.04], [-0.043, 0.052, 0.004], [-0.043, 0.007, -0.01]],
  [[-0.053, 0.07, 0.048], [-0.063, 0.046, 0.02], [-0.066, 0.007, 0.012]],
  [[0.006, 0.072, 0.088], [0.032, 0.076, 0.056], [0.027, 0.09, 0.028]],
], [-0.03, 0.076, 0.12], [-0.17, 0.18, 0.5]);
