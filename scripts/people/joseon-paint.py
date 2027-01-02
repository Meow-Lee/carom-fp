"""한옥의 두 사람 2단계: 게임용 무게로 줄이고, 붓질한 듯한 그림 한 장을 굽는다. 사용: blender -b <결과 폴더>/<이름>-dressed.blend --python joseon-paint.py -- <MakeHuman 재료 폴더> <결과 폴더> [joseon-dragon.mjs가 그린 용보]
나온 <이름>-game.json과 <이름>.webp를 rig.ts로 게임의 뼈에 잇는다"""
import bpy, bmesh, sys, os, math, json
import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree
args = sys.argv[sys.argv.index('--') + 1:]; A, OUT = args[0].rstrip('/') + '/', args[1]; SIZE, BIG = (256, 512) if 'draft' in args else (1024, 2048)
s = bpy.context.scene; WHO = s['who']; KING = WHO == 'king'; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
s.cycles.device = 'CPU' if 'cpu' in args else 'GPU'; s.cycles.samples = 8 if 'cpu' in args else 24; s.cycles.use_denoising = False; s.view_settings.view_transform = 'Standard'
O = bpy.data.objects; rig = next(o for o in O if o.type == 'ARMATURE'); lin = lambda h: tuple((lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)
find = lambda k: next(o for o in O if o.type == 'MESH' and k in o.name)
AWAY = Vector((0, 0, 3)); MOUTH, SKULL, EAR, BROW = Vector(s['mouth']), Vector(s['skull']), Vector(s['ear']), s['brow']
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
def join(name, os_):
    active(os_[0]); [o.select_set(True) for o in os_]; bpy.ops.object.join(); os_[0].name = name; return os_[0]
if KING: join('dragon', [o for o in O if o.name.startswith('dragon')])
join('skirt', [o for o in O if o.name.startswith('skirt')])
body, eyes, brows, lashes = O['Human'], find('low-poly'), find('eyebrow'), find('eyelash')
parts = [body, eyes, brows, lashes] + [o for o in O if o.type == 'MESH' and o not in (body, eyes, brows, lashes)]
for o in parts:
    active(o); [o.modifiers.remove(m) for m in list(o.modifiers)]; o.parent = None
count = lambda o: sum(len(q.vertices) - 2 for q in o.data.polygons)
# ---------- 줄이기 ----------
c_eye = {sx: sum((v.co for v in eyes.data.vertices if v.co.x * sx > 0), Vector()) / max(1, sum(v.co.x * sx > 0 for v in eyes.data.vertices)) for sx in (1, -1)}
face = lambda c: max(0.0, 1 - min((c - c_eye[1]).length, (c - c_eye[-1]).length, (c - MOUTH).length * 1.15) / 0.06)
def thin(o, want, keep=None):
    if count(o) <= want: return
    active(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = want / count(o); m.use_collapse_triangulate = True
    if keep:
        g = o.vertex_groups.new(name='keep')
        for v in o.data.vertices: g.add([v.index], keep(v.co), 'REPLACE')
        m.vertex_group = 'keep'; m.invert_vertex_group = True; m.vertex_group_factor = 1.0
    bpy.ops.object.modifier_apply(modifier='d')
def hide():
    """밖에서 보이지 않는 면을 지운다: 모자 속, 깃 밑의 목, 자락에 늘 덮이는 허리. 움직일 때 드러날 만한 곳은 남긴다"""
    vs, fs = [], []
    for o in parts:
        if o in (brows, lashes) or o.name == 'beard': continue
        n = len(vs); vs += [v.co.copy() for v in o.data.vertices]; fs += [[n + i for i in q.vertices] for q in o.data.polygons]
    t = BVHTree.FromPolygons(vs, fs); dirs = [Vector((math.cos(a * 2.39996) * math.sqrt(1 - z * z), math.sin(a * 2.39996) * math.sqrt(1 - z * z), z)) for a in range(48) for z in (1 - (a + 0.5) / 24,)]
    for o in parts:
        if o.name not in ('Human', 'hair', 'coat', 'pants', 'skirt'): continue
        bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); gone = []; both = o.name == 'skirt'
        for f in bm.faces:
            c = f.calc_center_median()
            if o.name == 'pants' and c.z < s['seam'] - 0.16: continue   # 걸음을 떼면 자락 밖으로 나온다
            n = f.normal; open_ = False
            for d in dirs:
                k = d.dot(n)
                if k < 0.03 and not both: continue
                if not t.ray_cast(c + n * (0.0008 if k > 0 else -0.0008) + d * 0.0006, d, 3.0)[0]: open_ = True; break
            if not open_: gone.append(f)
        g = set(gone); gone = [f for f in gone if all(h in g for v in f.verts for h in v.link_faces)]; bmesh.ops.delete(bm, geom=gone, context='FACES'); print('지운 면', o.name, len(gone)); bm.to_mesh(o.data); bm.free()
hide()
for name, want in dict(hair=640 if KING else 760, beard=760 if KING else 560, coat=1540, pants=620, boots=1300, skirt=1300, gat=1040, sash=640, dragon=700, cap=1520, collar=480 if not KING else 260, manggeon=200).items():
    if name in O: thin(O[name], want)
if 'collar-in' in O: thin(O['collar-in'], 220)
thin(body, 5300, face)
for o in parts:
    for q in o.data.polygons: q.use_smooth = True
print('합계', sum(map(count, parts)), {o.name: count(o) for o in parts})
# ---------- 그림 재료 ----------
# 재료 도구와 굽기는 서린의 paint.py에 있는 것을 그대로 쓴다
KIT = open(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'paint.py'), encoding='utf8').read(); part = lambda a, b: KIT[KIT.index(a):KIT.index(b, KIT.index(a))]
exec(part('class N:', 'SUIT, CAS ='))
class N(N):
    def pos(self): p = super().pos(); return self.n('VectorMath', {'operation': 'SUBTRACT'}, _0=p, _1=AWAY).outputs[0] if 'beard' in self.mat.name else p   # 수염은 굽는 동안 떼어 놓는다
