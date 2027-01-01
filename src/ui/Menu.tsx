import { useState } from 'react';
import { POINT_LABEL } from '../../shared/rules/match.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { GameKind } from '../../shared/setups.ts';
import type { Game, View } from '../game/game.ts';
import { HEIGHT } from '../game/player.ts';
import { CAN_FILL, TOUCH } from '../game/touch.ts';
import { TARGET_RANGE as TARGET } from '../../shared/protocol.ts';
import type { Net } from '../game/net.ts';
import { MAX_PLAYERS } from '../../shared/rules/match.ts';
import type { Level } from '../game/brain.ts';
import type { Settings } from '../game/settings.ts';
import { VENUE_NAMES } from '../game/venue.ts';
import { Choice, NumberField, Slider } from './fields.tsx';
import { Feedback } from './Feedback.tsx';
import { Online } from './Online.tsx';
import { Result, Scoreboard } from './Scoreboard.tsx';
import { FullScreen } from './Touch.tsx';

export function Menu({ game, net, view }: { game: Game; net: Net; view: View }) {
  const { settings, match } = view;
  const [message, setMessage] = useState('');
  const start = () => game.start().then(() => setMessage(''), e => {
    console.warn('마우스 잠금 실패:', e);
    setMessage('브라우저가 아직 마우스를 넘겨주지 않았습니다. 1~2초 뒤 다시 눌러 주세요.');
  });
  const submit = () => {
    if (match ? match.winner !== null : !settings.solo) game.newMatch();
    void start();
  };
  const label = !match ? (settings.solo ? '혼자 치기' : '대결 시작') : match.winner === null ? '이어서 하기' : '다시 대결';

  return (
    <div className="menu">
      <h1>1인칭 당구</h1>
      {view.software && !TOUCH && <SlowNotice />}
      <FullScreen game={game} />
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
      <Choice label="장소" value={settings.venue} options={VENUE_NAMES} onChange={venue => game.change({ venue })} />
      <Choice label="화질" value={settings.quality} options={{ auto: '자동', high: '높음', low: '낮음' }} onChange={quality => game.change({ quality })} />
      {TOUCH && CAN_FILL && <Choice label="전체 화면 방향" value={settings.turn} options={{ free: '휴대폰대로', landscape: '가로', portrait: '세로' }} onChange={turn => game.change({ turn })} />}
      <Slider label="소리" min={0} max={1} value={settings.volume} onChange={volume => game.change({ volume })} />
      <Feedback net={net} />
      {TOUCH ? <Gestures /> : <Keys />}
    </div>
  );
}

function Gestures() {
  return (
      <dl>
        <dt>화면 밀기</dt><dd>둘러보기. 엎드리면 겨냥합니다. 천천히 밀수록 세밀합니다</dd>
        <dt>왼쪽 원</dt><dd>밀어서 걷기. 여러 쪽에서 공을 볼 수 있습니다</dd>
        <dt>공치기</dt><dd>공이 가까우면 서 있는 쪽에서 엎드리고, 멀면 공 뒤로 걸어가 엎드리기</dd>
        <dt>오른쪽 큐 자리</dt><dd>아래로 당겼다가 위로 밀어 치기. 빨리 밀수록 셉니다</dd>
        <dt>공 그림</dt><dd>아무 데나 잡고 밀어서 당점 옮기기, 두 번 누르면 가운데</dd>
        <dt>◀ ▶</dt><dd>누르고 있으면 아주 조금씩 겨냥</dd>
        <dt>왼쪽 방향 패드</dt><dd>엎드려서: 겨냥은 그대로 두고 시점만 돌리기. 가운데를 누르면 돌아옵니다</dd>
        <dt>위에서</dt><dd>테이블을 위에서 내려다보기. 엎드렸을 때 테이블을 누르면 그쪽을 겨냥합니다</dd>
        <dt>예상 경로</dt><dd>엎드려서: 약하게 칠 때와 세게 칠 때 내 공이 갈 길을 보거나 감추기. 온라인에는 없습니다</dd>
        <dt>되돌리기 · 처음 배치</dt><dd>혼자 칠 때: 방금 친 샷 되돌리기 · 공을 처음 자리로</dd>
        <dt>공 바꾸기</dt><dd>4구 초구에서 먼저 맞힐 빨간 공 바꾸기</dd>
        <dt>왼손으로</dt><dd>이번 샷만 손을 바꿔 치기</dd>
        <dt>걸터앉기</dt><dd>자리가 되면 앉거나 다리를 걸치고 치기</dd>
        <dt>초크칠 · 점프</dt><dd>서 있거나 걸으면서 큐 끝에 초크칠하기 · 뛰어오르기</dd>
        <dt>점수판</dt><dd>벽의 점수판을 가까이서 보기</dd>
        <dt>세러머니</dt><dd>상대가 실수한 직후. 누를 때마다 다른 동작이 나오고, 추면서 걷고 뛸 수 있습니다</dd>
      </dl>
  );
}

