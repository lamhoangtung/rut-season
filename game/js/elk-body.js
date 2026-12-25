// The body off its feet: a trunk that can be lowered, tilted and twisted, legs that kneel, fold and stretch out with every
// joint resting on the ground, and a neck that brings the muzzle exactly where it has to be.
// The acts say what they want (go, knee, fold, hoof, reach); pose() hands it to the rig, trunk() bends the back before the legs are
// solved, and settle() makes it exact once everything is known, so nothing slides or sinks, on slopes as well.
//
// It runs for every animal on every tick: plain numbers instead of vectors where it counts, no garbage, and what lies still is
// not worked out again.
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { D, TAU, clamp, lerp, ss, tab, wrap } from './elk-math.js';

const ease = u => u * u * u * (10 + u * (6 * u - 15)), // starts and stops without a jerk
  carry = u => u - u * u * u * (6 + u * (3 * u - 8)); // what is left of the speed it had before
const CH = ['y', 'pitch', 'roll', 'dx', 'lat', 'tuck', 'twist', 'bend', 'cpitch', 'croll', 'lookY', 'lookR', 'line', 'curl', 'neck', 'head'];
// how far the skin of a bull stands off each joint of a leg: elbow or stifle, knee or hock, fetlock, hoof
const FAT = [
  [0.15, 0.055, 0.058, 0.047],
  [0.09, 0.054, 0.06, 0.047],
];
// the edges of the hoof, seen from its joint: tip, sole, heel, back (x on both sides)
const TIPS = [
    [0.03, -0.053, 0.06],
    [0.04, -0.053, 0.0],
    [0.027, -0.047, -0.045],
    [0.034, -0.01, 0.05],
    [0.03, 0.003, -0.035],
  ],
  NT = TIPS.length,
  STEEP = 0.1; // how much more room lying flesh takes for each metre of rise in 0.4 m
// the muzzle in the frame of the skull: tip of the nose, front of the lips, and the chin in the frame of the jaw
export const NOSE = new V3(0, -0.245, 0.465),
  LIPS = new V3(0, -0.288, 0.434),
  CHIN = new V3(0, -0.326, 0.262); // this one from the joint of the jaw
const HEADL = 0.4255, // from the joint of the skull to the upper lip, from the jaw to the lower one, and half the width at the shoulders,
  JAWL = 0.3414, // of the bull these numbers were measured on
  WIDE = 0.165;

const AX = new V3(1, 0, 0),
  AY = new V3(0, 1, 0);
const NECK = new V3(0, 0.62, 0.785).normalize(), // along the neck and along the face, at rest
  FACE = new V3(0, -0.53, 0.85).normalize(),
  TWIST = [0.22, 0.42, 0.68],
  SHARE = [0.7, 0.45, 0.45], // how much of what is missing each joint of the neck makes up for in one go
  CURL = [0.08, 0.55, 0.7]; // the same when it curls round
const q1 = new Q4(),
  q2 = new Q4(),
  v1 = new V3(),
  v2 = new V3(),
  v3 = new V3();
// scratch numbers of the neck: turn of each joint (x, y, z, w), place of the three joints and the skull
const TU = new Float64Array(12),
  PL = new Float64Array(12),
  RISE = new Float64Array(3),
  LONG = new Float64Array(3),
  GO = new Float64Array(5), // handed on without making garbage: where the skull goes, the share of a joint, how far from the root
  SPIN = new Float64Array(4); // and the turn of a joint

// q = q · turn about y, then x, then z (radians)
function turn(q, x, y, z) {
  const s1 = Math.sin(x / 2),
    c1 = Math.cos(x / 2),
    s2 = Math.sin(y / 2),
    c2 = Math.cos(y / 2),
    s3 = Math.sin(z / 2),
    c3 = Math.cos(z / 2),
    ax = s1 * c2 * c3 + c1 * s2 * s3,
    ay = c1 * s2 * c3 - s1 * c2 * s3,
    az = c1 * c2 * s3 - s1 * s2 * c3,
    aw = c1 * c2 * c3 + s1 * s2 * s3,
    { x: bx, y: by, z: bz, w: bw } = q;
  q.set(
    bw * ax + bx * aw + by * az - bz * ay,
    bw * ay - bx * az + by * aw + bz * ax,
    bw * az + bx * ay - by * ax + bz * aw,
    bw * aw - bx * ax - by * ay - bz * az,
  );
}
// where a joint is: hung from its parent
function hang(r, i) {
  const q = r.par[i];
  r.P[i].copy(r.off[i]).applyQuaternion(r.Q[q]).add(r.P[q]);
}

// The ground round a spot, taken for a plane. Asking the land for its height is dear, and within a step it hardly bends:
// it is looked up again only when the spot has moved on
class Patch {
  constructor() {
    this.x = this.z = 1e9;
    this.y = this.gx = this.gz = 0;
  }
  look(g, p, far) {
    if (Math.abs(p.x - this.x) + Math.abs(p.z - this.z) < far) return;
    const e = 0.12;
    this.x = p.x;
    this.z = p.z;
    this.gx = (g(p.x + e, p.z) - g(p.x - e, p.z)) / (2 * e);
    this.gz = (g(p.x, p.z + e) - g(p.x, p.z - e)) / (2 * e);
    this.y = g(p.x, p.z);
  }
  at(x, z) {
    return this.y + (x - this.x) * this.gx + (z - this.z) * this.gz;
  }
}

// a critically damped spring: the same motion at 30 or 120 pictures a second
export class Spring {
  constructor() {
    this.x = this.v = 0.0001;
  }
  follow(to, w, dt) {
    const x = this.x - to,
      e = Math.exp(-w * dt),
      t = (this.v + w * x) * dt;
    this.v = (this.v - w * t) * e;
    return (this.x = to + (x + t) * e);
  }
}
// a value that moves: by itself to a goal within a set time, or after a target that somebody keeps changing
class Channel {
  constructor() {
    this.v = this.vel = this.from = this.to = this.sp = 0;
    this.u = 1;
    this.T = 0.3;
    this.w = 16;
  }
  // a target that keeps moving, followed by the spring
  aim(to, w) {
    this.to = to;
    this.u = 1;
    this.w = w;
  }
  track(u) {
    return this.from + (this.to - this.from) * ease(u) + this.sp * this.T * carry(u);
  }
  step(dt) {
    if (this.u < 1) this.u = Math.min(1, this.u + dt / this.T);
    else if (this.v === this.to && this.vel === 0) return;
    const goal = this.u < 1 ? this.track(this.u) : this.to,
      w = this.w,
      x = this.v - goal,
      e = Math.exp(-w * dt),
      t = (this.vel + w * x) * dt;
    this.vel = (this.vel - w * t) * e;
    this.v = goal + (x + t) * e;
    if (this.u >= 1 && Math.abs(this.v - this.to) < 1e-6 && Math.abs(this.vel) < 1e-5) {
      this.v = this.to;
      this.vel = 0;
    }
  }
}

