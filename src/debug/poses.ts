// scripts/check-pose.ts가 여는 화면: 상대의 자세를 여러 방향에서 그려 한 장으로 모은다.
import type { Point } from '../../shared/physics/ball.ts';
import { minCueLift } from '../../shared/cue-lift.ts';
import { DANCES } from '../../shared/protocol.ts';
import type { AvatarPose, Body } from '../../shared/protocol.ts';
import { SETUPS } from '../../shared/setups.ts';
import { takeStance } from '../game/bridge.ts';
import { stancePose, standBehind, standingPose, viewOf } from '../game/player.ts';
import { BORED, IDLING, OPENER, REACTIONS, WATCHING } from '../game/antics.ts';
import type { Antic } from '../game/antics.ts';
import type { Look } from '../game/people.ts';
import { drawBoard } from '../game/board.ts';
import { Scene } from '../game/scene.ts';
import { applyShot, newMatch } from '../../shared/rules/match.ts';
import type { Match } from '../../shared/rules/match.ts';
import type { GameKind } from '../../shared/setups.ts';

interface Case { name: string; balls: Point[]; yaw: number; height?: number; left?: boolean; body?: Body }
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
/** 손과 자세를 바꿔 본다. 테이블 가운데 공은 서서 닿기 어렵다 */
const MID: Case = { name: '가운데', balls: [{ x: 0.3, y: 0.05 }, { x: 1.2, y: 0.5 }, { x: -1.2, y: 0.5 }], yaw: 8 * deg }, SIDE: Case = { name: '레일 가까이', balls: [{ x: 0.2, y: -0.42 }, ...far], yaw: 10 * deg }, INTO: Case = { name: '안쪽으로', balls: [{ x: 0, y: 0.1 }, ...far], yaw: 75 * deg };
/** 세 자세가 모두 되는 자리 */
const ALL: Case = { name: '비교', balls: [{ x: -0.2, y: 0.5 }, { x: 1.2, y: 0.1 }, { x: 1.2, y: -0.5 }], yaw: -8 * deg };
const FORMS: Case[] = [
  { ...ALL, body: 'sit' }, { ...ALL, body: 'leg' },
  { ...PLACES[0], left: true }, { ...SIDE, body: 'sit' }, { ...SIDE, body: 'sit', left: true }, { ...MID, body: 'sit' }, { ...MID, body: 'leg' }, { ...MID, body: 'leg', left: true },
  { ...INTO, body: 'leg' }, { ...INTO, body: 'leg', left: true }, { ...MID, height: 120 }, { ...MID, height: 205, body: 'sit' }];
const W = 430, H = 330;
type V3 = [number, number, number];

/** 점수판을 인원과 점수를 바꿔 가며 그린다. */
function boards(): string {
  const out = Object.assign(document.createElement('canvas'), { width: 2048, height: 1680 }), one = Object.assign(document.createElement('canvas'), { width: 1024, height: 560 }), c = out.getContext('2d')!;
  const play = (kind: GameKind, names: string[], shots: number, team = false): Match => {
    let m = newMatch(kind, { finish: true, missPenalty: true }, names.map(name => ({ name, target: 20 })), team);
    for (let i = 0; i < shots; i++) m = applyShot(m, { scored: i % 3 !== 2, foul: null, cushions: 3, hits: 2, miscue: false }).match;
    return m;
  };
  const list: [Match | null, GameKind][] = [[null, 'three'], [play('three', ['민수', 'AI'], 17), 'three'], [play('four', ['당구왕김학성', '아주긴닉네임을쓰는사람입니다'], 40), 'four'], [play('four', ['가나', '다라', '마바', '사아자차카타'], 32, true), 'four'], [play('three', ['민수', '영희', '철수'], 22), 'three'], [play('four', ['민수', '영희', '철수', '지우개똥벌레'], 62), 'four']];
  list.forEach(([m, kind], i) => { drawBoard(one.getContext('2d')!, m, kind); c.drawImage(one, i % 2 * 1024, Math.floor(i / 2) * 560); });
  return out.toDataURL('image/jpeg', 0.85);
}

