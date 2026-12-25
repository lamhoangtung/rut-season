// The body of a hunter: the elk's rig walks it, this file gives it paws instead of hooves, a face that can snarl, a tail in four
// joints, and postures (stalking, sitting, lying, howling, feeding) that lie over the gait.
// What each kind of animal looks like in a posture stands in its own file as numbers: wolf-body.js, bear-body.js.
//   rig.be.stalk = 1       a posture and how much of it is wanted, 0..1. It goes there in its own time
//   rig.attack({ kind })   rig.dodge(), rig.knock(), rig.die() as for an elk
//   rig.reach = Vector3    a point in rig space the muzzle should go to, or null
//   rig.attack({ kind, to })   to = { x, y, z } seen from the body: where a paw should land. It may be moved while the paw is on its way
import { Vector3 as V3, Quaternion as Q4 } from 'three';
import { ElkRig } from './elk-anim.js';
import { Gait } from './elk-gait.js';
import { Fight } from './elk-fight.js';
import { D, AX, AY, AZ, clamp, lerp, ss, spring, wobble, wrap } from './elk-math.js';
const v1 = new V3(), v2 = new V3(), v3 = new V3(), q1 = new Q4(), q2 = new Q4(), q3 = new Q4(); // prettier-ignore

// ---- feet close to one line, and none in the way of the one beside it
class PawGait extends Gait {
  aim(L, o) {
    super.aim(L, o);
    const r = this.r,
      S = r.spec;
    if (!S || !this.moving || L.home) return o;
    const v = Math.abs(r.v),
      k = this.kind,
      one = S.track[k] * ss(0.25, 1.4, v) * (1 - Math.min(1, Math.abs(r.u) * 1.5)) * (1 - ss(0.4, 1.2, Math.abs(r.w))),
      was = k === 'run' ? 0.42 : k === 'trot' ? 0.24 : 0.14 * Math.min(1, v);
    o.x += L.n.x * (1 - one) - L.n.x * (1 - Math.max(was, 0));
    if (k === 'trot' && !L.front && !S.sole) {
      // the hind foot goes into the print of the fore foot
      const A = r.legs[L.side > 0 ? 1 : 3];
      if (A.print) {
        const b = r.toBody(A.print),
          left = Math.max(0, (1 - L.s) * (L.tw || 0.4)),
          bz = b.z - r.vS * left,
          near = 1 - ss(0.12, 0.34, Math.abs(bz - o.z));
        o.z = lerp(o.z, bz, 0.85 * near);
        o.x = lerp(o.x, b.x - r.u * left, 0.85 * near);
      }
    }
    return o;
  }
  settle(dt) {
    // sitting or lying the feet stay where the posture put them
    if ((this.r.acts?.low > 0.04 || this.r.acts?.w.rear?.w > 0.04) && !this.moving) return;
    super.settle(dt);
  }
}

