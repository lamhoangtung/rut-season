// Tools for modelling cars in plain Node. A body is a smooth surface given by formulas (side, top, front, rear, and how round the edges
// between them are). Panels are outlines laid on that surface, cut out with a gap round them and rolled edges, so reflections run
// unbroken over every shut line the way they do on a pressed steel body.
// Car space: x = its left, y = up, z = forward, metres. Everything on the left half is mirrored unless it is built `whole`.
export const clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  lerp = (a, b, t) => a + (b - a) * t,
  ss = (a, b, x) => ((x = clamp((x - a) / (b - a), 0, 1)), x * x * (3 - 2 * x));
const hyp = Math.hypot,
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  mad = (a, b, k) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  norm = a => {
    const l = hyp(...a) || 1;
    return [a[0] / l, a[1] / l, a[2] / l];
  };
export const V = { dot, sub, mad, cross, norm };

// what things are made of. The page has the same list (js/car-model.js) with colours, shine and how much dust they hold
export const MATS = [
  'paint',
  'paint2',
  'black',
  'chrome',
  'rubber',
  'alloy',
  'dark',
  'cloth',
  'skin',
  'shirt',
  'coat',
  'bowl',
  'plate',
  'rust',
  'wood',
  'hay',
  'canvas',
  'steel',
  'lens',
  'red',
  'amber',
  'white',
  'blue',
  'hair',
  'window',
  'privacy',
  'clear',
  'redglass',
  'amberglass',
  'smoke',
  'brass',
  'net',
];
const matId = n => {
  const i = MATS.indexOf(n);
  if (i < 0) throw Error('no material ' + n);
  return i;
};

// ---- curves
// a line through points [t, value, how much the corner is rounded, how far the stretch to the next point bulges], as a function of t
export function prof(P) {
  const T = [],
    Y = [],
    put = (t, y) => {
      if (T.length && t <= T[T.length - 1] + 1e-7) return;
      T.push(t);
      Y.push(y);
    },
    on = (i, s) => {
      const a = P[i],
        b = P[i + 1],
        dt = b[0] - a[0],
        dy = b[1] - a[1],
        l = hyp(dt, dy),
        q = (a[3] || 0) * 4 * s * (1 - s);
      return [a[0] + dt * s - (dy / l) * q, a[1] + dy * s + (dt / l) * q];
    };
  for (let i = 0; i < P.length - 1; i++) {
    const l = hyp(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]),
      r0 = i ? Math.min(P[i][2] ?? 0.02, l * 0.49) / l : 0,
      r1 = i < P.length - 2 ? Math.min(P[i + 1][2] ?? 0.02, l * 0.49) / l : 0;
    for (let k = 0; k <= 24; k++) put(...on(i, lerp(r0, 1 - r1, k / 24)));
    if (i < P.length - 2) {
      const l2 = hyp(P[i + 2][0] - P[i + 1][0], P[i + 2][1] - P[i + 1][1]),
        a = on(i, 1 - r1),
        b = on(i + 1, Math.min(P[i + 1][2] ?? 0.02, l2 * 0.49) / l2),
        c = P[i + 1];
      for (let k = 1; k < 28; k++) {
        const t = k / 28,
          u = 1 - t;
        put(a[0] * u * u + c[0] * 2 * u * t + b[0] * t * t, a[1] * u * u + c[1] * 2 * u * t + b[1] * t * t);
      }
    }
  }
  const n = T.length;
  return t => {
    let a = 0,
      b = n - 1;
    if (t <= T[0]) b = 1;
    else if (t >= T[n - 1]) a = n - 2;
    else
      while (b - a > 1) {
        const m = (a + b) >> 1;
        T[m] > t ? (b = m) : (a = m);
      }
    return Y[a] + ((Y[b] - Y[a]) * (t - T[a])) / (T[b] - T[a]);
  };
}
// rounds the corners of a closed outline
export function rnd(P, r = 0.03, n = 4) {
  const out = [],
    N = P.length;
  for (let i = 0; i < N; i++) {
    const p = P[i],
      a = P[(i + N - 1) % N],
      b = P[(i + 1) % N],
      R = p[2] ?? r,
      la = hyp(a[0] - p[0], a[1] - p[1]),
      lb = hyp(b[0] - p[0], b[1] - p[1]),
      k = Math.min(R, la * 0.48, lb * 0.48);
    if (k < 1e-4) {
      out.push([p[0], p[1]]);
      continue;
    }
    const s = [p[0] + ((a[0] - p[0]) / la) * k, p[1] + ((a[1] - p[1]) / la) * k],
      e = [p[0] + ((b[0] - p[0]) / lb) * k, p[1] + ((b[1] - p[1]) / lb) * k];
    for (let j = 0; j <= n; j++) {
      const t = j / n,
        u = 1 - t;
      out.push([s[0] * u * u + p[0] * 2 * u * t + e[0] * t * t, s[1] * u * u + p[1] * 2 * u * t + e[1] * t * t]);
    }
  }
  return out;
}
// a piece of a circle: centre, radius, from one angle to another (degrees), in any flat outline
export const arc = (cu, cv, r, a0, a1, n = 14) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const a = ((a0 + ((a1 - a0) * i) / n) * Math.PI) / 180;
    return [cu + r * Math.cos(a), cv + r * Math.sin(a)];
  });
const area = P => P.reduce((s, p, i) => s + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) / 2;
const inside = (P, u, v) => {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[i],
      [p, q] = P[j];
    if (b > v !== q > v && u < ((p - a) * (v - b)) / (q - b) + a) c = !c;
  }
  return c;
};
const away = (P, u, v) => {
  let m = 1e9;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [a, b] = P[j],
      [p, q] = P[i],
      x = p - a,
      y = q - b,
      t = clamp(((u - a) * x + (v - b) * y) / (x * x + y * y || 1e-12), 0, 1);
    m = Math.min(m, hyp(u - a - x * t, v - b - y * t));
  }
  return m;
};
export const resample = (P, step, open) => {
  const o = [];
  for (let i = 0; i < P.length - (open ? 1 : 0); i++) {
    const a = P[i],
      b = P[(i + 1) % P.length],
      n = Math.max(1, Math.ceil(hyp(b[0] - a[0], b[1] - a[1], (b[2] || 0) - (a[2] || 0)) / step - 1e-6));
    for (let k = 0; k < n; k++) o.push(a.map((q, j) => q + ((b[j] - q) * k) / n));
  }
  if (open) o.push(P[P.length - 1]);
  return o;
};
const tidy = P => P.filter((p, i) => hyp(p[0] - P[(i + P.length - 1) % P.length][0], p[1] - P[(i + P.length - 1) % P.length][1]) > 0.0008);
// moves a closed outline inwards (d > 0). Counter-clockwise outlines only
export function inset(P, d) {
  if (!d) return P.map(p => p.slice());
  const N = P.length;
  return P.map((p, i) => {
    const a = P[(i + N - 1) % N],
      b = P[(i + 1) % N],
      la = hyp(p[0] - a[0], p[1] - a[1]) || 1,
      lb = hyp(b[0] - p[0], b[1] - p[1]) || 1,
      n1 = [-(p[1] - a[1]) / la, (p[0] - a[0]) / la],
      n2 = [-(b[1] - p[1]) / lb, (b[0] - p[0]) / lb],
      m = [n1[0] + n2[0], n1[1] + n2[1]],
      q = m[0] * m[0] + m[1] * m[1],
      k = (2 * d) / Math.max(q, 0.9);
    return [p[0] + m[0] * k, p[1] + m[1] * k];
  });
}

