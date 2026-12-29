import { mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import type { NodeDb } from './db-node.ts';

/** 남겨 두는 백업 수 */
export const KEEP = 14;
const NAME = /^carom-\d{4}-\d{2}-\d{2}\.db$/;

/** 오늘 백업이 없으면 만들고 오래된 것을 지운다. 새로 만들었으면 파일 이름을 돌려준다. */
export function backup(db: NodeDb, dir: string, now = new Date()): string | null {
  mkdirSync(dir, { recursive: true });
  const name = `carom-${now.toISOString().slice(0, 10)}.db`, old = readdirSync(dir).filter(f => NAME.test(f)).sort();
  if (old.includes(name)) return null;
  // 도중에 꺼져도 반쪽짜리 백업이 남지 않게 다 쓴 뒤에 이름을 바꾼다
  const part = join(dir, 'writing.tmp');
  rmSync(part, { force: true });
  db.copyTo(part);
  renameSync(part, join(dir, name));
  for (const f of [...old, name].sort().slice(0, -KEEP)) rmSync(join(dir, f));
  return name;
}

/** 켤 때와 그 뒤 한 시간마다 확인한다. 돌려주는 함수를 부르면 그만둔다. */
export function keepBackups(db: NodeDb, dir: string): () => void {
  const run = () => { try { const name = backup(db, dir); if (name) console.log(`DB 백업: ${name}`); } catch (e) { console.error('DB를 백업하지 못했습니다:', e); } };
  run();
  const timer = setInterval(run, 3_600_000);
  timer.unref();
  return () => clearInterval(timer);
}
