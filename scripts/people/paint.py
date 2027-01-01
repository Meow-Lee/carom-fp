"""서린 3단계: 게임용 무게로 줄이고, 붓질한 듯한 그림 한 장을 구워 GLB로 낸다. 사용: blender -b <결과 폴더>/dressed.blend --python paint.py -- <MakeHuman 재료 폴더> <결과 폴더> [game]"""
import bpy, bmesh, sys, os, math
import numpy as np
from mathutils import Vector
args = sys.argv[sys.argv.index('--') + 1:]; A, OUT = args[0].rstrip('/') + '/', args[1]; SIZE = 1024; TAG = 'seorin-game' if 'game' in args else 'seorin'; BIG = 2048
s = bpy.context.scene; s.render.engine = 'CYCLES'; p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'OPTIX'; p.get_devices()
for d in p.devices: d.use = d.type == 'OPTIX'
s.cycles.device = 'GPU'; s.cycles.samples = 24; s.cycles.use_denoising = False; s.view_settings.view_transform = 'Standard'
O = bpy.data.objects; rig = next(o for o in O if o.type == 'ARMATURE'); lin = lambda h: tuple((lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)
find = lambda k: next(o for o in O if o.type == 'MESH' and k in o.name)
body = O['Human']; eyes, brows, lashes, hair = find('low-poly'), find('eyebrow'), find('eyelash'), find('bob'); under, jacket, shirt, pants, boots, pouch, flap = (O[n] for n in ('under', 'jacket', 'shirt', 'pants', 'boots', 'pouch', 'flap'))
parts = [body, eyes, brows, lashes, hair, under, jacket, shirt, pants, boots, pouch, flap]
def active(o): bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
for o in parts:
    active(o)
    for m in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=m.name)
    o.parent = None
# ---------- 줄이기 ----------
neck = (rig.matrix_world @ rig.pose.bones['neck01'].head).z
def thin(o, ratio, keep=None):
    active(o); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = ratio; m.use_collapse_triangulate = True
    if keep:
        g = o.vertex_groups.new(name='keep')
        for v in o.data.vertices: g.add([v.index], keep(v.co), 'REPLACE')
        m.vertex_group = 'keep'; m.invert_vertex_group = True; m.vertex_group_factor = 1.0
    bpy.ops.object.modifier_apply(modifier='d')
c_eye = {sx: sum((v.co for v in eyes.data.vertices if v.co.x * sx > 0), Vector()) / max(1, sum(v.co.x * sx > 0 for v in eyes.data.vertices)) for sx in (1, -1)}
face = lambda c: max(0.0, 1 - min((c - c_eye[1]).length, (c - c_eye[-1]).length, (c - (c_eye[1] + c_eye[-1]) / 2 + Vector((0, 0, 0.06))).length) / 0.07)
def hide():
    """밖에서 보이지 않는 면을 지운다: 머리카락 밑의 두피, 입속, 재킷 안의 티셔츠"""
    from mathutils.bvhtree import BVHTree
    dg = bpy.context.evaluated_depsgraph_get(); trees = [BVHTree.FromObject(o, dg) for o in parts if o not in (brows, lashes)]
    dirs = [Vector((math.cos(a * 2.39996) * math.sqrt(1 - z * z), math.sin(a * 2.39996) * math.sqrt(1 - z * z), z)) for a in range(72) for z in (1 - (a + 0.5) / 36,)]
    for o in (body, under, jacket, shirt, pants, boots):
        bm = bmesh.new(); bm.from_mesh(o.data); gone = []
        for f in bm.faces:
            pts = [f.calc_center_median() + f.normal * 0.0008]; both = o in (under, jacket)
            if not any((both or d.dot(f.normal) > 0.03) and not any(t.ray_cast(p_ + d * 0.0006, d, 3.0)[0] for t in trees) for p_ in pts for d in dirs): gone.append(f)
        # 경계의 면은 남겨 틈이 보이지 않게 한다
        g = set(gone); gone = [f for f in gone if all(h in g for v in f.verts for h in v.link_faces)]; bmesh.ops.delete(bm, geom=gone, context='FACES'); print('지운 면', o.name, len(gone)); bm.to_mesh(o.data); bm.free()
