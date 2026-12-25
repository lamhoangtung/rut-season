// Finds a place for the camera by itself: the light from the side or from behind them, both heads free of each other for as long as the
// picture lasts, nothing in the way, no grass against the lens.
import { clamp, lerp, wrap } from './elk-math.js';
import { SUN } from './light.js';
import { X, Z } from './herd.js';

// how near, how high above the ground, which lens. Low cameras look through short grass only
const KIND = {
  wide: { dist: [6.4, 7.6], up: [1.0, 1.5], fov: 31 },
  both: { dist: [4.6, 5.3], up: [1.2, 1.6], fov: 31 },
  heads: { dist: [3.3, 3.9], up: [1.35, 1.75], fov: 25 },
  close: { dist: [2.7, 3.1], up: [1.45, 1.75], fov: 19 },
  ahead: { dist: [5.2, 6.0], up: [1.05, 1.45], fov: 31 },
};

// an elk for somebody who looks past it: where (metres ahead of its middle), how wide, how high
const BODY = [
  [-0.55, 0.33, 1.42],
  [0, 0.35, 1.42],
  [0.55, 0.33, 1.5],
  [1.0, 0.2, 1.62],
];
// a head: how far from the poll to the lips, how thick there. The last two are the roots of his antlers, above the poll
const HEAD = [
  [0, 0.13],
  [0.33, 0.12],
  [0.66, 0.095],
  [1, 0.07],
];
const ROOM = 0.07; // so much air between two heads is enough, metres

