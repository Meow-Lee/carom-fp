import type { Reaction } from './antics.ts';
import type { Mouth } from './people.ts';

// 말풍선의 글자를 읽어 입을 움직인다. 소리는 없으므로 글자에서 모음을 꺼내 그 모음의 입모양을 차례로 만든다.

/** 모음의 입모양: 벌린 정도와 오므린 정도(-1이면 옆으로 벌림) */
type Shape = readonly [open: number, round: number];
const A: Shape = [0.72, 0], E: Shape = [0.42, -0.5], I: Shape = [0.18, -0.9], O: Shape = [0.42, 0.85], U: Shape = [0.2, 1], EU: Shape = [0.16, -0.4], EO: Shape = [0.5, 0.25], SHUT: Shape = [0, 0];
/** 한글 가운뎃소리 21개(ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ). 두 모양을 잇는 것은 처음과 끝을 적는다 */
const VOWELS: readonly (readonly [Shape, Shape])[] = [[A, A], [E, E], [I, A], [I, E], [EO, EO], [E, E], [I, EO], [I, E], [O, O], [O, A], [O, E], [U, E], [I, O], [U, U], [U, EO], [U, E], [U, I], [I, U], [EU, EU], [EU, I], [I, I]];
const LATIN: Record<string, Shape> = { a: A, e: E, i: I, o: O, u: U, y: I };
/** 입술을 붙여 내는 소리: 첫소리 ㅁㅂㅃㅍ과 받침 ㅁㅂㅄㅍ(ㄻㄿ 포함) */
const LIPS = new Set([6, 7, 8, 17]), CLOSING = new Set([10, 14, 16, 17, 18, 26]);

/** 글자 하나를 말하는 시간과, 띄어 쓴 곳과 문장이 끝난 곳에서 쉬는 시간(초) */
const PACE = { syllable: 0.17, gap: 0.09, stop: 0.3 };
/** 아무리 긴 글도 이 시간 안에 말한다. 말풍선이 사라지기 전에 입을 다문다 */
export const LONGEST = 6;
const SMILING = /[ㅋㅎ]{2}|[~^]{1}[\^~]|\^\^|하하|히히|호호|헤헤|😀|😁|😂|🤣|😄|😆|😊|👍/u, SAD = /[ㅠㅜ]{2}|😢|😭|😞/u;

interface Step { at: number; shape: Shape }

/** 글 한 줄을 말하는 동안의 입 */
export class Speech {
  readonly length: number;
  private readonly steps: Step[] = [];
  private readonly smile: number;

  constructor(text: string) {
    let t = 0.05;
    const put = (shape: Shape, dt: number) => { this.steps.push({ at: t, shape }); t += dt; };
    this.steps.push({ at: 0, shape: SHUT });
    for (const c of text.toLowerCase()) {
      const code = c.codePointAt(0)! - 0xac00;
      if (code >= 0 && code < 11172) {
        const first = Math.floor(code / 588), vowel = VOWELS[Math.floor(code % 588 / 28)], last = code % 28, { syllable } = PACE;
        if (LIPS.has(first)) put(SHUT, syllable * 0.35);
        put(vowel[0], syllable * 0.45); put(vowel[1], syllable * 0.45);
        if (CLOSING.has(last)) put(SHUT, syllable * 0.5); else if (last) put([vowel[1][0] * 0.45, vowel[1][1]], syllable * 0.3);
      } else if (c === 'ㅋ' || c === 'ㅎ') { put([0.5, -0.5], 0.08); put([0.22, -0.5], 0.07); }
      else if (LATIN[c]) put(LATIN[c], PACE.syllable * 0.7);
      else if (/[mbp]/.test(c)) put(SHUT, PACE.syllable * 0.35);
      else if (/\d/.test(c)) { put(I, PACE.syllable * 0.5); put(A, PACE.syllable * 0.5); }
      else if (/[.!?…,]/.test(c)) put(SHUT, PACE.stop);
      else if (/\s/.test(c)) put([0.06, 0], PACE.gap);
    }
    this.steps.push({ at: t, shape: SHUT });
    const squeeze = Math.min(1, LONGEST / t);
    for (const s of this.steps) s.at *= squeeze;
    this.length = t * squeeze;
    this.smile = SMILING.test(text) ? 0.8 : SAD.test(text) ? -0.6 : 0;
  }

  /** 말을 시작한 지 t초 뒤의 입. 끝났으면 null */
  at(t: number): Mouth | null {
    if (t >= this.length) return null;
    let i = 0;
    while (i + 1 < this.steps.length && this.steps[i + 1].at <= t) i++;
    const { shape: [open, round] } = this.steps[i];
    return { open, round, smile: this.smile };
  }
}

export const REST: Mouth = { open: 0, round: 0, smile: 0 };
/** 병에 댄 입과, 공을 부는 입 */
export const SIP: Mouth = { open: 0.12, round: 0.9, smile: 0 }, BLOW: Mouth = { open: 0.3, round: 1, smile: 0 };
/** 구경꾼이 반응할 때의 입. t는 시작한 지 지난 시간(초) */
export const FACES: Record<Reaction, (t: number) => Mouth> = {
  laugh: t => ({ open: 0.38 + 0.24 * Math.sin(t * 17), round: -0.5, smile: 1 }),
  clap: () => ({ open: 0.25, round: -0.5, smile: 0.9 }),
  sigh: t => ({ open: t < 0.9 ? 0.3 : 0, round: t < 0.9 ? 0.6 : 0, smile: -0.7 }),
  wow: () => ({ open: 0.75, round: 0.5, smile: 0.3 }),
  hush: t => ({ open: 0.06 + 0.05 * Math.sin(t * 2), round: 0.25, smile: -0.1 }),
  gasp: () => ({ open: 0.6, round: 0.8, smile: -0.1 }),
  win: t => ({ open: 0.55 + 0.35 * Math.sin(t * 8), round: -0.2, smile: 1 }),
  party: t => ({ open: 0.5 + 0.3 * Math.sin(t * 9), round: -0.2, smile: 0.9 }),
};
/** 세러머니를 하는 동안은 웃고, 기합(shouts, 초)에는 크게 벌린다 */
export const cheer = (t: number, shouts: readonly number[]): Mouth => shouts.some(s => t > s - 0.05 && t < s + 0.5) ? { open: 1, round: 0, smile: 0.3 } : { open: 0.15, round: -0.4, smile: 0.9 };

/** 입이 모양을 따라가는 빠르기. 글자마다 뚝뚝 끊기지 않고 이어진다 */
export function follow(now: Mouth, goal: Mouth, dt: number): void {
  const quick = 1 - Math.exp(-dt * 24), slow = 1 - Math.exp(-dt * 7);
  now.open += (goal.open - now.open) * quick;
  now.round += (goal.round - now.round) * quick;
  now.smile += (goal.smile - now.smile) * slow;
}
