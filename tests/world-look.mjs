// node world-look.mjs <out.jpg> <w> <h> <cols> <shot|light> ...: the meadow in lights that are hard to get right, as one sheet, with numbers.
// shot: own (his own camera), side (across the light, 6 m), rim (against the light), graze (at his mouth), low0 to low2 (10 cm apart, in the grass), down, car, wood, near (aspens), high
// light: a name out of MOODS, or hour,fog,cloud,wind,rain,snow,green. Prints brightness 0..255: the whole picture, the ground, the brightest tenth of him.
import { game, save } from './serve.mjs';
const [, , out, w, h, cols, ...list] = process.argv,
  small = process.env.TIER === 'phone';
const { p, end, errors } = await game({ width: +w, height: +h }, small ? { hasTouch: true, isMobile: true } : {});
const r = await p
  .evaluate(
    async ({ list, cols, w, h }) => {
      const G = __game,
        T = G.world,
        cv = document.querySelector('#view canvas'),
        o = Object.assign(document.createElement('canvas'), { width: w * cols, height: h * Math.ceil(list.length / cols) }),
        g = o.getContext('2d', { willReadFrequently: true }),
        info = [];
      G.play();
      G.pr = 1;
      G.size();
      for (const c of G.all) c.e.group.visible = false;
      const E = {
        // elk [x, z, yaw], eye, look at, angle
        own: [[0, 0, 2.4], null],
        own2: [[-3, -20, 5.4], null],
        side: [[-4, -14, 2.2], [1.4, 1.5, -10.4], [-4, 1.25, -14], 40],
        rim: [[-3, -12, 2.4], [-6.2, 1.35, -15.4], [-3, 1.35, -12], 44],
        face: [[-3, -12, 2.4], [-1.7, 1.55, -15.1], [-2, 1.7, -13], 40],
        wood: [null, [0, 1.8, 20], [18, 3, 95], 50],
        wood2: [null, [-4, 1.8, -6], [42, 4, 88], 60],
        wood3: [null, [6, 1.8, -20], [50, 4, -92], 60],
        wood4: [null, [-30, 1.8, 14], [-95, 4, 0], 60],
        near: [null, [-13.5, 1.7, 24.5], [-18.6, 6, 31.5], 50],
        near2: [null, [-3, 1.8, -40], [-12, 3, -53], 55],
        high: [null, [30, 34, 40], [-10, 0, -8], 60],
        low0: [null, [6, 0.55, 4], [6.6, 0.42, 7], 50],
        low1: [null, [6.02, 0.55, 4.1], [6.62, 0.42, 7.1], 50],
        low2: [null, [6.04, 0.55, 4.2], [6.64, 0.42, 7.2], 50],
        down: [null, [6, 1.25, 4], [6.3, 0, 5.3], 60],
        car: [null, null, null, 40],
        graze: [[2, 2, 2.4], null, null, 34],
        graze2: [[2, 2, 2.4], null, null, 40],
      };
      let was = '';
      for (let i = 0; i < list.length; i++) {
        const [n, m] = list[i].split('|'),
          [elk, eye, to, fov] = E[n],
          r = G.me.rig,
          c = G.cam;
        if (m !== was) {
          was = m;
          const a = m.split(',').map(Number);
          T.set(a.length > 1 ? { hour: a[0], fog: a[1], cloud: a[2], wind: a[3], rain: a[4] || 0, snow: a[5] || 0, green: a[6] || 0 } : m, 0);
        }
        if (r.mode === 'act') {
          G.needs?.stop?.();
          for (let k = 0; k < 90; k++) G.tick(1 / 60);
        }
        r.place(...(elk || [60, 60, 0]));
        G.view.yaw = r.yaw + Math.PI;
        for (let k = 0; k < (elk ? 40 : 2); k++) G.tick(1 / 60);
        if (n.startsWith('graze')) {
          G.pl.food = 0.3;
          G.needs.begin('graze');
          for (let k = 0; k < 200; k++) G.tick(1 / 60);
        }
        G.me.group.visible = !!elk;
        for (const k of G.all) k.e.group.visible = false;
        let a = eye,
          b = to;
        if (n.startsWith('graze')) {
          const q = G.needs.mouth(1.55),
            y = r.yaw,
            s = n === 'graze' ? 1.15 : 2.6,
            sx = Math.cos(y) * s + Math.sin(y) * 0.5,
            sz = -Math.sin(y) * s + Math.cos(y) * 0.5;
          a = [q.x + sx, n === 'graze' ? 0.42 : 0.8, q.z + sz];
          b = [q.x - Math.sin(y) * 0.15, 0.32, q.z - Math.cos(y) * 0.15];
        }
        if (n === 'car') {
          const q = G.car.group.position,
            y = G.car.group.rotation.y;
          a = [q.x + Math.cos(y) * 5.2 + Math.sin(y) * 2.2, 0.7, q.z - Math.sin(y) * 5.2 + Math.cos(y) * 2.2];
          b = [q.x, 0.35, q.z];
        }
        if (a) {
          c.position.set(a[0], G.height(a[0], a[2]) + a[1], a[2]);
          c.lookAt(b[0], (Math.hypot(b[0], b[2]) < 76 ? G.height(b[0], b[2]) : 0) + b[1], b[2]);
          c.fov = fov;
          c.updateProjectionMatrix();
          c.updateMatrixWorld();
          T.update(1e-3, c, elk ? r.pos : c.position, G.herd.treads());
          T.cull(c);
        }
        G.render();
        const x = (i % cols) * w,
          y = Math.floor(i / cols) * h;
        g.drawImage(cv, x, y, w, h);
        const lum = (x0, y0, W, H) => {
          const d = g.getImageData((x + x0 * w) | 0, (y + y0 * h) | 0, (W * w) | 0, (H * h) | 0).data,
            l = [];
          for (let k = 0; k < d.length; k += 4) l.push(d[k] * 0.3 + d[k + 1] * 0.6 + d[k + 2] * 0.1);
          l.sort((a, b) => a - b);
          const q = f => Math.round(l[Math.floor(f * (l.length - 1))]);
          return `${Math.round(l.reduce((a, b) => a + b) / l.length)} (${q(0.1)} ${q(0.5)} ${q(0.9)} ${q(0.99)})`;
        };
        info.push(
          `${list[i].padEnd(26)} all ${lum(0, 0, 1, 1)}  ground ${lum(0, 0.68, 1, 0.32)}  sky ${lum(0, 0, 1, 0.2)}  middle ${lum(0.4, 0.35, 0.2, 0.35)}  calls ${G.renderer.info.render.calls} tris ${G.renderer.info.render.triangles}`,
        );
        g.font = '13px sans-serif';
        g.fillStyle = '#fff';
        g.strokeStyle = '#000';
        g.strokeText(list[i], x + 5, y + 14);
        g.fillText(list[i], x + 5, y + 14);
      }
      return [o.toDataURL('image/jpeg', 0.9), info];
    },
    { list, cols: +cols, w: +w, h: +h },
  )
  .catch(e => {
    console.log('FAILED', e.message.slice(0, 1200));
    return null;
  });
if (r) {
  save(out, r[0]);
  console.log('mean (tenth, half, nine tenths, 99 of 100)\n' + r[1].join('\n'));
}
console.log('errors', errors.length, errors.slice(0, 3).join('\n').slice(0, 900));
await end();
