// Everybody in the meadow: who is there, what they do all day, and what their bodies do to the ground and the air.
import * as THREE from 'three';
import { Elk } from './elk-model.js';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { rnd } from './fx.js';
import { makeNav } from './herd-nav.js';
import { makeMind } from './herd-mind.js';
import { makeRoadSense } from './herd-cars.js';
import { Gestures } from './herd-pose.js';
import { LIMIT } from './world.js';
import { BULLS } from './voices.js';
const V3 = THREE.Vector3;

export const fwd = r => new V3(Math.sin(r.yaw), 0, Math.cos(r.yaw));
// where an animal stands, in the world: small animals live in a frame of their own size
export const at = h => new V3(h.e.rig.pos.x * h.s, h.e.rig.pos.y * h.s, h.e.rig.pos.z * h.s);
export const dist = (a, b) => Math.hypot(a.e.rig.pos.x * a.s - b.e.rig.pos.x * b.s, a.e.rig.pos.z * a.s - b.e.rig.pos.z * b.s);
export const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;

export function makeHerd(G, sh) {
  const { me, scene, height, snd, fx, view, contacts, Q, cam, car, world, roadX } = G,
    mine = me.rig;
  // one record per animal: e = the Elk, s = its scale, hp of max, bull, mode = what it is up to, home = where it hangs about
  const add = (x, z, o) => {
    const s = o.scale || 1,
      e = new Elk(sh, { layers: Q.cow, ground: (a, b) => height(a * s, b * s) / s, x: x / s, z: z / s, yaw: Math.random() * 6, ...o }),
      h = {
        e,
        s,
        bull: !o.cow,
        hp: o.cow ? 70 : 100,
        max: o.cow ? 70 : 100,
        since: 99,
        t: 0,
        mode: 'graze',
        dir: 0,
        home: new V3(x, 0, z),
        reply: 0,
        sore: 0,
        anger: 0,
        lord: null, // the bull this cow goes with: a record, or null
      };
    scene.add(e.group);
    e.rig.keep = T => contacts.hoof(h, T);
    e.rig.scale = s; // so that a place in the world means the same to a small animal's head as to a big one's
    h.say = new Gestures(h);
    return h;
  };
  const pl = (G.pl = { e: me, s: 1, hp: 100, max: 100, bull: true, me: true, since: 99, gone: 0 });
  mine.keep = T => contacts.hoof(pl, T);
  pl.say = new Gestures(pl);
  const H = { pl, add, breath: 0 },
    all = (G.all = []);
  G.every = [pl];
  G.cows = [];
  G.bulls = [];
  const nav = (H.nav = makeNav(G)),
    mind = (H.mind = makeMind(G, H, nav)),
    road = (H.road = makeRoadSense(G, nav, mind));
  // newcomers: rivals from over the ridge, calves
  H.join = h => {
    if (!all.includes(h)) all.push(h);
    if (!G.every.includes(h)) G.every.push(h);
    const own = h.bull ? G.bulls : G.cows;
    if (!own.includes(h)) own.push(h);
    if (!h.mind) mind.birth(h, G.cows.length);
    if (h.bull && !h.voiced) {
      // every bull has his own voice, and his mouth goes with it, whoever makes him call
      const r = h.e.rig,
        call = r.bugle;
      h.voiced = true;
      r.bugle = o => call.call(r, o || BULLS[1 + (G.snd.who?.(h, BULLS.length - 1) ?? 0)]);
    }
    return h;
  };
  // an animal that is put away is neither drawn nor thought about, and nobody can bump into it
  H.put = (h, there) => {
    h.away = !there;
    const drop = L => L.includes(h) && L.splice(L.indexOf(h), 1);
    if (there) H.join(h);
    else {
      drop(all);
      drop(G.every);
      h.e.group.visible = false;
    }
  };
  // six cows one can tell apart: where, how big, what colour (the painted coat times this), and what people would call her
  [
    [13, 14, 0.9, [1, 0.97, 0.93], 'the big cow'],
    [17, 9, 0.84, [1.3, 1.22, 1.1], 'the pale cow'],
    [20, 17, 0.87, [0.74, 0.68, 0.63], 'the dark cow'],
    [24, 11, 0.79, [0.98, 0.93, 0.84], 'the small cow'],
    [10, 7, 0.88, [1.06, 0.84, 0.66], 'the red cow'],
    [16, 21, 0.85, [0.86, 0.92, 0.98], 'the grey cow'],
  ]
    .slice(0, G.touch ? 5 : 6)
    .forEach(([x, z, scale, coat, look]) => {
      const h = H.join(add(x, z, { cow: true, scale, tint: new THREE.Color().setRGB(...coat, THREE.LinearSRGBColorSpace) }));
      h.look = look;
      h.coat = coat;
    });
  for (const [x, z, scale, tint] of [
    [-24, 27, 0.97, 0xf0e2d2],
    [4, -44, 0.94, 0xfff2e4],
  ])
    H.join(add(x, z, { scale, lockCount: Q.locks, tint }));
  const cows = G.cows,
    bulls = G.bulls;

  let bugled = -99;
  H.near = h => (h.me ? 0 : Math.hypot(X(h) - mine.pos.x, Z(h) - mine.pos.z));
  const spot = new V3();
  H.side = h => (h.me ? 0 : view.pan(spot.set(X(h), h.e.rig.pos.y * h.s, Z(h))));
  H.loud = h => (h.me ? 1 : clamp(1.15 - dist(h, pl) / 45, 0.1, 1));

  // ---- fright
  // where to run: away from (x, z), over open ground, not into the woods
  function escape(h, x, z) {
    const px = X(h),
      pz = Z(h),
      away = Math.atan2(px - x, pz - z);
    let best = away,
      bq = -1e9;
    for (let i = 0; i < 16; i++) {
      const a = away + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.24;
      let free = 0;
      for (const d of [6, 12, 18])
        if (Math.hypot(px + Math.sin(a) * d, pz + Math.cos(a) * d) < LIMIT - 8 && nav.clear(px, pz, px + Math.sin(a) * d, pz + Math.cos(a) * d, 26)) free += 1;
      const q = Math.cos(a - away) * 1.6 + free * 0.7 - Math.random() * 0.1;
      if (q > bq) {
        bq = q;
        best = a;
      }
    }
    return best;
  }
  H.flee = (h, t, from = null) => {
    if (h.dead || h.away || h.calf) return;
    const f = from || (h.by && !h.by.dead && h.since < 2 ? h.by : pl),
      x = f.e ? X(f) : f.x,
      z = f.e ? Z(f) : f.z,
      g = h.group;
    if (h.mode !== 'flee') {
      // the first to see it barks a warning, not every time
      if (!h.bull && !(g?.run && G.time - g.run.t < 6) && Math.random() < 0.4) snd.bark(H.side(h), H.loud(h) * 0.7);
      h.bolt = (h.heed > 0.5 ? 0.14 : 0.24) + Math.random() * 0.3; // nobody is off the mark at once, least of all with the nose in the grass
      h.runs = 0;
    }
    h.mode = 'flee';
    h.t = t;
    h.from = { x, z };
    // the herd goes the same way: whoever starts decides, unless that leads into the danger
    if (g?.run && G.time - g.run.t < 5 && Math.cos(g.run.a - Math.atan2(X(h) - x, Z(h) - z)) > -0.2) h.run = g.run.a;
    else {
      h.run = escape(h, x, z);
      if (g) g.run = { a: h.run, t: G.time };
    }
  };
  function running(h, dt) {
    const r = h.e.rig,
      g = h.group,
      inp = (h.inp ??= {});
    inp.face = null;
    if (mind.acting(h) && !mind.act(h, null)) {
      inp.dir = null;
      inp.speed = 0;
      return inp;
    }
    if (h.bolt > 0) {
      h.bolt -= dt;
      r.lookAt = Math.atan2(h.from.x - X(h), h.from.z - Z(h));
      inp.dir = null;
      inp.speed = 0;
      return inp;
    }
    const last = h.t < 0.9;
    if ((h.runs -= dt) <= 0) {
      h.runs = 0.12;
      let x = Math.sin(h.run),
        z = Math.cos(h.run);
      if (g && g.m.length > 1) {
        // frightened elk draw together
        const cx = g.cx - X(h),
          cz = g.cz - Z(h),
          d = Math.hypot(cx, cz);
        if (d > 4 && d < 40) {
          const k = clamp((d - 4) * 0.05, 0, 0.55) / d;
          x += cx * k;
          z += cz * k;
        }
      }
      // the threat may have turned after them
      const tx = X(h) - mine.pos.x,
        tz = Z(h) - mine.pos.z,
        td = Math.hypot(tx, tz);
      if (h.from && td < 9 && mine.v > 4) {
        x += (tx / td) * 0.8;
        z += (tz / td) * 0.8;
      }
      const R = Math.hypot(X(h), Z(h));
      if (R > LIMIT - 14) {
        const k = (R - LIMIT + 14) / 14;
        x -= (X(h) / R) * k * 1.6;
        z -= (Z(h) / R) * k * 1.6;
      }
      h.go = nav.around(h, Math.atan2(x, z), Math.max(r.v, 5), G.every, 0.1);
    }
    inp.dir = r.yaw + clamp(wrap(h.go - r.yaw), -0.9, 0.9);
    inp.speed = last ? 2.6 : h.dread < 0.5 ? 4.6 : 8.2;
    return inp;
  }

  // ---- hearing. k = how loud 0..1: the sound travels, heads go up one after another
  H.hear = (x, z, k, who = null) => {
    for (const h of all) {
      if (h === who || h.dead) continue;
      const d = Math.hypot(X(h) - x, Z(h) - z),
        s = k * (1.1 - d / 85);
      if (s < 0.18 || (h.ears && h.ears.k > s)) continue;
      h.ears = { x, z, k: s, t: 0.12 + d / 110 + Math.random() * 0.45 };
    }
  };
  function hears(h, dt) {
    const E = h.ears;
    if (!E || (E.t -= dt) > 0) return;
    h.ears = null;
    if (h.mode === 'fight' || h.mode === 'flee' || h.locked || h.courted) return;
    const d = Math.hypot(X(h) - E.x, Z(h) - E.z);
    if (E.k > 0.8 && d < 11 && !h.bull && E.hard) return H.flee(h, 1.6 + Math.random() * 1.4, E);
    if (h.mind?.doing !== 'up') {
      mind.look(h, E.x, E.z, 1.6 + E.k * 3.4 * Math.random() + E.k * 1.5);
      // the neighbours saw that head go up
      if (E.k > 0.25)
        for (const o of all)
          if (o !== h && !o.ears && !o.dead && o.mind?.doing !== 'up' && dist(o, h) < 12 && Math.random() < 0.5)
            o.ears = { x: E.x, z: E.z, k: E.k * 0.75, t: 0.25 + Math.random() * 0.7 };
    }
  }
  const noise = (h, k) => h && H.hear(X(h), Z(h), k, h);
  G.on('bugle', ({ who }) => noise(who, 0.95));
  G.on('smash', () => noise(pl, 1));
  G.on('lock', ({ a }) => noise(a, 0.8));
  G.on('hit', ({ to, by }) => noise(to || by, 0.6));
  // one of them is dead. For a cow those beside her run; everybody else stops eating and looks, and it takes a while until the first head goes down
  G.on('down', ({ who }) => {
    if (!who?.e) return;
    for (const h of all) {
      if (h === who || h.dead || h.away || h.calf || h.locked || h.courted || h.mode === 'fight' || h.mode === 'flee') continue;
      const d = dist(h, who);
      if (d > 50) continue;
      if (!who.bull && !h.bull && d < 16) H.flee(h, 2.5 + Math.random() * 2, { x: X(who), z: Z(who) });
      else if (h.mind) {
        h.ears = null;
        mind.look(h, X(who), Z(who), 6 + Math.random() * 9);
      }
    }
  });
  G.on('land', () => noise(pl, 0.3));

  const seen = h => {
    const p = at(h).sub(cam.position),
      f = cam.getWorldDirection(new V3());
    return p.dot(f) > p.length() * 0.55;
  };

  // ---- one animal, one moment
  const ctx = { d: 0, toMe: 0, off: 0, since: 0 },
    still = { dir: null, speed: 0, face: null };
  H.think = (h, dt) => {
    if (h.away) return;
    const r = h.e.rig,
      d = dist(h, pl),
      toMe = Math.atan2(mine.pos.x - X(h), mine.pos.z - Z(h));
    h.since += dt;
    if (h.dead) {
      h.gone += dt;
      h.e.pose(dt, still);
      if (h.gone > 40 && d > 24 && !h.stays && !seen(h)) back(h);
      return;
    }
    if (h.since > 9 && h.mode !== 'fight' && !h.bleed) h.hp = Math.min(h.max, h.hp + 2.5 * dt);
    h.sore = Math.max(0, h.sore - dt);
    // set down somewhere else since last time: forget the old plans
    if (Math.hypot(X(h) - (h.lx ?? 1e9), Z(h) - (h.lz ?? 1e9)) > 2.5) {
      h.way = null;
      if (h.mind) h.mind.spot = h.mind.bed = h.mind.bank = null;
    }
    h.lx = X(h);
    h.lz = Z(h);
    ctx.d = d;
    ctx.toMe = toMe;
    ctx.off = Math.abs(wrap(toMe - r.yaw));
    ctx.since = G.time - bugled;
    G.rival.mood(h, dt, ctx); // may turn to fighting, or give it up
    const busy = h.mode === 'fight' || h.locked;
    if (busy && mind.acting(h)) mind.act(h, null);
    if (!busy) {
      hears(h, dt);
      if (!pl.dead) wary(h, dt, d);
    }
    let inp = null;
    h.graze = 0;
    h.heed = 0;
    r.lookAt = null;
    if (busy) {
      inp = G.rival.fight(h, dt, ctx);
      h.graze = inp?.graze ?? 0;
      h.heed = inp?.alert ?? 1;
    } else if ((inp = road.before(h, dt))) {
      h.heed = inp.alert;
      if (inp.look != null) r.lookAt = inp.look;
    } else if (h.mode === 'flee') {
      h.t -= dt;
      inp = running(h, dt);
      if (h.t <= 0) settle(h);
    } else if ((inp = G.court.think(h, dt, ctx))) {
      h.graze = inp.graze ?? h.graze;
      h.heed = inp.alert ?? h.heed;
      if (inp.look != null) r.lookAt = inp.look;
    } else inp = idle(h, dt, d, toMe);
    if (!busy) inp = road.after(h, dt, inp);
    // grazing goes by weight, so that she can take a step without lifting her head
    r.graze += ((r.v < 0.9 && !r.mode ? h.graze : 0) - r.graze) * (1 - Math.exp(-2.2 * dt));
    r.alert += (h.heed - r.alert) * (1 - Math.exp(-4 * dt));
    if (h.reply > 0 && (h.reply -= dt) <= 0 && !r.mode && r.v < 1.5 && !h.sore) {
      h.mode = 'watch';
      h.t = 6;
      r.bugle();
    }
    h.wish = inp && inp.dir != null ? inp.speed : 0; // what its feet are asked for
    h.e.pose(dt * (h.pace || 1), inp || still); // small animals are quicker about everything
  };
  // the bull himself can be the fright: at a run, or simply too close
  function wary(h, dt, d) {
    if (h.bull || h.mode === 'flee' || h.courted || h.calf) return;
    const own = h.lord === pl,
      vx = Math.sin(mine.yaw) * mine.v,
      vz = Math.cos(mine.yaw) * mine.v,
      closing = d > 0.1 ? (vx * (X(h) - mine.pos.x) + vz * (Z(h) - mine.pos.z)) / d : 0,
      reach = own ? 3.6 : 5.5;
    if ((mine.v > 5 && d < reach) || (closing > 5 && d < reach + (closing - 5) * (own ? 0.5 : 1.1)) || (mine.mode === 'attack' && d < 7)) {
      h.dread = 1;
      H.flee(h, 2.6 + Math.random() * 2, pl);
      G.court.scared?.(h, closing);
      for (const o of cows)
        if (o !== h && !o.dead && !o.away && !o.courted && o.mode !== 'flee' && dist(o, h) < 9 && Math.random() < 0.75) {
          o.dread = 0.8;
          H.flee(o, 1.8 + Math.random() * 1.8, pl);
          o.bolt = 0.35 + Math.random() * 0.5;
        }
      return;
    }
    // he walks through them: they step aside before he is there, no more
    const m = h.mind;
    if (m && d < 3.1 && !m.yield && mine.v > 0.5 && closing > 0.3 && !mind.down(h)) {
      const a = Math.atan2(X(h) - mine.pos.x, Z(h) - mine.pos.z),
        s = Math.sign(wrap(a - mine.yaw)) || 1,
        o = nav.free(X(h) + Math.sin(mine.yaw + s * 1.2) * 3.4, Z(h) + Math.cos(mine.yaw + s * 1.2) * 3.4);
      m.yield = { x: o.x, z: o.z, t: 3.2 };
    }
    // fast hooves nearby: heads up
    if (mine.v > 3.2 && d < 24 && !h.ears && m?.doing !== 'up' && Math.random() < dt * 1.5)
      h.ears = { x: mine.pos.x, z: mine.pos.z, k: 0.4, t: Math.random() * 0.4 };
  }
  // out of breath: turn round, look back at what it was, then go on with the day
  function settle(h) {
    h.mode = 'watch';
    h.t = 2.5 + Math.random() * 3.5;
    h.home.set(lerp(h.home.x, X(h), 0.5), 0, lerp(h.home.z, Z(h), 0.5));
    if (h.mind) h.mind.spot = null;
    const g = h.group;
    if (g && g.phase !== 'feed') {
      g.phase = 'feed';
      g.t = 40 + Math.random() * 40;
    }
    if (g) {
      g.x = X(h);
      g.z = Z(h);
    }
  }
  // nobody is pushing it. h.mode can be set from outside for h.t seconds; 'graze' without a time is an ordinary day
  function idle(h, dt, d, toMe) {
    const r = h.e.rig,
      m = h.mind;
    h.t = Math.max(0, h.t - dt);
    if (h.mode === 'watch') {
      if (h.t <= 0) h.mode = 'graze';
      h.heed = 1;
      if (mind.down(h) || !mind.act(h, null)) return still;
      const f = h.from && G.time - (h.fromT || 0) < 12 ? h.from : null;
      return mind.regard(h, f ? f.x : mine.pos.x, f ? f.z : mine.pos.z, 1.3);
    }
    if (h.mode === 'come') {
      if (h.t <= 0 || d < (h.comes || 9)) {
        h.mode = 'watch';
        h.t = 2 + Math.random() * 2;
      }
      h.heed = 0.5;
      if (!mind.act(h, null)) return still;
      return nav.walk(h, mine.pos.x, mine.pos.z, { v: 1.35, stop: h.comes || 9, slack: 2.5 }, dt, G.every);
    }
    if (h.mode === 'roam' && h.t > 0) return nav.walk(h, X(h) + Math.sin(h.dir) * 8, Z(h) + Math.cos(h.dir) * 8, { v: 1.25, stop: 1, slack: 4 }, dt, G.every);
    if (h.mode === 'graze' && h.t > 0) {
      h.graze = 1; // told to stay
      return still;
    }
    h.mode = 'graze';
    if (m?.yield) {
      const y = m.yield;
      y.t -= dt;
      if (y.t < 0 || Math.hypot(y.x - X(h), y.z - Z(h)) < 0.7) {
        m.yield = m.spot = null;
      } else if (!mind.down(h)) {
        if (!mind.act(h, null)) return still;
        return nav.walk(h, y.x, y.z, { v: 1.9, stop: 0.6, calm: false }, dt, G.every);
      }
    }
    return h.bull ? lone(h, dt, d) : mind.think(h, dt, G.every);
  }
  // a bull without cows: feeds a little, stands and listens, rubs his antlers, calls into the valley
  function lone(h, dt, d) {
    const m = h.mind,
      r = h.e.rig;
    m.t -= dt;
    m.call = (m.call ?? 20 + Math.random() * 40) - dt;
    if (m.doing === 'up') {
      if (m.t <= 0) {
        m.doing = 'graze';
        m.t = 3;
      } else {
        h.heed = 0.8;
        if (!mind.act(h, null)) return still;
        return m.look ? mind.regard(h, m.look.x, m.look.z, 1.4) : still;
      }
    }
    if (m.call < 0 && !r.mode && r.v < 1) {
      m.call = 45 + Math.random() * 60;
      if (d > 14) r.bugle();
    }
    if (r.mode && !mind.acting(h, 'graze')) return still;
    if (!m.spot || m.t <= 0) {
      const rub = world.rubs?.length && Math.random() < 0.18 ? world.rubs[(Math.random() * world.rubs.length) | 0] : null;
      if (rub && Math.hypot(rub.x - X(h), rub.z - Z(h)) < 40) {
        const a = Math.atan2(X(h) - rub.x, Z(h) - rub.z);
        m.spot = { x: rub.x + Math.sin(a) * 1.75 * h.s, z: rub.z + Math.cos(a) * 1.75 * h.s, rub };
      } else {
        // a little further on, on this side of the water
        for (let i = 0; i < 8; i++) {
          const a = r.yaw + rnd(0.6 + i * 0.35),
            k = 3 + Math.random() * 6,
            x = X(h) + Math.sin(a) * k,
            z = Z(h) + Math.cos(a) * k;
          if (i < 7 && (!mind.good(x, z) || !nav.clear(X(h), Z(h), x, z, 2) || Math.hypot(x - h.home.x, z - h.home.z) > 13)) continue;
          const o = i < 7 ? { x, z } : nav.free(h.home.x + rnd(6), h.home.z + rnd(6));
          m.spot = { x: o.x, z: o.z };
          break;
        }
      }
      m.t = 45;
      m.doing = 'go';
      m.eat = 0;
    }
    if (m.doing === 'go') {
      if (!mind.act(h, null)) return still;
      const inp = nav.walk(h, m.spot.x, m.spot.z, { v: 1.25, stop: m.spot.rub ? 0.35 : 0.8 }, dt, G.every);
      if (!h.there) return inp;
      m.doing = Math.random() < 0.6 ? 'graze' : 'stand';
      m.t = 9 + Math.random() * 14;
      if (m.spot.rub) {
        r.lookAt = Math.atan2(m.spot.rub.x - X(h), m.spot.rub.z - Z(h));
        r.act('rub', { at: m.spot.rub, yaw: r.lookAt });
        m.t = 7;
        m.doing = 'stand';
      } else if (m.doing === 'stand' && Math.random() < 0.3) r.act('shake');
      return still;
    }
    h.graze = m.doing === 'graze' ? 1 : 0;
    h.heed = m.doing === 'stand' ? 0.6 : 0;
    return still;
  }
  // out of sight and long enough on the ground: another elk wanders in from the trees
  function back(h) {
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.28,
        x = Math.cos(a) * 66,
        z = Math.sin(a) * 66,
        o = new V3(x - cam.position.x, 0, z - cam.position.z);
      if (o.length() < 42 || Math.abs(x - 50) < 9 || (o.dot(cam.getWorldDirection(new V3())) > o.length() * 0.5 && i < 10)) continue;
      h.e.rig.place(x / h.s, z / h.s, Math.atan2(-x, -z));
      Object.assign(h, { dead: false, gone: 0, hp: h.max, anger: 0, sore: 20, mode: 'graze', t: 0, lord: null, way: null });
      h.home.set(x * 0.55, 0, z * 0.55);
      mind.birth(h, h.mind?.rank);
      G.court.reborn?.(h);
      G.wounds.clear(h);
      return;
    }
  }
  // the player went down, and gets up again somewhere quieter
  H.rise = () => {
    let best = null,
      bd = -1;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.28,
        d = 10 + Math.random() * 34,
        x = Math.cos(a) * d,
        z = Math.sin(a) * d,
        q = Math.min(...all.filter(h => h.bull && !h.dead).map(h => Math.hypot(X(h) - x, Z(h) - z)), 60);
      if (car.probe(x, z, 4) || nav.wall(x, z) || nav.wet(x, z)) continue;
      if (q > bd) {
        bd = q;
        best = [x, z];
      }
    }
    const [x, z] = best || [0, 0];
    mine.place(x, z, Math.atan2(-x, -z));
    Object.assign(pl, { dead: false, hp: 100, since: 99, gone: 0 });
    G.wounds.clear(pl);
    view.snap();
    G.hud.down(false);
    G.fire('rise');
  };
  H.bugled = () => {
    bugled = G.time;
    for (const h of all)
      if (h.bull && !h.dead && h.reply <= 0 && !h.sore && h.mode !== 'fight') {
        h.reply = 5.0 + Math.random() * 1.5;
        break;
      }
  };

  // ---- ground: what a hoof lands in
  const CREEK = 'water',
    ground = (x, z) => {
      if (world.water.depth(x, z) > 0.035) return CREEK;
      if (Math.abs(x - roadX(z)) < 3.4) return 'road';
      const w = world.wallow;
      if (w && Math.hypot(x - w.x, z - w.z) < w.r) return 'mud';
      return (world.white ?? 0) > 0.4 ? 'snow' : 'grass';
    };
  const P = new V3(),
    V = new V3();
  function hoof(h, v, d) {
    const r = h.e.rig,
      s = h.s,
      x = v.x * s,
      z = v.z * s,
      on = ground(x, z),
      pan = h.me ? v.side * -0.06 : H.side(h),
      g = h.me ? 1 : clamp(1 - d / 26, 0, 1) * 0.5 * (h.calf ? 0.5 : 1),
      f = v.force * (h.me ? 1 : 0.6);
    P.set(x, v.y * s, z);
    if (on === CREEK) {
      P.y = world.water.level(x, z);
      snd.step(f, 0, pan, g, on);
      if (r.v > 2.6) snd.splash(f * 0.8, pan, g);
      if (d < 30) fx.splash?.(P, clamp(0.15 + r.v / 9, 0.15, 1), V.set(Math.sin(r.yaw) * r.v * 0.4, 0, Math.cos(r.yaw) * r.v * 0.4));
      return;
    }
    snd.step(f, on === 'road' ? 1 : 0, pan, g, on);
    if ((r.v > 2.6 || v.force > 0.8) && d < 24) {
      const k = clamp(r.v / 10, 0.3, 1);
      if (h.me) view.shake(0.028 * k * k);
      if (on === 'grass' || on === 'mud') fx.turf(P, h.me ? k : k * 0.8, r.yaw, r.v);
      else if (on === 'snow')
        fx.puff(P.clone(), new V3(rnd(0.5), 0.7 + Math.random() * 0.8, rnd(0.5)), {
          l: 0.7,
          s: 160 * k,
          gs: 420 * k,
          c: [0.93, 0.95, 0.98],
          a: 0.3 * k,
          g: 2.5,
          d: 2,
        });
    }
  }
  // ---- sounds and crumbs of eating, drinking, shaking: the same for the player and everybody near
  function small(h, v, d) {
    if (d > 30) return false;
    const g = h.me ? 0.9 : clamp(1 - d / 24, 0, 1) * 0.6,
      pan = H.side(h),
      r = h.e.rig;
    if (v.x != null) P.set(v.x, v.y, v.z).multiplyScalar(h.s); // where it happens, in the world
    switch (v.type) {
      case 'bite':
        snd.tear(v.k ?? 0.6, pan, g);
        return true;
      case 'chew':
        snd.chew(pan, g * 0.6);
        return true;
      case 'sip':
        snd.sip(pan, g);
        if (v.x == null) h.e.headPoint(0, 0.5, -0.02, P);
        P.y = world.water.level(P.x, P.z);
        if (d < 14) fx.ring ? fx.ring(P.x, P.y, P.z, 0.16, 0.45) : fx.splash?.(P, 0.05);
        return true;
      case 'swallow':
        snd.swallow(pan, g);
        return true;
      case 'drop':
        if (v.x == null) {
          h.e.bonePos('hips', P);
          P.x -= Math.sin(r.yaw) * 0.32 * h.s;
          P.z -= Math.cos(r.yaw) * 0.32 * h.s;
          P.y -= 0.1 * h.s;
        }
        fx.drops?.(P, v.n ?? 1);
        snd.plop(pan, g);
        return true;
      case 'shake':
        snd.shakeOff(pan, g);
        // what flies out of the coat is js/fx.js's business. For the player js/needs.js tells it
        if (!h.me && d < 16) G.fire('shake', { who: h });
        return true;
      case 'rub':
        snd.rub(v.k ?? 0.6, pan, g);
        return true;
      case 'scratch':
        snd.rub(0.25, pan, g * 0.6);
        return true;
      case 'drip': // from the chin
      case 'stream':
        if (d < 14) fx.drip?.(P);
        return true;
      case 'settle':
        snd.lie(pan, g * 0.8);
        return true;
      case 'paw': {
        const on = ground(P.x, P.z);
        if (on === CREEK) return fx.splash?.(P, 0.4), snd.splash(0.4, pan, g), true;
        snd.step(0.7, on === 'road' ? 1 : 0, pan, g, on);
        if (d < 24) fx.turf(P, 0.5 * (v.k ?? 0.8), r.yaw + Math.PI, 1.5);
        return true;
      }
      case 'wallow':
        snd.mud(0.8, pan, g);
        return true;
    }
    return false;
  }
  // breath hangs in the cold air, out of both nostrils, in time with the flanks
  const F = new V3(),
    A = new V3();
  function breath(h, dt, d) {
    const r = h.e.rig,
      pant = r.s.pant || 0,
      br = r.face?.flow ?? Math.sin(r.time * (1.5 + 5.5 * pant)), // > 0 in, < 0 out
      bug = r.mode === 'bugle' && r.t > 0.55 && r.t < (r.acts.callEnd || 4.1),
      out = h.breathed > 0 && br < 0;
    h.breathed = br;
    h.breathT = (h.breathT || 0) - dt;
    if (h.dead || h.breathT > 0 || !(out || bug)) return br;
    const low = r.s.neck < -25; // nose in the grass: nothing to see
    if (low || d > 16) return br;
    h.breathT = bug ? 0.035 : 0.3;
    F.set(0, 0, 1).applyQuaternion(r.Q[r.ix.head]);
    A.set(1, 0, 0).applyQuaternion(r.Q[r.ix.head]);
    F.applyAxisAngle(A, bug ? 0.15 : 0.5);
    const n = bug ? 2 : h.me ? 3 : 2,
      k = 0.75 + 0.6 * pant;
    for (let i = 0; i < n * (bug ? 1 : 2); i++) {
      const s = i % 2 ? 1 : -1;
      if (bug) h.e.headPoint(rnd(0.02), 0.5, -0.05, P);
      else if (r.ix.nosL != null) P.copy(r.P[s > 0 ? r.ix.nosL : r.ix.nosR]).multiplyScalar(h.s);
      else h.e.headPoint(s * 0.035, 0.5, -0.005, P);
      const v = F.clone()
        .multiplyScalar((bug ? 2.6 : 0.8 * k) + Math.random() * 0.6)
        .addScaledVector(A, bug ? 0 : s * 0.22)
        .add(V.set(rnd(0.12), 0.08 + rnd(0.1), rnd(0.12)));
      v.x += Math.sin(r.yaw) * r.v * 0.8;
      v.z += Math.cos(r.yaw) * r.v * 0.8;
      fx.puff(P, v, {
        l: 1.0 + Math.random() * 0.8,
        s: 42 * h.s,
        gs: 480 + Math.random() * 280,
        c: [0.86, 0.87, 0.88],
        a: bug ? 0.15 : 0.1 * k,
        d: 2.3,
        g: -0.12,
      });
    }
    return br;
  }

  // ---- what other bodies do that can be heard and seen
  H.events = (h, d) => {
    const r = h.e.rig;
    if (d < 16 && h.e.group.visible) breath(h, h.dt || G.dt, d);
    if (!r.events.length) return;
    const p = H.side(h);
    for (const v of r.events) {
      if (v.type === 'step') {
        if (d < 26) hoof(h, v, d);
      } else if (v.type === 'bugle') {
        snd.answer(p, clamp(1.5 - d / 70, 0.5, 1.2), 0, h);
        G.fire('bugle', { who: h });
      } else if (v.type === 'fall') {
        snd.body(p, clamp(1.1 - d / 30, 0, 1));
        fx.dust(at(h), 9);
        if (d < 12) view.shake(0.25);
      } else if (v.type === 'kneefall') snd.knees(p, clamp(1 - d / 26, 0, 1));
      else if (v.type === 'headfall') snd.head(p, clamp(1 - d / 26, 0, 1), h.bull);
      else if (v.type === 'lastbreath') snd.lastBreath(p, clamp(1 - d / 11, 0, 1), h.bull);
      else if (v.type === 'snort') {
        if (d < 20) snd.snort(p, clamp(1 - d / 24, 0, 1));
      } else small(h, v, d);
    }
    r.events.length = 0;
  };
  // ---- and the player's own
  H.mine = dt => {
    const r = mine;
    pl.since += dt;
    if (pl.dead) pl.gone += dt;
    else if (pl.since > 7 && !pl.bleed) pl.hp = Math.min(100, pl.hp + 5 * dt);
    for (const v of r.events) {
      if (v.type === 'step') hoof(pl, v, 0);
      else if (v.type === 'fall') {
        snd.body();
        view.shake(0.5);
        fx.dust(r.pos, 12);
      } else if (v.type === 'kneefall') snd.knees();
      else if (v.type === 'headfall') snd.head();
      else if (v.type === 'lastbreath') snd.lastBreath();
      else if (v.type === 'bugle') {
        snd.bugle(0, v); // the event says how long he holds it
        H.bugled();
        G.fire('bugle', { who: pl });
        for (const h of cows) if (!h.dead && !h.away && Math.random() < 0.5) later.push({ h, t: 3.6 + Math.random() * 2.6 });
      } else if (v.type === 'jump') {
        snd.step(1, 0, 0, 1, ground(r.pos.x, r.pos.z));
        snd.whoosh();
        G.fire('jump');
      } else if (v.type === 'land') {
        if (ground(r.pos.x, r.pos.z) === CREEK) {
          P.set(r.pos.x, world.water.level(r.pos.x, r.pos.z), r.pos.z);
          fx.splash?.(P, 1);
          snd.splash(1);
        }
        snd.step(1, 0, 0, 1, ground(r.pos.x, r.pos.z));
        view.shake(0.16);
        G.fire('land');
      } else small(pl, v, 0);
    }
    r.events.length = 0;
    H.breath = -breath(pl, dt, 0); // for the ear: out is above zero, in below
    // cows answer his call after a while
    for (let i = later.length - 1; i >= 0; i--)
      if ((later[i].t -= dt) <= 0) {
        const h = later.splice(i, 1)[0].h;
        if (!h.dead && !h.away) mind.mew(h, 0.6);
      }
    mind.update(dt);
  };
  const later = [];
  // where bodies press the grass down: the first two are the player's front and back, then whoever is nearest
  const tread = Array.from({ length: 8 }, () => ({ x: 0, z: 0, r: 1, k: 0 })),
    order = [];
  H.treads = () => {
    const r = mine,
      fx = Math.sin(r.yaw),
      fz = Math.cos(r.yaw),
      k = r.air ? 0 : 0.8;
    Object.assign(tread[0], { x: r.pos.x + fx * 0.45, z: r.pos.z + fz * 0.45, r: 0.85, k });
    Object.assign(tread[1], { x: r.pos.x - fx * 0.5, z: r.pos.z - fz * 0.5, r: 0.85, k });
    order.length = 0;
    for (const h of all) {
      h.far = H.near(h);
      let i = order.length;
      while (i > 0 && order[i - 1].far > h.far) i--;
      if (i < 6) order.splice(i, 0, h);
      if (order.length > 6) order.length = 6;
    }
    for (let i = 0; i < 6; i++) {
      const t = tread[i + 2],
        h = order[i];
      t.k = 0;
      if (!h) continue;
      const lying = h.dead || mind.down(h);
      t.x = X(h);
      t.z = Z(h);
      t.r = (lying ? 1.9 : 1.0) * (h.calf ? 0.55 : 1);
      t.k = lying ? 1.25 : h.calf ? 0.45 : 0.7;
    }
    return tread;
  };
  // kept for tests and tools
  Object.defineProperty(H, 'lock', { get: () => G.rival.lock });
  H.harm = (...a) => G.rival.harm(...a);
  return H;
}
