// LANE=… node --no-warnings --import ./fight-hook.mjs carclip.mjs [case …]: clip.mjs without a browser. Every vertex of the posed elk
// against the car's distance field, coming at it from eight sides. Negative = that many cm inside.
// SHAPE=rock or SHAPE=tree puts a boulder or a trunk there instead
import { pathToFileURL } from 'url'; import { arena, seed } from './arena.mjs'; import { Animal } from './depth.mjs'; import { gamePath } from './serve.mjs';
const { Car } = await import(pathToFileURL(gamePath('js/car.js')).href), only = process.argv.slice(2);
const acts = { walk: { sp: 1.7, T: 3 }, trot: { sp: 5, T: 2 }, gallop: { sp: 10.8, T: 2.6, far: 9 }, ram: { sp: 0, T: 2.2, far: 6, act: 'attack' }, close: { sp: 0, T: 1.6, far: 2.2, act: 'attack' }, jump: { sp: 9, T: 2.2, far: 5, act: 'jump', at: 0.45 }, spin: { sp: 0, T: 2.5, far: 1.9, spin: 1 }, bugle: { sp: 1.2, T: 3, far: 2.4, act: 'bugle' }, hook: { sp: 0, T: 1.6, far: 2.2, act: 'left' }, gore: { sp: 0, T: 1.6, far: 2.0, act: 'gore' }, hop: { sp: 0, T: 1.6, far: 2.4, act: 'back', turn: Math.PI } };
for (const [n, A] of Object.entries(acts)) { if (only.length && !only.includes(n)) continue;
  const W = { body: [9], antler: [9] }; let hits = 0, jump = [0], stop = []; seed(4);
  const rock = { rock: { x: 0, z: 0, y: 0, r: 1.15, h: 0.95 }, tree: { x: 0, z: 0, y: 0, r: 0.22, h: 14 } }[process.env.SHAPE], car = new Car(rock ? 300 : 0, 0, 0, 0.4), G = arena({ car, solids: rock ? [rock] : [] }), a = new Animal(G.pl), r = G.me.rig, cy = 0.4;
  const C = rock ? { carAt: (x, y, z) => { const q = x * x + z * z, u = Math.max(0, y), i = 1 / rock.r ** 2, h = 1 / rock.h ** 2, e = Math.sqrt(q * i + u * u * h); return { d: ((e - 1) * e) / Math.sqrt(q * i * i + u * u * h * h) }; } } : G.contacts;
  for (let k = 0; k < 8; k++) { const q = cy + (k * Math.PI) / 4 + 0.2, f = (A.far || 5) + 1.2 * Math.abs(Math.cos(q - cy)), away = q + Math.PI;
    r.place(Math.sin(q) * f, Math.cos(q) * f, away + (A.spin ? 1.4 : 0) + (A.turn || 0)); r.mode = null; r.charge = false; r.v = r.u = 0; car.dents.length = 0; let done = false;
    for (let i = 0; i < A.T * 60; i++) { G.pl.hp = 100; G.pl.stam = 1; G.pl.dead = false;
      if (A.act && !done && i / 60 >= (A.at || 0)) { done = true; A.act === 'attack' || A.act === 'left' || A.act === 'gore' ? G.rival.player(A.act, {}) : A.act === 'back' ? G.rival.player('dodge', { back: true }) : r[A.act](); }
      G.go = { dir: A.spin ? away + 1.4 + (i / 60) * 2.2 : away + (A.turn || 0), speed: A.sp, hold: true, face: null };
      const x = r.pos.x, z = r.pos.z, v = r.v; G.tick(1 / 60); const s = Math.hypot(r.pos.x - x, r.pos.z - z); if (s > (process.env.STEP || 9)) console.log('step', k, (i / 60).toFixed(2), r.mode, (s * 100).toFixed(0) + 'cm', 'v', v.toFixed(1), '->', r.v.toFixed(1), 'ahead', (((r.pos.x - x) * Math.sin(r.yaw) + (r.pos.z - z) * Math.cos(r.yaw)) * 100).toFixed(0)); if (s > jump[0]) jump = [s, 'side ' + k, 't ' + (i / 60).toFixed(2), r.mode];
      if (i % 3) continue; a.pose();
      for (const [w, S] of [['body', a.body], ['antler', a.horn]]) for (const v of S.uniq) { const d = C.carAt(S.p[v * 3], S.p[v * 3 + 1], S.p[v * 3 + 2]).d; if (d < W[w][0]) W[w] = [d, 'side ' + k, 't ' + (i / 60).toFixed(2), r.mode || '-', 'v ' + r.v.toFixed(1), [0, 1, 2].map(j => +S.p[v * 3 + j].toFixed(2)).join()]; } }
    stop.push(Math.hypot(r.pos.x, r.pos.z).toFixed(1)); }
  console.log(n.padEnd(7), 'body', (W.body[0] * 100).toFixed(1).padStart(6), 'antlers', (W.antler[0] * 100).toFixed(1).padStart(6), 'cm  hits', String(car.hits).padStart(2), ' biggest step', (jump[0] * 100).toFixed(0), 'cm', jump.slice(1).join(' '), '|', W.body.slice(1).join(' '), '|', W.antler.slice(1).join(' ')); }
