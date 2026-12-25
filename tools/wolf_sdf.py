"""Sculpt of a grey wolf (Canis lupus) at rig size: withers 1.45 m, so one real centimetre is 1.8 here.
Proportions measured on side views of wild wolves by the US National Park Service (public domain, listed in assets/hunters/SOURCES.txt):
chest to 45 % of the height, head 40 %, tail to the hock, long narrow legs close together and very large feet.
The surface is the lie of the winter coat, a centimetre or two below the tips of the guard hairs."""
import numpy as np, math
from wolf_field import *

HEAD = Head((1.014, 1.526), -32, (.135, -.075), 14, 2.6, [(.10, -.082), (.28, -.1225), (.33, -.1225), (.365, -.1120), (.40, -.0960), (.44, -.0780), (.475, -.0660), (.505, -.0580), (.53, -.0540)], .232)
H3, J3 = HEAD.H3, HEAD.J3
JOINTS = {
 'root': (None, (0, 0, 0)), 'hips': ('root', (0, 1.170, -.460)), 'spine1': ('hips', (0, 1.230, -.240)), 'spine2': ('spine1', (0, 1.235, .030)), 'chest': ('spine2', (0, 1.225, .300)),
 'neck1': ('chest', (0, 1.215, .600)), 'neck2': ('neck1', (0, 1.335, .760)), 'neck3': ('neck2', (0, 1.441, .900)), 'head': ('neck3', (0, 1.516, .999)), 'jaw': ('head', H3(0, *HEAD.JH)),
 'mane': ('neck2', (0, 1.040, .860)), 'belly': ('spine2', (0, .800, .000)), 'tail1': ('hips', (0, 1.265, -.740)), 'tail2': ('tail1', (0, 1.110, -.812))}
EAR = dict(base=(.106, .040, .026), tip=(.152, -.064, .199), w=[.060, .0720, .0720, .0620, .0470])
EARF = (.76, .02, .65)                       # it opens forwards and outwards
EARW = ([-.12, .0, .16, .36, .60, .80, .92, .975, 1.0], [.026, .060, .0720, .0720, .0620, .0470, .0330, .0225, .0115])
EARD = ([-.30, 0, .25, .55, 1], [.050, .050, .040, .022, .008])                                       # how deep the cup is
EYE = np.array([.0570, .2620, .0180]); LOOK = np.array([.55, .81, .18]); LOOK /= np.linalg.norm(LOOK); EYEBALL = .0215       # (x, u, v)
for s, S in ((1, 'L'), (-1, 'R')):
    JOINTS.update({'ear'+S: ('head', H3(s*EAR['base'][0], *EAR['base'][1:])), 'lid'+S: ('head', H3(s*EYE[0], *EYE[1:])),
     'scap'+S: ('chest', (s*.070, 1.340, .490)), 'hum'+S: ('scap'+S, (s*.115, 1.020, .665)), 'rad'+S: ('hum'+S, (s*.106, .690, .480)), 'mcar'+S: ('rad'+S, (s*.090, .262, .520)),
     'fpas'+S: ('mcar'+S, (s*.095, .085, .545)), 'fhoof'+S: ('fpas'+S, (s*.102, .042, .618)),
     'fem'+S: ('hips', (s*.090, 1.070, -.530)), 'tib'+S: ('fem'+S, (s*.128, .710, -.325)), 'mtar'+S: ('tib'+S, (s*.100, .335, -.640)), 'hpas'+S: ('mtar'+S, (s*.101, .085, -.605)), 'hhoof'+S: ('hpas'+S, (s*.106, .042, -.535))})
