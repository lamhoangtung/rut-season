// Turns the quantised mesh into a skinned, furred elk.
//
// What lies on its coat is set with elk.setCoat({ ... }), every value 0..1 and optional:
//   wet: [height in metres, k]   soaked up to that height above the hooves (wading does this by itself from rig.wade)
//   rain                         wet all over; stays as long as it is set, dries when it goes back to 0
//   mud                          thick on legs, belly and neck; dries from dark to pale, comes off in water or by shaking
//   sweat                        on neck, elbows and flanks (hard running does this by itself)
//   gore                         blood of others on the front tines
//   dust, snow                   pale film; snow lies on the back and settles or melts slowly towards the value given
// How much of an elk is drawn follows from how big it looks: setDetail() finds that out from the camera setSun() is told about, and
// takes what the game asks for as the most it may use. Whoever fills the picture in a scene (through a long lens, closer than about
// four metres, two animals at most) gets every triangle, all the fur, loose hair and single strands.
// elk.coat holds the present state (line, wet, rain, mud, muddry, sweat, dust, snow, drip). elk.shakeOff() throws most of it off.
import * as THREE from 'three';
import { META, DATA } from '../assets/elk-mesh.js';
import { KINDS } from './elk-kinds.js';
import { ElkRig } from './elk-anim.js';
import { makeCoat, skinMaterial, furMaterial, lockMaterial, plainMaterial, eyeMaterial, fleshMaterial, setSun as sunAt } from './coat.js';
import { hideOf, selfShade } from './hide.js';
export { AMB, covered } from './coat.js';

// ---- who fills the picture: the two nearest of the last frame, if they are near enough. k = how much the lens brings closer
const lens = { p: new THREE.Vector3(1e6, 0, 0), k: 1 },
  stage = [null, null], // of the last frame
  cast = [null, null], // of this one, with their distances
  far = [1e9, 1e9];
let pair = 1e9; // how far off the second nearest was in the last frame: two big animals share what one may cost
let rich = 8; // shells the player wears just now: fewer when the computer is slow
// once a frame, before anybody's setDetail(): direction of the sun as the camera sees it, and the camera
export function setSun(v, cam) {
  sunAt(v, cam);
  if (!cam) return;
  lens.p.copy(cam.position);
  lens.k = Math.tan(((cam.fov || 50) * Math.PI) / 360) / 0.466;
  stage[0] = cast[0];
  stage[1] = cast[1];
  pair = far[1];
  cast[0] = cast[1] = null;
  far[0] = far[1] = 1e9;
}

// the mesh file as bytes. A callback per byte would cost more than everything else here together
const raw = (() => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(DATA).buffer;
  const s = atob(DATA),
    b = new Uint8Array(s.length);
  for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i);
  return b.buffer;
})();
// painted brightness as light, for every value a byte can have
const LIN = Float32Array.from({ length: 256 }, (_, i) => (i / 255 < 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const sharing = (g, index, G = THREE.BufferGeometry) => {
  const o = new G();
  o.setIndex(index);
  for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
  return o;
}; // same points, fewer triangles
function readPart(p) {
  const n = p.n,
    g = new THREE.BufferGeometry(),
    q = new Uint16Array(raw, p.p, n * 3),
    pos = new Float32Array(n * 3),
    nr8 = new Int8Array(raw, p.nr, n * 4),
    nr = new Float32Array(n * 3),
    uv = new Float32Array(n * 2),
    uq = new Uint16Array(raw, p.uv, n * 2),
    c8 = new Uint8Array(raw, p.c, n * 4),
    col = new Float32Array(n * 3),
    f8 = new Int8Array(raw, p.f, n * 4),
    fur = new Float32Array(n * 4),
    gl = new Float32Array(n),
    w8 = new Uint8Array(raw, p.w, n * 4),
    sw = new Float32Array(n * 4),
    { lo, hi } = META;
  for (let i = 0; i < n * 4; i++) sw[i] = w8[i] / 255;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = lo[k] + (q[i * 3 + k] / 65535) * (hi[k] - lo[k]);
      nr[i * 3 + k] = nr8[i * 4 + k] / 127;
      col[i * 3 + k] = LIN[c8[i * 4 + k]];
      fur[i * 4 + k] = f8[i * 4 + k] / 127;
    }
    fur[i * 4 + 3] = (f8[i * 4 + 3] / 127) * 0.12;
    gl[i] = c8[i * 4 + 3] / 255;
    uv[i * 2] = uq[i * 2] / 65535;
    uv[i * 2 + 1] = uq[i * 2 + 1] / 65535;
  }
  const A = (n_, a, s) => g.setAttribute(n_, new THREE.BufferAttribute(a, s));
  A('position', pos, 3);
  A('normal', nr, 3);
  A('uv', uv, 2);
  A('color', col, 3);
  A('fur', fur, 4);
  A('gloss', gl, 1);
  A('skinIndex', new Uint16Array(new Uint8Array(raw, p.k, n * 4)), 4);
  A('skinWeight', sw, 4);
  g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, p.i, p.t * 3), 1));
  if (p.name === 'body') g.setAttribute('open', selfShade(g));
  const fewer = l => sharing(g, new THREE.BufferAttribute(new Uint16Array(raw, l.i, l.t * 3), 1));
  g.userData.lod = [g, ...(p.lod || []).map(fewer)];
  if (p.shell) g.userData.shell = p.shell.map(fewer); // only what carries hair, for the fur
  return g;
}
export const PARTS = Object.fromEntries(META.parts.map(p => [p.name, readPart(p)]));