// ---- blows of a hunter. Being hit, thrown and killed is the same for every animal, only what lands and how it looks differs
class Brawl extends Fight {
  attack(o = {}) {
    const r = this.r,
      S = r.spec,
      kind = o.kind || 'bite',
      M = S?.moves[kind];
    if (!M || r.dead || r.air || r.down || (r.mode && !(r.mode === 'hurt' && r.t > 0.35))) return false;
    this.letGo();
    r.mode = 'attack';
    r.t = 0;
    r.move = kind;
    r.side = Math.sign(o.side || 0) || (Math.random() < 0.5 ? 1 : -1);
    r.hit = r.charge = r.aim = r.past = false;
    r.tell = null;
    r.bracing = false;
    r.latch = 0;
    this.v0 = Math.max(0, r.v);
    this.q = { amp: 0.9 + 0.2 * Math.random(), rate: (0.95 + 0.1 * Math.random()) / (o.slow || 1), go: o.go ?? 1, wait: o.wait ?? 1 };
    if (M.paw) this.swipe(M, o.to);
    r.emit('lunge', { kind });
    return true;
  }
  // lighter and nimbler than an elk: off the mark sooner, round sooner
  steer(c, dt, inp) {
    const k = this.r.spec?.style?.nimble;
    if (k && !this.r.mode) {
      c.up *= k;
      c.dn *= k;
      c.sharp *= 1.4;
      c.wt *= 0.4 + 0.6 * k;
    }
    super.steer(c, dt, inp);
  }
  // springing back out of a bite: only once the jaws are past the point where they close (the elk's table of moves does not know these)
  dodge(o) {
    const r = this.r;
    if (r.mode === 'attack') {
      if (r.latch > 0 || r.t < (r.spec.moves[r.move]?.hit[1] ?? 9)) return false;
      r.mode = null;
      r.hit = false;
      r.grip = null;
    }
    return super.dodge(o);
  }
  // a forefoot that is lifted, swung and set down again
  swipe(M, to) {
    const r = this.r,
      i = r.side > 0 ? 1 : 3;
    M.paw(r.legs[i].n, r.side).forEach((P, k) => {
      if (!P) return;
      const e = k ? i ^ 2 : i,
        n = r.legs[e].n;
      this.step(e, { x: n.x, z: n.z + 0.06, wait: P.wait || 0, T: P.T, force: 1, path: to && M.aim && !P.fixed ? this.aimed(P, M, to) : P });
    });
  }
  // the same swing, bent so that the paw is at a certain place in the moment T0 it is meant to land
  aimed(P, { aim: T0, bend: [side, up] = [0.42, 0.3] }, to) {
    const x0 = P.x(T0),
      y0 = P.y(T0),
      z0 = P.z(T0),
      w = t => ss(0.04, T0 - 0.05, t) * (1 - ss(T0 + 0.08, T0 + 0.36, t));
    return {
      x: t => P.x(t) + w(t) * clamp(to.x - x0, -side, side),
      y: t => P.y(t) + w(t) * clamp(to.y - y0, -0.45, up),
      z: t => P.z(t) + w(t) * clamp(to.z - z0, -0.42, 0.14),
      b: P.b,
    };
  }
  impact() {
    this.r.hit = true;
  }
  step(i, o) {
    const l = this.r.spec?.lift?.[this.r.legs[i].front ? 1 : 0];
    if (l && !o.path) o = { ...o, h: Math.max(o.h ?? 0.1, l + 0.08) }; // claws have to clear the ground
    super.step(i, o);
  }
  // antlers that would throw a cow only push something as heavy as a bear; only a car does more
  knock(x, z, pw = 1, front, region, how) {
    const k = this.r.spec?.heavy;
    if (k && !this.dying && pw < 2.2) {
      pw = Math.min(1, pw * k);
      if (how) how = 'stagger';
    }
    return super.knock(x, z, pw, front, region, how);
  }
  die(...o) {
    this.dying = true;
    super.die(...o);
    this.dying = false;
  }
  blow(c, dt) {
    const r = this.r,
      M = r.spec.moves[r.move],
      q = this.q,
      hold = M.grip && r.latch > 0 && r.t >= M.grip;
    c.sharp = 60;
    // jaws that have closed on something stay there for as long as it lasts
    if (hold) {
      r.t = M.grip;
      r.latch -= dt;
    } else r.t += dt * (q.rate - 1);
    const t = r.t,
      run = (this.run || 0) * ss(M.hit[0] * 0.5, M.hit[0], t) * (1 - ss(M.hit[1] - 0.06, M.hit[1] + 0.06, t)),
      g = Math.max(M.go(t) * q.go, run);
    this.run = 0;
    r.weapon = null; // teeth and claws are counted in wolf.js and bear.js
    // nobody is at full speed in one step, and nobody stops in one
    if (hold) c.want = Math.max(0, r.grip?.v ?? 0);
    else if (M.runs)
      c.want = Math.max(
        t < M.hit[1] ? c.want : 0,
        Math.min(g, this.v0 + 3),
        this.v0 * lerp(1, M.rest ?? 0.72, ss(M.rest ? 0.4 : M.hit[1], M.rest ? 0.85 : M.T, t)),
      );
    else c.want = Math.max(g, this.v0 - (M.brake || 5) * t);
    c.up = 24;
    c.dn = M.brake ? 1.3 * M.brake : hold ? 20 : 15;
    c.wt *= t > M.hit[0] ? 0.4 : 1;
    if (t > M.T) {
      r.mode = null;
      r.hit = false;
      r.latch = 0;
      r.grip = null;
    }
  }
  pose(po, dt) {
    po.snarl = 0; // everything else is set anew by the rig in every frame, lips are not known to it
    super.pose(po, dt);
  }
  posing(po) {
    const r = this.r,
      M = r.spec.moves[r.move],
      t = r.t,
      a = this.q.amp,
      w = (po.aw = clamp(M.w(t), 0, 1)),
      s = r.side;
    po.neck = lerp(po.neck, M.neck(t), w);
    po.head = lerp(po.head, M.head(t), w);
    if (r.spec.skull && M.paw) {
      // and never a paw through its own face: the head gives way, up and to the other side
      const now = this.free(),
        soon = now + clamp(now - (this.was ?? now), -0.06, 0) * 4;
      this.was = now;
      this.duck = clamp((this.duck || 0) * 0.93 + clamp(0.06 - soon, 0, 0.1) * 60, 0, 34);
      po.neck += this.duck * w;
      po.lookY -= this.duck * 0.5 * s * w;
    }
    po.lookY += M.yaw(t) * s * w;
    po.lookR += M.roll(t) * s * w;
    po.act += M.act(t) * a * w;
    po.dx += M.dx(t) * a * w;
    po.pitch += M.pitch(t) * a * D * w;
    po.jaw = lerp(po.jaw, M.jaw(t), w);
    po.snarl = Math.max(po.snarl || 0, M.lips * w);
    po.ear = -1;
    po.nw = 26;
    if (r.latch > 0) {
      // worrying: the head shakes what it holds
      const e = r.time * 21;
      po.lookY += 9 * Math.sin(e);
      po.lookR += 11 * Math.sin(e + 0.6);
      po.dx -= 0.03;
    }
  }
  // room between the forepaws and the head, as both were a moment ago
  free() {
    const r = this.r,
      [a0, b0, ra, rb] = r.spec.skull,
      h = r.ix.head,
      a = v1.copy(r.spec.ahead).applyQuaternion(r.Q[h]),
      o = r.P[h];
    let least = 1;
    for (const i of [1, 3]) {
      const L = r.legs[i];
      for (let k = 3; k < 6; k++) {
        const p = k < 5 ? v2.copy(r.P[L.j[k]]) : v2.copy(r.P[L.j[2]]).lerp(r.P[L.j[3]], 0.6),
          x = clamp(p.sub(o).dot(a), a0, b0),
          d = p.addScaledVector(a, -x).length() - 0.08 - ra - ((rb - ra) * (x - a0)) / (b0 - a0);
        if (d < least) least = d;
      }
    }
    return least;
  }
  // a paw is thicker than a hoof: this much lies between its bones and the ground
  loose(L) {
    const K = super.loose(L);
    K.rad = this.r.spec.thick;
    return K;
  }
  // cheeks and lips lie outside the bones that are felt for
  gap() {
    return super.gap() - (this.r.spec.cheek || 0);
  }
  // The falls were made for the depth of an elk. This trunk is another one, so it goes down until its own skin lies on the ground
  prop(dt, w) {
    const was = this.soft;
    super.prop(dt, w);
    if (w < 0.5) {
      this.soft = null;
      return (this.off = (this.off || 0) * Math.exp(-14 * dt));
    }
    // shoulders, thighs and neck carry it too: on a bear they are wider than the ribs
    const r = this.r;
    this.wide ??= r.probes.filter(q => /^(scap|hum|fem|neck|hips|spine|chest)/.test(r.names[q.b]));
    let m = this.low0 ?? 9;
    for (const q of this.wide) {
      v1.copy(q.v).applyQuaternion(r.Q[q.b]).add(r.P[q.b]);
      m = Math.min(m, v1.y - r.ground(v1.x, v1.z));
    }
    this.soft = m;
    const soon = m + clamp(m - (was ?? m), -0.12, 0);
    this.off = clamp((this.off || 0) - (soon < 0 ? soon : this.fly?.air ? 0 : Math.min(soon * 0.4, 2.4 * dt)), -0.45, 0.35);
    return this.off;
  }
}

