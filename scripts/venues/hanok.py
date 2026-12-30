"""한옥: 대청마루. 앞은 마당으로 트이고 양옆은 창호문이다. 늦은 오후의 햇빛"""
import os, sys; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
s = reset(); rnd = random.Random(11)

# 하늘: 지평선은 노르스름하고 위는 옅은 파랑, 얇은 구름
w = s.world.node_tree; w.nodes.clear()
def wn(kind, **p):
    n = w.nodes.new('ShaderNode' + kind)
    for k, v in p.items(): setattr(n, k, v)
    return n
tc, sep, ramp, bg, out, stretch, clouds, cr, mix = (wn(k) for k in ('TexCoord', 'SeparateXYZ', 'ValToRGB', 'Background', 'OutputWorld', 'VectorMath', 'TexNoise', 'ValToRGB', 'Mix'))
e = ramp.color_ramp.elements; e[0].position = 0; e[0].color = rgb('#f3d9ae'); e[1].position = 0.75; e[1].color = rgb('#5d93cc')
for at, c in ((0.12, '#e8dcc4'), (0.32, '#a9c8e2')): x = e.new(at); x.color = rgb(c)
stretch.operation = 'MULTIPLY'; stretch.inputs[1].default_value = (1.6, 1.6, 7); clouds.inputs['Scale'].default_value = 1.5; clouds.inputs['Detail'].default_value = 8
cr.color_ramp.elements[0].position = 0.52; cr.color_ramp.elements[1].position = 0.72; cr.color_ramp.elements[1].color = (0.75, 0.75, 0.75, 1)
mix.data_type = 'RGBA'; mix.inputs[7].default_value = rgb('#fff3e2')
for a, b in ((tc.outputs['Generated'], sep.inputs[0]), (sep.outputs[2], ramp.inputs[0]), (tc.outputs['Generated'], stretch.inputs[0]), (stretch.outputs[0], clouds.inputs['Vector']), (clouds.outputs[0], cr.inputs[0]), (cr.outputs[0], mix.inputs[0]), (ramp.outputs[0], mix.inputs[6]), (mix.outputs[2], bg.inputs[0]), (bg.outputs[0], out.inputs[0])): w.links.new(a, b)
bg.inputs[1].default_value = 1.0
lamp('SUN', 0, 0, 0, 5.5, '#ffd9a0', 0.012).rotation_euler = Vector((-0.42, 0.85, -0.78)).to_track_quat('-Z', 'Y').to_euler()

# ---------- 먼 산과 이웃집 지붕 (배경 그림에만) ----------
far = []
from mathutils import noise
def ridge(r, high, color, seed, rough):
    N = 720; v = []
    for i in range(N + 1):
        a = 2 * math.pi * i / N; d = Vector((math.cos(a), math.sin(a), 0)); h = 0
        for o in range(6): h += noise.noise(d * rough * 2 ** o + Vector((seed, seed * 3, 0))) / 1.9 ** o
        v += [(d.x * r, d.y * r, -30), (d.x * r, d.y * r, high * (0.55 + 0.75 * h))]
    k = Nodes('ridge'); z = k.n('SeparateXYZ', Vector=k.pos()).outputs[2]; fog = k.math('MINIMUM', k.math('MAXIMUM', k.math('SUBTRACT', 1.0, k.math('DIVIDE', z, high * 0.8)), 0), 1)
    tone = k.mix(k.noise(0.05 if r > 300 else 0.12, detail=8), rgb(color), (*[c * 0.62 for c in rgb(color)[:3]], 1))
    k.t.links.new(k.n('Emission', Color=k.mix(k.math('MULTIPLY', fog, 0.55), tone, rgb('#ecdcbc')), Strength=0.85).outputs[0], k.out.inputs[0])
    far.append(add(v, [(2 * i, 2 * i + 2, 2 * i + 3, 2 * i + 1) for i in range(N)], k.mat, 'far'))
