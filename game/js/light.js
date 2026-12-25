// One low sun, one photographed sky, and the long tree shadows that lie across the whole meadow. Hour, weather and season never move
// the sun: they change its colour and strength, the haze, the mist, the shade of passing clouds, and how wet or white things are.
// All of it runs on the uniforms below, so nothing is ever recompiled while playing.
import * as THREE from 'three';
import { ENV } from '../assets/sky-env.js';
const EL = (13 * Math.PI) / 180,
  AZ = Math.atan2(ENV.sun[2], ENV.sun[0]); // the photo's azimuth, a touch higher so shadows stay readable
export const SUN = new THREE.Vector3(Math.cos(EL) * Math.cos(AZ), Math.sin(EL), Math.cos(EL) * Math.sin(AZ));
export const SUN_COLOR = new THREE.Color().setRGB(1, 0.84, 0.64, THREE.LinearSRGBColorSpace),
  SUN_POWER = 6.2,
  SKY_POWER = 1.35,
  EXPOSURE = 0.72,
  FOG = 0.0021;
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
white.needsUpdate = true;
export const MASK_SIZE = 330;

// the filmic curve in JS, so the two haze colours are worked out once instead of at every pixel
const fit = v => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081),
  gam = v => ((v = Math.min(1, Math.max(0, v))), v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
export { gam };
export function film(r, g, b, exposure = EXPOSURE, out = new THREE.Vector3()) {
  const e = exposure / 0.6,
    x = r * e,
    y = g * e,
    z = b * e,
    a = fit(0.59719 * x + 0.35458 * y + 0.04823 * z),
    c = fit(0.076 * x + 0.90834 * y + 0.01566 * z),
    d = fit(0.0284 * x + 0.13383 * y + 0.83777 * z);
  return out.set(gam(1.60475 * a - 0.53108 * c - 0.07367 * d), gam(-0.10208 * a + 1.10813 * c - 0.00605 * d), gam(-0.00327 * a - 0.07276 * c + 1.07602 * d));
}

// ---- The meadow is worked out from formulas while the page loads. The long loops here and in land.js, water.js and grass.js go row by
// row through plain number arrays, each row in a small function of its own: browsers make such code fast after the first few rows.
// What takes longest is worked out by loadWorld() while the pictures are still on their way, and kept until the world is put together.
export const early = f => {
  let r;
  return () => (r ??= f());
};
export const bytes = s => {
  if (Uint8Array.fromBase64) return Uint8Array.fromBase64(s);
  const t = atob(s),
    b = new Uint8Array(t.length);
  for (let i = 0; i < b.length; i++) b[i] = t.charCodeAt(i);
  return b;
};
// Numbers for half float textures, the same bits as THREE.DataUtils.toHalfFloat gives for anything up to 65504. Writes a row of them to
// out[o], out[o + step] and so on, and leaves in the row what they could not hold.
const BASE = new Uint16Array(512),
  SHIFT = new Uint8Array(512);
for (let i = 0; i < 256; i++) {
  const e = i - 127;
  BASE[i] = e < -27 ? 0 : e < -14 ? 0x400 >> (-e - 14) : e <= 15 ? (e + 15) << 10 : 0x7c00;
  BASE[i | 256] = BASE[i] | 0x8000;
  SHIFT[i] = SHIFT[i | 256] = e < -27 ? 24 : e < -14 ? -e - 1 : e <= 15 ? 13 : 24;
}
let F32 = new Float32Array(1024),
  I32 = new Int32Array(F32.buffer);
export function halves(row, out, o, step) {
  const n = row.length;
  if (F32.length < n) I32 = new Int32Array((F32 = new Float32Array(n)).buffer);
  for (let i = 0; i < n; i++) F32[i] = row[i];
  for (let i = 0; i < n; i++, o += step) {
    const f = I32[i],
      e = f >>> 23;
    out[o] = BASE[e] + ((f & 0x7fffff) >> SHIFT[e]);
    if ((e & 255) > 112) I32[i] = f & ~0x1fff;
    else F32[i] = ((F32[i] * 16777216) | 0) / 16777216;
  }
  for (let i = 0; i < n; i++) row[i] -= F32[i];
}

// ---- one tile of noise that everything shares: slow and fine clouds in R and G, grain in B, and in A the big soft shapes whose
// shadows drift over the meadow. R seen through a moving window is the wind.
const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296,
  NS = 256;
const blend = (out, o, from, a, b, v, w) => {
  for (let x = 0; x < NS; x++) out[o + x] += w * (from[a + x] * (1 - v) + from[b + x] * v);
};
export const noise = (() => {
  const R = rng(3),
    d = new Uint8Array(NS * NS * 4),
    // adds one layer of n x n random values, smoothly joined and repeating, to a sheet of numbers
    layer = (out, n, w) => {
      const L = new Float64Array(n * n),
        from = new Uint8Array(NS),
        part = new Float64Array(NS),
        across = new Float64Array(n * NS); // every row of values, joined along x
      for (let i = 0; i < n * n; i++) L[i] = R();
      for (let x = 0; x < NS; x++) {
        const f = (x / NS) * n,
          t = f - Math.floor(f);
        from[x] = Math.floor(f);
        part[x] = t * t * (3 - 2 * t);
      }
      for (let j = 0; j < n; j++)
        for (let x = 0; x < NS; x++) across[x + j * NS] = L[from[x] + j * n] * (1 - part[x]) + L[((from[x] + 1) % n) + j * n] * part[x];
      for (let y = 0; y < NS; y++) blend(out, y * NS, across, from[y] * NS, ((from[y] + 1) % n) * NS, part[y], w);
    },
    sheets = [
      [4, 8, 16, 32, 64].map((n, i) => [n, 0.5 ** (i + 1)]),
      [8, 16, 32, 64, 128].map((n, i) => [n, 0.5 ** (i + 1)]),
      [
        [2, 0.6],
        [5, 0.28],
        [11, 0.12],
      ],
    ].map(l => {
      const o = new Float32Array(NS * NS);
      for (const [n, w] of l) layer(o, n, w);
      return o;
    });
  for (let k = 0; k < NS * NS; k++) {
    d[k * 4] = sheets[0][k] * 262;
    d[k * 4 + 1] = sheets[1][k] * 262;
    d[k * 4 + 2] = R() * 255;
    d[k * 4 + 3] = sheets[2][k] * 255;
  }
  const t = new THREE.DataTexture(d, NS, NS);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
})();
// the same noise for JavaScript: channel 0..3 at a place in tile units
export const noiseAt = (u, v, ch = 0) => {
  const d = noise.image.data,
    x = (u - Math.floor(u)) * NS - 0.5,
    y = (v - Math.floor(v)) * NS - 0.5,
    i = Math.floor(x),
    j = Math.floor(y),
    a = x - i,
    b = y - j,
    q = (p, r) => d[((p & 255) + (r & 255) * NS) * 4 + ch];
  return ((q(i, j) * (1 - a) + q(i + 1, j) * a) * (1 - b) + (q(i, j + 1) * (1 - a) + q(i + 1, j + 1) * a) * b) / 255;
};

// noiseAt() for a square of n x n places, column i and row i both at at(i)
export function noiseGrid(n, at, ch) {
  const d = noise.image.data,
    out = new Float64Array(n * n),
    i0 = new Int32Array(n),
    i1 = new Int32Array(n),
    part = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const u = at(k),
      x = (u - Math.floor(u)) * NS - 0.5,
      i = Math.floor(x);
    i0[k] = i & 255;
    i1[k] = (i + 1) & 255;
    part[k] = x - i;
  }
  const row = (o, p, r, b) => {
    for (let x = 0; x < n; x++) {
      const i = i0[x],
        j = i1[x],
        a = part[x];
      out[o + x] = ((d[(i + p) * 4 + ch] * (1 - a) + d[(j + p) * 4 + ch] * a) * (1 - b) + (d[(i + r) * 4 + ch] * (1 - a) + d[(j + r) * 4 + ch] * a) * b) / 255;
    }
  };
  for (let y = 0; y < n; y++) row(y * n, i0[y] * NS, i1[y] * NS, part[y]);
  return out;
}

