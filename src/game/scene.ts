import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { BUTT_RADIUS, CUE_LENGTH, CUSHION_WIDTH, RAIL_TOP, TIP_RADIUS } from '../../shared/cue-lift.ts';
import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import type { BallColor, BallIndex, GameKind, Setup } from '../../shared/setups.ts';
import { BENCH, FRIDGE, ROOM, TABLE_EDGE, TABLE_HEIGHT } from './player.ts';
import { isDance } from '../../shared/protocol.ts';
import type { AvatarPose } from '../../shared/protocol.ts';
import { Avatar } from './avatar.ts';
import type { Stand } from './bridge.ts';
import { BridgeView } from './hand.ts';
import { ChalkView } from './chalk.ts';
import { Crowd, GHOST } from './crowd.ts';
import { toThree } from './coords.ts';
import { Label } from './label.ts';
import { loadPeople } from './people.ts';
import type { Look, People } from './people.ts';
import { buildBeer, DrinkView } from './drink.ts';
import { MAX_DOTS, MAX_MARKS, PATH_COLOR } from './forecast.ts';
import type { Forecast, Trace } from './forecast.ts';
import type { Pose } from './player.ts';
import { BOARD, BoardView } from './board.ts';
import type { Match } from '../../shared/rules/match.ts';
import { widen } from './shapes.ts';
import { paintTip, TIP } from './tip.ts';
import type { BallView } from './playback.ts';
import { isSoftware } from './quality.ts';
import { ballTexture, clothTexture, clothWeave, diamondChart, floorTexture, paint, panelTexture, poster, SCONCE, shade, wallTexture, woodGloss, woodTexture } from './textures.ts';
import type { Quality } from './quality.ts';
import { breathe, dropVenue, FLOOR_SHADOW, loadVenue } from './venue.ts';
import type { Venue } from './venue.ts';

const COLORS: Record<BallColor, [string, string]> = { white: ['#f3efe2', '#c3322c'], yellow: ['#f2c21b', '#c3322c'], red: ['#c8201c', '#f3efe2'] };
const LAMP_HEIGHT = 2.15;
/** 주위를 비추는 재질이라는 표시. near는 공처럼 천 위에 있어 천까지 비치고, far는 테이블을 뺀 방만 비친다 */
interface Mirror { from: 'near' | 'far'; strength: number }
const MIRROR = 'mirror';
/** 테이블 등의 갓. 주위를 찍을 때는 눈에 보이는 것보다 밝게 해야 공에 등이 또렷이 맺힌다 */
const GLOW = 'glow', GLARE = 9;

/** 온라인의 다른 플레이어. ball은 엎드리기 시작할 때 치던 공이다 */
interface Rival { seat: number; look: Look; avatar: Avatar; cue: THREE.Group; label: Label; ball: BallIndex; aiming: boolean }

export class Scene {
  /** 그래픽 장치 이름과, CPU로 그리는 환경인지 여부 */
  readonly gpu: string;
  readonly software: boolean;
  private readonly camera = new THREE.PerspectiveCamera(65, 1, 0.02, 30);
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly cue = buildCue();
  /** 예상 경로의 점과, 공이나 쿠션에 닿는 자리의 고리 */
  private readonly dots = flock(new THREE.CircleGeometry(1, 10), 2 * MAX_DOTS, 0.9);
  private readonly rings = flock(new THREE.RingGeometry(0.88, 1, 40), 2 * MAX_MARKS, 0.75);
  private forecast: Forecast | null = null;
  private bold = false;
  private readonly chalk = new ChalkView(buildCue());
  private readonly drink = new DrinkView();
  private readonly bridge = new BridgeView();
  private rivals: Rival[] = [];
  /** 세러머니를 하거나 위에서 내려다볼 때만 보이는 내 모습 */
  private readonly self = new Avatar();
  readonly crowd = new Crowd();
  private readonly board = new BoardView();
  private people: People | null = null;
  private selfLook: Look = 'hoodie';
  /** 지금 보이는 장소(shown)와 마지막으로 고른 장소(venue). 읽는 동안에는 앞의 장소를 그대로 둔다 */
  private room: THREE.Object3D = buildRoom();
  private shown: Venue = 'club';
  private venue: Venue = 'club';
  private tableGroup = new THREE.Group();
  private lights: THREE.SpotLight[] = [];
  private blobs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  /** 테이블 가운데에서 주위를 찍은 것. 장소나 테이블이 바뀌면 다시 찍는다 */
  private mirrors: Record<Mirror['from'], THREE.WebGLRenderTarget> | null = null;
  private stale = true;
  private quality: Quality = { scale: 1, shadows: true };
  private balls: THREE.Mesh[] = [];
  private radius = 0.03;
  private table: Table | null = null;
  /** 엎드려 겨냥하는 중이면 공까지의 거리 */
  private aiming: number | null = null;
  /** 그림을 올린 정도(화면 높이에 대한 비율)와 마지막으로 바꾼 때 */
  private raised = 0;
  private raisedAt = 0;
  private readonly ahead = new THREE.Vector3();
  private readonly axis = new THREE.Vector3();
  private readonly turn = new THREE.Quaternion();