export function makeShots(G) {
  const { world, height } = G,
    sunA = Math.atan2(SUN.x, SUN.z),
    T = { sun: sunA };
  const tall = () => typeof innerWidth === 'number' && innerWidth < innerHeight,
    // half the width of the picture, one metre in front of the lens. An upright screen gets a wider lens from the camera itself
    half = fov => {
      const up = tall();
      return Math.tan(((up ? Math.min(78, fov * 1.45) : fov) * Math.PI) / 360) * (typeof innerWidth === 'number' ? innerWidth / innerHeight : 1.7);
    };
  // does something round, r wide and h high at (x, z), stand between a and b?
  const hits = (a, b, x, z, r, h) => {
    const dx = b.x - a.x,
      dz = b.z - a.z,
      t = clamp(((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1), 0, 1);
    return (a.x + dx * t - x) ** 2 + (a.z + dz * t - z) ** 2 < r * r && a.y + (b.y - a.y) * t < height(x, z) + h;
  };
  // A head as balls: x, y, z, thickness. h = { x, y, z: the poll, nx, ny, nz: the lips, s: its size, horn: does it carry antlers }
  const A = new Float64Array(24),
    B = new Float64Array(24);
  function balls(h, out) {
    const dx = h.nx - h.x,
      dy = h.ny - h.y,
      dz = h.nz - h.z;
    let n = 0;
    for (const [u, r] of HEAD) {
      out[n++] = h.x + dx * u;
      out[n++] = h.y + dy * u;
      out[n++] = h.z + dz * u;
      out[n++] = r * h.s;
    }
    if (!h.horn) return n;
    // up from the skull, and a hand to each side
    const l = Math.hypot(dx, dy, dz) || 1,
      f = Math.hypot(dx, dz) || 1,
      k = (0.2 * h.s) / l;
    for (const w of [-0.09, 0.09]) {
      out[n++] = h.x - ((dx * dy) / f) * k + (dz / f) * w * h.s;
      out[n++] = h.y + f * k;
      out[n++] = h.z - ((dz * dy) / f) * k - (dx / f) * w * h.s;
      out[n++] = 0.1 * h.s;
    }
    return n;
  }
  // How much air there is between two heads for somebody who looks from e: metres, below nought = one lies over the other
  T.gap = (e, p, q) => {
    const n = balls(p, A),
      m = balls(q, B);
    let least = 9;
    for (let i = 0; i < n; i += 4) {
      const ax = A[i] - e.x,
        ay = A[i + 1] - e.y,
        az = A[i + 2] - e.z,
        a = Math.hypot(ax, ay, az);
      for (let j = 0; j < m; j += 4) {
        const bx = B[j] - e.x,
          by = B[j + 1] - e.y,
          bz = B[j + 2] - e.z,
          b = Math.hypot(bx, by, bz),
          far = Math.hypot(ax / a - bx / b, ay / a - by / b, az / a - bz / b) * Math.min(a, b);
        // two muzzles that touch may do so
        const lips = (i === 12 && j >= 8) || (j === 12 && i >= 8) ? 0.45 : 1;
        least = Math.min(least, far - (A[i + 3] + B[j + 3]) * lips);
      }
    }
    return least;
  };
  // is the line from the lens to p free? but = animals who are meant to be in the picture
  T.free = (e, p, but = []) => {
    if (world.clear) {
      if (!world.clear(e.x, e.y, e.z, p.x, p.y, p.z, 0.2)) return false;
    } else {
      for (const o of world.solids) if (hits(e, p, o.x, o.z, o.r + 0.35, (o.h || 1) + 0.2)) return false;
      for (const l of [world.trees, world.rubs]) if (l) for (const o of l) if (hits(e, p, o.x, o.z, (o.r ?? 0.35) + 0.4, o.h || 6)) return false;
    }
    const c = G.car?.group?.position;
    if (c && hits(e, p, c.x, c.z, 2.9, 2)) return false;
    for (const o of G.every) {
      if (o.away || but.includes(o)) continue;
      const y = o.e.rig.yaw;
      for (const u of [-0.7, 0.4]) if (hits(e, p, X(o) + Math.sin(y) * u * o.s, Z(o) + Math.cos(y) * u * o.s, 0.95 * o.s, 1.9 * o.s)) return false;
    }
    return true;
  };
  // how good the light is from this side: it comes past their shoulders, or makes a bright edge round them, but not flat into their faces
  T.light = a => {
    const d = Math.abs(wrap(a - sunA));
    return Math.exp(-(((d - 1.95) / 0.95) ** 2)) - 1.3 * clamp((1.2 - d) / 0.4, 0, 1);
  };
  let last = null; // the angle of the shot before: the next one has to be another picture
  T.begin = () => (last = null);
  // is p behind the trunk of o, for somebody at e?
  const behind = (e, p, o) => {
    const y = o.e.rig.yaw;
    for (const [m, r, high] of BODY) if (hits(e, p, X(o) + Math.sin(y) * m * o.s, Z(o) + Math.cos(y) * m * o.s, r * o.s, high * o.s)) return true;
    return false;
  };
  const spot = { x: 0, y: 0, z: 0 };
  // kind = a name above; at = what the picture is about; yaw = where they face; from = wished angles against yaw; two = [his record, hers];
  // when = where their heads are at the beginning, in the middle and at the end: [{ his, hers, on }], heads as for gap(), on = metres
  // they have come towards the lens by then; o.one = only this one of them need be in the picture (0 his, 1 hers)
  T.find = (kind, at, yaw, from, two, when, o = {}) => {
    const k = KIND[kind],
      fov = o.fov ?? k.fov,
      wide = half(fov) * 0.9,
      dist = tall() ? [k.dist[1], k.dist[1] * 1.22, k.dist[1] * 1.45] : k.dist, // both have to fit side by side
      car = G.car?.group?.position,
      ground = height(at.x, at.z),
      sin = Math.sin(yaw),
      cos = Math.cos(yaw),
      near = G.every.filter(o => !o.away && !two.includes(o) && Math.abs(X(o) - at.x) < 26 && Math.abs(Z(o) - at.z) < 26);
    let best = null,
      bq = -1e9;
    for (const [i, w] of from.entries())
      for (const da of [0, -0.22, 0.22, -0.45, 0.45])
        for (const d of dist)
          for (const u of k.up) {
            const a = yaw + w + da,
              e = { x: at.x + Math.sin(a) * d, y: 0, z: at.z + Math.cos(a) * d };
            e.y = height(e.x, e.z) + u;
            let q = 1.6 * T.light(a) - Math.abs(da) * 0.8 - i * 0.2;
            if (last != null) q -= clamp((0.9 - Math.abs(wrap(a - last))) / 0.6, 0, 1);
            if (Math.abs(e.y - ground - u) > 0.8) q -= 0.5; // up or down a bank
            if (world.water.depth(e.x, e.z) > 0) q -= 0.6;
            // no car behind them if it can be helped
            if (car && Math.abs(wrap(Math.atan2(car.x - e.x, car.z - e.z) - a - Math.PI)) < 0.52)
              q -= 1.1 * clamp(1.6 - Math.hypot(car.x - e.x, car.z - e.z) / 60, 0, 1);
            if (world.land?.shortAt?.(e.x, e.z)) q += 0.3;
            // the two of them, and nobody else: another bull just behind them has his antlers on her head
            for (const o of near) {
              const x = X(o) - e.x,
                z = Z(o) - e.z,
                l = Math.hypot(x, z);
              if (Math.abs(wrap(Math.atan2(x, z) - a - Math.PI)) < Math.atan(wide) + 0.9 / l) q -= (o.bull ? 1.1 : 0.4) * clamp((d + 24 - l) / 14, 0, 1);
            }
            if (q + 0.8 <= bq) continue;
            // Two heads in one place are as bad as a tree in between, and they have to stay apart until the next picture
            for (const { his, hers, on } of when) {
              spot.x = e.x - sin * on;
              spot.y = e.y;
              spot.z = e.z - cos * on;
              q -= 2.5 * clamp((ROOM - T.gap(spot, his, hers)) / 0.16, 0, 1);
              for (const [j, h] of [his, hers].entries()) {
                if (o.one != null && o.one !== j) continue;
                // in the picture, and not with a cut off nose
                const x = Math.cos(a),
                  z = -Math.sin(a),
                  c = (at.x - spot.x) * x + (at.z - spot.z) * z;
                for (const [px, pz] of [
                  [h.x, h.z],
                  [h.nx, h.nz],
                ]) {
                  const deep = -(px - spot.x) * Math.sin(a) - (pz - spot.z) * Math.cos(a);
                  q -= 0.75 * clamp((Math.abs((px - spot.x) * x + (pz - spot.z) * z - c) / Math.max(0.3, deep) - wide) / 0.1, 0, 1);
                }
                // a face is worth more than the back of a head
                const fx = h.nx - h.x,
                  fz = h.nz - h.z,
                  lx = spot.x - h.x,
                  lz = spot.z - h.z;
                q += 0.1 * clamp((fx * lx + fz * lz) / (Math.hypot(fx, fz) * Math.hypot(lx, lz) || 1) + 0.25, -0.6, 0.9);
              }
            }
            if (q <= bq) continue;
            // neither of the two stands in front of the other's face, or hides all of him
            const { his, hers } = when[0];
            for (const [j, h] of [his, hers].entries()) {
              const other = two[1 - j],
                me = two[j],
                y = me.e.rig.yaw;
              if (behind(e, h, other)) q -= 0.9;
              let hid = 0;
              for (const m of [-0.6, 0, 0.5]) {
                spot.x = X(me) + Math.sin(y) * m * me.s;
                spot.z = Z(me) + Math.cos(y) * m * me.s;
                spot.y = height(spot.x, spot.z) + 1.15 * me.s;
                if (behind(e, spot, other)) hid++;
              }
              q -= hid * 0.2;
            }
            if (q <= bq) continue;
            if (!T.free(e, at, two)) q -= 2.5;
            if (q > bq && !T.free(e, his, two)) q -= 2.5;
            if (q > bq && !T.free(e, hers, two)) q -= 2.5;
            if (q > bq) {
              bq = q;
              best = { x: e.x, y: e.y, z: e.z, a, d, u, fov, q };
            }
          }
    last = best.a;
    // the first metre in front of the lens is trodden down, or a stalk stands across the picture
    if (best.u < 1.45 && world.eat && !world.land?.shortAt?.(best.x, best.z)) {
      world.eat(best.x, best.z, 0.7);
      world.eat(best.x - Math.sin(best.a) * 1.1, best.z - Math.cos(best.a) * 1.1, 0.6);
    }
    return best;
  };
  // While a picture lasts the camera may walk round them a little, slowly, as somebody does who wants to see both faces.
  // D = { a: how far round it is by now, v: how fast, k: which way, wait: 0, room: with less air than this it sets off, yaw: where they face }, e = where it stands now, c = what it looks
  // at. Moves e
  const try1 = { x: 0, y: 0, z: 0 };
  const turned = (e, c, a, out) => {
    const s = Math.sin(a),
      k = Math.cos(a),
      x = e.x - c.x,
      z = e.z - c.z;
    out.x = c.x + x * k + z * s;
    out.z = c.z - x * s + z * k;
    out.y = Math.max(e.y, height(out.x, out.z) + 0.9);
    return out;
  };
  // how good it would be a step further that way: more air between the heads, and rather towards their faces than round behind them
  const side = (D, e, c) => Math.abs(wrap(Math.atan2(e.x - c.x, e.z - c.z) - D.yaw));
  const worth = (D, e, c, his, hers, k, now, two) => {
    turned(e, c, 0.2 * k, try1);
    const g = T.gap(try1, his, hers),
      off = side(D, try1, c);
    return g > now + 0.015 && (off < 0.65 || off < side(D, e, c)) && T.free(try1, c, two) ? g - 0.4 * Math.max(0, off - 0.5) : -9;
  };
  T.round = (D, e, c, his, hers, dt, two) => {
    turned(e, c, D.a, e);
    const now = T.gap(e, his, hers);
    if (now < D.room && !D.k && Math.abs(D.a) < 0.5 && (D.wait -= dt) < 0) {
      D.wait = 0.2; // if there is no way now, it asks again a moment later, not on every frame
      const l = worth(D, e, c, his, hers, -1, now, two),
        r = worth(D, e, c, his, hers, 1, now, two);
      D.k = Math.max(l, r) < -5 ? 0 : l > r ? -1 : 1;
    } else if (now > D.room + 0.09 || Math.abs(D.a) > 0.6) D.k = 0;
    D.v = lerp(D.v, D.k * 0.24, 1 - Math.exp(-2.2 * dt));
    D.a += D.v * dt;
    return e;
  };
  return T;
}
