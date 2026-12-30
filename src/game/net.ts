import { CHAT, cleanChat, maySpeak } from '../../shared/chat.ts';
import type { ChatLine } from '../../shared/chat.ts';
import { CLOSE_REPLACED, VERSION } from '../../shared/protocol.ts';
import { cleanFeedback } from '../../shared/feedback.ts';
import { TOUCH } from './touch.ts';
import type { Condition } from '../../shared/condition.ts';
import type { Profile, Ranking, Versus } from '../../shared/records.ts';
import type { AvatarPose, ClientMsg, Dance, RoomInfo, RoomState, ServerMsg, ShotResult } from '../../shared/protocol.ts';

/** 비밀번호 대신 이 브라우저에만 두는 접속 토큰 */
const TOKEN_KEY = 'carom.token';
/** 화면과 서버를 다른 곳에 올릴 때만 빌드하면서 정한다. 예: https://carom-fp.이름.workers.dev */
const SERVER = new URL('/ws', import.meta.env.VITE_SERVER || location.origin).href.replace(/^http/, 'ws');

/** at: 받은 때(performance.now 기준). 접속하기 전의 말이면 null */
export interface Said extends ChatLine { id: number; at: number | null }

export interface NetView {
  /** off: 온라인을 쓰지 않음. replaced: 다른 창에서 접속해 여기서는 멈춤 */
  status: 'off' | 'connecting' | 'open' | 'retry' | 'replaced';
  nick: string | null;
  /** 접속하는 중 */
  signingIn: boolean;
  error: string;
  /** 접속 설정에서 한 일의 결과 */
  notice: string;
  /** 사람을 기다리는 방. 아직 받지 못했으면 null */
  rooms: RoomInfo[] | null;
  /** 목록에서 골라 참가하려는 방 */
  picked: RoomInfo | null;
  room: RoomState | null;
  /** 이 방의 최근 채팅 */
  chat: Said[];
  /** 곧 점검하거나 점검 중 */
  maintenance: boolean;
  /** 끝난 방에서 상대가 나감 */
  closed: boolean;
  /** 마지막으로 받은 전적과 순위표 */
  profile: Profile | null;
  versus: Versus | null;
  ranking: Ranking | null;
  /** 내가 보낸 의견의 상태 */
  note: 'sending' | 'sent' | { error: string } | null;
}

export interface NetHandlers {
  /** 방의 전체 상태. 방이 없어지면 null */
  state(s: RoomState | null): void;
  shot(r: ShotResult): void;
  presence(connected: boolean[], clock: number | null, paused: boolean): void;
  condition(c: Condition[]): void;
  luck(luck: number): void;
  taunt(by: number, dance: Dance): void;
  pose(by: number, p: AvatarPose): void;
  chat(line: ChatLine): void;
}

/** 서버와의 연결. 끊기면 저장된 토큰으로 스스로 다시 들어간다. */
export class Net {
  handlers: NetHandlers | null = null;
  private ws: WebSocket | null = null;
  private view: NetView = { status: 'off', nick: null, signingIn: false, error: '', notice: '', rooms: null, picked: null, room: null, chat: [], maintenance: false, closed: false, profile: null, versus: null, ranking: null, note: null };
  private listeners = new Set<() => void>();
  private spoken: number[] = [];
  private count = 0;
  private tries = 0;
  /** 연결되면 보낼 의견. 의견 때문에만 연결했으면 보낸 뒤 끊는다 */
  private pending: { text: string; hangUp: boolean; sentOn?: WebSocket | null } | null = null;
  private timer = 0;
  private token: string | null = null;

  constructor() {
    try {
      this.token = localStorage.getItem(TOKEN_KEY);
      localStorage.removeItem('carom.code'); // 비밀번호가 생기기 전에 쓰던 복구 코드
    } catch { /* 저장이 막혀 있으면 열 때마다 비밀번호를 넣는다 */ }
  }

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  getView = () => this.view;

