// The wolf pack: how it travels, looks a herd over, picks somebody, wears him down, and when it has had enough.
//
// Nothing comes out of nowhere. A wolf that is going to bite first drops into a crouch with its lips up and growls, for half a second or
// more; turn your head towards it in that time and it thinks better of it. While one draws your eyes at the front the others try the hind
// legs, never more than two at once. Good hits, water, and a herd that stands close together take the heart out of them.
//   W.send({ n, from: {x, z}, target: 'player' | record | null, mood: 'pass' | 'hunt' })
import { Vector3 as V3 } from 'three';
import { clamp, wrap } from './elk-math.js';
import { loadBeast, makeTroop, feet, X, Z, far } from './beast.js';
import { LIMIT } from './world.js';

// five one can tell apart; the first leads
const WHO = [
  { coat: 'grey', scale: 0.6, hp: 74, look: 'the big grey', nerve: 1 },
  { coat: 'black', scale: 0.57, hp: 66, look: 'the black one', nerve: 0.85 },
  { coat: 'tawny', scale: 0.56, hp: 62, look: 'the tawny one', nerve: 0.7 },
  { coat: 'grey', scale: 0.5, hp: 44, look: 'the lean yearling', nerve: 0.35, tint: [0.7, 0.65, 0.6], self: [0.05, 0.15, 0, 1] },
  { coat: 'black', scale: 0.55, hp: 60, look: 'the old one', nerve: 0.6, tint: [1.3, 1.2, 1.1], self: [0.06, 0.1, 0, 1] },
];
// by difficulty: warning before a bite, pause between attacks, how many bite at once, damage, how much they put up with, how often they
// get out of the way of antlers
const LEVEL = [
  { tell: 0.7, wait: 3.4, most: 1, dmg: 0.65, heart: 2.8, wit: 0.3, bold: 0.35, last: 70 },
  { tell: 0.56, wait: 2.3, most: 2, dmg: 0.68, heart: 2.8, wit: 0.5, bold: 0.6, last: 85 },
  { tell: 0.42, wait: 1.6, most: 2, dmg: 0.92, heart: 3.8, wit: 0.7, bold: 0.85, last: 115 },
];
const WALK = 1.25,
  TROT = 2.9,
  LOPE = 5.4,
  RUN = 10.4; // metres a second
const rnd = (a, b) => a + (b - a) * Math.random();
const p = new V3(),
  q = new V3(),
  dirV = new V3(),
  skin = {};

