// The solid shape of an elk, read off its own skin once at the start, so it fits whatever body the animal has.
// Flesh: a grid around the resting body that knows for every point how far it is to the skin and which bones carry it. A point in the
// world is carried back into that grid through the bones it would hang on, so the shape bends with the animal.
// Antlers: chains of round segments along the beams and tines.

const H = 0.025, // grid cell, metres
  PAD = 0.1,
  UNIT = 0.0025; // one step of the stored distance: a byte reaches 31 cm
// which group of the body a bone belongs to: contacts are answered differently by a head, a neck, a trunk and a leg
export const HEAD = 0,
  NECK = 1,
  TRUNK = 2,
  LEG = 3; // and up: LEG + 0..3 = left hind, left fore, right hind, right fore
const groupOf = n =>
  /^(head|jaw|ear|lid|tongue|lip|nos)/.test(n)
    ? HEAD
    : /^(neck|mane|throat)/.test(n)
      ? NECK
      : /^(tib|mtar|hpas|hhoof)/.test(n)
        ? LEG + (n.endsWith('L') ? 0 : 2)
        : /^(rad|mcar|fpas|fhoof)/.test(n)
          ? LEG + (n.endsWith('L') ? 1 : 3)
          : TRUNK;
export const REGION = n =>
  /^(head|jaw|ear|lid|tongue|lip|nos)/.test(n)
    ? 'head'
    : /^(neck|mane|throat)/.test(n)
      ? 'neck'
      : /^(scap|hum|tri|chest)/.test(n)
        ? 'shoulder'
        : /^(rad|mcar|fpas|fhoof)/.test(n)
          ? n.endsWith('L')
            ? 'lf'
            : 'rf'
          : /^(tib|mtar|hpas|hhoof)/.test(n)
            ? n.endsWith('L')
              ? 'lh'
              : 'rh'
            : /^(hips|fem|glu|tail)/.test(n)
              ? 'rump'
              : 'flank';

const made = new WeakMap();
// Shapes measured beforehand (tests/hullbake.mjs), each under the checksum of the skin it was read off. Any other skin is measured here.
const known = new Map();
async function learn(file, calm) {
  try {
    const { HULLS, DATA } = await import(file),
      one = async k => known.set(+k, steps({ ...HULLS[k], raw: await inflate(DATA[k]) }));
    if (!calm) await Promise.all(Object.keys(HULLS).map(one));
    // somebody is playing already: one after the other, with room for a picture in between
    else
      for (const k of Object.keys(HULLS)) {
        await new Promise(r => setTimeout(r, 30));
        await one(k);
      }
  } catch {
    // no such file, or a browser that cannot unpack it: it only takes longer
  }
}
await learn('../assets/elk-hulls.js');
// the shapes of the animals that are no elks: they come later, and so may this
let asked = null,
  learned = false;
