"""당구장 맵을 만드는 공용 도구. 좌표는 게임의 물리 좌표와 같다(x, y는 바닥, z는 높이, 단위 m).
빛을 Cycles로 미리 계산해 그림에 굽는다. 게임은 조명 계산 없이 그림만 붙이므로 휴대폰에서도 가볍다.
묶음(group)마다 메시 하나, 그림 하나가 된다: floor(바닥), near(가까운 것), yard(먼 것), leaf(정점 색), glass(유리).
사용: blender -b --factory-startup --python-exit-code 1 --python scripts/venues/hanok.py -- <결과 폴더> [draft]
결과 폴더에 <장소>/<장소>.glb가 생긴다. draft는 약 1분, 최종 화질은 약 5분 걸린다(RTX 2060)."""
import bpy, math, os, random, sys, time
from mathutils import Matrix, Vector

ARGS = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
DRAFT = 'draft' in ARGS
OUT = next((a for a in ARGS if a != 'draft'), None)
if not OUT: raise SystemExit('결과를 둘 폴더를 적어 주세요')
L, W, H = 9.0, 7.0, 3.0
BENCH = dict(x=0, y=3.26, w=3, d=0.42, h=0.47)
groups = {}
glows = []

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    p = bpy.context.preferences.addons['cycles'].preferences
    p.compute_device_type = 'OPTIX'; p.get_devices()
    for d in p.devices: d.use = d.type == 'OPTIX'
    s.cycles.device = 'GPU'
    s.cycles.max_bounces = 6; s.cycles.sample_clamp_indirect = 4
    s.view_settings.view_transform = 'AgX'
    s.render.image_settings.file_format = 'PNG'
    w = bpy.data.worlds.new('sky'); s.world = w; w.use_nodes = True
    return s

# ---------- 재질 ----------
class Nodes:
    """노드를 짧게 잇는 도구"""
    def __init__(self, name):
        self.mat = bpy.data.materials.new(name); self.mat.use_nodes = True
        self.t = self.mat.node_tree; self.t.nodes.clear()
        self.out = self.t.nodes.new('ShaderNodeOutputMaterial')
    def n(self, kind, props=None, **inputs):
        node = self.t.nodes.new('ShaderNode' + kind)
        for k, v in (props or {}).items(): setattr(node, k, v)
        for k, v in inputs.items():
            i = node.inputs[int(k[1:])] if k[0] == '_' and k[1:].isdigit() else node.inputs[k.replace('_', ' ')]
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, i)
            else: i.default_value = v
        return node
    def math(self, op, a, b=0.0, c=0.0): return self.n('Math', {'operation': op}, _0=a, _1=b, _2=c).outputs[0]
    def pos(self): return self.n('NewGeometry').outputs['Position']
    def scaled(self, v, s): return self.n('VectorMath', {'operation': 'MULTIPLY'}, _0=v, _1=s).outputs[0]
    def mix(self, f, a, b, blend='MIX'):
        m = self.t.nodes.new('ShaderNodeMix'); m.data_type = 'RGBA'; m.blend_type = blend
        for i, v in ((0, f), (6, a), (7, b)):
            if isinstance(v, bpy.types.NodeSocket): self.t.links.new(v, m.inputs[i])
            else: m.inputs[i].default_value = v
        return m.outputs[2]
    def noise(self, scale, stretch=(1, 1, 1), detail=4): return self.n('TexNoise', Vector=self.scaled(self.pos(), stretch), Scale=scale, Detail=detail).outputs[0]
    def done(self, color, emit=None, power=0.0):
        b = self.n('BsdfDiffuse', Color=color).outputs[0]
        if emit is not None:
            b = self.n('AddShader', _0=b, _1=self.n('Emission', Color=emit, Strength=power).outputs[0]).outputs[0]
        self.t.links.new(b, self.out.inputs[0]); return self.mat

def rgb(h):
    c = [int(h[i:i + 2], 16) / 255 for i in (1, 3, 5)]
    return (*[x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c], 1)

def plain(color, vary=0.12, scale=3.0):
    k = Nodes('plain'); c = rgb(color); dark = (*[v * (1 - vary * 2) for v in c[:3]], 1)
    return k.done(k.mix(k.noise(scale), dark, c))

def glow(color, power):
    k = Nodes('glow'); return k.done((0, 0, 0, 1), rgb(color), power)

