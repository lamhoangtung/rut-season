// node --no-warnings --import ./three-hook.mjs mouthstrip.mjs <out.png> <speed>: the head of a walking bull, close, from the side and from in front
import { rig, run, seed, META } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const [, , out, v = 1.7] = process.argv;
seed(3);
const r = rig(),
  s = new Sheet(4, 460, 340),
  h = META.joints.findIndex(j => j[0] === 'jaw'),
  D = 180 / Math.PI;
run(r, 4, { dir: 0, speed: +v });
for (let i = 0; i < 8; i++) {
  run(r, 0.13, { dir: 0, speed: +v });
  const p = r.P[h],
    q = r.local[h],
    a = q ? 2 * Math.atan2(q.x, q.w) * D : NaN;
  s.shot([elk(r)], {
    at: [p.x, p.y - 0.08, p.z + 0.18],
    dist: i < 6 ? 1.6 : 5,
    yaw: r.yaw + (i % 3 === 2 ? 0.7 : 1.57),
    up: 0.05,
    fov: 22,
    label: a.toFixed(1),
  });
}
s.save(out);
