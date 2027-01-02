"""한옥의 두 사람 1단계: 몸을 만들고 현대 한복을 재단해 입힌다. 사용: blender -b --python joseon-dress.py -- <MakeHuman 재료 폴더> <결과 폴더> scholar|king
팔을 벌린 기본 자세로 둔다. 그림은 joseon-paint.py가 굽고, 게임의 뼈에는 rig.ts가 잇는다"""
import bpy, bmesh, sys, os, math, importlib, functools; print = functools.partial(print, flush=True)
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
ARGS = sys.argv[sys.argv.index('--') + 1:]; A, OUT, WHO = ARGS[0].rstrip('/') + '/', ARGS[1], ARGS[2]; KING = WHO == 'king'; PI = math.pi
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
pkg = 'bl_ext.user_default.mpfb'
if pkg not in bpy.context.preferences.addons: bpy.ops.preferences.addon_enable(module=pkg)
H = importlib.import_module(pkg + '.services.humanservice').HumanService; T = importlib.import_module(pkg + '.services.targetservice').TargetService
race = dict(asian=0.8, caucasian=0.2, african=0.0)
info = dict(gender=0.97, age=0.56, muscle=0.68, weight=0.47, proportions=1.0, height=0.56, cupsize=0.3, firmness=0.5, race=race) if KING else dict(gender=0.9, age=0.53, muscle=0.52, weight=0.27, proportions=1.0, height=0.55, cupsize=0.3, firmness=0.5, race=race)
body = H.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=info)
def shape(**k):
    for name, v in k.items():
        for n in ([f'l-{name[3:]}', f'r-{name[3:]}'] if name.startswith('lr_') else [name]):
            n = n.replace('_', '-'); p = T.target_full_path(n)
            if p: T.load_target(body, p, weight=v, name=n)
            else: print('없는 모양', n)
legs = dict(upperlegs_height_incr=0.45, lowerlegs_height_incr=0.45)
if KING: shape(head_square=0.3, chin_width_incr=0.25, chin_prominent_incr=0.3, chin_bones_incr=0.35, lr_cheek_bones_incr=0.35, lr_cheek_volume_decr=0.3, lr_eye_scale_incr=0.3, lr_eye_corner2_up=0.3, lr_eye_height2_decr=0.25, nose_scale_horiz_decr=0.3, nose_hump_incr=0.15, nose_scale_vert_incr=0.1, mouth_scale_horiz_incr=0.05, neck_scale_horiz_incr=0.15, torso_vshape_incr=0.45, hip_scale_horiz_decr=0.3, **legs)
else: shape(head_oval=0.35, head_fat_decr=0.3, chin_width_decr=0.3, chin_prominent_incr=0.15, lr_cheek_bones_incr=0.3, lr_cheek_volume_decr=0.3, lr_eye_scale_incr=0.35, lr_eye_corner2_down=0.15, lr_eye_height3_decr=0.3, lr_eye_bag_incr=0.15, nose_scale_horiz_decr=0.4, nose_hump_incr=0.15, mouth_angles_up=0.6, mouth_scale_horiz_incr=0.15, neck_scale_horiz_decr=0.1, hip_scale_horiz_decr=0.3, measure_shoulder_dist_decr=0.45, torso_scale_horiz_decr=0.2, lr_upperarm_fat_decr=0.3, **legs)
SKIN = 'middleage_asian_male' if KING else 'young_asian_male'; H.set_character_skin(A + f'skins/{SKIN}/{SKIN}.mhmat', body, skin_type='MAKESKIN')
rig = H.add_builtin_rig(body, 'default', import_weights=True); rig = rig or body.parent
def add(p, t): return H.add_mhclo_asset(A + p, body, asset_type=t, subdiv_levels=0, material_type='MAKESKIN', set_up_rigging=True, interpolate_weights=True, import_subrig=False, import_weights=True)
BROW = 'eyebrow009' if KING else 'eyebrow012'
eyes, brows, lashes = add('eyes/low-poly/low-poly.mhclo', 'Eyes'), add(f'eyebrows/{BROW}/{BROW}.mhclo', 'Eyebrows'), add('eyelashes/eyelashes04/eyelashes04.mhclo', 'Eyelashes')
cloth, shoes = add('clothes/male_casualsuit02/male_casualsuit02.mhclo', 'Clothes'), add('clothes/shoes03/shoes03.mhclo', 'Clothes')

# ---------- 도구 ----------
def freeze(o):
    """모양 키와 뼈 아닌 수정자를 굳힌다"""
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys: o.shape_key_add(name='mix', from_mix=True); [o.shape_key_remove(k) for k in list(o.data.shape_keys.key_blocks)[:-1]]; o.shape_key_clear()
    for m in list(o.modifiers):
        if m.type != 'ARMATURE': o.modifiers.remove(m)
    if o.matrix_world != Matrix(): o.data.transform(o.matrix_world); o.matrix_parent_inverse = Matrix(); o.matrix_basis = Matrix()
for o in (body, eyes, brows, lashes, cloth, shoes): freeze(o)
def islands(bm):
    seen, out = set(), []
    for f in bm.faces:
        if f in seen: continue
        todo, part = [f], []; seen.add(f)
        while todo:
            g = todo.pop(); part.append(g)
            for e in g.edges:
                for h in e.link_faces:
                    if h not in seen: seen.add(h); todo.append(h)
        out.append(part)
    return out
def copy(src, name): o = src.copy(); o.data = src.data.copy(); o.name = name; bpy.context.scene.collection.objects.link(o); return o
def take(src, name, keep):
    """조각 가운데 keep(면 목록)인 것만 떼어 새 물체로"""
    o = copy(src, name); bm = edit(o); bmesh.ops.delete(bm, geom=[f for p in islands(bm) if not keep(p) for f in p], context='FACES'); done(o, bm); return o
def edit(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); return bm
def done(o, bm): bm.normal_update(); bm.to_mesh(o.data); bm.free()
geo = lambda bm: list(bm.verts) + list(bm.edges) + list(bm.faces)
def cut(bm, co, no, drop=False, near=None):
    """평면으로 자른다. drop이면 no 쪽을 버린다. near가 있으면 그 꼭짓점들만 자른다"""
    g = geo(bm)
    if near: vs = {v for v in bm.verts if near(v.co)}; g = list(vs) + [e for e in bm.edges if all(v in vs for v in e.verts)] + [f for f in bm.faces if all(v in vs for v in f.verts)]
    return bmesh.ops.bisect_plane(bm, geom=g, plane_co=co, plane_no=no, clear_outer=drop)
def rim(bm, depth, test=lambda c: True, slot=None):
    """열린 가장자리를 안쪽으로 접어 두께가 있어 보이게 한다"""
    edges = [e for e in bm.edges if e.is_boundary and test((e.verts[0].co + e.verts[1].co) / 2)]; nor = {v: v.normal.copy() for e in edges for v in e.verts}; dl = bm.verts.layers.deform.active
    r = bmesh.ops.extrude_edge_only(bm, edges=edges); new = [v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]; old = list(nor)
    for v in new:
        near = min(old, key=lambda q: (q.co - v.co).length_squared); v.co -= nor[near] * depth
        if dl:
            for k, w in near[dl].items(): v[dl][k] = w
    if slot is not None:
        for f in (g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)): f.material_index = slot
def slots(o, *names):
    o.data.materials.clear()
    for n in names: o.data.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n))
    o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
at = lambda b, end='head_local': rig.matrix_world @ getattr(rig.data.bones[b], end)
size = len
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
def rigged(o):
    m = o.modifiers.new('rig', 'ARMATURE'); m.object = rig; return o
def solid(name, mats, make):
    """새 물체. make가 bmesh를 채운다"""
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bm.verts.layers.deform.verify(); make(bm); bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces)); bm.normal_update(); bm.to_mesh(me); bm.free(); (me.uv_layers or me.uv_layers.new(name='UVMap')); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
    for m in mats: me.materials.append(bpy.data.materials.get(m) or bpy.data.materials.new(m))
    return rigged(o)
def hang(o, f):
    """f(자리)가 돌려준 뼈 무게를 단다"""
    groups = {}
    for v in o.data.vertices:
        for b, w in f(v.co).items():
            if w > 0.001: groups.setdefault(b, o.vertex_groups.new(name=b) if b not in groups else None).add([v.index], w, 'REPLACE')
    return o
