// What an elk does on the spot when it isn't fighting: bugle, graze, drink, lie down, shake, scratch and the rest.
// start(name, opts) begins an act: do_<name> writes its cues (at so many seconds, once), on_<name> runs every tick.
// steer() may change where it wants to go, pose() lays the pose over the gait, settle() makes it exact (elk-body.js).
// f is what the act asks of the face (elk-face.js). x, y, z in opts are in the scale of the rig, like all of its own positions;
// { at: point } is a point of the world, and may be one that somebody else keeps moving.
// Timing and size of every movement are drawn anew each time, and nothing runs on a loop.
import { Vector3 as V3 } from 'three';
import { D, TAU, clamp, lerp, ss, tab, track, wrap } from './elk-math.js';
import { Body, Spring } from './elk-body.js';
import { Touch } from './elk-touch.js';
import { bugleTimes } from './voices.js';

export const BUG = {
  w: track([
    [0, 0],
    [0.42, 1],
    [4.05, 1],
    [4.75, 0],
  ]),
  neck: track([
    [0, 32],
    [0.36, 47],
    [0.75, 36],
    [1.3, 31.5],
    [2.4, 33],
    [2.75, 28],
    [4.1, 30],
  ]),
  head: track([
    [0, -26],
    [0.36, -6],
    [0.75, 13],
    [1.4, 18.5],
    [2.4, 15],
    [2.8, 5],
    [4.1, -4],
  ]),
  jaw: track([
    [0, 0],
    [0.4, 2],
    [0.58, 6.4],
    [1.2, 8],
    [2.2, 7.6],
    [2.52, 4.8],
    [2.62, 2.7],
  ]),
  air: track([
    [0, 0],
    [0.5, 1],
    [2.55, -1],
    [2.75, -0.4],
    [4.1, -0.9],
    [4.7, 0],
  ]),
};
export const BUGLE_START = 0.52,
  CHUCKLES = [2.78, 3.02, 3.25, 3.47, 3.68];
const HELD = 2.18, // how long the note of the plain call lasts, and when its last chuckle comes
  LAST = CHUCKLES[CHUCKLES.length - 1];

// how it goes over when it is killed lying down, in the terms of the falls in elk-fight.js
const OVER = {
  roll: track([
    [0, 0],
    [0.2, 2],
    [0.45, 17],
    [0.8, 62],
    [1.02, 87],
    [1.16, 85],
    [1.32, 88],
  ]),
  pitch: () => 0,
  k: () => 1,
  lat: track([
    [0, 0],
    [0.95, 0.2],
    [1.25, 0.24],
  ]),
  leg: [0, 0],
  thud: 0.96,
  stop: 3.4,
};

const rnd = (a, b) => a + (b - a) * Math.random(),
  coin = p => Math.random() < p;
const sway = (t, p) => Math.sin(t * 0.83 + p) * 0.5 + Math.sin(t * 1.37 + p * 2.3) * 0.3 + Math.sin(t * 2.71 + p * 0.7) * 0.2; // never repeats in sight
const SLOW = [0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.2, 1.4, 1.7, 2, 2.3]; // how fast each of the acts' noises is
const part = (u, a, z) => ss(a, a + 0.12, u) * (1 - ss(z - 0.22, z, u)); // in quickly, out a little slower
const hump = (t, a, b) => (t <= a || t >= b ? 0 : Math.sin((Math.PI * (t - a)) / (b - a)) ** 2);

// leg poses of an animal lying down, degrees in the frame of the trunk: upper bone, forearm or gaskin, cannon, pastern, hoof
const LIE = {
  tuck: [24, -76, 88, 124, 132], // foreleg folded under the brisket
  out: [-24, -84, -74, -58, -40], // foreleg stretched out in front
  half: [16, -95, 4, -6, 0], // on the way between the two: the knee low in front, the foot below it
  under: [-36, 12, -84, -62, -52], // hind leg on the side it lies on
  over: [-46, -6, -80, -58, -48], // hind leg on the upper side
};
// how fast it may keep walking while it does this; everything else stops when it is told to move
const WALKING = { dung: 0.8, buck: 0.5 };
const KICK = [
  [-34, 18, -26, -14, 0], // both hind legs drawn up under the belly
  [62, 40, 74, 92, 104], // and thrown out behind
];
const HANG = [0, 0, 0, 0]; // nothing of it lies on the ground, and it does not fold further than asked on the way
const BACK = [33, 14, 67, 74, 88]; // hind leg stretched out behind
const COMB = [-55, -99, -101, -78, -70], // hind leg up at the ear
  COMBLOW = [-68, -109, -99, -76, -68]; // and at the middle of the neck
// how steep the neck has to hang for the muzzle to be so far (m) above the ground under the trunk: a bank ahead is nearer
const LOWX = [0.14, 0.22, 0.33, 0.48, 0.63, 0.8, 0.95],
  LOWY = [-90, -70, -50, -30, -10, 10, 30],
  low = h => tab(LOWX, LOWY, h + 0.11);
// what is done in each part of grazing and drinking
const GRAZE = { seek: 'grazeseek', crop: 'grazecrop', tear: 'grazetear', look: 'grazelook' },
  DRINK = { down: 'drinkdown', suck: 'drinksuck', pause: 'drinkpause', up: 'drinkup' };
const BROW = new V3(0, 0.06, 0.13), // between the brow tines, in the frame of the skull
  CHEEKL = new V3(0.085, -0.09, 0.05), // behind the jaw
  CHEEKR = new V3(-0.085, -0.09, 0.05),
  NAPEL = new V3(-0.035, -0.09, -0.45), // on the neck, as seen from the head
  NAPER = new V3(0.035, -0.09, -0.45);
const p1 = new V3(),
  p2 = new V3();

// what the act under way asks of the face, 0..1 unless it says otherwise; all of it starts at nought on every tick
class Asks {
  constructor() {
    this.clear();
  }
  clear() {
    this.jaw = 0; // degrees open
    this.ear = this.earL = this.earR = 0; // -1 back .. 1 ahead, on top of where they are
    this.bel = 0; // breath in the belly
    this.gather = 0; // the lips feel for something
    this.curl = 0; // the upper lip rolls back
    this.tongue = 0; // out and up, to lick somebody
    this.lap = 0; // how far through the stroke that is, from below upwards
    this.lick = 0; // over its own nose
    this.yawn = 0;
    this.shut = 0; // lids
    this.tender = 0; // soft towards somebody: lids, ears, breath and nostrils
    this.sip = 0;
    this.sniff = 0;
    this.grass = 0; // hanging out of the mouth
    this.tail = this.wag = 0; // up, and flicking
    this.slap = 0; // ears thrown about by a shake
    this.jawY = 0; // degrees to the side
  }
}

export class Acts {
  constructor(rig) {
    this.r = rig;
    this.name = null; // the act under way
    this.b = new Body(rig);
    this.deep = this.b.belly / 0.579; // how far down the ground is for this trunk, next to the first one these numbers were found on
    this.o = {};
    this.cues = [];
    this.lead = 1; // side it leads with: 1 left, -1 right
    this.down = 0; // 0 on its feet, 1 on its knees, 2 lying
    this.seed = Math.random() * 100;
    this.f = new Asks();
    this.on = null; // what the act under way does on every tick
    this.wave = 0;
    this.dt = 1 / 60;
    this.noise = new Float64Array(SLOW.length); // what never holds still, slow ones first, -1..1
    this.m = { ph: 0, rate: 1.4, amt: 0, side: coin(0.5) ? 1 : -1, n: 0, off: 0 }; // the chewing
    this.gulp = 9; // seconds since the last swallow, and which way the lump travels
    this.gulpUp = false;
    this.bt = this.ch = 0; // how far into the call, and how hard it chuckles
    this.near = this.ring = null; // where it walks to by itself, and the small circle it treads
    this.splay = this.wide = this.shiver = this.sag = 0; // hooves set wide apart (wanted, now) and legs that shake
    this.hand = null; // what it does to the coat of another
    this.g = null; // grazing
    this.ga = 0;
    this.gw = 0;
    this.st = null; // where the hooves normally stand
    this.follow = this.weak = 0;
    this.follow_ = this.weak_ = false;
    this.hop = this.ph = this.bob = 0;
    this.weakT = 3;
    this.trip = 9;
    this.x = rig.pos.x;
    this.z = rig.pos.z;
  }
  // o = the kind of call, as the sound knows it: { k, tired, long, chuckles }. Without it, the plain one
  bugle(o) {
    const r = this.r;
    if (r.dead || r.mode || r.v > 3) return false;
    const { end, chuckles } = o ? bugleTimes(o) : { end: HELD, chuckles: CHUCKLES.map(c => c - BUGLE_START) };
    this.call = { ...o, end, chuckles };
    this.noteEnd = BUGLE_START + end;
    this.callEnd = Math.max(this.noteEnd + 0.35, ...chuckles.map(c => c + BUGLE_START));
    r.mode = 'bugle';
    r.t = 0;
    r.fired = 0;
    return true;
  }
  start(name, o = {}) {
    const r = this.r;
    if (name === 'pee') name = 'urinate';
    if (name === 'bugle') return this.bugle(o.long || o.tired ? o : undefined);
    if (r.dead || r.air || r.mode === 'jump') return false;
    // these two are ways of carrying itself, whatever else it does
    if (name === 'follow' || name === 'weak' || name === 'stagger') {
      this[name === 'follow' ? 'follow_' : 'weak_'] = true;
      if (name === 'stagger') this.weakT = 0;
      return true;
    }
    if (!this['do_' + name] || (r.mode && r.mode !== 'act')) return false;
    if (this.down && name !== 'rise' && name !== 'rest' && name !== 'sleep') {
      // first things first: up, then do it
      if (name === 'lie') return true;
      if (this.name !== 'rise') this.begin('rise', { quick: false });
      this.then = [name, o];
      return true;
    }
    if (!this.down && (name === 'rise' || name === 'rest' || name === 'sleep')) {
      if (name === 'rise') return false;
      name = 'lie';
    }
    this.then = null;
    this.begin(name, o);
    return true;
  }
  begin(name, o = {}) {
    const r = this.r,
      b = this.b,
      s = r.s;
    if (r.mode !== 'act' || this.name === 'graze') {
      // take the neck over from the gait where it is
      b.start('neck', s.neck, s.neck_v || 0);
      b.start('head', s.head, s.head_v || 0);
    }
    if (this.name && !this.down) {
      b.relax(0.5);
      b.free();
      this.stand();
    }
    if (b.lipW > 0.05) b.soft = 1;
    r.mode = 'act';
    r.t = 0;
    this.name = name;
    this.o = o;
    this.pt = o.x != null || o.at != null; // there is a point to go to
    this.cues.length = 0;
    this.near = this.ring = null;
    this.on = this['on_' + name] || null;
    this['do_' + name](o);
  }
  // cues of the act under way: at so many seconds, once
  cue(t, f) {
    this.cues.push([t, f]);
  }
  stop() {
    this.follow_ = this.weak_ = false;
    if (this.r.mode !== 'act') return;
    if (this.down) {
      if (this.name !== 'rise') this.begin('rise', {});
      return;
    }
    this.end();
  }
  end(T = 0.45) {
    const r = this.r,
      n = this.name;
    if (r.mode === 'act') r.mode = null;
    this.name = null;
    this.near = this.ring = null;
    this.cues.length = 0;
    this.b.relax(T);
    this.b.free();
    this.stand();
    if (n) r.emit('acted', { name: n });
  }
  // hooves back to where they normally stand; or each one further ahead or back (m)
  stand(lh = 0, lf = 0, rh = 0, rf = 0) {
    const L = this.r.legs;
    this.st ||= L.map(l => l.st);
    L[0].st = this.st[0] + lh;
    L[1].st = this.st[1] + lf;
    L[2].st = this.st[2] + rh;
    L[3].st = this.st[3] + rf;
  }
  swallow(up = false) {
    this.gulp = 0;
    this.gulpUp = up;
    this.m.n = 0;
    if (!up) this.r.emit('swallow');
  }
  chew(dt, amt, rate) {
    const m = this.m;
    m.amt = amt;
    if (amt <= 0) return;
    m.ph += m.rate * dt;
    if (m.ph >= 1) {
      m.ph -= 1;
      m.n++;
      m.rate = rate * rnd(0.9, 1.1);
      m.off = rnd(-0.15, 0.15);
      if (coin(0.06)) m.side = -m.side;
      this.r.emit('chew', { k: amt });
    }
  }
  // a point given in opts may move; read it where it is now
  spot(o, out) {
    const h = this.r.P[this.r.ix.head],
      a = o.at,
      k = a ? 1 / (this.r.scale || 1) : 1;
    if (a) o = a;
    return out.set(o.x != null ? o.x * k : h.x, o.y != null ? o.y * k : h.y, o.z != null ? o.z * k : h.z);
  }
  // yaw and pitch from the base of the neck to a point, seen from the body, degrees
  aim(p) {
    const r = this.r,
      n = r.P[r.ix.neck1],
      x = p.x - n.x,
      z = p.z - n.z;
    this.ay = wrap(Math.atan2(x, z) - r.yaw) / D;
    this.ap = Math.atan2(p.y - n.y, Math.hypot(x, z)) / D;
  }

