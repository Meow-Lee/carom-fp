import * as THREE from 'three';

/** 큐 모형에서 초크가 묻는 끝부분의 이름 */
export const TIP = 'tip';
// 조명 아래에서는 훨씬 밝아 보이므로 짙게 둔다. 눈에 보이는 밝기로 고르게 섞으려고 화면의 색(sRGB) 값으로 둔다
const FRESH = new THREE.Color('#0b3f94').convertLinearToSRGB(), BARE = new THREE.Color('#918c86').convertLinearToSRGB();
const mixed = new THREE.Color();

/** 초크가 옅어진 정도 0~1을 색으로. 갓 칠한 파란색에서 가죽이 드러난 옅은 회색이 된다. */
const mix = (faded: number) => mixed.lerpColors(FRESH, BARE, faded).convertSRGBToLinear();
export const tipColor = (faded: number): string => `#${mix(faded).getHexString()}`;

export function paintTip(cue: THREE.Object3D, faded: number): void {
  const tip = cue.getObjectByName(TIP) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  tip.material.color.copy(mix(faded));
}
