"""Teeth, gums, tongue and whiskers of a wolf or a bear. The animal's sdf module gives the lines they stand on: TEETH = dict(
 upper=[(kind, u, x, long, wide, thick), ...] from the middle backwards, lower=the same in the frame of the closed jaw, tongue=(cu0, cu1, half width))"""
import numpy as np, math
from wolf_field import ss, pchip
rs = np.random.RandomState(4)
def grid(P, C, G, closed=True, caps=True):
    M, N = P.shape[:2]; I = []
    for i in range(M-1):
        for j in range(N if closed else N-1): a, b, c, d = i*N+j, i*N+(j+1) % N, (i+1)*N+j, (i+1)*N+(j+1) % N; I += [(a, b, c), (b, d, c)]
    p = P.reshape(-1, 3); c = C.reshape(-1, 3); g = G.reshape(-1)
    if caps:
        for r in (0, M-1): q = np.arange(r*N, r*N+N); k = len(p); p = np.vstack([p, p[q].mean(0)]); c = np.vstack([c, c[q].mean(0)]); g = np.append(g, g[q].mean()); I += [(k, q[(j+1) % N], q[j]) if r == 0 else (k, q[j], q[(j+1) % N]) for j in range(N)]
    return dict(p=p, c=c, g=g, i=np.array(I))
def rigid(o, joint): o['w'] = {joint: np.ones(len(o['p']))}; return o
IVORY, STAIN = np.array([232, 224, 204]), np.array([168, 140, 100])
def tooth(at, up, kind, sg, u, x, L, wd, th, lip):
    """at(x, u, v) -> world; up: +1 for teeth of the lower jaw, which point upwards. Fangs curve back, cheek teeth carry a tall middle cusp"""
    root = lip(u)-up*.0215; out = []
    def spike(du, L, wd, th, M, N, back, curve):
        P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3))
        for i in range(M):
            r = i/(M-1); w = max(.03, (1-r)**.62*(1-.10*r)); cx = x*(1-.10*r*(up < 0 and kind == 'fang')); cu = u+du-back*r-curve*r*r
            for j in range(N): q = 2*math.pi*j/N; P[i, j] = at(sg*(cx+math.cos(q)*th*.5*w), cu+math.sin(q)*wd*.5*w, root+up*L*r); C[i, j] = IVORY*(1-ss(.45, .0, r)*.8)+STAIN*ss(.45, .0, r)*.8
        return grid(P, C*(1+.10*(rs.rand(M, N, 1)-.5)), np.full((M, N), .72))
    if kind == 'fang': return [spike(0, L, wd, th, 9, 9, -.10*L if up > 0 else .04*L, .30*L)]
    if kind == 'inc': return [spike(0, L, wd, th, 5, 6, 0, .10*L)]
    if kind == 'mol': return [spike(d*wd*.30, L*k, wd*.55, th, 4, 6, 0, 0) for d, k in ((-1, .8), (1, 1))]
    return [spike(0, L, wd*.62, th, 6, 7, .12*L, 0)]+[spike(d*wd*.36, L*k, wd*.42, th*.85, 4, 6, 0, 0) for d, k in ((1, .42), (-1, .55))]
def gum(at, up, row, lip, joint):
    """a ridge along the row of teeth, scalloped round each of them"""
    pts = [(-x, u) for _, u, x, *_ in row[::-1]]+[(x, u) for _, u, x, *_ in row]; pts = np.array(pts, float); d = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(pts, axis=0), axis=1))]); M, N = 56, 8; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3)); t = np.linspace(0, d[-1], M); xs, us = np.interp(t, d, pts[:, 0]), np.interp(t, d, pts[:, 1])
    near = np.min(np.abs(t[:, None]-d[None]), 1)
    for i in range(M):
        e = math.sin(math.pi*min(1, max(0, (i+.5)/M)))**.35; rx, rv = .0072*e, .0098*e; tx, tu = np.gradient(xs)[i], np.gradient(us)[i]; l = math.hypot(tx, tu)+1e-9; nx, nu = tu/l, -tx/l
        for j in range(N): q = 2*math.pi*j/N; P[i, j] = at(xs[i]+nx*math.cos(q)*rx, us[i]+nu*math.cos(q)*rx, lip(us[i])-up*(.0215+.0022*min(1, near[i]/.006))+math.sin(q)*rv); b = ss(.52, .70, rs.rand()); C[i, j] = np.array([186, 112, 108])*(1-.55*b)+np.array([62, 44, 46])*.55*b
    return rigid(grid(P, C, np.full((M, N), .8)), joint)
def tongue(E, M=30, N=16):
    H = E.HEAD; a0, a1, half = E.TEETH['tongue']; s = 1-(1-np.linspace(0, 1, M))**1.6; cu = a0+(a1-a0)*s; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3)); G = np.full((M, N), .85); tip = np.sqrt(np.clip(1-(np.clip(s-.86, 0, 1)/.1405)**2, 0, 1)); hw = pchip([0, .3, .7, 1], [.80, .92, 1.0, .92], s)*half*tip; up = pchip([0, .4, .86, 1], [.0120, .0100, .0072, .0060], s)*tip; dn = up*.9
    for i in range(M):
        base = float(H.lipline(cu[i]))-.0170+.0035*ss(.4, .9, s[i])
        for j in range(N):
            t = 2*math.pi*j/N; x = math.sin(t); y = math.cos(t); x = math.copysign(abs(x)**.8, x); P[i, j] = H.J3(x*hw[i], cu[i], base+(up[i] if y > 0 else dn[i])*y-.0026*math.exp(-(x*hw[i]/.004)**2)*(y > 0)*ss(1, .8, s[i])); C[i, j] = np.array([198, 112, 112])*(1-.35*ss(.4, 0, s[i]))*(.94+.12*rs.rand())
    o = grid(P, C, G); q = np.append(np.repeat(s, N), [0, 1]); b = ss(.18, .72, q); c = ss(.52, .95, q); o['w'] = {'tongue1': 1-b, 'tongue2': b*(1-c), 'tongue3': b*c}; return o
def pieces(E):
    H = E.HEAD; T = E.TEETH; out = [tongue(E), gum(H.H3, -1, T['upper'], H.lipline, 'head'), gum(H.J3, 1, T['lower'], H.lipline, 'jaw')]
    for row, at, up, j in ((T['upper'], H.H3, -1, 'head'), (T['lower'], H.J3, 1, 'jaw')):
        for kind, u, x, L, w, t in row:
            for sg in (1, -1): out += [rigid(o, j) for o in tooth(at, up, kind, sg, u, x, L, w, t, lambda q: float(H.lipline(q)))]
    return out
def hair(root, d, n, L, colr, R=.0006, sag=.22, seg=4):
    d = d/np.linalg.norm(d); a = np.cross(d, [0, 1, 0]); a /= np.linalg.norm(a)+1e-9; b = np.cross(d, a); P = np.zeros((seg, 3, 3))
    for i in range(seg):
        r = i/(seg-1)
        for j in range(3): q = 2*math.pi*j/3; P[i, j] = root-n*.0012+d*L*r+np.array([0, -1, 0])*L*sag*r*r+(a*math.cos(q)+b*math.sin(q))*R*(1-.85*r)
    return grid(P, np.broadcast_to(np.array(colr, float), (seg, 3, 3)).copy(), np.full((seg, 3), .3), caps=False)
