// The meadow with elk, deer, bison and small animals, without pictures: does anybody walk through anybody, get stuck, slide or snap,
// what do they do all day, and what does it cost? A wolf comes by every few minutes, and the player runs, walks and calls.
// The whole game with real wolves and cars: graze-day.mjs.
//   node --no-warnings --import ./herd-hook.mjs graze-sim.mjs [minutes] [seed] [who: deer,bison,small] [hz]
import { sim } from './herd-sim.mjs';
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null }); // no pictures here
const [, , MIN = '2', SEED = '3', WHO = 'deer', HZ = '30'] = process.argv,
  MAKE = { deer: 'makeDeer', bison: 'makeBison', small: 'makeSmall' },
  parts = {},
  foes = [];
let spent = 0;
const s = await sim({
  seed: +SEED,
  hz: +HZ,
  bones: false,
  also: {
    wild: async (G, load) => {
      G.world.now = { hour: 18.2, snow: 0 };
      G.wild = { all: [], foes: () => foes, calm() {} };
      for (const k of WHO.split(',')) {
        const p = (parts[k] = (await load(`js/${k}.js`))[MAKE[k]](G));
        await p.ready;
      }
      G.wild.all = Object.values(parts).flatMap(p => p.all);
    },
  },
});
const { G } = s,
  wild = G.wild.all.filter(h => h.e?.rig),
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  wolf = { kind: 'wolf', s: 1, away: true, e: { rig: { pos: { x: 0, y: 0, z: 0 }, v: 0, yaw: 0 } } };
foes.push(wolf);
const st = new Map(
    wild.map(h => [
      h,
      {
        phases: {},
        stuck: 0,
        worst: 0,
        slide: 0,
        legs: h.e.rig.legs?.map(() => null),
        pq: h.e.rig.Q?.map(q => q.clone()),
        top: [0, ''],
        x: X(h),
        z: Z(h),
        wish: 0,
        way: 0,
        moved: 0,
        dive: 0,
      },
    ]),
  ),
  apart = [],
  costs = [];
let near = [9, ''],
  overlap = 0,
  T = 0;
const wolfAt = (x, z, v) => ((wolf.e.rig.pos.x = x), (wolf.e.rig.pos.z = z), (wolf.e.rig.v = v));
const part = [0.2, 0.55, -0.42];
void part;
// two circles a body: chest and haunch
const body = h =>
  [0.42, -0.42].map(u => [X(h) + Math.sin(h.e.rig.yaw) * u * h.s, Z(h) + Math.cos(h.e.rig.yaw) * u * h.s, (h.kind?.startsWith('bison') ? 0.27 : 0.2) * h.s]);
const local = (r, i) => (r.par[i] < 0 ? r.Q[i].clone() : r.Q[r.par[i]].clone().invert().multiply(r.Q[i]));
let plan = 0,
  goal = [0, 0];
