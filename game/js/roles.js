// The animals who play a part in the season, and what the story can ask of them: go there, stand, patrol, walk beside him, call,
// notice him, start a fight. An animal without a part lives its ordinary life.
import * as THREE from 'three';
import { clamp, ss, wrap } from './elk-math.js';
const V3 = THREE.Vector3;

export const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s,
  gap = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b)),
  aimed = (a, b) => Math.atan2(X(b) - X(a), Z(b) - Z(a)), // the heading from a to b
  own = c => c.G.cows.filter(h => h.lord === c.pl && !h.dead && !h.away && !h.calf); // his cows

// who they are. kind decides how they fight, max is how much they can take
const WHO = {
  king: { name: 'The herd bull', max: 160, kind: 'lord', make: { scale: 1.04, tint: 0xe9d8c4 } },
  scar: { name: 'The scarred bull', max: 118, kind: 'dirty', bull: 0 },
  sat: { name: 'A stray bull', max: 90, kind: 'prime', bull: 1 },
  young: { name: 'The young bull', max: 72, kind: 'young', make: { scale: 0.88, tint: 0xfff6ea } },
};

// easy, normal, hard. The two he meets first are the ones a practised hand beats too fast
const HEART = [0.85, 1, 1.25],
  HARD = { young: 1.4, scar: 1.45 };

