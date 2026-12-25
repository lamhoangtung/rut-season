// The hunters in the real page: its light, its grass, its coat shaders. Through slot.sh:
//   ./slot.sh timeout 280 node hunt-page.mjs <out folder> <set[:who]> ...     who = wolves.0 … wolves.4, bear.0
//   sets: show (standing, walking, trotting), coats, sides, face, close, howl, stalk, snarl, sit, lie, run, trot, walk, bite, pack (a hunt round the player), blow (the bear and the player), see below
//   SIZE=640x480 per picture, COLS=4, AT=x,z where they stand, ROAD=2 instead: this far from the middle of the road, where no grass hides the feet
import { game, save } from './serve.mjs';
const [, , out, ...sets] = process.argv,
  [PW, PH] = (process.env.SIZE || '640x480').split('x').map(Number),
  COLS = +(process.env.COLS || 4),
  AT = (process.env.AT || '9,14').split(',').map(Number),
  { p, end, errors } = await game({ width: PW, height: PH });
const t0 = Date.now(),
  late = () => ((Date.now() - t0) / 1000).toFixed(0) + ' s';
await p.evaluate(
  async ([PW, PH, AT, ROAD]) => {
    const G = __game;
    G.pr = 1;
    G.size();
    await G.guests();
    // ROAD=1: beside the road, where no tall grass hides the feet
    if (ROAD) AT[0] = G.roadX(AT[1]) + ROAD;
    const { setSun } = await import(new URL('js/elk-model.js', location.href)),
      { SUN } = await import(new URL('js/world.js', location.href));
    for (const h of G.all) if (Math.hypot(h.e.rig.pos.x - AT[0], h.e.rig.pos.z - AT[1]) < 24) h.e.rig.place(h.e.rig.pos.x - 45, h.e.rig.pos.z - 30, 0);
    // nobody walks through the picture
    for (const h of G.wild.bison?.all || []) h.e.rig.place(h.e.rig.pos.x + 70, h.e.rig.pos.z + 50, 0);
    G.playing = true;
    document.body.classList.add('play');
    G.auto = { dir: null, speed: 0, hold: false, face: null };
    const V = G.cam.position.constructor,
      sheet = document.createElement('canvas'),
      x = sheet.getContext('2d');
    window.kit = {
      V,
      AT,
      n: 0,
      begin(cols, rows) {
        sheet.width = cols * PW;
        sheet.height = rows * PH;
        this.cols = cols;
        this.n = 0;
      },
      go(t, f, hz = 30) {
        for (let i = 0; i < Math.round(t * hz); i++) f?.(), G.tick(1 / hz);
      },
      put(h, dx = 0, dz = 0, yaw = 0.6, be = {}, speed = 0) {
        const T = G.wild[h.kind === 'bear' ? 'bear' : 'wolves'];
        if (T.phase === 'away') T.phase = 'led';
        h.away = false;
        h.e.rig.place((AT[0] + dx) / h.s, (AT[1] + dz) / h.s, yaw);
        h.led = { dir: speed ? yaw : null, speed: speed / h.s / h.pace, face: null, be };
      },
      free(h) {
        h.led = null;
        h.away = true;
      },
      shot(h, { yaw = 1.57, up = 0.9, dist = 5, at = [0, 0.85, 0], fov = 26 }) {
        const r = h.e.rig,
          s = h.s,
          c = new V(r.pos.x * s, 0, r.pos.z * s),
          f = new V(Math.sin(r.yaw), 0, Math.cos(r.yaw)),
          l = new V(Math.cos(r.yaw), 0, -Math.sin(r.yaw)),
          a = r.yaw + yaw,
          g = G.height(c.x, c.z);
        c.addScaledVector(l, at[0] * s).addScaledVector(f, at[2] * s);
        c.y = g + at[1] * s;
        this.eye(c.x + Math.sin(a) * dist * s, g + up * s, c.z + Math.cos(a) * dist * s, c, fov);
      },
      // a joint from close by, wherever it is just now
      near(h, name, o, { yaw, up, dist, fov = 26 }) {
        const r = h.e.rig,
          c = r.P[r.ix[name]]
            .clone()
            .add(new V(...o).applyQuaternion(r.Q[r.ix[name]]))
            .multiplyScalar(h.s),
          a = r.yaw + yaw;
        this.eye(c.x + Math.sin(a) * dist, c.y + up, c.z + Math.cos(a) * dist, c, fov);
      },
      eye(X, Y, Z, c, fov) {
        G.cam.position.set(X, Math.max(Y, G.height(X, Z) + 0.22), Z);
        G.cam.fov = fov;
        G.cam.lookAt(c.x, c.y, c.z);
        G.cam.updateProjectionMatrix();
        G.cam.updateMatrixWorld(true);
        G.world.cull(G.cam);
        for (let i = 0; i < 2; i++) {
          setSun(new V().copy(SUN).transformDirection(G.cam.matrixWorldInverse), G.cam);
          G.wild.show();
        }
        G.render();
        const i = this.n++;
        x.drawImage(G.renderer.domElement, (i % this.cols) * PW, ((i / this.cols) | 0) * PH, PW, PH);
      },
      done: () => sheet.toDataURL('image/jpeg', 0.9),
    };
    G.me.rig.place(AT[0] + 14, AT[1] - 16, 0.6);
    kit.go(0.5);
  },
  [PW, PH, AT, +(process.env.ROAD || 0)],
);
console.log('ready after', late());
const SETS = {
  // standing from two sides, walking, trotting: one page to judge the animal by
  show: [6, h => { kit.put(h); kit.go(1.5); kit.shot(h, { yaw: 1.4, up: 1.0, dist: 5 }); kit.shot(h, { yaw: 0.6, up: 1.1, dist: 5 }); kit.put(h, -2, -3, 0.6, {}, 1.25); kit.go(1.7); kit.shot(h, { yaw: 1.5, up: 1, dist: 5 }); kit.go(0.3); kit.shot(h, { yaw: 0.8, up: 1, dist: 5 }); kit.put(h, -3, -5, 0.6, {}, 2.9); kit.go(1.6); kit.shot(h, { yaw: 1.5, up: 1, dist: 5 }); kit.go(0.2); kit.shot(h, { yaw: 0.5, up: 1, dist: 5 }); }], // prettier-ignore
  coats: [5, () => { const a = __game.wild.wolves.all; a.forEach((h, i) => kit.put(h, i * 4.2, i * -3.4)); kit.go(1.5); for (const h of a) kit.shot(h, { yaw: 1.35, up: 1.1, dist: 5 }); }], // prettier-ignore
  // the head without anything in front of it, then only the skin, only what is inside of the mouth
  bare: [6, h => { const G = __game, off = []; G.scene.traverse(o => { if (o.isMesh && !h.e.group.getObjectById(o.id) && !/sky|dome/i.test(o.name)) off.push([o, o.visible]); }); kit.put(h); kit.go(1.5); const see = (o, a) => kit.near(h, 'jaw', [0, 0, 0.18], { yaw: 1.1, up: -0.05, dist: 0.8, ...a }), was = G.world.cull; G.world.cull = c => { was(c); for (const [o] of off) o.visible = false; }; see(); see(0, { yaw: 0.3, up: -0.3 }); const e = h.e; for (const f of [...e.furs, e.mane]) f.material.visible = false; see(); see(0, { yaw: 0.3, up: -0.3 }); e.skin.material.visible = false; see(); e.skin.material.visible = true; for (const m of e.small) m.material.visible = false; see(0, { yaw: 2.2 }); for (const f of [...e.furs, e.mane, ...e.small]) f.material.visible = true; G.world.cull = was; for (const [o, v] of off) o.visible = v; }], // prettier-ignore
  // in the postures and from the sides of the photographs they are measured against: tools/hunters-lab/photo.sh lays the two side by side
  match_bear: [5, h => { const r = h.e.rig, a = o => { kit.put(h, 0, 0, 0.6, o || {}); kit.go(o?.rear ? 2.6 : 1.5); }; Object.defineProperty(r, 'lookAt', { get: () => r.yaw, set() {}, configurable: true }); a(); kit.shot(h, { yaw: 1.57, up: 1.1, dist: 5.6, at: [0, 0.78, 0.1], fov: 25 }); kit.shot(h, { yaw: 0.5, up: 1.9, dist: 5, at: [0, 0.78, 0.1], fov: 25 }); kit.put(h, -1.4, -2, 0.6, {}, 1.1); kit.go(2.2); kit.shot(h, { yaw: 1.5, up: 0.9, dist: 5.6, at: [0, 0.78, 0.1], fov: 25 }); a({ rear: 1 }); kit.shot(h, { yaw: 0.12, up: 1.7, dist: 6.2, at: [0, 1.5, -0.2], fov: 28 }); a(); kit.near(h, 'head', [0, 0, 0.12], { yaw: 0.35, up: 0.12, dist: 1.9 }); delete r.lookAt; r.lookAt = null; }], // prettier-ignore
  match_wolf: [5, h => { const r = h.e.rig, look = a => Object.defineProperty(r, 'lookAt', { get: () => (a == null ? null : r.yaw + a), set() {}, configurable: true }); kit.put(h); look(0); kit.go(1.5); kit.shot(h, { yaw: -1.5, up: 1.1, dist: 5.2, at: [0, 0.8, 0.05], fov: 26 }); kit.shot(h, { yaw: 0.95, up: 1.5, dist: 4.4, at: [0, 0.8, 0.15], fov: 26 }); kit.near(h, 'head', [0, 0, 0.14], { yaw: -1.5, up: 0.05, dist: 1.4 }); kit.go(1, () => (r.alert = 0.8)); kit.near(h, 'head', [0, 0.0, 0.1], { yaw: 0.1, up: 0.06, dist: 1.2 }); look(1.1); kit.go(1.5); kit.shot(h, { yaw: 1.35, up: 1.0, dist: 5.2, at: [0, 0.8, 0.05], fov: 26 }); delete r.lookAt; r.lookAt = null; }], // prettier-ignore
  sides: [8, h => { kit.put(h); kit.go(1.5); for (const [yaw, up] of [[1.57, 1], [0.8, 1.3], [0, 1.1], [3.14, 1.3], [-1.57, 1], [2.3, 1.6], [-0.7, 0.7], [1.57, 2.6]]) kit.shot(h, { yaw, up, dist: 5.2 }); }], // prettier-ignore
  // the coat from two, three, five and nine metres
  // the coat layer by layer: all of it, without the cards, without the shells, the bare picture
  layers: [4, h => { kit.put(h); kit.go(1.5); for (const [mane, fur] of [[1, 1], [0, 1], [1, 0], [0, 0]]) { h.e.mane.layers.set(mane ? 0 : 5); h.e.furs.forEach(f => f.layers.set(fur ? 0 : 5)); kit.shot(h, { yaw: 1.9, up: 1.5, dist: 3, at: [0, 1, 0.3] }); } for (const m of [h.e.mane, ...h.e.furs]) m.layers.set(0); }], // prettier-ignore
  fur: [4, h => { kit.put(h); kit.go(1.5); for (const [yaw, up, dist] of [[1.9, 1.2, 2], [2.2, 1.5, 3], [1.5, 1.2, 5], [1.7, 1.4, 9]]) kit.shot(h, { yaw, up, dist, at: [0, 0.75, 0.1] }); }], // prettier-ignore
  face: [4, h => { kit.put(h); kit.go(1.5, () => (h.e.rig.alert = 0.8)); for (const [yaw, up, dist] of [[1.4, 0.05, 1.1], [0.7, 0.1, 1.1], [0.05, 0.05, 1.2], [2.4, 0.25, 1.3]]) kit.near(h, 'head', [0, 0, 0.12], { yaw, up, dist }); }], // prettier-ignore
  close: [4, h => { kit.put(h); kit.go(1.5); kit.near(h, 'head', [0.08, 0.02, 0.1], { yaw: 1.0, up: 0.05, dist: 0.45 }); kit.near(h, 'head', [0, -0.05, 0.38], { yaw: 0.5, up: 0.1, dist: 0.5 }); kit.near(h, 'chest', [0.1, 0, 0], { yaw: 1.4, up: 0.2, dist: 0.9 }); kit.near(h, 'fhoofL', [0, 0, 0], { yaw: 0.9, up: 0.25, dist: 0.7 }); }], // prettier-ignore
  howl: [4, h => { kit.put(h, 0, 0, 0.6, { howl: 1 }); kit.go(2); for (const [yaw, up] of [[1.57, 1], [0.7, 0.8], [2.4, 1.2], [0.1, 0.7]]) kit.shot(h, { yaw, up, dist: 5, at: [0, 0.95, 0.1] }); }], // prettier-ignore
  stalk: [4, h => { kit.put(h, 0, 0, 0.6, { stalk: 1, snarl: 0.5 }, 1.1); kit.go(1.6); for (const [yaw, up] of [[1.57, 1], [0.7, 0.8], [0.05, 0.7], [2.4, 1.4]]) kit.shot(h, { yaw, up, dist: 5, at: [0, 0.65, 0.1] }); }], // prettier-ignore
  snarl: [4, h => { kit.put(h, 0, 0, 0.6, { stalk: 0.6, snarl: 1 }); kit.go(1.5); for (const [yaw, up, dist] of [[1.3, 0.05, 1.0], [0.6, 0.08, 1.0], [0.05, 0.05, 1.1], [0.9, -0.05, 0.6]]) kit.near(h, 'head', [0, -0.03, 0.18], { yaw, up, dist }); }], // prettier-ignore
  sit: [4, h => { kit.put(h, 0, 0, 0.6, { sit: 1 }); kit.go(3); for (const [yaw, up] of [[1.57, 1], [0.6, 0.9], [0.05, 0.9], [2.6, 1.2]]) kit.shot(h, { yaw, up, dist: 4.8 }); }], // prettier-ignore
  lie: [4, h => { kit.put(h, 0, 0, 0.6, { lie: 1 }); kit.go(3.5); for (const [yaw, up] of [[1.57, 1], [0.6, 1.0], [0.05, 0.9], [2.6, 1.3]]) kit.shot(h, { yaw, up, dist: 4.6, at: [0, 0.45, 0] }); }], // prettier-ignore
  run: [8, h => { kit.put(h, -9, -12, 0.6, {}, 10); kit.go(1.8); for (let i = 0; i < 8; i++) { kit.go(1 / 20, null, 60); kit.shot(h, { yaw: 1.57, up: 1, dist: 5.6 }); } }], // prettier-ignore
  trot: [8, h => { kit.put(h, -4, -6, 0.6, {}, 2.9); kit.go(1.8); for (let i = 0; i < 8; i++) { kit.go(1 / 15, null, 60); kit.shot(h, { yaw: 1.57, up: 1, dist: 5.4 }); } }], // prettier-ignore
  walk: [8, h => { kit.put(h, -2, -3, 0.6, {}, 1.25); kit.go(1.8); for (let i = 0; i < 8; i++) { kit.go(1 / 8, null, 60); kit.shot(h, { yaw: 1.57, up: 1, dist: 5.4 }); } }], // prettier-ignore
  bite: [8, h => { kit.put(h, -2, -3, 0.6, { snarl: 0.8 }, 6); kit.go(0.8); h.e.rig.attack({ kind: 'lunge' }); for (let i = 0; i < 8; i++) { kit.go(0.1, null, 60); kit.shot(h, { yaw: 1.2, up: 1, dist: 5 }); } }], // prettier-ignore
  // the bear's own: up on its hind legs, threatening, eating, a blow, the end of a charge
  rear: [4, h => { kit.put(h, 0, 0, 0.6, { rear: 1 }); kit.go(2.6); for (const [yaw, up] of [[1.57, 1.3], [0.7, 1.2], [0.05, 1.2], [2.5, 1.6]]) kit.shot(h, { yaw, up, dist: 7, at: [0, 1.25, -0.2], fov: 28 }); }], // prettier-ignore
  threat: [4, h => { kit.put(h, 0, 0, 0.6, { threat: 1 }); kit.go(1.6); for (const [yaw, up, dist] of [[1.4, 1, 5.4], [0.5, 0.9, 5], [0.05, 0.9, 5], [0.3, 0.8, 3.4]]) kit.shot(h, { yaw, up, dist, at: [0, 0.75, 0.3] }); }], // prettier-ignore
  swat: [8, h => { kit.put(h, 0, 0, 0.6, { threat: 1 }); kit.go(1.4); h.e.rig.attack({ kind: 'swat', side: 1 }); for (let i = 0; i < 8; i++) { kit.go(0.1, null, 60); kit.shot(h, { yaw: 0.8, up: 1, dist: 5.4 }); } }], // prettier-ignore
  maul: [8, h => { kit.put(h, 0, 0, 0.6, { threat: 1 }); kit.go(1.4); h.e.rig.attack({ kind: 'maul', side: 1 }); for (let i = 0; i < 8; i++) { kit.go(0.12, null, 60); kit.shot(h, { yaw: 0.8, up: 1, dist: 5.4 }); } }], // prettier-ignore
  dig: [4, h => { kit.put(h, 0, 0, 0.6, { dig: 1 }); kit.go(2); for (let i = 0; i < 4; i++) { kit.go(0.16, null, 60); kit.shot(h, { yaw: 0.8, up: 1.1, dist: 4.6, at: [0, 0.6, 0.3] }); } }], // prettier-ignore
  slam: [8, h => { kit.put(h, -5, -7, 0.6, {}, 8); kit.go(1.2); h.led.speed = 0; h.led.dir = null; h.e.rig.attack({ kind: 'slam' }); for (let i = 0; i < 8; i++) { kit.go(0.1, null, 60); kit.shot(h, { yaw: 1.1, up: 1, dist: 5.8 }); } }], // prettier-ignore
  meal: [6, () => { const G = __game, B = G.wild.bear, h = B.all[0]; kit.free(h); B.phase = 'away'; G.me.rig.place(AT[0] - 30, AT[1] - 26, 0.6); B.send({ x: AT[0], z: AT[1], now: true, mood: 'carcass' }); kit.go(16); for (const [yaw, up, dist] of [[1.4, 1.1, 5.6], [0.7, 1.2, 5.6], [-0.7, 1.3, 5.6], [2.6, 1.8, 6], [0.2, 2.6, 5]]) kit.shot(h, { yaw, up, dist, at: [0, 0.5, 0.7], fov: 28 }); kit.go(1.2); kit.shot(h, { yaw: 1.0, up: 0.5, dist: 3.4, at: [0, 0.35, 1.2], fov: 26 }); console.log('meal', B.mood, h.sits); }], // prettier-ignore
  // the bear hits the player: from the moment the paw leaves the ground
  blow: [8, () => { const G = __game, B = G.wild.bear, h = B.all[0], r = G.me.rig, b = h.e.rig; kit.free(h); B.phase = 'away'; G.level = 1; G.pl.hp = 90; B.send({ x: AT[0] - 9, z: AT[1] + 7, now: true, mood: 'carcass' }); r.place(AT[0], AT[1], 0.6); b.place((AT[0] + Math.sin(0.6) * 3.6) / h.s, (AT[1] + Math.cos(0.6) * 3.6) / h.s, 0.6 + Math.PI); h.sore = 9; h.temper = 1; for (let i = 0; i < 240 && !(h.do?.k === 'blow'); i++) kit.go(1 / 60, null, 60); const cx = (r.pos.x + b.pos.x * h.s) / 2, cz = (r.pos.z + b.pos.z * h.s) / 2, a = r.yaw + 1.35, x = cx + Math.sin(a) * 6.2, z = cz + Math.cos(a) * 6.2; for (let i = 0; i < 8; i++) { kit.go(i > 1 && i < 6 ? 0.07 : 0.12, null, 60); kit.eye(x, G.height(x, z) + 1.3, z, new kit.V(cx, r.pos.y + 0.95, cz), 34); } }], // prettier-ignore
  // the player with the pack round him, from where his camera would be
  pack: [6, () => { const G = __game, W = G.wild.wolves; for (const h of W.all) kit.free(h); W.phase = 'away'; G.level = 1; G.me.rig.place(AT[0], AT[1], 0.6); G.pl.hp = 90; W.send({ n: 4, from: { x: AT[0] + 9, z: AT[1] + 9 }, target: 'player' }); kit.go(6); for (let i = 0; i < 6; i++) { kit.go(1.1); const r = G.me.rig, a = r.yaw + Math.PI + [0.5, -0.6, 1.4, 0.3, -1.5, 2.4][i], x = r.pos.x + Math.sin(a) * 7.5, z = r.pos.z + Math.cos(a) * 7.5; kit.eye(x, G.height(x, z) + 1.9, z, new kit.V(r.pos.x, r.pos.y + 0.9, r.pos.z), 46); } }], // prettier-ignore
};
for (const s of sets) {
  const [name, who = 'wolves.0'] = s.split(':'),
    [kind, i = 0] = who.split('.'),
    [n, f] = SETS[name],
    t = Date.now();
  const url = await p.evaluate(
    ([n, cols, f, kind, i, AT]) => {
      kit.begin(cols, Math.ceil(n / cols));
      const h = __game.wild[kind].all[i];
      window.AT = kit.AT;
      (0, eval)('(' + f + ')')(h);
      for (const o of __game.wild[kind].all) kit.free(o);
      return kit.done();
    },
    [n, n < 6 ? n : n === 6 ? 3 : COLS, f.toString(), kind, i, AT],
  );
  save(`${out}/${name}_${who.replace('.', '')}.jpg`, url);
  console.log(name, who, ((Date.now() - t) / 1000).toFixed(0), 's');
}
console.log('errors', JSON.stringify(errors).slice(0, 1500));
await end();
process.exit(errors.length ? 1 : 0);
