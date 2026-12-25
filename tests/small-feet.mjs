// The legs of hare, squirrel and grouse alone: at every speed, starting, stopping, turning, on a slope. Do planted feet stay, does any
// foot go under the ground, how fast do joints turn? A few seconds of work.
//   node --no-warnings --import ./herd-hook.mjs small-feet.mjs [hz] [strip.jpg]
import { Vector3 as V3 } from 'three';
import { loadSmall, Critter } from '../game/js/critter.js';
import { GAIT } from '../game/js/small.js';
const [, , HZ = '60', PIC] = process.argv,
  K = await loadSmall(),
  dt = 1 / +HZ,
  up = new V3(0, 1, 0),
  v = new V3();
const toe = (c, L) => v.copy(L.c).applyQuaternion(c.Q[L.j[2]]).add(c.P[L.j[2]]).multiplyScalar(c.scale).applyAxisAngle(up, c.yaw).add(c.pos); // prettier-ignore
const PLANS = { hare: [0.75, 3, 5, 8.8], squirrel: [0.5, 0.9, 2.5, 4.6], grouse: [0.25, 0.45, 1.5] };
for (const slope of [0, 0.22])
  for (const kind in PLANS)
    for (const speed of PLANS[kind]) {
      const ground = (x, z) => slope * z + 0.02 * Math.sin(x * 3),
        c = new Critter(K, kind, { ground, gait: GAIT[kind], scale: 1 });
      c.speed = 12;
      c.place(0, 0, 0);
      const feet = c.legs.map(() => null);
      let where = '',
        slide = 0,
        under = 0,
        air = 0,
        planted = 0,
        n = 0,
        old = null,
        top = [0, ''];
      for (let i = 0; i < 5 / dt; i++) {
        const t = i * dt,
          go = t > 0.5 && t < 4;
        c.go(dt, go ? 0.8 * Math.sin(t * 2) : null, go ? speed : 0, 9);
        c.feet(dt);
        c.pose(dt);
        c.legs.forEach((L, k) => {
          const p = toe(c, L);
          under = Math.min(under, p.y - L.toe.y - ground(p.x, p.z));
          if (L.swing) return void (feet[k] = null);
          air = Math.max(air, p.y - L.toe.y - ground(p.x, p.z));
          if (feet[k]) {
            const e = Math.hypot(p.x - feet[k][0], p.z - feet[k][1]);
            if (e > slide) (slide = e), (where = c.J[L.j[0]][0] + ' ' + t.toFixed(2));
          } else feet[k] = [p.x, p.z];
          if (go) planted++;
        });
        if (go) n += c.legs.length;
        const loc = c.Q.map((b, j) => (c.J[j][1] < 0 ? b.clone() : c.Q[c.J[j][1]].clone().conjugate().multiply(b)));
        if (old && t > 0.2)
          loc.forEach((b, j) => {
            const w = /ear|tail|wing/.test(c.J[j][0]) ? 0 : b.angleTo(old[j]) / dt;
            if (w > top[0]) top = [w, c.J[j][0] + ' at ' + t.toFixed(2)];
          });
        old = loc;
      }
      console.log(
        kind.padEnd(9), 'slope', slope, 'speed', String(speed).padEnd(4), 'slide', (slide * 100).toFixed(1), 'cm', where, '| under', (under * 100).toFixed(1), '| planted but in the air', (air * 100).toFixed(1), '| on the ground', ((100 * planted) / n).toFixed(0) + '%', '| fastest', top[0].toFixed(0), 'rad/s', top[1],
      ); // prettier-ignore
    }
