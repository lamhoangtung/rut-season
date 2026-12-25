// Solid things stay solid. After the animals are posed, points on the skin and the antlers of each are tested against the bodywork of
// cars, standing or driving, boulders, and the skin and antlers of every other animal near it. What is inside gets out again the way a body would: the neck
// bends, the animals are pushed apart by their weight, and their speeds follow.
import { Quaternion as Q4, Vector3 as V3 } from 'three';
import { Shell } from './car-solid.js';
import { Form, GROUPS, PIECE, HEAD, NECK, TRUNK, LEG, shaping, shaped, wildReady, pace } from './elk-form.js';
import { clamp } from './elk-math.js';
const OUT = { d: 9, x: 0, y: 0, z: 0 },
  V = { x: 0, z: 0 },
  SLOP = 0.002, // skin may touch skin by this much
  FUR = [0.018, 0.013, 0.01, 0.018, 0.018, 0.018, 0.018], // the coat keeps them this far apart: head, neck, trunk, legs
  SINK = 0.02, // how far a tine goes into flesh when a blow lands
  SPAN = 2 ** 26, // packs two counters into one number
  HORN = 0.001, // antler against antler
  THICK = 0.04, // no branch is thicker than this
  REACH = 0.03, // antlers this near can be into each other before two are apart
  CLOSE = 0.055, // what is this near can be inside before two are apart
  FREE = 0.03, // so far two may be pushed before all their points have to be asked again
  NEARBY = 0.045, // parts whose boxes are this near are looked at
  ARM = 1.2, // metres from the root of the neck to the nose
  TIP = 1.7, // and to the tips of the antlers
  HEADS = 3, // head and neck as a mask
  HAIR = [0.017, 0.022, 0.01, 0.014, 0.014, 0.014, 0.014], // what stands off the skin, part by part: hard edges find the gaps between the points
  RAIL = [0.42, 0.86], // how high the two rails of the fence are
  RAILR = 0.066, // and how thick, with their bends
  POST = 0.09, // and a post
  BEND = [0.85, 0.6], // how far a neck gives way, sideways and up or down, radians
  SHARE = [0.42, 0.32, 0.26]; // of that in each of its three joints
const AY = new V3(0, 1, 0),
  q1 = new Q4(),
  v1 = new V3(),
  o1 = { d: 9, x: 0, y: 0, z: 0, bone: 0, g: 0 },
  roomA = [0, 0, 0],
  roomB = [0, 0, 0];

export class Contacts {
  // cars: one, or a list that may grow and shrink while the game runs. Each { group, field, half, vel, dents? }
  constructor(cars, solids) {
    this.cars = Array.isArray(cars) ? cars : [cars];
    this.shells = new WeakMap();
    this.close = []; // the cars near the animal that is being solved
    this.queue = []; // who is waiting for a solid shape
    this.work = null; // the one that is being made
    this.solids = solids;
    this.wood = null; // fallen logs and the fence, given by whoever built them (solid.js): { logs, bars, posts, smash, knock }
    this.ease = new Float32Array(GROUPS + 1); // how far wood may still push each part in this frame
    this.most = 9; // and how far a strike into wood may set him back in one step
    this.beams = []; // what of it is near the animal that is being solved
    this.broke = []; // rails it has just gone through
    this.frame = 0;
    this.pairs = 0; // counts the visits, to know what this.paths was written for
    this.paths = Array.from({ length: GROUPS * GROUPS }, () => ({ pair: 0, x: 0, y: 0, z: 0, d: 0 })); // which way two parts went out of each other
    this.segs = [];
    this.seen = 0; // where two stood when their antlers were last searched for what is near
    this.dug = false; // did this round ask more than the few points on the list?
    this.asked = 0; // full rounds so far in this frame
    this.met = []; // who touched whom in this frame, two by two
    this.hits = []; // what touched what in the last solve, reused
    this.found = Array.from({ length: 24 }, () => ({
      d: 0,
      x: 0,
      y: 0,
      z: 0,
      nx: 0,
      ny: 0,
      nz: 0,
      A: null,
      B: null,
      g: 0,
      h: 0,
      horn: false,
      both: false,
      bone: 0,
      v: 0,
    }));
    this.way = Array.from({ length: GROUPS + 1 }, () => ({ on: false, up: false, x: 0, y: 0, z: 0 })); // out of the car: which way each part went last
  }
  shell(car) {
    let S = this.shells.get(car);
    if (!S) this.shells.set(car, (S = new Shell(car)));
    return S;
  }
  // metres to the nearest bodywork at a world point (negative inside), with the way out
  carAt(X, Y, Z, o = OUT) {
    let best = 9;
    for (const car of this.cars) {
      const d = this.shell(car).dist(X, Y, Z, o).d;
      if (d < best) best = d;
    }
    if (this.cars.length > 1) for (const car of this.cars) if (this.shell(car).dist(X, Y, Z, o).d === best) break;
    return o;
  }
  // a hoof is never put down inside the car or on somebody lying there
  hoof(E, T) {
    const s = E.s,
      cars = this.cars;
    for (let q = 0; q < cars.length; q++) {
      const S = this.shell(cars[q]);
      if (!S.near(T.x * s, T.z * s, 0.9)) continue;
      for (let i = 0; i < 2; i++) {
        const o = S.dist(T.x * s, S.cy + 0.3, T.z * s, OUT),
          l = Math.hypot(o.x, o.z);
        if (o.d > 0.05 || l < 1e-3) break;
        T.x += ((o.x / l) * (0.05 - o.d)) / s;
        T.z += ((o.z / l) * (0.05 - o.d)) / s;
      }
    }
    const down = this.down;
    if (down)
      for (const B of down) {
        if (B === E || !B.form) continue;
        const F = B.form;
        for (let i = 0; i < 3; i++) {
          const x = T.x * s,
            z = T.z * s,
            y = E.e.rig.ground(T.x, T.z) * s + 0.07;
          if (F.depth(x, y, z, 127, o1) > 0.07) break;
          const l = Math.hypot(o1.x, o1.z);
          if (l < 0.15) break;
          const k = (0.075 - o1.d) / l / s;
          T.x += (o1.x / l) * Math.min(k, 0.2);
          T.z += (o1.z / l) * Math.min(k, 0.2);
        }
      }
  }

