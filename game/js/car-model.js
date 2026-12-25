// What a car looks like: unpacks the models made by tools/car-build.mjs and draws them in three calls (body with everything solid on
// it, glass, four wheels). One material per car covers paint, chrome, rubber, cloth and lamps: every point knows what it is made of.
// Dents, broken glass, lights, dirt and who sits inside are numbers handed to the shader, so nothing is rebuilt while driving.
import * as THREE from 'three';
import { uniforms } from './light.js';
import { clamp } from './elk-math.js';

// what things are made of, in the order tools/car-lib.mjs numbers them: colour (linear), roughness | metal, lacquer, dust it holds, pattern
// (1 worn paint, 2 wood, 3 hay)
const M = (r, g, b, rough, metal = 0, coat = 0, dust = 1, pattern = 0) => [r, g, b, rough, metal, coat, dust, pattern];
export const LIST = {
  paint: M(0.6, 0.6, 0.58, 0.4, 0, 1),
  paint2: M(0.6, 0.6, 0.58, 0.4, 0, 1),
  black: M(0.022, 0.022, 0.023, 0.6, 0, 0, 0.8),
  chrome: M(0.62, 0.62, 0.61, 0.16, 1, 0, 0.45),
  rubber: M(0.021, 0.02, 0.02, 0.86, 0, 0, 0.85),
  alloy: M(0.42, 0.42, 0.43, 0.32, 0.9, 0.3, 0.7),
  dark: M(0.012, 0.012, 0.012, 0.9, 0, 0, 0.5),
  cloth: M(0.05, 0.047, 0.044, 0.95, 0, 0, 0),
  skin: M(0.2, 0.115, 0.08, 0.6, 0, 0, 0),
  shirt: M(0.1, 0.12, 0.16, 0.95, 0, 0, 0),
  coat: M(0.06, 0.05, 0.035, 0.95, 0, 0, 0),
  bowl: M(0.75, 0.75, 0.74, 0.12, 1, 0, 0),
  plate: M(0.5, 0.5, 0.46, 0.5, 0, 0, 0.9),
  rust: M(0.13, 0.055, 0.025, 0.9, 0.1, 0, 0.8),
  wood: M(0.3, 0.2, 0.11, 0.9, 0, 0, 0.4, 2),
  hay: M(0.5, 0.36, 0.13, 0.95, 0, 0, 0, 3),
  canvas: M(0.2, 0.17, 0.11, 0.95, 0, 0, 0.2),
  steel: M(0.26, 0.255, 0.25, 0.5, 0.75, 0, 0.8),
  lens: M(0.6, 0.6, 0.6, 0.1, 0, 0, 0.5),
  red: M(0.34, 0.012, 0.01, 0.3, 0, 0.6, 0.4),
  amber: M(0.62, 0.19, 0.015, 0.25, 0, 0.8, 0.4),
  white: M(0.58, 0.57, 0.53, 0.5, 0, 0.4, 0.9),
  blue: M(0.03, 0.075, 0.19, 0.3, 0, 0.8, 0.3),
  hair: M(0.035, 0.022, 0.014, 0.8, 0, 0, 0),
  // glass: colour, how much it covers | what of the dust shows
  window: M(0.01, 0.013, 0.012, 0.6, 0, 0, 0.5),
  privacy: M(0.006, 0.007, 0.008, 0.82, 0, 0, 0.5),
  clear: M(0.5, 0.52, 0.53, 0.1, 0, 0, 0.6),
  redglass: M(0.42, 0.008, 0.006, 0.66, 0, 0, 0.5),
  amberglass: M(0.7, 0.2, 0.01, 0.6, 0, 0, 0.5),
  smoke: M(0.03, 0.03, 0.032, 0.6, 0, 0, 0.5),
  brass: M(0.5, 0.34, 0.12, 0.35, 0.9, 0, 0.6),
  net: M(0.03, 0.05, 0.035, 0.9, 0, 0, 0.4),
};
export const MATS = Object.keys(LIST);
export const DENTS = 10; // how many dents a car keeps
const SIZE = 0.58; // how wide a dent is, the same in the contact field

