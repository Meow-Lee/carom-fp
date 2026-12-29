import * as THREE from 'three';
import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { GUST } from '../../shared/physics/gust.ts';
import type { Gust } from '../../shared/physics/gust.ts';
import type { Look, People, Person, Posture } from './people.ts';
import { BENCH, TABLE_EDGE, TABLE_HEIGHT } from './player.ts';
import type { Block } from './player.ts';
import { blow, cheer, clap, frame, laugh, sit } from './postures.ts';
import { ease } from './shapes.ts';
import { shade } from './textures.ts';

export type Reaction = 'clap' | 'cheer' | 'laugh';
export type CrowdSound = 'step' | 'blow' | 'laugh';

interface Seat extends Point { sit: boolean; look: Look; height: number; paint?: Record<string, string> }
/** 구경꾼의 자리. 테이블 둘레 통로를 비워 둔다. */
const SEATS: readonly Seat[] = [
  { x: -0.95, y: BENCH.y, sit: true, look: 'farmer', height: 176 },
  { x: 0.35, y: BENCH.y, sit: true, look: 'traveler', height: 165, paint: { Brown: '#8a4b3a', Green: '#3f6b8a' } },
  { x: -4.05, y: 1.5, sit: false, look: 'worker', height: 172 },
  { x: 4.1, y: -1.5, sit: false, look: 'punk', height: 181 },
  { x: 1.2, y: -3.12, sit: false, look: 'rocker', height: 168, paint: { Pink: '#2f8f83' } },
];
export const CROWD_BLOCKS: readonly Block[] = SEATS.map(s => s.sit ? { x: s.x, y: s.y - 0.25, w: 0.5, d: 0.9 } : { x: s.x, y: s.y, w: 0.35, d: 0.35 });

const SPEED = 3.4, LEAN = 0.3, LINGER = 0.55;
/** 난입한 사람이 서는 자리: 쿠션 날에서 바깥으로 */
const STAND = TABLE_EDGE + 0.19;

interface Raid { who: number; gust: Gust; clock: number; path: Point[]; length: number; start: number; back: number; spot: Point; steps: number; blown: boolean }

export class Crowd {
  readonly group = new THREE.Group();
  private members: Person[] = [];
  private seen = true;
  private raid: Raid | null = null;
  private mood: { kind: Reaction; from: number; until: number } | null = null;
  private time = 0;
  private sounds: CrowdSound[] = [];

  dress(people: People): void {
    this.members = SEATS.map(s => {
      const p = people.create(s.look, s.height, s.paint);
      p.mesh.castShadow = false;
      p.group.add(shade(0.75, 0.75, 0, 0, 0.55));
      this.group.add(p.group);
      return p;
    });
    this.show(this.seen);
  }

  /** 숨겨도 난입한 사람은 그동안 보인다. */
  show(on: boolean): void {
    this.seen = on;
    this.members.forEach((m, i) => { m.group.visible = on || this.raid?.who === i; });
  }

  react(kind: Reaction, seconds = 2.4): void { this.mood = { kind, from: this.time, until: this.time + seconds }; }

  /** 가장 가까운 구경꾼이 뛰어나와 분다. elapsed는 친 뒤 지난 시간(초) */
  enter(gust: Gust, elapsed: number, table: Table): void {
    const side = Math.abs(gust.x) === table.length / 2 ? { x: Math.sign(gust.x), y: 0 } : { x: 0, y: Math.sign(gust.y) };
    const spot = { x: gust.x + side.x * STAND, y: gust.y + side.y * STAND };
    const routes = SEATS.map(s => route(s, spot, table)), lengths = routes.map(measure), who = lengths.indexOf(Math.min(...lengths));
    const start = Math.max(elapsed, gust.t - LEAN - lengths[who] / SPEED);
    this.raid = { who, gust, clock: elapsed, path: routes[who], length: lengths[who], start, back: gust.t + GUST.time + LINGER, spot, steps: 0, blown: false };
    this.show(this.seen);
  }

  /** 난입을 그만둔다(되돌리기, 새 경기). */
  clear(): void { this.raid = null; this.mood = null; this.show(this.seen); }

  /** 지금 부는 중인지 */
  get blowing(): boolean { const r = this.raid; return r !== null && r.clock >= r.gust.t - LEAN && r.clock < r.back + 0.8; }

  /** ball은 눈으로 따라갈 공의 자리(물리 좌표). 이번에 난 소리를 돌려준다. */
  update(dt: number, ball: Point, eye: THREE.Vector3): CrowdSound[] {
    this.time += dt;
    this.sounds = [];
    if (this.mood && this.time > this.mood.until) this.mood = null;
    this.members.forEach((m, i) => {
      if (!m.group.visible) return;
      if (this.raid?.who === i) this.charge(m, this.raid, dt); else this.watch(m, SEATS[i], i, dt, ball);
      // 카메라와 겹치면 머리 안쪽이 화면을 덮는다
      m.mesh.visible = Math.hypot(m.group.position.x - eye.x, m.group.position.z - eye.z) > 0.4;
    });
    return this.sounds;
  }

