"""python graze_bake.py <arguments, see graze_field.py>
Second half of the workshop, without Blender (its own Python has all that is needed): paints coat and relief straight from the sculpt and packs
the mesh in the elk's coordinates into <out dir>/elk-mesh.js; graze_form.mjs then gives it its proportions. KEEPTEX=1: no textures"""
import sys, json, base64, pickle, os
sys.path.insert(0, sys.argv[1])
from graze_field import *
n_ex = lambda X: int(np.argmax(X['k'][:, 0] != idx['head']))          # where the horns end and the ears begin
globals().update(pickle.load(open(OUT+'/stage.pkl', 'rb'))); nv = len(co); JO = E.JOINTS
if len(XJ['p']) == n_ex(XJ)+sum(len(e_['p']) for e_ in ear):          # shape and colour of the ears may have changed since the build; their layout has not
    for q_ in ('p', 'n', 'c', 'd', 'f'): XJ[q_] = np.concatenate([XJ[q_][:n_ex(XJ)], *[e_[q_] for e_ in ear]])
if os.environ.get('KEEPTEX'): TEX = 0
edges = np.concatenate([tri[:, [0, 1]], tri[:, [1, 2]], tri[:, [2, 0]]]); edges = np.unique(np.sort(edges, 1), axis=0); deg = np.bincount(edges.ravel(), minlength=nv).astype(np.float32)
def smooth(W, it, lam):
    for _ in range(it):
        S = np.zeros_like(W); np.add.at(S, edges[:, 0], W[edges[:, 1]]); np.add.at(S, edges[:, 1], W[edges[:, 0]]); W = W+(S/deg[:, None]-W)*lam
    return W
# ------------------------------------------------ textures straight from the field
def bake(S, name, co, vn, tri, uv, shade, fill, q, only_colour=False):
    if os.environ.get('RESUME') and os.path.exists(f'{OUT}/{name}_normal_s.jpg'): log(name, 'is there already'); return   # a run that was cut off goes on
    face = np.full(S*S, -1, np.int32); bary = np.zeros((S*S, 3), np.float32); cov = np.full(S*S, -1e9, np.float32); U_ = f32(uv.reshape(-1, 6)); CL.raster(i64(len(tri)), ptr(U_), S, fl_(5.), ptr(face), ptr(bary), ptr(cov)); ii = np.nonzero(face >= 0)[0]; log(name, 'coverage', round(len(np.nonzero(cov == 0)[0])/S/S, 3))
    e1, e2 = uv[:, 1]-uv[:, 0], uv[:, 2]-uv[:, 0]; det = e1[:, 0]*e2[:, 1]-e1[:, 1]*e2[:, 0]; det = np.where(np.abs(det) < 1e-12, 1e-12, det); P1, P2 = co[tri[:, 1]]-co[tri[:, 0]], co[tri[:, 2]]-co[tri[:, 0]]
    tg = (P1*e2[:, 1:]-P2*e1[:, 1:])/det[:, None]; bt = (P2*e1[:, :1]-P1*e2[:, :1])/det[:, None]
    C8 = np.empty((S*S, 3), np.uint8); C8[:] = fill; N8 = np.empty((S*S, 3), np.uint8); N8[:] = (128, 128, 128)
    log(name, 'mm per texel', round(1000*float(np.median(np.linalg.norm(tg, axis=1)))/S, 2))
    def work(k):
        j = ii[k:k+500000]; f = face[j]; B = bary[j]; vs = tri[f]; In = np.maximum(B, 0); In /= In.sum(1, keepdims=True)+1e-9
        # the gutter round an island goes on a few millimetres past its edge and no further: on a sliver it would end up elsewhere on the animal
        out = np.linalg.norm(np.einsum('ij,ijk->ik', B-In, co[vs]), axis=1); B = In+(B-In)*np.minimum(1, .003/(out+1e-9))[:, None]
        p = np.einsum('ij,ijk->ik', B, co[vs]); n = np.einsum('ij,ijk->ik', B, vn[vs]); n /= np.linalg.norm(n, axis=1, keepdims=True)+1e-9
        T = tg[f]; T = T-n*(T*n).sum(1, keepdims=True); T /= np.linalg.norm(T, axis=1, keepdims=True)+1e-9; Bt = np.cross(n, T); Bt *= np.sign((Bt*bt[f]).sum(1, keepdims=True)); col, gb, hgt = shade(p.astype(np.float32), n, f, B); C8[j] = np.clip(col, 0, 255)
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
    A_ = c_strands(p, n, d, L*1.15, .0006+.030*L, .0045, seed); B_ = c_strands(p, n, d, np.minimum(L*.62, .022)+.002, .00055+.010*L, .0024, seed+7)
    top = np.where((A_[:, 3] > .42)[:, None], A_*1, B_*np.array([1, 1, 1, .72, 1], np.float32)); al = np.where(A_[:, 3] > .42, A_[:, 0]*L*1.15, B_[:, 0]*(np.minimum(L*.62, .022)+.002)); al = np.where(top[:, 0] < 0, 0, al)
    col = root(p-d*al[:, None]); bare = top[:, 0] < 0; f_ = (.82+.36*top[:, 1])*(.76+.38*top[:, 4])*(.84+.21*np.sqrt(np.clip(1-top[:, 2]**2, 0, 1)))*(.80+.30*np.clip(top[:, 3], 0, 1)); f_ = np.where(bare, .66, f_/.86); on = (L > .0012)
    ft = 1+(f_-1)*contrast*on; warm = (top[:, 1]-.5)*on*.035*contrast; col = col*ft[:, None]*np.stack([1+warm, np.ones_like(warm), 1-warm], 1)
    T_ = np.cross(n, d); g_ = n+(T_*(top[:, 2]*.55*(~bare))[:, None]-d*((.30-.45*top[:, 4])*(~bare))[:, None])*(on*contrast)[:, None]*.9
    return col, g_, np.where(bare | ~on, 0, np.clip(top[:, 3], 0, 1)), on
