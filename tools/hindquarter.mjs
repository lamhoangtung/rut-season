// The hindquarter as one sees it from behind: thighs that touch far down, an inner line that runs in a curve to a hand above the
// hock, hocks that lean towards each other. Points only move sideways, so counts, order, weights and texture places stay.
//   node hindquarter.mjs <in elk-mesh.js> <out elk-mesh.js>     run it once after reshape.mjs, then bake_kinds.mjs
// kinds.mjs calls fuller() again for cow and calf, whose legs stand differently.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';

const lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
  ss = (a, b, x) => {
    const t = lin(a, b, x);
    return t * t * (3 - 2 * t);
  },
  // a smooth line through a few places (monotone cubic, so it never swings over them)
  line = (xs, ys) => {
    const d = ys.slice(1).map((y, i) => (y - ys[i]) / (xs[i + 1] - xs[i])),
      m = ys.map((_, i) => (i === 0 ? d[0] : i === d.length ? d[i - 1] : d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i])));
    return x => {
      if (x <= xs[0]) return ys[0];
      if (x >= xs.at(-1)) return ys.at(-1);
      let i = 0;
      while (x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i],
        t = (x - xs[i]) / h;
      return ys[i] * (1 + 2 * t) * (1 - t) ** 2 + h * m[i] * t * (1 - t) ** 2 + ys[i + 1] * t * t * (3 - 2 * t) + h * m[i + 1] * t * t * (t - 1);
    };
  };

// Height is told as a share of the shin: 0 = hock, 1 = stifle. How far from the middle of the animal its inner side stands there, metres
export const SHAPE = {
  bull: { lean: 0.018, inner: line([0.25, 0.4, 0.55, 0.7, 0.86, 1.02, 1.2], [0.088, 0.08, 0.067, 0.05, 0.029, 0.013, 0.004]) },
  cow: { lean: 0, inner: line([0.25, 0.4, 0.55, 0.7, 0.86, 1.02, 1.2], [0.09, 0.082, 0.069, 0.053, 0.032, 0.014, 0.004]) },
  calf: { lean: 0, inner: line([0.25, 0.4, 0.55, 0.7, 0.86, 1.02, 1.2], [0.057, 0.056, 0.049, 0.038, 0.024, 0.011, 0.004]) },
};

