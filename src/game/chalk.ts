import * as THREE from 'three';
import { ease, limb, skinMaterial, sleeveMaterial } from './shapes.ts';

/** 초크칠에 걸리는 시간(초)과 문지르는 횟수 */
export const CHALK_TIME = 2;
export const CHALK_STROKES = 5;
const DUST = 40;

/** 카메라 앞에서 왼손에 세운 큐의 팁을 오른손의 초크로 문지르는 모습. 좌표는 카메라 기준이다. */
export class ChalkView {
  readonly group = new THREE.Group();
  private readonly cue: THREE.Object3D;
  private readonly hand = buildHand();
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

  /** progress는 0에서 1. null이면 숨긴다. */
  update(progress: number | null, left = false): void {
    this.group.visible = progress !== null;
    if (progress === null) return;
    const shown = Math.min(ease(progress / 0.18), ease((1 - progress) / 0.16));
    this.group.position.set(-0.03, -0.02 - 0.42 * (1 - shown), -0.42);
    // 왼손잡이는 큐를 오른손에 세우고 왼손으로 문지른다
    this.group.scale.x = left ? -1 : 1;
    if (left) this.group.position.x = 0.03;

    // 문지르는 동안 손목을 좌우로 비틀고, 초크를 팁에 조금씩 눌렀다 뗀다
    const rub = Math.min(1, Math.max(0, (progress - 0.2) / 0.6)), wave = rub * CHALK_STROKES * Math.PI * 2;
    const active = rub > 0 && rub < 1 ? 1 : 0;
    this.hand.rotation.y = Math.sin(wave) * 0.55 * active;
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

/** 초크를 쥔 오른손. 팁이 원점이고 큐는 +y로 뻗으므로 초크는 -y 쪽에 있다. */
function buildHand(): THREE.Group {
  const g = new THREE.Group();
  const skin = skinMaterial();
  const block = new THREE.Mesh(new THREE.BoxGeometry(0.023, 0.02, 0.023), new THREE.MeshStandardMaterial({ color: '#2a6db0', roughness: 1 }));
  block.position.y = -0.009;
  g.add(block);
  // 엄지는 앞에서, 검지와 중지는 뒤와 위에서 초크를 잡는다
  limb(g, [0.004, -0.011, 0.018], [0.045, -0.014, 0.026], 0.0075, skin);
  limb(g, [0.045, -0.014, 0.026], [0.078, -0.02, 0.012], 0.0095, skin);
  limb(g, [0.002, -0.012, -0.018], [0.036, -0.026, -0.024], 0.0068, skin);
  limb(g, [0.036, -0.026, -0.024], [0.074, -0.026, -0.012], 0.008, skin);
  limb(g, [0.008, -0.025, -0.004], [0.038, -0.04, -0.008], 0.0066, skin);
  limb(g, [0.038, -0.04, -0.008], [0.076, -0.034, 0], 0.008, skin);
  // 손바닥, 손목, 소매
  limb(g, [0.078, -0.022, 0.002], [0.108, -0.012, 0.008], 0.021, skin);
  limb(g, [0.108, -0.012, 0.008], [0.168, 0.045, 0.033], 0.018, skin);
  limb(g, [0.165, 0.03, 0.032], [0.4, 0.75, 0.2], 0.03, sleeveMaterial());
  return g;
}
