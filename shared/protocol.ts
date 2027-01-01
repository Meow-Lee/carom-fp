// 서버와 브라우저가 주고받는 메시지. 서버는 parseClient를 통과한 것만 믿는다.
import { CHAT } from './chat.ts';
import type { ChatLine } from './chat.ts';
import { FEEDBACK } from './feedback.ts';
import type { Condition } from './condition.ts';
import type { Point } from './physics/ball.ts';
import { CUE } from './physics/constants.ts';
import type { Shot } from './physics/cue.ts';
import type { Gust } from './physics/gust.ts';
import { MAX_PLAYERS } from './rules/match.ts';
import type { Match, MatchRules } from './rules/match.ts';
import { RANKED } from './records.ts';
import type { Profile, Ranking, RatingResult, Tally, Versus } from './records.ts';
import type { Judgement } from './rules/types.ts';
import type { GameKind } from './setups.ts';

/** 주고받는 형식이 바뀌면 올린다. 배포하기 전에 열어 둔 화면에는 새로고침하라고 알린다 */
export const VERSION = 5;
export const PASSWORD_LENGTH = { min: 4, max: 40 };
export const HEIGHT_RANGE = { min: 120, max: 210 };
export const TARGET_RANGE = { min: 1, max: 100 };
/** 샷 제한 시간(초). 0은 제한 없음 */
export const SHOT_SECONDS = [30, 40, 60, 0] as const;
/** 상대의 실수 뒤 세러머니를 시작할 수 있는 시간과, 세러머니의 길이(초) */
export const TAUNT = { window: 5, time: 6.4 };
/** 같은 플레이어가 다른 창에서 접속해 이 연결을 닫을 때의 코드 */
export const CLOSE_REPLACED = 4001;

export interface RoomOptions {
  kind: GameKind;
  rules: MatchRules;
  seconds: number;
  /** 순위에 들어가는 공식 경기. 1:1이고 구경꾼이 난입하지 않는다 */
  ranked: boolean;
  /** 모일 인원과, 네 명을 두 팀으로 나눌지 */
  size: number;
  team: boolean;
}

/** 공식 경기에서 고정하는 옵션. 목표 점수는 방장이 정한 값을 둘이 같이 쓴다. */
export const RANKED_OPTIONS = { rules: { finish: true, missPenalty: false }, ranked: true, size: 2, team: false } as const;

/** 칠 때의 몸. stand: 서서 숙임, sit: 나무틀에 걸터앉음, leg: 한 다리를 나무틀에 걸침 */
export const BODIES = ['stand', 'sit', 'leg'] as const;
export type Body = typeof BODIES[number];

/** 상대에게 보여 줄 내 모습. 좌표는 물리와 같고 z는 바닥에서의 높이다. */
export interface AvatarPose {
  x: number; y: number; z: number; yaw: number; pitch: number;
  /** 발 위치 */
  fx: number; fy: number;
  /** 뛰어올라 발이 바닥에서 뜬 높이 */
  up: number;
  /** 엎드려 있을 때의 큐. 서 있으면 null */
  cue: { yaw: number; lift: number; side: number; top: number; gap: number; body?: Body } | null;
  /** 왼손으로 치는 사람 */
  left?: boolean;
  /** 서서 하는 동작 */
  act: Act | null;
}
/** 세러머니의 종류. 버튼을 누른 사람의 브라우저가 무작위로 고른다 */
export const DANCES = ['haka', 'disco', 'flex', 'chicken', 'archer', 'bow'] as const;
export type Dance = typeof DANCES[number];
export const ACTS = ['chalk', 'beer', ...DANCES] as const;
export type Act = typeof ACTS[number];
export const isDance = (act: Act | null | undefined): act is Dance => (DANCES as readonly unknown[]).includes(act);

export type ClientMsg =
  /** 처음 쓰는 닉네임이면 새로 만들고, 있는 닉네임이면 비밀번호를 확인한다 */
  | { type: 'login'; nick: string; password: string; v: number }
  /** 전에 받은 토큰으로 비밀번호 없이 다시 들어온다 */
  | { type: 'hello'; token: string; v: number }
  | { type: 'logout' }
  /** 비밀번호 바꾸기. 다른 기기의 접속은 끊긴다 */
  | { type: 'password'; password: string }
  /** 닉네임 바꾸기. 성공하면 welcome이 다시 온다 */
  | { type: 'rename'; nick: string }
  | { type: 'create'; options: RoomOptions; target: number; height: number }
  | { type: 'join'; room: string; target: number; height: number }
  /** 방장만: 다 모이지 않아도 시작하기, 팀 짝 바꾸기 */
  | { type: 'start' }
  | { type: 'teams' }
  | { type: 'leave' }
  | { type: 'resign' }
  | { type: 'rematch' }
  | { type: 'shot'; shot: Shot }
  /** 맥주를 다 마셨음, 초크칠을 끝냈음 */
  | { type: 'drink' }
  | { type: 'chalk' }
  | { type: 'taunt'; dance: Dance }
  | { type: 'chat'; text: string }
  /** 서버가 보낸 beat의 답 */
  | { type: 'beat' }
  | { type: 'profile'; kind: GameKind }
  | { type: 'versus'; kind: GameKind; nick: string }
  | { type: 'ranking'; kind: GameKind }
  | { type: 'pose'; pose: AvatarPose }
  /** 의견 보내기. 접속하지 않아도 된다 */
  | { type: 'feedback'; text: string; touch: boolean };

