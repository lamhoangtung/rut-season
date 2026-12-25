"""Anatomical signed-distance sculpt of a bull elk (Cervus canadensis).
Space: x = elk's left, y = up, z = forward, metres. Hooves on y = 0, withers ~1.5 m.
Only x >= 0 is evaluated, then mirrored."""
import numpy as np, math

# ------------------------------------------------------------------ skeleton
P = np.array([1.10, 1.585])                 # poll (z, y)
HEAD_PITCH = math.radians(-32)
hd = np.array([math.cos(HEAD_PITCH), math.sin(HEAD_PITCH)])   # along the face
hu = np.array([-hd[1], hd[0]])                                 # out of the forehead
def H(u, v):                                 # head-local -> (z, y)
    return P + hd*u + hu*v
def H3(x, u, v):
    q = H(u, v); return (x, q[1], q[0])
JAW_OPEN = math.radians(14)                  # the mouth is sculpted open; the rig turns the jaw back by this much
CLOSE = JAW_OPEN+math.radians(3.2)           # and by this much until the lips touch
JH = (0.075, -0.055)                         # jaw hinge (u, v)
def turn(u, v, a):                           # turn (u, v) about the hinge; a > 0 opens the mouth
    du, dv = u-JH[0], v-JH[1]; c, s = math.cos(a), math.sin(a)
    return JH[0]+c*du+s*dv, JH[1]-s*du+c*dv
def J(u, v): return turn(u, v, CLOSE)        # closed-mouth coords -> where the open jaw carries them
def unJ(u, v): return turn(u, v, -CLOSE)     # and back
def J3(x, u, v): return H3(x, *J(u, v))
LIP = ([.05, .30, .355, .385, .42, .455, .485, .51], [-.050, -.047, -.0475, -.0500, -.0505, -.0480, -.0430, -.0385])   # the line between the lips
def lipline(u): return pchip(*LIP, u)
CORNER = .338                                # distance of the corner of the mouth from the hinge

JOINTS = {   # name: (parent, (x, y, z))
 'root':   (None,   (0, 0, 0)),
 'hips':   ('root', (0, 1.13, -0.40)),
 'spine1': ('hips', (0, 1.20, -0.20)),
 'spine2': ('spine1',(0, 1.21, 0.05)),
 'chest':  ('spine2',(0, 1.22, 0.30)),
 'neck1':  ('chest',(0, 1.21, 0.60)),
 'neck2':  ('neck1',(0, 1.335, 0.775)),
 'neck3':  ('neck2',(0, 1.465, 0.94)),
 'head':   ('neck3',(0, 1.575, 1.085)),
 'jaw':    ('head', H3(0, *JH)),
 'mane':   ('neck2',(0, 1.10, 0.86)),
 'belly':  ('spine2',(0, 0.86, 0.0)),
 'tail1':  ('hips', (0, 1.225, -0.665)),
 'tail2':  ('tail1',(0, 1.165, -0.715)),
}
for s, S in ((1, 'L'), (-1, 'R')):
    JOINTS.update({
     'ear'+S:   ('head', H3(s*0.080, -.018, 0.030)),
     'lid'+S:   ('head', H3(s*0.078, 0.140, 0.027)),
     'scap'+S:  ('chest',(s*0.10, 1.33, 0.455)),
     'hum'+S:   ('scap'+S,(s*0.165, 0.985, 0.665)),
     'rad'+S:   ('hum'+S,(s*0.150, 0.785, 0.475)),
     'mcar'+S:  ('rad'+S,(s*0.124, 0.425, 0.508)),
     'fpas'+S:  ('mcar'+S,(s*0.115, 0.128, 0.496)),
     'fhoof'+S: ('fpas'+S,(s*0.115, 0.058, 0.538)),
     'fem'+S:   ('hips', (s*0.120, 1.055, -0.425)),
     'tib'+S:   ('fem'+S,(s*0.180, 0.755, -0.265)),
     'mtar'+S:  ('tib'+S,(s*0.132, 0.480, -0.588)),
     'hpas'+S:  ('mtar'+S,(s*0.125, 0.130, -0.572)),
     'hhoof'+S: ('hpas'+S,(s*0.125, 0.058, -0.530)),
    })

# later additions go to the end so that older indices stay valid
JOINTS.update({
 'tongue1': ('jaw', J3(0, .235, -.074)), 'tongue2': ('tongue1', J3(0, .325, -.064)), 'tongue3': ('tongue2', J3(0, .395, -.060)),
 'lipUL': ('head', H3(.034, .418, -.012)), 'lipUR': ('head', H3(-.034, .418, -.012)), 'lipD': ('jaw', J3(0, .415, -.078)),
 'nosL': ('head', H3(.030, .466, .018)), 'nosR': ('head', H3(-.030, .466, .018)), 'throat': ('neck2', (0, 1.335, 1.065)),
})
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['tri'+S] = ('scap'+S, (s*.165, 1.000, .455))
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['glu'+S] = ('hips', (s*.165, 1.080, -.470))
# joints that turn half as far as the one they serve: they keep knees and hocks round when the leg folds
HALF = {'elb': ('hum', 'rad'), 'knee': ('rad', 'mcar'), 'ffet': ('mcar', 'fpas'), 'sti': ('fem', 'tib'), 'hock': ('tib', 'mtar'), 'hfet': ('mtar', 'hpas')}
for S in 'LR':
    for n, (p, q) in HALF.items(): JOINTS[n+S] = (p+S, JOINTS[q+S][1])
# the middle of each eyeball: it turns in its socket
EYEBALL = .0222
for s, S in ((1, 'L'), (-1, 'R')): JOINTS['eye'+S] = ('head', H3(s*.0775, .141, .025))

# ------------------------------------------------------------------ helpers
def pchip(xs, ys, x):
    """monotone cubic interpolation, clamped"""
    xs = np.asarray(xs, float); ys = np.asarray(ys, float)
    h = np.diff(xs); d = np.diff(ys)/h
    m = np.zeros_like(ys)
    for i in range(1, len(xs)-1):
        if d[i-1]*d[i] > 0:
            w1, w2 = 2*h[i]+h[i-1], h[i]+2*h[i-1]
            m[i] = (w1+w2)/(w1/d[i-1]+w2/d[i])
    m[0], m[-1] = d[0], d[-1]
    x = np.clip(x, xs[0], xs[-1])
    i = np.clip(np.searchsorted(xs, x)-1, 0, len(xs)-2)
    t = (x-xs[i])/h[i]; t2 = t*t; t3 = t2*t
    return ((2*t3-3*t2+1)*ys[i]+(t3-2*t2+t)*h[i]*m[i]+(-2*t3+3*t2)*ys[i+1]+(t3-t2)*h[i]*m[i+1]).astype(np.float32)

