import { useState } from 'react';
import { POINT_LABEL } from '../../shared/rules/match.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { GameKind } from '../../shared/setups.ts';
import type { Game, View } from '../game/game.ts';
import { HEIGHT } from '../game/player.ts';
import { TARGET_RANGE as TARGET } from '../../shared/protocol.ts';
import type { Net } from '../game/net.ts';
import type { PlayerSettings, Settings } from '../game/settings.ts';
import { Choice, NumberField, Slider } from './fields.tsx';
import { Online } from './Online.tsx';
import { Result, Scoreboard } from './Scoreboard.tsx';

export function Menu({ game, net, view }: { game: Game; net: Net; view: View }) {
  const { settings, match } = view;
  const [message, setMessage] = useState('');
  const start = () => game.start().then(() => setMessage(''), e => {
    console.warn('마우스 잠금 실패:', e);
    setMessage('브라우저가 아직 마우스를 넘겨주지 않았습니다. 1~2초 뒤 다시 눌러 주세요.');
  });
  const submit = () => {
    if (settings.mode === 'match' && (!match || match.winner !== null)) game.newMatch();
    void start();
  };
  const label = settings.mode === 'practice' ? '연습 시작' : !match ? '대결 시작' : match.winner === null ? '이어서 하기' : '다시 대결';

  return (
    <div className="menu">
      <h1>1인칭 당구</h1>
      {TOUCH_ONLY && <TouchNotice />}
      {view.software && !TOUCH_ONLY && <SlowNotice />}
      {settings.mode === 'online' ? <Online game={game} net={net} view={view} enter={() => void start()} /> : (
      <form onSubmit={e => { e.preventDefault(); submit(); }}>
      {match ? (
        <>
          {match.winner === null ? <Scoreboard match={match} /> : <Result match={match} />}
          <button type="button" className="plain" onClick={() => game.quit()}>{match.winner === null ? '경기 그만두고 설정으로' : '설정으로'}</button>
        </>
      ) : <Setup settings={settings} change={p => game.change(p)} />}
      <button type="submit">{label}</button>
      </form>
      )}
      {message && <p role="alert">{message}</p>}
      <Choice label="화질" value={settings.quality} options={{ auto: '자동', high: '높음', low: '낮음' }} onChange={quality => game.change({ quality })} />
      <label className="check"><input type="checkbox" checked={settings.crowd} onChange={e => game.change({ crowd: e.target.checked })} />구경꾼 보기</label>
      <Slider label="시선 감도" min={0.2} max={3} value={settings.look} onChange={look => game.change({ look })} />
      <Slider label="스트로크 감도" min={0.2} max={3} value={settings.stroke} onChange={stroke => game.change({ stroke })} />
      <Slider label="취했을 때 흐림" min={0} max={1} value={settings.blur} onChange={blur => game.change({ blur })} />
      <Slider label="소리" min={0} max={1} value={settings.volume} onChange={volume => game.change({ volume })} />
      <dl>
        <dt>WASD</dt><dd>걷기 / 엎드리면 당점 이동</dd>
        <dt>E · Q</dt><dd>엎드리기, 일어나기 · 초크칠</dd>
        <dt>1 · 2</dt><dd>냉장고 앞에서 음료 · 맥주 마시기</dd>
        <dt>T</dt><dd>상대가 실수한 직후 하카 세러머니</dd>
        <dt>왼쪽 버튼</dt><dd>누른 채 마우스를 당겼다 밀어 치기</dd>
        <dt>오른쪽 버튼</dt><dd>공을 치지 않는 연습 스트로크</dd>
        <dt>Shift · 휠</dt><dd>세밀하게 겨냥 · 상체 높이</dd>
        <dt>C · F</dt><dd>당점 가운데로 · 성능 표시</dd>
        <dt>G · Z · R</dt><dd>연습: 조준선 · 되돌리기 · 처음 배치</dd>
        <dt>Esc</dt><dd>메뉴</dd>
      </dl>
    </div>
  );
}

/** 휴대폰과 태블릿에는 마우스를 붙잡는 기능이 없어 공을 칠 수 없다 */
const TOUCH_ONLY = matchMedia('(pointer: coarse)').matches;

function TouchNotice() {
  return (
    <div className="notice" role="note">
      <b>PC의 마우스와 키보드가 필요합니다</b>
      휴대폰이나 태블릿에서는 공을 칠 수 없습니다. 이 주소를 PC의 Chrome이나 Edge에서 열어 주세요.
    </div>
  );
}

