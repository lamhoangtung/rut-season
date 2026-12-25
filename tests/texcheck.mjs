// node texcheck.mjs <mesh folder>: is the painted texture where it should be? Every triangle of the body also carries the colour
// it was meant to have at its corners. Where the picture is far lighter than that, a patch of some other part of the animal shows.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
const D = process.argv[2] || path.join(import.meta.dirname, '../game/assets'),
  { META, DATA } = await import(pathToFileURL(path.resolve(D, 'elk-mesh.js')).href),
  b = Buffer.from(DATA, 'base64'),
  ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length),
  p = META.parts.find(q => q.name === 'body'),
  S = 2048,
  px = execFileSync(
    process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-i', path.join(D, 'elk_color.jpg'), '-vf', `scale=${S}:${S}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    { maxBuffer: 1e9 },
  );
const key = Object.keys(p).join(' '),
  pos = new Uint16Array(ab, p.p, p.n * 3),
  uv = new Uint16Array(ab, p.uv ?? p.u, p.n * 2),
  col = new Uint8Array(ab, p.c, p.n * 4),
  I = new (p.n > 65535 ? Uint32Array : Uint16Array)(ab, p.i, p.t ? p.t * 3 : p.m);
const at = (v, a) => META.lo[a] + (pos[v * 3 + a] / 65535) * (META.hi[a] - META.lo[a]),
  bad = {};
let area = 0,
  wrong = 0;
for (let q = 0; q < I.length; q += 3) {
  const v = [I[q], I[q + 1], I[q + 2]],
    P = v.map(i => [0, 1, 2].map(a => at(i, a))),
    e = P[1].map((x, a) => x - P[0][a]),
    f = P[2].map((x, a) => x - P[0][a]),
    A = 5000 * Math.hypot(e[1] * f[2] - e[2] * f[1], e[2] * f[0] - e[0] * f[2], e[0] * f[1] - e[1] * f[0]);
  area += A;
  for (const g of [
    [0.34, 0.33, 0.33],
    [0.9, 0.05, 0.05],
    [0.05, 0.9, 0.05],
    [0.05, 0.05, 0.9],
    [0.49, 0.49, 0.02],
    [0.49, 0.02, 0.49],
    [0.02, 0.49, 0.49],
  ]) {
    const mix = h => v.reduce((s, i, k) => s + h(i) * g[k], 0),
      x = Math.min(S - 1, (mix(i => uv[i * 2]) / 65535) * S) | 0,
      y = Math.min(S - 1, (1 - mix(i => uv[i * 2 + 1]) / 65535) * S) | 0,
      see = (px[(y * S + x) * 3] + px[(y * S + x) * 3 + 1] + px[(y * S + x) * 3 + 2]) / 3,
      want = mix(i => (col[i * 4] + col[i * 4 + 1] + col[i * 4 + 2]) / 3);
    if (see < want * 1.45 + 45) continue;
    wrong += A / 7;
    const k = [0, 1, 2].map(a => mix(i => at(i, a)).toFixed(1)).join(' ');
    bad[k] = (bad[k] || 0) + A / 7;
  }
}
console.log('fields', key);
console.log(
  'too light',
  wrong.toFixed(1),
  'cm2 of',
  area.toFixed(0),
  '| where (x y z, cm2)',
  Object.entries(bad)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([k, a]) => `${k}: ${a.toFixed(1)}`)
    .join(' | '),
);
// two pieces of skin on the same pixels: every pixel remembers which spot of the body it belongs to
const G = 1024,
  mine = new Int32Array(G * G).fill(-1),
  mid = q => [0, 1, 2].map(a => (at(I[q], a) + at(I[q + 1], a) + at(I[q + 2], a)) / 3),
  twice = {};
let shared = 0;
for (let q = 0; q < I.length; q += 3) {
  const [x0, y0, x1, y1, x2, y2] = [0, 1, 2].flatMap(k => [(uv[I[q + k] * 2] / 65535) * G, (uv[I[q + k] * 2 + 1] / 65535) * G]),
    d = (x1 - x0) * (y2 - y0) - (y1 - y0) * (x2 - x0);
  if (Math.abs(d) < 1e-6) continue;
  for (let y = Math.ceil(Math.min(y0, y1, y2) - 0.5); y <= Math.max(y0, y1, y2) - 0.5; y++)
    for (let x = Math.ceil(Math.min(x0, x1, x2) - 0.5); x <= Math.max(x0, x1, x2) - 0.5; x++) {
      const px = x + 0.5 - x0,
        py = y + 0.5 - y0,
        b = (px * (y2 - y0) - py * (x2 - x0)) / d,
        c = ((x1 - x0) * py - (y1 - y0) * px) / d;
      if (b < 0.02 || c < 0.02 || b + c > 0.98 || x < 0 || y < 0 || x >= G || y >= G) continue;
      const was = mine[y * G + x];
      if (was >= 0) {
        const m = mid(q),
          k = m.map(t => t.toFixed(2)).join(' ');
        if (Math.hypot(...m.map((t, a) => t - mid(was)[a])) > 0.004) {
          shared++;
          twice[k] = (twice[k] || 0) + 1;
        }
      }
      mine[y * G + x] = q;
    }
}
console.log(
  'pixels two pieces of skin share:',
  shared,
  'of',
  mine.reduce((a, q) => a + (q >= 0), 0),
  '| where',
  Object.entries(twice)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([k, n]) => `${k}: ${n}`)
    .join(' | '),
);
