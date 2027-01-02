// Blender에서 만든 인물(면, 뼈 무게, 관절 자리)을 게임의 뼈대에 이어 GLB로 만든다.
// 게임은 뼈 이름으로 몸을 움직이고 동작은 첫 모델(hoodie)의 회전만 쓴다. 그래서 뼈마다 "팔다리에 대한 뼈의 방향"이 hoodie와 같아야 한다.
// 사용: node scripts/people/rig.ts <재료.json> <그림이 든.glb 또는 그림.webp> <결과.glb>   (재료를 만드는 법은 docs/development.md)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';

const [from, painted, out] = process.argv.slice(2);
if (!out) throw new Error('재료, 그림이 든 GLB, 결과의 경로를 차례로 적어 주세요');
interface Source { bones: Record<string, [number[], number[]]>; tris: number[][]; uv: number[][][]; normal: number[][][]; position: number[][]; weight: Record<string, number>[]; part?: number[]; /** 모자를 뺀 키(m)와, 그림에서 가장 밝은 칸의 UV. 없으면 모델의 맨 위로 잰다 */ tall?: number; light?: [number, number] }
const src: Source = JSON.parse(readFileSync(from, 'utf8'));
const open = (path: string) => { const b = readFileSync(path), n = b.readUInt32LE(12); return { json: JSON.parse(String(b.subarray(20, 20 + n))), bin: b.subarray(28 + n) }; };
const base = open(join(import.meta.dirname, '../../public/models/hoodie.glb')), { nodes } = base.json, all: number[] = base.json.skins[0].joints;
// 얼굴의 뼈(face.ts)는 이 몸에 맞춰 새로 단다. 늘 맨 뒤에 있다
const plain = all.filter(j => !/^(Jaw|Lip|Mouth)/.test(nodes[j].name)), extra = new Set(all.filter(j => !plain.includes(j)));
for (const n of nodes) if (n.children) n.children = n.children.filter((c: number) => !extra.has(c));
if (extra.size) nodes.length = Math.min(...extra);
const joints = plain, names = joints.map(j => nodes[j].name as string);
const parent = new Map<string, string>();
for (const n of nodes) for (const c of n.children ?? []) parent.set(nodes[c].name, n.name);

// 게임 뼈대의 기준 자세: 위는 z, 앞은 -y, 1m가 0.01
const ibm = base.json.accessors[base.json.skins[0].inverseBindMatrices], view = base.json.bufferViews[ibm.bufferView], start = (view.byteOffset ?? 0) + (ibm.byteOffset ?? 0);
const game = new Map(names.map((name, k) => {
  const at = new Vector3(), turn = new Quaternion();
  new Matrix4().fromArray(Array.from({ length: 16 }, (_, i) => base.bin.readFloatLE(start + (k * 16 + i) * 4))).invert().decompose(at, turn, new Vector3());
  return [name, { at, turn }];
}));
const G = (n: string) => game.get(n)!.at;

