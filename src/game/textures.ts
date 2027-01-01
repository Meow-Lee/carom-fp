// 그림 파일 없이 그려서 쓰는 무늬
import * as THREE from 'three';
import { toThree } from './coords.ts';
import { ROOM } from './player.ts';

/** 벽등의 높이(m) */
export const SCONCE = 1.95;

export function paint(w: number, h: number, draw: (c: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = w; canvas.height = h;
  draw(canvas.getContext('2d')!);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** 회전이 눈에 보이도록 점 여섯 개를 찍은 공 */
export function ballTexture(base: string, dot: string): THREE.CanvasTexture {
  return paint(1024, 512, c => {
    c.fillStyle = base; c.fillRect(0, 0, 1024, 512);
    c.fillStyle = dot;
    for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(128 + i * 256, 256, 36, 0, Math.PI * 2); c.fill(); }
    c.fillRect(0, 0, 1024, 36); c.fillRect(0, 476, 1024, 36);
  });
}

/** 되풀이해도 눈에 띄지 않게 늘 같은 순서로 나오는 난수 */
function dice(seed: number): () => number {
  return () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
}

const repeat = (t: THREE.CanvasTexture, x: number, y: number) => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(x, y); return t; };

/** 나뭇결: 길이 방향의 가는 줄 */
function grain(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, lines: number, roll: () => number): void {
  for (let i = 0; i < lines; i++) {
    const at = y + roll() * h, wave = 1 + roll() * 3;
    c.strokeStyle = roll() < 0.6 ? `rgba(0,0,0,${0.05 + roll() * 0.12})` : `rgba(255,225,190,${0.02 + roll() * 0.05})`;
    c.lineWidth = 0.6 + roll() * 1.6;
    c.beginPath();
    c.moveTo(x, at);
    c.bezierCurveTo(x + w * 0.3, at + wave, x + w * 0.6, at - wave, x + w, at + wave * 0.5);
    c.stroke();
  }
}

/** 천의 잔결. 공을 겨냥하는 데 방해되지 않게 아주 옅다. */
export function clothTexture(): THREE.CanvasTexture {
  return repeat(paint(256, 256, c => {
    const image = c.createImageData(256, 256), roll = dice(7);
    for (let i = 0; i < image.data.length; i += 4) { const v = 238 + roll() * 17; image.data[i] = image.data[i + 1] = image.data[i + 2] = v; image.data[i + 3] = 255; }
    c.putImageData(image, 0, 0);
  }), 8, 8);
}

/** 천을 짠 결의 법선 그림. 실이 빗금으로 지나가는 능직이고, 실마다 굵기가 조금씩 다르다. */
export function clothWeave(): THREE.CanvasTexture {
  const size = 256, roll = dice(5), thick = Array.from({ length: size / 4 }, () => 0.75 + roll() * 0.5), fuzz = Float32Array.from({ length: size * size }, () => roll() * 0.5);
  const at = (x: number, y: number) => {
    x = (x + size) % size; y = (y + size) % size;
    const along = (x + y * 2) % size, thread = Math.floor(along / 4);
    return Math.sin((along % 4 + 0.5) / 4 * Math.PI) * thick[thread] + fuzz[y * size + x];
  };
  const t = repeat(paint(size, size, c => {
    const image = c.createImageData(size, size);
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
      const dx = (at(x - 1, y) - at(x + 1, y)) * 0.5, dy = (at(x, y + 1) - at(x, y - 1)) * 0.5, long = Math.hypot(dx, dy, 1), i = (y * size + x) * 4;
      image.data.set([(dx / long + 1) * 127.5, (dy / long + 1) * 127.5, (1 / long + 1) * 127.5, 255], i);
    }
    c.putImageData(image, 0, 0);
  }), 24, 24);
  t.colorSpace = THREE.NoColorSpace; // 색이 아니라 방향이다
  return t;
}

const plank = (base: string) => paint(1024, 256, c => { c.fillStyle = base; c.fillRect(0, 0, 1024, 256); grain(c, 0, 0, 1024, 256, 260, dice(11)); });

export const woodTexture = () => plank('#9a7a66');

/** 나뭇결을 따라 달라지는 거칠기. 색과 같은 결이라 어두운 줄이 더 반들거린다. */
export function woodGloss(): THREE.CanvasTexture {
  const t = plank('#7c7c7c');
  t.colorSpace = THREE.NoColorSpace;
  return t;
}

/** 벽 아래쪽의 세로 판자 */
export function panelTexture(): THREE.CanvasTexture {
  return repeat(paint(512, 256, c => {
    c.fillStyle = '#d8cfc8'; c.fillRect(0, 0, 512, 256);
    for (let i = 0; i < 4; i++) {
      c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 3; c.strokeRect(i * 128 + 16, 34, 96, 176);
      c.strokeStyle = 'rgba(255,240,220,.35)'; c.lineWidth = 2; c.strokeRect(i * 128 + 19, 37, 96, 176);
    }
  }), 4, 1);
}

