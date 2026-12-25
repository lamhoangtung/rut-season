import { rig, run, seed } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const s = new Sheet(4, 480, 360);
for (const [sp, yaw] of [
  [1.7, 1.57],
  [1.7, 0.7],
  [10, 1.57],
  [10, 2.4],
]) {
  seed(3);
  const r = rig();
  run(r, 4, { dir: 0, speed: sp });
  for (let i = 0; i < 4; i++) {
    run(r, sp > 5 ? 0.1 : 0.3, { dir: 0, speed: sp });
    s.shot([elk(r)], { at: [r.pos.x, 0.75, r.pos.z + 0.1], dist: 3.6, yaw: r.yaw + yaw, up: -0.05, fov: 34, label: sp + ' ' + i });
  }
}
s.save(process.argv[2]);
