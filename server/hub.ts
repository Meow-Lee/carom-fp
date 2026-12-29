import { CLOSE_REPLACED, parseClient, VERSION } from '../shared/protocol.ts';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import { cleanFeedback, FEEDBACK } from '../shared/feedback.ts';
import type { Feedback } from './feedback.ts';
import { cleanNick, isReserved, randomText } from './players.ts';
import type { Player, Players } from './players.ts';
import type { Records } from './records.ts';
import { Room } from './room.ts';

export interface Socket { send(text: string): void; close(code: number): void }
interface Conn { socket: Socket; ip: string; player: Player | null; tokens: number; at: number; /** 답하지 않은 beat의 수 */ missed: number }

const MAX_ROOMS = 500;
/** 연결 하나가 1초에 보낼 수 있는 메시지와 한꺼번에 몰아 보낼 수 있는 양 */
const RATE = 40, BURST = 80;
const MAX_MESSAGE = 4096;
/** 동시에 접속할 수 있는 수: 모두, 그리고 주소 하나에서 */
const MAX_CLIENTS = 1000, MAX_PER_IP = 30;
/** 연결을 확인하는 간격(ms)과, 이만큼 답이 없으면 끊긴 것으로 보는 횟수 */
export const BEAT = 10_000, MAX_MISSED = 2;
/** 점검을 알리고도 이 시간(ms) 안에 서버가 바뀌지 않으면 배포가 실패한 것으로 보고 다시 연다 */
export const DRAIN_LIMIT = 600_000;

const TAKEN = '이미 있는 닉네임입니다.';

/** 정해진 시간 동안의 횟수를 센다. */
class Limit {
  private readonly max: number;
  private readonly span: number;
  private readonly seen = new Map<string, { n: number; until: number }>();
  constructor(max: number, span: number) { this.max = max; this.span = span; }

  full(key: string): boolean { const s = this.seen.get(key); return !!s && s.until > Date.now() && s.n >= this.max; }

  count(key: string): void {
    const now = Date.now(), s = this.seen.get(key);
    if (s && s.until > now) { s.n++; return; }
    if (this.seen.size > 10_000) for (const [k, v] of this.seen) if (v.until <= now) this.seen.delete(k);
    this.seen.set(key, { n: 1, until: now + this.span });
  }
}

/** 접속한 사람과 방을 이어 준다. */
export class Hub {
  private readonly players: Players;
  private readonly records: Records;
  private readonly feedback: Feedback;
  private readonly notes = new Limit(FEEDBACK.perHour, 3_600_000);
  private readonly rooms = new Map<string, Room>();
  private readonly roomOf = new Map<number, Room>();
  private readonly online = new Map<number, Conn>();
  private readonly conns = new Set<Conn>();
  private beat?: ReturnType<typeof setInterval>;
  private readonly wrongCodes = new Limit(10, 60_000);
  private readonly newPlayers = new Limit(20, 3_600_000);
  private readonly renames = new Limit(5, 3_600_000);

  /** 곧 점검이라 새 경기를 받지 않는 동안의 타이머 */
  private drain?: ReturnType<typeof setTimeout>;

  /** 초대 링크에 쓸 바깥 주소 */
  publicUrl: string | null = null;

  /** 받은 의견을 볼 수 있는 플레이어 */
  private readonly owner: number | null;

  /** ownerHash: 주인만 아는 코드의 해시. 없으면 아무도 의견을 볼 수 없다 */
  constructor(players: Players, records: Records, feedback: Feedback, ownerHash?: string) {
    this.players = players; this.records = records; this.feedback = feedback;
    this.owner = ownerHash ? players.reserveOwner(ownerHash) : null;
  }

  private owns(player: Player): boolean { return player.id === this.owner; }

  /** 곧 서버를 바꾼다고 알리고 새 경기를 막는다. 아직 하고 있는 경기의 수를 돌려준다. 여러 번 불러도 된다. */
  prepare(): number {
    if (!this.drain) {
      this.drain = setTimeout(() => { this.drain = undefined; this.announce(false); }, DRAIN_LIMIT);
      this.announce(true);
    }
    return [...this.rooms.values()].filter(r => r.busy).length;
  }

  private announce(on: boolean): void { for (const c of this.conns) this.reply(c, { type: 'maintenance', on }); }

  /** 접속이 너무 많아 더 받을 수 없는지 */
  full(ip: string): boolean {
    if (this.conns.size >= MAX_CLIENTS) return true;
    let same = 0;
    for (const c of this.conns) if (c.ip === ip) same++;
    return same >= MAX_PER_IP;
  }

  /** 인터넷이 끊긴 연결은 스스로 닫히지 않으므로 답이 없으면 닫는다. */
  private check(): void {
    for (const c of [...this.conns]) {
      if (c.missed++ < MAX_MISSED) { this.reply(c, { type: 'beat' }); continue; }
      this.gone(c);
      c.socket.close(1001);
    }
  }

