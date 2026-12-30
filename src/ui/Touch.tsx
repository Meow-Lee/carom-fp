import { useEffect, useRef, useSyncExternalStore } from 'react';
import type { MouseEvent, PointerEvent, ReactNode, TouchEvent } from 'react';
import { isDance } from '../../shared/protocol.ts';
import type { Game, View } from '../game/game.ts';
import type { NetView } from '../game/net.ts';
import { CAN_FILL, filled, INSTALLED, TOUCH, watchFill } from '../game/touch.ts';

/** 바꿀 자세의 이름 */
export const BODY = { stand: '서서 치기', sit: '걸터앉기', leg: '다리 걸치기' } as const;
export const other = (v: View) => v.left ? '오른손으로' : '왼손으로';

/**
 * 휴대폰에서 마우스와 키보드를 대신한다. 버튼마다 자리가 정해져 있어, 다른 버튼이 생기거나 사라져도 옮겨 다니지 않는다.
 * 서 있을 때는 오른쪽 엄지가 닿는 곳에 둥근 버튼을 모으고, 엎드리면 그 자리를 큐에 내주고 왼쪽 아래에 놓는다.
 */
export function Touch({ game, view, n }: { game: Game; view: View; n: NetView }) {
  const { match } = view, over = match !== null && match.winner !== null;
  const rematch = over && (!view.online || (!n.closed && !n.room?.rematch[view.you]));
  const stance = view.mode === 'stance', aiming = stance && !view.moving, dancing = isDance(view.act), roaming = !stance && !dancing && !over && !view.typing && !view.board;
  const last = view.online ? <Pad at={4} on={!n.closed} act={() => game.setTyping(true)}>채팅</Pad>
    : !match && <Pad at={4} on={!view.stroke} act={() => game.change({ guide: !view.settings.guide })}>{view.settings.guide ? '조준선 끄기' : '조준선'}</Pad>;
  return (
    <>
      <Swipe game={game} />
      {roaming && <Stick game={game} />}
      <button type="button" className="open" {...tap(() => game.pause())}>메뉴</button>
      <FullIcon game={game} />
      {!view.typing && aiming && (
        <div className="nudges">
          <Nudge game={game} way={-1} label="왼쪽으로 조금">◀</Nudge>
          <Nudge game={game} way={1} label="오른쪽으로 조금">▶</Nudge>
        </div>
      )}
      {!view.typing && !over && !stance && <Ring game={game} view={view} n={n} />}
      {!view.typing && (over || stance) && (
        <div className={over ? 'pads over' : 'pads stance'}>
          {over ? rematch && <Pad main at={1} act={() => game.again()}>다시 대결</Pad> : aiming && (
            <>
              <Pad up main at={1} on={view.opening} act={() => game.swapTarget()}>공 바꾸기</Pad>
              <Pad at={1} act={() => game.rise()}>일어나기</Pad>
              <Pad at={2} act={() => game.swapHand()}>{other(view)}</Pad>
              <Pad at={3} on={view.nextBody !== null} act={() => game.swapBody()}>{view.nextBody ? BODY[view.nextBody] : '자세'}</Pad>
            </>
          )}
          {over && !stance && <Pad main at={3} on={view.canTaunt} act={() => game.taunt()}>세러머니</Pad>}
          {!match && <Pad up at={3} on={view.canUndo && !view.stroke} act={() => game.takeBack()}>되돌리기</Pad>}
          {last}
        </div>
      )}
      {aiming && <Cue game={game} />}
    </>
  );
}

/** 서 있을 때 오른쪽 아래에 모인 둥근 버튼. 자리는 style.css의 .ring에 있다. */
function Ring({ game, view, n }: { game: Game; view: View; n: NetView }) {
  const { match } = view, dancing = isDance(view.act), free = !view.act && !view.going;
  // 점수판을 볼 때는 글자를 가리지 않게 닫는 버튼만 같은 자리에 남긴다
  if (view.board) return <div className="ring"><Round at="board" lit act={() => game.toggleBoard()}>닫기</Round></div>;
  return (
    <div className="ring">
      <Round at="hit" on={view.ready && !view.going && !dancing} act={() => game.hit()}>공치기</Round>
      <Round at="jump" on={view.canJump} act={() => game.jump()}>점프</Round>
      <Round at="chalk" on={!view.act} act={() => game.chalkUp()}>초크칠</Round>
      <Round at="beer" on={free && view.thirsty} act={() => game.goDrink()}>맥주</Round>
      {match ? view.canTaunt && <Round at="taunt" act={() => game.taunt()}>세러머니</Round>
        : view.canUndo && <Round at="taunt" act={() => game.takeBack()}>되돌<wbr />리기</Round>}
      {view.online ? <Round at="fourth" on={!n.closed} act={() => game.setTyping(true)}>채팅</Round>
        : !match && <Round at="fourth" lit={view.settings.guide} act={() => game.change({ guide: !view.settings.guide })}>조준선</Round>}
      <Round at="board" on={!dancing && !view.going} act={() => game.toggleBoard()}>점수판</Round>
      {!match && <Round at="reset" on={free} act={() => game.restart()}>처음<wbr />배치</Round>}
    </div>
  );
}

