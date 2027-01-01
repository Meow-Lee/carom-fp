import * as THREE from 'three';

// 구운 장소를 살아 있게 하는 것들. 모두 그래픽 카드에서 시간만으로 계산하므로 CPU가 할 일이 없다.
// 경기와 상관없는 겉모습이라 온라인에서도 화면마다 따로 움직인다.

export interface Clock { value: number }
/** 카메라가 원점(1.6m 높이)에 있을 때의 둥근 배경 그림에 맞춘다. 그 껍질(24m)보다 조금 안쪽 */
const EYE = 1.6, SHELL = 23.6;

/** 재질이 만들어질 때 셰이더에 몇 줄을 끼운다. */
function weave(m: THREE.Material, clock: Clock, edit: (s: { vertexShader: string; fragmentShader: string; uniforms: Record<string, { value: unknown }> }) => void, key: string): void {
  m.onBeforeCompile = s => { s.uniforms.uTime = clock; edit(s); };
  m.customProgramCacheKey = () => key;
}

/**
 * 창의 불이 꺼졌다 켜지고, 옥상의 붉은 불이 깜빡인다.
 * live의 빨강은 꺼졌다 켜질 창, 파랑은 켜졌다 꺼질 빈 창(값이 저마다의 차례), 초록은 붉은 불이다.
 */
export function twinkle(sky: THREE.MeshBasicMaterial, live: THREE.Texture, clock: Clock): void {
  weave(sky, clock, s => {
    s.uniforms.uLive = { value: live };
    s.fragmentShader = `uniform float uTime; uniform sampler2D uLive;
      float turn(float value, float share) { float id = floor(value * 32.0 + 0.5) / 32.0; return smoothstep(share, share + 0.05, sin(uTime * (0.16 + 0.34 * id) + id * 97.0)); }
      ${s.fragmentShader}`.replace('#include <map_fragment>', `#include <map_fragment>
        // 값은 섞으면 안 되므로(다른 창의 차례가 된다) 둘레의 아홉 칸을 그대로 읽어 가장 큰 값을 쓰고, 켜지는 쪽의 경계만 부드럽게 잇는다
        ivec2 size = textureSize(uLive, 0); vec2 p = vMapUv * vec2(size) - 0.5; ivec2 mid = ivec2(floor(p + 0.5)); vec3 pane = vec3(0.0), on = vec3(0.0);
        for (int i = 0; i < 9; i++) {
          ivec2 k = mid + ivec2(i % 3, i / 3) - 1; vec3 c = texelFetch(uLive, clamp(k, ivec2(0), size - 1), 0).rgb; vec2 w = max(vec2(0.0), 1.0 - abs(p - vec2(k)));
          pane = max(pane, c); on += step(0.15, c) * w.x * w.y;
        }
        float red = on.g;
        // 꺼진 창은 둘레의 벽만큼 어두워진다. 벽은 이미 그보다 어두우므로 한 칸 넓게 덮어도 경계가 드러나지 않는다
        diffuseColor.rgb = mix(diffuseColor.rgb, min(diffuseColor.rgb, vec3(0.02, 0.021, 0.042)), step(0.15, pane.r) * turn(pane.r, 0.25));
        diffuseColor.rgb += vec3(0.62, 0.36, 0.14) * smoothstep(0.3, 0.7, on.b) * turn(pane.b, 0.45);
        diffuseColor.rgb *= mix(1.0, 0.3 + 1.1 * pow(0.5 + 0.5 * sin(uTime * 2.1 + floor(vMapUv.x * 60.0) * 2.4), 3.0), red);`);
  }, 'twinkle');
}