const G = 0.01; // the grid in which the legs are measured, metres
// P: points, N: normals, index: triangles, joints: [name, parent, x, y, z]. Gives back new points and normals
export function fuller(P, N, index, joints, { lean, inner }) {
  const n = P.length / 3,
    at = name => joints.find(j => j[0] === name),
    [, , , hockY, hockZ] = at('mtarL'),
    kneeY = at('tibL')[3],
    kneeZ = at('tibL')[4],
    footY = at('hpasL')[3],
    hipY = at('femL')[3],
    along = y => (y - hockY) / (kneeY - hockY),
    back = hockZ - 0.2,
    front = kneeZ + 0.2,
    y0 = hockY - 0.05,
    ny = Math.ceil((hipY - y0) / G) + 1,
    nz = Math.ceil((front - back) / G) + 1,
    Q = Float32Array.from(P);
  // the hocks first: a tent over hoof and stifle, rounded at its top
  const tent = y => {
    const a = lin(footY, hockY, y),
      b = lin(kneeY, hockY, y),
      t = Math.min(a, b);
    return t * (1 - 0.12 * t ** 6);
  };
  if (lean) for (let i = 0; i < n; i++) if (P[i * 3 + 2] < front && P[i * 3 + 1] < kneeY) Q[i * 3] -= Math.sign(P[i * 3]) * lean * tent(P[i * 3 + 1]);

  for (const side of [1, -1]) {
    // a needle through the animal from its middle outwards at every place of the grid: where does it enter the leg, where does it leave?
    const hits = Array.from({ length: ny * nz }, () => []);
    for (let t = 0; t < index.length; t += 3) {
      const [a, b, c] = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3],
        ya = (Q[a + 1] - y0) / G,
        yb = (Q[b + 1] - y0) / G,
        yc = (Q[c + 1] - y0) / G,
        za = (Q[a + 2] - back) / G,
        zb = (Q[b + 2] - back) / G,
        zc = (Q[c + 2] - back) / G,
        area = (yb - ya) * (zc - za) - (yc - ya) * (zb - za);
      if (!area) continue;
      for (let j = Math.max(0, Math.ceil(Math.min(ya, yb, yc))); j <= Math.min(ny - 1, Math.floor(Math.max(ya, yb, yc))); j++)
        for (let k = Math.max(0, Math.ceil(Math.min(za, zb, zc))); k <= Math.min(nz - 1, Math.floor(Math.max(za, zb, zc))); k++) {
          const u = ((yb - j) * (zc - k) - (yc - j) * (zb - k)) / area,
            v = ((yc - j) * (za - k) - (ya - j) * (zc - k)) / area,
            w = 1 - u - v;
          if (u < 0 || v < 0 || w < 0) continue;
          const x = side * (u * Q[a] + v * Q[b] + w * Q[c]);
          if (x > 0) hits[j * nz + k].push(x);
        }
    }
    const IN = new Float32Array(ny * nz).fill(NaN),
      OUT = new Float32Array(ny * nz).fill(NaN);
    hits.forEach((h, e) => {
      if (!h.length) return;
      h.sort((a, b) => a - b);
      const once = h.filter((x, i) => !i || x - h[i - 1] > 1e-5); // a needle through an edge meets two triangles
      IN[e] = once.length % 2 ? 0 : once[0];
      OUT[e] = once.at(-1);
    });
    // The leg is round, its inmost line counts for the whole of it: the most within a hand's breadth fore and aft, then smoothed
    const wide = (F, best) => {
      let o = new Float32Array(ny * nz);
      for (let j = 0; j < ny; j++) {
        for (let k = 0; k < nz; k++) {
          let v = NaN;
          for (let r = 5; r < nz && !(v === v); r += 5)
            for (let q = Math.max(0, k - r); q <= Math.min(nz - 1, k + r); q++)
              if (F[j * nz + q] === F[j * nz + q]) v = v === v ? best(v, F[j * nz + q]) : F[j * nz + q];
          o[j * nz + k] = v === v ? v : j ? o[(j - 1) * nz + k] : 0.1;
        }
      }
      for (const [step, len, lines] of [
        [1, nz, ny],
        [nz, ny, nz],
      ]) {
        const s = new Float32Array(ny * nz);
        for (let l = 0; l < lines; l++)
          for (let i = 0; i < len; i++) {
            let sum = 0,
              all = 0;
            for (let r = -5; r <= 5; r++) {
              const g = Math.exp(-(r * r) / 6);
              sum += g * o[Math.min(len - 1, Math.max(0, i + r)) * step + l * (step === 1 ? nz : 1)];
              all += g;
            }
            s[i * step + l * (step === 1 ? nz : 1)] = sum / all;
          }
        o = s;
      }
      return o;
    };
    const A = wide(IN, Math.min),
      B = wide(OUT, Math.max),
      look = (F, y, z) => {
        const j = Math.min(ny - 1.001, Math.max(0, (y - y0) / G)),
          k = Math.min(nz - 1.001, Math.max(0, (z - back) / G)),
          e = (j | 0) * nz + (k | 0),
          u = j % 1,
          v = k % 1;
        return (F[e] * (1 - v) + F[e + 1] * v) * (1 - u) + (F[e + nz] * (1 - v) + F[e + nz + 1] * v) * u;
      };
    for (let i = 0; i < n; i++) {
      const x = side * Q[i * 3],
        y = Q[i * 3 + 1],
        z = Q[i * 3 + 2];
      if (x <= 0 || y < y0 || y > hipY || z < back || z > front) continue;
      const a = look(A, y, z),
        b = look(B, y, z),
        share = ss(0.2, 0.42, along(y)) * ss(front - 0.03, front - 0.33, z), // the leg ends at the hock and at the flank
        want = a + (Math.min(inner(along(y)), lean ? a : 1) - a) * share;
      if (a <= 0.004 && want >= a) continue;
      const t = lin(a, b, x);
      Q[i * 3] = side * (x < a ? (x * want) / a : x + (want - a) * Math.max(0, 1 - t / 0.82) ** 1.25);
    }
  }
  return { p: Q, n: turned(P, Q, N, index) };
}

