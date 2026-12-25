// Does anybody go into anybody? Deer and bison against elk and each other, exact: every point of the real skin and horns of one against the
// closed skin of the other (depth.mjs). The hard cases: they are held where they stand and somebody walks or gallops straight into them.
//   node --no-warnings --import ./herd-hook.mjs graze-depth.mjs [deer|bison] [case ...]     cases: proof, walk, trot, gallop, flee, press, charge (bison)
// `proof` pushes two bodies into each other on purpose: if it does not report centimetres, the zeros of the other cases mean nothing.
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs'),
  { Animal, measure } = await import('./depth.mjs');
const [, , KIND = 'deer', ...ask] = process.argv,
  MAKE = { deer: 'makeDeer', bison: 'makeBison' }[KIND],
  CASES = ask.length ? ask : ['proof', 'walk', 'trot', 'gallop', KIND === 'bison' ? 'charge' : 'flee', 'press'],
  HZ = 60;
let own;
const s = await sim({
  seed: 7,
  hz: HZ,
  bones: true,
  also: {
    wild: async (G, load) => {
      G.world.now = { hour: 12, snow: 0 };
      G.wild = { all: [], foes: () => [], calm() {} };
      own = (await load(`js/${KIND}.js`))[MAKE](G);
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
  body = new Map(),
  A = h => body.get(h) || (body.set(h, new Animal(h)), body.get(h)),
  still = { dir: null, speed: 0, face: null },
  AT = [8, 14];
G.scene.updateMatrixWorld(true);
for (const h of G.all) h.e.rig.place(h.e.rig.pos.x - 60 / h.s, h.e.rig.pos.z, 0); // the herd out of the way
for (const c of CASES) {
  const w = {};
  own.all.forEach((h, i) => {
    h.led = still;
    h.mode = 'graze';
    h.e.rig.place((AT[0] + (i % 2 ? 1.3 : -0.2)) / h.s, (AT[1] + i * 1.7) / h.s, i * 1.9);
  });
  const near = c === 'press' ? own.all : null;
  G.me.rig.place(AT[0] + 0.4, AT[1] - (c === 'gallop' ? 9 : 4), 0);
  if (c === 'proof') {
    G.tick(1 / HZ);
    const [a] = own.all,
      m = G.me.rig;
    a.e.rig.place(m.pos.x / a.s + 0.25, m.pos.z / a.s, m.yaw ?? 0);
    a.e.finish(1 / HZ);
    a.e.root?.updateMatrixWorld(true);
    measure([A(a), A(me)], w);
    console.log(
      'proof   put 25 cm beside the player:',
      w.skin ? `skin ${w.skin.cm.toFixed(1)} cm deep (${w.skin.bone})` : 'NOTHING FOUND, the test is blind',
      '| measured',
      w.sum?.n ?? 0,
    );
    continue;
  }
  let near1 = 99,
    T = 0,
    worst = [];
  const seen = { top: 0, hit: 0, mode: '', thrown: 0, tail: 0 };
  if (c === 'charge') {
    // the old bull has had enough: he stands eight metres off, side on
    own.all.forEach((h, i) => i && (h.led = null));
    const b = own.all[0];
    b.led = null;
    b.e.rig.place((AT[0] + 0.4) / b.s, (AT[1] + 5) / b.s, 1.9);
    Object.assign(b, { temper: 1.2, rest_: 0, foe: me, told: 9, pawed: true });
    own.all.slice(1).forEach((h, i) => h.e.rig.place((AT[0] + 14) / h.s, (AT[1] + 6 + 5 * i) / h.s, 1));
  }
  const speed = { walk: 1.6, trot: 4, gallop: 10, flee: 9, press: 1.4, charge: 0 }[c],
    t0 = performance.now();
  for (let i = 0; i < HZ * (c === 'gallop' ? 2.8 : c === 'charge' ? 6 : c === 'walk' || near ? 4.5 : 2.6) && performance.now() - t0 < 100000; i++) {
    T = i / HZ;
    // press: all of them walk to one place; flee: let go when the player is close
    if (near) for (const h of near) h.led = { dir: Math.atan2(AT[0] - X(h), AT[1] + 2 - Z(h)), speed: 1 / h.s / h.pace, face: null };
    if (c === 'flee' && Math.hypot(X(me) - X(own.all[0]), Z(me) - Z(own.all[0])) < 6) for (const h of own.all) h.led = null;
    G.auto = { dir: near ? Math.atan2(AT[0] - X(me), AT[1] + 2 - Z(me)) : 0, speed };
    G.tick(1 / HZ);
    if (c === 'charge') {
      const b = own.all[0],
        m = me.e.rig;
      seen.top = Math.max(seen.top, b.e.rig.v * b.s * b.pace);
      seen.tail = Math.max(seen.tail, b.tail);
      if (process.env.TALK && i % 6 === 0)
        console.log(
          T.toFixed(2),
          b.mode,
          'temper',
          b.temper.toFixed(2),
          'lined',
          b.lined,
          'v',
          (b.e.rig.v * b.s * b.pace).toFixed(1),
          'rig',
          b.e.rig.mode,
          b.e.rig.acts?.name,
          'apart',
          Math.hypot(X(me) - X(b), Z(me) - Z(b)).toFixed(2),
          'yaw',
          b.e.rig.yaw.toFixed(2),
          'clear',
          G.herd.nav.clear(X(b), Z(b), X(b) + Math.sin(b.e.rig.yaw) * 3.4, Z(b) + Math.cos(b.e.rig.yaw) * 3.4, 1),
          'water',
          G.world.water.depth(X(b) + Math.sin(b.e.rig.yaw) * 3, Z(b) + Math.cos(b.e.rig.yaw) * 3).toFixed(2),
        );
      if (!seen.hit && me.gored != null) (seen.hit = T), (seen.x = X(me)), (seen.z = Z(me)), (seen.hp = me.hp ?? G.pl.hp);
      if (seen.hit)
        (seen.thrown = Math.max(seen.thrown, Math.hypot(X(me) - seen.x, Z(me) - seen.z))),
          m.mode && !seen.mode.includes(m.mode) && (seen.mode += ' ' + m.mode + (m.fight?.how ? ':' + m.fight.how : ''));
    }
    if (i % 3) continue;
    const L = [...own.all, me].filter(h => !h.away && !h.dead);
    for (let a = 0; a < L.length; a++)
      for (let b = a + 1; b < L.length; b++) {
        const d = Math.hypot(X(L[a]) - X(L[b]), Z(L[a]) - Z(L[b]));
        near1 = Math.min(near1, d);
        if (d > 3) continue;
        w.t = T.toFixed(2);
        w.now = null;
        measure([A(L[a]), A(L[b])], w);
        if (w.now?.skin > 1 || w.now?.flesh > 1) worst.push([Math.max(w.now.skin, w.now.flesh).toFixed(1), T.toFixed(2)]);
      }
  }
  const f = k => (w[k] ? `${w[k].cm.toFixed(2)} cm (${w[k].bone}, ${w[k].who} in ${w[k].of}, ${w[k].t} s, ${w[k].mode})` : '0');
  console.log(
    c.padEnd(7),
    `${T.toFixed(1)} s, measured ${w.sum?.n ?? 0} pairs, closest middles ${near1.toFixed(2)} m`,
    '| skin',
    f('skin'),
    '| horn in flesh',
    f('flesh'),
    '| horn in horn',
    f('horn'),
    '| over 1 cm',
    worst.length,
    worst.slice(0, 5).join(' '),
  );
  if (c === 'charge')
    console.log(
      `        charge: up to ${seen.top.toFixed(1)} m/s, tail ${seen.tail.toFixed(2)}, ${seen.hit ? `hit at ${seen.hit.toFixed(2)} s, the elk moved ${seen.thrown.toFixed(1)} m,${seen.mode || ' stayed on its feet'}` : 'NO HIT'}`,
    );
  own.all.forEach(h => (h.led = null));
}
process.exit(0);
