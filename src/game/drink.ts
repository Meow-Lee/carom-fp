import * as THREE from 'three';
import type { Arm, ArmModel, Finger, Grip, Tint } from './arm.ts';
import { ease } from './shapes.ts';

/** 마시는 데 걸리는 시간(초)과, 그중 뚜껑을 따는 때와 삼키는 때(0~1) */
export const DRINK_TIME = 2.5;
export const OPEN_AT = 0.2;
export const GULPS = [0.45, 0.58, 0.71] as const;

/** 원점이 바닥이고 +y가 입구인 맥주병 */
export function buildBeer(): THREE.Group {
  const g = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, y: number, color: string, opacity = 1) => {
    const m = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ color, roughness: 0.3, transparent: opacity < 1, opacity }));
    m.position.y = y;
    g.add(m);
  };
  add(new THREE.CylinderGeometry(0.031, 0.031, 0.13, 24), 0.065, '#5b2f10', 0.92);
  add(new THREE.CylinderGeometry(0.0315, 0.0315, 0.055, 24), 0.065, '#efe2b8');
  add(new THREE.CylinderGeometry(0.013, 0.031, 0.04, 24), 0.15, '#5b2f10', 0.92);
  add(new THREE.CylinderGeometry(0.012, 0.013, 0.05, 24), 0.195, '#5b2f10', 0.92);
  return g;
}

/** 구경꾼의 휴대폰. 화면이 +z를 보고, 아래쪽을 쥔다 */
export function buildPhone(): THREE.Group {
  const g = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(0.074, 0.15, 0.008), new THREE.MeshLambertMaterial({ color: '#1c1d22' })), screen = new THREE.Mesh(new THREE.PlaneGeometry(0.067, 0.14), new THREE.MeshBasicMaterial({ color: '#b9d4f2' }));
  screen.position.z = 0.0045;
  g.add(body, screen);
  return g;
}

/** 오른손이 뒤에서 병을 감싸 쥔다. 엄지는 앞에 보인다. */
const GRIP: Grip = {
  fingers: [
    ...[0.084, 0.064, 0.045, 0.028].map((y): Finger => [[0.046, y, -0.022], [0.022, y, -0.044], [-0.002, y, -0.044], [-0.02, y + 0.001, -0.036]]),
    [[0.07, 0.05, 0.004], [0.046, 0.064, 0.026], [0.022, 0.078, 0.036], [-0.004, 0.086, 0.041]],
  ],
  wrist: [0.1, 0.03, 0.01], elbow: [0.36, -0.26, 0.2], hold: [0, 1, 2, 3, 4],
};

/** 카메라 앞에서 마시는 모습. 좌표는 카메라 기준이다. */
export class DrinkView {
  readonly group = new THREE.Group();
  private readonly pivot = new THREE.Group();
  private arm: Arm | null = null;

  constructor() {
    this.pivot.add(buildBeer());
    this.group.add(this.pivot);
    this.group.visible = false;
  }

  /** 내 모습에 맞는 손을 붙인다. */
  wear(model: ArmModel, tint: Tint): void {
    if (!this.arm) this.pivot.add((this.arm = model.build(GRIP)).group);
    this.arm.wear(tint, false);
  }

  /** progress는 0에서 1. null이면 숨긴다. */
  update(progress: number | null): void {
    this.group.visible = progress !== null;
    if (progress === null) return;
    const up = Math.min(ease(progress / 0.14), ease((1 - progress) / 0.12));
    const sip = Math.min(ease((progress - 0.28) / 0.12), ease((0.88 - progress) / 0.1));
    const gulp = sip * 0.05 * Math.sin(progress * 50);
    // 입은 화면 아래쪽 가운데 바로 앞이다
    this.pivot.position.set(0.09 - 0.085 * sip, -0.17 - 0.3 * (1 - up) + 0.085 * sip, -0.36 + 0.13 * sip);
    this.pivot.rotation.set(0.15 + 1.25 * sip + gulp, 0, -0.08 * (1 - sip));
  }
}