made = {}
def mat(name, f): k = N('p.' + name); f(k); made[name] = k; return k
gray = lambda k, v: k.n('CombineColor', Red=v, Green=v, Blue=v).outputs[0]
axis = lambda k, i: k.n('SeparateXYZ', Vector=k.pos()).outputs[i]
def ramp(k, v, a, b): return k.m('DIVIDE', k.m('SUBTRACT', v, a), b - a, True)   # a에서 0, b에서 1
def whiskers(k):
    """수염이 나는 정도. 콧수염, 턱수염, 임금은 턱선까지"""
    dx, dz = k.m('ABSOLUTE', k.m('SUBTRACT', axis(k, 0), MOUTH.x)), k.m('SUBTRACT', axis(k, 2), MOUTH.z)
    top = k.m('SUBTRACT', 0.0215 if KING else 0.0205, k.m('MULTIPLY', dx, 0.34)); stache = k.m('MULTIPLY', k.m('SUBTRACT', 1.0, k.m('DIVIDE', k.m('ABSOLUTE', k.m('SUBTRACT', dz, top)), 0.0088 if KING else 0.0062)), ramp(k, dx, 0.041 if KING else 0.034, 0.026 if KING else 0.022)); stache = k.m('MULTIPLY', stache, k.m('ADD', 0.35, k.m('MULTIPLY', ramp(k, dx, 0.0, 0.005), 0.65)))
    egg = lambda w, mid, h, top_: k.m('SUBTRACT', top_, k.m('ADD', k.m('POWER', k.m('DIVIDE', dx, w), 2.0), k.m('POWER', k.m('DIVIDE', k.m('ABSOLUTE', k.m('SUBTRACT', dz, mid)), h), 2.0)), True); chin = egg(0.032, -0.053, 0.026, 1.3) if KING else egg(0.0165, -0.050, 0.030, 1.3); patch = k.m('MULTIPLY', egg(0.0095, -0.024, 0.014, 1.2) if KING else egg(0.0062, -0.0195, 0.0085, 1.1), 0.8)
    all_ = k.m('MAXIMUM', k.m('MAXIMUM', stache, chin), patch)
    if KING:
        jaw = k.m('MULTIPLY', k.m('MULTIPLY', ramp(k, k.m('SUBTRACT', dz, k.m('MULTIPLY', k.m('SUBTRACT', dx, 0.03), 0.95)), -0.029, -0.050), ramp(k, dx, 0.02, 0.03)), ramp(k, k.n('SeparateXYZ', Vector=k.n('NewGeometry').outputs['Normal']).outputs[2], -1.0, -0.88)); joint = k.m('MULTIPLY', k.m('SUBTRACT', 1.0, k.m('DIVIDE', k.m('ABSOLUTE', k.m('SUBTRACT', dx, k.m('ADD', 0.0335, k.m('MULTIPLY', dz, 0.10)))), 0.0092)), k.m('MULTIPLY', ramp(k, dz, 0.012, 0.004), ramp(k, dz, -0.05, -0.03))); all_ = k.m('MAXIMUM', all_, k.m('MAXIMUM', jaw, joint))
    return k.m('MULTIPLY', all_, k.m('MULTIPLY', ramp(k, dz, -0.072 if KING else -0.088, -0.060 if KING else -0.074), ramp(k, axis(k, 1), EAR.y - 0.010 if KING else MOUTH.y + 0.034, EAR.y - 0.050 if KING else MOUTH.y + 0.022)), True)
