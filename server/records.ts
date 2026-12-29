import type { Db } from './db.ts';
import type { Ending, RoomOptions } from '../shared/protocol.ts';
import { RANKED, RATING, ratingChange } from '../shared/records.ts';
import type { MatchRow, Outcome, Party, PartyRow, Profile, Ranking, RankRow, RatingResult, Standing, Tally, Totals, Versus } from '../shared/records.ts';
import { ranks } from '../shared/rules/match.ts';
import type { Match } from '../shared/rules/match.ts';
import type { GameKind } from '../shared/setups.ts';

export interface Finished {
  /** 경기마다 다른 값. 같은 경기를 두 번 저장하지 않게 한다. */
  key: string;
  options: RoomOptions;
  /** 친 순서대로 */
  players: number[];
  match: Match;
  ending: Ending;
  startedAt: number;
}

const RECENT = 20, RIVALS = 50, PARTIES = 10;
const DAY = 86_400_000, KOREA = 9 * 3_600_000;
/** 한국 시각으로 오늘이 시작된 때 */
export const dayStart = (now: number) => Math.floor((now + KOREA) / DAY) * DAY - KOREA;

const TALLY = `COALESCE(SUM(p.result = 'win'), 0) AS wins, COALESCE(SUM(p.result = 'loss'), 0) AS losses, COALESCE(SUM(p.result = 'draw'), 0) AS draws`;
const TOTALS = `${TALLY}, COALESCE(SUM(p.score), 0) AS score, COALESCE(SUM(p.innings), 0) AS innings, COALESCE(MAX(p.high_run), 0) AS highRun`;
const ROW = `
  SELECT m.id, m.ended_at AS at, m.ending, m.ranked, p.result, p.change, r.nick AS rival,
    p.score, p.target, p.innings, p.high_run AS highRun, o.score AS oScore, o.target AS oTarget, o.innings AS oInnings, o.high_run AS oHighRun
  FROM match_players p JOIN matches m ON m.id = p.match_id
    JOIN match_players o ON o.match_id = m.id AND o.player_id <> p.player_id
    JOIN players r ON r.id = o.player_id
  WHERE p.player_id = ? AND m.kind = ?`;

type Raw = Record<string, any>;
const toRow = (r: Raw): MatchRow => ({
  id: r.id, at: r.at, rival: r.rival, result: r.result, ending: r.ending, ranked: r.ranked === 1, change: r.change,
  me: { score: r.score, target: r.target, innings: r.innings, highRun: r.highRun },
  other: { score: r.oScore, target: r.oTarget, innings: r.oInnings, highRun: r.oHighRun },
});

/** 온라인 경기의 결과를 저장하고 모아서 보여 준다. 합계는 저장하지 않고 조회할 때 센다. */
export class Records {
  private readonly db: Db;
  /** 순위표는 여러 사람이 자주 보므로 다음 경기가 저장될 때까지 다시 세지 않는다. */
  private readonly boards = new Map<GameKind, (RankRow & { id: number })[]>();
  constructor(db: Db) { this.db = db; }

