"""blender -b --factory-startup -P forest_atlas.py -- <renders of forest.py> <older fir renders> <out assets dir> <raw sprite dir> trees|plants
Tree and plant renders -> atlases. Coverage is a picture of its own (_a); a third, at half size (_l), carries share of sunlight (red) and where snow would lie (green)."""
import sys, os, json, numpy as np, OpenImageIO as oi
A = sys.argv[sys.argv.index('--')+1:]; SRC, OLD, OUT, RAW, WHAT = A; os.makedirs(OUT, exist_ok=True); os.makedirs(RAW, exist_ok=True)
def exr(f): p = oi.ImageBuf(f); n = [c.lower() for c in p.spec().channelnames]; q = p.get_pixels(oi.FLOAT); i = [next(k for k, c in enumerate(n) if c == s or ('combined' in c and c.endswith('.'+s))) for s in 'rgba']; return np.nan_to_num(q[..., i])
def down(a): h, w = a.shape[0]//2*2, a.shape[1]//2*2; return a[:h, :w].reshape(h//2, 2, w//2, 2, -1).mean((1, 3))
def fill(rgb, a):  # push colour outward so mipmaps never mix in black
    L = [(rgb*a, a)]
    while min(L[-1][0].shape[:2]) >= 2: L.append((down(L[-1][0]), down(L[-1][1])))
    c, w = L[-1]; cur = c/np.maximum(w, 1e-5)
    for c, w in L[-2::-1]: u = cur.repeat(2, 0).repeat(2, 1); u = np.pad(u, ((0, max(0, c.shape[0]-u.shape[0])), (0, max(0, c.shape[1]-u.shape[1])), (0, 0)), mode='edge')[:c.shape[0], :c.shape[1]]; k = np.clip(w*4, 0, 1); cur = c/np.maximum(w, 1e-5)*k+u*(1-k)
    return cur