  // gets the solid shapes of these animals ready: better while the page loads than when the first of them comes near
  meet(all) {
    for (const E of all) if (E.e?.skin && E.e.rig?.legs) E.form ??= new Form(E);
  }
  // plays a collision between copies of two of them for a few milliseconds, so the browser has this code compiled before the first fight
  rehearse(A, B, ms = 12) {
    const [a, b] = [A, B].map(E => ({ e: E.e, s: E.s, form: new Form(E).take(), knot: null })),
      t0 = performance.now(),
      { pos: p } = A.e.rig,
      { pos: q } = B.e.rig;
    b.form.slide(p.x * A.s - q.x * B.s + 0.3, p.z * A.s - q.z * B.s + 0.3); // shoulder to shoulder, a bit into each other
    for (let i = 0; i < 60 && performance.now() - t0 < ms; i++) {
      this.feel(a, b, this.feel(b, a, 0, 0), 0);
      this.feel(a, b, 0, 0, false);
      this.branches(a, b, 0);
      b.form.slide(i % 8 < 4 ? 0.1 : -0.1, i % 4 < 2 ? 0.1 : -0.1);
      a.form.take();
    }
  }
  // Has it a solid shape? Somebody who turns up while the game is running gets his bit by bit, and until then nobody can touch him
  known(E) {
    if (E.form) return true;
    if (!E.e?.skin || !E.e.rig?.legs) return false;
    if (!pace.calm || shaped(E.e)) E.form = new Form(E);
    else if (!this.queue.includes(E)) this.queue.push(E);
    return !!E.form;
  }
  // works on the shapes that are asked for, this many milliseconds and no longer
  grow(ms) {
    const L = this.queue,
      t0 = performance.now();
    if (!L.length || !wildReady()) return;
    while (L.length) {
      this.work ??= shaping(L[0].e);
      if (this.work.next().done) {
        this.work = null;
        L.shift();
      }
      if (performance.now() - t0 >= ms) return;
    }
  }
  form(E) {
    const F = (E.form ??= new Form(E));
    if (E.beat !== this.frame && !E.e.rig.dead) this.enter(E);
    return F.fresh() ? F : F.take();
  }
  // once a frame, before anybody is tested: a neck that was pushed aside stays aside and comes back slowly
  // last: the one who is solved last in this frame
  begin(all, dt, last = null) {
    this.end = last;
    this.met.length = 0;
    this.dt = dt;
    if (++this.frame === 2) wildReady(); // the first picture is out, the other animals are on their way
    this.grow(1);
    this.asked = 0;
    this.down = null;
    let rolling = false;
    for (const car of this.cars) {
      const S = this.shell(car);
      S.track(dt);
      rolling ||= S.v > 0.05;
    }
    for (const E of all) {
      if (!this.known(E)) continue;
      const r = E.e.rig,
        F = E.form;
      if (!F.ver) F.take();
      // where the antlers were a moment ago: a fast swing is followed along its way
      F.swung = !!F.horn && r.mode === 'attack';
      if (F.swung) F.mark();
      F.px = F.x;
      F.pz = F.z;
      if (r.dead) {
        (this.down ??= []).push(E);
        E.bend = null;
        if (r.t < 6) E.form.take();
        // a car takes along what lies in its way
        if (rolling && this.around(E)) (this.beams.length = 0), this.hard(E, NONE);
        continue;
      }
      // only a blow that is on its way goes in, and what went in comes out again
      E.dig = r.weapon === 'horn' && r.mode === 'attack' && !r.hit ? SINK : Math.max(0, (E.dig || 0) - 0.16 * dt);
      const b = (E.bend ??= { y: 0, p: 0, r: 0 }),
        // against a trunk or a log it stays aside until the way back is free
        k = Math.exp(-(r.mode === 'attack' ? 9 : 5 - 4.4 * Math.min(1, (E.lean || 0) * 2.5)) * dt);
      E.lean = Math.max(0, (E.lean || 0) - dt);
      if (E.knot?.w > 0.5) b.y = b.p = 0;
      else if (Math.abs(b.y) + Math.abs(b.p) > 1e-4) {
        b.y *= k;
        b.p *= k;
        this.swing(E, b.y, b.p);
      }
      this.enter(E);
    }
  }
  // what the solver has to know about an animal in this frame. Who turns up after the frame has begun is let in when it is first asked for
  enter(E) {
    const r = E.e.rig;
    E.beat = this.frame;
    E.bend ??= { y: 0, p: 0, r: 0 };
    E.dig ||= 0;
    E.gone = E.gx = E.gz = 0; // how far it was pushed in this frame, all the way and as the crow flies
    E.vx = (Math.sin(r.yaw) * r.v + Math.cos(r.yaw) * r.u) * E.s;
    E.vz = (Math.cos(r.yaw) * r.v - Math.sin(r.yaw) * r.u) * E.s;
  }
  // which cars are near enough to look at
  around(E) {
    const r = E.e.rig,
      L = this.close,
      R = 2.9 * Math.max(1, E.s);
    L.length = 0;
    for (const car of this.cars) {
      const S = this.shell(car);
      if (S.near(r.pos.x * E.s, r.pos.z * E.s, R)) L.push(S);
    }
    return L.length;
  }
  swing(E, y, p) {
    const F = E.form,
      r = E.e.rig,
      side = v1.set(Math.cos(r.yaw), 0, -Math.sin(r.yaw)); // its left: turning about it by a positive angle lowers the head
    for (let k = 0; k < 3; k++) {
      q1.setFromAxisAngle(AY, y * SHARE[k]);
      F.turn(k, q1);
      q1.setFromAxisAngle(side, p * SHARE[k]);
      F.turn(k, q1);
    }
  }