// ---------------------------------------------------------------- one leg
class Leg {
  constructor(body, L, i) {
    const r = (this.r = body.r);
    this.b = body;
    this.L = L;
    this.i = i;
    this.kind = null; // null: the gait has it. hoof: on its hoof. knee: on its knee. pose: folded or stretched out
    this.u = 1;
    this.T = 0.3;
    this.w = this.w0 = 0;
    this.a = new Float64Array(5);
    this.a0 = new Float64Array(5);
    this.a1 = new Float64Array(5);
    this.z = new Float64Array(5); // angles of the last tick
    this.last = false;
    this.sit = new Float64Array(4);
    this.ab = this.ab0 = this.ab1 = 0;
    this.out = this.out1 = 0; // the whole leg turned outwards at the hip, on top of that
    this.arm = 0; // how far the muscle above it goes along with the upper arm
    this.P0 = new V3();
    this.K = new V3();
    this.toe = new V3();
    this.h0 = 0; // how high the hoof was above the ground when it set out
    this.sl = 0; // slope where it is going to stand, and for which heading
    this.slY = 9;
    this.lift = 0;
    this.dig = 0;
    this.fk = { w: 0, a: [0, 0, 0, 0, 0], ab: 0 };
    this.hold = { x: 0.5, y: 0.5, z: 0.5, beta: 0.5, past: 0.5, sw: 0.5, rate: 1e5 };
    this.b0 = this.c0 = this.s0 = 0;
    this.tb = this.tp = 0;
    this.flex = 0;
    this.slip = false;
    this.toed = 0; // the hoof was planted before the animal turned: so far it still points another way
    this.down = false;
    this.over = 0;
    this.g = new Patch();
    const j = L.j,
      s = body.size;
    this.par = r.par[L.front ? L.scap : j[0]];
    this.fat = Float64Array.from(FAT[L.front ? 1 : 0], (f, k) => f * (k ? s.leg : s.wide));
    this.ox = Float64Array.from([1, 2, 3, 4], k => r.off[j[k]].x);
    this.oy = Float64Array.from([1, 2, 3, 4], k => r.off[j[k]].y);
    this.oz = Float64Array.from([1, 2, 3, 4], k => r.off[j[k]].z);
    // muscle that hangs on the upper arm
    this.flesh = L.front ? (r.ix[L.side > 0 ? 'triL' : 'triR'] ?? -1) : -1;
    this.f = new Float64Array(9); // axes of the plane it folds in
    this.p = new Float64Array(3);
    this.m = new Float64Array(3); // how steeply each of those axes climbs away from the ground
    this.res = this.bump = this.deep = this.gp = this.ex = this.ey = this.ez = 0.001; // handed from one step of the solution to the next
    this.was = new Float64Array(8); // trunk at the last full solution
    this.sum = 0;
    this.still = false;
  }
  // read the leg as it stands right now, so that whatever comes next starts from there
  snap(kind, T) {
    const r = this.r,
      L = this.L,
      j = L.j,
      inv = q1.copy(r.Q[this.par]).invert(),
      ix = inv.x,
      iy = inv.y,
      iz = inv.z,
      iw = inv.w;
    for (let k = 0; k < 5; k++) {
      // seen from the trunk; tipped sideways by what the upper bone is
      const q = r.Q[j[k]],
        x = iw * q.x + ix * q.w + iy * q.z - iz * q.y,
        y = iw * q.y - ix * q.z + iy * q.w + iz * q.x,
        z = iw * q.z + ix * q.y - iy * q.x + iz * q.w,
        w = iw * q.w - ix * q.x - iy * q.y - iz * q.z;
      if (!k) {
        this.ab0 = 2 * Math.atan2(z, w);
        if (Math.abs(this.ab0) > 1.6) this.ab0 -= Math.sign(this.ab0) * TAU;
      }
      const s = Math.sin(-this.ab0 / 2),
        c = Math.cos(-this.ab0 / 2);
      let a = wrap(2 * Math.atan2(c * x - s * y, c * w - s * z));
      if (k > 1 && a < -1.9) a += TAU; // hooves fold backwards past upside down, never forwards
      this.a0[k] = this.a[k] = this.w < 0.02 ? a : this.z[k];
    }
    if (this.w < 0.02) this.last = false;
    else this.ab0 = this.ab;
    this.ab = this.ab0;
    this.toed = wrap(L.yaw - r.yaw);
    this.w0 = this.w;
    this.s0 = L.sw || 0;
    this.where();
    this.P0.copy(kind === 'knee' ? r.P[j[2]] : this.toe);
    this.h0 = this.P0.y - r.ground(this.P0.x, this.P0.z);
    this.b0 = L.beta - (L.sl || 0);
    this.c0 = L.past - (L.sl || 0) * 0.6;
    this.kind = kind;
    this.u = 0;
    this.T = Math.max(0.05, T);
    this.still = false;
    this.g.x = 1e9;
    this.keepHold();
  }
  where() {
    const L = this.L,
      r = this.r;
    return this.toe.copy(L.h2t).applyQuaternion(r.Q[L.j[4]]).negate().add(r.P[L.j[4]]);
  }
  // the hoof goes to a spot in the frame of the body (or stays where it is) and carries weight there
  hoof(x, z, T = 0.4, lift = 0.09) {
    this.snap('hoof', T);
    const r = this.r;
    if (x == null) this.K.copy(this.toe);
    else r.toWorld(v1.set(x, 0, z), this.K);
    r.keep?.(this.K);
    this.K.y = r.ground(this.K.x, this.K.z);
    this.lift = lift;
    this.down = false;
    this.slY = 9;
  }
  // the knee goes to the ground at a spot in the frame of the body
  knee(x, z, T = 0.45, lift = 0.02) {
    this.snap('knee', T);
    const r = this.r;
    if (x == null) this.K.copy(r.P[this.L.j[2]]);
    else r.toWorld(v1.set(x, 0, z), this.K);
    this.K.y = r.ground(this.K.x, this.K.z) + this.fat[1];
    this.lift = lift;
    this.down = false;
    this.out1 = -16 * D * this.L.side; // the foot lies beside the chest that comes down on it, not under it
  }
  // the hoof leaves the ground for a point that the act keeps moving (K, world); tb, tp = pitch of hoof and pastern
  air(T = 0.35) {
    this.snap('air', T);
    this.K.copy(this.toe);
    this.tb = this.tp = 0;
  }
  // angles in the frame of the trunk, degrees; sit[k] = 1 lays the end of bone k on the ground
  pose(a, ab, T = 0.6, sit = null, out = 0) {
    this.flex = !sit && !this.L.front && this.w < 0.5 ? 1 : 0; // it was standing: hock and stifle fold on the way
    this.slip = sit && this.w < 0.5 && a[2] < 0; // it was standing and slides away ahead: the hoof goes first
    this.snap('pose', T);
    for (let k = 0; k < 5; k++) this.a1[k] = a[k] * D;
    this.ab1 = ab * D;
    this.out1 = out * D;
    for (let k = 0; k < 4; k++) this.sit[k] = sit ? sit[k] : 0;
  }
  // back to the gait. A hoof that already stands simply stays where it is
  free() {
    if (!this.kind) return;
    const L = this.L;
    if (this.kind === 'hoof' && this.u >= 1 && this.w < 0.02) {
      L.swing = false;
      L.was = false;
      L.s = 0;
      L.K = 0; // the knee stands as straight as it was led, not as bent as when it was last carried
      L.step = 0;
      L.landT = this.r.time;
    }
    if (this.w < 0.02 && (this.kind === 'air' || this.u < 1)) {
      // the hoof is in the air: the gait begins a step from the ground, the leg gets there from the angles it has now
      this.w = 0;
      this.snap('air', 1);
      if (this.h0 > 0.015) this.w = 1;
    }
    // what is left of the pose fades from where the leg is now
    for (let k = 0; k < 5; k++) this.a0[k] = this.a[k];
    this.ab0 = this.ab;
    L.hold = null;
    L.own = false;
    if (this.w < 0.02) this.drop();
    this.kind = null;
    this.u = 1;
    this.still = false;
  }
  // a fall or a fight may have put its own angles on this leg: those are not ours to touch
  drop() {
    this.L.own = false;
    if (this.L.fk === this.fk) this.L.fk = null;
  }
  keepHold() {
    // the gait leaves the leg alone and knows where the hoof is
    const r = this.r,
      L = this.L,
      H = this.hold,
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw),
      x = this.toe.x - r.pos.x,
      z = this.toe.z - r.pos.z;
    this.g.look(r.ground, this.toe, 0.09);
    H.x = x * c - z * s;
    H.z = x * s + z * c;
    H.y = this.toe.y - this.g.at(this.toe.x, this.toe.z);
    H.beta = L.beta;
    H.past = L.past;
    H.sw = this.s0;
    L.hold = H;
  }
  // before the rig solves: where the hoof goes this tick
  step(dt) {
    const L = this.L;
    if (!this.kind) {
      // let go in mid air: the folded pose melts into the step that brings the hoof home
      if (this.w > 0) {
        this.w = Math.max(0, this.w - dt / 0.22);
        if (!L.fk) L.fk = this.fk;
        this.fk.w = 0;
        L.own = false;
        if (this.w <= 0) this.drop();
      }
      return;
    }
    this.u = Math.min(1, this.u + dt / this.T);
    this.toed *= Math.exp(-9 * dt);
    if (this.kind === 'hoof') this.toHoof(dt);
    else if (this.kind === 'air') this.toAir(dt);
    else this.w = lerp(this.w0, 1, ss(0, 0.3, this.u)); // it starts from the pose the leg is in, so this can be quick
    L.hold = this.hold;
    L.fk = this.fk;
    this.fk.w = 0; // the rig solves the leg on its hoof, settle() lays the rest over it
    L.own = this.w >= 1; // or need not solve it at all
  }
  toHoof(dt) {
    const L = this.L,
      r = this.r,
      H = this.hold,
      u = this.u,
      yaw = r.yaw,
      c = Math.cos(yaw),
      s = Math.sin(yaw),
      e = ease(u),
      px = lerp(this.P0.x, this.K.x, e) - r.pos.x,
      pz = lerp(this.P0.z, this.K.z, e) - r.pos.z;
    if (Math.abs(yaw - this.slY) > 0.02) {
      const g = r.ground,
        k = 0.1,
        { x, z } = this.K;
      this.slY = yaw;
      this.sl = Math.atan((g(x + s * k, z + c * k) - g(x - s * k, z - c * k)) / (2 * k));
    }
    const tilt = (L.sl || 0) * Math.exp(-25 * dt), // the rig lays hooves along the slope, and stops doing so little by little
      up = u < 1 ? Math.sin(Math.PI * Math.min(1, u * 1.02)) ** 1.3 : 0,
      far = up * Math.min(1, this.lift * 7),
      sl = this.sl * ss(0.6, 1, u),
      k = ss(0.1, 0.9, u);
    this.w = this.w0 * (1 - ss(0, 0.62, u));
    H.x = px * c - pz * s + (this.w0 > 0.5 ? 0.115 * L.side * up : 0); // round the trunk, not through it
    H.z = px * s + pz * c;
    H.y = Math.max(0, this.h0 * (1 - e)) + this.lift * up + this.dig;
    H.beta = this.b0 * (1 - k) + far * 0.75 - sl + tilt;
    H.past = lerp(this.c0, L.front ? -0.04 : 0, k) + far * 0.7 - (sl - tilt) * 0.6;
    H.sw = u < 1 ? Math.max(Math.sin(Math.PI * u) ** 0.8, this.s0 * (1 - ss(0, 0.8, u))) : 0;
    if (u >= 1 && !this.down) {
      this.down = true;
      if (this.lift > 0.03) r.emit('step', { x: this.K.x, y: this.K.y, z: this.K.z, front: L.front, side: L.side, force: 0.3 });
    }
  }
  toAir(dt) {
    const L = this.L,
      r = this.r,
      H = this.hold,
      e = ease(this.u),
      tilt = (L.sl || 0) * Math.exp(-25 * dt),
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw);
    v1.copy(this.P0).lerp(this.K, e);
    this.g.look(r.ground, v1, 0.12);
    const x = v1.x - r.pos.x,
      z = v1.z - r.pos.z;
    this.w = this.w0 * (1 - ss(0, 0.5, this.u));
    H.x = x * c - z * s;
    H.z = x * s + z * c;
    H.y = Math.max(0, v1.y - this.g.at(v1.x, v1.z));
    H.beta = lerp(this.b0, this.tb, e) + tilt;
    H.past = lerp(this.c0, this.tp, e) + tilt * 0.6;
    H.sw = lerp(this.s0, 1, e);
  }

  // ---- after the trunk is known: exact joint angles, nothing below ground
  settle(dt) {
    if (this.w <= 0.001) {
      this.last = false;
      if ((this.out || this.arm) && this.r.dead) this.unturn(dt);
      else this.out = this.arm = 0;
      this.dig *= Math.exp(-14 * dt);
      return;
    }
    this.blade();
    // on its way from under the chest to its hoof it stays turned out until it is past
    if (this.kind !== 'hoof' || this.w < 0.4) {
      // turned this way the foot is outside as long as it is behind the knee, and inside as soon as it is ahead of it.
      // Further out still while it swings past
      const past = this.kind === 'pose' && this.L.front && this.a[2] > 40 * D && this.a1[2] < 40 * D,
        to = past ? -34 * D * this.L.side : this.kind === 'pose' || this.kind === 'knee' ? this.out1 : 0;
      this.out += (to - this.out) * (1 - Math.exp(-8 * dt));
    }
    if (this.resting()) {
      this.frame();
      this.write();
      return;
    }
    if (this.kind === 'knee') this.kneeling();
    else if (this.kind === 'pose') this.folding();
    else {
      this.over = 0;
      for (let k = 0; k < 5; k++) this.a[k] = this.a0[k];
    }
    this.frame();
    this.ground();
    // no bone whips round, whatever the ground asks for
    const { a, z } = this,
      most = 19 * dt;
    for (let k = 0; k < 5; k++) {
      const d = wrap(a[k] - z[k]);
      if (this.last && Math.abs(d) > most) a[k] = z[k] + Math.sign(d) * most;
      z[k] = a[k];
    }
    this.last = true;
    this.write();
    this.after(dt);
  }
  // lying still: the trunk is where it was when all this was last worked out
  resting() {
    const T = this.was,
      p = this.r.P[this.par],
      q = this.r.Q[this.par],
      a = this.a1;
    if (this.kind !== 'pose' || this.u < 1 || this.w < 1 || Math.abs(this.out - this.out1) > 1e-4) return (this.still = false);
    const sum = a[0] + 2 * a[1] + 3 * a[2] + 5 * a[3] + 7 * a[4];
    if (
      this.still &&
      sum === this.sum &&
      Math.abs(p.y - T[1]) < 3e-4 &&
      Math.abs(p.x - T[0]) + Math.abs(p.z - T[2]) < 4e-3 &&
      Math.abs(q.x - T[3]) + Math.abs(q.y - T[4]) + Math.abs(q.z - T[5]) + Math.abs(q.w - T[6]) < 6e-4
    )
      return true;
    this.sum = sum;
    T[0] = p.x;
    T[1] = p.y;
    T[2] = p.z;
    T[3] = q.x;
    T[4] = q.y;
    T[5] = q.z;
    T[6] = q.w;
    // only once it has got there: the last bit is held back by how fast a bone may turn
    this.still = this.last && Math.abs(this.a[0] - this.z[0]) + Math.abs(this.a[1] - this.z[1]) < 1e-9;
    return false;
  }
  // a shoulder blade that no longer carries anything swings less
  blade() {
    const L = this.L,
      { P, Q, off } = this.r,
      j = L.j[0];
    if (L.front) {
      const i = L.scap;
      hang(this.r, i);
      Q[i].copy(Q[this.par]);
      const a = ((L.sc ?? 0) * lerp(1, 0.35, this.w)) / 2,
        { x, y, z, w } = Q[i],
        s = Math.sin(a),
        c = Math.cos(a);
      Q[i].set(x * c + w * s, y * c + z * s, z * c - y * s, w * c - x * s);
      v1.copy(off[j]).applyQuaternion(Q[i]).add(P[i]);
      if (this.w >= 1) P[j].copy(v1);
      else P[j].lerp(v1, this.w);
    } else if (this.w >= 1) hang(this.r, j);
  }
  // two bones from the shoulder to a knee that stays where it is
  kneeling() {
    const { a, a0, ox, oy, oz, u } = this,
      r = this.r,
      e = ease(u),
      K = v1.copy(this.P0).lerp(this.K, e);
    if (this.P0.y - this.K.y > 0.2 && a0[2] < 0.5) K.y = lerp(this.P0.y, this.K.y, ease(clamp((u - 0.28) / 0.72, 0, 1))); // the cannon has to pass under it
    K.y += this.lift * Math.sin(Math.PI * u);
    const v = K.sub(r.P[this.L.j[0]]).applyQuaternion(q1.copy(r.Q[this.par]).invert());
    if (this.out) v.set(v.x * Math.cos(this.out) - v.z * Math.sin(this.out), v.y, v.x * Math.sin(this.out) + v.z * Math.cos(this.out));
    const X = ox[0] + ox[1],
      vy = Math.min(v.y, -0.12), // a knee drawn up as high as the shoulder still swings in the same plane
      ab = wrap(Math.atan2(vy, v.x) + Math.acos(clamp(X / Math.sqrt(v.x * v.x + vy * vy), -1, 1))),
      Y = -v.x * Math.sin(ab) + v.y * Math.cos(ab),
      l1 = Math.sqrt(oy[0] * oy[0] + oz[0] * oz[0]),
      l2 = Math.sqrt(oy[1] * oy[1] + oz[1] * oz[1]),
      d0 = Math.sqrt(Y * Y + v.z * v.z),
      d = clamp(d0, 0.1, l1 + l2 - 0.004);
    this.over = d0 - (l1 + l2 - 0.01);
    let th = Math.atan2(v.z, Y);
    if (th < 0) th += TAU;
    const al = Math.acos(clamp((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1)),
      be = Math.acos(clamp((l2 * l2 + d * d - l1 * l1) / (2 * l2 * d), -1, 1)),
      k = ss(0, 0.5, u);
    this.ab = lerp(this.ab0, ab, k);
    a[0] = a0[0] + wrap(th + al - Math.atan2(oz[0], oy[0]) - a0[0]) * k;
    a[1] = a0[1] + wrap(th - be - Math.atan2(oz[1], oy[1]) - a0[1]) * k;
    // the cannon trails behind on the ground, hoof turned up
    a[2] = lerp(a0[2], 86 * D, ss(0, 0.7, u));
    a[3] = lerp(a0[3], 112 * D, ss(0.06, 0.8, u));
    a[4] = lerp(a0[4], 118 * D, ss(0.06, 0.84, u));
  }
  folding() {
    const { a, a0, a1, u } = this,
      e = ease(u),
      // when the lower leg changes from trailing to pointing ahead (or back) the forearm makes room for it first
      sw = this.L.front && !this.slip && Math.abs(a1[2] - a0[2]) > 0.9,
      up = a1[1] < a0[1],
      foot = ease(Math.min(1, u * (this.flex ? 1.8 : 1.25))), // the foot trails before the leg comes down
      soon = ease(Math.min(1, u * 1.7)),
      late = ease(clamp((u - 0.3) / 0.7, 0, 1));
    this.over = 0;
    // it opens before the foot comes past and closes when it is through
    this.ab = lerp(this.ab0, this.ab1, !sw ? e : Math.abs(this.ab1) > Math.abs(this.ab0) ? soon : late);
    for (let k = 0; k < 5; k++) a[k] = lerp(a0[k], a1[k], this.slip && k > 1 ? soon : !sw ? (k > 2 ? foot : e) : !up ? e : k < 2 ? soon : late);
    if (this.flex && u < 1) {
      const b = Math.sin(Math.PI * u) ** 0.7;
      a[0] -= 17 * D * b;
      a[1] += 38 * D * b;
      a[2] += 19 * D * b;
    }
  }
  // the plane the leg folds in: the trunk, turned outwards, tipped sideways
  // killed with its leg turned out: the fall knows nothing of that turn, so it goes away on top of it
  unturn(dt) {
    const { P, Q, off } = this.r,
      j = this.L.j,
      b = Q[this.par];
    this.out *= Math.exp(-5 * dt);
    if (Math.abs(this.out) < 0.002) this.out = 0;
    q1.copy(b)
      .multiply(q2.set(0, Math.sin(this.out / 2), 0, Math.cos(this.out / 2)))
      .multiply(q2.copy(b).invert());
    for (let k = 0; k < 5; k++) {
      Q[j[k]].premultiply(q1);
      if (k)
        P[j[k]]
          .copy(off[j[k]])
          .applyQuaternion(Q[j[k - 1]])
          .add(P[j[k - 1]]);
    }
    this.muscle(this.arm < 0.002 ? 0 : this.arm * Math.exp(-5 * dt));
  }
  // the muscle belongs to the shoulder blade on a standing leg and goes along with the upper arm on a folded one
  muscle(k) {
    this.arm = k;
    if (this.flesh < 0) return;
    const { Q } = this.r;
    Q[this.flesh].copy(Q[this.L.scap]).slerp(Q[this.L.j[0]], k);
    hang(this.r, this.flesh);
  }
  frame() {
    const f = this.f,
      b = this.r.Q[this.par],
      so = Math.sin(this.out / 2),
      co = Math.cos(this.out / 2),
      sa = Math.sin(this.ab / 2),
      ca = Math.cos(this.ab / 2),
      ax = so * sa,
      ay = so * ca,
      az = co * sa,
      aw = co * ca,
      x = b.w * ax + b.x * aw + b.y * az - b.z * ay,
      y = b.w * ay - b.x * az + b.y * aw + b.z * ax,
      z = b.w * az + b.x * ay - b.y * ax + b.z * aw,
      w = b.w * aw - b.x * ax - b.y * ay - b.z * az;
    q1.set(x, y, z, w);
    f[0] = 1 - 2 * (y * y + z * z);
    f[1] = 2 * (x * y + z * w);
    f[2] = 2 * (x * z - y * w);
    f[3] = 2 * (x * y - z * w);
    f[4] = 1 - 2 * (x * x + z * z);
    f[5] = 2 * (y * z + x * w);
    f[6] = 2 * (x * z + y * w);
    f[7] = 2 * (y * z - x * w);
    f[8] = 1 - 2 * (x * x + y * y);
  }
  // A joint may not be lower than the skin round it allows; one that sits is laid right onto the ground
  ground() {
    const { a, p, f, m, g, fat, sit } = this,
      r = this.r,
      A = r.P[this.L.j[0]],
      sits = this.kind === 'pose' ? ease(this.u) : 0;
    p[0] = A.x;
    p[1] = A.y;
    p[2] = A.z;
    g.look(r.ground, A, 0.06);
    m[0] = f[1] - g.gx * f[0] - g.gz * f[2];
    m[1] = f[4] - g.gx * f[3] - g.gz * f[5];
    m[2] = f[7] - g.gx * f[6] - g.gz * f[8];
    this.gp = g.y; // height of the ground under p
    for (let k = 0; k < 4; k++) {
      const s = sits * sit[k];
      if (k < 3) {
        this.deep = k ? fat[k] : fat[0] + 0.09 * Math.hypot(g.gx, g.gz);
        // the fetlock stays high until the foot has swung round behind it
        if (k === 2 && this.kind === 'knee' && this.last)
          this.deep = Math.max(fat[2], 0.04 + this.oz[3] * Math.sin(this.z[3]) - this.oy[3] * Math.cos(this.z[3]));
      } else {
        // as thick as the hoof is, the way it lies now and the way it will
        this.under(a[4]);
        let d = this.res;
        if (this.last) {
          this.under(this.z[4]);
          d = Math.min(d, this.res);
        }
        this.deep = clamp(0.005 - d, 0.045, 0.078);
      }
      if (s > 0) {
        this.lay(k, true);
        a[k] = lerp(a[k], this.res, s);
      }
      if (s < 1) {
        this.lay(k, false);
        a[k] = this.res;
      }
      this.end(k, a[k]);
      this.gp += (this.ex - p[0]) * g.gx + (this.ez - p[2]) * g.gz + this.bump;
      p[0] = this.ex;
      p[1] = this.ey;
      p[2] = this.ez;
    }
    this.level();
  }
  // where bone k ends if it has this pitch
  end(k, a) {
    const { f, p } = this,
      c = Math.cos(a),
      s = Math.sin(a),
      X = this.ox[k],
      Y = this.oy[k] * c - this.oz[k] * s,
      Z = this.oy[k] * s + this.oz[k] * c;
    this.ex = p[0] + f[0] * X + f[3] * Y + f[6] * Z;
    this.ey = p[1] + f[1] * X + f[4] * Y + f[7] * Z;
    this.ez = p[2] + f[2] * X + f[5] * Y + f[8] * Z;
  }
  // Pitch that lays the far end of bone k on the ground (force), or keeps it from going in. The ground is taken as the plane
  // under the leg, so the height of that end is one sine of the pitch and the answer nearest to the wanted one is exact.
  // Puts the answer in res, and how much higher the ground is there than that plane in bump
  lay(k, force) {
    const { m, p, g } = this,
      want = this.a[k],
      Y = this.oy[k],
      Z = this.oz[k],
      A = m[1] * Y + m[2] * Z,
      B = m[2] * Y - m[1] * Z,
      C = p[1] - this.gp + m[0] * this.ox[k],
      h = C + A * Math.cos(want) + B * Math.sin(want),
      fat = this.deep;
    this.res = want;
    this.bump = 0;
    if (!force && h > fat + 0.1) return; // well clear of it
    const R = Math.sqrt(A * A + B * B),
      f = Math.atan2(B, A);
    for (let it = 0; it < 2; it++) {
      if (it || force || h < fat) {
        const q = Math.acos(clamp((fat + this.bump - C) / R, -1, 1)),
          i = want + wrap(f + q - want),
          n = want + wrap(f - q - want);
        this.res = Math.abs(i - want) < Math.abs(n - want) ? i : n;
      }
      if (it) return;
      // uneven ground: once more with what the plane missed
      this.end(k, this.res);
      const y = this.r.ground(this.ex, this.ez);
      this.bump = clamp(y - this.gp - g.gx * (this.ex - p[0]) - g.gz * (this.ez - p[2]), -0.1, 0.1);
      if (Math.abs(this.bump) < 0.002 || (!force && this.ey - y > fat - 0.002)) return;
    }
  }
  // how far the hoof reaches below its joint (negative) at this pitch, on the slope it is over
  under(a) {
    const m = this.m,
      c = Math.cos(a),
      s = Math.sin(a),
      ky = m[1] * c + m[2] * s,
      kz = m[2] * c - m[1] * s,
      kx = Math.abs(m[0]);
    let d = 9;
    for (let i = 0; i < NT; i++) {
      const T = TIPS[i];
      d = Math.min(d, T[1] * ky + T[2] * kz - T[0] * kx);
    }
    this.res = d;
  }
  // the hoof itself: whichever edge would dig in turns it, by as little as will do
  level() {
    const { a, p } = this,
      h = p[1] - this.gp - 0.004;
    this.under(a[4]);
    if (h + this.res >= 0) return;
    const w0 = a[4];
    let best = -9;
    for (let k = 0; k < 15; k++) {
      const way = k & 1 ? 0.1 : -0.1;
      let q = w0 + ((k + 1) >> 1) * way;
      this.under(q);
      const m = Math.min(0, h + this.res);
      if (m <= best + 0.001) continue;
      best = m;
      if (m === 0 && k > 0) {
        // and no further than needed, or it would quiver from one tick to the next
        let bad = q - way;
        for (let i = 0; i < 5; i++) {
          const c = (q + bad) / 2;
          this.under(c);
          if (h + this.res < 0) bad = c;
          else q = c;
        }
      }
      a[4] = q;
      if (m === 0) break;
    }
  }
  // the five bones, laid over what the rig has solved
  write() {
    const { P, Q, off } = this.r,
      { x, y, z, w } = q1,
      j = this.L.j,
      a = this.a,
      k1 = this.w,
      fk = this.fk;
    for (let k = 0; k < 5; k++) {
      const s = Math.sin(a[k] / 2),
        c = Math.cos(a[k] / 2),
        q = Q[j[k]],
        X = x * c + w * s,
        Y = y * c + z * s,
        Z = z * c - y * s,
        W = w * c - x * s;
      if (k1 >= 1) q.set(X, Y, Z, W);
      else {
        // straight from one to the other, the short way round
        const t = q.x * X + q.y * Y + q.z * Z + q.w * W < 0 ? -k1 : k1,
          o = 1 - k1;
        q.set(q.x * o + X * t, q.y * o + Y * t, q.z * o + Z * t, q.w * o + W * t).normalize();
      }
      fk.a[k] = a[k];
    }
    for (let k = 1; k < 5; k++)
      P[j[k]]
        .copy(off[j[k]])
        .applyQuaternion(Q[j[k - 1]])
        .add(P[j[k - 1]]);
    fk.w = k1;
    fk.ab = this.ab;
    this.muscle(k1);
  }
  after(dt) {
    const L = this.L,
      Q = this.r.Q,
      j = L.j;
    if (this.kind === 'hoof' || this.kind === 'air' || !this.kind) {
      // half folded, half on its way: if an edge of the hoof scrapes the ground, the next tick lifts it
      const d = this.scrape();
      this.dig = Math.max(d + this.dig, this.dig * Math.exp(-8 * dt));
      return;
    }
    this.dig = 0;
    this.where();
    const tilt = (L.sl || 0) * Math.exp(-25 * dt);
    L.beta = this.pitchOf(Q[j[4]]) + tilt;
    L.past = this.pitchOf(Q[j[3]]) + tilt * 0.6;
    if (L.own) L.phi3 = this.pitchOf(Q[j[2]]); // the gait wants to know where the cannon pointed last
    this.keepHold();
  }
  // how deep the lowest edge of the hoof is in the ground
  scrape() {
    const p = this.r.P[this.L.j[4]],
      q = this.r.Q[this.L.j[4]],
      g = this.g;
    g.look(this.r.ground, p, 0.08);
    if (p.y - g.at(p.x, p.z) > 0.12) return 0;
    let d = 0;
    for (let i = 0; i < NT; i++) {
      const T = TIPS[i];
      for (let k = -1; k < 2; k += 2) {
        v1.set(T[0] * k, T[1], T[2])
          .applyQuaternion(q)
          .add(p);
        d = Math.max(d, g.at(v1.x, v1.z) - v1.y);
      }
    }
    return d;
  }
  // pitch of a bone, seen along the hoof
  pitchOf(q) {
    const s = Math.sin(-this.L.yaw / 2),
      c = Math.cos(-this.L.yaw / 2);
    return wrap(2 * Math.atan2(c * q.x + s * q.z, c * q.w - s * q.y));
  }
}