srgb = lambda x: np.where(x < .0031308, x*12.92, 1.055*np.maximum(x, 1e-9)**(1/2.4)-.055); lum = lambda c: c[..., :3]@np.array([.3, .6, .1])
def size(a, w, h): b = oi.ImageBuf(oi.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oi.FLOAT)); b.set_pixels(oi.ROI(), np.ascontiguousarray(a.astype(np.float32))); return oi.ImageBufAlgo.resize(b, roi=oi.ROI(0, w, 0, h, 0, 1, 0, a.shape[2])).get_pixels(oi.FLOAT).reshape(h, w, a.shape[2])
def jpg(a, name, q, sub='4:2:0'): a = np.clip(a*255+.5, 0, 255).astype(np.uint8); sp = oi.ImageSpec(a.shape[1], a.shape[0], 3, 'uint8'); sp.attribute('Compression', f'jpeg:{q}'); sp.attribute('jpeg:subsampling', sub); o = oi.ImageOutput.create(OUT+'/'+name); o.open(OUT+'/'+name, sp); o.write_image(np.ascontiguousarray(a)); o.close(); print('IMG', name, a.shape, os.path.getsize(OUT+'/'+name)//1000, 'KB')
def both(c, m, name, q=80): h, w = c.shape[:2]; jpg(c, name+'.jpg', q); jpg(m, name+'_a.jpg', q, '4:4:4'); jpg(size(c, w//2, h//2), name+'_s.jpg', q); jpg(size(m, w//2, h//2), name+'_a_s.jpg', q, '4:4:4')
if WHAT == 'trees':
    rows = []
    for n in ('spruce0', 'spruce1', 'spruce2', 'aspen0', 'aspen1', 'fir_tree_01_a', 'fir_tree_01_b'):
        V = []
        for k in range(8):
            if n.startswith('fir'):  # one picture with both lights: solve for the two shares from its warm and cool parts
                c = size(exr(f'{OLD}/{n}_{k}.exr'), 320, 640); a = np.clip(c[..., 3:4], 0, 1); r, b = c[..., 0]/.95, c[..., 2]/.42; s = np.clip((r/1.27-b/2.64)/(6.2/1.27-3.97/2.64), 0, None); s = np.minimum(s*6.2/1.27, r/1.27)/np.maximum(r/1.27, 1e-4); f = np.clip(s*1.1, 0, .92)[..., None]; sun, sky = c[..., :3]*f*1.45, c[..., :3]*(1-f)*1.45
            else: q, w = exr(f'{SRC}/{n}_sun_{k}.exr'), exr(f'{SRC}/{n}_sky_{k}.exr'); a = np.clip(w[..., 3:4], 0, 1); sun, sky = q[..., :3], w[..., :3]
            V.append((sun, sky, a))
        rows.append(V); np.concatenate([np.concatenate([s, k, a], 2) for s, k, a in V], 1).astype(np.float32).tofile(f'{RAW}/{n}.raw')
    C, M = [], []
    for V in rows:
        cc, mm = [], []
        for s, k, a in V:
            t = fill((s+k)/np.maximum(a, 1e-3), a); L = lum(s)/np.maximum(lum(s+k), 1e-5); L = fill(L[..., None], a); q = lum(k)/np.maximum(a[..., 0], 1e-3); lo, hi = np.percentile(q[a[..., 0] > .5], [45, 88]); sn = fill(np.clip((q-lo)/(hi-lo), 0, 1)[..., None], a); cc.append(t); mm.append(np.concatenate([a, L, sn], 2))
        C.append(np.concatenate(cc, 1)); M.append(np.concatenate(mm, 1))
    C, M = np.concatenate(C, 0), np.concatenate(M, 0); gain = float(np.percentile(C[M[..., 0] > .5], 99.6)); print('gain', gain); C = srgb(np.clip(C/gain, 0, 1)); M = np.clip(M, 0, 1); h, w = C.shape[:2]
    for e, k in (('', 1), ('_s', 2)): c, m = (size(C, w//k, h//k), size(M, w//k, h//k)) if k > 1 else (C, M); jpg(c, f'trees{e}.jpg', 78); jpg(np.repeat(m[..., :1], 3, 2), f'trees_a{e}.jpg', 66, '4:2:0'); jpg(size(m[..., [1, 2, 1]], w//k//2, h//k//2), f'trees_l{e}.jpg', 70, '4:4:4')
    print('META', json.dumps(dict(rows=len(rows), gain=round(gain, 4), heights=[15.7, 12.7, 8.6, 11.9, 10.2, 19.0, 14.1])))
if WHAT == 'plants':  # square cells, four across and eight down; tall or wide pictures keep their shape and stand on the bottom edge
    N, CELL = 384, []; order = [f'p_{n}_{v}' for n in ('sage', 'rabbit', 'willow', 'rose', 'bunch', 'sedge', 'reed', 'yarrow', 'dock', 'aster', 'clover') for v in (0, 1)]+[f'p_twig_{v}' for v in range(3)]
    C, M, meta = np.zeros((8*N, 4*N, 3), np.float32), np.zeros((8*N, 4*N, 1), np.float32), {}
    def put(q, x, y, w, h): a = np.clip(q[..., 3:4], 0, 1); C[y:y+h, x:x+w] = size(fill(q[..., :3]/np.maximum(a, 1e-3)*(a > .001), a), w, h); M[y:y+h, x:x+w] = size(a, w, h)
    for i, n in enumerate(order):
        q = exr(f'{SRC}/{n}.exr'); h, w = q.shape[:2]; s = N/max(h, w); w2, h2 = round(w*s), round(h*s); x, y = i % 4*N, i//4*N; put(q, x+(N-w2)//2, y+N-h2, w2, h2); meta[n[2:]] = [round(w2/N, 3), round(h2/N, 3)]
        c = C[y:y+N, x:x+N]; b = (N-w2)//2; c[:, :b] = c[:, b:b+1]; c[:, b+w2:] = c[:, b+w2-1:b+w2]; c[:N-h2] = c[N-h2:N-h2+1]
    for v in range(2): put(exr(f'{SRC}/p_branch_{v}.exr'), v*2*N, 7*N, 2*N, N)
    g = .62; C = srgb(np.clip(C/g, 0, 1)); jpg(C, 'plants.jpg', 84); jpg(np.repeat(M, 3, 2), 'plants_a.jpg', 78, '4:2:0'); jpg(size(C, 2*N, 4*N), 'plants_s.jpg', 82); jpg(np.repeat(size(M, 2*N, 4*N), 3, 2), 'plants_a_s.jpg', 78, '4:2:0'); print('META', g, json.dumps(meta))
if WHAT == 'ring':  # SRC = prefix of ring.c's output. Colour (over gain) and, in the mask, share of sunlight, distance, coverage
    W = 8192; c = np.fromfile(SRC+'_c.raw', np.float32).reshape(-1, W, 3); m = np.fromfile(SRC+'_m.raw', np.float32).reshape(c.shape[0], W, 3); a = m[..., 2:3]; gain = float(np.percentile(c[a[..., 0] > .5].max(-1), 99.7)); c = fill(c/np.maximum(a, 1e-3)*(a > .001), a) if a.min() < .5 else c
    sh = fill(m[..., :1], a); far = fill(m[..., 1:2], a); k = np.concatenate([np.clip(sh, 0, 1), 1-np.exp(-far/9000), a], 2); C = srgb(np.clip(c/gain, 0, 1)); h = c.shape[0]; print('gain', gain, c.shape)
    jpg(C, 'ring.jpg', 80); jpg(k, 'ring_a.jpg', 74); jpg(size(C, W//2, h//2), 'ring_s.jpg', 78); jpg(size(k, W//2, h//2), 'ring_a_s.jpg', 74)
