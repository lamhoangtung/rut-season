// LANE=<lane> node --no-warnings --import ./three-hook.mjs thighs.mjs [bull|cow|calf ...]: how deep do the two hind legs get into each other?
// Needles go straight across the hips of the moving animal, one centimetre apart. Where the left leg begins further right than the right
// leg ends, both share the same place: that is the depth, in centimetres. "thigh" is above the hocks, "shank" the rest.
import { pathToFileURL } from 'url';
import { Vector3 as V3 } from 'three';
import { rig, run, seed, Skin, META } from './rig.mjs';
import { gamePath } from './serve.mjs';
import './own-skin.mjs';
const { KINDS } = await import(pathToFileURL(gamePath('js/elk-kinds.js')).href),
  who = process.argv.slice(2),
  S = new Skin('body'),
  G = 0.01,
  near = new Uint8Array(S.n),
  STILL = { dir: null, speed: 0 };
// the skin of each hind leg by its inner side at rest; what lies on the middle line belongs to nobody
for (let i = 0; i < S.n; i++) {
  const x = S.v[i * 3],
    y = S.v[i * 3 + 1],
    z = S.v[i * 3 + 2];
  if (z < -0.2 && z > -0.95 && y < 0.93 && Math.abs(x) > 0.0005) near[i] = x > 0 ? 1 : 2;
}
const tris = [[], [], []];
for (let t = 0; t < S.tri.length; t += 3) {
  const k = near[S.tri[t]];
  if (k && near[S.tri[t + 1]] === k && near[S.tri[t + 2]] === k) tris[k].push(t);
}
const X = new V3(),
  Y = new V3(),
  Z = new V3(),
  D = new V3();
function depth(r) {
  const w = S.world(r),
    hip = r.P[r.ix.hips],
    q = r.Q[r.ix.hips],
    hock = Math.min(r.P[r.ix.mtarL].y, r.P[r.ix.mtarR].y),
    grid = [null, new Map(), new Map()];
  X.set(1, 0, 0).applyQuaternion(q);
  Y.set(0, 1, 0).applyQuaternion(q);
  Z.set(0, 0, 1).applyQuaternion(q);
  const at = i => (D.set(w[i * 3], w[i * 3 + 1], w[i * 3 + 2]).sub(hip), [D.dot(X), D.dot(Y) / G, D.dot(Z) / G]);
  for (const k of [1, 2])
    for (const t of tris[k]) {
      const a = at(S.tri[t]),
        b = at(S.tri[t + 1]),
        c = at(S.tri[t + 2]),
        area = (b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2]);
      if (!area) continue;
      for (let j = Math.ceil(Math.min(a[1], b[1], c[1])); j <= Math.max(a[1], b[1], c[1]); j++)
        for (let l = Math.ceil(Math.min(a[2], b[2], c[2])); l <= Math.max(a[2], b[2], c[2]); l++) {
          const u = ((b[1] - j) * (c[2] - l) - (c[1] - j) * (b[2] - l)) / area,
            v = ((c[1] - j) * (a[2] - l) - (a[1] - j) * (c[2] - l)) / area;
          if (u < 0 || v < 0 || u + v > 1) continue;
          const x = (u * a[0] + v * b[0] + (1 - u - v) * c[0]) * (k === 1 ? 1 : -1),
            key = j * 1000 + l;
          if (!(x >= grid[k].get(key))) grid[k].set(key, x); // the innermost skin of this leg
        }
    }
  const o = { thigh: 0, shank: 0, area: 0 };
  for (const [key, l] of grid[1]) {
    const r2 = grid[2].get(key);
    if (r2 === undefined) continue;
    const deep = -(l + r2),
      j = Math.round(key / 1000),
      y = hip.y + (j * Y.y + (key - j * 1000) * Z.y) * G,
      part = y > hock + 0.05 ? 'thigh' : 'shank';
    if (deep > o[part]) o[part] = deep;
    if (deep > 0.005 && part === 'thigh') o.area++;
  }
  return o;
}
const cases = {
  stand: [2, () => STILL],
  walk: [4, () => ({ dir: 0, speed: 1.7 })],
  trot: [3, () => ({ dir: 0, speed: 4.2 })],
  gallop: [3, () => ({ dir: 0, speed: 10 })],
  'side step': [5, () => ({ dir: Math.PI / 2, face: 0, speed: 1.3 })],
  'side step back': [5, () => ({ dir: (-Math.PI * 3) / 4, face: 0, speed: 1.3 })],
  'turn on the spot': [4, t => ({ dir: t * 1.1, speed: 0 })],
  kick: [3, (t, r) => (Math.abs(t - 1) < 0.001 && r.attack({ kind: 'kick' }), STILL)],
  lie: [9, (t, r) => (Math.abs(t - 0.5) < 0.001 && r.act('lie', { side: 1 }), STILL)],
};
for (const [kind, { meta }] of Object.entries({ bull: { meta: META }, cow: KINDS.cow, calf: KINDS.calf })) {
  if (who.length && !who.includes(kind)) continue;
  for (const [name, [T, f]] of Object.entries(cases)) {
    seed(5);
    const r = rig({ meta }),
      best = { thigh: [0, 0], shank: [0, 0] };
    let i = 0,
      sum = 0,
      n = 0,
      area = 0;
    run(r, T, f, t => {
      if (i++ % 5) return;
      const d = depth(r);
      for (const k of ['thigh', 'shank']) if (d[k] > best[k][0]) best[k] = [d[k], t];
      sum += d.thigh;
      area = Math.max(area, d.area);
      n++;
    });
    const say = ([d, t]) => `${(d * 100).toFixed(1).padStart(4)} cm at ${t.toFixed(2)} s`;
    console.log(
      kind.padEnd(5),
      name.padEnd(17),
      'thigh',
      say(best.thigh),
      ' mean',
      ((sum / n) * 100).toFixed(1),
      ' over',
      String(area).padStart(4),
      'cm2   shank',
      say(best.shank),
    );
  }
}
