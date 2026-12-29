// Cloudflare 실행 환경에서 서버를 돌려, 샷의 결과가 Node와 끝자리까지 같은지와 전적이 저장되는지 본다.
// 사용: npm run build && node scripts/check-cloud.ts
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import WebSocket from 'ws';
import { minCueLift } from '../shared/cue-lift.ts';
import type { Point } from '../shared/physics/ball.ts';
import type { Shot } from '../shared/physics/cue.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { hashCode } from '../server/players.ts';
import { RANKED_OPTIONS, VERSION } from '../shared/protocol.ts';
import type { ClientMsg, ServerMsg } from '../shared/protocol.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
import { remove, startCloud } from './cloud.ts';
import { until } from './browser.ts';
import { checklist, wait } from './user.ts';

const { expect, finish } = checklist(110);
type Msg<T extends ServerMsg['type']> = Extract<ServerMsg, { type: T }>;

async function enter(url: string) {
  const got: ServerMsg[] = [], ws = new WebSocket(url.replace('http://localhost', 'ws://127.0.0.1') + 'ws');
  await new Promise((ok, fail) => { ws.once('open', ok); ws.once('error', fail); });
  let beats = 0;
  ws.on('message', d => { const m = JSON.parse(String(d)) as ServerMsg; if (m.type === 'beat') { beats++; ws.send('{"type":"beat"}'); } else got.push(m); });
  const c = {
    ws, send: (m: ClientMsg) => ws.send(JSON.stringify(m)),
    last: <T extends ServerMsg['type']>(type: T) => got.findLast(m => m.type === type) as Msg<T> | undefined,
    /** 보낸 뒤 새로 오는 답을 기다린다. */
    ask: async <T extends ServerMsg['type']>(m: ClientMsg, type: T): Promise<Msg<T>> => { const n = got.length; c.send(m); return until(() => got.slice(n).findLast(g => g.type === type) as Msg<T> | undefined, 10); },
    beats: () => beats,
  };
  return c;
}

