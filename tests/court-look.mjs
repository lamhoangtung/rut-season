// The film of the two through the game's own camera, no picture drawn: does one head lie over the other, is a face lost behind the other
// body, are both in the picture, where does the light come from? Ten looks a second, films with every cow, at another time of day each.
//   LANE=herd node --no-warnings --import ./sim-hook.mjs court-look.mjs [seed 3] [films 6] [tall] [list]
// tall = an upright phone, list = every shot on a line of its own. The last line is for adding up several runs.
import { boot, seed } from './sim.mjs';
import { Vector3 } from 'three';
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
const { SUN } = await import(pathToFileURL(gamePath('js/light.js')).href);
const [, , sd = 3, films = 6, ...opt] = process.argv,
  tall = opt.includes('tall'),
  list = opt.includes('list');
seed(+sd);
const G = await boot({ store: {}, ...(tall ? { w: 390, h: 844, touch: true } : {}) }),
  r = G.me.rig,
  pl = G.pl,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  HZ = 30,
  v = new Vector3(),
  noseAt = { x: 0, y: 0, z: 0 };
G.play();
G.story.go?.('free');
G.input.bot = {};
const go = (secs, f) => {
  for (let i = 0; i < secs * HZ; i++) {
    G.tick(1 / HZ);
    if (f?.(i)) return;
  }
};
// an animal as balls: head from the poll to the lips, the roots of the antlers and the first bend, neck, trunk
const ANT = [
  [0.055, 0.07, 0.11, 0.05],
  [0.13, 0.2, 0.05, 0.045],
  [0.22, 0.3, -0.05, 0.045],
];
export function balls(h) {
  const g = h.e.rig,
    P = g.P,
    s = h.s,
    big = h.bull || h === pl || h.me ? 1.3 : 1,
    at = (n, w) => ({ x: P[g.ix[n]].x * s, y: P[g.ix[n]].y * s, z: P[g.ix[n]].z * s, r: w * s }),
    a = at('head', 0.12),
    n = h.say.nose(noseAt),
    head = [0.05, 0.3, 0.55, 0.78, 0.95].map(u => ({
      x: a.x + (n.x - a.x) * u,
      y: a.y + (n.y - a.y) * u,
      z: a.z + (n.z - a.z) * u,
      r: (0.125 - 0.06 * u) * s,
    })),
    horn = [];
  if (big > 1)
    for (const k of [-1, 1])
      for (const [x, y, z, w] of ANT) {
        v.set(x * k, y, z).applyQuaternion(g.Q[g.ix.head]);
        horn.push({ x: a.x + v.x * s, y: a.y + v.y * s, z: a.z + v.z * s, r: w * s });
      }
  return {
    head,
    horn,
    neck: [at('neck1', 0.23 * big), at('neck2', 0.19 * big), at('neck3', 0.15 * big)],
    trunk: [at('hips', 0.3), at('spine1', 0.33), at('spine2', 0.34), at('chest', 0.33)],
  };
}
// is point p seen from e covered by one of these balls?
const covered = (e, p, bs) => {
  const dx = p.x - e.x,
    dy = p.y - e.y,
    dz = p.z - e.z,
    l = Math.hypot(dx, dy, dz);
  for (const b of bs) {
    const t = ((b.x - e.x) * dx + (b.y - e.y) * dy + (b.z - e.z) * dz) / l;
    if (t > 0.1 && t < l - 0.04 && (e.x + (dx / l) * t - b.x) ** 2 + (e.y + (dy / l) * t - b.y) ** 2 + (e.z + (dz / l) * t - b.z) ** 2 < b.r * b.r) return true;
  }
  return false;
};
const share = (e, of, bs) => {
  let n = 0,
    k = 0;
  for (const b of of)
    for (const o of [-0.55, 0, 0.55]) {
      k++;
      if (covered(e, { x: b.x, y: b.y + o * b.r, z: b.z }, bs)) n++;
    }
  return n / k;
};
const inside = b => (v.set(b.x, b.y, b.z).project(G.cam), Math.abs(v.x) < 0.97 && Math.abs(v.y) < 0.97 && v.z < 1);
const SKY = ['clear', 'golden', 'dawn', 'dusk', 'clear', 'golden'],
  sum = { n: 0, over: 0, bit: 0, lost: 0, both: 0, front: 0, light: 0, hid: 0, near: 0 },
  per = {};
