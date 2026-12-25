// node reshape.mjs <in elk-mesh.js> <out elk-mesh.js> <meshoptimizer dir>
// Brings the sculpt to the proportions measured on the walking bull in the reference footage (longer trunk,
// shorter legs, heavier throat), then adds lower-detail index lists and the contact points used for collisions.
import fs from 'fs';
import { pathToFileURL } from 'url';
import { makeKinds } from './kinds.mjs';
const [, , IN, OUT, MO] = process.argv,
  FAT = +(process.env.FAT || 0); // share by which the limbs are thickened
const { META, DATA } = await import(pathToFileURL(IN).href),
  { MeshoptSimplifier: MS } = await import(pathToFileURL(MO + '/meshopt_simplifier.module.js').href);
await MS.ready;
const raw = Buffer.from(DATA, 'base64'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
  ss = (a, b, x) => {
    const t = lin(a, b, x);
    return t * t * (3 - 2 * t);
  };
const J = META.joints,
  id = n => J.findIndex(j => j[0] === n),
  all = re => new Set(J.flatMap((j, i) => (re.test(j[0]) ? [i] : [])));
const low = all(/^(rad|mcar|fpas|fhoof|tib|mtar|hpas|hhoof|elb|knee|ffet|sti|hock|hfet)[LR]$/),
  mid = all(/^(hum|fem|tri)[LR]$/),
  headS = all(/^(head|jaw|ear|lid|tongue|lip|nos|eye)/);

// displacement field in the rest pose; leg = how much a point belongs to a limb, n = normal (or null for joints)
function D(x, y, z, leg, n) {
  const dz = 0.17 * (0.45 * ss(-0.42, 0.44, z) + 0.55 * lin(-0.36, 0.4, z) - 0.5);
  let dy = y < 0.8 ? (-0.045 * y) / 0.8 : -0.045 * (1 - lin(0.8, 1.5, y));
  if (!n) return [0, dy, dz];
  const v = ss(0.15, -0.55, n[1]),
    t = ss(0.6, 0.8, z) * (1 - ss(1.0, 1.16, z)),
    f = 0.045 * t * ss(0.2, 0.8, n[2]) * ss(1.38, 1.18, y);
  dy -= 0.01 * v * t * (1 - leg) + f * 0.4 + 0.05 * v * ss(0.9, 1.06, z) * (1 - ss(1.14, 1.28, z)) * (1 - leg); // throat and beard
  dy += 0.022 * Math.exp(-(((z - 0.46) / 0.15) ** 2)) * ss(0.3, 0.9, n[1]) * ss(1.3, 1.45, y);
  return [x * 0.12 * ss(0.55, 0.75, z) * (1 - ss(1.0, 1.15, z)) * (1 - leg), dy, dz + f];
}
const legJ = i => (low.has(i) ? 1 : mid.has(i) ? 0.55 : 0),
  HD = D(0, 1.575, 1.085, 0, null);

// 0 trunk and neck, 1 forearm to fetlock, 2 gaskin to fetlock, 3 head, 4 feet, 5 muzzle and mouth (sculpt coordinates, as in build_elk.py)
const PITCH = (-32 * Math.PI) / 180;
function region([x, y, z], hd) {
  const u = (z - 1.1) * Math.cos(PITCH) + (y - 1.585) * Math.sin(PITCH);
  if (hd > 0.5 && y > 1.05 && u > 0) return u > 0.335 ? 5 : 3;
  if (y < 0.165) return 4;
  if (y < 0.7 && z > 0.22) return 1;
  return y < 0.8 && z <= 0.1 && Math.abs(x) > 0.02 && y < 0.62 + 0.35 * lin(0.2, 0.7, -z) * 0.5 ? 2 : 0;
}

// The corner of the mouth. The sculpt opens like a box: both lips turn stiffly with their jaws, and the corner would be torn as far
// apart as the hinge turns. In photographs of calling bulls the corner stays shut, and the lips part from it in a long oval. So towards
// the corner the lips, and the cheek above and below them, share the turn of the jaw. With the mouth shut everything lies where it lay.
// f: 0 on the line of the upper lip, 1 on that of the lower one in the open sculpt, below 0 and over 1 the skin beyond them.
const SHUT = META.jawOpen + (3.2 * Math.PI) / 180, // as CLOSE, JH, LIP and CORNER in elk_sdf.py
  HINGE = [0.075, -0.055],
  LIPS = [
    [0.05, 0.3, 0.355, 0.385, 0.42, 0.455, 0.485, 0.51],
    [-0.05, -0.047, -0.0475, -0.05, -0.0505, -0.048, -0.043, -0.0385],
  ],
  CORNER = META.corner || 0.318,
  DEEP = CORNER - 0.028, // the bottom of the round between the lips
  OVAL = +(process.env.OVAL || 0.1), // from there to where the lips have parted fully
  HELD = +(process.env.HELD || 0.7), // how much of the turn is taken away at the corner itself
  mix = (a, b, t) => a + (b - a) * t,
  table = (xs, ys, x) => {
    const i = xs.findIndex(q => x < q);
    return i < 0 ? ys[ys.length - 1] : i ? mix(ys[i - 1], ys[i], (x - xs[i - 1]) / (xs[i] - xs[i - 1])) : ys[0];
  };
const PRESS = 0.0053; // metres by which each lip moves towards the other just ahead of the corner
const lipline = (() => {
  const [xs, ys] = LIPS,
    h = xs.slice(1).map((x, i) => x - xs[i]),
    d = h.map((l, i) => (ys[i + 1] - ys[i]) / l),
    m = xs.map((_, i) => {
      if (!i || i === h.length) return d[i ? i - 1 : 0];
      const a = 2 * h[i] + h[i - 1],
        b = h[i] + 2 * h[i - 1];
      return d[i - 1] * d[i] > 0 ? (a + b) / (a / d[i - 1] + b / d[i]) : 0;
    });
  return u => {
    const x = Math.min(xs[h.length], Math.max(xs[0], u)),
      i = Math.min(
        h.length - 1,
        Math.max(
          0,
          xs.findLastIndex(q => q <= x),
        ),
      ),
      t = (x - xs[i]) / h[i];
    return (
      (2 * t ** 3 - 3 * t * t + 1) * ys[i] + (t ** 3 - 2 * t * t + t) * h[i] * m[i] + (3 * t * t - 2 * t ** 3) * ys[i + 1] + (t ** 3 - t * t) * h[i] * m[i + 1]
    );
  };
})();
// for a point of the sculpt: how far it is turned about the hinge, and its new share of the lower jaw; null where nothing changes
function lipped([x, y, z]) {
  const dz = z - 1.1,
    dy = y - 1.585,
    u = dz * Math.cos(PITCH) + dy * Math.sin(PITCH),
    v = -dz * Math.sin(PITCH) + dy * Math.cos(PITCH),
    r = Math.hypot(u - HINGE[0], v - HINGE[1]);
  if (r < 0.17 || r > DEEP + OVAL || u < HINGE[0] || v < -0.24) return null;
  const f = (Math.atan2(lipline(r + HINGE[0]) - HINGE[1], r) - Math.atan2(v - HINGE[1], u - HINGE[0])) / SHUT,
    part = 1 - HELD * (r < DEEP ? 1 : (1 - (r - DEEP) / OVAL) ** 2.2),
    M = ((1 - part) / 2) * ss(0.17, DEEP + 0.01, r) * ss(0.01, 0.03, Math.abs(x)),
    fade = (t, w) => (t <= 0 ? 1 : t >= w ? 0 : (1 - t / w) ** 2),
    up = M * fade(-f, 1.1),
    down = M * fade(f - 1, 0.75);
  if (up + down < 1e-4) return null;
  const m = table([0.16, 0.235, 0.27, CORNER - 0.016, CORNER, CORNER + 0.012], [0.95, 0.55, 0.38, 0.3, 0.1, -0.3], r),
    old = ss(0, 1, (f + m) / (1 + 2 * m)),
    jaw = up + (1 - up - down) * old,
    // where the lips begin to part they would stay a few millimetres open: here they press on each other
    press =
      (PRESS / r / SHUT) *
      ss(DEEP - 0.05, DEEP - 0.02, r) *
      ss(DEEP + 0.09, DEEP + 0.045, r) *
      Math.min(1, Math.max(-1, 2 * f - 1)) *
      fade(f < 0.5 ? -f : f - 1, 0.6);
  return { turn: old - jaw + press, jaw }; // in turns of SHUT, over 0 is upwards
}
const jawS = all(/^(jaw|lipD|tongue\d)$/),
  JAW = id('jaw'),
  SKULL = id('head');
function corner(p, q, nr, k, w) {
  const X = i => [0, 1, 2].map(a => META.lo[a] + (q[i * 3 + a] / 65535) * (META.hi[a] - META.lo[a])),
    O = Float64Array.from({ length: p.n * 3 }, (_, i) => META.lo[i % 3] + (q[i] / 65535) * (META.hi[i % 3] - META.lo[i % 3])),
    R = Float64Array.from({ length: p.n * 3 }, (_, i) => nr[Math.floor(i / 3) * 4 + (i % 3)] / 127);
  if (p.name !== 'body' && p.name !== 'mouth') return { O, R };
  // skin goes by itself, a whisker (twelve points) as one with its root; teeth, gums and tongue belong to one jaw
  const root = new Int32Array(p.n).fill(-1);
  if (p.name === 'body') root.forEach((_, i) => (root[i] = i));
  else {
    const up = Int32Array.from({ length: p.n }, (_, i) => i),
      top = i => (up[i] === i ? i : (up[i] = top(up[i]))),
      ix = new Uint16Array(ab, p.i, p.t * 3),
      size = new Map();
    for (let i = 0; i < ix.length; i += 3)
      for (const j of [1, 2]) {
        const [a, b] = [top(ix[i]), top(ix[i + j])].sort((c, d) => c - d);
        up[b] = a;
      }
    for (let i = 0; i < p.n; i++) size.set(top(i), (size.get(top(i)) || 0) + 1);
    for (let i = 0; i < p.n; i++) if (size.get(top(i)) <= 12) root[i] = top(i);
  }
  let moved = 0;
  for (let i = 0; i < p.n; i++) {
    if (root[i] < 0) continue;
    const at = lipped(X(root[i]));
    if (!at) continue;
    let face = 0,
      low = 0;
    for (let j = 0; j < 4; j++) {
      if (headS.has(k[i * 4 + j])) face += w[i * 4 + j];
      if (jawS.has(k[i * 4 + j])) low += w[i * 4 + j];
    }
    if (face < 8) continue;
    moved++;
    const s = face / 255, // the throat behind the skull follows as far as it belongs to it
      c = Math.cos(at.turn * SHUT * s),
      n = Math.sin(at.turn * SHUT * s),
      hz = 1.1 + HINGE[0] * Math.cos(PITCH) - HINGE[1] * Math.sin(PITCH),
      hy = 1.585 + HINGE[0] * Math.sin(PITCH) + HINGE[1] * Math.cos(PITCH),
      dz = O[i * 3 + 2] - hz,
      dy = O[i * 3 + 1] - hy,
      [ny, nz] = [R[i * 3 + 1], R[i * 3 + 2]];
    O[i * 3 + 2] = hz + dz * c - dy * n;
    O[i * 3 + 1] = hy + dz * n + dy * c;
    R[i * 3 + 2] = nz * c - ny * n;
    R[i * 3 + 1] = nz * n + ny * c;
    // the new share of the lower jaw, passed on to the lips in the proportion they had
    const a = new Map(),
      add = (j, x) => a.set(j, (a.get(j) || 0) + x),
      want = at.jaw * face;
    for (let j = 0; j < 4; j++) {
      const b = k[i * 4 + j],
        x = w[i * 4 + j];
      if (!x) continue;
      if (!headS.has(b)) add(b, x);
      else if (jawS.has(b)) add(b, (x / low) * want);
      else add(b, (x / (face - low)) * (face - want));
    }
    if (!low) add(JAW, want);
    if (low === face) add(SKULL, face - want);
    const best = [...a].sort((c, d) => d[1] - c[1]).slice(0, 4),
      sum = best.reduce((c, d) => c + d[1], 0),
      v = best.map(d => Math.round((d[1] / sum) * 255));
    v[0] += 255 - v.reduce((c, d) => c + d);
    for (let j = 0; j < 4; j++) {
      k[i * 4 + j] = best[j] ? best[j][0] : 0;
      w[i * 4 + j] = best[j] ? v[j] : 0;
    }
  }
  console.log('corner of the mouth:', moved, 'points of', p.name);
  return { O, R };
}

const out = [];
let off = 0;
const put = a => {
  while (off % 4) {
    out.push(Buffer.alloc(1));
    off++;
  }
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength),
    o = off;
  out.push(b);
  off += b.length;
  return o;
};
const lo = [9, 9, 9],
  hi = [-9, -9, -9];