ridge(1500, 330, '#a9bccb', 1, 1.3); ridge(1000, 190, '#8aa3ae', 5, 1.9); ridge(620, 98, '#6d8a83', 9, 2.6); ridge(330, 38, '#55714f', 14, 4)
groups.pop('far')

# ---------- 집 ----------
beam_x, beam_y, post = wood('#6b4128', '#8a5836', 'x'), wood('#6b4128', '#8a5836', 'y'), wood('#6b4128', '#8a5836', 'z')
plaster = plain('#e9e0cd', 0.07, 1.6); dark = plain('#3b2517', 0.15)
def maru():
    """우물마루: 긴 귀틀 사이에 짧은 널을 가로로 끼운다"""
    k = Nodes('maru'); v = k.pos(); p = k.n('SeparateXYZ', Vector=v).outputs
    br = k.n('TexBrick', {'offset': 0.0}, Vector=v, Color1=rgb('#96643c'), Color2=rgb('#b98654'), Mortar=rgb('#2a1a0e'), Scale=1.0, Mortar_Size=0.004, Mortar_Smooth=0.2, Bias=0.0, Brick_Width=1.5, Row_Height=0.27).outputs[0]
    f = k.math('ABSOLUTE', k.math('SUBTRACT', k.math('FRACT', k.math('DIVIDE', p[0], 1.5)), 0.5)); rail = k.math('GREATER_THAN', f, 0.45); seam = k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', f, 0.45)), 0.0025)
    gx, gy = k.n('TexNoise', Vector=k.scaled(v, (0.8, 16, 1)), Scale=3.0, Detail=9).outputs[0], k.n('TexNoise', Vector=k.scaled(v, (16, 0.8, 1)), Scale=3.0, Detail=9).outputs[0]
    c = k.mix(rail, br, rgb('#8a5a35')); g = k.mix(rail, gx, gy); g = k.math('MULTIPLY', k.math('SUBTRACT', k.n('SeparateXYZ', Vector=g).outputs[0], 0.38), 1.0)
    return k.done(k.mix(seam, k.mix(g, c, rgb('#4a2c18')), rgb('#2a1a0e')))
add([(-L / 2, -W / 2, 0), (L / 2, -W / 2, 0), (L / 2, W / 2, 0), (-L / 2, W / 2, 0)], [(0, 1, 2, 3)], maru(), 'floor')
box(-4.75, 4.75, -3.95, -3.5, -0.1, 0, beam_x, skip='-z +y')
# 기둥과 도리
XS, YS = (-4.5, -1.5, 1.5, 4.5), (-3.5, -1.17, 1.17, 3.5)
for x in XS:
    for y in (-3.6, 3.6): box(x - 0.11, x + 0.11, y - 0.11, y + 0.11, 0, 2.95, post, skip='-z')
for y in YS[1:3]:
    for x in (-4.6, 4.6): box(x - 0.11, x + 0.11, y - 0.11, y + 0.11, 0, 2.7, post, skip='-z')
for y in (-3.6, 3.6): box(-5.3, 5.3, y - 0.09, y + 0.09, 2.5, 2.72, beam_x); box(-5.4, 5.4, y - 0.1, y + 0.1, 2.78, 2.98, beam_x)
for x in (-4.6, 4.6): box(x - 0.09, x + 0.09, -3.6, 3.6, 2.5, 2.72, beam_y)
# 대들보와 등이 걸리는 가운데 도리, 동자주, 마룻도리
for x in (-1.5, 1.5): tube([(x, y, 3.02 + 0.09 * math.cos(y / 3.6 * 1.5)) for y in (-3.6, -2.4, -1.2, 0, 1.2, 2.4, 3.6)], 0.15, beam_y, sides=10); box(x - 0.09, x + 0.09, -0.09, 0.09, 3.2, 3.75, post)
box(-4.6, 4.6, -0.08, 0.08, 3.0, 3.2, beam_x); tube([(-5.4, 0, 3.78), (5.4, 0, 3.78)], 0.12, beam_x, sides=10)
# 서까래와 그 사이의 흰 흙벽
Z = lambda y: 3.95 - 1.33 * abs(y) / 4.9
for i in range(30):
    x = -5.22 + 10.44 * i / 29
    for sy in (-1, 1): tube([(x, 0, Z(0)), (x, sy * 4.9, Z(4.9))], 0.062, beam_y, sides=7, caps=True)
