import { Feedback } from '../server/feedback.ts';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NodeDb } from '../server/db-node.ts';
import { Hub } from '../server/hub.ts';
import { Players } from '../server/players.ts';
import { dayStart, Records } from '../server/records.ts';
import type { Finished } from '../server/records.ts';
import { AWAY_LIMIT } from '../server/room.ts';
import { minCueLift } from '../shared/cue-lift.ts';
import { parseClient, RANKED_OPTIONS, VERSION } from '../shared/protocol.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { RANKED, RATING, ratingChange } from '../shared/records.ts';
import { newMatch } from '../shared/rules/match.ts';
import { SETUPS } from '../shared/setups.ts';

const OFFICIAL = { kind: 'three', seconds: 40, ...RANKED_OPTIONS } as const;
const FREE = { ...OFFICIAL, ranked: false } as const;
const NOON = Date.UTC(2026, 11, 29, 3); // 한국 시각 정오
const DAY = 86_400_000;

describe('전적', () => {
  let records: Records, ids: number[], n = 0;
  beforeEach(() => {
    const db = new NodeDb(':memory:'), players = new Players(db);
    records = new Records(db);
    ids = ['가가', '나나', '다다', '라라', '마마'].map(nick => players.register(nick, 'pass1234')!.id);
  });
  /** a(선공)와 b의 끝난 경기 */
  const game = (a: number, b: number, winner: 0 | 1 | 'draw', p: Partial<Finished> = {}, sides: object[] = [{}, {}]): Finished => {
    const match = newMatch('three', RANKED_OPTIONS.rules, [{ name: 'a', target: 10 }, { name: 'b', target: 10 }]);
    match.winner = winner;
    sides.forEach((s, i) => Object.assign(match.players[i], s));
    return { key: `k${n++}`, options: OFFICIAL, players: [ids[a], ids[b]], match, ending: 'complete', startedAt: NOON, ...p };
  };

  it('비기면 같은 점수끼리는 그대로이고, 약한 쪽이 이기면 더 많이 오른다', () => {
    expect(ratingChange(1500, 1500, 0.5)).toBe(0);
    expect(ratingChange(1500, 1500, 1)).toBe(16);
    expect(ratingChange(1400, 1600, 1)).toBeGreaterThan(ratingChange(1600, 1400, 1));
  });

  it('에버리지는 득점 합을 이닝 합으로 나눌 수 있게 모으고, 하이런은 가장 큰 값이다', () => {
    records.save(game(0, 1, 0, {}, [{ score: 10, innings: 20, highRun: 3 }, { score: 4, innings: 20, highRun: 2 }]), NOON);
    records.save(game(1, 0, 0, { options: FREE }, [{ score: 10, innings: 10, highRun: 5 }, { score: 2, innings: 9, highRun: 1 }]), NOON + 1);
    records.save(game(0, 2, 'draw', { ending: 'complete' }, [{ score: 10, innings: 15, highRun: 4 }, { score: 10, innings: 15, highRun: 4 }]), NOON + 2);
    const p = records.profile(ids[0], '가가', 'three');
    expect(p.totals).toEqual({ wins: 1, losses: 1, draws: 1, score: 22, innings: 44, highRun: 4 });
    expect(p.recent.map(r => [r.rival, r.result, r.ranked, r.change !== null])).toEqual([['다다', 'draw', true, true], ['나나', 'loss', false, false], ['나나', 'win', true, true]]);
    expect(p.recent[1]).toMatchObject({ me: { score: 2, innings: 9 }, other: { score: 10, highRun: 5 } });
    expect(p.rivals).toEqual([{ nick: '나나', wins: 1, losses: 1, draws: 0 }, { nick: '다다', wins: 0, losses: 0, draws: 1 }]);
    expect(records.versus(ids[1], '가가', 'three')).toMatchObject({ tally: { wins: 1, losses: 1, draws: 0 }, matches: [{ result: 'win' }, { result: 'loss' }] });
    expect(records.versus(ids[1], '없음', 'three')).toBeNull();
    expect(records.profile(ids[0], '가가', 'four').totals).toEqual({ wins: 0, losses: 0, draws: 0, score: 0, innings: 0, highRun: 0 });
  });

  it('같은 경기를 두 번 저장하지 않는다', () => {
    const g = game(0, 1, 0);
    expect(records.save(g, NOON)).toEqual([[1500, 1516], [1500, 1484]]);
    expect(records.save(g, NOON)).toBeNull();
    expect(records.between(ids[0], ids[1], 'three').wins).toBe(1);
    expect(records.profile(ids[0], '가가', 'three').standing.rating).toBe(1516);
  });

  it('같은 상대와는 한국 시각으로 하루 세 판까지만 순위에 반영하고, 전적에는 모두 남긴다', () => {
    const late = dayStart(NOON) + DAY - 1; // 밤 11시 59분
    const rated = [0, 1, 2, 3].map(i => records.save(game(i % 2, 1 - i % 2, 0), late) !== null);
    expect(rated).toEqual([true, true, true, false]);
    expect(records.save(game(0, 2, 0), late)).not.toBeNull(); // 다른 상대
    expect(records.save(game(0, 1, 0), late + 1)).not.toBeNull(); // 다음 날
    const t = records.between(ids[0], ids[1], 'three');
    expect(t.wins + t.losses).toBe(5);
  });

  it('자유 경기는 순위 점수를 바꾸지 않는다', () => {
    expect(records.save(game(0, 1, 0, { options: FREE }), NOON)).toBeNull();
    expect(records.profile(ids[0], '가가', 'three').standing).toEqual({ rating: RATING.start, games: 0, rivals: 0, rank: null });
  });

  it('공식 경기 10판과 상대 3명을 채워야 순위표에 오른다', () => {
    // 두 명과 12판: 판수는 넘지만 상대가 모자라다
    for (let i = 0; i < 12; i++) records.save(game(0, 1 + i % 2, 0), NOON + Math.floor(i / 4) * DAY);
    expect(records.ranking('three', ids[0])).toMatchObject({ rows: [], mine: { games: 12, rivals: 2, rank: null } });
    records.save(game(0, 3, 0), NOON + 9 * DAY);
    const r = records.ranking('three', ids[0]);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0]).toMatchObject({ rank: 1, nick: '가가', wins: 13, losses: 0 });
    expect(r.rows[0]).not.toHaveProperty('id');
    expect(r.mine!.rank).toBe(1);
    expect(records.ranking('four', ids[0]).rows).toEqual([]);
    expect(RANKED.games).toBe(10);
  });

  it('두 사람의 점수 합은 변하지 않는다', () => {
    for (let i = 0; i < 40; i++) records.save(game(i % 5, (i * 3 + 1) % 5 === i % 5 ? (i + 1) % 5 : (i * 3 + 1) % 5, i % 3 === 2 ? 'draw' : (i % 2) as 0 | 1), NOON + i * DAY);
    expect(ids.reduce((sum, id) => sum + records.profile(id, '', 'three').standing.rating, 0)).toBe(RATING.start * 5);
  });
});