// ---------- 관절의 자리 ----------
const head = (b: string) => new Vector3(...src.bones[b][0]), tail = (b: string) => new Vector3(...src.bones[b][1]);
/** 골반의 높이를 hoodie와 맞추면, 몸통과 발의 자리까지 든 걷기 동작을 그대로 쓸 수 있다 */
const size = G('UpperLeg.L').z / head('upperleg01.L').z;
const spot = new Map<string, Vector3>(), put = (n: string, v: Vector3) => spot.set(n, v.multiplyScalar(size));
/** 등뼈를 따라 높이 z인 곳 */
const spine = ['spine05', 'spine04', 'spine03', 'spine02', 'spine01', 'neck01'].map(head), along = (z: number) => {
  const i = Math.max(1, spine.findIndex(p => p.z >= z)), a = spine[i - 1], b = spine[i];
  return a.clone().lerp(b, (z - a.z) / (b.z - a.z)).setX(0);
};
const FINGERS = [['Index', 2, 1], ['Middle', 3, 2], ['Ring', 4, 3], ['Pinky', 5, 4]] as const;
for (const s of ['L', 'R']) {
  put(`UpperLeg.${s}`, head(`upperleg01.${s}`)); put(`LowerLeg.${s}`, head(`lowerleg01.${s}`));
  const foot = head(`foot.${s}`);
  put(`Foot.${s}`, foot.clone().setZ(G(`Foot.${s}`).z / size)); put(`PT.${s}`, G(`PT.${s}`).clone().divideScalar(size));
  put(`Shoulder.${s}`, head(`clavicle.${s}`)); put(`UpperArm.${s}`, head(`upperarm01.${s}`)); put(`LowerArm.${s}`, head(`lowerarm01.${s}`)); put(`Wrist.${s}`, head(`wrist.${s}`));
  for (const [f, n, m] of FINGERS) { put(`${f}1.${s}`, head(`metacarpal${m}.${s}`)); for (const j of [1, 2, 3]) put(`${f}${j + 1}.${s}`, head(`finger${n}-${j}.${s}`)); }
  for (const j of [1, 2, 3]) put(`Thumb${j}.${s}`, head(`finger1-${j}.${s}`));
}
const hips = spot.get('UpperLeg.L')!.clone().add(spot.get('UpperLeg.R')!).multiplyScalar(0.5), body = hips.clone().add(G('Body').clone().sub(G('UpperLeg.L')).setX(0));
spot.set('Body', body); spot.set('Root', G('Root').clone());
spot.set('Hips', body.clone().add(G('Hips').clone().sub(G('Body')))); put('Neck', head('neck01').setX(0)); put('Head', head('head').setX(0));
for (const n of ['Abdomen', 'Torso', 'Chest']) { const k = (G(n).z - G('Body').z) / (G('Neck').z - G('Body').z); put(n, along((body.z + (spot.get('Neck')!.z - body.z) * k) / size)); }

