import type { Point } from '../../shared/physics/ball.ts';
import type { Shot } from '../../shared/physics/cue.ts';
import { FRAME_STRIDE, FRAME_TIME, simulate } from '../../shared/physics/simulate.ts';
import type { SimResult } from '../../shared/physics/simulate.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { GameKind } from '../../shared/setups.ts';
import { EXPECTED, EXPECTED_GUST, fingerprint } from '../../test/golden.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const canvas = $<HTMLCanvasElement>('view');
const ctx = canvas.getContext('2d')!;
const FIELDS = ['angle', 'side', 'top', 'speed', 'lift'] as const;
type Values = Record<(typeof FIELDS)[number], number>;
const input = Object.fromEntries(FIELDS.map(f => [f, $<HTMLInputElement>(f)])) as Record<keyof Values, HTMLInputElement>;
const UNIT: Record<keyof Values, string> = { angle: '°', side: 'R', top: 'R', speed: ' m/s', lift: '°' };

const RAIL = 0.09;
const COLOR = { white: '#f4f1e6', yellow: '#f0c419', red: '#d5312b' };
const PRESETS: { name: string; values: Partial<Values>; balls: Point[] }[] = [
  { name: '밀어치기', values: { angle: 0, top: 0.45, speed: 2.5 }, balls: [{ x: -0.6, y: 0 }, { x: 0, y: 0 }] },
  { name: '끌어치기', values: { angle: 0, top: -0.45, speed: 2.5 }, balls: [{ x: -0.6, y: 0 }, { x: 0, y: 0 }] },
  { name: '회전 없이 쿠션', values: { angle: 45, speed: 2 }, balls: [{ x: -0.6, y: -0.3 }] },
  { name: '오른쪽 회전', values: { angle: 45, side: 0.4, speed: 2 }, balls: [{ x: -0.6, y: -0.3 }] },
  { name: '왼쪽 회전', values: { angle: 45, side: -0.4, speed: 2 }, balls: [{ x: -0.6, y: -0.3 }] },
  { name: '구석에서 세 쿠션', values: { angle: 41.5, side: 0.3, top: 0.1, speed: 3 }, balls: [{ x: -1.38, y: -0.67 }] },
];

let setup = SETUPS.three;
let balls: Point[] = setup.balls.map(p => ({ ...p }));
let result: SimResult;
let playFrom: number | null = null;

const values = () => Object.fromEntries(FIELDS.map(f => [f, Number(input[f].value)])) as Values;

function shot(): Shot {
  const v = values(), rad = Math.PI / 180;
  return { dirX: Math.cos(v.angle * rad), dirY: Math.sin(v.angle * rad), side: v.side, top: v.top, speed: v.speed, lift: Math.sin(v.lift * rad) };
}

/** 샷을 다시 계산하고 설명을 갱신한다. */
function update() {
  playFrom = null;
  const v = values();
  for (const f of FIELDS) (input[f].nextElementSibling as HTMLOutputElement).value = v[f] + UNIT[f];
  const began = performance.now();
  result = simulate(setup.table, balls, 0, shot());
  const took = performance.now() - began;
  const names = ['흰 공', '노란 공', '빨간 공', '빨간 공 2'];
  const story = result.events.filter(e => e.type === 'miscue' || (e.type === 'ball' ? e.a === 0 : e.ball === 0)).slice(0, 14)
    .map(e => e.type === 'miscue' ? '미스큐' : e.type === 'cushion' ? '쿠션' : names[e.b]);
  $('info').textContent = `흰 공: ${story.join(' → ') || '아무것도 맞지 않음'} · ${result.duration.toFixed(1)}초 · 계산 ${took.toFixed(0)}ms`;
  draw();
}

const scale = () => canvas.width / (setup.table.length + 2 * RAIL);
const toScreen = (p: Point) => ({ x: canvas.width / 2 + p.x * scale(), y: canvas.height / 2 - p.y * scale() });