export function makeWolves(G) {
  const { snd } = G,
    nav = G.herd.nav,
    me = G.pl,
    level = () => LEVEL[clamp(G.level ?? 1, 0, 2)],
    W = {
      all: [],
      phase: 'away', // away, pass, look, close, ring, chase, feed, leave
      t: 0,
      heart: 0,
      target: null,
      update,
      finish: dt => troop?.finish(dt),
      show: () => troop?.show(),
      send,
      leave,
      ready: loadBeast('wolf', G.touch)
        .then(begin)
        .catch(e => console.warn('No wolves today:', e.message)),
      get about() {
        return W.phase !== 'away';
      },
    };
  let troop = null,
    asked = null, // sent for before the meshes were there
    crowd = [],
    turn = 1, // which way round they circle
    spin = 0,
    next = 2, // seconds until somebody tries
    lostT = 0,
    fed = 0,
    trail = []; // where the leader has been: the others step in his tracks
  const pack = () => W.all.filter(h => !h.away && !h.dead);
  const yaw = B => B.e.rig.yaw,
    speed = B => B.e.rig.v * B.s * (B.pace || 1),
    bearing = (h, x, z) => Math.atan2(x - X(h), z - Z(h));

  function begin(data) {
    troop = makeTroop(G);
    W.all = troop.all;
    WHO.slice(0, G.touch ? 4 : 5).forEach((w, i) => {
      const h = troop.add(data, { ...w, x: 200 + i * 5, z: 200, pace: 1.35 * Math.sqrt(0.56 / w.scale), away: true });
      h.i = i;
      h.e.group.visible = false;
      h.after = dt => hold(h, dt);
    });
    G.contacts?.meet?.(W.all.slice(0, 1)); // their solid shape is worked out while the page loads, not when the first of them comes near
    if (asked) send(asked);
    return W;
  }

  // ---- coming and going
  // a place under the trees where nobody is looking
  function edge(away = me, least = 40) {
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
        v = -Math.abs(d - 62) * 0.05 - (d < least ? 4 : 0) - (seen ? 2 : 0) - (nav.wet(s.x, s.z) ? 3 : 0) + Math.random();
      if (v > bq) (bq = v), (best = s);
    }
    return best;
  }
  function send(o = {}) {
    if (!troop) return (asked = o), W;
    const n = clamp(o.n || 4, 1, W.all.length),
      a = o.from || edge(),
      in_ = Math.atan2(-a.x, -a.z);
    W.all.forEach((h, i) => {
      h.away = i >= n;
      if (h.away) return (h.e.group.visible = false);
      const back = 1.7 * i,
        r = h.e.rig;
      Object.assign(h, {
        dead: false,
        hp: h.max,
        gone: 0,
        since: 99,
        fear: 0,
        cool: rnd(1, 3),
        do: null,
        mode: 'walk',
        quit: false,
        bite: null,
        way: null,
        t: rnd(0, 2),
      });
      r.dead = r.down = false;
      r.mode = null;
      r.acts.stop();
      r.place((a.x - Math.sin(in_) * back) / h.s, (a.z - Math.cos(in_) * back) / h.s, in_);
      G.wounds?.clear?.(h);
      h.step = back;
    });
    trail = [];
    W.target = o.target === 'player' ? me : o.target || null;
    W.sent = o;
    W.heart = level().heart + 0.3 * n;
    W.bites = W.hits = W.fight = 0;
    W.mood = o.mood || (W.target ? 'hunt' : 'pass');
    snd?.want?.('wolf');
    route();
    go(W.target ? 'close' : W.mood === 'hunt' ? 'look' : 'pass');
    return W;
  }
  function go(phase) {
    W.phase = phase;
    W.t = 0;
    lostT = 0;
    if (phase === 'ring') {
      turn = Math.random() < 0.5 ? -1 : 1;
      next = Math.max(next, 1.4);
    }
    if (phase === 'close' && W.target) G.fire('hunt', { pack: pack(), prey: W.target });
    for (const h of pack()) {
      h.way = null;
      if (phase !== 'ring' && phase !== 'chase') h.do = null;
      h.mode = phase === 'ring' || phase === 'chase' ? 'fight' : 'walk';
    }
  }
  function leave(why = 'tired') {
    if (W.phase === 'leave' || W.phase === 'away') return;
    const by = why === 'driven' ? (W.target?.me || !W.target ? me : W.target) : null;
    for (const h of pack()) {
      h.exit = edge(h, 0);
      h.haste = why === 'driven' ? rnd(4, 7) : 0;
      h.bite = null;
      h.e.rig.latch = 0;
    }
    go('leave');
    W.why = why;
    if (why === 'driven') G.fire('driven', { who: 'wolves', by });
  }
  // across the far side of the meadow, from one edge to another, not close to the player
  function route() {
    const L = pack()[0];
    if (!L) return;
    const a = Math.atan2(X(L), Z(L)),
      side = Math.random() < 0.5 ? -1 : 1,
      out = [];
    for (let i = 1; i <= 5; i++) {
      const b = a + side * i * 0.55,
        r = LIMIT - 16 - 12 * Math.sin((i / 5) * Math.PI);
      out.push(nav.free(Math.sin(b) * r, Math.cos(b) * r, {}));
    }
    out.push(nav.free(Math.sin(a + side * 3.2) * (LIMIT - 5), Math.cos(a + side * 3.2) * (LIMIT - 5), {}));
    W.route = out;
    W.leg = 0;
  }

  const { told, walk, turnTo } = feet(nav, () => crowd);
  const be = (h, o) => {
    const b = h.e.rig.be;
    for (const k of ['stalk', 'snarl', 'tuck', 'howl', 'sit', 'lie', 'sniff', 'eat']) b[k] = o?.[k] || 0;
  };
  const voice = (h, name, k = 1) => snd?.[name]?.(troop.pan(h), troop.loud(h, 45) * k, h);
  function howl(h, more) {
    h.sing = 5;
    snd?.howl?.(troop.pan(h), clamp(1.5 - far(h, me) / 70, 0.45, 1.2), h, more);
    G.fire('howl', { who: h });
    G.herd.hear?.(X(h), Z(h), 0.8);
  }

  // ---- whom?
  // the weak one: young, hurt, worn out, or alone
  function choose() {
    let best = null,
      bq = 0.55 - 0.25 * level().bold;
    const L = pack()[0];
    if (!L) return null;
    for (const B of crowd) {
      if (B.dead || B.away || B.kind === 'wolf' || B.kind === 'bear' || B.kind === 'bison') continue;
      const r = B.e.rig.hurt || {},
        limp = Math.max(r.lf || 0, r.rf || 0, r.lh || 0, r.rh || 0),
        ill = 1 - B.hp / (B.max || 100);
      let near = 9;
      for (const o of crowd) if (o !== B && !o.dead && o.kind !== 'wolf' && o.kind !== 'bear') near = Math.min(near, far(o, B));
      let v = 0.9 * ill + 0.9 * limp + 0.5 * (B.bleed || 0) + 0.25 * (1 - (B.stam ?? 1)) + (B.calf ? 0.55 : 0) + 0.04 * near + (B.kind === 'deer' ? 0.2 : 0);
      if (B.me) v += level().bold * 0.25;
      else if (B.bull) v -= 0.25;
      v -= far(L, B) * 0.006;
      v += Math.random() * 0.1;
      if (v > bq) (bq = v), (best = B);
    }
    return best;
  }
  // how safe the prey is among its own: 0 alone, 1 in a tight bunch
  function guard(B) {
    let n = 0;
    for (const o of crowd) if (o !== B && !o.dead && o.kind !== 'wolf' && o.kind !== 'bear' && far(o, B) < 7) n += o.bull || o.me ? 1.4 : 1;
    return clamp(n / 4, 0, 1);
  }
  const deep = B => G.world?.water?.depth(X(B), Z(B)) || 0;

  // ---- one moment of the whole pack
  function update(dt) {
    if (!troop || W.phase === 'away' || !(dt > 0)) return;
    crowd = [...G.every, ...(G.wild?.all || W.all)].filter(o => o.e && !o.away);
    W.t += dt;
    const P = pack(),
      B = W.target;
    if (!P.length) {
      // nobody left alive: that was the hunt. The dead stay where they lie, the meadow is free for others again
      if ((W.still = (W.still || 0) + dt) > 9 || W.all.every(h => h.away)) {
        W.still = 0;
        go('away');
      }
    } else if (W.phase === 'pass') passing(P, dt);
    else if (W.phase === 'look') looking(P);
    else if (B && (B.dead || B.away) && W.phase !== 'feed' && W.phase !== 'leave') over(B);
    else if (W.phase === 'close') closing(P, B);
    else if (W.phase === 'ring') ringing(P, B, dt);
    else if (W.phase === 'chase') chasing(P, B, dt);
    if (B && (W.phase === 'ring' || W.phase === 'chase')) spirits(P, B, dt);
    alarm(P, dt);
    wary(P);
    troop.update(dt, think);
  }
  // an elk that swings its head at them is seen to do it: whoever stands before it springs back, if he is awake
  const swung = new WeakMap();
  function wary(P) {
    for (const B of crowd) {
      if (B.kind === 'wolf' || B.dead) continue;
      const r = B.e.rig,
        now = r.mode === 'attack';
      if (now && !swung.get(B))
        for (const h of P) {
          const d = far(h, B),
            a = Math.abs(wrap(bearing(B, X(h), Z(h)) - r.yaw));
          if (d > 5 || (a > 1 && !(r.move === 'kick' && a > 2)) || (h.do && h.do.k === 'jaws')) continue;
          if (Math.random() < level().wit * (0.6 + 0.5 * h.nerve)) h.hop = rnd(0.1, 0.24);
        }
      swung.set(B, now);
    }
  }
  let frightT = 0;
  // the herd has better ears than you: heads go up and they draw together long before a wolf is close
  function alarm(P, dt) {
    if ((frightT -= dt) > 0 || !P.length) return;
    frightT = 0.6;
    for (const h of G.all) {
      if (h.dead || h.away || h.bull || h.locked || h.courted) continue;
      let d = 99,
        w = null;
      for (const o of P) if (far(o, h) < d) (d = far(o, h)), (w = o);
      const near = W.phase === 'pass' || W.phase === 'leave' ? 9 : 14;
      if (d < near && h.mode !== 'flee' && h.mode !== 'fight') G.herd.flee?.(h, 2.4 + Math.random(), w);
      else if (d < 46 && Math.random() < 0.16) G.herd.hear?.(X(w), Z(w), 0.5);
    }
  }
  function passing(P) {
    const L = P[0],
      to = W.route?.[W.leg];
    if (!to) return leave('gone');
    if (Math.hypot(to.x - X(L), to.z - Z(L)) < 4) W.leg++;
    // somebody bleeding is worth a second look
    if (W.mood !== 'calm' && W.t > 8 && (W.mind = (W.mind || 0) - 0.016) < 0) {
      W.mind = 3;
      const B = choose();
      if (B && far(B, L) < 60 && !W.calm) {
        W.target = B;
        go('look');
      }
    }
  }
  function looking(P) {
    const c = W.target || nearest(P[0]);
    if (!c) return leave('gone');
    W.at = c;
    if (W.t > 13) {
      W.target = choose();
      if (W.target && !W.calm) go('close');
      else leave('gone');
    }
  }
  const nearest = h => {
    let b = null,
      d = 1e9;
    for (const o of crowd) if (!o.dead && o.kind !== 'wolf' && o.kind !== 'bear' && far(o, h) < d) (d = far(o, h)), (b = o);
    return b;
  };
  function closing(P, B) {
    if (!B) return go('look');
    const d = Math.min(...P.map(h => far(h, B)));
    if (speed(B) > 4.5 && d < 32) go('chase');
    else if (d < 9.5) go('ring');
    if (W.t > 45) leave('gone');
  }
  function ringing(P, B, dt) {
    spin += turn * dt * 0.16;
    if (Math.random() < dt * 0.09) turn = -turn;
    if (speed(B) > 4.2 && Math.min(...P.map(h => far(h, B))) > 5) return go('chase');
    if (deep(B) > 0.3) return; // they do not follow into the water; they wait for him to come out
    next -= dt;
    if (next > 0) return;
    const L = level(),
      at = P.filter(h => h.do && h.do.k !== 'back' && h.do.k !== 'feint').length;
    if (at >= Math.min(L.most, P.length > 1 ? 2 : 1)) return;
    // the best placed: behind him, rested, close
    let best = null,
      bq = -1e9,
      front = null,
      fq = 0.35;
    for (const h of P) {
      if (h.do || h.cool > 0 || h.fear > 0 || h.quit || h.e.rig.mode) continue;
      const a = Math.cos(wrap(bearing(B, X(h), Z(h)) - yaw(B))),
        d = far(h, B),
        v = -a * 1.5 - Math.abs(d - 5) * 0.18 + 0.3 * h.nerve;
      if (d < 9 && v > bq && a < 0.45) (bq = v), (best = h);
      if (d < 9 && a > fq) (fq = a), (front = h);
    }
    next = L.wait * rnd(0.7, 1.35) * (1 - 0.35 * (1 - B.hp / (B.max || 100)));
    // one in front makes him look
    if (front && front !== best && Math.random() < 0.65) {
      front.do = { k: 'feint', t: 0 };
      voice(front, 'snarl', 0.9);
    }
    if (best) start(best, B, front ? 0.25 : 0);
    else next = 0.4;
  }
  function start(h, B, wait = 0) {
    h.do = { k: 'tell', t: -wait, T: level().tell * rnd(0.92, 1.2), side: Math.sign(wrap(bearing(B, X(h), Z(h)) - yaw(B))) || 1 };
  }
  function chasing(P, B, dt) {
    const d = Math.min(...P.map(h => far(h, B))),
      v = speed(B);
    if (v < 2.6 && d < 9) return go('ring');
    lostT = d > 24 ? lostT + dt : Math.max(0, lostT - dt);
    if (lostT > 6) return leave('lost');
    next -= dt;
    if (next > 0 || P.filter(h => h.do && h.do.k !== 'back').length >= level().most) return;
    for (const h of P) {
      if (h.do || h.cool > 0 || h.fear > 0 || h.quit) continue;
      const a = wrap(bearing(B, X(h), Z(h)) - yaw(B));
      if (far(h, B) < 4 && Math.abs(a) > 1.2) {
        start(h, B);
        next = level().wait * rnd(0.5, 1);
        break;
      }
    }
  }
  // what keeps them at it and what does not
  function spirits(P, B, dt) {
    const L = level(),
      g = guard(B),
      ill = 1 - B.hp / (B.max || 100);
    W.fight += dt;
    W.guard = g;
    if (g > 0.6) W.heart -= dt * 0.1 * g;
    if (deep(B) > 0.3) W.heart -= dt * 0.08;
    if (W.fight > L.last) W.heart -= dt * 0.12 * (1.2 - ill);
    // somebody big stands between them and the one they want
    if (!B.me && !me.dead && far(me, B) < 6.5) {
      W.heart -= dt * 0.05;
      if (Math.random() < dt * 0.12 * (0.4 + L.bold)) W.target = me;
    }
    if (P.length < 2) W.heart -= dt * 0.25;
    if (W.heart <= 0) leave('driven');
  }
  function over(B) {
    // an elk that is down is left to itself; the pack does not eat in front of you what was one of yours
    if (B.dead && !W.killed) {
      W.killed = B;
      G.fire('kill', { who: pack()[0], prey: B });
      if (B.me || G.all.includes(B)) {
        howl(pack()[0], pack().length - 1);
        W.linger = 7;
        W.target = null;
        W.at = B;
        go('feed');
      } else go('feed');
      fed = B.me ? 0 : rnd(50, 90);
    } else leave('gone');
    W.killed = null;
  }

  // ---- one wolf, one moment
  function think(h, dt) {
    const r = h.e.rig;
    h.t -= dt;
    h.cool = Math.max(0, (h.cool || 0) - dt);
    h.fear = Math.max(0, (h.fear || 0) - dt);
    if (h.sing > 0) h.sing -= dt;
    r.alert += ((W.phase === 'pass' ? 0.2 : 0.8) - r.alert) * (1 - Math.exp(-3 * dt));
    r.vigor = clamp(0.45 + h.hp / h.max, 0, 1);
    r.reach = null;
    if (h.hop > 0 && (h.hop -= dt) <= 0) {
      if (r.dodge({ back: Math.random() < 0.7 })) {
        if (h.do) end(h, 1);
        h.cool = Math.max(h.cool, 0.8);
      }
    }
    let o = null;
    if (h.sing > 0 && !h.do && h.fear <= 0) {
      be(h, { howl: h.sing > 0.7 ? 1 : 0 });
      return told(h);
    }
    if (h.quit || W.phase === 'leave') o = leaving(h, dt);
    else if (h.fear > 0) o = scared(h, dt);
    else if (W.phase === 'pass') o = file(h, dt);
    else if (W.phase === 'look') o = watch(h, dt, W.at);
    else if (W.phase === 'feed') o = feed(h, dt);
    else if (W.target)
      o = h.do ? act(h, W.target, dt) : W.phase === 'chase' ? chase(h, W.target, dt) : W.phase === 'close' ? close(h, W.target, dt) : circle(h, W.target, dt);
    return o || told(h);
  }
  // one behind the other, in the same tracks
  function file(h, dt) {
    const P = pack(),
      i = P.indexOf(h);
    be(h, i === 0 && W.t % 17 < 2.4 ? { sniff: 1 } : null);
    if (i === 0) {
      const l = trail[trail.length - 1];
      if (!l || Math.hypot(l.x - X(h), l.z - Z(h)) > 0.5) trail.push({ x: X(h), z: Z(h) });
      if (trail.length > 60) trail.shift();
      const to = W.route?.[W.leg] || { x: X(h), z: Z(h) },
        stop = far(h, me) < 34 && W.t % 23 < 3; // it has seen you, stands for a moment and goes on
      if (stop) {
        const s = told(h);
        h.e.rig.lookAt = yaw(h) + clamp(wrap(bearing(h, X(me), Z(me)) - yaw(h)), -1.3, 1.3);
        return s;
      }
      return walk(h, to.x, to.z, TROT, dt);
    }
    const lead = P[i - 1],
      d = far(h, lead),
      at = trail[Math.max(0, trail.length - 1 - Math.round((i * 1.75) / 0.5))];
    if (!at) return walk(h, X(lead), Z(lead), TROT, dt, { stop: 1.8 });
    return walk(h, at.x, at.z, clamp(speed(lead) + (d - 1.75) * 0.9, 0, 4.6), dt, { stop: 0.25, past: lead });
  }
  // from a distance, for a while: who is slow, who limps, who stands apart
  function watch(h, dt, B) {
    if (!B) return null;
    const a = Math.atan2(X(h) - X(B), Z(h) - Z(B)),
      to = (h.post ??= a + (h.i - 1.5) * 0.16),
      R = 25 + 2.5 * (h.i % 3),
      s = nav.free(X(B) + Math.sin(to) * R, Z(B) + Math.cos(to) * R, (h.seat ??= {})),
      d = Math.hypot(s.x - X(h), s.z - Z(h)),
      face = bearing(h, X(B), Z(B));
    if (d > 3) {
      be(h, null);
      return walk(h, s.x, s.z, d > 14 ? LOPE : TROT, dt, { stop: 1 });
    }
    be(h, h.i === 1 && W.t > 5 ? { sit: 1 } : h.i === 0 ? null : { stalk: 0.35 });
    return h.i === 1 && W.t > 5 ? told(h) : turnTo(h, told(h), face);
  }
  // slowly, low, and from several sides
  function close(h, B, dt) {
    const d = far(h, B),
      a = slot(h, B),
      R = Math.max(6.5, d - 5),
      s = nav.free(X(B) + Math.sin(a) * R, Z(B) + Math.cos(a) * R, (h.seat ??= {}));
    be(h, { stalk: d < 26 ? 1 : 0.4 });
    return walk(h, s.x, s.z, d > 30 ? LOPE : d > 17 ? TROT : WALK * 1.1, dt, { past: null });
  }
  // everybody his place on the ring: one before the prey's face, the others behind and beside it
  function slot(h, B) {
    const P = pack().filter(o => !o.quit),
      n = P.length;
    // sorted by where they already are, so nobody crosses the ring
    const key = o => wrap(Math.atan2(X(o) - X(B), Z(o) - Z(B)) - spin);
    if (W.sortT !== G.time) {
      W.sortT = G.time;
      W.order = P.map(o => [key(o), o]).sort((u, v) => u[0] - v[0]);
      const m = W.order.reduce((s, [k], i) => s + wrap(k - (i / n) * 6.283 + Math.PI), 0) / n;
      W.shift = (W.shift ?? m) + wrap(m - (W.shift ?? m)) * 0.02;
    }
    const i = W.order.findIndex(u => u[1] === h);
    return spin + W.shift - Math.PI + (Math.max(i, 0) / n) * 6.283;
  }
  function circle(h, B, dt) {
    const a = slot(h, B),
      front = Math.cos(wrap(a - yaw(B))),
      wet = deep(B) > 0.3,
      R = (wet ? 7.5 : 4.9) + 1.5 * Math.max(0, front) + 0.5 * Math.sin(G.time * 0.7 + h.i * 2) + (1 - h.nerve) * 0.9,
      x = X(B) + Math.sin(a) * R,
      z = Z(B) + Math.cos(a) * R,
      d = Math.hypot(x - X(h), z - Z(h)),
      face = bearing(h, X(B), Z(B)),
      mine = far(h, B);
    be(h, { stalk: 0.75, snarl: front > 0.5 && mine < 8 ? 0.6 : 0 });
    h.e.rig.lookAt = yaw(h) + clamp(wrap(face - yaw(h)), -1.3, 1.3);
    if (mine < 3.2) {
      // too close to those antlers: back off, face to him
      return walk(h, X(h) - Math.sin(face) * 2, Z(h) - Math.cos(face) * 2, 2, dt, { face, stop: 0 });
    }
    if (d < 0.8) return turnTo(h, told(h), face);
    return walk(h, x, z, d > 5 ? LOPE : d > 2 ? TROT : WALK, dt, { face: d < 2.2 ? face : null, past: B });
  }
  function chase(h, B, dt) {
    const v = speed(B),
      s = h.i % 2 ? 1 : -1,
      y = yaw(B),
      d = far(h, B),
      // two at his heels, the others wide, to be there when he turns
      wide = h.i > 1 ? 3.2 : 1.15,
      back = h.i > 1 ? 0.6 : 1.7,
      ahead = v * clamp((d - 3) / 12, 0, 0.8), // from far off it runs to where he will be
      x = X(B) + Math.sin(y) * (ahead - back) + Math.cos(y) * wide * s,
      z = Z(B) + Math.cos(y) * (ahead - back) - Math.sin(y) * wide * s,
      behind = (X(B) - X(h)) * Math.sin(y) + (Z(B) - Z(h)) * Math.cos(y) - back;
    be(h, null);
    // a step ahead of him along his own way, so that the place it runs to never comes to lie behind it
    return walk(h, x + Math.sin(y) * 2.5, z + Math.cos(y) * 2.5, d > 7 ? RUN : clamp(v + clamp(behind * 1.3, -1.6, 3), 2, RUN), dt, {
      stop: 0,
      past: B,
      room: 0,
      on: true,
    });
  }

  // ---- the attack
  // the place it goes for: the hamstring over the hock, the flank, or the throat of somebody who is down
  function mark(h, B, o) {
    const r = B.e.rig,
      s = B.s,
      D = h.do,
      side = D.side > 0 ? 'L' : 'R';
    if (r.down) {
      D.where = 'neck';
      o.copy(r.P[r.ix.neck2]);
      return o.multiplyScalar(s);
    }
    if (!D.where) D.where = Math.abs(wrap(bearing(B, X(h), Z(h)) - r.yaw)) > 2 || Math.random() < 0.6 ? 'leg' : 'flank';
    if (D.where === 'flank') o.copy(r.P[r.ix.spine1]).lerp(r.P[r.ix['tib' + side]], 0.55);
    else o.copy(r.P[r.ix['tib' + side]]).lerp(r.P[r.ix['mtar' + side]], 0.3);
    return o.multiplyScalar(s);
  }
  function act(h, B, dt) {
    const r = h.e.rig,
      D = h.do,
      d = far(h, B),
      face = bearing(h, X(B), Z(B));
    D.t += dt;
    r.lookAt = yaw(h) + clamp(wrap(face - yaw(h)), -1.3, 1.3);
    if (D.k === 'feint') {
      be(h, { stalk: 0.8, snarl: 1 });
      if (!D.go && D.t > 0.35 && !r.mode) {
        D.go = true;
        r.attack({ kind: 'feint' });
        voice(h, 'jaws', 0.8);
      }
      if ((D.go && r.mode !== 'attack') || D.t > 2) end(h, 1.5);
      return D.go ? turnTo(h, told(h), face) : walk(h, X(B), Z(B), d > 4.6 ? 2.4 : 0.6, dt, { past: B, stop: 3.2 });
    }
    if (D.k === 'tell') {
      if (D.t < 0) return W.phase === 'chase' ? chase(h, B, dt) : circle(h, B, dt);
      if (!D.said) {
        D.said = true;
        voice(h, Math.random() < 0.5 ? 'growl' : 'snarl');
        G.fire('tell', { who: h, to: B, t: D.T });
      }
      // everybody can see it coming: flat to the ground, lips up. If he brings his head round it stays where it is
      if (W.phase === 'ring' && Math.cos(wrap(bearing(B, X(h), Z(h)) - yaw(B))) > 0.55 && d < 7) {
        end(h, 1.2);
        next = Math.min(next, 0.7);
        return circle(h, B, dt);
      }
      // it turns to where it is going to jump, and creeps up
      const o = W.phase === 'chase' ? chase(h, B, dt) : walk(h, X(B), Z(B), 0.8, dt, { stop: 2.2, past: B, face }),
        ready = Math.abs(wrap(face - yaw(h))) < 0.45 || W.phase === 'chase';
      be(h, { stalk: W.phase === 'chase' ? 0 : 1, snarl: 1 });
      if (D.t > D.T + 1.6) end(h, 0.8);
      else if (D.t > D.T && ready) {
        D.k = 'dash';
        D.t = 0;
      }
      return o;
    }
    if (D.k === 'dash') {
      be(h, { snarl: 0.8 });
      const at = mark(h, B, p),
        m = r.muzzle(q).multiplyScalar(h.s),
        left = Math.hypot(at.x - m.x, at.z - m.z),
        vB = B.e.rig,
        lead = clamp(left / 9, 0, 0.35),
        x = at.x + (Math.sin(vB.yaw) * vB.v + Math.cos(vB.yaw) * vB.u) * B.s * (B.pace || 1) * lead,
        z = at.z + (Math.cos(vB.yaw) * vB.v - Math.sin(vB.yaw) * vB.u) * B.s * (B.pace || 1) * lead;
      if (left < 1.5 + Math.max(0, speed(h) - 3) * 0.12 && !r.mode) {
        if (r.attack({ kind: speed(h) > 2.2 ? 'lunge' : 'bite', side: D.side })) {
          D.k = 'jaws';
          D.t = 0;
        }
      } else if (D.t > (W.phase === 'chase' ? 2.6 : 1.5) || left > 7 || (r.mode && r.mode !== 'attack')) end(h, 1.5);
      return walk(h, x, z, clamp(speed(B) + 5.5, 5.5, RUN + 0.5), dt, { stop: 0, past: B, room: -0.3, on: true, sharp: true });
    }
    if (D.k === 'jaws') {
      be(h, { snarl: 0.8 });
      const at = mark(h, B, p);
      if (!h.bite) r.reach = (h.goal ??= new V3()).copy(at).divideScalar(h.s);
      if (r.mode !== 'attack') {
        if (!D.hit) voice(h, 'jaws', 0.7);
        end(h, D.hit ? rnd(3, 6) : rnd(2, 4));
        return away(h, B, dt);
      }
      const o = walk(h, at.x, at.z, clamp(speed(B) + 2, 2, RUN), dt, { stop: 0, past: B, room: -0.4 });
      return o;
    }
    // out of reach of antlers and hooves before he has turned round
    if (D.k === 'back') {
      if (D.t > D.T || d > 8.5) h.do = null;
      return away(h, B, dt);
    }
    return null;
  }
  function end(h, cool) {
    h.cool = cool;
    h.bite = null;
    h.e.rig.latch = 0;
    h.do = { k: 'back', t: 0, T: rnd(0.8, 1.3) };
  }
  function away(h, B, dt) {
    const a = Math.atan2(X(h) - X(B), Z(h) - Z(B)),
      // not past his face
      f = wrap(a - yaw(B)),
      to = a + (Math.abs(f) < 1.2 ? Math.sign(f || 1) * 0.5 : 0);
    be(h, { snarl: 0.4 });
    return walk(h, X(h) + Math.sin(to) * 6, Z(h) + Math.cos(to) * 6, W.phase === 'chase' ? 6.5 : 5, dt, { stop: 0, past: B });
  }
  // Called when everybody stands where he will stand in this frame: have the teeth met the skin?
  function hold(h, dt) {
    const D = h.do,
      B = W.target,
      r = h.e.rig;
    if (!D || D.k !== 'jaws' || !B || r.mode !== 'attack') return;
    // everybody has been moved since these two were looked at last, and a head at full stretch is quick: once more, so that teeth end at the skin
    G.contacts?.pair?.(h, B, {});
    const F = G.contacts?.form?.(B),
      m = r.muzzle(p).multiplyScalar(h.s);
    if (h.bite) {
      // it hangs on for a moment and is pulled along
      const b = h.bite,
        R = B.e.rig;
      q.copy(b.at).applyQuaternion(R.Q[b.j]).add(R.P[b.j]).multiplyScalar(B.s);
      r.reach = (h.goal ??= new V3()).copy(q).divideScalar(h.s);
      r.grip = { v: clamp((R.v * B.s * (B.pace || 1) * Math.cos(wrap(R.yaw - r.yaw)) + (q.distanceTo(m) - 0.03) * 5) / (h.s * h.pace), 0, 13) };
      if (q.distanceTo(m) > 0.34 || R.mode === 'dodge' || R.air) r.latch = 0;
      return;
    }
    const M = r.spec.moves[r.move];
    if (D.hit || r.t < M.hit[0] || r.t > M.hit[1] + 0.04 || !F) return;
    const d = F.depth(m.x, m.y, m.z, 127, skin);
    if (d > 0.075) return;
    D.hit = true;
    strike(h, B, m, skin, dt);
  }
  function strike(h, B, m, o) {
    const r = h.e.rig,
      R = B.e.rig,
      L = level(),
      where = h.do.where,
      region = where === 'neck' ? 'neck' : where === 'flank' ? 'flank' : h.do.side > 0 ? 'lh' : 'rh',
      dmg = (where === 'neck' ? 9 : where === 'flank' ? 6.5 : 5.5) * L.dmg * (0.75 + 0.45 * h.nerve) * rnd(0.85, 1.15) * (B.me ? 1 : 0.8),
      j = R.ix[where === 'neck' ? 'neck2' : where === 'flank' ? 'spine1' : 'tib' + (h.do.side > 0 ? 'L' : 'R')];
    m.x -= o.x * o.d;
    m.y -= o.y * o.d;
    m.z -= o.z * o.d;
    dirV.set(-o.x, -o.y * 0.3, -o.z).normalize();
    W.bites++;
    W.heart = Math.min(L.heart + 1.2, W.heart + 0.12);
    snd?.bite?.(troop.pan(h), troop.loud(h), h);
    r.latch = rnd(0.25, 0.5) * (R.v > 6 ? 0.6 : 1);
    h.bite = { j, at: new V3().copy(m).divideScalar(B.s).sub(R.P[j]).applyQuaternion(R.Q[j].clone().invert()) };
    // a calf is worried and thrown down, not killed before your eyes
    const least = B.calf ? 1 : 0;
    if (B.me) G.needs?.spend?.(B, 0.07);
    else B.stam = Math.max(0, (B.stam ?? 1) - 0.12);
    G.rival.harm(B, Math.min(dmg, Math.max(0.5, B.hp - least)), dirV, 0.24, false, h, { p: m.clone(), region, kind: 'bite' });
  }

  // ---- getting hurt, getting away
  G.on?.('hit', e => {
    const h = e.to;
    if (h?.kind !== 'wolf' || !W.all.includes(h)) return;
    W.hits++;
    h.bite = null;
    h.e.rig.latch = 0;
    h.do = null;
    h.sprung = null;
    h.fear = rnd(2, 3.4) + e.dmg * 0.05;
    h.cool = 4;
    const L = level();
    W.heart -= clamp(e.dmg / 11, 0.35, 1.6) * (e.by?.me ? 1 : 0.7);
    if (!h.dead) voice(h, 'yelp');
    if (h.hp < h.max * (0.42 - 0.12 * L.bold) && !h.dead) h.quit = true;
    next = Math.max(next, 1.2);
    for (const o of pack()) if (o !== h && far(o, h) < 5 && Math.random() < 0.5 - 0.3 * L.bold) o.cool = Math.max(o.cool, 2);
  });
  G.on?.('down', e => {
    if (e.who?.kind !== 'wolf' || !W.all.includes(e.who)) return;
    e.who.do = e.who.bite = null;
    W.heart -= 1.8;
  });
  function scared(h, dt) {
    const B = W.target || me,
      a = Math.atan2(X(h) - X(B), Z(h) - Z(B));
    be(h, { tuck: 1 });
    if (h.sprung !== h.by && h.e.rig.mode === 'hurt' && h.e.rig.t > 0.26 && far(h, B) < 4.5 && h.e.rig.dodge({ back: true })) h.sprung = h.by;
    return walk(h, X(h) + Math.sin(a) * 6, Z(h) + Math.cos(a) * 6, far(h, B) < 12 ? 6.2 : 2, dt, { stop: 0, past: B });
  }
  function leaving(h, dt) {
    const e = (h.exit ??= edge(h, 0)),
      d = Math.hypot(e.x - X(h), e.z - Z(h)),
      gone = d < 5;
    h.haste = Math.max(0, (h.haste || (h.quit && !h.slow ? ((h.slow = true), 4) : 0)) - dt);
    be(h, { tuck: h.haste > 0 || h.quit ? 0.9 : 0 });
    // out of the picture, or lost between the trunks
    if ((gone || h.near > 34) && (!h.e.group.visible || (gone && h.near > 26))) {
      h.away = true;
      h.slow = false;
      h.exit = null;
      h.e.group.visible = false;
      return null;
    }
    if (gone) h.exit = edge(h, 0);
    // once it is far enough it looks round
    if (h.haste <= 0 && h.near > 24 && h.near < 34 && (h.back = (h.back || 0) + dt) < 2.2) {
      const o = told(h);
      h.e.rig.lookAt = yaw(h) + clamp(wrap(bearing(h, X(me), Z(me)) - yaw(h)), -1.4, 1.4);
      return o;
    }
    return walk(h, e.x, e.z, h.haste > 0 ? 9 : h.hp < h.max * 0.5 ? 2 : W.why === 'driven' ? LOPE : TROT, dt);
  }
  function feed(h, dt) {
    const B = W.target || W.at;
    if (!B || (W.linger != null && (W.linger -= dt / Math.max(1, pack().length)) < 0) || W.t > fed + 8) {
      W.linger = null;
      leave('gone');
      return null;
    }
    const a = (h.i / Math.max(1, pack().length)) * 6.283,
      mine = !B.me && !G.all.includes(B),
      R = mine ? 1.15 : 5.5,
      x = X(B) + Math.sin(a) * R,
      z = Z(B) + Math.cos(a) * R,
      d = Math.hypot(x - X(h), z - Z(h)),
      face = bearing(h, X(B), Z(B));
    // whoever comes to the table uninvited is warned, and if he keeps coming they give it up
    const dm = far(h, me);
    if (mine && dm < 8 && !me.dead) {
      be(h, { snarl: 1, stalk: 0.4 });
      if (dm < 4.5) {
        W.linger = null;
        leave('driven');
      }
      return turnTo(h, told(h), bearing(h, X(me), Z(me)));
    }
    if (d > 0.7) {
      be(h, null);
      return walk(h, x, z, d > 5 ? TROT : WALK, dt, { stop: 0.4, past: B });
    }
    be(h, mine ? { eat: Math.sin(G.time * 0.4 + h.i * 1.7) > -0.6 ? 1 : 0 } : { stalk: 0.2 });
    return turnTo(h, told(h), face);
  }
  W.pack = pack;
  W.howl = howl;
  W.choose = choose;
  return W;
}
