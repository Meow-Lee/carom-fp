// 네 브라우저로 4인 개인전과 2:2 팀전을 조작해 본다. DB는 임시다.
// 사용: node scripts/check-four.ts [--cloud] [스크린샷 폴더]
// --cloud: 먼저 빌드한 배포용 화면을 Cloudflare 실행 환경에서 연다.
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startApp } from '../server/app.ts';
import { until, withBrowser } from './browser.ts';
import type { Page } from './browser.ts';
import { remove, startCloud } from './cloud.ts';
import { checklist, user, wait } from './user.ts';

const args = process.argv.slice(2), cloud = args.includes('--cloud'), shots = args.find(a => !a.startsWith('--')), NICKS = ['민수', '영희', '철수', '지우'];
const { expect, finish } = checklist(110);
const data = mkdtempSync(join(tmpdir(), 'carom-four-'));
const app = cloud ? await startCloud(data) : await startApp({ port: 0, host: '127.0.0.1', dev: true, db: ':memory:' });
/** 네 브라우저를 차례로 띄워 모두 열린 채로 work를 한다. */
const open = (pages: Page[], work: (pages: Page[]) => Promise<void>): Promise<void> => pages.length === 4 ? work(pages) : withBrowser(pages.length % 2 ? 'edge' : 'chrome', pages.length ? '1000,700' : '1600,1000', p => open([...pages, p], work));

