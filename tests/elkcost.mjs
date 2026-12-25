// ./slot.sh node elkcost.mjs <stand|fight|herd> [picture.png] [width height scale] [tier]: what the elk cost in the views that count, as the
// game itself draws them: processor time of the software renderer for the whole frame, without fur shells, without any elk, and how many
// triangles each sends to the card. ALONE=1 hides everything but the elk first: steadier numbers, more rounds (ROUNDS=n sets them). Compares two versions of the coat; says nothing about milliseconds on a real graphics card
import { game } from './serve.mjs';
import fs from 'fs';
const [mode = 'fight', file, w = 1440, h = 820, dpr = 1, tier] = process.argv.slice(2);
const { p, end } = await game({ width: +w, height: +h }, { deviceScaleFactor: +dpr, hasTouch: tier === 'phone', isMobile: tier === 'phone' });
const kids = pid =>
    fs
      .readFileSync(`/proc/${pid}/task/${pid}/children`, 'utf8')
      .split(' ')
      .filter(Boolean)
      .flatMap(k => [k, ...kids(k)]),
  gpu = kids(process.pid).filter(k => fs.readFileSync(`/proc/${k}/cmdline`, 'utf8').includes('--type=gpu-process')),
  used = () =>
    gpu.reduce((a, k) => {
      const f = fs.readFileSync(`/proc/${k}/stat`, 'utf8').split(') ')[1].split(' ');
      return a + (+f[11] + +f[12]) * 10;
    }, 0);
const alone = !!process.env.ALONE;
await p.evaluate(
  ([mode, alone]) => {
    window.requestAnimationFrame = () => 0; // nothing but what is asked for below
    let s = 7;
    Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const G = (window.G = __game),
      r = G.me.rig,
      at = (x, z, yaw, view) => (r.place(x, z, yaw), (G.view.yaw = view), (G.view.pitch = 0.12));
    G.play();
    if (mode === 'stand') at(0, 0, 0, 0);
    if (mode === 'fight') {
      const b = G.bulls[0];
      at(4, 6, 1.2, 1.2 + Math.PI * 0.72);
      b.e.rig.place((4 + Math.sin(1.2) * 3.6) / b.s, (6 + Math.cos(1.2) * 3.6) / b.s, 1.2 + Math.PI);
      b.hp = G.pl.hp = 100;
      Object.assign(b, { mode: 'fight', anger: 1, cd: 0, since: 0 });
    }
    if (mode === 'herd') {
      const c = G.cows.filter(h => !h.dead && !h.away)[0] || G.cows[0],
        q = c.e.rig.pos;
      at(q.x * c.s - 6, q.z * c.s - 6, Math.PI / 4, Math.PI);
    }
    G.view.update?.(0.016, 0.016);
    for (let i = 0; i < 40; i++) G.tick(1 / 60);
    const x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
    const elks = [G.me, ...G.all.map(h => h.e)].filter(e => e.group.visible);
    if (alone) for (const o of G.scene.children) if (!o.isLight && !elks.some(e => e.group === o)) o.visible = false;
    window.draw = (what, n) => {
      const off = what === 'no shells' ? elks.map(e => e.fur) : what === 'no elk' ? elks.map(e => e.group) : what === 'no player' ? [G.me.group] : [],
        was = off.map(o => o.visible);
      off.forEach(o => (o.visible = false));
      let t = 0;
      for (let i = 0; i < n; i++) {
        G.render();
        t = G.renderer.info.render.triangles;
        x.drawImage(G.renderer.domElement, 0, 0, 1, 1);
        x.getImageData(0, 0, 1, 1);
      }
      off.forEach((o, i) => (o.visible = was[i]));
      return [t, G.renderer.info.render.calls];
    };
  },
  [mode, alone],
);
const out = {},
  kinds = ['all', 'no shells', 'no elk', 'no player'];
for (const k of kinds) await p.evaluate(k => draw(k, 1), k);
for (let round = 0; round < (+process.env.ROUNDS || (alone ? 5 : 2)); round++)
  for (const k of round % 2 ? [...kinds].reverse() : kinds) {
    const t0 = used(),
      n = await p.evaluate(k => draw(k, 1), k);
    (out[k] ??= { ms: [], n }).ms.push(used() - t0);
  }
const ms = k => Math.min(...out[k].ms),
  of = k => `${ms('all') - ms(k)} ms ${((out.all.n[0] - out[k].n[0]) / 1000).toFixed(0)}k triangles`;
console.log(`${mode}: frame ${ms('all')} ms, calls ${out.all.n[1]} | elk ${of('no elk')} | their shells ${of('no shells')} | the player ${of('no player')}`);
console.log(
  await p.evaluate(() =>
    [G.me, ...G.all.map(h => h.e)]
      .filter(e => e.group.visible)
      .map(e =>
        [
          e.kind,
          (e.off ?? 0).toFixed(1) + ' m',
          'level ' + e.level,
          'shells ' + (e.fur.visible ? e.fur.geometry.instanceCount : 0),
          e.near ? 'close' : '',
        ].join(' '),
      )
      .slice(0, 12)
      .join('; '),
  ),
);
if (file) {
  await p.evaluate(() => draw('all', 1));
  await p.screenshot({ path: file });
}
await end();
process.exit(0);
