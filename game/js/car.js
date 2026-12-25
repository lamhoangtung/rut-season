// The old white off-roader that stands beside the track all year. It never drives, but it rocks on its springs, dents, loses its glass
// and sulks about it. It is there from the first picture on: its model is the only one that comes with the page.
import * as THREE from 'three';
import { META, DATA } from '../assets/cars/boxy.js';
import { CarModel, unpack, unzip } from './car-model.js';
import { Vehicle } from './car-drive.js';
import { makeCloth } from './car-light.js';
import { height, roadX } from './land.js';
import { clamp } from './elk-math.js';
const V3 = THREE.Vector3,
  AY = new V3(0, 1, 0),
  HALF = META.half,
  raw = await unzip(DATA);

export class Car extends Vehicle {
  constructor(x, y, z, yaw) {
    // tests put it on a floor of their own
    const real = Math.abs(y - height(x, z)) < 0.2;
    super({ height: real ? height : () => y, roadX }, '4x4', new CarModel(META, unpack(META, raw)));
    this.group.position.set(x, y, z);
    this.yaw = yaw;
    this.v = this.turn = 0;
    this.steer = -0.12; // left the way it was parked
    this.alarm = this.beep = 0;
    this.far = this.eye = 0; // metres to the player and to the eye, told by js/traffic.js
    this.ground();
    this.r.pitch = this.lean;
    this.r.roll = this.tip;
    this.pose();
    // its own shade on the ground, until js/car-light.js lays one for all cars
    const cloth = (this.shade = makeCloth(1, this.G.height));
    cloth.userData.lay(this);
    cloth.userData.done();
    this.group.add(cloth);
  }
  get yaw() {
    return this.group.rotation.y;
  }
  set yaw(a) {
    this.group.rotation.y = a;
  }
  local(p, o = new V3()) {
    return this.group.worldToLocal(o.copy(p));
  }
  // how deep a circle on the ground is in its box, and which way out
  probe(x, z, r) {
    const l = this.local(new V3(x, this.group.position.y, z)),
      dx = Math.abs(l.x) - HALF.x,
      dz = Math.abs(l.z) - HALF.z;
    if (dx > r || dz > r) return null;
    const n = new V3();
    let d;
    if (dx > 0 && dz > 0) {
      d = Math.hypot(dx, dz);
      if (d > r) return null;
      n.set(Math.sign(l.x) * dx, 0, Math.sign(l.z) * dz).divideScalar(d);
    } else if (dx > dz) n.set(Math.sign(l.x), 0, 0), (d = dx);
    else n.set(0, 0, Math.sign(l.z)), (d = dz);
    return { push: r - d, n: n.applyAxisAngle(AY, this.group.rotation.y) };
  }
  hit(p, dir, power, by) {
    this.alarm = 9;
    return super.hit(p, dir, power, by);
  }
  update(dt, snd, pan, near) {
    const r = this.r,
      L = this.look,
      n = Math.max(1, Math.ceil(dt / 0.008)),
      h = dt / n;
    for (let i = 0; i < n; i++) {
      r.pv += (-150 * (r.pitch - this.lean) - 5.4 * r.pv) * h;
      r.pitch += r.pv * h;
      r.rv += (-120 * (r.roll - this.tip) - 4.4 * r.rv) * h;
      r.roll += r.rv * h;
      r.yv += (-130 * r.y - 5 * r.yv) * h;
      r.y += r.yv * h;
    }
    r.pitch = clamp(r.pitch, this.lean - 0.1, this.lean + 0.1);
    r.roll = clamp(r.roll, this.tip - 0.15, this.tip + 0.15);
    r.y = clamp(r.y, -0.055, 0.055);
    this.pose();
    if (this.alarm > 0) {
      this.alarm -= dt;
      this.beep -= dt;
      if (this.beep < 0) {
        this.beep = 0.72;
        snd?.horn?.(near, pan);
      }
    }
    // everything it has blinks in time with the horn
    const on = this.alarm > 0 && this.beep > 0.34;
    this.braking = on ? 0.5 : 0;
    L.lamp(1, on ? 1.2 : 0);
    L.lamp(2, on ? 1.6 : 0);
    L.lamp(4, on ? 2.4 : 0);
    L.lamp(5, on ? 2.4 : 0);
    if (L.level ? this.eye < 31 : this.eye > 36) L.detail(L.level ? 0 : 1);
  }
}