def borrow(*srcs):
    """가장 가까운 꼭짓점의 뼈 무게를 빌리는 함수"""
    vs = [(s, v) for s in srcs for v in s.data.vertices]; kd = KDTree(len(vs)); [kd.insert(v.co, i) for i, (_, v) in enumerate(vs)]; kd.balance(); names = {s: {g.index: g.name for g in s.vertex_groups} for s in srcs}
    kept = [{names[s][g.group]: g.weight for g in v.groups if names[s][g.group] in rig.data.bones} for s, v in vs]   # 나중에 면을 고쳐도 되게 미리 적어 둔다
    return lambda c: kept[kd.find(c)[1]]
SPOT = [0]
def sheet(bm, rows, slot=0, loop=False, flip=False):
    """점의 줄들을 면으로 잇고, UV를 실제 길이로 준다"""
    rows = [[Vector(p) for p in r] for r in rows]; vs = [[bm.verts.new(p) for p in r] for r in rows]; uv = bm.loops.layers.uv.verify(); n = len(rows[0]); SPOT[0] += 1; o_ = SPOT[0] * 10.0
    gap = lambda a, b: sum((p - q).length for p, q in zip(a, b)) / len(a); across, down = [0.0], [0.0]
    for i in range(n if loop else n - 1): across.append(across[-1] + max((r[i] - r[(i + 1) % n]).length for r in rows))
    for a, b in zip(rows, rows[1:]): down.append(down[-1] + gap(a, b))
    for j, (a, b) in enumerate(zip(vs, vs[1:])):
        for i in range(n if loop else n - 1):
            q = [(a[i], across[i], down[j]), (a[(i + 1) % n], across[i + 1], down[j]), (b[(i + 1) % n], across[i + 1], down[j + 1]), (b[i], across[i], down[j + 1])]; q = q[::-1] if flip else q
            if len({tuple(v.co) for v, _, _ in q}) > 2:
                f = bm.faces.new([v for v, _, _ in q]); f.material_index = slot
                for l, (_, x, y) in zip(f.loops, q): l[uv].uv = (o_ + x, y)
    return vs
def lid(bm, ring_, slot=0):
    """둘레를 막는 면 하나. UV는 그 면에 눕혀 준다"""
    f = bm.faces.new(ring_); f.material_index = slot; f.normal_update(); uv = bm.loops.layers.uv.verify(); SPOT[0] += 1; u = f.normal.orthogonal().normalized(); w = f.normal.cross(u); c = f.calc_center_median()
    for l in f.loops: d = l.vert.co - c; l[uv].uv = (SPOT[0] * 10.0 + d.dot(u), d.dot(w))
    return f
def tube(bm, line, r, n=6, slot=0, cap=True):
    """점들을 따라가는 대롱. r은 값이나 함수(0~1)"""
    line = [Vector(p) for p in line]; rows = []; side = None
    for i, p in enumerate(line):
        d = (line[min(i + 1, len(line) - 1)] - line[max(i - 1, 0)]).normalized(); side = (side - d * side.dot(d)).normalized() if side else d.orthogonal().normalized(); up = d.cross(side); k = r(i / (len(line) - 1)) if callable(r) else r
        rows.append([p + (side * math.cos(a) + up * math.sin(a)) * k for a in (2 * PI * j / n for j in range(n))])
    vs = sheet(bm, rows, slot, True)
    if cap:
        for q in (vs[0][::-1], vs[-1]): lid(bm, q, slot)
def bead(bm, c, r, slot=0, squash=1.0):
    m = Matrix.Translation(c) @ Matrix.Diagonal((r, r, r * squash, 1)); fs = {f for v in bmesh.ops.create_icosphere(bm, subdivisions=1, radius=1, matrix=m)['verts'] for f in v.link_faces}
    uv = bm.loops.layers.uv.verify()
    for f in fs:   # 구슬은 모두 같은 그림 한 칸을 함께 쓴다
        f.material_index = slot
        for l in f.loops: d = l.vert.co - Vector(c); l[uv].uv = (-10 - slot * 10 + d.x * 0.006 / r, d.z * 0.006 / r)
waist = at('spine03').z; elbow, wrist = {s: at(f'lowerarm01.{s}') for s in 'LR'}, {s: at(f'wrist.{s}') for s in 'LR'}; shoulder = at('upperarm01.L').z; knee, ankle = at('lowerleg01.L').z, at('foot.L').z; tall = max(v.co.z for v in body.data.vertices); neck = at('neck01'); hip = at('upperleg01.L').z
print('키', round(tall, 3), '허리', round(waist, 3), '골반', round(hip, 3), '무릎', round(knee, 3), '발목', round(ankle, 3), '어깨', round(shoulder, 3), '목', neck, '머리', at('head'), '손목', wrist['L'], '팔꿈치', elbow['L'])
bid = next(g.index for g in body.vertex_groups if g.name == 'body')
lip = (at('oris05', 'tail_local') if 'oris05' in rig.data.bones else at('head')); eye = {sx: sum((v.co for v in eyes.data.vertices if v.co.x * sx > 0), Vector()) / max(1, sum(v.co.x * sx > 0 for v in eyes.data.vertices)) for sx in (1, -1)}
mouth = at('oris01', 'tail_local'); brow_z = sum(v.co.z for v in brows.data.vertices) / len(brows.data.vertices); print('입', mouth, '눈', eye[1], '눈썹', brow_z)
if not KING:   # 입꼬리를 올려 능청스럽게 웃는다. 왼쪽을 조금 더
    bm = edit(body); li = next(i for i, m in enumerate(body.data.materials) if m and 'lips' in m.name); lv = {v for f in bm.faces if f.material_index == li for v in f.verts}; ends = [max(lv, key=lambda v: v.co.x * sx).co.copy() for sx in (1, -1)]
    for v in bm.verts:
        for c, up in zip(ends, (0.0068, 0.0042)): k = math.exp(-((v.co - c).length / 0.014) ** 2); v.co += Vector((math.copysign(0.002, c.x), 0.001, up)) * k
    done(body, bm)
skinmesh = copy(body, 'skinmesh'); bm = edit(skinmesh); dl = bm.verts.layers.deform.active; bmesh.ops.delete(bm, geom=[v for v in bm.verts if bid not in v[dl]], context='VERTS'); done(skinmesh, bm)
tree = lambda o, ok=lambda c: True: (lambda bm: (bmesh.ops.delete(bm, geom=[f for f in bm.faces if not ok(f.calc_center_median())], context='FACES'), BVHTree.FromBMesh(bm))[1])(edit(o))

# ---------- 겉옷의 몸통과 소매 ----------
SEAM = waist + (0.02 if KING else 0.035)     # 허리의 이음매. 띠가 덮는다
coat = take(cloth, 'coat', lambda p: size(p) > 1000); slots(coat, 'coat', 'lining'); bm = edit(coat)
EDGE = 0.012                                 # 소매 끝이 손목보다 이만큼 팔꿈치 쪽에서 끝난다
for s, sx in (('L', 1), ('R', -1)):
    d = (wrist[s] - elbow[s]).normalized(); cut(bm, wrist[s] - d * EDGE, d, True, lambda c: c.x * sx > 0.22 and (c - elbow[s]).dot(d) > 0.03)
def arm(c):
    """팔 축에서 가장 가까운 점과, 어깨(0)에서 팔꿈치(1), 손목(2)까지의 자리"""
    s = 'L' if c.x > 0 else 'R'; best = None
    for i, (a, b) in enumerate(((at(f'upperarm01.{s}'), elbow[s]), (elbow[s], wrist[s]))):
        t = max(0 if i == 0 else 0.0, min(1.1, (c - a).dot(b - a) / (b - a).length_squared)); p = a + (b - a) * t
        if best is None or (c - p).length < best[2]: best = (p, i + t, (c - p).length)
    return best
