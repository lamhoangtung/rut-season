# Stones and logs for the distance: the same shapes with a fraction of the triangles.
#   blender -b --factory-startup -P tools/props_far.py -- in.json out.json      (in.json: name, p, uv, i of every shape in assets/props.js)
# The decimation of Blender keeps the seams of the texture, so the far shape can wear the same picture.
import bpy, json, sys
src, dst = sys.argv[sys.argv.index('--') + 1:]
WANT = {'rock': 130, 'boulder': 260, 'log': 420}
out = []
for m in json.load(open(src)):
    n = len(m['p']) // 3
    V = [(m['p'][i * 3], -m['p'][i * 3 + 2], m['p'][i * 3 + 1]) for i in range(n)]
    F = [tuple(m['i'][k:k + 3]) for k in range(0, len(m['i']), 3)]
    me = bpy.data.meshes.new(m['name']); me.from_pydata(V, [], F)
    uv = me.uv_layers.new(name='uv')
    for l in me.loops: uv.data[l.index].uv = (m['uv'][l.vertex_index * 2], m['uv'][l.vertex_index * 2 + 1])
    o = bpy.data.objects.new(m['name'], me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active = o
    w = o.modifiers.new('w', 'WELD'); w.merge_threshold = 1e-3
    want = next(v for k, v in WANT.items() if m['name'].startswith(k))
    d = o.modifiers.new('d', 'DECIMATE'); d.use_collapse_triangulate = True
    box = lambda pts: [f(c[k] for c in pts) for k in range(3) for f in (min, max)]
    old = box(V); size = max(old[k * 2 + 1] - old[k * 2] for k in range(3))
    while True:  # as few triangles as keep the outline within 4 % of the size
        d.ratio = min(1, want / len(F)); bpy.context.view_layer.update()
        e = o.evaluated_get(bpy.context.evaluated_depsgraph_get()); g = e.to_mesh(); g.calc_loop_triangles()
        off = max(abs(a - b) for a, b in zip(old, box([v.co for v in g.vertices]))) / size
        if off < .04 or d.ratio >= 1: break
        want *= 1.25; e.to_mesh_clear()
    u = g.uv_layers[0].data; seen = {}; P = []; N = []; U = []; I = []
    for t in g.loop_triangles:
        if t.area < 1e-9: continue
        for li, vi in zip(t.loops, t.vertices):
            k = (vi, round(u[li].uv[0], 4), round(u[li].uv[1], 4))
            if k not in seen:
                seen[k] = len(seen); c = g.vertices[vi].co; q = g.vertices[vi].normal
                P += [c.x, c.z, -c.y]; N += [q.x, q.z, -q.y]; U += [u[li].uv[0], u[li].uv[1]]
            I.append(seen[k])
    print('FAR', m['name'], len(F), '->', len(I) // 3, 'triangles', len(seen), 'points', 'outline off by %.3f' % off)
    out.append({'name': m['name'], 'tex': m['tex'], 'p': P, 'n': N, 'uv': U, 'i': I})
json.dump(out, open(dst, 'w'))
