"""Sculpt of a grizzly bear (Ursus arctos horribilis) at rig size: the hump stands 1.50 m high here, 1.1 m in life, so one real centimetre is 1.35.
Shape from photographs by the US National Park Service (public domain, listed in assets/hunters/SOURCES.txt): a hump of muscle over the
shoulders, a dip, and a rump almost as high; a barrel of a body, as fat as it gets before the winter, with the belly low between legs like
pillars that stand wide apart; a broad dished face in a thick ruff, small round ears far apart, fore paws turned in with claws as long as
a finger, and hind feet that stand on the whole sole.
The surface is the lie of the winter coat, a few centimetres below the tips of the guard hairs."""
import numpy as np, math
from wolf_field import *

HEAD = Head((.940, 1.300), -25, (.150, -.085), 14, 2.6, [(.10, -.098), (.28, -.1420), (.33, -.1440), (.38, -.1330), (.43, -.1150), (.48, -.1000), (.52, -.0920), (.55, -.0880), (.58, -.0860)], .205, 1.17)
H3, J3 = HEAD.H3, HEAD.J3
JOINTS = {
 'root': (None, (0, 0, 0)), 'hips': ('root', (0, 1.090, -.640)), 'spine1': ('hips', (0, 1.130, -.340)), 'spine2': ('spine1', (0, 1.140, -.020)), 'chest': ('spine2', (0, 1.170, .300)),
 'neck1': ('chest', (0, 1.170, .590)), 'neck2': ('neck1', (0, 1.205, .710)), 'neck3': ('neck2', (0, 1.245, .822)), 'head': ('neck3', (0, 1.290, .925)), 'jaw': ('head', H3(0, *HEAD.JH)),
 'mane': ('neck2', (0, .880, .780)), 'belly': ('spine2', (0, .580, -.020)), 'tail1': ('hips', (0, 1.120, -1.040)), 'tail2': ('tail1', (0, 1.030, -1.095))}
EAR = dict(base=(.184, .030, .070), tip=(.244, -.006, .166), wide=.096, w=[.050, .055, .057, .055, .047])
EYE = np.array([.0900, .3080, .0230]); LOOK = np.array([.46, .87, .13]); LOOK /= np.linalg.norm(LOOK); EYEBALL = .0160       # (x, u, v)
for s, S in ((1, 'L'), (-1, 'R')):
    JOINTS.update({'ear'+S: ('head', H3(s*EAR['base'][0], *EAR['base'][1:])), 'lid'+S: ('head', H3(s*EYE[0], *EYE[1:])),
     'scap'+S: ('chest', (s*.170, 1.280, .470)), 'hum'+S: ('scap'+S, (s*.262, .985, .660)), 'rad'+S: ('hum'+S, (s*.284, .715, .455)), 'mcar'+S: ('rad'+S, (s*.266, .200, .525)),
     'fpas'+S: ('mcar'+S, (s*.262, .076, .592)), 'fhoof'+S: ('fpas'+S, (s*.250, .043, .674)),
     'fem'+S: ('hips', (s*.190, 1.000, -.720)), 'tib'+S: ('fem'+S, (s*.262, .605, -.525)), 'mtar'+S: ('tib'+S, (s*.236, .180, -.840)), 'hpas'+S: ('mtar'+S, (s*.240, .070, -.645)), 'hhoof'+S: ('hpas'+S, (s*.246, .041, -.560))})
JOINTS.update({'tongue1': ('jaw', J3(0, .290, -.138)), 'tongue2': ('tongue1', J3(0, .385, -.128)), 'tongue3': ('tongue2', J3(0, .460, -.110)),
 'lipUL': ('head', H3(.060, .465, -.078)), 'lipUR': ('head', H3(-.060, .465, -.078)), 'lipD': ('jaw', J3(0, .488, -.115)), 'nosL': ('head', H3(.026, .540, .002)), 'nosR': ('head', H3(-.026, .540, .002)), 'throat': ('neck2', (0, 1.000, .930))})
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['tri'+S] = ('scap'+S, (s*.330, .900, .430))
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['glu'+S] = ('hips', (s*.290, .980, -.850))
HALF = {'elb': ('hum', 'rad'), 'knee': ('rad', 'mcar'), 'ffet': ('mcar', 'fpas'), 'sti': ('fem', 'tib'), 'hock': ('tib', 'mtar'), 'hfet': ('mtar', 'hpas')}
for S in 'LR':
    for n, (p, q) in HALF.items(): JOINTS[n+S] = (p+S, JOINTS[q+S][1])
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['eye'+S] = ('head', H3(s*EYE[0], *EYE[1:]))

