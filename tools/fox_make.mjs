// node fox_make.mjs <out folder> [texture size]
// A red fox out of the wolf: the same joints, weights and layout of the coat, so everything the wolf's rig can do it can do too. It gets the
// proportions of a fox (thin legs, narrow face, big ears, a brush as thick as its body), fewer triangles, because it is a third as big,
// and a coat of its own, painted point by point over the hair of the wolf's picture. Colours after public domain photographs of the US
// National Park Service.
import fs from 'fs';
import { execFileSync } from 'child_process';
const [, , OUT, SIZE = '1024'] = process.argv,
  HERE = new URL('.', import.meta.url).pathname,
  SRC = HERE + '../game/assets/hunters/',
  { META, DATA } = await import(new URL('../game/assets/hunters/wolf-mesh.js', import.meta.url).href),
  raw = Buffer.from(DATA, 'base64'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
  ss = (a, b, x) => ((x = lin(a, b, x)), x * x * (3 - 2 * x)),
  mix = (a, b, t) => a + (b - a) * t,
  tab = (T, x) => {
    if (x <= T[0][0]) return T[0][1];
    for (let i = 1; i < T.length; i++) if (x < T[i][0]) return mix(T[i - 1][1], T[i][1], ss(T[i - 1][0], T[i][0], x));
    return T[T.length - 1][1];
  };
const J = META.joints,
  id = n => J.findIndex(j => j[0] === n),
  at = n => J[id(n)].slice(2),
  all = re => new Set(J.flatMap((j, i) => (re.test(j[0]) ? [i] : []))),
  low = all(/^(rad|mcar|fpas|fhoof|tib|mtar|hpas|hhoof|elb|knee|ffet|sti|hock|hfet)[LR]$/),
  mid = all(/^(hum|fem|tri)[LR]$/),
  headS = all(/^(head|jaw|ear|lid|tongue|lip|nos|eye)/),
  tail = all(/^tail/),
  earS = all(/^ear/);
// ---- the head: u along the face, v out of the forehead, from the joint of the head
const A = (-32 * Math.PI) / 180,
  hd = [Math.cos(A), Math.sin(A)],
  H = at('head'),
  uv_ = (y, z) => [(z - H[2]) * hd[0] + (y - H[1]) * hd[1], -(z - H[2]) * hd[1] + (y - H[1]) * hd[0]],
  yz_ = (u, v) => [H[1] + u * hd[1] + v * hd[0], H[2] + u * hd[0] - v * hd[1]];
const BIG = 1.1,
  long = u => (u > 0.24 ? 0.24 + (u - 0.24) * 0.93 : u),
  slim = u =>
    tab(
      [
        [-0.05, 1],
        [0.1, 1.08],
        [0.24, 1],
        [0.36, 0.76],
        [0.5, 0.66],
      ],
      u,
    ),
  flat = u =>
    tab(
      [
        [0.2, 1],
        [0.34, 0.82],
        [0.5, 0.72],
      ],
      u,
    );
function head(x, y, z) {
  let [u, v] = uv_(y, z);
  const axis = tab(
    [
      [0.2, -0.05],
      [0.5, -0.085],
    ],
    u,
  );
  v = axis + (v - axis) * flat(u);
  x *= slim(u);
  u = long(u);
  const [Y, Z] = yz_(u * BIG, v * BIG);
  return [x * BIG, Y, Z];
}
// ---- trunk and legs
const bones = { f: ['hum', 'rad', 'mcar', 'fpas', 'fhoof'], h: ['fem', 'tib', 'mtar', 'hpas', 'hhoof'] },
  line = Object.fromEntries(Object.entries(bones).map(([k, l]) => [k, l.map(n => at(n + 'L'))])),
  LEG = [
    [0, 0],
    [0.09, 0.088],
    [0.3, 0.27],
    [0.7, 0.625],
    [1.05, 0.975],
    [2, 1.925],
  ],
  leg_ = y => {
    let i = 1;
    while (i < LEG.length - 1 && y > LEG[i][0]) i++;
    return mix(LEG[i - 1][1], LEG[i][1], (y - LEG[i - 1][0]) / (LEG[i][0] - LEG[i - 1][0]));
  };
function middle(k, y) {
  const l = line[k];
  let i = 0;
  while (i < l.length - 2 && y < l[i + 1][1]) i++;
  const t = lin(l[i][1], l[i + 1][1], y);
  return [mix(l[i][0], l[i + 1][0], t), mix(l[i][2], l[i + 1][2], t)];
}
function trunk(x, y, z, leg) {
  const s = Math.sign(x) || 1;
  let ax = Math.abs(x);
  if (leg) {
    const [cx, cz] = middle(z > 0 ? 'f' : 'h', y),
      g = mix(
        1,
        tab(
          [
            [0, 0.86],
            [0.07, 0.84],
            [0.16, 0.7],
            [0.45, 0.72],
            [0.75, 0.86],
            [1, 1],
          ],
          y,
        ),
        leg,
      );
    ax = cx + (ax - cx) * g;
    z = cz + (z - cz) * g;
  }
  ax *= mix(0.9, 0.86, ss(0.3, 0.8, z));
  // a neck in thick fur, a belly that is drawn up a little
  const n = ss(0.62, 0.95, z) * (1 - leg);
  ax *= 1 + 0.12 * n;
  y += 0.03 * ss(0.95, 0.75, y) * (1 - leg) * ss(-0.6, -0.2, z) * ss(0.45, 0.2, z);
  return [s * ax, leg_(y), z];
}
// ---- the brush: thickest past its middle, a third longer than the wolf's tail
const TL = ['tail1', 'tail2', 'tail3', 'tail4'].map(at);
{
  const a = TL[2],
    b = TL[3];
  TL.push(b.map((v, i) => v + (v - a[i]) * 1.5));
}
const len = [0];
for (let i = 1; i < TL.length; i++) len.push(len[i - 1] + Math.hypot(...TL[i].map((v, a) => v - TL[i - 1][a])));
function brush(x, y, z) {
  let best = [1e9, 0, TL[0]];
  for (let i = 0; i < TL.length - 1; i++) {
    const a = TL[i],
      b = TL[i + 1],
      d = b.map((v, k) => v - a[k]),
      l2 = d[0] ** 2 + d[1] ** 2 + d[2] ** 2,
      t = Math.max(i ? 0 : -0.5, Math.min(i === TL.length - 2 ? 1.4 : 1, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / l2)),
      q = a.map((v, k) => v + d[k] * t),
      r = Math.hypot(x - q[0], y - q[1], z - q[2]);
    if (r < best[0]) best = [r, len[i] + t * (len[i + 1] - len[i]), q];
  }
  const [, l, q] = best,
    base = trunk(...TL[0], 0),
    k = tab(
      [
        [0, 1],
        [0.12, 1.25],
        [0.35, 1.95],
        [0.6, 2.1],
        [0.78, 1.8],
        [0.95, 1.2],
      ],
      l,
    ),
    f = 1.3;
  return [base[0] + (q[0] - TL[0][0]) * f + (x - q[0]) * k, base[1] + (q[1] - TL[0][1]) * f + (y - q[1]) * k, base[2] + (q[2] - TL[0][2]) * f + (z - q[2]) * k];
}
// the head sits where the shorter legs and the longer trunk have carried it
const HP = trunk(...H, 0),
  HO = head(...H),
  headAt = (x, y, z) => head(x, y, z).map((v, a) => v + HP[a] - HO[a]);
function place(x, y, z, w) {
  let r = [0, 0, 0];
  const rest = 1 - w.head - w.tail;
  const add = (p, k) => (r = r.map((v, a) => v + p[a] * k));
  if (rest > 1e-4) add(trunk(x, y, z, w.leg / Math.max(rest, 1e-4)), rest);
  if (w.head > 1e-4) {
    const p = headAt(x, y, z);
    // ears grow round their roots
    if (w.ear > 1e-4) {
      const j = at(x > 0 ? 'earL' : 'earR'),
        to = headAt(...j),
        k = Math.min(1, w.ear / w.head) * ss(-0.02, 0.05, y - j[1] + (j[2] - z) * 0.4);
      [x, y, z].forEach((v, a) => (p[a] = mix(p[a], to[a] + (v - j[a]) * EAR * (a ? 1 : 0.95), k)));
    }
    add(p, w.head);
  }
  if (w.tail > 1e-4) add(brush(x, y, z), w.tail);
  return r;
}
const own = j => ({ ear: +earS.has(j), leg: low.has(j) ? 1 : mid.has(j) ? 0.55 : 0, head: +headS.has(j), tail: +tail.has(j) }),
  EAR = 1.42;

// ---- the coat, as a function of the place on the wolf. rgb 0..255
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z); // prettier-ignore
  const f = x - i, g = y - j, h = z - k, S = t => t * t * (3 - 2 * t), a = S(f), b = S(g), c = S(h); // prettier-ignore
  const L = (d, e) => mix(hash(i, j + d, k + e), hash(i + 1, j + d, k + e), a);
  return mix(mix(L(0, 0), L(1, 0), b), mix(L(0, 1), L(1, 1), b), c);
}
const RED = [158, 93, 54],
  BACK = [128, 73, 43],
  SIDE = [172, 124, 86],
  WHITE = [208, 200, 188],
  BLACK = [34, 27, 25],
  GREY = [150, 128, 108],
  C = (c, d, w) => c.map((v, i) => mix(v, d[i], w));