def wood(a, b, along='x', grain=1.0):
    k = Nodes('wood'); s = {'x': (0.7, 14, 14), 'y': (14, 0.7, 14), 'z': (14, 14, 0.7)}[along]
    big = k.noise(1.1, tuple(v / 4 for v in s)); fine = k.noise(3.2 * grain, s, 8)
    c = k.mix(big, rgb(a), rgb(b)); f = k.math('MULTIPLY', k.math('SUBTRACT', fine, 0.35), 0.9)
    return k.done(k.mix(f, c, (*[v * 0.35 for v in rgb(a)[:3]], 1)))

def planks(a, b, wide, long, gap=0.004, along='x', dark=0.12):
    """한 줄씩 어긋난 널. 널마다 색이 조금 다르다."""
    k = Nodes('planks'); v = k.pos()
    if along == 'y': v = k.n('VectorRotate', {'rotation_type': 'Z_AXIS'}, Vector=v, Angle=math.pi / 2).outputs[0]
    br = k.n('TexBrick', {'offset': 0.37, 'offset_frequency': 3}, Vector=v, Color1=rgb(a), Color2=rgb(b), Mortar=(*[x * dark for x in rgb(a)[:3]], 1), Scale=1.0, Mortar_Size=gap, Mortar_Smooth=0.2, Bias=0.0, Brick_Width=long, Row_Height=wide)
    g = k.n('TexNoise', Vector=k.scaled(v, (0.8, 16, 1)), Scale=3.0, Detail=9).outputs[0]
    f = k.math('MULTIPLY', k.math('SUBTRACT', g, 0.38), 1.1)
    return k.done(k.mix(f, br.outputs[0], (*[x * 0.3 for x in rgb(a)[:3]], 1)))

def bricks(a, b, mortar, w=0.22, h=0.07, flat='xz'):
    k = Nodes('bricks'); s = k.n('SeparateXYZ', Vector=k.pos()).outputs
    v = k.n('CombineXYZ', X=s[0] if flat == 'xz' else s[1], Y=s[2]).outputs[0]
    br = k.n('TexBrick', Vector=v, Color1=rgb(a), Color2=rgb(b), Mortar=rgb(mortar), Scale=1.0, Mortar_Size=0.006, Mortar_Smooth=0.3, Brick_Width=w, Row_Height=h)
    return k.done(k.mix(k.math('MULTIPLY', k.noise(9.0), 0.5), br.outputs[0], (0.01, 0.01, 0.012, 1)))

# ---------- 모양 ----------
def add(verts, faces, mat, group, smooth=False):
    # 면이 없는 꼭짓점은 전구 빛과 함께 점으로 내보내지므로 버린다
    used = sorted({i for f in faces for i in f}); at = {old: new for new, old in enumerate(used)}
    m = bpy.data.meshes.new(group); m.from_pydata([tuple(verts[i]) for i in used], [], [tuple(at[i] for i in f) for f in faces])
    m.materials.append(mat)
    if smooth: m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    o = bpy.data.objects.new(group, m); bpy.context.scene.collection.objects.link(o)
    groups.setdefault(group, []).append(o); return o

