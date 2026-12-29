import { CUE } from '../../shared/physics/constants.ts';
import { useSyncExternalStore } from 'react';
import type { View } from '../game/game.ts';
import type { Net, NetView } from '../game/net.ts';
import { Standing } from './Online.tsx';
import { Result, Scoreboard } from './Scoreboard.tsx';
import { SpinPad } from './SpinPad.tsx';

function hint(v: View, n: NetView): string {
  if (v.act === 'haka') return '세러머니 중  ·  움직이면 그만둡니다';
  if (v.canTaunt) return `T 세러머니  ·  ${hintFor(v, n)}`;
  return hintFor(v, n);
}

function hintFor(v: View, n: NetView): string {
  if (v.act === 'soda' || v.act === 'beer') return '마시는 중';
  if (v.fridge && v.match?.winner == null) return v.thirst ? `${v.thirst}번 더 친 뒤에 다시 마실 수 있습니다` : '1 음료 마시기  ·  2 맥주 마시기 (더 회복되지만 눈앞이 흐려집니다)';
  if (v.you !== null && v.match && n.room) {
    const rival = n.room.seats[1 - v.you]?.nick ?? '상대';
    if (v.match.winner !== null) {
      if (n.closed) return `${rival} 님이 나갔습니다  ·  Esc 메뉴`;
      if (n.room.rematch[v.you]) return `${rival} 님의 답을 기다리는 중  ·  Esc 메뉴`;
      return `${n.room.rematch[1 - v.you] ? `${rival} 님이 다시 하자고 합니다  ·  ` : ''}Enter 다시 대결  ·  Esc 메뉴`;
    }
    if (v.waiting) return '서버의 판정을 기다리는 중';
    if (!v.moving && v.match.turn !== v.you) return `${rival} 님이 칠 차례입니다  ·  Q 초크칠`;
  }
  if (v.match && v.match.winner !== null) return 'Enter 다시 대결  ·  Esc 메뉴';
  if (v.miscue && v.moving) return '미스큐';
  if (v.moving) return '공이 멈추면 다음 샷을 칠 수 있습니다  ·  Q 초크칠';
  if (v.mode === 'walk') {
    const ball = v.match?.turn === 1 ? '노란 공' : '흰 공';
    return `${v.near ? 'E 엎드리기' : `${ball} 가까이 걸어가세요`}  ·  Q 초크칠`;
  }
  if (v.stroke === 'practice') return '연습 스트로크';
  if (v.stroke) return '당겼다가 앞으로 밀어 치세요';
  return '왼쪽 버튼을 누른 채 당겼다 밀기  ·  WASD 당점  ·  E 일어나기';
}

export function Hud({ view, net }: { view: View; net: Net }) {
  const n = useSyncExternalStore(net.subscribe, net.getView);
  const rival = view.you !== null ? n.room?.seats[1 - view.you] : null;
  const { match, call } = view, over = match !== null && match.winner !== null;
  const speed = view.stroke ? view.strokeSpeed : view.lastSpeed;
  return (
    <div className="hud">
      {view.mode === 'walk' && !over && <i className="dot" />}
      {match && !over && <Scoreboard match={match} />}
      {over && view.act !== 'haka' && <Result match={match} ending={view.you !== null ? n.room?.ending : null}>{view.you !== null && n.room && <Standing room={n.room} />}</Result>}
      {!over && view.you !== null && (n.status !== 'open' || (rival && !rival.connected)) && (
        <p className="alert" role="alert">{n.status !== 'open' ? '서버와 연결이 끊겼습니다. 다시 연결하는 중입니다.' : `${rival!.nick} 님의 연결이 끊겨 기다리는 중입니다.`}</p>
      )}
      {view.clock !== null && <p className={`clock ${view.clock <= 10 ? 'hurry' : ''}`}>{view.clock}{view.paused && <small>멈춤</small>}</p>}
      {view.notice && <p className="event" role="status">{view.notice}</p>}
      {call && !over && !view.moving && !view.notice && view.act !== 'haka' && (
        <div className={`call ${call.tone}`} role="status">
          {call.text}
          {match && <small>{view.finishing ? `${match.players[match.turn].name}: 3쿠션으로 마무리하세요` : `${match.players[match.turn].name} 차례`}</small>}
        </div>
      )}
      <p className="hint">{hint(view, n)}</p>
      {view.stats && <p className="stats">{view.stats}</p>}
      {view.fatigue !== null && !over && (
        <div className="body">
          <label>피로도 <meter min={0} max={100} low={30} high={65} optimum={0} value={view.fatigue} /></label>
          {view.rivalFatigue !== null && <label className="rival">상대 <meter min={0} max={100} low={30} high={65} optimum={0} value={view.rivalFatigue} /></label>}
          {view.drunk > 0 && <span>취기 {view.drunk}초</span>}
          {view.fatigue > 30 && <small>손이 떨립니다. 냉장고에서 음료를 마시세요</small>}
        </div>
      )}
      <div className="corner">
        {speed !== null && (
          <div className="speed">
            <span>{view.stroke ? '큐 속도' : '방금 샷'} {speed.toFixed(1)} m/s</span>
            <meter min={0} max={CUE.maxSpeed} value={speed} />
          </div>
        )}
        {view.mode === 'stance' && <SpinPad side={view.side} top={view.top} lift={view.lift} />}
        {view.canUndo && !view.stroke && <small>Z 되돌리기 · R 처음 배치</small>}
      </div>
    </div>
  );
}