SKIN = 'skins/middleage_asian_male/middleage_lightskinned_male_diffuse2.png' if KING else 'skins/young_asian_male/young_lightskinned_male_diffuse3.png'
def skin(k, lips=False):
    c = k.n('HueSaturation', Hue=0.5 if KING else 0.498, Saturation=0.92 if KING else 1.0, Value=1.12 if KING else 1.02, Fac=1.0, Color=k.tex(A + SKIN).outputs[0]).outputs[0]
    for sx in (1, -1):
        e = c_eye[sx]; c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.004, -0.012, 0.006)), 0.015, (0.75, 0.6, 1.3)), 0.34), c, lin('#5a3428'))
        c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.018, -0.004, -0.032)), 0.02, (0.8, 0.5, 1.2)), 0.16 if KING else 0.24), c, lin('#cf7258')); c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.022, 0.0, -0.056)), 0.018, (0.7, 0.5, 1)), 0.34 if KING else 0.22), c, lin('#7d4638'))
    c = k.mix(k.m('MULTIPLY', k.blob((c_eye[1] + c_eye[-1]) / 2 + Vector((0, -0.04, -0.034)), 0.011), 0.3), c, lin('#ffe0c6'))
    for sx in (1, -1):   # 피부 그림에 이미 그려진 눈썹을 지운다
        for dx, dz in ((-0.016, 0.0), (0.0, 0.003), (0.016, 0.002), (0.028, -0.004)): c = k.mix(k.m('MULTIPLY', k.blob(Vector((sx * (0.032 + dx), c_eye[1].y - 0.010, BROW + dz)), 0.0125, (0.8, 0.35, 1.25)), 1.5, True), c, lin('#c99a7e' if KING else '#d3a78c'))
    if lips: c = k.mix(0.35, c, lin('#a8584c' if KING else '#b87862'))
    else: c = k.mix(k.m('MULTIPLY', whiskers(k), 0.6), c, lin('#3a2a28'))
    k.end(k.paint(c, '#4f2430', 0.9, 0.05, strokes=0.1, light=0.34))
mat('skin', skin); mat('lips', lambda k: skin(k, True)); mat('nail', lambda k: k.end(k.paint(lin('#e0a890'), strokes=0.05)))
def eye(k):
    c = k.mix(1.0, k.n('HueSaturation', Hue=0.5, Saturation=0.55, Value=1.0, Fac=1.0, Color=k.tex(A + 'eyes/materials/brown_eye.png').outputs[0]).outputs[0], lin('#e6e0dc'), 'MULTIPLY')
    for sx in (1, -1): c = k.mix(k.m('MULTIPLY', k.m('GREATER_THAN', k.blob(c_eye[sx] + Vector((0, -0.012, 0)), 0.0062, (1, 0.3, 1)), 0.4), 0.55), c, lin('#20130f'))
    for sx in (1, -1): e = c_eye[sx]; c = k.mix(k.m('GREATER_THAN', k.blob(e + Vector((-0.0035, -0.013, 0.0035)), 0.0026), 0.4), c, (1, 1, 1, 1))
    top = k.m('MULTIPLY', k.m('SUBTRACT', axis(k, 2), c_eye[1].z - 0.0005), 130.0, True); k.end(k.mix(k.m('MULTIPLY', top, 0.55), c, lin('#2a1a1c')))
