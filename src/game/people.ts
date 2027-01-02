import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

import { ArmModel } from './arm.ts';
import type { Tint } from './arm.ts';
import type { Venue } from './venue.ts';

type V = THREE.Vector3;
export const LOOKS = ['hoodie', 'farmer', 'worker', 'punk', 'rocker', 'traveler', 'seorin', 'scholar', 'king'] as const;
export type Look = typeof LOOKS[number];
export type Gait = 'Idle_Neutral' | 'Walk' | 'Run';

/** 입의 모양. 모두 0이면 다문 입이다. open은 벌린 정도, round는 오므린 정도(-1이면 옆으로 벌림), smile은 입꼬리(-1이면 내림) */
export interface Mouth { open: number; round: number; smile: number }

/**
 * 손이 닿을 자리와 손가락이 향하는 쪽, 손바닥이 보는 쪽(모두 three 좌표).
 * touch는 손의 어디가 at에 닿는지로, 손목에서 손가락 쪽, 손바닥 쪽, 검지 쪽이며 단위는 손목에서 손가락 뿌리까지의 길이다.
 */
export interface Hand { at: V; dir?: V; palm?: V; fist?: boolean; touch?: Touch; /** 팔꿈치가 나오는 쪽 */ elbow?: V }

export type Touch = readonly [number, number, number];
/** 주먹 안의 빈 곳(쥔 물건이 지나가는 자리)과 편 손바닥의 겉면 */
const HOLLOW: Touch = [0.86, 0.14, -0.05], FLAT: Touch = [0.8, 0.4, 0];

/** 몸을 직접 움직일 때의 목표. 비운 곳은 걷기나 서 있기 동작을 그대로 쓴다. 왼쪽이 0번이다. */
export interface Posture {
  /** 목 아래쪽의 자리 */
  neck?: V;
  /** 골반의 자리. neck이 있으면 쓰지 않는다 */
  hip?: V;
  /** 엉덩이에서 목을 향하는 쪽 */
  spine?: V;
  hands?: [Hand | null, Hand | null];
  /** 발목의 자리 */
  feet?: [V | null, V | null];
  /** 무릎이 바깥으로 벌어지는 정도 0~1 */
  knees?: number;
  /** 시선. yaw는 물리 좌표와 같다 */
  look?: { yaw: number; pitch: number };
}

/** map은 손으로 그린 듯한 그림을 입은 인물에만 있다. 나머지는 단색 조각이고 colors로 칠한다 */
interface Template { scene: THREE.Object3D; height: number; colors: { name: string; color: number[] }[]; map: THREE.Texture | null; /** 키 위로 솟은 모자의 높이. 단위는 height와 같다 */ hat: number; /** 긴 자락이 옆으로 퍼진 만큼(m) */ skirt: number }
/** 긴 자락을 입으면 엎드릴 때 쥔 큐가 천 속으로 들어간다. 이만큼(m) 큐에서 비켜선다 */
const SKIRT: Partial<Record<Look, number>> = { scholar: 0.035, king: 0.045 };
/** 플레이어의 모습. 구경꾼과 헷갈리지 않는 것만 쓴다 */
const PLAYERS: readonly Look[] = ['hoodie', 'king', 'scholar', 'traveler', 'rocker', 'seorin'];
/** AI의 모습은 장소가 정한다. 한옥에서는 임금이 맞는다 */
export const aiLook = (venue: Venue): Look => venue === 'hanok' ? 'king' : 'seorin';
/** 이름마다 늘 같은 모습을 주되, 겹치면 뒷사람을 바꾼다. */
export function playerLooks(names: readonly string[]): Look[] {
  const looks: Look[] = [];
  for (const name of names) {
    let i = [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) % 9973, 7) % PLAYERS.length;
    while (looks.includes(PLAYERS[i])) i = (i + 1) % PLAYERS.length;
    looks.push(PLAYERS[i]);
  }
  return looks;
}

export interface People { /** 내 눈에 보이는 팔과, 그 팔에 입힐 내 모습의 색 */ arm: ArmModel; tint(look: Look): Tint; create(look: Look, heightCm: number, paint?: Record<string, string>): Person }