// ---------------------------------------------------------------- the whole body
export class Body {
  constructor(rig) {
    this.r = rig;
    const { rest, ix } = rig,
      far = (a, b) => (ix[b] == null ? 0 : Math.hypot(rest[ix[b]].y - rest[ix[a]].y, rest[ix[b]].z - rest[ix[a]].z)),
      head = far('head', 'lipUL') / HEADL || 1;
    // how big its parts are next to the bull all of this was measured on
    this.size = {
      head,
      jaw: far('jaw', 'lipD') / JAWL || 1,
      wide: rest[ix.humL].x / WIDE,
      leg: head > 0.99 ? 1 : lerp(0.76, 0.88, clamp((head - 0.73) / 0.2, 0, 1)),
    };
    // what it lies on, and how high above the ground that is when it stands
    this.keel = keel(rig, this.size);
    this.belly = this.keel.reduce((a, k) => Math.min(a, k.y0), 9);
    this.legs = rig.legs.map((L, i) => new Leg(this, L, i));
    // channels of the trunk and the neck: value, speed, and the timed move under way
    this.c = {};
    for (const k of CH) this.c[k] = new Channel();
    this.all = CH.map(k => this.c[k]);
    this.lipW = 0; // how much the muzzle is held to a spot
    this.soft = 0; // 1: the lips have just been given something else to do, the neck takes its time getting there
    this.lipT = new V3();
    this.lipA = new V3(0, 1, 0); // which way it is held: 0..1 along world x, y, z
    this.lipK = 0;
    this.lipP = LIPS;
    this.lipS = this.size.head;
    this.grit = 0; // how much higher than asked, for the sake of the ground
    this.lipD = new V3(); // what the neck adds for it now, and how fast that changes
    this.lipV = new V3();
    this.g = new Patch(); // the ground under the mouth
    this.hx = this.hz = 0; // where the lips were on the last tick
    this.spin = this.roll = 0; // roll of the head about its own axis, degrees, asked for and as it is: runs down the neck
    this.short = this.shortY = 0; // how far the lips stayed away from it
    this.clear = 9; // lowest gap between trunk and ground
    this.up = 0;
    this.seen = new Float64Array(8);
    this.neck = [ix.neck1, ix.neck2, ix.neck3];
    this.propped = 0;
    this.root = new V3(); // how far the root of the neck has gone from its place in the chest
    this.bent = false;
    this.bowed = false;
  }
  val(k) {
    return this.c[k].v;
  }
  // move a channel to a value within T seconds, taking along the speed it has
  go(k, to, T = 0.5, w = 16) {
    const c = this.c[k];
    if (c.to === to && c.u < 1) return;
    const u = c.u,
      h = 1e-3;
    if (u < 1) {
      const p = c.track(u);
      c.sp = (c.track(Math.min(1, u + h)) - p) / (h * c.T);
      c.from = p;
    } else {
      c.from = c.to === c.v ? c.v : c.v + c.vel / c.w;
      c.sp = c.vel;
    }
    c.to = to;
    c.u = 0;
    c.T = Math.max(0.02, T);
    c.w = w;
  }
  // the same as c[k].aim(), by name
  at(k, to, w = 16) {
    this.c[k].aim(to, w);
  }
  start(k, v, vel = 0) {
    const c = this.c[k];
    c.v = c.from = c.to = v;
    c.vel = vel;
    c.u = 1;
  }
  relax(T = 0.5) {
    for (const k of CH) if (k !== 'neck' && k !== 'head') this.go(k, 0, T);
  }
  free() {
    for (const g of this.legs) g.free();
  }
  // the animal has been put somewhere else: nothing of the old pose is left
  reset() {
    for (const k of CH) this.start(k, 0);
    for (const g of this.legs) {
      g.kind = null;
      g.u = 1;
      g.w = g.w0 = g.dig = 0;
      g.last = g.still = false;
      g.drop();
      g.L.hold = null;
    }
    this.up = this.lipW = this.lipK = this.spin = this.roll = this.short = this.grit = 0;
  }
  // lift of the weight off the legs: 0 standing, 1 lying
  get low() {
    return clamp(-this.c.y.v / 0.5, 0, 1);
  }
  tick(dt) {
    for (let i = 0; i < this.all.length; i++) this.all[i].step(dt);
    for (let i = 0; i < 4; i++) this.legs[i].step(dt);
  }
  pose(po) {
    const c = this.c,
      y = c.y.v + this.up,
      k = ss(0.03, 0.4, -c.y.v);
    po.y += c.y.v * (1 - k);
    if (k > 0) {
      po.yAbs = lerp(po.yAbs, y, po.yk < 1 ? 1 : 0);
      po.yk = Math.max(po.yk, k);
    }
    po.pitch += c.pitch.v * D;
    po.roll += c.roll.v * D;
    po.dx += c.dx.v;
    po.lat += c.lat.v;
    po.lookY += c.lookY.v;
    po.lookR += c.lookR.v;
    for (let i = 0; i < 4; i++) if (this.legs[i].kind) this.legs[i].L.yaw = this.r.yaw + this.legs[i].toed;
  }
  // the lips go to a spot. w = how firmly, ax..az = along which axes of the world
  reach(x, y, z, w, ax = 1, ay = 1, az = 1, point = LIPS) {
    this.lipP = point;
    this.lipT.set(x, y, z);
    this.lipA.set(ax, ay, az);
    this.lipK = w;
  }