mat('eye', eye)
def card(k, folder, h, gain): f = next(f for f in os.listdir(A + folder) if f.endswith('.png')); k.end(lin(h), gray(k, k.m('MULTIPLY', k.tex(A + folder + '/' + f).outputs[1], gain, True)))
BR = 'eyebrow009' if KING else 'eyebrow012'; mat('brow', lambda k: card(k, 'eyebrows/' + BR, '#1d1618', 1.7)); mat('lash', lambda k: card(k, 'eyelashes/eyelashes04', '#1a1214', 0.62))
def strand(k, sc=150, z=0.07): return k.m('ADD', k.m('MULTIPLY', k.noise(sc, 2, (1, 1, z)), 0.65), k.m('MULTIPLY', k.noise(sc * 2.4, 2, (1, 1, z)), 0.35))
def hair(k): w = strand(k); k.end(k.paint(k.mix(ramp(k, w, 0.38, 0.66), lin('#0f0d13'), lin('#3a343f')), '#0c0a12', 0.8, 0.012, gloss=('#8a86a0', 6, 0.4), strokes=0.2, light=0.35))
mat('hair', hair)
def beard(k): w = strand(k, 330, 0.10); m = k.m('ADD', whiskers(k), k.m('MULTIPLY', k.m('SUBTRACT', w, 0.5), 0.55 if KING else 1.1)); k.end(k.paint(k.mix(ramp(k, w, 0.4, 0.65), lin('#17120f' if KING else '#1c1614'), lin('#2f2624')), '#120d10', 0.6, 0.01, strokes=0.1, light=0.3), gray(k, k.m('MULTIPLY', k.m('SUBTRACT', m, 0.27), 5.0, True)))
mat('beard', beard)
def mesh(k, a, b, n=520.0):   # 말총으로 짠 그물
    x, y, z = (axis(k, i) for i in range(3)); q = k.m('ADD', x, y); w = k.m('MULTIPLY', k.m('SINE', k.m('MULTIPLY', k.m('ADD', q, z), n)), k.m('SINE', k.m('MULTIPLY', k.m('SUBTRACT', q, z), n))); return k.mix(k.m('ADD', 0.5, k.m('MULTIPLY', w, 0.5)), lin(a), lin(b))
mat('manggeon', lambda k: k.end(k.paint(mesh(k, '#141115', '#3b343b'), strokes=0.1, ao=0.02)))
def silk(k, base, deep, bright, bands=12, sheen=0.55):
    """은은한 구름무늬가 도는 비단: 얼룩의 등고선을 무늬로 쓴다"""
    n = k.noise(bands, 1.5, (1, 1, 1.35)); w = k.m('ABSOLUTE', k.m('SUBTRACT', k.m('FRACT', k.m('MULTIPLY', n, 4.0)), 0.5)); line = ramp(k, w, 0.10, 0.03); c = k.mix(k.m('MULTIPLY', line, 0.26), lin(base), lin(bright)); fold = k.noise(7, 3, (1.6, 1.6, 0.35)); c = k.mix(k.m('MULTIPLY', ramp(k, fold, 0.52, 0.30), 0.38), c, lin(deep)); return c
