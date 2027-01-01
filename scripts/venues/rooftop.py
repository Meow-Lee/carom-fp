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
GROUND = -42; far = []
# 곧게 뻗은 길. 옥상은 두 큰길이 만나는 모퉁이 건물이다. (가운데 자리, 너비)
AVENUES = [(22, 18), (-52, 11), (-118, 14), (-196, 11), (-282, 16), (-380, 12), (-500, 14), (-640, 14), (100, 12), (174, 14), (262, 11), (352, 16), (470, 12), (610, 14)]   # x가 일정한 길
STREETS = [(-22, 16), (-92, 11), (-160, 15), (-238, 11), (-322, 16), (-430, 12), (-560, 14), (-700, 14), (52, 12), (124, 14), (210, 11), (310, 14), (430, 12), (580, 14)]   # y가 일정한 길
SIDE = 4.2   # 인도의 너비
on_road = lambda p, half, roads, gap: any(abs(p - c) < half + w / 2 + gap for c, w in roads)

def toned(k, color, strength, haze_to='#4c405e'):
    """빛을 계산하지 않고 면의 방향으로만 밝기를 달리한다. 멀수록 밤안개에 묻힌다."""
    n = k.n('SeparateXYZ', Vector=k.n('NewGeometry').outputs['Normal']).outputs
    tone = k.math('ADD', k.math('MULTIPLY', k.math('ABSOLUTE', n[0]), 0.72), k.math('ADD', k.math('MULTIPLY', k.math('ABSOLUTE', n[1]), 1.0), k.math('MULTIPLY', k.math('MAXIMUM', n[2], 0.0), 1.25)))
    near = k.n('Emission', Color=color, Strength=k.math('MULTIPLY', tone, strength)).outputs[0]
    return veil(k, near, haze_to)
def veil(k, near, haze_to='#4c405e'):
    haze = k.math('MINIMUM', k.math('DIVIDE', k.n('CameraData').outputs['View Distance'], 620.0), 0.8)
    k.t.links.new(k.n('MixShader', _0=haze, _1=near, _2=k.n('Emission', Color=rgb(haze_to), Strength=0.5).outputs[0]).outputs[0], k.out.inputs[0]); return k.mat
def flat(color, strength=1.0, toning=True):
    k = Nodes('flat'); return toned(k, rgb(color), strength) if toning else veil(k, k.n('Emission', Color=rgb(color), Strength=strength).outputs[0])