  // ---- called by the rig between trunk and legs: what the acts do to the back, and the trunk comes to lie on the ground
  trunk(dt) {
    const c = this.c;
    this.bowed = true;
    this.lifted = 0;
    this.bent = Math.abs(c.tuck.v) + Math.abs(c.twist.v) + Math.abs(c.bend.v) + Math.abs(c.cpitch.v) + Math.abs(c.croll.v) > 0.02;
    if (this.bent) this.spine();
    this.rest(dt);
    this.prop(dt);
  }
  // ---- called by the face, after the rig has placed trunk, legs, neck and head
  settle(dt) {
    if (!this.bowed) this.late(dt);
    this.bowed = false;
    for (let i = 0; i < 4; i++) if (this.legs[i].w > 0 || this.legs[i].out || this.legs[i].arm) this.legs[i].settle(dt);
    // an act that is cut short stops asking for it: what is left runs out
    this.roll = Math.abs(this.spin) > 0.01 ? this.spin : this.roll * Math.exp(-11 * dt);
    if (Math.abs(this.roll) > 0.01) this.twist();
    if (this.c.line.v > 0.01 || this.c.curl.v > 0.01) this.arc();
    else this.root.set(0, 0, 0);
    this.lipW += (this.lipK - this.lipW) * (1 - Math.exp(-9 * dt));
    if (this.lipW > 0.002) this.lips(dt);
    else if (this.short || this.lipD.y) {
      this.short = this.shortY = 0;
      this.lipD.set(0, 0, 0);
      this.lipV.set(0, 0, 0);
    }
    this.lipK = 0;
  }
  // a rig that knows nothing of trunk(): the legs and the neck have to follow afterwards
  late(dt) {
    const r = this.r,
      { P, ix } = r;
    v2.copy(P[ix.neck1]);
    this.trunk(dt);
    if (!this.bent && !this.lifted) return;
    v1.copy(r.off[ix.neck1]).applyQuaternion(r.Q[ix.chest]).add(P[ix.chest]).sub(v2);
    for (let i = 0; i < 3; i++) P[this.neck[i]].add(v1);
    P[ix.head].add(v1);
    for (let i = 0; i < 4; i++) {
      const L = r.legs[i];
      if (L.own) continue;
      if (L.fk === this.legs[i].fk) L.fk.w = 0;
      r.limb(L, ix.hips, ix.chest, 0);
    }
  }
  // pelvis tucked or rolled, ribcage turned: the middle of the back stays where it is and both ends move
  spine() {
    const r = this.r,
      { P, Q, ix, off } = r,
      c = this.c,
      h = ix.hips,
      s1 = ix.spine1,
      s2 = ix.spine2,
      ch = ix.chest,
      tuck = c.tuck.v * D,
      bend = c.bend.v * D,
      twist = c.twist.v * D,
      cp = c.cpitch.v * D,
      cr = c.croll.v * D;
    turn(Q[h], tuck, -bend * 0.5, twist);
    turn(Q[s1], tuck * 0.45, -bend * 0.2, twist * 0.55);
    turn(Q[s2], cp * 0.4, bend * 0.15, cr * 0.4 + twist * 0.15);
    turn(Q[ch], cp, bend * 0.5, cr);
    P[s1].copy(P[s2]).sub(v1.copy(off[s2]).applyQuaternion(Q[s1]));
    P[h].copy(P[s1]).sub(v1.copy(off[s1]).applyQuaternion(Q[h]));
    hang(r, ch);
  }
  // the trunk lies on the ground, not in it and not over it
  rest(dt) {
    const k = ss(-0.3, -0.5, this.c.y.v);
    if (k <= 0) {
      this.up *= Math.exp(-6 * dt);
      this.clear = 9;
      return;
    }
    if (!this.lies()) this.sound();
    const m = this.clear;
    this.up = clamp(this.up - Math.min(m, 0.02) * (1 - Math.exp(-14 * dt)) * k * (m < 0 ? 1 : m < 0.05 ? 0.5 : 0), -0.05, 0.25);
    if (m > -3e-4) return;
    // what is left this very tick: the whole animal comes up by it, planted hooves stay
    const { P, ix } = this.r,
      y = -m * k;
    this.lifted = y;
    P[ix.hips].y += y;
    P[ix.spine1].y += y;
    P[ix.spine2].y += y;
    P[ix.chest].y += y;
  }
  // A hind hoof that comes down under a rump which is still low, as when it gets up across a slope: a leg folds only so far and
  // would press the hoof into the ground, so the leg pushes the animal up instead
  prop(dt) {
    const { P, Q, ix, legs } = this.r;
    let up = 0;
    for (let i = 0; i < 4; i++) {
      const g = this.legs[i],
        L = legs[i];
      if (L.front || g.kind !== 'hoof' || g.w > 0.5) continue;
      if (!g.least) {
        const k = L.a[1] - L.a[0] + L.sg[0] * 1.42,
          m = k + L.a[2] - L.a[1] + L.sg[1] * 1.42;
        g.least = Math.hypot(L.l[0] + L.l[1] * Math.cos(k) + L.l[2] * Math.cos(m), L.l[1] * Math.sin(k) + L.l[2] * Math.sin(m));
      }
      // hip and fetlock as the rig is about to place them
      v1.copy(this.r.off[L.j[0]]).applyQuaternion(Q[ix.hips]).add(P[ix.hips]);
      v2.copy(L.h2t).applyQuaternion(q1.setFromAxisAngle(AX, L.beta - (L.sl || 0)));
      v3.copy(L.f2h).applyQuaternion(q1.setFromAxisAngle(AX, L.past - (L.sl || 0) * 0.6));
      v2.add(v3).applyQuaternion(q1.setFromAxisAngle(AY, L.yaw)).add(L.T);
      const x = v2.x - v1.x,
        z = v2.z - v1.z,
        free = g.least * g.least - x * x - z * z;
      if (free > 0) up = Math.max(up, (Math.sqrt(free) - v1.y + v2.y) * ss(0.15, 0.6, g.u));
    }
    // quickly up and gently down again: by then the act has raised the back itself
    this.propped += (up - this.propped) * (1 - Math.exp(-(up > this.propped ? 55 : 9) * dt));
    up = this.propped;
    if (up < 3e-4) return;
    this.lifted += up;
    P[ix.hips].y += up;
    P[ix.spine1].y += up;
    P[ix.spine2].y += up;
    P[ix.chest].y += up;
  }
  // nothing has changed since the last look
  lies() {
    const s = this.seen,
      { P, Q, ix } = this.r,
      a = P[ix.hips],
      b = P[ix.chest],
      q = Q[ix.hips],
      p = Q[ix.chest];
    if (
      this.clear < 9 &&
      Math.abs(a.y - s[0]) + Math.abs(b.y - s[1]) + Math.abs(q.z - s[2]) + Math.abs(p.z - s[3]) + Math.abs(q.x - s[4]) + Math.abs(p.x - s[5]) < 1e-4 &&
      Math.abs(a.x - s[6]) + Math.abs(a.z - s[7]) < 4e-3
    )
      return true;
    s[0] = a.y;
    s[1] = b.y;
    s[2] = q.z;
    s[3] = p.z;
    s[4] = q.x;
    s[5] = p.x;
    s[6] = a.x;
    s[7] = a.z;
    return false;
  }
  // the smallest gap between its underside and the ground
  sound() {
    const { P, Q, ix, ground } = this.r,
      K = this.keel,
      { x, z } = P[ix.chest],
      // across a slope it touches beside these points, where its flank is already rounding upwards
      side = 0.036 + STEEP * Math.hypot(ground(x + 0.2, z) - ground(x - 0.2, z), ground(x, z + 0.2) - ground(x, z - 0.2));
    let m = 9;
    for (let i = 0; i < K.length; i++) {
      const k = K[i];
      v1.copy(k.v).applyQuaternion(Q[k.b]).add(P[k.b]);
      m = Math.min(m, v1.y - side - ground(v1.x, v1.z));
    }
    this.clear = m;
  }
  // shaking: the skull rolls about its own axis and drags the neck along, less and less towards the chest
  twist() {
    const { Q, ix } = this.r,
      n = this.neck,
      a = this.roll * D;
    for (let i = 0; i < 3; i++) {
      if (i) hang(this.r, n[i]);
      Q[n[i]].multiply(q1.setFromAxisAngle(NECK, a * TWIST[i]));
    }
    hang(this.r, ix.head);
    Q[ix.head].multiply(q1.setFromAxisAngle(FACE, a));
    this.spin = 0;
  }
  lips(dt) {
    const { P, Q, ix } = this.r,
      h = ix.head,
      A = this.lipA,
      flat = !A.x && !A.z, // only the height counts: whatever of the muzzle is lowest
      from = v1;
    if (flat) this.muzzle(from, true);
    else from.copy(this.lipP).multiplyScalar(this.lipS).applyQuaternion(Q[h]).add(P[h]);
    v2.copy(this.lipT).sub(from);
    if (flat) v2.y += this.grit;
    v2.multiply(A).multiplyScalar(this.lipW);
    const l = v2.length();
    if (l > 0.6) v2.multiplyScalar(0.6 / l);
    this.chase(dt);
    this.moveHead();
    if (flat) {
      const deep = this.r.far ? 0 : this.out(dt);
      if (deep < 0) {
        // the back sinks faster than the neck gathers speed
        const { x, y, z } = this.lipD;
        this.lipD.set(0, -deep, 0);
        this.moveHead();
        this.lipD.set(x, y - deep, z);
      }
      this.muzzle(from, true);
      this.short = Math.abs(from.y - this.lipT.y);
      this.shortY = from.y - this.lipT.y;
      return;
    }
    from.copy(this.lipP).multiplyScalar(this.lipS).applyQuaternion(Q[h]).add(P[h]).sub(this.lipT);
    this.shortY = from.y;
    this.short = from.multiply(A).length();
  }
  // a neck gathers speed and slows down, however far away the spot (v2) is
  chase(dt) {
    const d = this.lipD,
      v = this.lipV,
      q = lerp(21, 6, this.soft),
      e = Math.exp(-q * dt);
    this.soft *= Math.exp(-4 * dt);
    const x = d.x - v2.x,
      y = d.y - v2.y,
      z = d.z - v2.z,
      a = (v.x + x * q) * dt,
      b = (v.y + y * q) * dt,
      c = (v.z + z * q) * dt;
    v.set((v.x - a * q) * e, (v.y - b * q) * e, (v.z - c * q) * e);
    d.set((x + a) * e + v2.x, (y + b) * e + v2.y, (z + c) * e + v2.z);
  }
  // on a slope the nose, the chin or a corner of the mouth would be the first to touch: the whole muzzle stays out of the ground
  out(dt) {
    const { P, Q, ix, ground } = this.r,
      h = ix.head,
      j = ix.jaw,
      g = this.g,
      s = this.size;
    v2.set(1, 0, 0).applyQuaternion(Q[h]);
    v1.copy(LIPS).multiplyScalar(s.head).applyQuaternion(Q[h]).add(P[h]);
    g.look(ground, v1, 0.05);
    const wide = Math.abs(v2.x * g.gx + v2.z * g.gz - v2.y) * 0.05;
    let m = v1.y - g.at(v1.x, v1.z);
    v1.copy(NOSE).multiplyScalar(s.head).applyQuaternion(Q[h]).add(P[h]);
    m = Math.min(m, v1.y - g.at(v1.x, v1.z));
    v1.copy(CHIN).multiplyScalar(s.jaw).applyQuaternion(Q[j]).add(P[j]);
    m = Math.min(m, v1.y - g.at(v1.x, v1.z)) - wide - 0.012;
    this.grit = clamp(m < 0 ? this.grit - m * Math.min(1, 12 * dt) : this.grit * Math.exp(-3 * dt), 0, 0.05);
    return m;
  }
  // where the lips are now (chin: the lowest of nose, lips and chin)
  muzzle(o, chin) {
    const { P, Q, ix } = this.r,
      h = ix.head,
      s = this.size;
    o.copy(LIPS).multiplyScalar(s.head).applyQuaternion(Q[h]).add(P[h]);
    if (chin) {
      const p = this.t1 || (this.t1 = new V3()),
        j = ix.jaw;
      p.copy(NOSE).multiplyScalar(s.head).applyQuaternion(Q[h]).add(P[h]);
      if (p.y < o.y) o.copy(p);
      p.copy(CHIN).multiplyScalar(s.jaw).applyQuaternion(Q[j]).add(P[j]);
      if (p.y < o.y) o.copy(p);
    }
    return o;
  }
  // how far a point (world) is from the skin of its own neck and head, below nought = inside; way = the way out of it.
  // Follows the neck however it is bent, with its girth below, slanting, to the side and above at every joint
  girth(p, way) {
    const { P, Q, ix } = this.r,
      G = this.r.cow ? GIRTH.cow : GIRTH.bull,
      wide = this.size.wide;
    let best = 9;
    for (let i = 0; i < 4; i++) {
      const j = i < 3 ? this.neck[i] : ix.head,
        a = P[j];
      if (i < 3) v2.copy(P[i < 2 ? this.neck[i + 1] : ix.head]).sub(a);
      else v2.copy(LIPS).multiplyScalar(this.size.head).applyQuaternion(Q[j]);
      const l = v2.length(),
        u = clamp(((p.x - a.x) * v2.x + (p.y - a.y) * v2.y + (p.z - a.z) * v2.z) / (l * l), 0, 1);
      v1.copy(p).sub(a).addScaledVector(v2, -u);
      const d = v1.length() || 1e-6,
        side = v3.set(1, 0, 0).applyQuaternion(Q[j]).dot(v1) / d,
        // 1 = straight below the throat, -1 = straight above the crest
        below = v3.crossVectors(v3, v2).dot(v1) / (l * d),
        w = Math.atan2(Math.abs(side), below) / D,
        A = G[i],
        B = G[i + 1],
        c = d - wide * lerp(tab(ROUND, A, w), tab(ROUND, B, w), u);
      if (c < best) {
        best = c;
        way.copy(v1).divideScalar(d);
      }
    }
    return best;
  }
  // over which spot of the ground the lips were on the last tick: hx, hz
  over() {
    this.muzzle(v1, false);
    this.hx = v1.x;
    this.hz = v1.z;
  }
  // Where the neck bends. line: one straight line from the withers to the poll, as when it feeds from the ground; curl: the root of
  // the neck stays in line with the chest and the bend is further up, as when it turns its head back to its own body
  arc() {
    const { P, Q, ix } = this.r,
      n = this.neck,
      h = ix.head,
      line = clamp(this.c.line.v, 0, 1),
      curl = clamp(this.c.curl.v, 0, 1);
    if (line > 0.01) {
      v1.copy(P[h]).sub(P[n[0]]).normalize();
      for (let i = 0; i < 3; i++) {
        const e = i < 2 ? n[i + 1] : h;
        if (i) hang(this.r, n[i]);
        v2.copy(this.r.off[e]).applyQuaternion(Q[n[i]]).normalize();
        Q[n[i]].premultiply(q1.setFromUnitVectors(v2, v1).slerp(q2.identity(), 1 - line));
      }
    }
    if (curl > 0.01) Q[n[0]].slerp(Q[ix.chest], 0.85 * curl);
    // the root of the neck sinks between the shoulder blades, or it would stand up like the hump of a camel
    this.root.set(0, -Math.max(0.06 * line, 0.075 * curl) * this.size.head, 0);
    P[n[0]].add(v1.copy(this.root).applyQuaternion(Q[ix.chest]));
    hang(this.r, n[1]);
    hang(this.r, n[2]);
    hang(this.r, h);
  }
  // carry the head by a vector (lipD), bending all three joints of the neck; the skull keeps its own direction
  moveHead() {
    const { P, Q, ix } = this.r,
      n = this.neck,
      d = this.lipD,
      h = P[ix.head],
      x = h.x + d.x,
      y = h.y + d.y,
      z = h.z + d.z,
      last = this.r.far ? 1 : 3,
      line = clamp(this.c.line.v * 4, 0, 1),
      curl = clamp(this.c.curl.v, 0, 1);
    for (let i = 0; i < 4; i++) {
      const p = i < 3 ? P[n[i]] : h;
      PL[i * 3] = p.x;
      PL[i * 3 + 1] = p.y;
      PL[i * 3 + 2] = p.z;
      if (i < 3) {
        TU[i * 4] = TU[i * 4 + 1] = TU[i * 4 + 2] = 0;
        TU[i * 4 + 3] = 1;
      }
    }
    GO[0] = x;
    GO[1] = y;
    GO[2] = z;
    if (line > 0) {
      GO[3] = line;
      GO[4] = Math.hypot(x - PL[0], y - PL[1], z - PL[2]);
      this.shorten();
      swing(0);
    }
    for (let it = 0; it <= last; it++)
      for (let i = it < last ? 2 : 0; i >= 0; i--) {
        GO[3] = it < last ? lerp(SHARE[i], CURL[i], curl) : 1;
        swing(i);
      }
    for (let i = 0; i < 3; i++) Q[n[i]].premultiply(q1.set(TU[i * 4], TU[i * 4 + 1], TU[i * 4 + 2], TU[i * 4 + 3]));
    P[n[1]].set(PL[3], PL[4], PL[5]);
    P[n[2]].set(PL[6], PL[7], PL[8]);
    h.set(PL[9], PL[10], PL[11]);
  }
  // A straight neck that has to become shorter could give way upwards or downwards, and would jump from one to the other. It always
  // arches upwards: the first bone rises and the last one falls by the same angle, until root and skull are as far apart as they have to be
  shorten() {
    const want = GO[4];
    v1.set(1, 0, 0).applyQuaternion(this.r.Q[this.r.ix.chest]);
    v2.set(PL[9] - PL[0], PL[10] - PL[1], PL[11] - PL[2]);
    v2.addScaledVector(v1, -v2.dot(v1)).normalize();
    v3.crossVectors(v2, v1);
    let side = 0,
      sum = 0;
    for (let i = 0; i < 3; i++) {
      const x = PL[i * 3 + 3] - PL[i * 3],
        y = PL[i * 3 + 4] - PL[i * 3 + 1],
        z = PL[i * 3 + 5] - PL[i * 3 + 2],
        f = x * v2.x + y * v2.y + z * v2.z,
        u = x * v3.x + y * v3.y + z * v3.z;
      side += x * v1.x + y * v1.y + z * v1.z;
      RISE[i] = Math.atan2(u, f);
      LONG[i] = Math.hypot(f, u);
      sum += f * f + u * u;
    }
    const a = RISE[0] - RISE[1],
      b = RISE[1] - RISE[2],
      goal = (want * want - side * side - sum) / 2;
    let lo = Math.max(0, -a, -b),
      hi = lo + 1.2;
    if (chord(a, b, lo) > goal) {
      for (let i = 0; i < 12; i++) {
        const m = (lo + hi) / 2;
        if (chord(a, b, m) > goal) lo = m;
        else hi = m;
      }
    }
    const e = lo * GO[3];
    if (e < 1e-5) return;
    // about the axis v1
    const n = Math.sin(e / 2);
    SPIN[3] = Math.cos(e / 2);
    for (let i = 0; i < 3; i++) {
      const m = i ? n : -n;
      SPIN[0] = v1.x * m;
      SPIN[1] = v1.y * m;
      SPIN[2] = v1.z * m;
      about(i);
    }
  }
}
// what the angles between the three bones of the neck add to its length when the first rises and the last falls by e
const chord = (a, b, e) => LONG[0] * LONG[1] * Math.cos(a + e) + LONG[1] * LONG[2] * Math.cos(b + e) + LONG[0] * LONG[2] * Math.cos(a + b + 2 * e);
// turn the neck at joint i by the share GO[3] of what brings the skull to where it goes
function swing(i) {
  const k = GO[3],
    px = PL[i * 3],
    py = PL[i * 3 + 1],
    pz = PL[i * 3 + 2],
    ax = PL[9] - px,
    ay = PL[10] - py,
    az = PL[11] - pz,
    bx = GO[0] - px,
    by = GO[1] - py,
    bz = GO[2] - pz,
    dot = ax * bx + ay * by + az * bz,
    l = Math.sqrt((ax * ax + ay * ay + az * az) * (bx * bx + by * by + bz * bz));
  let qx = ay * bz - az * by,
    qy = az * bx - ax * bz,
    qz = ax * by - ay * bx,
    qw = l + dot;
  const m = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw) || 1;
  qx *= k / m;
  qy *= k / m;
  qz *= k / m;
  qw = 1 - k + (k * qw) / m;
  const u = 1 / Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
  SPIN[0] = qx * u;
  SPIN[1] = qy * u;
  SPIN[2] = qz * u;
  SPIN[3] = qw * u;
  about(i);
}
// turn joint i of the neck by SPIN; everything beyond it goes with it
function about(i) {
  const qx = SPIN[0],
    qy = SPIN[1],
    qz = SPIN[2],
    qw = SPIN[3],
    px = PL[i * 3],
    py = PL[i * 3 + 1],
    pz = PL[i * 3 + 2];
  for (let j = i; j < 3; j++) {
    const o = j * 4,
      X = TU[o],
      Y = TU[o + 1],
      Z = TU[o + 2],
      W = TU[o + 3],
      e = j * 3 + 3,
      vx = PL[e] - px,
      vy = PL[e + 1] - py,
      vz = PL[e + 2] - pz,
      tx = 2 * (qy * vz - qz * vy),
      ty = 2 * (qz * vx - qx * vz),
      tz = 2 * (qx * vy - qy * vx);
    TU[o] = qw * X + qx * W + qy * Z - qz * Y;
    TU[o + 1] = qw * Y - qx * Z + qy * W + qz * X;
    TU[o + 2] = qw * Z + qx * Y - qy * X + qz * W;
    TU[o + 3] = qw * W - qx * X - qy * Y - qz * Z;
    PL[e] = px + vx + qw * tx + qy * tz - qz * ty;
    PL[e + 1] = py + vy + qw * ty + qz * tx - qx * tz;
    PL[e + 2] = pz + vz + qw * tz + qx * ty - qy * tx;
  }
}
// girth of the neck at its three joints, the skull and the lips: straight below, slanting, to the side, above (m)
const ROUND = [0, 45, 90, 180],
  GIRTH = {
    bull: [
      [0.45, 0.37, 0.24, 0.36],
      [0.42, 0.33, 0.185, 0.27],
      [0.3, 0.245, 0.15, 0.175],
      [0.25, 0.22, 0.128, 0.14],
      [0.1, 0.07, 0.06, 0.1],
    ],
    cow: [
      [0.45, 0.31, 0.24, 0.36],
      [0.37, 0.275, 0.17, 0.27],
      [0.25, 0.2, 0.125, 0.17],
      [0.24, 0.2, 0.122, 0.13],
      [0.1, 0.07, 0.06, 0.1],
    ],
  };