hide()
thin(body, 0.39, face); thin(hair, 0.72); thin(under, 0.5); thin(shirt, 0.6); thin(pants, 0.85); thin(boots, 0.3)
for o in parts:
    print('부분', o.name, sum(len(q.vertices) - 2 for q in o.data.polygons))
    for q in o.data.polygons: q.use_smooth = True
# ---------- 그림 재료 ----------
class N:
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name); self.mat.use_nodes = True; self.t = self.mat.node_tree; self.t.nodes.clear(); self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
    def n(self, kind, props=None, **inputs):
        x = self.t.nodes.new('ShaderNode' + kind)
        for k, v in (props or {}).items(): setattr(x, k, v)
        for k, v in inputs.items():
            i = x.inputs[int(k[1:])] if k[0] == '_' else x.inputs[k.replace('_', ' ')]
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, i)
            else: i.default_value = v
        return x
    def m(self, op, a, b=0.0, c=False): return self.n('Math', {'operation': op, 'use_clamp': c}, _0=a, _1=b).outputs[0]
    def mix(self, f, a, b, kind='MIX'): x = self.n('MixRGB', {'blend_type': kind}, _0=f, _1=a, _2=b); return x.outputs[0]
    def noise(self, scale, detail=3, stretch=(1, 1, 1)): return self.n('TexNoise', Vector=self.n('VectorMath', {'operation': 'MULTIPLY'}, _0=self.pos(), _1=stretch).outputs[0], Scale=scale, Detail=detail).outputs[0]
    def pos(self): return self.n('NewGeometry').outputs['Position']
    def tex(self, path, uv=True): return self.n('TexImage', {'image': bpy.data.images.load(path, check_existing=True)}, Vector=self.n('UVMap', {'uv_map': 'src'}).outputs[0])
    def lum(self, path, mean): return self.m('DIVIDE', self.n('RGBToBW', Color=self.tex(path).outputs[0]).outputs[0], mean)
    def blob(self, at, r, squash=(1, 1, 1)):
        """at 둘레의 부드러운 얼룩 0~1"""
        d = self.n('VectorMath', {'operation': 'MULTIPLY'}, _0=self.n('VectorMath', {'operation': 'SUBTRACT'}, _0=self.pos(), _1=at).outputs[0], _1=squash).outputs[0]; l = self.n('VectorMath', {'operation': 'LENGTH'}, _0=d).outputs['Value']
        return self.m('POWER', 2.718, self.m('MULTIPLY', self.m('POWER', self.m('DIVIDE', l, r), 2.0), -1.0))
    def facing(self, d, power):
        v = Vector(d).normalized(); return self.m('POWER', self.m('MAXIMUM', self.n('VectorMath', {'operation': 'DOT_PRODUCT'}, _0=self.n('NewGeometry').outputs['Normal'], _1=v).outputs['Value'], 0.0), power)
    def paint(self, base, shade='#241b3a', depth=0.55, ao=0.06, edge=None, gloss=None, strokes=0.16, light=0.45):
        """base에 위에서 오는 빛, 구석 그늘, 붓 자국, 닳은 모서리를 그려 넣는다"""
        up = self.m('ADD', 1 - light, self.m('MULTIPLY', self.m('ADD', self.m('MULTIPLY', self.n('SeparateXYZ', Vector=self.n('NewGeometry').outputs['Normal']).outputs[2], 0.5), 0.5), light * 1.15))
        occ = self.m('POWER', self.n('AmbientOcclusion', {'samples': 12}, Distance=ao).outputs['AO'], 1.3); lit = self.m('MULTIPLY', up, self.m('ADD', 0.25, self.m('MULTIPLY', occ, 0.75)), True)
        # 붓 자국: 길쭉한 얼룩으로 밝기를 흔든다
        brush = self.m('ADD', 1 - strokes, self.m('MULTIPLY', self.m('ADD', self.noise(38, 2, (1, 1, 0.3)), self.noise(95, 1, (0.5, 1, 1))), strokes))
        c = self.mix(1.0, base, self.n('CombineColor', Red=brush, Green=brush, Blue=brush).outputs[0], 'MULTIPLY'); dark = self.mix(depth, self.mix(1.0, c, (0.33, 0.3, 0.4, 1), 'MULTIPLY'), lin(shade)) if False else self.mix(depth * 0.25, self.mix(1.0, c, (0.36, 0.32, 0.43, 1), 'MULTIPLY'), lin(shade))
        c = self.mix(lit, dark, c)
        if gloss:
            col, power, amount = gloss; g = self.m('ADD', self.facing((-0.5, -0.6, 0.75), power), self.m('MULTIPLY', self.facing((0.8, 0.35, 0.35), power), 0.6)); g = self.m('MULTIPLY', g, self.m('GREATER_THAN', self.noise(30, 3, (1, 1, 0.35)), 0.42) if False else self.m('MULTIPLY', self.noise(26, 3, (1, 1, 0.4)), 1.7)); c = self.mix(self.m('MULTIPLY', self.m('MULTIPLY', g, occ), amount, True), c, lin(col))
        if edge:
            col, amount = edge; w = self.m('MULTIPLY', self.m('SUBTRACT', self.n('NewGeometry').outputs['Pointiness'], 0.52), 9.0, True); w = self.m('MULTIPLY', w, self.m('MULTIPLY', self.noise(55, 4), 1.6)); c = self.mix(self.m('MULTIPLY', w, amount, True), c, lin(col))
        return c
    def end(self, color, alpha=None): self.color, self.alpha = color, alpha; return self
    def show(self, what):
        """what: color나 alpha를 굽도록 잇는다"""
        src = self.color if what == 'color' else (self.alpha if self.alpha is not None else (1, 1, 1, 1)); self.t.links.new(self.n('Emission', Color=src, Strength=1.0).outputs[0], self.out.inputs[0])