export const uniforms = {
    uMask: { value: white },
    uSunW: { value: SUN },
    uSunC: { value: SUN_COLOR.clone().multiplyScalar(SUN_POWER) },
    uSkyC: { value: new THREE.Color().setRGB(...ENV.skyE, THREE.LinearSRGBColorSpace).multiplyScalar(SKY_POWER) },
    uHazeA: { value: film(0.5, 0.56, 0.62) },
    uHazeB: { value: film(1.5, 1.08, 0.66) },
    uHaze: { value: FOG },
    uShM: { value: white },
    uShX: { value: new THREE.Matrix4() },
    uShK: { value: 1 }, // how much of the sharp shadows is left: none under closed cloud
    uN: { value: noise },
    uGo: { value: new THREE.Vector4(0, 0, 0.0074, 0.004) }, // where the wind has carried the noise to, and how it is stretched along and across
    uWind: { value: new THREE.Vector4(0.82, 0.57, 1, 0) }, // direction, strength, flutter
    uCloud: { value: 0 }, // how dark the shade of a passing cloud is
    uMist: { value: new THREE.Vector4(0, 0, 1.4, 0) }, // ground mist: thickness per metre, height it lies at, how fast it thins upwards
    uSnow: { value: 0 },
    uWet: { value: 0 },
    uGreen: { value: 0 },
    uEnv: { value: new THREE.Color(1, 1, 1) }, // tints and dims the light that comes from the whole sky
    uSunK: { value: new THREE.Color(1, 1, 1) }, // sun and sky now, compared with the light the trees and mountains were photographed in
    uSkyK: { value: new THREE.Color(1, 1, 1) },
  },
  U = uniforms;

