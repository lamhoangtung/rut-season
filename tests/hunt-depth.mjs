// Does a wolf ever go into anybody, or its teeth deeper than the skin? Exact, on the real skinned meshes (depth.mjs), in the middle of a hunt.
//   node --no-warnings --import ./herd-hook.mjs hunt-depth.mjs [seed] [player|calf|bear|meal] [seconds measured] [first second]
//   bear: the player walks into the grizzly again and again (HIT=1 with his antlers, RUN=1 he runs from it). meal: it eats, nobody near
// Prints the deepest moments with who did what; teeth are the wolf's own mouth against the closed skin of the other.
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs'),
  { Animal, measure } = await import('./depth.mjs');
const [, , SEED = 1, WHAT = 'player', LONG = 20, FROM = 3] = process.argv,
  HZ = 60,
  EVERY = +(process.env.EVERY || 3);
let W;
const s = await sim({
  seed: SEED * 977 + 5,
  hz: HZ,
  bones: true,
  also: {
    wild: async (G, load) => {
      G.level = 1;
      G.world.now = { hour: 18.5, snow: 0 };
      const BEAR = /bear|meal/.test(WHAT),
        make = BEAR ? (await load('js/bear.js')).makeBear : (await load('js/wolf.js')).makeWolves;
      G.wild = { all: [], foes: () => W.all.filter(h => !h.away && !h.dead), calm() {} };
      W = make(G);
      await W.ready;
      G.wild.all = W.all;
      const wrestle = G.rival.wrestle,
        mine = G.herd.mine;
      G.rival.wrestle = dt => (W.update(dt), wrestle(dt));
      G.herd.mine = dt => (W.finish(dt), mine(dt));
    },
  },
});
const { G } = s,
  me = G.pl,
  r = me.e.rig,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  dist = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b)),
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
  keep = G.all.filter(h => !h.bull).slice(0, 2),
  body = new Map(),
  A = h => {
    if (!body.has(h)) {
      const e = h.e,
        mouth = e.small.find(m => m.geometry === e.K.parts.mouth);
      body.set(
        h,
        new Animal(
          h.e.rig.spec ? { s: h.s, e: { bones: e.bones, skin: e.skin, antlers: mouth, rig: e.rig, group: e.group, skeleton: e.skeleton }, wolf: h } : h,
        ),
      );
    }
    return body.get(h);
  };
G.scene.updateMatrixWorld(true);
for (const list of [G.all, G.every]) for (let i = list.length; i--; ) if (list[i] !== me && !keep.includes(list[i])) list.splice(i, 1);
keep.forEach((h, i) => h.e.rig.place((-5 - 2.4 * (i % 2)) / h.s, (-6 - 2.2 * i) / h.s, i));
let calf = null;
if (WHAT === 'calf') {
  calf = keep[0];
  calf.calf = true;
  calf.hp = calf.max = 400;
}
me.hp = me.max = 900; // he has to last
G.auto = () => {
  const n = W.all.filter(h => !h.away && !h.dead).sort((a, b) => dist(a, me) - dist(b, me))[0];
  if (!n || dist(n, me) > 9) return { dir: null, speed: 0 };
  const a = Math.atan2(X(n) - X(me), Z(n) - Z(me)),
    off = wrap(a - r.yaw);
  if (process.env.HIT && dist(n, me) < 3.6 && Math.abs(off) < 0.7 && !r.mode && Math.random() < 0.05) G.rival.player('attack');
  if (process.env.RUN) return { dir: Math.atan2(X(me), Z(me)) + 1.57 + Math.max(-1, Math.min(1, (Math.hypot(X(me), Z(me)) - 34) / 14)), speed: 8 };
  return { dir: a, speed: 1 };
};
const bear = /bear|meal/.test(WHAT) && W.all[0],
  hunter = h => h.kind === 'wolf' || h.kind === 'bear';
if (bear) {
  for (let i = 0; i < 40 && W.all.length < 2; i++) await new Promise(f => setTimeout(f, 50));
  if (WHAT === 'meal') r.place(42 / me.s, 30 / me.s, 0), keep.forEach((h, i) => h.e.rig.place((-34 - 3 * i) / h.s, -20 / h.s, i));
  W.send({ x: 5, z: 4, now: true, mood: 'carcass' });
} else W.send({ n: 4, from: { x: 10, z: 6 }, target: calf || 'player', mood: 'hunt' });
const w = { skin: [], teeth: [], tines: [] }, // tines: the player's own antlers in a hunter, which a good thrust is meant to do
  bites = [];
