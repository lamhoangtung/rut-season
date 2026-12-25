// How an elk gets from here to there. Nothing in here is a clip and no gait is ever mixed with another one.
//
// Timing: a gait is a rhythm, the moment in the stride at which each hoof should land. Every leg keeps its own time and is only
//   nudged towards that rhythm while it is in the air, so a walk turns into a trot the way it does in the animal: one hind leg hurries.
// Weight: a hoof on the ground pushes back with a force that rises and falls over the step. The trunk is a mass that these forces
//   lift, drop, tip and roll. The bob of the back, the nod of the head and the sink of the fetlocks all come out of that.
// Legs in the air: the hoof is carried forward along a path to its next foothold, and how high it goes follows from joints that
//   fold and unfold like the muscles ask, late and with a whip at the end, because the parts below them have weight.
//
// Rhythm, step length and the share of the stride on the ground are measured: the walk from footage of a rutting bull (60 fps,
// side on), trot and gallop from Muybridge's elk (Animal Locomotion, 1887, plates 692, 693 and 695).
import { clamp, lerp, ss, frac, wrap, spring, tab } from './elk-math.js';

const G = 9.81;
// speed, strides per second, share of the stride a fore / hind hoof is on the ground
const WALK = { v: [0, 0.6, 1.3, 2, 2.8], f: [0.62, 0.72, 0.99, 1.23, 1.42], F: [0.72, 0.68, 0.64, 0.61, 0.56], H: [0.72, 0.68, 0.64, 0.6, 0.57] },
  TROT = {
    v: [1.8, 2.8, 3.8, 4.8, 6.2, 8.5],
    f: [1.28, 1.4, 1.52, 1.64, 1.84, 2.05],
    F: [0.56, 0.52, 0.45, 0.39, 0.33, 0.28],
    H: [0.58, 0.53, 0.455, 0.39, 0.325, 0.27],
  },
  RUN = {
    v: [1, 4.5, 6.2, 8, 10, 13],
    f: [1.72, 1.78, 1.88, 2.1, 2.28, 2.46],
    F: [0.46, 0.41, 0.37, 0.325, 0.28, 0.235],
    H: [0.5, 0.45, 0.41, 0.355, 0.305, 0.25],
  };
// when each hoof lands, in strides: left hind, left fore, right hind, right fore
const LANDS = {
  slow: [0, 0.27, 0.5, 0.77],
  walk: [0, 0.385, 0.5, 0.885],
  trot: [0, 0.59, 0.5, 1.09],
  canter: [0, 0.56, 0.2, 0.32],
  gallop: [0, 0.45, 0.08, 0.21], // hind, hind, then across to the fore on the same side: the rotary gallop of deer
};
// where the middle of the step lies, ahead of (+) or behind the standing hoof
const MID = { walk: [-0.115, 0.01, -0.115, 0.01], trot: [-0.07, 0.02, -0.07, 0.02], run: [0.02, 0.09, 0.11, -0.02] };
const FORE = 0.57; // the share of the weight on the forelegs, antlers included
// how the push of one hoof rises and falls while it is down, u = 0..1, average 1
const push = {
  walk: u => (Math.sin(Math.PI * u) + 0.3 * Math.sin(3 * Math.PI * u)) / 0.7003,
  trot: u => Math.sin(Math.PI * u) / 0.6366,
  run: u => Math.sin(Math.PI * u ** 0.88) / 0.634,
};
const SWAP = [2, 3, 0, 1]; // the same gait with left and right exchanged

