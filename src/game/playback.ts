import { FRAME_STRIDE, FRAME_TIME } from '../../shared/physics/simulate.ts';
import type { SimEvent, SimResult } from '../../shared/physics/simulate.ts';

export interface BallView { x: number; y: number; wx: number; wy: number; wz: number }

/** 계산이 끝난 샷을 시간에 맞춰 보여 준다. */
export class Playback {
  result: SimResult;
  time = 0;
  private count: number;
  private next = 0;

  constructor(result: SimResult) {
    this.result = result;
    this.count = result.final.length;
  }

  get done(): boolean { return this.time >= this.result.duration; }

  /** 지금 시각을 유지한 채 다른 결과로 바꾼다. 두 결과는 지금까지의 궤적이 같아야 한다. */
  swap(result: SimResult): void {
    this.result = result;
    const at = result.events.findIndex(e => e.t > this.time);
    this.next = at < 0 ? result.events.length : at;
  }

  /** dt만큼 진행하고 그 사이에 일어난 충돌을 돌려준다. */
  advance(dt: number): SimEvent[] {
    this.time = Math.min(this.result.duration, this.time + dt);
    const from = this.next, { events } = this.result;
    while (this.next < events.length && events[this.next].t <= this.time) this.next++;
    return events.slice(from, this.next);
  }

  /** 공이 지금 천 위를 가는 속도(m/s). 구르는 소리에 쓴다 */
  speed(i: number): number {
    const { frames } = this.result, stride = this.count * FRAME_STRIDE, last = frames.length / stride - 1;
    const a = Math.floor(this.time / FRAME_TIME);
    if (this.done || a >= last) return 0;
    const p = a * stride + i * FRAME_STRIDE, q = p + stride;
    return Math.hypot(frames[q] - frames[p], frames[q + 1] - frames[p + 1]) / FRAME_TIME;
  }

  ball(i: number): BallView {
    const { frames } = this.result, stride = this.count * FRAME_STRIDE;
    const last = frames.length / stride - 1;
    const f = Math.min(last, this.time / FRAME_TIME), a = Math.floor(f), k = f - a;
    const p = a * stride + i * FRAME_STRIDE, q = Math.min(last, a + 1) * stride + i * FRAME_STRIDE;
    const at = (n: number) => frames[p + n] + (frames[q + n] - frames[p + n]) * k;
    return { x: at(0), y: at(1), wx: at(2), wy: at(3), wz: at(4) };
  }
}
