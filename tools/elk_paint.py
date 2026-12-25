"""Coat colour, fur length and hair direction as functions of bind-pose position."""
import numpy as np, math, ctypes, os
import elk_sdf as E
def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def _h(i, j, k):
    n = (i*73856093 ^ j*19349663 ^ k*83492791) & 0x7fffffff
    n = (n ^ (n >> 13))*1274126177 & 0x7fffffff
    return ((n ^ (n >> 16)) & 0xffff)/65535.0
def noise(p):
    f = np.floor(p); i = f.astype(np.int64); t = p-f; t = t*t*(3-2*t); r = 0
    for dx in (0, 1):
        for dy in (0, 1):
            for dz in (0, 1):
                w = (t[:, 0] if dx else 1-t[:, 0])*(t[:, 1] if dy else 1-t[:, 1])*(t[:, 2] if dz else 1-t[:, 2])
                r = r+w*_h(i[:, 0]+dx, i[:, 1]+dy, i[:, 2]+dz)
    return r
def fbm_slow(p, o=3): return sum(noise(p*2**i+17.3*i)*.5**(i+1) for i in range(o))/(1-.5**o)
_C = ctypes.CDLL(os.path.join(os.path.dirname(os.path.abspath(__file__)), 'strands.so'))
def fbm(p, o=3):
    q = np.ascontiguousarray(p, np.float64); r = np.empty(len(q)); _C.paintnoise(ctypes.c_int64(len(q)), q.ctypes.data_as(ctypes.c_void_p), o, r.ctypes.data_as(ctypes.c_void_p)); return r
C = lambda *c: np.array(c, float)
def headcoords(p):
    z, y = p[:, 2]-E.P[0], p[:, 1]-E.P[1]
    return z*E.hd[0]+y*E.hd[1], z*E.hu[0]+y*E.hu[1]
A = np.array([.50, 1.13]); nd = E.P-A; NL = float(np.hypot(*nd)); nd = nd/NL
def neckcoords(p):
    z, y = p[:, 2]-A[0], p[:, 1]-A[1]
    return (z*nd[0]+y*nd[1])/NL, -z*nd[1]+y*nd[0]

def tearpit(u, v):
    """distance from the slit in front of the eye, 1 = its edge; it runs out to a point"""
    a, b = map(np.array, E.TEAR); ba = b-a; t = np.clip(((u-a[0])*ba[0]+(v-a[1])*ba[1])/(ba@ba), 0, 1)
    return np.hypot(u-a[0]-ba[0]*t, v-a[1]-ba[1]*t)/(.0062-.0030*t)
def skull(u, v):
    """1 on the head and jaw, 0 on the throat behind them"""
    return ss(-.245, -.175, v+.38*np.maximum(u-.15, 0)-.55*np.maximum(.10-u, 0))