class Field:
    def __init__(s, h=0.004, lo=(0, -0.01, -0.80), hi=(0.36, 1.82, 1.66)):
        s.h = h; s.lo = np.array(lo, float); s.n = np.ceil((np.array(hi)-s.lo)/h).astype(int)+1
        s.d = np.full(s.n, 0.12, np.float32)
        s.ax = [(s.lo[i]+np.arange(s.n[i])*h).astype(np.float32) for i in range(3)]
    def block(s, lo, hi):
        a = [max(0, int(math.floor((lo[i]-s.lo[i])/s.h))) for i in range(3)]
        b = [min(int(s.n[i]), int(math.ceil((hi[i]-s.lo[i])/s.h))+1) for i in range(3)]
        sl = tuple(slice(a[i], max(a[i], b[i])) for i in range(3))
        X = s.ax[0][sl[0]][:, None, None]; Y = s.ax[1][sl[1]][None, :, None]; Z = s.ax[2][sl[2]][None, None, :]
        return sl, X, Y, Z
    def add(s, f, lo, hi, k=0.02, op='add'):
        m = k+0.05
        sl, X, Y, Z = s.block([l-m for l in lo], [q+m for q in hi])
        a = s.d[sl]
        if a.size == 0: return
        b = np.broadcast_to(f(X, Y, Z), a.shape).astype(np.float32)
        if op == 'sub':   # smooth max(a, -b)
            b = -b
            t = np.clip(0.5-0.5*(b-a)/k, 0, 1); r = b+(a-b)*t+k*t*(1-t)
        elif op == 'and':
            t = np.clip(0.5-0.5*(b-a)/k, 0, 1); r = b+(a-b)*t+k*t*(1-t)
        else:
            t = np.clip(0.5+0.5*(b-a)/k, 0, 1); r = b+(a-b)*t-k*t*(1-t)
        s.d[sl] = r

    def cone(s, a, b, ra, rb, k=0.02, sx=1.0, op='add'):
        """round cone a->b; sx < 1 flattens it sideways about its own axis"""
        a = np.array(a, np.float32); b = np.array(b, np.float32)
        lo = np.minimum(a-ra, b-rb); hi = np.maximum(a+ra, b+rb)
        ba = b-a; L2 = float((ba*ba).sum())
        def f(X, Y, Z):
            t = np.clip(((X-a[0])*ba[0]+(Y-a[1])*ba[1]+(Z-a[2])*ba[2])/L2, 0, 1)
            dx = (X-a[0]-ba[0]*t)/sx; dy = Y-a[1]-ba[1]*t; dz = Z-a[2]-ba[2]*t
            return (np.sqrt(dx*dx+dy*dy+dz*dz)-(ra+(rb-ra)*t))*(sx if sx < 1 else 1)
        s.add(f, lo, hi, k, op)

    def post(s, st, k=0.012, p=2.2, op='add', round_=.010):
        """swept slices along y. st: list of (y, x, z, halfwidth, halfdepth), from top to bottom. p: squareness, a number or [(y, p), ...]"""
        st = np.array(sorted(st), float); y0, y1 = st[0, 0], st[-1, 0]; sq = p
        lo = (st[:, 1]-st[:, 3]).min(), y0, (st[:, 2]-st[:, 4]).min(); hi = (st[:, 1]+st[:, 3]).max(), y1, (st[:, 2]+st[:, 4]).max()
        def f(X, Y, Z):
            cx, cz, w, d = (pchip(st[:, 0], st[:, i], Y) for i in (1, 2, 3, 4))
            p = pchip(*zip(*sorted(sq)), Y) if isinstance(sq, list) else sq; m = np.minimum(w, d); q = ((np.abs(X-cx)/w)**p+(np.abs(Z-cz)/d)**p)**(1/p)
            g = (q-1)*m; e = np.maximum(y0-Y, Y-y1)+round_
            return np.where(e > 0, np.sqrt(np.maximum(g+round_, 0)**2+e*e)-round_+np.minimum(np.maximum(g+round_, e), 0), g)
        s.add(f, lo, hi, k, op)
    def raise_(s, f, lo, hi):
        """push the surface out by f(X, Y, Z) metres (in, where negative)"""
        sl, X, Y, Z = s.block(lo, hi)
        if s.d[sl].size: s.d[sl] -= np.broadcast_to(f(X, Y, Z), s.d[sl].shape).astype(np.float32)
    def vein(s, pts, r, up, side=0.0, depth=None):
        """a raised cord (up > 0) or crease (up < 0) that runs along pts = [(x, y, z), ...] on the skin: r wide, up high.
        depth: how far from the line, across the skin, it still reaches (default 3 r)"""
        pts = np.array(pts, np.float32); m = 3*r+(depth or 0)
        def f(X, Y, Z):
            d = None
            for a, b in zip(pts[:-1], pts[1:]):
                ba = b-a; t = np.clip(((X-a[0])*ba[0]+(Y-a[1])*ba[1]+(Z-a[2])*ba[2])/float(ba@ba), 0, 1)
                q = ((X-a[0]-ba[0]*t)*side)**2+(Y-a[1]-ba[1]*t)**2+(Z-a[2]-ba[2]*t)**2; d = q if d is None else np.minimum(d, q)
            return up*np.exp(-d/(r*r))
        s.raise_(f, pts.min(0)-m, pts.max(0)+m)

    def ell(s, c, r, k=0.02, rot=0.0, yaw=0.0, op='add'):
        """ellipsoid, rot = pitch in the zy plane (radians, + lifts the front)"""
        c = np.array(c, np.float32); m = max(r)
        cr, sr = math.cos(rot), math.sin(rot); cy, sy = math.cos(yaw), math.sin(yaw)
        def f(X, Y, Z):
            x, y, z = X-c[0], Y-c[1], Z-c[2]
            x, z = cy*x-sy*z, sy*x+cy*z
            z, y = cr*z+sr*y, -sr*z+cr*y
            q = np.sqrt((x/r[0])**2+(y/r[1])**2+(z/r[2])**2)
            q2 = np.sqrt((x/r[0]**2)**2+(y/r[1]**2)**2+(z/r[2]**2)**2)+1e-6
            return q*(q-1)/q2
        s.add(f, c-m, c+m, k, op)

    def loft(s, org, dirz, L0, L1, st, k=0.03, op='add', trim=None, **o):
        f, lo, hi = s.loft_f(org, dirz, L0, L1, st, **o)
        s.add(f if trim is None else lambda X, Y, Z: trim(f(X, Y, Z), X, Y, Z), lo, hi, k, op)

    @staticmethod
    def loft_f(org, dirz, L0, L1, st, pu=2.0, pd=2.2, cap=0.05, wide=0.0):
        """swept superellipse. org (z,y), dirz unit (z,y); st: list of (u, up, down, halfwidth)"""
        st = np.array(st, float); u0 = st[:, 0]
        n = np.array([-dirz[1], dirz[0]])
        cs = [np.array(org)+np.array(dirz)*u+n*v for u in (L0, L1) for v in (st[:, 1].max(), -st[:, 2].max())]
        cs = np.array(cs); w = st[:, 3].max()
        lo = (-0.02, cs[:, 1].min(), cs[:, 0].min()); hi = (w, cs[:, 1].max(), cs[:, 0].max())
        def f(X, Y, Z):
            z, y = Z-org[0], Y-org[1]
            u = z*dirz[0]+y*dirz[1]; v = z*n[0]+y*n[1]
            up = pchip(u0, st[:, 1], u); dn = pchip(u0, st[:, 2], u); hw = pchip(u0, st[:, 3], u)
            c = (up-dn)*0.5 + wide*(up+dn)          # height of the widest point
            hh = np.where(v > c, up-c, c+dn); p = np.where(v > c, pu, pd)
            q = ((np.abs(X)/hw)**p+(np.abs(v-c)/hh)**p)**(1/p)
            d = (q-1)*np.minimum(hw, hh)*0.92
            e = np.maximum(L0-u, u-L1)                # rounded end caps
            return np.where(e > -cap, np.sqrt(np.maximum(d+cap, 0)**2+np.maximum(e+cap, 0)**2)-cap
                            + np.minimum(np.maximum(d+cap, e+cap), 0), d)
        return f, lo, hi

