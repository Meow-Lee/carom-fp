import { useEffect, useState, useSyncExternalStore } from 'react';
import { PASSWORD_LENGTH, RANKED_OPTIONS, SHOT_SECONDS, TARGET_RANGE } from '../../shared/protocol.ts';
import type { RoomInfo, RoomOptions, RoomState } from '../../shared/protocol.ts';
import { RANKED } from '../../shared/records.ts';
import { POINT_LABEL } from '../../shared/rules/match.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { Game, View } from '../game/game.ts';
import type { Net, NetView } from '../game/net.ts';
import { Book, signed } from './Book.tsx';
import { Talk } from './Chat.tsx';
import { Choice } from './fields.tsx';
import { BodyFields, FourRules, ModeChoice, SizeChoice } from './Menu.tsx';
import { Result, Scoreboard } from './Scoreboard.tsx';

interface Props { game: Game; net: Net; view: View; enter: () => void }

export function Online({ game, net, view, enter }: Props) {
  const n = useSyncExternalStore(net.subscribe, net.getView);
  const [book, setBook] = useState(false);
  const records = n.nick && (
    <>
      <button type="button" className="plain" onClick={() => setBook(!book)}>전적과 순위표</button>
      {book && <Book key={n.nick} net={net} start={n.room?.options.kind ?? view.settings.kind} close={() => setBook(false)} />}
    </>
  );
  const mode = <ModeChoice settings={view.settings} change={p => game.change(p)} />;
  if (n.status === 'replaced') return <>{mode}<p className="plain">다른 창에서 접속해 여기서는 멈췄습니다.</p><button type="button" onClick={() => net.takeBack()}>이 창에서 계속하기</button></>;
  if (n.room) return <><Lost n={n} /><InRoom net={net} n={n} view={view} enter={enter} />{!n.closed && <Talk net={net} n={n} />}{(!view.match || view.match.winner !== null) && records}{n.error && <p role="alert">{n.error}</p>}</>;
  if (n.maintenance) return <>{mode}<p className="plain" role="status">점검 중입니다. 끝나면 저절로 연결됩니다. AI 대전은 지금도 할 수 있습니다.</p></>;
  if (n.status !== 'open') return <>{mode}<p className="plain">{n.status === 'retry' ? '서버에 연결하지 못했습니다. 다시 시도하는 중입니다.' : '서버에 연결하는 중입니다.'}</p></>;
  return (
    <>
      {mode}
      {!n.nick ? <SignIn net={net} n={n} />
        : n.picked ? <Join game={game} net={net} view={view} room={n.picked} />
          : <Lounge game={game} net={net} view={view} n={n} />}
      {n.error && <p role="alert">{n.error}</p>}
      {records}
    </>
  );
}

/** 방에 있는 사람에게 보이는 점검 예고 */
export const SOON = '곧 점검합니다. 이 경기가 끝나면 온라인이 잠시 멈춥니다(최대 5분 뒤).';

function Lost({ n }: { n: NetView }) {
  return n.status === 'open' ? n.maintenance && <p role="alert">{SOON}</p> : <p role="alert">서버와 연결이 끊겼습니다. 다시 연결하는 중입니다.</p>;
}

function SignIn({ net, n }: { net: Net; n: NetView }) {
  const [nick, setNick] = useState('');
  const [password, setPassword] = useState('');
  return (
    <form onSubmit={e => { e.preventDefault(); net.login(nick, password); }}>
      <label htmlFor="nick">닉네임</label>
      <input id="nick" type="text" maxLength={12} required autoComplete="username" value={nick} onChange={e => setNick(e.target.value)} />
      <label htmlFor="password">비밀번호</label>
      <Password id="password" kind="current-password" value={password} change={setPassword} />
      <button type="submit" disabled={n.signingIn}>{n.signingIn ? '접속하는 중' : '접속하기'}</button>
      <small>처음 쓰는 닉네임이면 새로 만들고, 쓰던 닉네임이면 전적을 이어 갑니다. 닉네임은 순위표에 보이니 실명은 쓰지 마세요.</small>
      <small>비밀번호는 잊으면 되찾을 수 없습니다. <b>다른 곳에서 쓰는 비밀번호는 쓰지 마세요.</b></small>
    </form>
  );
}

function Password({ id, kind, value, change }: { id: string; kind: 'current-password' | 'new-password'; value: string; change: (v: string) => void }) {
  return <input id={id} type="password" minLength={PASSWORD_LENGTH.min} maxLength={PASSWORD_LENGTH.max} required autoComplete={kind} placeholder={`${PASSWORD_LENGTH.min}자 이상`} value={value} onChange={e => change(e.target.value)} />;
}