def city_mat(live=False):
    """창마다 켜짐을 무작위로 정한 벽. live면 색 대신 깜빡일 창의 차례를 담는다: 빨강은 꺼졌다 켜질 창, 파랑은 켜졌다 꺼질 빈 창"""
    k = Nodes('city.live' if live else 'city'); g = k.n('NewGeometry'); p = k.n('SeparateXYZ', Vector=g.outputs['Position']).outputs; n = k.n('SeparateXYZ', Vector=g.outputs['Normal']).outputs
    rand = k.n('ObjectInfo').outputs['Random']; side = k.math('GREATER_THAN', k.math('ABSOLUTE', n[0]), 0.5); wall = k.math('LESS_THAN', k.math('ABSOLUTE', n[2]), 0.5)
    u = k.math('ADD', k.math('MULTIPLY', p[1], side), k.math('MULTIPLY', p[0], k.math('SUBTRACT', 1.0, side))); z = k.math('SUBTRACT', p[2], GROUND)
    wide = k.math('ADD', 1.8, k.math('MULTIPLY', rand, 2.2)); cu, cv = k.math('DIVIDE', u, wide), k.math('DIVIDE', z, 3.3)
    cell = k.n('CombineXYZ', X=k.math('FLOOR', cu), Y=k.math('FLOOR', cv), Z=k.math('MULTIPLY', rand, 91.0)).outputs[0]
    r = k.n('TexWhiteNoise', {'noise_dimensions': '3D'}, Vector=cell); v, col = r.outputs[0], r.outputs[1]; c = k.n('SeparateXYZ', Vector=col).outputs
    fu, fv = k.math('FRACT', cu), k.math('FRACT', cv)
    inside = k.math('MULTIPLY', k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', fu, 0.5)), 0.3), k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', fv, 0.5)), 0.2))
    upper = k.math('MULTIPLY', wall, k.math('GREATER_THAN', z, 5.0)); pane = k.math('MULTIPLY', inside, upper)
    on = k.math('GREATER_THAN', v, k.math('ADD', 0.6, k.math('MULTIPLY', rand, 0.32)))
    if live:
        # 먼 창은 그림의 한 칸보다 작아 값이 섞이므로 가까운 건물만 깜빡인다
        close = k.math('LESS_THAN', k.n('CameraData').outputs['View Distance'], 330.0); turn = k.math('DIVIDE', k.math('ADD', 9.0, k.math('FLOOR', k.math('MULTIPLY', c[1], 24.0))), 32.0)   # 9/32부터 32/32까지 24단계. life.ts와 같아야 한다
        off = k.math('MULTIPLY', k.math('MULTIPLY', k.math('MULTIPLY', pane, on), k.math('LESS_THAN', c[2], 0.3)), close)
        lit = k.math('MULTIPLY', k.math('MULTIPLY', k.math('MULTIPLY', pane, k.math('SUBTRACT', 1.0, on)), k.math('LESS_THAN', c[2], 0.07)), close)
        out = k.n('CombineColor', Red=k.math('MULTIPLY', off, turn), Green=0.0, Blue=k.math('MULTIPLY', lit, turn)).outputs[0]
        k.t.links.new(k.n('Emission', Color=out, Strength=1.0).outputs[0], k.out.inputs[0]); return k.mat
    tint = k.mix(c[0], rgb('#ff8a2e'), rgb('#ffc06a')); tint = k.mix(k.math('GREATER_THAN', rand, 0.72), tint, rgb('#86b4ff'))
    shine = k.math('MULTIPLY', k.math('MULTIPLY', pane, on), k.math('MULTIPLY', k.math('POWER', v, 6.0), 1.5))
    glowing = k.n('Emission', Color=tint, Strength=shine).outputs[0]
    # 길에 닿은 1층은 가게다. 칸마다 빛의 색이 다르고, 위에 간판 띠가 있다
    shop = k.n('TexWhiteNoise', {'noise_dimensions': '3D'}, Vector=k.n('CombineXYZ', X=k.math('FLOOR', k.math('DIVIDE', u, 5.5)), Y=7.0, Z=k.math('MULTIPLY', rand, 53.0)).outputs[0]); s0, sc = shop.outputs[0], k.n('SeparateXYZ', Vector=shop.outputs[1]).outputs
    fs = k.math('ABSOLUTE', k.math('SUBTRACT', k.math('FRACT', k.math('DIVIDE', u, 5.5)), 0.5)); open_ = k.math('MULTIPLY', k.math('MULTIPLY', wall, k.math('LESS_THAN', fs, 0.43)), k.math('GREATER_THAN', s0, 0.35))
    front = k.math('MULTIPLY', open_, k.math('MULTIPLY', k.math('GREATER_THAN', z, 0.5), k.math('LESS_THAN', z, 3.1))); board = k.math('MULTIPLY', open_, k.math('MULTIPLY', k.math('GREATER_THAN', z, 3.4), k.math('LESS_THAN', z, 4.5)))
    warm = k.n('Emission', Color=k.mix(sc[0], rgb('#ffb45a'), rgb('#ffe2b0')), Strength=k.math('MULTIPLY', front, 0.75)).outputs[0]
    sign = k.n('Emission', Color=k.n('HueSaturation', Hue=sc[1], Saturation=1.0, Value=1.0, Fac=1.0, Color=rgb('#ff4a5c')).outputs[0], Strength=k.math('MULTIPLY', board, 0.9)).outputs[0]
    tone = k.math('ADD', k.math('MULTIPLY', k.math('ABSOLUTE', n[0]), 0.72), k.math('ADD', k.math('ABSOLUTE', n[1]), k.math('MULTIPLY', k.math('MAXIMUM', n[2], 0.0), 1.3)))
    # 길에서 올라오는 빛으로 아래층이 조금 밝다
    foot = k.math('MULTIPLY', k.math('MULTIPLY', wall, k.math('MAXIMUM', k.math('SUBTRACT', 1.0, k.math('DIVIDE', z, 16.0)), 0.0)), 0.16)
    body = k.n('Emission', Color=k.mix(foot, k.mix(rand, rgb('#10152a'), rgb('#2a2c40')), rgb('#ffb070')), Strength=k.math('MULTIPLY', tone, 0.58)).outputs[0]
    sums = body
    for e in (glowing, warm, sign): sums = k.n('AddShader', _0=sums, _1=e).outputs[0]
    return veil(k, sums)
