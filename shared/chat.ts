/** 온라인 채팅의 한도. 브라우저도 같은 값으로 미리 막아 쓰던 말을 잃지 않게 한다. */
export const CHAT = { length: 100, burst: 5, span: 5000, keep: 30 };
/** 누가 한 말인지는 닉네임으로 가린다. 다시 대결하면 자리가 바뀌기 때문이다. */
export interface ChatLine { nick: string; text: string }

/** 줄바꿈과 보이지 않는 글자를 빼고 길이를 줄인다. 남는 말이 없으면 null. U+200D는 이모지를 잇는 글자라 남긴다. */
export function cleanChat(raw: string): string | null {
  const text = raw.replace(/\s+/gu, ' ').replace(/(?!\u200D)[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '').trim();
  return /[^\s\u200D]/u.test(text) ? [...text].slice(0, CHAT.length).join('').trimEnd() : null;
}

/** 최근에 말한 때(ms)를 보고 더 말해도 되면 적어 둔다. */
export function maySpeak(spoken: number[], now: number): boolean {
  while (spoken.length && now - spoken[0] >= CHAT.span) spoken.shift();
  if (spoken.length >= CHAT.burst) return false;
  spoken.push(now);
  return true;
}
