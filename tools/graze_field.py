"""What the two halves of the grazers' workshop share: graze_build.py (Blender: triangles, texture layout, skin weights) and graze_bake.py
(plain Python: coat, normals, packing). The sculpt as distance fields, rigid parts, ears and horns.
Arguments of both: <tools dir> <out dir> <voxel> <scale of the triangle budget> <texture size> <deer|bison>; FINE = voxel of head and legs"""
import sys, numpy as np, time, math, os, importlib, ctypes as ct
a = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]; sys.path.insert(0, a[0]); OUT = a[1]; h = float(a[2]); BUDGET = float(a[3]); TEX = int(a[4])
A = importlib.import_module(a[5]+'_shape'); K = A.K      # first: an animal may bring its own way of reading the elk's sculpt
import elk_sdf as E
onhead = getattr(A, 'onhead', lambda p: p[:, 1] > 1.05)      # roughly where the head is; the painter's coordinates decide the rest
from concurrent.futures import ThreadPoolExecutor
CL = ct.CDLL(a[0]+'/strands.so'); f32 = lambda x: np.ascontiguousarray(x, np.float32); ptr = lambda x: x.ctypes.data_as(ct.c_void_p); fl_ = ct.c_float; i64 = ct.c_int64
def c_strands(p, n, d, L, w, cell, seed): o_ = np.empty((len(p), 5), np.float32); q_ = [f32(x) for x in (p, n, d, L, w)]; CL.strands(i64(len(p)), *map(ptr, q_), fl_(cell), ct.c_uint32(seed), ptr(o_)); return o_
def c_lic(p, d, fr, span, taps, seed): o_ = np.empty(len(p), np.float32); q_ = [f32(x) for x in (p, d)]; CL.lic(i64(len(p)), *map(ptr, q_), fl_(fr), fl_(span), taps, ct.c_uint32(seed), ptr(o_)); return o_
def c_fbm(p, fr, o__, seed): o_ = np.empty(len(p), np.float32); q_ = f32(p); CL.fbm(i64(len(p)), ptr(q_), fl_(fr), o__, ct.c_uint32(seed), ptr(o_)); return o_
def c_cells(p, fr, seed): o_ = np.empty((len(p), 2), np.float32); q_ = f32(p); CL.cells(i64(len(p)), ptr(q_), fl_(fr), ct.c_uint32(seed), ptr(o_)); return o_
T0 = time.time(); log = lambda *s: print(f'[{time.time()-T0:5.1f}s]', *s, flush=True)
FINE = float(os.environ.get('FINE', .0025))
# ------------------------------------------------ the sculpt: a coarse field for the shape, fine ones where the detail is
def _fields():
    F = A.sculpt(h, log); full = np.ascontiguousarray(np.concatenate([F.d[:0:-1], F.d], 0).astype(np.float32)); org = np.array([-(F.n[0]-1)*h, F.lo[1], F.lo[2]])
    def fine(b): q = A.sculpt(FINE, lambda *s: None, lo=b[0], hi=b[1]); return np.ascontiguousarray(q.d.astype(np.float32)), q.lo, np.array(b[0], float), q.lo+(q.n-1)*FINE
    with ThreadPoolExecutor(3) as ex: return full, org, list(ex.map(fine, E.FINE_BOXES))
os.makedirs(OUT, exist_ok=True); _file = OUT+'/field.npz'
if os.environ.get('FIELD') == 'old' and os.path.exists(_file):          # the bake takes over what the build has sculpted
    q = np.load(_file); full, org = q['full'], q['org']; FF = [tuple(q[f'{n}{i}'] for n in 'dabc') for i in range(len(E.FINE_BOXES))]