for sy in (-1, 1): add([(-5.4, 0, Z(0) + 0.05), (5.4, 0, Z(0) + 0.05), (5.4, sy * 4.95, Z(4.95) + 0.05), (-5.4, sy * 4.95, Z(4.95) + 0.05)], [(0, 1, 2, 3) if sy < 0 else (3, 2, 1, 0)], plaster, 'near'); box(-5.4, 5.4, sy * 4.95 - 0.04, sy * 4.95 + 0.04, 2.56, 2.72, beam_x)
# 양옆 박공 벽
for sx in (-1, 1):
    x = sx * 4.6; f = [(0, 1, 2, 3, 4)]
    add([(x, -3.6, 2.72), (x, -3.6, Z(3.6)), (x, 0, Z(0)), (x, 3.6, Z(3.6)), (x, 3.6, 2.72)], [f[0] if sx > 0 else f[0][::-1]], plaster, 'near')
# 뒷벽: 아래는 널벽, 위는 흰 벽
for a, b in zip(XS, XS[1:]):
    box(a + 0.11, b - 0.11, 3.53, 3.6, 0.9, 2.5, plaster, skip='-x +x +y -z +z'); box(a + 0.11, b - 0.11, 3.5, 3.6, 0.82, 0.92, beam_x, skip='-x +x +y')
    box(a + 0.11, b - 0.11, 3.51, 3.6, 0, 0.82, wood('#5e3a24', '#7d5031', 'z'), skip='-x +x +y -z +z')
    n = 9
    for i in range(1, n): x = a + 0.11 + (b - a - 0.22) * i / n; box(x - 0.012, x + 0.012, 3.495, 3.51, 0, 0.82, dark, skip='-z +z +y')
    box(a + 0.11, b - 0.11, 3.5, 3.6, 0, 0.08, beam_x, skip='-x +x +y -z')
    m = (a + b) / 2
    if m > 1: box(m - 0.05, m + 0.05, 3.51, 3.6, 0.92, 2.5, post, skip='+y -z +z')
# 창호문: 종이는 바깥 빛으로 환하고, 살은 정점 색으로 구워 가장자리가 또렷하다
def paper():
    k = Nodes('paper'); c = k.mix(k.noise(6, detail=6), rgb('#e9dcc0'), rgb('#f6efdf')); return k.done(c, c, 0.55)
hanji, slat = paper(), plain('#5a3722', 0.15)
def door(x, y0, y1, sx):
    """x면에 붙은 문 한 짝. sx는 문이 있는 쪽"""
    inner = lambda d: sorted((x - sx * d, x))
    a, b = inner(0.05)
    for p, q, z0, z1 in ((y0, y0 + 0.055, 0.08, 2.48), (y1 - 0.055, y1, 0.08, 2.48), (y0, y1, 0.08, 0.16), (y0, y1, 2.41, 2.48), (y0, y1, 0.62, 0.69)): box(a, b, p, q, z0, z1, post, skip='+x' if sx > 0 else '-x')
    a, b = inner(0.012); box(a, b, y0 + 0.05, y1 - 0.05, 0.69, 2.41, hanji, skip='+x -y +y -z +z' if sx > 0 else '-x -y +y -z +z')
    box(a, b, y0 + 0.05, y1 - 0.05, 0.16, 0.62, wood('#6b4128', '#8a5836', 'y'), skip='+x -y +y -z +z' if sx > 0 else '-x -y +y -z +z')
    a, b = sorted((x - sx * 0.032, x - sx * 0.012)); n = 7
    for i in range(1, n): y = y0 + 0.055 + (y1 - y0 - 0.11) * i / n; box(a, b, y - 0.007, y + 0.007, 0.69, 2.41, slat, 'leaf', '-z +z ' + ('+x' if sx > 0 else '-x'))
    for z in (0.80, 0.88, 0.96, 1.04, 1.43, 1.51, 1.59, 1.67, 2.06, 2.14, 2.22, 2.30): box(a, b, y0 + 0.055, y1 - 0.055, z - 0.007, z + 0.007, slat, 'leaf', '-y +y ' + ('+x' if sx > 0 else '-x'))