city = city_mat()
def tower(x, y, wx, wy, top, mat=city, foot=GROUND):
    o = add([(sx * wx / 2, sy * wy / 2, z) for z in (foot, top) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))], list(CUBE.values()), mat, 'far'); o.location = (x, y, 0)
    far.append(o); return o
taken, roofs, beacons = [], [], []
for _ in range(9000):
    a, r = rnd.uniform(0, 2 * math.pi), 24 + 770 * rnd.random() ** 1.35
    x, y = r * math.cos(a), r * math.sin(a); wx, wy = rnd.uniform(12, 26), rnd.uniform(12, 26)
    if on_road(x, wx / 2, AVENUES, SIDE) or on_road(y, wy / 2, STREETS, SIDE): continue
    if any(abs(x - a0) < (wx + b0) / 2 + 2 and abs(y - a1) < (wy + b1) / 2 + 2 for a0, a1, b0, b1 in taken) or abs(x) - wx / 2 < 9 and abs(y) - wy / 2 < 9: continue
    # 전망탑이 선 언덕은 비워 둔다
    if math.hypot(x + 250, (y + 300) * 1.4) < 185: continue
    taken.append((x, y, wx, wy))
    top = GROUND + (rnd.uniform(8, 30) if r < 150 else rnd.choice((rnd.uniform(14, 40), rnd.uniform(30, 70), rnd.uniform(45, 110))) * (0.75 + r / 1100))
    tower(x, y, wx, wy, top)
    if r < 260: roofs.append((x, y, wx, wy, top))
    if top > 45 and rnd.random() < 0.5: beacons.append((x, y, top))
    if len(taken) > 1250: break
mast_mat, red = flat('#26283a', 0.5), glow('#ff3b30', 7)
lights = []
for x, y, top in beacons: tower(x, y, 0.8, 0.8, top + 14, mast_mat, top); lights.append(tower(x, y, 1.8, 1.8, top + 15.5, red, top + 13.7))

def heap(boxes, mat):
    """많은 상자를 물체 하나로 모은다. (x0, x1, y0, y1, z0, z1)"""
    if not boxes: return
    v, f = [], []
    for x0, x1, y0, y1, z0, z1 in boxes:
        i = len(v); v += [(x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1)]; f += [tuple(i + j for j in q) for q in CUBE.values()]
    far.append(add(v, f, mat, 'far'))
def sheet(quads, mat):
    v, f = [], []
    for x0, x1, y0, y1, z in quads: i = len(v); v += [(x0, y0, z), (x1, y0, z), (x1, y1, z), (x0, y1, z)]; f.append((i, i + 1, i + 2, i + 3))
    far.append(add(v, f, mat, 'far'))

# 내려다보이는 옥상: 난간 턱, 실외기, 물탱크, 계단실과 그 앞의 불
edge, units, tanks, doors = [], [], [], []
for x, y, wx, wy, top in roofs:
    X, Y = wx / 2, wy / 2
    edge += [(x - X, x + X, y - Y, y - Y + 0.4, top, top + 0.9), (x - X, x + X, y + Y - 0.4, y + Y, top, top + 0.9), (x - X, x - X + 0.4, y - Y, y + Y, top, top + 0.9), (x + X - 0.4, x + X, y - Y, y + Y, top, top + 0.9)]
    for _ in range(rnd.randint(2, 6)): a, b, q = x + rnd.uniform(-X + 2, X - 2), y + rnd.uniform(-Y + 2, Y - 2), rnd.uniform(0.6, 1.3); units.append((a - q, a + q, b - q * 0.6, b + q * 0.6, top, top + rnd.uniform(0.9, 1.6)))
    a, b = x + rnd.choice((-1, 1)) * (X - 3.2), y + rnd.choice((-1, 1)) * (Y - 3); edge.append((a - 2, a + 2, b - 1.8, b + 1.8, top, top + 2.8))
    if rnd.random() < 0.55: doors.append((a - 0.5, a + 0.5, b - 1.86, b + 1.86, top + 0.1, top + 2.1))
    if rnd.random() < 0.4: a, b = x - (a - x) * 0.6, y - (b - y) * 0.6; tanks.append((a - 1.3, a + 1.3, b - 1.3, b + 1.3, top + 0.8, top + 2.9))