  constructor(canvas: HTMLCanvasElement) {
    this.gpu = gpuName();
    this.software = isSoftware(this.gpu);
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.autoUpdate = false; // 공이나 큐가 움직였을 때만 다시 그린다
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.camera.rotation.order = 'YXZ';
    const env = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = env.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.25;
    env.dispose();
    this.scene.background = new THREE.Color('#0d0f11');
    this.scene.add(this.room, buildFridge(), this.tableGroup, this.cue, this.bridge.group, this.dots, this.rings, this.camera, this.self.group, this.crowd.group, this.board.group);
    this.camera.add(this.chalk.group, this.drink.group);
    void this.loadPeople();
  }

  /** 장소를 바꾼다. 읽지 못하면 있던 곳에 그대로 있고, 다시 고르면 또 읽어 본다. */
  async setVenue(id: Venue): Promise<void> {
    if (id === this.venue) return;
    this.venue = id;
    let next: THREE.Object3D;
    try {
      next = id === 'club' ? buildRoom() : await loadVenue(id, Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    } catch (e) {
      console.warn('장소를 읽지 못했습니다:', e);
      if (this.venue === id) this.venue = this.shown;
      return;
    }
    // 읽는 사이에 다른 곳을 골랐다
    if (this.venue !== id) { dropVenue(next); return; }
    this.scene.remove(this.room);
    dropVenue(this.room);
    this.scene.add(this.room = next);
    this.shown = id;
    this.stale = true;
    this.setQuality(this.quality);
  }

  /** 한 화면을 그리는 데 든 양 */
  get cost() { const { render, memory } = this.renderer.info; return { calls: render.calls, triangles: render.triangles, textures: memory.textures }; }

  setTable(setup: Setup): void {
    this.scene.remove(this.tableGroup);
    this.tableGroup.traverse(o => {
      if (o instanceof THREE.Mesh) {
        o.geometry.dispose();
        for (const m of [o.material].flat()) { for (const k of ['map', 'normalMap', 'roughnessMap']) m[k]?.dispose(); m.dispose(); }
      }
      if (o instanceof THREE.SpotLight) o.dispose();
    });
    this.table = setup.table;
    this.radius = setup.table.radius;
    this.tableGroup = buildTable(setup.table);
    this.lights = this.tableGroup.children.filter(o => o instanceof THREE.SpotLight);
    this.blobs = [];
    this.balls = setup.colors.map(color => {
      const mesh = new THREE.Mesh(
        new THREE.SphereGeometry(this.radius, 48, 32),
        glossy('near', 0.75, { map: ballTexture(...COLORS[color]), roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.03 }),
      );
      mesh.castShadow = true;
      const blob = shade(this.radius * 2.7, this.radius * 2.7, 0, 0, 1);
      this.blobs.push(blob);
      this.tableGroup.add(mesh, blob);
      return mesh;
    });
    this.scene.add(this.tableGroup);
    this.stale = true;
    this.setQuality(this.quality);
  }

  /** 해상도 배율과 그림자. 공이 천에 닿은 자리의 그늘은 늘 두고, 그림자를 끄면 더 짙게 한다. 낮은 화질에서는 천의 결을 뺀다. */
  setQuality(q: Quality): void {
    this.quality = q;
    for (const l of this.lights) l.castShadow = q.shadows;
    for (const b of this.blobs) b.material.opacity = q.shadows ? 0.55 : 0.8;
    const cloth = this.tableGroup.userData.cloth as { material: THREE.MeshStandardMaterial; weave: THREE.Texture } | undefined;
    if (cloth && !!cloth.material.normalMap !== q.shadows) { cloth.material.normalMap = q.shadows ? cloth.weave : null; cloth.material.needsUpdate = true; }
    const floor = this.room.getObjectByName(FLOOR_SHADOW);
    if (floor) floor.visible = q.shadows;
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** 테이블 가운데에서 주위를 찍어 공과 나무와 큐에 비춘다. 움직이는 것(공, 큐, 사람)은 빼고 찍는다. */
  private reflect(): void {
    this.stale = false;
    const moving = [...this.balls, ...this.blobs, this.cue, this.bridge.group, this.dots, this.rings, this.camera, this.self.group, this.crowd.group, ...this.rivals.flatMap(r => [r.avatar.group, r.cue, r.label.sprite])];
    const body = this.tableGroup.children.filter(o => o instanceof THREE.Mesh && o.position.y < LAMP_HEIGHT);
    const glow = this.tableGroup.getObjectByName(GLOW) as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>, plain = glow.material.color.clone();
    const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType }), eye = new THREE.CubeCamera(0.05, 30, cube), maker = new THREE.PMREMGenerator(this.renderer);
    eye.position.set(0, TABLE_HEIGHT + 0.12, 0);
    const take = (without: THREE.Object3D[]) => {
      const seen = without.filter(o => o.visible);
      for (const o of seen) o.visible = false;
      eye.update(this.renderer, this.scene);
      for (const o of seen) o.visible = true;
      return maker.fromCubemap(cube.texture);
    };
    glow.material.color.multiplyScalar(GLARE);
    const old = this.mirrors;
    this.mirrors = { near: take(moving), far: take([...moving, ...body]) };
    glow.material.color.copy(plain);
    this.polish(this.scene);
    old?.near.dispose(); old?.far.dispose(); cube.dispose(); maker.dispose();
    this.renderer.shadowMap.needsUpdate = true; // 방금은 공과 사람 없이 그렸다
  }

