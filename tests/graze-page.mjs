// Deer and bison in the real page: its light, its grass, its coat shaders. They come the way they do in the game, through js/wild.js.
// The small ones have a sheet of their own, small-page.mjs. Through slot.sh:
//   ./slot.sh timeout 280 node graze-page.mjs <out folder> <set[:who]> ...      sets: sides, face, detail, walk, stot, graze, group (see below)
//   SIZE=640x480 per picture, COLS=4, AT=x,z where they stand
import fs from 'fs';
import { game, save, gamePath } from './serve.mjs';
const [, , out, ...sets] = process.argv,
  [PW, PH] = (process.env.SIZE || '640x480').split('x').map(Number),
  COLS = +(process.env.COLS || 4),
  AT = (process.env.AT || '9,14').split(',').map(Number),
  { p, end, errors } = await game({ width: PW, height: PH });
const t0 = Date.now();
// BISON=<folder>, DEER=<folder>: that mesh and its pictures instead of the installed ones
for (const k of ['deer', 'bison']) {
  const dir = process.env[k.toUpperCase()];
  if (dir)
    await p.route(new RegExp(`/assets/grazers/${k}[^/]*$`), r => {
      const f = new URL(r.request().url()).pathname.split('/').pop(),
        at = [`${dir}/${f}`, `${dir}/raw/${f}`].find(q => fs.existsSync(q));
      return at ? r.fulfill({ path: at, contentType: f.endsWith('.js') ? 'text/javascript' : 'image/jpeg' }) : r.continue();
    });
}
await p.evaluate(
  async ([PW, PH, AT, want]) => {
    const G = __game;
    G.pr = 1;
    G.size();
    G.world.now ??= { hour: 17, snow: 0 };
    await G.guests();
    // no hunters and no cars in the pictures
    G.wild.calm?.(true);
    G.traffic = null;
    const own = (window.own = {});
    for (const k of want) if (G.wild[k]) own[k] = G.wild[k];
    const { setSun } = await import(new URL('js/elk-model.js', location.href)),
      { SUN } = await import(new URL('js/world.js', location.href));
    for (const h of G.all) if (Math.hypot(h.e.rig.pos.x - AT[0], h.e.rig.pos.z - AT[1]) < 24) h.e.rig.place(h.e.rig.pos.x - 45, h.e.rig.pos.z - 30, 0);
    G.playing = true;
    document.body.classList.add('play');
    G.auto = { dir: null, speed: 0, hold: false, face: null };
    const V = G.cam.position.constructor,
      sheet = document.createElement('canvas'),
      x = sheet.getContext('2d');
    window.kit = {
      V,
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
      // where it stands: in the open, the player out of the picture but near enough for its shadows
      put(h, dx = 0, dz = 0, yaw = 0.6) {
        h.away = false;
        h.e.rig.place((AT[0] + dx) / h.s, (AT[1] + dz) / h.s, yaw);
        h.led = { dir: null, speed: 0, face: null };
      },
      // camera round an animal: yaw from its nose (0 = in front of it), height and distance in metres of its own size
      shot(h, { yaw = 1.57, up = 0.9, dist = 5, at = [0, 0.85, 0], fov = 26, pan = 0 }) {
        const r = h.e.rig,
          s = h.s,
          c = new V(r.pos.x * s, 0, r.pos.z * s),
          f = new V(Math.sin(r.yaw), 0, Math.cos(r.yaw)),
          l = new V(Math.cos(r.yaw), 0, -Math.sin(r.yaw)),
          a = r.yaw + yaw,
          g = G.height(c.x, c.z);
        c.addScaledVector(l, at[0] * s).addScaledVector(f, at[2] * s);
        c.y = (r.air ? r.jumpY * s : g) + at[1] * s;
        G.cam.position.set(c.x + Math.sin(a) * dist * s, g + up * s, c.z + Math.cos(a) * dist * s);
        G.cam.position.y = Math.max(G.cam.position.y, G.height(G.cam.position.x, G.cam.position.z) + 0.25);
        G.cam.fov = fov;
        G.cam.lookAt(c.x, c.y, c.z);
        G.cam.updateProjectionMatrix();
        G.cam.updateMatrixWorld(true);
        G.world.cull(G.cam);
        void pan;
        this.snap();
      },
      snap() {
        // how much of an animal is drawn follows from the camera this is told about. Twice: the nearest two are known after the first round
        for (let i = 0; i < 2; i++) {
          setSun(new V().copy(SUN).transformDirection(G.cam.matrixWorldInverse), G.cam);
          for (const o of Object.values(own)) o.show?.();
        }
        for (const o of Object.values(own)) o.show?.();
        G.render();
        const i = this.n++;
        x.drawImage(G.renderer.domElement, (i % this.cols) * PW, ((i / this.cols) | 0) * PH, PW, PH);
      },
      done: () => sheet.toDataURL('image/jpeg', 0.9),
    };
    G.me.rig.place(AT[0] - 7, AT[1] - 9, 0.6);
    kit.go(0.5);
  },
  [PW, PH, AT, ['deer', 'bison'].filter(k => fs.existsSync(gamePath(`js/${k}.js`)) && (sets.join().includes(k) || process.env.ALL))],
);
console.log('ready after', ((Date.now() - t0) / 1000).toFixed(0), 's');
// every set: which animal, then a list of pictures
const SETS = {
  sides: [8, h => { kit.put(h); kit.go(1.5); for (const [yaw, up] of [[1.57, 1], [0.8, 1.3], [0, 1.1], [3.14, 1.3], [-1.57, 1], [2.3, 1.6], [-0.7, 0.7], [1.57, 2.6]]) kit.shot(h, { yaw, up, dist: 5.4 }); }], // prettier-ignore
  face: [4, h => { kit.put(h); h.heed = 1; kit.go(1.5, () => (h.e.rig.alert = 0.6)); for (const [yaw, up, dist] of [[1.4, 1.75, 1.9], [0.7, 1.8, 1.9], [0.05, 1.75, 2.1], [2.4, 2.0, 2.2]]) kit.shot(h, { yaw, up: h.kind === 'bison' ? up - 0.5 : up, dist, at: h.kind === 'bison' ? [0, 1.0, 0.95] : [0, 1.62, 0.85] }); }], // prettier-ignore
  // eye, muzzle, ear and horn from a hand's breadth away; found by their joints, so the head may be anywhere
  close: [4, h => { kit.put(h); kit.go(1.5); const r = h.e.rig, near = (n, o, yaw, up, dist, fov) => { const p = r.P[r.ix[n]].clone().add(o.clone().applyQuaternion(r.Q[r.ix.head])).multiplyScalar(h.s), a = r.yaw + yaw, G = __game; G.cam.position.set(p.x + Math.sin(a) * dist, p.y + up, p.z + Math.cos(a) * dist); G.cam.fov = fov; G.cam.lookAt(p.x, p.y, p.z); G.cam.updateProjectionMatrix(); G.cam.updateMatrixWorld(true); kit.snap(); }, v = (x, y, z) => new kit.V(x, y, z); near('eyeL', v(0, 0, 0), 1.25, 0.08, 0.8, 18); near('nosL', v(-0.03, -0.02, 0), 0.75, 0.05, 0.9, 20); near('earL', v(0.08, 0.12, 0), 0.5, 0.1, 1.2, 24); near('head', v(0, 0.02, 0.1), 0.35, 0.25, 1.7, 26); }], // prettier-ignore
  detail: [4, h => { kit.put(h); kit.go(1.5); kit.shot(h, { yaw: 1.4, up: 1.1, dist: 1.7, at: [0, 1.05, 0.15] }); kit.shot(h, { yaw: 2.7, up: 1.2, dist: 1.8, at: [0, 1.05, -0.5] }); kit.shot(h, { yaw: 0.9, up: 0.5, dist: 1.6, at: [0, 0.35, 0.45] }); kit.shot(h, { yaw: 1.9, up: 0.5, dist: 1.6, at: [0, 0.4, -0.5] }); }], // prettier-ignore
  walk: [8, h => { kit.put(h, -2, -3); h.led = { dir: 0.6, speed: 1.35 / h.s / h.pace, face: null }; kit.go(1.6); for (let i = 0; i < 8; i++) { kit.go(0.1); kit.shot(h, { yaw: 1.57, up: 1, dist: 5.6 }); } }], // prettier-ignore
  run: [8, h => { kit.put(h, -9, -12); h.led = { dir: 0.6, speed: 9 / h.s / h.pace, face: null }; kit.go(1.8); for (let i = 0; i < 8; i++) { kit.go(1 / 15, null, 60); kit.shot(h, { yaw: 1.57, up: 1, dist: 5.6 }); } }], // prettier-ignore
  stot: [12, h => { kit.put(h, -7, -9); h.led = { dir: 0.6, speed: 9 / h.s / h.pace, face: null }; kit.go(0.5); h.stot.go(4, 9.4, 0.62); h.stot.steer(0.6, 9.4); kit.go(0.35, null, 60); for (let i = 0; i < 12; i++) { kit.go(1 / 15, null, 60); kit.shot(h, { yaw: 1.4, up: 0.8, dist: 6.6 }); } }], // prettier-ignore
  // bison: the warning with the tail up, the charge, and rolling in the dust
  warn: [4, h => { kit.put(h); kit.go(2.2, () => { h.tailT = 1; h.heed = 1; h.e.rig.alert = 1; }); for (const [yaw, up] of [[1.57, 1], [0.6, 0.9], [0.05, 0.8], [2.4, 1.3]]) kit.shot(h, { yaw, up, dist: 5.2, at: [0, 0.8, 0] }); }], // prettier-ignore
  charge: [8, h => { kit.put(h, -9, -12); h.led = { dir: 0.6, speed: 9.6 / h.s / h.pace, face: null }; kit.go(1.6, () => (h.tailT = 1)); for (let i = 0; i < 8; i++) { kit.go(1 / 15, () => (h.tailT = 1), 60); kit.shot(h, { yaw: i < 6 ? 1.4 : 0.35, up: 0.8, dist: 5.6 }); } }], // prettier-ignore
  roll: [8, (h, all, D) => { const G = __game, r = h.e.rig, said = []; kit.put(h); G.me.rig.place(G.me.rig.pos.x - 8, G.me.rig.pos.z - 8, 0.6); h.led = null; Object.assign(h, { spot: { x: r.pos.x * h.s, z: r.pos.z * h.s, dust: true, there: true, left: 1, rolls: true }, mode: 'graze', temper: 0 }); Object.assign(D.band, { phase: 'dust', roller: h, t: 90, t0: G.time }); let n = 0; const mark = [], a = r.acts; for (let i = 0; i < 1500 && n < 8; i++) { kit.go(1 / 30); h.temper = 0; const k = (r.mode === 'act' ? a.name : '-') + ' '; if (k === mark.k) mark.t += 1 / 30; else (mark.k = k), (mark.t = 0), said.push(k.trim() + ' ' + (i / 30).toFixed(1)); const want = { 'roll ': [1.2, 2.3, 3.1], 'shake ': [0.5] }[k]; if (want?.some(t => Math.abs(mark.t - t) < 0.0166)) said.push('dust ' + G.scene.getObjectByName('dust')?.geometry.drawRange.count + ' ' + G.scene.getObjectByName('dust')?.visible + ' near ' + h.near.toFixed(0)), [1.0, 1.0 + Math.PI].forEach(yaw => (kit.shot(h, { yaw, up: 1.5, dist: 3, at: [0, 0.5, 0], fov: 48 }), n++)); } window.said = n + ' pictures: ' + said.join(', '); }], // prettier-ignore
  wallow: [8, (h, all, D) => { const G = __game, r = h.e.rig, said = []; kit.put(h); G.me.rig.place(G.me.rig.pos.x - 8, G.me.rig.pos.z - 8, 0.6); h.led = null; Object.assign(h, { spot: { x: r.pos.x * h.s, z: r.pos.z * h.s, dust: true, there: true, left: 1 }, mode: 'graze', temper: 0 }); Object.assign(D.band, { phase: 'dust', roller: h, t: 90, t0: G.time }); let n = 0; const mark = [], a = r.acts; for (let i = 0; i < 1500 && n < 8; i++) { kit.go(1 / 30); h.temper = 0; const k = (r.mode === 'act' ? a.name : '-') + ' ' + (a.q?.k || ''); if (k === mark.k) mark.t += 1 / 30; else (mark.k = k), (mark.t = 0), said.push(k.trim() + ' ' + (i / 30).toFixed(1)); const want = { 'wallow down': [0.5], 'wallow rub': [0.8, 2.2, 3.4, 4.6], 'shake ': [0.5, 0.9, 1.3] }[k]; if (want?.some(t => Math.abs(mark.t - t) < 0.0166)) said.push('dust ' + G.scene.getObjectByName('dust')?.geometry.drawRange.count + ' ' + G.scene.getObjectByName('dust')?.visible + ' near ' + h.near.toFixed(0)), kit.shot(h, { yaw: 1.0, up: 1.2, dist: 3.4, at: [0, 0.6, 0], fov: 48 }), n++; } window.said = n + ' pictures: ' + said.join(', '); }], // prettier-ignore
  graze: [4, h => { kit.put(h); kit.go(4, () => (h.e.rig.graze += (1 - h.e.rig.graze) * 0.1)); for (const [yaw, up] of [[1.57, 0.9], [0.6, 1.0], [2.4, 1.2], [0.2, 0.6]]) kit.shot(h, { yaw, up, dist: 5, at: [0, 0.65, 0.2] }); }], // prettier-ignore
  lie: [4, h => { kit.put(h); __game.herd.mind.act(h, 'lie'); kit.go(14); for (const [yaw, up] of [[1.57, 0.9], [0.6, 1.0], [2.4, 1.2], [0.05, 0.8]]) kit.shot(h, { yaw, up, dist: 4.4, at: [0, 0.5, 0.2] }); }], // prettier-ignore
  // they lie down by themselves, as they do in the game when they rest
  bed: [8, (h, all, D) => { const G = __game; G.me.rig.place(G.me.rig.pos.x - 14, G.me.rig.pos.z - 14, 0.6); all.forEach(o => (o.led = null)); Object.assign(D.band, { phase: 'rest', x: h.e.rig.pos.x * h.s, z: h.e.rig.pos.z * h.s, t: 95, t0: G.time }); kit.go(48, null, 20); const l = all.filter(o => G.herd.mind.down(o)), who = l.length ? l : all; window.said = l.length + ' of ' + all.length + ' lie: ' + all.map(o => o.look + ' ' + (o.e.rig.acts.name || '-')).join(', '); kit.go(0.4); for (let i = 0; i < 8; i++) { const o = who[(i >> 2) % who.length]; kit.shot(o, { yaw: [1.57, 0.6, 2.4, 0.05][i & 3], up: [0.8, 1.0, 1.2, 0.8][i & 3], dist: 4.4, at: [0, 0.45, 0.1] }); } }], // prettier-ignore
};
for (const s of sets) {
  const [name, who = 'deer.0'] = s.split(':'),
    [kind, i = 0] = who.split('.'),
    [n, f] = SETS[name],
    t = Date.now();
  const url = await p.evaluate(
    ([n, cols, f, kind, i]) => {
      kit.begin(cols, Math.ceil(n / cols));
      const h = own[kind].all[i];
      own[kind].all.forEach((o, k) => k !== +i && o.e && o.e.rig.place((o.e.rig.pos.x * o.s + 0) / o.s, o.e.rig.pos.z, 0));
      window.said = '';
      (0, eval)('(' + f + ')')(h, own[kind].all, own[kind]);
      h.led = null;
      return kit.done();
    },
    [n, COLS, f.toString(), kind, i],
  );
  save(`${out}/${name}_${who.replace('.', '')}.jpg`, url);
  console.log(name, who, ((Date.now() - t) / 1000).toFixed(0), 's', await p.evaluate(() => window.said || ''));
}
console.log('errors', JSON.stringify(errors));
await end();
process.exit(errors.length ? 1 : 0);