// wind and cloud shade at a place, from one look at the noise: x = gust 0..1, y = share of sunlight a cloud lets through
export const AIR = `uniform sampler2D uN; uniform vec4 uGo, uWind; uniform float uCloud;
vec2 airAt(vec2 p){ vec4 n = texture2D(uN, vec2(dot(p, uWind.xy) * uGo.z, dot(p, vec2(-uWind.y, uWind.x)) * uGo.w) - uGo.xy); return vec2(smoothstep(.28, .72, n.r), 1. - uCloud * smoothstep(.42, .60, n.a)); }`;
export const PARS = `uniform sampler2D uMask; uniform vec3 uSunW; uniform float uSnow, uWet; ${AIR}
#ifdef CREEK
 varying float vLevel; // height of the water around a stone in the creek
#endif
float treeShade(vec3 p){ return texture2D(uMask, (p.xz - uSunW.xz / uSunW.y * p.y) / ${MASK_SIZE.toFixed(1)} + .5, .8).r * airAt(p.xz).y; }
`;
// a photographed colour under another light: l = how much of it was sunlight
export const RELIT = 'uniform vec3 uSunK, uSkyK; vec3 relit(vec3 c, float l){ return c * (uSunK * l + uSkyK * (1. - l)); }';
// autumn gold turned back into summer green, for the one day of June. What is olive now was a deep green then, what is rusty a yellow one
export const SUMMER =
  'uniform float uGreen; vec3 summer(vec3 c){ float y = clamp((min(c.r, c.g) - c.b) / max(c.g, 1e-4) * 1.7, 0., 1.); return mix(c, mix(vec3(.41, .80, .21), vec3(.63, .87, .20), smoothstep(.80, 1.75, c.r / max(c.g, 1e-4))) * c.g, uGreen * y); }';
