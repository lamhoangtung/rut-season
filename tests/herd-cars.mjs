// Elk and moving cars. Nobody may stand inside a car, no car may hit one of the herd.
//   LANE=herd node --no-warnings --import ./sim-hook.mjs herd-cars.mjs [all|walk|stand|horn|court|calf] [seed] [-v]
// walk: the herd wants to the other side again and again with cars all the time. stand: a cow on the track and a car on its way.
// horn: the same car sounds its horn nine times. court: a car comes through a courtship. calf: June beside the road.
import { boot, seed } from './sim.mjs';
const talk = process.argv.includes('-v'),
  [part = 'all', sd = 3] = process.argv.slice(2).filter(a => a !== '-v');
seed(+sd);
const G = await boot(),
  me = G.me.rig,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  B = (G.input.bot = {}),
  HZ = +process.env.HZ || 30,
  pick = (a, b) => a + (b - a) * Math.random(),
  side = h => (X(h) - G.roadX(Z(h))) / Math.hypot(1, (G.roadX(Z(h) + 0.5) - G.roadX(Z(h) - 0.5)) / 1);
await G.guests();
G.play();
G.story.go?.('free');
const T = G.traffic;
await T.ready;
const wish = kinds(),
  R = { frames: 0, inside: 0, deep: 0, who: [], hits: 0, own: 0, ms: [] };
function kinds() {
  return Object.keys(T.pool);
}
const told = [],
  hud = G.hud.note;