// where the body falls away from the view, a gap of the same width in the flat outline is far wider on the body: those points go back
// towards the outline until the gap is as wide as asked for
function evenGap(S, pj, P, d) {
  if (!d) return P;
  const w = Math.abs(d),
    N = P.length;
  return P.map((p, i) => {
    const a = P[(i + N - 1) % N],
      b = P[(i + 1) % N],
      l = hyp(b[0] - a[0], b[1] - a[1]);
    if (l < 1e-6) return p;
    // outlines run counter-clockwise: outwards is to the right of the way along, and a hole's gap lies on its other side
    const s = Math.sign(d) / l,
      u = (b[1] - a[1]) * s,
      v = (a[0] - b[0]) * s,
      far = t => {
        const A = S.hit(pj.ray(p[0] + u * w * t, p[1] + v * w * t)),
          B = S.hit(pj.ray(p[0] + u * w, p[1] + v * w));
        return A && B ? Math.hypot(A[0] - B[0], A[1] - B[1], A[2] - B[2]) : 0;
      };
    if (far(0) < w * 1.15) return p;
    let lo = 0,
      hi = 1;
    for (let k = 0; k < 9; k++) far((lo + hi) / 2) > w ? (lo = (lo + hi) / 2) : (hi = (lo + hi) / 2);
    return [p[0] + u * w * lo, p[1] + v * w * lo];
  });
}

// ---- filling an outline with well-shaped triangles (Delaunay), including extra points
function delaunay(P) {
  const n = P.length,
    X = P.map((p, i) => p[0] + 2e-6 * Math.sin(i * 12.9898)),
    Y = P.map((p, i) => p[1] + 2e-6 * Math.sin(i * 78.233 + 1));
  X.push(-60, 60, 0);
  Y.push(-50, -50, 70);
  const circ = (a, b, c) => {
    const ax = X[a],
      ay = Y[a],
      bx = X[b] - ax,
      by = Y[b] - ay,
      cx = X[c] - ax,
      cy = Y[c] - ay,
      d = 2 * (bx * cy - by * cx),
      B = bx * bx + by * by,
      C = cx * cx + cy * cy,
      x = (cy * B - by * C) / d,
      y = (bx * C - cx * B) / d;
    return { a, b, c, x: x + ax, y: y + ay, r: x * x + y * y };
  };
  let T = [circ(n, n + 1, n + 2)];
  const order = [...Array(n).keys()].sort((a, b) => X[a] - X[b]),
    done = [];
  for (const i of order) {
    const edge = new Map(),
      keep = [];
    for (const t of T) {
      const dx = X[i] - t.x;
      if (dx > 0 && dx * dx > t.r) {
        done.push(t);
        continue;
      }
      if (dx * dx + (Y[i] - t.y) ** 2 < t.r)
        for (const [p, q] of [
          [t.a, t.b],
          [t.b, t.c],
          [t.c, t.a],
        ]) {
          const k = p < q ? p * 65536 + q : q * 65536 + p;
          edge.has(k) ? edge.set(k, null) : edge.set(k, [p, q]);
        }
      else keep.push(t);
    }
    for (const e of edge.values()) if (e) keep.push(circ(e[0], e[1], i));
    T = keep;
  }
  return [...done, ...T].filter(t => t.a < n && t.b < n && t.c < n).map(t => [t.a, t.b, t.c]);
}
export function fill(loops, extra = []) {
  // loops: outer first, then holes. Splits boundary edges until the triangulation contains all of them. Returns { pts, tris, loops }
  let L = loops.map(l => l.map(p => p.slice(0, 2)));
  for (let round = 0; round < 7; round++) {
    const pts = L.flat(),
      tris = delaunay([...pts, ...extra]),
      all = [...pts, ...extra],
      has = new Set();
    for (const t of tris) for (let k = 0; k < 3; k++) has.add(t[k] * 65536 + t[(k + 1) % 3]).add(t[(k + 1) % 3] * 65536 + t[k]);
    let at = 0,
      bad = 0;
    const next = L.map(l => {
      const o = [];
      l.forEach((p, i) => {
        const j = (i + 1) % l.length;
        o.push(p);
        if (!has.has((at + i) * 65536 + at + j)) {
          bad++;
          o.push([(p[0] + l[j][0]) / 2, (p[1] + l[j][1]) / 2]);
        }
      });
      at += l.length;
      return o;
    });
    if (bad && round < 6) {
      L = next;
      continue;
    }
    const good = tris.filter(([a, b, c]) => {
      const u = (all[a][0] + all[b][0] + all[c][0]) / 3,
        v = (all[a][1] + all[b][1] + all[c][1]) / 3,
        q = Math.abs((all[b][0] - all[a][0]) * (all[c][1] - all[a][1]) - (all[c][0] - all[a][0]) * (all[b][1] - all[a][1]));
      return q > 1e-8 && L.every((l, i) => inside(l, u, v) === !i);
    });
    return { pts: all, tris: good, loops: L };
  }
}

