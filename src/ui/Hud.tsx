import { CUE } from '../../shared/physics/constants.ts';
import { isDance } from '../../shared/protocol.ts';
import { useSyncExternalStore } from 'react';
import type { Game, View } from '../game/game.ts';
import type { Net, NetView } from '../game/net.ts';
import { Feed } from './Chat.tsx';
import { praise } from '../game/feat.ts';
import { PATH_COLOR, paces } from '../game/forecast.ts';
import { answers, away, gone, SOON, Standing } from './Online.tsx';
import { Result, Scoreboard } from './Scoreboard.tsx';
import { SpinPad } from './SpinPad.tsx';
import { BODY, other, Touch } from './Touch.tsx';
import { TOUCH } from '../game/touch.ts';

const WATCHING = '세러머니가 끝나면 내 시점으로 돌아갑니다';
/** 쿠션을 많이 돌수록 큰 글자로 알린다 */
const grade = (cushions: number) => Math.min(3, cushions - 2);

/** 예상 경로의 색이 저마다 얼마나 세게 칠 때의 길인지 알려 준다 */
function Paces({ pace }: { pace: number }) {
  const { weak, strong } = paces(pace);
  return <span className="paces">예상 경로 <b style={{ color: PATH_COLOR.weak }}>● 약하게 {weak.toFixed(1)}</b> <b style={{ color: PATH_COLOR.strong }}>● 세게 {strong.toFixed(1)}</b>{'\u00a0'}m/s</span>;
}

/** 혼자 칠 때만 되돌릴 수 있다 */
const undoHint = (v: View) => v.canUndo ? '  ·  Z 되돌리기  ·  R 처음 배치' : '';

/** 버튼이 보이므로 키 이름 없이 알려 준다. */
function touchHint(v: View, n: NetView): string {
  if (isDance(v.act)) return '세러머니 중. 추면서 걷고 뛸 수 있습니다';
  if (v.watching) return WATCHING;
  if (v.board) return '';
  if (v.act === 'beer') return '마시는 중';
  if (v.act === 'chalk') return '초크칠하는 중';
  if (v.match && v.match.winner !== null) {
    if (!v.online || !n.room) return '';
    if (n.closed) return gone(n.room);
    const { asked, silent } = answers(n.room);
    return n.room.rematch[v.you] ? `${silent} 님의 답을 기다리는 중` : asked ? `${asked} 님이 다시 하자고 합니다` : '';
  }
  if (v.waiting) return '서버의 판정을 기다리는 중';
  if (v.moving) return v.miscue ? '삑사리!' : '';
  if (v.match?.players[v.you].gone) return `구경하는 중입니다. ${v.match.players[v.match.turn].name} 님 차례`;
  if (v.match && v.match.turn !== v.you) return v.online ? `${v.match.players[v.match.turn].name} 님이 칠 차례입니다` : 'AI가 칠 차례입니다';
  if (v.going) return '';
  if (v.mode === 'walk') return `${v.match?.ball === 1 ? '노란 공' : '흰 공'}을 칠 차례입니다`;
  return `${v.stroke ? '위로 밀면 칩니다. 떼면 그만둡니다' : v.above ? '테이블을 누르거나 밀어 겨냥하세요' : '화면을 밀어 겨냥하고, 오른쪽에서 당겼다가 밀어 치세요'}`;
}

/** 줄은 항목 사이에서만 바뀌게 한다 */
const whole = (text: string) => text.split('\n').map(line => line.split('  ·  ').map(s => s.replaceAll(' ', '\u00a0')).join('  ·  ')).join('\n');

function hint(v: View, n: NetView): string {
  if (isDance(v.act)) return '세러머니 중  ·  WASD 걷기  ·  Space 점프';
  if (v.watching) return WATCHING;
  if (v.board) return 'Tab이나 움직이면 내 시점으로 돌아갑니다';
  if (v.canTaunt) return `T 세러머니  ·  ${hintFor(v, n)}`;
  return hintFor(v, n);
}