function SlowNotice() {
  return (
    <div className="notice" role="note">
      <b>그래픽 가속을 켜 주세요</b>
      이 브라우저는 그래픽 가속이 꺼져 있어 게임이 끊깁니다. 브라우저 설정의 <b>시스템 → 가능한 경우 그래픽 가속 사용</b>을 켜고 브라우저를 다시 시작해 주세요.
    </div>
  );
}

export function ModeChoice({ value, change }: { value: Settings['mode']; change: (p: Partial<Settings>) => void }) {
  return <Choice label="방식" value={value} options={{ practice: '혼자 연습', match: '2인 교대', online: '온라인' }} onChange={mode => change({ mode })} />;
}

function Setup({ settings, change }: { settings: Settings; change: (p: Partial<Settings>) => void }) {
  const { mode, kind, players, rules } = settings;
  const setPlayer = (i: 0 | 1, p: Partial<PlayerSettings>) => {
    const next: Settings['players'] = [...players];
    next[i] = { ...next[i], ...p };
    change({ players: next });
  };
  return (
    <>
      <ModeChoice value={mode} change={change} />
      <Choice label="종목" value={kind} options={{ three: SETUPS.three.name, four: SETUPS.four.name }} onChange={kind => change({ kind })} />
      {(mode === 'match' ? [0, 1] as const : [0] as const).map(i => (
        <Player key={`${i}-${kind}`} index={i} kind={kind} match={mode === 'match'} player={players[i]} onChange={p => setPlayer(i, p)} />
      ))}
      <small>키에 맞춰 눈높이가 바뀝니다. 공의 움직임은 같습니다.</small>
      {mode === 'match' && kind === 'four' && <FourRules rules={rules} change={change} />}
      <Extras settings={settings} change={change} />
    </>
  );
}

export function FourRules({ rules, change }: { rules: Settings['rules']; change: (p: Partial<Settings>) => void }) {
  return (
        <fieldset>
          <legend>4구 규칙</legend>
          <label><input type="checkbox" checked={rules.finish} onChange={e => change({ rules: { ...rules, finish: e.target.checked } })} />마지막은 3쿠션으로 끝내기</label>
          <label><input type="checkbox" checked={rules.missPenalty} onChange={e => change({ rules: { ...rules, missPenalty: e.target.checked } })} />아무 공도 못 맞히면 감점</label>
        </fieldset>
  );
}

/** 순위와 상관없이 재미로 켜는 것들 */
export function Extras({ settings, change }: { settings: Settings; change: (p: Partial<Settings>) => void }) {
  return (
    <fieldset>
      <legend>재미 요소</legend>
      <label><input type="checkbox" checked={settings.fatigue} onChange={e => change({ fatigue: e.target.checked })} />피로도와 음료</label>
      <label htmlFor="intruder">구경꾼 난입
        <select id="intruder" value={settings.intruder} onChange={e => change({ intruder: e.target.value as Settings['intruder'] })}>
          <option value="off">없음</option><option value="rare">가끔</option><option value="often">자주</option>
        </select>
      </label>
      {settings.fatigue && <small>칠수록 손이 떨립니다. 벽 쪽 냉장고에서 음료를 마시면 회복됩니다. 맥주는 더 많이 회복되지만 한동안 눈앞이 흐려집니다.</small>}
    </fieldset>
  );
}

function Player({ index, kind, match, player, onChange }: { index: 0 | 1; kind: GameKind; match: boolean; player: PlayerSettings; onChange: (p: Partial<PlayerSettings>) => void }) {
  const unit = POINT_LABEL[kind];
  return (
    <div className="player">
      {match && (
        <>
          <label htmlFor={`name-${index}`}><i className={index === 0 ? 'white' : 'yellow'} />{index === 0 ? '선공' : '후공'}</label>
          <input id={`name-${index}`} type="text" maxLength={12} value={player.name} onChange={e => onChange({ name: e.target.value })} onBlur={() => { if (!player.name.trim()) onChange({ name: `플레이어 ${index + 1}` }); }} />
        </>
      )}
      <NumberField id={`height-${index}`} label="키" unit="cm" min={HEIGHT.min} max={HEIGHT.max} step={1} value={player.height} onChange={height => onChange({ height })} />
      {match && (
        <NumberField id={`target-${index}`} label="목표" unit="점" min={TARGET.min * unit} max={TARGET.max * unit} step={unit} value={player.target[kind] * unit}
          onChange={v => onChange({ target: { ...player.target, [kind]: v / unit } })} />
      )}
    </div>
  );
}
