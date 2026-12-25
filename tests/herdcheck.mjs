// node herdcheck.mjs [mesh folder]: do the baked cow and calf (calf-mesh.js) still belong to this mesh? Works them out again and compares.
import path from 'path';
import { pathToFileURL } from 'url';
import { makeKinds } from '../tools/kinds.mjs';
const dir = path.resolve(process.argv[2] || path.join(import.meta.dirname, '../game/assets')),
  load = f => import(pathToFileURL(path.join(dir, f)).href),
  { META, DATA } = await load('elk-mesh.js'),
  { HERD, OF, DATA: HERD_DATA } = await load('calf-mesh.js'),
  cut = d => (b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length))(Buffer.from(d, 'base64')),
  ab = cut(DATA),
  hb = cut(HERD_DATA);
let ok = OF === ab.byteLength;
for (const [name, k] of Object.entries(makeKinds(META))) {
  const H = HERD[name];
  let worst = 0,
    turned = 1,
    points = 0;
  for (const p of META.parts) {
    const h = H.parts[p.name];
    if (!h) continue;
    const n8 = new Int8Array(ab, p.nr, p.n * 4),
      f8 = new Int8Array(ab, p.f, p.n * 4),
      g = k.warp(p.name, {
        P: Float32Array.from(new Uint16Array(ab, p.p, p.n * 3), (x, i) => META.lo[i % 3] + (x / 65535) * (META.hi[i % 3] - META.lo[i % 3])),
        NR: Float32Array.from({ length: p.n * 3 }, (_, i) => n8[((i / 3) | 0) * 4 + (i % 3)] / 127),
        I: new Uint16Array(new Uint8Array(ab, p.k, p.n * 4)),
        W: Float32Array.from(new Uint8Array(ab, p.w, p.n * 4), x => x / 255),
        L: Float32Array.from({ length: p.n }, (_, i) => (f8[i * 4 + 3] / 127) * 0.12),
        index: new Uint16Array(ab, p.i, p.t * 3),
      }),
      q = new Uint16Array(hb, h.p, h.n * 3),
      r = new Int8Array(hb, h.nr, h.n * 3);
    ok &&= h.n === p.n;
    for (let i = 0; i < p.n * 3; i += 3) {
      const at = [0, 1, 2].map(a => H.lo[a] + (q[i + a] / 65535) * (H.hi[a] - H.lo[a]) - g.p[i + a]),
        d = Math.hypot(...at),
        c = [0, 1, 2].reduce((s, a) => s + r[i + a] * g.n[i + a], 0) / (Math.hypot(r[i], r[i + 1], r[i + 2]) || 1);
      if (!(d <= worst)) worst = d;
      if (!(c >= turned) && Math.hypot(g.n[i], g.n[i + 1], g.n[i + 2]) > 0.5) turned = c;
      points++;
    }
  }
  const joints = Math.max(...k.meta.joints.flatMap((j, i) => [2, 3, 4].map(e => Math.abs(j[e] - H.joints[i][e]))));
  ok &&= worst < 5e-5 && turned > 0.9995 && joints < 1e-5;
  console.log(
    `${name}: ${points} points, worst ${(worst * 1000).toFixed(3)} mm, normals ${((Math.acos(Math.min(1, turned)) * 180) / Math.PI).toFixed(2)} degrees, joints ${(joints * 1000).toFixed(4)} mm`,
  );
}
console.log(ok ? 'cow and calf belong to this mesh' : 'STALE: run tools/bake_kinds.mjs');
process.exitCode = ok ? 0 : 1;