  // ================================================================ every tick
  steer(c, dt, inp) {
    const r = this.r;
    if (r.mode === 'bugle') {
      c.want = Math.min(c.want, 1.25);
      if (r.t > this.callEnd + 1.07) r.mode = null;
    }
    const go = inp.dir != null && inp.speed > 0.05;
    if (r.dead) {
      if (this.name) this.drop();
      return;
    }
    if (this.name && r.mode !== 'act') {
      // knocked, locked or attacking in the middle of it
      if (this.down) this.begin('rise', { scramble: true });
      else {
        this.name = null;
        this.near = this.ring = null;
        this.cues.length = 0;
        this.b.relax(0.3);
        this.b.free();
        this.stand();
      }
    }
    if (r.mode === 'act') {
      if (this.down) {
        c.want = 0;
        c.dir = null;
        c.face = null;
        if (go && this.name !== 'rise') this.begin('rise', { quick: true });
        else if (go && this.name === 'rise' && !this.o.quick && !this.o.scramble && r.t < 0.3) this.begin('rise', { quick: true });
      } else if (go) {
        const k = WALKING[this.name];
        if (!k || (inp.speed > 2.6 && this.name !== 'buck')) this.end(0.35);
        else c.want = Math.min(c.want, k);
      } else if (this.ring) this.circle(c);
      else if (this.near) this.approach(c);
      else c.want = 0;
    } else c.face = null;
    // grazing moves on a step at a time
    if (this.g && this.gw > 0.6 && this.g.step > 0 && !go && (r.mode === 'act' || !r.mode)) {
      this.g.step -= dt;
      c.want = 0.36;
      c.dir = r.yaw + this.g.turn;
    }
    if (this.trip < 0.5 && !this.down) r.u += this.tripS * 2.2 * dt;
  }
  // turn to a point and walk until it is so far away
  approach(c) {
    const r = this.r,
      N = this.near,
      dx = N.x - r.pos.x,
      dz = N.z - r.pos.z,
      a = Math.atan2(dx, dz) + (N.yaw || 0),
      e = Math.abs(wrap(a - r.yaw)),
      d = Math.hypot(dx, dz) - N.d;
    N.ok = e < (N.ok ? 0.16 : 0.07) && Math.abs(d) < (N.ok ? 0.09 : 0.045);
    N.t = (N.t || 0) + 1 / 60;
    if (N.t > 5) N.ok = true;
    c.want = 0;
    if (N.ok) return;
    c.dir = a;
    if (e < 0.4) c.want = clamp(d * 2.2, -0.55, N.v || 0.9);
  }
  pose(po, dt) {
    const r = this.r,
      b = this.b;
    this.dt = dt;
    this.wave = r.time * 27;
    if (r.mode === 'act' || r.graze || this.gw) this.stir();
    if ((r.pos.x - this.x) ** 2 + (r.pos.z - this.z) ** 2 > 2.2) this.reset();
    this.x = r.pos.x;
    this.z = r.pos.z;
    this.f.clear();
    this.m.amt = 0;
    this.gulp += dt;
    if (r.mode === 'bugle') this.bugling(po, r.t);
    if (r.mode === 'act') this.play(dt);
    this.carry(po, dt);
    this.grazing(po, dt);
    this.hand?.pose(po, dt);
    b.tick(dt);
    if (r.dead) this.fallen(po);
    else b.pose(po);
    const f = this.f;
    if (r.mode === 'act') {
      if (this.name !== 'graze') {
        po.neck = b.c.neck.v;
        po.head = b.c.head.v;
        po.nw = 26;
        po.aw = 1;
      }
      po.jaw += f.jaw;
      po.ear += f.ear;
    }
    po.bel += f.bel;
  }
  stir() {
    const n = this.noise,
      t = this.r.time;
    for (let i = 0; i < n.length; i++) {
      const u = t * SLOW[i],
        p = this.seed + i * 2.3;
      n[i] = Math.sin(u * 0.83 + p) * 0.5 + Math.sin(u * 1.37 + p * 2.3) * 0.3 + Math.sin(u * 2.71 + p * 0.7) * 0.2;
    }
  }
  play(dt) {
    const r = this.r,
      cues = this.cues,
      name = this.name;
    for (let i = 0; i < cues.length; i++) {
      const q = cues[i],
        f = q[1];
      if (f && r.t >= q[0]) {
        q[1] = null;
        f();
        if (r.mode !== 'act' || this.name !== name) return; // that cue began something else
      }
    }
    this.on?.(dt, r.t);
  }
  // the rig has placed the trunk and is about to solve the legs
  trunk(dt) {
    this.b.trunk(dt);
  }
  settle(dt) {
    this.hand?.solve(dt);
    this.b.settle(dt);
  }
  // this one's muzzle on another one's coat, for as long as it is asked for on every tick. me, who = the records of the two ({ e, s }),
  // at = a point in the world near the coat, part = 'lips' | 'tongue' | 'cheek' | 'chin', k = how firmly 0..1.
  // Returns the point its nose has to go to, for whoever steers the neck
  touch(me, who, at, part, k) {
    return (this.hand ??= new Touch(this)).ask(me, who, at, part, k);
  }
  reset() {
    this.b.reset();
    this.name = null;
    this.near = this.ring = null;
    this.then = null;
    this.cues.length = 0;
    this.down = 0;
    this.ga = this.gw = 0;
    this.g = null;
    this.follow_ = this.weak_ = false;
    this.fell = 0;
    if (this.st) this.stand();
    if (this.r.mode === 'act') this.r.mode = null;
  }
  // what kind of call it has in it right now
  voice() {
    const E = this.r.s.pant || 0;
    if (E > 0.55 || (this.r.vigor ?? 1) < 0.4) return { k: 0.8, tired: 1, long: 0.82, chuckles: 3 };
    const u = Math.random();
    return u < 0.2 ? { k: 0.4, long: 0.62, chuckles: 1 } : u < 0.42 ? { k: 1, long: 1.32, chuckles: 7 } : undefined;
  }
  bugling(po, time) {
    const r = this.r,
      S = BUGLE_START,
      E = this.noteEnd,
      Z = this.callEnd;
    // a longer or shorter call is the plain one, stretched where the note is held and where it chuckles
    const t =
        time < S ? time : time < E ? S + ((time - S) * HELD) / (E - S) : time < Z ? S + HELD + ((time - E) * (LAST - S - HELD)) / (Z - E) : LAST + time - Z,
      w = BUG.w(t);
    let b = 0;
    for (let i = 0; i < this.call.chuckles.length; i++) b += Math.exp(-(((time - S - this.call.chuckles[i] - 0.05) / 0.062) ** 2));
    this.bt = t;
    this.ch = b;
    po.neck = lerp(po.neck, BUG.neck(t) - b * 4.5 + Math.sin(t * 34) * 0.35 * ss(0.7, 0.9, t) * ss(2.5, 2.2, t), w);
    po.head = lerp(po.head, BUG.head(t) + b * 6, w);
    po.jaw = (BUG.jaw(t) + b * 5) * w;
    po.bel = BUG.air(t) - b * 0.5;
    po.ear = -0.75 * w;
    po.y -= 0.012 * w * po.bel;
    if (r.fired < 1 && time >= S) {
      r.fired = 1;
      r.emit('bugle', this.call);
    }
    po.nw = 9;
  }
  // ---- killed while lying or kneeling: it does not stand up first in order to fall over
  drop() {
    const b = this.b,
      r = this.r,
      roll = b.val('roll');
    this.fell = b.low > 0.25 ? 1 : 0;
    if (this.fell) {
      r.fight.fall = OVER;
      if (Math.abs(roll) > 0.5) r.fall = Math.sign(roll);
    }
    for (const g of b.legs) {
      const folded = g.kind === 'pose' || g.kind === 'knee' || g.w > 0.3;
      g.kind = null;
      g.u = 1;
      g.w = 0;
      g.drop();
      g.L.hold = null;
      // a folded leg is dead weight from the pose it is in
      if (folded && r.fight.loose) r.fight.loose(g.L).k = 1;
    }
    this.name = null;
    this.near = null;
    this.cues.length = 0;
    this.down = 0;
    for (const k of ['pitch', 'roll', 'dx', 'lat', 'tuck', 'twist', 'bend', 'cpitch', 'croll', 'lookY', 'lookR']) b.go(k, 0, 0.8);
    this.stand();
  }
  fallen(po) {
    const b = this.b,
      y = b.val('y'),
      k = ss(0, 0.6, this.r.t);
    if (this.fell) {
      po.yAbs = lerp(y, po.yAbs, k);
      po.neck = lerp(b.val('neck'), po.neck, k);
      po.head = lerp(b.val('head'), po.head, k);
    } else if (y) po.y += y * (1 - k);
    po.pitch += b.val('pitch') * D;
    po.roll += b.val('roll') * D;
    po.dx += b.val('dx');
    po.lat += b.val('lat');
    po.lookY += b.val('lookY');
    po.lookR += b.val('lookR');
  }
  // ---- how it carries itself: a calf at its mother's side, a badly hurt or spent animal
  // hooves further apart than they belong; it goes away while it learns to walk
  straddle(dt) {
    if (this.name !== 'newborn') this.splay = Math.max(0, this.splay - dt / 60);
    this.wide += (this.splay - this.wide) * (1 - Math.exp(-3 * dt));
    if (!this.splay && this.wide < 0.004) this.wide = 0;
    for (const L of this.r.legs) {
      L.nx0 ??= L.n.x;
      L.n.x = L.nx0 * (1 + this.wide);
    }
  }
  carry(po, dt) {
    const r = this.r;
    if (this.splay || this.wide) this.straddle(dt);
    if (this.shiver > 0.01) {
      // legs that shake under the weight
      if (this.name !== 'newborn') this.shiver *= Math.exp(-0.5 * dt);
      const k = this.shiver,
        t = r.time;
      po.lat += k * (0.006 * Math.sin(t * 43) + 0.01 * Math.sin(t * 7.3) * Math.sin(t * 2.9));
      po.roll += k * D * (0.6 * Math.sin(t * 39 + 1) + 1.4 * Math.sin(t * 3.7));
      this.sag += ((this.down ? 0 : 1) - this.sag) * (1 - Math.exp(-6 * dt));
      po.y -= k * this.sag * (0.012 + 0.004 * Math.sin(t * 51));
    }
    this.follow += ((this.follow_ ? 1 : 0) - this.follow) * (1 - Math.exp(-3 * dt));
    if (this.follow > 0.01) {
      const k = (this.bob += (this.follow * clamp(r.v / 1.2, 0, 1) * (1 - po.R) - this.bob) * (1 - Math.exp(-6 * dt)));
      // the stride starts afresh when the gait changes; the bounce does not
      const d = (((r.phase - this.ph) % 1) + 1) % 1;
      if (d < 3.5 * dt) this.hop += d;
      this.ph = r.phase;
      po.y += 0.011 * k * (1 - Math.cos(this.hop * TAU * 2));
      po.neck += 9 * this.follow + 4 * k * Math.sin(this.hop * TAU * 2);
      po.head += 5 * this.follow;
      po.ear += 0.35 * this.follow;
      this.f.tail += 0.35 * k;
      this.f.wag += 0.3 * k;
    }
    const spent = ss(0.3, 0.05, r.vigor ?? 1),
      w = r.dead || this.down ? 0 : Math.max(this.weak_ ? 1 : 0, spent * 0.8);
    this.weak += (w - this.weak) * (1 - Math.exp(-1.5 * dt));
    this.trip += dt;
    if (this.weak < 0.01) return;
    const k = this.weak * (r.mode === 'attack' || r.mode === 'lock' ? 0.25 : 1),
      t = r.time;
    po.neck = lerp(po.neck, po.neck - 17, k);
    po.head = lerp(po.head, po.head - 9, k);
    po.neck += 2.5 * k * sway(t * 1.2, this.seed);
    po.lat += 0.02 * k * sway(t * 0.9, this.seed + 7);
    po.roll += 1.6 * D * k * sway(t * 0.8, this.seed + 2);
    po.y -= 0.016 * k;
    po.ear -= 0.35 * k;
    this.f.shut = Math.max(this.f.shut, 0.32 * k);
    // now and then a leg gives a little and it catches itself
    this.weakT -= dt;
    if (this.weakT < 0) {
      this.weakT = rnd(2.2, 6.5);
      if (this.weak > 0.4 && !r.air && !r.mode) {
        this.trip = 0;
        this.tripS = coin(0.5) ? 1 : -1;
        r.emit('stagger');
      }
    }
    if (this.trip < 1.1) {
      const a = hump(this.trip, 0, 0.95) * k;
      po.y -= 0.05 * a;
      po.roll += 4.5 * D * this.tripS * a;
      po.pitch -= 2 * D * a;
      po.neck -= 9 * a;
    }
  }