// ---- postures
const hung = (a, n, w) => ({ x: n.x * (1 - (1 - a.x) * w), z: lerp(n.z, a.z, w), y: a.y * w, b: a.b * w });
const CH = ['y', 'pitch', 'dx', 'roll'], // added to the gait
  TO = ['neck', 'head', 'jaw', 'ear', 'tail', 'curl', 'snarl', 'tongue', 'lids']; // taken over from it
class Postures {
  constructor(rig) {
    this.r = rig;
    this.w = {};
    this.low = 0; // sitting or lying: how much
    this.b = { tick() {}, pose() {} }; // others look for these on an elk
    this.b.on = false;
    this.name = null;
    this.t = 0;
    this.f = {};
    rig.be = {};
  }
  steer(c, dt) {
    const r = this.r,
      S = r.spec,
      be = r.be;
    if (!S) return;
    let down = 0,
      hold = 0;
    for (const k in S.postures) {
      const P = S.postures[k],
        want = r.dead ? 0 : clamp(be[k] || 0, 0, 1),
        o = (this.w[k] ??= { w: 0, w_v: 0, was: 0 });
      spring(o, 'w', want, (want > o.w ? P.on : P.off) || 6, dt);
      if (o.w < 0.002 && !want) o.w = o.w_v = 0;
      if (P.feet) {
        // the feet go to their places first when it settles, and come home when it rises
        if (want > 0.5 && !o.set) (o.set = true), this.lay(P.feet, P.step || 0.3);
        else if (want < 0.5 && o.set && o.w < 0.8) (o.set = false), this.lay([0, 0], P.step || 0.3);
        down = Math.max(down, o.w);
      }
      if (P.arms) {
        if (want > 0.5 && !o.arms && !r.mode) (o.arms = true), this.arms(P.arms, o);
        else if (o.arms && ((want < 0.5 && o.w < 0.03) || r.mode)) this.drop(o);
        hold = Math.max(hold, o.w);
      }
    }
    // it walks again once it has all its feet
    if (hold > 0.08) c.want = c.wt = 0;
    this.low = down;
    if (down > 0.12) {
      c.want = 0;
      c.wt = 0;
    }
  }
  // Forefeet off the ground for as long as a posture lasts: hung in front of the chest, or busy digging. They follow how far the
  // posture has got, so they are back where they stood when it is over
  arms(a, o) {
    const r = this.r;
    for (const i of [1, 3]) {
      const L = r.legs[i],
        n = { x: L.n.x, z: L.n.z },
        at = t => (o.at === t && o.leg === i ? o.p : ((o.at = t), (o.leg = i), (o.p = a.stroke ? a.stroke(L, t, o.w) : hung(a, n, ss(0.02, 0.98, o.w)))));
      r.fight.step(i, { x: n.x, z: n.z, T: 1e6, force: 0.7, path: { x: t => at(t).x, z: t => at(t).z, y: t => at(t).y, b: t => at(t).b } });
    }
  }
  drop(o) {
    o.arms = false;
    for (const i of [1, 3]) {
      const f = this.r.fight.feet[i];
      if (f?.T > 1e5) f.T = f.t;
    }
  }
  // hind and fore feet, how far ahead of where they stand
  lay(z, T) {
    const r = this.r;
    r.legs.forEach((L, i) => {
      const dz = z[L.front ? 1 : 0],
        side = z[2]?.[L.front ? 1 : 0] || 0;
      if (dz || side || Math.hypot(r.toBody(L.T).z - L.n.z, 0) > 0.12)
        r.fight.step(i, {
          x: L.n.x + L.side * side,
          z: L.n.z + dz,
          wait: (L.side > 0 ? 0 : 0.5) * T + (L.front ? 0.2 * T : 0),
          T,
          h: L.flat > 0.3 ? 0.1 : 0.06,
          force: 0.3,
        });
    });
  }
  get up() {
    return this.low < 0.1;
  }
  pose(po, dt) {
    const r = this.r,
      S = r.spec;
    if (!S) return;
    this.t += dt;
    const { W, T, R, amt } = po,
      m = r.mode,
      C = S.carry,
      A = r.alert * (1 - amt * 0.6),
      calm = m ? 0 : 1;
    if (calm) {
      // how the head is carried at each pace, and the slow life of an animal that only stands there
      const n = (this.n ??= { a: 0, b: 0, t: 0 }),
        still = Math.max(0, 1 - W - T - R);
      if ((n.t -= dt) < 0) (n.t = 1.2 + 3.4 * Math.random()), (n.to = [(Math.random() - 0.5) * 9, (Math.random() - 0.5) * 8]);
      spring(n, 'a', n.to[0], 2.6, dt);
      spring(n, 'b', n.to[1], 3, dt);
      po.neck = C.stand[0] * still + C.walk[0] * W + C.trot[0] * T + C.run[0] * R + n.a * still * (1 - A) + C.alert[0] * A;
      po.head = C.stand[1] * still + C.walk[1] * W + C.trot[1] * T + C.run[1] * R + n.b * still + C.alert[1] * A;
      const h = r.hurt,
        low = Math.max(0.8 * h.neck, 0.5 * h.head, 1 - (r.vigor ?? 1));
      po.neck -= 16 * low;
      po.lookY += C.swing * W * Math.sin(6.283 * r.phase) * (1 - A);
      po.roll += (C.rollW || 0) * W * Math.sin(6.283 * r.phase) * D;
    }
    po.ear = Math.max(-1, Math.min(1, po.ear + 0.5 * A));
    po.tail = C.tail[0] * (1 - T - R) + C.tail[1] * T + C.tail[2] * R + 8 * A;
    po.curl = 0;
    po.tongue = 0;
    po.lids = 0;
    // heat goes out through the mouth
    const pant = (this.pant = lerp(this.pant || 0, clamp((r.v - 5) / 8 + (1 - (r.vigor ?? 1)) * 0.9, 0, 1), 1 - Math.exp(-(r.v > 5 ? 0.35 : 0.09) * dt)));
    if (!r.dead) {
      po.jaw += 15 * pant + 2.2 * pant * Math.sin(r.time * 24);
      po.tongue = pant;
      po.bel += pant * 0.7 * Math.sin(r.time * 24);
    }
    // the head of somebody who strikes with his paws belongs to the blow, not to the threat before it
    const own = m === 'attack' && S.skull ? 1 - (po.aw || 0) : 1;
    for (const k in S.postures) {
      const w = (this.w[k]?.w || 0) * own;
      if (!w) continue;
      const P = S.postures[k],
        f = P.live?.(r, this.t, w) || null;
      for (const c of CH) {
        const x = (P[c] || 0) + (f?.[c] || 0);
        if (x) po[c] += c === 'pitch' || c === 'roll' ? x * w * D : x * w;
      }
      for (const c of TO) if (P[c] != null || f?.[c] != null) po[c] = lerp(po[c] || 0, (P[c] ?? po[c] ?? 0) + (f?.[c] || 0), w);
      if (f?.lookY) po.lookY += f.lookY * w;
      if (f?.lookR) po.lookR += f.lookR * w;
      if (P.nw) po.nw = lerp(po.nw || 8, P.nw, w);
    }
    this.flat(dt);
    if (r.reach && !r.dead) this.stretch(po, dt);
    else this.err = 0;
    void AY;
  }
  // how far each foot lies on its heel: the bear's hind feet always, a wolf's when it sits
  flat(dt) {
    const r = this.r,
      S = r.spec;
    for (const L of r.legs) {
      let to = S.sole ? S.sole[L.front ? 1 : 0] * (L.swing || r.air ? 1 - ss(0, 0.25, L.s) + ss(0.72, 1, L.s) : 1 - ss(0.62, 0.95, r.moving ? L.u : 0)) : 0;
      for (const k in S.postures) {
        const P = S.postures[k];
        if (P.flat) to = Math.max(to, P.flat[L.front ? 1 : 0] * ss(0.05, 0.9, this.w[k]?.w || 0));
      }
      if (r.dead) to = 0;
      L.flat = (L.flat ?? to) + (to - (L.flat ?? to)) * (1 - Math.exp(-22 * dt));
      if (L.flat < 1e-3) L.flat = 0;
    }
  }
  // the muzzle goes to a point: neck and head follow what is still missing, a little each frame
  stretch(po, dt) {
    const r = this.r,
      f = this.f,
      m = r.muzzle(v1),
      yaw = r.yaw,
      s = Math.sin(yaw),
      c = Math.cos(yaw),
      dx = r.reach.x - m.x,
      dz = r.reach.z - m.z,
      left = dx * c - dz * s,
      up = r.reach.y - m.y,
      ahead = dx * s + dz * c,
      k = 1 - Math.exp(-14 * dt);
    this.err = Math.hypot(dx, up, dz);
    f.y = clamp((f.y || 0) + clamp(left, -0.4, 0.4) * 95 * k, -62, 62);
    f.n = clamp((f.n || 0) + clamp(up, -0.4, 0.4) * 80 * k, -70, 60);
    f.d = clamp((f.d || 0) + clamp(ahead, -0.3, 0.3) * 0.4 * k, -0.1, 0.2);
    po.lookY += f.y;
    po.neck += f.n;
    po.head += f.n * 0.35;
    po.dx += f.d;
    f.on = r.time;
  }
  start(name, o) {
    void o;
    if (this.r.spec?.postures[name]) this.r.be[name] = 1;
    return !!this.r.spec?.postures[name];
  }
  stop() {
    for (const k in this.r.be) this.r.be[k] = 0;
    this.f = {};
  }
  bugle() {
    return this.start('howl');
  }
}