def body_shade(p, n, f, B):
    for _ in range(2): p = p-grad(p, FINE)*np.clip(samp(p), -.004, .004)[:, None]
    gn = grad(p, FINE*1.1); L, d = A.fur(p.astype(np.float64), gn); w_ = np.stack([c_fbm(p, 9, 3, 50+k)-.5 for k in range(3)], 1)*(.75*ss_(.012, .03, L))[:, None]; d = d+w_; d -= gn*(d*gn).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; p = f32(p); d = f32(d)
    def par(fn, q):
        with ThreadPoolExecutor(8) as ex: return list(ex.map(lambda k: fn(q[k].astype(np.float64)), np.array_split(np.arange(len(q)), 8)))
    root = lambda q: np.concatenate([x_[0] for x_ in par(A.colour, q)])
    def bits(q): _c, m, ins = A.colour(q); return np.stack([*K.faceparts(q, m)[:4], ins, m['horn'], K.hornparts(q)[1]], 1)
    pad, rim, hole, lip, ins, horn, down = np.concatenate(par(bits, p)).T; y = p[:, 1]; limb = K.ss(.80, .55, y)*(1-horn)
    col, gb, hg, on = furpaint(root, p, gn, d, L, 3, np.where(L > .035, 1.0, .62+.18*limb))
    # short coat of the legs: streaks that run down the limb, and a sheen that breaks along them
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
    leather = lambda q: ss_(.0, .30, c_cells(q, 330, 5)[:, 0])*.75+ss_(.0, .5, c_cells(q, 800, 6)[:, 0])*.25
    wet = np.maximum(pad, np.maximum(rim, lip)*.8); lea = leather(p); col = col*(1+wet*((lea-.8)*.50+(peb-.5)*.30))[:, None]; gb = gb-bump(leather, .0005)*(wet*.34)[:, None]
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
if TEX: bake(TEX, A.NAME, co.astype(np.float32), vn.astype(np.float32), tri, uv, body_shade, A.FILL, 82)
log('textures')
# ------------------------------------------------ split vertices on UV seams
key = np.round(uv.reshape(-1, 2)*16384).astype(np.int64); kk = tri.ravel().astype(np.int64)*(1 << 34)+key[:, 0]*(1 << 17)+key[:, 1]
_, first, inv = np.unique(kk, return_index=True, return_inverse=True); src = tri.ravel()[first]; body_i = inv.reshape(-1, 3)
fl, fd = A.fur(co.astype(float), vn); fl = smooth(fl[:, None].astype(np.float32), 2, .5)[:, 0]; _c0 = A.colour(co.astype(float)); _f = K.faceparts(co.astype(float), _c0[1]); fl *= 1-np.maximum.reduce(_f)
# above .04 the skin shader draws leather or horn, so the lining of the mouth stays out of it
gloss = np.maximum.reduce([.60*_f[0], .55*_f[1]*(1-_f[2]), .55*_f[3]*(1-_f[4]), .32*_c0[1]['horn']])
ki, kw = top4(Wt); parts = []
vcol = np.clip(_c0[0], 0, 255)
parts.append(dict(name='body', p=co[src], n=vn[src], uv=uv.reshape(-1, 2)[first], c=vcol[src], k=ki[src], w=kw[src], f=fl[src], d=fd[src], i=body_i, g=gloss[src]))
# ------------------------------------------------ horns and ears
AN = {s_: hornfield(s_) for s_ in (1, -1)}
SEG = {s_: np.concatenate([np.concatenate([l_[:-1], l_[1:], np.full((len(l_)-1, 1), i_)], 1) for i_, l_ in enumerate(HORNS[s_])]) for s_ in (1, -1)}
def ex_shade(p, n, f, B):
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
        D_, l0 = AN[s_]; gn = grad(q, ah*1.2, D_, l0, ah); T_ = T_-gn*(T_*gn).sum(1, keepdims=True); T_ /= np.linalg.norm(T_, axis=1, keepdims=True)+1e-6; X_ = f32(np.cross(gn, T_)); q = f32(q)
        u_, v_ = K.headcoords(q); HO = A.HORN; far_ = np.linalg.norm(q-HO['base'], axis=1); base = ss_(HO['dark'], .0, far_); burr = ss_(HO['burr'], HO['burr']*.6, far_)*(HO['burr'] > 0); tipw = ss_(*HO['tip'], R_+(c_fbm(q, 30, 2, 5)-.5)*.004)
        gr = c_lic(q, T_, 210, .035, 12, 5)*.6+c_lic(q, T_, 520, .018, 8, 6)*.4; e_ = .0011; g1 = (c_lic(q+X_*e_, T_, 210, .035, 12, 5)-c_lic(q-X_*e_, T_, 210, .035, 12, 5))*.6+(c_lic(q+X_*e_*.5, T_, 520, .018, 8, 6)-c_lic(q-X_*e_*.5, T_, 520, .018, 8, 6))*.4
        pearl = c_fbm(q, 150, 2, 14); pg = np.stack([c_fbm(q+np.eye(3, dtype=np.float32)[j]*.0015, 150, 2, 14)-c_fbm(q-np.eye(3, dtype=np.float32)[j]*.0015, 150, 2, 14) for j in range(3)], 1); pg -= gn*(pg*gn).sum(1, keepdims=True); blot = c_fbm(q, 11, 3, 31)
        c_ = np.repeat(K.C(*HO['colours'][0])[None], len(q), 0); mx = lambda A, B, w: A*(1-w[:, None])+B*w[:, None]
        c_ = mx(c_, K.C(*HO['colours'][1]), ss_(.42, .62, blot)*.7); c_ = mx(c_, K.C(*HO['colours'][2]), base*.75); c_ = mx(c_, K.C(*HO['colours'][3]), base*ss_(.5, .7, blot)*.35)
        gk = HO.get('grain', 1); c_ = c_*(1-.54*gk+1.02*gk*ss_(.26, .74, gr))[:, None]; c_ = c_*(1+(pearl-.5)*(.5*base+.9*burr))[:, None]; c_ = mx(c_, K.C(168, 140, 106), burr*ss_(.52, .72, pearl)*.75)
        c_ = mx(c_, K.C(*HO['colours'][4])*(.86+.24*gr)[:, None], tipw); c_ = mx(c_, K.C(170, 146, 122), ss_(.60, .78, gr)*(1-base)*.35)
        occ = np.clip((.02-samp(q+gn*.02, D_, (0, 0, 0), l0, ah))/.02, 0, 1); c_ = c_*(1-.35*occ)[:, None]; g_ = gn-X_*(g1*(1-.75*tipw)*3.4)[:, None]-pg*((base*1.3+burr*3.0))[:, None]; g_[:, 0] *= s_; col[k] = c_; gb[k] = g_; hg[k] = 1
    k = np.nonzero(f >= n_ant)[0]
    if len(k):
        q = f32(p[k]); sd_ = np.sign(q[:, 0]); ax = np.array(A.EAR['axis'], float); ax /= np.linalg.norm(ax); dr = np.array(headpt(ax[0], -ax[1], ax[2]))-np.array(headpt(0, 0, 0)); d_ = np.repeat(dr[None], len(q), 0); d_[:, 0] *= sd_; N_ = n[k]; d_ = d_-N_*(d_*N_).sum(1, keepdims=True); d_ += (np.stack([c_fbm(q, 40, 2, 60+j) for j in range(3)], 1)-.5)*.6; d_ -= N_*(d_*N_).sum(1, keepdims=True); d_ /= np.linalg.norm(d_, axis=1, keepdims=True)+1e-6
        vc = np.einsum('ij,ijk->ik', B[k], XJ['c'][XJ['i'][f[k]]])
        c_, g_, h_, _o = furpaint(lambda r_: vc, q, N_, f32(d_), np.full(len(q), .016), 91, .95); col[k] = c_; gb[k] = g_; hg[k] = h_
    return col, gb, hg