for v in bm.verts:
    c = v.co; p, t, far = arm(c); on = smooth(0.17, 0.24, abs(c.x))
    # 곧고 좁은 소매: 팔꿈치 아래쪽만 살짝 둥글게 처지고 손목에서 다시 모인다
    want = (0.053 if KING else 0.047) + 0.022 * (1 - smooth(0.0, 0.55, t)) + 0.009 * math.sin(min(t, 2) / 2 * PI) - 0.010 * smooth(1.3, 2.0, t); out = (c - p); k = max(out.length, 1e-4); c += out / k * (want - k) * 0.85 * on * smooth(0.0, 0.35, t)
    c.z -= (0.016 if KING else 0.02) * smooth(0.09, 0.17, abs(c.x)) * smooth(shoulder - 0.01, shoulder + 0.05, c.z)
    low = max(0, -out.normalized().z) if out.length else 0; c.z -= 0.012 * low * on * math.sin(min(t, 2) / 2 * PI)
    c += v.normal * (0.003 * (1 - on) + noise.noise(c * 9) * 0.0035 * (1 - smooth(1.7, 1.95, t) * on))
    fold = math.sin(t * 24 + noise.noise(c * 8) * 4) * smooth(0.75, 0.9, t) * (1 - smooth(1.1, 1.3, t)) * 0.0035 * on; c += v.normal * fold
bm.normal_update()
torso = lambda c: abs(c.x) < 0.27 - 0.1 * smooth(shoulder - 0.02, shoulder + 0.05, c.z)
# 허리에서 자르고 몸통을 조금 헐렁하게
cut(bm, (0, 0, SEAM), (0, 0, -1), True, lambda c: abs(c.x) < 0.27)
for v in bm.verts:
    k = (1 - smooth(0.16, 0.22, abs(v.co.x))) * (1 - smooth(shoulder - 0.06, shoulder + 0.02, v.co.z)); v.co += Vector((v.normal.x, v.normal.y, 0)) * 0.008 * k
# 소맷부리
CUFF = 0.055 if KING else 0.03
for s, sx in (('L', 1), ('R', -1)):
    d = (wrist[s] - elbow[s]).normalized(); p = wrist[s] - d * (EDGE + CUFF); near = lambda c: c.x * sx > 0.22 and (c - elbow[s]).dot(d) > 0.02; cut(bm, p, d, False, near)
    for f in bm.faces:
        c = f.calc_center_median()
        if near(c) and (c - p).dot(d) > 0: f.material_index = 1
done(coat, bm)
# ---------- 깃 ----------
if KING:
    bm = edit(coat); dl = bm.verts.layers.deform.active; hole = [e for e in bm.edges if e.is_boundary and e.verts[0].co.z > neck.z - 0.08 and abs(e.verts[0].co.x) < 0.12]; ax = Vector((0, neck.y - 0.006, 0))
    for want, rise in ((0.071, 0.010), (0.061, 0.014)):
        pairs = {v: v for e in hole for v in e.verts}; r_ = bmesh.ops.extrude_edge_only(bm, edges=hole); new = [g for g in r_['geom'] if isinstance(g, bmesh.types.BMVert)]; hole = [g for g in r_['geom'] if isinstance(g, bmesh.types.BMEdge) and g.is_boundary and all(v in new for v in g.verts)]
        for v in new:
            near_v = min(pairs, key=lambda q: (q.co - v.co).length_squared); d = Vector((v.co.x, v.co.y - ax.y, 0)); z_ = neck.z - 0.012 + 0.020 * d.normalized().y; v.co = Vector((ax.x + d.x / d.length * want, ax.y + d.y / d.length * want, v.co.z + (z_ + rise - v.co.z) * 0.75))
            for g_, w_ in near_v[dl].items(): v[dl][g_] = w_
    done(coat, bm)
chest_tree = tree(coat); front = lambda x, z, off: (lambda h: h[0] + Vector((0, -off, 0)) if h[0] else Vector((x, neck.y, z)))(chest_tree.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0))))
def near_on(p, off):
    q, n, *_ = chest_tree.find_nearest(p); return q + n * off
collar_top = max(v.co.z for v in coat.data.vertices if abs(v.co.x) < 0.08)
lay = borrow(coat)
def ribbon(name, mats, line, width, off, thick=0.004, slot=0, n=40):
    """옷 위에 눕힌 띠. line은 가운데 선, width는 너비 또는 함수"""
    pts = [Vector(p) for p in line]; fine = []
    for i in range(n + 1):   # 매끄러운 곡선으로 다시 나눈다(Catmull-Rom)
        t = i / n * (len(pts) - 1); j = min(int(t), len(pts) - 2); u = t - j; p0, p1, p2, p3 = pts[max(j - 1, 0)], pts[j], pts[j + 1], pts[min(j + 2, len(pts) - 1)]
        fine.append(0.5 * (2 * p1 + (p2 - p0) * u + (2 * p0 - 5 * p1 + 4 * p2 - p3) * u * u + (3 * p1 - p0 - 3 * p2 + p3) * u ** 3))
    def make(bm):
        nors = [chest_tree.find_nearest(p)[1] for p in fine]; wrap = (fine[0] - fine[-1]).length < 1e-4; near_ = lambda i: (i % n) if wrap else min(n, max(0, i)); rows = []
        for _ in range(4): nors = [(nors[near_(i - 1)] + nors[i] * 2 + nors[near_(i + 1)]).normalized() for i in range(n + 1)]
        lift_ = off if callable(off) else lambda t: off
        def out(p, nor, o_):   # 옷의 겉면에서 o_만큼 뜨게
            q, m, *_ = chest_tree.find_nearest(p); deep = o_ - (p - q).dot(nor); return p + nor * max(0, deep) if (p - q).length < 0.05 else p
        for i, p in enumerate(fine):
            d = (fine[near_(i + 1)] - fine[near_(i - 1)]).normalized(); side = d.cross(nors[i]).normalized(); w = width(i / n) if callable(width) else width; rows.append([out(p + side * w * k, nors[i], lift_(i / n)) for k in (-0.5, 0.0, 0.5)])
        for _ in range(3): rows = [[(rows[near_(i - 1)][k] + rows[i][k] * 2 + rows[near_(i + 1)][k]) / 4 if wrap or 0 < i < n else rows[i][k] for k in range(3)] for i in range(n + 1)]
        full_ = []
        for i, (a, c_, b) in enumerate(rows):
            a, c_, b = (out(q, nors[i], lift_(i / n) * 0.7) for q in (a, c_, b)); lift = nors[i] * thick; full_.append([a - lift, a + lift, c_ + lift * 1.3, b + lift, b - lift])
        sheet(bm, full_, slot)
    return solid(name, mats, make)
extra = []
if KING:
    # 단령의 둥근 깃: 목을 감싸는 둥근 띠
    ring = []; cz = neck.z + 0.012
    for i in range(33):
        a = 2 * PI * i / 32; ring.append(Vector((math.sin(a) * 0.082, neck.y - 0.012 - math.cos(a) * 0.088, cz + 0.022 * -math.cos(a) - 0.005)))
    def neckband(bm):
        rows = []
        for i, p in enumerate(ring[:-1]):
            a = 2 * PI * i / 32; o_ = Vector((math.sin(a), -math.cos(a), 0)); rows.append([p + o_ * r + Vector((0, 0, z)) for r, z in ((0.022, -0.028), (0.0225, -0.018), (0.008, 0.006), (-0.002, 0.018), (-0.008, 0.019), (-0.010, 0.004))])
        rows.append(rows[0]); sheet(bm, rows, 0, flip=True); bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    edge_ = [v.co.copy() for v in coat.data.vertices if v.co.z > neck.z - 0.02 and abs(v.co.x) < 0.1]; loop_ = []
    for i in range(25):
        a = 2 * PI * i / 24; d = Vector((math.sin(a), -math.cos(a), 0)); h = chest_tree.ray_cast(Vector((0, neck.y - 0.008, 0)) + Vector((d.x * 0.082, d.y * 0.073, 0)) + Vector((0, 0, neck.z + 0.2)), Vector((0, 0, -1))); loop_.append(h[0] if h[0] else Vector((d.x * 0.088, neck.y + d.y * 0.088, neck.z)))
    for _ in range(4): loop_ = [Vector((loop_[i].x, loop_[i].y, (loop_[(i - 1) % 24].z + loop_[i % 24].z * 2 + loop_[(i + 1) % 24].z) / 4)) for i in range(25)]
    loop_[-1] = loop_[0].copy(); c = ribbon('collar', ['collar'], loop_, 0.036, 0.0075, 0.005, n=64); hang(c, lay); extra.append(c)
    def inner(bm):   # 안에 받친 흰 깃
        rows = []
        for i, p in enumerate(ring[:-1]): a = 2 * PI * i / 32; o_ = Vector((math.sin(a), -math.cos(a), 0)); rows.append([p + o_ * r + Vector((0, 0, z)) for r, z in ((-0.018, -0.024), (-0.0215, 0.011), (-0.0250, 0.012), (-0.0265, -0.01))])
        rows.append(rows[0]); sheet(bm, rows, 0, flip=True); bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
    c = solid('white-collar', ['white'], inner); hang(c, lay); extra.append(c)