  // the worst places where A's skin and antlers are inside B. Fills this.found from n on, one entry per part of A, returns the new n.
  // first: every point is asked, and swings are followed. all: every point of the parts that have moved so far since then that others may
  // have come near. Otherwise only those that were close to B when all were asked
  feel(A, B, n, sink, all = true, first = true) {
    const a = this.form(A),
      b = this.form(B),
      x = a.box,
      y = b.box,
      M = all ? NEARBY : 0.015,
      base = a.base,
      way = a.went + b.went;
    if (all && first) {
      this.dug = true;
      a.tined = 0;
      a.lives.fill(0);
      a.masks.fill(0);
      for (let g = 0; g <= GROUPS; g++) {
        base[g * 2] = way + (g < GROUPS ? (g <= NECK ? ARM * a.bent : 0) : TIP * a.bent);
        base[g * 2 + 1] = ARM * b.bent;
      }
    }
    if (
      a.all[0] > b.all[3] + M ||
      b.all[0] > a.all[3] + M ||
      a.all[1] > b.all[4] + M ||
      b.all[1] > a.all[4] + M ||
      a.all[2] > b.all[5] + M ||
      b.all[2] > a.all[5] + M
    )
      return n;
    const T = a.hull.touch;
    const { live, lives, hot } = a,
      own = a.hull.own;
    let warm = false;
    for (let g = 0; g < GROUPS; g++) {
      if (!all && !lives[g]) continue;
      let mask = all ? 0 : a.masks[g],
        ask = all;
      const k = g * 6;
      for (let h = 0; all && h < GROUPS; h++) {
        const q = h * 6;
        if (
          x[k] < y[q + 3] + M &&
          y[q] < x[k + 3] + M &&
          x[k + 1] < y[q + 4] + M &&
          y[q + 1] < x[k + 4] + M &&
          x[k + 2] < y[q + 5] + M &&
          y[q + 2] < x[k + 5] + M
        )
          mask |= 1 << h;
      }
      if (all && !first) {
        const now = way + (g <= NECK ? ARM * a.bent : 0);
        ask = !!mask && now - base[g * 2] + (mask & HEADS ? ARM * b.bent - base[g * 2 + 1] : 0) > FREE;
        if (ask) {
          this.dug = true;
          lives[g] = 0;
          base[g * 2] = now;
          base[g * 2 + 1] = ARM * b.bent;
        } else if (lives[g]) mask = a.masks[g];
        else continue;
      }
      if (!mask) continue;
      if (ask && !warm) {
        warm = true;
        a.warm(b, 127, NEARBY);
      }
      b.wide = ask;
      const p = ask ? a.p : a.few(g),
        done = a.ready[g],
        fur = FUR[g],
        i0 = T.first[g];
      let c = null,
        best = SLOP;
      if (ask) a.masks[g] = mask;
      for (let q = i0, e = ask ? T.first[g + 1] - (a.deaf && g === HEAD ? T.ears || 0 : 0) : i0 + lives[g]; q < e; q++) {
        const i = ask ? q : live[q];
        if (ask) {
          if (!hot[own[i * 2]] && !hot[own[i * 2 + 1]]) continue; // nothing of the other one is near this part of it
          if (!done) a.point(i);
        }
        const d = fur - b.depth(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], mask, o1);
        if (ask && d > -CLOSE) live[i0 + lives[g]++] = i;
        if (d > best) {
          best = d;
          c = this.put(n, A, B, g, d - SLOP, p[i * 3], p[i * 3 + 1], p[i * 3 + 2], false);
          c.own = T.bone[i * 4];
        }
      }
      if (c) n++;
    }
    b.wide = false;
    let ask = all;
    if (a.horn && all && !first) {
      const now = way + TIP * a.bent;
      ask = now - base[GROUPS * 2] + ARM * b.bent - base[GROUPS * 2 + 1] > FREE;
      if (ask) {
        base[GROUPS * 2] = now;
        base[GROUPS * 2 + 1] = ARM * b.bent;
        a.tined = 0;
      }
    }
    if (a.horn && !ask) {
      if (a.tined) n = this.tines(A, B, a, b, a.masks[GROUPS], n, Math.max(0, sink), false, false);
    } else if (a.horn && !(A.knot && A.knot === B.knot)) {
      const hb = a.hb,
        u = b.all,
        R = hb[3] + FREE;
      if (hb[0] - R < u[3] && hb[0] + R > u[0] && hb[1] - R < u[4] && hb[1] + R > u[1] && hb[2] - R < u[5] && hb[2] + R > u[2]) {
        let mask = 0;
        for (let h = 0; h < GROUPS; h++) {
          const q = h * 6;
          if (hb[0] - R < y[q + 3] && hb[0] + R > y[q] && hb[1] - R < y[q + 4] && hb[1] + R > y[q + 1] && hb[2] - R < y[q + 5] && hb[2] + R > y[q + 2])
            mask |= 1 << h;
        }
        if (mask) {
          this.dug = b.wide = true;
          n = this.tines(A, B, a, b, mask, n, Math.max(0, sink), true, first);
          b.wide = false;
        }
      }
    }
    return n;
  }
  // antlers in flesh. A swing covers a hand's breadth or two in a frame: the way each point came is walked as well
  tines(A, B, a, b, mask, n, sink, all = true, first = true) {
    const hp = a.tips(),
      { was, horn, tine, trail } = a,
      count = all ? horn.n : a.tined,
      R = horn.ball,
      s = a.s,
      mx = (b.x - (b.px ?? b.x)) * b.s,
      mz = (b.z - (b.pz ?? b.z)) * b.s;
    let best = 0.0015,
      c = null;
    a.masks[GROUPS] = mask;
    if (all) a.tined = 0;
    // the room the flesh takes up that this could reach
    if (a.sweep && a.swung) {
      const y = b.box;
      for (let e = 0; e < 3; e++) (roomA[e] = 1e9), (roomB[e] = -1e9);
      for (let h = 0; h < GROUPS; h++)
        if (mask & (1 << h))
          for (let e = 0; e < 3; e++) {
            if (y[h * 6 + e] < roomA[e]) roomA[e] = y[h * 6 + e];
            if (y[h * 6 + 3 + e] > roomB[e]) roomB[e] = y[h * 6 + 3 + e];
          }
    }
    const swept = a.sweep && a.swung;
    let on = true;
    for (let j = 0; j < count; j++) {
      if (all && !(j % PIECE)) on = a.hits(j / PIECE, b, mask, NEARBY, swept, mx, mz);
      if (!on) {
        if (first) trail[j] = 0;
        continue;
      }
      const i = all ? j : tine[j],
        r = R[i * 4 + 3] * s,
        x = hp[i * 3],
        y = hp[i * 3 + 1],
        z = hp[i * 3 + 2];
      let d = r - b.depth(x, y, z, mask, o1),
        near = d > -CLOSE;
      if (d > best + sink) {
        best = d - sink;
        c = this.put(n, A, B, HEAD, best, x - o1.x * r, y - o1.y * r, z - o1.z * r, true);
      }
      if (a.sweep && a.swung && (first || trail[i])) {
        const dx = x - was[i * 3] - mx,
          dy = y - was[i * 3 + 1],
          dz = z - was[i * 3 + 2] - mz,
          l = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (l > 0.03 && l < 0.7) {
          // only the piece of its way that lies in that room, from where it came in
          let t = 1,
            end = 0;
          for (let e = 0; e < 3; e++) {
            const p = e ? (e > 1 ? z : y) : x,
              v = e ? (e > 1 ? dz : dy) : dx,
              m = r + 0.02,
              u = (p - roomA[e] + m) / (v || 1e-9),
              w = (p - roomB[e] - m) / (v || 1e-9);
            t = Math.min(t, Math.max(u, w));
            end = Math.max(end, Math.min(u, w));
          }
          for (t = Math.min(t, 1 - 0.03 / l); t > end; ) {
            const X = x - dx * t,
              Y = y - dy * t,
              Z = z - dz * t,
              e = r - b.depth(X, Y, Z, mask, o1);
            if (e > -CLOSE) near = true;
            if (e > sink) {
              // it went in here: everything it did after that is too far
              d = -((x - X) * o1.x + (y - Y) * o1.y + (z - Z) * o1.z) + r - o1.d - sink;
              if (d > best) {
                best = d;
                c = this.put(n, A, B, HEAD, d, X - o1.x * r, Y - o1.y * r, Z - o1.z * r, true);
              }
              break;
            }
            // the further off the flesh the longer the step, but never so long that a leg fits in between
            t -= clamp(o1.d < 9 ? -e : 0, 0.03, 0.06) / l;
          }
        }
      }
      if (first) trail[i] = near ? 1 : 0;
      if (all && near) tine[a.tined++] = i;
    }
    return c ? n + 1 : n;
  }
  put(n, A, B, g, d, x, y, z, horn) {
    const c = this.found[n];
    c.A = A;
    c.B = B;
    c.g = g;
    c.h = o1.g;
    c.bone = o1.bone;
    c.d = d;
    c.x = x;
    c.y = y;
    c.z = z;
    c.nx = o1.x;
    c.ny = o1.y;
    c.nz = o1.z;
    c.horn = horn;
    c.both = false;
    return c;
  }
  // how deep the antlers of two that are locked together have got into each other's face and neck
  prick(A, B) {
    let d = 0;
    for (let i = 0; i < 2; i++) {
      const X = i ? B : A,
        Y = i ? A : B,
        a = X.form,
        b = Y.form;
      a.sweep = false;
      if (a.old) a.take();
      if (b.old) b.take();
      if (a.horn && this.tines(X, Y, a, b, (1 << HEAD) | (1 << NECK) | (1 << TRUNK), 0, 0)) d = Math.max(d, this.found[0].d);
    }
    return d;
  }
  // antler against antler: the two branches that are furthest into each other. all: look everywhere, otherwise only where they were close
  branches(A, B, n, all = true, first = true) {
    const a = this.form(A),
      b = this.form(B),
      L = this.segs;
    if (all) {
      const way = a.went + b.went + TIP * (a.bent + b.bent);
      if (!first && way - this.seen < REACH * 0.8) all = false;
      else {
        L.length = 0;
        this.seen = way;
      }
    }
    if (!a.horn || !b.horn || Math.hypot(a.hb[0] - b.hb[0], a.hb[1] - b.hb[1], a.hb[2] - b.hb[2]) > a.hb[3] + b.hb[3] + REACH) return n;
    if (all) this.dug = true;
    const air = HORN + (a.sweep || b.sweep ? 0.006 : 0), // a swing is through a tine within a frame
      S = a.hs,
      T = b.hs;
    if (all) this.search(a, b, L);
    let best = air,
      c = null,
      m = 0;
    for (let k = 0; k < L.length; k += 2) {
      const e = L[k],
        f = L[k + 1],
        d = between(S, e, T, f);
      if (all && d < -REACH) continue;
      L[m++] = e;
      L[m++] = f;
      if (d > best) {
        best = d;
        c = this.found[n];
        c.A = A;
        c.B = B;
        c.g = c.h = HEAD;
        c.d = d - air;
        c.x = near.x;
        c.y = near.y;
        c.z = near.z;
        c.nx = near.nx;
        c.ny = near.ny;
        c.nz = near.nz;
        c.horn = c.both = true;
        c.bone = a.r.ix.head;
      }
    }
    L.length = m;
    return c ? n + 1 : n;
  }
  // pairs of segments that may be near each other
  search(a, b, L) {
    const P = a.horn.branch,
      Q = b.horn.branch,
      S = a.hs,
      T = b.hs,
      hb = b.hb;
    for (let i = 0; i < P.length; i++) {
      const p = P[i],
        px = a.hc[i * 3],
        py = a.hc[i * 3 + 1],
        pz = a.hc[i * 3 + 2],
        pr = p.r * a.s + REACH;
      if (Math.hypot(px - hb[0], py - hb[1], pz - hb[2]) > pr + hb[3]) continue;
      for (let j = 0; j < Q.length; j++) {
        const q = Q[j],
          qx = b.hc[j * 3],
          qy = b.hc[j * 3 + 1],
          qz = b.hc[j * 3 + 2],
          qr = q.r * b.s,
          R = pr + qr,
          x = px - qx,
          y = py - qy,
          z = pz - qz;
        if (x * x + y * y + z * z > R * R) continue;
        const r2 = 2 * (qr + THICK + REACH);
        for (let u = p.from; u < p.to; u++) {
          // twice the way between the middles against twice the reach of both
          const e = u * 8,
            ex = S[e] + S[e + 4],
            ey = S[e + 1] + S[e + 5],
            ez = S[e + 2] + S[e + 6],
            er = Math.abs(S[e] - S[e + 4]) + Math.abs(S[e + 1] - S[e + 5]) + Math.abs(S[e + 2] - S[e + 6]);
          if (Math.abs(ex - 2 * qx) > er + r2 || Math.abs(ey - 2 * qy) > er + r2 || Math.abs(ez - 2 * qz) > er + r2) continue;
          for (let v = q.from; v < q.to; v++) {
            const f = v * 8,
              fr = er + 4 * THICK + 2 * REACH + Math.abs(T[f] - T[f + 4]) + Math.abs(T[f + 1] - T[f + 5]) + Math.abs(T[f + 2] - T[f + 6]);
            if (Math.abs(ex - T[f] - T[f + 4]) > fr || Math.abs(ey - T[f + 1] - T[f + 5]) > fr || Math.abs(ez - T[f + 2] - T[f + 6]) > fr) continue;
            L.push(e, f);
          }
        }
      }
    }
  }

  // takes one contact apart: every way the two bodies can give is weighed by how easily it goes and how much it helps
  part(c, soft) {
    const { A, B } = c,
      a = A.form,
      b = B.form,
      ra = A.e.rig,
      rb = B.e.rig;
    let nx = c.nx,
      nz = c.nz,
      l = Math.hypot(nx, nz);
    const headA = c.g <= NECK && !ra.dead && !(A.knot?.w > 0),
      headB = c.h <= NECK && !rb.dead && !(B.knot?.w > 0);
    // standing over or under somebody: sideways is the only way for a body
    let hx = nx,
      hz = nz,
      steep = l;
    if (l < 0.35) {
      hx = B === WALL ? c.ox : ra.pos.x * A.s - rb.pos.x * B.s;
      hz = B === WALL ? c.oz : ra.pos.z * A.s - rb.pos.z * B.s;
      const q = Math.hypot(hx, hz) || 1;
      hx /= q;
      hz /= q;
      steep = B !== WALL && (headA || headB) ? 0 : 0.5;
    } else {
      hx /= l;
      hz /= l;
    }
    const wa = ra.dead ? (B === WALL ? 1 : 0) : (A.knot ? 0.55 : 1) * (A.firm ?? 1),
      wb = rb.dead ? 0 : (B.knot ? 0.55 : 1) * (B.firm ?? 1);
    // how the point moves when a neck turns: sideways about the upright axis, up and down about the animal's own left
    let ya = 0,
      pa = 0,
      yb = 0,
      pb = 0,
      wya = 0,
      wpa = 0,
      wyb = 0,
      wpb = 0;
    if (headA) {
      ya = lever(a, c, 0);
      pa = lever(a, c, 1);
      // set for the blow. But what would throw the body aside in one frame turns the head instead, further than it would go by itself
      const stiff = B === WALL && ra.mode === 'attack' ? clamp((c.d - 0.015) * 25, 0.12, 1) : 1,
        room = B === WALL ? 1 + clamp((A.gone - 0.03) * 16, 0, 0.7) : 1;
      wya = (1 - Math.min(1, Math.abs(A.bend.y) / BEND[0] / room) ** 3) * 5 * stiff;
      wpa = (1 - Math.min(1, Math.abs(A.bend.p) / BEND[1] / room) ** 3) * 2.2 * stiff;
      if (B === WALL && l < 0.35 && A.gone > 0.03 && Math.abs(A.bend.p) < 0.45) steep = 0.2; // enough: the neck does the rest
    }
    if (headB) {
      yb = -lever(b, c, 0);
      pb = -lever(b, c, 1);
      wyb = (1 - Math.min(1, Math.abs(B.bend.y) / BEND[0]) ** 3) * 5;
      wpb = (1 - Math.min(1, Math.abs(B.bend.p) / BEND[1]) ** 3) * 2.2;
    }
    const sum = (wa + wb) * steep * steep + wya * ya * ya + wpa * pa * pa + wyb * yb * yb + wpb * pb * pb;
    if (sum < 1e-6) return;
    const k = (Math.min(c.d, 0.3) * soft) / sum;
    if (wa && steep) {
      const w = B === WALL ? Math.min(wa * steep * k, Math.max(0, this.most - A.gone)) : wa * steep * k;
      this.slide(A, hx * w, hz * w);
    }
    if (wb && steep) this.slide(B, -hx * wb * steep * k, -hz * wb * steep * k);
    if (wya + wpa) this.nudge(A, clamp(wya * ya * k, -0.25, 0.25), clamp(wpa * pa * k, -0.2, 0.2));
    if (wyb + wpb) this.nudge(B, clamp(wyb * yb * k, -0.25, 0.25), clamp(wpb * pb * k, -0.2, 0.2));
  }
  nudge(E, y, p) {
    const b = E.bend;
    b.y += y;
    b.p += p;
    this.swing(E, y, p);
    E.form.old = true; // read again when somebody asks next
    E.form.bent += (Math.abs(y) + Math.abs(p)) * E.s;
  }
  slide(E, dx, dz) {
    E.sx = (E.sx || 0) + dx;
    E.sz = (E.sz || 0) + dz;
    E.gone += Math.hypot(dx, dz);
    E.gx += dx;
    E.gz += dz;
    E.form.slide(dx, dz);
    // two with their antlers in each other are one body: what moves one moves both, and the knot between them
    const K = E.knot;
    if (K && K.w > 0) {
      const o = K.a === E ? K.b : K.a;
      o.sx = (o.sx || 0) + dx;
      o.sz = (o.sz || 0) + dz;
      o.form.slide(dx, dz);
      K.c.x += dx;
      K.c.z += dz;
    }
  }
  // a hoof that came down against somebody: the body gives way over it, the hoof itself has to be moved, a little each frame
  foot(E, g, nx, nz, d) {
    const r = E.e.rig,
      L = r.legs[g - LEG],
      l = Math.hypot(nx, nz);
    if (r.dead || L.fk || l < 0.3) return;
    const k = Math.min(d, 0.01) / (l * E.s);
    L.T.x += nx * k;
    L.T.z += nz * k;
  }
  // a leg that meets something hard stops there and comes down in front of it. It does not push the whole elk back
  fold(E, c, him = false, bone = c.bone, least = 0.025) {
    const L = E.e.rig.legs[(him ? c.h : c.g) - LEG],
      l = Math.hypot(c.nx, c.nz),
      s = E.s,
      w = him ? -1 : 1;
    // (one that lies there dead is pushed along as a whole)
    if (L.fk?.k > (c.B === WALL ? 0.1 : 0.4))
      return (
        (!E.e.rig.dead || !!E.e.rig.fight.fly || him) &&
        !!L.fk.give?.(L.j.indexOf(bone), (c.x - (E.sx || 0)) / s, c.y / s, (c.z - (E.sz || 0)) / s, c.nx * w, c.ny * w, c.nz * w, c.d / s)
      );
    if (E.e.rig.dead || c.d < least || l < 0.3) return false;
    let x = (c.nx * w) / l,
      z = (c.nz * w) / l;
    if (c.B === WALL) {
      // it came from where the animal stands, and that is the way back, not out at the side under a bumper
      const q = E.e.rig.P[L.j[0]],
        bx = q.x * s + (E.sx || 0) - c.x,
        bz = q.z * s + (E.sz || 0) - c.z,
        b = Math.hypot(bx, bz);
      if (b > 0.1 && x * bx + z * bz < 0.5 * b) (x = bx / b), (z = bz / b);
    }
    const k = Math.min(c.d * 1.5, 0.3) / s;
    L.T.x += x * k;
    L.T.z += z * k;
    return true;
  }
  // the rig learns what the shape went through, and the legs are solved again
  settle(E) {
    const o = E.knot && (E.knot.a === E ? E.knot.b : E.knot.a);
    if (o && (o.sx || o.sz)) {
      o.e.rig.shift(o.sx / o.s, o.sz / o.s);
      o.sx = o.sz = 0;
    }
    if (!E.sx && !E.sz) return;
    // swept off its feet: they go along
    if (E.e.rig.fight.fly || E.e.rig.dead || Math.hypot(E.sx, E.sz) > 0.09)
      for (const L of E.e.rig.legs) if (!L.swing) (L.T.x += E.sx / E.s), (L.T.z += E.sz / E.s);
    E.e.rig.shift(E.sx / E.s, E.sz / E.s);
    E.sx = E.sz = 0;
  }

  // E against everybody near it. Returns what was touched: { car, rock, elk: {B, p, n, part, bone, head, close} }
  solve(E, others) {
    const r = E.e.rig,
      s = E.s,
      X = r.pos.x * s,
      Z = r.pos.z * s,
      res = { car: null, elk: null, rock: null };
    if (r.dead || !this.known(E)) return this.last(E, res);
    const near = this.timber(E) | this.around(E);
    if (near || this.solids.some(o => Math.abs(o.x - X) < 3 + o.r && Math.abs(o.z - Z) < 3 + o.r)) this.hard(E, res);
    if (res.wood) this.wood.knock(E, res.wood);
    for (const B of others) {
      if (B === E || !B.form || Math.hypot(B.e.rig.pos.x * B.s - X, B.e.rig.pos.z * B.s - Z) > Math.max(4.4, 2.3 * (s + B.s))) continue;
      this.pair(E, B, res);
    }
    return this.last(E, res);
  }
  // in a crowd whoever is freed from one is pushed into the next: when everybody has had his turn, those who touched are looked at once more
  last(E, res) {
    if (E !== this.end) return res;
    const L = this.met;
    for (let i = 0; i < 2 && L.length > 2 && this.asked < 16; i++) for (let q = 0, n = L.length; q < n; q += 2) this.pair(L[q], L[q + 1], {});
    L.length = 0;
    return res;
  }
  pair(A, B, res) {
    const sa = A.dig || 0,
      sb = B.dig || 0;
    const F = this.form(A),
      H = this.form(B),
      [lo, hi] = F.id < H.id ? [F, H] : [H, F];
    // everybody is asked about everybody, so each two come by twice. Nothing touched, nothing moved since: nothing to do
    if (lo.clear.get(hi.id) === lo.ver * SPAN + hi.ver) return;
    F.sweep = A.e.rig.mode === 'attack';
    H.sweep = B.e.rig.mode === 'attack';
    F.deaf = H.deaf = F.sweep || H.sweep || (!!A.knot && A.knot === B.knot);
    // two that hang together by their antlers do not come apart in one frame: the second time round it is not tried as hard
    // and a frame has to end some time: when a whole crowd is wedged together the rest of the work waits for the next one
    const again = lo.stuck.get(hi.id) === this.frame,
      late = this.asked > 16,
      rounds = late ? 5 : again ? 9 : 24;
    let worst = 0,
      all = true,
      freed = 0,
      full = late ? 1 : again ? 3 : 6, // rounds in which every point is asked, the others cost next to nothing
      done = false;
    const pair = ++this.pairs;
    for (let it = 0; it < rounds; it++) {
      if (it === rounds - 1 && !late) all = true;
      if (all && full < 1) break;
      this.dug = false;
      let n = this.feel(A, B, 0, sa, all, !it);
      n = this.feel(B, A, n, sb, all, !it);
      if (!(A.knot && A.knot === B.knot)) n = this.branches(A, B, n, all, !it);
      if (this.dug) {
        full--;
        this.asked++;
      }
      if (!n) {
        if (all) {
          lo.clear.set(hi.id, lo.ver * SPAN + hi.ver);
          done = true;
          break;
        }
        // the few points are out: now all of them once more
        all = true;
        continue;
      }
      if (!late && worst > 0.008 && freed < 2 && (full <= (again ? 1 : 3) - freed || it >= rounds * (0.5 + 0.2 * freed))) {
        freed++;
        if (this.untangle(A, B, n)) {
          all = true;
          full = Math.max(full, 1);
          continue;
        }
      }
      if (!it && !this.met.some((h, i) => i % 2 === 0 && ((h === A && this.met[i + 1] === B) || (h === B && this.met[i + 1] === A)))) this.met.push(A, B);
      worst = 0;
      let body = null;
      for (let i = 0; i < n; i++) {
        const c = this.found[i];
        worst = Math.max(worst, c.d);
        this.note(c, A, B, res, it);
        if (it === 0 && c.d < 0.12) {
          if (c.g >= LEG) this.foot(c.A, c.g, c.nx, c.nz, c.d);
          if (c.h >= LEG) this.foot(c.B, c.h, -c.nx, -c.nz, c.d);
        }
        // trunk and legs share one way out, the worst of them decides
        if (c.g >= TRUNK && c.h >= TRUNK) {
          if (!body || c.d > body.d) body = c;
        } else this.part(c, 0.9);
      }
      if (body) {
        // a leg is thin: the shortest way out of it would be left in one round and right in the next. These two parts go on the way they
        // began, unless that only takes them deeper
        const o = body.A === A ? 1 : -1,
          w = this.paths[o > 0 ? body.g * GROUPS + body.h : body.h * GROUPS + body.g];
        if (w.pair === pair && body.g >= LEG !== body.h >= LEG && body.d < w.d + 0.003 && (body.nx * w.x + body.ny * w.y + body.nz * w.z) * o < 0) {
          body.nx = w.x * o;
          body.ny = w.y * o;
          body.nz = w.z * o;
        } else {
          w.pair = pair;
          w.x = body.nx * o;
          w.y = body.ny * o;
          w.z = body.nz * o;
        }
        w.d = body.d;
        this.part(body, 1);
      }
      if (worst < 0.001 && all) {
        done = true;
        break;
      }
      all = worst < 0.001;
    }
    if (!done) lo.stuck.set(hi.id, this.frame);
    this.settle(A);
    this.settle(B);
  }
  // legs between legs: pushing the bodies about frees one and catches the next. The legs themselves step out of each other
  untangle(A, B, n) {
    let a = false,
      b = false;
    for (let i = 0; i < n; i++) {
      const c = this.found[i];
      if (c.horn || c.d < 0.003) continue;
      const mine = c.g >= LEG && this.fold(c.A, c, false, c.own, 0),
        his = c.h >= LEG && this.fold(c.B, c, true, c.bone, 0);
      if (mine) c.A === A ? (a = true) : (b = true);
      if (his) c.B === A ? (a = true) : (b = true);
    }
    for (const E of [a && A, b && B]) {
      if (!E) continue;
      this.settle(E);
      E.e.rig.shift(0, 0); // solves the legs again
      E.form.take();
    }
    return a || b;
  }
  // remembers the most telling contact and takes the speed out of the bodies that ran into each other
  note(c, A, B, res, it) {
    const me = c.A,
      him = c.B,
      l = Math.hypot(c.nx, c.nz) || 1,
      nx = c.nx / l,
      nz = c.nz / l,
      close = -((me.vx - him.vx) * nx + (me.vz - him.vz) * nz);
    if (it === 0 && close > 0 && l > 0.35 && !(A.knot && A.knot === B.knot)) {
      const wa = me.e.rig.dead ? 0 : (me.firm ?? 1),
        wb = him.e.rig.dead ? 0 : (him.firm ?? 1),
        soft = c.g <= NECK || c.h <= NECK ? 0.35 : 1, // a head gives way before the body behind it stops
        k = (close * soft) / (wa + wb || 1);
      this.kick(me, nx * k * wa, nz * k * wa);
      this.kick(him, -nx * k * wb, -nz * k * wb);
    }
    const was = me === A ? res.elk : res.by;
    if (was && rank(was) >= rank(c)) return;
    const h = {
      B: him,
      A: me,
      p: new V3(c.x, c.y, c.z),
      n: { x: nx, y: c.ny, z: nz },
      part: ['head', 'neck'][c.h] || 'body',
      region: him.form.hull.region[c.bone],
      horn: c.horn,
      both: c.both,
      head: c.g === HEAD,
      g: c.g,
      d: c.d,
      close,
      v: me.e.rig.v,
    };
    if (me === A) res.elk = h;
    else res.by = h;
  }
  kick(E, x, z) {
    const r = E.e.rig,
      f = Math.sin(r.yaw),
      c = Math.cos(r.yaw);
    r.v += (x * f + z * c) / E.s;
    r.u += (x * c - z * f) / E.s;
    E.vx += x;
    E.vz += z;
  }

  // cars, boulders and tree trunks do not give, so the animal does: the neck gives way, then the body stops. A car that drives is
  // followed along its way in short steps, so it pushes with its nose and never ends up around somebody
  hard(E, res) {
    const r = E.e.rig,
      s = E.s,
      X = r.pos.x * s,
      Z = r.pos.z * s,
      cars = this.close,
      v0 = r.v;
    this.form(E);
    let steps = 1,
      most = r.dead && !r.fight.fly ? 9 : 3.6 * this.dt; // a caught foot does not tear him along in one go, unless he lies there dead
    for (const S of cars) steps = Math.max(steps, S.steps);
    // logs and rails turn a head aside gently, unless he strikes: what is still in then comes out over the next few pictures
    this.ease.fill(r.mode === 'attack' ? 9 : (1.3 + 1.3 * Math.hypot(r.v, r.u)) * s * this.dt);
    // a strike into wood stops him, it does not throw him back in one picture
    const back = r.mode === 'attack' ? (4 + Math.hypot(r.v, r.u)) * s * this.dt : 9;
    for (let k = 1; k <= steps; k++) {
      for (const S of cars) S.at(k / steps);
      for (const m of this.way) m.on = m.up = false;
      let worst = 9;
      for (let it = 0; it < 12; it++) {
        let n = 0;
        this.form(E);
        for (const S of cars) if (n < 8) n = this.steel(E, S, n);
        const nc = n;
        if (k === steps && !r.dead)
          for (const o of this.solids) if (n < 16 && Math.abs(o.x - X) < 3 + o.r && Math.abs(o.z - Z) < 3 + o.r) n = this.stone(E, o, n);
        const nw = n;
        if (k === steps && !r.dead) for (const o of this.beams) if (n < 16) n = o.sec ? this.trunk(E, o, n) : o.top ? this.post(E, o, n) : this.rail(E, o, n);
        if (!n) break;
        const last = worst;
        let body = null,
          bent = false;
        worst = 0;
        for (let i = 0; i < n; i++) {
          const c = this.found[i];
          if (i >= nc && c.g < TRUNK) E.lean = 0.5;
          if (i >= nw && c.g < TRUNK) {
            const q = c.horn ? GROUPS : c.g;
            this.ease[q] -= c.d = Math.min(c.d, this.ease[q]);
          }
          worst = Math.max(worst, c.d);
          this.bang(c, E, i < nc ? 'car' : i < nw ? 'rock' : 'wood', res, it, v0);
          if (c.g >= LEG && it < 8 && c.d > 0.004 && this.fold(E, c)) bent = true;
          else if (c.g < TRUNK) {
            this.most = i >= nw ? back : 9;
            this.part(c, 1);
            this.most = 9;
          } else {
            if (c.g >= LEG || i >= nw) c.d = Math.min(c.d, most);
            if (!body || c.d > body.d) body = c;
          }
        }
        if (body) {
          if (body.g >= LEG || this.beams.includes(body.what)) most -= body.d;
          this.part(body, 1);
        }
        if (bent) {
          this.settle(E);
          r.shift(0, 0); // solves the legs again
          E.form.take();
        }
        // no further out than the round before: the next pictures will do it
        if (worst < 0.0015 || (it > 3 && n > nw && nw === 0 && worst > last * 0.85)) break;
      }
    }
    this.settle(E);
    while (this.broke.length) this.wood.smash(this.broke.pop(), r);
    // whoever is pushed along by a car goes at the speed at which he is pushed, and flies on with it
    if (res.car?.push > 1 && !r.dead) {
      const l = Math.hypot(E.gx, E.gz),
        want = Math.min(l / this.dt, res.car.push),
        v = l > 0.01 ? want - (E.vx * E.gx + E.vz * E.gz) / l : 0;
      if (v > 0) this.kick(E, (E.gx / l) * v, (E.gz / l) * v);
    }
  }
  // what it ran into or what ran into it, and what that leaves of its speed
  bang(c, E, what, res, it, v0) {
    const l = Math.hypot(c.nx, c.nz),
      head = c.g === HEAD;
    if (c.ny > 0.6 && c.g <= NECK && !it) this.back(c, E);
    if (l < 0.3 || E.e.rig.dead) return;
    const nx = c.nx / l,
      nz = c.nz / l,
      S = c.shell,
      w = S ? S.speed(c.x, c.z, V) : V;
    if (!S) V.x = V.z = 0;
    const close = -((E.vx - w.x) * nx + (E.vz - w.z) * nz),
      push = w.x * nx + w.z * nz, // how fast the thing itself comes at it
      old = res[what];
    if (!old || (head && !old.head) || (push > 0.5 && close > old.close))
      res[what] = {
        p: new V3(c.x, c.y, c.z),
        head,
        g: c.g,
        v: v0,
        close: Math.max(0, close, old ? old.close : 0),
        push,
        n: { x: nx, z: nz },
        region: E.form.hull.region[c.bone],
        B: c.what,
        car: S?.car,
      };
    if (it) return;
    // jumped against it: he pushes himself off
    const off = E.e.rig.air && c.g > NECK && l > 0.7 ? 1.8 : 0;
    if (close <= -off) return;
    // a head that can still turn aside lets the body go on for a moment
    const soft = c.g <= NECK && E.e.rig.mode !== 'attack' ? 0.3 + 0.7 * Math.max(Math.abs(E.bend.y) / BEND[0], Math.abs(E.bend.p) / BEND[1]) : 1;
    this.kick(E, nx * (close + off) * Math.min(1, soft), nz * (close + off) * Math.min(1, soft));
  }
  // the head lies on top of something and the neck is bent up far: he steps back while there is still room, not when it is used up
  back(c, E) {
    const used = Math.abs(E.bend?.p || 0) / BEND[1],
      want = Math.min(2.4, 0.5 + 6 * used),
      l = Math.hypot(c.ox, c.oz) || 1,
      v = (E.vx * c.ox + E.vz * c.oz) / l;
    if (v < want && !E.e.rig.dead) this.kick(E, (c.ox / l) * (want - v), (c.oz / l) * (want - v));
  }
  // the deepest point of each part in the bodywork
  steel(E, S, n) {
    const F = E.form,
      box = F.box,
      T = F.hull.touch,
      o = OUT,
      R = S.reach + 0.32,
      x0 = S.cx - R,
      x1 = S.cx + R,
      z0 = S.cz - R,
      z1 = S.cz + R;
    for (let g = 0; g < GROUPS; g++) {
      const k = g * 6;
      if (box[k] > x1 || box[k + 3] < x0 || box[k + 2] > z1 || box[k + 5] < z0 || box[k + 1] > S.cy + S.top) continue;
      const p = F.points(g);
      let best = SLOP,
        at = -1;
      for (let i = T.first[g], e = T.first[g + 1]; i < e; i++) {
        const d = HAIR[g] - S.dist(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], o).d;
        if (d > best) (best = d), (at = i);
      }
      if (at >= 0) this.wall(n++, E, S, g, best - SLOP, p[at * 3], p[at * 3 + 1], p[at * 3 + 2], false).bone = T.bone[at * 4];
    }
    const hb = F.horn && F.hb;
    if (hb && hb[0] - hb[3] < x1 && hb[0] + hb[3] > x0 && hb[2] - hb[3] < z1 && hb[2] + hb[3] > z0) {
      const B = F.horn.ball,
        q = F.tips();
      let best = 0.001,
        at = -1;
      for (let i = 0; i < F.horn.n; i++) {
        const d = B[i * 4 + 3] * E.s + 0.008 - S.dist(q[i * 3], q[i * 3 + 1], q[i * 3 + 2], o).d;
        if (d > best) (best = d), (at = i);
      }
      if (at >= 0) this.wall(n++, E, S, HEAD, best, q[at * 3], q[at * 3 + 1], q[at * 3 + 2], true).bone = E.e.rig.ix.head;
    }
    return n;
  }
  // a contact with the car at this point. Where the way out leads up or down, the nearest side is taken as well
  wall(n, E, S, g, d, x, y, z, horn) {
    const o = S.dist(x, y, z, OUT),
      l = Math.hypot(o.x, o.y, o.z),
      inside = l < 1e-4, // so far in that the grid knows no way out: up
      c = this.set(n, E, g, d, x, y, z, inside ? 0 : o.x / l, inside ? 1 : o.y / l, inside ? 0 : o.z / l, horn),
      m = this.way[horn ? GROUPS : g];
    c.what = null;
    c.shell = S;
    if (g < TRUNK) {
      const q = S.side(x, z, V);
      c.ox = q.x;
      c.oz = q.z;
    }
    // a head just below the edge of a bonnet: over it, rather than the whole animal back by a jump
    if (g < TRUNK && E.gone > 0.03 && !m.up && S.dist(x, y + 0.16, z, OUT).d > 0.02) m.up = true;
    // on top of something thin the way out flips from one side to the other and back: up and over it, then
    if (m.up || (m.on && m.x * c.nx + m.y * c.ny + m.z * c.nz < -0.3)) {
      m.up = true;
      c.nx = c.nz = 0;
      c.ny = 1;
    }
    m.on = true;
    m.x = c.nx;
    m.y = c.ny;
    m.z = c.nz;
    const h = Math.hypot(c.nx, c.nz);
    if (h < 0.35) {
      if (g >= TRUNK) {
        const { x: nx, z: nz } = S.side(x, z, V);
        c.nx = nx;
        c.nz = nz;
        c.ny = 0;
        c.d = Math.min(0.1, d * 2.5);
      }
    } else {
      // slanting panels: the body only goes sideways, and has further to go
      const k = Math.max(0.6, h);
      if (g >= TRUNK) c.d /= k;
    }
    return c;
  }
  stone(E, o, n) {
    if (!(o.h > 0)) return n;
    const F = E.form,
      box = F.box,
      T = F.hull.touch,
      ir = 1 / (o.r * o.r),
      ih = 1 / (o.h * o.h);
    for (let g = 0; g <= GROUPS; g++) {
      const horn = g === GROUPS,
        k = g * 6;
      if (horn) {
        if (!F.horn || Math.hypot(F.hb[0] - o.x, F.hb[2] - o.z) > F.hb[3] + o.r) continue;
      } else if (box[k] > o.x + o.r || box[k + 3] < o.x - o.r || box[k + 2] > o.z + o.r || box[k + 5] < o.z - o.r || box[k + 1] > o.y + o.h) continue;
      const p = horn ? F.tips() : F.points(g),
        i0 = horn ? 0 : T.first[g],
        i1 = horn ? F.horn.n : T.first[g + 1];
      let best = SLOP,
        at = -1;
      for (let i = i0; i < i1; i++) {
        const dx = p[i * 3] - o.x,
          dz = p[i * 3 + 2] - o.z,
          dy = Math.max(0, p[i * 3 + 1] - o.y),
          q = (dx * dx + dz * dz) * ir + dy * dy * ih,
          R = horn ? F.horn.ball[i * 4 + 3] * E.s : HAIR[g];
        if (q > 1.3) continue;
        const e = Math.sqrt(q),
          d = ((1 - e) * e) / (Math.sqrt((dx * dx + dz * dz) * ir * ir + dy * dy * ih * ih) || 1e-6) + R;
        if (d > best) (best = d), (at = i);
      }
      if (at < 0) continue;
      const x = p[at * 3],
        y = p[at * 3 + 1],
        z = p[at * 3 + 2],
        gx = (x - o.x) * ir,
        gz = (z - o.z) * ir,
        gy = Math.max(0, y - o.y) * ih,
        flat = g >= TRUNK && !horn,
        l = (flat ? Math.hypot(gx, gz) : Math.hypot(gx, gy, gz)) || 1e-6;
      const c = this.set(n, E, horn ? HEAD : g, Math.min(best, 0.4), x, y, z, gx / l, flat ? 0 : gy / l, gz / l, horn);
      c.what = o;
      c.shell = null;
      c.bone = horn ? E.e.rig.ix.head : T.bone[at * 4];
      c.ox = x - o.x;
      c.oz = z - o.z;
      if (++n >= 20) break;
    }
    return n;
  }
  // which logs, rails and posts are near enough to look at
  timber(E) {
    const W = this.wood,
      L = this.beams,
      r = E.e.rig,
      x = r.pos.x * E.s,
      z = r.pos.z * E.s,
      R = 2.9 * Math.max(1, E.s);
    L.length = 0;
    if (!W) return 0;
    for (const o of W.logs) if (Math.abs(o.x - x) < o.reach + R && Math.abs(o.z - z) < o.reach + R) L.push(o);
    // whoever is on his way over the fence is not held by it
    if (z < W.z0 - R || z > W.z1 + R || (r.air && (r.jumpY + r.y0 - r.ground(r.pos.x, r.pos.z)) * E.s > 0.4)) return L.length;
    for (const o of W.bars) if (!o.of.broken && Math.abs(o.x - x) < o.reach + R && Math.abs(o.z - z) < o.reach + R) L.push(o);
    for (const o of W.posts) if (Math.abs(o.x - x) < R && Math.abs(o.z - z) < R) L.push(o);
    return L.length;
  }
  // its parts one after the other, the antlers last; ask(points, at, margin, part) says how deep one point is in
  probe(E, n, o, x0, x1, y0, y1, z0, z1, legs, ask) {
    const F = E.form,
      box = F.box,
      T = F.hull.touch;
    for (let g = 0; g <= GROUPS; g++) {
      const horn = g === GROUPS,
        k = g * 6;
      if (horn) {
        const h = F.hb;
        if (!F.horn || h[0] - h[3] > x1 || h[0] + h[3] < x0 || h[2] - h[3] > z1 || h[2] + h[3] < z0 || h[1] - h[3] > y1 || h[1] + h[3] < y0) continue;
      } else if ((g >= TRUNK && !legs) || box[k] > x1 || box[k + 3] < x0 || box[k + 1] > y1 || box[k + 4] < y0 || box[k + 2] > z1 || box[k + 5] < z0) continue;
      const p = horn ? F.tips() : F.points(g),
        B = horn && F.horn.ball,
        m = HAIR[g];
      let best = SLOP,
        at = -1;
      for (let i = horn ? 0 : T.first[g], e = horn ? F.horn.n : T.first[g + 1]; i < e; i++) {
        const x = p[i * 3],
          y = p[i * 3 + 1],
          z = p[i * 3 + 2];
        if (x < x0 || x > x1 || y < y0 || y > y1 || z < z0 || z > z1) continue;
        const d = ask(o, x, y, z, horn ? B[i * 4 + 3] * E.s : m, g >= TRUNK && !horn, g < TRUNK && !horn);
        if (d > best) (best = d), (at = i);
      }
      if (at < 0) continue;
      const x = p[at * 3],
        y = p[at * 3 + 1],
        z = p[at * 3 + 2];
      ask(o, x, y, z, horn ? B[at * 4 + 3] * E.s : m, g >= TRUNK && !horn, g < TRUNK && !horn); // once more, for its way out
      // a swing may be past the middle of a log within a frame: it goes back out where it came in
      if (horn && o.sec && F.swung) best = Math.max(best, back(o, x, y, z, F.was[at * 3], F.was[at * 3 + 1], F.was[at * 3 + 2]));
      const c = this.set(n, E, horn ? HEAD : g, Math.min(best, 0.4), x, y, z, W3.x, W3.y, W3.z, horn);
      c.what = o;
      c.shell = null;
      c.bone = horn ? E.e.rig.ix.head : T.bone[at * 4];
      c.ox = W3.ox;
      c.oz = W3.oz;
      if (++n >= 20) break;
    }
    return n;
  }
  // a fallen log, as it was drawn: a round section every quarter metre
  trunk(E, o, n) {
    const r = E.e.rig,
      X = r.pos.x * E.s + (E.sx || 0) - o.x,
      Z = r.pos.z * E.s + (E.sz || 0) - o.z;
    // bodies leave to the side they stand on
    W3.side = X * o.k + Z * o.c;
    W3.along = X * o.c - Z * o.k;
    return this.probe(E, n, o, o.x0, o.x1, o.y0, o.y1, o.z0, o.z1, !r.air, inLog);
  }
  rail(E, o, n) {
    const r = E.e.rig;
    W3.side = (r.pos.x * E.s + (E.sx || 0) - o.x) * o.k + (r.pos.z * E.s + (E.sz || 0) - o.z) * o.c < 0 ? -1 : 1;
    const m = this.probe(E, n, o, o.x0, o.x1, o.y0, o.y1, o.z0, o.z1, !r.air, inRail);
    // in full swing or at a run he goes through
    if (m > n && E.me && (r.mode === 'attack' || r.v > 6.5)) {
      o.of.broken = true;
      this.broke.push(o.of);
      this.beams.splice(this.beams.indexOf(o), 1);
      return n;
    }
    return m;
  }
  post(E, o, n) {
    // a neck has a post on one side of it, not on both: it goes out where its middle is
    const F = E.form,
      M = F.F,
      b = F.box;
    let x0 = 0,
      z0 = 0,
      best = 9;
    for (let k = 0; k <= 4; k++) {
      const a = F.neck[Math.min(k, 3)][0] * 12,
        x = k < 4 ? M[a + 3] : b[0] + b[3] - M[a + 3],
        z = k < 4 ? M[a + 11] : b[2] + b[5] - M[a + 11];
      if (k) {
        const ux = x - x0,
          uz = z - z0,
          t = clamp(((o.x - x0) * ux + (o.z - z0) * uz) / (ux * ux + uz * uz || 1), 0, 1),
          px = x0 + ux * t - o.x,
          pz = z0 + uz * t - o.z,
          l = Math.hypot(px, pz);
        if (l < best) {
          best = l;
          W3.nx = px / (l || 1);
          W3.nz = pz / (l || 1);
        }
      }
      x0 = x;
      z0 = z;
    }
    const R = best < 0.4 ? 0.3 : POST + 0.05;
    return this.probe(E, n, o, o.x - R, o.x + R, o.y - 1, o.top + 0.03, o.z - R, o.z + R, !E.e.rig.air, inPost);
  }
  set(n, E, g, d, x, y, z, nx, ny, nz, horn) {
    const c = this.found[n];
    c.A = E;
    c.B = WALL;
    c.g = g;
    c.h = TRUNK;
    c.d = d;
    c.x = x;
    c.y = y;
    c.z = z;
    c.nx = nx;
    c.ny = ny;
    c.nz = nz;
    c.horn = horn;
    c.both = false;
    return c;
  }
}
// How deep a point with a margin of m is in a piece of wood. W3 gets the way out, and the way out for a body, which only goes sideways
const W3 = { x: 0, y: 0, z: 0, ox: 0, oz: 0, side: 1, along: 0, nx: 1, nz: 0 };
function inLog(o, x, y, z, m, flat) {
  const dx = x - o.x,
    dz = z - o.z,
    u = dx * o.c - dz * o.k,
    end = Math.min(u - o.u0, o.u1 - u); // metres from the nearer end
  if (end < -m) return -1;
  const t = clamp((u - o.u0) / o.step, 0, o.n - 0.001),
    i = Math.floor(t),
    f = t - i,
    S = o.sec,
    j = i * 4,
    mid = S[j] + (S[j + 4] - S[j]) * f,
    rw = S[j + 2] + (S[j + 6] - S[j + 2]) * f,
    rh = S[j + 3] + (S[j + 7] - S[j + 3]) * f,
    w = dx * o.k + dz * o.c - mid,
    h = y - S[j + 1] - (S[j + 5] - S[j + 1]) * f,
    a = w / rw,
    b = h / rh,
    q = a * a + b * b,
    tip = u - o.u0 < o.u1 - u ? -1 : 1,
    sd = W3.side - mid < 0 ? -1 : 1,
    past = W3.along > o.u1 + 0.1 || W3.along < o.u0 - 0.1; // it stands before the end, not beside the log
  W3.ox = past ? tip * o.c : sd * o.k;
  W3.oz = past ? -tip * o.k : sd * o.c;
  let d;
  if (flat) {
    if (Math.abs(b) >= 1) return -1;
    const wide = rw * Math.sqrt(1 - b * b) + m;
    d = wide - sd * w;
    if (d <= 0 || sd * w < -wide) return -1;
    // out at the end, if that is nearer
    if (end + m < d) return (W3.x = tip * o.c), (W3.y = 0), (W3.z = -tip * o.k), end + m;
    (W3.x = sd * o.k), (W3.y = 0), (W3.z = sd * o.c);
    return d;
  }
  if (q > 1.8) return -1;
  const e = Math.sqrt(q),
    ga = a / rw,
    gb = b / rh,
    l = Math.hypot(ga, gb) || 1e-6;
  d = ((1 - e) * e) / l + m;
  if (end + m < d) return (W3.x = tip * o.c), (W3.y = 0), (W3.z = -tip * o.k), end + m;
  W3.x = (ga / l) * o.k;
  W3.y = gb / l;
  W3.z = (ga / l) * o.c;
  return d;
}
const at0 = { a: 0, b: 0, rw: 1, rh: 1 };
function across(o, x, y, z) {
  const dx = x - o.x,
    dz = z - o.z,
    t = clamp((dx * o.c - dz * o.k - o.u0) / o.step, 0, o.n - 0.001),
    j = Math.floor(t) * 4,
    f = t % 1,
    S = o.sec;
  at0.rw = S[j + 2] + (S[j + 6] - S[j + 2]) * f;
  at0.rh = S[j + 3] + (S[j + 7] - S[j + 3]) * f;
  at0.a = (dx * o.k + dz * o.c - S[j] - (S[j + 4] - S[j]) * f) / at0.rw;
  at0.b = (y - S[j + 1] - (S[j + 5] - S[j + 1]) * f) / at0.rh;
  return at0;
}
// how far back to where a point was a frame ago, if it was outside then
function back(o, x, y, z, px, py, pz) {
  const { a: u, b: v } = across(o, px, py, pz),
    q = Math.hypot(u, v),
    { a, b, rw, rh } = across(o, x, y, z);
  if (q < 1 || q > 6 || a * a + b * b > 1) return 0;
  const na = u / q,
    nb = v / q,
    p = a * na + b * nb,
    t = Math.sqrt(Math.max(0, p * p - a * a - b * b + 1)) - p,
    l = Math.hypot(na * rw, nb * rh);
  W3.x = ((na * rw) / l) * o.k;
  W3.y = (nb * rh) / l;
  W3.z = ((na * rw) / l) * o.c;
  return t * l;
}
// The rails are thin: what has got half over one goes on up, what is under it goes back to where the animal stands
function inRail(o, x, y, z, m, flat) {
  const dx = x - o.x,
    dz = z - o.z,
    u = dx * o.c - dz * o.k,
    w = (dx * o.k + dz * o.c) * W3.side,
    R = RAILR + m;
  if (Math.abs(u) > o.half || w > R || w < (flat ? -0.35 : -R)) return -1;
  const g = y - o.y - o.rise * u;
  W3.ox = W3.side * o.k;
  W3.oz = W3.side * o.c;
  for (let i = 0; i < 2; i++) {
    const h = g - RAIL[i];
    if (Math.abs(h) >= R) continue;
    if (flat || h < 0) return (W3.x = W3.ox), (W3.y = 0), (W3.z = W3.oz), Math.sqrt(R * R - h * h) - w;
    const p = Math.max(0, w),
      l = Math.hypot(p, h) || 1e-6;
    if (w < 0) {
      W3.x = W3.z = 0;
      W3.y = 1;
      return Math.sqrt(R * R - w * w) - h;
    }
    W3.x = (p / l) * W3.ox;
    W3.y = h / l;
    W3.z = (p / l) * W3.oz;
    return R - l;
  }
  return -1;
}
function inPost(o, x, y, z, m, flat, neck) {
  const dx = x - o.x,
    dz = z - o.z,
    l = Math.hypot(dx, dz) || 1e-6,
    R = POST + m,
    up = o.top + m - y;
  if (up <= 0) return -1;
  let d = R - l;
  if (neck) {
    const w = Math.abs(dx * W3.nz - dz * W3.nx);
    if (w >= R) return -1;
    d = Math.sqrt(R * R - w * w) - dx * W3.nx - dz * W3.nz;
    W3.x = W3.ox = W3.nx;
    W3.z = W3.oz = W3.nz;
  } else {
    W3.x = W3.ox = dx / l;
    W3.z = W3.oz = dz / l;
  }
  if (d <= 0) return -1;
  W3.y = 0;
  if (flat || up > d) return d;
  W3.x = W3.z = 0;
  W3.y = 1;
  return up;
}
const rank = q => (q.horn && !q.both ? 4 : q.horn ? 3 : (q.head ?? q.g === HEAD) ? 2 : 1) * 10 + q.d;
const NONE = {}; // for a body nobody asks what happened to
// what never moves
const WALL = { e: { rig: { dead: true } }, s: 1, form: null, knot: null };
// how far the contact point goes along its way out when the neck turns by one radian, spread over its joints. axis 0 = sideways, 1 = down
function lever(f, c, axis) {
  const r = f.r,
    s = f.s;
  let sum = 0;
  for (let k = 0; k < 3; k++) {
    const p = r.P[f.neck[k][0]],
      x = c.x - p.x * s,
      y = c.y - p.y * s,
      z = c.z - p.z * s;
    if (axis === 0) sum += SHARE[k] * (z * c.nx - x * c.nz);
    else {
      const ax = Math.cos(r.yaw),
        az = -Math.sin(r.yaw);
      sum += SHARE[k] * (-az * y * c.nx + (az * x - ax * z) * c.ny + ax * y * c.nz);
    }
  }
  return sum;
}
// how deep two round segments are in each other; near gets the point between them and the way from the second to the first
const near = { x: 0, y: 0, z: 0, nx: 0, ny: 0, nz: 0 };
export function between(S, i, T, j) {
  const ax = S[i],
    ay = S[i + 1],
    az = S[i + 2],
    ux = S[i + 4] - ax,
    uy = S[i + 5] - ay,
    uz = S[i + 6] - az,
    bx = T[j],
    by = T[j + 1],
    bz = T[j + 2],
    vx = T[j + 4] - bx,
    vy = T[j + 5] - by,
    vz = T[j + 6] - bz,
    wx = ax - bx,
    wy = ay - by,
    wz = az - bz,
    a = ux * ux + uy * uy + uz * uz,
    e = vx * vx + vy * vy + vz * vz,
    f = vx * wx + vy * wy + vz * wz,
    c = ux * wx + uy * wy + uz * wz,
    b = ux * vx + uy * vy + uz * vz,
    den = a * e - b * b;
  let p = den > 1e-9 ? clamp((b * f - c * e) / den, 0, 1) : 0.5,
    q = (b * p + f) / (e || 1e-9);
  if (q < 0) {
    q = 0;
    p = clamp(-c / (a || 1e-9), 0, 1);
  } else if (q > 1) {
    q = 1;
    p = clamp((b - c) / (a || 1e-9), 0, 1);
  }
  const x = wx + ux * p - vx * q,
    y = wy + uy * p - vy * q,
    z = wz + uz * p - vz * q,
    l2 = x * x + y * y + z * z,
    R = S[i + 3] + (S[i + 7] - S[i + 3]) * p + T[j + 3] + (T[j + 7] - T[j + 3]) * q;
  const l = Math.sqrt(l2) || 1e-6;
  if (l > R) return R - l;
  near.nx = x / l;
  near.ny = y / l;
  near.nz = z / l;
  near.x = bx + vx * q + x * 0.5;
  near.y = by + vy * q + y * 0.5;
  near.z = bz + vz * q + z * 0.5;
  return R - l;
}
export const facing = (a, b) => Math.sin(a.yaw) * Math.sin(b.yaw) + Math.cos(a.yaw) * Math.cos(b.yaw);
