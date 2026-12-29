import { MAX_PLAYERS } from '../../shared/rules/match.ts';
import type { MatchRules } from '../../shared/rules/match.ts';
import { SHOT_SECONDS, TARGET_RANGE as TARGET } from '../../shared/protocol.ts';
import type { GameKind } from '../../shared/setups.ts';
import { clampHeight, HEIGHT } from './player.ts';

export interface PlayerSettings {
  name: string;
  /** 키(cm). 시점에만 쓰고 공의 움직임에는 영향이 없다. */
  height: number;
  /** 종목별 목표: 성공 횟수. 4구 화면에는 10을 곱해 보여 준다. */
  target: Record<GameKind, number>;
}

export interface Settings {
  mode: 'practice' | 'match' | 'online';
  kind: GameKind;
  /** 연습과 온라인은 첫 번째 플레이어로 한다. */
  players: PlayerSettings[];
  /** 한 PC에서 번갈아 치거나 온라인 방을 만들 때의 인원. 네 명이면 두 팀으로 나눌 수 있다 */
  size: number;
  team: boolean;
  rules: MatchRules;
  /** 온라인 샷 제한 시간(초). 0은 없음 */
  seconds: number;
  /** 순위에 들어가는 공식 경기로 방을 만든다 */
  ranked: boolean;
  quality: 'auto' | 'high' | 'low';
  look: number;
  stroke: number;
  volume: number;
  guide: boolean;
}

export const clampTarget = (v: number) => Math.round(Math.min(TARGET.max, Math.max(TARGET.min, v)));

const KEY = 'carom.settings';

export function loadSettings(): Settings {
  let s: any = {};
  try { s = JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}; } catch { /* 저장값이 깨졌으면 기본값을 쓴다 */ }
  const num = (v: unknown, min: number, max: number, or: number) => typeof v === 'number' && v >= min && v <= max ? v : or;
  const player = (_: unknown, i: number): PlayerSettings => {
    const p = s.players?.[i] ?? {};
    // 예전에는 키를 하나만 저장했다
    const height = p.height ?? (i === 0 ? s.height : undefined);
    return {
      name: typeof p.name === 'string' && p.name.trim() ? p.name.slice(0, 12) : `플레이어 ${i + 1}`,
      height: typeof height === 'number' ? clampHeight(height) : HEIGHT.initial,
      target: { three: clampTarget(num(p.target?.three, 1, 100, 10)), four: clampTarget(num(p.target?.four, 1, 100, 10)) },
    };
  };
  return {
    mode: s.mode === 'match' || s.mode === 'online' ? s.mode : 'practice',
    kind: s.kind === 'four' ? 'four' : 'three',
    players: Array.from({ length: MAX_PLAYERS }, player),
    size: s.size === 3 || s.size === 4 ? s.size : 2,
    team: s.team === true,
    rules: { finish: s.rules?.finish !== false, missPenalty: s.rules?.missPenalty === true },
    seconds: SHOT_SECONDS.includes(s.seconds) ? s.seconds : 40,
    ranked: s.ranked === true,
    quality: s.quality === 'high' || s.quality === 'low' ? s.quality : 'auto',
    look: num(s.look, 0.2, 3, 1),
    stroke: num(s.stroke, 0.2, 3, 1),
    volume: num(s.volume, 0, 1, 0.7),
    guide: s.guide === true,
  };
}

export function saveSettings(s: Settings): void {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 저장이 막힌 브라우저에서는 이번에만 쓴다 */ }
}
