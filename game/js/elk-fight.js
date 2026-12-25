// Fighting: blows with the antlers, the shoulder and the hooves, dodging, bracing, taking a blow, and going down.
// Works on a rig: steer() may change where and how fast it wants to go, pose() lays the pose over the gait. Who fights whom, what a blow
// does and when an animal gives up is decided in rival.js; that nobody ends up inside anybody is seen to in contact.js.
import { Vector3 as V3 } from 'three';
import { D, clamp, lerp, ss, track, wrap } from './elk-math.js';
import { Limp } from './elk-limp.js';
import { HEAD, NECK, TRUNK } from './elk-hull.js';

// k(t, v, t, v, …): a smooth curve through these moments
const k = (...a) => {
  const p = [];
  for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]);
  return track(p);
};
const O = () => 0;
// Every blow gathers, lands and comes back. T = all of it, hit = when it can land, part = what lands.
// neck and head in degrees against the horizon, yaw and roll of the head towards the side of the blow, act = trunk up or down,
// dx = weight forward, pitch = front up, lean = trunk towards the side of the blow, go = speed along the body
const DIP = [16, 14, 26]; // degrees neck and head go deeper for a low target
export const MOVES = {
  jab: {
    T: 0.68,
    hit: [0.14, 0.4],
    part: 'horn',
    w: k(0, 0, 0.09, 1, 0.46, 1, 0.68, 0),
    neck: k(0, 30, 0.12, 16, 0.24, -12, 0.35, -7, 0.52, 20, 0.68, 33),
    head: k(0, -30, 0.12, -82, 0.24, -101, 0.35, -90, 0.52, -42, 0.68, -28),
    yaw: k(0, 0, 0.12, -5, 0.27, 9, 0.5, 2, 0.68, 0),
    roll: k(0, 0, 0.12, 7, 0.27, -11, 0.5, 0, 0.68, 0),
    act: k(0, 0, 0.13, -0.06, 0.27, -0.09, 0.45, -0.02, 0.68, 0),
    dx: k(0, 0, 0.11, -0.12, 0.24, 0.24, 0.38, 0.12, 0.68, 0),
    pitch: k(0, 0, 0.12, 2, 0.26, -6, 0.46, 2, 0.68, 0),
    lean: O,
    go: k(0, 0, 0.08, -0.5, 0.18, 3.4, 0.32, 0.9, 0.5, 0),
  },
  hook: {
    T: 1.02,
    hit: [0.25, 0.62],
    part: 'horn',
    w: k(0, 0, 0.13, 1, 0.7, 1, 1.02, 0),
    neck: k(0, 30, 0.2, 2, 0.32, -12, 0.46, 2, 0.6, 26, 0.76, 38, 1.02, 33),
    head: k(0, -30, 0.2, -88, 0.32, -102, 0.46, -88, 0.6, -52, 0.76, -22, 1.02, -28),
    yaw: k(0, 0, 0.21, -26, 0.29, -24, 0.5, 40, 0.62, 36, 0.8, 10, 1.02, 0),
    roll: k(0, 0, 0.21, 22, 0.3, 18, 0.5, -34, 0.64, -26, 0.85, -4, 1.02, 0),
    act: k(0, 0, 0.21, -0.1, 0.36, -0.12, 0.56, -0.02, 0.8, 0.01, 1.02, 0),
    dx: k(0, 0, 0.2, -0.1, 0.4, 0.2, 0.6, 0.12, 1.02, 0),
    pitch: k(0, 0, 0.2, -3, 0.34, -6, 0.58, 4, 0.8, 1, 1.02, 0),
    lean: k(0, 0, 0.21, -5, 0.46, 8, 0.7, 3, 1.02, 0),
    go: k(0, 0, 0.12, -0.5, 0.26, 2.6, 0.42, 1.8, 0.6, 0.2, 0.8, 0),
  },
  gore: {
    T: 1.24,
    hit: [0.36, 0.76],
    part: 'horn',
    w: k(0, 0, 0.16, 1, 0.86, 1, 1.24, 0),
    neck: k(0, 30, 0.22, -16, 0.38, -32, 0.5, -10, 0.62, 30, 0.78, 47, 0.95, 42, 1.24, 33),
    head: k(0, -30, 0.22, -92, 0.38, -108, 0.5, -92, 0.62, -50, 0.78, -14, 0.95, -18, 1.24, -28),
    yaw: k(0, 0, 0.36, -6, 0.6, 12, 0.85, 3, 1.24, 0),
    roll: k(0, 0, 0.36, 9, 0.6, -14, 0.85, -2, 1.24, 0),
    act: k(0, 0, 0.24, -0.12, 0.4, -0.15, 0.6, 0.03, 0.75, 0.05, 1.0, -0.02, 1.24, 0),
    dx: k(0, 0, 0.3, -0.1, 0.5, 0.18, 0.7, 0.2, 1.24, 0),
    pitch: k(0, 0, 0.26, -5, 0.4, -7, 0.6, 9, 0.76, 11, 1.0, 1, 1.24, 0),
    lean: O,
    go: k(0, 0, 0.3, -0.2, 0.46, 2.8, 0.62, 1.6, 0.8, 0),
  },
  barge: {
    T: 0.92,
    hit: [0.14, 0.66],
    part: 'body',
    w: k(0, 0, 0.12, 1, 0.55, 1, 0.92, 0),
    neck: k(0, 32, 0.16, 46, 0.36, 40, 0.6, 34, 0.92, 34),
    head: k(0, -28, 0.16, -18, 0.36, -12, 0.6, -22, 0.92, -28),
    yaw: k(0, 0, 0.16, 6, 0.34, -30, 0.6, -12, 0.92, 0),
    roll: k(0, 0, 0.16, -4, 0.34, 14, 0.6, 4, 0.92, 0),
    act: k(0, 0, 0.13, -0.09, 0.32, -0.05, 0.5, -0.07, 0.92, 0),
    dx: O,
    pitch: O,
    lean: k(0, 0, 0.13, -7, 0.32, 9, 0.5, 5, 0.92, 0),
    go: k(0, 0, 0.2, 0.6, 0.6, 0),
  },
  strike: {
    T: 1.3,
    hit: [0.36, 0.92],
    part: 'fore',
    w: k(0, 0, 0.16, 1, 0.95, 1, 1.3, 0),
    neck: k(0, 30, 0.2, 40, 0.45, 40, 0.8, 34, 1.0, 26, 1.3, 32),
    head: k(0, -28, 0.2, -2, 0.45, 2, 0.8, -14, 1.0, -26, 1.3, -28),
    yaw: O,
    roll: k(0, 0, 0.45, 5, 0.7, -5, 1.3, 0),
    act: O,
    dx: k(0, 0, 0.2, -0.12, 0.6, 0.02, 1.3, 0),
    pitch: k(0, 0, 0.12, -4, 0.4, 21, 0.62, 23, 0.84, 12, 1.0, -2, 1.3, 0),
    lean: O,
    go: k(0, 0, 0.3, 0.9, 0.7, 0.9, 0.95, 0),
  },
  kick: {
    T: 0.86,
    hit: [0.17, 0.44],
    part: 'hind',
    w: k(0, 0, 0.1, 1, 0.5, 1, 0.86, 0),
    neck: k(0, 30, 0.14, 8, 0.3, 2, 0.5, 20, 0.86, 32),
    head: k(0, -28, 0.14, -30, 0.3, -16, 0.5, -26, 0.86, -28),
    yaw: k(0, 0, 0.14, 24, 0.3, 14, 0.6, 0, 0.86, 0),
    roll: O,
    act: O,
    dx: k(0, 0, 0.12, -0.06, 0.3, 0.12, 0.86, 0),
    pitch: k(0, 0, 0.1, 3, 0.27, -13, 0.4, -10, 0.6, 2, 0.86, 0),
    lean: O,
    go: k(0, 0, 0.09, -1.6, 0.26, -1.1, 0.38, 0.2, 0.6, 0.6, 0.86, 0), // backs into it
  },
  // comes on, stops short, takes it back
  feint: {
    T: 0.74,
    hit: null,
    part: null,
    w: k(0, 0, 0.1, 1, 0.42, 1, 0.74, 0),
    neck: k(0, 30, 0.16, 4, 0.28, -2, 0.46, 30, 0.74, 36),
    head: k(0, -30, 0.16, -80, 0.28, -84, 0.46, -40, 0.74, -26),
    yaw: k(0, 0, 0.2, -14, 0.4, 6, 0.74, 0),
    roll: k(0, 0, 0.2, 14, 0.4, -4, 0.74, 0),
    act: k(0, 0, 0.18, -0.08, 0.36, -0.03, 0.74, 0),
    dx: k(0, 0, 0.16, 0.14, 0.34, -0.1, 0.74, 0),
    pitch: k(0, 0, 0.18, -4, 0.4, 3, 0.74, 0),
    lean: O,
    go: k(0, 0, 0.12, 2.4, 0.24, 1, 0.38, -1.6, 0.6, -0.4, 0.74, 0),
  },
  // the end of a charge: everything behind the antlers, then the head comes up out of it
  charge: {
    T: 0.95,
    hit: [-9, 0.42],
    part: 'horn',
    w: k(0, 1, 0.6, 1, 0.95, 0),
    neck: k(0, -9, 0.14, -13, 0.3, 2, 0.46, 28, 0.62, 38, 0.95, 33),
    head: k(0, -99, 0.14, -103, 0.3, -84, 0.46, -42, 0.62, -20, 0.95, -28),
    yaw: k(0, 0, 0.12, -6, 0.34, 18, 0.6, 6, 0.95, 0),
    roll: k(0, 0, 0.12, 8, 0.34, -20, 0.6, -3, 0.95, 0),
    act: k(0, -0.1, 0.1, -0.13, 0.3, -0.07, 0.6, 0.01, 0.95, 0),
    dx: k(0, 0.08, 0.12, 0.16, 0.4, 0.06, 0.95, 0),
    pitch: k(0, -4, 0.1, -8, 0.36, 4, 0.6, 2, 0.95, 0),
    lean: O,
    go: k(0, 5, 0.16, 3.4, 0.34, 1, 0.6, 0.4, 0.95, 0),
  },
};
const HOP = { side: 1.75, back: 1.9 }; // metres
// how an animal goes down, by its last wound: over the forelegs, back onto the haunches, or after a few more strides
// knees: when the first joints reach the ground, thud: when the ribs do
const FALLS = {
  fore: {
    roll: k(0, 0, 0.35, 3, 0.62, 10, 0.88, 38, 1.12, 78, 1.24, 90, 1.38, 85, 1.56, 88),
    pitch: k(0, 0, 0.1, -4, 0.3, -15, 0.55, -17, 0.85, -10, 1.15, 0),
    k: k(0, 0, 0.1, 0.1, 0.3, 0.4, 0.55, 0.48, 0.84, 0.74, 1.1, 0.97, 1.23, 1),
    lat: k(0, 0, 0.5, 0.04, 1.12, 0.34, 1.42, 0.4),
    leg: [0.08, 0.62],
    knees: 0.44,
    thud: 1.16,
    stop: 3.4,
  },
  sit: {
    roll: k(0, 0, 0.4, -3, 0.8, 8, 1.08, 38, 1.34, 78, 1.47, 91, 1.62, 86, 1.8, 88),
    pitch: k(0, 0, 0.25, 6, 0.6, 16, 0.95, 13, 1.38, 0),
    k: k(0, 0, 0.25, 0.1, 0.6, 0.38, 0.95, 0.66, 1.32, 0.97, 1.46, 1),
    lat: k(0, 0, 0.7, -0.03, 1.36, 0.34, 1.66, 0.4),
    leg: [0.86, 0.78],
    knees: 0.72,
    thud: 1.38,
    stop: 3.4,
  },
  run: {
    roll: k(0, 0, 0.95, 4, 1.25, 16, 1.5, 48, 1.7, 80, 1.8, 91, 1.94, 85, 2.1, 88),
    pitch: k(0, 0, 0.75, -3, 1.0, -15, 1.2, -16, 1.45, -9, 1.74, 0),
    k: k(0, 0, 0.74, 0.04, 1.0, 0.38, 1.2, 0.48, 1.45, 0.76, 1.7, 0.97, 1.8, 1),
    lat: k(0, 0, 1.1, 0.04, 1.7, 0.3, 2, 0.36),
    leg: [0.78, 1.22],
    knees: 1.08,
    thud: 1.74,
    stop: 2.2,
  },
  // swept off its feet by something heavy
  thrown: {
    roll: k(0, 0, 0.12, 10, 0.34, 46, 0.6, 84, 0.72, 90, 0.86, 84, 1.05, 88),
    pitch: k(0, 0, 0.2, -5, 0.6, 0),
    k: k(0, 0, 0.05, 1),
    lat: k(0, 0, 0.6, 0.34, 0.9, 0.4),
    leg: [0.02, 0.05],
    thud: 0.66,
    stop: 6,
  },
};
const GRAB = 10; // how hard the ground brakes a body that slides over it, m/s²
// pitch of the five bones of a leg in radians: on its knees, and lying (upper leg, lower leg)
const KNEEL = [0.12, -0.02, 1.42, 1.72, 2.0];
const LIMP = {
  fore: [-0.35, -0.42, -0.02, 0.3, 0.42],
  fore2: [0.0, -0.5, 0.35, 0.7, 0.8],
  hind: [0.14, 0.3, 0.08, 0.36, 0.42],
  hind2: [-0.26, 0.12, -0.12, 0.32, 0.42],
};
// what a lying head rests on, seen from its joints: throat, muzzle, chin, nose, brow. Only for an animal without a solid shape
const SKULL = [
  ['head', 0.148, -0.187, -0.034],
  ['head', 0.046, -0.27, 0.43],
  ['head', 0.028, -0.385, 0.3],
  ['head', 0.05, -0.213, 0.445],
  ['head', 0.095, 0.054, 0],
  ['jaw', 0.036, -0.299, 0.257],
];
// and what the trunk lies on: bone and a point on its side
const RIBS = [
  ['hips', 0.208, 0.123, 0.053],
  ['spine1', 0.261, -0.214, 0.152],
  ['spine2', 0.262, -0.363, 0.09],
  ['spine2', 0.225, -0.45, 0.09],
  ['chest', 0.267, -0.225, -0.213],
  ['chest', 0.248, -0.37, -0.12],
  ['chest', 0.078, -0.556, 0.447],
  ['chest', 0.287, -0.222, 0.345],
  ['neck1', 0.211, -0.005, 0.166],
  ['neck1', 0.02, -0.496, 0.18],
  ['scap*', 0.152, -0.365, 0.246],
  ['hum*', 0.084, -0.012, 0.045],
  ['fem*', 0.104, 0.11, -0.03],
  ['mane', 0.186, -0.12, -0.045],
  ['mane', 0.2, 0.045, 0.02],
];
const v = new V3();
const HIND = [0, 2],
  FORE = [1, 3];

