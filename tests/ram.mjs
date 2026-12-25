// node play.mjs <out prefix> <w> <h> <scenario...>: scripted runs of the real game page, one browser and one page, one after the other
import { serve, open, save } from './serve.mjs'; import fs from 'fs'; const out='',w=480,h=300,sc=['car']; const s = await serve();
const html = fs.readFileSync(new URL('../game/index.html', import.meta.url), 'utf8').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, '/lib/three.module.js').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/examples\/jsm\//, '/jsm/');
const S = {
  title: [['run', 1]], idle: [['play'], ['run', 1.2]], herd: [['play'], ['put', 6, 6, .75], ['cam', 3.6, .14], ['run', .5]],
  gallop: [['play'], ['put', -10, -30, .3], ['auto', .3, 10.8], ['run', 2.2], ['cam', 2.6, .10], ['run', .05]],
  car: [['play'], ['car', 5.6], ['run', .3], ['act', 'attack'], ['run', 1.25], ['cam', 'side', .12], ['run', .05]],
  jump: [['play'], ['put', -9, 6, .0], ['auto', 0, 9.5], ['run', .62], ['act', 'jump'], ['run', .55], ['cam', 1.45, .06], ['run', .03]],
  bugle: [['play'], ['put', 2, 4, .9], ['cam', 2.35, .06], ['act', 'bugle'], ['run', 1.9]], close: [['play'], ['cam', .9, .02], ['run', .3], ['near', 2.4]],
  sun: [['play'], ['put', 0, 0, .94], ['cam', 3.14, .05], ['run', .2]], away: [['play'], ['put', 0, 0, 4.1], ['cam', 3.14, .08], ['run', .2]], side: [['play'], ['put', -4, 2, 2.4], ['cam', 1.57, .05], ['run', .2]], suv: [['play'], ['run', .2], ['look', -4.6, 1.5, 3.4, .9]], suv2: [['play'], ['run', .2], ['look', 3.6, 1.3, -4.4, .9]], trees: [['play'], ['put', 10, 40, .1], ['cam', 3.3, .10], ['run', .2]]
};
const { b, p } = await open('about:blank', { width: +w, height: +h }, +w < 600 || +h < 420 ? { hasTouch: true, isMobile: true } : {}); await p.route('**/game/play.html*', r => r.fulfill({ contentType: 'text/html', body: html }));
for (const n of sc) { const t0 = Date.now(); await p.goto(`http://127.0.0.1:${s.port}/game/play.html?test=1`); await p.waitForFunction('window.__game?.ready', null, { timeout: 90000 }); const t1 = Date.now();
  const T = await p.evaluate(D => { const G = __game, r = G.me.rig, c = G.car.group.position, o = []; G.play();
  for (const d of D) { G.car.hits = 0; r.mode = null; r.place(c.x - d, c.z + .3, Math.PI / 2); r.v = 0; for (let i = 0; i < 18; i++) G.tick(1 / 60); G.act('attack'); const l = []; for (let i = 0; i < 110; i++) { G.tick(1 / 60); if (i % 8 === 0) l.push([i, r.mode ? r.t.toFixed(2) : '-', (c.x - r.pos.x).toFixed(2), r.v.toFixed(1), +r.charge, +r.hit, G.car.hits].join(' ')); } o.push('from ' + d + ' yaw ' + r.yaw.toFixed(2) + ' caryaw ' + G.car.group.rotation.y.toFixed(2) + '\n' + l.join(' | ')); } return o.join('\n'); }, [3.2, 4.2, 5.6, 7]); console.log(T); }
await b.close(); s.close();