// normals follow the change of the surface; what was painted into them stays
function turned(P, Q, N, index) {
  const n = P.length / 3,
    first = new Map(),
    id = Int32Array.from({ length: n }, (_, i) => {
      const key = [0, 1, 2].map(c => Math.round(P[i * 3 + c] * 2e4)).join();
      if (!first.has(key)) first.set(key, i);
      return first.get(key);
    }),
    faces = V => {
      const F = new Float32Array(n * 3);
      for (let t = 0; t < index.length; t += 3) {
        const [a, b, c] = [0, 1, 2].map(e => id[index[t + e]] * 3),
          u = [0, 1, 2].map(e => V[b + e] - V[a + e]),
          v = [0, 1, 2].map(e => V[c + e] - V[a + e]),
          f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
        for (const q of [a, b, c]) for (let e = 0; e < 3; e++) F[q + e] += f[e];
      }
      for (let i = 0; i < n; i++) {
        const l = Math.hypot(F[i * 3], F[i * 3 + 1], F[i * 3 + 2]) || 1;
        for (let e = 0; e < 3; e++) F[i * 3 + e] /= l;
      }
      return F;
    },
    was = faces(P),
    now = faces(Q),
    out = Float32Array.from(N);
  for (let i = 0; i < n; i++) {
    const a = id[i] * 3,
      d = [0, 1, 2].map(e => now[a + e] - was[a + e]);
    if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) < 0.004) continue;
    const v = d.map((x, e) => N[i * 3 + e] + x),
      l = Math.hypot(...v) || 1;
    for (let e = 0; e < 3; e++) out[i * 3 + e] = v[e] / l;
  }
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === import.meta.filename) {
  const [, , IN, OUT] = process.argv,
    text = fs.readFileSync(IN, 'utf8'),
    { META, DATA } = await import(pathToFileURL(path.resolve(IN)).href),
    raw = Buffer.from(DATA, 'base64'),
    ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
    p = META.parts.find(q => q.name === 'body'),
    q16 = new Uint16Array(ab, p.p, p.n * 3),
    n8 = new Int8Array(ab, p.nr, p.n * 4),
    f8 = new Int8Array(ab, p.f, p.n * 4),
    { lo, hi } = META,
    P = Float32Array.from(q16, (x, i) => lo[i % 3] + (x / 65535) * (hi[i % 3] - lo[i % 3])),
    N = Float32Array.from({ length: p.n * 3 }, (_, i) => n8[((i / 3) | 0) * 4 + (i % 3)] / 127),
    r = fuller(P, N, new Uint16Array(ab, p.i, p.t * 3), META.joints, SHAPE.bull);
  let moved = 0;
  for (let i = 0; i < p.n; i++) {
    const d = r.p[i * 3] - P[i * 3];
    if (d) q16[i * 3] = Math.round(((r.p[i * 3] - lo[0]) / (hi[0] - lo[0])) * 65535);
    if (Math.abs(d) > 1e-4) moved++;
    const a = [0, 1, 2].map(e => N[i * 3 + e]),
      b = [0, 1, 2].map(e => r.n[i * 3 + e]);
    if (a[0] === b[0] && a[1] === b[1] && a[2] === b[2]) continue;
    // hair keeps its angle to the skin
    const f = [0, 1, 2].map(e => f8[i * 4 + e] / 127),
      up = a[0] * f[0] + a[1] * f[1] + a[2] * f[2],
      is = b[0] * f[0] + b[1] * f[1] + b[2] * f[2],
      g = f.map((x, e) => x + b[e] * (up - is)),
      l = Math.hypot(...g) / (Math.hypot(...f) || 1) || 1;
    for (let e = 0; e < 3; e++) {
      n8[i * 4 + e] = Math.round(b[e] * 127);
      f8[i * 4 + e] = Math.max(-127, Math.min(127, Math.round((g[e] / l) * 127)));
    }
  }
  fs.writeFileSync(
    OUT,
    text.replace(DATA, () => Buffer.from(ab).toString('base64')),
  );
  console.log(moved, 'points of the hindquarter moved');
}
