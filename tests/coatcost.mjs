// LANE=<lane> ./slot.sh node coatcost.mjs: what one elk costs to draw at 1.2 megapixels, in processor time of the software renderer
// (milliseconds of one core). Only good for comparing two versions of the coat; other jobs on the machine hardly change it
import { game } from './serve.mjs';
import fs from 'fs';
const { p, end } = await game({ width: 1280, height: 940 });
// all processes the browser started for drawing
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
    }, 0),
  run = (f, a) => p.evaluate(f, a);
await run(() => {
  const G = __game,
    r = G.me.rig,
    x = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true });
  G.play();
  r.place(0, 0, 2.4 + Math.PI);
  for (let i = 0; i < 40; i++) G.tick(1 / 60);
  for (const h of G.all) h.e.group.visible = false;
  G.scene.children.forEach(m => m.renderOrder >= 1 && (m.visible = false));
  G.renderer.setPixelRatio(1);
  const c = G.cam,
    a = r.yaw + 1.57;
  window.look = ([d, l]) => {
    c.position.set(r.pos.x + Math.sin(a) * d, r.pos.y + 1.4, r.pos.z + Math.cos(a) * d);
    c.lookAt(r.pos.x, r.pos.y + 1.1, r.pos.z);
    c.updateMatrixWorld();
    G.me.setDetail(l, l > 1 ? 0 : G.Q.layers, l);
  };
  // reading the finished picture back waits until everything is drawn
  window.draw = ([on, n]) => {
    G.me.group.visible = on;
    for (let i = 0; i < n; i++) {
      G.render();
      x.drawImage(G.renderer.domElement, 0, 0, 1, 1);
      x.getImageData(0, 0, 1, 1);
    }
  };
});
const cost = async (n = 3) => {
    const t = [];
    for (const on of [true, false]) {
      await run(a => draw(a), [on, 1]);
      const t0 = used();
      await run(a => draw(a), [on, n]);
      t.push((used() - t0) / n);
    }
    return (t[0] - t[1]).toFixed(0);
  },
  out = [],
  say = async (n, d, l) => {
    await run(a => look(a), [d, l]);
    out.push(`${n} ${await cost()}`);
  };
await say('3 m', 3, 0);
await say('6 m', 6, 1);
await say('14 m', 14, 2);
if (await run(() => !!__game.wounds.everywhere)) {
  await run(() => {
    const G = __game;
    G.wounds.everywhere(G.pl, 0.9);
    for (let i = 0; i < 400; i++) G.wounds.update(0.05);
  });
  await say('| eight wounds: 3 m', 3, 0);
  await say('6 m', 6, 1);
}
console.log(out.join(', ') + ' ms');
await end();
process.exit(0);