export const learnWild = () => (asked ??= learn('../assets/wild-hulls.js', true).then(() => (learned = true)));
async function inflate(s) {
  let b = Uint8Array.fromBase64?.(s);
  if (!b) {
    const t = atob(s);
    b = new Uint8Array(t.length);
    for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i);
  }
  return new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer();
}
// distances are written down as the step from the cell before
function steps(k) {
  if (k.nx) for (let D = new Int8Array(k.raw, 0, k.nx * k.ny * k.nz), i = 1; i < D.length; i++) D[i] += D[i - 1];
  return k;
}
// e: the Elk. Shapes are shared by all animals with the same skin
export const hullOf = e => whole(shaping(e));
// is its shape there already?
export const shaped = e => {
  const h = made.get(e.skin.geometry.attributes.position);
  return !!h && (!e.antlers || !!h.horns);
};
// The same in small pieces, for somebody who turns up while the game is running: every next() is a fraction of a millisecond.
// An animal nobody has measured beforehand takes some 200 of them
export function* shaping(e) {
  const g = e.skin.geometry,
    key = g.attributes.position; // coarser versions of a skin share its points
  let h = made.get(key);
  if (!h) {
    const k = known.get(yield* sum(...skinOf(e)));
    yield;
    h = unpack(k, e.rig) || (yield* flesh(g, e.rig));
    made.set(key, h);
  }
  h.touch ??= eared(h, e);
  if (e.antlers && !h.horns) {
    const k = known.get(yield* sum(...hornOf(e)));
    yield;
    h.horns = unhorn(k) || (yield* antlers(finest(e), e.rig));
  }
  return h;
}
// The ears are a mesh of their own: the tip of each and a point on either edge go with the points of the head, and a ball goes around them.
// Only for what touches; a fall ends on the skin alone (h.pts)
function eared(h, e) {
  const g = e.K?.parts?.ears || e.ears?.geometry,
    { ix, rest } = e.rig,
    T = h.pts,
    add = [];
  h.round = [...h.balls]; // the balls around the bones, and around the ears
  if (!g?.attributes.skinIndex) return T;
  const P = g.attributes.position.array,
    K = g.attributes.skinIndex.array,
    W = g.attributes.skinWeight.array;
  for (const j of [ix.earL, ix.earR]) {
    if (j === undefined) continue;
    const o = rest[j],
      far = (f, a = -1) => {
        for (let i = 0, best = 0; i < P.length / 3; i++) {
          let w = 0;
          for (let q = 0; q < 4; q++) if (K[i * 4 + q] === j) w += W[i * 4 + q];
          const d = w > 0.9 ? f(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]) : 0;
          if (d > best) (best = d), (a = i);
        }
        return a;
      },
      from = i => (x, y, z) => Math.hypot(x - P[i * 3], y - P[i * 3 + 1], z - P[i * 3 + 2]),
      tip = far((x, y, z) => Math.hypot(x - o.x, y - o.y, z - o.z));
    if (tip < 0) continue;
    const c = [o.x, o.y, o.z].map((v, a) => v * 0.45 + P[tip * 3 + a] * 0.55),
      half = f => (x, y, z) => (Math.abs(Math.hypot(x - o.x, y - o.y, z - o.z) - Math.hypot(c[0] - o.x, c[1] - o.y, c[2] - o.z)) < 0.03 ? f(x, y, z) : 0),
      one = far(half((x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]))),
      two = one < 0 ? -1 : far(half(from(one)));
    let r = 0;
    for (const i of [tip, one, two]) {
      if (i < 0) continue;
      add.push({ j, o, x: P[i * 3], y: P[i * 3 + 1], z: P[i * 3 + 2] });
      r = Math.max(r, from(i)(...c));
    }
    h.round.push({ b: j, x: c[0] - o.x, y: c[1] - o.y, z: c[2] - o.z, r: r + 0.01, g: HEAD });
  }
  const m = add.length,
    at = T.first[1],
    out = { n: T.n + m, first: T.first.map((f, g) => (g ? f + m : f)), ears: m };
  for (const [k, w] of [
    ['bone', 4],
    ['w', 4],
    ['off', 12],
    ['group', 1],
    ['rest', 3],
  ]) {
    const a = (out[k] = new T[k].constructor(out.n * w));
    a.set(T[k].subarray(0, at * w));
    a.set(T[k].subarray(at * w), (at + m) * w);
  }
  add.forEach((q, i) => {
    const k = at + i;
    out.bone.fill(q.j, k * 4, k * 4 + 4);
    out.w.set([1, 0, 0, 0], k * 4);
    out.off.set([q.x - q.o.x, q.y - q.o.y, q.z - q.o.z], k * 12);
    out.group[k] = HEAD;
    out.rest.set([q.x, q.y, q.z], k * 3);
  });
  return out;
}
// The tests in Node play without a pause between two pictures and nobody looks: there everything is done at once
export const pace = { calm: !globalThis.process?.versions?.node };
// are the shapes of the animals that come later unpacked? Asks for them, too
export const wildReady = () => (learnWild(), learned);
function whole(work) {
  for (;;) {
    const { done, value } = work.next();
    if (done) return value;
  }
}
// the antlers as they are close up, whatever is on the screen at the moment
const finest = e => e.K?.parts?.antlers || e.antlers.geometry.userData?.lod?.[0] || e.antlers.geometry;
const joints = r => Float32Array.from(r.rest.flatMap(p => [p.x, p.y, p.z])),
  skinOf = e => ['position', 'normal', 'skinIndex', 'skinWeight'].map(n => e.skin.geometry.attributes[n].array).concat(joints(e.rig)),
  hornOf = e => [finest(e).attributes.position.array, finest(e).attributes.normal.array, finest(e).index.array, joints(e.rig)];