// ---- the face, and the tail
class Muzzle {
  constructor(rig) {
    this.r = rig;
    this.x = { jaw: 0, lip: 0, nose: 0, ear: 0, tail: 20, curl: 0, wag: 0, ton: 0, lid: 0, blink: 0 };
    this.next = 2;
    this.flick = [0, 0];
    const i = n => rig.ix[n];
    this.soft = ['lipUL', 'lipUR', 'lipD', 'nosL', 'nosR', 'tongue1', 'tongue2', 'tongue3'].map(i).filter(q => q != null);
  }
  solve(po, dt) {
    const r = this.r,
      S = r.spec,
      X = this.x;
    if (!S) return;
    const F = S.face,
      sn = clamp(po.snarl || 0, 0, 1),
      t = r.time;
    // jaw in degrees of opening: 0 = shut
    const shiver = sn > 0.3 ? 0.9 * sn * Math.sin(t * 61) : 0;
    spring(X, 'jaw', clamp(po.jaw + 5 * sn, 0, F.gape), r.mode === 'attack' ? 46 : 20, dt);
    spring(X, 'lip', sn, 16, dt);
    spring(X, 'nose', sn, 12, dt);
    spring(X, 'ear', clamp(po.ear - 0.9 * sn, -1, 1), 11, dt);
    spring(X, 'ton', po.tongue || 0, 7, dt);
    const open = X.jaw + shiver * 0.4;
    r.kid('jaw', q3.setFromAxisAngle(AX, open * D - r.jawRest - F.shut * D));
    // lips drawn up off the teeth, wrinkles over the nose
    const hd = r.ix.head,
      up = S.up, // out of the forehead, in the frame of the skull
      ah = S.ahead;
    for (const [n, side] of [
      ['lipUL', 1],
      ['lipUR', -1],
    ]) {
      // prettier-ignore
      r.kid(n, q3.setFromAxisAngle(ah, -side * 0.12 * X.lip));
      r.P[r.ix[n]].add(
        v1
          .copy(up)
          .multiplyScalar(F.lift * X.lip)
          .addScaledVector(ah, -0.45 * F.lift * X.lip)
          .applyQuaternion(r.Q[hd]),
      );
    }
    for (const [n, side] of [
      ['nosL', 1],
      ['nosR', -1],
    ]) {
      // prettier-ignore
      const sniff = this.sniff ? 0.0016 * Math.sin(t * 30) : 0;
      r.kid(n, q3.identity());
      r.P[r.ix[n]].add(
        v1
          .copy(up)
          .multiplyScalar(0.007 * X.nose + sniff)
          .addScaledVector(AX, side * (0.0025 * X.nose + sniff))
          .applyQuaternion(r.Q[hd]),
      );
    }
    this.maw(open);
    r.kid('throat', q3.identity());
    // eyes and lids
    if ((this.next -= dt) < 0) (this.next = 1.6 + 4 * Math.random()), (X.blink = 1);
    X.blink = Math.max(0, X.blink - dt * 6.5);
    const shut = r.dead ? 0.55 * ss(1.5, 4, r.t) : Math.max(Math.sin(Math.PI * Math.min(1, X.blink)), po.lids || 0, r.blink || 0);
    r.blink = Math.max(0, (r.blink || 0) - dt * 6);
    spring(X, 'lid', shut + 0.12 * sn, 60, dt);
    const look = clamp((r.lookAt != null ? wrap(r.lookAt - r.yaw) - (r.s.look || 0) : 0) * 0.3, -0.25, 0.25);
    for (const [q, side] of [
      ['L', 1],
      ['R', -1],
    ]) {
      // prettier-ignore
      r.kid('eye' + q, q3.setFromAxisAngle(up, look));
      r.kid('lid' + q, q3.setFromAxisAngle(v2.copy(S.hinge).multiply(v3.set(1, side, side)), -(F.lid * (1 - X.lid)) * D));
      // ears: forward when it listens, flat when it threatens or fears, and never quite still
      const k = side > 0 ? 0 : 1;
      if (Math.random() < dt * 0.25 && !r.dead) this.flick[k] = 1;
      this.flick[k] = Math.max(0, this.flick[k] - dt * 5);
      const e = X.ear,
        back = Math.max(0, -e),
        a = F.ear[0] * back + F.ear[1] * Math.max(0, e) + 16 * Math.sin(Math.PI * this.flick[k]);
      r.kid(
        'ear' + q,
        q3
          .setFromAxisAngle(up, side * (F.ear[2] * back + 10 * Math.sin(Math.PI * this.flick[k])) * D)
          .multiply(q1.setFromAxisAngle(AX, a * D))
          .multiply(q2.setFromAxisAngle(ah, -side * F.ear[3] * back * D)),
      );
    }
    this.tail(po, dt);
  }
  // the lower lip, and the tongue: it lies in the mouth, hangs over the lower teeth when it pants
  maw(open) {
    const r = this.r,
      X = this.x,
      F = r.spec.face,
      up = r.spec.up,
      ah = r.spec.ahead,
      pt = X.ton,
      lap = 3 * pt * Math.sin(r.time * 24);
    r.kid('lipD', q3.identity());
    r.P[r.ix.lipD].add(
      v1
        .copy(up)
        .multiplyScalar((F.chin || 0) * (1 - ss(0, 5, open)) * (1 - X.lip) - 0.006 * X.lip - 0.0012 * Math.min(8, open))
        .applyQuaternion(r.Q[r.ix.jaw]),
    );
    r.kid('tongue1', q3.setFromAxisAngle(AX, (-3 * pt - 0.1 * open) * D));
    r.kid('tongue2', q3.setFromAxisAngle(AX, (4 * pt + lap) * D));
    r.kid('tongue3', q3.setFromAxisAngle(AX, (34 * pt + lap) * D));
    for (const [n, k] of [['tongue2', 0.016], ['tongue3', 0.024]]) r.P[r.ix[n]].add(v1.copy(ah).multiplyScalar(k * pt).applyQuaternion(r.Q[r.ix.jaw])); // prettier-ignore
  }
  // Its lower teeth are about to go into somebody it does not mean to bite: the jaw gives way. inside(point) = are they there?
  clench(tips, inside) {
    const r = this.r,
      X = this.x,
      J = r.ix.jaw;
    for (let i = 0; i < 6 && X.jaw > 1; i++) {
      if (!tips.some(t => inside(v1.copy(t).applyQuaternion(r.Q[J]).add(r.P[J])))) return;
      X.jaw = Math.max(1, X.jaw - 6);
      X.jaw_v = 0;
      r.kid('jaw', q3.setFromAxisAngle(AX, X.jaw * D - r.jawRest - r.spec.face.shut * D));
      this.maw(X.jaw);
    }
  }
  // each joint follows the one above it a little later, so the end trails behind
  tail(po, dt) {
    const r = this.r,
      X = this.x,
      s = r.s,
      F = r.spec.face,
      hang = r.dead ? 0 : (po.tail ?? 20);
    spring(X, 'tail', hang, 6, dt);
    spring(X, 'curl', po.curl || 0, 6, dt);
    X.sw = (X.sw || 0) + dt * (2 + 5 * r.amt);
    const sway = (r.dead ? 0 : 1) * (F.wag || 0) * (3 + 3 * r.amt) * Math.sin(X.sw) - clamp(r.w, -2, 2) * 9,
      bob = clamp(-(s.cvV || 0) * 7, -9, 9);
    const T = (this.T ??= [0, 0, 0, 0].map(() => ({ p: 0, y: 0, up: 0 })));
    let i = 0;
    for (const n of F.tail) {
      if (r.ix[n] == null) break;
      const o = T[i],
        k = 1 - i * 0.16;
      wobble(o, 'p', X.tail * F.share[i] + X.curl * (i ? 1 : 0.2) + bob * 0.45, 13 * k, 0.42, dt);
      wobble(o, 'y', sway * (0.5 + 0.28 * i), 10 * k, 0.4, dt);
      r.kid(
        n,
        q3
          .setFromAxisAngle(AX, clamp(o.p + o.up, -75, 85) * D)
          .multiply(q1.setFromAxisAngle(AY, clamp(o.y, -34, 34) * D))
          .multiply(q2.setFromAxisAngle(AZ, clamp(o.y, -34, 34) * 0.5 * D)),
      );
      // it lies down on the ground instead of going into it: a joint that carries a low end is turned up a little each frame
      const me = r.ix[n],
        next = r.ix[F.tail[i + 1]],
        end = next == null ? v2.copy(r.off[me]).multiplyScalar(1.15) : v2.copy(r.off[next]),
        l = end.length();
      end.applyQuaternion(r.Q[me]).add(r.P[me]);
      const free = end.y - r.ground(end.x, end.z) - F.brush[i],
        a = (free / l) * 57.3;
      o.up = clamp(o.up - (a < 0 ? Math.max(a * 0.9, -700 * dt) : Math.min(a * 0.35, 60 * dt)), 0, 120);
      i++;
    }
  }
  apply(bones) {
    const r = this.r;
    for (const i of this.soft) {
      const p = r.par[i];
      bones[i].position.copy(r.P[i]).sub(r.P[p]).applyQuaternion(q3.copy(r.Q[p]).invert());
    }
  }
}