  // ================================================================ eating and drinking
  // Grazing runs by weight: r.graze (the herd sets it) or the act of the same name. Neck down with one foreleg ahead, short bites
  // that end in a jerk of the head, a few chews on the way to the next tuft, a step now and then, and the head up to look about.
  do_graze() {
    this.newGraze();
  }
  newGraze() {
    this.g ||= {
      k: 'seek',
      t: 0,
      T: 0.4,
      n: 0,
      bites: 0,
      step: 0,
      turn: 0,
      yaw: 0.1,
      from: 0.1,
      to: 0.1,
      sw: 20,
      h: 0.12,
      h0: 0.12,
      jy: 0.1,
      jr: 0.1,
      jp: 0.1,
      ju: 0.07,
      up: new Spring(), // 1: the head is up, to look about
      side: new Spring(), // where it points meanwhile, degrees
      lead: coin(0.5) ? 1 : -1,
      sink: 0.001,
      grass: 0.001,
      ly: 0.1,
      ln: 28,
      lt: 1.8,
      dn: 0.001,
      gy: 0.001,
      chew: 0.1, // what it is doing right now, 0..1
      gather: 0.1,
      jerk: 0.1,
      new: true,
    };
    const g = this.g;
    g.k = 'seek';
    g.t = 0;
    g.T = 0.5;
    g.bites = (3 + Math.random() * 6) | 0;
    g.n = 0;
    return g;
  }
  grazing(po, dt) {
    const n = this.noise;
    const r = this.r,
      b = this.b,
      act = r.mode === 'act' && this.name === 'graze';
    this.ga = clamp(this.ga + (act ? dt / 1.1 : -dt / 0.5), 0, 1);
    const w = (this.gw = r.mode && !act ? 0 : Math.max(r.graze, ss(0, 1, this.ga)));
    if (w < 0.01) {
      if (this.g) {
        this.g = null;
        if (r.mode !== 'act') {
          b.go('y', 0, 0.4);
          b.go('pitch', 0, 0.4);
          b.go('dx', 0, 0.4);
          b.go('line', 0, 0.4);
          this.stand();
        }
      }
      return;
    }
    const g = this.g || this.newGraze();
    g.t += dt;
    g.chew = g.gather = g.jerk = 0;
    this[GRAZE[g.k]](g, g.t / g.T, dt);
    if (g.k !== 'look' && g.grass > 0 && this.m.n > g.sw) {
      g.sw = rnd(14, 40);
      this.swallow();
    }
    // the head leaves the grass to look about, and goes back to it
    const look = g.k === 'look';
    g.up.follow(look ? 1 : 0, look ? 4.2 : 3.4, dt);
    g.dn = w * (1 - ss(0.05, 0.75, g.up.x));
    // if the lips do not get there the forehand comes down further
    if (g.dn > 0.9 && g.k !== 'tear') g.sink = clamp(g.sink + clamp(b.shortY - 0.008, -0.02, 0.1) * 2.4 * dt, 0, 0.16);
    this.grazeNeck(po, g, w);
    this.grazeTrunk(g, w);
    this.chew(dt, g.chew * w, look ? 1.35 : 1.6);
    const f = this.f,
      t = r.time;
    f.gather = Math.max(f.gather, g.gather * w);
    f.grass = Math.max(f.grass, g.grass * w);
    if (!act) po.jaw += f.jaw * w;
    // ears keep watch while the eyes are in the grass
    f.earL += 0.35 * w * n[5];
    f.earR += 0.35 * w * n[4];
  }
  // the muzzle travels to the next tuft, chewing what it has
  grazeseek(g, u) {
    g.yaw = lerp(g.from, g.to, ss(0, 1, u));
    g.h = lerp(g.h0, 0.055, ss(0.2, 1, u));
    g.chew = g.grass > 0.15 ? 0.8 : 0;
    g.gather = 0.35 * ss(0.5, 1, u);
    if (u >= 1 && this.gw > 0.75) this.graze_('crop', rnd(0.3, 0.52));
  }
  // lips sort and draw the blades in, the jaw closes on them
  grazecrop(g, u, dt) {
    const T = this.b.lipT;
    g.gather = Math.sin(Math.PI * Math.min(1, u * 1.1)) ** 0.6;
    g.h = lerp(g.h, 0.028, 1 - Math.exp(-14 * dt));
    this.f.jaw += 9 * hump(u, 0.05, 0.8);
    if (u < 1) return;
    this.graze_('tear', rnd(0.3, 0.42));
    const side = coin(0.35);
    g.jy = side ? rnd(5, 9) * (coin(0.5) ? 1 : -1) : rnd(-3, 3);
    g.jr = -g.jy * rnd(0.3, 0.9);
    g.jp = side ? rnd(2, 5) : rnd(7, 13);
    g.ju = rnd(0.05, 0.1);
    this.r.emit('bite', { x: T.x, y: T.y, z: T.z, k: rnd(0.6, 1) });
    g.n++;
    g.grass = 1;
  }
  // a short jerk, up or to the side: quick away, slower back
  grazetear(g, u) {
    g.jerk = u < 0.32 ? ss(0, 0.32, u) : 1 - ss(0.32, 1, u);
    g.h = 0.03 + g.ju * ss(0, 0.4, u);
    g.chew = u > 0.6 ? 0.7 : 0;
    if (u < 1) return;
    if (g.n < g.bites) return this.graze_('seek', rnd(0.28, 0.75));
    if (coin(0.36)) this.graze_('look', rnd(2.8, 6.5));
    else {
      this.moveOn(g, 0.25);
      this.graze_('seek', rnd(0.9, 1.3));
    }
    g.n = 0;
    g.bites = (3 + Math.random() * 7) | 0;
    g.ly = coin(0.6) ? rnd(-45, 45) : rnd(-12, 12);
    g.ln = rnd(12, 38);
  }
  grazelook(g, u, dt) {
    g.chew = g.t > 0.5 && g.t < g.T - 0.7 ? 1 : 0;
    if (g.t > g.T - 0.65 && g.grass > 0) {
      g.grass = 0;
      this.swallow();
    }
    if (g.t < g.T - 0.8 && g.t > 0.8) g.grass = Math.max(0.3, g.grass - dt * 0.12);
    if (g.t > g.lt) {
      g.lt = g.t + rnd(0.9, 2.4);
      g.ly = clamp(g.ly + rnd(-32, 32), -60, 60);
      g.ln = clamp(g.ln + rnd(-7, 7), 8, 42);
    }
    if (u < 1) return;
    g.lt = 1.8;
    if (coin(0.45)) this.moveOn(g, 0.4);
    this.graze_('seek', rnd(0.8, 1.2));
  }
  // a step or two to where the grass is better
  moveOn(g, turn) {
    g.step = rnd(0.5, 1.2);
    g.turn = rnd(-turn, turn);
    g.lead = -g.lead;
  }
  grazeNeck(po, g, w) {
    const n = this.noise;
    const r = this.r,
      b = this.b,
      t = r.time,
      dt = this.dt,
      up = g.up.x;
    b.over();
    const gy = r.ground(b.hx, b.hz);
    g.gy = g.new ? gy - r.pos.y : lerp(g.gy, gy - r.pos.y, 1 - Math.exp(-5 * dt));
    g.new = false;
    po.neck = lerp(po.neck, lerp(low(g.gy) + 2.5 * n[6], g.ln, up), w);
    po.head = lerp(po.head, lerp(-70 + 3 * n[9] + g.jp * g.jerk - 4 * g.gather, -24 + 3 * n[5], up), w);
    po.nw = lerp(5, 17, ss(0.8, 1, w) * (g.k === 'look' || up > 0.1 ? 0.35 : 1));
    if (up < 0.3 || r.lookAt == null) po.aw = Math.max(po.aw, w);
    po.lookY += g.side.follow(lerp(g.yaw + g.jy * g.jerk, r.lookAt == null ? g.ly : 0, up) * w, g.k === 'tear' ? 22 : 6, dt);
    po.lookR += g.jr * g.jerk * w * (1 - up);
    b.reach(b.hx, gy + g.h * (1 + 0.5 * g.gather * Math.sin(t * 17)), b.hz, g.dn * ss(0.75, 1, w), 0, 1, 0);
  }
  grazeTrunk(g, w) {
    const b = this.b;
    // the shoulders sink between the forelegs, one ahead and one back, and the neck goes straight down and ahead from there
    b.c.y.aim(-(0.07 + g.sink * 0.5) * g.dn, 5);
    b.c.pitch.aim(-(12 + g.sink * 48) * g.dn, 5);
    b.c.dx.aim((0.03 + g.sink * 0.3) * g.dn, 5);
    b.c.line.aim(0.3 * g.dn, 6);
    const wide = g.lead * 0.2 * (1 + g.sink * 2.5);
    if (w > 0.5) this.stand(-0.02, wide + 0.03, 0.02, 0.03 - wide);
  }
  graze_(k, T) {
    const g = this.g;
    if (k === 'seek') {
      g.from = g.yaw;
      g.h0 = g.h;
      g.to = clamp(g.yaw + rnd(-13, 13) - g.yaw * 0.15, -26, 26);
    }
    g.k = k;
    g.t = 0;
    g.T = T;
  }

  // Leaves from a branch: neck up, the lips feel for them, the teeth close, a tug, and it chews.
  do_browse(o) {
    const S = (this.q = { k: 'feel', t: 0, T: 0.7, y: o.y ?? this.r.pos.y + rnd(1.75, 1.95), tug: 0, dy: 0, dx: 0, n: 0 });
    S.end = o.time ?? 1e9;
  }
  on_browse(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      o = this.o,
      r = this.r;
    S.t += dt;
    const u = S.t / S.T;
    let up = 0;
    if (S.k === 'feel') {
      f.gather = 0.5 + 0.5 * Math.sin(t * 9) ** 2;
      f.jaw += 6 * hump(u, 0.5, 1.1);
      if (u >= 1) {
        Object.assign(S, { k: 'tug', t: 0, T: rnd(0.35, 0.5), tug: rnd(7, 13), side: rnd(-1, 1) });
        r.emit('bite', { x: b.lipT.x, y: b.lipT.y, z: b.lipT.z, k: 0.8, leaf: true });
      }
    } else if (S.k === 'tug') {
      up = u < 0.4 ? ss(0, 0.4, u) : 1 - ss(0.4, 1, u);
      if (u >= 1) Object.assign(S, { k: 'chew', t: 0, T: rnd(2.2, 4.2), n: S.n + 1 });
    } else {
      this.chew(dt, 1, 1.5);
      f.grass = 1 - 0.7 * u;
      if (u >= 1) {
        if (S.n % 2 === 0 || coin(0.4)) this.swallow();
        if (t > S.end) return this.end();
        Object.assign(S, { k: 'feel', t: 0, T: rnd(0.5, 1), dy: rnd(-0.1, 0.12), dx: rnd(-10, 10) });
      }
    }
    const h = r.P[r.ix.head],
      far = S.k === 'chew' ? 0.5 : 0;
    b.c.neck.aim(50 - 16 * far + 3 * n[6] - S.tug * 0.6 * up, 7);
    b.c.head.aim(4 - 20 * far - S.tug * up + 2 * n[8], 9);
    let ly = S.dx + 6 * n[5];
    if (this.pt) {
      this.aim(this.spot(o, p1));
      ly = clamp(this.ay, -70, 70);
      b.reach(p1.x, p1.y + S.dy, p1.z, S.k === 'chew' ? 0 : 0.9 * ss(0.4, 1, t));
    } else b.reach(h.x, S.y + S.dy, h.z, S.k === 'chew' ? 0 : ss(0.4, 1, t), 0, 1, 0);
    b.c.lookY.aim(ly + (S.side || 0) * 8 * up, 7);
    b.c.lookR.aim(7 * n[3] + (S.side || 0) * 10 * up, 7);
    f.earL += 0.3;
    f.earR += 0.15;
  }