function* sum(...arrays) {
  let a = 2166136261,
    b = 5381;
  for (const x of arrays) {
    const v = new Uint16Array(x.buffer, x.byteOffset, x.byteLength >> 1);
    for (let i = 0; i < v.length; ) {
      for (const to = Math.min(v.length, i + 65536); i < to; i++) {
        a = Math.imul(a ^ v[i], 16777619);
        b = (Math.imul(b, 33) + v[i]) | 0;
      }
      yield;
    }
    a = Math.imul(a ^ v.length, 16777619);
  }
  return (a >>> 0) * 2097152 + (b >>> 11);
}
// what a baked shape is made of, one after the other in its bytes
const FLESH = (m, n) => [
    ['D', Int8Array, m],
    ['A', Uint8Array, m],
    ['B', Uint8Array, m],
    ['U', Uint8Array, m],
    ['w', Float32Array, n * 4],
    ['off', Float32Array, n * 12],
    ['rest', Float32Array, n * 3],
    ['bone', Uint8Array, n * 4],
    ['group', Uint8Array, n],
  ],
  HORNS = (m, n) => [
    ['seg', Float32Array, m * 8],
    ['ball', Float32Array, n * 4],
  ];
function read(raw, list) {
  const o = {};
  let at = 0;
  for (const [k, T, n] of list) {
    at = Math.ceil(at / 4) * 4;
    o[k] = new T(raw, at, n);
    at += n * T.BYTES_PER_ELEMENT;
  }
  return o;
}
function unpack(k, rig) {
  if (!k) return null;
  const { nx, ny, nz, o, first, n, balls } = k,
    { D, A, B, U, ...pts } = read(k.raw, FLESH(nx * ny * nz, n));
  return {
    ...{ o, nx, ny, nz, X: nx, XY: nx * ny, D, A, B, U },
    ...{ group: rig.names.map(groupOf), region: rig.names.map(REGION), pts: { n, first, ...pts }, horns: null, balls },
  };
}
const unhorn = k => k && { ...read(k.raw, HORNS(k.segs, k.n)), branch: k.branch, n: k.n, x: k.x, y: k.y, z: k.z, r: k.r };
// for the baking: the shapes of an animal measured afresh, as [checksum, numbers, bytes] each
export function bake(e) {
  const pack = (o, list) => {
      const b = new Uint8Array(list.reduce((a, [, T, n]) => Math.ceil(a / 4) * 4 + n * T.BYTES_PER_ELEMENT, 0)),
        to = read(b.buffer, list);
      for (const [k] of list) to[k].set(o[k]);
      return [b, to];
    },
    { D, A, B, U, pts, o, nx, ny, nz, balls } = whole(flesh(e.skin.geometry, e.rig)),
    [b, to] = pack({ D, A, B, U, ...pts }, FLESH(D.length, pts.n));
  for (let i = D.length - 1; i > 0; i--) to.D[i] = D[i] - D[i - 1];
  const out = [[whole(sum(...skinOf(e))), { nx, ny, nz, o, n: pts.n, first: pts.first, balls }, b]];
  if (e.antlers) {
    const { seg, ball, ...h } = whole(antlers(finest(e), e.rig)),
      segs = seg.length / 8;
    out.push([whole(sum(...hornOf(e))), { segs, ...h }, pack({ seg, ball }, HORNS(segs, h.n))[0]]);
  }
  return out;
}