def pleats(k, c, deep, bright):
    """띠에서 아래로 흘러내리는 주름. 띠 위로는 금방 사라진다"""
    z = axis(k, 2); on = k.m('MULTIPLY', ramp(k, z, s['seam'] + 0.15, s['seam'] + 0.01), k.m('SUBTRACT', 1.0, k.m('MULTIPLY', ramp(k, z, s['seam'] - 0.15, HEM), 0.35))); w = k.noise(15, 1.5, (1, 1, 0.07)); c = k.mix(k.m('MULTIPLY', k.m('MULTIPLY', ramp(k, w, 0.50, 0.36), on), 0.62), c, lin(deep)); return k.mix(k.m('MULTIPLY', k.m('MULTIPLY', ramp(k, w, 0.55, 0.68), on), 0.34), c, lin(bright))
HEM = min(v.co.z for v in O['skirt'].data.vertices)
def coat(k):
    base, deep, bright = ('#b02a30', '#6d1220', '#d65a4c') if KING else ('#8dbdb0', '#54877f', '#bfe0d3'); c = pleats(k, silk(k, base, deep, bright), deep, bright); cuff = None
    c = k.mix(k.m('MULTIPLY', ramp(k, axis(k, 2), HEM + 0.16, HEM), 0.30), c, lin(deep))   # 자락 끝으로 갈수록 짙다
    el, wr = Vector(s['arms'][:3]), Vector(s['arms'][3:])
    for sx in (1, -1):
        f = Vector((sx, 1, 1)); e, w = el * f, wr * f; d = (w - e).normalized(); t = k.n('VectorMath', {'operation': 'DOT_PRODUCT'}, _0=k.n('VectorMath', {'operation': 'SUBTRACT'}, _0=k.pos(), _1=w).outputs[0], _1=d).outputs['Value']; on = k.m('MULTIPLY', k.m('GREATER_THAN', t, -s['cuff']), k.m('GREATER_THAN', k.m('MULTIPLY', axis(k, 0), sx), 0.3)); cuff = on if cuff is None else k.m('MAXIMUM', cuff, on)
    k.end(k.paint(c, '#3a0f26' if KING else '#3d5a66', 0.9, 0.09, edge=(bright, 0.5), gloss=(('#f0907c' if KING else '#d8f2e8'), 5, 0.30), strokes=0.26, light=0.5))
    k.end(k.mix(cuff, k.color, k.paint(k.mix(k.noise(20, 3), lin('#1b3a78'), lin('#2c56a0')), '#0c1430', 0.8, 0.06, gloss=('#8fb0e8', 5, 0.35), strokes=0.2) if KING else k.paint(lin('#fbf7ec'), '#8a90a8', 0.7, 0.05, strokes=0.1, light=0.35)))
mat('coat', coat); made['lining'] = made['coat']; mat('lining-old', lambda k: k.end(k.paint(silk(k, '#2a3f6c', '#16213f', '#6f8cc0') if KING else lin('#efeade'), ao=0.04, strokes=0.16)))
mat('collar', lambda k: k.end(k.paint(silk(k, '#98222a', '#5c0f1c', '#c04a42') if KING else silk(k, '#73a89c', '#447a73', '#a8d0c3'), ao=0.05, strokes=0.22, edge=('#e06a58' if KING else '#e0f2e8', 0.4))))
mat('white', lambda k: k.end(k.paint(lin('#f6f2e8'), '#8a90a8', 0.7, 0.04, strokes=0.1, light=0.3)))
mat('pants', lambda k: k.end(k.paint(k.mix(k.noise(9, 4), lin('#1f1d24' if KING else '#2e3238'), lin('#34313c' if KING else '#484d55')), ao=0.09, edge=('#6d6a78', 0.4), strokes=0.28)))
TOE = {sx: min((v.co for v in O['boots'].data.vertices if v.co.x * sx > 0), key=lambda c: c.y).copy() for sx in (1, -1)}; HEEL = {sx: max((v.co for v in O['boots'].data.vertices if v.co.x * sx > 0 and v.co.z < s['toe'] + 0.05), key=lambda c: c.y).copy() for sx in (1, -1)}
def boot(k):
    c = k.mix(k.noise(18, 4), lin('#1b181f' if KING else '#3b2a2c'), lin('#35303b' if KING else '#5c4244'))
    if not KING:   # 태사혜의 코와 뒤꿈치에 덧댄 무늬: 물결 모양으로 오려 흰 줄을 두른다
        for spots, r in ((TOE, 0.082), (HEEL, 0.050)):
            for sx in (1, -1):
                t = spots[sx]; l = k.n('VectorMath', {'operation': 'LENGTH'}, _0=k.n('VectorMath', {'operation': 'MULTIPLY'}, _0=k.n('VectorMath', {'operation': 'SUBTRACT'}, _0=k.pos(), _1=Vector((t.x, t.y, t.z))).outputs[0], _1=(1, 1, 0.8)).outputs[0]).outputs['Value']; wob = k.m('SUBTRACT', l, k.m('MULTIPLY', k.m('ABSOLUTE', k.m('SINE', k.m('MULTIPLY', k.m('SUBTRACT', axis(k, 0), t.x), 95.0))), 0.011))
                c = k.mix(k.m('LESS_THAN', wob, r), c, lin('#efe6d2')); c = k.mix(k.m('LESS_THAN', wob, r - 0.0055), c, lin('#7a2f52')); c = k.mix(k.m('MULTIPLY', k.m('LESS_THAN', wob, r - 0.016), k.m('GREATER_THAN', wob, r - 0.0205)), c, lin('#d9a957'))
    k.end(k.paint(c, ao=0.04, edge=('#8f8288', 0.4), gloss=('#a8a6ba', 5, 0.5), strokes=0.22))
