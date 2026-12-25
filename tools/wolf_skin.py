"""python wolf_skin.py <animal> <work dir> <voxel> <fine voxel> <texture size, 0 for none>: weights, coat pictures and the small parts.
Reads shape.npz and uv.npz, writes raw.json + raw.bin for wolf_pack.mjs and <coat>_color.webp, <animal>_normal.webp (with _s halves)."""
import sys, os, time, json, math, importlib, ctypes as ct, numpy as np, faulthandler; faulthandler.dump_traceback_later(int(os.environ.get("SLOW", 900)), exit=False)
from concurrent.futures import ThreadPoolExecutor
from wolf_shape import Skin, CL, f32, ptr, HERE
import wolf_mouth as M
from wolf_field import ss
name, OUT, h, fine, TEX = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), int(sys.argv[5]); T0 = time.time(); log = lambda *a: print(f'[{time.time()-T0:5.1f}s]', *a, flush=True)
E = importlib.import_module(name+'_sdf'); K = importlib.import_module(name+'_paint'); H = E.HEAD; S = Skin(E, h, fine, OUT, name); fl = ct.c_float; i64 = ct.c_int64
threads = ct.CDLL('libgomp.so.1').omp_set_num_threads; threads(1)              # many small calls: waiting for helpers would cost more than they bring
def c_strands(p, n, d, L, w, cell, seed): o = np.empty((len(p), 5), np.float32); q = [f32(x) for x in (p, n, d, L, w)]; CL.strands(i64(len(p)), *map(ptr, q), fl(cell), ct.c_uint32(seed), ptr(o)); return o
def c_fbm(p, fr, o_, seed): o = np.empty(len(p), np.float32); q = f32(p); CL.fbm(i64(len(p)), ptr(q), fl(fr), o_, ct.c_uint32(seed), ptr(o)); return o
def c_cells(p, fr, seed): o = np.empty((len(p), 2), np.float32); q = f32(p); CL.cells(i64(len(p)), ptr(q), fl(fr), ct.c_uint32(seed), ptr(o)); return o
co = np.load(OUT+'/shape.npz')['v'].astype(np.float64); z_ = np.load(OUT+'/uv.npz'); tri, uv = z_['tri'], z_['uv']; nv = len(co); vn = S.grad(f32(co), .0045).astype(np.float64)
names = list(E.JOINTS); idx = {n: i for i, n in enumerate(names)}; pos = {n: np.array(E.JOINTS[n][1], float) for n in names}; NJ = len(names)
edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); edges = np.unique(np.sort(edges, 1), axis=0); deg = np.bincount(edges.ravel(), minlength=nv).astype(float)
two = np.concatenate([edges, edges[:, ::-1]]); two = two[np.argsort(two[:, 0], kind='stable')]; first_ = np.searchsorted(two[:, 0], np.arange(nv))
most = int(deg.max()); near_ = np.full((nv, most), nv); near_[two[:, 0], np.arange(len(two))-first_[two[:, 0]]] = two[:, 1]
def spread(W, k=slice(None)):
    """mean of the neighbours, for the points k"""
    Z = np.concatenate([W, np.zeros_like(W[:1])]); r = Z[near_[k, 0]].copy()
    for i in range(1, most): r += Z[near_[k, i]]
    return r/deg[k].reshape(-1, *[1]*(W.ndim-1))
