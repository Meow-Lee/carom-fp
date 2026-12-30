/** 의견 하나의 길이와, 주소 하나에서 한 시간에 보낼 수 있는 수 */
export const FEEDBACK = { length: 500, perHour: 5 };

/** 줄바꿈은 두고 보이지 않는 글자를 빼고 길이를 줄인다. 남는 말이 없으면 null */
export function cleanFeedback(raw: string): string | null {
  const text = raw.replace(/\r\n?/g, '\n').replace(/(?![\n\u200D])[\p{Cc}\p{Cf}\p{Cs}\p{Co}]/gu, '').replace(/\n{3,}/g, '\n\n').trim();
  return /[^\s\u200D]/u.test(text) ? [...text].slice(0, FEEDBACK.length).join('').trimEnd() : null;
}
