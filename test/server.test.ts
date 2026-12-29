import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import WebSocket from 'ws';
import { HEADERS, startApp } from '../server/app.ts';
import { NodeDb } from '../server/db-node.ts';
import { BEAT, DRAIN_LIMIT, Hub, MAX_MISSED } from '../server/hub.ts';
import { cleanNick, hashCode, isReserved, Players } from '../server/players.ts';
import { Feedback } from '../server/feedback.ts';
import { Records } from '../server/records.ts';
import { AWAY_LIMIT } from '../server/room.ts';
import { CHAT, cleanChat } from '../shared/chat.ts';
import { minCueLift } from '../shared/cue-lift.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { CLOSE_REPLACED, parseClient, TAUNT, VERSION } from '../shared/protocol.ts';
import type { ClientMsg, RoomState, ServerMsg, ShotResult } from '../shared/protocol.ts';
import { SETUPS } from '../shared/setups.ts';

const OPTIONS = { kind: 'three', seconds: 40, ranked: false, size: 2, team: false, rules: { finish: true, missPenalty: false } } as const;
const POSE = { x: 0, y: -1.5, z: 1.6, yaw: 0, pitch: 0, fx: 0, fy: -1.5, cue: null, act: null, left: true };

/** 가짜 연결. 받은 메시지를 모아 둔다. */
function client(hub: Hub, ip = '1') {
  const got: ServerMsg[] = [];
  const closed: number[] = [];
  let conn: ReturnType<Hub['connect']>;
  const c = {
    got, closed, code: '',
    /** false면 인터넷이 끊긴 것처럼 서버의 확인에 답하지 않는다 */
    awake: true,
    send: (m: ClientMsg | object) => conn.message(JSON.stringify(m)),
    drop: () => conn.close(),
    open: () => { conn = hub.connect({ send: t => { const m = JSON.parse(t) as ServerMsg; if (m.type === 'beat') { if (c.awake) conn.message('{"type":"beat"}'); return; } if (m.type === 'welcome' && m.code) c.code = m.code; got.push(m); }, close: n => { closed.push(n); conn.close(); } }, ip); return c; },
    state: () => (got.findLast(m => m.type === 'state') as { state: RoomState }).state,
    last: <T extends ServerMsg['type']>(type: T) => got.findLast(m => m.type === type) as Extract<ServerMsg, { type: T }>,
    result: () => (got.findLast(m => m.type === 'shot') as { result: ShotResult } | undefined)?.result,
  };
  return c.open();
}

/** 정해진 방향으로 치는, 서버가 받아 주는 샷 */
function aim(state: { balls: { x: number; y: number }[] }, cue: 0 | 1, angle: number, speed = 1): Shot {
  const dir = { x: Math.cos(angle), y: Math.sin(angle) };
  return { dirX: dir.x, dirY: dir.y, side: 0, top: 0, speed, lift: Math.sin(minCueLift(SETUPS.three.table, state.balls, cue, dir, 0, 0)) };
}

describe('플레이어', () => {
  const players = () => new Players(new NodeDb(':memory:'));
  it('코드로 다시 찾고, 소문자나 줄표 없이 넣어도 된다', () => {
    const p = players(), made = p.register('민수')!;
    expect(made.code).toMatch(/^(\w{4}-){4}\w{4}$/);
    expect(p.find(made.code.toLowerCase().replaceAll('-', ''))).toEqual(made.player);
    expect(p.find('0000-0000-0000-0000-0000')).toBeNull();
  });
  it('DB에는 코드를 그대로 저장하지 않는다', () => {
    const db = new NodeDb(':memory:'), { code } = new Players(db).register('민수')!;
    expect(JSON.stringify(db.all('SELECT * FROM players'))).not.toContain(code.slice(0, 9));
  });
  it('대소문자만 다른 닉네임은 겹친다', () => { const p = players(); p.register('Kim'); expect(p.register('kIM')).toBeNull(); });
  it('재발급하면 예전 코드는 쓸 수 없다', () => {
    const p = players(), a = p.register('민수')!, code = p.reissue(a.player.id);
    expect(p.find(a.code)).toBeNull();
    expect(p.find(code)).toEqual(a.player);
  });
  it('닉네임을 바꿔도 코드는 그대로고, 남의 닉네임으로는 바꿀 수 없다', () => {
    const p = players(), a = p.register('Kim')!, b = p.register('민수')!;
    expect(p.rename(b.player.id, 'KIM')).toBeNull();
    expect(p.rename(a.player.id, 'KIM')).toEqual({ id: a.player.id, nick: 'KIM' });
    expect(p.rename(b.player.id, '철수')!.nick).toBe('철수');
    expect(p.find(b.code)!.nick).toBe('철수');
    expect(p.register('민수')).not.toBeNull();
  });
  it('주인의 닉네임은 정해진 코드로만 들어온다', () => {
    const p = players(), early = p.register('admin')!, id = p.reserveOwner(hashCode('AAAA-1111'));
    expect(p.find(early.code)).toBeNull();
    expect(p.find('aaaa1111')!.id).toBe(id);
    expect(p.reserveOwner(hashCode('BBBB-2222'))).toBe(id);
    expect(p.find('AAAA-1111')).toBeNull();
    expect(['Admin', 'ＡＤＭＩＮ', 'ad-min', '운영자', '관리자_'].every(isReserved)).toBe(true);
    expect(['민수', 'Adminton'].some(isReserved)).toBe(false);
  });
  it('쓸 수 없는 닉네임을 거른다', () => {
    expect([cleanNick(' 민수 '), cleanNick('a'), cleanNick('<b>x'), cleanNick('가'.repeat(13)), cleanNick('a b')]).toEqual(['민수', null, null, null, null]);
  });
});

