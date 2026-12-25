// The shape of the land and where things are on it: rolling meadow, track, creek, wallow, trails, groves, good grazing.
// The height formula exists twice, once in JavaScript for hooves and once in GLSL for the grass. Both read the same creek table,
// so they agree to a fraction of a millimetre.
import * as THREE from 'three';
import { noiseGrid, halves, early } from './light.js';
import { clamp, ss, lerp } from './elk-math.js';

export const LIMIT = 76; // how far from the middle the bull may roam
export const roadX = z => 46 + 9 * Math.sin(z * 0.018);
export const WALLOW = { x: -27, z: -6, r: 2.2 }; // mud to roll in
const wave = (x, z) =>
    1.1 * Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.6) + 0.46 * Math.sin(x * 0.047 + z * 0.031) + 0.12 * Math.sin(x * 0.16 - z * 0.11 + 2),
  track = z => wave(roadX(z), z) - 0.06, // the track is cut level into the rolling ground
  fall = (x, z) => (x * x + z * z < 9999 ? 0 : 26 * ss(100, 210, Math.hypot(x, z))); // the meadow is a shelf: past the trees the ground drops into the valley

// ---- the creek runs from south (+z) to north on the west side: riffles where it is wide and shallow, a pool where it slows down
const through = P => z => {
  // smooth curve through points [z, value]
  if (z <= P[0][0]) return P[0][1];
  for (let i = 1; i < P.length; i++)
    if (z < P[i][0]) {
      const t = (z - P[i - 1][0]) / (P[i][0] - P[i - 1][0]);
      return lerp(P[i - 1][1], P[i][1], t * t * (3 - 2 * t));
    }
  return P[P.length - 1][1];
};
const bump = (z, c, w) => Math.exp(-(((z - c) / w) ** 2)),
  FORDS = [20.5, -13.5]; // where the trails cross
export const creekX = z => -34 + 6 * Math.sin(z * 0.05 + 0.8) + 2.5 * Math.sin(z * 0.13) + 0.17 * Math.sin(z * 1.3 + 0.6) + 0.11 * Math.sin(z * 0.77 + 2); // the last two keep the banks from running straight
const bendAt = z => clamp((-0.015 * Math.sin(z * 0.05 + 0.8) - 0.04225 * Math.sin(z * 0.13)) / 0.034, -1, 1); // which way it curves: + towards +x
const ford = z => Math.max(...FORDS.map(f => bump(z, f, 4.6)));
const halfAt = z => 1.55 + 3.3 * bump(z, 6, 6) + 0.3 * Math.sin(z * 0.23 + 1) + 0.13 * Math.sin(z * 1.1 + 2.1) + 0.09 * Math.sin(z * 1.47) + 0.75 * ford(z);
// the surface only ever steps down on its way: long flat reaches with short riffles between them
const levelAt = through([
  [-230, -0.8],
  [-150, -0.66],
  [-104, -0.6],
  [-98, -0.5],
  [-62, -0.47],
  [-54, -0.36],
  [-20, -0.31],
  [-11, -0.07],
  [16, -0.04],
  [25, 0.1],
  [54, 0.14],
  [62, 0.28],
  [92, 0.33],
  [99, 0.44],
  [150, 0.5],
  [230, 0.6],
]);
const slopeAt = z => (levelAt(z + 1) - levelAt(z - 1)) / 2;
const N = 901,
  Z0 = -225,
  STEP = 0.5,
  tab = new Float32Array(N * 2 * 4);
for (let i = 0; i < N; i++) {
  const z = Z0 + i * STEP,
    f = ford(z),
    fast = clamp(slopeAt(z) / 0.028, 0, 1);
  tab.set([creekX(z), halfAt(z), levelAt(z), 0.44 + 0.1 * Math.sin(z * 0.17) - 0.24 * f], i * 4);
  tab.set(
    [bendAt(z) * (1 - f), lerp(0.36 + 0.07 * Math.sin(z * 0.31 + 2) + 0.42 * bump(z, 6, 7.5), 0.15, Math.max(f, fast * 0.8)), 1 + 0.9 * f, fast],
    (N + i) * 4,
  );
}
export const creekMap = new THREE.DataTexture(tab, N, 2, THREE.RGBAFormat, THREE.FloatType);
creekMap.needsUpdate = true;
const place = () => ({ x: 0, half: 0, level: 0, bank: 0, bend: 0, deep: 0, wide: 0, fast: 0 }),
  K = place();
