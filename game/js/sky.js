// The sky and everything that comes out of it: the hour, clouds, haze, mist, rain and snow.
// There is one photographed clear sky, one photographed set of clouds and one ring of real mountains. An hour is a set of colours laid
// over them, and all changes glide. The sun keeps its place, so do the shadows; at night the same light is the moon.
import * as THREE from 'three';
import { ENV } from '../assets/sky-env.js';
import { SUN, SUN_COLOR, SUN_POWER, SKY_POWER, uniforms as U, film, gam, noiseAt, RELIT, SUMMER } from './light.js';
import { clamp, ss, lerp } from './elk-math.js';

const RING = { lo: -11, hi: 21 }, // degrees of height the mountain strip covers
  SUN_REF = [SUN_COLOR.r * SUN_POWER, SUN_COLOR.g * SUN_POWER, SUN_COLOR.b * SUN_POWER],
  SKY_REF = ENV.skyE.map(v => v * SKY_POWER);

// ---- the hours. Light on the ground in linear units (sun, sky, warm light thrown up by the grass), then the look of the air
// air: colour of the haze away from and towards the sun. top, low: what the photographed sky is multiplied with overhead and at the horizon
// peak: light on the high mountains, which goes later than ours. eye: exposure. far: how fast the mountains fade, clear: haze over the meadow
const HOURS = [
  {
    h: 0,
    sun: [0.42, 0.62, 1.06],
    sky: [0.112, 0.176, 0.335],
    peak: [0.2, 0.29, 0.5],
    air: [0.022, 0.036, 0.07],
    warm: [0.05, 0.075, 0.13],
    top: [0.012, 0.02, 0.05],
    low: [0.03, 0.05, 0.1],
    sat: 0.6,
    eye: 1.75,
    dark: 1,
    disc: 0,
  },
  {
    h: 4.6,
    sun: [0.35, 0.52, 0.9],
    sky: [0.115, 0.182, 0.345],
    peak: [0.17, 0.25, 0.44],
    air: [0.026, 0.042, 0.08],
    warm: [0.06, 0.08, 0.13],
    top: [0.014, 0.024, 0.058],
    low: [0.045, 0.06, 0.11],
    sat: 0.6,
    eye: 1.68,
    dark: 1,
    disc: 0,
  },
  {
    h: 5.8,
    sun: [0.12, 0.13, 0.2],
    sky: [0.33, 0.45, 0.82],
    peak: [0.5, 0.26, 0.24],
    air: [0.16, 0.19, 0.29],
    warm: [0.42, 0.26, 0.24],
    top: [0.1, 0.15, 0.3],
    low: [0.42, 0.36, 0.42],
    sat: 0.85,
    eye: 1.2,
    dark: 0.25,
    disc: 0,
  },
  {
    h: 6.7,
    sun: [1.9, 0.92, 0.42],
    sky: [0.62, 0.74, 1.12],
    peak: [4.4, 1.9, 1.05],
    air: [0.4, 0.41, 0.5],
    warm: [1.35, 0.7, 0.42],
    top: [0.42, 0.5, 0.68],
    low: [0.95, 0.74, 0.68],
    sat: 1,
    eye: 0.92,
    dark: 0,
    disc: 0.75,
  },
  {
    h: 7.8,
    sun: [4.6, 3, 1.7],
    sky: [0.95, 1.22, 1.78],
    peak: [5.6, 3.7, 2.3],
    air: [0.5, 0.53, 0.6],
    warm: [1.6, 1.0, 0.6],
    top: [0.74, 0.8, 0.92],
    low: [1, 0.91, 0.84],
    sat: 1,
    eye: 0.78,
    dark: 0,
    disc: 1,
  },
  {
    h: 10,
    sun: [6, 4.9, 3.6],
    sky: [1.22, 1.72, 2.48],
    peak: [6.1, 5.0, 3.7],
    air: [0.5, 0.56, 0.62],
    warm: [1.5, 1.08, 0.68],
    top: [0.97, 0.98, 1],
    low: [1, 1, 1],
    sat: 1,
    eye: 0.72,
    dark: 0,
    disc: 1,
  },
  {
    h: 12,
    sun: SUN_REF,
    sky: SKY_REF,
    peak: SUN_REF,
    air: [0.5, 0.56, 0.62],
    warm: [1.5, 1.08, 0.66],
    top: [1, 1, 1],
    low: [1, 1, 1],
    sat: 1,
    eye: 0.72,
    dark: 0,
    disc: 1,
  },
  {
    h: 15.5,
    sun: [6.2, 4.95, 3.5],
    sky: [1.22, 1.7, 2.42],
    peak: [6.2, 4.95, 3.5],
    air: [0.52, 0.54, 0.57],
    warm: [1.6, 1.08, 0.6],
    top: [0.98, 0.97, 0.97],
    low: [1.02, 0.98, 0.94],
    sat: 1,
    eye: 0.72,
    dark: 0,
    disc: 1,
  },
  {
    h: 17.6,
    sun: [6.3, 3.35, 1.18],
    sky: [0.96, 1.06, 1.42],
    peak: [6.4, 3.2, 1.25],
    air: [0.56, 0.45, 0.38],
    warm: [2.1, 1.02, 0.36],
    top: [0.72, 0.68, 0.76],
    low: [1.12, 0.82, 0.6],
    sat: 1.1,
    eye: 0.76,
    dark: 0,
    disc: 1,
  },
  {
    h: 18.6,
    sun: [1.35, 0.5, 0.17],
    sky: [0.56, 0.6, 0.94],
    peak: [4.7, 1.5, 0.75],
    air: [0.32, 0.26, 0.29],
    warm: [1.35, 0.52, 0.24],
    top: [0.32, 0.33, 0.48],
    low: [0.98, 0.58, 0.44],
    sat: 1.1,
    eye: 0.98,
    dark: 0,
    disc: 0.4,
  },
  {
    h: 19.5,
    sun: [0.14, 0.13, 0.19],
    sky: [0.36, 0.46, 0.88],
    peak: [0.35, 0.18, 0.24],
    air: [0.12, 0.14, 0.24],
    warm: [0.36, 0.2, 0.2],
    top: [0.085, 0.12, 0.27],
    low: [0.4, 0.3, 0.38],
    sat: 0.9,
    eye: 1.25,
    dark: 0.3,
    disc: 0,
  },
  {
    h: 20.7,
    sun: [0.35, 0.52, 0.9],
    sky: [0.125, 0.198, 0.375],
    peak: [0.17, 0.25, 0.44],
    air: [0.034, 0.052, 0.1],
    warm: [0.075, 0.1, 0.16],
    top: [0.017, 0.028, 0.07],
    low: [0.055, 0.075, 0.15],
    sat: 0.6,
    eye: 1.6,
    dark: 0.95,
    disc: 0,
  },
  { h: 24 },
];
Object.assign(HOURS[HOURS.length - 1], { ...HOURS[0], h: 24 });
export const MOODS = {
  dawn: { hour: 6.9, fog: 0.62, cloud: 0.1, rain: 0, wind: 0.12, snow: 0 },
  clear: { hour: 12, fog: 0, cloud: 0.12, rain: 0, wind: 0.42, snow: 0 },
  golden: { hour: 17.7, fog: 0.05, cloud: 0.3, rain: 0, wind: 0.3, snow: 0 },
  dusk: { hour: 19.1, fog: 0.16, cloud: 0.2, rain: 0, wind: 0.15, snow: 0 },
  night: { hour: 23, fog: 0.1, cloud: 0.12, rain: 0, wind: 0.2, snow: 0 },
  storm: { hour: 14, fog: 0.3, cloud: 1, rain: 0.9, wind: 0.95, snow: 0 },
  rain: { hour: 11.5, fog: 0.34, cloud: 0.9, rain: 0.5, wind: 0.35, snow: 0 },
  snow: { hour: 10, fog: 0.24, cloud: 0.82, rain: 0, wind: 0.2, snow: 1 },
  frost: { hour: 7.3, fog: 0.34, cloud: 0.05, rain: 0, wind: 0.08, snow: 0.3 },
  morning: { hour: 8.7, fog: 0.18, cloud: 0.14, rain: 0, wind: 0.25, snow: 0 },
  grey: { hour: 11, fog: 0.2, cloud: 0.92, rain: 0, wind: 0.5, snow: 0 },
  june: { hour: 6.7, fog: 0.13, cloud: 0.29, rain: 0, wind: 0.22, snow: 0, green: 1 },
};