export class Fight {
  constructor(rig) {
    this.r = rig;
    this.feet = [null, null, null, null];
    this.q = {}; // what makes this blow different from the last one
    this.brace = 0;
    this.strut = 0;
    this.wind = 0;
    this.low = 0;
    this.tk = 0;
    rig.tell = null; // { kind: 'charge' | 'hook' | 'gore', side, k: 0..1 }: what it is about to do, for all to see
    rig.bracing = false;
    rig.strutting = 0; // walks tall beside a rival
    rig.winded = 0; // out of breath
    rig.caught = 0; // how firmly its antlers are held by another pair
    this.roundT = this.tidy = 0;
    this.lean = this.shove = this.rack = 0;
    this.fly = null; // thrown through the air: { v, u, h, up, … }
    rig.weapon = null; // what may land a blow right now: horn, body, fore, hind
  }
  // o = { kind, side: 1 its left | -1 its right, slow: longer or shorter wind-up }. A number is only a side, nothing at all is a hook
  attack(o = {}) {
    const r = this.r;
    if (typeof o === 'number') o = { side: o };
    if (r.dead || r.air || (r.mode && r.mode !== 'bugle' && !(r.mode === 'hurt' && r.t > 0.32 && !r.down))) return false;
    const kind = o.kind || (r.v > 3.2 ? 'charge' : 'hook');
    r.mode = 'attack';
    r.t = 0;
    r.move = kind;
    r.side = Math.sign(o.side || 0) || (Math.random() < 0.5 ? 1 : -1);
    r.hit = false;
    r.charge = kind === 'charge';
    r.aim = false;
    r.past = false;
    r.chargeT = 0;
    r.shove = 0;
    r.shoveT = 0;
    r.tti = null; // seconds until it meets what it charges, if somebody keeps count
    r.tell = null;
    r.bracing = false;
    const v = a => 1 + (Math.random() - 0.5) * 2 * a;
    this.q = {
      amp: v(0.14),
      yaw: v(0.22),
      roll: v(0.35),
      deep: v(0.2),
      rate: v(0.07) / (o.slow || 1),
      twist: (Math.random() - 0.5) * 9,
      lead: Math.random() < 0.5 ? 0 : 1,
      end: v(0.12),
      go: o.go ?? 1,
    };
    this.run = this.dip = 0;
    this.low = 0;
    if (kind === 'strike') this.boxing();
    else if (kind === 'kick') this.lash();
    else if (kind === 'gore' || kind === 'hook') this.plantWide(kind === 'gore' ? 0.07 : 0.04);
    r.emit('snort');
    return true;
  }
  // the lunge follows what is getting away from it: metres a second it takes to be there in time
  // dip 0..1: how far the head has to go down for a flank, which is lower than a raised head. Up to 2: for a rump the tines point down too
  after(v, dip = 0) {
    this.run = v;
    this.dip = dip;
  }
  // round on the haunches to face something, quicker than the gait would do it: the feet are set down round the turn
  wheel(yaw, T = 0.12) {
    this.round = yaw;
    this.roundT = T;
  }
  // { side: -1 | 1 } hops sideways (1 = to its left), { back: true } jumps back
  dodge(o = {}) {
    const r = this.r;
    if (
      r.dead ||
      r.air ||
      r.down ||
      (r.mode && r.mode !== 'bugle' && !(r.mode === 'hurt' && r.t > 0.18) && !(r.mode === 'attack' && !r.charge && r.t > MOVES[r.move].T * 0.62))
    )
      return false;
    r.mode = 'dodge';
    r.t = 0;
    r.hop = o.back ? 'back' : 'side';
    r.side = Math.sign(o.side || 0) || (Math.random() < 0.5 ? 1 : -1);
    r.tell = null;
    r.charge = false;
    r.weapon = null;
    this.fl = 0;
    this.q = { amp: 0.94 + Math.random() * 0.14, late: Math.random() * 0.03 };
    const n = r.legs;
    if (r.hop === 'side')
      // the far legs push last, the near ones land first
      for (const i of [0, 1, 2, 3]) {
        const L = n[i],
          lead = L.side === r.side;
        this.step(i, {
          x: L.n.x + r.side * (lead ? 0.2 : 0.08),
          z: L.n.z + (L.front ? 0.03 : -0.02),
          wait: lead ? 0.07 + 0.02 * (i > 1) : 0.13 + this.q.late,
          T: lead ? 0.27 : 0.29,
          h: lead ? 0.22 : 0.17,
          force: 0.8,
        });
      }
    else
      for (const i of [0, 1, 2, 3]) {
        const L = n[i];
        this.step(i, {
          x: L.n.x * 1.1,
          z: L.n.z + (L.front ? 0.05 : -0.08),
          wait: L.front ? 0.07 + 0.03 * (L.side > 0) : 0.13 + 0.03 * (L.side < 0),
          T: 0.28,
          h: L.front ? 0.2 : 0.15,
          force: 0.85,
        });
      }
    r.emit('dodge');
    return true;
  }
  // knocked by something: world direction, power 0..1.2, front = hit ahead of the withers, region = where. how forces one kind of
  // reaction. More than 1.3 (a car, a bison) takes the animal off its feet and throws it
  knock(dx, dz, pw, front = true, region = null, how = null) {
    const r = this.r;
    if (r.dead) return;
    const c = Math.cos(r.yaw),
      s0 = Math.sin(r.yaw),
      lx = dx * c - dz * s0,
      lz = dx * s0 + dz * c,
      s = r.s,
      far = how === 'thrown' || (!how && pw > 1.3) ? Math.max(1, pw) : 0;
    if (far) how = 'thrown';
    pw = Math.min(pw, 1.2);
    s.hr_v = (s.hr_v || 0) + lx * pw * 3.0;
    s.hp_v = (s.hp_v || 0) + (lz < 0 ? 1 : -0.5) * Math.abs(lz) * pw * 1.7;
    s.hy_v = (s.hy_v || 0) + (front ? lx : -lx) * pw * 2.4;
    s.nodS_v = (s.nodS_v || 0) - 190 * pw;
    s.ay_v = (s.ay_v || 0) + (front ? 1 : -1) * lx * pw * 300;
    s.ar_v = (s.ar_v || 0) - lx * pw * 240;
    s.jawK = 1;
    r.blink = 1;
    if (!far) {
      r.v = lerp(r.v, 0, 0.6 * pw) + lz * pw * 3.0;
      r.u += lx * pw * 2.7;
    }
    if (pw > 0.2 && !r.air) {
      const side = Math.abs(lx);
      // what kind of blow was it: a sting, a shove, one that turns him, one that takes his legs away
      const kind =
        how ||
        (pw < 0.36
          ? 'flinch'
          : pw > 0.98 && side > 0.62 && region !== 'head' && region !== 'neck'
            ? 'bowled'
            : pw > 0.8 && side < 0.6 && (region === 'head' || region === 'neck' || region === 'lf' || region === 'rf')
              ? 'knees'
              : side > 0.5 && pw > 0.5 && (region === 'rump' || region === 'shoulder' || region === 'neck' || region === 'lh' || region === 'rh')
                ? 'spun'
                : 'stagger');
      this.letGo();
      r.mode = 'hurt';
      r.t = 0;
      r.move = kind;
      r.hp_ = pw;
      r.down = kind === 'knees' || kind === 'bowled' || kind === 'thrown';
      r.hurtT = { flinch: 0.36, stagger: 0.5 + 0.55 * pw, spun: 0.85, knees: 1.35, bowled: 2.3, thrown: 9 }[kind];
      r.shove = 0;
      r.charge = false;
      r.weapon = null;
      r.tell = null;
      r.bracing = false;
      this.q = {
        side: Math.sign(lx) || (Math.random() < 0.5 ? 1 : -1),
        spin: (front ? 1 : -1) * Math.sign(lx || 1) * (2.6 + 1.6 * pw),
        lz,
        lx,
        amp: 0.9 + Math.random() * 0.2,
      };
      if (kind === 'stagger' || kind === 'spun') this.q.catchAt = 0.05;
      this.fly = far ? this.launch(lx, lz, far) : null;
    } else if (!r.air) r.w += (front ? 1 : -1) * lx * pw * 1.3;
    r.emit('hurt', { pw });
  }
  // the blow did not go through the middle: this fast it turns the body, radians per second
  turned(w) {
    if (this.r.mode === 'hurt' && !this.fly && this.r.t === 0) this.q.turn = clamp(w, -3, 3) * (this.r.down ? 1 : 0.6);
  }
  // off its feet: it flies as far as the push carries it, comes down on its side, slides and turns until the ground has stopped it
  launch(lx, lz, pw) {
    const r = this.r,
      along = r.v * lz + r.u * lx,
      more = Math.max(0, Math.min(13, 3.8 * pw) - along);
    r.v += lz * more;
    r.u += lx * more;
    return { v: r.v, u: r.u, h: 0, up: 1.2 + 0.55 * Math.min(pw, 2.2), air: true, still: 0, w: this.q.spin * (0.6 + 0.4 * Math.abs(lx)) };
  }
  // before the body is moved: its speed over the ground belongs to nobody but the push and the ground
  slide(c, dt) {
    const r = this.r,
      f = this.fly,
      s = Math.sin(r.yaw),
      o = Math.cos(r.yaw);
    // what it ran into since the last tick
    let v = r.v + (f.keep ? f.v - f.keep.v : 0),
      u = r.u + (f.keep ? f.u - f.keep.u : 0);
    let x = v * s + u * o,
      z = v * o - u * s;
    if (!f.air) {
      const l = Math.hypot(x, z),
        k = l > 0 ? Math.max(0, l - GRAB * dt) / l : 0;
      x *= k;
      z *= k;
      f.w *= Math.exp(-2.6 * dt);
      f.still = l * k < 0.35 ? f.still + dt : 0;
    }
    // no hoof stays behind on the ground
    for (const L of r.legs) if (!L.swing) this.carry(L, x * dt, z * dt);
    // it turns while it slides, the way it goes stays the same
    const a = r.yaw + r.w * dt;
    f.v = x * Math.sin(a) + z * Math.cos(a);
    f.u = x * Math.cos(a) - z * Math.sin(a);
    r.v = c.want = f.v;
    r.acS = 0;
    r.u = f.u * Math.exp((r.mode === 'dead' ? 2.4 : 3.2) * dt);
    c.wt = f.w;
    r.w = lerp(r.w, f.w, 1 - Math.exp(-20 * dt));
  }
  carry(L, x, z) {
    L.T.x += x;
    L.T.z += z;
  }
  // how high the trunk is: thrown up, falling, and once or twice bouncing off the ground it lies on at height low
  flight(low, dt) {
    const f = this.fly,
      r = this.r;
    f.keep = { v: r.v, u: r.u };
    if (!f.air) return low;
    f.up -= 9.8 * dt;
    f.h += f.up * dt;
    if (f.h > low || f.up > 0) return Math.max(low, f.h);
    f.h = low;
    if (!f.hit) {
      f.hit = r.t;
      r.emit('fall');
    }
    f.up *= -0.3;
    if (f.up < 0.5) f.air = false;
    return low;
  }
  // the last blow: which way it falls follows the push, how it falls follows the wound
  die(dx = 0, dz = 0, region = null, pw = 0) {
    const r = this.r;
    if (r.dead) return;
    const lx = dx * Math.cos(r.yaw) - dz * Math.sin(r.yaw),
      v0 = r.v;
    this.letGo();
    const far = pw > 1.3 || (this.fly && r.move === 'thrown');
    this.knock(dx, dz, far ? Math.max(1, pw) : 0.8, true, region, far ? 'thrown' : 'stagger');
    r.fall = Math.abs(lx) > 0.1 ? Math.sign(lx) : Math.random() < 0.5 ? 1 : -1;
    const how = far
      ? 'thrown'
      : /rump|lh|rh/.test(region)
        ? 'sit'
        : region === 'flank' && Math.random() < 0.75
          ? 'run'
          : /neck|head|shoulder|lf|rf/.test(region)
            ? 'fore'
            : ['fore', 'sit', 'run'][(Math.random() * 3) | 0];
    this.fall = FALLS[how];
    r.way = how;
    if (how === 'run') r.v = Math.max(3.2, v0 * 0.8);
    r.mode = 'dead';
    r.dead = true;
    r.t = 0;
    r.air = false;
    r.jumpY = 0;
    r.charge = false;
    r.down = false;
    r.tell = null;
    r.bracing = false;
    r.winded = r.strutting = 0;
    r.weapon = null;
    r.thud = 0;
    r.prop = false;
    r.emit('die');
    r.s.dk = 0;
    for (const L of r.legs) {
      L.jump = 0;
      L.hop = false;
      L.hold = null;
    }
  }
  lock(on) {
    const r = this.r;
    if (r.dead) return;
    if (on) {
      this.letGo();
      r.mode = 'lock';
      r.t = 0;
      r.push = 0;
      r.rack = 0; // how far the locked heads are twisted, radians
      r.side ||= 1;
      r.charge = false;
      r.weapon = null;
      r.tell = null;
      r.bracing = false;
      // forelegs still reaching out of the last stride would end up between the other one's
      for (const i of FORE) {
        const L = r.legs[i],
          b = r.toBody(L.T);
        if (L.swing || b.z > L.n.z + 0.16)
          this.step(i, { x: L.n.x + L.side * 0.05, z: L.n.z + (i === 1 ? 0.12 : 0), T: 0.13 + 0.1 * Math.min(1, Math.abs(b.z - L.n.z)), h: 0.05, force: 0.9 });
      }
    } else if (r.mode === 'lock') r.mode = null;
  }
  // the blow has met something
  impact(solid) {
    const r = this.r;
    if (r.mode === 'attack' && !r.hit) {
      r.hit = true;
      if (r.charge) {
        r.charge = false;
        r.t = 0.06;
      }
      if (solid) {
        r.v = Math.min(r.v, 0.4);
        r.shove = 0.55;
        r.move = 'charge';
        r.t = 0.06;
      }
    }
  }

