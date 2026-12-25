"""blender -b -P build_elk.py -- <tools dir> <out dir> <voxel> <scale of the triangle budget> <texsize>
Environment: CACHE=<dir> keeps the baked antlers and ears between runs, MO=<meshoptimizer dir>, FINE=<voxel of head and legs>,
KEEPTEX=1 leaves the body textures out, for a quick look at shape and weights, HEAD=1 paints only the head"""
import sys, bpy, numpy as np, time, math, json, base64, os, subprocess, pickle, hashlib
a = sys.argv[sys.argv.index('--')+1:]; sys.path.insert(0, a[0]); OUT = a[1]; h = float(a[2]); BUDGET = float(a[3]); TEX = int(a[4])
import elk_sdf as E, elk_paint as K, openvdb, ctypes as ct
from concurrent.futures import ThreadPoolExecutor
CL = ct.CDLL(a[0]+'/strands.so'); f32 = lambda x: np.ascontiguousarray(x, np.float32); ptr = lambda x: x.ctypes.data_as(ct.c_void_p); fl_ = ct.c_float; i64 = ct.c_int64
def c_strands(p, n, d, L, w, cell, seed): o_ = np.empty((len(p), 5), np.float32); q_ = [f32(x) for x in (p, n, d, L, w)]; CL.strands(i64(len(p)), *map(ptr, q_), fl_(cell), ct.c_uint32(seed), ptr(o_)); return o_
def c_lic(p, d, fr, span, taps, seed): o_ = np.empty(len(p), np.float32); q_ = [f32(x) for x in (p, d)]; CL.lic(i64(len(p)), *map(ptr, q_), fl_(fr), fl_(span), taps, ct.c_uint32(seed), ptr(o_)); return o_
def c_fbm(p, fr, o__, seed): o_ = np.empty(len(p), np.float32); q_ = f32(p); CL.fbm(i64(len(p)), ptr(q_), fl_(fr), o__, ct.c_uint32(seed), ptr(o_)); return o_
def c_cells(p, fr, seed): o_ = np.empty((len(p), 2), np.float32); q_ = f32(p); CL.cells(i64(len(p)), ptr(q_), fl_(fr), ct.c_uint32(seed), ptr(o_)); return o_
T0 = time.time(); log = lambda *s: print(f'[{time.time()-T0:5.1f}s]', *s, flush=True)
to_b = lambda v: np.stack([v[:, 0], -v[:, 2], v[:, 1]], 1); to_t = lambda v: np.stack([v[:, 0], v[:, 2], -v[:, 1]], 1)
for x in list(bpy.data.objects): bpy.data.objects.remove(x)
sc = bpy.context.scene
# ------------------------------------------------ the sculpt: a coarse field for the shape, fine ones where the detail is
F = E.bull(h, log); full = np.ascontiguousarray(np.concatenate([F.d[:0:-1], F.d], 0).astype(np.float32)); org = np.array([-(F.n[0]-1)*h, F.lo[1], F.lo[2]])
FINE = float(os.environ.get('FINE', .002))
def fine_field(b): q = E.bull(FINE, lambda *s: None, lo=b[0], hi=b[1]); return np.ascontiguousarray(q.d.astype(np.float32)), q.lo, np.array(b[0], float), q.lo+(q.n-1)*FINE
with ThreadPoolExecutor(3) as ex: FF = list(ex.map(fine_field, E.FINE_BOXES))
log('fine', [q[0].shape for q in FF])
g = openvdb.FloatGrid(0.12); g.copyFromArray(full); v, tr, q = g.convertToPolygons(isovalue=0.0, adaptivity=0.0)
v = np.asarray(v)*h+org; q = np.asarray(q)
log('high', len(v), len(q))
def outward(P_, I):
    a_, b_, c_ = P_[I[:, 0]], P_[I[:, 1]], P_[I[:, 2]]; m_ = P_.mean(0); vol = float(np.einsum('ij,ij->i', a_-m_, np.cross(b_-m_, c_-m_)).sum())/6
    return (I if vol > 0 else I[:, ::-1]), vol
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
# ------------------------------------------------ field sampling
def csamp(p, F, o, org_, h_):
    r = np.empty(len(p), np.float32); q_ = f32(p); g_ = f32(org_); CL.sampf(i64(len(p)), ptr(q_), ptr(F), *F.shape, ptr(g_), fl_(h_), *map(fl_, o), ptr(r)); return r
def samp(p, F=None, o=(0, 0, 0), org_=None, h_=None):
    if F is not None: return csamp(p, F, o, org_, h_)
    r = csamp(p, full, o, org, h); q = p+np.array(o, np.float32); q[:, 0] = np.abs(q[:, 0])
    for D_, l0, lo_, hi_ in FF:                           # the fine field takes over a centimetre inside its box; x = 0 is not a border
        e = np.minimum(q-lo_, hi_-q); e[:, 0] = np.where(lo_[0] <= 0, hi_[0]-q[:, 0], e[:, 0]); w = np.clip((e.min(1)-.004)/.010, 0, 1); k = np.nonzero(w > 0)[0]
        if len(k): r[k] += (csamp(q[k], D_, (0, 0, 0), l0, FINE)-r[k])*w[k].astype(np.float32)
    return r
def grad(p, e, F=None, org_=None, h_=None):
    n = np.stack([samp(p, F, tuple(np.eye(3)[k]*e), org_, h_)-samp(p, F, tuple(-np.eye(3)[k]*e), org_, h_) for k in range(3)], 1); return n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-9)
# ------------------------------------------------ triangles, most of them where the eye goes
def region(p):
    """0 trunk and neck, 1 forearm to fetlock, 2 gaskin to fetlock, 3 head, 4 feet, 5 muzzle and mouth, 6 the creases where legs leave the trunk"""
    u, vv = K.headcoords(p); y, z = p[:, 1], p[:, 2]; r = np.zeros(len(p), np.uint8)
    r[(y < .74) & (z > .22)] = 1; r[(y < .80) & (z <= .10) & (np.abs(p[:, 0]) > .02) & (y < .62+.35*np.clip(-z-.20, 0, .5))] = 2; r[y < .165] = 4
    ax_ = np.abs(p[:, 0]); r[(y > .66) & (y < .92) & (z > .02) & (z < .86)] = 6; r[(y > .68) & (y < .93) & (z < -.10) & (z > -.64) & (ax_ < .18)] = 6
    hd = (u > .0)*(y > 1.05)*(K.skull(u, vv) > .5); r[hd & (u <= .335)] = 3; r[hd & (u > .335)] = 5; return r