def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def smax(a, b, k): t = np.clip(0.5-0.5*(b-a)/k, 0, 1); return b+(a-b)*t+k*t*(1-t)
def smin(a, b, k): return -smax(-a, -b, k)
def face(Y, Z):                              # (y, z) -> head-local (u, v), and the same point in the closed jaw's frame
    z, y = Z-P[0], Y-P[1]; u, v = z*hd[0]+y*hd[1], z*hu[0]+y*hu[1]
    return u, v, *unJ(u, v)
def mouth(X, Y, Z):
    """inside of the mouth: below the palate, above the floor of the jaw, between the cheeks (negative inside)"""
    u, v, cu, cv = face(Y, Z); x = np.abs(X); rho = np.hypot(u-JH[0], v-JH[1])
    up = np.where(cv > v, 0, 1)
    wide = pchip([.10, .17, .25, .33, .38, .43, .47], [.022, .026, .0300, .0320, .0375, .0400, .0375], rho+JH[0])
    arch = .020-.010*(x/.036)**2-.006*ss(.42, .47, u)                    # vault of the palate
    roof = v-(lipline(u)+arch)
    floor = (lipline(cu)-.021+.010*(x/.030)**2+.008*ss(.42, .46, cu))-cv
    front = np.where(v > lipline(u), np.hypot(np.maximum(u-.440, 0), x*.92)-.0415, np.where(cv < lipline(cu), np.hypot(np.maximum(cu-.436, 0), x*.98)-.0375, -1))
    d = smax(smax(roof, floor, .008), x-wide, .010)
    return smax(smax(d, .105-rho, .02), front, .006)
def cheekfront(Y, Z):
    """distance ahead of the corner of the mouth; 0 = the rounded edge where the lips meet"""
    u, v, cu, cv = face(Y, Z); rho = np.hypot(u-JH[0], v-JH[1]); a = np.arctan2(v-JH[1], u-JH[0]); b = np.arctan2(cv-JH[1], cu-JH[0])
    l = np.arctan2(lipline(rho+JH[0])-JH[1], rho); t = np.clip((l-a)/CLOSE, 0, 1); del b
    return rho-(CORNER-.024*(4*t*(1-t))**.6)

TEAR = ((.163, .0165), (.203, -.0035))        # the tear pit, (u, v) of its two ends
# where the sculpt is sampled finely: head, forearm to hoof, gaskin to hoof (left side only)
FINE_BOXES = [((0, 1.08, .98), (.15, 1.73, 1.58)), ((.04, -.01, .36), (.21, .80, .64)), ((.05, -.01, -.72), (.22, .78, -.28))]
NOSTRIL = [(H3(.0410, .4990, .014), H3(.0230, .420, .012), .0116, .0090),        # a wide round opening in front ...
           (H3(.0445, .4890, .022), H3(.0495, .4700, .0335), .0090, .0058),       # ... that curls up and back
           (H3(.0495, .4700, .0335), H3(.0475, .4520, .0350), .0050, .0026)]      # into a slit under a soft wing

def claw(x, z0, z1, sg, w, spread):
    """one toe of the hoof. x: middle, z0 heel, z1 tip on the ground, sg: outer side, w: half width on the ground.
    Returns the distance function and the height of the coronet above any point"""
    c, sn = math.cos(spread*sg), math.sin(spread*sg); zm = (z0+z1)/2
    def rim(X, Z): return .0400+.0220*np.clip((sn*(X-x)+c*(Z-zm)+zm-z0)/(z1-z0)*1.55, 0, 1)
    def f(X, Y, Z):
        dx, dz = X-x, Z-zm; a = c*dx-sn*dz; b = sn*dx+c*dz+zm; y = np.maximum(Y, 0)
        front = z1-.80*y-2.2*y*y; back = z0+.10*y-6.*np.maximum(.030-y, 0)**2+.003; mz, hz = (front+back)/2, np.maximum((front-back)/2, .012)
        t = (b-mz)/hz; wide = np.maximum(w*(1-.10*np.clip(-t, 0, 1))-.16*y, .006); out = a*sg; mx = -.05*y; ww = np.where(out > mx, wide, w*.94-.02*y)
        q = (np.abs(t)**2.5+(np.abs(out-mx)/ww)**2.3)**(1/2.3); g = (q-1)*np.minimum(ww, hz)
        return smax(smax(g, Y-rim(X, Z), .004), -(Y-.0004), .0030)
    return f, rim
