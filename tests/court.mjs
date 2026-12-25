// LANE=herd node --no-warnings --import ./herd-hook.mjs court.mjs <patient|rude|idle|…> [seed=1] [seconds=240] [v]: bots go courting.
// Awkward ones, patient except for one habit: toward (keeps pushing the stick towards her while his feet find the way), forward (keeps
// pushing the way he came), away (turns away from every touch), far (stays 12 m off), tight (stands on her heels), loud (bugles all
// the time), fidget (cannot stand still for her tests), shy (never presses anything until she waits for him).
// The last line counts how often she went from one thing to the same next one without anything gained: more than two rounds is a circle.
// COW=2 goes for that cow and FEW=1 leaves only her and one more in the meadow, which is three times as quick.
// The patient one comes from behind, follows at her pace, stops when she stops. The rude one gallops up and never lets go.
import { sim } from './herd-sim.mjs';
const [, , kind = 'patient', seed = 1, T = 240, loud] = process.argv,
  { G, go, log } = await sim({ seed: +seed, x: -4, z: 2, yaw: 1 }),
  me = G.me.rig,
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  say = [];
if (process.env.COW) {
  const h = G.cows[+process.env.COW];
  if (process.env.FEW)
    for (const o of [...G.all])
      if (o !== h && o !== G.cows[(+process.env.COW + 1) % 6]) (o.away = true), G.all.splice(G.all.indexOf(o), 1), G.every.splice(G.every.indexOf(o), 1);
  G.story.day = [1.6, 1, 2.6, 1, 3.4, 4.2][+process.env.COW]; // her day
  me.place(X(h) - 9, Z(h) - 5, 1);
}
let plan = { dir: null, speed: 0 },
  think = 0,
  won = [],
  bug = 6,
  first = null;
G.on('courted', () => won.push(+(G.time - first).toFixed(0)));
const to = (x, z, v) => ({ dir: Math.atan2(x - me.pos.x, z - me.pos.z), speed: v });
export function patient() {
  const n = G.court.near(),
    o = G.offers();
  if (G.court.scene || !n || G.court.suit?.step === 'touch' || G.court.suit?.along) return { dir: null, speed: 0 };
  const h = n.who,
    r = h.e.rig;
  if (o && /Follow|Lay|Lick|Touch|Answer|Run|Talk/.test(o.verb) && !((process.env.PLAIN || kind === 'shy') && /Lick|Touch|Answer|Run|Talk/.test(o.verb))) {
    say.push(G.time.toFixed(0) + ' ' + o.verb);
    o.run();
    return { dir: null, speed: 0 };
  }
  const s = G.court.suit?.scent;
  if (o && /Smell/.test(o.verb)) {
    say.push(G.time.toFixed(0) + ' ' + o.verb);
    o.run();
    return { dir: null, speed: 0 };
  }
  if (n.state === 'waits' || n.state === 'wants room') return { dir: null, speed: 0 };
  if (s && Math.hypot(s.x - me.pos.x, s.z - me.pos.z) < 9 && n.d < 14) return to(s.x, s.z, 1.75);
  if (n.state === 'stands for you') return n.d > 4 ? to(X(h) - Math.sin(r.yaw) * 1.5, Z(h) - Math.cos(r.yaw) * 1.5, 1.75) : { dir: null, speed: 0 };
  if (n.d > 24) return to(X(h), Z(h), 1.75);
  // round to her tail end
  const bx = X(h) - Math.sin(r.yaw) * 5,
    bz = Z(h) - Math.cos(r.yaw) * 5,
    d = Math.hypot(bx - me.pos.x, bz - me.pos.z);
  if (d < 1.6 || (n.d < 4.5 && G.court.suit)) return { dir: null, speed: 0 };
  const sx = me.pos.x - X(h),
    sz = me.pos.z - Z(h),
    front = sx * Math.sin(r.yaw) + sz * Math.cos(r.yaw) > 0;
  if (front) {
    const k = Math.sign(sx * Math.cos(r.yaw) - sz * Math.sin(r.yaw)) || 1;
    return to(X(h) + Math.cos(r.yaw) * k * 8 - Math.sin(r.yaw) * 2, Z(h) - Math.sin(r.yaw) * k * 8 - Math.cos(r.yaw) * 2, 1.75);
  }
  return to(bx, bz, 1.75);
}
function rude() {
  const n = G.court.near(),
    o = G.offers();
  if (G.court.scene || !n) return { dir: null, speed: 0 };
  if (o) {
    say.push(G.time.toFixed(0) + ' ' + o.verb);
    o.run();
  }
  return to(X(n.who), Z(n.who), n.d > 9 ? 10.8 : 1.75);
}
// what his thumb does on top of it
let hold = null;
function habit() {
  const n = G.court.near(),
    s = G.court.suit;
  if (!n || !s || G.court.scene) return (hold = null);
  const h = n.who,
    a = Math.atan2(X(h) - me.pos.x, Z(h) - me.pos.z),
    busy = s.step === 'touch' || s.step === 'lean' || s.along;
  if (busy && kind === 'toward') return { dir: a, speed: 1.75 };
  if (busy && kind === 'forward') return (hold ??= { dir: a, speed: 1.75 });
  if (busy && kind === 'away' && s.all > 0.6) return { dir: a + Math.PI, speed: 1.75 };
  hold = null;
  if (kind === 'fidget' && /face|circle|pass|eat|near|hark/.test(s.step)) return { dir: a + 1.5, speed: 1.2 };
  if (kind === 'far' && !/ask|touch|stand/.test(s.step)) return n.d > 13.5 ? { dir: a, speed: 1.6 } : { dir: null, speed: 0 };
  if (kind === 'tight' && !busy && n.d > 1.7) return { dir: a, speed: n.d > 3 ? 1.75 : 1 };
  if (kind === 'tight' && !busy && !/stand|ask/.test(s.step)) return { dir: null, speed: 0 };
  return null;
}
G.auto = () => ({ ...plan, ...habit() });
const trail = [];
let top = 0,
  last = '',
  beat = '',
  said = 0,
  fresh = 0,
  gap = [0, 0],
  won0 = -1,
  suit0 = null,
  trust0 = 0,
  pairs = {},
  worst = [0, ''],
  at = '';
