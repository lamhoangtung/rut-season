// node --no-warnings --import ./three-hook.mjs lies.mjs [out.png]: an animal that lies down. How far is the underside of its trunk from the
// ground, and does it look as if it rests on it? KIND=bull|cow|calf
import { rig, run, seed, META, Skin } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const out = process.argv[2];
seed(4);
const r = rig(),
  still = { dir: null, speed: 0 },
  s = new Sheet(4, 520, 360),
  S = new Skin('body', 1),
  trunk = META.joints.map(j => /^(hips|spine1|spine2|chest|belly)$/.test(j[0]));
const low = () => {
  const o = S.world(r);
  let m = 9;
  for (let i = 0; i < S.n; i++) {
    let w = 0;
    for (let e = 0; e < 4; e++) if (trunk[S.k[i * 4 + e]]) w += S.w[i * 4 + e];
    if (w > 0.8) m = Math.min(m, o[i * 3 + 1] - r.ground(o[i * 3], o[i * 3 + 2]));
  }
  return m;
};
run(r, 1, still);
console.log('standing: trunk', (low() * 100).toFixed(1), 'cm over the ground');
r.acts.start ? r.acts.start('lie', {}) : r.acts.go('lie', {});
for (const t of [1.5, 1, 1, 5]) {
  run(r, t, still);
  const p = r.P[r.ix.spine2];
  if (out)
    for (const a of t === 5 ? [1.4, -1.4, 0.4, 2.6] : [1.4])
      s.shot([elk(r)], { at: [p.x, 0.45, p.z], dist: 5.5, yaw: r.yaw + a, up: 0.15, fov: 26, label: (low() * 100).toFixed(1) + ' cm' });
}
console.log('lying: trunk', (low() * 100).toFixed(1), 'cm over the ground');
if (out) s.save(out);