function Rename({ net, nick, close }: { net: Net; nick: string; close: () => void }) {
  const [next, setNext] = useState(nick);
  return (
    <form onSubmit={e => { e.preventDefault(); if (next.trim() === nick) close(); else net.rename(next); }}>
      <label htmlFor="rename">새 닉네임</label>
      <span className="row"><input id="rename" type="text" maxLength={12} required autoFocus value={next} onChange={e => setNext(e.target.value)} /><button type="submit">바꾸기</button></span>
      <small>전적과 비밀번호는 그대로입니다. 상대의 전적에도 새 닉네임으로 보입니다.</small>
      <button type="button" className="plain" onClick={close}>취소</button>
    </form>
  );
}

function NewPassword({ net, nick, close }: { net: Net; nick: string; close: () => void }) {
  const [next, setNext] = useState('');
  return (
    <form onSubmit={e => { e.preventDefault(); net.setPassword(next); }}>
      <label htmlFor="new-password">새 비밀번호</label>
      {/* 브라우저의 비밀번호 관리자가 어느 닉네임의 것인지 알게 한다 */}
      <input type="text" autoComplete="username" value={nick} readOnly hidden />
      <span className="row"><Password id="new-password" kind="new-password" value={next} change={setNext} /><button type="submit">바꾸기</button></span>
      <small>접속해 둔 다른 기기에서는 새 비밀번호로 다시 들어와야 합니다.</small>
      <button type="button" className="plain" onClick={close}>취소</button>
    </form>
  );
}

/** 접속한 닉네임과 그 설정 */
function Account({ net, n, nick }: { net: Net; n: NetView; nick: string }) {
  const [doing, setDoing] = useState<'choose' | 'rename' | 'password' | null>(null);
  useEffect(() => { if (n.notice) setDoing(null); }, [n.notice]); // 바꾸기를 마쳤다
  return (
    <>
      <span className="row"><span><b>{nick}</b> 님으로 접속했습니다.</span><button type="button" className="plain" aria-expanded={doing !== null} onClick={() => setDoing(doing ? null : 'choose')}>내 설정</button></span>
      {n.notice && <p className="plain" role="status">{n.notice}</p>}
      {doing === 'rename' ? <Rename net={net} nick={nick} close={() => setDoing(null)} />
        : doing === 'password' ? <NewPassword net={net} nick={nick} close={() => setDoing(null)} />
          : doing && <span className="buttons"><button type="button" className="plain" onClick={() => setDoing('rename')}>닉네임 바꾸기</button><button type="button" className="plain" onClick={() => setDoing('password')}>비밀번호 바꾸기</button><button type="button" className="plain" onClick={() => net.logout()}>로그아웃</button></span>}
    </>
  );
}

/** 접속한 뒤 방에 들어가기 전: 참가할 방을 고르거나 새로 만든다. */
function Lounge({ game, net, view, n }: { game: Game; net: Net; view: View; n: NetView }) {
  const [making, setMaking] = useState(false);
  if (making) return <Create game={game} net={net} view={view} close={() => setMaking(false)} />;
  return (
    <>
      <Account net={net} n={n} nick={n.nick!} />
      <Rooms net={net} rooms={n.rooms} />
      <button type="button" onClick={() => { net.pick(null); setMaking(true); }}>새 방 만들기</button>
    </>
  );
}

