"""Mule deer (Odocoileus hemionus): what differs from the elk in shape and coat. Everything is written down in the elk's sculpt
coordinates; graze_form.mjs afterwards brings legs, head and neck to a deer's proportions.
Proportions and colours follow public domain photographs of the US Fish and Wildlife Service (autumn coat, October to December)."""
import numpy as np, math, elk_sdf as E, graze_sdf as G
E.TRUNK = ([-.70, -.63, -.555, -.455, -.35, -.22, -.08, .10, .25, .38, .50, .61, .72, .84],
           [1.06, .962, .905, .870, .846, .818, .794, .772, .752, .736, .726, .742, .815, .94])
H3, key = E.H3, G.key
TAIL = [(0, 1.292, -.650, .026), (0, 1.215, -.716, .023), (0, 1.09, -.744, .021), (0, 1.00, -.748, .021), (0, .945, -.742, .009)]
E.JOINTS['tail1'] = ('hips', (0, 1.280, -.665)); E.JOINTS['tail2'] = ('tail1', (0, 1.150, -.735)); E.JOINTS['mane'] = ('neck2', (0, 1.20, .84)); E.JOINTS['throat'] = ('neck2', (0, 1.36, 1.045))

def trunk(F):
    zs, bt = E.TRUNK
    tp = [1.215, 1.300, 1.362, 1.410, 1.434, 1.436, 1.428, 1.418, 1.414, 1.424, 1.436, 1.424, 1.372, 1.25]
    wd = [.040, .098, .146, .180, .202, .222, .240, .250, .240, .218, .194, .170, .138, .090]
    F.loft((0, 1.1), (1, 0.0), -.715, .86, [(z, t-1.1, 1.1-b, w) for z, t, b, w in zip(zs, tp, bt, wd)], k=.03, pu=1.95, pd=2.0, cap=.05, wide=-.045)
P_, A_ = E.P, np.array([.50, 1.13]); D_ = P_-A_; L_ = float(np.hypot(*D_)); D_ = D_/L_
def neck(F):
    F.loft(tuple(A_), tuple(D_), -.04, L_+.03, [(0, .262, .350, .165), (.2*L_, .205, .262, .126), (.4*L_, .150, .190, .098), (.6*L_, .120, .150, .083), (.8*L_, .108, .128, .076), (L_+.02, .100, .135, .078)], k=.08, pu=1.9, pd=2.0, cap=.03, wide=-.03)
sub = dict(op='sub')
RULES = {
    key('loft', (0, 1.1)): trunk, key('loft', A_): neck,
    key('ell', (.128, 1.268, -.300)): lambda F: F.ell((.120, 1.330, -.300), (.045, .034, .075), k=.09),
    key('cone', (0, 1.335, -.36)): lambda F: F.cone((0, 1.385, -.36), (0, 1.285, -.625), .045, .046, k=.05),
    key('cone', (.030, 1.330, -.40)): lambda F: F.cone((.030, 1.388, -.42), (.040, 1.376, .30), .030, .036, k=.07),
    key('ell', (.316, 1.15, -.185)): lambda F: F.ell((.292, 1.12, -.195), (.050, .120, .095), k=.12, **sub),
    key('ell', (.337, 1.02, .30)): None,
    key('cone', (.108, 1.365, .470)): lambda F: F.cone((.092, 1.318, .478), (.146, 1.02, .632), .080, .100, k=.07, sx=.62),
    key('cone', (.120, 1.33, .490)): lambda F: F.cone((.100, 1.285, .495), (.166, 1.06, .608), .014, .019, k=.07),
    key('ell', (.158, .985, .650)): lambda F: F.ell((.143, .985, .632), (.056, .080, .072), k=.07),
    **{key('cone', (.315, 1.20, .19-.068*i)): None for i in range(6)},
    key('cone', (.055, 1.05, .74)): lambda F: F.cone((.050, 1.10, .735), (.036, 1.385, .995), .044, .030, k=.05),
    key('cone', (0, 1.500, .86)): lambda F: F.cone((0, 1.462, .88), H3(0, .010, .046), .050, .044, k=.06),
    key('cone', H3(.050, .060, -.110)): lambda F: F.cone(H3(.046, .060, -.100), (.050, 1.300, .905), .054, .062, k=.07),
    key('cone', H3(.044, .045, .070)): None,                                   # no pedicle: only the buck has antlers, and theirs hide it
    key('cone', (0, 1.235, -.665)): lambda F: G.tube(F, TAIL, k=.010),
}
sculpt = G.sculptor(RULES)