const UP = new THREE.Vector3(0, 1, 0);
const SIDES = ['L', 'R'] as const;
const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });

/** 모델은 작아서(합쳐서 3.3MB) 한꺼번에 읽는다. */
export async function loadPeople(anisotropy = 1): Promise<People> {
  const loader = new GLTFLoader();
  const [hand, ...files] = await Promise.all(['hand', ...LOOKS].map(l => loader.loadAsync(`${import.meta.env.BASE_URL}models/${l}.glb`)));
  // 동작은 첫 모델에만 들어 있다. 체형이 달라도 쓸 수 있게 회전과 몸통, 발의 자리만 쓴다
  const clips = files[0].animations.map(c => {
    c.tracks = c.tracks.filter(t => t.name.endsWith('.quaternion') || /^(Body|FootL|FootR)\.position$/.test(t.name));
    return c;
  });
  // 모자나 머리 모양에 상관없이 머리뼈 높이로 키를 잰다. 첫 모델은 모자가 없다
  const head = (o: THREE.Object3D) => o.getObjectByName('Head')!.getWorldPosition(new THREE.Vector3()).y;
  let ratio = 0;
  const templates = new Map<Look, Template>(files.map((f, i) => {
    const mesh = skinned(f.scene);
    f.scene.updateWorldMatrix(true, true);
    mesh.computeBoundingBox();
    ratio ||= mesh.boundingBox!.max.y / head(f.scene);
    const { map } = mesh.material as THREE.MeshStandardMaterial;
    if (map) map.anisotropy = anisotropy;
    // 그림을 입은 인물은 머리가 작아 비율이 다르므로 실제 키로 잰다. 갓이나 익선관의 높이는 키에 넣지 않는다(rig.ts가 적은 tall)
    const top = mesh.boundingBox!.max.y, height = map ? top * (mesh.userData.tall ?? 1) : head(f.scene) * ratio;
    return [LOOKS[i], { scene: f.scene, height, colors: mesh.userData.colors, map, hat: map ? top - height : 0, skirt: SKIRT[LOOKS[i]] ?? 0 }];
  }));
  const fist = fists(files[0].scene, clips.find(c => c.name === 'Punch_Left')!);
  const sleeve = skinned(hand.scene);
  (sleeve.material as THREE.MeshStandardMaterial).map!.anisotropy = anisotropy;
  const tints = new Map(LOOKS.map(l => [l, PAINTED[l] ?? tintOf(templates.get(l)!)]));
  return { arm: new ArmModel(hand.scene, sleeve), tint: look => tints.get(look)!, create: (look, heightCm, paint = {}) => new Person(templates.get(look)!, clips, fist, heightCm, paint) };
}

function skinned(o: THREE.Object3D): THREE.SkinnedMesh {
  let found: THREE.SkinnedMesh | null = null;
  o.traverse(c => { if (c instanceof THREE.SkinnedMesh) found = c; });
  return found!;
}

/** 주먹 지르는 동작에서 손가락 모양만 얻는다. */
function fists(scene: THREE.Object3D, punch: THREE.AnimationClip): Map<string, THREE.Quaternion> {
  const o = clone(scene), mixer = new THREE.AnimationMixer(o), found = new Map<string, THREE.Quaternion>();
  mixer.clipAction(punch).play();
  mixer.setTime(punch.duration * 0.4);
  o.traverse(b => { if (/^(Index|Middle|Ring|Pinky|Thumb)\d/.test(b.name)) found.set(b.name, b.quaternion.clone()); });
  return found;
}

