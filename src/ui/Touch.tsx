import { useRef } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import type { Game, View } from '../game/game.ts';
import type { NetView } from '../game/net.ts';

/** 휴대폰에서 마우스와 키보드를 대신한다. 지금 할 수 있는 버튼만 보여 준다. */
export function Touch({ game, view, n }: { game: Game; view: View; n: NetView }) {
  const { match } = view, over = match !== null && match.winner !== null, walking = view.mode === 'walk' && !view.act && !view.going;
  const rematch = over && (!view.online || (!n.closed && !n.room?.rematch[view.you]));
  return (
    <>
      <Swipe game={game} />
      <button type="button" className="open" onClick={() => game.pause()}>메뉴</button>
      {!view.typing && (
        <div className="pads">
          {rematch && <Pad main act={() => game.again()}>다시 대결</Pad>}
          {walking && view.ready && <Pad main act={() => game.goHit()}>치러 가기</Pad>}
          {view.canTaunt && <Pad main act={() => game.taunt()}>세러머니</Pad>}
          {view.mode === 'stance' && !view.moving && (
            <>
              <Nudge game={game} way={-1} label="왼쪽으로 조금">◀</Nudge>
              <Nudge game={game} way={1} label="오른쪽으로 조금">▶</Nudge>
              <Pad act={() => game.rise()}>일어나기</Pad>
            </>
          )}
          {walking && !over && <Pad act={() => game.chalkUp()}>초크칠</Pad>}
          {walking && view.thirsty && <Pad act={() => game.goDrink()}>맥주</Pad>}
          {view.online && !n.closed && <Pad act={() => game.setTyping(true)}>채팅</Pad>}
          {!match && !view.stroke && (
            <>
              {view.canUndo && <Pad act={() => game.takeBack()}>되돌리기</Pad>}
              {walking && <Pad act={() => game.restart()}>처음 배치</Pad>}
              <Pad act={() => game.change({ guide: !view.settings.guide })}>{view.settings.guide ? '조준선 끄기' : '조준선'}</Pad>
            </>
          )}
        </div>
      )}
      {view.mode === 'stance' && !view.moving && <Cue game={game} />}
      <div className="turn" role="alert">
        <b>휴대폰을 가로로 돌려 주세요</b>
        <button type="button" onClick={() => game.pause()}>메뉴</button>
      </div>
    </>
  );
}

function Pad({ act, main, children }: { act: () => void; main?: boolean; children: ReactNode }) {
  return <button type="button" className={main ? 'main' : ''} onClick={act}>{children}</button>;
}

function Nudge({ game, way, label, children }: { game: Game; way: number; label: string; children: ReactNode }) {
  const stop = () => game.nudge(0);
  return <button type="button" aria-label={label} onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); game.nudge(way); }} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}>{children}</button>;
}

/** 화면 전체. 밀어서 둘러보거나 겨냥한다. */
function Swipe({ game }: { game: Game }) {
  const last = useRef<{ id: number; x: number; y: number; t: number } | null>(null);
  const down = (e: PointerEvent) => {
    if (last.current) return; // 먼저 댄 손가락만 따라간다
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const move = (e: PointerEvent) => {
    const p = last.current;
    if (p?.id !== e.pointerId) return;
    game.swipe(e.clientX - p.x, e.clientY - p.y, e.timeStamp - p.t);
    last.current = { id: p.id, x: e.clientX, y: e.clientY, t: e.timeStamp };
  };
  const up = (e: PointerEvent) => { if (last.current?.id === e.pointerId) last.current = null; };
  return <div className="swipe" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />;
}

/** 큐 자리. 아래로 당겼다가 위로 밀면 친다. 밀지 않고 떼면 그만둔다. */
function Cue({ game }: { game: Game }) {
  const last = useRef<{ id: number; y: number; from: number } | null>(null), grip = useRef<HTMLElement>(null);
  const show = (dy: number) => { if (grip.current) grip.current.style.transform = `translateY(${dy}px)`; };
  const down = (e: PointerEvent) => {
    if (last.current) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    last.current = { id: e.pointerId, y: e.clientY, from: e.clientY };
    game.cueDown(e.timeStamp);
  };
  const move = (e: PointerEvent) => {
    const p = last.current;
    if (p?.id !== e.pointerId) return;
    // 한 화면 사이의 움직임까지 모두 써야 미는 속도가 정확하다
    const { height } = e.currentTarget.getBoundingClientRect(), all = e.nativeEvent.getCoalescedEvents?.() ?? [];
    for (const { clientY, timeStamp } of all.length ? all : [e.nativeEvent]) { game.cueMove(clientY - p.y, height, timeStamp); p.y = clientY; }
    show(p.y - p.from);
  };
  const up = (e: PointerEvent) => {
    if (last.current?.id !== e.pointerId) return;
    last.current = null;
    show(0);
    game.cueUp();
  };
  return (
    <div className="cue" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
      <i ref={grip} />
      <span>당겼다가<br />밀어 치기</span>
    </div>
  );
}
