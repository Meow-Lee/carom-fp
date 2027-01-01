import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { TABLE_EDGE, TABLE_HEIGHT } from './player.ts';
import type { Pose } from './player.ts';
import { widen } from './shapes.ts';

// 위에서 내려다보는 시점. 테이블의 긴 쪽을 늘 가로로 놓고, 점수와 버튼 사이의 빈 곳에 맞춘다.

/** 화면의 크기와, 글자와 버튼이 차지하는 가장자리(px) */
export interface Frame { w: number; h: number; top: number; right: number; bottom: number; left: number }

/** 이 높이(m) 위는 그리지 않는다. 테이블 위의 등과 천장이 가리지 않게 한다 */
const CUT = 1.95;
const FOV = 30;
/** 나무틀 바깥으로 더 보이는 너비(m) */
const MARGIN = 0.03;

/** 세로로 든 휴대폰에서는 아래쪽에 조작이 모이므로 테이블을 위로 올린다. */
export function frameOf(w: number, h: number, touch: boolean): Frame {
  if (!touch) return { w, h, top: 96, right: 20, bottom: 76, left: 20 };
  return w < h ? { w, h, top: 150, right: 6, bottom: 322, left: 6 } : { w, h, top: 50, right: 112, bottom: 126, left: 12 };
}

/** 1m가 화면에서 몇 px인지. 작은 화면에서도 테이블이 사라지지 않게 한다 */
const scaleOf = ({ length, width }: Table, f: Frame) => Math.max(40, Math.min((f.w - f.left - f.right) / (length + 2 * (TABLE_EDGE + MARGIN)), (f.h - f.top - f.bottom) / (width + 2 * (TABLE_EDGE + MARGIN))));

/** 화면에서 (x, y)px만큼 오른쪽과 위로 간 것이 바닥에서는 어디로 간 것인지. yaw는 화면의 위쪽이 가리키는 방향 */
const across = (x: number, y: number, yaw: number): Point => ({ x: Math.sin(yaw) * x + Math.cos(yaw) * y, y: -Math.cos(yaw) * x + Math.sin(yaw) * y });

/** 보던 쪽이 화면의 위가 되게 고른다. 그래야 내려다봐도 왼쪽과 오른쪽이 뒤집히지 않는다. */
export const topYaw = (facing: number) => Math.sin(facing) >= 0 ? Math.PI / 2 : -Math.PI / 2;

export function topPose(table: Table, f: Frame, yaw: number): Pose {
  const scale = scaleOf(table, f), rise = f.h / (2 * scale * Math.tan(widen(FOV, f.w / f.h) * Math.PI / 360)), z = TABLE_HEIGHT + rise;
  // 테이블의 가운데가 빈 곳의 가운데에 오게 카메라를 반대로 옮긴다
  return { ...across((f.right - f.left) / 2 / scale, (f.top - f.bottom) / 2 / scale, yaw), z, yaw, pitch: -Math.PI / 2, fov: FOV, near: z - CUT };
}

/** 내려다볼 때 화면의 이 자리가 테이블의 어디인지 */
export function spotAt(table: Table, f: Frame, yaw: number, x: number, y: number): Point {
  const scale = scaleOf(table, f), eye = topPose(table, f, yaw), to = across((x - f.w / 2) / scale, (f.h / 2 - y) / scale, yaw);
  return { x: eye.x + to.x, y: eye.y + to.y };
}

/** 내려다보며 밀면 겨냥선의 끝이 미는 쪽으로 간다. 미는 방향 가운데 겨냥을 오른쪽으로 돌리는 만큼(px)을 준다. */
export function pushAcross(dx: number, dy: number, aim: number, yaw: number): number {
  return dx * Math.cos(aim - yaw) - dy * Math.sin(aim - yaw);
}