tmp = OUT+'/tmp'; os.makedirs(tmp, exist_ok=True); T3 = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.uint32)
v = f32(v)
for _ in range(2): v = f32(v-grad(v, FINE)*np.clip(samp(v), -.003, .003)[:, None])      # onto the fine surface
v.tofile(tmp+'/pos.f32'); T3.tofile(tmp+'/idx.u32'); region(v).tofile(tmp+'/reg.u8'); json.dump([round(BUDGET*k) for k in (11600, 5000, 5200, 6500, 5600, 9200, 5700)], open(tmp+'/want.json', 'w'))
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
weigh_uv(o, lambda c: np.array([.82, 1.40, 1.30, 1.95, 1.65, 2.65, .95])[region(c)]*np.where(E.mouth(c[:, 0], c[:, 1], c[:, 2]) < .001, .5, 1)); log('uv')
me = o.data; nv = len(me.vertices); co = np.empty(nv*3, np.float32); me.vertices.foreach_get('co', co); co = to_t(co.reshape(-1, 3))
tri = np.empty(len(me.polygons)*3, np.int32); me.loops.foreach_get('vertex_index', tri); tri = tri.reshape(-1, 3)
uv = np.empty(len(tri)*6, np.float32); me.uv_layers.active.data.foreach_get('uv', uv); uv = uv.reshape(-1, 3, 2)
vn = grad(co, .0045)
# ------------------------------------------------ bone heat weights
arm = bpy.data.armatures.new('rig'); ao = bpy.data.objects.new('rig', arm); sc.collection.objects.link(ao)
bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ao; ao.select_set(True); bpy.ops.object.mode_set(mode='EDIT')
JO = E.JOINTS; names = list(JO); idx = {n: i for i, n in enumerate(names)}; pos = {n: np.array(JO[n][1], float) for n in names}
tails = {'hips': (0, 1.20, -.20), 'spine1': pos['spine2'], 'spine2': pos['chest'], 'chest': pos['neck1'], 'neck1': pos['neck2'], 'neck2': pos['neck3'], 'neck3': pos['head'],
         'head': E.H3(0, .44, .0), 'jaw': E.J3(0, .44, -.082), 'tail1': pos['tail2'], 'tail2': (0, 1.115, -.70)}
for S in 'LR':
    for p_, c_ in (('scap', 'hum'), ('hum', 'rad'), ('rad', 'mcar'), ('mcar', 'fpas'), ('fpas', 'fhoof'), ('fem', 'tib'), ('tib', 'mtar'), ('mtar', 'hpas'), ('hpas', 'hhoof')): tails[p_+S] = pos[c_+S]
    tails['fhoof'+S] = pos['fhoof'+S]+[0, -.04, .06]; tails['hhoof'+S] = pos['hhoof'+S]+[0, -.04, .06]
segs = {n: (pos[n], np.array(tails[n], float)) for n in tails}
extra = {'chest#a': ((0, .84, .20), (0, .84, .56)), 'spine2#a': ((0, .87, .0), (0, .84, .20)), 'spine1#a': ((0, .88, -.22), (0, .87, .0)), 'hips#a': ((0, 1.02, -.50), (0, .95, -.28)), 'neck1#a': ((0, 1.02, .66), (0, 1.12, .84)), 'neck2#a': ((0, 1.20, .90), (0, 1.31, 1.0)),
         'chest#b': ((.15, 1.12, .12), (.15, 1.12, .30)), 'chest#c': ((-.15, 1.12, .12), (-.15, 1.12, .30)), 'spine1#b': ((.13, 1.12, -.2), (.14, 1.12, -.04)), 'spine1#c': ((-.13, 1.12, -.2), (-.14, 1.12, -.04)), 'spine2#b': ((.15, 1.12, -.02), (.15, 1.12, .10)), 'spine2#c': ((-.15, 1.12, -.02), (-.15, 1.12, .10))}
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
torso = K.ss(.62, .80, y)*(1-K.ss(-.05, .05, uu)*(y > 1.05)); lam = (.12+.48*torso)[:, None]
Wt = smooth(Wt, 14, lam)
# brisket, belly and groin hang lower than elbow and stifle, so the heat solver hands them to the legs. They belong to the trunk:
# lower leg joints hold nothing outside their own limb, upper ones let go towards the midline, and no leg reaches across it
LIMB = {'f': lambda y_: (np.interp(y_, [.45, .80], [.124, .150]), np.interp(y_, [.45, .80], [.505, .480]), np.interp(y_, [.48, .60], [.20, .076]), np.interp(y_, [.48, .60], [.25, .118])),
        'h': lambda y_: (np.interp(y_, [.45, .80], [.130, .160]), np.interp(y_, [.50, .80], [-.57, -.385]), np.interp(y_, [.54, .66], [.20, .092]), np.interp(y_, [.54, .66], [.26, .215]))}
def limb(k, wide): cx, cz, wx, wz = LIMB[k](y); return K.ss(wide, 1.0, np.hypot((np.abs(x)-cx)/wx, (z-cz)/wz))          # 1 inside the leg, 0 on the trunk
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
sk = K.ss(-.055, .045, uu)*(y > 1.10)*K.skull(uu, vv); cu, cv = E.unJ(uu, vv)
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
w = .62*np.exp(-(((co-np.array([0, 1.262, 1.115]))/np.array([.085, .080, .080]))**2).sum(1)); Wt = Wt*(1-w[:, None]); Wt[:, idx['throat']] += w
mn = .55*K.ss(-.08, -.24, t_n)*K.ss(.10, .30, s_n)*K.ss(.95, .70, s_n)*(y > .8); bl = .45*K.ss(.95, .78, y)*K.ss(-.34, -.18, z)*K.ss(.34, .15, z)*K.ss(.24, .16, np.abs(x))
for w, n in ((mn, 'mane'), (bl, 'belly')): Wt = Wt*(1-w[:, None]); Wt[:, idx[n]] += w
Wt[Wt < .004] = 0; log('weights')
def top4(W):
    k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1); w = w/w.sum(1, keepdims=True); return k.astype(np.uint8), w
