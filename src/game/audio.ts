import type { SimEvent } from '../../shared/physics/simulate.ts';

/** 효과음은 파일 없이 바로 만들어 낸다. */
export class Sound {
  volume = 0.7;
  // 만드는 데 0.3초쯤 걸리므로 시작 버튼을 누르기 전에 미리 준비한다
  private ctx = new AudioContext();
  private readonly noise = this.ctx.createBuffer(1, this.ctx.sampleRate * 0.2, this.ctx.sampleRate);
  private readonly off = new AbortController();
  private unlocked = false;
  /** 마지막으로 소리 시계가 간 것을 본 때(ms)와 그 시계(초) */
  private alive = { at: 0, time: -1 };
  private patience = 1000;

  constructor() {
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.watch();
    // 휴대폰은 화면이 잠기거나 전화가 오거나 다른 앱에 다녀오면 소리를 멈추고, 저절로 다시 켜 주지 않는다
    const { signal } = this.off, back = () => this.wake();
    for (const press of ['pointerup', 'touchend', 'click', 'keydown']) window.addEventListener(press, () => this.unlock(), { signal, capture: true, passive: true });
    document.addEventListener('visibilitychange', back, { signal });
    window.addEventListener('pageshow', back, { signal });
  }

  /** 브라우저는 사용자가 누른 뒤에만 소리를 허용한다. 누를 때마다 불러 꺼져 있으면 다시 켠다. */
  unlock(): void {
    this.unlocked = true;
    const now = performance.now(), time = this.ctx.currentTime;
    if (time !== this.alive.time) { this.alive = { at: now, time }; this.patience = 1000; }
    else if (now - this.alive.at > this.patience) this.renew(now);
    this.wake();
  }

  dispose(): void { this.off.abort(); void this.ctx.close(); }

  private wake(): void { if (this.unlocked && !document.hidden && this.ctx.state !== 'running' && this.ctx.state !== 'closed') this.ctx.resume().catch(() => {}); }

  private watch(): void { this.ctx.addEventListener('statechange', () => this.wake(), { signal: this.off.signal }); }

  /** 아이폰은 켜 달라고 해도 안 켜지거나, 켜졌다면서 시계가 멈춰 있을 때가 있다. 그러면 새로 만든다. 만들 때 멈칫하므로 안 될수록 뜸하게 한다. */
  private renew(now: number): void {
    const old = this.ctx;
    this.ctx = new AudioContext();
    this.watch();
    this.alive = { at: now, time: this.ctx.currentTime };
    this.patience *= 2;
    old.close().catch(() => {});
  }

  /** pan은 왼쪽 -1에서 오른쪽 1, distance는 듣는 사람까지의 거리(m) */
  event(e: SimEvent, pan: number, distance: number): void {
    const near = 1 / (1 + distance * 0.5);
    if (e.type === 'ball') this.hit(2600, 0.05, 3500, Math.min(1, e.speed / 3) * near, pan);
    else if (e.type === 'cushion') {
      const level = Math.min(1, e.speed / 4) * 0.8 * near;
      this.hit(110, 0.12, 350, level, pan);
      this.hit(480, 0.05, 750, level * 0.35, pan); // 휴대폰 스피커는 낮은 소리를 거의 못 내므로 중간 음을 섞는다
    }
  }

  cue(speed: number, miscue: boolean): void {
    this.hit(miscue ? 1500 : 750, 0.05, miscue ? 5000 : 1300, 0.3 + 0.5 * Math.min(1, speed / 4), 0);
    if (miscue) this.voice(1900, 1150, 0.16, 2600, 0.12, 0, 0.01); // 삑
  }

  /** 초크를 한 번 문지르는 소리 */
  chalk(): void { this.hit(0, 0.26, 4200, 0.16, 0.15); }

  /** 병을 따는 소리 */
  open(): void {
    this.hit(900, 0.05, 3800, 0.4, 0.1);
    this.hit(0, 0.3, 6500, 0.12, 0.1);
  }

  /** 한 모금 삼키는 소리 */
  gulp(): void { this.hit(170, 0.11, 420, 0.22, 0); }

  /** 채팅이 왔다 */
  pop(): void { this.hit(1250, 0.07, 3000, 0.14, 0); }

  step(): void { this.hit(90, 0.07, 300, 0.25, 0); this.hit(420, 0.06, 750, 0.16, 0); }

  /** 구경꾼이 입으로 부는 소리 */
  blow(): void { this.hit(0, 1.3, 900, 0.4, 0); this.hit(0, 1.1, 2600, 0.14, 0); }

  applause(): void { for (let i = 0; i < 60; i++) this.hit(0, 0.05, 1100 + Math.random() * 1500, 0.09 + Math.random() * 0.08, Math.random() * 1.6 - 0.8, Math.random() * 1.9); }