# ------------------------------------------------ weights: every part of the body along its own bones, and a soft passage where two parts meet
x, y, z = co.T; ax = np.abs(x); u, v = H.coords(co); cu, cv = H.unJ(u, v)
def hat(t, at): e = np.eye(len(at)); return np.stack([np.interp(t, at, e[i]) for i in range(len(at))], 1)
W = np.zeros((nv, NJ)); B = E.BODY
for k, n in enumerate(('hips', 'spine1', 'spine2', 'chest')): W[:, idx[n]] = hat(z, B['trunk'])[:, k]
line = np.array([pos[n] for n in ('neck1', 'neck2', 'neck3', 'head')]); d = line[3]-line[0]; l = np.linalg.norm(d); d /= l; s = (co-line[0])@d; at = (line-line[0])@d; below = -(co-line[0])@np.array([0, d[2], -d[1]])
t = np.where(s < 0, s/B['neckroot'], np.interp(s, [*at, at[3]+.2], [0, 1, 2, 3, 4])); bump = lambda q: np.where(np.abs(q) < .5, .75-q*q, np.where(np.abs(q) < 1.5, (1.5-np.abs(q))**2/2, 0)); m = ss(-.9, .1, t)*(y > B['neckfloor'])
N = np.zeros_like(W)
for e, n in enumerate(('chest', 'neck1', 'neck2', 'neck3', 'head')): N[:, idx[n]] = bump(np.minimum(3.5, t)-(e-.5))
W = W*(1-m[:, None])+N*m[:, None]
unit = lambda q: q/np.linalg.norm(q)
def chain(Sd, js, halves, widths, tilt, sure={}):
    # sure: heights below which everything belongs to the bones after this joint, for a paw that reaches far forward under a slanting hock
    R = np.zeros_like(W); left = np.ones(nv)
    for i in range(len(js)-1):
        a, b, c = pos[js[i]+Sd], pos[js[i+1]+Sd], (pos[js[i+2]+Sd] if i+2 < len(js) else pos[js[i+1]+Sd]+np.array([0, -.03, .06])); n = unit(np.array([0, *tilt[js[i+1]]], float)) if js[i+1] in tilt else unit(unit(b-a)+unit(c-b)); n[0] = 0; dd = (co-b)@unit(n); w = widths[i]; q = np.clip((dd+w)/(2*w), 0, 1); q = np.maximum(q, ss(*sure[js[i+1]], y)) if js[i+1] in sure else q; hj = halves[i]
        pr, hf, ds = ((1-q)**2, 2*q*(1-q), q**2) if hj else (1-q*q*(3-2*q), 0*q, q*q*(3-2*q)); R[:, idx[js[i]+Sd]] += left*pr
        if hj: R[:, idx[hj+Sd]] += left*hf
        left = left*ds
    R[:, idx[js[-1]+Sd]] += left; return R
def off(pts):
    """distance to a broken line, seen from the side"""
    r = np.full(nv, 9.)
    for a, b in zip(pts[:-1], pts[1:]): a, b = np.array(a), np.array(b); q = np.clip((co[:, 1:]-a)@(b-a)/((b-a)@(b-a)), 0, 1); r = np.minimum(r, np.linalg.norm(co[:, 1:]-a-q[:, None]*(b-a), axis=1))
    return r
give = np.zeros(nv, bool)
for Sd, sg in (('L', 1), ('R', -1)):
    xs = x*sg
    for leg in ('fore', 'hind'):
        L = B[leg]; R = chain(Sd, L['joints'], L['halves'], L['widths'], L['tilt'], L.get('sure', {}))
        cx, cz, wx, wz = (np.interp(y, L['ys'], L[k]) for k in ('x', 'z', 'wx', 'wz')); tube = np.maximum(ss(1.45, 1.0, np.hypot((ax-cx)/wx, (z-cz)/wz)), ss(.20, .12, y)*((z > 0) == (leg == 'fore')))      # down there is nothing but feet: every claw goes with its own
        up = L['most']*ss(L['reach'][0], L['reach'][1], off(L['upper']))*ss(.015, L['side'], xs); mix = ss(L['free'][0], L['free'][1], y); share = (tube*mix+up*(1-mix))*(xs > -.004)
        W = W*(1-share[:, None])+R*share[:, None]; give |= (y > L['free'][1]-.02) & (y < L['free'][0]+.34) & (off(L['upper']) < L['reach'][0]+.06) & (xs > -.01)
gk = np.nonzero(give)[0]; cols_ = np.nonzero(W.max(0) > 0)[0]; Q = W[:, cols_].astype(np.float32); own = Q[gk].copy(); hold = B.get('hold', .045)
for _ in range(60): Q[gk] = (spread(Q, gk)+hold*own)/(1+hold)
W[:, cols_] = Q
log('limbs', int(give.sum()))
if 'tail1' in idx:
    ts, on = K.tail(co); tj = [n for n in ('tail1', 'tail2', 'tail3', 'tail4') if n in idx]; Tn = np.zeros_like(W); hs = hat(ts, B['tail'])
    for k, n in enumerate(('hips', *tj)): Tn[:, idx[n]] = hs[:, k]
    W = W*(1-on[:, None])+Tn*on[:, None]
