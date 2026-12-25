"""Grows Rocky Mountain plants from scratch and photographs them with Cycles for the game's cards.
Trees (Engelmann spruce, quaking aspen) are taken from eight sides, once lit by the sun alone and once by the sky alone, so the game can
relight them for any hour. Small plants are taken once under an even white sky, which bakes their own shade into their colour.
blender -b --factory-startup -P forest.py -- <env.exr> <out dir> <jobs, comma separated> [samples]"""
import bpy, sys, os, math, time, numpy as np
from mathutils import Vector
A = sys.argv[sys.argv.index('--')+1:]; ENV, OUT, JOBS = A[0], A[1], A[2].split(','); SPP = int(A[3]) if len(A) > 3 else 24; T0 = time.time(); os.makedirs(OUT, exist_ok=True)
log = lambda *s: print(f'[{time.time()-T0:6.1f}s]', *s, flush=True)
TAU = 2*math.pi

# ---- geometry helpers: everything is collected into flat arrays (positions, quads, colour per face corner)
class Bag:
    def __init__(s): s.p, s.f, s.c, s.n = [], [], [], 0
    def add(s, P, F, C):  # P (n,3), F (m,4) local indices, C (n,3)
        s.p.append(P); s.f.append(F+s.n); s.c.append(C); s.n += len(P)
    def strips(s, base, d, side, L, w, col, tip=.15, bend=None, seg=1):
        """flat ribbons (needles, leaves, blades): base (n,3), direction d, width direction side, length L, width w, colour (n,3)"""
        n = len(base); t = np.linspace(0, 1, seg+1); rows = []
        for q in t:
            c = base+d*(L*q)[:, None]
            if bend is not None: c = c+bend*(q*q)[..., None]*L[:, None]
            ww = (w*(1-(1-tip)*q**1.5))[:, None]*.5; rows += [c-side*ww, c+side*ww]
        P = np.stack(rows, 1).reshape(-1, 3); k = np.arange(n)[:, None]*len(rows); F = np.concatenate([k+np.array([[j*2, j*2+1, j*2+3, j*2+2]]) for j in range(seg)], 0); s.add(P, F, np.repeat(col, len(rows), 0))
    def leaves(s, base, d, side, L, w, col, fold=.12):
        """six-cornered leaves, widest below the middle, folded a little along the rib"""
        up = np.cross(d, side); pts = [(0, 0, 0), (.30, .5, fold), (.68, .36, fold), (1, 0, 0), (.68, -.36, fold), (.30, -.5, fold)]
        P = np.stack([base+d*(L*a)[:, None]+side*(w*b)[:, None]+up*(w*c)[:, None] for a, b, c in pts], 1).reshape(-1, 3); k = np.arange(len(base))[:, None]*6; s.add(P, np.concatenate([k+np.array([[0, 1, 2, 3]]), k+np.array([[0, 3, 4, 5]])], 0), np.repeat(col, 6, 0))
    def tube(s, path, r, col, sides=6):
        path = np.asarray(path, float); n = len(path); r = np.broadcast_to(r, n); t = np.gradient(path, axis=0); t /= np.linalg.norm(t, axis=1, keepdims=True)+1e-9; ref = np.where(np.abs(t[:, 2:3]) > .9, [[1., 0, 0]], [[0., 0, 1.]]); u = np.cross(t, ref); u /= np.linalg.norm(u, axis=1, keepdims=True)+1e-9; v = np.cross(t, u)
        a = np.arange(sides)/sides*TAU; P = (path[:, None]+(np.cos(a)[None, :, None]*u[:, None]+np.sin(a)[None, :, None]*v[:, None])*r[:, None, None]).reshape(-1, 3); F = [[i*sides+j, i*sides+(j+1) % sides, (i+1)*sides+(j+1) % sides, (i+1)*sides+j] for i in range(n-1) for j in range(sides)]; col = np.asarray(col, float); s.add(P, np.array(F), col.reshape(-1, 3).copy() if col.ndim == 3 else np.broadcast_to(np.repeat(col, sides, 0) if col.ndim == 2 else col, (len(P), 3)).copy())
    def mesh(s, name, mat):
        P = np.concatenate(s.p).astype(np.float32); F = np.concatenate(s.f).astype(np.int32); C = np.concatenate(s.c).astype(np.float32); m = bpy.data.meshes.new(name); m.vertices.add(len(P)); m.vertices.foreach_set('co', P.ravel()); m.loops.add(F.size); m.loops.foreach_set('vertex_index', F.ravel()); m.polygons.add(len(F)); m.polygons.foreach_set('loop_start', np.arange(len(F), dtype=np.int32)*4); m.polygons.foreach_set('loop_total', np.full(len(F), 4, np.int32)); m.update(calc_edges=True)
        a = m.color_attributes.new('Col', 'FLOAT_COLOR', 'POINT'); a.data.foreach_set('color', np.concatenate([C, np.ones((len(C), 1), np.float32)], 1).ravel()); m.materials.append(mat); return m
