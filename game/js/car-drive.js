// One car on the track as a thing that moves: an engine, brakes, front wheels that steer and drag the rest behind them, four springs.
// It knows nothing about elk. js/traffic.js tells it how fast to go and which part of the track to use.
import * as THREE from 'three';
import { Shell } from './car-solid.js';
import { clamp, wrap } from './elk-math.js';
const V3 = THREE.Vector3,
  AY = new V3(0, 1, 0),
  OUT = { x: 0, z: 0, w: 0 };

// The solid shape follows the bodywork when that leans, dives or rocks on its springs, so a bumper is where one sees it
export class Leaning extends Shell {
  constructor(car) {
    super(car);
    this.early = 0.007; // metres: it touches a little before the metal is there, at speed a little more. A body does not give way in no time
  }
  track(dt) {
    super.track(dt);
    this.early = clamp(0.007 + this.v * 0.007, 0.007, 0.034);
  }
  dist(X, Y, Z, o) {
    this.metal(X, Y, Z, o).d -= this.early;
    return o;
  }
  // the bodywork itself
  metal(X, Y, Z, o) {
    const b = this.car.body,
      a = b.rotation.x,
      e = b.rotation.z,
      h = b.position.y;
    if (Math.abs(a) + Math.abs(e) + Math.abs(h) < 1e-4) return super.dist(X, Y, Z, o);
    const { c, s } = this,
      dx = X - this.cx,
      dz = Z - this.cz,
      x = dx * c - dz * s,
      z = dx * s + dz * c,
      y = Y - this.cy - h,
      A = Math.cos(a),
      B = Math.sin(a),
      C = Math.cos(e),
      D = Math.sin(e),
      y1 = A * y + B * z,
      z1 = A * z - B * y,
      x2 = C * x + D * y1,
      y2 = C * y1 - D * x;
    return super.dist(this.cx + x2 * c + z1 * s, this.cy + y2, this.cz - x2 * s + z1 * c, o);
  }
}

// the middle of the track and which way it runs, from its formula x(z)
export function road(G) {
  const at = (z, w = 0, o = OUT) => {
      const k = slope(z),
        l = Math.hypot(1, k);
      o.x = G.roadX(z) + w / l;
      o.z = z - (w * k) / l;
      return o;
    },
    slope = z => (G.roadX(z + 0.5) - G.roadX(z - 0.5)) / 1;
  // how far along (as z) and how far to the side (+ towards +x) a place is
  const find = (x, z, o = OUT) => {
    let q = z;
    for (let i = 0; i < 2; i++) {
      const k = slope(q);
      q += ((x - G.roadX(q)) * k + (z - q)) / (1 + k * k);
    }
    const k = slope(q);
    o.z = q;
    o.w = (x - G.roadX(q) - (z - q) * k) / Math.hypot(1, k);
    return o;
  };
  return { at, find, slope };
}
// bumps of the track under a wheel, metres: never the same left and right
const bump = (z, side) =>
  0.007 * Math.sin(z * 1.9 + side * 1.3) + 0.005 * Math.sin(z * 4.7 + side * 2.1) + 0.009 * Math.sin(z * 0.61 + side * 3.7) * Math.sin(z * 0.23);

