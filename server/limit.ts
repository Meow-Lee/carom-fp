/** 정해진 시간(ms) 동안의 횟수를 센다. */
export class Limit {
  private readonly max: number;
  private readonly span: number;
  private readonly seen = new Map<string, { n: number; until: number }>();
  constructor(max: number, span: number) { this.max = max; this.span = span; }

  full(key: string): boolean { const s = this.seen.get(key); return !!s && s.until > Date.now() && s.n >= this.max; }

  count(key: string): void {
    const now = Date.now(), s = this.seen.get(key);
    if (s && s.until > now) { s.n++; return; }
    if (this.seen.size > 10_000) for (const [k, v] of this.seen) if (v.until <= now) this.seen.delete(k);
    this.seen.set(key, { n: 1, until: now + this.span });
  }
}