# the skull is rigid; the jaw carries the lower lip, and behind the corner of the mouth the cheek shares the turn between the two
deep, floor = B.get('skull', (.215, 1.05))   # how far below the forehead line the open jaw reaches, and the height under which nothing is head
sk = ss(-.055, .045, u)*(y > floor)*ss(-.05, .03, v+deep+.45*np.maximum(u-.2, 0)-.5*np.maximum(.08-u, 0)); rho = np.hypot(u-H.JH[0], v-H.JH[1]); f = H.between(y, z)
q = np.interp(rho, [.03, .10, .16, .20, H.corner, H.corner+.012], [1.6, .95, .55, .22, .0, -.30]); q = np.clip((f+q)/(1+2*q), 0, 1); jw = q*q*(3-2*q)*ss(.06, .17, u-.55*np.minimum(v+.09, 0)*(v < -.09))
hw = np.zeros_like(W); hw[:, idx['head']] = 1-jw; hw[:, idx['jaw']] = jw
def give_(Z, a, b, w): k = Z[:, idx[a]]*w; Z[:, idx[a]] -= k; Z[:, idx[b]] += k
upl = E.LIP_UP(u, v)*(cv > v+.0)
for Sd, sg in (('L', 1), ('R', -1)): k = ss(-.016, .022, x*sg); give_(hw, 'head', 'lipU'+Sd, .92*upl*k/(1 if sg > 0 else np.maximum(1-.92*upl*ss(-.016, .022, x), .08)))
give_(hw, 'jaw', 'lipD', .90*E.LIP_DOWN(cu, cv))
for Sd, sg in (('L', 1), ('R', -1)):
    p0 = np.array(H.H3(sg*E.NOSE_AT[0][0], *E.NOSE_AT[0][1:])); w = .85*np.exp(-(np.linalg.norm(co-p0, axis=1)/E.NOSE_AT[1])**2)*ss(.004, .016, x*sg)
    for q_ in ('head', 'lipU'+Sd): give_(hw, q_, 'nos'+Sd, w)
W = W*(1-sk[:, None])+hw*sk[:, None]
hb = (co*np.sign(x)[:, None]*[1, 0, 0]+co*[0, 1, 1])
b0, b1 = np.array(H.H3(*E.EAR['base'])), np.array(H.H3(*E.EAR['tip'])); a_ = b1-b0; hh = (hb-b0)@a_/(a_@a_); w = ss(-.10, .26, hh)*ss(E.EAR.get('wide', .085)*1.35, E.EAR.get('wide', .085), np.linalg.norm(hb-b0-np.outer(hh, a_), axis=1))
for Sd, sg in (('L', 1), ('R', -1)): k = w*(x*sg > 0); W *= (1-k)[:, None]; W[:, idx['ear'+Sd]] += k
for n, c, r, k_ in B['flesh']:                                              # flesh that can move on its own
    for Sd, sg in ((('L', 1), ('R', -1)) if n+'L' in idx else (('', 0),)): q = (co-np.array([sg*c[0], c[1], c[2]]))/np.array(r); w = k_*np.exp(-1.6*(q*q).sum(1))*(ss(.02, .08, x*sg) if sg else 1)*(1-sk); W *= (1-w)[:, None]; W[:, idx[n+Sd]] += w