export class Gait {
  constructor(rig) {
    this.r = rig;
    this.kind = 'walk';
    this.lead = 1;
    this.lands = LANDS.walk.slice();
    this.reset();
  }
  reset() {
    const r = this.r;
    Object.assign(this, {
      moving: false,
      f: 0.7,
      since: 9,
      y: 0,
      yv: 0,
      p: 0,
      pv: 0,
      l: 0,
      lv: 0,
      x: 0,
      xv: 0,
      d: 0,
      dv: 0,
      ay: 0,
      ap: 0,
      y0: 0,
      nod: 0,
      nodV: 0,
      lame: 0,
      aF: 1,
      aM: 0,
      restT: 5 + Math.random() * 6,
    });
    r.phase = Math.random();
    this.idle = null;
    for (const L of r.legs)
      Object.assign(L, {
        u: 0.4,
        u0: 0.4,
        F: L.front ? FORE / 2 : (1 - FORE) / 2,
        E: 0,
        Ev: 0,
        K: 0,
        Kv: 0,
        rho: 0,
        rhoV: 0,
        sig: 0,
        wx: 0,
        wz: 0,
        rest: 0,
        rk: 0,
      });
  }
  // ---- which rhythm, given how fast it goes and how fast it would like to go
  choose(ve, want, dt) {
    const r = this.r,
      k = this.kind,
      h = r.hurt,
      lame = Math.max(h.lf, h.rf, h.lh, h.rh);
    this.since += dt;
    let n = k;
    if (this.since > 0.28 || k === 'walk') {
      const sprint = want > 7.4 && lame < 0.5;
      if (k === 'walk') n = sprint && ve > 1.15 ? 'run' : ve > 2.45 ? 'trot' : k;
      else if (k === 'trot') n = ve < 2.0 ? 'walk' : (ve > 7 || (sprint && ve > 4.4)) && lame < 0.6 ? 'run' : k;
      else n = ve < 1.9 ? 'walk' : (ve < 5.5 && !sprint) || lame > 0.7 ? 'trot' : k;
    }
    let lead = this.lead;
    // galloping round a bend it leads with the inside legs, and changes over when the bend changes
    if (n === 'run' && (n !== k || this.since > 0.9) && Math.abs(r.w) > 0.3) lead = Math.sign(r.w);
    if (n !== k || lead !== this.lead) {
      this.kind = n;
      this.lead = lead;
      this.since = 0;
      this.schedule(ve);
      r.phase = this.match();
    } else this.schedule(ve);
  }
  schedule(ve) {
    const k = this.kind,
      T = k === 'walk' ? WALK : k === 'trot' ? TROT : RUN,
      Y = this.r.style, // another animal: its own rhythm, step rate and share of the stride on the ground
      A = Y.lands ? { ...LANDS, ...Y.lands } : LANDS,
      a = k === 'walk' ? A.slow : k === 'trot' ? A.trot : A.canter,
      b = k === 'walk' ? A.walk : k === 'trot' ? A.trot : A.gallop,
      m = k === 'walk' ? ss(0.6, 1.9, ve) : ss(5.6, 9, ve),
      vig = this.r.vigor ?? 1;
    this.f = tab(T.v, T.f, ve) * (Y.rate ?? 1) * (0.94 + 0.06 * vig) * (1 - 0.12 * ss(0.15, 0.7, this.r.wade || 0));
    // sideways a leg can only reach a hand or two: short quick steps
    this.f = Math.max(this.f, Math.min(1.9, Math.abs(this.r.u) * 1.55));
    this.dF = clamp(tab(T.v, T.F, ve) * (Y.duty ?? 1), 0.12, 0.8);
    this.dH = clamp(tab(T.v, T.H, ve) * (Y.duty ?? 1), 0.12, 0.8);
    const flip = k === 'run' && this.lead < 0;
    for (let i = 0; i < 4; i++) this.lands[i] = lerp(a[flip ? SWAP[i] : i], b[flip ? SWAP[i] : i], m);
    this.mid = k === 'walk' ? MID.walk : k === 'trot' ? MID.trot : MID.run;
    this.flip = flip;
  }
  duty(L) {
    const h = this.sore(L);
    return (L.front ? this.dF : this.dH) * (1 - 0.32 * h); // a sore leg is on the ground for less of the stride
  }
  sore(L) {
    const h = this.r.hurt;
    return clamp(L.front ? (L.side > 0 ? h.lf : h.rf) + 0.35 * h.shoulder : (L.side > 0 ? h.lh : h.rh) + 0.35 * h.rump, 0, 1);
  }
  // the point of the new rhythm that asks the least hurry of the legs
  match() {
    const legs = this.r.legs,
      now = legs.map(L => (L.swing ? this.duty(L) + L.s * (1 - this.duty(L)) : L.u * this.duty(L)));
    let best = 0,
      low = 1e9;
    for (let k = 0; k < 64; k++) {
      const p = k / 64;
      let c = 0;
      for (let i = 0; i < 4; i++) {
        const e = now[i] - frac(p - this.lands[i]),
          d = e - Math.round(e);
        c += d * d * (legs[i].swing ? 1 : 1.4);
      }
      if (c < low) {
        low = c;
        best = p;
      }
    }
    return best;
  }

