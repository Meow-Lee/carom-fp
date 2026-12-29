// 내려받은 사람 모델(GLB)에서 쓰는 것만 남겨 public/models에 넣는다.
// 한 사람의 여러 조각과 단색 재질을 꼭짓점 색 하나로 합치고, 동작은 걷기·뛰기·서 있기만 첫 모델에 남긴다.
// 사용: node scripts/build-people.ts <원본 폴더>   (원본 이름은 public/models/LICENSE.md 참고)
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const SOURCES = { hoodie: 'gKLBoRsyKe', casual: 'kZ3DmIoGip', suit: 'JFrLIKqvCH', farmer: '7pn3R6hPvE', worker: 'Yg2bQZO6Hj', punk: 'BTALZymknF', rocker: 'djXoqejw6w', traveler: 'ZwF0K7WBmu' };
/** Punch_Left는 주먹 쥔 손 모양을 얻는 데만 쓴다 */
const CLIPS = ['Idle_Neutral', 'Walk', 'Run', 'Punch_Left'];
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array } as const;
const SIZE: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

const from = process.argv[2];
if (!from) throw new Error('원본 폴더를 적어 주세요');
let bones = '';
for (const [name, id] of Object.entries(SOURCES)) {
  const out = convert(readFileSync(join(from, `${id}.glb`)), name === 'hoodie');
  writeFileSync(join(import.meta.dirname, '../public/models', `${name}.glb`), out);
  console.log(name, `${(out.length / 1024).toFixed(0)}KB`);
}

