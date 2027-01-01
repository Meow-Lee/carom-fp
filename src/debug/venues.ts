// scripts/check-venues.ts가 여는 화면: 장소를 여러 자리에서 그려 보고, 그리는 데 드는 양을 잰다.
import { SETUPS } from '../../shared/setups.ts';
import { takeStance } from '../game/bridge.ts';
import { stancePose } from '../game/player.ts';
import type { Pose } from '../game/player.ts';
import { Scene } from '../game/scene.ts';
import type { Venue } from '../game/venue.ts';

const VIEWS: Record<string, Pose> = {
  start: { x: -2.1, y: -1.5, z: 1.59, yaw: 0.62, pitch: -0.3, fov: 65 },
  back: { x: 1.6, y: 2.3, z: 1.59, yaw: -2.1, pitch: -0.12, fov: 65 },
  left: { x: 3.2, y: -1.7, z: 1.59, yaw: 2.75, pitch: -0.1, fov: 65 },
  right: { x: -3.4, y: 1.9, z: 1.59, yaw: -0.5, pitch: -0.12, fov: 65 },
  stance: { x: -1.45, y: -0.25, z: 1.02, yaw: 0.2, pitch: -0.13, fov: 50 },
  out: { x: 3.6, y: -3.2, z: 1.7, yaw: -0.85, pitch: -0.34, fov: 60 },   // 난간 밖
  edge: { x: 0.4, y: -3.1, z: 1.59, yaw: -1.9, pitch: -0.15, fov: 65 },
};

let scene: Scene | null = null;
async function open(venue: Venue, w: number, h: number): Promise<Scene> {
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${w}px;height:${h}px`;
  document.body.append(canvas);
  scene = new Scene(canvas);
  scene.setTable(SETUPS.three);
  SETUPS.three.balls.forEach((b, i) => scene!.setBall(i, { ...b, wx: 0, wy: 0, wz: 0 }, 0));
  scene.hideCue();
  scene.setBoard(null, 'three');
  while (!(scene as any).people) await new Promise(ok => setTimeout(ok, 50));
  await scene.setVenue(venue);
  for (let i = 0; i < 60; i++) scene.updateCrowd(1 / 30, { x: 0, y: 0 });
  return scene;
}

export async function shots(venue: Venue, names: string[], w: number, h: number): Promise<string[]> {
  const s = await open(venue, w, h);
  return names.map(n => { s.setCamera(VIEWS[n]); s.render(); s.setCamera(VIEWS[n]); s.render(); return (s as any).renderer.domElement.toDataURL('image/jpeg', 0.9); });
}

/** 공과 테이블의 재질을 보는 자리. 공에 찍힌 점이 저마다 다른 쪽을 보게 조금씩 굴려 둔다 */
const CLOSE: Record<string, Pose> = {
  ball: { x: -0.42, y: -0.27, z: 0.95, yaw: 0.72, pitch: -0.4, fov: 32 },
  low: stancePose({ x: -0.16, y: -0.07 }, 0.3, 175, 1, 0.04, -0.06),
  whole: { x: -2.3, y: -1.75, z: 1.75, yaw: 0.66, pitch: -0.42, fov: 55 },
};
const LAID = [{ x: -0.16, y: -0.07 }, { x: 0, y: 0.05 }, { x: -0.1, y: 0.1 }];

export async function table(venue: Venue, names: string[], w: number, h: number): Promise<string[]> {
  const s = await open(venue, w, h);
  LAID.forEach((b, i) => s.setBall(i, { ...b, wx: 0.9 + i, wy: 0.5 - i * 0.7, wz: 0.4 * i }, 1));
  return names.map(n => {
    const low = n === 'low';
    if (low) s.aimCue(LAID[0], 0.3, 0.04, 0, 0, 0.02); else s.hideCue();
    s.setBridge(low ? takeStance(SETUPS.three.table, LAID, 0, 0.3, 0.04, 0, 175, null, true, { left: false, body: 'stand' }) : null, LAID[0], 0.3, 0.04, 0, 1, 1);
    for (let i = 0; i < 2; i++) { s.setCamera(CLOSE[n]); s.render(); }
    return (s as any).renderer.domElement.toDataURL('image/jpeg', 0.92);
  });
}

/** 몇 초 사이에 화면에서 달라진 점의 비율(%)과 두 장의 그림. 사람은 움직이지 않으므로 장소의 움직임만 잡힌다 */
export async function moved(venue: Venue, name: string, seconds: number, w: number, h: number) {
  const s = await open(venue, w, h), gl = (s as any).renderer.getContext() as WebGL2RenderingContext, dpr = (s as any).renderer.getPixelRatio();
  const [W, H] = [Math.floor(w * dpr), Math.floor(h * dpr)], urls: string[] = [], [a, b] = [30, 30 + seconds].map(t => {
    performance.now = () => t * 1000;
    for (let i = 0; i < 2; i++) { s.setCamera(VIEWS[name]); s.render(); }
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    urls.push((s as any).renderer.domElement.toDataURL('image/jpeg', 0.9));
    return px;
  });
  let n = 0;
  for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 24) n++;
  return { share: n / (W * H) * 100, urls };
}

/** 그림이 다 그려질 때까지 기다리며 한 장에 걸리는 시간(ms)을 잰다. 화면 주사율에 묶이지 않는다. */
export async function cost(venue: Venue, w: number, h: number) {
  const s = await open(venue, w, h), gl = (s as any).renderer.getContext() as WebGL2RenderingContext, px = new Uint8Array(4), times: number[] = [];
  let worst = { calls: 0, triangles: 0, textures: 0 };
  for (const v of Object.values(VIEWS)) for (let i = 0; i < 25; i++) {
    s.setCamera({ ...v, yaw: v.yaw + i * 0.002 });
    (s as any).renderer.shadowMap.needsUpdate = true;
    const from = performance.now();
    s.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
    if (i > 4) times.push(performance.now() - from);
    if (s.cost.calls > worst.calls) worst = s.cost;
  }
  times.sort((a, b) => a - b);
  return { ms: times[times.length >> 1], slow: times[Math.floor(times.length * 0.95)], ...worst, gpu: s.gpu };
}