  // ---- feet of its own choosing. x, z = where in the body frame the hoof comes down
  step(i, o) {
    this.feet[i] = {
      t: -(o.wait || 0),
      T: o.T,
      h: o.h ?? 0.1,
      x: o.x,
      z: o.z,
      force: o.force ?? 0.6,
      path: o.path || null,
      down: false,
      wx: 0,
      wz: 0,
      from: null,
    };
  }
  plantWide(k) {
    const r = this.r;
    if (Math.abs(r.v) > 1.5) return;
    for (const i of FORE) {
      const L = r.legs[i];
      this.step(i, {
        x: L.n.x + L.side * k,
        z: L.n.z + (this.q.lead === (i > 1 ? 1 : 0) ? 0.2 : 0.02),
        wait: this.q.lead === (i > 1 ? 1 : 0) ? 0 : 0.12,
        T: 0.17,
        h: 0.07,
        force: 0.5,
      });
    }
  }
  // forefeet: both come up, one strikes, then the other, then down
  boxing() {
    const r = this.r;
    for (const i of FORE) {
      const L = r.legs[i],
        first = (r.side > 0 ? 1 : 3) === i,
        a = first ? 0.42 : 0.6;
      this.step(i, {
        x: L.n.x,
        z: L.n.z + 0.12,
        wait: first ? 0.12 : 0.17,
        T: 0.9 + (first ? 0 : 0.06),
        force: 1,
        // height above the ground and reach of the hoof, moment by moment
        path: {
          x: k(0, L.n.x, 0.2, L.n.x * 0.8, 1, L.n.x),
          z: k(0, L.n.z, 0.16, L.n.z + 0.02, a - 0.12, L.n.z + 0.16, a, L.n.z + 0.62, a + 0.12, L.n.z + 0.5, 0.9, L.n.z + 0.12),
          y: k(0, 0, 0.16, 0.34, a - 0.12, 0.98, a, 0.9, a + 0.12, 0.62, 0.84, 0.05, 0.9, 0),
          b: k(0, 0, 0.16, 1.2, a - 0.12, 1.35, a, 0.1, a + 0.12, 0.1, 0.9, 0),
        },
      });
    }
  }
  // hind feet: gathered under the belly, then both straight out behind
  lash() {
    const r = this.r;
    for (const i of HIND) {
      const L = r.legs[i],
        z = L.n.z,
        d = i ? 0.03 : 0;
      this.step(i, {
        x: L.n.x,
        z,
        wait: 0.05 + d,
        T: 0.52,
        force: 1,
        path: {
          x: k(0, L.n.x, 0.25, L.n.x * 0.75, 0.52, L.n.x),
          z: k(0, z, 0.09, z + 0.2, 0.2, z - 0.8, 0.27, z - 0.88, 0.4, z - 0.2, 0.52, z),
          y: k(0, 0, 0.08, 0.3, 0.2, 0.8, 0.27, 0.86, 0.4, 0.34, 0.52, 0),
          b: k(0, 0, 0.09, 1.2, 0.2, 1.7, 0.28, 1.6, 0.42, 0.6, 0.52, 0),
        },
      });
    }
  }
  letGo() {
    for (let i = 0; i < 4; i++) {
      if (this.feet[i]) this.r.legs[i].hold = null;
      this.feet[i] = null;
    }
    for (const L of this.r.legs) if (L.kneel) (L.fk = null), (L.kneel = 0);
  }
  // hooves on their way to where this file wants them. Once a hoof is down it belongs to the gait again, which leaves it there
  // until the body has moved on
  walk(dt) {
    const r = this.r,
      m = r.mode,
      own =
        ((m === 'attack' && !r.charge) ||
          this.roundT > 0 ||
          this.tidy > 0 ||
          m === 'hurt' ||
          m === 'dodge' ||
          m === 'lock' ||
          (!m && (this.brace > 0.1 || this.tk > 0.1))) &&
        !r.down &&
        (m === 'dodge' || Math.abs(r.v) < 4.5);
    for (let i = 0; i < 4; i++) {
      const L = r.legs[i];
      // dead: a few staggering steps, and none once the legs have gone from under him
      if (r.dead && r.t > 0.62) {
        if (this.feet[i]) L.hold = this.feet[i] = null;
        continue;
      }
      if (own && !this.feet[i] && !(r.dead && L.fk?.k > 0)) {
        const v = clamp(r.v * 0.09, -0.12, 0.26),
          x = L.n.x + clamp(r.u * 0.08, -0.12, 0.12);
        // deep over a bent leg there is no room for a normal stride: a short low step instead
        if (L.swing && L.sim && !L.was && L.s < 0.25 && L.over < -0.17)
          this.step(i, { x, z: L.n.z + v, T: clamp(0.24 - Math.abs(r.v) * 0.02, 0.17, 0.24), h: 0.07 });
        // the front is up and the haunches are left behind: they step after it
        else if (!L.front && !L.swing && L.over > 0.005 && !r.legs[i ^ 2].swing && !this.feet[i ^ 2])
          this.step(i, { x, z: L.n.z + v + 0.06, T: 0.18, h: 0.08 });
        // thrown back over a planted forefoot: it comes along instead of being left out in front
        else if (L.front && !L.swing && r.v < 0.6 && !r.legs[i ^ 2].swing && !this.feet[i ^ 2] && r.toBody(L.T).z > L.n.z + 0.27)
          this.step(i, { x, z: L.n.z + Math.min(0.02, v), T: 0.19, h: 0.08 });
      }
      const f = this.feet[i];
      if (!f) continue;
      f.t += dt;
      if (f.t < 0 && ((L.swing && !L.was) || L.T.y - r.ground(L.T.x, L.T.z) > 0.012)) f.t = 0; // it is in the air already
      if (f.t < 0) {
        // still pushing: the hoof stays where it stands while the body leaves it
        if (!f.path) {
          f.from ??= { x: L.T.x, z: L.T.z };
          this.put(L, f.from.x, f.from.z, dt);
        }
        continue;
      }
      if (f.t < f.T) {
        if (!f.go) {
          const b = r.toBody(L.T),
            y = Math.max(0, L.T.y - r.ground(L.T.x, L.T.z));
          f.go = { x: b.x, z: b.z, y, b: L.beta, p: L.past, sw: L.sw, w: L.yaw };
        }
        const u = f.t / f.T,
          H = (L.hold ??= {}),
          P = f.path,
          e = ss(0, 1, u),
          // a leg that was on its way somewhere bends its path, it does not start a new one
          c = ss(0, f.go.y > 0.01 ? Math.min(0.09, f.T * 0.6) : 0.03, f.t),
          j = ss(0, 0.085, f.t);
        if (P) {
          const q = ss(0, 0.12, f.t);
          H.x = lerp(f.go.x, P.x(f.t), q);
          H.z = lerp(f.go.z, P.z(f.t), q);
          H.y = P.y(f.t);
          H.beta = P.b(f.t);
        } else {
          H.x = lerp(f.go.x, f.x, e);
          H.z = lerp(f.go.z, f.z, e);
          H.y = f.h * Math.sin(Math.PI * Math.min(1, u * 1.04)) ** 0.8;
          H.beta = 0.7 * Math.sin(Math.PI * u) * (1 - u * 0.4);
        }
        H.past = lerp(f.go.p, H.beta * 0.85, j);
        H.beta = lerp(f.go.b, H.beta, j);
        H.y = lerp(f.go.y, H.y, c);
        H.sw = lerp(f.go.sw, 0.8 * Math.sin(Math.PI * u), j);
        this.guide(L, H, f.go.w + wrap(r.yaw - f.go.w) * e);
      } else {
        this.feet[i] = null;
        L.hold = null;
        L.was = false; // it already stands: no second step
        L.st = clamp(f.z - L.n.z, -0.2, 0.2);
        L.u = 0.05;
        r.touch(L, f.force);
      }
    }
    if (!r.bracing && !r.tell && r.mode !== 'attack' && r.mode !== 'lock') for (const L of r.legs) if (L.st) L.st = 0;
  }
  // a hoof that stands, held where it is in the world while the body moves over it. The foot rolls flat, it does not flip
  put(L, x, z, dt) {
    const r = this.r,
      H = (L.hold ??= {}),
      c = Math.cos(r.yaw),
      s = Math.sin(r.yaw),
      dx = x - r.pos.x,
      dz = z - r.pos.z,
      e = Math.exp(-14 * dt);
    H.x = dx * c - dz * s;
    H.z = dx * s + dz * c;
    H.y = 0;
    H.beta = L.beta * e;
    H.past = L.past * e;
    H.sw = L.sw * e;
    this.guide(L, H, L.yaw);
  }
  // puts the foot there itself, so that the rig has nothing left to ease
  guide(L, H, yaw) {
    const r = this.r;
    H.rate = 1e-6;
    // the first tick belongs to the lift-off, from wherever the foot is
    if (!L.was) return (L.hy = Math.max(0, L.T.y - r.ground(L.T.x, L.T.z)));
    r.toWorld(v.set(H.x, 0, H.z), L.T);
    L.T.y = r.ground(L.T.x, L.T.z) + (L.hy = H.y);
    L.beta = H.beta;
    L.past = H.past;
    L.sw = H.sw;
    L.yaw = yaw;
  }

