// Strips of the small animals in motion, drawn in Node: hops, runs, sits up, flies.
//   node --no-warnings --import ./herd-hook.mjs small-strip.mjs <out.jpg> [mesh.js]
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { loadSmall, Critter } from '../game/js/critter.js';
import { GAIT, POSE, wing } from '../game/js/small.js';
import { load, Album } from './graze-draw.mjs';
const [, , OUT, MESH = '../game/assets/grazers/small-mesh.js'] = process.argv,
  K = await loadSmall(),
  A = new Album(8, 300, 230),
  up = new V3(0, 1, 0),
  body = {};
for (const k of ['hare', 'squirrel']) body[k] = await load(MESH, k);
body.grouse = await load(MESH, 'grouse', { parts: ['body', 'folded', 'eyes'] });
body.flying = await load(MESH, 'grouse', { parts: ['body', 'spread', 'eyes'] });
// what the page's bones get, for the skin of graze-draw
const world = c => {
  const y = new Q4().setFromAxisAngle(up, c.yaw),
    B = c.bones.map(b => ({ position: b.position.clone(), quaternion: b.quaternion.clone() }));
  B[0].position.multiplyScalar(c.scale).applyQuaternion(y).add(c.pos);
  B[0].quaternion.premultiply(y);
  return { rest: c.rest, Q: c.Q, apply: o => o.forEach((q, i) => (i || q.position.copy(B[i].position), q.quaternion.copy(B[i].quaternion))) };
};
// speed in m/s, or a pose held still; every: seconds from one picture to the next
function row(kind, { v = 0, pose = {}, every = 0.05, yaw = 1.57, dist = 2, look = 0.12, fly = null, lift = 0 }) {
  const c = new Critter(K, kind, { ground: () => 0, gait: GAIT[kind], scale: 1 });
  c.wing = wing;
  c.place(0, 0, 0);
  Object.assign(c.want, pose);
  c.speed = 12;
  const dt = 1 / 120;
  let next = 1.2;
  for (let t = 0, n = 0; n < 8; t += dt) {
    c.go(dt, v ? 0 : null, v);
    if (fly) {
      c.flap = { a: 1, p: t * 6.283 * 11, set: 0.12 };
      c.lift = 1;
      for (const L of c.legs) c.home(L, L.at), (L.at.y += 1);
    } else c.feet(dt);
    c.pose(dt);
    if (t < next) continue;
    next += every;
    n++;
    A.shot([{ who: fly ? body.flying : body[kind], rig: world(c) }], { look: [c.pos.x, look + c.lift, c.pos.z], dist, yaw, up: 0.12 * dist, fov: 20 });
  }
}
row('hare', { v: 0.75, every: 0.075, dist: 1.9 });
row('hare', { v: 8.8, every: 0.035, dist: 2.3 });
row('hare', { pose: POSE.hare.freeze, every: 0.01, dist: 1.9 });
row('hare', { pose: POSE.hare.look, every: 0.01, dist: 1.9, look: 0.18, yaw: 1 });
row('squirrel', { v: 4, every: 0.02, dist: 1, look: 0.05 });
row('squirrel', { pose: POSE.squirrel.stand, every: 0.01, dist: 0.9, look: 0.09, yaw: 0.9 });
row('grouse', { v: 0.45, every: 0.07, dist: 2, look: 0.17 });
row('grouse', { pose: POSE.grouse.fly, fly: true, every: 0.0114, dist: 3, look: 0.18, yaw: 2.3 });
A.save(OUT);