// The throat is pushed out along the way the skin faces. In the furrow between neck and gullet that way turns within a finger's
// breadth, which would make a fold of the furrow; so it is taken as it is a hand's breadth around.
function broad(p, q, nr) {
  const weld = new Map(),
    of = new Uint32Array(p.n),
    ix = new Uint16Array(ab, p.i, p.t * 3);
  for (let i = 0; i < p.n; i++) {
    const key = q[i * 3] + ',' + q[i * 3 + 1] + ',' + q[i * 3 + 2];
    if (!weld.has(key)) weld.set(key, weld.size);
    of[i] = weld.get(key);
  }
  let A = new Float32Array(weld.size * 3);
  for (let i = 0; i < p.n; i++) for (let e = 0; e < 3; e++) A[of[i] * 3 + e] += nr[i * 4 + e];
  for (let it = 0; it < 14; it++) {
    const B = new Float32Array(A.length);
    for (let v = 0; v < A.length; v += 3) {
      const l = Math.hypot(A[v], A[v + 1], A[v + 2]) || 1;
      for (let e = 0; e < 3; e++) B[v + e] = 2 * (A[v + e] /= l);
    }
    for (let i = 0; i < ix.length; i += 3)
      for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) if (a !== b) for (let e = 0; e < 3; e++) B[of[ix[i + a]] * 3 + e] += A[of[ix[i + b]] * 3 + e];
    A = B;
  }
  return i => {
    const v = of[i] * 3,
      l = Math.hypot(A[v], A[v + 1], A[v + 2]) || 1;
    return [A[v] / l, A[v + 1] / l, A[v + 2] / l];
  };
}
const parts = META.parts.map(p => {
  const q = new Uint16Array(ab, p.p, p.n * 3),
    nr = new Int8Array(ab, p.nr, p.n * 4),
    k = new Uint8Array(ab, p.k, p.n * 4),
    w = new Uint8Array(ab, p.w, p.n * 4),
    P = new Float32Array(p.n * 3),
    N = new Float32Array(p.n * 3),
    reg = new Uint8Array(p.n),
    body = p.name === 'body',
    wide = body && broad(p, q, nr),
    { O, R } = corner(p, q, nr, k, w);
  for (let i = 0; i < p.n; i++) {
    const o = [...O.subarray(i * 3, i * 3 + 3)],
      n = [...R.subarray(i * 3, i * 3 + 3)],
      push = body ? wide(i) : n;
    let leg = 0,
      hd = body ? 0 : 1;
    if (body)
      for (let j = 0; j < 4; j++) {
        leg += (w[i * 4 + j] / 255) * legJ(k[i * 4 + j]);
        if (headS.has(k[i * 4 + j])) hd += w[i * 4 + j] / 255;
      }
    reg[i] = region(o, hd);
    // limbs stouter around their own bones
    if (body && FAT) {
      let lx = 0,
        lz = 0,
        lw = 0;
      for (let j = 0; j < 4; j++)
        if (low.has(k[i * 4 + j])) {
          const b = J[k[i * 4 + j]],
            kid = J.find(c => c[1] === k[i * 4 + j]) || b,
            u = lin(b[3], kid[3] === b[3] ? b[3] - 0.01 : kid[3], o[1]),
            ww = w[i * 4 + j] / 255;
          lx += ww * (o[0] - (b[2] + (kid[2] - b[2]) * u));
          lz += ww * (o[2] - (b[4] + (kid[4] - b[4]) * u));
          lw += ww;
        }
      const f = FAT * lw * ss(0.1, 0.22, o[1]);
      o[0] += lx * f;
      o[2] += lz * f;
    }
    const at = (x, y, z) => {
        const d = D(x, y, z, leg, push);
        return [x + d[0] * (1 - hd), y + d[1] * (1 - hd) + HD[1] * hd, z + d[2] * (1 - hd) + HD[2] * hd];
      },
      c = at(...o),
      e = 0.004;
    // normals turn with the warp (inverse transpose of its Jacobian = cofactor matrix)
    const ax = at(o[0] + e, o[1], o[2]).map((v, a) => (v - c[a]) / e),
      ay = at(o[0], o[1] + e, o[2]).map((v, a) => (v - c[a]) / e),
      az = at(o[0], o[1], o[2] + e).map((v, a) => (v - c[a]) / e),
      cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      A = cr(ay, az),
      B = cr(az, ax),
      C = cr(ax, ay),
      m = [0, 1, 2].map(a => A[a] * n[0] + B[a] * n[1] + C[a] * n[2]),
      l = Math.hypot(...m) || 1;
    for (let a = 0; a < 3; a++) {
      P[i * 3 + a] = c[a];
      N[i * 3 + a] = m[a] / l;
      lo[a] = Math.min(lo[a], c[a]);
      hi[a] = Math.max(hi[a], c[a]);
    }
  }
  return { p, P, N, k, w, reg, wide };
});