export function makeRoles(G) {
  const { pl, world, herd } = G,
    me = pl.e.rig,
    cast = {},
    all = {},
    still = { dir: null, speed: 0, face: null, alert: 0.4, graze: 0, look: null },
    step = { dir: null, speed: 0, face: null, alert: 0.4, graze: 0, look: null };

  // ---- bringing them on
  for (const [k, w] of Object.entries(WHO))
    Object.defineProperty(cast, k, {
      get() {
        if (all[k]) return all[k];
        const h = w.make ? herd.add(0, -70, { lockCount: G.Q.locks, ...w.make }) : G.bulls[w.bull];
        Object.assign(h, { name: w.name, max: w.max, hp: w.max, kind: w.kind, role: k, stays: true });
        return (all[k] = h);
      },
    });
  cast.bulls = () => Object.values(all);
  cast.there = h => !h.away && !h.dead && G.all.includes(h);
  const put = (h, on) => {
    if (herd.put) return herd.put(h, on);
    for (const L of [G.all, G.every, h.bull ? G.bulls : G.cows]) {
      const i = L.indexOf(h);
      if (on && i < 0) L.push(h);
      if (!on && i >= 0 && L !== G.bulls && L !== G.cows) L.splice(i, 1);
    }
    h.away = !on;
    if (!on) h.e.group.visible = false;
  };
  cast.away = h => {
    cast.free(h);
    h.mode = 'graze';
    h.t = h.anger = 0;
    put(h, false);
  };
  // fresh and calm at a place. Nobody sees this happen: it is only done in the dark or behind his back
  cast.place = (h, x, z, yaw = Math.atan2(-x, -z)) => {
    put(h, true);
    // how much a rival can take depends on how hard the season was meant to be
    if (h.role) h.max = Math.round((h.base ?? WHO[h.role].max) * ((G.level === 2 && HARD[h.role]) || HEART[clamp(G.level ?? 1, 0, 2)]));
    const o = herd.nav ? herd.nav.free(x, z) : { x, z };
    h.e.rig.place(o.x / h.s, o.z / h.s, yaw);
    Object.assign(h, {
      dead: false,
      gone: 0,
      hp: h.max,
      stam: 1,
      anger: 0,
      mode: 'graze',
      t: 0,
      since: 99,
      fought: 0,
      sat: null,
      way: null,
      aware: 0,
      warned: false,
      fresh: false,
      sore: h.bull ? 5 : 0,
    });
    settle(h);
    h.duel = null;
    h.home.set(o.x, 0, o.z);
    G.wounds.clear?.(h);
    h.part = null;
    return h;
  };
  // whatever he was up to in a fight is over
  const settle = h => {
    const r = h.e.rig;
    r.tell = null;
    r.bracing = false;
    r.winded = r.strutting = 0;
    h.stagger = 0;
    if (h.duel) h.duel.again = 0;
  };
  const eye = new V3(),
    look = new V3();
  // out of the picture and not close by
  cast.unseen = (x, z) => {
    G.cam.getWorldDirection(look);
    eye.set(x - G.cam.position.x, 0, z - G.cam.position.z);
    const d = eye.length();
    return d > 70 || (d > 16 && eye.dot(look) < d * 0.45);
  };
  // gets him there without anybody noticing: he walks if he is about, otherwise he comes out of the trees
  cast.bring = (h, x, z, sure) => {
    if (sure || !cast.there(h) || (gap(h, pl) > 40 && cast.unseen(X(h), Z(h)))) {
      let px = x,
        pz = z;
      if (!sure && !cast.unseen(x, z)) {
        // enters from the edge of the woods, on the side away from the player
        const a = Math.atan2(x - me.pos.x, z - me.pos.z);
        px = clamp(x + Math.sin(a) * 40, -60, 60);
        pz = clamp(z + Math.cos(a) * 40, -60, 60);
        const l = Math.hypot(px, pz);
        if (l > 64) (px *= 64 / l), (pz *= 64 / l);
      }
      cast.place(h, px, pz, Math.atan2(x - px, z - pz) || 0);
    } else cast.calm(h);
    return h;
  };

  // ---- parts. A part is called instead of the animal's own ideas; it returns where to go, null to stand, undefined to do as it likes
  const think = G.court.think;
  G.court.think = (h, dt, ctx) => {
    if (h.part && !(G.court.scene && G.court.scene.h === h)) {
      if (h.bull) h.sore = Math.max(h.sore, 1.5); // keeps his temper while he has something to do
      const inp = h.part(h, dt, ctx);
      if (inp !== undefined) return inp || rest(h);
    }
    return think(h, dt, ctx);
  };
  const busy = h => !!h.e.rig.mode && h.e.rig.mode !== 'act';
  const ends = h => !herd.mind || herd.mind.act(h, null); // up from whatever it was doing
  const rest = h => ((still.look = null), still);
  function walk(h, x, z, o, dt) {
    if (herd.nav) return herd.nav.walk(h, x, z, o, dt, G.every);
    const dx = x - X(h),
      dz = z - Z(h),
      d = Math.hypot(dx, dz);
    h.there = d < (o.stop || 1);
    step.dir = h.there ? null : Math.atan2(dx, dz);
    step.speed = h.there ? 0 : o.v;
    step.look = null;
    return step;
  }
  cast.walk = walk;
  cast.free = h => {
    h.part = null;
    h.way = null;
  };
  // calms him down where he stands
  cast.calm = h => {
    if (h.mode === 'fight' || h.mode === 'flee') h.mode = 'graze';
    settle(h);
    Object.assign(h, { anger: 0, t: 0, fought: 0, sore: Math.max(h.sore || 0, 4) });
    cast.free(h);
  };
  // goes to a place and stands there; then(h) once he has arrived. face = animal or point to look at
  cast.go = (h, x, z, { v = 1.35, stop = 1.2, face = null, then = null } = {}) => {
    const o = { v, stop, slack: 1.5, calm: v < 3 };
    let done = false;
    h.part = (h, dt) => {
      if (busy(h) || !ends(h)) return null;
      const p = typeof x === 'object' ? x : null,
        inp = walk(h, p ? X(p) : x, p ? Z(p) : z, o, dt);
      if (!h.there) return inp;
      if (!done) {
        done = true;
        then?.(h);
      }
      return face ? regard(h, face, dt) : null;
    };
    h.there = false;
  };
  function regard(h, o) {
    const r = h.e.rig,
      a = o.e ? aimed(h, o) : Math.atan2(o.x - X(h), o.z - Z(h)),
      off = wrap(a - r.yaw);
    r.lookAt = r.yaw + clamp(off, -1.25, 1.25);
    still.look = step.look = r.lookAt;
    if (Math.abs(off) < 0.5) return still;
    step.dir = r.yaw + clamp(off, -0.6, 0.6);
    step.speed = 0.5;
    return step;
  }
  cast.stand = (h, face = pl) => {
    h.part = h => (busy(h) || !ends(h) ? null : regard(h, face));
  };
  cast.graze = h => {
    h.part = h => {
      if (busy(h)) return null;
      still.look = null;
      return Object.assign(still, { graze: 1, alert: 0 }), h.e.rig.v > 0.3 ? null : grazing;
    };
  };
  const grazing = { dir: null, speed: 0, face: null, alert: 0, graze: 1, look: null };
  // walks from point to point, stops to look about, calls now and then
  cast.patrol = (h, pts, { v = 1.3, wait = 4, call = 0 } = {}) => {
    const o = { v, stop: 1.6, slack: 2 };
    let i = 0,
      w = 0,
      c = call * 0.5;
    h.part = (h, dt) => {
      if (busy(h) || !ends(h)) return null;
      if (call && (c -= dt) < 0 && h.e.rig.v < 1.4 && h.e.rig.bugle() !== false) c = call * (0.8 + 0.4 * Math.random());
      if (w > 0) {
        w -= dt;
        // looks to both sides while he stands
        still.look = h.e.rig.yaw + 1.1 * Math.sin(G.time * 0.9 + h.s * 9);
        h.e.rig.lookAt = still.look;
        still.alert = 0.8;
        return still;
      }
      const p = pts[i % pts.length],
        inp = walk(h, p.x, p.z, o, dt);
      if (h.there) {
        i++;
        w = wait * (0.6 + 0.8 * Math.random());
        h.there = false;
      }
      return inp;
    };
  };

  // ---- walking beside each other, the way two bulls take each other's measure before a fight.
  // He walks a slow line; k rises while the player keeps level a few metres to the side, and falls when he hangs back or cuts in
  cast.parade = (h, pts, v = 1.45) => {
    const o = { v, stop: 2.2, slack: 2.5 },
      P = { k: 0, d: 0, near: 0, good: false, why: '' };
    let i = 0;
    h.part = (h, dt) => {
      if (busy(h) || !ends(h)) return null;
      const r = h.e.rig,
        dx = me.pos.x - X(h),
        dz = me.pos.z - Z(h),
        side = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw),
        along = dx * Math.sin(r.yaw) + dz * Math.cos(r.yaw),
        same = Math.abs(wrap(me.yaw - r.yaw));
      P.d = Math.hypot(dx, dz);
      const beside = Math.abs(side) > 1.6 && Math.abs(side) < 10 && Math.abs(along) < 3.6 && same < 0.6;
      P.good = beside && me.v > 0.4;
      P.why = beside ? '' : P.d > 12 ? 'far' : P.d < 2.2 ? 'close' : along < -3.6 ? 'behind' : along > 3.6 ? 'ahead' : same > 0.6 ? 'turned' : 'far';
      P.k = clamp(P.k + (P.good ? dt / 11 : P.d < 14 ? -dt / 40 : -dt / 25), 0, 1);
      // crowding him or lowering the antlers at him ends the politeness
      P.near = clamp(P.near + (P.d < 2.4 || (P.d < 5 && Math.abs(wrap(aimed(pl, h) - me.yaw)) < 0.4) ? dt / 1.6 : -dt / 3), 0, 1);
      o.v = P.d < 14 ? v : v * 0.6; // waits for him
      const p = pts[i % pts.length],
        inp = walk(h, p.x, p.z, o, dt);
      if (h.there) i++;
      r.lookAt = r.yaw + clamp(wrap(aimed(h, pl) - r.yaw), -0.9, 0.9);
      inp.look = r.lookAt;
      return inp;
    };
    return P;
  };

  // ---- being noticed. h.aware runs from 0 to 1; 1 = he knows. Speed, distance, open ground and his line of sight decide
  cast.notice = (h, dt, { range = 34, cone = 1.25, ear = 1 } = {}) => {
    if (!cast.there(h)) return 0;
    const r = h.e.rig,
      d = gap(h, pl),
      off = Math.abs(wrap(aimed(h, pl) - (r.lookAt ?? r.yaw))),
      low = G.needs.lying ? 0.12 : me.v < 0.25 ? 0.4 : me.v < 2.4 ? 1 : me.v < 5 ? 1.7 : 2.8,
      hid = herd.nav && d > 6 && !herd.nav.clear(X(h), Z(h), me.pos.x, me.pos.z) ? 0.35 : 1,
      see = off < cone ? ss(range, range * 0.25, d) * low * hid : 0,
      hear = ear * ss(16, 4, d) * (low < 0.2 ? 0 : low < 0.5 ? 0.15 : low) * 0.7,
      k = Math.max(see * 0.75, hear * 0.6);
    h.aware = clamp((h.aware || 0) + (k > 0.03 ? k * dt * [0.75, 1, 1.3][G.level ?? 1] : -dt / 7), 0, 1);
    return h.aware;
  };

  // ---- fights
  // loud = he calls first and takes his time; otherwise he comes straight away
  cast.fight = (h, loud = false) => {
    if (h.dead) return;
    cast.free(h);
    if (herd.mind) herd.mind.act(h, null);
    Object.assign(h, { sore: 0, since: 99, fought: 0 });
    if (G.rival.challenge) {
      G.rival.challenge(h);
      if (!loud && h.duel) Object.assign(h.duel, { phase: 'come', sang: true, walked: true });
    } else Object.assign(h, { mode: 'fight', anger: 1, cd: loud ? 1.5 : 0.8 });
  };
  // he has had enough: down, or running from the player
  cast.beaten = h => h.dead || h.hp <= h.max * 0.1 || (h.mode === 'flee' && h.by === pl && h.since < 14);
  // leaves the meadow for the trees, and is gone once nobody looks
  cast.leave = (h, v = 5.5) => {
    if (h.dead || !cast.there(h)) return;
    if (h.mode === 'fight') h.mode = 'graze';
    h.anger = 0;
    settle(h);
    const a = Math.atan2(X(h) - me.pos.x, Z(h) - me.pos.z);
    let x = X(h) + Math.sin(a) * 60,
      z = Z(h) + Math.cos(a) * 60;
    const l = Math.hypot(x, z);
    if (l > 66) (x *= 66 / l), (z *= 66 / l);
    if (x > 38) x = 38; // not across the road
    const o = { v, stop: 4, slack: 3, calm: false };
    h.part = (h, dt) => {
      h.sore = 20;
      if ((h.there || gap(h, pl) > 34) && cast.unseen(X(h), Z(h))) {
        cast.away(h);
        return null;
      }
      return busy(h) ? null : walk(h, x, z, o, dt);
    };
    h.there = false;
  };

  // ---- cows
  cast.mine = () => {
    let n = 0;
    for (const h of G.cows) if (h.lord === pl && !h.dead && !h.away && !h.calf) n++;
    return n;
  };
  // hands the cows out: the first n belong to the player, the others to somebody else or nobody
  cast.deal = (n, lord = null) => {
    const C = G.court,
      cows = cast.cows();
    if (C.harem) C.harem.length = 0;
    cows.forEach((h, i) => {
      if (!cast.there(h)) put(h, true);
      Object.assign(h, { dead: false, gone: 0, hp: h.max, mode: 'graze', t: 0, courted: false, drift: null, thief: null, part: null, tail: null, doubt: 0 });
      h.lord = i < n ? pl : lord;
      h.expecting = i < n || !!lord; // the herd bull's own cows can't be courted
      if (i < n && C.harem) C.harem.push(h);
      if (i >= n) h.trust = null;
      G.wounds.clear?.(h);
    });
  };
  // walks along with the player as long as he stays in sight, stops and feeds when he stops. Left behind, she waits to be called
  cast.follow = (list, near = 7) => {
    list.forEach((h, i) => {
      const o = { v: 1.6, stop: near + 1.6 * (i % 4), slack: 3, calm: true };
      h.tail = h.tail ?? gap(h, pl) < 34;
      h.part = (h, dt) => {
        const d = gap(h, pl);
        if (d > 36) h.tail = false;
        if (!h.tail || h.mode !== 'graze' || d < o.stop + 2) return undefined;
        if (busy(h) || !ends(h)) return null;
        o.v = d > 22 ? 3.6 : d > 13 ? 2.4 : 1.6;
        o.calm = d < 22;
        return walk(h, me.pos.x, me.pos.z, o, dt);
      };
    });
  };
  G.on('bugle', ({ who }) => {
    if (who === pl) for (const h of G.cows) if (h.tail === false && h.part && gap(h, pl) < 70) h.tail = true;
  });
  // his first cow is always the same one
  cast.cows = () => {
    const l = G.cows.filter(h => !h.calf);
    return l.length > 1 ? [l[1], l[0], ...l.slice(2)] : l;
  };
  cast.scatter = (x, z, r = 7, list = cast.cows()) => {
    list.forEach((h, i) => {
      const a = i * 2.4,
        d = r * (0.35 + 0.65 * Math.sqrt((i + 0.5) / list.length)),
        o = herd.nav ? herd.nav.free(x + Math.sin(a) * d, z + Math.cos(a) * d) : { x: x + Math.sin(a) * d, z: z + Math.cos(a) * d };
      if (!cast.there(h)) put(h, true);
      h.e.rig.place(o.x / h.s, o.z / h.s, Math.random() * 6.28);
      h.home.set(o.x, 0, o.z);
      h.mode = 'graze';
      h.t = 0;
      if (h.mind) h.mind.spot = null;
      if (h.group) Object.assign(h.group, { x: o.x, z: o.z, phase: 'feed', t: 60 });
    });
  };

  // ---- pictures
  const at = new V3(),
    from = new V3();
  // a shot of an animal: turn = where the camera stands around it (0 = in front of its nose), up in metres above the ground
  cast.shot = (h, { turn = 0.7, dist = 4.5, up = 1.3, aim = 'head', fov = 34, time = 3.2, creep = 0.12, ease = 0, on } = {}) => {
    const r = h.e.rig,
      yaw = r.yaw + turn;
    return {
      time,
      fov,
      fov2: fov * 0.94,
      ease,
      on,
      at() {
        const p = r.P[r.ix[aim] ?? r.ix.head];
        return at.set(p.x * h.s, p.y * h.s, p.z * h.s);
      },
      from(u) {
        const d = dist * (1 - creep * u);
        from.set(X(h) + Math.sin(yaw) * d, 0, Z(h) + Math.cos(yaw) * d);
        from.y = Math.max(world.water.depth(from.x, from.z) > 0 ? world.water.level(from.x, from.z) : -1e9, G.height(from.x, from.z)) + up;
        return from;
      },
    };
  };
  // over the grass towards a place: from (x, z), looking at (tx, tz)
  cast.wide = (x, z, tx, tz, { up = 2.2, aim = 1.2, fov = 40, time = 4, slide = 1.5, ease = 0, on } = {}) => {
    const a = Math.atan2(tx - x, tz - z);
    return {
      time,
      fov,
      ease,
      on,
      linear: true,
      at: () => at.set(tx, G.height(tx, tz) + aim, tz),
      from(u) {
        const k = (u - 0.5) * slide;
        from.set(x + Math.cos(a) * k, 0, z - Math.sin(a) * k);
        from.y = G.height(from.x, from.z) + up;
        return from;
      },
    };
  };
  return cast;
}
