import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { aiLook, LOOKS, playerLooks } from '../src/game/people.ts';

const model = (name: string) => { const b = readFileSync(join(import.meta.dirname, `../public/models/${name}.glb`)); return JSON.parse(String(b.subarray(20, 20 + b.readUInt32LE(12)))); };
const bones = (name: string): string[] => { const { skins, nodes } = model(name); return skins[0].joints.map((i: number) => nodes[i].name); };
const FACE = ['Jaw', 'LipLow', 'LipTop', 'Mouth.L', 'Mouth.R'];
/** 눈에 띌 만큼(무게 20% 넘게) 꼭짓점을 움직이는 뼈 */
const joints = (name: string): Set<string> => {
  const b = readFileSync(join(import.meta.dirname, `../public/models/${name}.glb`)), { meshes, accessors, bufferViews } = model(name), at = meshes[0].primitives[0].attributes, bin = b.subarray(28 + b.readUInt32LE(12)), names = bones(name);
  const [who, pull] = [at.JOINTS_0, at.WEIGHTS_0].map((i: number) => bin.subarray(bufferViews[accessors[i].bufferView].byteOffset)), used = new Set<string>();
  for (let i = 0; i < accessors[at.JOINTS_0].count * 4; i++) if (pull[i] > 50) used.add(names[who[i]]);
  return used;
};

describe('인물 모델', () => {
  const base = bones('hoodie');
  it.each([...LOOKS, 'hand'])('%s의 뼈에 동작이 쓰는 이름이 모두 있다', name => {
    const has = new Set(bones(name));
    // 1인칭 손에는 얼굴이 없다
    expect(base.filter(b => !has.has(b) && !(name === 'hand' && FACE.includes(b)))).toEqual([]);
  });
  it.each([...LOOKS])('%s에는 말할 때 움직이는 얼굴의 뼈가 있고, 살이 붙어 있다', name => {
    expect(bones(name)).toEqual(expect.arrayContaining(FACE));
    const used = joints(name);
    for (const b of FACE) expect(used.has(b), b).toBe(true);
  });
  it.each(['seorin', 'scholar', 'king', 'hand'])('%s에는 아래팔을 비트는 뼈와 그림이 있다', name => {
    expect(bones(name)).toEqual(expect.arrayContaining(['Twist1.L', 'Twist2.L', 'Twist1.R', 'Twist2.R']));
    expect(model(name).images).toHaveLength(1);
  });
  it.each(['seorin', 'scholar', 'king'])('휴대폰에서도 가볍도록 %s은(는) 삼각형 1만 6천 개, 750KB를 넘지 않는다', name => {
    const { meshes, accessors, buffers } = model(name);
    expect(accessors[meshes[0].primitives[0].indices].count / 3).toBeLessThan(16_000);
    expect(buffers[0].byteLength).toBeLessThan(750 * 1024);
  });
  it.each(['scholar', 'king'])('%s의 키에는 모자의 높이가 들지 않는다', name => {
    const { tall } = model(name).meshes[0].extras;
    expect(tall).toBeGreaterThan(0.9);
    expect(tall).toBeLessThan(0.98);
  });
});

describe('playerLooks', () => {
  it('이름마다 늘 같은 모습이고 한 방에서는 겹치지 않는다', () => {
    const names = ['민수', '영희', '철수', '지우'];
    expect(playerLooks(names)).toEqual(playerLooks(names));
    expect(new Set(playerLooks(names)).size).toBe(4);
  });
  it('한옥에서는 임금이, 다른 곳에서는 서린이 AI를 맡는다', () => {
    expect(aiLook('hanok')).toBe('king');
    expect([aiLook('club'), aiLook('rooftop')]).toEqual(['seorin', 'seorin']);
  });
});
