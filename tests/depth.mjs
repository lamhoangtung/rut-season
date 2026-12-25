// How deep is one animal inside another? Exact: every vertex of the real skinned mesh of one against the closed, posed surface of the other.
// Knows nothing about the shapes the game collides with, so it can judge them.
const CELL = 0.04;
class Surface {
  constructor(mesh, bones, inv) {
    const g = mesh.geometry;
    this.v = g.attributes.position.array;
    this.k = g.attributes.skinIndex.array;
    this.w = g.attributes.skinWeight.array;
    this.tri = g.index.array;
    this.n = this.v.length / 3;
    this.p = new Float32Array(this.n * 3);
    this.bones = bones;
    this.inv = inv;
    // vertices that only differ in their texture seam count once
    const seen = new Set();
    this.uniq = [];
    for (let i = 0; i < this.n; i++) {
      const s = `${Math.round(this.v[i * 3] * 4000)},${Math.round(this.v[i * 3 + 1] * 4000)},${Math.round(this.v[i * 3 + 2] * 4000)}`;
      if (!seen.has(s)) {
        seen.add(s);
        this.uniq.push(i);
      }
    }
  }
  pose(M) {
    const { v, k, w, p, n } = this;
    for (let i = 0; i < n; i++) {
      const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2];
      let X = 0, Y = 0, Z = 0, W = 0;
      for (let a = i * 4; a < i * 4 + 4; a++) {
        const q = w[a];
        if (!q) continue;
        const m = k[a] * 12;
        X += q * (M[m] * x + M[m + 1] * y + M[m + 2] * z + M[m + 3]);
        Y += q * (M[m + 4] * x + M[m + 5] * y + M[m + 6] * z + M[m + 7]);
        Z += q * (M[m + 8] * x + M[m + 9] * y + M[m + 10] * z + M[m + 11]);
        W += q;
      }
      p[i * 3] = X / W;
      p[i * 3 + 1] = Y / W;
      p[i * 3 + 2] = Z / W;
    }
    this.grid = null;
  }
  // triangles near the box, sorted into a flat grid for the inside test and a solid one for the distance
  index(lo, hi) {
    const { p, tri } = this, g = new Map(), s = new Map();
    for (let t = 0; t < tri.length; t += 3) {
      const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3;
      const x0 = Math.min(p[a], p[b], p[c]), x1 = Math.max(p[a], p[b], p[c]), z0 = Math.min(p[a + 2], p[b + 2], p[c + 2]), z1 = Math.max(p[a + 2], p[b + 2], p[c + 2]);
      if (x1 < lo[0] || x0 > hi[0] || z1 < lo[2] || z0 > hi[2]) continue;
      const y0 = Math.min(p[a + 1], p[b + 1], p[c + 1]), y1 = Math.max(p[a + 1], p[b + 1], p[c + 1]);
      for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++)
        for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
          const k = i * 73856093 + j * 19349663;
          (g.get(k) || g.set(k, []).get(k)).push(t);
          for (let l = Math.floor(y0 / CELL); l <= Math.floor(y1 / CELL); l++) {
            const q = k + l * 83492791;
            (s.get(q) || s.set(q, []).get(q)).push(t);
          }
        }
    }
    this.grid = g;
    this.solid = s;
  }
  inside(x, y, z) {
    const { p, tri } = this, l = this.grid.get(Math.floor(x / CELL) * 73856093 + Math.floor(z / CELL) * 19349663);
    if (!l) return false;
    // skin above it and skin below it: a skin with a pinhole would otherwise call everything under the hole inside
    let w = 0, v0 = 0;
    for (const t of l) {
      const a = tri[t] * 3, b = tri[t + 1] * 3, c = tri[t + 2] * 3,
        ax = p[a] - x, az = p[a + 2] - z, bx = p[b] - x, bz = p[b + 2] - z, cx = p[c] - x, cz = p[c + 2] - z,
        u = bx * cz - bz * cx, v = cx * az - cz * ax, q = ax * bz - az * bx;
      if ((u > 0 && v > 0 && q > 0) || (u < 0 && v < 0 && q < 0)) {
        const s = u + v + q, h = (u * p[a + 1] + v * p[b + 1] + q * p[c + 1]) / s;
        if (h > y) w += s > 0 ? -1 : 1;
        else v0 += s > 0 ? 1 : -1;
      }
    }
    return w > 0 && v0 > 0;
  }
  // distance from a point to the nearest triangle, looking no further than a hand's breadth or two
  near(x, y, z) {
    let best = 1e9;
    const { p, tri } = this, i0 = Math.floor(x / CELL), j0 = Math.floor(z / CELL), l0 = Math.floor(y / CELL);
    for (let R = 0; R < 9; R++) {
      if (best < (R - 1) * CELL * ((R - 1) * CELL) && R > 0) break;
      for (let i = -R; i <= R; i++) for (let j = -R; j <= R; j++) for (let l = -R; l <= R; l++) {
        if (Math.max(Math.abs(i), Math.abs(j), Math.abs(l)) !== R) continue;
        const L = this.solid.get((i0 + i) * 73856093 + (j0 + j) * 19349663 + (l0 + l) * 83492791);
        if (L) for (const t of L) best = Math.min(best, tri2(p, tri[t] * 3, tri[t + 1] * 3, tri[t + 2] * 3, x, y, z));
      }
    }
    return Math.sqrt(best);
  }
}
// squared distance from a point to a triangle (Ericson)
function tri2(p, a, b, c, x, y, z) {
  const abx = p[b] - p[a], aby = p[b + 1] - p[a + 1], abz = p[b + 2] - p[a + 2], acx = p[c] - p[a], acy = p[c + 1] - p[a + 1], acz = p[c + 2] - p[a + 2],
    apx = x - p[a], apy = y - p[a + 1], apz = z - p[a + 2], d1 = abx * apx + aby * apy + abz * apz, d2 = acx * apx + acy * apy + acz * apz;
  let u, v;
  if (d1 <= 0 && d2 <= 0) (u = 0), (v = 0);
  else {
    const bx = x - p[b], by = y - p[b + 1], bz = z - p[b + 2], d3 = abx * bx + aby * by + abz * bz, d4 = acx * bx + acy * by + acz * bz;
    if (d3 >= 0 && d4 <= d3) (u = 1), (v = 0);
    else {
      const vc = d1 * d4 - d3 * d2;
      if (vc <= 0 && d1 >= 0 && d3 <= 0) (u = d1 / (d1 - d3)), (v = 0);
      else {
        const cx = x - p[c], cy = y - p[c + 1], cz = z - p[c + 2], d5 = abx * cx + aby * cy + abz * cz, d6 = acx * cx + acy * cy + acz * cz;
        if (d6 >= 0 && d5 <= d6) (u = 0), (v = 1);
        else {
          const vb = d5 * d2 - d1 * d6;
          if (vb <= 0 && d2 >= 0 && d6 <= 0) (u = 0), (v = d2 / (d2 - d6));
          else {
            const va = d3 * d6 - d5 * d4;
            if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) (v = (d4 - d3) / (d4 - d3 + (d5 - d6))), (u = 1 - v);
            else { const d = 1 / (va + vb + vc); u = vb * d; v = vc * d; }
          }
        }
      }
    }
  }
  const qx = apx - abx * u - acx * v, qy = apy - aby * u - acy * v, qz = apz - abz * u - acz * v;
  return qx * qx + qy * qy + qz * qz;
}
// could these two touch at all? A generous box around the joints and the antlers of each
const span = h => {
  const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], r = h.e.rig, take = (p, m) => ['x', 'y', 'z'].forEach((k, a) => { lo[a] = Math.min(lo[a], p[k] * h.s - m); hi[a] = Math.max(hi[a], p[k] * h.s + m); });
  r.P.forEach((p, i) => i && take(p, i < 8 ? 0.42 : 0.3));
  if (h.bull) for (const [x, z] of [[-0.55, -0.3], [0.55, -0.3], [0, 0.4]]) take(r.P[r.ix.head].clone().set(x, 0.75, z).applyQuaternion(r.Q[r.ix.head]).add(r.P[r.ix.head]), 0.62);
  return [lo, hi];
};
const close = (a, b) => { const [p, q] = span(a), [u, v] = span(b); return [0, 1, 2].every(i => p[i] < v[i] && u[i] < q[i]); };
export class Animal {
  constructor(h) {
    const e = h.e;
    this.h = h;
    this.J = e.bones.length;
    this.M = new Float64Array(this.J * 12);
    this.body = new Surface(e.skin);
    this.horn = e.antlers ? new Surface(e.antlers) : null;
    this.names = e.bones.map(b => b.name);
  }
  pose() {
    const e = this.h.e, M = this.M;
    e.group.updateMatrixWorld(true);
    e.skeleton.update();
    const B = e.skeleton.boneMatrices;
    for (let i = 0; i < this.J; i++) for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) M[i * 12 + r * 4 + c] = B[i * 16 + c * 4 + r];
    this.body.pose(M);
    this.horn?.pose(M);
    for (const s of [this.body, this.horn]) if (s) {
      const lo = [9e9, 9e9, 9e9], hi = [-9e9, -9e9, -9e9], p = s.p;
      for (let i = 0; i < p.length; i += 3) for (let a = 0; a < 3; a++) { if (p[i + a] < lo[a]) lo[a] = p[i + a]; if (p[i + a] > hi[a]) hi[a] = p[i + a]; }
      s.lo = lo; s.hi = hi;
    }
  }
  part(s, i) {
    let b = 0;
    for (let a = 1; a < 4; a++) if (s.w[i * 4 + a] > s.w[i * 4 + b]) b = a;
    return this.names[s.k[i * 4 + b]];
  }
}
// deepest vertex of surface a (of animal A) inside surface b (of animal B): { d metres, at, from: bone, to: point }
export function depth(A, a, B, b, step = 1) {
  const lo = [0, 1, 2].map(i => Math.max(a.lo[i], b.lo[i])), hi = [0, 1, 2].map(i => Math.min(a.hi[i], b.hi[i])), out = { d: 0, n: 0 };
  if (lo[0] >= hi[0] || lo[1] >= hi[1] || lo[2] >= hi[2]) return out;
  const q = [];
  for (let u = 0; u < a.uniq.length; u += step) {
    const i = a.uniq[u], x = a.p[i * 3], y = a.p[i * 3 + 1], z = a.p[i * 3 + 2];
    if (x > lo[0] && x < hi[0] && y > lo[1] && y < hi[1] && z > lo[2] && z < hi[2]) q.push(i);
  }
  if (!q.length) return out;
  b.index([lo[0] - 0.35, 0, lo[2] - 0.35], [hi[0] + 0.35, 0, hi[2] + 0.35]);
  const inn = q.filter(i => b.inside(a.p[i * 3] + 1.7e-6, a.p[i * 3 + 1], a.p[i * 3 + 2] + 2.3e-6)), k = Math.max(1, Math.ceil(inn.length / 260));
  out.n = inn.length;
  for (let u = 0; u < inn.length; u += k) {
    const i = inn[u], d = b.near(a.p[i * 3], a.p[i * 3 + 1], a.p[i * 3 + 2]);
    if (d > out.d) { out.d = d; out.i = i; }
  }
  if (out.i != null) { out.at = [0, 1, 2].map(e => +a.p[out.i * 3 + e].toFixed(2)); out.bone = A.part(a, out.i); }
  return out;
}
// all pairs that could touch: skin in skin, antler in flesh, antler in antler (centimetres)
export function measure(list, w) {
  for (const A of list) A.done = false;
  for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
    const A = list[i], B = list[j], ra = A.h.e.rig, rb = B.h.e.rig;
    if (Math.hypot(ra.pos.x * A.h.s - rb.pos.x * B.h.s, ra.pos.z * A.h.s - rb.pos.z * B.h.s) > 4.6 || !close(A.h, B.h)) continue;
    for (const X of [A, B]) if (!X.done) { X.pose(); X.done = true; }
    const put = (k, r, P, Q) => { if (r.d * 100 > (w[k]?.cm || 0)) w[k] = { cm: r.d * 100, bone: r.bone, who: P.h.me ? 'me' : P.h.bull ? 'bull' : 'cow', of: Q.h.me ? 'me' : Q.h.bull ? 'bull' : 'cow', t: w.t, at: r.at, mode: P.h.e.rig.mode + '/' + Q.h.e.rig.mode }; return r.d * 100; };
    const now = { skin: 0, flesh: 0, horn: 0 };
    w.now ??= { skin: 0, flesh: 0, horn: 0 };
    for (const [P, Q] of [[A, B], [B, A]]) {
      now.skin = Math.max(now.skin, put('skin', depth(P, P.body, Q, Q.body), P, Q));
      if (P.horn) now.flesh = Math.max(now.flesh, put('flesh', depth(P, P.horn, Q, Q.body), P, Q));
      if (P.horn && Q.horn) now.horn = Math.max(now.horn, put('horn', depth(P, P.horn, Q, Q.horn), P, Q));
    }
    w.sum ??= { n: 0, skin: 0, flesh: 0, horn: 0 };
    w.sum.n++;
    if (now.skin > 1) w.sum.skin++;
    if (now.flesh > 0.5) w.sum.flesh++;
    if (now.horn > 2) w.sum.horn++;
    for (const k in now) w.now[k] = Math.max(w.now[k], now[k]);
  }
  return w;
}