# ------------------------------------------------------------------ antlers: the beam forks, and both branches fork again
BEAM = [(.044, .070, .046, .026), (.024, .112, .056, .0265), (-.012, .165, .078, .0235), (-.052, .235, .122, .0215), (-.082, .315, .184, .0208), (-.096, .385, .236, .0215),
        (-.086, .455, .272, .0185), (-.062, .525, .296, .0170), (-.030, .600, .300, .0135), (.006, .672, .286, .0100), (.040, .735, .262, .0038)]
TINES = [[(-.092, .370, .226, .0200), (-.132, .430, .256, .0178), (-.182, .505, .280, .0160), (-.236, .590, .286, .0122), (-.276, .665, .276, .0088), (-.300, .725, .262, .0036)],
         [(-.178, .498, .278, .0150), (-.188, .560, .312, .0122), (-.184, .630, .334, .0088), (-.170, .695, .340, .0036)],
         [(-.066, .515, .294, .0150), (-.034, .558, .330, .0122), (.010, .612, .352, .0092), (.056, .664, .352, .0036)],
         [(.012, .125, .062, .0130), (.040, .160, .070, .0095), (.062, .205, .070, .0036)]]
BURR = (.030, .100, .052), (.010, .150, .070)                                  # where it sits (u, v, x) and a point further up the beam
def hp(u, v, x): return np.array(H3(x, u, v))
def antler_lines(seed=0):
    R = np.random.RandomState(seed); out = []
    for k, pts in enumerate([BEAM]+TINES):
        a = np.array(pts); n = len(a); j = R.normal(size=(n, 3))*.007*np.linspace(0, 1, n)[:, None]; a[:, :3] += j if k else j*.7
        c = E.crom(a, 30 if k == 0 else 12); out.append(np.array([[*H3(x, u, v), r] for u, v, x, r in c]))
    return out
def antler_field(h, L):
    A = np.concatenate(L); m = .05; F = E.Field(h, A[:, :3].min(0)-m, A[:, :3].max(0)+m); F.d[:] = .05
    for k, l in enumerate(L):
        r = l[:, 3].max()+.03
        def f(X, Y, Z, l=l):
            d = None
            for a, b in zip(l[:-1], l[1:]):
                ba = b[:3]-a[:3]; t = np.clip(((X-a[0])*ba[0]+(Y-a[1])*ba[1]+(Z-a[2])*ba[2])/float(ba@ba), 0, 1)
                q = np.sqrt((X-a[0]-ba[0]*t)**2+(Y-a[1]-ba[1]*t)**2+(Z-a[2]-ba[2]*t)**2)-(a[3]+(b[3]-a[3])*t); d = q if d is None else np.minimum(d, q)
            return d
        F.add(f, l[:, :3].min(0)-r, l[:, :3].max(0)+r, k=.001 if k == 0 else .014)
    b = hp(*BURR[0]); t = hp(*BURR[1])-b; t /= np.linalg.norm(t)
    def burr(X, Y, Z):
        x, y, z = X-b[0], Y-b[1], Z-b[2]; s = x*t[0]+y*t[1]+z*t[2]; r = np.sqrt(np.maximum(x*x+y*y+z*z-s*s, 0)); an = np.arctan2(y, z)
        return np.sqrt((r-.030-.0026*np.sin(an*11+x*90)-.0016*np.sin(an*23))**2+(s*1.15)**2)-.0105
    F.add(burr, b-.06, b+.06, k=.006); return F
HORN = dict(count=(1, 2), tris=2300, base=hp(*BURR[0]), dark=.34, burr=.05, tip=(.0110, .0042), grain=.45, colours=((142, 124, 104), (112, 94, 76), (86, 68, 54), (132, 106, 80), (224, 210, 184)))
# ------------------------------------------------------------------ ears: longer than half the head, held up and out
EAR = dict(axis=(.70, .40, .58), front=(.42, -.86, .10), root=(.070, .012, .036), length=.335, width=.074, rows=18, cols=11,
           shape=[(0, .36), (.10, .50), (.28, .86), (.46, 1.0), (.64, .90), (.80, .66), (.92, .36), (1, .02)], cup=(1.80, -1.05), thick=.011)