  // Lips just touching the water, drawing it in; every swallow runs up the neck and the ears move with it. The head comes up,
  // water drips from the chin, it looks round and goes back for more.
  do_drink(o) {
    const h = this.r.pos;
    this.q = {
      k: 'down',
      t: 0,
      T: rnd(1.0, 1.3),
      n: 0,
      sips: 0,
      up: new Spring(),
      sink: 0.001,
      drip: 0.001,
      dt: 0.001,
      d: 0,
      ly: 0.1,
      lt: 1.7,
      lead: coin(0.5) ? 1 : -1,
      end: o.time ?? 1e9,
      y: o.y ?? h.y + (this.r.wade || 0),
      wy: NaN,
      touch: 0.1,
    };
  }
  on_drink(dt) {
    const S = this.q,
      b = this.b,
      o = this.o,
      r = this.r;
    S.t += dt;
    b.over();
    // never into the bank
    const y = Math.max(this.pt && o.at?.y != null ? this.spot(o, p1).y : (o.y ?? S.y), r.ground(b.hx, b.hz) + 0.022);
    S.wy = S.wy === S.wy ? lerp(S.wy, y, 1 - Math.exp(-5 * dt)) : y;
    this[DRINK[S.k]](S, S.t / S.T, y);
    if (this.q !== S || this.name !== 'drink') return;
    if (S.k === 'up' || S.k === 'pause') this.dripping(S, dt);
    S.up.follow(S.k === 'up' ? 1 : 0, 3.6, dt);
    const dn = ss(0, 0.9, r.t) * (1 - ss(0.05, 0.7, S.up.x));
    if (dn > 0.9) S.sink = clamp(S.sink + clamp(b.shortY - 0.006, -0.02, 0.1) * 2.6 * dt, 0, 0.2);
    b.reach(b.hx, y + S.touch, b.hz, dn, 0, 1, 0);
    this.drinkPose(S, dn);
  }
  drinkPose(S, dn) {
    const n = this.noise;
    const b = this.b,
      f = this.f,
      t = this.r.t,
      up = S.up.x,
      gu = hump(this.gulp, 0, 0.5);
    b.c.neck.aim(lerp(low(S.wy - this.r.pos.y + 0.03) + 1.5 * n[6] + 2 * gu, 24 + 3 * n[5], up), 5.5);
    b.c.head.aim(lerp(-60 + 2 * gu, -26, up), 6);
    b.c.lookY.aim(lerp(5 * n[0], S.ly, up), 4);
    b.c.y.aim(-(0.065 + S.sink * 0.5) * dn, 5);
    b.c.pitch.aim(-(10 + S.sink * 45) * dn, 5);
    b.c.line.aim(0.3 * dn, 6);
    b.c.dx.aim((0.03 + S.sink * 0.35) * dn, 5);
    const wide = 1 + S.sink * 3;
    this.stand(0, (0.05 + 0.13 * S.lead) * wide, 0, (0.05 - 0.13 * S.lead) * wide);
    // back a little with every swallow, forward again
    const e = -0.5 * hump(this.gulp, 0.02, 0.36);
    f.earL += e + 0.25 + 0.3 * up * n[7];
    f.earR += e + 0.1 + 0.3 * up * n[4];
  }
  drink_(S, k, T, sips = 0) {
    S.k = k;
    S.t = 0;
    S.T = T;
    S.sips = sips;
    S.n = 0;
  }
  drinkdown(S, u) {
    S.touch = lerp(0.1, 0.02, ss(0.5, 1, u));
    this.f.sniff = 0.8 * ss(0.6, 0.9, u);
    if (u >= 1) this.drink_(S, 'suck', rnd(0.85, 1.15), (6 + Math.random() * 9) | 0);
  }
  // draw, close, swallow
  drinksuck(S, u, y) {
    const T = this.b.lipT;
    this.f.sip = hump(u, 0, 0.72);
    S.touch = -0.014 + 0.012 * hump(u, 0.6, 1);
    if (!S.d && u > 0.08) {
      S.d = 1;
      this.r.emit('sip', { x: T.x, y, z: T.z });
    }
    if (u < 1) return;
    S.d = 0;
    this.swallow();
    S.t = 0;
    S.T = rnd(0.8, 1.2);
    if (++S.n < S.sips) return;
    const long = this.r.t > S.end || coin(0.55);
    this.drink_(S, long ? 'up' : 'pause', long ? rnd(3, 6) : rnd(0.9, 1.6));
    S.drip = 1;
    S.ly = rnd(-40, 40);
  }
  drinkpause(S, u) {
    S.touch = 0.09 * hump(u, 0, 1) + 0.01;
    this.f.lick = hump(u, 0.35, 0.8);
    if (u >= 1) this.drink_(S, 'suck', rnd(0.85, 1.15), (4 + Math.random() * 7) | 0);
  }
  drinkup(S, u) {
    S.touch = -0.012;
    this.f.lick = hump(S.t, 0.9, 1.5) + hump(S.t, 1.7, 2.3) * 0.7;
    if (S.t > S.lt) {
      S.lt = S.t + rnd(1, 2.2);
      S.ly = clamp(S.ly + rnd(-35, 35), -60, 60);
    }
    if (u < 1) return;
    S.lt = 1.7;
    if (this.r.t > S.end) this.end(0.6);
    else this.drink_(S, 'down', rnd(0.9, 1.3));
  }
  // water runs off the chin, thick at first, then drop by drop
  dripping(S, dt) {
    S.drip = Math.max(0, S.drip - dt / 3.5);
    S.dt -= dt;
    if (S.dt > 0 || S.drip < 0.03) return;
    S.dt = rnd(0.05, 0.12) / (S.drip + 0.15);
    this.b.muzzle(p1, true);
    this.r.emit('drip', { x: p1.x, y: p1.y, z: p1.z });
  }

  // ================================================================ lying down, resting, getting up
  // First it makes its bed: nose down, round in a small circle, a few strokes of a hoof.
  bed(o) {
    this.on = this.making;
    const b = this.b,
      d = coin(0.5) ? 1 : -1;
    this.ring = { left: rnd(1.5, 3.6), d, yaw: this.r.yaw };
    b.go('neck', rnd(-34, -24), 1);
    b.go('head', rnd(-66, -56), 1);
    b.go('lookY', 14 * d, 1);
    this.q = { n: 2 + ((Math.random() * 2) | 0), sd: d, u: 2, H: null, T: 0.7, c: 0 };
  }
  making(dt) {
    const S = this.q,
      R = this.ring,
      b = this.b,
      f = this.f;
    f.sniff = 0.8;
    if (R) {
      b.c.head.aim(-61 + 5 * this.noise[3], 6);
      if (R.left > 0 || this.r.v > 0.05 || !this.planted()) return;
      this.ring = null;
      b.go('neck', rnd(-12, 0), 0.6);
      b.go('lat', -0.035 * S.sd, 0.4);
      b.go('lookY', 9 * S.sd, 0.5);
      this.cue(this.r.t + 0.3, () => this.pawing(S));
    } else if (S.H && !this.paw_(dt, S)) this.cue(this.r.t + 0.35, () => this.begin('lie', { ...this.o, made: true }));
  }
  // all four hooves are down
  planted() {
    const L = this.r.legs;
    for (let i = 0; i < 4; i++) if (L[i].swing > 0) return false;
    return true;
  }
  circle(c) {
    const R = this.ring,
      r = this.r;
    R.left -= Math.abs(wrap(r.yaw - R.yaw));
    R.yaw = r.yaw;
    c.want = 0;
    if (R.left <= 0) return;
    c.want = 0.42;
    c.dir = r.yaw + 0.85 * R.d;
  }
  // Nose to the ground, one knee, the other knee, weight back, hindquarters down onto one haunch, legs sorted out, a sigh.
  do_lie(o) {
    if (!o.quick && !o.made && (o.bed ?? coin(0.8))) return this.bed(o);
    const r = this.r,
      b = this.b,
      k = rnd(0.9, 1.12), // this time a little slower or faster
      side = (this.lead = o.side || (coin(0.5) ? 1 : -1)), // the haunch it comes to lie on
      A = b.legs[side > 0 ? 3 : 1], // the first knee down is on the other side
      B = b.legs[side > 0 ? 1 : 3],
      HU = b.legs[side > 0 ? 0 : 2],
      HO = b.legs[side > 0 ? 2 : 0],
      sn = o.quick ? 0.2 : o.made ? rnd(0.45, 0.9) : rnd(1.1, 2.3);
    let t = 0;
    if (!o.quick) {
      this.cue(0, () => {
        b.go('neck', rnd(-44, -34), 0.9);
        b.go('head', rnd(-68, -58), 0.9);
        b.go('lookY', rnd(8, 18) * side, 0.8);
        b.go('dx', -0.03, 0.7);
      });
      this.cue(sn * 0.5, () => b.go('lookY', rnd(-16, -4) * side, 0.6));
    }
    t = sn;
    // weight onto the other foreleg, then the first one folds
    this.cue(t - 0.14, () => {
      b.go('lat', 0.035 * side, 0.35);
      b.go('neck', -14, 0.7 * k);
      b.go('head', -52, 0.7 * k);
      b.go('lookY', 0, 0.6);
      b.go('dx', 0.02, 0.4);
    });
    t = this.kneel(t, k, side, A, B);
    // on both knees: a hind hoof steps under, the weight goes back
    this.cue(t + 0.08, () => HO.hoof(HO.L.n.x * 0.8, -0.5, 0.42 * k, 0.05));
    this.cue(t + 0.1, () => {
      b.go('dx', -0.05, 0.6 * k);
      b.go('neck', 24, 0.9 * k);
      b.go('head', -30, 0.9 * k);
    });
    this.cue(t + 0.46 * k, () => HU.hoof(HU.L.n.x * 0.5, -0.44, 0.4 * k, 0.045));
    t += 0.62 * k;
    this.cue(t, () => {
      b.go('y', -0.5 * this.deep, 1.05 * k);
      b.go('pitch', 2, 1.05 * k);
      b.go('dx', -0.13, 1.0 * k);
      b.go('roll', 5 * side, 1.0 * k);
      b.go('twist', 9 * side, 1.0 * k);
      b.go('lat', 0.05 * side, 1.0 * k);
    });
    // the haunch lands and the legs slide out to the other side
    this.cue(t + 0.6 * k, () => {
      HU.pose(LIE.under, 26 * side, 0.62 * k, [0, 1, 1, 1]);
      HO.pose(LIE.over, -20 * side, 0.7 * k, [0, 1, 1, 1]);
    });
    this.cue(t + 0.72 * k, () => {
      b.go('y', -0.585 * this.deep, 0.42 * k);
      b.go('roll', rnd(7.5, 10.5) * side, 0.42 * k);
      b.go('twist', rnd(13, 17) * side, 0.45 * k);
      b.go('pitch', 0, 0.5 * k);
    });
    this.cue(t + 0.86 * k, () => {
      this.tuck(A, 0.6 * k);
      this.tuck(B, 0.7 * k);
    });
    this.cue(t + 1.1 * k, () => {
      this.down = 2;
      r.emit('settle');
      b.go('neck', 34, 1.1);
      b.go('head', -24, 1.1);
    });
    if (o.out ?? coin(0.45)) this.cue(t + 1.9 * k, () => this.reachOut(B, 6 * side));
    this.sighT = t + 1.5 * k;
    this.cue(t + (o.next ? 1.6 : 3.4) * k, () => this.begin(o.next || 'rest', o.next ? {} : o));
  }
  on_lie(dt) {
    const t = this.r.t;
    const f = this.f;
    f.sniff = 0.9 * hump(t, 0.35, 1.6) * (this.o.quick ? 0 : 1);
    f.bel = 2.4 * hump(t, this.sighT - 0.7, this.sighT + 0.2) - 1.6 * hump(t, this.sighT + 0.1, this.sighT + 1.5); // breathes in deep and lets it go
    if (!this.sighed && t > this.sighT + 0.1) this.r.emit('sigh');
    this.sighed = t > this.sighT + 0.1;
    this.f.tail += 0.2 * hump(t, this.sighT - 1.2, this.sighT);
  }
  // down on both knees, first A, then B; returns when it is done
  kneel(t, k, side, A, B) {
    const b = this.b;
    this.cue(t, () => {
      this.down = 1;
      for (const i of [0, 2]) b.legs[i].hoof(null);
      A.knee(A.L.n.x * 0.95, 0.68, 0.72 * k, 0.03);
      b.go('y', -0.1, 0.6 * k);
      b.go('pitch', -9, 0.6 * k);
      b.go('roll', -3.5 * side, 0.5 * k);
    });
    this.cue(t + 0.4 * k, () => {
      B.knee(B.L.n.x * 0.95, 0.75, 0.56 * k, 0.03);
      b.go('y', -0.2, 0.62 * k);
      b.go('pitch', -15, 0.62 * k);
      b.go('roll', 0, 0.5 * k);
      b.go('lat', 0, 0.5 * k);
      b.go('neck', 8, 0.8 * k);
      b.go('head', -40, 0.8 * k);
    });
    return t + k;
  }
  // a foreleg folded beside the chest: wider on the side it leans over to, the foot turned outwards
  tuck(g, T) {
    const s = g.L.side;
    g.pose(LIE.tuck, (s === this.lead ? 22 : 12) * s, T, [0, 1, 1, 1], -16 * s);
  }
  // a foreleg goes from folded to stretched out, or back, by way of the hoof set flat in front
  reachOut(g, ab) {
    this.half(g, 0.6);
    this.cue(this.r.t + 0.62, () => g.kind === 'pose' && g.pose(LIE.out, ab, 0.6, [0, 0, 1, 1]));
  }
  // The foot swings round on the outside: straight back it would go through the chest. There is not enough room for it under the
  // knee of an animal that lies flat, so it leans over and lifts its chest while the foot comes past
  half(g, T, back = true) {
    const b = this.b,
      { y, roll, pitch } = b.c,
      y0 = y.to,
      r0 = roll.to,
      p0 = pitch.to;
    // where the ground climbs away beside it the leg is held out flatter, to clear it
    const r = this.r,
      sd = g.L.side,
      up = d => (r.toWorld(p1.set(d * sd, 0, 0.55), p2), r.ground(p2.x, p2.z)),
      climb = Math.atan((up(0.6) - up(0.15)) / 0.45) / D;
    g.pose(LIE.half, (50 + clamp(1.6 * climb, 0, 30)) * sd, T, null, 30 * sd);
    b.go('y', y0 + 0.07, 0.75 * T);
    b.go('roll', r0 - 6 * g.L.side, 0.75 * T);
    b.go('pitch', p0 + 8, 0.75 * T);
    if (back)
      this.cue(this.r.t + T + 0.4, () => {
        b.go('y', y0, 0.5);
        b.go('roll', r0, 0.5);
        b.go('pitch', p0, 0.5);
      });
  }
  tuckIn(g, q) {
    if (g.kind === 'pose' && g.a[2] < 60 * D) {
      const T = Math.max(0.24, 0.3 * q); // even in a hurry the foot needs its time to come round
      this.half(g, T, false);
      this.cue(this.r.t + T, () => g.knee(null, null, Math.max(0.24, 0.35 * q), 0));
    } else if (g.kind === 'pose') g.knee(null, null, 0.4 * q, 0);
  }
  // Chewing the cud: a lump comes up the neck, forty to sixty slow turns of the jaw, it goes down again, a pause, the next one.
  // The head sinks when it gets drowsy; left alone long enough it sleeps.
  do_rest(o) {
    this.down = 2;
    this.q = { k: 'wait', t: 0, T: rnd(1.5, 4), left: 0, ly: rnd(-20, 20), lt: 2, drowse: 0, nod: 0, nap: o.sleep ? 2 : rnd(45, 90), shift: rnd(14, 30) };
  }
  on_rest(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      r = this.r,
      sd = this.lead;
    S.t += dt;
    if (S.k === 'wait' && S.t > S.T) {
      S.k = 'up';
      S.t = 0;
      this.swallow(true);
    } else if (S.k === 'up' && S.t > 0.95) {
      S.k = 'chew';
      S.t = 0;
      S.left = 40 + ((Math.random() * 21) | 0);
      this.m.n = 0;
      this.m.side = coin(0.5) ? 1 : -1;
    } else if (S.k === 'chew') {
      this.chew(dt, 0.9, 1.05);
      if (this.m.n >= S.left) {
        S.k = 'wait';
        S.t = 0;
        S.T = rnd(3, 6);
        this.swallow();
      }
    }
    const alert = r.alert > 0.6 || r.lookAt != null;
    if (t > S.nap && !alert && S.k === 'wait') return this.begin('sleep', this.o);
    // drowsy: the head sinks by little steps and comes back with a start
    S.drowse = clamp(S.drowse + (alert ? -0.8 : 0.018) * dt, 0, 1);
    if (S.drowse > 0.95) {
      S.drowse = rnd(0, 0.35);
      f.ear += 0.4;
    }
    if (t > S.lt) {
      S.lt = t + rnd(2, 7);
      S.ly = clamp(S.ly + rnd(-40, 40), -65, 65);
    }
    // now and then it moves a foreleg
    if (t > S.shift) {
      S.shift = t + rnd(16, 40);
      const g = b.legs[sd > 0 ? 1 : 3];
      if (g.kind === 'pose' && g.u >= 1) {
        if (g.a[2] < 0) {
          this.half(g, 0.5);
          this.cue(t + 0.52, () => this.tuck(g, 0.6));
        } else this.reachOut(g, 6 * sd);
      }
    }
    const lump = hump(this.gulp, 0, 0.9),
      z = S.drowse ** 1.5;
    b.c.neck.aim(38 + 3 * n[3] - 13 * z + (this.gulpUp ? 5 : -2) * lump, 3.5);
    b.c.head.aim(-23 + 3 * n[2] - 9 * z + (this.gulpUp ? 6 : 3) * lump, 4);
    const la = r.lookAt == null ? S.ly : clamp(wrap(r.lookAt - r.yaw) / D, -80, 80);
    b.c.lookY.aim(la, 2.6);
    b.c.lookR.aim(3 * n[1] + 0.6 * sd, 3);
    f.shut = 0.18 + 0.5 * z;
    f.earL += 0.4 * n[0] - 0.25 * z;
    f.earR += 0.4 * n[4] - 0.25 * z;
  }
  // Asleep: a cow lays her head along her flank, a bull with antlers rests his chin on the ground beside his forelegs.
  do_sleep(o) {
    this.down = 2;
    this.q = { wake: o.time ?? rnd(25, 60), side: -this.lead, curl: o.curl ?? !!this.r.cow };
  }
  on_sleep(dt) {
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      r = this.r,
      k = ss(0, 3.2, t);
    if (t > S.wake || r.alert > 0.7) return this.begin('rest', { ...this.o, sleep: false });
    if (S.curl) {
      b.c.neck.aim(lerp(34, 4, k), 2.4);
      b.c.head.aim(lerp(-26, -30, k), 2.4);
      b.c.lookY.aim(152 * S.side * k, 2);
      b.c.lookR.aim(24 * S.side * k, 2);
      p1.set(S.side * 0.3, 0.78, 0.22);
      this.inTrunk('spine2', p1);
      b.reach(p1.x, p1.y, p1.z, 0.85 * ss(1.8, 3.6, t), 1, 1, 1);
    } else {
      b.c.neck.aim(lerp(34, -38, k), 2.2);
      b.c.head.aim(lerp(-26, -16, k), 2.2);
      b.c.lookY.aim(24 * S.side * k, 2);
      b.c.lookR.aim(5 * S.side * k, 2);
      b.over();
      b.muzzle(p1, true);
      b.reach(b.hx, r.ground(p1.x, p1.z) + 0.05, b.hz, ss(1.6, 3.4, t), 0, 1, 0);
    }
    f.shut = ss(0.8, 2.6, t);
    f.ear -= 0.3 * k;
    f.bel = 0.7 * Math.sin(t * 1.1) * k;
  }
  // a point given at rest, carried along by a bone of the trunk
  inTrunk(bone, p) {
    const r = this.r,
      i = r.ix[bone];
    return p.sub(r.rest[i]).applyQuaternion(r.Q[i]).add(r.P[i]);
  }