// nz: which way the skin faces, for the two sides of the ears
function coat(x, y, z, w, nz) {
  const n = noise(x * 9 + 3, y * 9, z * 9) - 0.5,
    n2 = noise(x * 34 + 7, y * 34, z * 34) - 0.5,
    e = n * 0.1 + n2 * 0.05,
    ax = Math.abs(x);
  let c = C(SIDE, RED, ss(0.86, 1.05, y + e));
  c = C(c, BACK, ss(1.16, 1.31, y + e) * 0.75 * ss(0.17, 0.05, ax));
  c = C(c, GREY, ss(-0.05, -0.5, z) * ss(0.95, 1.1, y) * ss(1.24, 1.1, y) * (0.3 + 0.5 * n)); // frosted haunches
  // white underneath, up the chest to the chin
  c = C(c, WHITE, ss(0.88, 0.79, y + e) * ss(-0.55, -0.4, z) * (1 - w.leg));
  c = C(c, WHITE, ss(0.62, 0.78, z) * ss(1.2, 1.06, y + e - (z - 0.8) * 0.5) * ss(0.13, 0.075, ax + e) * (1 - w.head));
  // black stockings: in front up to the elbow, behind along the front of the leg
  const stock = z > 0 ? ss(0.62, 0.46, y + e * 1.4) : ss(0.5, 0.3, y + e * 1.4 + (z + 0.55) * -0.4);
  c = C(c, BLACK, stock * w.leg);
  c = C(c, C(RED, BACK, 0.4), ss(0.6, 0.72, y) * w.leg * 0.4);
  if (w.head > 0.01) {
    const [u, v] = uv_(y, z);
    let h = C(RED, BACK, 0.25 * ss(0.05, 0.09, v) + 0.2 * n);
    h = C(h, C(RED, WHITE, 0.25), ss(0.1, 0.2, u) * ss(0.02, 0.06, v) * 0.5);
    // white lips and cheeks, a dark line from the corner of the eye to the whiskers
    const edge = tab(
      [
        [0.05, -0.11],
        [0.2, -0.055],
        [0.3, -0.035],
        [0.4, -0.045],
        [0.5, -0.06],
      ],
      u,
    );
    h = C(h, WHITE, ss(edge + 0.012, edge - 0.012, v + e * 0.3) * ss(0.02, 0.1, u + e * 0.4));
    const line = Math.hypot((u - 0.355) / 0.075, (v - (edge + 0.028)) / 0.014);
    h = C(h, C(BLACK, RED, 0.35), ss(1.3, 0.5, line) * 0.75 * ss(0.012, 0.03, ax));
    if (w.ear > 0.02) {
      const j = at(x > 0 ? 'earL' : 'earR'),
        t = Math.hypot(x - j[0], y - j[1], z - j[2]);
      h = C(h, nz > 0.12 ? C(WHITE, SIDE, 0.55 + n2) : C(BACK, BLACK, ss(0.03, 0.085, t + e * 0.3)), ss(0.25, 0.7, w.ear) * ss(0.02, 0.05, y - j[1]));
    }
    c = C(c, h, w.head);
  }
  if (w.tail > 0.01) {
    let l = 1e9, s = 0; // prettier-ignore
    for (let i = 0; i < TL.length - 1; i++) {
      const a = TL[i], b = TL[i + 1], d = b.map((v, k) => v - a[k]), t = lin(0, 1, ((x - a[0]) * d[0] + (y - a[1]) * d[1] + (z - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2)); // prettier-ignore
      const r = Math.hypot(...a.map((v, k) => v + d[k] * t - [x, y, z][k]));
      if (r < l) (l = r), (s = len[i] + t * (len[i + 1] - len[i]));
    }
    let t = C(C(RED, BACK, 0.35 + 0.5 * n), BLACK, 0.28 * ss(0.15, 0.6, s) + 0.5 * Math.max(0, n2));
    t = C(t, WHITE, ss(0.62, 0.7, s + e));
    c = C(c, t, w.tail);
  }
  return c;
}

// ---- read, thin out, reshape
const out = [];
let off = 0;
const put = a => {
  while (off % 4) out.push(Buffer.alloc(1)), off++;
  const b = Buffer.from(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength)),
    o = off;
  out.push(b);
  off += b.length;
  return o;
};
const lo = [9, 9, 9],
  hi = [-9, -9, -9],
  made = [];
