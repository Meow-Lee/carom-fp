import type { Note } from '../shared/feedback.ts';
import type { Db } from './db.ts';

/** 이만큼만 남기고 오래된 것부터 지운다. 저장 공간이 무한히 늘지 않게 한다 */
const KEEP = 1000;
/** 한 번에 보여 주는 수 */
const SHOWN = 100;

/** 플레이어가 보낸 의견. 주인만 읽고 지운다. */
export class Feedback {
  private readonly db: Db;
  constructor(db: Db) { this.db = db; }

  add(text: string, nick: string | null, touch: boolean, now = Date.now()): void {
    this.db.run('INSERT INTO feedback (text, nick, touch, at) VALUES (?, ?, ?, ?)', text, nick, +touch, now);
    this.db.run('DELETE FROM feedback WHERE id <= (SELECT MAX(id) FROM feedback) - ?', KEEP);
  }

  list(): Note[] {
    return this.db.all<{ id: number; text: string; nick: string | null; touch: number; at: number }>('SELECT id, text, nick, touch, at FROM feedback ORDER BY id DESC LIMIT ?', SHOWN).map(n => ({ ...n, touch: n.touch === 1 }));
  }

  remove(id: number): void { this.db.run('DELETE FROM feedback WHERE id = ?', id); }
}
