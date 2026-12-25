// What the season, needs, signs, controls and camera cost per frame, in microseconds (median and 95th of a hundred), without a picture.
//   LANE=game node --no-warnings --import ./sim-hook.mjs mycost.mjs [chapter/step …]
import { boot, seed } from './sim.mjs';
seed(3);
const G = await boot({ store: {} }),
  parts = [
    ['input', 'read'],
    ['needs', 'update'],
    ['story', 'update'],
    ['view', 'update'],
    ['hud', 'update'],
  ],
  took = {};
for (const [o, f] of parts) {
  const was = G[o][f];
  G[o][f] = function (...a) {
    const t = performance.now(),
      q = was.apply(this, a);
    (took[o] ??= []).push((performance.now() - t) * 1000);
    return q;
  };
}
const pick = (l, k) => l.sort((a, b) => a - b)[Math.floor(l.length * k)];
for (const at of process.argv.slice(2).length ? process.argv.slice(2) : ['voice/high', 'king/one', 'harem/hold', 'free']) {
  const [ch, step] = at.split('/');
  G.story.go(ch, step);
  for (let i = 0; i < 150; i++) G.tick(1 / 60);
  G.view.skip?.();
  for (const k in took) took[k].length = 0;
  G.input.bot = { dir: 0.5, speed: 3 };
  for (let i = 0; i < 600; i++) G.tick(1 / 60);
  G.input.bot = null;
  let sum = 0;
  const out = Object.entries(took).map(([k, l]) => ((sum += pick(l, 0.5)), `${k} ${pick(l, 0.5).toFixed(0)}/${pick(l, 0.95).toFixed(0)}`));
  console.log(at.padEnd(12), out.join('  '), ` together ${sum.toFixed(0)} us (median)`);
}
process.exit(0);