// ---- the body as a formula
const round = (a, b, r) => (r > 0 ? Math.min(Math.max(a, b), -r) + hyp(Math.max(a + r, 0), Math.max(b + r, 0)) : Math.max(a, b));
const call = (f, ...a) => (typeof f === 'function' ? f(...a) : f);
// s: hw(y, z) half width, top(z, x) height, zf(y, x) front end, zr(y, x) rear end, rT / rF / rR how round the edges between them are
export function skin(s) {
  const E = 0.003,
    G = (v, a, b) => v / Math.sqrt(1 + a * a + b * b);
  const F = (X, y, z) => {
    const x = Math.abs(X),
      w = s.hw(y, z),
      t = s.top(z, x);
    let d = round(
      G(x - w, (s.hw(y + E, z) - w) / E, (s.hw(y, z + E) - w) / E),
      G(y - t, (s.top(z + E, x) - t) / E, (s.top(z, x + E) - t) / E),
      call(s.rT, z, y),
    );
    if (s.zf) {
      const f = s.zf(y, x);
      d = round(d, G(z - f, (s.zf(y + E, x) - f) / E, (s.zf(y, x + E) - f) / E), call(s.rF, y, z));
    }
    if (s.zr) {
      const f = s.zr(y, x);
      d = round(d, G(f - z, (s.zr(y + E, x) - f) / E, (s.zr(y, x + E) - f) / E), call(s.rR, y, z));
    }
    return s.more ? s.more(d, x, y, z) : d;
  };
  const N = p => {
    const h = 0.002;
    return norm([
      F(p[0] + h, p[1], p[2]) - F(p[0] - h, p[1], p[2]),
      F(p[0], p[1] + h, p[2]) - F(p[0], p[1] - h, p[2]),
      F(p[0], p[1], p[2] + h) - F(p[0], p[1], p[2] - h),
    ]);
  };
  // where a ray from inside leaves the body for the last time
  const hit = q => {
    const o = [q[0], q[1], q[2]],
      d = [q[3], q[4], q[5]];
    let t = 3.4,
      last = t;
    for (let i = 0; i < 400; i++) {
      const f = F(o[0] + d[0] * t, o[1] + d[1] * t, o[2] + d[2] * t);
      if (f < 2e-5) break;
      last = t;
      t -= Math.max(f * 0.72, 4e-5);
      if (t < -0.4) return null;
    }
    let a = t,
      b = last;
    for (let i = 0; i < 18; i++) {
      const m = (a + b) / 2;
      F(o[0] + d[0] * m, o[1] + d[1] * m, o[2] + d[2] * m) < 0 ? (a = m) : (b = m);
    }
    return mad(o, d, a);
  };
  return { F, N, hit };
}

// ---- ways to lay a flat outline on the body. ray(u, v) → origin and direction, inv(point) → u, v
const H = Math.PI / 2;
export const sideP = { ray: (z, y) => [0, y, z, 1, 0, 0], inv: p => [p[2], p[1]] },
  topP = { ray: (x, z) => [x, 0, z, 0, 1, 0], inv: p => [p[0], p[2]] },
  frontP = (z0 = 0) => ({ ray: (x, y) => [x, y, z0, 0, 0, 1], inv: p => [p[0], p[1]] }),
  rearP = (z0 = 0) => ({ ray: (x, y) => [x, y, z0, 0, 0, -1], inv: p => [p[0], p[1]] }),
  // up the side and over the shoulder to the top: u = z, v = height, then the way round the edge
  overP = (xc, yc, R = 0.1) => ({
    ray(z, v) {
      const x = call(xc, z),
        y = call(yc, z);
      if (v <= y) return [0, v, z, 1, 0, 0];
      const a = (v - y) / R;
      return a < H ? [x, y, z, Math.cos(a), Math.sin(a), 0] : [x - (v - y - R * H), y, z, 0, 1, 0];
    },
    inv(p) {
      const x = call(xc, p[2]),
        y = call(yc, p[2]);
      if (p[1] <= y) return [p[2], p[1]];
      return [p[2], p[0] >= x ? y + R * Math.atan2(p[1] - y, p[0] - x) : y + R * H + x - p[0]];
    },
  }),
  // round the nose (dir 1) or the tail (dir -1): u = the way from the middle line along the bumper to the side, v = height
  wrapP = (xc, zc, R, dir = 1) => ({
    ray(a, y) {
      const s = a < 0 ? -1 : 1,
        q = Math.abs(a);
      if (q <= xc) return [a, y, zc, 0, 0, dir];
      const t = (q - xc) / R;
      return t < H ? [s * xc, y, zc, s * Math.sin(t), 0, dir * Math.cos(t)] : [0, y, zc - dir * (q - xc - R * H), s, 0, 0];
    },
    inv(p) {
      const s = p[0] < 0 ? -1 : 1,
        x = Math.abs(p[0]),
        z = (p[2] - zc) * dir;
      return [s * (z <= 0 ? xc + R * H - z : x <= xc ? x : xc + R * Math.atan2(x - xc, z)), p[1]];
    },
    at: z => xc + R * H + (zc - z) * dir, // the place along the bumper that lies at this z on the side
  });
// puts a flat line on the body, and takes a line on the body into another flat view
export const lift = (S, pj, pts, step = 0.04) =>
  resample(pts, step, true)
    .map(p => S.hit(pj.ray(p[0], p[1])))
    .filter(Boolean);
export const into = (pj, P3) => P3.map(p => pj.inv(p));

// ---- the mesh
export class Maker {
  constructor(lod = 0) {
    this.lod = lod;
    this.sets = {}; // 'half' | 'whole' × 'body' | 'glass'
    this.side = 'half';
    this.part = 0;
    this.lamp = 0;
    this.off = [0, 0, 0];
  }
  // builds what f makes once, across the middle, instead of on the left and mirrored
  whole(f) {
    const s = this.side;
    this.side = 'whole';
    f();
    this.side = s;
  }
  // everything made in f belongs to a part that can be hidden, broken or turned on its own
  as(part, f) {
    const p = this.part;
    this.part = part;
    f();
    this.part = p;
  }
  lit(lamp, f) {
    const p = this.lamp;
    this.lamp = lamp;
    f();
    this.lamp = p;
  }
  fine(f) {
    if (!this.lod) f();
  }
  // everything made in f is put somewhere else: move(point, way it faces) gives both back
  moved(move, f) {
    const p = this.move;
    this.move = p ? (q, m) => p(...move(q, m)) : move;
    f();
    this.move = p;
  }
  add(p, n, t, o) {
    const mat = matId(o.mat),
      glass = mat >= matId('window') && mat <= matId('smoke'),
      S = (this.sets[this.side + (glass ? 'Glass' : 'Body')] ??= { p: [], n: [], k: [], t: [] }),
      at = S.p.length / 3,
      f = o.move;
    for (let i = 0; i < p.length; i += 3) {
      let q = [p[i], p[i + 1], p[i + 2]],
        m = [n[i], n[i + 1], n[i + 2]];
      if (f) [q, m] = f(q, m);
      if (this.move) [q, m] = this.move(q, m);
      if (!q.every(isFinite) || !m.every(isFinite)) throw Error('broken point in ' + o.mat);
      S.p.push(...q);
      S.n.push(...m);
      S.k.push(mat, 255, o.part ?? this.part, o.lamp ?? this.lamp);
    }
    for (const i of t) S.t.push(i + at);
    if (o.both) for (let i = 0; i < t.length; i += 3) S.t.push(t[i] + at, t[i + 2] + at, t[i + 1] + at);
  }

