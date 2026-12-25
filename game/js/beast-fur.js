// Long hair for animals with a thick winter coat: a picture of one tuft, and a few thousand small cards that carry it.
// The cards lie like shingles, each rooted in the skin and turned the way the hair is combed there. They come in random order,
// so an animal further away simply draws the first part of the list.
import * as THREE from 'three';
const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296;

// a tuft: strands leave the skin side by side, gather into a few wisps and end in points. Grey, so the coat gives the colour
export function tuftPicture(W = 128, H = 256) {
  const R = rng(77),
    a = new Float32Array(W * H),
    v = new Float32Array(W * H),
    wisps = Array.from({ length: 9 }, (_, i) => ({
      x: W * (0.12 + (0.76 * (i + 0.1 + 0.8 * R())) / 9),
      end: 0.5 + 0.5 * R(),
      bend: (R() - 0.5) * W * 0.4,
      wave: R() * 6.28,
    }));
  for (let i = 0; i < 190; i++) {
    const q = wisps[i % 9],
      stray = i % 3 === 2,
      x0 = q.x + (R() - 0.5) * W * (stray ? 0.5 : 0.35 / 3 + 0.05),
      y0 = R() * H * 0.2,
      len = (H - y0 - 3) * q.end * (stray ? 0.45 + 0.4 * R() : 0.74 + 0.26 * R()),
      tone = 0.36 + 0.64 * R(),
      fat = 0.34 + 0.5 * R();
    for (let y = Math.ceil(y0); y < y0 + len; y++) {
      const t = (y - y0) / len,
        mid = q.x + q.bend * t * t + Math.sin(q.wave + t * 3.6) * W * 0.035 * t,
        x = mid + (x0 - q.x) * (1 - (stray ? 0.1 : 0.62) * t ** 1.4),
        w = fat * (1 - t) ** 0.6 + 0.25;
      for (let X = Math.max(0, Math.floor(x - w - 1)); X <= Math.min(W - 1, Math.ceil(x + w)); X++) {
        const c = Math.min(1, Math.max(0, w + 0.5 - Math.abs(X + 0.5 - x))) * Math.min(1, t * 3.2) ** 1.3,
          j = y * W + X;
        if (c <= 0) continue;
        const l = tone * (0.82 + 0.25 * t) * (0.8 + 0.2 * (1 - ((X + 0.5 - x) / (w + 0.5)) ** 2));
        v[j] = v[j] * (1 - c) + l * c;
        a[j] = a[j] + (1 - a[j]) * c;
      }
    }
  }
  const d = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const g = a[i] > 0.03 ? Math.min(1, v[i] / Math.max(a[i], 0.25)) : 0.78;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255 * (0.44 + 0.56 * g);
    d[i * 4 + 3] = 255 * a[i];
  }
  return { w: W, h: H, ch: 4, d };
}
// Four locks side by side for a coat that lies: each is a bundle of fine hairs that come out of the skin together, part into three or four
// strands of their own length and shade, and thin out to nothing. Dark where they come out from under the next lock, light at the ends
export const KINDS = 4;
export function lockPicture(W = 256, H = 256) {
  const R = rng(31),
    a = new Float32Array(W * H),
    v = new Float32Array(W * H),
    w1 = W / KINDS;
  for (let kind = 0; kind < KINDS; kind++) {
    const n = 3 + (kind & 1),
      strands = Array.from({ length: n }, (_, i) => ({
        x: 0.2 + (0.6 * (i + 0.2 + 0.6 * R())) / n,
        end: i === (kind * 2) % n ? 1 : 0.62 + 0.34 * R(),
        bend: (R() - 0.5) * 0.24,
        wave: R() * 6.28,
        tone: 0.74 + 0.36 * R(),
      }));
    for (let i = 0; i < 40 * n; i++) {
      const q = strands[i % n],
        stray = i % 7 === 6,
        x0 = q.x + (R() - 0.5) * (stray ? 0.5 : 0.62 / n + 0.12),
        y0 = R() * H * 0.16,
        len = (H - y0 - 2) * q.end * (stray ? 0.45 + 0.5 * R() : 0.4 + 0.6 * R() ** 0.7),
        tone = (0.52 + 0.6 * R()) * q.tone,
        fat = 0.3 + 0.38 * R(),
        own = R() * 6.28;
      for (let y = Math.ceil(y0); y < y0 + len; y++) {
        const t = (y - y0) / len,
          mid = q.x + q.bend * t * t + 0.03 * t * Math.sin(q.wave + t * 3.4),
          x = (kind + Math.min(0.97, Math.max(0.03, mid + (x0 - q.x) * (1 - (stray ? 0.2 : 0.92) * t ** 1.15) + 0.012 * Math.sin(own + t * 5)))) * w1,
          w = fat * (1 - t) ** 0.6 + 0.18;
        for (let X = Math.max(kind * w1, Math.floor(x - w - 1)); X <= Math.min((kind + 1) * w1 - 1, Math.ceil(x + w)); X++) {
          const c = Math.min(1, Math.max(0, w + 0.5 - Math.abs(X + 0.5 - x))) * Math.min(1, t * 3.6) ** 1.2 * Math.min(1, (1 - t) * 6),
            j = y * W + X;
          if (c <= 0) continue;
          v[j] = v[j] * (1 - c) + tone * (0.66 + 0.2 * Math.min(1, t * 1.6) + 0.2 * t ** 3) * c;
          a[j] = a[j] + (1 - a[j]) * c;
        }
      }
    }
  }
  const d = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const g = a[i] > 0.03 ? Math.min(1, v[i] / Math.max(a[i], 0.25)) : 0.8;
    d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = 255 * (0.42 + 0.56 * g);
    d[i * 4 + 3] = 255 * a[i];
  }
  return { w: W, h: H, ch: 4, d };
}
export function tuftTexture(p = tuftPicture()) {
  const t = new THREE.DataTexture(p.d, p.w, p.h);
  t.flipY = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

// g: the body with its fur; how many cards; from: shortest hair that gets any; long: card length by hair length; dark: share of
// cards with dark ends where the back is; wide: width by length. The light on a card is that of the body under it, or every card would
// be a scale of its own
export function tufts(g, count, { from = 0.02, long = 1.6, wide = 0.2, dark = 0.4, seed = 5, lift = 0.24, seg = 3, not = [] } = {}) {
  const A = g.attributes,
    p = A.position.array,
    nr = A.normal.array,
    f = A.fur.array,
    uv = A.uv.array,
    op = A.open, // may be kept as bytes: getX gives 0..1 either way
    I = g.index.array,
    T = I.length / 3,
    R = rng(seed),
    sum = new Float32Array(T),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  // some joints carry no long hair, such as the jaw
  const held = i => {
    let w = 0;
    for (let e = 0; e < 4; e++) if (not.includes(A.skinIndex.array[i * 4 + e])) w += A.skinWeight.array[i * 4 + e];
    return w > 0.25;
  };
  let all = 0;
  for (let t = 0; t < T; t++) {
    const [i, j, k] = [I[t * 3] * 3, I[t * 3 + 1] * 3, I[t * 3 + 2] * 3],
      L = (f[(i / 3) * 4 + 3] + f[(j / 3) * 4 + 3] + f[(k / 3) * 4 + 3]) / 3;
    if (L > from && !held(i / 3)) {
      a.fromArray(p, i);
      b.fromArray(p, j).sub(a);
      c.fromArray(p, k).sub(a);
      // short hair needs smaller cards and more of them
      all += b.cross(c).length() * Math.min(3, 0.05 / L + 0.25);
    }
    sum[t] = all;
  }
  const V = count * (seg + 1) * 2,
    o = {
      position: new Float32Array(V * 3),
      normal: new Float32Array(V * 3),
      uv: new Float32Array(V * 2),
      color: new Float32Array(V * 3),
      skinIndex: new Uint16Array(V * 4),
      skinWeight: new Float32Array(V * 4),
      sway: new Float32Array(V * 3),
      root: new Float32Array(V * 2),
    },
    idx = new Uint32Array(count * seg * 6),
    at = new THREE.Vector3(),
    N = new THREE.Vector3(),
    comb = new THREE.Vector3(),
    side = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    x = new THREE.Vector3();
  let v = 0,
    q = 0;
  for (let n = 0; n < count; n++) {
    const r = R() * all;
    let lo = 0,
      hi = T - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      sum[m] < r ? (lo = m + 1) : (hi = m);
    }
    const id = [I[lo * 3], I[lo * 3 + 1], I[lo * 3 + 2]];
    let u = R(),
      w = R();
    if (u + w > 1) (u = 1 - u), (w = 1 - w);
    const bc = [1 - u - w, u, w],
      vi = id[bc.indexOf(Math.max(...bc))],
      get = (arr, size, e) => arr[id[0] * size + e] * bc[0] + arr[id[1] * size + e] * bc[1] + arr[id[2] * size + e] * bc[2];
    at.set(get(p, 3, 0), get(p, 3, 1), get(p, 3, 2));
    N.set(get(nr, 3, 0), get(nr, 3, 1), get(nr, 3, 2)).normalize();
    comb.set(get(f, 4, 0), get(f, 4, 1), get(f, 4, 2)).normalize();
    const hair = get(f, 4, 3),
      L = hair * long * (0.5 + 0.8 * R()),
      wd = Math.max(0.01, L * wide * (0.8 + 0.5 * R())),
      up = lift * (0.45 + 0.95 * R()),
      tone = 0.96 + 0.08 * R(),
      kind = Math.min(KINDS - 1, Math.floor(R() * KINDS)),
      // black ends lie together in bands, as in the painted coat
      band = 0.5 + 0.5 * Math.sin(at.z * 31 + 2.4 * Math.sin(at.y * 17 + at.x * 9) + 1.6 * Math.sin(at.z * 13)),
      top = Math.max(0, Math.min(1, N.y * 1.6 + 0.35)),
      tip = R() * 0.5 + band * 0.5 < dark * top * 1.5 ? 0.2 + 0.25 * R() : 0.9 + 0.1 * R(),
      flip = R() < 0.5 ? 1 : 0,
      pick = 0.16 + 0.42 * R(), // the coat itself is painted; most locks are there for the outline
      sky = op ? op.getX(vi) : 1,
      base = v;
    side.crossVectors(N, comb).normalize();
    dir
      .copy(comb)
      .addScaledVector(N, up)
      .addScaledVector(side, (R() - 0.5) * 0.5)
      .normalize();
    side
      .crossVectors(N, dir)
      .normalize()
      .addScaledVector(N, (R() - 0.5) * 0.7)
      .normalize();
    at.addScaledVector(N, -0.004);
    for (let s = 0; s <= seg; s++) {
      const t = s / seg,
        half = wd * 0.5 * (0.8 + 0.5 * t - 0.4 * t * t),
        sh = tone * (0.84 + 0.08 * Math.min(1, t * 2) + 0.1 * t * t * t),
        end = 1 - (1 - tip) * Math.min(1, Math.max(0, (t - 0.25) * 1.8));
      for (const e of [-1, 1]) {
        x.copy(at).addScaledVector(side, e * half);
        o.position.set([x.x, x.y, x.z], v * 3);
        x.copy(N)
          .addScaledVector(side, e * 0.12)
          .addScaledVector(comb, 0.1 * t)
          .normalize();
        o.normal.set([x.x, x.y, x.z], v * 3);
        o.uv.set([(kind + (e * 0.5 + 0.5) * (flip ? -1 : 1) + flip) / KINDS, 1 - t], v * 2);
        o.color.set([sh, end, 1], v * 3); // brightness, and how black the darker strands of this tuft end
        o.root.set([get(uv, 2, 0), get(uv, 2, 1)], v * 2);
        for (let j = 0; j < 4; j++) {
          o.skinIndex[v * 4 + j] = A.skinIndex.array[vi * 4 + j];
          o.skinWeight[v * 4 + j] = A.skinWeight.array[vi * 4 + j];
        }
        o.sway.set([t * t * L * 0.6, pick, sky * (0.72 + 0.28 * t)], v * 3);
        v++;
      }
      at.addScaledVector(dir, L / seg);
      // it leaves the skin, bends over and hangs a little, but never back into the animal
      dir.addScaledVector(comb, 0.3);
      dir.y -= 0.22 * Math.min(1, hair * 12);
      const into = dir.dot(N);
      if (into < 0.05) dir.addScaledVector(N, 0.05 - into);
      dir.normalize();
      if (s < seg)
        (idx[q++] = base + s * 2),
          (idx[q++] = base + s * 2 + 2),
          (idx[q++] = base + s * 2 + 1),
          (idx[q++] = base + s * 2 + 1),
          (idx[q++] = base + s * 2 + 2),
          (idx[q++] = base + s * 2 + 3);
    }
  }
  const G = new THREE.BufferGeometry();
  for (const [k, size] of [['position', 3], ['normal', 3], ['uv', 2], ['color', 3], ['skinIndex', 4], ['skinWeight', 4], ['sway', 3], ['root', 2]]) G.setAttribute(k, new THREE.BufferAttribute(o[k], size)); // prettier-ignore
  G.setIndex(new THREE.BufferAttribute(idx, 1));
  G.userData.per = seg * 6;
  return G;
}