else:
    # 직령: 왼자락(+x)이 위로 와서 오른쪽 겨드랑이 아래로 내려간다
    back = near_on(neck + Vector((0, 0.085, 0.0)), 0); S = {sx: near_on(Vector((sx * 0.080, neck.y - 0.002, neck.z + 0.012)), 0) for sx in (1, -1)}; quarter = {sx: near_on(Vector((sx * 0.058, neck.y + 0.058, neck.z + 0.008)), 0) for sx in (1, -1)}
    low_r = front(-0.115, SEAM + 0.005, 0.0); low_l = front(0.06, SEAM + 0.06, 0.0); meet = front(0.0, neck.z - 0.13, 0.0)
    lap = lambda sx: near_on(neck + Vector((-sx * 0.014, 0.085, 0.0)), 0)
    upper = [lap(1), quarter[1], S[1], front(0.052, neck.z - 0.055, 0), meet, front(-0.062, (meet.z + low_r.z) / 2, 0), low_r]
    under_ = [lap(-1), quarter[-1], S[-1], front(-0.052, neck.z - 0.055, 0), meet, front(0.03, meet.z - 0.07, 0)]
    upper[0] = under_[0] = back; extra.append(hang(ribbon('collar', ['collar'], under_[::-1] + upper[1:], 0.046, lambda t: 0.003 + 0.005 * smooth(0.40, 0.50, t), n=76), lay))
    shift = lambda line, d: [p + Vector((-d if p.x > 0.001 and i > 1 else d if p.x < -0.001 and i > 1 else 0, 0, 0.012 if i < 3 else 0.010)) for i, p in enumerate(line)]
    extra.append(hang(ribbon('white-collar', ['white'], shift(under_[:5], 0.016)[::-1] + shift(upper[:5], 0.016)[1:], 0.022, lambda t: 0.0085 + 0.005 * smooth(0.42, 0.52, t), 0.002, n=56), lay))
    # 깃 사이의 목은 파낸다
    bm = edit(coat); vneck = lambda c: c.y < neck.y + 0.02 and c.z > meet.z and abs(c.x) < 0.078 * smooth(meet.z - 0.01, neck.z + 0.02, c.z) ** 0.8; bmesh.ops.delete(bm, geom=[f for f in bm.faces if all(vneck(v.co) for v in f.verts)], context='FACES'); done(coat, bm)
# ---------- 바지 ----------
pants = take(cloth, 'pants', lambda p: 700 < size(p) < 1000); slots(pants, 'pants'); bm = edit(pants); cut(bm, (0, 0, ankle + (0.07 if KING else 0.055)), (0, 0, -1), True)
for v in bm.verts: v.co += v.normal * (0.004 + math.sin(v.co.z * 80 + noise.noise(v.co * 6) * 5) * (1 - smooth(ankle + 0.1, ankle + 0.3, v.co.z)) * 0.004 + noise.noise(v.co * 14) * 0.003)
if KING:   # 장화 속으로 들어가게 아랫단을 오므린다
    for v in bm.verts:
        s = 'L' if v.co.x > 0 else 'R'; a, b = at(f'foot.{s}'), at(f'lowerleg01.{s}'); c = a.lerp(b, (v.co.z - a.z) / (b.z - a.z)); d = Vector((v.co.x - c.x, v.co.y - c.y, 0)); k = 1 - smooth(ankle + 0.17, ankle + 0.30, v.co.z)
        if d.length > 0.052: v.co -= d * (1 - 0.052 / d.length) * k
rim(bm, 0.01); done(pants, bm)
# ---------- 자락: 앞과 뒤를 따로 늘어뜨려 옆이 트인다 ----------
HEM = knee - (0.03 if KING else 0.05); N, M = 72, 14
coat_t, pants_t = tree(coat, lambda c: abs(c.x) < 0.24), tree(pants); cy = sum(v.co.y for v in coat.data.vertices if abs(v.co.z - SEAM) < 0.03 and abs(v.co.x) < 0.25) / max(1, sum(abs(v.co.z - SEAM) < 0.03 and abs(v.co.x) < 0.25 for v in coat.data.vertices))
def reach(t, z, a):
    d = Vector((math.sin(a), -math.cos(a), 0)); h = t.ray_cast(Vector((0, cy, z)) + d * 0.6, -d, 0.6); return 0.6 - h[3] if h[0] else 0
zs = [SEAM + 0.006 + (HEM - SEAM - 0.006) * (i / M) for i in range(M + 1)]; R = []
for i, z in enumerate(zs):
    r = [max(reach(coat_t, max(z, SEAM + 0.004), 2 * PI * j / N) + 0.001 if i < 2 else 0, reach(pants_t, z, 2 * PI * j / N) + 0.012) for j in range(N)]
    if R: r = [max(a, b + (0.0035 if KING else 0.0025)) for a, b in zip(r, R[-1])]
    for _ in range(3 if i else 0): r = [max(b, (r[j - 1] + 2 * b + r[(j + 1) % N]) / 4) for j, b in enumerate(r)]
    R.append(r)
def drape(a, i, off=0.0):
    a %= 2 * PI; f = a / (2 * PI) * N; j = int(f); u = f - j; r = R[i][j % N] * (1 - u) + R[i][(j + 1) % N] * u; k = i / M
    r += off + k ** 1.3 * (0.011 * math.sin(a * 9 + 0.7) + 0.006 * math.sin(a * 17)); return Vector((math.sin(a) * r, cy - math.cos(a) * r, zs[i]))
def panel(name, a0, a1, off, n, sway=0.0):
    a0, a1 = math.radians(a0), math.radians(a1)
    def make(bm): sheet(bm, [[drape(a0 + (a1 - a0) * j / n + sway * (i / M), i, off) for j in range(n + 1)] for i in range(M + 1)]); rim(bm, 0.006, lambda c: c.z < SEAM - 0.002, 1)
    return solid(name, ['coat', 'lining'], make)
edge_w = [(v.co.copy(), {coat.vertex_groups[g.group].name: g.weight for g in v.groups if coat.vertex_groups[g.group].name in rig.data.bones}) for v in coat.data.vertices if abs(v.co.z - SEAM) < 0.045 and abs(v.co.x) < 0.25]
def waistband(c):
    """허리 둘레의 무게: 윗옷의 아랫단과 똑같이 움직여야 엎드릴 때 사이가 벌어지지 않는다"""
    out, near = {}, [(1 / (0.02 + (Vector((c.x, c.y, SEAM)) - p).length) ** 3, w) for p, w in edge_w]; total_ = sum(k for k, _ in near)
    for k, w in near:
        for b, v in w.items(): out[b] = out.get(b, 0) + k / total_ * v
    return out
def sway(c):
    """자락의 무게: 허리에서는 윗옷을, 골반 아래에서는 가까운 허벅지를 따라간다. 덜 따라가면 다리를 벌릴 때 허벅지가 천을 뚫는다"""
    leg = smooth(hip + 0.05, hip - 0.11, c.z); left = smooth(-0.07, 0.07, c.x); top_ = (1 - smooth(SEAM - 0.02, SEAM - 0.13, c.z)); out = {b: v * (1 - leg) * top_ for b, v in waistband(c).items()}
    for b, v in (('spine05', (1 - leg) * (1 - top_)), ('upperleg01.L', leg * left), ('upperleg01.R', leg * (1 - left))): out[b] = out.get(b, 0) + v
    return out