export function creekAt(z, o = K) {
  const t = clamp((z - Z0) / STEP, 0, N - 1.001),
    i = Math.floor(t) * 4,
    j = i + N * 4,
    f = t - Math.floor(t);
  o.x = tab[i] + (tab[i + 4] - tab[i]) * f;
  o.half = tab[i + 1] + (tab[i + 5] - tab[i + 1]) * f;
  o.level = tab[i + 2] + (tab[i + 6] - tab[i + 2]) * f;
  o.bank = tab[i + 3] + (tab[i + 7] - tab[i + 3]) * f;
  o.bend = tab[j] + (tab[j + 4] - tab[j]) * f;
  o.deep = tab[j + 1] + (tab[j + 5] - tab[j + 1]) * f;
  o.wide = tab[j + 2] + (tab[j + 6] - tab[j + 2]) * f;
  o.fast = tab[j + 3] + (tab[j + 7] - tab[j + 3]) * f;
  return o;
}
export const creekHalf = z => creekAt(z).half;
export const waterLevel = (x, z) => creekAt(z).level - fall(x, z);
const REACH = 17; // how far from the water's edge the land leans towards the creek
function carve(h, x, c) {
  const d = x - c.x,
    e = Math.abs(d);
  if (e >= c.half + REACH) return h;
  h = lerp(h, c.level + c.bank, 1 - ss(c.half + 2, c.half + REACH, e));
  const o = clamp((-d * c.bend) / c.half, -1, 1) * 0.5 + 0.5; // 1 on the outside of a bend: a cut bank. 0 inside: a gravel bar
  if (e > c.half) {
    const w = lerp(3, 1, o) * c.wide;
    if (e >= c.half + w) return h;
    const t = (e - c.half) / w;
    return c.level + (h - c.level) * lerp(t * t * (3 - 2 * t), 1 - (1 - t) ** 2.4, o);
  }
  const u = e / c.half;
  return c.level - c.deep * (1 - u ** 2.4) * (1 + (o * 1.1 - 0.4) * u);
}
// everything about a line of equal z that does not depend on x. Who asks for many places on one line makes it once
export const newLine = () => ({ z: 0, road: 0, track: NaN, c: place() });
export function lineAt(z, l) {
  l.z = z;
  l.road = roadX(z);
  l.track = NaN; // worked out when somebody asks for a place near it
  creekAt(z, l.c);
  return l;
}
export function heightOn(l, x) {
  const z = l.z,
    e = Math.abs(x - l.road);
  let h = wave(x, z);
  if (e < 9) {
    if (l.track !== l.track) l.track = track(z);
    h = lerp(h, l.track, 1 - ss(2.2, 9, e));
  }
  h = carve(h, x, l.c);
  if (Math.abs(x - WALLOW.x) < 3.4 && Math.abs(z - WALLOW.z) < 3.4) {
    const w = Math.hypot(x - WALLOW.x, z - WALLOW.z);
    if (w < 3.4) h += 0.07 * ss(1.6, 2.4, w) * (1 - ss(2.4, 3.4, w)) - 0.26 * (1 - ss(0.4, 2.2, w));
  }
  return h - fall(x, z);
}
const HERE = newLine();
export const height = (x, z) => heightOn(lineAt(z, HERE), x);
export const waterDepth = (x, z) => {
  const c = creekAt(z);
  return Math.abs(x - c.x) < c.half ? Math.max(0, c.level - fall(x, z) - height(x, z)) : 0;
};

