import { describe, expect, it } from 'vitest';
import type { SimEvent } from '../shared/physics/simulate.ts';
import { canTaunt, judge } from '../shared/rules/judge.ts';
import { applyShot, average, needsFinish, newMatch } from '../shared/rules/match.ts';
import type { Match } from '../shared/rules/match.ts';
import type { Judgement } from '../shared/rules/types.ts';
import { openingBalls } from '../shared/setups.ts';
import { FrameWatch, isSoftware } from '../src/game/quality.ts';

/** 'c'는 큐볼의 쿠션, 숫자는 큐볼이 맞힌 공, 'x'는 다른 공끼리의 충돌과 쿠션 */
function events(cue: number, story: string): SimEvent[] {
  return [...story].flatMap((ch, t): SimEvent[] =>
    ch === 'c' ? [{ type: 'cushion', t, ball: cue, side: 0, speed: 1 }]
      : ch === 'x' ? [{ type: 'ball', t, a: 1 - cue, b: 2, speed: 1 }, { type: 'cushion', t, ball: 2, side: 0, speed: 1 }]
        : [{ type: 'ball', t, a: Math.min(cue, +ch), b: Math.max(cue, +ch), speed: 1 }]);
}

describe('빡', () => {
  const base: Judgement = { scored: false, foul: null, cushions: 0, hits: 1, miscue: false };
  it('파울, 아무 공도 못 맞힘, 미스큐일 때만 세러머니를 할 수 있다', () => {
    expect([base, { ...base, foul: 'opponent' as const }, { ...base, foul: 'nothing' as const }, { ...base, miscue: true }, { ...base, miscue: true, scored: true }].map(canTaunt)).toEqual([false, true, true, true, false]);
  });
  it('미스큐를 알아본다', () => { expect(judge('three', [{ type: 'miscue', t: 0 }, { type: 'ball', t: 1, a: 0, b: 2, speed: 1 }], 0).miscue).toBe(true); });
});

describe('3쿠션 판정', () => {
  const scored = (story: string, cue: 0 | 1 = 0) => judge('three', events(cue, story), cue).scored;
  it('두 번째 공 전에 쿠션 3번 이상이면 득점이다', () => {
    for (const s of ['1ccc2', 'ccc12', 'c1cc2', '2cccc1', 'cc1c2']) expect(scored(s), s).toBe(true);
  });
  it('쿠션이 2번이거나 두 번째 공 뒤에 채우면 득점이 아니다', () => {
    for (const s of ['1cc2', '12ccc', 'cc12c', '1ccc', 'cccc', '1ccc1']) expect(scored(s), s).toBe(false);
  });
  it('다른 공의 쿠션과 충돌은 세지 않는다', () => expect(scored('1xcxcx2')).toBe(false));
  it('노란 공으로 칠 때는 흰 공이 목적구다', () => expect(scored('0ccc2', 1)).toBe(true));
});

describe('4구 판정', () => {
  const j = (story: string, cue: 0 | 1 = 0) => judge('four', events(cue, story), cue);
  it('빨간 공 두 개를 맞히면 득점이다', () => { expect(j('23').scored).toBe(true); expect(j('3c2', 1).scored).toBe(true); });
  it('하나만 맞히면 득점도 파울도 아니다', () => expect(j('2cc')).toMatchObject({ scored: false, foul: null }));
  it('상대 공을 맞히면 앞뒤와 상관없이 파울이다', () => {
    for (const s of ['123', '213', '231']) expect(j(s), s).toMatchObject({ scored: false, foul: 'opponent' });
  });
  it('아무 공도 못 맞히면 따로 알린다', () => expect(j('cc').foul).toBe('nothing'));
});

