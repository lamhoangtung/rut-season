"""Distance fields for sculpting animals, and the geometry of a head with a mouth that opens. Shared by wolf and bear.
Space: x = the animal's left, y = up, z = forward, metres at rig size (withers about 1.45 m). Only x >= 0 is evaluated, then mirrored."""
import numpy as np, math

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
            d = (q-1)*np.minimum(hw, (up+dn)*0.5)*0.92
            e = np.maximum(L0-u, u-L1)                # rounded end caps
            return np.where(e > -cap, np.sqrt(np.maximum(d+cap, 0)**2+np.maximum(e+cap, 0)**2)-cap
                            + np.minimum(np.maximum(d+cap, e+cap), 0), d)
        return f, lo, hi

class Zoom(Field):
    """the same field, for a part that is sculpted in units of its own: everything grows by `size` round the point o"""
    def __init__(s, F, o, size): s.F, s.o, s.size = F, np.array(o, float), size
    def add(s, f, lo, hi, k=0.02, op='add'):
        o, K = s.o, s.size; at = lambda q: o+(np.array(q, float)-o)*K; c = [np.float32(q-q/K) for q in o]; K = np.float32(K)
        s.F.add(lambda X, Y, Z: K*f(X/K+c[0], Y/K+c[1], Z/K+c[2]), at(lo), at(hi), k*float(K), op)

def ss(a, b, x): t = np.clip((x-a)/(b-a), 0, 1); return t*t*(3-2*t)
def smax(a, b, k): t = np.clip(0.5-0.5*(b-a)/k, 0, 1); return b+(a-b)*t+k*t*(1-t)
def smin(a, b, k): return -smax(-a, -b, k)
def _block(s, lo, hi): return Field.block(s, lo, hi)

class Head:
    """Coordinates of the skull: u along the face from the poll P (z, y), v out of the forehead. The mouth is sculpted open by `gape`
    round the hinge and closes along the line of the lips. lip: [(u, v), ...], corner: distance of its corner from the hinge.
    size: how much larger than its own numbers the head is in the world, measured from P"""
    def __init__(s, P, pitch, hinge, gape, press, lip, corner, size=1.):
        s.P = np.array(P, float); s.pitch = math.radians(pitch); s.hd = np.array([math.cos(s.pitch), math.sin(s.pitch)]); s.hu = np.array([-s.hd[1], s.hd[0]])
        s.JH = hinge; s.open = math.radians(gape); s.close = s.open+math.radians(press); s.lip = tuple(zip(*lip)); s.corner = corner; s.size = size; s.args = (P, pitch, hinge, gape, press, lip, corner)
    def small(s): q = Head(*s.args); q.close = s.close; return q                       # the same head in its own units
    def H(s, u, v): return s.P+(s.hd*u+s.hu*v)*s.size
    def H3(s, x, u, v): q = s.H(u, v); return (x*s.size, q[1], q[0])
    def turn(s, u, v, a): du, dv = u-s.JH[0], v-s.JH[1]; c, n = math.cos(a), math.sin(a); return s.JH[0]+c*du+n*dv, s.JH[1]-n*du+c*dv
    def J(s, u, v): return s.turn(u, v, s.close)            # closed mouth -> where the open jaw carries it
    def unJ(s, u, v): return s.turn(u, v, -s.close)
    def J3(s, x, u, v): return s.H3(x, *s.J(u, v))
    def lipline(s, u): return pchip(*s.lip, u)
    def face(s, Y, Z): z, y = (Z-s.P[0])/s.size, (Y-s.P[1])/s.size; u, v = z*s.hd[0]+y*s.hd[1], z*s.hu[0]+y*s.hu[1]; return u, v, *s.unJ(u, v)
    def coords(s, p): return s.face(p[:, 1], p[:, 2])[:2]
    def corner_ahead(s, Y, Z):
        """distance ahead of the corner of the mouth; 0 = the rounded edge where the lips meet"""
        u, v, cu, cv = s.face(Y, Z); rho = np.hypot(u-s.JH[0], v-s.JH[1]); a = np.arctan2(v-s.JH[1], u-s.JH[0])
        l = np.arctan2(s.lipline(rho+s.JH[0])-s.JH[1], rho); t = np.clip((l-a)/s.close, 0, 1); return rho-(s.corner-.018*(4*t*(1-t))**.6)
    def between(s, Y, Z):
        """0 on the upper lip, 1 on the lower"""
        u, v, *_ = s.face(Y, Z); rho = np.hypot(u-s.JH[0], v-s.JH[1]); return (np.arctan2(s.lipline(rho+s.JH[0])-s.JH[1], rho)-np.arctan2(v-s.JH[1], u-s.JH[0]))/s.close