G.hud.note = t => (told.push(t), hud.call(G.hud, t));
G.on('carhit', d => {
  if (d.by === G.pl || d.by?.me)
    return void (R.own++,
    R.who.push(`he himself at ${G.time.toFixed(1)}: ${me.pos.x.toFixed(0)},${me.pos.z.toFixed(0)} car ${d.car.kind} at ${d.car.at?.z.toFixed(0)}, pw ${d.pw}`));
  if (!d.by || !G.all.includes(d.by)) return;
  if (d.by.struck > G.time) return; // counted below
  R.hits++;
  R.who.push(
    `hit at ${G.time.toFixed(1)}: ${d.by.look || (d.by.bull ? 'bull' : 'cow')} w ${side(d.by).toFixed(1)} ${d.by.mode} ${d.by.road?.s || ''} car ${d.car.v.toFixed(1)} m/s`,
  );
});
// ---- every frame: is somebody's body inside the metal?
const last = new Map();
function check() {
  R.frames++;
  let n = 0;
  for (const h of G.all) {
    if (h.away || h.dead) continue;
    // js/rival.js notes it when a car that drives has pushed somebody
    if (h.struck > (h.struckT ?? 0) + 0.5) {
      R.hits++;
      R.who.push(`hit at ${G.time.toFixed(1)}: ${h.bull ? 'bull' : h.calf ? 'calf' : 'cow'} w ${side(h).toFixed(1)} ${h.mode} ${h.road?.s || ''}`);
    }
    h.struckT = h.struck;
    const r = h.e.rig,
      s = Math.sin(r.yaw) * h.s,
      c = Math.cos(r.yaw) * h.s;
    for (let i = 1; i < T.cars.length; i++) {
      const q = T.cars[i];
      if (Math.hypot(q.group.position.x - X(h), q.group.position.z - Z(h)) > 6) continue;
      let deep = 0;
      for (const u of [-0.75, 0, 0.75]) deep = Math.max(deep, q.probe(X(h) + s * u, Z(h) + c * u, 0.24 * h.s)?.push || 0);
      if (deep < 0.03) continue;
      n++;
      R.deep = Math.max(R.deep, deep);
      if (G.time - (last.get(h) ?? -9) > 2)
        R.who.push(
          `in a car at ${G.time.toFixed(1)}: ${h.bull ? 'bull' : h.calf ? 'calf' : 'cow'} ${(deep * 100) | 0} cm, w ${side(h).toFixed(1)}, ${h.mode} ${h.road?.s || (h.road?.held ? 'held' : '')}, ${(r.v * h.s).toFixed(1)} m/s, car ${q.v.toFixed(1)} m/s`,
        );
      last.set(h, G.time);
    }
  }
  if (n) R.inside++;
}
let traceT = 0;
// who does what, every other second: TRACE=1
function trace() {
  if (!process.env.TRACE || G.time < traceT) return;
  traceT = G.time + 2;
  const f = x => x.toFixed(1);
  console.log(
    `${f(G.time)} |`,
    G.all
      .filter(h => !h.away && !h.dead && (h.calf || Math.abs(side(h)) < 20))
      .map(
        h =>
          `${h.calf ? 'c' : ''}${f(side(h))},${Z(h).toFixed(0)} ${f(h.e.rig.v * h.s)}${h.road?.s ? ' ' + h.road.s : h.road?.held ? ' held' : ''}${h.k ? ' ' + h.k.state : h.mind?.doing === 'graze' ? '' : ' ' + h.mind?.doing}`,
      )
      .join(' ; '),
    '| cars',
    T.cars
      .slice(1)
      .map(c => `${c.dir > 0 ? '+' : '-'}${c.at.z.toFixed(0)} ${f(c.v)}`)
      .join(' ; '),
  );
}
function go(secs, stop) {
  const N = Math.round(secs * HZ);
  for (let i = 0; i < N; i++) {
    const t = performance.now();
    G.tick(1 / HZ);
    R.ms.push(performance.now() - t);
    check();
    trace();
    if (stop?.(i / HZ)) return i / HZ;
  }
  return secs;
}
const put = (h, w, z, yaw) => {
  h.e.rig.stopAct?.();
  h.e.rig.place((G.roadX(z) + w) / h.s, z / h.s, yaw ?? Math.random() * 6.28);
  Object.assign(h, { mode: 'graze', t: 0, way: null, road: null, with: null, drift: null, courted: false });
  if (h.mind) Object.assign(h.mind, { spot: null, bed: null, bank: null, doing: 'graze', t: 3, foe: null, pal: null });
};
// all cars back into their garage
const empty = () => {
  T.hold(true);
  for (const c of T.cars.splice(1)) (c.busy = false), (c.v = 0), (c.group.visible = false), c.group.position.set(0, -50, 900);
};
// the bull stands far off, so that nothing here is his doing
const aside = (z = 0) => (me.place(G.roadX(z) - 34, z, 0), (B.dir = null), (B.speed = 0));
const bulls = () => [...G.bulls].forEach(b => G.herd.put(b, false));
const say = (ok, t) => {
  if (!ok) process.exitCode = 1;
  console.log(ok ? 'ok ' : 'BAD', t);
};
let sent = 0;
const stream = (every, whos = ['calm', 'tourist', 'hurry', 'farmer']) => {
  if (G.time < stream.t) return;
  stream.t = G.time + every * pick(0.6, 1.4);
  if (T.cars.length < 6 && T.call(wish[(Math.random() * wish.length) | 0], { dir: Math.random() < 0.5 ? 1 : -1, who: whos[(Math.random() * whos.length) | 0] }))
    sent++;
};
stream.t = 0;
const group = () => G.cows.filter(h => !h.dead && !h.away && !h.calf);

