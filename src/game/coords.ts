import { Vector3 } from 'three';

/** 물리 좌표(z가 위)를 three 좌표(y가 위)로 바꾼다. 회전 벡터에도 그대로 쓴다. */
export const toThree = (x: number, y: number, z: number, out = new Vector3()) => out.set(x, z, -y);
