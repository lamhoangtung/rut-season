"""blender -b -P graze_build.py -- <arguments, see graze_field.py>
The grazing animals on the elk's skeleton: triangles, texture layout and skin weights as in build_elk.py, with everything that makes the
animal taken from <name>_shape.py. Leaves <out dir>/stage.pkl for graze_bake.py. Environment: MO=<meshoptimizer dir>"""
import sys, bpy, openvdb, json, os, subprocess, pickle
sys.path.insert(0, sys.argv[sys.argv.index('--')+1])
from graze_field import *
to_b = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); to_t = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
sc = bpy.context.scene
g = openvdb.FloatGrid(0.12); g.copyFromArray(full); v, tr, q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
v = np.asarray(v)*h+org; q = np.asarray(q)
log('high', len(v), len(q))
if outward(v, q)[1] < 0: q = q[:, ::-1]
def mesh(name, v, f):
    me = bpy.data.meshes.new(name); n = f.shape[1]
    me.vertices.add(len(v)); me.vertices.foreach_set('co', to_b(v).astype(np.float32).ravel())
    me.loops.add(f.size); me.loops.foreach_set('vertex_index', f.astype(np.int32).ravel())
    me.polygons.add(len(f)); me.polygons.foreach_set('loop_start', np.arange(0, f.size, n, dtype=np.int32))
    me.update(calc_edges=True); me.validate(); o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def weigh_uv(o, fn):
    me = o.data; n_ = len(me.polygons)*3; uv_ = np.empty(n_*2, np.float32); me.uv_layers.active.data.foreach_get('uv', uv_); uv_ = uv_.reshape(-1, 2); vi = np.empty(n_, np.int32); me.loops.foreach_get('vertex_index', vi)
    key = np.unique(np.column_stack([vi, np.round(uv_*65536).astype(np.int64)]), axis=0, return_inverse=True)[1].ravel(); par = np.arange(n_//3); own = np.full(key.max()+1, -1)
    lab = np.arange(key.max()+1); T_ = key.reshape(-1, 3)
    while True:
        m_ = lab[T_].min(1); new = lab.copy(); np.minimum.at(new, T_.ravel(), np.repeat(m_, 3)); 
        if (new == lab).all(): break
        lab = new
    isl = lab[T_[:, 0]]; c_ = np.empty(n_); me.polygons.foreach_get('center', c_); c_ = to_t(c_.reshape(-1, 3)); w_ = fn(c_); k_ = np.unique(isl, return_inverse=True)[1]; sc_ = np.bincount(k_, w_)/np.bincount(k_)
    uv_ *= np.repeat(sc_[k_], 3)[:, None]*.4; me.uv_layers.active.data.foreach_set('uv', uv_.ravel()); bpy.context.view_layer.objects.active = o; bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.select_all(action='SELECT')
    bpy.ops.uv.pack_islands(rotate=True, margin=.0025, scale=True); bpy.ops.object.mode_set(mode='OBJECT')
# ------------------------------------------------ triangles, most of them where the eye goes
tmp = OUT+'/tmp'; os.makedirs(tmp, exist_ok=True); T3 = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.uint32)
v = f32(v)
for _ in range(2): v = f32(v-grad(v, FINE)*np.clip(samp(v), -.003, .003)[:, None])      # onto the fine surface
v.tofile(tmp+'/pos.f32'); T3.tofile(tmp+'/idx.u32'); region(v).tofile(tmp+'/reg.u8'); json.dump([round(BUDGET*k) for k in A.WANT], open(tmp+'/want.json', 'w'))
print(subprocess.run(['node', a[0]+'/decimate.mjs', tmp, os.environ['MO']], capture_output=True, text=True, check=True).stdout, flush=True)
tri = np.fromfile(tmp+'/out.u32', np.uint32).reshape(-1, 3).astype(np.int64); us, inv = np.unique(tri, return_inverse=True); tri = inv.reshape(-1, 3); v = v[us]
# thinning folds a few slivers over: their corners slide along the skin to the middle of their neighbours until nothing looks inwards
e_ = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e_ = np.unique(np.sort(e_, 1), axis=0); dg = np.bincount(e_.ravel(), minlength=len(v))[:, None]
def inward(t):                                          # how much a triangle looks the way the skin does: 1 the same, below 0 folded over
    q = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); q /= np.linalg.norm(q, axis=1, keepdims=True)+1e-12; return (q*grad(f32(v[t].mean(1)), .003)).sum(1)