# 옆트임에서는 앞뒤가, 선비의 앞에서는 두 장이 겹친다. 세로줄의 각도(모두 4.8도 간격)가 같아야 다리를 벌려도 안쪽 장이 비어져 나오지 않는다
skirts = [panel('skirt-back', 81.6, 278.4, -0.002, 41), panel('skirt-front', -96, 96, 0.006, 40)] if KING else [panel('skirt-back', 82.8, 274.8, -0.004, 40), panel('skirt-in', -99.6, 15.6, 0.003, 24), panel('skirt-front', -42, 97.2, 0.010, 29)]
for o in skirts: hang(o, sway)
bm = edit(pants)   # 자락에 늘 덮이는 허벅지는 가늘게 오므려 천을 뚫지 않게 한다
for v in bm.verts:
    s = 'L' if v.co.x > 0 else 'R'; a, b = at(f'upperleg01.{s}'), at(f'lowerleg01.{s}'); u = min(1.0, max(0.0, (v.co - a).dot(b - a) / (b - a).length_squared)); d = v.co - (a + (b - a) * u); d.z = 0; v.co -= d * (0.62 if KING else 0.46) * smooth(HEM + 0.03, HEM + 0.15, v.co.z)
done(pants, bm)
bm = edit(coat); rim(bm, 0.012, lambda c: abs(c.x) > 0.24 or c.z > SEAM + 0.05, 1); done(coat, bm)
# ---------- 띠 ----------
waistline = lambda a, off, z: (lambda r: Vector((math.sin(a) * r, cy - math.cos(a) * r, z)))(max(reach(coat_t, SEAM + 0.004, a), reach(coat_t, SEAM + 0.03, a), (lambda f: R[0][int(f) % N])(a / (2 * PI) * N)) + off)
hips = waistband
if KING:
    def belt(bm):
        n = 48; rows = []
        for j in range(n): a = 2 * PI * j / n; rows.append([waistline(a, o_, SEAM + z) for o_, z in ((0.002, 0.021), (0.011, 0.021), (0.012, 0.0), (0.011, -0.021), (0.002, -0.021))])
        rows.append(rows[0]); sheet(bm, rows, 0); bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
        spot = SPOT[0]
        for j in range(14):   # 옥판과 금테
            if j > 1: SPOT[0] = spot_
            if j == 1: spot_ = SPOT[0]
            a = 2 * PI * (j + 0.5 * 0) / 14; w = 0.030 if j == 0 else 0.017; c = waistline(a, 0.012, SEAM); o_ = Vector((math.sin(a), -math.cos(a), 0)); t = Vector((math.cos(a), math.sin(a), 0))
            for slot, ww, hh, up in ((1, w + 0.004, 0.0195, 0.003), (2, w - 0.001, 0.0145, 0.0065)):
                q = [[c + t * x * ww + Vector((0, 0, y * hh)) + o_ * u for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for u in (0, up)]; vs = sheet(bm, q, slot, True); lid(bm, vs[1], slot)
    sash = [hang(solid('belt', ['belt', 'gold', 'jade'], belt), hips)]
else:
    fa = math.radians(50); over = lambda a: 0.0175 * math.exp(-(((a - fa + PI) % (2 * PI) - PI) / 0.13) ** 2)   # 부채가 꽂힌 자리에서 띠가 불룩해진다
    kx = math.radians(-46)   # 매듭은 오른쪽 앞, 겉자락의 끝 위
    def cord(bm):
        n = 48
        for dz, off in ((0.0048, 0.0085), (-0.0052, 0.009)): tube(bm, [waistline(2 * PI * j / n, off + over(2 * PI * j / n), SEAM + dz + 0.002 * math.sin(j * 0.9)) for j in range(n + 1)], 0.0052, 6, 0, False)
        k = waistline(kx, 0.012, SEAM); o_ = Vector((math.sin(kx), -math.cos(kx), 0)); t = Vector((math.cos(kx), math.sin(kx), 0)); bead(bm, k, 0.013, 0, 0.9)
        for sg in (1, -1): tube(bm, [k, k + t * sg * 0.022 + o_ * 0.008 + Vector((0, 0, 0.016)), k + t * sg * 0.042 + o_ * 0.006 + Vector((0, 0, 0.002)), k + t * sg * 0.026 + o_ * 0.008 + Vector((0, 0, -0.014)), k], 0.0045, 5, 0, False)
        for sg, long in ((1, 0.235), (-1, 0.275)):
            line = []
            for i in range(9):
                u = i / 8; z = SEAM - 0.008 - long * u; m = min(M - 1e-3, (SEAM + 0.006 - z) / (SEAM + 0.006 - HEM) * M); b = drape(kx + sg * 0.05 * (0.4 + u), int(m), 0.022).lerp(drape(kx + sg * 0.05 * (0.4 + u), int(m) + 1, 0.022), m - int(m)); line.append(Vector((b.x, b.y, z)))
            tube(bm, line, 0.0045, 6, 0, False); e = line[-1]; bead(bm, e, 0.0095, 0, 0.8); tube(bm, [e, e - Vector((0, 0, 0.02)), e - Vector((0, 0, 0.085))], lambda u: 0.0075 + 0.005 * u, 8, 1)
    sash = [hang(solid('sash', ['sash', 'tassel'], cord), lambda c: hips(c) if c.z > SEAM - 0.02 else sway(c))]
    # 접부채: 왼쪽 허리에 꽂는다
    def fan(bm):
        c = waistline(fa, 0.0105, SEAM + 0.030); m = Matrix.Translation(c) @ Matrix.Rotation(fa, 4, 'Z') @ Matrix.Rotation(0.26, 4, 'Y') @ Matrix.Rotation(0.03, 4, 'X')
        for w, d, h, z, s_ in ((0.026, 0.014, 0.19, 0.0, 0), (0.029, 0.017, 0.010, 0.070, 1), (0.019, 0.016, 0.022, -0.100, 1)):
            vs = sheet(bm, [[m @ Vector((x * w / 2, y * d / 2, z + k * h / 2)) for x, y in ((-1, -1), (1, -1), (1, 1), (-1, 1))] for k in (-1, 1)], s_, True); lid(bm, vs[0][::-1], s_); lid(bm, vs[1], s_)
    sash.append(hang(solid('fan', ['bamboo', 'sash'], fan), hips))
# ---------- 신: 선비는 코가 들린 태사혜, 임금은 목이 긴 목화 ----------
old = take(shoes, 'old-shoes', lambda p: True); bm = edit(old); socks = {v.index for p in islands(bm) if 100 < size(p) < 200 for f in p for v in f.verts}; bm.free(); low = min(v.co.z for v in old.data.vertices); step = borrow(old); shaft_top = ankle + 0.17
def shoe(bm):
    U = [(1 - math.cos(PI * i / 13)) / 2 for i in range(14)]; TAB = ((0, 0.62), (0.15, 0.70), (0.35, 0.70), (0.66, 0.93), (0.85, 0.80), (1, 0.55)); loop_ = [(u, 1) for u in U] + [(u, -1) for u in U[-2:0:-1]]
    def table(u): return next(a[1] + (b[1] - a[1]) * smooth(a[0], b[0], u) for a, b in zip(TAB, TAB[1:]) if u <= b[0])
    for s, sx in (('L', 1), ('R', -1)):
        vs = [v.co for v in old.data.vertices if v.co.x * sx > 0 and v.index not in socks]; heel, toe = max(vs, key=lambda c: c.y), min(vs, key=lambda c: c.y); d = Vector((toe.x - heel.x, toe.y - heel.y, 0)); L = d.length; d.normalize(); w = Vector((-d.y, d.x, 0)) * -1   # w는 바깥쪽이 아니라 -x쪽
        heel = Vector((sum(v.x for v in vs if v.y > heel.y - 0.05) / sum(v.y > heel.y - 0.05 for v in vs), heel.y, 0)); W = max(abs((v - heel).dot(w)) for v in vs) * 0.98
        def sole(u, side, grow=1.0): return heel + d * (L * (0.5 + (u - 0.5) * (1 + (grow - 1) * 0.4))) + w * side * W * table(u) * min(1, u / 0.10) ** 0.5 * min(1, (1 - u) / (0.20 if KING else 0.30)) ** 0.55 * grow
        lift = lambda u: (0.008 if KING else 0.020) * smooth(0.72, 1.0, u) ** 1.5
        if KING: u0, u1, half, zo = 0.03, 0.60, 0.80, lambda u: 0.108 + 0.010 * u
        else: u0, u1, half, zo = 0.03, 0.56, 0.66, lambda u: 0.066 - 0.030 * math.sin(u * PI) + 0.004 * u
        def hole(u, side): return heel + d * L * (u0 + (u1 - u0) * u) + w * side * W * half * (4 * u * (1 - u)) ** 0.5
        rows = [[sole(u, q, 0.93) + Vector((0, 0, low + lift(u))) for u, q in loop_], [sole(u, q, 1.03) + Vector((0, 0, low + 0.004 + lift(u))) for u, q in loop_], [sole(u, q, 1.03) + Vector((0, 0, low + 0.016 + lift(u))) for u, q in loop_]]
        vs_ = sheet(bm, rows, 1, True); lid(bm, vs_[0][::-1], 1); up = []
        for k in (0.0, 0.16, 0.34, 0.54, 0.76, 1.0):
            f, g = k ** 1.9, 1 - (1 - k) ** 1.55; up.append([sole(u, q, 0.99).lerp(hole(u, q), f) + Vector((0, 0, low + 0.016 + lift(u) * (1 - f) + (zo(u) - 0.016) * g)) for u, q in loop_])
        if KING:   # 바지를 감싸며 올라가는 목
            mid = heel + d * L * (u0 + u1) / 2; a, b = at(f'foot.{s}'), at(f'lowerleg01.{s}'); pt = tree(pants, lambda c: c.x * sx > 0); z0 = low + 0.116
            for k in (0.3, 0.65, 1.0):
                z = z0 + (shaft_top - z0) * k; c = a.lerp(b, (z - a.z) / (b.z - a.z)); row = []
                for (u, q), p in zip(loop_, up[5]):
                    o_ = Vector((p.x - mid.x, p.y - mid.y, 0)).normalized(); h = pt.ray_cast(Vector((c.x, c.y, max(z, ankle + 0.075))) + o_ * 0.2, -o_, 0.2); r = max(0.058 + 0.004 * k, (0.2 - h[3] + 0.006) if h[0] else 0); row.append(Vector((c.x, c.y, z)).lerp(Vector((mid.x, mid.y, z)), (1 - k) * 0.5) + o_ * r)
                up.append(row)
        up.append([p + (Vector((c.x, c.y, p.z)) - p).normalized() * 0.005 - Vector((0, 0, 0.012)) for c in [sum(up[-1], Vector()) / len(loop_)] for p in up[-1]]); sheet(bm, up, 0, True)
        if not KING:   # 버선: 신 속에서 올라와 발목을 감싼다
            a, b = at(f'foot.{s}'), at(f'lowerleg01.{s}'); inner_ = [[hole(u, q).lerp(heel + d * L * (u0 + u1) / 2, 0.07) + Vector((0, 0, low + zo(u) - 0.010)) for u, q in loop_]]; mid = heel + d * L * (u0 + u1) / 2
            for z, r, k in ((low + 0.078, 0.047, 0.55), (low + 0.100, 0.041, 0.15), (ankle + 0.03, 0.040, 0), (ankle + 0.085, 0.043, 0)):
                c = a.lerp(b, (z - a.z) / (b.z - a.z)); row = []
                for (u, q), p in zip(loop_, inner_[0]): o_ = Vector((p.x - mid.x, p.y - mid.y, 0)); row.append((Vector((c.x, c.y, z)) + o_.normalized() * r).lerp(Vector((p.x, p.y, z)), k * 0.75))
                inner_.append(row)
            sheet(bm, inner_, 2, True)
        if KING: tube(bm, [up[-2][j % len(loop_)] - Vector((0, 0, 0.003)) for j in range(len(loop_) + 1)], 0.0032, 4, 0, False)
boots = hang(solid('boots', ['boot', 'sole', 'shaft'], shoe), step); foot = {s: at(f'foot.{s}') for s in 'LR'}
if KING: bpy.data.objects.remove(old)
else: bpy.data.objects.remove(old)
# ---------- 머리카락: 두피를 덮는 한 겹과 상투 ----------
head_top = tall; skull = Vector((0, sum(v.co.y for v in skinmesh.data.vertices if v.co.z > eye[1].z) / max(1, sum(v.co.z > eye[1].z for v in skinmesh.data.vertices)), eye[1].z + 0.045)); print('머리 가운데', skull)
EARS = next((i for i, m in enumerate(skinmesh.data.materials) if m and 'ears' in m.name), -1); hair = copy(skinmesh, 'hair'); bm = edit(hair); ear = max((v.co for v in bm.verts if abs(v.co.z - eye[1].z) < 0.02), key=lambda c: c.x).copy(); ear_y = ear.y; print('귀', ear)
def hairline(c):
    """이 높이보다 위가 머리카락이다: 이마, 구레나룻, 귀 뒤, 목덜미"""
    f = smooth(ear_y - 0.02, ear_y - 0.075, c.y); b = smooth(ear_y + 0.005, ear_y + 0.05, c.y); side = smooth(0.045, 0.066, abs(c.x))
    z = (brow_z + 0.052 - 0.030 * side) * f + (eye[1].z - 0.012) * (1 - f) * (1 - b) + (mouth.z - 0.018) * b; return z
near_line = lambda e: any(abs(v.co.z - hairline(v.co)) < 0.022 for v in e.verts)
for _ in range(2): bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if near_line(e) and e.calc_length() > 0.005 and e.verts[0].co.z > mouth.z - 0.05], cuts=1, use_grid_fill=True)
bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4])
bmesh.ops.delete(bm, geom=[f for f in bm.faces if sum(v.co.z > hairline(v.co) for v in f.verts) < len(f.verts) / 2 or f.calc_center_median().z < mouth.z - 0.04 or f.material_index == EARS], context='FACES')
edge_v = [v for v in bm.verts if v.is_boundary]
for v in edge_v: v.co.z += max(-0.010, min(0.010, hairline(v.co) - v.co.z)) * 0.8
for _ in range(9): bmesh.ops.smooth_vert(bm, verts=edge_v, factor=0.5, use_axis_x=True, use_axis_y=True, use_axis_z=True)
bm.normal_update()
for v in bm.verts: v.co += v.normal * (0.0022 + 0.006 * smooth(0, 0.03, v.co.z - hairline(v.co)))
[setattr(f, 'material_index', 0) for f in bm.faces]; done(hair, bm); slots(hair, 'hair'); headgear = []
only_head = lambda c: {'head': 1.0}
def oval(z, a, rx, ry, dy=0.0): return Vector((math.sin(a) * rx, skull.y + dy - math.cos(a) * ry, z))
hull = tree(hair); skin_t = tree(skinmesh)
def around(z, a, off):
    d = Vector((math.sin(a), -math.cos(a), 0)); o_ = Vector((0, skull.y, z)); r = 0
    for t in (hull, skin_t):
        h = t.ray_cast(o_ + d * 0.3, -d, 0.3)
        if h[0] and abs(h[0].x) < 0.073 + 0.02 * (abs(math.sin(a)) < 0.9): r = max(r, 0.3 - h[3])
    return o_ + d * ((r or 0.08) + off)