describe('메시지 검사', () => {
  const shot = { dirX: 1, dirY: 0, side: 0, top: 0, speed: 1, lift: 0.1 };
  it('범위를 벗어난 샷을 버린다', () => {
    expect(parseClient(JSON.stringify({ type: 'shot', shot: { ...shot, extra: 1 } }))).toEqual({ type: 'shot', shot });
    for (const bad of [{ speed: 99 }, { speed: null }, { side: 2 }, { dirX: 0 }, { lift: -1 }, { top: '0' }]) {
      expect(parseClient(JSON.stringify({ type: 'shot', shot: { ...shot, ...bad } })), JSON.stringify(bad)).toBeNull();
    }
  });
  it('깨진 메시지를 버린다', () => { for (const bad of ['', '{', 'null', '[]', '{"type":"x"}', '{"type":"create"}']) expect(parseClient(bad)).toBeNull(); });
});

describe('채팅 다듬기', () => {
  it('줄바꿈과 보이지 않는 글자를 빼고 100자까지만 남긴다', () => {
    expect(cleanChat('  안녕\n\n하세요\u0000\u202e ')).toBe('안녕 하세요');
    for (const empty of ['', '   ', '\u200b\u200d', '\ud800']) expect(cleanChat(empty)).toBeNull();
    expect(cleanChat('👨‍👩‍👧 ㅋㅋ <b>')).toBe('👨‍👩‍👧 ㅋㅋ <b>');
    expect([...cleanChat('🎱'.repeat(150))!]).toHaveLength(CHAT.length);
    expect(parseClient(JSON.stringify({ type: 'chat', text: 'ㅋ'.repeat(401) }))).toBeNull();
  });
});