  /** 비치는 재질에 찍어 둔 주위를 입힌다. */
  private polish(root: THREE.Object3D): void {
    const { mirrors } = this;
    if (mirrors) root.traverse(o => {
      const m = o instanceof THREE.Mesh ? o.material.userData?.[MIRROR] as Mirror | undefined : undefined;
      if (m) { const { material } = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>; material.envMap = mirrors[m.from].texture; material.envMapIntensity = m.strength; }
    });
  }

  /** faded는 큐 끝의 초크가 옅어진 정도다. 문지르는 동안 다시 짙어진다. */
  setChalk(progress: number | null, left: boolean, faded: number): void { this.chalk.update(progress, left, faded); }

  /** 사람마다 큐 끝의 초크가 옅어진 정도. 번호는 경기의 자리고, me는 나다. */
  setTips(faded: readonly number[], me: number): void {
    paintTip(this.cue, faded[me] ?? 0);
    for (const r of this.rivals) paintTip(r.cue, faded[r.seat] ?? 0);
  }

  setDrink(progress: number | null): void { this.drink.update(progress); }

  /** 취했을 때 화면 전체를 흐린다. amount는 0~1 */
  setHaze(amount: number): void {
    const { canvas } = this.size(), px = Math.round(amount * canvas.clientHeight / 90 * 2) / 2;
    const filter = px > 0 ? `blur(${px}px)` : '';
    if (canvas.style.filter !== filter) canvas.style.filter = filter;
  }

  /** 공을 옮기고 dt 동안의 회전을 더한다. */
  setBall(i: number, b: BallView, dt: number): void {
    const mesh = this.balls[i], { x, z } = mesh.position;
    toThree(b.x, b.y, TABLE_HEIGHT + this.radius, mesh.position);
    if (mesh.position.x !== x || mesh.position.z !== z) this.renderer.shadowMap.needsUpdate = true;
    toThree(b.x, b.y, TABLE_HEIGHT + 0.0015, this.blobs[i].position);
    toThree(b.wx, b.wy, b.wz, this.axis);
    const speed = this.axis.length();
    if (speed > 0 && dt > 0) mesh.quaternion.premultiply(this.turn.setFromAxisAngle(this.axis.divideScalar(speed), speed * dt));
  }

  setCamera(p: Pose): void {
    toThree(p.x, p.y, p.z, this.camera.position);
    this.camera.rotation.set(p.pitch, p.yaw - Math.PI / 2, p.roll ?? 0);
    this.camera.updateMatrixWorld();
    const fov = widen(p.fov, this.camera.aspect), near = Math.max(0.02, p.near ?? 0);
    if (this.camera.fov !== fov || this.camera.near !== near) { this.camera.fov = fov; this.camera.near = near; this.camera.updateProjectionMatrix(); }
  }

  /** 겨냥 중인 큐: 공의 당점에서 gap만큼 떨어진 곳에 팁을 둔다. */
  aimCue(ball: Point, yaw: number, lift: number, side: number, top: number, gap: number): void {
    this.placeCue(...this.cuePose(ball, { yaw, lift, side, top, gap }));
  }

  /** 팁의 위치와 손잡이 쪽 방향 */
  private cuePose(ball: Point, { yaw, lift, side, top, gap }: NonNullable<AvatarPose['cue']>): [THREE.Vector3, THREE.Vector3] {
    const R = this.radius, cos = Math.cos(yaw), sin = Math.sin(yaw), cl = Math.cos(lift), sl = Math.sin(lift);
    const depth = Math.sqrt(Math.max(0, 1 - side * side - top * top)) + gap / R;
    const along = R * (top * sl - depth * cl), right = R * side, up = R * (top * cl + depth * sl);
    return [
      toThree(ball.x + cos * along + sin * right, ball.y + sin * along - cos * right, TABLE_HEIGHT + R + up),
      toThree(-cos * cl, -sin * cl, sl),
    ];
  }

  /** 사람 모델은 화면이 뜬 뒤에 따로 읽는다. 실패해도 단순한 모습으로 계속할 수 있다. */
  private async loadPeople(): Promise<void> {
    try { this.people = await loadPeople(Math.min(8, this.renderer.capabilities.getMaxAnisotropy())); } catch (e) { console.warn('사람 모델을 읽지 못했습니다:', e); return; }
    this.crowd.dress(this.people);
    this.dress();
  }

  private dress(): void {
    if (!this.people) return;
    for (const r of this.rivals) r.avatar.wear(this.people, r.look);
    this.self.wear(this.people, this.selfLook);
    for (const view of [this.chalk, this.bridge, this.drink]) view.wear(this.people.arm, this.people.tint(this.selfLook));
  }

  setLook(self: Look): void { this.selfLook = self; this.dress(); }