  // ---- one tick: who stands, who swings
  step(dt, ve, want) {
    const r = this.r,
      legs = r.legs;
    this.ve = ve;
    this.choose(ve, want, dt);
    const go = ve > (this.moving ? 0.09 : 0.14);
    if (go && !this.moving) {
      // setting off: the hoof that is furthest behind goes first
      this.moving = true;
      for (const L of legs) {
        if (!L.swing) L.u = clamp(0.5 - ((r.toBody(L.T).z - L.n.z) * (r.v < -0.05 ? -1 : 1)) / 0.55 - (r.w * L.side * 0.12 || 0), 0.05, 0.97);
        L.home = false;
      }
      r.phase = this.match();
    }
    if (!go && this.moving) this.moving = false;
    r.moving = this.moving;
    if (this.moving) r.phase += this.f * dt;
    this.settle(dt);
    let down = 0;
    for (const L of legs) if (!L.swing) down++;
    const least = this.kind === 'walk' ? (ve < 0.45 ? 3 : 2) : 0;
    for (let i = 0; i < 4; i++) {
      const L = legs[i];
      if (r.held(L, dt)) continue;
      const duty = this.duty(L),
        ph = (L.ph = frac(r.phase - this.lands[i]));
      L.u0 = L.u;
      L.mid +=
        ((this.moving ? this.mid[this.flip ? SWAP[i] : i] * ss(0.05, 1.2, Math.abs(r.v)) * (r.v < -0.05 ? -0.5 : 1) : 0) - L.mid) * (1 - Math.exp(-7 * dt));
      if (!L.swing) {
        if (!this.moving) {
          L.u += (0.4 - L.u) * (1 - Math.exp(-5 * dt));
          continue;
        }
        // time left on the ground according to the rhythm
        const late = ph - duty;
        let left = late < 0 ? -late / this.f : late < 0.55 * (1 - duty) ? 0 : (1 - ph + duty) / this.f;
        L.Ts = duty / this.f;
        const at = r.toBody(L.T),
          // how the hip above it moves: along, sideways and round
          hz = r.v - r.w * L.n.x,
          hx = r.u + r.w * L.n.z,
          behind = (at.z - L.n.z) * hz + (at.x - L.n.x) * hx < 0.02 * (Math.abs(hz) + Math.abs(hx));
        // a leg that is nearly straight behind the body has to leave, whatever the rhythm says
        L.tight = L.over > -0.02 && behind ? Math.min(1, (L.tight || 0) + dt * (4 + 500 * Math.max(0, L.over + 0.014))) : 0;
        if ((L.tight > 0.9 && L.over > 0) || (behind && L.over > 0.02)) left = 0;
        L.u = Math.min(1, L.u + (dt * (1 - L.u)) / Math.max(left, dt));
        if ((left <= dt || L.u >= 0.999) && down > least) {
          this.lift(L);
          down--;
        }
      }
      if (L.swing) {
        const quick = L.back ? (this.kind === 'walk' ? 0.24 : this.kind === 'trot' ? 0.2 : 0.17) : 0.09;
        let left;
        if (this.moving && !L.home) left = ph > duty * 0.45 ? (1 - ph) / this.f : 0;
        else left = L.left = Math.max(0, (L.left ?? 0.4) - dt);
        // a leg can hurry, but not arbitrarily
        if (L.fresh) L.tw = Math.max(left, quick);
        else L.s = Math.min(1, L.s + Math.min((dt * (1 - L.s)) / Math.max(left, dt), dt / quick));
        if (L.s >= 0.9995) {
          L.s = 1;
          r.swingLeg(L, dt);
          r.touch(L);
          down++;
        }
      }
    }
    this.weigh(dt);
  }
  // standing about: put stray hooves straight, now and then rest a hind leg on its toe
  settle(dt) {
    const r = this.r,
      legs = r.legs;
    this.restT -= dt;
    if (this.moving || r.mode || r.graze > 0.3) {
      if (this.idle) this.idle.rest = 0;
      this.idle = null;
      this.restT = Math.max(this.restT, 3);
    } else if (this.restT < 0) {
      if (this.idle) {
        this.idle.rest = 0;
        this.idle = null;
        this.restT = 1.5 + Math.random() * 5;
      } else {
        const a = this.sore(legs[0]),
          b = this.sore(legs[2]);
        this.idle = legs[a > b + 0.05 ? 0 : b > a + 0.05 ? 2 : Math.random() < 0.5 ? 0 : 2];
        this.idle.rest = 1;
        this.restT = 6 + Math.random() * 9;
      }
    }
    if (this.moving) return;
    let busy = false,
      worst = null,
      e = 0.085;
    for (const L of legs) {
      if (L.swing) {
        busy = true;
        if (!L.home) {
          L.home = true;
          L.left = Math.max(0.1, (1 - L.s) * 0.42);
        }
        continue;
      }
      const b = r.toBody(L.T),
        d = Math.hypot(b.x - L.n.x, b.z - L.n.z - L.st - 0.13 * L.rest) + 0.05 * Math.abs(wrap(L.yaw - r.yaw));
      if (d > e) {
        e = d;
        worst = L;
      }
    }
    if (!busy && worst) {
      this.lift(worst);
      worst.home = true;
      worst.left = 0.4 + Math.random() * 0.12;
    }
  }
  // a hoof leaves the ground: from here on the leg is on its own
  lift(L) {
    const r = this.r,
      q = clamp(1.2 - Math.abs(r.v) * 0.08, 0.3, 1);
    // no two steps are alike: each leg wanders a little around its usual track
    L.wx += ((Math.random() - 0.5) * 0.05 - L.wx) * 0.6;
    L.wz += ((Math.random() - 0.5) * 0.09 - L.wz) * 0.6;
    L.jx = L.wx * q;
    L.jz = L.wz * q;
    L.jh = 1 + (Math.random() - 0.5) * 0.3;
    L.jt = (Math.random() - 0.5) * 0.06;
    L.swing = true;
    L.s = L.s0 = 0;
    L.r0.copy(r.toBody(L.T));
    L.r0.z += r.pastern(L, L.beta, L.past);
    L.fresh = L.sim = true;
    L.back = L.ease = 1;
    L.q0 = 0;
    L.yp = L.wl = L.cl = 0;
    L.hs = Math.max(0, L.T.y - r.ground(L.T.x, L.T.z));
    // the joints start from where the ground left them
    L.E = L.e ?? 0;
    L.K = L.front ? (L.k ?? 0) : 0;
    L.Ev = clamp(L.eV || 0, -9, 9);
    L.Kv = L.front ? clamp(L.kV || 0, -9, 9) : 0;
    L.phi3 ??= 0;
    L.phiS = L.phi3;
    L.led = 0;
    L.rho = L.past - L.phi3;
    L.sig = L.beta - L.past;
    L.rhoV = L.rateP || 0;
    L.b0 = L.beta;
    L.p0 = L.past;
    // how far this leg folds: more when it hurries, in water and on rough ground, less when it is tired or sore
    const v = Math.abs(this.ve),
      fold = r.style.fold ?? 1, // how high it picks its feet up
      k = this.moving ? this.kind : 'idle',
      vig = 0.72 + 0.28 * (r.vigor ?? 1),
      water = 1 + 0.55 * ss(0.05, 0.45, r.wade || 0),
      sore = 1 - 0.35 * this.sore(L),
      m = L.jh * vig * water * sore * fold;
    if (L.front) {
      L.Ep = (k === 'walk' ? lerp(0.27, 0.38, ss(0.3, 2.2, v)) : k === 'trot' ? lerp(0.52, 0.66, ss(2, 6, v)) : k === 'run' ? 0.78 : 0.2) * m;
      L.Kp = (k === 'walk' ? lerp(0.74, 0.95, ss(0.3, 2.2, v)) : k === 'trot' ? lerp(1.15, 1.45, ss(2, 6, v)) : k === 'run' ? 1.5 : 0.5) * m;
    } else {
      L.Ep = (k === 'walk' ? lerp(0.2, 0.3, ss(0.3, 2.2, v)) : k === 'trot' ? lerp(0.44, 0.66, ss(2, 6, v)) : k === 'run' ? 0.88 : 0.24) * m;
      L.Kp = 0;
    }
    L.Rp = (k === 'walk' ? lerp(0.45, 0.8, ss(0.2, 2, v)) : k === 'trot' ? 0.95 : k === 'run' ? 0.85 : 0.4) * (0.8 + 0.2 * L.jh);
  }

