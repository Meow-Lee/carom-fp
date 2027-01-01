import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { HEIGHT_RANGE } from '../../shared/protocol.ts';
import type { Body } from '../../shared/protocol.ts';

// 좌표는 물리와 같다: x, y는 바닥 평면, z는 높이. yaw는 +x에서 반시계 방향, 단위는 m와 라디안.

/** 플레이어의 키(cm) */
export const HEIGHT = { ...HEIGHT_RANGE, initial: 170 };
/** 바닥에서 천까지 */
export const TABLE_HEIGHT = 0.77;
/** 쿠션 날에서 테이블 바깥 모서리까지 */
export const TABLE_EDGE = 0.15;
export const ROOM = { length: 9, width: 7, height: 3 };

/** 벽 쪽 냉장고: 가운데 자리와 가로, 깊이 */
export const FRIDGE = { x: 2.3, y: ROOM.width / 2 - 0.33, w: 0.7, d: 0.62 };
/** 냉장고 앞에서 음료를 꺼낼 수 있는지 */
export const atFridge = (p: Point) => Math.abs(p.x - FRIDGE.x) < 0.85 && FRIDGE.y - p.y < 1.4;

/** 벽 쪽 긴 의자. h는 앉는 면의 높이 */
export const BENCH: Block & { h: number } = { x: 0, y: ROOM.width / 2 - 0.24, w: 3, d: 0.42, h: 0.47 };

export interface Block { x: number; y: number; w: number; d: number }

const BODY = 0.25;
/** 서 있을 수 있는 자리: 쿠션 날에서 바깥으로 */
export const WALKWAY = TABLE_EDGE + BODY;
const WALK_SPEED = 1.8;
/** 엎드렸을 때 눈의 위치: 키 1에 대한 비율 (큐볼 뒤로, 천 위로) */
const STANCE_BACK = 0.38, STANCE_UP = 0.2;

/** roll은 고개를 기울인 각도(왼쪽이 +), near는 이보다 가까운 것을 그리지 않는 거리 */
export interface Pose { x: number; y: number; z: number; yaw: number; pitch: number; fov: number; roll?: number; near?: number }

/** 자세마다 다른 시야. up과 back은 서서 엎드렸을 때에 대한 눈의 높이와 거리의 배수다. 눈은 늘 큐의 연장선 위에 있다. */
export interface View { up: number; back: number; fov: number; roll: number }
export const VIEWS: Record<Body, View> = {
  stand: { up: 1, back: 1, fov: 50, roll: 0 },
  // 상체를 세우고 앉아 테이블을 넓게 내려다본다
  sit: { up: 1.45, back: 1.1, fov: 55, roll: 0.045 },
  // 몸을 테이블에 붙여 낮고 가깝게 본다
  leg: { up: 0.85, back: 0.9, fov: 47, roll: 0.03 },
};
/** 고개는 큐를 쥔 손 쪽으로 기운다 */
export const viewOf = (body: Body, left: boolean): View => { const v = VIEWS[body]; return left ? v : { ...v, roll: -v.roll }; };

/** 입력이 비었거나 범위를 벗어나도 쓸 수 있는 키로 바꾼다. */
export function clampHeight(cm: number): number {
  return Number.isFinite(cm) ? Math.round(Math.min(HEIGHT.max, Math.max(HEIGHT.min, cm))) : HEIGHT.initial;
}

/** 서 있을 때 바닥에서 눈까지. 성인의 눈높이는 키의 약 93.5%다. */
export const eyeHeight = (cm: number) => cm / 100 * 0.935;

export function standingPose(at: Point, yaw: number, pitch: number, cm: number): Pose {
  return { ...at, z: eyeHeight(cm), yaw, pitch, fov: 65 };
}

/** 엎드렸을 때 천에서 눈까지. h는 키(m) */
export const stanceUp = (h: number, posture: number, lift: number) => Math.max(h * STANCE_UP * posture, h * STANCE_BACK * Math.tan(lift) + 0.14);