export class Person {
  readonly group = new THREE.Group();
  /** 키(m) */
  height = 1.7;
  readonly mesh: THREE.SkinnedMesh;
  private readonly skin: THREE.MeshLambertMaterial;
  /** 비쳐 보일 때 몸속이 겹쳐 보이지 않게 깊이만 먼저 그린다 */
  private readonly mask: THREE.SkinnedMesh;
  private alpha = 1;
  private readonly natural: number;
  /** 키 위로 솟은 모자의 높이(m) */
  get hat(): number { return this.tip * this.group.scale.y; }
  private readonly tip: number;
  /** 긴 자락이 옆으로 퍼진 만큼(m) */
  readonly skirt: number;
  private readonly bones = new Map<string, THREE.Object3D>();
  private readonly mixer: THREE.AnimationMixer;
  private readonly actions = new Map<string, THREE.AnimationAction>();
  private readonly fist: Map<string, THREE.Quaternion>;
  /** 머리가 앞을 볼 때의 회전(몸 기준) */
  private readonly headRest: THREE.Quaternion;
  private readonly shin: [number, number];
  private readonly twists: Record<'L' | 'R', THREE.Object3D[]>;
  private readonly wristRest: Record<'L' | 'R', THREE.Quaternion>;
  /** 지금 입의 모양. 얼굴의 뼈가 없는 인물은 움직이지 않는다 */
  readonly mouth: Mouth = { open: 0, round: 0, smile: 0 };
  private gait: Gait = 'Idle_Neutral';
  /** 동작만으로 만든 자세. 덧씌운 자세를 지우고 다음 동작을 이어 가는 데 쓴다 */
  private readonly plain: { bone: THREE.Object3D; at: V; turn: THREE.Quaternion }[] = [];
  private readonly q = new THREE.Quaternion();
  private readonly r = new THREE.Quaternion();
  private readonly v = new THREE.Vector3();

