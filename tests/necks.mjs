// node --no-warnings --import ./three-hook.mjs necks.mjs <out.png>: the neck where it bends most: scratching itself, looking back, grazing.
// Prints how many triangles of the neck turn inside out, and the longest pull on an edge there.
import { rig, run, seed, META, Skin } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const out = process.argv[2],
  s = new Sheet(4, 520, 400),
  S = new Skin('body', 1),
  still = { dir: null, speed: 0 },
  neck = META.joints.map(j => /^(neck\d|mane|throat)$/.test(j[0])),
  V = S.v,
  ix = [];
for (let t = 0; t < S.tri.length; t += 3) {
  let w = 0;
  for (let e = 0; e < 3; e++) for (let q = 0; q < 4; q++) if (neck[S.k[S.tri[t + e] * 4 + q]]) w += S.w[S.tri[t + e] * 4 + q];
  if (w > 1.5) ix.push(t);
}
const cross = (P, a, b, c) => {
    const u = [0, 1, 2].map(e => P[b * 3 + e] - P[a * 3 + e]),
      v = [0, 1, 2].map(e => P[c * 3 + e] - P[a * 3 + e]);
    return [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  },
  len = (P, a, b) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
// a triangle has turned over when it looks against the normal its three corners carry with their bones
const look = (r, name) => {
  const o = S.world(r);
  let folded = 0,
    area = 0,
    pull = 0,
    at = '',
    small = 0;
  // smooth normals of the posed skin as the neighbours see it
  const nn = new Float32Array(V.length);
  for (const t of ix) {
    const [a, b, c] = [S.tri[t], S.tri[t + 1], S.tri[t + 2]],
      n = cross(o, a, b, c);
    for (const i of [a, b, c]) for (let e = 0; e < 3; e++) nn[i * 3 + e] += n[e];
  }
  for (const t of ix) {
    const v = [S.tri[t], S.tri[t + 1], S.tri[t + 2]],
      n = cross(o, ...v),
      m = [0, 1, 2].map(e => nn[v[0] * 3 + e] + nn[v[1] * 3 + e] + nn[v[2] * 3 + e]),
      A = Math.hypot(...n) / 2,
      A0 = Math.hypot(...cross(V, ...v)) / 2;
    if (n[0] * m[0] + n[1] * m[1] + n[2] * m[2] < 0) folded++, (area += A);
    if (A < 0.25 * A0) small += A0;
    for (let e = 0; e < 3; e++) {
      const d = len(o, v[e], v[(e + 1) % 3]) - len(V, v[e], v[(e + 1) % 3]);
      if (d > pull) (pull = d), (at = [0, 1, 2].map(q => V[v[e] * 3 + q].toFixed(2)).join(' '));
    }
  }
  console.log(
    name.padEnd(16),
    'folded',
    folded,
    (area * 1e4).toFixed(1),
    'cm2 | squeezed to a quarter',
    (small * 1e4).toFixed(0),
    'cm2 | longest pull',
    (pull * 100).toFixed(1),
    'cm at',
    at,
  );
};
const view = (r, label, yaws) => {
  const p = r.P[r.ix.neck2];
  for (const a of yaws) s.shot([elk(r)], { at: [p.x, p.y - 0.1, p.z], dist: 3.4, yaw: r.yaw + a, up: 0.2, fov: 28, label });
};
for (const side of [1, -1]) {
  seed(2);
  const r = rig();
  run(r, 1, still);
  r.acts.start('scratch', { side, part: 'neck' });
  run(r, 1.7, still);
  look(r, 'scratch ' + side);
  view(r, 'scratch ' + side, side > 0 ? [0.5, -1.2, 2.4] : [-0.5]);
}
seed(2);
const g = rig();
run(g, 1, still);
g.acts.start('graze', {});
run(g, 4, still);
look(g, 'graze');
view(g, 'graze', [1.3]);
const f = rig();
run(f, 1, still);
f.acts.start('scratch', { side: 1, part: 'flank' });
run(f, 1.7, still);
look(f, 'flank');
view(f, 'flank', [0.4, -1.3, 2.6]);
if (out) s.save(out);