FEET = [(.1155, .496, 1.0), (.1255, -.572, .90)]         # x, z of the fetlock, size
CLAWS = [claw(x+q*.0242*g, z+.104-.1160*g, z+.104, q, .0218*g, .055) for x, z, g in FEET for q in (-1, 1)]
DEW = [((x+q*.0160*g, .1230, z-.0275*g), (x+q*.0205*g, .0965, z-.0385*g), .0140*g, .0095*g) for x, z, g in FEET for q in (-1, 1)]

# the lower line of the trunk (z, height). On bare ground, a leg straight under it, a bull's belly behind the elbow is at 47 % of the
# height of its withers (Muybridge plate 692; 48 % in the footage): level with the elbow, so that the whole forearm shows. From the brisket,
# its lowest point, the line climbs to the flank, in side views of rutting bulls by 10 to 15 cm.
TRUNK = ([-.70, -.63, -.555, -.455, -.35, -.22, -.08, .10, .25, .38, .50, .61, .72, .84],
         [1.06, .964, .920, .900, .884, .840, .788, .751, .728, .710, .700, .716, .795, .93])

# ------------------------------------------------------------------ sculpt
def sculpt(h=0.004, log=print, bull=False, **box):
    """bull: with the forms of a rutting bull's trunk; deer and bison are made from the plain one"""
    F = Field(h, **box)
    # --- trunk
    # top line traced from side-on footage (withers 1.50 m); the lower line is TRUNK
    zs, bt = TRUNK
    tp = [1.185, 1.250, 1.300, 1.350, 1.374, 1.376, 1.382, 1.396, 1.420, 1.464, 1.492, 1.476, 1.415, 1.28]
    wd = [.040, .100, .150, .188, .212, .240, .264, .276, .262, .236, .206, .182, .150, .098]
    st = [(z, t-1.1, 1.1-b, w) for z, t, b, w in zip(zs, tp, bt, wd)]
    F.loft((0, 1.1), (1, 0), -.715, .86, st, k=.03, pu=1.80, pd=2.15, cap=.05, wide=-0.055)
    # hip points, sacrum, loin hollow, ribs
    F.ell((.128, 1.268, -.300), (.055, .040, .085), k=.09)
    F.cone((0, 1.335, -.36), (0, 1.245, -.62), .045, .05, k=.05)
    F.cone((.030, 1.330, -.40), (.045, 1.372, .30), .030, .040, k=.07)               # long back muscle
    F.cone((.080, 1.300, -.34), (.100, 1.318, .34), .044, .040, k=.08)               # loin: broad and flat beside the spine
    F.ell((.316, 1.15, -.185), (.052, .110, .085), k=.10, op='sub')                  # flank hollow
    F.ell((.337, 1.02, .30), (.050, .20, .050), k=.10, op='sub')                     # behind the shoulder
    for i in range(0 if bull else 6):                                                   # a hint of ribs
        z = .19-.068*i; F.cone((.315, 1.20, z), (.318, .92, z-.055), .034, .036, k=.045, op='sub')
    # --- hindquarter
    F.cone((.112, 1.125, -.435), (.166, .80, -.300), .180, .122, k=.06, sx=.68)        # vastus / gluteal
    F.cone((.082, 1.13, -.590), (.135, .80, -.490), .096, .076, k=.05, sx=.85)       # hamstrings
    F.cone((.120, .95, -.560), (.140, .68, -.535), .078, .040, k=.05, sx=.72)        # ... run far down behind the gaskin
    F.cone((.288, 1.06, -.505), (.256, .80, -.440), .032, .030, k=.10, op='sub')    # shallow groove between them
    F.ell((.158, .785, -.262), (.052, .070, .052), k=.06)                            # stifle, kneecap in front
    if bull:      # fold of skin from the flank to the knee cap: the belly line runs into the thigh in one bow, without a corner
        F.cone((.146, .950, -.085), (.154, .868, -.185), .034, .050, k=.110, sx=.72); F.cone((.154, .868, -.185), (.160, .772, -.268), .050, .058, k=.095, sx=.74)
    else: F.cone((.150, .872, -.075), (.158, .792, -.240), .046, .046, k=.075, sx=.72)
    F.ell((.166, .765, -.222), (.026, .034, .020), k=.035)
    # gaskin: shin bone, extensor belly in front and outside, calf muscle behind
    F.cone((.165, .745, -.300), (.133, .515, -.562), .080 if bull else .072, .0345, k=.045, sx=.80)
    F.cone((.186, .735, -.278), (.143, .565, -.507), .054, .0205, k=.030, sx=.72)
    F.cone((.160, .760, -.440), (.139, .625, -.553), .086 if bull else .078, .0270, k=.040, sx=.72)
    F.cone((.139, .650, -.548), (.1335, .532, -.6385), .0195, .0130, k=.018, sx=.82)  # Achilles tendon
    F.cone((.1410, .655, -.530), (.1335, .500, -.600), .036, .030, k=.018, sx=.40)     # skin and fascia stretched between the tendon and the shin
    for x_ in (.183, .085): F.ell((x_, .583, -.574), (.027, .064, .0240), k=.032, rot=-.75, op='sub')   # hollow between tendon and shin
    # hock: block of small bones, knobs of the shin on both sides, the heel bone standing up behind
    F.post([(.545, .1325, -.5600, .0290, .0330), (.505, .1320, -.5780, .0345, .0370), (.470, .1318, -.5840, .0320, .0375), (.435, .1310, -.5835, .0275, .0325), (.400, .1300, -.5815, .0242, .0285), (.360, .1292, -.5795, .0224, .0248),
            (.310, .1282, -.5770, .0213, .0224), (.250, .1272, -.5745, .0209, .0212), (.185, .1262, -.5715, .0222, .0209), (.140, .1255, -.5690, .0268, .0215)], k=.014, p=[(.45, 2.6), (.36, 2.35), (.14, 2.4)])
    F.ell((.1605, .507, -.571), (.0115, .0200, .0160), k=.012); F.ell((.1040, .503, -.566), (.0120, .0210, .0170), k=.012)
    F.cone((.1330, .458, -.614), (.1335, .5300, -.6395), .0185, .0150, k=.012, sx=.82)
    F.cone((.1335, .5250, -.6400), (.1335, .5340, -.6370), .0150, .0145, k=.004, sx=.92)
    # behind the cannon bone the two flexor tendons, with skin stretched between them and the bone
    F.post([(.500, .1325, -.6050, .0170, .0220), (.420, .1305, -.6050, .0165, .0200), (.330, .1288, -.5990, .0158, .0180), (.230, .1271, -.5935, .0158, .0170), (.150, .1257, -.5880, .0180, .0160)], k=.009, p=2.6)
    F.post([(.490, .1322, -.6275, .0148, .0142), (.420, .1308, -.6235, .0136, .0132), (.330, .1288, -.6165, .0129, .0120), (.230, .1270, -.6098, .0131, .0118), (.165, .1258, -.6035, .0168, .0128), (.120, .1256, -.5950, .0195, .0130)], k=.009, p=2.2)
    # --- forequarter
    F.cone((.108, 1.365, .470), (.158, 1.02, .640), .092, .108, k=.05, sx=.64)       # scapula
    F.cone((.120, 1.33, .490), (.186, 1.06, .615), .020, .022, k=.06)              # spine of the scapula
    F.ell((.158, .985, .650), (.062, .080, .078), k=.05)                             # point of shoulder
    F.cone((.150, 1.10, .455), (.152, .835, .462), .128, .084, k=.045, sx=.66)       # triceps
    # forearm: bone, extensor bellies in front and outside, flexors behind; all of them end in tendons above the knee
    F.cone((.150, .830, .480), (.126, .480, .508), .070, .0365, k=.04, sx=.80)
    F.cone((.163, .815, .518), (.138, .580, .530), .048, .0200, k=.028, sx=.80)
    F.cone((.183, .790, .470), (.149, .575, .497), .034, .0150, k=.024, sx=.72)
    F.cone((.150, .830, .420), (.131, .530, .462), .058, .0285, k=.030, sx=.70)
    F.cone((.131, .580, .467), (.1275, .455, .4680), .0190, .0120, k=.016)
    F.ell((.150, .825, .408), (.024, .042, .026), k=.030)                            # point of the elbow
    # knee: flat in front, square, with the accessory bone sticking out behind
    F.post([(.520, .1270, .5080, .0300, .0290), (.478, .1250, .5105, .0350, .0322), (.450, .1240, .5115, .0368, .0336), (.420, .1235, .5112, .0350, .0322), (.390, .1229, .5098, .0314, .0286), (.355, .1220, .5085, .0272, .0242),
            (.315, .1209, .5073, .0238, .0206), (.270, .1198, .5060, .0220, .0188), (.220, .1185, .5048, .0215, .0181), (.180, .1173, .5030, .0228, .0183), (.140, .1160, .5010, .0275, .0200)], k=.012, p=[(.44, 3.0), (.35, 2.4), (.14, 2.4)])
    F.ell((.1270, .4480, .4665), (.0120, .0235, .0165), k=.012)
    F.ell((.1540, .4630, .5060), (.0100, .0180, .0170), k=.012); F.ell((.0935, .4600, .5080), (.0100, .0180, .0170), k=.012)
    # flexor tendons behind the cannon bone, with skin stretched across the gap
    F.post([(.440, .1258, .4870, .0185, .0190), (.360, .1225, .4890, .0172, .0170), (.270, .1200, .4885, .0163, .0160), (.200, .1180, .4870, .0163, .0150), (.150, .1165, .4850, .0185, .0150)], k=.009, p=2.6)
    F.post([(.455, .1265, .4715, .0160, .0142), (.390, .1238, .4745, .0152, .0128), (.300, .1207, .4772, .0140, .0116), (.215, .1183, .4760, .0141, .0114), (.165, .1166, .4730, .0176, .0124), (.120, .1158, .4735, .0200, .0130)], k=.009, p=2.2)
    # --- fetlock, pastern, two toes, dewclaws
    for n_, (x, z, g) in enumerate(FEET):
        for q in (-1, 1):
            F.ell((x+q*.0142*g, .1310, z+.0035), (.0195*g, .0245, .0235*g), k=.010)      # two rollers of the cannon bone
            F.ell((x+q*.0125*g, .1225, z-.0235*g), (.0125*g, .0185, .0135*g), k=.010)     # sesamoid bones behind
            F.cone((x+q*.0140*g, .1180, z+.006), (x+q*.0205*g, .0640, z+.0400), .0195*g, .0218*g, k=.007)
            F.cone((x+q*.0125*g, .1050, z-.012), (x+q*.0195*g, .0520, z+.0130), .0130*g, .0165*g, k=.010)   # tendon and heel behind the pastern
            # coronet: a soft rim all around, just above the horn
            F.ell((x+q*.0218*g, .0555, z+.0350), (.0212*g, .0105, .0325*g), k=.013, rot=.32)
            F.ell((x+q*.0208*g, .0290, z+.0035+.006*(1-g)), (.0180*g, .0205, .0180*g), k=.014)               # soft bulb of the heel
            c_ = x+q*.0242*g; F.add(CLAWS[n_*2+(q > 0)][0], (c_-.034, 0, z-.024), (c_+.034, .068, z+.110), k=.004)
            a_, b_, r0, r1 = DEW[n_*2+(q > 0)]; F.cone(a_, b_, r0, r1, k=.0070, sx=.84)          # dewclaw, high at the back
        F.cone((x, .150, z+.024*g), (x, .085, z+.055*g), .0035, .0050, k=.009, op='sub')                  # shallow furrow down the front between the toes
        F.ell((x, .018, z+.070), (.0030, .060, .075), k=.004, op='sub')                                   # cleft
    # sole
    F.add(lambda X, Y, Z: -(Y-0.0005), (0, -.01, -.80), (.36, .02, 1.6), k=.003, op='and')
    # cords and hollows under the short hair of the legs (side = how strictly the line keeps to its own face of the limb)
    V = F.vein; t = .35
    for q, up in ((1, 1), (-1, 1)):                                                                     # groove between bone and tendons, both sides
        V([(.1225+q*.018, .385, .4915), (.1205+q*.016, .300, .4910), (.1185+q*.016, .200, .4885), (.1165+q*.020, .160, .4850)], .0042, -.0022, side=t)
        V([(.1300+q*.018, .430, -.6060), (.1285+q*.016, .330, -.5985), (.1268+q*.016, .220, -.5925), (.1258+q*.020, .165, -.5880)], .0046, -.0026, side=t)
        V([(.1165+q*.020, .190, .4860), (.1160+q*.029, .140, .5000), (.1160+q*.027, .110, .5170)], .0040, .0016, side=t)      # suspensory ligament crossing the fetlock
        V([(.1258+q*.020, .195, -.5890), (.1255+q*.027, .140, -.5720), (.1255+q*.025, .110, -.5560)], .0040, .0016, side=t)
    V([(.160, .700, .548), (.140, .580, .546), (.1300, .500, .5420), (.1245, .440, .5455), (.1215, .380, .5300), (.1195, .280, .5240), (.1170, .160, .5210)], .0052, .0021, side=1)     # extensor tendon down the front
    V([(.183, .700, .500), (.160, .580, .512), (.1590, .480, .5150), (.1480, .400, .5130)], .0046, .0017, side=.6)
    V([(.196, .760, .492), (.172, .660, .507), (.156, .560, .513)], .0062, -.0034, side=.5)                # furrows between the bellies of the forearm
    V([(.196, .770, .448), (.170, .660, .475), (.153, .560, .487)], .0062, -.0034, side=.5)
    V([(.118, .760, .480), (.106, .660, .505), (.100, .540, .520), (.093, .470, .528)], .0036, .0020, side=.5)          # vein on the inside of the forearm
    V([(.124, .478, .545), (.1235, .400, .544)], .0200, -.0008, side=.8); V([(.092, .4335, .540), (.156, .4335, .540)], .0040, -.0012, side=1)     # flat front of the knee, seam between its two rows of bones
    V([(.200, .690, -.330), (.176, .610, -.445), (.152, .530, -.520), (.1330, .460, -.5480), (.1300, .380, -.5560), (.1272, .250, -.5545), (.1258, .150, -.5470)], .0056, .0021, side=.8)
    V([(.205, .720, -.350), (.180, .640, -.455), (.162, .570, -.530)], .0075, -.0040, side=.5)              # furrow outside the gaskin
    V([(.186, .690, -.500), (.170, .610, -.545), (.164, .545, -.572), (.160, .490, -.560), (.150, .430, -.556)], .0036, .0019, side=.4)        # vein across the outside of the hock
    V([(.100, .700, -.420), (.096, .600, -.500), (.098, .520, -.535), (.105, .440, -.560)], .0040, .0021, side=.4)
    for q in range(4): V([(.105, .512-.017*q, -.522-.007*q), (.133, .508-.017*q, -.514-.008*q), (.162, .512-.017*q, -.524-.007*q)], .0032, -.0011, side=.8)     # skin wrinkles in the bend of the hock
    # --- neck
    A = np.array([.50, 1.13]); d = P-A; L = float(np.hypot(*d)); d = d/L
    F.loft(tuple(A), tuple(d), -.04, L+.03, [(0, .245, .40, .208), (.2*L, .212, .362, .192), (.4*L, .186, .318, .172),
        (.6*L, .164, .270, .152), (.8*L, .142, .220, .130), (L+.02, .112, .165, .106)], k=.09, pu=1.9, pd=2.0, cap=.03, wide=-.03)
    F.cone((.088, 1.398, .54), (.080, 1.402, .80), .070, .064, k=.075)               # trapezius: the neck runs into the shoulders without a step
    F.cone((.055, 1.05, .74), (.040, 1.34, 1.04), .055, .035, k=.06)                 # sternomastoid
    # --- skull and upper lip: a full muzzle, trimmed along the line of the lips
    def lips_up(d, X, Y, Z):
        u, v, cu, cv = face(Y, Z); d = smax(d, (u-.5180)+.34*np.maximum(.008-v, 0)+5.*np.maximum(-.030-v, 0)**1.5, .018)       # nose leads, lip recedes
        return smax(d, lipline(u)-v-.0030+.0035*np.exp(-(X/.007)**2)*ss(.46, .50, u)-.09*ss(.012, -.010, cheekfront(Y, Z)), .009)
    F.loft(tuple(P), tuple(hd), -.055, .520, [(-.06, .060, .07, .062), (0, .084, .10, .082), (.06, .100, .108, .093),
        (.125, .100, .110, .096), (.19, .091, .112, .082), (.255, .081, .108, .067), (.315, .074, .098, .0590), (.37, .069, .092, .0535), (.41, .066, .090, .0530),
        (.455, .064, .088, .0555), (.485, .058, .082, .0530), (.505, .047, .070, .0455), (.520, .034, .056, .034)], k=.045, pu=2.15, pd=2.5, cap=.012, wide=.08, trim=lips_up)
    # --- lower jaw in the closed frame, trimmed along the same line
    def lips_down(d, X, Y, Z):
        u, v, cu, cv = face(Y, Z)
        return smax(d, cv-lipline(cu)-.0015-.09*ss(.012, -.010, cheekfront(Y, Z)), .007)
    ju = [(.05, -.040, .131, .074), (.10, -.030, .186, .080), (.16, -.022, .179, .074), (.23, -.018, .157, .062), (.30, -.012, .1335, .0525),
          (.355, -.008, .1165, .0465), (.40, -.006, .1115, .0450), (.44, -.004, .1125, .0440), (.468, -.004, .1035, .0390), (.488, -.008, .088, .0290)]
    jd = np.array([math.cos(HEAD_PITCH-CLOSE), math.sin(HEAD_PITCH-CLOSE)])
    hinge = H(*JH); jn = np.array([-jd[1], jd[0]])
    jorg = hinge - jd*JH[0] - jn*JH[1]
    F.loft(tuple(jorg), tuple(jd), .05, .492, ju, k=.012, pu=2.6, pd=2.0, cap=.016, trim=lips_down)
    # cheek between the jaws, up to the corner of the mouth
    def cheek(X, Y, Z):
        u, v, cu, cv = face(Y, Z); rho = np.hypot(u-JH[0], v-JH[1]); w = pchip([.06, .15, .22, .27, .32], [.074, .068, .0580, .0515, .0475], rho)
        return smax(smax(np.abs(X)-w, smax(v+.030, -.085-cv, .01), .012), smax(cheekfront(Y, Z), .05-rho, .01), .010)
    F.add(cheek, (0, 1.13, 1.10), (.08, 1.60, 1.48), k=.016)
    F.ell(H3(.054, .105, -.086), (.034, .080, .082), k=.035, rot=HEAD_PITCH)          # masseter
    F.cone(H3(.078, .055, -.018), H3(.062, .235, -.022), .024, .014, k=.03)           # zygomatic
    F.cone(H3(.060, .065, .076), H3(.062, .140, .060), .024, .018, k=.045); F.cone(H3(.060, .140, .052), H3(.036, .250, .034), .020, .014, k=.030)     # brow, which runs out evenly towards the muzzle
    F.cone(H3(.022, .17, .070), H3(.016, .42, .046), .024, .020, k=.045)               # nasal bone
    F.cone(H3(.084, .225, .036), H3(.066, .37, .018), .020, .015, k=.06, op='sub')   # hollow of the cheek
    F.cone(H3(.0605, .180, -.010), H3(.0475, .335, -.020), .0125, .0080, k=.032)       # edge of the cheekbone, from under the eye towards the corner of the mouth
    # facial vein and its branches, pressed out under thin skin (measured across the side of the face, whatever its depth)
    F.vein([H3(.06, .150, -.012), H3(.06, .195, .006), H3(.06, .235, .016), H3(.055, .30, .016), H3(.052, .36, .004), H3(.050, .405, -.010)], .0044, .0034, depth=.04)
    F.vein([H3(.055, .285, .017), H3(.053, .33, .029), H3(.050, .385, .031)], .0036, .0025, depth=.04)
    F.vein([H3(.055, .315, .013), H3(.053, .345, -.008), H3(.052, .380, -.022)], .0034, .0022, depth=.04)
    # inside of the mouth
    F.add(mouth, (0, 1.10, 1.16), (.060, 1.52, 1.54), k=.006, op='sub')
    # soft folds behind the corner of the mouth
    for q in (0, 1, 2): F.vein([H3(.05, .404-.013*q, -.030-.004*q), H3(.05, .390-.013*q, -.056-.004*q), H3(.05, .380-.013*q, -.084)], .0030, -.0012, depth=.04)
    # eye: lid mound, almond opening
    e = H3(.078, .140, .027)
    F.ell(e, (.0268, .0262, .0310), k=.014, rot=HEAD_PITCH)
    F.cone(H3(.0975, .125, .0258), H3(.0975, .157, .0238), .0120, .0104, k=.003, op='sub')
    F.cone(H3(.090, *TEAR[0]), H3(.072, *TEAR[1]), .0042, .0030, k=.005, op='sub')  # tear pit: a slit that starts in the corner of the eye
    # nostril: a wide round opening in front that curls up and back into a slit, under a soft wing
    F.ell(H3(.036, .470, .026), (.0175, .0165, .0250), k=.014, rot=HEAD_PITCH-.3)        # wing
    for a_, b_, r0, r1 in NOSTRIL: F.cone(a_, b_, r0, r1, k=.005, op='sub')
    F.cone(H3(0, .520, .012), H3(0, .512, -.044), .0030, .0034, k=.007, op='sub')       # philtrum
    F.vein([H3(.020, .515, -.030), H3(.026, .510, -.014), H3(.037, .500, .000)], .0040, -.0016, side=1)   # edge between pad and haired lip
    F.cone((0, 1.500, .86), H3(0, .010, .046), .075, .046, k=.07)                      # nape
    F.cone(H3(.050, .060, -.110), (.075, 1.22, .86), .060, .100, k=.08)               # throat latch
    # antler pedicle
    F.cone(H3(.044, .045, .070), H3(.060, .022, .112), .034, .031, k=.026)
    # tail
    F.cone((0, 1.235, -.665), (0, 1.115, -.745), .036, .018, k=.03, sx=.8)
    if bull: forms(F)
    # skin and short hair over the bones: from above the knee and hock down to the fetlock everything is a little stouter
    ay = F.ax[1]; F.d -= (.0027*ss(.125, .19, ay)*ss(.74, .60, ay)).astype(np.float32)[None, :, None]
    log('grid', F.n, 'inside', int((F.d < 0).sum()))
    return F