def earcolour(t, q, inner):
    """t: root 0 to tip 1, q: across -1..1. Outside grey-brown with a black rim, inside long white hair over greyish skin"""
    C = lambda *c: np.array(c, float); s = E.ss
    if not inner: c = C(128, 118, 106)*(1-.30*s(.30, .0, t)); w = s(.62, .97, abs(q)+.35*s(.55, 1, t)); return c*(1-w)+C(44, 36, 33)*w
    c = C(178, 169, 158); deep = s(.72, .15, abs(q))*s(.62, .05, t); c = c*(1-deep*.72)+C(112, 88, 80)*deep*.72; w = s(.80, .98, abs(q)+.25*s(.72, 1, t)); return c*(1-w)+C(62, 52, 47)*w

# ------------------------------------------------------------------ coat
import elk_paint as K
ss, C, fbm = K.ss, K.C, K.fbm
BTM = lambda z: np.interp(z, *E.TRUNK)
def zones(p):
    m = K.masks(p); x, y, z, n, n2, u, v = (m[k] for k in ('x', 'y', 'z', 'n', 'n2', 'u', 'v')); s, t = m['s'], m['t']
    q = p.copy(); d, at = G.along(q, TAIL); m['tail'] = ss(.020, .010, d)*(z < -.60)*ss(1.30, 1.27, y); m['tip'] = m['tail']*ss(.69, .75, at+n2*.05)
    # the rump patch: wide below the tail, a hand's breadth to either side, closed above it
    edge = z+n*.030+n2*.016+.10*ss(1.24, 1.34, y)-.02; m['rump'] = np.maximum(ss(-.572, -.604, edge+.95*np.maximum(x-.070, 0)**1.1)*ss(.84, .98, y+n*.05), 0)*(1-m['tail'])
    m['inner'] = ss(.012, -.026, x-np.interp(y, [.40, .55, .80, 1.0], [.130, .136, .130, .100])+n*.03)
    m['low'] = np.where(z > .22, ss(.90, .70, y+n*.10+n2*.04), ss(.86, .60, y+n*.12+n2*.05-.10*ss(.0, .08, m['ahead'])))*np.where(z > .22, 1, ss(-.06, -.20, z))
    bt = BTM(z); m['under'] = ss(.120, .035, y-bt+n*.07+n2*.03)*ss(.235, .15, x+n*.03)*ss(-.56, -.44, z)*ss(.80, .70, z)
    m['brisket'] = m['under']*ss(.02, .24, z+n*.10); m['groin'] = m['under']*(1-ss(-.10, .16, z+n*.10))
    m['patch'] = ss(-.085, -.150, v+n*.018+n2*.012)*ss(.02, .10, u+n*.02)*ss(.40, .27, u)*(y > 1.1)*ss(-.30, -.24, v)      # throat, under the jaw
    return m
