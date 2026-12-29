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
const hash = (code: string) => createHash('sha256').update(plain(code)).digest('hex');
const newCode = () => randomText(20).replace(/(.{4})(?=.)/g, '$1-');

/** 닉네임을 다듬는다. 쓸 수 없으면 null */
export function cleanNick(raw: string): string | null {
  const nick = raw.normalize('NFC').trim();
  return /^[\p{L}\p{N}_-]{2,12}$/u.test(nick) ? nick : null;
}

export class Players {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  /** 새 플레이어를 만든다. 복구 코드는 이때만 알 수 있고 서버에는 해시만 남는다. 이미 있는 닉네임이면 null */
  register(nick: string): { player: Player; code: string } | null {
    const code = newCode();
    const made = this.db.get<{ id: number }>('INSERT INTO players (nick, nick_key, code_hash, created_at) VALUES (?, ?, ?, ?) ON CONFLICT (nick_key) DO NOTHING RETURNING id',
      nick, nick.toLowerCase(), hash(code), Date.now());
    return made ? { player: { id: made.id, nick }, code } : null;
  }

  find(code: string): Player | null {
    return this.db.get<Player>('SELECT id, nick FROM players WHERE code_hash = ?', hash(code)) ?? null;
  }

  /** 새 코드를 발급한다. 예전 코드는 바로 쓸 수 없게 된다. */
  reissue(id: number): string {
    const code = newCode();
    this.db.run('UPDATE players SET code_hash = ? WHERE id = ?', hash(code), id);
    return code;
  }
}
