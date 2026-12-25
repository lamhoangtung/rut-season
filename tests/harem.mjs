// Holding a harem without a browser: three cows are his, two bulls would like them. What happens when he herds, stands by, or is elsewhere?
//   LANE=herd node --no-warnings --import ./herd-hook.mjs harem.mjs <herd|stand|gone|court> [seed] [seconds] [v]
import { sim } from './herd-sim.mjs';
const [how = 'herd', seed = 3, secs = 240, verbose] = process.argv.slice(2),
  s = await sim({ seed: +seed, x: 12, z: 6 }),
  { G, go, log } = s,
  C = G.court,
  me = G.me.rig,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
  clamp = (x, a, b) => Math.min(b, Math.max(a, x)),
  gap = (h, x, z) => Math.hypot(X(h) - x, Z(h) - z);
go(1);
if (how === 'gather') {
  // one cow is his, three stand about on their own, as after the storm
  const at = [
    [-14, 24],
    [26, -16],
    [22, 34],
  ];
  G.cows.forEach((h, i) => {
    h.expecting = true;
    if (!i) return C.join(h);
    if (i > 3) return G.herd.put(h, false);
    Object.assign(h, { lord: null, doubt: 0.75, courted: false });
    h.e.rig.place(at[i - 1][0] / h.s, at[i - 1][1] / h.s, 1);
    h.home.set(at[i - 1][0], 0, at[i - 1][1]);
  });
  for (const b of G.bulls) G.herd.put(b, false);
} else
  G.cows.slice(0, 3).forEach(h => {
    h.expecting = true;
    C.join(h);
  });
const inp = { dir: null, speed: 0 },
  walk = (x, z, v, stop = 1) => {
    const d = Math.hypot(x - me.pos.x, z - me.pos.z);
    if (d < stop) return (inp.dir = null), (inp.speed = 0), d;
    const a = Math.atan2(x - me.pos.x, z - me.pos.z);
    inp.dir = me.yaw + clamp(wrap(a - me.yaw), -0.7, 0.7);
    inp.speed = v;
    return d;
  };
let doing = '',
  herdT = 0,
  busyT = 0;
G.auto = () => {
  inp.dir = null;
  inp.speed = 0;
  if (how === 'gone') return walk(-30, -20, 1.6, 3), inp;
  const H = C.home;
  if (how === 'stand') return walk(H.x, H.z, 1.3, 6), inp;
  // a thief first: run at him. Then the cow furthest gone: round her, then at her with a low head
  const thief = G.bulls.find(b => !b.dead && b.sat && /slip|cut/.test(b.sat.step)),
    stray =
      C.harem.filter(h => h.drift).sort((a, b) => b.doubt - a.doubt)[0] || G.cows.find(h => h.expecting && !h.away && h.lord !== G.pl && gap(h, H.x, H.z) < 60);
  doing = '';
  if (thief && gap(thief, H.x, H.z) < 45) {
    doing = 'thief';
    busyT += G.dt;
    walk(X(thief), Z(thief), gap(thief, me.pos.x, me.pos.z) > 14 ? 5 : 2.6, 4);
    return inp;
  }
  if (stray) {
    doing = 'herd';
    busyT += G.dt;
    herdT += G.dt;
    const hx = H.x - X(stray),
      hz = H.z - Z(stray),
      l = Math.hypot(hx, hz) || 1,
      ox = X(stray) - (hx / l) * 4.5,
      oz = Z(stray) - (hz / l) * 4.5,
      behind = ((me.pos.x - X(stray)) * hx + (me.pos.z - Z(stray)) * hz) / l < -2;
    if (behind || l < 4) walk(X(stray), Z(stray), 1.7, 2.6);
    else {
      // not straight through her: a curve
      const side = Math.sign((me.pos.x - X(stray)) * hz - (me.pos.z - Z(stray)) * hx) || 1,
        near = gap(stray, me.pos.x, me.pos.z) < 8,
        kx = near ? (hz / l) * side * 6 : 0,
        kz = near ? (-hx / l) * side * 6 : 0;
      walk(ox + kx, oz + kz, gap(stray, me.pos.x, me.pos.z) > 13 ? 3.6 : 2.2, 1);
    }
    return inp;
  }
  if (how === 'court' && !C.suit) {
    const n = G.cows.find(h => !h.expecting && !h.dead);
    if (n) walk(X(n), Z(n), 1.2, 6);
    return inp;
  }
  walk(H.x, H.z, 1.2, 7);
  return inp;
};
let drifts = 0,
  tries = 0,
  dist = 0,
  pos = 0;
const was = new Map(),
  size = [];
let n = 0;
go(+secs, () => {
  for (const h of C.harem) {
    const d = !!h.drift;
    if (d && !was.get(h)) {
      drifts++;
      if (verbose) console.log(G.time.toFixed(0), 'drift', G.cows.indexOf(h), 'd', gap(h, me.pos.x, me.pos.z).toFixed(0), 'to', h.drift.to ? 'bull' : '-');
    }
    if (!d && was.get(h) && verbose) console.log(G.time.toFixed(0), 'back', G.cows.indexOf(h));
    was.set(h, d);
  }
  for (const b of G.bulls) {
    const t = b.sat && /slip|cut/.test(b.sat.step);
    if (t && !was.get(b)) {
      tries++;
      if (verbose) console.log(G.time.toFixed(0), 'thief', G.bulls.indexOf(b));
    }
    if (!t && was.get(b) && verbose) console.log(G.time.toFixed(0), 'thief gone', b.sat?.step);
    was.set(b, t);
  }
  if (n++ % 60 === 0) size.push(C.harem.length);
  if (verbose === 'vv' && n % 600 === 0)
    console.log(
      G.time.toFixed(0),
      doing,
      C.harem.map(h => h.doubt.toFixed(2)).join(' '),
      G.bulls.map(b => b.sat?.step + ' ' + b.sat?.next.toFixed(0) + ' ' + gap(b, C.home.x, C.home.z).toFixed(0)).join(' | '),
    );
});
const ev = log.filter(l => /cowleave|cowjoin/.test(l[1])).map(l => l[0].toFixed(0) + (l[1] === 'cowleave' ? (l[2].to ? ' stolen' : ' left') : ' joined'));
console.log(
  how.padEnd(5),
  'seed',
  seed,
  'kept',
  C.harem.length,
  'mean',
  (size.reduce((a, b) => a + b, 0) / size.length).toFixed(2),
  'drifts',
  drifts,
  'thief tries',
  tries,
  'herding',
  ((100 * herdT) / secs).toFixed(0) + '%',
  'busy',
  ((100 * busyT) / secs).toFixed(0) + '%',
  '|',
  ev.slice(3).join(', '),
);
if (verbose)
  console.log(
    log
      .filter(l => l[1] === 'note')
      .map(l => l[0].toFixed(0) + ' ' + l[2])
      .join('\n'),
  );