def colour(p, jawside=None):
    m = zones(p); x, y, z, u, v, n, n2 = (m[k] for k in ('x', 'y', 'z', 'u', 'v', 'n', 'n2')); mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]
    grain = fbm(p*np.array([210, 210, 210])+4, 2)-.5                              # every hair is banded: from close by the coat is pepper and salt
    c = np.repeat(C(139, 126, 111)[None], len(p), 0)
    c = mix(c, C(104, 91, 79), ss(1.28, 1.42, y+n*.05)*.70)                        # darker saddle
    c = mix(c, C(152, 136, 117), ss(1.18, .98, y)*.60)
    c = mix(c, C(128, 111, 94), ss(-.30, -.50, z+n*.1)*ss(1.32, 1.05, y)*.5)
    c = mix(c, C(130, 119, 107), ss(.48, .74, z+n*.08)*.7)                           # neck a shade greyer
    c = mix(c, C(112, 97, 84), ss(-.02, -.16, m['t']+n*.06)*ss(.62, .80, z)*ss(.62, .40, m['s'])*.55)
    c = mix(c, C(156, 124, 94), m['low']*.88)                                        # legs: tan
    st = fbm(np.stack([p[:, 0], p[:, 1]*.35, p[:, 2]], 1)*30+2)-.5
    c = mix(c, C(124, 98, 77), m['low']*ss(.0, .20, st)*.55); c = mix(c, C(138, 114, 92), m['low']*ss(.40, .14, y+n*.05)*.55)
    c = mix(c, C(196, 176, 150), m['low']*m['inner']*ss(.10, .30, y)*.80)            # pale down the inside of all four
    c = mix(c, C(84, 68, 56), m['brisket']*.88); c = mix(c, C(214, 200, 180), m['groin']*.90)
    gl = np.hypot((y-.375)*.32, z+.630); c = mix(c, C(168, 128, 88), m['hind']*ss(.034, .010, gl)*ss(.118, .134, x)*.85); c = mix(c, C(82, 60, 46), m['hind']*ss(.010, .004, gl)*ss(.124, .138, x)*.6)
    c = mix(c, C(118, 96, 78), m['rumpedge']*.45)
    c = mix(c, C(221, 211, 194), m['rump']); c = mix(c, C(222, 213, 198), m['tail']); c = mix(c, C(26, 22, 22), m['tip'])
    c = c*(1+grain*.34*(1-np.maximum(m['rump'], m['tail'])*.75))[:, None]
    # head: grey face, dark brow, white muzzle, chin and throat
    cu, cv = E.unJ(u, v); pad, rim, hole, lip, ins = K.faceparts(p, m); on = m['y'] > 1.0
    h = np.repeat(C(146, 134, 120)[None], len(p), 0)
    h = mix(h, C(166, 156, 143), ss(.10, .22, u)*ss(.02, -.03, v)*.75)                 # pale cheek
    h = mix(h, C(120, 106, 93), ss(.040, .066, v)*ss(.20, .34, u)*ss(.46, .38, u)*.55)   # bridge of the nose
    # brow: a dark wedge that is widest between the eyes' upper edges and runs down to a point on the bridge
    wedge = x-np.interp(u, [-.04, .06, .13, .19, .245], [.060, .074, .058, .030, .004])+n2*.022+n*.02
    h = mix(h, C(66, 54, 46), ss(.010, -.012, wedge)*ss(.040, .068, v+n2*.01)*ss(.262, .215, u+n*.05)*.90)
    h = mix(h, C(230, 224, 214), ss(.318, .372, u+n*.05+n2*.03)*ss(.070, .036, v+n2*.012)*.96)      # white band behind the nose
    h = mix(h, C(230, 224, 214), ss(-.040, -.056, cv)*(v < E.lipline(u)-.010)*ss(.20, .30, u)*.95)    # chin and lower jaw
    h = mix(h, C(54, 44, 40), ss(.024, .012, np.hypot(cu-.366, (cv+.074)*.9)+n2*.010)*(v < E.lipline(u)-.010)*.85)      # black spot beside the chin
    h = mix(h, C(92, 78, 68), ss(.026, .010, np.hypot(u-.432, (v-.030)*.8)+n2*.012)*.55)
    e = np.sqrt(((u-.141)/.040)**2+((v-.025)/.026)**2); lac = np.sqrt(((u-.186)/.024)**2+((v-.007)/.011)**2); rag = n2*.30+(fbm(p*70+5)-.5)*.9
    h = mix(h, C(204, 194, 180), np.maximum(ss(1.75, 1.15, e+rag)*ss(.06, .02, v), .85*ss(1.55, 1.1, e+rag))*(x > .05)*.72)
    h = mix(h, C(34, 27, 25), ss(.90, .66, e)*(x > .05)); h = mix(h, C(40, 31, 28), ss(1.1, .5, lac)*(x > .05)*.85)
    h = h*(1+grain*.30)[:, None]
    h = mix(h, C(46, 41, 42), pad); h = mix(h, C(44, 38, 39), rim*(1-hole)); h = mix(h, C(9, 6, 6), hole); h = mix(h, C(58, 49, 48), lip*.85)
    c = mix(c, C(226, 219, 207), m['patch']*.95*(1-m['head'])); h = mix(h, C(226, 219, 207), m['patch']*.95); c = mix(c, h, m['head'])
    horn, down = K.hornparts(p); m['horn'] = horn; ring = .5+.5*np.sin(down*1250+4*n2+6*fbm(p*26)); g_ = fbm(np.stack([p[:, 0]*420, y*28, z*420], 1), 2)
    hc = np.repeat(C(52, 45, 41)[None], len(p), 0)*(.86+.13*ring+.40*(g_-.5))[:, None]; hc = mix(hc, C(104, 90, 74), ss(.026, .002, y+n2*.02)*ss(.30, .62, fbm(p*55+1))*.65); c = mix(c, hc, horn)
    c = np.clip(c*(1+(.08*n+.07*n2*(1-horn))[:, None]), 4, 250)
    rho = np.hypot(u-E.JH[0], v-E.JH[1]); k = C(146, 102, 97)[None]*(.86+.28*fbm(p*60+3))[:, None]; k = mix(k, C(58, 46, 46), ss(.46, .60, fbm(p*34+9))*.8)
    k = mix(k, C(40, 32, 32), ss(.0190, .0050, n2*.010+np.minimum(np.abs(v-E.lipline(u)), np.abs(cv-E.lipline(cu))))); return mix(c, k*(.16+.84*ss(.12, .27, rho))[:, None], ins), m, ins