LO, HI = (0, -.01, -1.26), (.56, 1.72, 1.66)
FINE_BOXES = [((0, .74, .82), (.33, 1.62, 1.62)), ((.09, -.01, .40), (.43, .34, .90)), ((.09, -.01, -1.00), (.43, .30, -.44))]
TRUNK = ([-1.10, -1.05, -.97, -.86, -.70, -.50, -.28, -.05, .16, .32, .44, .56, .68, .79, .88],
         [.760, .680, .610, .560, .520, .487, .466, .455, .457, .475, .500, .535, .590, .680, .80])
FEET = [(.260, .596, 1.16, -.27), (.241, -.642, 1.06, .12)]                 # x, z of the ball of the foot, size, turned out by (the fore paws turn in)
def toes(n):
    """the five toes of a foot, side by side: knuckle, middle, tip, and the claw: a long shallow bow in front, a short one behind"""
    x, z, g, yaw = FEET[n]; c, s_ = math.cos(yaw), math.sin(yaw); out = []; L = 1. if n == 0 else .52
    for a0, f in ((-.0830, -.012), (-.0420, .012), (.0, .018), (.0420, .012), (.0830, -.014)):
        def at(a, y, b): return (x+(a*c+b*s_)*g, y, z+(b*c-a*s_)*g)
        t = .100+f; out.append((at(a0*.92, .082, .012), at(a0*.98, .068, .058+f), at(a0*1.04, .037, t), [at(a0*1.05, .054, t+.004), at(a0*1.07, .058, t+.004+.036*L), at(a0*1.10, .042, t+.004+.078*L), at(a0*1.12, .015, t+.004+.112*L)]))
    return out
TOES = [toes(0), toes(1)]
NOSTRILS = [((.0200, .5680, -.0010), (.0180, .520, .000), .0116, .0076), ((.0280, .5610, -.0050), (.0450, .5340, -.0190), .0066, .0030)]
NOSTRIL = [(H3(*a), H3(*b), r*HEAD.size, q*HEAD.size) for a, b, r, q in NOSTRILS]
def claw_tubes():
    T = []
    for n in (0, 1):
        g = FEET[n][2]
        for *_, c in TOES[n]: T += [(c[0], c[1], .0140*g, .0128*g), (c[1], c[2], .0128*g, .0094*g), (c[2], c[3], .0094*g, .0022)]
    return T
CLAWS = claw_tubes()

def mouth(X, Y, Z):
    """inside of the mouth, in the units of the head: below the palate, above the floor of the jaw, between the cheeks (negative inside)"""
    u, v, cu, cv = HEAD.face(Y, Z); x = np.abs(X)/HEAD.size; rho = np.hypot(u-HEAD.JH[0], v-HEAD.JH[1]); r = rho+HEAD.JH[0]
    up = pchip([.17, .25, .33, .40, .46, .53], [.034, .046, .0540, .0530, .0500, .0440], r); lo = pchip([.17, .25, .33, .40, .46, .53], [.032, .044, .0505, .0485, .0445, .0370], r); wide = np.where(cv > v, lo, up)
    arch = .032-.014*(x/.048)**2-.011*ss(.46, .52, u)
    roof = v-(HEAD.lipline(u)+arch)
    floor = (HEAD.lipline(cu)-.028+.012*(x/.040)**2+.011*ss(.45, .50, cu))-cv
    front = np.where(v > HEAD.lipline(u), np.hypot(np.maximum(u-.484, 0), x*.92)-.0490, np.where(cv < HEAD.lipline(cu), np.hypot(np.maximum(cu-.472, 0), x*.98)-.0430, -1))
    d = smax(smax(roof, floor, .008), x-wide, .010)
    return smax(smax(d, .080-rho, .02), front, .006)*HEAD.size

