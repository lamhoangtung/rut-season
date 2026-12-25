// Bison: an old bull and a cow or two. They graze their way over the open meadow, roll in the dust, lie and chew, and take no notice of
// anybody who keeps his distance. Whoever does not is told so in plain steps: the head comes up, then the tail; it blows, paws and shakes
// its head; and then it comes. The charge is short, straight and very fast. It can be sidestepped, it cannot be stopped.
import * as THREE from 'three';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { loadSpecies, makeTroop, plain, threats, spotOf, escape, regard, placeNear, setDown, shores, X, Z, far } from './graze-model.js';
import { woolly } from './wool.js';
import { LIMIT } from './world.js';

// how a bison goes: the head hangs from the hump, short steps close to the ground, a long time on every foot, a rocking gallop
const STYLE = { neck: -47, head: -27, spine: 0.7, fold: 0.72, top: 12.5, duty: 1.06, rate: 0.96 };
const WHO = [
  { breed: 'bisonbull', scale: 1.22, look: 'the old bull bison', tint: [0.58, 0.57, 0.55], self: [0, -0.2, 0, 0], hp: 420, short: 1 },
  { breed: 'bisoncow', scale: 1.02, look: 'the bison cow', tint: [0.59, 0.575, 0.555], self: [0.05, -0.3, 0, 0], hp: 300, short: 0.75 },
  { breed: 'bisoncow', scale: 0.97, look: 'the light bison cow', tint: [0.62, 0.605, 0.575], self: [-0.03, -0.1, 0, 0], hp: 280, short: 0.6 },
];
const SEE = 13, // metres: it knows you are there
  MIND = 7.5, // it minds
  RUN = 13, // the longest charge
  TOLD = 2.8, // seconds of full warning, tail up and head down, before it may charge the player
  CALM = [7, 10], // and how long all of them leave the player in peace after a charge
  FIRM = 0.06; // who leans on a ton of bison is pushed back himself: this is its share of the way two bodies give, an elk's is 1
const rnd = (a, b) => a + (b - a) * Math.random();
const stand = { dir: null, speed: 0, face: null },
  DEG = Math.PI / 180,
  ROLLS = true;

