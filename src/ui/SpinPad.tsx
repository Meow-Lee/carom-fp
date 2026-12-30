import { useRef, useState } from 'react';
import type { PointerEvent } from 'react';
import { CUE } from '../../shared/physics/constants.ts';
import type { Game } from '../game/game.ts';

const VIEW = 1.05;
/** 그림에서 민 거리의 몇 배만큼 당점이 움직이는지. 1보다 작으면 세밀하다 */
const GAIN = 0.62;
/** 이만큼(px) 움직이기 전에는 누른 것으로 본다. 두 번 누를 때 손이 떨려도 당점이 바뀌지 않는다 */
const STILL = 3;

/**
 * 치는 사람이 보는 공과 당점. 점선 밖은 미스큐다. game이 있으면 손가락으로 옮길 수 있다.
 * 점을 손가락 밑에 두면 가려서 보이지 않는다. 그래서 어디를 잡든 민 만큼만 옮기고, 누르는 동안 위쪽에 크게 보여 준다.
 */
export function SpinPad({ side, top, lift, game }: { side: number; top: number; lift: number; game?: Game }) {
  const tapped = useRef(-Infinity), from = useRef<{ x: number; y: number; moving: boolean } | null>(null);
  const [held, setHeld] = useState(false);
  const down = (e: PointerEvent<SVGSVGElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    if (e.timeStamp - tapped.current < 350) game!.setTip(0, 0);
    tapped.current = e.timeStamp;
    from.current = { x: e.clientX, y: e.clientY, moving: false };
    setHeld(true);
  };
  const move = (e: PointerEvent<SVGSVGElement>) => {
    const f = from.current;
    if (!f || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
    const dx = e.clientX - f.x, dy = e.clientY - f.y;
    if (!f.moving && Math.hypot(dx, dy) < STILL) return;
    const k = 2 * VIEW / e.currentTarget.getBoundingClientRect().width * GAIN;
    game!.moveTip(dx * k, -dy * k);
    from.current = { x: e.clientX, y: e.clientY, moving: true };
  };
  const up = () => { from.current = null; setHeld(false); };
  return (
    <figure className="spin">
      {held && <div className="loupe" aria-hidden="true"><Ball side={side} top={top} />{tipName(side, top).map(t => <div key={t}>{t}</div>)}</div>}
      <Ball side={side} top={top} label={`당점 좌우 ${side}, 상하 ${top}`} on={game && { onPointerDown: down, onPointerMove: move, onPointerUp: up, onPointerCancel: up }} />
      <figcaption>큐 각도 {lift}°</figcaption>
    </figure>
  );
}

type Handler = (e: PointerEvent<SVGSVGElement>) => void;
function Ball({ side, top, label, on }: { side: number; top: number; label?: string; on?: Record<'onPointerDown' | 'onPointerMove' | 'onPointerUp' | 'onPointerCancel', Handler> }) {
  return (
    <svg viewBox={`${-VIEW} ${-VIEW} ${2 * VIEW} ${2 * VIEW}`} role="img" aria-label={label} {...on}>
      <circle r="1" fill="#f3efe2" />
      <path d="M-1 0H1M0 -1V1" stroke="#0003" strokeWidth=".015" />
      <circle r={CUE.maxOffset} fill="none" stroke="#0006" strokeWidth=".02" strokeDasharray=".06 .05" />
      <circle cx={side} cy={-top} r=".19" fill="#2f6fb3" />
    </svg>
  );
}

/** 당점의 자리를 말로. 늘 두 줄이라 옮기는 동안 그림이 오르내리지 않는다 */
function tipName(side: number, top: number): [string, string] {
  const part = (v: number, plus: string, minus: string, none: string) => Math.abs(v) < 0.005 ? none : `${v > 0 ? plus : minus} ${Math.abs(v).toFixed(2)}`;
  return [part(side, '오른쪽', '왼쪽', '좌우 가운데'), part(top, '위', '아래', '상하 가운데')];
}