look = inward(tri); log('folded over', int((look < 0).sum()))
for it in range(40):
    flat = look < (.25 if it < 25 else .0)
    if not flat.any(): break
    k_ = np.unique(tri[flat]); hit = np.zeros(len(v), bool); hit[k_] = True; m_ = e_[hit[e_].any(1)]; S_ = np.zeros_like(v); np.add.at(S_, m_[:, 0], v[m_[:, 1]]); np.add.at(S_, m_[:, 1], v[m_[:, 0]]); w_ = f32(v[k_]*.4+.6*(S_/dg)[k_])
    for _ in range(2): w_ = f32(w_-grad(w_, .003)*np.clip(samp(w_), -.004, .004)[:, None])
    v = v.copy(); v[k_] = w_; near_ = hit[tri].any(1); look[near_] = inward(tri[near_])       # only the triangles round a moved corner can have changed
log('folded over', int((look < 0).sum()))
o = mesh('elk', v, tri.astype(np.int32)); log('low', len(o.data.vertices), len(o.data.polygons))
tri = np.empty(len(o.data.polygons)*3, np.int32); o.data.loops.foreach_get('vertex_index', tri); tri = tri.reshape(-1, 3).astype(np.int64)      # Blender drops a triangle that is there twice
# the walls inside mouth and nostrils lie right behind the outer skin and would land on top of it in the picture: they are unwrapped on their own
bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.context.tool_settings.mesh_select_mode = (False, False, True)
m_ = v[tri].mean(1).astype(np.float64); f_ = K.faceparts(m_, K.masks(m_)); within = (np.maximum(f_[2], f_[4]) > .35); log('triangles inside mouth and nostrils', int(within.sum()))
for part in (within, ~within):
    o.data.vertices.foreach_set('select', np.zeros(len(v), bool)); o.data.edges.foreach_set('select', np.zeros(len(o.data.edges), bool)); o.data.polygons.foreach_set('select', part)
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.uv.smart_project(angle_limit=math.radians(72), island_margin=.004, area_weight=.3, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
# both lots fill the whole square: back to one scale, so many units per metre of skin
t_ = v[tri]; w_ = np.empty(len(t_)*6, np.float32); o.data.uv_layers.active.data.foreach_get('uv', w_); w_ = w_.reshape(-1, 3, 2)
flat = np.abs(np.cross(w_[:, 1]-w_[:, 0], w_[:, 2]-w_[:, 0])); full_ = np.linalg.norm(np.cross(t_[:, 1]-t_[:, 0], t_[:, 2]-t_[:, 0]), axis=1)
for part in (within, ~within): w_[part] *= np.sqrt(full_[part].sum()/flat[part].sum())
o.data.uv_layers.active.data.foreach_set('uv', w_.ravel())
weigh_uv(o, lambda c: np.array(A.UVW)[region(c)]*np.where(E.mouth(c[:, 0], c[:, 1], c[:, 2]) < .001, .5, 1)); log('uv')
me = o.data; nv = len(me.vertices); co = np.empty(nv*3, np.float32); me.vertices.foreach_get('co', co); co = to_t(co.reshape(-1, 3))
tri = np.empty(len(me.polygons)*3, np.int32); me.loops.foreach_get('vertex_index', tri); tri = tri.reshape(-1, 3)
uv = np.empty(len(tri)*6, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
vn = grad(co, .0045)
# ------------------------------------------------ bone heat weights
arm = bpy.data.armatures.new('rig'); ao = bpy.data.objects.new('rig', arm); sc.collection.objects.link(ao)
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ao; ao.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
JO = E.JOINTS; pos = {n: np.array(JO[n][1], float) for n in names}
tails = {'hips': (0, 1.20, -.20), 'spine1': pos['spine2'], 'spine2': pos['chest'], 'chest': pos['neck1'], 'neck1': pos['neck2'], 'neck2': pos['neck3'], 'neck3': pos['head'],
         'head': E.H3(0, .44, .0), 'jaw': E.J3(0, .44, -.082), 'tail1': pos['tail2'], 'tail2': (0, 1.115, -.70)}
for S in 'LR':
    for p_, c_ in (('scap', 'hum'), ('hum', 'rad'), ('rad', 'mcar'), ('mcar', 'fpas'), ('fpas', 'fhoof'), ('fem', 'tib'), ('tib', 'mtar'), ('mtar', 'hpas'), ('hpas', 'hhoof')): tails[p_+S] = pos[c_+S]
    tails['fhoof'+S] = pos['fhoof'+S]+[0, -.04, .06]; tails['hhoof'+S] = pos['hhoof'+S]+[0, -.04, .06]
segs = {n: (pos[n], np.array(tails[n], float)) for n in tails}
extra = {'chest#a': ((0, .84, .20), (0, .84, .56)), 'spine2#a': ((0, .87, .0), (0, .84, .20)), 'spine1#a': ((0, .88, -.22), (0, .87, .0)), 'hips#a': ((0, 1.02, -.50), (0, .95, -.28)), 'neck1#a': ((0, 1.02, .66), (0, 1.12, .84)), 'neck2#a': ((0, 1.20, .90), (0, 1.31, 1.0)),
         'chest#b': ((.15, 1.12, .12), (.15, 1.12, .30)), 'chest#c': ((-.15, 1.12, .12), (-.15, 1.12, .30)), 'spine1#b': ((.13, 1.12, -.2), (.14, 1.12, -.04)), 'spine1#c': ((-.13, 1.12, -.2), (-.14, 1.12, -.04)), 'spine2#b': ((.15, 1.12, -.02), (.15, 1.12, .10)), 'spine2#c': ((-.15, 1.12, -.02), (-.15, 1.12, .10))}
extra.update({k_: v_ for k_, v_ in A.BELT.items() if '#' in k_}); segs.update({k_: tuple(np.array(q_, float) for q_ in v_) for k_, v_ in A.BELT.items() if '#' not in k_})
segs.update({k: (np.array(p_, float), np.array(q_, float)) for k, (p_, q_) in extra.items()})
for n, (p_, q_) in segs.items():
    eb = arm.edit_bones.new(n); eb.head = to_b(p_[None])[0]; eb.tail = to_b(q_[None])[0]
bpy.ops.object.mode_set(mode='OBJECT'); o.select_set(True); ao.select_set(True); bpy.context.view_layer.objects.active = ao
bpy.ops.object.parent_set(type='ARMATURE_AUTO'); log('heat')
Wt = np.zeros((nv, len(names)), np.float32); gi = {gr.index: idx[gr.name.split('#')[0]] for gr in o.vertex_groups}
for vx in me.vertices:
    for gr in vx.groups: Wt[vx.index, gi[gr.group]] += gr.weight
bad = Wt.sum(1) < 1e-3; log('unweighted', int(bad.sum()))
if bad.any():
    sg = [(idx[n.split('#')[0]], p_, q_) for n, (p_, q_) in segs.items()]; pb = co[bad]
    D = np.stack([np.linalg.norm(pb-(p_+np.clip(((pb-p_)@(q_-p_))/((q_-p_)@(q_-p_)), 0, 1)[:, None]*(q_-p_)), axis=1) for _, p_, q_ in sg], 1); k = D.argmin(1)
    Wt[np.nonzero(bad)[0], np.array([s_[0] for s_ in sg])[k]] = 1
Wt /= Wt.sum(1, keepdims=True)
edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); edges = np.unique(np.sort(edges, 1), axis=0)
deg = np.bincount(edges.ravel(), minlength=nv).astype(np.float32)
def smooth(W, it, lam):
    for _ in range(it):
        S = np.zeros_like(W); np.add.at(S, edges[:, 0], W[edges[:, 1]]); np.add.at(S, edges[:, 1], W[edges[:, 0]]); W = W+(S/deg[:, None]-W)*lam
    return W
y, z, x = co[:, 1], co[:, 2], co[:, 0]; uu, vv = K.headcoords(co)
torso = K.ss(.62, .80, y)*(1-K.ss(-.05, .05, uu)*onhead(co)); lam = (.12+.48*torso)[:, None]
Wt = smooth(Wt, 14, lam)
# brisket, belly and groin hang lower than elbow and stifle, so the heat solver hands them to the legs. They belong to the trunk:
# lower leg joints hold nothing outside their own limb, upper ones let go towards the midline, and no leg reaches across it
LIMB = {'f': lambda y_: (np.interp(y_, [.45, .80], [.124, .150]), np.interp(y_, [.45, .80], [.505, .480]), np.interp(y_, [.48, .60], [.20, .076]), np.interp(y_, [.48, .60], [.25, .118])),
        'h': lambda y_: (np.interp(y_, [.45, .80], [.130, .160]), np.interp(y_, [.50, .80], [-.57, -.385]), np.interp(y_, [.54, .66], [.20, .092]), np.interp(y_, [.54, .66], [.26, .215]))}
def limb(k, wide): cx, cz, wx, wz = LIMB[k](y); wide = wide*(getattr(A, 'WIDE', 1) if k == 'f' else 1); return K.ss(wide, 1.0, np.hypot((np.abs(x)-cx)/wx, (z-cz)/wz))          # 1 inside the leg, 0 on the trunk
ax = np.array([-.42, -.20, .05, .30, .62]); hat = np.stack([np.interp(z, ax, np.eye(5)[i]) for i in range(5)], 1); trunkj = [idx[n] for n in ('hips', 'spine1', 'spine2', 'chest', 'neck1')]
def strip(w_low, w_up):
    for S, sg_ in (('L', 1), ('R', -1)):
        for k, lowj, upj in (('f', ('rad', 'mcar', 'fpas', 'fhoof'), ('hum', 'scap')), ('h', ('tib', 'mtar', 'hpas', 'hhoof'), ('fem',))):
            out = 1-limb(k, w_low); over = K.ss(.085, .015, x*sg_)*K.ss(1.05, .85, y); far = (x*sg_ < -.004)
            for jn, w in [(q_, np.maximum(out, far)) for q_ in lowj]+[(q_, np.maximum(over*w_up, far*K.ss(1.25, 1.05, y))) for q_ in upj]:
                g_ = Wt[:, idx[jn+S]]*w; Wt[:, idx[jn+S]] -= g_
                for i, t_ in enumerate(trunkj): Wt[:, t_] += g_*hat[:, i]
strip(1.55, 1); Wt = smooth(Wt, 10, lam); strip(1.75, 1)
# the skull is rigid. The jaw carries the lower lip; behind the corner of the mouth the cheek shares the turn evenly between the two jaws
sk = K.ss(-.055, .045, uu)*onhead(co)*K.skull(uu, vv); cu, cv = E.unJ(uu, vv)
rho = np.hypot(uu-E.JH[0], vv-E.JH[1]); ang = np.arctan2(vv-E.JH[1], uu-E.JH[0]); f_ = (np.arctan2(E.lipline(rho+E.JH[0])-E.JH[1], rho)-ang)/E.CLOSE       # 0 on the upper lip, 1 on the lower
m_ = np.interp(rho, [.05, .16, .235, .290, E.CORNER, E.CORNER+.012], [1.6, .95, .55, .22, .0, -.30]); t_ = np.clip((f_+m_)/(1+2*m_), 0, 1); jw = t_*t_*(3-2*t_)*K.ss(.015, .11, uu-.55*np.minimum(vv+.055, 0)*(vv < -.055))
hw = np.zeros_like(Wt); hw[:, idx['head']] = 1-jw; hw[:, idx['jaw']] = jw
def give(W, frm, to, w):
    """hand the share w of joint frm to joint to"""
    k = W[:, idx[frm]]*w; W[:, idx[frm]] -= k; W[:, idx[to]] += k
upl = K.ss(.378, .420, uu)*K.ss(.022, -.020, vv+.35*np.maximum(uu-.47, 0))
for S, sg_ in (('L', 1), ('R', -1)): give(hw, 'head', 'lipU'+S, .90*upl*K.ss(-.016, .022, x*sg_)/(1 if sg_ > 0 else np.maximum(1-.90*upl*K.ss(-.016, .022, x), .1)))
give(hw, 'jaw', 'lipD', .92*K.ss(.385, .430, cu)*K.ss(-.118, -.080, cv))
for S, sg_ in (('L', 1), ('R', -1)):
    p_ = np.array(E.H3(sg_*.0470, .4690, .0270)); d_ = np.linalg.norm((co-p_)*[1, 1, 1], axis=1); w = .92*np.exp(-(d_/.0190)**2)*K.ss(.012, .030, x*sg_)
    for q_ in ('head', 'lipU'+S): give(hw, q_, 'nos'+S, w)
Wt = Wt*(1-sk[:, None])+hw*sk[:, None]
# ------------------------------------------------ legs: from the elbow and the knee cap down the bones share by distance along the limb,
# with a joint in between that turns half as far, so that a folded knee keeps its corner
def unit(q_): return q_/np.linalg.norm(q_)
def chain(S, sg_, top, js, halves, widths, tilt, rng, near_z, which):
    """js: joints from top to hoof; halves: helper joint at js[i+1]; tilt: own direction of the dividing plane where the bisector is wrong"""
    side = (np.sign(x) == sg_)*(np.abs(z-near_z(y)) < .26); m = K.ss(rng[0], rng[1], y)*side*limb(which, 1.75); W = np.zeros_like(Wt); left = np.ones(nv)
    for i in range(len(js)-1):
        a_, b_, c_ = pos[js[i]+S], pos[js[i+1]+S], (pos[js[i+2]+S] if i+2 < len(js) else pos[js[i+1]+S]+np.array([0, -.04, .05]))
        n_ = unit(np.array([0, *tilt[js[i+1]]], float)) if js[i+1] in tilt else unit(unit(b_-a_)+unit(c_-b_)); n_[0] = 0; d_ = (co-b_)@unit(n_); w = widths[i]; t = np.clip((d_+w)/(2*w), 0, 1)
        hj = halves[i]; pr, hf, ds = ((1-t)**2, 2*t*(1-t), t**2) if hj else (1-t*t*(3-2*t), 0*t, t*t*(3-2*t))
        W[:, idx[js[i]+S]] += left*pr
        if hj: W[:, idx[hj+S]] += left*hf
        left = left*ds
    W[:, idx[js[-1]+S]] += left; return m, W
for S, sg_ in (('L', 1), ('R', -1)):
    for m, W in (chain(S, sg_, 'hum', ['hum', 'rad', 'mcar', 'fpas', 'fhoof'], ['elb', 'knee', 'ffet', None], [.085, .046, .030, .013], {'rad': (-.80, -.60)}, (.84, .72), lambda y_: .52+0*y_, 'f'),
                 chain(S, sg_, 'fem', ['fem', 'tib', 'mtar', 'hpas', 'hhoof'], ['sti', 'hock', 'hfet', None], [.110, .046, .030, .013], {'mtar': (-.53, -.85)}, (.80, .66), lambda y_: -.50+.16*K.ss(.55, .80, y_), 'h')):
        Wt = Wt*(1-m[:, None])+W*m[:, None]
# flesh that can move on its own: triceps, haunch, larynx
for S, sg_ in (('L', 1), ('R', -1)):
    for n_, c_, r_, k_ in (('tri', (.185, .985, .440), (.12, .17, .13), .5), ('glu', (.175, 1.09, -.500), (.12, .20, .15), .5)):
        d_ = (co-np.array([sg_*c_[0], c_[1], c_[2]]))/np.array(r_); w = k_*np.exp(-1.6*(d_*d_).sum(1))*K.ss(.02, .09, x*sg_); Wt = Wt*(1-w[:, None]); Wt[:, idx[n_+S]] += w
s_n, t_n = K.neckcoords(co)
w = .62*np.exp(-(((co-np.array(getattr(A, 'THROAT', (0, 1.262, 1.115))))/np.array([.085, .080, .080]))**2).sum(1)); Wt = Wt*(1-w[:, None]); Wt[:, idx['throat']] += w
mn = .55*K.ss(-.08, -.24, t_n)*K.ss(.10, .30, s_n)*K.ss(.95, .70, s_n)*(y > getattr(A, 'MANE', .8)); bl = .45*K.ss(.95, .78, y)*K.ss(-.34, -.18, z)*K.ss(.34, .15, z)*K.ss(.24, .16, np.abs(x))
for w, n in ((mn, 'mane'), (bl, 'belly')): Wt = Wt*(1-w[:, None]); Wt[:, idx[n]] += w
Wt[Wt < .004] = 0; log('weights')
# ------------------------------------------------ horns and ears share a picture of their own
def horn(s_):
    D_, lo_ = hornfield(s_); g_ = openvdb.FloatGrid(.05); g_.copyFromArray(D_); v_, _t, q_ = g_.convertToPolygons(isovalue=0., adaptivity=0.); v_ = np.asarray(v_)*ah+lo_; q_ = np.asarray(q_)
    if outward(v_, q_)[1] < 0: q_ = q_[:, ::-1]
    ob = mesh('horn', v_, q_); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ob; ob.select_set(True); d_ = ob.modifiers.new('d', 'DECIMATE'); d_.ratio = A.HORN['tris']/(2*len(q_)); bpy.ops.object.modifier_apply(modifier='d')
    m_ = ob.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); me_ = ob.data; c_ = np.empty(len(me_.vertices)*3, np.float32); me_.vertices.foreach_get('co', c_); c_ = to_t(c_.reshape(-1, 3)); t_ = np.empty(len(me_.polygons)*3, np.int32); me_.loops.foreach_get('vertex_index', t_)
    return c_, t_.reshape(-1, 3), D_, lo_
