// What elk say to each other with neck, ears and forelegs: herding, courting, "not now", "mine", a nose laid against a neighbour.
// A layer over the rig's own poses: name a gesture every tick and it comes in softly, stop naming it and it goes.
import { D, clamp, lerp, ss, wrap } from './elk-math.js';

// each fills the wanted values: neck and head in degrees against the horizon, yaw and roll of the head in degrees,
// jaw open, ears -1 back .. 1 forward, drop of the trunk in metres, lat and tilt = how far the trunk leans over to a side (metres, degrees).
// t = seconds into the gesture, q = the rig's own clock, k = what was said along with it: { side, head, roll, tongue }
const SAY = {
  // the bull drives cows with his neck stretched low, nose up, antlers laid along his back
  herd(o, t, q, k) {
    o.neck = (k?.neck ?? 10) + 1.5 * Math.sin(q * 1.1);
    o.head = (k?.pitch ?? -2) + 2 * Math.sin(q * 0.8 + 1);
    o.roll = 3 * Math.sin(q * 0.9);
    o.ear = -0.6;
    o.drop = -0.035;
  },
  // the same line, but asking: higher, softer, the tongue working
  court(o, t, q) {
    o.neck = 15 + 2 * Math.sin(q * 0.7);
    o.head = 3 + 2 * Math.sin(q * 0.9 + 1);
    o.jaw = 2.5 + 2.5 * Math.max(0, Math.sin(q * 9)) * (Math.sin(q * 0.8) > 0.1 ? 1 : 0);
    o.ear = 0.35;
    o.drop = -0.015;
  },
  // a cow who wants to be left alone: head low, swinging from side to side, the jaw working
  refuse(o, t, q) {
    o.neck = -4 + 3 * Math.sin(q * 2.1);
    o.head = -22;
    o.yaw = 17 * Math.sin(t * 3.3);
    o.jaw = 6 * Math.max(0, Math.sin(q * 11));
    o.ear = -0.55;
  },
  // "this grass is mine": ears flat, chin up
  threat(o, t, q) {
    o.neck = 46;
    o.head = 4;
    o.ear = -1;
    o.jaw = 3;
  },
  // she stands and waits for him
  wait(o, t, q) {
    o.neck = 33 + 1.5 * Math.sin(q * 0.6);
    o.head = -20;
    o.ear = 0.5;
  },
  // she stands for him: head a little low and forward, ears loose
  content(o, t, q) {
    o.neck = 22 + 1.5 * Math.sin(q * 0.5);
    o.head = -27 + 1.5 * Math.sin(q * 0.7);
    o.ear = -0.2;
  },
  // she leans over to him: cheek and neck towards his side, eyes half shut, now and then a few slow turns of the jaw
  lean(o, t, q, k) {
    const s = k?.side || 1;
    o.neck = 20 + 2 * Math.sin(q * 0.6);
    o.head = -30 + 2 * Math.sin(q * 0.8);
    o.yaw = s * (k?.turn ?? 12) + 2 * Math.sin(q * 0.9);
    o.roll = -7 * s;
    o.jaw = Math.sin(q * 0.7) > 0 ? 2 + 2.5 * Math.sin(q * 6.2) : 0;
    o.ear = -0.25;
    o.lat = 0.035 * s;
    o.tilt = 1.6 * s;
  },
  // come on then: head low, shaking it from side to side
  play(o, t, q) {
    o.neck = 6 + 5 * Math.sin(q * 5.2);
    o.head = -40;
    o.yaw = 20 * Math.sin(q * 7.5);
    o.roll = 14 * Math.sin(q * 7.5 + 1);
    o.ear = -0.1;
  },
  // she throws her head up
  flinch(o, t, q) {
    o.neck = 52;
    o.head = -16;
    o.ear = 0.9;
  },
  // head carried high, looking ahead
  proud(o, t, q) {
    o.neck = 44;
    o.head = -22;
    o.ear = 0.4;
  },
  // the lip curls, the nose goes up, and he thinks about what he smelled
  curl(o, t, q) {
    const w = ss(0, 0.9, t);
    o.neck = lerp(-46, 33, ss(1.0, 1.9, t));
    o.head = lerp(-70, 17, ss(1.1, 2.1, t));
    o.yaw = 7 * Math.sin(t * 1.3) * ss(2, 2.6, t);
    o.jaw = 4 * ss(1.8, 2.3, t);
    o.ear = -0.2 * w;
  },
  // chewing the cud with nothing to do
  cud(o, t, q) {
    o.neck = 24 + 2 * Math.sin(q * 0.33);
    o.head = -30 + 2 * Math.sin(q * 0.5);
    o.jaw = 4 + 4 * Math.sin(q * 6.2);
    o.yaw = 3 * Math.sin(q * 6.2 + 1.2);
    o.ear = -0.15;
  },
  // a short call: the head comes up, the mouth opens
  mew(o, t, q) {
    const k = Math.sin(Math.PI * clamp(t / 0.8, 0, 1));
    o.neck = 38 + 5 * k;
    o.head = -24 + 14 * k;
    o.jaw = 11 * k;
    o.ear = 0.2;
  },
  // two calves put their foreheads together
  butt(o, t, q) {
    o.neck = -2 + 4 * Math.sin(q * 5.1);
    o.head = -74 + 5 * Math.sin(q * 4.3);
    o.roll = 9 * Math.sin(q * 3.7);
    o.ear = -0.7;
    o.drop = -0.03;
  },
  // head stretched out towards something new
  curious(o, t, q) {
    o.neck = 17 + 5 * Math.sin(q * 1.7);
    o.head = -8 + 4 * Math.sin(q * 2.3);
    o.ear = 1;
    o.jaw = 0;
  },
  // nose laid against something: neck and yaw are found by reaching, see below
  reach(o, t, q) {
    o.ear = 0.3;
  },
  // the same with the tongue: hair is licked the way it lies
  lick(o, t, q) {
    o.ear = 0.1;
    o.jaw = 1.5;
  },
  // pressed into the grass, chin on the ground
  flat(o, t, q) {
    o.neck = -38;
    o.head = -18;
    o.ear = -0.8;
    o.drop = -0.1;
  },
  nurse(o, t, q) {
    o.jaw = 3 + 3 * Math.sin(q * 12);
    o.ear = 0;
  },
};