  // c = { want, wt, up, dn, sharp, err }: speed wanted, turn rate wanted, most it may gain and lose per second, snap, angle to go
  steer(c, dt, inp) {
    const r = this.r,
      m = r.mode;
    r.weapon = null;
    if (m === 'hurt') {
      const q = this.q,
        u = r.t / r.hurtT;
      c.want = r.down ? 0 : Math.min(c.want, 1.2) * ss(0.4, 1, u);
      c.wt = r.move === 'spun' ? q.spin * (1 - ss(0.25, 0.8, u)) : q.turn ? q.turn * (1 - ss(0.12, 0.6, r.t)) : c.wt * (r.down ? 0 : 0.3);
      c.dn = 7;
      c.up = Math.max(c.up, 5);
      if (r.move === 'spun' || q.turn) r.w = lerp(r.w, c.wt, 1 - Math.exp(-14 * dt));
      if (r.move === 'thrown') {
        this.slide(c, dt);
        // it lies there for a moment once it has stopped, then the clock of getting up runs
        if (this.fly.still > 0.3 || r.t > 7) r.hurtT = Math.min(r.hurtT, r.t + 1.4);
      }
      if (r.t > r.hurtT) {
        this.fly = null;
        r.mode = null;
        r.down = false;
        for (const L of r.legs) if (L.kneel) (L.fk = null), (L.kneel = 0);
      }
    }
    if (m === 'dead') {
      const run = r.way === 'run' && r.t < 0.95;
      c.want = run ? 3.4 * (1 - 0.5 * ss(0.5, 0.95, r.t)) : 0;
      c.wt = run ? Math.sin(r.t * 5) * 0.5 : 0;
      c.dn = this.fall.stop;
      if (this.fly) this.slide(c, dt);
    }
    if (m === 'lock') {
      c.want = r.push;
      c.up = c.dn = 9;
      c.sharp = 20;
      c.wt = clamp(c.err * 5, -1.6, 1.6);
    }
    if (m === 'dodge') this.hopping(c, dt);
    if (m === 'attack') this.blow(c, dt, inp);
    if (!m && (r.bracing || r.tell)) {
      c.want = Math.min(c.want, r.bracing ? 0.35 : 0.5);
      c.wt = clamp(c.err * 4, -1.5, 1.5);
      c.dn = 9;
    }
    if (!m && r.winded > 0.3) c.want = Math.min(c.want, 1.6);
    if ((this.roundT -= dt) > 0 && !r.air && !r.down && !r.charge && (!m || m === 'attack' || (m === 'dodge' && r.t > 0.3))) {
      const e = wrap(this.round - r.yaw);
      c.wt = clamp(e * 7, -4.4, 4.4);
      r.w = lerp(r.w, c.wt, 1 - Math.exp(-13 * dt));
    }
    // a fight leaves the legs anywhere. As soon as it is over he gathers them under himself, one after the other
    if (r.caught > 0 || (m && m !== 'bugle' && m !== 'act' && m !== 'jump')) this.tidy = 1.1;
    else if (!m && c.want > 0.6)
      this.tidy = 0; // off again: the next strides do it
    else if ((this.tidy -= dt) > 0 && !m && !r.bracing && !r.tell && Math.abs(r.v) < 0.45 && c.want < 0.3) for (let i = 0; i < 4; i++) this.home(i);
    this.walk(dt);
  }
  home(i) {
    const r = this.r,
      L = r.legs[i];
    if (this.feet[i] || L.swing || L.fk || this.feet.some(f => f) || r.legs.some(q => q.swing)) return;
    const b = r.toBody(L.T);
    if (Math.hypot(b.x - L.n.x, b.z - L.n.z) > 0.15) this.step(i, { x: L.n.x, z: L.n.z, T: 0.24, h: 0.07, force: 0.4 });
  }
  hopping(c, dt) {
    const r = this.r,
      t = r.t,
      a = 0.09,
      b = 0.36,
      q = this.q.amp,
      // push, fly, catch
      f = t < a ? 0.35 * (t / a) : t < b ? 1 : Math.max(0, 1 - (t - b) / 0.1);
    c.want = 0;
    c.dn = 30;
    this.fl += (f - this.fl) * (1 - Math.exp(-90 * dt));
    if (r.hop === 'side') {
      r.u = ((r.side * HOP.side * q) / 0.34) * this.fl;
      c.up = 6;
    } else {
      r.v = (-(HOP.back * q) / 0.34) * this.fl;
      r.acS = 0;
      c.want = r.v;
    }
    c.wt = clamp(c.err * 5, -2.4, 2.4);
    if (t > 0.56) {
      r.mode = null;
      r.u *= 0.2;
    }
  }
  blow(c, dt, inp) {
    const r = this.r,
      M = MOVES[r.move];
    c.sharp = 60;
    if (r.charge && !r.hit) {
      r.chargeT += dt;
      r.t = 0;
      c.want = Math.max(c.want, 8.6);
      c.up = Math.max(c.up, 6.4);
      const most = r.aim ? 1.9 : 1.15;
      // the head goes down in the last strides, not before
      const near = r.tti != null ? r.tti < 0.5 : r.chargeT > 0.22;
      this.low = clamp(this.low + (near ? dt / 0.24 : -dt / 0.3), 0, 1);
      c.wt *= r.tti != null ? lerp(0.75, 0.2, ss(0.8, 0.3, r.tti)) : 0.6;
      if (this.low > 0.6) r.weapon = 'horn';
      if (r.chargeT > most || (!inp.hold && !r.aim && r.chargeT > 0.55)) r.charge = false;
      return;
    }
    if (r.shove > 0) {
      // head against something that does not give: leaning into it
      r.shove = inp.hold && r.shoveT < 2.6 ? 0.3 : r.shove - dt;
      r.shoveT += dt;
      r.t = Math.min(r.t, 0.14);
      c.want = 0;
      c.wt = 0;
      c.dn = 40;
      return;
    }
    r.t += dt * (this.q.rate - 1); // no two take exactly as long
    const t = r.t,
      // not before it has gathered itself, and only until the swing is over
      lunge = M.hit ? this.run * ss(M.hit[0] * 0.35, M.hit[0], t) * (1 - ss(M.hit[1] - 0.12, M.hit[1] + 0.05, t)) : 0,
      g = Math.max(M.go(t) * (this.q.go ?? 1), lunge);
    this.run = 0;
    if (M.hit && t > M.hit[0] && t < M.hit[1]) r.weapon = M.part;
    c.want = r.hit ? Math.min(g, 0.25) : r.move === 'charge' && t > 0.3 ? Math.max(g, r.v * 0.6) : t < M.T * 0.7 ? g : lerp(g, c.want, ss(M.T * 0.7, M.T, t));
    c.up = 26;
    c.dn = r.move === 'charge' && !r.hit ? (r.past ? 17 : 9) : 14; // past his mark he sits back on his haunches to stop
    // it may still be aimed while it gathers, hardly once it is on its way
    c.wt *= M.hit && t > M.hit[0] ? 0.25 : 0.8;
    if (r.move === 'barge' && !r.hit) r.u = r.side * 3.3 * (this.q.go ?? 1) * ss(0.08, 0.2, t) * (1 - ss(0.48, 0.64, t));
    if (t > M.T) {
      r.mode = null;
      r.weapon = null;
      r.hit = false;
    }
  }

