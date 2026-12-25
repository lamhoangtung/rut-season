// A clumsy player among the bison: is he always warned before a charge, and does he get his peace after it? Without pictures.
//   node --no-warnings --import ./herd-hook.mjs bison-temper.mjs [seconds] [case ...]
// stay: walks up to the nearest one again and again and stands there. poke: hits it with the antlers every four seconds. leave: goes away
// after every charge and comes back half a minute later.
import { sim } from './herd-sim.mjs';
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const [, , LONG = '75', ...ask] = process.argv,
  HZ = 30;
let own, T;
const s = await sim({
  seed: 11,
  hz: HZ,
  bones: false,
  also: {
    wild: async (G, load) => {
      G.world.now = { hour: 12, snow: 0 };
      G.wild = { all: [], foes: () => [], calm() {} };
      own = (await load('js/bison.js')).makeBison(G);
      await own.ready;
      G.wild.all = own.all;
      const wrestle = G.rival.wrestle,
        mine = G.herd.mine;
      G.rival.wrestle = dt => (own.update(dt), wrestle(dt));
      G.herd.mine = dt => (own.finish(dt), mine(dt));
    },
  },
});
const { G } = s,
  me = G.pl,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
let log = [];
G.on('charge', ({ who, to }) => to === me && log.push({ t: T, who }));
for (const h of G.all) if (h !== me) h.e.rig.place(h.e.rig.pos.x - 60 / h.s, h.e.rig.pos.z, 0);
let bad = 0;
for (const c of ask.length ? ask : ['stay', 'poke', 'leave']) {
  log = [];
  me.hp = 100;
  me.dead = false;
  me.gored = null;
  me.e.rig.mode = null;
  me.e.rig.down = false;
  me.e.rig.place(8 / me.s, 14 / me.s, 0);
  own.all.forEach((h, i) => {
    h.e.rig.place((8 + 5 * i) / h.s, 24 / h.s, 3);
    Object.assign(h, { mode: 'graze', temper: 0, rest_: 0, told: 0, pawed: false, way: null, hits: null });
  });
  const saw = new Map(own.all.map(h => [h, { up: 0, paw: 0 }])),
    hits = [];
  let last = null,
    lost = 0,
    hp = 100,
    shy = 0;
  for (let i = 0; i < +LONG * HZ; i++) {
    T = i / HZ;
    const near = own.all.reduce((a, h) => (Math.hypot(X(h) - X(me), Z(h) - Z(me)) < Math.hypot(X(a) - X(me), Z(a) - Z(me)) ? h : a)),
      d = Math.hypot(X(near) - X(me), Z(near) - Z(me)),
      to = Math.atan2(X(near) - X(me), Z(near) - Z(me));
    G.auto = T < shy ? { dir: to + Math.PI, speed: 1.7 } : d > 4 ? { dir: to, speed: 1.7 } : { dir: null, speed: 0 };
    if (c === 'poke' && i % (4 * HZ) === 0 && d < 5) G.fire('hit', { to: near, by: me });
    const n = log.length;
    G.tick(1 / HZ);
    for (const h of own.all) {
      const q = saw.get(h);
      if (h.tail > 0.7 && h.mode !== 'charge') q.up += 1 / HZ;
      if (h.e.rig.mode === 'act' && h.e.rig.acts.name === 'paw') q.paw += 1 / HZ;
    }
    for (const e of log.slice(n)) {
      const q = saw.get(e.who);
      Object.assign(e, { up: q.up, paw: q.paw, since: last == null ? null : T - last });
      last = T;
      for (const v of saw.values()) v.up = v.paw = 0;
    }
    if (me.gored != null && me.gored !== hits.at(-1)) hits.push(me.gored), c === 'leave' && (shy = T + 25);
    if (me.hp < hp - 1) lost += hp - me.hp;
    hp = me.hp = Math.max(me.hp, 40); // it has to live through the whole test
  }
  console.log(`${c}: ${log.length} charges, ${hits.length} hits in ${LONG} s, health lost ${lost.toFixed(0)}`);
  for (const e of log) {
    const ok = e.up > 2.5 && e.paw > 0.5 && (e.since == null || e.since > (c === 'poke' ? 5 : 9));
    if (!ok) bad++;
    console.log(
      `  at ${e.t.toFixed(1)} s ${e.who.look}: tail up ${e.up.toFixed(1)} s and pawing ${e.paw.toFixed(1)} s before it, ${e.since == null ? 'the first' : e.since.toFixed(1) + ' s after the last'}${ok ? '' : '  FAULT'}`,
    );
  }
}
console.log(bad ? bad + ' faults' : 'all well');
process.exit(bad ? 1 : 0);