  // ---- weight: the hooves push, the trunk answers
  weigh(dt) {
    const r = this.r,
      legs = r.legs,
      k = this.moving ? this.kind : 'stand',
      P = k === 'trot' ? push.trot : k === 'run' ? push.run : push.walk,
      v = Math.abs(r.v),
      n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n,
      air = r.air,
      // muscles hold the trunk at a height and level it; softer the faster it goes, so that the weight shows
      wy = k === 'stand' ? 9 : k === 'walk' ? 6.5 : 4.2,
      wp = k === 'stand' ? 8 : k === 'walk' ? 6.5 : k === 'run' ? 6.2 : 4.8,
      lift = k === 'run' ? 0.72 : k === 'trot' ? 0.95 : 1.05,
      // slowly, step by step, the weight is always balanced over the hooves that are down; only pace throws it about
      free = k === 'walk' ? ss(0.5, 2, v) : 1;
    const low = (k === 'stand' ? 0 : k === 'walk' ? -0.012 - 0.006 * v : k === 'trot' ? -0.028 : -0.05 - 0.012 * ss(7, 12, v)) - 0.03 * (1 - (r.vigor ?? 1));
    spring(this, 'y0', low, 5, dt);
    let stand = 0;
    let grounded = false;
    for (const L of legs) if (!L.swing) grounded = true;
    if (k === 'stand') for (const L of legs) stand += L.swing ? 0 : (L.front ? FORE : 1 - FORE) * (1 - 0.75 * L.rk) * (1 - 0.7 * this.sore(L));
    for (const L of legs) L.sum = 0;
    let { y, yv, ay, p, pv, ap, l, lv, x, xv, d, dv, nod, nodV, aF, aM } = this;
    const y0 = this.y0,
      gain = k === 'walk' ? 210 : k === 'trot' ? 75 : k === 'run' ? 84 : 60;
    for (let q = 0; q < n; q++) {
      const w = (q + 0.5) / n;
      let F = 0,
        M = 0,
        R = 0,
        X = 0,
        S = 0;
      for (const L of legs) {
        if (L.swing || air) continue;
        const share = (L.front ? FORE : 1 - FORE) / 2,
          sore = this.sore(L);
        let f;
        if (k === 'stand') f = stand ? ((L.front ? FORE : 1 - FORE) * (1 - 0.75 * L.rk) * (1 - 0.7 * sore)) / stand : 0;
        else {
          const u = lerp(L.u0, L.u, w);
          f = (share / Math.max(0.2, this.duty(L))) * P(u) * (1 - 0.6 * sore);
          S += f * (2 * u - 1) * (1 - 0.6 * sore);
        }
        L.sum += f / n;
        F += f;
        M += (L.front ? 1 - FORE : -FORE) * 1.1 * f; // arms from the middle of the weight to shoulders and hips
        R += L.side * f;
        X += L.side * f;
      }
      if (air || (k === 'stand' && !grounded)) F = 1;
      if (k !== 'stand' && !air) {
        // over a stride the legs carry the weight, no more and no less, and it hangs level between them
        aF += (F - aF) * 3 * h;
        aM += (M - aM) * 3 * h;
        F /= clamp(aF, 0.6, 1.6);
        M -= 0.85 * aM;
      }
      if (free < 1 && F > 0) {
        F = lerp(1, F, free);
        M *= 0.2 + 0.8 * free;
      }
      ay = G * (F - 1) * lift - wy * wy * (y - y0) - 1.3 * wy * yv;
      yv += ay * h;
      y += yv * h;
      ap = air ? -3 * pv - 9 * p : (G * M * lift) / 0.36 - wp * wp * p - 1.0 * wp * pv;
      pv += ap * h;
      p += pv * h;
      lv += ((k === 'walk' || k === 'stand' ? 1.5 : 1) * R - 90 * l - 9 * lv) * h;
      l += lv * h;
      xv += ((k === 'walk' ? 1.35 : 0.8) * X * (air ? 0 : 1) - 36 * x - 8 * xv) * h;
      x += xv * h;
      dv += (2.4 * S - 42 * d - 7 * dv) * h;
      d += dv * h;
      // the head hangs on the neck like a weight on a rod: it nods when the withers jerk
      const aw = ay + ap * 0.45;
      nodV += (-gain * aw - 81 * nod - 8.5 * nodV) * h;
      nod += nodV * h;
    }
    this.yv = yv;
    this.ay = ay;
    this.pv = pv;
    this.ap = ap;
    this.l = l;
    this.lv = lv;
    this.x = x;
    this.xv = xv;
    this.d = d;
    this.dv = dv;
    this.nodV = nodV;
    this.aF = aF;
    this.aM = aM;
    this.y = clamp(y, -0.2, 0.16);
    this.p = clamp(p, -0.3, 0.3);
    this.nod = clamp(nod, -11, 11);
    // a sore foreleg: the head comes up as it lands and sinks onto the good one. A sore hind leg: the head goes down with it
    let lame = 0;
    if (k !== 'stand')
      for (let i = 0; i < 4; i++) {
        const L = legs[i],
          b = this.sore(L);
        if (b < 0.03) continue;
        const on = L.swing ? 0 : Math.sin(Math.PI * L.u),
          o = legs[i ^ 2],
          other = o.swing ? 0 : Math.sin(Math.PI * o.u);
        lame += b * (L.front ? 15 * on - 9 * other : 4 * other - 8 * on);
      }
    spring(this, 'lame', lame, 13, dt);
    const e = 1 - Math.exp(-90 * dt);
    for (const L of legs) {
      L.F += (L.sum - L.F) * e;
      L.load = clamp(L.F * 1.5, 0, 1);
    }
  }
  // coming down from a jump on hoof A
  land(v, A) {
    const r = this.r;
    this.yv = -0.3 * v;
    this.pv += 0.5;
    this.kind = r.v > 5 ? 'run' : r.v > 2.6 ? 'trot' : 'walk';
    this.lead = -A.side;
    this.since = 0;
    this.moving = r.moving = true;
    this.schedule(r.v);
    r.phase = this.lands[r.legs.indexOf(A)] + 0.001;
    for (const L of r.legs) {
      if (L === A || !L.swing) continue;
      if (L.front && L.T.y - r.ground(L.T.x, L.T.z) < 0.02) {
        r.touch(L, 0.7);
        continue;
      }
      this.lift(L);
      // it is folded already and half way through its swing
      L.back = 0;
      L.q0 = 0.42;
      if (L.front) {
        // stretched out already: it only has to come down
        L.q0 = 0.86;
        L.ease = 0.1;
        L.h0 = L.hs;
        L.Ep *= 0.1;
        L.Kp *= 0.1;
      }
    }
    r.touch(A, 1);
  }