  private gone(conn: Conn): void {
    if (!this.conns.delete(conn)) return;
    // 아무도 없으면 멈춰 있어도 되게 한다
    if (!this.conns.size) { clearInterval(this.beat); this.beat = undefined; }
    const { player } = conn;
    if (!player || this.online.get(player.id) !== conn) return; // 새 창으로 바뀐 옛 연결
    this.online.delete(player.id);
    this.roomOf.get(player.id)?.disconnect(player.id);
  }

  connect(socket: Socket, ip: string): { message(raw: string): void; close(): void } {
    const conn: Conn = { socket, ip, player: null, tokens: BURST, at: Date.now(), missed: 0 };
    this.conns.add(conn);
    this.beat ??= setInterval(() => this.check(), BEAT);
    if (this.drain) this.reply(conn, { type: 'maintenance', on: true });
    return {
      message: raw => {
        if (!this.conns.has(conn)) return;
        if (raw.length > MAX_MESSAGE) return socket.close(1009);
        conn.missed = 0;
        const now = Date.now();
        conn.tokens = Math.min(BURST, conn.tokens + (now - conn.at) / 1000 * RATE);
        conn.at = now;
        if (--conn.tokens < 0) return socket.close(1008);
        const msg = parseClient(raw);
        if (msg) this.handle(conn, msg);
      },
      close: () => this.gone(conn),
    };
  }

  private reply(conn: Conn, msg: ServerMsg): void { conn.socket.send(JSON.stringify(msg)); }

  private handle(conn: Conn, msg: ClientMsg): void {
    if ((msg.type === 'register' || msg.type === 'hello') && msg.v !== VERSION) {
      // 배포하기 전에 열어 둔 화면이다. 하던 경기는 이미 없어졌다
      this.reply(conn, { type: 'closed' });
      return this.reply(conn, { type: 'denied', reason: 'version', message: '게임이 새 버전으로 바뀌었습니다. 새로고침(F5)해 주세요.' });
    }
    if (msg.type === 'register') return this.register(conn, msg.nick);
    if (msg.type === 'hello') return this.hello(conn, msg.code);
    if (msg.type === 'peek') return this.peek(conn, msg.room);
    const { player } = conn;
    if (msg.type === 'ranking') return this.reply(conn, { type: 'ranking', ranking: this.records.ranking(msg.kind, player?.id ?? null) });
    if (msg.type === 'feedback') return this.hear(conn, msg.text, msg.touch);
    if (!player) return;
    const room = this.roomOf.get(player.id);
    if (this.drain && ['create', 'join', 'start', 'rematch'].includes(msg.type)) {
      return this.reply(conn, { type: 'denied', reason: 'maintenance', message: '곧 점검이라 새 경기를 시작할 수 없습니다. 잠시 뒤 다시 해 주세요.' });
    }
    switch (msg.type) {
      case 'discard': case 'inbox':
        if (!this.owns(player)) return;
        if (msg.type === 'discard') this.feedback.remove(msg.id);
        return this.reply(conn, { type: 'inbox', notes: this.feedback.list() });
      case 'profile': return this.reply(conn, { type: 'profile', profile: this.records.profile(player.id, player.nick, msg.kind) });
      case 'versus': {
        const versus = this.records.versus(player.id, msg.nick, msg.kind);
        return versus ? this.reply(conn, { type: 'versus', versus }) : undefined;
      }
      case 'rename': return this.rename(conn, player, msg.nick);
      // 주인의 코드는 서버 설정이 정한다
      case 'reissue': return this.owns(player) ? undefined : this.reply(conn, { type: 'welcome', nick: player.nick, origin: this.publicUrl, code: this.players.reissue(player.id), owner: this.owns(player) });
      case 'create': {
        if (room) return;
        if (this.rooms.size >= MAX_ROOMS) return this.reply(conn, { type: 'denied', reason: 'busy', message: '지금은 방이 가득 찼습니다. 잠시 뒤 다시 해 주세요.' });
        const made = new Room(randomText(8), msg.options, this.records, (id, m) => { const c = this.online.get(id); if (c) this.reply(c, m); }, (r, id) => { this.roomOf.delete(id); if (r.empty) this.rooms.delete(r.id); });
        this.rooms.set(made.id, made);
        this.roomOf.set(player.id, made);
        return made.add(player, msg.target, msg.height);
      }
      case 'join': {
        if (room) return;
        const target = this.rooms.get(msg.room.toUpperCase());
        if (!target?.open) return this.reply(conn, { type: 'denied', reason: 'room', message: '이미 시작했거나 없어진 방입니다.' });
        this.roomOf.set(player.id, target);
        return target.add(player, msg.target, msg.height);
      }
      case 'start': return room?.start(player.id);
      case 'teams': return room?.mixTeams(player.id);
      case 'leave': return room?.leave(player.id);
      case 'resign': return room?.resign(player.id);
      case 'rematch': return room?.rematch(player.id);
      case 'shot': return room?.shot(player.id, msg.shot);
      case 'drink': return room?.drink(player.id);
      case 'chalk': return room?.chalk(player.id);
      case 'taunt': return room?.taunt(player.id);
      case 'chat': return room?.chat(player.id, msg.text);
      case 'pose': return room?.pose(player.id, msg.pose);
    }
  }