export const AREA = 300; // metres covered by the maps of the meadow
// the same in GLSL. uH holds the plain with the track (x) plus what half floats round off (y)
export const LAND = `uniform highp sampler2D uCk, uH;
mat2x4 creekAt(float z){ float t = clamp((z - ${Z0.toFixed(1)}) / ${STEP.toFixed(1)}, 0., ${(N - 1.001).toFixed(3)}), f = fract(t); int i = int(t); return mat2x4(mix(texelFetch(uCk, ivec2(i, 0), 0), texelFetch(uCk, ivec2(i + 1, 0), 0), f), mix(texelFetch(uCk, ivec2(i, 1), 0), texelFetch(uCk, ivec2(i + 1, 1), 0), f)); }
float landY(vec2 p){ vec2 q = texture2D(uH, p / ${AREA.toFixed(1)} + .5).xy; float h = q.x + q.y;
 if (p.x > -66. && p.x < -2.) { mat2x4 C = creekAt(p.y); float d = p.x - C[0].x, e = abs(d), hw = C[0].y; if (e < hw + ${REACH.toFixed(1)}) { h = mix(h, C[0].z + C[0].w, 1. - smoothstep(hw + 2., hw + ${REACH.toFixed(1)}, e)); float o = clamp(-d * C[1].x / hw, -1., 1.) * .5 + .5, w = mix(3., 1., o) * C[1].z, u = e / hw, t = clamp((e - hw) / w, 0., 1.); h = e > hw ? C[0].z + (h - C[0].z) * mix(t * t * (3. - 2. * t), 1. - pow(1. - t, 2.4), o) : C[0].z - C[1].y * (1. - pow(u, 2.4)) * (1. + (o * 1.1 - .4) * u); }
  float w = distance(p, vec2(${WALLOW.x.toFixed(1)}, ${WALLOW.z.toFixed(1)})); h += .07 * smoothstep(1.6, 2.4, w) * (1. - smoothstep(2.4, 3.4, w)) - .26 * (1. - smoothstep(.4, 2.2, w)); }
 return h - 26. * smoothstep(100., 210., length(p)); }`;
// two lawns near the creek, bitten short all summer: here even a calf born this morning can be seen from head to hoof
export const MEADOWS = [
  { x: -12, z: -9, r: 7.5 },
  { x: -29, z: -47, r: 7 },
];
export const shortAt = (x, z) => MEADOWS.some(m => Math.hypot(m.x - x, m.z - z) < m.r * 0.92);
export const heightMap = early(() => {
  const S = 1024,
    d = new Uint16Array(S * S * 2),
    // the same sum as in wave(), with its sines looked up by column and row
    at = Float64Array.from({ length: S }, (_, i) => ((i + 0.5) / S - 0.5) * AREA),
    w1 = at.map(v => 1.1 * Math.sin(v * 0.021 + 1.3)),
    s2 = at.map(v => Math.sin(v * 0.047)),
    c2 = at.map(v => Math.cos(v * 0.047)),
    s3 = at.map(v => Math.sin(v * 0.16 + 2)),
    c3 = at.map(v => Math.cos(v * 0.16 + 2)),
    line = new Float64Array(S),
    row = z => {
      const r1 = Math.cos(z * 0.017 - 0.6),
        rs2 = Math.sin(z * 0.031),
        rc2 = Math.cos(z * 0.031),
        rs3 = Math.sin(z * 0.11),
        rc3 = Math.cos(z * 0.11);
      for (let x = 0; x < S; x++) line[x] = w1[x] * r1 + 0.46 * (s2[x] * rc2 + c2[x] * rs2) + 0.12 * (s3[x] * rc3 - c3[x] * rs3);
    };
  for (let y = 0; y < S; y++) {
    const z = at[y],
      road = roadX(z),
      flat = track(z),
      from = Math.floor(((road - 9) / AREA + 0.5) * S - 1);
    row(z);
    for (let x = from; x < from + 65; x++) line[x] = lerp(line[x], flat, 1 - ss(2.2, 9, Math.abs(at[x] - road)));
    halves(line, d, y * S * 2, 2);
    halves(line, d, y * S * 2 + 1, 2);
  }
  const t = new THREE.DataTexture(d, S, S, THREE.RGFormat, THREE.HalfFloatType);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
});

