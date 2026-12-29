import { minCueLift } from '../shared/cue-lift.ts';
import { slips } from '../shared/chalk.ts';
import { CHAT, cleanChat, maySpeak } from '../shared/chat.ts';
import type { ChatLine } from '../shared/chat.ts';
import { afterBeer, afterChalk, afterShot, canDrink, rested, sober } from '../shared/condition.ts';
import type { Condition } from '../shared/condition.ts';
import { planGust } from '../shared/intruder.ts';
import type { Point } from '../shared/physics/ball.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { TAUNT } from '../shared/protocol.ts';
import type { AvatarPose, Ending, Phase, RoomOptions, RoomState, ServerMsg } from '../shared/protocol.ts';
import type { RatingResult, Tally } from '../shared/records.ts';
import { canTaunt, judge } from '../shared/rules/judge.ts';
import { applyShot, newMatch } from '../shared/rules/match.ts';
import type { Match } from '../shared/rules/match.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import type { Player } from './players.ts';
import { randomText } from './players.ts';
import type { Records } from './records.ts';

/** 공이 멈춘 뒤 다음 차례까지. 전송이 늦어 상대 화면이 조금 뒤처진 시간을 메운다. */
const SETTLE = 1500;
/** 첫 샷에 더 주는 시간. 메뉴에서 경기장으로 들어오는 시간이다. */
const ENTRY = 20_000;
/** 경기 중 끊겨 있을 수 있는 시간의 합(한 경기, 한 사람) */
export const AWAY_LIMIT = 90_000;
/** 상대를 기다리는 방과 끝난 방을, 아무도 없을 때 남겨 두는 시간 */
const IDLE_LIMIT = 10 * 60_000;

interface Slot { player: Player; height: number; target: number; connected: boolean; away: number; since: number; timer?: ReturnType<typeof setTimeout>; rematch: boolean; body: Condition; bodyAt: number; /** 다음에 칠 샷의 난수 */ luck: number; /** 최근에 말한 때 */ spoken: number[] }

/** 두 사람의 경기 하나. 점수와 공 위치는 모두 여기서 정한다. */
export class Room {
  readonly id: string;
  readonly options: RoomOptions;
  phase: Phase = 'waiting';
  match: Match | null = null;
  private slots: Slot[] = [];
  private balls: Point[];
  /** 마지막 난입 뒤에 친 샷의 수 */
  private quiet = 0;
  /** 공이 멈추자마자 시작한 세러머니의 시간(ms). 다음 차례의 제한 시간에 더한다. */
  private bonus = 0;
  /** 구르던 공이 멈추는 때. 전달이 늦는 것을 봐서 조금 이르게 잡는다. */
  private stopped = 0;
  /** 세러머니를 할 수 있는 사람과 때. 한 번 하면 없어진다. */
  private mock: { by: number; from: number; until: number } | null = null;
  /** 최근 채팅. DB에는 저장하지 않고 방과 함께 사라진다 */
  private chats: ChatLine[] = [];
  private ending: Ending | null = null;
  private key = '';
  private startedAt = 0;
  /** 이번 경기에서 한 번이라도 쳤는지 */
  private played = false;
  private tally: Tally | null = null;
  private ratings: RatingResult | null = null;
  /** 제한 시간이 끝나는 때. 멈춰 있으면 left에 남은 시간을 둔다. */
  private deadline = 0;
  private left: number | null = null;
  private timer?: ReturnType<typeof setTimeout>;
  private idle?: ReturnType<typeof setTimeout>;
  private readonly send: (player: number, msg: ServerMsg) => void;
  private readonly closed: (room: Room) => void;
  private readonly records: Records;

  constructor(id: string, options: RoomOptions, records: Records, send: (player: number, msg: ServerMsg) => void, closed: (room: Room) => void) {
    this.id = id;
    this.options = options;
    this.records = records;
    this.balls = openingBalls(options.kind, 0);
    this.send = send;
    this.closed = closed;
  }

  get host(): { nick: string; target: number } { return { nick: this.slots[0].player.nick, target: this.slots[0].target }; }
  get open(): boolean { return this.phase === 'waiting' && this.slots.length === 1; }
  get members(): number[] { return this.slots.map(s => s.player.id); }

