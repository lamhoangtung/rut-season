// LANE=… node --no-warnings --import ./fight-hook.mjs shove.mjs <model> [case …]: does anything about a car move the elk in one jump?
// Per tick: how far the trunk (the middle between hips and chest) went, against what its own speed explains. `extra` is the rest, in cm at
// 60 frames a second. Cases: hit (15, 30, 45 and 60 km/h from four sides), walk, gallop, ram, jump (from eight sides against a standing one).
// LOG=5 names every tick with more than that many cm of extra. HZ=30 another frame rate. How deep he gets is trafficclip.mjs's job
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
const { arena, seed } = await import('./arena.mjs');
const [model = 'pickup', ...only] = process.argv.slice(2),
  hz = +(process.env.HZ || 60),
  log = +(process.env.LOG || 1e9),
  load = f => import(pathToFileURL(gamePath(f)).href),
  [{ makeTraffic }, { unzip, unfield }, { META, DATA }] = await Promise.all(['js/traffic.js', 'js/car-model.js', `assets/cars/${model}.js`].map(load)),
  field = unfield(META.field, await unzip(DATA));
seed(4);
const G = arena({}),
  r = G.me.rig;
G.roadX = z => 9 * Math.sin(0.018 * z);
G.car.kind = '4x4';
const T = makeTraffic(G, { look: async () => ({ meta: META, field, dents: [] }) });
await T.ready;
T.off = true;
G.contacts.cars = T.cars;
G.cam.position.set(0, 2, 0);
const clear = () => {
    for (const c of T.cars.slice(1)) (c.busy = false), T.cars.splice(T.cars.indexOf(c), 1), (c.look.dents.length = 0);
  },
  me = (x, z, yaw) => {
    G.pl.hp = 100;
    G.pl.stam = 1;
    G.pl.dead = false;
    r.place(x, z, yaw);
    r.mode = null;
    r.charge = false;
    r.v = r.u = r.w = 0;
    G.go = { dir: null, speed: 0, hold: false, face: null };
  },
  mid = () => {
    const a = r.P[r.ix.hips],
      b = r.P[r.ix.chest];
    return [(a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, r.yaw];
  },
  speed = () => [r.v * Math.sin(r.yaw) + r.u * Math.cos(r.yaw), r.v * Math.cos(r.yaw) - r.u * Math.sin(r.yaw)],
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
function run(name, sec, tick) {
  const q = { extra: 0, step: 0, turn: 0, at: '', far: 0 };
  let was = null;
  const from = [r.pos.x, r.pos.z];
  for (let i = 0; i < sec * hz; i++) {
    G.slow = G.slowT = 1;
    tick(i / hz);
    const v0 = speed(),
      x = r.pos.x,
      z = r.pos.z;
    T.update(1 / hz);
    G.tick(1 / hz);
    const now = mid(),
      v1 = speed(),
      own = Math.max(Math.hypot(...v0), Math.hypot(...v1)) / hz;
    if (was && i > 1) {
      const step = Math.hypot(now[0] - was[0], now[2] - was[2]),
        extra = (step - own) * (hz / 60) ** 0,
        turn = Math.abs(wrap(now[3] - was[3])) * (180 / Math.PI);
      const say = `${name} t ${(i / hz).toFixed(2)} ${r.mode || '-'}/${r.move || ''}`;
      if (extra > q.extra)
        (q.extra = extra),
          (q.at = `${say} trunk ${(step * 100).toFixed(0)} root ${(Math.hypot(r.pos.x - x, r.pos.z - z) * 100).toFixed(0)} own ${(own * 100).toFixed(0)}`);
      if (step > q.step) (q.step = step), (q.big = say);
      if (turn > q.turn) (q.turn = turn), (q.spin = say);
      if (extra * 100 > log) {
        const c = T.cars[1];
        console.log(
          `   ${say} trunk ${(step * 100).toFixed(0)} root ${(Math.hypot(r.pos.x - x, r.pos.z - z) * 100).toFixed(0)} own ${(own * 100).toFixed(0)} cm  v ${v0.map(n => n.toFixed(1))} -> ${v1.map(n => n.toFixed(1))}  car ${c ? Math.hypot(c.vel?.x || 0, c.vel?.z || 0).toFixed(1) : '-'}  up ${now[1].toFixed(2)} turn ${turn.toFixed(0)}`,
        );
      }
    }
    was = now;
  }
  q.far = Math.hypot(r.pos.x - from[0], r.pos.z - from[1]);
  return q;
}
const out = (name, L) => {
    const top = k => L.reduce((m, q) => (q[k] > m[k] ? q : m)),
      a = top('extra'),
      b = top('step'),
      c = top('turn');
    console.log(
      `${model.padEnd(7)}${name.padEnd(9)} extra ${(a.extra * 100).toFixed(1).padStart(5)} cm (${a.at})  step ${(b.step * 100).toFixed(0).padStart(3)} cm (${b.big})  turn ${c.turn.toFixed(0)}° (${c.spin})  gone ${L.map(q => q.far.toFixed(1)).join(' ')} m`,
    );
  },
  want = n => !only.length || only.includes(n);
if (want('hit'))
  for (const v of [4.2, 8.4, 12.5, 16.7]) {
    const L = [];
    for (let k = 0; k < 4; k++) {
      clear();
      const z = 10;
      me(G.roadX(z) - 0.3, z, (k * Math.PI) / 2 + 0.3);
      const c = T.call(model, { dir: 1, z: z - 4 - v * 0.5, who: 'hurry', v });
      c.place(c.at.z, 1, -0.3, v);
      c.P = { ...c.P, slow: 9, firm: 3 };
      L.push(run(`side ${k}`, 3, () => {}));
    }
    out(`hit ${(v * 3.6).toFixed(0)}`, L);
  }
const ways = {
  walk: { sp: 1.7, T: 2.6 },
  gallop: { sp: 10.8, T: 2.2, far: 9 },
  ram: { sp: 0, T: 2.2, far: 6, act: 'attack' },
  jump: { sp: 9, T: 2, far: 5.4, act: 'jump', at: 0.45 },
};
for (const [n, A] of Object.entries(ways)) {
  if (!want(n)) continue;
  const L = [];
  for (let k = 0; k < 8; k++) {
    clear();
    const c = T.call(model, { dir: 1, z: 10, who: 'farmer', v: 0 }),
      stay = () => ((c.mind.s = 'look'), (c.mind.wait = 1e9));
    stay();
    c.v = 0;
    const q = c.yaw + (k * Math.PI) / 4 + 0.2,
      f = (A.far || 5) + (c.half.z - 1) * Math.abs(Math.cos(q - c.yaw)),
      away = q + Math.PI;
    let done = false;
    me(c.group.position.x + Math.sin(q) * f, c.group.position.z + Math.cos(q) * f, away);
    L.push(
      run(`side ${k}`, A.T, t => {
        G.pl.hp = 100;
        if (c.mind.s === 'drive') stay();
        if (A.act && !done && t >= (A.at || 0)) (done = true), A.act === 'attack' ? G.rival.player('attack', {}) : r[A.act]();
        G.go = { dir: away, speed: A.sp, hold: true, face: null };
      }),
    );
  }
  out(n, L);
}
process.exit(0);