describe('경기 진행', () => {
  const hit: Judgement = { scored: true, foul: null, cushions: 0, hits: 2, miscue: false };
  const bank: Judgement = { ...hit, cushions: 3 };
  const miss: Judgement = { scored: false, foul: null, cushions: 1, hits: 1, miscue: false };
  const foul: Judgement = { ...miss, foul: 'opponent' };
  const start = (kind: 'three' | 'four', finish = false, target = 2) =>
    newMatch(kind, { finish, missPenalty: false }, [{ name: 'A', target }, { name: 'B', target }]);
  const play = (m: Match, ...shots: Judgement[]) => shots.reduce((r, s) => applyShot(r.match, s), { match: m, change: 'continue' as string });

  it('득점하면 이어 치고 놓치면 차례가 바뀐다', () => {
    expect(play(start('three', false, 5), bank)).toMatchObject({ change: 'continue', match: { turn: 0 } });
    const r = play(start('three', false, 5), bank, bank, miss);
    expect(r).toMatchObject({ change: 'switch', match: { turn: 1 } });
    expect(r.match.players[0]).toMatchObject({ score: 2, innings: 1, highRun: 2, run: 0 });
    expect(average(r.match.players[0])).toBe(2);
  });
  it('선공이 먼저 끝내면 후공이 후구를 친다', () => {
    const r = play(start('three'), bank, bank);
    expect(r).toMatchObject({ change: 'last', match: { turn: 1, last: true, winner: null } });
    expect(play(r.match, bank, miss).match.winner).toBe(0);
    expect(play(r.match, bank, bank).match.winner).toBe('draw');
  });
  it('후공이 끝내면 이닝이 같으므로 바로 이긴다', () => expect(play(start('three'), miss, bank, bank)).toMatchObject({ change: 'over', match: { winner: 1 } }));
  it('끝난 경기는 더 바뀌지 않는다', () => {
    const over = play(start('three'), miss, bank, bank).match;
    expect(applyShot(over, bank).match).toBe(over);
  });
  it('4구 파울은 1점을 깎고 0보다 내려가지 않는다', () => {
    expect(play(start('four', false, 5), hit, foul).match.players[0]).toMatchObject({ score: 0, fouls: 1, innings: 1 });
    expect(play(start('four', false, 5), foul).match.players[0].score).toBe(0);
  });
  it('4구 마무리는 3쿠션이어야 하고, 실패하면 다음 이닝에 다시 친다', () => {
    const ready = play(start('four', true), hit, hit);
    expect(ready.change).toBe('continue');
    expect(needsFinish(ready.match)).toBe(true);
    const failed = play(ready.match, hit);
    expect(failed).toMatchObject({ change: 'switch', match: { turn: 1 } });
    expect(failed.match.players[0].score).toBe(2);
    expect(play(failed.match, miss, bank).change).toBe('last');
  });
  it('빈 공 감점은 켰을 때만 적용한다', () => {
    const nothing: Judgement = { ...miss, foul: 'nothing', hits: 0 };
    const m = play(start('four', false, 5), hit).match;
    expect(play(m, nothing).match.players[0].score).toBe(1);
    expect(play({ ...m, rules: { finish: false, missPenalty: true } }, nothing).match.players[0].score).toBe(0);
  });
  it('후구 배치에서는 노란 공이 초구 자리에 놓인다', () => expect(openingBalls('three', 1)[1]).toEqual(openingBalls('three', 0)[0]));
});

describe('자동 화질', () => {
  const run = (ms: number, frames: number) => { const w = new FrameWatch(); for (let i = 0; i < frames; i++) if (w.add(ms)) return i; return -1; };
  it('60장이 나오면 낮추지 않고 계속 느리면 낮춘다', () => {
    expect(run(16.7, 2000)).toBe(-1);
    expect(run(33, 200)).toBeGreaterThan(0);
    expect(run(220, 30) * 220).toBeLessThan(4000);
  });
  it('가끔 끊기는 것으로는 낮추지 않는다', () => {
    const w = new FrameWatch();
    let slow = false;
    for (let i = 0; i < 1000; i++) slow ||= w.add(i % 20 ? 16.7 : 80);
    expect(slow).toBe(false);
  });
  it('CPU로 그리는 환경을 알아낸다', () => {
    expect(isSoftware('ANGLE (Microsoft, Microsoft Basic Render Driver (0x0000008C) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(true);
    expect(isSoftware('ANGLE (AMD, AMD Radeon(TM) Graphics (0x00001638) Direct3D11 vs_5_0 ps_5_0, D3D11)')).toBe(false);
  });
});
