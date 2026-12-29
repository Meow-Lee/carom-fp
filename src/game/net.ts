import { CHAT, cleanChat, maySpeak } from '../../shared/chat.ts';
import type { ChatLine } from '../../shared/chat.ts';
import { CLOSE_REPLACED, VERSION } from '../../shared/protocol.ts';
import type { Condition } from '../../shared/condition.ts';
import type { Profile, Ranking, Versus } from '../../shared/records.ts';
import type { AvatarPose, ClientMsg, RoomOptions, RoomState, ServerMsg, ShotResult } from '../../shared/protocol.ts';

const CODE_KEY = 'carom.code';
/** 화면과 서버를 다른 곳에 올릴 때만 빌드하면서 정한다. 예: https://carom-fp.이름.workers.dev */
const SERVER = new URL('/ws', import.meta.env.VITE_SERVER || location.origin).href.replace(/^http/, 'ws');

export interface Invite { room: string; host: string; options: RoomOptions; target: number; count: number }

/** at: 받은 때(performance.now 기준). 접속하기 전의 말이면 null */
export interface Said extends ChatLine { id: number; at: number | null }

export interface NetView {
  /** off: 온라인을 쓰지 않음. replaced: 다른 창에서 접속해 여기서는 멈춤 */
  status: 'off' | 'connecting' | 'open' | 'retry' | 'replaced';
  nick: string | null;
  /** 저장된 코드로 자동 접속하는 중 */
  signingIn: boolean;
  /** 방금 발급받아 사용자에게 보여 줘야 하는 복구 코드 */
  newCode: string | null;
  error: string;
  invite: Invite | null;
  /** 서버가 알려 준 바깥 주소 */
  origin: string | null;
  room: RoomState | null;
  /** 이 방의 최근 채팅 */
  chat: Said[];
  /** 끝난 방에서 상대가 나감 */
  closed: boolean;
  /** 마지막으로 받은 전적과 순위표 */
  profile: Profile | null;
  versus: Versus | null;
  ranking: Ranking | null;
}

export interface NetHandlers {
  /** 방의 전체 상태. 방이 없어지면 null */
  state(s: RoomState | null): void;
  shot(r: ShotResult): void;
  presence(connected: boolean[], clock: number | null, paused: boolean): void;
  condition(c: Condition[]): void;
  luck(luck: number): void;
  taunt(by: number): void;
  pose(by: number, p: AvatarPose): void;
  chat(line: ChatLine): void;
}

/** 서버와의 연결. 끊기면 저장된 복구 코드로 스스로 다시 들어간다. */
export class Net {
  handlers: NetHandlers | null = null;
  private ws: WebSocket | null = null;
  private view: NetView = { status: 'off', nick: null, signingIn: false, newCode: null, error: '', invite: null, origin: null, room: null, chat: [], closed: false, profile: null, versus: null, ranking: null };
  private listeners = new Set<() => void>();
  private spoken: number[] = [];
  private count = 0;
  private tries = 0;
  private timer = 0;
  /** 초대 링크로 들어왔을 때의 방 번호 */
  private wanted = new URLSearchParams(location.search).get('room');

  subscribe = (f: () => void) => { this.listeners.add(f); return () => { this.listeners.delete(f); }; };
  getView = () => this.view;
  get invited(): boolean { return this.wanted !== null; }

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
      const code = this.savedCode();
      this.set({ status: 'open', error: '', signingIn: code !== null });
      if (code) this.send({ type: 'hello', code, v: VERSION });
      if (this.wanted) this.send({ type: 'peek', room: this.wanted });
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

  register(nick: string): void { this.set({ error: '' }); this.send({ type: 'register', nick, v: VERSION }); }
  signIn(code: string): void { this.set({ error: '', signingIn: true }); this.typed = code; this.send({ type: 'hello', code, v: VERSION }); }
  private typed: string | null = null;

  /** 채팅을 보낸다. 보내지 못했으면 그 까닭을 돌려준다. */
  say(raw: string): string | null {
    const text = cleanChat(raw);
    if (!text) return null;
    if (this.view.status !== 'open') return '연결이 끊겨 보내지 못했습니다';
    if (!maySpeak(this.spoken, performance.now())) return '너무 빨리 보내고 있습니다. 잠시 뒤 다시 보내세요';
    this.send({ type: 'chat', text });
    return null;
  }

  leave(): void {
    this.send({ type: 'leave' });
    this.forgetInvite();
    this.set({ room: null, chat: [], closed: false, error: '' });
    this.handlers?.state(null);
  }

  forgetInvite(): void {
    this.wanted = null;
    if (location.search) history.replaceState(null, '', location.pathname);
    this.set({ invite: null, error: '' });
  }

  codeSeen(): void { this.set({ newCode: null }); }

  private savedCode(): string | null { try { return localStorage.getItem(CODE_KEY); } catch { return null; } }
  private saveCode(code: string): void { try { localStorage.setItem(CODE_KEY, code); } catch { /* 저장이 막혀 있으면 화면에 보여 준 코드를 직접 적어 둬야 한다 */ } }

  private receive(m: ServerMsg): void {
    switch (m.type) {
      case 'welcome':
        if (m.code) this.saveCode(m.code); else if (this.typed) this.saveCode(this.typed);
        this.typed = null;
        return this.set({ nick: m.nick, origin: m.origin, signingIn: false, error: '', newCode: m.code ?? this.view.newCode });
      case 'denied':
        this.typed = null;
        return this.set({ error: m.message, signingIn: false });
      case 'info': return this.set({ invite: m });
      case 'gone':
        // 이미 내가 들어가 있는 방이면 없는 방으로 보이는 것이 정상이다
        if (this.view.room?.room !== m.room.toUpperCase()) { this.forgetInvite(); this.set({ error: '이미 시작했거나 없어진 방입니다.' }); }
        return;
      case 'state':
        if (this.wanted) this.forgetInvite();
        this.set({ room: m.state, closed: false, chat: this.view.room?.room === m.state.room ? this.view.chat : [] });
        return this.handlers?.state(m.state);
      case 'shot':
        if (this.view.room) this.set({ room: { ...this.view.room, match: m.result.match, phase: 'rolling' } });
        return this.handlers?.shot(m.result);
      case 'presence': {
        const { room } = this.view;
        if (room) this.set({ room: { ...room, seats: room.seats.map((s, i) => ({ ...s, connected: m.connected[i] ?? s.connected })) } });
        return this.handlers?.presence(m.connected, m.clock, m.paused);
      }
      case 'profile': return this.set({ profile: m.profile });
      case 'versus': return this.set({ versus: m.versus });
      case 'ranking': return this.set({ ranking: m.ranking });
      case 'beat': this.send({ type: 'beat' }); return;
      case 'condition': return this.handlers?.condition(m.conditions);
      case 'luck': return this.handlers?.luck(m.luck);
      case 'taunt': return this.handlers?.taunt(m.by);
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
