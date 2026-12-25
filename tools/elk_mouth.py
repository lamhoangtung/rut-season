"""What is inside an elk's mouth: tongue, eight lower incisors, the dental pad they bite against, the two rounded
upper canines ("ivories"), cheek teeth and gums. Each piece: dict(p, i, c, g, w = {joint: weight per vertex}).
Upper pieces are given in head coordinates, lower ones in the frame of the closed jaw (see elk_sdf.J3)."""
import numpy as np, math
import elk_sdf as E
lip = lambda u: float(E.lipline(u))
rs = np.random.RandomState(4)
def grid(P, C, G, closed=True, caps=True):
    """rings of points -> triangles; P (rings, around, 3)"""
    M, N = P.shape[:2]; I = []
    for i in range(M-1):
        for j in range(N if closed else N-1): a, b, c, d = i*N+j, i*N+(j+1) % N, (i+1)*N+j, (i+1)*N+(j+1) % N; I += [(a, b, c), (b, d, c)]
    p = P.reshape(-1, 3); c = C.reshape(-1, 3); g = G.reshape(-1)
    if caps:
        for r in (0, M-1): q = np.arange(r*N, r*N+N); k = len(p); p = np.vstack([p, p[q].mean(0)]); c = np.vstack([c, c[q].mean(0)]); g = np.append(g, g[q].mean()); I += [(k, q[(j+1) % N], q[j]) if r == 0 else (k, q[j], q[(j+1) % N]) for j in range(N)]
    return dict(p=p, c=c, g=g, i=np.array(I))
def noise(shape, k): return 1+k*(rs.rand(*shape)-.5)
def rigid(o, joint): o['w'] = {joint: np.ones(len(o['p']))}; return o
def tongue(M=34, N=18):
    s = 1-(1-np.linspace(0, 1, M))**1.6; cu = .190+.272*s;   # rings close together at the tip, which is blunt and round
    P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3)); G = np.full((M, N), .75)
    tip = np.sqrt(np.clip(1-(np.clip(s-.87, 0, 1)/.1305)**2, 0, 1)); hw = E.pchip([0, .25, .55, .87, 1], [.0190, .0215, .0212, .0190, .0180], s)*tip; up = E.pchip([0, .3, .6, .87, 1], [.0125, .0122, .0100, .0078, .0062], s)*tip; dn = E.pchip([0, .3, .6, .87, 1], [.0120, .0105, .0082, .0066, .0050], s)*tip
    for i in range(M):
        base = lip(cu[i])-.0125+.0035*E.ss(.55, .9, s[i])
        for j in range(N):
            t = 2*math.pi*j/N; x = math.sin(t); y = math.cos(t); x = math.copysign(abs(x)**.80, x); y = math.copysign(abs(y)**.85, y)
            v = base+(up[i] if y > 0 else dn[i])*y-.0018*math.exp(-(x*hw[i]/.0030)**2)*(y > 0)*E.ss(1, .85, s[i]); P[i, j] = E.J3(x*hw[i], cu[i], v)
            top = E.ss(-.2, .5, y); c = np.array([150, 80, 80])*(1-top)+np.array([170, 116, 110])*top; c = c*(1-.35*E.ss(.45, .0, s[i]))*(1-.18*math.exp(-(x*hw[i]/.004)**2)*top); c = c*(1-.22*E.ss(.7, 1, s[i])*top)+np.array([70, 62, 70])*.22*E.ss(.7, 1, s[i])*top; C[i, j] = c*noise((1,), .12)
    o = grid(P, C, G); q = np.append(np.repeat(s, N), [0, 1]); b = E.ss(.20, .80, q); c = E.ss(.54, .98, q); o['w'] = {'tongue1': 1-b, 'tongue2': b*(1-c), 'tongue3': b*c}; return o
def incisors():
    out = []
    for sg in (-1, 1):
        for k, (t, w) in enumerate(zip((7.8, 24.5, 41.5, 57.5), (.0092, .0084, .0074, .0058))):
            t = math.radians(t)*sg; M, N = 7, 8; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3)); d = np.array([math.sin(t), math.cos(t)]); a = np.array([math.cos(t), -math.sin(t)])     # d outwards (x, u), a along the row
            for i in range(M):
                r = i/(M-1); wide = w*(.52+.55*E.ss(0, .75, r))*(1-.18*E.ss(.8, 1, r)); thick = .0066*(1-r)**.8+.0018; lean = .031+.0026*r+.0012*r*r; hgt = -.0100+.0158*(1-.07*k)*r
                for j in range(N):
                    q = 2*math.pi*j/N; al, ou = math.cos(q), math.sin(q); al = math.copysign(abs(al)**.6, al); xu = d*(lean+ou*thick*.5)+a*al*wide*.5; cu = .436+xu[1]
                    P[i, j] = E.J3(xu[0], cu, lip(.462)+hgt-(.0012*abs(al) if i == M-1 else 0)); stain = E.ss(.45, .05, r)*.75+.25*E.ss(.7, 1, abs(al))*(1-r); C[i, j] = np.array([228, 221, 203])*(1-stain)+np.array([146, 122, 92])*stain
            C *= noise((M, N, 1), .10); out.append(rigid(grid(P, C, np.full((M, N), .7)), 'jaw'))
    return out