// ---------- 뼈의 방향 ----------
// 기준 자세가 달라도(게임은 T자, 재료는 팔을 비스듬히 내린 자세) 뼈가 팔다리에 대해 같은 쪽을 보게 돌린다
const turn = new Map<string, Quaternion>(names.map(n => [n, new Quaternion()]));
/** first를 따라 돈 뒤, 게임에서 a→b로 가던 방향이 이 몸의 방향과 맞도록 가장 적게 더 돌린다 */
const follow = (first: Quaternion, a: string, b: string, to = spot.get(b)!) => {
  const was = G(b).clone().sub(G(a)).normalize().applyQuaternion(first), now = to.clone().sub(spot.get(a)!).normalize();
  return new Quaternion().setFromUnitVectors(was, now).multiply(first);
};
/** 손은 손가락 쪽과 새끼손가락 쪽을 함께 맞춘다 */
const palm = (at: (n: string) => Vector3, s: string) => {
  const y = at(`Middle2.${s}`).clone().sub(at(`Wrist.${s}`)).normalize(), x = at(`Pinky2.${s}`).clone().sub(at(`Index2.${s}`)).projectOnPlane(y).normalize();
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(x, y, x.clone().cross(y)));
};
for (const s of ['L', 'R']) {
  const thigh = follow(new Quaternion(), `UpperLeg.${s}`, `LowerLeg.${s}`);
  turn.set(`UpperLeg.${s}`, thigh); turn.set(`LowerLeg.${s}`, follow(thigh, `LowerLeg.${s}`, `Foot.${s}`));
  const toe = tail(`foot.${s}`).sub(head(`foot.${s}`)).setZ(0).normalize();
  turn.set(`Foot.${s}`, new Quaternion().setFromUnitVectors(new Vector3(0, -1, 0), toe));
  const arm = follow(new Quaternion(), `UpperArm.${s}`, `LowerArm.${s}`), fore = follow(arm, `LowerArm.${s}`, `Wrist.${s}`), hand = palm(n => spot.get(n)!, s).multiply(palm(G, s).invert());
  console.log(`손목의 비틀림 ${s}`, (fore.angleTo(hand) * 180 / Math.PI).toFixed(0), '도');
  turn.set(`UpperArm.${s}`, arm); turn.set(`LowerArm.${s}`, fore.clone().slerp(follow(hand, `LowerArm.${s}`, `Wrist.${s}`), 0.5)); turn.set(`Wrist.${s}`, hand);
  for (const [f, last] of [['Index', 4], ['Middle', 4], ['Ring', 4], ['Pinky', 4], ['Thumb', 3]] as const) {
    let now = hand;
    for (let j = 1; j <= last; j++) { if (j < last) now = follow(now, `${f}${j}.${s}`, `${f}${j + 1}.${s}`); turn.set(`${f}${j}.${s}`, now); }
  }
}
const bind = new Map(names.map(n => [n, { at: spot.get(n)!, turn: turn.get(n)!.clone().multiply(game.get(n)!.turn) }]));
// 손목을 돌리면 아래팔의 살도 함께 돌아야 손목이 사탕 껍질처럼 꼬이지 않는다. 비트는 일만 하는 뼈를 가운데와 손목 앞에 더한다(people.ts가 돌린다)
const TWIST = [0.5, 0.9];
for (const s of ['L', 'R']) TWIST.forEach((u, i) => {
  const name = `Twist${i + 1}.${s}`, up = `LowerArm.${s}`;
  names.push(name); parent.set(name, up); joints.push(nodes.push({ name }) - 1); nodes.find((n: { name: string }) => n.name === up).children.push(nodes.length - 1);
  bind.set(name, { at: spot.get(up)!.clone().lerp(spot.get(`Wrist.${s}`)!, u), turn: bind.get(up)!.turn.clone() });
});
// 얼굴의 뼈. 기준 자세에서 위는 z, 앞은 -y를 보게 두어 어느 인물이든 같은 값으로 입을 움직인다(people.ts의 MOUTH)
const FACE: [string, string, Vector3][] = src.bones.jaw ? [
  ['Jaw', 'Head', head('jaw')], ['LipLow', 'Jaw', tail('oris02')], ['LipTop', 'Head', head('oris05')],
  ['Mouth.L', 'Head', tail('levator05.L')], ['Mouth.R', 'Head', tail('levator05.R')],
] : [];
for (const [name, up, at] of FACE) {
  names.push(name); parent.set(name, up); joints.push(nodes.push({ name }) - 1); (nodes.find((n: { name: string }) => n.name === up).children ??= []).push(nodes.length - 1);
  bind.set(name, { at: at.multiplyScalar(size), turn: new Quaternion() });
  nodes.at(-1).rotation = bind.get(up)!.turn.clone().invert().toArray();
}
for (const i of joints) {
  const n = nodes[i], up = parent.get(n.name)!, b = bind.get(n.name)!, p = bind.get(up);
  // 바닥에 매인 뼈(몸통과 발)는 동작에 든 자리를 쓰므로 그대로 둔다
  if (p && up !== 'Root') n.translation = b.at.clone().sub(p.at).applyQuaternion(p.turn.clone().invert()).toArray();
}