// eyes see hardly any colour by moonlight
export const NIGHT =
  'uniform vec3 uSkyK; vec3 nightly(vec3 c){ return mix(c, vec3(dot(c, vec3(.25, .65, .10))) * vec3(.92, .84, .70), .80 * smoothstep(.42, .13, uSkyK.g)); }';
// haze that warms towards the sun: how much of it (x) and how warm (y), worked out per vertex. Mist lies low and is thickest in the hollows.
export const HAZE_V = `uniform float uHaze; uniform vec4 uMist;
vec2 haze(vec3 v, vec3 sun, float k){ float d = length(v), a = pow(d * uHaze * k, 1.4), y = cameraPosition.y - uMist.y; a += d * uMist.x * .5 * (exp(-max(y, 0.) / uMist.z) + exp(-max(y + v.y, 0.) / uMist.z)); return vec2(1. - exp(-a), pow(max(0., dot(v / d, sun)), 6.)); }`;
export const HAZE_F = `uniform vec3 uHazeA, uHazeB; vec3 hazed(vec3 c, vec2 h){ return mix(c, mix(uHazeA, uHazeB, h.y), h.x); }`;
// every lit material reads the meadow-wide shadow mask as well as the sharp shadow map near the camera, once per pixel
const C = THREE.ShaderChunk,
  swap = (k, a, b) => {
    if (!C[k].includes(a)) throw Error('three.js changed: ' + k);
    C[k] = C[k].replace(a, b);
  };