go(+T, t => {
  first ??= G.time;
  if ((think -= 1 / 60) < 0) {
    think = 0.3;
    if (kind !== 'idle') plan = kind === 'rude' ? rude() : patient();
  }
  if (/rude|loud/.test(kind) && (bug -= 1 / 60) < 0) {
    bug = 11;
    me.bugle();
  }
  const n = G.court.near(),
    b = G.court.scene?.step || G.court.suit?.step;
  if (b && b !== trail.at(-1) && !/walk|stop|come/.test(b)) trail.push(b);
  // round and round? Anything gained starts the count again
  const u = G.court.suit;
  if (u && !G.court.scene) {
    const got = u.did.length + u.touches + u.whims.length;
    if (u !== suit0) (suit0 = u), (won0 = -1), (trust0 = n.trust);
    if (got !== won0 || n.trust > trust0 + 0.04) (won0 = got), (trust0 = Math.max(trust0, n.trust)), (pairs = {});
    if (u.step !== at) {
      const k = at + ' > ' + u.step,
        c = (pairs[k] = (pairs[k] || 0) + 1);
      if (c > worst[0]) worst = [c, k + ' at ' + t.toFixed(0)];
      at = u.step;
    }
  } else at = '';
  // the longest time in which nothing new was seen or said
  if (G.court.suit && !G.court.scene) {
    const s = G.court.suit.step,
      m = log.length;
    if ((s !== beat && !/walk|stop/.test(s)) || (m !== said && log.slice(said).some(l => l[1] === 'note'))) {
      if (t - fresh > gap[0]) gap = [t - fresh, fresh];
      fresh = t;
    }
    beat = s;
    said = m;
  } else fresh = t;
  if (n) {
    top = Math.max(top, n.trust);
    const s = `${n.state} ${G.court.scene?.step || G.court.suit?.step || ''}`;
    if (s !== last) {
      last = s;
      say.push(`${t.toFixed(0)}s cow${G.cows.indexOf(n.who)} ${s} trust ${n.trust.toFixed(2)} d ${n.d.toFixed(1)}`);
    }
  }
  return won.length && !/rude|idle/.test(kind) && !G.court.scene;
});
console.log(kind, 'seed', seed, 'won after', won.join(', ') || 'never', 's; best trust', top.toFixed(2), 'harem', G.court.harem.length);
if (trail.length) console.log('  she: ' + trail.join(' > ') + ` | nothing new for at most ${gap[0].toFixed(0)} s (from ${gap[1].toFixed(0)})`);
if (worst[0]) console.log(`  rounds without gain: ${worst[0]} (${worst[1]})${worst[0] > 2 ? '  CIRCLE' : ''}`);
if (loud)
  console.log(
    say.join('\n'),
    '\n',
    log
      .filter(l => l[1] === 'note')
      .map(l => l[0] + ' ' + l[2])
      .join('\n '),
  );