const spread = (k, w, i) => {
  const r = { leg: 0, head: 0, tail: 0, ear: 0 };
  for (let j = 0; j < 4; j++) {
    const q = own(k[i * 4 + j]),
      s = w[i * 4 + j] / 255;
    r.leg += s * q.leg;
    r.head += s * q.head;
    r.tail += s * q.tail;
    r.ear += s * q.ear;
  }
  return r;
};
let paint = null;
for (const p of META.parts) {
  const q = new Uint16Array(ab, p.p, p.n * 3),
    A_ = (o, n, T) => new T(ab, o, n),
    nr = A_(p.nr, p.n * 4, Int8Array),
    k = A_(p.k, p.n * 4, Uint8Array),
    w = A_(p.w, p.n * 4, Uint8Array),
    c = A_(p.c, p.n * 4, Uint8Array),
    f = A_(p.f, p.n * 4, Int8Array),
    uv = A_(p.uv, p.n * 2, Uint16Array),
    pos = (i, a) => META.lo[a] + (q[i * 3 + a] / 65535) * (META.hi[a] - META.lo[a]);
  if (p.name === 'body') paint = { p, pos, k, w, uv, nr, ix: A_(p.i, p.t * 3, Uint16Array) };
  const lists = [p.lod?.length ? p.lod[0] : p, ...(p.lod?.slice(1) || [])].map(l => A_(l.i, l.t * 3, Uint16Array)),
    shell = p.shell?.map(l => A_(l.i, l.t * 3, Uint16Array)) || [],
    keep = new Int32Array(p.n).fill(-1);
  let n = 0;
  // the wolf's single hairs in the cup of the ear come with the mouth and are shaded like it; on an animal a third as big they only flicker
  if (p.name === 'mouth')
    for (const [q, l] of lists.entries()) lists[q] = l.filter((_, i) => [0, 1, 2].every(e => !(spread(k, w, l[i - (i % 3) + e]).ear > 0.5)));
  for (const i of lists.flatMap(l => [...l])) if (keep[i] < 0) keep[i] = n++;
  const P = new Float32Array(n * 3),
    N = new Int8Array(n * 4),
    O = { uv: new Uint16Array(n * 2), c: new Uint8Array(n * 4), f: new Int8Array(n * 4), k: new Uint8Array(n * 4), w: new Uint8Array(n * 4) };
  for (let i = 0; i < p.n; i++) {
    const o = keep[i];
    if (o < 0) continue;
    const x = [0, 1, 2].map(a => pos(i, a)),
      W = spread(k, w, i);
    let g;
    if (p.name === 'ears') {
      const j = at(x[0] > 0 ? 'earL' : 'earR'),
        to = headAt(...j);
      g = (a, b, d) => [to[0] + (a - j[0]) * EAR * 0.98, to[1] + (b - j[1]) * EAR, to[2] + (d - j[2]) * EAR];
    } else if (p.name === 'eyes') {
      const j = at(x[0] > 0 ? 'eyeL' : 'eyeR'),
        to = headAt(...j);
      g = (a, b, d) => [to[0] + (a - j[0]) * BIG, to[1] + (b - j[1]) * BIG, to[2] + (d - j[2]) * BIG];
    } else g = (a, b, d) => place(a, b, d, W);
    const y = g(...x),
      e = 0.003,
      D = [0, 1, 2].map(a => {
        const r = x.slice();
        r[a] += e;
        return g(...r).map((v, b) => (v - y[b]) / e);
      }),
      cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
      M = [cr(D[1], D[2]), cr(D[2], D[0]), cr(D[0], D[1])],
      m = [0, 1, 2].map(a => (M[0][a] * nr[i * 4] + M[1][a] * nr[i * 4 + 1] + M[2][a] * nr[i * 4 + 2]) / 127),
      l = Math.hypot(...m) || 1;
    for (let a = 0; a < 3; a++) {
      P[o * 3 + a] = y[a];
      N[o * 4 + a] = Math.round((m[a] / l) * 127);
      lo[a] = Math.min(lo[a], y[a]);
      hi[a] = Math.max(hi[a], y[a]);
    }
    N[o * 4 + 3] = nr[i * 4 + 3];
    O.uv.set(uv.subarray(i * 2, i * 2 + 2), o * 2);
    for (const [n_, s] of [['c', c], ['f', f], ['k', k], ['w', w]]) O[n_].set(s.subarray(i * 4, i * 4 + 4), o * 4); // prettier-ignore
    if (p.name === 'ears') {
      // what the wolf's model calls ears are the single hairs that stand in the cup: cream, taken from the white of the bib in the picture of the
      // coat and lit like the skin they stand on, so that no strand is darker than what lies behind it
      O.uv.set([Math.round(0.8695 * 65535), Math.round(0.7241 * 65535)], o * 2);
      N.set([0, 22, 125], o * 4);
      O.c.set([232, 224, 210], o * 4);
    }
  }
  const re = l => {
      const r = [];
      for (let i = 0; i < l.length; i += 3)
        if (keep[l[i]] >= 0 && keep[l[i + 1]] >= 0 && keep[l[i + 2]] >= 0) r.push(keep[l[i]], keep[l[i + 1]], keep[l[i + 2]]);
      return Uint16Array.from(r);
    },
    list = l => ((l = re(l)), { t: l.length / 3, i: put(l) });
  // hair only where the wolf had some: triangles of the thinned skin whose corners all carry it
  const hairy = new Set(shell.flatMap(l => [...l]));
  const some = l => l.filter((_, i) => { const a = i - (i % 3); return hairy.has(l[a]) && hairy.has(l[a + 1]) && hairy.has(l[a + 2]); }); // prettier-ignore
  made.push({
    p,
    P,
    N,
    rest: {
      name: p.name,
      n,
      ...Object.fromEntries(Object.entries(O).map(([a, b]) => [a, put(b)])),
      ...list(lists[0]),
      lod: lists.slice(1).map(list),
      ...(shell.length && { shell: lists.map(l => list(some([...l]))) }),
    },
  });
}
const moved = j =>
    J[j][0].startsWith('ear') || J[j][0].startsWith('eye') || J[j][0].startsWith('lid') ? headAt(...J[j].slice(2)) : place(...J[j].slice(2), own(j)),
  point = ([name, ...q]) => {
    const j = typeof name === 'string' ? id(name) : name; // the underside names its joints, the points of contact number them
    const n = J[j][0];
    if (n.startsWith('ear')) {
      const o = at(n),
        to = headAt(...o);
      return [name, ...q.map((v, a) => +(to[a] + (v - o[a]) * EAR).toFixed(3))];
    }
    return [name, ...place(...q, own(j)).map(v => +v.toFixed(3))];
  };
