// One elk's solid shape in the pose it has right now: points on its skin that feel for others, its antlers, and the answer to
// "how deep is this point inside you, and which way is out?". Everything here is in world metres.
import { Quaternion as Q4, Vector3 as V3 } from 'three';
import { hullOf, shaping, shaped, wildReady, pace, HEAD, NECK, TRUNK, LEG } from './elk-hull.js';
export { shaping, shaped, wildReady, pace, HEAD, NECK, TRUNK, LEG };
export const GROUPS = 7,
  PIECE = 8, // so many points of an antler go together
  UNIT = 0.0025,
  CELL = 0.025;
const NEAR = 0.02, // how close boxes may come before anybody looks closer
  WIDE = 0.05; // the same when everything near is wanted, not only what touches

// Once for every shape: which balls carry each skin point (0: none), and the points of the antlers in short pieces with a ball around each
function sorted(h) {
  if (!h.own) {
    const { n, bone, w } = h.touch,
      at = new Uint8Array(256),
      own = (h.own = new Uint8Array(n * 2));
    h.round.forEach((b, i) => (at[b.b] = i + 1));
    for (let i = 0; i < n; i++) {
      own[i * 2] = at[bone[i * 4]];
      own[i * 2 + 1] = w[i * 4 + 1] < 0.05 ? own[i * 2] : at[bone[i * 4 + 1]];
    }
  }
  const H = h.horns;
  if (H && !H.piece) {
    const B = H.ball,
      m = Math.ceil(H.n / PIECE),
      P = (H.piece = new Float32Array(m * 4));
    for (let k = 0; k < m; k++) {
      const e = Math.min(H.n, (k + 1) * PIECE);
      for (let a = 0; a < 3; a++) {
        let lo = 9,
          hi = -9;
        for (let i = k * PIECE; i < e; i++) (lo = Math.min(lo, B[i * 4 + a])), (hi = Math.max(hi, B[i * 4 + a]));
        P[k * 4 + a] = (lo + hi) / 2;
      }
      for (let i = k * PIECE; i < e; i++)
        P[k * 4 + 3] = Math.max(P[k * 4 + 3], B[i * 4 + 3] + Math.hypot(B[i * 4] - P[k * 4], B[i * 4 + 1] - P[k * 4 + 1], B[i * 4 + 2] - P[k * 4 + 2]));
    }
  }
  return h;
}

