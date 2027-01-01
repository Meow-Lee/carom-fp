"""서린 2단계: 몸을 만들고 옷을 재단해 입힌다. 사용: blender -b --python dress.py -- <MakeHuman 재료 폴더> <결과 폴더> [game]
game이면 게임의 뼈에 잇도록 팔을 벌린 기본 자세로 둔다. 아니면 그림을 찍을 편한 자세를 잡는다"""
import bpy, bmesh, sys, os, math, importlib
from mathutils import Vector, Matrix, noise
ARGS = sys.argv[sys.argv.index('--') + 1:]; A, OUT = ARGS[0].rstrip('/') + '/', ARGS[1]; GAME = 'game' in ARGS
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
pkg = 'bl_ext.user_default.mpfb'
if pkg not in bpy.context.preferences.addons: bpy.ops.preferences.addon_enable(module=pkg)
H = importlib.import_module(pkg + '.services.humanservice').HumanService; T = importlib.import_module(pkg + '.services.targetservice').TargetService
info = dict(gender=0.06, age=0.58, muscle=0.55, weight=0.24, proportions=1.0, height=0.57, cupsize=0.4, firmness=0.6, race=dict(asian=0.6, caucasian=0.4, african=0.0))
body = H.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=info)
def shape(**k):
    for name, v in k.items():
        for n in ([f'l-{name[3:]}', f'r-{name[3:]}'] if name.startswith('lr_') else [name]):
            n = n.replace('_', '-'); p = T.target_full_path(n)
            if p: T.load_target(body, p, weight=v, name=n)
            else: print('없는 모양', n)
# 날 선 눈매, 높은 광대, 좁은 턱, 도톰한 입술. 입꼬리는 한쪽만 올린다(아래 smirk)
shape(head_invertedtriangular=0.35, head_fat_decr=0.35, lr_eye_scale_incr=0.5, lr_eye_corner2_up=0.6, lr_eye_height2_decr=0.3, lr_eye_eyefold_angle_up=0.4, lr_cheek_bones_incr=0.45, lr_cheek_volume_decr=0.5, chin_width_decr=0.45, chin_prominent_incr=0.15,
      nose_scale_horiz_decr=0.45, nose_hump_incr=0.1, nose_point_up=0.2, mouth_scale_horiz_decr=0.3, mouth_lowerlip_volume_incr=0.1, mouth_scale_vert_decr=0.15, neck_scale_horiz_decr=0.2, neck_scale_vert_incr=0.2, upperlegs_height_incr=0.55, lowerlegs_height_incr=0.55, hip_scale_horiz_decr=0.35, torso_scale_horiz_decr=0.15, lr_upperarm_fat_decr=0.5, lr_lowerarm_fat_decr=0.4, lr_upperleg_fat_decr=0.3)
H.set_character_skin(A + 'skins/young_asian_female/young_asian_female.mhmat', body, skin_type='MAKESKIN')
rig = H.add_builtin_rig(body, 'default', import_weights=True); rig = rig or body.parent
def add(p, t): return H.add_mhclo_asset(A + p, body, asset_type=t, subdiv_levels=0, material_type='MAKESKIN', set_up_rigging=True, interpolate_weights=True, import_subrig=False, import_weights=True)
eyes, brows, lashes = add('eyes/low-poly/low-poly.mhclo', 'Eyes'), add('eyebrows/eyebrow001/eyebrow001.mhclo', 'Eyebrows'), add('eyelashes/eyelashes02/eyelashes02.mhclo', 'Eyelashes')
hair, suit, top, shoes = add('hair/bob02/bob02.mhclo', 'Hair'), add('clothes/male_casualsuit05/male_casualsuit05.mhclo', 'Clothes'), add('clothes/female_casualsuit01/female_casualsuit01.mhclo', 'Clothes'), add('clothes/shoes03/shoes03.mhclo', 'Clothes')