const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296;
// one lock of long hair: a few hundred tapered strands, dense at the root, ragged at the tip
function lockTexture() {
  const W = 256,
    H = 512,
    c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true }), // its pixels are read back below
    R = rng(21);
  g.clearRect(0, 0, W, H);
  g.lineCap = 'round';
  const wisps = Array.from({ length: 7 }, (_, i) => ({
    x: 26 + ((i + 0.2 + R() * 0.6) / 7) * (W - 52),
    y: H * 0.1 * R(),
    l: 0.55 + 0.42 * R(),
    b: (R() - 0.5) * 80,
    p: R() * 6.28,
  }));
  for (let i = 0; i < 230; i++) {
    // strands gather into pointed wisps; every sixth one strays
    const q = wisps[i % 7],
      stray = i % 6 === 5,
      spread = stray ? 46 : 21,
      x0 = q.x + (R() - 0.5) * spread * 2,
      y0 = q.y + H * 0.16 * R(),
      len = (H - y0) * q.l * (stray ? 0.5 + 0.5 * R() : 0.82 + 0.18 * R()),
      v = (158 + R() * 80) | 0,
      w0 = 0.9 + R() * 1.0;
    for (let k = 0; k < 22; k++) {
      const a = k / 22,
        b = (k + 1) / 22,
        X = t => {
          const c = q.x + q.b * t * t + Math.sin(q.p + t * 4.2) * 9 * t;
          return c + (x0 - q.x) * (1 - (stray ? 0.1 : 0.86) * t ** 1.5);
        },
        l = v * (0.86 + 0.2 * a);
      g.globalAlpha = Math.min(1, 0.15 + a * 4);
      g.strokeStyle = `rgb(${l | 0},${l | 0},${l | 0})`;
      g.lineWidth = w0 * (1 - a) ** 0.5 + 0.35;
      g.beginPath();
      g.moveTo(X(a), y0 + len * a);
      g.lineTo(X(b), y0 + len * b);
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  // spread colour under the transparent texels so mipmaps don't pull in black
  const im = g.getImageData(0, 0, W, H),
    d = im.data;
  for (let i = 0; i < d.length; i += 4) if (d[i + 3] < 8) d[i] = d[i + 1] = d[i + 2] = 205;
  const t = new THREE.DataTexture(d, W, H);
  t.flipY = true;
  t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
}

let shared;
export function loadShared(base = 'assets/', small = false) {
  if (shared) return shared;
  const L = new THREE.TextureLoader(),
    x = small ? '_s' : '',
    T = (u, srgb) =>
      L.loadAsync(base + u + x + '.jpg').then(t => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        return t;
      });
  // a coat that only some animals wear: fetched when the first of them turns up, who wears the usual one until then
  const worn = {},
    coatOf = name => (worn[name] ||= T(name, 1).catch(() => null));
  return (shared = Promise.all([T('elk_color', 1), T('elk_normal', 0), T('elk2_color', 1), T('elk2_normal', 0)]).then(([map, normalMap, map2, normalMap2]) => ({
    map,
    normalMap,
    map2,
    normalMap2,
    lock: lockTexture(),
    coatOf,
  })));
}

const instanced = (g, n) => {
  const i = sharing(g, g.index, THREE.InstancedBufferGeometry);
  i.instanceCount = n;
  return i;
};