EARW = ([-.12, .0, .16, .36, .60, .80, .92, .975, 1.0], [.036, .064, .0720, .0755, .0740, .0625, .0460, .0320, .0170]); EARD = ([-.30, 0, .25, .55, 1], [.040, .038, .032, .024, .012])
def ear_axes():
    b = np.array(H3(*EAR['base'])); t = np.array(H3(*EAR['tip'])); a = t-b; L = float(np.linalg.norm(a)); a /= L
    f = np.array([.60, .04, .79]); f -= a*(f@a); f /= np.linalg.norm(f); return b, t, a, L, f, np.cross(a, f)                    # opens forwards
def ear(F, k=.024):
    """a round, thick cup, sculpted into the head so that its root has no seam"""
    b, t, a, L, f, s = ear_axes()
    def f_(X, Y, Z):
        x, y, z = X-b[0], Y-b[1], Z-b[2]; h = (x*a[0]+y*a[1]+z*a[2])/L; q = x*s[0]+y*s[1]+z*s[2]; r = x*f[0]+y*f[1]+z*f[2]
        w = pchip(*EARW, h); dp = pchip(*EARD, h); m = np.clip(q/np.maximum(w, .004), -1.2, 1.2); cup = -dp*(1-m*m)+.012*m*(1-h)
        slope = np.sqrt(1+(2*dp*np.minimum(np.abs(m), 1)/np.maximum(w, .02))**2); th = .0200-.0035*np.clip(h, 0, 1)-.0020*m*m
        return np.sqrt(np.maximum(np.abs(q)-w, 0)**2+((r-cup)/slope)**2+(np.maximum(h-1, 0)*L)**2+(np.maximum(-.06-h, 0)*L)**2)-th
    F.add(f_, np.minimum(b, t)-.085, np.maximum(b, t)+.085, k=k)
    F.cone(b-a*.035-f*.045, b+a*.030-f*.040, .052, .030, k=.035); F.cone(b-a*.03+s*.040-f*.016, b+a*.030+s*.052-f*.006, .038, .016, k=.030); F.cone(b-a*.03-s*.040-f*.016, b+a*.030-s*.052-f*.006, .038, .016, k=.030)

def paw(F, n):
    x, z, g, yaw = FEET[n]; T = TOES[n]
    F.ell((x, .066, z+.004), (.106*g, .058, .072*g), k=.040, yaw=yaw)                                                   # the ball, one broad pad under it
    F.ell((x, .022, z+.012), (.096*g, .026, .048*g), k=.014, yaw=yaw)
    if not n: F.ell((x+.004, .058, z-.080), (.098*g, .054, .084*g), k=.040, yaw=yaw)                                    # the heel of the hand
    if n: F.cone((x-.003, .070, -.855), (x, .062, z-.02), .086, .094, k=.050, sx=1.); F.ell((x-.003, .054, -.875), (.080, .060, .078), k=.040)          # the long sole, down to the heel
    for a, b, c, _ in T:
        F.cone(a, b, .0290*g, .0285*g, k=.018); F.cone(b, c, .0285*g, .0250*g, k=.0100)
        F.ell((c[0], .0190, c[2]-.010*g), (.0205*g, .0195, .0290*g), k=.007)
def claws(F):
    for a, b, ra, rb in CLAWS: F.cone(a, b, ra, rb, k=.0022, sx=.72)