  /** 경기 하나를 저장한다. 순위에 반영했으면 두 사람의 점수 변화를 돌려준다. */
  save(f: Finished, now = Date.now()): RatingResult | null {
    const { options: o, match } = f, { winner } = match;
    if (winner === null) return null;
    if (f.players.length > 2) { this.saveParty(f, now); return null; }
    const result = (i: 0 | 1): Outcome => winner === 'draw' ? 'draw' : winner === i ? 'win' : 'loss';
    const change = this.db.transaction(() => {
      const rated = o.ranked && this.today(f.players, o.kind, now) < RANKED.perDay;
      const before = f.players.map(id => this.rating(id, o.kind));
      const made = this.db.get<{ id: number }>(`INSERT INTO matches (key, kind, finish, miss_penalty, seconds, fatigue, intruder, ranked, ending, started_at, ended_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO NOTHING RETURNING id`,
        f.key, o.kind, +o.rules.finish, +o.rules.missPenalty, o.seconds, 0, o.ranked ? 'off' : 'on', +o.ranked, f.ending, f.startedAt, now);
      if (!made) return null;
      const gain = rated ? ratingChange(before[0], before[1], winner === 'draw' ? 0.5 : winner === 0 ? 1 : 0) : null;
      const after = before.map((r, i) => gain === null ? r : i === 0 ? r + gain : r - gain);
      for (const i of [0, 1] as const) {
        const p = match.players[i];
        this.db.run(`INSERT INTO match_players (match_id, player_id, seat, target, score, fouls, innings, high_run, result, change)
          VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, made.id, f.players[i], i, p.target, p.score, p.fouls, p.innings, p.highRun, result(i), gain === null ? null : after[i] - before[i]);
        if (gain !== null) this.db.run('INSERT INTO ratings (player_id, kind, rating) VALUES (?, ?, ?) ON CONFLICT (player_id, kind) DO UPDATE SET rating = excluded.rating', f.players[i], o.kind, after[i]);
      }
      return gain === null ? null : [[before[0], after[0]], [before[1], after[1]]] satisfies RatingResult;
    });
    if (change) this.boards.delete(o.kind);
    return change;
  }

  private saveParty(f: Finished, now: number): void {
    const { options: o, match } = f, places = ranks(match);
    this.db.transaction(() => {
      const made = this.db.get<{ id: number }>(`INSERT INTO party_matches (key, kind, finish, miss_penalty, seconds, team, ending, started_at, ended_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (key) DO NOTHING RETURNING id`,
        f.key, o.kind, +o.rules.finish, +o.rules.missPenalty, o.seconds, +o.team, f.ending, f.startedAt, now);
      if (made) match.players.forEach((p, i) => this.db.run(`INSERT INTO party_players (match_id, player_id, seat, side, place, target, score, fouls, innings, high_run)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, made.id, f.players[i], i, p.side, places[p.side], p.target, p.score, p.fouls, p.innings, p.highRun));
    });
  }

  /** 셋 이상이 한 경기의 수와 1등한 수, 최근 경기 */
  private party(id: number, kind: GameKind): Party {
    const { games, wins } = this.db.get<{ games: number; wins: number }>(`SELECT COUNT(*) AS games, COALESCE(SUM(p.place = 1), 0) AS wins
      FROM party_players p JOIN party_matches m ON m.id = p.match_id WHERE p.player_id = ? AND m.kind = ?`, id, kind)!;
    const rows = this.db.all<Raw>(`SELECT m.id, m.ended_at AS at, m.team, p.place AS mine, o.side, o.place, o.score, o.target, r.nick
      FROM (SELECT x.match_id, x.place FROM party_players x JOIN party_matches y ON y.id = x.match_id WHERE x.player_id = ? AND y.kind = ? ORDER BY x.match_id DESC LIMIT ?) p
        JOIN party_matches m ON m.id = p.match_id JOIN party_players o ON o.match_id = m.id JOIN players r ON r.id = o.player_id
      ORDER BY m.id DESC, o.seat`, id, kind, PARTIES);
    const recent: PartyRow[] = [];
    for (const r of rows) {
      if (recent.at(-1)?.id !== r.id) recent.push({ id: r.id, at: r.at, team: r.team === 1, rank: r.mine, players: [] });
      recent.at(-1)!.players.push({ nick: r.nick, side: r.side, rank: r.place, score: r.score, target: r.target });
    }
    return { games, wins, recent };
  }

  /** 오늘 두 사람의 경기 중 순위에 반영한 수 */
  private today([a, b]: number[], kind: GameKind, now: number): number {
    return this.db.get<{ n: number }>(`SELECT COUNT(*) AS n FROM match_players p JOIN matches m ON m.id = p.match_id
      JOIN match_players o ON o.match_id = m.id AND o.player_id = ?
      WHERE p.player_id = ? AND m.kind = ? AND m.ended_at >= ? AND p.change IS NOT NULL`, b, a, kind, dayStart(now))!.n;
  }

  private rating(id: number, kind: GameKind): number {
    return this.db.get<{ rating: number }>('SELECT rating FROM ratings WHERE player_id = ? AND kind = ?', id, kind)?.rating ?? RATING.start;
  }

  profile(id: number, nick: string, kind: GameKind): Profile {
    const totals = this.db.get<Totals>(`SELECT ${TOTALS} FROM match_players p JOIN matches m ON m.id = p.match_id WHERE p.player_id = ? AND m.kind = ?`, id, kind)!;
    const rivals = this.db.all<Profile['rivals'][number]>(`SELECT r.nick, ${TALLY} FROM match_players p JOIN matches m ON m.id = p.match_id
      JOIN match_players o ON o.match_id = m.id AND o.player_id <> p.player_id JOIN players r ON r.id = o.player_id
      WHERE p.player_id = ? AND m.kind = ? GROUP BY o.player_id ORDER BY COUNT(*) DESC, MAX(m.ended_at) DESC LIMIT ?`, id, kind, RIVALS);
    const recent = this.db.all<Raw>(`${ROW} ORDER BY m.id DESC LIMIT ?`, id, kind, RECENT).map(toRow);
    return { kind, nick, totals, party: this.party(id, kind), standing: this.standing(id, kind), recent, rivals };
  }

  /** 두 사람이 맞붙은 경기. 없는 닉네임이면 null */
  versus(id: number, rival: string, kind: GameKind): Versus | null {
    const other = this.db.get<{ id: number; nick: string }>('SELECT id, nick FROM players WHERE nick_key = ?', rival.toLowerCase());
    if (!other) return null;
    const matches = this.db.all<Raw>(`${ROW} AND o.player_id = ? ORDER BY m.id DESC LIMIT ?`, id, kind, other.id, RECENT).map(toRow);
    return { kind, nick: other.nick, tally: this.between(id, other.id, kind), matches };
  }

  /** a가 본 맞대결 승패 */
  between(a: number, b: number, kind: GameKind): Tally {
    return this.db.get<Tally>(`SELECT ${TALLY} FROM match_players p JOIN matches m ON m.id = p.match_id
      JOIN match_players o ON o.match_id = m.id AND o.player_id = ? WHERE p.player_id = ? AND m.kind = ?`, b, a, kind)!;
  }

  private standing(id: number, kind: GameKind): Standing {
    const { games, rivals } = this.db.get<{ games: number; rivals: number }>(`SELECT COUNT(*) AS games, COUNT(DISTINCT o.player_id) AS rivals FROM match_players p JOIN matches m ON m.id = p.match_id
      JOIN match_players o ON o.match_id = m.id AND o.player_id <> p.player_id WHERE p.player_id = ? AND m.kind = ? AND p.change IS NOT NULL`, id, kind)!;
    return { rating: this.rating(id, kind), games, rivals, rank: this.board(kind).find(r => r.id === id)?.rank ?? null };
  }

  /** 순위표에 오른 모든 사람. 승패와 에버리지는 순위에 반영된 경기만 센다. */
  private board(kind: GameKind): (RankRow & { id: number })[] {
    const kept = this.boards.get(kind);
    if (kept) return kept;
    const rows = this.db.all<RankRow & { id: number }>(`SELECT p.player_id AS id, n.nick, g.rating, ${TOTALS} FROM match_players p JOIN matches m ON m.id = p.match_id
      JOIN match_players o ON o.match_id = m.id AND o.player_id <> p.player_id
      JOIN players n ON n.id = p.player_id JOIN ratings g ON g.player_id = p.player_id AND g.kind = m.kind
      WHERE m.kind = ? AND p.change IS NOT NULL GROUP BY p.player_id HAVING COUNT(*) >= ? AND COUNT(DISTINCT o.player_id) >= ?
      ORDER BY g.rating DESC, wins DESC, p.player_id`, kind, RANKED.games, RANKED.rivals);
    // 점수가 같으면 순위도 같다
    const board: typeof rows = [];
    rows.forEach((r, i) => board.push({ ...r, rank: i > 0 && rows[i - 1].rating === r.rating ? board[i - 1].rank : i + 1 }));
    this.boards.set(kind, board);
    return board;
  }

  ranking(kind: GameKind, id: number | null): Ranking {
    return { kind, rows: this.board(kind).slice(0, RANKED.shown).map(({ id: _, ...r }) => r), mine: id === null ? null : this.standing(id, kind) };
  }
}