// ---------- 뼈 무게 ----------
const SPINE: Record<string, string> = { root: 'Hips', spine05: 'Hips', spine04: 'Abdomen', spine03: 'Torso', spine02: 'Chest', spine01: 'Chest', neck01: 'Neck', neck02: 'Neck', neck03: 'Neck' };
const boneOf = (b: string): string => {
  if (SPINE[b]) return SPINE[b];
  const [, name, s] = /^(.*?)(?:\.([LR]))?$/.exec(b)!, finger = /^finger(\d)-(\d)$/.exec(name);
  if (finger) return finger[1] === '1' ? `Thumb${finger[2]}.${s}` : `${FINGERS[Number(finger[1]) - 2][0]}${Number(finger[2]) + 1}.${s}`;
  if (name.startsWith('metacarpal')) return `${FINGERS[Number(name.at(-1)) - 1][0]}1.${s}`;
  const limb = ([['pelvis', 'Hips'], ['breast', 'Chest'], ['clavicle', 'Shoulder.'], ['shoulder01', 'Shoulder.'], ['upperarm', 'UpperArm.'], ['lowerarm', 'LowerArm.'], ['wrist', 'Wrist.'], ['upperleg', 'UpperLeg.'], ['lowerleg', 'LowerLeg.'], ['foot', 'Foot.'], ['toe', 'Foot.']] as const).find(([k]) => name.startsWith(k));
  // 나머지는 모두 얼굴의 뼈다. 콧방울(levator06)과 눈 둘레는 움직이지 않는다
  const face = FACE.length && ([['jaw', 'Jaw'], ['special04', 'Jaw'], ['oris01', 'LipLow'], ['oris02', 'LipLow'], ['oris06', s ? 'LipLow' : 'LipTop'], ['oris07', 'LipLow'], ['oris0', 'LipTop'], ['levator05', 'Mouth.'], ['risorius03', 'Mouth.']] as const).find(([k]) => name.startsWith(k));
  if (face) return face[1].endsWith('.') ? face[1] + s : face[1];
  return !limb ? 'Head' : limb[1].endsWith('.') ? limb[1] + s : limb[1];
};
const pull = src.weight.map((w, i) => {
  const sum = new Map<number, number>();
  const add = (name: string, v: number) => { const k = names.indexOf(name); if (v > 0) sum.set(k, (sum.get(k) ?? 0) + v); };
  for (const [b, v] of Object.entries(w)) {
    const name = boneOf(b), s = name.at(-1);
    if (/^oris0[37]/.test(b) && FACE.length) { // 입술의 끝은 위아래 어느 쪽도 아닌 입꼬리를 따라간다
      const far = Math.min(1, Math.max(0, (Math.abs(src.position[i][0]) - 0.007) / 0.01)), side = far * far * (3 - 2 * far);
      add(`Mouth.${b.at(-1)}`, v * side); add(name, v * (1 - side)); continue;
    }
    if (!name.startsWith('LowerArm')) { add(name, v); continue; }
    // 팔꿈치에서 손목으로 갈수록 더 비틀리게 나눈다
    const from = head(`lowerarm01.${s}`), line = head(`wrist.${s}`).sub(from), u = new Vector3(...src.position[i]).sub(from).dot(line) / line.lengthSq();
    const near = Math.min(1, Math.max(0, (u - 0.1) / (TWIST[0] - 0.1))), far = Math.min(1, Math.max(0, (u - TWIST[0]) / (TWIST[1] - TWIST[0])));
    add(name, v * (1 - near)); add(`Twist1.${s}`, v * (near - far)); add(`Twist2.${s}`, v * far);
  }
  const top = [...sum].sort((a, b) => b[1] - a[1]).slice(0, 4), all = top.reduce((a, [, v]) => a + v, 0);
  if (!all) throw new Error(`뼈에 이어지지 않은 꼭짓점: ${src.position[i]}`);
  const bytes = top.map(([, v]) => Math.round(v / all * 255)); bytes[0] += 255 - bytes.reduce((a, b) => a + b, 0);
  return { who: Array.from({ length: 4 }, (_, k) => top[k]?.[0] ?? 0), bytes: Array.from({ length: 4 }, (_, k) => bytes[k] ?? 0) };
});