JOINTS.update({'tongue1': ('jaw', J3(0, .270, -.118)), 'tongue2': ('tongue1', J3(0, .355, -.106)), 'tongue3': ('tongue2', J3(0, .425, -.082)),
 'lipUL': ('head', H3(.054, .430, -.058)), 'lipUR': ('head', H3(-.054, .430, -.058)), 'lipD': ('jaw', J3(0, .455, -.092)), 'nosL': ('head', H3(.024, .500, .004)), 'nosR': ('head', H3(-.024, .500, .004)), 'throat': ('neck2', (0, 1.235, 1.030))})
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['tri'+S] = ('scap'+S, (s*.125, .960, .470))
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['glu'+S] = ('hips', (s*.130, 1.060, -.600))
HALF = {'elb': ('hum', 'rad'), 'knee': ('rad', 'mcar'), 'ffet': ('mcar', 'fpas'), 'sti': ('fem', 'tib'), 'hock': ('tib', 'mtar'), 'hfet': ('mtar', 'hpas')}
for S in 'LR':
    for n, (p, q) in HALF.items(): JOINTS[n+S] = (p+S, JOINTS[q+S][1])
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['eye'+S] = ('head', H3(s*EYE[0], *EYE[1:]))
JOINTS.update({'tail3': ('tail2', (0, .950, -.842)), 'tail4': ('tail3', (0, .770, -.848))})
TAILTIP = (0, .550, -.824)

LO, HI = (0, -.01, -1.02), (.32, 1.80, 1.52)
FINE_BOXES = [((0, 1.10, .92), (.23, 1.78, 1.50)), ((.02, -.01, .42), (.20, .80, .72)), ((.02, -.01, -.75), (.20, .74, -.43))]
TRUNK = ([-.84, -.79, -.72, -.62, -.50, -.36, -.20, .00, .18, .34, .46, .57, .68, .78, .88],
         [1.10, 1.010, .955, .930, .892, .818, .766, .736, .718, .706, .706, .722, .770, .860, .97])
FEET = [(.100, .545, 1.12, .10), (.104, -.605, 1.02, .06)]                  # x, z of the ball of the foot, size, turned out by
def toes(n):
    """the four toes of a foot: knuckle at the ball, middle knuckle, tip, and the claw. Middle ones reach further ahead"""
    x, z, g, yaw = FEET[n]; c, s_ = math.cos(yaw), math.sin(yaw); out = []
    for a0, a1, f in ((-.046, -.0570, 0), (-.0170, -.0205, .022), (.0170, .0205, .022), (.046, .0570, 0)):
        def at(a, y, b): return (x+(a*c+b*s_)*g, y, z+(b*c-a*s_)*g)
        out.append((at(a0*.8, .070, .010), at((a0+a1)*.5, .060*g+.004, .048+f), at(a1, .030, .078+f), [at(a1, .035, .088+f), at(a1, .031, .106+f), at(a1*1.01, .020, .118+f), at(a1*1.02, .009, .124+f)]))
    return out
TOES = [toes(0), toes(1)]
DEWCLAW = [(.047, .200, .552), (.043, .172, .574), (.041, .150, .580)]
NOSTRIL = [(H3(.0170, .5300, -.0005), H3(.0150, .488, .000), .0102, .0066), (H3(.0240, .5240, -.0040), H3(.0375, .5000, -.0155), .0058, .0028)]
def claw_tubes():
    T = []
    for n in (0, 1):
        g = FEET[n][2]
        for *_, c in TOES[n]: T += [(c[0], c[1], .0098*g, .0080*g), (c[1], c[2], .0080*g, .0056*g), (c[2], c[3], .0056*g, .0014)]
    return T+[(DEWCLAW[0], DEWCLAW[1], .0085, .0070), (DEWCLAW[1], DEWCLAW[2], .0070, .0014)]
CLAWS = claw_tubes()

def mouth(X, Y, Z):
    """inside of the mouth: below the palate, above the floor of the jaw, between the cheeks (negative inside)"""
    u, v, cu, cv = HEAD.face(Y, Z); x = np.abs(X); rho = np.hypot(u-HEAD.JH[0], v-HEAD.JH[1]); r = rho+HEAD.JH[0]
    up = pchip([.16, .24, .32, .38, .44, .50], [.028, .040, .0480, .0460, .0425, .0370], r); lo = pchip([.16, .24, .32, .38, .44, .50], [.026, .038, .0440, .0420, .0380, .0310], r); wide = np.where(cv > v, lo, up)
    arch = .026-.012*(x/.041)**2-.010*ss(.43, .49, u)
    roof = v-(HEAD.lipline(u)+arch)
    floor = (HEAD.lipline(cu)-.024+.010*(x/.0345)**2+.010*ss(.42, .47, cu))-cv
    front = np.where(v > HEAD.lipline(u), np.hypot(np.maximum(u-.458, 0), x*.80)-.0375, np.where(cv < HEAD.lipline(cu), np.hypot(np.maximum(cu-.448, 0), x*.855)-.0325, -1))
    d = smax(smax(roof, floor, .008), x-wide, .010)
    return smax(smax(d, .080-rho, .02), front, .006)

