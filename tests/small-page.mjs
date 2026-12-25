// Hare, squirrels, grouse and fox in the real page, close up and in motion. Through slot.sh:
//   ./slot.sh timeout 280 node small-page.mjs <out folder> [hare,squirrel,grouse,fox]      SIZE=640x480 per picture
import { game, save } from './serve.mjs';
const [, , out, who = 'hare,squirrel,grouse,fox'] = process.argv,
  [PW, PH] = (process.env.SIZE || '600x450').split('x').map(Number),
  { p, end, errors } = await game({ width: PW, height: PH }),
  t0 = Date.now(),
  since = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
await p.evaluate(
  async ([PW, PH]) => {
    const G = __game;
    G.pr = 1;
    G.size();
    await G.guests();
    G.wild.calm?.(true);
    G.traffic = null;
    G.playing = true;
    document.body.classList.add('play');
    G.auto = { dir: null, speed: 0, hold: false, face: null };
    const { POSE } = await import(new URL('js/small.js', location.href)),
      { setSun } = await import(new URL('js/elk-model.js', location.href)),
      { SUN } = await import(new URL('js/world.js', location.href)),
      V = G.cam.position.constructor,
      S = G.wild.small,
      sheet = document.createElement('canvas'),
      x = sheet.getContext('2d'),
      q = [-10.5, -10.5]; // short grass, nothing in front of the feet
    // everybody big goes elsewhere; the player stands near enough for shadows
    for (const h of G.all) h.e.rig.place(h.e.rig.pos.x * 0.3 + 34, h.e.rig.pos.z * 0.3 + 40, 0);
    G.me.rig.place(q[0] - 7, q[1] - 6, 0.6);
    window.kit = {
      G,
      S,
      V,
      POSE,
      q, // prettier-ignore
      n: 0,
      begin(cols, rows) {
        Object.assign(sheet, { width: cols * PW, height: rows * PH });
        this.cols = cols;
        this.n = 0;
      },
      go(t, hz = 60) {
        for (let i = 0; i < Math.round(t * hz); i++) G.tick(1 / hz);
      },
      get(kind) {
        for (const c of S.tiny) if (c.kind === kind && !c.lead) return c;
      },
      // hold it in a pose, or let it run; at: where
      hold(c, pose, v = 0, at = q, yaw = 0.9) {
        c.place(at[0], at[1], yaw);
        c.mode = 'held';
        c.speed = 12;
        c.led = (c, dt) => {
          c.go(dt, v ? yaw : null, v);
          for (const k in c.want) c.want[k] = pose?.[k] || 0;
        };
      },
      // camera round a point; yaw from the nose of the animal
      shot(o, yaw, up, dist, look, fov = 24) {
        const a = o.yaw + yaw,
          g = G.height(o.x, o.z);
        G.cam.position.set(o.x + Math.sin(a) * dist, g + up, o.z + Math.cos(a) * dist);
        G.cam.position.y = Math.max(G.cam.position.y, G.height(G.cam.position.x, G.cam.position.z) + 0.06);
        G.cam.near = 0.05;
        G.cam.fov = fov;
        G.cam.lookAt(o.x, g + look, o.z);
        G.cam.updateProjectionMatrix();
        G.cam.updateMatrixWorld(true);
        G.world.cull(G.cam);
        setSun(new V().copy(SUN).transformDirection(G.cam.matrixWorldInverse), G.cam);
        G.wild.show();
        G.wild.show();
        G.render();
        const i = this.n++;
        x.drawImage(G.renderer.domElement, (i % this.cols) * PW, ((i / this.cols) | 0) * PH, PW, PH);
      },
      done: () => sheet.toDataURL('image/jpeg', 0.92),
    };
    kit.go(0.3);
  },
  [PW, PH],
);
console.log('ready after', since());
const at = `const at = c => ({ x: c.pos.x, z: c.pos.z, yaw: c.yaw });`;
const SETS = {
  hare: `${at} kit.begin(4, 2); const c = kit.get('hare');
    kit.hold(c, {}); kit.go(0.8); kit.shot(at(c), 1.4, 0.22, 1.25, 0.14); kit.shot(at(c), 0.45, 0.3, 1.25, 0.15); kit.shot(at(c), 0.75, 0.24, 0.62, 0.19); kit.shot(at(c), 2.6, 0.4, 1.35, 0.13);
    kit.hold(c, kit.POSE.hare.look); kit.go(0.8); kit.shot(at(c), 0.7, 0.3, 1.4, 0.2);
    kit.hold(c, kit.POSE.hare.freeze); kit.go(0.8); kit.shot(at(c), 1.1, 0.25, 1.2, 0.1);
    kit.hold(c, { ear: 0.75, neck: -0.25 }, 8); kit.go(0.42); kit.shot(at(c), 1.5, 0.3, 1.9, 0.16); kit.go(0.1); kit.shot(at(c), 1.5, 0.3, 1.9, 0.16); c.led = null; c.mode = 'gone'; c.wait = 99;`,
  squirrel: `${at} kit.begin(4, 2); const c = kit.get('squirrel'), h = kit.S.holes[0], G = kit.G; G.me.rig.place(h.x - 14, h.z - 9, 0.7); for (const o of kit.S.tiny) if (o !== c) o.led = () => {}, o.mode = 'gone';
    const p = [h.x + Math.sin(h.yaw + 1.4) * 0.45, h.z + Math.cos(h.yaw + 1.4) * 0.45];
    kit.hold(c, {}, 0, p); kit.go(0.8); kit.shot(at(c), 1.4, 0.12, 0.62, 0.05); kit.shot(at(c), 0.6, 0.16, 0.6, 0.05); kit.shot(at(c), 2.7, 0.4, 0.62, 0.04);
    kit.hold(c, kit.POSE.squirrel.stand, 0, p); kit.go(0.8); kit.shot(at(c), 0.5, 0.14, 0.72, 0.09); kit.shot(at(c), 1.6, 0.14, 0.72, 0.09);
    kit.hold(c, kit.POSE.squirrel.sit, 0, p); kit.go(0.8); kit.shot(at(c), 0.9, 0.14, 0.62, 0.07);
    c.place(h.x, h.z, h.yaw); c.lift = -0.045; c.led = (c, dt) => { c.go(dt, null, 0); c.lift = -0.045; Object.assign(c.want, kit.POSE.squirrel.peek); }; kit.go(0.6); kit.shot({ ...at(c) }, 0.5, 0.25, 0.9, 0.03);
    kit.hold(c, {}, 3.5, p); kit.go(0.35); kit.shot(at(c), 1.5, 0.14, 0.9, 0.06); for (const o of kit.S.tiny) o.led = null; c.mode = 'gone'; c.wait = 99;`,
  grouse: `${at} kit.begin(4, 2); const c = kit.get('grouse'); kit.G.me.rig.place(kit.q[0] - 7, kit.q[1] - 6, 0.6);
    kit.hold(c, {}); kit.go(0.8); kit.shot(at(c), 1.4, 0.25, 1.35, 0.17); kit.shot(at(c), 0.5, 0.3, 1.35, 0.17); kit.shot(at(c), 2.6, 0.5, 1.35, 0.16); kit.shot(at(c), 1.0, 0.33, 0.6, 0.25);
    kit.hold(c, {}, 0.45); kit.go(0.9); kit.shot(at(c), 1.3, 0.25, 1.5, 0.17);
    kit.hold(c, {}); kit.go(0.3); c.led = null; c.mode = 'sit'; c.t0 = 1; c.near = 1; c.nerve = 99; kit.G.wild.small.flush(c, 1.2); kit.go(0.22); const w = o => ({ ...at(o) });
    const f = (yaw, up, d) => kit.shot(w(c), yaw, up + c.lift, d, c.lift + 0.17); f(2.3, 0.1, 2); kit.go(0.12); f(2.2, 0.1, 2); kit.go(0.5); f(1.2, -0.2, 2.4);`,
  fox: `kit.begin(4, 2); const h = kit.S.fox.who, r = h.e.rig, G = kit.G, put = o => { h.away = false; h.mode = 'held'; r.mode = null; r.place(kit.q[0] / h.s, kit.q[1] / h.s, 0.9); h.led = { dir: null, speed: 0, face: null, ...o }; }, at = () => ({ x: r.pos.x * h.s, z: r.pos.z * h.s, yaw: r.yaw });
    put(); kit.go(1.5); kit.shot(at(), 1.45, 0.45, 2.6, 0.27); kit.shot(at(), 0.5, 0.5, 2.6, 0.28); kit.shot(at(), 2.6, 0.7, 2.7, 0.26); kit.shot(at(), 0.65, 0.5, 1.15, 0.4, 20);
    put({ dir: 0.9, speed: 2 / h.s / h.pace }); kit.go(1.4); kit.shot(at(), 1.5, 0.45, 2.8, 0.26);
    put({ be: { listen: 1 } }); kit.go(1.5); kit.shot(at(), 0.7, 0.45, 2.3, 0.28);
    h.led = null; h.mode = 'crouch'; h.wait = 0.4; h.t = 0; h.pace = 1.45; let n = 0; while (r.mode !== 'jump' && n++ < 90) kit.go(1 / 60); kit.go(0.32); kit.shot(at(), 1.4, 0.5, 3.2, 0.5); kit.go(0.22); kit.shot(at(), 1.4, 0.5, 3.2, 0.5); h.away = true;`,
  // everybody from near to far: at every distance each part has a shape to draw
  range: `kit.begin(8, 4); const G = kit.G, h = kit.S.fox.who, r = h.e.rig, bad = []; h.away = false; h.mode = 'held'; r.mode = null; r.place(kit.q[0] / h.s, kit.q[1] / h.s, 0.9); h.led = { dir: null, speed: 0, face: null }; kit.go(0.5);
    const hare = kit.get('hare'); kit.hold(hare, {}, 0, [kit.q[0] + 1.2, kit.q[1] - 0.8]); const grouse = kit.get('grouse'); kit.hold(grouse, {}, 0, [kit.q[0] - 1.1, kit.q[1] + 0.9]);
    const D = G.wild.deer.all[0], B = G.wild.bison.all[0]; D.led = B.led = { dir: null, speed: 0, face: null };
    for (const [o, q] of [[h, null], [D, D], [B, B], [null, null]]) for (const d of [2, 4, 7, 12, 20, 30, 45, 70]) {
      if (q) { G.me.rig.place(kit.q[0] - 3, kit.q[1] - 30, 0); q.e.rig.place(kit.q[0] / q.s, kit.q[1] / q.s, 0.9); q.away = false; }
      kit.go(0.1); const at = { x: kit.q[0], z: kit.q[1], yaw: 0.9 }; if (h.away !== !!q) { h.away = !!q; h.e.group.visible = !q; }
      try { kit.shot(at, 1.3, d * 0.12 + 0.6, d, q ? 0.7 : 0.25, q ? 40 : Math.max(8, 50 - d)); } catch (e) { bad.push((o?.kind || 'all') + ' at ' + d + ' m: ' + e.message); }
      G.scene.traverse(e => { if (e.isMesh && !e.geometry) bad.push((o?.kind || 'all') + ' at ' + d + ' m: a part without shape'); }); }
    window.said = bad.length ? 'FAULTS ' + bad.join('; ') : 'every part has a shape at every distance';`,
  // a cow lies dead in the grass, nobody else is near
  carcass: `kit.begin(4, 2); const h = kit.S.fox.who, r = h.e.rig, G = kit.G, cow = G.cows.find(c => !c.calf && !c.dead), at = () => ({ x: r.pos.x * h.s, z: r.pos.z * h.s, yaw: r.yaw });
    G.me.rig.place(kit.q[0] - 24, kit.q[1] - 22, 0.6); cow.e.rig.place(kit.q[0] / cow.s, kit.q[1] / cow.s, 0.4); kit.go(0.3); cow.hp = 0; cow.dead = true; cow.e.rig.fight.die(1, 0.2, 'ribs', 1); kit.go(4);
    h.away = false; h.led = null; r.mode = null; r.place((kit.q[0] + 5) / h.s, (kit.q[1] + 5) / h.s, -2.4); h.food = cow; h.next = 90; h.mode = 'eat'; h.wait = 9; h.t = 0; const log = [];
    for (let i = 0; i < 4; i++) { kit.go(i ? 2.2 : 16, 30); log.push(h.mode + ' ' + Math.hypot(at().x - cow.e.rig.pos.x * cow.s, at().z - cow.e.rig.pos.z * cow.s).toFixed(2)); kit.shot(at(), [1.4, 0.8, -1.2, 2.4][i], 0.9, 4.2, 0.35, 26); kit.shot(at(), [1.2, 2, -1.6, 1.0][i], 0.6, 1.9, 0.3, 26); }
    window.said = log.join(', ');`,
};
for (const k of who.split(',')) {
  const url = await p.evaluate(s => ((0, eval)('(() => {' + s + '})()'), kit.done()), SETS[k]);
  save(`${out}/small_${k}.jpg`, url);
  console.log(k, since(), (await p.evaluate(() => window.said)) || '');
}
console.log('errors', JSON.stringify(errors));
await end();
process.exit(errors.length ? 1 : 0);
