import * as THREE from 'three';
import { toThree } from './coords.ts';
import type { Stand } from './bridge.ts';
import { ease, limb, skinMaterial, sleeveMaterial } from './shapes.ts';
import type { P3 } from './shapes.ts';

type Finger = readonly [P3, P3, P3, number];
/** 손 모양에서 큐가 얹히는 높이(m) */
const SEAT = { open: 0.036, high: 0.088 };

/** 내가 엎드렸을 때 보이는, 큐를 받치는 손. 왼손 모양이고 왼손으로 칠 때는 뒤집는다. 원점은 큐 바로 아래 바닥이고 -z가 치는 쪽이다. */
export class BridgeView {
  readonly group = new THREE.Group();
  private readonly shapes = { open: buildOpen(), high: buildHigh() };
  private readonly hand = new THREE.Group();
  /** 부드럽게 옮기는 자리 */
  private at: { hand: number; under: number } | null = null;
  /** 보이는 손과, 손을 바꿀 때 빠졌다 들어오는 정도 */
  private left = false;
  private inside = 1;

  constructor() {
    this.hand.add(this.shapes.open, this.shapes.high);
    this.group.add(this.hand);
    this.group.visible = false;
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
    this.shapes.open.visible = !high;
    this.shapes.high.visible = high;
    this.hand.position.copy(spot).add(new THREE.Vector3(0, (1 - ease(shown)) * 0.12, 0)).addScaledVector(toThree(-cos, -sin, 0), (1 - ease(shown)) * 0.3);
    this.hand.rotation.y = yaw - Math.PI / 2;
    this.hand.scale.set(this.left ? -1 : 1, Math.max(0.5, Math.min(1.8, seat / (high ? SEAT.high : SEAT.open))), 1);
    return true;
  }
}

function build(fingers: readonly Finger[], arm: (g: THREE.Group, skin: THREE.Material) => void): THREE.Group {
  const g = new THREE.Group(), inner = new THREE.Group(), skin = skinMaterial();
  for (const [a, b, c, r] of fingers) { limb(inner, a, b, r, skin); limb(inner, b, c, r * 0.88, skin); }
  arm(inner, skin);
  inner.position.x = -0.013; // 큐는 엄지와 검지 사이에 놓인다
  inner.traverse(o => { o.castShadow = true; });
  g.add(inner);
  return g;
}

/** 손바닥을 천에 붙이고 엄지를 세워 골을 만든다. */
const buildOpen = () => build([
  [[0, 0.024, 0.052], [0.009, 0.022, 0.012], [0.012, 0.007, -0.022], 0.0085],
  [[-0.019, 0.023, 0.048], [-0.018, 0.02, 0.002], [-0.015, 0.007, -0.036], 0.0088],
  [[-0.037, 0.021, 0.05], [-0.039, 0.016, 0.006], [-0.037, 0.007, -0.028], 0.0083],
  [[-0.053, 0.017, 0.058], [-0.061, 0.012, 0.024], [-0.064, 0.006, -0.004], 0.0072],
  [[0.006, 0.022, 0.1], [0.031, 0.024, 0.066], [0.027, 0.038, 0.036], 0.0095],
], (g, skin) => {
  limb(g, [-0.006, 0.02, 0.1], [-0.006, 0.02, 0.058], 0.019, skin);
  limb(g, [-0.028, 0.02, 0.1], [-0.032, 0.018, 0.056], 0.019, skin);
  limb(g, [-0.043, 0.017, 0.098], [-0.049, 0.015, 0.062], 0.015, skin);
  limb(g, [-0.022, 0.022, 0.11], [-0.048, 0.042, 0.2], 0.021, skin);
  limb(g, [-0.046, 0.04, 0.19], [-0.17, 0.13, 0.52], 0.034, sleeveMaterial());
});

/** 손끝만 천에 대고 손등을 높이 세운다. */
const buildHigh = () => build([
  [[0, 0.078, 0.04], [0.006, 0.055, 0.006], [0.01, 0.007, -0.01], 0.0085],
  [[-0.019, 0.08, 0.037], [-0.02, 0.056, -0.004], [-0.018, 0.007, -0.02], 0.0088],
  [[-0.037, 0.077, 0.04], [-0.043, 0.052, 0.004], [-0.043, 0.007, -0.01], 0.0083],
  [[-0.053, 0.07, 0.048], [-0.063, 0.046, 0.02], [-0.066, 0.007, 0.012], 0.0072],
  [[0.006, 0.072, 0.088], [0.032, 0.076, 0.056], [0.027, 0.09, 0.028], 0.0095],
], (g, skin) => {
  limb(g, [-0.006, 0.074, 0.088], [-0.006, 0.074, 0.046], 0.019, skin);
  limb(g, [-0.028, 0.074, 0.088], [-0.032, 0.073, 0.044], 0.019, skin);
  limb(g, [-0.043, 0.07, 0.088], [-0.049, 0.067, 0.05], 0.015, skin);
  limb(g, [-0.022, 0.076, 0.098], [-0.048, 0.1, 0.19], 0.021, skin);
  limb(g, [-0.046, 0.098, 0.18], [-0.17, 0.18, 0.5], 0.034, sleeveMaterial());
});