def bull(h=0.004, log=print, **box): return sculpt(h, log, bull=True, **box)
# What shows through the coat of a bull in the rut: bones and muscles of the trunk. Each is a soft swelling or hollow along a line:
# (y, z, how wide, how high), coming up from nothing and running out into nothing.
FORMS = [
    # shoulder: the blade with its spine, the hollow behind it, the triceps, the point of the shoulder, and the furrow where the neck begins
    [(1.37, .440, .06, 0), (1.26, .495, .075, .016), (1.12, .565, .075, .014), (1.02, .615, .06, 0)],
    [(1.36, .480, .03, 0), (1.26, .528, .030, .0065), (1.16, .575, .032, .0065), (1.05, .625, .03, 0)],
    [(1.39, .315, .06, 0), (1.24, .282, .066, -.018), (1.08, .276, .062, -.023), (.95, .312, .052, -.019), (.84, .370, .04, 0)],
    [(1.17, .455, .06, 0), (1.04, .435, .070, .019), (.93, .428, .055, .015), (.85, .430, .04, 0)],
    [(1.09, .630, .05, 0), (1.01, .655, .060, .022), (.95, .662, .05, .013), (.90, .660, .04, 0)],
    [(1.40, .590, .06, 0), (1.26, .665, .060, -.010), (1.10, .740, .058, -.013), (.98, .765, .045, -.006), (.91, .765, .04, 0)],
    # the last ribs, which slant back on their way down
    *[[(1.30-.012*i, .156-.074*i, .022, 0), (1.20-.008*i, .136-.074*i, .023, up), (1.06, .104-.074*i, .024, up), (.95+.014*i, .102-.074*i, .023, up*.7), (.86+.022*i, .130-.074*i, .022, 0)]
      for i, up in enumerate((.0012, .0024, .0030, .0038, .0031))],
    # flank: the hollow in front of the hip, which runs out downwards; the hip bone
    [(1.31, -.170, .07, 0), (1.18, -.208, .082, -.020), (1.06, -.205, .078, -.017), (.94, -.170, .07, 0)],
    [(1.330, -.270, .055, 0), (1.275, -.322, .056, .016), (1.215, -.338, .056, .012), (1.10, -.322, .05, 0)],
    # thigh: its front edge from hip to knee cap, the big muscle, the line in front of the hamstrings and these themselves, the pin bone
    [(1.18, -.315, .04, 0), (1.06, -.290, .045, .011), (.94, -.268, .042, .009), (.84, -.262, .04, 0)],
    [(1.20, -.455, .08, 0), (1.07, -.420, .095, .015), (.93, -.375, .085, .015), (.82, -.330, .06, 0)],
    [(1.27, -.470, .055, 0), (1.12, -.508, .056, -.005), (.98, -.502, .052, -.007), (.86, -.470, .042, -.005), (.75, -.430, .032, 0)],
    [(1.19, -.600, .05, 0), (1.06, -.598, .055, .008), (.93, -.568, .050, .008), (.81, -.535, .04, 0)],
    [(1.215, -.655, .03, 0), (1.190, -.680, .032, .008), (1.150, -.690, .03, 0)]]