  /** 다른 플레이어를 모두 새로 정한다. 자세를 받기 전에는 보이지 않는다. */
  setRivals(list: readonly { seat: number; name: string; height: number; look: Look }[]): void {
    for (const r of this.rivals) {
      this.scene.remove(r.avatar.group, r.cue, r.label.sprite);
      r.avatar.dispose(); r.label.dispose();
      r.cue.traverse(o => { if (o instanceof THREE.Mesh) { o.geometry.dispose(); o.material.dispose(); } });
    }
    this.rivals = list.map(({ seat, name, height, look }) => {
      const r: Rival = { seat, look, avatar: new Avatar(), cue: buildCue(), label: new Label(), ball: 0, aiming: false };
      r.avatar.set(null, height);
      r.cue.visible = false;
      r.label.setName(name);
      this.scene.add(r.avatar.group, r.cue, r.label.sprite);
      this.polish(r.cue);
      return r;
    });
    this.renderer.shadowMap.needsUpdate = true;
    this.dress();
  }

  private rival(seat: number): Rival | undefined { return this.rivals.find(r => r.seat === seat); }

  /** 세러머니를 하거나 위에서 내려다볼 때의 내 모습. 끝나면 null */
  setSelf(pose: AvatarPose | null, height: number, dt: number): void {
    if (!pose && !this.self.group.visible) return;
    this.self.set(pose, height);
    this.renderer.shadowMap.needsUpdate = true;
    if (!pose || !this.self.update(dt)) return;
    const { tip, toButt } = this.self.heldCue();
    this.self.fit(tip, toButt);
  }

  /** 새 자세를 받는다. null이면 숨긴다. ball은 지금 칠 공이다. */
  setRival(seat: number, pose: AvatarPose | null, ball: BallIndex = 0): void {
    const r = this.rival(seat);
    if (!r) return;
    // 차례가 막 바뀌어도 일어날 때까지는 치던 공을 겨냥한 채로 둔다
    if (pose?.cue && !r.aiming) r.ball = ball;
    r.aiming = !!pose?.cue;
    r.avatar.set(pose);
    if (pose) return;
    r.label.sprite.visible = false;
    if (r.cue.visible) { r.cue.visible = false; this.renderer.shadowMap.needsUpdate = true; }
  }

  /** 서 있는 자리(물리 좌표)와 하고 있는 동작 */
  rivalAt(seat: number): Point | null { return this.rival(seat)?.avatar.where ?? null; }
  rivalAct(seat: number): AvatarPose['act'] { return this.rival(seat)?.avatar.act ?? null; }

