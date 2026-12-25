"""blender -b -P props.py -- <poly haven src dir> <assets dir>: ground scans, and rocks/logs decimated into one quantised mesh file (all CC0, Poly Haven)"""
import bpy, bmesh, sys, os, json, base64, numpy as np, OpenImageIO as oi
A = sys.argv[sys.argv.index('--')+1:]; SRC, OUT = A
def jpg(src, name, size, q):
    b = oi.ImageBuf(src); r = oi.ImageBufAlgo.resize(b, roi=oi.ROI(0, size, 0, size, 0, 1, 0, 3)); a = np.clip(r.get_pixels(oi.FLOAT)*255+.5, 0, 255).astype(np.uint8); sp = oi.ImageSpec(size, size, 3, 'uint8'); sp.attribute('Compression', f'jpeg:{q}'); sp.attribute('jpeg:subsampling', '4:2:0'); o = oi.ImageOutput.create(OUT+'/'+name); o.open(OUT+'/'+name, sp); o.write_image(np.ascontiguousarray(a)); o.close(); print('IMG', name, os.path.getsize(OUT+'/'+name)//1000, 'KB')
T = SRC+'/tex/'
for n, f in (('g_grass', 'withered_grass'), ('g_trail', 'rocky_trail'), ('g_wood', 'forrest_ground_01')):
    jpg(T+f+'_Diffuse.jpg', n+'.jpg', 1024, 80); jpg(T+f+'_Diffuse.jpg', n+'_s.jpg', 512, 80)
    if n != 'g_wood': jpg(T+f+'_nor_gl.jpg', n+'_n.jpg', 1024, 78); jpg(T+f+'_nor_gl.jpg', n+'_n_s.jpg', 512, 78)
P = dict(rock=('rock_moss_set_01', None, 900), boulder=('boulder_01', None, 2600), log=('dead_tree_trunk', None, 2600), log2=('dead_tree_trunk_02', None, 3600)); parts, blob, lo, off = [], [], None, 0
def put(a):
    global off
    b = a.tobytes(); b += b'\0'*(-len(b) % 4); at = off; blob.append(b); off += len(b); return at
for key, (d, _, tris) in P.items():
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=f'{SRC}/{d}/{d}.gltf')
    for t, s in (('diff', ''), ('nor_gl', '_n')):
        jpg(f'{SRC}/{d}/textures/{d}_{t}_1k.jpg', f'p_{key}{s}.jpg', 1024, 80); jpg(f'{SRC}/{d}/textures/{d}_{t}_1k.jpg', f'p_{key}{s}_s.jpg', 512, 80)
    for o in sorted([o for o in bpy.data.objects if o.type == 'MESH'], key=lambda o: o.name):
        me = o.data; b_ = bmesh.new(); b_.from_mesh(me); bmesh.ops.remove_doubles(b_, verts=b_.verts, dist=1e-5); b_.to_mesh(me); b_.free(); me.calc_loop_triangles(); m = o.modifiers.new('d', 'DECIMATE'); m.ratio = min(1, tris/len(me.loop_triangles)); m.use_collapse_triangulate = True; e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); me = e.to_mesh(); me.calc_loop_triangles()
        L = np.zeros(len(me.loops), int); me.loops.foreach_get('vertex_index', L); co = np.zeros(len(me.vertices)*3); me.vertices.foreach_get('co', co); co = co.reshape(-1, 3); uv = np.zeros(len(L)*2); me.uv_layers[0].data.foreach_get('uv', uv); uv = uv.reshape(-1, 2); vn = np.zeros(len(me.vertices)*3); me.vertices.foreach_get('normal', vn); vn = vn.reshape(-1, 3); tl = np.zeros(len(me.loop_triangles)*3, int); me.loop_triangles.foreach_get('loops', tl)
        p = co*np.array(o.scale); p = np.stack([p[:, 0], p[:, 2], -p[:, 1]], -1); n = np.stack([vn[:, 0], vn[:, 2], -vn[:, 1]], -1); k = np.concatenate([L[:, None], np.round(uv*4096).astype(int)], 1); _, first, inv = np.unique(k, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1); V = L[first]
        P3, N3, U2 = p[V], n[V], uv[first]; ctr = np.array([(P3[:, 0].min()+P3[:, 0].max())/2, P3[:, 1].min(), (P3[:, 2].min()+P3[:, 2].max())/2]); P3 = P3-ctr; mn, mx = P3.min(0), P3.max(0); F = inv[tl]; assert len(V) < 65535
        parts.append(dict(name=key+('' if key != 'rock' else o.name[-1]), tex='p_'+key, n=len(V), t=len(F)//3, lo=[round(float(x), 4) for x in mn], hi=[round(float(x), 4) for x in mx], p=put(np.round((P3-mn)/(mx-mn)*65535).astype(np.uint16)), nr=put(np.round(np.concatenate([N3, N3[:, :1]*0], 1)*127).astype(np.int8)), uv=put(np.round(U2.clip(0, 1)*65535).astype(np.uint16)), i=put(F.astype(np.uint16)))); print('PART', parts[-1]['name'], len(V), len(F)//3, parts[-1]['lo'], parts[-1]['hi'])
raw = b''.join(blob); open(OUT+'/props.js', 'w').write('// Rocks and fallen logs: Poly Haven scans (CC0), decimated.\nexport const META = '+json.dumps(parts)+';\nexport const DATA = "'+base64.b64encode(raw).decode()+'";\n'); print('props.js', os.path.getsize(OUT+'/props.js')//1000, 'KB')