// ---------- 입안 ----------
const lip = FACE.length ? tail('oris01') : null;
/** 얼굴 겉면은 옆으로 갈수록 뒤로 휜다. 입술 사이에서 잰 그 자리의 깊이 */
const curve = (x: number) => lip!.y + 21 * x * x;
/** 입을 벌렸을 때 입안이 살색으로 보이지 않게, 입술에서 안으로 들어갈수록 어둡게 한다 */
const inside = ([x, y, z]: number[]): number[] => {
  const deep = lip && Math.abs(x) < 0.026 && y < -0.05 && Math.abs(z - lip.z) < 0.022 ? Math.min(1, Math.max(0, (y - curve(x) - 0.008) / 0.008)) : 0;
  return [255 - 205 * deep, 255 - 238 * deep, 255 - 236 * deep, 255].map(Math.round);
};
/** 입술 뒤에 어두운 주머니를 달아 입을 벌려도 머리 안쪽이 보이지 않게 한다. 아래 절반은 턱을 따라 벌어진다 */
const addPocket = (): void => {
  const light = src.uv[0][0], first = position.length / 3, N = 8;
  for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
    const round = (v: number) => Math.sign(v) * (1 - (1 - Math.abs(v)) ** 2), a = round(i / N * 2 - 1), b = round(j / N * 2 - 1), x = a * 0.0235, deep = 0.03 * (1 - Math.max(Math.abs(a), Math.abs(b)) ** 6);
    position.push(...new Vector3(x, curve(x) + 0.006 + deep, lip!.z + b * 0.0155).multiplyScalar(size).toArray()); normal.push(0, -1, 0); uv.push(light[0], 1 - light[1]); part.push(0);
    const down = Math.min(1, Math.max(0, 0.5 - b)); who.push(names.indexOf('Head'), names.indexOf('Jaw'), 0, 0); weight.push(255 - Math.round(255 * down), Math.round(255 * down), 0, 0); color.push(38, 10, 12, 255);
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) { const a = first + i * (N + 1) + j, b = a + N + 1; index.push(a, a + 1, b, b, a + 1, b + 1); }
};
/** 윗니와 아랫니. 낱낱이 나누지 않고 활처럼 휜 띠로 둔다 */
const addTeeth = (): void => {
  // 밝은 칸을 적어 두지 않은 서린은 은발인 정수리의 그림을 쓴다. 모자를 쓴 인물은 정수리가 검다
  const top = src.position.reduce((m, p, i) => p[2] > src.position[m][2] ? i : m, 0), k = src.tris.findIndex(t => t.includes(top)), [u, v] = src.light ?? src.uv[k][src.tris[k].indexOf(top)], N = 8;
  for (const [bone, high, low, front] of [['Head', 0.009, -0.0015, 0.0115], ['Jaw', -0.004, -0.011, 0.0135]] as const) {
    const first = position.length / 3;
    for (let i = 0; i <= N; i++) for (const z of [high, low]) {
      const a = (i / N - 0.5) * 2.5, out = new Vector3(Math.sin(a) * 0.0195, lip!.y + front + 0.024 * (1 - Math.cos(a)), lip!.z + z);
      position.push(...out.multiplyScalar(size).toArray()); normal.push(Math.sin(a), -Math.cos(a), 0); uv.push(u, 1 - v); who.push(names.indexOf(bone), 0, 0, 0); weight.push(255, 0, 0, 0); part.push(0);
      const dim = 1 - 0.55 * Math.abs(i / N - 0.5) * 2; color.push(...[255 * dim, 248 * dim, 232 * dim].map(Math.round), 255);
    }
    for (let i = 0; i < N; i++) { const a = first + i * 2; index.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); }
  }
};

