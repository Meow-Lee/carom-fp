import { createHash, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { Db } from './db.ts';

export interface Player { id: number; nick: string }

/** 0과 1에 헷갈리는 O, I, L과 U를 뺀 32자 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 추측할 수 없는 무작위 글자. 한 글자가 5비트다. */
export function randomText(length: number): string {
  return Array.from(randomBytes(length), b => ALPHABET[b & 31]).join('');
}

// 토큰은 130비트 무작위 값이라 느린 비밀번호용 해시가 필요 없다
const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');

/**
 * 비밀번호 해시의 비용. 클수록 훔친 DB에서 비밀번호를 알아내기 어렵지만 서버가 오래 멈춘다.
 * 무료 서버의 계산 시간에 맞춰 낮게 잡았다. 해시마다 함께 적어 두므로 나중에 올려도 예전 비밀번호를 확인할 수 있다.
 */
const COST = 4096;
// 같은 한글이라도 기기마다 글자를 나누는 방식이 달라 하나로 맞춘다
const stretch = (password: string, salt: Buffer, cost: number) => scryptSync(password.normalize('NFC'), salt, 32, { N: cost, r: 8, p: 1 });

function hashPassword(password: string): string {
  const salt = randomBytes(16);
  return [COST, salt.toString('base64'), stretch(password, salt, COST).toString('base64')].join('$');
}

function matches(password: string, saved: string): boolean {
  const [cost, salt, hash] = saved.split('$');
  return timingSafeEqual(stretch(password, Buffer.from(salt, 'base64'), Number(cost)), Buffer.from(hash, 'base64'));
}

/** 닉네임을 다듬는다. 쓸 수 없으면 null */
export function cleanNick(raw: string): string | null {
  const nick = raw.normalize('NFC').trim();
  return /^[\p{L}\p{N}_-]{2,12}$/u.test(nick) ? nick : null;
}

const RESERVED = ['admin', '관리자', '운영자'];

/** 게임을 만든 사람으로 오해할 수 있어 아무도 쓸 수 없는 닉네임인지 */
export const isReserved = (nick: string) => RESERVED.includes(nick.normalize('NFKC').toLowerCase().replace(/[_-]/g, ''));

/** 한 사람이 접속해 둘 수 있는 기기의 수. 넘으면 오래 쓰지 않은 것부터 끊는다 */
export const MAX_SESSIONS = 10;

export class Players {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  /** 새 플레이어를 만든다. 이미 있는 닉네임이면 null */
  register(nick: string, password: string): Player | null {
    return this.db.get<Player>('INSERT INTO players (nick, nick_key, password, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (nick_key) DO NOTHING RETURNING id, nick',
      nick, nick.toLowerCase(), hashPassword(password), Date.now()) ?? null;
  }

  has(nick: string): boolean { return !!this.db.get('SELECT 1 FROM players WHERE nick_key = ?', nick.toLowerCase()); }

  /** 비밀번호가 맞으면 그 플레이어 */
  check(nick: string, password: string): Player | null {
    const p = this.db.get<Player & { password: string }>('SELECT id, nick, password FROM players WHERE nick_key = ?', nick.toLowerCase());
    return p && matches(password, p.password) ? { id: p.id, nick: p.nick } : null;
  }

  /** 닉네임을 바꾼다. 전적과 비밀번호는 그대로다. 남이 쓰는 닉네임이면 null */
  rename(id: number, nick: string): Player | null {
    return this.db.get<Player>('UPDATE OR IGNORE players SET nick = ?, nick_key = ? WHERE id = ? RETURNING id, nick', nick, nick.toLowerCase(), id) ?? null;
  }

  /** 비밀번호 없이 다시 들어올 때 쓸 토큰을 만든다. 이때만 알 수 있고 서버에는 해시만 남는다. */
  open(id: number, now = Date.now()): string {
    const token = randomText(26);
    this.db.run('INSERT INTO sessions (token_hash, player_id, used_at) VALUES (?, ?, ?)', hashToken(token), id, now);
    this.db.run('DELETE FROM sessions WHERE player_id = ? AND token_hash NOT IN (SELECT token_hash FROM sessions WHERE player_id = ? ORDER BY used_at DESC, rowid DESC LIMIT ?)', id, id, MAX_SESSIONS);
    return token;
  }

  find(token: string, now = Date.now()): Player | null {
    const hash = hashToken(token), p = this.db.get<Player>('SELECT p.id, p.nick FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?', hash);
    if (p) this.db.run('UPDATE sessions SET used_at = ? WHERE token_hash = ?', now, hash);
    return p ?? null;
  }

  close(token: string): void { this.db.run('DELETE FROM sessions WHERE token_hash = ?', hashToken(token)); }

  /** 비밀번호를 바꾸고 token 말고 다른 기기의 접속을 모두 끊는다. */
  setPassword(id: number, password: string, token: string): void {
    const hash = hashPassword(password);
    this.db.transaction(() => {
      this.db.run('UPDATE players SET password = ? WHERE id = ?', hash, id);
      this.db.run('DELETE FROM sessions WHERE player_id = ? AND token_hash <> ?', id, hashToken(token));
    });
  }
}