// loose locks so the outline breaks up: long ones on mane and throat, a short ragged fringe under the belly, behind the elbows
// and down the back of the thighs
// minLen = hair longer than this counts as mane; everywhere = also along the back and the flanks, for coats without one;
// fine = width of a lock; ears = tufts that grow out of these ears
function locks(g, count, minLen, k, seed, { everywhere = false, fine = 1, ears = null } = {}) {
  // twenty thousand triangles and some fifty thousand points: plain numbers and arrays, nothing new made on the way
  const at = g.attributes,
    p = at.position.array,
    nr = at.normal.array,
    f = at.fur.array,
    uv = at.uv.array,
    si = at.skinIndex.array,
    sw = at.skinWeight.array,
    op = at.open,
    ix = g.index.array,
    R = rng(seed),
    T = ix.length / 3,
    w = new Float32Array(T);
  let sum = 0;
  const fringe = i => {
    const x = Math.abs(p[i * 3]),
      y = p[i * 3 + 1],
      z = p[i * 3 + 2];
    if (y > 0.62 && y < 0.95 && z > -0.42 && z < 0.5 && nr[i * 3 + 1] < -0.25 && x < 0.2) return 1.5; // belly
    if (y > 0.58 && y < 0.98 && z < -0.4 && nr[i * 3 + 2] < -0.35) return 0.8; // back of the thighs
    if (y > 0.5 && y < 0.95 && z > 0.45 && z < 0.72 && nr[i * 3 + 2] < -0.35) return 1.1; // behind the elbows
    return 0;
  };
  // where on the coat a lock may grow: a running sum over the triangles, by area and by how much hair is wanted there
  for (let t = 0; t < T; t++) {
    const i = ix[t * 3],
      j = ix[t * 3 + 1],
      l = ix[t * 3 + 2],
      L = (f[i * 4 + 3] + f[j * 4 + 3] + f[l * 4 + 3]) / 3,
      long = L > minLen && (everywhere || p[i * 3 + 2] > 0.15),
      most = long ? 0.4 + (L - minLen) * 22 : fringe(i);
    if (most > 0) {
      const ax = p[i * 3],
        ay = p[i * 3 + 1],
        az = p[i * 3 + 2],
        bx = p[j * 3] - ax,
        by = p[j * 3 + 1] - ay,
        bz = p[j * 3 + 2] - az,
        cx = p[l * 3] - ax,
        cy = p[l * 3 + 1] - ay,
        cz = p[l * 3 + 2] - az,
        nx = by * cz - bz * cy,
        ny = bz * cx - bx * cz,
        nz = bx * cy - by * cx,
        area = Math.sqrt(nx * nx + ny * ny + nz * nz);
      if (area > 0) sum += area * most;
    }
    w[t] = sum;
  }
  const SEG = 5,
    tufts = ears ? 340 : 0,
    V = (count + tufts) * (SEG + 1) * 2,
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
    idx = new (V > 65535 ? Uint32Array : Uint16Array)((count + tufts) * SEG * 6),
    pos = new THREE.Vector3(),
    N = new THREE.Vector3(),
    comb = new THREE.Vector3(),
    side = new THREE.Vector3(),
    dir = new THREE.Vector3(),
    // point v of a lock: one of its two edges at step s
    corner = (v, x, y, z, nx, ny, nz, e, t, vi, SI, SW, ru, rv, wave, pick, sky) => {
      o.position[v * 3] = x;
      o.position[v * 3 + 1] = y;
      o.position[v * 3 + 2] = z;
      o.normal[v * 3] = nx;
      o.normal[v * 3 + 1] = ny;
      o.normal[v * 3 + 2] = nz;
      o.uv[v * 2] = e * 0.5 + 0.5;
      o.uv[v * 2 + 1] = 1 - t;
      o.root[v * 2] = ru;
      o.root[v * 2 + 1] = rv;
      for (let j = 0; j < 4; j++) {
        o.skinIndex[v * 4 + j] = SI[vi * 4 + j];
        o.skinWeight[v * 4 + j] = SW[vi * 4 + j];
      }
      o.sway[v * 3] = wave;
      o.sway[v * 3 + 1] = pick;
      o.sway[v * 3 + 2] = sky;
    },
    paint = (v, r, g, b) => {
      o.color[v * 3] = r;
      o.color[v * 3 + 1] = g;
      o.color[v * 3 + 2] = b;
    };
  let v = 0,
    ni = 0;
  const strip = b => {
    idx[ni++] = b;
    idx[ni++] = b + 2;
    idx[ni++] = b + 1;
    idx[ni++] = b + 1;
    idx[ni++] = b + 2;
    idx[ni++] = b + 3;
  };
  for (let n = 0; n < count; n++) {
    const r = R() * sum;
    let lo = 0,
      hi = T - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      w[m] < r ? (lo = m + 1) : (hi = m);
    }
    const i0 = ix[lo * 3],
      i1 = ix[lo * 3 + 1],
      i2 = ix[lo * 3 + 2];
    let b1 = R(),
      b2 = R();
    if (b1 + b2 > 1) {
      b1 = 1 - b1;
      b2 = 1 - b2;
    }
    const b0 = 1 - b1 - b2,
      mix = (a, d, j) => a[i0 * d + j] * b0 + a[i1 * d + j] * b1 + a[i2 * d + j] * b2;
    pos.set(mix(p, 3, 0), mix(p, 3, 1), mix(p, 3, 2));
    N.set(mix(nr, 3, 0), mix(nr, 3, 1), mix(nr, 3, 2)).normalize();
    comb.set(mix(f, 4, 0), mix(f, 4, 1), mix(f, 4, 2)).normalize();
    const F = mix(f, 4, 3),
      short = !(F > minLen * 0.94 && (everywhere || pos.z > 0.14)),
      // between chest and shoulder the hair stays short: long locks would come out through the shoulder when the neck goes down
      tuck = 0.3 + 0.7 * Math.min(1, Math.max(0, (pos.z - 0.84) / 0.12 + Math.max(0, pos.y - 1.02) * 6)),
      L = short ? 0.026 + 0.034 * R() ** 1.4 : Math.max(0.032, (F - 0.018) * k * tuck * (1.7 + R() * 1.1)),
      wd = fine * (short ? 0.02 + 0.018 * R() : (0.034 + 0.034 * R()) * (0.6 + L * 4));
    side
      .crossVectors(N, comb)
      .normalize()
      .applyAxisAngle(comb, (R() - 0.5) * 1.5);
    const ru = mix(uv, 2, 0),
      rv = mix(uv, 2, 1),
      tn = 0.92 + R() * 0.18,
      pick = short ? 0.3 + 0.4 * R() : 0.24 + 0.58 * R() ** 0.6,
      vi = b0 >= b1 && b0 >= b2 ? i0 : b1 >= b2 ? i1 : i2,
      base = v,
      sky = op ? op.array[vi] / 255 : 1,
      sag = -0.3 * (F > 0.045 ? 1 : 0.3);
    pos.addScaledVector(N, -0.004);
    dir
      .copy(N)
      .multiplyScalar(0.26)
      .add(comb)
      .addScaledVector(side, (R() - 0.5) * 0.42)
      .normalize();
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG,
        ww = wd * (1 - 0.45 * t),
        sh = tn * (0.86 + 0.28 * t);
      for (let e = -1; e < 2; e += 2) {
        const h = e * ww * 0.5,
          nx = N.x + side.x * (e * 0.35),
          ny = N.y + side.y * (e * 0.35),
          nz = N.z + side.z * (e * 0.35),
          l = 1 / (Math.sqrt(nx * nx + ny * ny + nz * nz) || 1);
        corner(v, pos.x + side.x * h, pos.y + side.y * h, pos.z + side.z * h, nx * l, ny * l, nz * l, e, t, vi, si, sw, ru, rv, t * t * L, pick, sky);
        paint(v++, sh, sh, sh);
      }
      pos.addScaledVector(dir, L / SEG);
      dir.addScaledVector(comb, 0.35);
      dir.y += sag;
      dir.addScaledVector(N, -0.09).normalize();
      if (s < SEG) strip(base + s * 2);
    }
  }
  // soft pale hair inside the ears: it stands out of the cup and leans towards the tip
  if (tufts) {
    const A = ears.attributes,
      E = ears.index.array,
      c = A.color.array,
      cup = [];
    for (let t = 0; t < E.length; t += 3) if ((c[E[t] * 3] + c[E[t + 1] * 3] + c[E[t + 2] * 3]) / 3 > 0.15) cup.push(t);
    // its colour is that of the rump patch
    let pale = 0,
      near = 9,
      tail = 9,
      back = 0;
    for (let i = 0; i < p.length; i += 3) {
      if (p[i + 2] < tail) tail = p[i + 2];
      if (p[i + 2] < 0 && p[i + 1] > back) back = p[i + 1];
    }
    for (let i = 0; i < p.length; i += 3) {
      const d = Math.abs(p[i + 2] - tail - 0.12) + Math.abs(p[i + 1] - back * 0.86) + Math.abs(Math.abs(p[i]) - 0.07);
      if (d < near) (near = d), (pale = i / 3);
    }
    const a = new THREE.Vector3();
    for (let n = 0; n < tufts && cup.length; n++) {
      const t = cup[(R() * cup.length) | 0],
        i = E[t],
        u = R() * 0.6,
        w = R() * (1 - u);
      pos.fromBufferAttribute(A.position, i).multiplyScalar(1 - u - w);
      pos.addScaledVector(a.fromBufferAttribute(A.position, E[t + 1]), u).addScaledVector(a.fromBufferAttribute(A.position, E[t + 2]), w);
      N.fromBufferAttribute(A.normal, i);
      comb.fromBufferAttribute(A.fur, i).normalize();
      side.crossVectors(N, comb).normalize();
      dir
        .copy(comb)
        .addScaledVector(N, 0.25 + 0.4 * R())
        .addScaledVector(side, (R() - 0.5) * 0.24)
        .normalize();
      const L = 0.01 + 0.014 * R(), // short enough not to stick out over the rim
        wd = 0.0014 + 0.0012 * R(),
        sh = 0.66 + 0.34 * R(),
        base = v,
        ru = uv[pale * 2],
        rv = uv[pale * 2 + 1];
      for (let s = 0; s <= SEG; s++) {
        const f = s / SEG;
        for (let e = -1; e < 2; e += 2) {
          const x = pos.x + side.x * e * wd * 0.5,
            y = pos.y + side.y * e * wd * 0.5,
            z = pos.z + side.z * e * wd * 0.5;
          // -0.4: seen from every side
          corner(v, x, y, z, N.x, N.y, N.z, e, f, i, A.skinIndex.array, A.skinWeight.array, ru, rv, f * f * L * 0.15, -0.4, 0.75);
          paint(v++, sh * (0.84 + 0.2 * f), sh * (0.92 + 0.2 * f), sh * (1.04 + 0.2 * f));
        }
        pos.addScaledVector(dir, L / SEG);
        dir.addScaledVector(comb, 0.12).normalize();
        if (s < SEG) strip(base + s * 2);
      }
    }
  }
  const G = new THREE.BufferGeometry();
  for (const [n, sz] of [
    ['position', 3],
    ['normal', 3],
    ['uv', 2],
    ['color', 3],
    ['skinIndex', 4],
    ['skinWeight', 4],
    ['sway', 3],
    ['root', 2],
  ])
    G.setAttribute(n, new THREE.BufferAttribute(o[n], sz));
  G.setIndex(new THREE.BufferAttribute(ni < idx.length ? idx.slice(0, ni) : idx, 1));
  // from further away: fewer steps along each lock, no ears, then only every second and every fourth lock (they come in random order)
  const some = (steps, part) => {
    const n = Math.ceil(count * part),
      out = new idx.constructor(n * (steps.length - 1) * 6);
    for (let c = 0, q = 0; c < n; c++)
      for (let s = 1; s < steps.length; s++) {
        const a = (c * (SEG + 1) + steps[s - 1]) * 2,
          b = (c * (SEG + 1) + steps[s]) * 2;
        out[q++] = a;
        out[q++] = b;
        out[q++] = a + 1;
        out[q++] = a + 1;
        out[q++] = b;
        out[q++] = b + 1;
      }
    return sharing(G, new THREE.BufferAttribute(out, 1));
  };
  G.userData.lod = everywhere ? [G] : [G, some([0, 1, 3, 5], 1), some([0, 2, 5], 0.5), some([0, 3, 5], 0.25)];
  return G;
}
// Hair rounds off what lies under it. Along the top of neck and back the light must not break on every edge of the spine and the
// withers, so there each point takes the mean direction of the skin within a hand's breadth; the outline stays as it is. The skin
// is summed up in lumps of three centimetres first: thousands of points against each other would hold up the start
function easeBack(g, meta) {
  const p = g.attributes.position.array,
    n = g.attributes.normal.array,
    at = name => meta.joints.find(j => j[0] === name),
    reach = 0.13,
    cell = 0.032,
    low = at('chest')[3] * 0.86,
    tail = at('hips')[4] - 0.3,
    poll = at('head')[4] - 0.12,
    lumps = new Map(),
    slices = [],
    on = [],
    ease = t => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
  for (let i = 0; i < p.length; i += 3) {
    const x = p[i],
      y = p[i + 1],
      z = p[i + 2];
    if (y < low || z < tail || z > poll || n[i + 1] < 0.05) continue;
    on.push(i);
    const key = (Math.floor(x / cell) + 64) * 65536 + Math.floor(y / cell) * 256 + Math.floor((z - tail) / cell);
    let l = lumps.get(key);
    if (!l) lumps.set(key, (l = new Float64Array(7))), (slices[Math.floor((z - tail) / reach)] ||= []).push(l);
    // how many, where, which way
    l[0]++;
    l[1] += x;
    l[2] += y;
    l[3] += z;
    l[4] += n[i];
    l[5] += n[i + 1];
    l[6] += n[i + 2];
  }
  for (const l of lumps.values()) for (let a = 1; a < 4; a++) l[a] /= l[0];
  for (const i of on) {
    const px = p[i],
      py = p[i + 1],
      pz = p[i + 2],
      slice = Math.floor((pz - tail) / reach);
    let x = 0,
      y = 0,
      z = 0;
    for (let s = Math.max(0, slice - 1); s <= slice + 1; s++) {
      const list = slices[s];
      if (!list) continue;
      for (let j = 0; j < list.length; j++) {
        const l = list[j],
          a = l[1] - px,
          b = l[2] - py,
          c = l[3] - pz,
          w = 1 - (a * a + b * b + c * c) / (reach * reach);
        if (w <= 0) continue;
        x += l[4] * w;
        y += l[5] * w;
        z += l[6] * w;
      }
    }
    const k = 1 / (Math.sqrt(x * x + y * y + z * z) || 1),
      much = ease((n[i + 1] - 0.05) / 0.35) * ease((pz - tail) / 0.12) * ease((poll - pz) / 0.12);
    n[i] += (x * k - n[i]) * much;
    n[i + 1] += (y * k - n[i + 1]) * much;
    n[i + 2] += (z * k - n[i + 2]) * much;
  }
  // Along the barrel the skin dips behind the shoulder and in front of the thigh. Low sun from the front or from behind only just
  // grazes it, and every dip becomes a dark upright bar: so hair levels the direction there, too, by a good half
  const back = at('hips')[4] - 0.04,
    fore = at('chest')[4] + 0.17,
    belly = at('chest')[3] * 0.62;
  for (let i = 0; i < p.length; i += 3) {
    const much = 0.62 * ease((p[i + 2] - back) / 0.16) * ease((fore - p[i + 2]) / 0.16) * ease((p[i + 1] - belly) / 0.1) * ease((Math.abs(n[i]) - 0.2) / 0.4);
    if (!much) continue;
    n[i + 2] *= 1 - much;
    const k = 1 / Math.hypot(n[i], n[i + 1], n[i + 2]);
    for (let a = 0; a < 3; a++) n[i + a] *= k;
  }
}
// The upper lid is a cap over the eyeball, rings of points from its pole to its edge. Short brown hair grows on it and it lies in
// folds; only the edge is bare, dark and wet
function furLids(g) {
  const c = g.attributes.color.array,
    w = g.attributes.gloss.array,
    ROUND = 20,
    RINGS = 8;
  for (let i = 0; i < w.length; i++) {
    const ring = ((i % (ROUND * RINGS)) / ROUND) | 0,
      edge = ring === RINGS - 1 ? 1 : 0,
      hair = (ring % 2 ? 0.84 : 1.06) * (0.86 + 0.24 * Math.abs(Math.sin(i * 2.4))) * [1, 1, 1, 1, 0.94, 0.8, 0.55, 1][ring]; // darker towards the edge
    for (let a = 0; a < 3; a++) c[i * 3 + a] = edge ? [0.016, 0.0105, 0.009][a] : [0.112, 0.07, 0.046][a] * hair;
    w[i] = edge;
  }
}
// ---- bull, cow, calf: joints, shape and hair of each, built once, when the first of them is born
const kinds = {};
function kindOf(name) {
  if (kinds[name]) return kinds[name];
  const own = KINDS[name] || KINDS.cow,
    parts = own.parts(PARTS, THREE),
    meta = own.meta,
    body = parts.body;
  if (!body.attributes.open) {
    const open = selfShade(body);
    for (const g of [body, ...(body.userData.lod || []), ...(body.userData.shell || [])]) g.setAttribute('open', open);
  }
  body.userData.lod ||= [body, body, body];
  // this knows the build of an elk; other animals walk through here as well, and stay as their files made them
  const elk = /^(bull|cow|calf)$/.test(name) || !KINDS[name];
  if (elk) easeBack(body, meta);
  if (elk && parts.lids) furLids(parts.lids);
  let front = 0; // of the mouth
  const flesh = parts.mouth?.attributes.position.array || [];
  for (let i = 2; i < flesh.length; i += 3) front = Math.max(front, flesh[i]);
  // each eyeball as a sphere: its middle and radius
  const e = parts.eyes.attributes.position,
    lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (let i = 0; i < e.count; i++)
    if (e.getX(i) > 0) for (let a = 0; a < 3; a++) (lo[a] = Math.min(lo[a], e.array[i * 3 + a])), (hi[a] = Math.max(hi[a], e.array[i * 3 + a]));
  return (kinds[name] = {
    name,
    meta,
    parts,
    map: own.map,
    muzzle: elk ? { head: meta.joints.findIndex(j => j[0] === 'head'), front } : null,
    ball: { x: (lo[0] + hi[0]) / 2, y: (lo[1] + hi[1]) / 2, z: (lo[2] + hi[2]) / 2, r: (hi[1] - lo[1]) / 2 },
    get hide() {
      return hideOf(body, meta);
    },
  });
}
// Antlers that are still growing: shorter, thick for their length, round where tines will be. Worked out once, then shared by all
function growing(horn, k) {
  const done = (horn.userData.growing ||= {}),
    key = k.toFixed(2);
  if (done[key]) return done[key];
  const p = horn.attributes.position,
    n = horn.attributes.normal,
    at = new THREE.BufferAttribute(new Float32Array(p.count * 3), 3),
    long = 1 - 0.4 * k,
    root = [0.056, 1.62, 1.258];
  for (let i = 0; i < p.count; i++) {
    const s = Math.sign(p.getX(i)) || 1,
      away = Math.hypot(p.getX(i) - s * root[0], p.getY(i) - root[1], p.getZ(i) - root[2]),
      fat = 0.0095 * k * THREE.MathUtils.smoothstep(away, 0.02, 0.09);
    at.setXYZ(
      i,
      s * root[0] + (p.getX(i) - s * root[0]) * long + n.getX(i) * fat,
      root[1] + (p.getY(i) - root[1]) * long + n.getY(i) * fat,
      root[2] + (p.getZ(i) - root[2]) * long + n.getZ(i) * fat,
    );
  }
  return (done[key] = horn.userData.lod.map(l => sharing(l, l.index).setAttribute('position', at)));
}
let born = 0; // the first one is the player, who looks as painted; everyone after it differs a little
const toward = (x, to, step) => (x < to ? Math.min(to, x + step) : Math.max(to, x - step));

