"""blender -b -P sky.py -- <src dir> <out assets dir>: HDR panorama -> backdrop image + sun-free lighting map + sun direction"""
import sys, numpy as np, json, base64, math, os
import OpenImageIO as oi
A = sys.argv[sys.argv.index('--')+1:]
b = oi.ImageBuf(A[0]+'/sky_1k.hdr'); p = b.get_pixels(oi.FLOAT)[..., :3]; H, W_, _ = p.shape; L = p@np.array([.2126, .7152, .0722]); y, x = np.unravel_index(L.argmax(), L.shape)
yy, xx = np.mgrid[0:H, 0:W_]; el = (0.5-(yy+.5)/H)*math.pi; az = ((xx+.5)/W_-.5)*2*math.pi            # three: u = atan(z, x)/2pi + .5
D = np.stack([np.cos(el)*np.cos(az), np.sin(el), np.cos(el)*np.sin(az)], -1); w = np.cos(el)*(math.pi/H)*(2*math.pi/W_); hot = L > L.max()*.05; sun = (D*(L*hot*w)[..., None]).sum((0, 1)); sun /= np.linalg.norm(sun)
near = (D@sun) > math.cos(math.radians(7)); E_sun = (p*(near*w)[..., None]).sum((0, 1)); ring = ((D@sun) > math.cos(math.radians(11))) & ~near; fill = p[ring].mean(0); q = p.copy(); q[near] = np.minimum(q[near], fill*1.6)
up = D[..., 1].clip(0); E_sky = (q*(up*w)[..., None]).sum((0, 1)); print('size', W_, H, 'sun dir', sun, 'elev', math.degrees(math.asin(sun[1])), 'E_sun', E_sun, 'E_sky', E_sky, 'sky mean', q[:H//2].mean((0, 1)))
q = q.reshape(H//4, 4, W_//4, 4, 3).mean((1, 3)).astype(np.float32); m = q.max(-1); e = np.ceil(np.log2(np.maximum(m, 1e-9))); f = 2.0**(-e)*255; rgbe = np.concatenate([np.round(q*f[..., None]).clip(0, 255), (e+128)[..., None]], -1).astype(np.uint8)
open(A[1]+'/sky-env.js', 'w').write('// Lighting taken from the Poly Haven HDRI "Rolling Hills" (CC0): sky without the sun disc, RGBE, plus the sun itself.\nexport const ENV = '+json.dumps(dict(w=W_//4, h=H//4, sun=[round(float(v), 5) for v in sun], sunE=[round(float(v), 4) for v in E_sun], skyE=[round(float(v), 4) for v in E_sky], data=base64.b64encode(rgbe.tobytes()).decode()))+';\n')
s = oi.ImageBuf(A[0]+'/sky.jpg'); sp = s.spec(); print('tonemapped', sp.width, sp.height)
for wd, name, q_ in ((8192, 'sky.jpg', 80), (4096, 'sky_s.jpg', 84)):
    ht = wd//2; r = oi.ImageBufAlgo.resize(s, roi=oi.ROI(0, wd, 0, ht, 0, 1, 0, 3)); c = r.get_pixels(oi.FLOAT)[:int(ht*.5625)]; c = np.clip(c*255+.5, 0, 255).astype(np.uint8); o = oi.ImageOutput.create(A[1]+'/'+name); sp_ = oi.ImageSpec(c.shape[1], c.shape[0], 3, 'uint8'); sp_.attribute('Compression', f'jpeg:{q_}'); o.open(A[1]+'/'+name, sp_); o.write_image(np.ascontiguousarray(c)); o.close(); print(name, c.shape, os.path.getsize(A[1]+'/'+name)//1000, 'KB')
