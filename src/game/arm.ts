import * as THREE from 'three';
import type { P3 } from './shapes.ts';

type V = THREE.Vector3;
/** 내 눈에 보이는 팔의 색. 내 모습에서 가져와 남이 보는 나와 같게 한다. 소매가 없으면 맨팔이다 */
export interface Tint { skin: THREE.Color; nail: THREE.Color; sleeve: THREE.Color | null; cuff: THREE.Color | null; /** 왼손에 끼는 당구 장갑 */ glove: THREE.Color | null }

/** 손가락마다 뿌리, 첫째 마디, 둘째 마디, 끝이 놓일 자리. 검지부터 새끼손가락, 엄지 순서다. */
export type Finger = readonly [P3, P3, P3, P3];
/** 쥔 모양. 오른손으로 적는다. wrist는 손바닥이 놓인 쪽을, elbow는 팔이 뻗는 쪽을 정한다. */
export interface Grip { fingers: readonly Finger[]; wrist: P3; elbow: P3; /** 끝이 꼭 닿아야 하는 손가락 */ hold: readonly number[] }

const NAMES = ['Index', 'Middle', 'Ring', 'Pinky'] as const;
/** 손목에서 손가락 뿌리까지(m). 인물의 손과 같은 크기다 */
const PALM = 0.083;
/** 소매가 시작하는 곳과 끝나는 곳. 손목에서 잰 거리(m)이며 끝은 화면 밖이다 */
const CUFF = 0.045, SLEEVE = 0.9;
/** 그림은 결만 담아 평균을 이 밝기로 맞춰 두었다(scripts/people/hand.py) */
const GRAIN = 0.72;
const v3 = (p: P3) => new THREE.Vector3(...p);

/** 인물과 같은 몸에서 떼어 낸 팔. 쥔 모양마다 뼈를 한 번만 움직여 굳은 모양으로 만든다. */
export class ArmModel {
  private readonly scene: THREE.Object3D;
  private readonly mesh: THREE.SkinnedMesh;
  private readonly rest = new Map<THREE.Object3D, THREE.Quaternion>();
  /** 마지막 마디의 뼈에서 손가락 끝(살 속의 가운데)까지 */
  private readonly ends = new Map<string, V>();