mat('boot', boot); mat('sole', lambda k: k.end(k.paint(k.mix(k.noise(40, 4), lin('#ece6d6'), lin('#cfc6b2')), strokes=0.15))); mat('trim', lambda k: k.end(k.paint(lin('#f2ecdc'))))
mat('shaft', lambda k: k.end(k.paint(k.mix(k.noise(14, 4), lin('#19171c'), lin('#312d35')), ao=0.05, edge=('#7d7884', 0.4), gloss=('#8f8da2', 5, 0.35)) if KING else k.paint(lin('#f0ebdf'), '#8a90a8', 0.7, 0.05, strokes=0.12)))
mat('sash', lambda k: k.end(k.paint(k.mix(k.m('ADD', 0.5, k.m('MULTIPLY', k.m('SINE', k.m('MULTIPLY', k.m('ADD', k.m('ADD', axis(k, 0), axis(k, 1)), k.m('MULTIPLY', axis(k, 2), 1.4)), 700.0)), 0.5)), lin('#6a2446'), lin('#a04a74')), ao=0.02, strokes=0.12)))
mat('tassel', lambda k: k.end(k.paint(k.mix(strand(k, 260, 0.05), lin('#5a1e3c'), lin('#b0587e')), ao=0.02)))
mat('bamboo', lambda k: k.end(k.paint(k.mix(k.m('GREATER_THAN', k.m('SINE', k.m('MULTIPLY', k.m('ADD', axis(k, 0), axis(k, 1)), 1500.0)), 0.55), lin('#d2ad6c'), lin('#7d5a30')), ao=0.02, edge=('#f4dca4', 0.5))))
def gatmat(k, h1, h2): k.end(k.paint(mesh(k, h1, h2, 380.0), '#0c0a10', 0.7, 0.05, edge=('#6e6872', 0.5), gloss=('#b6b2c4', 5, 0.55), strokes=0.14))
mat('gat', lambda k: gatmat(k, '#151216', '#2f2a31')); TOP = max(v.co.z for v in O['gat' if 'gat' in O else 'hair'].data.vertices)
def crown(k): gatmat(k, '#171418', '#37313a'); z = axis(k, 2); k.end(k.mix(k.m('MULTIPLY', ramp(k, z, TOP - 0.030, TOP - 0.055), 0.5), k.color, lin('#0b090d')))
mat('gat-crown', crown)
mat('cap', lambda k: k.end(k.paint(silk(k, '#1b1822', '#0c0a12', '#4a4460', 9), '#08070d', 0.8, 0.04, edge=('#6a6480', 0.45), gloss=('#a6a0c4', 6, 0.5), strokes=0.2)))
mat('amber', lambda k: k.end(k.paint(k.mix(k.noise(120, 2), lin('#b8651a'), lin('#e6a63e')), '#5a2408', 0.5, 0.01, gloss=('#fff0c8', 5, 0.9), strokes=0.08, light=0.3))); mat('black', lambda k: k.end(k.paint(lin('#201c22'), gloss=('#c8c4d4', 6, 0.7), strokes=0.05)))
mat('belt', lambda k: k.end(k.paint(lin('#1a171c'), ao=0.02, edge=('#6a6470', 0.5), gloss=('#8a8698', 5, 0.4)))); mat('gold', lambda k: k.end(k.paint(k.mix(k.noise(60, 3), lin('#c08a2c'), lin('#ecc866')), '#4a2810', 0.6, 0.012, edge=('#fff0b8', 0.7), gloss=('#fff6d4', 5, 0.6), strokes=0.1)))
mat('jade', lambda k: k.end(k.paint(k.mix(k.noise(45, 4), lin('#86b494'), lin('#c4dcc4')), '#33564a', 0.6, 0.012, gloss=('#ffffff', 6, 0.6), strokes=0.1)))
if KING:   # 금실로 수놓은 용보
    def dragon(k): c = k.tex(args[2]).outputs[0]; th = k.m('ADD', 0.88, k.m('MULTIPLY', k.m('SINE', k.m('MULTIPLY', k.m('ADD', axis(k, 0), axis(k, 2)), 2400.0)), 0.12)); k.end(k.paint(k.mix(1.0, c, gray(k, th), 'MULTIPLY'), '#3a0f18', 0.6, 0.03, strokes=0.1, light=0.25))
    mat('dragon', dragon)