// ---- the dome
const DOME = `
uniform sampler2D tSky, tCl, tRing, tRingM; uniform vec4 uTop, uLow, uCl, uDome; uniform vec3 uClA, uClB, uPeak, uSunW; uniform vec2 uRing; uniform float uSnow, uGain; ${RELIT} ${SUMMER}
const vec3 DISC = vec3(${ENV.sun.join(',')});
float hash3(vec3 p){ p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
// colour of the sky in one direction. c0 = without clouds, which is also what distance fades to
vec3 heaven(vec3 r, float lod, out vec3 c0){ float el = asin(clamp(r.y, -1., 1.)) * .31830989, u = atan(r.z, r.x) * .15915494 + .5, s = max(dot(r, DISC), 0.);
 c0 = textureLod(tSky, vec2(u, 1. - (.5 - max(el, -.055)) / .5625), lod * .25).rgb; float l = dot(c0, vec3(.3, .6, .1)); c0 = mix(c0, vec3(l), smoothstep(.95, .999, s) * (1. - uDome.y) * .8) * mix(1., .45, smoothstep(.93, 1., s) * (1. - uDome.y));
 c0 = mix(vec3(l), c0, uTop.w) * mix(uLow.rgb, uTop.rgb, smoothstep(.0, .24, el)); vec3 c = c0;
 vec3 k = textureLod(tCl, vec2(u + uCl.z, 1. - (.5 - max(el, -.015)) / .51667), lod).rgb; float body = k.g * k.g, edge = 1.04 - uCl.x * 1.06, cov = smoothstep(edge, edge + .24, k.b) * step(.01, uCl.x) * smoothstep(-.005, .03, el);
 c = mix(c, mix(uClB, uClA, body) * (1. + uDome.y * .6 * pow(s, 24.)), cov); vec3 shut = mix(uClB * .62, uClA, k.r * k.r * 1.15); c = mix(c, shut, uCl.y); c0 = mix(c0, mix(uClB, uClA, .42), max(uCl.y, uCl.x * .25)); return c; }
// the mountains in front of it. el = height of the look in degrees
vec3 range(vec3 r, float el, float lod, vec3 c, vec3 c0){ if (el > ${RING.hi.toFixed(1)}) return c; vec2 u = vec2(atan(r.z, r.x) * .15915494 + .5, clamp((el - (${RING.lo.toFixed(1)})) / ${(RING.hi - RING.lo).toFixed(1)}, .003, .997)); vec3 m = textureLod(tRingM, u, lod).rgb; if (m.b < .02) return c;
 float far = -log(max(.003, 1. - m.g)) * 9000., up = smoothstep(1.5, 8., el); vec3 k = summer(textureLod(tRing, u, lod).rgb);
 // By June the snow is left only up on the peaks, from about 1200 m above the meadow, in the gullies a little lower. Everything pale below is
 // bare ground: grass that has turned green, higher up more and more rock
 if (uGreen > .01) { float l = dot(k, vec3(.3, .6, .1)), high = far * r.y, hill = smoothstep(1400., 2400., far); vec3 bare = l / (1. + 5. * l) * 1.12 * mix(vec3(.80, 1.12, .48), vec3(1.03, 1., .92), smoothstep(350., 1000., high + 300. * (l - .3)));
  k = mix(k, mix(mix(k, l * vec3(.74, 1.14, .50), .75), bare, hill), uGreen * (1. - hill * smoothstep(1080., 1420., high + 560. * (l - .5)))); } float w = uSnow * smoothstep(.02, .30, dot(k, vec3(.4, .5, .1)) + .18 * smoothstep(400., 3000., far)); k = mix(k, vec3(mix(.16, .62, m.r)), w * .72) * uGain; k *= 1. + .8 * smoothstep(.09, .015, dot(k, vec3(.3, .6, .1))); k *= mix(uSunK, uPeak, up) * m.r + uSkyK * (1. - m.r);
 #ifdef TONE_MAPPING
  k = toneMapping(k);
 #endif
 float h = 1. - exp(-far * uRing.x - .11 * (1. - exp(-far / 450.)) - uRing.y * smoothstep(5., -2.5, el)); return mix(c, mix(k, mix(c0, c, uCl.y * .85), h), smoothstep(.12, .88, m.b)); }`;