else: full, org, FF = _fields(); np.savez(_file, full=full, org=org, **{f'{n}{i}': b for i, q in enumerate(FF) for n, b in zip('dabc', q)})
log('fields', full.shape, [q[0].shape for q in FF])
def outward(P_, I):
    a_, b_, c_ = P_[I[:, 0]], P_[I[:, 1]], P_[I[:, 2]]; m_ = P_.mean(0); vol = float(np.einsum('ij,ij->i', a_-m_, np.cross(b_-m_, c_-m_)).sum())/6
    return (I if vol > 0 else I[:, ::-1]), vol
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
def region(p):
    """0 trunk and neck, 1 forearm to fetlock, 2 gaskin to fetlock, 3 head, 4 feet, 5 muzzle and mouth, 6 the creases where legs leave the trunk"""
    u, vv = K.headcoords(p); y, z = p[:, 1], p[:, 2]; r = np.zeros(len(p), np.uint8)
    r[(y < .74) & (z > .22)] = 1; r[(y < .80) & (z <= .10) & (np.abs(p[:, 0]) > .02) & (y < .62+.35*np.clip(-z-.20, 0, .5))] = 2; r[y < .165] = 4
    ax_ = np.abs(p[:, 0]); r[(y > .66) & (y < .92) & (z > .02) & (z < .86)] = 6; r[(y > .68) & (y < .93) & (z < -.10) & (z > -.64) & (ax_ < .18)] = 6; r[z > .84] = 0
    hd = (u > .0)*onhead(p)*(K.skull(u, vv) > .5); r[hd & (u <= .335)] = 3; r[hd & (u > .335)] = 5; return r
names = list(E.JOINTS); idx = {n: i for i, n in enumerate(names)}
def top4(W):
    k = np.argsort(-W, 1)[:, :4]; w = np.take_along_axis(W, k, 1); w = w/w.sum(1, keepdims=True); return k.astype(np.uint8), w
# ------------------------------------------------ rigid extras: horns, ears, eyes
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
HORNS = {s_: A.antler_lines(sd_) for s_, sd_ in zip((1, -1), A.HORN['count'])}; ah = .0035
def hornfield(s_): q = A.antler_field(ah, HORNS[s_]); return np.ascontiguousarray(q.d.astype(np.float32)), q.lo
# ears: cupped leaves with thickness, closed to a tube at the root
ear = []; EA = A.EAR; M, Nn = EA['rows'], EA['cols']
for s_, S_ in ((1, 'L'), (-1, 'R')):
    ax = np.array(EA['axis'], float); ax /= np.linalg.norm(ax); V = []; Cc = []; Fd = []                       # (x, u back, v up)
    fw = np.array(EA['front'], float); fw -= ax*(fw@ax); fw /= np.linalg.norm(fw); sd = np.cross(ax, fw); rt = EA['root']
    a3 = np.array(headpt(s_*(ax[0]), -ax[1], ax[2]))-np.array(headpt(0, 0, 0))
    for side in (0, 1):
        for i in range(M):
            t = i/(M-1); t = t**.92; w_ = EA['width']*float(E.pchip(*zip(*EA['shape']), np.array(t))); bend = EA['cup'][0]+EA['cup'][1]*t
            for j in range(Nn):
                q_ = (j/(Nn-1))*2-1; ang = q_*bend; rr = w_/max(math.sin(min(1.55, bend)), .3); thick = EA['thick']*(1 if side == 0 else -.2)*(1-abs(q_)*.7)*(1-t*.6)
                loc = ax*EA['length']*t*(1-.035*abs(q_)**2*t)+sd*(math.sin(ang)*rr)+fw*((1-math.cos(ang))*rr-EA['length']*.05*math.sin(t*3.1)-thick)
                V.append(headpt(s_*(rt[0]+loc[0]), rt[1]-loc[1], rt[2]+loc[2])); Cc.append(A.earcolour(t, q_, side)); Fd.append(a3)
    I = []
    for side in (0, 1):
        b = side*M*Nn
        for i in range(M-1):
            for j in range(Nn-1):
                a_, c__ = b+i*Nn+j, b+(i+1)*Nn+j; T_ = [(a_, a_+1, c__), (a_+1, c__+1, c__)]; I += [t_[::-1] for t_ in T_] if (side == 0) == (s_ == 1) else T_
    for i in range(M-1):
        for j in (0, Nn-1):
            a_, b_ = i*Nn+j, (i+1)*Nn+j; T_ = [(a_, b_, a_+M*Nn), (b_, b_+M*Nn, a_+M*Nn)]; I += T_ if (j == 0) == (s_ == 1) else [t_[::-1] for t_ in T_]
    r = rigid('e', 'ear'+S_, V, I, np.array(Cc), fur=.012, d=np.array(Fd)); r['f'][:Nn] = .02; ear.append(r)
