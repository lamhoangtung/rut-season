"""blender -b -P atlas.py -- <dir with plants.py EXRs> <assets dir> [log with tree heights]: plant renders -> colour + alpha atlases"""
import sys, os, re, json, glob, numpy as np, OpenImageIO as oi
A = sys.argv[sys.argv.index('--')+1:]; SRC, OUT = A[:2]; log = open(A[2]).read() if len(A) > 2 and os.path.exists(A[2]) else ''
def exr(f):
    b = oi.ImageBuf(f); n = [c.lower() for c in b.spec().channelnames]; p = b.get_pixels(oi.FLOAT)
    def g(k, cs): return p[..., [next(i for i, c in enumerate(n) if k in c and c.endswith('.'+q)) for q in cs]]
    return g('combined', 'rgba'), g('diffcol', 'rgb') if any('diffcol' in c for c in n) else g('diffuse color', 'rgb') if any('diffuse color' in c for c in n) else None, n
def down(a, k): h, w = a.shape[0]//k*k, a.shape[1]//k*k; return a[:h, :w].reshape(h//k, k, w//k, k, -1).mean((1, 3))
def fill(rgb, a): # push colour outward so mipmaps never mix in black
    L = [(rgb*a, a)]
    while min(L[-1][0].shape[:2]) >= 2: c, w = L[-1]; L.append((down(c, 2), down(w, 2)))
    c, w = L[-1]; cur = c/np.maximum(w, 1e-5)
    if w.max() < 1e-4: cur = cur*0
    for c, w in L[-2::-1]:
        u = cur.repeat(2, 0).repeat(2, 1); u = np.pad(u, ((0, max(0, c.shape[0]-u.shape[0])), (0, max(0, c.shape[1]-u.shape[1])), (0, 0)), mode='edge')[:c.shape[0], :c.shape[1]]; k = np.clip(w*1.0, 0, 1); own = c/np.maximum(w, 1e-5); cur = own*np.clip(k*4, 0, 1)+u*(1-np.clip(k*4, 0, 1))
    return cur
srgb = lambda x: np.where(x < .0031308, x*12.92, 1.055*np.maximum(x, 1e-9)**(1/2.4)-.055)
def jpg(a, name, q):
    a = np.clip(a*255+.5, 0, 255).astype(np.uint8); a = np.repeat(a, 3, 2) if a.shape[2] == 1 else a; sp = oi.ImageSpec(a.shape[1], a.shape[0], 3, 'uint8'); sp.attribute('Compression', f'jpeg:{q}'); o = oi.ImageOutput.create(OUT+'/'+name); o.open(OUT+'/'+name, sp); o.write_image(np.ascontiguousarray(a)); o.close(); print('IMG', name, a.shape, os.path.getsize(OUT+'/'+name)//1000, 'KB')
def size(a, w, h): b = oi.ImageBuf(oi.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oi.FLOAT)); b.set_pixels(oi.ROI(), np.ascontiguousarray(a.astype(np.float32))); return oi.ImageBufAlgo.resize(b, roi=oi.ROI(0, w, 0, h, 0, 1, 0, a.shape[2])).get_pixels(oi.FLOAT).reshape(h, w, a.shape[2])
def both(c, a, name, q=82):
    jpg(c, name+'.jpg', q); jpg(a, name+'_a.jpg', q); h, w = c.shape[:2]; jpg(size(c, w//2, h//2), name+'_s.jpg', q); jpg(size(a, w//2, h//2), name+'_a_s.jpg', q)
# grass: four strips, bottom of the atlas first (v runs upward); shaded by its own depth so blades separate
cs, as_ = [], []
for v in range(4):
    c, d, n = exr(f'{SRC}/grass{v}_0.exr'); a = c[..., 3:4]; d = d/np.maximum(a, 1e-3) if d is not None else c[..., :3]/np.maximum(a, 1e-3); cs.append(fill(np.clip(d, 0, 1.5), a)); as_.append(a); print('grass', v, 'albedo', (d*a).sum((0, 1))/a.sum(), 'cover', a.mean())
C, Al = np.concatenate(cs[::-1], 0), np.concatenate(as_[::-1], 0); m = (C*Al).sum((0, 1))/Al.sum(); lum = m@np.array([.3, .6, .1]); C = C/lum*.22; both(srgb(np.clip(C, 0, 1)), Al, 'cards')
# trees: a row per tree, a column per side
T, heights = [], []
for k in ('fir_tree_01_a', 'fir_tree_01_b', 'fir_tree_01_c', 'pine_tree_01_a', 'pine_tree_01_b', 'pine_tree_01_c'):
    fs = [f'{SRC}/{k}_{i}.exr' for i in range(8)]
    if all(map(os.path.exists, fs)): m = re.findall(k+r'_LOD0 height ([\d.]+)', log); T.append(fs); heights.append(float(m[-1]) if m else 14.0)
CW, CH = 320, 640
if T:
    R_, G_ = [], []
    for fs in T:
        r = [exr(f)[0] for f in fs]; r = [size(x, CW, CH) for x in r]; R_.append([fill(x[..., :3]/np.maximum(x[..., 3:4], 1e-3), x[..., 3:4]) for x in r]); G_.append([np.clip(x[..., 3:4], 0, 1) for x in r])
    C = np.concatenate([np.concatenate(r, 1) for r in R_], 0); Al = np.concatenate([np.concatenate(r, 1) for r in G_], 0); gain = float(np.percentile(C[Al[..., 0] > .5], 99.7)); print('trees', len(T), heights, 'gain', gain, 'mean', C[Al[..., 0] > .5].mean(0)); both(srgb(np.clip(C/gain, 0, 1)), Al, 'trees'); rows = len(T)
else: # stand-in cones until the real renders arrive
    rng = np.random.default_rng(1); y, x = np.mgrid[0:CH, 0:CW]; t = y/CH; w = .06+.40*t; e = np.abs(x/CW-.5); tier = .72+.28*((t*14) % 1); a = ((e < w*tier) & (t < .93) | (e < .02))*1.0; a = a*(rng.random((CH, CW)) > .15); c = np.stack([.05+.10*rng.random((CH, CW)), .06+.10*rng.random((CH, CW)), .03+.05*rng.random((CH, CW))], -1); gain, rows, heights = 1.0, 1, [14.0]; both(srgb(np.tile(c, (1, 8, 1))), np.tile(a[..., None], (1, 8, 1)), 'trees'); print('STAND-IN TREES')
open(OUT+'/plants-meta.js', 'w').write('// conifer cards: rows in the atlas, heights in metres, brightness scale\nexport const PLANTS = '+json.dumps(dict(rows=rows, heights=heights, gain=round(gain, 4)))+';\n')