function* flesh(g, rig) {
  const P = g.attributes.position.array,
    N = g.attributes.normal.array,
    K = g.attributes.skinIndex.array,
    W = g.attributes.skinWeight.array,
    n = P.length / 3,
    names = rig.names,
    group = names.map(groupOf),
    lo = [9, 9, 9],
    hi = [-9, -9, -9],
    main = new Uint8Array(n); // which of its four bones carries a point most, 9 = a broken point, left out
  for (let i = 0; i < n; i++) {
    if (!(i % 4096)) yield;
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2];
    if (!(Math.abs(x) + Math.abs(y) + Math.abs(z) < 9)) {
      main[i] = 9;
      continue;
    }
    if (x < lo[0]) lo[0] = x;
    if (y < lo[1]) lo[1] = y;
    if (z < lo[2]) lo[2] = z;
    if (x > hi[0]) hi[0] = x;
    if (y > hi[1]) hi[1] = y;
    if (z > hi[2]) hi[2] = z;
    let a = 0;
    for (let q = 1; q < 4; q++) if (W[i * 4 + q] > W[i * 4 + a]) a = q;
    main[i] = a;
  }
  const o = lo.map(x => x - PAD),
    nx = Math.ceil((hi[0] - lo[0] + 2 * PAD) / H) + 1,
    ny = Math.ceil((hi[1] - lo[1] + 2 * PAD) / H) + 1,
    nz = Math.ceil((hi[2] - lo[2] + 2 * PAD) / H) + 1,
    X = nx,
    XY = nx * ny,
    m = XY * nz,
    C = new Float64Array(n * 3), // the points in cells
    id = new Int32Array(m).fill(-1), // nearest skin point
    d2 = new Float32Array(m).fill(1e9);
  // every skin point tells the cells around it how near it is; then the word is passed on, forwards and backwards through the grid
  for (let i = 0; i < n; i++) {
    if (!(i % 1024)) yield;
    if (main[i] > 3) continue;
    const x = (C[i * 3] = (P[i * 3] - o[0]) / H),
      y = (C[i * 3 + 1] = (P[i * 3 + 1] - o[1]) / H),
      z = (C[i * 3 + 2] = (P[i * 3 + 2] - o[2]) / H),
      a = Math.round(x),
      b = Math.round(y),
      c = Math.round(z);
    for (let k = c - 1; k <= c + 1; k++)
      for (let j = b - 1; j <= b + 1; j++)
        for (let q = a - 1, e = q + j * X + k * XY; q <= a + 1; q++, e++) {
          const u = q - x,
            v = j - y,
            w = k - z,
            d = u * u + v * v + w * w;
          if (d < d2[e]) {
            d2[e] = d;
            id[e] = i;
          }
        }
  }
  for (const way of [1, -1]) {
    const by = [1, X, XY, X + 1, X - 1, XY + X].map(e => -e * way),
      n0 = way > 0 ? 1 : 0; // the side it comes from has nobody before it
    for (let c = 0; c < nz - 1; c++) {
      yield;
      for (let b = 0; b < ny - 1; b++) {
        const k = way > 0 ? c + n0 : nz - 2 - c,
          j = way > 0 ? b + n0 : ny - 2 - b;
        for (let a = 0, i = way > 0 ? 1 : nx - 2, e = i + j * X + k * XY; a < nx - 2; a++, i += way, e += way) {
          let own = id[e],
            d0 = d2[e];
          for (let q = 0; q < 6; q++) {
            const s = id[e + by[q]];
            if (s < 0 || s === own) continue;
            const u = C[s * 3] - i,
              v = C[s * 3 + 1] - j,
              w = C[s * 3 + 2] - k,
              d = u * u + v * v + w * w;
            if (d < d0) {
              d0 = d2[e] = d;
              d0 = d2[e];
              own = s;
            }
          }
          id[e] = own;
        }
      }
    }
  }
  yield;
  // the two bones that carry each point most
  const pa = new Uint8Array(n),
    pb = new Uint8Array(n),
    pu = new Uint8Array(n);
  for (let s = 0; s < n; s++) {
    const a = main[s];
    if (a > 3) continue;
    let b = a ? 0 : 1;
    for (let q = 0; q < 4; q++) if (q !== a && W[s * 4 + q] > W[s * 4 + b]) b = q;
    const wa = W[s * 4 + a],
      wb = W[s * 4 + b];
    pa[s] = K[s * 4 + a];
    pb[s] = wb > 0 ? K[s * 4 + b] : pa[s];
    pu[s] = Math.round((255 * wa) / (wa + wb || 1));
  }
  const D = new Int8Array(m).fill(127),
    A = new Uint8Array(m),
    B = new Uint8Array(m),
    U = new Uint8Array(m); // share of bone A, the rest is bone B
  for (let k = 0, e = 0; k < nz; k++) {
    if (!(k % 4)) yield;
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, e++) {
        const s = id[e];
        if (s < 0) continue;
        const x = o[0] + i * H - P[s * 3],
          y = o[1] + j * H - P[s * 3 + 1],
          z = o[2] + k * H - P[s * 3 + 2],
          t = x * N[s * 3] + y * N[s * 3 + 1] + z * N[s * 3 + 2],
          l = Math.sqrt(x * x + y * y + z * z);
        // close to the skin the plane through the nearest skin point is exact, further out the distance to it is
        const f = Math.min(1, Math.max(0, (l - 0.02) / 0.03));
        D[e] = Math.max(-127, Math.min(127, Math.round((t + (Math.sign(t) * l - t) * f) / UNIT)));
        A[e] = pa[s];
        B[e] = pb[s];
        U[e] = pu[s];
      }
  }
  const pts = yield* feelers(P, K, W, n, group, rig, main, lo, hi),
    balls = yield* blobs(P, K, W, n, group, rig, main);
  return {
    o,
    nx,
    ny,
    nz,
    X,
    XY,
    D,
    A,
    B,
    U,
    group,
    region: names.map(REGION),
    pts,
    horns: null,
    balls,
  };
}

