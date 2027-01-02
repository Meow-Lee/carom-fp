import * as THREE from 'three';
import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { isDance } from '../../shared/protocol.ts';
import type { AvatarPose } from '../../shared/protocol.ts';
import { around, takeStance } from './bridge.ts';
import type { Form, Stand } from './bridge.ts';
import { toThree } from './coords.ts';
import { buildBeer, DRINK_TIME } from './drink.ts';
import { beatsOf, dance, danceTurn } from './dance.ts';
import { cheer, follow, REST, SIP, Speech } from './mouth.ts';
import type { Hand, Look, People, Person, Posture } from './people.ts';
import { ANKLE, frame } from './postures.ts';
import type { Frame } from './postures.ts';
import { TABLE_HEIGHT } from './player.ts';
import { ease } from './shapes.ts';

type V = THREE.Vector3;
const UP = new THREE.Vector3(0, 1, 0);
/** 마시기 시작한 뒤 seconds초에 입에 댄 정도 0~1 */
const sipping = (seconds: number) => { const t = seconds / DRINK_TIME; return Math.min(ease((t - 0.25) / 0.15), ease((0.9 - t) / 0.12)); };

/** 엎드리거나 일어나는 데 걸리는 시간(초) */
const SETTLE = 0.6;
/** 친 순간부터 큐가 공에 닿고, 따라 나가 멈추는 때(초)와 나가는 거리(m) */
const HIT = 0.035, THROUGH = 0.12, FOLLOW = -0.13;
export interface Layout { table: Table; balls: readonly Point[]; cueBall: number }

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
  /** 엎드린 정도 0~1과, 그때의 자세. body는 화면에 보이는 부드러운 자세다 */
  private settle = 0;
  private stand: Stand | null = null;
  private body: (Stand & { spot: V }) | null = null;
  /** 큐를 쥔 손. 1이면 오른손, -1이면 왼손이고 바꿔 쥘 때 그 사이를 지난다 */
  private side = 1;
  /** 지금 몸이 따르는 손과 바라는 자세 */
  private form: Form = {};
  /** 엎드리기 전이나 일어난 뒤의 발 자리 */
  private walkAt: Point = { x: 0, y: 0 };
  /** 지금 서 있는 자리 */
  private root: Point = { x: 0, y: 0 };
  /** 겨냥하는 큐의 마지막 자리 */
  private aimed: { tip: V; toButt: V } | null = null;
  /** 친 뒤 지난 시간(초)과 그때의 큐 간격 */
  private speech: { said: Speech; time: number } | null = null;
  private hit: { time: number; from: number } | null = null;
  private readonly bottle = buildBeer();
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
  /** 바닥의 몸 자리에서 이름표까지 */
  private top: V | null = null;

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
    this.group.add(this.plain, this.bottle);
    this.bottle.visible = false;
    this.group.visible = false;
  }

  get where(): Point | null { return this.shown && this.root; }
  /** 정수리나 모자 바로 위. 이름표를 다는 자리다. 걷거나 숨 쉴 때 머리가 까딱여도 이름표는 흔들리지 않게 몸에서 머리까지만 천천히 따라간다. */
  crown(dt: number): V | null {
    if (!this.shown) { this.top = null; return null; }
    const { yaw } = this.shown, root = toThree(this.root.x, this.root.y, 0), top = (this.person?.at('Head') ?? toThree(this.shown.x, this.shown.y, this.shown.z - 0.06 * this.height)).add(toThree(Math.cos(yaw) * 0.03, Math.sin(yaw) * 0.03, 0.17).multiplyScalar(this.height)).sub(root);
    top.y += this.person?.hat ?? 0;
    this.top = this.top ? this.top.lerp(top, Math.min(1, dt * 14)) : top;
    return root.add(this.top);
  }
  /** 화면을 가리는지 볼 몸의 자리들 */
  get spots(): V[] { return this.person ? ['Head', 'Chest', 'Body'].map(n => this.person!.at(n)) : this.shown ? [toThree(this.shown.x, this.shown.y, this.shown.z)] : []; }
  /** 몸의 진하기를 바꾸고 지금 값을 돌려준다. */
  fade(a: number, dt: number): number { return this.person?.fade(a, dt) ?? 1; }
  /** 이 사람이 방금 쳤다. 자세는 드문드문 오므로 미는 동작은 여기서 만든다. */
  strike(): void { this.hit = { time: 0, from: this.shown?.cue?.gap ?? 0.15 }; }
  /** 말풍선의 글을 입으로 말한다. */
  say(text: string): void { this.speech = { said: new Speech(text), time: 0 }; }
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
    if (!pose) { this.shown = this.stand = this.body = this.aimed = this.hit = null; this.settle = 0; this.group.visible = false; }
  }

  /** 받은 자세를 향해 부드럽게 옮긴다. layout은 이 사람이 겨냥하는 공 배치다. */
  update(dt: number, layout: Layout | null = null): AvatarPose | null {
    const t = this.target;
    if (!t) return null;
    const k = this.shown ? 1 - Math.exp(-dt * 14) : 1, s = this.shown ?? t;
    const mix = (a: number, b: number) => a + (b - a) * k;
    const turn = (a: number, b: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * k;
    const cue = t.cue && s.cue ? {
      body: t.cue.body, yaw: turn(s.cue.yaw, t.cue.yaw), lift: mix(s.cue.lift, t.cue.lift), side: mix(s.cue.side, t.cue.side), top: mix(s.cue.top, t.cue.top), gap: mix(s.cue.gap, t.cue.gap),
    } : t.cue;
    if (this.hit && cue) {
      const { time, from } = this.hit, out = Math.min(1, (time - HIT) / (THROUGH - HIT));
      cue.gap = time < HIT ? from * (1 - time / HIT) : FOLLOW * out * (2 - out);
      this.hit.time += dt;
      if (time > 1.5) this.hit = null;
    } else if (!cue) this.hit = null;
    this.acting = t.act && t.act === s.act ? this.acting + dt : 0;
    this.dt = dt;
    this.shown = {
      x: mix(s.x, t.x), y: mix(s.y, t.y), z: mix(s.z, t.z), yaw: turn(s.yaw, t.yaw), pitch: mix(s.pitch, t.pitch),
      // 엎드리면 발의 자리가 한 번에 바뀐다. 그 사이는 step이 이어 준다
      fx: t.cue || s.cue ? t.fx : mix(s.fx, t.fx), fy: t.cue || s.cue ? t.fy : mix(s.fy, t.fy), up: mix(s.up, t.up), cue, act: t.act, left: t.left,
    };
    this.step(dt, layout);
    this.group.visible = true;
    return this.shown;
  }

  /** 엎드린 정도와 발의 자리를 진행한다. */
  private step(dt: number, layout: Layout | null): void {
    const p = this.shown!, { cue } = p, was = this.root, left = !!p.left;
    // 손이나 자세를 바꿀 때는 몸을 조금 일으켰다가 다시 엎드린다
    const swap = !!cue && !!this.body && this.settle > 0.34 && (!!this.form.left !== left || this.form.body !== cue.body);
    this.side += Math.sign((left ? -1 : 1) - this.side) * Math.min(Math.abs((left ? -1 : 1) - this.side), swap ? 0 : dt * 6);
    if (cue && layout && !swap) {
      this.form = { left, body: cue.body };
      const { table, balls, cueBall } = layout, ball = balls[cueBall];
      const s = this.stand = takeStance(table, balls, cueBall, cue.yaw, cue.lift, cue.top, this.height * 100, this.stand, false, this.form);
      const b = this.settle > 0 ? this.body : null, k = b ? 1 - Math.exp(-dt * 9) : 1, mix = (from: number, to: number) => from + (to - from) * k;
      const feet = b ? around(b.feet, s.feet, k, table) : s.feet, hand = mix(b?.hand ?? s.hand, s.hand), under = mix(b?.under ?? s.under, s.under);
      // 옆으로 돌아갈 때 몸이 테이블을 지나지 않게 발을 기준으로 옮긴다
      const beside = (now: { x: number; y: number; z: number } | undefined, to: { x: number; y: number; z: number }) => now && b
        ? { x: feet.x + mix(now.x - b.feet.x, to.x - s.feet.x), y: feet.y + mix(now.y - b.feet.y, to.y - s.feet.y), z: mix(now.z, to.z) } : to;
      const facing = b ? b.facing + Math.atan2(Math.sin(s.facing - b.facing), Math.cos(s.facing - b.facing)) * k : s.facing;
      this.body = { ...s, feet, hand, under, grip: mix(b?.grip ?? s.grip, s.grip), hip: beside(b?.hip, s.hip), neck: beside(b?.neck, s.neck), facing, spot: toThree(ball.x - Math.cos(cue.yaw) * hand, ball.y - Math.sin(cue.yaw) * hand, under) };
    }
    if (!cue) this.walkAt = { x: p.fx, y: p.fy };
    this.settle = Math.max(0, Math.min(1, this.settle + (cue && this.body && !swap ? dt : -dt) / SETTLE));
    this.root = this.settle > 0 && this.body && layout ? around(this.walkAt, this.body.feet, ease(this.settle / 0.6), layout.table) : { x: p.fx, y: p.fy };
    if (this.settle === 1) this.walkAt = { x: p.fx, y: p.fy }; // 일어나면 여기로 간다
    if (this.settle === 0) this.body = this.stand = this.aimed = null;
    if (dt <= 0) return;
    const dx = (this.root.x - was.x) / dt, dy = (this.root.y - was.y) / dt, fast = Math.hypot(dx, dy);
    this.speed += ((fast > 8 ? 0 : fast) - this.speed) * Math.min(1, dt * 10);
    this.backward = dx * Math.cos(p.yaw) + dy * Math.sin(p.yaw) < -0.1;
  }

  /** 지금 화면에 보일 큐: 서서 든 자리와 겨냥하는 자리(aim)를 엎드린 정도로 섞는다. */
  holdCue(aim: { tip: V; toButt: V } | null): { tip: V; toButt: V } {
    const held = this.heldCue();
    if (aim) this.aimed = aim;
    const k = ease((this.settle - 0.25) / 0.65);
    if (!this.aimed || k === 0) return held;
    if (k === 1) return this.aimed;
    const turn = new THREE.Quaternion().slerp(new THREE.Quaternion().setFromUnitVectors(held.toButt, this.aimed.toButt), k);
    // 쥔 손을 기준으로 돌려야 큐가 자연스럽게 눕는다
    const grip = (c: { tip: V; toButt: V }, d: number) => c.tip.clone().addScaledVector(c.toButt, d), d = 0.5 + (this.gripAt - 0.5) * k;
    const toButt = held.toButt.clone().applyQuaternion(turn);
    return { tip: grip(held, 0.5).lerp(grip(this.aimed, this.gripAt), k).addScaledVector(toButt, -d), toButt };
  }

  /** 팁에서 큐를 쥔 손까지. 자세를 고를 때는 공 중심부터 쟀다 */
  private get gripAt(): number { return (this.body?.grip ?? 1.06) - 0.07; }

  /** tip과 toButt는 이 사람이 든 큐의 팁 위치와 손잡이 방향(three 좌표)이다. */
  fit(tip: V, toButt: V): void {
    if (this.person) return this.fitPerson(this.person, tip, toButt);
    const p = this.shown!, h = this.height;
    const eye = toThree(p.x, p.y, p.z), forward = toThree(Math.cos(p.yaw), Math.sin(p.yaw), 0), right = toThree(Math.sin(p.yaw), -Math.cos(p.yaw), 0);
    this.head.position.copy(eye);
    this.head.rotation.set(p.pitch, p.yaw - Math.PI / 2, 0);

    const neck = eye.clone().addScaledVector(forward, -0.1).add(new THREE.Vector3(0, -0.15, 0));
    const feet = toThree(p.fx, p.fy, p.up);
    const hip = feet.clone().setY(h * 0.53 + p.up);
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
    const p = this.shown!, h = this.height, feet = toThree(this.root.x, this.root.y, 0), { body, settle } = this, spin = isDance(p.act) ? danceTurn(p.act, this.acting) : 0;
    const yaw = body ? p.yaw + Math.atan2(Math.sin(body.facing - p.yaw), Math.cos(body.facing - p.yaw)) * ease(settle / 0.6) : p.yaw + spin;
    person.place(feet.x, feet.z, yaw, p.up);
    if (this.speech) this.speech.time += this.dt;
    const words = this.speech?.said.at(this.speech.time) ?? null;
    if (!words) this.speech = null;
    // 마시는 동안에는 말하던 입도 병에 댄다
    follow(person.mouth, p.act === 'beer' ? SIP : words ?? (isDance(p.act) ? cheer(this.acting, beatsOf(p.act).filter(b => b.sound === 'shout').map(b => b.t)) : REST), this.dt);
    person.animate(this.dt, this.speed, this.backward);

    const f = frame(feet.x, feet.z, p.yaw + spin, h, p.up), along = (d: number) => tip.clone().addScaledVector(toButt, d);
    const kind = p.act ?? 'walk', look = { yaw: p.yaw, pitch: p.pitch };
    // m은 큐를 쥔 쪽. 왼손잡이는 모든 손동작을 좌우로 뒤집는다
    const m = this.side < 0 ? -1 : 1, hands = (support: Hand | null, holding: Hand | null): [Hand | null, Hand | null] => m > 0 ? [support, holding] : [holding, support];
    const grip = { at: along(0.5), dir: f.dir(-0.25 * m, 0, 1), palm: f.dir(-m, 0, 0), fist: true };
    let next: Posture = { look, hands: hands(null, grip) };
    if (p.act === 'chalk') {
      const rub = 0.006 * Math.sin(this.acting * 14);
      next = { look: { yaw: p.yaw, pitch: -0.35 }, hands: hands({ at: along(0.42), dir: f.dir(0.3 * m, 0, 1), palm: f.dir(m, 0, 0), fist: true }, { at: along(-0.012).addScaledVector(f.dir(m, 0, 0), 0.02 + rub), dir: f.dir(-0.7 * m, 0.1, 0.7), palm: f.dir(0, -1, 0), fist: true }) };
    } else if (isDance(p.act)) next = dance(p.act, f, p.yaw + spin, this.acting);
    else if (p.act) next = this.drinking(f, grip, m);

    // 뛰어오르면 무릎을 조금 굽힌다
    if (p.up > 0.02 && !next.feet) next = { ...next, feet: [f.at(-0.055, ANKLE + p.up * 0.25, -0.03), f.at(0.055, ANKLE + p.up * 0.14, 0.02)] };

    if (kind !== this.kind) { this.kind = kind; this.past = this.now; this.blend = 0; }
    this.now = next;
    this.blend = Math.min(1, this.blend + this.dt * 4);
    const k = ease(this.blend);
    if (k < 1) person.pose(this.past, 1 - k);
    person.pose(next, k);
    if (body && settle > 0) this.stoop(person, body, tip, toButt);

    this.bottle.visible = p.act === 'beer';
    if (p.act === 'beer') {
      const sip = sipping(this.acting), up = f.dir(0, 1 - sip * 1.05, -sip);
      this.bottle.quaternion.setFromUnitVectors(UP, up);
      this.bottle.position.copy(person.hollow(m > 0 ? 'L' : 'R')).addScaledVector(up, -0.06);
    }
  }

  /** 내딛기, 허리 굽히기, 손 짚기를 차례로 이어 엎드린다. 일어날 때는 거꾸로다. */
  private stoop(person: Person, s: Stand & { spot: V }, tip: V, toButt: V): void {
    const h = this.height, yaw = Math.atan2(toButt.z, -toButt.x), f = frame(0, 0, yaw, h), own = frame(0, 0, s.facing, h);
    const bend = ease((this.settle - 0.2) / 0.6), reach = ease((this.settle - 0.45) / 0.55);
    const hip = toThree(s.hip.x, s.hip.y, s.hip.z), neck = toThree(s.neck.x, s.neck.y, s.neck.z), feet = toThree(s.feet.x, s.feet.y, 0);
    const m = s.left ? -1 : 1, { raised } = s, clear = f.dir(-m, 0, 0).multiplyScalar(person.skirt);
    hip.add(clear); feet.add(clear);
    // 선 자세는 큐를 쥔 쪽 발을 뒤로 뺀다. 나무틀에 오르면 한 발만 바닥을 딛는다
    const sole = (leg: 0 | 1) => raised?.leg === leg ? toThree(s.hip.x + raised.by.x, s.hip.y + raised.by.y, s.hip.z + raised.by.z)
      : raised ? own.at(0, ANKLE, 0).add(feet) : own.at(leg ? 0.075 : -0.075, ANKLE, (leg ? -0.1 : 0.1) * m).add(feet);
    person.pose({
      hip, spine: neck.clone().sub(hip).normalize(), knees: 0.12,
      feet: [sole(0), sole(1)],
    }, bend);

    const grip = tip.clone().addScaledVector(toButt, 0.5 + (this.gripAt - 0.5) * ease((this.settle - 0.25) / 0.65));
    // 팔꿈치는 어깨 뒤로 높이 두고 팔뚝을 늘어뜨린다. 큐가 움직이면 팔뚝만 흔들린다
    const holding: Hand = { at: grip, dir: f.dir(-0.1 * m, -1, 0.05), palm: f.dir(-m, 0, 0), fist: true, elbow: f.dir(0.45 * m, 1, -0.7) };
    // 큐는 엄지와 검지 사이를 지난다
    const support: Hand = s.bridge === 'high' ? { at: s.spot.clone(), touch: [1.8, 0.2, 0.33], dir: f.dir(0.15 * m, -0.8, 0.7), palm: f.dir(0, -0.6, -0.7) }
      : { at: s.spot.clone(), touch: [1.05, 0.32, 0.33], dir: f.dir(0.3 * m, -0.06, 1), palm: f.dir(0, -1, 0) };
    support.elbow = f.dir(-0.7 * m, -0.5, -0.2);
    person.pose({ hands: s.left ? [holding, null] : [null, holding] });
    const far = Math.hypot(s.spot.x - neck.x, s.spot.z - neck.z) + 0.5;
    person.pose({ hands: s.left ? [null, support] : [support, null], look: { yaw, pitch: -Math.atan2(neck.y + 0.08 * h - TABLE_HEIGHT, far) } }, reach);
  }

  private drinking(f: Frame, grip: Hand, m: number): Posture {
    const p = this.shown!, sip = sipping(this.acting);
    const low = f.at(-0.1 * m, 0.62, 0.24), mouth = toThree(p.x, p.y, p.z).addScaledVector(f.dir(0, 0, 1), 0.185).add(new THREE.Vector3(0, -0.075 + 0.03, 0));
    const cup: Hand = { at: low.lerp(mouth, sip), dir: f.dir(m, 0.1, 0.35), palm: f.dir(0.3 * m, 0, -1), fist: true, elbow: f.dir(-m, -0.4, 0.2) };
    return {
      look: { yaw: p.yaw, pitch: 0.3 * sip },
      hands: m > 0 ? [cup, grip] : [grip, cup],
    };
  }

  /** 서 있을 때 큐를 드는 자리 */
  heldCue(): { tip: V; toButt: V } {
    const p = this.shown!, { x, y } = this.root, cos = Math.cos(p.yaw), sin = Math.sin(p.yaw);
    if (p.act === 'chalk') return { tip: toThree(x + cos * 0.38, y + sin * 0.38, p.z - 0.18), toButt: toThree(cos * 0.1, sin * 0.1, -1).normalize() };
    const out = 0.34 * this.side;
    return { tip: toThree(x + sin * out + cos * 0.2, y - cos * out + sin * 0.2, 1.42 + p.up), toButt: new THREE.Vector3(0, -1, 0) };
  }

  dispose(): void {
    this.person?.dispose();
    this.group.traverse(o => { if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh)) { o.geometry.dispose(); for (const m of [o.material].flat()) m.dispose(); } });
  }

  private stretch(m: THREE.Mesh, top: V, bottom: V): void {
    const d = top.clone().sub(bottom), length = Math.max(0.001, d.length());
    m.position.copy(bottom).addScaledVector(d, 0.5);
    m.scale.set(1, length, 1);
    m.quaternion.setFromUnitVectors(UP, d.divideScalar(length));
  }
}