  /** 멋진 득점: 쿠션을 많이 돌수록 높이 올라가는 짧은 가락과 마지막 화음 */
  fanfare(cushions: number): void {
    const scale = [523, 659, 784, 1047, 1319, 1568], top = Math.min(scale.length, cushions) - 1;
    for (let i = 0; i <= top; i++) this.hit(scale[i], 0.22, scale[i] * 2, 0.34, 0, i * 0.085);
    for (const [n, pan] of [[top, 0], [top - 1, -0.4], [top - 2, 0.4]]) this.hit(scale[n], 0.9, scale[n] * 2, 0.26, pan, (top + 1) * 0.085);
  }

  /** 몇 사람이 "하하하" 웃는 소리 */
  laugh(): void {
    for (const [pitch, start, pan] of [[210, 0, -0.5], [155, 0.12, 0.4], [270, 0.25, 0.1]]) {
      for (let i = 0; i < 6; i++) this.voice(pitch * (1.12 - i * 0.03), pitch * (0.95 - i * 0.03), 0.11, 850, 0.12, pan, start + i * 0.17);
    }
  }

  /** 세러머니: 발 구르기, 손바닥으로 치기, 기합, 디스코의 북과 심벌, 닭 울음, 활시위를 당기고 놓기 */
  dance(sound: 'stomp' | 'slap' | 'shout' | 'beat' | 'hat' | 'cluck' | 'draw' | 'twang'): void {
    if (sound === 'stomp') { this.hit(62, 0.25, 180, 0.9, 0); this.hit(110, 0.1, 500, 0.4, 0); this.hit(420, 0.08, 800, 0.25, 0); }
    else if (sound === 'slap') this.hit(0, 0.07, 1700, 0.6, 0);
    else if (sound === 'beat') { this.hit(70, 0.18, 220, 0.7, 0); this.hit(480, 0.05, 900, 0.22, 0); }
    else if (sound === 'hat') this.hit(0, 0.06, 6500, 0.35, 0);
    else if (sound === 'cluck') { this.voice(430, 620, 0.08, 1300, 0.3, 0, 0); this.voice(520, 900, 0.14, 1700, 0.34, 0, 0.11); }
    else if (sound === 'draw') this.hit(0, 0.5, 700, 0.18, 0);
    else if (sound === 'twang') { this.hit(330, 0.3, 1400, 0.4, 0); this.hit(495, 0.16, 2400, 0.25, 0); this.hit(0, 0.18, 3200, 0.2, 0, 0.03); }
    else for (const pitch of [118, 142]) this.voice(pitch * 1.25, pitch * 0.8, 0.42, 720, 0.4, 0, 0);
  }

  /** 목소리 비슷한 소리: 톱니파를 입 모양에 해당하는 필터에 통과시킨다. */
  private voice(from: number, to: number, length: number, formant: number, level: number, pan: number, delay: number): void {
    const { ctx } = this, gain = level * this.volume;
    if (ctx.state !== 'running' || gain < 0.002) return;
    const t = ctx.currentTime + delay, osc = new OscillatorNode(ctx, { type: 'sawtooth', frequency: from });
    osc.frequency.setValueAtTime(from, t);
    osc.frequency.exponentialRampToValueAtTime(to, t + length);
    const out = new StereoPannerNode(ctx, { pan }), envelope = new GainNode(ctx, { gain: 0 });
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.exponentialRampToValueAtTime(gain, t + length * 0.15);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + length);
    for (const [f, share] of [[formant, 1], [formant * 1.7, 0.6]]) osc.connect(new BiquadFilterNode(ctx, { type: 'bandpass', frequency: f, Q: 4 })).connect(new GainNode(ctx, { gain: share * 2 })).connect(envelope);
    envelope.connect(out).connect(ctx.destination);
    osc.start(t); osc.stop(t + length);
    osc.onended = () => out.disconnect();
  }

  private hit(tone: number, length: number, filter: number, level: number, pan: number, delay = 0): void {
    const { ctx, noise } = this, gain = level * this.volume;
    if (ctx.state !== 'running' || gain < 0.002) return;
    const t = ctx.currentTime + delay;
    const out = new StereoPannerNode(ctx, { pan });
    out.connect(ctx.destination);
    if (tone > 0) {
      const osc = new OscillatorNode(ctx, { frequency: tone });
      osc.connect(this.fade(gain * 0.5, length, out, t));
      osc.start(t); osc.stop(t + length);
    }
    const src = new AudioBufferSourceNode(ctx, { buffer: noise, loop: true });
    const band = new BiquadFilterNode(ctx, { type: 'bandpass', frequency: filter, Q: 0.8 });
    src.connect(band).connect(this.fade(gain, length * 0.5, out, t));
    src.start(t); src.stop(t + length);
    src.onended = () => out.disconnect();
  }

  private fade(level: number, length: number, to: AudioNode, t: number): GainNode {
    const g = new GainNode(this.ctx, { gain: level });
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + length);
    g.connect(to);
    return g;
  }
}
