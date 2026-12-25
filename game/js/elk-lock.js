// Two racks of antlers in each other. While they are locked both heads ride on one frame that sits where the antlers cross: whatever one
// bull does to it, the other feels. The necks reach for the frame and the bodies walk after their necks.
import { Quaternion as Q4, Vector3 as V3 } from 'three';
import { between } from './contact.js';
import { D, clamp, lerp, ss, wrap } from './elk-math.js';

const AX = new V3(1, 0, 0),
  AY = new V3(0, 1, 0),
  AZ = new V3(0, 0, 1);
export const CLEAR = 2.15; // heads further apart than this have their antlers to themselves
// ways two racks fit: nose down (degrees), counter-twist, sideways and up offset between the skulls. How close they get is measured
export const SLOTS = [
  { p: 70, r: 20, x: 0.08, y: 0 },
  { p: 70, r: -20, x: -0.08, y: 0 },
  { p: 60, r: 28, x: -0.16, y: 0 },
  { p: 60, r: -28, x: 0.16, y: 0 },
  { p: 60, r: 20, x: 0, y: 0 },
  { p: 60, r: -20, x: 0, y: 0 },
  { p: 70, r: 28, x: 0, y: 0 },
  { p: 70, r: -28, x: 0, y: 0 },
];
const q1 = new Q4(),
  q2 = new Q4(),
  v1 = new V3(),
  v2 = new V3();
const tilt = (p, y, r, o = new Q4()) =>
  o
    .setFromAxisAngle(AY, y)
    .multiply(q1.setFromAxisAngle(AX, p * D))
    .multiply(q1.setFromAxisAngle(AZ, r * D));

// the antlers of one head turned by q and moved by (x, y): segments and the balls round the branches, in the frame of the rack
function rack(horn, s, q, x, y, o) {
  const S = horn.seg,
    P = (o.s ??= new Float32Array(S.length)),
    C = (o.c ??= new Float32Array(horn.branch.length * 4));
  for (let i = 0; i < S.length; i += 4) {
    v1.set(S[i], S[i + 1], S[i + 2])
      .multiplyScalar(s)
      .applyQuaternion(q);
    P[i] = v1.x + x;
    P[i + 1] = v1.y + y;
    P[i + 2] = v1.z;
    P[i + 3] = S[i + 3] * s;
  }
  horn.branch.forEach((b, i) => {
    v1.set(b.x, b.y, b.z).multiplyScalar(s).applyQuaternion(q);
    C[i * 4] = v1.x + x;
    C[i * 4 + 1] = v1.y + y;
    C[i * 4 + 2] = v1.z;
    C[i * 4 + 3] = b.r * s;
  });
  o.b = horn.branch;
  return o;
}
const ra = {},
  rb = {};
