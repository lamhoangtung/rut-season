// node --no-warnings --import ./fight-hook.mjs clash.mjs [scene...]: how deep do two elk ever get into each other?
// The real skin and antlers of every animal are measured against each other while they fight, brush past and fall. Centimetres.
//   skin  = skin inside skin        flesh = antler inside flesh (stray = when no blow landed in the last 0.3 s)        horn = antler inside antler
// LANE=fight measures the working copy, any other lane the last good state. V=1 prints where the worst one was, I=0..2 only one of the three grounds, FRAMES=1.1,1.5 every frame in between.
import { arena, seed } from './arena.mjs';
import { Animal, measure } from './depth.mjs';
const PI = Math.PI,
  still = () => ({ dir: null, speed: 0 }),
  W = { scale: [1, 0.94, 0.8], ground: ['flat', 'slope', 'hills'] };
const park = G => {
  for (const h of G.all) if (!G.drive.has(h)) G.drive.set(h, still);
};
const wild = G => {
  for (const h of G.bulls) {
    G.drive.delete(h);
    h.mode = 'fight';
    h.anger = 1;
    h.cd = 0;
  }
};
const hit = (yaw, d, how = 'attack', cow = false, T = 1.9) => (s, g) => {
  const G = arena({ ground: g, me: { yaw: 0 }, [cow ? 'cows' : 'bulls']: [{ x: 0.1, z: d, yaw, scale: cow ? Math.min(s, 0.91) : s }] });
  park(G);
  return [G, T, t => t > 0.25 && !G.did && (G.did = true) && G.rival.player(how)];
};
const S = {
  headon: hit(PI, 4.6),
  side: hit(PI / 2, 4.4),
  behind: hit(0.05, 4.8),
  left: hit(PI / 2, 2.5, 'left'),
  right: hit(-PI / 2, 2.5, 'right'),
  close: hit(PI * 0.8, 2.3),
  cowside: hit(PI / 2, 4.2, 'attack', true),
  cowface: hit(PI, 4.2, 'attack', true),
  clash(s, g) {
    const G = arena({ ground: g, bulls: [{ x: 0.2, z: 9, yaw: PI, scale: s }] }),
      b = G.bulls[0];
    wild(G);
    b.cd = 0.1;
    return [G, 2.6, t => t > 0.2 && !G.did && (G.did = true) && (G.rival.player(), b.e.rig.attack(), (b.e.rig.charge = b.e.rig.aim = true))];
  },
  lock(s, g) {
    const G = arena({ ground: g, bulls: [{ x: 0, z: 5, yaw: PI, scale: s }] }),
      b = G.bulls[0];
    wild(G);
    let n = 0;
    return [
      G,
      11,
      t => {
        G.pl.hp = b.hp = 100;
        G.pl.stam = b.stam = 1;
        if (!G.rival.lock && !G.me.rig.mode && !b.e.rig.mode) {
          b.mode = 'fight';
          G.rival.player();
          b.e.rig.attack();
          b.e.rig.charge = b.e.rig.aim = true;
        }
        const a = G.me.rig.yaw + Math.sin(t * 1.3) * 1.2;
        G.go = { dir: a, speed: 1.7, hold: Math.sin(t * 2) > 0, face: null };
        if (G.rival.lock && t * 2 > n) (n = Math.ceil(t * 2) + (n % 3 === 0 ? 1 : 0)), G.rival.player();
      },
      3,
    ];
  },
  broadside(s, g) {
    const G = arena({ ground: g, me: { yaw: 0 }, bulls: [{ x: 0.95, z: 0.1, yaw: 0.1, scale: s }], cows: [{ x: -1, z: -0.4, yaw: PI - 0.1, scale: 0.84 }] });
    G.drive.set(G.bulls[0], () => ({ dir: -0.5 * Math.sin(G.time * 0.9), speed: 1.2 }));
    G.drive.set(G.cows[0], () => ({ dir: PI + 0.5 * Math.sin(G.time * 0.7), speed: 0.6 }));
    return [G, 5, t => (G.go = { dir: 0.6 * Math.sin(t * 1.1), speed: 1.2, hold: false, face: null }), 2];
  },
  herdwalk(s, g) {
    const G = arena({ ground: g, me: { yaw: 0 }, cows: [[0.3, 3.4, 1.4], [-0.9, 5.4, 0.3], [0.8, 7, 2.6], [-0.2, 9, 4.4]].map(([x, z, yaw], i) => ({ x, z, yaw, scale: [0.84, 0.91, 0.8, 0.87][i] })) });
    park(G);
    return [G, 6, () => (G.go = { dir: 0, speed: 1.75, hold: false, face: null }), 2];
  },
  herdrun(s, g) {
    const G = arena({ ground: g, me: { yaw: 0, z: -9 }, bulls: [{ x: -0.6, z: 8, yaw: 2.2, scale: s }], cows: [[0.3, 3.4, 1.4], [-0.9, 5.4, 0.3], [0.8, 7, 2.6]].map(([x, z, yaw], i) => ({ x, z, yaw, scale: [0.84, 0.91, 0.8][i] })) });
    park(G);
    return [G, 3.6, () => (G.go = { dir: 0, speed: 10.8, hold: false, face: null })];
  },
  ...Object.fromEntries(
    [['bodywalk', 1.7, 4.5, 0.4], ['bodytrot', 4.6, 3, 1.2], ['bodyrun', 10.5, 2.4, 0.2]].map(([n, v, T, yaw]) => [
      n,
      (s, g) => {
        const G = arena({ ground: g, me: { yaw: 0, z: v > 9 ? -9 : v > 3 ? -5 : -1 }, bulls: [{ x: 0.2, z: 3, yaw: PI / 2 + yaw, scale: s }] }),
          b = G.bulls[0];
        b.e.rig.die(0.6, 0.6);
        b.dead = true;
        b.hp = 0;
        for (let i = 0; i < 240; i++) b.e.pose(1 / 60, still());
        return [G, T, () => (G.go = { dir: 0, speed: v, hold: false, face: null }), 2];
      },
    ]),
  ),
  three(s, g) {
    const G = arena({ ground: g, bulls: [{ x: 0.5, z: 6, yaw: PI, scale: s }, { x: -4.5, z: -3, yaw: 0.8, scale: 0.9 }] });
    wild(G);
    let n = 0;
    return [
      G,
      12,
      t => {
        for (const h of G.every) h.hp = Math.max(h.hp, 60);
        for (const h of G.bulls) if (h.mode !== 'fight') (h.mode = 'fight'), (h.sore = 0);
        const o = G.bulls[Math.floor(t / 3) % 2],
          r = o.e.rig;
        G.go = { dir: Math.atan2(r.pos.x * o.s - G.me.rig.pos.x, r.pos.z * o.s - G.me.rig.pos.z), speed: t % 4 < 1.5 ? 3 : 0.8, hold: false, face: null };
        if (t > n * 0.9) (n++, G.rival.player());
      },
      3,
    ];
  },
};
const more = await import('./clash-more.mjs').catch(() => null);
if (more && process.env.LANE === 'fight') Object.assign(S, more.scenes({ arena, hit, park, wild, still }));
const only = process.argv.slice(2),
  pad = (x, n) => String(x).padEnd(n);