heap(edge, flat('#333852', 0.62)); heap(units, flat('#565c70', 0.55)); heap(tanks, flat('#3f6a86', 0.6)); heap(doors, flat('#ffca84', 1.1, False))

# 길: 아스팔트와 차선, 가로등 아래의 둥근 빛
def asphalt(along, center, width):
    k = Nodes('road'); p = k.n('SeparateXYZ', Vector=k.pos()).outputs; u, v = (p[1], k.math('SUBTRACT', p[0], center)) if along == 'y' else (p[0], k.math('SUBTRACT', p[1], center)); off = k.math('ABSOLUTE', v)
    lane = lambda at, half: k.math('LESS_THAN', k.math('ABSOLUTE', k.math('SUBTRACT', off, at)), half)
    c = k.mix(k.noise(0.35, detail=6), rgb('#1d2030'), rgb('#2b2d3c'))
    dash = k.math('LESS_THAN', k.math('FRACT', k.math('DIVIDE', u, 9.0)), 0.5)
    c = k.mix(k.math('MULTIPLY', lane(width / 4, 0.14), dash), c, rgb('#c9ccd6')); c = k.mix(lane(0.3, 0.12), c, rgb('#d9a13a')); c = k.mix(lane(width / 2 - 0.45, 0.1), c, rgb('#b9bcc8'))
    du = k.math('MULTIPLY', k.math('SUBTRACT', k.math('FRACT', k.math('DIVIDE', u, 26.0)), 0.5), 26.0); dv = k.math('SUBTRACT', off, width / 2)
    pool = k.math('POWER', 2.718, k.math('DIVIDE', k.math('ADD', k.math('MULTIPLY', du, du), k.math('MULTIPLY', k.math('MULTIPLY', dv, dv), 1.6)), -52.0))
    lit = k.n('Emission', Color=k.mix(0.55, c, rgb('#ffb060'), 'MULTIPLY'), Strength=k.math('ADD', 0.45, k.math('MULTIPLY', pool, 3.2))).outputs[0]
    return veil(k, k.n('AddShader', _0=lit, _1=k.n('Emission', Color=rgb('#ff9a4a'), Strength=k.math('MULTIPLY', pool, 0.16)).outputs[0]).outputs[0])
E0 = 860
def worn(a, b, strength, scale, glow_=0.0):
    """얼룩진 바닥. 가로등 빛에 물들어 있다"""
    k = Nodes('worn'); c = k.mix(0.55, k.mix(k.noise(scale, detail=6), rgb(a), rgb(b)), rgb('#ffb060'), 'MULTIPLY')
    return veil(k, k.n('AddShader', _0=k.n('Emission', Color=c, Strength=strength).outputs[0], _1=k.n('Emission', Color=rgb('#ff9a4a'), Strength=glow_).outputs[0]).outputs[0])
# 건물 둘레의 마당. 지평선까지 이어 땅의 끝이 보이지 않게 한다
far.append(add([(-9000, -9000, GROUND), (9000, -9000, GROUND), (9000, 9000, GROUND), (-9000, 9000, GROUND)], [(0, 1, 2, 3)], worn('#2f3a52', '#46495e', 0.5, 0.12, 0.005), 'far'))
def paving():
    k = Nodes('paving'); br = k.n('TexBrick', Vector=k.pos(), Color1=rgb('#5b5868'), Color2=rgb('#6d6876'), Mortar=rgb('#35343f'), Scale=1.0, Mortar_Size=0.05, Brick_Width=1.2, Row_Height=1.2).outputs[0]
    return veil(k, k.n('Emission', Color=k.mix(0.35, br, rgb('#ffb060'), 'MULTIPLY'), Strength=0.55).outputs[0])