def pick(name):
    for key, v in (('lips', 'lips'), ('nail', 'nail'), ('low-poly', 'eye'), ('eyebrow', 'brow'), ('eyelash', 'lash')):
        if key in name: return v
    return 'skin' if name.startswith('Human.') else name.split('.')[0]
# ---------- 한 장에 모을 UV ----------
WEIGHT = {'Human': 1.0, 'beard': 1.5, 'hair': 0.6, 'coat': 0.72, 'skirt': 0.6, 'pants': 0.5, 'boots': 0.95, 'sash': 0.8, 'strings': 2.2, 'dragon': 1.75, 'cap': 0.85, 'gat': 0.75, 'belt': 1.0, 'collar': 0.9, 'white-collar': 0.7, 'fan': 1.1, 'manggeon': 0.8, 'ring': 1.0}
for i, o in enumerate(parts):
    w_ = 1.9 if o is brows else 1.0 if o is lashes else 1.5 if o is eyes else WEIGHT.get(o.name, 0.8)
    for j, m in enumerate(o.data.materials): o.data.materials[j] = made[pick(m.name)].mat
    L = o.data.uv_layers
    while len(L) > 1: L.remove(L[-1])
    L[0].name = 'src'; L.active = L[0]; u = L.new(name='atlas', do_init=True); L.active = u; area = lambda a, b, c: abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
    au = sum(area(*[u.data[q.loop_indices[t]].uv for t in (0, j, j + 1)]) for q in o.data.polygons for j in range(1, len(q.vertices) - 1)); aw = sum(q.area for q in o.data.polygons)
    if o.name == 'dragon': aw = au * (0.176 ** 2)   # 네 곳이 그림 한 칸을 함께 쓴다
    if o.name == 'strings': aw = au
    k = math.sqrt(aw / max(au, 1e-9)) * w_; head = {q.index: q.center.z > MOUTH.z - 0.075 for q in o.data.polygons} if o is body else {}; lo = [min(d.uv[t] for d in u.data) for t in (0, 1)]
    for q in o.data.polygons:
        z = 2.0 if head.get(q.index) else 1.0
        for li in q.loop_indices: w = u.data[li].uv; u.data[li].uv = ((w[0] - lo[0]) * k * z + i * 900 + (400 if z > 1 else 0), (w[1] - lo[1]) * k * z)