BAND = brow_z + 0.030
def manggeon(bm):   # 망건: 이마를 두르는 그물 띠
    n = 48; rows = [[around(BAND + z + 0.006 * math.cos(2 * PI * j / n), 2 * PI * j / n, o_) for z, o_ in ((-0.001, 0.0005), (0.0, 0.0022), (0.018, 0.0025), (0.031, 0.0022))] for j in range(n)]; rows.append(rows[0]); sheet(bm, rows, 0, flip=True); bmesh.ops.remove_doubles(bm, verts=list(bm.verts), dist=1e-5)
if KING:
    # 익선관: 낮은 앞단, 높은 뒷단, 뒤에서 위로 솟은 두 뿔
    base = brow_z + 0.040
    def cap(bm):
        n = 40
        def ring_(k, h, rx, ry, dy, slot_z): return [Vector((math.sin(a) * rx, skull.y + dy - math.cos(a) * ry, h + 0.006 * math.cos(a) * (1 - k))) for a in (2 * PI * j / n for j in range(n))]
        foot_ = [[around(base + z + 0.007 * math.cos(2 * PI * j / n), 2 * PI * j / n, o_) for j in range(n)] for z, o_ in ((-0.002, 0.001), (0.0, 0.0055), (0.016, 0.0065))]; rx = max(p.x for p in foot_[2]); ry = (max(p.y for p in foot_[2]) - min(p.y for p in foot_[2])) / 2; dy = (max(p.y for p in foot_[2]) + min(p.y for p in foot_[2])) / 2 - skull.y
        top = head_top + 0.012; dome = [ring_(k, base + 0.016 + (top - base - 0.016) * math.sin(k * PI / 2), rx * math.cos(k * PI / 2) ** 0.62, ry * math.cos(k * PI / 2) ** 0.62, dy, 0) for k in (0.25, 0.45, 0.62, 0.78, 0.9, 0.985)]
        sheet(bm, [r[:] for r in foot_], 0, True, True); vs = sheet(bm, [foot_[2]] + dome, 0, True, True); lid(bm, vs[-1][::-1])
        # 금빛 둘레선
        tube(bm, [around(base + 0.018 + 0.007 * math.cos(2 * PI * j / n), 2 * PI * j / n, 0.0068) for j in range(n + 1)], 0.0017, 4, 1, False)
        # 뒷단: 앞은 정수리에서 둥글게 솟고 뒤로 내려간다
        back_, peak = [], top + 0.052
        for k in (0.0, 0.3, 0.55, 0.75, 0.9, 0.985): q = math.cos(k * PI / 2) ** 0.55; back_.append([Vector((math.sin(a) * rx * 0.93 * q, skull.y + dy + ry * 0.24 - math.cos(a) * ry * 0.745 * q, base + 0.012 + (peak - base - 0.012) * math.sin(k * PI / 2))) for a in (2 * PI * j / 32 for j in range(32))])
        vs = sheet(bm, back_, 0, True, True); lid(bm, vs[-1][::-1])
        for sx in (1, -1):   # 뿔: 매미 날개 모양
            root = Vector((sx * 0.027, skull.y + dy + ry * 0.99, base + 0.020)); rows = []
            for i in range(9):
                u = i / 8; w = 0.024 * max(0.03, math.sin(PI * min(1, 0.10 + 0.90 * u ** 0.8))) ** 0.6; c = root + Vector((sx * 0.006 * u, 0.004 + 0.010 * math.sin(u * PI * 0.8) - 0.022 * u * u, 0.146 * u)); rows.append([c + Vector((x * w, y, 0)) for x, y in ((-1, 0), (-0.55, 0.004), (0.55, 0.004), (1, 0), (0.55, -0.004), (-0.55, -0.004))])
            vs = sheet(bm, rows, 0, True); lid(bm, vs[-1]); tube(bm, [root + Vector((0, -0.006, -0.012)), root + Vector((0, 0.006, 0.006)), root + Vector((0, 0.008, 0.02))], 0.0035, 5, 0)
    headgear += [hang(solid('manggeon', ['manggeon'], manggeon), only_head), hang(solid('cap', ['cap', 'gold'], cap), only_head)]