def head(F0):
    """skull, muzzle, eyes and mouth, in the units of the head: high forehead, a dish at the eyes, a short square muzzle, broad cheeks"""
    Q = HEAD.small(); F = Zoom(F0, (0, HEAD.P[1], HEAD.P[0]), HEAD.size); H3 = Q.H3
    def lips_up(d, X, Y, Z):
        u, v, cu, cv = Q.face(Y, Z); d = smax(d, (u-.5420)+.50*np.maximum(-.038-v, 0), .014)
        return smax(d, Q.lipline(u)-v-.0050+.004*np.exp(-(X/.009)**2)*ss(.50, .54, u)-.10*ss(.012, -.010, Q.corner_ahead(Y, Z)), .010)
    F.loft(tuple(Q.P), tuple(Q.hd), -.140, .550, [(-.14, .050, .10, .100), (-.08, .100, .15, .165), (-.02, .132, .185, .212), (.05, .150, .205, .2240), (.11, .160, .212, .2230), (.17, .1610, .210, .2110), (.215, .153, .204, .1960), (.250, .138, .197, .1640),
        (.285, .113, .189, .1300), (.318, .0820, .181, .1110), (.350, .0590, .174, .1020), (.395, .0455, .164, .0965), (.450, .0410, .150, .0915), (.500, .0365, .134, .0850), (.530, .0285, .120, .0740), (.550, .0140, .102, .0580)], k=.050, pu=2.1, pd=2.5, cap=.014, wide=-.12, trim=lips_up)
    def lips_down(d, X, Y, Z):
        u, v, cu, cv = Q.face(Y, Z); return smax(d, cv-Q.lipline(cu)-.0010-.10*ss(.012, -.010, Q.corner_ahead(Y, Z)), .008)
    ju = [(.04, -.055, .262, .170), (.10, -.060, .272, .174), (.17, -.075, .264, .158), (.24, -.090, .246, .1320), (.30, -.108, .226, .1060), (.36, -.110, .206, .0880), (.41, -.100, .1930, .0780), (.455, -.085, .1820, .0720), (.485, -.076, .1720, .0650), (.510, -.070, .1560, .0530), (.527, -.068, .132, .0360)]
    jp = Q.pitch-Q.close; jd = np.array([math.cos(jp), math.sin(jp)]); jn = np.array([-jd[1], jd[0]]); jorg = Q.H(*Q.JH)-jd*Q.JH[0]-jn*Q.JH[1]
    F.loft(tuple(jorg), tuple(jd), .03, .530, ju, k=.014, pu=2.6, pd=2.0, cap=.016, trim=lips_down)
    def cheek(X, Y, Z):                                                                                                 # between the jaws, up to the corner of the mouth
        u, v, cu, cv = Q.face(Y, Z); rho = np.hypot(u-Q.JH[0], v-Q.JH[1]); w = pchip([.04, .10, .15, .20, .24], [.160, .146, .1240, .1050, .0920], rho)
        return smax(smax(np.abs(X)-w, smax(v+.055, -.215-cv, .01), .014), smax(Q.corner_ahead(Y, Z), .03-rho, .01), .012)
    F.add(cheek, (0, .82, .94), (.17, 1.36, 1.40), k=.022)
    F.ell(H3(.140, .110, -.105), (.072, .115, .100), k=.055, rot=Q.pitch)                                               # masseter
    F.cone(H3(.188, .085, -.030), H3(.116, .285, -.046), .058, .034, k=.055)                                            # cheek bone
    F.cone(H3(.070, .175, .112), H3(.074, .275, .070), .046, .0290, k=.060)                                             # brow
    F.cone(H3(0, .200, .182), H3(0, .300, .118), .010, .010, k=.070, op='sub')                                          # furrow between them
    F.cone(H3(.026, .325, .034), H3(.022, .505, .013), .034, .026, k=.045)                                              # bridge of the nose
    F.cone(H3(.142, .362, -.035), H3(.126, .432, -.058), .017, .012, k=.055, op='sub')                                  # hollow in front of the cheek
    F.ell(H3(.0560, .470, -.068), (.0290, .034, .068), k=.040, rot=Q.pitch-.16)                                         # lips, thick at the front
    F.cone(H3(.205, .045, -.030), H3(.180, .040, -.215), .092, .118, k=.090, sx=.80)                                    # ruff behind the jaw
    # eyes: small, deep, close to the muzzle
    e = H3(*EYE); F.ell(e, (.0235, .0225, .0245), k=.026, rot=Q.pitch)
    out = lambda a, b, q: np.array(H3(EYE[0]+a+LOOK[0]*q, EYE[1]+b[0]+LOOK[1]*q, EYE[2]+b[1]+LOOK[2]*q))
    F.cone(out(.0085, (-.0088, .0036), .0190), out(-.0078, (.0090, -.0044), .0190), .0082, .0070, k=.0030, op='sub')
    F.cone(out(.0115, (-.0120, .0140), .0150), out(-.0080, (.0095, .0080), .0170), .0064, .0056, k=.012)                 # fold of the upper lid
    ear(F0)
    F0.add(mouth, (0, .76, 1.00), (.095, 1.26, 1.60), k=.006, op='sub')
    # nose: a broad naked pad ahead of the lips
    F.ell(H3(0, .5360, -.0010), (.0530, .0290, .0350), k=.008, rot=Q.pitch); F.cone(H3(.0260, .5420, .0050), H3(.0350, .5340, -.0120), .0205, .0180, k=.014); F.cone(H3(0, .5440, -.022), H3(0, .5360, -.075), .0125, .0085, k=.012)
    for a, b, r0, r1 in NOSTRILS: F.cone(H3(*a), H3(*b), r0, r1, k=.0045, op='sub')
    F.cone(H3(0, .5660, -.010), H3(0, .5440, -.080), .0026, .0034, k=.006, op='sub')

