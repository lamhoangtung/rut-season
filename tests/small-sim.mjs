// Hare, squirrels, grouse and fox without pictures: what they do while the player walks the trails, whether their feet stay where they
// were put, whether a joint snaps, and what it costs.
//   node --no-warnings --import ./herd-hook.mjs small-sim.mjs [minutes] [seed] [hz]        TALK=1 tells every change of mind
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { sim } from './herd-sim.mjs';
const [, , MIN = '2', SEED = '3', HZ = '60'] = process.argv;
let S, G;
await sim({
  seed: +SEED,
  hz: +HZ,
  bones: false,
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
const { TRAILS } = await import('../game/js/land.js'),
  st = new Map(),
  costs = [],
  say = process.env.TALK,
  v = new V3(),
  q = new Q4(),
  up = new V3(0, 1, 0),
  fox = S.fox?.who,
  foxes = {},
  spooks = {};
let T = 0,
  leg = 0,
  way = [...TRAILS[2], ...TRAILS[4], ...TRAILS[0]].filter(p => Math.hypot(...p) < 66);
G.on('spook', d => (spooks[d.kind] = (spooks[d.kind] || 0) + 1));
// the player walks the trails, sometimes at a run
G.auto = () => {
  const p = G.me.rig.pos;
  let g = way[leg % way.length];
  if (Math.hypot(g[0] - p.x, g[1] - p.z) < 2.5) g = way[++leg % way.length];
  return { dir: Math.atan2(g[0] - p.x, g[1] - p.z), speed: T % 40 < 8 ? 8 : T % 23 < 4 ? 0 : 1.9 };
};
const toe = (c, L) => v.copy(L.c).applyQuaternion(c.Q[L.j[2]]).add(c.P[L.j[2]]).multiplyScalar(c.scale).applyAxisAngle(up, c.yaw).add(c.pos);
for (const c of S.tiny)
  st.set(c, { modes: {}, was: c.mode, gap: [0, ''], slide: [0, ''], under: [0, ''], top: [0, ''], feet: c.legs.map(() => null), pq: null, near: 99 });
for (let i = 0, n = Math.round(+MIN * 60 * +HZ); i < n; i++) {
  T = i / +HZ;
  G.tick(1 / +HZ);
  const t0 = performance.now();
  S.update(1 / +HZ);
  S.finish(1 / +HZ);
  costs.push(performance.now() - t0);
  if (fox) foxes[fox.mode] = (foxes[fox.mode] || 0) + 1 / +HZ;
  if (say && fox && fox.mode !== fox.was)
    console.log(
      T.toFixed(1).padStart(6),
      'fox',
      fox.was,
      '->',
      fox.mode,
      (fox.e.rig.pos.x * fox.s).toFixed(1),
      (fox.e.rig.pos.z * fox.s).toFixed(1),
      'player',
      troopNear(fox).toFixed(1),
    ),
      (fox.was = fox.mode);
  for (const [c, o] of st) {
    if (c.mode !== o.was) {
      if (say)
        console.log(
          T.toFixed(1).padStart(6),
          c.kind,
          o.was,
          '->',
          c.mode,
          c.pos.x.toFixed(1),
          c.pos.z.toFixed(1),
          'player',
          Math.hypot(c.pos.x - G.me.rig.pos.x, c.pos.z - G.me.rig.pos.z).toFixed(1),
        );
      o.was = c.mode;
    }
    o.modes[c.mode] = (o.modes[c.mode] || 0) + 1 / +HZ;
    if (c.mode === 'gone') {
      o.pq = null;
      o.feet.fill(null);
      continue;
    }
    if (c.mode !== 'fly' && c.mode !== 'dive' && c.mode !== 'peek' && c.mode !== 'climb')
      c.legs.forEach((L, k) => {
        const held = L.fore && c.now.up > 0.02,
          p = toe(c, L),
          g = p.y - c.ground(p.x, p.z);
        if (g < o.under[0]) o.under = [g, `${c.mode} ${T.toFixed(1)}`];
        if (L.swing || held) return void (o.feet[k] = null);
        const e = Math.hypot(p.x - L.at.x, p.z - L.at.z);
        if (e > o.gap[0]) o.gap = [e, `${c.mode} v${c.v.toFixed(1)} ${L.fore ? 'fore' : 'hind'} ${T.toFixed(1)}`];
        if (o.feet[k]) {
          const s = Math.hypot(p.x - o.feet[k][0], p.z - o.feet[k][1]);
          if (s > o.slide[0]) o.slide = [s, `${c.mode} v${c.v.toFixed(1)} ${L.fore ? 'fore' : 'hind'} ${T.toFixed(1)}`];
        } else o.feet[k] = [p.x, p.z];
      });
    else o.feet.fill(null);
    if (o.pq)
      c.Q.forEach((b, j) => {
        const p = c.J[j][1];
        if (p < 0 || /ear|tail|wing/.test(c.J[j][0])) return;
        const w = q.copy(c.Q[p]).conjugate().multiply(b).angleTo(o.pq[j]) * +HZ;
        if (w > o.top[0]) o.top = [w, `${c.J[j][0]} ${c.mode} v${c.v.toFixed(1)} ${T.toFixed(1)}`];
      });
    o.pq = c.Q.map((b, j) => (c.J[j][1] < 0 ? b.clone() : c.Q[c.J[j][1]].clone().conjugate().multiply(b)));
  }
}
function troopNear(h) {
  return Math.hypot(h.e.rig.pos.x * h.s - G.me.rig.pos.x, h.e.rig.pos.z * h.s - G.me.rig.pos.z);
}
const cm = a => (a[0] * 100).toFixed(1) + ' cm (' + a[1] + ')';
for (const [c, o] of st)
  console.log(
    c.kind.padEnd(9),
    'reach short',
    cm(o.gap),
    '| slide',
    cm(o.slide),
    '| under',
    cm(o.under),
    '| joint',
    o.top[0].toFixed(0),
    'rad/s',
    o.top[1],
    '|',
    Object.entries(o.modes)
      .map(([k, n]) => k + ' ' + n.toFixed(0))
      .join(' '),
  );
if (fox)
  console.log(
    'fox',
    Object.entries(foxes)
      .map(([k, n]) => k + ' ' + n.toFixed(0))
      .join(' '),
  );
costs.sort((a, b) => a - b);
console.log(
  'spooks',
  JSON.stringify(spooks),
  '| holes',
  S.tiny[0] && S.tiny.find(c => c.kind === 'squirrel')?.hole ? 'yes' : 'none',
  `| cost median ${costs[costs.length >> 1].toFixed(3)} ms, 95% ${costs[(costs.length * 0.95) | 0].toFixed(3)}, worst ${costs.at(-1).toFixed(1)}`,
);
