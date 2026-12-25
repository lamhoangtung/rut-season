// The elk's body: trunk, spine, neck and four legs solved from the hoof up. No canned clips and no blending between any.
// When each hoof lifts and lands, how the weight moves the trunk and how a leg swings is decided in elk-gait.js;
// here the hooves are pinned to the ground while they carry weight and every bone finds its place between them.
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { D, AX, AY, AZ, clamp, lerp, ss, wrap, spring, wobble, tab, track, eu } from './elk-math.js';
import { Gait } from './elk-gait.js';
import { Fight } from './elk-fight.js';
import { Acts, BUGLE_START, CHUCKLES } from './elk-acts.js';
import { Face } from './elk-face.js';
export { clamp, lerp, ss, spring, tab, track, BUGLE_START, CHUCKLES };

const LONG = 0.085; // half of what the trunk gained over the first sculpt

const STILL = { dir: null, speed: 0 };
const GRAV = 12.5,
  PUSH = 0.13; // s in which the hind legs straighten and bring him up to speed

export class ElkRig {
  constructor(meta, opt = {}) {
    this.names = meta.joints.map(j => j[0]);
    this.par = meta.joints.map(j => j[1]);
    this.rest = meta.joints.map(j => new V3(j[2], j[3], j[4]));
    this.n = this.names.length;
    this.ix = Object.fromEntries(this.names.map((n, i) => [n, i]));
    this.P = this.rest.map(v => v.clone());
    this.Q = this.rest.map(() => new Q4());
    this.local = this.rest.map(() => new Q4());
    this.off = this.rest.map((v, i) => (this.par[i] < 0 ? v.clone() : v.clone().sub(this.rest[this.par[i]])));
    this.jawRest = meta.jawOpen;
    // joints that keep elbows, knees and hocks round by turning half as far as the bone below them
    this.half = meta.half || [];
    const own = /^(tongue|lip|nos|throat|tri|glu|eye)/;
    this.extra = this.names.map((n, i) => (own.test(n) ? i : -1)).filter(i => i >= 0);
    this.flesh = ['tri', 'glu'].flatMap(n => ['L', 'R'].map(S => this.ix[n + S])).filter(i => i != null);
    this.necks = ['neck1', 'neck2', 'neck3'].map(n => this.ix[n]);
    this.cow = !!opt.cow;
    // what is different in another animal on the same skeleton, all optional:
    // { lands: { slow, walk, trot, canter, gallop }, rate, duty, fold, spine, neck, head, top, fmin: [fore, hind] }
    this.style = opt.style || meta.style || {};
    this.ground = opt.ground || (() => 0);
    this.pos = new V3();
    this.yaw = opt.yaw || 0;
    this.v = 0;
    this.w = 0;
    this.phase = 0;
    this.events = [];
    this.s = {
      neck: 34,
      head: -28,
      look: 0,
      lookP: 0,
      jaw: 0,
      roll: 0,
      bank: 0,
      bend: 0,
      gf: 0,
      gh: 0,
      pitchA: 0,
      drop: 0,
      dx: 0,
      sway: 0,
      ear0: 0,
      ear1: 0,
      earY0: 0,
      earY1: 0,
      crouch: 0,
      restK: 0,
      dly: 0,
      dro: 0,
      dk: 0,
      gather: 0,
      hipY: 0,
      shoY: 0,
      hipR: 0,
      hitch: 0,
      own: 0.001,
      walks: 0.001,
      trots: 0.001,
      runs: 0.001,
      lean: 0.001,
      side: 0.001,
      aim: 0.001,
      dip: 0.001,
      surge: 0.001,
      heave: 0.001,
      shoR: 0,
    };
    this.u = 0;
    this.lw = 0;
    this.acS = 0;
    this.dead = false;
    this.push = 0;
    this.wild = 0;
    this.probes = (meta.probes || []).map(q => ({
      b: q[0],
      v: new V3(q[1], q[2], q[3]).sub(this.rest[q[0]]),
      p: new V3(),
      head: q[0] === this.ix.head && q[2] > 1.62,
    }));
    this.g = { walk: 1, trot: 0, gallop: 0 };
    this.moving = false;
    this.mode = null;
    this.t = 0;
    this.time = Math.random() * 50;
    this.acc = 0;
    this.lastV = 0;
    this.jumpY = 0;
    this.jumpV = 0;
    this.air = false;
    this.blink = 0;
    this.nextBlink = 2;
    this.nextFlick = 1;
    this.idleT = 0;
    this.graze = 0;
    this.alert = 0;
    this.lookAt = null;
    const leg = (side, front) => {
      const S = side > 0 ? 'L' : 'R',
        nm = front ? ['hum', 'rad', 'mcar', 'fpas', 'fhoof'] : ['fem', 'tib', 'mtar', 'hpas', 'hhoof'];
      const j = nm.map(n => this.ix[n + S]),
        r = j.map(i => this.rest[i]),
        seg = (a, b) => {
          const y = b.y - a.y,
            z = b.z - a.z;
          return [Math.hypot(y, z), Math.atan2(z, y)];
        };
      const s1 = seg(r[0], r[1]),
        s2 = seg(r[1], r[2]),
        s3 = seg(r[2], r[3]),
        toe = new V3(r[4].x, 0, r[4].z + 0.062);
      const L = {
        side,
        front,
        j,
        scap: front ? this.ix['scap' + S] : -1,
        l: [s1[0], s2[0], s3[0]],
        a: [s1[1], s2[1], s3[1]],
        sg: front ? [-1, 1] : [1, -1],
        toe,
        h2t: r[4].clone().sub(toe),
        f2h: r[3].clone().sub(r[4]),
        n: new V3(toe.x * 0.95, 0, toe.z + (front ? 0 : 0.02)),
        T: new V3(),
        yaw: this.yaw,
        swing: false,
        s: 0,
        s0: 0,
        jx: 0,
        jz: 0,
        jh: 1,
        ab: 0,
        abV: 0,
        dk: 0,
        rk: 0,
        mid: 0,
        rest: 0,
        r0: new V3(),
        beta: 0,
        past: 0,
        sw: 0,
        load: 1,
        over: 0,
        b0: 0,
        p0: 0,
        ph: 0,
        step: 0,
      };
      L.gam0 = Math.atan2(r[3].x - r[0].x, -(r[3].y - r[0].y));
      L.fmin = this.style.fmin?.[front ? 0 : 1] ?? (front ? -0.42 : -0.58);
      L.K = L.eo = L.ko = 0;
      L.Lmax = this.len(L, L.fmin, 1, front ? 0 : 1);
      return L;
    };
    this.legs = [leg(1, false), leg(1, true), leg(-1, false), leg(-1, true)];
    for (const L of this.legs)
      for (const [i, k] of L.front
        ? [
            [1, 0],
            [2, 0],
            [2, 0.5],
            [2, 1],
          ]
        : [
            [1, 0],
            [2, 0],
            [2, 0.5],
            [2, 1],
          ])
        this.probes.push({ b: L.j[i], v: this.rest[L.j[i + 1]].clone().sub(this.rest[L.j[i]]).multiplyScalar(k), p: new V3(), leg: true, head: false });
    /* knees, hocks and cannons */ [-0.11, 0.08, 0.1, -0.07].forEach((k, i) => {
      this.legs[i].st = k;
    }); // nobody stands with all four feet square
    this.po = {};
    this.c = {};
    // how badly each part is hurt, 0..1: the gait and the posture answer to these
    this.hurt = { lf: 0, rf: 0, lh: 0, rh: 0, neck: 0, head: 0, flank: 0, rump: 0, shoulder: 0 };
    this.vigor = 1; // 1 = fresh, 0 = spent
    this.wade = 0; // depth of the water it stands in, metres
    this.gait = new Gait(this);
    this.fight = new Fight(this);
    this.acts = new Acts(this);
    this.face = new Face(this);
    this.place(opt.x || 0, opt.z || 0, this.yaw);
  }
  place(x, z, yaw) {
    this.pos.set(x, this.ground(x, z), z);
    this.yaw = yaw;
    this.v = this.w = this.u = this.acS = 0;
    this.dead = this.air = false;
    this.jumpY = 0;
    this.t = 0;
    const S = this.s;
    for (const k of ['hr', 'hp', 'hy', 'dr', 'dly', 'dro', 'dk']) S[k] = S[k + '_v'] = 0;
    S.pant = 0;
    const c = Math.cos(yaw),
      s = Math.sin(yaw);
    for (const L of this.legs) {
      L.swing = false;
      L.yaw = yaw;
      L.T.set(x + L.n.x * c + (L.n.z + L.st) * s, 0, z - L.n.x * s + (L.n.z + L.st) * c);
      L.T.y = this.ground(L.T.x, L.T.z);
      L.beta = L.past = 0;
      L.ab = L.abV = L.dk = 0;
      L.fk = null;
      L.jump = 0;
      L.hop = false;
    }
    this.gait.reset();
    this.s.gf = this.s.gh = this.pos.y;
    this.moving = false;
    this.mode = null;
    this.solve(1 / 60);
  }
  // how far a fold f bends elbow or stifle (e) and knee or hock (k). A leg that swings freely bends the way its joints
  // are moving at that moment and f only makes up the difference; stifle and hock always move together
  bend(L, f, a, b) {
    if (L.sim) {
      ek[0] = L.E + a * f;
      ek[1] = L.front ? Math.max(0, L.K + b * (f > 0 ? f : (0.35 * f * L.K) / (L.K + 0.15))) : ek[0]; // to reach out it opens the elbow first
    } else {
      ek[0] = L.front ? a * f + L.eo : f;
      ek[1] = L.front ? Math.max(0, (L.swing ? 0 : L.K) + (f > 0 ? (b * f * f) / (f + 0.22) : 0) + L.ko) : f;
    }
    return ek;
  }
  // the leg stops swinging freely (a jump, an act): from the angles it has now it eases into the plain fold
  guide(L, dt) {
    if (L.sim) {
      L.sim = false;
      L.eo = L.ko = 0;
      if (L.front && L.e != null) {
        const a = lerp(1, 0.62, L.sw),
          b = L.sw * 1.3;
        this.bend(L, this.fold(L, L.d, a, b), a, b);
        L.eo = L.e - ek[0];
        L.ko = L.k - ek[1];
      }
    } else if (L.eo || L.ko) {
      const k = Math.exp(-9 * dt);
      L.eo *= k;
      L.ko *= k;
    }
  }
  // length of the chain for those angles; r[1..3]: its direction and the angles between the bones
  len(L, f, a, b, r) {
    this.bend(L, f, a, b);
    const A = L.a,
      l = L.l,
      k1 = A[1] - A[0] + L.sg[0] * ek[0],
      k2 = k1 + A[2] - A[1] + L.sg[1] * ek[1],
      y = l[0] + l[1] * Math.cos(k1) + l[2] * Math.cos(k2),
      z = l[1] * Math.sin(k1) + l[2] * Math.sin(k2);
    if (r) {
      r[1] = Math.atan2(z, y);
      r[2] = k1;
      r[3] = k2;
    }
    return Math.sqrt(y * y + z * z);
  }
  fold(L, d, a, b) {
    const e = L.sim ? L.E : L.front ? L.eo : 0;
    let lo = (L.fmin - e) / a,
      hi = ((L.front ? 2.3 : 1.55) - e) / a;
    // from one frame to the next it changes little: two or three steps from the last answer nearly always do
    if (L.f0 != null) {
      let f = clamp(L.f0, lo, hi),
        l = this.len(L, f, a, b),
        k = L.df;
      for (let i = 0; i < 4; i++) {
        if (Math.abs(l - d) < 1e-4) {
          if (L.front && ek[1] > 2.36) break;
          L.df = k;
          return (L.f0 = f);
        }
        const g = clamp(f + clamp((d - l) / k, -0.25, 0.25), lo, hi);
        if (Math.abs(g - f) < 1e-7) break;
        const m = this.len(L, g, a, b),
          q = (m - l) / (g - f);
        if (!(q < -0.01)) break;
        k = q;
        f = g;
        l = m;
      }
    }
    // flesh stops a knee at some 135 degrees
    while (L.front && hi > lo + 0.1 && this.bend(L, hi, a, b)[1] > 2.36) hi -= 0.08;
    let p = this.len(L, lo, a, b),
      q = this.len(L, hi, a, b);
    if (d >= p) return lo;
    if (d <= q) return hi;
    for (let i = 0; i < 14; i++) {
      // half bisection, half chord: a tenth of a millimetre after five or six rounds
      const m = i & 1 ? (lo + hi) / 2 : clamp(lo + ((hi - lo) * (p - d)) / (p - q), lo + (hi - lo) * 0.02, hi - (hi - lo) * 0.02),
        l = this.len(L, m, a, b);
      if (Math.abs(l - d) < 1e-4) {
        L.f0 = m;
        L.df = (q - p) / (hi - lo || 1e-3);
        if (!(L.df < -0.01)) L.df = -0.3;
        return m;
      }
      if (l > d) {
        lo = m;
        p = l;
      } else {
        hi = m;
        q = l;
      }
    }
    return (lo + hi) / 2;
  }
  // ---- commands
  jump() {
    if (this.dead || (this.mode && this.mode !== 'bugle')) return false;
    this.mode = 'jump';
    this.t = 0;
    this.stage = 0;
    this.jumpRun = this.v > 2.5;
    this.Tc = this.jumpRun ? 0.17 : 0.3;
    this.launchV = Math.max(this.v, 3.4);
    return true;
  }
  // what happens in a fight lives in elk-fight.js, everything else an elk does on the spot in elk-acts.js
  attack(o) {
    return this.fight.attack(o);
  }
  dodge(o) {
    return this.fight.dodge(o);
  }
  knock(dx, dz, pw, front = true, region = null) {
    this.fight.knock(dx, dz, pw, front, region);
  }
  die(dx, dz) {
    this.fight.die(dx, dz);
  }
  lock(on) {
    this.fight.lock(on);
  }
  impact(solid) {
    this.fight.impact(solid);
  }
  bugle(o) {
    return this.acts.bugle(o);
  }
  act(name, o) {
    return this.acts.start(name, o);
  }
  stopAct() {
    this.acts.stop();
  }
  // the best it can still do: a bad leg or an empty tank slows it down whatever the plan was
  top() {
    const h = this.hurt,
      leg = Math.max(h.lf, h.rf, h.lh, h.rh, 0.6 * h.shoulder, 0.6 * h.rump);
    return lerp(this.style.top ?? 13.5, 2.6, ss(0.2, 0.95, leg)) * (0.55 + 0.45 * ss(0, 0.35, this.vigor));
  }
  emit(type, data) {
    this.events.push({ type, ...data });
  }

