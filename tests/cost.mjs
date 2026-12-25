// node --no-warnings --import ./fight-hook.mjs cost.mjs: milliseconds of JavaScript a frame for the fighting code, with the player and
// three bulls within reach of each other. The middle value counts: the mean is spoiled by whatever else the computer is doing.
import { arena, seed } from './arena.mjs';
seed(+(process.env.SEED || 5));
const G = arena({
    ground: 'hills',
    bulls: [
      [0.4, 3.4, 3.1, 0.94],
      [-2.6, 1.4, 1.9, 1],
      [2.4, 0.6, -1.7, 0.86],
    ].map(([x, z, yaw, scale]) => ({ x, z, yaw, scale })),
  }),
  t = { contact: 0, think: 0, pose: 0 },
  cpu = { contact: 0, think: 0, pose: 0 },
  all = [];
// time this thread really worked. It only moves on in steps, so single frames mean nothing, but the mean over a run is right on a busy box too
const work = () => ((c = process.threadCpuUsage?.() ?? { user: 0, system: 0 }) => (c.user + c.system) / 1000)();
const clock = (o, k, into) => {
  const f = o[k];
  o[k] = (...a) => {
    const t0 = performance.now(),
      c0 = work(),
      r = f.apply(o, a);
    t[into] += performance.now() - t0;
    if (n > 200) cpu[into] += work() - c0;
    return r;
  };
};
clock(G.rival, 'touch', 'contact');
clock(G.rival, 'wrestle', 'contact');
clock(G.solid, 'collide', 'contact');
clock(G.rival, 'fight', 'think');
clock(G.rival, 'mood', 'think');
clock(G.rival, 'steer', 'think');
for (const h of G.every) for (const k of ['steer', 'pose']) clock(h.e.rig.fight, k, 'pose');
let n = 0,
  near = 0;
G.after = () => {
  if (++n > 200) all.push([t.contact, t.think, t.pose, t.contact + t.think + t.pose]);
  t.contact = t.think = t.pose = 0;
  let d = 0;
  for (const h of G.bulls) d += Math.hypot(h.e.rig.pos.x * h.s - G.me.rig.pos.x, h.e.rig.pos.z * h.s - G.me.rig.pos.z);
  near += d / 3;
};
let next = 0;
G.run(25, s => {
  for (const h of G.every) h.hp = Math.max(h.hp, 80);
  for (const h of G.bulls) (h.mode = 'fight'), (h.anger = 1), (h.sore = 0);
  const o = G.bulls[Math.floor(s / 2) % 3].e.rig.pos;
  G.go = { dir: Math.atan2(o.x - G.me.rig.pos.x, o.z - G.me.rig.pos.z), speed: s % 3 < 1 ? 2.5 : 0.5, hold: false, face: null };
  if (s > next) (next = s + 1.1), G.rival.player('left', { side: 1 });
});
const at = (i, q) =>
  all
    .map(a => a[i])
    .sort((a, b) => a - b)
    [Math.floor(all.length * q)].toFixed(3);
for (const [i, k] of ['contact', 'think', 'pose', 'all'].entries())
  console.log(k.padEnd(8), 'middle', at(i, 0.5), ' best tenth', at(i, 0.1), ' nine in ten under', at(i, 0.9), 'ms');
console.log(
  'mean of processor time',
  Object.entries(cpu)
    .map(([k, v]) => k + ' ' + (v / all.length).toFixed(3))
    .join('  '),
  ' all',
  (Object.values(cpu).reduce((a, b) => a + b) / all.length).toFixed(3),
  'ms',
);
console.log('mean distance to the player', (near / n).toFixed(1), 'm,', all.length, 'frames');