  /** balls는 겨냥하는 공 배치다. */
  updateRivals(dt: number, balls: readonly Point[]): void {
    for (const { avatar, cue, label, ball } of this.rivals) {
      const p = avatar.update(dt, { table: this.table!, balls, cueBall: ball });
      if (!p) continue;
      const [aimTip, aimButt] = p.cue ? this.cuePose(balls[ball], p.cue) : [];
      const { tip, toButt } = avatar.holdCue(aimTip && aimButt ? { tip: aimTip, toButt: aimButt } : null);
      const alpha = avatar.fade(this.blocks(avatar.spots) ? GHOST : 1, dt);
      cue.visible = !isDance(p.act) && alpha > 0.6;
      cue.position.copy(tip);
      cue.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toButt);
      avatar.fit(tip, toButt);
      label.update(avatar.crown(dt), this.camera, alpha, dt);
      this.renderer.shadowMap.needsUpdate = true;
    }
  }

  /** 말한 사람의 머리 위에 띄우고 입을 움직인다. */
  rivalSays(seat: number, text: string): void { const r = this.rival(seat); r?.label.say(text); r?.avatar.say(text); }

  /** 이 사람이 방금 쳤다. */
  rivalStrikes(seat: number): void { this.rival(seat)?.avatar.strike(); }

  /** 엎드렸을 때 큐를 받치는 내 손. shown은 자리로 들어온 정도 0~1 */
  setBridge(stand: Stand | null, ball: Point, yaw: number, lift: number, top: number, shown: number, dt: number): void {
    const was = this.bridge.group.visible, R = this.radius;
    if (this.bridge.update(stand, ball, yaw, s => R * (1 + top) + s * Math.tan(lift), TABLE_HEIGHT, shown, dt) || was) this.renderer.shadowMap.needsUpdate = true;
  }

  /** 걸을 때는 공 배치를 가리지 않게 큐를 숨긴다. */
  hideCue(): void {
    if (this.cue.visible) this.renderer.shadowMap.needsUpdate = true;
    this.cue.visible = false;
  }

  private placeCue(tip: THREE.Vector3, toButt: THREE.Vector3): void {
    this.turn.setFromUnitVectors(new THREE.Vector3(0, 1, 0), toButt);
    if (this.cue.visible && this.cue.position.equals(tip) && this.cue.quaternion.equals(this.turn)) return;
    this.cue.visible = true;
    this.cue.position.copy(tip);
    this.cue.quaternion.copy(this.turn);
    this.renderer.shadowMap.needsUpdate = true;
  }

  /** 내 공의 예상 경로를 점선으로, 닿는 자리를 고리로 그린다. 약한 길과 센 길은 색과 점의 크기가 다르다. null이면 지운다. bold면 멀리서도 보이게 점을 키운다. */
  setForecast(f: Forecast | null, bold: boolean): void {
    if (f === this.forecast && bold === this.bold) return;
    this.forecast = f;
    this.bold = bold;
    this.dots.visible = this.rings.visible = f !== null;
    if (!f) return;
    const m = new THREE.Matrix4(), flat = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), at = new THREE.Vector3(), size = new THREE.Vector3();
    // 색을 구별하기 어려운 사람도 알아보게 약한 길은 작은 점, 센 길은 큰 점으로 놓는다
    const paths: [Trace, THREE.Color, number][] = [[f.both, new THREE.Color(PATH_COLOR.both), 0.0075], [f.weak, new THREE.Color(PATH_COLOR.weak), 0.0062], [f.strong, new THREE.Color(PATH_COLOR.strong), 0.0085]];
    this.dots.count = this.rings.count = 0;
    const put = (mesh: THREE.InstancedMesh, p: Point, height: number, scale: number, color: THREE.Color) => {
      mesh.setMatrixAt(mesh.count, m.compose(toThree(p.x, p.y, TABLE_HEIGHT + height, at), flat, size.setScalar(scale)));
      mesh.setColorAt(mesh.count++, color);
    };
    for (const [trace, color, dot] of paths) {
      for (const p of trace.dots) put(this.dots, p, 0.003, dot * (bold ? 1.7 : 1), color);
      for (const p of trace.marks) put(this.rings, p, 0.0035, this.radius, color);
    }
    for (const mesh of [this.dots, this.rings]) { mesh.instanceMatrix.needsUpdate = true; if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true; }
  }

  /** 벽의 점수판에 이 경기를 보여 준다. 시작하기 전이면 null */
  setBoard(match: Match | null, kind: GameKind): void { this.board.show(match, kind); }

  /** 구경꾼이 볼 공을 알려 주고 움직인다. */
  updateCrowd(dt: number, ball: Point) { return this.crowd.update(dt, ball, this.blocks); }

  /** 엎드려 있으면 겨냥하는 공까지의 거리를, 아니면 null을 준다. */
  setAiming(distance: number | null): void { this.aiming = distance; }

  /** 몸의 자리들 가운데 하나라도 화면을 가리는지. 겨냥할 때는 공과 그 앞쪽까지 본다. */
  private readonly blocks = (spots: readonly THREE.Vector3[]): boolean => {
    const { position } = this.camera, forward = this.ahead.set(0, 0, -1).applyQuaternion(this.camera.quaternion);
    return spots.some(p => {
      const dx = p.x - position.x, dy = p.y - position.y, dz = p.z - position.z, near = Math.hypot(dx, dy, dz);
      if (near < 0.55) return true;
      if (this.aiming === null) return false;
      const along = dx * forward.x + dy * forward.y + dz * forward.z, aside = Math.sqrt(Math.max(0, near * near - along * along));
      return along > 0 && along < this.aiming + 1.1 && aside < 0.25 + along * 0.42;
    });
  };

  render(): void {
    const { canvas, w, h } = this.size();
    if (canvas.width !== w || canvas.height !== h) {
      this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h;
      this.camera.updateProjectionMatrix();
    }
    this.raise();
    breathe(this.room, h);
    if (this.stale) this.reflect();
    this.renderer.render(this.scene, this.camera);
  }

  /** 엎드리면 큐를 받치는 손이 화면 아래로 잘리지 않게 그림을 통째로 올린다. 세로 화면에서는 아래쪽 버튼에 큐볼도 가리지 않게 더 올린다. 시점을 바꾸지 않으므로 겨냥은 그대로다. */
  private raise(): void {
    const now = performance.now(), goal = this.aiming === null ? 0 : this.camera.aspect < 1 ? 0.17 : 0.11;
    this.raised += (goal - this.raised) * (1 - Math.exp(-(now - this.raisedAt) / 110));
    this.raisedAt = now;
    if (Math.abs(goal - this.raised) < 0.002) this.raised = goal;
    if (this.raised) this.camera.setViewOffset(this.camera.aspect, 1, 0, this.raised, this.camera.aspect, 1);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  private size() {
    const canvas = this.renderer.domElement, ratio = Math.min(devicePixelRatio, 2) * this.quality.scale;
    return { canvas, w: Math.max(1, Math.round(canvas.clientWidth * ratio)), h: Math.max(1, Math.round(canvas.clientHeight * ratio)) };
  }

  dispose(): void { this.setRivals([]); this.mirrors?.near.dispose(); this.mirrors?.far.dispose(); this.renderer.dispose(); }
}

/** 같은 모양을 여러 개 한 번에 그린다. 자리는 나중에 정한다. */
function flock(shape: THREE.BufferGeometry, most: number, opacity: number): THREE.InstancedMesh {
  const mesh = new THREE.InstancedMesh(shape, new THREE.MeshBasicMaterial({ transparent: true, opacity, depthWrite: false, toneMapped: false }), most);
  mesh.frustumCulled = false; // 자리가 바뀌어도 크기를 다시 재지 않으므로 화면 밖으로 잘못 보지 않게 한다
  mesh.visible = false;
  return mesh;
}