// Where a leg leaves the trunk the skin has to give. Bones pull it apart by a hand's breadth or two there, which a hard border between
// "chest" and "forearm" shows as a tear. So the skin round the elbow and the groin takes the smoothest course between the two:
// what lies on the limb and what lies far away on the trunk is kept, and everything between shares evenly from one to the other.
const rest = J.map((j, i) => {
  const d = headS.has(i) ? HD : D(j[2], j[3], j[4], legJ(i), null);
  return [j[2], j[3] + d[1], j[4] + d[2]];
});
const CREASE = [
  // top and bottom of the bone, how far the skin gives, below this height the limb is free, half thickness of the limb
  { a: 'rad', b: 'mcar', reach: 0.46, free: 0.66, thick: 0.075, face: 0.5, up: 0.86 },
  { a: 'tib', b: 'mtar', reach: 0.38, free: 0.66, thick: 0.13, face: 0.35, up: 0.8 },
];
// The brisket hangs between the forelegs, closer to them than to the ribs, and still it belongs to the ribs: towards the middle of the
// body a leg has no say in where the skin wants to be.
const legF = J.flatMap((j, i) => (/^(scap|hum|elb|rad|tri)[LR]$/.test(j[0]) ? [i] : []));
function trunkOnly(w, x, z) {
  const r = w.slice(),
    off = ss(0.13, 0.05, Math.abs(x)) * ss(0.3, 0.42, z);
  if (off)
    for (const j of legF) {
      r[id('chest')] += r[j] * off;
      r[j] *= 1 - off;
    }
  return r;
}
const SOFT = +(process.env.SOFT || 0.18); // metres over which the pull of a leg fades in the skin
// Where more than four joints meet, these pass their share on, one after the other: first the helpers that turn half as far as the bone
// they serve, then what only shakes with the flesh (to the strongest of the bones it hangs on), and last the lesser joint of the trunk.
const TRUNK = ['chest', 'spine2', 'spine1', 'hips'].map(id),
  PASS = [
    ...['L', 'R'].flatMap(S => [
      { from: id('elb' + S), both: [id('hum' + S), id('rad' + S)] },
      { from: id('sti' + S), both: [id('fem' + S), id('tib' + S)] },
      { from: id('tri' + S), one: [id('scap' + S), id('chest')] },
      { from: id('glu' + S), one: [id('hips'), id('spine1')] },
    ]),
    { from: id('belly'), one: TRUNK },
  ].sort((a, b) => !!b.both - !!a.both);