  add(player: Player, target: number, height: number): void {
    if (this.options.ranked && this.slots.length) target = this.slots[0].target; // 공식 경기는 목표가 같다
    this.slots.push({ player, target, height, connected: true, away: 0, since: 0, rematch: false, body: rested(), bodyAt: 0, luck: Math.random(), spoken: [] });
    if (this.slots.length === 2) this.begin(); else this.sync();
    this.sendChats(player.id);
  }

  private begin(): void {
    const { kind, rules, seconds } = this.options;
    this.match = newMatch(kind, rules, this.slots.map(s => ({ name: s.player.nick, target: s.target })));
    this.balls = openingBalls(kind, 0);
    this.quiet = 0;
    this.mock = null;
    this.ending = null;
    this.key = randomText(20);
    this.startedAt = Date.now();
    this.played = false;
    this.ratings = null;
    this.tally = this.records.between(this.slots[0].player.id, this.slots[1].player.id, kind);
    for (const s of this.slots) { s.rematch = false; s.away = 0; s.body = rested(); }
    clearTimeout(this.idle);
    this.aim(seconds ? seconds * 1000 + ENTRY : null);
    // 방장이 끊긴 사이에 상대가 들어온 경우
    for (const s of this.slots) if (!s.connected) { s.since = Date.now(); this.expect(s); }
    this.sync();
  }

  // ---- 접속 ----

  /** 다시 들어온 플레이어에게 지금 상태를 모두 보낸다. */
  connect(id: number): void {
    const s = this.slot(id);
    if (!s.connected) {
      s.connected = true;
      s.away += Date.now() - s.since;
      clearTimeout(s.timer);
      this.resume();
    }
    clearTimeout(this.idle);
    this.send(id, { type: 'state', state: this.state(this.slots.indexOf(s)) });
    this.sendChats(id);
    this.presence();
  }

  disconnect(id: number): void {
    const s = this.slot(id);
    if (!s.connected) return;
    s.connected = false;
    s.since = Date.now();
    if (this.playing) { this.pause(); this.expect(s); }
    this.presence();
    this.watchIdle();
  }