if TEX: bake(1024, A.NAME+'2', XJ['p'].astype(np.float32), f32(XJ['n']), XJ['i'], xuv, ex_shade, (110, 96, 84), 84)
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
    c = np.array(E.JOINTS['eye'+S_][1]); V, I = sphere(None, 1, 36, 26); look = np.array([s_*.86, -.04, .50]); look /= np.linalg.norm(look)
    up = np.array([0, E.hu[1], E.hu[0]]); al = np.array([0, E.hd[1], E.hd[0]]); zz = V@look; a1 = V@al; b1 = V@up
    pup = K.ss(1.12, .92, np.sqrt((a1/.44)**2+(b1/.20)**2))*(zz > 0); iris = K.ss(.72, .64, np.sqrt(a1**2+b1**2))*(zz > 0)
    white = K.ss(.34, .20, zz)       # only comes out from under the lids when the ball turns: at rest it looks out over its whole opening with the iris and its dark rim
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
blob = bytearray(); meta = dict(joints=[[n, idx[JO[n][0]] if JO[n][0] else -1, *[round(float(c), 5) for c in JO[n][1]]] for n in names], jawOpen=E.JAW_OPEN, half=[[idx[n+S], idx[q+S], .5] for S in 'LR' for n, (p, q) in E.HALF.items()], parts=[])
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
open(OUT+'/elk-mesh.js', 'w').write('export const META = '+json.dumps(meta)+';\nexport const DATA = "'+base64.b64encode(bytes(blob)).decode()+'";\n'); log('packed', len(blob))
