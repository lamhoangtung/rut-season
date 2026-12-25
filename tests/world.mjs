// A view name ending in ! is shown after somebody grazed the good patch bare and rubbed the first young tree.
// node world.mjs <out.jpg> <tile w> <tile h> <columns> <view[:mood]...>: the meadow from fixed places, in any hour and weather, as one sheet.
// TIER=phone uses the settings and pictures of phones. Prints draw calls, triangles and drawing time of every tile (the best of ROUNDS=).
import { game, save } from './serve.mjs';
const [, , out, w, h, cols, ...list] = process.argv, V = {
  // elk [x, z, yaw] or null, eye [x, metres above the ground, z], look at [x, metres above the ground there, z], angle
  idle: [[0, 0, 2.4], null], range: [null, [8, 1.9, 6], [-73, 7, -53], 50], range2: [null, [-12, 1.9, 12], [79, 8, -29], 50], east: [null, [6, 1.9, -12], [-10, 8, 87], 50], sun: [[4, 9, .94], [-1, 1.7, 3], [60, 5, 50], 46],
  pool: [null, [-22.5, 1.7, 10.5], [-36, -.3, 4], 50], stream: [null, [-31.5, 1.6, -22], [-27, .2, 6], 48], grove: [null, [-3, 1.8, -36], [-14, 2.2, -53], 50], road: [null, [30, 1.9, 12], [46, 1, -4], 46], floor: [null, [4, .75, 12], [7, .25, 17], 46],
  c1: [null, [-31.2, .95, 6.5], [-33.5, -.75, 5.2], 46], c4: [null, [-27, 1.3, 9], [-33, -.4, 5], 46], c20: [null, [-14, 3, 20], [-34, -.3, 2], 46], riffle: [null, [-30.5, 1.1, 25.5], [-29, -.2, 20], 50], wade: [[-32, 6.5, 2.2], [-27.5, 1.25, 9.6], [-32.2, .6, 6], 40], drink: [[-28.4, 5, -1.7], [-29.6, .75, 10.2], [-30.4, .5, 4.6], 40],
  lawn: [[-12, -9, -2.4], [-7.6, 1.05, -3.8], [-12, .75, -9], 46], lawn2: [null, [-21.5, 1.5, -41.5], [-30, .2, -48], 50],
  lawnfar: [null, [8, 1.7, 9], [-12, .4, -9], 40], mybed: [[-12.4, -45.2, -3], null], bednear: [null, [-12.7, 1.6, -45], [-14.6, 0, -47.2], 46], sward: [null, [-24.5, 1.3, -44], [-27, 0, -46], 46],  raven: [null, [0, 1, 0], [1, 0, 0], 34], magpie: [null, [0, 1, 0], [1, 0, 0], 34], raven2: [null, [0, 1, 0], [1, 0, 0], 8], magpie2: [null, [0, 1, 0], [1, 0, 0], 8], stand: [null, [-27.2, .5, -45.5], [-28.6, .1, -47], 26], 
  wallow: [null, [-23.5, 1.7, -2.5], [-27, 0, -6], 46], rub: [null, [-9.6, 1.6, -27], [-12, 1.2, -30], 46], bark: [null, [-10.4, 1.2, -28.4], [-12, 1, -30], 46], birds: [null, [0, 1, 0], [1, 0, 0], 40], fly: [null, [0, 1, 0], [1, 0, 0], 40], bed: [null, [-11.5, 1.8, -43.5], [-14.6, .2, -47.2], 50], trail: [null, [-14, 1.8, 22], [-20, .2, 8], 50], graze: [null, [-17.6, 2.3, 12.4], [-20.3, 0, 9.1], 50], high: [null, [-10, 16, 30], [-34, 0, 0], 50], aspen: [null, [-11, 1.8, 26], [-17, 3.5, 34], 55], log: [null, [-6.6, 1.1, 17.6], [-9, .3, 15], 46], open: [null, [30, 1.9, -20], [-20, 3, -60], 50]
};
const small = process.env.TIER === 'phone', { p, end, errors } = await game({ width: +w, height: +h }, small ? { hasTouch: true, isMobile: true } : {}), t0 = Date.now();
await p.evaluate(() => { const G = __game; G.play(); G.pr = 1; G.size(); for (const h of G.all) h.e.group.visible = false; });
const img = await p.evaluate(async ({ list, V, cols, w, h, rounds }) => {
  const G = __game, W = G.world, cv = document.querySelector('#view canvas'), o = Object.assign(document.createElement('canvas'), { width: w * cols, height: h * Math.ceil(list.length / cols) }), g = o.getContext('2d'), info = [];
  let mood = '';
  for (let i = 0; i < list.length; i++) {
    const [q, m = 'clear'] = list[i].split(':'), n = q.replace('!', ''), [elk, eye, to, fov] = V[n], r = G.me.rig;
    if (q.endsWith('!')) { for (let k = 0; k < 11; k++) for (const [x, z] of [[-20.5, 9], [-19.6, 8.2], [-21.3, 9.8], [-19.4, 9.6]]) W.eat(x, z, .09); for (let k = 0; k < 9; k++) W.rub(0, 1); }
    if (m !== mood) { mood = m; W.set?.(m, 0); }
    r.place(...(elk || [60, 60, 0])); G.view.yaw = r.yaw + Math.PI; for (let k = 0; k < (elk ? 30 : 2); k++) G.tick(1 / 60);
    G.me.group.visible = !!elk; for (const c of G.all) if (elk ? n !== 'idle' : 1) c.e.group.visible = false;
    if (n === 'birds' || n === 'fly') { const b = W.life.birds.filter(b => b.mode === 'feed').sort((a, b) => Math.hypot(a.p.x, a.p.z) - Math.hypot(b.p.x, b.p.z))[0]; if (n === 'fly') { r.place(b.p.x + 4, b.p.z + 3, -2); for (let k = 0; k < 75; k++) G.tick(1 / 60); } const p = b.p; eye[0] = p.x - 2.6; eye[2] = p.z - 1.4; eye[1] = n === 'fly' ? .9 : .55; to[0] = p.x; to[2] = p.z; to[1] = p.y - G.height(p.x, p.z) + .1; }
    // a bird in the air 10 m away, side-on and a little below eye height, wings at the top of the beat
    if (n === 'stand') { W.life.birds.filter(b => b.kind < 2).slice(0, 4).forEach((b, i) => { b.mode = 'feed'; b.open = 0; b.yaw = 1.2 + i * 1.7; b.ph = i < 2 ? 1.6 - b.i * .37 / .45 : 1.2 - b.i * .37 / .45; b.ph += 20 / .45; b.nod = i % 2 ? .7 : -.2; b.t = 1; b.p.set(-28.6 + (i % 2) * .6 - .3, 0, -47 + (i >> 1) * .7); }); W.life.update(1e-4, G.cam, [], W.sky.isMesh ? { now: W.now, dark: 0 } : W.sky); }
    if (/^(raven|magpie)/.test(n)) { const b = W.life.birds.find(b => b.kind === (n.startsWith('raven') ? 0 : 1)), y = G.height(4, 4) + 2.6; for (const o of W.life.birds) if (o !== b && o.mode === 'fly') o.p.set(40, y, 40); Object.assign(b, { mode: 'fly', t: 2, yaw: -.9, ph: n.startsWith('raven') ? .07 : .05, open: 1, roll: .25 }); b.to.set(4 - 40, y, 4 + 30); b.p.set(4, y, 4); b.v.set(-6, 0, 4.7); W.life.update(1e-4, G.cam, [], W.sky.isMesh ? { now: W.now, dark: 0 } : W.sky); eye[0] = 4 + 6.4; eye[1] = 1.7; eye[2] = 4 + 7.7; to[0] = 4; to[2] = 4; to[1] = y - G.height(4, 4); }
    if (eye) { const c = G.cam; c.position.set(eye[0], G.height(eye[0], eye[2]) + eye[1], eye[2]); c.lookAt(to[0], G.height(to[0], to[2]) * (Math.hypot(to[0], to[2]) < 76 ? 1 : 0) + to[1], to[2]); c.fov = fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); W.update(1e-3, c, elk ? r.pos : c.position, G.herd.treads()); W.cull(c); }
    const gl = G.renderer.getContext(), px = new Uint8Array(4), ms = []; for (let k = 0; k < rounds; k++) { const t = performance.now(); G.render(); WebGL2RenderingContext.prototype.bindFramebuffer.call(gl, gl.READ_FRAMEBUFFER, null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); ms.push(performance.now() - t); } const R = G.renderer.info.render; info.push(`${list[i]} calls ${R.calls} tris ${R.triangles} ${Math.round(Math.min(...ms))} ms`); g.drawImage(cv, (i % cols) * w, Math.floor(i / cols) * h, w, h);
  }
  return [o.toDataURL('image/jpeg', .92), info];
}, { list, V, cols: +cols, w: +w, h: +h, rounds: +process.env.ROUNDS || 1 }).catch(e => { console.log('FAILED', e.message.slice(0, 1500)); return null; });
if (img) { save(out, img[0]); console.log(img[1].join('\n')); } console.log('errors', errors.length, 'seconds', ((Date.now() - t0) / 1000).toFixed(1)); await end();