for (const b of [...G.bulls]) G.herd.put(b, false);
go(1);
let done = 0;
for (const h of [...G.cows].filter(c => !c.dead && !c.away).slice(0, +films)) {
  G.court.end();
  h.past = null;
  h.expecting = false;
  if (G.view.busy) G.view.skip();
  G.world.weather?.(SKY[done % 6], 0);
  r.place(X(h) - Math.sin(h.e.rig.yaw) * 5, Z(h) - Math.cos(h.e.rig.yaw) * 5, h.e.rig.yaw);
  if (!G.court.begin(h)) continue;
  h.trust = 1;
  G.court.suit.step = 'stand';
  go(0.4);
  G.offers()?.run();
  if (G.court.scene && process.env.ONLY) G.court.scene.list = process.env.ONLY.split(',');
  if (!G.court.scene) {
    console.log('no film with', h.look);
    continue;
  }
  done++;
  let shot = null,
    s = null;
  const shots = [];
  go(45, i => {
    const S = G.court.scene;
    if (!S) return true;
    if (i % 3 || S.dark || !S.shot) return;
    if (S.shot !== shot) {
      shot = S.shot;
      shots.push(
        (s = { step: S.step, kind: shot.kind, faces: shot.faces, a: 0, n: 0, over: 0, bit: 0, lost: 0, both: 0, front: 0, light: 0, hid: 0, near: 9 }),
      );
    }
    G.cam.updateMatrixWorld();
    const e = G.cam.position,
      A = balls(pl),
      B = balls(h),
      hh = Math.max(share(e, A.head, B.head), share(e, B.head, [...A.head, ...A.horn])),
      root = A.horn.filter(b => covered(e, b, B.head)).length,
      over = hh > 0.2 || root > 1,
      lost = Math.max(share(e, A.head, [...B.neck, ...B.trunk]), share(e, B.head, [...A.neck, ...A.trunk])) > 0.4,
      both = inside(A.head[2]) && inside(B.head[2]),
      face = (q, b) => {
        const x = b.head[4].x - b.head[0].x,
          z = b.head[4].z - b.head[0].z,
          ex = e.x - b.head[0].x,
          ez = e.z - b.head[0].z;
        return (x * ex + z * ez) / (Math.hypot(x, z) * Math.hypot(ex, ez));
      },
      any = inside(A.head[2]) || inside(B.head[2]),
      add = o => {
        o.n++;
        if (over && any) o.over++;
        if (any && (hh > 0.07 || root)) o.bit++; // even a little of it
        if (lost && both) o.lost++;
        if (both) o.both++;
        if (face(pl, A) > -0.2 && face(h, B) > -0.2) o.front++;
        const l = Math.abs(((Math.atan2(e.x - B.head[0].x, e.z - B.head[0].z) - Math.atan2(SUN.x, SUN.z) + 9.4248) % 6.2832) - 3.1416);
        if (l > 1.1) o.light++; // the light comes from the side or from behind them
        o.hid += share(e, A.trunk, [...B.trunk, ...B.neck]);
        o.near = Math.min(o.near, Math.hypot(e.x - B.head[2].x, e.z - B.head[2].z));
      };
    add(sum);
    add((per[S.step] ??= { n: 0, over: 0, bit: 0, lost: 0, both: 0, front: 0, light: 0, hid: 0, near: 9 }));
    add(s);
    s.a = Math.atan2(e.x - (X(h) + X(pl)) / 2, e.z - (Z(h) + Z(pl)) / 2) - h.e.rig.yaw;
    s.a = Math.atan2(Math.sin(s.a), Math.cos(s.a));
  });
  if (list) {
    console.log('--', h.look, 'size', h.s.toFixed(2), SKY[(done - 1) % 6]);
    for (const q of shots)
      console.log(
        ' ',
        q.step.padEnd(6),
        (q.kind || '').padEnd(6),
        (q.n / 10).toFixed(1).padStart(5) + ' s',
        'from',
        q.a.toFixed(2).padStart(5),
        'over',
        pc(q.over, q.n),
        'a little',
        pc(q.bit, q.n),
        'lost',
        pc(q.lost, q.n),
        'both in',
        pc(q.both, q.n),
        'faces',
        pc(q.front, q.n),
        'light',
        pc(q.light, q.n),
        'body hidden',
        pc(q.hid, q.n),
      );
  }
}
function pc(a, n) {
  return ((100 * a) / Math.max(1, n)).toFixed(0).padStart(3) + '%';
}
for (const k in per) {
  const q = per[k];
  console.log(
    k.padEnd(6),
    (q.n / 10).toFixed(0) + ' s',
    'over',
    pc(q.over, q.n),
    'lost',
    pc(q.lost, q.n),
    'both in',
    pc(q.both, q.n),
    'faces',
    pc(q.front, q.n),
    'light',
    pc(q.light, q.n),
    'body hidden',
    pc(q.hid, q.n),
  );
}
console.log(
  `ALL seed ${sd} ${tall ? 'tall' : 'wide'} films ${done} ${(sum.n / 10).toFixed(0)} s: over ${((100 * sum.over) / sum.n).toFixed(1)}% lost ${((100 * sum.lost) / sum.n).toFixed(1)}% a little ${((100 * sum.bit) / sum.n).toFixed(1)}% both ${pc(sum.both, sum.n)} faces ${pc(sum.front, sum.n)} light ${pc(sum.light, sum.n)}`,
);
process.exit(0);