SUIT, CAS = A + 'clothes/male_casualsuit05/male_casualsuit05_diffuse.png', A + 'clothes/female_casualsuit01/female_casualsuit01_diffuse.png'
def const(h, k=None): return lin(h)
def times(k, h, v): return k.mix(1.0, lin(h), k.n('CombineColor', Red=v, Green=v, Blue=v).outputs[0], 'MULTIPLY')
made = {}
def mat(name, f): k = N('p.' + name); f(k); made[name] = k; return k
# 왼쪽(+x) 눈썹을 가로지르는 흉터
bl = [v.co for v in brows.data.vertices if v.co.x > 0]; bx = min(c.x for c in bl) * 0.36 + max(c.x for c in bl) * 0.64; bz = sum(c.z for c in bl) / len(bl); by = min(c.y for c in bl)
def scar(k, width, reach):
    q = k.n('SeparateXYZ', Vector=k.pos()).outputs; dz = k.m('SUBTRACT', q[2], bz); line = k.m('ABSOLUTE', k.m('SUBTRACT', k.m('SUBTRACT', q[0], bx), k.m('MULTIPLY', dz, 0.35)))
    return k.m('MULTIPLY', k.m('MULTIPLY', k.m('LESS_THAN', line, width), k.m('LESS_THAN', k.m('ABSOLUTE', dz), reach)), k.m('LESS_THAN', q[1], by + 0.02))