let count = 0;
export class Vehicle {
  // look: a CarModel, or { meta, field } where nothing is drawn
  constructor(G, kind, look) {
    const m = (this.meta = look.meta);
    this.G = G;
    this.id = 'car' + ++count;
    this.kind = kind;
    this.look = look;
    this.group = look.group || new THREE.Group();
    this.body = look.body || this.group.children[0] || new THREE.Group();
    this.field = look.field;
    this.half = m.half;
    this.vel = new V3();
    this.dents = look.dents || [];
    [this.front, this.rear] = [m.axles[0].z, m.axles[1].z];
    this.base = this.front - this.rear;
    this.mass = m.mass || 1500;
    this.r = { roll: 0, rv: 0, pitch: 0, pv: 0, y: 0, yv: 0 };
    this.lift = [0, 0, 0, 0]; // each wheel above or below the car's own level
    this.bumps = [0, 0, 0, 0];
    this.hits = 0;
    this.road = road(G);
    this.at = { z: 0, w: 0, x: 0 };
  }
  // on the track at z, facing dir (+1 or -1), w to the side
  place(z, dir, w = 0, v = 0) {
    const p = this.road.at(z, w),
      k = this.road.slope(z);
    this.dir = dir;
    this.at.z = z;
    this.at.w = w;
    this.yaw = Math.atan2(k * dir, dir);
    this.group.position.set(p.x, 0, p.z);
    this.group.rotation.set(0, this.yaw, 0);
    this.v = v; // along the way it looks, backwards is less than nothing
    this.a = 0;
    this.steer = this.turn = this.bend = 0;
    this.want = w; // the part of the track it means to use
    this.ask = v; // and the speed
    this.firm = 2.4; // how hard it may brake for that
    this.pull = 1.5; // and pull away
    this.vel.set(0, 0, 0);
    this.hits = 0;
    Object.assign(this.r, { rv: 0, pv: 0, yv: 0, y: 0 });
    this.ground();
    this.r.pitch = this.lean;
    this.r.roll = this.tip;
    this.pose();
  }
  // where the ground is under the four wheels
  ground() {
    const g = this.group.position,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      A = this.meta.axles,
      L = this.lift;
    let sum = 0;
    for (let i = 0; i < 4; i++) {
      const lx = i & 1 ? -A[i >> 1].x : A[i >> 1].x,
        lz = A[i >> 1].z;
      sum += L[i] = this.G.height(g.x + lx * c + lz * s, g.z - lx * s + lz * c);
    }
    g.y = sum / 4;
    for (let i = 0; i < 4; i++) L[i] -= g.y;
    this.lean = -(L[0] + L[1] - L[2] - L[3]) / 2 / this.base; // nose down is more than nothing
    this.tip = (L[0] + L[2] - L[1] - L[3]) / 2 / (2 * A[0].x);
    const b = this.bumps;
    for (let i = 0; i < 4; i++) {
      b[i] = bump(g.z + (i < 2 ? this.front : this.rear) * c, i & 1);
      // the bumps are felt in the body. The tyre itself stays on the ground one sees, a finger's breadth in the loose stones, and is never above it
      L[i] += 0.25 * b[i] - 0.012;
    }
  }
  update(dt) {
    if (!(dt > 0)) return;
    const g = this.group.position,
      { G, road: R, r } = this,
      ox = g.x,
      oz = g.z;
    // ---- pedals: what is asked for, as fast as a foot moves
    const top = Math.abs(this.ask),
      v0 = this.v,
      gear = Math.abs(v0) > 0.05 ? Math.sign(v0) : this.ask < -0.01 ? -1 : 1;
    let a = clamp((this.ask - v0) / 0.45, -this.firm, this.firm);
    if (Math.abs(this.ask) > Math.abs(v0) && this.ask * v0 >= 0) a = clamp(a, -this.pull, this.pull);
    this.a += clamp(a - this.a, -(this.firm > 5 ? 45 : 14) * dt, (this.v > 0.4 ? 9 : 5) * dt);
    let v = v0 + this.a * dt;
    if (top < 0.02 && (v * v0 <= 0 || Math.abs(v) < 0.05)) {
      v = 0;
      this.a = 0; // the wheels stand: now the body swings back
    }
    this.v = v;
    this.braking =
      top < Math.abs(v0) - 0.15 && this.a * Math.sign(v0 || 1) < -0.7 ? clamp(Math.abs(this.a) / 5, 0.2, 1) : top < 0.02 && Math.abs(v) < 0.4 ? 0.2 : 0;
    // ---- wheel: aims at a point further along the track
    const s = Math.sin(this.yaw),
      c = Math.cos(this.yaw),
      bx = g.x + this.rear * s,
      bz = g.z + this.rear * c, // the rear axle, which only ever rolls
      ahead = clamp(3.6 + Math.abs(v) * 0.75, 4.2, 12),
      here = R.find(bx, bz, this.at),
      p = R.at(here.z + (this.dir * gear * ahead) / Math.hypot(1, R.slope(here.z)), this.want),
      e = (p.x - bx) * c - (p.z - bz) * s,
      d2 = (p.x - bx) ** 2 + (p.z - bz) ** 2;
    const st = clamp(Math.atan((this.base * 2 * e) / d2), -0.56, 0.56);
    if (Math.abs(v) > 0.05) this.steer += clamp(st - this.steer, -0.75 * dt, 0.75 * dt);
    const w = (v * Math.tan(this.steer)) / this.base,
      n = this.yaw + w * dt,
      m = this.yaw + (w * dt) / 2;
    this.yaw = wrap(n);
    this.bend = w;
    g.x = bx + Math.sin(m) * v * dt - this.rear * Math.sin(n);
    g.z = bz + Math.cos(m) * v * dt - this.rear * Math.cos(n);
    this.group.rotation.y = this.yaw;
    this.vel.set((g.x - ox) / dt, 0, (g.z - oz) / dt);
    this.turn = (this.turn + (v * dt) / this.meta.axles[0].r) % (Math.PI * 2);
    // ---- springs
    this.ground();
    const b = this.bumps,
      heavy = clamp(1500 / this.mass, 0.55, 1.5),
      pt = this.lean - this.a * 0.0088 * Math.sqrt(heavy) - (b[0] + b[1] - b[2] - b[3]) / 2 / this.base,
      rt = this.tip + v * w * 0.013 + ((b[0] + b[2] - b[1] - b[3]) / 4 / this.meta.axles[0].x) * 1.3,
      yt = (b[0] + b[1] + b[2] + b[3]) / 4,
      k = Math.max(1, Math.ceil(dt / 0.008)),
      h = dt / k;
    for (let i = 0; i < k; i++) {
      r.pv += (-(110 * heavy + 30) * (r.pitch - pt) - 5.2 * r.pv) * h;
      r.pitch += r.pv * h;
      r.rv += (-(90 * heavy + 25) * (r.roll - rt) - 4.2 * r.rv) * h;
      r.roll += r.rv * h;
      r.yv += (-(95 * heavy + 20) * (r.y - yt) - 4.6 * r.yv) * h;
      r.y += r.yv * h;
    }
    r.pitch = clamp(r.pitch, this.lean - 0.075, this.lean + 0.075);
    r.roll = clamp(r.roll, this.tip - 0.09, this.tip + 0.09);
    r.y = clamp(r.y, -0.055, 0.055);
    R.find(g.x, g.z, this.at);
    this.pose();
  }
  pose() {
    const r = this.r;
    this.body.rotation.set(r.pitch, 0, r.roll);
    this.body.position.y = r.y + (this.shake || 0);
    this.look.place?.(this.turn, this.steer, this.lift);
  }
  local(p, o = new V3()) {
    const g = this.group.position,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      x = p.x - g.x,
      z = p.z - g.z;
    return o.set(x * c - z * s, p.y - g.y, x * s + z * c);
  }
  world(x, y, z, o = new V3()) {
    const g = this.group.position,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return o.set(g.x + x * c + z * s, g.y + y, g.z - x * s + z * c);
  }
  // how deep a circle on the ground is in its box, and which way out
  probe(x, z, r) {
    const l = this.local({ x, y: this.group.position.y, z }),
      dx = Math.abs(l.x) - this.half.x,
      dz = Math.abs(l.z) - this.half.z;
    if (dx > r || dz > r) return null;
    const n = new V3();
    let d;
    if (dx > 0 && dz > 0) {
      d = Math.hypot(dx, dz);
      if (d > r) return null;
      n.set(Math.sign(l.x) * dx, 0, Math.sign(l.z) * dz).divideScalar(d);
    } else if (dx > dz) n.set(Math.sign(l.x), 0, 0), (d = dx);
    else n.set(0, 0, Math.sign(l.z)), (d = dz);
    return { push: r - d, n: n.applyAxisAngle(AY, this.yaw) };
  }
  // p where (world), dir which way the metal is pushed (world), power about 0..1.2, by whom: only told when the car ran into somebody.
  // Returns the place of a window that burst, or null
  hit(p, dir, power, by) {
    const l = this.local(p),
      d = dir.clone().applyAxisAngle(AY, -this.yaw),
      r = this.r,
      m = Math.min(1.6, 1500 / this.mass);
    r.rv -= d.x * 1.7 * power * m;
    r.pv += d.z * 0.9 * power * m;
    r.yv += 0.35 * power * m;
    this.hits++;
    if (power > 0.12)
      this.look.dent?.(
        { x: clamp(l.x, -this.half.x + 0.06, this.half.x - 0.06), y: clamp(l.y, 0.5, 1.4), z: clamp(l.z, -this.half.z + 0.05, this.half.z - 0.05) },
        d,
        0.12 * Math.min(1.2, power),
      );
    let burst = null,
      best = 1.05;
    for (const [id, x, y, z] of this.meta.glass || []) {
      if (id === 22 || this.look.gone?.(id)) continue;
      const lamp = id >= 40,
        q = Math.hypot(l.x - x, (l.y - y) * 0.7, (l.z - z) * 0.8) * (lamp ? 1.9 : 1);
      if (q < best && power > (lamp ? 0.14 : 0.32)) {
        best = q;
        burst = [id, x, y, z];
      }
    }
    if (burst) this.look.hide?.(burst[0]);
    this.onhit?.(p, d, power, by);
    return burst ? this.world(burst[1], burst[2], burst[3]) : null;
  }
  // leaning on it without a blow
  shove(d, k) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    this.r.rv -= (d.x * c - d.z * s) * k * 0.6;
  }
}