/** 목록에 보이는, 사람을 기다리는 방. host는 방장의 닉네임, target은 방장의 목표, count는 모인 사람 수 */
export interface RoomInfo { room: string; host: string; options: RoomOptions; target: number; count: number }

export type Phase = 'waiting' | 'aim' | 'rolling' | 'over';
/** complete: 끝까지 침. resign: 기권. left: 돌아오지 않음 */
export type Ending = 'complete' | 'resign' | 'left';
/** left: 방을 나감 */
export interface Seat { nick: string; height: number; target: number; connected: boolean; left: boolean }

export interface RoomState {
  room: string;
  you: number;
  /** 방장의 자리 */
  host: number;
  phase: Phase;
  options: RoomOptions;
  /** 치는 순서대로 앉은 사람. 팀전이면 번갈아 1팀, 2팀이다 */
  seats: Seat[];
  match: Match | null;
  balls: Point[];
  /** 남은 시간(ms). 제한이 없으면 null */
  clock: number | null;
  paused: boolean;
  ending: Ending | null;
  rematch: boolean[];
  conditions: Condition[];
  /** 받는 사람이 다음에 칠 샷의 난수 */
  luck: number;
  /** 선공이 본 두 사람의 맞대결 승패. 둘이 하는 경기가 아니면 null */
  tally: Tally | null;
  /** 끝난 경기의 순위 점수 변화. 반영하지 않았으면 null */
  ratings: RatingResult | null;
  /** quit: 치던 사람이 빠져 차례가 넘어갔다 */
  note: 'quit' | 'timeout' | 'rejected' | null;
}

export interface ShotResult {
  by: number;
  shot: Shot;
  /** 구경꾼이 난입해 분 바람. 판정에는 이미 들어 있다. */
  gust: Gust | null;
  judgement: Judgement;
  match: Match;
  /** 다음 샷을 칠 공 배치 */
  balls: Point[];
  /** 다음 차례가 시작되기까지(ms) */
  rest: number;
  conditions: Condition[];
  /** 다음 차례의 제한 시간(ms) */
  clock: number | null;
}

