"""American bison (Bison bison): what differs from the elk in shape and coat. Written in the elk's sculpt coordinates, with one exception:
a bison carries its head low, and hump, neck and head only look right when they are sculpted that way. So the elk's sculpt is read with
another place for the poll and another tilt of the face; graze_form.mjs lifts the head to where the rig expects it at rest.
Proportions and colours follow public domain photographs of the US National Park Service and Fish and Wildlife Service."""
import numpy as np, math, os, sys, types
POLL, TILT = (1.075, 1.125), -58                                                 # z, y of the poll and slope of the face in degrees
def _elk():
    f = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'elk_sdf.py'); s = open(f).read()
    for a, b in (('P = np.array([1.10, 1.585])', f'P = np.array({list(POLL)})'), ('HEAD_PITCH = math.radians(-32)', f'HEAD_PITCH = math.radians({TILT})'),
                 ('F.add(cheek, (0, 1.13, 1.10), (.08, 1.60, 1.48)', 'F.add(cheek, (0, .55, .92), (.08, 1.20, 1.40)'), ('F.add(mouth, (0, 1.10, 1.16), (.060, 1.52, 1.54)', 'F.add(mouth, (0, .50, .92), (.060, 1.05, 1.42)')):
        assert s.count(a) == 1, a; s = s.replace(a, b)
    m = types.ModuleType('elk_sdf'); m.__file__ = f; sys.modules['elk_sdf'] = m; exec(compile(s, f, 'exec'), m.__dict__)
    # the painter finds the head by its height above the ground; this one hangs in front of the chest
    f = f.replace('elk_sdf', 'elk_paint'); s = open(f).read()
    for a, b in (("*(y > 1.05)*skull(u, v+n*.05)", "*(z > .90)*skull(u, v+n*.05)"), ("on = m['y'] > 1.0;", "on = m['z'] > .92;")): assert s.count(a) == 1, a; s = s.replace(a, b)
    m = types.ModuleType('elk_paint'); m.__file__ = f; sys.modules['elk_paint'] = m; exec(compile(s, f, 'exec'), m.__dict__)
_elk()
import elk_sdf as E, graze_sdf as G
E.FINE_BOXES = [((0, .52, .93), (.20, 1.30, 1.46)), ((.04, -.01, .36), (.23, .80, .64)), ((.05, -.01, -.72), (.24, .78, -.28))]
E.TRUNK = ([-.70, -.63, -.555, -.455, -.35, -.22, -.08, .10, .25, .38, .50, .61, .72, .84],
           [1.05, .945, .880, .825, .782, .742, .718, .702, .696, .690, .690, .715, .780, .90])
H3, key = E.H3, G.key
TAIL = [(0, 1.262, -.660, .026), (0, 1.185, -.722, .018), (0, 1.06, -.750, .0135), (0, .93, -.756, .013), (0, .84, -.754, .021), (0, .76, -.750, .021), (0, .69, -.746, .007)]
E.JOINTS.update({'neck1': ('chest', (0, 1.200, .600)), 'neck2': ('neck1', (0, 1.165, .760)), 'neck3': ('neck2', (0, 1.135, .915)), 'head': ('neck3', (0, 1.115, 1.060)),
                 'mane': ('neck2', (0, .92, .80)), 'throat': ('neck2', (0, .93, .985)), 'tail1': ('hips', (0, 1.250, -.675)), 'tail2': ('tail1', (0, 1.120, -.742))})