# ---------- 도구 ----------
def freeze(o):
    """모양 키와 뼈 아닌 수정자를 굳힌다"""
    bpy.context.view_layer.objects.active = o
    if o.data.shape_keys: o.shape_key_add(name='mix', from_mix=True); [o.shape_key_remove(k) for k in list(o.data.shape_keys.key_blocks)[:-1]]; o.shape_key_clear()
    for m in list(o.modifiers):
        if m.type != 'ARMATURE': o.modifiers.remove(m)
    if o.matrix_world != Matrix(): o.data.transform(o.matrix_world); o.matrix_parent_inverse = Matrix(); o.matrix_basis = Matrix()
for o in (body, eyes, brows, lashes, hair, suit, top, shoes): freeze(o)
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
def take(src, name, keep):
    """조각 가운데 keep(면 목록)인 것만 떼어 새 물체로"""
    o = src.copy(); o.data = src.data.copy(); o.name = name; bpy.context.scene.collection.objects.link(o); bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
    bmesh.ops.delete(bm, geom=[f for p in islands(bm) if not keep(p) for f in p], context='FACES'); bm.to_mesh(o.data); bm.free(); return o
def edit(o):
    bm = bmesh.new(); bm.from_mesh(o.data); bm.normal_update(); return bm
def done(o, bm): bm.normal_update(); bm.to_mesh(o.data); bm.free()
geo = lambda bm: list(bm.verts) + list(bm.edges) + list(bm.faces)
def cut(bm, co, no, drop=False):
    """평면으로 자른다. drop이면 no 쪽을 버린다"""
    return bmesh.ops.bisect_plane(bm, geom=geo(bm), plane_co=co, plane_no=no, clear_outer=drop)
def band(bm, co, no, width, test, slot):
    """평면을 따라 좁은 띠를 만들어 slot 재질을 준다"""
    no = Vector(no).normalized(); co = Vector(co); cut(bm, co, no); cut(bm, co + no * width, no)
    for f in bm.faces:
        d = (f.calc_center_median() - co).dot(no)
        if 0 < d < width and test(f.calc_center_median(), f.normal): f.material_index = slot
def rim(bm, depth, test=lambda c: True, slot=None, grow=0.0):
    """열린 가장자리를 안쪽으로 접어 두께가 있어 보이게 한다"""
    edges = [e for e in bm.edges if e.is_boundary and test((e.verts[0].co + e.verts[1].co) / 2)]; nor = {v: v.normal.copy() for e in edges for v in e.verts}; dl = bm.verts.layers.deform.active
    r = bmesh.ops.extrude_edge_only(bm, edges=edges); new = [v for v in r['geom'] if isinstance(v, bmesh.types.BMVert)]; old = list(nor)
    for v in new:
        near = min(old, key=lambda q: (q.co - v.co).length_squared); v.co -= nor[near] * depth
        if dl:
            for k, w in near[dl].items(): v[dl][k] = w
    if slot is not None:
        for f in (g for g in r['geom'] if isinstance(g, bmesh.types.BMFace)): f.material_index = slot
def raised(bm, fs):
    """면들을 둘레 옆면과 함께 들어 올릴 꼭짓점으로 돌려준다"""
    r = bmesh.ops.extrude_face_region(bm, geom=fs); left = [f for f in fs if f.is_valid]
    if left: bmesh.ops.delete(bm, geom=left, context='FACES')
    return [g for g in r['geom'] if isinstance(g, bmesh.types.BMVert) and g.is_valid]
def slots(o, *names):
    o.data.materials.clear()
    for n in names: o.data.materials.append(bpy.data.materials.get(n) or bpy.data.materials.new(n))
    o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