def arc_gum():
    M, N = 26, 8; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3))
    for i in range(M):
        t = math.radians(-82+164*i/(M-1)); e = math.sin(math.pi*min(1, max(0, (i+.6)/(M+.2))))**.4; ru, rv = .0070*e, .0062*e
        for j in range(N):
            q = 2*math.pi*j/N; r = .0300+math.sin(q)*ru; bump = .0008*math.cos(t*22); P[i, j] = E.J3(r*math.sin(t), .436+r*math.cos(t), lip(.455)-.0118+math.cos(q)*rv+bump*(math.cos(q) > 0)); C[i, j] = np.array([152, 104, 100])*(.8+.2*math.cos(q))
    return rigid(grid(P, C*noise((M, N, 1), .25), np.full((M, N), .75)), 'jaw')
def pad():
    M, N = 14, 24; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3))      # a firm cushion where other animals have upper incisors
    for i in range(M):
        a = math.pi*(i+.35)/(M-.3)
        for j in range(N):
            q = 2*math.pi*j/N; x = .0355*math.sin(a)*math.sin(q); u = .4435+(.0320 if math.cos(q) > 0 else .016)*math.sin(a)*math.cos(q); v = lip(.46)+.0165-.0085*math.cos(a)*(-1)*-1
            r = math.hypot(x/.0355, (u-.4435)/.032); P[i, j] = E.H3(x, u, v-.0008*math.exp(-(x/.002)**2)*(math.cos(a) > 0)); C[i, j] = np.array([176, 140, 132])*(1-.30*E.ss(.55, 1, r))
    return rigid(grid(P, C*noise((M, N, 1), .12), np.full((M, N), .6)), 'head')
def ivory(sg):
    M, N = 8, 10; P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3))
    for i in range(M):
        r = i/(M-1); w = .0052*math.sqrt(max(0, 1-(max(0, r-.45)/.56)**2))*(.72+.28*E.ss(0, .4, r))
        for j in range(N): q = 2*math.pi*j/N; P[i, j] = E.H3(sg*(.0315+math.cos(q)*w*.82), .406+math.sin(q)*w-.003*r, lip(.406)+.0135-.0150*r); C[i, j] = np.array([230, 220, 196])*(1-.35*E.ss(.3, 0, r))-np.array([20, 34, 48])*E.ss(.75, 1, r)*.6
    return rigid(grid(P, C*noise((M, N, 1), .08), np.full((M, N), .8)), 'head')
def cheekteeth(sg, upper):
    M, prof = 37, [(-1, 0), (-1, .55), (-.72, 1), (0, .62), (.72, .92), (1, .5), (1, 0)]; N = len(prof); P = np.zeros((M, N, 3)); C = np.zeros((M, N, 3))
    for i in range(M):
        r = i/(M-1); u = .212+.122*r; q = r*6; lobe = abs(math.sin(math.pi*q*2)); gap = math.exp(-((q-round(q))/.07)**2); w = .0058*(1-.25*r)*(1-.22*gap); h_ = (.0125-.0025*r)*(1-.45*gap)*(.80+.20*lobe); mid = float(E.pchip([.10, .17, .25, .33, .38], [.022, .026, .0300, .0320, .0375], u))-.0088
        for j, (a, b) in enumerate(prof):
            x = sg*(mid-a*w); v = lip(u); P[i, j] = E.H3(x, u, v+.0140-h_*b) if upper else E.J3(x, u, v-.0150+h_*b)
            st = (1-b)*.55+gap*.5+.35*(j == 3); C[i, j] = np.array([214, 204, 180])*(1-min(1, st))+np.array([104, 82, 60])*min(1, st)
    o = grid(P, C*noise((M, N, 1), .12), np.full((M, N), .6), closed=False, caps=False); return rigid(o, 'head' if upper else 'jaw')
def pieces(): return [tongue(), *incisors(), arc_gum(), pad(), ivory(1), ivory(-1), *[cheekteeth(s, k) for s in (1, -1) for k in (True, False)]]
def whisker(root, d, n, L, colr, R=.00042):
    """a stiff hair of three segments, triangular in section"""
    d = d/np.linalg.norm(d); a = np.cross(d, [0, 1, 0]); a /= np.linalg.norm(a); b = np.cross(d, a); P = np.zeros((4, 3, 3)); sag = np.array([0, -1, 0])
    for i in range(4):
        r = i/3
        for j in range(3): q = 2*math.pi*j/3; P[i, j] = root-n*.0012+d*L*r+sag*L*.22*r*r+(a*math.cos(q)+b*math.sin(q))*R*(1-.8*r)
    return grid(P, np.broadcast_to(np.array(colr, float), (4, 3, 3)).copy(), np.full((4, 3), .3), caps=False)
