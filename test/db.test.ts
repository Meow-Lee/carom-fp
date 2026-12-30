import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { NodeDb } from '../server/db-node.ts';
import { Players } from '../server/players.ts';

/** 복구 코드를 쓰던 때의 DB에서 서로 이어진 표만 */
const OLD = `
PRAGMA foreign_keys = ON;
CREATE TABLE players (id INTEGER PRIMARY KEY, nick TEXT NOT NULL, nick_key TEXT NOT NULL UNIQUE, code_hash TEXT NOT NULL UNIQUE, created_at INTEGER NOT NULL) STRICT;
CREATE TABLE feedback (id INTEGER PRIMARY KEY AUTOINCREMENT, text TEXT NOT NULL, nick TEXT, touch INTEGER NOT NULL, at INTEGER NOT NULL) STRICT;
CREATE TABLE matches (id INTEGER PRIMARY KEY, key TEXT NOT NULL UNIQUE) STRICT;
CREATE TABLE match_players (match_id INTEGER NOT NULL REFERENCES matches (id), player_id INTEGER NOT NULL REFERENCES players (id), PRIMARY KEY (match_id, player_id)) STRICT;
CREATE TABLE ratings (player_id INTEGER NOT NULL REFERENCES players (id), kind TEXT NOT NULL, rating INTEGER NOT NULL, PRIMARY KEY (player_id, kind)) STRICT;
INSERT INTO players VALUES (1, '민수', '민수', 'x', 0);
INSERT INTO feedback (text, nick, touch, at) VALUES ('큐가 짧아요', '민수', 1, 0);
INSERT INTO matches VALUES (1, 'k');
INSERT INTO match_players VALUES (1, 1);
INSERT INTO ratings VALUES (1, 'three', 1516);
`;

it('복구 코드를 쓰던 DB를 열면 닉네임과 전적은 비우고 의견은 남긴다. 다시 열 때는 지우지 않는다', () => {
  const dir = mkdtempSync(join(tmpdir(), 'carom-db-')), path = join(dir, 'old.db');
  const count = (db: NodeDb, table: string) => db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`)!.n;
  try {
    const old = new DatabaseSync(path);
    old.exec(OLD);
    old.close();
    let db = new NodeDb(path);
    expect(['players', 'matches', 'match_players', 'ratings', 'feedback'].map(t => count(db, t))).toEqual([0, 0, 0, 0, 1]);
    expect(new Players(db).register('민수', 'pass1234')?.nick).toBe('민수');
    db.close();
    db = new NodeDb(path);
    expect([count(db, 'players'), count(db, 'feedback')]).toEqual([1, 1]);
    db.close();
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