function dome(T) {
  const v = {
    tSky: { value: T.sky },
    tCl: { value: T.clouds },
    tRing: { value: T.ring },
    tRingM: { value: T.ringM },
    uTop: { value: new THREE.Vector4(1, 1, 1, 1) }, // multiplies the sky overhead; w = how colourful
    uLow: { value: new THREE.Vector4(1, 1, 1, 1) }, // and at the horizon
    uCl: { value: new THREE.Vector4(0, 0, 0, 0) }, // broken cloud, closed cloud, drift
    uDome: { value: new THREE.Vector4(0, 1, 0, 0) }, // night, sun disc, moon, sharpness of the strip
    uClA: { value: new THREE.Color(1, 1, 1) }, // clouds in the light and in the shade
    uClB: { value: new THREE.Color(0.4, 0.44, 0.5) },
    uPeak: { value: new THREE.Color(1, 1, 1) },
    uRing: { value: new THREE.Vector2(0.00005, 0) }, // how fast the mountains fade with distance; mist at their feet
    uGain: { value: T.ringGain },
  };
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { ...U, ...v },
    vertexShader:
      'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; ${DOME}
void main(){ vec3 r = normalize(d), c0, c = heaven(r, uDome.w, c0); float s = dot(r, DISC), el = degrees(asin(clamp(r.y, -1., 1.)));
 if (uDome.x > .01) { vec3 g = r * 150., f = floor(g), o = fract(g) - .5; float h = hash3(f), b = fract(h * 71.3); vec3 j = vec3(fract(h * 13.7), fract(h * 37.1), fract(h * 91.7)) - .5; c += uDome.x * (1. - uCl.y) * (1. - .9 * uCl.x) * smoothstep(1., 9., el) * step(.86, h) * smoothstep(.12, .0, length(o - j * .6)) * mix(.05, .75, b * b * b * b) * mix(vec3(1., .86, .72), vec3(.75, .87, 1.), fract(h * 53.)); }
 float open = uDome.y * (1. - uCl.y * .97); c = mix(c, vec3(1., .985, .90) * mix(vec3(1.), uLow.rgb, .5), smoothstep(.9994, .99975, s) * open) + vec3(.10, .07, .035) * uLow.rgb * pow(max(s, 0.), 60.) * open;
 if (uDome.z > .01) { float m = dot(r, uSunW); vec3 a = normalize(cross(uSunW, vec3(0., 1., 0.))), e = cross(a, uSunW); vec2 q = vec2(dot(r, a), dot(r, e)) / .0125; float sea = smoothstep(.2, .9, sin(q.x * 3.1 + 1.) * sin(q.y * 2.7 + q.x * 1.6) * .5 + .5); c += uDome.z * (1. - uCl.y * .9) * (vec3(.92, .95, 1.) * mix(1., .62, sea) * smoothstep(1., .93, length(q)) * step(0., m) + vec3(.05, .075, .13) * pow(max(m, 0.), 90.) + vec3(.016, .024, .045) * pow(max(m, 0.), 10.)); }
 c = range(r, el, uDome.w, c, c0);
 c += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)))) - .5) / 330.; gl_FragColor = vec4(max(c, 0.), 1.);
 #include <colorspace_fragment>
}`,
  });
  const o = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m);
  o.frustumCulled = false;
  o.renderOrder = 9;
  return { o, v };
}

// ---- rain and falling snow: thin cards in a box that travels with the camera, all moved on the graphics chip
function weatherCards(n) {
  const g = new THREE.InstancedBufferGeometry(),
    s = new Float32Array(n * 4);
  for (let i = 0; i < s.length; i++) s[i] = Math.random();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(s, 4));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { ...U, uPh: { value: new THREE.Vector4() }, uAmt: { value: new THREE.Vector2() }, uPx: { value: 0.002 }, uT: { value: 0 } },
    vertexShader: `attribute vec4 seed; uniform vec4 uPh, uWind; uniform vec2 uAmt; uniform float uPx, uT; varying float vA; varying vec2 vQ; varying float vS;