def masks(p):
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]
    u, v = headcoords(p); s, t = neckcoords(p)
    n = fbm(p*7)-.5; n2 = fbm(p*22+5)-.5
    m = {}
    m['head'] = ss(-.07, .13, u+n*.10+n2*.04)*(y > 1.05)*skull(u, v+n*.05)
    m['mane'] = ss(.62, .82, z+n*.14+n2*.06-.13*ss(1.25, 1.5, y))*ss(.62, .78, y+n*.1)
    m['long'] = ss(.54, .86, z-.13*ss(1.25, 1.5, y))*ss(.60, .80, y)      # where the hair hangs: the same place without the ragged edge of the colour
    m['fore'], m['hind'] = ss(.86, .74, y)*(z > .22), ss(.98, .84, y)*ss(-.14, -.22, z)      # where the limb begins
    # hind limb: how far in front of the shin a point lies, and how far on the outside
    shin = np.interp(y, [.12, .45, .515, .75, .90], [-.565, -.585, -.556, -.300, -.235]); m['ahead'] = z-shin; axis = np.interp(y, [.40, .55, .80, 1.0], [.130, .136, .125, .085])
    m['outer'] = ss(-.030, .030, x-axis+n*.03)
    m['foreleg'] = ss(.85, .68, y+n*.12+n2*.05-.05*ss(.52, .60, z))*(z > .22)
    dark = ss(.70, .47, y+n*.16+n2*.07-.13*ss(.030, .085, m['ahead']+n*.03)-.05*ss(-.02, -.07, m['ahead'])*ss(.72, .62, y)); inner = ss(1.02, .74, y+n*.16+n2*.05)
    m['hindleg'] = (dark*m['outer']+inner*(1-m['outer']))*ss(-.10, -.24, z)
    bt = np.interp(z, *E.TRUNK)
    trunk = ss(-.47, -.36, z+n*.05)*ss(.80, .70, z)
    m['belly'] = ss(.125, .030, y-bt+n*.08+n2*.05)*trunk*ss(.25, .16, x+n*.03)
    m['rust'] = ss(.19, .07, y-bt+n*.09)*trunk*ss(.62, .45, z)
    rr = np.sqrt(((y-1.10)/.20)**2+((x)/.155)**2)
    edge = z+n*.05+n2*.02+.02-.05*ss(1.18, .92, y)+.03*ss(1.22, 1.34, y)
    # its border is not drawn with a brush: light hair reaches into the brown in tufts. The brown is darkest low on the thigh and comes and goes above
    jag = (fbm(p*15+9)-.5)*.085+(fbm(p*46+2)-.5)*.035; blot = ss(.36, .62, fbm(p*np.array([9, 5, 9])+4))
    m['rump'] = ss(-.495, -.585, edge+jag)*ss(.84, .99, y+n*.08)
    m['rumpedge'] = ss(-.40, -.545, edge+1.3*jag)*ss(.80, .95, y)*ss(1.33, 1.2, y)*(1-m['rump'])*(.30+.70*ss(1.14, .92, y+n*.1))*(.35+.65*blot)
    m['u'], m['v'], m['s'], m['t'], m['n'], m['n2'] = u, v, s, t, n, n2
    m['y'], m['z'], m['x'] = y, z, x
    return m

