import type { Aim, Forecast } from './forecast.ts';

/** 예상 경로를 다른 스레드에 물어본다. 계산하는 동안 겨냥이 여러 번 바뀌면 마지막 것만 다시 묻는다. */
export class Forecaster {
  /** 가장 최근의 답. 물은 적이 없거나 겨냥을 그만뒀으면 null */
  result: Forecast | null = null;
  private worker: Worker | null = null;
  private asked = '';
  private next: Aim | null = null;
  private busy = false;
  private id = 0;

  ask(aim: Aim): void {
    const key = JSON.stringify(aim);
    if (key === this.asked) return;
    this.asked = key;
    this.next = aim;
    this.send();
  }

  /** 겨냥을 그만뒀다. 늦게 오는 답은 버린다. */
  clear(): void {
    if (!this.asked) return;
    this.asked = '';
    this.next = this.result = null;
    this.id++;
  }

  dispose(): void { this.worker?.terminate(); }

  private send(): void {
    if (this.busy || !this.next) return;
    this.worker ??= this.open();
    this.busy = true;
    this.worker.postMessage({ id: this.id, aim: this.next });
    this.next = null;
  }

  private open(): Worker {
    const worker = new Worker(new URL('./forecast.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, dots, marks } }: MessageEvent<Forecast & { id: number }>) => {
      this.busy = false;
      if (id === this.id) this.result = { dots, marks };
      this.send();
    };
    return worker;
  }
}