at = lambda b: rig.matrix_world @ rig.data.bones[b].head_local
size = lambda p: len(p)
smooth = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(min(1, max(0, (x - a) / (b - a))))
waist = at('spine03').z; elbow, wrist = {s: at(f'lowerarm01.{s}') for s in 'LR'}, {s: at(f'wrist.{s}') for s in 'LR'}; tall = max(v.co.z for v in body.data.vertices)
print('키', round(tall, 3), '허리', round(waist, 3), '팔꿈치', elbow['L'], '손목', wrist['L'], '머리', at('head'))

# ---------- 재킷: 짧은 가죽, 걷은 소매 ----------
jacket = take(suit, 'jacket', lambda p: size(p) > 1200 or 200 < size(p) < 260); slots(jacket, 'leather', 'neon', 'rib'); bm = edit(jacket)
hem = waist + 0.045; shoulder = at('upperarm01.L').z
cut(bm, (0, 0, hem), (0, 0, -1), True)
for s in 'LR':
    d = (wrist[s] - elbow[s]).normalized(); p = elbow[s] + d * 0.075; sx = 1 if s == 'L' else -1
    # 소매만 자른다: 몸통에는 닿지 않는다
    far = [v for v in bm.verts if v.co.x * sx > 0.2]; g = set(far); ge = [e for e in bm.edges if all(v in g for v in e.verts)]; gf = [f for f in bm.faces if all(v in g for v in f.verts)]
    bmesh.ops.bisect_plane(bm, geom=far + ge + gf, plane_co=p, plane_no=d, clear_outer=True)
for v in bm.verts:
    c = v.co; k = 1 - smooth(0.2, 0.27, abs(c.x)); low = 1 - smooth(hem, shoulder - 0.05, c.z)
    c.x *= 1 - k * (0.07 + 0.13 * low)
    # 부푼 소매와 어깨를 팔에 붙인다
    s = 'L' if c.x > 0 else 'R'; u, e_, w_ = at(f'upperarm01.{s}'), elbow[s], wrist[s]; a_, b_ = (u, e_) if (c - e_).dot(e_ - u) < 0 else (e_, w_); axis = a_ + (b_ - a_) * max(0, (c - a_).dot(b_ - a_) / (b_ - a_).length_squared); c += (axis - c) * 0.2 * smooth(0.15, 0.22, abs(c.x))
    c.z -= 0.012 * smooth(0.1, 0.17, abs(c.x)) * smooth(shoulder, shoulder + 0.06, c.z); c.y = c.y * (1 - k * 0.1 * low) + 0.004 * k
    # 가죽의 굵은 주름
    c += v.normal * (noise.noise(c * 11) * 0.004 + noise.noise(c * 27) * 0.002)
bm.normal_update()
arm = lambda c: abs(c.x) > 0.24
# 밑단과 소매 끝의 시보리
for q in (0.032,): band(bm, (0, 0, hem), (0, 0, 1), q, lambda c, n: not arm(c), 2)
for s in 'LR':
    d = (wrist[s] - elbow[s]).normalized(); band(bm, elbow[s] + d * 0.05, d, 0.03, lambda c, n, sx=1 if s == 'L' else -1: c.x * sx > 0.24, 2)
# 네온 선: 등의 요크와 위팔
band(bm, (0, 0, shoulder - 0.035), (0, 0, 1), 0.006, lambda c, n: n.y > 0.25 and abs(c.x) < 0.17, 1)
for s in 'LR':
    u = at(f'upperarm01.{s}'); d = (elbow[s] - u).normalized(); band(bm, u + d * 0.13, d, 0.007, lambda c, n, sx=1 if s == 'L' else -1: c.x * sx > 0.15, 1)
# 앞섶, 깃, 밑단, 소매 끝의 네온 테두리
rim(bm, 0.0045, slot=1); rim(bm, 0.022, slot=0); done(jacket, bm)
# ---------- 티셔츠 ----------
shirt = take(top, 'shirt', lambda p: size(p) > 1000); slots(shirt, 'tee', 'tee-rib'); bm = edit(shirt)
for s in 'LR': far = [f for f in bm.faces if abs(f.calc_center_median().x) > 0.2]
bmesh.ops.delete(bm, geom=far, context='FACES')
for v in bm.verts:   # 재킷 밖으로 나오지 않게 조금 붙인다
    v.co -= v.normal * 0.003 * smooth(hem - 0.05, hem + 0.05, v.co.z); v.co += v.normal * noise.noise(v.co * 16) * 0.003