// ---- unpacking
// text back to bytes, with the browser's own reader where there is one
export function bytes(text) {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(text);
  const s = atob(text),
    n = s.length,
    a = new Uint8Array(n);
  for (let i = 0; i < n; i++) a[i] = s.charCodeAt(i);
  return a;
}
// The work is cut into short runs (every `yield` is a place to stop), so that a car can be got ready while the game runs. The runs
// themselves are plain functions: a loop inside a generator is several times slower.
const STEP = 1500;
const unoct = (a, b, o, i) => {
  let x = a / 32767,
    y = b / 32767;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) {
    const p = (1 - Math.abs(y)) * (x < 0 ? -1 : 1);
    y = (1 - Math.abs(x)) * (y < 0 ? -1 : 1);
    x = p;
  }
  const l = 32767 / Math.sqrt(x * x + y * y + z * z);
  o[i] = x * l;
  o[i + 1] = y * l;
  o[i + 2] = z * l;
};
// numbers were stored as steps from the one before, low and high bytes apart, so that they zip well
const sum1 = (raw, at, i, end, out, o, width, v) => {
  for (; i < end; i++) out[i * width + o] = v = (v + raw[at + i]) & 255;
  return v;
};
const sum2 = (raw, at, n, i, end, out, o, width, v) => {
  for (; i < end; i++) out[i * width + o] = v = (v + raw[at + i] + (raw[at + n + i] << 8)) & 65535;
  return v;
};
function* sum(raw, at, n, width, bytes, out) {
  for (let c = 0; c < width; c++, at += n * bytes)
    for (let i = 0, v = 0; i < n; i += STEP * 4, yield) {
      const end = Math.min(n, i + STEP * 4);
      v = bytes === 2 ? sum2(raw, at, n, i, end, out, c, width, v) : sum1(raw, at, i, end, out, c, width, v);
    }
  return out;
}
const corner = (raw, at, n, i, end, out, top) => {
  for (; i < end; i++) {
    const d = raw[at + i] | (raw[at + n + i] << 8);
    out[i] = top - d;
    if (!d) top++;
  }
  return top;
};
function* corners(raw, at, n) {
  const out = new Uint16Array(n);
  for (let i = 0, top = 0; i < n; i += STEP * 4, yield) top = corner(raw, at, n, i, Math.min(n, i + STEP * 4), out, top);
  return out;
}
function points(p, o, c, i, end, a, m, pos, nor, kind) {
  for (; i < end; i++, a += 4) {
    pos[a] = m ? 65534 - p[i * 3] : p[i * 3];
    pos[a + 1] = p[i * 3 + 1];
    pos[a + 2] = p[i * 3 + 2];
    unoct(o[i * 2], o[i * 2 + 1], nor, a);
    if (m) nor[a] = -nor[a];
    for (let j = 0; j < 4; j++) kind[a + j] = c[i * 4 + j];
    // the mirrored half has parts and lamps of its own: windows from 16 on, lenses from 40 on, left and right indicators
    if (m) {
      if (kind[a + 2] >= 16) kind[a + 2] += 12;
      if (kind[a + 3] === 4 || kind[a + 3] === 7) kind[a + 3]++;
    }
  }
}
const triangles = (ix, i, end, b, at, index, k) => {
  for (; i < end; i += 3, k += 3) {
    index[k] = ix[i] + at;
    index[k + 1] = ix[i + b] + at;
    index[k + 2] = ix[i + 3 - b] + at;
  }
};
// sets of points, some of them stored for the left half only, put into one buffer. Returns { pos, nor, kind, index, ranges }
function* gather(raw, sets) {
  let n = 0,
    t = 0;
  for (const L of sets) for (const [s, both] of L) (n += s.n * (both ? 2 : 1)), (t += s.t * (both ? 2 : 1));
  const pos = new Uint16Array(n * 4),
    nor = new Int16Array(n * 4),
    kind = new Uint8Array(n * 4),
    index = n > 65535 ? new Uint32Array(t * 3) : new Uint16Array(t * 3),
    ranges = [];
  let at = 0,
    k = 0;
  for (const L of sets) {
    const from = k;
    for (const [s, both] of L) {
      const p = yield* sum(raw, s.p, s.n, 3, 2, new Uint16Array(s.n * 3)),
        o = yield* sum(raw, s.o, s.n, 2, 2, new Int16Array(s.n * 2)),
        c = yield* sum(raw, s.k, s.n, 4, 1, new Uint8Array(s.n * 4)),
        ix = yield* corners(raw, s.i, s.t * 3);
      for (let m = 0; m < (both ? 2 : 1); m++) {
        for (let i = 0; i < s.n; i += STEP, yield) points(p, o, c, i, Math.min(s.n, i + STEP), (at + i) * 4, m, pos, nor, kind);
        for (let i = 0; i < s.t * 3; i += STEP * 3, yield) triangles(ix, i, Math.min(s.t * 3, i + STEP * 3), m ? 2 : 1, at, index, k + i);
        k += s.t * 3;
        at += s.n;
      }
    }
    ranges.push([from, k - from]);
  }
  return { pos, nor, kind, index, ranges, n };
}
// the grid of distances to the bodywork: first of every row, then steps of four bits
const rows = (raw, at, row, r, end, nx, out) => {
  for (; r < end; r++) {
    const a = at + r * row;
    let v = (raw[a] << 24) >> 24;
    out[r * nx] = v;
    for (let i = 1; i < nx; i++) {
      v += ((raw[a + 1 + ((i - 1) >> 1)] >> ((i - 1) & 1 ? 4 : 0)) & 15) - 8;
      out[r * nx + i] = v;
    }
  }
};
function* grid({ h, o, n, at }, raw) {
  const [nx, ny, nz] = n,
    out = new Int8Array(nx * ny * nz);
  for (let r = 0; r < ny * nz; r += 128, yield) rows(raw, at, 1 + Math.ceil((nx - 1) / 2), r, Math.min(ny * nz, r + 128), nx, out);
  return { h, o, n, cm: out };
}
export function* everything(meta, raw) {
  const pick = glass => meta.lods.map(L => Object.entries(L).flatMap(([k, s]) => (k.endsWith('Glass') === glass ? [[s, k.startsWith('half')]] : [])));
  return {
    body: yield* gather(raw, pick(false)),
    glass: yield* gather(raw, pick(true)),
    wheel: yield* gather(
      raw,
      meta.wheel.map(s => [[s, false]]),
    ),
    field: yield* grid(meta.field, raw),
  };
}
const whole = g => {
  for (;;) {
    const s = g.next();
    if (s.done) return s.value;
  }
};
// the same with pauses: never longer than `ms` at a time, once per picture
export async function calmly(g, ms = 2.5, told) {
  for (;;) {
    const t = performance.now(),
      end = t + ms;
    do {
      const s = g.next();
      if (s.done) return s.value;
    } while (performance.now() < end);
    told?.(performance.now() - t);
    await new Promise(r => setTimeout(r, 14));
  }
}
export const unzip = async text =>
  new Uint8Array(await new Response(new Blob([bytes(text)]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
export const unpack = (meta, raw) => whole(everything(meta, raw));
export const unfield = (f, raw) => whole(grid(f, raw));
const geometry = (d, radius) => {
  const g = new THREE.BufferGeometry(),
    set = (n, a, size, norm) => {
      const b = new THREE.BufferAttribute(a, size, norm);
      b.onUpload(function () {
        this.array = new this.array.constructor(0); // it lives on the graphics chip now
      });
      g.setAttribute(n, b);
    };
  set('position', d.pos, 4, true);
  set('normal', d.nor, 4, true);
  set('kind', d.kind, 4, false);
  g.setIndex(new THREE.BufferAttribute(d.index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0.5, 0.5, 0.5), radius);
  g.userData.ranges = d.ranges;
  return g;
};

// ---- the shader pieces
const LIGHTS = [
  'vec3(0.)',
  'vec3(1., .84, .60)',
  'vec3(1., .035, .012)',
  'vec3(1., .035, .012)',
  'vec3(1., .36, .02)',
  'vec3(1., .36, .02)',
  'vec3(1., .95, .88)',
  'vec3(.10, .25, 1.)',
  'vec3(.10, .25, 1.)',
  'vec3(1., .8, .5)',
];
const VERT = `attribute vec4 kind; uniform vec4 uMat[${MATS.length * 2}], uDent[${DENTS}], uPush[${DENTS}], uLook; uniform vec3 uNeck[2]; uniform vec2 uSize; uniform ivec2 uGone; uniform int uDents; uniform float uLamp[${LIGHTS.length}];
varying vec4 vA, vB; varying vec3 vP, vPn; varying vec2 vAo;
// how far the metal is pushed in at a place, in metres
float dentAt(vec3 p, vec4 d){ vec3 q = (p - d.xyz) * vec3(1., 1.25, 1.); return d.w * pow(max(0., 1. - length(q) / ${SIZE}), 1.4); }`;
const BEGIN = `#include <begin_vertex>
 int part = int(kind.z + .5), what = int(kind.x + .5); vA = uMat[what * 2]; vB = uMat[what * 2 + 1]; vP = position * uSize.x - uSize.y; vPn = normal; vAo = vec2(kind.y / 255., uLamp[int(kind.w + .5)]);
 #ifdef WHEEL
  // the arch shades the upper half of the wheel, whichever way it is turned
  { vec3 q = mat3(instanceMatrix) * vP; float r = length(vP.yz) / uSize.y; vAo.x *= mix(1., .30, smoothstep(-.35, .75, q.y / uSize.y)) * mix(.25, 1., smoothstep(-.10, .02, vP.x)); vB.z *= .9; vP = vec3(q.x, vP.yz); }
 #else
  if (part == 3 || part == 4) { vec3 c = uNeck[part - 3], q = vP - c; vec2 a = part == 3 ? uLook.xy : uLook.zw; float C = cos(a.x), S = sin(a.x), D = cos(a.y), E = sin(a.y); q = vec3(q.x, D * q.y - E * q.z, E * q.y + D * q.z); q = vec3(C * q.x + S * q.z, q.y, -S * q.x + C * q.z); transformed = (c + q + uSize.y) / uSize.x; }
  for (int i = 0; i < uDents; i++) { float k = dentAt(vP, uDent[i]); if (vB.w < 9. && part < 1) transformed += uPush[i].xyz * k / uSize.x; }
 #endif
 if (((part < 32 ? uGone.x >> part : uGone.y >> (part - 32)) & 1) == 1) transformed = vec3(.5);
`;
// road dust: thick low down and behind the wheels, a film on the tail and on whatever faces up, washed into streaks, and it kills the shine
const DIRT = `varying vec4 vA, vB; varying vec3 vP, vPn; varying vec2 vAo;
// a lamp that is on. A coloured lens lets only its own colour through, however bright the bulb behind it is (the film curve would turn orange into cream), and its ribs show
vec3 lit(float more) { if (vAo.y <= 0.) return vec3(0.); float top = max(max(vA.r, vA.g), max(vA.b, .001)), tint = 1. - min(min(vA.r, vA.g), vA.b) / top, q = vP.y * 520.;
 return vA.rgb * mix(vec3(1.), vA.rgb / top, tint) * (1. + more / top) * vAo.y * (1. - .55 * tint * (.5 + .5 * cos(q))); }
 uniform vec4 uAxle, uDirt; uniform vec3 uDirtC;
float grimeAt(vec3 p, vec3 n){ vec2 q = vec2(p.z + p.x * .83, p.y + p.x * .29); vec4 a = texture2D(uN, q * .21), b = texture2D(uN, q * 1.3); float w = a.g * .6 + b.g * .4, fine = b.b * .55 + texture2D(uN, q * 4.7).b * .45;
 #ifdef WHEEL
  float r = length(p.yz) / uAxle.z; return clamp((.34 + .5 * w) * mix(.75, 1.15, smoothstep(.55, .95, r)) * uDirt.x, 0., .92);
 #else
  float h = p.y + (w - .5) * .8, low = smoothstep(uDirt.y, .30, h), fan = 0.;
  for (int i = 0; i < 2; i++) { float d = (i == 0 ? uAxle.x : uAxle.y) - p.z, v = p.y - uAxle.z; fan += smoothstep(-.1, .5, d) * smoothstep(1.7, .55, d) * smoothstep(1.05, .1, v - d * .12 + (w - .5) * .5); }
  float up = max(n.y, 0.), tail = smoothstep(uDirt.z + .22, uDirt.z, p.z) * smoothstep(-.2, -.9, n.z), streak = texture2D(uN, vec2(q.x * 1.9, q.y * .07)).g;
  float d = low * low * .60 + fan * .42 * step(.3, abs(n.x)) + up * (.07 + .26 * w) + tail * (.30 + .30 * w); d *= .45 + .7 * w + .4 * (streak - .5) * step(up, .6) + .75 * (fine - .5);
  return clamp(d * uDirt.x + .05 * uDirt.x, 0., .93);
 #endif
}`;
const DENTED = `
 #ifndef WHEEL
 if (uDents > 0) { vec3 g = vec3(0.); for (int i = 0; i < uDents; i++) { vec3 q = (vP - uDent[i].xyz) * vec3(1., 1.25, 1.); float l = length(q); if (l > ${SIZE}) continue; float t = 1. - l / ${SIZE}; g += uDent[i].w * 1.4 * pow(t, .4) / ${SIZE} * q / max(l, .02);
   // sheet metal folds: creases that run out from the blow
   vec3 s = sin(q * vec3(23., 19., 21.) + sin(q.zxy * 13.) * 1.7 + float(i) * 2.1); g += s * s.yzx * uDent[i].w * 5. * t * t; }
  normal = normalize(normal + normalMatrix * (g - vPn * dot(g, vPn)) * .9); }
 #endif`;
const swap = (s, a, b) => {
  if (!s.includes(a)) throw Error('three.js changed: ' + a);
  return s.replace(a, b);
};
function solid(s) {
  Object.assign(s.uniforms, uniforms, this.userData.u);
  s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\n' + VERT), '#include <begin_vertex>', BEGIN);
  let f = s.fragmentShader;
  f = swap(
    f,
    '#include <lights_pars_begin>',
    `#include <lights_pars_begin>\n${DIRT}\nuniform mat3 normalMatrix; uniform vec4 uDent[${DENTS}]; uniform int uDents;`,
  );
  f = swap(
    f,
    '#include <color_fragment>',
    `vec3 pn = normalize(vPn); float grime = grimeAt(vP, pn) * vB.z; diffuseColor.rgb = vA.rgb;
 if (vB.w > 1.5) { vec2 q = abs(pn.y) > .6 ? vP.xz : abs(pn.x) > .6 ? vP.zy : vP.xy; if (vB.w > 2.5) { float a = texture2D(uN, q * vec2(.9, 4.)).r, b = texture2D(uN, q.yx * vec2(1.7, 7.)).g, c = texture2D(uN, q * 6.).b; diffuseColor.rgb *= .35 + 1.1 * a * b * 2.2 + .55 * (c - .5); } else diffuseColor.rgb *= .5 + texture2D(uN, vec2(vP.z * .3, (vP.x + vP.y) * 6.)).r; }
 float worn = 0.;
 // paint that has seen thirty winters: rust that eats its way up from the sills and out of the gaps, chips, lacquer gone dull where the sun stood on it
 if (vB.w > .5 && vB.w < 1.5) { vec2 q = abs(pn.y) > .6 ? vP.xz : abs(pn.x) > .6 ? vP.zy : vP.xy; q += vP.x * .31; float a = texture2D(uN, q * .8).g, b = texture2D(uN, q * 4.3).g, c = texture2D(uN, q * 17.).g;
  float x = a * .5 + b * .35 + c * .15 - .735 + .125 * smoothstep(.98, .46, vP.y) + .075 * smoothstep(.75, .30, vAo.x); worn = smoothstep(-.004, .022, x); float stain = smoothstep(-.055, .01, x);
  diffuseColor.rgb = mix(diffuseColor.rgb * (1. - .10 * max(pn.y, 0.) - .16 * (a - .5)), vec3(.40, .22, .10), stain * .32); diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(.085, .034, .018), vec3(.21, .085, .032), b * c * 2.6), worn); worn = max(worn, .55 * max(pn.y, 0.) * smoothstep(.36, .62, b) + .25 * stain); }
 diffuseColor.rgb = mix(diffuseColor.rgb, uDirtC * (.55 + .45 * vAo.x), grime);`,
  );
  f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix(vA.a, .96, max(grime, worn * .85));');
  f = swap(f, '#include <metalnessmap_fragment>', 'float metalnessFactor = vB.x * (1. - grime);');
  f = swap(f, '#include <normal_fragment_begin>', '#include <normal_fragment_begin>' + DENTED);
  f = swap(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance = lit(.25);');
  f = swap(
    f,
    '#include <lights_physical_fragment>',
    '#include <lights_physical_fragment>\n material.clearcoat = vB.y * (1. - min(1., grime * 1.35)) * (1. - worn) * (1. - uSnow * .3);',
  );
  f = swap(
    f,
    '#include <aomap_fragment>',
    `{ float ao = vAo.x, so = clamp(pow(ao + .15, 1.6) * 1.05, 0., 1.), sun = smoothstep(.02, .30, ao); reflectedLight.indirectDiffuse *= ao; reflectedLight.directDiffuse *= sun; reflectedLight.directSpecular *= sun; reflectedLight.indirectSpecular *= so; clearcoatSpecularIndirect *= so; clearcoatSpecularDirect *= sun; }`,
  );
  s.fragmentShader = f;
}
function glazed(s) {
  Object.assign(s.uniforms, uniforms, this.userData.u);
  s.vertexShader = swap(swap(s.vertexShader, '#include <common>', '#include <common>\n' + VERT), '#include <begin_vertex>', BEGIN);
  let f = swap(s.fragmentShader, '#include <lights_pars_begin>', `#include <lights_pars_begin>\n${DIRT}\nuniform vec4 uWipe;`);
  // the wipers keep two arcs of the front screen clean
  f = swap(
    f,
    '#include <color_fragment>',
    `vec3 pn = normalize(vPn); float grime = grimeAt(vP, pn) * vB.z * 1.1; if (pn.z > .25 && vP.y > uWipe.x) { float a = length(vec2(vP.x - uWipe.y, (vP.y - uWipe.x) / uWipe.w)), b = length(vec2(vP.x - uWipe.z, (vP.y - uWipe.x) / uWipe.w)); grime = mix(grime + .10 * uDirt.x, grime * .12, max(smoothstep(.57, .55, a) * step(.08, a), smoothstep(.57, .55, b) * step(.08, b))); }
 diffuseColor = vec4(mix(vA.rgb, uDirtC, grime), vA.a + (1. - vA.a) * grime * .8);`,
  );
  f = swap(f, '#include <roughnessmap_fragment>', 'float roughnessFactor = mix(.03, .7, grime);');
  f = swap(f, '#include <emissivemap_fragment>', 'totalEmissiveRadiance = lit(0.);');
  f = swap(
    f,
    '#include <opaque_fragment>',
    `{ vec3 spec = reflectedLight.directSpecular + reflectedLight.indirectSpecular, soft = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse; float nv = clamp(dot(normal, normalize(vViewPosition)), 0., 1.), fr = .04 + .96 * pow(1. - nv, 5.), al = 1. - (1. - diffuseColor.a) * (1. - fr); al = clamp(max(al, dot(spec, vec3(.25))), 0., 1.); outgoingLight = (soft * diffuseColor.a + spec + totalEmissiveRadiance) / al; diffuseColor.a = al; }
 #include <opaque_fragment>`,
  );
  s.fragmentShader = f;
}
function depth(s) {
  Object.assign(s.uniforms, this.userData.u);
  s.vertexShader = swap(
    swap(s.vertexShader, '#include <common>', '#include <common>\n' + VERT),
    '#include <begin_vertex>',
    BEGIN.replace(/vPn = normal;/, 'vPn = vec3(0.);'),
  );
}

// ---- one car to look at. `look` = { paint, paint2, … : [r, g, b, rough?, metal?, coat?], hide: [parts], dirt: 0..1.5 }
export class CarModel {
  static async load({ META, DATA }) {
    return new CarModel(META, await calmly(everything(META, await unzip(DATA))));
  }
  // d: what everything() makes of the file
  constructor(META, d) {
    const s = META.scale,
      size = (65535 / 32767) * s;
    this.meta = META;
    this.field = d.field;
    const u = (this.u = {
      uMat: { value: Object.values(LIST).flatMap(m => [new THREE.Vector4(...m.slice(0, 4)), new THREE.Vector4(...m.slice(4))]) },
      uSize: { value: new THREE.Vector2(size, s) },
      uDent: { value: Array.from({ length: DENTS }, () => new THREE.Vector4()) },
      uPush: { value: Array.from({ length: DENTS }, () => new THREE.Vector4()) },
      uDents: { value: 0 },
      uGone: { value: new Int32Array(2) },
      uLamp: { value: new Float32Array(LIGHTS.length) },
      uLook: { value: new THREE.Vector4() },
      uNeck: {
        value: (
          META.necks || [
            [0, 0, 0],
            [0, 0, 0],
          ]
        ).map(n => new THREE.Vector3(...n)),
      },
      uAxle: { value: new THREE.Vector4(META.axles[0].z, META.axles[1].z, META.axles[0].r, 0) },
      uDirt: { value: new THREE.Vector4(1, META.dirtTop ?? 1.05, -META.half.z, 0) },
      uDirtC: { value: new THREE.Color().setRGB(0.29, 0.21, 0.13, THREE.LinearSRGBColorSpace) },
      uWipe: { value: new THREE.Vector4(...(META.wipe || [1.17, 0.02, 0.62, 0.72])) },
    });
    const uw = {
      ...u,
      uSize: { value: new THREE.Vector2((65535 / 32767) * META.wscale, META.wscale) },
      uDents: { value: 0 },
      uGone: { value: new Int32Array(2) },
    };
    const make = (T, { defines, ...o }, f, uu) => {
      const m = new T(o);
      m.defines = { ...m.defines, ...defines };
      m.userData.u = uu;
      m.onBeforeCompile = f;
      return m;
    };
    const paint = { roughness: 0.4, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.045 };
    this.mats = {
      body: make(THREE.MeshPhysicalMaterial, { ...paint, defines: { SNOWY: '' } }, solid, u),
      wheel: make(THREE.MeshPhysicalMaterial, { ...paint, clearcoat: 0.3, defines: { WHEEL: '', SNOWY: '' } }, solid, uw),
      glass: make(THREE.MeshStandardMaterial, { transparent: true, roughness: 0.03, envMapIntensity: 1.35 }, glazed, u),
    };
    const g = (this.body = new THREE.Group());
    this.group = new THREE.Group();
    this.group.add(g);
    const mesh = (k, r) => {
      const o = new THREE.Mesh(geometry(d[k], r), this.mats[k]);
      o.scale.setScalar(size);
      o.position.setScalar(-s);
      o.receiveShadow = true;
      return o;
    };
    this.shell = mesh('body', 0.5);
    this.glass = mesh('glass', 0.5);
    // shadows are drawn from the far side; saying so here lets the shader be made before the first shadow is
    const dim = { depthPacking: THREE.RGBADepthPacking, side: THREE.BackSide };
    this.shell.customDepthMaterial = make(THREE.MeshDepthMaterial, dim, depth, u);
    this.shell.castShadow = true;
    this.glass.renderOrder = 3;
    g.add(this.shell, this.glass);
    const w = (this.wheels = new THREE.InstancedMesh(geometry(d.wheel, 0.5), this.mats.wheel, 4));
    w.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.4, 0), 3);
    w.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    w.castShadow = w.receiveShadow = true;
    w.customDepthMaterial = make(THREE.MeshDepthMaterial, { ...dim, defines: { WHEEL: '' } }, depth, uw);
    this.group.add(w);
    this.wsize = uw.uSize.value;
    // near and far shapes share one buffer; shadows always use the simple one
    this.detail(0);
    for (const o of [this.shell, w]) {
      o.onBeforeShadow = () => this.range(o, 1);
      o.onAfterShadow = () => this.range(o, this.level);
    }
    this.spin = 0;
    this.dents = [];
    this.place(0, 0, [0, 0, 0, 0]);
    if (META.variants) this.dress(META.variants[0]);
  }
  range(o, n) {
    const [a, b] = o.geometry.userData.ranges[n];
    o.geometry.setDrawRange(a, b);
  }
  detail(n) {
    this.level = n;
    for (const o of [this.shell, this.glass, this.wheels]) this.range(o, n);
  }
  dress(look) {
    const U = this.u.uMat.value;
    Object.entries(LIST).forEach(([k, base], i) => {
      const v = look[k] || base,
        b = base.map((x, j) => v[j] ?? x);
      U[i * 2].set(b[0], b[1], b[2], b[3]);
      U[i * 2 + 1].set(b[4], b[5], b[6], b[7]);
    });
    this.u.uDirt.value.x = look.dirt ?? 1;
    this.look = look;
    this.mend();
  }
  // a part that is not there: a window that broke, a load it does not carry today, an empty seat
  hide(part, on = true) {
    const g = this.u.uGone.value,
      i = part >> 5,
      b = 1 << (part & 31);
    g[i] = on ? g[i] | b : g[i] & ~b;
  }
  gone(part) {
    return !!((this.u.uGone.value[part >> 5] >> (part & 31)) & 1);
  }
  mend() {
    this.dents.length = 0;
    this.u.uDents.value = 0;
    this.u.uGone.value.fill(0);
    for (const p of this.look?.hide || []) this.hide(p);
  }
  // l = where (in the car), d = which way it is pushed, k = metres
  dent(l, d, k) {
    const near = this.dents.find(e => Math.hypot(e.x - l.x, e.y - l.y, e.z - l.z) < 0.2),
      e = near || (this.dents.length < DENTS ? { i: this.dents.length } : this.dents.reduce((a, b) => (b.k < a.k ? b : a)));
    if (near) e.k = Math.min(0.2, e.k + 0.5 * k);
    else {
      if (!this.dents.includes(e)) this.dents.push(e);
      Object.assign(e, { x: l.x, y: l.y, z: l.z, k });
      this.u.uPush.value[e.i].set(d.x, 0, d.z, 0);
    }
    this.u.uDent.value[e.i].set(e.x, e.y, e.z, e.k);
    this.u.uDents.value = this.dents.length;
    return e;
  }
  lamp(id, k) {
    this.u.uLamp.value[id] = k;
  }
  // turn = angle the wheels have rolled, steer = angle of the front wheels, lift = how far each spring lets its wheel move [FL, FR, RL, RR]
  place(turn, steer, lift) {
    const A = this.meta.axles,
      W = this.wheels,
      a = W.instanceMatrix.array,
      s = this.wsize.x,
      o = this.wsize.y;
    for (let i = 0; i < 4; i++) {
      const ax = A[i >> 1],
        right = i & 1,
        st = ax.steer ? steer : 0,
        y = st + (right ? Math.PI : 0),
        C = Math.cos(y),
        S = Math.sin(y),
        t = right ? -turn : turn,
        c = Math.cos(t),
        q = Math.sin(t),
        n = i * 16,
        // columns of Ry(y) * Rx(t)
        m = [C, 0, -S, S * q, c, C * q, S * c, -q, C * c];
      for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) a[n + j * 4 + k] = m[j * 3 + k] * s;
      a[n + 3] = a[n + 7] = a[n + 11] = 0;
      const px = right ? -ax.x : ax.x,
        py = ax.r + lift[i];
      for (let k = 0; k < 3; k++) a[n + 12 + k] = (k === 0 ? px : k === 1 ? py : ax.z) - o * (m[k] + m[3 + k] + m[6 + k]);
      a[n + 15] = 1;
    }
    W.instanceMatrix.needsUpdate = true;
  }
}
// the shape of the bodywork from a grid of distances: metres to it at a point in the car's own space, and the way out
export function near(F, lx, ly, lz, o) {
  const [NX, NY, NZ] = F.n,
    H = F.h,
    cm = F.cm,
    sg = lx < 0 ? -1 : 1,
    x = Math.abs(lx) / H,
    y = Math.max(0, ly) / H,
    z = (lz - F.o[2]) / H;
  o.d = 9;
  if (x >= NX - 1 || y >= NY - 1 || z < 0 || z >= NZ - 1) return o;
  const i = x | 0,
    j = y | 0,
    l = z | 0,
    u = x - i,
    v = y - j,
    w = z - l,
    a = i + NX * (j + NY * l),
    Z = NX * NY,
    p000 = cm[a],
    p100 = cm[a + 1],
    p010 = cm[a + NX],
    p110 = cm[a + NX + 1],
    p001 = cm[a + Z],
    p101 = cm[a + Z + 1],
    p011 = cm[a + Z + NX],
    p111 = cm[a + Z + NX + 1],
    x00 = p000 + (p100 - p000) * u,
    x10 = p010 + (p110 - p010) * u,
    x01 = p001 + (p101 - p001) * u,
    x11 = p011 + (p111 - p011) * u,
    y0 = x00 + (x10 - x00) * v,
    y1 = x01 + (x11 - x01) * v,
    gx0 = p100 - p000 + (p110 - p010 - p100 + p000) * v,
    gx1 = p101 - p001 + (p111 - p011 - p101 + p001) * v;
  o.d = (y0 + (y1 - y0) * w) * 0.01;
  o.x = (gx0 + (gx1 - gx0) * w) * sg;
  o.y = x10 - x00 + (x11 - x01 - x10 + x00) * w;
  o.z = y1 - y0;
  return o;
}
export const dentDepth = (dents, x, y, z) => {
  let d = 0;
  for (const e of dents) {
    const r = Math.hypot(x - e.x, (y - e.y) * 1.25, z - e.z) / SIZE;
    if (r < 1) d += e.k * (1 - r) ** 1.4;
  }
  return d;
};
export { clamp };
