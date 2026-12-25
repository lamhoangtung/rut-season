// Mule deer: two or three does and a buck. They come out of the trees to drink when the light is low, feed along the edge of the meadow
// and lie up in between. They hear everything first: when a doe lifts her head, points her ears and stamps, something is coming.
// Pressed, they go off in high stiff bounds, all four feet at once, stop on open ground and look back.
import * as THREE from 'three';
import { clamp, wrap } from './elk-math.js';
import { loadSpecies, makeTroop, plain, threats, spotOf, escape, regard, placeNear, setDown, shores, X, Z, far } from './graze-model.js';
import { makeStot } from './stot.js';
import { LIMIT } from './world.js';

// how a deer goes: quicker steps than an elk, a neck held upright, a narrower, springier gallop
const STYLE = { neck: 13, head: -2, spine: 1.15, fold: 1.15, top: 17.5, duty: 0.92, rate: 1.04 };
const WHO = [
  { breed: 'doe', scale: 0.66, look: 'the old doe', tint: [0.6, 0.575, 0.545], self: [0, 0, 0, 0] },
  { breed: 'buck', scale: 0.72, look: 'the buck', tint: [0.575, 0.545, 0.51], self: [0.05, -0.1, 0, 0], hp: 65 },
  { breed: 'doe', scale: 0.62, look: 'the grey doe', tint: [0.6, 0.59, 0.575], self: [0.07, -0.35, 0, 0] },
  { breed: 'doe', scale: 0.585, look: 'the young doe', tint: [0.63, 0.59, 0.54], self: [-0.02, 0.3, 0, 0], hp: 40 },
];
// metres at which they no longer wait to see what it wants
const FLIGHT = { wolf: 25, bear: 24, cougar: 24, person: 34, car: 19 };
const NOTICE = { wolf: 58, bear: 48, cougar: 40, person: 60, car: 45 };
const rnd = (a, b) => a + (b - a) * Math.random();
const stand = { dir: null, speed: 0, face: null };

