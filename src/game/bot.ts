import { CHALK } from '../../shared/chalk.ts';
import type { Point } from '../../shared/physics/ball.ts';
import { isDance } from '../../shared/protocol.ts';
import type { AvatarPose, Body, Dance } from '../../shared/protocol.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { Plan, Question } from './brain.ts';
import { riseFrom, takeStance } from './bridge.ts';
import type { Stand } from './bridge.ts';
import { CHALK_TIME } from './chalk.ts';
import { DANCE_TIME, pickDance } from './dance.ts';
import { eyeHeight, stancePose, WALKWAY } from './player.ts';
import { Route } from './route.ts';

/** AI의 키(cm)와 걷는 속도(m/s) */
export const BOT_HEIGHT = 176;
const PACE = 1.5;
/** 떠올린 샷이 일찍 나와도 이만큼은 생각한다. 친 뒤에는 이만큼 자세를 지킨다(초) */
const PONDER = 0.8, FOLLOW = 0.9;
/** 상대가 실수했을 때 세러머니를 할 확률 */
const TAUNTS = 0.35;

/** 지금의 경기 모습. question은 AI가 칠 차례일 때만 있다. */
export interface Situation { question: Question | null; /** 상대가 칠 차례 */ waiting: boolean; balls: readonly Point[]; cue: number; worn: number; /** 눈으로 따라갈 공 */ ball: Point; rival: Point }
interface Orders { strike(plan: Plan): void; chalk(): void }

/** AI 상대의 몸. 온라인 상대와 같은 자세 값을 만들어 같은 아바타로 보인다. */
export class Bot {
  readonly seat: number;
  private readonly spots: readonly Point[];
  private readonly orders: Orders;
  private readonly worker = new Worker(new URL('./brain.worker.ts', import.meta.url), { type: 'module' });
  private at: Point;
  private yaw: number;
  private state: 'idle' | 'think' | 'aim' | 'follow' = 'idle';
  /** state가 바뀐 뒤 지난 시간(초)과, 치기까지 겨냥하는 시간 */
  private time = 0;
  private hold = 0;
  private plan: Plan | null = null;
  private stand: Stand | null = null;
  /** 이번 샷의 손과 자세 */
  private form: { left: boolean; body: Body } = { left: false, body: 'stand' };
  private act: { kind: 'chalk' | Dance; time: number } | null = null;
  private danced: Dance | null = null;
  private route: Route | null = null;
  /** 이번 상대 차례에 이미 비켜섰는지 */
  private aside = false;

  /** spots는 상대가 칠 때 비켜설 자리 */
  constructor(seat: number, spots: readonly (Point & { yaw: number })[], orders: Orders) {
    this.seat = seat;
    this.spots = spots;
    this.orders = orders;
    ({ yaw: this.yaw, ...this.at } = spots[seat]);
    this.worker.onmessage = (e: MessageEvent<Plan>) => { this.plan = e.data; };
  }

  dispose(): void { this.worker.terminate(); }

  /** 상대가 실수했다. 세러머니를 하기로 했으면 그 종류를 돌려준다. */
  tease(): Dance | null {
    if (this.state !== 'idle' || this.act || Math.random() > TAUNTS) return null;
    this.route = null;
    this.danced = pickDance(this.danced);
    this.act = { kind: this.danced, time: 0 };
    return this.danced;
  }