await open([], async pages => {
  const all = pages.map(p => user(p, shots)), [a, b, c, d] = all, [host] = pages;
  const link = () => host.run(`document.querySelector('input[readonly]').value`) as Promise<string>;
  const pick = (value: string) => host.run(`document.querySelector('.menu input[value="${value}"]').click()`);
  const see = (what: string, seconds?: number, who = all) => Promise.all(who.map(p => p.sees(what, seconds)));
  const board = async (p: typeof a) => pages[all.indexOf(p)].run(`document.querySelector('.score')?.innerText.replace(/\\s+/g, ' ') ?? ''`) as Promise<string>;

  await a.open(app.url, {});
  await pick('online');
  const join = async (p: typeof a, nick: string) => { await p.fill('nick', nick); await p.press('시작'); await p.press('적어 두었습니다'); };
  await join(a, NICKS[0]);
  await a.sees('인원');
  await pick('4');
  await a.capture('four-create');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  const first = await link();
  // 들어온 순서가 치는 순서다
  for (const [i, p] of all.entries()) if (i) {
    await pages[i].send('Page.navigate', { url: first });
    await join(p, NICKS[i]);
    await p.sees('민수 님의 초대');
    if (i === 3) { await a.capture('four-lobby'); expect((await a.text()).includes('3명으로 시작하기') && (await p.text()).includes('지금 3명이 기다립니다'), '모인 사람이 보이고 방장은 먼저 시작할 수 있다'); }
    await p.press('대결 참가');
  }
  await see('경기장으로');
  await Promise.all(all.slice(1).map(p => p.models()));
  for (const p of all) await p.press('경기장으로');
  const boards = await Promise.all(all.map(p => until(() => board(p))));
  expect(NICKS.every((n, i) => new RegExp(`${n} 0 / 10`).test(boards[i])), `네 명이 모이면 바로 시작한다: ${boards[0]}`);

  /** 가까이 가서 엎드려 친다. aim은 옆으로 돌리는 정도 */
  const play = async (p: typeof a, drawn?: () => Promise<void>) => {
    await until(async () => /E 엎드리기|가까이 걸어가세요/.test(await p.text()), 15);
    for (let i = 0; i < 6 && (await p.text()).includes('가까이 걸어가세요'); i++) await p.hold('KeyW', 450);
    await p.sees('E 엎드리기', 2);
    await p.hold('KeyE');
    await wait(550);
    await p.turn(1400);
    await p.stroke(5, drawn);
  };
  await b.sees('민수 님이 칠 차례');
  await a.hold('KeyW', 700);
  await d.say('다들 화이팅');
  await a.sees('지우다들 화이팅');
  await b.say('살살 부탁해요');
  await wait(400);
  const speed = await Promise.all(all.map(p => p.fps()));
  // 네 번째 사람의 자리에서는 다른 세 명과 구경꾼이 한눈에 보인다
  const resize = (width: number, height: number) => pages[3].send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await resize(1600, 1000);
  await wait(300);
  await d.capture('four-view');
  await resize(2560, 1440);
  await d.hold('KeyF');
  await wait(1200);
  await d.capture('four-qhd');
  console.log(`네 창을 동시에 그릴 때 초당 ${speed}장. 모두 보이는 화면을 2560×1440으로 키우면: ${(await d.text()).match(/초당.*?화질 \d\/\d/)?.[0]}`);
  await d.hold('KeyF');
  await resize(1600, 1000);
  await Promise.all([a.capture('four-walk'), c.capture('four-other')]);
  await play(a, async () => { await c.say('이건 들어가겠는데?'); await wait(500); await d.capture('four-aim'); });
  await pages[3].send('Emulation.clearDeviceMetricsOverride');
  await see('영희 차례');
  expect((await b.text()).includes('노란 공') || (await b.text()).includes('E 엎드리기'), '다음 사람이 노란 공으로 친다');
  // 구르거나 엎드린 사이에 세 번째 사람이 나가도 나머지는 이어서 한다
  await b.hold('KeyT');
  await until(async () => (await a.text()).includes('영희 님이 도발합니다'), 3).then(() => expect(true, '세러머니가 모두에게 보인다'), () => console.log('  (세러머니할 실수가 아니었음)'));
  await b.hold('KeyW', 60);
  await pages[2].run('document.exitPointerLock()');
  await c.press('기권'); await c.press('기권하기');
  await c.sees('구경하는 중입니다');
  await a.sees('철수 님이 경기에서 빠졌습니다');
  await play(b);
  await a.sees('지우 차례', 20);
  await a.capture('four-gone');
  expect(await board(a) === await board(d), `빠진 사람을 건너뛰고 점수판이 같다: ${await board(a)}`);
  for (const i of [1, 3]) { await pages[i].run('document.exitPointerLock()'); await all[i].press('기권'); await all[i].press('기권하기'); }
  await see('민수 승리');
  await Promise.all([a.capture('four-result'), d.capture('four-result-menu')]);

  // 새 방에서 팀전
  await host.run('document.exitPointerLock()');
  for (const p of all) await p.press('방 나가기');
  await a.sees('인원');
  await a.press('전적과 순위표');
  await a.sees('여럿이 한 경기');
  expect(/0승 0패.*여럿이 한 경기 1판, 1등 1번.*4명 개인전 1등/.test(await a.text()), '여럿이 한 경기는 1:1 전적과 따로 쌓인다');
  await a.capture('four-book');
  await a.press('닫기');
  await pick('team');
  await a.press('방 만들기');
  await a.sees('이 링크를 보내세요');
  const second = await link();
  for (const i of [1, 2, 3]) { await pages[i].send('Page.navigate', { url: second }); await all[i].sees('민수 님의 초대'); await all[i].press('대결 참가'); await a.sees(NICKS[i]); }
  await a.press('팀 바꾸기');
  await until(async () => /1팀 민수.*2팀 철수.*1팀 지우.*2팀 영희/.test(await a.text()));
  await a.capture('team-lobby');
  await a.press('시작하기');
  await see('경기장으로');
  for (const p of all) await p.press('경기장으로');
  await a.hold('KeyW', 700);
  await play(a);
  await see('철수 차례', 15);
  expect(/민수 · 지우 0 \/ 20/.test(await board(a)), `팀 점수판: ${await board(a)}`);
  await d.capture('team-board');
  for (const [i, p] of pages.entries()) { expect(p.errors.length === 0, `${NICKS[i]} 화면 오류 없음`); for (const e of p.errors) console.error(e); }
});
await app.close();
remove(data);
finish();