  // ---- one simulation tick. inp: {dir: world yaw | null, speed: m/s}
  update(dt, inp) {
    if (dt <= 0) return;
    if (dt > 0.034) {
      const n = Math.ceil(dt / 0.034);
      for (let i = 0; i < n; i++) this.update(dt / n, inp);
      return;
    }
    if (this.dead && this.t > 8) return;
    this.time += dt;
    const s = this.s,
      m = this.mode;
    if (this.dead) inp = STILL;
    let want = Math.min(inp.speed || 0, this.top()),
      dir = inp.dir;
    if (m) this.t += dt;
    // ---- steering
    const c = this.c;
    c.want = want;
    c.dir = dir;
    this.acts.steer(c, dt, inp);
    want = c.want;
    dir = c.dir;
    // facing one way and stepping another: sidestep, circle, back off
    const face = c.face ?? inp.face;
    let uT = 0;
    if (face != null && dir != null && !this.dead) {
      const rel = wrap(dir - this.yaw);
      uT = Math.sin(rel) * Math.min(want, 2.2);
      want *= Math.cos(rel);
      dir = face;
    }
    let err = dir == null ? 0 : wrap(dir - this.yaw),
      a = Math.abs(err);
    if (want > 0 && a > 1.1) want = Math.min(want, lerp(this.v > 4 ? 3.4 : 1.1, 0.55, ss(1.1, 2.6, a)));
    const wmax = this.v > 6 ? 1.55 : this.v > 2.6 ? 1.9 : 1.75;
    let wt = clamp(err * 3.2, -wmax, wmax);
    if (dir == null || (want < 0.05 && a < 0.12)) wt = 0;
    if (this.air) wt *= 0.25;
    else if (Math.abs(this.v) < 2.5) {
      // it cannot turn faster on the spot than its legs can follow
      let o = 0;
      for (const L of this.legs) if (!L.swing && L.F > 0.05) o = Math.max(o, L.over || 0);
      wt *= 1 - 0.85 * ss(0.01, 0.09, o);
    }
    let up = want > 7.4 ? lerp(3.2, 5, ss(0, 1.6, this.v)) : this.v < 2 ? 2.7 : 4.6,
      dn = this.v > 5 ? 6.5 : 4.2,
      sharp = 11;
    Object.assign(c, { want, wt, up, dn, sharp, err });
    this.fight.steer(c, dt, inp);
    ({ want, wt, up, dn, sharp } = c);
    if (m === 'jump' && this.stage >= 1 && this.air) {
      want = this.v;
    } else if (m === 'jump' && !this.jumpRun && this.stage === 0) want = Math.max(this.v, 0.4);
    // weight: the push builds up and dies away instead of switching on and off
    {
      const at = clamp((want - this.v) * 7, -dn, up);
      this.acS += (at - this.acS) * (1 - Math.exp(-sharp * dt));
      if (this.air) this.acS = 0;
      const nv = this.v + this.acS * dt;
      this.v = (want - this.v) * (want - nv) < 0 && Math.abs(this.acS) < 1.5 ? want : nv;
      if (Math.abs(this.v) < 0.02 && want === 0) {
        this.v = 0;
        this.acS = 0;
      }
    }
    this.u = uT + (this.u - uT) * Math.exp(-(m === 'dead' ? 2.4 : 3.2) * dt);
    if (!uT && Math.abs(this.u) < 0.03) this.u = 0;
    s.wT = wt;
    spring(this, 'w', wt, this.v > 5 ? 7 : 9, dt);
    if (!want && Math.abs(this.w) < 0.01) this.w = 0;
    this.yaw = wrap(this.yaw + this.w * dt);
    {
      const sy = Math.sin(this.yaw),
        cy = Math.cos(this.yaw);
      this.pos.x += (sy * this.v + cy * this.u) * dt;
      this.pos.z += (cy * this.v - sy * this.u) * dt;
    }
    this.acc = lerp(this.acc, (this.v - this.lastV) / dt, 1 - Math.exp(-14 * dt));
    this.lastV = this.v;
    this.vS ??= 0;
    spring(this, 'vS', this.v, 24, dt);
    // ---- legs
    const ve = Math.max(Math.hypot(this.v, this.u), Math.abs(this.w) * 0.62),
      kind = this.gait.kind,
      g = this.g,
      k = 1 - Math.exp(-6 * dt);
    this.ve = ve;
    // how the neck is carried goes with the gait
    g.walk += ((kind === 'walk' ? 1 : 0) - g.walk) * k;
    g.gallop += ((kind === 'run' ? 1 : 0) - g.gallop) * k;
    g.trot = Math.max(0, 1 - g.walk - g.gallop);
    if (m === 'jump') this.stepJump(dt);
    else if (m !== 'dead' || this.t < 0.62) {
      this.gait.step(dt, ve, want);
      for (const L of this.legs)
        if (!L.hold) {
          if (L.swing) this.swingLeg(L, dt);
          else this.standLeg(L, dt);
        }
    } else for (const L of this.legs) L.swing = false;
    this.solve(dt);
  }