def ear(F, k=.018):
    """a cupped, blunt leaf, sculpted into the head so that its root has no seam"""
    b = np.array(H3(*EAR['base'])); t = np.array(H3(*EAR['tip'])); a = t-b; L = float(np.linalg.norm(a)); a /= L
    f = np.array(EARF); f -= a*(f@a); f /= np.linalg.norm(f); s = np.cross(a, f)
    W, D = EARW, EARD
    def f_(X, Y, Z):
        x, y, z = X-b[0], Y-b[1], Z-b[2]; h = (x*a[0]+y*a[1]+z*a[2])/L; q = x*s[0]+y*s[1]+z*s[2]; r = x*f[0]+y*f[1]+z*f[2]
        w = pchip(*W, h); dp = pchip(*D, h); m = np.clip(q/np.maximum(w, .004), -1.2, 1.2); cup = -dp*(1-m*m)+.012*m*(1-h)
        slope = np.sqrt(1+(2*dp*np.minimum(np.abs(m), 1)/np.maximum(w, .02))**2); th = .0085-.0035*np.clip(h, 0, 1)-.0015*m*m
        return np.sqrt(np.maximum(np.abs(q)-w, 0)**2+((r-cup)/slope)**2+(np.maximum(h-1, 0)*L)**2+(np.maximum(-.06-h, 0)*L)**2)-th
    F.add(f_, np.minimum(b, t)-.085, np.maximum(b, t)+.085, k=k)
    # flesh round the root, behind and below
    F.cone(b-a*.030-f*.045, b+a*.040-f*.040, .046, .024, k=.030); F.cone(b-a*.03+s*.040-f*.016, b+a*.040+s*.056-f*.006, .034, .012, k=.030); F.cone(b-a*.03-s*.040-f*.016, b+a*.040-s*.056-f*.006, .034, .012, k=.030)

def paw(F, n):
    x, z, g, yaw = FEET[n]; T = TOES[n]
    F.ell((x+.002, .066, z+.018), (.060*g, .050, .062*g), k=.030, yaw=yaw)                                             # the ball
    F.ell((x+.002, .020, z+.010), (.045*g, .024, .036*g), k=.012, yaw=yaw)                                             # its pad
    for a, b, c, _ in T:
        F.cone(a, b, .026*g, .0285*g, k=.016); F.cone(b, c, .0285*g, .0250*g, k=.0105)
        F.ell((c[0], .0165, c[2]-.006*g), (.0215*g, .0175, .0270*g), k=.007)
def claws(F):
    for a, b, ra, rb in CLAWS: F.cone(a, b, ra, rb, k=.0022, sx=.80)