for sx in (-1, 1):
    for j, (a, b) in enumerate(zip((-3.49, -1.06, 1.28), (-1.28, 1.06, 3.49))):
        if sx > 0 and j == 0: continue   # 오른쪽 앞 칸은 마당으로 트여 있다
        for i in range(3): door(sx * 4.56, a + (b - a) * i / 3, a + (b - a) * (i + 1) / 3, sx)
        box(*sorted((sx * 4.5, sx * 4.64)), a, b, 0, 0.08, beam_y, skip='-z')
# 앞쪽과 오른쪽 앞 칸의 낮은 난간
def rail(p, q):
    (x0, y0), (x1, y1) = p, q; flat = abs(x1 - x0) > abs(y1 - y0); t = 0.035
    for z, h in ((0.12, 0.05), (0.42, 0.06)): box(min(x0, x1) - (0 if flat else t), max(x0, x1) + (0 if flat else t), min(y0, y1) - (t if flat else 0), max(y0, y1) + (t if flat else 0), z, z + h, beam_x if flat else beam_y)
    n = int(max(abs(x1 - x0), abs(y1 - y0)) / 0.24)
    for i in range(n + 1): x, y = x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n; box(x - 0.018, x + 0.018, y - 0.018, y + 0.018, 0, 0.42, post, 'leaf', '-z +z')
for a, b in ((-4.39, -1.61), (-1.39, 1.39), (1.61, 4.39)): rail((a, -3.62), (b, -3.62))
rail((4.6, -3.49), (4.6, -1.28))
# 평상처럼 낮고 긴 의자와 방석
b = BENCH; box(-1.5, 1.5, b['y'] - 0.21, b['y'] + 0.21, b['h'] - 0.11, b['h'] - 0.05, beam_x)
for x in (-1.38, 0, 1.38): box(x - 0.04, x + 0.04, b['y'] - 0.18, b['y'] + 0.18, 0, b['h'] - 0.11, post, skip='-z +z')
for x, c in ((-0.95, '#a33b3b'), (0, '#d8b04a'), (0.95, '#3f6f8f')): box(x - 0.24, x + 0.24, b['y'] - 0.2, b['y'] + 0.2, b['h'] - 0.05, b['h'] + 0.005, plain(c, 0.08, 20))
# 현판. 글꼴은 나눔명조(OFL): github.com/google/fonts/tree/main/ofl/nanummyeongjo 에서 받아 <결과 폴더>/fonts 에 둔다
def sign(text, x, z, size, mat):
    c = bpy.data.curves.new(text, 'FONT'); c.body = text; c.size = size; c.align_x = c.align_y = 'CENTER'; c.resolution_u = 3; c.font = bpy.data.fonts.load(os.path.join(OUT, 'fonts', 'NanumMyeongjo-Bold.ttf')); c.extrude = 0.004; c.offset = 0.004
    o = bpy.data.objects.new(text, c); s.collection.objects.link(o); o.location = (x, 3.455, z); o.rotation_euler = (math.pi / 2, 0, 0)
    bpy.context.view_layer.update(); m = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m.transform(o.matrix_world); bpy.data.objects.remove(o)
    m.materials.clear(); m.materials.append(mat); n = bpy.data.objects.new('leaf', m); s.collection.objects.link(n); groups['leaf'].append(n)