// pairs of segments that could meet at any distance: only what lies on one line of sight along the frame. Then how deep they are
const pairs = new Int32Array(24000);
let count = 0;
function sift() {
  const S = ra.s,
    T = rb.s;
  count = 0;
  for (let i = 0; i < ra.b.length; i++)
    for (let j = 0; j < rb.b.length; j++) {
      const x = ra.c[i * 4] - rb.c[j * 4],
        y = ra.c[i * 4 + 1] - rb.c[j * 4 + 1],
        R = ra.c[i * 4 + 3] + rb.c[j * 4 + 3];
      if (x * x + y * y > R * R) continue;
      for (let u = ra.b[i].from; u < ra.b[i].to; u++) {
        const p = u * 8,
          x0 = Math.min(S[p] - S[p + 3], S[p + 4] - S[p + 7]),
          x1 = Math.max(S[p] + S[p + 3], S[p + 4] + S[p + 7]),
          y0 = Math.min(S[p + 1] - S[p + 3], S[p + 5] - S[p + 7]),
          y1 = Math.max(S[p + 1] + S[p + 3], S[p + 5] + S[p + 7]);
        for (let v = rb.b[j].from; v < rb.b[j].to; v++) {
          const q = v * 8;
          if (T[q] - T[q + 3] > x1 && T[q + 4] - T[q + 7] > x1) continue;
          if (T[q] + T[q + 3] < x0 && T[q + 4] + T[q + 7] < x0) continue;
          if (T[q + 1] - T[q + 3] > y1 && T[q + 5] - T[q + 7] > y1) continue;
          if (T[q + 1] + T[q + 3] < y0 && T[q + 5] + T[q + 7] < y0) continue;
          if (count < pairs.length - 1) {
            pairs[count++] = p;
            pairs[count++] = q;
          }
        }
      }
    }
}
// is any of them deeper than e when the skulls are d apart?
function touching(d, e) {
  const S = ra.s,
    T = rb.s;
  for (let i = 0; i < count; i += 2) {
    const p = pairs[i],
      q = pairs[i + 1],
      a0 = Math.min(S[p + 2], S[p + 6]) - 0.035,
      a1 = Math.max(S[p + 2], S[p + 6]) + 0.035;
    if (Math.min(T[q + 2], T[q + 6]) + d > a1 || Math.max(T[q + 2], T[q + 6]) + d < a0) continue;
    for (let k = 0; k < 8; k++) one[k] = T[q + k];
    one[2] += d;
    one[6] += d;
    if (between(S, p, one, 0) > e) {
      // what touched last time touches again: it goes first
      pairs[i] = pairs[0];
      pairs[i + 1] = pairs[1];
      pairs[0] = p;
      pairs[1] = q;
      return true;
    }
  }
  return false;
}
const one = new Float32Array(8);
// slides the racks together until the first branches touch: distance between the skulls
export function fit(slot, A, B, least = 0.56, from = CLEAR) {
  const a = A.form,
    b = B.form;
  rack(a.horn, a.s, tilt(slot.p, 0, slot.r / 2, q2), -slot.x / 2, -slot.y / 2, ra);
  rack(b.horn, b.s, tilt(slot.p, Math.PI, slot.r / 2, q2), slot.x / 2, slot.y / 2, rb);
  sift();
  let d = from;
  while (d > least && !touching(d, 0.004)) d -= 0.05;
  if (d <= least) return least;
  for (let i = 0; i < 5; i++) if (touching(d, 0.004)) d += 0.01;
  return d;
}

// puts the head where it is wanted: the neck turns and rises or sinks to it, what is left over is walked. w = how much, 0..1
export function reach(E, P, Q, w = 1) {
  const F = E.form,
    r = E.e.rig,
    h = r.ix.head,
    s = E.s,
    side = v2.set(Math.cos(r.yaw), 0, -Math.sin(r.yaw));
  // height: the neck alone
  const goal = lerp(r.P[h].y, P.y / s, w);
  for (let i = 0; i < 9; i++) {
    const e = goal - r.P[h].y;
    if (Math.abs(e) < 0.0015) break;
    const n = r.P[F.neck[0][0]],
      fw = (r.P[h].x - n.x) * Math.sin(r.yaw) + (r.P[h].z - n.z) * Math.cos(r.yaw),
      a = clamp(-e / Math.max(0.2, fw), -0.45, 0.45);
    for (let k = 0; k < 3; k++) F.turn(k, q1.setFromAxisAngle(side, a * [0.5, 0.3, 0.2][k]));
  }
  // the skull itself
  q2.copy(r.Q[h]).slerp(Q, w);
  F.turn(3, q2.multiply(q1.copy(r.Q[h]).invert()));
  const x = (P.x - r.P[h].x * s) * w,
    z = (P.z - r.P[h].z * s) * w;
  return { x, z };
}

