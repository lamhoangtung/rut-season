"""Coat of a grizzly as functions of a point on the skin at rest. Dark brown hair whose ends are bleached to straw and silver where the
sun and the wind get at them: over the hump, the shoulders and the back of the neck, and most of all on the face. The legs stay almost
black, the muzzle is short-haired and pale. A coat is described by the colours of root, middle and tip, and the share of hairs with a pale tip."""
import numpy as np, math, ctypes, os
import bear_sdf as E
from wolf_field import ss
HD = E.HEAD
_C = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'strands.so'))
def fbm(p, o=3):
    q = np.ascontiguousarray(p, np.float64); r = np.empty(len(q)); _C.paintnoise(ctypes.c_int64(len(q)), q.ctypes.data_as(ctypes.c_void_p), o, r.ctypes.data_as(ctypes.c_void_p)); return r
C = lambda *c: np.array(c, float)
mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]
B, _, EA, EL, EF, ES = E.ear_axes()
A = np.array([.48, 1.110]); nd = HD.P-A; NL = float(np.hypot(*nd)); nd = nd/NL
TAIL = np.array([[1.090, -1.030], [1.010, -1.085], [.950, -1.105]])
def near(p, tubes):
    q = np.array(p, float); q[:, 0] = np.abs(q[:, 0]); d = np.full(len(q), 9.)
    for a, b, ra, rb in tubes: a, b = np.array(a), np.array(b); ba = b-a; t = np.clip((q-a)@ba/(ba@ba), 0, 1); d = np.minimum(d, np.linalg.norm(q-a-t[:, None]*ba, axis=1)-(ra+(rb-ra)*t))
    return d
def tail(p):
    """how far down the tail (0 root, 1 tip) and how much a point belongs to it"""
    q = p[:, [1, 2]]; best = np.full(len(p), 9.); s = np.zeros(len(p)); L = np.linalg.norm(np.diff(TAIL, axis=0), axis=1); at = np.concatenate([[0], np.cumsum(L)])/L.sum()
    for i in range(len(TAIL)-1):
        a, b = TAIL[i], TAIL[i+1]; t = np.clip((q-a)@(b-a)/((b-a)@(b-a)), 0, 1); d = np.hypot(np.linalg.norm(q-a-t[:, None]*(b-a), axis=1), p[:, 0]); w = d < best; best = np.where(w, d, best); s = np.where(w, at[i]+(at[i+1]-at[i])*t, s)
    return s, ss(.105, .070, best)*ss(.05, .35, s)*(p[:, 2] < -1.00)