const meta = {
  ...META,
  lo,
  hi,
  eyeball: META.eyeball * BIG,
  joints: J.map((j, i) => (i ? [j[0], j[1], ...moved(i).map(v => +v.toFixed(5))] : j)),
  probes: META.probes.map(point),
  keel: META.keel.map(point),
  parts: made.map(({ P, N, rest }) => ({
    ...rest,
    p: put(Uint16Array.from(P, (x, i) => Math.round(((x - lo[i % 3]) / (hi[i % 3] - lo[i % 3])) * 65535))),
    nr: put(N),
  })),
};
fs.mkdirSync(OUT, { recursive: true });
fs.writeFileSync(
  OUT + '/fox-mesh.js',
  `// Generated by tools/fox_make.mjs from the wolf's body: quantised mesh of a red fox.\nexport const META = ${JSON.stringify(meta, (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v))};\nexport const DATA =\n  '${Buffer.concat(out).toString('base64')}';\n`,
);
console.log(
  'fox',
  hi.map((v, a) => (v - lo[a]).toFixed(2)).join(' x '),
  meta.parts.map(p => `${p.name} ${p.n}/${p.t}`).join(', '),
  (fs.statSync(OUT + '/fox-mesh.js').size / 1e6).toFixed(2) + ' MB',
);

