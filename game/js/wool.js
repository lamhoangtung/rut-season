// The long wool of a bison: beard, the mop between the horns, the trousers of the forelegs, throat and brisket, and thinly over the cape, so
// that the outline is ragged. Short hair is drawn by the shells of the elk's coat; hair as long as a hand has to hang, so these are locks:
// narrow strips that grow out of the skin the way the coat is combed, fall by their weight and swing with the animal.
import * as THREE from 'three';
import { lockMaterial } from './coat.js';
import { lerp, ss } from './elk-math.js';

const SEG = 5,
  made = new WeakMap();
// how many locks a patch of skin wants, by the length of its hair in metres
const LONG = 0.052,
  want = l => (l > LONG ? 1 + (l - LONG) * 34 : l > 0.03 ? 0.13 : 0),
  // the end of the tail, on the animal at rest: a tassel of long fine hair
  tassel = (x, y, z) => z < -0.67 && y < 0.93 && y > 0.6 && Math.abs(x) < 0.07;

function grow(body, count) {
  if (made.has(body)) return made.get(body);
  const A = body.attributes,
    [p, nr, fur, uv, si, sw] = ['position', 'normal', 'fur', 'uv', 'skinIndex', 'skinWeight'].map(n => A[n].array),
    open = A.open?.array,
    ix = body.index.array,
    T = ix.length / 3,
    sum = new Float32Array(T),
    a = new THREE.Vector3(),
    b = new THREE.Vector3(),
    c = new THREE.Vector3();
  let all = 0,
    seed = 7;
  const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let t = 0; t < T; t++) {
    const [i, j, k] = [ix[t * 3], ix[t * 3 + 1], ix[t * 3 + 2]],
      w = tassel(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]) ? 5 : want((fur[i * 4 + 3] + fur[j * 4 + 3] + fur[k * 4 + 3]) / 3);
    if (w) {
      a.fromArray(p, i * 3);
      b.fromArray(p, j * 3).sub(a);
      c.fromArray(p, k * 3).sub(a);
      all += b.cross(c).length() * w;
    }
    sum[t] = all;
  }
  const V = count * (SEG + 1) * 2,
    o = { position: [3], normal: [3], uv: [2], color: [3], skinIndex: [4], skinWeight: [4], sway: [3], root: [2] };
  for (const n in o) o[n] = new THREE.BufferAttribute(n === 'skinIndex' ? new Uint16Array(V * 4) : new Float32Array(V * o[n][0]), o[n][0]);
  const at = new THREE.Vector3(),
    N = new THREE.Vector3(),
    comb = new THREE.Vector3(),
    side = new THREE.Vector3(),
    dir = new THREE.Vector3();
  let v = 0;
  for (let n = 0; n < count; n++) {
    const r = R() * all;
    let lo = 0,
      hi = T - 1;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      sum[m] < r ? (lo = m + 1) : (hi = m);
    }
    let u = R(),
      w = R();
    if (u + w > 1) (u = 1 - u), (w = 1 - w);
    const q = [ix[lo * 3], ix[lo * 3 + 1], ix[lo * 3 + 2]],
      k = [1 - u - w, u, w],
      mix = (s, d, j) => s[q[0] * d + j] * k[0] + s[q[1] * d + j] * k[1] + s[q[2] * d + j] * k[2],
      near = q[k.indexOf(Math.max(...k))],
      F = mix(fur, 4, 3);
    at.set(mix(p, 3, 0), mix(p, 3, 1), mix(p, 3, 2));
    const tail = tassel(at.x, at.y, at.z),
      long = tail || F > LONG;
    N.set(mix(nr, 3, 0), mix(nr, 3, 1), mix(nr, 3, 2)).normalize();
    comb.set(mix(fur, 4, 0), mix(fur, 4, 1), mix(fur, 4, 2)).normalize();
    const l = tail ? 0.09 + 0.09 * R() : long ? F * (1.15 + 0.85 * R()) : 0.045 + 0.04 * R(),
      wide = tail ? 0.006 + 0.006 * R() : long ? (0.011 + 0.017 * R()) * (0.8 + l * 2.4) : 0.013 + 0.012 * R(),
      // long hair is seen from everywhere, the short tufts of the cape only where it turns away from the eye
      pick = long ? 0.02 + 0.3 * R() : 0.4 + 0.42 * R(),
      shade = 0.72 + 0.46 * R(),
      ru = mix(uv, 2, 0),
      rv = mix(uv, 2, 1),
      sky = open ? open[near] / 255 : 1;
    side
      .crossVectors(N, comb)
      .normalize()
      .applyAxisAngle(comb, (R() - 0.5) * 1.7);
    at.addScaledVector(N, -0.006);
    dir
      .copy(N)
      .multiplyScalar(tail ? 0.16 : long ? 0.42 : 0.3)
      .add(comb)
      .addScaledVector(side, (R() - 0.5) * 0.5)
      .normalize();
    const curl = (R() - 0.5) * 0.5;
    for (let s = 0; s <= SEG; s++) {
      const t = s / SEG,
        h = wide * 0.5 * (1 - 0.6 * t * t),
        light = shade * lerp(0.62, 1.12, Math.sqrt(t));
      for (const e of [-1, 1]) {
        o.position.setXYZ(v, at.x + side.x * h * e, at.y + side.y * h * e, at.z + side.z * h * e);
        a.copy(N)
          .addScaledVector(side, e * 0.4)
          .normalize();
        o.normal.setXYZ(v, a.x, a.y, a.z);
        o.uv.setXY(v, e * 0.5 + 0.5, 1 - t);
        o.color.setXYZ(v, light, light, light);
        for (let j = 0; j < 4; j++) {
          o.skinIndex.array[v * 4 + j] = si[near * 4 + j];
          o.skinWeight.array[v * 4 + j] = sw[near * 4 + j];
        }
        o.sway.setXYZ(v, t * t * l, pick, sky);
        o.root.setXY(v, ru, rv);
        v++;
      }
      at.addScaledVector(dir, l / SEG);
      dir
        .addScaledVector(comb, 0.3)
        .addScaledVector(side, curl)
        .addScaledVector(N, -0.1 * ss(0, 0.5, t));
      dir.y -= long ? 0.3 : 0.12;
      dir.normalize();
    }
  }
  // from further away: fewer steps along each lock, then only some of the locks (they come in random order)
  const some = (steps, part) => {
      const g = new THREE.BufferGeometry(),
        m = Math.ceil(count * part),
        out = new (V > 65535 ? Uint32Array : Uint16Array)(m * (steps.length - 1) * 6);
      for (let i = 0, z = 0; i < m; i++)
        for (let s = 1; s < steps.length; s++) {
          const e = (i * (SEG + 1) + steps[s - 1]) * 2,
            f = (i * (SEG + 1) + steps[s]) * 2;
          for (const x of [e, f, e + 1, e + 1, f, f + 1]) out[z++] = x;
        }
      for (const n in o) g.setAttribute(n, o[n]);
      return g.setIndex(new THREE.BufferAttribute(out, 1));
    },
    lod = [some([0, 1, 2, 3, 4, 5], 1), some([0, 1, 3, 5], 1), some([0, 2, 5], 0.6), some([0, 3, 5], 0.35)];
  made.set(body, lod);
  return lod;
}
// e: an Elk of a woolly kind, made with lockCount 0. Returns what to call with its distance in metres
export function woolly(e, sh, { count = 2600, tint = 0xffffff } = {}) {
  const lod = grow(e.K.parts.body, count),
    m = (e.lockM = lockMaterial(sh, tint, e.C)), // the elk tells this one how the hair sways
    s = new THREE.SkinnedMesh(lod[0], m);
  s.bind(e.skeleton, new THREE.Matrix4());
  s.frustumCulled = false;
  s.receiveShadow = true;
  e.group.add(s);
  return d => {
    s.visible = d < 30;
    s.geometry = lod[d < 4 ? 0 : d < 9 ? 1 : d < 17 ? 2 : 3];
  };
}
