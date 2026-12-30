// node:sqlite는 아직 실험 기능이라 이 파일에서만 쓴다.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { prepareDb } from './db.ts';
import type { Db, Value } from './db.ts';

export class NodeDb implements Db {
  private readonly raw: DatabaseSync;

  /** path에 ':memory:'를 주면 저장하지 않는 임시 DB를 연다. */
  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.raw = new DatabaseSync(path);
    this.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON');
    prepareDb(this);
  }

  all<T>(sql: string, ...values: Value[]): T[] { return this.raw.prepare(sql).all(...values).map(r => ({ ...r })) as T[]; }
  get<T>(sql: string, ...values: Value[]): T | undefined { return this.all<T>(sql, ...values)[0]; }
  run(sql: string, ...values: Value[]): void { this.raw.prepare(sql).run(...values); }
  exec(sql: string): void { this.raw.exec(sql); }

  transaction<T>(work: () => T): T {
    this.raw.exec('BEGIN IMMEDIATE');
    try {
      const done = work();
      this.raw.exec('COMMIT');
      return done;
    } catch (e) { this.raw.exec('ROLLBACK'); throw e; }
  }

  /** 켜 둔 채로 온전한 사본을 새 파일로 만든다. */
  copyTo(path: string): void { this.run('VACUUM INTO ?', path); }
  close(): void { this.raw.close(); }
}
