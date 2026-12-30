import * as THREE from 'three';
import { average, needsFinish, POINT_LABEL, sideName } from '../../shared/rules/match.ts';
import type { Match } from '../../shared/rules/match.ts';
import { SETUPS } from '../../shared/setups.ts';
import type { GameKind } from '../../shared/setups.ts';
import { ROOM } from './player.ts';
import type { Pose } from './player.ts';
import { widen } from './shapes.ts';
import { paint } from './textures.ts';

/** 의자가 있는 벽에 걸린 점수판: 벽을 따라간 자리(three의 x)와 가운데 높이, 크기(m) */
export const BOARD = { x: -1.5, z: 1.98, w: 1.72, h: 0.94 };
const PX = { w: 1024, h: 560 };
const FONT = "system-ui, 'Malgun Gothic', sans-serif";
const LED = { on: '#ff5a3c', off: '#2a1512', dim: '#a9b0b5', now: '#8ff0b4', text: '#f3efe2' };

/** 벽에 걸린 전광판. 경기가 바뀔 때만 다시 그린다. */
export class BoardView {
  readonly group = new THREE.Group();
  private readonly map: THREE.CanvasTexture;
  private drawn: { match: Match | null; kind: GameKind } | null = null;

  constructor() {
    this.map = paint(PX.w, PX.h, () => {});
    const shell = new THREE.MeshLambertMaterial({ color: '#17191b' }), edge = new THREE.MeshLambertMaterial({ color: '#5b6166' });
    const block = (w: number, h: number, d: number, material: THREE.Material, z: number) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material); m.position.z = z; this.group.add(m); };
    block(BOARD.w + 0.1, BOARD.h + 0.1, 0.05, edge, 0.025);
    block(BOARD.w + 0.06, BOARD.h + 0.06, 0.03, shell, 0.045);
    // 스스로 빛나는 화면이라 조명을 받지 않고, 색을 눌러 어둡게 만드는 보정도 하지 않는다
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(BOARD.w, BOARD.h), new THREE.MeshBasicMaterial({ map: this.map, toneMapped: false }));
    screen.position.z = 0.062;
    this.group.add(screen);
    this.group.position.set(BOARD.x, BOARD.z, -ROOM.width / 2);
  }

  show(match: Match | null, kind: GameKind): void {
    if (this.drawn?.match === match && this.drawn.kind === kind) return;
    this.drawn = { match, kind };
    drawBoard((this.map.image as HTMLCanvasElement).getContext('2d')!, match, kind);
    this.map.needsUpdate = true;
  }
}

/** 점수판이 화면에 꽉 차게 보이는 자리. aspect는 화면의 가로세로 비율, aside는 오른쪽 버튼을 피해 점수판을 왼쪽으로 미는 거리(m) */
export function boardPose(aspect: number, aside = 0): Pose {
  const fov = 40, half = Math.tan(widen(fov, aspect) * Math.PI / 360);
  const away = Math.max((BOARD.w + 0.2) / (2 * half * aspect), (BOARD.h + 0.55) / (2 * half));
  return { x: BOARD.x + aside, y: ROOM.width / 2 - 0.06 - away, z: BOARD.z, yaw: Math.PI / 2, pitch: 0, fov };
}

/** 숫자마다 켜지는 막대: 위, 오른쪽 위, 오른쪽 아래, 아래, 왼쪽 아래, 왼쪽 위, 가운데 */
const SEGMENTS = [0x3f, 0x06, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 0x07, 0x7f, 0x6f];

/** 전광판 숫자. x는 가운데, y는 위쪽 */
function digits(c: CanvasRenderingContext2D, value: number, x: number, y: number, h: number, room: number, color: string): void {
  const text = String(value).padStart(2, ' '), w = Math.min(h * 0.52, room / (text.length * 1.22 - 0.22)), step = w * 1.22, bar = Math.min(w, h * 0.5) * 0.19;
  const left = x - (step * (text.length - 1) + w) / 2, mid = y + h / 2;
  [...text].forEach((ch, n) => {
    const l = left + n * step, r = l + w, lit = ch === ' ' ? 0 : SEGMENTS[Number(ch)], g = bar * 0.62;
    // 막대는 양 끝이 뾰족한 육각형이다
    const flat = (yy: number) => [[l + g, yy], [l + g + bar / 2, yy - bar / 2], [r - g - bar / 2, yy - bar / 2], [r - g, yy], [r - g - bar / 2, yy + bar / 2], [l + g + bar / 2, yy + bar / 2]];
    const tall = (xx: number, a: number, b: number) => [[xx, a + g], [xx + bar / 2, a + g + bar / 2], [xx + bar / 2, b - g - bar / 2], [xx, b - g], [xx - bar / 2, b - g - bar / 2], [xx - bar / 2, a + g + bar / 2]];
    const top = y + bar / 2, end = y + h - bar / 2, lo = l + bar / 2, hi = r - bar / 2;
    [flat(top), tall(hi, top, mid), tall(hi, mid, end), flat(end), tall(lo, mid, end), tall(lo, top, mid), flat(mid)].forEach((points, i) => {
      c.fillStyle = lit >> i & 1 ? color : LED.off;
      c.beginPath();
      points.forEach(([px, py], k) => k ? c.lineTo(px, py) : c.moveTo(px, py));
      c.fill();
    });
  });
}

