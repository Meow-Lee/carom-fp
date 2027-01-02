// 용보의 그림을 그린다. 사용: node scripts/people/joseon-dragon.mjs <결과.png>   몸을 둥글게 감은 다섯 발톱의 용, 여의주, 구름, 물결
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { withBrowser } from '../browser.ts';
const out = process.argv[2], S = 1024, C = S / 2, el = [], P = (x, y) => `${x.toFixed(1)},${y.toFixed(1)}`;
const gold = '#e3b64c', pale = '#f8dd8c', deep = '#8c5a1c', ink = '#4a1014', ground = '#8e1c24', jade = '#7fb09a', navy = '#33507f', white = '#f3e8cf';
const add = s => el.push(s), line = (d, c, w, f = 'none') => add(`<path d="${d}" fill="${f}" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`);
add(`<rect width="${S}" height="${S}" fill="${gold}"/><circle cx="${C}" cy="${C}" r="${C - 26}" fill="${ground}"/><circle cx="${C}" cy="${C}" r="${C - 42}" fill="none" stroke="${pale}" stroke-width="7"/>`);
// 구름: 소용돌이 셋을 붙인 모양
const cloud = (x, y, k, c, a = 0) => { const curl = (dx, dy, r) => { let d = ''; for (let i = 0; i <= 26; i++) { const t = i / 26 * 4.6 * Math.PI / 2.1, q = r * (1 - t / 9); d += (i ? 'L' : 'M') + P(dx + Math.cos(t + 2.6) * q, dy + Math.sin(t + 2.6) * q); } return d; }; add(`<g transform="translate(${x} ${y}) rotate(${a}) scale(${k})"><path d="M-78,18 Q-70,-16 -40,-14 Q-30,-46 0,-44 Q30,-46 40,-14 Q70,-16 78,18 Q40,30 0,24 Q-40,30 -78,18Z" fill="${c}" stroke="${pale}" stroke-width="6"/><path d="${curl(-38, 6, 17)}" fill="none" stroke="${white}" stroke-width="6"/><path d="${curl(0, -14, 21)}" fill="none" stroke="${white}" stroke-width="6"/><path d="${curl(38, 6, 17)}" fill="none" stroke="${white}" stroke-width="6"/></g>`); };
for (const [x, y, k, c, a] of [[300, 150, .95, jade, -28], [800, 190, .8, navy, 40], [905, 560, .72, jade, 84], [118, 560, .72, navy, -84]]) cloud(x, y, k, c, a);
// 몸: 머리에서 나와 S자로 꿈틀댄다. 작게 보여도 용으로 읽히게 굵고 단순하게 그린다
const way = [[455, 372], [560, 262], [720, 262], [800, 400], [700, 530], [510, 575], [330, 640], [285, 775], [420, 868], [610, 842], [720, 740], [850, 700]], N = 260;
const spine = [...Array(N + 1)].map((_, i) => { const t = i / N * (way.length - 1), k = Math.min(way.length - 2, Math.floor(t)), u = t - k, p = [k - 1, k, k + 1, k + 2].map(q => way[Math.max(0, Math.min(way.length - 1, q))]); return [0, 1].map(d => 0.5 * (2 * p[1][d] + (p[2][d] - p[0][d]) * u + (2 * p[0][d] - 5 * p[1][d] + 4 * p[2][d] - p[3][d]) * u * u + (3 * p[1][d] - p[0][d] - 3 * p[2][d] + p[3][d]) * u ** 3)); });
const wide = t => 50 + 20 * Math.sin(Math.min(1, t / 0.5) * Math.PI) * 0.9 - 42 * Math.max(0, (t - 0.45) / 0.55) ** 1.3, nrm = i => { const a = spine[Math.max(0, i - 1)], b = spine[Math.min(N, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; };
const side = (i, k) => { const n = nrm(i), w = wide(i / N) * k; return [spine[i][0] + n[0] * w, spine[i][1] + n[1] * w]; };
// 다리: 몸에서 나와 꺾이고, 발톱은 다섯
const leg = (x, y, kx, ky, ex, ey) => {
  const b = Math.atan2(ey - ky, ex - kx), d = `M${P(x, y)} Q${P(kx, ky)} ${P(ex, ey)}`; line(d, ink, 62); 
  for (let j = 0; j < 5; j++) { const q = b + (j - 2) * 0.66, e = [ex + Math.cos(q) * 66, ey + Math.sin(q) * 66], m = [ex + Math.cos(q + 0.4) * 42, ey + Math.sin(q + 0.4) * 42]; line(`M${P(ex, ey)} Q${P(...m)} ${P(...e)}`, ink, 30); line(`M${P(ex, ey)} Q${P(...m)} ${P(...e)}`, white, 16); }
  line(d, gold, 44); add(`<circle cx="${ex}" cy="${ey}" r="27" fill="${gold}" stroke="${ink}" stroke-width="7"/>`);
};
leg(790, 420, 870, 430, 888, 372); leg(640, 560, 640, 640, 590, 690); leg(300, 690, 210, 690, 180, 748); leg(560, 850, 600, 900, 690, 905);
// 꼬리 끝의 갈기
{ const [x, y] = spine[N], a0 = -0.25; for (let j = -2; j <= 2; j++) { const a = a0 + j * 0.5, d = `M${P(x - 14, y)} Q${P(x + Math.cos(a + .4) * 44, y + Math.sin(a + .4) * 44)} ${P(x + Math.cos(a) * 92, y + Math.sin(a) * 92)}`; line(d, ink, 32); line(d, j % 2 ? jade : pale, 19); } }
for (let i = 10; i < N - 8; i += 11) { const a = side(i - 5, -0.9), b = side(i + 5, -0.9), q = side(i + 6, -1.62); add(`<path d="M${P(...a)} L${P(...q)} L${P(...b)}Z" fill="${jade}" stroke="${ink}" stroke-width="7" stroke-linejoin="round"/>`); }
const hull = k => 'M' + [...Array(N + 1).keys()].map(i => P(...side(i, k))).join('L') + 'L' + [...Array(N + 1).keys()].reverse().map(i => P(...side(i, -k))).join('L') + 'Z';
add(`<path d="${hull(1.16)}" fill="${ink}"/><path d="${hull(0.98)}" fill="${gold}"/>`);
add(`<path d="M${[...Array(N + 1).keys()].map(i => P(...side(i, 0.97))).join('L')}L${[...Array(N + 1).keys()].reverse().map(i => P(...side(i, 0.5))).join('L')}Z" fill="${pale}"/>`);   // 배
for (let i = 4; i < N; i += 6) line(`M${P(...side(i, 0.95))} L${P(...side(i, 0.52))}`, deep, 5);
for (let i = 6; i < N - 6; i += 9) for (const k of [-0.62, -0.05]) { const [x, y] = side(i + (k < -0.3 ? 4 : 0), k), r = wide(i / N) * 0.33, n = nrm(i), a = Math.atan2(n[1], n[0]) * 180 / Math.PI; add(`<path d="M${-r},0 A${r},${r} 0 0 0 ${r},0" transform="translate(${x} ${y}) rotate(${a})" fill="${pale}" stroke="${deep}" stroke-width="6"/>`); }
// 머리: 왼쪽을 보는 옆얼굴을 크게
const g = (body, x = 408, y = 388, k = 1.18) => add(`<g transform="translate(${x} ${y}) scale(${k})" stroke-linejoin="round" stroke-linecap="round">${body}</g>`), two = (d, w, c, o = 12) => `<path d="${d}" fill="none" stroke="${ink}" stroke-width="${w + o}"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}"/>`;
g([[150, -8, 60, -30], [176, 40, 70, 6], [160, 92, 66, 52], [112, 130, 50, 84], [52, 146, 16, 96]].map(([x, y, a, b], i) => two(`M20,10 Q${a},${b} ${x},${y}`, 24, i % 2 ? pale : jade)).join('')
  + two('M34,-62 Q70,-130 150,-150 M78,-112 Q92,-150 84,-178', 17, white)
  + `<path d="M70,20 L-60,40 L-178,20 L-170,62 L-40,92 L60,70Z" fill="#b5322c" stroke="${ink}" stroke-width="8"/>`
  + `<path d="M62,18 C70,96 -10,126 -80,118 C-140,112 -176,92 -168,66 C-120,82 -70,74 -30,52Z" fill="${gold}" stroke="${ink}" stroke-width="10"/>`
  + `<path d="M-150,72 l10,-26 l12,28Z M-112,78 l10,-24 l12,23Z" fill="${white}" stroke="${ink}" stroke-width="4"/>`
  + `<path d="M84,24 C98,-60 40,-104 -26,-88 C-62,-82 -74,-60 -104,-56 C-132,-54 -140,-78 -172,-74 C-214,-66 -222,-14 -196,10 C-170,30 -100,26 -58,38 C-20,52 50,64 84,24Z" fill="${gold}" stroke="${ink}" stroke-width="10"/>`
  + `<path d="M-176,16 l10,30 l14,-28Z M-136,20 l9,24 l13,-22Z M-98,24 l8,20 l12,-16Z" fill="${white}" stroke="${ink}" stroke-width="4"/>`
  + two('M-86,-64 Q-40,-104 24,-74', 16, jade) + `<ellipse cx="-30" cy="-36" rx="27" ry="23" fill="${white}" stroke="${ink}" stroke-width="9"/><circle cx="-38" cy="-34" r="12" fill="${ink}"/><circle cx="-180" cy="-38" r="11" fill="${ink}"/>`
  + two('M-186,-8 C-240,10 -214,76 -262,92', 10, pale) + two('M-70,116 q-14,30 -46,40 M-36,118 q-4,34 -28,54', 13, white));
// 여의주와 불꽃
for (let j = 0; j < 5; j++) { const a = Math.PI * 0.75 + (j - 2) * 0.55; line(`M${P(168 + Math.cos(a) * 20, 300 + Math.sin(a) * 20 - 40)} q${Math.cos(a + .5) * 30},${Math.sin(a + .5) * 30 - 10} ${Math.cos(a) * 44},${Math.sin(a) * 44 - 24}`, '#e0603a', 15); }
add(`<circle cx="168" cy="262" r="33" fill="${white}" stroke="${ink}" stroke-width="9"/><circle cx="158" cy="252" r="11" fill="#fff"/>`);
writeFileSync(out + '.html', `<body style="margin:0;background:transparent"><svg width="${S}" height="${S}" viewBox="0 0 ${S} ${S}">${el.join('')}</svg>`);
await withBrowser('chrome', `${S},${S}`, async p => { await p.send('Emulation.setDeviceMetricsOverride', { width: S, height: S, deviceScaleFactor: 1, mobile: false }); await p.send('Page.navigate', { url: pathToFileURL(out + '.html').href }); await new Promise(r => setTimeout(r, 700)); writeFileSync(out, Buffer.from((await p.send('Page.captureScreenshot')).data, 'base64')); });
process.exit(0);