  // ---- where a hoof in the air is going to land, in the frame of the body at that moment
  aim(L, o) {
    const r = this.r,
      v = r.vS,
      u = r.u,
      w = r.w,
      still = 1 - Math.min(1, (Math.abs(v) + Math.abs(u)) / 0.6),
      go = this.moving && !L.home,
      Ts = go ? this.duty(L) / this.f : 0,
      h = Ts / 2,
      c = Math.cos(w * h),
      q = Math.sin(w * h),
      // half a step ahead of the hip, along the path the body is going to take
      fx = Math.abs(w) > 1e-3 ? (v * (1 - c)) / w : 0,
      fz = Math.abs(w) > 1e-3 ? (v * q) / w : v * h,
      sore = this.sore(L),
      k = this.kind,
      narrow = go ? (k === 'run' ? 0.42 : k === 'trot' ? 0.24 : 0.14 * Math.min(1, Math.abs(v))) * (1 - Math.min(1, Math.abs(u))) : 0,
      wide = r.mode === 'hurt' || r.mode === 'lock' ? 0.05 : 0.03 * (1 - (r.vigor ?? 1)),
      nx = L.n.x * (1 - narrow) + L.jx + L.side * wide,
      nz = L.n.z + (go ? L.mid : 0) + L.jz + (L.st + 0.13 * L.rest) * still + (go ? clamp((v - (r.c.want ?? v)) * 0.025, -0.05, 0.07) : 0);
    o.x = fx + nx * c + nz * q + u * h;
    o.z = fz * (1 - 0.3 * sore) - nx * q + nz * c;
    if (!go) return o;
    const left = Math.max(0, (1 - L.s) * (L.tw || 0.4));
    if (k === 'walk' && !L.front && v > 0.4) {
      // the hind hoof likes the print the fore hoof has just left
      const A = r.legs[L.side > 0 ? 1 : 3],
        b = r.toBody(A.print || A.T),
        bz = b.z - v * left - 0.02,
        bx = b.x - u * left,
        near = (1 - ss(0.1, 0.22, Math.abs(bz - o.z))) * (1 - ss(0.07, 0.14, Math.abs(bx - o.x))) * (1 - ss(0.25, 0.6, Math.abs(w)));
      o.x = lerp(o.x, bx, 0.75 * near);
      o.z = lerp(o.z, bz, 0.75 * near);
      // but never lands on it while the hoof is still there
      if (!A.swing) o.z = Math.min(o.z, b.z - v * left - 0.17);
    }
    // nor on the leg beside it
    const B = r.legs[r.legs.indexOf(L) ^ 2];
    if (!B.swing) {
      const b = r.toBody(B.T),
        gap = (o.x - (b.x - u * left)) * L.side;
      if (gap < 0.1 && Math.abs(o.z - (b.z - v * left)) < 0.2) o.x += (0.1 - gap) * L.side;
    }
    return o;
  }
}