export class Elk {
  constructor(sh, { cow = false, kind = cow ? 'cow' : 'bull', layers = 10, scale = 1, tint = 0xffffff, lockCount = 3200, seed = born++, ...opt } = {}) {
    const K = (this.K = kindOf(kind)),
      M = K.meta,
      P = K.parts,
      R = rng(seed * 7919 + 13),
      vary = seed ? 1 : 0;
    cow = kind !== 'bull';
    tint = new THREE.Color(tint).multiply(COAT);
    this.kind = kind;
    this.rig = new ElkRig(M, { cow, kind, ...opt });
    this.group = new THREE.Group();
    this.group.scale.setScalar(scale);
    this.scale = scale;
    this.cow = cow;
    const bones = (this.bones = M.joints.map(j => {
      const b = new THREE.Bone();
      b.name = j[0];
      return b;
    }));
    M.joints.forEach((j, i) => {
      const b = bones[i];
      if (j[1] < 0) {
        b.position.set(j[2], j[3], j[4]);
        this.group.add(b);
      } else {
        const q = M.joints[j[1]];
        b.position.set(j[2] - q[2], j[3] - q[3], j[4] - q[4]);
        bones[j[1]].add(b);
      }
    });
    this.group.updateMatrixWorld(true);
    const inv = M.joints.map(j => new THREE.Matrix4().makeTranslation(-j[2], -j[3], -j[4])),
      sk = (this.skeleton = new THREE.Skeleton(bones, inv));
    const add = (g, m, cast) => {
      const s = new THREE.SkinnedMesh(g, m);
      s.bind(sk, new THREE.Matrix4());
      s.frustumCulled = false;
      s.castShadow = cast;
      s.receiveShadow = true;
      this.group.add(s);
      return s;
    };
    // no two coats are quite the same: lighter or darker, greyer or redder, a darker mane
    const C = (this.C = makeCoat());
    C.uEye.value.set(K.ball.x, K.ball.y, K.ball.z, K.ball.r);
    C.uSelf.value.set((R() - 0.5) * 0.2 * vary, (R() - 0.5) * 1.1 * vary, R() * 0.26 * vary, kind === 'calf' ? 1 : 0);
    this.coat = { line: 0, wet: 0, rain: 0, all: 0, mud: 0, muddry: 0, sweat: 0, dust: 0, snow: 0, snowTo: 0, melt: 0, drip: 0, gore: 0, gorewet: 0 };
    this.skin = add(P.body, skinMaterial(sh, tint, C), true);
    this.ears = add(
      P.ears,
      plainMaterial({ map: sh.map2, normalMap: sh.normalMap2, roughness: 0.85, side: THREE.DoubleSide }, { rim: '.7', thin: true, key: 'ear5' }, C),
      true,
    );
    this.small = [add(P.eyes, eyeMaterial(K.ball), false)];
    this.lid = M.joints.findIndex(j => j[0] === 'lidL');
    this.till = [14]; // metres from which on each of them is too small to be seen
    for (const n in P)
      if (P[n] && !['body', 'ears', 'eyes', 'antlers'].includes(n)) {
        const o = { side: /lid|lip/.test(n) ? THREE.DoubleSide : THREE.FrontSide },
          lid = /lid/.test(n) && K.muzzle; // it has hair like the rest of the face, and is not inside the mouth
        this.small.push(add(P[n], fleshMaterial(o, lid ? { ...K.muzzle, front: -9, fur: true } : K.muzzle), false));
        this.till.push(/lid/.test(n) ? 14 : 9);
      }
    if (P.antlers) {
      const horn = new THREE.Color(1, 1, 1);
      if (vary) horn.setRGB(0.72 + 0.5 * R(), 0.72 + 0.44 * R(), 0.74 + 0.36 * R(), THREE.LinearSRGBColorSpace);
      this.antlers = add(
        P.antlers,
        plainMaterial(
          { map: sh.map2, normalMap: sh.normalMap2, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.56, color: horn },
          { rim: '.12', key: 'antler6', horn: true },
          C,
        ),
        true,
      );
    }
    this.lod = P.body.userData.lod;
    this.furM = furMaterial(sh, layers, 0.42, tint, C);
    const hairy = P.body.userData.shell || [this.lod[1], this.lod[2]];
    this.furs = hairy.map(g => add(instanced(g, layers), this.furM, false));
    this.fur = this.furs[0];
    this.furs[1].visible = false;
    this.layers = this.shells = layers; // what the game allows, and what is drawn
    this.level = 0;
    if (lockCount) {
      this.lockM = lockMaterial(sh, tint, C);
      if (K.muzzle) this.lockM.userData.u.uMane.value = 1;
      if (!cow) this.locks = add((K.locks ??= locks(P.body, lockCount, 0.034, 1, 5, { ears: P.ears })), this.lockM, false);
      else {
        // a cow has no mane to hang: loose hair only shows on her when she fills the picture
        const calf = kind === 'calf';
        K.locks ??= locks(P.body, calf ? 1300 : 1900, calf ? 0.0125 : 0.024, calf ? 1 : 1.5, 5, { everywhere: true, fine: calf ? 0.45 : 0.6, ears: P.ears });
        this.tufts = add(K.locks, this.lockM, false);
        this.tufts.visible = false;
      }
    }
    this.first = !seed;
    this.off = 1e9;
    if (K.map && sh.coatOf)
      sh.coatOf(K.map).then(t => {
        if (t) this.skin.material.map = this.furM.map = t;
      });
    this.sway = new THREE.Vector3();
    this.swayV = new THREE.Vector3();
    this.lp = new THREE.Vector3();
    this.lv = new THREE.Vector3();
  }
  // the skin as a surface, for finding places on it
  get hide() {
    return this.K.hide;
  }
  // level 0 = every triangle, 2 = a tenth of them; layers = hair shells on the outline
  setDetail(level, layers, horn = level) {
    const P = this.K.parts,
      n = this.C.uNear;
    this.layers = layers;
    if (this.first) rich = layers;
    // how far off it looks: head or chest, whichever is nearer
    const d = Math.sqrt(Math.min(this.apart('head'), this.apart('chest'))) * lens.k;
    if (d < far[0]) {
      far[1] = far[0];
      cast[1] = cast[0];
      far[0] = d;
      cast[0] = this;
    } else if (d < far[1]) {
      far[1] = d;
      cast[1] = this;
    }
    // the lens of the game itself is a wide one: in a fight nobody looks at single hairs, and there is no time to draw them
    const film = lens.k < 0.85;
    this.near = d < (film ? 3.9 : 2) + (this.near ? 0.4 : 0) && (stage[0] === this || stage[1] === this);
    // everything below switches at a distance; standing right on the border must not make it flicker
    if (Math.abs(d - this.off) > 0.05 * d) this.off = d;
    const o = this.off;
    n.value = this.near ? Math.min(1, n.value + 0.12) : Math.max(0, n.value - 0.12);
    if (this.near) {
      level = horn = 0;
      layers = Math.max(layers, rich);
    } else {
      // the hair stands out by one to three centimetres: more shells than that has pixels cannot be told apart
      layers = Math.min(layers, (o < 3 ? 8 : o < 5.2 ? 6 : o < 8 ? 4 : o < 13 ? 3 : o < 20 ? 2 : 0) - (o < 8 && pair < 8 ? 1 : 0));
      level = Math.max(level, o < 2.4 ? 0 : o < 8.5 ? 1 : 2);
      horn = Math.max(horn, o < 5.5 ? 0 : o < 16 ? 1 : 2);
    }
    if (this.tufts) {
      this.tufts.visible = n.value > 0;
      this.lockM.userData.u.uShow.value = n.value;
    }
    if (level !== this.level) {
      this.level = level;
      this.skin.geometry = this.lod[level];
      this.ears.geometry = P.ears.userData.lod?.[level] || P.ears;
    }
    for (let i = 0; i < this.small.length; i++) this.small[i].visible = o < this.till[i];
    if (this.locks) this.locks.geometry = this.K.locks.userData.lod[this.near || o < 3.6 ? 0 : o < 8 ? 1 : o < 15 ? 2 : 3];
    if (this.antlers) this.antlers.geometry = (this.young || P.antlers.userData.lod)[(this.horn = horn)];
    const k = !this.near && o > 7 ? 1 : 0;
    this.furM.userData.u.uCoarse.value = k;
    this.fur = this.furs[k];
    this.furs[k ^ 1].visible = false;
    this.fur.visible = layers > 0;
    if (layers !== this.shells) {
      this.shells = layers;
      for (const f of this.furs) f.geometry.instanceCount = layers;
      this.furM.userData.u.uLayers.value = Math.max(1, layers);
    }
  }
  // antlers in velvet: 0 = clean and hard, 1 = as in June, little more than half as long and covered with short brown fur
  velvet(k = 1) {
    if (!this.antlers || this.C.uVelvet.value === k) return;
    const horn = this.K.parts.antlers;
    this.C.uVelvet.value = k;
    this.young = k > 0 ? growing(horn, k) : null;
    this.antlers.geometry = (this.young || horn.userData.lod)[this.horn || 0];
  }
  pose(dt, input) {
    const r = this.rig;
    r.update(dt, input);
    // the joints that round off knees and hocks: the rig turns them, whoever looks for a place on the skin needs them in the world
    for (const [i, j, w] of r.half || []) {
      r.P[i].copy(r.P[j]);
      r.Q[i].copy(r.Q[r.par[i]]).multiply(hq.identity().slerp(r.local[j], w));
    }
  }
  update(dt, input, wind) {
    this.pose(dt, input);
    this.finish(dt, wind);
  }
  finish(dt, wind) {
    // the pose is settled: move the bones and let the hair catch up
    this.rig.apply(this.bones);
    // hair lags behind the chest
    const c = this.rig.P[this.rig.ix.chest];
    if (dt > 0) {
      const v = hv.copy(c).sub(this.lp).divideScalar(dt);
      if (v.length() > 30) v.set(0, 0, 0);
      this.lp.copy(c);
      const a = ha.copy(v).sub(this.lv).divideScalar(dt).multiplyScalar(-0.0016);
      this.lv.copy(v);
      a.addScaledVector(v, -0.01);
      if (wind) a.add(wind);
      a.clampLength(0, 0.16);
      this.swayV.addScaledVector(a.sub(this.sway), 190 * dt).multiplyScalar(Math.exp(-13 * dt));
      this.sway.addScaledVector(this.swayV, dt).clampLength(0, 0.2);
      this.weather(dt);
    }
    this.furM.userData.u.uSway.value.copy(this.sway);
    if (this.lockM) this.lockM.userData.u.uSway.value.copy(this.sway);
    // the glint gives way to the upper lid (0 = open, 1 = shut), or a tired eye would be a black hole
    if (this.lid >= 0 && this.small[0].visible) {
      const q = this.bones[this.lid].quaternion,
        shut = (58 - 2 * Math.atan2(q.z, q.w) * THREE.MathUtils.RAD2DEG) / 105,
        most = Math.sin(THREE.MathUtils.clamp(2 * (43 - 105 * shut), -80, 31.3) * THREE.MathUtils.DEG2RAD);
      this.small[0].material.userData.u?.uGlint.value.set(0.52 - most, 1 + 0.5 * THREE.MathUtils.smoothstep(shut, 0.2, 0.6) + (shut > 0.85 ? 9 : 0));
    }
  }
  // ---- what lies on the coat
  setCoat({ wet, rain, mud, sweat, dust, snow, gore }) {
    const c = this.coat;
    if (gore != null) {
      c.gore = Math.min(1, gore);
      c.gorewet = 1;
    }
    if (wet) {
      c.line = Math.max(wet[1] > 0 ? c.line : 0, wet[0]);
      c.wet = wet[1];
    }
    if (rain != null) c.rain = rain;
    if (mud != null) {
      if (mud > c.mud) c.muddry = 0;
      c.mud = mud;
    }
    if (sweat != null) c.sweat = sweat;
    if (dust != null) c.dust = dust;
    if (snow != null) c.snowTo = snow;
  }
  shakeOff() {
    const c = this.coat;
    c.wet *= 0.5;
    c.all *= 0.4;
    c.mud *= 0.72;
    c.dust *= 0.2;
    c.melt = Math.max(c.melt * 0.5, 0.4 * c.snow);
    c.snow *= 0.15;
    c.drip = 0;
  }
  weather(dt) {
    const c = this.coat,
      r = this.rig,
      wade = r.wade || 0;
    if (wade > 0.04) {
      // splashes reach a little above the surface, more the faster it goes
      c.line = Math.max(c.line, wade + 0.03 + 0.012 * r.v);
      c.wet = c.drip = 1;
      if (wade > 0.3) c.mud = Math.max(0, c.mud - dt * 0.16 * wade);
      c.dust = Math.max(0, c.dust - dt * 0.4 * wade);
    } else if (c.wet > 0) {
      c.wet = Math.max(0, c.wet - dt / 100);
      c.line = c.wet ? c.line - dt * 0.0012 : 0;
      c.drip = Math.max(0, c.drip - dt / 14);
    }
    c.all = toward(c.all, c.rain, c.rain > c.all ? dt / 18 : dt / 110);
    if (c.rain > 0.3) {
      c.drip = Math.max(c.drip, 0.35 * c.all);
      c.mud = Math.max(0, c.mud - dt * 0.006 * c.rain);
      c.dust = Math.max(0, c.dust - dt * 0.05);
    }
    if (c.gore > 0) {
      c.gorewet = Math.max(0, c.gorewet - dt / 80);
      c.gore = Math.max(0, c.gore - dt * (1 / 400 + 0.03 * c.all));
      this.C.uGore.value.set(c.gore, c.gorewet);
    }
    c.muddry = c.mud > 0 ? toward(c.muddry, c.wet > 0.6 || c.all > 0.5 ? 0.15 : 1, dt / 120) : 0;
    c.sweat = toward(c.sweat, r.v > 6.5 ? 1 : 0, r.v > 6.5 ? (dt / 45) * Math.min(1.4, r.v / 9) : dt / 80);
    // snow that goes leaves the hair dark and wet for a minute or two
    if (c.snowTo < c.snow - 0.02) c.melt = toward(c.melt, 0.95, dt / 14);
    else if (c.melt) c.melt = toward(c.melt, 0, dt / 100);
    c.snow = toward(c.snow, c.snowTo, dt / 45);
    this.C.uMelt.value = c.melt;
    this.C.uSoak.value.set(c.line, Math.min(1, c.wet * 1.25), Math.min(1, c.all * 1.1), c.sweat);
    this.C.uDirt.value.set(c.mud, c.muddry, c.dust, c.snow);
  }
  shade(on) {
    if (on !== this.shaded) {
      this.shaded = on;
      this.skin.castShadow = this.ears.castShadow = on;
      if (this.antlers) this.antlers.castShadow = on;
    }
  }
  // squared distance from the camera to a joint
  apart(name) {
    const p = this.rig.P[this.rig.ix[name]],
      s = this.scale,
      c = lens.p;
    return (p.x * s - c.x) ** 2 + (p.y * s - c.y) ** 2 + (p.z * s - c.z) ** 2;
  }
  bonePos(name, out = new THREE.Vector3()) {
    return out.copy(this.rig.P[this.rig.ix[name]]).multiplyScalar(this.scale);
  }
  headPoint(x, u, v, out = new THREE.Vector3()) {
    const r = this.rig,
      i = r.ix.head,
      a = (-32 * Math.PI) / 180;
    const z = u * Math.cos(a) - v * Math.sin(a),
      y = u * Math.sin(a) + v * Math.cos(a);
    return out
      .set(x, 0.01 + y, 0.015 + z)
      .applyQuaternion(r.Q[i])
      .add(r.P[i])
      .multiplyScalar(this.scale);
  }
}
// the painted coat is a touch paler and cooler than bulls are in evening light
const COAT = new THREE.Color().setRGB(0.665, 0.59, 0.5, THREE.LinearSRGBColorSpace);
const hv = new THREE.Vector3(),
  ha = new THREE.Vector3(),
  hq = new THREE.Quaternion();
