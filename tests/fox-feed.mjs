// The fox and a dead cow without pictures: from eight sides, does it get to the hindquarters, stand still there and feed?
// And does its head go into the body? Every point of the real skin of one against the closed skin of the other (depth.mjs), with a proof first.
//   node --no-warnings --import ./herd-hook.mjs fox-feed.mjs [x,z] [first side, 0 to 7] [last side]
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs'),
  { Animal, depth } = await import('./depth.mjs');
let S, G;
await sim({
  seed: 5,
  hz: 30,
  bones: true,
  also: {
    wild: async (g, load) => {
      G = g;
      G.world.now = { hour: 18.2, snow: 0 };
      G.world.water.level ??= () => 0;
      S = (await load('js/small.js')).makeSmall(G);
      G.wild = { all: [], foes: () => [], calm() {}, small: S };
      await S.ready;
    },
  },
});
const h = S.fox.who,
  r = h.e.rig,
  cow = G.cows.find(c => !c.calf && !c.dead);
const skin = [];
// centimetres of the deepest point, and which bone it belongs to
function deep() {
  if (!skin.length) skin.push(new Animal(h), new Animal(cow));
  for (const a of skin) a.h.e.group.updateMatrixWorld(true), a.pose();
  const [a, b] = skin,
    m = depth(a, a.body, b, b.body),
    n = depth(b, b.body, a, a.body);
  return m.d > n.d ? { cm: m.d * 100, by: 'fox ' + m.bone } : { cm: n.d * 100, by: n.bone ? 'cow ' + n.bone : '' };
}
// metres from the fox's head to the nearest point of the cow (both posed by deep())
function gap() {
  const [a, b] = skin.map(e => e.body),
    head = a.uniq.filter((i, n) => n % 2 === 0 && /^(jaw|lip|nos)/.test(skin[0].part(a, i))),
    c = head[0] * 3,
    near = b.uniq.filter(j => Math.abs(b.p[j * 3] - a.p[c]) < 0.5 && Math.abs(b.p[j * 3 + 2] - a.p[c + 2]) < 0.5);
  let d = 1;
  for (const i of head)
    for (const j of near) {
      const x = a.p[i * 3] - b.p[j * 3],
        y = a.p[i * 3 + 1] - b.p[j * 3 + 1],
        z = a.p[i * 3 + 2] - b.p[j * 3 + 2];
      d = Math.min(d, x * x + y * y + z * z);
    }
  return Math.sqrt(d);
}
let away = 0;
G.auto = () => ({ dir: 0, speed: 0 });
const go = (t, f) => {
  for (let i = 0; i < t * 30; i++) {
    G.tick(1 / 30);
    S.update(1 / 30);
    S.finish(1 / 30);
    f?.(i / 30);
  }
};
const q = process.argv[2] ? process.argv[2].split(',').map(Number) : [18, 4];
G.me.rig.place(q[0] - 40, q[1] - 30, 0.6);
cow.e.rig.place(q[0] / cow.s, q[1] / cow.s, 0.4);
go(0.3);
cow.hp = 0;
cow.dead = true;
cow.e.rig.fight.die(1, 0.2, 'ribs', 1);
go(4);
{
  const p = cow.e.rig.P[cow.e.rig.ix.hips];
  Object.assign(h, { away: false, mode: 'watch', wait: 9 });
  r.place((p.x * cow.s) / h.s, (p.z * cow.s) / h.s, 1);
  h.e.finish(1 / 30);
  const w = deep();
  console.log(`proof: set down in the middle of the cow ${w.cm.toFixed(1)} cm (${w.by})`, w.cm > 3 ? '' : 'THE TEST IS BLIND');
}
for (let k = +(process.argv[3] ?? 0); k <= +(process.argv[4] ?? 7); k++) {
  const a = (k * Math.PI) / 4;
  h.away = false;
  h.led = null;
  r.mode = null;
  r.place((q[0] + Math.sin(a) * 6) / h.s, (q[1] + Math.cos(a) * 6) / h.s, a + Math.PI);
  Object.assign(h, { food: cow, next: 90, mode: 'eat', wait: 9, t: 0, fed: false, lined: false, way: null });
  let at = null,
    eat = 0,
    still = 0,
    n = 0,
    lost = 0,
    left = null,
    nose = 9,
    f = 0,
    held = [],
    face = [],
    hip = null,
    in_ = { cm: 0, by: '' };
  for (const o of G.all || G.every) if (o !== cow && !o.me && o.e?.rig && !o.away) o.e.rig.place((q[0] - 55) / o.s, o.e.rig.pos.z, 0); // nobody to be afraid of
  go(20, t => {
    if (h.mode !== 'eat') left ??= t.toFixed(1) + ' ' + h.mode;
    if (h.fed) at ??= t;
    // on its way in every fifth frame, at the meal every twelfth
    if (f++ % 5 === 0 && Math.hypot(r.pos.x * h.s - q[0], r.pos.z * h.s - q[1]) < 3.2) {
      const w = deep();
      if (w.cm > in_.cm) in_ = { ...w, t };
      const b = h.gnaw;
      // teeth in the hide: how far off is the muzzle?
      if (b && b.t > 0.45 && b.t < 1.9) held.push(gap() * 100), face.push(b.air * 100);
      if (process.env.TALK && h.fed)
        console.log(
          t.toFixed(1),
          w.cm.toFixed(1),
          w.by,
          `from the skin ${(gap() * 100).toFixed(1)}`,
          b
            ? `bite ${b.t.toFixed(2)} pull ${r.meal.pull.toFixed(2)} missing ${(r.acts.err * h.s * 100).toFixed(1)} cm, ${(b.at.y - G.height(b.at.x, b.at.z)).toFixed(2)} high`
            : 'looking',
        );
    }
    if (at == null || h.mode !== 'eat') return;
    n++;
    // how far the body swings behind the teeth
    const c = r.P[r.ix.hips],
      u = (c.x * Math.sin(r.yaw) + c.z * Math.cos(r.yaw)) * h.s * 100;
    if (h.gnaw?.t > 0.5 && h.gnaw.t < 2) (hip ??= [u, u]), (hip[0] = Math.min(hip[0], u)), (hip[1] = Math.max(hip[1], u));
    if (!h.fed) lost++;
    if (r.v * h.s < 0.05) still++;
    if ((r.act?.eat ?? h.do?.eat ?? 0) > 0.5) eat++;
    const b = r.P[r.ix.head],
      p = cow.e.rig.P[cow.e.rig.ix.hips];
    nose = Math.min(nose, Math.hypot(b.x * h.s - p.x * cow.s, b.z * h.s - p.z * cow.s));
  });
  const ok = at != null && still / n > 0.9 && !lost && in_.cm < 1;
  if (!ok) away++;
  console.log(
    `from ${k * 45}°: there after ${at?.toFixed(1) ?? 'never'} s, still ${((100 * still) / n) | 0} %, off the spot ${lost} frames, head to hips ${nose.toFixed(2)} m, into the skin ${in_.cm.toFixed(2)} cm ${in_.by} ${in_.t ? 'at ' + in_.t.toFixed(1) + ' s' : ''}`,
    held.length
      ? `| teeth in the hide: ${Math.min(...held).toFixed(1)} to ${Math.max(...held).toFixed(1)} cm off, ${held.filter(v => v < 1.2).length} of ${held.length} within 1.2, the head itself ${face.sort((a, b) => a - b)[face.length >> 1].toFixed(1)} in the middle and ${face[(face.length * 0.9) | 0].toFixed(1)} in nine of ten, hips swing ${(hip[1] - hip[0]).toFixed(1)} cm`
      : '',
    left ? 'left ' + left : '',
    ok ? '' : 'FAULT',
  );
}
console.log(away ? away + ' faults' : 'all well');
process.exit(away ? 1 : 0);
