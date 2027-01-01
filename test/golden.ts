// 같은 샷이 Node와 브라우저에서 끝자리까지 같은 결과를 내는지 확인하는 값.
// 테스트는 Node에서, debug.html은 브라우저에서 비교한다.
import { FOUR_BALL_TABLE, THREE_CUSHION_TABLE } from '../shared/physics/constants.ts';
import { simulate } from '../shared/physics/simulate.ts';

export const EXPECTED = 'ca68a84c';

/** 바람을 넣고 계산한 결과 */
export const EXPECTED_GUST = 'a80906a0';

export function fingerprint(windy = false): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < 24; i++) {
    const table = i % 2 ? FOUR_BALL_TABLE : THREE_CUSHION_TABLE;
    const points = [{ x: -0.7, y: 0.1 }, { x: 0.7, y: 0.02 * i }, { x: 0.2, y: -0.3 }, { x: -0.1, y: 0.35 }].slice(0, i % 2 ? 4 : 3);
    const { final, events } = simulate(table, points, 0, {
      dirX: i - 11.5, dirY: (i * 7) % 24 - 11.5, side: (i % 5 - 2) * 0.15, top: (i % 7 - 3) * 0.1, speed: 1 + i % 6, lift: (i % 4) * 0.05,
    }, false, windy ? { t: 0.5, x: 1.2, y: 0.05 * i, dirX: -0.8, dirY: 0.6 } : null);
    // 숫자의 문자열 표기는 배정밀도 값을 빠짐없이 구분한다
    for (const ch of final.map(p => `${p.x},${p.y}`).join() + events.length) hash = Math.imul(hash ^ ch.charCodeAt(0), 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}
