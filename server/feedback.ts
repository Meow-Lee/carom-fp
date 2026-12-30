import type { Db } from './db.ts';
import { Limit } from './limit.ts';

/** 전하지 못한 의견은 이만큼만 남기고 오래된 것부터 지운다. 저장 공간이 무한히 늘지 않게 한다 */
const KEEP = 1000;
/** 하루에 전하는 수. 여러 주소에서 도배해도 이슈와 알림 메일이 끝없이 쌓이지 않게 한다 */
export const PER_DAY = 200;
/** 전하지 못했을 때 다시 해 보는 간격(ms) */
export const RETRY = 600_000;

/** nick은 접속하지 않고 보냈으면 null, touch는 휴대폰에서 보냈는지 */
export interface Note { text: string; nick: string | null; touch: boolean; at: number }

/** 의견 하나를 전한다. 이 의견만 받아 주지 않으면 false, 지금 전할 수 없으면 오류 */
export type Post = (note: Note) => Promise<boolean>;

/** 플레이어가 보낸 의견. DB에 먼저 적고, 만든 사람에게 전한 뒤 지운다. */
export class Feedback {
  private readonly db: Db;
  private readonly post: Post | null;
  private readonly today = new Limit(PER_DAY, 86_400_000);
  private sending = false;
  private tried = 0;

  /** post가 없으면 DB에 쌓아 두기만 한다. */
  constructor(db: Db, post: Post | null = null) { this.db = db; this.post = post; void this.deliver(); }

  /** 돌려주는 약속은 전하기를 마친 때 끝난다. 저장은 그 전에 끝나 있다. */
  add(text: string, nick: string | null, touch: boolean, now = Date.now()): Promise<void> {
    this.db.run('INSERT INTO feedback (text, nick, touch, at) VALUES (?, ?, ?, ?)', text, nick, +touch, now);
    this.db.run('DELETE FROM feedback WHERE id <= (SELECT MAX(id) FROM feedback) - ?', KEEP);
    return this.deliver();
  }

  /** 남은 것이 있으면 이따금 다시 전한다. 자주 불러도 된다. */
  retry(): void { if (Date.now() - this.tried >= RETRY) void this.deliver(); }

  private async deliver(): Promise<void> {
    const { post } = this;
    if (!post || this.sending) return;
    this.sending = true;
    this.tried = Date.now();
    try {
      let after = 0;
      while (!this.today.full('')) {
        const n = this.db.get<{ id: number; text: string; nick: string | null; touch: number; at: number }>('SELECT id, text, nick, touch, at FROM feedback WHERE id > ? ORDER BY id LIMIT 1', after);
        if (!n) break;
        after = n.id;
        if (!await post({ text: n.text, nick: n.nick, touch: n.touch === 1, at: n.at })) continue;
        this.today.count('');
        this.db.run('DELETE FROM feedback WHERE id = ?', n.id);
      }
    } catch (e) { console.error('의견을 전하지 못했습니다. 나중에 다시 보냅니다.', e); } finally { this.sending = false; }
  }
}
