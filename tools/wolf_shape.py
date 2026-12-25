"""python wolf_shape.py <animal> <work dir> <voxel> <fine voxel> <triangle scale>: distance field -> thinned skin, saved as shape.npz
animal: wolf or bear (module <animal>_sdf). Needs numpy and openvdb (Blender's own python has both), node, and MO=<meshoptimizer dir>."""
import sys, os, time, json, math, subprocess, importlib, hashlib, ctypes as ct, numpy as np, openvdb
from concurrent.futures import ThreadPoolExecutor
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
CL = ct.CDLL(HERE+'/strands.so'); f32 = lambda x: np.ascontiguousarray(x, np.float32); ptr = lambda x: x.ctypes.data_as(ct.c_void_p)
class Skin:
    """the sculpt, sampled coarsely everywhere and finely where the detail is; x < 0 mirrors x > 0"""
    def __init__(s, E, h, fine, work, name, log=print):
        src = ''.join(open(f'{HERE}/{n}').read() for n in ('wolf_field.py', name+'_sdf.py')); src = src.split('# ------------------------------------------------ what the builder wants to know')[0]; key = hashlib.md5((src+f'{h} {fine}').encode()).hexdigest()[:12]; f = f'{work}/field_{key}.npz'; s.h, s.fine, s.boxes = h, fine, E.FINE_BOXES
        if os.path.exists(f): z = np.load(f); s.big, s.org, s.D = z['big'], z['org'], [(z[f'd{i}'], z[f'l{i}'], np.array(b[0], float), z[f'e{i}']) for i, b in enumerate(s.boxes)]; return
        def one(b):
            q = E.sculpt(fine, lambda *a: None, lo=b[0], hi=b[1]) if b else E.sculpt(h, log); return q
        with ThreadPoolExecutor(3) as ex: R = list(ex.map(one, [None, *s.boxes]))
        F = R[0]; s.big = f32(np.concatenate([F.d[:0:-1], F.d], 0)); s.org = np.array([-(F.n[0]-1)*h, F.lo[1], F.lo[2]]); s.D = [(f32(q.d), q.lo, np.array(b[0], float), q.lo+(q.n-1)*fine) for q, b in zip(R[1:], s.boxes)]
        for o in os.listdir(work):
            if o.startswith('field_'): os.remove(work+'/'+o)
        np.savez(f, big=s.big, org=s.org, **{f'd{i}': d[0] for i, d in enumerate(s.D)}, **{f'l{i}': d[1] for i, d in enumerate(s.D)}, **{f'e{i}': d[3] for i, d in enumerate(s.D)})
    def _at(s, p, F, o, org, h):
        r = np.empty(len(p), np.float32); q = f32(p); g = f32(org); CL.sampf(ct.c_int64(len(p)), ptr(q), ptr(F), *F.shape, ptr(g), ct.c_float(h), *map(ct.c_float, o), ptr(r)); return r
    def at(s, p, o=(0, 0, 0)):
        r = s._at(p, s.big, o, s.org, s.h); q = p+np.array(o, np.float32); q[:, 0] = np.abs(q[:, 0])
        for D, l0, lo, hi in s.D:                                           # the fine field takes over a centimetre inside its box; x = 0 is not a border
            e = np.minimum(q-lo, hi-q); e[:, 0] = np.where(lo[0] <= 0, hi[0]-q[:, 0], e[:, 0]); w = np.clip((e.min(1)-.004)/.010, 0, 1); k = np.nonzero(w > 0)[0]
            if len(k): r[k] += (s._at(q[k], D, (0, 0, 0), l0, s.fine)-r[k])*w[k].astype(np.float32)
        return r
    def grad(s, p, e):
        n = np.stack([s.at(p, tuple(np.eye(3)[k]*e))-s.at(p, tuple(-np.eye(3)[k]*e)) for k in range(3)], 1); return n/(np.linalg.norm(n, axis=1, keepdims=True)+1e-9)
    def onto(s, p, times=2, most=.004):
        for _ in range(times): p = f32(p-s.grad(p, s.fine)*np.clip(s.at(p), -most, most)[:, None])
        return p
if __name__ == '__main__':
    name, OUT, h, fine, scale = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]), float(sys.argv[5]); os.makedirs(OUT, exist_ok=True); T0 = time.time(); log = lambda *a: print(f'[{time.time()-T0:5.1f}s]', *a, flush=True)
    E = importlib.import_module(name+'_sdf'); S = Skin(E, h, fine, OUT, name, log); log('field')
    g = openvdb.FloatGrid(.12); g.copyFromArray(S.big); v, _, q = g.convertToPolygons(isovalue=0., adaptivity=0.); v = f32(np.asarray(v)*h+S.org); q = np.asarray(q); T = np.concatenate([q[:, [0, 1, 2]], q[:, [0, 2, 3]]]).astype(np.int64)
    a, b, c = (v[T[:, i]] for i in range(3)); m = v.mean(0)
    if np.einsum('ij,ij->i', a-m, np.cross(b-m, c-m)).sum() < 0: T = T[:, ::-1]
    v = S.onto(v, 2, .003); f32(v).tofile(OUT+'/pos.f32'); T.astype(np.uint32).tofile(OUT+'/idx.u32'); E.region(v).tofile(OUT+'/reg.u8'); json.dump([round(scale*k) for k in E.WANT], open(OUT+'/want.json', 'w')); log('polygons', len(T))
    print(subprocess.run(['node', HERE+'/decimate.mjs', OUT, os.environ['MO']], capture_output=True, text=True, check=True).stdout, flush=True)
    tri = np.fromfile(OUT+'/out.u32', np.uint32).reshape(-1, 3).astype(np.int64); us, inv = np.unique(tri, return_inverse=True); tri = inv.reshape(-1, 3); v = v[us]
    # thinning folds a few slivers over: their corners slide along the skin to the middle of their neighbours until nothing looks inwards
    e_ = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); e_ = np.unique(np.sort(e_, 1), axis=0); dg = np.bincount(e_.ravel(), minlength=len(v))[:, None]
    def inward(t): q = np.cross(v[t[:, 1]]-v[t[:, 0]], v[t[:, 2]]-v[t[:, 0]]); q /= np.linalg.norm(q, axis=1, keepdims=True)+1e-12; return (q*S.grad(f32(v[t].mean(1)), .003)).sum(1)
    look = inward(tri); log('folded over', int((look < 0).sum()))
    for it in range(40):
        flat = look < (.25 if it < 25 else .0)
        if not flat.any(): break
        k = np.unique(tri[flat]); hit = np.zeros(len(v), bool); hit[k] = True; m = e_[hit[e_].any(1)]; Z = np.zeros_like(v); np.add.at(Z, m[:, 0], v[m[:, 1]]); np.add.at(Z, m[:, 1], v[m[:, 0]]); w = f32(v[k]*.4+.6*(Z/dg)[k])
        v = v.copy(); v[k] = S.onto(w); near = hit[tri].any(1); look[near] = inward(tri[near])
    log('folded over', int((look < 0).sum())); np.savez(OUT+'/shape.npz', v=v, tri=tri.astype(np.int32)); log('skin', len(v), 'points', len(tri), 'triangles')