// points on the skin that feel for others: spread evenly, closer together where the body is thin or pointed
function* feelers(P, K, W, n, group, rig, main, lo, hi) {
  const pick = [],
    gap = [0.05, 0.075, 0.085, 0.045, 0.045, 0.045, 0.045],
    cell = 0.09,
    X = Math.floor((hi[0] - lo[0]) / cell) + 3,
    XY = X * (Math.floor((hi[1] - lo[1]) / cell) + 3),
    first = new Int32Array(XY * (Math.floor((hi[2] - lo[2]) / cell) + 3)).fill(-1), // the points picked in each cell, one leads to the next
    next = new Int32Array(n);
  const part = i => group[K[i * 4 + main[i]]];
  // in an order that jumps all over the body
  const ord = new Int32Array(n).fill(-1);
  if (n % 7919) for (let i = 0; i < n; i++) ord[(i * 7919) % n] = i;
  else ord.set([...ord.keys()].sort((a, b) => ((a * 7919) % n) - ((b * 7919) % n)));
  let k = 0;
  for (const i of ord) {
    if (!(k++ % 2048)) yield;
    if (main[i] > 3) continue;
    const x = P[i * 3],
      y = P[i * 3 + 1],
      z = P[i * 3 + 2],
      r = gap[part(i)],
      e = Math.floor((x - lo[0]) / cell) + 1 + (Math.floor((y - lo[1]) / cell) + 1) * X + (Math.floor((z - lo[2]) / cell) + 1) * XY;
    let ok = true;
    for (let c = -XY; ok && c <= XY; c += XY)
      for (let b = -X; ok && b <= X; b += X)
        for (let a = -1; ok && a < 2; a++)
          for (let j = first[e + a + b + c]; j >= 0; j = next[j]) {
            const u = P[j * 3] - x,
              v = P[j * 3 + 1] - y,
              w = P[j * 3 + 2] - z;
            if (u * u + v * v + w * w < r * r) {
              ok = false;
              break;
            }
          }
    if (!ok) continue;
    next[i] = first[e];
    first[e] = i;
    pick.push(i);
  }
  pick.sort((a, b) => part(a) - part(b));
  const c = pick.length,
    out = {
      n: c,
      bone: new Uint8Array(c * 4),
      w: new Float32Array(c * 4),
      off: new Float32Array(c * 12),
      group: new Uint8Array(c),
      first: Array(9).fill(c),
      rest: new Float32Array(c * 3),
    };
  pick.forEach((i, j) => {
    const g = part(i);
    out.group[j] = g;
    out.first[g] = Math.min(out.first[g], j);
    let s = 0;
    for (let q = 0; q < 4; q++) s += W[i * 4 + q];
    for (let a = 0; a < 3; a++) out.rest[j * 3 + a] = P[i * 3 + a];
    for (let q = 0; q < 4; q++) {
      const b = K[i * 4 + q],
        r = rig.rest[b];
      out.bone[j * 4 + q] = b;
      out.w[j * 4 + q] = W[i * 4 + q] / s;
      out.off[j * 12 + q * 3] = P[i * 3] - r.x;
      out.off[j * 12 + q * 3 + 1] = P[i * 3 + 1] - r.y;
      out.off[j * 12 + q * 3 + 2] = P[i * 3 + 2] - r.z;
    }
  });
  for (let g = 7; g >= 0; g--) out.first[g] = Math.min(out.first[g], out.first[g + 1]);
  return out;
}