def sculpt(h=.004, log=print, **box):
    F = Field(h, **(box or dict(lo=LO, hi=HI)))
    zs, bt = TRUNK
    tp = [1.185, 1.262, 1.330, 1.386, 1.414, 1.418, 1.408, 1.400, 1.408, 1.428, 1.450, 1.458, 1.440, 1.40, 1.33]
    wd = [.040, .085, .130, .158, .172, .178, .188, .203, .211, .208, .200, .190, .176, .150, .110]
    F.loft((0, 1.05), (1, 0), -.850, .90, [(z, t-1.05, 1.05-b, w) for z, t, b, w in zip(zs, tp, bt, wd)], k=.03, pu=1.95, pd=2.0, cap=.05, wide=-.020)
    F.cone((.026, 1.345, -.45), (.034, 1.352, .25), .040, .044, k=.07)                                                  # long back muscles under the coat
    F.ell((.235, .960, -.300), (.050, .150, .100), k=.10, op='sub')                                                     # tucked flank
    F.ell((.285, .930, .340), (.050, .200, .060), k=.10, op='sub')                                                      # behind the shoulder
    F.ell((0, .765, .560), (.090, .100, .130), k=.08)                                                                   # breast between the forelegs
    # hindquarter
    F.cone((.095, 1.160, -.520), (.128, .800, -.400), .175, .118, k=.06, sx=.62)
    F.cone((.075, 1.130, -.680), (.112, .800, -.600), .105, .088, k=.05, sx=.80)
    F.cone((.108, .900, -.610), (.108, .600, -.600), .088, .048, k=.05, sx=.70)
    F.ell((.126, .735, -.345), (.046, .078, .058), k=.05)
    F.cone((.110, .860, -.180), (.126, .770, -.320), .046, .050, k=.07, sx=.72)
    F.cone((.124, .710, -.375), (.104, .430, -.585), .084, .046, k=.045, sx=.66)
    F.cone((.118, .690, -.500), (.106, .500, -.610), .074, .032, k=.040, sx=.64)
    F.cone((.105, .540, -.615), (.1005, .370, -.698), .029, .024, k=.026, sx=.78)
    for x_ in (.150, .056): F.ell((x_, .450, -.632), (.026, .075, .024), k=.034, rot=-.80, op='sub')                     # hollow in front of the tendon
    F.post([(.420, .1015, -.592, .0355, .0440), (.345, .0995, -.630, .0380, .0520), (.300, .0985, -.640, .0365, .0500), (.240, .0980, -.635, .0330, .0420), (.170, .0990, -.624, .0350, .0415), (.120, .1015, -.614, .0425, .0470), (.090, .1030, -.604, .0490, .0520)], k=.016, p=2.3)
    F.cone((.0995, .290, -.684), (.1000, .378, -.706), .0250, .0220, k=.018, sx=.86)                                     # heel bone
    # forequarter
    F.cone((.080, 1.330, .500), (.122, 1.030, .645), .088, .100, k=.07, sx=.62)
    F.ell((.120, 1.000, .645), (.060, .085, .078), k=.06)
    F.cone((.122, 1.080, .500), (.112, .750, .458), .125, .078, k=.05, sx=.62)
    F.post([(.900, .1080, .470, .0300, .0500), (.800, .1080, .470, .0580, .0900), (.700, .1060, .478, .0560, .0900), (.620, .1030, .488, .0490, .0760), (.540, .1000, .497, .0435, .0655), (.460, .0965, .506, .0395, .0575), (.380, .0935, .513, .0370, .0510), (.300, .0910, .518, .0375, .0480), (.262, .0900, .521, .0395, .0480),
            (.222, .0898, .526, .0380, .0450), (.170, .0920, .534, .0390, .0440), (.120, .0960, .542, .0460, .0490), (.090, .0985, .550, .0530, .0560)], k=.040, p=2.2)
    F.ell((.110, .722, .392), (.026, .046, .030), k=.035)                                                               # elbow
    F.ell((.0885, .232, .472), (.0150, .0230, .0165), k=.014)                                                            # stopper pad behind the wrist
    F.cone((.056, .225, .545), DEWCLAW[0], .0170, .0135, k=.012); F.cone(DEWCLAW[0], DEWCLAW[1], .0135, .0120, k=.006)
    for n in (0, 1): paw(F, n)
    # tail: a straight brush that hangs to the hock
    T = np.array([(1.290, -.680, .072), (1.235, -.758, .072), (1.110, -.812, .076), (.950, -.842, .088), (.800, -.850, .092), (.680, -.843, .074), (.600, -.832, .043), (.550, -.824, .012)]); q = np.linspace(0, 7, 29); T = np.stack([pchip(range(8), T[:, i], q) for i in range(3)], 1)
    for a, b in zip(T[:-1], T[1:]): F.cone((0, *a[:2]), (0, *b[:2]), a[2], b[2], k=.004, sx=.88)
    # neck in its ruff
    A = np.array([.50, 1.140]); d = HEAD.P-A; L = float(np.hypot(*d)); d = d/L
    F.loft(tuple(A), tuple(d), -.04, L+.17, [(0, .235, .425, .204), (.2*L, .206, .430, .216), (.4*L, .172, .420, .224), (.6*L, .148, .392, .224), (.8*L, .120, .335, .214), (L+.02, .088, .228, .180), (L+.10, .056, .135, .115), (L+.17, .020, .040, .040)], k=.11, pu=1.9, pd=1.9, cap=.03, wide=-.03)
    # skull and upper lip
    def lips_up(d, X, Y, Z):
        u, v, cu, cv = HEAD.face(Y, Z); d = smax(d, (u-.5040)+.55*np.maximum(-.030-v, 0), .012)
        return smax(d, HEAD.lipline(u)-v-.0040+.004*np.exp(-(X/.007)**2)*ss(.47, .505, u)-.09*ss(.012, -.010, HEAD.corner_ahead(Y, Z)), .008)
    F.loft(tuple(HEAD.P), tuple(HEAD.hd), -.130, .510, [(-.13, .030, .06, .060), (-.08, .076, .10, .100), (-.03, .112, .135, .132), (.04, .134, .155, .1460), (.10, .1420, .168, .1460), (.16, .1390, .172, .1340), (.205, .126, .170, .1200), (.240, .108, .165, .0900),
        (.270, .078, .160, .0715), (.300, .0550, .156, .0685), (.340, .0430, .150, .0690), (.380, .0370, .140, .0705), (.420, .0310, .125, .0715), (.455, .0265, .110, .0700), (.485, .0215, .095, .0645), (.510, .0100, .080, .0520)], k=.045, pu=2.0, pd=2.6, cap=.012, wide=-.12, trim=lips_up)
    def lips_down(d, X, Y, Z):
        u, v, cu, cv = HEAD.face(Y, Z); return smax(d, cv-HEAD.lipline(cu)-.0010-.09*ss(.012, -.010, HEAD.corner_ahead(Y, Z)), .007)
    ju = [(.04, -.050, .185, .092), (.10, -.055, .196, .096), (.16, -.070, .194, .092), (.22, -.080, .184, .082), (.28, -.095, .166, .0720), (.33, -.095, .153, .0640), (.38, -.085, .1405, .0585), (.42, -.066, .1300, .0545), (.450, -.055, .1220, .0495), (.475, -.050, .1110, .0405), (.492, -.050, .098, .0280)]
    jp = HEAD.pitch-HEAD.close; jd = np.array([math.cos(jp), math.sin(jp)]); jn = np.array([-jd[1], jd[0]]); jorg = HEAD.H(*HEAD.JH)-jd*HEAD.JH[0]-jn*HEAD.JH[1]
    F.loft(tuple(jorg), tuple(jd), .03, .495, ju, k=.012, pu=2.6, pd=2.0, cap=.014, trim=lips_down)
    def cheek(X, Y, Z):                                                                                                 # between the jaws, up to the corner of the mouth
        u, v, cu, cv = HEAD.face(Y, Z); rho = np.hypot(u-HEAD.JH[0], v-HEAD.JH[1]); w = pchip([.04, .10, .15, .20, .24], [.104, .098, .0870, .0770, .0710], rho)
        return smax(smax(np.abs(X)-w, smax(v+.050, -.150-cv, .01), .012), smax(HEAD.corner_ahead(Y, Z), .03-rho, .01), .010)
    F.add(cheek, (0, 1.10, 1.02), (.11, 1.60, 1.42), k=.018)
    F.ell(H3(.100, .135, -.112), (.062, .118, .078), k=.060, rot=HEAD.pitch)                                             # masseter
    F.cone(H3(.142, .060, -.046), H3(.092, .262, -.068), .058, .036, k=.070); F.cone(H3(.122, .085, .036), H3(.092, .185, .016), .038, .022, k=.060)                                            # cheek bone, temple
    F.cone(H3(.050, .130, .086), H3(.055, .216, .066), .036, .0240, k=.075)                                             # brow
    F.cone(H3(0, .165, .162), H3(0, .285, .098), .010, .010, k=.055, op='sub')                                          # furrow between them
    F.cone(H3(.015, .280, .036), H3(.016, .470, .001), .029, .0235, k=.060)                                              # bridge of the nose
    F.cone(H3(.102, .305, -.026), H3(.096, .390, -.046), .016, .012, k=.050, op='sub')                                   # hollow in front of the cheek
    F.ell(H3(.0500, .432, -.052), (.0240, .034, .058), k=.036, rot=HEAD.pitch-.18)                      # cushions of the whiskers
    # side whiskers and the ruff behind the jaw
    F.cone(H3(.142, .058, -.010), H3(.134, .062, -.165), .056, .070, k=.060, sx=.70); F.cone(H3(.166, -.010, -.030), H3(.150, -.024, -.240), .064, .090, k=.070, sx=.75)
    # eyes: brow above, tight almond lids
    e = H3(*EYE); F.ell(e, (.0285, .0270, .0300), k=.022, rot=HEAD.pitch)
    out = lambda a, b, q: np.array(H3(EYE[0]+a+LOOK[0]*q, EYE[1]+b[0]+LOOK[1]*q, EYE[2]+b[1]+LOOK[2]*q))
    F.cone(out(.0048, (-.0054, .0044), .0255), out(-.0115, (.0130, -.0090), .0255), .0108, .0086, k=.0030, op='sub'); F.cone(out(-.0135, (.0150, -.0090), .0235), out(-.0180, (.0215, -.0145), .0215), .0046, .0022, k=.003, op='sub')
    F.cone(out(.0165, (-.0170, .0190), .0185), out(-.0100, (.0130, .0085), .0215), .0070, .0062, k=.012)                 # fold of the upper lid
    ear(F)
    F.add(mouth, (0, 1.08, 1.06), (.074, 1.52, 1.50), k=.006, op='sub')
    # nose: a naked pad in front of the lips, nostrils like commas
    F.ell(H3(0, .4980, .0010), (.0440, .0260, .0300), k=.007, rot=HEAD.pitch); F.cone(H3(.0205, .5030, .0060), H3(.0285, .4950, -.0090), .0200, .0170, k=.012); F.cone(H3(0, .5080, -.018), H3(0, .5000, -.052), .0115, .0080, k=.010)
    for a, b, r0, r1 in NOSTRIL: F.cone(a, b, r0, r1, k=.0045, op='sub')
    F.cone(H3(0, .5270, -.006), H3(0, .5060, -.058), .0024, .0030, k=.006, op='sub')
    F.cone((0, 1.385, .80), H3(0, .010, .030), .080, .062, k=.08); F.cone(H3(.050, .060, -.150), (.075, 1.12, .88), .080, .125, k=.09)      # nape, throat
    claws(F)
    F.add(lambda X, Y, Z: -(Y-.0005), (0, -.01, LO[2]), (.36, .02, 1.6), k=.003, op='and')
    log('grid', F.n, 'inside', int((F.d < 0).sum()))
    return F