export function drawBoard(c: CanvasRenderingContext2D, match: Match | null, kind: GameKind): void {
  const { w, h } = PX;
  /** 칸보다 긴 이름은 말줄임표로 줄인다 */
  const write = (text: string, x: number, y: number, size: number, color: string, room = w, align: CanvasTextAlign = 'center') => {
    c.font = `600 ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align; c.textBaseline = 'middle';
    let short = text;
    while (short.length > 1 && c.measureText(short).width > room) short = `${short.replace(/…$/, '').slice(0, -1)}…`;
    c.fillText(short, x, y);
  };
  c.fillStyle = '#0b0d0e'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#1b2024'; c.fillRect(0, 0, w, 74);
  write(SETUPS[kind].name, 28, 39, 38, LED.text, 260, 'left');
  if (!match) {
    write('연습 중', w - 28, 39, 34, LED.now, 300, 'right');
    write('경기를 시작하면 점수가 나옵니다', w / 2, h / 2 + 34, 44, LED.dim, w - 80);
    return;
  }
  const { sides, players, winner } = match, unit = POINT_LABEL[match.kind], over = winner !== null, wide = w / sides.length, few = sides.length === 2;
  const status = winner === 'draw' ? '무승부' : winner !== null ? `${sideName(match, winner)} 승리` : match.last ? '후구' : needsFinish(match) ? '마무리 3쿠션' : `${Math.min(...players.filter(p => !p.gone).map(p => p.innings)) + 1}이닝`;
  write(status, w - 28, 39, 36, over ? '#ffd98a' : LED.now, 600, 'right');
  sides.forEach((side, s) => {
    const members = players.filter(p => p.side === s), now = !over && players[match.turn].side === s, x = wide * (s + 0.5), room = wide - 44, gone = members.every(p => p.gone);
    c.globalAlpha = gone ? 0.35 : 1;
    if (now) { c.fillStyle = '#12261b'; c.fillRect(wide * s + 8, 84, wide - 16, h - 94); c.strokeStyle = LED.now; c.lineWidth = 5; c.strokeRect(wide * s + 10, 86, wide - 20, h - 98); }
    else if (s > 0) { c.fillStyle = '#2a3036'; c.fillRect(wide * s - 1, 96, 2, h - 116); }
    // 두 편이면 편마다 공이 정해져 있고, 셋 이상이면 지금 치는 사람에게만 있다
    const ball = few ? s : now ? match.ball : null, name = sideName(match, s), size = few ? 40 : 32;
    c.font = `600 ${size}px ${FONT}`;
    const shift = ball === null ? 0 : 22, half = Math.min(room - 2 * shift, c.measureText(name).width) / 2;
    if (ball !== null) { c.fillStyle = ball === 0 ? '#f3efe2' : '#f2c21b'; c.beginPath(); c.arc(x - half - 6, 126, 13, 0, Math.PI * 2); c.fill(); }
    write(name, x + shift - 4, 128, size, now ? LED.now : LED.text, room - 2 * shift);
    digits(c, side.score * unit, x, few ? 168 : 176, few ? 214 : 170, few ? 330 : room - 10, LED.on);
    write(gone ? '빠짐' : `목표 ${side.target * unit}`, x, few ? 414 : 384, few ? 34 : 28, LED.dim, room);
    const innings = members.reduce((n, p) => n + p.innings, 0), mean = (average({ score: side.score, innings }) * unit).toFixed(match.kind === 'three' ? 3 : 1), best = Math.max(...members.map(p => p.highRun)) * unit, run = now ? players[match.turn].run : 0;
    const facts = [['평균', mean], ['하이런', String(best)], run > 1 ? ['연속', String(run)] : ['이닝', String(innings)]];
    if (few) facts.forEach(([label, value], i) => { const at = x + (i - 1) * room / 3; write(label, at, 466, 24, LED.dim, room / 3 - 8); write(value, at, 506, 36, LED.text, room / 3 - 8); });
    else facts.forEach(([label, value], i) => { write(label, x - room / 2 + 12, 428 + i * 40, 25, LED.dim, room / 2, 'left'); write(value, x + room / 2 - 12, 428 + i * 40, 30, LED.text, room / 2, 'right'); });
    c.globalAlpha = 1;
  });
}