BEARD = [(.790, 1.150, .070), (.700, 1.165, .062), (.610, 1.160, .044), (.545, 1.150, .014)]     # height, z, radius with the mouth closed; the jaw is sculpted open
def chin(y, z, r): q = np.array([z, y])-E.P; return (*E.J3(0, float(q@E.hd), float(q@E.hu)), r)
def trunk(F):
    zs, bt = E.TRUNK
    tp = [1.180, 1.258, 1.312, 1.348, 1.366, 1.374, 1.392, 1.430, 1.474, 1.502, 1.498, 1.452, 1.362, 1.24]
    wd = [.040, .098, .142, .176, .204, .236, .264, .288, .292, .282, .264, .238, .200, .150]
    F.loft((0, 1.1), (1, 0.0), -.715, .86, [(z, t-1.1, 1.1-b, w) for z, t, b, w in zip(zs, tp, bt, wd)], k=.03, pu=1.62, pd=2.1, cap=.05, wide=-.09)
P_, A_ = E.P, np.array([.50, 1.13]); D_ = P_-A_; L_ = float(np.hypot(*D_)); D_ = D_/L_
def neck(F):
    F.loft(tuple(A_), tuple(D_), -.04, L_+.03, [(0, .270, .40, .205), (.2*L_, .262, .400, .222), (.4*L_, .212, .390, .216), (.6*L_, .158, .355, .196), (.8*L_, .124, .300, .168), (L_+.02, .104, .225, .130)], k=.13, pu=1.85, pd=1.9, cap=.03, wide=-.03)
sub = dict(op='sub')
RULES = {
    key('loft', (0, 1.1)): trunk, key('loft', A_): neck,
    key('ell', (.128, 1.268, -.300)): lambda F: F.ell((.120, 1.225, -.300), (.060, .050, .090), k=.12),
    key('cone', (0, 1.335, -.36)): lambda F: F.cone((0, 1.318, -.36), (0, 1.232, -.62), .045, .048, k=.05),
    key('cone', (.030, 1.330, -.40)): lambda F: F.cone((.030, 1.312, -.40), (.040, 1.340, .12), .030, .036, k=.07),
    key('ell', (.316, 1.15, -.185)): lambda F: F.ell((.312, 1.12, -.200), (.050, .115, .090), k=.12, **sub),
    key('ell', (.337, 1.02, .30)): None,
    **{key('cone', (.315, 1.20, .19-.068*i)): None for i in range(6)},
    # shoulder: a slab of muscle under wool, broad and low
    key('cone', (.108, 1.365, .470)): lambda F: F.cone((.120, 1.300, .450), (.185, 1.00, .620), .110, .118, k=.07, sx=.66),
    key('cone', (.120, 1.33, .490)): None,
    key('ell', (.158, .985, .650)): lambda F: F.ell((.170, .975, .650), (.070, .095, .085), k=.07),
    # forelegs in long shaggy hair down past the knee
    key('cone', (.150, 1.10, .455)): lambda F: (F.cone((.165, 1.08, .455), (.160, .800, .462), .140, .118, k=.05, sx=.72), F.cone((.156, .800, .470), (.129, .505, .496), .112, .064, k=.035, sx=.86), F.cone((.129, .520, .485), (.126, .425, .488), .058, .040, k=.02, sx=.9)),
    # neck and head hang from the hump
    key('cone', (.055, 1.05, .74)): lambda F: (F.cone((.075, .90, .72), (.060, .90, .95), .110, .080, k=.08), F.cone((.02, .765, .66), (.015, .760, .985), .110, .092, k=.10, sx=.8)),
    key('cone', (0, 1.500, .86)): lambda F: (F.cone((0, 1.335, .56), (0, 1.215, .85), .125, .092, k=.13), F.cone((0, 1.300, .80), H3(0, .010, .050), .080, .062, k=.09)),
    key('cone', H3(.050, .060, -.110)): lambda F: F.cone(H3(.056, .080, -.120), (.080, .92, .84), .074, .115, k=.09),
    # the woolly cap down between the eyes, thick hair on the cheeks, the beard
    key('cone', H3(.044, .045, .070)): lambda F: (F.ell(H3(0, .035, .080), (.108, .135, .098), k=.06, rot=E.HEAD_PITCH), F.ell(H3(0, .150, .070), (.070, .046, .110), k=.05, rot=E.HEAD_PITCH), F.ell(H3(.050, .072, .090), (.044, .030, .062), k=.05, rot=E.HEAD_PITCH),
                                                  F.ell(H3(.056, .105, -.125), (.048, .130, .092), k=.06, rot=E.HEAD_PITCH-.20), F.ell(H3(.026, .400, -.002), (.032, .038, .066), k=.04, rot=E.HEAD_PITCH), G.tube(F, [chin(*q) for q in BEARD], k=.05, sx=.85)),
    key('cone', (0, 1.235, -.665)): lambda F: G.tube(F, TAIL, k=.012),
}
def eyes(F):
    """wool on brow and cheek has grown over the eye: it parts round the lids, and the opening is cut once more"""
    F.ell(H3(.114, .143, .026), (.034, .036, .026), k=.024, rot=E.HEAD_PITCH, op='sub')
    F.ell(H3(.078, .140, .027), (.0268, .0262, .0310), k=.010, rot=E.HEAD_PITCH)
    F.cone(H3(.0975, .124, .0260), H3(.0975, .158, .0238), .0126, .0110, k=.003, op='sub')
    F.cone(H3(.090, *E.TEAR[0]), H3(.072, *E.TEAR[1]), .0042, .0030, k=.005, op='sub')