export function makeDeer(G) {
  const { snd } = G,
    B = { phase: 'edge', x: 52, z: -38, t: 30, alarm: 0, foe: null, calls: 0, quiet: 0 }; // the band: where it is going to be and what it is about
  let troop = null,
    asked = null;
  const D = {
    all: [],
    band: B,
    update,
    finish: dt => troop?.finish(dt),
    show: () => troop?.show(),
    send,
    ready: loadSpecies('deer', G.touch)
      .then(begin)
      .catch(e => console.warn('No deer today:', e.message)),
  };
  const hour = () => G.world.now?.hour ?? 18,
    low = () => {
      const h = hour();
      return (h > 4.5 && h < 9.5) || h > 16.5; // dawn, dusk and the hours round them
    };
  const me = () => G.pl,
    others = () => troop.others();

  function begin(sh) {
    troop = makeTroop(G, sh, think);
    const n = G.touch ? 3 : 4,
      a = asked || edge();
    B.x = a.x;
    B.z = a.z;
    for (const w of WHO.slice(0, n)) {
      const p = G.herd.nav.free(a.x + rnd(-4, 4), a.z + rnd(-4, 4)),
        h = troop.add(w.breed, p.x, p.z, {
          kind: 'deer',
          scale: w.scale,
          pace: Math.sqrt(1 / w.scale) * 0.94,
          style: STYLE,
          tint: plain(...w.tint),
          self: w.self,
          hp: w.hp || 50,
          look: w.look,
        });
      setDown(G, h, p.x, p.z, Math.random() * 6.28, D.all);
      h.stot = makeStot(h.e.rig, h.s * h.pace * h.pace);
      h.lead = w === WHO[0];
      h.nerve = rnd(0, 1);
      D.all.push(h);
    }
    return D;
  }
  // a place at the edge of the trees, not where the player stands
  function edge(away = me() && spotOf(me())) {
    let best = { x: 50, z: -40 },
      bq = -1e9;
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283,
        r = rnd(50, LIMIT - 11),
        p = G.herd.nav.free(Math.sin(a) * r, Math.cos(a) * r, {}),
        d = away ? Math.hypot(p.x - away.x, p.z - away.z) : 40,
        q =
          -Math.abs(d - 42) * 0.06 + 2 * G.world.forage(p.x, p.z) - (Math.abs(p.x - G.roadX(p.z)) < 12 ? 3 : 0) - (herdNear(p) < 14 ? 1.5 : 0) + Math.random();
      if (q > bq) (bq = q), (best = p);
    }
    return best;
  }
  const herdNear = p => G.all.reduce((d, h) => Math.min(d, Math.hypot(X(h) - p.x, Z(h) - p.z)), 1e9);
  // ---- called from outside: { x, z } where to, away: true sends them off
  function send(o = {}) {
    if (o.x != null) {
      if (!troop) asked = o;
      Object.assign(B, { phase: o.phase || 'edge', x: o.x, z: o.z, t: o.time || 90 });
      if (o.now && troop)
        D.all.forEach((h, i) => {
          h.stot.drop();
          setDown(G, h, o.x + Math.sin(i * 2.4) * 2.6, o.z + Math.cos(i * 2.4) * 2.6, o.yaw ?? Math.random() * 6.28, D.all.slice(0, i));
          h.way = h.spot = null;
          h.mode = 'graze';
        });
    }
    return D.all;
  }

  // ---- what the band does. One plan for all, each goes about it in its own way
  function plan(dt) {
    B.t -= dt;
    if (B.t > 0 || B.alarm > 0) return;
    for (const h of D.all) h.spot = h.bank = null;
    const p = B.phase;
    if (p === 'edge' && low()) {
      // down to the creek, where the bank is flat and nobody is standing
      const s = shores(G);
      let best = null,
        bq = -1e9;
      for (let i = 0; i < 24 && s.length; i++) {
        const b = s[(Math.random() * s.length) | 0],
          d = Math.hypot(b.x - B.x, b.z - B.z),
          m = Math.hypot(b.x - X(me()), b.z - Z(me())),
          q = -d * 0.03 - (m < 16 ? 4 : 0) - Math.abs(m - 26) * 0.03 - (herdNear(b) < 7 ? 3 : 0) + Math.random();
        if (q > bq) (bq = q), (best = b);
      }
      if (best) return Object.assign(B, { phase: 'creek', x: best.x, z: best.z, t: rnd(70, 110) });
    }
    if (p === 'creek') return Object.assign(B, { phase: 'meadow', t: rnd(60, 100), ...meadow() });
    if ((p === 'meadow' || p === 'edge') && Math.random() < (low() ? 0.25 : 0.65)) return Object.assign(B, { phase: 'rest', t: rnd(80, 150), ...edge() });
    return Object.assign(B, { phase: 'edge', t: rnd(60, 110), ...edge() });
  }
  // a stretch of grass near where they are, a little apart from the elk
  function meadow() {
    const h = D.all[0],
      p = placeNear(G, h, B.x, B.z, 9, 20, G.every, 7) || edge();
    return { x: p.x, z: p.z };
  }

  // ---- fright
  function alarm(h, foe, k) {
    // she saw it first
    const was = B.alarm;
    B.alarm = Math.max(B.alarm, k);
    B.foe = foe;
    if (was <= 0) {
      B.calls = 0;
      B.first = h;
      B.next = rnd(0.5, 1.1);
      for (const o of D.all) o.late = o === h ? 0 : rnd(0.15, 0.9);
    }
  }
  function stamp(h) {
    h.say.strike((h.foot = -(h.foot || 1)));
    h.thud = 0.44;
    B.calls++;
    G.fire('stamp', { who: h, at: { x: X(h), z: Z(h) }, from: B.foe?.who || null, x: B.foe?.x, z: B.foe?.z });
    G.herd.hear?.(X(h), Z(h), 0.4, h);
    if (B.calls % 2 === 0) snort(h);
  }
  function snort(h) {
    snd.deerSnort?.(G.herd.side(h), G.herd.loud(h), h);
    h.say.say('flinch', 0.4);
  }
  function bolt(h, from, kind, all = true) {
    const list = all ? D.all : [h],
      a = escape(G, h, from.x, from.z, 46);
    let told = false;
    list.forEach((o, i) => {
      if (o.dead || o.away) return;
      const run = o.mode === 'flee' && o.t > 1;
      o.mode = 'flee';
      o.t = rnd(5, 7.5);
      o.from = { x: from.x, z: from.z };
      if (run) return;
      told = true;
      const p = G.herd.nav.free(a.x + Math.sin(i * 2.1 + 0.6) * 3.4 * (i ? 1 : 0), a.z + Math.cos(i * 2.1 + 0.6) * 3.4 * (i ? 1 : 0), {});
      o.to = p;
      o.spot = o.bank = o.way = null;
      o.wait = o === h ? 0 : rnd(0.05, 0.45) + far(o, h) * 0.03;
      o.bounds = 4 + ((Math.random() * 4) | 0);
    });
    if (!told) return;
    B.alarm = Math.max(B.alarm, 7);
    B.foe = { ...from, kind, who: from.who };
    snort(h);
    Object.assign(B, { phase: 'edge', x: a.x, z: a.z, t: rnd(45, 80) });
    G.fire('spook', { who: h, from: from.who || null, kind, x: X(h), z: Z(h) });
    G.herd.hear?.(X(h), Z(h), 0.6, h);
  }
  // looks round five times a second for everybody
  let look = 0;
  function watch(dt) {
    B.alarm = Math.max(0, B.alarm - dt);
    B.quiet += dt;
    if ((look -= dt) > 0) return;
    look = 0.2;
    const p = me(),
      pr = p.e.rig;
    for (const h of D.all) {
      if (h.dead || h.away) continue;
      const x = X(h),
        z = Z(h),
        L = threats(G, x, z, 62);
      for (const f of L) {
        const fl = FLIGHT[f.kind] ?? 24,
          fast = f.kind === 'car' ? f.v > 7 : f.v > 6;
        if (f.d < fl * (fast ? 1 : 0.72)) {
          if (h.mode !== 'flee' || h.t < 1.5) bolt(h, f, f.kind);
          break;
        }
        // the nearer it is, the sooner somebody notices
        if (f.d < (NOTICE[f.kind] ?? 45) && Math.random() < 0.1 + 0.5 * (1 - f.d / NOTICE[f.kind])) {
          if (f.kind !== 'car' || f.d < 30) alarm(h, f, f.kind === 'car' ? 2.5 : 6);
          break;
        }
      }
      if (p.dead || h.mode === 'flee') continue;
      // the player: a walking elk is company, a running one is not
      const d = Math.hypot(pr.pos.x - x, pr.pos.z - z),
        vx = Math.sin(pr.yaw) * pr.v,
        vz = Math.cos(pr.yaw) * pr.v,
        closing = d > 0.1 ? (vx * (x - pr.pos.x) + vz * (z - pr.pos.z)) / d : 0,
        from = { x: pr.pos.x, z: pr.pos.z, who: p };
      if ((closing > 5.5 && d < 7 + closing * 1.5) || (pr.v > 4 && d < 8) || (pr.mode === 'attack' && d < 10)) bolt(h, from, 'elk');
      else if (pr.v > 3.4 && d < 26) alarm(h, { ...from, kind: 'elk', d }, 2.4);
      else if (d < 4.2 && closing > 0.2 && !h.aside) aside(h, pr.pos.x, pr.pos.z);
      // and the rest of the herd
      if (!h.aside && h.mode !== 'flee')
        for (const o of G.every) {
          if (o === p || o.away || o.dead) continue;
          const q = Math.hypot(X(o) - x, Z(o) - z);
          if (q > 9) continue;
          const v = o.e.rig.v * o.s;
          if ((v > 5 || o.mode === 'fight') && q < 8) aside(h, X(o), Z(o), 8, 3.4);
          else if (q < (o.bull ? 3.6 : 2.6) && v > 0.4) aside(h, X(o), Z(o));
          break;
        }
    }
  }
  // out of the way of somebody bigger, without making a thing of it
  function aside(h, x, z, d = 5, v = 1.7) {
    const p = placeNear(G, h, X(h) + (X(h) - x) * 1.1, Z(h) + (Z(h) - z) * 1.1, 0, d * 0.6, others(), 2.4, 8);
    if (p) h.aside = { x: p.x, z: p.z, t: 4.5, v };
  }

  // ---- one deer, one moment
  const sp = (h, v) => v / (h.s * h.pace); // metres per second in the world → what its rig counts in
  function think(h, dt) {
    const r = h.e.rig,
      all = (h.crowd = others());
    h.t = Math.max(0, h.t - dt);
    if (h.thud > 0 && (h.thud -= dt * h.pace) <= 0) snd.deerStamp?.(G.herd.side(h), G.herd.loud(h), h);
    if (h.mode === 'flee') return fleeing(h, dt, all);
    if (h.mode === 'look') {
      // open ground between them and it: now they want to know what it was
      h.heed = 1;
      if (h.t <= 0) h.mode = 'graze';
      return regard(h, h.from.x, h.from.z);
    }
    const mind = G.herd.mind,
      down = mind.down(h);
    if (B.alarm > 0 && B.foe && (h.late = (h.late || 0) - dt) <= 0) return alert(h, dt);
    if (h.aside) {
      const a = h.aside;
      a.t -= dt;
      if (a.t < 0) h.aside = null;
      else if (mind.act(h, null)) {
        h.heed = 0.6;
        const i = G.herd.nav.walk(h, a.x, a.z, { v: sp(h, a.v), stop: 0.6, calm: false }, dt, all);
        if (h.there) h.aside = null;
        return i;
      } else return stand;
    }
    if (B.phase === 'creek') return drinking(h, dt, all);
    if (B.phase === 'rest') return resting(h, dt, all, down);
    if (down) {
      mind.act(h, null);
      return stand;
    }
    return feeding(h, dt, all);
  }
  function alert(h, dt) {
    const r = h.e.rig,
      f = B.foe,
      p = f.who ? spotOf(f.who) : f;
    if (p?.x != null) (f.x = p.x), (f.z = p.z);
    h.heed = 1;
    h.graze = 0;
    if (!G.herd.mind.act(h, null)) return stand;
    // the one that saw it first tells the others, and everybody else who can read it
    if (h === B.first && f.kind !== 'car' && f.kind !== 'elk' && f.kind !== 'call') {
      if ((B.next -= dt) <= 0 && r.v < 0.6 && Math.abs(wrap(Math.atan2(f.x - X(h), f.z - Z(h)) - r.yaw)) < 1.5) {
        stamp(h);
        B.next = rnd(1.3, 2.6);
      }
    }
    return regard(h, f.x, f.z);
  }
  // In flight each keeps a lane of its own: how far to turn away from whoever runs close beside or just ahead
  function lane(h) {
    const yaw = h.e.rig.yaw,
      sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    let turn = 0;
    for (const o of D.all) {
      if (o === h || o.away || o.dead) continue;
      const dx = X(o) - X(h),
        dz = Z(o) - Z(h),
        d = Math.hypot(dx, dz),
        on = dx * sx + dz * sz;
      if (d > 4 || on < -1.6) continue;
      const side = dx * sz - dz * sx; // above 0 it is on the left, and a turn to the right is a smaller angle
      turn -= (Math.sign(side) || (D.all.indexOf(o) > D.all.indexOf(h) ? 1 : -1)) * (1 - d / 4) * 1.1;
    }
    return clamp(turn, -0.7, 0.7);
  }
  // nothing solid and no water on the next `u` metres in this direction
  const open = (h, yaw, u) => {
    const x = X(h),
      z = Z(h),
      sx = Math.sin(yaw),
      sz = Math.cos(yaw);
    if (Math.hypot(x + sx * u, z + sz * u) > LIMIT - 3 || !G.herd.nav.clear(x, z, x + sx * u, z + sz * u, 2)) return false;
    // as wide as it is itself, not only a line
    for (const o of G.world.solids) {
      const on = (o.x - x) * sx + (o.z - z) * sz;
      if (on > 0.3 && on < u + o.r && Math.abs((o.x - x) * sz - (o.z - z) * sx) < o.r + 0.4) return false;
    }
    for (let q = 2; q < u; q += 2.5) if (G.world.water.depth(x + sx * q, z + sz * q) > 0.1) return false;
    return true;
  };
  function fleeing(h, dt, all) {
    const r = h.e.rig,
      nav = G.herd.nav;
    h.heed = 1;
    h.stopped = false;
    if (h.wait > 0) {
      h.wait -= dt;
      return regard(h, h.from.x, h.from.z, 2.4);
    }
    if (!h.stot.on && !G.herd.mind.act(h, null)) return stand; // on its feet first
    const g = Math.hypot(X(h) - h.from.x, Z(h) - h.from.z),
      v = sp(h, g < 30 ? 8.6 : 6.4),
      inp = nav.walk(h, h.to.x, h.to.z, { v, stop: 3, calm: false, slack: 3 }, dt, all);
    if (inp.dir != null) inp.dir += lane(h);
    if (h.stot.on) {
      // up in the air it cannot turn, so it looks as far ahead as this bound and the next will take it
      if ((h.scan = (h.scan || 0) - dt) <= 0) {
        h.scan = 0.08;
        if (!open(h, r.yaw, 12.5)) h.stot.stop();
      }
      if (h.there || h.t <= 0) h.stot.stop();
      else h.stot.steer(inp.dir, clamp(v, 7, 11));
      return inp;
    }
    if (h.there || (h.t <= 0 && g > 26)) {
      h.mode = 'look';
      h.t = rnd(3, 6);
      return stand;
    }
    // out of the first strides into the bounce. Not into water, a fence or a neighbour: there it gallops
    if (h.bounds > 0 && !h.unseen && !(G.time - h.woke < 0.4) && !r.mode && inp.dir != null && Math.abs(wrap(inp.dir - r.yaw)) < 1.2) {
      const beside = D.all.some(o => o !== h && !o.away && Math.hypot(X(o) - X(h), Z(o) - Z(h)) < 1.7);
      if (!beside && open(h, inp.dir, 13) && open(h, r.yaw, 8)) {
        if (h.stot.go(h.bounds, clamp(v, 8, 10.6), rnd(0.6, 0.72))) h.bounds = 0;
      } else if (r.v > 7) h.bounds -= dt;
    }
    return inp;
  }
  function feeding(h, dt, all) {
    const r = h.e.rig,
      far_ = Math.hypot(X(h) - B.x, Z(h) - B.z);
    // the others drift along behind the old doe
    if (!h.spot || h.spot.t <= 0 || Math.hypot(h.spot.x - B.x, h.spot.z - B.z) > 13) {
      const near = far_ < 11 ? { x: (X(h) + B.x) / 2, z: (Z(h) + B.z) / 2 } : B,
        p = placeNear(G, h, near.x, near.z, 1.5, 7.5, all, 2.6);
      h.spot = p ? { ...p, t: rnd(9, 24), up: rnd(3, 8) } : { x: X(h), z: Z(h), t: 5, up: 3 };
      h.pauseT = far_ > 14 ? rnd(0, 2.5) : rnd(0, 0.6);
      h.way = null;
    }
    const s = h.spot;
    if (h.pauseT > 0) {
      h.pauseT -= dt;
      h.heed = 0.6;
      return stand;
    }
    if (Math.hypot(s.x - X(h), s.z - Z(h)) > (h.at === s ? 1.6 : 0.8)) {
      if (!G.herd.mind.act(h, null)) return stand;
      return G.herd.nav.walk(h, s.x, s.z, { v: sp(h, far_ > 26 ? 2.5 : far_ > 12 ? 1.15 : 0.8), stop: 0.7 }, dt, all);
    }
    h.at = s;
    s.t -= dt;
    // heads go up in turn; there is always somebody looking
    s.up -= dt;
    if (s.up <= 0) {
      if (s.up < -(s.hold ??= rnd(1.6, 4.2))) {
        s.up = rnd(3.5, 9);
        s.hold = null;
        s.look = null;
      } else {
        s.look ??= r.yaw + rnd(-1.1, 1.1);
        r.lookAt = s.look;
        h.heed = 0.75;
        return stand;
      }
    }
    h.graze = 1;
    return stand;
  }
  function resting(h, dt, all, down) {
    if (!h.spot || h.spot.bed !== B.t0) {
      const p = placeNear(G, h, B.x, B.z, 1, 6, all, 3) || { x: X(h), z: Z(h) };
      h.spot = { ...p, bed: B.t0, sit: rnd(1, 7) };
    }
    const s = h.spot;
    if (!down && Math.hypot(s.x - X(h), s.z - Z(h)) > 1.1 && !(h.at === s))
      return G.herd.mind.act(h, null) ? G.herd.nav.walk(h, s.x, s.z, { v: sp(h, 1.1), stop: 0.8 }, dt, all) : stand;
    h.at = s;
    if (B.t < 6 + h.nerve * 6 && down) {
      G.herd.mind.act(h, null);
      return stand;
    }
    if ((s.sit -= dt) < 0 && B.t > 20 && Math.hypot(X(me()) - X(h), Z(me()) - Z(h)) > 9 && !h.lead) G.herd.mind.act(h, 'lie');
    h.heed = h.lead ? 0.6 : 0.2;
    return stand;
  }
  function drinking(h, dt, all) {
    const r = h.e.rig,
      W = G.world.water;
    if (!h.bank) {
      // side by side along the same bank
      let best = null,
        bq = 1e9;
      for (const b of shores(G)) {
        if (Math.abs(b.z - B.z) > 9 || Math.hypot(b.x - B.x, b.z - B.z) > 11) continue;
        for (const dz of [0, 1.5]) {
          const z = b.z + dz,
            s = Math.sign(b.wx - b.x);
          let x = b.x - s * 2.5;
          for (let u = 0; u < 9 && W.depth(x, z) < 0.05; u += 0.15) x += s * 0.15;
          if (W.depth(x, z) < 0.04) continue;
          const px = x - s * 0.98 * h.s;
          let q = Math.hypot(px - X(h), z - Z(h)) * 0.2 + Math.random() * 0.5;
          for (const o of all) if (o !== h && Math.hypot((o.bank?.px ?? X(o)) - px, (o.bank?.z ?? Z(o)) - z) < 1.5) q += 20;
          if (q < bq) (bq = q), (best = { x, z, px, s });
        }
      }
      if (!best) return feeding(h, dt, all);
      h.bank = { ...best, late: h.lead ? 0 : rnd(1, 5), drink: rnd(16, 30) };
      h.way = null;
    }
    const b = h.bank;
    if (b.late > 0) {
      b.late -= dt;
      h.graze = 1;
      return stand;
    }
    if (b.drink <= 0) {
      // enough: back from the water, and a look round while the others finish
      if (!G.herd.mind.act(h, null)) return stand;
      if (!b.off) b.off = placeNear(G, h, b.px - b.s * 5, b.z, 0, 3, all, 2) || { x: b.px - b.s * 4, z: b.z };
      if (!b.gone) {
        const i = G.herd.nav.walk(h, b.off.x, b.off.z, { v: sp(h, 0.9), stop: 0.8 }, dt, all);
        b.gone = h.there;
        return i;
      }
      h.graze = h.nerve > 0.4 ? 1 : 0;
      h.heed = 1 - h.graze;
      return stand;
    }
    const d = Math.hypot(b.px - X(h), b.z - Z(h)),
      to = Math.atan2(b.x - X(h), b.z - Z(h));
    if (!b.there) {
      // the last steps to the water are the careful ones
      if (d > 0.35) return G.herd.nav.walk(h, b.px, b.z, { v: sp(h, d > 9 ? 1.5 : d > 3 ? 0.95 : 0.55), stop: 0.3 }, dt, all);
      if (Math.abs(wrap(to - r.yaw)) > 0.22)
        return Object.assign((h.inp ??= {}), { dir: r.yaw + clamp(wrap(to - r.yaw), -0.34, 0.34), speed: 0.3, face: null });
      b.there = true;
      b.wait = rnd(0.8, 2.6);
    }
    if ((b.wait -= dt) > 0) {
      h.heed = 0.9;
      return stand;
    }
    b.at ??= { x: b.x, y: W.level(b.x, b.z), z: b.z };
    if (G.herd.mind.act(h, 'drink', { at: b.at })) b.drink -= dt;
    return stand;
  }

  // ---- the dead stay where they fell for a while. Later another one has joined the band
  function renew(h) {
    const cam = G.cam.position;
    if (h.gone < 90 || Math.hypot(X(h) - X(me()), Z(h) - Z(me())) < 30 || h.stays || h.e.group.visible) return;
    for (let i = 0; i < 10; i++) {
      const p = edge(),
        o = new THREE.Vector3(p.x - cam.x, 0, p.z - cam.z);
      if (o.length() < 38 || o.dot(G.cam.getWorldDirection(new THREE.Vector3())) > o.length() * 0.5) continue;
      h.stot.drop();
      setDown(G, h, p.x, p.z, Math.random() * 6.28, D.all);
      Object.assign(h, { dead: false, gone: 0, hp: h.max, mode: 'graze', t: 0, way: null, spot: null, bank: null, aside: null });
      G.wounds?.clear?.(h);
      return;
    }
  }
  function update(dt) {
    if (!troop || !(dt > 0)) return;
    const was = B.phase;
    plan(dt);
    if (B.phase !== was) B.t0 = G.time;
    watch(dt);
    if (B.alarm > 0 && B.alarm < 0.1) (B.foe = null), (B.alarm = 0);
    troop.update(dt);
    for (const h of D.all) if (h.dead) renew(h);
  }

  // ---- what they hear
  const heard = (x, z, reach, k, kind, who) => {
    const h = D.all.find(o => !o.dead && !o.away && Math.hypot(X(o) - x, Z(o) - z) < reach);
    if (h && h.mode !== 'flee') alarm(h, { x, z, kind, who, d: 0 }, k);
  };
  G.on('bugle', ({ who }) => who?.e && heard(X(who), Z(who), 48, 2.6, 'call', who));
  G.on('howl', ({ who }) => {
    if (who?.e) return heard(X(who), Z(who), 200, 7, 'wolf', who);
    // from beyond the trees: nobody to be seen, but every head goes up and turns the same way
    const h = D.all.find(o => !o.dead && !o.away);
    if (!h || h.mode === 'flee') return;
    const a = Math.atan2(X(h), Z(h)) + rnd(-0.7, 0.7);
    alarm(h, { x: Math.sin(a) * 110, z: Math.cos(a) * 110, kind: 'wolf', who: null, d: 60 }, 6);
  });
  for (const n of ['smash', 'lock'])
    G.on(n, e => {
      const a = e.a || me();
      heard(X(a), Z(a), 40, 3, 'call', a);
    });
  G.on('hit', ({ to, by }) => {
    if (D.all.includes(to) && !to.dead) bolt(to, { ...spotOf(by || me()), who: by || null }, by?.kind || 'elk');
    else if (to?.e) heard(X(to), Z(to), 24, 3, 'call', to);
  });
  G.on('down', ({ who, by }) => {
    if (!who?.e) return;
    const h = D.all.find(o => !o.dead && far(o, who) < 26);
    if (h) bolt(h, { ...spotOf(by?.e ? by : who), who: by || who }, by?.kind || 'elk');
  });
  for (const n of ['carcoming', 'carhit'])
    G.on(n, ({ car }) => {
      const p = spotOf(car);
      if (p) heard(p.x, p.z, 34, 2.5, 'car', car);
    });
  return D;
}