def colour(p, jawside=None):
    """coat colour (sRGB 0-255) at a hair root; hair-scale variation is painted later, strand by strand"""
    m = masks(p); x, y, z, u, v = m['x'], m['y'], m['z'], m['u'], m['v']
    mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]
    c = np.repeat(C(188, 163, 136)[None], len(p), 0)
    c = mix(c, C(158, 132, 108), ss(1.26, 1.42, y)*.75)                  # darker along the spine
    c = mix(c, C(200, 176, 150), ss(1.24, 1.06, y)*ss(.80, .95, y)*.6)   # pale flank
    c = mix(c, C(164, 135, 109), ss(-.34, -.52, z+m['n']*.1)*ss(1.30, 1.05, y)*.55)  # haunch a shade browner
    c = mix(c, C(146, 116, 92), ss(.50, .68, z+m['n']*.08)*.6)
    c = mix(c, C(146, 104, 76), m['rust']*.75)
    c = mix(c, C(44, 32, 28), m['belly']*.96)
    legs = np.maximum(m['hindleg'], m['foreleg']); n, n2, fore, hind, ahead, outer = (m[k] for k in ('n', 'n2', 'fore', 'hind', 'ahead', 'outer'))
    c = mix(c, C(126, 96, 76), np.maximum(ss(.98, .76, y+n*.14)*(z > .22), ss(.96, .62, y+n*.14)*(z <= .22))*.75)       # tan sinks into brown over a hand's breadth
    q = np.stack([p[:, 0], p[:, 1]*.35, p[:, 2]], 1); st = fbm(q*30+2)-.5; fl = fbm(q*85+7)-.5       # patches drawn out along the limb
    leg = np.repeat(C(68, 53, 48)[None], len(p), 0)
    face = np.where(z > .22, ss(-.004, .022, z-np.interp(y, [.15, .43, .60, .80], [.502, .512, .520, .515])), ss(.0, .030, ahead))      # the front of the limb is darkest
    leg = mix(leg, C(48, 38, 35), face*.62); leg = mix(leg, C(84, 66, 58), ss(.02, .22, st)*(1-.6*face)*.70); leg = mix(leg, C(94, 71, 58), ss(.14, .30, fl)*ss(.62, .30, y)*.40)
    wash = np.where(z > .22, ss(.0, -.030, z-np.interp(y, [.15, .43, .60, .80], [.492, .492, .485, .470]))*ss(.145, .118, x)*ss(.44, .54, y), (1-outer)*ss(.02, -.05, ahead)*ss(.36, .52, y))
    leg = mix(leg, C(142, 112, 90), wash*(.55+.9*np.clip(st, -.3, .3)))                                    # tan-grey on the inside and behind
    leg = mix(leg, C(146, 104, 76), hind*ss(.040, .010, np.hypot((y-.385)*.42, z+.628))*ss(.120, .136, x)*.62)       # gland on the outside of the hind cannon
    leg = mix(leg, C(40, 31, 28), (1-outer)*hind*ss(.62, .84, y)*.75)                                      # inside of the thigh, next to the black belly
    leg = mix(leg, C(118, 99, 80), ss(.26, .05, y+n2*.06)*(.30+.5*np.clip(fl+.2, 0, .6)))                  # dust from the ground
    c = mix(c, leg, legs)
    c = mix(c, C(120, 91, 71), m['rumpedge']*.48)
    c = mix(c, C(228, 207, 176), m['rump'])
    c = mix(c, C(104, 81, 65), m['mane'])                                # nape, then dark sides, then near-black beard
    c = mix(c, C(90, 69, 57), m['mane']*ss(.16, -.06, m['t']))
    c = mix(c, C(54, 43, 38), m['mane']*ss(-.02, -.22, m['t']+m['n']*.10)*.92)
    cu, cv = E.unJ(u, v); n, n2 = m['n'], m['n2']; pad, rim, hole, lip, ins = faceparts(p, m)
    h = np.repeat(C(88, 67, 56)[None], len(p), 0)                        # in the photographs about five times darker than the flank, the legs fifteen times
    h = mix(h, C(116, 89, 72), ss(.02, .10, u)*ss(.28, .14, u)*ss(.05, -.04, v)*ss(-.16, -.08, v)*.60)  # warm cheek
    h = mix(h, C(110, 77, 59), ss(.055, .095, v)*ss(.26, .08, u)*.8)      # russet forehead
    h = mix(h, C(60, 48, 43), ss(.19, .38, u)*.85)                       # dark muzzle
    h = mix(h, C(92, 74, 64), ss(.36, .42, u)*ss(-.012, -.040, v+n2*.01)*.55)   # the haired upper lip is a shade paler
    e = np.sqrt(((u-.141)/.040)**2+((v-.025)/.026)**2)
    lac = tearpit(u, v)
    # paler hair round the eye, widest underneath and ragged at its edge, and round the tear pit
    under = np.sqrt(((u-.146)/.050)**2+((v-.010)/.034)**2); rag = n2*.30+(fbm(p*70+5)-.5)*1.1
    h = mix(h, C(158, 126, 104), np.maximum.reduce([.80*ss(1.85, 1.0, e+rag), ss(1.50, .70, under+rag), .7*ss(2.6, 1.2, lac+rag)])*(x > .05)*.70)
    h = mix(h, C(36, 27, 24), ss(.84, .62, e)*(x > .05))
    h = mix(h, C(30, 22, 20), ss(1.0, .45, lac)*(x > .05)*.9)
    low = ss(-.040, -.052, cv)*(v < E.lipline(u)-.012)*(u > .24)
    # lower lip: a pale strip under the mouth that sinks into the dark underside of the chin, with brown smudges
    ramp = ss(-.108, -.074, cv+n*.016+n2*.010); blot = ss(.50, .68, fbm(p*np.array([48, 60, 48])+11))
    h = mix(h, C(174, 140, 116), low*ss(.372, .416, cu+n2*.034)*ramp*.86); h = mix(h, C(104, 78, 64), low*blot*ramp*ss(.38, .42, cu)*.55)
    h = mix(h, C(58, 45, 40), low*ss(.33, .39, cu)*(1-ramp)*.70)
    h = mix(h, C(56, 43, 38), low*ss(.345, .372, cu+n2*.02)*ss(.414, .384, cu+n2*.03)*ss(-.104, -.070, cv)*.75)      # dark smudge behind it
    h = mix(h, C(70, 58, 60), pad); h = mix(h, C(60, 49, 50), rim*(1-hole)); h = mix(h, C(10, 6, 6), hole)
    h = mix(h, C(52, 43, 43), lip*.9)
    c = mix(c, h, m['head'])
    horn, down = hornparts(p); hoof = horn; m['horn'] = horn
    ring = .5+.5*np.sin(down*1250+4*m['n2']+6*fbm(p*26)); grain = fbm(np.stack([p[:, 0]*420, y*28, z*420], 1), 2)
    hc = np.repeat(C(70, 60, 53)[None], len(p), 0)*(.86+.13*ring+.40*(grain-.5))[:, None]; hc = mix(hc, C(112, 97, 80), ss(.012, .0, down)*.6); hc = mix(hc, C(132, 114, 90), ss(.026, .002, y+n2*.02)*ss(.30, .62, fbm(p*55+1))*.75); hc = mix(hc, C(34, 29, 27), ss(.52, .70, fbm(p*38+8))*.5)
    c = mix(c, hc, horn)
    c = c*(1+(.07*m['n']+.06*m['n2']*(1-hoof))[:, None])
    c = np.clip(c, 4, 250)
    # inside of the mouth: greyish pink with dark pigment, black at the lips and towards the throat
    rho = np.hypot(u-E.JH[0], v-E.JH[1]); fl = fbm(p*np.array([60, 60, 60])+3); k = C(150, 104, 98)[None]*(.86+.28*fl)[:, None]
    k = mix(k, C(66, 50, 50), ss(.48, .62, fbm(p*34+9))*.75); k = mix(k, C(44, 34, 34), ss(.0190, .0050, n2*.010+np.minimum(np.abs(v-E.lipline(u)), np.abs(cv-E.lipline(cu)))))
    k = k*(.16+.84*ss(.12, .27, rho))[:, None]; c = mix(c, k, ins)
    return c, m, ins
