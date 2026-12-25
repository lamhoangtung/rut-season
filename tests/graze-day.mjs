// The whole game with everybody in it, without pictures: herd, wolves, bear, cars, deer, bison and the small ones. The player strolls,
// runs, calls and walks up to animals. Does a deer or a bison walk through anybody, get stuck, slide or snap; what do they do all day?
//   node --no-warnings --import ./sim-hook.mjs graze-day.mjs [seconds] [seed] [hz]        three seeds of 200 s side by side are ten minutes
//   WATCH=63.2,64 tells step by step what everybody close to the player does between these two seconds
import { boot, seed } from './sim.mjs';
const [seconds = 200, SEED = 1, hz = 30] = process.argv.slice(2).map(Number),
  dt = 1 / hz;
seed(SEED);
const G = await boot();
console.info = () => {};
await G.guests();
G.play();
const W = G.wild,
  mine = [...(W.deer?.all || []), ...(W.bison?.all || [])],
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  st = new Map(mine.map(h => [h, { phases: {}, stuck: 0, slide: 0, top: [0, ''], legs: [], x: X(h), z: Z(h), wish: 0, blind: 0, here: 0 }])),
  // two circles a body: chest and haunch
  body = h =>
    [0.42, -0.42].map(u => [X(h) + Math.sin(h.e.rig.yaw) * u * h.s, Z(h) + Math.cos(h.e.rig.yaw) * u * h.s, (h.kind?.startsWith('bison') ? 0.27 : 0.2) * h.s]),
  local = (r, i) => (r.par[i] < 0 ? r.Q[i].clone() : r.Q[r.par[i]].clone().invert().multiply(r.Q[i])),
  events = {},
  tiny = {},
  cost = { frame: [], wild: [] };
let spent = 0,
  near = [9, ''],
  overlap = 0,
  nan = 0,
  plan = 0,
  goal = [0, 0, 0],
  T = 0;
for (const f of ['update', 'finish']) {
  const was = W[f];
  W[f] = d => {
    const t = performance.now();
    was.call(W, d);
    spent += performance.now() - t;
  };
}
const doing = b => `${b.mode || ''} ${b.e.rig.mode === 'act' ? b.e.rig.acts.name : b.e.rig.mode || ''} ${(b.e.rig.v * b.s).toFixed(1)} m/s`.trim();
const next = m =>
  [...G.every, ...W.all]
    .filter(b => b !== m && b.e?.rig && !b.away && Math.hypot(X(b) - X(m), Z(b) - Z(m)) < 4.5)
    .map(b => `${b.look || b.kind || (b.me ? 'player' : 'elk')} ${Math.hypot(X(b) - X(m), Z(b) - Z(m)).toFixed(2)} m (${doing(b)})`)
    .join(', ') || 'nobody near';
// who parts them, and by how much in one go
const shoves = [];
for (const [o, f] of [
  [G.solid, 'collide'],
  [G.contacts, 'solve'],
]) {
  const was = o[f];
  o[f] = (h, ...a) => {
    const at = mine.map(m => [X(m), Z(m)]),
      r = was.call(o, h, ...a);
    mine.forEach((m, i) => {
      const d = Math.hypot(X(m) - at[i][0], Z(m) - at[i][1]);
      if (d > (m.kind.startsWith('bison') ? 0.02 : 0.04))
        shoves.push([
          d,
          `${f} for ${h.look || h.kind || (h.me ? 'player' : 'elk')} moves ${m.look} (${doing(m)}) by ${(d * 100).toFixed(0)} cm at ${T.toFixed(2)} s, ${m.e.group.visible && m.near < 30 ? 'SEEN' : 'unseen'}, woke ${(G.time - (m.woke ?? -9)).toFixed(2)} s ago, ${next(m)}`,
        ]);
    });
    return r;
  };
}
const fire = G.fire;
if (fire)
  G.fire = (n, ...a) => {
    events[n] = (events[n] || 0) + 1;
    return fire.call(G, n, ...a);
  };
