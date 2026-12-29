import * as THREE from 'three';
import type { AvatarPose } from '../../shared/protocol.ts';
import { toThree } from './coords.ts';
import { buildDrink, DRINK_TIME } from './drink.ts';
import { haka } from './haka.ts';
import type { Hand, Look, People, Person, Posture } from './people.ts';
import { ANKLE, frame } from './postures.ts';
import type { Frame } from './postures.ts';
import { ease } from './shapes.ts';

type V = THREE.Vector3;
const UP = new THREE.Vector3(0, 1, 0);
/** 마시기 시작한 뒤 seconds초에 입에 댄 정도 0~1 */
const sipping = (seconds: number) => { const t = seconds / DRINK_TIME; return Math.min(ease((t - 0.25) / 0.15), ease((0.9 - t) / 0.12)); };

/** 플레이어의 모습. 받은 눈과 발의 위치 사이에 몸을 이어 그린다. 사람 모델을 읽기 전에는 단순한 몸으로 보인다. */
export class Avatar {
  readonly group = new THREE.Group();
  /** 부드럽게 따라가는 현재 자세 */
  private shown: AvatarPose | null = null;
  private target: AvatarPose | null = null;
  private height = 1.7;
  private readonly head = new THREE.Group();
  private readonly shirt = new THREE.MeshStandardMaterial({ color: '#8c2f39', roughness: 0.9 });
  private readonly limbs: Record<'torso' | 'neck' | 'legL' | 'legR' | 'armL' | 'armR', THREE.Mesh>;
  private readonly hands: [THREE.Mesh, THREE.Mesh];
  /** 단순한 몸 */
  private readonly plain = new THREE.Group();
  private person: Person | null = null;
  private wearing = '';
  private readonly cans = { soda: buildDrink('soda'), beer: buildDrink('beer') };
  /** 지금 자세와 바로 앞 자세. 바뀔 때 둘을 섞는다 */
  private kind = 'walk';
  private blend = 1;
  private past: Posture = {};
  private now: Posture = {};
  /** 서서 하는 동작을 시작한 뒤 지난 시간 */
  private acting = 0;
  private speed = 0;
  private backward = false;
  private dt = 0;

