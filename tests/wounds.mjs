// LANE=skin node --no-warnings --expose-gc --import ./herd-hook.mjs wounds.mjs
// Wounds and effects without a browser: is the right region hit in any pose, does the blood run downhill and end where it can drip,
// how long does it bleed and what does it cost, does it heal to a scar, what does a frame cost in time and memory.
import * as THREE from 'three';
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
import { seed } from './rig.mjs';
const load = f => import(pathToFileURL(gamePath(f)).href),
  { Elk } = await load('js/elk-model.js'),
  { makeWounds, REGIONS } = await load('js/wounds.js'),
  { makeFx } = await load('js/fx.js'),
  V3 = THREE.Vector3;
seed(11);
let bad = 0;
const ok = (c, t) => {
    if (!c) bad++;
    console.log((c ? 'ok    ' : 'WRONG ') + t);
  },
  sh = { map: null, normalMap: null, map2: null, normalMap2: null, lock: null },
  height = (x, z) => 0.3 * Math.sin(x * 0.2) + 0.2 * Math.cos(z * 0.17);
const heard = [],
  G = {
    time: 0,
    scene: new THREE.Scene(),
    cam: new THREE.PerspectiveCamera(),
    height,
    roadX: () => 46,
    on() {},
    fire: (n, d) => heard.push([n, d.region]), // prettier-ignore
    world: { water: { depth: x => (x < -20 ? 0.4 : 0), level: () => 0.2 }, wallow: { x: 90, z: 90, r: 2 } },
    bulls: [],
  };
const rec = (o, s = 1) => ({ e: new Elk(sh, { ground: (x, z) => height(x * s, z * s) / s, scale: s, ...o }), s, hp: 100, max: 100, wounds: [], bleed: 0 }),
  pl = Object.assign(rec({ lockCount: 0 }), { me: true }),
  cow = rec({ cow: true }, 0.86);
G.every = [pl, cow];
const fx = (G.fx = makeFx(G)),
  W = (G.wounds = makeWounds(G)),
  still = { dir: null, speed: 0 };
const go = (t, inp = still, f) => {
  for (let i = 0; i < t * 60; i++) {
    G.time += 1 / 60;
    for (const h of G.every) {
      h.e.pose(1 / 60, inp);
      h.e.rig.events.length = 0;
    }
    W.update(1 / 60);
    for (const h of G.every) h.e.finish(1 / 60, null);
    fx.update(1 / 60);
    f?.(i / 60);
  }
};
// ---- the right region, in any pose and at any size: a vertex of each region, pushed out a little, hit from outside
const world = (h, id) => h.e.hide.world(id, new V3(...h.e.hide.p.slice(id * 3, id * 3 + 3)), h.e.rig, h.s, new V3());
for (const h of G.every) {
  let hit = 0, n = 0, off = 0; // prettier-ignore
  for (const pose of [still, { dir: 1, speed: 4.5 }, { dir: 2.5, speed: 10.5 }]) {
    go(1.5, pose);
    for (let k = 0; k < 60; k++) {
      const H = h.e.hide,
        id = (Math.random() * H.count) | 0,
        out = new V3(...H.n.slice(id * 3, id * 3 + 3)).applyQuaternion(h.e.rig.Q[H.bone[id]]),
        p = world(h, id).addScaledVector(out, 0.03),
        got = H.hit(p, out.clone().negate(), h.e.rig, h.s);
      n++;
      const d = world(h, got).distanceTo(p);
      off = Math.max(off, d);
      if (d < 0.07) hit++;
    }
  }
  ok(hit / n > 0.97, `${h.e.kind}: blow lands within 7 cm of where it was struck ${hit}/${n}, worst ${(off * 100).toFixed(1)} cm`);
}
for (const r of REGIONS) {
  W.clear(pl);
  const w = W.at(pl, r, 0.7);
  ok(w && w.region === r && pl.e.rig.hurt[r] > 0.3, `${r}: found, hurt ${JSON.stringify(Object.fromEntries(Object.entries(pl.e.rig.hurt).filter(e => e[1]).map(e => [e[0], +e[1].toFixed(2)])))}`); // prettier-ignore
}
// ---- the blood: downhill all the way, ends at a place that can drip
for (const speed of [0, 1.6]) {
  W.clear(pl);
  for (const r of REGIONS.slice(0, 8)) W.at(pl, r, 0.9);
  go(30, { dir: speed ? 0.5 : null, speed });
  const P = pl.e.C.uWP.value;
  for (const [i, w] of pl.wounds.entries()) {
    let rise = 0;
    for (let j = 1; j < w.steps; j++) rise = Math.max(rise, P[(i * 8 + j) * 4 + 1] - P[(i * 8 + j - 1) * 4 + 1]);
    if (speed === 0 || rise > 0.02) ok(rise < 0.02, `speed ${speed} ${w.region}: ran ${(w.reach * 100).toFixed(0)} cm of ${(w.far * 100).toFixed(0)}, ${w.steps} points, ends ${w.end}, at height ${w.tip.y.toFixed(2)}, uphill at most ${(rise * 100).toFixed(1)} cm`); // prettier-ignore
  }
}
// ---- how long, how much, and what it turns into
for (const k of [0.3, 0.6, 1]) {
  W.clear(pl);
  pl.hp = 100;
  W.at(pl, 'flank', k);
  let stop = 0,
    drops = 0;
  const d0 = fx.drip;
  fx.drip = (...a) => (drops++, d0(...a));
  go(150, still, t => { if (!stop && !pl.bleed && t > 1) stop = t; }); // prettier-ignore
  fx.drip = d0;
  const w = pl.wounds[0];
  ok(stop > 5 && stop < 140, `depth ${k}: bleeds ${stop.toFixed(0)} s, costs ${(100 - pl.hp).toFixed(1)} health, ${drops} drops; at 150 s wet ${w.wet.toFixed(2)} healed ${w.heal.toFixed(2)} hurt ${pl.e.rig.hurt.flank.toFixed(2)}`); // prettier-ignore
  W.heal(pl, 1);
  ok(pl.e.rig.hurt.flank < 0.01 && w.heal === 1, `  healed: hurt ${pl.e.rig.hurt.flank.toFixed(3)}`);
}
W.clear(pl);
for (let i = 0; i < 30; i++) W.add(pl, world(pl, (Math.random() * pl.e.hide.count) | 0), new V3(Math.random() - 0.5, -0.2, Math.random() - 0.5), Math.random());
ok(pl.wounds.length <= 8 && pl.e.C.uWn.value === pl.wounds.length, `thirty blows: ${pl.wounds.length} wounds kept`);
// ---- what a frame costs
const cost = (n, f) => {
  for (let i = 0; i < 400; i++) f();
  globalThis.gc?.();
  const m = process.memoryUsage().heapUsed,
    t = performance.now();
  for (let i = 0; i < 2000; i++) f();
  return `${n}: ${((performance.now() - t) / 2000).toFixed(4)} ms, ${((process.memoryUsage().heapUsed - m) / 2000).toFixed(0)} bytes a frame`;
};
for (const w of pl.wounds) (w.age = 0), (w.k = 0.9);
console.log(cost('wounds.update, 8 bleeding', () => W.update(1 / 120)));
for (let i = 0; i < 12; i++) fx.blood(world(pl, 100), new V3(1, 0, 0), 1);
console.log(cost('fx.update, bleeding animal', () => fx.update(1 / 120)));
console.log(bad ? bad + ' WRONG' : 'all good');
process.exit(bad ? 1 : 0);
