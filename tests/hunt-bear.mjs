// Meetings with the bear, without pictures: the whole game, the real bear at its carcass, and a player who does one thing each time.
//   node --no-warnings --import ./sim-hook.mjs hunt-bear.mjs [level 0|1|2] [scene,scene…] [seed]
//   watch  stands 19 m off for half a minute            it lifts its head, nothing more
//   back   goes to 12 m, then backwards slowly           a warning, then peace
//   firm   goes to 8 m, stands still and faces it        bluffs, and gives up its place
//   run    goes to 8 m and runs when it comes            it catches him or lets him go
//   push   walks right up to it                          nearly dies, and lives if he then lies low
//   horns  goes in with his antlers again and again      a fight he should not win
//   lead   lets it come and walks off slowly             it is led away from its meal
//   lying  nobody near for a minute                      it eats; how deep are bear and deer in each other
// V=1 prints every event, TRACE=1 one line a second, DEEP=1 measures skin in skin whenever somebody is close (slow)
import { boot, seed } from './sim.mjs';
const [, , LEVEL = 1, SCENES = 'watch,back,firm,run,push,horns,lead,lying', SEED = 3] = process.argv,
  HZ = +(process.env.HZ || 60);
seed(+SEED);
const G = await boot({ store: {} });
await G.guests();
const B = G.wild.bear,
  b = B?.all?.[0],
  me = G.pl,
  r = me.e.rig;
if (!b) {
  console.log('NO BEAR');
  process.exit(1);
}
await new Promise(f => setTimeout(f, 50));
G.level = +LEVEL;
G.playing = true;
G.wild.calm(true);
G.wild.quiet = 1;
G.wild.wolves.all.forEach(h => (h.away = true));
const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  dist = (a, c) => Math.hypot(X(a) - X(c), Z(a) - Z(c)),
  wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
  to = (h, o) => Math.atan2(X(o) - X(h), Z(o) - Z(h)),
  at = { x: 6, z: 12 }; // open grass
let ev = [],
  t = 0,
  hits = 0,
  taken = 0,
  tellAt = null,
  warn = 9;
