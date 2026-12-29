import { CUE } from '../../shared/physics/constants.ts';

/** 치는 사람이 보는 공과 당점. 점선 밖은 미스큐다. */
export function SpinPad({ side, top, lift }: { side: number; top: number; lift: number }) {
  return (
    <figure className="spin">
      <svg viewBox="-1.05 -1.05 2.1 2.1" role="img" aria-label={`당점 좌우 ${side}, 상하 ${top}`}>
        <circle r="1" fill="#f3efe2" />
        <path d="M-1 0H1M0 -1V1" stroke="#0003" strokeWidth=".015" />
        <circle r={CUE.maxOffset} fill="none" stroke="#0006" strokeWidth=".02" strokeDasharray=".06 .05" />
        <circle cx={side} cy={-top} r=".19" fill="#2f6fb3" />
      </svg>
      <figcaption>큐 각도 {lift}°</figcaption>
    </figure>
  );
}