if (!only.length || only.includes('head')) console.log(pad('scene', 11), pad('skin', 7), pad('flesh', 7), pad('stray', 7), pad('horn', 7), 'share of close frames with skin > 1 cm / antler > 2 cm');
for (const [n, f] of Object.entries(S)) {
  if (only.length && !only.includes(n)) continue;
  const w = {},
    t0 = performance.now();
  let stray = 0,
    hits = 0,
    where = null;
  for (let i = 0; i < 3; i++) {
    if (process.env.I && +process.env.I !== i) continue;
    seed(+(process.env.SEED || 11) + i * 7);
    const [G, T, step, every = 1] = f(W.scale[i], W.ground[i]),
      L = G.every.map(h => new Animal(h)),
      hp = G.every.map(h => h.hp);
    let k = 0,
      last = -9;
    G.after = () => {
      G.every.forEach((h, j) => {
        if (h.hp < hp[j] - 0.5) {
          last = G.time;
          hits++;
        }
        hp[j] = h.hp;
      });
      if (k++ % every) return;
      w.t = `${W.ground[i]} ${W.scale[i]} t${G.time.toFixed(2)}`;
      w.now = null;
      measure(L, w);
      const [f0, f1] = (process.env.FRAMES || '').split(',').map(Number);
      if (f1 && G.time >= f0 && G.time <= f1 && (w.now?.flesh > (process.env.OVER ?? -1) || w.now?.skin > (process.env.OVER ?? -1) || process.env.OVER == null)) {
        const q = {},
          K = G.pl.knot;
        measure(L, q);
        console.log(
          G.time.toFixed(2),
          ['skin', 'flesh', 'horn'].map(x => `${x} ${(q[x]?.cm || 0).toFixed(1)}${q[x] ? ' ' + q[x].who + '/' + q[x].bone + ' in ' + q[x].of + ' ' + q[x].at : ''}`).join(' | '),
          K ? `knot ${K.state} w${K.w?.toFixed(2)} d${K.d?.toFixed(2)} near${K.near?.toFixed(2)} v${K.v?.toFixed(2)} heads off by ${[K.a, K.b]
                .map((h, i) => {
                  const r = h.e.rig,
                    j = r.ix.head;
                  return Math.hypot(...['x', 'y', 'z'].map(c => [K.pa, K.pb][i][c] - r.P[j][c] * h.s)).toFixed(2) + ' m ' + [K.qa, K.qb][i].angleTo(r.Q[j]).toFixed(2);
                })
                .join(', ')}` : '',
          G.every.map(h => `${h.e.rig.mode}/${h.e.rig.move ?? ''} v${h.e.rig.v.toFixed(1)} y${h.e.rig.yaw.toFixed(2)}`).join(' ; '),
        );
      }
      if (w.now && G.time - last > 0.3 && w.now.flesh > stray) {
        stray = w.now.flesh;
        where = w.t;
      }
    };
    G.run(T, step);
  }
  const c = k => pad((w[k]?.cm || 0).toFixed(1), 7),
    p = k => (w.sum ? ((100 * w.sum[k]) / w.sum.n).toFixed(0) + ' %' : '-');
  console.log(pad(n, 11), c('skin'), c('flesh'), pad(stray.toFixed(1), 7), c('horn'), p('skin'), '/', p('horn'), ' blows', hits, process.env.V ? ((performance.now() - t0) / 1000).toFixed(1) + ' s' : '');
  if (process.env.V) for (const k of ['skin', 'flesh', 'horn']) if (w[k]?.cm > 0.5) console.log('    ', k, JSON.stringify({ ...w[k], cm: +w[k].cm.toFixed(1) }), k === 'flesh' ? 'stray ' + where : '');
}
