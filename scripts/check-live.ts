// 배포한 주소에서 샷의 결과, 응답 시간, 전적을 확인한다. 실제 DB를 쓰므로 점검용 플레이어 둘을 만들어 두고 다시 쓴다.
// 사용: node scripts/check-live.ts https://주소 [초]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import WebSocket from 'ws';
import { minCueLift } from '../shared/cue-lift.ts';
import type { Point } from '../shared/physics/ball.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { RANKED_OPTIONS } from '../shared/protocol.ts';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import { until } from './browser.ts';
import { checklist, wait } from './user.ts';

/** 점검용 플레이어의 닉네임과 복구 코드. data/는 저장소에 올라가지 않는다. */
export const BOTS = ['점검봇1', '점검봇2'] as const, CODES = 'data/live-check.json';

type Msg<T extends ServerMsg['type']> = Extract<ServerMsg, { type: T }>;

if (import.meta.main) {
  const base = new URL(process.argv[2]!).origin, seconds = Number(process.argv[3] ?? 30);
  const { expect, finish } = checklist(seconds + 60);
  let sent = 0;
  const enter = async () => {
    const got: ServerMsg[] = [], ws = new WebSocket(base.replace('http', 'ws') + '/ws');
    ws.on('message', d => { const m = JSON.parse(String(d)) as ServerMsg; if (m.type === 'beat') c.send({ type: 'beat' }); else got.push(m); });
    ws.on('close', code => { if (code !== 1005) console.log('연결이 닫힘:', code); });
    const c = {
      ws, send: (m: ClientMsg) => { sent++; ws.send(JSON.stringify(m)); },
      ask: async <T extends ServerMsg['type']>(m: ClientMsg, type: T): Promise<Msg<T>> => {
        const n = got.length;
        c.send(m);
        for (let i = 0; i < 2000; i++) { const r = got.slice(n).findLast(g => g.type === type) as Msg<T> | undefined; if (r) return r; await wait(5); }
        throw new Error(`${m.type}에 답이 없습니다: ${JSON.stringify(got.slice(n))}`);
      },
    };
    await new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail); });
    return c;
  };
  const codes: string[] = existsSync(CODES) ? JSON.parse(readFileSync(CODES, 'utf8')) : [];
  const seats = [await enter(), await enter()];
  for (const [i, c] of seats.entries()) {
    if (codes[i]) await c.ask({ type: 'hello', code: codes[i] }, 'welcome');
    else {
      codes[i] = (await c.ask({ type: 'register', nick: BOTS[i]! }, 'welcome')).code!;
      mkdirSync('data', { recursive: true });
      writeFileSync(CODES, JSON.stringify(codes));
    }
    c.send({ type: 'leave' });
  }
  const totals = async () => { const { totals: t } = (await seats[0]!.ask({ type: 'profile', kind: 'three' }, 'profile')).profile; return `${t.wins}승 ${t.losses}패`; };
  console.log('시작할 때의 전적:', await totals());
  const middle = (all: number[]) => all.toSorted((a, b) => a - b)[all.length >> 1]!;
  const trips: number[] = [], waits: number[] = [];
  for (let i = 0; i < 10; i++) { const t = performance.now(); await seats[0]!.ask({ type: 'ranking', kind: 'three' }, 'ranking'); trips.push(performance.now() - t); }

  const { state } = await seats[0]!.ask({ type: 'create', options: { kind: 'three', seconds: 40, rules: RANKED_OPTIONS.rules, fatigue: false, intruder: 'often', ranked: false }, target: 100, height: 170 }, 'state');
  await seats[1]!.ask({ type: 'join', room: state.room, target: 100, height: 170 }, 'state');
  let balls: Point[] = openingBalls('three', 0), turn: 0 | 1 = 0, count = 0, blown = 0, wrong = 0, longest = 0;
  const { table } = SETUPS.three, end = Date.now() + seconds * 1000;
  while (Date.now() < end) {
    const a = Math.random() * 2 * Math.PI, dir = { x: Math.cos(a), y: Math.sin(a) }, side = Math.random() * 0.6 - 0.3, top = Math.random() * 0.6 - 0.3;
    // 계산이 가장 오래 걸리는 센 샷을 섞는다
    const shot: Shot = { dirX: dir.x, dirY: dir.y, side, top, speed: count % 3 === 0 ? 7 : 1 + Math.random() * 2, lift: Math.sin(minCueLift(table, balls, turn, dir, side, top)) };
    const t = performance.now(), { result }: Msg<'shot'> = await seats[turn]!.ask({ type: 'shot', shot }, 'shot');
    waits.push(performance.now() - t);
    if (JSON.stringify(simulate(table, balls, turn, shot, false, result.gust).final) !== JSON.stringify(result.balls)) wrong++;
    count++; if (result.gust) blown++;
    longest = Math.max(longest, result.rest);
    balls = result.balls; turn = result.match.turn;
    await wait(Math.max(0, result.rest - 900));
  }
  expect(count > 1 && wrong === 0, `샷 ${count}번(난입 ${blown}번, 가장 길게 구른 시간 ${(longest / 1000).toFixed(1)}초) 중 Node와 결과가 다른 것 ${wrong}번`);
  expect(seats.every(c => c.ws.readyState === WebSocket.OPEN), '연결이 끊기지 않았다');
  console.log(`왕복 시간 중간값: 순위표 ${middle(trips).toFixed(0)}ms, 샷 ${middle(waits).toFixed(0)}ms(최대 ${Math.max(...waits).toFixed(0)}ms). 보낸 메시지 ${sent}개`);
  await seats[1]!.ask({ type: 'resign' }, 'state');
  console.log('끝난 뒤의 전적:', await totals());
  for (const c of seats) { c.send({ type: 'leave' }); await until(() => c.ws.bufferedAmount === 0); c.ws.close(); }
  await wait(300);
  finish();
}
