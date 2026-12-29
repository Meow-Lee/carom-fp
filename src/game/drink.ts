import * as THREE from 'three';
import type { Drink } from '../../shared/fatigue.ts';
import { ease, limb, skinMaterial, sleeveMaterial } from './shapes.ts';

/** 마시는 데 걸리는 시간(초)과, 그중 뚜껑을 따는 때와 삼키는 때(0~1) */
export const DRINK_TIME = 2.5;
export const OPEN_AT = 0.2;
export const GULPS = [0.45, 0.58, 0.71] as const;

/** 원점이 바닥이고 +y가 입구인 캔과 병 */
export function buildDrink(kind: Drink): THREE.Group {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, y: number, color: string, metalness = 0, opacity = 1) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, metalness, roughness: 0.3, transparent: opacity < 1, opacity }));
    m.position.y = y;
    g.add(m);
  };
  if (kind === 'soda') {
    add(new THREE.CylinderGeometry(0.033, 0.033, 0.1, 24), 0.057, '#e2622a');
    add(new THREE.CylinderGeometry(0.0335, 0.0335, 0.03, 24), 0.06, '#f6f1e4');
    add(new THREE.CylinderGeometry(0.027, 0.033, 0.008, 24), 0.111, '#c9ced2', 0.7);
    add(new THREE.CylinderGeometry(0.033, 0.026, 0.007, 24), 0.0035, '#c9ced2', 0.7);
  } else {
    add(new THREE.CylinderGeometry(0.031, 0.031, 0.13, 24), 0.065, '#5b2f10', 0, 0.92);
    add(new THREE.CylinderGeometry(0.0315, 0.0315, 0.055, 24), 0.065, '#efe2b8');
    add(new THREE.CylinderGeometry(0.013, 0.031, 0.04, 24), 0.15, '#5b2f10', 0, 0.92);
    add(new THREE.CylinderGeometry(0.012, 0.013, 0.05, 24), 0.195, '#5b2f10', 0, 0.92);
  }
  return g;
}

/** 카메라 앞에서 마시는 모습. 좌표는 카메라 기준이다. */
export class DrinkView {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private readonly cans: Record<Drink, THREE.Group> = { soda: buildDrink('soda'), beer: buildDrink('beer') };

  constructor() {
    const skin = skinMaterial(), hand = new THREE.Group();
    // 오른손이 뒤에서 감싸 쥔다. 엄지는 앞에 보인다
    for (const [i, y] of [0.028, 0.045, 0.062, 0.079].entries()) {
      limb(hand, [0.036, y, -0.02], [-0.004, y, -0.043], 0.0085, skin);
      limb(hand, [-0.004, y, -0.043], [-0.034, y + 0.002, -0.022 + i * 0.001], 0.0078, skin);
    }
    limb(hand, [0.045, 0.05, 0.004], [0.022, 0.078, 0.036], 0.0095, skin);
    limb(hand, [0.022, 0.078, 0.036], [-0.004, 0.086, 0.041], 0.0085, skin);
    limb(hand, [0.046, 0.036, -0.012], [0.05, 0.072, -0.012], 0.017, skin);
    limb(hand, [0.056, 0.045, -0.006], [0.11, 0.0, 0.03], 0.021, skin);
    limb(hand, [0.1, 0.008, 0.024], [0.36, -0.26, 0.2], 0.034, sleeveMaterial());
    this.pivot.add(this.cans.soda, this.cans.beer, hand);
    this.group.add(this.pivot);
    this.group.visible = false;
  }

  /** progress는 0에서 1. kind가 null이면 숨긴다. */
  update(kind: Drink | null, progress: number): void {
    this.group.visible = kind !== null;
    if (!kind) return;
    this.cans.soda.visible = kind === 'soda';
    this.cans.beer.visible = kind === 'beer';
    const up = Math.min(ease(progress / 0.14), ease((1 - progress) / 0.12));
    const sip = Math.min(ease((progress - 0.28) / 0.12), ease((0.88 - progress) / 0.1));
    const gulp = sip * 0.05 * Math.sin(progress * 50);
    // 입은 화면 아래쪽 가운데 바로 앞이다
    this.pivot.position.set(0.09 - 0.085 * sip, -0.17 - 0.3 * (1 - up) + 0.085 * sip, -0.36 + 0.13 * sip);
    this.pivot.rotation.set(0.15 + 1.25 * sip + gulp, 0, -0.08 * (1 - sip));
  }
}