function Keys() {
  return (
      <dl>
        <dt>WASD</dt><dd>걷기 / 엎드리면 당점 이동</dd>
        <dt>E</dt><dd>엎드리기, 일어나기</dd>
        <dt>Q</dt><dd>초크칠</dd>
        <dt>Space</dt><dd>점프 / 엎드리면 누른 채 시점만 돌리기</dd>
        <dt>1</dt><dd>냉장고 앞에서 맥주 마시기</dd>
        <dt>2</dt><dd>테이블을 위에서 내려다보기</dd>
        <dt>T</dt><dd>상대가 실수한 직후 세러머니. 누를 때마다 다른 동작이 나오고, 추면서 걷고 뛸 수 있습니다</dd>
        <dt>Enter</dt><dd>온라인에서 채팅</dd>
        <dt>X · V</dt><dd>엎드려서: 손 바꾸기 · 걸터앉기나 다리 걸치기</dd>
        <dt>B</dt><dd>4구 초구: 먼저 맞힐 빨간 공 바꾸기</dd>
        <dt>왼쪽 버튼</dt><dd>누른 채 마우스를 당겼다 밀어 치기</dd>
        <dt>오른쪽 버튼</dt><dd>공을 치지 않는 연습 스트로크</dd>
        <dt>Shift · 휠</dt><dd>세밀하게 겨냥 · 상체 높이</dd>
        <dt>C · F</dt><dd>당점 가운데로 · 성능 표시</dd>
        <dt>G</dt><dd>예상 경로를 켜고 끄기(온라인 제외)</dd>
        <dt>R</dt><dd>경기가 끝난 뒤 다시 대결</dd>
        <dt>Z · R</dt><dd>혼자 칠 때: 되돌리기 · 처음 배치</dd>
        <dt>Tab</dt><dd>벽의 점수판을 가까이서 보기</dd>
        <dt>Esc</dt><dd>메뉴</dd>
      </dl>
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

export function ModeChoice({ settings: { mode, solo }, change }: { settings: Settings; change: (p: Partial<Settings>) => void }) {
  return <Choice label="방식" value={mode === 'online' ? 'online' : solo ? 'solo' : 'ai'} options={{ solo: '혼자 치기', ai: 'AI 대전', online: '온라인' }}
    onChange={v => change(v === 'online' ? { mode: v } : { mode: 'ai', solo: v === 'solo' })} />;
}

const RIVALS: Record<Level, string> = { easy: '쉬움', normal: '보통', hard: '어려움' };

function Setup({ settings, change }: { settings: Settings; change: (p: Partial<Settings>) => void }) {
  const { kind, rules, level, solo, guide } = settings;
  return (
    <>
      <ModeChoice settings={settings} change={change} />
      {solo && <small>점수를 세지 않고 계속 칩니다. 방금 친 샷을 되돌리거나 처음 배치로 돌아갈 수 있습니다.</small>}
      <Choice label="종목" value={kind} options={{ three: SETUPS.three.name, four: SETUPS.four.name }} onChange={kind => change({ kind })} />
      {!solo && <Choice label="AI 실력" value={level} options={RIVALS} onChange={level => change({ level })} />}
      <BodyFields settings={settings} kind={kind} target={!solo} change={change} />
      <small>키에 맞춰 눈높이가 바뀝니다. 공의 움직임은 같습니다.</small>
      <fieldset>
        <legend>도움</legend>
        <label><input type="checkbox" checked={guide} onChange={e => change({ guide: e.target.checked })} />예상 경로 보기</label>
        <small>엎드려 겨냥하면 내 공이 갈 길을 점선으로 보여 줍니다. 온라인에서는 쓸 수 없습니다.</small>
      </fieldset>
      {kind === 'four' && !solo && <FourRules rules={rules} change={change} />}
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

/** 인원과, 네 명일 때 팀으로 나눌지 */
export function SizeChoice({ settings: { size, team }, change }: { settings: Settings; change: (p: Partial<Settings>) => void }) {
  return (
    <>
      <Choice label="인원" value={String(size)} options={Object.fromEntries(Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => [String(i + 2), `${i + 2}명`]))} onChange={v => change({ size: Number(v) })} />
      {size === 4 && <Choice label="편" value={team ? 'team' : 'solo'} options={{ solo: '개인전', team: '2:2 팀전' }} onChange={v => change({ team: v === 'team' })} />}
      {size > 2 && <small>{size === 4 && team ? '두 팀이 번갈아 치고, 두 사람의 목표를 더한 점수를 함께 채웁니다.' : '먼저 목표를 채운 사람이 이기고 바로 끝납니다. 흰 공과 노란 공은 차례마다 번갈아 씁니다.'}</small>}
    </>
  );
}

/** 키와 목표 점수. target이 아니면 키만 묻는다 */
export function BodyFields({ settings, kind, min = TARGET.min, target, change }: { settings: Settings; kind: GameKind; min?: number; target: boolean; change: (p: Partial<Settings>) => void }) {
  const unit = POINT_LABEL[kind];
  return (
    <div className="player">
      <NumberField id="height" label="키" unit="cm" min={HEIGHT.min} max={HEIGHT.max} step={1} value={settings.height} onChange={height => change({ height })} />
      {target && <NumberField key={`${kind}-${min}`} id="target" label="목표" unit="점" min={min * unit} max={TARGET.max * unit} step={unit} value={Math.max(min, settings.target[kind]) * unit}
        onChange={v => change({ target: { ...settings.target, [kind]: v / unit } })} />}
      <Choice label="주로 쓰는 손" value={settings.left ? 'left' : 'right'} options={{ right: '오른손', left: '왼손' }} onChange={v => change({ left: v === 'left' })} />
    </div>
  );
}