/** 게임 화면을 만들기 전에 어떤 장치로 그리게 될지 알아본다. */
function gpuName(): string {
  const gl = document.createElement('canvas').getContext('webgl2');
  if (!gl) return '알 수 없음';
  const info = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}

function box(w: number, h: number, d: number, material: THREE.Material, x: number, y: number, z: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  mesh.position.set(x, y, z);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** 찍어 둔 주위가 비치는 재질 */
function glossy(from: Mirror['from'], strength: number, look: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial(look);
  m.userData[MIRROR] = { from, strength } satisfies Mirror;
  return m;
}

function buildTable(table: Table): THREE.Group {
  const g = new THREE.Group(), weave = clothWeave();
  const cloth = glossy('near', 0.32, { color: '#15598f', map: clothTexture(), roughness: 0.9, specularIntensity: 0.12, normalMap: weave, normalScale: new THREE.Vector2(0.9, 0.9) }); // 천은 빛나지 않아야 공이 돋보인다
  g.userData.cloth = { material: cloth, weave };
  const wood = glossy('far', 0.6, { color: '#8a5a3c', map: woodTexture(), roughness: 1, roughnessMap: woodGloss(), specularIntensity: 0.6, clearcoat: 0.55, clearcoatRoughness: 0.14 });
  const L = table.length, W = table.width, H = TABLE_HEIGHT;
  const outerL = L + 2 * TABLE_EDGE, outerW = W + 2 * TABLE_EDGE, frame = TABLE_EDGE - CUSHION_WIDTH;

  g.add(box(L + 2 * CUSHION_WIDTH, 0.03, W + 2 * CUSHION_WIDTH, cloth, 0, H - 0.015, 0));
  for (const s of [-1, 1]) {
    g.add(box(outerL, 0.16, frame, wood, 0, H + RAIL_TOP - 0.08, s * (outerW - frame) / 2));
    g.add(box(frame, 0.16, outerW - 2 * frame, wood, s * (outerL - frame) / 2, H + RAIL_TOP - 0.08, 0));
  }
  g.add(box(outerL - 0.12, 0.2, outerW - 0.12, wood, 0, H - 0.14, 0));
  for (const x of [-1, 0, 1]) for (const z of [-1, 1]) g.add(box(0.14, H - 0.2, 0.14, wood, x * (L / 2 - 0.15), (H - 0.2) / 2, z * (W / 2 - 0.1)));

  // 쿠션: 날이 안쪽 위로 튀어나온 단면
  const profile = new THREE.Shape([[0, table.cushionHeight], [CUSHION_WIDTH, RAIL_TOP], [CUSHION_WIDTH, 0], [0.018, 0]].map(([x, y]) => new THREE.Vector2(x, y)));
  for (const [length, distance, angle] of [[W, L / 2, 0], [W, L / 2, Math.PI], [L, W / 2, Math.PI / 2], [L, W / 2, -Math.PI / 2]]) {
    const full = length + 2 * CUSHION_WIDTH;
    const mesh = new THREE.Mesh(new THREE.ExtrudeGeometry(profile, { depth: full, bevelEnabled: false }).translate(distance, H, -full / 2), cloth);
    mesh.rotation.y = angle;
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
  }

  // 포인트: 쿠션 날에서 0.09m 뒤 (scripts/calibrate.ts와 같은 위치)
  const pearl = new THREE.MeshStandardMaterial({ color: '#efe6cf', roughness: 0.3 });
  const mark = (x: number, z: number) => {
    const m = new THREE.Mesh(new THREE.CircleGeometry(0.006, 16), pearl);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, H + RAIL_TOP + 0.0008, z);
    g.add(m);
  };
  for (const s of [-1, 1]) {
    for (let i = 0; i <= 8; i++) mark((i / 8 - 0.5) * L, s * (W / 2 + 0.09));
    for (let i = 1; i < 4; i++) mark(s * (L / 2 + 0.09), (i / 4 - 0.5) * W);
  }

  // 테이블이 바닥에 드리우는 넓고 옅은 그늘
  g.add(shade(outerL + 0.9, outerW + 0.9, 0, 0, 0.75));

  // 조명: 테이블 위 등 하나와 그림자를 만드는 빛 둘
  const lamp = new THREE.MeshStandardMaterial({ color: '#16181a', roughness: 0.6 });
  g.add(box(L * 0.8, 0.06, 0.4, lamp, 0, LAMP_HEIGHT + 0.035, 0));
  for (const s of [-1, 1]) {
    const cord = box(0.012, ROOM.height - LAMP_HEIGHT - 0.06, 0.012, lamp, s * L * 0.32, (ROOM.height + LAMP_HEIGHT + 0.06) / 2, 0);
    cord.castShadow = false;
    g.add(cord);
  }
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(L * 0.76, 0.34), new THREE.MeshBasicMaterial({ color: '#fff6df' }));
  glow.name = GLOW;
  glow.rotation.x = Math.PI / 2;
  glow.position.y = LAMP_HEIGHT;
  g.add(glow);
  for (const s of [-1, 1]) {
    const light = new THREE.SpotLight('#fff1d6', 7, 6, 1.15, 0.6, 1.6);
    light.position.set(s * L * 0.25, LAMP_HEIGHT - 0.02, 0);
    light.target.position.set(s * L * 0.25, 0, 0);
    light.castShadow = true;
    light.shadow.mapSize.set(2048, 2048);
    light.shadow.camera.near = 0.3;
    light.shadow.bias = -0.0002;
    light.shadow.normalBias = 0.001;
    light.shadow.radius = 3;
    g.add(light, light.target);
  }
  return g;
}

