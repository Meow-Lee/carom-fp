// 인물의 얼굴과 입모양, 말하는 모습을 가까이서 그려 한 장으로 모은다. scripts/check-face.ts가 연다.
import * as THREE from 'three';
import { SETUPS } from '../../shared/setups.ts';
import { Scene } from '../game/scene.ts';
import { standingPose } from '../game/player.ts';
import { loadPeople, LOOKS } from '../game/people.ts';
import type { Look, Mouth } from '../game/people.ts';

const S = 420;

export async function draw(looks: readonly Look[] = LOOKS, wire = false): Promise<string> {
  const people = await loadPeople(4), canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(S, S, false);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(16, 1, 0.1, 20), key = new THREE.DirectionalLight('#fff1dc', 2.6);
  scene.background = new THREE.Color('#3a4a48');
  key.position.set(1, 2, 2); scene.add(key, new THREE.HemisphereLight('#dfe8f2', '#584838', 1.6));
  const views = [0, 0.7, 1.5], out = Object.assign(document.createElement('canvas'), { width: looks.length * S, height: views.length * S }), c = out.getContext('2d')!;
  looks.forEach((look, x) => {
    const p = people.create(look, 170); scene.add(p.group); p.place(0, 0, 0); p.animate(0, 0); (p.mesh.material as THREE.MeshLambertMaterial).wireframe = wire;
    const head = p.at('Head').add(new THREE.Vector3(0, 0.07, 0)), front = new THREE.Vector3(0, 0, 1).applyQuaternion(p.group.quaternion);
    views.forEach((a, y) => { camera.position.copy(head).addScaledVector(front.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), a), 1.25); camera.lookAt(head); renderer.render(scene, camera); c.drawImage(canvas, x * S, y * S); });
    scene.remove(p.group);
  });
  return out.toDataURL('image/jpeg', 0.9);
}

/** 입의 모양을 하나씩 가까이서 본다 */
export async function mouths(look: Look = 'seorin', turn = 0.45, tight = 7): Promise<string> {
  const shapes: [string, Mouth][] = [['다문 입', { open: 0, round: 0, smile: 0 }], ['아', { open: 1, round: 0, smile: 0 }], ['에', { open: 0.55, round: -0.6, smile: 0 }], ['이', { open: 0.22, round: -1, smile: 0.2 }], ['오', { open: 0.55, round: 0.9, smile: 0 }], ['우', { open: 0.22, round: 1, smile: 0 }], ['웃음', { open: 0.45, round: -0.5, smile: 1 }], ['시무룩', { open: 0, round: 0, smile: -0.8 }]];
  const people = await loadPeople(4), canvas = document.createElement('canvas'), renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(S, S, false); renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(tight, 1, 0.1, 20), key = new THREE.DirectionalLight('#fff1dc', 2.6);
  scene.background = new THREE.Color('#3a4a48'); key.position.set(1, 2, 2); scene.add(key, new THREE.HemisphereLight('#dfe8f2', '#584838', 1.6));
  const p = people.create(look, 170); scene.add(p.group); p.place(0, 0, -Math.PI / 2);
  const out = Object.assign(document.createElement('canvas'), { width: 4 * S, height: 2 * S }), c = out.getContext('2d')!; c.font = '26px sans-serif'; c.fillStyle = '#fff';
  shapes.forEach(([name, m], i) => {
    Object.assign(p.mouth, m); p.animate(0, 0); p.pose({ look: { yaw: -Math.PI / 2, pitch: 0 } });
    const head = p.at('Head').add(new THREE.Vector3(0, tight < 9 ? -0.01 : 0.05, 0.05));
    camera.position.copy(head).add(new THREE.Vector3(Math.sin(turn), 0.02, Math.cos(turn)).multiplyScalar(1.5)); camera.lookAt(head); renderer.render(scene, camera);
    const x = i % 4 * S, y = Math.floor(i / 4) * S; c.drawImage(canvas, x, y); c.fillText(name, x + 14, y + 34);
  });
  return out.toDataURL('image/jpeg', 0.92);
}

/** 게임 안에서 상대가 말하는 모습을 1초에 12장씩 그린다 */
export async function talk(look: Look, text: string, act: 'haka' | null = null, far = 1.15, frames = 36, size = 300): Promise<string> {
  const canvas = document.createElement('canvas'); canvas.style.cssText = `position:fixed;left:0;top:0;width:${size}px;height:${size}px`; document.body.append(canvas);
  const scene = new Scene(canvas), balls = [{ x: 0.3, y: 0 }, { x: 1, y: 0.3 }, { x: -1, y: 0.3 }];
  scene.setTable(SETUPS.three); scene.hideCue(); scene.setRivals([{ seat: 1, name: '상대', height: 170, look }]);
  while (!(scene as any).people) await new Promise(ok => setTimeout(ok, 50));
  const at = { x: -0.6, y: -1.5 }, yaw = -Math.PI / 2, p = standingPose(at, yaw, 0, 170), pose = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: 0, fx: at.x, fy: at.y, up: 0, act: null, cue: null };
  const step = (dt: number) => { scene.updateRivals(dt, balls); scene.updateCrowd(dt, balls[0]); };
  scene.setRival(1, pose); for (let i = 0; i < 60; i++) step(1 / 60);
  if (act) scene.setRival(1, { ...pose, act }); else scene.rivalSays(1, text);
  const cols = 9, out = Object.assign(document.createElement('canvas'), { width: cols * size, height: Math.ceil(frames / cols) * size }), c = out.getContext('2d')!, a = yaw + 0.35, eye = { x: p.x + Math.cos(a) * far, y: p.y + Math.sin(a) * far };
  const face = (scene as any).rivals[0].avatar.person.at('Head').y + (act ? -0.1 : look === 'seorin' ? 0.1 : 0.13);
  for (let i = 0; i < frames; i++) {
    scene.setCamera({ ...eye, z: face, yaw: a + Math.PI, pitch: 0, fov: act ? 40 : 30 });
    for (let k = 0; k < 5; k++) step(1 / 60);
    scene.render();
    c.drawImage(canvas, i % cols * size, Math.floor(i / cols) * size, size, size);
  }
  return out.toDataURL('image/jpeg', 0.85);
}