def sculpt(h=.004, log=print, **box):
    F = Field(h, **(box or dict(lo=LO, hi=HI)))
    zs, bt = TRUNK
    tp = [.960, 1.065, 1.175, 1.280, 1.352, 1.384, 1.378, 1.352, 1.334, 1.352, 1.386, 1.404, 1.394, 1.360, 1.305]
    wd = [.120, .215, .295, .352, .392, .418, .440, .444, .432, .420, .408, .394, .368, .325, .245]
    F.loft((0, .94), (1, 0), -1.125, .90, [(z, t-.94, .94-b, w) for z, t, b, w in zip(zs, tp, bt, wd)], k=.03, pu=2.05, pd=2.15, cap=.10, wide=-.050)
    F.cone((.030, 1.235, .20), (.030, 1.315, .44), .090, .140, k=.10); F.cone((.030, 1.315, .44), (.030, 1.322, .55), .140, .140, k=.10); F.cone((.030, 1.322, .55), (.030, 1.265, .77), .140, .135, k=.11)      # the hump: the muscles that drive the digging arms
    F.cone((.075, 1.150, -.80), (.050, 1.245, -.36), .190, .130, k=.12)                                                 # loins and rump
    F.ell((.545, 1.000, .205), (.060, .260, .070), k=.12, op='sub')                                                     # the hide dips behind the shoulder
    F.ell((.540, .900, -.420), (.050, .200, .080), k=.12, op='sub')                                                     # and in front of the thigh
    F.ell((0, .650, .580), (.230, .140, .180), k=.10)                                                                   # breast between the forelegs
    # hindquarter: a broad ham, a short shin, the ankle low above a flat foot
    F.cone((.185, 1.060, -.690), (.262, .690, -.560), .290, .205, k=.07, sx=.78)
    F.cone((.150, .990, -.860), (.240, .640, -.845), .230, .185, k=.06, sx=.88)
    F.cone((.264, .640, -.550), (.246, .330, -.735), .182, .136, k=.05, sx=.84)
    F.cone((.250, .620, -.810), (.240, .320, -.858), .160, .122, k=.05, sx=.86)
    F.post([(.520, .256, -.672, .1300, .1600), (.420, .252, -.712, .1270, .1520), (.340, .246, -.752, .1190, .1380), (.260, .241, -.786, .1130, .1270), (.190, .238, -.808, .1090, .1190), (.130, .237, -.816, .1080, .1190), (.095, .237, -.810, .1060, .1210)], k=.060, p=2.2)
    F.cone((.238, .105, -.905), (.239, .240, -.878), .066, .062, k=.035)                                                 # heel
    # forequarter: the arm hangs from the outside of the chest, a column down to the paw
    F.cone((.170, 1.270, .455), (.268, 1.000, .620), .205, .205, k=.08, sx=.78)
    F.ell((.268, .970, .640), (.130, .150, .115), k=.07)
    F.cone((.280, 1.080, .470), (.292, .740, .455), .222, .188, k=.06, sx=.78)
    F.post([(.920, .2850, .460, .1050, .1400), (.820, .2920, .462, .1500, .1850), (.700, .2920, .468, .1580, .1880), (.600, .2880, .480, .1520, .1730), (.500, .2840, .493, .1440, .1580), (.400, .2790, .505, .1360, .1450), (.320, .2740, .514, .1290, .1350), (.250, .2700, .521, .1240, .1280),
            (.200, .2670, .529, .1210, .1230), (.150, .2640, .541, .1180, .1180), (.105, .2620, .560, .1140, .1060), (.070, .2610, .574, .1060, .0900)], k=.050, p=2.2)
    F.ell((.298, .745, .322), (.072, .090, .058), k=.050)                                                               # elbow
    F.ell((.2620, .155, .418), (.052, .038, .026), k=.030)                                                              # pad behind the wrist
    for n in (0, 1): paw(F, n)
    F.cone((0, 1.060, -.995), (0, .970, -1.045), .052, .036, k=.10)                                                    # what there is of a tail
    # neck: as thick as the head is wide, so that nothing of it shows
    A = np.array([.48, 1.110]); d = HEAD.P-A; L = float(np.hypot(*d)); d = d/L
    F.loft(tuple(A), tuple(d), -.04, L+.17, [(0, .335, .520, .385), (.2*L, .315, .500, .378), (.4*L, .292, .470, .364), (.6*L, .268, .430, .344), (.8*L, .243, .380, .318), (L+.02, .205, .310, .280), (L+.10, .120, .200, .190), (L+.17, .020, .050, .050)], k=.10, pu=1.95, pd=2.0, cap=.03, wide=-.03)
    F.cone((.030, 1.300, .72), H3(.030, .040, .040), .150, .125, k=.10); F.cone(H3(.090, .060, -.160), (.150, .900, .78), .140, .215, k=.10)      # nape, throat
    head(F)
    claws(F)
    F.add(lambda X, Y, Z: -(Y-.0005), (0, -.01, LO[2]), (HI[0], .02, 1.6), k=.003, op='and')
    log('grid', F.n, 'inside', int((F.d < 0).sum()))
    return F