def skin(k, lips=False):
    c = k.tex(A + 'skins/young_asian_female/young_lightskinned_female_diffuse3.png').outputs[0]; c = k.n('HueSaturation', Hue=0.497, Saturation=1.04, Value=0.97, Fac=1.0, Color=c).outputs[0]
    for sx in (1, -1):
        e = c_eye[sx]; c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.006, -0.012, 0.007)), 0.0165, (0.75, 0.6, 1.25)), 0.72), c, lin('#4a2036'))   # 눈 화장
        c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.02, -0.004, -0.032)), 0.02, (0.8, 0.5, 1.2)), 0.3), c, lin('#d0705f'))   # 볼의 붉은 기
        c = k.mix(k.m('MULTIPLY', k.blob(e + Vector((sx * 0.022, 0.0, -0.056)), 0.018, (0.7, 0.5, 1)), 0.28), c, lin('#8a4a44'))   # 볼 아래 그늘
    c = k.mix(k.m('MULTIPLY', k.blob((c_eye[1] + c_eye[-1]) / 2 + Vector((0, -0.04, -0.034)), 0.011), 0.35), c, lin('#ffe2cf'))   # 콧등의 빛
    if lips: c = k.mix(0.4, c, lin('#a04450'))
    c = k.mix(k.m('MULTIPLY', scar(k, 0.0011, 0.012), 0.8), c, lin('#f0b8a8')); k.end(k.paint(c, '#5a2035', 0.9, 0.05, strokes=0.1, light=0.34))
mat('skin', skin); mat('lips', lambda k: skin(k, True))
mat('nail', lambda k: k.end(k.paint(lin('#2a1a24'), strokes=0.05)))
mat('glove', lambda k: k.end(k.paint(k.mix(k.m('GREATER_THAN', k.noise(300, 1), 0.55), lin('#1c1b21'), lin('#26252c')), edge=('#5d5a62', 0.6), gloss=('#6d6a78', 5, 0.35))))
def eye(k):
    c = k.mix(1.0, k.tex(A + 'eyes/materials/grey_eye.png').outputs[0], lin('#dcd6dc'), 'MULTIPLY')
    for sx in (1, -1): e = c_eye[sx]; c = k.mix(k.m('GREATER_THAN', k.blob(e + Vector((-0.0035, -0.013, 0.0035)), 0.0026), 0.4), c, (1, 1, 1, 1))
    q = k.n('SeparateXYZ', Vector=k.pos()).outputs[2]; top = k.m('MULTIPLY', k.m('SUBTRACT', q, c_eye[1].z - 0.001), 130.0, True); k.end(k.mix(k.m('MULTIPLY', top, 0.55), c, lin('#2a1a28')))
mat('eye', eye)
def brow(k): t = k.tex(A + 'eyebrows/eyebrow001/' + next(f for f in os.listdir(A + 'eyebrows/eyebrow001') if f.endswith('.png'))); a = k.m('MULTIPLY', k.m('MULTIPLY', t.outputs[1], 1.5, True), k.m('SUBTRACT', 1.0, scar(k, 0.0017, 0.05))); k.end(lin('#3a3038'), k.n('CombineColor', Red=a, Green=a, Blue=a).outputs[0])
def lash(k): t = k.tex(A + 'eyelashes/eyelashes02/' + next(f for f in os.listdir(A + 'eyelashes/eyelashes02') if f.endswith('.png'))); a = k.m('MULTIPLY', t.outputs[1], 1.6, True); k.end(lin('#140d14'), k.n('CombineColor', Red=a, Green=a, Blue=a).outputs[0])
mat('brow', brow); mat('lash', lash)
ROOT = max(v.co.z for v in hair.data.vertices); TIP = min(v.co.z for v in hair.data.vertices)
def strands(k, h, deep, bright):
    l = k.lum(A + 'hair/bob02/bob02_diffuse.png', 0.42); v = k.m('MAXIMUM', k.m('ADD', 0.55, k.m('MULTIPLY', l, 0.45)), 0.86)
    z = k.n('SeparateXYZ', Vector=k.pos()).outputs[2]; t = k.m('DIVIDE', k.m('SUBTRACT', z, TIP), ROOT - TIP, True)
    c = k.mix(t, k.mix(0.55, times(k, h, v), lin(deep)), times(k, h, v)); ring = k.m('POWER', 2.718, k.m('MULTIPLY', k.m('POWER', k.m('DIVIDE', k.m('SUBTRACT', t, 0.72), 0.11), 2.0), -1.0))   # 정수리 둘레의 윤기
    c = k.mix(k.m('MULTIPLY', k.m('MULTIPLY', ring, k.noise(70, 2, (1, 1, 0.12))), 1.0, True), c, lin(bright)); k.end(k.paint(c, '#55507a', 0.8, 0.012, strokes=0.22, light=0.42))
