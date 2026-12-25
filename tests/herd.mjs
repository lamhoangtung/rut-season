// LANE=herd node --no-warnings --import ./herd-hook.mjs herd.mjs [minutes=5] [seed=3] [verbose]: a stretch of an ordinary day.
// Do they keep their distance, get stuck, spin, dither, stand in rocks; and how do they spend their time?
import { sim } from './herd-sim.mjs';
const [, , mins = 5, seed = 3, loud] = process.argv,
  { G, go, cost, log } = await sim({ seed: +seed, x: -2, z: -2 }),
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  wrap = a => a - 6.283185 * Math.round(a / 6.283185),
  S = new Map(),
  note = [];
const all = G.all.slice();
for (const h of all)
  S.set(h, {
    yaw: h.e.rig.yaw,
    still: 0,
    turn: 0,
    flips: [],
    w0: 0,
    spin: 0,
    dither: 0,
    stuck: 0,
    rev: 0,
    path: [],
    walk: 0,
    lie: 0,
    graze: 0,
    up: 0,
    drink: 0,
    stand: 0,
    run: 0,
    inside: 0,
    wet: 0,
    dist: 0,
    x: X(h),
    z: Z(h),
  });
let close = 9,
  closeN = 0,
  pairs = 0,
  spread = [];
const nav = G.herd.nav,
  t0 = performance.now(),
  phases = {};
let frame = 0;
go(+mins * 60, t => {
  frame++;
  for (const h of all) {
    const s = S.get(h),
      r = h.e.rig,
      x = X(h),
      z = Z(h),
      lying = G.herd.mind.down(h) || h.mind.doing === 'lie',
      name = h.name || (h.bull ? 'bull' : 'cow') + all.indexOf(h);
    if (h.dead) continue;
    s.dist += Math.hypot(x - s.x, z - s.z);
    s.x = x;
    s.z = z;
    if (lying) s.lie++;
    else if (r.v > 3) s.run++;
    else if (r.v > 0.25 && !h.graze) s.walk++;
    else if (h.mind.doing === 'drink') s.drink++;
    else if (h.graze || r.graze > 0.5) s.graze++;
    else if (h.heed > 0.3) s.up++;
    else s.stand++;
    // turning on the spot
    const dy = wrap(r.yaw - s.yaw);
    s.yaw = r.yaw;
    if (Math.hypot(r.v, r.u) < 0.3) s.turn += Math.abs(dy);
    else s.turn = Math.max(0, s.turn - 0.02);
    s.turn *= 0.9985;
    if (s.turn > 3.6) {
      s.spin++;
      s.turn = 0;
      note.push(`${t.toFixed(0)}s ${name} spins (${h.mode}/${h.mind.doing})`);
    }
    // left, right, left …
    if (Math.abs(r.w) > 0.22 && Math.sign(r.w) !== s.w0) {
      s.w0 = Math.sign(r.w);
      s.flips.push(t);
      while (s.flips[0] < t - 4) s.flips.shift();
      if (s.flips.length > 4) {
        s.dither++;
        s.flips.length = 0;
        note.push(`${t.toFixed(0)}s ${name} dithers (${h.mode}/${h.mind.doing}/${h.group?.phase}) at ${x.toFixed(0)},${z.toFixed(0)}`);
      }
    }
    if (frame % 30 === 0) {
      s.path.push([x, z, h.wish > 0.3 && !r.mode, r.yaw]);
      if (s.path.length > 12) s.path.shift();
      const p = s.path;
      if (p.length === 12 && p.slice(4).every(q => q[2]) && Math.hypot(p[11][0] - p[4][0], p[11][1] - p[4][1]) < 0.35) {
        s.stuck++;
        p.length = 0;
        note.push(`${t.toFixed(0)}s ${name} stuck (${h.mode}/${h.mind.doing}/${h.group?.phase}) at ${x.toFixed(1)},${z.toFixed(1)}`);
      }
      // walked a metre one way and straight back
      if (p.length === 12) {
        const a = [p[5][0] - p[0][0], p[5][1] - p[0][1]],
          b = [p[11][0] - p[6][0], p[11][1] - p[6][1]],
          la = Math.hypot(...a),
          lb = Math.hypot(...b);
        if (la > 0.8 && lb > 0.8 && (a[0] * b[0] + a[1] * b[1]) / la / lb < -0.8) {
          s.rev++;
          p.length = 0;
          note.push(`${t.toFixed(0)}s ${name} turns back (${h.mode}/${h.mind.doing}/${h.group?.phase}) at ${x.toFixed(0)},${z.toFixed(0)}`);
        }
      }
    }
    if (G.world.solids.some(o => Math.hypot(o.x - x, o.z - z) < o.r) || G.car.probe(x, z, 0)) s.inside++;
    if (nav.wet(x, z)) s.wet++;
  }
  if (frame % 15 === 0) {
    let far = 0;
    const cows = G.cows.filter(h => !h.dead);
    for (let i = 0; i < all.length; i++)
      for (let j = 0; j < i; j++) {
        const a = all[i],
          b = all[j];
        if (a.with || b.with || a.dead || b.dead || a.mind.pal === b || b.mind.pal === a) continue;
        const d = Math.hypot(X(a) - X(b), Z(a) - Z(b));
        pairs++;
        if (d < 1.5) closeN++;
        if (d < close) close = d;
      }
    for (const h of cows) far = Math.max(far, Math.hypot(X(h) - h.group?.cx, Z(h) - h.group?.cz) || 0);
    spread.push(far);
    const g = [...G.herd.mind.groups.values()][0];
    if (g) phases[g.phase] = (phases[g.phase] || 0) + 0.25;
  }
});
const pc = x => ((100 * x) / frame).toFixed(0).padStart(3);
console.log('animal   lie graze drink walk  run   up stand | metres wet s | spin dither back stuck inside');
for (const h of all) {
  const s = S.get(h);
  console.log(
    (h.bull ? 'bull' : 'cow ') + all.indexOf(h),
    ' ',
    pc(s.lie),
    pc(s.graze),
    ' ',
    pc(s.drink),
    pc(s.walk),
    ' ',
    pc(s.run),
    ' ',
    pc(s.up),
    ' ',
    pc(s.stand),
    '|',
    s.dist.toFixed(0).padStart(5),
    (s.wet / 60).toFixed(0).padStart(5),
    '|',
    s.spin,
    '    ',
    s.dither,
    '   ',
    s.rev,
    '  ',
    s.stuck,
    '   ',
    s.inside,
  );
}
spread.sort((a, b) => a - b);
console.log(
  'phases',
  JSON.stringify(phases),
  'closest pair',
  close.toFixed(2),
  'm; under 1.5 m',
  ((100 * closeN) / pairs).toFixed(2) + '%',
  'furthest from the middle: median',
  spread[spread.length >> 1]?.toFixed(1),
  'p95',
  spread[(spread.length * 0.95) | 0]?.toFixed(1),
);
console.log(
  'cost per animal',
  ((1000 * cost.think) / cost.n).toFixed(0),
  'us of think with the rig; wall',
  ((performance.now() - t0) / 1000).toFixed(0),
  's; events',
  log.length,
);
if (loud) console.log(note.join('\n'));
else console.log(note.length, 'remarks', note.slice(0, 12).join(' | '));