G.auto = () => {
  // the player strolls about, sometimes runs, sometimes towards the deer
  if (T > plan) {
    plan = T + 6 + Math.random() * 14;
    const h = wild[(Math.random() * wild.length) | 0],
      a = Math.random() * 6.28;
    goal =
      Math.random() < 0.5 && h
        ? [X(h), Z(h), Math.random() < 0.3 ? 9 : 1.6]
        : [Math.cos(a) * 40, Math.sin(a) * 40, Math.random() < 0.25 ? 9 : Math.random() < 0.4 ? 0 : 1.7];
    if (Math.random() < 0.15) G.me.rig.bugle();
  }
  const p = G.me.rig.pos,
    d = Math.hypot(goal[0] - p.x, goal[1] - p.z);
  return d < 4 ? { dir: null, speed: 0 } : { dir: Math.atan2(goal[0] - p.x, goal[1] - p.z), speed: goal[2] };
};
const say = process.env.TALK;
// the same order as in the game: the wild ones move with the herd, then contacts are solved, then the bones follow
const wrestle = G.rival.wrestle;
G.rival.wrestle = dt => {
  const t0 = performance.now();
  for (const p of Object.values(parts)) p.update(dt);
  spent += performance.now() - t0;
  wrestle(dt);
};
for (let i = 0, n = Math.round(+MIN * 60 * +HZ); i < n; i++) {
  T = i / +HZ;
  // the wolf: from 60 s on, every 150 s, it trots up to the deer and away again
  const c = (T - 40) % 150,
    d0 = parts.deer?.all[0] || wild[0];
  if (T > 40 && c < 32 && d0) {
    if (c < 0.05 || wolf.away) wolf.a = Math.random() * 6.28;
    wolf.away = false;
    const u = c < 20 ? 66 - 2.6 * c : 14 + 5 * (c - 20);
    if (c < 0.05 || !wolf.c || c < 1 / +HZ) wolf.c = [X(d0), Z(d0)];
    wolfAt(wolf.c[0] + Math.sin(wolf.a) * u, wolf.c[1] + Math.cos(wolf.a) * u, 2.6);
  } else wolf.away = true;
  spent = 0;
  G.tick(1 / +HZ);
  const t0 = performance.now();
  for (const p of Object.values(parts)) p.finish?.(G.dt);
  costs.push(spent + performance.now() - t0);
  for (const h of wild) {
    const q = st.get(h),
      r = h.e.rig;
    if (h.away || h.dead || !r.legs) continue;
    q.phases[r.stot ? 'stot' : h.mode === 'graze' ? parts.deer?.band.phase || h.doing || 'graze' : h.mode] =
      (q.phases[r.stot ? 'stot' : h.mode === 'graze' ? parts.deer?.band.phase || h.doing || 'graze' : h.mode] || 0) + 1 / +HZ;
    if (h.skip) continue;
    const dt = h.dt * h.pace;
    // wants to go but does not get anywhere
    const want = h.wish > 0.5 && !r.mode && h.way?.go >= 1;
    if (want) {
      q.wish += h.dt;
      if (q.wish > 4) {
        const m = Math.hypot(X(h) - q.x, Z(h) - q.z);
        if (m < 0.35) {
          q.stuck += q.wish;
          if (say) console.log(T.toFixed(1), 'stuck', h.kind, h.mode, X(h).toFixed(1), Z(h).toFixed(1), 'way', h.way?.p?.at(-1), h.jam?.toFixed(2));
        }
        q.wish = 0;
        (q.x = X(h)), (q.z = Z(h));
      }
    } else (q.wish = 0), (q.x = X(h)), (q.z = Z(h));
    // nobody sees it: it is only a point on the map, there is nothing to measure until it takes shape again
    if (h.unseen) {
      q.blind = (q.blind || 0) + h.dt;
      q.was = r.v * h.s * h.pace;
      q.pl = null;
      q.legs.fill(null);
      continue;
    }
    if (q.was != null) {
      if (q.was > 1) q.woke = (q.woke || 0) + 1;
      q.was = null;
    }
    r.legs.forEach((L, k) => {
      if (!L.swing && !r.air && !L.hold) {
        const w = q.legs[k];
        if (w) {
          const e = Math.hypot(L.T.x - w[0], L.T.z - w[1]) * h.s;
          if (e > q.slide) q.slide = e;
        } else q.legs[k] = [L.T.x, L.T.z];
      } else q.legs[k] = null;
    });
    if (T > 1)
      for (let b = 1; b < Math.min(40, r.Q.length); b++) {
        if (/lid|ear|tail|tong|lip|nos|jaw/.test(r.names[b])) continue;
        const l = local(r, b),
          w = q.pl?.[b],
          v = w ? l.angleTo(w) / Math.max(dt, 1 / 60) : 0;
        if (v > q.top[0]) q.top = [v, r.names[b] + '@' + T.toFixed(1) + ' ' + (r.stot ? 'stot' : r.mode || h.mode)];
        (q.pl ??= [])[b] = l;
      }
  }
  if (i % 3 === 0) {
    const L = [...G.every, ...wild].filter(h => !h.away && !h.dead);
    for (const a of wild) {
      if (a.away || a.dead || a.unseen || !a.e.rig.legs) continue;
      for (const b of L) {
        if (a === b || Math.hypot(X(a) - X(b), Z(a) - Z(b)) > 3.4) continue;
        for (const p of body(a))
          for (const q of body(b)) {
            const g = Math.hypot(p[0] - q[0], p[1] - q[1]) - p[2] - q[2];
            if (g < near[0]) near = [g, `${a.kind} and ${b.me ? 'player' : b.kind || (b.bull ? 'bull' : 'cow')} at ${T.toFixed(1)} s`];
            if (g < 0) overlap++;
          }
      }
    }
  }
  if (say && i % (+HZ * 10) === 0)
    console.log(
      T.toFixed(0).padStart(4),
      parts.deer ? parts.deer.band.phase + ' alarm ' + parts.deer.band.alarm.toFixed(1) : '',
      wild
        .map(
          h =>
            `${h.kind}:${h.mode}${h.e.rig.mode ? '/' + (h.e.rig.acts?.name || h.e.rig.mode) : ''}(${X(h).toFixed(0)},${Z(h).toFixed(0)})v${(h.e.rig.v * h.s * h.pace).toFixed(1)}`,
        )
        .join(' '),
    );
}
for (const [h, q] of st)
  if (q.legs)
    console.log(
      (h.look || h.kind).padEnd(15),
      'stuck',
      q.stuck.toFixed(0) + ' s',
      '| slide',
      (q.slide * 100).toFixed(1),
      'cm | fastest',
      q.top[0].toFixed(0),
      'rad/s',
      q.top[1],
      '| unseen',
      (q.blind || 0).toFixed(0) + ' s, appeared running',
      q.woke || 0,
      '|',
      Object.entries(q.phases)
        .map(([k, v]) => k + ' ' + v.toFixed(0))
        .join(' '),
    );
costs.sort((a, b) => a - b);
const count = {};
for (const [, n] of s.log) if (/spook|stamp|down|startle|charge|warn|burst|whistle|wallow|pounce/.test(n)) count[n] = (count[n] || 0) + 1;
console.log(`closest bodies ${(near[0] * 100).toFixed(1)} cm: ${near[1]}; overlaps in ${overlap} samples`);
console.log(
  'events',
  JSON.stringify(count),
  '| sounds',
  JSON.stringify(Object.fromEntries(Object.entries(s.count).filter(([k]) => /deer|bison|squirrel|grouse|fox/i.test(k)))),
);
console.log(
  `cost of a frame at ${HZ} Hz: median ${costs[costs.length >> 1].toFixed(2)} ms, 95% ${costs[(costs.length * 0.95) | 0].toFixed(2)}, worst ${costs.at(-1).toFixed(1)} (busy machine)`,
);