function Rooms({ net, rooms }: { net: Net; rooms: RoomInfo[] | null }) {
  return (
    <section className="rooms">
      <h2>기다리는 방{rooms?.length ? ` ${rooms.length}개` : ''}</h2>
      {rooms && !rooms.length && <p className="plain">지금은 기다리는 방이 없습니다. 방을 만들면 접속한 사람 모두의 목록에 바로 보입니다.</p>}
      <ul>
        {rooms?.map(r => (
          <li key={r.room}>
            <span><b>{r.host}</b> {r.count}/{r.options.size}명<small>{describe(r.options)} · 목표 {r.target * POINT_LABEL[r.options.kind]}점</small></span>
            <button type="button" aria-label={`${r.host} 님의 방에 참가`} onClick={() => net.pick(r)}>참가</button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Create({ game, net, view, close }: { game: Game; net: Net; view: View; close: () => void }) {
  const { settings } = view, { kind, seconds, ranked } = settings;
  const options: RoomOptions = ranked ? { kind, seconds: seconds || 40, ...RANKED_OPTIONS } : { kind, rules: settings.rules, seconds, ranked: false, size: settings.size, team: settings.size === 4 && settings.team };
  const min = ranked ? RANKED.minTarget : TARGET_RANGE.min;
  return (
    <form onSubmit={e => { e.preventDefault(); net.send({ type: 'create', options, target: Math.max(min, settings.target[kind]), height: settings.height }); }}>
      <Choice label="종목" value={kind} options={{ three: SETUPS.three.name, four: SETUPS.four.name }} onChange={k => game.change({ kind: k })} />
      <Choice label="경기 종류" value={ranked ? 'ranked' : 'free'} options={{ free: '자유 경기', ranked: '공식 경기' }} onChange={v => game.change({ ranked: v === 'ranked' })} />
      {ranked && <small>순위에 반영됩니다. 1:1로만 하고, 둘의 목표 점수가 같습니다.{kind === 'four' && ' 마지막은 3쿠션으로 끝냅니다.'}</small>}
      {!ranked && <SizeChoice settings={settings} change={p => game.change(p)} />}
      <BodyFields settings={settings} kind={kind} min={min} target change={p => game.change(p)} />
      <Choice label="샷 제한 시간" value={String(options.seconds)} options={Object.fromEntries(SHOT_SECONDS.filter(s => s || !ranked).map(s => [String(s), s ? `${s}초` : '없음']))} onChange={s => game.change({ seconds: Number(s) })} />
      {!ranked && kind === 'four' && <FourRules rules={settings.rules} change={p => game.change(p)} />}
      <button type="submit">방 만들기</button>
      <button type="button" className="plain" onClick={close}>방 목록으로</button>
    </form>
  );
}

function describe(o: RoomOptions): string {
  return [
    ...(o.ranked ? ['공식 경기'] : []), ...(o.size > 2 ? [o.team ? '2:2 팀전' : `${o.size}명 개인전`] : []), SETUPS[o.kind].name, o.seconds ? `샷 제한 ${o.seconds}초` : '시간 제한 없음',
    ...(o.kind === 'four' ? [o.rules.finish ? '마지막은 3쿠션' : '3쿠션 마무리 없음', ...(o.rules.missPenalty ? ['아무 공도 못 맞히면 감점'] : [])] : []),
  ].join(' · ');
}

function Join({ game, net, view, room }: { game: Game; net: Net; view: View; room: RoomInfo }) {
  const { kind, ranked, size } = room.options, { settings } = view;
  return (
    <form onSubmit={e => { e.preventDefault(); net.send({ type: 'join', room: room.room, target: settings.target[kind], height: settings.height }); }}>
      <p className="plain"><b>{room.host}</b> 님의 방 ({ranked ? '둘 다 ' : ''}목표 {room.target * POINT_LABEL[kind]}점)<br />{describe(room.options)}{size > 2 && <><br />지금 {room.count}명이 기다립니다.</>}</p>
      <BodyFields settings={settings} kind={kind} target={!ranked} change={p => game.change(p)} />
      <button type="submit">대결 참가</button>
      <button type="button" className="plain" onClick={() => net.pick(null)}>방 목록으로</button>
    </form>
  );
}

function InRoom({ net, n, view, enter }: { net: Net; n: NetView; view: View; enter: () => void }) {
  const room = n.room!, { size } = room.options, many = room.seats.length > 2;
  const [quitting, setQuitting] = useState(false);
  if (room.phase === 'waiting' || !view.match) {
    return (
      <>
        <p className="plain">방 목록에 올렸습니다. 친구에게는 게임 주소와 내 닉네임을 알려 주세요. {size === 2 ? '들어오면 바로 시작합니다.' : room.options.team ? '네 명이 모이면 방장이 시작합니다.' : `${size}명이 모이면 바로 시작합니다.`}<br />{describe(room.options)}</p>
        {size > 2 && <Lobby net={net} room={room} />}
        <button type="button" className="plain" onClick={() => net.leave()}>{room.seats.length > 1 ? '방 나가기' : '방 닫기'}</button>
      </>
    );
  }
  if (view.match.winner !== null) {
    const mine = room.rematch[room.you], { asked } = answers(room);
    return (
      <>
        <Result match={view.match} ending={room.ending} />
        <Standing room={room} />
        {n.closed ? <p className="plain">{gone(room)}.</p>
          : <button type="button" disabled={mine} onClick={() => net.send({ type: 'rematch' })}>{mine ? (many ? '다른 사람의 답을 기다리는 중' : '상대의 답을 기다리는 중') : asked ? '다시 대결 받아들이기' : '다시 대결 신청'}</button>}
        <button type="button" className="plain" onClick={() => net.leave()}>방 나가기</button>
      </>
    );
  }
  const missing = away(room), rivals = room.seats.filter((_, i) => i !== room.you).map(s => s.nick).join(', '), out = view.match.players[room.you]?.gone;
  const turn = view.match.turn === room.you ? '내 차례' : many ? `${view.match.players[view.match.turn].name} 님 차례` : '상대 차례';
  return (
    <>
      <p className="plain">{missing ? `${missing} 님의 연결이 끊겨 기다리는 중입니다.` : `${out ? '이번 경기에서 빠져 구경하는 중입니다' : `${rivals} 님과 대결 중입니다`}. ${turn}입니다${view.clock !== null ? ` (${view.clock}초)` : ''}.`}</p>
      <Scoreboard match={view.match} />
      <Standing room={room} />
      <button type="button" onClick={enter}>경기장으로</button>
      {out ? <button type="button" className="plain" onClick={() => net.leave()}>방 나가기</button> : quitting
        ? <span className="row"><small>{many ? '나만 빠지고 나머지는 이어서 합니다.' : '기권하면 이 경기는 패배입니다.'}</small><button type="button" className="plain" onClick={() => { setQuitting(false); net.send({ type: 'resign' }); }}>기권하기</button></span>
        : <button type="button" className="plain" onClick={() => setQuitting(true)}>기권</button>}
    </>
  );
}

/** 여럿이 하는 방에 모인 사람. 방장은 먼저 시작하거나 팀의 짝을 바꿀 수 있다. */
function Lobby({ net, room }: { net: Net; room: RoomState }) {
  const { seats, options: { size, team }, host, you } = room, full = seats.length === size, boss = host === you;
  return (
    <>
      <ol className="lobby">
        {Array.from({ length: size }, (_, i) => {
          const s = seats[i];
          return <li key={i} className={s ? '' : 'empty'}>{team && <><i className={i % 2 ? 'yellow' : 'white'} />{i % 2 + 1}팀 </>}{s ? <><b>{s.nick}</b>{i === host && ' (방장)'}{!s.connected && ' · 연결 끊김'}</> : '기다리는 중'}</li>;
        })}
      </ol>
      {!boss ? <p className="plain">{team && full ? '방장이 시작하기를 기다리는 중입니다.' : `${seats.length}/${size}명이 모였습니다.`}</p> : (
        <>
          {team && full && <button type="button" className="plain" onClick={() => net.send({ type: 'teams' })}>팀 바꾸기</button>}
          {(team ? full : seats.length >= 2) && <button type="button" onClick={() => net.send({ type: 'start' })}>{full ? '시작하기' : `${seats.length}명으로 시작하기`}</button>}
        </>
      )}
    </>
  );
}

const nicks = (list: { nick: string }[]) => list.map(s => s.nick).join(', ');
/** 경기를 멈추고 기다려야 하는 사람. 여럿이면 끊긴 사람의 차례에만 멈춘다 */
export function away({ seats, match }: RoomState): string {
  return nicks(seats.filter((s, i) => !s.connected && !s.left && !match?.players[i]?.gone && (seats.length === 2 || match?.turn === i)));
}
/** 다시 하자고 한 사람과 아직 답하지 않은 사람(나는 빼고) */
export function answers({ seats, rematch, you }: RoomState): { asked: string; silent: string } {
  const others = seats.map((s, i) => ({ ...s, i })).filter(s => s.i !== you && !s.left);
  return { asked: nicks(others.filter(s => rematch[s.i])), silent: nicks(others.filter(s => !rematch[s.i])) };
}
export const gone = ({ seats, you }: RoomState) => seats.length === 2 ? `${seats[1 - you].nick} 님이 나갔습니다` : '함께할 사람이 모자라 방이 닫혔습니다';

/** 맞대결 승패와, 끝난 공식 경기의 순위 점수 변화 */
export function Standing({ room }: { room: RoomState }) {
  const { tally: t, ratings, you, options, phase } = room, rival = room.seats[1 - you];
  if (!t || !rival) return null;
  const [wins, losses] = you === 0 ? [t.wins, t.losses] : [t.losses, t.wins], mine = ratings?.[you];
  return (
    <p className="plain standing">
      {wins + losses + t.draws === 0 ? `${rival.nick} 님과 첫 대결입니다.` : `${rival.nick} 님과의 전적 ${wins}승 ${losses}패${t.draws ? ` ${t.draws}무` : ''}`}
      {mine && <><br />순위 점수 {mine[0]} → <b>{mine[1]}</b> ({signed(mine[1] - mine[0])})</>}
      {phase === 'over' && options.ranked && !mine && <><br />순위에는 반영되지 않았습니다. 한 번도 치지 않았거나, 오늘 이 상대와 이미 {RANKED.perDay}판을 겨뤘습니다.</>}
    </p>
  );
}