walk_mat = paving()
sheet([(c - w / 2 - SIDE, c + w / 2 + SIDE, -E0, E0, GROUND + 0.12) for c, w in AVENUES] + [(-E0, E0, c - w / 2 - SIDE, c + w / 2 + SIDE, GROUND + 0.13) for c, w in STREETS], walk_mat)
for c, w in AVENUES: sheet([(c - w / 2, c + w / 2, -E0, E0, GROUND + 0.2)], asphalt('y', c, w))
for c, w in STREETS: sheet([(-E0, E0, c - w / 2, c + w / 2, GROUND + 0.22)], asphalt('x', c, w))
# 네거리는 차선을 지우고 네 쪽에 횡단보도와 정지선을 긋는다
crossings = [(x, a, y, b) for x, a in AVENUES for y, b in STREETS]; zebra, stops = [], []
sheet([(x - a / 2 - 6.2, x + a / 2 + 6.2, y - b / 2, y + b / 2, GROUND + 0.25) for x, a, y, b in crossings] + [(x - a / 2, x + a / 2, y - b / 2 - 6.2, y + b / 2 + 6.2, GROUND + 0.26) for x, a, y, b in crossings], worn('#1f2434', '#333646', 1.2, 0.35, 0.03))
for x, a, y, b in crossings:
    if math.hypot(x, y) > 420: continue
    for s_ in (-1, 1):
        for i in range(int(a / 1.3)): q = x - a / 2 + 0.7 + i * 1.3; zebra.append((q, q + 0.65, *sorted((y + s_ * (b / 2 + 1), y + s_ * (b / 2 + 4.4))), GROUND + 0.3))
        for i in range(int(b / 1.3)): q = y - b / 2 + 0.7 + i * 1.3; zebra.append((*sorted((x + s_ * (a / 2 + 1), x + s_ * (a / 2 + 4.4))), q, q + 0.65, GROUND + 0.3))
        stops.append((*sorted((x, x - s_ * a / 2)), *sorted((y + s_ * (b / 2 + 5.3), y + s_ * (b / 2 + 5.8))), GROUND + 0.3)); stops.append((*sorted((x + s_ * (a / 2 + 5.3), x + s_ * (a / 2 + 5.8))), *sorted((y, y + s_ * b / 2)), GROUND + 0.3))
sheet(zebra + stops, flat('#d8d4cf', 0.42, False))

# 달리는 차가 지나는 차로에서, 건물에 가리지 않는 곳만 골라 게임에 넘긴다. 나무와 차를 놓기 전에 본다
bpy.context.view_layer.update(); dg = bpy.context.evaluated_depsgraph_get(); EYE = Vector((0, 0, 1.6)); runs = []
def seen(p):
    d = p - EYE; n = d.normalized(); hit = s.ray_cast(dg, EYE + n * 16, n, distance=d.length - 16)
    return not hit[0] or (EYE + n * 16 - hit[1]).length > d.length - 16 - 2.5
for along, roads in (('y', AVENUES), ('x', STREETS)):
    for c, w in roads:
        for side in (-1, 1):
            # 오른쪽으로 다닌다
            at = c + side * w / 4 * 0.62; way = side if along == 'y' else -side; begin = None
            for t in range(-420, 424, 4):
                p = Vector((at, t, GROUND + 0.9)) if along == 'y' else Vector((t, at, GROUND + 0.9)); ok = t < 420 and p.length < 420 and seen(p)
                if ok and begin is None: begin = t
                if not ok and begin is not None:
                    if t - begin > 24: a_, b_ = (begin, t - 4) if way > 0 else (t - 4, begin); runs += [at, a_, at, b_] if along == 'y' else [a_, at, b_, at]
                    begin = None