// every point of the skin once, with its neighbours and its share of every joint
function net({ p, P, k, w }) {
  const weld = new Map(),
    of = new Uint32Array(p.n),
    first = [];
  for (let i = 0; i < p.n; i++) {
    const key = [0, 1, 2].map(a => Math.round(P[i * 3 + a] * 2e4)).join();
    if (!weld.has(key)) {
      weld.set(key, first.length);
      first.push(i);
    }
    of[i] = weld.get(key);
  }
  const near = first.map(() => new Set()),
    ix = new Uint16Array(ab, p.i, p.t * 3);
  for (let i = 0; i < ix.length; i += 3)
    for (let e = 0; e < 3; e++) {
      const a = of[ix[i + e]],
        b = of[ix[i + ((e + 1) % 3)]];
      near[a].add(b);
      near[b].add(a);
    }
  const W = first.map(i => {
    const r = new Float32Array(J.length);
    for (let j = 0; j < 4; j++) r[k[i * 4 + j]] += w[i * 4 + j] / 255;
    return r;
  });
  return { of, first, near, W, n: first.length };
}
// the smoothest course of the shares over the points in `give`; the rest is kept, and so, firmly or loosely, is what `own` asks for
function settle({ P }, { first, near, W }, give, own, soft, even = false) {
  const used = J.map((_, j) => j).filter(j => own.some(o => o[j] > 0) || give.some(v => [...near[v]].some(u => W[u][j] > 0))),
    nb = give.map(v => [...near[v]]),
    dist = (a, b) => Math.hypot(...[0, 1, 2].map(e => P[first[a] * 3 + e] - P[first[b] * 3 + e])),
    mean = give.map((v, g) => nb[g].reduce((a, u) => a + dist(u, v), 0) / nb[g].length),
    // even: a neighbour a few millimetres away has to move along almost entirely, one a hand's breadth off much less
    tie = give.map((v, g) => nb[g].map(u => (!even ? 1 : Math.min(8, Math.max(0.25, mean[g] / Math.max(1e-4, dist(u, v))))))),
    ties = tie.map(l => l.reduce((a, b) => a + b, 0)),
    hold = give.map((v, g) => ties[g] * (mean[g] / soft) ** 2); // how firmly the skin stays with what lies under it
  for (let it = 0; it < 120; it++)
    give.forEach((v, g) => {
      const o = W[v],
        l = nb[g];
      for (const j of used) {
        let t = hold[g] * own[g][j];
        for (let e = 0; e < l.length; e++) t += W[l[e]][j] * tie[g][e];
        o[j] += (t / (ties[g] + hold[g]) - o[j]) * (it < 100 ? 1.5 : 1);
      }
    });
  for (const v of give) W[v] = W[v].map(x => Math.max(0, x));
}
// Back to the four strongest. Between the legs six joints meet; where the fourth and the fifth change places the shares would jump.
// So lesser joints first hand theirs to a neighbour that moves almost as they do, and what is still fifth is taken off all four:
// whatever drops out has already come down to nothing.
function four({ p, k, w }, { of, W }, give) {
  const mine = new Set(give);
  for (let i = 0; i < p.n; i++) {
    if (!mine.has(of[i])) continue;
    const r = W[of[i]].slice(),
      many = () => r.reduce((a, x) => a + (x > 0.02), 0) > 4,
      strongest = l => l.reduce((a, b) => (r[b] > r[a] ? b : a));
    for (const { from, both, one } of PASS) {
      if (!r[from] || !many()) continue;
      for (const j of both || [strongest(one)]) r[j] += r[from] / (both ? 2 : 1);
      r[from] = 0;
    }
    if (many()) {
      const l = TRUNK.filter(j => r[j] > 0).sort((a, b) => r[b] - r[a]);
      if (l.length > 1) {
        r[l[0]] += r[l[l.length - 1]];
        r[l[l.length - 1]] = 0;
      }
    }
    const order = [...r.keys()].sort((a, b) => r[b] - r[a]),
      top = order.slice(0, 4),
      off = Math.min(r[order[4]], r[top[0]] * 0.5),
      sum = top.reduce((a, j) => a + Math.max(0, r[j] - off), 0),
      q = top.map(j => Math.round((Math.max(0, r[j] - off) / sum) * 255));
    q[0] += 255 - q.reduce((a, b) => a + b);
    top.forEach((j, e) => {
      k[i * 4 + e] = j;
      w[i * 4 + e] = q[e];
    });
  }
}
// The neck bends through more than a right angle, down to the grass and back to the hoof that scratches. Bones give it skin in
// blocks, with shares of the shoulder blade and the jaw far up its sides, and blocks crumple. Here every point takes its shares from
// how far along the neck it lies: three joints at a time, evenly passed on from chest to skull.
function neck(part) {
  const { P } = part,
    g = net(part),
    line = ['neck1', 'neck2', 'neck3', 'head'].map(n => rest[id(n)]),
    dy = line[3][1] - line[0][1],
    dz = line[3][2] - line[0][2],
    l = Math.hypot(dy, dz),
    along = q => ((q[1] - line[0][1]) * dy + (q[2] - line[0][2]) * dz) / l,
    below = q => ((q[2] - line[0][2]) * dy - (q[1] - line[0][1]) * dz) / l,
    at = line.map(along),
    chain = ['chest', 'neck1', 'neck2', 'neck3', 'head'].map(id),
    throat = id('throat'),
    mane = id('mane'),
    bump = x => ((x = Math.abs(x)), x < 0.5 ? 0.75 - x * x : x < 1.5 ? (1.5 - x) ** 2 / 2 : 0),
    give = [],
    own = [],
    extra = [],
    REACH = +(process.env.REACH || 0.3),
    // the rim of the skull: the skin behind it follows the turn of the head, less and less over the length of a forearm
    rim = g.first.flatMap((i, v) => {
      let skull = 0;
      for (const j of headS) skull += g.W[v][j];
      return skull > 0.93 && P[i * 3 + 2] < line[3][2] + 0.2 && P[i * 3 + 1] > 1.1 ? [[P[i * 3], P[i * 3 + 1], P[i * 3 + 2], g.W[v].slice()]] : [];
    });
  g.first.forEach((i, v) => {
    const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
      s = along(q),
      n = at.findIndex(a => s < a);
    let t = n < 0 ? 3 + (s - at[3]) / 0.2 : n === 0 ? s / +(process.env.BASE || 0.4) : n - 1 + (s - at[n - 1]) / (at[n] - at[n - 1]);
    let skull = 0;
    for (const j of headS) skull += g.W[v][j];
    t -= +(process.env.LAG || 0.65) * ss(0, 0.3, -below(q)) * ss(-1.6, 0, t) * ss(3, 1.5, t);
    if (t < -0.9 || skull > 0.93 || q[1] < 0.62 || t > 4.4) return;
    const m = ss(-0.9, 0.1, t),
      o = g.W[v].map(x => x * (1 - m));
    chain.forEach((j, e) => (o[j] += m * bump(Math.min(3.5, t) - (e - 0.5))));
    const e = below(q);
    extra.push([g.W[v][throat], 0.4 * ss(0.06, 0.2, e) * ss(0.1, 0.9, t) * ss(2.7, 1.8, t)]);
    o[throat] = o[mane] = 0;
    const sum = o.reduce((a, b) => a + b, 0);
    let far = REACH,
      skin = null;
    for (const c of rim) {
      const d = Math.hypot(c[0] - q[0], c[1] - q[1], c[2] - q[2]);
      if (d < far) (far = d), (skin = c[3]);
    }
    const h = 0.9 * (1 - far / REACH) ** 1.3;
    give.push(v);
    own.push(o.map((x, j) => (x / sum) * (1 - h) + (skin ? skin[j] * h : 0)));
  });
  settle(part, g, give, own, +(process.env.NECK || 0.28), true);
  // the larynx and the hanging part of the beard have a life of their own on top of that
  give.forEach((v, e) => {
    const r = g.W[v],
      [a, b] = extra[e],
      c = b * (1 - a);
    r[throat] = r[mane] = 0;
    for (let j = 0; j < r.length; j++) r[j] *= 1 - a - c;
    r[throat] += a;
    r[mane] += c;
  });
  four(part, g, give);
  console.log('neck', give.length, 'of', g.n);
}
function ease(part) {
  const { P, N } = part,
    { first, near, W, of, n } = net(part);
  const give = [];
  first.forEach((i, v) => {
    const q = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]],
      sg = Math.sign(q[0]) || 1;
    for (const c of CREASE) {
      const A = rest[id(c.a + 'L')],
        B = rest[id(c.b + 'L')],
        x = Math.abs(q[0]),
        d = Math.hypot(x - A[0], q[1] - A[1], q[2] - A[2]);
      const t = (q[1] - A[1]) / (B[1] - A[1]),
        side = x - A[0] - (B[0] - A[0]) * t, // over 0: the outer half of the limb
        off = Math.hypot(side, q[2] - A[2] - (B[2] - A[2]) * t);
      if (d > c.reach || q[1] < c.free - 0.03) continue;
      if (off < c.thick && (q[1] < c.free || (side > -0.005 && N[i * 3] * sg > c.face && q[1] < c.up))) continue;
      give.push(v);
      return;
    }
  });
  settle(
    part,
    { first, near, W },
    give,
    give.map(v => trunkOnly(W[v], P[first[v] * 3], P[first[v] * 3 + 2])),
    SOFT,
  );
  four(part, { of, W }, give);
  console.log('skin that gives round elbows and groin', give.length, 'of', n);
}
// Under the mane and along the back nothing is sharp: a bull in autumn carries fat there. What is left of the furrows is evened out, and the
// skin faces where it now lies.
function relax(part) {
  const { p, P, N, wide } = part,
    g = net(part),
    ix = new Uint16Array(ab, p.i, p.t * 3),
    T = Uint32Array.from(ix, i => g.of[i]),
    X = new Float32Array(g.n * 3),
    m = g.first.map((i, v) => {
      const [x, y, z] = [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]];
      X.set([x, y, z], v * 3);
      let skull = 0;
      for (const j of headS) skull += g.W[v][j];
      return Math.max(
        ss(0.74, 0.92, z) * ss(0.78, 0.94, y) * ss(0.75, 0.2, skull),
        0.8 * ss(1.18, 1.27, y) * ss(-0.52, -0.42, z) * ss(0.74, 0.58, z) * ss(0.14, 0.08, Math.abs(x)),
      );
    }),
    // one step towards the middle of the neighbours; slide: how much of it may go along the skin
    step = (share, slide) => {
      const to = m.map((_, v) => {
        const w = share(v);
        if (!w) return null;
        const c = [0, 0, 0];
        for (const u of g.near[v]) for (let e = 0; e < 3; e++) c[e] += X[u * 3 + e] / g.near[v].size;
        const n = wide(g.first[v]),
          go = c.map((x, e) => x - X[v * 3 + e]),
          d = n[0] * go[0] + n[1] * go[1] + n[2] * go[2];
        return go.map((x, e) => X[v * 3 + e] + (x * slide + n[e] * d * (1 - slide)) * w);
      });
      to.forEach((q, v) => q && X.set(q, v * 3));
    },
    faces = () => {
      const F = new Float32Array(T.length);
      for (let i = 0; i < T.length; i += 3) {
        const [a, b, c] = [T[i] * 3, T[i + 1] * 3, T[i + 2] * 3];
        for (let e = 0; e < 3; e++) {
          const f = (e + 1) % 3,
            h = (e + 2) % 3;
          F[i + e] = (X[b + f] - X[a + f]) * (X[c + h] - X[a + h]) - (X[b + h] - X[a + h]) * (X[c + f] - X[a + f]);
        }
      }
      return F;
    };
  // skin that slides takes the painted hair with it, so it goes in and out only ...
  for (let it = 0; it < 12; it++) step(v => m[v] * 0.6, 0);
  // ... except where a fold is left
  let folds = 0;
  for (let it = 0; it < 24; it++) {
    const F = faces(),
      seen = new Map(),
      bad = new Set();
    for (let i = 0; i < T.length; i += 3)
      for (let e = 0; e < 3; e++) {
        const [a, b] = [T[i + e], T[i + ((e + 1) % 3)]],
          key = a < b ? a * g.n + b : b * g.n + a,
          o = seen.get(key);
        if (o === undefined) seen.set(key, i);
        else if (m[a] > 0.02 && m[b] > 0.02) {
          const d = F[i] * F[o] + F[i + 1] * F[o + 1] + F[i + 2] * F[o + 2];
          if (d < 0.4 * Math.hypot(F[i], F[i + 1], F[i + 2]) * Math.hypot(F[o], F[o + 1], F[o + 2]))
            for (const v of [T[i], T[i + 1], T[i + 2], T[o], T[o + 1], T[o + 2]]) bad.add(v);
        }
      }
    folds = bad.size;
    if (!folds) break;
    step(v => (bad.has(v) ? Math.min(1, m[v] * 3) * 0.6 : 0), 1);
  }
  const F = faces(),
    M = new Float32Array(g.n * 3);
  for (let i = 0; i < T.length; i++) for (let e = 0; e < 3; e++) M[T[i] * 3 + e] += F[i - (i % 3) + e];
  for (let i = 0; i < p.n; i++) {
    const v = g.of[i],
      w = Math.min(1, m[v] * 3);
    if (!w) continue;
    const l = Math.hypot(M[v * 3], M[v * 3 + 1], M[v * 3 + 2]) || 1,
      n = [0, 1, 2].map(e => N[i * 3 + e] * (1 - w) + (M[v * 3 + e] / l) * w),
      k = Math.hypot(...n) || 1;
    for (let e = 0; e < 3; e++) {
      P[i * 3 + e] = X[v * 3 + e];
      N[i * 3 + e] = n[e] / k;
    }
  }
  console.log('under the mane and on the back', m.filter(w => w > 0).length, 'points evened out, still sharp', folds);
}
relax(parts.find(q => q.p.name === 'body'));
neck(parts.find(q => q.p.name === 'body'));
ease(parts.find(q => q.p.name === 'body'));