  // Forelegs under, rock forward, hind end up first with the knees still down, then one foreleg and the other.
  do_rise(o) {
    const b = this.b,
      fast = o.quick || o.scramble,
      q = o.scramble ? 0.42 : o.quick ? 0.54 : rnd(0.95, 1.12),
      side = this.lead,
      A = b.legs[side > 0 ? 3 : 1],
      B = b.legs[side > 0 ? 1 : 3],
      HU = b.legs[side > 0 ? 0 : 2],
      HO = b.legs[side > 0 ? 2 : 0];
    this.fast = fast;
    let t = 0;
    if (b.val('y') < -0.32) {
      this.cue(0, () => {
        b.go('neck', 30, 0.5 * q);
        b.go('head', -20, 0.5 * q);
        b.go('lookY', 0, 0.6 * q);
        b.go('lookR', 0, 0.6 * q);
        b.go('dx', -0.16, 0.5 * q);
        for (const g of [A, B]) this.tuckIn(g, q);
      });
      this.cue(0.25 * q, () => {
        b.go('roll', 2 * side, 0.6 * q);
        b.go('twist', 5 * side, 0.6 * q);
        if (HO.kind === 'pose') HO.hoof(HO.L.n.x * 1.05, -0.42, 0.45 * q, 0.03);
      });
      this.cue(0.5 * q, () => {
        if (HU.kind === 'pose') HU.hoof(HU.L.n.x * 0.95, -0.5, 0.45 * q, 0.02);
        b.go('dx', 0.1, 0.75 * q);
        b.go('neck', 2, 0.6 * q);
        b.go('head', -34, 0.6 * q);
        b.go('y', -0.44 * this.deep, 0.45 * q);
        b.go('pitch', -8, 0.5 * q);
      });
      this.cue(0.92 * q, () => {
        this.down = 1;
        b.go('y', -0.2, 0.75 * q);
        b.go('pitch', -16, 0.7 * q);
        b.go('roll', 0, 0.6 * q);
        b.go('twist', 0, 0.6 * q);
        b.go('lat', 0, 0.6 * q);
        b.go('dx', 0.05, 0.8 * q);
      });
      t = 1.75 * q + (fast ? 0 : rnd(0.1, 0.5));
    } else
      this.cue(0, () => {
        b.go('lookY', 0, 0.5 * q);
        b.go('lookR', 0, 0.5 * q);
        b.go('roll', 0, 0.5 * q);
        b.go('twist', 0, 0.5 * q);
        b.go('lat', 0, 0.5 * q);
      });
    const up = g => g.kind === 'knee' || g.kind === 'pose';
    this.cue(t, () => {
      if (up(A)) A.hoof(A.L.n.x, 0.78, 0.55 * q, 0.1);
      b.go('roll', 3 * side, 0.4 * q);
      b.go('neck', 26, 0.8 * q);
      b.go('head', -28, 0.8 * q);
    });
    this.cue(t + 0.42 * q, () => {
      b.go('y', -0.1, 0.6 * q);
      b.go('pitch', -7, 0.6 * q);
      b.go('dx', 0, 0.8 * q);
    });
    this.cue(t + 0.62 * q, () => {
      if (up(B)) B.hoof(B.L.n.x, 0.66, 0.5 * q, 0.1);
      b.go('roll', 0, 0.5 * q);
    });
    this.cue(t + 0.95 * q, () => {
      b.go('y', 0, 0.6 * q);
      b.go('pitch', 0, 0.6 * q);
      b.go('neck', 36, 0.7 * q);
    });
    this.cue(t + (fast ? 1.15 : 1.35) * q, () => {
      this.down = 0;
      const n = this.then;
      this.then = null;
      this.r.emit('stood');
      if (n) this.begin(n[0], n[1]);
      else if (!fast && o.after !== false) this.begin('stretch', {});
      else this.end(0.4);
    });
  }
  on_rise() {
    if (this.fast) this.f.ear -= 0.4;
  }
  // The first time on its own legs, about fourteen seconds: the rump comes up, sways and falls over; the second time a foreleg slides
  // away and it sits down on its chest; the third time it stands, legs apart like a trestle, shaking, and takes a few steps.
  do_newborn() {
    if (!this.down) return this.begin('lie', { quick: true, next: 'newborn' });
    this.splay = 0.55;
    this.wobble = 0;
    let t = this.heave(rnd(0.3, 0.7), 1);
    t = this.heave(t + rnd(0.9, 1.4), 2);
    t = this.heave(t + rnd(1.1, 1.6), 3);
    // the first steps go more or less where it wants
    this.cue(t + 1.5, () => {
      const r = this.r,
        a = r.yaw + rnd(-0.5, 0.5);
      this.near = { x: r.pos.x + Math.sin(a) * 0.9, z: r.pos.z + Math.cos(a) * 0.9, d: 0, v: 0.34 };
      this.wobble = 0.55;
      this.weakT = 0.7;
      r.emit('steps');
    });
    this.cue(t + 4.2, () => {
      this.splay = 0.22;
      this.wobble = 0;
      this.end(0.8);
    });
  }
  on_newborn(dt) {
    const n = this.noise,
      t = this.r.t;
    this.shiver += (this.wobble - this.shiver) * (1 - Math.exp(-5 * dt));
    this.f.earL += 0.35 * n[8];
    this.f.earR += 0.35 * n[10];
    this.f.jaw = 3 * Math.max(0, n[4]);
    this.f.bel = 1.2 * Math.sin(t * 6.5);
    if (this.down < 2) this.b.c.lat.aim(0.03 * this.shiver * n[11], 5);
  }
  // one attempt to get up, beginning at t; returns when it is over. n = 1, 2: it fails, each time in its own way; 3: it stands
  heave(t, n) {
    const b = this.b,
      L = b.legs,
      s = this.lead,
      F1 = L[s > 0 ? 3 : 1],
      F2 = L[s > 0 ? 1 : 3],
      H1 = L[s > 0 ? 0 : 2],
      H2 = L[s > 0 ? 2 : 0],
      flat = [0, 1, 1, 1],
      sink = (T, neck) => {
        // over on the haunch it came from
        H1.pose(LIE.under, 26 * s, T, flat);
        H2.pose(LIE.over, -20 * s, T * 1.1, flat);
        b.go('roll', rnd(8, 11) * s, T);
        b.go('twist', rnd(13, 17) * s, T);
        b.go('lat', 0.05 * s, T);
        b.go('pitch', 0, T);
        b.go('dx', -0.12, T);
        b.go('y', -0.585 * this.deep, T * 0.8);
        b.go('neck', neck, T * 0.8);
        this.wobble = 0.25;
      },
      lies = t =>
        this.cue(t, () => {
          this.down = 2;
          this.r.emit('settle');
          this.r.emit('fell', { n });
          b.go('neck', rnd(18, 30), 0.8);
          b.go('head', rnd(-30, -20), 0.8);
          b.go('lookY', rnd(-22, 22), 0.9);
        });
    this.cue(t, () => {
      this.r.emit('try', { n });
      b.go('neck', 34, 0.45);
      b.go('head', -14, 0.45);
      b.go('lookY', 0, 0.4);
      b.go('dx', -0.15, 0.45);
      this.tuckIn(F1, 1);
      this.tuckIn(F2, 1);
    });
    this.cue(t + 0.35, () => {
      b.go('roll', 2 * s, 0.6);
      b.go('twist', 5 * s, 0.6);
      H2.hoof(H2.L.n.x * 1.1, -0.4, 0.42, 0.04);
    });
    this.cue(t + 0.65, () => {
      H1.hoof(H1.L.n.x * 1.05, -0.52, 0.42, 0.03);
      b.go('dx', 0.1, 0.7);
      b.go('neck', -4, 0.6);
      b.go('head', -36, 0.6);
      b.go('y', -0.44 * this.deep, 0.45);
      b.go('pitch', -8, 0.5);
      this.wobble = 0.6;
    });
    // the rump comes up first, the nose almost in the grass
    this.cue(t + 1.1, () => {
      this.down = 1;
      b.go('y', n === 1 ? -0.27 : -0.2, 0.6);
      b.go('pitch', -16, 0.6);
      b.go('roll', 0, 0.5);
      b.go('twist', 0, 0.5);
      b.go('lat', 0, 0.5);
      this.wobble = 1;
    });
    if (n === 1) {
      // the hind legs give way: it tips to one side, back again, and down
      this.cue(t + 1.75, () => {
        b.go('roll', -7 * s, 0.38);
        b.go('lat', -0.05 * s, 0.38);
      });
      this.cue(t + 2.12, () => sink(0.5, 8));
      lies(t + 2.65);
      return t + 2.7;
    }
    this.cue(t + 1.85, () => {
      F1.hoof(F1.L.n.x * 1.15, 0.76, 0.42, 0.1);
      b.go('roll', 4 * s, 0.4);
      b.go('neck', 20, 0.6);
      b.go('head', -26, 0.6);
    });
    this.cue(t + 2.3, () => {
      b.go('y', -0.13, 0.5);
      b.go('pitch', -8, 0.5);
    });
    if (n === 2) {
      this.cue(t + 2.85, () => {
        F1.hoof(F1.L.n.x * 1.6, 1.0, 0.34, 0);
        b.go('roll', -5 * s, 0.34);
        b.go('pitch', -13, 0.34);
      });
      this.cue(t + 3.15, () => {
        F1.pose(LIE.out, 12 * s, 0.46, [0, 0, 1, 1]);
        this.tuck(F2, 0.44);
        sink(0.54, 4);
      });
      lies(t + 3.7);
      this.cue(t + 4.1, () => this.tuckIn(F1, 1));
      return t + 4.1;
    }
    this.cue(t + 2.75, () => {
      F2.hoof(F2.L.n.x * 1.1, 0.66, 0.42, 0.1);
      b.go('roll', 0, 0.4);
    });
    this.cue(t + 3.1, () => {
      b.go('y', -0.03, 0.6);
      b.go('pitch', 0, 0.6);
      b.go('dx', 0, 0.6);
      b.go('neck', 24, 0.7);
      b.go('head', -24, 0.7);
    });
    this.cue(t + 3.8, () => {
      this.down = 0;
      this.wobble = 0.85;
      this.r.emit('stood');
      b.free();
    });
    return t + 3.8;
  }
  // For the fun of it: the head goes down, the rump up, and both hind legs fly out behind. Once, twice, now and then with a twist.
  do_buck(o) {
    const n = o.n || (coin(0.55) ? 2 : 1);
    this.b.go('neck', rnd(-14, 0), 0.26);
    this.b.go('head', -52, 0.24);
    let t = 0.1;
    for (let i = 0; i < n; i++) t = this.fling(t, rnd(0.75, 1), i ? -this.lead : (this.lead = coin(0.5) ? 1 : -1));
    this.cue(t, () => {
      this.b.go('neck', 40, 0.4);
      this.b.go('head', -20, 0.4);
    });
    this.cue(t + 0.25, () => this.end(0.4));
    this.endT = t;
  }
  on_buck() {
    const u = this.r.t;
    this.f.tail += ss(0, 0.15, u) * (1 - ss(this.endT, this.endT + 0.25, u));
    this.f.ear -= 0.5;
  }
  fling(t, k, sd) {
    const b = this.b,
      A = b.legs[0],
      B = b.legs[2];
    // gathers itself, the weight goes onto the forelegs
    this.cue(t, () => {
      b.go('dx', 0.05, 0.2);
      b.go('y', -0.045, 0.16);
      b.go('pitch', 3 * k, 0.16);
    });
    this.cue(t + 0.15, () => {
      A.pose(KICK[0], 0, 0.17, HANG);
      B.pose(KICK[0], 0, 0.17, HANG);
      // without its hind legs the trunk sinks at the back: so much more than what is to be seen
      b.go('y', 0.06 * k, 0.24);
      b.go('pitch', -40 * k, 0.26);
      b.go('roll', 5 * sd * k, 0.27);
      b.go('twist', 8 * sd * k, 0.27);
      b.go('tuck', 7 * k, 0.24);
    });
    this.cue(t + 0.31, () => {
      A.pose(KICK[1], 3, 0.17);
      B.pose(KICK[1], -3, 0.19);
      this.r.emit('buck', { k });
    });
    this.cue(t + 0.5, () => {
      A.hoof(A.L.n.x, A.L.n.z, 0.24, 0);
      B.hoof(B.L.n.x, B.L.n.z, 0.27, 0);
      b.go('pitch', -14, 0.27);
      b.go('y', 0, 0.3);
      b.go('tuck', 0, 0.3);
      b.go('roll', 0, 0.36);
      b.go('twist', 0, 0.36);
      b.go('dx', 0, 0.36);
    });
    // landed: the hooves carry again
    this.cue(t + 0.78, () => {
      A.free();
      B.free();
      b.go('pitch', 0, 0.3);
      b.go('y', -0.015, 0.25);
    });
    return t + 0.98;
  }
  // stiff from lying: the back hollows, the neck reaches out, a hind leg stretches away behind
  do_stretch() {
    const b = this.b,
      sd = coin(0.5) ? 1 : -1,
      H = b.legs[sd > 0 ? 0 : 2];
    this.cue(0.15, () => {
      b.go('tuck', -9, 0.8);
      b.go('cpitch', -4, 0.8);
      b.go('dx', 0.07, 0.9);
      b.go('pitch', -2.5, 0.9);
      b.go('neck', 30, 0.9);
      b.go('head', rnd(-8, 2), 0.9);
      b.go('lat', -0.03 * sd, 0.6);
    });
    this.cue(0.5, () => {
      H.pose(BACK, 4 * sd, 0.75);
      this.H = H;
    });
    this.cue(1.75, () => {
      this.H = null;
      H.hoof(H.L.n.x, H.L.n.z - 0.05, 0.5, 0.03);
      for (const k of ['tuck', 'cpitch', 'dx', 'pitch', 'lat']) b.go(k, 0, 0.7);
      b.go('head', -26, 0.7);
    });
    this.cue(2.4, () => (coin(0.6) ? this.begin('shake', {}) : this.end()));
  }
  on_stretch(dt) {
    const t = this.r.t;
    const H = this.H,
      r = this.r;
    this.f.yawn = 0.4 * hump(t, 0.5, 1.9);
    this.f.tail += 0.5 * hump(t, 0.3, 1.8);
    if (H?.u >= 1) for (let k = 1; k < 5; k++) H.a1[k] = (BACK[k] + (k > 2 ? 3 : 1.2) * sway(t * 9, k)) * D; // it trembles with the effort
  }

