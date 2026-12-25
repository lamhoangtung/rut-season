// node bake_kinds.mjs <folder with elk-mesh.js>: works out the bodies of cow and calf and writes them next to it as calf-mesh.js.
// Run it after every reshape.mjs: the points belong to exactly that mesh.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { makeKinds } from './kinds.mjs';
const dir = process.argv[2],
  { META, DATA } = await import(pathToFileURL(path.resolve(dir, 'elk-mesh.js')).href),
  b = Buffer.from(DATA, 'base64'),
  ab = b.buffer.slice(b.byteOffset, b.byteOffset + b.length);
export const read = p => {
  const n8 = new Int8Array(ab, p.nr, p.n * 4),
    f8 = new Int8Array(ab, p.f, p.n * 4);
  return {
    P: Float32Array.from(new Uint16Array(ab, p.p, p.n * 3), (x, i) => META.lo[i % 3] + (x / 65535) * (META.hi[i % 3] - META.lo[i % 3])),
    NR: Float32Array.from({ length: p.n * 3 }, (_, i) => n8[((i / 3) | 0) * 4 + (i % 3)] / 127),
    I: new Uint16Array(new Uint8Array(ab, p.k, p.n * 4)),
    W: Float32Array.from(new Uint8Array(ab, p.w, p.n * 4), x => x / 255),
    L: Float32Array.from({ length: p.n }, (_, i) => (f8[i * 4 + 3] / 127) * 0.12),
    index: new Uint16Array(ab, p.i, p.t * 3),
  };
};
const out = [],
  HERD = {},
  round = x => (Array.isArray(x) ? x.map(round) : typeof x === 'number' ? +x.toFixed(6) : x);
let off = 0;
const put = a => {
  const o = off,
    c = Buffer.from(a.buffer, a.byteOffset, a.byteLength);
  out.push(c, Buffer.alloc((4 - (c.length % 4)) % 4));
  off += Math.ceil(c.length / 4) * 4;
  return o;
};
for (const [name, k] of Object.entries(makeKinds(META))) {
  const made = META.parts.filter(p => p.name !== 'antlers').map(p => [p, k.warp(p.name, read(p))]),
    lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (const [, g] of made)
    g.p.forEach((x, i) => {
      lo[i % 3] = Math.min(lo[i % 3], x);
      hi[i % 3] = Math.max(hi[i % 3], x);
    });
  if (made.some(([, g]) => !g.p.every(Number.isFinite) || !g.n.every(Number.isFinite))) throw Error('a point of the ' + name + ' is nowhere');
  HERD[name] = { joints: round(k.meta.joints), probes: round(k.meta.probes), keel: round(k.meta.keel), lo: round(lo), hi: round(hi), parts: {} };
  const { lo: l, hi: h } = HERD[name];
  for (const [p, g] of made)
    HERD[name].parts[p.name] = {
      n: p.n,
      p: put(Uint16Array.from(g.p, (x, i) => Math.min(65535, Math.max(0, Math.round(((x - l[i % 3]) / (h[i % 3] - l[i % 3])) * 65535))))),
      nr: put(Int8Array.from(g.n, x => Math.round(x * 127))),
    };
}
fs.writeFileSync(
  path.join(dir, 'calf-mesh.js'),
  `// Cow and calf on the points of elk-mesh.js: their joints, places and normals. Written by tools/bake_kinds.mjs.\nexport const OF = ${b.length}; // bytes of the mesh they belong to\nexport const HERD = ${JSON.stringify(HERD)};\nexport const DATA = '${Buffer.concat(out).toString('base64')}';\n`,
);
console.log('cow and calf', (fs.statSync(path.join(dir, 'calf-mesh.js')).size / 1e6).toFixed(2), 'MB');
