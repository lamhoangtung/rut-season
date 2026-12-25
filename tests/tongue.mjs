// node --no-warnings --import ./three-hook.mjs tongue.mjs <out.png>: the bull licks its nose and then calls; the tongue, close
import { rig, run, seed, META, Skin } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const out = process.argv[2];
seed(3);
const r = rig(),
  s = new Sheet(4, 520, 420),
  ix = Object.fromEntries(META.joints.map((j, i) => [j[0], i])),
  still = { dir: null, speed: 0 };
run(r, 2, still);
const shot = (label, yaw) => {
  const p = r.P[ix.jaw];
  s.shot([elk(r)], { at: [p.x + Math.sin(r.yaw) * 0.2, p.y - 0.12, p.z + Math.cos(r.yaw) * 0.2], dist: 1, yaw: r.yaw + yaw, up: 0.02, fov: 30, label });
};
r.face.lick = 0;
r.face.lickT = 0.8;
for (let i = 0; i < 4; i++) {
  run(r, 0.16, still);
  shot('lick ' + r.face.lick.toFixed(2), 1.2);
}
run(r, 1, still);
r.bugle();
for (const [t, a] of [
  [0.9, 1.2],
  [0.2, 0.5],
  [0.2, 0.1],
  [0.2, 1.57],
]) {
  run(r, t, still);
  shot('call', a);
}
s.save(out);
