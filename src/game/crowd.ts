import * as THREE from 'three';
import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { GUST } from '../../shared/physics/gust.ts';
import type { Gust } from '../../shared/physics/gust.ts';
import { BORED, IDLING, OPENER, pick, REACTIONS, WATCHING } from './antics.ts';
import type { Antic, Reaction, Stature } from './antics.ts';
import { buildBeer, buildPhone } from './drink.ts';
import { BLOW, FACES, follow, REST } from './mouth.ts';
import type { Look, People, Person, Posture } from './people.ts';
import { BENCH, TABLE_EDGE, TABLE_HEIGHT } from './player.ts';
import type { Block } from './player.ts';
import { blow, cheer, frame, sit } from './postures.ts';
import { ease } from './shapes.ts';
import { shade } from './textures.ts';

export type CrowdSound = 'step' | 'blow' | 'laugh' | 'whistle';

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
/** 화면을 가리는 사람의 진하기 */
export const GHOST = 0.25;
/** 난입한 사람이 서는 자리: 쿠션 날에서 바깥으로 */
const STAND = TABLE_EDGE + 0.19;

/** 한 사람이 지금 하는 동작과 다음에 할 때(crowd의 시간, 초). gaze는 지금 보는 쪽 */
interface Doing { antic: Antic | null; last: Antic | null; from: number; until: number; gaze: NonNullable<Posture['look']> | null; /** 지금까지 분 휘파람의 수 */ blown?: number }
/** 동작이 바뀔 때 손이 순간 이동하지 않게 잇는 시간(초) */
const BLEND = 0.35;
/** 앉은 사람이 일어서는 시간(초)과 의자에서 나오는 거리(m) */
const RISE = 0.5, STEP_OUT = 0.34;
/** 공이 이만큼 멈춰 있으면 지루해한다(초) */
const DULL = 22;
/** 파도타기의 차례: 테이블을 도는 순서 */
const ORDER = SEATS.map(s => Math.atan2(s.y, s.x)).map((a, _, all) => all.filter(b => b > a).length);

interface Raid { who: number; gust: Gust; clock: number; path: Point[]; length: number; start: number; back: number; spot: Point; steps: number; blown: boolean; noticed: boolean; at: Point }

export class Crowd {
  readonly group = new THREE.Group();
  private members: Person[] = [];
  private raid: Raid | null = null;
  private mood: { kind: Reaction; from: number; until: number; opened: Set<number> } | null = null;
  private doing: Doing[] = SEATS.map(() => ({ antic: null, last: null, from: 0, until: 0, gaze: null }));
  private bottles: THREE.Group[] = [];
  private phones: THREE.Group[] = [];
  /** 공이 멈춘 지 지난 시간(초) */
  private still = 0;
  /** 지난번에 본 공의 자리와, 공이 구르고 있는지 */
  private seen: Point | null = null;
  private rolling = false;
  private time = 0;
  private sounds: CrowdSound[] = [];

  dress(people: People): void {
    this.members = SEATS.map(s => {
      const p = people.create(s.look, s.height, s.paint);
      p.mesh.castShadow = false;
      p.group.add(shade(0.75, 0.75, 0, 0, 0.55));
      const bottle = buildBeer();
      bottle.visible = false;
      this.bottles.push(bottle);
      const phone = buildPhone();
      phone.visible = false;
      this.phones.push(phone);
      this.group.add(p.group, bottle, phone);
      return p;
    });
    // 처음부터 저마다 다른 때에 움직이기 시작한다
    for (const d of this.doing) d.until = this.time + Math.random() * 3;
  }

  /** 모두가 조금씩 다른 때에 저마다 다른 동작으로 반응한다. */
  react(kind: Reaction, seconds = 2.6): void {
    this.mood = { kind, from: this.time, until: this.time + seconds, opened: new Set() };
    // 하던 딴짓은 바로 접는다
    this.doing.forEach((d, i) => { d.until = Math.min(d.until, this.time + BLEND + i * 0.09); });
  }

