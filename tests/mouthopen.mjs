// node --no-warnings --import ./three-hook.mjs mouthopen.mjs <out.png> [degrees ...]: the calling bull with its lower jaw held that far
// open, from the side and from ahead
import { rig, run, seed, META, Skin } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const [, , out, ...deg] = process.argv,
  list = deg.length ? deg.map(Number) : [0, 6, 10, 14, 20, 30],
  ix = Object.fromEntries(META.joints.map((j, i) => [j[0], i])),
  still = { dir: null, speed: 0 },
  s = new Sheet(4, 640, 520);
seed(3);
const r = rig(),
  jaw = r.face.jaw;
let want = 0;
r.face.jaw = function (po) {
  po.jaw = want / 1.12;
  this.note = this.ch = 0;
  jaw.call(this, po);
};
run(r, 2, still);
r.bugle();
run(r, 1, still);
for (const d of list) {
  want = d;
  for (let i = 0; i < 4; i++) {
    r.t = 1.4; // stay in the middle of the note
    run(r, 0.1, still);
  }
  const p = r.P[ix.jaw],
    at = [p.x + Math.sin(r.yaw) * 0.27, p.y + 0.0, p.z + Math.cos(r.yaw) * 0.27];
  s.shot([elk(r)], { at, dist: 1.05, yaw: r.yaw + 1.45, up: 0.02, fov: 24, label: d + ' degrees' });
  s.shot([elk(r)], { at, dist: 1.05, yaw: r.yaw + 0.7, up: 0.02, fov: 24, label: d + ' from ahead' });
}
s.save(out);
