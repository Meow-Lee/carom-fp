import { createHash, randomBytes } from 'node:crypto';
import type { Db } from './db.ts';

export interface Player { id: number; nick: string }

/** 0과 1에 헷갈리는 O, I, L과 U를 뺀 32자 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

/** 추측할 수 없는 무작위 글자. 한 글자가 5비트다. */
export function randomText(length: number): string {
  return Array.from(randomBytes(length), b => ALPHABET[b & 31]).join('');
}

const plain = (code: string) => code.toUpperCase().replace(/[^0-9A-Z]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
// 코드가 100비트 무작위 값이라 느린 비밀번호용 해시가 필요 없다
export const hashCode = (code: string) => createHash('sha256').update(plain(code)).digest('hex');
export const newCode = () => randomText(20).replace(/(.{4})(?=.)/g, '$1-');

/** 닉네임을 다듬는다. 쓸 수 없으면 null */
export function cleanNick(raw: string): string | null {
  const nick = raw.normalize('NFC').trim();
  return /^[\p{L}\p{N}_-]{2,12}$/u.test(nick) ? nick : null;
}

/** 의견을 받는 주인의 닉네임 */
export const OWNER = 'Admin';
const RESERVED = ['admin', '관리자', '운영자'];

/** 주인으로 오해할 수 있어 아무도 쓸 수 없는 닉네임인지 */
export const isReserved = (nick: string) => RESERVED.includes(nick.normalize('NFKC').toLowerCase().replace(/[_-]/g, ''));

export class Players {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  /** 새 플레이어를 만든다. 복구 코드는 이때만 알 수 있고 서버에는 해시만 남는다. 이미 있는 닉네임이면 null */
  register(nick: string): { player: Player; code: string } | null {
    const code = newCode();
    const made = this.db.get<{ id: number }>('INSERT INTO players (nick, nick_key, code_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (nick_key) DO NOTHING RETURNING id',
      nick, nick.toLowerCase(), hashCode(code), Date.now());
    return made ? { player: { id: made.id, nick }, code } : null;
  }

  /** 닉네임을 바꾼다. 전적과 복구 코드는 그대로다. 남이 쓰는 닉네임이면 null */
  rename(id: number, nick: string): Player | null {
    return this.db.get<Player>('UPDATE OR IGNORE players SET nick = ?, nick_key = ? WHERE id = ? RETURNING id, nick', nick, nick.toLowerCase(), id) ?? null;
  }

  /** 주인의 닉네임을 정해진 코드로만 들어올 수 있게 맡아 둔다. */
  reserveOwner(codeHash: string): number {
    return this.db.get<{ id: number }>('INSERT INTO players (nick, nick_key, code_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (nick_key) DO UPDATE SET code_hash = excluded.code_hash RETURNING id',
      OWNER, OWNER.toLowerCase(), codeHash, Date.now())!.id;
  }

  find(code: string): Player | null {
    return this.db.get<Player>('SELECT id, nick FROM players WHERE code_hash = ?', hashCode(code)) ?? null;
  }

  /** 새 코드를 발급한다. 예전 코드는 바로 쓸 수 없게 된다. */
  reissue(id: number): string {
    const code = newCode();
    this.db.run('UPDATE players SET code_hash = ? WHERE id = ?', hashCode(code), id);
    return code;
  }
}