def fur(p, nrm):
    m = zones(p); y, z, u, v, x, t = (m[k] for k in 'yzuvxt'); L = np.full(len(p), .023); legs = np.maximum(ss(.84, .62, y)*(z > .22), ss(.86, .56, y)*(z <= .22))
    L = L+.006*ss(.55, .75, z)*ss(.95, .80, m['s']); L = L+.008*m['under']; L = L+(.0075-L)*legs; L = L+(.036-L)*m['rump']; L = L+(.052-L)*m['tail']
    hf = ss(-.06, .06, u)*(y > 1.05)*K.skull(u, v); hl = .0095-.0045*ss(.15, .35, u)+.012*ss(.10, .02, u)*ss(.02, .06, v)+.010*ss(-.07, -.13, v)*ss(.24, .10, u); L = L+(hl-L)*hf
    e = np.sqrt(((u-.141)/.034)**2+((v-.025)/.021)**2); L = np.where((x > .05) & (hf > .5), L*ss(.85, 1.6, e), L); L = L*(1-K.bare(p, m)*hf)*(1-.35*ss(.36, .44, u)*hf)
    horn, down = K.hornparts(p); low = (y < .16)*(x > .05); L = np.maximum(L, .015*low*ss(-.013, -.002, down)*(1-horn))
    L = np.maximum(L, .012*ss(.075, .095, y)*ss(.16, .135, y)*np.where(z > .22, ss(.478, .462, z), ss(-.592, -.606, z)))
    L = np.maximum(L, .020*m['hind']*ss(.034, .012, np.hypot((y-.375)*.32, z+.630))*ss(.116, .134, x)); L = L*(1-horn)*ss(.0, .012, y)
    d = np.zeros_like(p); d[:, 1] = -.35; d[:, 2] = -1.0
    def to(w, vec): d[:] = d*(1-w[:, None])+np.array(vec)*w[:, None]
    to(m['rump'], (0, -.95, -.25)); d[:, 0] += np.sign(p[:, 0])*m['rump']*.35; to(np.maximum(legs, m['under']*.4), (0, -1, -.10)); to(m['tail'], (0, -1, -.05)); to(ss(.55, .8, z)*(1-legs), (0, -.80, -.60)); to(hf, (0, -E.hd[1]-.25, -E.hd[0]))
    d -= nrm*(d*nrm).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; return L, d
# ------------------------------------------------------------------ what the builder asks for
NAME, FILL = 'deer', (138, 122, 106)
WANT = (4300, 1750, 1800, 2800, 2300, 3600, 2400)                                   # triangles: trunk, forelegs, hind legs, head, feet, muzzle, creases
UVW = (.86, 1.35, 1.25, 1.75, 1.6, 2.1, 1.0)                                        # texture given to each of them, per metre
BELT = {}                                                                             # bones of the heat solver that differ from the elk's
