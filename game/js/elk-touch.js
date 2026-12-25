// One animal's muzzle, tongue, cheek or chin on the coat of another. Whoever wants it says so again on every tick; this finds the
// place on the other one's skin in the pose it has right now, brings the head there, keeps the skull out of the other's body and
// lays the tip of the tongue on the hair.
import { Quaternion as Q4, Vector3 as V3 } from 'three';
import { clamp, lerp, ss } from './elk-math.js';
import { Form, HEAD, NECK, TRUNK } from './elk-form.js';
import { LIPS } from './elk-body.js';

const FLESH = (1 << HEAD) | (1 << NECK) | (1 << TRUNK),
  ALL = 127, // the legs too
  CHEEK = [new V3(0.088, -0.12, 0.175), new V3(-0.088, -0.12, 0.175)], // in the frame of the skull, left and right
  CHIN = new V3(0, -0.36, 0.24),
  AHEAD = new V3(0, -0.53, 0.85).normalize(), // where the face points
  BELOW = new V3(0, -0.85, -0.53).normalize(),
  SIDE = [new V3(1, 0, 0), new V3(-1, 0, 0)],
  OUT = new V3(0, -0.7, 0.72).normalize(); // the way the tongue comes out, in the frame of the jaw
// how each part lies on the coat: metres between it and the hair, how far the skull may turn for it (radians), how flat it wants to lie
const HOW = {
  lips: { gap: 0.014, turn: 0.6, flat: 0.7 },
  tongue: { gap: 0.026, turn: 0.8, flat: 0.75, back: 0.045 }, // back: so far the tip is ahead of the lips when it is out
  small: { gap: 0.022, turn: 0.8, flat: 0.75, back: 0.036 }, // the same on a calf: short strokes, the muzzle close to it
  cheek: { gap: 0.002, turn: 0.6, flat: 0.97 },
  chin: { gap: -0.024, turn: 0.35, flat: 0.85 },
  teat: { gap: 0.004, turn: 0, flat: 0 },
};
// Places spread over the skin of the skull that must not go into anybody: which bone, and where on it. The first ones are far apart
// and always asked, the others belong to the nearest of those and only matter when that one is close to something
const feelers = new WeakMap(),
  FIRST = 40,
  MANY = 190;
function feelersOf(form) {
  const h = form.hull;
  if (feelers.has(h)) return feelers.get(h);
  const r = form.r,
    e = form.E.e,
    g = e.K?.parts?.body || e.skin.geometry,
    { position: p, skinIndex: k, skinWeight: w } = g.attributes,
    ok = ['head', 'jaw', 'lipUL', 'lipUR', 'lipD', 'nosL', 'nosR'].map(n => r.ix[n]),
    front = r.rest[r.ix.head].z + 0.22 * form.r.acts.b.size.head,
    all = [],
    out = [];
  for (let i = 0; i < p.count; i += 2) {
    let b = -1,
      m = 0.34;
    for (let a = 0; a < 4; a++)
      if (w.array[i * 4 + a] > m) {
        m = w.array[i * 4 + a];
        b = k.array[i * 4 + a];
      }
    if (!ok.includes(b)) continue;
    const v = new V3(p.array[i * 3], p.array[i * 3 + 1], p.array[i * 3 + 2]);
    all.push({ b, v: v.clone().sub(r.rest[b]), w: v, d: 9, near: 0, of: null, k: v.z > front ? 1.7 : 1 });
  }
  // one after the other, always the one farthest from those it has; closer together at the muzzle
  let next = all[0];
  while (next && out.length < MANY) {
    out.push(next);
    let far = 0,
      n = null;
    for (const q of all) {
      const d = q.w.distanceTo(next.w) * q.k;
      if (d < q.d) {
        q.d = d;
        if (out.length <= FIRST) q.of = next;
      }
      if (q.d > far) {
        far = q.d;
        n = q;
      }
    }
    next = n;
  }
  feelers.set(h, out);
  return out;
}
const rnd = (a, b) => a + (b - a) * Math.random(),
  v1 = new V3(),
  v2 = new V3(),
  v3 = new V3(),
  q1 = new Q4(),
  hit = { x: 0, y: 0, z: 0, d: 0, bone: 0, g: 0 };

