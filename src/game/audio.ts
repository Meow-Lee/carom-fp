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
  /** 공이 천을 구르는 소리. 공이 움직이는 동안만 있다 */
  private rolling: { ctx: AudioContext; source: AudioBufferSourceNode; low: BiquadFilterNode; level: GainNode; out: StereoPannerNode } | null = null;
  private cloth: AudioBuffer | null = null;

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
    // 낮은 소리마다 400~900Hz를 섞는다. 휴대폰 스피커는 그보다 낮은 소리를 거의 못 낸다
    if (e.type === 'ball') {
      // 세게 부딪칠수록 밝아지는 딱 소리에, 꽉 찬 공의 몸통과 밑의 석판이 울리는 소리를 섞는다
      const hard = Math.min(1, e.speed / 3), level = hard * near;
      this.hit(1650 + 650 * hard, 0.04, 2300 + 2400 * hard, level * 0.85, pan);
      this.hit(820, 0.055, 1000, level * 0.55, pan);
      this.hit(165, 0.1, 300, level * hard * 0.7, pan);
    } else if (e.type === 'cushion') {
      // 고무가 눌렸다 펴지는 길고 낮은 소리. 세게 맞으면 나무틀까지 울린다
      const hard = Math.min(1, e.speed / 4), level = hard * 0.9 * near;
      this.hit(88, 0.2, 260, level, pan);
      this.hit(205, 0.13, 420, level * 0.5, pan);
      this.hit(470, 0.06, 720, level * 0.35, pan);
      if (hard > 0.45) this.hit(138, 0.34, 520, (hard - 0.45) * 0.7 * near, pan);
    }
  }

  /**
   * 공이 구르는 소리를 지금 속도에 맞춘다. 공이 가는 동안 화면마다 부르고, 모두 멈추면 speed를 0으로 부른다.
   * 다른 탭으로 가면 화면이 멈춰 더 부르지 못하므로, 부르지 않으면 0.3초 뒤에 저절로 잦아들게 해 둔다.
   */
  roll(speed: number, pan: number, distance: number): void {
    const { ctx } = this;
    if (this.rolling && (speed <= 0 || this.rolling.ctx !== ctx)) this.hush();
    if (speed <= 0 || ctx.state !== 'running') return;
    const r = this.rolling ??= this.startRolling(), t = ctx.currentTime, fast = Math.min(1, speed / 3.5);
    r.level.gain.cancelScheduledValues(t);
    r.level.gain.setTargetAtTime(0.3 * Math.sqrt(fast) * Math.min(1, speed / 0.15) * this.volume / (1 + distance * 0.5), t, 0.04);
    r.level.gain.setTargetAtTime(0, t + 0.3, 0.05);
    r.low.frequency.setTargetAtTime(260 + 620 * fast, t, 0.05);
    r.out.pan.setTargetAtTime(pan, t, 0.05);
  }

  private startRolling(): NonNullable<Sound['rolling']> {
    const { ctx } = this;
    if (!this.cloth) {
      // 짧은 잡음을 되풀이하면 같은 무늬가 들리므로 길게 만들고, 낮은 쪽을 키워 묵직하게 한다
      this.cloth = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const data = this.cloth.getChannelData(0);
      let slow = 0;
      for (let i = 0; i < data.length; i++) { slow = slow * 0.985 + (Math.random() * 2 - 1) * 0.015; data[i] = slow * 9; }
      // 끝과 처음이 이어지게 한다
      for (let i = 0, n = 2000; i < n; i++) { const k = i / n; data[data.length - n + i] = data[data.length - n + i] * (1 - k) + data[0] * k; }
    }
    const source = new AudioBufferSourceNode(ctx, { buffer: this.cloth, loop: true }), low = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 260, Q: 0.6 });
    const level = new GainNode(ctx, { gain: 0 }), out = new StereoPannerNode(ctx, { pan: 0 });
    source.connect(low).connect(level).connect(out).connect(ctx.destination);
    source.start();
    return { ctx, source, low, level, out };
  }

  private hush(): void {
    const r = this.rolling;
    this.rolling = null;
    if (!r || r.ctx.state === 'closed') return;
    const t = r.ctx.currentTime;
    r.level.gain.cancelScheduledValues(t);
    r.level.gain.setTargetAtTime(0, t, 0.03);
    r.source.stop(t + 0.2);
    r.source.onended = () => r.out.disconnect();
  }

  cue(speed: number, miscue: boolean): void {
    const level = 0.3 + 0.5 * Math.min(1, speed / 4);
    this.hit(miscue ? 1500 : 640, 0.05, miscue ? 5000 : 1150, level, 0);
    if (!miscue) { this.hit(178, 0.1, 340, level * 0.75, 0); this.hit(430, 0.07, 620, level * 0.35, 0); } // 큐와 공의 무게
    if (miscue) this.voice(1900, 1150, 0.16, 2600, 0.12, 0, 0.01); // 삑
  }

  /**
   * 초크를 한 번 비트는 소리. 실제 녹음처럼 높은 쪽(7~10kHz)이 센 마른 소리가 커지다가 끝에서 턱 걸린다.
   * back은 되돌려 비틀 때, whole이 아니면 반만 비튼 짧은 소리다.
   */
  chalk(back: boolean, whole: boolean): void {
    const { ctx } = this, gain = 0.027 * this.volume;
    if (ctx.state !== 'running' || gain === 0) return;
    const rate = ctx.sampleRate, long = whole ? 0.19 : 0.11, n = Math.round(long * rate), buffer = ctx.createBuffer(1, n, rate), data = buffer.getChannelData(0);
    // 가루가 부서지는 알갱이: 불쑥 튀었다가 곧 사그라든다
    const fall = Math.exp(-1 / (0.0011 * rate)), caught = 0.84 + Math.random() * 0.08;
    let grain = 0;
    for (let i = 0; i < n; i++) {
      const t = i / n, swell = Math.sin(Math.PI * t ** 1.7) ** 1.3;
      if (Math.random() < 1100 / rate) grain += Math.random() ** 4 * 3;
      grain *= fall;
      const snap = t > caught ? 2.4 * Math.exp(-(t - caught) * long / 0.006) : 0;
      data[i] = (Math.random() * 2 - 1) * (swell * (0.3 + grain) + snap * (0.4 + grain)) * Math.min(1, (n - i) / 200);
    }
    const src = new AudioBufferSourceNode(ctx, { buffer }), out = new StereoPannerNode(ctx, { pan: 0.15 });
    src.connect(new BiquadFilterNode(ctx, { type: 'highpass', frequency: 1700, Q: 0.5 }))
      .connect(new BiquadFilterNode(ctx, { type: 'peaking', frequency: back ? 7400 : 8800, Q: 0.9, gain: 9 }))
      .connect(new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 12500, Q: 0.5 }))
      .connect(new GainNode(ctx, { gain: gain * (0.65 + Math.random() * 0.7) })).connect(out).connect(ctx.destination);
    src.start();
    src.onended = () => out.disconnect();
  }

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

  /** 구경꾼이 손가락을 물고 부는 휘파람: 올라갔다 내려온다 */
  whistle(): void {
    const { ctx } = this, gain = 0.07 * this.volume;
    if (ctx.state !== 'running' || gain < 0.002) return;
    const t = ctx.currentTime, osc = new OscillatorNode(ctx, { type: 'sine', frequency: 1500 }), envelope = new GainNode(ctx, { gain: 0 }), out = new StereoPannerNode(ctx, { pan: Math.random() * 1.2 - 0.6 });
    osc.frequency.setValueAtTime(1500, t);
    osc.frequency.exponentialRampToValueAtTime(2700, t + 0.16);
    osc.frequency.exponentialRampToValueAtTime(1900, t + 0.42);
    envelope.gain.setValueAtTime(0.0001, t);
    envelope.gain.exponentialRampToValueAtTime(gain, t + 0.05);
    envelope.gain.setValueAtTime(gain, t + 0.3);
    envelope.gain.exponentialRampToValueAtTime(0.0001, t + 0.44);
    osc.connect(envelope).connect(out).connect(ctx.destination);
    osc.start(t); osc.stop(t + 0.46);
    osc.onended = () => out.disconnect();
  }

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
