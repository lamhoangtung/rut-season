// The bison's blow, step by step and without pictures: how hard contact has to push the bison back, how far its planted feet are dragged,
// and what becomes of the elk. The player stands side on, face to face or tail on, with a run-up or right in front of its nose.
// down: it lies on the ground already and must be left alone. cross: it runs across the line and gets away.
//   node --no-warnings --import ./herd-hook.mjs bison-blow.mjs [hz] [case ...]        TALK=1 tells every step round the hit
import { sim } from './herd-sim.mjs';
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const [, , HZ = '60', ...ask] = process.argv,
  CASES = { side: [8, 1.57], face: [8, 3.14], tail: [8, 0], near: [2.9, 1.57], nose: [3.5, 3.14], down: [7, 1.57], cross: [9, 1.57] };
let own,
  D,
  T = 0,
  push = 0;
const s = await sim({
  seed: 7,
  hz: +HZ,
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
  Z = h => h.e.rig.pos.z * h.s,
  AT = [8, 14],
  b = own.all[0],
  solve = G.contacts.solve;
G.contacts.solve = function (h, ...a) {
  const x = X(b),
    z = Z(b),
    r = solve.call(this, h, ...a);
  push += Math.hypot(X(b) - x, Z(b) - z);
  return r;
};
for (const h of G.all) if (h !== me) h.e.rig.place(h.e.rig.pos.x - 60 / h.s, h.e.rig.pos.z, 0);
let bad = 0;
for (const c of ask.length ? ask : Object.keys(CASES)) {
  const [far, yaw] = CASES[c];
  // everybody fresh: the elk on its feet, the bison looking at it
  me.hp = 100;
  me.dead = false;
  me.gored = null;
  me.e.rig.fight?.stand?.();
  me.e.rig.mode = null;
  me.e.rig.place(AT[0] / me.s, AT[1] / me.s, yaw);
  b.led = null;
  b.e.rig.place(AT[0] / b.s, (AT[1] - far) / b.s, 0);
  own.all.slice(1).forEach((h, i) => h.e.rig.place((AT[0] + 24) / h.s, (AT[1] + 6 + 6 * i) / h.s, 1));
  Object.assign(b, { mode: 'graze', temper: 1.2, rest_: 0, foe: me, told: 9, pawed: true, way: null, hits: null });
  G.auto = c === 'cross' ? { dir: yaw, speed: 6 } : { dir: null, speed: 0 };
  if (c === 'cross') me.e.rig.place((AT[0] - 9) / me.s, AT[1] / me.s, yaw);
  if (c === 'down') me.e.rig.fight.knock(1, 0, 1, true, 'ribs', 'bowled');
  let top = 0,
    sum = 0,
    hit = null,
    drag = 0,
    vmax = 0,
    was = '',
    fast = [0, ''],
    pl = null;
  const local = (r, i) => (r.par[i] < 0 ? r.Q[i].clone() : r.Q[r.par[i]].clone().invert().multiply(r.Q[i]));
  const feet = [],
    from = [X(me), Z(me)];
  for (let i = 0; i < +HZ * (c === 'down' ? 8 : 5); i++) {
    T = i / +HZ;
    push = 0;
    G.tick(1 / +HZ);
    const r = b.e.rig,
      v = r.v * b.s * b.pace;
    vmax = Math.max(vmax, v);
    top = Math.max(top, push);
    sum += push;
    if (me.gored != null) hit ??= T;
    r.legs.forEach((l, k) => {
      const w = feet[k];
      if (l.swing || r.air || l.hold) feet[k] = null;
      else if (w) drag = Math.max(drag, Math.hypot(l.T.x - w[0], l.T.z - w[1]) * b.s);
      else feet[k] = [l.T.x, l.T.z];
    });
    const l = r.Q.slice(0, 40).map((_, j) => local(r, j));
    if (pl && i > 5)
      l.forEach((q, j) => {
        const w = q.angleTo(pl[j]) * +HZ;
        if (j && w > fast[0] && !/lid|ear|tail|tong|lip|nos|jaw/.test(r.names[j])) fast = [w, `${r.names[j]} at ${T.toFixed(2)} s`];
      });
    pl = l;
    const now = `${b.mode} me ${me.e.rig.mode || '-'}`;
    if (process.env.TALK && (now !== was || push > 0.02 || (hit != null && T - hit < 0.5)))
      console.log(
        `  ${T.toFixed(2)} ${now.padEnd(20)} bison v ${v.toFixed(1)} apart ${Math.hypot(X(me) - X(b), Z(me) - Z(b)).toFixed(2)} elk moved ${Math.hypot(X(me) - from[0], Z(me) - from[1]).toFixed(2)} pushed back ${(push * 100).toFixed(1)} cm`,
      );
    was = now;
  }
  const ok = top < 0.05 && drag < 0.03 && fast[0] < 60 && (c === 'down' ? hit == null || hit > 5 : c === 'cross' || hit != null);
  if (!ok) bad++;
  console.log(
    `${c.padEnd(5)} hit ${hit?.toFixed(2) ?? 'never'} s, fastest ${vmax.toFixed(1)} m/s, pushed back at most ${(top * 100).toFixed(1)} cm a step, ${(sum * 100).toFixed(0)} cm in all, feet dragged ${(drag * 100).toFixed(1)} cm, fastest joint ${fast[0].toFixed(0)} rad/s (${fast[1]}), elk moved ${Math.hypot(X(me) - from[0], Z(me) - from[1]).toFixed(1)} m, hp ${me.hp?.toFixed(0)}${ok ? '' : '  FAULT'}`,
  );
}
process.exit(bad ? 1 : 0);
