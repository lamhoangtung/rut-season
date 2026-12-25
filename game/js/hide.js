// The surface of an elk in its rest pose, for everything that has to find a place on the skin: wounds, trickling blood,
// drips, and the soft shadow a body throws on itself.
import { Vector3 as V3, Quaternion as Q4, BufferAttribute } from 'three';

const CELL = 0.05,
  v = new V3(),
  w = new V3(),
  q = new Q4();

// the box around a list of points
function span(p, lo, hi) {
  for (let a = 0; a < 3; a++) {
    let l = 9,
      h = -9;
    for (let i = a; i < p.length; i += 3) {
      const x = p[i];
      if (x < l) l = x;
      if (x > h) h = x;
    }
    lo[a] = l;
    hi[a] = h;
  }
}

export class Hide {
  constructor(g, meta) {
    const p = (this.p = g.attributes.position.array);
    this.n = g.attributes.normal.array;
    this.fur = g.attributes.fur.array;
    this.si = g.attributes.skinIndex.array;
    this.sw = g.attributes.skinWeight.array;
    this.count = p.length / 3;
    this.joints = meta.joints;
    const lo = (this.lo = [9, 9, 9]),
      hi = [-9, -9, -9];
    span(p, lo, hi);
    this.d = lo.map((l, a) => Math.floor((hi[a] - l) / CELL) + 1);
    // vertices sorted by the cell they lie in: start[c] .. start[c + 1] are the ones in cell c
    const N = this.d[0] * this.d[1] * this.d[2],
      start = (this.start = new Uint32Array(N + 1)),
      ids = (this.ids = new Uint32Array(this.count)),
      at = new Uint32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      at[i] = this.cell(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      start[at[i] + 1]++;
    }
    for (let c = 0; c < N; c++) start[c + 1] += start[c];
    const fill = start.slice();
    for (let i = 0; i < this.count; i++) ids[fill[at[i]]++] = i;
    // the joint that moves each vertex most
    this.bone = new Uint8Array(this.count);
    for (let i = 0; i < this.count; i++) {
      let b = 0;
      for (let k = 1; k < 4; k++) if (this.sw[i * 4 + k] > this.sw[i * 4 + b]) b = k;
      this.bone[i] = this.si[i * 4 + b];
    }
  }
  cell(x, y, z) {
    const d = this.d,
      a = d[0],
      b = d[1],
      c = d[2],
      i = Math.floor((x - this.lo[0]) / CELL),
      j = Math.floor((y - this.lo[1]) / CELL),
      k = Math.floor((z - this.lo[2]) / CELL);
    return i < 0 || j < 0 || k < 0 || i >= a || j >= b || k >= c ? -1 : i + a * (j + b * k);
  }
  // nearest vertex to a point of the rest pose, or -1 when none lies within about ten centimetres.
  // With a normal, skin that faces the other way counts as further off: the inside of a leg is not its outside
  near(x, y, z, nx = 0, ny = 0, nz = 0) {
    let best = -1,
      bd = 0.012;
    for (let r = 1; r < 3 && best < 0; r++)
      for (let k = -r; k <= r; k++)
        for (let j = -r; j <= r; j++)
          for (let i = -r; i <= r; i++) {
            const c = this.cell(x + i * CELL, y + j * CELL, z + k * CELL);
            if (c < 0) continue;
            for (let e = this.start[c]; e < this.start[c + 1]; e++) {
              const a = this.ids[e] * 3,
                dx = this.p[a] - x,
                dy = this.p[a + 1] - y,
                dz = this.p[a + 2] - z,
                f = this.n[a] * nx + this.n[a + 1] * ny + this.n[a + 2] * nz,
                d = dx * dx + dy * dy + dz * dz + (f < 0 ? 0.004 * -f : 0);
              if (d < bd) {
                bd = d;
                best = this.ids[e];
              }
            }
          }
    return best;
  }
  // lays a point of the rest pose onto the skin and hands back its normal; returns the vertex it used
  snap(p, n) {
    const i = this.near(p.x, p.y, p.z, n.x, n.y, n.z);
    if (i < 0) return -1;
    this.normal(i, n);
    v.set(this.p[i * 3], this.p[i * 3 + 1], this.p[i * 3 + 2]);
    p.addScaledVector(n, -w.copy(p).sub(v).dot(n));
    return i;
  }
  normal(i, out) {
    return out.set(this.n[i * 3], this.n[i * 3 + 1], this.n[i * 3 + 2]).normalize();
  }
  // where a point near vertex i is right now, in the world: the same blend of joints as on the graphics chip
  world(i, p, rig, scale, out) {
    out.set(0, 0, 0);
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      const a = this.sw[i * 4 + k],
        j = this.si[i * 4 + k];
      if (!a) continue;
      out.addScaledVector(v.copy(p).sub(rig.rest[j]).applyQuaternion(rig.Q[j]).add(rig.P[j]), a);
      sum += a;
    }
    return out.multiplyScalar(scale / (sum || 1));
  }
  // the vertex under a blow: p in the world, dir = which way it went (skin that faces it is preferred)
  hit(p, dir, rig, scale) {
    const P = w.copy(p).divideScalar(scale);
    let best = 0,
      bd = 1e9;
    const x = P.x,
      y = P.y,
      z = P.z,
      look = (i, exact) => {
        const j = this.bone[i],
          a = i * 3;
        if (exact) this.world(i, v2.set(this.p[a], this.p[a + 1], this.p[a + 2]), rig, 1, v1);
        else
          v1.set(this.p[a], this.p[a + 1], this.p[a + 2])
            .sub(rig.rest[j])
            .applyQuaternion(rig.Q[j])
            .add(rig.P[j]);
        let d = (v1.x - x) ** 2 + (v1.y - y) ** 2 + (v1.z - z) ** 2;
        if (d > bd) return;
        if (dir) {
          v1.set(this.n[a], this.n[a + 1], this.n[a + 2]).applyQuaternion(rig.Q[j]);
          d += 0.05 * Math.max(0, v1.dot(dir) + 0.25);
        }
        if (d < bd) {
          bd = d;
          best = i;
        }
      };
    for (let i = 0; i < this.count; i += 7) look(i, false);
    const a = best * 3,
      cx = this.p[a],
      cy = this.p[a + 1],
      cz = this.p[a + 2];
    bd = 1e9;
    for (let i = 0; i < this.count; i++) {
      const b = i * 3;
      if (Math.abs(this.p[b] - cx) < 0.08 && Math.abs(this.p[b + 1] - cy) < 0.08 && Math.abs(this.p[b + 2] - cz) < 0.08) look(i, true);
    }
    return best;
  }
  // which way is down at joint j, seen from the rest pose
  down(j, rig, out) {
    return out.set(0, -1, 0).applyQuaternion(q.copy(rig.Q[j]).invert());
  }
}
const v1 = new V3(),
  v2 = new V3();

