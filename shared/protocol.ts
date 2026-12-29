// 서버와 브라우저가 주고받는 메시지. 서버는 parseClient를 통과한 것만 믿는다.
import { CHAT } from './chat.ts';
import type { ChatLine } from './chat.ts';
import { FEEDBACK } from './feedback.ts';
import type { Note } from './feedback.ts';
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
export const VERSION = 2;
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
  /** 엎드려 있을 때의 큐. 서 있으면 null */
  cue: { yaw: number; lift: number; side: number; top: number; gap: number; body?: Body } | null;
  /** 왼손으로 치는 사람 */
  left?: boolean;
  /** 서서 하는 동작 */
  act: Act | null;
}
export const ACTS = ['chalk', 'beer', 'haka'] as const;
export type Act = typeof ACTS[number];

export type ClientMsg =
  | { type: 'register'; nick: string; v: number }
  | { type: 'hello'; code: string; v: number }
  | { type: 'reissue' }
  /** 닉네임 바꾸기. 성공하면 welcome이 다시 온다 */
  | { type: 'rename'; nick: string }
  | { type: 'create'; options: RoomOptions; target: number; height: number }
  | { type: 'peek'; room: string }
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
  | { type: 'taunt' }
  | { type: 'chat'; text: string }
  /** 서버가 보낸 beat의 답 */
  | { type: 'beat' }
  | { type: 'profile'; kind: GameKind }
  | { type: 'versus'; kind: GameKind; nick: string }
  | { type: 'ranking'; kind: GameKind }
  | { type: 'pose'; pose: AvatarPose }
  /** 의견 보내기. 접속하지 않아도 된다 */
  | { type: 'feedback'; text: string; touch: boolean }
  /** 주인만: 받은 의견 보기와 지우기 */
  | { type: 'inbox' }
  | { type: 'discard'; id: number };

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
  /** origin: 초대 링크에 쓸 주소. null이면 지금 연 주소 */
  | { type: 'welcome'; nick: string; code: string | null; origin: string | null; /** 의견을 볼 수 있는 주인 */ owner: boolean }
  | { type: 'denied'; reason: 'code' | 'nick' | 'busy' | 'room' | 'version' | 'maintenance' | 'feedback'; message: string }
  | { type: 'info'; room: string; host: string; options: RoomOptions; target: number; /** 이미 들어온 사람 수 */ count: number }
  | { type: 'gone'; room: string }
  | { type: 'state'; state: RoomState }
  | { type: 'shot'; result: ShotResult }
  | { type: 'presence'; connected: boolean[]; clock: number | null; paused: boolean }
  | { type: 'condition'; conditions: Condition[] }
  /** 받는 사람이 다음에 칠 샷의 난수. 삑사리가 날지 브라우저도 바로 알게 한다 */
  | { type: 'luck'; luck: number }
  | { type: 'taunt'; by: number }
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
  | { type: 'inbox'; notes: Note[] }
  /** 연결이 살아 있는지 묻는다. 브라우저의 타이머는 숨은 탭에서 느려지므로 서버가 먼저 묻는다. */
  | { type: 'beat' };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const within = (v: unknown, min: number, max: number): v is number => typeof v === 'number' && v >= min && v <= max;
const whole = (v: unknown, r: { min: number; max: number }): v is number => within(v, r.min, r.max) && Number.isInteger(v);
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;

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
  const { x, y, z, yaw, pitch, fx, fy, act, cue } = v;
  if (![x, y, fx, fy].every(n => within(n, -10, 10)) || !within(z, 0, 3) || !within(yaw, -1e4, 1e4) || !within(pitch, -2, 2)) return null;
  const pose = { x, y, z, yaw, pitch, fx, fy, act: ACTS.find(a => a === act) ?? null, cue: null, left: v.left === true } as AvatarPose;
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
    case 'register': return text(m.nick, 40) ? { type: 'register', nick: m.nick, v: Number(m.v) } : null;
    case 'rename': return text(m.nick, 40) ? { type: 'rename', nick: m.nick } : null;
    case 'hello': return text(m.code, 60) ? { type: 'hello', code: m.code, v: Number(m.v) } : null;
    case 'reissue': case 'start': case 'teams': case 'leave': case 'resign': case 'rematch': case 'taunt': case 'drink': case 'chalk': case 'beat': case 'inbox': return { type: m.type };
    // 이모지 하나가 여러 글자로 세어질 수 있어 넉넉히 받고, 방에서 줄인다
    case 'chat': return text(m.text, CHAT.length * 4) ? { type: 'chat', text: m.text } : null;
    case 'feedback': return text(m.text, FEEDBACK.length * 4) && typeof m.touch === 'boolean' ? { type: 'feedback', text: m.text, touch: m.touch } : null;
    case 'discard': return typeof m.id === 'number' && Number.isSafeInteger(m.id) ? { type: 'discard', id: m.id } : null;
    case 'peek': return text(m.room, 12) ? { type: 'peek', room: m.room } : null;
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
