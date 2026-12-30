export type Value = string | number | null;

/** 서버가 쓰는 DB의 전부. Node(db-node.ts)와 Cloudflare(worker/db.ts)가 각각 만든다. */
export interface Db {
  all<T>(sql: string, ...values: Value[]): T[];
  get<T>(sql: string, ...values: Value[]): T | undefined;
  run(sql: string, ...values: Value[]): void;
  /** 값이 없는 문장 여러 개를 차례로 실행한다. */
  exec(sql: string): void;
  /** 도중에 오류가 나면 모두 되돌린다. */
  transaction<T>(work: () => T): T;
}

/** 테이블의 모양이 예전 것과 맞지 않게 바뀌면 올리고, prepareDb에 옮기는 방법을 적는다. */
const DB_VERSION = 2;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS players (
  id INTEGER PRIMARY KEY,
  nick TEXT NOT NULL,
  nick_key TEXT NOT NULL UNIQUE,
  password TEXT NOT NULL, -- 비용$salt$해시
  created_at INTEGER NOT NULL
) STRICT;
-- 비밀번호를 다시 묻지 않는 기기
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players (id),
  used_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_by_player ON sessions (player_id, used_at);
-- 만든 사람에게 아직 전하지 못한 의견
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

/** 테이블을 만들고, 예전 모양이면 한 번만 새 모양으로 바꾼다. */
export function prepareDb(db: Db): void {
  db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT');
  const version = db.get<{ value: number }>("SELECT value FROM meta WHERE key = 'version'")?.value ?? 1;
  if (version >= DB_VERSION) return db.exec(SCHEMA);
  db.transaction(() => {
    // 2: 복구 코드를 비밀번호로 바꾸면서 닉네임과 전적을 새로 시작했다. 의견은 남긴다
    for (const table of ['match_players', 'matches', 'party_players', 'party_matches', 'ratings', 'players']) db.exec(`DROP TABLE IF EXISTS ${table}`);
    db.exec(SCHEMA);
    db.run("INSERT INTO meta (key, value) VALUES ('version', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", DB_VERSION);
  });
}