function buildRoom(): THREE.Group {
  const g = new THREE.Group();
  const { length: L, width: W, height: H } = ROOM;
  const plane = (w: number, h: number, material: THREE.Material, x: number, y: number, z: number, rx: number, ry: number) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, 0);
    m.receiveShadow = true;
    g.add(m);
  };
  const floor = new THREE.MeshLambertMaterial({ map: floorTexture() });
  // 벽등이 비춘 자리가 밝은 벽. 긴 벽에는 셋, 짧은 벽에는 둘
  const lit = (lamps: number) => new THREE.MeshLambertMaterial({ map: wallTexture(lamps) });
  const long = lit(3), short = lit(2);
  const ceiling = new THREE.MeshLambertMaterial({ color: '#2b2d2f' });
  plane(L, W, floor, 0, 0, 0, -Math.PI / 2, 0);
  plane(L, W, ceiling, 0, H, 0, Math.PI / 2, 0);
  plane(L, H, long, 0, H / 2, -W / 2, 0, 0);
  plane(L, H, long, 0, H / 2, W / 2, 0, Math.PI);
  plane(W, H, short, -L / 2, H / 2, 0, 0, Math.PI / 2);
  plane(W, H, short, L / 2, H / 2, 0, 0, -Math.PI / 2);

  const trim = new THREE.MeshLambertMaterial({ color: '#5a3a28', map: panelTexture() });
  const cap = new THREE.MeshLambertMaterial({ color: '#4a2d1e' });
  for (const s of [-1, 1]) {
    g.add(box(L, 0.9, 0.03, trim, 0, 0.45, s * (W / 2 - 0.015)));
    g.add(box(0.03, 0.9, W, trim, s * (L / 2 - 0.015), 0.45, 0));
    for (const y of [0.05, 0.91]) g.add(box(L, y < 0.5 ? 0.1 : 0.035, 0.05, cap, 0, y, s * (W / 2 - 0.025)), box(0.05, y < 0.5 ? 0.1 : 0.035, W, cap, s * (L / 2 - 0.025), y, 0));
  }
  // 벽 쪽 긴 의자
  const seat = new THREE.MeshStandardMaterial({ color: '#6d2a22', roughness: 0.6 });
  g.add(box(BENCH.w, 0.1, BENCH.d, seat, BENCH.x, BENCH.h - 0.05, -BENCH.y), box(BENCH.w - 0.1, BENCH.h - 0.1, BENCH.d - 0.14, trim, BENCH.x, (BENCH.h - 0.1) / 2, -BENCH.y - 0.05));
  g.add(new THREE.HemisphereLight('#dfe8f0', '#3a2a1c', 1.3));
  g.add(shade(BENCH.w + 0.4, BENCH.d + 0.5, BENCH.x, BENCH.y, 0.6));
  furnish(g);
  return g;
}

/** 벽등, 액자, 큐 거치대. 움직이지 않으므로 그림자를 만들지 않는다. */
function furnish(g: THREE.Group): void {
  const { length: L, width: W } = ROOM, all = new THREE.Group();
  const brass = new THREE.MeshStandardMaterial({ color: '#a8803a', roughness: 0.35, metalness: 0.6 });
  const bulb = new THREE.MeshBasicMaterial({ color: '#ffe3b0' });
  /** 벽에 붙는 물건. u는 벽을 따라간 거리이고, 물건은 +z를 본다. */
  const hang = (wall: 0 | 1 | 2 | 3, u: number, y: number, ...parts: THREE.Object3D[]) => {
    const spot = new THREE.Group(), away = 0.012;
    spot.add(...parts);
    spot.rotation.y = [0, Math.PI, Math.PI / 2, -Math.PI / 2][wall];
    spot.position.set(...([[u, y, -W / 2 + away], [u, y, W / 2 - away], [-L / 2 + away, y, u], [L / 2 - away, y, u]] as const)[wall]);
    all.add(spot);
  };
  const sconce = () => {
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.04, 0.16, 16), bulb);
    glass.position.set(0, 0.05, 0.09);
    return [box(0.07, 0.16, 0.02, brass, 0, 0, 0), box(0.02, 0.02, 0.09, brass, 0, -0.04, 0.045), glass];
  };
  for (const wall of [0, 1] as const) for (const u of [-1, 0, 1]) hang(wall, u * L / 3, SCONCE, ...sconce());
  for (const wall of [2, 3] as const) for (const u of [-1, 1]) hang(wall, u * W / 4, SCONCE, ...sconce());

  const frame = new THREE.MeshLambertMaterial({ color: '#2a1a10' });
  const picture = (w: number, h: number, draw: (c: CanvasRenderingContext2D) => void) => {
    const art = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: paint(512, Math.round(512 * h / w), draw) }));
    art.position.z = 0.022;
    return [box(w + 0.07, h + 0.07, 0.02, frame, 0, 0, 0.01), art];
  };
  hang(1, BOARD.x, 1.6, ...picture(0.95, 0.6, diamondChart)); // 맞은편 벽에는 점수판이 있다
  hang(0, L / 6, 1.6, ...picture(0.6, 0.8, c => poster(c, '3', '쿠션', '#8f2b22')));
  hang(2, 0, 1.6, ...picture(0.6, 0.8, c => poster(c, '4', '구', '#1f5a46')));

  // 큐 거치대
  const cues: THREE.Object3D[] = [box(0.8, 0.09, 0.05, frame, 0, 0.42, 0.025), box(0.8, 0.07, 0.12, frame, 0, -0.62, 0.06)];
  for (let i = 0; i < 5; i++) {
    const cue = buildCue();
    cue.position.set((i - 2) * 0.15, 0.8, 0.06);
    cue.rotation.x = Math.PI;
    cues.push(cue);
  }
  hang(3, 0.1, 1.24, ...cues);
  all.traverse(o => { o.castShadow = false; });
  g.add(all);
}

