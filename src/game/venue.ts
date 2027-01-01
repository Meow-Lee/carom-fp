import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { birds, flicker, leaves, motes, sway, traffic, twinkle } from './life.ts';
import type { Clock } from './life.ts';
import { ROOM } from './player.ts';

// 고를 수 있는 장소. 기본 당구장은 코드로 그리고, 나머지는 Blender에서 빛까지 미리 계산해 그림에 구운 모델이다.
// 크기, 의자, 냉장고, 점수판, 구경꾼의 자리는 어디서나 같으므로 경기에는 영향이 없다. 그래서 온라인에서도 저마다 다르게 고를 수 있다.

export const VENUES = ['club', 'rooftop', 'hanok'] as const;
export type Venue = (typeof VENUES)[number];
export const VENUE_NAMES: Record<Venue, string> = { club: '당구장', rooftop: '루프탑 야경', hanok: '한옥' };

/** 사람과 테이블을 비추는 빛. 장소는 이미 구워져 있어 이 빛을 받지 않는다. */
const AIR: Record<Exclude<Venue, 'club'>, { sky: string; ground: string; power: number; shadow: number }> = {
  rooftop: { sky: '#aebfe8', ground: '#5a3a2a', power: 1.05, shadow: 0.45 },
  hanok: { sky: '#fff3df', ground: '#8a6242', power: 2.1, shadow: 0.3 },
};

/** 그림자를 받는 판의 이름. 그림자를 끄면 이 판도 그리지 않는다 */
export const FLOOR_SHADOW = 'floor-shadow';

/**
 * 장소의 시간(초)을 지금으로 맞춘다. 한 화면을 그리기 전마다 부른다. tall은 그리는 높이(px)
 * prefers-reduced-motion이어도 멈추지 않는다. 공과 사람이 늘 움직이는 화면에서 멀고 작은 움직임이고, Windows의 애니메이션 효과만 꺼도 이 값이 켜져 까닭 모르게 멈춘 장소가 된다.
 */
export function breathe(venue: THREE.Object3D, tall: number): void {
  const { clock, sized } = venue.userData as { clock?: Clock; sized?: THREE.ShaderMaterial[] };
  // 오래 켜 두어도 그래픽 카드의 계산이 거칠어지지 않게 한 시간마다 처음으로 돌아간다
  if (clock) clock.value = performance.now() / 1000 % 3600;
  for (const m of sized ?? []) m.uniforms.uTall.value = tall;
}

/** 장소의 모델을 읽는다. 끝난 뒤 버리는 것은 부른 쪽의 몫이다. */
export async function loadVenue(id: Exclude<Venue, 'club'>, anisotropy: number): Promise<THREE.Group> {
  const folder = `${import.meta.env.BASE_URL}models/venues/`, air = AIR[id], clock: Clock = { value: 20 };
  // 깜빡임 그림은 없어도 되는 꾸밈이라, 읽지 못하면 창의 불이 가만히 있을 뿐이다
  const [{ scene: g }, live] = await Promise.all([new GLTFLoader().loadAsync(`${folder}${id}.glb`), id === 'rooftop' ? new THREE.TextureLoader().loadAsync(`${folder}rooftop-live.webp`).catch(() => null) : null]);
  const extra: THREE.Object3D[] = [];
  g.traverse(o => {
    if (o instanceof THREE.Points) { const m = halo(); flicker(m, clock); o.material = m; o.renderOrder = 2; return; }
    if (!(o instanceof THREE.Mesh)) return;
    const old = o.material as THREE.MeshStandardMaterial;
    if (o.name.startsWith('glass')) o.material = new THREE.MeshBasicMaterial({ color: '#a9c4e6', transparent: true, opacity: 0.07, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
    else {
      // 화면에 보일 색 그대로 구웠으므로 밝기를 다시 바꾸지 않는다
      o.material = new THREE.MeshBasicMaterial({ map: old.map, vertexColors: old.vertexColors, side: o.name.startsWith('near') ? THREE.FrontSide : THREE.DoubleSide, toneMapped: false });
      if (old.map) old.map.anisotropy = anisotropy;
    }
    old.dispose();
  });
  const made = (name: string) => (g.getObjectByName(name) as THREE.Mesh).material as THREE.MeshBasicMaterial;
  if (live) {
    live.flipY = false; // 모델의 그림과 같은 방향
    live.generateMipmaps = false;
    live.minFilter = live.magFilter = THREE.NearestFilter;
    twinkle(made('sky'), live, clock);
  }
  if (id === 'rooftop') {
    sway(made('leaf'), clock, 0.42, 0.85, 0.05);
    extra.push(traffic(g.getObjectByName('sky')!.userData.roads, clock));
  } else {
    sway(made('yard'), clock, 1.5, 4, 0.07);
    extra.push(leaves(clock), birds(clock), motes(clock));
  }
  g.add(...extra);
  g.userData = { clock, live, sized: extra.map(o => (o as THREE.Mesh).material as THREE.ShaderMaterial).filter(m => m.uniforms.uTall) };
  // 구운 바닥은 그림자를 받지 못하므로, 그림자만 그리는 얇은 판을 덧댄다
  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.length, ROOM.width), new THREE.ShadowMaterial({ opacity: air.shadow, depthWrite: false }));
  shadow.name = FLOOR_SHADOW;
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.003;
  shadow.receiveShadow = true;
  g.add(shadow, new THREE.HemisphereLight(air.sky, air.ground, air.power));
  return g;
}

/** 전구 둘레의 번지는 빛 */
function halo(): THREE.PointsMaterial {
  const size = 64, data = new Uint8Array(size * size * 4);
  for (let i = 0; i < size * size; i++) {
    const r = Math.hypot(i % size - 31.5, Math.floor(i / size) - 31.5) / 32, v = Math.max(0, 1 - r) ** 2.6 * 255;
    data.set([v, v * 0.62, v * 0.26, 255], i * 4);
  }
  const map = new THREE.DataTexture(data, size, size);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  return new THREE.PointsMaterial({ map, size: 0.36, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false });
}

/** 그래픽 메모리를 돌려준다. */
export function dropVenue(g: THREE.Object3D): void {
  (g.userData.live as THREE.Texture | undefined)?.dispose();
  g.traverse(o => {
    if (o instanceof THREE.HemisphereLight) o.dispose();
    if (!(o instanceof THREE.Mesh || o instanceof THREE.Points)) return;
    o.geometry.dispose();
    for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); }
  });
}
