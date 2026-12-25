// node --no-warnings --import ./three-hook.mjs gait.mjs [speed ...]: what the gait really does, in numbers one can compare with film
import { rig, run, seed } from './rig.mjs';
const D = 180 / Math.PI, pp = a => (Math.max(...a) - Math.min(...a)), f1 = (x, n = 1) => x.toFixed(n);
for (const v of process.argv[2] ? process.argv.slice(2).map(Number) : [.6, 1.2, 1.7, 2.3, 3, 4.6, 6, 8, 10.8]) {
  seed(3); const r = rig(); run(r, 6, { dir: 0, speed: v });
  const o = { y: [], p: [], roll: [], x: [], nod: [], wy: [], cy: [], over: 0 }, clr = [0, 0, 0, 0], K = [0, 0, 0, 0], E = [0, 0, 0, 0], sw = [0, 0, 0, 0], td = [[], [], [], []], past = [0, 0, 0, 0], hoof = [0, 0, 0, 0]; let N = 0, was = r.legs.map(l => l.swing), minDown = 4, air = 0; const w = r.ix.chest, h = r.ix.hips;
  run(r, 6, { dir: 0, speed: v }, t => {
    N++; const B = r.gait; o.y.push(B.y * 100); o.p.push(B.p * D); o.roll.push(B.l * D); o.x.push(B.x * 100); o.nod.push(B.nod); o.wy.push(r.P[w].y * 100); o.cy.push(r.P[h].y * 100); let dn = 0;
    r.legs.forEach((L, i) => { if (L.swing) { sw[i]++; clr[i] = Math.max(clr[i], L.T.y); K[i] = Math.max(K[i], L.k); E[i] = Math.max(E[i], L.e); hoof[i] = Math.max(hoof[i], L.beta); } else { dn++; past[i] = Math.min(past[i], L.past); o.over = Math.max(o.over, L.over); } if (was[i] && !L.swing) td[i].push(t); was[i] = L.swing; }); minDown = Math.min(minDown, dn); if (!dn) air++;
  }, 240);
  const T = (td[0].at(-1) - td[0][0]) / (td[0].length - 1), ph = td.map((a, i) => { const x = a.filter(t => t > td[0][1]).slice(0, 5).map(t => { const b = td[0].filter(q => q <= t + 1e-6).at(-1); return (t - b) / T; }); return x.reduce((p, q) => p + q, 0) / x.length; });
  console.log(`v ${v} ${r.gait.kind.padEnd(5)} stride ${f1(T, 3)}s  land ${ph.map(x => f1(x, 2)).join(' ')}  duty ${sw.map(x => f1(1 - x / N, 2)).join(' ')}  feet down ≥${minDown} air ${f1(air / N * 100, 0)}%`);
  console.log(`     clear ${clr.map(x => f1(x * 100, 0)).join('/')}cm  elbow/stifle ${E.map(x => f1(x * D, 0)).join('/')}°  knee/hock ${K.map(x => f1(x * D, 0)).join('/')}°  hoof ${hoof.map(x => f1(x * D, 0)).join('/')}°  fetlock ${past.map(x => f1(x * D, 0)).join('/')}°  over ${f1(o.over * 100)}cm drop ${f1((r.s.drop || 0) * 100)}`);
  console.log(`     trunk heave ${f1(pp(o.y))}cm mean ${f1(o.y.reduce((a, b) => a + b) / N)}  pitch ${f1(pp(o.p))}° mean ${f1(o.p.reduce((a, b) => a + b) / N)}  roll ${f1(pp(o.roll))}°  sway ${f1(pp(o.x))}cm  nod ${f1(pp(o.nod))}° mean ${f1(o.nod.reduce((a, b) => a + b) / N)}  withers ${f1(pp(o.wy))}cm croup ${f1(pp(o.cy))}cm`);
}
