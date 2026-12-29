import type { ReactNode } from 'react';
import { average, needsFinish, POINT_LABEL } from '../../shared/rules/match.ts';
import type { Ending } from '../../shared/protocol.ts';
import type { Match } from '../../shared/rules/match.ts';

export function Scoreboard({ match }: { match: Match }) {
  const unit = POINT_LABEL[match.kind];
  return (
    <div className="score">
      {match.players.map((p, i) => (
        <div key={i} className={match.winner === null && match.turn === i ? 'now' : ''}>
          <i className={i === 0 ? 'white' : 'yellow'} />
          <span className="name">{p.name}</span>
          <b>{p.score * unit}</b><span className="target">/ {p.target * unit}</span>
          <small>{p.innings}이닝{p.run > 1 && ` · 연속 ${p.run}`}{needsFinish(match, i as 0 | 1) && ' · 마무리'}</small>
        </div>
      ))}
      {match.last && match.winner === null && <p>후구: 같은 이닝을 맞추는 마지막 기회</p>}
    </div>
  );
}

const ENDINGS = { complete: '', resign: '기권으로 끝났습니다', left: '상대가 돌아오지 않아 끝났습니다' };

export function Result({ match, ending, children }: { match: Match; ending?: Ending | null; children?: ReactNode }) {
  const unit = POINT_LABEL[match.kind];
  return (
    <section className="result">
      <h2>{match.winner === 'draw' ? '무승부' : `${match.players[match.winner as 0 | 1].name} 승리`}</h2>
      {ending && ENDINGS[ending] && <p>{ENDINGS[ending]}</p>}
      <table>
        <thead><tr><th /><th>점수</th><th>이닝</th><th>에버리지</th><th>하이런</th>{match.kind === 'four' && <th>파울</th>}</tr></thead>
        <tbody>
          {match.players.map((p, i) => (
            <tr key={i}>
              <th>{p.name}</th><td>{p.score * unit}</td><td>{p.innings}</td>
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