W = np.maximum(W, 0); W[W < .004] = 0; W /= W.sum(1, keepdims=True)
def top4(W): k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1); return k.astype(np.uint8), w/w.sum(1, keepdims=True)
log('weights')
# ------------------------------------------------ coat
def furpaint(cols, amt, p, n, d, L, seed, contrast):
    """Three layers that all run the way the hair is combed: a fine undercoat, long guard hairs, and the locks these lie together in. A lock is
    dark where it comes out from under the next one and pale at its end; that, and not the single hair, is what a coat shows from a few steps
    away. cols(q) -> root, middle, tip colours at the root of the hair, and the share of pale tips"""
    La, Lb = L*2.1, np.minimum(L*1.1, .050)+.002; a = c_strands(p, n, d, La, .0006+.017*L, .0062, seed); b = c_strands(p, n, d, Lb, .0005+.010*L, .0034, seed+7); g = a[:, 3] > .46; top = np.where(g[:, None], a, b*np.array([1, 1, 1, .72, 1], np.float32)); al = np.where(g, a[:, 0]*La, b[:, 0]*Lb); bare = top[:, 0] < 0; al = np.where(bare, 0, al); t = np.clip(top[:, 4], 0, 1); on = L > .0012
    Ll = L*2.7; k = c_strands(p, n, d, Ll, .0012+.095*L, .021, seed+31); m = c_strands(p, n, d, Ll*.7, .0010+.055*L, .013, seed+37); big = ss(.010, .040, L)
    lt = np.where(k[:, 0] < 0, .45, k[:, 4])*.62+np.where(m[:, 0] < 0, .45, m[:, 4])*.38; ls = np.where(k[:, 0] < 0, 0, k[:, 2]); ms = np.where(m[:, 0] < 0, 0, m[:, 2]); own = np.where(k[:, 0] < 0, .5, k[:, 1])*.6+np.where(m[:, 0] < 0, .5, m[:, 1])*.4
    f_ = (.90+.20*top[:, 1])*(.86+.22*t)*(.90+.13*np.sqrt(np.clip(1-top[:, 2]**2, 0, 1)))*(.86+.20*np.clip(top[:, 3], 0, 1)); f_ = np.where(bare, .74, f_/.90)
    f_ = f_*(1+big*((.74+.44*lt)*(1-.16*ls*ls)*(.93+.14*own)/.92-1)); ft = 1+(f_-1)*contrast*on
    T_ = np.cross(n, d); g_ = n+(T_*((top[:, 2]*.34*(~bare)+(ls*.34+ms*.24)*big)[:, None])-d*((.22-.34*t)*(~bare)+(.12-.24*lt)*big)[:, None])*(on*contrast)[:, None]*.9
    q = p-d*al[:, None]; wander = np.clip(.5+(c_fbm(q*np.array([1, .8, 1.35], np.float32), 9, 3, 91)-.5)*1.7, 0, 1); w1 = ss(.04, .50, t*.45+lt*.55)*np.where(g, 1, .8); out = []
    for r_, b_, t_, am in cols(q):
        # the pale end of a lock: soft along it, a little different from hair to hair, more of it where the coat is frosted
        pale = np.clip(am*1.35, 0, 1)*ss(.22, .98, lt*.70+t*.30+(top[:, 1]-.5)*.22+(own-.5)*.24)*(.45+.95*wander); pale = np.clip(pale, 0, .92)*np.where(g, 1, .70)
        c = r_*(1-w1[:, None])+b_*w1[:, None]; c = c*(1-pale[:, None])+t_*pale[:, None]; base = r_*.30+b_*.70; c = np.where((on & ~bare)[:, None], c, np.where(on[:, None], r_*.5+b_*.5, base)); out.append(c*ft[:, None])
    return out, g_, np.where(bare | ~on, 0, np.clip(top[:, 3]*(1-.45*big)+big*.45*(.25+.75*lt), 0, 1))
def par(fn, q):
    with ThreadPoolExecutor(6) as ex: return list(ex.map(lambda k: fn(q[k]), np.array_split(np.arange(len(q)), 12)))
E3 = np.eye(3, dtype=np.float32)
def shade(p, coats):
    p = S.onto(p); gn = S.grad(p, fine*1.1).astype(np.float64); P = p.astype(np.float64)
    def look(k): m = K.masks(P[k]); b = K.parts(P[k], m); L, d = K.fur(P[k], gn[k], m, b); return np.column_stack([L, d, K.bare(b), b['ins'], np.maximum(b['pad'], .8*b['lip']), b['claw'], b['sole']])
    Q = np.concatenate(par(look, np.arange(len(P)))); L, d = Q[:, 0], Q[:, 1:4]; bare, ins, wet, claw, sole = Q[:, 4:].T; w = np.stack([c_fbm(p, 6, 2, 50+k)-.5 for k in range(3)], 1)*(.55*ss(.012, .05, L))[:, None]+np.stack([c_fbm(p, 22, 2, 70+k)-.5 for k in range(3)], 1)*(.26*ss(.012, .05, L))[:, None]; d = d+w; d -= gn*(d*gn).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6
    cols = lambda q: [tuple(np.concatenate([r[i] for r in R]) for i in range(4)) for R in (par(lambda s_, c=c: K.coat(s_.astype(np.float64), c)[:4], q) for c in coats)]
    C, g, hg = furpaint(cols, None, p, f32(gn), f32(d), f32(np.minimum(L, .062)), 3, .80+.20*ss(.02, .05, L)); occ = 0
    for r, w_ in ((.006, .5), (.012, .7), (.03, 1.), (.045, .8)): occ = occ+w_*np.clip((r-S.at(f32(p+gn*r)))/r, 0, 1)
    ao = np.clip(1-.34*occ, .20, 1); peb = c_fbm(p, 420, 2, 9); lea = lambda q: ss(.0, .30, c_cells(q, 300, 5)[:, 0])*.75+ss(.0, .5, c_cells(q, 760, 6)[:, 0])*.25; rough = np.maximum(wet, sole); k = np.nonzero(rough > .01)[0]
    if len(k):
        q = p[k]; l_ = lea(q); C = [c.copy() for c in C]
        for c in C: c[k] *= (1+rough[k]*((l_-.8)*.50+(peb[k]-.5)*.30))[:, None]
        g[k] -= np.stack([lea(q+E3[i]*.0005)-lea(q-E3[i]*.0005) for i in range(3)], 1)*(rough[k]*.32)[:, None]
    k = np.nonzero(ins > .01)[0]
    if len(k): q = p[k]; rug = lambda q: np.sin((H.coords(q)[0]+1.6*q[:, 0]**2/.03)*2*np.pi/.0165).astype(np.float32); on = ins[k]*(H.coords(q)[1] > H.lipline(H.coords(q)[0])+.004); g[k] -= np.stack([rug(q+E3[i]*.0008)-rug(q-E3[i]*.0008) for i in range(3)], 1)*(on*.40)[:, None]
    return [c*(.40+.60*ao)[:, None] for c in C], g, hg
