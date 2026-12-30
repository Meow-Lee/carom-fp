import * as THREE from 'three';

export type P3 = [number, number, number];

/** from에서 to까지 이어진 둥근 막대. 손가락과 팔을 만드는 데 쓴다. */
export function limb(to: THREE.Object3D, start: P3, end: P3, radius: number, material: THREE.Material): void {
  const a = new THREE.Vector3(...start), b = new THREE.Vector3(...end), dir = b.clone().sub(a);
  const m = new THREE.Mesh(new THREE.CapsuleGeometry(radius, dir.length(), 6, 14), material);
  m.position.copy(a).addScaledVector(dir, 0.5);
  m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
  to.add(m);
}

export const skinMaterial = () => new THREE.MeshStandardMaterial({ color: '#d9a07c', roughness: 0.7 });
export const sleeveMaterial = () => new THREE.MeshStandardMaterial({ color: '#23303c', roughness: 0.9 });

export const ease = (t: number) => { const k = Math.min(1, Math.max(0, t)); return k * k * (3 - 2 * k); };

/** 세로 화면은 좌우가 좁아 테이블이 잘리므로 위아래 시야를 넓힌다. 너무 넓히면 가운데가 작아져 겨냥하기 어렵다. */
export function widen(fov: number, aspect: number): number {
  if (aspect >= 1) return fov;
  return 2 * Math.atan(Math.tan(fov * Math.PI / 360) * Math.min(1.6, aspect ** -0.75)) * 180 / Math.PI;
}