function hintFor(v: View, n: NetView): string {
  if (v.act === 'beer') return '마시는 중';
  if (v.fridge && v.match?.winner == null) return v.thirst ? `${v.thirst}번 더 친 뒤에 다시 마실 수 있습니다` : '1 맥주 마시기';
  if (v.online && v.match && n.room) {
    if (v.match.winner !== null) {
      if (n.closed) return `${gone(n.room)}  ·  Esc 메뉴`;
      const { asked, silent } = answers(n.room);
      if (n.room.rematch[v.you]) return `${silent} 님의 답을 기다리는 중  ·  Esc 메뉴`;
      return `${asked ? `${asked} 님이 다시 하자고 합니다  ·  ` : ''}R 다시 대결  ·  Esc 메뉴`;
    }
    if (v.waiting) return '서버의 판정을 기다리는 중';
    if (v.match.players[v.you].gone) return `구경하는 중입니다. ${v.match.players[v.match.turn].name} 님 차례  ·  Esc 메뉴`;
    if (!v.moving && v.match.turn !== v.you) return `${v.match.players[v.match.turn].name} 님이 칠 차례입니다  ·  Q 초크칠`;
  }
  if (v.match && v.match.winner !== null) return 'R 다시 대결  ·  Esc 메뉴';
  if (v.miscue && v.moving) return '삑사리!  ·  Q 초크칠';
  if (v.match && !v.moving && v.match.turn !== v.you) return 'AI가 칠 차례입니다  ·  Q 초크칠';
  if (v.moving) return '공이 멈추면 다음 샷을 칠 수 있습니다  ·  Q 초크칠';
  if (v.mode === 'walk') {
    const ball = v.match?.ball === 1 ? '노란 공' : '흰 공';
    return `${v.near ? 'E 엎드리기' : `${ball} 가까이 걸어가세요`}  ·  Q 초크칠  ·  Tab 점수판  ·  ${v.above ? '2 내 시점으로' : '2 위에서 보기'}${undoHint(v)}`;
  }
  if (v.stroke === 'practice') return '연습 스트로크';
  if (v.stroke) return '당겼다가 앞으로 밀어 치세요';
  return `왼쪽 버튼을 누른 채 당겼다 밀기  ·  WASD 당점${v.opening ? '  ·  B 다른 빨간 공 겨냥' : ''}  ·  X ${other(v)}${v.nextBody ? `  ·  V ${BODY[v.nextBody]}` : ''}  ·  E 일어나기\n${v.above ? '2 내 시점으로' : 'Space 누른 채 둘러보기  ·  2 위에서 보기'}${v.online ? '' : `  ·  G 예상 경로 ${v.pace === null ? '보기' : '감추기'}`}${undoHint(v)}`;
}

export function Hud({ view, net, game }: { view: View; net: Net; game: Game }) {
  const n = useSyncExternalStore(net.subscribe, net.getView);
  const missing = view.online && n.room ? away(n.room) : '';
  const { match, call } = view, over = match !== null && match.winner !== null;
  const speed = view.stroke ? view.strokeSpeed : view.lastSpeed;
  return (
    <div className="hud">
      {TOUCH && <Touch game={game} view={view} n={n} />}
      {view.mode === 'walk' && !over && !TOUCH && !view.board && !view.above && !view.watching && !isDance(view.act) && <i className="dot" />}
      {match && !over && !view.board && <Scoreboard match={match} />}
      {over && !isDance(view.act) && <Result match={match} ending={view.online ? n.room?.ending : null}>{view.online && n.room && <Standing room={n.room} />}</Result>}
      {!over && view.online && (n.status !== 'open' || missing || n.maintenance) && (
        <p className="alert" role="alert">{n.status !== 'open' ? '서버와 연결이 끊겼습니다. 다시 연결하는 중입니다.' : missing ? `${missing} 님의 연결이 끊겨 기다리는 중입니다.` : SOON}</p>
      )}
      {view.clock !== null && <p className={`clock ${view.clock <= 10 ? 'hurry' : ''}`}>{view.clock}{view.paused && <small>멈춤</small>}</p>}
      {view.notice && <p className="event" role="status">{view.notice}</p>}
      {call && !over && !view.moving && !view.notice && !view.board && !isDance(view.act) && (
        <div className={`call ${call.tone}`} role="status">
          {call.text}
          {match && <small>{view.finishing ? `${match.players[match.turn].name}: 3쿠션으로 마무리하세요` : `${!view.online && match.turn === view.you ? '내' : match.players[match.turn].name} 차례`}</small>}
        </div>
      )}
      {view.feat && <p key={view.feat.t} className={`feat g${grade(view.feat.cushions)}`} role="status"><b>{view.feat.cushions}쿠션!</b><span>{praise(view.feat.cushions)}</span></p>}
      <p className={view.mode !== 'stance' ? 'hint' : view.above ? 'hint above' : TOUCH ? 'hint' : 'hint aside'}>{TOUCH ? touchHint(view, n) : whole(hint(view, n))}{view.pace !== null && <Paces pace={view.pace} />}</p>
      {view.online && <Feed net={net} n={n} typing={view.typing} done={() => game.setTyping(false)} />}
      {view.stats && <p className="stats">{view.stats}</p>}
      <div className="corner">
        <div className="info">
          {speed !== null && !view.board && (
            <div className="speed">
              <span>{view.stroke ? '큐 속도' : '방금 샷'} {speed.toFixed(1)} m/s</span>
              <meter min={0} max={CUE.maxSpeed} value={speed} />
            </div>
          )}
          {!over && view.drunk > 0 && <span className="drunk">취기 {view.drunk}초</span>}
        </div>
        {view.mode === 'stance' && <SpinPad side={view.side} top={view.top} lift={view.lift} game={TOUCH ? game : undefined} />}
      </div>
    </div>
  );
}