AN = {k: horn(k) for k in (1, -1)}
for k in (1, -1): log('horn', len(AN[k][0]), len(AN[k][1]))
sgn = {0: 1, 1: -1}; ex = []
for k, s_ in enumerate((1, -1)):
    c_, t_, D_, lo_ = AN[s_]; c2 = c_.copy(); n_ = grad(f32(c_), ah*1.3, D_, lo_, ah); c2[:, 0] *= s_; n_[:, 0] *= s_; ex.append(rigid('antlers', 'head', c2, t_ if s_ > 0 else t_[:, ::-1], (110, 90, 78), n_))
ex += ear; XJ = join('x', ex); xo = mesh('extras', XJ['p'], XJ['i'].astype(np.int32)); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = xo; xo.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(75), island_margin=.004, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
nf = [len(x_['i']) for x_ in ex]; fo = np.cumsum([0]+nf); n_ant = fo[2]; xme = xo.data; assert len(xme.polygons) == fo[-1], (len(xme.polygons), fo[-1]); xt = np.empty(fo[-1]*3, np.int32); xme.loops.foreach_get('vertex_index', xt); assert (xt.reshape(-1, 3) == XJ['i']).all()
weigh_uv(xo, lambda c: A.HORN.get('uv', 1)+0*c[:, 0]); xuv = np.empty(fo[-1]*6, np.float32); xme.uv_layers.active.data.foreach_get('uv', xuv); xuv = xuv.reshape(-1, 3, 2)
pickle.dump(dict(co=co, vn=vn, tri=tri, uv=uv, Wt=Wt, XJ=XJ, xuv=xuv, fo=fo, n_ant=n_ant, names=names), open(OUT+'/stage.pkl', 'wb')); log('packed for the bake')
