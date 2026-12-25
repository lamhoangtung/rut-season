// Elk beside a road. They know cars: nobody walks in front of one, whoever stands in its way trots off the short way, and a horn makes
// heads turn and those close by step aside. An elk that hears it for the fifth time today hardly looks up.
// js/traffic.js drives; here only two questions are asked: when is a car at this place, and does somebody's way meet it there?
import { clamp, wrap } from './elk-math.js';

const LANE = 4.2, // metres from the middle of the track: nearer than this a body may be in the way
  BRISK = 1.35, // how fast they walk over it when there is time, metres a second
  BODY = 1.9, // room a body needs beside the metal
  NOSE = 1.3, // and before and behind a car, metres
  SOON = 7.5, // seconds: whoever stands on the track goes when a car is as near as that
  FAR = 110;
const pick = (a, b) => a + (b - a) * Math.random();

export function makeRoadSense(G, nav, mind) {
  const X = h => h.e.rig.pos.x * h.s,
    Z = h => h.e.rig.pos.z * h.s,
    at = { w: 0, k: 0, l: 1 }, // where the one in question stands, seen from the track
    hit = { car: null, t1: 0, lo: 0, hi: 0 },
    still = { dir: null, speed: 0, face: null, alert: 1, graze: 0, look: null },
    go = { dir: 0, speed: 0, face: null, alert: 1, graze: 0, look: null },
    S = {};
  const cars = () => G.traffic?.cars || [],
    own = (h, v) => v / (h.s * (h.pace || 1)), // metres a second of ours in the animal's own terms
    note = h =>
      (h.road ??= {
        s: '',
        t: 0,
        side: 0,
        used: 0,
        usedT: 0,
        room: pick(0, 1.5),
        held: false,
        free: 0,
        pause: 1,
        late: 0,
        block: 0,
        wait: 0,
        edge: 0,
        look: 0,
      });
  function place(h) {
    const x = X(h),
      z = Z(h),
      m = G.roadX(z);
    if (Math.abs(x - m) > 16) return false;
    at.k = G.roadX(z + 0.5) - G.roadX(z - 0.5);
    at.l = Math.hypot(1, at.k);
    at.w = (x - m) / at.l;
    return true;
  }
  const across = d => (Math.sin(d) - at.k * Math.cos(d)) / at.l, // how much of a heading goes over the track, towards +w
    off = side => Math.atan2(side, -side * at.k); // the heading straight off it
  // The car that is here first while an animal at w, going vw metres a second across, is in its way. more = seconds to spare
  function meets(z, w, vw, more) {
    let best = null;
    const L = cars();
    for (let i = 1; i < L.length; i++) {
      const c = L[i],
        v = Math.abs(c.v);
      if (v < 0.6 || !c.at) continue; // it stands: one can walk round it
      const ds = (z - c.at.z) * (c.v < 0 ? -c.dir : c.dir),
        half = c.half.z + NOSE,
        t2 = (ds + half) / v;
      if (t2 < 0 || ds > FAR) continue;
      const t1 = Math.max(0, ds - half) / v,
        a = c.at.w,
        b = c.want ?? a,
        verge = Math.abs(b) > 2, // it pulls over into the grass
        room = c.half.x + (verge ? BODY + 1 : BODY),
        lo = Math.min(-LANE, Math.min(a, b) - room),
        hi = Math.max(LANE, Math.max(a, b) + room),
        inside = w > lo && w < hi;
      let near = t1,
        in1 = 0,
        out = 1e9;
      if (inside) {
        if (vw > 0.3) out = (hi - w) / vw;
        else if (vw < -0.3) out = (lo - w) / vw;
        else if (t1 > (v < 4 && !verge ? 3 : SOON)) continue; // one that only creeps up may come closer
      } else {
        const to = w >= hi ? w - hi : lo - w;
        if (!(vw * w < 0) || Math.abs(vw) < 0.05) continue;
        in1 = to / Math.abs(vw);
        out = in1 + (hi - lo) / Math.abs(vw);
        near = Math.max(0, ds - half) / Math.max(v, 3.2); // nobody relies on it that a slow one stays slow
      }
      if (in1 > t2 + 0.4 || out + more < near) continue;
      if (best && best.t1 <= t1) continue;
      best = hit;
      hit.car = c;
      hit.t1 = t1;
      hit.lo = lo;
      hit.hi = hi;
    }
    return best;
  }
  const watch = (h, c) => {
    const p = c.group.position,
      r = h.e.rig;
    r.lookAt = r.yaw + clamp(wrap(Math.atan2(p.x - X(h), p.z - Z(h)) - r.yaw), -1.25, 1.25);
    return r.lookAt;
  };
  // has it gone by, or is it on its way out of here?
  const past = (h, c) => {
    if (!cars().includes(c)) return true;
    const ds = (Z(h) - c.at.z) * (c.v < 0 ? -c.dir : c.dir);
    return Math.abs(c.v) < 0.6 || ds < -c.half.z - 2;
  };
  function start(h, s, car) {
    const q = note(h);
    q.s = s;
    q.t = 0;
    q.car = car;
    q.feel = 0;
    q.held = false;
    h.way = null;
    G.court.shaken?.(h);
    return q;
  }
  // the side somebody is on, or will be on in a moment
  const bound = o => {
    const w = X(o) - G.roadX(Z(o)),
      v = across(o.e.rig.yaw) * o.e.rig.v * o.s;
    return Math.sign(Math.abs(w) < LANE + 1.5 && Math.abs(v) > 0.4 ? v : w);
  };
  // ---- off the road: the short way, unless it is going the other way already or something stands there. Decided once
  function leave(h, w, car, t1, calm) {
    const r = h.e.rig,
      x = X(h),
      z = Z(h),
      v = across(r.yaw) * r.v * h.s,
      kin = h.calf ? h.mother : h.kid,
      q = start(h, 'off', car);
    let best = 1,
      bq = 1e9;
    for (const s of [1, -1]) {
      const a = off(s),
        d = LANE + 1 - s * w;
      let c = d - clamp(v * s, 0, 2.5) * 1.6 + Math.abs(wrap(a - r.yaw)) * 0.5;
      if (!nav.clear(x, z, x + Math.sin(a) * (d + 1), z + Math.cos(a) * (d + 1), 12)) c += 7;
      if (kin && !kin.away && Math.abs(Z(kin) - z) < 14 && bound(kin) === s) c -= h.calf ? 6 : 3;
      if (c < bq) (bq = c), (best = s);
    }
    q.side = best;
    q.calm = calm;
    // nobody is off the mark at once
    q.wait = r.v > 0.8 ? 0 : t1 < 2.5 ? pick(0.08, 0.25) : pick(0.2, 0.75);
    return q;
  }
  const DO = {
    off(h, dt, q) {
      const r = h.e.rig,
        w = at.w * q.side,
        c = meets(Z(h), at.w, 0, 0),
        far = Math.max(LANE, c ? (q.side > 0 ? c.hi : -c.lo) : 0) + 0.7 + q.room * 0.6;
      if (c) q.car = c.car;
      if (w > far || q.t > 10) return (q.s = 'see'), (q.t = 0), (q.wait = pick(0.6, 2.2)), still;
      if ((q.wait -= dt) > 0) return (still.look = watch(h, q.car)), still;
      if (!mind.act(h, null)) {
        if (c && c.t1 < 4) r.stopAct?.();
        return still;
      }
      if ((q.feel -= dt) <= 0) {
        q.feel = 0.12;
        // straight off, and a little away from where it comes
        const p = q.car.group.position,
          a = off(q.side),
          b = Math.atan2(X(h) - p.x, Z(h) - p.z);
        q.to = nav.around(h, a + clamp(wrap(b - a), -0.3, 0.3), 2.5, G.every);
      }
      const e = wrap(q.to - r.yaw);
      let v = c ? clamp((far - w) / Math.max(0.4, c.t1 - 0.5), 2.5, 5.6) : q.calm ? 1.5 : 2.2;
      if (Math.abs(e) > 1.3) v = Math.min(v, 2.4);
      go.dir = r.yaw + clamp(e, -0.95, 0.95);
      go.speed = own(h, v);
      go.look = Math.abs(e) < 0.8 && q.t % 2.6 > 1.7 ? watch(h, q.car) : null;
      return go;
    },
    // ---- a horn right beside them: some steps aside, then a look back
    shy(h, dt, q) {
      if ((q.wait -= dt) > 0) return (still.look = watch(h, q.car)), still;
      if (!mind.act(h, null) && q.t < 5) return still;
      q.o ??= { v: 2, stop: 0.9, calm: false, slack: 1 };
      q.o.v = own(h, q.v);
      const inp = nav.walk(h, q.x, q.z, q.o, dt, G.every);
      if (h.there || q.t > 6) return (q.s = 'see'), (q.t = 0), (q.wait = pick(1, 2.6)), still;
      inp.look = null;
      inp.alert = 0.8;
      inp.graze = 0;
      return inp;
    },
    // stands and looks after it until it has gone by
    see(h, dt, q) {
      if (past(h, q.car) || q.t > 6) q.wait -= dt;
      if (q.wait < 0) {
        q.s = '';
        h.way = null;
        if (h.mind) h.mind.spot = null;
      }
      still.look = cars().includes(q.car) ? watch(h, q.car) : null;
      return still;
    },
  };
  const tied = h => (G.court.scene && G.court.scene.h === h) || h.k?.fresh || h.kid?.k?.fresh; // nothing takes them away from that

  // ---- before it thinks of anything else. Returns what its feet do, or null when no car is any of its business. What it was doing
  // waits meanwhile and goes on afterwards
  S.before = (h, dt) => {
    const q = h.road;
    if (!q || !q.s) return null;
    if (h.mode === 'flee' || tied(h) || (!place(h) && q.s === 'off')) {
      q.s = '';
      return null;
    }
    q.t += dt;
    still.look = null;
    return DO[q.s](h, dt, q);
  };
  // ---- and when it knows where it wants to go: is there a car in the way?
  S.after = (h, dt, inp) => {
    const L = cars();
    let q = h.road;
    if (q?.look > 0) peek(h, dt, q);
    if (L.length < 2 || q?.s || tied(h) || !place(h)) {
      if (q) q.held = false;
      return inp;
    }
    const r = h.e.rig,
      w = at.w,
      z = Z(h),
      runs = h.mode === 'flee' || r.v * h.s > 3.4,
      sp = inp && inp.dir != null ? inp.speed * h.s * (h.pace || 1) : 0,
      vw = sp ? across(inp.dir) * sp : 0;
    q = note(h);
    // ---- on the track
    if (Math.abs(w) < LANE) {
      const c = meets(z, w, vw, 0.9);
      q.held = false;
      if (c && h.mode === 'flee') return dodge(h, inp, c, Math.abs(vw) > 0.8 ? Math.sign(vw) : Math.sign(w) || 1);
      if (c) return leave(h, w, c.car, c.t1), S.before(h, dt) || still;
      // one stands there and waits for him. That is all right for a while
      const o = waits(z);
      if (o && Math.abs(vw) < 0.4) {
        if ((q.block += dt) > (q.long ??= pick(3, 9))) {
          q.block = 0;
          q.long = null;
          leave(h, w, o, 9, true);
          return S.before(h, dt) || still;
        }
      } else q.block = 0;
      // nobody dawdles on it, and the last ones hurry after the others
      if (Math.abs(vw) > 0.4) inp.speed = Math.max(inp.speed, own(h, over(h, Math.sign(vw)) ? 2.6 : (q.haste ?? BRISK)));
      return inp;
    }
    // ---- beside it. A car that pulls over needs room there as well
    if (Math.abs(w) < 7.5 && !runs) {
      const c = meets(z, w, 0, 0);
      if (c) return leave(h, w, c.car, c.t1), S.before(h, dt) || still;
    }
    // ---- about to step on it
    const to = Math.abs(w) - LANE - 0.9 - q.room;
    if (!(vw * w < 0) || to > r.v * h.s * 0.55 + 0.35) {
      q.held = false;
      q.late = q.edge = 0;
      q.haste = null;
      return inp;
    }
    const last = over(h, -Math.sign(w)),
      // the longer they have to wait, the smaller the gap they dare to take, and the faster they go through it
      quick = Math.max(Math.abs(vw), last ? 2.6 : Math.min(2.9, BRISK + 0.13 * q.edge)),
      c = meets(z, w, -Math.sign(w) * quick, q.held ? 2.6 : 1.5);
    if (c) {
      if (runs) return dodge(h, inp, c, 0);
      if (!q.held) {
        q.held = true;
        q.pause = pick(0.3, 1.6);
      }
      q.free = 0;
      q.car = c.car;
    } else if (q.held && (q.free += dt) > q.pause) q.held = false;
    // she does not go without her calf
    const kid = h.kid;
    if (!q.held && !runs && kid && !kid.dead && !kid.away && q.late < 12 && Math.hypot(X(kid) - X(h), Z(kid) - z) > 4 && (X(kid) - G.roadX(Z(kid))) * w > 0) {
      q.late += dt;
      still.look = r.lookAt = r.yaw + clamp(wrap(Math.atan2(X(kid) - X(h), Z(kid) - z) - r.yaw), -1.25, 1.25);
      h.graze = 0;
      return still;
    }
    if (q.held) {
      q.edge += dt;
      h.graze = 0;
      h.heed = 1;
      still.look = watch(h, q.car);
      return still;
    }
    q.haste = quick;
    inp.speed = Math.max(inp.speed, own(h, quick));
    return inp;
  };
  // somebody waits for them, engine running
  function waits(z) {
    const L = cars();
    for (let i = 1; i < L.length; i++) {
      const c = L[i];
      if (Math.abs(c.v) < 0.6 && c.mind?.s === 'drive' && Math.abs(c.at.w) < 2.6 && (z - c.at.z) * c.dir > 0 && Math.abs(z - c.at.z) < 24) return c;
    }
    return null;
  }
  // are the others over there already? Its mother or its calf counts for all of them
  function over(h, side) {
    const kin = h.calf ? h.mother : h.kid;
    if (kin && !kin.away && !kin.dead) return (X(kin) - G.roadX(Z(kin))) * side > LANE;
    const m = h.group?.m;
    if (!m || m.length < 2) return false;
    let n = 0;
    for (const o of m) if (o !== h && Math.abs(Z(o) - Z(h)) < 30 && (X(o) - G.roadX(Z(o))) * side > LANE - 1) n++;
    return n > (m.length - 1) * 0.5;
  }
  // at a run there is no stopping at the edge: along the track then, whichever way is less of a turn. side: straight off it, that way
  function dodge(h, inp, c, side) {
    const r = h.e.rig,
      s = Math.sign(at.w) || 1;
    let a;
    if (side) a = off(side);
    else {
      const b = Math.atan2(at.k, 1),
        n = Math.abs(wrap(b - r.yaw)) < Math.PI / 2 ? b : b + Math.PI;
      a = n + clamp(wrap(off(s) - n), -0.35, 0.35);
    }
    go.dir = r.yaw + clamp(wrap(a - r.yaw), -0.95, 0.95);
    go.speed = Math.max(inp?.speed || 0, own(h, side ? 5 : 3));
    go.look = null;
    return go;
  }

  // ---- the horn
  // a head that turns towards it, each at its own moment
  function peek(h, dt, q) {
    if ((q.lag -= dt) > 0) return;
    q.look -= dt;
    if (q.s || !cars().includes(q.horn)) return;
    if (!mind.down(h) && !h.courted && !h.k) mind.act(h, null);
    watch(h, q.horn);
    h.graze = 0;
    h.heed = Math.max(h.heed, 0.9);
  }
  G.on('carhorn', ({ car }) => {
    if (!car?.group || car === G.car) return;
    const p = car.group.position;
    for (const h of G.all) {
      if (h.dead || h.away || h.mode === 'fight' || h.locked || h.mode === 'flee') continue;
      const d = Math.hypot(p.x - X(h), p.z - Z(h));
      if (d > 65) continue;
      const q = note(h);
      // the more often she has heard it lately, the less it means
      q.used *= Math.exp((q.usedT - G.time) / 170);
      q.usedT = G.time;
      const k = 1 - 0.24 * q.used;
      q.used = Math.min(4.5, q.used + (d < 30 ? 1 : 0.6));
      if (k < 0.12 || h.with || (G.court.scene && G.court.scene.h === h)) continue;
      q.horn = car;
      q.lag = 0.06 + d / 340 + 0.8 * Math.random() ** 1.3;
      q.look = (0.9 + 1.8 * Math.random()) * (0.4 + 0.6 * k);
      if (q.s || k < 0.4 || d > 5 + 9 * k || mind.down(h) || tied(h) || Math.random() > k + 0.25) continue;
      if (place(h) && Math.abs(at.w) < LANE) {
        leave(h, at.w, car, 3);
        continue;
      }
      // aside: away from the car and from the track
      const s = Math.sign(X(h) - G.roadX(Z(h))) || 1,
        dx = (X(h) - p.x) / (d || 1) + s * 0.7,
        dz = (Z(h) - p.z) / (d || 1) + 0.5 * (Math.random() - 0.5),
        l = Math.hypot(dx, dz) || 1,
        far = 5 + 8 * k * Math.random() + (d < 7 ? 2 : 0),
        o = nav.free(X(h) + (dx / l) * far, Z(h) + (dz / l) * far);
      start(h, 'shy', car);
      q.x = o.x;
      q.z = o.z;
      q.v = d < 8 && k > 0.6 ? pick(3, 3.8) : pick(1.5, 2.1);
      q.wait = q.lag + pick(0.1, 0.4);
    }
  });
  return S;
}
