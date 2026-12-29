import { CUE } from '../../shared/physics/constants.ts';

/** 마우스가 1px 움직일 때 큐가 움직이는 거리(m) */
const METERS_PER_PIXEL = 0.0006;
const REST = 0.04, NEAREST = 0.008, FURTHEST = 0.32;
/** 이만큼은 당겨야 칠 수 있다. 버튼을 누르다 실수로 치는 것을 막는다. */
const ARM = 0.07;
/** 속도를 재는 시간(ms) */
const WINDOW = 40;

/** 마우스를 당겼다 미는 움직임을 큐의 위치와 속도로 바꾼다. */
export class Stroke {
  /** 팁과 공 사이의 거리(m) */
  gap = REST;
  /** shoot: 닿으면 친다. practice: 닿기 직전에 멈춘다. */
  kind: 'shoot' | 'practice' | null = null;
  /** 지금 큐가 앞으로 나가는 속도(m/s) */
  speed = 0;
  private armed = false;
  private samples: { t: number; gap: number }[] = [];

  begin(kind: 'shoot' | 'practice', t: number): void {
    this.kind = kind;
    this.armed = false;
    this.samples = [{ t, gap: this.gap }];
  }

  end(): void {
    this.kind = null;
    this.gap = REST;
    this.speed = 0;
  }

  /** dy는 마우스 세로 이동(당기면 +). 공에 닿으면 큐 속도를 돌려준다. */
  move(dy: number, t: number, sensitivity: number): number | null {
    if (!this.kind) return null;
    const next = this.gap + dy * METERS_PER_PIXEL * sensitivity;
    this.speed = this.measure(next, t);
    if (next <= 0 && this.kind === 'shoot' && this.armed) {
      const speed = Math.min(CUE.maxSpeed, Math.max(0.1, this.speed));
      this.end();
      return speed;
    }
    const nearest = this.kind === 'shoot' && this.armed ? 0 : NEAREST;
    this.gap = Math.min(FURTHEST, Math.max(nearest, next));
    if (this.gap >= ARM) this.armed = true;
    this.samples.push({ t, gap: this.gap });
    return null;
  }

  private measure(gap: number, t: number): number {
    const last = this.samples[this.samples.length - 1];
    this.samples = this.samples.filter(s => t - s.t <= WINDOW);
    // 멈췄다가 한 번에 민 경우: 한 화면(16ms) 동안의 움직임으로 본다
    if (!this.samples.length) return Math.max(0, (last.gap - gap) / 0.016);
    // 당기던 구간은 빼고, 가장 뒤에 있던 때부터 잰다
    const from = this.samples.reduce((a, b) => b.gap >= a.gap ? b : a);
    return Math.max(0, (from.gap - gap) / (Math.max(8, t - from.t) / 1000));
  }
}
