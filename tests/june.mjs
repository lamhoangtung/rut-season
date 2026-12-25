// Next June without a browser: five calves for so many seconds. How they spend it, whether anybody gets stuck, spins or overlaps,
// and pictures of what they do.
//   LANE=herd node --no-warnings --import ./herd-hook.mjs june.mjs [seconds] [seed] [sheet.png] [idle|walk]
import { sim } from './herd-sim.mjs';
import { film } from './herd-film.mjs';
const [secs = 120, seed = 3, file = '', how = 'idle'] = process.argv.slice(2),
  s = await sim({ seed: +seed, x: 0, z: 0 }),
  { G, go } = s,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
go(0.5);
const J = G.court.june(5),
  K = G.court.calves,
  F = file && film(s, file, { cols: 5, w: 420, h: 300 }),
  me = G.me.rig,
  time = {},
  odd = { spin: 0, near: 9, jump: 0, stuck: 0, far: 0, dither: 0 },
  shot = {},
  P = new Map();
G.auto = () => {
  if (how !== 'walk' || G.time % 40 < 18) return { dir: null, speed: 0 };
  const a = Math.atan2(J.x - me.pos.x, J.z - me.pos.z) + 1.35;
  return { dir: me.yaw + Math.max(-0.5, Math.min(0.5, wrap(a - me.yaw))), speed: 1.3 };
};
let f = 0;
const snap = (h, name, o) => {
  if (!F || (shot[name] = shot[name] || 0) >= 3 || G.time - (shot[name + 't'] ?? -9) < (o.gap || 1.1)) return;
  shot[name]++;
  shot[name + 't'] = G.time;
  F.shoot(h, { dist: 4.2, y: 0.6, up: 0.35, near: 7, label: name + ' ' + G.time.toFixed(0) + 's', ...o });
};
go(+secs, () => {
  if (f++ % 6) return;
  for (const h of K.list) {
    const r = h.e.rig,
      g = K.game(),
      n = h.k.state === 'game' ? 'play ' + g?.kind : h.k.state,
      p = P.get(h) || { x: X(h), z: Z(h), yaw: r.yaw, turn: 0, go: 0, still: 0, sign: 0, flips: [] };
    time[n] = (time[n] || 0) + 0.1;
    const dy = wrap(r.yaw - p.yaw),
      mv = Math.hypot(X(h) - p.x, Z(h) - p.z);
    p.turn = p.turn * 0.95 + dy;
    p.go = p.go * 0.95 + mv;
    if (Math.abs(p.turn) > 4 && p.go < 0.5) odd.spin++, (p.turn = 0);
    if (Math.abs(dy) > 0.03 && Math.sign(dy) !== p.sign && r.v < 2) p.flips.push(G.time), (p.sign = Math.sign(dy));
    while (p.flips.length && G.time - p.flips[0] > 2) p.flips.shift();
    if (p.flips.length > 4) odd.dither++, (p.flips.length = 0);
    p.still = h.wish > 0.4 && mv < 0.01 ? p.still + 0.1 : 0;
    if (p.still > 2.5)
      odd.stuck++, (p.still = 0), console.log('stuck', G.time.toFixed(1), n, 'mode', r.mode, 'v', r.v.toFixed(2), 'jam', h.jam?.toFixed(2), 'speed', h.wish);
    if (r.air) (odd.jump += 0.1), (odd.apex = Math.max(odd.apex || 0, r.jumpY * h.s));
    Object.assign(p, { x: X(h), z: Z(h), yaw: r.yaw });
    P.set(h, p);
    odd.far = Math.max(odd.far, Math.hypot(X(h) - X(h.mother), Z(h) - Z(h.mother)));
    for (const o of G.every)
      if (o !== h && o !== h.with) {
        const d = Math.hypot(X(h) - X(o), Z(h) - Z(o));
        if (d < odd.near) (odd.near = d), (odd.who = n + ' / ' + (o.me ? 'him' : o.k ? 'calf ' + o.k.state : 'cow'));
      }
    if (h.k.state === 'nurse' && h.with) snap(h.mother, 'nurse', { yaw: h.k.side * 1.3, dist: 4, y: 0.75, gap: 4 });
    if (n === 'play butt' && g.step === 1) snap(h, 'butt', { dist: 3.2, fwd: 0.5, y: 0.45, gap: 2 });
    if (n === 'play tag' && h === g.who[0]) snap(h, 'tag', { dist: 5.5, gap: 0.9 });
    if (n === 'play race' && h === g.who[0]) snap(h, 'race', { dist: 7.5, gap: 1.2, fwd: -1 });
    if (r.air && r.jumpY > 0.25) snap(h, 'jump', { dist: 3.6 });
    if (n === 'curious') snap(h, 'curious', { dist: 4.6, gap: 4, fwd: 1 });
    if (n === 'meet') snap(h, 'meet', { dist: 4, fwd: 0.8, y: 0.9, gap: 2.2 });
    if (n === 'tail') snap(h, 'tail', { dist: 5, fwd: 0.8, y: 0.8, gap: 3 });
    if (n === 'flat' && r.v < 0.05 && h.k.t < 14) snap(h, 'flat', { dist: 3.2, gap: 6 });
    if (n === 'by' && h.k.near) snap(h.mother, 'by', { yaw: h.k.side * 1.2, dist: 4.6, y: 0.75, gap: 9 });
  }
});
const all = Object.values(time).reduce((a, b) => a + b, 0);
console.log('calves', K.list.length, 'scale', K.list.map(h => h.s.toFixed(2)).join(' '));
console.log(
  Object.entries(time)
    .sort((a, b) => b[1] - a[1])
    .map(([k, v]) => k + ' ' + ((100 * v) / all).toFixed(0) + '%')
    .join('  '),
);
console.log(
  JSON.stringify(odd),
  'think+tick per frame ms',
  (s.cost.tick / s.cost.k).toFixed(2),
  'per animal us',
  ((1000 * s.cost.think) / s.cost.n).toFixed(0),
);
console.log(
  s.log
    .filter(l => /note|calf|june/.test(l[1]))
    .map(l => l[0] + ' ' + l[1] + ' ' + (typeof l[2] === 'string' ? l[2] : ''))
    .join('\n'),
);
if (F) F.save();