  update(dt: number, s: Situation): AvatarPose {
    this.time += dt;
    if (this.act && (this.act.time += dt) >= (this.act.kind === 'chalk' ? CHALK_TIME : DANCE_TIME)) {
      if (this.act.kind === 'chalk') this.orders.chalk();
      this.act = null;
    }
    const heading = this.act ? null : this.walk(dt);
    if (this.state === 'idle') this.rest(s);
    else if (this.state === 'think' && this.plan && !this.act && this.time > PONDER) this.approach(this.plan, s);
    else if (this.state === 'aim' && this.time >= this.hold) {
      this.enter('follow');
      this.orders.strike(this.plan!);
    } else if (this.state === 'follow' && this.time > FOLLOW) { this.enter('idle'); this.form = { left: false, body: 'stand' }; }

    if (this.state === 'aim' || this.state === 'follow') return this.stoop(s);
    const look = isDance(this.act?.kind) ? s.rival : s.ball, to = heading ?? Math.atan2(look.y - this.at.y, look.x - this.at.x);
    this.yaw += Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)) * Math.min(1, dt * 7);
    return { ...this.at, z: eyeHeight(BOT_HEIGHT), yaw: this.yaw, pitch: heading === null ? -0.3 : -0.1, fx: this.at.x, fy: this.at.y, up: 0, cue: null, act: this.act?.kind ?? null, left: this.form.left };
  }

  private enter(state: Bot['state']): void { this.state = state; this.time = 0; }

  private rest(s: Situation): void {
    if (s.question) {
      this.enter('think');
      this.aside = false;
      this.route = this.plan = null;
      this.worker.postMessage(s.question);
      if (!this.act && s.worn >= CHALK.safe) this.act = { kind: 'chalk', time: 0 };
    } else if (s.waiting && !this.aside) {
      // 상대가 칠 공과 상대에게서 가장 먼 구석으로 비켜선다
      const far = (p: Point) => Math.hypot(p.x - s.ball.x, p.y - s.ball.y) + Math.hypot(p.x - s.rival.x, p.y - s.rival.y);
      this.aside = true;
      this.go(this.spots.reduce((a, b) => far(b) > far(a) ? b : a), s);
    }
  }

  /** 고른 샷을 칠 자리로 걸어가 엎드린다. */
  private approach(p: Plan, s: Situation): void {
    const { table } = SETUPS[s.question!.kind];
    if (!this.stand) {
      // 오른손잡이라 오른손으로 서서 닿지 않을 때만 왼손을 쓰고, 그래도 안 되면 나무틀에 오른다
      const by = (left: boolean) => takeStance(table, s.balls, s.cue, p.yaw, p.lift, p.top, BOT_HEIGHT, null, false, { left }), right = by(false), other = right.body === 'stand' ? right : by(true);
      this.stand = other.body === 'stand' ? other : right;
      this.form = { left: this.stand.left, body: this.stand.body };
      this.go(riseFrom(this.stand, table, WALKWAY), s);
    }
    if (this.route) return;
    this.enter('aim');
    this.hold = 2.4 + Math.random() * 1.2;
    this.stand = null;
  }

  private stoop(s: Situation): AvatarPose {
    const { time, hold } = this, p = this.plan!, aiming = this.state === 'aim';
    // 겨냥하며 조금 흔들리다 멈추고, 큐를 두 번 흔들어 본 뒤 뒤로 당긴다
    const wobble = aiming ? 0.05 * Math.exp(-1.6 * time) * Math.sin(time * 5) : 0, left = hold - time;
    const gap = !aiming ? -0.12 : left < 0.55 ? 0.05 + 0.13 * Math.min(1, (0.55 - left) / 0.4) : 0.05 + 0.05 * (1 - Math.cos(Math.max(0, time - 0.8) * 2 * Math.PI / 0.75));
    const yaw = p.yaw + wobble, eye = stancePose(s.balls[s.cue], yaw, BOT_HEIGHT, 1, p.lift, 0);
    this.yaw = p.yaw;
    return { x: eye.x, y: eye.y, z: eye.z, yaw, pitch: eye.pitch, fx: this.at.x, fy: this.at.y, up: 0, act: null, left: this.form.left, cue: { yaw, lift: p.lift, side: p.side, top: p.top, gap, body: this.form.body } };
  }

  private go(to: Point, s: Situation): void {
    if (Math.hypot(to.x - this.at.x, to.y - this.at.y) > 0.05) this.route = new Route([this.at, to], SETUPS[s.balls.length === 3 ? 'three' : 'four'].table, PACE);
  }

  /** 걷는 중이면 가는 방향을 돌려준다. */
  private walk(dt: number): number | null {
    if (!this.route) return null;
    const was = this.at;
    this.at = this.route.step(dt);
    if (this.route.done) this.route = null;
    return Math.atan2(this.at.y - was.y, this.at.x - was.x);
  }
}