sculpt = G.sculptor(RULES, eyes)

# ------------------------------------------------------------------ horns: short and thick, out, up and a little inwards again. Ears lost in the wool
BEAM = [(.040, .050, .078, .037), (.046, .060, .128, .0365), (.032, .076, .176, .034), (-.004, .102, .210, .0295), (-.054, .136, .222, .0225), (-.104, .166, .213, .0140), (-.142, .188, .198, .0045)]
def antler_lines(seed=0):
    R = np.random.RandomState(seed); a = np.array(BEAM); a[:, :3] += R.normal(size=(len(a), 3))*.005*np.linspace(0, 1, len(a))[:, None]
    return [np.array([[*H3(x, u, v), r] for u, v, x, r in E.crom(a, 30)])]
def antler_field(h, L): return G.cords(h, L)
HORN = dict(count=(3, 4), tris=1500, base=np.array(H3(.085, .042, .052)), dark=.10, burr=0, tip=(.0215, .0110), uv=1.1, colours=((124, 114, 100), (88, 80, 72), (78, 66, 56), (120, 104, 84), (38, 33, 31)))
EAR = dict(axis=(.86, .42, -.12), front=(.20, -.90, .20), root=(.086, -.010, -.010), length=.165, width=.044, rows=14, cols=9,
           shape=[(0, .50), (.12, .66), (.32, .95), (.52, 1.0), (.72, .82), (.88, .50), (1, .04)], cup=(1.7, -.8), thick=.008)
def earcolour(t, q, inner):
    C = lambda *c: np.array(c, float); s = E.ss
    return C(62, 45, 35)*(1-.25*s(.4, 1, t)) if not inner else C(74, 58, 48)*(1-.45*s(.75, .1, abs(q)))

