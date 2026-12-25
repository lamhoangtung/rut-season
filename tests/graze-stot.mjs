// Stotting: do all four hooves leave and land together, do they stand still while they are down, does any joint snap?
//   node --no-warnings --import ./three-hook.mjs graze-stot.mjs [strip.jpg] [mesh file] [kind]
import fs from 'fs';
import { rig, seed, hills } from './rig.mjs';
import { load, Album } from './graze-draw.mjs';
const { makeStot } = await import('../game/js/stot.js');
const [, , out, file = '../game/assets/elk-mesh.js', kind = 'bull'] = process.argv,
  who = await load(file, kind),
  HZ = 240,
  S = 0.66,
  show = out && new Album(6, 300, 240);
for (const [name, ground, turn, v0] of [
  ['flat', () => 0, 0, 0],
  ['bends', () => 0, 1.1, 0],
  ['hills', hills, 0.4, 0],
  ['from a run', () => 0, 0, 8],
]) {
  if (process.env.ONLY && !name.startsWith(process.env.ONLY)) continue;
  seed(3);
  const r = rig({ meta: who.META, ground, style: { neck: 12 } }),
    st = makeStot(r, S),
    pq = r.Q.map(q => q.clone()),
    top = new Map(),
    was = r.legs.map(() => null),
    lands = [];
  let slide = 0,
    under = 0,
    lift = 0,
    n = 0,
    started = false,
    py = null,
    kink = 0;
  const local = (i, A) => (r.par[i] < 0 ? A[i].clone() : A[r.par[i]].clone().invert().multiply(A[i]));
  for (let i = 0; i < HZ * 6; i++) {
    const t = i / HZ,
      dir = turn ? turn * Math.sin(t * 1.4) : 0;
    if (t > 1.2 && !started) (started = st.go(5, 9.6)), started || 0;
    st.steer(dir, 9.6);
    r.update(1 / HZ, { dir, speed: started ? 9.6 : v0 });
    for (const e of r.events.splice(0)) if (e.type === 'step' && st.on) lands.push(t);
    const y = r.jumpY - ground(r.pos.x, r.pos.z);
    if (st.on) lift = Math.max(lift, y);
    r.legs.forEach((L, k) => {
      under = Math.max(under, ground(L.T.x, L.T.z) - L.T.y);
      if (!L.swing) {
        if (was[k]) slide = Math.max(slide, Math.hypot(L.T.x - was[k].x, L.T.z - was[k].z));
        else was[k] = L.T.clone();
      } else was[k] = null;
    });
    if (t > 0.4)
      for (let b = 1; b < 40; b++) {
        if (/lid|ear|tail/.test(r.names[b])) continue;
        const a = local(b, r.Q).angleTo(local(b, pq)) * HZ,
          o = top.get(r.names[b]);
        if (!o || a > o[0]) top.set(r.names[b], [a, t.toFixed(2)]);
        if (process.env.AT && Math.abs(t - process.env.AT) < 0.03 && r.names[b].startsWith('rad') && a > 30) {
          const L = r.legs.find(l => l.front && r.names[b].endsWith(l.side > 0 ? 'L' : 'R'));
          console.log(
            t.toFixed(3),
            r.names[b],
            a.toFixed(0),
            'swing',
            L?.swing,
            'over',
            L?.over.toFixed(3),
            'phase',
            r.stot?.phase,
            'y',
            (r.jumpY - ground(r.pos.x, r.pos.z)).toFixed(3),
            'beta',
            L?.beta.toFixed(2),
            'past',
            L?.past.toFixed(2),
          );
        }
      }
    const cy = r.P[r.ix.chest].y;
    if (py) kink = Math.max(kink, Math.abs(cy - py) * HZ);
    py = cy;
    r.Q.forEach((q, b) => pq[b].copy(q));
    if (show && name === 'flat' && t >= 1.2 && n < 24 && i % 14 === 0) {
      show.shot([{ who, rig: r }], { look: [r.pos.x, 0.95, r.pos.z + 0.2], dist: 6.2, yaw: 1.57, up: 0.2, clay: true });
      n++;
    }
  }
  // landings that belong together
  const g = [];
  for (const t of lands)
    if (g.length && t - g.at(-1)[0] < 0.2) g.at(-1).push(t);
    else g.push([t]);
  console.log(
    name.padEnd(11),
    'bounds',
    g.map(a => a.length + ' feet in ' + ((a.at(-1) - a[0]) * 1000).toFixed(0) + ' ms').join(', '),
    '| lift',
    (lift * S).toFixed(2),
    'm | slide',
    (slide * S * 100).toFixed(1),
    'cm | under',
    (under * S * 100).toFixed(1),
    'cm | chest up/down',
    kink.toFixed(1),
    'm/s | fastest',
    [...top]
      .sort((a, b) => b[1][0] - a[1][0])
      .slice(0, 4)
      .map(([k, o]) => k + ' ' + o[0].toFixed(0) + '@' + o[1])
      .join(' '),
  );
}
if (show) show.save(out);