# ------------------------------------------------ what the builder wants to know
EYEBALL, EYE_OUT = .0215, .0045                    # the ball itself: a little larger and further out than its socket, so that the lids open on all of the iris
def region(p):
    """0 trunk and neck, 1 foreleg, 2 hind leg, 3 head, 4 feet, 5 muzzle and mouth, 6 creases where legs leave the trunk, 7 ears"""
    u, v = HEAD.coords(p); x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; r = np.zeros(len(p), np.uint8)
    r[(y < .72) & (z > .25)] = 1; r[(y < .80) & (z < .0) & (z > -.80) & (y < .62+.9*np.clip(-z-.20, 0, .3)) & ~((x < .09) & (z < -.72))] = 2; r[(y < .140) & (z > -.80)] = 4
    r[(y > .66) & (y < .92) & (z > .20) & (z < .82)] = 6; r[(y > .68) & (y < .92) & (z < -.08) & (z > -.66) & (x < .17)] = 6
    h = (u > -.02) & (y > 1.05) & skull(u, v); r[h & (u <= .29)] = 3; r[h & (u > .29)] = 5; r[ears(p)] = 7; return r
def skull(u, v): return v > -.215+.25*np.maximum(u-.2, 0)+.5*np.maximum(.08-u, 0)
def ears(p):
    b, t = np.array(H3(*EAR['base'])), np.array(H3(*EAR['tip'])); a = t-b; q = np.column_stack([np.abs(p[:, 0]), p[:, 1:]])-b; h = q@a/(a@a); return (h > .06) & (np.linalg.norm(q-np.outer(h, a), axis=1) < .085)
