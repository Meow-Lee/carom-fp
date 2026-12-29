import type { ReactNode } from 'react';
import { average, isTeam, needsFinish, POINT_LABEL, ranks, sideName } from '../../shared/rules/match.ts';
import type { Ending } from '../../shared/protocol.ts';
import type { Match } from '../../shared/rules/match.ts';

export function Scoreboard({ match }: { match: Match }) {
  const unit = POINT_LABEL[match.kind], team = isTeam(match), many = match.sides.length > 2, playing = match.winner === null;
  return (
    <div className={`score ${many ? 'many' : ''}`} style={{ '--sides': match.sides.length } as React.CSSProperties}>
      {match.sides.map((side, s) => {
        const members = match.players.flatMap((p, i) => p.side === s ? [{ ...p, i }] : []), now = playing && members.some(p => p.i === match.turn);
        const [first] = members, up = members.find(p => p.i === match.turn);
        // 셋 이상이면 공을 번갈아 쓰므로 지금 치는 사람에게만 공을 보여 준다
        const ball = many ? (now ? match.ball : null) : s;
        return (
          <div key={s} className={`${now ? 'now' : ''} ${members.every(p => p.gone) ? 'gone' : ''}`}>
            <i className={ball === null ? 'none' : ball === 0 ? 'white' : 'yellow'} />
            <span className="name">{members.map((p, k) => <span key={p.i} className={`${team && now && p.i === match.turn ? 'up' : ''} ${p.gone ? 'gone' : ''}`}>{k > 0 && ' · '}{p.name}</span>)}</span>
            <b>{side.score * unit}</b><span className="target">/ {side.target * unit}</span>
            <small>
              {members.every(p => p.gone) ? '빠짐' : team ? members.map(p => `${p.name} ${p.score * unit}점`).join(' · ') : `${first.innings}이닝`}
              {up && up.run > 1 && ` · 연속 ${up.run}`}{needsFinish(match, s) && ' · 마무리'}
            </small>
          </div>
        );
      })}
      {match.last && playing && <p>후구: 같은 이닝을 맞추는 마지막 기회</p>}
    </div>
  );
}

const ENDINGS = { complete: '', resign: '기권으로 끝났습니다', left: '상대가 돌아오지 않아 끝났습니다' };

export function Result({ match, ending, children }: { match: Match; ending?: Ending | null; children?: ReactNode }) {
  const unit = POINT_LABEL[match.kind], places = ranks(match), team = isTeam(match), many = match.players.length > 2;
  const rows = match.players.map((p, i) => ({ ...p, i, place: places[p.side] }));
  if (many) rows.sort((a, b) => a.place - b.place || a.i - b.i);
  return (
    <section className="result">
      <h2>{match.winner === 'draw' ? '무승부' : `${sideName(match, match.winner!)} 승리`}</h2>
      {team && <p>{match.sides.map((s, i) => `${sideName(match, i)} ${s.score * unit}/${s.target * unit}`).join('  :  ')}</p>}
      {ending && ENDINGS[ending] && <p>{ENDINGS[ending]}</p>}
      <table>
        <thead><tr>{many && <th>{team ? '팀' : '등수'}</th>}<th /><th>점수</th><th>이닝</th><th>에버리지</th><th>하이런</th>{match.kind === 'four' && <th>파울</th>}</tr></thead>
        <tbody>
          {rows.map(p => (
            <tr key={p.i}>
              {many && <td>{team ? `${p.side + 1}팀` : `${p.place}등`}</td>}
              <th>{p.name}{many && p.gone && ' (빠짐)'}</th><td>{p.score * unit}{many && !team && <small> / {p.target * unit}</small>}</td><td>{p.innings}</td>
              <td>{(average(p) * unit).toFixed(match.kind === 'three' ? 3 : 1)}</td><td>{p.highRun * unit}</td>
              {match.kind === 'four' && <td>{p.fouls}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {children}
    </section>
  );
}