def form(pts, X, Y, Z):
    """height and steepness (height over width) of one of them at a point; nothing on the midline"""
    d = np.full(np.broadcast_shapes(np.shape(Y), np.shape(Z)), 1e9, np.float32); w = np.ones_like(d); up = np.zeros_like(d); P_ = np.array(pts, np.float32)
    for a, b in zip(P_[:-1], P_[1:]):
        ba = b[:2]-a[:2]; t = np.clip(((Y-a[0])*ba[0]+(Z-a[1])*ba[1])/float(ba@ba), 0, 1); q = (Y-a[0]-ba[0]*t)**2+(Z-a[1]-ba[1]*t)**2; k = q < d
        d = np.where(k, q, d); w = np.where(k, a[2]+(b[2]-a[2])*t, w); u = t*t*(3-2*t); up = np.where(k, a[3]+(b[3]-a[3])*u, up)
    r = up*np.exp(-d/(w*w))*ss(.02, .09, X); return r, r/w
def forms(F):
    for pts in FORMS:
        P_ = np.array(pts); m = 2.6*P_[:, 2].max(); F.raise_(lambda X, Y, Z: form(pts, X, Y, Z)[0], (0, P_[:, 0].min()-m, P_[:, 1].min()-m), (.40, P_[:, 0].max()+m, P_[:, 1].max()+m))
