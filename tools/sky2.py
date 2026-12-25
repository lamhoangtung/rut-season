"""blender -b --factory-startup -P sky2.py -- <sky.jpg, tonemapped 'Rolling Hills'> <overcast .hdr> <broken cloud .hdr> <out dir>
The clear sky with the land below it painted out, and one map with two kinds of cloud: red = closed overcast, green = brightness of broken
cloud, blue = where that broken cloud is. All three panoramas are Poly Haven, CC0. Clouds are turned so that their sun stands where ours does."""
import sys, math, os, numpy as np, OpenImageIO as oi
A = sys.argv[sys.argv.index('--')+1:]; SKY, OVER, BROKEN, OUT = A; os.makedirs(OUT, exist_ok=True)
def size(a, w, h): b = oi.ImageBuf(oi.ImageSpec(a.shape[1], a.shape[0], a.shape[2], oi.FLOAT)); b.set_pixels(oi.ROI(), np.ascontiguousarray(a.astype(np.float32))); return oi.ImageBufAlgo.resize(b, roi=oi.ROI(0, w, 0, h, 0, 1, 0, a.shape[2])).get_pixels(oi.FLOAT).reshape(h, w, a.shape[2])
def jpg(a, name, q, sub): a = np.clip(a*255+.5, 0, 255).astype(np.uint8); sp = oi.ImageSpec(a.shape[1], a.shape[0], 3, 'uint8'); sp.attribute('Compression', f'jpeg:{q}'); sp.attribute('jpeg:subsampling', sub); o = oi.ImageOutput.create(OUT+'/'+name); o.open(OUT+'/'+name, sp); o.write_image(np.ascontiguousarray(a)); o.close(); print('IMG', name, a.shape, os.path.getsize(OUT+'/'+name)//1000, 'KB')
SA = math.atan2(.58031, .79889)/(2*math.pi)+.5
s = oi.ImageBuf(SKY); W, H = 2048, 1024; s = oi.ImageBufAlgo.resize(s, roi=oi.ROI(0, W, 0, H, 0, 1, 0, 3)).get_pixels(oi.FLOAT)[:576]; el = 90-(np.arange(576)+.5)/H*180
# per column: go down from 16 degrees until the picture stops being smooth sky, then carry the sky on downwards
az = (np.arange(W)+.5)/W; ds = np.abs((az-SA+.5) % 1-.5)*360; out = s.copy(); L = s@np.array([.3, .6, .1]); y0 = int((90-15)/180*H); edge = np.zeros(W, int)
for x in range(W):
    y = y0
    while y < 575 and (L[y+1, x] > L[y-3, x]-.030) and abs(L[y+1, x]-L[y, x]) < .035: y += 1
    edge[x] = y
edge = np.min([np.roll(edge, k) for k in range(-9, 10)], 0)-5; near = ds < 10; edge = np.where(ds < 14, np.minimum(edge, int((90-7.6)/180*H)), edge)
for x in range(W):
    e = edge[x]; k = np.arange(576-e); base = s[e-3:e, x].mean(0); g = (s[e-3:e, x].mean(0)-s[e-23:e-20, x].mean(0))/20; out[e:, x] = base+g*(1-np.exp(-k/14.))[:, None]*14
def blur(a, r): p = np.concatenate([a[:, -r*3:], a, a[:, :r*3]], 1); k = np.exp(-.5*(np.arange(-r*3, r*3+1)/r)**2); k /= k.sum(); q = np.stack([np.apply_along_axis(lambda v: np.convolve(v, k, 'same'), 1, p[..., c]) for c in range(3)], -1); return q[:, r*3:-r*3]
yy = np.arange(576)[:, None]; m = np.clip((yy-edge[None]+2)/10, 0, 1)[..., None]; soft = blur(out, 14); out = out*(1-m)+soft*m; mw = np.clip((yy-edge[None]-6)/40, 0, 1)[..., None]; out = out*(1-mw)+blur(out, 40)*mw
jpg(out, 'sky.jpg', 90, '4:4:4'); jpg(np.concatenate([s[330:], out[330:]], 0), 'check_sky.jpg', 88, '4:4:4')
def cloud(f):
    p = oi.ImageBuf(f).get_pixels(oi.FLOAT)[..., :3]; h, w = p.shape[:2]; p = p[:h//2+h//60]; l = p@np.array([.2126, .7152, .0722]); e = np.cos(np.linspace(90, -3, len(p))*math.pi/180)[:, None]; b = l*e; x = np.arctan2((b*np.sin(np.arange(w)/w*2*math.pi)).sum(), (b*np.cos(np.arange(w)/w*2*math.pi)).sum())/(2*math.pi) % 1; print(f.split('/')[-1], w, h, 'bright side at', round(x, 3), 'lum pct', np.percentile(l, [2, 25, 50, 75, 98])); return np.roll(p, int(round((SA-x)*w)), 1), l
o, _ = cloud(OVER); lo = o@np.array([.2126, .7152, .0722]); q = lo/np.percentile(lo, 60)*.42; ov = np.clip(q/(1+q*.35), 0, 1)**.6
b, _ = cloud(BROKEN); lb = b@np.array([.2126, .7152, .0722]); blue = b[..., 2]/np.maximum(b[..., 0], 1e-6); q = lb/np.percentile(lb, 70)*.50; br = np.clip(q/(1+q*.45), 0, 1)**.6; print('blue/red pct', np.percentile(blue, [2, 25, 50, 75, 98])); lo_, hi_ = np.percentile(blue, [12, 72]); cov = np.clip((hi_-blue)/(hi_-lo_), 0, 1)
C = size(np.stack([ov, br, cov], -1), 4096, 1056); jpg(C, 'clouds.jpg', 80, '4:4:4'); jpg(size(C, 2048, 528), 'clouds_s.jpg', 80, '4:4:4')
