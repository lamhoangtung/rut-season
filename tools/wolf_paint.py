"""Coat of the grey wolf as functions of a point on the skin at rest. Every guard hair is banded: a grey-brown root, a pale band and
often a black tip, so a coat is described by three colours and by how many of the hairs end in black.
Coats: grey, black (silvering on the flanks, as the black wolves of Yellowstone do with age) and tawny (ochre under a black saddle)."""
import numpy as np, math, ctypes, os
import wolf_sdf as E
from wolf_field import ss
HD = E.HEAD
_C = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'strands.so'))
def fbm(p, o=3):
    q = np.ascontiguousarray(p, np.float64); r = np.empty(len(q)); _C.paintnoise(ctypes.c_int64(len(q)), q.ctypes.data_as(ctypes.c_void_p), o, r.ctypes.data_as(ctypes.c_void_p)); return r
C = lambda *c: np.array(c, float)
mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]
A = np.array([.50, 1.140]); nd = HD.P-A; NL = float(np.hypot(*nd)); nd = nd/NL
B, TIP = np.array(E.H3(*E.EAR['base'])), np.array(E.H3(*E.EAR['tip'])); EA = TIP-B; EL = float(np.linalg.norm(EA)); EA = EA/EL
EF = np.array(E.EARF); EF -= EA*(EF@EA); EF /= np.linalg.norm(EF); ES = np.cross(EA, EF)
TAIL = np.array([[1.290, -.680], [1.235, -.758], [1.110, -.812], [.950, -.842], [.800, -.850], [.680, -.843], [.550, -.824]])
def near(p, tubes):
    q = np.array(p, float); q[:, 0] = np.abs(q[:, 0]); d = np.full(len(q), 9.)
    for a, b, ra, rb in tubes: a, b = np.array(a), np.array(b); ba = b-a; t = np.clip((q-a)@ba/(ba@ba), 0, 1); d = np.minimum(d, np.linalg.norm(q-a-t[:, None]*ba, axis=1)-(ra+(rb-ra)*t))
    return d
def tail(p):
    """how far down the tail (0 root, 1 tip) and how much a point belongs to it"""
    q = p[:, [1, 2]]; best = np.full(len(p), 9.); s = np.zeros(len(p)); L = np.linalg.norm(np.diff(TAIL, axis=0), axis=1); at = np.concatenate([[0], np.cumsum(L)])/L.sum()
    for i in range(len(TAIL)-1): a, b = TAIL[i], TAIL[i+1]; t = np.clip((q-a)@(b-a)/((b-a)@(b-a)), 0, 1); d = np.hypot(np.linalg.norm(q-a-t[:, None]*(b-a), axis=1), p[:, 0]); w = d < best; best = np.where(w, d, best); s = np.where(w, at[i]+(at[i+1]-at[i])*t, s)
    return s, ss(.112, .094, best)*ss(.03, .13, s)*(p[:, 2] < -.69)