mat('hair', lambda k: strands(k, '#b9bbc6', '#5d5a70', '#f6f6ff')); mat('hair-under', lambda k: strands(k, '#7d2451', '#3a1030', '#d05a90'))
def leather(k): k.end(k.paint(times(k, '#2d2a34', k.m('ADD', 0.35, k.m('MULTIPLY', k.lum(SUIT, 0.1), 0.65))), ao=0.05, edge=('#7d7278', 0.38), gloss=('#9397b0', 7, 0.6), strokes=0.3))
mat('leather', leather); mat('neon', lambda k: k.end(lin('#ff3d8b')))
def rib(k): z = k.n('SeparateXYZ', Vector=k.pos()).outputs; w = k.m('SINE', k.m('MULTIPLY', k.m('ADD', z[0], k.m('MULTIPLY', z[1], 0.8)), 900.0)); k.end(k.paint(k.mix(k.m('ADD', 0.5, k.m('MULTIPLY', w, 0.5)), lin('#1d1c22'), lin('#34323a'))))
mat('rib', rib)
mat('tee', lambda k: k.end(k.paint(k.mix(k.noise(8, 4), lin('#3c3d46'), lin('#50515b')), ao=0.1, strokes=0.24))); mat('tee-rib', lambda k: k.end(k.paint(lin('#33343c'))))
KNEE = {sx: rig.matrix_world @ rig.pose.bones[f'lowerleg01.{"L" if sx > 0 else "R"}'].head for sx in (1, -1)}
def canvas(k):
    c = times(k, '#4a4b53', k.m('ADD', 0.3, k.m('MULTIPLY', k.lum(CAS, 0.17), 0.7)))
    for sx in (1, -1): c = k.mix(k.m('MULTIPLY', k.m('MULTIPLY', k.blob(KNEE[sx] + Vector((0, -0.06, 0.01)), 0.075, (1.1, 0.8, 0.8)), k.noise(60, 4, (0.5, 1, 1.6))), 1.1, True), c, lin('#9a968f'))
    k.end(k.paint(c, ao=0.09, edge=('#85838a', 0.7), strokes=0.3))
mat('canvas', canvas); mat('canvas-dark', lambda k: k.end(k.paint(lin('#26272d'))))
mat('boot', lambda k: k.end(k.paint(k.mix(k.noise(20, 4), lin('#1d1b20'), lin('#322d30')), ao=0.04, edge=('#8a7f7c', 0.45), gloss=('#7f839a', 5, 0.45), strokes=0.3)))
mat('sole', lambda k: k.end(k.paint(k.mix(k.noise(40, 4), lin('#2c2a2c'), lin('#3f3b3c')), edge=('#8f857c', 0.4)))); mat('strap', lambda k: k.end(k.paint(k.mix(k.noise(25, 4), lin('#2a2020'), lin('#40302a')), ao=0.03, edge=('#9a8068', 0.35), strokes=0.3)))
mat('leather-brown', lambda k: k.end(k.paint(k.mix(k.noise(25, 4), lin('#4e3225'), lin('#6e4a35')), ao=0.03, edge=('#c09a72', 0.4), strokes=0.3)))
def pick(name):
    for k, v in (('lips', 'lips'), ('nail', 'nail'), ('glove', 'glove'), ('Human.low-poly', 'eye'), ('eyebrow', 'brow'), ('eyelash', 'lash')):
        if k in name: return v
    return 'skin' if name.startswith('Human.') else name.split('.')[0]