def spots(p):
    """cream spots of a calf: loose rows along back and flank, no two alike, each side its own. 0..1"""
    x, y, z = p[:, 0], p[:, 1], p[:, 2]; r = np.zeros(len(p)); side = (x > 0).astype(np.int64)
    a = (z+.012*(fbm(p*30)-.5))/.112; b = np.arctan2(y-1.02, np.abs(x)+.02)*.30/.098+.1*(fbm(p*34+4)-.5)      # along the body, and round the barrel up to the spine
    i0, j0 = np.floor(a).astype(np.int64), np.floor(b).astype(np.int64)
    for di in (-1, 0, 1):
        for dj in (-1, 0, 1):
            i, j = i0+di, j0+dj; h = [_h(i*3+k, j*5+side*77, i*0+k*11) for k in range(4)]
            ca = i+.5+.5*(j % 2)+.42*(h[0]-.5)*2*.8; cb = j+.5+.36*(h[1]-.5)*2; d = np.hypot((a-ca)*.112/1.2, (b-cb)*.098); R = .0155+.0125*h[2]
            r = np.maximum(r, ss(R+.004, R-.004, d)*(h[3] > .12))
    m = masks(p); on = ss(.86, .95, y+m['n']*.05)*ss(-.56, -.48, z)*ss(.70, .56, z+m['n']*.08)*(1-m['rump']); return r*on
def calfcolour(p):
    """coat of a calf a few weeks to months old: reddish tan with cream spots, a dark line down the back, no mane"""
    m = masks(p); x, y, z, u, v, n, n2 = (m[k] for k in ('x', 'y', 'z', 'u', 'v', 'n', 'n2')); cu, cv = E.unJ(u, v)
    mix = lambda a, b, w: a*(1-w[:, None])+b*w[:, None]
    c = np.repeat(C(150, 106, 74)[None], len(p), 0); c = mix(c, C(176, 134, 100), ss(1.12, .84, y+n*.1)*.75); c = mix(c, C(128, 88, 62), ss(.30, .62, z)*.35)
    c = mix(c, C(92, 62, 45), ss(.050, .016, x+n2*.02)*ss(1.20, 1.28, y+.25*np.maximum(z-.55, 0))*(u < -.02)*.8)      # line down the back
    low = np.where(z > .22, ss(.84, .62, y+n*.1), ss(.90, .60, y+n*.1)); c = mix(c, C(134, 98, 74), low*.8); c = mix(c, C(112, 84, 66), ss(.46, .20, y+n*.08)*.7)
    c = mix(c, C(196, 164, 132), m['belly']*.7); c = mix(c, C(196, 164, 132), ss(-.10, -.22, m['t'])*ss(.4, .8, m['s'])*.55)      # pale belly and throat
    c = mix(c, C(128, 95, 73), m['rumpedge']*.38); c = mix(c, C(222, 198, 164), m['rump'])
    c = mix(c, C(232, 215, 188), spots(p)*.90)
    h = np.repeat(C(134, 98, 74)[None], len(p), 0); h = mix(h, C(104, 76, 60), ss(.20, .36, u)*.7); h = mix(h, C(112, 74, 52), ss(.05, .09, v)*ss(.24, .08, u)*.6)
    e = np.sqrt(((u-.141)/.040)**2+((v-.025)/.026)**2); h = mix(h, C(186, 152, 120), ss(1.9, 1.1, e+n2*.25)*(x > .05)*.7); h = mix(h, C(36, 27, 24), ss(.84, .62, e)*(x > .05))
    lac = tearpit(u, v); h = mix(h, C(44, 32, 28), ss(1.1, .5, lac)*(x > .05)*.7)
    jaw = ss(-.040, -.055, cv)*(v < E.lipline(u)-.012)*(u > .10); h = mix(h, C(190, 160, 132), jaw*ss(.10, .30, u)*.75)
    pad, rim, hole, lip, ins = faceparts(p, m); h = mix(h, C(58, 47, 48), pad); h = mix(h, C(52, 42, 42), rim*(1-hole)); h = mix(h, C(10, 6, 6), hole); h = mix(h, C(56, 45, 44), lip*.9); c = mix(c, h, m['head'])
    horn, down = hornparts(p); c = mix(c, C(58, 49, 44)*(.8+.4*fbm(p*60))[:, None], horn)
    c = mix(c, C(140, 92, 88)*(.30+.70*ss(.12, .27, np.hypot(u-E.JH[0], v-E.JH[1])))[:, None], ins)
    return np.clip(c*(1+.10*n+.06*n2)[:, None], 4, 250)
