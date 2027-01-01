import type { MatchRules } from '../../shared/rules/match.ts';
import { SHOT_SECONDS, TARGET_RANGE as TARGET } from '../../shared/protocol.ts';
import type { GameKind } from '../../shared/setups.ts';
import { LEVELS } from './brain.ts';
import type { Level } from './brain.ts';
import { clampHeight, HEIGHT } from './player.ts';
import { VENUES } from './venue.ts';
import type { Venue } from './venue.ts';

export interface Settings {
  mode: 'ai' | 'online';
  kind: GameKind;
  /** 키(cm). 시점에만 쓰고 공의 움직임에는 영향이 없다. */
  height: number;
  /** 주로 큐를 쥐는 손 */
  left: boolean;
  /** 종목별 목표: 성공 횟수. 4구 화면에는 10을 곱해 보여 준다. */
  target: Record<GameKind, number>;
  /** mode가 ai일 때 상대 없이 혼자 친다. 메뉴에서는 따로 고르는 방식으로 보인다 */
  solo: boolean;
  /** AI 상대의 실력 */
  level: Level;
  /** 온라인 방을 만들 때의 인원. 네 명이면 두 팀으로 나눌 수 있다 */
  size: number;
  team: boolean;
  rules: MatchRules;
  /** 온라인 샷 제한 시간(초). 0은 없음 */
  seconds: number;
  /** 순위에 들어가는 공식 경기로 방을 만든다 */
  ranked: boolean;
  quality: 'auto' | 'high' | 'low';
  volume: number;
  /** 당구를 치는 장소. 보이는 모습만 다르다 */
  venue: Venue;
  /** AI 대전과 혼자 치기에서 내 공의 예상 경로를 본다 */
  guide: boolean;
  /** 휴대폰에서 시작할 때 전체 화면으로 바꾼다 */
  full: boolean;
  /** 전체 화면일 때의 방향. free는 휴대폰을 든 대로 */
  turn: 'free' | 'landscape' | 'portrait';
}

export const clampTarget = (v: number) => Math.round(Math.min(TARGET.max, Math.max(TARGET.min, v)));

const KEY = 'carom.settings';

export function loadSettings(): Settings {
  let s: any = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 저장값이 깨졌으면 기본값을 쓴다 */ }
  const num = (v: unknown, min: number, max: number, or: number) => typeof v === 'number' && v >= min && v <= max ? v : or;
  // 예전에는 한 PC에서 번갈아 치는 사람마다 따로 저장했다
  const { height = s.height, target = s.target } = s.players?.[0] ?? {};
  return {
    mode: s.mode === 'online' ? 'online' : 'ai',
    kind: s.kind === 'four' ? 'four' : 'three',
    height: typeof height === 'number' ? clampHeight(height) : HEIGHT.initial,
    left: s.left === true,
    target: { three: clampTarget(num(target?.three, 1, 100, 10)), four: clampTarget(num(target?.four, 1, 100, 10)) },
    solo: s.solo === true || s.mode === 'practice', // 예전에는 혼자 연습이 따로 있었다
    level: LEVELS.includes(s.level) ? s.level : 'normal',
    size: s.size === 3 || s.size === 4 ? s.size : 2,
    team: s.team === true,
    rules: { finish: s.rules?.finish !== false, missPenalty: s.rules?.missPenalty === true },
    seconds: SHOT_SECONDS.includes(s.seconds) ? s.seconds : 40,
    ranked: s.ranked === true,
    quality: s.quality === 'high' || s.quality === 'low' ? s.quality : 'auto',
    volume: num(s.volume, 0, 1, 0.7),
    venue: VENUES.includes(s.venue) ? s.venue : 'club',
    guide: s.guide === true,
    full: s.full !== false,
    turn: s.turn === 'landscape' || s.turn === 'portrait' ? s.turn : 'free',
  };
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장이 막힌 브라우저에서는 이번에만 쓴다 */ }
}