void main(){ float snow = step(seed.w * (uAmt.x + uAmt.y + 1e-4), uAmt.y), on = step(seed.x * .999 + seed.z * .001, max(uAmt.x, uAmt.y)); vec3 B = mix(vec3(10.5, 7., 10.5), vec3(13., 8., 13.), snow), fall = mix(vec3(uWind.x * 2.6 * uWind.z, -9.5, uWind.y * 2.6 * uWind.z), vec3(uWind.x * 1.1 * uWind.z, -1.15 - .5 * seed.y, uWind.y * 1.1 * uWind.z), snow);
 vec3 p = fract(seed.yzw * vec3(1., 7.31, 3.17)) * B + fall * uT; p.xz += snow * .35 * vec2(sin(uT * 1.3 + seed.x * 40.), cos(uT * 1.1 + seed.z * 40.)); p = mod(p - cameraPosition, B) - B * .5; float d = length(p); vec3 v = p / d, dir = normalize(mix(fall, cross(v, vec3(.3, .9, .2)), snow)), side = normalize(cross(dir, v)); float w = mix(.0016, .0085 + .007 * seed.x, snow), px = d * uPx, W = max(w, px * .75); vA = on * mix(.74, .85, snow) * min(1., w / W * 1.6) * smoothstep(.5, 1.3, d) * (1. - smoothstep(B.x * .34, B.x * .49, d));
 vQ = position.xy * vec2(1., 2.) - vec2(0., 1.); vS = snow; vec3 q = cameraPosition + p + side * position.x * W + dir * (position.y - .5) * mix(.30 + .25 * seed.x, W * 2., snow); gl_Position = vA < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `varying float vA, vS; varying vec2 vQ; uniform vec3 uHazeA, uSkyC; void main(){ float a = mix((1. - abs(vQ.x)) * (1. - vQ.y * vQ.y), smoothstep(1., .25, length(vQ)), vS); gl_FragColor = vec4(mix(uHazeA * 1.25 + .06, min(vec3(1.), uHazeA * 1.5 + .10), vS), a * vA); }`,
  });
  m.toneMapped = false;
  const o = new THREE.Mesh(g, m);
  g.instanceCount = n;
  o.frustumCulled = false;
  o.renderOrder = 30;
  return o;
}

