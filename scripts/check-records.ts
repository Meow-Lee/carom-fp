// 미리 채운 임시 DB로 공식 경기, 전적, 상대별 전적, 순위표를 Chrome과 Edge에서 확인한다.
// 사용: node scripts/check-records.ts [스크린샷 폴더]
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { NodeDb } from '../server/db-node.ts';
import { Players } from '../server/players.ts';
import { Records } from '../server/records.ts';
import { RANKED_OPTIONS } from '../shared/protocol.ts';
import { newMatch } from '../shared/rules/match.ts';
import { withBrowser } from './browser.ts';
import { checklist, user, wait } from './user.ts';

const shots = process.argv[2];
const { expect, finish } = checklist(60);
const dir = mkdtempSync(join(tmpdir(), 'carom-records-')), path = join(dir, 'test.db');
const codes: string[] = [];
{
  const db = new NodeDb(path), players = new Players(db), records = new Records(db);
  const made = ['민수', '영희', '철수', '지우', '하늘바람별구름달빛'].map(nick => players.register(nick)!);
  codes.push(made[0].code, made[1].code);
  for (let i = 0; i < 60; i++) {
    const a = i % 5, b = (a + 1 + i % 4) % 5, match = newMatch('three', RANKED_OPTIONS.rules, [{ name: '', target: 10 }, { name: '', target: 10 }]);
    match.winner = i % 11 === 0 ? 'draw' : a < b ? 0 : 1;
    match.players.forEach((p, s) => Object.assign(p, { score: match.winner === s || match.winner === 'draw' ? 10 : i % 9, innings: 18 + i % 13, highRun: 1 + (i + s) % 5 }));
    const at = Date.now() - (60 - i) * 86_400_000;
    records.save({ key: String(i), options: { kind: 'three', seconds: 40, ...RANKED_OPTIONS }, players: [made[a].player.id, made[b].player.id], match, ending: i % 10 ? 'complete' : 'resign', startedAt: at }, at);
  }
  db.close();
}
const app = await startApp({ port: 0, host: '127.0.0.1', dev: true, db: path });
await withBrowser('chrome', '1400,900', host => withBrowser('edge', '1000,800', async guest => {
  const a = user(host, shots), b = user(guest, shots);
  await a.open(app.url, { mode: 'online', seconds: 0, fatigue: true });
  await a.fill('code', codes[0]);
  await a.press('이어하기');
  await a.sees('방 만들기');
  await a.press('전적과 순위표');
  await a.sees('최근 경기');
  await a.capture('book-mine');
  expect((await a.text()).includes('위 · 순위 점수'), '내 전적과 순위');
  await host.run(`[...document.querySelectorAll('.rivals button')].find(b => b.textContent.startsWith('영희')).click()`);
  await a.sees('영희 님과의 전적');
  await wait(300);
  await a.capture('book-versus');
  await host.run(`document.querySelector('input[value=ranking]').click()`);
  await a.sees('승률');
  await a.capture('book-ranking');
  expect(await host.run(`document.querySelectorAll('.book tbody tr').length === 5 && document.querySelectorAll('.book tr.me').length === 1`), '순위표에 다섯 명, 나는 한 줄');
  await host.run(`document.querySelector('.book').dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))`);
  await wait(100);
  expect(!(await host.run(`!!document.querySelector('.book')`)), 'Esc로 닫는다');

  await host.run(`document.querySelector('input[value=ranked]').click()`);
  await a.sees('순위에 반영됩니다');
  await a.capture('create-ranked');
  expect(!(await a.text()).includes('피로도와 음료') && !(await host.run(`!!document.querySelector('input[name="샷 제한 시간"][value="0"]')`)), '공식 경기에서는 재미 요소와 시간 제한 없음을 고를 수 없다');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  await guest.send('Page.navigate', { url: await host.run(`document.querySelector('input[readonly]').value`) });
  await b.fill('code', codes[1]);
  await b.press('이어하기');
  await b.sees('민수 님의 초대');
  await b.capture('join-ranked');
  expect((await b.text()).includes('공식 경기') && !(await guest.run(`!!document.getElementById('target-0')`)), '손님은 같은 목표로 참가한다');
  await b.press('대결 참가');
  await a.sees('영희 님과의 전적');
  await a.press('경기장으로');
  await a.hold('KeyW', 900);
  await a.hold('KeyE');
  await wait(600);
  await a.stroke(20);
  await b.press('기권'); await b.press('기권하기');
  await b.sees('민수 승리'); await a.sees('민수 승리');
  await Promise.all([a.capture('result-ranked'), b.capture('result-ranked-guest')]);
  expect(/순위 점수 \d+ → \d+ \(\+\d+\)/.test(await a.text()) && /\(-\d+\)/.test(await b.text()), `순위 점수 변화: ${await a.text()}`);
  await b.press('전적과 순위표');
  await b.sees('최근 경기');
  await wait(200);
  await b.capture('book-narrow');
  expect((await b.text()).includes('패 (기권)'), '방금 경기가 전적에 바로 보인다');
  for (const [name, p] of [['방장', host], ['손님', guest]] as const) { expect(p.errors.length === 0, `${name} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
}));
await app.close();
rmSync(dir, { recursive: true, force: true });
finish();
