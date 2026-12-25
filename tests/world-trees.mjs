// node --no-warnings --import ./sim-hook.mjs world-trees.mjs: are all trees where a tree may stand, is every trunk that can be reached solid,
// can everybody still walk, and how much do they stand in groups? Prints the smallest distances.
import { boot, seed } from './sim.mjs';
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
seed(7);
const G = await boot(),
  W = G.world,
  L = await import(pathToFileURL(gamePath('js/land.js')).href),
  { roadX, creekX, creekHalf, trailDist, BEDS, WALLOW, LIMIT } = L;
G.play?.();
const near = W.trees.filter(t => t.near),
  far = W.trees.filter(t => !t.near),
  min = (l, f) => {
    let b = null;
    for (const t of l) {
      const d = f(t);
      if (!b || d < b[0]) b = [d, t];
    }
    return `${b[0].toFixed(2)} at ${b[1].x.toFixed(1)}, ${b[1].z.toFixed(1)}`;
  };
const MD = L.MEADOWS;
console.log(
  'trees',
  W.trees.length,
  'near',
  near.length,
  'limit',
  LIMIT,
  'solids',
  W.solids.length,
  'of them trees',
  W.solids.filter(s => s.tree).length,
  'rubs',
  W.rubs.map(o => [o.x, o.z].join(',')).join(' '),
);
for (const [n, l] of [
  ['near', near],
  ['far', far],
])
  console.log(
    n,
    '| road',
    min(l, t => Math.abs(t.x - roadX(t.z))),
    '| creek',
    min(l, t => Math.abs(t.x - creekX(t.z)) - creekHalf(t.z)),
    '| trail',
    min(l, t => trailDist(t.x, t.z)),
    '| bed',
    min(l, t => Math.min(...BEDS.map(b => Math.hypot(b.x - t.x, b.z - t.z) - b.r))),
    '| lawn',
    min(l, t => Math.min(...MD.map(b => Math.hypot(b.x - t.x, b.z - t.z) - b.r))),
    '| wallow',
    min(l, t => Math.hypot(WALLOW.x - t.x, WALLOW.z - t.z)),
    '| middle',
    min(l, t => Math.hypot(t.x, t.z)),
  );
let off = 0;
for (const t of near) {
  const s = W.solids.find(s => s.tree === t);
  if (!s || s.x !== t.x || s.z !== t.z || Math.abs(s.r - (0.05 + t.h * 0.012)) > 1e-9) off++;
}
console.log('near trees without a matching solid', off);
const nn = far.map(t => Math.min(...far.filter(o => o !== t).map(o => Math.hypot(o.x - t.x, o.z - t.z)))),
  m = nn.reduce((a, b) => a + b) / nn.length,
  sd = Math.sqrt(nn.reduce((a, b) => a + (b - m) ** 2, 0) / nn.length);
console.log(
  'to the next tree',
  m.toFixed(2),
  'm, spread',
  (sd / m).toFixed(2),
  'kinds',
  [0, 1, 2, 3, 4, 5, 6].map(k => far.filter(t => t.kind === k).length).join(' '),
);
let stuck = 0;
const nav = G.herd?.nav;
if (nav?.wall) for (const h of G.all) if (nav.wall(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s)) stuck++;
console.log('animals inside a wall', stuck);
process.exit(0);