  constructor(scene: THREE.Object3D, mesh: THREE.SkinnedMesh) {
    this.scene = scene;
    this.mesh = mesh;
    scene.updateWorldMatrix(true, true);
    scene.scale.multiplyScalar(PALM / this.at('WristR').distanceTo(this.at('Middle2R')));
    scene.updateWorldMatrix(true, true);
    scene.traverse(o => { this.rest.set(o, o.quaternion.clone()); });
    scene.updateMatrixWorld(true);
    mesh.skeleton.update();
    const who = mesh.geometry.getAttribute('skinIndex'), p = new THREE.Vector3();
    for (const [name, last] of [...NAMES.map(n => [n, 4] as const), ['Thumb', 3] as const]) {
      const tip = this.bone(`${name}${last}R`), dir = this.at(`${name}${last}R`).sub(this.at(`${name}${last - 1}R`)).normalize();
      const k = mesh.skeleton.bones.indexOf(tip as THREE.Bone), from = tip.getWorldPosition(new THREE.Vector3());
      let long = 0;
      for (let i = 0; i < who.count; i++) if (who.getX(i) === k) long = Math.max(long, mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).sub(from).dot(dir));
      this.ends.set(tip.name, dir.multiplyScalar(long - 0.0065).applyQuaternion(tip.getWorldQuaternion(new THREE.Quaternion()).invert()));
    }
  }

  build(grip: Grip): Arm { return new Arm(this.pose(grip), (this.mesh.material as THREE.MeshStandardMaterial).map!, v3(grip.elbow)); }

  private pose({ fingers, wrist, elbow, hold }: Grip): THREE.BufferGeometry {
    for (const [o, q] of this.rest) o.quaternion.copy(q);
    this.scene.updateWorldMatrix(true, true);
    // 팔을 곧게 펴 손바닥이 놓인 쪽에 맞추고, 팔만 팔꿈치 쪽으로 돌린 뒤 손목에서 꺾는다
    const middle = fingers.slice(0, 4).reduce((a, f) => a.add(v3(f[0])), new THREE.Vector3()).multiplyScalar(0.25);
    const want = basis(middle.clone().sub(v3(wrist)), v3(fingers[3][0]).sub(v3(fingers[0][0])));
    const now = () => basis(this.at('Middle2R').sub(this.at('WristR')), this.at('Pinky2R').sub(this.at('Index2R')));
    const arm = this.bone('UpperArmR'), along = () => this.at('WristR').sub(this.at('LowerArmR'));
    this.turn(this.bone('LowerArmR'), along(), this.at('LowerArmR').sub(this.at('UpperArmR')));
    this.spin(arm, want.clone().multiply(now().invert()));
    const hand = middle.clone().sub(v3(wrist)).setLength(PALM), root = middle.clone().sub(hand);
    this.turn(arm, along(), root.clone().sub(v3(elbow)));
    this.spin(this.bone('WristR'), want.clone().multiply(now().invert()));
    // 손가락 뿌리 넷의 가운데가 제자리에 오게 옮긴다
    const roots = NAMES.reduce((a, n) => a.add(this.at(`${n}2R`)), new THREE.Vector3()).multiplyScalar(0.25), shift = middle.sub(roots);
    fingers.forEach((f, i) => this.curl(i, f, shift));
    // 손의 크기가 적어 둔 자리와 꼭 맞지는 않는다. 닿아야 하는 손끝은 끝 마디부터 조금씩 굽혀 맞추고, 그래도 모자란 만큼만 손을 옮긴다
    for (let n = 0; n < 16; n++) {
      for (const i of hold) this.touch(i, v3(fingers[i][3]).sub(shift));
      const off = hold.reduce((a, i) => a.add(v3(fingers[i][3]).sub(shift).sub(this.tip(i))), new THREE.Vector3()).divideScalar(hold.length);
      shift.add(off); root.add(off);
    }
    return this.freeze(shift, root, v3(elbow));
  }

  private tip(i: number): V { const b = this.bone(i < 4 ? `${NAMES[i]}4R` : 'Thumb3R'); return b.getWorldPosition(new THREE.Vector3()).add(this.ends.get(b.name)!.clone().applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()))); }

  /** 손가락을 굽혀 끝을 to에 댄다. */
  private touch(i: number, to: V): void {
    for (const j of i < 4 ? [4, 3, 2] : [3, 2, 1]) {
      const bone = this.bone(`${NAMES[i] ?? 'Thumb'}${j}R`), from = bone.getWorldPosition(new THREE.Vector3());
      this.turn(bone, this.tip(i).sub(from), to.clone().sub(from));
    }
  }

  /** 마디를 차례로 적어 둔 다음 자리로 향하게 한다. */
  private curl(i: number, f: Finger, shift: V): void {
    const name = NAMES[i] ?? 'Thumb', first = i < 4 ? 2 : 1;
    for (let j = 0; j < 3; j++) {
      const bone = this.bone(`${name}${first + j}R`), from = bone.getWorldPosition(new THREE.Vector3()), to = v3(f[j + 1]).sub(shift).sub(from);
      const dir = j < 2 ? this.at(`${name}${first + j + 1}R`).sub(from) : this.ends.get(bone.name)!.clone().applyQuaternion(bone.getWorldQuaternion(new THREE.Quaternion()));
      this.turn(bone, dir, to);
    }
  }

  /** 지금 자세의 꼭짓점과 법선을 굳힌다. 소매에 덮일 팔뚝의 면은 뒤로 보내 빼고 그릴 수 있게 한다. */
  private freeze(shift: V, wrist: V, elbow: V): THREE.BufferGeometry {
    const { mesh } = this, from = mesh.geometry, count = from.getAttribute('position').count, out = new THREE.BufferGeometry();
    const at = new Float32Array(count * 3), normal = new Float32Array(count * 3), p = new THREE.Vector3(), n = new THREE.Vector4(), m = new THREE.Vector3(), back = elbow.clone().sub(wrist).normalize();
    mesh.updateMatrixWorld(true);
    mesh.skeleton.update();
    for (let i = 0; i < count; i++) {
      mesh.getVertexPosition(i, p).applyMatrix4(mesh.matrixWorld).add(shift).toArray(at, i * 3);
      n.set(...m.fromBufferAttribute(from.getAttribute('normal'), i).toArray(), 0);
      mesh.applyBoneTransform(i, n);
      n.applyMatrix4(mesh.matrixWorld);
      m.set(n.x, n.y, n.z).normalize().toArray(normal, i * 3);
    }
    // 맨팔은 어깨 쪽 끝을 화면 밖까지 늘여 잘린 곳이 보이지 않게 한다
    for (let i = 0; i < count; i++) {
      const d = p.fromArray(at, i * 3).sub(wrist).dot(back);
      if (d > 0.27) p.addScaledVector(back, (d - 0.27) * 5).add(wrist).toArray(at, i * 3);
    }
    // 소매를 입으면 덮이는 팔뚝을 소매보다 가늘게 오므려 살이 천을 뚫지 않게 한다
    const slim = at.slice();
    for (let i = 0; i < count; i++) {
      const d = p.fromArray(at, i * 3).sub(wrist).dot(back);
      if (d < CUFF - 0.004) continue;
      const out = p.addScaledVector(back, -d).length(), k = Math.min(1, 0.029 / out);
      p.multiplyScalar(k).add(wrist).addScaledVector(back, d).toArray(slim, i * 3);
    }
    out.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
    out.setAttribute('uv', from.getAttribute('uv'));
    const bones = mesh.skeleton.bones.map(b => /^(Wrist|Index|Middle|Thumb)|^(Ring|Pinky)1/.test(b.name)), who = from.getAttribute('skinIndex'), weight = from.getAttribute('skinWeight');
    // 장갑은 엄지, 검지, 중지와 손바닥을 덮고 손목에서 끝난다. 0.5를 넘는 곳이 장갑 속이다
    out.setAttribute('inGlove', new THREE.BufferAttribute(Float32Array.from({ length: count }, (_, i) => {
      const d = p.fromArray(at, i * 3).sub(wrist).dot(back);
      return d > -0.02 ? 0.5 + (0.014 - d) * 12 : [0, 1, 2, 3].reduce((s, k) => s + (bones[who.getComponent(i, k)] ? weight.getComponent(i, k) : 0), 0);
    }), 1));
    out.setAttribute('nail', from.getAttribute('_part'));
    const near: number[] = [], far: number[] = [], index = from.index!;
    for (let i = 0; i < index.count; i += 3) {
      const t = [0, 1, 2].map(k => index.getX(i + k)), covered = t.every(v => p.fromArray(at, v * 3).sub(wrist).dot(back) > CUFF + 0.02);
      (covered ? far : near).push(...t);
    }
    out.setIndex([...near, ...far]);
    out.userData = { near: near.length, wrist, bare: new THREE.BufferAttribute(at, 3), slim: new THREE.BufferAttribute(slim, 3) };
    out.setAttribute('position', out.userData.bare);
    return out;
  }

  private bone(name: string): THREE.Object3D { return this.scene.getObjectByName(name)!; }
  private at(name: string): V { return this.bone(name).getWorldPosition(new THREE.Vector3()); }
  private turn(bone: THREE.Object3D, from: V, to: V): void { this.spin(bone, new THREE.Quaternion().setFromUnitVectors(from.normalize(), to.normalize())); }
  private spin(bone: THREE.Object3D, turn: THREE.Quaternion): void {
    const world = bone.getWorldQuaternion(new THREE.Quaternion()).premultiply(turn);
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world));
    bone.updateWorldMatrix(false, true);
  }
}

