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
import type { AvatarPose, Dance, Ending, Phase, RoomInfo, RoomOptions, RoomState, ServerMsg } from '../shared/protocol.ts';
import type { RatingResult, Tally } from '../shared/records.ts';
import { canTaunt, judge } from '../shared/rules/judge.ts';
import { applyShot, newMatch, withdraw } from '../shared/rules/match.ts';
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

interface Slot { player: Player; /** 들어온 순서 */ order: number; /** 방을 나감 */ left: boolean; height: number; target: number; connected: boolean; away: number; since: number; timer?: ReturnType<typeof setTimeout>; rematch: boolean; body: Condition; bodyAt: number; /** 다음에 칠 샷의 난수 */ luck: number; /** 최근에 말한 때 */ spoken: number[] }

/** 둘에서 넷이 하는 경기 하나. 점수와 공 위치는 모두 여기서 정한다. */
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
  /** 실수한 사람(not) 말고 누구든 먼저 누른 한 명이 세러머니를 할 수 있는 때. 한 번 하면 없어진다. */
  private mock: { not: number; from: number; until: number } | null = null;
  /** 최근 채팅. DB에는 저장하지 않고 방과 함께 사라진다 */
  private chats: ChatLine[] = [];
  private ending: Ending | null = null;
  /** 공이 구르는 사이에 빠진 사람. 공이 멈추면 처리한다 */
  private quitting: { slot: Slot; ending: Ending }[] = [];
  private count = 0;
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
  /** 플레이어가 방을 떠났다. 마지막 사람이면 방도 없어진다 */
  private readonly gone: (room: Room, player: number) => void;
  private readonly records: Records;

  constructor(id: string, options: RoomOptions, records: Records, send: (player: number, msg: ServerMsg) => void, gone: (room: Room, player: number) => void) {
    this.id = id;
    this.options = options;
    this.records = records;
    this.balls = openingBalls(options.kind, 0);
    this.send = send;
    this.gone = gone;
  }

  /** 먼저 들어온 사람이 방장이다. 끊겨 있으면 그다음 사람이 맡는다 */
  private get chief(): Slot {
    const by = this.members.toSorted((a, b) => a.order - b.order);
    return by.find(s => s.connected) ?? by[0];
  }
  get open(): boolean { return this.phase === 'waiting' && this.slots.length < this.options.size; }
  /** 방 목록에 보일 내용. 들어갈 수 없거나 모두 끊겨 있으면 null */
  get info(): RoomInfo | null {
    if (!this.open || !this.members.some(s => s.connected)) return null;
    const { player, target } = this.chief;
    return { room: this.id, host: player.nick, options: this.options, target, count: this.members.length };
  }
  /** 방에 남아 있는 사람 */
  private get members(): Slot[] { return this.slots.filter(s => !s.left); }
  get empty(): boolean { return this.members.length === 0; }
  /** 두 사람의 경기에서는 한쪽이 끊기면 멈추고 기다린다. 여럿이면 끊긴 사람의 차례에만 멈춘다 */
  private get duel(): boolean { return this.match?.players.length === 2; }

  add(player: Player, target: number, height: number): void {
    if (this.options.ranked && this.slots.length) target = this.slots[0].target; // 공식 경기는 목표가 같다
    this.slots.push({ player, order: this.count++, left: false, target, height, connected: true, away: 0, since: 0, rematch: false, body: rested(), bodyAt: 0, luck: Math.random(), spoken: [] });
    // 팀전은 방장이 짝을 정한 뒤 시작한다
    if (this.slots.length === this.options.size && !this.options.team) this.begin(); else this.sync();
    this.sendChats(player.id);
  }

  /** 방장이 시작한다. 개인전은 두 명부터, 팀전은 네 명이 모두 있어야 한다. */
  start(id: number): void {
    if (this.phase === 'waiting' && this.chief.player.id === id && this.slots.length >= this.least) this.begin();
  }

  /** 방장이 팀의 짝을 바꾼다. 세 번이면 모든 짝을 거쳐 처음으로 돌아온다. */
  mixTeams(id: number): void {
    if (this.phase !== 'waiting' || !this.options.team || this.chief.player.id !== id || this.slots.length < 4) return;
    const [a, b, c, d] = this.slots;
    this.slots = [a, c, d, b];
    this.sync();
  }

  /** 경기를 하는 데 필요한 사람 수 */
  private get least(): number { return this.options.team ? 4 : 2; }

  private begin(): void {
    const { kind, rules, seconds } = this.options;
    this.match = newMatch(kind, rules, this.slots.map(s => ({ name: s.player.nick, target: s.target })), this.options.team);
    this.balls = openingBalls(kind, 0);
    this.quiet = 0;
    this.mock = null;
    this.quitting = [];
    this.ending = null;
    this.key = randomText(20);
    this.startedAt = Date.now();
    this.played = false;
    this.ratings = null;
    this.tally = this.duel ? this.records.between(this.slots[0].player.id, this.slots[1].player.id, kind) : null;
    for (const s of this.slots) { s.rematch = false; s.away = 0; s.body = rested(); }
    clearTimeout(this.idle);
    this.aim(seconds ? seconds * 1000 + ENTRY : null);
    // 끊긴 사람이 있는 채로 시작한 경우
    for (const s of this.slots) if (!s.connected) { s.since = Date.now(); this.expect(s); }
    this.sync();
  }

  // ---- 접속 ----

  /** 다시 들어온 플레이어에게 지금 상태를 모두 보낸다. */
  connect(id: number): void {
    const s = this.slot(id), { chief } = this;
    if (!s.connected) {
      s.connected = true;
      s.away += Date.now() - s.since;
      clearTimeout(s.timer);
      this.resume();
    }
    clearTimeout(this.idle);
    this.send(id, { type: 'state', state: this.state(this.slots.indexOf(s)) });
    this.sendChats(id);
    if (this.phase === 'waiting' && chief !== this.chief) this.sync(); else this.presence();
  }

  disconnect(id: number): void {
    const s = this.slot(id);
    if (!s.connected) return;
    s.connected = false;
    s.since = Date.now();
    if (this.playing) { this.pause(); if (!this.out(s)) this.expect(s); }
    if (this.phase === 'waiting') this.sync(); else this.presence();
    this.watchIdle();
  }

  /** 경기 중 끊긴 사람을 정해진 시간까지만 기다린다. 두 사람의 경기에서는 끝난 뒤 돌아와 다시 할 수 있게 자리를 남긴다. */
  private expect(s: Slot): void {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => { const { duel } = this; this.quit(s, 'left'); if (!duel) this.depart(s); }, Math.max(0, AWAY_LIMIT - s.away));
  }

  private watchIdle(): void {
    clearTimeout(this.idle);
    if (!this.playing && this.members.every(s => !s.connected)) this.idle = setTimeout(() => this.close(), IDLE_LIMIT);
  }

  private presence(): void {
    if (this.slots.length < 2) return;
    this.all({ type: 'presence', connected: this.slots.map(s => s.connected), clock: this.clock(), paused: this.left !== null });
  }

  // ---- 경기 ----

  shot(id: number, asked: Shot): void {
    const by = this.slots.findIndex(s => s.player.id === id);
    // 브라우저는 공이 멈추자마자 칠 수 있으므로, 제한 시간이 시작되기 전이라도 멈춘 뒤에 온 샷은 받는다
    const open = this.phase === 'aim' || (this.phase === 'rolling' && this.match?.winner === null && Date.now() >= this.stopped);
    if (!open || !this.match || this.match.turn !== by) return this.reject(by);
    const { table } = SETUPS[this.options.kind], cue = this.match.ball, shooter = this.slots[by], shot = { ...asked, slip: slips(this.body(shooter), asked.side, asked.top, shooter.luck) };
    const len = Math.hypot(shot.dirX, shot.dirY);
    const min = Math.sin(minCueLift(table, this.balls, cue, { x: shot.dirX / len, y: shot.dirY / len }, shot.side, shot.top));
    if (shot.lift < min - 0.001) return this.reject(by); // 쿠션이나 공을 통과하는 큐
    // 난입이 뽑히면 바람을 넣어 다시 계산하고, 그 결과를 그대로 판정한다
    const raids = !this.options.ranked, plain = simulate(table, this.balls, cue, shot, raids);
    const gust = raids ? planGust(this.quiet, table, plain, cue, shot, Math.random) : null;
    this.quiet = gust ? 0 : this.quiet + 1;
    const { events, final, duration } = gust ? simulate(table, this.balls, cue, shot, false, gust) : plain;
    const judgement = judge(this.options.kind, events, cue);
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
    this.mock = canTaunt(judgement) ? { not: by, from: this.stopped, until: now + rest + TAUNT.window * 1000 } : null;
    this.timer = setTimeout(() => {
      if (match.winner !== null) this.finish(match.winner, 'complete');
      else {
        this.aim(next === null ? null : next + this.bonus);
        const { quitting } = this;
        this.quitting = [];
        if (quitting.length) for (const q of quitting) this.quit(q.slot, q.ending); else this.presence();
      }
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
  taunt(id: number, dance: Dance): void {
    const by = this.slots.findIndex(s => s.player.id === id), now = Date.now();
    if (!this.mock || this.mock.not === by || now < this.mock.from || now > this.mock.until) return;
    this.mock = null;
    this.all({ type: 'taunt', by, dance });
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
  private conditions(): Condition[] { return this.slots.map(s => this.body(s)); }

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

  /** 기권한다. 셋 이상이면 그 사람만 빠지고 나머지는 이어서 한다. 방에는 남아 구경할 수 있다. */
  resign(id: number): void { if (this.playing) this.quit(this.slot(id), 'resign'); }

  /** 이번 경기에서 이미 빠졌는지 */
  private out(s: Slot): boolean { return this.match?.players[this.slots.indexOf(s)].gone ?? false; }

  private quit(s: Slot, ending: Ending): void {
    if (!this.playing || this.out(s)) return;
    clearTimeout(s.timer);
    // 구르는 중에 차례를 바꾸면 화면이 건너뛰므로 멈춘 뒤에 뺀다. 두 사람의 경기는 바로 끝난다
    if (!this.duel && this.phase === 'rolling') { if (!this.quitting.some(q => q.slot === s)) this.quitting.push({ slot: s, ending }); return; }
    const { match, change } = withdraw(this.match!, this.slots.indexOf(s));
    this.match = match;
    if (match.winner !== null) return this.finish(match.winner, ending);
    if (change === 'switch') { this.aim(this.options.seconds ? this.options.seconds * 1000 : null); this.sync('quit'); } else this.sync();
  }

  rematch(id: number): void {
    if (this.phase !== 'over') return;
    this.slot(id).rematch = true;
    const { members } = this;
    // 다음 판은 다음 사람부터 친다. 한 칸씩 밀어도 팀은 그대로다
    if (members.length >= this.least && members.every(s => s.rematch && s.connected)) { this.slots = [...members.slice(1), members[0]]; this.begin(); } else this.sync();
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
    const by = this.slots.findIndex(s => s.player.id === id);
    this.slots.forEach((s, i) => { if (i !== by && s.connected) this.send(s.player.id, { type: 'pose', by, pose }); });
  }

  /** 방을 나간다. 경기 중이면 기권이다. */
  leave(id: number): void {
    const s = this.slot(id);
    this.resign(id);
    this.depart(s);
  }

  /** 자리를 비운다. 남은 사람으로 더 할 수 없으면 방을 닫는다. */
  private depart(s: Slot): void {
    if (s.left) return;
    this.send(s.player.id, { type: 'closed' });
    s.left = true;
    s.connected = false;
    clearTimeout(s.timer);
    this.gone(this, s.player.id);
    if (this.phase === 'waiting') this.slots = this.members;
    const { members } = this;
    if (!members.length || (this.phase === 'over' && members.length < this.least)) return this.close();
    // 남은 사람이 모두 다시 하기로 한 뒤 한 명이 나갔으면 바로 시작한다
    if (this.phase === 'over' && members.every(m => m.rematch && m.connected)) return this.rematch(members[0].player.id);
    // 구르는 중에 상태를 통째로 보내면 화면이 건너뛴다. 공이 멈추면 다시 알린다
    if (this.phase === 'rolling') this.presence(); else this.sync();
    this.watchIdle();
  }

  close(): void {
    this.stopClock();
    clearTimeout(this.idle);
    const { members } = this;
    for (const s of members) { clearTimeout(s.timer); s.left = true; }
    for (const s of members) { this.gone(this, s.player.id); if (s.connected) this.send(s.player.id, { type: 'closed' }); }
  }

  private finish(winner: number | 'draw', ending: Ending): void {
    if (!this.playing) return;
    this.stopClock();
    for (const s of this.slots) clearTimeout(s.timer);
    this.match = { ...this.match!, winner };
    this.phase = 'over';
    this.ending = ending;
    this.save(ending);
    this.sync();
    if (this.members.length < this.least) this.close(); else this.watchIdle();
  }

  /** 결과를 전적에 남긴다. 아무도 치지 않고 끝난 경기는 남기지 않는다. */
  private save(ending: Ending): void {
    if (!this.played) return;
    const ids = this.slots.map(s => s.player.id), [a, b] = ids;
    try {
      this.ratings = this.records.save({ key: this.key, options: this.options, players: ids, match: this.match!, ending, startedAt: this.startedAt });
      if (this.duel) this.tally = this.records.between(a, b, this.options.kind);
    } catch (e) { console.error('경기 결과를 저장하지 못했습니다:', e); } // 저장에 실패해도 결과는 보여 준다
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
    if (this.allHere || this.phase !== 'aim' || this.left !== null || !this.options.seconds) return;
    this.left = Math.max(0, this.deadline - Date.now());
    clearTimeout(this.timer);
  }

  /** 시간이 흐르려면 접속해 있어야 하는 사람이 모두 있는지 */
  private get allHere(): boolean { return this.duel ? this.slots.every(s => s.connected) : this.slots[this.match!.turn].connected; }

  private resume(): void {
    if (this.phase !== 'aim' || this.left === null || !this.allHere) return;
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

  /** 접속해 있는 사람이 경기를 하고 있는지 */
  get busy(): boolean { return this.playing && this.members.some(s => s.connected); }

  private get playing(): boolean { return this.phase === 'aim' || this.phase === 'rolling'; }
  private slot(id: number): Slot { return this.slots.find(s => s.player.id === id)!; }
  private all(msg: ServerMsg): void { for (const s of this.slots) if (s.connected) this.send(s.player.id, msg); }
  private sync(note: RoomState['note'] = null): void {
    this.slots.forEach((s, i) => { if (s.connected) this.send(s.player.id, { type: 'state', state: this.state(i, note) }); });
  }

  private state(you: number, note: RoomState['note'] = null): RoomState {
    return {
      room: this.id, you, host: this.slots.indexOf(this.chief), phase: this.phase, options: this.options,
      seats: this.slots.map(s => ({ nick: s.player.nick, height: s.height, target: s.target, connected: s.connected, left: s.left })),
      match: this.match, balls: this.balls, clock: this.clock(), paused: this.left !== null, ending: this.ending,
      rematch: this.slots.map(s => s.rematch), conditions: this.conditions(), luck: this.slots[you].luck, tally: this.tally, ratings: this.ratings, note,
    };
  }
}
