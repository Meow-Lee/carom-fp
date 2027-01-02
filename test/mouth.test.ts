import { describe, expect, it } from 'vitest';
import { CHAT } from '../shared/chat.ts';
import { cheer, follow, LONGEST, REST, Speech } from '../src/game/mouth.ts';

/** 말하는 동안의 입을 60분의 1초마다 */
const all = (text: string) => { const s = new Speech(text); return Array.from({ length: Math.ceil(s.length * 60) }, (_, i) => s.at(i / 60)).filter(m => m !== null); };
const most = (text: string, pick: 'open' | 'round') => Math.max(...all(text).map(m => m[pick]));

describe('말하는 입', () => {
  it('모음에 따라 벌리거나 오므린다', () => {
    expect(most('아', 'open')).toBeGreaterThan(most('이', 'open') * 2);
    expect(most('우', 'round')).toBeGreaterThan(0.8);
    expect(most('이', 'round')).toBeLessThanOrEqual(0);
    expect(most('bravo', 'open')).toBeGreaterThan(0.5);
  });
  it('ㅁ, ㅂ, ㅍ에서는 입술을 붙인다', () => {
    const shut = (text: string) => { const list = all(text), first = list.findIndex(m => m.open > 0.3), last = list.findLastIndex(m => m.open > 0.3); return list.slice(first, last).some(m => m.open === 0); };
    expect(shut('아마')).toBe(true);
    expect(shut('아나')).toBe(false);
  });
  it('긴 글도 말풍선이 사라지기 전에 마치고 입을 다문다', () => {
    const s = new Speech('가'.repeat(CHAT.length));
    expect(s.length).toBeLessThanOrEqual(LONGEST);
    expect(s.at(s.length)).toBeNull();
    expect(new Speech('나이스').length).toBeLessThan(1);
  });
  it('웃는 글은 웃으며, 우는 글은 시무룩하게 말한다', () => {
    expect(new Speech('ㅋㅋㅋ').at(0.1)!.smile).toBeGreaterThan(0);
    expect(new Speech('졌다 ㅠㅠ').at(0.1)!.smile).toBeLessThan(0);
    expect(new Speech('좋은 샷').at(0.1)!.smile).toBe(0);
  });
  it('이모지나 기호만 있어도 괜찮다', () => { for (const t of ['👍', '...', '?', '7']) expect(new Speech(t).length).toBeGreaterThan(0); });
  it('기합을 넣을 때 가장 크게 벌리고, 다 말하면 제자리로 돌아온다', () => {
    expect(cheer(1, [1]).open).toBeGreaterThan(cheer(3, [1]).open);
    const m = { open: 1, round: 1, smile: 1 };
    for (let i = 0; i < 120; i++) follow(m, REST, 1 / 60);
    for (const v of Object.values(m)) expect(Math.abs(v)).toBeLessThan(0.01);
  });
});