let n = 0,
  latched = 0;
G.on('hit', e => e.by && hunter(e.by) && bites.push(e.region));
const say = h =>
  (h === me ? 'player' : h.look ? h.look : 'elk') +
  `(${h.e.rig.mode || 'walk'}${h.e.rig.move ? '/' + h.e.rig.move : ''}${h.do ? ' ' + h.do.k : ''}${h.e.rig.latch > 0 ? ' holds' : ''} v${(h.e.rig.v * h.s * (h.pace || 1)).toFixed(1)})`;
const t0 = performance.now();
s.go(+FROM + +LONG, () => {
  W.heart = 5;
  for (const h of W.all) if (!h.stays) h.hp = Math.max(h.hp, h.max * 0.8);
  if (bear) (bear.firm = 0), (bear.spare = true);
  if (performance.now() - t0 > (process.env.MAX || 60) * 1000) return true;
  if (G.time < +FROM || Math.round(G.time * HZ) % EVERY) return;
  if (WHAT === 'meal' && process.env.V && Math.round(G.time * HZ) % +(process.env.EACH || 24) === 0) {
    // how far its lips are from the skin of the deer (9 = more than 5 cm)
    const F = G.contacts.form(W.meal),
      p = bear.e.rig.muzzle(r.pos.clone()).multiplyScalar(bear.s);
    F.wide = true;
    const R = bear.e.rig.reach;
    console.log(
      `  ${G.time.toFixed(1)} ${W.mood} T ${bear.temper.toFixed(2)} sits ${!!bear.sits} eat ${(bear.e.rig.acts.w.eat?.w || 0).toFixed(2)} at ${(bear.e.rig.acts.t % 4.3).toFixed(1)} lips ${F.depth(p.x, p.y, p.z, 127, {}).toFixed(3)} height ${(p.y - G.height(p.x, p.z)).toFixed(2)} from the middle ${Math.hypot(p.x - X(bear), p.z - Z(bear)).toFixed(2)} missing ${R ? ((d, y) => `${(d.x * Math.cos(y) - d.z * Math.sin(y)).toFixed(2)} left ${d.y.toFixed(2)} up ${(d.x * Math.sin(y) + d.z * Math.cos(y)).toFixed(2)} ahead`)(R.clone().multiplyScalar(bear.s).sub(p), bear.e.rig.yaw) : '-'} helped ${['y', 'n', 'd'].map(k => (bear.e.rig.acts.f[k] || 0).toFixed(k === 'd' ? 2 : 0)).join('/')}`,
    );
  }
  const L = [...W.all.filter(h => !h.away), me, ...keep];
  for (let a = 0; a < L.length; a++)
    for (let b = a + 1; b < L.length; b++) {
      if (dist(L[a], L[b]) > (bear ? 3.4 : 2.7) || (!hunter(L[a]) && !hunter(L[b]))) continue;
      const m = {};
      measure([A(L[a]), A(L[b])], m);
      if (!m.now) continue;
      n++;
      if (L[a].e.rig.latch > 0 || L[b].e.rig.latch > 0) latched++;
      const put = (l, k) => k && l.push([k.cm, `${k.cm.toFixed(1)} cm ${k.bone} at ${G.time.toFixed(2)}: ${say(L[a])} + ${say(L[b])}`]);
      put(w.skin, m.skin);
      put(m.flesh?.who === 'me' ? w.tines : w.teeth, m.flesh);
    }
});
console.log(`${WHAT} ${SEED}: to ${G.time.toFixed(1)} s, ${n} close pairs looked at, ${latched} while holding on, ${bites.length} bites (${bites.join(' ')})`);
for (const k in w) {
  const l = w[k].sort((a, b) => b[0] - a[0]);
  console.log(`  ${k}: deepest ${(l[0]?.[0] || 0).toFixed(1)} cm, over 1 cm ${l.filter(e => e[0] > 1).length}, over 3 cm ${l.filter(e => e[0] > 3).length}`);
  const seen = new Set();
  for (const e of l) {
    const id = e[1].replace(/[\d.]+/g, '');
    if (seen.has(id) || seen.size > +(process.env.TOP || 9)) continue;
    seen.add(id);
    console.log('     ' + e[1]);
  }
}
process.exit(0);