// nostrils, eyelids, lips and tongue that go with it, where the rig has them
const FACE = {
  court: { tongue: 0.7, sniff: 0.3 },
  content: { shut: 0.4 },
  lean: { shut: 0.6 },
  lick: { tongue: 1, shut: 0.3 },
  curl: { curl: 1, shut: 0.4 },
  curious: { sniff: 0.9 },
  reach: { sniff: 0.5, shut: 0.25 },
  cud: { shut: 0.25 },
};

export class Gestures {
  constructor(h) {
    const r = (this.r = h.e.rig),
      A = r.acts,
      pose = A.pose,
      steer = A.steer;
    this.h = h;
    this.name = null;
    this.live = 0;
    this.w = 0;
    this.t = 0;
    this.o = { neck: 30, head: -28, yaw: 0, roll: 0, jaw: 0, ear: 0, drop: 0, lat: 0, tilt: 0 };
    this.v = { ...this.o };
    this.aim = null; // { x, y, z } in the world for the nose
    this.lead = null; // (c, dt) => …: takes over the feet for a moment
    this.kick = 0;
    this.tremble = 0; // 0..1, for the very young
    A.pose = (po, dt) => {
      pose.call(A, po, dt);
      this.lay(po, dt);
    };
    A.steer = (c, dt, inp) => {
      steer.call(A, c, dt, inp);
      this.lead?.(c, dt, inp);
    };
  }
  // k = how strongly 0..1; at = a point in the world the nose goes to; o = { head } for its pitch meanwhile
  say(name, k = 1, at = null, o = null) {
    if (name !== this.name) {
      this.t = 0;
      if (at && !this.aim) {
        this.rn = this.r.s.neck;
        this.ry = (this.r.s.ay || 0) + this.gaze();
      }
    }
    this.name = name;
    this.live = 0.07; // seconds it lasts unless it is said again
    this.k = k;
    this.aim = at;
    this.opt = o;
  }
  // a foreleg strikes out at whoever stands too close
  strike(side = 1) {
    if (!this.kick) {
      this.kick = 0.0001;
      this.leg = this.r.legs[side > 0 ? 1 : 3];
    }
  }
  lay(po, dt) {
    const r = this.r,
      busy = r.dead || (r.mode && !(r.mode === 'act' && this.opt?.over)),
      on = this.live > 0 && !busy && !!this.name; // a gesture that was cut short has no name left
    this.w += ((on ? this.k : 0) - this.w) * (1 - Math.exp(-(on ? 4.2 : 6) * dt));
    this.live -= dt;
    this.legs(dt, busy);
    if (this.tremble > 0.01) {
      // legs that shake under the weight
      const t = r.time,
        k = this.tremble;
      po.lat += k * (0.007 * Math.sin(t * 43) + 0.012 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
      po.roll += k * D * (0.7 * Math.sin(t * 39 + 1) + 1.6 * Math.sin(t * 3.7));
      po.act += k * (0.005 * Math.sin(t * 51) - 0.012);
    }
    if (this.w < 0.004) {
      if (!on) this.name = null;
      return;
    }
    const o = this.o,
      v = this.v;
    this.t += dt;
    if (on) {
      o.yaw = o.roll = o.jaw = o.ear = o.drop = o.lat = o.tilt = 0;
      SAY[this.name](o, this.t, r.time, this.opt);
      if (this.aim) this.find(o, dt);
      if (this.opt?.roll) o.roll += this.opt.roll;
    }
    const k = 1 - Math.exp(-9 * dt);
    if (this.w < 0.03) Object.assign(v, o);
    for (const n in v) v[n] += (o[n] - v[n]) * k;
    const w = this.w;
    po.neck = lerp(po.neck, v.neck, w);
    po.head = lerp(po.head, v.head, w);
    po.lookY += v.yaw * w;
    po.lookR += v.roll * w;
    po.jaw = lerp(po.jaw, v.jaw, w);
    po.ear = lerp(po.ear, v.ear, w);
    po.act += v.drop * w;
    po.lat += v.lat * w;
    po.roll += v.tilt * D * w;
    if (this.aim) po.aw = Math.max(po.aw, w);
    // and what the face has to say about it
    const f = r.acts.f,
      F = FACE[this.name];
    if (f && F)
      for (const n in F) {
        // the tongue flicks in and out by itself, or goes with the stroke of a lick
        const k = n !== 'tongue' ? 1 : (this.opt?.tongue ?? Math.max(0, Math.sin(r.time * 9)) * (Math.sin(r.time * 0.8) > 0.1 ? 1 : 0));
        f[n] = Math.max(f[n] || 0, F[n] * w * k);
      }
  }
  // where his eyes had led his head before, degrees: it fades slowly, and a nose that goes somewhere has to know
  gaze() {
    return ((this.r.s.look || 0) * 0.92) / D;
  }
  // brings the nose to a point: measures where it is and turns the neck by the difference, a little every tick
  find(o, dt) {
    const r = this.r,
      s = this.h.s,
      a = this.aim,
      p = r.P[r.ix.neck1],
      n = this.nose((this.n ??= { x: 0, y: 0, z: 0 })),
      tx = a.x / s - p.x,
      ty = a.y / s - p.y,
      tz = a.z / s - p.z,
      nx = n.x / s - p.x,
      ny = n.y / s - p.y,
      nz = n.z / s - p.z,
      td = Math.hypot(tx, tz),
      nd = Math.hypot(nx, nz),
      up = (Math.atan2(ty, td) - Math.atan2(ny, nd)) / D,
      turn = wrap(Math.atan2(tx, tz) - Math.atan2(nx, nz)) / D;
    // once the muzzle lies on somebody's coat the body steers it by itself, and two who steer pull each other round
    const T = r.acts.hand,
      k = T?.who ? 1 - 0.92 * T.w : 1;
    this.rn = clamp((this.rn ?? 20) + clamp(up, -22, 22) * 3.2 * k * dt, -66, 66);
    this.ry = clamp((this.ry ?? 0) + clamp(turn, -26, 26) * 3.0 * k * dt, -82, 82);
    this.short = Math.hypot(tx, ty, tz) - Math.hypot(nx, ny, nz); // how much further the body has to come
    this.miss = Math.hypot(tx - nx, ty - ny, tz - nz) * s;
    o.neck = this.rn;
    o.yaw = this.ry - this.gaze();
    o.head = this.opt?.head ?? clamp(this.rn - 48, -80, 10);
  }
  // the tip of the nose, in the world
  nose(out) {
    const r = this.r,
      i = r.ix.head,
      q = r.Q[i],
      p = r.P[i],
      a = -32 * D,
      u = 0.5,
      z = u * Math.cos(a) + 0.015,
      y = u * Math.sin(a) + 0.01,
      s = this.h.s,
      // turned by q
      tx = 2 * (q.y * z - q.z * y),
      ty = -2 * q.x * z,
      tz = 2 * q.x * y;
    out.x = (q.w * tx + q.y * tz - q.z * ty + p.x) * s;
    out.y = (y + q.w * ty + q.z * tx - q.x * tz + p.y) * s;
    out.z = (z + q.w * tz + q.x * ty - q.y * tx + p.z) * s;
    return out;
  }
  legs(dt, busy) {
    if (!this.kick) return;
    const L = this.leg,
      t = (this.kick += dt);
    if (busy || t > 0.66 || this.r.v > 1.2) {
      L.hold = null;
      this.kick = 0;
      return;
    }
    const H = (L.hold ||= { x: L.n.x, y: 0, z: 0.6, beta: 0, past: 0, sw: 1, rate: 16 });
    if (t < 0.24) Object.assign(H, { y: 0.52, z: L.n.z + 0.16, beta: 1.3, past: 1.0 });
    else if (t < 0.42) Object.assign(H, { y: 0.6, z: L.n.z + 0.62, beta: 0.2, past: 0.2, sw: 0.2, rate: 22 });
    else Object.assign(H, { y: 0.02, z: L.n.z + 0.3, beta: 0, past: 0, sw: 0.4, rate: 16 });
  }
}
