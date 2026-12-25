// What goes on in a cow's head. The herd has a rhythm (feed, walk in file behind the old cow, drink, lie down and chew, get up one
// after another) and every animal its own temper, its favourite neighbour, its turn to keep watch and its quarrels.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { rnd } from './fx.js';

const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  gap = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b)),
  pick = (a, b) => a + (b - a) * Math.random();

export function makeMind(G, H, nav) {
  const { world, snd } = G,
    groups = new Map();
  let mewT = 3,
    beat = 0;

  // ---- temper, once per animal
  function birth(h, i = 0) {
    h.mind = {
      rank: i, // 0 = the old one who leads
      wary: Math.random(),
      cross: Math.random(), // how easily she lays her ears back
      greedy: Math.random(),
      fill: 0.15 + Math.random() * 0.5, // paunch: grass goes in by the hour and is chewed lying down
      thirst: Math.random() * 0.35,
      friend: null,
      doing: 'graze',
      t: 1 + Math.random() * 6, // seconds left of it
      up: 4 + Math.random() * 20, // seconds until she lifts her head to look round
      spot: null,
      late: 0, // she answers the others with a delay of her own
      quarrel: 20 + Math.random() * 40,
      itch: 20 + Math.random() * 60,
      total: {},
    };
    return h;
  }

  // ---- acts: the rig's own where it knows them, the older poses where it does not
  const acting = (h, n) => h.e.rig.mode === 'act' && (!n || h.e.rig.acts.name === n);
  const busy = h => h.e.rig.mode && !acting(h, 'graze') && !down(h) && !acting(h, 'drink');
  // on the ground, on the way there or on the way up. Lying still has names of its own
  const BED = { lie: 1, rest: 1, sleep: 1, chew: 1, rise: 1 };
  const down = h => acting(h) && (h.e.rig.acts.down > 0 || h.e.rig.acts.name in BED);
  // these can be left off at any moment; a shake or a scratch is finished first
  const SOFT = { graze: 1, drink: 1, nuzzle: 1, nurse: 1, lick: 1, sniff: 1, browse: 1 };
  // wants to be doing this act this very moment (or none). True when the rig is on it
  function act(h, n, o) {
    const r = h.e.rig;
    if (n) {
      if (acting(h, n) || (n === 'lie' && down(h) && !acting(h, 'rise'))) return true;
      if (r.mode) return false;
      return r.act(n, o) !== false && acting(h, n);
    }
    if (acting(h) && r.acts.name in SOFT) r.stopAct();
    else if (down(h) && !acting(h, 'rise')) r.stopAct();
    return !r.mode;
  }

  // ---- the herd: cows who go with the same bull, or with none
  function gather(dt) {
    for (const g of groups.values()) g.m.length = 0;
    for (const h of G.cows) {
      if (h.dead || h.away || h.calf) continue;
      const k = h.lord || null;
      let g = groups.get(k);
      if (!g)
        groups.set(
          k,
          (g = { lord: k, m: [], phase: 'feed', t: pick(35, 75), x: X(h), z: Z(h), dir: Math.random() * 6.28, creep: 5, trail: [], goal: null, next: null }),
        );
      g.m.push(h);
      h.group = g;
    }
    for (const [k, g] of groups) {
      if (!g.m.length) {
        groups.delete(k);
        continue;
      }
      g.lead = null;
      g.cx = g.cz = g.thirst = g.fill = 0;
      for (const h of g.m) {
        g.cx += X(h) / g.m.length;
        g.cz += Z(h) / g.m.length;
        g.thirst += h.mind.thirst / g.m.length;
        g.fill += h.mind.fill / g.m.length;
        if (!h.courted && (!g.lead || h.mind.rank < g.lead.mind.rank)) g.lead = h;
      }
      g.lead ||= g.m[0];
      g.m.sort((a, b) => a.mind.rank - b.mind.rank);
      for (const h of g.m)
        if (!h.mind.friend || h.mind.friend.group !== g || h.mind.friend.dead) h.mind.friend = g.m.length > 1 ? g.m[(g.m.indexOf(h) ^ 1) % g.m.length] : null;
      if (g.lead.mind.friend === g.lead) g.lead.mind.friend = null;
      mood(g, dt);
    }
  }
  const good = (x, z) => !nav.wall(x, z) && !nav.wet(x, z) && Math.hypot(x, z) < 60 && world.forage(x, z) > 0.2;

  // a pasture some way off, better grass preferred, not too near the road
  function pasture(g, near = 12, far = 22) {
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 24; i++) {
      const a = Math.random() * 6.283,
        d = pick(near, far),
        x = g.cx + Math.sin(a) * d,
        z = g.cz + Math.cos(a) * d;
      if (!good(x, z)) continue;
      let q = world.forage(x, z) * 8 - Math.hypot(x, z) * 0.12 - (Math.abs(x - G.roadX(z)) < 9 ? 8 : 0) - Math.random() * 4;
      if (g.lord?.e) q -= Math.hypot(x - X(g.lord), z - Z(g.lord)) * 0.25;
      if (q > bq) {
        bq = q;
        best = { x, z };
      }
    }
    return best || nav.free(0, 0);
  }
  // the nearest water one can walk down to: the point where the bank meets it, seen from (x, z)
  function shore(x, z) {
    let best = null,
      bd = 1e9;
    for (let k = -60; k <= 60; k += 3)
      for (const s of [1, -1]) {
        // walk towards the creek from this side until the water is a hand deep
        const zz = clamp(z + k, -62, 62);
        for (let u = 0; u < 90; u += 0.5) {
          const xx = x - s * u;
          if (Math.abs(xx) > 70) break;
          if (world.water.depth(xx, zz) > 0.06) {
            const d = Math.hypot(xx - x, zz - z);
            if (d < bd && !nav.wall(xx + s * 1.5, zz)) {
              bd = d;
              best = { x: xx, z: zz, s };
            }
            break;
          }
        }
      }
    return best;
  }
  function go(g, goal, next) {
    g.goal = goal;
    g.next = next;
    g.phase = 'move';
    g.t = 90;
    g.trail = [];
    g.cut = 0;
    g.since = 0;
    if (g.lead && H.near(g.lead) < 45) mew(g.lead);
    g.m.forEach((h, i) => (h.mind.late = h === g.lead ? 0 : pick(0.5, 2.2) + i * pick(0.8, 1.7)));
  }
  // what the herd as a whole is up to
  function mood(g, dt) {
    g.t -= dt;
    g.since = (g.since || 0) + dt;
    const n = g.m.length;
    if (g.phase === 'feed') {
      // grazing elk drift on, all more or less the same way
      if ((g.creep -= dt) < 0) {
        g.creep = pick(9, 16);
        for (let i = 0; i < 8; i++) {
          const a = g.dir + rnd(0.5 + i * 0.35),
            d = pick(2.5, 5);
          if (good(g.x + Math.sin(a) * d * 2.5, g.z + Math.cos(a) * d * 2.5)) {
            g.dir = a;
            g.x += Math.sin(a) * d;
            g.z += Math.cos(a) * d;
            break;
          }
        }
      }
      if (g.thirst > 0.72 || g.lead.mind.thirst > 0.85) {
        const w = shore(g.cx, g.cz);
        if (w) go(g, w, 'drink');
      } else if (g.t < 0) {
        // more than half of the day is spent lying down
        if (g.fill > 0.42) {
          g.phase = 'rest';
          g.t = pick(135, 205);
          g.m.forEach(h => (h.mind.late = pick(1, 12)));
        } else if (world.forage(g.cx, g.cz) > 0.35 && Math.random() < 0.8)
          g.t = pick(30, 60); // still good here
        else go(g, pasture(g), 'feed');
      }
    } else if (g.phase === 'move') {
      const d = Math.hypot(X(g.lead) - g.goal.x, Z(g.lead) - g.goal.z);
      if (d < (g.next === 'drink' ? 5 : 3) || g.t < 0) {
        g.phase = g.next;
        g.x = g.goal.x;
        g.z = g.goal.z;
        g.t = g.phase === 'drink' ? 60 : pick(70, 120);
        g.creep = 4;
        g.m.forEach((h, i) => {
          h.mind.late = pick(0, 1.5);
          h.mind.spot = null;
          h.mind.bank = null;
        });
      }
    } else if (g.phase === 'drink') {
      let dry = 0;
      for (const h of g.m) if (h.mind.thirst > 0.12) dry++;
      if (!dry || g.t < 0) go(g, pasture(g, 12, 22), 'feed');
    } else if (g.phase === 'rest') {
      if (g.t < 0) {
        // the old one gets up first, stretches, and one after another they follow
        g.phase = 'feed';
        g.t = pick(60, 110);
        g.x = g.cx;
        g.z = g.cz;
        g.creep = 14;
        g.m.forEach((h, i) => (h.mind.late = h === g.lead ? 0 : pick(1.5, 4) + i * pick(1.5, 3.5)));
      }
    }
    if (n > 1 && g.phase !== 'rest') {
      // anchor never runs away from the animals themselves
      const d = Math.hypot(g.x - g.cx, g.z - g.cz);
      if (g.phase === 'feed' && d > 9) {
        g.x = lerp(g.x, g.cx, 0.3);
        g.z = lerp(g.z, g.cz, 0.3);
      }
    }
    if (g.phase === 'move') {
      const T = g.trail,
        l = T[T.length - 1],
        x = X(g.lead),
        z = Z(g.lead);
      if (!l || Math.hypot(l.x - x, l.z - z) > 0.9) {
        T.push({ x, z });
        if (T.length > 60) {
          T.shift();
          g.cut = (g.cut || 0) + 1;
        }
      }
    }
  }

  // ---- voices
  function mew(h, k = 1) {
    if (h.e.rig.mode && !acting(h)) return;
    const d = H.near(h);
    if (d < 60) (h.calf ? snd.newborn : snd.mew).call(snd, H.side(h), clamp(0.42 - d / 130, 0.02, 0.4) * k, h);
    h.mind.call = 0.8;
  }

  // a word for somebody close by, the mouth nearly shut
  function hum(h, k = 1) {
    const d = H.near(h);
    if (!snd.softMew || d > 16) return mew(h, 0.8 * k);
    if (h.e.rig.mode && !acting(h)) return;
    snd.softMew(H.side(h), clamp(1.15 - d / 15, 0.08, 1) * Math.min(k, 1.3), h);
    h.mind.call = 0.8;
  }

  // ---- picking a place to feed: her own patch, near the herd and her friend, never on top of somebody
  function patch(h, g, all) {
    const m = h.mind,
      r = h.e.rig,
      x = X(h),
      z = Z(h),
      n = g.m.length,
      room = 4 + n * 0.9;
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 14; i++) {
      const own = i < 9,
        a = own ? r.yaw + rnd(1.0) : Math.random() * 6.283,
        d = own ? pick(1.8, 4.6) : Math.sqrt(Math.random()) * room,
        px = (own ? x : g.x) + Math.sin(a) * d,
        pz = (own ? z : g.z) + Math.cos(a) * d;
      if (!good(px, pz)) continue;
      let q = world.forage(px, pz) * (2 + 2 * m.greedy) - Math.random();
      const off = Math.hypot(px - g.x, pz - g.z);
      q -= off > room ? (off - room) * 0.8 : 0;
      q -= Math.hypot(px - x, pz - z) * 0.12;
      if (m.friend) q -= Math.abs(Math.hypot(px - X(m.friend), pz - Z(m.friend)) - 5) * 0.1;
      for (const o of all) {
        if (o === h) continue;
        const s = o.mind?.spot,
          d1 = Math.hypot(px - X(o), pz - Z(o)),
          d2 = s ? Math.hypot(px - s.x, pz - s.z) : 9;
        const e = Math.min(d1, d2);
        if (e < (o.bull ? 6 : 4.2)) q -= ((o.bull ? 6 : 4.2) - e) * 2.4;
      }
      if (q > bq) {
        bq = q;
        best = { x: px, z: pz };
      }
    }
    return best || { x: x + Math.sin(r.yaw) * 2, z: z + Math.cos(r.yaw) * 2 };
  }

  const stand = { dir: null, speed: 0, face: null };
  // turns until (x, z) can be looked at: a few steps in a bow, not a spin
  function regard(h, x, z, far = 1.15, fast = false) {
    const r = h.e.rig,
      to = Math.atan2(x - X(h), z - Z(h)),
      off = wrap(to - r.yaw),
      inp = (h.inp ??= { dir: null, speed: 0, face: null });
    inp.face = null;
    if (!h.regardOn && Math.abs(off) > far + 0.45) h.regardOn = Math.sign(off);
    if (h.regardOn && Math.abs(off) < far * 0.75) h.regardOn = 0;
    r.lookAt = r.yaw + clamp(off, -1.25, 1.25);
    if (h.regardOn && !r.mode) {
      inp.dir = r.yaw + h.regardOn * (fast ? 0.5 : 0.34);
      inp.speed = fast ? 0.9 : 0.5;
    } else {
      inp.dir = null;
      inp.speed = 0;
    }
    return inp;
  }

  // ---- one cow, one moment. Returns what her feet should do; sets h.want = { graze, alert }
  function think(h, dt, all) {
    const m = h.mind,
      g = h.group,
      r = h.e.rig;
    h.graze = 0;
    h.heed = 0;
    m.up -= dt;
    m.t -= dt;
    m.itch -= dt;
    m.quarrel -= dt;
    m.late = Math.max(0, m.late - dt);
    m.thirst = Math.min(1, m.thirst + dt / (down(h) ? 1500 : 900));
    m.fill = Math.max(0, m.fill - (down(h) ? dt / 300 : dt / 1200));
    m.total[m.doing] = (m.total[m.doing] || 0) + dt;
    if (m.call > 0) {
      m.call -= dt;
      if (!down(h) && r.v < 2) h.say.say('mew', 0.9);
    }
    if (!g) return stand;
    // ---- something was heard or seen: head up, look there
    if (m.doing === 'up') {
      if (m.t <= 0) {
        m.doing = 'graze';
        m.up = watchful(h);
        m.t = pick(4, 9);
      } else {
        h.heed = m.look ? 0.8 : 0.35;
        if (down(h)) {
          if (m.look) r.lookAt = r.yaw + clamp(wrap(Math.atan2(m.look.x - X(h), m.look.z - Z(h)) - r.yaw), -1.2, 1.2);
          return stand;
        }
        if (act(h, null) && m.look) return regard(h, m.look.x, m.look.z, 1.5);
        return stand;
      }
    }
    if (g.phase === 'rest' && !m.late) return rest(h, g, dt, all);
    if (down(h)) {
      m.doing = 'lie';
      if (m.late <= 0) act(h, null); // time to get up
      return stand;
    }
    if (m.bed) {
      // up again: a good stretch first
      if (m.laid && !r.mode && Math.random() < 0.7) act(h, 'stretch');
      m.bed = null;
    }
    if (busy(h)) return stand;
    if (g.phase === 'move' && !m.late) return follow(h, g, dt, all);
    if (g.phase === 'drink' && !m.late) return drink(h, g, dt, all);
    return feed(h, g, dt, all);
  }
  // seconds to the next look round. In a herd they take turns: the more eyes, the longer each can eat
  const watchful = h => (6 + -Math.log(1 - Math.random() * 0.95) * 13) * lerp(1.35, 0.7, h.mind.wary) * (1 + 0.06 * (h.group?.m.length || 1));

  function look(h, x, z, t) {
    const m = h.mind;
    m.doing = 'up';
    m.t = t;
    m.look = x == null ? null : { x, z };
  }

  function feed(h, g, dt, all) {
    const m = h.mind,
      r = h.e.rig;
    // a row over a patch: the older cow walks up, ears flat, and the younger one goes elsewhere
    if (m.foe) return row(h, g, dt, all);
    if (m.pal) return groom(h, g, dt, all);
    if (m.quarrel < 0) {
      m.quarrel = pick(40, 110) * lerp(1.4, 0.6, m.cross);
      const v = g.m.find(o => o !== h && o.mind.rank > m.rank && gap(o, h) < 7 && o.mind.doing === 'graze' && !o.courted && !o.mind.foe && !o.mind.pal);
      if (v && Math.random() < 0.7) {
        m.foe = v;
        m.t = 9;
        m.spot = null;
      }
    }
    if (m.itch < 0 && r.v < 0.1) {
      m.itch = pick(35, 95);
      const p = m.friend;
      if (p && gap(p, h) < 6 && Math.random() < 0.4 && !p.mind.pal && !p.mind.foe && p.mind.doing === 'graze' && !p.courted) {
        m.pal = p;
        m.close = m.set = false;
        m.hand = m.lick = 0;
        m.t = pick(12, 18);
        m.spot = null;
        return stand;
      }
      if (act(h, null)) {
        const n = Math.random();
        act(h, n < 0.34 ? 'shake' : n < 0.62 ? 'scratch' : n < 0.86 ? 'lick' : n < 0.93 ? 'dung' : 'urinate', { flank: true });
      }
      if (r.mode) return stand;
    }
    if (busy(h)) return stand;
    const s = m.spot;
    if (!s) {
      m.spot = patch(h, g, all);
      m.bites = 3 + ((Math.random() * 4) | 0);
      m.doing = 'go';
      m.t = 14;
      return stand;
    }
    if (m.doing === 'go') {
      const far = Math.hypot(s.x - X(h), s.z - Z(h));
      if (far < 0.7 || m.t <= 0) {
        m.doing = 'graze';
        m.t = pick(5, 11);
      } else {
        // a few steps further she keeps her nose in the grass
        h.graze = far < 1.7 && m.nibble ? 0.95 : 0;
        if (!h.graze && !act(h, null)) return stand;
        return calmly(h, nav.walk(h, s.x, s.z, h.graze ? NIBBLE : AMBLE, dt, all), dt);
      }
    }
    m.doing = 'graze';
    h.graze = 1;
    m.fill = Math.min(1, m.fill + dt / 150);
    if (m.up < 0) {
      const others = g.m.reduce((n, o) => n + (o !== h && o.mind.doing === 'up' ? 1 : 0), 0);
      if (others > g.m.length * 0.25)
        m.up = pick(1.5, 4); // somebody is already watching
      else {
        look(h, null, null, pick(2, 5.5));
        if (Math.random() < 0.6) {
          const a = r.yaw + rnd(1.9);
          m.look = { x: X(h) + Math.sin(a) * 20, z: Z(h) + Math.cos(a) * 20 };
        }
        return stand;
      }
    }
    if (m.t <= 0) {
      if (m.bites-- > 0) {
        const a = r.yaw + rnd(0.45),
          d = pick(0.9, 1.6),
          x = X(h) + Math.sin(a) * d,
          z = Z(h) + Math.cos(a) * d;
        if (good(x, z) && !all.some(o => o !== h && Math.hypot(X(o) - x, Z(o) - z) < 2.9)) {
          m.spot = { x, z };
          m.nibble = true;
          m.doing = 'go';
          m.t = 5;
        } else m.bites = 0;
      } else {
        m.spot = null;
        m.nibble = false;
      }
    }
    return stand;
  }
  const NIBBLE = { v: 0.55, stop: 0.35 },
    AMBLE = { v: 1.05, stop: 0.6 };

  function row(h, g, dt, all) {
    const m = h.mind,
      v = m.foe,
      r = h.e.rig,
      d = gap(h, v);
    if (m.t <= 0 || v.dead || v.group !== g || d > 11) {
      m.foe = null;
      m.t = pick(3, 6);
      m.spot = { x: X(h), z: Z(h) };
      m.doing = 'graze';
      return stand;
    }
    if (!act(h, null)) return stand;
    m.doing = 'row';
    r.lookAt = Math.atan2(X(v) - X(h), Z(v) - Z(h));
    if (d < 2.9) {
      h.say.say('threat', 1);
      if (!m.done) {
        m.done = true;
        m.t = 1.6;
        if (Math.random() < 0.55) h.say.strike(Math.random() < 0.5 ? 1 : -1);
        // the other gives way: a few quick steps, out of reach
        const a = Math.atan2(X(v) - X(h), Z(v) - Z(h)) + rnd(0.5),
          o = nav.free(X(v) + Math.sin(a) * 4.2, Z(v) + Math.cos(a) * 4.2);
        v.mind.yield = { x: o.x, z: o.z, t: 3.4 };
        if (H.near(h) < 30) snd.grunt(H.side(h), 0.12, 0);
      }
      return stand;
    }
    if (m.done) {
      m.done = false;
      m.t = 0;
      return stand;
    }
    if (d < 4.5) h.say.say('threat', 0.8);
    return nav.walk(h, X(v), Z(v), SCOLD, dt, all, v);
  }

  const SCOLD = { v: 1.3, stop: 2.5, slack: 1.2 },
    CLOSE = { v: 0.95, stop: 0.38 };
  // licking the neck of a friend: she comes alongside, the other keeps still for it
  function groom(h, g, dt, all) {
    const m = h.mind,
      p = m.pal,
      r = h.e.rig,
      q = p.e.rig;
    if (m.t <= 0 || p.dead || p.group !== g || gap(p, h) > 9 || p.mind.doing === 'go' || p.mind.foe || p.mode === 'flee') {
      m.pal = null;
      h.with = null;
      m.t = pick(3, 6);
      m.spot = null;
      return stand;
    }
    if (!act(h, null)) return stand;
    m.doing = 'groom';
    p.mind.t = Math.max(p.mind.t, 1);
    // a place square to her shoulder
    const c = Math.sin(q.yaw),
      k = Math.cos(q.yaw),
      sx = X(p) + c * 0.62 * p.s,
      sz = Z(p) + k * 0.62 * p.s;
    m.hand ||= Math.sign((X(h) - X(p)) * k - (Z(h) - Z(p)) * c) || 1;
    const tx = sx + k * m.hand * 1.62,
      tz = sz - c * m.hand * 1.62,
      d = Math.hypot(tx - X(h), tz - Z(h)),
      to = Math.atan2(sx - X(h), sz - Z(h));
    if (d > 0.42 && !m.close) return nav.walk(h, tx, tz, CLOSE, dt, all, p);
    m.close = true;
    if (Math.abs(wrap(to - r.yaw)) > 0.35 && r.v < 0.6 && !m.set)
      return Object.assign((h.inp ??= {}), { dir: r.yaw + clamp(wrap(to - r.yaw), -0.34, 0.34), speed: 0.3, face: null });
    m.set = true;
    const t = (m.lick = (m.lick || 0) + dt),
      n = p.e.rig.P[p.e.rig.ix.neck1];
    const a = (m.lickAt ??= { x: 0, y: 0, z: 0 });
    a.x = n.x * p.s + k * m.hand * 0.17;
    a.z = n.z * p.s - c * m.hand * 0.17;
    a.y = n.y * p.s + 0.12;
    if (!acting(h, 'lick') && !act(h, 'lick', { at: a, n: 9 })) {
      a.y += 0.07 * Math.sin(t * 4.4) - 0.02;
      h.say.say('reach', 1, a, LICK);
    }
    if (m.t < 0.4) (m.close = m.set = false), (m.hand = 0), (m.lick = 0);
    return stand;
  }
  const LICK = { head: -38 };

  // ---- on the way: the old cow walks in front, everybody else steps where she stepped
  function follow(h, g, dt, all) {
    const m = h.mind,
      r = h.e.rig;
    m.foe = m.pal = null;
    if (!act(h, null)) return stand;
    m.doing = 'walk';
    m.spot = null;
    if (h === g.lead) {
      const slow = g.m.some(o => o !== h && gap(o, h) > 17); // waits for stragglers, looking back
      if (slow && (g.stop = (g.stop || 0) + dt) < 9) {
        if (g.stop > 1) return regard(h, g.cx, g.cz, 2.2);
      } else if (!slow) g.stop = Math.max(0, (g.stop || 0) - dt * 0.4);
      return nav.walk(h, g.goal.x, g.goal.z, { v: 1.25, stop: 1.5, slack: 2 }, dt, all);
    }
    // along her track: a point three steps ahead of where it stands on it, at the pace of the one in front
    const T = g.trail;
    if (m.trail !== T || !T.length) {
      m.trail = T;
      m.step = 0;
    }
    let k = clamp(m.step - (g.cut || 0), 0, Math.max(0, T.length - 1)),
      bd = 1e9;
    for (let i = k; i < Math.min(T.length, k + 9); i++) {
      const d = Math.hypot(T[i].x - X(h), T[i].z - Z(h));
      if (d < bd) {
        bd = d;
        k = i;
      }
    }
    m.step = k + (g.cut || 0);
    m.along = m.step - Math.max(0, bd - 0.6);
    // who set off sooner walks further up: rank only decides who leads
    let front = g.lead;
    for (const o of g.m)
      if (
        o !== h &&
        o !== g.lead &&
        !o.courted &&
        !o.mind.late &&
        o.mind.trail === T &&
        o.mind.along > m.along &&
        (front === g.lead || o.mind.along < front.mind.along)
      )
        front = o;
    // between two marks the point glides, or she would jerk her head at every one
    const e = T.length - 1,
      A = T[Math.min(e, k)] || g.lead.e.rig.pos,
      B = T[Math.min(e, k + 1)] || A,
      l = (B.x - A.x) ** 2 + (B.z - A.z) ** 2,
      u = l ? clamp(((X(h) - A.x) * (B.x - A.x) + (Z(h) - A.z) * (B.z - A.z)) / l, 0, 1) : 0,
      P = T[Math.min(e, k + 3)],
      Q = T[Math.min(e, k + 4)],
      room = gap(h, front),
      v = clamp(1.25 + (room - 3.4) * 0.3, 0, room > 14 ? 3.4 : 2.1);
    m.halt = v < (m.halt ? 0.75 : 0.35);
    if (m.halt) return stand;
    if (!P) return stand;
    FILE.v = Math.max(v, 0.5);
    return calmly(h, nav.walk(h, lerp(P.x, Q.x, u), lerp(P.z, Q.z, u), FILE, dt, all), dt);
  }
  // nobody weaves on the way to grass or water: small corrections are left out, bigger ones come in slowly
  function calmly(h, inp, dt) {
    const m = h.mind,
      y = h.e.rig.yaw;
    if (inp.dir == null) m.bow = 0;
    else {
      m.bow = lerp(m.bow || 0, wrap(inp.dir - y), 1 - Math.exp(-2.4 * dt));
      inp.dir = y + m.bow * ss(0.02, 0.16, Math.abs(m.bow));
    }
    return inp;
  }

  const FILE = { v: 1.2, stop: 0.4, slack: 1.6, on: true };

  // ---- at the water: each her own place on the bank, forefeet at the edge
  function drink(h, g, dt, all) {
    const m = h.mind,
      r = h.e.rig;
    m.foe = m.pal = null;
    if (!m.bank) {
      let best = null,
        bq = 1e9;
      for (let k = -14; k <= 14; k += 1) {
        const z = g.goal.z + k,
          s = g.goal.s || 1;
        if (Math.abs(z) > 66) continue;
        // from dry land towards the middle until the nose would be over water
        let x = g.goal.x + s * 6;
        for (let u = 0; u < 14 && world.water.depth(x, z) < 0.07; u += 0.2) x -= s * 0.2;
        if (world.water.depth(x, z) < 0.05 || nav.wall(x + s * 1.3, z)) continue;
        const px = x + s * 1.02 * h.s;
        let q = Math.hypot(px - X(h), z - Z(h)) * 0.3 + Math.random() * 0.4;
        for (const o of all) {
          if (o === h) continue;
          const b = o.mind?.bank;
          if (b && Math.hypot(b.px - px, b.z - z) < 2.3) q += 20;
          if (Math.hypot(X(o) - px, Z(o) - z) < 2) q += 6;
        }
        if (q < bq) {
          bq = q;
          best = { x, z, px, s };
        }
      }
      m.bank = best || { x: g.goal.x, z: g.goal.z, px: g.goal.x + (g.goal.s || 1), s: g.goal.s || 1 };
      m.t = 40;
    }
    const b = m.bank;
    if (m.thirst < 0.08 || m.doing === 'full') {
      // enough: step back and wait for the others
      m.doing = 'full';
      if (!act(h, null)) return stand;
      const a = { x: b.px + b.s * 5, z: b.z };
      if (Math.hypot(a.x - X(h), a.z - Z(h)) > 1.6 && !h.there) return nav.walk(h, a.x, a.z, { v: 0.9, stop: 1.4 }, dt, all);
      return stand;
    }
    const d = Math.hypot(b.px - X(h), b.z - Z(h)),
      to = Math.atan2(b.x - X(h), b.z - Z(h));
    if (m.doing !== 'drink') {
      m.doing = 'walk';
      if (d > 0.45 && m.t > 0) return nav.walk(h, b.px, b.z, { v: d > 3 ? 1.1 : 0.7, stop: 0.4 }, dt, all);
      if (Math.abs(wrap(to - r.yaw)) > 0.25 && r.v < 0.7)
        return Object.assign((h.inp ??= {}), { dir: r.yaw + clamp(wrap(to - r.yaw), -0.34, 0.34), speed: 0.25, face: null });
      m.doing = 'drink';
      m.t = 99;
    }
    b.at ??= { x: b.x, y: world.water.level(b.x, b.z), z: b.z };
    if (!act(h, 'drink', { at: b.at })) h.graze = r.mode ? 0 : 1;
    m.thirst = Math.max(0, m.thirst - dt / 22);
    if (m.up < 0) {
      m.up = watchful(h);
      m.look = null;
      m.t = 99;
    }
    return stand;
  }

  // ---- lying down: a bed of her own, facing away from the others, chewing with half-closed eyes
  function rest(h, g, dt, all) {
    const m = h.mind,
      r = h.e.rig;
    m.foe = m.pal = null;
    if (!m.bed) {
      let best = null,
        bq = 1e9;
      for (let i = 0; i < 16; i++) {
        const a = Math.random() * 6.283,
          d = Math.random() * (3 + g.m.length),
          x = g.cx + Math.sin(a) * d,
          z = g.cz + Math.cos(a) * d;
        if (!good(x, z)) continue;
        let q = Math.hypot(x - X(h), z - Z(h)) * 0.25;
        for (const o of all) {
          if (o === h) continue;
          const b = o.mind?.bed,
            e = Math.min(b ? Math.hypot(b.x - x, b.z - z) : 9, Math.hypot(X(o) - x, Z(o) - z));
          if (e < 4) q += (4 - e) * 4;
        }
        if (q < bq) {
          bq = q;
          best = { x, z };
        }
      }
      m.bed = best || { x: X(h), z: Z(h) };
      m.t = 25;
      m.laid = false;
    }
    if (!m.laid) {
      m.doing = 'walk';
      if (!act(h, null)) return stand;
      if (m.t > 0 && Math.hypot(m.bed.x - X(h), m.bed.z - Z(h)) > 0.8) return nav.walk(h, m.bed.x, m.bed.z, { v: 0.95, stop: 0.7 }, dt, all);
      m.laid = true;
    }
    m.doing = 'lie';
    if (r.v > 0.1) return stand;
    if (!act(h, 'lie') && !r.mode) h.say.say('cud', 0.9);
    return stand;
  }

  // ---- once a frame for the whole meadow
  function update(dt) {
    if ((beat -= dt) < 0) {
      gather(0.25 - beat);
      beat = 0.25;
    }
    // cows talk all day: a quiet mew here, an answer there, more of it when they are on the move
    if ((mewT -= dt) < 0) {
      mewT = pick(5, 14);
      const h = G.cows[(Math.random() * G.cows.length) | 0];
      if (h && !h.dead && !h.away && h.mind && h.mode !== 'flee' && !down(h)) {
        mew(h, 0.8);
        if (h.group?.phase === 'move') mewT = pick(2, 5);
      }
    }
  }
  return { birth, update, think, look, act, acting, down, mew, hum, regard, groups, stand, go, pasture, good, patch };
}
