"""루프탑 야경: 도심 옥상, 철제 퍼걸러와 줄전구"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
s = reset(); rnd = random.Random(7)

# 밤하늘: 지평선은 도시 불빛으로 붉고 위로 갈수록 남색
w = s.world.node_tree; w.nodes.clear()
def wn(kind, **p):
    n = w.nodes.new('ShaderNode' + kind)
    for k, v in p.items(): setattr(n, k, v)
    return n
tc, sep, ramp, bg, out = wn('TexCoord'), wn('SeparateXYZ'), wn('ValToRGB'), wn('Background'), wn('OutputWorld')
e = ramp.color_ramp.elements; e[0].position = 0.0; e[0].color = rgb('#8a5a52'); e[1].position = 0.62; e[1].color = rgb('#0b1430')
for at, c in ((0.07, '#5d4663'), (0.2, '#2a2f5c'), (0.4, '#141d42')): x = e.new(at); x.color = rgb(c)
w.links.new(tc.outputs['Generated'], sep.inputs[0]); w.links.new(sep.outputs[2], ramp.inputs[0]); w.links.new(ramp.outputs[0], bg.inputs[0]); w.links.new(bg.outputs[0], out.inputs[0]); bg.inputs[1].default_value = 0.6

# ---------- 먼 도시 (배경 그림에만 들어간다) ----------
def city_mat():
    k = Nodes('city'); g = k.n('NewGeometry'); p = k.n('SeparateXYZ', Vector=g.outputs['Position']).outputs; n = k.n('SeparateXYZ', Vector=g.outputs['Normal']).outputs
    rand = k.n('ObjectInfo').outputs['Random']; side = k.math('GREATER_THAN', k.math('ABSOLUTE', n[0]), 0.5); wall = k.math('LESS_THAN', k.math('ABSOLUTE', n[2]), 0.5)
    u = k.math('ADD', k.math('MULTIPLY', p[1], side), k.math('MULTIPLY', p[0], k.math('SUBTRACT', 1.0, side)))
    wide = k.math('ADD', 1.8, k.math('MULTIPLY', rand, 2.2)); cu, cv = k.math('DIVIDE', u, wide), k.math('DIVIDE', p[2], 3.3)
    cell = k.n('CombineXYZ', X=k.math('FLOOR', cu), Y=k.math('FLOOR', cv), Z=k.math('MULTIPLY', rand, 91.0)).outputs[0]
    r = k.n('TexWhiteNoise', {'noise_dimensions': '3D'}, Vector=cell); v, col = r.outputs[0], r.outputs[1]
    fu, fv = k.math('FRACT', cu), k.math('FRACT', cv)
    inside = k.math('MULTIPLY', k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', fu, 0.5)), 0.3), k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', fv, 0.5)), 0.2))
    on = k.math('GREATER_THAN', v, k.math('ADD', 0.6, k.math('MULTIPLY', rand, 0.32)))
    lit = k.math('MULTIPLY', k.math('MULTIPLY', inside, on), wall)
    tint = k.mix(k.n('SeparateXYZ', Vector=col).outputs[0], rgb('#ff8a2e'), rgb('#ffc06a')); tint = k.mix(k.math('GREATER_THAN', rand, 0.72), tint, rgb('#86b4ff'))
    glowing = k.n('Emission', Color=tint, Strength=k.math('MULTIPLY', lit, k.math('MULTIPLY', k.math('POWER', v, 6.0), 1.5))).outputs[0]
    body = k.n('Emission', Color=k.mix(rand, rgb('#10152a'), rgb('#2a2c40')), Strength=0.55).outputs[0]
    near = k.n('AddShader', _0=body, _1=glowing).outputs[0]
    haze = k.math('MINIMUM', k.math('DIVIDE', k.n('CameraData').outputs['View Distance'], 620.0), 0.8)
    k.t.links.new(k.n('MixShader', _0=haze, _1=near, _2=k.n('Emission', Color=rgb('#4c405e'), Strength=0.5).outputs[0]).outputs[0], k.out.inputs[0]); return k.mat
city = city_mat(); far = []; GROUND = -42
def tower(x, y, wx, wy, top, mat=city):
    o = add([(sx * wx / 2, sy * wy / 2, z) for z in (GROUND, top) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], list(CUBE.values()), mat, 'far'); o.location = (x, y, 0)
    o.location.z = 0; far.append(o); return o
taken = []
for _ in range(2600):
    a, r = rnd.uniform(0, 2 * math.pi), 34 + 760 * rnd.random() ** 1.35
    x, y = r * math.cos(a), r * math.sin(a); wx, wy = rnd.uniform(12, 26), rnd.uniform(12, 26)
    if any(abs(x - a0) < (wx + b0) / 2 + 3 and abs(y - a1) < (wy + b1) / 2 + 3 for a0, a1, b0, b1 in taken) or min(abs(x) - wx / 2, 99) < 9 and abs(y) - wy / 2 < 9: continue
    # 전망탑이 선 언덕은 비워 둔다
    if math.hypot(x + 250, (y + 300) * 1.4) < 185: continue
    taken.append((x, y, wx, wy))
    top = GROUND + (rnd.uniform(8, 34) if r < 150 else rnd.choice((rnd.uniform(14, 40), rnd.uniform(30, 70), rnd.uniform(45, 110))) * (0.75 + r / 1100))
    tower(x, y, wx, wy, top)
    if top > 45 and rnd.random() < 0.5: tower(x, y, 0.8, 0.8, top + 14, glow('#26283a', 0.5)); tower(x, y, 1.8, 1.8, top + 15.5, glow('#ff3b30', 7))
    if len(taken) > 1100: break
for o in far:   # 꼭대기 빨간 불은 위쪽만 남긴다
    m = o.data.materials[0]
    if m.name.startswith('glow') and o.dimensions.x > 1.5:
        z = max(v.co.z for v in o.data.vertices)
        for v in o.data.vertices: v.co.z = z if v.co.z == z else z - 1.8
def ground():
    k = Nodes('ground'); r = k.n('TexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}, Vector=k.pos(), Scale=0.028).outputs[0]
    k.t.links.new(k.n('Emission', Color=k.mix(k.math('LESS_THAN', r, 0.035), rgb('#15182a'), rgb('#a8764f')), Strength=0.17).outputs[0], k.out.inputs[0]); return k.mat
far.append(add([(-900, -900, GROUND), (900, -900, GROUND), (900, 900, GROUND), (-900, 900, GROUND)], [(0, 1, 2, 3)], ground(), 'far'))
# 언덕 위의 전망탑
hill = Nodes('hill'); hill.t.links.new(hill.n('Emission', Color=rgb('#1b2036'), Strength=0.6).outputs[0], hill.out.inputs[0])
far.append(blob(-250, -300, GROUND, 200, 120, 66, hill.mat, 'far', 0.16, 3, 5))
def ring(z0, z1, r0, r1, mat): far.append(lathe([(r0, z0), (r1, z1)], -250, -300, -10, mat, 'far', 20))
mast = glow('#8fb8ff', 1.3); ring(20, 78, 4.2, 3.2, mast); ring(78, 82, 4, 11, glow('#cfe0ff', 1.6)); ring(82, 90, 11, 11, glow('#5c86ff', 2.4)); ring(90, 95, 11, 4, glow('#cfe0ff', 1.6)); ring(95, 132, 1.5, 0.5, glow('#ff6a5a', 2.2))
groups.pop('far')
bpy.ops.mesh.primitive_uv_sphere_add(radius=16, location=(420, -560, 250)); bpy.context.object.data.materials.append(glow('#fff1d2', 3)); far.append(bpy.context.object)

# ---------- 옥상 ----------
steel, dark = plain('#26282c', 0.1), plain('#1a1b1e', 0.1)
concrete = plain('#8d8a86', 0.22, 2.2); teak = wood('#8a5a34', '#a8713f', 'x')
add([(-L / 2, -W / 2, 0), (L / 2, -W / 2, 0), (L / 2, W / 2, 0), (-L / 2, W / 2, 0)], [(0, 1, 2, 3)], planks('#66503f', '#836a53', 0.14, 2.6), 'floor')
# 뒤쪽 계단실 벽: 점수판과 냉장고가 놓인다
box(-4.7, 4.7, 3.5, 3.9, 0, 3.05, bricks('#6b443a', '#7f564a', '#4a433e'), skip='-z +y')
box(-4.78, 4.78, 3.42, 3.98, 3.05, 3.2, concrete, skip='+y')
box(-4.5, 4.5, 3.47, 3.5, 0, 0.12, dark, skip='-z +y')
# 세 면의 낮은 턱과 유리 난간
for x0, x1, y0, y1 in ((-4.7, 4.7, -3.7, -3.5), (-4.7, -4.5, -3.5, 3.5), (4.5, 4.7, -3.5, 3.5)):
    box(x0, x1, y0, y1, -0.5, 0.3, concrete, skip='-z'); flat = x1 - x0 > 1
    mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    box(*((x0, x1, my - 0.03, my + 0.03) if flat else (mx - 0.03, mx + 0.03, y0, y1)), 1.08, 1.12, steel)
    n = 6 if flat else 5
    for i in range(n + 1):
        a = i / n; px, py = (x0 + 0.05 + (x1 - x0 - 0.1) * a, my) if flat else (mx, y0 + (y1 - y0) * a)
        box(px - 0.02, px + 0.02, py - 0.02, py + 0.02, 0.3, 1.08, steel, skip='-z +z')
    glassy = bpy.data.materials.get('glass') or bpy.data.materials.new('glass')
    add([(x0, my, 0.34), (x1, my, 0.34), (x1, my, 1.06), (x0, my, 1.06)] if flat else [(mx, y0, 0.34), (mx, y1, 0.34), (mx, y1, 1.06), (mx, y0, 1.06)], [(0, 1, 2, 3)], glassy, 'glass')
# 퍼걸러: 가운데 들보에 테이블 등이 걸린다
for x in (-4.42, 4.42):
    for y in (-3.42, 0, 3.3): box(x - 0.05, x + 0.05, y - 0.05, y + 0.05, 0, 3.0, steel, skip='-z +z')
for y in (-3.42, 0, 3.3): box(-4.7, 4.7, y - 0.05, y + 0.05, 3.0, 3.16, steel)
for i in range(7): x = -4.42 + 8.84 * i / 6; box(x - 0.03, x + 0.03, -3.6, 3.42, 3.16, 3.26, steel)
# 줄전구: 들보 사이를 지그재그로 늘어진다
warm = glow('#ffd08a', 14); ends = [(-4.42 + 8.84 * i / 6, (-3.42 if i % 2 else 3.3)) for i in range(7)]
for (x0, y0), (x1, y1) in zip(ends, ends[1:]):
    pts = [(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 2.98 - 0.42 * 4 * t * (1 - t)) for t in (i / 12 for i in range(13))]
    tube(pts, 0.006, dark, sides=3)
    for i in range(1, 12):
        if i % 2 == 0 and i != 6: continue
        x, y, z = pts[i]; lathe([(0.001, -0.095), (0.026, -0.075), (0.03, -0.05), (0.014, -0.02), (0.012, 0)], x, y, z, warm, sides=6)
        lamp('POINT', x, y, z - 0.06, 5, '#ffc27a', 0.035); glows.append((x, y, z - 0.055))
# 벽등과 네온
for x in (-3.3, 0.1, 3.4):
    box(x - 0.05, x + 0.05, 3.42, 3.5, 2.3, 2.52, dark); lamp('SPOT', x, 3.38, 2.28, 26, '#ffb870', 0.04, (x, 3.47, 0), 1.9); lamp('SPOT', x, 3.38, 2.54, 12, '#ffb870', 0.04, (x, 3.47, 4), 1.9)
def neon(text, x, z, size, color, power):
    c = bpy.data.curves.new(text, 'FONT'); c.body = text; c.size = size; c.align_x = 'CENTER'; c.fill_mode = 'NONE'; c.bevel_depth = 0.011; c.bevel_resolution = 0; c.resolution_u = 3
    o = bpy.data.objects.new(text, c); s.collection.objects.link(o); o.location = (x, 3.44, z); o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.view_layer.update(); m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.transform(o.matrix_world); bpy.data.objects.remove(o)
    m.materials.clear(); m.materials.append(glow(color, power)); n = bpy.data.objects.new('near', m); s.collection.objects.link(n); groups['near'].append(n)
neon('ROOFTOP', 1.75, 2.62, 0.3, '#ff2a80', 2.4); neon('CAROM CLUB', 1.75, 2.36, 0.19, '#22b8ff', 2.4)
a = lamp('AREA', 1.75, 3.3, 2.55, 10, '#ff6fb0', 1.2, (1.75, 0, 1.2)); a.data.shape = 'RECTANGLE'; a.data.size_y = 0.3
# 긴 의자: 나무 널과 방석
b = BENCH
for i in range(4): box(-1.5, 1.5, b['y'] - 0.21 + i * 0.106, b['y'] - 0.115 + i * 0.106, b['h'] - 0.09, b['h'] - 0.05, teak)
for x in (-1.4, 0, 1.4): box(x - 0.03, x + 0.03, b['y'] - 0.18, b['y'] + 0.18, 0, b['h'] - 0.09, steel, skip='-z +z')
fabric = plain('#2f5d62', 0.12, 30)
for x in (-0.98, 0, 0.98): box(x - 0.47, x + 0.47, b['y'] - 0.2, b['y'] + 0.2, b['h'] - 0.05, b['h'] + 0.005, fabric)
# 난간을 따라 놓은 좁은 화분. 사람이 다니는 자리(벽에서 0.25m 안쪽)는 건드리지 않는다
pot, soil, leafy = plain('#6a6f76', 0.1), plain('#241a13', 0.2, 20), plain('#5f8a3c', 0.3, 12)
purple = plain('#9a7fb0', 0.3, 12)
for x0, x1, y0, y1 in ((-4.2, -2.1, -3.48, -3.26), (2.1, 4.2, -3.48, -3.26), (-4.48, -4.26, -2.9, -0.5), (4.26, 4.48, 0.4, 3.0)):
    box(x0, x1, y0, y1, 0, 0.42, pot, skip='-z +z'); box(x0 + 0.015, x1 - 0.015, y0 + 0.015, y1 - 0.015, 0.38, 0.4, soil, skip='-z -x +x -y +y')
    long = max(x1 - x0, y1 - y0); n = int(long / 0.15)
    for i in range(n):
        t = (i + 0.5) / n; x, y = (x0 + long * t, (y0 + y1) / 2) if x1 - x0 > 1 else ((x0 + x1) / 2, y0 + long * t)
        grass(x, y, 0.39, rnd.uniform(0.3, 0.55), 0.16, 20, leafy if i % 4 else purple, rnd)
    # 화분 속에 숨긴 불
    for t in (0.25, 0.75): lamp('POINT', *((x0 + long * t, y0 + 0.11) if x1 - x0 > 1 else (x0 + 0.11, y0 + long * t)), 0.5, 2.2, '#ffd9a0', 0.03)
table_lamp(80)
finish('rooftop', (4096, -35, 50, far), exposure=1.0, sky_exposure=0.6, leaf_gain=1.5)