/** 굳힌 팔과 소매. 오른팔이므로 왼팔로 쓸 때는 x를 뒤집는다. */
export class Arm {
  readonly group = new THREE.Group();
  private readonly skin: THREE.Mesh;
  private readonly sleeve: THREE.Mesh;
  private readonly material: THREE.MeshLambertMaterial;
  private tint: Tint | null = null;
  private readonly glove = { value: new THREE.Color() };
  private readonly gloved = { value: 0 };

  constructor(geometry: THREE.BufferGeometry, map: THREE.Texture, elbow: V) {
    this.material = new THREE.MeshLambertMaterial({ map, vertexColors: true });
    // 꼭짓점 색으로 칠하면 장갑의 끝이 번지므로 화소마다 가른다
    this.material.onBeforeCompile = s => {
      Object.assign(s.uniforms, { glove: this.glove, gloved: this.gloved });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float inGlove; varying float vGlove;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGlove = inGlove;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 glove; uniform float gloved; varying float vGlove;')
        .replace('#include <color_fragment>', '#include <color_fragment>\nfloat edge = fwidth(vGlove) + 1e-4; diffuseColor.rgb = mix(diffuseColor.rgb, glove * (1.0 + 0.9 * smoothstep(0.1, 0.0, vGlove - 0.5)), gloved * smoothstep(-edge, edge, vGlove - 0.5));');
    };
    this.skin = new THREE.Mesh(geometry, this.material);
    const { wrist } = geometry.userData as { wrist: V }, back = elbow.clone().sub(wrist).normalize();
    this.sleeve = new THREE.Mesh(tube(wrist, back), new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
    this.group.add(this.skin, this.sleeve);
  }

  /** left는 이 팔이 왼팔로 보이는지. 장갑은 왼손에만 낀다 */
  wear(tint: Tint, left: boolean): void {
    this.gloved.value = left && tint.glove ? 1 : 0;
    if (this.tint === tint) return;
    this.tint = tint;
    if (tint.glove) this.glove.value.copy(tint.glove);
    const g = this.skin.geometry, nail = g.getAttribute('nail'), colors = new Float32Array(nail.count * 3);
    for (let i = 0; i < nail.count; i++) (nail.getX(i) ? tint.nail : tint.skin).toArray(colors, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(colors.map(c => c / GRAIN), 3));
    g.setAttribute('position', tint.sleeve ? g.userData.slim : g.userData.bare);
    g.setDrawRange(0, tint.sleeve ? g.userData.near : Infinity);
    this.sleeve.visible = tint.sleeve !== null;
    if (!tint.sleeve) return;
    const s = this.sleeve.geometry, along = s.getAttribute('along'), cloth = new Float32Array(along.count * 3), hem = tint.cuff ?? tint.sleeve.clone().multiplyScalar(0.72);
    for (let i = 0; i < along.count; i++) (along.getX(i) < 0.032 ? hem : tint.sleeve).toArray(cloth, i * 3);
    s.setAttribute('color', new THREE.BufferAttribute(cloth, 3));
  }

  shadows(): this { this.group.traverse(o => { o.castShadow = true; }); return this; }
}

/** 손목에서 back 쪽으로 이어지는 소매. 끝단은 도톰하고 안으로 말려 팔과 틈이 없다. along은 끝단에서 잰 거리다. */
function tube(wrist: V, back: V): THREE.BufferGeometry {
  const ROUND = 28, rings: [number, number][] = [[0.012, 0.0285], [0.001, 0.035], [0, 0.037], [0.003, 0.039], [0.014, 0.0397], [0.028, 0.0393], [0.0315, 0.038], [0.0325, 0.038]];
  for (let d = 0.04; d < SLEEVE; d += 0.018) rings.push([d, 0.041 + 0.016 * Math.min(1, d / 0.3)]);
  const side = new THREE.Vector3(0, 0, 1).cross(back).normalize(), up = back.clone().cross(side), at: number[] = [], along: number[] = [], index: number[] = [];
  rings.forEach(([d, r], i) => {
    for (let k = 0; k <= ROUND; k++) {
      // 천이 접힌 주름. 비스듬히 감기고 끝단에서는 사라진다
      const a = k / ROUND * 2 * Math.PI, fold = Math.min(1, Math.max(0, d - 0.034) / 0.03) * (0.0022 * Math.sin(d * 95 + Math.sin(a) * 2.2) + 0.0014 * Math.sin(d * 210 + 2 * Math.cos(a + 1)));
      at.push(...wrist.clone().addScaledVector(back, CUFF + d).addScaledVector(side, Math.cos(a) * (r + fold)).addScaledVector(up, Math.sin(a) * (r + fold)).toArray());
      along.push(d);
      if (i && k) { const q = i * (ROUND + 1) + k; index.push(q - ROUND - 2, q - ROUND - 1, q - 1, q - 1, q - ROUND - 1, q); }
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('along', new THREE.Float32BufferAttribute(along, 1));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** 손가락 쪽(y)과 새끼손가락 쪽(x)으로 세운 손의 방향 */
function basis(y: V, x: V): THREE.Quaternion {
  y.normalize(); x.projectOnPlane(y).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
}
