"""The elk's sculpt with pieces left out or exchanged: what deer and bison share with it (joints, feet, the bones of the legs, the
mouth) stays the elk's, what makes them another animal is drawn anew by deer_shape.py and bison_shape.py."""
import numpy as np, elk_sdf as E

Plain = E.Field
class Cut(E.Field):
    rules = {}                                   # (method, first point) -> None: left out, or f(field): drawn instead
    def __init__(s, *a, **k): super().__init__(*a, **k); s.used = set()
def _cut(name):
    base = getattr(E.Field, name)
    def f(s, first, *a, **k):
        key = (name, *(round(float(c), 3)+0. for c in np.ravel(np.array(first, dtype=object)[0] if name in ('post', 'vein') else first)[:3]))
        if key not in s.rules or key in s.used and s.rules[key]: return base(s, first, *a, **k)
        s.used.add(key)
        if s.rules[key]: s.rules[key](s)
    return f
for n in ('cone', 'ell', 'loft', 'post', 'vein'): setattr(Cut, n, _cut(n))

def key(name, *p): return (name, *(round(float(c), 3)+0. for c in np.ravel(p)[:3]))
def sculptor(rules, more=None):
    """a sculpt(h, log, **box) like the elk's, with these rules and, at the end, more(field)"""
    elk = E.sculpt; Cut.rules = rules; E.Field = Cut
    def sculpt(h=.004, log=print, **box):
        F = elk(h, log, **box); left = set(rules)-F.used
        if left: raise SystemExit(f'the elk is no longer sculpted with {left}')
        if more: more(F)
        return F
    return sculpt
def tube(F, pts, k=.02, sx=1.0):
    """a rounded cord through (x, y, z, radius)"""
    for a, b in zip(pts[:-1], pts[1:]): F.cone(a[:3], b[:3], a[3], b[3], k=k, sx=sx)
def along(p, pts):
    """distance of points to a cord of (x, y, z, radius), measured from its surface, and how far along it (0..1) the nearest place is"""
    d = np.full(len(p), 9.); at = np.zeros(len(p)); pts = np.array(pts, float); n = len(pts)-1
    for i in range(n):
        a, b = pts[i], pts[i+1]; ba = b[:3]-a[:3]; t = np.clip((p-a[:3])@ba/(ba@ba), 0, 1); q = np.linalg.norm(p-a[:3]-t[:, None]*ba, axis=1)-(a[3]+(b[3]-a[3])*t)
        w = q < d; d = np.where(w, q, d); at = np.where(w, (i+t)/n, at)
    return d, at

def cords(h, L, pad=.05, blend=.014, more=None):
    """a field of its own round horns or antlers: L = lists of (x, y, z, radius), the first one is the beam the others grow from"""
    A = np.concatenate(L); F = Plain(h, A[:, :3].min(0)-pad, A[:, :3].max(0)+pad); F.d[:] = .05
    for k, l in enumerate(L):
        r = l[:, 3].max()+.03
        def f(X, Y, Z, l=l):
            d = None
            for a, b in zip(l[:-1], l[1:]):
                ba = b[:3]-a[:3]; t = np.clip(((X-a[0])*ba[0]+(Y-a[1])*ba[1]+(Z-a[2])*ba[2])/float(ba@ba), 0, 1)
                q = np.sqrt((X-a[0]-ba[0]*t)**2+(Y-a[1]-ba[1]*t)**2+(Z-a[2]-ba[2]*t)**2)-(a[3]+(b[3]-a[3])*t); d = q if d is None else np.minimum(d, q)
            return d
        F.add(f, l[:, :3].min(0)-r, l[:, :3].max(0)+r, k=.001 if k == 0 else blend)
    if more: more(F)
    return F
