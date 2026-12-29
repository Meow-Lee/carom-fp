import { useRef } from 'react';
import type { PointerEvent } from 'react';
import { CUE } from '../../shared/physics/constants.ts';

const VIEW = 1.05;

/** 치는 사람이 보는 공과 당점. 점선 밖은 미스큐다. pick이 있으면 끌어서 옮기고, 두 번 누르면 가운데로 돌아간다. */
export function SpinPad({ side, top, lift, pick }: { side: number; top: number; lift: number; pick?: (side: number, top: number) => void }) {
  const tapped = useRef(-Infinity), centered = useRef(false);
  const move = (e: PointerEvent<SVGSVGElement>) => {
    if (centered.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const r = e.currentTarget.getBoundingClientRect(), at = (v: number, from: number, size: number) => ((v - from) / size * 2 - 1) * VIEW;
    pick!(at(e.clientX, r.left, r.width), -at(e.clientY, r.top, r.height));
  };
  const down = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    centered.current = e.timeStamp - tapped.current < 350;
    tapped.current = e.timeStamp;
    if (centered.current) pick!(0, 0); else move(e);
  };
  return (
    <figure className="spin">
      <svg viewBox={`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`} role="img" aria-label={`당점 좌우 ${side}, 상하 ${top}`} {...pick && { onPointerDown: down, onPointerMove: move }}>
        <circle r="1" fill="#f3efe2" />
        <path d="M-1 0H1M0 -1V1" stroke="#0003" strokeWidth=".015" />
        <circle r={CUE.maxOffset} fill="none" stroke="#0006" strokeWidth=".02" strokeDasharray=".06 .05" />
        <circle cx={side} cy={-top} r=".19" fill="#2f6fb3" />
      </svg>
      <figcaption>큐 각도 {lift}°</figcaption>
    </figure>
  );
}