  pose(po, dt) {
    const r = this.r,
      t = r.t,
      m = r.mode;
    const ease = (key, to, w) => (this[key] += (to - this[key]) * (1 - Math.exp(-w * dt)));
    ease('brace', !m && r.bracing ? 1 : 0, 13);
    ease('strut', !m ? r.strutting : 0, 2.5);
    ease('wind', m === 'attack' || m === 'lock' ? 0 : r.winded, 4);
    ease('tk', !m && r.tell ? 1 : 0, 11);
    if (this.strut > 0.01) {
      // tall, stiff, chin up, showing the antlers from the side
      const w = this.strut;
      po.neck = lerp(po.neck, 47, w);
      po.head = lerp(po.head, -13 + 2 * Math.sin(r.time * 1.3), w);
      po.lookR = lerp(po.lookR, 7 * Math.sin(r.time * 0.9), w);
      po.aw = Math.max(po.aw, 0.5 * w);
      po.ear = lerp(po.ear, -0.55, w);
      po.act += 0.012 * w;
    }
    if (this.wind > 0.01) {
      // spent: the head hangs, the flanks pump, the mouth stands open
      const w = this.wind,
        q = Math.sin(r.time * 9.5);
      po.neck = lerp(po.neck, 4 + 2.5 * q, w);
      po.head = lerp(po.head, -44 + 3 * q, w);
      po.bel += q * 1.7 * w;
      po.jaw = Math.max(po.jaw, (9 + 4 * q) * w);
      po.act -= 0.03 * w;
      po.ear = lerp(po.ear, -0.4, w);
    }
    if (this.tk > 0.01) this.telling(po, dt);
    if (this.brace > 0.01) {
      const w = this.brace;
      po.aw = Math.max(po.aw, w);
      po.neck = lerp(po.neck, -13, w);
      po.head = lerp(po.head, -98 + 1.5 * Math.sin(r.time * 5), w);
      po.act -= 0.115 * w;
      po.pitch -= 5 * D * w;
      po.dx -= 0.05 * w;
      po.ear = lerp(po.ear, -1, w);
      po.nw = 20;
      if (r.bracing) for (const i of [1, 3, 0, 2]) this.stance(i);
    }
    // pushing: the skull is put where the antlers cross by the lock itself; this is the body behind it. It straightens up again
    // over a few steps when they come apart
    if (m === 'lock') {
      this.lean = Math.max(this.lean, ss(0, 0.18, t));
      this.shove = clamp(r.push / 1.1, -1, 1);
      this.rack = clamp(r.rack * 0.16, -0.09, 0.09);
    } else ease('lean', 0, r.dead ? 4 : 8);
    if (m === 'attack') this.posing(po);
    else if (m === 'lock') {
      const w = this.lean;
      po.aw = w;
      po.neck = lerp(po.neck, -15, w);
      po.head = lerp(po.head, -98, w);
      po.ear = -1;
      po.jaw += 3 * w;
    } else if (m === 'dodge') {
      const g = ss(0, 0.08, t) * (1 - ss(0.1, 0.2, t)),
        l = ss(0.36, 0.44, t) * (1 - ss(0.46, 0.56, t)),
        f = ss(0.1, 0.18, t) * (1 - ss(0.34, 0.42, t));
      po.aw = 1;
      po.act = -0.1 * g - 0.075 * l + 0.06 * f;
      po.neck = lerp(po.neck, 30, 0.8);
      po.head = lerp(po.head, -38, 0.8);
      if (r.hop === 'side') {
        po.roll += r.side * (-5 * g + 7 * f - 4 * l) * D;
        po.lookY = -r.side * 12 * f;
        po.lookR = r.side * 8 * f;
      } else {
        po.pitch += (5 * g + 3 * f - 5 * l) * D;
        po.dx = -0.08 * g;
        po.neck += 6 * f;
      }
      po.ear = -0.7;
      po.nw = 14;
    } else if (m === 'hurt') this.reeling(po, dt);
    if (this.lean > 0.005) {
      const w = this.lean,
        p = this.shove,
        q = Math.sin(r.time * 6.3);
      po.act += (-0.12 - 0.03 * Math.abs(p) + 0.008 * q) * w;
      po.pitch += (-5 - 3 * p + 0.8 * q) * D * w;
      po.dx += (0.06 * p + 0.012 * q) * w;
      po.roll += this.rack * w;
    }
    if (r.caught > 0 && m !== 'lock' && !r.dead) {
      // antlers on their way into others, or out of them: the head stays down
      po.neck = lerp(po.neck, -15, r.caught);
      po.head = lerp(po.head, -98, r.caught);
      po.aw = Math.max(po.aw, r.caught);
    }
    if (r.dead) this.falling(po, dt);
    if (m === 'attack' || m === 'lock' || r.caught > 0) po.nw = 24;
  }
  // front feet a little forward and apart, hind feet back: ready to be hit
  stance(i) {
    const r = this.r,
      L = r.legs[i];
    if (this.feet[i] || L.swing || this.feet.some(f => f && f.t < f.T * 0.6)) return;
    const x = L.n.x + L.side * 0.05,
      z = L.n.z + (L.front ? 0.12 : -0.13),
      b = r.toBody(L.T);
    if (Math.hypot(b.x - x, b.z - z) > 0.075) this.step(i, { x, z, T: 0.16, h: 0.06, force: 0.55 });
  }
  telling(po, dt) {
    const r = this.r,
      T = (this.last = r.tell || this.last),
      w = this.tk,
      s = T.side || 1;
    po.aw = Math.max(po.aw, w);
    po.ear = lerp(po.ear, -1, w);
    po.nw = 12;
    if (T.kind === 'charge') {
      // head down, weight back, one forefoot tears at the ground
      const p = ((r.tell ? T.time || 0 : 0) / 0.44) % 1,
        dig = Math.sin(Math.PI * p);
      po.neck = lerp(po.neck, 6 - 5 * dig, w);
      po.head = lerp(po.head, -70 - 7 * dig, w);
      po.act -= 0.05 * w;
      po.dx -= 0.07 * w;
      po.pitch -= 1.5 * D * w;
      if (r.tell) {
        const L = r.legs[s > 0 ? 1 : 3],
          H = L.hold || (L.hold = { fresh: (L.hy = Math.max(0, L.T.y - r.ground(L.T.x, L.T.z))) });
        this.feet[s > 0 ? 1 : 3] = null;
        H.x = L.n.x;
        H.z = L.n.z + (p < 0.4 ? lerp(-0.22, 0.26, ss(0, 0.4, p)) : lerp(0.26, -0.22, (p - 0.4) / 0.6));
        H.y = p < 0.46 ? 0.2 * Math.sin((Math.PI * p) / 0.46) + 0.015 : 0.01;
        H.beta = p < 0.4 ? 0.9 : 0.35;
        H.past = H.beta;
        H.rate = 30;
        if (p < (this.pp ?? 0)) r.emit('paw', { x: L.T.x, y: L.T.y, z: L.T.z });
        this.pp = p;
      }
    } else if (T.kind === 'hook') {
      po.neck = lerp(po.neck, 15, w);
      po.head = lerp(po.head, -60, w);
      po.lookY = lerp(po.lookY, -s * 24, w);
      po.lookR = lerp(po.lookR, s * 26, w);
      po.roll -= s * 3 * D * w;
      po.act -= 0.05 * w;
    } else {
      po.neck = lerp(po.neck, -14, w);
      po.head = lerp(po.head, -74, w);
      po.act -= 0.13 * w;
      po.pitch -= 5 * D * w;
    }
    void dt;
  }
  posing(po) {
    const r = this.r,
      M = MOVES[r.move],
      q = this.q,
      t = r.t,
      s = r.side,
      a = q.amp * (1 - 0.65 * ss(3.5, 8, Math.abs(r.v))); // at a run there is less room to go down
    if (r.charge) {
      const w = ss(0, 1, this.low),
        up = ss(0, 0.3, r.chargeT);
      po.aw = Math.max(0.6 * up, w);
      po.neck = lerp(lerp(po.neck, 24, up), M.neck(0) * q.deep, w);
      po.head = lerp(lerp(po.head, -48, up), M.head(0), w);
      po.act += M.act(0) * a * w;
      po.pitch += M.pitch(0) * a * D * w;
      po.dx += M.dx(0) * a * w;
      po.lookY = q.twist * 0.4 * w;
      po.lookR = q.twist * w;
      po.ear = -1;
      return;
    }
    const w = (po.aw = clamp(M.w(t), 0, 1)),
      dip = M.part === 'horn' ? this.dip * ss(M.hit[0] * 0.3, M.hit[0], t) * (1 - ss(M.hit[1] - 0.12, M.hit[1] + 0.2, t)) : 0;
    po.neck = lerp(po.neck, 14 + (M.neck(t) - 14) * q.deep - DIP[0] * Math.min(dip, 1), w);
    po.head = lerp(po.head, M.head(t) - DIP[1] * Math.min(dip, 1) - DIP[2] * Math.max(0, dip - 1), w);
    po.lookY = (M.yaw(t) * s * q.yaw + q.twist * 0.4) * w;
    po.lookR = (M.roll(t) * s * q.roll + q.twist) * w;
    po.act = M.act(t) * a * w;
    po.dx = M.dx(t) * a;
    po.pitch += M.pitch(t) * a * D * w;
    po.roll += M.lean(t) * s * D * w;
    po.ear = -1;
    if (r.move === 'strike') {
      // the haunches carry it: they sink under the weight as the front comes up
      const p = Math.max(0, M.pitch(t) * a * D);
      po.act -= 0.05 * ss(0, 0.3, p);
      po.y += 0.52 * Math.sin(p) - 0.06 * ss(0, 0.35, p);
    } else if (r.move === 'kick') po.y += 0.42 * Math.sin(Math.max(0, -M.pitch(t) * a * D));
    if (r.shove > 0) {
      const e = r.time * 5.2;
      po.dx = 0.1 + 0.03 * Math.sin(e);
      po.act -= 0.02 + 0.012 * Math.sin(e * 2);
      po.lookR += 7 * Math.sin(e * 0.9);
      po.neck += 4 * Math.sin(e);
    }
  }
  reeling(po, dt) {
    const r = this.r,
      q = this.q,
      u = clamp(r.t / r.hurtT, 0, 1),
      e = r.hp_ * Math.sin(Math.PI * u ** 0.55);
    po.ear = -1;
    po.jaw += 12 * e;
    po.nw = 15;
    if (!r.down) {
      const back = q.lz < -0.4;
      po.neck += (r.hp_ > 0.6 ? (back ? 14 : -15) : 13) * e;
      po.head += (back ? 20 : 10) * e;
      po.lookY += -q.lx * (r.move === 'flinch' ? 60 : 26) * e;
      po.act = -0.14 * r.hp_ * e;
      po.pitch -= (back ? -5 : 5) * D * r.hp_ * e;
      po.roll += q.side * Math.abs(q.lx) * 6 * D * e;
      return;
    }
    const thrown = r.move === 'thrown',
      t = !thrown ? r.t : r.hurtT > 8 ? Math.min(0.9, r.t * 0.66) : 0.9 + 1.4 - (r.hurtT - r.t);
    if (r.move === 'knees') {
      // the forelegs fold, the chest comes down over them, then one knee and the other push it up again
      const f = ss(0.06, 0.3, t) * (1 - ss(0.74, 1.24, t));
      po.aw = 1;
      po.y -= 0.225 * f;
      po.pitch -= 15.5 * D * f;
      po.neck = lerp(po.neck, 12 + 14 * ss(0.4, 0.8, t), f);
      po.head = lerp(po.head, -52, f);
      for (const i of FORE) {
        const L = r.legs[i],
          late = L.side === q.side ? 0 : 0.14,
          w = ss(0.04, 0.24, t) * (1 - ss(0.68 + late, 0.98 + late, t)),
          p = 15.5 * D * f,
          K = this.loose(L);
        L.kneel = 1;
        K.k = w;
        K.dt = dt;
        K.rate = 16;
        K.wantAb = L.side * 0.05;
        for (let j = 0; j < 5; j++) K.want[j] = KNEEL[j] - (j ? p : p * 0.5);
      }
      return;
    }
    // bowled over: down on the side, legs flailing, up onto the brisket, then hindquarters first
    const s = q.side,
      dn = thrown ? ss(-0.04, 0.4, t) : ss(0.05, 0.42, t),
      a1 = dn * (1 - ss(0.95, 1.3, t)),
      up = ss(1.55, 2.25, t),
      low = dn * (1 - up),
      roll = s * (76 * a1 + 14 * ss(0.95, 1.3, t) * (1 - ss(1.4, 1.8, t))) * D,
      c = Math.cos(roll);
    po.aw = 1;
    po.roll += roll - Math.atan(this.tilt()) * low;
    po.yAbs = Math.hypot(0.43 * c, 0.262 * Math.sin(roll)) + 0.11 * c - 1.12 + 0.07 * low;
    po.yk = thrown ? Math.max(low, ss(0, 0.06, r.t) * (1 - up)) : low;
    po.lat = s * 0.3 * low;
    this.level(po, low);
    po.yAbs += this.tilt() * po.lat;
    if (thrown) po.yAbs = this.flight(po.yAbs, dt);
    this.chin(po, s, low, dt);
    po.yAbs += this.prop(dt, low);
    po.pitch -= 13 * D * ss(1.45, 1.8, t) * (1 - ss(1.9, 2.25, t));
    po.follow = 0.62 * a1;
    po.neck = lerp(po.neck, 24 + 18 * ss(0.9, 1.3, t), low);
    po.head = lerp(po.head, -26, low);
    for (const L of r.legs) {
      const K = this.loose(L),
        f = Math.sin(t * 17 + (L.front ? 0 : 1.7) + (L.side > 0 ? 0 : 1.1)) * a1 * 0.35,
        o = L.front ? [0.2, -0.55, 1.2, 1.5, 1.7] : [-0.55, 0.75, -0.35, 0.5, 0.7],
        late = L.front ? 0.18 : 0;
      L.kneel = 1;
      K.k = ss(thrown ? 0 : 0.08, thrown ? 0.1 : 0.3, t) * (1 - ss(1.62 + late, 1.95 + late, t));
      K.dt = dt;
      K.rate = 13;
      K.wantAb = (L.side === s ? 0.05 : -0.12) * s * a1 + L.side * 0.12 * (1 - a1);
      for (let i = 0; i < 5; i++) K.want[i] = o[i] + f * (i > 0 ? 1 : 0.4);
    }
  }
  // how steeply the ground rises towards the left of the animal
  tilt() {
    const r = this.r,
      c = Math.cos(r.yaw) * 0.5,
      s = Math.sin(r.yaw) * 0.5;
    return r.ground(r.pos.x + c, r.pos.z - s) - r.ground(r.pos.x - c, r.pos.z + s);
  }
  // ---- the last fall: the trunk goes over its feet until the ribs meet the ground
  falling(po, dt) {
    const r = this.r,
      s = r.s,
      t = r.t,
      F = this.fall,
      f = r.fall,
      w = F.k(t),
      a = F.roll(t) * D,
      c = Math.cos(a),
      h = Math.hypot(0.41 * c, 0.262 * Math.sin(a)) + 0.11 * c - 1.12,
      z = F.thud;
    const xs = this.tilt();
    this.level(po, w);
    po.nw = 7;
    po.neck = lerp(lerp(po.neck, r.way === 'sit' ? 40 : 18, ss(0, 0.4, t)), 6, ss(z - 0.75, z, t));
    po.head = lerp(po.head, -34, ss(z - 0.75, z, t));
    po.ear = -0.5;
    po.jaw = 9 * ss(z - 0.1, z + 0.5, t);
    po.roll = f * a - Math.atan(xs) * w;
    po.yk = w;
    po.lat = f * F.lat(t);
    po.yAbs = h + xs * po.lat;
    if (this.fly) po.yAbs = this.flight(po.yAbs, dt);
    po.yAbs += this.prop(dt, w);
    po.pitch += F.pitch(t) * D;
    // knees, ribs and head reach the ground in their own order: each is heard once
    if (!(r.thud & 4) && t > (F.knees ?? 0)) {
      r.thud |= 4;
      if (F.knees && !this.fly) r.emit('kneefall');
    }
    if (!(r.thud & 1) && t > z) {
      r.thud |= 1;
      if (!this.fly) r.emit('fall');
    }
    po.follow = ss(z - 0.72, z, t);
    // in a hard landing the neck is still stiff: antlers and skull are not driven into the ground, they come down after it
    if (this.fly) po.follow *= lerp(0.62, 1, ss(z + 0.35, z + 1.2, t));
    if (po.follow > 0) {
      // the head comes down last, under its own weight, and stays on what it lands on
      const gap = this.gap(),
        soon = gap + clamp(gap - (this.gap0 ?? gap), -0.12, 0);
      this.gap0 = gap;
      if (soon < 0) s.dly = Math.max(-0.7, s.dly + soon * 0.9);
      if (t > z + (this.fly ? 0.5 : -0.36)) {
        if (soon > 0.012 && s.dly < 1.05 && !r.prop) {
          s.dly_v = (s.dly_v || 0) + 7.5 * dt;
          s.dly += Math.min(s.dly_v * dt, soon * 0.8);
        } else if (s.dly_v > 0.25) {
          if (!(r.thud & 2)) {
            r.thud |= 2;
            r.emit('headfall');
          }
          s.dly_v *= -0.28;
          s.dly += s.dly_v * dt;
        } else s.dly_v = 0;
      }
      po.lay = f * s.dly;
      if (this.fly) this.chin(po, f, w * (1 - ss(z + 0.5, z + 1.5, t)), dt);
    }
    for (const L of r.legs) this.limp(L, dt);
  }
  // the trunk lies on the ground: what would sink into it by the next tick comes up
  prop(dt, w) {
    if (w < 0.5) {
      this.low0 = null;
      return (this.up = 0);
    }
    const m = this.lowest(NECK, TRUNK, RIBS),
      soon = m + clamp(m - (this.low0 ?? m), -0.12, 0);
    this.low0 = m;
    this.up = clamp((this.up || 0) - (soon < 0 ? soon : Math.min(soon, 0.02) * 4 * dt), 0, 0.3);
    return this.up;
  }
  // how high the lowest point of the skull is over the ground
  gap() {
    return this.lowest(HEAD, HEAD, SKULL);
  }
  // and the lowest tine
  tines() {
    const r = this.r,
      h = r.ix.head;
    let m = 9;
    for (const q of r.probes)
      if (q.head) {
        v.copy(q.v).applyQuaternion(r.Q[h]).add(r.P[h]);
        m = Math.min(m, v.y - r.ground(v.x, v.z));
      }
    return m;
  }
  // lying on its side s but alive: it holds its head clear of the ground, as high as that takes
  chin(po, s, w, dt) {
    if (w < 0.02) {
      this.held = 0;
      this.gap1 = null;
      return;
    }
    const gap = Math.min(this.gap() - 0.03, this.tines() - 0.05),
      soon = gap + clamp((gap - (this.gap1 ?? gap)) * 2, -0.15, 0);
    this.gap1 = gap;
    this.held = clamp((this.held || 0) + (soon < 0 ? Math.min(-soon * 1.1, 9 * dt) : -Math.min(0.9 * dt, soon * 0.5)), 0, 1.1);
    po.lay -= s * this.held * w;
  }
  // the trunk is on the ground itself, not on springy legs: it follows every rise at once
  level(po, w) {
    if (w < 0.01) return;
    const r = this.r,
      s = r.s,
      x = Math.sin(r.yaw),
      z = Math.cos(r.yaw),
      f = lerp(s.gf, r.ground(r.pos.x + x * 0.55, r.pos.z + z * 0.55), w),
      h = lerp(s.gh, r.ground(r.pos.x - x * 0.5, r.pos.z - z * 0.5), w);
    po.pitch += ((f - h - s.gf + s.gh) / 1.05) * 0.92;
    s.gf = f;
    s.gh = h;
  }
  // height of the lowest skin between two parts of the body: from the solid shape if he has one, otherwise from a few measured points
  lowest(g0, g1, list) {
    const r = this.r,
      T = r.shape?.pts;
    let m = 9;
    if (!T) {
      for (const [n, x, y, z] of list)
        for (let d = -1; d < 2; d += 2) {
          const b = r.ix[n.replace('*', d > 0 ? 'L' : 'R')];
          v.set(x * d, y, z)
            .applyQuaternion(r.Q[b])
            .add(r.P[b]);
          m = Math.min(m, v.y - r.ground(v.x, v.z));
        }
      return m;
    }
    const base = r.ground(r.pos.x, r.pos.z);
    for (let i = T.first[g0], n = T.first[g1 + 1]; i < n; i++) {
      let x = 0,
        y = 0,
        z = 0;
      for (let q = 0; q < 4; q++) {
        const w = T.w[i * 4 + q],
          b = T.bone[i * 4 + q],
          o = i * 12 + q * 3;
        if (w < 0.01) continue;
        v.set(T.off[o], T.off[o + 1], T.off[o + 2])
          .applyQuaternion(r.Q[b])
          .add(r.P[b]);
        x += v.x * w;
        y += v.y * w;
        z += v.z * w;
      }
      if (y - base < m + 0.5) m = Math.min(m, y - r.ground(x, z));
    }
    return m;
  }
  // a leg that is taken off its hoof, or the one that has it already
  loose(L) {
    if (!(L.fk instanceof Limp)) {
      L.fk = new Limp(this.r, L);
      L.fk.take();
    } else if (!L.fk.k) L.fk.take();
    return L.fk;
  }
  // dead weight: from standing on the hoof to lying where it drops
  limp(L, dt) {
    const r = this.r,
      F = this.fall,
      t = r.t,
      k0 = F.leg[L.front ? 0 : 1],
      down = L.side === r.fall;
    // thrown through the air no hoof stays where it stood
    if (t < k0 && !this.fly && !(L.over > 0.03 && t > 0.2) && !(L.fk?.k > 0)) return;
    const K = this.loose(L),
      A = L.front ? (down ? LIMP.fore2 : LIMP.fore) : down ? LIMP.hind2 : LIMP.hind,
      z = F.thud,
      // a last kick when it has been down for a while
      kick = (L.front ? 0.14 : 0.22) * Math.exp(-(((t - z - 0.8 - (down ? 0.2 : 0)) / 0.13) ** 2));
    K.k = Math.min(1, K.k + dt / (this.fly ? 0.05 : 0.12));
    K.dt = dt;
    K.wantAb = null;
    K.rate = lerp(9, 5, ss(z - 0.2, z + 0.3, t));
    // a foreleg that gives way lands on its knee first
    const on = L.front ? 1 - ss(16, 50, Math.abs(F.roll(t))) : 0,
      tip = F.pitch(t) * D;
    if (on > 0) K.wantAb = L.side * 0.05;
    for (let i = 0; i < 5; i++) K.want[i] = lerp(A[i] + (i > 0 ? kick * (i > 2 ? 2 : 1) : 0), KNEEL[i] + (i ? tip : tip * 0.5), on);
    if (on > 0.5) K.rate = 15;
  }
}