C.lights_pars_begin = PARS + C.lights_pars_begin;
swap(
  'lights_fragment_begin',
  '#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )',
  `float treeLit = treeShade(cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition), mapLit = 1.;
#if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
 if (receiveShadow) mapLit = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
#endif
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )`,
);
swap(
  'lights_fragment_begin',
  'getDirectionalLightInfo( directionalLight, directLight );',
  'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= treeLit * mapLit;',
);
swap(
  'lights_fragment_begin',
  /directLight\.color \*= \( directLight\.visible && receiveShadow \) \? getShadow\( directionalShadowMap\[ i \][^;]*;/.exec(C.lights_fragment_begin)[0],
  '',
);
// things that opt in with the SNOWY define turn dark and glossy in the rain and catch snow on whatever faces up; stones in the creek are wet below its surface
C.normal_fragment_maps += `
#ifdef SNOWY
 { vec3 wn = inverseTransformDirection(normal, viewMatrix), wp = cameraPosition - transpose(mat3(viewMatrix)) * vViewPosition; float g = texture2D(uN, wp.xz * .9 + wp.y * .7).g, wet = uWet * .8;
 #ifdef CREEK
  float over = wp.y - vLevel, line = smoothstep(.10 + .10 * g, .0, over); wet = max(wet, line); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.040, .042, .018), .45 * smoothstep(.02, -.10, over));
 #endif
 #ifdef GREY
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(.3, .6, .1))) * vec3(1.02, 1., .95), GREY);
 #endif
  diffuseColor.rgb *= 1. - .55 * wet; roughnessFactor = mix(roughnessFactor, .22, wet * .85);
  float s = smoothstep(.0, .22, uSnow * 1.12 - 1.10 + smoothstep(.30, .85, wn.y + (g - .5) * .5)) * step(.001, uSnow) * (1. - wet);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.80, .84, .90), s); roughnessFactor = mix(roughnessFactor, .75, s); }
#endif`;
// the light of the whole sky follows the hour
swap('envmap_physical_pars_fragment', 'return PI * envMapColor.rgb * envMapIntensity;', 'return PI * envMapColor.rgb * envMapIntensity * uEnv;');
swap('envmap_physical_pars_fragment', 'return envMapColor.rgb * envMapIntensity;', 'return envMapColor.rgb * envMapIntensity * uEnv;');
C.envmap_physical_pars_fragment = 'uniform vec3 uEnv;\n' + C.envmap_physical_pars_fragment;
// nine soft taps on a disc instead of seventeen on a square
{
  const s = C.shadowmap_pars_fragment,
    a = s.indexOf('vec2 texelSize = vec2( 1.0 ) / shadowMapSize;'),
    b = s.indexOf('#elif defined( SHADOWMAP_TYPE_PCF_SOFT )');
  if (a < 0 || b < a) throw Error('three.js changed: shadows');
  const taps = [[0, 0, 0]];
  for (let i = 0; i < 8; i++) {
    const r = Math.sqrt((i + 0.7) / 8),
      t = i * 2.39996;
    taps.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  const sum = l =>
    `(${l.map(([x, y]) => `texture2DCompare(shadowMap, shadowCoord.xy + tx * vec2(${x.toFixed(4)}, ${y.toFixed(4)}), shadowCoord.z)`).join(' + ')}) * ${(1 / l.length).toFixed(6)};`;
  C.shadowmap_pars_fragment =
    s.slice(0, a) +
    `vec2 tx = shadowRadius * 1.25 / shadowMapSize;\n#ifdef FEW_TAPS\n shadow = ${sum([
      [0, 0],
      [0.6, 0.35],
      [-0.6, 0.35],
      [0, -0.7],
    ])}\n#else\n shadow = ${sum(taps)}\n#endif\n\t\t` +
    s.slice(b);
}
C.fog_pars_vertex = `#ifdef USE_FOG\n varying vec2 vHaze; uniform vec3 uSunF; ${HAZE_V}\n#endif`;
C.fog_vertex = '#ifdef USE_FOG\n vHaze = haze(transpose(mat3(viewMatrix)) * mvPosition.xyz, uSunF, 1.);\n#endif';
C.fog_pars_fragment = `#ifdef USE_FOG\n varying vec2 vHaze; ${HAZE_F}\n#endif`;
C.fog_fragment = '#ifdef USE_FOG\n gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHaze);\n#endif';
uniforms.uSunF = { value: SUN };
// shaders are put together from pieces that each name the uniforms they need; a name that comes up twice is kept once
const once = src => {
  const seen = new Set();
  return src.replace(/uniform\s+((?:highp |mediump |lowp )?\w+)\s+([^;]+);/g, (_, type, names) => {
    const left = names.split(',').filter(n => {
      const k = n.trim().replace(/\[.*/, '');
      return !seen.has(k) && seen.add(k);
    });
    return left.length ? `uniform ${type} ${left.join(',')};` : '';
  });
};
THREE.Material.prototype.onBeforeCompile = function (s) {
  Object.assign(s.uniforms, uniforms);
  if (!this.isShaderMaterial) return;
  s.vertexShader = once(s.vertexShader);
  s.fragmentShader = once(s.fragmentShader);
};

// sky without the sun disc, as image-based light
export const skyLight = early(() => {
  const raw = bytes(ENV.data),
    h = new Uint16Array(ENV.w * ENV.h * 4),
    power = Float64Array.from({ length: 256 }, (_, i) => 2 ** (i - 128) / 255),
    line = new Float64Array(ENV.w * 4),
    row = y => {
      for (let j = 0, i = y * ENV.w * 4; j < line.length; j += 4, i += 4) {
        const k = power[raw[i + 3]];
        line[j] = Math.min(raw[i] * k, 60000);
        line[j + 1] = Math.min(raw[i + 1] * k, 60000);
        line[j + 2] = Math.min(raw[i + 2] * k, 60000);
        line[j + 3] = 1;
      }
      halves(line, h, (ENV.h - 1 - y) * ENV.w * 4, 1);
    };
  for (let y = 0; y < ENV.h; y++) row(y);
  const t = new THREE.DataTexture(h, ENV.w, ENV.h, THREE.RGBAFormat, THREE.HalfFloatType);
  t.mapping = THREE.EquirectangularReflectionMapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
});
export function environment(renderer) {
  const t = skyLight(),
    pm = new THREE.PMREMGenerator(renderer),
    e = pm.fromEquirectangular(t).texture;
  t.dispose();
  pm.dispose();
  return e;
}
