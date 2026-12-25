// Fastest joints in everything an elk does on the spot, letting go included: LANE=… node --no-warnings --import ./three-hook.mjs snap-acts.mjs [case …]
// Same measure as snap.mjs (rad/s against the parent joint; more than 60 is a snap), plus the ears, tail and lids left out, and the skin's deepest point in the ground (cm).
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
import { rig, seed, flat, Skin } from './rig.mjs';
const { KINDS } = await import(pathToFileURL(gamePath('js/elk-kinds.js')).href);
let hz = 240;
const skin = new Skin('body', 7),
  W = { dir: null, speed: 0 },
  go = v => ({ dir: 0, speed: v }),
  slope = (a, b) => (x, z) => a * z + b * x,
  up = slope(0.21, 0),
  side = slope(0, 0.27);
const P = (x, y, z) => ({ x, y, z });
// [seconds, act | input | function | 'stop' | 'knock' | 'attack' | 'die', options] …
const C = {
  lie: [
    [0.5, 'lie'],
    [14, W],
  ],
  lieup: [
    [0.5, 'lie'],
    [12, W],
  ],
  lieside: [
    [0.5, 'lie'],
    [12, W],
  ],
  rise: [
    [0.5, 'lie'],
    [9, 'rise'],
    [15, W],
  ],
  risewalk: [
    [0.5, 'lie'],
    [9, go(1.6)],
    [14, W],
  ],
  riserun: [
    [0.5, 'lie'],
    [9, go(9)],
    [13, W],
  ],
  riseside: [
    [0.5, 'lie'],
    [9, go(1.6)],
    [14, W],
  ],
  lieknock: [
    [0.5, 'lie'],
    [9, 'knock'],
    [13, W],
  ],
  liedie: [
    [0.5, 'lie'],
    [9, 'die'],
    [13, W],
  ],
  die: [
    [1, 'die'],
    [5, W],
  ],
  liecut: [
    [0.5, 'lie'],
    [3.6, go(3)],
    [8, W],
  ],
  sleep: [
    [0.5, 'sleep'],
    [20, W],
  ],
  bugle: [
    [0.5, 'bugle'],
    [6, 'bugle', { long: 1.32, chuckles: 7 }],
    [14, W],
  ],
  bugles: [
    [0.5, 'bugle', { long: 0.62, chuckles: 1 }],
    [5, 'bugle', { tired: 1, long: 0.82, chuckles: 3 }],
    [11, W],
  ],
  graze: [
    [0.5, 'graze'],
    [12, W],
  ],
  grazecut: [
    [0.5, 'graze'],
    [6.2, go(7)],
    [9, W],
  ],
  browse: [
    [0.5, 'browse'],
    [9, W],
  ],
  drink: [
    [0.5, 'drink', { time: 4 }],
    [10, W],
  ],
  drinkcut: [
    [0.5, 'drink'],
    [4, go(6)],
    [7, W],
  ],
  neck: [
    [0.5, 'scratch', { part: 'neck' }],
    [6, 'scratch', { part: 'neck' }],
    [12, W],
  ],
  flank: [
    [0.5, 'scratch', { part: 'flank' }],
    [8, W],
  ],
  neckcut: [
    [0.5, 'scratch', { part: 'neck' }],
    [2.4, go(5)],
    [6, W],
  ],
  dung: [
    [0.5, 'dung'],
    [7, W],
  ],
  urinate: [
    [0.5, 'urinate'],
    [8, W],
  ],
  paw: [
    [0.5, 'paw'],
    [6, 'paw'],
    [11, W],
  ],
  pawcut: [
    [0.5, 'paw'],
    [1.7, 'attack'],
    [6, W],
  ],
  shake: [
    [0.5, 'shake'],
    [4, 'shake'],
    [8, W],
  ],
  rub: [
    [0.5, 'rub', { time: 5 }],
    [9, W],
  ],
  wallow: [
    [0.5, 'wallow'],
    [18, W],
  ],
  stretch: [
    [0.5, 'stretch'],
    [5, W],
  ],
  yawn: [
    [0.5, 'yawn'],
    [5, W],
  ],
  flehmen: [
    [0.5, 'flehmen'],
    [9, W],
  ],
  lick: [
    [0.5, 'lick', { flank: 1 }],
    [7, W],
  ],
  nurse: [
    [0.5, 'nurse', { x: 0.1, y: 0.9, z: 1.6 }],
    [7, W],
  ],
  lookback: [
    [0.5, 'lookback'],
    [5, W],
  ],
  sniff: [
    [0.5, 'sniff'],
    [5, W],
  ],
  nuzzle: [
    [0.5, 'nuzzle', { x: 0.4, y: 1, z: 1.65, time: 3 }],
    [6, W],
  ],
  // rarer turns: queued acts, points in the world, long spells, a cow, an animal put somewhere else (cow*: female, *60: at 60 Hz)
  pee: [
    [0.5, 'pee'],
    [8, W],
  ],
  queue: [
    [0.5, 'lie'],
    [2, 'lie'],
    [8, 'graze'],
    [22, W],
  ],
  rest: [
    [0.5, 'rest'],
    [14, W],
  ],
  long60: [
    [0.5, 'graze'],
    [70, W],
  ],
  drinklong60: [
    [0.5, 'drink', { at: P(0.2, 0.03, 1.7), time: 16 }],
    [30, W],
  ],
  rubat: [
    [0.5, 'rub', { at: P(0.9, 0, 2.6), yaw: 0.2, time: 6 }],
    [15, W],
  ],
  wallowat: [
    [0.5, 'wallow', { at: P(-0.5, 0, 1.8) }],
    [26, W],
  ],
  pawat: [
    [0.5, 'paw', { at: P(0.3, 0, 1.4) }],
    [8, W],
  ],
  sniffat: [
    [0.5, 'sniff', { at: P(0.5, 0.4, 1.7) }],
    [6, W],
  ],
  lickat: [
    [0.5, 'lick', { at: P(0.3, 1.1, 1.7), time: 3 }],
    [7, W],
  ],
  lickflank: [
    [0.5, 'lick', { flank: 1 }],
    [7, W],
  ],
  lookat: [
    [0.5, 'lookback', { at: P(2, 1, -4) }],
    [6, W],
  ],
  nurseat: [
    [0.5, 'nurse', { at: P(0.1, 0.9, 1.6), time: 5 }],
    [9, W],
  ],
  cowflank: [
    [0.5, 'scratch', { part: 'flank' }],
    [9, W],
  ],
  cowsleep60: [
    [0.5, 'lie', { sleep: true }],
    [80, W],
  ],
  cowrest60: [
    [0.5, 'lie', { quick: true }],
    [110, W],
  ],
  bullsleep60: [
    [0.5, 'sleep', { time: 12 }],
    [40, W],
  ],
  wake: [
    [0.5, 'lie', { quick: true, sleep: true }],
    [14, r => (r.alert = 1)],
    [18, go(8)],
    [23, W],
  ],
  flehmenat: [
    [0.5, 'flehmen', { at: P(0.3, 0.5, 1.7) }],
    [12, W],
  ],
  browseat: [
    [0.5, 'browse', { at: P(0.3, 1.9, 1.5), time: 8 }],
    [13, W],
  ],
  cowpee: [
    [0.5, 'urinate'],
    [8, W],
  ],
  scratch: [
    [0.5, 'scratch'],
    [8, 'scratch'],
    [16, W],
  ],
  nuzzleat: [
    [0.5, 'nuzzle', { at: P(1.4, 1, 2.6), time: 3 }],
    [9, W],
  ],
  bed: [
    [0.5, 'lie', { bed: 1 }],
    [15, W],
  ],
  bedup: [
    [0.5, 'lie', { bed: 1 }],
    [15, W],
  ],
  bedside: [
    [0.5, 'lie', { bed: 1 }],
    [15, W],
  ],
  bedcut: [
    [0.5, 'lie', { bed: 1 }],
    [2.4, go(1.6)],
    [5, W],
    [6, 'lie', { bed: 1 }],
    [10, go(9)],
    [13, W],
  ],
  buck: [
    [0.5, 'buck', { n: 2 }],
    [5, W],
  ],
  buckwalk: [
    [0.3, go(2)],
    [1.5, 'buck'],
    [5, W],
  ],
  buckknock: [
    [0.5, 'buck'],
    [1.1, 'knock'],
    [5, W],
  ],
  calfbuck: [
    [0.5, 'buck'],
    [4, 'buck', { n: 2 }],
    [8, W],
  ],
  calfborn: [
    [0.5, 'newborn'],
    [24, W],
  ],
  calfborncut: [
    [0.5, 'newborn'],
    [8, go(1)],
    [14, W],
  ],
  calflie: [
    [0.5, 'lie', { bed: 1 }],
    [16, go(1)],
    [20, W],
  ],
  calfgraze: [
    [0.5, 'graze'],
    [12, W],
  ],
  cowlie: [
    [0.5, 'lie', { bed: 1 }],
    [16, go(1.4)],
    [20, W],
  ],
  dungwalk: [
    [0.3, go(0.8)],
    [1.5, 'dung'],
    [8, W],
  ],
  still60: [[90, W]],
  plainfollow: [
    [0.6, go(1.4)],
    [3, go(4)],
    [6, W],
  ],
  plainlock: [
    [4, r => r.lock?.(true)],
    [7, r => r.lock?.(false)],
    [9, W],
  ],
  follow: [
    [0.5, 'follow'],
    [0.6, go(1.4)],
    [3, go(4)],
    [6, W],
  ],
  weak: [
    [0.4, r => (r.vigor = 0.15)],
    [0.5, 'weak'],
    [1, go(1)],
    [8, W],
  ],
  stagger: [
    [0.5, go(3)],
    [2, 'stagger'],
    [6, W],
  ],
  moved: [
    [0.5, 'lie'],
    [9, r => ((r.pos.x += 30), r.act('graze'))],
    [13, W],
  ],
  lock: [
    [0.5, 'graze'],
    [4, r => r.lock?.(true)],
    [7, r => r.lock?.(false)],
    [9, W],
  ],
  hit: [
    [0.5, 'attack'],
    [0.9, r => (r.hit = true)],
    [4, W],
  ],
  alert: [
    [0.5, 'graze'],
    [5, r => (r.alert = 1)],
    [9, W],
  ],
  voice: [
    [0.5, r => r.acts.bugle(r.acts.voice())],
    [7, r => ((r.s.pant = 1), r.acts.bugle(r.acts.voice()))],
    [13, W],
  ],
};
for (const [n, plan] of Object.entries(C)) {
  if (process.argv.length > 2 && !process.argv.includes(n)) continue;
  seed(+(process.env.SEED || 5));
  hz = /60$/.test(n) ? 60 : 240;
  const calf = /^calf/.test(n), // its skin is a mesh of its own: only its joints are looked at
    r = rig({ cow: /^cow/.test(n), ...(calf && { meta: KINDS.calf.meta }), ground: /up$/.test(n) ? up : /side$/.test(n) ? side : flat }),
    pq = r.Q.map(q => q.clone()),
    top = new Map(),
    a = pq[0].clone(),
    b = pq[0].clone(),
    rel = (i, A, o) => (r.par[i] < 0 ? o.copy(A[i]) : o.copy(A[r.par[i]]).invert().multiply(A[i]));
  let inp = W,
    k = 0,
    low = 9,
    lw = '',
    py = null,
    pv = 0,
    acc = 0,
    at = 0;
  for (let i = 0; i < plan[plan.length - 1][0] * hz; i++) {
    const t = i / hz;
    while (k < plan.length && t >= plan[k][0]) {
      const [, w, o] = plan[k++];
      if (typeof w === 'object') inp = w;
      else if (typeof w === 'function') w(r);
      else if (w === 'stop') r.stopAct();
      else if (w === 'knock') r.knock(0.4, -0.3, 0.7);
      else if (w === 'attack') r.attack(1);
      else if (w === 'die') r.die(0.7, 0.2);
      else r.act(w, { ...o });
    }
    r.update(1 / hz, inp);
    r.events.length = 0;
    if (t > 0.3)
      for (let j = 1; j < r.n; j++) {
        if (/lid|ear|tail|tongue|lip|nos|throat|mane|belly|tri|glu/.test(r.names[j])) continue;
        const v = rel(j, r.Q, a).angleTo(rel(j, pq, b)) * hz,
          o = top.get(r.names[j]);
        if (!o || v > o[0]) top.set(r.names[j], [v, t.toFixed(2), r.acts.name || r.mode || '-']);
      }
    for (const p of r.P) if (!(Math.abs(p.x + p.y + p.z) < 1e6)) throw Error(n + ': NaN at ' + t.toFixed(2));
    const y = r.P[r.ix.chest].y,
      vy = py == null ? 0 : (y - py) * hz;
    if (t > 0.3 && Math.abs(vy - pv) > acc) {
      acc = Math.abs(vy - pv);
      at = t;
    }
    py = y;
    pv = vy;
    r.Q.forEach((q, j) => pq[j].copy(q));
    if (!calf && i % (hz / 15) === 0 && t > 0.3) {
      const v = skin.world(r);
      for (let j = 0; j < skin.n; j++) {
        const h = v[j * 3 + 1] - r.ground(v[j * 3], v[j * 3 + 2]);
        if (h < low) {
          low = h;
          lw = skin.bone[j] + '@' + t.toFixed(1) + (r.acts.name || r.mode || '-');
        }
      }
    }
  }
  console.log(
    n.padEnd(10),
    [...top]
      .sort((x, y) => y[1][0] - x[1][0])
      .slice(0, 3)
      .map(([j, o]) => j + ' ' + o[0].toFixed(0) + '@' + o[1] + o[2])
      .join('  '),
    '| chest',
    acc.toFixed(2),
    '@' + at.toFixed(2),
    '| low',
    (low * 100).toFixed(1),
    lw,
  );
}
