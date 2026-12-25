// A leg that no longer stands on its hoof: folded under a kneeling animal, flailing, or dead weight.
// Five bones in one plane that swings about the hip or shoulder. Each is drawn towards an angle, falls under its own weight and is
// pushed up by the ground, wherever the trunk happens to be. elk-anim.js reads it as L.fk once the trunk has been placed.
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { AZ, clamp, wrap } from './elk-math.js';

// how far each bone may turn against the one above it (the first: against the trunk), positive = backwards
const FORE = [
    [-1.25, 1.2],
    [-1.9, 0.4],
    [-0.04, 2.35],
    [-0.75, 1.3],
    [-0.5, 0.9],
  ],
  HIND = [
    [-1.6, 0.9],
    [-0.3, 1.8],
    [-1.95, 0.25],
    [-0.75, 1.4],
    [-0.5, 0.9],
  ];
// bone to skin at the knee, fetlock, coronet and toe
const RF = [0.075, 0.056, 0.05, 0.052, 0.03],
  RH = [0.1, 0.062, 0.05, 0.052, 0.03];
const GRAV = 26,
  FAST = 30, // radians per second
  HURLED = 50, // when the whole animal flies
  JOINT = 40, // and no joint turns faster than this
  WIDE = 0.62; // how far it goes to the side
const u = new V3(),
  z = new V3(),
  y0 = new V3(),
  z0 = new V3(),
  v = new V3(),
  q = new Q4(),
  J = Array.from({ length: 6 }, () => new V3()),
  s = Array.from({ length: 5 }, () => new V3()),
  g = [0, 0, 0, 0, 0];

const q1 = new Q4(),
  old = [0, 0, 0, 0, 0];