def masks(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; u, v = HD.coords(p); cu, cv = HD.unJ(u, v); n, n2, n3 = fbm(p*6)-.5, fbm(p*19+5)-.5, fbm(p*52+9)-.5; m = dict(x=x, y=y, z=z, u=u, v=v, cu=cu, cv=cv, n=n, n2=n2, n3=n3)
    s = ((z-A[0])*nd[0]+(y-A[1])*nd[1])/NL; t = -(z-A[0])*nd[1]+(y-A[1])*nd[0]; m['s'], m['t'] = s, t                       # along the neck, and up from its middle
    vh = np.where(u > .10, np.maximum(v, cv), v)                             # the jaw is modelled hanging open: where it is with the mouth shut
    m['head'] = ss(-.05, .05, u+n2*.05)*ss(-.03, .02, vh+.215-.25*np.maximum(u-.2, 0)-.5*np.maximum(.08-u, 0))*(y > 1.05)
    m['tail'], m['on'] = tail(p)
    q = np.column_stack([x, y, z])-B; h = q@EA/EL; f = q@EF; side = q@ES; m['h'] = h; m['ear'] = ss(.02, .14, h)*ss(.105, .085, np.linalg.norm(q-np.outer(h*EL, EA), axis=1)); m['cup'] = f; m['es'] = side
    dp = np.interp(h, *E.EARD); w = np.interp(h, *E.EARW); k = np.clip(side/w, -1, 1); m['inner'] = ss(-.0015, .0025, f-(-dp*(1-k*k)+.012*k*(1-h))-.016*ss(.30, .04, h)*k*k)*ss(1.10, .96, np.abs(side)/w)*(1-ss(.20, .06, h)*ss(.35, .70, np.abs(side)/w))*m['ear']; m['rim'] = np.maximum(ss(.78, .97, np.abs(side)/w), ss(.86, .97, h))*m['ear']
    m['fore'] = ss(.84, .66, y+n*.08)*(z > .22); m['hind'] = np.maximum(ss(.88, .62, y+n*.08), 0)*(z < -.05)*(1-m['on'])*ss(-.16, -.26, z)
    m['leg'] = np.maximum(m['fore'], m['hind'])
    return m
def parts(p, m):
    """bare skin, each 0..1: nose, nostril, rim of the lips, inside of the mouth, claw, sole, rim of the eye"""
    x, u, v, cu, cv, n2, n3 = (m[k] for k in ('x', 'u', 'v', 'cu', 'cv', 'n2', 'n3')); on = m['y'] > 1.0; e = 1e-9
    wide = np.interp(v, [-.052, -.036, -.022, -.008, .010, .024, .030], [.0050, .0090, .0250, .0450, .0470, .0370, .0130]); pad = ss(.003, -.003, x-wide+n3*.006)*ss(.4800, .4870, u+n3*.008+.10*np.maximum(-.01-v, 0)-.18*np.maximum(v, 0))*on*ss(-.056, -.048, v)
    k = np.nonzero(on & (u > .46) & (v > -.05))[0]; d = np.full(len(p), 9.); d[k] = near(p[k], E.NOSTRIL); hole = ss(.0012, -.0030, d)
    k = np.nonzero(on & (u > .14) & (cv > -.17))[0]; ins = np.zeros(len(p)); q = p[k]; ins[k] = ss(.0030, .0008, E.mouth(q[:, 0], q[:, 1], q[:, 2]))
    lipped = ss(-.022, .000, HD.corner_ahead(p[:, 1], p[:, 2]))*on; up = np.abs(v-HD.lipline(u))+9*(u > .515); lo = np.abs(cv-HD.lipline(cu))+9*(cu > .505); lip = np.maximum(ss(.0062, .0028, up+n3*.006), ss(.0095, .0045, lo+n3*.008))*lipped*(u > .24)
    k = np.nonzero(p[:, 1] < .215)[0]; claw = np.zeros(len(p)); c = np.full(len(p), 9.); c[k] = near(p[k], E.CLAWS); claw = ss(.0022, .0004, c); sole = ss(.016, .009, p[:, 1]+n3*.006)*(1-claw)
    a, b = u-E.EYE[1]-.0215*E.LOOK[1], v-E.EYE[2]-.0215*E.LOOK[2]; al, ac = a*.82-b*.572, a*.572+b*.82; m['al'], m['ac'] = al, ac; eye = np.sqrt((np.where(al > 0, al/.0245, al/.0225))**2+(ac/.0135)**2); m['eye'] = np.where((x > .03) & on, eye, 9); rim = ss(1.02, .86, m['eye']+n3*.2)
    return dict(pad=pad, hole=hole, lip=lip*(1-ins), ins=ins, claw=claw, sole=sole, rim=rim)
def bare(b): return np.maximum.reduce([b[k] for k in ('pad', 'hole', 'lip', 'ins', 'claw', 'sole', 'rim')])

SPEC = {   # root, band, tip of the hairs of each region
 'grey':  dict(flank=((116, 111, 106), (178, 172, 164), (50, 47, 46)), saddle=((84, 80, 77), (138, 132, 125), (25, 23, 24)), belly=((192, 186, 177), (214, 208, 199), (186, 178, 168)), leg=((184, 176, 164), (206, 198, 186), (174, 164, 150)), ochre=(158, 142, 124), face=(230, 225, 216), brow=(130, 124, 117), dark=(38, 34, 33), bridge=(118, 110, 102), earback=(124, 110, 96), muz=(228, 222, 212), black=0),
 'tawny': dict(flank=((156, 122, 88), (208, 172, 126), (58, 42, 32)), saddle=((104, 82, 64), (186, 150, 110), (24, 20, 18)), belly=((206, 188, 160), (224, 208, 182), (204, 178, 144)), leg=((190, 152, 108), (212, 177, 132), (184, 138, 90)), ochre=(188, 124, 70), face=(236, 224, 204), brow=(164, 128, 92), dark=(42, 33, 28), bridge=(158, 112, 72), earback=(172, 114, 66), muz=(230, 218, 198), black=0),
 'black': dict(flank=((58, 54, 53), (104, 99, 95), (22, 20, 21)), saddle=((36, 33, 33), (52, 48, 47), (14, 13, 14)), belly=((88, 83, 80), (122, 116, 111), (52, 48, 47)), leg=((56, 52, 51), (88, 83, 80), (30, 27, 27)), ochre=(74, 64, 58), face=(112, 106, 101), brow=(62, 57, 55), dark=(20, 18, 18), bridge=(40, 36, 35), earback=(40, 35, 34), muz=(120, 113, 108), black=1)}
def coat(p, kind='grey'):
    """colours of root, band and tip of a hair rooted at p, the share of hairs with a dark tip, and the masks"""
    S = SPEC[kind]; m = masks(p); b = parts(p, m); x, y, z, u, v, n, n2, n3, s, t = (m[k] for k in ('x', 'y', 'z', 'u', 'v', 'n', 'n2', 'n3', 's', 't')); K = {k: np.array(c, float) for k, c in S.items() if k != 'black'}
    R = [np.repeat(K['flank'][i][None], len(p), 0) for i in range(3)]; amt = np.full(len(p), .34)
    def lay(w, cols, a):
        nonlocal amt
        for i in range(3): R[i] = mix(R[i], cols[i] if np.ndim(cols) == 2 else cols, w)
        amt = amt*(1-w)+a*w
    # the cape: over the back, down behind the shoulder in a dark wedge, up along the top of the neck; a pale saddle mark lies behind it
    edge = 1.235+n*.16+n2*.07-.050*np.exp(-((z-.32)/.09)**2)+.045*np.exp(-((z-.12)/.07)**2)+.03*ss(-.35, -.6, z); cape = ss(edge-.075, edge+.055, y)*ss(1.0, .7, s)*(1-m['on'])
    lay(ss(1.02, .84, y+n*.14+n2*.05)*ss(.95, .80, z)*.55, K['belly'], .10); lay(cape, K['saddle'], .74)
    lay(np.exp(-((z-.17-.10*(1.35-y))/.052)**2)*ss(1.10, 1.22, y)*(1-m['on'])*.50*(.6+.8*(n2+.5)), K['flank'], .20)
    neck = ss(.18, .42, s+n*.10)*(1-m['head']); lay(neck*ss(-.02, .10, t+n*.10)*.75, K['saddle'], .85); lay(neck*ss(-.17, -.33, t+n*.12)*.72, K['belly'], .12)
    lay(neck*np.exp(-((s-.70-n*.2)/.24)**2)*ss(-.34, -.18, t+n*.10)*ss(.14, -.03, t)*.72, K['saddle'], .76)                      # dark collar behind the cheeks
    low = np.interp(z, *E.TRUNK); lay(ss(.090, .012, y-low+n*.07)*ss(-.86, -.70, z)*ss(.95, .80, z)*(1-m['on']), K['belly'], .05)
    lay(ss(-.60, -.74, z+n*.05)*ss(.78, .92, y)*ss(1.30, 1.18, y)*(1-m['on'])*.40, K['belly'], .25)                       # pale breeches either side of the tail
    # legs: pale in front and inside, ochre outside, a dark stripe down the front of the foreleg
    leg = m['leg']; inner = np.where(z > 0, ss(.100, .070, x), ss(.105, .065, x)); lay(leg, K['leg'], .12); lay(leg*(1-inner)*ss(.10, .30, y)*(.55+n2*.8), [K['ochre']*.86, K['ochre'], K['ochre']*.8], .18); lay(leg*inner*.7, K['belly'], .03)
    lay(leg*(z > .3)*ss(.018, .004, np.abs(x-.099+n2*.012))*ss(0, .012, z-np.interp(y, [.12, .3, .6, .8], [.552, .528, .515, .515]))*ss(.20, .30, y)*ss(.70, .52, y)*.60, K['saddle'], .7)
    lay(leg*ss(.17, .08, y+n2*.05)*.40, K['belly'], .05)
    # tail: dark along the top, a black smudge over the gland, a black tip
    o, h = m['on'], m['tail']; lay(o, K['flank'], .5); top = ss(-.02, .05, (z+np.interp(y, [.56, .80, .95, 1.11, 1.235], [.824, .850, .842, .812, .758]))*-1+n2*.05); lay(o*top*.70, K['saddle'], .92); lay(o*(1-top)*.45, K['belly'], .2)
    lay(o*np.exp(-((h-.30)/.07)**2)*ss(-.05, .03, -(z+.825))*.8, [K['dark']]*3, 1.); lay(o*ss(.78, .93, h+n2*.12), [K['dark']]*3, 1.)
    # face: pale cheeks and lips under a grizzled cap that runs down the nose; dark lines from the eye to the ear and to the muzzle
    hd = m['head']; F = [np.repeat(K['brow'][None], len(p), 0)*k for k in (.86, 1.14, .42)]; fa = np.full(len(p), .62)
    def fl(w, col, a):
        nonlocal fa
        w = np.clip(w, 0, 1)
        for i, k in enumerate((.95, 1.03, .92)): F[i] = mix(F[i], np.array(col)*k, w)
        fa = fa*(1-w)+a*w
    al, ac, e = m['al'], m['ac'], m['eye']; ruff = ss(.150, .040, u+n*.10+n2*.05)*ss(.100, .142, x+n2*.02)      # the ends of the ruff behind the cheeks are dark and frame the face
    line = -.004-.10*np.maximum(u-.27, 0)-.16*np.maximum(.20-u, 0); pale = ss(.022, -.022, v-line+n2*.030)*ss(.02, .09, u+n2*.05); fl(pale*(.74+.22*ss(.14, .26, u)), K['face'], .08); fl(ss(.29, .35, u)*.62, K['muz'], .06)
    fl(ruff*ss(-.27, -.16, v+n*.08)*.86, K['brow']*.58, .85)
    fl(ss(.29, .36, u)*ss(-.004, .014, v+.20*np.maximum(u-.36, 0)+n2*.020)*ss(.064, .030, x+n2*.02)*.85, K['bridge'], .45); fl(ss(.440, .485, u+n2*.03)*ss(.0, .02, v)*.30, K['dark'], .5)
    fl(np.exp(-((x-.040)/.014)**2)*ss(.205, .235, u)*ss(.275, .245, u)*ss(.030, .045, v)*.75, K['face'], .05)              # pale spot above the eye
    fl(ss(.0100, .0030, np.abs(ac+.004+.25*al+n2*.010))*ss(-.020, -.032, al)*ss(-.125, -.075, al)*.72, K['dark'], .8)          # from the outer corner back
    fl(ss(.0110, .0030, np.abs(ac+.003+n2*.008))*ss(.020, .032, al)*ss(.095, .050, al)*.70, K['dark'], .8)                    # from the inner corner down
    fl(ss(1.75, 1.25, e+n3*.6)*.55, K['face'], 0); fl(ss(1.20, 1.00, e+n3*.3), K['dark']*.6, 1)
    fl(ss(.05, .012, x+n2*.03)*ss(.10, .16, u)*ss(.30, .24, u)*ss(.06, .09, v)*.60, K['dark'], .9)                             # dark middle of the forehead
    fl(ss(-.150, -.185, m['cv']+n2*.03)*ss(.40, .34, u)*.5, K['belly'][1], .1); fl(ss(.36, .42, m['cu'])*(m['cv'] < HD.lipline(m['cu']))*(v < HD.lipline(u)-.01)*.9, K['muz'], .02)
    spots = ss(.62, .72, fbm(p*150+3, 2))*ss(.38, .41, u)*ss(.49, .46, u)*ss(-.085, -.060, v)*ss(-.012, -.026, v); fl(spots*.75, K['dark'], .5)                 # roots of the whiskers
    for i in range(3): R[i] = mix(R[i], F[i], hd)
    amt = amt*(1-hd)+fa*hd
    # ears: warm behind, pale inside, dark rim
    er = m['ear']; lay(er*(1-m['inner']), [K['earback']*.8, K['earback'], K['earback']*.7], .35); lay(er*m['inner'], [K['face']*.52, K['face']*.62, K['face']*.66], 0); lay(er*m['inner']*ss(.62, .30, m['h'])*ss(-.012, -.034, m['cup'])*.72, [K['dark']*1.6]*3, 0); lay(er*m['rim']*.85, [K['dark']]*3, 1)
    w = 1+.10*n+.10*n2; R = [c*w[:, None] for c in R]
    skin = np.repeat(C(38, 33, 33)[None], len(p), 0); skin = mix(skin, C(13, 11, 12), b['pad']); skin = mix(skin, C(26, 22, 22), b['lip']); skin = mix(skin, C(9, 6, 6), b['hole']); skin = mix(skin, C(44, 39, 38), b['sole']); skin = mix(skin, C(40, 34, 31)*(.8+.5*fbm(p*140, 2))[:, None], b['claw'])
    rho = np.hypot(u-HD.JH[0], v-HD.JH[1]); k = C(168, 104, 98)[None]*(.84+.32*fbm(p*50+3))[:, None]; k = mix(k, C(44, 32, 32), ss(.50, .66, fbm(p*26+9))*.45); k = mix(k, C(30, 23, 23), ss(.0200, .0060, n2*.010+np.minimum(np.abs(v-HD.lipline(u)), np.abs(m['cv']-HD.lipline(m['cu']))))); k = k*(.20+.80*ss(.09, .24, rho))[:, None]; skin = mix(skin, k, b['ins'])
    g = bare(b); R = [np.clip(mix(c, skin, g), 3, 250) for c in R]; m['bare'] = g
    return R[0], R[1], R[2], amt*(1-g), m, b
def fur(p, nrm, m=None, b=None):
    """length of the hair (m at rig size) and the way it is combed"""
    m = m or masks(p); b = b or parts(p, m); y, z, x, u, v, s, t = (m[k] for k in ('y', 'z', 'x', 'u', 'v', 's', 't')); L = np.full(len(p), .058); hd, leg, on = m['head'], m['leg'], m['on']
    L = L+.026*ss(1.18, 1.34, y); mane = ss(.0, .25, s)*(1-hd); L = L+(.092+.026*ss(-.05, -.25, t)-L)*mane; low = np.interp(z, *E.TRUNK); L = L+(.074-L)*ss(.10, .02, y-low)*(z < .55); L = L+(.082-L)*ss(-.58, -.70, z)*ss(.74, .90, y)*(1-on)
    legs = np.where(z > 0, ss(.80, .60, y), ss(.80, .52, y)*(1-on)*ss(-.10, -.25, z)); L = L+((.017+.012*ss(.35, .65, y))-L)*legs; L = L-.006*ss(.16, .08, y)*legs
    L = L+(.034*ss(.024, .0, z-np.interp(y, [.25, .43, .60, .75], [.478, .452, .425, .400]))*ss(.28, .45, y))*(z > .2)*legs                         # feathers down the back of the foreleg
    L = L+(.092-.030*ss(.85, 1, m['tail'])-L)*on
    hl = .0085+.034*ss(.15, .02, u)*ss(.085, .140, x)+.030*ss(.22, .05, u)+.028*ss(-.04, -.15, v)*ss(.18, .06, u)+.012*ss(.05, .09, v)*ss(.27, .20, u); hl = np.where(u > .28, .0085-.0035*ss(.34, .46, u), hl); L = L+(hl-L)*hd; L = L*np.where(m['eye'] < 3, ss(1.0, 2.3, m['eye']), 1)
    L = L+(np.where(m['inner'] > .5, .012+.026*ss(.75, .2, m['h']), .0105)-L)*m['ear']; L = L*(1-bare(b)); L = np.where((y < .05), np.minimum(L, .010), L)*ss(.0, .012, y)
    d = np.zeros_like(p, float); d[:, 1] = -.28; d[:, 2] = -1.
    def to(w, vec): d[:] = d*(1-w[:, None])+np.array(vec)*w[:, None]
    to(ss(1.10, .80, y)*.6, (0, -.75, -.65)); to(mane, (0, -.62, -.70)); to(mane*ss(.05, -.22, t), (0, -.95, -.32)); to(ss(-.60, -.74, z)*(1-on), (0, -.95, -.30)); to(legs, (0, -1, -.12)); to(legs*ss(.10, .05, y), (0, -.35, 1.0))
    i = np.clip(np.searchsorted([-1.235, -1.11, -.95, -.80, -.68], -y), 0, 5); seg = np.diff(TAIL, axis=0); seg /= np.linalg.norm(seg, axis=1, keepdims=True); td = np.column_stack([np.zeros(len(p)), seg[i]]); d = d*(1-on[:, None])+td*on[:, None]
    back = np.array([0, -HD.hd[1], -HD.hd[0]]); up = np.array([0, HD.hu[1], HD.hu[0]]); fd = back[None]*1.+np.sign(p[:, 0])[:, None]*np.array([1., 0, 0])*(.55*ss(.34, .20, u))[:, None]-up[None]*(.55*ss(.0, -.10, v)*ss(.36, .22, u))[:, None]; d = d*(1-hd[:, None])+fd*hd[:, None]
    ed = np.repeat(EA[None], len(p), 0); ed[:, 0] *= np.sign(p[:, 0]); d = d*(1-m['ear'][:, None])+ed*m['ear'][:, None]
    d -= nrm*(d*nrm).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; return L, d
def gloss(b): return np.maximum.reduce([.62*b['pad'], .55*b['lip'], .50*b['ins'], .34*b['claw'], .30*b['rim'], .16*b['sole']])*(1-.9*b['hole'])
