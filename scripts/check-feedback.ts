// 의견을 이슈로 올리는 토큰이 듣는지 배포하기 전에 확인한다. 이슈는 만들지 않는다.
// 듣지 않아도 게임은 돌아가고 의견은 서버에 쌓이므로, 경고만 남기고 배포는 막지 않는다.
// 사용: FEEDBACK_TOKEN=... node scripts/check-feedback.ts
import { readFileSync } from 'node:fs';
import { askGitHub, refusal } from '../server/issues.ts';

const token = process.env.FEEDBACK_TOKEN, repo = readFileSync('wrangler.jsonc', 'utf8').match(/"FEEDBACK_REPO":\s*"([^"]+)"/)?.[1];
const warn = (why: string) => console.log(`::warning::의견이 이슈로 올라가지 않습니다. ${why} (docs/development.md의 배포 항목)`);
if (!token || !repo) warn(`${token ? 'wrangler.jsonc의 FEEDBACK_REPO' : '저장소 비밀인 FEEDBACK_TOKEN'} 값이 없습니다.`);
else if (/[^\x21-\x7e]/.test(token)) warn('FEEDBACK_TOKEN에 공백이나 줄바꿈이 섞여 있습니다. 다시 등록해 주세요.');
else try {
  // 제목이 없는 이슈는 만들어지지 않는다. 쓸 권한이 있으면 422, 없으면 그 전에 거절된다
  const res = await askGitHub(token, repo, {}), { message } = await res.json() as { message?: string };
  if (res.status === 422) console.log(`통과: ${repo}에 이슈를 쓸 수 있습니다`); else warn(`${refusal(res.status)} [${message}]`);
} catch (e) { warn(`GitHub에 물어보지 못했습니다: ${e}`); }
