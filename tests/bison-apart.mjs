// Bison among themselves and with the player leaning on one: how far is anybody pushed in a single step, how far do planted feet slide,
// how deep is skin in skin (depth.mjs, a few times a second)?
//   node --no-warnings --import ./herd-hook.mjs bison-apart.mjs [case ...]     cases: cross, meet, tail, lie, side, front, back      TALK=1, HZ=60
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs'),
  { Animal, measure } = await import('./depth.mjs');
const ask = process.argv.slice(2),
  CASES = ask.length ? ask : ['cross', 'meet', 'tail', 'lie', 'side', 'front', 'back'],
  HZ = +(process.env.HZ || 60),
  AT = [8, 14];
let own;
const { G } = await sim({
  seed: 7,
  hz: HZ,
  bones: true,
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
const me = G.pl,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  A = new Map(),
  body = h => A.get(h) || (A.set(h, new Animal(h)), A.get(h)),
  [a, b, c] = own.all,
  still = { dir: null, speed: 0, face: null };
let T = 0,
  steps = [];
const was = G.contacts.solve;
G.contacts.solve = (h, ...o) => {
  const at = [...own.all, me].map(m => [X(m), Z(m)]),
    r = was.call(G.contacts, h, ...o);
  [...own.all, me].forEach((m, i) => {
    const d = Math.hypot(X(m) - at[i][0], Z(m) - at[i][1]);
    m.shoved = (m.shoved || 0) + d;
    if (d > 0.02 && process.env.TALK) {
      const c = r.elk || r.by;
      console.log(
        `  ${T.toFixed(2)} ${m.look || 'player'} (${m.e.rig.acts.name} ${m.e.rig.t.toFixed(1)}) ${(d * 100).toFixed(1)} cm, solving ${h.look || 'player'}`,
        c
          ? `group ${c.g} of ${c.A.look} against ${c.part} ${c.region} of ${c.B.look}, ${(c.d * 100).toFixed(1)} cm deep, way out ${c.n.x.toFixed(2)} ${c.n.y.toFixed(2)} ${c.n.z.toFixed(2)}`
          : '',
      );
    }
  });
  return r;
};
G.scene.updateMatrixWorld(true);
for (const h of G.all) h.e.rig.place(h.e.rig.pos.x - 60 / h.s, h.e.rig.pos.z, 0);
const put = (h, x, z, yaw) => h && h.e.rig.place((AT[0] + x) / h.s, (AT[1] + z) / h.s, yaw),
  to = (h, x, z, v) => {
    const dx = AT[0] + x - X(h),
      dz = AT[1] + z - Z(h);
    h.led = Math.hypot(dx, dz) < 0.5 ? still : { dir: Math.atan2(dx, dz), speed: v / h.s / h.pace, face: null };
  };
if (process.env.FIRM) for (const h of own.all) h.firm = +process.env.FIRM;
let bad = 0;
for (const k of CASES) {
  for (const h of own.all) {
    h.e.rig.acts.reset?.();
    h.led = still;
    Object.assign(h, { mode: 'graze', temper: 0, rest_: 60 });
  }
  put(a, 0, 0, 0);
  put(b, 30, 0, 0);
  put(c, 30, 8, 0);
  me.e.rig.place(AT[0] - 30, AT[1], 0);
  G.auto = { dir: null, speed: 0 };
  let press = null;
  if (k === 'cross') put(a, 0, -4, 0), put(b, -4, 0, Math.PI / 2), put(c, 4, 0.5, -Math.PI / 2);
  if (k === 'meet') put(a, 0, -5, 0), put(b, 0.3, 5, Math.PI);
  if (k === 'tail') put(a, 0, 0, 0), put(b, 0.2, -5, 0);
  if (k === 'lie') put(a, 0, 0, 0), put(b, 2.4, 0.2, 0.3), put(c, -2.4, -0.3, 2.9);
  if (k === 'side') me.e.rig.place(AT[0] - 4, AT[1] + 0.3, Math.PI / 2), (press = 0);
  if (k === 'front') me.e.rig.place(AT[0] + 0.1, AT[1] + 5, Math.PI), (press = 0);
  if (k === 'back') me.e.rig.place(AT[0] + 0.1, AT[1] - 5, 0), (press = 0);
  const top = new Map(),
    sum = new Map(),
    feet = new Map(),
    slide = new Map(),
    w = {};
  const t0 = performance.now(),
    all = [...own.all, me],
    lie = k === 'lie' ? [a, b, c] : [];
  let from = null;
  for (let i = 0; i < HZ * (k === 'lie' ? 14 : 9) && performance.now() - t0 < 90000; i++) {
    T = i / HZ;
    if (k === 'cross') to(a, 0, 6, 1), to(b, 6, 0, 1), to(c, -6, 0.5, 1);
    if (k === 'meet') to(a, 0, 6, 1.2), to(b, 0.3, -6, 1.2);
    if (k === 'tail') to(b, 0.2, 6, 1.2);
    if (k === 'lie') for (const h of lie) (h.led = still), i === 5 && G.herd.mind.act(h, 'lie', { bed: false });
    if (press != null) G.auto = { dir: Math.atan2(AT[0] - X(me) + (X(a) - AT[0]), Z(a) - Z(me)), speed: 1.6 };
    from ??= [X(a), Z(a)];
    for (const h of all) h.shoved = 0;
    G.tick(1 / HZ);
    // what is left of it at the end of the frame
    for (const h of own.all) if (h.px != null && h.shoved) h.shoved = Math.min(h.shoved, Math.hypot(X(h) - h.px * h.s, Z(h) - h.pz * h.s));
    if (T < 0.3) continue;
    for (const h of all) {
      const r = h.e.rig;
      if (h.shoved > (top.get(h)?.[0] || 0)) top.set(h, [h.shoved, T]);
      sum.set(h, (sum.get(h) || 0) + h.shoved);
      const f = feet.get(h) || (feet.set(h, []), feet.get(h));
      r.legs.forEach((l, q) => {
        if (l.swing || r.air || l.hold) f[q] = null;
        else if (f[q]) {
          const d = Math.hypot(l.T.x - f[q][0], l.T.z - f[q][1]) * h.s;
          if (d > (slide.get(h)?.[0] || 0)) slide.set(h, [d, T]);
        } else f[q] = [l.T.x, l.T.z];
      });
    }
    if (process.env.TALK && i % 6 === 0)
      console.log(
        T.toFixed(2),
        all
          .map(
            h =>
              `${h.look || 'player'} ${(X(h) - AT[0]).toFixed(2)},${(Z(h) - AT[1]).toFixed(2)} v ${(h.e.rig.v * h.s).toFixed(2)} yaw ${h.e.rig.yaw.toFixed(1)} air ${(h.air ?? 9).toFixed(2)} pushed ${(h.shoved * 100).toFixed(1)}`,
          )
          .join(' | '),
      );
    if (i % (HZ / 5) === 0) {
      const was = w.skin?.cm || 0;
      measure(all.filter(h => Math.hypot(X(h) - AT[0], Z(h) - AT[1]) < 9).map(body), Object.assign(w, { t: T }));
      // which bone of the first bison that point is nearest to
      if (w.skin && w.skin.cm > was) {
        const r = a.e.rig,
          [x, y, z] = w.skin.at;
        w.skin.near = r.names
          .map((n, j) => [Math.hypot(r.P[j].x * a.s - x, r.P[j].y * a.s - y, r.P[j].z * a.s - z), n])
          .sort((p, q) => p[0] - q[0])[0]
          .map(v => v.toFixed?.(2) ?? v)
          .join(' m from ');
      }
    }
  }
  const cm = (m, h) => `${((m.get(h)?.[0] || 0) * 100).toFixed(1)}${m.get(h) ? ` (${m.get(h)[1].toFixed(1)} s)` : ''}`,
    ok = own.all.every(h => (top.get(h)?.[0] || 0) <= 0.02 && (slide.get(h)?.[0] || 0) <= 0.02) && !(w.skin?.cm > 1);
  if (!ok) bad++;
  console.log(
    `${k.padEnd(6)} ${T.toFixed(1)} s, skin in skin ${w.skin ? w.skin.cm.toFixed(2) + ' cm ' + `${w.skin.bone} of ${w.skin.who} in ${w.skin.of} at ${w.skin.t.toFixed(1)} s, ${w.skin.near}` : 0}, the first bison ended ${Math.hypot(X(a) - from[0], Z(a) - from[1]).toFixed(2)} m from where it was${ok ? '' : '   FAULT'}`,
  );
  for (const h of all)
    if (top.get(h) || slide.get(h))
      console.log(
        `       ${(h.look || 'player').padEnd(22)} cm: most in one step ${cm(top, h)}, in all ${((sum.get(h) || 0) * 100).toFixed(0)}, feet slide ${cm(slide, h)}`,
      );
}
process.exit(bad ? 1 : 0);
