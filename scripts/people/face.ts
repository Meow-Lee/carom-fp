// 단색 인물(Quaternius)에 얼굴의 뼈와 단순한 입을 단다. 뼈의 이름은 그림을 입은 인물(rig.ts의 FACE)과 같아, 나중에 모델을 바꿔도 말하는 코드는 그대로다.
// 사용: node scripts/people/face.ts   (scripts/build-people.ts 다음에 한 번. 이미 단 인물은 건너뛴다)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Matrix4, Quaternion, Vector3 } from 'three';

const WHO = ['hoodie', 'casual', 'suit', 'farmer', 'worker', 'punk', 'rocker', 'traveler'];
/** 기준 자세의 자리(m). 위는 z, 앞은 -y. 여덟 명의 머리 모양이 거의 같아 함께 쓴다 */
const BONES: [string, string, [number, number, number]][] = [['Jaw', 'Head', [0, -0.06, 1.622]], ['LipLow', 'Jaw', [0, -0.155, 1.599]], ['LipTop', 'Head', [0, -0.155, 1.603]], ['Mouth.L', 'Head', [0.025, -0.15, 1.601]], ['Mouth.R', 'Head', [-0.025, -0.15, 1.601]]];
/** 다문 입의 가운데 높이와 반너비, 얼굴 앞면에서 턱을 따라 움직이기 시작하는 높이와 다 따라가는 높이 */
const MOUTH = { z: 1.601, half: 0.025 }, HINGE = { top: 1.614, low: 1.577 };
const COLORS = [{ name: 'Lips', color: [0.36, 0.17, 0.115, 1] }, { name: 'Mouth', color: [0.052, 0.012, 0.012, 1] }, { name: 'Teeth', color: [0.62, 0.58, 0.5, 1] }];
/** 원본의 색은 불러올 때 밝아지므로(people.ts의 lit) 그만큼 미리 어둡게 적는다 */
const dim = (c: readonly number[]) => { const k = 0.82 / 1.9 / Math.max(...c.slice(0, 3)); return k > 1 ? [...c.slice(0, 3).map(v => v / 1.9), 1] : [...c]; };
const ease = (v: number) => { const t = Math.min(1, Math.max(0, v)); return t * t * (3 - 2 * t); };

