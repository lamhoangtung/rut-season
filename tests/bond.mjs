// The cow he has won, afterwards. He walks, stands, runs off, calls, lies down: is she there?
//   LANE=herd node --no-warnings --import ./herd-hook.mjs bond.mjs [cow] [seed] [sheet.png]
import { sim } from './herd-sim.mjs';
import { film } from './herd-film.mjs';
const [cow = 1, seed = 3, file = ''] = process.argv.slice(2),
  s = await sim({ seed: +seed, x: 2, z: 2 }),
  { G, go } = s,
  h = G.cows[+cow],
  me = G.me.rig,
  F = file && film(s, file, { cols: 5, w: 380, h: 260 }),
  gap = () => Math.hypot(h.e.rig.pos.x * h.s - me.pos.x, h.e.rig.pos.z * h.s - me.pos.z);
for (const o of [...G.all]) if (o !== h) G.herd.put(o, false);
go(0.3);
h.e.rig.place(3.5 / h.s, -1 / h.s, 0.3);
h.expecting = true;
G.court.join(h);
G.court.bond.tie(h);
const inp = { dir: null, speed: 0 };
let way = 0;
G.auto = () => {
  if (inp.speed) inp.dir = way;
  return inp;
};
// he lies down on purpose: only the flag, his body stays as it is
let bed = false;
Object.defineProperty(G.needs, 'lying', { get: () => bed, configurable: true });
const part = (name, secs, set, stop) => {
  inp.dir = null;
  inp.speed = 0;
  way = Math.atan2(-me.pos.x, -me.pos.z) + 0.5; // across the middle of the valley
  set?.();
  const d = [],
    steps = {};
  let shot = 0,
    t1 = secs;
  go(secs, t => {
    d.push(gap());
    const n = h.bond?.step || 'none';
    steps[n] = (steps[n] || 0) + G.dt;
    if (F && shot < 2 && t > (secs * (shot + 1)) / 2.4)
      shot++, F.shoot(G.pl, { dist: 8, y: 1, up: 0.35, fwd: -1, near: 14, label: name + ' ' + t.toFixed(0) + 's ' + n });
    if (stop?.()) return (t1 = t), true;
  });
  d.sort((a, b) => a - b);
  console.log(
    name.padEnd(10),
    t1.toFixed(1) + ' s',
    'distance min',
    d[0].toFixed(1),
    'half the time under',
    d[d.length >> 1].toFixed(1),
    'end',
    gap().toFixed(1),
    Object.entries(steps)
      .map(([k, v]) => k + ' ' + v.toFixed(0))
      .join(' '),
    'down',
    G.herd.mind.down(h),
  );
};
part('walks', 24, () => (inp.speed = 1.3));
part('stands', 22);
part('nuzzle', 24, () => (h.bond.next = -1));
part('runs off', 6, () => (inp.speed = 6.5));
part('gone', 6);
part(
  'calls',
  18,
  () => (me.stopAct?.(), me.bugle()),
  () => h.bond.step === 'called' && h.bond.n,
);
part(
  'lies',
  36,
  () => (bed = true),
  () => G.herd.mind.down(h),
);
part('beside him', 6);
part('gets up', 14, () => (bed = false));
F && F.save();
