// The face: breath, jaw, tongue, lips, nostrils, eyes and lids, throat and ears; and the tail, which says as much as any of them.
// It is laid over everything else, in layers that add up: breathing, chewing, what the act under way asks for (acts.f), the call,
// effort, pain, anger, fear, tenderness, sleep, death; and small twitches that come when they like, so that it never holds still.
//
// This runs for every animal on every tick, so nothing in here makes garbage: what each part wants is written into arrays of
// numbers (T), all of it is followed in one go (X), and one last loop turns three angles per joint into its rotation.
import { Quaternion as Q4, Vector3 as V3 } from 'three';
import { D, TAU, clamp, lerp, ss, frac, wrap } from './elk-math.js';
import { BUG } from './elk-acts.js';

const rnd = (a, b) => a + (b - a) * Math.random();
const hump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 2);

// ---- the joints it moves, parents before their children; the constants are where the three angles of each begin
const JOINTS = 'jaw tongue1 tongue2 tongue3 lipUL lipUR lipD nosL nosR throat lidL lidR eyeL eyeR earL earR tail1 tail2'.split(' '),
  N = JOINTS.length,
  [JAW, TON1, TON2, TON3, LIPL, LIPR, LIPD, NOSL, NOSR, THR, LIDL, LIDR, EYEL, , EARL, EARR, TAIL1, TAIL2] = JOINTS.map((_, i) => i * 3),
  SHIFTED = [TON1, LIPL, LIPR, LIPD, THR].map(i => i / 3); // these move by a distance as well

// ---- what is followed. First those that simply go after what is asked of them: how fast (1/s)
const SOFT = { nos: 24, jawY: 30, jawR: 30, fun: 22, pull: 18, out: 20, up: 20, hang: 12, side: 16, thr: 26, lid: 45, mate: 1.6 },
  [NOS, JAWY, JAWR, FUN, PULL, OUT, UP, HANG, SIDE, THROAT, LID, MATE] = Object.keys(SOFT).map((_, i) => i),
  RATE = Object.values(SOFT),
  NS = RATE.length;
// then those with some weight, which overshoot and swing: how fast, and how much of the swing is lost
const HEAVY = { open: [34, 0.8], lipL: [26, 0.5], lipR: [26, 0.5], lipD: [24, 0.5], earL: [17, 0.42], earR: [17, 0.42], tail: [15, 0.3], tailU: [12, 0.35] },
  [OPEN, LL, LR, LD, EAL, EAR, WAG, TUP] = Object.keys(HEAVY).map((_, i) => NS + i),
  SPRING = Object.values(HEAVY),
  NH = SPRING.length;

const OUTY = -0.7, // the way the tongue comes out, in the frame of the jaw
  OUTZ = 0.714,
  SEE = [0.99, -0.03, 0.14].map(x => x / Math.hypot(0.99, -0.03, 0.14)), // where the left eye looks when it looks nowhere, in the frame of the skull
  FACEY = -0.529, // along the face, in the frame of the skull
  FACEZ = 0.8486,
  SEEA = Math.atan2(SEE[1] * FACEY + SEE[2] * FACEZ, SEE[0]), // the same as how far ahead of sideways that is, and how far up
  SEEB = Math.asin(SEE[1] * FACEZ - SEE[2] * FACEY),
  FLAT = 0.3, // how steeply the end of the tongue meets a coat, at most (sine)
  // what the tongue has to get over on its way out, from the joint of the lower lip: how far on, how far up (in parts of the way from
  // the jaw to that joint, the same in bull, cow and calf), and whether it goes down with the lip. Teeth, inner and outer rim, front
  SILL = [
    [0.165, 0.097, 0],
    [0.172, 0.088, 1],
    [0.224, 0.082, 1],
    [0.236, 0.06, 1],
  ],
  // the tongue below its joints: root, middle, last joint and end; and how far the end is from the last joint
  BELLY = [0.002, 0.016, 0.024, 0.014],
  END = 0.19;
const q1 = new Q4(),
  v1 = new V3(),
  v2 = new V3(),
  v3 = new V3();