rim(bm, 0.006); done(shirt, bm)
# ---------- 카고 바지 ----------
pants = take(top, 'pants', lambda p: 700 < size(p) < 1000); slots(pants, 'canvas', 'canvas-dark'); bm = edit(pants); knee = at('lowerleg01.L').z; ankle = at('foot.L').z; shaft = ankle + 0.2
cut(bm, (0, 0, shaft - 0.05), (0, 0, -1), True)
for v in bm.verts:   # 헐렁하게, 무릎과 부츠 위에서 주름
    k = smooth(1.0, 0.75, v.co.z) if False else 1 - smooth(0.72, 0.92, v.co.z); fold = math.sin(v.co.z * 95 + noise.noise(v.co * 6) * 5) * (1 - smooth(shaft, shaft + 0.16, v.co.z)) * 0.006
    v.co += v.normal * (0.012 * k + fold + noise.noise(v.co * 14) * 0.004)
bm.normal_update()
sides = lambda sx: [f for f in bm.faces if knee + 0.1 < f.calc_center_median().z < knee + 0.27 and abs(f.normal.x) > 0.55 and f.normal.x * sx > 0 and f.calc_center_median().x * sx > 0]
for sx in (1, -1):
    for v in raised(bm, sides(sx)): v.co += Vector((sx * 0.014, 0, 0))
band(bm, (0, 0, knee + 0.225), (0, 0, 1), 0.007, lambda c, n: abs(n.x) > 0.5 and n.x * c.x > 0, 1); done(pants, bm)
# ---------- 워커 ----------
boots = take(shoes, 'boots', lambda p: True); slots(boots, 'boot', 'sole', 'strap'); bm = edit(boots); socks = {v for p in islands(bm) if 100 < size(p) < 200 for f in p for v in f.verts}; low = min(v.co.z for v in bm.verts)
foot = {s: at(f'foot.{s}') for s in 'LR'}
for v in bm.verts:
    s = 'L' if v.co.x > 0 else 'R'; c = foot[s]
    if v in socks: v.co += v.normal * (0.017 + 0.006 * smooth(ankle, shaft, v.co.z))
    else: v.co.x = c.x + (v.co.x - c.x) * 1.1; v.co.y = c.y + (v.co.y - c.y) * 1.05
bm.normal_update(); top_z = max(v.co.z for v in socks)
for z in (ankle + 0.045, ankle + 0.115): band(bm, (0, 0, z), (0, 0, 1), 0.024, lambda c, n: True, 2)
done(boots, bm); bm = edit(boots)
up = raised(bm, [f for f in bm.faces if f.material_index == 2]); bm.normal_update()
for v in up: v.co += v.normal * 0.006
for v in bm.verts:
    if v.co.z < low + 0.012: v.co.z -= 0.014
for f in bm.faces:
    if f.calc_center_median().z < low + 0.014: f.material_index = 1
rim(bm, 0.012, lambda c: c.z > ankle + 0.1); done(boots, bm)
# ---------- 머리: 한쪽이 긴 단발과 안쪽의 자주색 ----------
slots(hair, 'hair'); tips, chin = min(v.co.z for v in hair.data.vertices), at('head').z
def style(o, extra, shrink):
    bm = edit(o)
    for v in bm.verts:
        k = 1 - smooth(tips, tips + 0.13, v.co.z); sx = smooth(-0.07, 0.07, v.co.x)   # 왼쪽(+x)이 짧다
        v.co.z += k * (sx * 0.028 - (1 - sx) * 0.03 - extra); v.co.x *= 1 - 0.1 * k; v.co -= v.normal * shrink
    done(o, bm)
