import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LOOKS, playerLooks } from '../src/game/people.ts';

const model = (name: string) => { const b = readFileSync(join(import.meta.dirname, `../public/models/${name}.glb`)); return JSON.parse(String(b.subarray(20, 20 + b.readUInt32LE(12)))); };
const bones = (name: string): string[] => { const { skins, nodes } = model(name); return skins[0].joints.map((i: number) => nodes[i].name); };

describe('인물 모델', () => {
  const base = bones('hoodie');
  it.each([...LOOKS, 'hand'])('%s의 뼈에 동작이 쓰는 이름이 모두 있다', name => {
    const has = new Set(bones(name));
    expect(base.filter(b => !has.has(b))).toEqual([]);
  });
  it.each(['seorin', 'hand'])('%s에는 아래팔을 비트는 뼈와 그림이 있다', name => {
    expect(bones(name)).toEqual(expect.arrayContaining(['Twist1.L', 'Twist2.L', 'Twist1.R', 'Twist2.R']));
    expect(model(name).images).toHaveLength(1);
  });
  it('휴대폰에서도 가볍도록 서린은 삼각형 1만 6천 개를 넘지 않는다', () => {
    const { meshes, accessors } = model('seorin');
    expect(accessors[meshes[0].primitives[0].indices].count / 3).toBeLessThan(16_000);
  });
});

describe('playerLooks', () => {
  it('이름마다 늘 같은 모습이고 한 방에서는 겹치지 않는다', () => {
    const names = ['민수', '영희', '철수', '지우'];
    expect(playerLooks(names)).toEqual(playerLooks(names));
    expect(new Set(playerLooks(names)).size).toBe(4);
  });
});
