"""Runs on the render PC (Cycles/OptiX): photographs CC0 scanned plants (Poly Haven) from several sides as multilayer EXR.
Trees are path traced in the game's own sun and sky (env.exr), grass is only used for its unlit colour.
blender -b --factory-startup -P plants.py -- <work dir> <jobs>"""
import bpy, sys, os, math, re, time, random
A = sys.argv[sys.argv.index('--')+1:]; R = A[0]; jobs = A[1].split(','); T0 = time.time(); log = lambda *s: print(f'[{time.time()-T0:6.1f}s]', *s, flush=True)
def clean():
    for c in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights, bpy.data.worlds):
        for x in list(c): c.remove(x)
def setup():
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; cpu = os.environ.get('CPU'); p = bpy.context.preferences.addons['cycles'].preferences; p.compute_device_type = 'NONE' if cpu else 'OPTIX'; p.get_devices(); gpu = [d for d in p.devices if d.type == 'OPTIX']
    for d in p.devices: d.use = d.type == 'OPTIX'
    print('DEVICE', [d.name for d in gpu], flush=True)
    if not gpu and not cpu: raise SystemExit('NO GPU')
    sc.cycles.device = 'CPU' if cpu else 'GPU'; sc.cycles.samples = int(cpu or 64); sc.cycles.use_denoising = False; sc.cycles.use_adaptive_sampling = False; sc.cycles.transparent_max_bounces = 64; sc.cycles.max_bounces = 1; sc.render.film_transparent = True; sc.render.use_persistent_data = True
    v = sc.view_layers[0]; v.use_pass_diffuse_color = True; v.use_pass_normal = True; v.use_pass_ambient_occlusion = True; w = bpy.data.worlds.get('w') or bpy.data.worlds.new('w'); sc.world = w; w.light_settings.distance = 1.2
    im = sc.render.image_settings
    try: im.media_type = 'MULTI_LAYER_IMAGE'
    except Exception as e: log('media_type', e)
    im.file_format = 'OPEN_EXR_MULTILAYER'; im.color_depth = '16'; im.exr_codec = 'ZIP'; return sc