def bake(Sz, coats):
    U = f32(uv.reshape(-1, 6)); face = np.full(Sz*Sz, -1, np.int32); bary = np.zeros((Sz*Sz, 3), np.float32); cov = np.full(Sz*Sz, -1e9, np.float32); CL.raster(i64(len(tri)), ptr(U), Sz, fl(5.), ptr(face), ptr(bary), ptr(cov)); ii = np.nonzero(face >= 0)[0]
    e1, e2 = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]; det = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); P1, P2 = co[tri[:, 1]]-co[tri[:, 0]], co[tri[:, 2]]-co[tri[:, 0]]; tg = (P1*e2[:, 1:]-P2*e1[:, 1:])/det[:, None]; bt = (P2*e1[:, :1]-P1*e2[:, :1])/det[:, None]
    I = [np.full((Sz*Sz, 3), 96, np.uint8) for _ in coats]; N8 = np.full((Sz*Sz, 3), 128, np.uint8); log('texels', len(ii), 'mm each', round(1000*float(np.median(np.linalg.norm(tg, axis=1)))/Sz, 2))
    # every piece is kept until the pictures are written, so a bake that was stopped goes on where it was
    import hashlib; tag = hashlib.md5(b''.join(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), q), 'rb').read() for q in ('wolf_paint.py', 'wolf_field.py', E.__name__+'.py', K.__name__+'.py'))+U.tobytes()+repr((Sz, coats)).encode()).hexdigest()[:10]; kept = []
    for k in range(0, len(ii), 200000):
        j = ii[k:k+200000]; fn = f'{OUT}/piece_{tag}_{k}.npz'; kept.append(fn)
        if os.path.exists(fn):
            z = np.load(fn); N8[j] = z['n']; [a.__setitem__(j, z[f'c{i}']) for i, a in enumerate(I)]; log('kept', k+len(j)); continue
        f = face[j]; b = bary[j]; vs = tri[f]; In = np.maximum(b, 0); In /= In.sum(1, keepdims=True)+1e-9; out = np.linalg.norm(np.einsum('ij,ijk->ik', b-In, co[vs]), axis=1); b = In+(b-In)*np.minimum(1, .003/(out+1e-9))[:, None]
        p = f32(np.einsum('ij,ijk->ik', b, co[vs])); n = np.einsum('ij,ijk->ik', b, vn[vs]); n /= np.linalg.norm(n, axis=1, keepdims=True)+1e-9; T = tg[f]; T = T-n*(T*n).sum(1, keepdims=True); T /= np.linalg.norm(T, axis=1, keepdims=True)+1e-9; Bt = np.cross(n, T); Bt *= np.sign((Bt*bt[f]).sum(1, keepdims=True))
        cs, gb, hgt = shade(p, coats)
        for a, c in zip(I, cs): a[j] = np.clip(c, 0, 255)
        q = np.stack([(gb*T).sum(1), (gb*Bt).sum(1), (gb*n).sum(1)], 1); q[:, 2] = np.maximum(q[:, 2], .25); q /= np.linalg.norm(q, axis=1, keepdims=True); N8[j] = np.clip(np.stack([q[:, 0]*127.5+127.5, q[:, 1]*127.5+127.5, hgt*255], 1), 0, 255); np.savez(fn+'.tmp.npz', n=N8[j], **{f'c{i}': a[j] for i, a in enumerate(I)}); os.replace(fn+'.tmp.npz', fn); log('painted', k+len(j))
    import OpenImageIO as oi
    def half(A): s_ = A.shape[0]//2; return np.round(A.reshape(s_, 2, s_, 2, 3).astype(np.float32).mean((1, 3))).astype(np.uint8)
    def write(A, fn, q): o = oi.ImageOutput.create(fn); sp = oi.ImageSpec(A.shape[1], A.shape[0], 3, 'uint8'); sp.attribute('Compression', f'webp:{q}'); o.open(fn, sp); o.write_image(np.ascontiguousarray(A[::-1])); o.close(); log(os.path.basename(fn), A.shape[0], os.path.getsize(fn)//1000, 'KB')
    def fill(A, have):
        """what no triangle covers gets the colour of the coat next to it: the hair cards read a blurred version of the picture, and grey would seep into it"""
        pyr = [(A.astype(np.float32)*have[..., None], have.astype(np.float32))]
        while pyr[-1][0].shape[0] > 1: c_, w_ = pyr[-1]; s_ = c_.shape[0]//2; pyr.append((c_.reshape(s_, 2, s_, 2, 3).sum((1, 3)), w_.reshape(s_, 2, s_, 2).sum((1, 3))))
        r_ = pyr[-1][0]/np.maximum(pyr[-1][1], 1e-6)[..., None]
        for c_, w_ in pyr[-2::-1]: r_ = np.where(w_[..., None] > 0, c_/np.maximum(w_, 1e-6)[..., None], r_.repeat(2, 0).repeat(2, 1))
        return np.clip(np.round(r_), 0, 255).astype(np.uint8)
    have = (face >= 0).reshape(Sz, Sz); I = [fill(a.reshape(Sz, Sz, 3), have) for a in I]
    for a, c in zip(I, coats): a = a.reshape(Sz, Sz, 3); write(a, f'{OUT}/{c}_color.webp', 70); write(half(a), f'{OUT}/{c}_color_s.webp', 74)
    N8 = N8.reshape(Sz, Sz, 3); write(half(N8), f'{OUT}/{name}_normal.webp', 86); write(half(half(N8)), f'{OUT}/{name}_normal_s.webp', 88); [os.remove(q) for q in kept]
if 'PATCH' in os.environ:                                                   # z0,z1,y0,y1,mm per point: a piece of the coat seen from the side, without baking all of it
    import OpenImageIO as oi
    a0, a1, b0, b1, mm = map(float, os.environ['PATCH'].split(',')); gz, gy = np.meshgrid(np.arange(a0, a1, mm/1000), np.arange(b1, b0, -mm/1000)); p = np.stack([np.full(gz.size, .60), gy.ravel(), gz.ravel()], 1); hit = np.zeros(len(p), bool)
    for _ in range(140): d_ = S.at(f32(p)); hit |= d_ < .0015; p[:, 0] -= np.where(hit | (p[:, 0] < 0), 0, np.maximum(d_*.8, .0012))
    threads(4); cs, *_ = shade(f32(p), [os.environ.get('ONLY', E.COATS[0] if isinstance(E.COATS, (list, tuple)) else list(E.COATS)[0]).split()[0]]); im = np.where(hit[:, None], np.clip(cs[0], 0, 255), 40).astype(np.uint8).reshape(*gz.shape, 3)
    o = oi.ImageOutput.create(OUT+'/patch.png'); o.open(OUT+'/patch.png', oi.ImageSpec(im.shape[1], im.shape[0], 3, 'uint8')); o.write_image(im); o.close(); log('patch', im.shape); sys.exit()
if TEX: threads(4); bake(TEX, os.environ.get('ONLY', ' '.join(E.COATS)).split()); threads(1); log('coats')
# ------------------------------------------------ split points on the seams of the picture
key = np.round(uv.reshape(-1, 2)*16384).astype(np.int64); kk = tri.ravel().astype(np.int64)*(1 << 34)+key[:, 0]*(1 << 17)+key[:, 1]; _, first, inv = np.unique(kk, return_index=True, return_inverse=True); src = tri.ravel()[first]
m0 = K.masks(co); b0_ = K.parts(co, m0); L, fd = K.fur(co, vn, m0, b0_); L = np.maximum(L, 0); L = (L+spread(L))/2; c0 = K.coat(co, list(E.COATS)[0]); ki, kw = top4(W)
parts = [dict(name='body', p=co[src], n=vn[src], uv=uv.reshape(-1, 2)[first], c=(c0[0]*.35+c0[1]*.65)[src], k=ki[src], w=kw[src], f=L[src], d=fd[src], i=inv.reshape(-1, 3), g=K.gloss(b0_)[src], r=E.region(co)[src])]
def outward(P, I): a, b, c = P[I[:, 0]], P[I[:, 1]], P[I[:, 2]]; m = P.mean(0); return I if np.einsum('ij,ij->i', a-m, np.cross(b-m, c-m)).sum() > 0 else I[:, ::-1]
def rigid(nm, bone, P, I, col, N=None, fur=0, flip=True):
    P = np.asarray(P, float); I = np.asarray(I, int); I = outward(P, I) if flip else I
    if N is None:
        N = np.zeros_like(P); fn = np.cross(P[I[:, 1]]-P[I[:, 0]], P[I[:, 2]]-P[I[:, 0]])
        for k in range(3): np.add.at(N, I[:, k], fn)
        N /= np.linalg.norm(N, axis=1, keepdims=True)+1e-12
    n = len(P); k = np.zeros((n, 4), np.uint8); k[:, 0] = idx[bone]; w = np.zeros((n, 4)); w[:, 0] = 1; return dict(name=nm, p=P, n=N, uv=np.zeros((n, 2)), c=np.broadcast_to(np.asarray(col, float), (n, 3)), k=k, w=w, f=np.full(n, float(fur)), d=np.zeros((n, 3)), i=I, g=np.ones(n))
def join(nm, L): off = np.cumsum([0]+[len(l['p']) for l in L]); r = {k: np.concatenate([l[k] for l in L]) for k in ('p', 'n', 'uv', 'c', 'k', 'w', 'f', 'd', 'g')}; r['i'] = np.concatenate([l['i']+o for l, o in zip(L, off)]); r['name'] = nm; return r
def ball(nu, nv_, hi=math.pi):
    V = np.array([[math.sin(t_)*math.cos(p_), math.cos(t_), math.sin(t_)*math.sin(p_)] for t_ in np.linspace(0, hi, nv_+1) for p_ in np.arange(nu)*2*math.pi/nu]); I = [t for i in range(nv_) for j in range(nu) for t in ((i*nu+j, i*nu+(j+1) % nu, i*nu+j+nu), (i*nu+(j+1) % nu, i*nu+(j+1) % nu+nu, i*nu+j+nu))]; return V, np.array(I)
eyes, lids = [], []; up, al = np.array([0, H.hu[1], H.hu[0]]), np.array([0, H.hd[1], H.hd[0]])
for Sd, sg in (('L', 1), ('R', -1)):
    c = pos['eye'+Sd]+np.array([sg*E.LOOK[0], *(E.LOOK[1]*al+E.LOOK[2]*up)[1:]])*getattr(E, 'EYE_OUT', 0); V, I = ball(30, 20); eyes.append(rigid('eye', 'eye'+Sd, c+V*E.EYEBALL, I, (170, 120, 50), V)); V, I = ball(22, 8, 1.45); V2 = V@np.stack([np.array([1., 0, 0]), up, al], 1).T; lids.append(rigid('lid', 'lid'+Sd, c+V2*E.EYEBALL*1.075, I, E.LID, V2, flip=False))
parts += [join('eyes', eyes), join('lids', lids)]
def skinned(o): P = np.asarray(o['p'], float); r = rigid('m', 'head', P, o['i'], o['c']); w = np.zeros((len(P), NJ)); [w.__setitem__((slice(None), idx[n]), q) for n, q in o['w'].items()]; r['k'], r['w'] = top4(w); r['g'] = o['g']; return r
bits = [skinned(o) for o in M.pieces(E)]; rs = np.random.RandomState(8)
def cast(p0, d0, reach=.14): q = f32(np.array(p0)+np.array(d0)*np.linspace(0, reach, 260)[:, None]); k = np.nonzero(S.at(q) < 0)[0]; return q[k[0]] if len(k) else None
def planted(r, o): k = int(np.argmin(((co-r)**2).sum(1))); q = rigid('m', 'head', o['p'], o['i'], o['c']); q['k'] = np.repeat(ki[k][None], len(o['p']), 0); q['w'] = np.repeat(kw[k][None], len(o['p']), 0); q['g'] = o['g']; return q
Q = E.WHISKERS
for sg in (1, -1):
    for low in (0, 1):
        n_, (u0, u1), (v0, v1) = Q['lower' if low else 'upper']
        for i in range(n_):
            a_, b_ = u0+(u1-u0)*rs.rand(), v0+(v1-v0)*((i % 4)+.3+.4*rs.rand())/4; r = cast((H.J3 if low else H.H3)(sg*.12, a_, b_), [-sg, 0, 0.])
            if r is None: continue
            nn = S.grad(f32(r[None]), .003)[0]; d_ = nn*.9-al*(.55+.5*rs.rand())-up*(.05+.35*rs.rand())+rs.normal(size=3)*.10; bits.append(planted(r, M.hair(r, d_, nn, Q['long'][0]+(Q['long'][1]-Q['long'][0])*rs.rand()*(1-.5*low), Q['colours'][rs.rand() < .4], .00065)))
parts.append(join('mouth', bits))
# soft hair that grows out of the cup of the ears
tuft = []
for sg in (1, -1):
    F_ = np.array([sg*K.EF[0], *K.EF[1:]]); A_ = np.array([sg*K.EA[0], *K.EA[1:]]); S_ = np.array([sg*K.ES[0], *K.ES[1:]]); b_ = np.array([sg*b0[0], *b0[1:]])
    for i in range(E.TUFTS):
        h_ = .02+.62*rs.rand()**1.3; q_ = (rs.rand()*2-1); w_ = .92*np.interp(h_, [0, .16, .36, .6, .8], E.EAR.get('w', [.052, .0665, .068, .057, .041])); r = cast(b_+A_*K.EL*h_+S_*q_*w_+F_*.045, -F_, .10)
        if r is None: continue
        d_ = A_*(.55+.4*rs.rand())+F_*(.35+.5*rs.rand())-S_*q_*(.75+.3*rs.rand())+rs.normal(size=3)*.12; nn = S.grad(f32(r[None]), .003)[0]; tuft.append(planted(r, M.hair(r, d_, nn, E.TUFT*(.6+.8*rs.rand())*(1-.45*h_), np.array(E.TUFTCOL)*(.75+.4*rs.rand()), .00085, .10)))
parts.append(join('ears', tuft))
# ------------------------------------------------ pack
blob = bytearray(); lo = np.min([p['p'].min(0) for p in parts], 0)-.001; hi = np.max([p['p'].max(0) for p in parts], 0)+.001
meta = dict(joints=[[n, idx[E.JOINTS[n][0]] if E.JOINTS[n][0] else -1, *[round(float(c), 5) for c in E.JOINTS[n][1]]] for n in names], jawOpen=H.open, half=[[idx[n+s_], idx[q_+s_], .5] for s_ in 'LR' for n, (_, q_) in E.HALF.items()], lo=lo.tolist(), hi=hi.tolist(), look=[float(E.LOOK[0]), *map(float, (al*E.LOOK[1]+up*E.LOOK[2])[1:])], eyeball=E.EYEBALL, parts=[])
def put(a):
    while len(blob) % 4: blob.append(0)
    o = len(blob); blob.extend(a.tobytes()); return o
for p in parts:
    fn = np.cross(p['p'][p['i'][:, 1]]-p['p'][p['i'][:, 0]], p['p'][p['i'][:, 2]]-p['p'][p['i'][:, 0]]); agree = float((np.einsum('ij,ij->i', fn, p['n'][p['i'][:, 0]]) > 0).mean()); w = np.round(p['w']*255).astype(int); w[:, 0] += 255-w.sum(1)
    q4 = lambda a: np.round(np.pad(a/(np.linalg.norm(a, axis=1, keepdims=True)+1e-9), ((0, 0), (0, 1)))*127).astype(np.int8); fu = q4(p['d']); fu[:, 3] = np.clip(np.round(p['f']/.12*127), 0, 127)
    meta['parts'].append(dict(name=p['name'], n=len(p['p']), t=len(p['i']), p=put(np.round((p['p']-lo)/(hi-lo)*65535).astype(np.uint16)), nr=put(q4(p['n'])), uv=put(np.round(np.clip(p['uv'], 0, 1)*65535).astype(np.uint16)), c=put(np.column_stack([np.clip(p['c'], 0, 255), 255*p['g']]).astype(np.uint8)), k=put(p['k'].astype(np.uint8)), w=put(w.astype(np.uint8)), f=put(fu), i=put(p['i'].astype(np.uint16)), **(dict(reg=put(p['r'].astype(np.uint8))) if 'r' in p else {})))
    assert len(p['p']) < 65536; log(p['name'], len(p['p']), 'points', len(p['i']), 'triangles, outwards', round(agree, 3))
json.dump(meta, open(OUT+'/raw.json', 'w')); open(OUT+'/raw.bin', 'wb').write(bytes(blob)); log('packed', len(blob))
