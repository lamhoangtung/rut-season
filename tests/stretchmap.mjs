// LANE=<lane> node --no-warnings --import ./three-hook.mjs stretchmap.mjs: where on the resting body edges get pulled more than 5 cm longer, at a walk, trot and gallop
import { rig, run, seed, Skin } from './rig.mjs';
const s = new Skin('body'),
  rest = s.v,
  len = (a, b, v) => Math.hypot(v[a * 3] - v[b * 3], v[a * 3 + 1] - v[b * 3 + 1], v[a * 3 + 2] - v[b * 3 + 2]);
for (const speed of [1.7, 4.2, 10]) {
  seed(3);
  const r = rig(),
    cells = new Map(),
    worst = new Map();
  run(r, 2, { dir: 0, speed: 0 });
  run(r, 2.5, { dir: 0, speed });
  for (let f = 0; f < 16; f++) {
    run(r, 0.05, { dir: 0, speed });
    const w = s.world(r);
    for (let t = 0; t < s.tri.length; t += 3)
      for (let e = 0; e < 3; e++) {
        const a = s.tri[t + e],
          b = s.tri[t + ((e + 1) % 3)],
          d = len(a, b, w) - len(a, b, rest);
        if (d > 0.05) worst.set(a < b ? a * 65536 + b : b * 65536 + a, Math.max(d, worst.get(a < b ? a * 65536 + b : b * 65536 + a) || 0));
      }
  }
  let m = 0;
  for (const [q, d] of worst) {
    const a = Math.floor(q / 65536),
      c = [0, 1, 2].map(e => (Math.round(Math.abs(rest[a * 3 + e]) / 0.1) * 0.1 * (e === 2 ? Math.sign(rest[a * 3 + 2]) : 1)).toFixed(1)).join(' '),
      h = cells.get(c) || [0, 0];
    h[0]++;
    h[1] = Math.max(h[1], d);
    m = Math.max(m, d);
    cells.set(c, h);
  }
  console.log(
    speed,
    'm/s: edges',
    worst.size,
    'longest pull',
    (m * 100).toFixed(1),
    'cm |',
    [...cells]
      .sort((a, b) => b[1][1] - a[1][1])
      .slice(0, 9)
      .map(([c, h]) => `${c}: ${h[0]} x ${(h[1] * 100).toFixed(0)}`)
      .join(' | '),
  );
}