let count = 0;
export class Form {
  constructor(E) {
    const r = (this.r = E.e.rig),
      h = (this.hull = sorted(hullOf(E.e)));
    this.E = E;
    this.s = E.s;
    r.shape = h; // a fall ends on this skin
    this.F = new Float64Array(r.n * 12); // offset from a joint at rest -> world
    this.I = new Float64Array(r.n * 12); // world -> place in the resting body
    this.p = new Float32Array(h.touch.n * 3);
    this.ready = new Uint8Array(GROUPS);
    // the points that were close to the other one when all of them were last looked at: while two are pushed apart only these are asked
    this.live = new Uint16Array(h.touch.n);
    this.lives = new Uint16Array(GROUPS);
    this.masks = new Uint8Array(GROUPS + 1);
    this.deaf = false; // its ears are left out: laid back for a blow, or between locked antlers
    this.old = false; // the neck was turned since the pose was read
    this.went = 0; // how far it has been pushed altogether, in metres
    this.bent = 0; // and how much its neck was turned, radians times its size
    this.base = new Float64Array(GROUPS * 2 + 2); // where both stood when the points of each part were last looked at
    this.wide = false;
    this.c = new Float32Array(h.round.length * 4);
    this.hot = new Uint8Array(h.round.length + 1); // which balls are near the other one
    this.box = new Float32Array(GROUPS * 6);
    this.all = new Float32Array(6);
    this.horn = E.e.antlers && h.horns;
    if (this.horn) {
      this.hp = new Float32Array(this.horn.n * 3);
      this.was = new Float32Array(this.horn.n * 3); // a frame ago
      this.pc = new Float32Array((this.horn.piece.length / 4) * 3); // the middles of its pieces, and a frame ago
      this.pw = new Float32Array(this.pc.length);
      this.hs = new Float32Array(this.horn.seg.length);
      this.hc = new Float32Array(this.horn.branch.length * 3);
      this.hb = new Float32Array(4);
      this.tine = new Uint16Array(this.horn.n);
      this.trail = new Uint8Array(this.horn.n); // points that came close on their way through the last frame
      this.tined = 0;
    }
    // everything that hangs on the neck and turns with it
    const below = j => {
      const o = [j];
      for (let i = j + 1; i < r.n; i++) if (o.includes(r.par[i])) o.push(i);
      return o;
    };
    this.id = count++;
    this.ver = 0; // goes up whenever the shape moves
    this.clear = new Map(); // whom it did not touch, and how both stood then
    this.stuck = new Map(); // whom it could not be freed from, and in which frame
    this.neck = ['neck1', 'neck2', 'neck3', 'head'].map(n => below(r.ix[n]));
    this.by = [];
    h.balls.forEach((b, i) => (this.by[b.g] ??= []).push(i));
    this.bone = Uint8Array.from(h.balls, b => b.b);
    this.x = this.z = NaN;
  }
  // reads the pose off the rig. Points are only worked out for the parts somebody comes near to
  take() {
    if (!this.old || this.x !== this.r.pos.x || this.z !== this.r.pos.z) this.went += 9; // a new pose: whatever was known is void
    const { r, s, F, I } = this,
      ox = (this.E.sx || 0) / s, // pushed this far already, the rig does not know yet
      oz = (this.E.sz || 0) / s;
    for (let i = 0; i < r.n; i++) {
      const { x, y, z, w } = r.Q[i],
        px = r.P[i].x + ox,
        py = r.P[i].y,
        pz = r.P[i].z + oz,
        R = r.rest[i],
        a = i * 12,
        r0 = 1 - 2 * (y * y + z * z),
        r1 = 2 * (x * y - z * w),
        r2 = 2 * (x * z + y * w),
        r3 = 2 * (x * y + z * w),
        r4 = 1 - 2 * (x * x + z * z),
        r5 = 2 * (y * z - x * w),
        r6 = 2 * (x * z - y * w),
        r7 = 2 * (y * z + x * w),
        r8 = 1 - 2 * (x * x + y * y);
      F[a] = r0 * s;
      F[a + 1] = r1 * s;
      F[a + 2] = r2 * s;
      F[a + 3] = px * s;
      F[a + 4] = r3 * s;
      F[a + 5] = r4 * s;
      F[a + 6] = r5 * s;
      F[a + 7] = py * s;
      F[a + 8] = r6 * s;
      F[a + 9] = r7 * s;
      F[a + 10] = r8 * s;
      F[a + 11] = pz * s;
      I[a] = r0 / s;
      I[a + 1] = r3 / s;
      I[a + 2] = r6 / s;
      I[a + 3] = R.x - r0 * px - r3 * py - r6 * pz;
      I[a + 4] = r1 / s;
      I[a + 5] = r4 / s;
      I[a + 6] = r7 / s;
      I[a + 7] = R.y - r1 * px - r4 * py - r7 * pz;
      I[a + 8] = r2 / s;
      I[a + 9] = r5 / s;
      I[a + 10] = r8 / s;
      I[a + 11] = R.z - r2 * px - r5 * py - r8 * pz;
    }
    this.ver++;
    this.old = this.sharp = false;
    this.ready.fill(0);
    this.boxes();
    this.x = r.pos.x;
    this.z = r.pos.z;
    this.hy = r.P[r.ix.head].y;
    this.hx = r.P[r.ix.head].x;
    return this;
  }
  fresh() {
    const r = this.r;
    return !this.old && this.x === r.pos.x && this.z === r.pos.z && this.hy === r.P[r.ix.head].y && this.hx === r.P[r.ix.head].x;
  }
  boxes() {
    const { F, hull, c, box, all, s } = this;
    for (let g = 0; g < GROUPS; g++)
      for (let a = 0; a < 3; a++) {
        box[g * 6 + a] = 1e9;
        box[g * 6 + 3 + a] = -1e9;
      }
    all[0] = all[1] = all[2] = 1e9;
    all[3] = all[4] = all[5] = -1e9;
    for (let i = 0; i < hull.round.length; i++) {
      const b = hull.round[i],
        m = b.b * 12,
        R = (c[i * 4 + 3] = b.r * s),
        k = b.g * 6;
      for (let a = 0; a < 3; a++) {
        const v = (c[i * 4 + a] = F[m + a * 4] * b.x + F[m + a * 4 + 1] * b.y + F[m + a * 4 + 2] * b.z + F[m + a * 4 + 3]);
        if (v - R < box[k + a]) box[k + a] = v - R;
        if (v + R > box[k + 3 + a]) box[k + 3 + a] = v + R;
        if (v - R < all[a]) all[a] = v - R;
        if (v + R > all[a + 3]) all[a + 3] = v + R;
      }
    }
    if (this.horn) this.antlers();
  }
  antlers() {
    const { F, horn, hs, hc, hb, r, all } = this,
      m = r.ix.head * 12,
      S = horn.seg;
    for (let i = 0; i < S.length; i += 4) {
      for (let a = 0; a < 3; a++) hs[i + a] = F[m + a * 4] * S[i] + F[m + a * 4 + 1] * S[i + 1] + F[m + a * 4 + 2] * S[i + 2] + F[m + a * 4 + 3];
      hs[i + 3] = S[i + 3] * this.s;
    }
    for (let i = 0; i < horn.branch.length; i++) {
      const b = horn.branch[i];
      for (let a = 0; a < 3; a++) hc[i * 3 + a] = F[m + a * 4] * b.x + F[m + a * 4 + 1] * b.y + F[m + a * 4 + 2] * b.z + F[m + a * 4 + 3];
    }
    for (let a = 0; a < 3; a++) {
      hb[a] = F[m + a * 4] * horn.x + F[m + a * 4 + 1] * horn.y + F[m + a * 4 + 2] * horn.z + F[m + a * 4 + 3];
      if (hb[a] - horn.r * this.s < all[a]) all[a] = hb[a] - horn.r * this.s;
      if (hb[a] + horn.r * this.s > all[a + 3]) all[a + 3] = hb[a] + horn.r * this.s;
    }
    hb[3] = horn.r * this.s;
  }
  // the many points along the antlers, only worked out when there is something near them
  tips() {
    const { F, horn, hp, r } = this;
    if (this.sharp) return hp;
    this.sharp = true;
    const m = r.ix.head * 12,
      B = horn.ball,
      P = horn.piece,
      pc = this.pc;
    for (let k = 0; k * 3 < pc.length; k++)
      for (let a = 0; a < 3; a++)
        pc[k * 3 + a] = F[m + a * 4] * P[k * 4] + F[m + a * 4 + 1] * P[k * 4 + 1] + F[m + a * 4 + 2] * P[k * 4 + 2] + F[m + a * 4 + 3];
    for (let i = 0; i < horn.n; i++)
      for (let a = 0; a < 3; a++)
        hp[i * 3 + a] = F[m + a * 4] * B[i * 4] + F[m + a * 4 + 1] * B[i * 4 + 1] + F[m + a * 4 + 2] * B[i * 4 + 2] + F[m + a * 4 + 3];
    return hp;
  }
  // remembers where the antlers are, to follow their way through the next frame
  mark() {
    this.was.set(this.tips());
    this.pw.set(this.pc);
  }
  // which of its balls come within m metres of those parts of another
  warm(o, mask, m) {
    const { c, hot } = this,
      d = o.c,
      L = o.hull.round;
    hot[0] = 1;
    for (let i = 0; i + 1 < hot.length; i++) {
      const x = c[i * 4],
        y = c[i * 4 + 1],
        z = c[i * 4 + 2],
        r = c[i * 4 + 3] + m;
      let on = 0;
      for (let j = 0; j < L.length && !on; j++) {
        if (!(mask & (1 << L[j].g))) continue;
        const u = d[j * 4] - x,
          v = d[j * 4 + 1] - y,
          w = d[j * 4 + 2] - z,
          R = r + d[j * 4 + 3];
        if (u * u + v * v + w * w < R * R) on = 1;
      }
      hot[i + 1] = on;
    }
  }
  // the same for one piece of its antlers. swept: on its whole way through the last frame, while the other one went by mx, mz
  hits(k, o, mask, m, swept, mx, mz) {
    const { pc, pw, horn } = this,
      d = o.c,
      L = o.hull.round,
      x = pc[k * 3],
      y = pc[k * 3 + 1],
      z = pc[k * 3 + 2],
      r = horn.piece[k * 4 + 3] * this.s + m,
      dx = swept ? pw[k * 3] + mx - x : 0,
      dy = swept ? pw[k * 3 + 1] - y : 0,
      dz = swept ? pw[k * 3 + 2] + mz - z : 0,
      ll = dx * dx + dy * dy + dz * dz;
    for (let j = 0; j < L.length; j++) {
      if (!(mask & (1 << L[j].g))) continue;
      const u = d[j * 4] - x,
        v = d[j * 4 + 1] - y,
        w = d[j * 4 + 2] - z,
        R = r + d[j * 4 + 3],
        t = ll > 0 ? Math.max(0, Math.min(1, (u * dx + v * dy + w * dz) / ll)) : 0,
        e = u - dx * t,
        f = v - dy * t,
        g = w - dz * t;
      if (e * e + f * f + g * g < R * R) return true;
    }
    return false;
  }
  // skin points of one part of the body
  points(g) {
    const T = this.hull.touch;
    if (!this.ready[g]) {
      this.ready[g] = 1;
      for (let i = T.first[g], n = T.first[g + 1]; i < n; i++) this.point(i);
    }
    return this.p;
  }
  // the same for those of them that were close
  few(g) {
    if (!this.ready[g]) for (let i = this.hull.touch.first[g], n = i + this.lives[g]; i < n; i++) this.point(this.live[i]);
    return this.p;
  }
  point(i) {
    const { F, p } = this,
      T = this.hull.touch;
    let X = 0,
      Y = 0,
      Z = 0;
    for (let q = 0; q < 4; q++) {
      const w = T.w[i * 4 + q];
      if (w < 0.01) break;
      const m = T.bone[i * 4 + q] * 12,
        o = i * 12 + q * 3,
        x = T.off[o],
        y = T.off[o + 1],
        z = T.off[o + 2];
      X += w * (F[m] * x + F[m + 1] * y + F[m + 2] * z + F[m + 3]);
      Y += w * (F[m + 4] * x + F[m + 5] * y + F[m + 6] * z + F[m + 7]);
      Z += w * (F[m + 8] * x + F[m + 9] * y + F[m + 10] * z + F[m + 11]);
    }
    p[i * 3] = X;
    p[i * 3 + 1] = Y;
    p[i * 3 + 2] = Z;
  }
  // the whole animal is moved sideways without a new pose (its feet follow later)
  slide(dx, dz) {
    const { F, I, p, c, box, all, r } = this;
    this.ver++;
    this.went += Math.sqrt(dx * dx + dz * dz);
    for (let i = 0; i < r.n; i++) {
      const a = i * 12;
      F[a + 3] += dx;
      F[a + 11] += dz;
      for (let q = 0; q < 12; q += 4) I[a + q + 3] -= I[a + q] * dx + I[a + q + 2] * dz;
    }
    for (let i = 0; i < p.length; i += 3) {
      p[i] += dx;
      p[i + 2] += dz;
    }
    for (let i = 0; i < c.length; i += 4) {
      c[i] += dx;
      c[i + 2] += dz;
    }
    for (let g = 0; g < GROUPS * 6; g += 3) {
      box[g] += dx;
      box[g + 2] += dz;
    }
    all[0] += dx;
    all[3] += dx;
    all[2] += dz;
    all[5] += dz;
    if (this.horn) {
      const { hp, hs, hc, hb, pc } = this;
      for (let i = 0; this.sharp && i < hp.length; i += 3) {
        hp[i] += dx;
        hp[i + 2] += dz;
      }
      for (let i = 0; this.sharp && i < pc.length; i += 3) {
        pc[i] += dx;
        pc[i + 2] += dz;
      }
      for (let i = 0; i < hs.length; i += 4) {
        hs[i] += dx;
        hs[i + 2] += dz;
      }
      for (let i = 0; i < hc.length; i += 3) {
        hc[i] += dx;
        hc[i + 2] += dz;
      }
      hb[0] += dx;
      hb[2] += dz;
    }
  }
  // turns the neck and head about one of the four joints they hang on (0 = root of the neck, 3 = the skull alone); q in world space
  turn(k, q) {
    const r = this.r,
      list = this.neck[k],
      j = list[0],
      o = v1.copy(r.P[j]);
    for (const i of list) {
      r.P[i].sub(o).applyQuaternion(q).add(o);
      r.Q[i].premultiply(q);
    }
    r.local[j].copy(q1.copy(r.Q[r.par[j]]).invert()).multiply(r.Q[j]);
  }
  // how far a point is outside the skin (negative inside); o gets the way out (unit, world) and the bone underneath
  depth(x, y, z, mask, o) {
    const { hull, c, I, by } = this,
      { D, A, B, U, X, XY, nx, ny, nz, group } = hull,
      O = hull.o,
      s = this.s,
      near = this.wide ? WIDE : NEAR,
      far = this.wide ? 0.035 : 0.01;
    o.d = 9;
    for (let g = 0; g < GROUPS; g++) {
      if (!(mask & (1 << g))) continue;
      const k = g * 6,
        bx = this.box;
      if (x < bx[k] - near || y < bx[k + 1] - near || z < bx[k + 2] - near || x > bx[k + 3] + near || y > bx[k + 4] + near || z > bx[k + 5] + near) continue;
      // the bone whose ball it is deepest in
      let best = far,
        seed = -1;
      const list = by[g];
      for (let q = 0; q < list.length; q++) {
        const i = list[q],
          ax = c[i * 4] - x,
          ay = c[i * 4 + 1] - y,
          az = c[i * 4 + 2] - z,
          R = c[i * 4 + 3],
          e = ax * ax + ay * ay + az * az - R * R;
        if (e < best) {
          best = e;
          seed = i;
        }
      }
      if (seed < 0) continue;
      seed = this.bone[seed];
      let a = seed,
        b = seed,
        u = 1,
        X0 = 0,
        Y0 = 0,
        Z0 = 0,
        ok = true;
      for (let it = 0; it < 3; it++) {
        const m = a * 12,
          n = b * 12,
          v = 1 - u;
        X0 = (u * (I[m] * x + I[m + 1] * y + I[m + 2] * z + I[m + 3]) + v * (I[n] * x + I[n + 1] * y + I[n + 2] * z + I[n + 3]) - O[0]) / CELL;
        Y0 = (u * (I[m + 4] * x + I[m + 5] * y + I[m + 6] * z + I[m + 7]) + v * (I[n + 4] * x + I[n + 5] * y + I[n + 6] * z + I[n + 7]) - O[1]) / CELL;
        Z0 = (u * (I[m + 8] * x + I[m + 9] * y + I[m + 10] * z + I[m + 11]) + v * (I[n + 8] * x + I[n + 9] * y + I[n + 10] * z + I[n + 11]) - O[2]) / CELL;
        if (!(X0 >= 0 && Y0 >= 0 && Z0 >= 0 && X0 < nx - 1 && Y0 < ny - 1 && Z0 < nz - 1)) {
          ok = false;
          break;
        }
        if (it === 2) break;
        const e = ((X0 + 0.5) | 0) + ((Y0 + 0.5) | 0) * X + ((Z0 + 0.5) | 0) * XY,
          a1 = A[e],
          b1 = B[e];
        // a point beside one leg must not be answered by the other
        const ga = group[a1],
          gb = group[b1];
        if (g >= LEG ? ga !== g && gb !== g : ga >= LEG && gb >= LEG) break;
        a = a1;
        b = b1;
        u = U[e] / 255;
      }
      if (!ok) continue;
      const i = X0 | 0,
        j = Y0 | 0,
        l = Z0 | 0,
        fu = X0 - i,
        fv = Y0 - j,
        fw = Z0 - l,
        e = i + j * X + l * XY,
        p000 = D[e],
        p100 = D[e + 1],
        p010 = D[e + X],
        p110 = D[e + X + 1],
        p001 = D[e + XY],
        p101 = D[e + XY + 1],
        p011 = D[e + XY + X],
        p111 = D[e + XY + X + 1],
        x00 = p000 + (p100 - p000) * fu,
        x10 = p010 + (p110 - p010) * fu,
        x01 = p001 + (p101 - p001) * fu,
        x11 = p011 + (p111 - p011) * fu,
        y0 = x00 + (x10 - x00) * fv,
        y1 = x01 + (x11 - x01) * fv,
        d = (y0 + (y1 - y0) * fw) * UNIT * s;
      if (d < o.d) {
        const gx = (p100 - p000) * (1 - fv) * (1 - fw) + (p110 - p010) * fv * (1 - fw) + (p101 - p001) * (1 - fv) * fw + (p111 - p011) * fv * fw,
          gy = (x10 - x00) * (1 - fw) + (x11 - x01) * fw,
          gz = y1 - y0,
          q = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1,
          m = a * 12;
        // turned back into the world by the bone underneath
        o.x = ((I[m] * gx + I[m + 4] * gy + I[m + 8] * gz) * s) / q;
        o.y = ((I[m + 1] * gx + I[m + 5] * gy + I[m + 9] * gz) * s) / q;
        o.z = ((I[m + 2] * gx + I[m + 6] * gy + I[m + 10] * gz) * s) / q;
        o.d = d;
        o.bone = a;
        o.g = g;
      }
    }
    return o.d;
  }
}
const v1 = new V3(),
  q1 = new Q4();