// ---- soft sheets of mist over the water and the hollows
function mistCards(spots) {
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 4));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    uniforms: { ...U, uK: { value: 0 }, uT: { value: 0 } },
    vertexShader: `attribute vec4 at; uniform vec4 uWind; uniform float uT, uK; uniform vec3 uSunW; varying vec2 vQ, vN; varying float vA, vG; void main(){ vec3 c = at.xyz; float ph = at.w * 6.283; c.xz += uWind.xy * (mod(uT * (.25 + .2 * uWind.z) + at.w * 31., 14.) - 7.); float life = 1. - abs(mod(uT * (.25 + .2 * uWind.z) + at.w * 31., 14.) - 7.) / 7.; vec2 f = normalize(cameraPosition.xz - c.xz); float d = distance(cameraPosition.xz, c.xz); vec3 q = c + vec3(f.y, 0., -f.x) * position.x * (6.5 + 3. * at.w) + vec3(0., position.y * (1.5 + .9 * at.w), 0.); vQ = position.xy; vN = q.xz * .02 + vec2(ph, uT * .006); vN.y += q.y * .05; vA = uK * smoothstep(0., .45, life) * smoothstep(5., 15., d) * (1. - smoothstep(90., 130., d)); vG = pow(max(0., dot(normalize(q - cameraPosition), uSunW)), 6.); gl_Position = vA < .004 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(q, 1.); }`,
    fragmentShader: `varying vec2 vQ, vN; varying float vA, vG; uniform sampler2D uN; uniform vec3 uHazeA, uHazeB; void main(){ float n = texture2D(uN, vN).r, e = (1. - vQ.x * vQ.x) * (1. - vQ.x * vQ.x) * smoothstep(0., .22, vQ.y) * smoothstep(1., .25, vQ.y); gl_FragColor = vec4(mix(uHazeA, uHazeB, vG * .8), e * smoothstep(.30, .72, n + e * .25 - .08) * vA); }`,
  });
  const o = new THREE.Mesh(g, m);
  g.instanceCount = spots.length;
  o.frustumCulled = false;
  o.renderOrder = 20;
  return o;
}

