// The bison on its back: does any point of its real skin or horns go into the ground, does it float, how fast do the joints turn?
//   node --no-warnings --import ./herd-hook.mjs bison-roll.mjs [bull|cow] [x,z]      TALK=1
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs'),
  { Animal } = await import('./depth.mjs');
const [, , who = 'bull', at = '8,14'] = process.argv,
  AT = at.split(',').map(Number),
  HZ = 60;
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
const h = own.all[who === 'cow' ? 1 : 0],
  r = h.e.rig,
  A = r.acts;
own.all.forEach((o, i) => ((o.led = { dir: null, speed: 0, face: null }), o.e.rig.place((AT[0] + (o === h ? 0 : 12 + 6 * i)) / o.s, AT[1] / o.s, 0.5)));
G.me.rig.place(AT[0] - 12, AT[1], 0);
G.scene.updateMatrixWorld(true);
const body = new Animal(h),
  local = (r, i) => (r.par[i] < 0 ? r.Q[i].clone() : r.Q[r.par[i]].clone().invert().multiply(r.Q[i]));
let worst = {},
  pl = null,
  fast = {},
  was = '',
  t0 = performance.now(),
  bad = 0;
for (let i = 0; i < HZ * 45 && performance.now() - t0 < 300000; i++) {
  const T = i / HZ;
  if (i === 20) G.herd.mind.act(h, 'lie', { bed: false, next: 'roll' });
  G.tick(1 / HZ);
  const n = r.mode === 'act' ? A.name : r.mode || '-';
  if (n !== was) console.log(`${T.toFixed(1)} s ${n}`);
  if (was === 'shake' && n !== 'shake') break;
  was = n;
  const l = r.Q.slice(0, 40).map((_, j) => local(r, j));
  if (pl && i > 5)
    l.forEach((q, j) => {
      const w = q.angleTo(pl[j]) * HZ;
      if (j && w > (fast[n]?.[0] || 0) && !/lid|ear|tail|tong|lip|nos|jaw/.test(r.names[j])) fast[n] = [w, r.names[j], T];
    });
  pl = l;
  if (i % 4 || i < 20) continue;
  body.pose();
  const w = (worst[n] ??= { deep: 0, bone: '', trunk: [9, -9] });
  let trunk = 9;
  const now = {};
  for (const s of [body.body, body.horn]) {
    if (!s) continue;
    for (const j of s.uniq) {
      const y = s.p[j * 3 + 1] - G.height(s.p[j * 3], s.p[j * 3 + 2]);
      if (y > 0.05 && y > trunk) continue;
      const b = body.part(s, j);
      if (-y > 0.02) now[b] = Math.max(now[b] || 0, -y);
      if (-y > w.deep) (w.deep = -y), (w.bone = (s === body.horn ? 'horn ' : '') + b), (w.t = T);
      if (y < trunk && /hips|spine|chest|scap|mane|belly/.test(b)) trunk = y;
    }
  }
  w.trunk[0] = Math.min(w.trunk[0], trunk);
  w.trunk[1] = Math.max(w.trunk[1], trunk);
  if (process.env.TALK && i % 12 === 0)
    console.log(
      `  ${T.toFixed(2)} ${n} roll ${A.b.c.roll.v.toFixed(0)} y ${A.b.c.y.v.toFixed(2)} trunk ${(trunk * 100).toFixed(1)} cm over the ground, in it: ${
        Object.entries(now)
          .sort((a, b) => b[1] - a[1])
          .slice(0, 5)
          .map(([n, d]) => n + ' ' + (d * 100).toFixed(1))
          .join(', ') || 'nothing'
      }, neck side ${A.b.c.lookY.v.toFixed(0)}`,
    );
}
for (const n in worst) {
  const w = worst[n],
    f = fast[n] || [0, ''];
  if ((n === 'roll' && w.deep > 0.02) || f[0] > 60) bad++;
  console.log(
    `${n.padEnd(6)} deepest point ${(w.deep * 100).toFixed(1)} cm ${w.bone} at ${w.t?.toFixed(1)} s, trunk ${(w.trunk[0] * 100).toFixed(1)} to ${(w.trunk[1] * 100).toFixed(1)} cm over the ground, fastest joint ${f[0].toFixed(0)} rad/s ${f[1]} at ${f[2]?.toFixed(1)} s`,
  );
}
process.exit(bad ? 1 : 0);