def near(p, tubes):
    """distance to the nearest of a few tapering tubes, measured on the left half"""
    q = np.array(p, float); q[:, 0] = np.abs(q[:, 0]); d = np.full(len(q), 9.)
    for a, b, ra, rb in tubes:
        a, b = np.array(a), np.array(b); ba = b-a; t = np.clip((q-a)@ba/(ba@ba), 0, 1)
        d = np.minimum(d, np.linalg.norm(q-a-t[:, None]*ba, axis=1)-(ra+(rb-ra)*t))
    return d
def faceparts(p, m):
    """bare skin of the face, each 0..1: nose pad, rim and inside of the nostril, rim of the lips, inside of the mouth"""
    x, u, v, n2 = m['x'], m['u'], m['v'], m['n2']; on = m['y'] > 1.0; cu, cv = E.unJ(u, v)
    w = np.interp(v, [-.050, -.030, -.012, .004, .020, .040, .055, .070], [.0150, .0160, .0195, .0300, .0400, .0400, .0330, .0200])
    pad = ss(.0035, -.0035, x-w+n2*.012)*ss(.4655, .4745, u+n2*.016-.25*np.maximum(x-.018, 0))*on*ss(-.010, -.003, v-E.lipline(u))      # not on the chin
    k = np.nonzero(on & (u > .42) & (v > -.02))[0]; d = np.full(len(p), 9.); d[k] = near(p[k], E.NOSTRIL)
    rim = ss(.0085, .0025, d+n2*.006); hole = ss(.0018, -.0030, d)
    k = np.nonzero(on & (u > .15) & (cv > -.13))[0]; ins = np.zeros(len(p)); q = p[k]
    ins[k] = ss(.0032, .0010, E.mouth(q[:, 0], q[:, 1], q[:, 2]))
    ahead = E.cheekfront(p[:, 1], p[:, 2]); lipped = ss(-.020, .002, ahead)*on
    line = np.minimum(np.abs(v-E.lipline(u))+9*(u > .53), np.abs(cv-E.lipline(cu))+9*(cu > .52)); lip = ss(.0085, .0030, line+n2*.008)*lipped*(u > .30)
    return pad, rim, hole, lip, ins
def bare(p, m): return np.maximum.reduce(faceparts(p, m))

def hornparts(p):
    """share of horn at a point (hooves and dewclaws), and how far below the coronet it is"""
    x, y, z = np.abs(p[:, 0]), p[:, 1], p[:, 2]; horn = np.zeros(len(p)); down = np.full(len(p), .03); k = np.nonzero((y < .145) & (x > .05))[0]
    if len(k):
        d = np.full(len(k), 9.); h = np.zeros(len(k))
        for f, rim in E.CLAWS: q = f(x[k], y[k], z[k]); t = q < d; d = np.where(t, q, d); h = np.where(t, rim(x[k], z[k])-y[k], h)
        q = p[k].copy(); dew = near(q, E.DEW); t = (dew < d) & (y[k] > .074); d = np.where(t, dew, d); h = np.where(t, .1165-y[k], h)
        horn[k] = ss(.0022, .0010, d)*ss(-.0015, .0010, h); down[k] = h
    return horn, down