# ------------------------------------------------------------------ coat: a cape of wool over hump, neck and forelegs, short hair behind it
import elk_paint as K
ss, C, fbm = K.ss, K.C, K.fbm
BTM = lambda z: np.interp(z, *E.TRUNK)
onhead = lambda p: p[:, 2] > .90
def zones(p):
    m = K.masks(p); x, y, z, n, n2, u, v = (m[k] for k in ('x', 'y', 'z', 'n', 'n2', 'u', 'v')); q = p.copy()
    d, at = G.along(q, TAIL); m['tail'] = ss(.020, .010, d)*(z < -.62)*ss(1.27, 1.24, y); m['tuft'] = m['tail']*ss(.55, .72, at+n2*.05)
    body = 1-m['head']
    # the cape ends in a slanting line behind the shoulder, further back at the top
    line = z-np.interp(y, [.70, .95, 1.20, 1.50], [.16, .10, .00, -.12])+n*.11+n2*.04; m['cape'] = ss(-.05, .13, line)*body
    m['low'] = np.where(z > .22, ss(.62, .40, y+n*.08+n2*.03), ss(.86, .55, y+n*.12+n2*.04))*np.where(z > .22, z < .80, ss(-.04, -.20, z))
    m['chaps'] = ss(.90, .76, y+n*.08+n2*.03)*ss(.42, .52, y+n*.06)*(z > .22)*(z < .78)*ss(.80, .70, z)
    bt = BTM(z); m['under'] = ss(.20, .05, y-bt+n*.09+n2*.04)*ss(-.50, -.36, z)*body
    m['throat'] = ss(.98, .80, y+n*.08)*ss(.60, .74, z)*body
    m['crown'] = m['head']*ss(.235, .150, u+n2*.03+n*.05)*ss(.020, .055, v+n2*.012+.10*np.maximum(u-.12, 0))
    m['beard'] = np.maximum(m['head'], ss(.92, 1.0, z)*ss(.86, .80, y))*ss(-.088, -.130, v+n2*.015+.10*np.maximum(u-.30, 0))
    m['cheek'] = m['head']*ss(-.030, -.075, v+n2*.015)*ss(.275, .20, u+n2*.03)
    return m
def wool(p):
    """height of the matted locks: short waves that run down the coat, broken into tufts. 0..1"""
    q = p*np.array([1, .55, 1]); a = fbm(q*52+3)-.5; b = fbm(q*105+11)-.5; r = 1-np.abs(2.6*(fbm(q*30+7)-.5+.5*a)); return np.clip(.55*r+.9*a+.6*b, -.4, 1.2)
