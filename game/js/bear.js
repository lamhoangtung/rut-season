// The grizzly. There is one, it is rarely about, and it is not there to be beaten.
//
// It wants to be left alone, above all with something to eat. How far its patience has run out is `temper`, 0 to 1, and everybody can see
// it: it stops chewing and looks, it stands up to see better, then the head goes down, it blows and clacks its teeth. Who still does not
// go gets a charge. The first one is almost always a bluff that ends a few steps short with both forepaws slammed down. Run, and it
// becomes a real one. Stand still and face it, and it has to think again; do that often enough and it gives up the place. Go backwards
// slowly and it comes along for a while, away from its meal. Its blows are few and each is announced, but one of them throws a bull.
//   B.send({ x, z, now, mood: 'carcass' | 'roam', from: {x, z} })
import { Vector3 as V3 } from 'three';
import { Elk } from './elk-model.js';
import { clamp, ss, wrap } from './elk-math.js';
import { loadBeast, makeTroop, feet, X, Z, far } from './beast.js';
import { TRUNK, NECK, HEAD } from './elk-hull.js';
import { LIMIT } from './world.js';

// by difficulty: warning before a blow, how often one has to stand firm, blows in a row, how hard they are, how quickly its patience goes
const LEVEL = [
  { tell: 0.72, firm: 1, blows: 1, dmg: 0.6, fuse: 0.75 },
  { tell: 0.6, firm: 2, blows: 2, dmg: 0.85, fuse: 1 },
  { tell: 0.5, firm: 2, blows: 3, dmg: 1.1, fuse: 1.3 },
];
// metres at which it takes notice, gives a warning, and charges: at a carcass and without one
const ZONE = { meal: [21, 14.5, 10], free: [26, 11, 6.5] };
const WALK = 1.2,
  AMBLE = 2.7,
  LOPE = 6.2,
  RUN = 12.6, // metres a second
  LEASH = 30, // how far it goes from its meal
  REACH = 0.94, // how far a forepaw gets ahead of where it stands
  TABLE = 1.3; // from the middle of the bear to its muzzle when it eats, in its own metres
// where its paws feel for somebody: how far to the side, how high
const LANES = [0.95, 1.15, 1.36].flatMap(y => [0.1 + (y > 1.2 ? 0.06 : 0), 0.28, 0.46].map(x => [x, y]));
const rnd = (a, b) => a + (b - a) * Math.random();
const p = new V3(),
  q = new V3(),
  dirV = new V3(),
  skin = {},
  still = { dir: null, speed: 0, face: null };

