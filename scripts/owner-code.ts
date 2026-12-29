// 받은 의견을 볼 주인(Admin)의 코드를 새로 만든다. 코드는 git에 올리지 않는 data/owner-code.txt에만 남는다.
// 사용: node scripts/owner-code.ts  → 출력된 해시를 wrangler.jsonc의 OWNER_HASH에 넣고 배포한다. 예전 코드는 그때부터 쓸 수 없다.
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { hashCode, newCode } from '../server/players.ts';

const data = join(resolve(import.meta.dirname, '..'), 'data'), code = newCode();
mkdirSync(data, { recursive: true });
writeFileSync(join(data, 'owner-code.txt'), `Admin 복구 코드: ${code}\n온라인 → 복구 코드 칸에 넣고 "이어하기"를 누르세요. 남에게 알려 주지 마세요.\n`);
console.log(`OWNER_HASH: ${hashCode(code)}\n코드는 data/owner-code.txt에 있습니다.`);