/** 줄전구가 저마다 조금씩 일렁인다. */
export function flicker(bulbs: THREE.PointsMaterial, clock: Clock): void {
  weave(bulbs, clock, s => {
    s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <fog_vertex>', `#include <fog_vertex>
      float beat = dot(position, vec3(7.1, 3.3, 5.7));
      gl_PointSize *= 0.94 + 0.08 * sin(uTime * 1.7 + beat) + 0.05 * sin(uTime * 7.3 + beat * 3.0);`);
  }, 'flicker');
}

/** from(m)보다 높은 곳이 바람에 흔들린다. 높을수록 크게 */
export function sway(m: THREE.Material, clock: Clock, from: number, full: number, reach: number): void {
  weave(m, clock, s => {
    s.vertexShader = `uniform float uTime;\n${s.vertexShader}`.replace('#include <begin_vertex>', `#include <begin_vertex>
      float high = smoothstep(${from.toFixed(2)}, ${full.toFixed(2)}, position.y) * ${reach.toFixed(3)}, gust = 0.6 + 0.4 * sin(uTime * 0.31 + position.x * 0.2);
      transformed.x += high * gust * sin(uTime * 1.3 + position.x * 0.9 + position.z * 0.6);
      transformed.z += high * gust * 0.6 * sin(uTime * 1.7 + position.z * 1.1);`);
  }, `sway${from}`);
}

/** 씨앗이 정해진 난수. 켤 때마다 같은 모습이 된다 */
function seeded(seed: number): () => number { let s = seed; return () => (s = s * 16807 % 2147483647) / 2147483647; }

/** 셰이더가 자리를 정하는 점이나 조각들. 화면 밖으로 잘못 보지 않게 하고, 불투명한 것 다음에 그린다 */
function loose<T extends THREE.Object3D>(o: T): T { o.frustumCulled = false; o.renderOrder = 1; return o; }

/** 한 대가 차지하는 길이(m)와, 차로마다의 가장 많은 수 */
const HEADWAY = 34, MOST = 9;

/**
 * 거리를 달리는 차의 불빛. roads는 가는 방향대로 적은 (x0, y0, x1, y1)의 나열이고, 건물에 가리지 않는 곳만 들어 있다.
 * 먼 거리는 둥근 배경 그림일 뿐이므로, 차도 같은 눈의 자리에서 본 방향으로 그 그림 바로 앞에 둔다.
 */
export function traffic(roads: readonly number[], clock: Clock): THREE.Points {
  const rnd = seeded(41), from: number[] = [], to: number[] = [], run: number[] = [];
  for (let i = 0; i + 3 < roads.length; i += 4) {
    const [x0, y0, x1, y1] = roads.slice(i, i + 4), long = Math.hypot(x1 - x0, y1 - y0), n = Math.min(MOST, Math.max(1, Math.round(long / HEADWAY))), speed = 9 + rnd() * 5;
    // 우리 쪽으로 오면 흰 앞등이, 멀어지면 붉은 뒷등이 보인다
    const coming = (x1 - x0) * (x0 + x1) + (y1 - y0) * (y0 + y1) < 0 ? 1 : 0;
    for (let k = 0; k < n; k++) { from.push(x0, -41.2, -y0); to.push(x1, -41.2, -y1); run.push((k + rnd() * 0.6) / n, speed / long, coming); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(from, 3));
  g.setAttribute('to', new THREE.Float32BufferAttribute(to, 3));
  g.setAttribute('run', new THREE.Float32BufferAttribute(run, 3));
  return loose(new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uTall: { value: 900 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime, uTall; attribute vec3 to, run; varying vec3 vTint; varying float vShow;
      void main() {
        float t = fract(run.x + uTime * run.y); vec3 eye = vec3(0.0, ${EYE}, 0.0), at = mix(position, to, t) - eye; float away = length(at);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(eye + at / away * ${SHELL}, 1.0);
        gl_PointSize = max(3.0, 4.6 / away * uTall * 0.5 * projectionMatrix[1][1]);
        vTint = run.z > 0.5 ? vec3(1.0, 0.9, 0.7) : vec3(1.0, 0.13, 0.06);
        vShow = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.92, 1.0, t)) * mix(1.3, 0.6, clamp(away / 420.0, 0.0, 1.0));
      }`,
    fragmentShader: `varying vec3 vTint; varying float vShow;
      void main() {
        // 나란한 두 등과 그 둘레의 번짐
        vec2 p = gl_PointCoord * 2.0 - 1.0; float d = min(length((p - vec2(0.34, 0.0)) * vec2(1.0, 1.15)), length((p + vec2(0.34, 0.0)) * vec2(1.0, 1.15)));
        float core = 1.0 - smoothstep(0.1, 0.24, d), glow = pow(max(0.0, 1.0 - length(p)), 2.0) * 0.7;
        gl_FragColor = vec4(vTint * (core + glow) * vShow, 1.0);
      }`,
  })));
}

/** 네모 조각 하나를 여러 번 쓴다. seed는 조각마다 다른 네 값(0~1) */
function pieces(count: number, seed: number): THREE.InstancedBufferGeometry {
  const rnd = seeded(seed), g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: count * 4 }, rnd)), 4));
  g.instanceCount = count;
  return g;
}