  private set(patch: Partial<NetView>): void {
    this.view = { ...this.view, ...patch };
    for (const f of this.listeners) f();
  }

  open(): void {
    if (this.ws || this.view.status === 'replaced') return;
    clearTimeout(this.timer);
    this.set({ status: this.tries ? 'retry' : 'connecting' });
    const ws = this.ws = new WebSocket(SERVER);
    ws.onopen = () => {
      this.tries = 0;
      const { token } = this;
      this.set({ status: 'open', error: '', maintenance: false, signingIn: token !== null });
      if (token) this.send({ type: 'hello', token, v: VERSION }); else this.flush();
    };
    ws.onmessage = e => this.receive(JSON.parse(String(e.data)) as ServerMsg);
    ws.onclose = e => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (e.code === CLOSE_REPLACED) return this.set({ status: 'replaced' });
      this.set({ status: 'retry' });
      this.timer = window.setTimeout(() => this.open(), Math.min(8000, 500 * 2 ** this.tries++));
    };
  }

  /** 다른 창에 넘겨준 접속을 이 창으로 되찾는다. */
  takeBack(): void { this.set({ status: 'off' }); this.open(); }

  dispose(): void {
    clearTimeout(this.timer);
    const { ws } = this;
    this.ws = null;
    ws?.close();
  }

  send(msg: ClientMsg): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  login(nick: string, password: string): void { this.set({ error: '', notice: '', signingIn: true }); this.send({ type: 'login', nick, password, v: VERSION }); }
  rename(nick: string): void { this.set({ error: '', notice: '' }); this.send({ type: 'rename', nick }); }
  setPassword(password: string): void { this.set({ error: '', notice: '' }); this.send({ type: 'password', password }); }

  logout(): void {
    this.send({ type: 'logout' });
    this.keep(null);
    this.set({ nick: null, error: '', notice: '', rooms: null, picked: null, profile: null, versus: null, ranking: null });
  }

  private keep(token: string | null): void {
    this.token = token;
    try { if (token) localStorage.setItem(TOKEN_KEY, token); else localStorage.removeItem(TOKEN_KEY); } catch { /* 이 창을 닫을 때까지만 기억한다 */ }
  }

  /** 참가할 방을 고른다. null이면 목록으로 돌아간다. */
  pick(room: RoomInfo | null): void { this.set({ picked: room, error: '', notice: '' }); }

  /** 채팅을 보낸다. 보내지 못했으면 그 까닭을 돌려준다. */
  say(raw: string): string | null {
    const text = cleanChat(raw);
    if (!text) return null;
    if (this.view.status !== 'open') return '연결이 끊겨 보내지 못했습니다';
    if (!maySpeak(this.spoken, performance.now())) return '너무 빨리 보내고 있습니다. 잠시 뒤 다시 보내세요';
    this.send({ type: 'chat', text });
    return null;
  }

  /** 의견을 보낸다. AI 대전 중이라 연결이 없으면 잠깐 연결한다. */
  sendNote(raw: string): void {
    const text = cleanFeedback(raw);
    if (!text) return;
    this.set({ note: 'sending' });
    this.pending = { text, hangUp: this.view.status === 'off' };
    this.waiting = window.setTimeout(() => this.noted({ error: '서버에 연결하지 못했습니다. 잠시 뒤 다시 보내 주세요.' }), 10_000);
    if (this.view.status === 'off') this.open(); else if (this.view.status === 'open' && !this.view.signingIn) this.flush();
  }
  private waiting = 0;
  clearNote(): void { this.set({ note: null }); }

  private flush(): void {
    const { pending } = this;
    if (!pending || pending.sentOn === this.ws) return;
    pending.sentOn = this.ws;
    this.send({ type: 'feedback', text: pending.text, touch: TOUCH });
  }

  private noted(note: NetView['note']): void {
    const { pending } = this;
    if (!pending) return;
    clearTimeout(this.waiting);
    this.pending = null;
    this.set({ note });
    if (pending.hangUp && !this.view.room && !this.staying) { this.dispose(); this.tries = 0; this.set({ status: 'off' }); }
  }
  /** 온라인 메뉴를 보고 있어 연결을 이어 간다 */
  private staying = false;
  /** 온라인을 쓰기 시작한다. */
  enter(): void { this.staying = true; this.open(); }

  leave(): void {
    this.send({ type: 'leave' });
    this.set({ room: null, chat: [], closed: false, error: '' });
    this.handlers?.state(null);
  }

  private receive(m: ServerMsg): void {
    switch (m.type) {
      case 'welcome':
        if (m.token) this.keep(m.token);
        this.set({
          signingIn: false, error: '', nick: m.nick,
          notice: m.made ? `${m.nick} 닉네임을 새로 만들었습니다.` : this.view.nick && this.view.nick !== m.nick ? '닉네임을 바꿨습니다.' : this.view.notice,
        });
        return this.flush();
      case 'denied':
        if (m.reason === 'feedback') return this.noted({ error: m.message });
        if (m.reason === 'token') { this.keep(null); this.set({ nick: null }); }
        this.set({ error: m.message, signingIn: false, picked: m.reason === 'room' ? null : this.view.picked });
        return this.flush();
      case 'password': return this.set({ notice: '비밀번호를 바꿨습니다. 다른 기기에서는 새 비밀번호로 다시 들어와야 합니다.' });
      case 'thanks': return this.noted('sent');
      case 'rooms': {
        const { picked } = this.view, same = picked && m.rooms.find(r => r.room === picked.room);
        return this.set({ rooms: m.rooms, picked: same ?? null, ...(picked && !same ? { error: '그 방은 이미 시작했거나 없어졌습니다.' } : {}) });
      }
      case 'state':
        this.set({ room: m.state, picked: null, notice: '', error: this.view.room ? this.view.error : '', closed: false, chat: this.view.room?.room === m.state.room ? this.view.chat : [] });
        return this.handlers?.state(m.state);
      case 'shot':
        if (this.view.room) this.set({ room: { ...this.view.room, match: m.result.match, phase: 'rolling' } });
        return this.handlers?.shot(m.result);
      case 'presence': {
        const { room } = this.view;
        if (room) this.set({ room: { ...room, seats: room.seats.map((s, i) => ({ ...s, connected: m.connected[i] ?? s.connected })) } });
        return this.handlers?.presence(m.connected, m.clock, m.paused);
      }
      case 'maintenance': return this.set({ maintenance: m.on });
      case 'profile': return this.set({ profile: m.profile });
      case 'versus': return this.set({ versus: m.versus });
      case 'ranking': return this.set({ ranking: m.ranking });
      case 'beat': this.send({ type: 'beat' }); return;
      case 'condition': return this.handlers?.condition(m.conditions);
      case 'luck': return this.handlers?.luck(m.luck);
      case 'taunt': return this.handlers?.taunt(m.by, m.dance);
      case 'chat':
        this.set({ chat: [...this.view.chat, { ...m.line, id: this.count++, at: performance.now() }].slice(-CHAT.keep) });
        return this.handlers?.chat(m.line);
      case 'chats': return this.set({ chat: m.lines.map(l => ({ ...l, id: this.count++, at: null })) });
      case 'pose': return this.handlers?.pose(m.by, m.pose);
      case 'closed':
        // 결과를 보고 있었다면 남겨 두고, 기다리던 방이면 닫는다
        if (this.view.room?.phase === 'over') return this.set({ closed: true });
        if (this.view.room?.match) this.set({ error: '하던 경기가 사라졌습니다. 서버가 다시 켜졌거나, 오래 끊겨 있어 경기에서 빠졌습니다.' });
        else if (!this.view.room) return;
        this.set({ room: null });
        return this.handlers?.state(null);
    }
  }
}