describe('경기에서 전적까지', () => {
  let dir: string, db: NodeDb, hub: Hub;
  const open = () => { db = new NodeDb(join(dir, 'test.db')); hub = new Hub(new Players(db), new Records(db), new Feedback(db)); };
  const close = () => { hub.close(); db.close(); };
  beforeEach(() => { vi.useFakeTimers({ now: NOON }); dir = mkdtempSync(join(tmpdir(), 'carom-test-')); open(); });
  afterEach(() => { close(); vi.useRealTimers(); rmSync(dir, { recursive: true, force: true }); });

  function client() {
    const got: ServerMsg[] = [];
    let conn = hub.connect({ send: t => { const m = JSON.parse(t); if (m.type === 'beat') conn.message(t); else got.push(m); }, close: () => conn.close() }, '1');
    return { drop: () => conn.close(), send: (m: object) => conn.message(JSON.stringify(m)), last: <T extends ServerMsg['type']>(type: T) => got.findLast(m => m.type === type) as Extract<ServerMsg, { type: T }> };
  }
  function start(options: object = OFFICIAL) {
    const a = client(), b = client();
    a.send({ type: 'login', nick: '민수', password: 'pass1234', v: VERSION });
    b.send({ type: 'login', nick: '영희', password: 'pass1234', v: VERSION });
    a.send({ type: 'create', options, target: 12, height: 170 });
    b.send({ type: 'join', room: a.last('state').state.room, target: 1, height: 170 });
    return { a, b };
  }
  const shoot = (c: ReturnType<typeof client>) => {
    const { balls } = c.last('state').state, dir = { x: -1, y: 0 };
    c.send({ type: 'shot', shot: { dirX: -1, dirY: 0, side: 0, top: 0, speed: 0.3, lift: Math.sin(minCueLift(SETUPS.three.table, balls, 0, dir, 0, 0)) } });
    expect(c.last('shot')).toBeDefined();
  };

  it('공식 경기는 목표를 방장과 같게 하고, 기권하면 점수가 바뀐다. 서버를 다시 켜도 남는다', () => {
    const { a, b } = start(), token = (a.last('welcome') as { token: string }).token;
    expect(b.last('state').state.match!.players.map(p => p.target)).toEqual([12, 12]);
    expect(b.last('state').state.tally).toEqual({ wins: 0, losses: 0, draws: 0 });
    shoot(a);
    b.send({ type: 'resign' });
    expect(b.last('state').state).toMatchObject({ phase: 'over', ratings: [[1500, 1516], [1500, 1484]], tally: { wins: 1 } });
    b.send({ type: 'leave' }); // 끝난 뒤에 나가도 다시 저장하지 않는다
    close();
    open();
    const again = client();
    again.send({ type: 'hello', token, v: VERSION });
    again.send({ type: 'profile', kind: 'three' });
    expect(again.last('profile').profile).toMatchObject({ nick: '민수', totals: { wins: 1, losses: 0 }, standing: { rating: 1516, games: 1 }, recent: [{ rival: '영희', ending: 'resign' }] });
    again.send({ type: 'versus', kind: 'three', nick: '영희' });
    expect(again.last('versus').versus.tally.wins).toBe(1);
  });

  it('돌아오지 않은 사람은 진 것으로 남는다', () => {
    const { a, b } = start();
    shoot(a);
    vi.advanceTimersByTime(20_000);
    a.drop();
    vi.advanceTimersByTime(AWAY_LIMIT + 10);
    b.send({ type: 'profile', kind: 'three' });
    expect(b.last('profile').profile).toMatchObject({ totals: { wins: 1 }, recent: [{ ending: 'left', result: 'win', change: 16 }] });
  });

  it('다시 대결하면 선공이 바뀌어도 각자의 전적에 맞게 쌓인다', () => {
    const { a, b } = start();
    shoot(a);
    b.send({ type: 'resign' });
    a.send({ type: 'rematch' }); b.send({ type: 'rematch' });
    expect(a.last('state').state).toMatchObject({ you: 1, ratings: null, tally: { wins: 0, losses: 1 } }); // 이제 선공은 영희다
    vi.advanceTimersByTime(60_100); // 영희가 치지 않아 차례가 넘어간다
    const s = a.last('state').state, dir = { x: -1, y: 0 };
    a.send({ type: 'shot', shot: { dirX: -1, dirY: 0, side: 0, top: 0, speed: 0.3, lift: Math.sin(minCueLift(SETUPS.three.table, s.balls, 1, dir, 0, 0)) } });
    a.send({ type: 'resign' });
    a.send({ type: 'profile', kind: 'three' });
    expect(a.last('profile').profile.totals).toMatchObject({ wins: 1, losses: 1 });
    expect(a.last('profile').profile.recent[0]).toMatchObject({ result: 'loss', ending: 'resign' });
  });

  it('한 번도 치지 않고 끝난 경기는 남기지 않는다', () => {
    const { a } = start();
    a.send({ type: 'resign' });
    a.send({ type: 'profile', kind: 'three' });
    expect(a.last('state').state).toMatchObject({ phase: 'over', ratings: null });
    expect(a.last('profile').profile.recent).toEqual([]);
  });

  it('순위표는 접속만 해도 볼 수 있고, 내 전적은 닉네임이 있어야 볼 수 있다', () => {
    const c = client();
    c.send({ type: 'ranking', kind: 'three' });
    expect(c.last('ranking').ranking).toEqual({ kind: 'three', rows: [], mine: null });
    c.send({ type: 'profile', kind: 'three' });
    expect(c.last('profile')).toBeUndefined();
  });

  it('공식 경기의 옵션은 서버가 정하고, 시간 제한이 없거나 목표가 너무 낮으면 받지 않는다', () => {
    const make = (options: object, target = 10) => parseClient(JSON.stringify({ type: 'create', options, target, height: 170 }));
    expect(make({ ...OFFICIAL, rules: { finish: false, missPenalty: true } })).toMatchObject({ options: OFFICIAL });
    expect(make({ ...OFFICIAL, seconds: 0 })).toBeNull();
    expect(make(OFFICIAL, RANKED.minTarget - 1)).toBeNull();
    expect(make(FREE, 1)).not.toBeNull();
  });
});