/** 마당에 흩날리는 단풍잎. 대청에는 들어오지 않는다 */
export function leaves(clock: Clock): THREE.Mesh {
  return loose(new THREE.Mesh(pieces(64, 7), new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; attribute vec4 seed; varying vec2 vAt; varying vec3 vTint; varying float vShow;
      void main() {
        float t = fract(seed.w + uTime * (0.045 + 0.03 * seed.x)), spin = uTime * (1.2 + 1.6 * seed.y) + seed.z * 40.0;
        // 오른쪽 단풍나무에서 떨어져 바람을 타고 왼쪽으로 간다
        vec3 c = vec3(mix(-7.0, 9.5, seed.x) - t * (3.0 + 3.0 * seed.z), mix(4.4, -0.42, t), mix(4.7, 12.5, seed.y));
        c.x += 0.45 * sin(spin * 0.7); c.z += 0.3 * sin(spin * 0.5 + 1.0);
        vec3 a = vec3(cos(spin), 0.35 * sin(spin * 1.3), sin(spin)), b = normalize(cross(a, vec3(0.3, 0.2, 1.0)));
        vAt = position.xy; vShow = smoothstep(0.0, 0.06, t) * (1.0 - smoothstep(0.93, 1.0, t));
        vTint = mix(vec3(0.72, 0.13, 0.04), vec3(0.95, 0.46, 0.08), seed.z);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(c + (normalize(a) * position.x + b * position.y) * (0.055 + 0.03 * seed.w), 1.0);
      }`,
    fragmentShader: `varying vec2 vAt; varying vec3 vTint; varying float vShow;
      void main() {
        // 다섯 갈래의 잎
        float a = atan(vAt.x, vAt.y), r = length(vAt); if (r > 0.52 + 0.42 * pow(abs(cos(a * 2.5)), 1.6)) discard;
        gl_FragColor = vec4(vTint * (0.85 + 0.25 * vAt.y), vShow);
        #include <colorspace_fragment>
      }`,
  })));
}

/** 먼 하늘을 가로지르는 새 떼. 한 번 지나가면 한동안 오지 않는다 */
export function birds(clock: Clock): THREE.Mesh {
  return loose(new THREE.Mesh(pieces(9, 23), new THREE.ShaderMaterial({
    uniforms: { uTime: clock }, side: THREE.DoubleSide, transparent: true, depthWrite: false,
    vertexShader: `uniform float uTime; attribute vec4 seed; varying vec2 vAt; varying float vFlap;
      void main() {
        float i = float(gl_InstanceID), row = ceil(i / 2.0), side = mod(i, 2.0) * 2.0 - 1.0, t = mod(uTime / 46.0, 1.0) * 1.7 - 0.2;
        float a = mix(-1.15, 1.15, t) - row * 0.028; vec3 c = vec3(sin(a) * 22.0, 8.2 + 1.2 * sin(t * 3.0) + side * row * 0.26 + 0.12 * sin(uTime * 0.9 + seed.x * 6.0), -cos(a) * -22.0);
        vAt = position.xy; vFlap = sin(uTime * (5.0 + seed.y) + seed.z * 6.3);
        vec3 along = vec3(cos(a), 0.0, -sin(a));
        gl_Position = projectionMatrix * modelViewMatrix * vec4(c + along * position.x * 0.24 + vec3(0.0, position.y * 0.24, 0.0), 1.0);
      }`,
    fragmentShader: `varying vec2 vAt; varying float vFlap;
      void main() {
        // 날갯짓하는 두 획
        float x = abs(vAt.x), y = vAt.y - vFlap * 0.55 * x * (1.4 - x) + 0.1; if (abs(y) > 0.13 * (1.05 - x)) discard;
        gl_FragColor = vec4(0.16, 0.17, 0.2, 0.85);
      }`,
  })));
}

/** 햇살이 드는 마루 앞쪽에 떠다니는 먼지 */
export function motes(clock: Clock): THREE.Points {
  const rnd = seeded(5), at = Array.from({ length: 70 }, () => [(rnd() - 0.5) * 8.4, 0.25 + rnd() * 2.1, 3.4 - rnd() * 2.6]).flat(), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  return loose(new THREE.Points(g, new THREE.ShaderMaterial({
    uniforms: { uTime: clock, uTall: { value: 900 } }, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: `uniform float uTime, uTall; varying float vShow;
      void main() {
        float k = dot(position, vec3(5.3, 9.7, 3.1)); vec3 p = position + vec3(0.3 * sin(uTime * 0.13 + k), 0.18 * sin(uTime * 0.19 + k * 1.7), 0.25 * sin(uTime * 0.11 + k * 2.3));
        vec4 view = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * view;
        gl_PointSize = clamp(0.011 / max(0.3, -view.z) * uTall * 0.5 * projectionMatrix[1][1], 1.5, 9.0);
        vShow = pow(0.5 + 0.5 * sin(uTime * 0.6 + k * 4.0), 3.0) * 0.5;
      }`,
    fragmentShader: `varying float vShow;
      void main() { float d = length(gl_PointCoord * 2.0 - 1.0); gl_FragColor = vec4(vec3(1.0, 0.86, 0.6) * (1.0 - smoothstep(0.1, 1.0, d)) * vShow, 1.0); }`,
  })));
}