  private watch(m: Person, s: Seat, i: number, dt: number, ball: Point): void {
    const yaw = Math.atan2(-s.y, -s.x * 0.5), f = frame(s.x, -s.y, yaw, m.height);
    m.place(s.x, -s.y, yaw);
    m.animate(dt, 0);
    const seat = BENCH.h / m.height;
    if (s.sit) m.pose(sit(f, seat, this.time + i));
    if (this.mood) {
      const { kind, from, until } = this.mood, late = i * 0.13;
      const k = Math.min(ease((this.time - from - late) / 0.3), ease((until - this.time + late - 0.5) / 0.3));
      const chest = (s.sit ? seat + 0.05 : 0.468) + 0.2, t = this.time + i * 1.7;
      // 셋 중 하나는 박수 대신 환호한다
      m.pose(kind === 'laugh' ? laugh(f, chest, t) : kind === 'cheer' || i % 3 === 2 ? cheer(f, chest, t) : clap(f, chest, t), k);
    }
    m.pose({ look: glance(s, m.height * 0.93, yaw, ball) });
  }

  private charge(m: Person, r: Raid, dt: number): void {
    r.clock += dt;
    const arrive = r.gust.t - LEAN, pace = r.length / Math.max(0.3, arrive - r.start), aim = Math.atan2(r.gust.dirY, r.gust.dirX);
    const running = r.clock < arrive ? (r.clock - r.start) * pace : r.clock > r.back ? r.length - (r.clock - r.back) * SPEED : r.length;
    if (r.clock > r.back && running <= 0) { this.raid = null; this.show(this.seen); return; }
    const moving = r.clock > r.start && (r.clock < arrive || r.clock > r.back);
    const { at, yaw } = along(r.path, Math.max(0, running)), facing = moving ? yaw + (r.clock > r.back ? Math.PI : 0) : r.clock <= r.start ? yaw : aim;
    const now = m.group.rotation.y - Math.PI / 2, turned = now + Math.atan2(Math.sin(facing - now), Math.cos(facing - now)) * (1 - Math.exp(-dt * 14));
    m.place(at.x, -at.y, turned);
    m.animate(dt, moving ? (r.clock > r.back ? SPEED : pace) : 0);
    if (moving && Math.floor(r.clock * 5.5) !== r.steps) { r.steps = Math.floor(r.clock * 5.5); this.sounds.push('step'); }
    const lean = Math.min(ease((r.clock - arrive) / LEAN), ease((r.gust.t + GUST.time + 0.25 - r.clock) / 0.25));
    const f = frame(at.x, -at.y, turned, m.height);
    if (lean > 0) m.pose({ ...blow(f, TABLE_HEIGHT + 0.045, m.height, 1, r.clock), look: { yaw: aim, pitch: -0.45 } }, lean);
    if (r.clock >= r.gust.t && !r.blown) { r.blown = true; this.sounds.push('blow'); }
    // 불고 나서 약 올린다
    const taunt = Math.min(ease((r.clock - r.gust.t - GUST.time - 0.1) / 0.2), ease((r.back + 1.2 - r.clock) / 0.3));
    if (taunt > 0) m.pose({ hands: cheer(f, 0.67, r.clock).hands }, taunt);
    if (r.blown && !this.mood && r.clock > r.gust.t + GUST.time) { this.react('laugh', 2); this.sounds.push('laugh'); }
  }
}

/** 고개를 돌릴 수 있는 만큼만 공을 본다. */
function glance(from: Point, eye: number, facing: number, ball: Point): NonNullable<Posture['look']> {
  const dx = ball.x - from.x, dy = ball.y - from.y, off = Math.atan2(dy, dx) - facing;
  const turn = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(off), Math.cos(off))));
  return { yaw: facing + turn, pitch: -Math.atan2(eye - TABLE_HEIGHT, Math.hypot(dx, dy)) };
}

const gap = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const measure = (path: readonly Point[]) => path.slice(1).reduce((sum, p, i) => sum + gap(path[i], p), 0);

/** 길을 distance만큼 간 자리와 그때 향하는 쪽 */
function along(path: readonly Point[], distance: number): { at: Point; yaw: number } {
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i], d = gap(a, b);
    if (distance <= d || i === path.length - 1) {
      const k = d ? Math.min(1, distance / d) : 1;
      return { at: { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k }, yaw: Math.atan2(b.y - a.y, b.x - a.x) };
    }
    distance -= d;
  }
  return { at: path[0], yaw: 0 };
}

/** 테이블을 돌아서 가는 가장 짧은 길. 필요하면 모서리를 하나나 둘 지난다. */
export function route(from: Point, to: Point, table: Table): Point[] {
  const w = table.length / 2 + TABLE_EDGE, h = table.width / 2 + TABLE_EDGE;
  const clear = (a: Point, b: Point) => {
    for (let i = 0; i <= 40; i++) { const x = a.x + (b.x - a.x) * i / 40, y = a.y + (b.y - a.y) * i / 40; if (Math.abs(x) < w + 0.12 && Math.abs(y) < h + 0.12) return false; }
    return true;
  };
  const corners = [[1, 1], [-1, 1], [-1, -1], [1, -1]].map(([x, y]) => ({ x: x * (w + 0.4), y: y * (h + 0.4) }));
  const ways = [[from, to], ...corners.map(c => [from, c, to]), ...corners.flatMap((c, i) => [1, 3].map(n => [from, c, corners[(i + n) % 4], to]))];
  const open = ways.filter(p => p.slice(1).every((q, i) => clear(p[i], q)));
  return open.sort((a, b) => measure(a) - measure(b))[0] ?? [from, to];
}