  constructor() {
    const skin = new THREE.MeshStandardMaterial({ color: '#d9a07c', roughness: 0.7 });
    const pants = new THREE.MeshStandardMaterial({ color: '#23282e', roughness: 0.9 });
    const hair = new THREE.MeshStandardMaterial({ color: '#1c1512', roughness: 0.8 });
    const add = (geometry: THREE.BufferGeometry, material: THREE.Material, to: THREE.Object3D = this.plain) => {
      const m = new THREE.Mesh(geometry, material);
      m.castShadow = true;
      to.add(m);
      return m;
    };
    // 길이 1인 원기둥을 두 점 사이에 맞춰 늘인다
    const limb = (top: number, bottom: number, material: THREE.Material) => add(new THREE.CylinderGeometry(top, bottom, 1, 14), material);
    this.limbs = {
      torso: limb(0.17, 0.14, this.shirt), neck: limb(0.05, 0.06, skin),
      legL: limb(0.085, 0.05, pants), legR: limb(0.085, 0.05, pants), armL: limb(0.055, 0.035, this.shirt), armR: limb(0.055, 0.035, this.shirt),
    };
    this.hands = [add(new THREE.SphereGeometry(0.045, 14, 10), skin), add(new THREE.SphereGeometry(0.045, 14, 10), skin)];
    // 머리: 원점이 눈이고 앞은 -z
    add(new THREE.SphereGeometry(0.105, 24, 18), skin, this.head).position.set(0, 0, 0.085);
    const cap = add(new THREE.SphereGeometry(0.112, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, this.head);
    cap.position.set(0, 0.015, 0.093);
    add(new THREE.BoxGeometry(0.025, 0.035, 0.03), skin, this.head).position.set(0, -0.025, -0.025);
    this.head.rotation.order = 'YXZ';
    this.plain.add(this.head);
    this.group.add(this.plain, this.cans.soda, this.cans.beer);
    this.cans.soda.visible = this.cans.beer.visible = false;
    this.group.visible = false;
  }

  get where(): { x: number; y: number } | null { return this.shown && { x: this.shown.fx, y: this.shown.fy }; }
  get act(): AvatarPose['act'] { return this.target?.act ?? null; }

  /** 사람 모델을 입힌다. */
  wear(people: People, look: Look): void {
    if (this.wearing === look) return;
    this.wearing = look;
    if (this.person) { this.group.remove(this.person.group); this.person.dispose(); }
    this.person = people.create(look, this.height * 100);
    this.group.add(this.person.group);
    this.plain.visible = false;
  }

  /** 새 자세를 받는다. null이면 숨긴다. */
  set(pose: AvatarPose | null, heightCm = this.height * 100, color?: string): void {
    this.target = pose;
    this.height = heightCm / 100;
    this.person?.resize(heightCm);
    if (color) this.shirt.color.set(color);
    if (!pose) { this.shown = null; this.group.visible = false; }
  }

  /** 받은 자세를 향해 부드럽게 옮긴 뒤 몸을 다시 맞춘다. 보여 줄 큐의 자세를 돌려준다. */
  update(dt: number): AvatarPose | null {
    const t = this.target;
    if (!t) return null;
    const k = this.shown ? 1 - Math.exp(-dt * 14) : 1, s = this.shown ?? t;
    const mix = (a: number, b: number) => a + (b - a) * k;
    const turn = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    const cue = t.cue && s.cue ? {
      yaw: turn(s.cue.yaw, t.cue.yaw), lift: mix(s.cue.lift, t.cue.lift), side: mix(s.cue.side, t.cue.side), top: mix(s.cue.top, t.cue.top), gap: mix(s.cue.gap, t.cue.gap),
    } : t.cue;
    if (dt > 0) {
      // 엎드리면 발의 자리가 한 번에 바뀌므로 걸을 때만 속도를 잰다
      const dx = t.cue || s.cue ? 0 : (t.fx - s.fx) * k / dt, dy = t.cue || s.cue ? 0 : (t.fy - s.fy) * k / dt;
      this.speed += (Math.hypot(dx, dy) - this.speed) * Math.min(1, dt * 10);
      this.backward = dx * Math.cos(t.yaw) + dy * Math.sin(t.yaw) < -0.1;
    }
    this.acting = t.act && t.act === s.act ? this.acting + dt : 0;
    this.dt = dt;
    this.shown = {
      x: mix(s.x, t.x), y: mix(s.y, t.y), z: mix(s.z, t.z), yaw: turn(s.yaw, t.yaw), pitch: mix(s.pitch, t.pitch),
      fx: mix(s.fx, t.fx), fy: mix(s.fy, t.fy), cue, act: t.act,
    };
    this.group.visible = true;
    return this.shown;
  }

  /** tip과 toButt는 이 사람이 든 큐의 팁 위치와 손잡이 방향(three 좌표)이다. */
  fit(tip: V, toButt: V): void {
    if (this.person) return this.fitPerson(this.person, tip, toButt);
    const p = this.shown!, h = this.height;
    const eye = toThree(p.x, p.y, p.z), forward = toThree(Math.cos(p.yaw), Math.sin(p.yaw), 0), right = toThree(Math.sin(p.yaw), -Math.cos(p.yaw), 0);
    this.head.position.copy(eye);
    this.head.rotation.set(p.pitch, p.yaw - Math.PI / 2, 0);

    const neck = eye.clone().addScaledVector(forward, -0.1).add(new THREE.Vector3(0, -0.15, 0));
    const feet = toThree(p.fx, p.fy, 0);
    const hip = feet.clone().setY(h * 0.53);
    // 테이블 안쪽 공을 칠 때는 몸이 늘어나지 않게 엉덩이를 앞으로 옮긴다
    const spine = hip.clone().sub(neck), longest = h * 0.34;
    if (spine.length() > longest) hip.copy(neck).addScaledVector(spine.normalize(), longest);
    if (p.cue) hip.y = Math.max(hip.y, 0.95);

    const at = (base: V, side: number, up = 0) => base.clone().addScaledVector(right, side).add(new THREE.Vector3(0, up, 0));
    this.stretch(this.limbs.neck, neck.clone().add(new THREE.Vector3(0, 0.1, 0)), neck);
    this.stretch(this.limbs.torso, neck, hip);
    this.stretch(this.limbs.legL, at(hip, -0.08), at(feet, -0.12));
    this.stretch(this.limbs.legR, at(hip, 0.08), at(feet, 0.12));

    // 왼손은 큐 앞쪽(브리지), 오른손은 손잡이. 서 있으면 오른손으로만 들고, 초크칠할 때는 오른손이 팁으로 간다
    const along = (d: number) => tip.clone().addScaledVector(toButt, d);
    const left = p.cue ? along(0.2) : p.act === 'chalk' ? along(0.45) : at(feet, -0.27, h * 0.45);
    const rightHand = p.cue ? along(1.05) : p.act === 'chalk' ? along(-0.02) : along(0.5);
    this.stretch(this.limbs.armL, at(neck, -0.17, -0.04), left);
    this.stretch(this.limbs.armR, at(neck, 0.17, -0.04), rightHand);
    this.hands[0].position.copy(left);
    this.hands[1].position.copy(rightHand);
  }

  private fitPerson(person: Person, tip: V, toButt: V): void {
    const p = this.shown!, h = this.height, feet = toThree(p.fx, p.fy, 0);
    person.place(feet.x, feet.z, p.yaw);
    person.animate(this.dt, this.speed, this.backward);

    const f = frame(feet.x, feet.z, p.yaw, h), along = (d: number) => tip.clone().addScaledVector(toButt, d);
    const kind = p.cue ? 'stance' : p.act ?? 'walk', look = { yaw: p.yaw, pitch: p.pitch };
    const grip = { at: along(0.5), dir: f.dir(-0.25, 0, 1), palm: f.dir(-1, 0, 0), fist: true };
    let next: Posture = { look, hands: [null, grip] };
    if (p.cue) next = this.stance(tip, toButt, look);
    else if (p.act === 'chalk') {
      const rub = 0.006 * Math.sin(this.acting * 14);
      next = { look: { yaw: p.yaw, pitch: -0.35 }, hands: [{ at: along(0.42), dir: f.dir(0.3, 0, 1), palm: f.dir(1, 0, 0), fist: true }, { at: along(-0.012).addScaledVector(f.dir(1, 0, 0), 0.02 + rub), dir: f.dir(-0.7, 0.1, 0.7), palm: f.dir(0, -1, 0), fist: true }] };
    } else if (p.act === 'haka') next = haka(f, p.yaw, this.acting);
    else if (p.act) next = this.drinking(f, p.act, grip);

    if (kind !== this.kind) { this.kind = kind; this.past = this.now; this.blend = 0; }
    this.now = next;
    this.blend = Math.min(1, this.blend + this.dt * 4);
    const k = ease(this.blend);
    if (k < 1) person.pose(this.past, 1 - k);
    person.pose(next, k);

    for (const c of ['soda', 'beer'] as const) this.cans[c].visible = p.act === c;
    if (p.act === 'soda' || p.act === 'beer') {
      const can = this.cans[p.act], sip = sipping(this.acting), up = f.dir(0, 1 - sip * 1.05, -sip);
      can.quaternion.setFromUnitVectors(UP, up);
      can.position.copy(person.palm('L')).addScaledVector(up, -0.06);
    }
  }

  /** 엎드려 겨냥하는 몸. 왼손은 천 위에서 큐를 받치고 오른팔은 팔꿈치를 들어 큐를 쥔다. */
  private stance(tip: V, toButt: V, look: { yaw: number; pitch: number }): Posture {
    const p = this.shown!, h = this.height, eye = toThree(p.x, p.y, p.z), f = frame(p.fx, -p.fy, p.yaw, h);
    const front = f.dir(0, 0, 1), cp = Math.cos(p.pitch), sp = Math.sin(p.pitch);
    const neck = eye.addScaledVector(f.dir(0, cp, -sp), -0.075 * h).addScaledVector(f.dir(0, sp, cp), -0.06 * h).add(new THREE.Vector3(0, -0.03 * h, 0)).addScaledVector(front, -0.02 * h);
    const length = 0.352 * h, up = Math.min(length * 0.98, Math.max(0.05, neck.y - 0.45 * h)), back = Math.sqrt(length * length - up * up);
    const along = (d: number) => tip.clone().addScaledVector(toButt, d);
    // 공이 가까우면 골반이 뒤로 빠지므로 발도 따라 물러선다
    const step = Math.min(0, neck.clone().sub(f.at(0, 0, 0)).dot(front) / h - back / h + 0.08);
    return {
      neck, spine: f.dir(0, up, back), look, knees: 0.1,
      feet: [f.at(-0.09, ANKLE, step + 0.1), f.at(0.1, ANKLE, step - 0.1)],
      hands: [
        { at: along(0.2).add(new THREE.Vector3(0, -0.018, 0)), dir: f.dir(0.25, -0.12, 1), palm: f.dir(0, -1, 0) },
        { at: along(1.02), dir: f.dir(-0.1, -1, 0.05), palm: f.dir(-1, 0, 0), fist: true, elbow: f.dir(0.35, 1, -0.6) },
      ],
    };
  }

  private drinking(f: Frame, act: 'soda' | 'beer', grip: Hand): Posture {
    const p = this.shown!, sip = sipping(this.acting), long = act === 'beer' ? 0.05 : 0;
    const low = f.at(-0.1, 0.62, 0.24), mouth = toThree(p.x, p.y, p.z).addScaledVector(f.dir(0, 0, 1), 0.135 + long).add(new THREE.Vector3(0, -0.075 + 0.03, 0));
    return {
      look: { yaw: p.yaw, pitch: 0.3 * sip },
      hands: [{ at: low.lerp(mouth, sip), dir: f.dir(1, 0.1, 0.35), palm: f.dir(0.3, 0, -1), fist: true, elbow: f.dir(-1, -0.4, 0.2) }, grip],
    };
  }

  /** 서 있을 때 큐를 드는 자리 */
  heldCue(): { tip: V; toButt: V } {
    const p = this.shown!, cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    if (p.act === 'chalk') return { tip: toThree(p.x + cos * 0.38, p.y + sin * 0.38, p.z - 0.18), toButt: toThree(cos * 0.1, sin * 0.1, -1).normalize() };
    return { tip: toThree(p.x + sin * 0.34 + cos * 0.2, p.y - cos * 0.34 + sin * 0.2, 1.42), toButt: new THREE.Vector3(0, -1, 0) };
  }

  private stretch(m: THREE.Mesh, top: V, bottom: V): void {
    const d = top.clone().sub(bottom), length = Math.max(0.001, d.length());
    m.position.copy(bottom).addScaledVector(d, 0.5);
    m.scale.set(1, length, 1);
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(length));
  }
}