export class Limp {
  constructor(rig, L) {
    const R = rig.rest,
      j = L.j;
    this.r = rig;
    this.L = L;
    // what the rig reads: pitch of the five bones in the frame of the trunk, and the angle sideways
    this.a = [0, 0, 0, 0, 0];
    this.ab = 0;
    // where the loose leg itself is and how fast it moves
    this.p = [0, 0, 0, 0, 0];
    this.v = [0, 0, 0, 0, 0];
    this.pb = 0;
    this.vb = 0;
    this.want = [0, 0, 0, 0, 0];
    this.wantAb = null; // null: hangs free
    this.rate = 9;
    this.last = [0, 0, 0, 0, 0, 0]; // what the rig was given a tick ago, and how far it may have come since
    this.room = this.bend = this.tick = 0;
    this.key = new Float64Array(10); // for which pose of the animal it was told what
    this.told = null;
    this.wide = WIDE;
    this.k = 0; // how much of the leg this has: 0 stands on its hoof, 1 all of it
    this.dt = 0;
    this.seg = [];
    for (let i = 0; i < 4; i++) this.seg.push(new V3().copy(R[j[i + 1]]).sub(R[j[i]]));
    this.seg.push(new V3().copy(L.h2t).negate());
    this.lim = L.front ? FORE : HIND;
    this.rad = L.front ? RF : RH;
  }
  trunk() {
    return this.r.Q[this.L.front ? this.r.ix.chest : this.r.ix.hips];
  }
  // the angles the leg has now
  read() {
    const { r, L, a } = this;
    q.copy(this.trunk()).invert();
    v.set(1, 0, 0).applyQuaternion(r.Q[L.j[0]]).applyQuaternion(q);
    this.ab = clamp(Math.atan2(v.y, v.x), -0.6, 0.6);
    for (let i = 0; i < 5; i++) {
      v.set(0, 1, 0).applyQuaternion(r.Q[L.j[i]]).applyQuaternion(q);
      a[i] = Math.atan2(v.z, -v.x * Math.sin(this.ab) + v.y * Math.cos(this.ab));
    }
  }
  take() {
    this.read();
    for (let i = 0; i < 5; i++) this.p[i] = this.a[i];
    this.pb = this.ab;
    this.v.fill(0);
    this.vb = 0;
    this.keep(0);
  }
  keep(dt) {
    for (let i = 0; i < 5; i++) this.last[i] = this.a[i];
    this.last[5] = this.ab;
    this.room = (this.r.fight?.fly ? HURLED : FAST) * dt;
    this.bend = JOINT * dt;
    this.tick = dt;
    this.wide = Math.max(WIDE, this.wide - 1.5 * dt);
  }
  // flesh and bone do not jump: nothing turns faster than this
  tame() {
    const { a, last, room, bend } = this;
    let up = 0; // how far the bone above it turned
    for (let i = 0; i < 5; i++) {
      const d = clamp(wrap(a[i] - last[i]), -room, room);
      up = clamp(d, up - bend, up + bend);
      a[i] = last[i] + up;
    }
    this.ab = last[5] + clamp(this.ab - last[5], -room * 0.6, room * 0.6);
  }
  // elk-anim.js asks for this when the trunk stands where it will stand and the leg has been solved from its hoof
  // it asks several times while it bends the leg, and has to get the same answer every time
  get w() {
    if (!(this.k > 0)) return 0;
    if (this.same()) return this.told;
    return (this.told = this.solve());
  }
  same() {
    const { r, L, key } = this,
      a = r.Q[L.j[4]],
      b = r.P[L.j[0]],
      c = this.trunk(),
      now = this.dt === 0 && this.told != null && key[0] === a.x && key[1] === a.y && key[2] === a.z && key[3] === b.x && key[4] === b.y && key[5] === b.z;
    if (now && key[6] === c.x && key[7] === c.y && key[8] === c.z && key[9] === this.k) return true;
    key[0] = a.x;
    key[1] = a.y;
    key[2] = a.z;
    key[3] = b.x;
    key[4] = b.y;
    key[5] = b.z;
    key[6] = c.x;
    key[7] = c.y;
    key[8] = c.z;
    key[9] = this.k;
    return false;
  }
  solve() {
    const { k, dt, a, p } = this;
    this.dt = 0;
    const b0 = this.pb;
    if (dt > 0) {
      this.keep(dt);
      this.move(dt);
    }
    if (k < 1) {
      // part of the way between hoof and fold
      this.read();
      for (let i = 0; i < 5; i++) a[i] += wrap(p[i] - a[i]) * k;
      this.ab += (this.pb - this.ab) * k;
      this.lift();
      this.tame();
      return Math.min(1, k * 7);
    }
    for (let i = 0; i < 5; i++) a[i] = p[i];
    this.ab = this.pb;
    this.lift();
    this.tame();
    if (dt > 0) {
      // it lies on the ground: what that took is gone
      for (let i = 0; i < 5; i++) {
        p[i] = a[i];
        this.v[i] = clamp((a[i] - old[i]) / dt, -14, 14);
      }
      this.pb = this.ab;
      this.vb = clamp((this.ab - b0) / dt, -9, 9);
    }
    return 1;
  }
  // positions of the joints, the last one the toe
  chain(a, ab) {
    q.copy(this.trunk()).multiply(q1.setFromAxisAngle(AZ, ab));
    u.set(1, 0, 0).applyQuaternion(q);
    y0.set(0, 1, 0).applyQuaternion(q);
    z0.set(0, 0, 1).applyQuaternion(q);
    J[0].copy(this.r.P[this.L.j[0]]);
    for (let i = 0; i < 5; i++) {
      const o = this.seg[i],
        c = Math.cos(a[i]),
        n = Math.sin(a[i]);
      s[i]
        .set(0, 0, 0)
        .addScaledVector(u, o.x)
        .addScaledVector(y0, o.y * c - o.z * n)
        .addScaledVector(z0, o.y * n + o.z * c);
      J[i + 1].copy(J[i]).add(s[i]);
    }
  }
  // something hard has come d metres into bone m of the leg at this point: a leg that hangs loose swings out of its way (n) and takes
  // nothing of the animal along. False: it was not the leg itself
  give(m, x, y, z1, nx, ny, nz, d) {
    if (m < 0 || !(this.k > 0.1)) return false;
    d /= this.k; // only so much of what is done here reaches a leg that still half stands
    const { p, a } = this;
    this.told = null;
    this.room = this.bend = 60 * this.tick; // a car does not ask how fast a leg can swing
    this.wide = 1.25;
    this.chain(p, this.pb);
    v.set(x, y, z1).sub(J[m]);
    s[m].copy(v);
    let sum = 0.01;
    for (let i = 0; i <= m; i++) {
      const o = s[i];
      g[i] = nx * (u.y * o.z - u.z * o.y) + ny * (u.z * o.x - u.x * o.z) + nz * (u.x * o.y - u.y * o.x);
      sum += g[i] * g[i];
    }
    z.set(0, 0, 1).applyQuaternion(this.trunk());
    v.set(x, y, z1).sub(J[0]);
    const gb = nx * (z.y * v.z - z.z * v.y) + ny * (z.z * v.x - z.x * v.z) + nz * (z.x * v.y - z.y * v.x);
    sum += gb * gb;
    for (let i = 0; i < 5; i++) a[i] = p[i] + (i <= m ? clamp((d * g[i]) / sum, -0.4, 0.4) : 0);
    this.ab = this.pb + clamp((d * gb) / sum, -0.3, 0.3);
    this.limits();
    // as far as it goes already? Then it is the animal's turn
    let far = Math.abs(this.ab - this.pb);
    for (let i = 0; i < 5; i++) {
      far += Math.abs(a[i] - p[i]);
      p[i] = a[i];
    }
    this.pb = this.ab;
    return far > 0.004;
  }
  // one step of time
  move(dt) {
    const { p, want } = this;
    for (let i = 0; i < 5; i++) {
      old[i] = p[i];
      const w = this.rate * (1 - i * 0.07);
      this.v[i] += ((want[i] - p[i]) * w * w - 1.6 * w * this.v[i]) * dt;
      p[i] += this.v[i] * dt;
    }
    if (this.wantAb == null) {
      // sideways it swings like a pendulum, unless something holds it
      this.chain(p, this.pb);
      z.set(0, 0, 1).applyQuaternion(this.trunk());
      v.copy(J[3]).sub(J[0]);
      this.vb = (this.vb - (GRAV * (z.z * v.x - z.x * v.z) * dt) / Math.max(0.1, v.lengthSq())) * Math.exp(-2.5 * dt);
    } else this.vb += ((this.wantAb - this.pb) * 90 - 16 * this.vb) * dt;
    this.pb += this.vb * dt;
  }
  limits() {
    const a = this.a;
    for (let i = 0; i < 5; i++) {
      const o = i ? a[i - 1] : 0;
      a[i] = clamp(a[i], o + this.lim[i][0], o + this.lim[i][1]);
    }
    this.ab = clamp(this.ab, -this.wide, this.wide);
  }
  // whatever is under the ground comes out of it by the bones that can lift it best
  lift() {
    const { r, a } = this;
    z.set(0, 0, 1).applyQuaternion(this.trunk());
    if (this.k >= 1) this.limits();
    for (let it = 0; it < 8; it++) {
      this.chain(a, this.ab);
      let worst = 0;
      for (let m = 1; m < 6; m++) {
        const c = J[m].y - r.ground(J[m].x, J[m].z) - this.rad[m - 1];
        if (c > -0.002) continue;
        worst = Math.min(worst, c);
        let sum = 0.004;
        for (let i = 0; i < m; i++) {
          g[i] = u.z * s[i].x - u.x * s[i].z;
          sum += g[i] * g[i];
        }
        v.copy(J[m]).sub(J[0]);
        const gb = z.z * v.x - z.x * v.z;
        sum += gb * gb * 1.6;
        for (let i = 0; i < m; i++) a[i] += clamp((-c * g[i]) / sum, -0.5, 0.5);
        this.ab += clamp((-c * gb * 1.6) / sum, -0.4, 0.4);
      }
      if (this.k >= 1) this.limits();
      if (worst > -0.004) break;
    }
  }
}