def light(sc):
    # game (x, y, z) = Blender (x, -z, y); same sun and sky strengths as js/world.js
    from mathutils import Vector
    el, az = math.radians(13.0), math.atan2(.58031, .79889); d = Vector((math.cos(el)*math.cos(az), -math.cos(el)*math.sin(az), math.sin(el)))
    l = bpy.data.lights.new('sun', 'SUN'); l.energy = 6.2; l.color = (1, .84, .64); l.angle = math.radians(1.2); o = bpy.data.objects.new('sun', l); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y'); sc.collection.objects.link(o)
    w = sc.world; w.use_nodes = True; nt = w.node_tree; bg = next((n for n in nt.nodes if n.type == 'BACKGROUND'), None) or nt.nodes.new('ShaderNodeBackground'); out = next((n for n in nt.nodes if n.type == 'OUTPUT_WORLD'), None) or nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(bg.outputs[0], out.inputs[0])
    t = nt.nodes.new('ShaderNodeTexEnvironment'); t.image = bpy.data.images.load(R+'/env.exr'); t.image.colorspace_settings.name = 'Linear Rec.709'; nt.links.new(t.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.35
    c = sc.cycles; cpu = os.environ.get('CPU'); c.samples = int(cpu or 160); c.max_bounces = 8; c.diffuse_bounces = 4; c.transmission_bounces = 6; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE' if cpu else 'OPTIX'; c.sample_clamp_indirect = 6
def shoot(sc, name, H, Wd, res, views, ctr=(0, 0), z0=0.0):
    cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam; cam.data.type = 'ORTHO'; cam.data.ortho_scale = max(H, Wd); cam.data.clip_end = 400; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    for k in range(views):
        a = 2*math.pi*k/views; cam.location = (ctr[0]+math.sin(a)*120, ctr[1]-math.cos(a)*120, z0+H/2); cam.rotation_euler = (math.pi/2, 0, a); f = f'{R}/out/{name}_{k}'; sc.render.filepath = f
        if os.path.exists(f+'.exr') and os.path.getsize(f+'.exr') > 20000: continue
        bpy.ops.render.render(write_still=True); log('RENDERED', name, k)
    bpy.data.objects.remove(cam)
os.makedirs(R+'/out', exist_ok=True)
for j in jobs:
    clean(); sc = setup()
    if j in ('fir_tree_01', 'pine_tree_01'):
        with bpy.data.libraries.load(f'{R}/{j}_1k.blend') as (s, d): d.objects = [n for n in s.objects if re.search(r'_[abc]_LOD0$', n)]; log(j, 'objects', list(s.objects)[:20])
        obs = [o for o in d.objects if o and o.type == 'MESH']; light(sc)
        for o in obs: sc.collection.objects.link(o)
        bpy.context.view_layer.update()
        for o in obs:
            for q in obs: q.hide_render = q is not o
            bb = [o.matrix_world@__import__('mathutils').Vector(c) for c in o.bound_box]; H = max(c.z for c in bb)*1.01; x = o.matrix_world.translation; log(o.name, 'height', round(H, 2)); shoot(sc, o.name.replace('_LOD0', ''), H, H/2, (320, 640) if os.environ.get('CPU') else (512, 1024), 8, (x.x, x.y))
    if j == 'grass':
        bpy.ops.import_scene.gltf(filepath=f'{R}/grass_medium_01/grass_medium_01.gltf'); src = {o.name: o for o in bpy.data.objects if o.type == 'MESH'}; log('grass', list(src)); dry = bpy.data.images.load(f'{R}/dry.jpg')
        al = bpy.data.images.load(f'{R}/alpha.jpg'); al.colorspace_settings.name = 'Non-Color'; mt = bpy.data.materials.new('dry'); mt.use_nodes = True; nt = mt.node_tree; nt.nodes.clear(); N = lambda t: nt.nodes.new('ShaderNode'+t)
        tc, ta, df, tl, tr, m1, m2, ou = N('TexImage'), N('TexImage'), N('BsdfDiffuse'), N('BsdfTranslucent'), N('BsdfTransparent'), N('MixShader'), N('MixShader'), N('OutputMaterial'); tc.image, ta.image = dry, al; m1.inputs[0].default_value = .4
        for x, y in ((tc.outputs[0], df.inputs[0]), (tc.outputs[0], tl.inputs[0]), (df.outputs[0], m1.inputs[1]), (tl.outputs[0], m1.inputs[2]), (ta.outputs[0], m2.inputs[0]), (tr.outputs[0], m2.inputs[1]), (m1.outputs[0], m2.inputs[2]), (m2.outputs[0], ou.inputs[0])): nt.links.new(x, y)
        for o in src.values(): o.data.materials.clear(); o.data.materials.append(mt)
        w = sc.world; w.use_nodes = True; bg = next((n for n in w.node_tree.nodes if n.type == 'BACKGROUND'), None) or w.node_tree.nodes.new('ShaderNodeBackground'); wo = next((n for n in w.node_tree.nodes if n.type == 'OUTPUT_WORLD'), None) or w.node_tree.nodes.new('ShaderNodeOutputWorld'); w.node_tree.links.new(bg.outputs[0], wo.inputs[0]); bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1; sc.cycles.max_bounces = 3
        for o in src.values(): o.hide_render = True
        rnd = random.Random(4); pick = [n for n in src if re.search('tall|mid|large', n)]; W_, D_ = 2.0, .34
        for v in range(4):
            objs = []
            for i in range((90, 52, 60, 64)[v]):
                s_ = src[rnd.choice(pick if v in (1, 2) else [n for n in src if 'tall' in n]+pick[-1:])]; x, y = rnd.random()*W_, (rnd.random()-.5)*D_; z = rnd.random()*6.28; k = .75+rnd.random()*.6
                for dx in (-W_, 0, W_):
                    o = bpy.data.objects.new('g', s_.data); o.location = (x+dx, y, 0); o.rotation_mode = 'XYZ'; o.rotation_euler = (0, 0, z) if abs(s_.rotation_quaternion.w) > .99 or True else s_.rotation_euler; o.scale = (k, k, k*(.9+rnd.random()*.4)); sc.collection.objects.link(o); objs.append(o)
            bpy.context.view_layer.update(); H = max(max((o.matrix_world@__import__('mathutils').Vector(c)).z for c in o.bound_box) for o in objs); log('grass card', v, 'height', round(H, 3)); shoot(sc, f'grass{v}', .5, W_, (2048, 512), 1, (W_/2, 0))
            for o in objs: bpy.data.objects.remove(o)
log('ALLDONE')