// ---- where things are. Groves inside the meadow are real trees you can walk up to: kind 0 spruce, 1 aspen
export const GROVES = [
  // the sleeping place in the north
  [-13, -51, 0, 7.6],
  [-19.5, -49.5, 0, 5.4],
  [-9.4, -55.5, 0, 8.8],
  [-16.4, -56.8, 0, 6.6],
  [-6.2, -50.6, 1, 10.4],
  [-10.6, -44.4, 1, 9],
  [-22.6, -53.4, 1, 11.2],
  [-4.8, -57.2, 1, 9.8],
  [-1.6, -53, 1, 8.6],
  // by the water
  [-18.6, 30.4, 1, 10.6],
  [-15.4, 33.8, 1, 9.2],
  [-19.8, 35.6, 1, 11.4],
  [-13.2, 37.6, 0, 4.6],
  [-46.5, 6.5, 0, 6.8],
  [-49.8, 9.6, 1, 10.2],
  [-47.6, 12.8, 1, 8.8],
  // far bank
  [-55, -20, 0, 9.2],
  [-59, -16.5, 0, 7.4],
  [-57.6, -24.4, 1, 10.8],
  [-62, -21, 1, 9.4],
  [-52.4, 36.5, 0, 8.4],
  [-56, 40.5, 1, 11],
  [-57.6, 33.8, 1, 9.6],
  // out in the open
  [24.5, -33, 1, 10.2],
  [27.4, -35.8, 1, 8.4],
  [21.6, -37.4, 0, 5.2],
  [14.5, 47, 0, 7.8],
  [18.6, 50.4, 1, 10.8],
  [11.2, 52.6, 1, 9.4],
  [62.5, -27, 0, 8.6],
  [65.8, -23, 1, 10.4],
  [60.8, 24, 1, 9.8],
  [64, 28, 0, 7],
];
// young spruces that came up beside the old ones
export const YOUNG = [
  [-9.9, -52.2, 0, 1.9],
  [-7.4, -54.7, 0, 2.9],
  [-18.6, -57.1, 0, 2.1],
  [-44.3, 6.5, 0, 2.1],
  [-53.3, -22.1, 0, 2.4],
  [-57, -15.7, 0, 4.1],
  [-53.2, 34.5, 0, 1.9],
  [12.6, 48.1, 0, 2.4],
  [64.7, -27, 0, 2.6],
  [66.2, 28, 0, 2.9],
];
// young trees to rub antlers on; the first of them has always been here
export const RUBS = [
  [-12, -30, 0, 3.1],
  [9.4, -36.5, 0, 2.7],
  [-20.4, 17.5, 0, 3.4],
  [22, 34.5, 0, 2.9],
  [-46.4, -9.6, 0, 3.2],
  [31.5, -13, 1, 4.6],
  [-8, 41.5, 1, 5],
  [-23.4, -39, 1, 4.4],
];
export const BEDS = [
  { x: -14.6, z: -47.2, r: 1.5 },
  { x: -11.2, z: -48.4, r: 1.35 },
  { x: -17.6, z: -52.4, r: 1.4 },
  { x: -52.6, z: 39.2, r: 1.4 },
];
export const PATCHES = [
  // the best grazing: x, z, radius, how rich
  { x: -20.5, z: 9, r: 5.5, k: 1 },
  { x: -41, z: 1, r: 5, k: 0.95 },
  { x: -22, z: -22, r: 6, k: 0.9 },
  { x: -31, z: 34, r: 5, k: 0.85 },
  { x: 6, z: 27, r: 6.5, k: 0.7 },
  { x: 17, z: -16, r: 6, k: 0.65 },
  { x: -3, z: -39, r: 5.5, k: 0.72 },
  { x: 30, z: 14, r: 5.5, k: 0.62 },
  { x: -47, z: -34, r: 6.5, k: 0.85 },
  { x: -9, z: 62, r: 7, k: 0.7 },
  { x: 44, z: -44, r: 6, k: 0.6 },
  { x: 5, z: -66, r: 6.5, k: 0.66 },
];
// single-file game trails, trodden to bare earth
const PATHS = [
  [
    [14, 80],
    [6, 66],
    [-3, 52],
    [-9, 43],
    [-16, 27],
    [-21.5, 21.6],
    [-26.9, 20.5],
    [-33, 20],
    [-44, 15],
    [-56, 22],
    [-66, 27],
    [-80, 31],
  ],
  [
    [2, -82],
    [-4, -70],
    [-8.4, -60],
    [-12.6, -53.4],
    [-14, -46],
    [-17.4, -36],
    [-23, -24],
    [-29.6, -15.4],
    [-35.6, -13.5],
    [-42, -14.4],
    [-52, -17],
    [-64, -25],
    [-80, -32],
  ],
  [
    [-14, -46],
    [-10.4, -36],
    [-12.8, -29],
    [-18, -18],
    [-23.6, -9.4],
    [-24.4, -2],
    [-22.8, 4.6],
    [-18.6, 13],
    [-16, 27],
  ],
  [
    [-10.4, -36],
    [0, -38.6],
    [9, -35],
    [20, -27],
    [31, -14.6],
    [37, -10],
    [41, 3],
  ],
  [
    [-18.6, 13],
    [-6, 12],
    [8, 19],
    [20.6, 33],
    [17, 48],
    [6, 66],
  ],
];
const spline = P => {
  const o = [],
    at = i => P[clamp(i, 0, P.length - 1)];
  for (let i = 0; i < P.length - 1; i++) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let k = 0; k < 4; k++) {
      const t = k / 4,
        f = q => 0.5 * (2 * b[q] + (c[q] - a[q]) * t + (2 * a[q] - 5 * b[q] + 4 * c[q] - d[q]) * t * t + (3 * b[q] - a[q] - 3 * c[q] + d[q]) * t ** 3);
      o.push([f(0), f(1)]);
    }
  }
  o.push(P[P.length - 1]);
  return o;
};
export const TRAILS = PATHS.map(spline);
export const trailSegments = TRAILS.flatMap(P => P.slice(1).map((b, i) => new THREE.Vector4(P[i][0], P[i][1], b[0], b[1])));
const SEG = Float64Array.from(trailSegments.flatMap(s => [s.x, s.y, s.z - s.x, s.w - s.y, (s.z - s.x) * (s.z - s.x) + (s.w - s.y) * (s.w - s.y)]));
export function trailDist(x, z) {
  let m = 99 * 99,
    mx = 99,
    mz = 0;
  for (let i = 0; i < SEG.length; i += 5) {
    const t = clamp(((x - SEG[i]) * SEG[i + 2] + (z - SEG[i + 1]) * SEG[i + 3]) / SEG[i + 4], 0, 1),
      ex = x - SEG[i] - SEG[i + 2] * t,
      ez = z - SEG[i + 1] - SEG[i + 3] * t,
      d = ex * ex + ez * ez;
    if (d < m) {
      m = d;
      mx = ex;
      mz = ez;
    }
  }
  return Math.hypot(mx, mz);
}
// how good the grazing is before anybody has eaten there, 0..1: a map of n x n squares, `cell` metres each, around the middle of the meadow
export function richMap(n, cell) {
  const out = new Float32Array(n * n),
    at = i => (i + 0.5) * cell - (n * cell) / 2,
    wide = noiseGrid(n, i => at(i) * 0.013 + 0.1, 1),
    fine = noiseGrid(n, i => at(i) * 0.047, 1);
  const row = (j, z, c, road, by) => {
    for (let i = 0; i < n; i++) {
      const x = at(i),
        q = i + j * n,
        e = Math.abs(x - c.x) - c.half;
      if (e < 0.5 || Math.abs(x - road) < 3.4 || (x - WALLOW.x) ** 2 + (z - WALLOW.z) ** 2 < 9) continue;
      const f = fine[q];
      let k = 0.3 + 0.35 * ss(0.5, 0.68, wide[q] * 0.6 + f * 0.4) + 0.4 * (1 - ss(2, 9, e));
      for (const p of by) {
        if (Math.abs(x - p.x) >= p.r * 1.3) continue;
        const d = Math.hypot(x - p.x, z - p.z) / p.r;
        if (d < 1.3) k = Math.max(k, p.k * (1 - ss(0.45, 1.15, d + (f - 0.5) * 0.7)));
      }
      out[q] = clamp(k, 0, 1);
    }
  };
  for (let j = 0; j < n; j++) {
    const z = at(j);
    row(
      j,
      z,
      creekAt(z),
      roadX(z),
      PATCHES.filter(p => Math.abs(z - p.z) < p.r * 1.3),
    );
  }
  return out;
}