const PARTS = {
  walk() {
    bulls();
    let over = 0,
      turns = 0,
      waited = 0,
      steps = 0,
      late = 0;
    const g = group();
    aside(-10);
    g.forEach((h, i) => put(h, -9 - 2 * (i % 3), -14 + i * 3));
    const mind = G.herd.mind;
    let to = 1;
    const was = new Map(),
      near = new Map();
    go(110, t => {
      stream(7);
      // whoever is their leader takes them to the other side; once most are there, back again
      for (const m of mind.groups.values())
        if (!(m.phase === 'move') || !m.goal || Math.sign(m.goal.x - G.roadX(m.goal.z)) !== to)
          mind.go(m, G.herd.nav.free(G.roadX(m.cz) + to * 14, m.cz), 'feed');
      const there = g.filter(h => side(h) * to > 5).length;
      if (there >= g.length - 1) (to = -to), turns++;
      for (const h of g) {
        const w = side(h),
          a = was.get(h) ?? w;
        if (Math.abs(w) < 4 && Math.abs(a) >= 4 && h.mode !== 'flee') {
          steps++;
          // stepped on it: how long until a car is there?
          const d = T.danger(X(h), Z(h));
          for (let i = 1; i < T.cars.length; i++) {
            const c = T.cars[i],
              ds = (Z(h) - c.at.z) * Math.sign(c.v * c.dir);
            if (Math.abs(c.v) > 2 && ds > 0 && ds / Math.abs(c.v) < 3) {
              late++;
              if (talk)
                console.log(
                  `  steps on at ${G.time.toFixed(1)} w ${w.toFixed(1)}, car ${ds.toFixed(0)} m away at ${c.v.toFixed(1)} m/s, danger ${d?.k.toFixed(2)}, ${h.road?.s} walks ${(h.e.rig.v * h.s).toFixed(1)}`,
                );
            }
          }
        }
        if (Math.sign(w) !== Math.sign(a)) over++;
        was.set(h, w);
        if (h.road?.held) waited += 1 / HZ;
      }
    });
    console.log(
      `walk: ${g.length} cows, ${sent} cars, ${over} times over the road, the whole herd ${turns} times, waited ${waited.toFixed(0)} s in all, stepped on it ${steps} times`,
    );
    say(over >= g.length || turns > 0, 'they do get across');
    say(late === 0, `${late} of ${steps} stepped on it with a car less than 3 s away`);
  },
  stand() {
    bulls();
    const g = group(),
      out = [];
    let flips = 0,
      never = 0;
    g.slice(1).forEach(h => G.herd.put(h, false));
    const h = g[0];
    for (let k = 0; k < 14; k++) {
      empty();
      const z = pick(-15, 15),
        dir = k % 2 ? 1 : -1;
      aside(z);
      put(h, pick(-2.4, 2.4), z);
      if (k % 5 === 3) h.e.rig.act?.('lie');
      G.herd.mind.act(h, k % 3 ? 'graze' : null);
      stream.t = 1e9;
      T.hold(false);
      const c = T.call(wish[k % wish.length], { dir, z: z - dir * 62, who: ['calm', 'hurry', 'tourist', 'farmer'][k % 4] });
      if (c) (c.v = c.cruise), (c.mind.look = false);
      let n = 0,
        s = 0,
        t0 = null,
        first = null;
      const t = go(14, u => {
        const d = T.danger(X(h), Z(h));
        if (d && d.t < 7 && t0 == null) t0 = u;
        if (t0 == null) return false;
        const v = h.e.rig.v * h.s * Math.sign(Math.sin(h.e.rig.yaw));
        if (Math.abs(v) > 0.6 && h.road?.s === 'off') {
          first ??= u;
          const q = h.road.side;
          if (s && q !== s) n++;
          s = q;
        }
        return Math.abs(side(h)) > 4;
      });
      flips += n;
      if (t0 != null) out.push(+(t - t0).toFixed(1));
      if (t0 != null && Math.abs(side(h)) < 4) never++;
      if (talk) console.log(`  ${k}: seen at ${t0?.toFixed(1)}, moves at ${first?.toFixed(1)}, off at ${t.toFixed(1)}, turned round ${n}`);
      go(1.5);
    }
    g.slice(1).forEach(o => G.herd.put(o, true));
    console.log('stand: seconds from "a car comes" to off the road:', out.join(' '));
    say(never === 0 && out.length > 9, `${never} of ${out.length} never left the road`);
    say(flips === 0, `${flips} changes of mind about which way`);
  },
  horn() {
    bulls();
    empty();
    const g = group();
    aside(2);
    T.hold(false);
    stream.t = 1e9;
    const c = T.call(wish[0], { dir: 1, z: -40, who: 'calm' });
    c.mind.look = false;
    go(15, () => c.at.z > -4);
    g.forEach((h, i) => put(h, -(6.5 + 3.2 * i), 1 + 2.6 * ((i % 3) - 1)));
    // it stands there and waits for something
    const stay = () => ((c.v = 0), (c.at.z = -2));
    const rows = [];
    for (let k = 0; k < 9; k++) {
      const p = g.map(h => ({ x: X(h), z: Z(h), look: null, far: 0, calm: null }));
      G.fire('carhorn', { car: c });
      go(k ? 8 : 12, t => {
        stay();
        g.forEach((h, i) => {
          const q = p[i];
          if (q.look == null && h.road?.look > 0 && h.road.lag <= 0) q.look = t;
          q.far = Math.max(q.far, Math.hypot(X(h) - q.x, Z(h) - q.z));
          if (h.road?.s || h.mode === 'flee') q.calm = t;
        });
      });
      rows.push({
        looks: p.map(q => (q.look == null ? '-' : q.look.toFixed(2))),
        moved: p.map((q, i) => (q.calm == null ? 0 : +q.far.toFixed(1))),
        calm: Math.max(0, ...p.map(q => q.calm || 0)),
      });
      if (talk)
        console.log(
          `  horn ${k + 1}: heads after ${rows[k].looks.join(' ')} s, went ${rows[k].moved.join(' ')} m, last one calm after ${rows[k].calm.toFixed(1)} s`,
        );
    }
    // a picture lasts 0.03 s here, so two of six may well fall into the same one
    const a = rows[0],
      times = a.looks.filter(x => x !== '-').map(Number);
    say(
      times.length >= 3 && new Set(times).size >= times.length - 2 && Math.max(...times) - Math.min(...times) > 0.12,
      `heads turn one after another: ${a.looks.join(' ')} s`,
    );
    say(Math.max(...rows.flatMap(r => r.moved)) < 17, `steps aside, metres: ${rows.map(r => Math.max(...r.moved)).join(' ')}`);
    say(rows[0].calm < 12, `calm again after ${rows[0].calm.toFixed(1)} s`);
    say(
      rows.slice(5).every(r => Math.max(...r.moved) === 0),
      'used to it from the sixth on',
    );
    say(!g.some(h => h.mode === 'flee'), 'no panic');
  },
  court() {
    bulls();
    let broken = 0;
    const lines = [];
    for (const step of ['walk', 'stop', 'ask', 'touch', 'lean', 'stand']) {
      empty();
      const h = group().find(c => !c.expecting),
        z = 4;
      G.court.end();
      h.past = null;
      put(h, -3.6, z, 0.4);
      me.place(G.roadX(z) - 6.5, z - 1, 0.4);
      B.dir = null;
      G.court.begin(h);
      const s = G.court.suit;
      h.trust = 0.8;
      Object.assign(s, { did: ['face', 'eat'], tame: true, need: 2 });
      if (step !== 'walk') Object.assign(s, { step: step === 'touch' ? 'ask' : step, t: 9, all: 0, n: 0, near: 0 });
      if (step === 'stand') h.trust = 1;
      if (step === 'touch') go(0.3), G.offers()?.run();
      go(step === 'touch' || step === 'lean' ? 2.5 : 0.8);
      const before = s.step,
        got = s.touches;
      T.hold(false);
      stream.t = 1e9;
      const c = T.call(wish[0], { dir: 1, who: 'calm', z: -34, v: 9 });
      c.mind.look = false;
      let shook = '',
        horn = false;
      go(20, () => {
        // he keeps up with her, as a player would
        const d = Math.hypot(X(h) - me.pos.x, Z(h) - me.pos.z);
        B.dir = d > (B.speed ? 5 : 8) ? Math.atan2(X(h) - me.pos.x, Z(h) - me.pos.z) : null;
        B.speed = B.dir == null ? 0 : 1.5;
        if (!horn && T.cars.includes(c) && c.at.z > Z(h) - 11) (horn = true), G.fire('carhorn', { car: c });
        const q = h.road?.s;
        if (q && !shook.includes(q)) shook += (shook ? '+' : '') + q;
      });
      B.dir = null;
      if (talk) console.log('  ', step, told.splice(0).join(' / '));
      const on = G.court.suit === s || G.court.suit?.h === h;
      if (!on) broken++;
      lines.push(`${before} -> ${G.court.suit?.step ?? 'over'}${shook ? ` (${shook})` : ''} touches ${got}->${s.touches}`);
      // can he still get to the end of it?
      if (on && step === 'stand') {
        G.court.end();
      }
    }
    G.court.end();
    console.log('court:', lines.join(' | '));
    say(broken === 0, `${broken} courtships ended because of a car`);
  },
  calf() {
    bulls();
    empty();
    G.court.june(4);
    go(4);
    const k = G.court.calves.list,
      fresh = k.find(c => c.k.fresh);
    if (fresh) console.log('calf: the newborn lies', Math.abs(side(fresh)).toFixed(0), 'm from the road');
    say(!fresh || Math.abs(side(fresh)) > 14, 'born away from the road');
    const older = k.filter(c => c !== fresh);
    aside(0);
    older.forEach((c, i) => {
      const z = -8 + i * 8;
      put(c.mother, -8, z, 1.2);
      put(c, -11, z + 1, 1.2);
    });
    T.hold(false);
    let split = 0,
      over = 0;
    const was = new Map();
    let to = 1,
      sentAt = G.time;
    go(60, () => {
      stream(8);
      // the mothers are sent over, one after the other; the calves know nothing of it
      older.forEach((c, i) => {
        const m = c.mother;
        if (side(m) * to < 8 && G.time > sentAt + i * 5 && m.mode !== 'flee') Object.assign(m, { mode: 'roam', dir: to * 1.57, t: 0.3 });
      });
      if (older.every(c => side(c.mother) * to > 7 && side(c) * to > 4)) (to = -to), (sentAt = G.time + 4);
      for (const c of older) {
        const a = side(c.mother) > 0,
          b = side(c) > 0;
        if (was.has(c) && was.get(c) !== b) over++;
        was.set(c, b);
        if (a !== b) split += 1 / HZ;
      }
    });
    console.log(`calf: ${older.length} calves, ${over} crossings, mother and calf on different sides for ${split.toFixed(0)} s in all`);
    say(over >= 3, 'the calves get across too');
  },
};
go(1); // the game puts everybody in their places first
for (const p of part === 'all' ? Object.keys(PARTS) : [part]) {
  const t0 = performance.now(),
    a = { ...R };
  sent = 0;
  stream.t = 0;
  T.hold(false);
  PARTS[p]();
  say(R.inside === a.inside, `${p}: ${R.inside - a.inside} of ${R.frames - a.frames} frames with an elk in a car (${(R.deep * 100).toFixed(0)} cm)`);
  say(R.hits === a.hits, `${p}: ${R.hits - a.hits} of the herd hit by cars, he himself ${R.own - a.own} times`);
  if (R.who.length) console.log('   ' + R.who.splice(0).slice(0, 12).join('\n   '));
  console.log(`   ${((performance.now() - t0) / 1000).toFixed(0)} s of computer time`);
}
R.ms.sort((a, b) => a - b);
console.log(
  `a frame: half below ${R.ms[R.ms.length >> 1].toFixed(2)} ms, 99 of 100 below ${R.ms[(R.ms.length * 0.99) | 0].toFixed(2)}, worst ${R.ms.at(-1).toFixed(1)}`,
);
process.exit();