/** 벽등이 비춘 자리가 밝고 구석이 어두운 벽 */
export function wallTexture(lamps: number): THREE.CanvasTexture {
  return paint(1024, 512, c => {
    c.fillStyle = '#3d4a43'; c.fillRect(0, 0, 1024, 512);
    c.fillStyle = 'rgba(255,255,255,.025)';
    for (let x = 0; x < 1024; x += 32) c.fillRect(x, 0, 16, 512);
    const y = 512 * (1 - SCONCE / ROOM.height);
    for (let i = 0; i < lamps; i++) {
      // 벽등의 자리(furnish)와 맞춘다: 셋이면 1/6, 3/6, 5/6이고 둘이면 1/4, 3/4
      const x = 1024 * (i + 0.5) / lamps, glow = c.createRadialGradient(x, y, 4, x, y, 230);
      glow.addColorStop(0, 'rgba(255,214,150,.85)'); glow.addColorStop(0.25, 'rgba(240,190,125,.35)'); glow.addColorStop(1, 'rgba(240,190,125,0)');
      c.fillStyle = glow; c.fillRect(0, 0, 1024, 512);
    }
    const corner = c.createLinearGradient(0, 0, 1024, 0);
    corner.addColorStop(0, 'rgba(0,0,0,.4)'); corner.addColorStop(0.12, 'rgba(0,0,0,0)'); corner.addColorStop(0.88, 'rgba(0,0,0,0)'); corner.addColorStop(1, 'rgba(0,0,0,.4)');
    c.fillStyle = corner; c.fillRect(0, 0, 1024, 512);
  });
}

/** 포인트가 그려진 테이블 그림 */
export function diamondChart(c: CanvasRenderingContext2D): void {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = '#e9dfc8'; c.fillRect(0, 0, w, h);
  c.fillStyle = '#4a2d1e'; c.fillRect(46, 50, w - 92, h - 100);
  c.fillStyle = '#1b6499'; c.fillRect(66, 70, w - 132, h - 140);
  c.fillStyle = '#efe6cf';
  for (let i = 0; i <= 8; i++) for (const y of [60, h - 60]) { c.beginPath(); c.arc(66 + (w - 132) * i / 8, y, 3, 0, Math.PI * 2); c.fill(); }
  c.strokeStyle = '#f2eee2'; c.lineWidth = 3; c.setLineDash([9, 7]);
  c.beginPath(); c.moveTo(110, h - 95); c.lineTo(w * 0.62, 70); c.lineTo(w - 66, h * 0.52); c.lineTo(w * 0.66, h - 70); c.lineTo(w * 0.42, h * 0.42); c.stroke();
  for (const [x, y, color] of [[110, h - 95, '#f3efe2'], [w * 0.42, h * 0.42, '#c8201c'], [w * 0.6, h * 0.5, '#f2c21b']] as const) { c.fillStyle = color; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill(); }
}

export function poster(c: CanvasRenderingContext2D, number: string, word: string, color: string): void {
  const { width: w, height: h } = c.canvas;
  c.fillStyle = '#e9dfc8'; c.fillRect(0, 0, w, h);
  c.fillStyle = color; c.beginPath(); c.arc(w / 2, h * 0.42, w * 0.32, 0, Math.PI * 2); c.fill();
  c.textAlign = 'center'; c.textBaseline = 'middle';
  c.fillStyle = '#e9dfc8'; c.font = "bold 230px system-ui, 'Malgun Gothic', sans-serif"; c.fillText(number, w / 2, h * 0.44);
  c.fillStyle = '#2a1a10'; c.font = "bold 84px system-ui, 'Malgun Gothic', sans-serif"; c.fillText(word, w / 2, h * 0.84);
}

export function floorTexture(): THREE.CanvasTexture {
  return repeat(paint(1024, 1024, c => {
    for (let row = 0; row < 8; row++) for (let i = 0; i < 2; i++) {
      const tone = (row * 7 + i * 13 + 20) % 5, left = i * 512 + (row % 3) * 170;
      // 오른쪽 끝에 걸친 널은 왼쪽 끝에서 똑같이 이어져야 반복되는 경계가 보이지 않는다
      for (const x of [left, left - 1024]) {
        c.save();
        c.beginPath(); c.rect(x, row * 128, 510, 126); c.clip();
        c.fillStyle = `hsl(26 32% ${22 + tone * 1.6}%)`;
        c.fillRect(x, row * 128, 510, 126);
        grain(c, x, row * 128, 510, 126, 46, dice(23 + row * 2 + i));
        c.restore();
      }
    }
  }), 5, 4);
}

/** 바닥에 닿은 물건 밑의 옅은 그늘. 자리는 물리 좌표다. */
export function shade(w: number, d: number, x: number, y: number, strength: number): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  shadeMap ??= paint(128, 128, c => {
    const spread = c.createRadialGradient(64, 64, 8, 64, 64, 64);
    spread.addColorStop(0, 'rgba(0,0,0,1)'); spread.addColorStop(0.55, 'rgba(0,0,0,.6)'); spread.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = spread; c.fillRect(0, 0, 128, 128);
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), new THREE.MeshBasicMaterial({ map: shadeMap, transparent: true, opacity: strength, depthWrite: false }));
  mesh.rotation.x = -Math.PI / 2;
  toThree(x, y, 0.004, mesh.position);
  return mesh;
}
let shadeMap: THREE.CanvasTexture | null = null;