  /** 경기 중 끊긴 사람을 정해진 시간까지만 기다린다. */
  private expect(s: Slot): void {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => this.finish(this.slots[0] === s ? 1 : 0, 'left'), Math.max(0, AWAY_LIMIT - s.away));
  }

  private watchIdle(): void {
    clearTimeout(this.idle);
    if (!this.playing && this.slots.every(s => !s.connected)) this.idle = setTimeout(() => this.close(), IDLE_LIMIT);
  }

  private presence(): void {
    if (this.slots.length < 2) return;
    const connected: [boolean, boolean] = [this.slots[0].connected, this.slots[1].connected];
    this.all({ type: 'presence', connected, clock: this.clock(), paused: this.left !== null });
  }

  // ---- 경기 ----

  shot(id: number, asked: Shot): void {
    const by = this.slots.findIndex(s => s.player.id === id) as 0 | 1;
    // 브라우저는 공이 멈추자마자 칠 수 있으므로, 제한 시간이 시작되기 전이라도 멈춘 뒤에 온 샷은 받는다
    const open = this.phase === 'aim' || (this.phase === 'rolling' && this.match?.winner === null && Date.now() >= this.stopped);
    if (!open || !this.match || this.match.turn !== by) return this.reject(by);
    const { table } = SETUPS[this.options.kind], shooter = this.slots[by], shot = { ...asked, slip: slips(this.body(shooter), asked.side, asked.top, shooter.luck) };
    const len = Math.hypot(shot.dirX, shot.dirY);
    const min = Math.sin(minCueLift(table, this.balls, by, { x: shot.dirX / len, y: shot.dirY / len }, shot.side, shot.top));
    if (shot.lift < min - 0.001) return this.reject(by); // 쿠션이나 공을 통과하는 큐
    // 난입이 뽑히면 바람을 넣어 다시 계산하고, 그 결과를 그대로 판정한다
    const raids = !this.options.ranked, plain = simulate(table, this.balls, by, shot, raids);
    const gust = raids ? planGust(this.quiet, table, plain, by, shot, Math.random) : null;
    this.quiet = gust ? 0 : this.quiet + 1;
    const { events, final, duration } = gust ? simulate(table, this.balls, by, shot, false, gust) : plain;
    const judgement = judge(this.options.kind, events, by);
    const { match, change } = applyShot(this.match, judgement);
    this.played = true;
    this.match = match;
    this.balls = change === 'last' ? openingBalls(this.options.kind, 1) : final;
    this.phase = 'rolling';
    this.stopClock();
    this.setBody(shooter, afterShot);
    shooter.luck = Math.random();

    const rest = Math.round(duration * 1000) + SETTLE, next = this.options.seconds ? this.options.seconds * 1000 : null;
    this.all({ type: 'shot', result: { by, shot, gust, judgement, match, balls: this.balls, rest, clock: next, conditions: this.conditions() } });
    this.send(id, { type: 'luck', luck: shooter.luck });
    const now = Date.now();
    this.bonus = 0;
    this.stopped = now + rest - SETTLE - 1000;
    this.mock = canTaunt(judgement) ? { by: 1 - by, from: this.stopped, until: now + rest + TAUNT.window * 1000 } : null;
    this.timer = setTimeout(() => {
      if (match.winner !== null) this.finish(match.winner, 'complete');
      else { this.aim(next === null ? null : next + this.bonus); this.presence(); }
    }, rest);
  }

  /** 상대 차례에도 마실 수 있다. */
  drink(id: number): void { const s = this.slot(id); if (canDrink(s.body)) this.treat(s, afterBeer); }
  chalk(id: number): void { this.treat(this.slot(id), afterChalk); }

  private treat(s: Slot, change: (now: Condition) => Condition): void {
    if (!this.playing) return;
    this.setBody(s, change);
    this.all({ type: 'condition', conditions: this.conditions() });
  }

  /** 상대가 실수한 직후 한 번 도발한다. 춤추는 동안 제한 시간에서 손해 보지 않게 그만큼 더해 준다. */
  taunt(id: number): void {
    const by = this.slots.findIndex(s => s.player.id === id) as 0 | 1, now = Date.now();
    if (!this.mock || this.mock.by !== by || now < this.mock.from || now > this.mock.until) return;
    this.mock = null;
    this.all({ type: 'taunt', by });
    if (this.phase === 'rolling') this.bonus = TAUNT.time * 1000;
    const left = this.clock();
    if (left === null) return;
    this.aim(left + TAUNT.time * 1000);
    this.presence();
  }

  private setBody(s: Slot, change: (now: Condition) => Condition): void {
    s.body = change(this.body(s));
    s.bodyAt = Date.now();
  }

  /** 취기는 시간이 지나면 가신다. */
  private body(s: Slot): Condition { return sober(s.body, (Date.now() - s.bodyAt) / 1000); }
  private conditions(): [Condition, Condition] {
    const [a, b] = this.slots;
    return [this.body(a), b ? this.body(b) : rested()];
  }

  private reject(by: number): void {
    this.send(this.slots[by].player.id, { type: 'state', state: this.state(by, 'rejected') });
  }

  private timeout(): void {
    const { match, change } = applyShot(this.match!, { scored: false, foul: null, cushions: 0, hits: 0, miscue: false });
    this.match = match;
    if (change === 'last') this.balls = openingBalls(this.options.kind, 1);
    if (match.winner !== null) return this.finish(match.winner, 'complete');
    this.aim(this.options.seconds * 1000);
    this.sync('timeout');
  }

  resign(id: number): void {
    if (this.playing) this.finish(this.slots[0].player.id === id ? 1 : 0, 'resign');
  }

  rematch(id: number): void {
    if (this.phase !== 'over') return;
    this.slot(id).rematch = true;
    // 다음 판은 선공을 바꾼다
    if (this.slots.every(s => s.rematch && s.connected)) { this.slots.reverse(); this.begin(); } else this.sync();
  }

  chat(id: number, raw: string): void {
    const s = this.slot(id), text = cleanChat(raw);
    if (!text || !maySpeak(s.spoken, Date.now())) return;
    const line = { nick: s.player.nick, text };
    this.chats = [...this.chats, line].slice(-CHAT.keep);
    this.all({ type: 'chat', line });
  }

  private sendChats(id: number): void { if (this.chats.length) this.send(id, { type: 'chats', lines: this.chats }); }

  pose(id: number, pose: AvatarPose): void {
    for (const s of this.slots) if (s.player.id !== id && s.connected) this.send(s.player.id, { type: 'pose', pose });
  }

  /** 방을 나간다. 경기 중이면 기권이다. 한 사람이 나가면 방은 닫힌다. */
  leave(id: number): void {
    this.resign(id);
    this.close();
  }

  close(): void {
    this.stopClock();
    clearTimeout(this.idle);
    for (const s of this.slots) clearTimeout(s.timer);
    this.closed(this);
    this.all({ type: 'closed' });
  }

  private finish(winner: 0 | 1 | 'draw', ending: Ending): void {
    if (!this.playing) return;
    this.stopClock();
    for (const s of this.slots) clearTimeout(s.timer);
    this.match = { ...this.match!, winner };
    this.phase = 'over';
    this.ending = ending;
    this.save(ending);
    this.sync();
    this.watchIdle();
  }

  /** 결과를 전적에 남긴다. 아무도 치지 않고 끝난 경기는 남기지 않는다. */
  private save(ending: Ending): void {
    if (!this.played) return;
    const [a, b] = this.slots.map(s => s.player.id);
    try {
      this.ratings = this.records.save({ key: this.key, options: this.options, players: [a, b], match: this.match!, ending, startedAt: this.startedAt });
      this.tally = this.records.between(a, b, this.options.kind);
    } catch (e) { console.error('경기 결과를 저장하지 못했습니다:', e); } // 저장에 실패해도 두 사람에게 결과는 보여 준다
  }

  // ---- 제한 시간 ----

  private aim(ms: number | null): void {
    this.phase = 'aim';
    this.stopClock();
    if (ms === null) return;
    this.left = ms;
    this.resume();
  }

  private pause(): void {
    if (this.phase !== 'aim' || this.left !== null || !this.options.seconds) return;
    this.left = Math.max(0, this.deadline - Date.now());
    clearTimeout(this.timer);
  }

  /** 둘 다 접속해 있을 때만 시간이 흐른다. */
  private resume(): void {
    if (this.phase !== 'aim' || this.left === null || this.slots.some(s => !s.connected)) return;
    const ms = Math.max(5000, this.left);
    this.left = null;
    this.deadline = Date.now() + ms;
    this.timer = setTimeout(() => this.timeout(), ms);
  }

  private stopClock(): void { clearTimeout(this.timer); this.left = null; }

  private clock(): number | null {
    if (this.phase !== 'aim' || !this.options.seconds) return null;
    return this.left ?? Math.max(0, this.deadline - Date.now());
  }

  // ---- 전송 ----

  private get playing(): boolean { return this.phase === 'aim' || this.phase === 'rolling'; }
  private slot(id: number): Slot { return this.slots.find(s => s.player.id === id)!; }
  private all(msg: ServerMsg): void { for (const s of this.slots) if (s.connected) this.send(s.player.id, msg); }
  private sync(note: RoomState['note'] = null): void {
    this.slots.forEach((s, i) => { if (s.connected) this.send(s.player.id, { type: 'state', state: this.state(i, note) }); });
  }

  private state(you: number, note: RoomState['note'] = null): RoomState {
    const seat = (s: Slot) => ({ nick: s.player.nick, height: s.height, target: s.target, connected: s.connected });
    const [a, b] = this.slots;
    return {
      room: this.id, you: you as 0 | 1, phase: this.phase, options: this.options, seats: [seat(a), b ? seat(b) : null],
      match: this.match, balls: this.balls, clock: this.clock(), paused: this.left !== null, ending: this.ending,
      rematch: [a.rematch, b?.rematch ?? false], conditions: this.conditions(), luck: this.slots[you].luck, tally: this.tally, ratings: this.ratings, note,
    };
  }
}