# ------------------------------------------------ textures straight from the field
def bake(S, name, co, vn, tri, uv, shade, fill, q, only_colour=False):
    face = np.full(S*S, -1, np.int32); bary = np.zeros((S*S, 3), np.float32); cov = np.full(S*S, -1e9, np.float32); U_ = f32(uv.reshape(-1, 6)); CL.raster(i64(len(tri)), ptr(U_), S, fl_(5.), ptr(face), ptr(bary), ptr(cov)); ii = np.nonzero(face >= 0)[0]; ii = ii[np.isin(region(co[tri].mean(1)), (3, 5))[face[ii]]] if os.environ.get('HEAD') else ii; log(name, 'coverage', round(len(np.nonzero(cov == 0)[0])/S/S, 3))
    e1, e2 = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]; det = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); P1, P2 = co[tri[:, 1]]-co[tri[:, 0]], co[tri[:, 2]]-co[tri[:, 0]]
    tg = (P1*e2[:, 1:]-P2*e1[:, 1:])/det[:, None]; bt = (P2*e1[:, :1]-P1*e2[:, :1])/det[:, None]
    C8 = np.empty((S*S, 3), np.uint8); C8[:] = fill; N8 = np.empty((S*S, 3), np.uint8); N8[:] = (128, 128, 128)
    log(name, 'mm per texel', round(1000*float(np.median(np.linalg.norm(tg, axis=1)))/S, 2))
    def work(k):
        j = ii[k:k+500000]; f = face[j]; B = bary[j]; vs = tri[f]; In = np.maximum(B, 0); In /= In.sum(1, keepdims=True)+1e-9
        # the gutter round an island goes on a few millimetres past its edge and no further: on a sliver it would end up elsewhere on the animal
        out = np.linalg.norm(np.einsum('ij,ijk->ik', B-In, co[vs]), axis=1); B = In+(B-In)*np.minimum(1, .003/(out+1e-9))[:, None]
        p = np.einsum('ij,ijk->ik', B, co[vs]); n = np.einsum('ij,ijk->ik', B, vn[vs]); n /= np.linalg.norm(n, axis=1, keepdims=True)+1e-9
        T = tg[f]; T = T-n*(T*n).sum(1, keepdims=True); T /= np.linalg.norm(T, axis=1, keepdims=True)+1e-9; Bt = np.cross(n, T); Bt *= np.sign((Bt*bt[f]).sum(1, keepdims=True)); col, gb, hgt = shade(p.astype(np.float32), n, f); C8[j] = np.clip(col, 0, 255)
        q_ = np.stack([(gb*T).sum(1), (gb*Bt).sum(1), (gb*n).sum(1)], 1); q_[:, 2] = np.maximum(q_[:, 2], .25); q_ /= np.linalg.norm(q_, axis=1, keepdims=True); N8[j] = np.clip(np.stack([q_[:, 0]*127.5+127.5, q_[:, 1]*127.5+127.5, hgt*255], 1), 0, 255)
    for k in range(0, len(ii), 500000): work(k)
    import OpenImageIO as oi
    def half(A): return A.reshape(S//2, 2, S//2, 2, 3).astype(np.float32).mean((1, 3))
    def write(A, fn, q_, sub):
        n_ = A.shape[0]; o_ = oi.ImageOutput.create(fn); sp = oi.ImageSpec(n_, n_, 3, 'uint8'); sp.attribute('Compression', ('webp:' if fn.endswith('webp') else 'jpeg:')+str(q_)); sp.attribute('jpeg:subsampling', sub); o_.open(fn, sp); o_.write_image(np.ascontiguousarray(A[::-1])); o_.close(); log(fn.split('/')[-1], n_, os.path.getsize(fn)//1000, 'KB')
    C8 = C8.reshape(S, S, 3); c2 = np.round(half(C8)).astype(np.uint8)
    if only_colour: write(C8, f'{OUT}/{name}_color.jpg', q, '4:2:0'); write(c2, f'{OUT}/{name}_color_s.jpg', q+4, '4:2:0'); return
    N8 = N8.reshape(S, S, 3); n2 = np.round(half(N8)).astype(np.uint8)
    write(C8, f'{OUT}/{name}_color.jpg', q, '4:2:0'); write(c2, f'{OUT}/{name}_color_s.jpg', q+4, '4:2:0'); write(n2, f'{OUT}/{name}_normal.jpg', q+2, '4:4:4'); write(np.round(n2.reshape(S//4, 2, S//4, 2, 3).astype(np.float32).mean((1, 3))).astype(np.uint8), f'{OUT}/{name}_normal_s.jpg', q+4, '4:4:4')
def furpaint(root, p, n, d, L, seed, contrast, base=None, skin=None):
    # two coats: broad guard-hair locks over a fine undercoat
    A_ = c_strands(p, n, d, L*1.15, .0006+.030*np.minimum(L, .030), .0045, seed); B_ = c_strands(p, n, d, np.minimum(L*.62, .022)+.002, .00055+.010*L, .0024, seed+7)
    top = np.where((A_[:, 3] > .42)[:, None], A_*1, B_*np.array([1, 1, 1, .72, 1], np.float32)); al = np.where(A_[:, 3] > .42, A_[:, 0]*L*1.15, B_[:, 0]*(np.minimum(L*.62, .022)+.002)); al = np.where(top[:, 0] < 0, 0, al)
    col = root(p-d*al[:, None]); bare = top[:, 0] < 0; f_ = (.82+.36*top[:, 1])*(.76+.38*top[:, 4])*(.84+.21*np.sqrt(np.clip(1-top[:, 2]**2, 0, 1)))*(.80+.30*np.clip(top[:, 3], 0, 1)); f_ = np.where(bare, .66, f_/.86); on = (L > .0012)
    ft = 1+(f_-1)*contrast*on; warm = (top[:, 1]-.5)*on*.035*contrast; col = col*ft[:, None]*np.stack([1+warm, np.ones_like(warm), 1-warm], 1)
    T_ = np.cross(n, d); g_ = n+(T_*(top[:, 2]*.55*(~bare))[:, None]-d*((.30-.45*top[:, 4])*(~bare))[:, None])*(on*contrast)[:, None]*.9
    return col, g_, np.where(bare | ~on, 0, np.clip(top[:, 3], 0, 1)), on
def locks(p, n, d, w):
    """long hair hangs in locks: each comes to a point, has a lean of its own and lies over the ones below it. Gives the direction of the
    hair, which follows its lock, and how light the lock is and how far its face is tilted at every point"""
    T_ = f32(np.cross(n, d)); L_ = f32(.050+.030*w); W_ = f32(np.full(len(p), .0062)); e = .0011; at = lambda q: c_strands(f32(q), n, d, L_, W_, .0125, 91)
    m = at(p); a_, b_, c_, g_ = at(p+d*e), at(p-d*e), at(p+T_*e), at(p-T_*e); same = lambda u, v: (u[:, 1] == m[:, 1]) & (v[:, 1] == m[:, 1]) & (m[:, 0] >= 0)
    ok = same(a_, b_) & same(c_, g_); gx = c_[:, 2]-g_[:, 2]; lean = np.where(ok & (gx > 1e-3), -(a_[:, 2]-b_[:, 2])/np.maximum(gx, 1e-3), 0); lean = np.clip(lean, -.75, .75)
    s_, t_ = m[:, 2], m[:, 4]; light = (.72+.34*np.sqrt(np.clip(1-s_*s_, 0, 1)))*(.74+.42*t_)*(.86+.28*m[:, 1]); light = np.where(m[:, 0] < 0, .60, light)/.92
    return d+T_*(lean*w)[:, None], 1+(light-1)*w, T_*(s_*w*.42)[:, None]
def body_shade(p, n, f):
    for _ in range(2): p = p-grad(p, FINE)*np.clip(samp(p), -.004, .004)[:, None]
    gn = grad(p, FINE*1.1); L, d = K.fur(p.astype(np.float64), gn); w_ = np.stack([c_fbm(p, 9, 3, 50+k)-.5 for k in range(3)], 1)*(.42*ss_(.012, .03, L)*(1-.8*ss_(.030, .042, L)))[:, None]; d = d+w_; d -= gn*(d*gn).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; p = f32(p); d = f32(d)
    hang = ss_(.021, .036, L); k_ = np.nonzero(hang > .02)[0]; light = np.ones(len(p)); tilt = np.zeros_like(gn)
    if len(k_): d_, light[k_], tilt[k_] = locks(p[k_], f32(gn[k_]), d[k_], hang[k_]); d_ -= gn[k_]*(d_*gn[k_]).sum(1, keepdims=True); d[k_] = d_/(np.linalg.norm(d_, axis=1, keepdims=True)+1e-6)
    def par(fn, q):
        with ThreadPoolExecutor(8) as ex: return list(ex.map(lambda k: fn(q[k].astype(np.float64)), np.array_split(np.arange(len(q)), 8)))
    root = lambda q: np.concatenate([x_[0] for x_ in par(K.colour, q)])
    def bits(q): _c, m, ins = K.colour(q); return np.stack([*K.faceparts(q, m)[:4], ins, m['horn'], K.hornparts(q)[1]], 1)
    pad, rim, hole, lip, ins, horn, down = np.concatenate(par(bits, p)).T; y = p[:, 1]; limb = K.ss(.80, .55, y)*(1-horn); hu_, hv_ = K.headcoords(p); face_ = K.ss(-.04, .08, hu_)*(y > 1.05)*K.skull(hu_, hv_)*(1-np.maximum.reduce([pad, rim, hole, lip, ins]))
    col, gb, hg, on = furpaint(root, p, gn, d, L, 3, np.where(L > .035, 1.0, .62+.18*limb+.38*face_)); limb = np.maximum(limb, .62*face_); col = col*light[:, None]; gb = gb+tilt
    rel_ = E.relief(p); col = col*(1+np.where(rel_ > 0, .30*rel_, .34*rel_)*(1-hang))[:, None]      # hair stands denser and darker in a hollow, and the sun bleaches what sticks out
    # short coat of the legs and the face: streaks that run with the hair, and a sheen that breaks along them
    k_ = np.nonzero(limb > .01)[0]
    if len(k_):
        S_ = c_lic(p[k_], d[k_], 420, .030, 14, 41)*.55+c_lic(p[k_], d[k_], 1000, .016, 10, 42)*.45-.5; col[k_] *= (1+limb[k_]*np.clip(S_*2.6, -.38, .46))[:, None]; X_ = f32(np.cross(gn[k_], d[k_])); e_ = .0006
        gb[k_] -= X_*((c_lic(f32(p[k_]+X_*e_), d[k_], 420, .030, 14, 41)-c_lic(f32(p[k_]-X_*e_), d[k_], 420, .030, 14, 41))*limb[k_]*1.5)[:, None]
    occ = 0
    for r, w__ in ((.006, .5), (.012, .7), (.03, .8), (.07, .6), (.14, .45)): occ = occ+w__*np.clip((r-samp(p+gn*r))/r, 0, 1)
    ao = np.clip(1-.36*occ, .20, 1)
    E3 = np.eye(3, dtype=np.float32); peb = c_fbm(p, 420, 2, 9)
    def bump(fn, e): return np.stack([fn(p+E3[k]*e)-fn(p-E3[k]*e) for k in range(3)], 1)
    # leather of the nose: small flat pebbles with creases between them
    leather = lambda q: ss_(.0, .30, c_cells(q, 290, 5)[:, 0])*.75+ss_(.0, .5, c_cells(q, 720, 6)[:, 0])*.25
    wet = np.maximum(pad, np.maximum(rim, lip)*.8); lea = leather(p); col = col*(1+wet*((lea-.8)*.70+(peb-.5)*.34))[:, None]; gb = gb-bump(leather, .0005)*(wet*.34+pad*.30)[:, None]
    fine = lambda q: c_fbm(q, 300, 2, 12); gb = gb-bump(fine, .0006)*(horn*.35+ins*.35)[:, None]
    # growth rings of the hoof
    rings = lambda q: np.sin((K.hornparts(q.astype(np.float64))[1]*1250+6*K.fbm(q.astype(np.float64)*26))).astype(np.float32)
    k_ = np.nonzero(horn > .01)[0]
    if len(k_): q_ = p[k_]; gb[k_] -= np.stack([rings(q_+E3[k]*.0004)-rings(q_-E3[k]*.0004) for k in range(3)], 1)*(horn[k_]*.13)[:, None]
    # ridges across the palate
    u_, v_ = K.headcoords(p); rug = lambda q: np.sin((K.headcoords(q)[0]+2.2*q[:, 0]**2/.03)*2*np.pi/.0125).astype(np.float32); pal = ins*(v_ > E.lipline(u_)+.004)*ss_(.45, .43, u_)
    col = col*(1+pal*.16*rug(p))[:, None]; gb = gb-bump(rug, .0008)*(pal*.42)[:, None]
    return col*(.36+.64*ao)[:, None], gb, hg
ss_ = K.ss
def calf_shade(p, n, f):
    """the calf shares the layout and the relief of the bull; only its colours are its own"""
    for _ in range(2): p = p-grad(p, FINE)*np.clip(samp(p), -.004, .004)[:, None]
    gn = grad(p, FINE*1.1); L, d = K.fur(p.astype(np.float64), gn); L = np.minimum(L, .020); w_ = np.stack([c_fbm(p, 9, 3, 50+k)-.5 for k in range(3)], 1)*.4; d = d+w_; d -= gn*(d*gn).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; p = f32(p); d = f32(d)
    def root(q):
        with ThreadPoolExecutor(8) as ex: return np.concatenate(list(ex.map(lambda k: K.calfcolour(q[k].astype(np.float64)), np.array_split(np.arange(len(q)), 8))))
    col, gb, hg, on = furpaint(root, p, gn, d, L, 5, .72); occ = 0
    for r, w__ in ((.006, .5), (.012, .7), (.03, .8), (.07, .6), (.14, .45)): occ = occ+w__*np.clip((r-samp(p+gn*r))/r, 0, 1)
    return col*(.42+.58*np.clip(1-.36*occ, .20, 1))[:, None], gb, hg
if TEX and not os.environ.get('KEEPTEX'):
    if not os.environ.get('HEAD'): bake(TEX//2, 'elk_calf', co.astype(np.float32), vn.astype(np.float32), tri, uv, calf_shade, (140, 102, 76), 84, only_colour=True)
    bake(TEX, 'elk', co.astype(np.float32), vn.astype(np.float32), tri, uv, body_shade, (110, 86, 68), 84)
log('textures')
# ------------------------------------------------ split vertices on UV seams
key = np.round(uv.reshape(-1, 2)*16384).astype(np.int64); kk = tri.ravel().astype(np.int64)*(1 << 34)+key[:, 0]*(1 << 17)+key[:, 1]
_, first, inv = np.unique(kk, return_index=True, return_inverse=True); src = tri.ravel()[first]; body_i = inv.reshape(-1, 3)
fl, fd = K.fur(co.astype(float), vn); fl = smooth(fl[:, None].astype(np.float32), 2, .5)[:, 0]; _c0 = K.colour(co.astype(float)); _f = K.faceparts(co.astype(float), _c0[1]); fl *= 1-np.maximum.reduce(_f)
# above .04 the skin shader draws leather or horn, so the lining of the mouth stays out of it
gloss = np.maximum.reduce([.60*_f[0], .16*_f[1]*(1-_f[2]), .55*_f[3]*(1-_f[4]), .32*_c0[1]['horn']])
ki, kw = top4(Wt); parts = []
vcol = np.clip(_c0[0], 0, 255)
parts.append(dict(name='body', p=co[src], n=vn[src], uv=uv.reshape(-1, 2)[first], c=vcol[src], k=ki[src], w=kw[src], f=fl[src], d=fd[src], i=body_i, g=gloss[src]))
# ------------------------------------------------ rigid extras: antlers, ears, eyes
def rigid(name, bone, P_, I, colr, N_=None, fur=0, d=None):
    P_ = np.asarray(P_, float); I = np.asarray(I, int)
    if bone[:3] != 'lid': I = outward(P_, I)[0]
    if N_ is None:
        N_ = np.zeros_like(P_); fn = np.cross(P_[I[:, 1]]-P_[I[:, 0]], P_[I[:, 2]]-P_[I[:, 0]])
        for k in range(3): np.add.at(N_, I[:, k], fn)
        N_ /= np.linalg.norm(N_, axis=1, keepdims=True)+1e-12
    n = len(P_); k = np.zeros((n, 4), np.uint8); k[:, 0] = idx[bone]; w = np.zeros((n, 4)); w[:, 0] = 1
    return dict(name=name, p=P_, n=N_, uv=np.zeros((n, 2)), c=np.broadcast_to(np.asarray(colr, float), (n, 3)), k=k, w=w, f=np.full(n, fur), d=np.zeros((n, 3)) if d is None else d, i=I)
def join(name, L):
    off = np.cumsum([0]+[len(l['p']) for l in L]); r = {k: np.concatenate([l[k] for l in L]) for k in ('p', 'n', 'uv', 'c', 'k', 'w', 'f', 'd')}; r['i'] = np.concatenate([l['i']+o_ for l, o_ in zip(L, off)]); r['name'] = name; return r
def headpt(x, u_, v_): q_ = E.P+E.hd*u_+E.hu*v_; return (x, q_[1], q_[0])
AL = {1: E.antler_lines(1), -1: E.antler_lines(2)}; ah = .0045
old_src = ''.join(open(a[0]+'/'+n_).read() for n_ in ('elk_sdf.py', 'build_elk.py')); old_src = old_src[old_src.index('# traced from the footage: (u'):old_src.index('def _block')]+old_src[old_src.index('def antler(s_'+'):'):old_src.index('def seam(X, i0'+', i1')]
# the antlers never change between runs of the body: keep them, and the texture they share with the ears
import shutil
CK = hashlib.md5((str(TEX)+old_src).encode()).hexdigest()[:10]; CF = os.environ.get('CACHE', '')+'/horn_'+CK; hit = 'CACHE' in os.environ and os.path.exists(CF+'.pkl'); CC = pickle.load(open(CF+'.pkl', 'rb')) if hit else None
if hit: [shutil.copy(f'{CF}_{n_}', f'{OUT}/elk2_{n_}') for n_ in ('color.jpg', 'color_s.jpg', 'normal.jpg', 'normal_s.jpg')]
def antler(s_):
    G_ = E.antler_field(ah, AL[s_]); D_ = np.ascontiguousarray(G_.d.astype(np.float32)); g_ = openvdb.FloatGrid(.05); g_.copyFromArray(D_); v_, _t, q_ = g_.convertToPolygons(isovalue=0., adaptivity=0.); v_ = np.asarray(v_)*ah+G_.lo; q_ = np.asarray(q_)
    if outward(v_, q_)[1] < 0: q_ = q_[:, ::-1]
    ob = mesh('ant', v_, q_); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = ob; ob.select_set(True); d_ = ob.modifiers.new('d', 'DECIMATE'); d_.ratio = 5200/(2*len(q_)); bpy.ops.object.modifier_apply(modifier='d')
    m_ = ob.modifiers.new('t', 'TRIANGULATE'); bpy.ops.object.modifier_apply(modifier='t'); me_ = ob.data; c_ = np.empty(len(me_.vertices)*3, np.float32); me_.vertices.foreach_get('co', c_); c_ = to_t(c_.reshape(-1, 3)); t_ = np.empty(len(me_.polygons)*3, np.int32); me_.loops.foreach_get('vertex_index', t_)
    return c_, t_.reshape(-1, 3), D_, G_.lo
AN = CC[0] if hit else {k: antler(k) for k in (1, -1)}
for k in (1, -1): log('antler', len(AN[k][0]), len(AN[k][1]))
# ears: cupped leaves with thickness
ear = []
for s_, S_ in ((1, 'L'), (-1, 'R')):
    ax = np.array([.86, .40, .22]); ax /= np.linalg.norm(ax)                       # (x, u back, v up)
    M, Nn = 14, 9; V = []; Cc = []; Fd = []
    fw = np.array([.45, -.85, -.10]); fw -= ax*(fw@ax); fw /= np.linalg.norm(fw); sd = np.cross(ax, fw)
    for side in (0, 1):
        for i in range(M):
            t = i/(M-1); L_ = .200*t; w_ = .054*(math.sin(math.pi*min(1, (.16+.84*t))**.80)**.85 if t < 1 else 0)+.004*(1-t); w_ = max(w_, .0015)
            for j in range(Nn):
                q_ = (j/(Nn-1))*2-1; ang = q_*(1.75-1.05*t); rr = w_/max(math.sin(min(1.55, 1.75-1.05*t)), .3); loc = ax*L_+sd*(math.sin(ang)*rr)+fw*((1-math.cos(ang))*rr-.010*math.sin(t*3.1)-.006*(1 if side == 0 else -.2)*(1-abs(q_)*.7)*(1-t*.6))
                V.append(headpt(s_*(.070+loc[0]), .004-loc[1], .020+loc[2])); inner = side
                Cc.append((np.array([96, 68, 50]) if not inner else np.array([176, 146, 118]))*(1-.5*K.ss(.7, 1, np.array(t)))*(1-.62*inner*(1-abs(q_)**2)*(1-t*.8))*(1-.35*inner*K.ss(.75, 1, np.array(abs(q_)))))
                a3 = np.array(headpt(s_*(ax[0]), -ax[1], ax[2]))-np.array(headpt(0, 0, 0)); Fd.append(a3)
    I = []
    for side in (0, 1):
        b = side*M*Nn
        for i in range(M-1):
            for j in range(Nn-1):
                a_, c__ = b+i*Nn+j, b+(i+1)*Nn+j; T_ = [(a_, a_+1, c__), (a_+1, c__+1, c__)]; I += [t_[::-1] for t_ in T_] if (side == 0) == (s_ == 1) else T_
    for i in range(M-1):
        for j in (0, Nn-1):
            a_, b_ = i*Nn+j, (i+1)*Nn+j; I += [(a_, b_, a_+M*Nn), (b_, b_+M*Nn, a_+M*Nn)]
    r = rigid('e', 'ear'+S_, V, I, np.array(Cc), fur=.012, d=np.array(Fd)); r['f'][:Nn] = .02; ear.append(r)

sgn = {0: 1, 1: -1}; ex = []
for k, s_ in enumerate((1, -1)):
    c_, t_, D_, lo_ = AN[s_]; c2 = c_.copy(); n_ = grad(f32(c_), ah*1.3, D_, lo_, ah); c2[:, 0] *= s_; n_[:, 0] *= s_; ex.append(rigid('antlers', 'head', c2, t_ if s_ > 0 else t_[:, ::-1], (110, 90, 78), n_))
ex += ear; XJ = join('x', ex); xo = mesh('extras', XJ['p'], XJ['i'].astype(np.int32)); bpy.ops.object.select_all(action='DESELECT'); bpy.context.view_layer.objects.active = xo; xo.select_set(True)
bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.uv.smart_project(angle_limit=math.radians(75), island_margin=.004, scale_to_bounds=False); bpy.ops.object.mode_set(mode='OBJECT')
nf = [len(x_['i']) for x_ in ex]; fo = np.cumsum([0]+nf); n_ant = fo[2]; xme = xo.data; assert len(xme.polygons) == fo[-1], (len(xme.polygons), fo[-1]); xt = np.empty(fo[-1]*3, np.int32); xme.loops.foreach_get('vertex_index', xt); assert (xt.reshape(-1, 3) == XJ['i']).all()
if not hit: weigh_uv(xo, lambda c: 1+1.2*((np.abs(c[:, 0]) < .30)*(K.headcoords(c)[1] < .115)))
if hit: xuv = CC[1]
else: xuv = np.empty(fo[-1]*6, np.float32); xme.uv_layers.active.data.foreach_get('uv', xuv); xuv = xuv.reshape(-1, 3, 2)
SEG = {s_: np.concatenate([np.concatenate([l_[:-1], l_[1:], np.full((len(l_)-1, 1), i_)], 1) for i_, l_ in enumerate(AL[s_])]) for s_ in (1, -1)}
def ex_shade(p, n, f):
    col = np.zeros((len(p), 3)); gb = n.copy(); hg = np.zeros(len(p), np.float32)
    for s_, (lo_, hi_) in ((1, (fo[0], fo[1])), (-1, (fo[1], fo[2]))):
        k = np.nonzero((f >= lo_) & (f < hi_))[0]
        if not len(k): continue
        q = p[k].copy(); q[:, 0] *= s_; best = np.full(len(q), 9., np.float32); T_ = np.zeros((len(q), 3), np.float32); R_ = np.zeros(len(q), np.float32)
        def near(j_):
            qq = q[j_]
            for sg_ in SEG[s_]:
                a_, ra, b_, rb = sg_[:3], sg_[3], sg_[4:7], sg_[7]; ba = b_-a_; rl = qq-a_.astype(np.float32); t_ = np.clip((rl@ba.astype(np.float32))/(ba@ba), 0, 1).astype(np.float32); rr = ra+(rb-ra)*t_; dd = np.sqrt(((rl-ba.astype(np.float32)*t_[:, None])**2).sum(1))-rr; w_ = dd < best[j_]; best[j_] = np.where(w_, dd, best[j_]); T_[j_[w_]] = ba/np.linalg.norm(ba); R_[j_[w_]] = rr[w_]
        with ThreadPoolExecutor(8) as ex: list(ex.map(near, np.array_split(np.arange(len(q)), 16)))
        D_, l0 = AN[s_][2:]; gn = grad(q, ah*1.2, D_, l0, ah); T_ = T_-gn*(T_*gn).sum(1, keepdims=True); T_ /= np.linalg.norm(T_, axis=1, keepdims=True)+1e-6; X_ = f32(np.cross(gn, T_)); q = f32(q)
        u_, v_ = K.headcoords(q); base = ss_(.42, .0, np.linalg.norm(q-np.array(headpt(.058, .02, .10)), axis=1)); burr = ss_(.075, .045, np.linalg.norm(q-np.array(headpt(.0585, .014, .108)), axis=1)); tipw = ss_(.0150, .0062, R_+(c_fbm(q, 30, 2, 5)-.5)*.004)
        gr = c_lic(q, T_, 210, .035, 12, 5)*.6+c_lic(q, T_, 520, .018, 8, 6)*.4; e_ = .0011; g1 = (c_lic(q+X_*e_, T_, 210, .035, 12, 5)-c_lic(q-X_*e_, T_, 210, .035, 12, 5))*.6+(c_lic(q+X_*e_*.5, T_, 520, .018, 8, 6)-c_lic(q-X_*e_*.5, T_, 520, .018, 8, 6))*.4
        pearl = c_fbm(q, 150, 2, 14); pg = np.stack([c_fbm(q+np.eye(3, dtype=np.float32)[j]*.0015, 150, 2, 14)-c_fbm(q-np.eye(3, dtype=np.float32)[j]*.0015, 150, 2, 14) for j in range(3)], 1); pg -= gn*(pg*gn).sum(1, keepdims=True); blot = c_fbm(q, 11, 3, 31)
        c_ = np.repeat(K.C(128, 104, 90)[None], len(q), 0); mx = lambda A, B, w: A*(1-w[:, None])+B*w[:, None]
        c_ = mx(c_, K.C(98, 74, 60), ss_(.42, .62, blot)*.7); c_ = mx(c_, K.C(76, 53, 40), base*.75); c_ = mx(c_, K.C(150, 104, 62), base*ss_(.5, .7, blot)*.35)
        c_ = c_*(.46+1.02*ss_(.26, .74, gr))[:, None]; c_ = c_*(1+(pearl-.5)*(.5*base+.9*burr))[:, None]; c_ = mx(c_, K.C(168, 140, 106), burr*ss_(.52, .72, pearl)*.75)
        c_ = mx(c_, K.C(214, 192, 158)*(.86+.24*gr)[:, None], tipw); c_ = mx(c_, K.C(170, 146, 122), ss_(.60, .78, gr)*(1-base)*.35)
        occ = np.clip((.02-samp(q+gn*.02, D_, (0, 0, 0), l0, ah))/.02, 0, 1); c_ = c_*(1-.35*occ)[:, None]; g_ = gn-X_*(g1*(1-.75*tipw)*3.4)[:, None]-pg*((base*1.3+burr*3.0))[:, None]; g_[:, 0] *= s_; col[k] = c_; gb[k] = g_; hg[k] = 1
    k = np.nonzero(f >= n_ant)[0]
    if len(k):
        q = f32(p[k]); sd_ = np.sign(q[:, 0]); ax = np.array([.86, .40, .22]); ax /= np.linalg.norm(ax); dr = np.array(headpt(ax[0], -ax[1], ax[2]))-np.array(headpt(0, 0, 0)); d_ = np.repeat(dr[None], len(q), 0); d_[:, 0] *= sd_; N_ = n[k]; d_ = d_-N_*(d_*N_).sum(1, keepdims=True); d_ += (np.stack([c_fbm(q, 40, 2, 60+j) for j in range(3)], 1)-.5)*.6; d_ -= N_*(d_*N_).sum(1, keepdims=True); d_ /= np.linalg.norm(d_, axis=1, keepdims=True)+1e-6
        vc = XJ['c'][XJ['i'][f[k]]].mean(1)
        c_, g_, h_, _o = furpaint(lambda r_: vc, q, N_, f32(d_), np.full(len(q), .016), 91, .95); col[k] = c_; gb[k] = g_; hg[k] = h_
    return col, gb, hg
if TEX and not hit: bake(min(TEX, 2048), 'elk2', XJ['p'].astype(np.float32), f32(XJ['n']), XJ['i'], xuv, ex_shade, (100, 82, 70), 86)
if 'CACHE' in os.environ and not hit and TEX: pickle.dump((AN, xuv), open(CF+'.pkl', 'wb')); [shutil.copy(f'{OUT}/elk2_{n_}', f'{CF}_{n_}') for n_ in ('color.jpg', 'color_s.jpg', 'normal.jpg', 'normal_s.jpg')]
def seam(X, i0, i1, name):
    t_ = X['i'][i0:i1]; u_ = xuv[i0:i1].reshape(-1, 2); ku = np.round(u_*16384).astype(np.int64); kk_ = t_.ravel().astype(np.int64)*(1 << 34)+ku[:, 0]*(1 << 17)+ku[:, 1]; _, fi, iv = np.unique(kk_, return_index=True, return_inverse=True); sr = t_.ravel()[fi]
    r_ = {q_: X[q_][sr] for q_ in ('p', 'n', 'c', 'k', 'w', 'f', 'd')}; r_['uv'] = u_[fi]; r_['i'] = iv.reshape(-1, 3); r_['name'] = name; return r_
parts.append(seam(XJ, 0, n_ant, 'antlers')); parts.append(seam(XJ, n_ant, fo[-1], 'ears'))
def sphere(c, r, nu=20, nv_=14, lo=0, hi=math.pi, axis=None):
    V = [];
    for i in range(nv_+1):
        th = lo+(hi-lo)*i/nv_
        for j in range(nu): ph = 2*math.pi*j/nu; V.append([math.sin(th)*math.cos(ph), math.cos(th), math.sin(th)*math.sin(ph)])
    V = np.array(V); I = []
    for i in range(nv_):
        for j in range(nu): a_, b_ = i*nu+j, i*nu+(j+1) % nu; I += [(a_, b_, a_+nu), (b_, b_+nu, a_+nu)]
    return V, np.array(I)
eyes = []; lids = []
for s_, S_ in ((1, 'L'), (-1, 'R')):
    c = np.array(E.JOINTS['eye'+S_][1]); V, I = sphere(None, 1, 36, 26); look = np.array([s_*.99, -.03, .14]); look /= np.linalg.norm(look)
    up = np.array([0, E.hu[1], E.hu[0]]); al = np.array([0, E.hd[1], E.hd[0]]); zz = V@look; a1 = V@al; b1 = V@up
    pup = K.ss(1.12, .92, np.sqrt((a1/.44)**2+(b1/.20)**2))*(zz > 0); iris = K.ss(.72, .64, np.sqrt(a1**2+b1**2))*(zz > 0)
    white = K.ss(.36, .22, zz)       # only comes out from under the lids when the ball turns: at rest it looks out over its whole opening with the iris and its dark rim
    cc = np.array([30, 21, 18])[None]*(1-iris[:, None])+np.array([40, 24, 15])[None]*iris[:, None]; cc = cc*(1-white[:, None])+np.array([176, 158, 146])[None]*white[:, None]; cc = cc*(1-pup[:, None])+np.array([5, 5, 8])*pup[:, None]
    e_ = rigid('eye', 'eye'+S_, c+V*E.EYEBALL, I, cc, V); eyes.append(e_)
    V, I = sphere(None, 1, 20, 7, 0, 1.45); R_ = np.stack([al*0+np.array([1, 0, 0]), up, al], 1); V2 = V@R_.T; lids.append(rigid('lid', 'lid'+S_, c+V2*.0241, I if True else I[:, ::-1], (62, 43, 34), V2))
parts.append(join('eyes', eyes)); parts.append(join('lids', lids))
# ------------------------------------------------ mouth and whiskers
import elk_mouth as M
def skinned(o_):
    P_ = np.asarray(o_['p'], float); I = outward(P_, o_['i'])[0]; r_ = rigid('m', 'head', P_, I, o_['c']); W = np.zeros((len(P_), len(names)))
    for n_, w_ in o_['w'].items(): W[:, idx[n_]] = w_
    r_['k'], r_['w'] = top4(W); r_['g'] = o_['g']; return r_
bits = [skinned(q_) for q_ in M.pieces()]
def cast(p0, d0, reach=.12):
    """first point of the skin on a ray"""
    s_ = np.linspace(0, reach, 240); q_ = f32(np.array(p0)+np.array(d0)*s_[:, None]); k_ = np.nonzero(samp(q_) < 0)[0]; return q_[k_[0]] if len(k_) else None
rs = np.random.RandomState(8)
for s_ in (1, -1):
    for n_ in range(34):
        low = n_ >= 20
        if low: cu_ = .400+.078*rs.rand(); cv_ = -.064-.040*rs.rand(); p0 = np.array(E.J3(s_*.075, cu_, cv_)); d0 = np.array([-s_, 0, 0.])
        else: u_ = .408+.088*rs.rand(); v_ = -.036+.040*rs.rand()*(1-(u_-.408)/.088*.6); p0 = np.array(E.H3(s_*.08, u_, v_)); d0 = np.array([-s_, 0, 0.])
        r_ = cast(p0, d0)
        if r_ is None: continue
        nn_ = grad(f32(r_[None]), .003)[0]; dn = np.array([0, -E.hu[1], -E.hu[0]]); fw_ = np.array([0, E.hd[1], E.hd[0]]); d_ = nn_*.75+dn*(.55+.4*rs.rand())+fw_*(rs.rand()*.7-.45)+rs.normal(size=3)*.12
        o_ = M.whisker(r_, d_, nn_, .014+.030*rs.rand()**1.4, (38, 30, 27) if rs.rand() < .7 else (150, 132, 112)); k_ = int(np.argmin(((co-r_)**2).sum(1))); q_ = rigid('m', 'head', o_['p'], o_['i'], o_['c']); q_['k'] = np.repeat(ki[k_][None], len(o_['p']), 0); q_['w'] = np.repeat(kw[k_][None], len(o_['p']), 0); q_['g'] = o_['g']; bits.append(q_)
# upper eyelashes: rooted on the rim of the lid, out and forwards, curving down
for s_ in (1, -1):
    for n_ in range(17):
        t_ = (n_+.5+.5*rs.rand())/17; u_ = .121+.040*t_; r_ = cast(E.H3(s_*.13, u_, .0385-.0030*(2*t_-1)**2), [-s_, 0, 0.])
        if r_ is None: continue
        nn_ = grad(f32(r_[None]), .003)[0]; up_, fw_ = np.array([0, E.hu[1], E.hu[0]]), np.array([0, E.hd[1], E.hd[0]])
        d_ = np.array([s_*1., 0, 0])-.55*up_+fw_*(.75*t_-.15)+rs.normal(size=3)*.08; o_ = M.whisker(r_, d_, nn_, (.010+.008*math.sin(math.pi*t_))*(.85+.3*rs.rand()), (22, 17, 15), .00055)
        q_ = rigid('m', 'head', o_['p'], o_['i'], o_['c']); q_['g'] = o_['g']; bits.append(q_)
mg = np.concatenate([b_['g'] for b_ in bits]); mj = join('mouth', bits); mj['g'] = mg; parts.append(mj)
# ------------------------------------------------ pack
blob = bytearray(); meta = dict(joints=[[n, idx[JO[n][0]] if JO[n][0] else -1, *[round(float(c), 5) for c in JO[n][1]]] for n in names], jawOpen=E.JAW_OPEN, corner=E.CORNER, half=[[idx[n+S], idx[q+S], .5] for S in 'LR' for n, (p, q) in E.HALF.items()], parts=[])
lo = np.min([p_['p'].min(0) for p_ in parts], 0)-.001; hi = np.max([p_['p'].max(0) for p_ in parts], 0)+.001; meta['lo'], meta['hi'] = lo.tolist(), hi.tolist()
def put(arr): 
    while len(blob) % 4: blob.append(0)
    o_ = len(blob); blob.extend(arr.tobytes()); return o_
for p_ in parts:
    fn = np.cross(p_['p'][p_['i'][:, 1]]-p_['p'][p_['i'][:, 0]], p_['p'][p_['i'][:, 2]]-p_['p'][p_['i'][:, 0]]); agree = float((np.einsum('ij,ij->i', fn, p_['n'][p_['i'][:, 0]]) > 0).mean()); print('winding', p_['name'], round(agree, 3))
    if agree < .5 and p_['name'] != 'lids': raise SystemExit('inside-out: '+p_['name'])
    w = np.round(p_['w']*255).astype(int); w[:, 0] += 255-w.sum(1); nn = p_['n']/(np.linalg.norm(p_['n'], axis=1, keepdims=True)+1e-9); dn = p_['d']/(np.linalg.norm(p_['d'], axis=1, keepdims=True)+1e-9)
    q4 = lambda a_: np.round(np.pad(a_, ((0, 0), (0, 1)))*127).astype(np.int8)
    fu = q4(dn); fu[:, 3] = np.clip(np.round(p_['f']/.12*127), 0, 127)
    meta['parts'].append(dict(name=p_['name'], n=len(p_['p']), t=len(p_['i']), p=put(np.round((p_['p']-lo)/(hi-lo)*65535).astype(np.uint16)), nr=put(q4(nn)), uv=put(np.round(np.clip(p_['uv'], 0, 1)*65535).astype(np.uint16)),
        c=put(np.column_stack([np.clip(p_['c'], 0, 255), 255*np.asarray(p_.get('g', np.ones(len(p_['p']))))]).astype(np.uint8)), k=put(p_['k'].astype(np.uint8)), w=put(w.astype(np.uint8)), f=put(fu), i=put(p_['i'].astype(np.uint16))))
    assert len(p_['p']) < 65536; log(p_['name'], len(p_['p']), 'v', len(p_['i']), 't')
open(OUT+'/elk-mesh.js', 'w').write('// Generated by tools/build_elk.py: quantised bull-elk mesh, skin weights and fur maps.\nexport const META = '+json.dumps(meta)+';\nexport const DATA = "'+base64.b64encode(bytes(blob)).decode()+'";\n'); log('packed', len(blob))