const OWNER_CODE = 'AAAA-1111-AAAA-1111-AAAA';
const data = mkdtempSync(join(tmpdir(), 'carom-cloud-'));
let cloud = await startCloud(data, undefined, ['--var', 'UPDATE_KEY:test-key', '--var', `OWNER_HASH:${hashCode(OWNER_CODE)}`]);
try {
  const page = await fetch(cloud.url.replace('localhost', '127.0.0.1'));
  expect(page.headers.get('content-security-policy')?.includes("frame-ancestors 'none'"), '화면 파일과 보안 헤더');
  expect((await fetch(`${page.url}models/suit.glb`)).headers.get('content-type')?.includes('gltf'), '사람 모델 파일');
  expect((await fetch(`${page.url}data/carom.db`)).status === 404, '없는 파일은 404');
  const from = (origin: string) => new Promise<boolean>(ok => {
    const ws = new WebSocket(page.url.replace('http', 'ws') + 'ws', { origin });
    ws.once('open', () => { ws.close(); ok(true); }); ws.once('error', () => ok(false));
  });
  expect(!await from('https://evil.example') && !await from('https://meow-lee.github.io.evil.example'), '다른 사이트의 접속은 막는다');
  expect(await from('https://meow-lee.github.io'), 'GitHub Pages에서 연 화면의 접속은 받는다');

  const owner = await enter(cloud.url);
  const refused = await owner.ask({ type: 'register', nick: 'Admin', v: VERSION }, 'denied');
  const welcome = await owner.ask({ type: 'hello', code: OWNER_CODE, v: VERSION }, 'welcome');
  expect(refused.reason === 'nick' && welcome.owner && welcome.nick === 'Admin', 'Admin은 만들 수 없고 주인 코드로만 들어간다');
  owner.ws.close();

  // 주소 하나에서 한 시간에 만들 수 있는 닉네임이 20개라 방은 10개까지다.
  // 방 여러 개에서 나란히 쳐서 결과를 Node의 계산과 비교한다
  let compared = 0, blown = 0, wrong = 0;
  const codes: string[] = [];
  await Promise.all(Array.from({ length: 10 }, async (_, r) => {
    const kind = r % 2 ? 'four' as const : 'three' as const, { table } = SETUPS[kind];
    const seats = [await enter(cloud.url), await enter(cloud.url)];
    for (const [i, c] of seats.entries()) { const w = await c.ask({ type: 'register', nick: `방${r}_${i}`, v: VERSION }, 'welcome'); if (r === 0) codes.push(w.code!); }
    const { state } = await seats[0].ask({ type: 'create', options: { kind, seconds: 40, ...RANKED_OPTIONS, ranked: false }, target: 100, height: 170 }, 'state');
    await seats[1].ask({ type: 'join', room: state.room, target: 100, height: 170 }, 'state');
    let balls: Point[] = openingBalls(kind, 0), turn: 0 | 1 = 0;
    const end = Date.now() + 30_000;
    for (let i = 0; Date.now() < end; i++) {
      const a = Math.random() * 2 * Math.PI, dir = { x: Math.cos(a), y: Math.sin(a) }, side = Math.random() * 0.6 - 0.3, top = Math.random() * 0.6 - 0.3;
      const shot: Shot = { dirX: dir.x, dirY: dir.y, side, top, speed: i === 3 ? 7 : 1 + Math.random() * 2.5, lift: Math.sin(minCueLift(table, balls, turn, dir, side, top)) };
      const { result }: Msg<'shot'> = await seats[turn].ask({ type: 'shot', shot }, 'shot');
      const mine = simulate(table, balls, turn, result.shot, false, result.gust);
      compared++;
      if (result.gust) blown++;
      if (JSON.stringify(mine.final) !== JSON.stringify(result.balls)) wrong++;
      balls = result.balls; turn = result.match.ball;
      await wait(result.rest - 1200); // 공이 멈춘 직후에 친다
    }
    expect(seats[0].beats() >= 3 && seats[0].ws.readyState === WebSocket.OPEN, `방 ${r}: 연결 확인 ${seats[0].beats()}번`);
    if (r) for (const c of seats) c.ws.close();
    else await seats[0].ask({ type: 'resign' }, 'state');
  }));
  expect(compared > 30 && wrong === 0, `샷 ${compared}번(난입 ${blown}번) 중 Node와 결과가 다른 것 ${wrong}번`);

  // 공식 경기: 순위 점수와 하루 세 판 제한
  const [a, b] = [await enter(cloud.url), await enter(cloud.url)];
  await a.ask({ type: 'hello', code: codes[0], v: VERSION }, 'welcome');
  await b.ask({ type: 'hello', code: codes[1], v: VERSION }, 'welcome');
  a.send({ type: 'leave' });
  await wait(200);
  const { state } = await a.ask({ type: 'create', options: { kind: 'three', seconds: 40, ...RANKED_OPTIONS }, target: 10, height: 170 }, 'state');
  await b.ask({ type: 'join', room: state.room, target: 10, height: 170 }, 'state');
  const rated: boolean[] = [];
  for (let i = 0; i < 4; i++) {
    const s = (await until(() => a.last('state')?.state.phase === 'aim' && a.last('state'))).state, first = s.you === 0 ? a : b;
    const dir = { x: -1, y: 0 };
    await first.ask({ type: 'shot', shot: { dirX: -1, dirY: 0, side: 0, top: 0, speed: 0.3, lift: Math.sin(minCueLift(SETUPS.three.table, s.balls, 0, dir, 0, 0)) } }, 'shot');
    rated.push((await b.ask({ type: 'resign' }, 'state')).state.ratings !== null);
    a.send({ type: 'rematch' });
    await b.ask({ type: 'rematch' }, 'state');
    await wait(100);
  }
  expect(String(rated) === 'true,true,true,false', `하루 세 판까지만 순위에 반영: ${rated}`);

  // 점검 예고: 열쇠가 있어야 하고, 하던 경기는 끝까지 하되 새 경기는 막는다
  const prepare = (key: string) => fetch(new URL('/prepare-update', page.url), { method: 'POST', headers: { authorization: `Bearer ${key}` } });
  expect((await prepare('wrong')).status === 403 && !a.last('maintenance'), '열쇠가 틀리면 점검을 시작하지 않는다');
  const before = (await (await prepare('test-key')).json() as { playing: number }).playing;
  await until(() => a.last('maintenance')?.on);
  await a.ask({ type: 'resign' }, 'state');
  const { reason } = await a.ask({ type: 'rematch' }, 'denied'), after = (await (await prepare('test-key')).json() as { playing: number }).playing;
  expect(before === 1 && after === 0 && reason === 'maintenance', `점검 예고: 하던 경기 ${before} → ${after}, 새 경기는 막는다`);

  await cloud.close();
  cloud = await startCloud(data);
  const again = await enter(cloud.url);
  await again.ask({ type: 'hello', code: codes[0], v: VERSION }, 'welcome');
  const { profile } = await again.ask({ type: 'profile', kind: 'three' }, 'profile');
  expect(profile.totals.wins === 4 && profile.totals.losses === 1 && profile.standing.rating > 1530, `껐다 켜도 전적이 남는다: ${profile.totals.wins}승 ${profile.totals.losses}패, ${profile.standing.rating}점`);
} finally {
  await cloud.close();
  remove(data);
}
finish();