const WATCH = (process.env.WATCH || '9e9,9e9').split(',').map(Number);
const t0 = performance.now();
for (let i = 0; i < seconds * hz && performance.now() - t0 < 540000; i++) {
  T = i * dt;
  if (T > plan) {
    plan = T + 6 + Math.random() * 14;
    const all = [...mine, ...(W.small?.tiny || [])].filter(h => !h.away && h.mode !== 'gone'),
      h = all[(Math.random() * all.length) | 0],
      p = h?.e ? [X(h), Z(h)] : h?.pos ? [h.pos.x, h.pos.z] : null,
      a = Math.random() * 6.28;
    goal = p && Math.random() < 0.55 ? [...p, Math.random() < 0.3 ? 9 : 1.6] : [Math.cos(a) * 40, Math.sin(a) * 40, Math.random() < 0.25 ? 9 : 1.7];
    if (Math.random() < 0.15) G.me.rig.bugle();
  }
  const me = G.me.rig.pos,
    d = Math.hypot(goal[0] - me.x, goal[1] - me.z);
  G.auto = G.input.bot = d < 4 ? { dir: null, speed: 0 } : { dir: Math.atan2(goal[0] - me.x, goal[1] - me.z), speed: goal[2] };
  // the camera follows him, so animals come into view and drop out of it as they do in the game
  spent = 0;
  const t1 = performance.now();
  G.tick(dt);
  cost.frame.push(performance.now() - t1);
  cost.wild.push(spent);
  if (T >= WATCH[0] && T <= WATCH[1])
    for (const h of [...G.every, ...W.all]) {
      const r = h.e?.rig;
      if (!r?.legs || h.away || Math.hypot(X(h) - G.me.rig.pos.x, Z(h) - G.me.rig.pos.z) > 6) continue;
      const root = r.P[r.ix.hips],
        chest = r.P[r.ix.chest];
      console.log(
        T.toFixed(2),
        (h.look || h.kind || (h.me ? 'player' : 'elk')).padEnd(20),
        `${h.mode || ''}/${r.mode || ''}/${r.mode === 'act' ? r.acts.name : ''}${r.down ? ' down' : ''}${h.dead ? ' dead' : ''}`.padEnd(20),
        `x ${X(h).toFixed(2)} z ${Z(h).toFixed(2)} yaw ${r.yaw.toFixed(2)} v ${(r.v * h.s).toFixed(2)} hips ${(root.x * h.s).toFixed(2)} ${(root.y * h.s).toFixed(2)} ${(root.z * h.s).toFixed(2)} chest ${(chest.x * h.s).toFixed(2)} ${(chest.y * h.s).toFixed(2)} ${(chest.z * h.s).toFixed(2)} bump ${(h.bump || 0).toFixed(2)}`,
      );
    }
  for (const c of W.small?.tiny || []) if (c.mode !== 'gone') (tiny[c.kind] ??= {})[c.mode] = (tiny[c.kind][c.mode] || 0) + dt;
  for (const h of mine) {
    const q = st.get(h),
      r = h.e.rig;
    if (!Number.isFinite(X(h) + Z(h) + r.yaw)) nan++;
    if (h.away || h.dead) continue;
    q.here += dt;
    const what = r.stot ? 'stot' : h.mode === 'graze' ? r.acts.name || 'graze' : h.mode;
    q.phases[what] = (q.phases[what] || 0) + dt;
    if (h.skip) continue;
    // wants to go but does not get anywhere
    if (h.wish > 0.5 && !r.mode && h.way?.go >= 1) {
      q.wish += h.dt;
      if (q.wish > 4) {
        if (Math.hypot(X(h) - q.x, Z(h) - q.z) < 0.35) q.stuck += q.wish;
        (q.wish = 0), (q.x = X(h)), (q.z = Z(h));
      }
    } else (q.wish = 0), (q.x = X(h)), (q.z = Z(h));
    // nobody sees it: only a point on the map
    if (h.unseen || G.time - (h.woke ?? -9) < 0.1) {
      if (h.unseen) q.blind += h.dt;
      q.pl = null;
      q.legs.length = 0;
      continue;
    }
    r.legs.forEach((L, k) => {
      const w = q.legs[k];
      if (L.swing || r.air || L.hold) q.legs[k] = null;
      else if (w) {
        const e = Math.hypot(L.T.x - w[0], L.T.z - w[1]) * h.s;
        if (e > q.slide + 0.005)
          q.how = `${L.n?.z > 0 ? 'fore' : 'hind'} at ${T.toFixed(2)} s, ${((e - (w[2] || 0)) * 100).toFixed(0)} cm in one step, ${r.stot ? 'stot' : r.mode || h.mode}${r.down ? ' down' : ''}, ${r.v.toFixed(1)} m/s, ${h.near.toFixed(0)} m off, woke ${(G.time - (h.woke ?? 0)).toFixed(1)} s ago, bump ${(h.bump || 0).toFixed(1)}, ${next(h)}`;
        w[2] = e;
        q.slide = Math.max(q.slide, e);
      } else q.legs[k] = [L.T.x, L.T.z];
    });
    const step = Math.max(h.dt * h.pace, 1 / 60);
    q.pl ??= [];
    if (T > 1)
      for (let b = 1; b < Math.min(40, r.Q.length); b++) {
        if (/lid|ear|tail|tong|lip|nos|jaw/.test(r.names[b])) continue;
        const l = local(r, b),
          v = q.pl[b] ? l.angleTo(q.pl[b]) / step : 0;
        if (v > q.top[0]) q.top = [v, `${r.names[b]} at ${T.toFixed(1)} s, ${r.stot ? 'stot' : r.mode || h.mode}, ${h.near.toFixed(0)} m off`];
        q.pl[b] = l;
      }
  }
  if (i % 3) continue;
  const all = [...G.every, ...W.all].filter(h => h.e?.rig?.legs && !h.away && !h.dead);
  for (const a of mine) {
    if (a.away || a.dead || a.unseen) continue;
    for (const b of all) {
      if (a === b || Math.hypot(X(a) - X(b), Z(a) - Z(b)) > 3.4) continue;
      for (const p of body(a))
        for (const q of body(b)) {
          const g = Math.hypot(p[0] - q[0], p[1] - q[1]) - p[2] - q[2];
          if (g < near[0]) near = [g, `${a.kind} (${a.mode}) and ${b.me ? 'player' : b.kind || (b.bull ? 'bull' : 'cow')} at ${T.toFixed(1)} s`];
          if (g < 0) overlap++;
        }
    }
  }
}
const mid = (a, k) => a.sort((x, y) => x - y)[Math.floor(a.length * k)].toFixed(2),
  tidy = o =>
    Object.entries(o)
      .sort((a, b) => b[1] - a[1])
      .map(([k, v]) => `${k} ${v.toFixed(0)}`)
      .join(', ');