# ------------------------------------------------ what the builder wants to know
EYEBALL, EYE_OUT = .0190*HEAD.size, .0118*HEAD.size                    # the ball a little larger and further out than its socket, so that the lids open on it
def skull(u, v): return v > -.250+.25*np.maximum(u-.22, 0)+.5*np.maximum(.08-u, 0)
def region(p):
    """0 trunk and neck, 1 foreleg, 2 hind leg, 3 head, 4 feet, 5 muzzle and mouth, 6 creases where legs leave the trunk, 7 ears"""
    u, v = HEAD.coords(p); x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; r = np.zeros(len(p), np.uint8)
    r[(y < .58) & (z > .24) & (x > .10)] = 1; r[(y < .54) & (z < -.30) & (x > .08)] = 2; r[(y < .150)] = 4
    r[(y > .48) & (y < .84) & (z > .20) & (z < .84)] = 6; r[(y > .46) & (y < .80) & (z < -.24) & (z > -1.0)] = 6
    h = (u > -.02) & (y > .74) & (z > .86) & skull(u, v); r[h & (u <= .30)] = 3; r[h & (u > .30)] = 5; r[ears(p)] = 7; return r
def ears(p):
    b, t = np.array(H3(*EAR['base'])), np.array(H3(*EAR['tip'])); a = t-b; q = np.column_stack([np.abs(p[:, 0]), p[:, 1:]])-b; h = q@a/(a@a); return (h > .10) & (np.linalg.norm(q-np.outer(h, a), axis=1) < .106)