else:
    # 갓: 챙을 줄인 양태와 위가 좁은 대우
    SIT = brow_z + 0.064; RB = 0.168; at_sit = [v.co.y for v in hair.data.vertices if abs(v.co.z - SIT) < 0.012]; GY = (max(at_sit) + min(min(at_sit), around(SIT, 0, 0).y)) / 2; GR = (max(at_sit) - min(at_sit)) / 2; print('갓 가운데', round(GY, 4), '예전', round(skull.y, 4), '머리 반지름', round(GR, 4))
    def gat(bm):
        n = 44; tilt = Matrix.Translation((0, GY, SIT)) @ Matrix.Rotation(-0.05, 4, 'X'); ring_ = lambda r, z: [tilt @ Vector((math.sin(a) * r, -math.cos(a) * r * 1.02, z)) for a in (2 * PI * j / n for j in range(n))]
        brim = lambda r: -0.016 * max(0, (r - 0.085) / (RB - 0.085)) ** 1.7
        rr = (0.080, 0.105, 0.13, 0.15, RB - 0.002); sheet(bm, [ring_(r, brim(r)) for r in rr] + [ring_(r, brim(r) - 0.0028) for r in rr[::-1]], 0, True)
        tube(bm, [tilt @ Vector((math.sin(a) * RB, -math.cos(a) * RB * 1.02, brim(RB) - 0.0012)) for a in (2 * PI * j / n for j in range(n + 1))], 0.0030, 5, 1, False)
        vs = sheet(bm, [ring_(r, z) for r, z in ((0.0900, -0.002), (0.0865, 0.012), (0.0795, 0.055), (0.0740, 0.100), (0.0715, 0.112), (0.065, 0.1155), (0.03, 0.1165))], 1, True, True); lid(bm, vs[-1][::-1], 1)
        for r, z in ((0.0902, 0.004), (0.0888, 0.0095)): tube(bm, [tilt @ Vector((math.sin(a) * r, -math.cos(a) * r * 1.02, z)) for a in (2 * PI * j / n for j in range(n + 1))], 0.0022, 4, 2, False)   # 은각 대신 자주색 띠
    def strings(bm):   # 호박 갓끈: 귀 앞에서 턱 밑을 지나 가슴으로 늘어진다
        jaw = Vector((0, mouth.y + 0.030, mouth.z - 0.070)); line = []
        for sx in (1,): line += [Vector((0.079, ear_y - 0.022, SIT - 0.012)), Vector((0.081, ear_y - 0.026, eye[1].z - 0.02)), Vector((0.074, ear_y - 0.032, mouth.z - 0.008)), Vector((0.050, mouth.y + 0.062, mouth.z - 0.060)), jaw + Vector((0.016, -0.018, -0.022)), jaw + Vector((0, -0.024, -0.030))]
        pts = []
        for a, b in zip(line, line[1:]): m = max(1, round((b - a).length / 0.0155)); pts += [a.lerp(b, i / m) for i in range(m)]
        for sx in (1, -1):
            for i, p in enumerate(pts): bead(bm, Vector((p.x * sx, p.y, p.z)), 0.0062 if i % 4 else 0.0078, 0 if i % 4 else 1)
        e = line[-1]
        for i in range(6): z = e.z - 0.0155 * i; h = chest_tree.ray_cast(Vector((0.004, -1, z)), Vector((0, 1, 0))); y = min(e.y, (h[0].y - 0.026) if h[0] else 9); bead(bm, Vector((0.004 * math.sin(i), y, z)), 0.0062 + 0.002 * (i == 5), 0 if i % 4 else 1)
    def drop(c): k = smooth(mouth.z - 0.085, mouth.z - 0.14, c.z); return {'head': 1 - k, 'neck01': k * 0.5, 'spine01': k * 0.5}
    headgear += [hang(solid('manggeon', ['manggeon'], manggeon), only_head), hang(solid('gat', ['gat', 'gat-crown', 'sash'], gat), only_head), hang(solid('strings', ['amber', 'black'], strings), drop)]
def tuck(o, z0, r, cy_=None):
    cy_ = skull.y if cy_ is None else cy_
    bm = edit(o)
    for v in bm.verts:
        k = smooth(z0 - 0.004, z0 + 0.004, v.co.z); d = Vector((v.co.x, v.co.y - cy_, 0))
        if d.length > r: v.co -= d * (1 - r / d.length) * k
        v.co.z -= 0.02 * smooth(z0 + 0.02, z0 + 0.1, v.co.z)
    done(o, bm)
TUCK = (brow_z + 0.060, 0.070) if KING else (SIT - 0.004, 0.078, GY); tuck(hair, *TUCK)
# ---------- 수염: 살 위에 한 겹을 덧대고, 모양은 그림의 투명한 곳으로 오려 낸다 ----------
beard = copy(skinmesh, 'beard'); slots(beard, 'beard'); bm = edit(beard); lips = next((i for i, m in enumerate(body.data.materials) if m and 'lips' in m.name), -1); lipf = {tuple(round(x, 5) for x in p.center) for p in skinmesh.data.polygons if p.material_index == lips}
def whisker(c):
    if c.y > ear_y - 0.02 or c.z > mouth.z + 0.034 or c.z < mouth.z - 0.085: return False
    return True if KING else abs(c.x) < 0.042
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not whisker(f.calc_center_median()) or tuple(round(x, 5) for x in f.calc_center_median()) in lipf or f.calc_center_median().y > mouth.y + 0.10], context='FACES')
bmesh.ops.subdivide_edges(bm, edges=[e for e in bm.edges if e.calc_length() > 0.009], cuts=1, use_grid_fill=True); bm.normal_update()
chin = min((v.co for v in skinmesh.data.vertices if abs(v.co.x) < 0.01 and v.co.z < mouth.z - 0.03 and v.co.z > mouth.z - 0.06), key=lambda c: c.y).copy(); print('턱', chin)
for v in bm.verts:
    c = v.co; k = math.exp(-(c.x / 0.016) ** 2) * smooth(mouth.z - 0.044, mouth.z - 0.066, c.z); v.co += v.normal * (0.0022 + 0.0022 * smooth(mouth.z - 0.016, mouth.z - 0.026, c.z))
    if not KING: v.co += Vector((0, -0.008, -0.022)) * k
    else: v.co += Vector((0, -0.003, -0.007)) * k