def inside(p): return mouth(p[:, 0], p[:, 1], p[:, 2]) < .0015
WANT = (5600, 2700, 2700, 4300, 5200, 6200, 2600, 1500)
TEXEL = [.86, 1.3, 1.3, 1.75, 1.7, 2.15, 1., 1.5]
TEETH = dict(tongue=(.215, .462, .0255),
 upper=[('inc', .4785, .0050, .0150, .0085, .0080), ('inc', .4755, .0140, .0160, .0090, .0085), ('inc', .4690, .0225, .0215, .0100, .0095), ('fang', .4470, .0335, .0500, .0185, .0130), ('pre', .4220, .0360, .0135, .0120, .0065), ('pre', .4000, .0385, .0185, .0200, .0075), ('pre', .3740, .0400, .0205, .0230, .0080), ('pre', .3420, .0410, .0270, .0360, .0110), ('mol', .3110, .0400, .0150, .0230, .0190), ('mol', .2910, .0375, .0110, .0140, .0160)],
 lower=[('inc', .4685, .0040, .0140, .0065, .0075), ('inc', .4665, .0112, .0150, .0075, .0080), ('inc', .4620, .0185, .0165, .0085, .0085), ('fang', .4590, .0268, .0450, .0175, .0130), ('pre', .4180, .0300, .0110, .0100, .0060), ('pre', .3980, .0320, .0165, .0190, .0070), ('pre', .3740, .0335, .0180, .0210, .0075), ('pre', .3500, .0345, .0190, .0220, .0080), ('pre', .3180, .0350, .0265, .0400, .0105), ('mol', .2890, .0335, .0140, .0180, .0130)])
