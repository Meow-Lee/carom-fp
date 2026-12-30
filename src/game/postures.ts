import * as THREE from 'three';
import type { Hand, Posture } from './people.ts';
import { ease } from './shapes.ts';

/** 한 사람을 기준으로 한 자리와 방향. 오른쪽, 위, 앞 순서이고 자리는 키에 대한 비율이다. */
export interface Frame {
  at(right: number, up: number, front: number): THREE.Vector3;
  dir(right: number, up: number, front: number): THREE.Vector3;
}

/** x, z는 발의 자리(three), yaw는 물리와 같은 방향, up은 발이 바닥에서 뜬 높이(m) */
export function frame(x: number, z: number, yaw: number, height: number, up = 0): Frame {
  const front = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)), right = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const mix = (r: number, u: number, f: number) => new THREE.Vector3(0, u, 0).addScaledVector(right, r).addScaledVector(front, f);
  return { at: (r, u, f) => mix(r, u, f).multiplyScalar(height).add(new THREE.Vector3(x, up, z)), dir: (r, u, f) => mix(r, u, f).normalize() };
}

/** 발뼈의 높이(키에 대한 비율) */
export const ANKLE = 0.012;

/** 긴 의자에 앉기. seat는 앉는 면의 높이(키에 대한 비율) */
export function sit(f: Frame, seat: number, time: number): Posture {
  const lean = 0.12 + 0.02 * Math.sin(time * 1.3);
  return {
    hip: f.at(0, seat + 0.05, 0), spine: f.dir(0, 1, lean), knees: 0.25,
    feet: [f.at(-0.09, ANKLE, 0.27), f.at(0.09, ANKLE, 0.27)],
    hands: [{ at: f.at(-0.09, seat + 0.125, 0.2), dir: f.dir(0.2, -0.25, 1), palm: f.dir(0, -1, 0) }, { at: f.at(0.09, seat + 0.125, 0.2), dir: f.dir(-0.2, -0.25, 1), palm: f.dir(0, -1, 0) }],
  };
}

/** 손뼉. 손만 움직이므로 앉아서도 쓴다. chest는 가슴 높이 */
export function clap(f: Frame, chest: number, time: number): Posture {
  const gap = 0.018 + 0.075 * Math.abs(Math.sin(time * 11));
  const hand = (s: number): Hand => ({ at: f.at(s * gap, chest, 0.2), dir: f.dir(-s * 0.15, 0.75, 0.6), palm: f.dir(-s, 0, 0) });
  return { hands: [hand(-1), hand(1)] };
}

/** 배를 잡고 웃기 */
export function laugh(f: Frame, chest: number, time: number): Posture {
  const shake = 0.012 * Math.sin(time * 26);
  const hand = (s: number): Hand => ({ at: f.at(s * ANKLE, chest - 0.14 + shake, 0.115), dir: f.dir(-s, 0.1, 0.25), palm: f.dir(0, 0, -1) });
  return { spine: f.dir(0, 1, 0.22 + shake * 3), hands: [hand(-1), hand(1)] };
}

/** 두 팔을 들고 환호하기 */
export function cheer(f: Frame, chest: number, time: number): Posture {
  const pump = 0.05 * Math.sin(time * 13);
  const hand = (s: number): Hand => ({ at: f.at(s * 0.19, chest + 0.36 + pump * s, 0.06), dir: f.dir(s * 0.1, 1, 0), palm: f.dir(0, 0, 1), fist: true });
  return { hands: [hand(-1), hand(1)] };
}

/** 테이블 가에 손을 짚고 몸을 숙여 분다. rail은 손을 짚는 높이(m), t는 부는 정도 0~1 */
export function blow(f: Frame, rail: number, height: number, t: number, time: number): Posture {
  const up = rail / height + 0.015, k = ease(t), puff = k * 0.006 * Math.sin(time * 40);
  const hand = (s: number): Hand => ({ at: f.at(s * 0.17, up, 0.2), dir: f.dir(s * 0.25, 0, 1), palm: f.dir(0, -1, 0) });
  return {
    hip: f.at(0, 0.455, -0.06 * k), spine: f.dir(0, 1 - 0.35 * k, 0.35 + 0.65 * k + puff), feet: [f.at(-0.1, ANKLE, -0.06), f.at(0.1, ANKLE, -0.12)],
    hands: [hand(-1), hand(1)],
  };
}