console.log(`seed ${SEED}: ${T.toFixed(0)} s played, NaN ${nan}`);
for (const [h, q] of st)
  console.log(
    `${(h.look || h.kind).padEnd(22)} here ${q.here.toFixed(0)} s, as a point ${q.blind.toFixed(0)} s, stuck ${q.stuck.toFixed(0)} s, slide ${(q.slide * 100).toFixed(1)} cm${q.how ? ` (${q.how})` : ''}, fastest ${q.top[0].toFixed(0)} rad/s (${q.top[1]}) | ${tidy(q.phases)}`,
  );
for (const k in tiny) console.log(k.padEnd(22), tidy(tiny[k]));
console.log(`closest bodies ${(near[0] * 100).toFixed(1)} cm: ${near[1]}; overlaps in ${overlap} samples`);
const plain = shoves.filter(q => q[1].includes('SEEN'));
console.log(`parted by more than 4 cm (bison 2 cm) in one step ${shoves.length} times, ${plain.length} of them in sight`);
for (const [, t] of plain.sort((a, b) => b[0] - a[0]).slice(0, +(process.env.SHOVES || 8))) console.log('  ', t);
console.log('events', JSON.stringify(events));
console.log(
  `wild a frame: median ${mid(cost.wild, 0.5)} ms, 95% ${mid(cost.wild, 0.95)}; whole tick: median ${mid(cost.frame, 0.5)}, 95% ${mid(cost.frame, 0.95)} (busy machine)`,
);
process.exit(0);