  // ================================================================ skin and coat
  // The shake starts at the head and runs to the tail; the skin comes after it.
  do_shake(o) {
    const b = this.b,
      bull = !this.r.cow;
    this.q = { a: (bull ? 0.8 : 1) * rnd(0.85, 1.15) * (o.k || 1), T: rnd(1.6, 2.1), f: (bull ? 4.1 : 4.7) * rnd(0.92, 1.08), ph: 0 };
    this.cue(0, () => {
      b.go('neck', rnd(4, 14), 0.45);
      b.go('head', rnd(-44, -36), 0.45);
      b.go('dx', -0.03, 0.4);
      b.go('y', -0.018, 0.4);
    });
    this.cue(0.42, () => this.r.emit('shake', { T: this.q.T }));
    this.cue(0.4 + this.q.T * 0.62, () => {
      b.go('neck', 32, 0.8);
      b.go('head', -27, 0.8);
      b.go('dx', 0, 0.6);
      b.go('y', 0, 0.6);
    });
    this.cue(0.65 + this.q.T, () => this.end(0.4));
    this.stand(-0.03, 0.03, 0.02, 0.04);
  }
  on_shake(dt) {
    const S = this.q,
      b = this.b,
      f = this.f,
      s = this.r.s,
      u = (this.r.t - 0.38) / S.T,
      a = S.a;
    S.ph += TAU * S.f * (1 - 0.18 * ss(0.5, 1, u)) * dt;
    this.wave = S.ph;
    // each part of the body has its own time in the wave
    b.spin = 34 * a * part(u, 0, 0.78) * Math.sin(S.ph);
    b.c.croll.aim(6.5 * a * part(u, 0.16, 0.9) * Math.sin(S.ph - 1.5), 60);
    b.c.twist.aim(8 * a * part(u, 0.3, 1.0) * Math.sin(S.ph - 2.6), 60);
    b.c.bend.aim(2.5 * a * part(u, 0.2, 1.0) * Math.sin(S.ph - 2.2), 50);
    f.slap = part(u, 0, 0.85) * a;
    f.shut = 0.75 * part(u, 0, 0.8);
    const tail = part(u, 0.45, 1.05);
    f.wag += tail;
    f.tail += 0.25 * tail;
    f.jaw += 2.5 * part(u, 0, 0.7);
    // hide and belly lag behind and swing past
    s.mx_v = (s.mx_v || 0) + 32 * a * part(u, 0.1, 0.95) * Math.sin(S.ph - 2.4) * dt;
    s.by_v = (s.by_v || 0) + 16 * a * part(u, 0.25, 1) * Math.sin(S.ph - 3.3) * dt;
  }

  // A hind hoof to the neck behind the ear, on three legs; or the flank with the tip of an antler; a cow nibbles there instead.
  do_scratch(o) {
    const b = this.b,
      sd = o.side || (coin(0.5) ? 1 : -1),
      part = o.part || (coin(0.65) ? 'neck' : 'flank');
    this.q = { sd, part, burst: 0, ph: 0, H: null, w: 0 };
    if (part === 'flank') return this.flank(sd);
    const H = b.legs[sd > 0 ? 0 : 2],
      T = rnd(2.4, 3.8),
      bull = !this.r.cow;
    // a bull can't fold his head back to the hoof, the antlers would go through his shoulder: he scratches the middle of the neck
    this.q.comb = bull ? COMBLOW : COMB;
    this.q.spot = bull ? (sd > 0 ? NAPEL : NAPER) : sd > 0 ? CHEEKL : CHEEKR;
    this.cue(0, () => {
      // weight off that leg first
      b.go('lat', -0.055 * sd, 0.45);
      b.go('roll', -3 * sd, 0.5);
      b.go('neck', -16, 0.9);
      b.go('head', -46, 0.9);
      // the crown tips outward, or the beam would lie in the back
      b.go('lookY', 70 * sd, 0.95);
      b.go('lookR', 30 * sd, 0.95);
      b.go('curl', 1, 0.8);
    });
    this.cue(0.42, () => {
      // turned out at the hip, so that it passes the elbow and the ribs
      H.pose(this.q.comb, 21 * sd, 0.68, null, (bull ? 19 : 25) * sd);
      this.q.H = H;
      // the chest turns and sinks towards the hoof, so the neck has less far to come
      b.go('bend', 24 * sd, 0.7);
      b.go('dx', -0.05, 0.6);
      b.go('tuck', 13, 0.7);
      b.go('y', -0.05, 0.6);
      b.go('pitch', -6, 0.6);
      b.go('neck', 6, 0.7);
    });
    let t = 1.05;
    while (t < T) {
      const l = rnd(0.6, 1.15);
      this.cue(t, () => {
        this.q.on = 1;
        this.r.emit('scratch', { T: l });
      });
      this.cue(t + l, () => (this.q.on = 0));
      t += l + rnd(0.2, 0.5);
    }
    this.cue(t, () => {
      this.q.H = null;
      H.hoof(H.L.n.x, H.L.n.z, 0.62, 0.05);
      b.go('bend', 0, 0.8);
      b.go('curl', 0, 0.9);
      b.go('pitch', 0, 0.7);
      b.go('tuck', 0, 0.6);
      b.go('lookY', 0, 0.9);
      b.go('lookR', 0, 0.7);
      b.go('neck', 30, 1);
      b.go('head', -27, 1);
      b.go('roll', 0, 0.6);
      b.go('lat', 0, 0.7);
      b.go('dx', 0, 0.6);
      b.go('y', 0, 0.6);
    });
    this.cue(t + 0.9, () => (coin(0.4) ? this.begin('shake', { k: 0.7 }) : this.end()));
  }
  on_scratch(dt) {
    const t = this.r.t;
    const S = this.q,
      f = this.f,
      r = this.r,
      b = this.b,
      H = S.H;
    S.w += ((S.on ? 1 : 0) - S.w) * (1 - Math.exp(-14 * dt));
    if (S.part === 'flank') return this.onFlank(dt);
    f.shut = 0.35 + 0.4 * S.w;
    f[S.sd > 0 ? 'earL' : 'earR'] -= 0.8;
    f.jaw += 2 * S.w;
    if (!H) return;
    S.ph += TAU * rnd(6, 7) * dt;
    // the hoof only comes as far forward as the elbow, stifle and hock do the scratching; the head is brought to it
    if (H.u >= 1) {
      const a = Math.sin(S.ph),
        C = S.comb;
      H.a1[0] = (C[0] + 3 * (1 - S.w)) * D;
      H.a1[1] = (C[1] + 5 * S.w * a) * D;
      H.a1[2] = (C[2] + 9 * S.w * a) * D;
      H.a1[3] = (C[3] + 14 * S.w * Math.sin(S.ph - 0.7)) * D;
      H.a1[4] = (C[4] + 16 * S.w * Math.sin(S.ph - 1)) * D;
    }
    S.px ??= new V3();
    const h = r.P[H.L.j[4]],
      k = 1 - Math.exp(-(t < 1.2 ? 30 : 3) * dt);
    S.px.lerp(p1.set(h.x - r.pos.x, h.y, h.z - r.pos.z), k);
    this.against(S, H, dt);
    b.reach(S.px.x + r.pos.x + S.off.x, S.px.y + 0.07 + S.off.y, S.px.z + r.pos.z + S.off.z, 0.95 * ss(0.8, 1.35, t), 1, 1, 1, S.spot);
    b.spin = 2.2 * S.w * Math.sin(S.ph + 0.4) * S.sd;
  }
  // the neck lies against the hoof: it gives way as far as the hoof would be in it, and comes after it when there is a gap
  against(S, H, dt) {
    const r = this.r,
      b = this.b,
      j = H.L.j;
    S.off ??= new V3();
    S.way ??= new V3();
    let m = 9;
    for (let i = 0; i < 3; i++) {
      const d = (i < 2 ? b.girth(r.P[j[3 + i]], p2) : b.girth(H.where(), p2)) - (i < 2 ? 0.045 : 0.012);
      if (d < m) {
        m = d;
        S.way.copy(p2);
      }
    }
    S.gap = m;
    if (H.u < 0.3 || m > 0.3) return;
    S.off.addScaledVector(S.way, clamp(m, -0.12, 0.05) * (1 - Math.exp(-(m < 0 ? 26 : 4) * dt)));
    const l = S.off.length();
    if (l > 0.22) S.off.multiplyScalar(0.22 / l);
  }
  flank(sd) {
    const b = this.b,
      bull = !this.r.cow,
      T = rnd(2.4, 3.6);
    this.q.bull = bull;
    this.cue(0, () => {
      b.go('lookY', (bull ? 34 : 118) * sd, 1);
      b.go('neck', bull ? 50 : 14, 1);
      b.go('head', bull ? 23 : -34, 1);
      b.go('lookR', (bull ? -14 : 20) * sd, 1);
      b.go('bend', 9 * sd, 1);
      b.go('lat', -0.03 * sd, 0.8);
    });
    this.cue(0.95, () => {
      this.q.on = 1;
      this.r.emit('scratch', { T });
    });
    this.cue(0.95 + T, () => {
      this.q.on = 0;
      for (const k of ['lookY', 'lookR', 'bend', 'lat']) b.go(k, 0, 0.9);
      b.go('neck', 32, 0.9);
      b.go('head', -27, 0.9);
    });
    this.cue(1.7 + T, () => this.end());
  }
  onFlank(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      sd = S.sd;
    S.ph += TAU * (S.bull ? 1.5 : 3.4) * (1 + 0.3 * n[9]) * dt;
    if (S.bull) {
      // nose up, the long tines comb the back
      const a = S.w * Math.sin(S.ph);
      b.spin = -5 * a * sd;
      b.c.lookY.aim((34 + 7 * a) * sd * ss(0, 1, t) * (S.on || t < 1 ? 1 : 0), S.on ? 14 : 4);
      f.shut = 0.45 * S.w;
      return;
    }
    p1.set(0.27 * sd, 1.0, -0.02);
    this.inTrunk('spine2', p1);
    b.reach(p1.x, p1.y + 0.03 * Math.sin(S.ph * 0.31), p1.z + 0.05 * Math.sin(S.ph * 0.23), ss(0.5, 1, t) * (S.on || t < 1 ? 1 : 0));
    f.jaw += 3.5 * S.w * (0.5 + 0.5 * Math.sin(S.ph));
    f.gather = 0.6 * S.w;
    f.shut = 0.3 * S.w;
  }

