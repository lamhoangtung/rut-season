// The film of the two, ended by a key at six different moments, once with every cow: is everything as it should be afterwards?
//   LANE=herd node --no-warnings --import ./herd-hook.mjs skip.mjs [seed]
import { sim } from './herd-sim.mjs';
const s = await sim({ seed: +(process.argv[2] || 3), x: 10, z: 0, yaw: 1 }),
  { G, go } = s,
  me = G.me.rig,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  won = {};
let bad = 0;
for (const n of ['courted', 'sired', 'cowjoin']) G.on(n, ({ who }) => (won[n] ??= []).push(who));
go(0.3);
const at = [0.05, 1.5, 6, 11, 16, 20];
for (let i = 0; i < G.cows.length && i < 6; i++) {
  const h = G.cows[i];
  if (h.courted) continue;
  h.bond = null;
  me.stopAct?.();
  h.e.rig.stopAct?.();
  me.place(X(h) - 3, Z(h) - 3, 0.7);
  if (!G.court.begin(h) && !G.court.suit) console.log('no suit with', h.look);
  h.trust = 1;
  Object.assign(G.court.suit, { touches: 3, did: [1, 2], step: 'stand' });
  G.auto = { dir: null, speed: 0 };
  go(0.4);
  G.offers()?.run();
  if (!G.court.scene) {
    bad++;
    console.log('no film with', h.look, G.court.suit?.step);
    continue;
  }
  go(at[i]);
  const step = G.court.scene?.step;
  G.view.skip();
  let t = 0;
  go(3, x => (t = x) > 3 || (!G.court.scene && !G.view.busy));
  go(0.5);
  // he has to be able to walk off at once
  const x = me.pos.x,
    z = me.pos.z;
  G.auto = { dir: me.yaw + 2, speed: 1.5 };
  go(2);
  const o = {
    after: t.toFixed(2),
    film: !!G.court.scene || !!G.view.busy,
    won: won.courted?.filter(w => w === h).length,
    sired: won.sired?.filter(w => w === h).length,
    count: G.court.sired.length,
    his: h.lord === G.pl,
    bond: !!h.bond,
    walks: Math.hypot(me.pos.x - x, me.pos.z - z).toFixed(1),
    with: !!(h.with || G.pl.with),
  };
  const ok = !o.film && o.won === 1 && o.sired === 1 && o.his && o.bond && +o.walks > 1.2 && !o.with;
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', h.look, 'skipped in', step, 'at', at[i], JSON.stringify(o));
}
console.log(bad ? bad + ' wrong' : 'all fine');
