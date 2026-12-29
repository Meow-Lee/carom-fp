// 쿠션 계수 확인용. 구석에서 순회전으로 친 공이 세 번째 쿠션 어디에 닿는지
// 파이브 앤 하프 시스템(출발 50 - 첫 쿠션 = 세 번째 쿠션)과 비교한다.
import { THREE_CUSHION_TABLE as T } from '../shared/physics/constants.ts';
import { cushionContact } from '../shared/physics/cushion.ts';
import { simulate } from '../shared/physics/simulate.ts';

const DIAMOND = T.length / 8;
/** 포인트는 쿠션 날보다 이만큼 뒤에 있다 */
const RAIL = 0.09;
const reach = T.radius * cushionContact(T).c + 0.001;
const start = { x: -T.length / 2 + reach, y: -T.width / 2 + reach };

function thirdRail(first: number, side: number, speed: number): string {
  const aim = { x: T.length / 2 - first / 10 * DIAMOND, y: T.width / 2 + RAIL };
  const r = simulate(T, [start], 0, { dirX: aim.x - start.x, dirY: aim.y - start.y, side, top: 0.1, speed, lift: 0 });
  const rails = r.events.filter(e => e.type === 'cushion');
  const third = rails[2];
  if (!third || rails.slice(0, 3).map(e => e.side).join('') !== '103') return `(${rails.slice(0, 3).map(e => e.side).join('')})`;
  const x = r.frames[Math.round(third.t / 0.005) * 5];
  return ((T.length / 2 - x) / DIAMOND * 10).toFixed(1);
}

for (const speed of [2, 3, 4]) for (const side of [0, 0.2, 0.35]) {
  console.log(`큐 속도 ${speed} 당점 ${side}:`, [20, 30, 40].map(f => `${f}→${thirdRail(f, side, speed)} (기준 ${50 - f})`).join('  '));
}
const lag = simulate(T, [{ x: -T.length / 4, y: 0 }], 0, { dirX: 1, dirY: 0, side: 0, top: 0.2, speed: 6, lift: 0 });
console.log('큐 속도 6 직선 왕복 쿠션 수:', lag.events.length, '시간:', lag.duration.toFixed(1));