for o in (O['beard'], brows, lashes, *([] if KING else [O['strings']])): o.vertex_groups.new(name='away').add(range(len(o.data.vertices)), 1.0, 'REPLACE'); o.data.transform(__import__('mathutils').Matrix.Translation(AWAY))   # 굽는 동안만 떼어 놓아 밑의 살에 그늘이 지지 않게 한다
active(body); [o.select_set(True) for o in parts]; bpy.context.view_layer.objects.active = body; bpy.ops.object.join(); body.name = WHO
body.data.uv_layers.active = body.data.uv_layers['atlas']; body.data.uv_layers['atlas'].active_render = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, merge_overlap=True, margin_method='FRACTION', margin=0.0025, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
exec(part('# ---------- 굽기 ----------', 'rgba = np.concatenate'))
rgba = np.concatenate([shrink(color), shrink(alpha[..., None])], -1).astype(np.float32); png = os.path.join(OUT, WHO + '.png'); img = bpy.data.images.new(WHO, SIZE, SIZE, alpha=True); img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = png; img.file_format = 'PNG'; img.save()
r_ = s.render.image_settings; r_.file_format = 'WEBP'; r_.color_mode = 'RGBA'; r_.quality = 88; bpy.data.images.load(png).save_render(os.path.join(OUT, WHO + '.webp'), scene=s)
# ---------- 게임의 뼈에 이을 재료 ----------
me = body.data; gi = body.vertex_groups['away'].index
for v in me.vertices:
    if any(g.group == gi for g in v.groups): v.co -= AWAY
body.vertex_groups.remove(body.vertex_groups['away']); white = next(q for q in me.polygons if me.materials[q.material_index] == made['white'].mat); uv = me.uv_layers['atlas'].data; light = [sum(uv[i].uv[t] for i in white.loop_indices) / len(white.loop_indices) for t in (0, 1)]
k = N(WHO); t = k.n('TexImage', {'image': bpy.data.images.load(png, check_existing=False)}); b = k.n('BsdfPrincipled', Base_Color=t.outputs[0], Roughness=0.85); b.inputs['Specular IOR Level'].default_value = 0.15
k.t.links.new(k.m('GREATER_THAN', t.outputs[1], 0.5), b.inputs['Alpha']); k.t.links.new(b.outputs[0], k.out.inputs[0])
me.materials.clear(); me.materials.append(k.mat); me.polygons.foreach_set('material_index', [0] * len(me.polygons)); me.uv_layers.remove(me.uv_layers['src'])
low = min(v.co.z for v in me.vertices); me.calc_loop_triangles(); uv = me.uv_layers['atlas'].data; names = {g.index: g.name for g in body.vertex_groups}; end = lambda v: [v.x, v.y, v.z - low]; bones = {b.name: [end(rig.matrix_world @ b.head_local), end(rig.matrix_world @ b.tail_local)] for b in rig.data.bones}
json.dump({'bones': bones, 'tall': s['tall'] - low, 'light': light, 'tris': [[me.loops[i].vertex_index for i in t.loops] for t in me.loop_triangles], 'uv': [[[round(c, 5) for c in uv[i].uv] for i in t.loops] for t in me.loop_triangles], 'normal': [[[round(c, 4) for c in me.corner_normals[i].vector] for i in t.loops] for t in me.loop_triangles],
           'position': [[round(v.co.x, 5), round(v.co.y, 5), round(v.co.z - low, 5)] for v in me.vertices], 'weight': [{names[g.group]: round(g.weight, 4) for g in v.groups if names[g.group] in bones and g.weight > 0.001} for v in me.vertices]}, open(os.path.join(OUT, WHO + '-game.json'), 'w'))
for g in list(body.vertex_groups):
    if g.name not in bones: body.vertex_groups.remove(g)
m = body.modifiers.new('rig', 'ARMATURE'); m.object = rig
for m in list(bpy.data.materials):
    if m.users == 0 or m.name.startswith('p.'): bpy.data.materials.remove(m)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, WHO + '.blend')); print('완성 삼각형', sum(len(q.vertices) - 2 for q in me.polygons), '키', round(s['tall'] - low, 3), '모자까지', round(body.dimensions.z, 3))