function draw(now = performance.now()) {
  const { table, colors } = setup, s = scale(), n = balls.length;
  const last = result.frames.length / (n * FRAME_STRIDE) - 1;
  const at = playFrom === null ? 0 : Math.min(last, (now - playFrom) / 1000 / FRAME_TIME);

  ctx.fillStyle = '#4a2f1d';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#1d5f8a';
  ctx.fillRect(RAIL * s, RAIL * s, table.length * s, table.width * s);
  ctx.fillStyle = '#e8dcc0';
  for (let i = 0; i <= 8; i++) for (const side of [-1, 1]) dot({ x: (i / 8 - 0.5) * table.length, y: side * (table.width + RAIL) / 2 }, 0.006);
  for (let i = 1; i < 4; i++) for (const side of [-1, 1]) dot({ x: side * (table.length + RAIL) / 2, y: (i / 4 - 0.5) * table.width }, 0.006);

  for (let b = 0; b < n; b++) {
    ctx.strokeStyle = COLOR[colors[b]];
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = Math.max(1, 0.004 * s);
    ctx.beginPath();
    for (let f = 0; f <= last; f++) {
      const o = (f * n + b) * FRAME_STRIDE, p = toScreen({ x: result.frames[o], y: result.frames[o + 1] });
      if (f) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.globalAlpha = 0.3;
    ctx.fillStyle = COLOR[colors[b]];
    dot(result.final[b], table.radius);
    ctx.globalAlpha = 1;
    const f = Math.min(last - 1, Math.floor(at)), k = at - f;
    const o = (f * n + b) * FRAME_STRIDE, q = o + n * FRAME_STRIDE;
    dot({ x: result.frames[o] * (1 - k) + result.frames[q] * k, y: result.frames[o + 1] * (1 - k) + result.frames[q + 1] * k }, table.radius);
  }
  if (playFrom !== null && at < last) requestAnimationFrame(draw);
}

function dot(p: Point, r: number) {
  const c = toScreen(p);
  ctx.beginPath();
  ctx.arc(c.x, c.y, r * scale(), 0, Math.PI * 2);
  ctx.fill();
}

function resize() {
  const ratio = (setup.table.width + 2 * RAIL) / (setup.table.length + 2 * RAIL);
  canvas.width = Math.round(canvas.clientWidth * devicePixelRatio);
  canvas.height = Math.round(canvas.width * ratio);
  canvas.style.height = `${canvas.clientWidth * ratio}px`;
}

const play = () => { playFrom = performance.now(); draw(); };

for (const f of FIELDS) input[f].addEventListener('input', update);
$('go').addEventListener('click', play);
$('keep').addEventListener('click', () => { balls = result.final.map(p => ({ ...p })); update(); });
$<HTMLSelectElement>('table').addEventListener('change', e => {
  setup = SETUPS[(e.target as HTMLSelectElement).value as GameKind];
  balls = setup.balls.map(p => ({ ...p }));
  resize(); update();
});
for (const p of PRESETS) {
  const button = document.createElement('button');
  button.textContent = p.name;
  button.addEventListener('click', () => {
    const v = { angle: 0, side: 0, top: 0, speed: 3, lift: 0, ...p.values };
    for (const f of FIELDS) input[f].value = String(v[f]);
    balls = p.balls.map(q => ({ ...q }));
    update(); play();
  });
  $('presets').append(button);
}
addEventListener('keydown', e => { if (e.code === 'Space') { e.preventDefault(); play(); } });
addEventListener('resize', () => { resize(); draw(); });

let drag = -1;
function pointer(e: PointerEvent): Point {
  const box = canvas.getBoundingClientRect(), k = canvas.width / box.width;
  return { x: ((e.clientX - box.left) * k - canvas.width / 2) / scale(), y: -((e.clientY - box.top) * k - canvas.height / 2) / scale() };
}
function move(e: PointerEvent) {
  const p = pointer(e), R = setup.table.radius;
  if (drag >= 0) {
    const mx = setup.table.length / 2 - R, my = setup.table.width / 2 - R;
    const q = { x: Math.max(-mx, Math.min(mx, p.x)), y: Math.max(-my, Math.min(my, p.y)) };
    if (balls.every((b, i) => i === drag || Math.hypot(b.x - q.x, b.y - q.y) > 2 * R)) balls[drag] = q;
  } else {
    input.angle.value = String(Math.atan2(p.y - balls[0].y, p.x - balls[0].x) * 180 / Math.PI);
  }
  update();
}
canvas.addEventListener('pointerdown', e => {
  const p = pointer(e);
  drag = balls.findIndex(b => Math.hypot(b.x - p.x, b.y - p.y) < setup.table.radius * 1.5);
  canvas.setPointerCapture(e.pointerId);
  move(e);
});
canvas.addEventListener('pointermove', e => { if (canvas.hasPointerCapture(e.pointerId)) move(e); });

const got = `${fingerprint()} ${fingerprint(true)}`, want = `${EXPECTED} ${EXPECTED_GUST}`;
$('same').textContent = got === want ? `서버(Node)와 계산 결과 일치: ${got}` : `서버(Node)와 계산 결과 다름: ${got} (기준 ${want})`;
resize();
update();
