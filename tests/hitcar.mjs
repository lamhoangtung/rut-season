// LANE=… node --no-warnings --import ./fight-hook.mjs hitcar.mjs [km/h …]: a car that drives runs into an elk. Every vertex of the posed elk
// against the car's distance field, 60 and 30 pictures a second. Negative = that many cm inside. The car brakes once it has hit.
// SHEET=out.png draws one of them
import { pathToFileURL } from 'url';
import { arena, seed } from './arena.mjs';
import { Animal } from './depth.mjs';
import { gamePath } from './serve.mjs';
const { Car } = await import(pathToFileURL(gamePath('js/car.js')).href),
  { Vector3: V3 } = await import('three'),
  D = Math.PI / 180,
  list = process.argv.slice(2).map(Number);
const how = { front: 180, side: 90, sideR: -80, behind: 5, corner: 120, lying: 0 };
const sheet = process.env.SHEET ? new (await import('./draw.mjs')).Sheet(8, 400, 260) : null;
for (const kmh of list.length ? list : [20, 40, 60, 90])
  for (const [n, yaw] of Object.entries(how)) {
    if (process.env.ONLY && process.env.ONLY !== n) continue;
    const line = [String(kmh).padStart(3), n.padEnd(7)];
    for (const hz of process.env.HZ ? [+process.env.HZ] : [60, 30]) {
      seed(7);
      const car = new Car(0, 0, -30, 0),
        G = arena({ car: new Car(300, 0, 0, 0), more: [car] }),
        r = G.me.rig,
        a = ((G.calm = true), new Animal(G.pl)),
        v0 = kmh / 3.6;
      car.vel = new V3(0, 0, v0);
      r.place(n === 'corner' ? 0.85 : 0.15, 0, yaw * D);
      car.group.position.set(0, 0, -2.6 - v0 * 0.8);
      if (n === 'lying') r.fight.die(1, 0, 'flank'), (G.pl.dead = true);
      let v = v0,
        hit = null,
        w = { body: [9], horn: [9] },
        step = 0,
        was = r.pos.clone();
      const at = [0.55, 0.7, 0.8, 0.9, 1.05, 1.3, 1.8, 2.6];
      for (let i = 0; i < 5 * hz; i++) {
        const t = i / hz;
        if (n === 'lying' && t < 2) {
          G.tick(1 / hz);
          r.t = Math.max(r.t, 3);
          was = r.pos.clone();
          continue;
        }
        if (hit != null) (v = Math.max(0, (hit === true ? v : v * 0.8) - 7.5 / hz)), (hit = true);
        car.vel.set(0, 0, v);
        car.group.position.z += v / hz;
        car.group.updateMatrixWorld();
        G.pl.stam = 1;
        if (n !== 'lying') (G.pl.hp = 1000), (G.pl.dead = false);
        if (hit == null && G.contacts.shell && Math.abs(car.group.position.z - r.pos.z) < 3.2) hit = t;
        G.tick(1 / hz);
        step = Math.max(step, Math.hypot(r.pos.x - was.x, r.pos.z - was.z) * hz);
        was = r.pos.clone();
        if (sheet && hz === 60 && at.length && t >= at[0] + (n === 'lying' ? 1.4 : 0)) {
          const { elk } = await import('./draw.mjs');
          at.shift();
          const c = car.group.position,
            b = (x, y, z) => [c.x + x, y, c.z + z],
            L = [];
          for (const s of [-0.98, 0.98])
            L.push({
              line: [b(s, 0.45, -2.28), b(s, 0.45, 2.28), b(s, 1.05, 2.28), b(s, 1.15, 0.9), b(s, 1.85, 0.2), b(s, 1.85, -2.1), b(s, 0.45, -2.28)],
              c: [240, 240, 250],
            });
          for (const [y, z] of [
            [0.45, 2.28],
            [1.05, 2.28],
            [1.15, 0.9],
            [1.85, 0.2],
            [1.85, -2.1],
          ])
            L.push({ line: [b(-0.98, y, z), b(0.98, y, z)], c: [240, 240, 250] });
          sheet.shot([elk(r)], { at: [r.pos.x, 0.9, r.pos.z - 0.6], dist: 8, yaw: 1.35, up: 1.6, fov: 36, label: `${kmh} ${n} ${t.toFixed(2)}`, extra: L });
        }
        a.pose();
        for (const [k, S] of [
          ['body', a.body],
          ['horn', a.horn],
        ])
          for (const q of S.uniq) {
            const d = G.contacts.carAt(S.p[q * 3], S.p[q * 3 + 1], S.p[q * 3 + 2]).d;
            if (d < w[k][0]) w[k] = [d, `t${t.toFixed(2)} ${r.mode || '-'}/${r.move || ''} ${r.names[S.k[q * 4]]}`];
          }
      }
      line.push(
        `${hz}/s body ${(w.body[0] * 100).toFixed(1).padStart(5)} horn ${(w.horn[0] * 100).toFixed(1).padStart(5)} thrown ${Math.hypot(r.pos.x, r.pos.z).toFixed(1).padStart(4)} m top ${step.toFixed(0)} m/s`,
        w.body[0] < -0.01 ? w.body[1] : '',
        w.horn[0] < -0.01 ? w.horn[1] : '',
      );
    }
    console.log(line.join('  '));
  }
sheet?.save(process.env.SHEET);
