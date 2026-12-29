import * as THREE from 'three';

const FONT = "system-ui, 'Malgun Gothic', sans-serif";
const W = 512, H = 256, NAME = 34, SAY = 32, WIDE = 440, LINES = 4;
/** 화면 위쪽의 점수판을 피해 그림이 올라갈 수 있는 끝(화면 가운데 0, 맨 위 1)과, 이보다 더 끌어내리지 않는 거리 */
const CEILING = 0.72, PULL = 0.6;
/** 말풍선이 떠 있는 시간(초) */
const STAY = 7;

/** 사람 머리 위의 이름표와 말풍선. 멀어져도 읽을 수 있게 화면에서 늘 같은 크기로 보인다. */
export class Label {
  readonly sprite: THREE.Sprite;
  private readonly canvas = Object.assign(document.createElement('canvas'), { width: W, height: H });
  private readonly texture = new THREE.CanvasTexture(this.canvas);
  private name = '';
  private text = '';
  private left = 0;
  /** 그림에서 실제로 쓰는 높이(0~1) */
  private used = 0;
  private readonly eye = new THREE.Vector3();

  constructor() {
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.texture, transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    this.sprite.center.set(0.5, 0);
    this.sprite.renderOrder = 3;
    this.sprite.visible = false;
  }

  setName(name: string): void { if (name !== this.name) { this.name = name; this.draw(); } }

  say(text: string): void { this.text = text; this.left = STAY; this.draw(); }

  /** crown은 정수리 위의 자리다. 사람이 비치면 이름표도 같이 비친다. */
  update(crown: THREE.Vector3 | null, camera: THREE.PerspectiveCamera, alpha: number, dt: number): void {
    if (this.left > 0 && (this.left -= dt) <= 0) { this.text = ''; this.draw(); }
    this.sprite.visible = crown !== null && this.name !== '';
    if (!crown) return;
    this.sprite.position.copy(crown);
    // 화면 높이의 1/5을 그림 한 장의 높이로 쓴다
    const h = 0.2 * 2 * Math.tan(camera.fov * Math.PI / 360) * Math.max(0.8, crown.distanceTo(camera.position));
    this.sprite.scale.set(h * W / H, h, 1);
    this.eye.copy(crown).applyMatrix4(camera.matrixWorldInverse);
    const half = -this.eye.z * Math.tan(camera.fov * Math.PI / 360), over = (this.eye.y + h * this.used) / Math.max(0.01, half) - CEILING;
    if (over > 0 && over < PULL) this.sprite.position.addScaledVector(this.eye.set(0, 1, 0).transformDirection(camera.matrixWorld), -over * half);
    this.sprite.material.opacity = alpha;
  }

  private draw(): void {
    const c = this.canvas.getContext('2d')!;
    c.clearRect(0, 0, W, H);
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `600 ${NAME - 8}px ${FONT}`;
    c.lineWidth = 5;
    c.lineJoin = 'round';
    c.strokeStyle = '#000c';
    c.fillStyle = '#fff';
    c.strokeText(this.name, W / 2, H - NAME / 2);
    c.fillText(this.name, W / 2, H - NAME / 2);
    this.used = NAME / H;
    if (this.text) {
      c.font = `${SAY - 7}px ${FONT}`;
      const lines = wrap(c, this.text), w = Math.max(...lines.map(l => c.measureText(l).width)) + 32, h = lines.length * SAY + 16, bottom = H - NAME - 12;
      this.used = (H - bottom + h) / H;
      c.fillStyle = '#f6f3ea';
      c.beginPath();
      c.roundRect((W - w) / 2, bottom - h, w, h, 12);
      c.moveTo(W / 2 - 9, bottom - 1); c.lineTo(W / 2, bottom + 9); c.lineTo(W / 2 + 9, bottom - 1);
      c.fill();
      c.fillStyle = '#16191c';
      lines.forEach((l, i) => c.fillText(l, W / 2, bottom - h + 8 + SAY * (i + 0.5)));
    }
    this.texture.needsUpdate = true;
  }

  dispose(): void { this.texture.dispose(); this.sprite.material.dispose(); }
}

/** 칸에 맞게 줄을 나눈다. 한글은 띄어 쓴 곳이 적어 글자 단위로 자르고, 넘치면 줄임표를 단다. */
function wrap(c: CanvasRenderingContext2D, text: string): string[] {
  const lines = [''];
  for (const { segment } of new Intl.Segmenter('ko').segment(text)) {
    const now = lines[lines.length - 1];
    if (c.measureText(now + segment).width <= WIDE) { lines[lines.length - 1] = now + segment; continue; }
    if (lines.length === LINES) { lines[LINES - 1] = `${now.slice(0, -1)}…`; break; }
    lines.push(segment.trimStart());
  }
  return lines;
}