export function makeBear(G) {
  const { snd } = G,
    nav = G.herd.nav,
    me = G.pl,
    level = () => LEVEL[clamp(G.level ?? 1, 0, 2)],
    B = {
      all: [],
      phase: 'away', // away, roam, meal, leave
      t: 0,
      update,
      finish,
      show,
      send,
      leave,
      meal: null, // the carcass it feeds on: a record like everybody's, and dead
      ready: loadBeast('bear', G.touch)
        .then(begin)
        .catch(e => console.info('No bear today:', e.message)),
      get about() {
        return B.phase !== 'away';
      },
    };
  let troop = null,
    b = null, // the bear
    prey = null, // the dead deer, kept hidden until it is needed
    asked = null,
    crowd = [],
    late = false;
  const { told, walk, turnTo } = feet(nav, () => crowd),
    yaw = h => h.e.rig.yaw,
    speed = h => Math.abs(h.e.rig.v) * h.s * (h.pace || 1),
    bearing = (h, x, z) => Math.atan2(x - X(h), z - Z(h)),
    voice = (name, k = 1, reach = 60) => snd?.[name]?.(troop.pan(b), troop.loud(b, reach) * k, b);

  function begin(data) {
    troop = makeTroop(G);
    b = troop.add(data, { coat: 'brown', scale: 0.74, pace: 1.13, hp: 240, x: 210, z: 205, away: true });
    b.e.group.visible = false;
    b.temper = 0;
    b.after = () => land(b);
    B.all = [b];
    G.contacts?.meet?.([b]); // its solid shape is worked out while the page loads
    table().catch(e => console.info('Nothing for the bear to eat:', e.message));
    if (asked) send(asked);
    return B;
  }

  // ---- the carcass: one of the deer's bodies, lying on its side, a few days old
  async function table() {
    const { loadSpecies, plain } = await import('./graze-model.js'),
      sh = await loadSpecies('deer', G.touch),
      s = 0.64,
      e = new Elk(sh, {
        kind: 'doe',
        layers: G.Q?.cow ?? 4,
        scale: s,
        tint: plain(0.58, 0.55, 0.51),
        lockCount: 0,
        ground: (x, z) => G.height(x * s, z * s) / s,
        x: 330,
        z: 330,
      });
    e.C.uSelf.value.set(0, 0, 0, 0);
    e.group.visible = false;
    G.scene?.add(e.group);
    e.rig.keep = T => T;
    prey = {
      e,
      s,
      kind: 'deer',
      dead: true,
      away: true,
      stays: true,
      hp: 0,
      max: 50,
      bull: false,
      since: 99,
      t: 0,
      dir: 0,
      gone: 0,
      left: 0,
      home: new V3(),
      look: 'the dead deer',
    };
    G.contacts?.meet?.([prey]);
    B.all.push(prey);
    if (B.want) lay(B.want.x, B.want.z);
  }
  function lay(x, z) {
    if (!prey) return (B.want = { x, z });
    B.want = null;
    const r = prey.e.rig;
    G.wounds?.clear?.(prey);
    r.dead = r.down = false;
    r.mode = null;
    r.v = 0;
    r.place(x / prey.s, z / prey.s, rnd(-3.1, 3.1));
    r.fight.die(Math.cos(r.yaw), -Math.sin(r.yaw), 'neck', 0.7);
    prey.away = false;
    prey.left = 190; // steps until it has come to rest: a few in each frame, unseen
    prey.marks = false;
    prey.e.group.visible = false;
    return (B.meal = prey);
  }
  function settle() {
    if (!prey || prey.away || !(prey.left > 0)) return;
    const n = Math.min(prey.left, 12);
    for (let i = 0; i < n; i++) prey.e.pose(1 / 60, still);
    prey.left -= n;
    prey.e.finish(1 / 60, null);
    prey.e.rig.events.length = 0;
    if (prey.left) return;
    // what it died of, and what has been eaten so far
    const r = prey.e.rig,
      s = prey.s;
    for (const [j, k] of [
      ['spine1', 1],
      ['spine2', 0.9],
      ['hips', 0.7],
      ['neck2', 0.6],
    ]) {
      const at = r.P[r.ix[j]];
      G.wounds?.add?.(
        prey,
        p
          .copy(at)
          .multiplyScalar(s)
          .setY(at.y * s + 0.3),
        dirV.set(0, -1, 0),
        k,
      );
    }
    prey.e.finish(1 / 60, null);
  }
  // where the bear stands to eat: at the back of the dead deer, not among its legs
  function seat(o) {
    const r = prey.e.rig,
      s = prey.s,
      a = r.P[r.ix.hips],
      c = r.P[r.ix.chest];
    let lx = 0,
      lz = 0;
    for (const L of r.legs) (lx += r.P[L.j[2]].x / 4), (lz += r.P[L.j[2]].z / 4);
    const mx = (a.x + c.x) / 2,
      mz = (a.z + c.z) / 2,
      l = Math.hypot(mx - lx, mz - lz) || 1,
      R = TABLE * b.s + 0.05;
    o.mx = mx * s;
    o.mz = mz * s;
    o.x = o.mx + ((mx - lx) / l) * R;
    o.z = o.mz + ((mz - lz) / l) * R;
    return o;
  }

  // ---- coming and going
  function edge(away = me, least = 45) {
    let best = null,
      bq = -1e9;
    const cam = G.cam?.position || p.set(X(me), 0, Z(me)),
      f = G.cam?.getWorldDirection?.(q) || q.set(0, 0, 1);
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * 6.283,
        s = nav.free(Math.sin(a) * (LIMIT - 7), Math.cos(a) * (LIMIT - 7), {}),
        d = Math.hypot(s.x - X(away), s.z - Z(away)),
        dx = s.x - cam.x,
        dz = s.z - cam.z,
        seen = (dx * f.x + dz * f.z) / (Math.hypot(dx, dz) || 1) > 0.5,
        v = -Math.abs(d - 66) * 0.05 - (d < least ? 4 : 0) - (seen ? 2 : 0) - (nav.wet(s.x, s.z) ? 3 : 0) + Math.random();
      if (v > bq) (bq = v), (best = s);
    }
    return best;
  }
  const mood = (m, o) => {
    if (B.mood === m) return;
    B.mood = m;
    G.fire('bear', { who: b, mood: m, ...o });
  };
  function send(o = {}) {
    if (!troop) return (asked = o), B;
    const eats = o.mood ? o.mood === 'carcass' : Math.random() < 0.55,
      far_ = o.from || edge(),
      at = o.x != null ? { x: o.x, z: o.z } : eats ? nav.free(far_.x * 0.76, far_.z * 0.76, {}) : null,
      r = b.e.rig;
    Object.assign(b, {
      away: false,
      dead: false,
      hp: b.max,
      gone: 0,
      since: 99,
      temper: 0,
      do: null,
      mode: 'walk',
      firm: 0,
      bluffs: 0,
      bouts: 0,
      sore: 0,
      tame: 0,
      rose: false,
      exit: null,
      haste: 0,
      bite: null,
      cool: 0,
    });
    r.dead = r.down = false;
    r.mode = null;
    r.acts.stop();
    G.wounds?.clear?.(b);
    if (eats) lay(at.x, at.z);
    else {
      if (prey) prey.away = true;
      B.meal = null;
    }
    const x = o.now && at ? at.x + 2.2 : far_.x,
      z = o.now && at ? at.z : far_.z,
      a = o.now ? Math.random() * 6.283 : Math.atan2(-x, -z);
    r.place(x / b.s, z / b.s, a);
    b.e.group.visible = false;
    snd?.want?.('bear');
    B.route = eats ? null : route(far_);
    B.leg = 0;
    B.stay = rnd(90, 150);
    B.t = 0;
    B.phase = eats ? 'meal' : 'roam';
    B.mood = null;
    mood(eats ? 'meal' : 'here');
    return B;
  }
  // along the far side of the meadow, with stops where something smells good
  function route(from) {
    const a = Math.atan2(from.x, from.z),
      side = Math.random() < 0.5 ? -1 : 1,
      out = [];
    for (let i = 1; i <= 4; i++) {
      const c = a + side * i * 0.62,
        R = LIMIT - 15 - 15 * Math.sin((i / 4) * Math.PI);
      out.push(
        Object.assign(nav.free(Math.sin(c) * R, Math.cos(c) * R, {}), { what: ['dig', 'sniff', 'dig', 'rear'][(Math.random() * 4) | 0], T: rnd(5, 11) }),
      );
    }
    return out;
  }
  function leave(why = 'gone', by = null) {
    if (B.phase === 'leave' || B.phase === 'away') return;
    B.phase = 'leave';
    B.t = 0;
    B.why = why;
    b.exit = edge(b, 0);
    b.haste = why === 'hurt' ? 7 : why === 'driven' ? 3.5 : 0;
    b.do = b.bite = null;
    b.mode = 'walk';
    b.e.rig.latch = 0;
    if (why !== 'gone') G.fire('driven', { who: 'bear', by, how: why });
    mood('leave');
  }

  // ---- what bothers it
  // whoever is nearest; the player's kind a little before the smaller ones
  function bother() {
    let o = null,
      best = 1e9;
    for (const h of crowd) {
      if (h === b || h.dead || h.away || !h.e?.rig || h.kind === 'fox') continue;
      const d = far(h, b) + (h.me ? 0 : h.kind === 'wolf' ? 4 : 8);
      if (d < best) (best = d), (o = h);
    }
    return o;
  }
  // It fights beside its meal, not on it: whatever its feet were told, near the dead deer they are told to take it out of there first
  function beside(h, o) {
    if (!B.meal || !o || h.dines || h.e.rig.mode) return o;
    const R = prey.e.rig,
      s = prey.s,
      k = 1 / (h.s * h.pace);
    let dx = 9,
      dz = 0,
      d = 9;
    const near = (x, z, thick) => {
        const a = X(h) - x * s,
          b = Z(h) - z * s,
          l = Math.hypot(a, b) - thick;
        if (l < d) (d = l), (dx = a), (dz = b);
      },
      a = R.P[R.ix.hips],
      c = R.P[R.ix.chest];
    for (let i = 0; i < 4; i++) near(a.x + ((c.x - a.x) * i) / 3, a.z + ((c.z - a.z) * i) / 3, 0.2);
    for (const L of R.legs) near(R.P[L.j[2]].x, R.P[L.j[2]].z, 0.05), near(R.P[L.j[4]].x, R.P[L.j[4]].z, 0.05);
    near(R.P[R.ix.head].x, R.P[R.ix.head].z, 0.12);
    const need = 1.02;
    if (d > need + 0.25) return o;
    const out = Math.atan2(dx, dz),
      go = o.dir != null && o.speed > 0.55 ? Math.cos(o.dir - out) : 0;
    if (go > 0.25) return o; // it is on its way out already
    if (o.speed > 0.55 && o.dir != null) {
      // along its side then
      const a = wrap(o.dir - out);
      o.dir = out + (Math.sign(a) || 1) * Math.min(Math.abs(a), d < need ? 1 : 1.4);
      return o;
    }
    if (d > need) return o;
    o.face ??= o.dir ?? yaw(h);
    o.dir = out;
    o.speed = 1.1 * k;
    return o;
  }
  const looks = (o, h) => Math.abs(wrap(bearing(o, X(h), Z(h)) - yaw(o)));
  function feel(dt) {
    const o = (b.foe = b.do?.to && !b.do.to.dead ? b.do.to : bother()),
      z = B.meal ? ZONE.meal : ZONE.free,
      d = (b.gap = o ? far(o, b) : 99),
      v = o ? speed(o) : 0;
    let top = d > z[0] ? 0 : d > z[1] ? (0.5 * (z[0] - d)) / (z[0] - z[1]) : d > z[2] ? 0.5 + (0.5 * (z[1] - d)) / (z[1] - z[2]) : 1;
    if (v > 4.5 && d < z[0]) top = Math.min(1, top + 0.3); // somebody who runs about near it
    if (b.sore > 0 && d < 24) top = 1;
    if (b.tame > 0) top = Math.min(top, d < 3 ? 1 : d < 8 ? 0.55 : 0.25); // it has made its point
    if (B.phase === 'leave') top = Math.min(top, b.sore > 0 ? 1 : 0.4); // it goes, whoever stands there
    // does he go away, in metres a second? Backwards or forwards, that is the same to it
    if (o && b.eyed === o && d > 0.1) {
      const go = ((X(o) - b.ox) * (X(o) - X(b)) + (Z(o) - b.oz) * (Z(o) - Z(b))) / (d * dt);
      b.goes += (clamp(go, -9, 9) - b.goes) * (1 - Math.exp(-2.5 * dt));
    } else b.goes = 0;
    b.eyed = o;
    if (o) (b.ox = X(o)), (b.oz = Z(o));
    b.sore = Math.max(0, b.sore - dt);
    b.tame = Math.max(0, b.tame - dt);
    const k = top > b.temper ? (0.12 + 0.55 * (top - b.temper)) * level().fuse * (d < z[2] || b.sore > 0 ? 2.2 : 1) : -0.13;
    b.temper = clamp(b.temper + clamp(k * dt, -Math.abs(b.temper - top), Math.abs(b.temper - top)), 0, 1);
  }

  // ---- one frame
  let frightT = 0;
  function update(dt) {
    if (!troop || !(dt > 0)) return;
    settle();
    if (B.phase === 'away') {
      if (prey && !prey.away && !prey.e.group.visible && far(prey, me) > 40) {
        prey.away = true;
        B.meal = null;
      }
      return;
    }
    B.t += dt;
    crowd = [...G.every, ...(G.wild?.all || B.all)].filter(o => o.e?.rig && !o.away);
    if (!b.dead) {
      feel(dt);
      alarm(dt);
    }
    troop.update(dt, (h, dt) => {
      h.dines = false;
      const o = think(h, dt);
      if (!h.dines) h.sits = false;
      return beside(h, o);
    });
    // dead and still: that was its visit, and the meadow is free for others again
    B.still = b.dead ? (B.still || 0) + dt : 0;
    if ((b.away || B.still > 9) && B.phase !== 'away') B.phase = 'away';
  }
  // the herd wants no part of this
  function alarm(dt) {
    if ((frightT -= dt) > 0) return;
    frightT = 0.6;
    const hot = b.do && b.do.k !== 'rear';
    for (const h of G.all) {
      if (h.dead || h.away || h.locked || h.courted) continue;
      const d = far(b, h);
      if (d < (hot ? 17 : B.phase === 'meal' ? 8 : 13) && h.mode !== 'flee' && h.mode !== 'fight') G.herd.flee?.(h, 2.6 + Math.random(), b);
      else if (d < 42 && Math.random() < 0.14) G.herd.hear?.(X(b), Z(b), 0.5);
    }
  }
  const be = o => {
    const w = b.e.rig.be;
    for (const k in b.e.rig.spec.postures) w[k] = o?.[k] || 0;
  };
  function think(h, dt) {
    const r = h.e.rig;
    h.cool = Math.max(0, h.cool - dt);
    r.alert += (clamp(h.temper * 1.6, B.phase === 'meal' ? 0 : 0.15, 1) - r.alert) * (1 - Math.exp(-3 * dt));
    r.vigor = clamp(0.4 + h.hp / h.max, 0, 1);
    r.reach = null;
    // blowing and clacking of teeth, as long as it is cross
    if (h.temper > 0.6 && !r.mode && (h.say = (h.say ?? 1) - dt) < 0) {
      h.say = rnd(1.1, 2.4) - 0.7 * h.temper;
      voice(Math.random() < 0.55 ? 'jawPop' : 'huff', 0.9);
    }
    if (r.mode === 'hurt' || r.down) return told(h);
    if (h.do) {
      const o = act(h, h.do, dt);
      if (o) return o;
    }
    const o = h.foe,
      T = h.temper,
      hot = T > 0.96 || (h.sore > 0 && T > 0.5);
    if (o && hot && h.cool <= 0 && B.phase !== 'leave') {
      charge(h, o);
      return act(h, h.do, dt);
    }
    if (o && T > 0.55 && B.meal && B.phase === 'meal' && h.goes > 0.5 && h.gap < 13) {
      h.do = { k: 'trail', t: 0, to: o };
      return act(h, h.do, dt);
    }
    if (o && T > 0.62) {
      h.mode = 'fight';
      mood('warn', { to: o });
      be({ threat: 1 });
      return turnTo(h, told(h), bearing(h, X(o), Z(o)));
    }
    if (B.phase === 'leave') return leaving(h, dt);
    if (o && T > 0.3) {
      // who is that? From a distance it stands up to see
      h.mode = 'fight';
      mood('look', { to: o });
      if (!h.rose && h.gap > 9.5 && Math.abs(wrap(bearing(h, X(o), Z(o)) - yaw(h))) < 0.5) {
        h.rose = true;
        h.do = { k: 'rear', t: 0, T: rnd(3.6, 4.8), to: o };
        voice('huff', 0.7);
        return act(h, h.do, dt);
      }
      be({ broad: 1 });
      return turnTo(h, told(h), bearing(h, X(o), Z(o)));
    }
    h.mode = 'walk';
    if (T < 0.12 && B.phase === 'meal') mood('meal');
    return B.phase === 'meal' ? dine(h, dt) : roam(h, dt);
  }

  // ---- its own business
  function dine(h, dt) {
    if (!prey || B.meal !== prey) return roam(h, dt);
    h.dines = true;
    const s = seat((h.seat ??= {})),
      d = Math.hypot(s.x - X(h), s.z - Z(h)),
      face = bearing(h, s.mx, s.mz);
    if ((B.stay -= d < 1 ? dt : dt * 0.2) < 0 && h.near > 20) return leave('gone'), null;
    if (d > (h.sits ? 0.6 : 0.22)) {
      h.sits = false;
      be(null);
      // round the deer, not over it
      const to = Math.atan2(X(h) - s.mx, Z(h) - s.mz),
        at = Math.atan2(s.x - s.mx, s.z - s.mz),
        off = wrap(at - to);
      if (Math.abs(off) > 0.7 && Math.hypot(X(h) - s.mx, Z(h) - s.mz) < 4) {
        const c = to + Math.sign(off) * 0.8;
        return walk(h, s.mx + Math.sin(c) * 2.7, s.mz + Math.cos(c) * 2.7, WALK, dt, { stop: 0.1, past: prey });
      }
      return walk(h, s.x, s.z, d > 14 ? AMBLE : WALK, dt, { stop: 0.18, past: prey, face: d < 0.7 ? face : null });
    }
    h.sits = true;
    const o = turnTo(h, told(h), face);
    if (h.turning) be(null);
    else {
      // it looks up between mouthfuls
      const eats = B.t % 19 > 2.6;
      be({ eat: eats ? 1 : 0 });
      if (eats && h.e.rig.acts.w.eat?.w > 0.5) h.e.rig.reach = mouthful(h, s);
      if (eats && (h.chew = (h.chew ?? 2) - dt) < 0) {
        h.chew = 4.3;
        snd?.tear?.(0.5, troop.pan(h), troop.loud(h, 16) * 0.7);
      }
    }
    return o;
  }
  // Where its muzzle goes: into the flank of the deer, up and back with a piece of it, some chewing, and down again a little further along
  function mouthful(h, s) {
    const r = h.e.rig,
      t = r.acts.t,
      n = Math.floor(t / 4.3),
      at = t % 4.3;
    if (h.bit !== n || !h.spot) {
      h.bit = n;
      const along = ((n * 0.618) % 1) * 0.28 - 0.1,
        a = prey.e.rig.P[prey.e.rig.ix.hips],
        c = prey.e.rig.P[prey.e.rig.ix.chest],
        l = Math.hypot(c.x - a.x, c.z - a.z) || 1,
        // on its own side of the deer's back, where the skin turns down to it
        x = s.mx + ((c.x - a.x) / l) * along + (s.x - s.mx) * 0.09,
        z = s.mz + ((c.z - a.z) / l) * along + (s.z - s.mz) * 0.09,
        F = G.contacts?.form?.(prey);
      let y = G.height(x, z) + 0.75;
      if (F) for (; y > G.height(x, z) + 0.05 && F.depth(x, y, z, 127, skin) > 0.012; y -= 0.015);
      y += 0.055; // chin and nose reach further down than its front teeth
      (h.spot ??= new V3()).set(x, y, z).divideScalar(h.s);
    }
    const pull = ss(0.1, 0.4, at) * (1 - ss(1.2, 1.7, at)),
      up = ss(1.7, 2.1, at) * (1 - ss(3.6, 4.25, at)),
      l = Math.hypot(s.x - s.mx, s.z - s.mz) || 1,
      back = 0.05 * pull + 0.1 * up;
    return (h.goal ??= new V3())
      .copy(h.spot)
      .add(p.set(((s.x - s.mx) / l) * back, 0.05 * pull * (1 + 0.4 * Math.sin(t * 9)) + 0.2 * up, ((s.z - s.mz) / l) * back));
  }
  function roam(h, dt) {
    const to = B.route?.[B.leg];
    if (!to) return leave('gone'), null;
    if (h.pause > 0) {
      h.pause -= dt;
      be({ [to.what]: h.pause > 0.8 ? 1 : 0 });
      if (h.pause <= 0) B.leg++;
      return told(h);
    }
    if (Math.hypot(to.x - X(h), to.z - Z(h)) < 1.5) {
      h.pause = to.T;
      return told(h);
    }
    be(B.t % 13 < 2.4 ? { sniff: 0.7 } : null);
    return walk(h, to.x, to.z, WALK, dt, { stop: 0.5 });
  }
  function leaving(h, dt) {
    const e = (h.exit ??= edge(h, 0)),
      d = Math.hypot(e.x - X(h), e.z - Z(h)),
      gone = d < 5;
    h.haste = Math.max(0, h.haste - dt);
    be(null);
    if ((gone || h.near > 36) && (!h.e.group.visible || (gone && h.near > 28))) {
      h.away = true;
      h.e.group.visible = false;
      return null;
    }
    if (gone) h.exit = edge(h, 0);
    return walk(h, e.x, e.z, h.haste > 0 ? LOPE : h.near < 30 ? AMBLE : WALK, dt);
  }

  // ---- in anger
  // room between its chest and the nearest side of the other
  function room(h, o) {
    const dx = X(o) - X(h),
      dz = Z(o) - Z(h),
      l = Math.hypot(dx, dz) || 1,
      c = (Math.sin(yaw(o)) * dx + Math.cos(yaw(o)) * dz) / l;
    return l - Math.hypot(0.95 * c, 0.3) * o.s - 0.62 * h.s;
  }
  // Where can it get at him with that paw? The nearest of his flesh, trunk before neck and head before legs: h.flesh in the space of the
  // rig, h.mark where the paw has to go, seen from the body. Returns how many metres are missing
  // teeth: the same for its jaws, counted from the muzzle
  function aim(h, o, side, teeth = false) {
    const F = G.contacts?.form?.(o),
      r = h.e.rig,
      L = r.legs[side > 0 ? 1 : 3],
      f = (h.flesh ??= new V3()),
      m = (h.mark ??= { x: 0, y: 0, z: 0 });
    (teeth ? r.muzzle(p) : p.copy(r.P[L.j[0]])).multiplyScalar(h.s);
    const high = teeth ? 9 : (r.ground(r.pos.x, r.pos.z) + 1.4) * h.s; // what is up there is for its jaws, a paw would hit its own face first
    let best = 9;
    if (F) {
      for (let i = 0; i < F.hull.balls.length; i++) {
        const g = F.hull.balls[i].g;
        q.fromArray(F.c, i * 4);
        const R = F.c[i * 4 + 3],
          l = q.distanceTo(p) || 1,
          d = l - 0.7 * R + (g === TRUNK ? 0 : g === NECK ? 0.06 : g === HEAD ? 0.2 : 0.35) + 3 * Math.max(0, q.y - 0.6 * R - high);
        if (d < best) (best = d), f.copy(q).lerp(p, Math.min(1, R / l)), dirV.copy(q);
      }
      // that was a ball round one bone. From there inwards to the skin itself
      const was = F.wide,
        n = Math.ceil(f.distanceTo(dirV) / 0.045);
      F.wide = true;
      for (let i = 0; i < n && F.depth(f.x, f.y, f.z, 127, skin) > 0.045; i++) f.lerp(dirV, 1 / (n - i));
      F.wide = was;
    } else f.set(X(o), o.e.rig.pos.y * o.s + o.s, Z(o));
    f.divideScalar(h.s);
    const b = r.toBody(f),
      left = m => (Math.hypot(m.z - L.n.z, Math.max(0, Math.abs(m.x) - 0.3)) - REACH) * h.s;
    m.x = b.x;
    m.y = f.y - r.ground(f.x, f.z);
    m.z = b.z - 0.1; // its claws reach further than its toes
    if (teeth) return p.multiplyScalar(1 / h.s).distanceTo(f) * h.s;
    h.tight = false;
    const miss = left(m);
    if (!F || miss > 0.7) return miss;
    // Close by it depends on what stands in the way of the paw. Feelers straight ahead, at the heights a paw can reach, until they touch him
    const was = F.wide,
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw);
    let good = 9;
    F.wide = true;
    for (const [x, y] of LANES)
      for (let z = 1; z < 2.3; z += 0.06) {
        const X = r.pos.x + x * side * c + z * s,
          Z = r.pos.z - x * side * s + z * c,
          Y = r.ground(X, Z) + y;
        if (F.depth(X * h.s, Y * h.s, Z * h.s, 127, skin) > 0.045) continue;
        const k = Math.abs(z - 1.5) * (z < 1.5 ? 0.5 : 1) + 0.4 * Math.abs(y - 1.15) + 0.3 * Math.abs(x - 0.2);
        if (k < good) (good = k), (m.x = x * side), (m.y = y), (m.z = z - 0.1), f.set(X, Y, Z);
        break;
      }
    F.wide = was;
    // nothing there, or he is too close for a swing: that is one for the jaws
    h.tight = good > 8 || m.z < 1.05;
    return good > 8 ? Math.max(miss, 0.12) : left(m);
  }
  function charge(h, o) {
    // hit first, or somebody who still comes on when it has nothing left but its paws: that is no longer a bluff
    const comes = speed(o) > 0.5 && looks(o, h) < 1.1,
      real = h.sore > 0 || h.bluffs > level().firm + 2 || h.gap < 2.5 || (h.gap < 4.2 && comes);
    h.mode = 'fight';
    if (real) return strike(h, o);
    h.bluffs++;
    h.do = { k: 'charge', t: 0, to: o, d0: h.gap };
    voice('bearRoar', 1, 80);
    mood('bluff', { to: o });
    G.fire('tell', { who: h, to: o, t: 0.9 });
  }
  function strike(h, o, again = false) {
    if (!again) {
      h.bouts++;
      h.left = level().blows;
      h.spare = !o.me || o.hp > 30; // one who was still well when it began gets away with his life
      voice('bearRoar', 1, 80);
      mood('attack', { to: o });
    }
    const T = level().tell * rnd(0.95, 1.15) * (again ? 0.9 : 1);
    h.do = { k: 'tell', t: 0, T, to: o };
    G.fire('tell', { who: h, to: o, t: T });
  }
  function act(h, D, dt) {
    const r = h.e.rig,
      o = D.to,
      d = o ? far(h, o) : 99,
      face = o ? bearing(h, X(o), Z(o)) : yaw(h),
      v = o ? speed(o) : 0;
    D.t += dt;
    if (!o || o.away) return (h.do = null);
    r.lookAt = yaw(h) + clamp(wrap(face - yaw(h)), -1.2, 1.2);
    if (o.dead && D.k !== 'over') h.do = D = { k: 'over', t: 0, T: 5, to: o };

    if (D.k === 'rear') {
      be({ rear: D.t < D.T ? 1 : 0 });
      // it comes down at once when somebody is suddenly close
      if (d < 9.5 && D.t > 0.7) D.T = Math.min(D.T, D.t);
      if (D.t > D.T && !(r.acts.w.rear?.w > 0.06)) h.do = null;
      return told(h);
    }
    // the charge that is meant to end short of him
    if (D.k === 'charge') {
      be(null);
      D.ran = Math.max(D.ran || 0, v > 3.6 && looks(o, h) > 1.6 ? v : 0);
      if (D.ran && d < 13 && D.t > 0.7) {
        // who runs is prey
        h.left = level().blows;
        h.bouts++;
        h.spare = !o.me || o.hp > 30;
        mood('attack', { to: o });
        h.do = { k: 'go', t: 0, to: o };
        return told(h);
      }
      const left = room(h, o),
        stop = 2.2 + speed(h) * 0.17;
      if (left < stop && Math.abs(wrap(face - yaw(h))) < 0.7 && r.attack({ kind: 'slam' })) {
        h.do = { k: 'slam', t: 0, to: o, firm: 0, n: 0, ran: false, d0: d };
        return told(h);
      }
      if (D.t > 6 || d > 34) return (h.do = null), (h.cool = 3), (h.temper = 0.5), told(h);
      return walk(h, X(o), Z(o), left < stop + 0.5 ? 2 : Math.min(RUN * 0.86, 3 + D.t * 9), dt, {
        stop: 0.5,
        past: o,
        room: 0,
        on: B.meal ? B.all.slice(1) : true,
        sharp: true,
      });
    }
    // It has stopped before him, blows, and looks what he does. This is the moment that counts
    if (D.k === 'slam') {
      be({ threat: 1 });
      if (!D.said && r.t > 0.4) {
        D.said = true;
        snd?.thump?.(0.7, troop.pan(h), troop.loud(h, 45));
        voice('huff', 1.2);
        G.view?.shake?.(0.35 * troop.loud(h, 16) * (G.calm ? 0.35 : 1));
      }
      if (D.t > 0.5) {
        D.n += dt;
        if (v < 0.9 && looks(o, h) < 1.15) D.firm += dt;
        if (v > 3.6 && looks(o, h) > 1.6) D.ran = true;
      }
      if (D.ran && d < 14) return strike(h, o), told(h);
      if (d < 2.6 && D.t > 0.9) return strike(h, o), told(h);
      if (D.t < 2.9) return turnTo(h, told(h), face);
      h.do = null;
      h.cool = rnd(3, 4.5);
      if (o.me && D.firm > 0.68 * D.n) {
        h.firm++;
        h.temper = 0.62;
        if (h.firm >= level().firm) return leave('driven', o), null;
      } else {
        h.temper = 0.7;
        // he goes, and slowly: it sees him off
        if (d > D.d0 + 0.4 || h.goes > 0.4) return (h.do = { k: 'trail', t: 0, to: o }), told(h);
      }
      h.do = { k: 'yield', t: 0, T: rnd(4.6, 6.4), to: o, side: Math.random() < 0.5 ? 1 : -1 };
      return told(h);
    }
    // Nobody moved. It turns off to the side, walks some steps with its eyes on him, and stands there side-on, thinking about the next one
    if (D.k === 'yield') {
      const a = Math.atan2(X(h) - X(o), Z(h) - Z(o)) + 0.75 * D.side;
      h.temper = Math.min(h.temper, 0.72);
      if (d < 2.4 && D.t > 0.8 && speed(o) > 0.5) return strike(h, o), told(h);
      if (D.t > 0.8 && h.goes > 0.5) return (h.do = { k: 'trail', t: 0, to: o }), told(h);
      if (D.t > D.T || d > 16) h.do = null;
      be({ broad: d > 7.5 ? 1 : 0.3 });
      return d < 7.5 ? walk(h, X(o) + Math.sin(a) * 8.6, Z(o) + Math.cos(a) * 8.6, WALK * 1.45, dt, { stop: 0.3, past: B.meal }) : told(h);
    }
    if (D.k === 'trail') {
      const home = B.meal ? Math.hypot(X(h) - X(B.meal), Z(h) - Z(B.meal)) : 99;
      be({ threat: 0.7 });
      if (v > 3.6 && looks(o, h) > 1.6 && d < 12 && D.t > 0.8) return strike(h, o), told(h);
      if (home > LEASH && B.meal) {
        // that far from its meal it remembers it
        h.do = null;
        h.tame = 30;
        h.temper = 0.25;
        h.lure = rnd(9, 14);
        G.fire('driven', { who: 'bear', by: o, how: 'led' });
        h.do = { k: 'stand', t: 0, T: h.lure, to: o };
        return told(h);
      }
      if (d > 19 || D.t > 40 || (!B.meal && D.t > 9)) return (h.do = null), (h.temper = 0.3), told(h);
      if (v < 0.5 && d < 7) return (h.do = null), told(h);
      return walk(h, X(o), Z(o), d < 6.5 ? 0 : d < 9 ? WALK : AMBLE, dt, { stop: 6, past: o });
    }
    if (D.k === 'stand') {
      be({ broad: D.t > 2 ? 1 : 0, sniff: D.t > D.T * 0.6 ? 0.7 : 0 });
      if (D.t > D.T || h.sore > 0 || d < 5) h.do = null;
      return turnTo(h, told(h), face);
    }

    // the blows
    if (D.k === 'tell') {
      be({ threat: 1 });
      if (D.t > D.T && Math.abs(wrap(face - yaw(h))) < 0.6) h.do = { k: 'go', t: 0, to: o };
      else if (D.t > D.T + 1.4) h.do = null;
      return room(h, o) > 2.4 && D.t > 0.2 ? walk(h, X(o), Z(o), WALK, dt, { stop: 1, past: o }) : turnTo(h, told(h), face);
    }
    if (D.k === 'go') {
      be(null);
      const left = room(h, o),
        quick = speed(h),
        s = Math.sign(wrap(face - yaw(h))) || 1,
        side = quick < 5 && h.last && Math.abs(wrap(face - yaw(h))) < 0.25 ? -h.last : s,
        near = aim(h, o, side),
        bite = quick < 5 && (h.tight || (D.jaws ??= Math.random() < 0.3 ? 0.1 : 0.9) < D.t) ? aim(h, o, side, true) : 9,
        jaws = bite < 0.34,
        miss = jaws ? bite : near,
        away = B.meal ? Math.hypot(X(h) - X(B.meal), Z(h) - Z(B.meal)) : 0;
      // antlers and heads may keep the two apart: then it strikes from where it is
      if (
        (jaws || miss + (h.tight && quick < 5 ? 0.2 : 0) < (quick > 5 ? quick * 0.26 : 0.06 + quick * 0.1 + 0.3 * clamp(D.t - 1, 0, 1))) &&
        Math.abs(wrap(face - yaw(h))) < 0.55
      ) {
        const kind = quick > 5 ? 'maul' : jaws ? 'bite' : 'swat';
        if (!jaws && bite < 9) aim(h, o, side);
        if (r.attack({ kind, side, to: h.mark, go: clamp((jaws ? 0.4 : 0.75) + miss * 3, 0.35, 1.2) })) {
          h.last = r.side;
          h.do = { k: 'blow', t: 0, to: o, kind, hit: false };
          return told(h);
        }
      }
      if (D.t > 6 || d > 27 || away > 46) return over(h, o, 1.5), told(h);
      const lead = clamp(d / 14, 0, 0.5) * o.s * (o.pace || 1),
        R = o.e.rig;
      return walk(h, X(o) + Math.sin(R.yaw) * R.v * lead, Z(o) + Math.cos(R.yaw) * R.v * lead, clamp(left < 3 ? speed(o) + 4 : RUN, 3, RUN), dt, {
        stop: 0,
        past: o,
        room: -0.3,
        on: B.meal ? B.all.slice(1) : true,
        sharp: true,
      });
    }
    if (D.k === 'blow') {
      if (r.mode === 'attack' && r.t < 0.34) {
        aim(h, o, r.side, r.move === 'bite');
        if (r.move === 'bite') r.reach = h.flesh;
      }
      if (r.mode === 'attack') return walk(h, X(o), Z(o), 1.5, dt, { stop: 0.2, past: o, room: -0.3 });
      h.left--;
      h.bite = null;
      if (h.left > 0 && !o.dead && d < 6.5 && !o.e.rig.down && !(o.me && h.spare && o.hp < 14)) strike(h, o, true);
      else over(h, o, D.hit ? 3.4 : 2);
      return told(h);
    }
    // over him, or where he was. It does not go on with somebody who lies still
    if (D.k === 'over') {
      be({ threat: D.t < D.T * 0.75 ? 0.8 : 0 });
      if (D.t > D.T) {
        h.do = null;
        h.temper = 0.45;
        h.tame = 9;
        h.sore = 0;
      }
      return turnTo(h, told(h), face);
    }
    return null;
  }
  function over(h, o, T) {
    h.cool = 4;
    h.do = { k: 'over', t: 0, T, to: o };
    h.e.rig.latch = 0;
  }

  // Called when everybody stands where he will stand in this frame: have claws or teeth met the skin?
  function land(h) {
    const D = h.do,
      r = h.e.rig,
      o = D?.to;
    if (!D || D.k !== 'blow' || r.mode !== 'attack' || !o || o.dead) return;
    G.contacts?.pair?.(h, o, {});
    const F = G.contacts?.form?.(o),
      M = r.spec.moves[r.move];
    if (h.bite) {
      const R = o.e.rig;
      q.copy(h.bite.at).applyQuaternion(R.Q[h.bite.j]).add(R.P[h.bite.j]).multiplyScalar(o.s);
      r.reach = (h.goal ??= new V3()).copy(q).divideScalar(h.s);
      if (q.distanceTo(r.muzzle(p).multiplyScalar(h.s)) > 0.4 || R.air) r.latch = 0;
      return;
    }
    if (D.hit || !F || r.t < M.hit[0] || r.t > M.hit[1] + 0.03) return;
    const i = r.side > 0 ? 1 : 3,
      C = r.spec.claw[1][1],
      was = F.wide;
    F.wide = true; // near is enough: the paw is thick, and has been pushed out of him already
    for (const j of M.claws ? (r.move === 'maul' ? [i, i ^ 2] : [i]) : [-1])
      for (let k = 0; k < (j < 0 ? 1 : 2) && !D.hit; k++) {
        if (j < 0) r.muzzle(p);
        else {
          const L = r.legs[j],
            t = L.j[4];
          k
            ? p
                .set(L.side * C[0], C[1], C[2])
                .applyQuaternion(r.Q[t])
                .add(r.P[t])
            : p.copy(r.P[t]);
        }
        p.multiplyScalar(h.s);
        if (F.depth(p.x, p.y, p.z, 127, skin) > (j < 0 ? 0.07 : k ? 0.06 : 0.11)) continue;
        D.hit = true;
        hit(h, o, p, skin, j < 0);
      }
    F.wide = was;
  }
  function hit(h, o, at, s, teeth) {
    const r = h.e.rig,
      R = o.e.rig,
      kind = r.move;
    at.x -= s.x * s.d;
    at.y -= s.y * s.d;
    at.z -= s.z * s.d;
    // a swung paw pushes across, the whole bear pushes on
    const a = r.yaw,
      side = kind === 'swat' ? -r.side * 0.8 : 0,
      ahead = kind === 'swat' ? 0.6 : 1;
    dirV.set(Math.sin(a) * ahead + Math.cos(a) * side, 0.05, Math.cos(a) * ahead - Math.sin(a) * side).normalize();
    const along = ((at.x - X(o)) * Math.sin(R.yaw) + (at.z - Z(o)) * Math.cos(R.yaw)) / o.s,
      region = along > 0.75 ? 'neck' : along > 0.3 ? 'shoulder' : along < -0.4 ? 'rump' : 'flank',
      front = Math.cos(wrap(Math.atan2(X(h) - X(o), Z(h) - Z(o)) - R.yaw)) > 0,
      small = o.s < 0.75 || o.calf,
      base = (kind === 'maul' ? 34 : kind === 'swat' ? 27 : 15) * level().dmg * rnd(0.9, 1.12) * (o.me ? 1 : 1.35);
    // it could kill with every one of these. It does so only to somebody who comes back for more
    const keep = o.me ? (h.spare ? 5 : 0) : o.calf ? 1 : 0,
      dmg = Math.min(base, Math.max(0.5, o.hp - keep));
    h.tame = 0;
    if (teeth) {
      const j = R.ix[along > 0.5 ? 'neck2' : along < -0.3 ? 'hips' : 'spine2'];
      r.latch = 0.4;
      h.bite = { j, at: new V3().copy(at).divideScalar(o.s).sub(R.P[j]).applyQuaternion(R.Q[j].clone().invert()) };
      snd?.bite?.(troop.pan(h), troop.loud(h), h);
    } else voice('huff', 1);
    if (o.me) G.needs?.spend?.(o, 0.16);
    G.rival.harm(o, dmg, dirV, kind === 'maul' ? 1.4 : teeth ? 0.4 : 1, front, h, {
      p: at.clone(),
      region,
      kind: teeth ? 'bite' : 'claw',
      how: teeth ? null : kind === 'maul' || small ? 'thrown' : 'stagger',
    });
    if (o.dead) G.fire('kill', { who: h, prey: o });
  }

  // ---- being hit itself
  G.on?.('hit', e => {
    if (e.to !== b || !b || b.dead) return;
    b.bite = null;
    b.e.rig.latch = 0;
    if (e.dmg > 4) voice(e.dmg > 16 ? 'bearRoar' : 'huff', 0.9);
    if (b.hp < b.max * 0.45) return leave('hurt', e.by);
    if (!e.by) return;
    // it does not back off from antlers. It turns on whoever carries them
    b.sore = 9;
    b.temper = 1;
    b.tame = b.cool = 0;
    b.foe = e.by;
    if (B.phase === 'leave') B.phase = B.meal ? 'meal' : 'roam';
    if (!b.do || !/^(tell|go|blow)$/.test(b.do.k)) strike(b, e.by);
  });
  G.on?.('down', e => {
    if (e.who !== b) return;
    b.do = b.bite = null;
  });

  // ---- the second half of the frame, and the picture
  function finish(dt) {
    if (B.phase !== 'away') troop?.finish(dt);
  }
  function show() {
    late = true;
    if (!troop) return;
    troop.show();
    if (!prey) return;
    const e = prey.e,
      cam = G.cam?.position;
    if (!cam || prey.away || prey.left > 0) return (e.group.visible = false);
    const d = Math.hypot(X(prey) - cam.x, Z(prey) - cam.z);
    e.group.visible = d < 90 && inView(d, cam);
    if (!e.group.visible) return;
    e.shade(far(prey, me) < 15);
    e.setDetail(d < 9 ? 1 : 2, d > 20 ? 0 : (G.Q?.cow ?? 4), 2);
  }
  function inView(d, cam) {
    if (d < 5 || !G.cam.getWorldDirection) return true;
    G.cam.getWorldDirection(q);
    return ((X(prey) - cam.x) * q.x + (Z(prey) - cam.z) * q.z) / d > 0.2;
  }
  void late;
  return B;
}