export async function draw(sheet: 'places' | 'motion' | 'heights' | 'mine' | 'forms' | 'swap' | 'hands' | 'dances' | 'chalk' | 'crowd' | 'board', look: Look = 'hoodie'): Promise<string> {
  if (sheet === 'board') return boards();
  const canvas = document.createElement('canvas');
  canvas.style.cssText = `position:fixed;left:0;top:0;width:${W}px;height:${H}px`;
  document.body.append(canvas);
  const scene = new Scene(canvas);
  scene.setTable(SETUPS.three);
  scene.hideCue();
  scene.setLook(['mine', 'chalk', 'hands'].includes(sheet) ? look : 'rocker');
  const rival = (height: number) => scene.setRivals([{ seat: 1, name: '상대', height, look }]);
  while (!(scene as any).people) await new Promise(ok => setTimeout(ok, 50));

  const rows: Case[] = sheet === 'places' ? PLACES : sheet === 'forms' ? FORMS : sheet === 'motion' || sheet === 'swap' ? [PLACES[0]] : [120, 170, 210].flatMap(height => [0, 4].map(i => ({ ...PLACES[i], name: `${height}cm ${PLACES[i].name}`, height })));
  const views = ['옆', '앞', '위', '뒤'], columns = sheet === 'dances' ? 10 : sheet === 'chalk' ? 4 : sheet === 'motion' || sheet === 'swap' ? 8 : sheet === 'mine' ? 3 : sheet === 'hands' ? 6 : views.length, lines = sheet === 'dances' ? DANCES.length : sheet === 'chalk' ? 3 : sheet === 'motion' || sheet === 'swap' ? 3 : sheet === 'mine' ? 4 : sheet === 'hands' ? 6 : rows.length;
  const out = Object.assign(document.createElement('canvas'), { width: columns * W, height: (sheet === 'mine' ? lines + 2 : lines) * H }), c = out.getContext('2d')!;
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
    return { x: eye.x, y: eye.y, z: eye.z, yaw: eye.yaw, pitch: eye.pitch, fx: feet.x, fy: feet.y, up: 0, act: null, left: k.left, cue: gap === null ? null : { yaw: k.yaw, lift, side: 0, top: 0, gap, body: k.body } };
  };
  /** seconds 동안 60분의 1초씩 진행한다 */
  const play = (k: Case, p: AvatarPose, seconds: number) => { scene.setRival(1, p); for (let t = 0; t < seconds; t += 1 / 60) { scene.updateRivals(1 / 60, k.balls); scene.updateCrowd(1 / 60, k.balls[0]); } };

  /** 엎드린 내 화면. spot은 공 앞쪽에 선 상대까지의 거리와 옆으로 비킨 거리 */
  const mine = (k: Case, i: number, spot?: [number, number]) => {
    const b = k.balls[0], h = k.height ?? 170, cos = Math.cos(k.yaw), sin = Math.sin(k.yaw), lift = minCueLift(T, k.balls, 0, { x: cos, y: sin }, 0, 0);
    const stand = takeStance(T, k.balls, 0, k.yaw, lift, 0, h, null, true, { left: k.left, body: k.body }), eye = stancePose(b, k.yaw, h, 1, lift, 0, viewOf(stand.body, stand.left));
    place(k);
    scene.setCamera(eye);
    scene.setAiming(Math.hypot(eye.x - b.x, eye.y - b.y));
    scene.setRivals([]);
    if (spot) {
      rival(175);
      const at = { x: b.x + cos * spot[0] - sin * spot[1], y: b.y + sin * spot[0] + cos * spot[1] }, p = standingPose(at, k.yaw + Math.PI, -0.4, 175);
      play(k, { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch, fx: at.x, fy: at.y, up: 0, act: null, cue: null }, 1.5);
      scene.setCamera(eye);
    } else scene.updateCrowd(1, b);
    scene.aimCue(b, k.yaw, lift, 0, 0, 0.05);
    // 손을 뒤집는 것은 한 번 뺀 뒤라서 두 번 부른다
    for (let n = 0; n < 2; n++) scene.setBridge(stand, b, k.yaw, lift, 0, 1, 1);
    scene.render();
    const x = i % 3, y = Math.floor(i / 3);
    c.drawImage(canvas, x * W, y * H, W, H);
    c.fillText(`${h}cm ${k.name} ${stand.body} ${stand.bridge}${spot ? ' 상대 ' + spot : ''}`, x * W + 8, y * H + 24);
  };
  if (sheet === 'crowd') {
    // 구경꾼의 동작을 앉은 사람과 선 사람에게 하나씩 시켜 0.35초 간격으로 본다
    const antics = [...new Map(Object.entries({ ...WATCHING, ...IDLING, ...BORED, ...OPENER, ...Object.fromEntries(Object.entries(REACTIONS).flatMap(([k, l]) => l.map((a, i) => [k + i, a]))) }).map(([name, a]) => [a as Antic, name]))], w = 200, h = 200, n = 6;
    out.width = w * n * 4; out.height = Math.ceil(antics.length / 2) * h; c.font = '15px sans-serif'; c.fillStyle = '#fff';
    canvas.style.width = canvas.style.height = '200px';
    const crowd = scene.crowd as any;
    antics.forEach(([antic, name], y) => [0, 2].forEach((who, k) => {
      if (antic.only === (k ? 'sit' : 'stand')) return;
      const at = [{ x: -0.95, y: 3.26 }, null, { x: -4.05, y: 1.5 }][who]!, yaw = Math.atan2(-at.y, -at.x * 0.5) + 0.35, low = k ? 0.95 : 0.8, far = 2.1, eye = { x: at.x + Math.cos(yaw) * far, y: at.y + Math.sin(yaw) * far };
      crowd.doing[who] = { antic, last: null, from: crowd.time, until: crowd.time + 2.6, gaze: null };
      for (let x = 0; x < n; x++) {
        for (let t = 0; t < 0.38; t += 1 / 60) scene.updateCrowd(1 / 60, { x: 0.3, y: 0 });
        scene.setCamera({ ...eye, z: 1.3, yaw: yaw + Math.PI, pitch: -Math.atan2(1.3 - low, far), fov: 50 });
        scene.render();
        const col = (y % 2) * 2 * n + k * n + x;
        c.drawImage(canvas, col * w, Math.floor(y / 2) * h, w, h);
        if (x === 0) c.fillText(name, col * w + 5, Math.floor(y / 2) * h + 17);
      }
    }));
  } else if (sheet === 'dances') {
    // 세러머니마다 0.6초 간격으로 정면에서 본다. 카메라는 처음 바라보던 쪽에 둔다
    const k = PLACES[0], front = pose(k, null), p = { ...front, yaw: front.yaw + Math.PI, x: front.x - 0.4, fx: front.fx - 0.4 };
    DANCES.forEach((act, y) => {
      rival(170); play(k, p, 0.5);
      for (let x = 0; x < 10; x++) {
        play(k, { ...p, act }, x === 0 ? 0.75 : 0.6);
        const from = p.yaw + 0.35, at = { x: p.fx + Math.cos(from) * 2, y: p.fy + Math.sin(from) * 2 };
        scene.setCamera({ ...at, z: 1.3, yaw: from + Math.PI, pitch: -0.16, fov: 58 });
        scene.render();
        c.drawImage(canvas, x * W, y * H, W, H);
        c.fillText(`${act} ${(0.75 + 0.6 * x).toFixed(1)}초`, x * W + 8, y * H + 24);
      }
    });
  } else if (sheet === 'chalk') {
    // 초크칠하는 내 화면. 아랫줄은 왼손잡이다
    const p = standingPose({ x: -2.1, y: -1.2 }, 0.5, -0.4, 170);
    for (const y of [0, 1]) for (const x of [0, 1, 2, 3]) {
      scene.setCamera({ ...p, fov: 65 / (x === 3 ? 2 : 1) });
      scene.setChalk([0.3, 0.45, 0.55, 0.4][x], y === 1, 1);
      scene.render();
      c.drawImage(canvas, x * W, y * H, W, H);
    }
    // 맨 아랫줄은 맥주를 마시는 내 화면
    scene.setChalk(null, false, 0);
    for (const x of [0, 1, 2, 3]) { scene.setCamera({ ...p, fov: 65 }); scene.setDrink([0.1, 0.22, 0.34, 0.6][x]); scene.render(); c.drawImage(canvas, x * W, 2 * H, W, H); }
  } else if (sheet === 'hands') {
    // 큐와 손이 맞닿는 곳을 가까이서 본다. 윗줄은 내 손, 아래는 상대가 받치고 쥔 손과 서서 든 손
    const close = (at: V3, from: V3, x: number, y: number, label: string, fov = 30) => {
      const [dx, dy, dz] = [at[0] - from[0], at[1] - from[1], at[2] - from[2]];
      scene.setCamera({ x: from[0], y: from[1], z: from[2], yaw: Math.atan2(dy, dx), pitch: Math.atan2(dz, Math.hypot(dx, dy)), fov });
      scene.render();
      c.drawImage(canvas, x * W, y * H, W, H);
      c.fillText(label, x * W + 8, y * H + 24);
    };
    /** 든 큐에서 손을 뺀 몸 꼭짓점까지 가장 가까운 거리와 그 뼈 */
    const gapToBody = (): string => {
      const r = (scene as any).rivals[0], { tip, toButt } = r.avatar.heldCue(), mesh = r.avatar.person.mesh, g = mesh.geometry, bones = mesh.skeleton.bones, v = tip.clone();
      let best = Infinity, where = '';
      for (let n = 0; n < g.getAttribute('position').count; n++) {
        const name: string = bones[g.getAttribute('skinIndex').getX(n)].name;
        if (/Wrist|Index|Middle|Ring|Pinky|Thumb/.test(name)) continue;
        mesh.getVertexPosition(n, v).applyMatrix4(mesh.matrixWorld).sub(tip);
        const t = Math.max(0, Math.min(1.4, v.dot(toButt))), d = v.addScaledVector(toButt, -t).length();
        if (d < best) { best = d; where = name; }
      }
      return `${(best * 100).toFixed(1)}cm ${where}`;
    };
    /** 공에서 큐를 따라 뒤로 back, 왼쪽으로 side, 위로 up */
    const spot = (k: Case, back: number, side: number, up: number): V3 => [k.balls[0].x - Math.cos(k.yaw) * back - Math.sin(k.yaw) * side, k.balls[0].y - Math.sin(k.yaw) * back + Math.cos(k.yaw) * side, 0.77 + up];
    [PLACES[0], { ...PLACES[0], left: true }, PLACES[2], PLACES[3]].forEach((k, y) => {
      const lift = minCueLift(T, k.balls, 0, { x: Math.cos(k.yaw), y: Math.sin(k.yaw) }, 0, 0), s = takeStance(T, k.balls, 0, k.yaw, lift, 0, 170, null, true, k), b = k.balls[0];
      place(k); scene.setRivals([]); scene.setAiming(null); scene.aimCue(b, k.yaw, lift, 0, 0, 0.05);
      for (let n = 0; n < 2; n++) scene.setBridge(s, b, k.yaw, lift, 0, 1, 1);
      const at = spot(k, s.hand, 0, 0.04), name = `${k.name}${k.left ? ' 왼손' : ''} ${s.bridge}`;
      close(at, spot(k, 0.65, 0, 0.34), 0, y, `${name} 내 눈`);
      close(at, spot(k, s.hand - 0.45, 0.12, 0.2), 1, y, `${name} 앞`);
      close(at, spot(k, s.hand, k.left ? 0.5 : -0.5, 0.12), 2, y, `${name} 옆`);
      scene.setBridge(null, b, 0, 0, 0, 0, 1); rival(170); play(k, pose(k, 0.05), 1.5);
      const r = takeStance(T, k.balls, 0, k.yaw, lift, 0, 170, null, false, k), w = k.left ? 1 : -1;
      close(spot(k, r.hand, 0, 0.05), spot(k, r.hand - 0.4, -0.3 * w, 0.25), 3, y, `상대 받치는 손`);
      close(spot(k, r.grip, 0, 0.09), spot(k, r.grip, 0.7 * w, 0.25), 4, y, `상대 쥔 손 옆`);
      close(spot(k, r.grip, 0, 0.09), spot(k, r.grip + 0.6, 0.3 * w, 0.4), 5, y, `상대 쥔 손 뒤`);
    });
    // 내 큐를 치우고, 서서 하는 동작마다 든 큐가 몸을 지나지 않는지 본다. 숫자는 큐 가운데 선에서 몸 겉면까지의 거리(cm)
    scene.hideCue();
    for (const [i, left] of [false, true].entries()) {
      const k = { ...PLACES[0], left }, p = pose(k, null), w = left ? 1 : -1, grip: V3 = [p.fx - Math.sin(k.yaw) * 0.34 * w + Math.cos(k.yaw) * 0.2, p.fy + Math.cos(k.yaw) * 0.34 * w + Math.sin(k.yaw) * 0.2, 0.95];
      play(k, p, 1.5);
      const off = (f: number, s: number, z: number): V3 => [grip[0] + Math.cos(k.yaw) * f - Math.sin(k.yaw) * s, grip[1] + Math.sin(k.yaw) * f + Math.cos(k.yaw) * s, z];
      close(grip, off(0.7, 0.1, 1.1), i * 3, 4, '서서 든 손 앞');
      close(grip, off(0.1, 0.7 * w, 1.1), i * 3 + 1, 4, '서서 든 손 옆');
      close([p.fx, p.fy, 1], off(2.2, 0.5, 1.3), i * 3 + 2, 4, `서서 든 모습 ${gapToBody()}`, 48);
      for (const [n, act] of (['chalk', 'beer'] as const).entries()) { play(k, { ...p, act }, act === 'chalk' ? 1 : 2.2); close([p.fx, p.fy, 1.2], off(1.5, 0.3, 1.4), i * 3 + n, 5, `${act} ${gapToBody()}`, 48); play(k, p, 0.8); }
    }
  } else if (sheet === 'mine') {
    [120, 170, 210].forEach((height, i) => mine({ ...PLACES[0], height }, i));
    [2, 3, 4].forEach((n, i) => mine(PLACES[n], i + 3));
    const near: Case = { name: '', balls: [{ x: 0.2, y: 0.35 }, ...far], yaw: 90 * deg };
    ([[0.65, 0], [0.65, 0.35], [0.65, 0.9], [-0.2, 0.3], [1.4, 0], [0.65, -0.35]] as [number, number][]).forEach((r, i) => mine(near, i + 6, r));
    [{ ...PLACES[0], left: true }, { ...PLACES[2], left: true }, { ...PLACES[3], left: true }, { ...ALL, body: 'stand' as const }, { ...ALL, body: 'sit' as const }, { ...ALL, body: 'leg' as const }].forEach((k, i) => mine(k, i + 12));
  } else if (sheet === 'swap') {
    // 서 있기 → 손 바꾸기 → 걸터앉기로 이어지는 동안의 모습
    const go = (y: number, from: Case, to: Case, name: string) => { place(from); rival(170); play(from, pose(from, 0.04), 1.5); for (let x = 0; x < 8; x++) { play(to, pose(to, 0.04), 0.13); shoot('앞', to, x, y, `${name} ${x + 1}`); } };
    go(0, SIDE, { ...SIDE, left: true }, '왼손으로');
    go(1, SIDE, { ...SIDE, body: 'sit' }, '걸터앉기');
    const w = { ...SIDE, left: true };
    place(w); rival(170); play(w, pose(w, null), 1.5);
    shoot('앞', w, 0, 2, '왼손잡이 서기'); shoot('뒤', w, 1, 2, '왼손잡이 서기');
    for (const [i, act] of (['chalk', 'beer'] as const).entries()) { play(w, { ...pose(w, null), act }, act === 'beer' ? 2.2 : 1); shoot('앞', w, 2 + i, 2, act); play(w, pose(w, null), 0.6); }
  } else if (sheet !== 'motion') {
    rows.forEach((k, y) => { place(k); rival(k.height ?? 170); play(k, pose(k, 0.04), 1.5); views.forEach((v, x) => shoot(v, k, x, y, `${k.name}${k.height ? ` ${k.height}` : ''}${k.left ? ' 왼손' : ''}${k.body ? ` ${k.body}` : ''} · ${v}`)); });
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