def masks(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; u, v = HD.coords(p); cu, cv = HD.unJ(u, v); n, n2, n3 = fbm(p*5)-.5, fbm(p*17+5)-.5, fbm(p*52+9)-.5; m = dict(x=x, y=y, z=z, u=u, v=v, cu=cu, cv=cv, n=n, n2=n2, n3=n3)
    s = ((z-A[0])*nd[0]+(y-A[1])*nd[1])/NL; t = -(z-A[0])*nd[1]+(y-A[1])*nd[0]; m['s'], m['t'] = s, t                       # along the neck, and up from its middle
    vh = np.where(u > .12, np.maximum(v, cv), v)                                                                              # the jaw is modelled hanging open: where it is with the mouth shut
    m['head'] = ss(-.05, .06, u+n2*.05)*ss(-.03, .02, vh+.250-.25*np.maximum(u-.22, 0)-.5*np.maximum(.08-u, 0))*(y > .74)*(z > .84)
    m['tail'], m['on'] = tail(p)
    q = np.column_stack([x, y, z])-B; h = q@EA/EL; f = q@EF; side = q@ES; m['h'] = h; m['ear'] = ss(.06, .22, h)*ss(.116, .094, np.linalg.norm(q-np.outer(h*EL, EA), axis=1)); m['cup'] = f; m['es'] = side
    dp = np.interp(h, *E.EARD); w = np.interp(h, *E.EARW); k = np.clip(side/w, -1, 1); m['inner'] = ss(-.0015, .0030, f-(-dp*(1-k*k)+.012*k*(1-h)))*m['ear']; m['rim'] = np.maximum(ss(.74, .97, np.abs(side)/w), ss(.82, .97, h))*m['ear']
    m['fore'] = ss(.74, .52, y+n*.08)*(z > .20); m['hind'] = ss(.72, .48, y+n*.08)*(z < -.15)*(1-m['on']); m['leg'] = np.maximum(m['fore'], m['hind'])
    return m
def parts(p, m):
    """bare skin, each 0..1: nose, nostril, rim of the lips, inside of the mouth, claw, sole, rim of the eye"""
    x, u, v, cu, cv, n2, n3 = (m[k] for k in ('x', 'u', 'v', 'cu', 'cv', 'n2', 'n3')); on = (m['y'] > .74) & (m['z'] > 1.0); x = x/HD.size
    wide = np.interp(v, [-.082, -.060, -.034, -.012, .012, .031, .039], [.0050, .0100, .0280, .0530, .0560, .0440, .0150]); pad = ss(.003, -.003, x-wide+n3*.006)*ss(.5180, .5255, u+n3*.008+.10*np.maximum(-.012-v, 0)-.18*np.maximum(v, 0))*on*ss(-.086, -.074, v)
    k = np.nonzero(on & (u > .49) & (v > -.06))[0]; d = np.full(len(p), 9.); d[k] = near(p[k], E.NOSTRIL); hole = ss(.0014, -.0034, d)
    k = np.nonzero(on & (u > .14) & (cv > -.21))[0]; ins = np.zeros(len(p)); q = p[k]; ins[k] = ss(.0030, .0008, E.mouth(q[:, 0], q[:, 1], q[:, 2]))
    lipped = ss(-.022, .000, HD.corner_ahead(p[:, 1], p[:, 2]))*on; up = np.abs(v-HD.lipline(u))+9*(u > .552); lo = np.abs(cv-HD.lipline(cu))+9*(cu > .540); lip = np.maximum(ss(.0095, .0045, up+n3*.007), ss(.0180, .0090, lo+n3*.012))*lipped*(u > .26)
    k = np.nonzero(p[:, 1] < .11)[0]; claw = np.zeros(len(p)); c = np.full(len(p), 9.); c[k] = near(p[k], E.CLAWS); claw = ss(.0022, .0004, c); sole = ss(.020, .010, p[:, 1]+n3*.008)*(1-claw)
    a, b = u-E.EYE[1], v-E.EYE[2]; al, ac = a*.912-b*.410, a*.410+b*.912; m['al'], m['ac'] = al, ac; eye = np.sqrt((np.where(al > 0, al/.0195, al/.0175))**2+(ac/.0115)**2); m['eye'] = np.where((x > .05) & on, eye, 9); rim = ss(1.05, .86, m['eye']+n3*.2)
    return dict(pad=pad, hole=hole, lip=lip*(1-ins), ins=ins, claw=claw, sole=sole, rim=rim)
def bare(b): return np.maximum.reduce([b[k] for k in ('pad', 'hole', 'lip', 'ins', 'claw', 'sole', 'rim')])

SPEC = {   # root, middle, tip of the hairs of each region
 'brown': dict(flank=((42, 31, 24), (82, 60, 43), (142, 113, 80)), hump=((48, 36, 28), (96, 72, 51), (190, 160, 118)), belly=((36, 28, 23), (62, 45, 34), (92, 68, 48)), leg=((32, 25, 21), (54, 40, 31), (80, 59, 44)),
               crown=((56, 41, 30), (98, 73, 51), (156, 126, 91)), cheek=((60, 44, 32), (108, 82, 57), (170, 140, 102)), muzzle=((96, 72, 51), (128, 99, 71), (146, 117, 86)), dark=(40, 30, 25), earback=(88, 65, 45))}
def coat(p, kind='brown'):
    """colours of root, middle and tip of a hair rooted at p, the share of hairs with a pale tip, and the masks"""
    S = SPEC[kind]; m = masks(p); b = parts(p, m); x, y, z, u, v, n, n2, n3, s, t = (m[k] for k in ('x', 'y', 'z', 'u', 'v', 'n', 'n2', 'n3', 's', 't')); K = {k: np.array(c, float) for k, c in S.items()}
    R = [np.repeat(K['flank'][i][None], len(p), 0) for i in range(3)]; amt = np.full(len(p), .22)
    def lay(w, cols, a):
        nonlocal amt
        w = np.clip(w, 0, 1)
        for i in range(3): R[i] = mix(R[i], cols[i] if np.ndim(cols) == 2 else cols, w)
        amt = amt*(1-w)+a*w
    lay(ss(1.00, .74, y+n*.16)*.75, K['belly'], .08)
    # pale tips: over the hump and down the shoulder, thinner along the back
    cape = ss(1.06, 1.30, y+n*.20+n2*.05); lay(cape*ss(-.30, .16, z+n*.2)*ss(1.05, .80, s), K['hump'], .62); lay(cape*ss(.0, -.35, z)*.55, K['hump'], .36)
    lay(ss(.12, .22, z)*ss(.62, .50, z)*ss(.90, 1.10, y+n*.12)*.40, K['hump'], .45)
    lay(np.exp(-((z-.10-.10*(1.3-y))/.075)**2)*ss(.80, 1.0, y)*ss(1.42, 1.28, y)*.45*(.6+.8*(n2+.5)), K['belly'], .10)             # dark behind the shoulder
    neck = ss(.10, .40, s+n*.10)*(1-m['head']); lay(neck*ss(-.20, .06, t+n*.12)*.70, K['hump'], .55); lay(neck*ss(-.16, -.36, t+n*.12)*.70, K['belly'], .12)
    # the gold of the face runs out over the ruff, there is no edge where the head ends
    lay(ss(.10, 1.04, s+n*.24+n2*.12)*ss(-.58, -.16, t+n*.12)*.78, K['cheek'], .50)
    lay(m['leg'], K['leg'], .06); lay(m['leg']*ss(.14, .06, y+n2*.05)*.4, [K['dark']]*3, .02); lay(m['on'], K['belly'], .15)
    # face
    hd = m['head']; F = [np.repeat(c[None], len(p), 0) for c in K['crown']]; fa = np.full(len(p), .50); e = m['eye']
    def fl(w, col, a):
        nonlocal fa
        w = np.clip(w, 0, 1); col = np.array(col, float)
        for i, k in enumerate((.82, 1.0, 1.12)): F[i] = mix(F[i], col[i] if col.ndim == 2 else col*k, w)
        fa = fa*(1-w)+a*w
    fl(ss(.02, -.05, v+n2*.05)*ss(.30, .20, u)*.85, K['cheek'], .60); fl(ss(.285, .345, u+n2*.03), K['muzzle'], .25)
    fl(ss(.36, .50, u+n2*.04)*ss(.004, .040, v+.10*np.maximum(u-.36, 0)+n2*.02)*.30, K['dark']*2.1, .15); fl(ss(.485, .53, u+n2*.03)*ss(-.03, .01, v)*.70, K['dark']*1.3, .1)       # darker along the top of the nose
    fl(ss(3.2, 1.2, e+n3*.6)*.66, K['dark']*1.35, .05); fl(np.exp(-((m['ac']+.004)/.016)**2)*ss(.012, .030, m['al'])*ss(.085, .045, m['al'])*.55, K['dark']*1.4, .05)     # dark round the eye and down its inner corner
    fl(ss(.040, .006, x+n2*.03)*ss(.14, .20, u)*ss(.31, .27, u)*.35, K['dark']*2, .2); fl(ss(-.165, -.205, np.maximum(v, m['cv'])+n2*.03)*ss(.44, .36, u)*.55, K['flank'], .2)
    fl(ss(.38, .44, m['cu'])*(m['cv'] < HD.lipline(m['cu']))*(v < HD.lipline(u)-.01)*.7, K['muzzle'][1]*.92, .1)
    soft = hd*ss(-.05, .16, u+n2*.06)*ss(-.02, .10, np.where(u > .12, np.maximum(v, m['cv']), v)+.250-.25*np.maximum(u-.22, 0)-.5*np.maximum(.08-u, 0)+n2*.05+.10*ss(.26, .36, u))
    for i in range(3): R[i] = mix(R[i], F[i], soft)
    amt = amt*(1-soft)+fa*soft
    er = m['ear']; lay(er*(1-m['inner']), [K['earback']*.75, K['earback'], K['earback']*1.8], .30); lay(er*m['inner'], [K['dark']*1.2, K['earback']*.8, K['earback']*1.4], .25); lay(er*m['rim']*.70, K['crown'], .5)
    w = 1+.12*n+.10*n2; R = [c*w[:, None] for c in R]
    skin = np.repeat(C(34, 29, 28)[None], len(p), 0); skin = mix(skin, C(26, 23, 23), b['pad']); skin = mix(skin, C(30, 25, 25), b['lip']); skin = mix(skin, C(8, 6, 6), b['hole']); skin = mix(skin, C(46, 39, 36), b['sole'])
    # claws are dark at the root and worn pale towards the tip
    k = np.nonzero(b['claw'] > .01)[0]
    if len(k):
        a_ = np.array([[c[0][0], c[0][1], c[0][2]] for n_ in (0, 1) for *_, c in E.TOES[n_]]); q = p[k].copy(); q[:, 0] = np.abs(q[:, 0]); d = np.min(np.linalg.norm(q[:, None]-a_[None], axis=2), 1); cl = mix(np.repeat(C(58, 46, 37)[None], len(k), 0), C(156, 134, 106), ss(.030, .105, d)); skin[k] = mix(skin[k], cl*(.85+.3*fbm(p[k]*np.array([140, 140, 30]), 2))[:, None], b['claw'][k])
    rho = np.hypot(u-HD.JH[0], v-HD.JH[1]); k = C(160, 98, 94)[None]*(.84+.32*fbm(p*50+3))[:, None]; k = mix(k, C(44, 32, 32), ss(.50, .66, fbm(p*26+9))*.45); k = mix(k, C(30, 23, 23), ss(.0240, .0070, n2*.010+np.minimum(np.abs(v-HD.lipline(u)), np.abs(m['cv']-HD.lipline(m['cu']))))); k = k*(.20+.80*ss(.09, .26, rho))[:, None]; skin = mix(skin, k, b['ins'])
    g = bare(b); R = [np.clip(mix(c, skin, g), 3, 250) for c in R]; m['bare'] = g
    return R[0], R[1], R[2], amt*(1-g), m, b
def fur(p, nrm, m=None, b=None):
    """length of the hair (m at rig size) and the way it is combed"""
    m = m or masks(p); b = b or parts(p, m); y, z, x, u, v, s, t = (m[k] for k in ('y', 'z', 'x', 'u', 'v', 's', 't')); L = np.full(len(p), .070); hd, leg, on = m['head'], m['leg'], m['on']
    L = L+(.098-L)*ss(1.10, 1.32, y)*ss(-.10, .22, z)*ss(1.0, .8, s); neck = ss(.0, .3, s)*(1-hd); L = L+(.090-L)*neck; low = np.interp(z, *E.TRUNK); L = L+(.084-L)*ss(.14, .02, y-low)*(z < .60); L = L+(.082-L)*ss(-.70, -.92, z)*ss(.60, .80, y)
    legs = np.where(z > 0, ss(.72, .50, y), ss(.70, .46, y)*(z < -.15)); L = L+((.034+.030*ss(.16, .50, y))-L)*legs; L = L-.012*ss(.12, .05, y)*legs
    L = L+(.026*ss(.040, .0, z-np.interp(y, [.20, .45, .60, .75], [.405, .355, .315, .285]))*ss(.16, .30, y))*(z > .2)*legs                          # feathers down the back of the foreleg
    hl = .0105+.024*ss(.32, .16, u)+.036*ss(.02, -.12, v)*ss(.24, .08, u)+.014*ss(.10, .0, u); hl = np.where(u > .33, .0105-.0040*ss(.38, .52, u), hl); L = L+(hl-L)*hd; L = L*np.where(m['eye'] < 3, ss(1.0, 2.6, m['eye']), 1)
    L = L+(np.where(m['inner'] > .5, .014+.022*ss(.75, .2, m['h']), .046)-L)*m['ear']; L = L*(1-bare(b)); L = np.where(y < .05, np.minimum(L, .012), L)*ss(.0, .014, y)
    d = np.zeros_like(p, float); d[:, 1] = -.42; d[:, 2] = -1.
    def to(w, vec): d[:] = d*(1-w[:, None])+np.array(vec)*w[:, None]
    to(ss(1.10, .75, y)*.7, (0, -.85, -.55)); to(neck, (0, -.70, -.66)); to(neck*ss(.0, -.28, t), (0, -.97, -.25)); to(ss(-.72, -.94, z), (0, -.97, -.25)); to(legs, (0, -1, -.14)); to(legs*ss(.11, .05, y), (0, -.30, 1.0)); to(on, (0, -.90, -.44))
    back = np.array([0, -HD.hd[1], -HD.hd[0]]); up = np.array([0, HD.hu[1], HD.hu[0]]); fd = back[None]*1.+np.sign(p[:, 0])[:, None]*np.array([1., 0, 0])*(.60*ss(.36, .20, u))[:, None]-up[None]*(.60*ss(.0, -.12, v)*ss(.38, .22, u))[:, None]; d = d*(1-hd[:, None])+fd*hd[:, None]
    ed = np.repeat(EA[None], len(p), 0); ed[:, 0] *= np.sign(p[:, 0]); d = d*(1-m['ear'][:, None])+ed*m['ear'][:, None]
    d -= nrm*(d*nrm).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; return L, d
def gloss(b): return np.maximum.reduce([.62*b['pad'], .55*b['lip'], .50*b['ins'], .36*b['claw'], .30*b['rim'], .14*b['sole']])*(1-.9*b['hole'])
