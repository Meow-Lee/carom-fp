// AI끼리 번갈아 치게 해 이닝당 평균 득점(에버리지)을 잰다.
// 사용: node scripts/measure-ai.ts three|four easy|normal|hard 초 [finish]   finish: 마무리 3쿠션만 센다
import { choose } from '../src/game/brain.ts';
import { simulate } from '../shared/physics/simulate.ts';
import { judge } from '../shared/rules/judge.ts';
import { openingBalls, SETUPS } from '../shared/setups.ts';
const [,, kind, level, secs, fin] = process.argv as any;
let balls = openingBalls(kind, 0), cue: 0|1 = 0, pts = 0, inn = 0, run = 0, hr = 0, fouls = 0, t = 0, max = 0, n = 0;
const end = Date.now() + Number(secs) * 1000;
while (Date.now() < end) {
  const a = performance.now(), p = choose({ kind, balls, cue, finishing: !!fin, level }), d = performance.now() - a; t += d; max = Math.max(max, d); n++;
  const r = simulate(SETUPS[kind as 'three'].table, balls, cue, { dirX: Math.cos(p.yaw), dirY: Math.sin(p.yaw), side: p.side, top: p.top, speed: p.speed, lift: Math.sin(p.lift) }, false), j = judge(kind, r.events, cue);
  balls = r.final;
  if (j.foul) fouls++;
  if (j.scored && (!fin || j.cushions >= 3)) { pts++; run++; hr = Math.max(hr, run); } else { run = 0; inn++; cue = (1 - cue) as 0|1; }
}
console.log(kind, level, fin ?? '', `avg ${(pts / Math.max(1, inn)).toFixed(2)} (${pts}/${inn}) shots ${n} highrun ${hr} foul ${(fouls / n * 100).toFixed(0)}% think avg ${(t / n).toFixed(0)}ms max ${max.toFixed(0)}ms`);