  liftOff(L) {
    this.gait.lift(L);
  }
  touch(L, force) {
    if (!L.sim && L.swing) L.K = L.front ? Math.max(0, L.ko) : 0; // a leg that was led, not swung, stands with what is left of its own bend
    L.swing = L.sim = L.home = false;
    L.eo = L.ko = 0;
    L.tight = 0;
    L.s = L.u = L.u0 = 0;
    L.T.y = this.ground(L.T.x, L.T.z);
    L.print = L.print ? L.print.copy(L.T) : L.T.clone();
    L.landT = this.time;
    this.emit('step', {
      x: L.T.x,
      y: L.T.y,
      z: L.T.z,
      front: L.front,
      side: L.side,
      water: this.wade,
      gait: this.gait.kind,
      force: force ?? clamp(0.25 + Math.abs(this.v) * 0.075, 0.2, 1),
    });
  }
  // the answer is on loan: it is overwritten some thirty calls later
  toBody(p) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      x = p.x - this.pos.x,
      z = p.z - this.pos.z;
    return loan[(lent = (lent + 1) & 31)].set(x * c - z * s, p.y, x * s + z * c);
  }
  toWorld(p, o) {
    const c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    return o.set(this.pos.x + p.x * c + p.z * s, p.y, this.pos.z - p.x * s + p.z * c);
  }

  // how far the fetlock is ahead of the toe
  pastern(L, b, p) {
    return L.h2t.y * Math.sin(b) + L.h2t.z * Math.cos(b) + L.f2h.y * Math.sin(p) + L.f2h.z * Math.cos(p);
  }
  // a leg under load: the pastern gives like a spring, and once the leg has passed behind, the heel lifts and the hoof rolls over its toe
  standLeg(L, dt) {
    const mv = this.moving,
      k = 1 - Math.exp(-(mv ? 45 + 4 * Math.abs(this.v) : 14) * dt),
      was = L.past;
    L.rk += ((L.rest && !mv ? 1 : 0) - L.rk) * (1 - Math.exp(-5 * dt));
    L.sw = 0;
    if (L.rk > 0.01 && !mv) {
      L.beta += (0.62 * L.rk - L.beta) * k;
      L.past += (0.42 * L.rk - L.past) * k;
      L.K *= 1 - k;
      return;
    }
    const roll = mv ? Math.max(ss(0.76, 1.05, L.u) ** 1.2, 0.92 * (L.tight || 0)) : 0, // a leg that has run out of length pulls the heel up
      off = Math.min(56, 35 + 2.8 * Math.abs(this.v)) * (this.v < -0.05 ? 0.4 : 1),
      x = L.F - 0.28,
      give = (27 * x) / (1 + 0.25 * Math.max(0, x));
    // a badly hurt leg only dares to touch down with the toe; a hind leg stands on the very tip, its hock and fetlock kept bent
    const b = this.gait.sore(L),
      toe = b * b * (1 - roll);
    L.beta += ((off * 1.12 * roll + (L.front ? 22 : 44) * toe) * D - L.beta) * k;
    L.past += ((off * roll - give + (L.front ? 16 : 34) * toe) * D - L.past) * k;
    L.K += ((L.front ? 0.17 * roll + 0.22 * toe : 0) - L.K) * k;
    if (dt) {
      const o = this.pastern(L, L.beta, L.past);
      L.rateP = (L.past - was) / dt - (L.phiV || 0);
      L.roll = clamp((o - (L.oz ?? o)) / dt, -1, 4); // the fetlock already moves on while the toe is still down
      L.oz = o;
    }
  }
  // a leg in the air. The hoof has to be somewhere at the end, but how the leg gets there is up to its joints: elbow and knee
  // (or stifle and hock) are pulled along by muscle, thrown about by the leg's own speed, and the hoof trails behind them
  swingLeg(L, dt) {
    const s = L.s,
      tw = L.tw || 0.4,
      v = this.vS,
      go = this.moving && !L.home,
      goal = this.gait.aim(L, aim);
    if (L.fresh) {
      L.gx = goal.x;
      L.gz = goal.z;
      L.sp = 0;
      L.fresh = false;
    } else {
      const k = 1 - Math.exp(-16 * dt);
      L.gx += (goal.x - L.gx) * k;
      L.gz += (goal.z - L.gz) * k;
    }
    // path of the fetlock over the ground, seen from the body: it leaves with the ground, turns round, reaches out and comes back a little before it lands
    const a = Math.abs(v * tw),
      v0 = go ? ((L.roll || 0) - v) * tw * L.back : 0,
      a0 = go && L.back ? Math.sign(v) * Math.min(26, (a * a) / (2 * (0.025 + 0.03 * a))) : 0,
      v1 = go ? -Math.sign(v) * Math.min(0.75 * a, 0.35 * this.g.walk + 0.5 * this.g.trot + 0.9 * this.g.gallop) : 0,
      gz = L.gz + this.pastern(L, -4 * D, 5 * D),
      s2 = s * s,
      s3 = s2 * s,
      s4 = s3 * s,
      s5 = s4 * s,
      h5 = 10 * s3 - 15 * s4 + 6 * s5,
      z =
        L.r0.z * (1 - h5) + v0 * (s - 6 * s3 + 8 * s4 - 3 * s5) + a0 * (0.5 * s2 - 1.5 * s3 + 1.5 * s4 - 0.5 * s5) + v1 * (-4 * s3 + 7 * s4 - 3 * s5) + gz * h5,
      u0 = go ? -this.u * tw * L.back : 0,
      x = L.r0.x * (1 - h5) + u0 * (s - 6 * s3 + 8 * s4 - 3 * s5 - 4 * s3 + 7 * s4 - 3 * s5) + L.gx * h5;
    // the joints
    const n = Math.max(1, Math.ceil(dt * 240)),
      h = dt / n,
      w = 14 / tw,
      wf = 15 / tw,
      dz = gz - L.r0.z;
    let { E, Ev, K, Kv, rho, rhoV } = L;
    for (let i = 1; i <= n; i++) {
      const q = lerp(L.sp, s, i / n),
        q2 = q * q,
        q3 = q2 * q,
        pull =
          L.ease *
          clamp(
            (dz * (60 * q - 180 * q2 + 120 * q3) +
              v0 * (-36 * q + 96 * q2 - 60 * q3) +
              a0 * (1 - 9 * q + 18 * q2 - 10 * q3) +
              v1 * (-24 * q + 84 * q2 - 60 * q3)) /
              (tw * tw),
            -100,
            100,
          ),
        b = lerp(L.q0, 1, q),
        up = L.front ? ss(-0.04, 0.3, b) : ss(0, 0.44, b),
        e = L.Ep * up * (1 - (L.front ? ss(0.36, 0.86, b) : ss(0.46, 0.9, b))) - (L.front ? 0.24 : 0.06) * ss(0.5, 0.95, q);
      Ev += (w * w * (e - E) - 1.5 * w * Ev + 0.8 * pull) * h;
      E += Ev * h;
      let kd = Ev;
      if (L.front) {
        const f = L.Kp * up * (1 - ss(0.42, 0.8, b));
        kd = w * w * (f - K) - 1.25 * w * Kv + 4 * pull;
        Kv += kd * h;
        K += Kv * h;
        // the knee does not bend forwards: it swings straight, is caught by its ligaments and stays there
        if (K < 0.22 && Kv < 0) Kv *= Math.exp(-h * 75 * (1 - K / 0.22));
        if (K < 0) K = Kv = 0;
      } else kd = w * w * (e - E) - 1.5 * w * Ev;
      const r = L.Rp * ss(-0.05, 0.22, b) * (1 - ss(0.46, 0.88, b)) + 0.8 * clamp(-L.phi3 - 0.4, 0, 1); // reaching forward, the hoof tips down to meet the ground flat
      rhoV += (wf * wf * (r - rho) - 1.3 * wf * rhoV - 0.22 * kd) * h;
      // it leaves the ground bent back further than it ever hangs, and springs forward from there
      const lo = Math.min(-0.45, rho);
      rho = clamp(rho + rhoV * h, lo, 1.7);
      if (rho === lo && rhoV < 0) rhoV = 0;
    }
    L.E = E;
    L.Ev = Ev;
    L.K = K;
    L.Kv = Kv;
    L.rho = rho;
    L.rhoV = rhoV;
    L.sp = s;
    L.sig += (0.16 * (1 - s) - L.sig) * (1 - Math.exp(-14 * dt));
    // the pastern follows the cannon a hair late; at once, each would answer the other and the foot would shiver
    const was = (L.phiS ??= L.phi3);
    L.phiS += (L.phi3 - L.phiS) * Math.min(0.45, 1 - Math.exp(-120 * dt));
    const hang = L.phiS + clamp((L.phiS - was) / dt, -25, 25) * dt * 0.8 + L.rho,
      set = ss(0.6, 0.97, s),
      soft = this.mode === 'attack' && !this.charge ? 0.5 : 1;
    L.past = lerp(hang, 5 * D, set);
    L.beta = lerp(hang + L.sig, -(3 + 2.5 * this.g.walk) * D * (go ? 1 : 0.3), set);
    // the hoof hangs from the fetlock
    this.toWorld(b0.set(x, 0, z - this.pastern(L, L.beta, L.past)), L.T);
    this.keep?.(L.T);
    // height: hung from the trunk while it swings, steered down to the ground at the end (see limb)
    L.wl = Math.max(ss(0.48, 0.9, s), go ? 0 : 0.35);
    L.yp = ((this.moving ? 0.045 + 0.022 * Math.min(4.5, this.ve) : 0.05) * soft * Math.min(1, (1 - s) / 0.5) ** 1.5 + 0) * (s < 0.12 ? s / 0.12 : 1);
    L.cl = L.ease * (0.02 + 0.006 * Math.min(8, this.ve)) * Math.min(1, s * 8) * Math.min(1, (1 - s) * 5);
    if (L.ease < 1) {
      // coming down from a jump: straight to the ground
      L.wl = 1;
      L.cl = 0;
      L.yp = L.h0 * (1 - s) ** 1.2;
    }
    L.T.y = this.ground(L.T.x, L.T.z) + L.hs;
    L.sw = L.ease * ss(0, 0.2, s) * (1 - ss(0.74, 1, s));
    L.load = 0;
    L.yaw += wrap(this.yaw + this.w * (go ? L.Ts || 0 : 0) * 0.5 - L.yaw) * (1 - Math.exp((-4 * dt) / tw));
  }
  // a hoof an act has borrowed: pawing, scratching, resting on a toe. L.hold = {x, y, z, beta, past, rate}, body frame, y above ground
  held(L, dt) {
    const H = L.hold;
    if (!H) {
      if (L.was) {
        L.was = false;
        this.liftOff(L);
        L.back = 0;
        L.home = true;
        L.left = 0.3;
      }
      return false;
    }
    if (!L.was) this.liftOff(L);
    L.was = true;
    this.guide(L, dt);
    const b = this.toBody(L.T),
      k = 1 - Math.exp(-(H.rate || 12) * dt);
    b.x += (H.x - b.x) * k;
    b.z += (H.z - b.z) * k;
    this.toWorld(b, L.T);
    const g = this.ground(L.T.x, L.T.z);
    L.hy = (L.hy ?? 0) + (H.y - (L.hy ?? 0)) * k;
    L.T.y = g + Math.max(0, L.hy);
    L.beta += ((H.beta || 0) - L.beta) * k;
    L.past += ((H.past || 0) - L.past) * k;
    L.sw += ((H.sw ?? 1) - L.sw) * k;
    L.load = 0;
    L.yaw += wrap(this.yaw - L.yaw) * k;
    return true;
  }
  // ---- jump: gather, drive off both hinds, tuck, reach, land fore then hind into the gallop
  stepJump(dt) {
    const s = this.s,
      t = this.t;
    if (this.stage === 0) {
      const u = clamp(t / this.Tc, 0, 1);
      for (const L of this.legs) {
        if (L.jump && !L.swing && L.over > 0.004 && this.toBody(L.T).z < L.n.z) {
          this.liftOff(L);
          if (!L.front) (L.hop = true), (L.js = 0);
        }
        if (!L.jump) {
          L.jump = 1;
          L.ry = null;
          const b = this.toBody(L.T);
          L.hop = false;
          L.js = 0;
          if (!L.front && (L.swing || b.z < -0.6 - LONG || (this.jumpRun && b.z < -0.45 - LONG))) {
            this.liftOff(L);
            L.r0.copy(this.toBody(L.T));
            L.hop = true;
          }
          if (L.front && L.swing) {
            this.liftOff(L);
          }
        }
        if (L.hop) {
          L.js = Math.min(1, L.js + dt / (this.Tc * 0.8));
          L.s = L.js;
          this.guide(L, dt);
          const e = ss(0, 1, L.js),
            b = b0.set(lerp(L.r0.x, L.n.x, e), 0, lerp(L.r0.z, -0.18 - LONG + (L.side > 0 ? 0.05 : -0.05) + this.v * 0.04, e));
          this.toWorld(b, L.T);
          L.T.y = this.ground(L.T.x, L.T.z) + L.hs * (1 - L.js) ** 2 + 0.07 * Math.sin(Math.PI * L.js);
          L.sw = Math.sin(Math.PI * L.js);
          L.beta = lerp(L.b0, 0, L.js);
          L.past = lerp(L.p0, -0.2 * L.js, L.js);
          if (L.js >= 1) {
            L.hop = false;
            this.touch(L, 0.6);
          }
        } else if (L.front) {
          if (!L.swing && u > (L.side > 0 ? 0.42 : 0.55)) {
            this.liftOff(L);
            L.ry = null;
          }
          if (L.swing) this.airFoot(L, dt, 0);
        } else {
          L.past += (-0.38 * u - L.past) * (1 - Math.exp(-20 * dt));
          L.beta *= Math.exp(-20 * dt);
        }
      }
      if (u >= 1) {
        this.stage = 1;
        this.air = true;
        this.liftV = this.jumpRun ? 4.75 : 5.15;
        // on a slope the trunk is on its way up or down already
        this.slopeV = this.jumpV = clamp(((s.gf_v || 0) + (s.gh_v || 0)) / 2, -3, 3);
        this.jumpY = 0;
        this.v = this.launchV;
        this.airT = 0;
        this.Tair = PUSH + (2 * this.liftV) / GRAV;
        this.y0 = (s.gf + s.gh) / 2;
        this.emit('jump');
      }
    } else if (this.air) {
      // the push first, while the hind hooves are still on the ground, then the flight
      const v0 = this.jumpV,
        left = PUSH - this.airT;
      this.airT += dt;
      if (left > dt) this.jumpV = lerp(this.slopeV, this.liftV, ss(0, PUSH, this.airT));
      else this.jumpV = (left > 0 ? this.liftV : v0) - GRAV * (left > 0 ? dt - left : dt);
      this.jumpY += ((v0 + this.jumpV) / 2) * dt;
      const gy = this.ground(this.pos.x, this.pos.z),
        base = this.jumpY + this.y0 - gy,
        V = left > dt ? this.liftV : this.jumpV,
        up = left > dt ? (this.liftV * (left - dt)) / 2 : 0;
      this.Tair = Math.max(this.airT, this.airT + Math.max(0, left - dt) + (V + Math.sqrt(Math.max(0, V ** 2 + 2 * GRAV * Math.max(0, base + up)))) / GRAV);
      for (const L of this.legs) {
        if (!L.swing) {
          // hinds stay planted until the leg is straight
          L.beta += (1.0 - L.beta) * (1 - Math.exp(-15 * dt));
          L.past += (0.75 - L.past) * (1 - Math.exp(-15 * dt));
          if (L.over > 0.015 || this.airT > 0.2) {
            this.liftOff(L);
            L.ry = null;
          }
        } else this.airFoot(L, dt, this.airT / this.Tair);
      }
      if (this.airT > PUSH && this.jumpV < 0 && base <= 0.015) {
        const high = this.jumpY + this.y0 - (s.gf + s.gh) / 2; // of the trunk over the ground it is about to follow again
        this.air = false;
        this.stage = 2;
        this.jumpY = 0;
        this.landV = -this.jumpV;
        // the fall ends in the legs: shoulders and elbows give, then push the trunk up again
        s.crouch_v = -0.92 * this.landV;
        s.crouch += high - ((s.gf_v + s.gh_v) / 2 + s.crouch_v) * dt; // the springs below take their first step in this very frame
        s.landT = this.time;
        this.emit('land');
        this.mode = null;
        // the leading foreleg takes the weight, the others fall in behind it
        this.gait.land(this.landV, this.legs[1]);
        for (const L of this.legs) {
          L.jump = 0;
          L.hop = false;
          L.ry = null;
        }
      }
    }
  }
  // airborne hoof targets, relative to the body
  airFoot(L, dt, u) {
    this.guide(L, dt);
    const t = this.stage === 0 ? -0.12 : u;
    let z, y;
    if (L.front) {
      const lead = L.side > 0 ? 0.06 : 0;
      z = tab([-0.2, 0.1, 0.38, 0.72, 1], [0.62, 0.74, 0.66, 0.92, 1.02 + lead], t);
      // the leading foreleg stretches down to meet the ground, the other one comes a moment later
      y = tab([-0.2, 0.08, 0.38, 0.7, 1], [0.3, 0.46, 0.52, 0.24, L.side > 0 ? -0.07 : 0.06], t);
    } else {
      z = tab([0, 0.12, 0.34, 0.66, 1], [-1.05, -1.1, -0.66, -0.42, -0.26], t);
      y = tab([0, 0.12, 0.34, 0.66, 1], [0.1, 0.3, 0.54, 0.5, 0.3], t);
    }
    z += L.front ? LONG : -LONG;
    const b = this.toBody(L.T),
      k = 1 - Math.exp(-(L.front ? lerp(19, 34, ss(0.6, 1, t)) : 15) * ss(0, 0.07, (L.led += dt)) * dt), // muscle takes a moment to pull
      base = this.pos.y + (this.air ? this.jumpY + this.y0 - this.ground(this.pos.x, this.pos.z) : 0);
    b.z += this.v * dt; // carried along by the body
    b.x += (L.n.x * 0.8 - b.x) * k;
    b.z += (z - b.z) * k;
    if (L.ry == null) L.ry = b.y - base;
    L.ry += (y - L.ry) * k;
    L.s = 0.5;
    b.y = base + L.ry;
    this.toWorld(b, L.T);
    L.T.y = Math.max(L.T.y, this.ground(L.T.x, L.T.z));
    L.yaw = this.yaw;
    const bt = L.front ? tab([-0.2, 0.1, 0.45, 0.8, 1], [60, 95, 85, 15, -4], t) : tab([0, 0.2, 0.5, 0.85, 1], [70, 85, 70, 30, 10], t);
    L.beta += (bt * D - L.beta) * k;
    L.past += (bt * 0.85 * D - L.past) * k;
    L.sw += (1 - ss(0.72, 1, t) - L.sw) * k;
    L.load = 0;
  }

  // ---- body, spine, limbs, neck, extras
  solve(dt) {
    const s = this.s,
      g = this.g,
      P = this.P,
      Q = this.Q,
      ix = this.ix,
      B = this.gait,
      mv = this.moving || this.air ? 1 : 0;
    const amt = (this.amt = lerp(this.amt ?? 0, mv * ss(0.05, 0.9, this.ve || 0), 1 - Math.exp(-8 * dt))),
      W = g.walk * amt,
      T = g.trot * amt,
      R = g.gallop * amt,
      air = this.air ? 1 : 0,
      mode = this.mode,
      t = this.t;
    s.airW = lerp(s.airW ?? 0, air, 1 - Math.exp(-10 * dt));
    const gr = 1 - s.airW;
    const cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      gy = z => this.ground(this.pos.x + sy * z, this.pos.z + cy * z);
    const gF = gy(0.55),
      gH = gy(-0.5);
    spring(s, 'gf', gF, 16, dt);
    spring(s, 'gh', gH, 16, dt);
    this.pos.y = this.ground(this.pos.x, this.pos.z);
    // the trunk rides on the push of the hooves
    let y = B.y * gr,
      pitch = B.p * gr + ((s.gf - s.gh) / 1.05) * 0.92,
      act = 0,
      dx = 0;
    spring(s, 'pitchA', clamp(this.acc, -9, 7) * 0.011, 9, dt);
    pitch += s.pitchA * gr;
    y -= Math.abs(s.pitchA) * 0.28;
    wobble(s, 'hr', 0, 9.5, 0.3, dt);
    wobble(s, 'hp', 0, 10, 0.34, dt);
    wobble(s, 'hy', 0, 9, 0.34, dt);
    s.jawK = Math.max(0, (s.jawK || 0) - dt * 1.8);
    pitch += s.hp;
    // action poses
    let nT,
      hT,
      jaw = 9 * s.jawK,
      aw = 0,
      lookY = 0,
      lookR = 0,
      bel = 0,
      earT = 0;
    const grz = this.graze,
      idle = (1 - amt) * (mode ? 0 : 1) * (1 - grz);
    // standing about: the head is never quite still, and it goes back to look at things
    this.wanT = (this.wanT ?? 2) - dt;
    if (this.wanT < 0) {
      this.wanT = 1.4 + Math.random() * 4.5;
      this.wan = Math.random() < 0.45 ? 0 : (Math.random() - 0.5) * 1.5;
      this.wanN = (Math.random() - 0.45) * 13;
    }
    nT = 37 + 10 * this.alert + idle * (this.wanN || 0) * (1 - this.alert);
    hT = -29 + 5 * this.alert + 1.5 * Math.sin(this.time * 0.7);
    nT = lerp(nT, this.cow ? 25 : 14, W);
    hT = lerp(hT, -25, W);
    nT = lerp(nT, 45, T);
    hT = lerp(hT, -17, T);
    nT = lerp(nT, 43, R);
    hT = lerp(hT, -21, R);
    nT += this.style.neck ?? 0; // carried higher or lower than an elk's
    hT += this.style.head ?? 0;
    nT = lerp(nT, -52, grz);
    hT = lerp(hT, -72, grz);
    // pain and tiredness show in how the head is carried
    const hu = this.hurt,
      low = Math.max(0.9 * hu.neck, 0.55 * hu.head, 1 - this.vigor) * (1 - grz) * (1 - 0.7 * this.alert);
    nT -= 13 * low;
    hT -= 5 * low;
    // fights and everyday acts lay their poses over the gait
    const po = Object.assign(this.po, {
      neck: nT,
      head: hT,
      jaw,
      aw: 0,
      lookY: 0,
      lookR: 0,
      bel: 0,
      ear: 0,
      act: 0,
      dx: 0,
      y: 0,
      pitch: 0,
      roll: 0,
      lat: 0,
      yAbs: 0,
      yk: 0,
      follow: 0,
      lay: 0,
      nw: 0,
      W,
      T,
      R,
      amt,
      idle,
    });
    this.fight.pose(po, dt);
    this.acts.pose(po, dt);
    ({ neck: nT, head: hT, jaw, aw, lookY, lookR, bel, ear: earT, act, dx } = po);
    y += po.y;
    pitch += po.pitch;
    if (mode === 'jump') {
      const u = this.stage === 0 ? 0 : this.airT / this.Tair,
        q = this.stage === 0 ? clamp(t / this.Tc, 0, 1) : 1;
      s.crT = this.stage === 0 ? -(this.jumpRun ? 0.085 : 0.15) * Math.sin(Math.PI * 0.5 * Math.min(1, q * 1.25)) : 0;
      nT = this.stage === 0 ? lerp(nT, 48, q) : tab([0, 0.3, 0.7, 1], [44, 28, 24, 44], u);
      hT = this.stage === 0 ? -26 : tab([0, 0.35, 0.75, 1], [-20, -30, -34, -22], u);
      s.jp = this.stage === 0 ? lerp(-3, 13, q * q) : tab([0, 0.1, 0.4, 0.7, 1], [18, 18, 1, -15, -17], u);
      earT = -0.5;
    }
    if (mode !== 'jump') {
      s.jp = 0;
      s.crT = 0;
    }
    s.jpS ??= 0;
    spring(s, 'jpS', s.jp, 20, dt);
    pitch += s.jpS * D;
    spring(s, 'crouch', s.crT || 0, lerp(8, 17, ss(0.03, 0.4, this.time - (s.landT ?? -9))), dt);
    y += s.crouch;
    spring(s, 'drop', 0 + clamp(this.need || 0, 0, 0.16), this.need > s.drop ? 30 : 9, dt);
    y -= s.drop * gr;
    s.actY ??= 0;
    spring(s, 'actY', act, 26, dt);
    y += s.actY;
    spring(s, 'dx', dx, 12, dt);
    // lateral: bank into turns, bend the spine and lead with the head
    spring(s, 'bank', clamp(Math.atan((this.v * this.w) / 9.8) * 0.62, -0.3, 0.3), 8, dt);
    spring(s, 'bend', clamp(this.w * lerp(0.17, 0.125, ss(4, 6, this.v)), -0.27, 0.27), 7, dt);
    // going sideways he looks where he goes, but the feet are off before the head comes round
    spring(s, 'aim', mode ? 0 : Math.atan2(this.u, 0.55 + Math.abs(this.v)) * 0.5 * amt, 10, dt);
    const lookT = this.dead
      ? 0
      : idle > 0.6 && this.lookAt == null && !s.wT
        ? (this.wan || 0) * idle * 0.8
        : this.lookAt != null && aw < 0.1
          ? clamp(wrap(this.lookAt - this.yaw), -1.25, 1.25)
          : clamp((s.wT || 0) * 0.34 + s.aim, -0.7, 0.7);
    spring(s, 'look', lookT, idle > 0.6 && this.lookAt == null ? 3.6 : 5.5, dt);
    spring(s, 'restK', B.idle ? B.idle.side : 0, 3.2, dt);
    // where the hooves stand under the body: ahead and to the side of their own shoulder or hip, and which of them carry
    const LH = this.legs[0],
      LF = this.legs[1],
      RH = this.legs[2],
      RF = this.legs[3];
    let carry = 0,
      under = 0;
    for (let i = 0; i < 4; i++) {
      const L = this.legs[i],
        ox = L.T.x - this.pos.x,
        oz = L.T.z - this.pos.z;
      at4[i] = ox * sy + oz * cy - L.n.z;
      out4[i] = ox * cy - oz * sy - L.n.x;
      carry += L.F;
      under += L.F * (out4[i] + L.n.x);
    }
    // neck and trunk answer to the steps only while nothing else has hold of them: not in a fight, not in the air, not with the head down to feed
    spring(s, 'own', mode || this.air || this.dead ? 0 : 1 - Math.max(grz, this.acts.gw || 0), 7, dt);
    const own = s.own,
      ride = own * amt * gr;
    // how much he walks, trots and runs, changing softly, or neck and head would jerk where one gait takes over from the other
    spring(s, 'walks', W * own * gr, 9, dt);
    spring(s, 'trots', T * own * gr, 9, dt);
    spring(s, 'runs', R * own * gr, 9, dt);
    // stepping sideways he leans over the legs that stand, and a little to where he is going
    const aside = ss(0.12, 0.7, Math.abs(this.u)) * ride;
    spring(s, 'lean', aside * clamp(under / Math.max(carry, 0.3), -0.2, 0.2), 16, dt);
    spring(s, 'side', aside * clamp(this.u, -1.6, 1.6), 5, dt);
    // pulling up throws the weight forward over the forelegs, and it swings back once he stands
    wobble(s, 'surge', clamp(-this.acc * 0.006, -0.025, 0.034) * own * gr, 7.5, 0.42, dt);
    const swy = B.x * gr - 0.034 * s.restK * (1 - amt) + 0.27 * s.lean + 0.021 * s.side;
    const doze = idle * own; // standing, the weight also creeps from the forelegs to the hind legs and back
    s.idl = (Math.sin(this.time * 0.47) * 0.011 + Math.sin(this.time * 1.13 + 2) * 0.004) * (1 - amt);
    // lying down or falling: the trunk leaves its feet for a height of its own
    y = lerp(y, po.yAbs, po.yk);
    const fr = po.roll,
      lat = po.lat;
    // ---- pelvis and trunk
    const roll = s.bank + s.hr + fr - B.l * gr + 0.024 * s.side,
      body = q1.setFromAxisAngle(AY, this.yaw).multiply(q2.setFromAxisAngle(AX, -pitch)).multiply(q3.setFromAxisAngle(AZ, -roll));
    const hy = (s.gf + s.gh) / 2,
      base = this.air ? this.jumpY + this.y0 : hy,
      rootY = lerp(hy, base, this.air ? 1 : 0);
    const piv = v1.set(0, 1.12, 0.06),
      o = v2.set(this.pos.x, rootY, this.pos.z),
      sd = swy + s.idl + lat;
    const fw = s.dx + B.d * gr + s.surge + (Math.sin(this.time * 0.31 + 1) * 0.013 + Math.sin(this.time * 0.77) * 0.005) * doze;
    o.x += sy * fw + cy * sd;
    o.z += cy * fw - sy * sd;
    o.y += y;
    const breath = this.dead
      ? Math.sin(this.time * 2.1) * 2.2 * (1 - ss(1.5, 5.5, t))
      : Math.sin(this.time * (1.5 + 5.5 * (s.pant ?? 0))) * (1 + 1.2 * (s.pant ?? 0));
    s.pant = lerp(s.pant ?? 0, clamp(this.v / 9, 0, 1), 1 - Math.exp(-(this.v > 4 ? 0.5 : 0.12) * dt));
    const ri = ix.root;
    Q[ri].setFromAxisAngle(AY, this.yaw);
    P[ri].set(this.pos.x, rootY, this.pos.z);
    const at = (i, qb, out = P[i]) =>
      out
        .copy(this.rest[i])
        .sub(piv)
        .applyQuaternion(qb)
        .add(v3.set(0, 1.12, 0).add(v4.set(sy * 0.06, 0, cy * 0.06)))
        .add(o);
    // the back works with the legs: it rounds when hind and fore hooves come together under the body and opens when they part,
    // each hip goes forward with its leg and sinks when that leg leaves the ground
    spring(s, 'gather', this.moving || this.air ? clamp((at4[0] + at4[2] - at4[1] - at4[3]) / 2, -1, 1) : 0, 20, dt);
    spring(s, 'hipY', this.moving ? clamp(at4[0] - at4[2], -1, 1) : 0, 18, dt);
    spring(s, 'shoY', this.moving ? clamp(at4[1] - at4[3], -1, 1) : 0, 18, dt);
    spring(s, 'hipR', this.moving ? clamp(RH.F - LH.F, -0.7, 0.7) : 0, 16, dt);
    spring(s, 'shoR', this.moving ? clamp(RF.F - LF.F, -0.7, 0.7) : 0, 16, dt);
    const flex =
        -4.5 * Math.max(hu.flank, hu.rump) -
        19 * s.gather * (this.style.spine ?? 1) * (0.35 + 0.65 * R) * gr +
        s.airW * tab([0, 0.3, 0.7, 1], [8, -7, -9, -3], this.air ? this.airT / this.Tair : this.stage > 1 ? 1 : 0),
      pyaw = 7 * s.hipY,
      // the hip of a hurt leg is hitched up while that leg has to stand, and drops with relief when it is off the ground
      hitch = spring(s, 'hitch', this.moving ? hu.rh * (RH.F > 0.03 ? 1 : -0.6) - hu.lh * (LH.F > 0.03 ? 1 : -0.6) : 0, 13, dt),
      proll = lerp(15, 4.5, ss(1.7, 3.6, this.v)) * s.hipR + 19 * hitch + 5.5 * s.restK * (1 - amt),
      bd = s.bend + s.hy;
    const hips = ix.hips;
    at(hips, body);
    Q[hips].copy(body).multiply(eu(flex * 0.85 * D, -bd * 0.55 - pyaw * D, -proll));
    const sp = (n, par, rx, ry, rz) => {
      const i = ix[n],
        q = ix[par];
      P[i].copy(this.off[i]).applyQuaternion(Q[q]).add(P[q]);
      Q[i].copy(body).multiply(eu(rx * D, ry, rz)); // eu takes the roll in degrees
    };
    sp('spine1', 'hips', flex * 0.45, -bd * 0.3 - pyaw * 0.4 * D, -proll * 0.5);
    sp('spine2', 'spine1', -flex * 0.05, 0, 0);
    sp('chest', 'spine2', -flex * 0.4, bd * 0.42 - 2.5 * s.shoY * D, -lerp(7, 3, ss(1.7, 3.6, this.v)) * s.shoR);
    const ch = ix.chest;
    // rounding the back lifts its middle, not the withers
    const up = at(ch, body, v6).y - P[ch].y;
    for (const i of [hips, ix.spine1, ix.spine2, ch]) P[i].y += up * 0.6;
    this.need = 0;
    for (const L of this.legs) this.limb(L, hips, ch, dt);
    // ---- neck: raised or lowered against the horizon, not the body, so the head rides level
    const cv = P[ch].y;
    s.cvV = (cv - (s.cvY ?? cv)) / dt;
    s.cvY = cv;
    s.cvS = lerp(s.cvS ?? 0, s.cvV, 1 - Math.exp(-30 * dt));
    wobble(s, 'nodS', mode ? clamp(-s.cvS * 2.4, -7, 7) : 0, 13, 0.55, dt);
    const nw = po.nw || (mode === 'jump' ? 12 : R > 0.5 ? 15 : grz > 0.02 ? 4 : 8);
    spring(s, 'neck', nT, nw, dt);
    spring(s, 'head', hT, nw * 1.1, dt);
    s.ay ??= 0;
    s.ar ??= 0;
    spring(s, 'ay', lookY, 26, dt);
    spring(s, 'ar', lookR, 26, dt);
    // At a walk the withers go over each foreleg like over the spoke of a wheel: highest when it stands upright, lowest when one hoof is
    // far behind and the other reaches out. The heavy head goes with it, down and forward onto the hoof that lands, up as the leg comes upright
    const flL = at4[1] * at4[1] + out4[1] * out4[1],
      flR = at4[3] * at4[3] + out4[3] * out4[3],
      spoke = 0.5 * ((LF.F * flL + RF.F * flR) / Math.max(LF.F + RF.F, 0.2) + (at4[1] > at4[3] ? flL : flR));
    s.spokeM = lerp(s.spokeM ?? spoke, spoke, 1 - Math.exp(-2.2 * dt));
    spring(s, 'dip', (s.walks * (spoke - s.spokeM)) / 0.2, 34, dt);
    // at a trot the neck gives as the trunk bounces, so the head stays nearly level
    const lift = cv - rootY;
    s.liftM = lerp(s.liftM ?? lift, lift, 1 - Math.exp(-3 * dt));
    // setting off he puts the neck down into it, pulling up throws it up. At a run (NOD_RUN) it reaches out while the forelegs come down far
    // ahead and comes up as the hind legs gather under the body
    wobble(s, 'heave', clamp(-this.acc * 1.1, -6, 6) * own * gr, 8, 0.5, dt);
    const nod =
        s.nodS +
        (B.nod + B.lame) * gr +
        s.heave -
        NOD_WALK * (this.cow ? 0.7 : 1) * s.dip - // without antlers there is less to carry
        LEVEL * s.trots * clamp(lift - s.liftM, -0.08, 0.08) +
        NOD_RUN * s.runs * s.gather,
      nk = s.neck - 37 + nod,
      look = s.look * 0.92,
      ay = s.ay * D;
    const share = nk < 0 ? SHARE_LOW : SHARE;
    let acc = 0;
    for (let i = 0; i < 3; i++) {
      acc += share[i];
      cum[i] = acc;
    }
    const arch = 7 * T + 5 * (1 - amt) * (1 - grz) - 6 * R - 5 * s.dip + 5 * s.runs * s.gather,
      bp = (pitch / D) * 0.45;
    const nf = q0n.setFromAxisAngle(AY, this.yaw);
    s.dk = po.follow;
    const lay = po.lay;
    if (s.dk > 0) nf.slerp(body, s.dk);
    for (let i = 0; i < 3; i++) {
      const j = this.necks[i],
        q = this.par[j];
      P[j].copy(this.off[j]).applyQuaternion(Q[q]).add(P[q]);
      qy.setFromAxisAngle(AY, this.yaw);
      Q[j]
        .copy(nf)
        .multiply(
          eu(
            -(nk * cum[i] + bp * (1 - s.dk) * (1 - cum[i]) + arch * ARCH[i]) * D,
            (look + ay + lay) * cum[i] * 0.86 + bd * 0.3 * (1 - cum[i]),
            (-(s.bank + s.hr * 0.4) * 0.5) / D + s.ar * 0.55 * cum[i] + (s.dro / D) * 0.35 * cum[i],
          ),
        );
    }
    const hd = ix.head,
      n3 = ix.neck3;
    P[hd].copy(this.off[hd]).applyQuaternion(Q[n3]).add(P[n3]);
    Q[hd].copy(nf).multiply(eu(-(s.head + 32 + nod * 0.35) * D, look + ay + lay, (-s.bank * 0.25) / D + s.ar + s.dro / D));
    // antlers prop the head: turn the skull until no tine is under the ground
    if (this.dead && t > 0.6) {
      const A = v5.set(0, 0, 1).applyQuaternion(Q[hd]);
      for (let it = 0; it < 2; it++) {
        let w = 0,
          wq = null;
        for (const q of this.probes)
          if (q.head) {
            q.p.copy(q.v).applyQuaternion(Q[hd]).add(P[hd]);
            const d = this.ground(q.p.x, q.p.z) + 0.015 - q.p.y;
            if (d > w) {
              w = d;
              wq = q;
            }
          }
        if (!wq) {
          if (!it) this.prop = false;
          break;
        }
        this.prop = true;
        const rx = v6.copy(wq.p).sub(P[hd]),
          up = A.z * rx.x - A.x * rx.z,
          room = Math.abs(s.dro) < 0.62 ? 0.55 : 0,
          da = clamp((room * w) / (Math.sign(up) * Math.max(Math.abs(up), 0.22)), -0.08, 0.08);
        s.dro += da;
        s.dly = Math.max(-0.25, s.dly - (1 - room) * w * 0.8);
        s.dly_v = Math.min(0, s.dly_v || 0);
        Q[hd].premultiply(q5.setFromAxisAngle(A, da));
      }
    }
    po.jaw = jaw;
    po.ear = earT;
    // what hangs on the bones goes along with them; the face moves its own part after this
    for (const i of this.extra) {
      const q = this.par[i];
      P[i].copy(this.off[i]).applyQuaternion(Q[q]).add(P[q]);
      Q[i].copy(Q[q]);
    }
    // the big muscles above the legs: they bunch up under load and shiver when a hoof strikes
    if (this.flesh.length)
      for (const L of this.legs) {
        const i = ix[(L.front ? 'tri' : 'glu') + (L.side > 0 ? 'L' : 'R')];
        wobble(L, 'fl', clamp(L.F, 0, 1.6), 38, 0.22, dt);
        wobble(L, 'fz', clamp(L.phiV || 0, -14, 14) * 0.05, 26, 0.25, dt);
        P[i].add(v3.set(L.side * 0.011 * L.fl, -0.012 * L.fl, clamp(-0.012 * L.fz, -0.014, 0.014)).applyQuaternion(Q[this.par[i]]));
      }
    this.face.solve(po, dt);
    this.kid('mane', q5.identity());
    this.kid('belly', q5.identity());
    const latA = this.v * this.w;
    wobble(s, 'mz', clamp(-this.acc * 0.0032, -0.03, 0.03), 15, 0.28, dt);
    wobble(s, 'my', clamp(-s.cvS * 0.024, -0.028, 0.028), 17, 0.24, dt);
    wobble(s, 'mx', clamp(latA * 0.0022, -0.03, 0.03), 14, 0.28, dt);
    wobble(s, 'by', clamp(-s.cvS * 0.017, -0.022, 0.022), 14, 0.28, dt);
    const mn = ix.mane,
      be = ix.belly;
    P[mn].add(v3.set(s.mx, s.my, s.mz).applyQuaternion(qy));
    P[be].add(v3.set(s.mx * 0.5, s.by - 0.006 * breath - 0.02 * bel, 0).applyQuaternion(qy));
    // ---- to local space
    for (let i = 0; i < this.n; i++) {
      const q = this.par[i];
      if (q < 0) this.local[i].copy(Q[i]);
      else this.local[i].copy(q4.copy(Q[q]).invert()).multiply(Q[i]);
    }
  }
  // moved bodily by something solid after the pose was solved: planted hooves stay put and the legs are solved again
  shift(dx, dz) {
    this.pos.x += dx;
    this.pos.z += dz;
    for (const p of this.P) {
      p.x += dx;
      p.z += dz;
    }
    for (const L of this.legs) {
      if (L.swing || this.air) {
        L.T.x += dx;
        L.T.z += dz;
      }
      this.limb(L, this.ix.hips, this.ix.chest, 0);
      for (const i of L.front ? [L.scap, ...L.j] : L.j) this.local[i].copy(q4.copy(this.Q[this.par[i]]).invert()).multiply(this.Q[i]);
    }
  }
  kid(n, dq) {
    const i = this.ix[n],
      q = this.par[i];
    this.P[i].copy(this.off[i]).applyQuaternion(this.Q[q]).add(this.P[q]);
    this.Q[i].copy(this.Q[q]).multiply(dq);
  }

  limb(L, hips, ch, dt) {
    const P = this.P,
      Q = this.Q,
      R = this.rest,
      j = L.j,
      par = L.front ? ch : hips,
      Qb = Q[par];
    // hoof and pastern in the world, following the slope
    const e = 0.1,
      fy = L.yaw,
      cz = Math.cos(fy),
      sz = Math.sin(fy),
      // a hoof about to land is tilted like the ground it is going to meet
      tilt = L.swing ? (L.sim ? ss(0.6, 0.95, L.s) : 0) : 1,
      sl = tilt && (tilt * (this.ground(L.T.x + sz * e, L.T.z + cz * e) - this.ground(L.T.x - sz * e, L.T.z - cz * e))) / (2 * e);
    L.sl = lerp(L.sl ?? 0, Math.atan(sl), 1 - Math.exp(-25 * dt));
    const Qh = Q[j[4]].setFromAxisAngle(AY, fy).multiply(q4.setFromAxisAngle(AX, L.beta - L.sl)),
      Qp = Q[j[3]].setFromAxisAngle(AY, fy).multiply(q4.setFromAxisAngle(AX, L.past - L.sl * 0.6));
    P[j[4]].copy(L.h2t).applyQuaternion(Qh).add(L.T);
    const F = P[j[3]].copy(L.f2h).applyQuaternion(Qp).add(P[j[4]]);
    if (L.front) {
      // the shoulder blade swings with the leg
      const i = L.scap;
      P[i].copy(this.off[i]).applyQuaternion(Qb).add(P[ch]);
      const tb = v5.copy(F).sub(P[i]).applyQuaternion(q4.copy(Qb).invert()),
        a = Math.atan2(tb.z - 0.04, -tb.y),
        sc = clamp(-a * (0.52 + 0.14 * this.g.walk), -0.42, 0.42) - L.sw * 0.06;
      L.sc = lerp(L.sc ?? sc, sc, 1 - Math.exp(-45 * dt));
      Q[i].copy(Qb).multiply(q4.setFromAxisAngle(AX, L.sc));
      P[j[0]].copy(this.off[j[0]]).applyQuaternion(Q[i]).add(P[i]);
      P[j[0]].y -= 0.009 * clamp(L.F - 0.3, 0, 1.3); // the trunk sinks between the shoulder blades
    } else P[j[0]].copy(this.off[j[0]]).applyQuaternion(Qb).add(P[hips]);
    if (L.front && !this.dead) {
      const d = v7.copy(F).sub(P[j[0]]),
        l = d.length(),
        g = 0.075 * (1 - Math.exp(-Math.max(0, l - L.Lmax + 0.018) / 0.06));
      P[j[0]].addScaledVector(d, g / l);
    }
    const A = P[j[0]];
    if (L.swing && L.sim && !L.hold && !this.air) {
      // the hoof is as high as the joints hold it
      const hx = F.x - A.x,
        hz = F.z - A.z,
        l = this.len(L, 0, 1, 1),
        gy = this.ground(L.T.x, L.T.z),
        r2 = l * l - hx * hx - hz * hz,
        yj = A.y - Math.sqrt(Math.max(r2, 0.04)) - (F.y - L.T.y) - gy,
        hy = clamp(Math.max(lerp(yj, L.yp, L.wl), L.cl), 0, 1);
      L.hs = hy;
      const up = gy + hy - L.T.y;
      L.T.y += up;
      P[j[4]].y += up;
      F.y += up;
    }
    const tv = v5.copy(F).sub(A).applyQuaternion(q4.copy(Qb).invert()),
      dist = tv.length();
    const a = L.front ? lerp(1, 0.62, L.sw) : 1,
      b = L.front ? L.sw * 1.3 : 1,
      ln = l4;
    L.over = dist - L.Lmax;
    const land = L.swing ? ss(0.62, 0.97, L.s) : 1;
    if (land > 0 && !this.air && this.mode !== 'jump' && !this.dead) {
      const hz = v6.copy(F).sub(A);
      const mx = L.Lmax - 0.004,
        h2 = mx * mx - hz.x * hz.x - hz.z * hz.z;
      if (h2 > 0.2) this.need = Math.max(this.need, (A.y - F.y - Math.sqrt(h2) + this.s.drop) * land);
    }
    const gam = Math.atan2(tv.x, -tv.y) - L.gam0,
      th = Math.atan2(tv.z, -Math.hypot(tv.x, tv.y));
    const soft = 0.035 * L.sw + 0.012,
      x0 = L.Lmax - soft;
    let d = dist < x0 ? dist : L.Lmax - soft * Math.exp(-(dist - x0) / soft);
    const fix = q6.identity(),
      dl = (L.dl ??= [0.1, 0.1, 0.1]);
    for (let it = 0; it < 3; it++) {
      const f = this.fold(L, d, a, b);
      this.len(L, f, a, b, ln);
      const t1 = th - ln[1];
      dl[0] = wrap(t1 - L.a[0]);
      dl[1] = wrap(t1 + ln[2] - L.a[1]);
      dl[2] = wrap(t1 + ln[3] - L.a[2]);
      if (it === 2) {
        this.bend(L, f, a, b);
        if (dt > 0) {
          L.eV = (ek[0] - (L.e ?? ek[0])) / dt;
          L.kV = (ek[1] - (L.k ?? ek[1])) / dt;
        }
        L.d = d;
        L.e = ek[0];
        L.k = ek[1];
      }
      v6.set(0, 0, 0);
      for (let k = 0; k < 3; k++)
        v6.add(
          v7
            .copy(R[j[k + 1]])
            .sub(R[j[k]])
            .applyAxisAngle(AX, dl[k]),
        );
      v6.applyAxisAngle(AZ, gam);
      {
        const k = Math.min(dist, L.Lmax) / v6.length();
        if (it < 2 && dist < x0) d = clamp(d * k, 0.2, L.Lmax);
      }
      fix.setFromUnitVectors(v7.copy(v6).normalize(), v3.copy(tv).normalize());
    }
    const pre = q7.copy(Qb).multiply(fix).multiply(q4.setFromAxisAngle(AZ, gam));
    for (let k = 0; k < 3; k++) {
      Q[j[k]].copy(pre).multiply(q4.setFromAxisAngle(AX, dl[k]));
      if (k < 2)
        P[j[k + 1]]
          .copy(this.off[j[k + 1]])
          .applyQuaternion(Q[j[k]])
          .add(P[j[k]]);
    }
    // an act or a fall may take the leg off its hoof: pitch of all five bones in the frame of the trunk
    const K = L.fk;
    if (K && K.w > 0) {
      const fk = q7.copy(Qb).multiply(q4.setFromAxisAngle(AZ, K.ab || 0));
      for (let k = 0; k < 5; k++) Q[j[k]].slerp(q5.copy(fk).multiply(q4.setFromAxisAngle(AX, K.a[k])), K.w);
      for (let k = 0; k < 2; k++)
        P[j[k + 1]]
          .copy(this.off[j[k + 1]])
          .applyQuaternion(Q[j[k]])
          .add(P[j[k]]);
    }
    P[j[3]].copy(this.off[j[3]]).applyQuaternion(Q[j[2]]).add(P[j[2]]);
    L.fh = P[j[3]].y;
    // bones are rigid: the lower foot hangs from where the chain really ends
    P[j[4]].copy(this.off[j[4]]).applyQuaternion(Q[j[3]]).add(P[j[3]]);
    if (dt > 0) {
      // which way the cannon points, for the pastern that hangs from it
      const c = v6.set(0, -1, 0).applyQuaternion(Q[j[2]]),
        p = Math.atan2(-(c.x * sz + c.z * cz), -c.y);
      L.phiV = L.phi3 == null ? 0 : clamp(wrap(p - L.phi3) / dt, -25, 25);
      L.phi3 = p;
    }
  }
  // write to THREE bones (whose rest rotations are identity)
  apply(bones) {
    for (let i = 0; i < this.n; i++) bones[i].quaternion.copy(this.local[i]);
    for (const [i, q, w] of this.half) bones[i].quaternion.identity().slerp(this.local[q], w);
    const q = q4,
      r = this.ix;
    bones[r.root].position.copy(this.P[r.root]);
    for (const i of (this.moved ??= [r.hips, r.mane, r.belly, ...this.legs.map(L => L.j[0]), ...this.flesh])) {
      const p = this.par[i];
      bones[i].position.copy(this.P[i]).sub(this.P[p]).applyQuaternion(q.copy(this.Q[p]).invert());
    }
    this.face.apply?.(bones);
  }
}
// scratch space, so that a tick leaves next to nothing behind. Filled with fractions: these stay lists of plain numbers
const ek = new Float64Array(2),
  l4 = new Float64Array(4),
  at4 = new Float64Array(4),
  out4 = new Float64Array(4),
  cum = new Float64Array(3),
  SHARE = [0.42, 0.32, 0.26],
  SHARE_LOW = [0.52, 0.3, 0.18],
  ARCH = [1, 0.2, -0.9],
  NOD_WALK = 7, // degrees the neck dips at a full walking step
  LEVEL = 65, // degrees it gives for every metre the withers bounce at a trot
  NOD_RUN = 6.5, // degrees between gathered and stretched at a run, to each side
  aim = { x: 0, z: 0 },
  loan = Array.from({ length: 32 }, () => new V3());
let lent = 0;
const q0n = new Q4(),
  q1 = new Q4(),
  q2 = new Q4(),
  q3 = new Q4(),
  q4 = new Q4(),
  q5 = new Q4(),
  q6 = new Q4(),
  q7 = new Q4(),
  qy = new Q4();

const v1 = new V3(),
  v2 = new V3(),
  v3 = new V3(),
  v4 = new V3(),
  v5 = new V3(),
  v6 = new V3(),
  v7 = new V3(),
  b0 = new V3();