CUBE = {'-z': (0, 3, 2, 1), '+z': (4, 5, 6, 7), '-y': (0, 1, 5, 4), '+x': (1, 2, 6, 5), '+y': (2, 3, 7, 6), '-x': (3, 0, 4, 7)}
def box(x0, x1, y0, y1, z0, z1, mat, group='near', skip='', turn=None):
    """skip에 적은 면은 보이지 않으므로 만들지 않는다(그림 자리를 아낀다)."""
    v = [Vector(p) for p in ((x0, y0, z0), (x1, y0, z0), (x1, y1, z0), (x0, y1, z0), (x0, y0, z1), (x1, y0, z1), (x1, y1, z1), (x0, y1, z1))]
    if turn:
        mid = Vector(((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2)); v = [turn @ (p - mid) + mid for p in v]
    return add(v, [f for k, f in CUBE.items() if k not in skip.split()], mat, group)

def tube(points, radius, mat, group='near', sides=6, caps=False):
    """점들을 잇는 관. radius는 수 하나나 점마다의 목록"""
    P = [Vector(p) for p in points]; R = radius if isinstance(radius, (list, tuple)) else [radius] * len(P)
    verts, faces, up = [], [], None
    for i, p in enumerate(P):
        d = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        a = d.cross(up if up is not None else (Vector((0, 0, 1)) if abs(d.z) < 0.9 else Vector((1, 0, 0)))).normalized(); b = d.cross(a); up = b * -1 if up is None else a.cross(d)
        verts += [p + (a * math.cos(t) + b * math.sin(t)) * R[i] for t in (2 * math.pi * j / sides for j in range(sides))]
    for i in range(len(P) - 1):
        for j in range(sides):
            k = (j + 1) % sides; faces.append((i * sides + j, (i + 1) * sides + j, (i + 1) * sides + k, i * sides + k))
    if caps: faces += [tuple(range(sides)), tuple(reversed(range((len(P) - 1) * sides, len(P) * sides)))]
    # 면이 안쪽을 보면 관 속의 어둠이 구워진다
    a, b, c, d = (verts[i] for i in faces[0]); mid = (a + b + c + d) / 4
    if (b - a).cross(c - a).dot(mid - (P[0] + P[1]) / 2) < 0: faces = [f[::-1] for f in faces]
    return add(verts, faces, mat, group, True)

def lathe(profile, x, y, z, mat, group='near', sides=12):
    verts = [(x + r * math.cos(2 * math.pi * j / sides), y + r * math.sin(2 * math.pi * j / sides), z + h) for r, h in profile for j in range(sides)]
    faces = [(i * sides + j, i * sides + (j + 1) % sides, (i + 1) * sides + (j + 1) % sides, (i + 1) * sides + j) for i in range(len(profile) - 1) for j in range(sides)]
    return add(verts, faces, mat, group, True)

def blob(x, y, z, sx, sy, sz, mat, group, rough=0.25, seed=0, detail=2):
    from mathutils import noise
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=detail, radius=1)
    o = bpy.context.object; m = o.data; at = Vector((x, y, z))
    for v in m.vertices:
        n = v.co.normalized(); v.co = n * (1 + rough * noise.noise(n * 2.3 + Vector((seed * 7.1, seed, 0))) * 2)
        v.co = Vector((v.co.x * sx, v.co.y * sy, v.co.z * sz)) + at
    m.materials.append(mat); m.polygons.foreach_set('use_smooth', [True] * len(m.polygons))
    groups.setdefault(group, []).append(o); return o

def grass(x, y, z, tall, spread, count, mat, rnd, group='leaf'):
    """휘어진 풀잎. 잎마다 삼각형 3개"""
    v, f = [], []
    for _ in range(count):
        a = rnd.uniform(0, 2 * math.pi); d = Vector((math.cos(a), math.sin(a), 0)); s = Vector((-d.y, d.x, 0)) * rnd.uniform(0.005, 0.009)
        h = tall * rnd.uniform(0.6, 1.1); b = Vector((x, y, z)) + d * rnd.uniform(0, 0.04); out = spread * rnd.uniform(0.3, 1.1)
        mid = b + d * out * 0.35 + Vector((0, 0, h * 0.65)); tip = b + d * out + Vector((0, 0, h * rnd.uniform(0.8, 1)))
        i = len(v); v += [b - s, b + s, mid - s, mid + s, tip]; f += [(i, i + 1, i + 3, i + 2), (i + 2, i + 3, i + 4)]
    return add(v, f, mat, group)

def lamp(kind, x, y, z, power, color, size=0.05, target=None, spot=None):
    d = bpy.data.lights.new('l', kind); d.energy = power; d.color = rgb(color)[:3]
    if kind == 'SUN': d.angle = size
    elif kind == 'AREA': d.size = size
    else: d.shadow_soft_size = size
    if spot: d.spot_size = spot; d.spot_blend = 0.6
    o = bpy.data.objects.new('l', d); o.location = (x, y, z); bpy.context.scene.collection.objects.link(o)
    if target: o.rotation_euler = (Vector(target) - Vector((x, y, z))).to_track_quat('-Z', 'Y').to_euler()
    return o

def table_lamp(power=70):
    """게임의 테이블 등과 같은 자리의 빛. 바닥에 둥글게 밝은 자리를 남긴다."""
    for s in (-1, 1): lamp('SPOT', s * 0.71, 0, 2.13, power, '#fff1d6', 0.15, (s * 0.71, 0, 0), 2.3)