// ---- puts it together. amb = the ambient colours of the coats, lights = the scene's own lamps
export function makeSky(scene, renderer, q, T, lights, amb, mistSpots) {
  const { o, v } = dome(T),
    drops = weatherCards(q.far && innerWidth < 900 ? 900 : 1500),
    mist = mistCards(mistSpots),
    now = { ...MOODS.clear, green: 0, wet: 0, flakes: 0 },
    want = { ...MOODS.clear, green: 0 },
    L = {}, // the light worked out for this moment
    V = new THREE.Vector3(),
    keys = ['sun', 'sky', 'peak', 'air', 'warm', 'top', 'low'],
    go = [0, 0];
  let tau = 3,
    drift = 0,
    stale = true,
    clock = 0;
  for (const k of keys) L[k] = [0, 0, 0];
  scene.add(o, drops, mist);
  const S = {
    now,
    want,
    dome: o,
    uniforms: v,
    drops,
    mist,
    // hour 0..24, everything else 0..1. secs = about how long the change takes
    set(p, secs = 8) {
      if (typeof p === 'string') p = { green: 0, ...(MOODS[p] || MOODS.clear) };
      for (const k in p) if (k in want && Number.isFinite(p[k])) want[k] = k === 'hour' ? ((p[k] % 24) + 24) % 24 : clamp(p[k], 0, 1);
      tau = Math.max(0, secs) / 3;
      if (!secs) {
        Object.assign(now, want);
        now.wet = want.rain;
        stale = true;
      }
      return S;
    },
    // read it, or call it with a strength 0..1 to make it blow
    wind: Object.assign((k, secs) => S.set({ wind: k }, secs), {
      x: 0.82,
      z: 0.57,
      k: 0.42, // strength 0..1
      gust: 0, // at the player, 0..1
      at: (x, z) => {
        const w = U.uWind.value,
          s = U.uGo.value,
          n = noiseAt((x * w.x + z * w.y) * s.z - s.x, (-x * w.y + z * w.x) * s.w - s.y);
        return ss(0.28, 0.72, n);
      },
    }),
    update,
  };
  const lum = c => c[0] * 0.3 + c[1] * 0.6 + c[2] * 0.1;
  function light() {
    // in June the sun is up two hours sooner and stays two hours longer
    const h = now.hour - 1.9 * now.green * Math.sin(((now.hour - 13) / 12) * Math.PI);
    let i = 1;
    while (HOURS[i].h < h) i++;
    const a = HOURS[i - 1],
      b = HOURS[i],
      t = (h - a.h) / (b.h - a.h || 1),
      over = ss(0.45, 1, now.cloud),
      heavy = Math.max(now.rain, now.snow * over * 0.35) * over;
    for (const k of keys) for (let c = 0; c < 3; c++) L[k][c] = lerp(a[k][c], b[k][c], t);
    for (const k of ['sat', 'eye', 'dark', 'disc']) L[k] = lerp(a[k], b[k], t);
    // closed cloud takes the sun, evens out the sky and greys the air
    const day = 1 - L.dark,
      grey = lum(L.sky) * lerp(1, lerp(1.42, 2.3, L.dark), over) * lerp(1, lerp(0.62, 0.95, L.dark), heavy),
      // the sun is gone behind closed cloud, but a night without any moon would be a black screen: some of it comes through
      veil = 1 - lerp(0.955, 0.6, L.dark) * over,
      fogSun = 1 - 0.55 * now.fog;
    for (let c = 0; c < 3; c++) {
      const cool = lerp([0.93, 0.99, 1.13][c], [0.62, 0.98, 1.75][c], L.dark);
      L.sun[c] *= veil * fogSun;
      L.peak[c] *= veil * (1 - 0.3 * now.fog);
      L.sky[c] = lerp(L.sky[c], grey * cool, over);
      const g = lum(L.air) * lerp(1, 0.8, heavy) * lerp([0.95, 1, 1.06][c], [0.7, 0.98, 1.5][c], L.dark);
      L.air[c] = lerp(L.air[c], g, over);
      L.warm[c] = lerp(L.warm[c], g * 1.12, over);
    }
    L.eye *= lerp(1, 1.12, over * day);
    // hand it all to the shaders and the lamps
    const e = L.eye,
      sum = L.sun[0] + L.sun[1] + L.sun[2];
    U.uSunC.value.setRGB(...L.sun, THREE.LinearSRGBColorSpace);
    U.uSkyC.value.setRGB(...L.sky, THREE.LinearSRGBColorSpace);
    U.uSunK.value.setRGB(L.sun[0] / SUN_REF[0], L.sun[1] / SUN_REF[1], L.sun[2] / SUN_REF[2], THREE.LinearSRGBColorSpace);
    U.uSkyK.value.setRGB(L.sky[0] / SKY_REF[0], L.sky[1] / SKY_REF[1], L.sky[2] / SKY_REF[2], THREE.LinearSRGBColorSpace);
    v.uPeak.value.setRGB(L.peak[0] / SUN_REF[0], L.peak[1] / SUN_REF[1], L.peak[2] / SUN_REF[2], THREE.LinearSRGBColorSpace);
    U.uEnv.value.copy(U.uSkyK.value);
    film(...L.air, e, U.uHazeA.value);
    film(...L.warm, e, U.uHazeB.value);
    renderer.toneMappingExposure = e;
    const top = Math.max(...L.sun, 1e-4);
    lights.sun.color.setRGB(L.sun[0] / top, L.sun[1] / top, L.sun[2] / top, THREE.LinearSRGBColorSpace);
    lights.sun.intensity = top;
    lights.bounce.intensity = 1.5 * clamp(sum / 15.4 + (0.25 * lum(L.sky)) / 1.75, 0, 1);
    // what the grass throws back is golden by day and has no colour by moonlight
    const pale = L.dark * 0.85;
    lights.bounce.groundColor.setRGB(lerp(1, 0.5, pale), lerp(0.7, 0.68, pale), lerp(0.34, 0.95, pale), THREE.LinearSRGBColorSpace);
    if (amb) {
      amb.uSky?.value.copy(U.uSkyC.value);
      const g = clamp((sum / 15.4) * 0.86 + (lum(L.sky) / 1.75) * 0.14, 0, 1.1),
        w = now.snow * 0.6;
      amb.uGnd?.value.setRGB(
        lerp(lerp(0.95, 0.5, pale), 1, w) * g,
        lerp(lerp(0.7, 0.68, pale), 1, w) * g,
        lerp(lerp(0.38, 0.95, pale), 1.05, w) * g,
        THREE.LinearSRGBColorSpace,
      );
    }
    // haze: fog brings the mountains in, rain takes them away
    const f = now.fog;
    U.uHaze.value = 0.0021 * (1 + 2.6 * f * f + 1.3 * heavy);
    U.uMist.value.set(0.052 * f ** 1.6 * (1 - 0.6 * now.wind), -0.1, 1.05 + 1.5 * f, 0);
    v.uRing.value.set(0.000052 * (1 + 7 * f * f + 13 * heavy + 1.6 * over), 2.4 * f + 0.8 * heavy);
    v.uTop.value.set(...L.top, L.sat * (1 - 0.35 * f));
    v.uLow.value.set(...L.low, 0);
    const lit = lerp(1 - 0.42 * heavy, 1.15, L.dark), // moonlit cloud
      glow = lum(L.low);
    v.uClA.value.setRGB(
      lerp(L.low[0], glow * lerp(1, 0.72, L.dark), over) * lit * 0.95,
      lerp(L.low[1], glow, over) * lit * 0.97,
      lerp(L.low[2], glow * lerp(1.03, 1.55, L.dark), over) * lit,
      THREE.LinearSRGBColorSpace,
    );
    v.uClB.value
      .setRGB(L.top[0] * 0.27 + glow * 0.09, L.top[1] * 0.31 + glow * 0.1, L.top[2] * 0.36 + glow * 0.12, THREE.LinearSRGBColorSpace)
      .multiplyScalar(lerp(1, 0.55, heavy));
    // Distance fades to the colour of the sky behind it. On a clouded night that is nearly black, and paler trees would stand there like paper
    if (L.dark * over > 0) {
      const k = L.dark * over;
      ['r', 'g', 'b'].forEach((c, i) => {
        const back = gam(lerp(v.uClB.value[c], v.uClA.value[c], 0.42)) * 0.96;
        for (const h of [U.uHazeA.value, U.uHazeB.value]) h.setComponent(i, lerp(h.getComponent(i), Math.min(back, h.getComponent(i)), k));
      });
    }
    v.uCl.value.x = clamp(now.cloud * 1.5, 0, 1) * (1 - over * 0.5);
    v.uCl.value.y = over;
    v.uDome.value.set(L.dark, L.disc, L.dark * (1 - over), v.uDome.value.w);
    U.uCloud.value = 0.88 * ss(0.08, 0.4, now.cloud) * (1 - over) * day;
    U.uSnow.value = now.snow;
    U.uWet.value = now.wet;
    U.uGreen.value = now.green;
    S.day = day;
    S.dark = L.dark;
    S.sunny = clamp(sum / 15.4, 0, 1);
  }
  function update(dt, cam, focus, height) {
    // everything glides; the hour takes the short way round the clock
    const k = tau > 0 ? 1 - Math.exp(-dt / tau) : 1;
    let far = 0;
    for (const n in want) {
      let d = want[n] - now[n];
      if (n === 'hour') d = ((d + 36) % 24) - 12;
      far = Math.max(far, Math.abs(d));
      if (Math.abs(d) < 1e-4) now[n] = want[n];
      else now[n] += d * k;
    }
    now.hour = (now.hour + 24) % 24;
    const cold = ss(0.02, 0.25, Math.max(now.snow, want.snow)),
      wet = now.rain * (1 - cold),
      fl = Math.max(ss(0.5, 0.75, now.cloud) * ss(0.02, 0.12, want.snow) * (0.4 + clamp((want.snow - now.snow) * 4, 0, 0.6)), now.rain * cold);
    now.wet += (wet - now.wet) * (1 - Math.exp(-dt / (wet > now.wet ? 4 : 25)));
    now.flakes += (fl - now.flakes) * (1 - Math.exp(-dt / 2));
    if (far > 1e-4 || stale || Math.abs(wet - now.wet) > 1e-3) light();
    stale = false;
    // the wind carries the waves in the grass and the shadows of the clouds
    const w = S.wind,
      sp = 1.6 + 7 * now.wind,
      s = U.uGo.value;
    go[0] = (go[0] + dt * sp * s.z) % 1;
    go[1] = (go[1] + dt * 0.5 * s.w) % 1;
    s.x = go[0];
    s.y = go[1];
    w.k = now.wind;
    U.uWind.value.set(w.x, w.z, 0.35 + 1.75 * now.wind, 0.045 + 0.1 * now.wind);
    w.gust = w.at(focus.x, focus.z) * (0.3 + 0.7 * now.wind);
    drift = (drift + dt * (0.00012 + 0.0011 * now.wind)) % 1;
    v.uCl.value.z = drift;
    clock += dt;
    const px = (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, renderer.domElement.height);
    v.uDome.value.w = clamp(Math.log2((((px * 180) / Math.PI) * T.ring.image.width) / 360), 0, 3);
    o.position.copy(cam.position);
    drops.material.uniforms.uT.value = mist.material.uniforms.uT.value = clock % 3600;
    drops.material.uniforms.uAmt.value.set(now.rain * (1 - cold), now.flakes);
    drops.material.uniforms.uPx.value = px;
    mist.material.uniforms.uK.value = 0.62 * ss(0.12, 0.6, now.fog) * (1 - 0.8 * now.wind) * (S.thin ? 0 : 1);
    // things with nothing to show are not drawn, but everything is drawn once at the start so that no shader has to be built later
    const warm = clock < 0.1;
    drops.visible = warm || now.rain + now.flakes > 0.004;
    mist.visible = warm || mist.material.uniforms.uK.value > 0.004;
  }
  return S;
}
export { DOME };