def colour(p, jawside=None):
    m = zones(p); x, y, z, u, v, n, n2 = (m[k] for k in ('x', 'y', 'z', 'u', 'v', 'n', 'n2')); mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]; grain = fbm(p*190+4, 2)-.5
    # behind the cape: dark brown, a shade greyer on the haunch, paler where the hair is worn
    c = np.repeat(C(82, 65, 53)[None], len(p), 0); c = mix(c, C(66, 48, 38), ss(1.10, .86, y+n*.1)*.8); c = mix(c, C(98, 76, 60), ss(1.18, 1.32, y+n*.06)*.55)
    c = mix(c, C(102, 82, 68), ss(.05, .22, fbm(p*5+21)-.5)*ss(.95, 1.10, y)*.55)
    # the cape: bleached golden brown on the hump, darker down the shoulder, nearly black at brisket and throat
    k = np.repeat(C(111, 86, 62)[None], len(p), 0); k = mix(k, C(141, 113, 81), ss(1.24, 1.48, y+n*.12)*.85); k = mix(k, C(80, 60, 45), ss(1.12, .90, y+n*.12)*.85); k = mix(k, C(74, 55, 42), ss(.62, .90, z+n*.12)*.75); k = mix(k, C(40, 29, 24), np.maximum(m['throat'], ss(.90, .76, y+n*.1))*.92)
    c = mix(c, k, m['cape']); c = mix(c, C(44, 32, 26), m['under']*.90)
    c = mix(c, C(56, 41, 33), m['low']*.88); c = mix(c, C(78, 61, 50), m['low']*ss(.34, .12, y+n*.05)*.45); c = mix(c, C(32, 23, 19), m['chaps']*.95)
    c = mix(c, C(62, 45, 35), m['tail']); c = mix(c, C(30, 22, 19), m['tuft'])
    # dust of the last wallow lies in the coat of back, flank and hip
    dust = ss(.02, .26, fbm(p*6.5+31)-.5+.35*(fbm(p*21+2)-.5))*ss(.86, 1.05, y)*(1-m['head'])*(1-.55*m['cape']); c = mix(c, C(146, 126, 103), dust*.42)
    w = wool(p); c = c*(1+(.46*(w-.45))*np.maximum(m['cape'], m['chaps']*.8)+grain*.30)[:, None]
    # head: nearly black, a brown bleached mop on top, bare skin only at nose, lips and round the eye
    cu, cv = E.unJ(u, v); pad, rim, hole, lip, ins = K.faceparts(p, m)
    h = np.repeat(C(44, 32, 26)[None], len(p), 0); h = mix(h, C(64, 46, 35), m['cheek']*.5); h = mix(h, C(70, 53, 41), m['crown']*.80); h = mix(h, C(90, 69, 51), m['crown']*ss(.10, -.04, u+n*.08)*.55)
    h = mix(h, C(58, 46, 39), ss(.26, .34, u+n2*.03)*ss(-.03, .0, v)*.7); h = mix(h, C(30, 22, 19), m['beard']*.9)
    e = np.sqrt(((u-.141)/.040)**2+((v-.025)/.026)**2); lac = np.sqrt(((u-.186)/.024)**2+((v-.007)/.011)**2)
    h = mix(h, C(26, 20, 18), ss(1.05, .72, e)*(x > .05)); h = mix(h, C(28, 21, 19), ss(1.1, .5, lac)*(x > .05)*.7)
    h = h*(1+.42*(w-.45)*np.maximum(m['crown'], m['cheek']*.7)+grain*.34)[:, None]
    h = mix(h, C(40, 35, 35), pad); h = mix(h, C(38, 32, 32), rim*(1-hole)); h = mix(h, C(9, 6, 6), hole); h = mix(h, C(50, 42, 41), lip*.85); c = mix(c, h, m['head'])
    horn, down = K.hornparts(p); m['horn'] = horn; ring = .5+.5*np.sin(down*1250+4*n2+6*fbm(p*26)); g_ = fbm(np.stack([p[:, 0]*420, y*28, z*420], 1), 2)
    hc = np.repeat(C(46, 40, 37)[None], len(p), 0)*(.86+.13*ring+.40*(g_-.5))[:, None]; hc = mix(hc, C(104, 90, 74), ss(.030, .002, y+n2*.02)*ss(.30, .62, fbm(p*55+1))*.65); c = mix(c, hc, horn)
    c = np.clip(c*(1+(.10*n+.08*n2*(1-horn))[:, None]), 4, 250)
    rho = np.hypot(u-E.JH[0], v-E.JH[1]); k = C(96, 72, 74)[None]*(.86+.28*fbm(p*60+3))[:, None]; k = mix(k, C(50, 42, 46), ss(.40, .56, fbm(p*34+9))*.8)
    k = mix(k, C(38, 31, 31), ss(.0190, .0050, n2*.010+np.minimum(np.abs(v-E.lipline(u)), np.abs(cv-E.lipline(cu))))); return mix(c, k*(.16+.84*ss(.12, .27, rho))[:, None], ins), m, ins