export type ServerMsg =
  /** token: 비밀번호로 들어왔을 때만 새로 준다. made: 닉네임을 방금 새로 만들었다 */
  | { type: 'welcome'; nick: string; token: string | null; made: boolean }
  /** 비밀번호를 바꿨다 */
  | { type: 'password' }
  | { type: 'denied'; reason: 'password' | 'token' | 'nick' | 'busy' | 'room' | 'version' | 'maintenance' | 'feedback'; message: string }
  /** 방에 없는 사람에게, 접속했을 때와 목록이 바뀔 때마다 보낸다 */
  | { type: 'rooms'; rooms: RoomInfo[] }
  | { type: 'state'; state: RoomState }
  | { type: 'shot'; result: ShotResult }
  | { type: 'presence'; connected: boolean[]; clock: number | null; paused: boolean }
  | { type: 'condition'; conditions: Condition[] }
  /** 받는 사람이 다음에 칠 샷의 난수. 삑사리가 날지 브라우저도 바로 알게 한다 */
  | { type: 'luck'; luck: number }
  | { type: 'taunt'; by: number; dance: Dance }
  | { type: 'chat'; line: ChatLine }
  /** 들어오거나 다시 접속한 사람에게 보내는 그동안의 채팅 */
  | { type: 'chats'; lines: ChatLine[] }
  | { type: 'profile'; profile: Profile }
  | { type: 'versus'; versus: Versus }
  | { type: 'ranking'; ranking: Ranking }
  | { type: 'pose'; by: number; pose: AvatarPose }
  | { type: 'closed' }
  /** 곧 서버를 바꾸므로 새 경기를 시작할 수 없다. 하던 경기는 끝까지 할 수 있다 */
  | { type: 'maintenance'; on: boolean }
  /** 의견을 저장했다 */
  | { type: 'thanks' }
  /** 연결이 살아 있는지 묻는다. 브라우저의 타이머는 숨은 탭에서 느려지므로 서버가 먼저 묻는다. */
  | { type: 'beat' };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const whole = (v: unknown, r: { min: number; max: number }): v is number => within(v, r.min, r.max) && Number.isInteger(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

const isPassword = (v: unknown): v is string => text(v, PASSWORD_LENGTH.max) && v.length >= PASSWORD_LENGTH.min;

const isKind = (v: unknown): v is GameKind => v === 'three' || v === 'four';

function readOptions(v: unknown): RoomOptions | null {
  if (!isObj(v) || !isObj(v.rules)) return null;
  const { kind, seconds, rules } = v;
  if (!isKind(kind)) return null;
  if (!(SHOT_SECONDS as readonly unknown[]).includes(seconds)) return null;
  if (typeof rules.finish !== 'boolean' || typeof rules.missPenalty !== 'boolean') return null;
  if (typeof v.ranked !== 'boolean') return null;
  // 제한 시간이 없으면 지고 있는 사람이 경기를 끝없이 끌 수 있다
  if (v.ranked) return seconds === 0 ? null : { kind, seconds: seconds as number, ...RANKED_OPTIONS };
  if (!whole(v.size, { min: 2, max: MAX_PLAYERS }) || typeof v.team !== 'boolean' || (v.team && v.size !== 4)) return null;
  return { kind, seconds: seconds as number, ranked: false, size: v.size, team: v.team, rules: { finish: rules.finish, missPenalty: rules.missPenalty } };
}

function readShot(v: unknown): Shot | null {
  if (!isObj(v)) return null;
  const { dirX, dirY, side, top, speed, lift } = v;
  if (!within(dirX, -2, 2) || !within(dirY, -2, 2) || dirX * dirX + dirY * dirY < 0.01) return null;
  if (!within(side, -1, 1) || !within(top, -1, 1) || !within(speed, 0.05, CUE.maxSpeed) || !within(lift, 0, 0.9)) return null;
  return { dirX, dirY, side, top, speed, lift };
}

function readPose(v: unknown): AvatarPose | null {
  if (!isObj(v)) return null;
  const { x, y, z, yaw, pitch, fx, fy, up, act, cue } = v;
  if (![x, y, fx, fy].every(n => within(n, -10, 10)) || !within(z, 0, 3) || !within(up, 0, 1) || !within(yaw, -1e4, 1e4) || !within(pitch, -2, 2)) return null;
  const pose = { x, y, z, yaw, pitch, fx, fy, up, act: ACTS.find(a => a === act) ?? null, cue: null, left: v.left === true } as AvatarPose;
  if (cue === null) return pose;
  if (!isObj(cue) || !within(cue.yaw, -1e4, 1e4) || !within(cue.lift, 0, 1.2) || !within(cue.side, -1, 1) || !within(cue.top, -1, 1) || !within(cue.gap, -0.5, 0.5)) return null;
  return { ...pose, cue: { yaw: cue.yaw, lift: cue.lift, side: cue.side, top: cue.top, gap: cue.gap, body: BODIES.find(b => b === cue.body) } };
}

/** 형식과 범위가 맞는 메시지만 돌려준다. 모르는 값은 버리고 새 객체로 만든다. */
export function parseClient(raw: string): ClientMsg | null {
  let m: unknown;
  try { m = JSON.parse(raw); } catch { return null; }
  if (!isObj(m)) return null;
  switch (m.type) {
    case 'login': return text(m.nick, 40) && isPassword(m.password) ? { type: 'login', nick: m.nick, password: m.password, v: Number(m.v) } : null;
    case 'password': return isPassword(m.password) ? { type: 'password', password: m.password } : null;
    // 배포하기 전에 열어 둔 화면도 새로고침하라는 답을 받을 수 있게 버전은 읽는다
    case 'register': return { type: 'hello', token: '', v: 0 };
    case 'rename': return text(m.nick, 40) ? { type: 'rename', nick: m.nick } : null;
    case 'hello': return m.v !== VERSION ? { type: 'hello', token: '', v: 0 } : text(m.token, 60) ? { type: 'hello', token: m.token, v: VERSION } : null;
    case 'logout': case 'start': case 'teams': case 'leave': case 'resign': case 'rematch': case 'drink': case 'chalk': case 'beat': return { type: m.type };
    case 'taunt': return isDance(m.dance as Act) ? { type: 'taunt', dance: m.dance as Dance } : null;
    // 이모지 하나가 여러 글자로 세어질 수 있어 넉넉히 받고, 방에서 줄인다
    case 'chat': return text(m.text, CHAT.length * 4) ? { type: 'chat', text: m.text } : null;
    case 'feedback': return text(m.text, FEEDBACK.length * 4) && typeof m.touch === 'boolean' ? { type: 'feedback', text: m.text, touch: m.touch } : null;
    case 'create': {
      const options = readOptions(m.options);
      return options && whole(m.target, { ...TARGET_RANGE, ...(options.ranked ? { min: RANKED.minTarget } : {}) }) && whole(m.height, HEIGHT_RANGE) ? { type: 'create', options, target: m.target, height: m.height } : null;
    }
    case 'join': return text(m.room, 12) && whole(m.target, TARGET_RANGE) && whole(m.height, HEIGHT_RANGE)
      ? { type: 'join', room: m.room, target: m.target, height: m.height } : null;
    case 'shot': { const shot = readShot(m.shot); return shot && { type: 'shot', shot }; }
    case 'profile': case 'ranking': return isKind(m.kind) ? { type: m.type, kind: m.kind } : null;
    case 'versus': return isKind(m.kind) && text(m.nick, 40) ? { type: 'versus', kind: m.kind, nick: m.nick } : null;
    case 'pose': { const pose = readPose(m.pose); return pose && { type: 'pose', pose }; }
    default: return null;
  }
}