export class Face {
  constructor(rig) {
    this.r = rig;
    const ix = rig.ix;
    this.j = Int32Array.from(JOINTS, n => ix[n] ?? -1);
    this.up = this.j.map(i => (i < 0 ? -1 : rig.par[i]));
    this.lips = ix.lipUL != null && ix.lipD != null;
    this.tongue = ix.tongue1 != null && ix.tongue3 != null;
    this.nose = ix.nosL != null;
    this.neck = ix.throat != null;
    this.eyed = ix.eyeL != null && ix.eyeR != null;
    this.a = new Float64Array(N * 3); // angles of each joint: about x and y in radians, about z too
    this.q = new Float64Array(N * 4); // the same as a rotation, seen from the parent
    this.d = new Float64Array(N * 3); // and how far it is moved, in the frame of the parent (m)
    for (let i = 0; i < N; i++) this.q[i * 4 + 3] = 1;
    this.T = new Float64Array(NS + NH); // what is wanted
    this.X = new Float64Array(NS + NH); // what is
    this.V = new Float64Array(NS + NH); // how fast it changes
    this.K = new Float64Array(NS); // how much of the way in one tick of dt seconds
    // the mouth of this one, seen from the joint of the jaw: along the way the tongue comes out, and up from that (see rise())
    this.gape = this.tongue && this.lips ? Float64Array.from(['tongue1', 'tongue2', 'tongue3', 'lipD'].flatMap(k => this.along(k))) : null;
    this.size = this.gape ? this.gape[6] / 0.337 : 1; // against that of the bull
    this.under = new Float64Array(8);
    this.long = this.gape ? 0.195 * this.gape[6] : 0.06; // from the last joint of the tongue to its end
    this.lean = 0; // which way it bends there, and how far
    this.curl = this.curlTo = 0.001;
    this.gate = 0.001; // how far the jaw lets the tongue out
    this.lift = 0.001;
    this.gap = 9.5; // from the end of the tongue to that coat
    this.dt = 0;
    this.skip = (Math.random() * 3) | 0; // far away it only looks alive every third tick
    this.late = 0;
    this.flow = 0; // air going in (1) or out (-1), times depth
    this.vol = 0; // how full the lungs are, 0..1
    this.depth = 0.2;
    this.bp = Math.random();
    this.ph0 = 0;
    this.snT = 9.5; // seconds since it last snorted
    this.nextSnort = rnd(20, 70);
    this.pain = 0;
    this.shut = 0; // a clash: eyes pressed shut
    this.fear = 0;
    this.anger = 0;
    this.effort = 0;
    this.mode = null;
    this.hit = false;
    this.alert0 = 0;
    this.blinks = 0;
    this.lick = 9.5; // licks its nose now and then, chews on nothing
    this.lickT = 0.7;
    this.lickS = 1;
    this.nextLick = rnd(12, 50);
    this.idleChew = 0;
    this.nextChew = rnd(6, 25);
    this.cp = 0.5;
    this.lt = Float64Array.of(0.5, 0.9, 1.3); // next twitch of left, right and lower lip
    this.ear = Float64Array.of(0.4, 0.2); // where each ear listens: 1 ahead, 0 to the side, -1 behind
    this.earT = Float64Array.of(1.1, 2.1);
    this.wagP = 0.1;
    this.tailK = 0;
    this.gp = Math.random() * 9;
    this.g1 = this.gone = this.wave = 0.001;
    // what one part of the mouth tells the others, this tick
    this.down =
      this.lat =
      this.licks =
      this.sweep =
      this.air =
      this.round =
      this.ch =
      this.note =
      this.grunt =
      this.pant =
      this.strain =
      this.dead =
      this.sn =
        0.5;
    // the eyes, see eyes()
    this.see = new Float64Array(16);
    this.see[0] = 1;
    this.see[3] = -1;
    this.ea = this.eb = 0.001;
    this.fixT = 0.3;
    this.microT = 0.4;
    this.cyc = 0.5;
    // somebody it is fond of
    this.mate = null;
    this.mateK = 0;
    this.mateY = 0;
    // a coat the tongue is to touch: a point of it, and which way it faces; k = how much that counts
    this.coat = { x: 0.5, y: 0.5, z: 0.5, nx: 0.5, ny: 0.5, nz: 0.5, k: 0.5 };
    this.coat.k = 0;
  }
  along(k) {
    const { rest, ix } = this.r,
      a = rest[ix[k]],
      b = rest[ix.jaw];
    return [(a.y - b.y) * OUTY + (a.z - b.z) * OUTZ, (a.y - b.y) * OUTZ - (a.z - b.z) * OUTY];
  }
  snort() {
    this.snT = 0;
  }
  // Tender towards another animal (its rig) until told with(null): lids soft and half shut, slow blinks, ears and eyes on the
  // other one, nostrils at work, breath slow. k = how much, 0..1
  with(other, k = 1) {
    if (other) this.mate = other;
    this.mateK = other ? k : 0;
  }
  // runs after the head has been placed: po.jaw = degrees open, po.ear = -1 (pinned) .. 1 (pricked)
  solve(po, dt) {
    const r = this.r;
    r.acts.settle(dt);
    if (r.far) {
      this.late += dt;
      if (++this.skip % 3) return this.hang();
      dt = this.late;
    }
    this.late = 0;
    if (dt !== this.dt) {
      this.dt = dt;
      for (let i = 0; i < NS; i++) this.K[i] = 1 - Math.exp(-RATE[i] * dt);
    }
    this.feel();
    this.breathe(po);
    this.chewing();
    this.calling(po);
    this.jaw(po);
    if (this.lips) this.lipping();
    if (this.tongue) this.lapping();
    this.swallowing();
    this.lids();
    this.ears(po);
    this.tail(po);
    this.follow();
    this.shape();
    if (this.eyed) this.eyes();
    this.hang();
    r.acts.hand?.feel(dt); // lips and jaw are in their places only now
    if (this.coat.k > 0) this.touch();
  }
  // ---- how it is doing: pain, anger, fear, effort
  feel() {
    const r = this.r,
      m = r.mode,
      dt = this.dt;
    if (m !== this.mode) {
      if (m === 'hurt') {
        this.pain = Math.max(this.pain, 0.55 + 0.45 * clamp(r.hp_ ?? 0.6, 0, 1));
        this.shut = 1;
        this.fixT = 0;
      }
      if (m === 'attack' || m === 'lock') this.snT = 0;
      this.mode = m;
    }
    const hit = m === 'attack' && !!r.hit;
    if (hit && !this.hit) this.shut = 1;
    this.hit = hit;
    this.pain *= Math.exp(-dt / (m === 'hurt' ? 1.6 : 0.8));
    this.shut *= Math.exp(-dt / 0.28);
    const calm = 1 - Math.exp(-3 * dt),
      flight = r.v > 6 && m !== 'attack' && !r.charge ? 0.45 * (r.alert || 0) : 0;
    this.fear += (Math.max(clamp(r.fear || 0, 0, 1), flight) - this.fear) * calm;
    this.anger += ((m === 'attack' || m === 'lock' || r.charge ? 1 : r.strutting ? 0.5 : 0) - this.anger) * calm;
    this.effort = r.dead ? 0 : clamp(Math.max(r.s.pant || 0, 0.9 * (r.winded || 0), 0.75 * (1 - (r.vigor ?? 1))), 0, 1);
    this.dead = r.dead ? ss(0.5, 2.2, r.t) : 0;
    if (r.alert > 0.55 && this.alert0 < 0.35) {
      // startled: blinks twice, both ears round, both eyes
      this.blinks = 2;
      this.ear[0] = this.ear[1] = 0.6;
      this.earT[0] = this.earT[1] = rnd(1.5, 4);
      this.fixT = 0;
    }
    this.alert0 += ((r.alert || 0) - this.alert0) * calm;
    this.fond();
  }
  // the one it is fond of: which way that is from its own head
  fond() {
    const m = this.mate,
      T = this.T;
    let k = this.mateK;
    if (m) {
      const h = this.r.P[this.r.ix.head],
        o = m.P[m.ix.head],
        s = (m.scale || 1) / (this.r.scale || 1),
        x = o.x * s - h.x,
        z = o.z * s - h.z;
      this.mateY = Math.atan2(x, z);
      k *= m.dead ? 0 : ss(7, 4, Math.sqrt(x * x + z * z));
      if (!k && this.X[MATE] < 0.01) this.mate = null;
    }
    T[MATE] = Math.max(k, this.r.acts.f.tender);
  }
  // ---- the breath has a clock of its own; at a gallop it goes with the stride
  breathe(po) {
    const r = this.r,
      dt = this.dt,
      E = this.effort,
      f = r.acts.f;
    let rate = (0.23 + 1.5 * E ** 0.85 + 0.35 * this.fear) * (f.shut > 0.8 ? 0.72 : 1);
    const dp = frac((r.phase || 0) - this.ph0);
    this.ph0 = r.phase || 0;
    if (po.R > 0.5 && dp < 0.5) {
      const off = frac(this.ph0 + 0.3 - this.bp + 0.5) - 0.5;
      rate = lerp(rate, dp / dt, po.R) + off * 4 * po.R;
    }
    // once it lies there: the breath it is in, then a last long one goes out of it and none comes after
    const was = this.bp;
    if (!r.dead) this.last = 0;
    else rate = this.last ? 0.36 : 0.62;
    this.bp = frac(this.bp + rate * dt);
    if (r.dead && r.t > (r.fight?.fall?.thud ?? 1.2) + 0.45) {
      if (!this.last && was < 0.42 && this.bp >= 0.42) {
        this.last = 1;
        r.emit('lastbreath');
      } else if (this.last === 1 && this.bp < was) this.last = 2;
    }
    const u = this.bp,
      alive = !r.dead ? 1 : this.last === 2 ? 0 : this.last ? 0.75 : 0.5;
    this.depth += ((0.22 + 0.78 * E + 0.2 * this.fear + 0.1 * this.X[MATE]) * alive - this.depth) * (1 - Math.exp(-2 * dt));
    this.flow = (u < 0.42 ? Math.sin((Math.PI * u) / 0.42) : -Math.sin((Math.PI * (u - 0.42)) / 0.58)) * this.depth;
    this.vol = u < 0.42 ? ss(0, 0.42, u) : 1 - ss(0.42, 1, u);
    // snorts: when something is in the nose, before a fight, after a run
    this.snT += dt;
    if (!r.dead && (this.nextSnort -= dt * (1 + 2 * E)) < 0) {
      this.nextSnort = rnd(28, 90);
      if ((!r.mode || r.mode === 'act') && this.X[MATE] < 0.3) {
        this.snT = 0;
        r.emit('snort');
      }
    }
    this.sn = hump(this.snT, 0.03, 0.5);
    if (this.nose) this.nostrils();
  }
  nostrils() {
    const f = this.r.acts.f,
      t = this.r.time,
      // breathing in somebody's scent: a few quick draughts, a rest, a few more
      scent = Math.max(f.sniff, 0.55 * this.X[MATE]),
      quick = scent > 0.02 ? scent * Math.max(0, Math.sin(t * 25 + 2 * Math.sin(t * 3.1))) * ss(-0.5, 0.1, Math.sin(t * 2.3 + this.gp)) : 0,
      open =
        0.08 +
        0.95 * Math.max(0, this.flow) +
        0.4 * Math.max(0, -this.flow) * this.effort +
        0.75 * quick +
        0.25 * scent +
        0.45 * this.anger +
        0.6 * this.fear +
        0.7 * this.pain +
        1.1 * hump(this.snT, 0, 0.42);
    this.T[NOS] = lerp(Math.min(open, 1.25), -0.7, f.curl);
  }
  // ---- jaw, tongue, lips, throat
  // chewing: down, out to one side, up, and across the middle under pressure
  chewing() {
    const r = this.r,
      A = r.acts,
      m = A.m,
      dt = this.dt,
      quiet = !r.mode && r.v < 1.6 && !r.alert && !r.graze && this.effort < 0.3;
    let amt = m.amt,
      u = m.ph,
      off = m.off;
    if (amt <= 0 && this.idleChew > 0) {
      this.cp += 1.15 * dt;
      if (this.cp >= 1) {
        this.cp -= 1;
        this.idleChew--;
      }
      amt = 0.55;
      u = this.cp;
      off = 0;
    }
    if (quiet && (this.nextChew -= dt) < 0) {
      this.nextChew = rnd(9, 40);
      this.idleChew = (2 + Math.random() * 8) | 0;
    } else if (!quiet) this.idleChew = 0;
    this.down = amt * hump(u, 0, 0.62) * (1 + off);
    this.lat = amt * m.side * Math.sin(Math.PI * ss(0.04, 0.96, u ** 0.9)) * (1 + off);
    // the nose gets licked, more often after eating and drinking
    this.lick += dt;
    if ((quiet || (r.mode === 'act' && A.down === 2)) && (this.nextLick -= dt) < 0) {
      this.nextLick = rnd(14, 60);
      this.lick = 0;
      this.lickT = rnd(0.55, 0.85);
      this.lickS = Math.random() < 0.5 ? 1 : -1;
    }
    this.licks = Math.max(A.f.lick, hump(this.lick, 0, this.lickT));
    this.sweep = this.lickS * Math.cos(Math.PI * clamp(this.lick < 1 ? this.lick / this.lickT : frac(r.time * 1.4), 0, 1));
  }
  calling(po) {
    const r = this.r,
      A = r.acts,
      t = r.time,
      E = this.effort;
    this.air = this.note = this.ch = this.round = 0;
    if (r.mode === 'bugle') {
      this.air = Math.max(0, BUG.air(A.bt)) * BUG.w(A.bt);
      this.ch = A.ch;
      // as long as the note is held the lips make a round opening: the upper one comes down and forward over it, the lower one rolls out
      this.round = clamp(po.jaw / 6.5, 0, 1);
      this.note = this.air * (Math.sin(t * 51) * 0.6 + Math.sin(t * 73 + 1) * 0.4);
    }
    // hard work: a grunt with every stride, then the mouth stays open and the tongue comes out
    this.grunt = po.R > 0.5 ? po.R * ss(0.25, 0.7, E) * Math.exp(-(((frac((r.phase || 0) + 0.15) - 0.5) / 0.11) ** 2)) : 0;
    this.pant = ss(0.66, 0.96, E) * (1 - A.f.shut) * (r.mode === 'act' && A.name !== 'rise' ? 0.4 : 1);
    this.strain = r.mode === 'lock' ? 0.6 + 0.4 * Math.sin(t * 5.3 + this.gp) : 0;
  }
  jaw(po) {
    const T = this.T,
      f = this.r.acts.f,
      ch = this.ch,
      lat = this.lat,
      fall = this.dead * (this.r.fall || 1);
    T[OPEN] =
      Math.max(0, po.jaw) * (1 - 0.35 * ch) +
      ch * 2 +
      1.1 * this.note +
      4.3 * this.down +
      this.grunt * 6 +
      this.pant * (7.5 + 3.5 * this.flow) +
      13 * this.pain +
      3.5 * this.strain +
      2 * this.fear +
      14 * f.yawn +
      6 * this.licks +
      (this.coat.k > 0 ? 3 : 8) * f.tongue +
      1.6 * f.sip +
      1.2 * this.sn +
      11 * this.dead;
    T[JAWY] = 4.6 * lat + f.jawY + 2 * fall;
    T[JAWR] = 2.6 * lat + 1.5 * fall;
  }
  lipping() {
    const f = this.r.acts.f,
      T = this.T,
      t = this.r.time,
      lat = this.lat,
      down = this.down,
      love = this.X[MATE],
      busy = Math.max(f.gather, 0.16 * love);
    this.twitch(busy);
    const g1 = Math.sin(t * 13 + 1.7 * Math.sin(t * 2.7)),
      g2 = Math.sin(t * 11.3 + 1.9 * Math.sin(t * 3.3 + 1)),
      idle = 1.6 * Math.sin(t * 0.9 + this.gp) * Math.sin(t * 0.47),
      flap = this.sn * 9 * Math.sin(t * 118),
      base =
        -3 * this.vol * this.effort -
        15 * this.pain -
        6 * this.strain -
        5 * this.fear -
        9 * f.yawn +
        5 * this.licks +
        4 * f.sip -
        4 * this.grunt -
        33 * f.curl -
        4 * this.ch +
        16 * this.round +
        5 * this.dead;
    T[LL] = base + idle + flap + busy * (-7 + 11 * g1) - 3 * Math.max(0, -lat) + 7 * down;
    T[LR] = base - idle + flap * 0.8 + busy * (-7 + 11 * g2) - 3 * Math.max(0, lat) + 7 * down;
    T[LD] =
      5 * this.pant +
      4.5 * this.pain +
      6 * f.shut * (this.r.acts.down === 2 ? 1 : 0.4) +
      3 * love +
      11 * this.dead -
      13 * down +
      9 * this.round +
      busy * (2 - 6 * g1 * g2) +
      6 * f.yawn -
      flap -
      4 * f.curl +
      4 * f.tongue +
      5 * this.licks -
      3 * f.sip;
    T[FUN] = 1.3 * this.round + 0.5 * f.sip + 0.35 * busy * (0.5 + 0.5 * g2) - 0.5 * f.curl - 0.4 * this.pain;
    T[PULL] = busy * 0.6 * g1 + 0.5 * lat;
    this.g1 = busy * (0.5 + 0.5 * g1);
  }
  // twitches of three lips, each in its own time; much livelier when it feels for grass or for a leaf
  twitch(busy) {
    const lt = this.lt,
      calm = this.dead || this.r.acts.f.shut > 0.9 ? 0.15 : 1;
    for (let k = 0; k < 3; k++)
      if ((lt[k] -= this.dt * (1 + 5 * busy)) < 0) {
        lt[k] = rnd(0.25, 2.6);
        this.V[LL + k] += rnd(-1, 1) * (70 + 160 * busy) * calm;
      }
  }
  lapping() {
    const f = this.r.acts.f,
      T = this.T,
      t = this.r.time,
      lick = this.licks,
      pant = this.pant,
      dead = this.dead;
    T[OUT] =
      this.size *
      (0.152 * ss(0, 0.42, lick) +
        0.12 * f.tongue +
        0.118 * pant * (0.9 + 0.1 * Math.sin(this.bp * TAU)) +
        0.018 * this.pain +
        0.105 * dead -
        0.012 * this.round -
        0.02 * f.yawn);
    T[UP] =
      40 * ss(0.22, 0.95, lick) +
      30 * f.tongue * (this.coat.k > 0 ? this.stroke() : Math.sin(t * 9)) +
      4.5 * this.round +
      12 * f.yawn +
      9 * this.pain +
      4 * this.down * Math.sin(t * 3.1);
    T[HANG] = 30 * pant + 34 * dead + 14 * f.tongue;
    T[SIDE] = 15 * this.sweep * lick + 5 * this.lat + 20 * dead * (this.r.fall || 1) + 3 * pant * Math.sin(t * 1.7) + 1.2 * Math.sin(t * 0.8 + this.gp);
    if (this.coat.k > 0 && f.tongue > 0.05) this.bend();
    if (this.gape) this.giveWay();
  }
  // the jaw opens first and lets the tongue out, and does not shut before it is back; the lips give way to it
  giveWay() {
    const { T, X } = this,
      out = X[OUT],
      coat = this.coat.k > 0;
    this.gate = 0.006;
    if (coat) T[OPEN] = Math.max(T[OPEN], 2.6);
    if (T[OUT] < 0.002 && out < 0.002) return;
    const over = ss(0.01, 0.06, out);
    this.gate += 0.2 * ss(1.8, 3.3, X[OPEN]);
    // wider if it curls up, or it would go through the upper one
    T[OPEN] = Math.max(T[OPEN], (coat ? 3.8 + 0.09 * Math.max(0, X[UP] - 12) : 4.2) * ss(0.002, 0.025, Math.max(T[OUT], out)));
    T[LD] += 2 * over * (1 - this.r.acts.f.tongue);
    T[LL] -= 4 * over;
    T[LR] -= 4 * over;
    T[OUT] = Math.min(T[OUT], this.gate);
  }
  // and it bends over towards the coat it licks
  bend() {
    const c = this.coat,
      T = this.T,
      n = v1.set(-c.nx, -c.ny, -c.nz).applyQuaternion(q1.copy(this.r.Q[this.r.ix.head]).invert()),
      ahead = Math.max(0.15, n.y * OUTY + n.z * OUTZ);
    T[SIDE] += c.k * clamp(Math.atan2(n.x, ahead) / D, -65, 65) * 0.42;
    T[UP] += c.k * clamp(Math.atan2(n.y * OUTZ - n.z * OUTY, ahead) / D, -20, 60) * 0.2;
  }
  // on a coat the tip starts low and is drawn upwards with the hair
  stroke() {
    return lerp(-0.6, 1.4, this.r.acts.f.lap);
  }
  // the larynx goes up and comes down again with every swallow; it pumps under the call and works when it is out of breath
  swallowing() {
    if (!this.neck) return;
    const A = this.r.acts,
      g = A.gulp;
    this.T[THROAT] =
      (A.gulpUp ? -hump(g, 0.45, 1.05) : hump(g, 0, 0.5)) + 0.55 * this.air + 0.9 * this.ch + 0.05 * this.note + (0.16 * this.pant + 0.05) * this.flow;
  }
  // ---- lids: 0 = open, 1 = shut, a little under 0 = wide with fear
  lids() {
    const r = this.r,
      dt = this.dt,
      m = r.mode,
      love = this.X[MATE],
      slow = Math.max(love, 0.7 * r.acts.f.shut);
    r.nextBlink -= dt;
    if (!r.dead && r.blink <= 0 && (r.nextBlink < 0 || this.blinks > 0)) {
      r.blink = 1;
      if (this.blinks > 0) this.blinks--;
      else if (Math.random() < 0.13) this.blinks = 1;
      r.nextBlink = 1.4 + Math.random() * 6 * (1 - 0.5 * this.anger);
    }
    r.blink = Math.max(0, r.blink - dt / (0.22 + 0.62 * slow));
    // shuts faster than it opens
    const u = 1 - r.blink,
      bl = r.blink > 0 ? ss(0, 0.32, u) * (1 - ss(0.38, 1, u)) : 0;
    let rest = Math.max(r.acts.f.shut, love * (0.42 + 0.08 * Math.sin(r.time * 0.53 + this.gp)));
    if (m === 'lock') rest = Math.max(rest, 0.26 + 0.1 * Math.sin(r.time * 4.1));
    else if (m === 'attack') rest = Math.max(rest, 0.2);
    else if (m === 'bugle') rest = Math.max(rest, 0.12 * BUG.w(r.acts.bt));
    if (r.vigor < 0.25) rest = Math.max(rest, 0.4 * ss(0.25, 0, r.vigor)); // tired, but the light stays in the eye
    if (r.dead) rest = Math.max(rest, 0.6 * ss(1.2, 3, r.t));
    const hurt = 0.85 * ss(0.25, 0.8, this.shut),
      wide = 0.11 * Math.max(this.fear, r.dead ? 0 : this.pain * (1 - hurt), this.alert0 > 0.5 ? 0.6 : 0) * (1 - rest);
    // the upper lid goes down with the eye, and up
    const look = this.eyed && rest < 0.5 ? clamp(-0.5 * (this.see[14] + this.see[15]), -0.1, 0.3) : 0;
    this.T[LID] = Math.max(bl, rest + (look > 0 ? 0.45 * look : 0.3 * look), hurt) - wide;
  }
  // ---- each ear listens for itself
  ears(po) {
    const r = this.r,
      dt = this.dt,
      f = r.acts.f,
      ear = this.ear;
    r.nextFlick -= dt;
    if (r.nextFlick < 0 && !(r.dead && r.t > 1.5)) {
      r.nextFlick = rnd(0.5, 3.7);
      this.V[Math.random() < 0.5 ? EAL : EAR] = rnd(-13, 13);
      if (Math.random() < 0.35) this.tailK = 1;
    }
    const walk = clamp(r.v / 1.4, 0, 1) * (1 - po.R);
    for (let k = 0; k < 2; k++)
      if ((this.earT[k] -= dt) < 0) {
        // a new sound: ahead, to the side, behind. On the move one ear leads and the other keeps behind it
        this.earT[k] = rnd(0.7, 5.5);
        const a = Math.random();
        ear[k] = a < 0.5 ? rnd(0.25, 0.7) : a < 0.75 ? rnd(-0.1, 0.25) : rnd(-0.65, -0.2);
        if (walk > 0.4 && Math.random() < 0.6) ear[1 - k] = -0.75 * ear[k];
        // and the eyes go there too, a moment later
        this.fixT = Math.min(this.fixT, rnd(0.03, 0.25));
      }
    const base = lerp(po.ear, -0.85, po.R),
      calm = clamp(1 - (r.alert || 0) * 1.2, 0, 1) * (r.lookAt == null ? 1 : 0.35),
      on = base > -0.15 ? 1 : 0,
      ahead = 0.12 + 0.62 * (r.alert || 0),
      T = this.T;
    // both ears go where it looks
    T[EAL] = base * 0.9 + on * lerp(ahead, ear[0], calm) + f.earL;
    T[EAR] = base * 0.9 + on * lerp(ahead, ear[1], calm) + f.earR;
    this.earing();
  }
  earing() {
    const r = this.r,
      T = this.T,
      f = r.acts.f,
      t = r.time,
      love = this.X[MATE],
      gone = r.dead ? ss(0.6, 2, r.t) : 0,
      pin = clamp(Math.max(0.94 * this.anger, 0.7 * this.pain), 0, 1),
      wave = f.slap ? 1.25 * f.slap * Math.sin(r.acts.wave - 0.9) : 0,
      m = this.mate ? wrap(this.mateY - r.yaw - (r.s.look || 0) - (r.s.ay || 0) * D) : 0;
    for (let k = 0; k < 2; k++) {
      const S = k ? -1 : 1;
      let to = T[EAL + k];
      if (love > 0.01) {
        // to the one beside it; the far ear can only come forward. Slowly, and never quite still
        const side = clamp((1.15 - S * m) / 0.8, -0.5, 0.75) * 0.7;
        to = lerp(to, (this.mate ? side : 0.05) + 0.14 * Math.sin(t * 0.71 + this.gp + k * 2) * Math.sin(t * 0.33), love * 0.85);
      }
      to = lerp(to, -1, pin);
      T[EAL + k] = lerp(clamp(to, -1.15, 1.05), -0.35, gone) + S * wave;
    }
    this.gone = gone;
    this.wave = wave;
  }
  tail(po) {
    const r = this.r,
      s = r.s,
      f = r.acts.f;
    this.tailK = Math.max(0, this.tailK - this.dt / 0.8);
    this.wagP += this.dt * (19 + 5 * Math.sin(r.time * 1.9 + this.gp));
    this.T[WAG] = Math.sin(this.wagP) * Math.max(0.7 * Math.sin(Math.PI * this.tailK), 0.75 * f.wag) - r.w * 0.12;
    this.T[TUP] = po.R * 0.55 + po.T * 0.22 + s.airW * 0.6 - s.cvS * 0.12 + 1.35 * f.tail + 0.5 * this.fear - 0.25 * this.anger;
  }
  // everything goes after what is wanted of it
  follow() {
    const { T, X, V, K, dt } = this;
    for (let i = 0; i < NS; i++) X[i] += (T[i] - X[i]) * K[i];
    for (let k = 0; k < NH; k++) {
      const i = NS + k,
        w = SPRING[k][0],
        z = 2 * SPRING[k][1] * w,
        n = Math.max(1, Math.ceil((dt * w) / 0.25)),
        h = dt / n,
        to = T[i];
      let x = X[i],
        v = V[i];
      for (let j = 0; j < n; j++) {
        v += (w * w * (to - x) - z * v) * h;
        x += v * h;
      }
      X[i] = x;
      V[i] = v;
    }
  }
  // ---- and that makes three angles for every joint
  shape() {
    const { a, d, X } = this,
      r = this.r,
      t = r.time,
      f = r.acts.f,
      n = X[NOS],
      lid = (105 * X[LID] - 58) * D,
      w = 3 * Math.sin(t * 2.9 + this.gp) * Math.sin(t * 1.3);
    a[JAW] = (X[OPEN] * 1.12 - 3.2) * D - r.jawRest;
    a[JAW + 1] = X[JAWY] * D;
    a[JAW + 2] = X[JAWR] * D;
    a[NOSL] = a[NOSR] = -14 * n * D;
    a[NOSL + 1] = (34 * n + w) * D;
    a[NOSR + 1] = (w - 34 * n) * D;
    a[NOSL + 2] = 30 * n * D;
    a[NOSR + 2] = -30 * n * D;
    a[LIDL + 2] = -lid;
    a[LIDR + 2] = lid;
    a[THR] = -20 * X[THROAT] * D;
    d[THR + 1] = 0.012 * X[THROAT];
    d[THR + 2] = 0.02 * Math.abs(X[THROAT]);
    a[TAIL1] = X[TUP] * 0.9;
    a[TAIL1 + 1] = X[WAG] * 0.5;
    a[TAIL1 + 2] = X[WAG] * 14 * D;
    a[TAIL2] = X[TUP] * 0.5;
    a[TAIL2 + 1] = X[WAG] * 0.7;
    a[TAIL2 + 2] = X[WAG] * 18 * D;
    // pinned ears lie down on the neck, sleepy ones hang to the side
    const flop = -16 * Math.max(f.shut, 0.3 * X[MATE]) * (1 - this.anger) - 14 * this.gone + 8 * this.wave;
    for (let k = 0; k < 2; k++) {
      const S = k ? -1 : 1,
        e = X[EAL + k];
      a[EARL + 3 * k + 1] = S * e * -0.8;
      a[EARL + 3 * k + 2] = S * ((e < 0 ? e * 12 : 6) + flop) * D;
    }
    this.mouth();
  }
  mouth() {
    const { a, d, X } = this,
      c = this.r.acts.f.curl,
      fun = X[FUN],
      pull = 4 * X[PULL],
      // pushed forward for the call and to pick, drawn back in pain
      fw = 0.012 * fun + 0.006 * this.g1,
      out = X[OUT],
      sd = X[SIDE] * D;
    // it hangs down in front of the lip, not inside: only as far as its last joint is out. And it curls up there, or in an open mouth
    let free = 1,
      high = 1,
      bent = 1;
    if (this.gape) {
      free = bent = 0;
      high = X[OPEN] > 5 ? Math.max(0.2, ss(5, 10, X[OPEN])) : 0.2;
      if (out > 0.002) {
        const past = this.gape[4] + out - this.gape[6] * (1 + SILL[3][0]);
        free = ss(-0.035, 0.01, past);
        bent = ss(-0.05, 0, past);
        high = Math.max(high, ss(-0.07, 0, past));
      }
    }
    const hang = X[HANG] * free,
      up = Math.max(0, X[UP]) * high,
      low = Math.max(0, -X[UP]) * free;
    a[LIPL] = X[LL] * D;
    a[LIPR] = X[LR] * D;
    a[LIPD] = X[LD] * D;
    a[LIPL + 1] = (pull - 15 * fun) * D;
    a[LIPR + 1] = (pull + 15 * fun) * D;
    a[LIPD + 1] = (0.75 * pull + 2 * this.lat) * D;
    a[LIPL + 2] = (6 * fun - 8 * c) * D;
    a[LIPR + 2] = (8 * c - 6 * fun) * D;
    a[LIPD + 2] = 1.5 * this.lat * D;
    d[LIPL] = -0.004 * fun;
    d[LIPR] = 0.004 * fun;
    d[LIPL + 1] = 0.005 * c - 0.53 * fw;
    d[LIPR + 1] = 0.008 * c - 0.53 * fw;
    d[LIPD + 1] = -0.53 * fw;
    d[LIPL + 2] = d[LIPR + 2] = d[LIPD + 2] = 0.85 * fw;
    // the root rises before the tip falls
    a[TON1] = (-0.16 * up - 0.3 * hang) * D;
    a[TON2] = (0.2 * hang - 0.95 * up) * D;
    // along a coat it touches, see touch()
    this.curl += (this.curlTo * bent - this.curl) * this.K[OUT];
    this.curlTo = 0;
    a[TON3] = (1.5 * hang - 1.15 * up + 2 * low) * D + this.curl;
    // sideways most of all where it is out
    a[TON1 + 1] = 0.2 * sd;
    a[TON2 + 1] = 0.6 * sd;
    a[TON3 + 1] = 1.15 * sd;
    a[TON3 + 2] = 0.3 * sd;
    this.push(out);
  }
  // the tongue so far out, and raised as much as it takes
  push(out) {
    const d = this.d;
    this.lift = this.gape ? this.rise(out) : 0;
    d[TON1 + 1] = OUTY * out + OUTZ * this.lift + 0.012 * this.round; // in a call it lies high, and shows over the lower lip
    d[TON1 + 2] = OUTZ * out - OUTY * this.lift + 0.01 * this.round;
  }
  // How far the root has to come up for all of the tongue to pass over the teeth and the lower lip when it is so far out. Seen from
  // the side: a chain of three pieces, its underside against the points of SILL
  rise(out) {
    if (out < 1e-4) return Math.max(0, -0.16 * this.gape[6] * this.a[LIPD]);
    const { a, d, gape: g, under: u } = this,
      s = g[6];
    let o = g[0] + out,
      n = g[1],
      t = 0,
      far = 0;
    for (let i = 0; i < 4; i++) {
      // the bend of this joint is shared by the pieces on both sides of it
      const b = i < 3 ? a[TON1 + 3 * i] : 0,
        m = t + b / 2,
        h = BELLY[i] * s;
      u[2 * i] = o - h * Math.sin(m);
      u[2 * i + 1] = n - h * Math.cos(m);
      if (u[2 * i] > u[2 * far]) far = i;
      t += b;
      const c = Math.cos(t),
        k = Math.sin(t),
        lo = i < 2 ? g[2 * i + 2] - g[2 * i] : END * s,
        ln = i < 2 ? g[2 * i + 3] - g[2 * i + 1] : 0;
      o += lo * c + ln * k;
      n += ln * c - lo * k;
    }
    const c = Math.cos(a[LIPD]),
      k = Math.sin(a[LIPD]),
      dn = d[LIPD + 1] * OUTZ - d[LIPD + 2] * OUTY,
      dO = d[LIPD + 1] * OUTY + d[LIPD + 2] * OUTZ;
    let most = 0;
    for (let j = 0; j < SILL.length; j++) {
      const p = SILL[j],
        x = p[0] * s,
        y = p[1] * s,
        qo = g[6] + (p[2] ? x * c + y * k + dO : x),
        qn = g[7] + (p[2] ? y * c - x * k + dn : y) + 0.0015;
      // before the end has come so far, the tongue is already on its way up
      let low = qo > u[2 * far] ? u[2 * far + 1] + 0.9 * (qo - u[2 * far]) : 9;
      for (let i = 0; i < 3; i++) {
        const o0 = u[2 * i],
          o1 = u[2 * i + 2];
        if ((qo - o0) * (qo - o1) <= 0 && o0 !== o1) low = Math.min(low, lerp(u[2 * i + 1], u[2 * i + 3], (qo - o0) / (o1 - o0)));
      }
      most = Math.max(most, qn - low);
    }
    // inside, it only makes room for a lip that is pressed up
    return Math.max(most * ss(0, 0.005, out), -0.16 * s * a[LIPD]);
  }
  // ---- the eyes. Each one keeps looking at a spot of the world while the head moves, until it has turned as far as it goes; then,
  // or when something else is of interest, both jump. The long pupil stays level with the horizon whatever the head does.
  // see: 0-2 and 3-5 where each looks (a direction of the world), 6-9 what is left of the jump (ahead, up; left, right),
  // 10-13 tremor, 14 and 15 how far up each eye is turned now
  eyes() {
    const r = this.r,
      s = this.see,
      e = this.a,
      dt = this.dt,
      sleepy = r.acts.f.shut,
      t = r.time;
    if (r.dead) {
      // nobody looks out of them any more
      this.turnEye(0);
      this.turnEye(1);
      return;
    }
    v1.set(0, FACEY, FACEZ).applyQuaternion(r.Q[r.ix.head]);
    // turned about its own axis against the pitch of the skull
    const level = clamp(Math.atan2(-v1.y, Math.sqrt(v1.x * v1.x + v1.z * v1.z)), -0.5, 0.95),
      fade = Math.exp(-(sleepy > 0.55 ? 5 : 60) * dt);
    this.cyc += (level - this.cyc) * (1 - Math.exp(-22 * dt));
    this.fixT -= dt;
    let jump = this.fixT < 0;
    if ((this.microT -= dt) < 0) {
      // even an eye that is fixed on something trembles
      this.microT = rnd(0.18, 0.8);
      for (let i = 10; i < 14; i++) s[i] = rnd(-0.014, 0.014);
    }
    for (let k = 0; k < 2; k++) {
      v1.set(s[k * 3], s[k * 3 + 1], s[k * 3 + 2]);
      this.seen(k);
      if (Math.abs(this.ea) > 0.47 || Math.abs(this.eb) > 0.34) jump = true;
      s[6 + 2 * k] *= fade;
      s[7 + 2 * k] *= fade;
      const i = EYEL + 3 * k;
      e[i + 1] = clamp(this.ea, -0.47, 0.47) + s[6 + 2 * k] + s[10 + 2 * k] + 0.05 * sleepy * Math.sin(t * 0.6 + k + this.gp);
      e[i] = clamp(this.eb, -0.32, 0.34) + s[7 + 2 * k] + s[11 + 2 * k] - 0.12 * sleepy * (0.6 + 0.4 * Math.sin(t * 0.43 + this.gp));
      s[14 + k] = e[i];
      this.turnEye(k);
    }
    if (jump) this.fixate();
  }
  // how far ahead (ea) and up (eb) an eye has to turn to look that way
  seen(k) {
    v1.applyQuaternion(q1.copy(this.r.Q[this.r.ix.head]).invert());
    const u = v1.y * FACEZ - v1.z * FACEY,
      f = v1.y * FACEY + v1.z * FACEZ;
    this.ea = Math.atan2(f, k ? -v1.x : v1.x) - SEEA;
    this.eb = Math.asin(clamp(u, -1, 1)) - SEEB;
    if (this.ea < -2) this.ea += TAU;
  }
  // and the way it looks (v1, in the world) if it is turned so far
  sight(k, a, b) {
    const c = Math.cos(b + SEEB),
      u = Math.sin(b + SEEB),
      f = Math.sin(a + SEEA) * c;
    v1.set((k ? -1 : 1) * Math.cos(a + SEEA) * c, u * FACEZ + f * FACEY, f * FACEZ - u * FACEY).applyQuaternion(this.r.Q[this.r.ix.head]);
  }
  // both eyes find something else to look at
  fixate() {
    const r = this.r,
      s = this.see,
      f = r.acts.f,
      love = this.X[MATE],
      afraid = Math.max(this.fear, 1.2 * this.pain),
      busy = Math.max(f.gather, f.sniff, 0.8 * r.acts.gw * (1 - this.alert0)),
      at = love > 0.3 && this.mate ? this.mateY : r.lookAt,
      wild = Math.random(),
      both = rnd(-0.12, 0.12),
      high = rnd(-0.07, 0.07);
    this.fixT = afraid > 0.35 ? rnd(0.12, 0.6) : love > 0.3 ? rnd(0.7, 2.6) : f.shut > 0.55 ? rnd(1.5, 5) : rnd(0.35, 2.4) * (1 - 0.4 * (r.alert || 0));
    let most = 0;
    for (let k = 0; k < 2; k++) {
      const i = EYEL + 3 * k;
      let a, b;
      if (afraid > 0.35 && wild < 0.35 + 0.5 * afraid) {
        // rolls back at what is behind it, the white shows in front
        a = -rnd(0.26, 0.46);
        b = rnd(0.04, 0.3);
      } else if (at == null && busy > 0.25 && wild < 0.62) {
        // at what the lips are doing: ahead and down
        a = rnd(0.2, 0.42);
        b = -rnd(0.12, 0.28);
      } else {
        if (at != null && wild < 0.86) {
          v1.set(Math.sin(at + both * 0.3), high, Math.cos(at + both * 0.3)).normalize();
        } else {
          // where that ear listens, along the horizon
          this.sight(k, 0.34 * this.ear[k] - 0.02 + (k ? -both : both), 0);
          v1.y = high;
          v1.normalize();
        }
        this.seen(k);
        // an eye turns no further than this: the other one sees what this one can't
        a = this.ea;
        b = this.eb;
      }
      a = clamp(a, -0.44, 0.44);
      b = clamp(b, -0.28, 0.31);
      this.sight(k, a, b);
      s[k * 3] = v1.x;
      s[k * 3 + 1] = v1.y;
      s[k * 3 + 2] = v1.z;
      const da = this.a[i + 1] - a,
        db = this.a[i] - b;
      s[6 + 2 * k] = da;
      s[7 + 2 * k] = db;
      most = Math.max(most, Math.abs(da) + Math.abs(db));
    }
    // a long jump is often hidden by a blink
    if (most > 0.3 && r.blink <= 0 && Math.random() < 0.22 && afraid < 0.5) {
      r.blink = 1;
      r.nextBlink = rnd(1.4, 6);
    }
  }
  // ahead about the axis that goes up through the skull, then up about the one along the face, then level about its own
  turnEye(k) {
    const S = k ? -1 : 1,
      q = this.q,
      o = (EYEL / 3 + k) * 4,
      ha = -0.5 * S * this.a[EYEL + 3 * k + 1],
      hb = 0.5 * S * this.a[EYEL + 3 * k],
      hc = -0.5 * S * this.cyc,
      sa = Math.sin(ha),
      ca = Math.cos(ha),
      sb = Math.sin(hb),
      cb = Math.cos(hb),
      sc = Math.sin(hc),
      cc = Math.cos(hc),
      ay = FACEZ * sa,
      az = -FACEY * sa,
      by = FACEY * sb,
      bz = FACEZ * sb,
      // the first two
      x = ay * bz - az * by,
      y = ca * by + ay * cb,
      z = ca * bz + az * cb,
      w = ca * cb - ay * by - az * bz,
      cx = S * SEE[0] * sc,
      cy = SEE[1] * sc,
      cz = SEE[2] * sc;
    q[o] = w * cx + x * cc + y * cz - z * cy;
    q[o + 1] = w * cy - x * cz + y * cc + z * cx;
    q[o + 2] = w * cz + x * cy - y * cx + z * cc;
    q[o + 3] = w * cc - x * cx - y * cy - z * cz;
  }
  // three angles become a rotation (y, then x, then z), and that hangs on whatever the joint hangs on
  hang() {
    const { a, q, d, j, up } = this,
      { P, Q, off } = this.r,
      fresh = !this.late;
    for (let i = 0; i < N; i++) {
      if (j[i] < 0) continue;
      const o = i * 4,
        e = i * 3;
      if (fresh && (e < EYEL || e >= EARL)) {
        const s1 = Math.sin(a[e] / 2),
          c1 = Math.cos(a[e] / 2),
          s2 = Math.sin(a[e + 1] / 2),
          c2 = Math.cos(a[e + 1] / 2),
          s3 = Math.sin(a[e + 2] / 2),
          c3 = Math.cos(a[e + 2] / 2);
        q[o] = s1 * c2 * c3 + c1 * s2 * s3;
        q[o + 1] = c1 * s2 * c3 - s1 * c2 * s3;
        q[o + 2] = c1 * c2 * s3 - s1 * s2 * c3;
        q[o + 3] = c1 * c2 * c3 + s1 * s2 * s3;
      }
      const B = Q[up[i]],
        A = P[up[i]],
        l = off[j[i]],
        bx = B.x,
        by = B.y,
        bz = B.z,
        bw = B.w,
        x = q[o],
        y = q[o + 1],
        z = q[o + 2],
        w = q[o + 3],
        px = l.x + d[e],
        py = l.y + d[e + 1],
        pz = l.z + d[e + 2],
        tx = 2 * (by * pz - bz * py),
        ty = 2 * (bz * px - bx * pz),
        tz = 2 * (bx * py - by * px);
      Q[j[i]].set(bw * x + bx * w + by * z - bz * y, bw * y - bx * z + by * w + bz * x, bw * z + bx * y - by * x + bz * w, bw * w - bx * x - by * y - bz * z);
      P[j[i]].set(A.x + px + bw * tx + by * tz - bz * ty, A.y + py + bw * ty + bz * tx - bx * tz, A.z + pz + bw * tz + bx * ty - by * tx);
    }
  }
  // the tongue comes out as far as the coat is away, no further: its end lies on the hair, and the last piece of it along the hair
  touch() {
    const r = this.r,
      c = this.coat,
      P = r.P,
      i = r.ix.tongue3,
      Q = r.Q[i],
      f = r.acts.f.tongue * c.k;
    c.k = 0;
    if (f < 0.05) {
      this.lean = 0;
      return;
    }
    v1.set(0, OUTY, OUTZ).applyQuaternion(Q);
    const press = Math.min(1, f * 1.6),
      side = v3.set(1, 0, 0).applyQuaternion(Q).cross(v1),
      into = v1.x * c.nx + v1.y * c.ny + v1.z * c.nz,
      turn = side.x * c.nx + side.y * c.ny + side.z * c.nz,
      all = Math.hypot(into, turn),
      mid = Math.atan2(turn, into) + this.curl; // counted from the tongue as it would be without the coat
    if (all * Math.cos(mid) < -FLAT) {
      // up or down, whichever is the shorter way, and the same all through one stroke
      const half = Math.acos(-FLAT / all),
        a = wrap(mid - half),
        b = wrap(mid + half);
      this.lean ||= Math.abs(a) < Math.abs(b) ? -1 : 1;
      this.curlTo = clamp(this.lean < 0 ? a : b, -0.9, 0.9) * press;
    }
    v1.multiplyScalar(this.long).add(P[i]);
    v2.set(0, OUTY, OUTZ).applyQuaternion(r.Q[r.ix.jaw]);
    const gap = (v1.x - c.x) * c.nx + (v1.y - c.y) * c.ny + (v1.z - c.z) * c.nz,
      way = v2.x * c.nx + v2.y * c.ny + v2.z * c.nz; // below nought: it comes out towards the coat
    this.gap = gap;
    if (way > -0.2) return;
    // the further out, the higher it is: twice is enough
    const out = this.X[OUT],
      lift = this.lift,
      full = Math.max(out, Math.min(0.19, this.gate)),
      up = v3.set(0, OUTZ, -OUTY).applyQuaternion(r.Q[r.ix.jaw]),
      slope = up.x * c.nx + up.y * c.ny + up.z * c.nz;
    let more = 0;
    for (let k = 0; k < 2; k++) {
      more = clamp((gap + (this.lift - lift) * slope) / -way, -out, full - out) * press;
      this.push(out + more);
    }
    this.gap = gap + more * way + (this.lift - lift) * slope;
    v2.multiplyScalar(more).addScaledVector(up, this.lift - lift);
    P[r.ix.tongue1].add(v2);
    P[r.ix.tongue2].add(v2);
    P[i].add(v2);
  }
  // called at the end of rig.apply(): tongue, throat and lips also move by a distance
  apply(bones) {
    const { j, d } = this,
      off = this.r.off;
    for (let k = 0; k < SHIFTED.length; k++) {
      const i = SHIFTED[k],
        n = j[i];
      if (n < 0) continue;
      const o = off[n];
      bones[n].position.set(o.x + d[i * 3], o.y + d[i * 3 + 1], o.z + d[i * 3 + 2]);
    }
    const n1 = this.r.ix.neck1;
    bones[n1].position.copy(off[n1]).add(this.r.acts.b.root);
  }
}