def fur(p, nrm):
    m = zones(p); y, z, u, v, x = (m[k] for k in 'yzuvx'); L = np.full(len(p), .017); legs = np.maximum(ss(.66, .46, y)*(z > .22)*(z < .80), ss(.86, .56, y)*(z <= .22))
    L = L+(.046-L)*m['cape']; L = L+(.058-L)*m['throat']; L = L+(.036-L)*m['under']*ss(-.3, .1, z); L = L+(.0085-L)*legs; L = L+(.082-L)*m['chaps']; L = L+(.012-L)*m['tail']; L = L+(.070-L)*m['tuft']
    hf = m['head']; hl = np.full(len(p), .011); hl = hl+(.0050-hl)*ss(.27, .37, u); hl = hl+(.050-hl)*m['cheek']; hl = hl+(.074-hl)*m['crown']; hl = hl+(.095-hl)*m['beard']; L = L+(hl-L)*np.maximum(hf, m['beard'])
    e = np.sqrt(((u-.141)/.034)**2+((v-.025)/.021)**2); L = np.where((x > .05) & (hf > .5), L*ss(.85, 1.6, e), L); L = L*(1-K.bare(p, m)*hf)
    horn, down = K.hornparts(p); low = (y < .16)*(x > .05); L = np.maximum(L, .020*low*ss(-.013, -.002, down)*(1-horn)); L = np.maximum(L, .016*ss(.075, .095, y)*ss(.16, .135, y)*np.where(z > .22, ss(.478, .462, z), ss(-.592, -.606, z))); L = L*(1-horn)*ss(.0, .012, y)
    d = np.zeros_like(p); d[:, 1] = -.45; d[:, 2] = -1.0
    def to(w, vec): d[:] = d*(1-w[:, None])+np.array(vec)*w[:, None]
    to(m['cape'], (0, -1.0, -.45)); to(np.maximum.reduce([legs, m['under']*.5, m['chaps'], m['throat']]), (0, -1, -.05)); to(m['tail'], (0, -1, -.05)); to(hf, (0, -E.hd[1]*0-1.0, -.35)); to(m['crown'], (0, -1.0, .30)); d[:, 0] += np.sign(p[:, 0])*m['crown']*.45*ss(.0, .05, x); to(m['beard'], (0, -1, .05))
    d -= nrm*(d*nrm).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6; return L, d
# ------------------------------------------------------------------ what the builder asks for
NAME, FILL = 'bison', (70, 51, 39)
WANT = (4700, 1900, 1700, 3000, 2100, 3000, 2300)
UVW = (.92, 1.35, 1.10, 1.70, 1.4, 2.0, 1.0)
WIDE = 1.35                                                                           # the forelegs are wrapped in wool: this much further out still belongs to them
THROAT, MANE = (0, .88, .955), .66                                                    # middle of the soft throat; the hanging mane begins above this height
BELT = {'neck1#a': ((0, .86, .62), (0, .84, .78)), 'neck2#a': ((0, .86, .80), (0, .88, .95)), 'neck3#a': ((0, .97, .95), (0, 1.0, 1.02)), 'tail2': ((0, 1.12, -.742), (0, .72, -.748)),
        'chest#d': ((0, 1.38, .20), (0, 1.40, .46)), 'spine2#d': ((0, 1.36, -.02), (0, 1.40, .18)), 'neck1#d': ((0, 1.34, .60), (0, 1.27, .74)), 'jaw#a': (chin(.78, 1.15, 0)[:3], chin(.58, 1.155, 0)[:3])}

# clay pictures of the finished proportions: where a point of the picture lies in the sculpt (roughly what bison_form.mjs does, the other way round)
def look(X, Y, Z):
    f = np.interp(Y, [0, .058, .122, .345, .635, .93, 1.475, 1.7], [0, .057, .129, .430, .785, 1.02, 1.5, 1.72]); h = np.interp(Y, [0, .058, .124, .40, .60, .90, 1.18, 1.34, 1.6], [0, .057, .131, .486, .752, 1.05, 1.338, 1.5, 1.76])
    b = E.ss(.12, -.24, Z); y = f*(1-b)+h*b; z, q = Z-E.P[0], y-E.P[1]; u = z*E.hd[0]+q*E.hd[1]; hd_ = E.ss(-.10, .06, u)*E.ss(.80, .95, Z); y = y+(Y+.03-y)*hd_; Z = Z-np.interp(Y, [0, .30, .42, .60, .80, 1.0], [0, .0, .030, -.075, -.03, 0])*E.ss(-.02, -.20, Z)
    leg = E.ss(.62, .50, Y)*E.ss(.80, .70, Z); cz = np.where(Z > 0, .495, -.575); cx = .125; g = 1+.38*leg
    return cx+(X-cx)/g if False else np.where(leg > 0, cx+(X-cx)/g, X/(1+.42*hd_)), y, np.where(leg > 0, cz+(Z-cz)/g, Z)
