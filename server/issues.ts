import type { Note, Post } from './feedback.ts';

const when = new Intl.DateTimeFormat('ko', { timeZone: 'Asia/Seoul', dateStyle: 'medium', timeStyle: 'short' });

/** 의견을 이슈의 제목과 본문으로 바꾼다. */
export function toIssue({ text, nick, touch, at }: Note): { title: string; body: string } {
  const [first] = text.split('\n'), letters = [...first];
  // 코드로 감싸면 @이름이 남에게 알림을 보내거나 링크와 그림이 살아나지 않는다. 본문의 `보다 길게 감싸야 도중에 끝나지 않는다
  const fence = '`'.repeat(Math.max(3, ...[...text.matchAll(/`+/g)].map(m => m[0].length + 1)));
  return {
    title: letters.length > 40 ? `${letters.slice(0, 40).join('')}…` : first,
    body: `${fence}text\n${text}\n${fence}\n\n- 닉네임: ${nick ?? '없음'}\n- 기기: ${touch ? '휴대폰' : 'PC'}\n- 보낸 때: ${when.format(at)}`,
  };
}

/** 의견을 GitHub 저장소의 이슈로 올린다. repo는 '주인/이름', token은 그 저장소의 이슈만 쓸 수 있는 토큰 */
export function toGitHub(token: string | undefined, repo: string | undefined, send: typeof fetch = (...a) => fetch(...a)): Post | null {
  if (!token || !repo) return null;
  return async note => {
    const res = await send(`https://api.github.com/repos/${repo}/issues`, {
      method: 'POST',
      headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'x-github-api-version': '2022-11-28', 'user-agent': 'carom-fp', 'content-type': 'application/json' },
      body: JSON.stringify(toIssue(note)),
      signal: AbortSignal.timeout(10_000),
    });
    await res.body?.cancel();
    if (res.ok) return true;
    // 다른 의견은 보낼 수 있으므로 이것만 남겨 두고 넘어간다
    if (res.status === 422) { console.error('GitHub이 받지 않은 의견이 하나 있습니다.'); return false; }
    throw new Error(`GitHub 응답 ${res.status}${res.status === 401 ? ': FEEDBACK_TOKEN이 만료되었거나 틀렸습니다' : res.status === 403 || res.status === 404 ? ': 토큰에 이 저장소의 이슈 쓰기 권한이 있는지 확인해 주세요' : ''}`);
  };
}
