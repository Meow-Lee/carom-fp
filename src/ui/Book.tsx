import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { RANKED } from '../../shared/records.ts';
import type { MatchRow, Outcome, Party, Side, Standing, Tally } from '../../shared/records.ts';
import { POINT_LABEL } from '../../shared/rules/match.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { GameKind } from '../../shared/setups.ts';
import type { Net } from '../game/net.ts';
import { Choice } from './fields.tsx';

const RESULT: Record<Outcome, string> = { win: '승', loss: '패', draw: '무' };
const record = (t: Tally) => `${t.wins}승 ${t.losses}패${t.draws ? ` ${t.draws}무` : ''}`;
const rate = (t: Tally) => { const n = t.wins + t.losses + t.draws; return n ? `${Math.round(t.wins / n * 100)}%` : '-'; };
const average = (s: { score: number; innings: number }, kind: GameKind) => s.innings ? (s.score * POINT_LABEL[kind] / s.innings).toFixed(kind === 'three' ? 3 : 1) : '-';
export const signed = (n: number) => n > 0 ? `+${n}` : String(n);
const when = new Intl.DateTimeFormat('ko', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

/** 전적과 순위표. 메뉴 옆에 뜬다. */
export function Book({ net, start, close }: { net: Net; start: GameKind; close: () => void }) {
  const n = useSyncExternalStore(net.subscribe, net.getView);
  const [kind, setKind] = useState(start);
  const [tab, setTab] = useState<'mine' | 'ranking'>('mine');
  const [rival, setRival] = useState<string | null>(null);
  const box = useRef<HTMLElement>(null);
  const online = n.status === 'open' && n.nick !== null;
  useEffect(() => {
    if (!online) return;
    if (tab === 'ranking') net.send({ type: 'ranking', kind });
    else if (rival) net.send({ type: 'versus', kind, nick: rival });
    else net.send({ type: 'profile', kind });
  }, [net, online, kind, tab, rival]);
  useEffect(() => { box.current?.focus(); }, []);

  const profile = n.profile?.kind === kind ? n.profile : null;
  const ranking = n.ranking?.kind === kind ? n.ranking : null;
  const versus = n.versus?.kind === kind && n.versus.nick === rival ? n.versus : null;
  const waiting = <p>{online ? '불러오는 중입니다.' : '서버에 다시 연결하는 중입니다.'}</p>;
  return (
    <section className="book" role="dialog" aria-label="전적과 순위표" tabIndex={-1} ref={box} onKeyDown={e => { if (e.key === 'Escape') close(); }}>
      <header>
        <h2>{tab === 'ranking' ? '순위표' : rival ? `${rival} 님과의 전적` : '내 전적'}</h2>
        <button type="button" className="plain" onClick={close}>닫기</button>
      </header>
      <div className="picks">
        <Choice label="보기" value={tab} options={{ mine: '내 전적', ranking: '순위표' }} onChange={t => { setTab(t); setRival(null); }} />
        <Choice label="전적 종목" value={kind} options={{ three: SETUPS.three.name, four: SETUPS.four.name }} onChange={setKind} />
      </div>
      {tab === 'ranking' ? (ranking ? (
        <>
          {ranking.mine && <Place s={ranking.mine} />}
          {ranking.rows.length ? (
            <div className="wide"><table>
              <thead><tr><th>순위</th><th className="left">닉네임</th><th>점수</th><th>승패</th><th>승률</th><th>에버리지</th><th>하이런</th></tr></thead>
              <tbody>{ranking.rows.map(r => (
                <tr key={r.nick} className={r.nick === n.nick ? 'me' : ''}>
                  <td>{r.rank}</td><td className="left">{r.nick}</td><td>{r.rating}</td><td>{record(r)}</td><td>{rate(r)}</td><td>{average(r, kind)}</td><td>{r.highRun * POINT_LABEL[kind]}</td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p>아직 순위표에 오른 사람이 없습니다.</p>}
          <small>공식 경기만 셉니다. {RANKED.games}판 이상, 서로 다른 상대 {RANKED.rivals}명 이상과 겨루면 오릅니다. 같은 상대와는 하루 {RANKED.perDay}판까지 반영합니다.</small>
        </>
      ) : waiting) : rival ? (
        <>
          <button type="button" className="plain back" onClick={() => setRival(null)}>내 전적으로</button>
          {versus ? <><p className="big">{record(versus.tally)}</p><Matches rows={versus.matches} kind={kind} /></> : waiting}
        </>
      ) : profile ? (
        <>
          <dl className="totals">
            <div><dt>전적</dt><dd>{record(profile.totals)}</dd></div>
            <div><dt>승률</dt><dd>{rate(profile.totals)}</dd></div>
            <div><dt>에버리지</dt><dd>{average(profile.totals, kind)}</dd></div>
            <div><dt>하이런</dt><dd>{profile.totals.highRun * POINT_LABEL[kind]}</dd></div>
          </dl>
          <Place s={profile.standing} />
          {profile.rivals.length > 0 && (
            <>
              <h3>상대별 전적</h3>
              <ul className="rivals">{profile.rivals.map(r => <li key={r.nick}><button type="button" className="plain" onClick={() => setRival(r.nick)}>{r.nick} <span>{record(r)}</span></button></li>)}</ul>
            </>
          )}
          <h3>최근 경기</h3>
          <Matches rows={profile.recent} kind={kind} />
          {profile.party.games > 0 && <Parties party={profile.party} kind={kind} />}
        </>
      ) : waiting}
    </section>
  );
}

function Place({ s }: { s: Standing }) {
  if (s.rank) return <p><b>{s.rank}위</b> · 순위 점수 {s.rating}</p>;
  return <p>순위 점수 {s.rating} · 순위표까지 공식 경기 {Math.min(s.games, RANKED.games)}/{RANKED.games}판, 상대 {Math.min(s.rivals, RANKED.rivals)}/{RANKED.rivals}명</p>;
}

/** 셋 이상이 한 경기. 위의 전적과 순위에는 들어가지 않는다. */
function Parties({ party, kind }: { party: Party; kind: GameKind }) {
  const unit = POINT_LABEL[kind];
  return (
    <>
      <h3>여럿이 한 경기</h3>
      <p>{party.games}판, 1등 {party.wins}번</p>
      <div className="wide"><table>
        <thead><tr><th className="left">날짜</th><th className="left">방식</th><th>내 등수</th><th className="left">함께한 사람</th></tr></thead>
        <tbody>{party.recent.map(m => (
          <tr key={m.id}>
            <td className="left">{when.format(m.at)}</td><td className="left">{m.team ? '2:2 팀전' : `${m.players.length}명 개인전`}</td>
            <td className={m.rank === 1 ? 'win' : ''}>{m.rank}등</td>
            <td className="left">{m.players.toSorted((a, b) => a.rank - b.rank).map(p => `${p.nick} ${p.score * unit}/${p.target * unit}`).join(' · ')}</td>
          </tr>
        ))}</tbody>
      </table></div>
    </>
  );
}

function Matches({ rows, kind }: { rows: MatchRow[]; kind: GameKind }) {
  const unit = POINT_LABEL[kind], side = (s: Side) => `${s.score * unit}/${s.target * unit}`;
  if (!rows.length) return <p>아직 온라인 경기 기록이 없습니다.</p>;
  return (
    <div className="wide"><table>
      <thead><tr><th className="left">날짜</th><th className="left">상대</th><th>결과</th><th>점수</th><th>상대 점수</th><th>에버리지</th><th>하이런</th><th>순위 점수</th></tr></thead>
      <tbody>{rows.map(m => (
        <tr key={m.id}>
          <td className="left">{when.format(m.at)}</td><td className="left">{m.rival}</td>
          <td className={m.result}>{RESULT[m.result]}{m.ending === 'resign' && ' (기권)'}{m.ending === 'left' && ' (이탈)'}</td>
          <td>{side(m.me)}</td><td>{side(m.other)}</td><td>{average(m.me, kind)}</td><td>{m.me.highRun * unit}</td><td>{m.change === null ? '-' : signed(m.change)}</td>
        </tr>
      ))}</tbody>
    </table></div>
  );
}