  constructor(from: Template, clips: THREE.AnimationClip[], fist: Map<string, THREE.Quaternion>, heightCm: number, paint: Record<string, string>) {
    const body = clone(from.scene);
    this.natural = from.height;
    this.tip = from.hat;
    this.skirt = from.skirt;
    this.fist = fist;
    this.mesh = skinned(body);
    const geometry = this.mesh.geometry.clone();
    // 눈썹과 속눈썹은 그림의 투명한 곳을 오려 낸다. 머리카락과 옷깃은 얇은 한 겹이라 안쪽도 그린다
    if (from.map) this.skin = new THREE.MeshLambertMaterial({ map: from.map, vertexColors: geometry.hasAttribute('color'), alphaTest: 0.5, side: THREE.DoubleSide });
    else { this.skin = material.clone(); geometry.setAttribute('color', paintParts(geometry, from.colors, paint)); }
    this.mesh.geometry = geometry;
    this.mesh.material = this.skin;
    this.mesh.castShadow = true;
    // 동작에 따라 모양이 바뀌므로 넉넉한 공 하나로 화면 밖인지 가린다
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, from.height * 0.5, 0), from.height + from.hat);
    this.mask = new THREE.SkinnedMesh(geometry, new THREE.MeshBasicMaterial({ ...(from.map && { map: from.map, alphaTest: 0.5, side: THREE.DoubleSide }), colorWrite: false, transparent: true, polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 2 }));
    this.mask.bind(this.mesh.skeleton, this.mesh.bindMatrix);
    this.mask.boundingSphere = this.mesh.boundingSphere;
    this.mask.renderOrder = 1;
    this.mask.visible = false;
    this.mesh.parent!.add(this.mask);
    body.traverse(b => { this.bones.set(b.name, b); if (b instanceof THREE.Bone) this.plain.push({ bone: b, at: b.position.clone(), turn: b.quaternion.clone() }); });
    this.group.add(body);
    this.group.updateWorldMatrix(true, true);
    this.headRest = this.bone('Head').getWorldQuaternion(new THREE.Quaternion());
    this.shin = [0, 1].map(i => this.at(`LowerLeg${SIDES[i]}`).distanceTo(this.at(`Foot${SIDES[i]}`))) as [number, number];
    const twists = (s: string) => [`Twist1${s}`, `Twist2${s}`].flatMap(n => this.bones.get(n) ?? []);
    this.twists = { L: twists('L'), R: twists('R') };
    this.wristRest = { L: this.bone('WristL').quaternion.clone(), R: this.bone('WristR').quaternion.clone() };
    this.mixer = new THREE.AnimationMixer(body);
    for (const c of clips) if (c.name !== 'Punch_Left') {
      const a = this.mixer.clipAction(c);
      a.play().setEffectiveWeight(c.name === this.gait ? 1 : 0);
      this.actions.set(c.name, a);
    }
    this.mixer.setTime(Math.random() * 5);
    this.resize(heightCm);
  }

  /** 몸의 진하기를 a로 서서히 바꾼다. */
  fade(a: number, dt: number): number {
    this.alpha += (a - this.alpha) * (1 - Math.exp(-dt * 9));
    if (Math.abs(a - this.alpha) < 0.01) this.alpha = a;
    const thin = this.alpha < 1;
    if (this.skin.transparent !== thin) { this.skin.transparent = thin; this.skin.needsUpdate = true; this.mesh.renderOrder = thin ? 2 : 0; }
    this.skin.opacity = this.alpha;
    // 오려 내는 기준도 함께 낮추지 않으면 흐려진 몸이 통째로 사라진다
    if (this.skin.map) this.skin.alphaTest = 0.5 * this.alpha;
    this.mask.visible = thin;
    return this.alpha;
  }

  resize(heightCm: number): void {
    this.height = heightCm / 100;
    this.group.scale.setScalar(this.height / this.natural);
  }

  /** 발의 자리와 바라보는 쪽, 바닥에서 뜬 높이. 좌표는 three, yaw는 물리와 같다. */
  place(x: number, z: number, yaw: number, up = 0): void {
    this.group.position.set(x, up, z);
    this.group.rotation.y = yaw + Math.PI / 2;
  }

  /** 걷는 속도(m/s)에 맞춰 동작을 섞고 시간을 진행한다. 뒤로 걸으면 거꾸로 돌린다. */
  animate(dt: number, speed: number, backward = false): void {
    this.gait = speed < 0.15 ? 'Idle_Neutral' : speed < 2.3 ? 'Walk' : 'Run';
    const pace = this.height / 1.7;
    for (const [name, a] of this.actions) {
      const goal = name === this.gait ? 1 : 0, now = a.getEffectiveWeight();
      a.setEffectiveWeight(now + (goal - now) * (1 - Math.exp(-dt * 10)));
      a.setEffectiveTimeScale(name === 'Walk' ? (backward ? -1 : 1) * speed / (1.35 * pace) : name === 'Run' ? speed / (3.6 * pace) : 1);
    }
    // 바뀐 것이 없으면 뼈에 다시 쓰지 않는 믹서라, 덧씌운 자세를 먼저 지워야 한다
    for (const p of this.plain) { p.bone.position.copy(p.at); p.bone.quaternion.copy(p.turn); }
    this.mixer.update(dt);
    for (const p of this.plain) { p.at.copy(p.bone.position); p.turn.copy(p.bone.quaternion); }
    for (const s of SIDES) this.wring(s);
    this.speak();
    this.group.updateWorldMatrix(true, true);
  }

  /** 얼굴의 뼈를 입의 모양대로 옮긴다. 뼈의 기준은 위가 z, 앞이 -y이고 1m가 0.01이다. */
  private speak(): void {
    const jaw = this.bones.get('Jaw'), { open, round, smile } = this.mouth;
    if (!jaw) return;
    const move = (name: string, x: number, y: number, z: number) => { const b = this.bone(name); b.position.add(this.v.set(x, y, z).multiplyScalar(1e-5).applyQuaternion(b.quaternion)); };
    jaw.quaternion.multiply(this.q.setFromAxisAngle(this.v.set(1, 0, 0), open * 0.26));
    const tight = Math.max(0, round), wide = Math.max(0, -round);
    move('LipLow', 0, -3 * tight, -1.5 * open + 1.5 * tight);
    move('LipTop', 0, -3.5 * tight, 2 * open - tight);
    SIDES.forEach((s, i) => { const out = i === 0 ? 1 : -1; move(`Mouth${s}`, out * (-6 * tight + 3 * wide + 3 * Math.max(0, smile)), -2 * tight + 1.5 * Math.abs(smile), -2.5 * open + 5.5 * smile); });
  }

  /** animate로 만든 자세 위에 목표를 k(0~1)만큼 덧씌운다. */
  pose(p: Posture, k = 1): void {
    if (k <= 0) return;
    const body = this.bone('Body');
    if (p.spine) {
      const line = () => this.at('Neck').sub(this.at('Body')).normalize(), goal = line().lerp(p.spine, k).normalize();
      // 등뼈를 따라 고르게 굽힌다. 한 번으로는 덜 굽으므로 목이 제자리에 올 때까지 되풀이한다
      for (let i = 0; i < 4; i++) {
        const part = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(line(), goal), 0.4);
        for (const name of ['Body', 'Abdomen', 'Torso', 'Chest']) this.spin(this.bone(name), part);
      }
    }
    if (p.neck || p.hip) {
      const move = (p.neck ? p.neck.clone().sub(this.at('Neck')) : p.hip!.clone().sub(this.at('Body'))).multiplyScalar(k);
      const to = this.at('Body').add(move);
      body.position.copy(body.parent!.worldToLocal(to));
      body.updateWorldMatrix(false, true);
    }
    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(this.group.quaternion), left = new THREE.Vector3(1, 0, 0).applyQuaternion(this.group.quaternion);
    SIDES.forEach((s, i) => {
      const out = i === 0 ? 1 : -1, foot = this.bone(`Foot${s}`);
      const goal = p.feet?.[i];
      if (goal || p.neck || p.hip || p.spine) {
        const ankle = goal ? this.at(`Foot${s}`).lerp(goal, k) : this.at(`Foot${s}`);
        const knee = forward.clone().addScaledVector(left, out * (0.15 + 1.2 * (p.knees ?? 0)));
        const end = this.bend(`UpperLeg${s}`, `LowerLeg${s}`, this.shin[i] * this.group.scale.y, ankle, knee);
        foot.position.copy(foot.parent!.worldToLocal(end));
        foot.updateWorldMatrix(false, true);
      }
      const hand = p.hands?.[i];
      if (hand) this.reach(s, out, hand, left, forward, k);
    });
    if (p.look) {
      const head = this.bone('Head');
      this.q.setFromEuler(new THREE.Euler(-p.look.pitch, p.look.yaw + Math.PI / 2, 0, 'YXZ')).multiply(this.headRest);
      this.r.copy(head.parent!.getWorldQuaternion(new THREE.Quaternion())).invert().multiply(this.q);
      head.quaternion.slerp(this.r, k);
      head.updateWorldMatrix(false, true);
    }
  }

  /** 지금 화면에 보이는 관절의 자리 */
  at(name: string): V { return this.bone(name).getWorldPosition(new THREE.Vector3()); }

  /** 주먹 안의 자리. 손에 든 물건을 그릴 때 쓴다. */
  hollow(s: 'L' | 'R'): V {
    const wrist = this.at(`Wrist${s}`), dir = this.at(`Middle2${s}`).sub(wrist), size = dir.length();
    dir.normalize();
    return wrist.add(inHand(HOLLOW, dir, this.facing(s, dir), s).multiplyScalar(size));
  }

  /** 손바닥이 보는 쪽. 손가락 뿌리(이름 끝이 2)로 잰다. 끝이 1인 뼈는 모두 손목 바로 앞에 겹쳐 있다. */
  private facing(s: 'L' | 'R', dir: V): V { return this.at(`Index2${s}`).sub(this.at(`Pinky2${s}`)).cross(dir).multiplyScalar(s === 'L' ? -1 : 1).projectOnPlane(dir).normalize(); }

  dispose(): void { this.mesh.geometry.dispose(); this.mesh.skeleton.dispose(); this.skin.dispose(); (this.mask.material as THREE.Material).dispose(); }

  private bone(name: string): THREE.Object3D { return this.bones.get(name)!; }

  private reach(s: 'L' | 'R', out: number, hand: Hand, left: V, forward: V, k: number): void {
    const wrist = this.bone(`Wrist${s}`), size = this.at(`Wrist${s}`).distanceTo(this.at(`Middle2${s}`));
    const touch = hand.touch ?? (hand.fist ? HOLLOW : FLAT), dir = hand.dir ?? hand.at.clone().sub(this.at(`UpperArm${s}`)).normalize();
    const goal = hand.at.clone().addScaledVector(inHand(touch, dir, hand.palm?.clone().projectOnPlane(dir).normalize() ?? null, s), -size);
    const now = this.at(`Wrist${s}`), fore = now.distanceTo(this.at(`LowerArm${s}`));
    const elbow = hand.elbow ?? new THREE.Vector3(0, -0.8, 0).addScaledVector(left, out * 0.6).addScaledVector(forward, -0.5);
    // 모델의 팔이 짧아, 모자라면 표가 나지 않을 만큼만 늘인다
    const to = now.lerp(goal, k), shoulder = this.at(`UpperArm${s}`), full = shoulder.distanceTo(this.at(`LowerArm${s}`)) + fore;
    const stretch = Math.min(1.3, Math.max(1, shoulder.distanceTo(to) / (full * 0.985)));
    if (stretch > 1) { this.bone(`LowerArm${s}`).position.multiplyScalar(stretch); wrist.position.multiplyScalar(stretch); for (const t of this.twists[s]) t.position.multiplyScalar(stretch); this.bone(`UpperArm${s}`).updateWorldMatrix(false, true); }
    this.bend(`UpperArm${s}`, `LowerArm${s}`, fore * stretch, to, elbow);
    if (hand.dir) {
      const turn = new THREE.Quaternion().setFromUnitVectors(this.at(`Middle2${s}`).sub(this.at(`Wrist${s}`)).normalize(), hand.dir);
      this.spin(wrist, new THREE.Quaternion().slerp(turn, k));
      if (hand.palm) {
        const axis = hand.dir, facing = this.facing(s, axis), want = hand.palm.clone().projectOnPlane(axis).normalize();
        const angle = Math.atan2(axis.dot(facing.clone().cross(want)), facing.dot(want));
        this.spin(wrist, new THREE.Quaternion().setFromAxisAngle(axis, angle * k));
      }
    }
    if (hand.fist) {
      for (const [name, q] of this.fist) if (name.endsWith(s)) this.bone(name).quaternion.slerp(q, k);
      wrist.updateWorldMatrix(false, true);
    }
    this.wring(s);
  }

  /** 손목이 돌아간 만큼 아래팔을 손목 쪽으로 갈수록 더 비튼다. 비트는 뼈는 그림을 입은 인물에만 있다. */
  private wring(s: 'L' | 'R'): void {
    const twists = this.twists[s];
    if (!twists.length) return;
    const wrist = this.bone(`Wrist${s}`), axis = wrist.position.clone().normalize(), q = this.q.copy(wrist.quaternion).multiply(this.r.copy(this.wristRest[s]).invert());
    let angle = 2 * Math.atan2(q.x * axis.x + q.y * axis.y + q.z * axis.z, q.w);
    if (angle > Math.PI) angle -= 2 * Math.PI; else if (angle < -Math.PI) angle += 2 * Math.PI;
    twists.forEach((t, i) => t.quaternion.setFromAxisAngle(axis, angle * (i + 1) / twists.length));
  }

  /** 두 마디(팔, 다리)를 굽혀 끝을 goal에 놓는다. pole은 팔꿈치나 무릎이 나오는 쪽. 닿은 자리를 돌려준다. */
  private bend(upper: string, lower: string, second: number, goal: V, pole: V): V {
    const a = this.bone(upper), b = this.bone(lower), root = this.at(upper), first = root.distanceTo(this.at(lower));
    const dir = goal.clone().sub(root), reach = Math.min(Math.max(dir.length(), Math.abs(first - second) + 0.01), (first + second) * 0.999);
    dir.normalize();
    const along = (first * first - second * second + reach * reach) / (2 * reach), off = Math.sqrt(Math.max(0, first * first - along * along));
    const side = pole.clone().projectOnPlane(dir).normalize();
    this.aim(a, root.clone().addScaledVector(dir, along).addScaledVector(side, off));
    const end = root.addScaledVector(dir, reach);
    this.aim(b, end);
    return end;
  }

  /** 뼈(길이 방향은 +y)가 to를 향하게 한다. */
  private aim(bone: THREE.Object3D, to: V): void {
    const now = UP.clone().applyQuaternion(bone.getWorldQuaternion(this.q));
    this.spin(bone, new THREE.Quaternion().setFromUnitVectors(now, to.clone().sub(bone.getWorldPosition(new THREE.Vector3())).normalize()));
  }

  /** 화면 기준의 회전을 뼈에 더한다. */
  private spin(bone: THREE.Object3D, turn: THREE.Quaternion): void {
    const world = bone.getWorldQuaternion(this.q).premultiply(turn);
    bone.quaternion.copy(bone.parent!.getWorldQuaternion(this.r).invert().multiply(world));
    bone.updateWorldMatrix(false, true);
  }
}