  private hear(conn: Conn, raw: string, touch: boolean): void {
    const text = cleanFeedback(raw);
    if (!text) return;
    if (this.notes.full(conn.ip)) return this.reply(conn, { type: 'denied', reason: 'feedback', message: '의견을 많이 보내셨습니다. 한 시간 뒤 다시 보내 주세요.' });
    this.notes.count(conn.ip);
    this.feedback.add(text, conn.player?.nick ?? null, touch);
    this.reply(conn, { type: 'thanks' });
  }

  private register(conn: Conn, raw: string): void {
    if (conn.player) return;
    const deny = (reason: 'nick' | 'busy', message: string) => this.reply(conn, { type: 'denied', reason, message });
    if (this.newPlayers.full(conn.ip)) return deny('busy', '닉네임을 너무 많이 만들었습니다. 한 시간 뒤 다시 해 주세요.');
    const nick = this.usable(conn, raw);
    if (!nick) return;
    const made = this.players.register(nick);
    if (!made) return deny('nick', TAKEN);
    this.newPlayers.count(conn.ip);
    this.enter(conn, made.player, made.code);
  }

  /** 쓸 수 있는 닉네임으로 다듬는다. 쓸 수 없으면 까닭을 알린다. */
  private usable(conn: Conn, raw: string): string | null {
    const nick = cleanNick(raw);
    if (nick && !isReserved(nick)) return nick;
    this.reply(conn, { type: 'denied', reason: 'nick', message: nick ? '쓸 수 없는 닉네임입니다.' : '닉네임은 글자, 숫자, _, -로 2~12자여야 합니다.' });
    return null;
  }

  private rename(conn: Conn, player: Player, raw: string): void {
    if (this.owns(player)) return;
    const deny = (reason: 'nick' | 'busy', message: string) => this.reply(conn, { type: 'denied', reason, message });
    // 방에 있는 사람의 화면에는 이미 예전 닉네임이 보이고 있다
    if (this.roomOf.has(player.id)) return deny('nick', '방에서 나온 뒤에 바꿀 수 있습니다.');
    const key = String(player.id);
    if (this.renames.full(key)) return deny('busy', '닉네임을 너무 자주 바꿨습니다. 한 시간 뒤 다시 해 주세요.');
    const nick = this.usable(conn, raw);
    if (!nick) return;
    const renamed = this.players.rename(player.id, nick);
    if (!renamed) return deny('nick', TAKEN);
    this.renames.count(key);
    conn.player = renamed;
    this.reply(conn, { type: 'welcome', nick, origin: this.publicUrl, code: null, owner: false });
  }

  private hello(conn: Conn, code: string): void {
    if (conn.player) return;
    if (this.wrongCodes.full(conn.ip)) return this.reply(conn, { type: 'denied', reason: 'busy', message: '코드를 여러 번 틀렸습니다. 1분 뒤 다시 해 주세요.' });
    const player = this.players.find(code);
    if (!player) {
      this.wrongCodes.count(conn.ip);
      return this.reply(conn, { type: 'denied', reason: 'code', message: '맞는 복구 코드가 아닙니다.' });
    }
    this.enter(conn, player, null);
  }

  private enter(conn: Conn, player: Player, code: string | null): void {
    const old = this.online.get(player.id);
    conn.player = player;
    this.online.set(player.id, conn);
    old?.socket.close(CLOSE_REPLACED);
    this.reply(conn, { type: 'welcome', nick: player.nick, origin: this.publicUrl, code, owner: this.owns(player) });
    const room = this.roomOf.get(player.id);
    // 서버가 다시 켜져 방이 없어졌으면 브라우저도 알게 한다
    if (room) room.connect(player.id); else this.reply(conn, { type: 'closed' });
  }

  private peek(conn: Conn, id: string): void {
    const room = this.rooms.get(id.toUpperCase());
    this.reply(conn, room?.open ? { type: 'info', room: room.id, host: room.host.nick, options: room.options, target: room.host.target, count: room.host.count } : { type: 'gone', room: id });
  }

  close(): void { clearInterval(this.beat); clearTimeout(this.drain); for (const r of [...this.rooms.values()]) r.close(); }
}