const skull = (E, o) => o.copy(E.e.rig.P[E.e.rig.ix.head]).multiplyScalar(E.s);
export class Lock {
  // speed = how fast they come at each other
  // prick(a, b) = how deep the antlers are in somebody's skin right now
  constructor(a, b, speed = 3, prick = null) {
    this.prick = prick;
    this.a = a;
    this.b = b;
    this.t = 0; // since they met
    this.state = 'meet'; // then 'locked', then 'part'
    this.done = false;
    this.speed = Math.max(speed, 1.6);
    this.n = (Math.random() * SLOTS.length) | 0;
    this.slot = { ...SLOTS[this.n] };
    this.near = fit(this.slot, a, b, 0.56); // how close the skulls get in this fit
    this.c = new V3(); // where the antlers cross
    this.v = 0; // the whole knot moves this way, from a towards b
    this.spin = 0; // and turns
    this.roll = this.tip = 0;
    this.twist = 0; // both heads turned about the line between them, wanted
    this.h = (0.43 + 0.43 * Math.random() * 0.08) * (a.s + b.s); // of the skulls above the ground
    this.K = new Q4();
    this.pa = new V3();
    this.pb = new V3();
    this.qa = new Q4();
    this.qb = new Q4();
    skull(a, this.pa);
    skull(b, this.pb);
    this.c.copy(this.pa).add(this.pb).multiplyScalar(0.5);
    this.yaw = Math.atan2(this.pb.x - this.pa.x, this.pb.z - this.pa.z);
    this.d = this.d0 = Math.hypot(this.pb.x - this.pa.x, this.pb.z - this.pa.z);
    this.w = 0;
    this.w0 = [0, 0];
    this.slipT = 1.2 + Math.random();
    this.plan = null;
    this.y0 = this.c.y;
    this.ma = { x: 0, z: 0 };
    this.mb = { x: 0, z: 0 };
  }
  // where both heads belong for the frame as it stands
  aim() {
    const { K, c, slot: S, d } = this;
    tilt(0, this.yaw, 0, K);
    K.multiply(q1.setFromAxisAngle(AX, this.tip)).multiply(q1.setFromAxisAngle(AZ, this.roll));
    this.pa
      .set(-S.x / 2, -S.y / 2, -d / 2)
      .applyQuaternion(K)
      .add(c);
    this.pb
      .set(S.x / 2, S.y / 2, d / 2)
      .applyQuaternion(K)
      .add(c);
    this.qa.copy(K).multiply(tilt(S.p, 0, S.r / 2, q2));
    this.qb.copy(K).multiply(tilt(S.p, Math.PI, S.r / 2, q2));
  }
  // the way one of the two has to stand
  line(E) {
    return wrap(this.a === E ? this.yaw : this.yaw + Math.PI);
  }
  // both animals to the frame. Bodies are moved by as much as their necks cannot do
  hold(dt = 1 / 60) {
    this.aim();
    this.one(this.a, this.pa, this.qa, this.ma, dt);
    this.one(this.b, this.pb, this.qb, this.mb, dt);
  }
  one(E, P, Q, m, dt) {
    const r = E.e.rig,
      go = reach(E, P, Q, this.w);
    r.caught = this.w; // its own muscles bring the head down as well
    r.shift(go.x / E.s, go.z / E.s);
    E.form.take();
    // the legs should walk what the body is pulled along by, not slide it
    const k = this.w > 0.99 ? 1 - Math.exp(-10 * dt) : 0,
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw);
    m.x += (go.x / E.s / dt - m.x) * k;
    m.z += (go.z / E.s / dt - m.z) * k;
    if (k) {
      const fw = clamp(go.x * s + go.z * c, -0.05, 0.05) / E.s / dt,
        sd = clamp(go.x * c - go.z * s, -0.05, 0.05) / E.s / dt;
      r.push = clamp((r.push || 0) + fw * k, -3.4, 3.4);
      r.u = clamp(r.u + sd * k, -2.4, 2.4);
    }
  }
  // one step. height(x, z) = the ground. Returns 'hit' in the moment the antlers meet, 'slip' when they jump into another fit, 'free' at the end
  step(dt, height) {
    this.t += dt;
    let out = null;
    const c = this.c,
      dx = Math.sin(this.yaw),
      dz = Math.cos(this.yaw);
    if (this.state === 'meet') {
      // heads go down and into line before the antlers can touch, then they run into each other at full speed
      const { a, b } = this,
        va = Math.max(0, a.e.rig.v * a.s),
        vb = Math.max(0, b.e.rig.v * b.s);
      this.speed = Math.max(1.8, va + vb);
      this.v = va + vb > 1.8 ? (va - vb) / 2 : 0;
      this.w = Math.min(1, this.w + dt * Math.max(7, this.speed / Math.max(0.05, this.d0 - CLEAR - 0.04)));
      this.d -= this.speed * dt;
      if (this.w < 1) this.d = Math.max(this.d, Math.min(this.d0, CLEAR + 0.02));
      if (this.d <= this.near) {
        this.d = this.near;
        this.state = 'locked';
        this.t = 0;
        this.w = 1;
        out = 'hit';
      }
    } else if (this.state === 'locked') {
      this.w = 1;
      if (this.plan) out = this.slip(dt);
      else {
        // a finger's breadth of play, never more
        this.d += (this.near + 0.005 + 0.005 * Math.sin(this.t * 7) - this.d) * (1 - Math.exp(-20 * dt));
        if ((this.slipT -= dt) < 0) this.think();
      }
    } else {
      // apart: the antlers have to be clear of each other before either head may do as it likes
      if (this.d < CLEAR + 0.12) this.d += this.speed * dt;
      else {
        this.w -= dt / 0.16;
        this.d += Math.max(0.6, this.speed * 0.5) * dt;
      }
      if (this.w <= 0) {
        this.w = 0;
        this.done = true;
        return 'free';
      }
    }
    if (this.state === 'part') this.v *= Math.exp(-2 * dt);
    c.x += dx * this.v * dt;
    c.z += dz * this.v * dt;
    // it turns no faster than eight legs can follow: the necks are never wrung
    const lag = Math.sign(this.spin) * wrap(this.yaw - this.a.e.rig.yaw),
      lagB = Math.sign(this.spin) * wrap(this.yaw + Math.PI - this.b.e.rig.yaw);
    this.yaw = wrap(this.yaw + this.spin * dt * (1 - ss(0.06, 0.2, Math.max(lag, lagB))));
    // each skull at its height over its own ground: on a slope one is higher than the other
    const e = this.d / 2 + 0.5,
      ga = height(c.x - dx * e, c.z - dz * e),
      gb = height(c.x + dx * e, c.z + dz * e),
      soft = 1 - Math.exp(-12 * dt),
      y = (ga + gb) / 2 + this.h + (this.lift || 0);
    c.y = lerp(this.y0, y, ss(0, 1, this.state === 'meet' ? this.w : 1));
    if (this.state !== 'meet') this.y0 = c.y;
    this.tip += (clamp(-Math.atan2(gb - ga, 2 * e), -0.3, 0.3) + (this.nod || 0) - this.tip) * (this.t < dt * 2 && this.state === 'meet' ? 1 : soft);
    this.roll += (this.twist - this.roll) * (1 - Math.exp(-7 * dt));
    this.hold(dt);
    // a small rack slips between the beams of a big one and finds the neck behind them: no closer than this, then
    for (let i = 0; this.prick && this.w > 0.9 && this.state !== 'part' && i < 3; i++) {
      const deep = this.prick(this.a, this.b);
      if (deep < 0.003) break;
      this.d += deep * 1.15;
      this.near = Math.max(this.near, this.d);
      if (this.state === 'meet') {
        this.state = 'locked';
        this.t = 0;
        this.w = 1;
        out = 'hit';
      }
      this.hold(dt);
    }
    return out;
  }
  // chooses the next fit and works out, a little every frame, how far the skulls have to give for the antlers to get there
  think() {
    let n = this.n;
    while (n === this.n) n = (Math.random() * SLOTS.length) | 0;
    this.plan = { n, from: { ...this.slot }, to: SLOTS[n], d: [this.near], i: 1, u: 0, T: 0.26 };
  }
  mix(u) {
    const { from: f, to: t } = this.plan;
    return { p: lerp(f.p, t.p, u), r: lerp(f.r, t.r, u), x: lerp(f.x, t.x, u), y: lerp(f.y, t.y, u) };
  }
  slip(dt) {
    const P = this.plan;
    if (P.i <= 6) {
      P.d[P.i] = fit(this.mix(P.i / 6), this.a, this.b, 0.56);
      if (++P.i > 6 && Math.max(...P.d) > 1.15) {
        // these two fits have too much in the way
        this.plan = null;
        this.slipT = 0.3;
      }
      return null;
    }
    P.u = Math.min(1, P.u + dt / P.T);
    // out in the first third, over, and back in with a knock
    const u = clamp((P.u - 0.22) / 0.5, 0, 1),
      k = u * 6,
      i = Math.min(5, Math.floor(k)),
      need = Math.max(P.d[i], P.d[i + 1]),
      top = Math.max(...P.d) + 0.03,
      d = P.u < 0.22 ? lerp(P.d[0], top, ss(0, 0.22, P.u)) : P.u < 0.72 ? top : lerp(top, P.d[6], ((P.u - 0.72) / 0.28) ** 2);
    this.d = Math.max(d, P.u < 0.22 ? 0 : need);
    Object.assign(this.slot, this.mix(ss(0, 1, u)));
    // the eased way runs ahead of the measured one at most by one step
    if (P.u >= 1) {
      this.n = P.n;
      this.near = P.d[6];
      this.d = this.near;
      this.slot = { ...SLOTS[P.n] };
      this.plan = null;
      this.slipT = 0.9 + Math.random() * 2.2;
      return 'slip';
    }
    return null;
  }
  part(speed = 3.6) {
    if (this.state === 'part') return;
    if (this.plan) this.plan = null;
    this.state = 'part';
    this.speed = Math.max(2.6, speed);
    this.t = 0;
  }
}
