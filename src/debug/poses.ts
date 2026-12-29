// scripts/check-pose.ts가 여는 화면: 상대의 자세를 여러 방향에서 그려 한 장으로 모은다.
import type { Point } from '../../shared/physics/ball.ts';
import { minCueLift } from '../../shared/cue-lift.ts';
import type { AvatarPose } from '../../shared/protocol.ts';
import { SETUPS } from '../../shared/setups.ts';
import { takeStance } from '../game/bridge.ts';
import { stancePose, standBehind, standingPose } from '../game/player.ts';
import { Scene } from '../game/scene.ts';

interface Case { name: string; balls: Point[]; yaw: number; height?: number }
const deg = Math.PI / 180, T = SETUPS.three.table;
const far = [{ x: 1.2, y: 0.5 }, { x: 1.2, y: -0.5 }];
const PLACES: Case[] = [
  { name: '보통', balls: [{ x: -0.9, y: 0.1 }, ...far], yaw: 10 * deg },
  { name: '쿠션 근처', balls: [{ x: -1.3, y: 0.1 }, ...far], yaw: 5 * deg },
  { name: '쿠션에 붙음', balls: [{ x: -0.3, y: -0.675 }, ...far], yaw: 70 * deg },
  { name: '뒤에 공', balls: [{ x: -0.8, y: 0 }, { x: -0.95, y: 0.01 }, far[0]], yaw: 0 },
  { name: '가운데, 길게', balls: [{ x: 0.3, y: 0 }, { x: 1.2, y: 0.5 }, { x: -1.2, y: 0.5 }], yaw: 0 },
  { name: '가운데, 짧게', balls: [{ x: 0, y: 0.2 }, ...far], yaw: 100 * deg },
  { name: '레일 따라', balls: [{ x: 0.2, y: -0.55 }, ...far], yaw: 180 * deg },
];
const W = 430, H = 330;

