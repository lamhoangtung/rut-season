// Do wolves and the bear go into cars, rocks, logs or trees? Every vertex of the real skin, coming at the thing from eight sides,
// told to walk, run or strike right through it.
//   LANE=hunters ALSO=js/bear-body.js node --no-warnings --import ./fight-hook.mjs hunt-car.mjs [wolf|bear] [car,rock,log,tree] [walk,run,blow]
// Centimetres inside; under 1 is fine
import { pathToFileURL } from 'url';
import { arena, seed } from './arena.mjs';
import { Animal } from './depth.mjs';
import { gamePath } from './serve.mjs';
const load = f => import(pathToFileURL(gamePath(f)).href),
  [{ Car }, { makeTroop, loadBeast }] = await Promise.all([load('js/car.js'), load('js/beast.js')]),
  [, , who = 'wolf', what = 'car,rock,log,tree', how = 'walk,run,blow'] = process.argv,
  THING = {
    rock: { x: 0, z: 0, y: 0, r: 1.15, h: 0.95 },
    tree: { x: 0, z: 0, y: 0, r: 0.22, h: 14 },
    log: { x: 0, z: 0, a: 0.4, L: 2.2, r: 0.25, h: 0.55 },
  },
  WAY = { walk: { v: 1.4, T: 3.4, far: 3.4 }, run: { v: 8, T: 1.6, far: 7 }, blow: { v: 0.6, T: 1.8, far: 2.4 } },
  data = await loadBeast(who);
let bad = 0;
for (const w of what.split(',')) {
  seed(4);
  const o = THING[w],
    car = new Car(o ? 300 : 0, 0, 0, 0.4),
    G = arena({ car, solids: o && w !== 'log' ? [o] : [], logs: w === 'log' ? [o] : [], me: { x: 60, z: 60 } }),
    troop = makeTroop(G),
    h = troop.add(data, { coat: Object.keys(data.spec.coats)[0], scale: who === 'bear' ? 0.74 : 0.56, pace: who === 'bear' ? 1.13 : 1.35, hp: 200 }),
    r = h.e.rig,
    body = new Animal({ s: h.s, e: { bones: h.e.bones, skin: h.e.skin, antlers: null, rig: r, group: h.e.group, skeleton: h.e.skeleton } }),
    // how far from the surface, negative inside
    off = (x, y, z) => {
      if (w === 'car') return G.contacts.carAt(x, y, z).d;
      if (w === 'tree') return Math.hypot(x, z) - o.r;
      if (w === 'log') {
        const c = Math.cos(o.a),
          k = Math.sin(o.a),
          u = Math.max(-o.L, Math.min(o.L, x * c - z * k));
        return Math.hypot(x - u * c, z + u * k, y - o.h / 2) - o.h / 2;
      }
      const q = x * x + z * z,
        u = Math.max(0, y),
        e = Math.sqrt(q / o.r ** 2 + (u * u) / o.h ** 2);
      return ((e - 1) * e) / Math.sqrt(q / o.r ** 4 + (u * u) / o.h ** 4);
    };
  G.wild = { all: [h], foes: () => [h] };
  const wrestle = G.rival.wrestle,
    mine = G.herd.mine;
  G.rival.wrestle = dt => (troop.update(dt, () => null), wrestle(dt));
  G.herd.mine = dt => (troop.finish(dt), mine(dt));
  for (const g of how.split(',')) {
    const A = WAY[g];
    let worst = [9],
      seen = 0,
      over = 0;
    for (let k = 0; k < 8; k++) {
      const q = (k * Math.PI) / 4 + 0.2,
        f = A.far + (w === 'car' ? 1.3 * Math.abs(Math.cos(q)) : 0);
      r.place((Math.sin(q) * f) / h.s, (Math.cos(q) * f) / h.s, q + Math.PI);
      r.mode = null;
      r.v = r.u = 0;
      h.led = { dir: q + Math.PI, speed: A.v / h.s / h.pace, face: null, be: who === 'wolf' ? { stalk: g === 'walk' ? 0.6 : 0 } : {} };
      for (let i = 0; i < A.T * 60; i++) {
        if (g === 'blow' && i % 70 === 30)
          r.attack({ kind: who === 'bear' ? ['swat', 'bite', 'slam'][k % 3] : ['bite', 'lunge'][k % 2], side: k % 2 ? 1 : -1 });
        h.near = 0;
        G.tick(1 / 60);
        if (i % 3 || off(r.pos.x * h.s, 0.4, r.pos.z * h.s) > 2) continue;
        body.pose();
        seen++;
        let d0 = 9,
          at = 0;
        for (const v of body.body.uniq) {
          const d = off(body.body.p[v * 3], body.body.p[v * 3 + 1], body.body.p[v * 3 + 2]);
          if (d < d0) (d0 = d), (at = v);
        }
        if (d0 < -0.01) over++;
        if (d0 < worst[0])
          worst = [d0, `${body.part(body.body, at)} side ${k} at ${(i / 60).toFixed(2)} s, ${r.mode ? r.move : 'v ' + (r.v * h.s * h.pace).toFixed(1)}`];
      }
    }
    const cm = Math.max(0, -worst[0] * 100);
    bad += cm > 1;
    console.log(
      `${cm > 1 ? 'BAD' : 'ok '} ${who} ${w.padEnd(4)} ${g.padEnd(4)} ${cm.toFixed(1).padStart(5)} cm inside, ${over} of ${seen} pictures over 1 cm  ${worst[1]}`,
    );
  }
}
process.exit(bad ? 1 : 0);