/** 유리문 안에 맥주가 보이는 냉장고. 문은 테이블 쪽(+z)을 본다. */
function buildFridge(): THREE.Group {
  const g = new THREE.Group(), { w, d } = FRIDGE, h = 1.85;
  const shell = new THREE.MeshLambertMaterial({ color: '#1d2226' });
  const inside = new THREE.MeshBasicMaterial({ color: '#8d9da6' });
  toThree(FRIDGE.x, FRIDGE.y, 0, g.position);
  g.add(box(w, h, 0.03, shell, 0, h / 2, -d / 2 + 0.015), box(w, 0.2, d, shell, 0, 0.1, 0), box(w, 0.2, d, shell, 0, h - 0.1, 0));
  for (const s of [-1, 1]) g.add(box(0.04, h, d, shell, s * (w / 2 - 0.02), h / 2, 0));
  const back = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.4), inside);
  back.position.set(0, h / 2, -d / 2 + 0.032);
  g.add(back);
  const shelf = new THREE.MeshLambertMaterial({ color: '#c3cbd0' });
  // 같은 모양을 한 번에 그린다
  const spots: THREE.Vector3[] = [];
  for (let row = 0; row < 4; row++) {
    const y = 0.21 + row * 0.36;
    g.add(box(w - 0.08, 0.012, d - 0.12, shelf, 0, y - 0.006, 0));
    for (let i = 0; i < 6; i++) for (const z of [0.02, 0.16]) spots.push(new THREE.Vector3((i - 2.5) * 0.095, y, z));
  }
  for (const part of buildBeer().children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
    const many = new THREE.InstancedMesh(part.geometry, part.material, spots.length);
    spots.forEach((p, i) => many.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y + part.position.y, p.z)));
    g.add(many);
  }
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.08, h - 0.4), new THREE.MeshStandardMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.12, roughness: 0.05, depthWrite: false }));
  glass.position.set(0, h / 2, d / 2 - 0.02);
  g.add(glass, box(0.025, 0.5, 0.03, shelf, -w / 2 + 0.08, 1.05, d / 2 + 0.01));
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.1, 0.15), new THREE.MeshBasicMaterial({ map: paint(512, 128, c => {
    c.fillStyle = '#b3261e'; c.fillRect(0, 0, 512, 128);
    c.fillStyle = '#fff'; c.font = "bold 74px system-ui, 'Malgun Gothic', sans-serif"; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('시원한 맥주', 256, 68);
  }) }));
  sign.position.set(0, h - 0.1, d / 2 + 0.002);
  g.add(sign);
  return g;
}

function buildCue(): THREE.Group {
  const g = new THREE.Group();
  // y = 0이 팁, +y가 손잡이 쪽
  const radius = (y: number) => TIP_RADIUS + (BUTT_RADIUS - TIP_RADIUS) * y / CUE_LENGTH;
  const part = (from: number, to: number, color: THREE.ColorRepresentation, roughness: number, varnish = 0) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(radius(to), radius(from), to - from, 24), varnish ? glossy('far', 0.4, { color, roughness, specularIntensity: 0.4, clearcoat: varnish, clearcoatRoughness: 0.08 }) : new THREE.MeshStandardMaterial({ color, roughness }));
    m.position.y = (from + to) / 2;
    m.castShadow = true;
    g.add(m);
    return m;
  };
  part(0, 0.008, '#ffffff', 0.9).name = TIP;
  paintTip(g, 0);
  part(0.008, 0.025, '#f2eee2', 0.4);
  part(0.025, 0.7, '#d9b27a', 0.45, 0.35);
  part(0.7, 0.72, '#c9a227', 0.25);
  part(0.72, 1.38, '#3a1710', 0.35, 1);
  part(1.38, CUE_LENGTH, '#111111', 0.8);
  return g;
}