// Lower detail keeps its triangles where they show: feet, legs and face are thinned separately from the trunk.
const LOD = {
  body: [
    [4300, 1550, 1650, 1900, 3000, 2600],
    [1500, 480, 520, 450, 700, 450],
  ],
  antlers: [0.3, 0.1],
  ears: [0.5, 0.25],
  mouth: [0.45],
};
function thin(ix, P, reg, want) {
  if (typeof want === 'number') return MS.simplify(ix, P, 3, Math.round((ix.length / 3) * want) * 3, 0.02, []);
  const by = want.map(() => []),
    kept = [];
  for (let i = 0; i < ix.length; i += 3) by[Math.max(reg[ix[i]], reg[ix[i + 1]], reg[ix[i + 2]])].push(ix[i], ix[i + 1], ix[i + 2]);
  by.forEach(
    (l, r) => l.length && kept.push(...MS.simplify(new Uint32Array(l), P, 3, Math.min(l.length, Math.round(want[r] * 1.08) * 3), 1, ['LockBorder'])[0]),
  );
  return MS.simplify(new Uint32Array(kept), P, 3, Math.min(kept.length, want.reduce((a, b) => a + b) * 3), 1, []);
}
// Where on the body every spot of the texture belongs. A large triangle can cut across the edge of its piece of the texture; there it would
// show what happens to be painted beside it, a dark streak on a pale back.
const MAP = 1024;
function painted({ p, P }) {
  const uv = new Uint16Array(ab, p.uv, p.n * 2),
    ix = new Uint16Array(ab, p.i, p.t * 3),
    at = new Float32Array(MAP * MAP * 3).fill(NaN),
    U = i => [(uv[i * 2] / 65535) * MAP, (uv[i * 2 + 1] / 65535) * MAP];
  for (let i = 0; i < ix.length; i += 3) {
    const v = [ix[i], ix[i + 1], ix[i + 2]],
      [a, b, c] = v.map(U),
      area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (!area) continue;
    for (let y = Math.floor(Math.min(a[1], b[1], c[1])); y <= Math.max(a[1], b[1], c[1]); y++)
      for (let x = Math.floor(Math.min(a[0], b[0], c[0])); x <= Math.max(a[0], b[0], c[0]); x++) {
        const s = [x + 0.5, y + 0.5],
          w1 = ((s[0] - a[0]) * (c[1] - a[1]) - (s[1] - a[1]) * (c[0] - a[0])) / area,
          w2 = ((b[0] - a[0]) * (s[1] - a[1]) - (b[1] - a[1]) * (s[0] - a[0])) / area;
        if (w1 < -0.01 || w2 < -0.01 || w1 + w2 > 1.01 || x < 0 || y < 0 || x >= MAP || y >= MAP) continue;
        for (let e = 0; e < 3; e++) at[(y * MAP + x) * 3 + e] = P[v[0] * 3 + e] * (1 - w1 - w2) + P[v[1] * 3 + e] * w1 + P[v[2] * 3 + e] * w2;
      }
  }
  // the colour runs a few pixels over the edge of each piece
  for (let it = 0; it < 2; it++) {
    const old = at.slice();
    for (let k = MAP + 1; k < MAP * (MAP - 1) - 1; k++)
      if (Number.isNaN(old[k * 3]))
        for (const d of [-1, 1, -MAP, MAP])
          if (!Number.isNaN(old[(k + d) * 3])) {
            for (let e = 0; e < 3; e++) at[k * 3 + e] = old[(k + d) * 3 + e];
            break;
          }
  }
  // area (cm2) of a triangle that shows paint from more than `far` metres away
  return (a, b, c, far = 0.035) => {
    const [ua, ub, uc] = [U(a), U(b), U(c)],
      n = Math.min(
        40,
        Math.max(
          3,
          Math.ceil(Math.max(Math.hypot(ua[0] - ub[0], ua[1] - ub[1]), Math.hypot(ub[0] - uc[0], ub[1] - uc[1]), Math.hypot(uc[0] - ua[0], uc[1] - ua[1]))),
        ),
      );
    let wrong = 0,
      all = 0;
    for (let i = 0; i <= n; i++)
      for (let j = 0; j <= n - i; j++) {
        const w = [1 - (i + j) / n, i / n, j / n],
          k =
            Math.min(MAP - 1, Math.floor(w[0] * ua[1] + w[1] * ub[1] + w[2] * uc[1])) * MAP +
            Math.min(MAP - 1, Math.floor(w[0] * ua[0] + w[1] * ub[0] + w[2] * uc[0]));
        let d = 0;
        for (let e = 0; e < 3; e++) d += (at[k * 3 + e] - (w[0] * P[a * 3 + e] + w[1] * P[b * 3 + e] + w[2] * P[c * 3 + e])) ** 2;
        all++;
        if (!(d < far * far)) wrong++;
      }
    const u = [0, 1, 2].map(e => P[b * 3 + e] - P[a * 3 + e]),
      v = [0, 1, 2].map(e => P[c * 3 + e] - P[a * 3 + e]);
    return (wrong / all) * Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) * 5e3;
  };
}
// Cow and calf use the same lists of triangles on their own shapes. A triangle that is fine on the bull can lie on its face on them, and
// what lies on its face is a hole. So all three are looked at; round every such spot the skin stays as fine as it was, and it is thinned again.
const joints = J.map((j, i) => [j[0], j[1], ...rest[i].map(x => +x.toFixed(5))]);
joints[0] = J[0];
function whole(part, finer, want, first) {
  const { p, P, N, k, w, reg } = part,
    f = new Int8Array(ab, p.f, p.n * 4),
    index = new Uint16Array(ab, p.i, p.t * 3);
  part.shapes ||= [
    { p: P, n: N },
    ...Object.values(makeKinds({ ...META, joints, probes: [], keel: [] })).map(q =>
      q.warp(p.name, {
        P,
        NR: N,
        I: k,
        W: Float32Array.from(w, x => x / 255),
        L: Float32Array.from({ length: p.n }, (_, i) => (f[i * 4 + 3] / 127) * 0.12),
        index,
      }),
    ),
  ];
  MS.useExperimentalFeatures = true; // thinning with points that must stay
  const lock = new Uint8Array(p.n),
    total = want.reduce((a, b) => a + b) * 3,
    // middle and area (cm2) of every triangle that shows its back
    turned = l => {
      const bad = [];
      for (const s of part.shapes)
        for (let i = 0; i < l.length; i += 3) {
          const [a, b, c] = [l[i] * 3, l[i + 1] * 3, l[i + 2] * 3],
            u = [0, 1, 2].map(e => s.p[b + e] - s.p[a + e]),
            v = [0, 1, 2].map(e => s.p[c + e] - s.p[a + e]),
            q = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
            area = Math.hypot(...q) * 5e3;
          if (area > 0.4 && q.reduce((m, x, e) => m + x * (s.n[a + e] + s.n[b + e] + s.n[c + e]), 0) < 0)
            bad.push([area, ...[0, 1, 2].map(e => (P[a + e] + P[b + e] + P[c + e]) / 3), Math.sqrt(area) / 100]);
        }
      part.stray ||= painted(part);
      for (let i = 0; i < l.length; i += 3) {
        const [a, b, c] = [l[i], l[i + 1], l[i + 2]],
          area = part.stray(a, b, c);
        if (area > 0.4) bad.push([area, ...[0, 1, 2].map(e => (P[a * 3 + e] + P[b * 3 + e] + P[c * 3 + e]) / 3), Math.sqrt(area) / 100, 1]);
      }
      return bad;
    },
    split = l => sum(l.filter(b => !b[5])) + ' on their face, ' + sum(l.filter(b => b[5])) + ' with paint from elsewhere',
    sum = l => l.reduce((a, b) => a + b[0], 0).toFixed(1);
  let list = first,
    bad = turned(list),
    best = [list, bad];
  const before = split(bad);
  for (let it = 0; it < 12 && +sum(bad) > 6; it++) {
    for (const v of finer) if (bad.some(([, x, y, z, r]) => Math.hypot(P[v * 3] - x, P[v * 3 + 1] - y, P[v * 3 + 2] - z) < 0.004 + 0.002 * it + r)) lock[v] = 1;
    const by = want.map(() => []),
      kept = [],
      less = (l, n, flags) => MS.simplifyWithAttributes(new Uint32Array(l), P, 3, new Float32Array(p.n), 1, [0], lock, Math.min(l.length, n), 1, flags)[0];
    for (let i = 0; i < finer.length; i += 3) by[Math.max(reg[finer[i]], reg[finer[i + 1]], reg[finer[i + 2]])].push(finer[i], finer[i + 1], finer[i + 2]);
    by.forEach((l, r) => l.length && kept.push(...less(l, Math.round(want[r] * 1.08) * 3, ['LockBorder'])));
    list = less(kept, total, []);
    bad = turned(list);
    if (+sum(bad) < +sum(best[1])) best = [list, bad];
  }
  console.log('  cm2 of bull, cow and calf together:', before, '->', split(best[1]), '| now', best[0].length / 3, 'triangles');
  return best[0];
}
const probes = [],
  made = [];