  // Antlers up and down a young tree: legs braced, the neck does the work, twisting as it goes.
  do_rub(o) {
    const r = this.r,
      b = this.b;
    if (this.pt) this.spot(o, p2);
    else r.toWorld(p1.set(0, 0, 1.52), p2);
    o = this.o = { x: p2.x, z: p2.z, r: o.r ?? o.at?.r ?? 0.06, time: o.time };
    this.near = { x: o.x, z: o.z, d: 1.5 + o.r };
    this.q = { on: 0, w: 0, ph: 0, f: 1, a: 1, t: 0, k: 'walk', n: 0, end: o.time ?? rnd(7, 12), yaw: 0 };
    b.go('neck', 4, 1.1);
    b.go('head', -52, 1.1);
  }
  on_rub(dt) {
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      r = this.r,
      f = this.f,
      o = this.o;
    S.t += dt;
    if (S.k === 'walk') {
      f.sniff = 0.5;
      if (this.near.ok && t > 0.9) {
        S.k = 'work';
        S.t = 0;
        S.T = rnd(1.8, 4);
        S.go = 0;
        this.stand(-0.1, 0.16, 0.03, 0.02);
      } else return;
    }
    S.go = clamp((S.go || 0) + dt / 0.6, 0, 1);
    const on = S.k === 'work' ? 1 : 0;
    S.w += (on - S.w) * (1 - Math.exp(-5 * dt));
    const p0 = S.ph;
    S.ph += TAU * S.f * dt * (0.35 + 0.65 * S.w);
    if (Math.floor(p0 / Math.PI) !== Math.floor(S.ph / Math.PI)) {
      // each stroke has its own length and speed
      S.f = rnd(0.75, 1.35);
      S.a = rnd(0.6, 1.15);
      S.tw = rnd(-1, 1);
      if (S.w > 0.5) r.emit('rub', { x: o.x, y: this.rubY || 1, z: o.z, k: S.a });
    }
    if (S.t > S.T) {
      if (S.k === 'work') Object.assign(S, { k: 'stop', t: 0, T: rnd(0.7, 1.8) });
      else if (t > S.end) return this.end(0.6);
      else Object.assign(S, { k: 'work', t: 0, T: rnd(1.8, 4.5) });
    }
    const v = Math.sin(S.ph),
      a = S.a * S.w,
      y = r.pos.y + 0.93 + 0.17 * v * a,
      dx = o.x - r.pos.x,
      dz = o.z - r.pos.z,
      l = Math.hypot(dx, dz) || 1,
      rad = (o.r || 0.06) + 0.015 + 0.05 * (1 - S.w);
    this.rubY = y;
    S.tws = lerp(S.tws || 0, S.tw || 0, 1 - Math.exp(-6 * dt));
    b.c.neck.aim(-13 + 15 * v * a, 16);
    b.c.head.aim(-80 + 11 * v * a - 4 * a, 16);
    b.c.lookR.aim((15 * Math.sin(S.ph * 0.5 + 1) + 9 * S.tws) * a, 14);
    b.c.lookY.aim((9 * Math.sin(S.ph * 0.5) + 6 * S.tws) * a, 14);
    b.c.dx.aim(0.05 + 0.03 * a * Math.cos(S.ph), 9);
    b.c.y.aim(-0.05 - 0.02 * a * v, 9);
    b.c.pitch.aim(-4 + 1.8 * a * v, 9);
    b.c.roll.aim(1.6 * S.tws * a, 8);
    b.reach(o.x - (dx / l) * rad, y, o.z - (dz / l) * rad, 0.9 * ss(0, 1, S.go), 1, 1, 1, BROW);
    f.ear -= 0.7;
    f.shut = 0.3 + 0.3 * S.w;
    f.sniff = 0.7 * (1 - S.w);
    f.jaw += 1.5 * a;
  }

  // A foreleg strikes the ground and rakes back, throwing earth.
  do_paw(o) {
    this.q = { n: o.n || 3 + ((Math.random() * 3) | 0), sd: o.side || (coin(0.5) ? 1 : -1), u: 2, H: null, T: 0.7, c: 0 };
    const b = this.b,
      S = this.q;
    b.go('neck', rnd(-6, 6), 0.6);
    b.go('head', -54, 0.6);
    b.go('lat', -0.04 * S.sd, 0.4);
    b.go('dx', -0.04, 0.5);
    b.go('lookY', 9 * S.sd, 0.6);
    this.cue(0.36, () => this.pawing(S));
  }
  pawing(S) {
    S.H = this.b.legs[S.sd > 0 ? 1 : 3];
    S.H.air(0.2);
    S.u = 0;
    S.c = 0;
    S.hit = false;
    S.T = rnd(0.74, 0.98);
  }
  // one stroke per S.T; true while there is more to come
  paw_(dt, S) {
    const H = S.H,
      r = this.r;
    if (!H) return false;
    S.u += dt / S.T;
    if (S.u >= 1) {
      S.u -= 1;
      S.hit = false;
      S.T = rnd(0.74, 1.02);
      S.jx = rnd(-0.03, 0.03);
      if (++S.c >= S.n) {
        S.H = null;
        H.hoof(H.L.n.x, H.L.n.z, 0.4, 0.05);
        return false;
      }
    }
    const u = S.u,
      // up and forward with the knee bent, down, and back along the ground
      z = u < 0.5 ? lerp(-0.24, 0.22, ss(0.06, 0.5, u)) : lerp(0.22, -0.24, ss(0.54, 1, u)),
      y = 0.012 + 0.22 * ss(0, 0.34, u) ** 1.3 * (1 - ss(0.32, 0.58, u));
    p1.set(H.L.n.x * 0.9 + (S.jx || 0), 0, H.L.n.z + z);
    r.toWorld(p1, H.K);
    H.K.y = r.ground(H.K.x, H.K.z) + y;
    const scr = ss(0.55, 0.95, u);
    const e = 1 - Math.exp(-20 * dt);
    H.tb += e * ((u < 0.55 ? 0.85 * Math.sin((Math.PI * u) / 0.55) : 0.75 * scr) - H.tb);
    H.tp += e * ((u < 0.55 ? 0.7 * Math.sin((Math.PI * u) / 0.55) : 0.6 * scr - 0.12 * (1 - scr)) - H.tp);
    if (!S.hit && u > 0.58) {
      S.hit = true;
      r.emit('paw', { x: H.K.x, y: H.K.y, z: H.K.z, k: rnd(0.6, 1) });
    }
    this.b.c.y.aim(-0.012 - 0.02 * scr, 12);
    this.b.c.pitch.aim(1.2 * Math.sin(TAU * u), 10);
    return true;
  }
  on_paw(dt) {
    const t = this.r.t;
    const S = this.q;
    this.f.sniff = 0.4;
    this.f.ear -= 0.3;
    if (S.H && !this.paw_(dt, S)) this.cue(t + 0.5, () => this.end());
  }

  // The wallow: paws the mud open, goes down on its knees and rubs neck and cheeks in it, first one side, then the other.
  do_wallow(o) {
    const S = (this.q = { n: 3 + ((Math.random() * 3) | 0), sd: coin(0.5) ? 1 : -1, u: 2, H: null, T: 0.7, c: 0, k: 'paw', w: 0, ph: 0, side: 1 }),
      b = this.b;
    b.go('neck', -40, 1);
    b.go('head', -62, 1);
    b.go('lat', -0.03 * S.sd, 0.6);
    if (this.pt) {
      this.spot(o, p2);
      this.near = { x: p2.x, z: p2.z, d: 0.9 };
    }
  }
  on_wallow(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      r = this.r;
    f.sniff = S.k === 'paw' ? 0.6 : 0.2;
    if (S.k === 'paw' && !S.go) {
      // there first
      if (this.near && !this.near.ok) return;
      this.near = null;
      S.go = Math.max(t, 0.9);
      this.cue(S.go + 0.3, () => {
        b.go('neck', -18, 0.6);
        this.pawing(S);
      });
    }
    if (S.k === 'paw') {
      if (S.H && !this.paw_(dt, S)) {
        S.k = 'down';
        this.lead = S.sd;
        const T = this.kneel(t + 0.45, 1, S.sd, b.legs[S.sd > 0 ? 3 : 1], b.legs[S.sd > 0 ? 1 : 3]);
        this.cue(T + 0.15, () => {
          S.k = 'rub';
          S.t0 = this.r.t;
          S.T = rnd(1.8, 2.8);
          S.left = 1 + ((Math.random() * 3) | 0);
          S.side = coin(0.5) ? 1 : -1;
          r.emit('wallow');
        });
      }
      return;
    }
    if (S.k !== 'rub') return;
    const u = (t - S.t0) / S.T,
      e = ss(0, 0.22, u) * (1 - ss(0.82, 1, u));
    S.ph += TAU * (0.75 + 0.25 * n[6]) * dt;
    const v = Math.sin(S.ph);
    b.c.neck.aim(lerp(-24, -47, e) + 7 * v * e, 7);
    b.c.head.aim(lerp(-44, -37, e) + 5 * v * e, 7);
    b.c.lookY.aim((-24 + 13 * v) * S.side * e, 7);
    b.c.lookR.aim(58 * S.side * e, 6);
    b.c.y.aim(-0.27 - 0.025 * v * e, 6);
    b.c.pitch.aim(-18 - 2.5 * e, 6);
    b.c.dx.aim(0.03 + 0.05 * v * e, 6);
    b.c.roll.aim(-5 * S.side * e, 6);
    b.over();
    b.muzzle(p1, false);
    b.reach(b.hx, r.ground(p1.x, p1.z) + 0.05, b.hz, e, 0, 1, 0);
    f.shut = 0.6 * e;
    f.ear -= 0.5 * e;
    if (S.v0 != null && S.v0 < 0 !== v < 0 && e > 0.5) r.emit('smear', { x: p1.x, y: p1.y, z: p1.z });
    S.v0 = v;
    if (u >= 1) {
      if (S.left-- > 0) {
        S.t0 = t;
        S.T = rnd(1.6, 2.8);
        S.side = -S.side;
      } else {
        this.then = ['shake', {}];
        this.begin('rise', { after: false });
      }
    }
  }