const cache = new WeakMap();
export function hideOf(g, meta) {
  let h = cache.get(g);
  if (!h) cache.set(g, (h = new Hide(g, meta)));
  return h;
}

// How much open sky each vertex sees past the rest of the body: a few rays through a coarse grid of the skin itself.
// Belly, armpits, the throat under the jaw and the inside of the legs come out dark.
const STEPS = [];
for (let t = 0.075; t < 0.62; t += 0.034) STEPS.push(t);
const RAYS = Array.from({ length: 16 }, (_, i) => {
  const y = 1 - (2 * i + 1) / 16,
    r = Math.sqrt(1 - y * y),
    a = i * 2.39996;
  return [Math.cos(a) * r, y, Math.sin(a) * r];
});
// how far along each axis every step of every ray is, one after the other, so that the walk below only adds
const DIR = Float64Array.from(RAYS.flat()),
  WALK = Float64Array.from(RAYS.flatMap(r => STEPS.flatMap(t => [r[0] * t, r[1] * t, r[2] * t]))),
  LIT = Float64Array.from(STEPS, t => Math.min(1, t * 0.9));
export function selfShade(g) {
  const p = g.attributes.position.array,
    n = g.attributes.normal.array,
    N = p.length / 3,
    S = 0.032,
    lo = [9, 9, 9],
    hi = [-9, -9, -9],
    out = new Uint8Array(N);
  span(p, lo, hi);
  const [lx, ly, lz] = lo,
    X = Math.ceil((hi[0] - lx) / S) + 1,
    Y = Math.ceil((hi[1] - ly) / S) + 1,
    Z = Math.ceil((hi[2] - lz) / S) + 1,
    K = STEPS.length,
    full = new Uint8Array(X * Y * Z);
  for (let i = 0; i < N; i++) full[(((p[i * 3] - lx) / S) | 0) + X * ((((p[i * 3 + 1] - ly) / S) | 0) + Y * (((p[i * 3 + 2] - lz) / S) | 0))] = 1;
  for (let i = 0; i < N; i++) {
    const a = i * 3,
      nx = n[a],
      ny = n[a + 1],
      nz = n[a + 2],
      px = p[a] + nx * 0.03,
      py = p[a + 1] + ny * 0.03,
      pz = p[a + 2] + nz * 0.03;
    let open = 0,
      sum = 0;
    for (let r = 0; r < 16; r++) {
      const c = DIR[r * 3] * nx + DIR[r * 3 + 1] * ny + DIR[r * 3 + 2] * nz;
      if (c < 0.12) continue;
      let light = 1;
      for (let k = 0, w = r * K * 3; k < K; k++, w += 3) {
        const x = ((px + WALK[w] - lx) / S) | 0,
          y = ((py + WALK[w + 1] - ly) / S) | 0,
          z = ((pz + WALK[w + 2] - lz) / S) | 0;
        if (x < 0 || y < 0 || z < 0 || x >= X || y >= Y || z >= Z) break;
        if (full[x + X * (y + Y * z)]) {
          light = LIT[k];
          break;
        }
      }
      open += light * c;
      sum += c;
    }
    out[i] = 255 * (sum ? open / sum : 1);
  }
  return new BufferAttribute(out, 1, true);
}