under = hair.copy(); under.data = hair.data.copy(); under.name = 'under'; bpy.context.scene.collection.objects.link(under); slots(under, 'hair-under'); style(under, 0.03, 0.004); style(hair, 0, 0)
# ---------- 몸: 보이는 곳만, 왼손에는 장갑 ----------
bm = edit(body); dl = bm.verts.layers.deform.active; names = {g.index: g.name for g in body.vertex_groups}; bid = next(g.index for g in body.vertex_groups if g.name == 'body')
def main(v): g = [(w, names[i]) for i, w in v[dl].items() if names[i] in rig.data.bones]; return max(g)[1] if g else ''
part = {v: main(v) for v in bm.verts}; bmesh.ops.delete(bm, geom=[v for v in bm.verts if bid not in v[dl]], context='VERTS')
neck_line = max(v.co.z for v in shirt.data.vertices if abs(v.co.x) < 0.02 and v.co.y < at('neck01').y - 0.02); chest = neck_line - 0.045
def shown(f):
    c = f.calc_center_median(); s = 'L' if c.x > 0 else 'R'; sx = 1 if c.x > 0 else -1
    if c.z > chest and abs(c.x) < 0.13: return True
    return c.x * sx > 0.2 and (c - elbow[s]).dot((wrist[s] - elbow[s]).normalized()) > 0.05
bmesh.ops.delete(bm, geom=[f for f in bm.faces if not shown(f)], context='FACES')
for v in bm.verts:   # 티셔츠에 덮이는 가슴은 안으로 넣는다
    if abs(v.co.x) < 0.2: v.co -= v.normal * 0.012 * smooth(neck_line + 0.008, neck_line - 0.02, v.co.z)
body.data.materials.append(bpy.data.materials.new('glove')); gi = len(body.data.materials) - 1
GLOVE = ('wrist.L', 'metacarpal1.L', 'metacarpal2.L', 'metacarpal3.L', 'metacarpal4.L', 'finger1-', 'finger2-', 'finger3-'); worn = lambda n: n.endswith('.L') and any(n.startswith(g.replace('.L', '')) for g in GLOVE)
hand = [f for f in bm.faces if sum(worn(part.get(v, '')) for v in f.verts) * 2 > len(f.verts) and (f.calc_center_median() - wrist['L']).dot((wrist['L'] - elbow['L']).normalized()) > -0.02]
for f in hand: f.material_index = gi
for v in {v for f in hand for v in f.verts}: v.co += v.normal * 0.0022
# 한쪽 입꼬리(왼쪽, +x)만 올린다
lips = next((i for i, m in enumerate(body.data.materials) if m and 'lips' in m.name), None); lv = [v for f in bm.faces if f.material_index == lips for v in f.verts]
if lv:
    corner = max((v for v in lv), key=lambda v: v.co.x).co.copy()
    for v in bm.verts: k = math.exp(-((v.co - corner).length / 0.014) ** 2); v.co += Vector((0.002, 0.001, 0.0065)) * k
done(body, bm)
# ---------- 초크 주머니, 귀걸이 ----------
def solid(name, mat, make):
    me = bpy.data.meshes.new(name); bm = bmesh.new(); bm.verts.layers.deform.verify(); make(bm); bm.to_mesh(me); bm.free(); me.uv_layers.new(name='UVMap'); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); me.materials.append(bpy.data.materials.get(mat) or bpy.data.materials.new(mat)); return o
hipv = min((v.co for v in pants.data.vertices if abs(v.co.z - (waist - 0.13)) < 0.02), key=lambda c: c.x)
def pouch(bm):
    bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(hipv + Vector((-0.012, 0.03, -0.03))) @ Matrix.Rotation(0.12, 4, 'Y') @ Matrix.Diagonal((0.04, 0.085, 0.1, 1))); bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.011, segments=2, affect='EDGES')
