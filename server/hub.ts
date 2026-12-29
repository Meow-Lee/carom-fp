import { CLOSE_REPLACED, parseClient, VERSION } from '../shared/protocol.ts';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import { cleanNick, randomText } from './players.ts';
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
  private readonly rooms = new Map<string, Room>();
  private readonly roomOf = new Map<number, Room>();
  private readonly online = new Map<number, Conn>();
  private readonly conns = new Set<Conn>();
  private beat?: ReturnType<typeof setInterval>;
  private readonly wrongCodes = new Limit(10, 60_000);
  private readonly newPlayers = new Limit(20, 3_600_000);

  /** 초대 링크에 쓸 바깥 주소 */
  publicUrl: string | null = null;

  constructor(players: Players, records: Records) { this.players = players; this.records = records; }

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
    if (!player) return;
    const room = this.roomOf.get(player.id);
    switch (msg.type) {
      case 'profile': return this.reply(conn, { type: 'profile', profile: this.records.profile(player.id, player.nick, msg.kind) });
      case 'versus': {
        const versus = this.records.versus(player.id, msg.nick, msg.kind);
        return versus ? this.reply(conn, { type: 'versus', versus }) : undefined;
      }
      case 'reissue': return this.reply(conn, { type: 'welcome', nick: player.nick, origin: this.publicUrl, code: this.players.reissue(player.id) });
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

  private register(conn: Conn, raw: string): void {
    if (conn.player) return;
    const deny = (reason: 'nick' | 'busy', message: string) => this.reply(conn, { type: 'denied', reason, message });
    if (this.newPlayers.full(conn.ip)) return deny('busy', '닉네임을 너무 많이 만들었습니다. 한 시간 뒤 다시 해 주세요.');
    const nick = cleanNick(raw);
    if (!nick) return deny('nick', '닉네임은 글자, 숫자, _, -로 2~12자여야 합니다.');
    const made = this.players.register(nick);
    if (!made) return deny('nick', '이미 있는 닉네임입니다.');
    this.newPlayers.count(conn.ip);
    this.enter(conn, made.player, made.code);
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
    this.reply(conn, { type: 'welcome', nick: player.nick, origin: this.publicUrl, code });
    const room = this.roomOf.get(player.id);
    // 서버가 다시 켜져 방이 없어졌으면 브라우저도 알게 한다
    if (room) room.connect(player.id); else this.reply(conn, { type: 'closed' });
  }

  private peek(conn: Conn, id: string): void {
    const room = this.rooms.get(id.toUpperCase());
    this.reply(conn, room?.open ? { type: 'info', room: room.id, host: room.host.nick, options: room.options, target: room.host.target, count: room.host.count } : { type: 'gone', room: id });
  }

  close(): void { clearInterval(this.beat); for (const r of [...this.rooms.values()]) r.close(); }
}
