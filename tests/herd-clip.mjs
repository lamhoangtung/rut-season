// How deep is one animal's skin inside another's (or its own antlers in its own coat)? Metres, 0 = they do not touch.
import { Skin } from './rig.mjs';
import './own-skin.mjs'; // cows and calves in theirs
const skins = {};
const skin = (n, k) => (skins[n + k] ??= new Skin(n, k));
// posed points of the whole body with their outward normals
function shell(rig, scale) {
  const S = skin('body', 1),
    o = S.world(rig, scale),
    n = new Float32Array(S.n * 3),
    T = S.tri;
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3],
      ux = o[b] - o[a],
      uy = o[b + 1] - o[a + 1],
      uz = o[b + 2] - o[a + 2],
      vx = o[c] - o[a],
      vy = o[c + 1] - o[a + 1],
      vz = o[c + 2] - o[a + 2],
      X = uy * vz - uz * vy,
      Y = uz * vx - ux * vz,
      Z = ux * vy - uy * vx;
    for (const i of [a, b, c]) (n[i] += X), (n[i + 1] += Y), (n[i + 2] += Z);
  }
  return { o: Float32Array.from(o), n, bone: S.bone, N: S.n };
}
// part = 'body' or 'antlers' of A against the body of B. skip(boneOfA, boneOfB) leaves pairs out
export function overlap(A, sa, part, B, sb, skip = () => false, step = 3) {
  const b = shell(B, sb),
    P = skin(part, step),
    a = P.world(A, sa),
    C = 0.12,
    grid = new Map(),
    key = (x, y, z) => Math.floor(x / C) * 73856093 + Math.floor(y / C) * 19349663 + Math.floor(z / C) * 83492791;
  for (let i = 0; i < b.N; i++) {
    const k = key(b.o[i * 3], b.o[i * 3 + 1], b.o[i * 3 + 2]);
    grid.has(k) ? grid.get(k).push(i) : grid.set(k, [i]);
  }
  let deep = 0,
    where = '',
    n = 0;
  for (let i = 0; i < P.n; i++) {
    const x = a[i * 3],
      y = a[i * 3 + 1],
      z = a[i * 3 + 2];
    let best = 0.0144,
      j = -1;
    for (let u = -1; u < 2; u++)
      for (let v = -1; v < 2; v++)
        for (let w = -1; w < 2; w++) {
          const L = grid.get(key(x + u * C, y + v * C, z + w * C));
          if (L)
            for (const q of L) {
              const d = (b.o[q * 3] - x) ** 2 + (b.o[q * 3 + 1] - y) ** 2 + (b.o[q * 3 + 2] - z) ** 2;
              if (d < best) (best = d), (j = q);
            }
        }
    if (j < 0 || skip(P.bone[i], b.bone[j])) continue;
    const l = Math.hypot(b.n[j * 3], b.n[j * 3 + 1], b.n[j * 3 + 2]) || 1,
      d = -((x - b.o[j * 3]) * b.n[j * 3] + (y - b.o[j * 3 + 1]) * b.n[j * 3 + 1] + (z - b.o[j * 3 + 2]) * b.n[j * 3 + 2]) / l;
    if (d > 0.004) n++;
    if (d > deep) (deep = d), (where = P.bone[i] + ' in ' + b.bone[j]);
  }
  return { deep, where, n };
}