# ---------- 한 장에 모을 UV ----------
WEIGHT = {body: 1.0, eyes: 1.5, brows: 1.9, lashes: 1.0, hair: 0.95, under: 0.4, jacket: 1.0, shirt: 0.5, pants: 0.75, boots: 0.8, pouch: 0.7, flap: 0.7}
for i, o in enumerate(parts):
    for j, m in enumerate(o.data.materials): o.data.materials[j] = made[pick(m.name)].mat
    active(o); bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
    if o in (pouch, flap): bpy.ops.uv.smart_project(angle_limit=1.1)
    bpy.ops.object.mode_set(mode='OBJECT'); L = o.data.uv_layers
    while len(L) > 1: L.remove(L[-1])
    for q in o.data.polygons:   # 네온 테두리는 폭이 없는 면이라 그림 속 한 칸을 함께 쓴다
        if o is jacket and o.data.materials[q.material_index] == made['neon'].mat:
            for n, li in enumerate(q.loop_indices): L[0].data[li].uv = (3 + (n in (1, 2)) * 0.03, 3 + (n in (2, 3)) * 0.03)
    L[0].name = 'src'; u = L.new(name='atlas', do_init=True); L.active = u; area = lambda a, b, c: abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2
    # 겹친 좌우(신발)는 한 번만 센 셈이 되게 표면 넓이에 맞춰 배율을 정한다
    au = sum(area(*[u.data[q.loop_indices[t]].uv for t in (0, j, j + 1)]) for q in o.data.polygons for j in range(1, len(q.vertices) - 1)); aw = sum(q.area for q in o.data.polygons); k = math.sqrt(aw / max(au, 1e-9)) * WEIGHT[o]
    head = {}
    if o is body:   # 얼굴에 그림을 더 많이 준다
        for q in o.data.polygons: head[q.index] = q.center.z > neck - 0.02
    for q in o.data.polygons:
        for li in q.loop_indices: w = u.data[li].uv; z = 1.9 if head.get(q.index) else 1.0; u.data[li].uv = (w[0] * k * z + i * 20 + (8 if z > 1 else 0), w[1] * k * z)
active(body); [o.select_set(True) for o in parts]; bpy.context.view_layer.objects.active = body; bpy.ops.object.join(); body.name = 'Seorin'
body.data.uv_layers.active = body.data.uv_layers['atlas']; body.data.uv_layers['atlas'].active_render = True
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, scale=True, merge_overlap=True, margin_method='FRACTION', margin=0.003, shape_method='CONCAVE'); bpy.ops.object.mode_set(mode='OBJECT')
# ---------- 굽기 ----------
def bake(what):
    img = bpy.data.images.new(what, BIG, BIG, alpha=False, float_buffer=True); img.colorspace_settings.name = 'Non-Color' if what == 'alpha' else 'Linear Rec.709'
    for k in made.values(): k.show(what); t = k.n('TexImage', {'image': img}); k.t.nodes.active = t; t.select = True
    bpy.ops.object.bake(type='EMIT', margin=12, margin_type='EXTEND', use_clear=True); a = np.empty(BIG * BIG * 4, np.float32); img.pixels.foreach_get(a); return a.reshape(BIG, BIG, 4)[..., :3]
color, alpha = bake('color'), bake('alpha')[..., 0]
srgb = lambda c: np.where(c <= 0.0031308, c * 12.92, 1.055 * np.clip(c, 1e-6, None) ** (1 / 2.4) - 0.055); color = np.clip(srgb(color), 0, 1)
def box(a, r):
    """(2r+1) 네모 평균"""
    for ax in (0, 1): c = np.cumsum(np.pad(a, [(r + 1, r) if i == ax else (0, 0) for i in range(a.ndim)], mode='edge'), axis=ax, dtype=np.float64); a = (np.take(c, range(2 * r + 1, c.shape[ax]), axis=ax) - np.take(c, range(0, c.shape[ax] - 2 * r - 1), axis=ax)) / (2 * r + 1)
    return a.astype(np.float32)
