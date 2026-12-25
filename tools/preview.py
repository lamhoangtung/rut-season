"""Clay preview: blender -b -P preview.py -- <tools> <out dir> <voxel> <views|all> [sky.hdr]"""
import sys, bpy, numpy as np, time, math
A = sys.argv[sys.argv.index('--')+1:]; sys.path.insert(0, A[0]); out = A[1]; h = float(A[2]); hdr = A[4] if len(A) > 4 else None
import elk_sdf as E, openvdb
from mathutils import Vector
t0 = time.time()
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
sc = bpy.context.scene
def mat(n, c, r): m = bpy.data.materials.new(n); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value = (*c, 1); b.inputs['Roughness'].default_value = r; return m
def add(F, full, org, m, name):
    g = openvdb.FloatGrid(0.12 if name == 'elk' else .05); g.copyFromArray(full.astype(np.float32)); v, tr, q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0); v = np.asarray(v)*F.h+org
    b = np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1).astype(np.float32); f = np.asarray(q)[:, ::-1].astype(np.int32); me = bpy.data.meshes.new(name); me.vertices.add(len(b)); me.vertices.foreach_set('co', b.ravel()); me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.ravel()); me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, 4, dtype=np.int32)); me.update(calc_edges=True); me.shade_smooth(); o = bpy.data.objects.new(name, me); me.materials.append(m); sc.collection.objects.link(o); return o
F = E.sculpt(h); add(F, np.concatenate([F.d[:0:-1], F.d], 0), np.array([-(F.n[0]-1)*h, F.lo[1], F.lo[2]]), mat('m', (.45, .36, .28), .62), 'elk')
for s, sd in ((1, 1), (-1, 2)):
    G = E.antler_field(.006, E.antler_lines(sd)); o = add(G, G.d, G.lo, mat('a', (.30, .23, .18), .5), 'ant'); o.scale.x = s
import addon_utils; addon_utils.enable('cycles'); sc.render.engine = 'CYCLES'; sc.cycles.samples = 12; sc.cycles.use_denoising = True; sc.cycles.max_bounces = 2; sc.view_settings.view_transform = 'AgX'
w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; bg = w.node_tree.nodes['Background']; bg.inputs[0].default_value = (.5, .55, .6, 1); bg.inputs[1].default_value = .7
l = bpy.data.objects.new('s', bpy.data.lights.new('s', 'SUN')); l.data.energy = 3.5; l.data.angle = .05; l.rotation_euler = (.70, -.62, -.35); sc.collection.objects.link(l)
cam = bpy.data.objects.new('c', bpy.data.cameras.new('c')); sc.collection.objects.link(cam); sc.camera = cam
V = {'side': ((-6, -.28, 1.12), (0, -.28, 1.12), 0, (960, 760)), 'q': ((-3.3, -4.4, 1.7), (0, -.35, 1.2), 42, (760, 760)), 'front': ((.5, -6, 1.6), (0, -.5, 1.35), 46, (640, 760)), 'back': ((2.8, 4.2, 1.9), (0, -.25, 1.1), 42, (640, 760)), 'head': ((-1.25, -2.75, 1.65), (0, -1.28, 1.50), 62, (860, 760)), 'hside': ((-2.4, -1.28, 1.45), (0, -1.28, 1.45), 80, (860, 760))}
sc.render.image_settings.file_format = 'JPEG'
for n in (V if A[3] == 'all' else A[3].split(',')):
    p, t_, lens, res = V[n]; cam.location = p; cam.rotation_euler = (Vector(t_)-Vector(p)).to_track_quat('-Z', 'Y').to_euler(); cam.data.type = 'PERSP' if lens else 'ORTHO'
    if lens: cam.data.lens = lens
    else: cam.data.ortho_scale = 3.2
    sc.render.resolution_x, sc.render.resolution_y = res; sc.render.filepath = f'{out}/{n}.jpg'; bpy.ops.render.render(write_still=True)
print('done', round(time.time()-t0, 1))