export async function draw(sheet: 'places' | 'motion' | 'heights' | 'mine'): Promise<string> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
  document.body.append(canvas);
  const scene = new Scene(canvas);
  scene.setTable(SETUPS.three);
  scene.hideCue();
  scene.setLook('suit');
  const rival = (height: number) => scene.setRivals([{ seat: 1, name: '상대', height, look: 'hoodie' }]);
  while (!(scene as any).people) await new Promise(ok => setTimeout(ok, 50));

  const rows: Case[] = sheet === 'places' ? PLACES : sheet === 'motion' ? [PLACES[0]] : [120, 170, 210].flatMap(height => [0, 4].map(i => ({ ...PLACES[i], name: `${height}cm ${PLACES[i].name}`, height })));
  const views = ['옆', '앞', '위', '뒤'], columns = sheet === 'motion' ? 8 : sheet === 'mine' ? 3 : views.length, lines = sheet === 'motion' ? 3 : sheet === 'mine' ? 4 : rows.length;
  const out = Object.assign(document.createElement('canvas'), { width: columns * W, height: lines * H }), c = out.getContext('2d')!;
  c.font = '20px sans-serif'; c.fillStyle = '#fff';

  const shoot = (view: string, k: Case, x: number, y: number, label: string) => {
    const b = k.balls[0], cos = Math.cos(k.yaw), sin = Math.sin(k.yaw), mid = { x: b.x - cos * 0.7, y: b.y - sin * 0.7 };
    const [dx, dy, z] = view === '옆' ? [sin * 2.3, -cos * 2.3, 1.35] : view === '앞' ? [cos * 2.2 + sin * 0.5, sin * 2.2 - cos * 0.5, 1.35] : view === '뒤' ? [-cos * 1.9 - sin * 1.2, -sin * 1.9 + cos * 1.2, 1.7] : [-cos * 0.1, -sin * 0.1, 2.9];
    const at = { x: mid.x + dx, y: mid.y + dy }, low = 0.75;
    scene.setCamera({ ...at, z, yaw: Math.atan2(-dy, -dx), pitch: -Math.atan2(z - low, Math.hypot(dx, dy)), fov: 48 });
    scene.render();
    c.drawImage(canvas, x * W, y * H, W, H);
    c.fillText(label, x * W + 8, y * H + 24);
  };
  const place = (k: Case) => k.balls.forEach((p, i) => scene.setBall(i, { ...p, wx: 0, wy: 0, wz: 0 }, 0));
  const pose = (k: Case, gap: number | null): AvatarPose => {
    const dir = { x: Math.cos(k.yaw), y: Math.sin(k.yaw) }, lift = minCueLift(T, k.balls, 0, dir, 0, 0), h = k.height ?? 170;
    const feet = standBehind(k.balls[0], k.yaw, T);
    const eye = gap === null ? standingPose(feet, k.yaw, -0.45, h) : stancePose(k.balls[0], k.yaw, h, 1, lift, 0);
    return { x: eye.x, y: eye.y, z: eye.z, yaw: eye.yaw, pitch: eye.pitch, fx: feet.x, fy: feet.y, act: null, cue: gap === null ? null : { yaw: k.yaw, lift, side: 0, top: 0, gap } };
  };
  /** seconds 동안 60분의 1초씩 진행한다 */
  const play = (k: Case, p: AvatarPose, seconds: number) => { scene.setRival(1, p); for (let t = 0; t < seconds; t += 1 / 60) { scene.updateRivals(1 / 60, k.balls); scene.updateCrowd(1 / 60, k.balls[0]); } };

  /** 엎드린 내 화면. spot은 공 앞쪽에 선 상대까지의 거리와 옆으로 비킨 거리 */
  const mine = (k: Case, i: number, spot?: [number, number]) => {
    const b = k.balls[0], h = k.height ?? 170, cos = Math.cos(k.yaw), sin = Math.sin(k.yaw), lift = minCueLift(T, k.balls, 0, { x: cos, y: sin }, 0, 0);
    const eye = stancePose(b, k.yaw, h, 1, lift, 0), stand = takeStance(T, k.balls, 0, k.yaw, lift, 0, h, null, true);
    place(k);
    scene.setCamera(eye);
    scene.setAiming(Math.hypot(eye.x - b.x, eye.y - b.y));
    scene.setRivals([]);
    if (spot) {
      rival(175);
      const at = { x: b.x + cos * spot[0] - sin * spot[1], y: b.y + sin * spot[0] + cos * spot[1] }, p = standingPose(at, k.yaw + Math.PI, -0.4, 175);
      play(k, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fx: at.x, fy: at.y, act: null, cue: null }, 1.5);
      scene.setCamera(eye);
    } else scene.updateCrowd(1, b);
    scene.aimCue(b, k.yaw, lift, 0, 0, 0.05);
    scene.setBridge(stand, b, k.yaw, lift, 0, 1, 1);
    scene.render();
    const x = i % 3, y = Math.floor(i / 3);
    c.drawImage(canvas, x * W, y * H, W, H);
    c.fillText(`${h}cm ${k.name} ${stand.bridge}${spot ? ' 상대 ' + spot : ''}`, x * W + 8, y * H + 24);
  };
  if (sheet === 'mine') {
    [120, 170, 210].forEach((height, i) => mine({ ...PLACES[0], height }, i));
    [2, 3, 4].forEach((n, i) => mine(PLACES[n], i + 3));
    const near: Case = { name: '', balls: [{ x: 0.2, y: 0.35 }, ...far], yaw: 90 * deg };
    ([[0.65, 0], [0.65, 0.35], [0.65, 0.9], [-0.2, 0.3], [1.4, 0], [0.65, -0.35]] as [number, number][]).forEach((r, i) => mine(near, i + 6, r));
  } else if (sheet !== 'motion') {
    rows.forEach((k, y) => { place(k); rival(k.height ?? 170); play(k, pose(k, 0.04), 1.5); views.forEach((v, x) => shoot(v, k, x, y, `${k.name} · ${v}`)); });
  } else {
    const k = rows[0];
    place(k);
    rival(170);
    play(k, pose(k, null), 1);
    const strip = (y: number, steps: [AvatarPose, number][]) => steps.forEach(([p, s], x) => { play(k, p, s); shoot('옆', k, x, y, `${y === 0 ? '엎드리기' : y === 1 ? '치기' : '일어나기'} ${x + 1}`); });
    strip(0, Array.from({ length: 8 }, () => [pose(k, 0.04), 0.09]));
    strip(1, [0.04, 0.15, 0.25, 0.3, 0.2, 0.05, -0.06, -0.12].map(g => [pose(k, g), 0.07]));
    strip(2, Array.from({ length: 8 }, () => [pose(k, null), 0.09]));
  }
  scene.dispose();
  canvas.remove();
  return out.toDataURL('image/jpeg', 0.85);
}