// Points on the underside of the trunk that it lies on. The mesh brings its own; these are of the first sculpt: joint they follow,
// x, y, z at rest (x on both sides)
const KEEL = [
  ['chest', 0, 0.579, 0.445],
  ['chest', 0.11, 0.611, 0.321],
  ['chest', 0, 0.58, 0.52],
  ['chest', 0.05, 0.611, 0.754],
  ['chest', 0, 0.598, 0.756],
  ['spine2', 0, 0.609, 0.013],
  ['spine2', 0.154, 0.652, 0.04],
  ['spine2', 0, 0.589, 0.241],
  ['spine2', 0.108, 0.61, 0.271],
  ['spine1', 0.198, 0.719, -0.104],
  ['spine1', 0, 0.669, -0.3],
  ['hips', 0.21, 0.686, -0.217],
  ['hips', 0.258, 0.695, -0.3],
];
function keel(r, size) {
  const own = r.meta?.keel?.length ? r.meta.keel : null,
    trunk = [r.ix.hips, r.ix.spine1, r.ix.spine2, r.ix.chest],
    // another animal, another sculpt: the same row of points, as wide and as low as the lowest contact point of its trunk
    low = r.probes.reduce((a, q) => (trunk.includes(q.b) ? Math.min(a, q.v.y + r.rest[q.b].y) : a), 9),
    up = low < 9 ? low - 0.57 : 0;
  return (own || KEEL.map(q => [r.ix[q[0]], q[1] * Math.min(1, size.wide), q[2] + up, q[3]])).flatMap(([b, x, y, z]) => {
    const v = new V3(x, y, z).sub(r.rest[b]);
    if (!own && size.head < 0.99) v.z *= size.wide;
    return (x ? [x, -x] : [0]).map(x => ({ b, v: new V3(x - r.rest[b].x, v.y, v.z), y0: y }));
  });
}