def fur(p, nrm):
    """length (m) and tangent-plane comb direction"""
    m = masks(p); y, z, u, v, t, s, x = (m[k] for k in 'yzuvtsx')
    L = np.full(len(p), .026)
    L = L+(.030-L)*m['belly']; L = L+.006*m['rump']
    legs = np.maximum(ss(.84, .62, y)*(z > .22), ss(.86, .56, y)*(z <= .22))
    L = L+(.0080-L)*legs
    ven = ss(.06, -.20, t)
    L = L+((.050+.050*ven)*(1+.55*(fbm(p*19+31)-.5)*2*.6)-L)*m['long']*(1-legs)      # shaggy: no two locks reach equally far
    hf = ss(-.06, .06, u)*(y > 1.05)*skull(u, v)
    hl = .0150-.0092*ss(.13, .34, u+.35*np.maximum(v, 0))+.022*ss(.16, .02, u)+.030*ss(-.050, -.115, v)*ss(.36, .15, u)      # velvet on the muzzle, longer on the cheek, shaggy under the jaw
    L = L+(hl-L)*hf
    e = np.sqrt(((u-.141)/.034)**2+((v-.025)/.021)**2); L = np.where((x > .05) & (hf > .5), L*ss(.85, 1.6, e), L)
    L = L*(1-bare(p, m)*hf)*(1-.35*ss(.36, .44, u)*hf)
    horn, down = hornparts(p); low = (y < .16)*(x > .05)
    L = np.maximum(L, .017*low*ss(-.013, -.002, down)*(1-horn))                                              # fringe over the coronet
    back = np.where(z > .22, np.interp(y, [.10, .20, .43, .60, .75], [.470, .474, .466, .440, .415]), 9.)
    L = np.maximum(L, .024*ss(.40, .46, y)*ss(.74, .64, y)*ss(.022, .0, z-back)*(z > .22))                   # dark fringe down the back of the forearm
    L = np.maximum(L, .015*ss(.075, .095, y)*ss(.16, .135, y)*np.where(z > .22, ss(.478, .462, z), ss(-.592, -.606, z)))       # tuft behind the fetlock
    L = L*(1-horn)*ss(.0, .012, y)
    d = np.zeros_like(p); d[:, 1] = -.35; d[:, 2] = -1.0
    def to(w, vec): d[:] = d*(1-w[:, None])+np.array(vec)*w[:, None]
    to(m['rump'], (0, -.9, -.4)); to(np.maximum(legs, m['belly']*.4), (0, -1, -.10))
    to(m['long']*(1-legs), (0, -1.0, -.40)); to(m['long']*ss(.06, .24, t)*(1-legs), (0, -.66, -.75)); to(m['long']*ven*(1-legs), (0, -1.0, -.16))      # from the crest it falls
    hw = ss(-.15, .09, u)*(y > 1.05)*skull(u, v); to(hw, (0, -E.hd[1]-.25, -E.hd[0]))
    to(hw*ss(.21, .02, u)*ss(.10, -.02, v), (0, -.86, -.56))      # at the back of the cheek it already falls the way it does on the neck
    # on the face the hair parts along the bridge of the nose, sweeps down over the cheeks and round the eye
    sg = np.sign(p[:, 0]); side = ss(.004, .030, x); down_ = ss(.085, -.04, v)*side; d += (hf*ss(.0, .06, u))[:, None]*(np.stack([sg*side*.55, 0*x, 0*x], 1)+down_[:, None]*np.array([0, -E.hu[1], -E.hu[0]])*.75)
    eu, ev = u-.141, v-.025; ring = hf*(x > .05)*ss(3.0, 1.2, np.hypot(eu/.034, ev/.024))/(np.hypot(eu, ev)+.004); d += (ring*eu)[:, None]*np.array([0, E.hd[1], E.hd[0]])*.9+(ring*ev)[:, None]*np.array([0, E.hu[1], E.hu[0]])*.9
    d -= nrm*(d*nrm).sum(1, keepdims=True); d /= np.linalg.norm(d, axis=1, keepdims=True)+1e-6
    return L, d