  // ================================================================ the call of nature
  // Tail up, back a little round, hind legs apart, pellets in bursts, a flick of the tail. Goes on at a slow walk too.
  do_dung() {
    const b = this.b,
      n = 3 + ((Math.random() * 4) | 0);
    this.q = { up: 0 };
    this.cue(0, () => (this.q.up = 1));
    this.cue(0.35, () => {
      b.go('tuck', 7, 0.7);
      b.go('pitch', 1.5, 0.7);
      b.go('y', -0.03, 0.7);
      if (this.r.v < 0.1) this.stand(0.07, 0, -0.05, 0);
    });
    let t = rnd(1.1, 1.6);
    for (let i = 0; i < n; i++) {
      this.cue(t, () => {
        this.r.emit('drop', this.under(p1, 0.02));
        this.q.push = 1;
      });
      t += coin(0.3) ? rnd(0.55, 0.9) : rnd(0.2, 0.42);
    }
    this.cue(t + 0.3, () => {
      b.go('tuck', 0, 0.6);
      b.go('pitch', 0, 0.6);
      b.go('y', 0, 0.6);
    });
    this.cue(t + 0.5, () => {
      this.q.up = 0;
      this.q.flick = 1;
    });
    this.cue(t + 1.5, () => this.end());
  }
  on_dung(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      f = this.f,
      b = this.b,
      r = this.r;
    S.w = lerp(S.w || 0, S.up, 1 - Math.exp(-5 * dt));
    S.push = Math.max(0, (S.push || 0) - dt / 0.3);
    S.flick = Math.max(0, (S.flick || 0) - dt / 0.8);
    f.tail = S.w + 0.12 * S.push;
    f.wag = S.flick;
    f.bel = 0.5 * S.push;
    b.c.neck.aim(lerp(r.s.neck, (r.v > 0.2 ? 14 : 26) + 3 * n[6], 1), 4);
    b.c.head.aim(-25 + 3 * n[4], 4);
    b.c.lookY.aim(10 * n[2], 3);
    f.earL -= 0.2;
  }
  // the spot under the tail
  under(o, down) {
    const r = this.r,
      i = r.ix.tail1;
    return { x: r.P[i].x - Math.sin(r.yaw) * 0.05, y: r.P[i].y - 0.06 - down, z: r.P[i].z - Math.cos(r.yaw) * 0.05 };
  }
  do_urinate() {
    const b = this.b,
      bull = !this.r.cow;
    this.q = { on: 0, t: 0, w: 0 };
    this.cue(0, () => {
      b.go('tuck', bull ? 8 : 12, 0.8);
      b.go('y', bull ? -0.035 : -0.09, 0.8);
      b.go('pitch', bull ? 1 : 4, 0.8);
      b.go('neck', 28, 0.8);
      b.go('head', -26, 0.8);
      this.stand(-0.1, 0.05, -0.06, 0.02);
    });
    const T = rnd(1.8, 2.8);
    this.cue(1.1, () => (this.q.on = 1));
    this.cue(1.1 + T, () => (this.q.on = 0));
    this.cue(1.5 + T, () => {
      for (const k of ['tuck', 'y', 'pitch']) b.go(k, 0, 0.7);
    });
    this.cue(2.2 + T, () => this.end());
  }
  on_urinate(dt) {
    const S = this.q,
      r = this.r;
    S.t -= dt;
    this.f.tail = r.cow ? 0.7 * S.on : 0.12;
    if (!S.on || S.t > 0) return;
    S.t = 0.09;
    if (r.cow) r.emit('stream', this.under(p1, 0.05));
    else {
      p1.set(0, 0.66, -0.14);
      this.inTrunk('spine1', p1);
      r.emit('stream', { x: p1.x, y: p1.y, z: p1.z });
    }
  }

  // ================================================================ nose, mouth and eyes
  do_sniff(o) {
    this.q = { T: o.time ?? rnd(2, 3.4) };
    this.cue(this.q.T, () => this.end());
  }
  on_sniff(dt) {
    const n = this.noise;
    const t = this.r.t;
    const r = this.r,
      b = this.b,
      o = this.o,
      f = this.f,
      e = ss(0, 0.8, t);
    if (this.pt) this.towards(o, e, 0.05);
    else {
      b.over();
      const gy = r.ground(b.hx, b.hz) - r.pos.y;
      b.c.neck.aim(low(gy + 0.28) + 6 * n[9], 4);
      b.c.head.aim(-62 + 4 * n[11], 6);
      b.c.lookY.aim(16 * n[7], 5);
      this.keepUp(0.1 + 0.05 * n[10], e);
    }
    f.sniff = e;
    f.earL += 0.3;
    f.earR += 0.3;
  }
  // the lips at least so high above the ground
  keepUp(h, w) {
    const b = this.b;
    b.over();
    b.reach(b.hx, this.r.ground(b.hx, b.hz) + h, b.hz, w * 0.8, 0, 1, 0);
  }
  // neck and head towards a point, the lips stopping short of it
  towards(o, w, gap = 0.02, soft = 5) {
    const b = this.b;
    this.spot(o, p1);
    this.aim(p1);
    const far = clamp(this.ay, -115, 115);
    b.c.lookY.aim(far * w, soft);
    b.c.neck.aim(lerp(this.r.s.neck, clamp(this.ap + 14, -80, 58), w), soft);
    b.c.head.aim(lerp(-28, clamp(this.ap * 0.75 - 16, -78, 24), w), soft);
    const n = this.r.P[this.r.ix.neck1];
    p2.copy(n).sub(p1).normalize().multiplyScalar(gap).add(p1);
    // no further than the neck goes
    const d = p2.distanceTo(n),
      m = 1.02;
    if (d > m)
      p2.sub(n)
        .multiplyScalar(m / d)
        .add(n);
    b.reach(p2.x, p2.y, p2.z, 0.92 * ss(0.35, 1, w));
    return p2;
  }

  // Head up, neck out, the upper lip rolls back over closed nostrils and stays there for some seconds.
  do_flehmen(o) {
    const b = this.b,
      s = o.quick ? 0 : 0.9,
      T = o.time ?? rnd(4, 7);
    this.q = { s, T };
    if (s)
      this.cue(0, () => {
        b.go('neck', -4, 0.7);
        b.go('head', -40, 0.7);
      });
    this.cue(s, () => {
      b.go('neck', rnd(40, 48), 1);
      b.go('head', rnd(14, 24), 1.05);
      b.go('lookR', rnd(-6, 6), 1);
    });
    this.cue(s + T, () => {
      b.go('neck', 32, 1);
      b.go('head', -28, 1);
      b.go('lookY', 0, 0.8);
      b.go('lookR', 0, 0.8);
    });
    this.cue(s + T + 1.7, () => this.end());
    this.cue(s + 0.6, () => this.r.emit('flehmen'));
  }
  on_flehmen(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      f = this.f,
      u = t - S.s;
    f.sniff = 1 - ss(S.s - 0.2, S.s + 0.3, t);
    f.curl = ss(0.45, 1.15, u) * (1 - ss(S.T - 0.35, S.T + 0.25, u));
    f.jaw += 1.5 * f.curl;
    f.shut = 0.42 * f.curl;
    f.bel = 1.4 * f.curl;
    f.ear -= 0.25 * f.curl;
    if (u > 0.9 && u < S.T) {
      this.b.c.lookY.aim(13 * n[7] * ss(0.9, 1.8, u), 3);
      this.b.c.head.to += 2.2 * dt * Math.cos(u * 1.7);
    }
    f.lick = hump(u, S.T + 0.35, S.T + 0.95) + 0.7 * hump(u, S.T + 1.0, S.T + 1.5);
  }

  // The muzzle goes softly to a point and moves there, breath by breath.
  do_nuzzle(o) {
    if (o.time) this.cue(o.time, () => this.end(0.7));
  }
  on_nuzzle(dt) {
    const n = this.noise;
    const t = this.r.t;
    const o = this.o,
      f = this.f,
      e = ss(0, 1.15, t);
    if (!this.pt) {
      this.on_sniff(dt);
      return;
    }
    const T = this.towards(o, e, 0.012, 4),
      k = ss(1, 1.6, t);
    T.y += 0.035 * k * n[9];
    this.b.lipT.set(T.x + 0.025 * k * n[8], T.y, T.z + 0.025 * k * n[7]);
    this.b.c.lookR.aim(9 * k * n[3], 4);
    f.sniff = 0.45 + 0.2 * n[6];
    f.gather = 0.35 * k * (0.5 + 0.5 * n[12]);
    f.shut = 0.3 * k;
    f.earL += 0.1;
    f.earR -= 0.1;
  }
  do_lookback(o) {
    const b = this.b;
    let a = (o.side || (coin(0.5) ? 1 : -1)) * rnd(105, 128);
    if (this.pt) {
      this.aim(this.spot(o, p1));
      a = clamp(this.ay, -135, 135);
    }
    const T = o.time ?? rnd(1.8, 3.4);
    this.q = { a };
    this.cue(0, () => {
      b.go('lookY', a, 0.95);
      b.go('neck', rnd(38, 48), 0.9);
      b.go('head', rnd(-26, -16), 0.9);
      b.go('bend', 6 * Math.sign(a), 0.9);
      b.go('lat', -0.02 * Math.sign(a), 0.9);
    });
    this.cue(0.95 + T, () => {
      b.go('lookY', 0, 1);
      b.go('bend', 0, 1);
      b.go('lat', 0, 1);
      b.go('neck', 36, 1);
    });
    this.cue(1.9 + T, () => this.end());
  }
  on_lookback() {
    this.f.earL += 0.7;
    this.f.earR += 0.7;
  }
  do_yawn() {
    const b = this.b,
      T = rnd(2.1, 2.8);
    this.q = { T, sd: rnd(-1, 1) };
    this.cue(0, () => {
      b.go('neck', b.val('neck') + 7, T * 0.42);
      b.go('head', rnd(-10, 0), T * 0.42);
      b.go('lookR', 9 * this.q.sd, T * 0.4);
    });
    this.cue(T * 0.62, () => {
      b.go('head', -30, T * 0.42);
      b.go('neck', b.val('neck') - 9, T * 0.42);
      b.go('lookR', 0, T * 0.4);
    });
    this.cue(T + 0.7, () => (this.down ? this.begin('rest', {}) : this.end()));
  }
  on_yawn(dt) {
    const t = this.r.t;
    const S = this.q,
      f = this.f,
      u = t / S.T;
    f.yawn = ss(0.05, 0.42, u) * (1 - ss(0.62, 0.95, u));
    f.shut = 0.95 * ss(0.12, 0.42, u) * (1 - ss(0.72, 1, u));
    f.bel = 1.8 * ss(0, 0.45, u) * (1 - ss(0.5, 0.95, u));
    f.jawY = 5 * S.sd * hump(u, 0.35, 0.95);
    f.ear -= 0.55 * f.yawn;
    f.lick = hump(t, S.T + 0.02, S.T + 0.55);
  }
  do_lick(o) {
    this.q = {
      n: o.n || (!this.pt && !o.flank ? 1 + ((Math.random() * 2) | 0) : 5 + ((Math.random() * 6) | 0)),
      ph: 0,
      T: 0.6,
      c: 0,
      sd: o.side || (coin(0.5) ? 1 : -1),
    };
  }
  on_lick(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      f = this.f,
      o = this.o,
      b = this.b;
    let e = 1;
    if (o.flank) {
      // its own flank
      e = ss(0, 1.5, t);
      p1.set(0.27 * S.sd, 1.02 + 0.04 * n[6], 0.0);
      this.inTrunk('spine2', p1);
      b.c.lookY.aim(122 * S.sd * e, 4);
      b.c.neck.aim(lerp(this.r.s.neck, 12, e), 4);
      b.c.head.aim(lerp(this.r.s.head, this.r.cow ? -34 : -46, e), 4);
      b.c.bend.aim(9 * S.sd * e, 4);
      b.reach(p1.x, p1.y + 0.05 * f.lick, p1.z, 0.95 * ss(0.3, 1, e));
    } else if (this.pt) {
      e = ss(0, 1, t);
      const T = this.towards(o, e, 0.02, 5);
      b.lipT.set(T.x, T.y - 0.05 + 0.1 * S.ph, T.z);
      b.c.head.aim(b.c.head.to - 5 + 10 * S.ph, 8);
    }
    if (e < 0.98) return;
    if (S.done) return;
    S.ph += dt / S.T;
    if (o.flank || this.pt) f.tongue = Math.sin(Math.PI * clamp(S.ph, 0, 1)) ** 0.7;
    else f.lick = Math.sin(Math.PI * clamp(S.ph, 0, 1));
    if (S.ph >= 1) {
      S.ph = 0;
      S.T = rnd(0.5, 0.8);
      if (++S.c >= S.n) {
        S.done = true;
        this.cue(t + 0.15, () => this.end(0.7));
      } else this.r.emit('lick');
    }
  }
  // A calf under its mother: neck low and stretched, head tilted up to the udder, a bump now and then, the tail never still.
  do_nurse() {
    this.q = { bt: 1.6, b: 9 };
    this.stand(0.05, -0.09, 0, 0.05);
  }
  on_nurse(dt) {
    const n = this.noise;
    const t = this.r.t;
    const S = this.q,
      b = this.b,
      f = this.f,
      o = this.o,
      e = ss(0, 0.9, t);
    S.b += dt;
    S.bt -= dt;
    if (S.bt < 0) {
      S.bt = rnd(1.1, 3.4);
      S.b = 0;
      S.bk = rnd(0.7, 1.2);
      this.r.emit('bump');
    }
    const bump = (S.bk || 1) * (hump(S.b, 0, 0.24) - 0.3 * hump(S.b, 0.2, 0.5)),
      suck = 0.5 + 0.5 * Math.sin(t * 11 + n[6]);
    if (this.pt) {
      const T = this.towards(o, e, 0.0, 6);
      if (o.who) {
        // with its mother's skin to feel it draws back a little and pushes up against it, not into it
        this.touch(o.me, o.who, o.at, 'teat', e);
        this.hand.nudge = 0.03 * (hump(S.b, -0.12, 0.12) + 0.6 * hump(S.b, 0.3, 0.7));
      } else b.lipT.y = T.y + 0.045 * bump;
      b.c.head.aim(clamp(this.ap + 26, -20, 40) * e + 9 * bump, 14);
    } else {
      b.c.neck.aim(lerp(this.r.s.neck, 4, e) + 6 * bump, 9);
      b.c.head.aim(lerp(this.r.s.head, 24, e) + 9 * bump, 12);
    }
    b.c.lookR.aim(19 * e * (S.sd ||= coin(0.5) ? 1 : -1) + 4 * n[5], 5);
    b.c.y.aim(-0.05 * e + 0.02 * bump, 8);
    b.c.pitch.aim(-4.5 * e + 1.5 * bump, 8);
    b.c.dx.aim(0.02 * e + 0.035 * bump, 9);
    f.jaw += (3 + 3.5 * suck) * e;
    f.gather = 0.55 * e;
    f.shut = 0.35 * e;
    f.wag = (0.75 + 0.25 * n[11]) * e;
    f.tail += 0.45 * e;
    f.earL -= 0.25;
    f.earR -= 0.25;
    S.sw = (S.sw || 0) + dt;
    if (S.sw > 1.1) {
      S.sw = rnd(-0.3, 0.2);
      this.swallow();
    }
  }
}