/** lit은 켜 둔 상태인지. 켜고 끄는 버튼에만 준다 */
function Round({ at, on = true, lit, act, children }: { at: string; on?: boolean; lit?: boolean; act: () => void; children: ReactNode }) {
  return <button type="button" className={`${at} ${lit ? 'lit' : ''}`} aria-pressed={lit} disabled={!on} {...tap(act)}>{children}</button>;
}

/** 마지막으로 버튼에서 손가락을 뗀 때(이벤트 시각, ms) */
let lifted = -Infinity;
/**
 * 누르면 할 일. 휴대폰 브라우저는 다른 손가락이 화면에 닿아 있으면 click을 보내지 않아, 걸으면서 누른 버튼이 듣지 않는다.
 * 그래서 손가락을 뗄 때 직접 한다. 뒤따라오는 click은 막고, 막을 수 없을 때는 바로 뒤에 온 것을 무시한다. click은 마우스와 키보드로 누를 때 쓴다.
 */
function tap(act: () => void) {
  return {
    onClick: (e: MouseEvent) => { if (e.timeStamp - lifted > 500) act(); },
    onTouchEnd: (e: TouchEvent<HTMLButtonElement>) => {
      if (e.currentTarget.disabled) return;
      if (e.cancelable) e.preventDefault();
      lifted = e.timeStamp;
      const { clientX, clientY } = e.changedTouches[0], r = e.currentTarget.getBoundingClientRect();
      // 버튼 밖으로 끌고 나가서 떼면 그만둔 것이다
      if (clientX >= r.left && clientX <= r.right && clientY >= r.top && clientY <= r.bottom) act();
    },
  };
}

/** 경기 화면의 작은 전체 화면 버튼 */
function FullIcon({ game }: { game: Game }) {
  const on = useSyncExternalStore(watchFill, filled);
  if (!CAN_FILL || INSTALLED) return null;
  return (
    <button type="button" className="full" aria-label={on ? '전체 화면 끄기' : '전체 화면'} {...tap(() => game.toggleFull())}>
      <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true"><path d={on ? 'M9 3v6H3M15 3v6h6M9 21v-6H3M15 21v-6h6' : 'M3 9V3h6M21 9V3h-6M3 15v6h6M21 15v6h-6'} /></svg>
    </button>
  );
}

/** 메뉴의 전체 화면 버튼. 버튼으로 켤 수 없는 브라우저에는 다른 방법을 알려 준다. */
export function FullScreen({ game }: { game: Game }) {
  const on = useSyncExternalStore(watchFill, filled);
  if (!TOUCH || INSTALLED) return null;
  if (CAN_FILL) return <button type="button" className="plain" onClick={() => game.toggleFull()}>{on ? '전체 화면 끄기' : '전체 화면'}</button>;
  return (
    <details>
      <summary>전체 화면으로 하려면</summary>
      <p className="plain">이 브라우저에서는 버튼으로 켤 수 없습니다. 아이폰은 Safari의 <b>공유</b> 버튼에서 <b>홈 화면에 추가</b>를 고른 뒤, 새로 생긴 아이콘으로 여세요. 쓰던 닉네임은 같은 비밀번호로 이어서 쓸 수 있습니다.</p>
      <p className="plain">카카오톡 같은 앱 안에서 열었다면 Chrome이나 Safari로 다시 여세요.</p>
    </details>
  );
}

/** at은 왼쪽에서 몇 번째 자리인지, up은 윗줄인지. 지금 할 수 없으면 윗줄은 자리만 비워 두고, 아랫줄은 흐리게 둔다. */
function Pad({ act, at, up, main, on = true, children }: { act: () => void; at: number; up?: boolean; main?: boolean; on?: boolean; children: ReactNode }) {
  return <button type="button" className={`p${at} ${up ? 'up' : ''} ${main ? 'main' : ''}`} disabled={!on} {...tap(act)}>{children}</button>;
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

/** 걷기 조이스틱. 민 쪽으로, 많이 밀수록 빨리 걷는다. */
function Stick({ game }: { game: Game }) {
  const id = useRef<number | null>(null), knob = useRef<HTMLElement>(null);
  // 걷다가 엎드리면 사라지므로 그때도 멈춘다
  useEffect(() => () => game.stroll(0, 0), [game]);
  const move = (e: PointerEvent) => {
    if (id.current !== e.pointerId) return;
    const r = e.currentTarget.getBoundingClientRect(), half = r.width / 2, x = (e.clientX - r.x - half) / (half * 0.7), y = (e.clientY - r.y - half) / (half * 0.7), k = 1 / Math.max(1, Math.hypot(x, y));
    if (knob.current) knob.current.style.transform = `translate(${x * k * half * 0.6}px, ${y * k * half * 0.6}px)`;
    if (Math.hypot(x, y) < 0.15) game.stroll(0, 0); else game.stroll(x * k, -y * k);
  };
  const down = (e: PointerEvent) => { if (id.current !== null) return; e.currentTarget.setPointerCapture(e.pointerId); id.current = e.pointerId; move(e); };
  const up = (e: PointerEvent) => { if (id.current !== e.pointerId) return; id.current = null; if (knob.current) knob.current.style.transform = ''; game.stroll(0, 0); };
  return <div className="stick" role="group" aria-label="걷기" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}><i ref={knob} /></div>;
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
