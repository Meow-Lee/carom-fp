import type { Point } from '../../shared/physics/ball.ts';
import type { Table } from '../../shared/physics/constants.ts';
import { around } from './bridge.ts';

/** 테이블을 둘러 여러 자리를 차례로 지나는 길 */
export class Route {
  private readonly legs: { from: Point; to: Point; length: number }[] = [];
  private readonly table: Table;
  private readonly pace: number;
  private walked = 0;

  /** stops는 지금 자리부터 지날 곳들, pace는 속도(m/s) */
  constructor(stops: readonly Point[], table: Table, pace: number) {
    this.table = table;
    this.pace = pace;
    for (let i = 1; i < stops.length; i++) {
      const from = stops[i - 1], to = stops[i];
      let length = 0;
      for (let n = 1, a = from; n <= 24; n++) { const b = around(from, to, n / 24, table); length += Math.hypot(b.x - a.x, b.y - a.y); a = b; }
      this.legs.push({ from, to, length: Math.max(1e-6, length) });
    }
  }

  get done(): boolean { return this.legs.length === 0; }

  /** dt초만큼 걸은 자리 */
  step(dt: number): Point {
    this.walked += this.pace * dt;
    const { from, to, length } = this.legs[0];
    if (this.walked < length) return around(from, to, this.walked / length, this.table);
    this.walked -= length;
    this.legs.shift();
    return to;
  }
}
