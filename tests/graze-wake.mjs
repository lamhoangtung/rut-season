// Animals nobody sees move as points on the map (js/graze-model.js). When the camera turns to them they must be in the middle of their
// stride: nothing jumps, slides or whirls. The camera looks away, the deer run or walk, the camera turns round to them, again and again.
//   node --no-warnings --import ./sim-hook.mjs graze-wake.mjs [turns] [deer|bison] [hz]
import { boot, seed } from './sim.mjs';
const [turns = 24, kind = 'deer', hz = 60] = process.argv.slice(2),
  dt = 1 / hz;
seed(5);
const G = await boot();
console.info = () => {};
await G.guests();
G.play();
G.wild.calm(true);
if (G.traffic) G.traffic.cars.length = 0;
const D = G.wild[kind],
  me = G.me.rig.pos,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  look = (x, z, away) => {
    G.cam.position.set(me.x, G.height(me.x, me.z) + 2, me.z);
    G.cam.lookAt(away ? 2 * me.x - x : x, G.cam.position.y, away ? 2 * me.z - z : z);
    G.cam.updateMatrixWorld(true);
    G.cam.matrixWorldInverse.copy(G.cam.matrixWorld).invert();
  },
  local = (r, i) => (r.par[i] < 0 ? r.Q[i].clone() : r.Q[r.par[i]].clone().invert().multiply(r.Q[i])),
  step = () => {
    G.time += dt;
    G.frame = (G.frame || 0) + 1;
    D.update(dt);
    D.finish(dt);
  };
// nobody of the herd stands in the way
for (const h of G.every) if (h !== G.pl) h.away = true;
let top = [0, ''],
  slide = [0, ''],
  hop = [0, ''],
  woke = 0,
  fresh = 0,
  points = 0,
  all = 0,
  lame = 0;
const quick = [],
  speeds = [],
  why = {};
for (let n = 0; n < turns; n++) {
  const a = Math.random() * 6.28,
    d = 28 + Math.random() * 14,
    x = me.x + Math.sin(a) * d,
    z = me.z + Math.cos(a) * d;
  if (Math.hypot(x, z) > 62) {
    n--;
    continue;
  }
  D.send({ x, z, now: true, time: 99 });
  look(x, z, true);
  for (let i = 0; i < 20; i++) step();
  // frightened, or only on their way
  if (n % 3) G.fire('hit', { to: D.all[n % D.all.length], by: G.pl });
  else D.send({ x: -x * 0.6, z: -z * 0.6, time: 99 });
  const wait = (0.8 + Math.random() * 3) * hz;
  let was = D.all.map(h => [X(h), Z(h)]);
  for (let i = 0; i < wait; i++) {
    look(X(D.all[0]), Z(D.all[0]), true);
    step();
    for (const [k, h] of D.all.entries()) {
      all++;
      if (h.unseen) points++;
      else {
        const r = h.e.rig,
          k = h.e.group.visible ? 'visible' : h.near <= 20 ? 'near' : r.stot ? 'bounding' : r.mode ? 'act ' + (r.acts.name || r.mode) : 'not alone';
        why[k] = (why[k] || 0) + 1;
      }
      const m = Math.hypot(X(h) - was[k][0], Z(h) - was[k][1]);
      if (h.unseen && m > 1.6) hop = [Math.max(hop[0], m), 'as a point'];
      was[k] = [X(h), Z(h)];
    }
  }
  const mark = new Map(),
    point = new Set(D.all.filter(h => h.unseen));
  for (let i = 0; i < hz * 0.9; i++) {
    look(X(D.all[0]), Z(D.all[0]), false);
    step();
    for (const [k, h] of D.all.entries()) {
      const r = h.e.rig,
        o = mark.get(h),
        v = r.v * h.s * h.pace,
        m = Math.hypot(X(h) - was[k][0], Z(h) - was[k][1]);
      was[k] = [X(h), Z(h)];
      if (h.unseen || !h.e.group.visible) {
        mark.delete(h);
        continue;
      }
      if (!o) {
        woke++;
        if (point.delete(h)) fresh++;
        speeds.push(v);
        if (v > 1 && r.legs.every(q => !q.swing) && !r.air) lame++;
      }
      if (h.skip) continue;
      const now = { l: r.Q.map((q, b) => local(r, b)), f: r.legs.map(q => (q.swing || r.air || q.hold ? null : [q.T.x, q.T.z, q.beta || 0])) };
      if (o) {
        const t = `${v.toFixed(1)} m/s ${r.stot ? 'stot' : r.mode || h.mode}, ${i} frames after`;
        if (m > v * h.dt + 0.12 && m > hop[0]) hop = [m, t];
        for (let b = 1; b < now.l.length; b++) {
          if (/lid|ear|tail|tong|lip|nos|jaw|eye/.test(r.names[b])) continue;
          const w = now.l[b].angleTo(o.l[b]) / (h.dt * h.pace);
          if (w > top[0]) top = [w, r.names[b] + ' ' + t];
          if (w > 70) {
            quick.push(w);
            if (process.env.TALK)
              console.log(
                `  ${w.toFixed(0)} rad/s ${r.names[b]} ${t}, turn ${n}, ${h.look}, step ${(h.dt * 1000).toFixed(0)} ms, woke ${((G.time - h.woke) * 1000).toFixed(0)} ms ago, ${h.near.toFixed(0)} m off`,
              );
          }
        }
        now.f.forEach((f, q) => {
          if (!f || !o.f[q]) return;
          const e = Math.hypot(f[0] - o.f[q][0], f[1] - o.f[q][1]) * h.s;
          if (e > slide[0]) slide = [e, t];
          if (e > 0.02 && process.env.TALK)
            console.log(
              `  foot ${q} moved ${(e * 100).toFixed(0)} cm, body ${(m * 100).toFixed(0)} cm, ${t}, turn ${n}, ${h.look} act ${r.mode} ${r.acts.name}, woke ${((G.time - h.woke) * 1000).toFixed(0)} ms ago, ${D.all
                .filter(b => b !== h)
                .map(
                  b =>
                    `${b.look} ${Math.hypot(X(b) - X(h), Z(b) - Z(h)).toFixed(2)} m ${b.unseen ? 'unseen' : ''} ${b.e.rig.mode || ''} woke ${((G.time - b.woke) * 1000).toFixed(0)}`,
                )
                .join(', ')}`,
            );
        });
      }
      mark.set(h, now);
    }
  }
}
speeds.sort((a, b) => a - b);
console.log(
  `${kind}: seen appearing ${woke} times, ${fresh} of them as points until then, at ${speeds[0]?.toFixed(1)} to ${speeds.at(-1)?.toFixed(1)} m/s (median ${speeds[speeds.length >> 1]?.toFixed(1)}), points ${((points / all) * 100).toFixed(0)}% of the unseen time, else ${JSON.stringify(why)}`,
);
console.log(
  `fastest joint ${top[0].toFixed(0)} rad/s (${top[1]}) | foot moves on the ground ${(slide[0] * 100).toFixed(1)} cm in a frame (${slide[1]}) | body jumps ${(hop[0] * 100).toFixed(0)} cm (${hop[1]}) | joints over 70 rad/s ${quick.length} times | running with all feet down at first sight ${lame}`,
);
process.exit();