box(0.0, 1.3, 3.47, 3.53, 1.72, 2.16, plain('#1d1a18', 0.1), skip='+y')
for q in ((-0.04, 1.34, 1.68, 1.73), (-0.04, 1.34, 2.15, 2.2), (-0.04, 0.01, 1.73, 2.15), (1.29, 1.34, 1.73, 2.15)): box(q[0], q[1], 3.45, 3.53, q[2], q[3], plain('#8f3a2c', 0.1), skip='+y')
sign('당구정', 0.65, 1.94, 0.36, plain('#f0d58a', 0.02))
# 청사초롱
for x in (-3.1, 3.1):
    for y in (-2.45, 2.45):
        tube([(x, y, 2.62), (x, y, Z(y) - 0.02)], 0.006, dark, 'leaf', 3)
        lathe([(0.02, 0.36), (0.1, 0.34), (0.125, 0.27), (0.125, 0.18)], x, y, 2.27, glow('#d8262c', 0.9), sides=10); lathe([(0.125, 0.18), (0.125, 0.09), (0.1, 0.02), (0.02, 0)], x, y, 2.27, glow('#2452b8', 0.8), sides=10)
        lamp('POINT', x, y, 2.18, 5, '#ffb070', 0.06)

# ---------- 마당 ----------
def sand():
    k = Nodes('sand'); return k.done(k.mix(k.noise(0.5, detail=8), rgb('#c2a883'), k.mix(k.noise(14), rgb('#d9c6a3'), rgb('#b69a74'))))
def stones(a, b, scale, flat='xz'):
    k = Nodes('stones'); v = k.pos(); d = k.n('TexVoronoi', {'feature': 'DISTANCE_TO_EDGE'}, Vector=v, Scale=scale).outputs[0]; c = k.n('TexVoronoi', Vector=v, Scale=scale).outputs['Color']
    return k.done(k.mix(k.math('LESS_THAN', d, 0.05), k.mix(k.n('SeparateXYZ', Vector=c).outputs[0], rgb(a), rgb(b)), rgb('#cdbb9b')))
def tiles(along):
    k = Nodes('tiles'); p = k.n('SeparateXYZ', Vector=k.pos()).outputs[0 if along == 'x' else 1]; f = k.math('ABSOLUTE', k.math('SUBTRACT', k.math('FRACT', k.math('MULTIPLY', p, 4.0)), 0.5))
    return k.done(k.mix(k.math('MULTIPLY', f, 2.0), rgb('#23262a'), rgb('#5d6369')))
G = -0.45; granite = plain('#b0aaa0', 0.15, 6)
add([(-17, -15, G), (15, -15, G), (15, 10, G), (-17, 10, G)], [(0, 1, 2, 3)], sand(), 'yard')
box(-5.6, 5.6, -5.4, 4.5, G, -0.12, granite, 'yard', '-z +y'); box(-0.9, 0.9, -5.85, -5.4, G, -0.28, granite, 'yard', '-z +y')
def wall(x0, x1, y0, y1):
    flat = x1 - x0 > y1 - y0; box(x0, x1, y0, y1, G, 1.05, stones('#8f8778', '#b3a68f', 3.2), 'yard', '-z')
    c = tiles('x' if flat else 'y'); o, z = 0.28, 1.05; mx, my = (x0 + x1) / 2, (y0 + y1) / 2
    if flat: v = [(x0 - 0.1, y0 - o, z), (x1 + 0.1, y0 - o, z), (x1 + 0.1, my, z + 0.36), (x0 - 0.1, my, z + 0.36), (x0 - 0.1, y1 + o, z), (x1 + 0.1, y1 + o, z)]
    else: v = [(x1 + o, y0 - 0.1, z), (x1 + o, y1 + 0.1, z), (mx, y1 + 0.1, z + 0.36), (mx, y0 - 0.1, z + 0.36), (x0 - o, y0 - 0.1, z), (x0 - o, y1 + 0.1, z)]
    add(v, [(0, 1, 2, 3), (3, 2, 5, 4)], c, 'yard')