// a rough ball around what hangs on each bone, for looking away early
function* blobs(P, K, W, n, group, rig, main) {
  const J = rig.n,
    c = new Float32Array(J * 3),
    r = new Float32Array(J),
    k = new Float32Array(J),
    lo = new Float32Array(J * 3).fill(9),
    hi = new Float32Array(J * 3).fill(-9);
  for (let i = 0; i < n; i++) {
    if (!(i % 4096)) yield;
    for (let q = 0; q < 4 && main[i] < 4; q++)
      if (W[i * 4 + q] > 0.3) {
        const b = K[i * 4 + q];
        k[b]++;
        for (let a = 0; a < 3; a++) {
          const v = P[i * 3 + a];
          if (v < lo[b * 3 + a]) lo[b * 3 + a] = v;
          if (v > hi[b * 3 + a]) hi[b * 3 + a] = v;
        }
      }
  }
  for (let e = 0; e < J * 3; e++) c[e] = (lo[e] + hi[e]) / 2;
  for (let i = 0; i < n; i++) {
    if (!(i % 4096)) yield;
    for (let q = 0; q < 4 && main[i] < 4; q++)
      if (W[i * 4 + q] > 0.3) {
        const b = K[i * 4 + q],
          x = P[i * 3] - c[b * 3],
          y = P[i * 3 + 1] - c[b * 3 + 1],
          z = P[i * 3 + 2] - c[b * 3 + 2];
        if (x * x + y * y + z * z > r[b] * r[b] * 0.999999) r[b] = Math.max(r[b], Math.hypot(x, y, z));
      }
  }
  const balls = [];
  for (let b = 0; b < J; b++)
    if (k[b] > 8) balls.push({ b, x: c[b * 3] - rig.rest[b].x, y: c[b * 3 + 1] - rig.rest[b].y, z: c[b * 3 + 2] - rig.rest[b].z, r: r[b], g: group[b] });
  return balls;
}