/** 손 안의 자리를 손목에서 잰 방향으로 바꾼다. 손바닥 쪽을 모르면 손가락 쪽으로만 잰다. */
function inHand([along, deep, index]: Touch, dir: V, palm: V | null, s: 'L' | 'R'): V {
  const v = dir.clone().multiplyScalar(along);
  return palm ? v.addScaledVector(palm, deep).addScaledVector(dir.clone().cross(palm), s === 'L' ? -index : index) : v;
}

/** 원본 파일의 색이 어둡게 변환되어 있어 밝힌다. */
const lit = (color: readonly number[]) => { const bright = Math.min(1.9, 0.82 / Math.max(...color.slice(0, 3))); return color.slice(0, 3).map(v => v * bright + 0.004); };

/** 그림을 입은 인물은 색을 그림에서 눈으로 옮겨 적는다. 서린은 걷어 올린 소매 아래가 맨팔이고, 왼손에 세 손가락 장갑을 꼈다 */
const tint = (skin: string, nail: string, sleeve: string | null, cuff: string | null, glove: string | null): Tint => { const c = (s: string | null) => s === null ? null : new THREE.Color(s); return { skin: c(skin)!, nail: c(nail)!, sleeve: c(sleeve), cuff: c(cuff), glove: c(glove) }; };
const PAINTED: Partial<Record<Look, Tint>> = {
  seorin: tint('#d8a58c', '#2a1a24', null, null, '#3b3842'),
  scholar: tint('#cf9c80', '#e2b09a', '#8dbdb0', '#f4efe4', null),
  king: tint('#cf9c80', '#e2b09a', '#b02c31', '#20458c', null),
};