const note = s => (ev.push(`${t.toFixed(1)} ${s}`), process.env.V && console.log('   ', t.toFixed(1), s));
G.on('bear', e => note('bear:' + e.mood));
G.on('driven', e => e.who === 'bear' && note('driven:' + e.how));
G.on('tell', e => {
  if (e.who !== b) return;
  tellAt = t;
  note(`tell ${e.t.toFixed(2)}`);
});
G.on('hit', e => {
  if (e.by === b) {
    hits++;
    taken += e.dmg;
    if (tellAt != null) warn = Math.min(warn, t - tellAt);
    note(`HIT ${e.kind} ${e.region} ${e.dmg.toFixed(0)} hp ${e.to.hp.toFixed(0)}${e.to.me ? '' : ' (' + e.to.kind + ')'}`);
  } else if (e.to === b) note(`he hits it ${e.dmg.toFixed(0)}, it has ${b.hp.toFixed(0)}`);
});
// BLOWS=1: one line for each blow: how close toes and claws came to the skin in the time they count, and why it may have missed
if (process.env.BLOWS) {
  const was = b.after,
    p = new r.pos.constructor(),
    q = new r.pos.constructor(),
    o = {},
    line = l =>
      console.log(
        `      ${l.kind.padEnd(5)} toes ${l.toe.toFixed(2)} claws ${l.claw.toFixed(2)} teeth ${l.teeth.toFixed(2)}, he moved ${l.v.toFixed(1)} m/s, was ${l.off.toFixed(2)} rad off, middle ${l.d.toFixed(2)} m, missing ${l.miss.map(x => x.toFixed(2)).join(' ')}${l.hit ? ' HIT' : ''}\n         ${l.at}`,
      );
  let l = null;
  b.after = dt => {
    const D = b.do,
      R = b.e.rig,
      M = R.spec.moves[R.move];
    was(dt);
    if (D?.k === 'blow' && R.mode === 'attack' && D.to) {
      if (l?.D !== D) l && line(l), (l = { D, kind: R.move, toe: 9, claw: 9, teeth: 9, v: 0, off: 0, d: 0, miss: [], hit: false });
      l.hit = D.hit;
      if (R.t < M.hit[0] || R.t > M.hit[1]) return;
      const F = G.contacts.form(D.to),
        L = R.legs[R.side > 0 ? 1 : 3],
        C = R.spec.claw[1][1];
      F.wide = true;
      const at = v => F.depth(v.x * b.s, v.y * b.s, v.z * b.s, 127, o);
      l.toe = Math.min(l.toe, at(p.copy(R.P[L.j[4]])));
      l.claw = Math.min(
        l.claw,
        at(
          p
            .set(L.side * C[0], C[1], C[2])
            .applyQuaternion(R.Q[L.j[4]])
            .add(R.P[L.j[4]]),
        ),
      );
      l.teeth = Math.min(l.teeth, at(R.muzzle(p)));
      F.wide = false;
      if (R.t > 0.33 && R.t < 0.36 && b.mark) {
        l.off = wrap(to(b, D.to) - R.yaw);
        l.v = D.to.e.rig.v * D.to.s;
        l.d = dist(b, D.to);
        const a = R.toBody(L.T);
        l.miss = [b.mark.x - a.x, b.mark.y - (L.T.y - R.ground(L.T.x, L.T.z)), b.mark.z - a.z];
        F.wide = true;
        l.at = `mark ${b.mark.x.toFixed(2)} ${b.mark.y.toFixed(2)} ${b.mark.z.toFixed(2)} paw ${a.x.toFixed(2)} ${(L.T.y - R.ground(L.T.x, L.T.z)).toFixed(2)} ${a.z.toFixed(2)} toe ${R.toBody(
          R.P[L.j[4]],
        )
          .toArray()
          .map(x => x.toFixed(2))
          .join(' ')} hold ${L.hold ? [L.hold.x, L.hold.y, L.hold.z].map(x => x.toFixed(2)).join(' ') : '-'} flesh is skin: ${at(b.flesh).toFixed(2)}`;
        F.wide = false;
      }
    } else if (l) line(l), (l = null);
    void q;
  };
}
const drive = (dir, speed, face = null) => (G.auto = { dir, speed, face, hold: false });
const S = {
  watch: { from: 19, T: 30, f: () => drive(null, 0) },
  back: {
    from: 24,
    T: 45,
    f(o) {
      const d = dist(me, b);
      if (d < 12) o.back = true;
      if (!o.back) return drive(to(me, b), 1.7);
      d < 24 ? drive(to(b, me), 1.3, to(me, b)) : drive(null, 0);
    },
  },
  firm: {
    from: 16,
    T: 60,
    f(o) {
      const d = dist(me, b),
        off = Math.abs(wrap(to(me, b) - r.yaw));
      if (d < 8.5) o.there = true;
      if (!o.there) return drive(to(me, b), 1.7);
      if (b.do?.k === 'charge') o.stood = true;
      off > 0.5 ? drive(to(me, b), 0.6) : drive(null, 0);
    },
  },
  run: {
    from: 16,
    T: 40,
    f(o) {
      if (b.do?.k === 'charge') o.run ??= t + 0.35;
      if (o.run && t > o.run) return drive(to(b, me) + 0.3 * Math.sin(t), 14);
      if (dist(me, b) < 8.5) o.there = true;
      drive(o.there ? null : to(me, b), o.there ? 0 : 1.7);
    },
  },
  push: {
    from: 14,
    T: 45,
    f(o) {
      if (hits && !o.hurt) o.hurt = t;
      if (o.hurt) return drive(t > o.hurt + 1.5 ? to(b, me) : null, t > o.hurt + 1.5 ? 1.6 : 0);
      drive(to(me, b), 1.6);
    },
  },
  horns: {
    from: 14,
    T: 60,
    f() {
      const a = to(me, b),
        off = Math.abs(wrap(a - r.yaw));
      if (dist(me, b) < 4.2 && off < 0.5 && !r.mode && me.stam > 0.2 && Math.random() < 5 / HZ) G.rival.player('attack');
      drive(a, off > 0.4 ? 1.2 : 1.8);
    },
  },
  lead: {
    from: 16,
    T: 90,
    f(o) {
      const d = dist(me, b);
      if (d < 9) o.there = true;
      if (!o.there) return drive(to(me, b), 1.7);
      if (/charge|slam/.test(b.do?.k)) return drive(null, 0, to(me, b));
      // away from the carcass, never further than it follows
      const a = Math.atan2(X(me) - at.x, Z(me) - at.z);
      drive(d < 12 ? a : null, d < 12 ? 1.6 : 0);
    },
  },
  lying: { from: 45, T: 60, f: () => drive(null, 0) },
};
let skin = null;
async function deep(o) {
  const { Skin } = await import('./rig.mjs');
  void Skin, o;
}
const ms = () => {
  const u = process.threadCpuUsage();
  return (u.user + u.system) / 1000;
};
let bad = 0;
for (const name of SCENES.split(',')) {
  const K = S[name],
    o = {};
  ev = [];
  hits = taken = 0;
  warn = 9;
  tellAt = null;
  Object.assign(me, { hp: 100, dead: false, stam: 1, since: 99 });
  r.dead = r.down = false;
  r.mode = null;
  G.wounds.clear(me);
  const a = Math.random() * 6.28;
  r.place(at.x + Math.sin(a) * K.from, at.z + Math.cos(a) * K.from, a + Math.PI);
  for (const h of G.all) if (Math.hypot(X(h) - at.x, Z(h) - at.z) < 30) h.e.rig.place((X(h) - 45) / h.s, (Z(h) - 40) / h.s, 0);
  B.phase = 'away';
  B.send({ x: at.x, z: at.z, now: true, mood: 'carcass' });
  let least = 99,
    temper = 0,
    low = 100,
    cost = 0,
    n = 0,
    far = 0,
    vmax = 0;
  for (t = 0; t < K.T; t += 1 / HZ) {
    if (t > 1.5) K.f(o);
    else drive(null, 0);
    const c0 = ms();
    G.tick(1 / HZ);
    cost += ms() - c0;
    n++;
    if (t < 1.5) b.temper = 0;
    if (b.away) break;
    least = Math.min(least, dist(me, b));
    temper = Math.max(temper, b.temper);
    low = Math.min(low, me.hp);
    vmax = Math.max(vmax, b.e.rig.v * b.s * b.pace);
    if (B.meal) far = Math.max(far, dist(b, B.meal));
    if (!Number.isFinite(b.e.rig.pos.x)) bad++, note('NaN');
    if (process.env.TRACE && n % HZ === 0)
      console.log(
        `  ${t.toFixed(0)} d ${dist(me, b).toFixed(1)} T ${b.temper.toFixed(2)} ${B.phase}/${B.mood} do ${b.do?.k || '-'} mode ${b.e.rig.mode || '-'} v ${(b.e.rig.v * b.s * b.pace).toFixed(1)} he v ${r.v.toFixed(1)} hp ${me.hp.toFixed(0)}`,
      );
    if (me.dead && !o.dead) o.dead = t;
    if (o.dead && t > o.dead + 6) break;
  }
  console.log(
    `${name.padEnd(6)} L${LEVEL} ${t.toFixed(0)} s: closest ${least.toFixed(1)} m, temper ${temper.toFixed(2)}, hits ${hits}, taken ${taken.toFixed(0)}, hp low ${low.toFixed(0)}${me.dead ? ' KILLED' : ''}, bear hp ${b.hp.toFixed(0)}, warning ${warn.toFixed(2)}, from its meal ${far.toFixed(0)} m, top ${vmax.toFixed(1)} m/s, whole tick ${(cost / n).toFixed(2)} ms\n       ${ev.slice(0, 26).join(' | ')}`,
  );
}
if (process.env.DEEP) await deep(skin);
process.exit(bad ? 1 : 0);