/**
 * 엎드려 겨냥할 때의 시점. 키가 클수록 눈이 더 높고 더 뒤에 있다.
 * posture는 상체를 세운 정도(1이 기본), lift는 큐 각도, view는 자세에 따른 시야다. 눈은 늘 큐보다 위에 둔다.
 */
export function stancePose(ball: Point, yaw: number, cm: number, posture: number, lift: number, look: number, view: View = VIEWS.stand): Pose {
  const back = cm / 100 * STANCE_BACK * view.back, up = Math.max(stanceUp(cm / 100, posture * view.up, lift), back * Math.tan(lift) + 0.14);
  return {
    x: ball.x - Math.cos(yaw) * back,
    y: ball.y - Math.sin(yaw) * back,
    z: TABLE_HEIGHT + up,
    yaw,
    pitch: -Math.atan2(up, back + 0.7) + look, // 큐볼 0.7m 앞을 본다
    fov: view.fov,
    roll: view.roll,
  };
}

export function blendPose(a: Pose, b: Pose, t: number): Pose {
  const k = t * t * (3 - 2 * t), mix = (p: number, q: number) => p + (q - p) * k;
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return { x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z), yaw: a.yaw + turn * k, pitch: mix(a.pitch, b.pitch), fov: mix(a.fov, b.fov), roll: mix(a.roll ?? 0, b.roll ?? 0) };
}

/** 몸이 들어갈 수 없는 영역의 절반 크기 */
const blocked = (table: Table) => ({ x: table.length / 2 + WALKWAY, y: table.width / 2 + WALKWAY });

/** 앞(forward)과 오른쪽(right)으로 걷는다. 테이블과 벽에서는 미끄러지듯 따라간다. */
export function walk(at: Point, yaw: number, forward: number, right: number, dt: number, table: Table, blocks: readonly Block[] = []): Point {
  const len = Math.hypot(forward, right);
  if (len === 0) return at;
  const step = WALK_SPEED * dt / Math.max(1, len);
  const dx = (Math.cos(yaw) * forward + Math.sin(yaw) * right) * step;
  const dy = (Math.sin(yaw) * forward - Math.cos(yaw) * right) * step;
  const box = blocked(table), maxX = ROOM.length / 2 - BODY, maxY = ROOM.width / 2 - BODY;
  const within = (p: Point, b: Block) => Math.abs(p.x - b.x) < b.w / 2 + BODY && Math.abs(p.y - b.y) < b.d / 2 + BODY;
  // 서 있던 자리에 가구가 새로 놓였으면 걸어 나올 수 있게 그 가구는 무시한다
  const solid = blocks.filter(b => !within(at, b));
  const inside = (p: Point) => (Math.abs(p.x) < box.x && Math.abs(p.y) < box.y) || solid.some(b => within(p, b));
  let p = at;
  const nx = { x: Math.max(-maxX, Math.min(maxX, p.x + dx)), y: p.y };
  if (!inside(nx)) p = nx;
  const ny = { x: p.x, y: Math.max(-maxY, Math.min(maxY, p.y + dy)) };
  if (!inside(ny)) p = ny;
  return p;
}

/** 공을 yaw 방향으로 치려고 할 때 테이블 밖에서 서게 되는 자리 */
export function standBehind(ball: Point, yaw: number, table: Table): Point {
  const box = blocked(table), cos = Math.cos(yaw), sin = Math.sin(yaw);
  const s = Math.min(
    Math.abs(cos) < 1e-9 ? Infinity : (box.x + Math.sign(cos) * ball.x) / Math.abs(cos),
    Math.abs(sin) < 1e-9 ? Infinity : (box.y + Math.sign(sin) * ball.y) / Math.abs(sin),
  );
  return { x: ball.x - cos * s, y: ball.y - sin * s };
}
