export interface Quality { scale: number; shadows: boolean }

/** 화질 단계. 뒤로 갈수록 가볍다. */
export const LEVELS: readonly Quality[] = [
  { scale: 1, shadows: true },
  { scale: 0.75, shadows: true },
  { scale: 0.6, shadows: false },
  { scale: 0.4, shadows: false },
];

/** 그래픽 카드 대신 CPU로 그리는 환경인지 이름으로 알아낸다. */
export const isSoftware = (renderer: string) => /swiftshader|basic render|llvmpipe|software|warp/i.test(renderer);

/** 화면 간격을 지켜보다가 계속 느리면 알려 준다. */
export class FrameWatch {
  private skip = 20;
  private gaps: number[] = [];
  private total = 0;

  /** 화질을 바꾼 직후에는 준비 시간이 섞이므로 몇 장을 건너뛴다. */
  reset(): void { this.skip = 20; this.gaps = []; this.total = 0; }

  /** ms는 앞 화면과의 간격. 약 1초 동안의 중간값이 24ms(초당 42장)를 넘으면 true */
  add(ms: number): boolean {
    if (ms > 1000) { this.reset(); return false; } // 다른 탭에 있다가 돌아온 경우
    if (this.skip > 0) { this.skip -= ms > 100 ? 5 : 1; return false; }
    this.gaps.push(ms);
    this.total += ms;
    if (this.gaps.length < 8 || (this.gaps.length < 60 && this.total < 1500)) return false;
    const slow = this.gaps.sort((a, b) => a - b)[this.gaps.length >> 1] > 24;
    this.gaps = []; this.total = 0;
    return slow;
  }
}