// ---- the picture: the wolf's hair, lightness against its surroundings, laid over the fox's colours
if (+SIZE) {
  const S = +SIZE,
    big = { maxBuffer: 1 << 28 },
    get = f =>
      new Uint8Array(
        execFileSync('ffmpeg', ['-v', 'error', '-i', SRC + f, '-vf', `scale=${S}:${S}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], big),
      ),
    wolf = get('grey_color.webp'),
    Y = new Float32Array(S * S),
    on = new Uint8Array(S * S),
    img = new Float32Array(S * S * 3);
  for (let i = 0; i < S * S; i++) Y[i] = 0.3 * wolf[i * 3] + 0.59 * wolf[i * 3 + 1] + 0.11 * wolf[i * 3 + 2];
  const { p, pos, k, w, uv, ix, nr } = paint;
  for (let t = 0; t < p.t * 3; t += 3) {
    const v = [ix[t], ix[t + 1], ix[t + 2]],
      X = v.map(i => (uv[i * 2] / 65535) * S),
      // pictures are stored top row first, the layout counts from below
      Z = v.map(i => (1 - uv[i * 2 + 1] / 65535) * S),
      Q = v.map(i => [0, 1, 2].map(a => pos(i, a))),
      G = v.map(i => spread(k, w, i)),
      V = v.map(i => [0, 1, 2].map(a => nr[i * 4 + a] / 127)),
      den = (Z[1] - Z[2]) * (X[0] - X[2]) + (X[2] - X[1]) * (Z[0] - Z[2]);
    if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(...Z) - 1)); y <= Math.min(S - 1, Math.ceil(Math.max(...Z) + 1)); y++)
      for (let x = Math.max(0, Math.floor(Math.min(...X) - 1)); x <= Math.min(S - 1, Math.ceil(Math.max(...X) + 1)); x++) {
        const a = ((Z[1] - Z[2]) * (x + 0.5 - X[2]) + (X[2] - X[1]) * (y + 0.5 - Z[2])) / den,
          b = ((Z[2] - Z[0]) * (x + 0.5 - X[2]) + (X[0] - X[2]) * (y + 0.5 - Z[2])) / den,
          c = 1 - a - b,
          o = y * S + x,
          inside = Math.min(a, b, c) > -0.001;
        if (!inside && (on[o] === 2 || Math.min(a, b, c) < -0.6)) continue;
        const at_ = e => Q[0][e] * a + Q[1][e] * b + Q[2][e] * c,
          m = Object.fromEntries(['leg', 'head', 'tail', 'ear'].map(n => [n, Math.min(1, Math.max(0, G[0][n] * a + G[1][n] * b + G[2][n] * c))]));
        img.set(coat(at_(0), at_(1), at_(2), m, V[0][2] * a + V[1][2] * b + V[2][2] * c), o * 3);
        on[o] = inside ? 2 : 1;
      }
  }
  // how light a hair is against the hairs round it. Only over painted ground, so the grey between the pieces does not leak in
  const R = Math.round(S / 90),
    I = new Float64Array((S + 1) * (S + 1)),
    K = new Float64Array((S + 1) * (S + 1));
  for (let y = 0; y < S; y++)
    for (let x = 0, a = 0, b = 0; x < S; x++) {
      const o = y * S + x;
      if (on[o]) (a += Y[o]), b++;
      I[(y + 1) * (S + 1) + x + 1] = I[y * (S + 1) + x + 1] + a;
      K[(y + 1) * (S + 1) + x + 1] = K[y * (S + 1) + x + 1] + b;
    }
  const sum = (M, x0, y0, x1, y1) => M[y1 * (S + 1) + x1] - M[y0 * (S + 1) + x1] - M[y1 * (S + 1) + x0] + M[y0 * (S + 1) + x0],
    res = new Uint8Array(S * S * 3);
  for (let y = 0; y < S; y++)
    for (let x = 0; x < S; x++) {
      const o = y * S + x,
        r = wolf[o * 3],
        g = wolf[o * 3 + 1],
        b = wolf[o * 3 + 2];
      if (!on[o]) {
        res.set([150, 90, 52], o * 3);
        continue;
      }
      const box = [Math.max(0, x - R), Math.max(0, y - R), Math.min(S, x + R + 1), Math.min(S, y + R + 1)],
        mean = sum(I, ...box) / Math.max(1, sum(K, ...box)),
        d = Math.min(1.55, Math.max(0.5, (Y[o] + 6) / (mean + 6))),
        // bare skin stays what it was: nose, pads, claws, gums
        bare = Math.max(ss(46, 26, mean), ss(1.55, 1.9, (r + 4) / (g + 4)));
      for (let a = 0; a < 3; a++) {
        const c = img[o * 3 + a] * mix(1, d, 0.85);
        res[o * 3 + a] = Math.max(3, Math.min(250, mix(c, [r, g, b][a], bare)));
      }
    }
  const save = (f, s, extra) =>
    execFileSync(
      'ffmpeg',
      ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${S}x${S}`, '-i', '-', '-vf', `scale=${s}:${s}:flags=area`, ...extra, f],
      { input: Buffer.from(res) },
    );
  save(OUT + '/fox_color.jpg', S, ['-q:v', '4']);
  save(OUT + '/fox_color_s.jpg', S / 2, ['-q:v', '4']);
  for (const [f, s] of [['fox_normal.jpg', S], ['fox_normal_s.jpg', S / 2]]) execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', SRC + 'wolf_normal.webp', '-vf', `scale=${s}:${s}:flags=area`, '-q:v', '4', OUT + '/' + f]); // prettier-ignore
  console.log(
    ['fox_color.jpg', 'fox_color_s.jpg', 'fox_normal.jpg', 'fox_normal_s.jpg'].map(f => f + ' ' + (fs.statSync(OUT + '/' + f).size >> 10) + ' KB').join(', '),
  );
}