/** 손과 아래팔에 가장 많이 쓴 색으로 피부와 소매를 알아낸다. 아래팔이 살색이면 맨팔이다. */
function tintOf({ scene, colors }: Template): Tint {
  const mesh = skinned(scene), { _part: parts, skinIndex, skinWeight } = mesh.geometry.attributes, hand = new Map<number, number>(), fore = new Map<number, number>();
  for (let i = 0; i < parts.count; i++) {
    const strongest = [1, 2, 3].reduce((m, k) => skinWeight.getComponent(i, k) > skinWeight.getComponent(i, m) ? k : m, 0), bone = mesh.skeleton.bones[skinIndex.getComponent(i, strongest)].name;
    const tally = /^(Wrist|Index|Middle|Ring|Pinky|Thumb)/.test(bone) ? hand : bone.startsWith('LowerArm') ? fore : null;
    tally?.set(parts.getX(i), (tally.get(parts.getX(i)) ?? 0) + 1);
  }
  const most = (m: Map<number, number>) => [...m].sort((a, b) => b[1] - a[1])[0][0], color = (i: number) => new THREE.Color().fromArray(lit(colors[i].color));
  const skin = most(hand), cloth = most(fore), hem = [...fore.keys()].find(k => k !== skin && k !== cloth), tone = color(skin);
  return { skin: tone, nail: tone.clone().lerp(new THREE.Color('#f3c9b4'), 0.45), sleeve: cloth === skin ? null : color(cloth), cuff: cloth === skin || hem === undefined ? null : color(hem), glove: null };
}

/** 재질 이름별 색을 꼭짓점마다 칠한다. paint로 옷과 머리 색을 바꾼다. */
function paintParts(geometry: THREE.BufferGeometry, colors: Template['colors'], paint: Record<string, string>): THREE.BufferAttribute {
  const parts = geometry.getAttribute('_part'), out = new Float32Array(parts.count * 3), c = new THREE.Color();
  const palette = colors.map(({ name, color }) => paint[name] ? c.set(paint[name]).toArray() : lit(color));
  for (let i = 0; i < parts.count; i++) out.set(palette[parts.getX(i)], i * 3);
  return new THREE.BufferAttribute(out, 3);
}