for (const who of WHO) {
  const path = join(import.meta.dirname, '../../public/models', `${who}.glb`), file = readFileSync(path), n = file.readUInt32LE(12), json = JSON.parse(String(file.subarray(20, 20 + n))), bin = file.subarray(28 + n);
  const { nodes, accessors, bufferViews } = json, skin = json.skins[0], names: string[] = skin.joints.map((j: number) => nodes[j].name);
  if (names.includes('Jaw')) { console.log(who, '이미 달았습니다'); continue; }
  const prim = json.meshes[0].primitives[0], raw = (i: number) => { const a = accessors[i], v = bufferViews[a.bufferView]; return bin.subarray((v.byteOffset ?? 0) + (a.byteOffset ?? 0), (v.byteOffset ?? 0) + v.byteLength); };
  const copy = (i: number) => Uint8Array.from(raw(i)).buffer, at = prim.attributes;
  const position = [...new Float32Array(copy(at.POSITION))].slice(0, accessors[at.POSITION].count * 3), bones = [...new Uint8Array(copy(at.JOINTS_0))], weights = [...new Uint8Array(copy(at.WEIGHTS_0))], part = [...new Uint16Array(copy(at._PART), 0, accessors[at._PART].count)], index = [...new Uint16Array(copy(prim.indices), 0, accessors[prim.indices].count)];
  const inverse = [...new Float32Array(copy(skin.inverseBindMatrices), 0, names.length * 16)], head = names.indexOf('Head');

  // ---------- 뼈 ----------
  const rest = new Map<string, Matrix4>([['Head', new Matrix4().fromArray(inverse, head * 16).invert()]]);
  for (const [name, up, spot] of BONES) {
    const world = new Matrix4().makeTranslation(new Vector3(...spot).multiplyScalar(0.01)), local = rest.get(up)!.clone().invert().multiply(world), t = new Vector3(), q = new Quaternion();
    local.decompose(t, q, new Vector3());
    rest.set(name, world); names.push(name); skin.joints.push(nodes.push({ name, translation: t.toArray(), rotation: q.toArray() }) - 1);
    (nodes.find((x: { name: string }) => x.name === up).children ??= []).push(nodes.length - 1);
    inverse.push(...world.clone().invert().toArray());
  }
  const bone = (name: string) => names.indexOf(name);

  // ---------- 턱 ----------
  const count = part.length, falls = (z: number) => Math.min(1, Math.max(0, (HINGE.top - z) / (HINGE.top - HINGE.low)));
  const front: number[][] = [];
  for (let i = 0; i < index.length; i += 3) {
    const t = index.slice(i, i + 3);
    if (t.every(v => bones[v * 4] === head && weights[v * 4] > 127 && position[v * 3 + 1] < -0.0012)) front.push(t);
  }
  /** 얼굴 앞면의 깊이 */
  const surface = (x: number, z: number): number => {
    let best = Infinity;
    for (const t of front) {
      const [a, b, c] = t.map(v => [position[v * 3] * 100, position[v * 3 + 1] * 100, position[v * 3 + 2] * 100]), d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((x - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (z - a[2])) / d, w = ((b[0] - a[0]) * (z - a[2]) - (x - a[0]) * (b[2] - a[2])) / d;
      if (u >= -1e-6 && w >= -1e-6 && u + w <= 1 + 1e-6) best = Math.min(best, a[1] + u * (b[1] - a[1]) + w * (c[1] - a[1]));
    }
    if (!Number.isFinite(best)) throw new Error(`${who}: 얼굴의 앞면을 찾지 못했습니다 ${x} ${z}`);
    return best;
  };
  const rows = [0.0042, 0.0009, 0.0002, -0.0009, -0.0052], N = 8, spots: [number, number, number][][] = [];
  for (let i = 0; i <= N; i++) { const x = (i / N * 2 - 1) * MOUTH.half, thin = 1 - Math.abs(i / N * 2 - 1) ** 2.2; spots.push(rows.map(r => { const z = MOUTH.z + r * (0.12 + 0.88 * thin); return [x, surface(x, z) - 0.0012, z]; })); }
  for (let v = 0; v < count; v++) for (let k = 0; k < 4; k++) {
    if (bones[v * 4 + k] !== head || !weights[v * 4 + k]) continue;
    const y = position[v * 3 + 1] * 100, z = position[v * 3 + 2] * 100, share = Math.round(weights[v * 4 + k] * falls(z) * ease((-0.088 - y) / 0.035)), free = [0, 1, 2, 3].find(m => !weights[v * 4 + m]);
    if (share && free !== undefined) { bones[v * 4 + free] = bone('Jaw'); weights[v * 4 + free] = share; weights[v * 4 + k] -= share; }
    break;
  }

  // ---------- 입 ----------
  const { colors } = json.meshes[0].extras, first = colors.length;
  colors.push(...COLORS.map(c => ({ ...c, color: dim(c.color) })));
  const put = (i: number, r: number, color: number): number => {
    const spot = spots[i][r], side = (i / N * 2 - 1), edge = ease((Math.abs(side) - 0.35) / 0.65) * 0.92, low = [0, 0, 0.35, 1, 1][r] * falls(spot[2]);
    position.push(...spot.map(v => v / 100)); part.push(first + color);
    const share = [[side < 0 ? 'Mouth.R' : 'Mouth.L', edge], ['LipLow', (1 - edge) * low], ['LipTop', (1 - edge) * (1 - low)]] as const, bytes = share.map(([, v]) => Math.round(v * 255));
    bytes[2] += 255 - bytes.reduce((a, b) => a + b, 0); bones.push(...share.map(([b]) => bone(b)), 0); weights.push(...bytes, 0);
    return part.length - 1;
  };
  ([[0, 1, 0], [1, 2, 2], [2, 3, 1], [3, 4, 0]] as const).forEach(([a, b, color]) => {
    const line = Array.from({ length: N + 1 }, (_, i) => [put(i, a, color), put(i, b, color)]);
    for (let i = 0; i < N; i++) index.push(line[i][0], line[i][1], line[i + 1][0], line[i + 1][0], line[i][1], line[i + 1][1]);
  });

  // ---------- GLB로 쓰기 ----------
  const fresh = new Map<number, Buffer>(), bytes = (a: Float32Array | Uint16Array | Uint8Array) => Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  const set = (i: number, data: Float32Array | Uint16Array | Uint8Array, wide: number) => { fresh.set(accessors[i].bufferView, bytes(data)); accessors[i].count = data.length / wide; };
  set(at.POSITION, Float32Array.from(position), 3); set(at.JOINTS_0, Uint8Array.from(bones), 4); set(at.WEIGHTS_0, Uint8Array.from(weights), 4); set(at._PART, Uint16Array.from(part), 1); set(prim.indices, Uint16Array.from(index), 1); set(skin.inverseBindMatrices, Float32Array.from(inverse), 16);
  const bound = (f: (a: number, b: number) => number) => [0, 1, 2].map(k => position.reduce((m, v, i) => i % 3 === k ? f(m, v) : m, position[k]));
  Object.assign(accessors[at.POSITION], { min: bound(Math.min), max: bound(Math.max) });
  let offset = 0;
  const parts = bufferViews.map((v: { byteOffset?: number; byteLength: number }, i: number) => {
    const data = fresh.get(i) ?? bin.subarray(v.byteOffset ?? 0, (v.byteOffset ?? 0) + v.byteLength), pad = Buffer.alloc((4 - data.length % 4) % 4);
    v.byteOffset = offset; v.byteLength = data.length; offset += data.length + pad.length;
    return Buffer.concat([data, pad]);
  });
  json.buffers[0].byteLength = offset;
  const text = Buffer.from(JSON.stringify(json)), space = Buffer.alloc((4 - text.length % 4) % 4, ' '), top = Buffer.alloc(20), mid = Buffer.alloc(8);
  top.write('glTF'); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + text.length + space.length + offset, 8); top.writeUInt32LE(text.length + space.length, 12); top.write('JSON', 16); mid.writeUInt32LE(offset); mid.write('BIN\0', 4);
  writeFileSync(path, Buffer.concat([top, text, space, mid, ...parts]));
  console.log(who, '꼭짓점', count, '→', part.length, `${((28 + text.length + offset) / 1024).toFixed(0)}KB`);
}