describe('온라인 경기', () => {
  let hub: Hub;
  beforeEach(() => { vi.useFakeTimers(); const db = new NodeDb(':memory:'); hub = new Hub(new Players(db), new Records(db), new Feedback(db)); });
  afterEach(() => { hub.close(); vi.useRealTimers(); });

  function game(options: object = OPTIONS, target = 5) {
    const a = client(hub), b = client(hub);
    a.send({ type: 'register', nick: '민수', v: VERSION });
    b.send({ type: 'register', nick: '영희', v: VERSION });
    a.send({ type: 'create', options, target, height: 170 });
    const { room } = a.state();
    b.send({ type: 'peek', room });
    expect(b.last('info')).toMatchObject({ host: '민수', target });
    b.send({ type: 'join', room, target: 3, height: 160 });
    return { a, b, room };
  }
  /** 방에 들어온 연결을 끊었다가 코드로 다시 잇는다 */
  const back = (c: ReturnType<typeof client>) => { const n = client(hub); n.send({ type: 'hello', code: c.code, v: VERSION }); return n; };

  it('상대가 들어오면 시작하고 목표는 각자 정한 값이다', () => {
    const { a, b } = game();
    expect(a.state()).toMatchObject({ phase: 'aim', you: 0, clock: 60_000, match: { turn: 0, players: [{ name: '민수', target: 5 }, { name: '영희', target: 3 }] } });
    expect(b.state().you).toBe(1);
  });
  it('서버가 계산한 결과를 양쪽에 똑같이 보낸다', () => {
    const { a, b } = game(), before = a.state(), shot = aim(before, 0, 1.2, 2);
    a.send({ type: 'shot', shot });
    expect(a.result()).toEqual(b.result());
    expect(a.result()!.balls).toEqual(simulate(SETUPS.three.table, before.balls, 0, shot).final);
    expect(a.result()!.match.turn).toBe(1);
  });
  it('차례가 아니거나 공이 구르는 중이거나 큐가 쿠션을 뚫는 샷은 거절한다', () => {
    const { a, b } = game(), s = a.state();
    b.send({ type: 'shot', shot: aim(s, 1, 0) });
    expect(b.state().note).toBe('rejected');
    a.send({ type: 'shot', shot: { ...aim(s, 0, 1), lift: 0 } });
    expect(a.state().note).toBe('rejected');
    expect(a.result()).toBeUndefined();
    a.send({ type: 'shot', shot: aim(s, 0, 1.2) });
    b.send({ type: 'shot', shot: aim(a.result()!, 1, 0) });
    expect(b.result()!.by).toBe(0);
    vi.advanceTimersByTime(a.result()!.rest + 10);
    b.send({ type: 'shot', shot: aim(a.result()!, 1, 0) });
    expect(b.result()!.by).toBe(1);
  });
  it('공이 멈추자마자 친 샷도 받고, 그 샷의 제한 시간만 남는다', () => {
    const { a, b } = game();
    a.send({ type: 'shot', shot: aim(a.state(), 0, 1.2) });
    const { rest } = a.result()!;
    vi.advanceTimersByTime(rest - 1400); // 공은 멈췄고 서버는 아직 다음 차례를 시작하지 않았다
    b.send({ type: 'shot', shot: aim(a.result()!, 1, 0) });
    expect(a.result()!.by).toBe(1);
    const second = a.result()!, count = a.got.length;
    vi.advanceTimersByTime(second.rest - 100); // 앞 샷의 타이머가 남아 있으면 이 사이에 소식이 온다
    expect(a.got.length).toBe(count);
    vi.advanceTimersByTime(200);
    expect(a.last('presence').clock).toBe(second.clock);
  });
  it('제한 시간이 지나면 차례가 넘어간다', () => {
    const { a } = game();
    vi.advanceTimersByTime(59_900);
    expect(a.state().match!.turn).toBe(0);
    vi.advanceTimersByTime(200);
    expect(a.state()).toMatchObject({ note: 'timeout', clock: 40_000, match: { turn: 1, players: [{ innings: 1 }, {}] } });
  });
  it('끊기면 시간이 멈추고, 돌아오면 이어서 한다', () => {
    const { a, b } = game();
    vi.advanceTimersByTime(20_000);
    b.drop();
    expect(a.last('presence')).toMatchObject({ connected: [true, false], paused: true, clock: 40_000 });
    vi.advanceTimersByTime(60_000);
    const again = back(b);
    expect(again.state()).toMatchObject({ you: 1, phase: 'aim', clock: 40_000, match: { turn: 0 } });
    expect(a.last('presence')).toMatchObject({ connected: [true, true], paused: false });
  });
  it('끊긴 시간이 합쳐서 한도를 넘으면 진다', () => {
    const { a, b } = game();
    b.drop();
    vi.advanceTimersByTime(AWAY_LIMIT - 1000);
    const again = back(b);
    vi.advanceTimersByTime(100);
    again.drop();
    vi.advanceTimersByTime(1100);
    expect(a.state()).toMatchObject({ phase: 'over', ending: 'left', match: { winner: 0 } });
  });
  it('방장이 끊긴 사이에 상대가 들어와도 한도가 지나면 끝난다', () => {
    const a = client(hub), b = client(hub);
    a.send({ type: 'register', nick: '민수', v: VERSION }); b.send({ type: 'register', nick: '영희', v: VERSION });
    a.send({ type: 'create', options: OPTIONS, target: 5, height: 170 });
    a.drop();
    b.send({ type: 'join', room: a.state().room, target: 5, height: 170 });
    expect(b.state().paused).toBe(true);
    vi.advanceTimersByTime(AWAY_LIMIT + 10);
    expect(b.state()).toMatchObject({ phase: 'over', match: { winner: 1 } });
  });
  it('확인에 답하지 않는 연결은 끊긴 것으로 본다', () => {
    const { a, b } = game();
    vi.advanceTimersByTime(BEAT * 5);
    expect(a.closed).toEqual([]);
    a.awake = false;
    vi.advanceTimersByTime(BEAT * (MAX_MISSED + 1));
    expect(a.closed).toEqual([1001]);
    expect(b.last('presence').connected).toEqual([false, true]);
    expect(b.closed).toEqual([]);
  });
  it('주소 하나에서 너무 많이 접속하지 못하고, 나가면 다시 들어올 수 있다', () => {
    const many = Array.from({ length: 30 }, () => client(hub, 'x'));
    expect(hub.full('x')).toBe(true);
    expect(hub.full('y')).toBe(false);
    many[0].drop(); many[0].drop();
    expect(hub.full('x')).toBe(false);
  });
  it('기권하면 상대가 이기고, 둘 다 원하면 선공을 바꿔 다시 한다', () => {
    const { a, b } = game();
    a.send({ type: 'resign' });
    expect(b.state()).toMatchObject({ phase: 'over', ending: 'resign', match: { winner: 1 } });
    a.send({ type: 'rematch' });
    expect(b.state().rematch).toEqual([true, false]);
    b.send({ type: 'rematch' });
    expect(b.state()).toMatchObject({ phase: 'aim', you: 0, match: { players: [{ name: '영희', target: 3, score: 0 }, {}] } });
  });
  it('같은 코드로 다른 창에서 들어오면 옛 창을 닫고 경기는 이어진다', () => {
    const { a, b } = game(), again = back(a);
    expect(a.closed).toEqual([CLOSE_REPLACED]);
    expect(again.state().you).toBe(0);
    expect(b.last('presence')?.connected ?? [true, true]).toEqual([true, true]);
  });
  it('맥주와 초크를 서버가 세고 다시 들어와도 남아 있다. 재대결은 처음부터 센다', () => {
    const { a, b } = game();
    a.send({ type: 'shot', shot: aim(a.state(), 0, 1.2, 7) });
    expect(b.result()!.conditions).toEqual([{ drunk: 0, wait: 0, worn: 1 }, { drunk: 0, wait: 0, worn: 0 }]);
    a.send({ type: 'drink' });
    expect(b.last('condition').conditions[0]).toEqual({ drunk: 100, wait: 2, worn: 1 });
    const count = b.got.length;
    a.send({ type: 'drink' }); // 아직 두 번을 치지 않았다
    expect(b.got.length).toBe(count);
    a.send({ type: 'chalk' });
    expect(b.last('condition').conditions[0]).toEqual({ drunk: 100, wait: 2, worn: 0 });
    vi.advanceTimersByTime(30_000);
    a.drop();
    const again = back(a);
    expect(again.state().conditions[0]).toEqual({ drunk: 70, wait: 2, worn: 0 });
    again.send({ type: 'resign' });
    again.send({ type: 'rematch' }); b.send({ type: 'rematch' });
    expect(b.state().conditions).toEqual([{ drunk: 0, wait: 0, worn: 0 }, { drunk: 0, wait: 0, worn: 0 }]);
  });
  it('초크칠을 거르면 미리 알려 준 난수대로 삑사리가 나고, 브라우저가 스스로 정할 수 없다', () => {
    const { a, b } = game({ ...OPTIONS, seconds: 0 }, 100);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.1);
    try {
      let balls = a.state().balls, turn: 0 | 1 = 0;
      const slipped: boolean[][] = [[], []];
      for (let i = 0; i < 16; i++) {
        const me: ReturnType<typeof client> = turn === 0 ? a : b, dir = { x: Math.cos(i), y: Math.sin(i) };
        const shot = { dirX: dir.x, dirY: dir.y, side: 0.45, top: 0, speed: 0.5, lift: Math.sin(minCueLift(SETUPS.three.table, balls, turn, dir, 0.45, 0)) };
        me.send({ type: 'shot', shot: { ...shot, slip: i % 2 === 0 } });
        const r: ShotResult = me.result()!, sim = simulate(SETUPS.three.table, balls, turn, { ...shot, slip: r.shot.slip }, false, r.gust);
        expect(r.balls).toEqual(sim.final);
        expect(r.judgement.miscue).toBe(r.shot.slip);
        slipped[turn].push(r.shot.slip!);
        if (i > 1) expect(me.last('luck').luck).toBe(0.1);
        balls = r.balls; turn = r.match.ball;
        vi.advanceTimersByTime(r.rest + 10);
      }
      // 확률이 10%를 넘는 네 번째 샷부터 난다
      for (const s of slipped) expect(s.slice(0, 6)).toEqual([false, false, false, true, true, true]);
    } finally { random.mockRestore(); }
  });
  it('난입하면 바람까지 넣어 계산한 결과를 보내고, 세 번은 다시 나오지 않는다', () => {
    const { a, b } = game({ ...OPTIONS, seconds: 0 }, 100);
    const random = vi.spyOn(Math, 'random').mockReturnValue(0.01);
    try {
      const gusts: boolean[] = [];
      let balls = a.state().balls, turn: 0 | 1 = 0;
      for (let i = 0; i < 8; i++) {
        const me: ReturnType<typeof client> = turn === 0 ? a : b, shot = aim({ balls }, turn, 1.2 + i, 4);
        me.send({ type: 'shot', shot });
        const r: ShotResult = me.result()!;
        expect(r.balls).toEqual(simulate(SETUPS.three.table, balls, turn, r.shot, true, r.gust).final);
        gusts.push(r.gust !== null);
        balls = r.balls; turn = r.match.ball;
        vi.advanceTimersByTime(r.rest + 10);
      }
      expect(gusts).toEqual([false, false, false, true, false, false, false, true]);
    } finally { random.mockRestore(); }
  });
  it('상대가 아무 공도 못 맞히면 한 번만 도발할 수 있고, 그만큼 제한 시간이 늘어난다', () => {
    const { a, b } = game(), miss = { ...aim(a.state(), 0, Math.PI, 0.3) };
    b.send({ type: 'taunt' }); // 아직 실수하지 않았다
    a.send({ type: 'shot', shot: miss });
    expect(b.result()!.judgement.foul).toBe('nothing');
    b.send({ type: 'taunt' }); // 공이 구르는 중
    a.send({ type: 'taunt' });
    expect(a.last('taunt')).toBeUndefined();
    vi.advanceTimersByTime(b.result()!.rest + 1000);
    a.send({ type: 'taunt' }); // 실수한 사람
    expect(a.last('taunt')).toBeUndefined();
    b.send({ type: 'taunt' });
    expect(a.last('taunt').by).toBe(1);
    expect(a.last('presence').clock).toBe(39_000 + TAUNT.time * 1000);
    const count = a.got.length;
    b.send({ type: 'taunt' });
    expect(a.got.length).toBe(count);
  });
  it('공이 멈추자마자 도발해도 다음 제한 시간에 더하고, 늦으면 할 수 없다', () => {
    const { a, b } = game();
    a.send({ type: 'shot', shot: aim(a.state(), 0, Math.PI, 0.3) });
    vi.advanceTimersByTime(b.result()!.rest - 1000);
    b.send({ type: 'taunt' });
    expect(a.last('taunt').by).toBe(1);
    vi.advanceTimersByTime(1100);
    expect(a.last('presence').clock).toBe(40_000 + TAUNT.time * 1000);
    b.send({ type: 'shot', shot: aim(b.result()!, 1, Math.PI, 0.3) });
    expect(b.result()!.by).toBe(1);
    const late = b.result()!.judgement.foul === 'nothing';
    vi.advanceTimersByTime(b.result()!.rest + TAUNT.window * 1000 + 100);
    a.send({ type: 'taunt' });
    expect(late).toBe(true);
    expect(b.last('taunt').by).toBe(1);
  });
  it('찬 방과 없는 방에는 들어갈 수 없다', () => {
    const { room } = game(), c = client(hub);
    c.send({ type: 'register', nick: '철수', v: VERSION });
    c.send({ type: 'join', room, target: 5, height: 170 });
    expect(c.last('denied').reason).toBe('room');
    c.send({ type: 'peek', room: 'NOPE' });
    expect(c.last('gone').room).toBe('NOPE');
  });
  it('로그인하지 않으면 방을 만들 수 없고, 코드를 계속 틀리면 막는다', () => {
    const c = client(hub, '9');
    c.send({ type: 'create', options: OPTIONS, target: 5, height: 170 });
    expect(c.got).toEqual([]);
    for (let i = 0; i < 11; i++) c.send({ type: 'hello', code: `WRONG${i}`, v: VERSION });
    expect(c.last('denied').reason).toBe('busy');
  });
  it('자세는 상대에게만 전하고, 너무 많이 보내면 끊는다', () => {
    const { a, b } = game();
    a.send({ type: 'pose', pose: POSE });
    expect(b.last('pose').pose).toEqual(POSE);
    expect(a.last('pose')).toBeUndefined();
    for (let i = 0; i < 100; i++) a.send({ type: 'pose', pose: POSE });
    expect(a.closed[0]).toBe(1008);
  });
  it('채팅은 같은 방에만 전하고, 5초에 다섯 번까지 받고, 최근 30개를 다시 들어온 사람에게 보여 준다', () => {
    const c = client(hub);
    c.send({ type: 'register', nick: '철수', v: VERSION });
    c.send({ type: 'chat', text: '방 밖' }); // 방에 없으면 버린다
    const { a, b } = game();
    a.send({ type: 'chat', text: ' 잘 부탁해요 ' });
    for (const p of [a, b]) expect(p.last('chat').line).toEqual({ nick: '민수', text: '잘 부탁해요' });
    expect(c.last('chat')).toBeUndefined();
    for (let i = 0; i < 9; i++) a.send({ type: 'chat', text: `${i}` });
    expect(b.got.filter(m => m.type === 'chat')).toHaveLength(CHAT.burst);
    b.send({ type: 'chat', text: '네' }); // 횟수는 사람마다 센다
    expect(a.last('chat').line.nick).toBe('영희');
    for (let i = 0; i < 40; i++) { vi.advanceTimersByTime(1001); b.send({ type: 'chat', text: `말 ${i}` }); }
    a.drop();
    const { lines } = back(a).last('chats');
    expect(lines).toHaveLength(CHAT.keep);
    expect(lines.at(-1)).toEqual({ nick: '영희', text: '말 39' });
  });
  it('기다리면서 한 말을 나중에 들어온 사람도 본다', () => {
    const a = client(hub), b = client(hub);
    a.send({ type: 'register', nick: '민수', v: VERSION }); b.send({ type: 'register', nick: '영희', v: VERSION });
    a.send({ type: 'create', options: OPTIONS, target: 5, height: 170 });
    expect(a.last('chats')).toBeUndefined();
    a.send({ type: 'chat', text: '기다리는 중' });
    b.send({ type: 'join', room: a.state().room, target: 5, height: 170 });
    expect(b.last('chats').lines).toEqual([{ nick: '민수', text: '기다리는 중' }]);
  });
  it('닉네임은 방 밖에서 한 시간에 다섯 번까지 바꾼다', () => {
    const a = client(hub, '8'), b = client(hub, '9');
    a.send({ type: 'register', nick: '민수', v: VERSION }); b.send({ type: 'register', nick: '영희', v: VERSION });
    for (const nick of ['영희', 'admin', 'x']) { a.send({ type: 'rename', nick }); expect(a.last('denied').reason).toBe('nick'); }
    expect(a.last('welcome').nick).toBe('민수');
    a.send({ type: 'rename', nick: '철수' });
    expect(a.last('welcome')).toMatchObject({ nick: '철수', code: null });
    a.send({ type: 'create', options: OPTIONS, target: 5, height: 170 });
    expect(a.state().seats[0].nick).toBe('철수');
    a.send({ type: 'rename', nick: '지우' });
    expect(a.last('denied').message).toContain('방에서 나온 뒤');
    a.send({ type: 'leave' });
    for (let i = 0; i < 5; i++) a.send({ type: 'rename', nick: `철수${i}` });
    expect([a.last('denied').reason, a.last('welcome').nick]).toEqual(['busy', '철수3']);
  });
  it('의견은 누구나 보낼 수 있고 주인만 보고 지운다', () => {
    const db = new NodeDb(':memory:'), code = 'AAAA-1111', hub = new Hub(new Players(db), new Records(db), new Feedback(db), hashCode(code));
    const guest = client(hub, '5'), owner = client(hub, '6'), other = client(hub, '7');
    guest.send({ type: 'feedback', text: '  큐가\n\n\n\n짧아요\u0007 ', touch: true });
    expect(guest.last('thanks')).toBeTruthy();
    owner.send({ type: 'register', nick: 'Admin', v: VERSION });
    expect(owner.last('denied').message).toBe('쓸 수 없는 닉네임입니다.');
    owner.send({ type: 'hello', code, v: VERSION });
    expect(owner.last('welcome').nick).toBe('Admin');
    owner.send({ type: 'reissue' }); owner.send({ type: 'rename', nick: '아무개' });
    expect(owner.last('welcome')).toMatchObject({ nick: 'Admin', code: null });
    other.send({ type: 'register', nick: '민수', v: VERSION });
    expect([owner.last('welcome').owner, other.last('welcome').owner]).toEqual([true, false]);
    other.send({ type: 'feedback', text: '재미있어요', touch: false });
    for (const c of [guest, other]) { c.send({ type: 'inbox' }); c.send({ type: 'discard', id: 1 }); expect(c.last('inbox')).toBeUndefined(); }
    owner.send({ type: 'inbox' });
    expect(owner.last('inbox').notes).toMatchObject([{ text: '재미있어요', nick: '민수', touch: false }, { text: '큐가\n\n짧아요', nick: null, touch: true }]);
    owner.send({ type: 'discard', id: 1 });
    expect(owner.last('inbox').notes).toHaveLength(1);
    for (let i = 0; i < 6; i++) guest.send({ type: 'feedback', text: `${i}`, touch: true });
    expect(guest.last('denied').reason).toBe('feedback');
    owner.send({ type: 'inbox' });
    expect(owner.last('inbox').notes).toHaveLength(5);
  });

  it('점검을 알리면 하던 경기는 이어 가고 새 경기는 막으며, 서버가 바뀌지 않으면 다시 연다', () => {
    const [a, b, c] = ['민수', '영희', '철수'].map((nick, i) => { const p = client(hub, String(i)); p.send({ type: 'register', nick, v: VERSION }); return p; });
    a.send({ type: 'create', options: OPTIONS, target: 10, height: 170 });
    expect(hub.prepare()).toBe(0);
    b.send({ type: 'join', room: a.state().room, target: 10, height: 170 });
    expect(b.last('denied').reason).toBe('maintenance');
    vi.advanceTimersByTime(DRAIN_LIMIT);
    expect(b.last('maintenance').on).toBe(false);
    b.send({ type: 'join', room: a.state().room, target: 10, height: 170 });
    expect([hub.prepare(), hub.prepare()]).toEqual([1, 1]);
    expect(a.got.filter(m => m.type === 'maintenance').map(m => m.on)).toEqual([true, false, true]);
    a.send({ type: 'shot', shot: aim(a.state(), 0, 1) });
    expect(b.result()).toBeTruthy();
    c.send({ type: 'create', options: OPTIONS, target: 10, height: 170 });
    expect(c.last('denied').reason).toBe('maintenance');
    a.send({ type: 'resign' });
    expect(hub.prepare()).toBe(0);
    expect(client(hub, '9').last('maintenance').on).toBe(true);
  });

  describe('셋 이상', () => {
    type Client = ReturnType<typeof client>;
    const NICKS = ['민수', '영희', '철수', '지우'];
    function party(size: number, team = false, join = size) {
      const all = NICKS.slice(0, join).map(nick => { const c = client(hub); c.send({ type: 'register', nick, v: VERSION }); return c; });
      all[0].send({ type: 'create', options: { ...OPTIONS, size, team }, target: 3, height: 170 });
      for (const c of all.slice(1)) c.send({ type: 'join', room: all[0].state().room, target: 3, height: 170 });
      return all;
    }
    const names = (c: Client) => c.state().match!.players.map(p => p.name).join();
    const turn = (c: Client) => { const m = c.state().match!; return m.players[m.turn].name + m.ball; };
    /** 지금 차례인 사람이 아무 공도 맞히지 않게 살살 치고 멈출 때까지 기다린다 */
    const miss = (all: Client[]) => {
      const last = all[0].got.findLast(m => m.type === 'shot' || m.type === 'state')!;
      const { match, balls } = last.type === 'shot' ? last.result : (last as { state: RoomState }).state;
      const me = all.find(c => c.state().you === match!.turn)!;
      me.send({ type: 'shot', shot: aim({ balls }, match!.ball, Math.PI, 0.3) });
      const r = me.result()!;
      expect(r.by).toBe(match!.turn);
      vi.advanceTimersByTime(r.rest + 10);
      return r.match;
    };

    it('다 모이면 시작하고, 샷은 모두에게 같게 보내며, 자세에는 누구 것인지 적는다', () => {
      const all = party(3);
      expect(all.map(c => c.state().you)).toEqual([0, 1, 2]);
      expect(all[2].state()).toMatchObject({ phase: 'aim', host: 0, tally: null });
      miss(all);
      expect(all[1].result()).toEqual(all[2].result());
      expect(all[0].result()!.match).toMatchObject({ turn: 1, ball: 1 });
      const m = miss(all);
      expect(m).toMatchObject({ turn: 2, ball: 0 });
      all[2].send({ type: 'pose', pose: POSE });
      for (const c of all.slice(0, 2)) expect(c.last('pose')).toMatchObject({ by: 2, pose: POSE });
      expect(all[2].last('pose')).toBeUndefined();
    });
    it('방장은 두 명부터 먼저 시작할 수 있고, 방장이 나가면 다음 사람이 맡는다', () => {
      const [a, b, c] = party(4, false, 3);
      expect(a.state().phase).toBe('waiting');
      b.send({ type: 'start' });
      expect(a.state().phase).toBe('waiting');
      a.send({ type: 'leave' });
      expect(a.last('closed')).toBeDefined();
      expect(b.state()).toMatchObject({ you: 0, host: 0, seats: [{ nick: '영희' }, { nick: '철수' }] });
      b.send({ type: 'start' });
      expect(c.state()).toMatchObject({ phase: 'aim', you: 1 });
      // 둘이 되면 후구가 있는 1:1 경기다
      expect(c.state().tally).toEqual({ wins: 0, losses: 0, draws: 0 });
    });
    it('팀전은 방장이 짝을 바꾸고 시작하며, 세 번이면 처음 짝으로 돌아온다', () => {
      const all = party(4, true), [a] = all;
      expect(a.state().phase).toBe('waiting');
      const mates = () => a.state().seats.filter((_, i) => i % 2 === 0).map(s => s.nick).join();
      const seen = [mates()];
      for (let i = 0; i < 3; i++) { all[1].send({ type: 'teams' }); a.send({ type: 'teams' }); seen.push(mates()); }
      expect(seen).toEqual(['민수,철수', '민수,지우', '민수,영희', '민수,철수']);
      a.send({ type: 'start' });
      expect(all[3].state()).toMatchObject({ phase: 'aim', match: { sides: [{ target: 6 }, { target: 6 }] } });
      a.send({ type: 'resign' });
      expect(turn(a)).toBe('철수0');
      all[2].send({ type: 'resign' });
      expect(a.state()).toMatchObject({ phase: 'over', ending: 'resign', match: { winner: 1 } });
    });
    it('팀전이 끝나고 모두 다시 하면 팀은 그대로이고 상대 팀부터 친다', () => {
      const all = party(4, true);
      all[0].send({ type: 'start' });
      all[0].send({ type: 'resign' }); all[2].send({ type: 'resign' });
      for (const c of all) c.send({ type: 'rematch' });
      expect(all[0].state().phase).toBe('aim');
      expect(names(all[0])).toBe('영희,철수,지우,민수');
    });
    it('기권하면 그 사람만 빠지고, 남아서 구경하고 이야기할 수 있다', () => {
      const all = party(3), [a, b, c] = all;
      b.send({ type: 'resign' });
      expect(a.state()).toMatchObject({ phase: 'aim', match: { turn: 0, winner: null, players: [{}, { gone: true }, {}] } });
      miss(all);
      expect(b.result()!.match).toMatchObject({ turn: 2, ball: 1 });
      b.send({ type: 'chat', text: '힘내요' });
      expect(c.last('chat').line.nick).toBe('영희');
      c.send({ type: 'resign' });
      expect(b.state()).toMatchObject({ phase: 'over', match: { winner: 0 } });
      for (const p of all) p.send({ type: 'rematch' });
      expect(names(a)).toBe('영희,철수,민수');
    });
    it('구르는 중에 치던 다음 사람이 나가면 멈춘 뒤에 차례를 넘긴다', () => {
      const all = party(3), [a, b, c] = all;
      a.send({ type: 'shot', shot: aim(a.state(), 0, Math.PI, 0.3) });
      const states = c.got.filter(m => m.type === 'state').length;
      b.send({ type: 'leave' });
      expect(c.got.filter(m => m.type === 'state').length).toBe(states);
      expect(c.last('presence').connected).toEqual([true, false, true]);
      vi.advanceTimersByTime(a.result()!.rest + 10);
      expect(c.state()).toMatchObject({ note: 'quit', phase: 'aim', clock: 40_000, seats: [{}, { left: true }, {}] });
      expect(turn(c)).toBe('철수0');
      expect(b.last('closed')).toBeDefined();
      // 나간 사람은 새 방을 만들 수 있다
      b.send({ type: 'create', options: OPTIONS, target: 5, height: 170 });
      expect(b.state().phase).toBe('waiting');
    });
    it('끊긴 사람의 차례에만 시간이 멈추고, 한도가 지나면 그 사람만 빠진다', () => {
      const all = party(3), [a, b, c] = all;
      b.drop();
      expect(a.last('presence').paused).toBe(false);
      a.send({ type: 'shot', shot: aim(a.state(), 0, Math.PI, 0.3) });
      vi.advanceTimersByTime(a.result()!.rest + 10);
      expect(a.last('presence')).toMatchObject({ paused: true, clock: 40_000 });
      vi.advanceTimersByTime(AWAY_LIMIT);
      expect(c.state()).toMatchObject({ paused: false, match: { turn: 2, winner: null }, seats: [{}, { left: true }, {}] });
      const again = back(b);
      expect(again.last('closed')).toBeDefined();
      expect(again.last('state')).toBeUndefined();
    });
    it('세러머니는 치지 않은 사람 가운데 먼저 누른 한 명만 한다', () => {
      const all = party(3), [a, b, c] = all;
      miss(all);
      a.send({ type: 'taunt' });
      expect(b.last('taunt')).toBeUndefined();
      c.send({ type: 'taunt' }); b.send({ type: 'taunt' });
      for (const p of all) expect(p.got.filter(m => m.type === 'taunt')).toEqual([{ type: 'taunt', by: 2 }]);
    });
    it('셋이 한 경기는 따로 세고 1:1 전적은 그대로다', () => {
      const all = party(3), [a, b, c] = all;
      miss(all);
      b.send({ type: 'resign' }); c.send({ type: 'resign' });
      a.send({ type: 'profile', kind: 'three' }); b.send({ type: 'profile', kind: 'three' });
      expect(a.last('profile').profile).toMatchObject({ totals: { wins: 0, losses: 0 }, recent: [], rivals: [], party: { games: 1, wins: 1, recent: [{ rank: 1, team: false, players: [{ nick: '민수', rank: 1, target: 3 }, { nick: '영희', rank: 2 }, { nick: '철수', rank: 2 }] }] } });
      expect(b.last('profile').profile.party).toMatchObject({ games: 1, wins: 0 });
    });
    it('인원과 팀이 맞지 않는 방은 만들 수 없고, 옛 화면에는 새로고침하라고 알린다', () => {
      for (const bad of [{ size: 1 }, { size: 5 }, { size: 3, team: true }, { size: 2.5 }]) expect(parseClient(JSON.stringify({ type: 'create', options: { ...OPTIONS, ...bad }, target: 3, height: 170 })), JSON.stringify(bad)).toBeNull();
      const old = client(hub);
      old.send({ type: 'register', nick: '옛화면' });
      expect(old.last('denied').message).toContain('새로고침');
      expect(old.last('welcome')).toBeUndefined();
    });
  });
  it('시간 제한이 없으면 저절로 넘어가지 않는다', () => {
    const { a } = game({ ...OPTIONS, seconds: 0 });
    vi.advanceTimersByTime(3_600_000);
    expect(a.state()).toMatchObject({ phase: 'aim', clock: null, match: { turn: 0 } });
  });
  it('짧은 경기를 끝까지 치면 점수대로 끝난다', () => {
    const { a, b } = game({ ...OPTIONS, kind: 'four', rules: { finish: false, missPenalty: false } }, 1);
    // 이길 때까지 여러 방향으로 친다
    let balls = a.state().balls, turn: 0 | 1 = 0;
    for (let i = 0; i < 400 && a.state().phase !== 'over'; i++) {
      const dir = { x: Math.cos(i * 0.37), y: Math.sin(i * 0.37) };
      const me: ReturnType<typeof client> = turn === 0 ? a : b;
      me.send({ type: 'shot', shot: { dirX: dir.x, dirY: dir.y, side: 0, top: 0.2, speed: 3, lift: Math.sin(minCueLift(SETUPS.four.table, balls, turn, dir, 0, 0.2)) } });
      const r: ShotResult = me.result()!;
      balls = r.balls; turn = r.match.ball;
      vi.advanceTimersByTime(r.rest + 10);
    }
    const end = a.state();
    expect(end).toMatchObject({ phase: 'over', ending: 'complete' });
    expect(end.match!.players.some(p => p.score === p.target)).toBe(true);
    expect(b.state().match).toEqual(end.match);
  });
});