# ---------- 굽기와 내보내기 ----------
def finish(name, sky, floor_px=2048, near_px=2048, yard_px=1024, samples=160, exposure=0.0, sky_exposure=None, yard_exposure=None, leaf_gain=1.0, live=None, extras=None):
    """sky = (가로 픽셀, 아래쪽 각도, 위쪽 각도, 배경만 그릴 물체들)
    live는 배경을 그린 뒤 재질을 바꿔, 어디가 언제 깜빡일지를 담은 그림(<장소>-live.webp)을 한 장 더 그리게 한다. extras는 하늘에 붙여 게임에 넘길 숫자들"""
    s = bpy.context.scene; began = time.time(); s.cycles.samples = 24 if DRAFT else samples
    joined = {}
    for g, objs in groups.items():
        bpy.ops.object.select_all(action='DESELECT')
        for o in objs: o.select_set(True)
        bpy.context.view_layer.objects.active = objs[0]
        if len(objs) > 1: bpy.ops.object.join()
        o = bpy.context.object; o.name = o.data.name = g; joined[g] = o
    out = os.path.join(OUT, name); os.makedirs(out, exist_ok=True)

    # 먼 배경: 테이블 가운데에서 본 둥근 그림 한 장
    width, low, high, far = sky
    cam = bpy.data.cameras.new('pano'); co = bpy.data.objects.new('pano', cam); s.collection.objects.link(co); s.camera = co
    co.location = (0, 0, 1.6); co.rotation_euler = (math.pi / 2, 0, 0); cam.type = 'PANO'; cam.panorama_type = 'EQUIRECTANGULAR'
    cam.latitude_min, cam.latitude_max = math.radians(low), math.radians(high); cam.clip_end = 5000
    s.render.resolution_x, s.render.resolution_y = width, int(width * (high - low) / 360)
    for o in joined.values(): o.hide_render = True
    s.cycles.use_denoising = True; s.view_settings.exposure = exposure if sky_exposure is None else sky_exposure
    s.render.filepath = os.path.join(out, 'sky.png'); bpy.ops.render.render(write_still=True)
    print(f'배경 {time.time() - began:.0f}s', flush=True)
    if live:
        live(); r = s.render; was = (r.resolution_x, r.resolution_y, s.cycles.samples)
        r.resolution_x, r.resolution_y = width // 2, int(width // 2 * (high - low) / 360); s.cycles.samples = 1; s.cycles.use_denoising = False
        # 칸마다 한가운데만 본다. 둘레와 섞이면 창 하나에 여러 값이 생겨 얼룩진다
        kind, span = s.cycles.pixel_filter_type, s.cycles.filter_width; s.cycles.pixel_filter_type = 'BOX'; s.cycles.filter_width = 0.01
        # 색이 아니라 값을 담으므로 화면용 보정을 하지 않고, 손실 없이(100) 저장한다
        s.view_settings.view_transform = 'Raw'; s.view_settings.exposure = 0
        r.image_settings.file_format = 'WEBP'; r.image_settings.quality = 100; r.filepath = os.path.join(out, name + '-live.webp'); bpy.ops.render.render(write_still=True)
        s.view_settings.view_transform = 'AgX'; r.image_settings.file_format = 'PNG'; r.resolution_x, r.resolution_y, s.cycles.samples = was; s.cycles.use_denoising = True; s.cycles.pixel_filter_type, s.cycles.filter_width = kind, span
    for o in joined.values(): o.hide_render = False
    for o in far: o.hide_render = True
    s.view_settings.exposure = exposure

    px = {'floor': (floor_px, int(floor_px * W / L)), 'near': (near_px, near_px), 'yard': (yard_px, yard_px)}
    for g, o in joined.items():
        bpy.ops.object.select_all(action='DESELECT'); o.select_set(True); bpy.context.view_layer.objects.active = o
        if g == 'glass': continue
        if g == 'leaf':
            o.data.color_attributes.new('Col', 'BYTE_COLOR', 'CORNER'); o.data.color_attributes.active_color_index = 0
            bpy.ops.object.bake(type='COMBINED', target='VERTEX_COLORS', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'EMIT'})
            for c in o.data.color_attributes['Col'].data: c.color = (*[min(1, v * leaf_gain) for v in c.color[:3]], 1)
            continue
        uv = o.data.uv_layers.new(name='bake'); o.data.uv_layers.active = uv
        if g == 'floor':
            for loop in o.data.loops: p = o.data.vertices[loop.vertex_index].co; uv.data[loop.index].uv = ((p.x + L / 2) / L, (p.y + W / 2) / W)
        else:
            bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT')
            bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=0.0012, correct_aspect=True)
            bpy.ops.uv.select_all(action='SELECT'); bpy.ops.uv.pack_islands(rotate=True, margin_method='FRACTION', margin=0.0015, shape_method='AABB')
            bpy.ops.object.mode_set(mode='OBJECT')
        img = bpy.data.images.new(g, *(v // 2 if DRAFT else v for v in px[g]), float_buffer=True)
        for m in {m for m in o.data.materials}:
            node = m.node_tree.nodes.new('ShaderNodeTexImage'); node.image = img; m.node_tree.nodes.active = node
        bpy.ops.object.bake(type='COMBINED', pass_filter={'DIRECT', 'INDIRECT', 'DIFFUSE', 'EMIT'}, margin=6)
        s.view_settings.exposure = yard_exposure if g == 'yard' and yard_exposure is not None else exposure
        img.save_render(os.path.join(out, g + '.png'), scene=s)
        print('구움', g, img.size[:], len(o.data.polygons), f'{time.time() - began:.0f}s', flush=True)

    # 내보낼 때는 구운 그림만 남긴다
    def baked(o, png):
        k = Nodes('baked.' + o.name); tex = k.n('TexImage', {'image': bpy.data.images.load(os.path.join(out, png), check_existing=False)})
        k.t.links.new(k.n('BsdfPrincipled', Base_Color=tex.outputs[0]).outputs[0], k.out.inputs[0])
        o.data.materials.clear(); o.data.materials.append(k.mat)
        o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(out, name + '.blend'), compress=True)
    for g, o in joined.items():
        if g in px: baked(o, g + '.png')
        elif g == 'leaf':
            k = Nodes('leaf'); a = k.n('VertexColor', {'layer_name': 'Col'}); k.t.links.new(k.n('BsdfPrincipled', Base_Color=a.outputs[0]).outputs[0], k.out.inputs[0])
            o.data.materials.clear(); o.data.materials.append(k.mat); o.data.polygons.foreach_set('material_index', [0] * len(o.data.polygons))
    # 하늘을 붙일 둥근 껍질. 그림이 없는 위쪽은 맨 윗줄의 색을 잇는다
    # 세로로 성기면 그림이 일그러지고, 그 앞에 띄운 것(life.ts의 차)이 평평한 면 뒤로 숨는다
    R, N, M = 24, 48, 12; rows = [low - 12, *(low + (high - low) * i / M for i in range(M + 1)), (high + 90) / 2, 89.9]
    v = [(R * math.cos(math.radians(a)) * math.sin(2 * math.pi * (j / N - 0.5)), R * math.cos(math.radians(a)) * math.cos(2 * math.pi * (j / N - 0.5)), 1.6 + R * math.sin(math.radians(a))) for a in rows for j in range(N + 1)]
    f = [(i * (N + 1) + j, i * (N + 1) + j + 1, (i + 1) * (N + 1) + j + 1, (i + 1) * (N + 1) + j) for i in range(len(rows) - 1) for j in range(N)]
    dome = add(v, f, bpy.data.materials.new('x'), 'sky'); dome.name = 'sky'; uv = dome.data.uv_layers.new(name='bake')
    for loop in dome.data.loops:
        i, j = divmod(loop.vertex_index, N + 1); uv.data[loop.index].uv = (j / N, min(0.998, max(0.002, (rows[i] - low) / (high - low))))
    baked(dome, 'sky.png')
    for k, v in (extras or {}).items(): dome[k] = v
    if glows:
        m = bpy.data.meshes.new('glow'); m.from_pydata(glows, [], []); joined['glow'] = bpy.data.objects.new('glow', m); s.collection.objects.link(joined['glow'])
    bpy.ops.object.select_all(action='DESELECT')
    for o in [*joined.values(), dome]: o.select_set(True)
    glb = os.path.join(out, name + '.glb')
    bpy.ops.export_scene.gltf(filepath=glb, export_format='GLB', use_selection=True, export_normals=False, export_image_format='WEBP', export_image_quality=82, export_lights=False, export_cameras=False, use_mesh_vertices=True, export_vertex_color='MATERIAL', export_animations=False, export_extras=True)
    tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in [*joined.values(), dome])
    print(f'완성 {name}: 삼각형 {tris}, 메시 {len(joined) + 1}, GLB {os.path.getsize(glb) / 1e6:.2f}MB, {time.time() - began:.0f}초', flush=True)
