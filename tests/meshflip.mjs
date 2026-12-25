// MESH=<folder> node meshflip.mjs: triangles of the body whose face looks away from the skin around them, per level of detail
import path from 'path';
import { pathToFileURL } from 'url';
const { META, DATA } = await import(pathToFileURL(path.resolve(process.env.MESH || '../game/assets', 'elk-mesh.js')).href),
  raw = Buffer.from(DATA, 'base64'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
for (const p of META.parts) {
  const q = new Uint16Array(ab, p.p, p.n * 3),
    n8 = new Int8Array(ab, p.nr, p.n * 4),
    P = Float32Array.from(q, (x, i) => META.lo[i % 3] + (x / 65535) * (META.hi[i % 3] - META.lo[i % 3]));
  [p, ...(p.lod || [])].forEach((l, k) => {
    const I = new Uint16Array(ab, l.i, l.t * 3);
    let bad = 0,
      area = 0;
    const list = [];
    for (let t = 0; t < I.length; t += 3) {
      const [a, b, c] = [I[t] * 3, I[t + 1] * 3, I[t + 2] * 3],
        u = [0, 1, 2].map(e => P[b + e] - P[a + e]),
        v = [0, 1, 2].map(e => P[c + e] - P[a + e]),
        n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]],
        A = Math.hypot(...n) / 2,
        m = [0, 1, 2].map(e => n8[I[t] * 4 + e] + n8[I[t + 1] * 4 + e] + n8[I[t + 2] * 4 + e]),
        d = (n[0] * m[0] + n[1] * m[1] + n[2] * m[2]) / (2 * A || 1) / (Math.hypot(...m) || 1);
      if (d < 0) {
        bad++;
        area += A;
        list.push([A, P[a], P[a + 1], P[a + 2], d]);
      }
    }
    list.sort((x, y) => y[0] - x[0]);
    if (bad)
      console.log(
        p.name,
        'lod',
        k,
        'triangles',
        l.t,
        'turned away',
        bad,
        (area * 1e4).toFixed(2) + ' cm2',
        list
          .slice(0, 5)
          .map(x => `${(x[0] * 1e4).toFixed(2)}@${x.slice(1, 4).map(y => y.toFixed(2))} ${x[4].toFixed(1)}`)
          .join(' | '),
      );
  });
}
