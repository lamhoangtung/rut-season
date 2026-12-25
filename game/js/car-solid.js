// A car as a solid thing: how far any point in the world is from its bodywork, which way is out, and how fast that bodywork is moving.
// The distances come from a grid measured once per model (it is in the model's file), in centimetres, right half only.
const bytes = s => (typeof s === 'string' ? new Int8Array(Uint8Array.from(atob(s), c => c.charCodeAt(0)).buffer) : s);
const known = new Map(),
  NOTHING = { h: 1, o: [0, 0, 9e3], n: [2, 2, 2], cm: new Int8Array(8).fill(120) }; // a car without a shape is nowhere
// a model's grid: { FIELD, CM }, or { h, o, n, cm }, the numbers as text or as bytes
function fieldOf(f) {
  const F = f?.FIELD ?? (f?.n ? f : NOTHING),
    cm = f?.FIELD ? f.CM : (F.cm ?? F.CM);
  let q = known.get(cm);
  if (!q) known.set(cm, (q = { h: F.h, ox: F.o[0], oy: F.o[1], oz: F.o[2], nx: F.n[0], ny: F.n[1], nz: F.n[2], d: bytes(cm) }));
  return q;
}
const STEP = 0.1; // metres a car may go before everybody near it is looked at again

export class Shell {
  constructor(car) {
    this.car = car;
    this.f = fieldOf(car.field);
    const h = car.half ?? { x: 0.98, z: 2.28 };
    this.hx = h.x;
    this.hz = h.z;
    this.reach = Math.hypot(h.x, h.z);
    this.top = this.f.oy + this.f.h * this.f.ny;
    this.vx = this.vz = this.w = 0; // world speed, and how fast it turns
    this.v = 0;
    this.steps = 1;
    this.back = 0; // seconds: how far back on its way it is looked at
    this.x = car.group.position.x;
    this.z = car.group.position.z;
    this.yaw = car.group.rotation.y;
    this.pose();
  }
  // once a frame, after the car has moved
  track(dt) {
    const g = this.car.group,
      p = g.position,
      V = this.car.vel,
      jump = Math.hypot(p.x - this.x, p.z - this.z) > 60 * dt + 0.5; // it was put somewhere else
    if (dt > 0) {
      this.vx = V ? V.x : jump ? 0 : (p.x - this.x) / dt;
      this.vz = V ? V.z : jump ? 0 : (p.z - this.z) / dt;
      const a = g.rotation.y - this.yaw;
      this.w = jump ? 0 : Math.atan2(Math.sin(a), Math.cos(a)) / dt;
    }
    this.v = Math.hypot(this.vx, this.vz);
    this.x = p.x;
    this.z = p.z;
    this.yaw = g.rotation.y;
    this.dt = dt;
    this.steps = Math.min(8, Math.max(1, Math.ceil((this.v * dt) / STEP)));
    this.at(1);
  }
  // looks at the car where it was at this part of the frame, 1 = now
  at(k) {
    this.back = (1 - k) * (this.dt || 0);
    this.pose();
  }
  pose() {
    const a = this.yaw - this.w * this.back;
    this.cx = this.x - this.vx * this.back;
    this.cy = this.car.group.position.y;
    this.cz = this.z - this.vz * this.back;
    this.c = Math.cos(a);
    this.s = Math.sin(a);
  }
  near(x, z, r) {
    return Math.abs(x - this.x) < this.reach + r + this.v * (this.dt || 0) && Math.abs(z - this.z) < this.reach + r + this.v * (this.dt || 0);
  }
  // speed of its bodywork at a world point
  speed(x, z, o) {
    o.x = this.vx + this.w * (z - this.cz);
    o.z = this.vz - this.w * (x - this.cx);
    return o;
  }
  // metres to the bodywork at a world point (negative inside), with the way out
  dist(X, Y, Z, o) {
    const { f, c, s } = this,
      { d: cm, nx: NX, ny: NY, nz: NZ, h: H } = f,
      dx = X - this.cx,
      dz = Z - this.cz,
      lx = dx * c - dz * s,
      ly = Y - this.cy,
      lz = dx * s + dz * c,
      sg = lx < 0 ? -1 : 1,
      x = (Math.abs(lx) - f.ox) / H,
      y = Math.max(0, ly - f.oy) / H,
      z = (lz - f.oz) / H;
    o.d = 9;
    if (x >= NX - 1 || y >= NY - 1 || z < 0 || z >= NZ - 1) return o;
    const i = x | 0,
      j = y | 0,
      l = z | 0,
      u = x - i,
      v = y - j,
      w = z - l,
      a = i + NX * (j + NY * l),
      Zz = NX * NY,
      p000 = cm[a],
      p100 = cm[a + 1],
      p010 = cm[a + NX],
      p110 = cm[a + NX + 1],
      p001 = cm[a + Zz],
      p101 = cm[a + Zz + 1],
      p011 = cm[a + Zz + NX],
      p111 = cm[a + Zz + NX + 1],
      x00 = p000 + (p100 - p000) * u,
      x10 = p010 + (p110 - p010) * u,
      x01 = p001 + (p101 - p001) * u,
      x11 = p011 + (p111 - p011) * u,
      y0 = x00 + (x10 - x00) * v,
      y1 = x01 + (x11 - x01) * v,
      gx = ((p100 - p000) * (1 - v) * (1 - w) + (p110 - p010) * v * (1 - w) + (p101 - p001) * (1 - v) * w + (p111 - p011) * v * w) * sg * 0.01,
      gz = (y1 - y0) * 0.01;
    let d = (y0 + (y1 - y0) * w) * 0.01;
    o.x = gx * c + gz * s;
    o.y = ((x10 - x00) * (1 - w) + (x11 - x01) * w) * 0.01;
    o.z = -gx * s + gz * c;
    const dents = this.car.dents;
    if (dents)
      for (let q = 0; q < dents.length; q++) {
        const e = dents[q],
          r = Math.hypot(lx - e.x, (ly - e.y) * 1.25, lz - e.z) / 0.58;
        if (r < 1) d += e.k * (1 - r) ** 1.4;
      }
    o.d = d;
    return o;
  }
  // the side of the car a point is nearest to: which way is out on the level
  side(X, Z, o) {
    const { c, s } = this,
      dx = X - this.cx,
      dz = Z - this.cz,
      lx = dx * c - dz * s,
      lz = dx * s + dz * c,
      ex = Math.abs(lx) - this.hx,
      ez = Math.abs(lz) - this.hz;
    let nx = 0,
      nz = 0;
    if (ex > 0 && ez > 0) {
      const l = Math.hypot(ex, ez);
      nx = (Math.sign(lx) * ex) / l;
      nz = (Math.sign(lz) * ez) / l;
    } else if (ex > ez) nx = Math.sign(lx) || 1;
    else nz = Math.sign(lz) || 1;
    o.x = nx * c + nz * s;
    o.z = -nx * s + nz * c;
    return o;
  }
}