export class Touch {
  constructor(acts) {
    this.r = acts.r;
    this.a = acts;
    this.b = acts.b;
    this.who = this.me = null; // records of the two: { e: { rig }, s }
    this.live = this.w = this.k = 0;
    this.part = 'lips';
    this.at = new V3(); // roughly there, in the world
    this.p = new V3(); // there exactly, on the skin, and the way out of it
    this.n = new V3();
    this.along = new V3(); // the way the hair is licked
    this.push = new V3(); // what the skull has to give way
    this.lean = new V3(); // what the skull is turned by, as an axis with a length
    this.found = false;
    this.side = 0;
    this.t = 0;
    this.u = 0; // through one stroke of the tongue
    this.T = 0.72;
    this.left = 5; // strokes before it stops for a moment
    this.pause = 0;
    this.aim = new V3();
    this.goal = new V3(); // where the part should be, in its own measure, and how far off it still was a moment ago
    this.miss = 9;
    this.slip = new V3(); // the neck is not long enough: how far beside the place it was told it settles for
    this.dx = this.lat = this.dy = 0; // and how far the trunk leans over to help, ahead, to the left, and down in front
    this.wx = this.wl = this.wy = 0;
    this.spread = 0; // forelegs apart for it, and which one is ahead
    this.gap = 9; // metres between the part and the hair, after everything
    this.nudge = 0; // how far it draws back before it pushes, metres
    this.moved = 0; // how far the skull had to be put back on this tick
    this.hung = []; // whatever turns with the skull
    const { par, n, ix } = this.r;
    for (let i = ix.head + 1; i < n; i++) if (par[i] === ix.head || this.hung.includes(par[i])) this.hung.push(i);
  }
  // me, who = the records of the two, at = a point in the world near the coat, part = 'lips' | 'tongue' | 'cheek' | 'chin' | 'teat', k = 0..1
  // returns where its nose has to go meanwhile, for whoever steers the neck
  ask(me, who, at, part = 'lips', k = 1) {
    if (this.who !== who) this.found = false;
    if (this.part !== part || !this.w) this.fresh();
    this.me = me;
    this.who = who;
    this.at.set(at.x, at.y, at.z);
    this.part = part;
    this.k = k;
    this.live = 0.08; // seconds it lasts unless it is asked for again
    const a = this.aim.copy(at);
    if (!this.found) return a;
    v1.copy(this.p);
    if (part === 'cheek') v1.addScaledVector(this.along, 0.25).addScaledVector(this.n, 0.1);
    else if (part !== 'chin') v1.addScaledVector(this.n, 0.03);
    return a.lerp(v1, this.w);
  }
  fresh() {
    this.t = this.u = this.side = 0;
    this.left = 4 + ((Math.random() * 4) | 0);
    this.pause = 0.35;
    this.miss = 9;
  }
  // the trunk goes along as far as planted feet let it
  pose(po, dt) {
    if (!this.who) return;
    const k = 1 - Math.exp(-2.2 * dt);
    this.dx += (this.wx * this.w - this.dx) * k;
    this.lat += (this.wl * this.w - this.lat) * k;
    this.dy += (this.wy * this.w - this.dy) * k;
    po.dx += this.dx;
    po.lat += this.lat;
    po.y += this.dy * 0.45;
    po.pitch += this.dy * 1.5;
    if (!this.spread && this.wy < -0.035 && !this.r.mode) this.legs(Math.random() < 0.5 ? 1 : -1);
    else if (this.spread && this.live <= 0) this.legs(0);
  }
  // down to a calf in the grass: one foreleg ahead and one back, as when it feeds
  legs(k) {
    this.spread = k;
    if (k) this.a.stand(-0.02, 0.15 * k + 0.03, 0.02, 0.03 - 0.15 * k);
    else this.a.stand();
  }
  // before the head is carried anywhere
  solve(dt) {
    if (!this.who) return;
    const r = this.r,
      o = this.who.e.rig,
      on = this.live > 0 && !r.dead && !o.dead && (!r.mode || r.mode === 'act');
    this.live -= dt;
    this.t += dt;
    this.w += ((on ? this.k : 0) - this.w) * (1 - Math.exp(-(on ? 3.5 : 7) * dt));
    if (!on && this.w < 0.01) {
      this.who = null;
      this.w = 0;
      this.push.set(0, 0, 0);
      this.lean.set(0, 0, 0);
      this.slip.set(0, 0, 0);
      this.wx = this.wl = this.wy = this.dx = this.lat = this.dy = 0;
      if (this.spread) this.legs(0);
      return;
    }
    const F = (this.F = this.who.form ??= new Form(this.who));
    if (!F.fresh() || !F.ver) F.take();
    const lap = this.part === 'tongue' ? this.licking(dt) : 0;
    this.hair(o);
    // the tongue draws upwards with the hair, a cheek rubs slowly to and fro
    const slide =
      this.part === 'tongue'
        ? lerp(-0.045, 0.05, lap)
        : this.part === 'cheek'
          ? 0.032 * Math.sin(this.t * 2.1) + 0.014 * Math.sin(this.t * 3.7 + 1)
          : 0.008 * Math.sin(this.t * 1.3);
    if (!this.land(slide, dt)) return;
    const s = this.me.s,
      how = HOW[this.part === 'tongue' && this.b.size.head * s * 0.85 > this.who.e.rig.acts.b.size.head * this.who.s ? 'small' : this.part],
      p = this.p,
      n = this.n;
    this.turn(how, dt);
    // where the part should be, in the measure of this animal; the tongue needs room to come out
    const point = this.point();
    v2.copy(p).addScaledVector(n, how.gap * (this.part === 'tongue' && this.pause > 0 ? 0.35 : 1) + this.nudge);
    this.nudge = 0;
    if (this.part === 'tongue') {
      v1.copy(OUT).applyQuaternion(r.Q[r.ix.jaw]);
      v1.addScaledVector(n, -v1.dot(n));
      v2.addScaledVector(v1, -how.back);
    }
    v2.add(this.push).divideScalar(s);
    v1.copy(point).multiplyScalar(this.b.size.head).applyQuaternion(r.Q[r.ix.head]).add(r.P[r.ix.head]);
    const far = v1.distanceTo(v2) * s;
    this.b.reach(v2.x, v2.y, v2.z, this.w * ss(0.75, 0.4, far), 1, 1, 1, point);
    this.goal.copy(v2);
    const f = this.a.f,
      c = r.face?.coat,
      near = this.w * ss(0.16, 0.07, this.miss);
    if (this.part !== 'teat') f.tender = Math.max(f.tender, 0.85 * this.w);
    if (this.part === 'tongue') {
      const u = this.u / 0.62,
        out = this.pause > 0 || u >= 1 ? 0 : Math.sin(Math.PI * u) ** 0.6;
      f.tongue = near * out; // whoever asked for this has no say in the rhythm
      f.lap = lap;
      if (this.pause > 0) f.sniff = Math.max(f.sniff, 0.5 * near);
      if (c) {
        c.x = p.x / s;
        c.y = p.y / s;
        c.z = p.z / s;
        c.nx = n.x;
        c.ny = n.y;
        c.nz = n.z;
        c.k = near;
      }
    } else if (this.part === 'lips') f.sniff = Math.max(f.sniff, 0.55 * near);
  }
  // one stroke after another, no two alike, and now and then the muzzle just lies there. 0..1 = how far up the hair
  licking(dt) {
    if (this.pause > 0) {
      this.pause -= dt;
      return 0;
    }
    this.u += dt / this.T;
    if (this.u >= 1) {
      this.u -= 1;
      this.T = rnd(0.62, 0.86);
      if (--this.left <= 0) {
        this.left = 3 + ((Math.random() * 5) | 0);
        this.pause = rnd(0.5, 1.2);
        this.u = 0;
        this.a.swallow?.();
        return 0;
      }
    }
    return this.u < 0.62 ? this.u / 0.62 : 0.5 + 0.5 * Math.cos((Math.PI * (this.u - 0.62)) / 0.38);
  }
  // along the neck towards the head, and upwards
  hair(o) {
    const { P, ix } = o,
      a = this.along;
    a.copy(P[ix.head]).sub(P[ix.neck1]).normalize().multiplyScalar(0.55);
    a.y += 0.75;
    if (this.part === 'cheek') a.y *= 0.35;
    a.addScaledVector(this.n, -a.dot(this.n));
    if (a.lengthSq() < 0.01) a.set(0, 1, 0);
    a.normalize();
  }
  // from the point it was told to the skin itself
  land(slide, dt) {
    const F = this.F,
      { P, ix } = F.r,
      s = F.s;
    v1.copy(this.at).add(this.slip).addScaledVector(this.along, slide);
    let ok = false;
    for (let i = 0; i < 9; i++) {
      const d = F.depth(v1.x, v1.y, v1.z, FLESH, hit);
      if (d > 8) {
        // too far out to feel anything: a step towards the middle of the neck or of the back, whichever is nearer
        this.middle(v1, v2, P[ix.neck1], P[ix.head], s);
        const a = v2.distanceTo(v1);
        this.middle(v1, v3, P[ix.hips], P[ix.chest], s);
        if (v3.distanceTo(v1) < a) v2.copy(v3);
        v2.sub(v1);
        const l = v2.length();
        if (l < 0.02) break;
        v1.addScaledVector(v2, Math.min(0.06, l) / l);
        continue;
      }
      ok = true;
      v1.x -= hit.x * d;
      v1.y -= hit.y * d;
      v1.z -= hit.z * d;
      if (Math.abs(d) < 0.0015) break;
    }
    if (!ok) return this.found;
    v2.set(hit.x, hit.y, hit.z);
    if (this.found) {
      // the shape is known in cells of an inch: the way out of it is smoothed, the place itself hardly
      this.n.lerp(v2, 1 - Math.exp(-7 * dt)).normalize();
      this.p.lerp(v1, 1 - Math.exp(-28 * dt));
    } else {
      this.n.copy(v2);
      this.p.copy(v1);
      this.found = true;
    }
    return true;
  }
  // the point of the line a-b nearest to v (a, b in the other one's own measure)
  middle(v, out, a, b, s) {
    out.copy(b).sub(a);
    const l = out.lengthSq() || 1,
      u = clamp(((v.x / s - a.x) * out.x + (v.y / s - a.y) * out.y + (v.z / s - a.z) * out.z) / l, 0, 1);
    return out.multiplyScalar(u).add(a).multiplyScalar(s);
  }
  point() {
    if (this.part === 'chin') return CHIN;
    if (this.part !== 'cheek') return LIPS;
    return CHEEK[this.side > 0 ? 0 : 1];
  }
  // the skull turns until the face looks at the coat, or the cheek lies flat on it
  turn(how, dt) {
    const { P, Q, ix } = this.r,
      h = ix.head,
      n = this.n;
    if (this.part === 'cheek') {
      if (!this.side) this.side = v1.copy(SIDE[0]).applyQuaternion(Q[h]).dot(n) < 0 ? 1 : -1;
      v1.copy(SIDE[this.side > 0 ? 0 : 1]);
    } else v1.copy(this.part === 'chin' ? BELOW : this.part === 'tongue' ? OUT : AHEAD);
    v1.applyQuaternion(Q[h]);
    const c = -v1.dot(n); // 1 = straight at it
    v2.copy(v1).cross(n).negate();
    const l = v2.length(),
      a = c < how.flat && l > 1e-3 ? Math.min(how.turn, Math.acos(clamp(c, -1, 1)) - Math.acos(how.flat)) : 0;
    if (l > 1e-3) v2.multiplyScalar((a * this.w) / l);
    this.lean.lerp(v2, 1 - Math.exp(-5 * dt));
    const m = this.lean.length();
    if (m < 0.002) return;
    v1.copy(this.lean).divideScalar(m);
    // the last joint of the neck takes some of it
    const j = ix.neck3;
    if (j != null) {
      Q[j].premultiply(q1.setFromAxisAngle(v1, m * 0.35));
      P[h].copy(this.r.off[h]).applyQuaternion(Q[j]).add(P[j]);
    }
    Q[h].premultiply(q1.setFromAxisAngle(v1, m));
  }
  // After everything of the head is where it goes: does the skull touch where it should not? Then it is put back at once, not a
  // tick later, and the next ticks aim a little further out
  feel(dt) {
    if (!this.who || !this.found) return;
    const { P, Q, ix } = this.r,
      h = ix.head,
      s = this.me.s,
      g = this.push;
    this.skull ??= feelersOf((this.me.form ??= new Form(this.me)));
    this.moved = 0;
    let free = 9;
    for (let it = 0; it < 4; it++) {
      const d = this.deepest();
      if (!it) free = d;
      if (d > -3e-4) break;
      this.give(v2, -d);
      this.moved -= d;
      g.addScaledVector(v2, -d * (1 - Math.exp(-20 * dt)));
    }
    if (free > 0.004) g.multiplyScalar(Math.exp(-0.8 * dt));
    const l = g.length();
    if (l > 0.16) g.multiplyScalar(0.16 / l);
    v1.copy(this.point()).multiplyScalar(this.b.size.head).applyQuaternion(Q[h]).add(P[h]);
    this.miss = v1.distanceTo(this.goal) * s;
    this.stretch(v2.copy(this.goal).sub(v1), dt);
    this.gap = v1.multiplyScalar(s).sub(this.p).dot(this.n);
  }
  // how far the nearest place of the skull is from the coat, less than nought in it; v2 = the way out there
  deepest() {
    const { P, Q } = this.r,
      s = this.me.s,
      T = this.skull,
      mask = this.part === 'teat' ? ALL : FLESH;
    let worst = 9;
    for (let i = 0; i < T.length; i++) {
      const f = T[i];
      if (i >= FIRST && f.of.near > 0.05) continue;
      v1.copy(f.v).applyQuaternion(Q[f.b]).add(P[f.b]).multiplyScalar(s);
      const d = this.F.depth(v1.x, v1.y, v1.z, mask, hit) - 0.002; // it rests on the hair, not on the skin
      f.near = d;
      if (d < worst) {
        worst = d;
        v2.set(hit.x, hit.y, hit.z);
      }
    }
    return worst;
  }
  // the skull is moved m metres along n, the neck goes with it
  give(n, m) {
    const { P, ix } = this.r,
      b = this.b,
      h = P[ix.head];
    v3.copy(h);
    v1.copy(b.lipD);
    b.lipD.copy(n).multiplyScalar(m / this.me.s);
    b.moveHead();
    b.lipD.copy(v1);
    v3.sub(h);
    for (let i = 0; i < this.hung.length; i++) P[this.hung[i]].sub(v3);
  }
  // what is missing (in its own measure) is made up for by the trunk first, then by touching a little nearer
  stretch(e, dt) {
    const r = this.r,
      c = Math.cos(r.yaw),
      n = Math.sin(r.yaw),
      near = this.w * ss(0.5, 0.3, this.miss) * dt;
    this.wx = clamp(this.wx + (e.x * n + e.z * c) * 2.5 * near, -0.05, 0.1);
    this.wl = clamp(this.wl + (e.x * c - e.z * n) * 2.5 * near, -0.06, 0.06);
    this.wy = clamp(this.wy + (e.y - 0.004) * 3 * near, -0.17, 0);
    // along the skin only
    e.addScaledVector(this.n, -e.dot(this.n));
    this.slip.addScaledVector(e, -2.2 * this.me.s * near).multiplyScalar(Math.exp(-0.03 * dt));
    const l = this.slip.length();
    if (l > 0.35) this.slip.multiplyScalar(0.35 / l);
  }
}
