import { prepareDb } from '../server/db.ts';
import type { Db, Value } from '../server/db.ts';

/** Durable Object에 들어 있는 SQLite */
export class CloudDb implements Db {
  private readonly storage: DurableObjectStorage;
  constructor(storage: DurableObjectStorage) { this.storage = storage; prepareDb(this); }

  all<T>(sql: string, ...values: Value[]): T[] { return this.storage.sql.exec(sql, ...values).toArray() as T[]; }
  get<T>(sql: string, ...values: Value[]): T | undefined { return this.all<T>(sql, ...values)[0]; }
  run(sql: string, ...values: Value[]): void { this.all(sql, ...values); }
  exec(sql: string): void { this.storage.sql.exec(sql); }
  transaction<T>(work: () => T): T { return this.storage.transactionSync(work); }
}
