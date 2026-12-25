// What the other animals cost a frame while nobody dangerous is about, part by part, in milliseconds of processor time.
//   node --no-warnings --import ./sim-hook.mjs wild-cost.mjs [seconds]
import { boot } from './sim.mjs';
const T = +(process.argv[2] || 20),
  G = await boot({ store: {} });
await G.guests();
G.playing = true;
const W = G.wild,
  ms = () => process.threadCpuUsage(),
  use = {},
  wrap = (o, k, name) => {
    const f = o[k];
    if (!f) return;
    use[name] = { n: 0, us: 0 };
    o[k] = (...a) => {
      const t = ms(),
        r = f.apply(o, a),
        e = ms();
      use[name].us += e.user - t.user + e.system - t.system;
      use[name].n++;
      return r;
    };
  };
for (const [n, p] of Object.entries({ wolves: W.wolves, bear: W.bear, deer: W.deer, bison: W.bison, small: W.small }))
  for (const k of ['update', 'finish', 'show']) if (p) wrap(p, k, `${n}.${k}`);
for (const k of ['update', 'finish', 'show']) wrap(W, k, 'all.' + k);
for (let i = 0; i < 60; i++) G.tick(1 / 60);
for (const k in use) use[k].n = use[k].us = 0;
const n = T * 60,
  t = ms();
for (let i = 0; i < n; i++) G.tick(1 / 60);
const e = ms();
console.log(
  'whole tick',
  ((e.user - t.user + e.system - t.system) / 1000 / n).toFixed(3),
  'ms;',
  'about:',
  W.all.filter(h => !h.away).length,
  'of',
  W.all.length,
  [...new Set(W.all.filter(h => !h.away).map(h => h.kind))].join(),
);
for (const k in use) if (use[k].n) console.log(k.padEnd(14), (use[k].us / 1000 / n).toFixed(3));
process.exit(0);
