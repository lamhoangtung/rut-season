// The creek: one strip of water laid over the carved bed. The bed itself, bent and tinted by the water above it, is drawn by the ground
// shader; this file adds what happens at the surface: reflections, ripples, foam, rings and the ice along the edges.
import * as THREE from 'three';
import { HAZE_V, HAZE_F, PARS, early } from './light.js';
import { LAND, creekMap, creekAt, creekX, waterLevel, waterDepth, height } from './land.js';
import { DOME } from './sky.js';

// ---- one tile of ripples: slopes in R and G, height in B, the net of light they throw on the bed in A
const SIZE = 256,
  TILE = 2.4; // metres
export const ripples = early(() => {
  const d = new Uint8Array(SIZE * SIZE * 4),
    H = new Float32Array(SIZE * SIZE),
    sin = Float32Array.from({ length: 1024 }, (_, i) => Math.sin((i / 1024) * 2 * Math.PI));
  let s = 91;
  const R = () => ((s = (s * 16807) % 2147483647), s / 2147483647),
    waves = Array.from({ length: 34 }, () => {
      const a = R() * 6.283,
        k = 2 + 15 * R() ** 1.6;
      return [Math.round(Math.cos(a) * k), Math.round(Math.sin(a) * k), (R() * 1024) | 0, 1 / (1.5 + k)];
    });
  const wave = new Float64Array(1024),
    add = (o, k, step) => {
      for (const end = o + SIZE; o < end; o++, k += step) H[o] += wave[k & 1023];
    };
  for (const [i, j, p, w] of waves) {
    for (let k = 0; k < 1024; k++) wave[k] = w * sin[k];
    for (let y = 0; y < SIZE; y++) add(y * SIZE, j * y * 4 + p, i * 4);
  }
  for (let y = 0; y < SIZE; y++) {
    const r = y * SIZE,
      row = n => ((y + n) & 255) * SIZE,
      [up, up3, down, down3] = [row(1), row(3), row(-1), row(-3)];
    for (let x = 0; x < SIZE; x++) {
      const k = (x + r) * 4,
        h = H[x + r],
        bend = H[((x + 3) & 255) + r] + H[((x - 3) & 255) + r] + H[x + up3] + H[x + down3] - 4 * h;
      d[k] = 127.5 + 900 * (H[((x + 1) & 255) + r] - H[((x - 1) & 255) + r]) * 0.5;
      d[k + 1] = 127.5 + 900 * (H[x + up] - H[x + down]) * 0.5;
      d[k + 2] = 127.5 + 90 * h;
      d[k + 3] = 255 * Math.exp(-((Math.abs(h) * 3.2 + Math.max(0, bend) * 2) ** 1.1)); // light gathers in thin bright lines
    }
  }
  const t = new THREE.DataTexture(d, SIZE, SIZE);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.anisotropy = 8;
  t.needsUpdate = true;
  return t;
});
// the water runs towards -z along the channel. Two copies of the tile move with it and take turns, so nothing ever stretches
export const RIPPLE = `uniform sampler2D uRip; uniform float uFlow;
vec4 flow(vec2 p, mat2x4 C, float s){ vec2 q = vec2(p.x - C[0].x, p.y) * s / ${TILE.toFixed(1)}; float v = mix(.16, .85, C[1].w) * s / ${TILE.toFixed(1)}, a = fract(uFlow * .5), b = fract(uFlow * .5 + .5); return mix(texture2D(uRip, q + vec2(0., v * 2. * (a - .5))), texture2D(uRip, q + vec2(.37, .61 + v * 2. * (b - .5))), abs(a * 2. - 1.)); }`;

const LEN = 262,
  ROWS = 330,
  ACROSS = 10;
