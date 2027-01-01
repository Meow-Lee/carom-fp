"""내 눈에 보이는 손: MPFB의 몸에서 오른팔만 떼어 낸다. 사용: blender -b --python hand.py -- <MakeHuman 재료 폴더> <결과 폴더>
피부와 소매의 색은 게임이 내 모습에서 가져와 입히므로, 그림에는 밝기의 결만 남긴다. 나온 hand.json과 hand.webp를 rig.ts로 잇는다"""
import bpy, bmesh, sys, os, json, importlib
import numpy as np
from mathutils import Vector
ARGS = sys.argv[sys.argv.index('--') + 1:]; A, OUT = ARGS[0].rstrip('/') + '/', ARGS[1]
for o in list(bpy.data.objects): bpy.data.objects.remove(o)
pkg = 'bl_ext.user_default.mpfb'
if pkg not in bpy.context.preferences.addons: bpy.ops.preferences.addon_enable(module=pkg)
H = importlib.import_module(pkg + '.services.humanservice').HumanService
info = dict(gender=0.55, age=0.5, muscle=0.5, weight=0.45, proportions=0.8, height=0.57, cupsize=0.4, firmness=0.6, race=dict(asian=0.6, caucasian=0.4, african=0.0))
body = H.create_human(mask_helpers=False, detailed_helpers=True, extra_vertex_groups=True, feet_on_ground=True, scale=0.1, macro_detail_dict=info)
SKIN = 'skins/young_caucasian_male/young_caucasian_male.mhmat'; H.set_character_skin(A + SKIN, body, skin_type='MAKESKIN')
rig = H.add_builtin_rig(body, 'default', import_weights=True) or body.parent
bpy.context.view_layer.objects.active = body
if body.data.shape_keys: body.shape_key_add(name='mix', from_mix=True); [body.shape_key_remove(k) for k in list(body.data.shape_keys.key_blocks)[:-1]]; body.shape_key_clear()
for m in list(body.modifiers): body.modifiers.remove(m)
at = lambda b, end='head_local': rig.matrix_world @ getattr(rig.data.bones[b], end)
names = {g.index: g.name for g in body.vertex_groups}; skin = next(g.index for g in body.vertex_groups if g.name == 'body')
shoulder, elbow = at('upperarm01.R'), at('lowerarm01.R'); up = (elbow - shoulder).normalized(); cut = (elbow - shoulder).length * 0.35
bm = bmesh.new(); bm.from_mesh(body.data); dl = bm.verts.layers.deform.active
keep = lambda v: skin in v[dl] and v.co.x < 0 and (v.co - shoulder).dot(up) > cut and any(names[i].endswith('.R') and names[i].startswith(('upperarm', 'lowerarm', 'wrist', 'metacarpal', 'finger')) for i in v[dl].keys())
bmesh.ops.delete(bm, geom=[v for v in bm.verts if not keep(v)], context='VERTS'); bm.to_mesh(body.data); bm.free()
# 손은 화면을 크게 차지하므로 그대로 두고, 덜 보이는 팔뚝만 줄인다
wrist = at('wrist.R'); fore = (wrist - elbow).normalized(); g = body.vertex_groups.new(name='thin'); g.add([v.index for v in body.data.vertices if (v.co - wrist).dot(fore) < -0.03], 1.0, 'REPLACE')
m = body.modifiers.new('thin', 'DECIMATE'); m.ratio = 0.85; m.vertex_group = 'thin'; bpy.ops.object.modifier_apply(modifier='thin'); body.vertex_groups.remove(body.vertex_groups['thin'])
me = body.data; me.calc_loop_triangles(); uv = me.uv_layers[0].data
for p in me.polygons: p.use_smooth = True
# ---------- 피부 그림에서 팔 부분만 오려 평균을 흰색으로 맞춘다 ----------
img = bpy.data.images.load(A + 'skins/young_caucasian_male/young_lightskinned_male_diffuse.png'); w, h = img.size; a = np.empty(w * h * 4, np.float32); img.pixels.foreach_get(a); a = a.reshape(h, w, 4)[..., :3]
us = np.array([uv[i].uv for t in me.loop_triangles for i in t.loops]); lo, hi = us.min(0) - 0.004, us.max(0) + 0.004; print('UV', lo, hi, '면', len(me.loop_triangles))
SIZE = 512; y, x = np.meshgrid(lo[1] + (np.arange(SIZE) + 0.5) / SIZE * (hi[1] - lo[1]), lo[0] + (np.arange(SIZE) + 0.5) / SIZE * (hi[0] - lo[0]), indexing='ij')
crop = a[np.clip((y * h).astype(int), 0, h - 1), np.clip((x * w).astype(int), 0, w - 1)]; c = crop ** 2.2
# 손의 색은 삼각형마다 한 점씩 집어 잰다. 그림의 빈 곳은 세지 않는다
mid = us.reshape(-1, 3, 2).mean(1); own = a[np.clip((mid[:, 1] * h).astype(int), 0, h - 1), np.clip((mid[:, 0] * w).astype(int), 0, w - 1)] ** 2.2
c = np.clip(c / own.mean(0) * 0.72, 0, 1) ** (1 / 2.2); out = bpy.data.images.new('hand', SIZE, SIZE, alpha=False); out.pixels.foreach_set(np.concatenate([c, np.ones((SIZE, SIZE, 1))], -1).astype(np.float32).ravel())
s = bpy.context.scene; s.render.image_settings.file_format = 'WEBP'; s.render.image_settings.quality = 88; s.view_settings.view_transform = 'Standard'; out.save_render(os.path.join(OUT, 'hand.webp'), scene=s)
# ---------- rig.ts에 넘길 재료 ----------
names = {g.index: g.name for g in body.vertex_groups}; bones = {b.name: [list(at(b.name)), list(at(b.name, 'tail_local'))] for b in rig.data.bones}
nail = {i for i, m in enumerate(me.materials) if m and 'nail' in m.name}; part = [0] * len(me.vertices)
for p in me.polygons:
    if p.material_index in nail:
        for i in p.vertices: part[i] = 1
print('손톱 꼭짓점', sum(part), [m.name for m in me.materials if m])
json.dump({'bones': bones, 'part': part, 'tris': [list(t.vertices) for t in me.loop_triangles], 'uv': [[[round(float((uv[i].uv[k] - lo[k]) / (hi[k] - lo[k])), 5) for k in (0, 1)] for i in t.loops] for t in me.loop_triangles], 'normal': [[[round(c, 4) for c in me.corner_normals[i].vector] for i in t.loops] for t in me.loop_triangles],
           'position': [[round(c, 5) for c in v.co] for v in me.vertices], 'weight': [{names[g.group]: round(g.weight, 4) for g in v.groups if names[g.group] in bones and g.weight > 0.001} for v in me.vertices]}, open(os.path.join(OUT, 'hand.json'), 'w'))