def kuwahara(a, r):
    """둘레 네 칸 가운데 가장 고른 칸의 평균을 쓴다. 경계는 또렷하고 면은 붓으로 뭉갠 듯해진다"""
    h = r // 2; m, sq = box(a, h), box((a ** 2).sum(-1), h); var = sq - (m ** 2).sum(-1); best, out = np.full(var.shape, 1e9, np.float32), np.zeros_like(a)
    for dy in (-h, h):
        for dx in (-h, h): v = np.roll(var, (dy, dx), (0, 1)); q = v < best; best = np.where(q, v, best); out[q] = np.roll(m, (dy, dx), (0, 1))[q]
    return out
soft = kuwahara(color, 6); color = np.clip(soft * 0.72 + color * 0.28, 0, 1); color = np.clip(color + (color - box(color, 3)) * 0.5, 0, 1)
f = BIG // SIZE; shrink = lambda a: a.reshape(SIZE, f, SIZE, f, -1).mean((1, 3))
rgba = np.concatenate([shrink(color), shrink(alpha[..., None])], -1).astype(np.float32); img = bpy.data.images.new('seorin', SIZE, SIZE, alpha=True); img.pixels.foreach_set(rgba.ravel()); img.filepath_raw = os.path.join(OUT, TAG + '.png'); img.file_format = 'PNG'; img.save()
# ---------- 내보내기 ----------
k = N('seorin'); t = k.n('TexImage', {'image': bpy.data.images.load(os.path.join(OUT, TAG + '.png'), check_existing=False)}); b = k.n('BsdfPrincipled', Base_Color=t.outputs[0], Roughness=0.85); b.inputs['Specular IOR Level'].default_value = 0.15
k.t.links.new(k.m('GREATER_THAN', t.outputs[1], 0.5), b.inputs['Alpha']); k.t.links.new(b.outputs[0], k.out.inputs[0])
body.data.materials.clear(); body.data.materials.append(k.mat); body.data.polygons.foreach_set('material_index', [0] * len(body.data.polygons)); body.data.uv_layers.remove(body.data.uv_layers['src'])
low = min(v.co.z for v in body.data.vertices); body.data.transform(__import__('mathutils').Matrix.Translation((0, 0, -low)))
if 'game' in args:
    # 게임의 뼈에 이을 재료: 면과 UV, 꼭짓점마다의 뼈 무게, MPFB 뼈의 자리. 잇는 일은 rig.ts가 한다
    import json
    me = body.data; me.calc_loop_triangles(); uv = me.uv_layers['atlas'].data; names = {g.index: g.name for g in body.vertex_groups}; bones = {b.name: [list((rig.matrix_world @ b.head_local) - Vector((0, 0, low))), list((rig.matrix_world @ b.tail_local) - Vector((0, 0, low)))] for b in rig.data.bones}
    json.dump({'bones': bones, 'tris': [[me.loops[i].vertex_index for i in t.loops] for t in me.loop_triangles], 'uv': [[[round(c, 5) for c in uv[i].uv] for i in t.loops] for t in me.loop_triangles], 'normal': [[[round(c, 4) for c in me.corner_normals[i].vector] for i in t.loops] for t in me.loop_triangles],
               'position': [[round(c, 5) for c in v.co] for v in me.vertices], 'weight': [{names[g.group]: round(g.weight, 4) for g in v.groups if names[g.group] in bones and g.weight > 0.001} for v in me.vertices]}, open(os.path.join(OUT, 'seorin-game.json'), 'w'))
for g in list(body.vertex_groups): body.vertex_groups.remove(g)
for o in list(O):
    if o is not body: O.remove(o)
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, TAG + '.blend')); active(body)
bpy.ops.export_scene.gltf(filepath=os.path.join(OUT, TAG + '.glb'), export_format='GLB', use_selection=True, export_image_format='WEBP', export_image_quality=88, export_animations=False)
print('완성 삼각형', sum(len(q.vertices) - 2 for q in body.data.polygons), 'GLB', round(os.path.getsize(os.path.join(OUT, TAG + '.glb')) / 1e6, 2), 'MB, 키', round(body.dimensions.z, 3))