export const RINGS = 12;
export function makeWater(T, stones, u) {
  const p = [],
    ix = [];
  for (let j = 0; j <= ROWS; j++) for (let i = 0; i <= ACROSS; i++) p.push((i / ACROSS) * 2 - 1, 0, (j / ROWS - 0.5) * LEN);
  for (let j = 0; j < ROWS; j++)
    for (let i = 0; i < ACROSS; i++) {
      const k = j * (ACROSS + 1) + i;
      ix.push(k, k + ACROSS + 1, k + 1, k + 1, k + ACROSS + 1, k + ACROSS + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  const rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)),
    // the stones that break the surface, thickest first
    rocks = Array.from({ length: 20 }, (_, i) => (stones[i] ? new THREE.Vector4(stones[i].x, stones[i].z, stones[i].r, 1) : new THREE.Vector4(0, 999, 0.1, 0)));
  Object.assign(u, { uRing4: { value: rings }, uRain: { value: 0 } });
  const m = new THREE.ShaderMaterial({
    transparent: true,
    premultipliedAlpha: true,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    side: THREE.DoubleSide,
    uniforms: { ...T.dome, ...u, uRocks: { value: rocks }, tPan: { value: T.pan }, tPanM: { value: T.panM } },
    vertexShader: `${LAND} ${HAZE_V} uniform vec3 uSunW; varying vec3 vW; varying vec2 vHz; varying float vD;
void main(){ mat2x4 C = creekAt(position.z); float d = position.x * (C[0].y + 1.1); vec2 p = vec2(C[0].x + d, position.z); vD = d; vW = vec3(p.x, C[0].z - 26. * smoothstep(100., 210., length(p)), p.y); vHz = haze(vW - cameraPosition, uSunW, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `${DOME.replace('uniform float uSnow;', '').replace('uniform vec3 uClA, uClB, uPeak, uSunW;', 'uniform vec3 uClA, uClB, uPeak;')} ${PARS} ${LAND} ${RIPPLE} ${HAZE_F}
varying vec3 vW; varying vec2 vHz; varying float vD; uniform vec4 uRing4[${RINGS}], uRocks[20], uE[8]; uniform vec3 uSunC, uSkyC; uniform sampler2D tPan, tPanM, uF; uniform float uT, uRain;
vec2 drop(vec2 p, float s, float o){ vec2 q = p * s, f = floor(q); float h = fract(sin(dot(f, vec2(127.1, 311.7)) + o) * 43758.5), t = fract(uT * 1.3 + h * 7.), k = step(fract(h * 53.7 + floor(uT * 1.3 + h * 7.) * .37), uRain * .9); vec2 e = fract(q) - .5 - (vec2(fract(h * 17.), fract(h * 91.)) - .5) * .5; float r = length(e), w = r - t * .42; return k * e / (r + .01) * sin(w * 60.) * exp(-w * w * 260.) * (1. - t); }
void main(){ mat2x4 C = creekAt(vW.z); float dep = vW.y - landY(vW.xz); if (dep < .003) discard;
 vec3 v = vW - cameraPosition; float dist = length(v); v /= dist; float fast = C[1].w, calm = 1. - smoothstep(4., 40., dist);
 vec4 a = flow(vW.xz, C, 1.), b = flow(vW.zx * vec2(-1., 1.), mat2x4(vec4(0.), C[1]), 2.7); vec2 gust = airAt(vW.xz);
 float rough = mix(.10 + .16 * uWind.z * gust.x, .62, fast); vec2 sl = ((a.rg - .5) * 1.5 + (b.gr - .5) * vec2(-1., 1.) * .55) * rough; float foam = 0., d2 = abs(vD) / C[0].y;
 // stones split the stream: a cushion in front, a tail of standing waves behind
 for (int i = 0; i < 20; i++) { vec4 s = uRocks[i]; vec2 e = vW.xz - s.xy; if (abs(e.y + 1.5) > 4.5 || abs(e.x) > 2.5) continue; float l = length(e), along = -e.y / s.z, side = abs(e.x) / s.z, f = .35 + .65 * fast; float tail = smoothstep(.2, 1.2, along) * exp(-along * .33) * smoothstep(.55 + along * .28, .1, side); sl.y += tail * sin(e.y * 17. + side * 2.) * .30 * f; sl.x += tail * sign(e.x) * .12 * f; float bow = exp(-pow((l - s.z * 1.12) / .07, 2.)) * smoothstep(.5, -.8, along); sl += normalize(e + 1e-4) * bow * .3 * f; foam = max(foam, max(tail * .75 * f * smoothstep(3.6, .6, along), bow * f * .55)); }
 float bump = 0.; for (int i = 0; i < ${RINGS}; i++) { vec4 s = uRing4[i]; float t = uT - s.z; if (s.w <= 0. || t > 5. || t < 0.) continue; vec2 e = vW.xz - s.xy; float l = length(e), w = l - .15 - t * .62; sl += e / (l + .02) * sin(w * 26.) * exp(-w * w * 14.) * s.w * exp(-t * .9) * .42 / (1. + l * .7); foam = max(foam, s.w * .8 * exp(-t * 2.2) * smoothstep(.42, .1, l)); }
 if (uRain > .01 && dist < 22.) sl += (drop(vW.xz, 4.5, 0.) + drop(vW.xz + 3.7, 6.3, 9.)) * .55 * (1. - smoothstep(10., 22., dist)) * smoothstep(0., .05, uRain);
 sl *= mix(.38, 1., calm); vec3 n = normalize(vec3(-sl.x, 1., -sl.y)); float c = max(dot(-v, n), .02), F = .02 + .98 * pow(1. - c, 5.); F = min(F, mix(.72, .92, calm));
 vec3 r = reflect(v, n); r.y = abs(r.y) + .004; r = normalize(r); vec3 c0, sky = heaven(r, 2.6 + 2. * fast, c0); sky = range(r, degrees(asin(clamp(r.y, -1., 1.))), 2.5 + 1.5 * fast, sky, c0); float dir = length(r.xz), up = r.y / dir;
 // what stands around the water, seen in it: the woods far away, the grass of the bank close by, and whoever is drinking
 vec4 far = textureLod(tPan, vec2(atan(r.z, r.x) * .15915494 + .5, clamp((degrees(atan(up)) + 4.) / 40., .01, .99)), 1.); vec2 fm = textureLod(tPanM, vec2(atan(r.z, r.x) * .15915494 + .5, clamp((degrees(atan(up)) + 4.) / 40., .01, .99)), 1.).rg; vec3 wood = summer(far.rgb / max(fm.r, .04)) * ${T.gain.toFixed(4)} * (uSunK * fm.g * gust.y + uSkyK * (1. - fm.g)); float sh = treeShade(vW);
 vec3 lit = wood; float k = fm.r; float t = (sign(r.x) * C[0].y - vD) / (abs(r.x) < .02 ? .02 * sign(r.x) : r.x), hb = C[0].w * .55 + .34 + (a.b - .5) * .5; vec2 at = vW.xz + r.xz * (t + .7); vec4 G = texture2D(uF, at / 300. + .5); float bank = smoothstep(hb + .1, hb - .22, up * dir * t) * step(0., t); lit = mix(lit, G.rgb * .55 * .3183 * (uSunC * treeShade(vec3(at.x, vW.y + .4, at.y)) * .62 + uSkyC), bank); k = max(k, bank);
 for (int i = 0; i < 6; i++) { vec4 e = uE[i]; if (e.w <= 0.) continue; vec3 o = vec3(vW.x - e.x, vW.y - vW.y - 1.12, vW.z - e.y) / vec3(e.z * .62, .46, e.z * .62), q = r / vec3(e.z * .62, .46, e.z * .62); float A = dot(q, q), B = dot(o, q), D = B * B - A * (dot(o, o) - 1.); float hit = smoothstep(-.05, .3, D / A) * step(B, 0.); lit = mix(lit, vec3(.115, .070, .036) * .3183 * (uSunC * .35 * sh + uSkyC * .7), hit); k = max(k, hit); }
 vec3 q0 = lit;
 #ifdef TONE_MAPPING
  q0 = toneMapping(lit);
 #endif
 vec3 refl = mix(sky, q0, k);
 // the sun, broken up by the ripples
 float gl = max(dot(r, uSunW), 0.), pw = mix(420., 60., smoothstep(3., 40., dist)); refl += uSunC / 6.2 * sh * (pow(gl, pw) * mix(3.2, .9, smoothstep(3., 40., dist)) + pow(gl, 14.) * .10);
 // foam gathers in lines where the stream runs fast, along the edges and around stones
 float net = smoothstep(.52, .86, a.b * .62 + b.b * .5) ; foam = max(foam * smoothstep(.30, .62, a.b * .5 + b.b * .5 + foam * .3), fast * net * .75 * smoothstep(1.1, .5, d2)); foam = max(foam, smoothstep(.05, .012, dep) * smoothstep(.45, .75, a.b) * .30 * fast); foam = clamp(foam, 0., .92);
 vec3 fc = vec3(.72, .76, .78) * .3183 * (uSunC * sh * .55 + uSkyC * 1.15);
 // thin ice creeps out from the edge when it is cold
 float grain = texture2D(uN, vW.xz * .55).g, ice = uSnow * (1. - fast) * smoothstep(.16 + .16 * grain, .10 * grain, dep) * .88 * smoothstep(.0, .03, dep); fc = mix(fc, vec3(.60, .68, .76) * .3183 * (uSunC * sh * .5 + uSkyC * 1.2) * (.75 + .4 * texture2D(uN, vW.xz * 2.7).g), step(foam, ice)); foam = max(foam, ice);
 #ifdef TONE_MAPPING
  fc = toneMapping(fc);
 #endif
 float edge = smoothstep(.0, .10, dep + (a.b - .5) * .05), al = F * edge; vec3 col = refl * al; col = mix(col, fc, foam); al = al + (1. - al) * foam;
 // out of premultiplied light into what the screen shows, haze included
 vec3 s = hazed(sRGBTransferOETF(vec4(clamp(col / max(al, 1e-4), 0., 1.), 1.)).rgb, vHz); al = mix(al, 1., vHz.x * edge); gl_FragColor = vec4(s * al, al); }`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 6; // after the ground, before the sky
  let next = 0;
  return {
    mesh: o,
    uniforms: u,
    update(dt, rain) {
      u.uFlow.value = (u.uFlow.value + dt) % 600;
      u.uRain.value = rain;
    },
    // a ring spreading from a place: k about .2 for a muzzle, 1 for a hoof at a gallop
    touch(x, z, k = 0.5) {
      if (waterDepth(x, z) <= 0.01) return;
      rings[next].set(x, z, u.uT.value, Math.min(1.4, k));
      next = (next + 1) % RINGS;
    },
    depth: waterDepth,
    level: waterLevel,
    half: z => creekAt(z).half,
    x: creekX,
  };
}
