import * as THREE from 'three';
import type { Arm, ArmModel, Grip, Tint } from './arm.ts';
import { ease } from './shapes.ts';
import { paintTip } from './tip.ts';

/** 초크칠에 걸리는 시간(초)과 문지르는 횟수 */
export const CHALK_TIME = 2;
export const CHALK_STROKES = 3;

/** 손목을 비튼 횟수. 비트는 쪽이 바뀔 때마다 하나씩 는다. 첫 번과 마지막 번은 반만 비튼다 */
export const CHALK_TURNS = CHALK_STROKES * 2 + 1;
export function chalkTurns(time: number): number {
  const rub = Math.min(1, (time / CHALK_TIME - 0.2) / 0.6);
  return rub <= 0 ? 0 : Math.floor(rub * CHALK_STROKES * 2 + 0.5) + 1;
}
const DUST = 40;
/** 손을 큐 둘레로 돌려, 손가락이 왼쪽을 향하고 팔이 오른쪽 아래에서 올라오게 하는 각도 */
const FACING = 1.3;

/** 카메라 앞에서 왼손에 세운 큐의 팁을 오른손의 초크로 문지르는 모습. 좌표는 카메라 기준이다. */
export class ChalkView {
  readonly group = new THREE.Group();
  private readonly cue: THREE.Object3D;
  private readonly hand = new THREE.Group().add(buildBlock());
  private arm: Arm | null = null;
  private tint: Tint | null = null;
  private readonly dust: THREE.Points;
  private readonly seeds = Array.from({ length: DUST }, (_, i) => ({ born: 0.22 + 0.55 * i / DUST, x: Math.sin(i * 12.9), z: Math.cos(i * 7.7), fall: 0.6 + (i * 37 % 10) / 14 }));

  /** cue는 원점이 팁이고 +y가 손잡이 쪽인 모형 */
  constructor(cue: THREE.Object3D) {
    this.cue = cue;
    cue.traverse(o => { o.castShadow = false; });
    const pivot = new THREE.Group();
    pivot.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(0.28, -1, 0.3).normalize());
    pivot.scale.setScalar(1.25);
    pivot.add(cue, this.hand);
    this.dust = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(DUST * 3), 3)),
      new THREE.PointsMaterial({ color: '#6fb1ea', size: 0.0035, transparent: true, opacity: 0.75, depthWrite: false }),
    );
    this.dust.frustumCulled = false;
    this.group.add(pivot, this.dust);
    this.group.visible = false;
  }

  /** 내 모습에 맞는 손을 붙인다. */
  wear(model: ArmModel, tint: Tint): void {
    if (!this.arm) this.hand.add((this.arm = model.build(GRIP)).group);
    this.tint = tint;
  }

  /** progress는 0에서 1. null이면 숨긴다. */
  update(progress: number | null, left = false, faded = 0): void {
    this.group.visible = progress !== null;
    if (progress === null) return;
    if (this.tint) this.arm!.wear(this.tint, left);
    const shown = Math.min(ease(progress / 0.18), ease((1 - progress) / 0.16));
    this.group.position.set(-0.03, -0.02 - 0.42 * (1 - shown), -0.42);
    // 왼손잡이는 큐를 오른손에 세우고 왼손으로 문지른다
    this.group.scale.x = left ? -1 : 1;
    if (left) this.group.position.x = 0.03;

    // 문지르는 동안 손목을 좌우로 비틀고, 초크를 팁에 조금씩 눌렀다 뗀다
    const rub = Math.min(1, Math.max(0, (progress - 0.2) / 0.6)), wave = rub * CHALK_STROKES * Math.PI * 2;
    paintTip(this.cue, faded * (1 - rub));
    const active = rub > 0 && rub < 1 ? 1 : 0;
    this.hand.rotation.y = FACING + Math.sin(wave) * 0.55 * active;
    this.hand.position.set(Math.cos(wave) * 0.002 * active, -0.0015 * active * (1 + Math.cos(wave)) / 2 - 0.05 * (1 - ease((progress - 0.08) / 0.12)), Math.sin(wave) * 0.002 * active);
    this.cue.rotation.y = -rub * 1.5;

    const at = this.dust.geometry.getAttribute('position');
    this.seeds.forEach((s, i) => {
      const age = progress - s.born;
      // 아직 없거나 사라진 가루는 화면 밖으로 치운다
      if (age < 0 || age > 0.2) at.setXYZ(i, 0, -10, 0);
      else at.setXYZ(i, s.x * (0.012 + age * 0.12), 0.012 - age * age * 4 * s.fall, s.z * (0.012 + age * 0.1));
    });
    at.needsUpdate = true;
  }
}

/** 초크를 쥔 오른손. 팁이 원점이고 큐는 +y로 뻗으므로 초크는 -y 쪽에 있다. 손가락은 -x로 뻗고 손등은 -y, 엄지는 -z 쪽이다. */
const GRIP: Grip = {
  fingers: [
    // 검지는 초크를 넘어가 먼 쪽 면을, 중지는 뒷면을 누른다
    [[0.056, -0.044, -0.012], [0.02, -0.052, -0.01], [-0.008, -0.04, -0.005], [-0.0185, -0.014, -0.001]],
    [[0.058, -0.046, 0.008], [0.022, -0.053, 0.016], [-0.001, -0.037, 0.0215], [-0.003, -0.012, 0.0195]],
    // 약지와 새끼손가락은 초크에 닿지 않고 손바닥 쪽으로 만다
    [[0.06, -0.043, 0.027], [0.028, -0.045, 0.038], [0.013, -0.024, 0.04], [0.027, -0.007, 0.036]],
    [[0.064, -0.038, 0.044], [0.038, -0.037, 0.055], [0.026, -0.02, 0.056], [0.038, -0.006, 0.05]],
    // 엄지는 앞면을 누른다
    [[0.092, -0.03, -0.02], [0.056, -0.024, -0.036], [0.026, -0.015, -0.0305], [0.003, -0.01, -0.0205]],
  ],
  wrist: [0.118, -0.026, 0.004], elbow: [0.4, 0.5, -0.16], hold: [0, 1, 4],
};

function buildBlock(): THREE.Mesh {
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.02, 0.023), new THREE.MeshStandardMaterial({ color: '#2a6db0', roughness: 1 }));
  block.position.y = -0.009;
  return block;
}