  // an outline on the body as a pressed panel. o: { mat, holes, gap, bev, thick, off, cell, lines (extra rows of points where the
  // surface has a crease), flat (no edge), back (a dark sheet behind it), both }
  panel(S, pj, outline, o) {
    const lod = this.lod,
      gap = o.gap ?? 0.0022,
      bev = lod ? 0 : (o.bev ?? 0.004),
      thick = o.thick ?? 0.016,
      off = o.off ?? 0,
      cell = (o.cell ?? 0.13) * (lod ? 2.4 : 1),
      step = (o.step ?? Math.min(cell * 0.6, 0.07)) * (lod ? 2.2 : 1),
      ccw = P => (area(P) < 0 ? P.slice().reverse() : P),
      lines = [outline, ...(o.holes || [])].map(P => tidy(ccw(P))),
      simple = lod ? lines.map(P => thin(P, 0.012)) : lines,
      // outer edge inwards, holes outwards
      loops = simple.map((P, i) => {
        const d = i ? -(lod ? 0 : gap) - bev : (lod ? 0 : gap) + bev;
        return evenGap(S, pj, resample(inset(P, d), step), d);
      }),
      extra = [],
      [u0, v0, u1, v1] = loops[0].reduce((b, p) => [Math.min(b[0], p[0]), Math.min(b[1], p[1]), Math.max(b[2], p[0]), Math.max(b[3], p[1])], [9, 9, -9, -9]),
      ok = (u, v, d) => loops.every((l, i) => inside(l, u, v) === !i && away(l, u, v) > d);
    for (const L of o.lines || [])
      for (const e of L.at || [-0.03, -0.008, 0.008, 0.03])
        for (const p of resample(
          L.pts.map(q => [q[0] + (L.du || 0) * e, q[1] + (L.dv ?? 1) * e]),
          cell * 0.8,
          true,
        ))
          if (ok(p[0], p[1], 0.006)) extra.push(p);
    const nu = Math.max(1, Math.round((u1 - u0) / cell)),
      nv = Math.max(1, Math.round((v1 - v0) / cell)),
      marked = extra.length;
    for (let j = 0; j < nv; j++)
      for (let i = 0; i < nu; i++) {
        const u = u0 + ((i + 0.5 + (j & 1 ? 0.25 : -0.25)) * (u1 - u0)) / nu,
          v = v0 + ((j + 0.5) * (v1 - v0)) / nv;
        if (!ok(u, v, cell * 0.38)) continue;
        let free = true;
        for (let q = 0; q < marked && free; q++) free = hyp(extra[q][0] - u, extra[q][1] - v) > cell * 0.42;
        if (free) extra.push([u, v]);
      }
    if (loops.some(l => l.some(p => !(p[0] + p[1] < 99)))) throw Error(`a ${o.mat} panel has a corner that is not a number`);
    let R = fill(loops, extra);
    // a wide triangle over a bend cuts the corner: another point in the middle of each one that strays from the body.
    // What lies on top of the paint has to follow closer, or the paint shows through
    const stray = off > 0.004 ? 0.002 : 0.005;
    for (let turn = 0; turn < 4 && !lod; turn++) {
      const at = R.pts.map(q => S.hit(pj.ray(q[0], q[1]))),
        more = R.tris
          .filter(t => t.every(i => at[i]) && Math.abs(S.F(...[0, 1, 2].map(k => t.reduce((s, i) => s + at[i][k], 0) / 3))) > stray)
          .map(t => [0, 1].map(k => t.reduce((s, i) => s + R.pts[i][k], 0) / 3))
          .filter(p => ok(p[0], p[1], 0.012));
      if (!more.length) break;
      extra.push(...more);
      R = fill(loops, extra);
    }
    const full = R.tris.reduce((s, t) => s + Math.abs(area(t.map(i => R.pts[i]))), 0),
      want = loops.reduce((s, l, i) => s + (i ? -1 : 1) * Math.abs(area(l)), 0);
    if (Math.abs(full - want) > 0.004)
      console.warn(`a ${o.mat} panel is ${((full - want) * 1e4).toFixed(0)} cm2 off near ${loops[0][0].map(x => x.toFixed(2))}`);
    const P = [],
      N = [],
      T = [],
      ps = R.pts.map(q => S.hit(pj.ray(q[0], q[1]))),
      lost = ps.filter(q => !q).length;
    if (lost) throw Error(`${lost} points of a ${o.mat} panel miss the body near ${JSON.stringify(R.pts[ps.findIndex(q => !q)].map(x => +x.toFixed(3)))}`);
    const ns = ps.map(q => S.N(q)),
      lay = (i, w) => mad(ps[i], ns[i], w + (o.lift ? o.lift(R.pts[i][0], R.pts[i][1]) : 0));
    ps.forEach((q, i) => {
      P.push(...lay(i, off));
      N.push(...ns[i]);
    });
    // which way round
    // decided for the whole sheet from the flat view: at a sharp edge a single point's normal may look the other way
    let turn = 0;
    const flat = ([a, b, c]) => area([R.pts[a], R.pts[b], R.pts[c]]) > 0;
    for (const t of R.tris) turn += (flat(t) ? 1 : -1) * dot(cross(sub(ps[t[1]], ps[t[0]]), sub(ps[t[2]], ps[t[0]])), ns[t[0]]);
    for (const t of R.tris) flat(t) === turn > 0 ? T.push(t[0], t[1], t[2]) : T.push(t[0], t[2], t[1]);
    if (!o.flat && !lod) {
      // rolled edge and the sheet's thickness
      let at = 0;
      R.loops.forEach((l, li) => {
        const n = l.length,
          out = l.map((_, i) => {
            const a = ps[at + ((i + n - 1) % n)],
              b = ps[at + ((i + 1) % n)],
              e = norm(cross(sub(b, a), ns[at + i])),
              mid = l[i],
              nx = l[(i + 1) % n],
              pv = l[(i + n - 1) % n],
              // the side of the line that is away from the panel, in the flat view
              ou = nx[1] - pv[1],
              ov = -(nx[0] - pv[0]),
              s = li ? -1 : 1,
              q = S.hit(pj.ray(mid[0] + s * ou * 1e-3, mid[1] + s * ov * 1e-3)) || mad(ps[at + i], e, 1e-3);
            return dot(sub(q, ps[at + i]), e) < 0 ? [-e[0], -e[1], -e[2]] : e;
          }),
          base = P.length / 3,
          rings = [
            [0.72 * bev, -0.28 * bev, 0.7],
            [bev, -bev, 0],
            [bev, -thick, 0],
          ];
        for (const [a, w, q] of rings)
          for (let i = 0; i < n; i++) {
            const p = mad(lay(at + i, off + w), out[i], a);
            P.push(...p);
            N.push(...norm(mad([out[i][0], out[i][1], out[i][2]], ns[at + i], q)));
          }
        const id = (r, i) => (r < 0 ? at + (i % n) : base + r * n + (i % n));
        for (let r = -1; r < 2; r++)
          for (let i = 0; i < n; i++) {
            const a = id(r, i),
              b = id(r, i + 1),
              c = id(r + 1, i),
              d = id(r + 1, i + 1),
              A = P.slice(a * 3, a * 3 + 3),
              g = cross(sub(P.slice(b * 3, b * 3 + 3), A), sub(P.slice(c * 3, c * 3 + 3), A));
            dot(g, N.slice(c * 3, c * 3 + 3)) + dot(g, N.slice(a * 3, a * 3 + 3)) > 0 ? T.push(a, b, d, a, d, c) : T.push(a, d, b, a, c, d);
          }
        at += n;
      });
    }
    this.add(P, N, T, o);
    if (o.back && !lod) {
      const grow = simple.map((L, i) => resample(inset(L, i ? 0.007 : -0.007), 0.14)),
        inner = [];
      for (let u = u0 + 0.11; u < u1; u += 0.22)
        for (let v = v0 + 0.11; v < v1; v += 0.22) if (grow.every((l, i) => inside(l, u, v) === !i && away(l, u, v) > 0.07)) inner.push([u, v]);
      const B = fill(grow, inner),
        rim = B.pts.length - inner.length,
        bp = [],
        bn = [],
        bt = [];
      const q = B.pts.map(p => S.hit(pj.ray(p[0], p[1])));
      if (q.every(Boolean)) {
        q.forEach((p, i) => {
          const n = S.N(p);
          // sunk in the middle: it is coarse, and must not come through where the sheet bends inwards
          bp.push(...mad(p, n, off - thick - (i < rim ? 0 : 0.03)));
          bn.push(...n);
        });
        // where the skin is hollow a wide triangle would come through it: better none there
        const out = t =>
          [
            [1, 1, 1],
            [1, 1, 0],
            [0, 1, 1],
            [1, 0, 1],
            [4, 1, 1],
            [1, 4, 1],
            [1, 1, 4],
          ].some(w => {
            const at = k => (bp[t[0] * 3 + k] * w[0] + bp[t[1] * 3 + k] * w[1] + bp[t[2] * 3 + k] * w[2]) / (w[0] + w[1] + w[2]);
            return S.F(at(0), at(1), at(2)) > 0.004 - thick;
          });
        for (const [a, b, c] of B.tris.filter(t => !out(t))) dot(cross(sub(q[b], q[a]), sub(q[c], q[a])), S.N(q[a])) > 0 ? bt.push(a, b, c) : bt.push(a, c, b);
        this.add(bp, bn, bt, { mat: o.back === true ? 'dark' : o.back, both: false });
        // the same sheet seen from inside the car
        this.add(
          bp,
          bn.map(x => -x),
          bt.map((_, i) => bt[i - (i % 3) + [0, 2, 1][i % 3]]),
          { mat: 'dark' },
        );
      }
    }
  }
  // a strip along a line on the body: seals, mouldings, chrome. o: { w, h, mat, closed, off }
  strip(S, pj, path, o) {
    const pts = resample(this.lod ? thin(path, 0.012, !o.closed) : path, (o.step ?? 0.06) * (this.lod ? 2.2 : 1), !o.closed),
      c = pts.map(p => S.hit(pj.ray(p[0], p[1]))),
      keep = c.map((q, i) => q && i).filter(i => i !== null && i !== false),
      q = keep.map(i => c[i]);
    this.band(
      q,
      q.map(p => S.N(p)),
      o,
    );
  }
  band(q, ns, o) {
    const n = q.length,
      P = [],
      N = [],
      T = [],
      { w = 0.01, h = 0.004, off = 0, closed } = o,
      b = Math.min(w * 0.3, 0.004),
      lod = this.lod;
    if (n < 2) return;
    const shape = lod
      ? [
          [-w / 2, h, 0],
          [w / 2, h, 0],
        ]
      : [
          [-w / 2, -0.004, -1],
          [-w / 2 + b * 0.3, h * 0.7, -0.75],
          [-w / 2 + b, h, -0.15],
          [w / 2 - b, h, 0.15],
          [w / 2 - b * 0.3, h * 0.7, 0.75],
          [w / 2, -0.004, 1],
        ];
    for (let i = 0; i < n; i++) {
      const a = q[closed ? (i + n - 1) % n : Math.max(0, i - 1)],
        e = q[closed ? (i + 1) % n : Math.min(n - 1, i + 1)],
        t = norm(sub(e, a)),
        s = norm(cross(t, ns[i]));
      for (const [x, y, k] of shape) {
        P.push(...mad(mad(q[i], s, x), ns[i], y + off));
        N.push(
          ...norm(
            mad(
              ns[i].map(v => v * (1 - Math.abs(k))),
              s,
              k,
            ),
          ),
        );
      }
    }
    const m = shape.length;
    for (let i = 0; i < (closed ? n : n - 1); i++)
      for (let k = 0; k < m - 1; k++) {
        const a = i * m + k,
          d = ((i + 1) % n) * m + k;
        T.push(a, d, a + 1, a + 1, d, d + 1);
      }
    // outward
    const A = P.slice(0, 3),
      g = cross(sub(P.slice(m * 3, m * 3 + 3), A), sub(P.slice(3, 6), A)),
      mid = Math.floor(m / 2) * 3;
    if (dot(g, N.slice(0, 3)) + dot(g, N.slice(mid, mid + 3)) < 0) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
    this.add(P, N, T, o);
  }
  // a rod or pipe through points in space
  tube(pts, r, o = {}) {
    const n = this.lod ? Math.max(4, Math.round((o.n ?? 8) / 2)) : (o.n ?? 8),
      P = [],
      N = [],
      T = [],
      m = pts.length;
    let u = null;
    pts.forEach((p, i) => {
      const t = norm(sub(pts[Math.min(m - 1, i + 1)], pts[Math.max(0, i - 1)]));
      if (!u) u = norm(cross(t, Math.abs(t[1]) > 0.8 ? [1, 0, 0] : [0, 1, 0]));
      u = norm(mad(u, t, -dot(u, t)));
      const w = cross(t, u),
        R = Array.isArray(r) ? r[i] : r;
      for (let k = 0; k < n; k++) {
        const a = (2 * Math.PI * k) / n,
          d = mad(
            u.map(x => x * Math.cos(a)),
            w,
            Math.sin(a) * (o.flat ?? 1),
          );
        P.push(...mad(p, d, R));
        N.push(...norm(d));
      }
    });
    const loop = o.closed ? m : m - 1;
    for (let i = 0; i < loop; i++)
      for (let k = 0; k < n; k++) {
        const a = i * n + k,
          b = i * n + ((k + 1) % n),
          c = ((i + 1) % m) * n + k,
          d = ((i + 1) % m) * n + ((k + 1) % n);
        T.push(a, b, d, a, d, c);
      }
    if (!o.closed && o.caps !== false)
      for (const [i, s] of [
        [0, -1],
        [m - 1, 1],
      ]) {
        const t = norm(sub(pts[Math.min(m - 1, i + 1)], pts[Math.max(0, i - 1)])),
          at = P.length / 3;
        P.push(...pts[i]);
        N.push(...t.map(x => x * s));
        for (let k = 0; k < n; k++) {
          P.push(...P.slice((i * n + k) * 3, (i * n + k) * 3 + 3));
          N.push(...t.map(x => x * s));
        }
        for (let k = 0; k < n; k++) s > 0 ? T.push(at, at + 1 + k, at + 1 + ((k + 1) % n)) : T.push(at, at + 1 + ((k + 1) % n), at + 1 + k);
      }
    // the frame may turn either way: make sure it faces out
    const g = cross(sub(P.slice(3, 6), P.slice(0, 3)), sub(P.slice(n * 3, n * 3 + 3), P.slice(0, 3)));
    if (dot(g, N.slice(0, 3)) < 0) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
    this.add(P, N, T, { mat: 'black', ...o });
  }
  // a box with broken edges. c centre, s size, b width of the edge. o: { rot: [x, y, z] rad, warp(p) }
  box(c, s, b = 0.01, o = {}) {
    if (this.lod && o.fine) return;
    const h = s.map(x => x / 2),
      e = Math.min(b, ...h.map(x => x * 0.9)),
      P = [],
      N = [],
      T = [],
      R = euler(o.rot || [0, 0, 0]),
      put = (p, n) => {
        if (o.warp) p = o.warp(p);
        P.push(...mad(mul(R, p), c, 1));
        N.push(...mul(R, n));
        return P.length / 3 - 1;
      },
      id = {};
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) {
          const k = `${x}${y}${z}`;
          id[k] = [
            put([x * h[0], y * (h[1] - e), z * (h[2] - e)], [x, 0, 0]),
            put([x * (h[0] - e), y * h[1], z * (h[2] - e)], [0, y, 0]),
            put([x * (h[0] - e), y * (h[1] - e), z * h[2]], [0, 0, z]),
          ];
        }
    const quad = (a, b, c, d, out) => {
        const g = cross([b, a].map(i => P.slice(i * 3, i * 3 + 3)).reduce(sub), [c, a].map(i => P.slice(i * 3, i * 3 + 3)).reduce(sub));
        dot(g, mul(R, out)) > 0 ? T.push(a, b, c, a, c, d) : T.push(a, c, b, a, d, c);
      },
      at = (q, i) => id[q.join('')][i];
    for (let i = 0; i < 3; i++)
      for (const s1 of [-1, 1]) {
        const j = (i + 1) % 3,
          k = (i + 2) % 3,
          q = (a, b) => {
            const v = [0, 0, 0];
            v[i] = s1;
            v[j] = a;
            v[k] = b;
            return v;
          },
          out = q(0, 0);
        quad(at(q(-1, -1), i), at(q(1, -1), i), at(q(1, 1), i), at(q(-1, 1), i), out);
        for (const s2 of [-1, 1]) {
          const a = q(s2, -1),
            d = q(s2, 1),
            o2 = q(s2, 0);
          quad(at(a, i), at(d, i), at(d, j), at(a, j), o2);
        }
      }
    if (!this.lod)
      for (const [k, v] of Object.entries(id)) {
        const d = k.match(/-?1/g).map(Number),
          g = cross(
            sub(P.slice(v[1] * 3, v[1] * 3 + 3), P.slice(v[0] * 3, v[0] * 3 + 3)),
            sub(P.slice(v[2] * 3, v[2] * 3 + 3), P.slice(v[0] * 3, v[0] * 3 + 3)),
          );
        dot(g, mul(R, d)) > 0 ? T.push(v[0], v[1], v[2]) : T.push(v[0], v[2], v[1]);
      }
    this.add(P, N, T, { mat: 'black', ...o });
  }
  // a profile [radius, along the axle] turned round an axis through c. o: { n, axis, from, to (degrees) }
  lathe(prf, c, o = {}) {
    const lod = this.lod,
      full = o.from === undefined,
      n = Math.max(6, Math.round((o.n ?? 28) / (lod ? 2.2 : 1))),
      ax = norm(o.axis || [1, 0, 0]),
      u = norm(cross(ax, Math.abs(ax[1]) > 0.8 ? [0, 0, 1] : [0, 1, 0])),
      w = cross(ax, u),
      P = [],
      N = [],
      T = [],
      Q = lod ? thin(prf, 0.006, true) : prf,
      a0 = ((o.from ?? 0) * Math.PI) / 180,
      a1 = ((o.to ?? 360) * Math.PI) / 180,
      seg = [];
    for (let i = 0; i < Q.length - 1; i++) {
      const d = [Q[i + 1][0] - Q[i][0], Q[i + 1][1] - Q[i][1]],
        l = hyp(...d) || 1;
      seg.push([d[1] / l, -d[0] / l]);
    }
    // corners sharper than this stay sharp
    const lim = Math.cos(((o.crease ?? 38) * Math.PI) / 180),
      ring = (r, x, nr, nx) => {
        const at = P.length / 3;
        for (let k = 0; k <= n; k++) {
          const a = a0 + ((a1 - a0) * k) / n,
            d = mad(
              u.map(v => v * Math.cos(a)),
              w,
              Math.sin(a),
            );
          P.push(...mad(mad(c, ax, x), d, r));
          N.push(
            ...norm(
              mad(
                ax.map(v => v * nx),
                d,
                nr,
              ),
            ),
          );
        }
        return at;
      };
    let prev = null;
    for (let i = 0; i < seg.length; i++) {
      const s = seg[i],
        a = seg[i - 1],
        b = seg[i + 1],
        soft = q => q && q[0] * s[0] + q[1] * s[1] > lim,
        n0 = soft(a) ? norm([a[0] + s[0], a[1] + s[1], 0]) : s,
        n1 = soft(b) ? norm([b[0] + s[0], b[1] + s[1], 0]) : s,
        r0 = soft(a) && prev !== null ? prev : ring(...Q[i], n0[0], n0[1]),
        r1 = ring(...Q[i + 1], n1[0], n1[1]);
      for (let k = 0; k < n; k++) {
        if (Q[i][0] > 1e-6) T.push(r0 + k, r0 + k + 1, r1 + k);
        if (Q[i + 1][0] > 1e-6) T.push(r0 + k + 1, r1 + k + 1, r1 + k);
      }
      prev = r1;
    }
    // the surface faces the way the profile's left side does
    const A = i => P.slice(i * 3, i * 3 + 3);
    let q = 0;
    for (let i = 0; i < T.length; i += 3) q += dot(cross(sub(A(T[i + 1]), A(T[i])), sub(A(T[i + 2]), A(T[i]))), N.slice(T[i] * 3, T[i] * 3 + 3));
    if (q < 0) for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
    void full;
    this.add(P, N, T, { mat: 'black', ...o });
  }
  // rounded shapes from rings: seats, people, mirrors. rings: [[x, y, z], half width, half depth, squareness (2 = ellipse), turn]. axis = which way they are stacked
  loft(rings, o = {}) {
    const n = Math.max(6, Math.round((o.n ?? 14) / (this.lod ? 2 : 1))),
      P = [],
      T = [],
      ax = o.axis ?? 'y',
      R = this.lod && rings.length > 5 ? rings.filter((_, i) => i % 2 === 0 || i === rings.length - 1) : rings;
    for (const [c, a, b, e = 2.4, tw = 0] of R)
      for (let k = 0; k < n; k++) {
        const t = (2 * Math.PI * (k + 0.5)) / n,
          C = Math.cos(t),
          S = Math.sin(t),
          p = a * Math.sign(C) * Math.abs(C) ** (2 / e),
          q = b * Math.sign(S) * Math.abs(S) ** (2 / e),
          x = p * Math.cos(tw) - q * Math.sin(tw),
          y = p * Math.sin(tw) + q * Math.cos(tw);
        P.push(...mad(c, ax === 'y' ? [x, 0, y] : ax === 'x' ? [0, y, x] : [x, y, 0], 1));
      }
    const m = R.length;
    for (let i = 0; i < m - 1; i++)
      for (let k = 0; k < n; k++) {
        const a = i * n + k,
          b = i * n + ((k + 1) % n);
        T.push(a, b, b + n, a, b + n, a + n);
      }
    for (const i of [0, m - 1]) {
      const at = P.length / 3;
      P.push(...R[i][0]);
      for (let k = 0; k < n; k++) {
        const a = i * n + k,
          b = i * n + ((k + 1) % n);
        i ? T.push(at, a, b) : T.push(at, b, a);
      }
    }
    const N = smooth(P, T);
    // stacked along x or z the rings run the other way
    let q = 0;
    const mid = R.reduce((s, r) => mad(s, r[0], 1 / m), [0, 0, 0]);
    for (let i = 0; i < P.length; i += 3) q += dot(N.slice(i, i + 3), sub(P.slice(i, i + 3), mid));
    if (q < 0) {
      for (let i = 0; i < T.length; i += 3) [T[i + 1], T[i + 2]] = [T[i + 2], T[i + 1]];
      for (let i = 0; i < N.length; i++) N[i] = -N[i];
    }
    this.add(P, N, T, { mat: 'cloth', ...o });
  }
  // a cross-section [out, up] carried along a level line of points [x, y, z]: bumpers, steps, gutters. Out is to the left of the way
  sweep(path, shape, o = {}) {
    const Q = this.lod ? path.filter((_, i) => i % 2 === 0 || i === path.length - 1) : path,
      m = Q.length,
      P = [],
      N = [],
      T = [],
      K = shape.length,
      ring = o.open ? K - 1 : K,
      dir = i => {
        const a = Q[Math.max(0, i - 1)],
          b = Q[Math.min(m - 1, i + 1)],
          t = norm([b[0] - a[0], 0, b[2] - a[2]]);
        return [t[2], 0, -t[0]];
      },
      put = (i, q, n) => {
        const d = dir(i),
          k = o.scale ? o.scale(i / (m - 1)) : 1;
        P.push(Q[i][0] + d[0] * q[0] * k, Q[i][1] + q[1] * k, Q[i][2] + d[2] * q[0] * k);
        N.push(...norm([d[0] * n[0], n[1], d[2] * n[0]]));
      },
      seg = [];
    for (let k = 0; k < ring; k++) {
      const a = shape[k],
        b = shape[(k + 1) % K],
        l = hyp(b[0] - a[0], b[1] - a[1]) || 1;
      seg.push([(b[1] - a[1]) / l, -(b[0] - a[0]) / l]);
    }
    const s0 = o.open || area(shape) > 0 ? 1 : -1,
      lim = Math.cos(((o.crease ?? 38) * Math.PI) / 180);
    for (let k = 0; k < ring; k++) {
      const s = seg[k],
        soft = q => q && q[0] * s[0] + q[1] * s[1] > lim,
        a = seg[o.open ? k - 1 : (k + ring - 1) % ring],
        b = seg[o.open ? k + 1 : (k + 1) % ring],
        n0 = soft(a) ? [a[0] + s[0], a[1] + s[1]] : s,
        n1 = soft(b) ? [b[0] + s[0], b[1] + s[1]] : s,
        at = P.length / 3;
      for (let i = 0; i < m; i++) {
        put(i, shape[k], [n0[0] * s0, n0[1] * s0]);
        put(i, shape[(k + 1) % K], [n1[0] * s0, n1[1] * s0]);
      }
      for (let i = 0; i < m - 1; i++) {
        const q = at + i * 2,
          A = P.slice(q * 3, q * 3 + 3),
          g = cross(sub(P.slice(q * 3 + 3, q * 3 + 6), A), sub(P.slice(q * 3 + 6, q * 3 + 9), A));
        dot(g, N.slice(q * 3, q * 3 + 3)) > 0 ? T.push(q, q + 1, q + 2, q + 1, q + 3, q + 2) : T.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
      }
    }
    if (!o.open)
      for (const i of [0, m - 1]) {
        const f = fill([area(shape) > 0 ? shape : shape.slice().reverse()]),
          at = P.length / 3,
          t = norm(sub(Q[i ? i : 1], Q[i ? i - 1 : 0])).map(x => (i ? x : -x)),
          d = dir(i),
          k = o.scale ? o.scale(i / (m - 1)) : 1;
        for (const q of f.pts) {
          P.push(Q[i][0] + d[0] * q[0] * k, Q[i][1] + q[1] * k, Q[i][2] + d[2] * q[0] * k);
          N.push(...t);
        }
        for (const [a, b, c] of f.tris) {
          const A = P.slice((at + a) * 3, (at + a) * 3 + 3),
            g = cross(sub(P.slice((at + b) * 3, (at + b) * 3 + 3), A), sub(P.slice((at + c) * 3, (at + c) * 3 + 3), A));
          dot(g, t) > 0 ? T.push(at + a, at + b, at + c) : T.push(at + a, at + c, at + b);
        }
      }
    this.add(P, N, T, { mat: 'black', ...o });
  }
  // a flat sheet through a grid of points, seen from both sides
  sheet(grid, o) {
    const P = grid.flat(2),
      m = grid[0].length,
      T = [];
    for (let j = 0; j < grid.length - 1; j++)
      for (let i = 0; i < m - 1; i++) T.push(j * m + i, j * m + i + 1, (j + 1) * m + i, j * m + i + 1, (j + 1) * m + i + 1, (j + 1) * m + i);
    const N = smooth(P, T);
    this.add(P, N, T, o);
    if (o.two !== false)
      this.add(
        P,
        N.map(x => -x),
        T.map((_, i) => T[i - (i % 3) + [0, 2, 1][i % 3]]),
        o,
      );
  }
}
// leaves out points that hardly bend the line
export function thin(P, tol, open) {
  const N = P.length,
    out = [];
  P.forEach((p, i) => {
    if (open && (i === 0 || i === N - 1)) return out.push(p);
    const a = out[out.length - 1] || P[(i + N - 1) % N],
      b = P[(i + 1) % N],
      l = hyp(b[0] - a[0], b[1] - a[1]) || 1e-9,
      d = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])) / l;
    if (d > tol || (!out.length && !open) || hyp(p[0] - a[0], p[1] - a[1]) > 0.5) out.push(p);
  });
  return out.length < 3 && !open ? P : out;
}
function smooth(P, T) {
  const N = new Array(P.length).fill(0),
    at = i => P.slice(i * 3, i * 3 + 3);
  for (let i = 0; i < T.length; i += 3) {
    const g = cross(sub(at(T[i + 1]), at(T[i])), sub(at(T[i + 2]), at(T[i])));
    for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) N[T[i + k] * 3 + j] += g[j];
  }
  for (let i = 0; i < N.length; i += 3) {
    const q = norm(N.slice(i, i + 3));
    N[i] = q[0];
    N[i + 1] = q[1];
    N[i + 2] = q[2];
  }
  return N;
}
export const euler = ([x, y, z]) => {
  const a = Math.cos(x),
    b = Math.sin(x),
    c = Math.cos(y),
    d = Math.sin(y),
    e = Math.cos(z),
    f = Math.sin(z);
  return [
    [c * e, -c * f, d],
    [a * f + b * e * d, a * e - b * f * d, -b * c],
    [b * f - a * e * d, b * e + a * f * d, a * c],
  ];
};
export const mul = (R, p) => R.map(r => dot(r, p));