def relief(p):
    """for the coat: over 0 on a swelling, below 0 in a hollow"""
    return sum(form(f, np.abs(p[:, 0]), p[:, 1], p[:, 2])[1] for f in FORMS)

# ------------------------------------------------------------------ antlers
# traced from the footage: (u along the face, v out of the forehead, x sideways, radius)
BEAM = [(.024, .096, .056, .036), (-.004, .122, .070, .040), (-.057, .141, .108, .0385), (-.144, .160, .182, .0370), (-.260, .222, .290, .0370), (-.348, .305, .370, .0385), (-.435, .386, .425, .0385),
        (-.522, .468, .458, .0360), (-.588, .524, .474, .0365), (-.668, .545, .482, .0350), (-.755, .528, .482, .0325), (-.843, .478, .474, .0265), (-.944, .428, .455, .0220), (-1.05, .338, .420, .0165), (-1.155, .258, .376, .0060)]
TINES = [[(.026, .118, .072, .025), (.105, .150, .100, .0235), (.200, .222, .136, .0205), (.278, .318, .158, .0155), (.300, .420, .152, .0048)],
         [(-.040, .138, .095, .027), (.040, .196, .150, .0240), (.106, .292, .206, .0200), (.136, .402, .236, .0145), (.112, .512, .232, .0044)],
         [(-.352, .320, .374, .027), (-.330, .372, .432, .0200), (-.336, .462, .470, .0150), (-.372, .574, .474, .0042)],
         [(-.580, .505, .470, .034), (-.576, .610, .478, .0275), (-.588, .724, .474, .0205), (-.628, .866, .444, .0046)],
         [(-.735, .520, .480, .029), (-.772, .612, .474, .0225), (-.822, .716, .450, .0170), (-.890, .838, .404, .0042)],
         [(-.905, .440, .464, .020), (-.948, .518, .458, .0155), (-1.010, .606, .428, .0038)],
         [(-.770, .545, .480, .014), (-.812, .578, .486, .0040)]]