done(beard, bm)
# ---------- 몸: 보이는 곳만 ----------
bm = edit(body); dl = bm.verts.layers.deform.active; bmesh.ops.delete(bm, geom=[v for v in bm.verts if bid not in v[dl]], context='VERTS')
def shown(f):
    c = f.calc_center_median(); s = 'L' if c.x > 0 else 'R'
    return (c.z > neck.z - 0.15 and abs(c.x) < 0.13) or (abs(c.x) > 0.2 and c.z > 0.6 and (c - wrist[s]).dot((wrist[s] - elbow[s]).normalized()) > -0.06)
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not shown(f)], context='FACES')
for v in bm.verts:   # 깃과 옷에 덮이는 목 아래는 안으로 넣는다
    if abs(v.co.x) < 0.2: v.co -= v.normal * 0.010 * smooth(neck.z + 0.005, neck.z - 0.03, v.co.z) * (1 if KING or abs(v.co.x) > 0.05 or v.co.y > neck.y else 0.2)
done(body, bm); tuck(body, TUCK[0] - 0.008, TUCK[1] - 0.004, *TUCK[2:])
if KING:   # 오른손 엄지의 옥 깍지
    a, b = at('finger1-2.R'), at('finger1-3.R'); d = (b - a).normalized(); c = a.lerp(b, 0.45); u = d.orthogonal().normalized(); w = d.cross(u)
    def jadering(bm): rows = [[c + (u * math.cos(t) + w * math.sin(t)) * r + d * z for r, z in ((0.0125, -0.008), (0.0150, -0.006), (0.0150, 0.006), (0.0125, 0.008))] for t in (2 * PI * j / 12 for j in range(13))]; sheet(bm, rows, 0)
    sash.append(hang(solid('ring', ['jade'], jadering), lambda c: {'finger1-2.R': 1.0}))
# ---------- 용보: 가슴, 등, 양어깨에 얹는 둥근 수 ----------
patches = []
if KING:
    full = tree(coat)
    def patch(name, c, n, up, r, axis_=None):
        """c에서 n을 보고 선 둥근 판을 옷 위에 눕힌다. UV는 그림(dragon.png)의 자리"""
        n = Vector(n).normalized(); up = Vector(up); up = (up - n * up.dot(n)).normalized(); side = up.cross(n); c = Vector(c); spots = []; R_ = 0.066
        def make(bm):
            G, K = 8, 28; rows = []
            for g in range(G + 1):
                row = []
                for k in range(K):
                    a = 2 * PI * k / K; q = g / G * r; x, y = math.cos(a) * q, math.sin(a) * q; p = c + side * x + up * y; spots.append((0.5 + x / r / 2, 0.5 + y / r / 2))
                    if axis_:   # 팔을 축으로 둥글게 만다
                        o_ = n * math.cos(x / R_) + side * math.sin(x / R_); q0 = axis_ + up * (c - axis_).dot(up) + up * y; h = full.ray_cast(q0 + o_ * 0.25, -o_, 0.25); row.append((h[0] if h[0] else q0 + o_ * R_) + o_ * 0.0035); continue
                    h = full.ray_cast(p + n * 0.25, -n, 0.6); hit = h[0] if h[0] else near_on(p, 0); row.append(hit + (h[1] if h[0] else n) * 0.0035)
                rows.append(row)
            mid = rows[0][0]; vs = [[bm.verts.new(p) for p in row] for row in rows[1:]]; m = bm.verts.new(mid)
            for k in range(K): bm.faces.new((m, vs[0][k], vs[0][(k + 1) % K]))
            for a_, b_ in zip(vs, vs[1:]):
                for k in range(K): bm.faces.new((a_[k], b_[k], b_[(k + 1) % K], a_[(k + 1) % K]))
            edge = [bm.verts.new(v.co - n * 0.004) for v in vs[-1]]
            for k in range(K): bm.faces.new((vs[-1][k], edge[k], edge[(k + 1) % K], vs[-1][(k + 1) % K]))
        o = hang(solid(name, ['dragon'], make), lay); uv = o.data.uv_layers[0].data
        for p in o.data.polygons:
            for li in p.loop_indices: i_ = o.data.loops[li].vertex_index; G_ = 8 * 28; uv[li].uv = spots[i_ + 28] if i_ < G_ else spots[0] if i_ == G_ else spots[i_ - G_ - 1 + G_]
        return o
    cz = shoulder - 0.085; patches = [patch('dragon-front', (0, 0, cz), (0, -1, 0.05), (0, 0, 1), 0.088), patch('dragon-back', (0, 0, cz + 0.01), (0, 1, 0.1), (0, 0, 1), 0.088)]
    for s, sx in (('L', 1), ('R', -1)): u = at(f'upperarm01.{s}'); d = (elbow[s] - u).normalized(); patches.append(patch(f'dragon-{s}', u + d * 0.055, Vector((0, -0.25, 0)) + Vector((sx * -d.z, 0, abs(d.x))) * 1.0, -d, 0.056, u))
for o in (cloth, shoes, skinmesh): bpy.data.objects.remove(o)
# ---------- 눈썹: 선비는 왼쪽만 올린다 ----------
bm = edit(brows)
for v in bm.verts:
    if KING: v.co.z += -0.0015 - 0.0025 * (1 - smooth(0.012, 0.035, abs(v.co.x)))
    else: v.co.y -= 0.0028 * smooth(0.02, 0.045, abs(v.co.x)) + 0.0012; v.co.z += 0.0050 * (1 - smooth(0.010, 0.034, abs(v.co.x))) + (0.0055 * smooth(0.01, 0.03, v.co.x) if v.co.x > 0 else 0)
done(brows, bm)
parts = [body, eyes, brows, lashes, hair, beard, coat, pants, boots] + skirts + extra + sash + headgear + patches; total = 0
for o in parts:
    for p in o.data.polygons: p.use_smooth = True
    n = sum(len(p.vertices) - 2 for p in o.data.polygons); total += n; print('부분', o.name, n, [m.name for m in o.data.materials])
print('합계', total)
COL = {'coat': ('#a8262c', 0.6) if KING else ('#a9cbc0', 0.7), 'lining': ('#24365c', 0.6) if KING else ('#f0ece0', 0.8), 'collar': ('#8f1d25', 0.6) if KING else ('#8fb8ac', 0.7), 'white': ('#f4f1e8', 0.8), 'pants': ('#1d1c22', 0.9) if KING else ('#2f3238', 0.9), 'belt': ('#17151a', 0.4), 'gold': ('#d6a945', 0.35), 'jade': ('#9fc3a8', 0.3), 'sash': ('#7a2f52', 0.6), 'tassel': ('#8b3a60', 0.7), 'bamboo': ('#c9a063', 0.5), 'boot': ('#17161a', 0.45) if KING else ('#3a2c28', 0.5), 'sole': ('#e6e0d2', 0.8), 'shaft': ('#19181c', 0.5) if KING else ('#f0ece0', 0.8), 'hair': ('#14121a', 0.45), 'manggeon': ('#201c22', 0.7), 'cap': ('#17151c', 0.5), 'gat': ('#1b181d', 0.5), 'gat-crown': ('#1d1a1f', 0.5), 'amber': ('#c9822f', 0.2), 'black': ('#1c1a1e', 0.4), 'beard': ('#1a1618', 0.8), 'dragon': ('#d6a945', 0.5)}
def lin(h): return tuple((lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)
for n, (c, r) in COL.items():
    m = bpy.data.materials.get(n)
    if m: m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = lin(c); b.inputs['Roughness'].default_value = r
sc = bpy.context.scene; sc['who'] = WHO; sc['tall'] = tall; sc['mouth'] = list(mouth); sc['brow'] = brow_z; sc['skull'] = list(skull); sc['ear'] = list(ear); sc['toe'] = low; sc['cuff'] = EDGE + CUFF; sc['arms'] = [*elbow['L'], *wrist['L']]; sc['seam'] = SEAM; sc['chest'] = shoulder - 0.085
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, f'{WHO}-dressed.blend'))