it('Cloudflare의 보안 헤더가 Node 서버와 같다', () => {
  const file = readFileSync('public/_headers', 'utf8').toLowerCase();
  for (const [name, value] of Object.entries(HEADERS)) expect(file).toContain(`  ${name}: ${value}`.toLowerCase());
});

it('실제 서버에 접속해 닉네임을 만들고, 다른 사이트의 접속은 막는다', async () => {
  const app = await startApp({ port: 0, host: '127.0.0.1', dev: false, db: ':memory:' });
  const url = app.url.replace('http://localhost', 'ws://127.0.0.1') + 'ws';
  try {
    const ws = new WebSocket(url);
    await new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail); });
    ws.send(JSON.stringify({ type: 'register', nick: '민수', v: VERSION }));
    const [data] = await new Promise<[Buffer]>(ok => ws.once('message', (...a) => ok(a as unknown as [Buffer])));
    expect(JSON.parse(String(data))).toMatchObject({ type: 'welcome', nick: '민수' });
    const other = new WebSocket(url, { origin: 'https://evil.example' });
    await expect(new Promise((ok, fail) => { other.once('open', ok); other.once('error', fail); })).rejects.toThrow();
    const page = await fetch(app.url.replace('localhost', '127.0.0.1')), tag = page.headers.get('etag')!;
    expect(page.headers.get('content-security-policy')).toContain("frame-ancestors 'none'");
    expect((await fetch(page.url, { headers: { 'if-none-match': tag } })).status).toBe(304);
    expect(await (await fetch(`${page.url}healthz`)).text()).toBe('ok');
    const outside = await fetch(`${app.url.replace('localhost', '127.0.0.1')}..%2f..%2fpackage.json`);
    expect(outside.status).toBe(404);
  } finally { await app.close(); }
});
