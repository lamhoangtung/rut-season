// The first picture of June through the game's own camera, no picture drawn: how near is the nearest animal to the lens, how far the
// youngest calf, is it in the picture and is anybody in front of it?
//   LANE=herd node --no-warnings --import ./sim-hook.mjs june-look.mjs [seeds 1,2,3]
import { boot, seed } from './sim.mjs';
import { Vector3 } from 'three';
const G = await boot({ store: {} }),
  v = new Vector3(),
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
G.play();
let bad = 0;
for (const sd of (process.argv[2] || '1,2,3').split(',')) {
  seed(+sd * 77);
  G.story.go('june');
  let near = 99,
    far = 0,
    seen = 0,
    n = 0,
    t = 0;
  const line = [];
  while (t < 9 && n < 38) {
    G.tick(1 / 30);
    t += 1 / 30;
    if (!G.view.busy) continue;
    if (n++ % 6 || n === 1) continue; // the first frame still belongs to the picture before
    G.cam.updateMatrixWorld();
    const e = G.cam.position,
      k = G.court.calves.list.at(-1);
    let l = 99,
      hid = false;
    const kd = Math.hypot(X(k) - e.x, Z(k) - e.z);
    for (const h of G.every) {
      if (h.away || h === k) continue;
      const y = h.e.rig.yaw;
      for (const m of [-0.6, 0, 0.6, 1.1]) {
        const x = X(h) + Math.sin(y) * m * h.s - e.x,
          z = Z(h) + Math.cos(y) * m * h.s - e.z,
          d = Math.hypot(x, z);
        l = Math.min(l, d);
        if (d < kd - 0.4 && Math.abs(Math.atan2(x, z) - Math.atan2(X(k) - e.x, Z(k) - e.z)) < 0.35 / d) hid = true;
      }
    }
    v.set(X(k), G.height(X(k), Z(k)) + 0.4, Z(k)).project(G.cam);
    const ok = Math.abs(v.x) < 0.85 && Math.abs(v.y) < 0.9 && v.z < 1 && !hid;
    near = Math.min(near, l);
    far = Math.max(far, kd);
    line.push(ok);
    seen += ok;
  }
  const fine = near > 5 && seen === line.length && far < 11;
  if (!fine) bad++;
  console.log(
    fine ? 'ok ' : 'BAD',
    'seed',
    sd,
    'nearest animal',
    near.toFixed(1),
    'm, calf',
    far.toFixed(1),
    'm away, seen in',
    seen,
    'of',
    line.length,
    'looks',
  );
}
console.log(bad ? bad + ' wrong' : 'all fine');
process.exit(bad ? 1 : 0);