def inside(p): return mouth(p[:, 0], p[:, 1], p[:, 2]) < .0015
WANT = (6400, 2300, 2300, 4300, 6400, 5800, 2600, 1300)
TEXEL = [.84, 1.15, 1.15, 1.75, 1.7, 2.1, 1., 1.4]
TEETH = dict(tongue=(.235, .496, .0340),
 upper=[('inc', .5170, .0062, .0145, .0105, .0095), ('inc', .5135, .0180, .0155, .0115, .0100), ('inc', .5050, .0300, .0220, .0125, .0115), ('fang', .4790, .0440, .0560, .0250, .0180), ('mol', .4480, .0470, .0080, .0100, .0080), ('pre', .4080, .0490, .0160, .0230, .0130), ('mol', .3740, .0500, .0150, .0330, .0190), ('mol', .3330, .0500, .0135, .0440, .0200)],
 lower=[('inc', .5010, .0052, .0130, .0080, .0085), ('inc', .4985, .0150, .0140, .0090, .0090), ('inc', .4930, .0245, .0155, .0105, .0095), ('fang', .4850, .0355, .0500, .0235, .0175), ('mol', .4450, .0390, .0075, .0090, .0075), ('pre', .4130, .0420, .0140, .0190, .0110), ('mol', .3800, .0440, .0130, .0330, .0150), ('mol', .3420, .0450, .0120, .0360, .0170)])
WHISKERS = dict(upper=(12, (.42, .500), (-.095, -.045)), lower=(5, (.43, .485), (-.140, -.118)), long=(.030, .055), colours=((40, 32, 26), (150, 126, 98)))
LIP_UP = lambda u, v: ss(.355, .410, u)*ss(.022, -.034, v-HEAD.lipline(u)-.034)
LIP_DOWN = lambda cu, cv: ss(.39, .45, cu)*ss(-.046, -.014, cv-HEAD.lipline(cu))
NOSE_AT = ((.0310, .538, -.004), .0260)
COATS = ('brown',); LID = (44, 36, 32); TUFTS = 130; TUFT = .058; TUFTCOL = (128, 100, 70)
BODY = dict(skull=(.275, .72), trunk=[-.64, -.180, .140, .440], neckroot=.19, neckfloor=.60, tail=[-.05, .25, .75],
 fore=dict(joints=('scap', 'hum', 'rad', 'mcar', 'fpas', 'fhoof'), halves=(None, 'elb', 'knee', 'ffet', None), widths=[.17, .150, .090, .046, .030], tilt={'hum': (-.80, -.60), 'rad': (-.80, -.60)}, ys=[0, .10, .20, .45, .60, .70, .85], x=[.256, .260, .266, .281, .290, .300, .305], z=[.63, .59, .530, .500, .480, .470, .462], wx=[.185, .180, .150, .160, .165, .175, .185], wz=[.250, .220, .155, .175, .200, .220, .235], upper=[(1.25, .470), (.985, .635), (.715, .455)], reach=(.34, .12), most=.86, side=.20, free=(.78, .56)),
 hind=dict(joints=('fem', 'tib', 'mtar', 'hpas', 'hhoof'), halves=('sti', 'hock', 'hfet', None), widths=[.180, .090, .052, .030], tilt={}, sure={'mtar': (.16, .09)}, ys=[0, .10, .22, .36, .55, .75], x=[.242, .240, .240, .247, .256, .250], z=[-.73, -.74, -.805, -.765, -.690, -.680], wx=[.180, .175, .150, .160, .185, .220], wz=[.330, .320, .175, .195, .270, .330], upper=[(1.04, -.720), (.82, -.640), (.605, -.550)], reach=(.40, .14), most=.90, side=.18, free=(.76, .54)),
 flesh=[('tri', (.330, .900, .430), (.15, .22, .18), .40), ('glu', (.290, .980, -.85), (.18, .25, .20), .40), ('throat', (0, .96, .94), (.15, .13, .13), .45), ('mane', (0, .86, .76), (.30, .20, .20), .45), ('belly', (0, .54, -.05), (.36, .17, .42), .50)])