  /** 숨죽이던 것을 그만둔다. 공이 들어가지 않고 그냥 멈췄을 때 부른다. */
  relax(): void { if (this.mood?.kind === 'hush') { this.mood = null; for (const d of this.doing) d.until = Math.min(d.until, this.time + BLEND); } }

  /** 가장 가까운 구경꾼이 뛰어나와 분다. elapsed는 친 뒤 지난 시간(초) */
  enter(gust: Gust, elapsed: number, table: Table): void {
    const side = Math.abs(gust.x) === table.length / 2 ? { x: Math.sign(gust.x), y: 0 } : { x: 0, y: Math.sign(gust.y) };
    const spot = { x: gust.x + side.x * STAND, y: gust.y + side.y * STAND };
    const routes = SEATS.map(s => route(s, spot, table)), lengths = routes.map(measure), who = lengths.indexOf(Math.min(...lengths));
    const start = Math.max(elapsed, gust.t - LEAN - lengths[who] / SPEED);
    this.raid = { who, gust, clock: elapsed, path: routes[who], length: lengths[who], start, back: gust.t + GUST.time + LINGER, spot, steps: 0, blown: false, noticed: false, at: routes[who][0] };
  }

  /** 난입을 그만둔다(새 경기). */
  clear(): void { this.raid = null; this.mood = null; for (const d of this.doing) d.until = Math.min(d.until, this.time + BLEND); }

  /** 지금 부는 중인지 */
  get blowing(): boolean { const r = this.raid; return r !== null && r.clock >= r.gust.t - LEAN && r.clock < r.back + 0.8; }

  /** ball은 눈으로 따라갈 공의 자리(물리 좌표). 이번에 난 소리를 돌려준다. */
  update(dt: number, ball: Point, blocks: (spots: readonly THREE.Vector3[]) => boolean): CrowdSound[] {
    this.time += dt;
    this.sounds = [];
    if (this.mood && this.time > this.mood.until) this.mood = null;
    if (this.seen && dt > 0) this.rolling = Math.hypot(ball.x - this.seen.x, ball.y - this.seen.y) > 0.02 * dt;
    this.seen = { x: ball.x, y: ball.y };
    this.still = this.rolling || this.mood ? 0 : this.still + dt;
    this.members.forEach((m, i) => {
      if (this.raid?.who === i) { this.bottles[i].visible = this.phones[i].visible = false; this.doing[i].gaze = null; this.charge(m, this.raid, dt); } else this.watch(m, SEATS[i], i, dt, ball);
      m.fade(blocks([m.at('Head'), m.at('Chest'), m.at('Body')]) ? GHOST : 1, dt);
    });
    return this.sounds;
  }

  /** 하던 동작이 끝났으면 다음 것을 고른다. 딴짓 사이에는 잠깐 쉬고, 반응할 때는 이어서 한다. */
  private next(d: Doing, i: number): void {
    if (this.time < d.until) return;
    if (d.antic) d.last = d.antic;
    // 남은 시간이 짧으면 새로 시작하지 않는다
    const { mood } = this, eager = mood !== null && mood.until - this.time > 0.7;
    if (!eager && d.antic) { d.antic = null; d.from = this.time; d.until = this.time + 0.4 + Math.random() * 2.2; return; }
    const list = eager ? REACTIONS[mood.kind] : this.rolling ? Object.values(WATCHING) : this.still > DULL ? [...Object.values(BORED), ...Object.values(IDLING)] : [...Object.values(WATCHING), ...Object.values(IDLING), BORED.phone];
    const opener = eager && !mood.opened.has(i) ? OPENER[mood.kind] : undefined;
    if (eager) mood.opened.add(i);
    d.antic = opener ?? pick(list, SEATS[i].sit, d.last, Math.random);
    d.blown = 0;
    const [least, most] = d.antic.time, span = least + (most - least) * Math.random();
    d.from = this.time;
    d.until = this.time + (eager ? Math.min(span, mood.until - this.time) : span);
  }