// ---- which light reaches a point: rays against everything that is solid
export function bvh(P, T) {
  const n = T.length / 3,
    ids = new Uint32Array(n).map((_, i) => i),
    lo = new Float32Array(n * 3),
    hi = new Float32Array(n * 3),
    mid = new Float32Array(n * 3),
    nodes = [];
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      const a = P[T[i * 3] * 3 + k],
        b = P[T[i * 3 + 1] * 3 + k],
        c = P[T[i * 3 + 2] * 3 + k];
      lo[i * 3 + k] = Math.min(a, b, c);
      hi[i * 3 + k] = Math.max(a, b, c);
      mid[i * 3 + k] = (a + b + c) / 3;
    }
  const build = (s, e) => {
    const b = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9],
      m = [9e9, 9e9, 9e9, -9e9, -9e9, -9e9];
    for (let i = s; i < e; i++)
      for (let k = 0; k < 3; k++) {
        const q = ids[i] * 3 + k;
        b[k] = Math.min(b[k], lo[q]);
        b[k + 3] = Math.max(b[k + 3], hi[q]);
        m[k] = Math.min(m[k], mid[q]);
        m[k + 3] = Math.max(m[k + 3], mid[q]);
      }
    const id = nodes.push({ b, s, e, l: -1, r: -1 }) - 1;
    if (e - s > 6) {
      const d = [m[3] - m[0], m[4] - m[1], m[5] - m[2]],
        k = d[0] > d[1] && d[0] > d[2] ? 0 : d[1] > d[2] ? 1 : 2;
      ids.subarray(s, e).sort((x, y) => mid[x * 3 + k] - mid[y * 3 + k]);
      const h = (s + e) >> 1;
      nodes[id].l = build(s, h);
      nodes[id].r = build(h, e);
    }
    return id;
  };
  if (n) build(0, n);
  const stack = new Int32Array(64);
  // nearest hit along a ray, up to far
  return (ox, oy, oz, dx, dy, dz, far) => {
    if (!n) return far;
    const ix = 1 / (dx || 1e-12),
      iy = 1 / (dy || 1e-12),
      iz = 1 / (dz || 1e-12);
    let sp = 0,
      best = far;
    stack[sp++] = 0;
    while (sp) {
      const N = nodes[stack[--sp]],
        b = N.b,
        x0 = (b[0] - ox) * ix,
        x1 = (b[3] - ox) * ix,
        y0 = (b[1] - oy) * iy,
        y1 = (b[4] - oy) * iy,
        z0 = (b[2] - oz) * iz,
        z1 = (b[5] - oz) * iz,
        near = Math.max(Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1), 0);
      if (near > Math.min(Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1), best)) continue;
      if (N.l >= 0) {
        stack[sp++] = N.l;
        stack[sp++] = N.r;
        continue;
      }
      for (let i = N.s; i < N.e; i++) {
        const t = ids[i] * 3,
          a = T[t] * 3,
          p = T[t + 1] * 3,
          q = T[t + 2] * 3,
          ax = P[a],
          ay = P[a + 1],
          az = P[a + 2],
          e1x = P[p] - ax,
          e1y = P[p + 1] - ay,
          e1z = P[p + 2] - az,
          e2x = P[q] - ax,
          e2y = P[q + 1] - ay,
          e2z = P[q + 2] - az,
          hx = dy * e2z - dz * e2y,
          hy = dz * e2x - dx * e2z,
          hz = dx * e2y - dy * e2x,
          det = e1x * hx + e1y * hy + e1z * hz;
        if (Math.abs(det) < 1e-12) continue;
        const f = 1 / det,
          sx = ox - ax,
          sy = oy - ay,
          sz = oz - az,
          u = f * (sx * hx + sy * hy + sz * hz);
        if (u < 0 || u > 1) continue;
        const kx = sy * e1z - sz * e1y,
          ky = sz * e1x - sx * e1z,
          kz = sx * e1y - sy * e1x,
          v = f * (dx * kx + dy * ky + dz * kz);
        if (v < 0 || u + v > 1) continue;
        const d = f * (e2x * kx + e2y * ky + e2z * kz);
        if (d > 1e-4 && d < best) best = d;
      }
    }
    return best;
  };
}
const RAYS = Array.from({ length: 56 }, (_, i) => {
  const y = 1 - (2 * (i + 0.5)) / 56,
    r = Math.sqrt(1 - y * y),
    a = i * 2.399963;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
// share of open sky above a point, 0..1. The ground is at y = 0 and gives some light back
export function sky(ray, p, n, far = 1.7, every = 1) {
  let s = 0,
    w = 0;
  const x = p[0] + n[0] * 0.004,
    y = p[1] + n[1] * 0.004,
    z = p[2] + n[2] * 0.004;
  for (let i = 0; i < RAYS.length; i += every) {
    const q = RAYS[i];
    let c = q[0] * n[0] + q[1] * n[1] + q[2] * n[2],
      k = 1;
    if (c < 0) (c = -c), (k = -1);
    w += c;
    const d = ray(x, y, z, q[0] * k, q[1] * k, q[2] * k, far);
    let g = d >= far ? 1 : (d / far) ** 0.6 * 0.9;
    // rays that end on the ground: dark when it is close, for the car shades it
    const down = -q[1] * k;
    if (down > 0.02) g = Math.min(g, 0.35 + 0.65 * ss(0, 1.1, Math.max(0, y) / down));
    s += c * g;
  }
  return s / w;
}