print('차가 보이는 길', len(runs) // 4, flush=True)

# 가로등, 신호등, 가로수, 길가에 세운 차
posts, heads, reds, greens, leaves = [], [], [], [], []
paint_ = [flat(c, 0.7) for c in ('#c9ccd4', '#23252c', '#7c8496', '#8e2f33', '#2f4f86')]; cars = [[] for _ in paint_]; glass_, tails, fronts = [], [], []
free = lambda u, roads: not on_road(u, 0, roads, 7.5)
def spots(step, reach, start=0.0):
    """길가의 자리: (along, 길 가운데, 너비, 어느 쪽, 길을 따라간 거리)"""
    for along, roads, cross in (('y', AVENUES, STREETS), ('x', STREETS, AVENUES)):
        for c, w in roads:
            for i in range(int(-reach / step), int(reach / step) + 1):
                u = i * step + start
                if free(u, cross) and math.hypot(c, u) < reach: yield from ((along, c, w, sd, u) for sd in (-1, 1))
put = lambda along, across, u: (across, u) if along == 'y' else (u, across)
for along, c, w, sd, u in spots(26, 430, 13):
    x, y = put(along, c + sd * (w / 2 + 0.7), u); posts.append((x - 0.09, x + 0.09, y - 0.09, y + 0.09, GROUND, GROUND + 7.6)); x, y = put(along, c + sd * (w / 2 - 0.4), u); heads.append((x - 0.5, x + 0.5, y - 0.5, y + 0.5, GROUND + 7.5, GROUND + 7.75))
for along, c, w, sd, u in spots(8.7, 260, 4.3):
    if rnd.random() < 0.72 and abs((u - 13) % 26) > 2.5: leaves.append((*put(along, c + sd * (w / 2 + 2.1), u), rnd.uniform(1.5, 2.4)))
for along, c, w, sd, u in spots(6.2, 300):
    if rnd.random() > 0.5: continue
    x, y = put(along, c + sd * (w / 2 - 1.35), u); lx, ly = (0.9, 2.15) if along == 'y' else (2.15, 0.9); z = GROUND + 0.3
    cars[rnd.randrange(len(cars))] += [(x - lx, x + lx, y - ly, y + ly, z, z + 0.75)]; glass_.append((x - lx * (0.86 if along == 'y' else 0.55), x + lx * (0.86 if along == 'y' else 0.55), y - ly * (0.55 if along == 'y' else 0.86), y + ly * (0.55 if along == 'y' else 0.86), z + 0.75, z + 1.35))
for x, a, y, b in crossings:
    if math.hypot(x, y) > 330: continue
    go = rnd.random() < 0.5
    for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1)):
        px, py = x + sx * (a / 2 + 0.8), y + sy * (b / 2 + 0.8); posts.append((px - 0.1, px + 0.1, py - 0.1, py + 0.1, GROUND, GROUND + 6)); (greens if go == (sx == sy) else reds).append((px - 0.35, px + 0.35, py - 0.35, py + 0.35, GROUND + 5.2, GROUND + 6))
heap(posts, flat('#3a3c48', 0.5)); heap(heads, flat('#ffd9a0', 4.5, False)); heap(reds, flat('#ff3a30', 3, False)); heap(greens, flat('#3dffa0', 2.2, False)); heap(glass_, flat('#161a26', 0.8))
for b_, m_ in zip(cars, paint_): heap(b_, m_)
def crown(list_, mat):
    v, f = [], []
    for x, y, r in list_:   # 둥근 나무 대신 위아래로 깎은 여덟모. 멀리서는 둥글게 보인다
        i, h = len(v), GROUND + 2.2; a = rnd.random()
        for z, k_ in ((0, 0.55), (0.9, 1.0), (1.9, 0.85), (2.7, 0.35)): v += [(x + r * k_ * math.cos(a + j * math.pi / 4), y + r * k_ * math.sin(a + j * math.pi / 4), h + z * r / 1.9) for j in range(8)]
        f += [(i + q * 8 + j, i + q * 8 + (j + 1) % 8, i + q * 8 + 8 + (j + 1) % 8, i + q * 8 + 8 + j) for q in range(3) for j in range(8)] + [tuple(i + 24 + j for j in range(8))]
    far.append(add(v, f, mat, 'far'))
# 건물 사이의 빈터에도 나무를 놓는다
for _ in range(900):
    x, y = rnd.uniform(-260, 260), rnd.uniform(-260, 260)
    if math.hypot(x, y) < 262 and not on_road(x, 2, AVENUES, SIDE) and not on_road(y, 2, STREETS, SIDE) and not any(abs(x - a0) < b0 / 2 + 2.5 and abs(y - a1) < b1 / 2 + 2.5 for a0, a1, b0, b1 in taken) and not (abs(x) < 11 and abs(y) < 11): leaves.append((x, y, rnd.uniform(1.4, 2.6)))
crown(leaves, flat('#2f4534', 0.5))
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
def live():
    """깜빡일 곳을 담은 그림을 위해 재질을 바꾼다: 창은 city_mat(True), 꼭대기 불은 초록, 나머지는 가리기만 하는 검정"""
    s.world.node_tree.nodes.clear(); panes, dark_, blink = city_mat(True), glow('#000000', 0), glow('#00ff00', 1)
    for o in far:
        m = o.data.materials; now = m[0]; m.clear(); m.append(panes if now == city else blink if o in lights else dark_)
finish('rooftop', (4096, -52, 50, far), exposure=1.0, sky_exposure=0.6, leaf_gain=1.5, live=live, extras={'roads': [round(float(v), 1) for v in runs]})
