// node decimate.mjs <folder> <meshoptimizer dir>: thins a triangle mesh region by region.
// Reads pos.f32, idx.u32, reg.u8 (region of every vertex) and want.json (triangles wanted per region), writes out.u32.
import fs from 'fs';
import { pathToFileURL } from 'url';
const [, , D, MO] = process.argv,
  { MeshoptSimplifier: S } = await import(pathToFileURL(MO + '/meshopt_simplifier.module.js').href);
await S.ready;
S.useExperimentalFeatures = true;
const rd = (f, T) => {
  const b = fs.readFileSync(D + '/' + f);
  return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.length));
};
const P = rd('pos.f32', Float32Array),
  I = rd('idx.u32', Uint32Array),
  R = rd('reg.u8', Uint8Array),
  want = JSON.parse(fs.readFileSync(D + '/want.json'));
// Skin that bends needs small triangles even where it is flat. A ripple laid over it, which the thinning has to keep, sees to that:
// strong in the creases, weaker on trunk and neck, where a triangle may be as long as a finger but not as a forearm.
const SOFT = 6,
  WAVE = 0.16,
  KEEP = +(process.env.RIPPLE || 0.22),
  A = new Float32Array((P.length / 3) * 6);
// how much of the ripple a point gets: all of it in the creases, fading out over a few centimetres so that no border shows
const TRUNK = +(process.env.TRUNK || 0.15);
let much = Float32Array.from(R, r => (r === SOFT ? 1 : r === 0 ? TRUNK : 0));
for (let it = 0; it < 90; it++) {
  const sum = new Float32Array(much.length),
    n = new Uint8Array(much.length);
  for (let i = 0; i < I.length; i += 3) {
    const [a, b, c] = [I[i], I[i + 1], I[i + 2]],
      t = much[a] + much[b] + much[c];
    for (const v of [a, b, c]) {
      sum[v] += t;
      n[v] += 3;
    }
  }
  much = sum.map((t, v) => (n[v] ? t / n[v] : 0));
}
for (let i = 0; i < R.length; i++)
  for (let a = 0; a < 3; a++) {
    const t = (P[i * 3 + a] / WAVE) * 2 * Math.PI;
    A[i * 6 + a * 2] = Math.sin(t) * much[i];
    A[i * 6 + a * 2 + 1] = Math.cos(t) * much[i];
  }
const thin = (idx, n, flags) => S.simplifyWithAttributes(new Uint32Array(idx), P, 3, A, 6, new Array(6).fill(KEEP), null, n, 1, flags);
const by = want.map(() => []);
for (let i = 0; i < I.length; i += 3) by[Math.max(R[I[i]], R[I[i + 1]], R[I[i + 2]])].push(I[i], I[i + 1], I[i + 2]);
// borders between regions stay put in the first pass, which leaves dense rings; the second one has enough to give away to clear them
const out = [];
by.forEach((l, r) => {
  if (!l.length) return;
  const [q] = thin(l, Math.min(l.length, Math.round(want[r] * 1.27) * 3), ['LockBorder']);
  console.log('region', r, l.length / 3, '->', q.length / 3);
  for (const v of q) out.push(v);
});
const total = want.reduce((a, b) => a + b),
  [f, e] = thin(out, Math.min(out.length, total * 3), []);
const far = (a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]),
  long = [];
for (let i = 0; i < f.length; i += 3)
  for (let k = 0; k < 3; k++) if (R[f[i + k]] === SOFT && R[f[i + ((k + 1) % 3)]] === SOFT) long.push(far(f[i + k], f[i + ((k + 1) % 3)]));
long.sort((a, b) => a - b);
console.log('edges in the creases: half are under', (long[long.length >> 1] * 100).toFixed(1), 'cm, longest', (long.at(-1) * 100).toFixed(1), 'cm');
console.log('all', f.length / 3, 'error', (e * 100).toFixed(3) + '%');
fs.writeFileSync(D + '/out.u32', Buffer.from(f.buffer, f.byteOffset, f.byteLength));