export function makeBison(G) {
  const { snd } = G,
    B = { phase: 'graze', x: 30, z: 40, t: 60, t0: 0 };
  let troop = null,
    asked = null;
  const D = {
    all: [],
    band: B,
    update,
    finish: dt => troop?.finish(dt),
    show: () => troop?.show(),
    send,
    ready: loadSpecies('bison', G.touch)
      .then(begin)
      .catch(e => console.warn('No bison today:', e.message)),
  };
  const me = () => G.pl,
    others = () => troop.others(),
    herdNear = p => G.all.reduce((d, h) => Math.min(d, Math.hypot(X(h) - p.x, Z(h) - p.z)), 1e9);

  function begin(sh) {
    troop = makeTroop(G, sh, think, { apart: 1 });
    const a = asked || meadow();
    B.x = a.x;
    B.z = a.z;
    for (const w of WHO.slice(0, G.touch ? 2 : 3)) {
      const p = placeNear(G, null, a.x, a.z, 0, 7, D.all, 4) || a,
        h = troop.add(w.breed, p.x, p.z, {
          kind: 'bison',
          scale: w.scale,
          pace: Math.sqrt(1 / w.scale) * 0.96,
          style: STYLE,
          tint: plain(...w.tint),
          self: w.self,
          hp: w.hp,
          look: w.look,
          lockCount: 0, // it has wool of its own
        }),
        long = G.Q.locks && woolly(h.e, sh, { count: G.touch ? 2400 : 5200, tint: plain(...w.tint) });
      if (long) h.dress = k => long(k * h.s);
      // horns: black, grey where they are worn
      h.e.antlers?.material.color.setRGB(0.34, 0.31, 0.29, THREE.LinearSRGBColorSpace);
      Object.assign(h, { short: w.short, temper: 0, told: 0, pawed: false, tail: 0, tailT: 0, lead: w === WHO[0], solo: true, firm: FIRM });
      hang(h);
      rolls(h);
      D.all.push(h);
    }
    return D;
  }
  // The elk's acts say where head and neck go in an elk's angles. A bison's neck does not come up that far: whatever is asked of it is
  // brought down to what its spine allows, and the tail is raised here because the acts begin each tick with a tail at rest
  function hang(h) {
    const r = h.e.rig,
      A = r.acts,
      pose = A.pose;
    let up = 0,
      n = 0;
    A.pose = (po, dt) => {
      pose.call(A, po, dt);
      if (po.neck > -14) po.neck = -14 + (po.neck + 14) * 0.27;
      if (po.head > -56) po.head = -56 + (po.head + 56) * 0.42;
      // lying down it would lay its beard into the ground: chin up, as far as it takes
      const low = r.mode === 'act' && /^(lie|roll|rise)$/.test(A.name) && r.shape?.pts;
      if (low && n++ % 3 === 0) {
        const y = r.fight.lowest(0, 0, []);
        if (y < 9) up = clamp(up + clamp(0.015 - y, -0.03, 0.1) * 500 * dt, 0, 38);
      } else if (!low) up *= Math.exp(-2.5 * dt);
      if (up > 0.05) (po.neck += 0.5 * up), (po.head += 0.8 * up);
      h.tail += (h.tailT - h.tail) * (1 - Math.exp(-3.5 * dt));
      A.f.tail += h.tail;
    };
  }
  // From its bed it throws itself on its side, works its back into the ground with the legs kicking in the air, comes back, and often does it
  // once more. An act like those of the elk (js/elk-acts.js), for this animal only: there the trunk lies on its belly, here on whatever
  // is lowest at the moment, flank or hump, measured on its solid shape in every tick
  function rolls(h) {
    const r = h.e.rig,
      A = r.acts,
      b = A.b,
      belly = b.keel,
      pose = A.pose,
      REST = 0.012, // the wool is pressed that flat
      AIR = [
        // hind legs and forelegs: drawn up, stretched, and halfway
        [
          [-38, 22, -40, -26, -10],
          [-4, 26, -6, 6, 14],
          [-24, 34, -18, -6, 6],
        ],
        [
          [22, -46, 52, 78, 92],
          [-8, -22, 4, 16, 24],
          [8, -40, 30, 48, 58],
        ],
      ];
    A.do_roll = function () {
      this.down = 2;
      b.keel = [];
      const S = (this.q = {
        sd: this.lead,
        again: Math.random() < 0.6 ? 1 : 0,
        T: rnd(5.6, 7),
        y: b.c.y.v,
        r0: b.c.roll.v,
        ph: rnd(0, 6),
        k: 0,
        hy: 0,
        low: null,
        bed: null,
      });
      // how the legs lay before, to put them back
      S.bed = b.legs.map(g => ({ a: Array.from(g.a1, x => x / DEG), ab: g.ab1 / DEG, sit: Array.from(g.sit), out: g.out1 / DEG, next: rnd(0, 0.3) }));
    };
    A.on_roll = function (dt) {
      const S = this.q,
        t = this.r.t,
        k = (S.k = ss(0.45, 1.7, t) * (1 - ss(S.T - 2.1, S.T - 0.75, t))),
        up = ss(0.55, 1, k);
      S.ph += dt * 4.6;
      const work = up * Math.sin(S.ph),
        tilt = lerp(S.r0 * S.sd, 88 + 13 * work, k); // degrees over to the side it lies on
      b.c.roll.aim(S.sd * tilt, 14);
      b.c.lat.aim(S.sd * (0.05 + 0.3 * DEG * (tilt - S.r0 * S.sd)), 14); // it rolls, it does not slide
      b.c.twist.aim(S.sd * (15 * (1 - k) + 5 * work), 8);
      b.c.pitch.aim(2.5 * up * Math.sin(S.ph * 0.5), 6);
      b.c.neck.aim(lerp(34, 14, k), 5);
      b.c.head.aim(lerp(-24, -34, k), 5);
      // the trunk rests on its lowest point
      const low = Math.min(r.fight.lowest(2, 2, []), r.fight.lowest(1, 1, []) + 0.02),
        head = r.fight.lowest(0, 1, []);
      if (low < 9) {
        const sinks = S.low == null || !(dt > 0) ? 0 : clamp((low - S.low - S.went) / dt, -1.5, 1.5) * dt, // what the turning alone does to it by the next tick
          go = clamp(REST + 0.12 * k * (1 - k) - low - sinks, -0.9 * dt, 0.05) * ss(0.02, 0.2, k);
        S.y += go;
        S.went = go;
        S.low = low;
      }
      const home = t > 2 ? 1 - ss(0, 0.12, k) : 0;
      S.y0 ??= S.y;
      b.start('y', lerp(S.y, S.y0, home));
      // seen from a body on its side, up and down is left and right: the head is held just clear of the ground
      S.hy = clamp(S.hy + clamp(0.03 - head, -0.12, 0.12) * (head < 0.03 ? 420 : 130) * dt, -10, 60) * (k > 0.02 ? 1 : 0);
      b.c.lookY.aim(-S.sd * S.hy * k * k, 12);
      b.c.lookR.aim(0, 6);
      this.f.shut = 0.5 * up;
      this.f.ear -= 0.4 * k;
      this.f.tail += 0.5 * up * Math.max(0, Math.sin(S.ph * 1.7));
      b.legs.forEach((g, i) => {
        const o = S.bed[i];
        // the legs on the side it goes over must be out of the way before the trunk comes down there: drawn up, and tipped to the upper side
        const turns = t < 1.7 || t > S.T - 2.4;
        if (t > S.T - 1.0) {
          if (!o.home) (o.home = true), g.pose(o.a, o.ab, 0.95, o.sit, o.out);
          return;
        }
        if (turns && g.L.side === S.sd) {
          if (o.up !== t > 2) (o.up = t > 2), (o.t = 0), g.pose(AIR[g.L.front ? 1 : 0][0], -24 * S.sd, 0.42, null, 0);
          return;
        }
        if (t < 0.5 + o.next) return;
        if ((o.t = (o.t ?? 0) - dt) > 0) return;
        const n = (o.n = ((o.n ?? (Math.random() * 3) | 0) + 1 + ((Math.random() * 2) | 0)) % 3);
        o.t = rnd(0.42, 0.75);
        g.pose(AIR[g.L.front ? 1 : 0][n], -rnd(4, 14) * S.sd, o.t + 0.08, null, 0);
      });
      if (t < S.T) return;
      b.keel = belly;
      if (S.again) {
        this.begin('roll');
        this.q.again = 0;
      } else {
        this.then = ['shake', {}];
        this.begin('rise', { after: false });
      }
    };
    A.pose = (po, dt) => {
      pose.call(A, po, dt);
      if (A.name === 'roll') po.follow = Math.max(po.follow || 0, A.q.k);
      else if (b.keel !== belly) b.keel = belly; // broken off in the middle of it
    };
  }
  const rolling = h => h.e.rig.mode === 'act' && h.e.rig.acts.name === 'roll';
  // level enough and nobody near: it may throw itself on its side
  function smooth(h) {
    const y = G.height(X(h), Z(h));
    for (let a = 0; a < 6.2; a += 0.785) if (Math.abs(G.height(X(h) + 1.7 * Math.sin(a), Z(h) + 1.7 * Math.cos(a)) - y) > 0.13) return false;
    return troop.room(h) > 1.5 && !!h.e.rig.shape?.pts;
  }
  // open ground, in sight of the player but not in the way
  function meadow() {
    const m = me() ? spotOf(me()) : { x: 0, z: 0 };
    let best = { x: 34, z: 38 },
      bq = -1e9;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283,
        r = rnd(12, LIMIT - 20),
        p = G.herd.nav.free(Math.sin(a) * r, Math.cos(a) * r, {}),
        d = Math.hypot(p.x - m.x, p.z - m.z);
      let open = 0;
      for (let k = 0; k < 6; k++) if (G.herd.nav.clear(p.x, p.z, p.x + Math.sin(k * 1.05) * 8, p.z + Math.cos(k * 1.05) * 8, 2)) open++;
      const q =
        open * 0.35 -
        Math.abs(d - 38) * 0.05 +
        G.world.forage(p.x, p.z) -
        (G.herd.nav.wet(p.x, p.z) ? 9 : 0) -
        (Math.abs(p.x - G.roadX(p.z)) < 13 ? 4 : 0) -
        (herdNear(p) < 16 ? 2 : 0) -
        Math.hypot(p.x - B.x, p.z - B.z) * 0.015 +
        Math.random();
      if (q > bq) (bq = q), (best = p);
    }
    return best;
  }
  // ---- called from outside: { x, z } where to, now: at once
  function send(o = {}) {
    if (o.x != null) {
      if (!troop) asked = o;
      Object.assign(B, { phase: o.phase || 'graze', x: o.x, z: o.z, t: o.time || 90 });
      if (o.now && troop)
        D.all.forEach((h, i) => {
          setDown(G, h, o.x + Math.sin(i * 2.4) * 4, o.z + Math.cos(i * 2.4) * 4, o.yaw ?? Math.random() * 6.28, D.all.slice(0, i));
          Object.assign(h, { way: null, spot: null, mode: 'graze', temper: 0 });
        });
    }
    return D.all;
  }

  // ---- the day of a bison: mostly grass
  function plan(dt) {
    if ((B.t -= dt) > 0) return;
    for (const h of D.all) h.spot = h.bank = null;
    const u = Math.random(),
      p = B.phase;
    B.t0 = G.time;
    if (p === 'graze' && u < 0.3) Object.assign(B, { phase: 'dust', t: rnd(40, 60), roller: D.all[(Math.random() * D.all.length) | 0] });
    else if (p === 'graze' && u < 0.6) Object.assign(B, { phase: 'rest', t: rnd(70, 130) });
    else if (p === 'graze' && u < 0.75 && toCreek()) return;
    else Object.assign(B, { phase: 'graze', t: rnd(70, 130), ...meadow() });
  }
  function toCreek() {
    let best = null,
      bq = -1e9;
    for (const b of shores(G)) {
      const q = -Math.hypot(b.x - B.x, b.z - B.z) * 0.05 - (herdNear(b) < 9 ? 3 : 0) + Math.random() * 2;
      if (q > bq) (bq = q), (best = b);
    }
    if (!best) return false;
    Object.assign(B, { phase: 'creek', x: best.x, z: best.z, t: rnd(70, 100) });
    return true;
  }

  // ---- temper. It rises with somebody close by who does not go away, faster if he runs, calls or swings his antlers
  let look = 0;
  function watch(dt) {
    if ((look -= dt) > 0) return;
    const step = 0.2 - look;
    look = 0.2;
    const p = me(),
      r = p.e.rig;
    for (const h of D.all) {
      if (h.dead || h.away || h.mode === 'charge' || h.mode === 'run') continue;
      const x = X(h),
        z = Z(h),
        body = 1.1 * h.s;
      // the peace after a charge. It lasts longer for somebody who uses it to walk away
      const gap = Math.hypot(X(p) - x, Z(p) - z),
        leaves = gap - (h.gap ?? gap) > 0.4 * step;
      h.gap = gap;
      h.rest_ = Math.max(0, (h.rest_ || 0) - step * (leaves ? 0.4 : 1));
      // hunters: it does not run from wolves. It turns round and waits for them
      const foe = threats(G, x, z, 40).find(f => (f.kind === 'car' ? f.d < 16 : f.d < 26));
      let who = null,
        d = 99,
        gain = 0;
      if (foe) {
        who = foe.who;
        d = foe.d;
        h.at_ = { x: foe.x, z: foe.z };
        if (foe.kind === 'car') {
          // too big to charge. It leaves the road to it
          if (foe.d < 11 && foe.v > 6) return stampede(h, foe);
          gain = 0.12;
        } else gain = foe.d < MIND + 2 ? 0.75 : foe.d < 16 ? 0.35 : 0.1;
      }
      // whoever lies on the ground has had enough. When he gets up he is warned again first
      if (floored(p)) h.temper = Math.min(h.temper, 0.36);
      if (!p.dead && !floored(p)) {
        const q = Math.hypot(X(p) - x, Z(p) - z) - body,
          v = r.v * p.s,
          run = v > 3.2;
        if (q < (run ? SEE + 4 : SEE) && q < d) {
          who = p;
          d = q;
          h.at_ = { x: X(p), z: Z(p) };
          gain = q < MIND * h.short + 1 ? lerp(0.14, 0.62, ss(MIND, 2, q)) * (run ? 2.2 : 1) * (r.mode === 'attack' ? 2 : 1) : run && q < 9 ? 0.25 : -0.05;
        }
      }
      h.foe = who;
      h.d_ = d;
      h.temper = clamp(h.temper + (who ? gain : -0.12) * step * (gain > 0 ? h.short : 1), 0, 1.25);
      if (who === p) {
        // after a charge it stands, blows and watches
        if (h.rest_ > 0) h.temper = Math.min(h.temper, 0.36);
        // and the player is always told first, every time anew
        if (h.temper < 0.4) unwarn(h);
        else if (h.temper > 0.6 && h.tail > 0.7) h.told += step;
        if (!(h.told > TOLD && (h.pawed || h.told > 2 * TOLD)) || D.all.some(o => o.mode === 'charge')) h.temper = Math.min(h.temper, 0.97);
      }
      if (h.temper >= 1 && h.rest_ <= 0 && who && d < RUN && !(foe?.kind === 'car') && free(h, who)) charge(h, who);
    }
  }
  // none of its own stands in the line
  const free = (h, who) => {
    const dx = X(who) - X(h),
      dz = Z(who) - Z(h),
      l = Math.hypot(dx, dz) || 1;
    return !D.all.some(o => {
      if (o === h || o.away) return false;
      const x = X(o) - X(h),
        z = Z(o) - Z(h),
        on = (x * dx + z * dz) / l;
      return on > 0 && on < l + 3 && Math.abs(x * dz - z * dx) / l < 0.75 * (h.s + o.s);
    });
  };
  const unwarn = h => ((h.told = 0), (h.pawed = false));
  const floored = o => o.e.rig.mode === 'down' || !!o.e.rig.down;
  function charge(h, who) {
    if (rolling(h)) return;
    if (h.e.rig.mode && !G.herd.mind.act(h, null)) return;
    Object.assign(h, { mode: 'charge', foe: who, t: 0, ran: 0, hits: null, lined: false, way: null });
    blow(h, 1);
    G.fire('charge', { who: h, to: who });
    G.herd.hear?.(X(h), Z(h), 0.7, h);
  }
  function stampede(h, from) {
    const a = escape(G, h, from.x, from.z, 34);
    D.all.forEach((o, i) => {
      if (o.dead || o.mode === 'charge') return;
      const p = G.herd.nav.free(a.x + Math.sin(i * 2.1) * 4 * (i ? 1 : 0), a.z + Math.cos(i * 2.1) * 4 * (i ? 1 : 0), {});
      Object.assign(o, { mode: 'run', to: { x: p.x, z: p.z }, t: 9, wait: o === h ? 0 : rnd(0.1, 0.6), spot: null, bank: null, way: null });
    });
    Object.assign(B, { phase: 'graze', x: a.x, z: a.z, t: rnd(60, 100) });
    G.fire('spook', { who: h, from: from.who || null, kind: from.kind, x: X(h), z: Z(h) });
  }
  const blow = (h, k = 0.7) => {
      snd.bisonBlow?.(G.herd.side(h), G.herd.loud(h) * k, h);
      h.say.say('flinch', 0.3);
    },
    grunt = (h, k = 0.7) => snd.bisonGrunt?.(G.herd.side(h), G.herd.loud(h) * k, h);

  // ---- one bison, one moment
  const sp = (h, v) => v / (h.s * h.pace);
  function think(h, dt) {
    const r = h.e.rig,
      all = (h.crowd = others()),
      mind = G.herd.mind,
      down = mind.down(h);
    h.t += h.mode === 'charge' ? dt : 0;
    h.tailT = 0;
    if ((h.next = (h.next ?? rnd(4, 20)) - dt) < 0) {
      h.next = rnd(11, 32);
      if (G.herd.loud(h) > 0.02) grunt(h, rnd(0.4, 0.8));
    }
    if (rolling(h)) {
      // somebody comes too close: it makes haste to get up
      const S = r.acts.q;
      if (h.mode !== 'graze' || (h.foe && h.temper > 0.3)) (S.again = 0), (S.T = Math.min(S.T, Math.max(r.t + 1.5, 1.6)));
      return powder(h, dt), stand;
    }
    if (h.mode === 'charge') return charging(h, dt);
    if (h.mode === 'run') {
      if (h.wait > 0) return (h.wait -= dt), stand;
      h.tailT = 0.8;
      if ((h.t -= dt) < 0 || h.there_) (h.mode = 'graze'), (h.there_ = false);
      if (!mind.act(h, null)) return stand;
      const i = G.herd.nav.walk(h, h.to.x, h.to.z, { v: sp(h, 8.5), stop: 4, calm: false, slack: 3 }, dt, all);
      h.there_ = h.there;
      return i;
    }
    if (h.foe && h.temper > 0.04 && h.d_ < SEE + 5) {
      const i = facing(h, dt, down);
      if (i) return i;
    }
    if (B.phase === 'creek') return drinking(h, dt, all, down);
    if (B.phase === 'rest') return resting(h, dt, all, down);
    if (B.phase === 'dust' && h === B.roller) return dusting(h, dt, all, down);
    if (down) return mind.act(h, null), stand;
    return feeding(h, dt, all);
  }
  // it has been noticed: first the head, then the tail, then everything
  function facing(h, dt, down) {
    const T = h.temper,
      a = h.at_,
      r = h.e.rig,
      mind = G.herd.mind;
    if (T < 0.12) return null; // goes on with what it is doing; only the ears know
    if (down) {
      if (T < 0.3) return stand;
      mind.act(h, null);
      return stand;
    }
    h.heed = clamp(T * 2, 0.3, 1);
    h.tailT = ss(0.3, 0.6, T);
    if (r.mode === 'act' && r.acts.name === 'paw') return stand;
    if (!mind.act(h, null)) return stand;
    // the last word before a charge
    if (T > 0.62 && !h.pawed && h.tail > 0.6 && r.v < 0.3 && mind.act(h, 'paw', { n: 2 })) return (h.pawed = true), blow(h, 1), stand;
    if ((T > 0.36 || h.rest_ > 0) && (h.huff = (h.huff ?? 0.4) - dt) < 0) {
      h.huff = rnd(1.5, 2.8) * (1.4 - T * 0.6);
      blow(h, 0.6 + 0.4 * T);
      const p = r.P[r.ix.head];
      if (G.herd.loud(h) > 0.1)
        G.fx?.dust?.({ x: p.x * h.s + Math.sin(r.yaw) * 0.5, y: G.height(p.x * h.s, p.z * h.s) + 0.05, z: p.z * h.s + Math.cos(r.yaw) * 0.5 }, 3);
      if (T > 0.5 && r.v < 0.3 && Math.random() < 0.65 && mind.act(h, 'paw', { n: 2 })) return stand;
    }
    if (T > 0.45) h.say.say('refuse', 0.55);
    return regard(h, a.x, a.z, 0.5);
  }
  // Straight at him. For the first strides it still follows where he goes; from then on the line is fixed, and a step to the side is enough
  const nose = new THREE.Vector3(),
    push = new THREE.Vector3(),
    spot = new THREE.Vector3();
  function charging(h, dt) {
    const r = h.e.rig,
      T = h.foe,
      tr = T?.e?.rig,
      inp = (h.inp ??= { dir: null, speed: 0, face: null });
    h.heed = 1;
    h.tailT = 1;
    inp.face = null;
    if (!tr || T.away || (!h.hits && floored(T)) || (r.mode && r.mode !== 'attack')) return over(h), stand;
    const dx = X(T) - X(h),
      dz = Z(T) - Z(h),
      d = Math.hypot(dx, dz),
      to = Math.atan2(dx, dz),
      off = wrap(to - r.yaw);
    // turns to him on the spot first
    if (!h.lined) {
      inp.dir = r.yaw + clamp(off, -0.6, 0.6);
      inp.speed = d < 3.2 ? 0.35 : 0.6;
      if (h.t > 2.4) return over(h), stand;
      if (Math.abs(off) > 0.22) return inp;
      h.lined = true;
      h.aim = to;
      h.from = { x: X(h), z: Z(h) };
      h.t = 0;
    }
    const lock = ss(0.35, 0.9, h.t) * ss(8, 5, d);
    h.aim = h.aim + clamp(wrap(to - h.aim), -1, 1) * (1 - Math.exp(-6 * (1 - lock) * dt)) * (Math.abs(off) < 1.2 ? 1 : 0);
    inp.dir = r.yaw + clamp(wrap(h.aim - r.yaw), -0.5, 0.5);
    // two more steps after the blow if there is room for them, then he has made his point
    inp.speed = h.hits && blocked(h) ? 0 : sp(h, h.hits ? 2.4 : 9.6);
    if (h.hits && !inp.speed) r.v = Math.max(0, r.v - 22 * dt);
    // running into somebody is what he is here for: the shove that parts two animals who bump by accident does not stop him
    h.bump = 0.2;
    // the head goes down for the blow
    if (d < 5) h.say.say('refuse', 0.25);
    const v = r.v * h.s * h.pace,
      ran = Math.hypot(X(h) - h.from.x, Z(h) - h.from.z);
    strike(h, v);
    const wall =
      !G.herd.nav.clear(X(h), Z(h), X(h) + Math.sin(r.yaw) * 3.4, Z(h) + Math.cos(r.yaw) * 3.4, 1) ||
      G.world.water.depth(X(h) + Math.sin(r.yaw) * 3, Z(h) + Math.cos(r.yaw) * 3) > 0.3;
    if (wall || ran > RUN || (h.hits && ran > h.hits + 2) || (h.t > 1.2 && Math.abs(off) > 1.4) || h.t > 3.2) return over(h), stand;
    return inp;
  }
  // is there a body where its next step goes?
  function blocked(h) {
    const r = h.e.rig,
      sn = Math.sin(r.yaw),
      cs = Math.cos(r.yaw);
    for (const o of h.crowd) {
      if (o === h || o.away || !o.e?.rig) continue;
      const x = X(o) - X(h),
        z = Z(o) - Z(h),
        on = x * sn + z * cs;
      if (on > 0 && on < 2.2 * h.s && Math.abs(x * cs - z * sn) < 0.4 * h.s + 0.6 * o.s) return true;
    }
    return false;
  }
  // forehead and horns against whoever is in front, not only the one it meant. Standing nose to nose there is no room for a run:
  // then the head swings up out of the shoulders, which is enough
  function strike(h, v) {
    if (v < 2.6 && (h.hits || h.t < 0.3)) return;
    const r = h.e.rig,
      s = h.s,
      f = push.set(Math.sin(r.yaw), 0, Math.cos(r.yaw));
    nose
      .copy(r.P[r.ix.head])
      .multiplyScalar(s)
      .addScaledVector(f, 0.26 * s);
    for (const o of h.crowd) {
      if (o === h || o.dead || o.away || D.all.includes(o) || G.time - (o.gored ?? -99) < 5) continue;
      const q = o.e.rig,
        c = q.P?.[q.ix.chest],
        b = q.P?.[q.ix.hips];
      if (!c || !b) continue;
      // the nearest point of its trunk, from the root of the neck to the hips
      const k = o.s,
        ux = (c.x - b.x) * k * 1.25,
        uz = (c.z - b.z) * k * 1.25,
        l2 = ux * ux + uz * uz || 1,
        t = clamp(((nose.x - b.x * k) * ux + (nose.z - b.z * k) * uz) / l2, 0, 1),
        reach = 0.34 * s + v * 0.03;
      spot.set(b.x * k + ux * t, 0, b.z * k + uz * t);
      let gap = Math.hypot(spot.x - nose.x, spot.z - nose.z) - 0.3 * k;
      // whoever faces him is met at the head, and one with antlers a good deal earlier
      const face = q.P[q.ix.head],
        meets = -(f.x * Math.sin(q.yaw) + f.z * Math.cos(q.yaw));
      if (meets > 0.3) {
        const ahead = Math.hypot(face.x * k - nose.x, face.z * k - nose.z) - (0.2 + (o.me || o.bull ? 0.55 * meets : 0)) * k;
        if (ahead < gap) (gap = ahead), spot.set((face.x + c.x) * 0.5 * k, 0, (face.z + c.z) * 0.5 * k);
      }
      if (gap > reach || (spot.x - nose.x) * f.x + (spot.z - nose.z) * f.z < -0.1) continue;
      o.gored = G.time;
      // up and off to the side it is already on
      const side = Math.sign((spot.x - nose.x) * f.z - (spot.z - nose.z) * f.x) || 1,
        dir = new THREE.Vector3(f.x + f.z * 0.35 * side, 0, f.z - f.x * 0.35 * side).normalize(),
        light = clamp(0.8 / k, 0.7, 1.6);
      spot.y = G.height(spot.x, spot.z) + 0.95 * k;
      h.hits = Math.max(0.01, Math.hypot(X(h) - h.from.x, Z(h) - h.from.z));
      G.rival.harm?.(o, 9 + 2.2 * v, dir, clamp(0.75 + 0.11 * v, 1.32, 1.9) * light, t > 0.55, h, {
        p: spot.clone(),
        region: t > 0.8 ? 'shoulder' : t > 0.3 ? 'ribs' : 'rump',
        kind: 'charge',
        how: v > 4 ? 'thrown' : 'bowled',
      });
      r.v *= 0.62;
      r.s.nodS_v = (r.s.nodS_v || 0) + 150; // the head comes up out of the blow
      G.fx?.dust?.(spot, 8);
    }
  }
  function over(h) {
    h.mode = 'graze';
    h.t = 0;
    // it has said what it had to say, and so have the others
    const rest = rnd(...CALM);
    for (const o of D.all) (o.rest_ = Math.max(o.rest_ || 0, rest)), (o.temper = Math.min(o.temper, 0.36)), unwarn(o);
    h.hits = null;
    h.huff = 0.5;
    h.spot = null;
  }
  function feeding(h, dt, all) {
    const away = Math.hypot(X(h) - B.x, Z(h) - B.z);
    if (!h.spot || h.spot.t <= 0 || Math.hypot(h.spot.x - B.x, h.spot.z - B.z) > 17) {
      const near = away < 14 ? { x: (X(h) + B.x) / 2, z: (Z(h) + B.z) / 2 } : B,
        p = placeNear(G, h, near.x, near.z, 2.5, 10, all, 4.4);
      h.spot = p ? { ...p, t: rnd(14, 34), up: rnd(7, 16) } : { x: X(h), z: Z(h), t: 6, up: 5 };
      h.pauseT = rnd(0, 2);
      h.way = null;
    }
    const s = h.spot;
    if (h.pauseT > 0) return (h.pauseT -= dt), stand;
    if (Math.hypot(s.x - X(h), s.z - Z(h)) > (h.at === s ? 2.2 : 1.2)) {
      if (!G.herd.mind.act(h, null)) return stand;
      return G.herd.nav.walk(h, s.x, s.z, { v: sp(h, away > 24 ? 1.35 : 0.85), stop: 1.1 }, dt, all);
    }
    h.at = s;
    s.t -= dt;
    if ((s.up -= dt) < 0) {
      if (s.up < -(s.hold ??= rnd(2, 5))) (s.up = rnd(8, 18)), (s.hold = null);
      else return h.say.say('cud', 0.8), stand;
    }
    h.graze = 1;
    return stand;
  }
  // to an open place, down on the knees, rolls neck and shoulder in the dust, up again and shakes a cloud out of the coat
  function dusting(h, dt, all, down) {
    const mind = G.herd.mind;
    if (!h.spot?.dust) {
      const p = placeNear(G, h, X(h), Z(h), 1, 7, all, 4.6) || { x: X(h), z: Z(h) };
      h.spot = { ...p, dust: true, left: 1 + (Math.random() < 0.5 ? 1 : 0) };
      h.way = null;
    }
    const s = h.spot,
      r = h.e.rig;
    if (r.mode === 'act' && /^(wallow|rise|shake|lie|roll)$/.test(r.acts.name)) return powder(h, dt), stand;
    if (!s.there) {
      if (down || !mind.act(h, null)) return mind.act(h, null), stand;
      const i = G.herd.nav.walk(h, s.x, s.z, { v: sp(h, 1), stop: 1 }, dt, all);
      s.there = h.there;
      return i;
    }
    if (s.left <= 0 || r.mode) return feedingAt(h);
    if (troop.room(h) < 0.9) return (h.spot = null), feedingAt(h); // somebody has come too close for that
    // on its side if the ground is level there, otherwise only neck and shoulders
    if (s.rolls ?? (s.rolls = ROLLS && Math.random() < 0.7 && smooth(h))) {
      if (mind.act(h, 'lie', { bed: false, next: 'roll' })) s.left--, (s.rolls = false);
    } else if (mind.act(h, 'wallow')) s.left--;
    return stand;
  }
  // the ground is dry where they roll: it smokes from under the neck, and out of the wool when it shakes
  const SMOKE = { l: 1, s: 1, gs: 1, c: [0.8, 0.7, 0.56], a: 0.4, d: 1.7, glow: 0.7 };
  function powder(h, dt) {
    const r = h.e.rig,
      a = r.acts,
      rubs = (a.name === 'wallow' && a.q?.k === 'rub') || (a.name === 'roll' && a.q.k > 0.6);
    if (!(rubs || a.name === 'shake') || !G.fx?.puff || (h.smoke = (h.smoke || 0) - dt) > 0 || h.near > 60) return;
    h.smoke = 0.13;
    for (let i = 0; i < 2; i++) {
      const p = r.P[rubs ? (i ? r.ix.head : r.ix.chest) : Math.random() < 0.6 ? r.ix.chest : r.ix.hips],
        x = p.x * h.s + rnd(-0.45, 0.45),
        z = p.z * h.s + rnd(-0.45, 0.45),
        k = rubs ? 1 : 0.75;
      SMOKE.l = rnd(1.4, 3);
      SMOKE.s = 480 * k; // about half a metre across, and growing to two
      SMOKE.gs = 1300 * k;
      SMOKE.a = rnd(0.28, 0.42) * (rubs ? 1 : 0.8);
      spot.set(x, rubs ? G.height(x, z) + rnd(0.35, 0.8) : p.y * h.s + rnd(-0.2, 0.45), z);
      push.set(rnd(-0.9, 0.9), rnd(0.4, 1.2), rnd(-0.9, 0.9));
      G.fx.puff(spot, push, SMOKE);
    }
  }
  const feedingAt = h => ((h.graze = h.e.rig.mode ? 0 : 1), stand);
  function resting(h, dt, all, down) {
    const mind = G.herd.mind;
    if (!h.spot || h.spot.bed !== B.t0) {
      const p = placeNear(G, h, B.x, B.z, 1, 9, all, 4.8) || { x: X(h), z: Z(h) };
      h.spot = { ...p, bed: B.t0, sit: rnd(2, 12), end: rnd(3, 14) };
    }
    const s = h.spot;
    if (!down && h.at !== s && Math.hypot(s.x - X(h), s.z - Z(h)) > 1.4)
      return mind.act(h, null) ? G.herd.nav.walk(h, s.x, s.z, { v: sp(h, 0.9), stop: 1.2 }, dt, all) : stand;
    h.at = s;
    if (B.t < s.end) return mind.act(h, null), stand;
    if ((s.sit -= dt) < 0) {
      // its legs will lie beside it: not next to somebody
      const room = down ? 9 : troop.room(h);
      if (room < 1.2) h.spot = h.at = null;
      else mind.act(h, 'lie', { bed: room > 2 }); // and before that it likes to walk a small round
    } else h.say.say('cud', 0.8);
    return stand;
  }
  function drinking(h, dt, all, down) {
    const r = h.e.rig,
      W = G.world.water,
      mind = G.herd.mind;
    if (down) return mind.act(h, null), stand;
    if (!h.bank) {
      let best = null,
        bq = 1e9;
      for (const b of shores(G)) {
        if (Math.hypot(b.x - B.x, b.z - B.z) > 14) continue;
        const s = Math.sign(b.wx - b.x);
        let x = b.x - s * 2.5;
        for (let u = 0; u < 9 && W.depth(x, b.z) < 0.06; u += 0.15) x += s * 0.15;
        if (W.depth(x, b.z) < 0.05) continue;
        const px = x - s * 1.0 * h.s;
        let q = Math.hypot(px - X(h), b.z - Z(h)) * 0.2 + Math.random() * 0.5;
        for (const o of all) if (o !== h && Math.hypot((o.bank?.px ?? X(o)) - px, (o.bank?.z ?? Z(o)) - b.z) < 2.6) q += 20;
        if (q < bq) (bq = q), (best = { x, z: b.z, px, s });
      }
      if (!best) return feeding(h, dt, all);
      h.bank = { ...best, drink: rnd(18, 34) };
      h.way = null;
    }
    const b = h.bank;
    if (b.drink <= 0) return mind.act(h, null) ? regard(h, X(h) - b.s * 4, Z(h) + 1) : stand;
    const d = Math.hypot(b.px - X(h), b.z - Z(h)),
      to = Math.atan2(b.x - X(h), b.z - Z(h));
    if (!b.there) {
      if (!mind.act(h, null)) return stand;
      if (d > 0.4) return G.herd.nav.walk(h, b.px, b.z, { v: sp(h, d > 6 ? 1.2 : 0.6), stop: 0.35 }, dt, all);
      if (Math.abs(wrap(to - r.yaw)) > 0.22)
        return Object.assign((h.inp ??= {}), { dir: r.yaw + clamp(wrap(to - r.yaw), -0.34, 0.34), speed: 0.3, face: null });
      b.there = true;
    }
    b.at ??= { x: b.x, y: W.level(b.x, b.z), z: b.z };
    if (mind.act(h, 'drink', { at: b.at })) b.drink -= dt;
    return stand;
  }

  // ---- a dead bison lies for a long time; later another one has come
  function renew(h) {
    const cam = G.cam.position;
    if (h.gone < 150 || Math.hypot(X(h) - X(me()), Z(h) - Z(me())) < 34 || h.stays || h.e.group.visible) return;
    const p = meadow();
    if (Math.hypot(p.x - cam.x, p.z - cam.z) < 40) return;
    setDown(G, h, p.x, p.z, Math.random() * 6.28, D.all);
    Object.assign(h, { dead: false, gone: 0, hp: h.max, mode: 'graze', temper: 0, way: null, spot: null, bank: null });
    G.wounds?.clear?.(h);
  }
  function update(dt) {
    if (!troop || !(dt > 0)) return;
    plan(dt);
    watch(dt);
    troop.update(dt);
    for (const h of D.all) if (h.dead) renew(h);
  }

  G.on('bugle', ({ who }) => {
    if (who?.e) for (const h of D.all) if (!h.dead && far(h, who) < 12) h.temper = Math.min(0.95, h.temper + 0.3 * h.short);
  });
  G.on('hit', ({ to, by }) => {
    if (!D.all.includes(to) || to.dead) return;
    const p = by?.e ? by : null;
    if (!p) return stampede(to, { ...spotOf(me()), who: null, kind: 'hit' });
    if (p.me && floored(p)) return; // thrown against it: that was no attack
    // whoever does that is answered soon, but the player still sees it coming
    to.temper = p.me ? Math.max(to.temper, 0.7) : 1.25;
    to.rest_ = Math.min(to.rest_ || 0, p.me ? 2.5 : 0.5);
    to.foe = p;
    for (const o of D.all) if (o !== to && far(o, to) < 16) o.temper = Math.max(o.temper, 0.6);
  });
  return D;
}