  private watch(m: Person, s: Seat, i: number, dt: number, ball: Point): void {
    const d = this.doing[i];
    this.next(d, i);
    const { antic } = d, t = this.time - d.from, k = antic ? Math.min(ease(t / BLEND), ease((d.until - this.time) / BLEND)) : 0, span = d.until - d.from;
    const turn = antic?.turn?.(t, span) ?? 0, yaw = Math.atan2(-s.y, -s.x * 0.5) + turn, seat = s.sit ? BENCH.h / m.height : null;
    // 일어서는 사람은 의자에서 한 걸음 나온다. 다 선 뒤에만 뛴다
    const stood = seat !== null && antic?.rise ? Math.min(ease(t / RISE), ease((span - t) / RISE)) : 0, hop = (antic?.hop?.(t) ?? 0) * (seat !== null && antic?.rise ? stood ** 4 : k) * m.height;
    const x = s.x + Math.cos(yaw) * STEP_OUT * stood, y = s.y + Math.sin(yaw) * STEP_OUT * stood, f = frame(x, -y, yaw, m.height, hop);
    m.place(x, -y, yaw, hop);
    follow(m.mouth, antic?.face && k > 0.5 ? antic.face(t, span) : this.mood && this.time > this.mood.from + i * 0.09 ? FACES[this.mood.kind](this.time - this.mood.from - i * 0.09) : REST, dt);
    m.animate(dt, 0);
    if (seat !== null && stood < 1) m.pose(sit(frame(s.x, -s.y, yaw, m.height), seat, this.time + i), 1 - stood);
    const low = (seat === null ? 0.468 : seat + 0.05) + 0.2, me: Stature = { seat: stood > 0 ? null : seat, chest: low + (0.668 - low) * stood, order: ORDER[i] };
    if (antic) m.pose(antic.pose(f, me, t, span), stood > 0 ? k * stood : k);
    const r = this.raid, startled = r !== null && r.noticed && !r.blown;
    m.pose({ look: turn ? { yaw, pitch: 0 } : this.gaze(d, s, i, m.height * (me.chest + 0.262), yaw, startled ? r.at : ball, dt, startled ? 1.5 : TABLE_HEIGHT) });
    if (antic?.whistle && d.blown! < antic.whistle.length && t >= antic.whistle[d.blown!]) { d.blown!++; this.sounds.push('whistle'); }
    const bottle = this.bottles[i], phone = this.phones[i];
    bottle.visible = antic?.prop === 'bottle' && k > 0.5;
    phone.visible = antic?.prop === 'phone' && k > 0.5;
    if (phone.visible) {
      // 화면이 늘 얼굴을 본다
      phone.position.copy(m.hollow('R')).addScaledVector(f.dir(0, 1, 0.1), 0.07);
      phone.lookAt(m.at('Head').addScaledVector(f.dir(0, 1, 0), 0.08));
    }
    if (!bottle.visible) return;
    // 입에 가까울수록 병을 기울인다. 병 입구가 얼굴 쪽으로 온다
    const hand = m.hollow('R'), sip = ease((hand.y / m.height - me.chest - 0.02) / 0.08), up = f.dir(-0.15, 1 - 0.75 * sip, -sip);
    bottle.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), up);
    bottle.position.copy(hand).addScaledVector(up, -0.06);
  }

  /** 고개를 천천히 돌린다. 공이 구르면 하던 일이 무엇이든 공을 본다. */
  private gaze(d: Doing, s: Seat, i: number, eye: number, yaw: number, ball: Point, dt: number, height: number): NonNullable<Posture['look']> {
    const kind = this.rolling && d.antic?.look !== 'mate' || height !== TABLE_HEIGHT ? undefined : d.antic?.look, t = this.time + i * 2.3;
    const goal = kind === 'mate' ? glance(s, eye, yaw, SEATS[mateOf(i)], SEATS[mateOf(i)].sit ? 1.15 : 1.6)
      : kind === 'around' ? { yaw: yaw + 0.9 * Math.sin(t * 1.5), pitch: 0.12 * Math.sin(t * 0.9) }
      : kind === 'up' ? { yaw, pitch: 0.35 } : kind === 'down' ? { yaw, pitch: -0.55 } : glance(s, eye, yaw, ball, height);
    const now = d.gaze ??= goal, ratio = 1 - Math.exp(-dt * 7);
    now.yaw += Math.atan2(Math.sin(goal.yaw - now.yaw), Math.cos(goal.yaw - now.yaw)) * ratio;
    now.pitch += (goal.pitch - now.pitch) * ratio;
    return now;
  }

  private charge(m: Person, r: Raid, dt: number): void {
    r.clock += dt;
    const arrive = r.gust.t - LEAN, pace = r.length / Math.max(0.3, arrive - r.start), aim = Math.atan2(r.gust.dirY, r.gust.dirX);
    const running = r.clock < arrive ? (r.clock - r.start) * pace : r.clock > r.back ? r.length - (r.clock - r.back) * SPEED : r.length;
    if (r.clock > r.back && running <= 0) { this.raid = null; return; }
    const moving = r.clock > r.start && (r.clock < arrive || r.clock > r.back);
    const { at, yaw } = along(r.path, Math.max(0, running)), facing = moving ? yaw + (r.clock > r.back ? Math.PI : 0) : r.clock <= r.start ? yaw : aim;
    const now = m.group.rotation.y - Math.PI / 2, turned = now + Math.atan2(Math.sin(facing - now), Math.cos(facing - now)) * (1 - Math.exp(-dt * 14));
    m.place(at.x, -at.y, turned);
    r.at = at;
    // 뛰어나오는 것을 보고 나머지가 놀란다
    if (moving && !r.noticed) { r.noticed = true; this.react('gasp', Math.max(1.2, r.gust.t + GUST.time - r.clock)); }
    follow(m.mouth, r.clock > r.gust.t + GUST.time ? FACES.laugh(r.clock) : r.clock > arrive ? BLOW : REST, dt);
    m.animate(dt, moving ? (r.clock > r.back ? SPEED : pace) : 0);
    if (moving && Math.floor(r.clock * 5.5) !== r.steps) { r.steps = Math.floor(r.clock * 5.5); this.sounds.push('step'); }
    const lean = Math.min(ease((r.clock - arrive) / LEAN), ease((r.gust.t + GUST.time + 0.25 - r.clock) / 0.25));
    const f = frame(at.x, -at.y, turned, m.height);
    if (lean > 0) m.pose({ ...blow(f, TABLE_HEIGHT + 0.045, m.height, 1, r.clock), look: { yaw: aim, pitch: -0.45 } }, lean);
    if (r.clock >= r.gust.t && !r.blown) { r.blown = true; this.sounds.push('blow'); }
    // 불고 나서 약 올린다
    const taunt = Math.min(ease((r.clock - r.gust.t - GUST.time - 0.1) / 0.2), ease((r.back + 1.2 - r.clock) / 0.3));
    if (taunt > 0) m.pose({ hands: cheer(f, 0.67, r.clock).hands }, taunt);
    if (r.blown && this.mood?.kind !== 'laugh' && r.clock > r.gust.t + GUST.time) { this.react('laugh', 2); this.sounds.push('laugh'); }
  }
}

/** 말을 걸 상대: 가장 가까운 구경꾼 */
const mateOf = (i: number) => SEATS.map((s, n) => ({ n, away: n === i ? Infinity : gap(s, SEATS[i]) })).reduce((a, b) => b.away < a.away ? b : a).n;

/** 고개를 돌릴 수 있는 만큼만 그쪽을 본다. height는 보는 것의 높이 */
function glance(from: Point, eye: number, facing: number, ball: Point, height: number): NonNullable<Posture['look']> {
  const dx = ball.x - from.x, dy = ball.y - from.y, off = Math.atan2(dy, dx) - facing;
  const turn = Math.max(-1.1, Math.min(1.1, Math.atan2(Math.sin(off), Math.cos(off))));
  return { yaw: facing + turn, pitch: -Math.atan2(eye - height, Math.hypot(dx, dy)) };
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
