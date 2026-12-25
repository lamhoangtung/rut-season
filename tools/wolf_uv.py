"""python wolf_uv.py <animal> <work dir>: unwraps shape.npz into charts laid flat side by side, writes uv.npz (per corner of a triangle).
A chart is skin that looks roughly one way. Parts the eye looks at get more room, the inside of the mouth less."""
import sys, os, math, heapq, importlib, time, numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); E = importlib.import_module(sys.argv[1]+'_sdf'); D = sys.argv[2]; T0 = time.time()
z = np.load(D+'/shape.npz'); v, tri = z['v'].astype(float), z['tri'].astype(np.int64); n = len(tri); c = v[tri].mean(1); cr = np.cross(v[tri[:, 1]]-v[tri[:, 0]], v[tri[:, 2]]-v[tri[:, 0]]); area = np.linalg.norm(cr, axis=1)/2; nr = cr/(2*area[:, None]+1e-15); inside = E.inside(c); reg = E.region(c)
ed = np.sort(np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]), 1); f = np.tile(np.arange(n), 3); o = np.lexsort((ed[:, 1], ed[:, 0])); ed, f = ed[o], f[o]; same = np.nonzero((ed[1:] == ed[:-1]).all(1))[0]; nb = [[] for _ in range(n)]
for a, b in zip(f[same].tolist(), f[same+1].tolist()): nb[a].append(b); nb[b].append(a)
ch = np.full(n, -1); N = nr.tolist(); A = area.tolist(); ins = inside.tolist(); LIM = math.cos(math.radians(52)); SEED = math.cos(math.radians(62)); k = 0
for s in np.argsort(-area*(1+3*(np.abs(nr).max(1) > .9))):
    if ch[s] >= 0: continue
    q = [(0., int(s))]; sx, sy, sz = (N[s][i]*1e-9 for i in range(3)); s0 = N[s]
    while q:
        _, t = heapq.heappop(q)
        if ch[t] >= 0: continue
        l = math.sqrt(sx*sx+sy*sy+sz*sz); m = N[t]; dot = (m[0]*sx+m[1]*sy+m[2]*sz)/(l+1e-30)
        if dot < LIM or m[0]*s0[0]+m[1]*s0[1]+m[2]*s0[2] < SEED: continue
        ch[t] = k; w = A[t]; sx += m[0]*w; sy += m[1]*w; sz += m[2]*w
        for r in nb[t]:
            if ch[r] < 0 and ins[r] == ins[t]: heapq.heappush(q, (-(N[r][0]*sx+N[r][1]*sy+N[r][2]*sz)/(math.sqrt(sx*sx+sy*sy+sz*sz)+1e-30), r))
    if ch[s] < 0: ch[s] = k                                                 # a sliver without a side
    k += 1
for t in np.nonzero(area < 1e-10)[0]:
    r = [ch[r] for r in nb[t] if area[r] >= 1e-10]
    if r: ch[t] = r[0]
# crumbs join the neighbour that looks most alike
for size, lim in ((3, .10), (8, .25), (20, .42)):
    cnt = np.bincount(ch, minlength=k); S = np.zeros((k, 3)); np.add.at(S, ch, cr); S /= np.linalg.norm(S, axis=1, keepdims=True)+1e-12
    for a in np.nonzero((cnt > 0) & (cnt <= size))[0]:
        t = np.nonzero(ch == a)[0]; best = max(((float((nr[t]@S[ch[r]]).min()), int(ch[r])) for q_ in t for r in nb[q_] if ch[r] != a and ins[r] == ins[q_]), default=(-1, -1))
        if best[0] > lim: ch[t] = best[1]
ids, ch = np.unique(ch, return_inverse=True); k = len(ids); order = np.argsort(ch, kind='stable'); cut = np.searchsorted(ch[order], np.arange(k+1)); uv = np.zeros((n, 3, 2)); box = np.zeros((k, 2))
for a in range(k):
    t = order[cut[a]:cut[a+1]]; m = cr[t].sum(0); m = m/np.linalg.norm(m) if np.linalg.norm(m) > 1e-14 else np.array([1., 0, 0]); u = np.cross([0, 1, 0] if abs(m[1]) < .9 else [1, 0, 0], m); u /= np.linalg.norm(u); w = np.cross(m, u); p = v[tri[t]]; q = np.stack([p@u, p@w], -1); g = np.sqrt((np.array(E.TEXEL)[reg[t]]**2*np.where(inside[t], .3, 1)*area[t]).sum()/(area[t].sum()+1e-15))+1e-6; P = q.reshape(-1, 2)*g; best = None
    for r in np.linspace(0, math.pi/2, 13)[:-1]:
        cs, sn = math.cos(r), math.sin(r); R = P@np.array([[cs, -sn], [sn, cs]]); e = np.ptp(R, axis=0)
        if best is None or e.prod() < best[0]: best = (e.prod(), R)
    R = best[1]-best[1].min(0); e = R.max(0)
    if e[0] < e[1]: R = np.column_stack([e[1]-R[:, 1], R[:, 0]]); e = e[::-1]
    uv[t] = R.reshape(-1, 3, 2); box[a] = e
tt = np.linspace(0, 1, 14)[:, None]; edge = [np.concatenate([uv[t][:, i][None]*(1-tt[:, None])+uv[t][:, (i+1) % 3][None]*tt[:, None] for i in range(3)]).reshape(-1, 2) for t in (order[cut[a]:cut[a+1]] for a in range(k))]
def pack(sc, pad, G=1024):
    """charts drop onto the skyline with their own outline, largest first; None if they do not fit"""
    sky = np.zeros(G); at = np.zeros((k, 2)); q = pad*G/2
    for a in np.lexsort((-box[:, 0], -box[:, 1])):
        P = edge[a]*sc*G; w = int(P[:, 0].max()+2*q)+1
        if w > G: return None
        lo, hi = np.full(w, 1e9), np.full(w, -1e9)
        for e in (0, q, 2*q): i = np.minimum((P[:, 0]+e).astype(int), w-1); np.minimum.at(lo, i, P[:, 1]); np.maximum.at(hi, i, P[:, 1]+2*q)
        full = lo < 1e8; lo = np.interp(np.arange(w), np.nonzero(full)[0], lo[full]); hi = np.interp(np.arange(w), np.nonzero(full)[0], hi[full])
        ys = (np.lib.stride_tricks.sliding_window_view(sky, w)-lo).max(1); i = int(np.argmin(ys+hi.max()*0+np.arange(len(ys))*1e-5)); y = max(ys[i], 0)
        if y+hi.max() > G: return None
        sky[i:i+w] = np.maximum(sky[i:i+w], y+hi); at[a] = (i, y)
    return at/G
lo, hi, pad = 0., 1.3/math.sqrt((box.prod(1)).sum()), .005; got = None
for _ in range(13):
    m = (lo+hi)/2; r = pack(m, pad)
    if r is None: hi = m
    else: lo, got = m, r
uv = uv*lo+got[ch][:, None]+pad/2; e, g = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]; fill = float(np.abs(e[:, 0]*g[:, 1]-e[:, 1]*g[:, 0]).sum()/2); np.savez(D+'/uv.npz', tri=tri.astype(np.int32), uv=uv.astype(np.float32)); print('charts', k, 'triangles', n, 'filled', round(fill, 3), 'in', round(time.time()-T0, 1), 's')
