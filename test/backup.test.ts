import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { backup, KEEP } from '../server/backup.ts';
import { NodeDb } from '../server/db-node.ts';
import { Players } from '../server/players.ts';

let dir: string;
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), 'carom-backup-')); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it('하루에 한 번 백업하고 그 파일만으로 되살릴 수 있다', () => {
  const db = new NodeDb(join(dir, 'carom.db')), made = new Players(db).register('민수', 'pass1234')!, to = join(dir, 'backups');
  expect(backup(db, to, new Date('2026-12-29T01:00:00Z'))).toBe('carom-2026-12-29.db');
  expect(backup(db, to, new Date('2026-12-29T23:00:00Z'))).toBeNull();
  db.close();
  const restored = new NodeDb(join(to, 'carom-2026-12-29.db'));
  expect(new Players(restored).check('민수', 'pass1234')).toEqual(made);
  restored.close();
});

it('오래된 백업부터 지우고 다른 파일은 건드리지 않는다', () => {
  const db = new NodeDb(':memory:');
  for (let i = 0; i < KEEP + 3; i++) backup(db, dir, new Date(Date.UTC(2026, 11, 20 + i)));
  db.copyTo(join(dir, 'mine.db'));
  backup(db, dir, new Date(Date.UTC(2027, 0, 20)));
  const files = readdirSync(dir).sort();
  expect(files).toContain('mine.db');
  expect(files.filter(f => f.startsWith('carom-'))).toHaveLength(KEEP);
  expect(files).toContain('carom-2027-01-20.db');
  expect(files).not.toContain('carom-2026-12-20.db');
  db.close();
});