WHISKERS = dict(upper=(24, (.385, .470), (-.080, -.030)), lower=(8, (.40, .455), (-.115, -.095)), long=(.045, .080), colours=((34, 28, 26), (210, 200, 186)))
for row in ('upper', 'lower'): TEETH[row] = [(k_, u_, round(x_*1.145, 5), *r_) for k_, u_, x_, *r_ in TEETH[row]]      # the row of teeth is as wide as the broad muzzle asks
LIP_UP = lambda u, v: ss(.335, .385, u)*ss(.018, -.030, v-HEAD.lipline(u)-.030)
LIP_DOWN = lambda cu, cv: ss(.36, .42, cu)*ss(-.040, -.012, cv-HEAD.lipline(cu))
NOSE_AT = ((.0260, .500, -.004), .0200)
COATS = ('grey', 'black'); LID = (58, 48, 42); TUFTS = 150; TUFT = .062; TUFTCOL = (205, 192, 172)
BODY = dict(trunk=[-.47, -.115, .165, .440], neckroot=.20, neckfloor=.70, tail=[.02, .16, .40, .64, .88],
 fore=dict(joints=('scap', 'hum', 'rad', 'mcar', 'fpas', 'fhoof'), halves=(None, 'elb', 'knee', 'ffet', None), widths=[.11, .085, .052, .032, .022], tilt={'hum': (-.80, -.60), 'rad': (-.80, -.60)}, ys=[0, .10, .25, .46, .70, .85], x=[.092, .091, .090, .0965, .106, .110], z=[.60, .57, .522, .506, .478, .465], wx=[.085, .080, .058, .056, .075, .085], wz=[.150, .125, .075, .080, .105, .130], upper=[(1.30, .500), (1.02, .640), (.690, .480)], reach=(.24, .06), most=.86, side=.09, free=(.82, .66)),
 hind=dict(joints=('fem', 'tib', 'mtar', 'hpas', 'hhoof'), halves=('sti', 'hock', 'hfet', None), widths=[.115, .055, .032, .022], tilt={'mtar': (-.53, -.85)}, sure={'mtar': (.27, .17)}, ys=[0, .10, .25, .36, .50, .70, .85], x=[.100, .099, .098, .100, .105, .118, .115], z=[-.55, -.58, -.636, -.640, -.590, -.455, -.46], wx=[.080, .076, .056, .056, .062, .082, .10], wz=[.150, .125, .080, .090, .105, .185, .24], upper=[(1.12, -.560), (.90, -.470), (.710, -.360)], reach=(.29, .08), most=.90, side=.085, free=(.84, .64)),
 flesh=[('tri', (.140, .960, .460), (.10, .16, .12), .40), ('glu', (.140, 1.06, -.60), (.11, .18, .13), .40), ('throat', (0, 1.16, 1.06), (.09, .09, .09), .45), ('mane', (0, 1.03, .84), (.17, .16, .14), .45), ('belly', (0, .78, -.05), (.17, .12, .28), .40)])
