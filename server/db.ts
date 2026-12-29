export type Value = string | number | null;

/** 서버가 쓰는 DB의 전부. Node(db-node.ts)와 Cloudflare(worker/db.ts)가 각각 만든다. */
export interface Db {
  all<T>(sql: string, ...values: Value[]): T[];
  get<T>(sql: string, ...values: Value[]): T | undefined;
  run(sql: string, ...values: Value[]): void;
  /** 도중에 오류가 나면 모두 되돌린다. */
  transaction<T>(work: () => T): T;
}

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  nick TEXT NOT NULL,
  nick_key TEXT NOT NULL UNIQUE,
  code_hash TEXT NOT NULL UNIQUE,
  created_at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS feedback (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  text TEXT NOT NULL,
  nick TEXT,
  touch INTEGER NOT NULL,
  at INTEGER NOT NULL
) STRICT;
CREATE TABLE IF NOT EXISTS matches (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  finish INTEGER NOT NULL,
  miss_penalty INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  fatigue INTEGER NOT NULL, -- 예전에 있던 기능. 이제는 늘 0
  intruder TEXT NOT NULL,
  ranked INTEGER NOT NULL,
  ending TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
) STRICT;
-- change는 순위 점수의 변화. 순위에 반영하지 않은 경기는 NULL
CREATE TABLE IF NOT EXISTS match_players (
  match_id INTEGER NOT NULL REFERENCES matches (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  seat INTEGER NOT NULL,
  target INTEGER NOT NULL,
  score INTEGER NOT NULL,
  fouls INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  high_run INTEGER NOT NULL,
  result TEXT NOT NULL,
  change INTEGER,
  PRIMARY KEY (match_id, player_id)
) STRICT;
CREATE INDEX IF NOT EXISTS match_players_by_player ON match_players (player_id, match_id);
-- 셋 이상이 한 경기. 두 사람을 전제로 세는 위의 표와 섞이지 않게 따로 둔다
CREATE TABLE IF NOT EXISTS party_matches (
  id INTEGER PRIMARY KEY,
  key TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL,
  finish INTEGER NOT NULL,
  miss_penalty INTEGER NOT NULL,
  seconds INTEGER NOT NULL,
  team INTEGER NOT NULL,
  ending TEXT NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
) STRICT;
-- side는 편, place는 그 편의 등수
CREATE TABLE IF NOT EXISTS party_players (
  match_id INTEGER NOT NULL REFERENCES party_matches (id),
  player_id INTEGER NOT NULL REFERENCES players (id),
  seat INTEGER NOT NULL,
  side INTEGER NOT NULL,
  place INTEGER NOT NULL,
  target INTEGER NOT NULL,
  score INTEGER NOT NULL,
  fouls INTEGER NOT NULL,
  innings INTEGER NOT NULL,
  high_run INTEGER NOT NULL,
  PRIMARY KEY (match_id, player_id)
) STRICT;
CREATE INDEX IF NOT EXISTS party_players_by_player ON party_players (player_id, match_id);
CREATE TABLE IF NOT EXISTS ratings (
  player_id INTEGER NOT NULL REFERENCES players (id),
  kind TEXT NOT NULL,
  rating INTEGER NOT NULL,
  PRIMARY KEY (player_id, kind)
) STRICT;
`;