function convert(file: Buffer, withClips: boolean): Buffer {
  const length = file.readUInt32LE(12), src = JSON.parse(String(file.subarray(20, 20 + length)));
  const bin = file.subarray(28 + length);
  const read = (i: number): Float32Array | Uint16Array | Uint8Array | Uint32Array => {
    const a = src.accessors[i], v = src.bufferViews[a.bufferView], T = TYPES[a.componentType as keyof typeof TYPES], n = SIZE[a.type];
    const start = (v.byteOffset ?? 0) + (a.byteOffset ?? 0), step = v.byteStride ?? n * T.BYTES_PER_ELEMENT, out = new T(a.count * n);
    for (let k = 0; k < a.count; k++) out.set(new T(Uint8Array.from(bin.subarray(start + k * step, start + k * step + n * T.BYTES_PER_ELEMENT)).buffer), k * n);
    return out as Float32Array;
  };

  const parts: Buffer[] = [], views: object[] = [], accessors: object[] = [];
  let offset = 0;
  const write = (data: Float32Array | Uint16Array | Uint8Array, type: string, extra: object = {}): number => {
    const raw = Buffer.from(data.buffer, data.byteOffset, data.byteLength), pad = (4 - raw.length % 4) % 4;
    views.push({ buffer: 0, byteOffset: offset, byteLength: raw.length });
    parts.push(raw, Buffer.alloc(pad));
    offset += raw.length + pad;
    accessors.push({ bufferView: views.length - 1, componentType: data instanceof Float32Array ? 5126 : data instanceof Uint16Array ? 5123 : 5121, count: data.length / SIZE[type], type, ...extra });
    return accessors.length - 1;
  };

  // 모든 조각을 하나로 합친다. 재질 번호를 _part로 남겨 옷 색을 바꿀 수 있게 한다
  const names = src.skins[0].joints.map((j: number) => src.nodes[j].name) as string[];
  // 면마다 각진 모습으로 그리므로 법선은 버리고 같은 자리의 꼭짓점을 합친다
  const seen = new Map<string, number>();
  const position: number[] = [], joints: number[] = [], weights: number[] = [], part: number[] = [], index: number[] = [];
  const inverse = read(src.skins[0].inverseBindMatrices);
  for (const node of src.nodes) {
    if (node.mesh === undefined) continue;
    const skin = src.skins[node.skin];
    const order = skin.joints.map((j: number) => names.indexOf(src.nodes[j].name)) as number[];
    // 조각마다 기준 자세가 다르면 합칠 수 없다
    const own = read(skin.inverseBindMatrices);
    order.forEach((to, k) => { for (let m = 0; m < 16; m++) if (to < 0 || Math.abs(own[k * 16 + m] - inverse[to * 16 + m]) > 1e-2 * Math.max(1, Math.abs(inverse[to * 16 + m]))) throw new Error(`기준 자세가 다릅니다: ${names[to]}`); });
    for (const p of src.meshes[node.mesh].primitives) {
      const at = p.attributes, xyz = read(at.POSITION), w = read(at.WEIGHTS_0), j = read(at.JOINTS_0);
      for (const i of read(p.indices)) {
        const spot = xyz.slice(i * 3, i * 3 + 3), pull = w.slice(i * 4, i * 4 + 4), who = [...j.slice(i * 4, i * 4 + 4)].map(k => order[k]);
        const key = [...spot].map(v => v.toFixed(6)).join() + who.join() + [...pull].map(v => v.toFixed(3)).join() + p.material;
        let at = seen.get(key);
        if (at === undefined) {
          seen.set(key, at = position.length / 3);
          position.push(...spot); joints.push(...who); part.push(p.material);
          // 8비트로 줄여도 합이 정확히 255가 되게 가장 큰 값에서 맞춘다
          const sum = [...pull].reduce((a, b) => a + b, 0), bytes = [...pull].map(v => Math.round(v / sum * 255));
          bytes[bytes.indexOf(Math.max(...bytes))] += 255 - bytes.reduce((a, b) => a + b, 0);
          weights.push(...bytes);
        }
        index.push(at);
      }
    }
  }
  if (position.length / 3 > 65535) throw new Error('꼭짓점이 너무 많습니다');
  bones ||= names.join();
  if (bones !== names.join()) throw new Error('뼈대가 다른 모델입니다');

  const bound = (f: (...v: number[]) => number) => [0, 1, 2].map(k => position.reduce((m, v, i) => i % 3 === k ? f(m, v) : m, position[k]));
  const primitive = {
    attributes: {
      POSITION: write(Float32Array.from(position), 'VEC3', { min: bound(Math.min), max: bound(Math.max) }),
      JOINTS_0: write(Uint8Array.from(joints), 'VEC4'), WEIGHTS_0: write(Uint8Array.from(weights), 'VEC4', { normalized: true }), _PART: write(Uint16Array.from(part), 'SCALAR'),
    },
    indices: write(Uint16Array.from(index), 'SCALAR'), material: 0,
  };
  const nodes = src.nodes.map((n: any) => { const { mesh: _, skin: __, ...rest } = n; return rest; });
  nodes.push({ name: 'Person', mesh: 0, skin: 0 });
  const scenes = [{ nodes: [...src.scenes[0].nodes, nodes.length - 1] }];
  const skins = [{ joints: src.skins[0].joints, inverseBindMatrices: write(Float32Array.from(inverse), 'MAT4') }];
  const animations = withClips ? CLIPS.map(clip => {
    const a = src.animations.find((x: any) => x.name.endsWith(`|${clip}`));
    const times = new Map<number, number>();
    return {
      name: clip, channels: a.channels,
      samplers: a.samplers.map((s: any) => {
        const type = src.accessors[s.output].type;
        if (!times.has(s.input)) { const t = read(s.input) as Float32Array; times.set(s.input, write(t, 'SCALAR', { min: [t[0]], max: [t[t.length - 1]] })); }
        return { ...s, input: times.get(s.input), output: write(read(s.output) as Float32Array, type) };
      }),
    };
  }) : undefined;
  const colors = src.materials.map((m: any) => ({ name: m.name, color: m.pbrMetallicRoughness?.baseColorFactor ?? [1, 1, 1, 1] }));
  const json = {
    asset: { version: '2.0', generator: 'carom-fp build-people' }, scene: 0, scenes, nodes, skins, animations,
    meshes: [{ primitives: [primitive], extras: { colors } }], materials: [{ name: 'Person', pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: 0.85 } }],
    accessors, bufferViews: views, buffers: [{ byteLength: offset }],
  };
  const text = Buffer.from(JSON.stringify(json)), space = Buffer.alloc((4 - text.length % 4) % 4, ' '), body = Buffer.concat(parts);
  const head = Buffer.alloc(20), mid = Buffer.alloc(8);
  head.write('glTF'); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + text.length + space.length + body.length, 8);
  head.writeUInt32LE(text.length + space.length, 12); head.write('JSON', 16);
  mid.writeUInt32LE(body.length); mid.write('BIN\0', 4);
  return Buffer.concat([head, text, space, mid, body]);
}