wall(-17, 15, -15.3, -14.9); wall(-17.3, -16.9, -15, 10); wall(14.7, 15.1, -15, 10)
for i in range(7): x = rnd.uniform(-0.2, 0.2); lathe([(0.34 + rnd.uniform(-0.05, 0.08), 0), (0.32, 0.05), (0.001, 0.06)], x, -6.6 - i * 1.15, G, granite, 'yard', 9)
# 나무: 구불한 소나무와 단풍나무
bark, pine, maple, bush = plain('#5b3d2a', 0.3, 9), plain('#5f8340', 0.3, 5), plain('#d2562a', 0.3, 5), plain('#5f7d3a', 0.35, 5)
def tree(x, y, tall, lean, mat, puffs, flat, seed):
    r = random.Random(seed); p = [(x, y, G)]; n = 7
    for i in range(1, n + 1): t = i / n; p.append((x + lean * t + 0.28 * math.sin(t * 6 + seed), y + 0.22 * math.sin(t * 5 + seed * 2), G + tall * t))
    tube(p, [0.2 * (1 - 0.75 * i / n) for i in range(n + 1)], bark, 'yard', 7)
    for i in range(puffs):
        t = 0.5 + 0.5 * i / (puffs - 1); q = p[round(t * n)]; a = i * 2.4 + seed; out = (1.25 - t) * tall * 0.42
        c = (q[0] + out * math.cos(a), q[1] + out * math.sin(a), q[2] + r.uniform(0, 0.25))
        tube([q, ((q[0] + c[0]) / 2, (q[1] + c[1]) / 2, q[2] + 0.02), c], [0.06, 0.045, 0.03], bark, 'yard', 4)
        size = r.uniform(0.75, 1.05) * (1.25 - 0.4 * t); blob(*c, size, size * 0.9, size * flat, mat, 'yard', 0.42, i + seed * 10, 3)
tree(-3.4, -10.2, 4.3, -1.1, pine, 9, 0.36, 2); tree(-9.5, -12, 3.6, 0.9, pine, 7, 0.38, 5); tree(6.6, -11.2, 3.9, 0.5, maple, 11, 0.68, 3); tree(11.6, 1.5, 3.7, -0.4, pine, 8, 0.38, 8)
for i in range(13): x = -15 + 29 * i / 12 + rnd.uniform(-0.6, 0.6); q = rnd.uniform(0.35, 0.75); blob(x, -14.1 + rnd.uniform(-0.2, 0.3), G + q * 0.5, q * 1.3, q, q, bush, 'yard', 0.3, i)
# 장독대와 석등
jar = plain('#5a3323', 0.18, 6)
box(8.2, 11.4, -5.6, -3.4, G, G + 0.18, granite, 'yard', '-z')
for i, (x, y, k) in enumerate(((8.7, -5, 1.0), (9.6, -5.1, 1.25), (10.6, -4.9, 1.05), (8.8, -4.1, 0.75), (9.6, -4.0, 0.85), (10.3, -4.0, 0.65), (11.0, -4.1, 0.75))):
    lathe([(0.2 * k, 0), (0.33 * k, 0.25 * k), (0.36 * k, 0.45 * k), (0.27 * k, 0.72 * k), (0.31 * k, 0.76 * k), (0.31 * k, 0.8 * k), (0.12 * k, 0.88 * k), (0.001, 0.92 * k)], x, y, G + 0.18, jar, 'yard', 12)
x, y = 2.9, -8.6
lathe([(0.42, 0), (0.42, 0.14), (0.2, 0.2), (0.13, 0.28), (0.13, 0.95), (0.3, 1.05), (0.3, 1.12)], x, y, G, granite, 'yard', 8); lathe([(0.17, 1.12), (0.17, 1.42)], x, y, G, glow('#ffd58a', 1.5), 'yard', 8); lathe([(0.44, 1.4), (0.4, 1.47), (0.14, 1.66), (0.1, 1.74), (0.001, 1.88)], x, y, G, granite, 'yard', 8)
table_lamp(28)
finish('hanok', (2048, -12, 50, far), yard_px=1024, exposure=1.0, sky_exposure=0.1, yard_exposure=0.25, leaf_gain=2.0)