// ---------- GLB로 쓰기 ----------
const position: number[] = [], normal: number[] = [], uv: number[] = [], who: number[] = [], weight: number[] = [], part: number[] = [], color: number[] = [], index: number[] = [], seen = new Map<string, number>();
src.tris.forEach((t, k) => t.forEach((v, c) => {
  const key = `${v},${src.uv[k][c]},${src.normal[k][c]}`; let i = seen.get(key);
  if (i === undefined) {
    seen.set(key, i = position.length / 3);
    color.push(...inside(src.position[v])); position.push(...src.position[v].map(x => x * size)); normal.push(...new Vector3(...src.normal[k][c]).normalize().toArray()); uv.push(src.uv[k][c][0], 1 - src.uv[k][c][1]); who.push(...pull[v].who); weight.push(...pull[v].bytes); part.push(src.part?.[v] ?? 0);
  }
  index.push(i);
}));
if (lip && !src.part) { addPocket(); addTeeth(); }
if (position.length / 3 > 65535) throw new Error('꼭짓점이 너무 많습니다');
const parts: Buffer[] = [], views: object[] = [], accessors: object[] = []; let offset = 0;
const store = (raw: Buffer): number => { const pad = (4 - raw.length % 4) % 4; views.push({ buffer: 0, byteOffset: offset, byteLength: raw.length }); parts.push(raw, Buffer.alloc(pad)); offset += raw.length + pad; return views.length - 1; };
const write = (data: Float32Array | Uint16Array | Uint8Array, type: string, wide: number, extra: object = {}): number => {
  accessors.push({ bufferView: store(Buffer.from(data.buffer, data.byteOffset, data.byteLength)), componentType: data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5121, count: data.length / wide, type, ...extra });
  return accessors.length - 1;
};
const bound = (f: (a: number, b: number) => number) => [0, 1, 2].map(k => position.reduce((m, v, i) => i % 3 === k ? f(m, v) : m, position[k]));
const primitive = {
  attributes: {
    POSITION: write(Float32Array.from(position), 'VEC3', 3, { min: bound(Math.min), max: bound(Math.max) }), NORMAL: write(Float32Array.from(normal), 'VEC3', 3), TEXCOORD_0: write(Float32Array.from(uv), 'VEC2', 2),
    JOINTS_0: write(Uint8Array.from(who), 'VEC4', 4), WEIGHTS_0: write(Uint8Array.from(weight), 'VEC4', 4, { normalized: true }),
    ...(lip && !src.part && { COLOR_0: write(Uint8Array.from(color), 'VEC4', 4, { normalized: true }) }),
    ...(src.part && { _PART: write(Uint8Array.from(part), 'SCALAR', 1) }),
  }, indices: write(Uint16Array.from(index), 'SCALAR', 1), material: 0,
};
const inverse = write(Float32Array.from(names.flatMap(n => { const b = bind.get(n)!; return new Matrix4().compose(b.at, b.turn, new Vector3(1, 1, 1)).invert().toArray(); })), 'MAT4', 16);
const drawn = (): Buffer => { const { json, bin } = open(painted), image = json.bufferViews[json.images[0].bufferView], from = image.byteOffset ?? 0; return bin.subarray(from, from + image.byteLength); };
const picture = store(painted.endsWith('.webp') ? readFileSync(painted) : drawn());
const json = {
  asset: { version: '2.0', generator: 'carom-fp people/rig' }, scene: 0, scenes: base.json.scenes, nodes, skins: [{ joints, inverseBindMatrices: inverse }], meshes: [{ primitives: [primitive], ...(src.tall && { extras: { tall: src.tall / Math.max(...src.position.map(p => p[2])) } }) }],
  extensionsUsed: ['EXT_texture_webp'], extensionsRequired: ['EXT_texture_webp'], images: [{ bufferView: picture, mimeType: 'image/webp' }], textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }],
  materials: [{ name: 'Person', alphaMode: 'MASK', doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.85 } }], accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
const text = Buffer.from(JSON.stringify(json)), space = Buffer.alloc((4 - text.length % 4) % 4, ' '), rest = Buffer.concat(parts), top = Buffer.alloc(20), mid = Buffer.alloc(8);
top.write('glTF'); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + text.length + space.length + rest.length, 8); top.writeUInt32LE(text.length + space.length, 12); top.write('JSON', 16);
mid.writeUInt32LE(rest.length); mid.write('BIN\0', 4); writeFileSync(out, Buffer.concat([top, text, space, mid, rest]));
const long = (a: string, b: string, at: (n: string) => Vector3) => (at(a).distanceTo(at(b)) * 100).toFixed(3);
for (const [a, b] of [['UpperLeg.L', 'LowerLeg.L'], ['LowerLeg.L', 'Foot.L'], ['UpperArm.L', 'LowerArm.L'], ['LowerArm.L', 'Wrist.L'], ['Body', 'Neck'], ['Neck', 'Head']]) console.log(a, b, '게임', long(a, b, G), '이 몸', long(a, b, n => spot.get(n)!));
console.log('삼각형', index.length / 3, '꼭짓점', position.length / 3, `${((28 + text.length + rest.length) / 1024).toFixed(0)}KB`, '배율', size.toFixed(5), '키', (bound(Math.max)[2] * 100).toFixed(3));