for (const part of parts) {
  const { p, P, N, k, w, reg } = part;
  const Q = new Uint16Array(p.n * 3),
    R = new Int8Array(p.n * 4),
    old = new Int8Array(ab, p.nr, p.n * 4);
  for (let i = 0; i < p.n; i++) {
    for (let a = 0; a < 3; a++) {
      Q[i * 3 + a] = Math.round(((P[i * 3 + a] - lo[a]) / (hi[a] - lo[a])) * 65535);
      R[i * 4 + a] = Math.round(N[i * 3 + a] * 127);
    }
    R[i * 4 + 3] = old[i * 4 + 3];
  }
  const cp = (o, n, T) => put(new T(ab.slice(o, o + n * T.BYTES_PER_ELEMENT))),
    ix = new Uint16Array(ab, p.i, p.t * 3),
    m = {
      name: p.name,
      n: p.n,
      t: p.t,
      p: put(Q),
      nr: put(R),
      uv: cp(p.uv, p.n * 2, Uint16Array),
      c: cp(p.c, p.n * 4, Uint8Array),
      f: cp(p.f, p.n * 4, Uint8Array),
      k: put(k),
      w: put(w),
      i: put(new Uint16Array(ix)),
    };
  if (LOD[p.name]) {
    const lists = [];
    for (const f of LOD[p.name]) {
      const [r, e] = thin(new Uint32Array(ix), P, reg, f);
      console.log(p.name, 'lod', p.t, '->', r.length / 3, 'error', (e * 100).toFixed(2) + '%');
      lists.push(p.name === 'body' ? whole(part, lists[lists.length - 1] || new Uint32Array(ix), f, r) : r);
    }
    m.lod = lists.map(r => ({ t: r.length / 3, i: put(new Uint16Array(r)) }));
    if (p.name === 'body') {
      // hair shells only where there is hair: no hooves, nose or inside of the mouth
      const f = new Int8Array(ab, p.f, p.n * 4);
      m.shell = lists.map(r => {
        const s = [];
        for (let i = 0; i < r.length; i += 3) if (f[r[i] * 4 + 3] + f[r[i + 1] * 4 + 3] + f[r[i + 2] * 4 + 3] > 6) s.push(r[i], r[i + 1], r[i + 2]);
        return { t: s.length / 3, i: put(new Uint16Array(s)) };
      });
      console.log('hair shells', m.shell.map(s => s.t).join(' '));
    }
  }
  made.push(m);
  // contact points: evenly spread over antlers, head, neck and trunk, closer together on the face and the neck
  if (p.name === 'body' || p.name === 'antlers') {
    const want = p.name === 'body' ? 112 : 108,
      ok = [];
    for (let i = 0; i < p.n; i += 2) {
      let leg = 0,
        b = 0,
        bw = 0;
      for (let j = 0; j < 4; j++) {
        if (low.has(k[i * 4 + j])) leg += w[i * 4 + j];
        if (w[i * 4 + j] > bw) {
          bw = w[i * 4 + j];
          b = k[i * 4 + j];
        }
      }
      if (leg < 40) ok.push([i, b, reg[i] === 5 ? 2.2 : reg[i] === 3 ? 1.7 : P[i * 3 + 2] > 0.75 ? 1.25 : 1]);
    }
    // helper joints hand their points to the bone that carries them
    const bone = i => (/^(lip|nos|tongue|throat|tri|glu)/.test(J[i][0]) ? J[i][1] : i),
      best = new Float32Array(ok.length).fill(1e9);
    let cur = 0;
    for (let c = 0; c < want; c++) {
      const [i, b] = ok[cur];
      probes.push([p.name === 'body' ? bone(b) : id('head'), ...[0, 1, 2].map(a => +P[i * 3 + a].toFixed(3))]);
      let far = 0;
      ok.forEach(([q, , g], z) => {
        const d = Math.hypot(P[q * 3] - P[i * 3], P[q * 3 + 1] - P[i * 3 + 1], P[q * 3 + 2] - P[i * 3 + 2]) * g;
        if (d < best[z]) best[z] = d;
        if (best[z] > far) {
          far = best[z];
          cur = z;
        }
      });
    }
  }
}
// What a lying animal rests on: the lowest skin of the trunk along five cross sections, in the middle and out to the ribs of its left
// side. Each entry: joint that carries it, x, y, z at rest.
const keel = [];
{
  const { p, P, N, k, w } = parts.find(q => q.p.name === 'body'),
    ribs = J.flatMap((j, i) => (/^(hips|spine1|spine2|chest)$/.test(j[0]) ? [i] : []));
  for (const z of [-0.3, -0.1, 0.15, 0.35, 0.55, 0.75])
    for (const x of [0, 0.1, 0.2]) {
      let low_ = -1;
      for (let i = 0; i < p.n; i++) {
        if (N[i * 3 + 1] > -0.25 || Math.abs(P[i * 3] - x) > 0.03 || Math.abs(P[i * 3 + 2] - z) > 0.045) continue;
        let leg = 0;
        for (let j = 0; j < 4; j++) if (low.has(k[i * 4 + j]) || mid.has(k[i * 4 + j])) leg += w[i * 4 + j];
        if (leg < 60 && (low_ < 0 || P[i * 3 + 1] < P[low_ * 3 + 1])) low_ = i;
      }
      if (low_ < 0) continue;
      const q = [0, 1, 2].map(a => +P[low_ * 3 + a].toFixed(3));
      if (!x) q[0] = 0;
      keel.push([ribs.reduce((a, b) => (Math.abs(rest[b][2] - q[2]) < Math.abs(rest[a][2] - q[2]) ? b : a)), ...q]);
    }
  console.log('underside', keel.map(q => q.slice(1).join(' ')).join(' | '));
}
fs.writeFileSync(
  OUT,
  `// Generated by tools/build_elk.py and tools/reshape.mjs: quantised bull-elk mesh, skin weights, fur maps, detail levels, contact points.\nexport const META = ${JSON.stringify({ ...META, corner: undefined, lo, hi, joints, parts: made, probes, keel })};\nexport const DATA = "${Buffer.concat(out).toString('base64')}";\n`,
);
console.log('joints', joints.length, 'probes', probes.length, 'file', (fs.statSync(OUT).size / 1e6).toFixed(2) + ' MB');