export class BeastRig extends ElkRig {
  constructor(meta, spec, opt = {}) {
    super(meta, { ...opt, style: { ...spec.style, ...opt.style } });
    this.spec = spec;
    this.kind = spec.kind;
    this.gait = new PawGait(this);
    this.fight = new Brawl(this);
    this.acts = new Postures(this);
    this.face = new Muzzle(this);
    this.reach = null;
    this.place(opt.x || 0, opt.z || 0, this.yaw);
  }
  // the point between the front teeth
  muzzle(o) {
    const i = this.ix.head;
    return o.copy(this.spec.bite).applyQuaternion(this.Q[i]).add(this.P[i]);
  }
  // a paw under load spreads flat on the ground; then the heel comes up and it rolls over its toes
  standLeg(L, dt) {
    super.standLeg(L, dt);
    if (!this.spec || L.rk > 0.01) return;
    const x = L.F - 0.28,
      give = (27 * x) / (1 + 0.25 * Math.max(0, x)),
      k = 1 - Math.exp(-(this.moving ? 45 + 4 * Math.abs(this.v) : 14) * dt);
    // the elk's fetlock sinks; toes on the ground hardly do
    L.past += give * D * k * 0.94;
    L.beta *= 1 - 0.3 * k;
  }
  swingLeg(L, dt) {
    // how high the joints alone would have carried this foot a moment ago
    const wl = L.wl || 0,
      free = L.swing && L.s > 0.02 && wl < 0.97 && L.hs != null ? (L.hs - (L.yp || 0) * wl) / (1 - wl) : 0,
      rise = free - (L.free ?? free);
    super.swingLeg(L, dt);
    if (!this.spec) return;
    L.free = free;
    // A heavy animal that brakes does not throw its feet up to its hip. There the leg would point straight back and could tip over sideways
    const top = this.spec.high;
    if (top) {
      const y = free + Math.max(0, rise),
        most = y < top[0] ? y : top[0] + (top[1] - top[0]) * (1 - Math.exp((top[0] - y) / (top[1] - top[0])));
      if (y > most && y > L.yp + 0.05) L.wl = Math.max(L.wl, clamp((y - most) / (y - L.yp), 0, 1));
    }
    // long claws need more room under them than a hoof
    const lift = this.spec.lift?.[L.front ? 1 : 0];
    if (lift) L.cl += (lift + (L.up || 0)) * ss(0, 0.22, L.s) * (1 - ss(0.62, 0.95, L.s));
    if (!this.moving) return;
    // feet that walk on one line go round the leg that stands there
    const out = L.side * this.spec.round * Math.sin(Math.PI * clamp(L.s, 0, 1)) * ss(0.3, 1.5, Math.abs(this.v));
    L.T.x += Math.cos(this.yaw) * out;
    L.T.z -= Math.sin(this.yaw) * out;
  }
  limb(L, hips, ch, dt) {
    super.limb(L, hips, ch, dt);
    if (!this.spec || (L.fk && L.fk.w > 0)) return;
    if (L.flat > 0 || this.spec.sole?.[L.front ? 1 : 0]) this.heel(L, L.flat);
    if (this.spec.claw) this.claws(L, dt);
  }
  // Claws lie on the ground when the foot rolls off over them, they do not go into it: the toes bend up as far as it takes. In the air
  // the whole foot is carried higher, by what was missing a moment ago
  claws(L, dt) {
    const i = L.j[4],
      t = v1;
    let deep = -9;
    for (const c of this.spec.claw[L.front ? 1 : 0]) {
      v2.set(L.side * c[0], c[1], c[2]).applyQuaternion(this.Q[i]);
      const d = this.ground(this.P[i].x + v2.x, this.P[i].z + v2.z) + c[3] - this.P[i].y - v2.y;
      if (d > deep) (deep = d), t.copy(v2);
    }
    if (L.swing && L.s < 0.9) L.up = clamp((L.up || 0) * Math.exp(-3 * dt) + Math.max(0, deep) * 0.5, 0, 0.14);
    else L.up = 0;
    if (deep <= 0) return;
    const ahead = t.x * Math.sin(this.yaw) + t.z * Math.cos(this.yaw),
      l = Math.hypot(t.y, ahead),
      now = Math.atan2(t.y, ahead);
    if (now < -1.75) return; // folded back under the wrist
    const to = Math.asin(clamp((t.y + deep) / l, -1, 1));
    this.Q[i].multiply(q2.setFromAxisAngle(AX, clamp(now - to, -1.4, 0)));
  }
  // the foot down to its heel: the long foot bone is laid towards the ground and the two bones above it find their places between
  // hip and heel. q = 0 leaves the leg as it was
  heel(L, q) {
    const P = this.P,
      Q = this.Q,
      j = L.j,
      // where the ball of the foot has to be
      T = v1.copy(L.f2h).applyQuaternion(Q[j[3]]).add(v2.copy(L.h2t).applyQuaternion(Q[j[4]])).add(L.T),
      pre = q1.copy(Q[j[0]]).multiply(q2.setFromAxisAngle(AX, -L.dl[0])),
      inv = q3.copy(pre).invert(),
      A = P[j[0]],
      f = v2.copy(T).sub(A).applyQuaternion(inv);
    // angle of a direction in the plane of the leg: 0 = down, + = forward
    const now = Math.PI - L.a[2] - L.dl[2],
      down = v3.set(0, -1, 0).applyQuaternion(inv), // the way to the ground, seen in that plane
      g = Math.atan2(down.z, -down.y),
      lie = g + (this.spec.lie?.[L.front ? 1 : 0] ?? (L.front ? 82 : 83)) * D,
      soft = now + clamp(wrap(lie - now), -2.4, 2.4) * q,
      ball = T.y - this.ground(T.x, T.z),
      // and never lower than where it lies when the animal stands: a leg folded under a low body would push the heel into the ground
      sole = this.spec.heel?.[L.front ? 1 : 0],
      high = sole == null ? null : sole + 0.4 * Math.max(0, ball - 0.08), // with the toes up the pad of the heel is the lowest part
      room = high == null ? 9 : Math.acos(clamp((high - ball) / L.l[2], -1, 1)),
      flat = room < 9 && Math.abs(wrap(soft - g)) > room ? g + Math.sign(wrap(soft - g)) * room : soft,
      a = L.l[0],
      b = L.l[1],
      // a leg at full stretch lifts its heel, so that the toes stay where they are
      h = Math.hypot(f.y, f.z),
      line = Math.atan2(f.z, -f.y),
      open = Math.acos(clamp((h * h + L.l[2] * L.l[2] - (a + b - 0.012) ** 2) / (2 * h * L.l[2]), -1, 1)),
      to = Math.abs(wrap(flat - line)) > open ? line + Math.sign(wrap(flat - line)) * open : flat,
      fold = Math.abs(a - b) + 0.06,
      least = lerp(Math.min(fold, P[j[2]].distanceTo(A)), fold, q), // in the air it folds as far as the gait wants it
      y0 = f.y + Math.cos(to) * L.l[2],
      z0 = f.z - Math.sin(to) * L.l[2],
      // the heel, along the ground and below the hip. A leg that cannot fold any further pushes the foot along, not into the ground
      sg = Math.sin(g),
      cg = Math.cos(g),
      deep = z0 * sg - y0 * cg,
      far = z0 * cg + y0 * sg,
      push = (far < -0.05 ? -1 : 1) * Math.sqrt(Math.max(0, least * least - deep * deep)),
      // in the air there is room below, and a foot that swings through under the hip must not jump from one side to the other
      on = Math.hypot(y0, z0) < least ? (L.swing ? lerp(far, push, ss(0, 0.2, Math.abs(far + 0.05))) : push) : far,
      hz = deep * sg + on * cg,
      hy = on * sg - deep * cg,
      d = clamp(Math.hypot(hy, hz), least, a + b - 0.004),
      dir = Math.atan2(hz, -hy),
      up = Math.acos(clamp((a * a + d * d - b * b) / (2 * a * d), -1, 1)),
      lo = Math.acos(clamp((b * b + d * d - a * a) / (2 * b * d), -1, 1)),
      s = L.front ? -1 : 1, // elbows point back, knees forward
      t0 = dir + s * up,
      t1 = dir - s * lo;
    const w = [t0, t1, to];
    for (let k = 0; k < 3; k++) {
      L.dl[k] = wrap(Math.PI - L.a[k] - w[k]);
      Q[j[k]].copy(pre).multiply(q2.setFromAxisAngle(AX, L.dl[k]));
      if (k < 2)
        P[j[k + 1]]
          .copy(this.off[j[k + 1]])
          .applyQuaternion(Q[j[k]])
          .add(P[j[k]]);
    }
    P[j[3]].copy(this.off[j[3]]).applyQuaternion(Q[j[2]]).add(P[j[2]]);
    P[j[4]].copy(this.off[j[4]]).applyQuaternion(Q[j[3]]).add(P[j[3]]);
  }
}
