// node world-shade.mjs moods|walk [out.jpg: faded, full, six times the difference] (two runs, so that each stays short): the sharp shadows fade out under closed cloud, and the shadow map is then not drawn. Prints for every mood how
// strong the sun is against the sky, how much of the shadows is left, and what drawing the map costs; then closes the
// cloud in steps and compares each with the same moment under full shadows: what is taken away must be too faint to see.
import { game } from './serve.mjs'; import fs from 'fs';
const { p, end, errors } = await game({ width: 320, height: 200 });
await p.evaluate(() => { const G = __game; G.play(); G.pr = 1; G.size(); });
const r = await p.evaluate(async walk => {
  const G = __game, W = G.world, out = [], gl = G.renderer.getContext(), cv = document.querySelector('#view canvas'), o = Object.assign(document.createElement('canvas'), { width: 320, height: 200 }), g = o.getContext('2d', { willReadFrequently: true });
  let draws = 0; for (const f of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) { const was = gl[f]; gl[f] = function (...a) { draws++; return was.apply(this, a); }; }
  const shot = () => { G.render(); g.drawImage(cv, 0, 0, 320, 200); return g.getImageData(0, 0, 320, 200).data; }, U = W.u;
  G.me.rig.place(0, 0, 2.4); for (let k = 0; k < 10; k++) G.tick(1 / 60);
  if (!walk) for (const m of ['clear', 'golden', 'dusk', 'night', 'snow', 'rain', 'grey', 'storm']) { W.set(m, 0); G.tick(1 / 60); draws = 0; G.render(); const c = draws, sh = W.sun.shadow; const was = [sh.autoUpdate]; sh.autoUpdate = false; draws = 0; G.render(); const c0 = draws; sh.autoUpdate = was[0]; out.push(`${m.padEnd(7)} sun/sky ${(U.uSunC.value.g / U.uSkyC.value.g).toFixed(3)} shadows ${U.uShK.value.toFixed(2)} drawn ${sh.autoUpdate} calls ${c}, of them for shadows ${c - c0}`); }
  // from golden light into closed cloud: at every step the same moment with the shadows as they are and with all of them
  if (walk) { const steps = []; let one; for (const cloud of [.84, .87, .9, 1]) { W.set({ hour: 13, fog: .1, cloud, rain: 0, wind: .3, snow: 0 }, 0); G.tick(1 / 60); const sh = W.sun.shadow, k = U.uShK.value, a = shot().slice(); U.uShK.value = sh.intensity = 1; sh.autoUpdate = true; const b = shot(); let s = 0, mx = 0, n = 0; for (let j = 1; j < a.length; j += 4) { const e = Math.abs(a[j] - b[j]); s += e; n += e > 6; if (e > mx) mx = e; } if (cloud === .9) { one = [a, b]; } steps.push(`cloud ${cloud} left ${k.toFixed(2)}: ${(s / a.length * 4).toFixed(2)}, ${mx}, ${n} of 64000 pixels over 6`); }
  out.push('mean and largest difference to the picture with all shadows, 0..255', ...steps); const P = Object.assign(o, { width: 960, height: 200 }), D = g.createImageData(320, 200); [0, 1, 2].forEach(k => { for (let j = 0; j < D.data.length; j++) D.data[j] = j % 4 === 3 ? 255 : k < 2 ? one[k][j] : Math.abs(one[0][j] - one[1][j]) * 6; g.putImageData(D, k * 320, 0); }); } return [out, o.toDataURL('image/jpeg', .9)];
}, process.argv[2] === 'walk').catch(e => { console.log('FAILED', e.message.slice(0, 900)); return null; });
if (r) { console.log(r[0].join('\n')); if (process.argv[3]) fs.writeFileSync(process.argv[3], Buffer.from(r[1].split(',')[1], 'base64')); }
console.log('errors', errors.length, errors.slice(0, 2).join('\n').slice(0, 600)); await end(); process.exit(0);