def crom(pts, m):
    pts = np.array(pts, float); q = np.vstack([2*pts[0]-pts[1], pts, 2*pts[-1]-pts[-2]]); out = []; n = len(pts)-1
    for t in np.linspace(0, n, m):
        i = min(int(t), n-1); f = t-i; a, b, c, e = q[i:i+4]; out.append(.5*((2*b)+(c-a)*f+(2*a-5*b+4*c-e)*f*f+(3*b-a-3*c+e)*f**3))
    return np.array(out)
def antler_lines(seed=0):
    """polylines in world space with radii; seed adds natural asymmetry between the two sides"""
    R = np.random.RandomState(seed); L = []
    for k, pts in enumerate([BEAM]+TINES):
        a = np.array(pts); n = len(a); j = R.normal(size=(n, 3))*.008*np.linspace(0, 1, n)[:, None]*(seed > 0)
        if k == 0: j *= .7
        a[:, :3] += j; c = crom(a, 34 if k == 0 else 16); L.append(np.array([[*H3(x, u, v), r] for u, v, x, r in c]))
    return L
def antler_field(h, L):
    A_ = np.concatenate(L); m = .055; lo = A_[:, :3].min(0)-m; hi = A_[:, :3].max(0)+m; F = Field(h, lo, hi); F.d[:] = .05
    F.block = _block.__get__(F)
    for k, l in enumerate(L):
        r = l[:, 3].max()+.03; lo_, hi_ = l[:, :3].min(0)-r, l[:, :3].max(0)+r
        def f(X, Y, Z, l=l):                               # one unbroken tapered bone, then webbed into the beam
            d = None
            for a, b in zip(l[:-1], l[1:]):
                ba = b[:3]-a[:3]; t = np.clip(((X-a[0])*ba[0]+(Y-a[1])*ba[1]+(Z-a[2])*ba[2])/float(ba@ba), 0, 1)
                q = np.sqrt((X-a[0]-ba[0]*t)**2+(Y-a[1]-ba[1]*t)**2+(Z-a[2]-ba[2]*t)**2)-(a[3]+(b[3]-a[3])*t); d = q if d is None else np.minimum(d, q)
            return d
        F.add(f, lo_, hi_, k=.001 if k == 0 else .022)
    b = np.array(H3(.0585, .014, .108)); t = np.array(H3(.074, -.006, .126))-b; t /= np.linalg.norm(t)
    def burr(X, Y, Z):                                   # pearled coronet
        x, y, z = X-b[0], Y-b[1], Z-b[2]; s_ = x*t[0]+y*t[1]+z*t[2]; r = np.sqrt(np.maximum(x*x+y*y+z*z-s_*s_, 0)); an = np.arctan2(y, z)
        return np.sqrt((r-.043-.0035*np.sin(an*11+x*90)-.002*np.sin(an*23))**2+(s_*1.15)**2)-.0145
    F.add(burr, b-.07, b+.07, k=.008); return F
def _block(s, lo, hi): return Field.block(s, lo, hi)