unit = lambda v: v/(np.linalg.norm(v, axis=-1, keepdims=True)+1e-9)
def material(name, trans=0., rough=.6, spec=.25):
    m = bpy.data.materials.new(name); m.use_nodes = True; nt = m.node_tree; nt.nodes.clear(); N = lambda t: nt.nodes.new('ShaderNode'+t); c = N('VertexColor'); c.layer_name = 'Col'; b = N('BsdfPrincipled'); b.inputs['Roughness'].default_value = rough
    for k in ('Specular IOR Level', 'Specular'):
        if k in b.inputs: b.inputs[k].default_value = spec; break
    o = N('OutputMaterial'); nt.links.new(c.outputs[0], b.inputs['Base Color'])
    if trans:
        t, x = N('BsdfTranslucent'), N('MixShader'); x.inputs[0].default_value = trans; nt.links.new(c.outputs[0], t.inputs[0]); nt.links.new(b.outputs[0], x.inputs[1]); nt.links.new(t.outputs[0], x.inputs[2]); nt.links.new(x.outputs[0], o.inputs[0])
    else: nt.links.new(b.outputs[0], o.inputs[0])
    return m
link = lambda o: (bpy.context.scene.collection.objects.link(o), o)[1]

# ---- spruce
def spruce_branch(R, bare=0.):
    """one branch, 2 m long along +x, sprays to both sides, needles all round every twig"""
    b = Bag(); n = 24; t = np.linspace(0, 1, n); droop = R.uniform(.10, .26); path = np.stack([t*2, .06*np.sin(t*5+R.uniform(0, 6)), -droop*np.sin(t*2.6)+.10*t**3], 1); wood = np.array([.10, .072, .05]); b.tube(path, .016*(1-t*.85)+.002, wood, 5); seg = []
    at = lambda q: np.stack([np.interp(q, t, path[:, k]) for k in range(3)], -1); s = .06
    while s < .99:
        for sd in (-1, 1):
            if R.random() < bare: continue
            q = s+R.uniform(-.01, .01); L = (.62*(1-q)**.7*min(1, .25+q*3.2)+.07)*R.uniform(.7, 1.2); a = R.uniform(.75, 1.05); o = at(np.array(min(1, max(0, q)))); m = 7; u = np.linspace(0, 1, m); dr = R.uniform(.12, .42); P = np.stack([o[0]+math.cos(a)*L*u+.10*L*u*u, o[1]+sd*math.sin(a)*L*u, o[2]-dr*L*u*u+R.uniform(-.05, .05)*u], 1); seg.append(P); b.tube(P, .0035*(1-u*.6), wood*1.2, 3)
            for z in np.arange(.12, .95, .055/max(L, .1)):  # little twigs along the spray
                for sg in (-1, 1):
                    l = .15*(1-z)*L/.5*R.uniform(.6, 1.3)+.025; o2 = np.array([np.interp(z, u, P[:, k]) for k in range(3)]); e = a+sg*R.uniform(.6, .9); d = np.array([math.cos(e), sd*math.sin(e), -R.uniform(.05, .6)]); d /= np.linalg.norm(d); v = np.linspace(0, 1, 4)[:, None]; seg.append(o2+d*l*v+np.array([0, 0, -.25*l])*v*v)
        s += R.uniform(.012, .026)
    seg.append(path[n//5:]); B, D, K = [], [], []
    for P in seg:
        le = np.linalg.norm(np.diff(P, axis=0), axis=1); c = np.concatenate([[0], np.cumsum(le)]); k = max(5, int(c[-1]*620)); q = R.random(k)*c[-1]; o = np.stack([np.interp(q, c, P[:, i]) for i in range(3)], 1); d = unit(np.stack([np.interp(q, (c[:-1]+c[1:])/2, np.diff(P[:, i])/np.maximum(le, 1e-6)) if len(le) > 1 else np.full(k, (P[-1, i]-P[0, i])/c[-1]) for i in range(3)], 1)); B.append(o); D.append(d); K.append(q/c[-1])
    B, D, K = np.concatenate(B), np.concatenate(D), np.concatenate(K); r = unit(R.normal(size=(len(B), 3))); r = unit(r-D*(r*D).sum(1, keepdims=True)); r[:, 2] = np.abs(r[:, 2])*.7+r[:, 2]*.3; d = unit(r+D*.75); side = unit(np.cross(d, R.normal(size=(len(B), 3)))); g = R.random((len(B), 1)); col = np.array([[.030, .058, .036]])*(1-g)+np.array([[.062, .092, .052]])*g; col = col*(.75+.6*K[:, None]**2)
    b.strips(B, d, side, R.uniform(.012, .021, len(B)), np.full(len(B), .0030), col, .4); return b
def spruce(R, H, spread, lean=0.):
    leaf, bark = material('needle', 0, .5, .3), material('bark', 0, .9, .1); kinds = [spruce_branch(R).mesh(f'br{i}', leaf) for i in range(5)]+[spruce_branch(R, .82).mesh('dead', leaf)]; root = []
    n = 26; t = np.linspace(0, 1, n); tr = Bag(); base = .0125*H*(1-t)**.9+.008+.05*np.exp(-t*60); g = R.uniform(.75, 1.2, (n, 1)); tr.tube(np.stack([.004*H*np.sin(t*4)+lean*t*t, .004*H*np.cos(t*3)-.004*H, t*H], 1), base, np.array([[.15, .118, .092]])*g, 10); root.append(link(bpy.data.objects.new('trunk', tr.mesh('trunk', bark)))); z = .035*H; a0 = 0
    while z < H*.985:
        q = z/H; full = spread*H*(1-q)**.82*min(1, .72+q*2.2)+.10; k = int(R.integers(5, 8)) if q < .9 else 4
        for j in range(k+(2 if q < .8 else 0)):
            a = a0+TAU*j/k+R.uniform(-.35, .35); L = full*(R.uniform(.62, 1.18) if R.random() < .85 else R.uniform(.25, .6))*(.55 if j >= k else 1); m = kinds[int(R.integers(0, 5))] if q > .10 or R.random() < .55 else kinds[5]; o = link(bpy.data.objects.new('b', m)); pit = (-.20+.85*q**1.4)+R.uniform(-.13, .13); w = min(1.15, .45+L*.36)*R.uniform(.85, 1.15); o.rotation_euler = (R.uniform(-.25, .25), -pit, a); o.scale = (L/2, w*min(1, L/1.1+.25), w); o.location = (.004*H*math.sin(q*4)+lean*q*q, .004*H*math.cos(q*3)-.004*H, z+R.uniform(-.06, .06)); root.append(o)
        z += (.30-.13*q)*R.uniform(.7, 1.25)*(H/14)**.4; a0 += 2.4
    return root

# ---- aspen
def aspen(R, H, crown=.38, gold=.5, full=1.):
    leaf, bark = material('leaf', .52, .45, .3), material('white bark', 0, .85, .15); b, lv = Bag(), Bag(); n = 40; t = np.linspace(0, 1, n); wx, wy = R.uniform(-.035, .035, 2)*H; ph = R.uniform(0, 6, 4)
    path = np.stack([wx*t*t+.014*H*np.sin(t*4.4+ph[0])*t**.5+.004*H*np.sin(t*13+ph[2]), wy*t*t+.014*H*np.sin(t*3.7+ph[1])*t**.5+.004*H*np.sin(t*11+ph[3]), t*H*.97], 1); path[:, :2] -= path[0, :2]; r = .0072*H*(1-t)**.85+.004+.028*np.exp(-t*60); fine, sd = 260, 12; tf = np.linspace(0, 1, fine); pf = np.stack([np.interp(tf, t, path[:, k]) for k in range(3)], 1); white = np.array([.43, .42, .35]); c = np.tile(white, (fine, sd, 1))*R.uniform(.80, 1.05, (fine, 1, 1))*R.uniform(.93, 1.04, (fine, sd, 1)); dark = np.array([.050, .044, .038])
    for i in range(int(H*13)):  # scars of lost branches: eyes and short dark bars, never whole rings
        k, a, w = int(R.integers(0, fine-2)), int(R.integers(0, sd)), int(R.integers(1, 5)); f = R.uniform(.35, 1)
        for q in range(w): c[k, (a+q) % sd] = c[k, (a+q) % sd]*(1-f)+dark*f
        if w > 2 and R.random() < .45: c[k+1, (a+1) % sd] = dark*1.3
    c[:14] = c[:14]*np.linspace(.22, .9, 14)[:, None, None]; c = np.where(tf[:, None, None] > .72, c*[.72, .72, .58], c); b.tube(pf, np.interp(tf, t, r), c, sd); tips = []
    def limb(o, d, L, r0, lev):
        m = 9; u = np.linspace(0, 1, m); w = R.normal(size=3)*.12; d = unit(d); P = o+np.outer(u*L, d)+np.outer(u*u*L, w+np.array([0, 0, .16 if lev == 0 else -.05])); b.tube(P, r0*(1-u*.8)+.0012, np.array([.27, .26, .19]) if lev == 0 else np.array([.16, .13, .09]), 5 if lev == 0 else 3); at = lambda q: np.array([np.interp(q, u, P[:, k]) for k in range(3)])
        if lev < 2:
            for q in np.sort(R.uniform(.18, .97, int((13 if lev == 0 else 6)*min(1.4, .55+L*.45)))):
                e = unit(d*.75+unit(R.normal(size=3))*.85+np.array([0, 0, .12])); limb(at(q), e, L*(.50 if lev == 0 else .46)*(1.1-q*.55)*R.uniform(.7, 1.2), r0*.45, lev+1)
        for q in (R.uniform(.35, 1, 3) if lev else R.uniform(.6, 1, 2)): tips.append((at(q), d))
    z = crown
    while z < .97:
        q = (z-crown)/(1-crown); L = H*(.050+.125*math.sin(min(1, .16+q*.95)*math.pi)**.8)*R.uniform(.6, 1.2); a = R.uniform(0, TAU); el = R.uniform(.35, .85)+q*.35; limb(np.array([np.interp(z, t, path[:, k]) for k in range(3)]), np.array([math.cos(a)*math.cos(el), math.sin(a)*math.cos(el), math.sin(el)]), L, .0030*H*(1-q*.6), 0); z += (.0150 if q < .85 else .010)*R.uniform(.6, 1.3)*(10/H)**.5
    P = np.array([p for p, _ in tips]); k = max(1, int(round(46000*full/len(P)*(H/11)))); B = np.repeat(P, k, 0)+R.normal(size=(len(P)*k, 3))*np.array([.10, .10, .08])*(H/11)**.3; keep = np.repeat(R.random(len(P)) < min(1, .35+.65*full), k); B = B[keep]; m = len(B); nrm = unit(R.normal(size=(m, 3))*[1, 1, .7]); d = unit(np.cross(nrm, unit(R.normal(size=(m, 3))))+[0, 0, -.7]); side = unit(np.cross(d, nrm)); L = R.uniform(.024, .042, m)
    tone = np.repeat(R.normal(size=len(P))*.5, k)[keep]+R.normal(size=m)*.5+(gold-.5)*2; pal = np.array([[.36, .40, .045], [.66, .50, .035], [.80, .47, .022], [.70, .27, .018]]); x = np.clip(1.35+tone*.75, 0, 2.999); i = x.astype(int); f = (x-i)[:, None]; col = (pal[i]*(1-f)+pal[np.minimum(i+1, 3)]*f)*R.uniform(.72, 1.12, (m, 1)); lv.leaves(B, d, side, L, L*1.02, col)
    log('aspen leaves', m); return [link(bpy.data.objects.new('wood', b.mesh('wood', bark))), link(bpy.data.objects.new('leaves', lv.mesh('leaves', leaf)))]

# ---- small plants. all stand on the origin, sizes in metres
def bush(R, n, h, spread, leafL, leafW, cols, stem, leaves=26, start=.35, arch=.25, seeds=0, seedcol=(.42, .33, .18), sub=3, up=.6, trans=.3):
    b, lv = Bag(), Bag(); B, D, C = [], [], []
    for i in range(n):
        a = R.uniform(0, TAU); s = math.sqrt(R.random())*spread; H = h*R.uniform(.55, 1.05)*(1-.35*(s/max(spread, 1e-6))**2); m = 8; u = np.linspace(0, 1, m); o = np.array([R.normal()*.03, R.normal()*.03, 0]); P = np.stack([o[0]+math.cos(a)*s*(u**.8), o[1]+math.sin(a)*s*(u**.8), H*(u-arch*s/max(h, .01)*u*u)], 1)+np.cumsum(R.normal(size=(m, 3))*.010*h/m**.5, 0); b.tube(P, .0045*(h/.5)**.6*(1-u*.75), np.array(stem)*R.uniform(.7, 1.3), 4); S = [P]
        for j in range(sub):
            q = R.uniform(.3, .9); p0 = np.array([np.interp(q, u, P[:, k]) for k in range(3)]); d = unit(unit(P[-1]-P[0])*.8+R.normal(size=3)*.5+np.array([0, 0, .25])); l = H*(1-q*.6)*R.uniform(.25, .5); Q = p0+np.outer(u*l, d); b.tube(Q, .0022*(h/.5)**.6*(1-u*.6), np.array(stem)*R.uniform(.8, 1.4), 3); S.append(Q)
        for P in S:
            k = leaves; q = start+(1-start)*R.random(k); o = np.stack([np.interp(q, u, P[:, c]) for c in range(3)], 1); ax = unit(np.stack([np.interp(np.minimum(1, q+.05), u, P[:, c])-np.interp(np.maximum(0, q-.05), u, P[:, c]) for c in range(3)], 1)); r = unit(R.normal(size=(k, 3))); B.append(o); D.append(unit(ax*up+r*(1.05-up*.5))); f = R.random((k, 1)); cc = np.array(cols); i0 = R.integers(0, len(cc), k); C.append((cc[i0]*(1-f*.5)+cc[(i0+1) % len(cc)]*f*.5)*R.uniform(.75, 1.15, (k, 1)))
        for j in range(seeds):
            P = S[int(R.integers(0, len(S)))]; k = 14; o = P[-1]+R.normal(size=(k, 3))*[.007, .007, .022]*(h/.5)**.5; B.append(o); D.append(unit(R.normal(size=(k, 3))+[0, 0, .8])); C.append(np.array(seedcol)*R.uniform(.6, 1.2, (k, 1)))
    B, D, C = map(np.concatenate, (B, D, C)); m = len(B); side = unit(np.cross(D, R.normal(size=(m, 3)))); lv.leaves(B, D, side, leafL*R.uniform(.6, 1.2, m), leafW*R.uniform(.7, 1.2, m), C); return [link(bpy.data.objects.new('stems', b.mesh('stems', material('stem', 0, .8, .1)))), link(bpy.data.objects.new('leaves', lv.mesh('leaves', material('leaf', trans, .6, .2))))]
def tuft(R, n, h, spread, w, cols, bend=.5, foot=.05, stalks=0, head=None, trans=.35, lo=.45):
    """grass-like plants: blades from one foot, some with seed heads"""
    b = Bag(); a = R.uniform(0, TAU, n); o = np.stack([np.cos(a), np.sin(a), 0*a], 1)*(foot*np.sqrt(R.random(n)))[:, None]; s = R.random(n)**.8*spread; d = unit(np.stack([np.cos(a)*s, np.sin(a)*s, np.ones(n)], 1)+R.normal(size=(n, 3))*[.10, .10, 0]); L = h*R.uniform(lo, 1.05, n); bd = np.stack([np.cos(a), np.sin(a), -.45+0*a], 1)*(bend*R.random(n)**1.3)[:, None]; side = unit(np.cross(d, unit(R.normal(size=(n, 3))))); cc = np.array(cols); i = R.integers(0, len(cc), n); b.strips(o, d, side, L, np.full(n, w)*R.uniform(.7, 1.3, n), cc[i]*R.uniform(.7, 1.15, (n, 1)), .12, bd, 6)
    for k in range(stalks):
        a = R.uniform(0, TAU); s = R.random()*spread*.5; H = h*R.uniform(.95, 1.35); u = np.linspace(0, 1, 9); P = np.stack([math.cos(a)*s*H*u*u, math.sin(a)*s*H*u*u, H*u], 1)+[R.normal()*foot*.4, R.normal()*foot*.4, 0]; b.tube(P, .0016*(1-u*.4), np.array(head['stem']), 3); m = head['n']; top = P[-1]
        if head['kind'] == 'plume': q = R.random(m); B = np.stack([np.interp(1-q*head['len']/H, u, P[:, c]) for c in range(3)], 1); D = unit(R.normal(size=(m, 3))*.7+[0, 0, 1])
        elif head['kind'] == 'umbel': r = head['len']*np.sqrt(R.random(m)); t = R.uniform(0, TAU, m); B = top+np.stack([np.cos(t)*r, np.sin(t)*r, .25*head['len']-r*r/head['len']*.5+R.normal(size=m)*.004], 1); D = unit(R.normal(size=(m, 3))+[0, 0, 1.2])
        else: q = R.random(m); B = np.stack([np.interp(1-q*head['len']/H, u, P[:, c]) for c in range(3)], 1); t = R.uniform(0, TAU, m); D = unit(np.stack([np.cos(t), np.sin(t), .2+0*t], 1)); B = B+D*head.get('r', .009)
        b.leaves(B, D, unit(np.cross(D, R.normal(size=(m, 3)))), head['l']*R.uniform(.6, 1.2, m), head['w']*np.ones(m), np.array(head['col'])*R.uniform(.6, 1.2, (m, 1)))
    return [link(bpy.data.objects.new('tuft', b.mesh('tuft', material('blade', trans, .55, .2))))]
def merge(*l): return sum(l, [])
def scatter(R, make, n, box, z=0):
    out = []
    for i in range(n):
        for o in make(R): o.location = (R.uniform(-box[0], box[0]), R.uniform(-box[1], box[1]), z); o.rotation_euler = (0, 0, R.uniform(0, TAU)); s = R.uniform(.75, 1.2); o.scale = (s, s, s); out.append(o)
    return out
straw, pale, olive, green, rust = [.44, .33, .165], [.58, .48, .29], [.26, .25, .095], [.115, .165, .045], [.33, .17, .07]
PL = dict(  # name: (maker, height shown, width shown)
    sage=(lambda R: bush(R, 80, .50, .34, .020, .0055, [[.30, .335, .25], [.24, .285, .205], [.36, .38, .27]], [.15, .115, .085], 60, .30, .30, 2, (.36, .30, .17), 5, .75, .2), .62, .90),
    rabbit=(lambda R: bush(R, 90, .55, .30, .030, .0035, [[.40, .38, .17], [.32, .33, .14], [.50, .43, .20]], [.24, .20, .12], 34, .25, .18, 5, (.62, .47, .15), 4, .85, .3), .70, .90),
    willow=(lambda R: bush(R, 42, 2.3, 1.05, .085, .017, [[.55, .37, .05], [.42, .35, .06], [.60, .28, .04], [.30, .30, .06]], [.30, .15, .06], 60, .28, .22, 0, sub=8, up=.8, trans=.45), 2.6, 2.8),
    rose=(lambda R: bush(R, 46, .75, .42, .028, .018, [[.38, .10, .03], [.50, .20, .04], [.34, .22, .06]], [.17, .07, .045], 30, .3, .25, 2, (.50, .035, .02), 5, .5, .4), .86, 1.1),
    bunch=(lambda R: tuft(R, 420, .52, .62, .0036, [straw, pale, straw, olive, rust], .55, .055, 26, dict(kind='plume', n=40, len=.13, l=.012, w=.0028, stem=[.46, .36, .2], col=[.55, .44, .27])), .74, .90),
    sedge=(lambda R: tuft(R, 520, .62, .55, .0050, [green, olive, [.20, .23, .07], straw], .75, .10, 14, dict(kind='spike', n=60, len=.05, l=.010, w=.004, r=.004, stem=[.25, .26, .1], col=[.13, .075, .035])), .74, 1.0),
    reed=(lambda R: merge(tuft(R, 60, 1.35, .22, .012, [olive, straw, [.24, .27, .08], pale], .35, .16, 9, dict(kind='plume', n=60, len=.24, l=.016, w=.0035, stem=[.40, .33, .17], col=[.44, .33, .19]))), 1.75, .95),
    yarrow=(lambda R: merge(tuft(R, 40, .16, 1.1, .010, [olive, rust, green], .5, .06), tuft(R, 1, .55, .5, .003, [straw], .2, .10, 11, dict(kind='umbel', n=170, len=.034, l=.0075, w=.005, stem=[.26, .17, .09], col=[.27, .185, .10]))), .74, .62),
    dock=(lambda R: merge(tuft(R, 16, .24, 1.0, .034, [rust, [.30, .12, .04], olive], .5, .04), tuft(R, 1, .70, .35, .003, [rust], .2, .05, 5, dict(kind='plume', n=520, len=.40, l=.011, w=.008, stem=[.24, .10, .05], col=[.27, .095, .038]))), .98, .62),
    aster=(lambda R: merge(bush(R, 26, .34, .20, .024, .006, [olive, green, [.32, .28, .10]], [.17, .14, .07], 22, .1, .2, 0, sub=2, up=.7), tuft(R, 1, .33, .7, .003, [olive], .2, .10, 16, dict(kind='umbel', n=26, len=.014, l=.013, w=.004, stem=[.2, .2, .08], col=[.36, .25, .50]))), .48, .62),
    clover=(lambda R: scatter(R, lambda R: tuft(R, 60, .13, .9, .006, [[.10, .18, .040], [.13, .22, .05], [.17, .23, .06]], .6, .05), 26, (.42, .10)) + scatter(R, lambda R: bush(R, 12, .10, .07, .016, .013, [[.085, .17, .04], [.12, .21, .055]], [.12, .16, .06], 14, .55, .2, 0, sub=1, up=.2), 26, (.42, .10)), .24, 1.0),
    litter=(None, 1, 1))

def scene(samples, bounces=6):
    for c in (bpy.data.objects, bpy.data.meshes, bpy.data.materials, bpy.data.images, bpy.data.cameras, bpy.data.lights, bpy.data.worlds):
        for x in list(c): c.remove(x)
    sc = bpy.context.scene; sc.render.engine = 'CYCLES'; c = sc.cycles; c.device = 'CPU'; c.samples = samples; c.use_adaptive_sampling = False; c.use_denoising = True; c.denoiser = 'OPENIMAGEDENOISE'; c.max_bounces = bounces; c.diffuse_bounces = 3; c.glossy_bounces = 1; c.transmission_bounces = 5; c.sample_clamp_indirect = 4; c.pixel_filter_type = 'BLACKMAN_HARRIS'; c.filter_width = 1.2; sc.render.film_transparent = True; sc.render.use_persistent_data = True; sc.render.threads_mode = 'FIXED'; sc.render.threads = 6
    im = sc.render.image_settings; im.file_format = 'OPEN_EXR'; im.color_mode = 'RGBA'; im.color_depth = '16'; w = bpy.data.worlds.new('w'); sc.world = w; w.use_nodes = True; w.node_tree.nodes.clear(); return sc
def sky(sc, what):
    nt = sc.world.node_tree; nt.nodes.clear(); bg, o = nt.nodes.new('ShaderNodeBackground'), nt.nodes.new('ShaderNodeOutputWorld'); nt.links.new(bg.outputs[0], o.inputs[0])
    if what == 'sky': t = nt.nodes.new('ShaderNodeTexEnvironment'); t.image = bpy.data.images.load(ENV, check_existing=True); t.image.colorspace_settings.name = 'Linear Rec.709'; nt.links.new(t.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = 1.35
    elif what == 'white': bg.inputs[0].default_value = (1, 1, 1, 1); bg.inputs[1].default_value = 1
    else: bg.inputs[1].default_value = 0
    for l in [o for o in bpy.data.objects if o.type == 'LIGHT']: bpy.data.objects.remove(l)
    if what == 'sun':  # game (x, y, z) = Blender (x, -z, y)
        el, az = math.radians(13.0), math.atan2(.58031, .79889); d = Vector((math.cos(el)*math.cos(az), -math.cos(el)*math.sin(az), math.sin(el))); l = bpy.data.lights.new('sun', 'SUN'); l.energy = 6.2; l.color = (1, .84, .64); l.angle = math.radians(1.2); o = link(bpy.data.objects.new('sun', l)); o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = d.to_track_quat('Z', 'Y')
def camera(sc, W, H, res, a=0., top=False):
    c = link(bpy.data.objects.new('c', bpy.data.cameras.new('c'))); sc.camera = c; c.data.type = 'ORTHO'; c.data.ortho_scale = max(W, H); c.data.clip_end = 300; sc.render.resolution_x, sc.render.resolution_y = res; sc.render.resolution_percentage = 100
    if top: c.location = (0, 0, 50); c.rotation_euler = (0, 0, 0)
    else: c.location = (math.sin(a)*100, -math.cos(a)*100, H/2); c.rotation_euler = (math.pi/2, 0, a)
    return c
def shot(sc, f): sc.render.filepath = f'{OUT}/{f}'; bpy.ops.render.render(write_still=True); log('RENDERED', f)
TREES = dict(spruce0=(lambda R: spruce(R, 15.5, .135), 15.5, 3), spruce1=(lambda R: spruce(R, 12.5, .165, .3), 12.5, 8), spruce2=(lambda R: spruce(R, 8.5, .20), 8.5, 5), aspen0=(lambda R: aspen(R, 11.5, .36, .62), 11.9, 11), aspen1=(lambda R: aspen(R, 9.5, .42, .42, .72), 10.2, 23))
for j in JOBS:
    j, *only = j.split(':')
    if j in TREES:
        make, H, seed = TREES[j]; sc = scene(SPP); make(np.random.default_rng(seed)); log(j, 'grown', len(bpy.data.objects), 'objects'); H *= 1.015
        for what in ('sun', 'sky'):
            sky(sc, what); sc.cycles.samples = SPP if what == 'sun' else int(SPP*1.5)
            for k in ([int(v) for v in only[0]] if only else range(8)): c = camera(sc, H/2, H, (320, 640), TAU*k/8); shot(sc, f'{j}_{what}_{k}'); bpy.data.objects.remove(c)
    elif j in PL and PL[j][0]:
        make, h, w = PL[j]
        for v in range(2): sc = scene(SPP, 5); make(np.random.default_rng(100+v*17+len(j))); sky(sc, 'white'); s = 512/max(h, w); camera(sc, w, h, (round(w*s), round(h*s))); shot(sc, f'p_{j}_{v}')
    elif j == 'branch':  # what the climbable-close trees are built from: a spruce branch from above, aspen twigs from the side
        R = np.random.default_rng(5)
        for v in range(2): sc = scene(SPP); link(bpy.data.objects.new('b', spruce_branch(R).mesh('b', material('needle', 0, .5, .3)))); sky(sc, 'white'); c = camera(sc, 2.1, 1.05, (1024, 512), top=True); c.location.x = 1.02; shot(sc, f'p_branch_{v}')
        for v in range(3):
            sc = scene(SPP); R = np.random.default_rng(50+v); b, lv = Bag(), Bag(); pts = []
            for i in range(7):
                a = R.uniform(-.75, .75); L = R.uniform(.35, .85); u = np.linspace(0, 1, 8); P = np.stack([math.sin(a)*L*u, R.normal()*.12*u, .02+math.cos(a)*L*u-.10*u*u], 1); b.tube(P, .004*(1-u*.7)+.001, [.20, .17, .12], 4)
                for q in R.uniform(.25, 1, 16): pts.append([np.interp(q, u, P[:, k]) for k in range(3)])
            P = np.array(pts); k = 7; B = np.repeat(P, k, 0)+R.normal(size=(len(P)*k, 3))*.045; m = len(B); nr = unit(R.normal(size=(m, 3))+[0, -.8, 0]); d = unit(np.cross(nr, unit(R.normal(size=(m, 3))))+[0, 0, -.7]); pal = np.array([[.40, .42, .05], [.70, .50, .035], [.80, .46, .022], [.70, .28, .018]]); x = np.clip(1.3+R.normal(size=m)*.6, 0, 2.99); i = x.astype(int); f = (x-i)[:, None]; L = R.uniform(.032, .052, m); lv.leaves(B, d, unit(np.cross(d, nr)), L, L, (pal[i]*(1-f)+pal[np.minimum(i+1, 3)]*f)*R.uniform(.75, 1.1, (m, 1)))
            link(bpy.data.objects.new('w', b.mesh('w', material('w', 0, .8, .1)))); link(bpy.data.objects.new('l', lv.mesh('l', material('l', .45, .5, .2)))); sky(sc, 'white'); camera(sc, 1.05, 1.05, (512, 512)); shot(sc, f'p_twig_{v}')
log('ALLDONE')