bag = solid('pouch', 'leather-brown', pouch)
def flap(bm): bmesh.ops.create_cube(bm, size=1, matrix=Matrix.Translation(hipv + Vector((-0.014, 0.03, 0.006))) @ Matrix.Rotation(0.12, 4, 'Y') @ Matrix.Diagonal((0.047, 0.092, 0.042, 1))); bmesh.ops.bevel(bm, geom=list(bm.edges), offset=0.008, segments=1, affect='EDGES')
lid = solid('flap', 'strap', flap)
for o, b in ((bag, 'pelvis.R'), (lid, 'pelvis.R')): g = o.vertex_groups.new(name=b if b in rig.data.bones else 'root'); g.add(range(len(o.data.vertices)), 1, 'REPLACE'); m = o.modifiers.new('rig', 'ARMATURE'); m.object = rig
for o in (suit, top, shoes): bpy.data.objects.remove(o)
# ---------- 자세: 팔을 내리고 한쪽에 체중을 싣는다 ----------
bpy.context.view_layer.objects.active = rig; bpy.ops.object.mode_set(mode='POSE'); P = rig.pose.bones
def turn(name, axis, deg):
    b = P[name]; bpy.context.view_layer.update(); h = b.matrix.translation.copy(); b.matrix = Matrix.Translation(h) @ Matrix.Rotation(math.radians(deg), 4, axis) @ Matrix.Translation(-h) @ b.matrix; bpy.context.view_layer.update()
for s, sx in (() if GAME else (('L', 1), ('R', -1))):
    turn(f'clavicle.{s}' if f'clavicle.{s}' in P else f'shoulder01.{s}', 'Y', 4 * sx); turn(f'upperarm01.{s}', 'Y', (37 if s == 'L' else 33) * sx); turn(f'upperarm01.{s}', 'X', 6); turn(f'lowerarm01.{s}', 'X', 17 if s == 'L' else 24); turn(f'upperleg01.{s}', 'Y', 3.5 * sx)
if not GAME: turn('head', 'Z', -7); turn('head', 'X', 3)
for s in '' if GAME else 'LR':
    for i in range(2, 6):
        for j in (1, 2, 3):
            n = f'finger{i}-{j}.{s}'
            if n in P: P[n].rotation_mode = 'XYZ'; turn(n, 'X' if False else (P[n].matrix.to_3x3() @ Vector((1, 0, 0))), 9 + i * 2)
bpy.ops.object.mode_set(mode='OBJECT')
parts = [body, eyes, brows, lashes, hair, under, jacket, shirt, pants, boots, bag, lid]
for o in parts:
    for p in o.data.polygons: p.use_smooth = True
    print('부분', o.name, sum(len(p.vertices) - 2 for p in o.data.polygons), [m.name for m in o.data.materials], [m.type for m in o.modifiers])
COL = {'leather': ('#19181d', 0.38), 'neon': ('#ff3d8b', 0.5), 'rib': ('#26252b', 0.9), 'tee': ('#3b3c43', 0.9), 'tee-rib': ('#33343a', 0.9), 'canvas': ('#3a3b40', 0.95), 'canvas-dark': ('#232428', 0.9), 'boot': ('#17161a', 0.42), 'sole': ('#2b2a2c', 0.9), 'strap': ('#2c2523', 0.6), 'glove': ('#16161a', 0.7), 'hair': ('#b4b6be', 0.45), 'hair-under': ('#6b1f45', 0.5), 'leather-brown': ('#4a3026', 0.6)}
def lin(h): return tuple((lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4)(int(h[i:i + 2], 16) / 255) for i in (1, 3, 5)) + (1,)
for n, (c, r) in COL.items():
    m = bpy.data.materials.get(n)
    if m: m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = lin(c); b.inputs['Roughness'].default_value = r
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(OUT, 'dressed-game.blend' if GAME else 'dressed.blend'))