// Beams and tines. Every skin point of an antler is moved to the middle of the branch it sits on (the biggest ball that touches it from
// inside). Walking outwards from the skull over those middles, the points that lie equally far form a ring, the rings strung together are
// the branch, and where a ring falls apart the antler forks.
function* antlers(g, rig) {
  const P = g.attributes.position.array,
    N = g.attributes.normal.array,
    T = g.index.array,
    n = P.length / 3,
    ref = new Int32Array(n),
    at = [],
    nm = [],
    seen = new Map(),
    J = rig.rest[rig.ix.head],
    CELL = 0.03;
  // points that lie on top of each other are one
  for (let i = 0; i < n; i++) {
    if (!(i % 1024)) yield;
    const k = ((Math.round(P[i * 3] * 2000) + 16384) * 32768 + Math.round(P[i * 3 + 1] * 2000) + 16384) * 32768 + Math.round(P[i * 3 + 2] * 2000) + 16384;
    let j = seen.get(k);
    if (j == null) {
      seen.set(k, (j = at.length));
      at.push([P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]);
      nm.push([0, 0, 0]);
    }
    for (let a = 0; a < 3; a++) nm[j][a] += N[i * 3 + a];
    ref[i] = j;
  }
  yield;
  const m = at.length,
    near = Array.from({ length: m }, () => []),
    mid = [],
    rad = new Float32Array(m);
  for (let t = 0; t < T.length; t += 3)
    for (let a = 0; a < 3; a++) {
      const p = ref[T[t + a]],
        q = ref[T[t + ((a + 1) % 3)]];
      if (p !== q) {
        near[p].push(q);
        near[q].push(p);
      }
    }
  yield;
  // the points sorted into boxes: those of box e are list[from[e]] to list[from[e + 1] - 1]
  const low = [1e9, 1e9, 1e9],
    top = [-1e9, -1e9, -1e9];
  for (const p of at) for (let a = 0; a < 3; a++) (low[a] = Math.min(low[a], Math.floor(p[a] / CELL))), (top[a] = Math.max(top[a], Math.floor(p[a] / CELL)));
  const [nx, ny, nz] = top.map((x, a) => x - low[a] + 1),
    box = p => Math.floor(p[0] / CELL) - low[0] + nx * (Math.floor(p[1] / CELL) - low[1] + ny * (Math.floor(p[2] / CELL) - low[2])),
    from = new Int32Array(nx * ny * nz + 1),
    list = new Int32Array(m),
    Q = new Float64Array(m * 3);
  for (const p of at) from[box(p) + 1]++;
  for (let e = 1; e < from.length; e++) from[e] += from[e - 1];
  const put = from.slice();
  at.forEach((p, i) => {
    const e = put[box(p)]++;
    list[e] = i;
    Q.set(p, e * 3);
  });
  for (let i = 0; i < m; i++) {
    if (!(i % 64)) yield;
    const p = at[i],
      l = Math.hypot(...nm[i]) || 1,
      u = nm[i].map(x => x / l);
    let r = 0.075,
      c = p;
    for (let it = 0; it < 8; it++) {
      c = [p[0] - u[0] * r, p[1] - u[1] * r, p[2] - u[2] * r];
      let d = r - 0.0008,
        hit = -1;
      const [cx, cy, cz] = c,
        x1 = Math.min(top[0], Math.floor((cx + r) / CELL)),
        y1 = Math.min(top[1], Math.floor((cy + r) / CELL)),
        z1 = Math.min(top[2], Math.floor((cz + r) / CELL));
      d *= d;
      for (let x = Math.max(low[0], Math.floor((cx - r) / CELL)); x <= x1; x++) {
        const ax = Math.max(x * CELL - cx, cx - (x + 1) * CELL, 0);
        for (let y = Math.max(low[1], Math.floor((cy - r) / CELL)); y <= y1; y++) {
          const ay = Math.max(y * CELL - cy, cy - (y + 1) * CELL, 0);
          for (let z = Math.max(low[2], Math.floor((cz - r) / CELL)); z <= z1; z++) {
            const az = Math.max(z * CELL - cz, cz - (z + 1) * CELL, 0);
            if (ax * ax + ay * ay + az * az > d + 1e-9) continue; // nothing in this box can be nearer
            const e = x - low[0] + nx * (y - low[1] + ny * (z - low[2]));
            for (let q = from[e], f = from[e + 1]; q < f; q++) {
              const vx = Q[q * 3] - cx,
                vy = Q[q * 3 + 1] - cy,
                vz = Q[q * 3 + 2] - cz,
                w = vx * vx + vy * vy + vz * vz;
              if (w < d && list[q] !== i) {
                d = w;
                hit = list[q];
              }
            }
          }
        }
      }
      if (hit < 0) break;
      const h = at[hit],
        vx = p[0] - h[0],
        vy = p[1] - h[1],
        vz = p[2] - h[2],
        s = vx * u[0] + vy * u[1] + vz * u[2];
      if (s < 1e-4) break;
      r = Math.max(0.002, Math.min(r * 0.98, (vx * vx + vy * vy + vz * vz) / (2 * s)));
    }
    mid[i] = c;
    rad[i] = r;
  }
  const len = (a, b) => Math.hypot(mid[a][0] - mid[b][0], mid[a][1] - mid[b][1], mid[a][2] - mid[b][2]),
    STEP = 0.03,
    chains = [];
  for (const side of [1, -1]) {
    let s = -1,
      best = 9;
    for (let i = 0; i < m; i++)
      if (at[i][0] * side > 0.004) {
        const d = Math.hypot(at[i][0], at[i][1] - J.y, at[i][2] - J.z);
        if (d < best) {
          best = d;
          s = i;
        }
      }
    if (s < 0) continue;
    // how far every point is from the skull along the antler; the nearest one that is still open goes first
    const D = new Float64Array(m).fill(1e9),
      open = [[0, s]];
    D[s] = 0;
    for (let k = 0; open.length; k++) {
      if (!(k % 512)) yield;
      const [d, i] = open[0],
        last = open.pop();
      if (open.length) {
        let b = 0;
        for (let k = 1; k < open.length; k = b * 2 + 1) {
          if (k + 1 < open.length && open[k + 1][0] < open[k][0]) k++;
          if (open[k][0] >= last[0]) break;
          open[b] = open[k];
          b = k;
        }
        open[b] = last;
      }
      if (d > D[i]) continue;
      for (const j of near[i]) {
        const e = d + len(i, j);
        if (e < D[j] - 1e-9) {
          D[j] = e;
          let b = open.length;
          for (let k = (b - 1) >> 1; b && open[k][0] > e; b = k, k = (b - 1) >> 1) open[b] = open[k];
          open[b] = [e, j];
        }
      }
    }
    yield;
    const ring = new Int32Array(m).fill(-1),
      rings = [],
      bin = i => Math.floor(D[i] / STEP);
    for (let i = 0; i < m; i++) {
      if (D[i] > 1e8 || ring[i] >= 0) continue;
      const r = { k: bin(i), v: [i], up: null, kids: [], c: [0, 0, 0], r: 0, d: 0 },
        no = rings.push(r) - 1;
      ring[i] = no;
      for (let q = 0; q < r.v.length; q++)
        for (const j of near[r.v[q]])
          if (ring[j] < 0 && Math.abs(D[j] - D[i]) < STEP && bin(j) === r.k) {
            ring[j] = no;
            r.v.push(j);
          }
      for (const v of r.v) {
        for (let a = 0; a < 3; a++) r.c[a] += mid[v][a] / r.v.length;
        r.r += rad[v] / r.v.length;
        r.d += D[v] / r.v.length;
      }
    }
    yield;
    // each ring hangs on the nearest ring further in that it is grown together with
    for (const r of rings) {
      let b = 1e9;
      for (const v of r.v)
        for (const j of near[v]) {
          const u = rings[ring[j]];
          if (u !== r && u.d < r.d - 1e-6 && r.d - u.d + 0.1 * (u.v.length < 4) < b) {
            b = r.d - u.d + 0.1 * (u.v.length < 4);
            r.up = u;
          }
        }
    }
    yield;
    chains.push(...branches(rings, J));
  }
  yield;
  return tubes(chains);
}
// from a tree of rings to a list of branches, each a string of points [x, y, z, radius] measured from the head joint
function branches(rings, J) {
  const good = r => r.v.length > 3 || !r.up,
    out = [];
  for (const r of rings) while (r.up && !good(r.up)) r.up = r.up.up;
  const keep = rings.filter(good);
  for (const r of keep) if (r.up) r.up.kids.push(r);
  const depth = r => (r.deep ??= Math.max(0, ...r.kids.map(k => depth(k) + k.d - r.d))),
    point = r => [r.c[0] - J.x, r.c[1] - J.y, r.c[2] - J.z, r.r];
  const walk = (r, line) => {
    for (;;) {
      line.push(point(r));
      const kids = r.kids.filter(k => depth(k) + k.d - r.d > 0.045).sort((a, b) => depth(b) + b.d - depth(a) - a.d);
      for (const k of kids.slice(1)) walk(k, [point(r)]); // a tine starts inside the beam
      if (!kids.length) {
        // out to the very tip
        for (let k = r.kids[0]; k; k = k.kids[0]) line.push(point(k));
        break;
      }
      r = kids[0];
    }
    if (line.length > 1) out.push(line);
  };
  const root = keep.find(r => !r.up);
  if (root) walk(root, []);
  return out;
}
// fewer points where a branch runs straight; then flat arrays, a ball around every branch, and balls strung along it for feeling flesh
function tubes(chains) {
  const seg = [],
    branch = [],
    ball = [];
  for (const line of chains) {
    const keep = [0];
    for (let i = 0; i < line.length - 1; ) {
      let j = i + 1;
      for (let e = i + 2; e < line.length; e++) {
        const a = line[i],
          b = line[e],
          L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
        if (L > 0.13) break;
        let bad = false;
        for (let q = i + 1; q < e; q++) {
          const t = ((line[q][0] - a[0]) * (b[0] - a[0]) + (line[q][1] - a[1]) * (b[1] - a[1]) + (line[q][2] - a[2]) * (b[2] - a[2])) / (L * L || 1),
            off = Math.hypot(...[0, 1, 2].map(k => a[k] + (b[k] - a[k]) * t - line[q][k]));
          if (off > 0.0025 || Math.abs(a[3] + (b[3] - a[3]) * t - line[q][3]) > 0.0025) bad = true;
        }
        if (bad) break;
        j = e;
      }
      keep.push((i = j));
    }
    const pts = keep.map(i => line[i]),
      c = [0, 1, 2].map(a => (Math.min(...pts.map(p => p[a])) + Math.max(...pts.map(p => p[a]))) / 2),
      i0 = seg.length / 8;
    for (let i = 1; i < pts.length; i++) {
      seg.push(...pts[i - 1], ...pts[i]);
      const a = pts[i - 1],
        b = pts[i],
        L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]),
        k = Math.max(1, Math.round(L / 0.03));
      for (let q = 1; q <= k; q++) ball.push(...[0, 1, 2, 3].map(e => a[e] + ((b[e] - a[e]) * q) / k));
    }
    branch.push({
      from: i0,
      to: seg.length / 8,
      x: c[0],
      y: c[1],
      z: c[2],
      r: Math.max(...pts.map(p => Math.hypot(p[0] - c[0], p[1] - c[1], p[2] - c[2]) + p[3])),
    });
  }
  let c = [0, 0, 0],
    lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (let i = 0; i < ball.length; i++) if (i % 4 < 3) (lo[i % 4] = Math.min(lo[i % 4], ball[i])), (hi[i % 4] = Math.max(hi[i % 4], ball[i]));
  c = lo.map((x, a) => (x + hi[a]) / 2);
  let r = 0;
  for (let i = 0; i < ball.length; i += 4) r = Math.max(r, Math.hypot(ball[i] - c[0], ball[i + 1] - c[1], ball[i + 2] - c[2]) + ball[i + 3]);
  return { seg: new Float32Array(seg), branch, ball: new Float32Array(ball), n: ball.length / 4, x: c[0], y: c[1], z: c[2], r };
}
