// Ground and grass. Every blade has a fixed place in the meadow. What changes with distance is how many are drawn:
// each one has a rank, and thins away at its own distance, so nothing ever grows in or pops up in front of you.
// Only patches inside the view are drawn, nearest first, so hidden ones cost next to nothing.
// How tall the grass stands and what colour it has comes from a map that is redrawn in small squares where somebody has been eating.
import * as THREE from 'three';
import { SUN, MASK_SIZE, uniforms, noise, HAZE_V, HAZE_F, AIR, SUMMER, NIGHT, early } from './light.js';
import { AREA, LAND, GROVES, BEDS, WALLOW, TRAILS, creekMap, waterLevel, heightMap, lineAt, newLine, heightOn, richMap, roadX, MEADOWS } from './land.js';
import { RIPPLE, ripples } from './water.js';
import { clamp, lerp } from './elk-math.js';
const HI = 1.7, // tallest value of the height field
  INNER = 160, // metres covered by the finer map of trails, litter and mud
  GRID = 256, // cells of the grazing map
  SPAN = 150; // metres it covers
const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296;

// draws something flat into a map, without disturbing the renderer
const flat = new THREE.Scene(),
  flatCam = new THREE.Camera();
export function paint(renderer, rt, mesh, box) {
  const tone = renderer.toneMapping,
    clear = renderer.autoClear,
    was = renderer.getRenderTarget();
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.autoClear = !box;
  rt.scissorTest = !!box;
  if (box) rt.scissor.set(...box);
  else rt.scissor.set(0, 0, rt.width, rt.height);
  flat.children.length = 0;
  flat.add(mesh);
  mesh.frustumCulled = false;
  renderer.setRenderTarget(rt);
  renderer.render(flat, flatCam);
  renderer.setRenderTarget(was);
  renderer.toneMapping = tone;
  renderer.autoClear = clear;
  flat.remove(mesh);
}
const target = (n, h = n, o = {}) =>
    new THREE.WebGLRenderTarget(n, h, { depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, ...o }),
  full = 'varying vec2 vP; void main(){ vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
  quad = (uniforms, fragmentShader, o = {}) =>
    new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({ uniforms, vertexShader: full, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, ...o }),
    );
// a colour picture and a coverage picture become one texture with alpha
export function pack(renderer, c, a, an = 8, grey = false) {
  const w = c.image.width,
    h = c.image.height,
    rt = target(w, h, {
      minFilter: THREE.LinearMipmapLinearFilter,
      generateMipmaps: true,
      anisotropy: an,
      // where only the brightness counts, two channels do
      ...(grey ? { format: THREE.RGFormat, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping } : { colorSpace: THREE.SRGBColorSpace }),
    });
  const m = quad(
    { c: { value: c }, a: { value: a } },
    `varying vec2 vP; uniform sampler2D c, a; void main(){ vec2 u = vP * .5 + .5; vec3 k = textureLod(c, u, 0.).rgb; float o = textureLod(a, u, 0.).r; gl_FragColor = ${grey ? 'vec4(dot(k, vec3(.3, .6, .1)), o, 0., 1.)' : 'vec4(k, o)'}; }`,
  );
  paint(renderer, rt, m);
  m.geometry.dispose();
  m.material.dispose();
  c.dispose();
  a.dispose();
  return rt.texture;
}

// ---- the finer map: trodden trails (R), fallen needles and leaves (G), how golden those are (B), mud (A)
function innerMap(renderer) {
  const rt = target(1024, 1024, { minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true }),
    p = [],
    a = [],
    ix = [];
  for (const P of TRAILS)
    P.forEach(([x, z], i) => {
      const A = P[Math.max(0, i - 1)],
        B = P[Math.min(P.length - 1, i + 1)],
        dx = B[0] - A[0],
        dz = B[1] - A[1],
        l = Math.hypot(dx, dz) || 1,
        n = p.length / 3;
      for (const e of [-1, 1]) {
        p.push(((x - (dz / l) * e * 1.6) * 2) / INNER, ((z + (dx / l) * e * 1.6) * 2) / INNER, 0);
        a.push(e * 1.6);
      }
      if (i) ix.push(n - 2, n - 1, n, n - 1, n + 1, n);
    });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('across', new THREE.Float32BufferAttribute(a, 1));
  g.setIndex(ix);
  const spots = GROVES.map(([x, z, k, h]) => new THREE.Vector4(x, z, k ? h * 0.36 : h * 0.24, k)),
    u = { uN: { value: noise }, uSpot: { value: spots } },
    base = quad(
      u,
      `varying vec2 vP; uniform sampler2D uN; uniform vec4 uSpot[${spots.length}]; void main(){ vec2 p = vP * ${(INNER / 2).toFixed(1)}; float n = texture2D(uN, p * .19).g - .5, l = 0., g = 0.; for (int i = 0; i < ${spots.length}; i++) { vec4 s = uSpot[i]; float d = distance(p, s.xy) / s.z + n * .8, k = 1. - smoothstep(.25, 1.25, d); l = max(l, k); g += k * s.w; } float w = distance(p, vec2(${WALLOW.x.toFixed(1)}, ${WALLOW.z.toFixed(1)})) + n * 1.5; gl_FragColor = vec4(0., l, clamp(g, 0., 1.), 1. - smoothstep(1.7, 2.7, w)); }`,
    ),
    path = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: u,
        side: THREE.DoubleSide,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        blending: THREE.CustomBlending,
        blendEquation: THREE.MaxEquation,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        transparent: true,
        vertexShader:
          'attribute float across; varying float vA; varying vec2 vP; void main(){ vA = across; vP = position.xy; gl_Position = vec4(position.xy, 0., 1.); }',
        fragmentShader: `varying float vA; varying vec2 vP; uniform sampler2D uN; void main(){ vec2 p = vP * ${(INNER / 2).toFixed(1)}; float n = texture2D(uN, p * .13).g - .5, m = texture2D(uN, p * .031 + .3).r - .5; gl_FragColor = vec4(1. - smoothstep(.10, .62, abs(vA + n * .7) + n * .3 + m * .5), 0., 0., 0.); }`,
      }),
    );
  paint(renderer, rt, base);
  paint(renderer, rt, path, [0, 0, 1024, 1024]);
  for (const o of [base, path]) {
    o.geometry.dispose();
    o.material.dispose();
  }
  return rt.texture;
}
// the two lawns near the creek, and where clover grows on them
const LAWNS = `float lawnAt(vec2 p){ return max(${MEADOWS.map(m => `smoothstep(${(m.r * 1.08).toFixed(2)}, ${(m.r * 0.9).toFixed(2)}, distance(p, vec2(${m.x.toFixed(1)}, ${m.z.toFixed(1)})))`).join(', ')}); }
float cloverAt(vec2 p){ return smoothstep(.50, .57, texture2D(uN, p * .034 + .21).g * .72 + texture2D(uN, p * .13).g * .28); }`;
// ---- colour (RGB) and height (A) of the grass
const FIELD = `
varying vec2 vP; uniform sampler2D uN, uIn, uEat; uniform vec3 uBed[${BEDS.length}], uLawn[${MEADOWS.length}]; ${LAND} ${LAWNS}
// the noise tile laid twice, turned and at two sizes that never line up, so that no pattern repeats across the meadow
vec2 both(vec2 p, float s){ return clamp(.5 + (texture2D(uN, mat2(.86, .51, -.51, .86) * p * s).rg + texture2D(uN, mat2(.42, -.91, .91, .42) * p * s * 1.73 + .37).rg - 1.) * .72, 0., 1.); }
float two(vec2 p, float s){ return both(p, s).g; } float big(vec2 p, float s){ return both(p, s).r; } float roadX(float z){ return 46. + 9. * sin(z * .018); }
void main(){ vec2 p = vP * ${(AREA / 2).toFixed(1)}; float a = big(p, .0165), b = big(p + 90., .006), n = two(p, .061), f = two(p + 31., .23), r = length(p);
 vec4 I = texture2D(uIn, p / ${INNER.toFixed(1)} + .5); vec2 e = abs(p); float in1 = step(max(e.x, e.y), ${(INNER / 2 - 0.5).toFixed(1)}); I *= in1; vec2 E = texture2D(uEat, p / ${SPAN.toFixed(1)} + .5).rg * step(max(e.x, e.y), ${(SPAN / 2 - 0.5).toFixed(1)});
 mat2x4 C = creekAt(p.y); float c = abs(p.x - C[0].x) - C[0].y, damp = 1. - smoothstep(1.5, 10., c + (n - .5) * 5.), rich = E.y;
 float t = mix(.24, .74, smoothstep(.38, .64, a * .55 + b * .45)) * mix(.62, 1.30, smoothstep(.36, .64, n)) * mix(.8, 1.2, f) * mix(1., 1.35, smoothstep(60., 88., r));
 float lush = smoothstep(.55, .95, rich); t = mix(t, .30 + .12 * n, lush * .8); t *= mix(1., 1.35, damp * (1. - smoothstep(3., 6., c)) * (1. - lush)); t *= mix(.22, 1., smoothstep(1.2, 4.5, abs(p.x - roadX(p.y))));
 t *= 1. - .93 * smoothstep(.12, .75, I.r); t *= mix(1., mix(.42, .8, I.b), I.g); t *= 1. - I.a; t = mix(t, min(t, .055), smoothstep(.08, .85, E.x)); float bed = 0.; for (int i = 0; i < ${BEDS.length}; i++) { vec2 b = p - uBed[i].xy; float l = length(vec2(b.x + b.y * .5, b.y * 1.25)) / uBed[i].z + (f - .5) * .3; bed = max(bed, 1. - smoothstep(.85, 1.15, l)); t *= mix(1., .42, 1. - smoothstep(1.2, 2.3, l + (n - .5) * .6)); } t = mix(t, .035, bed); // a hollow where somebody slept, and trampled grass around it
 float lawn = 0.; for (int i = 0; i < ${MEADOWS.length}; i++) lawn = max(lawn, 1. - smoothstep(.93, 1.2, length(p - uLawn[i].xy) / uLawn[i].z + (n - .5) * .16)); 
 // bitten short, but not evenly: lower and higher patches, tufts nobody likes, clover, and lines where everybody walks
 float q = big(p + 40., .052), q2 = two(p + 17., .10), low = smoothstep(.34, .66, q * .62 + q2 * .38), clo = cloverAt(p), tuft = smoothstep(.66, .80, two(p + 51., .16)) * (1. - clo), walk = (1. - smoothstep(.006, .030, abs(big(p + 11., .024) - .5) + (f - .5) * .016)) * smoothstep(.40, .56, n);
 t = mix(t, min(t, mix(mix(mix(.046, .098, low), .062, clo), .125, tuft) * (1. - .55 * walk)), lawn);
 float o = clamp(-(p.x - C[0].x) * C[1].x / max(C[0].y, .5), -1., 1.) * .5 + .5; t *= smoothstep(mix(.55, .12, o) + (f - .5) * .7, mix(1.8, .5, o) + (f - .5) * .7, c);
 vec3 gold = vec3(.445, .322, .158), pale = vec3(.490, .392, .232), rust = vec3(.330, .186, .086), olive = vec3(.262, .248, .098), green = vec3(.150, .190, .056); float h = two(p + 60., .0105);
 vec3 k = mix(gold, pale, smoothstep(.36, .64, h * .6 + n * .4)); k = mix(k, rust, smoothstep(.47, .64, big(p - 70., .0068) * .65 + n * .35) * .7); k = mix(k, olive, clamp(smoothstep(.44, .66, f * .3 + a * .7) * .72 + damp * .55, 0., .85)); k = mix(k, green, lush * .82); k = mix(k, vec3(.275, .235, .115), smoothstep(.15, .85, E.x) * .7);
 vec3 sod = mix(mix(vec3(.325, .280, .130), vec3(.215, .222, .082), low), vec3(.405, .345, .195), smoothstep(.50, .74, q2) * (1. - low) * .8); sod = mix(mix(sod, vec3(.150, .178, .060), tuft * .8), vec3(.168, .196, .072), clo * .8); sod = mix(sod, vec3(.255, .222, .128), walk * .7);
 k = mix(k, sod, lawn * .92); k = mix(k, mix(vec3(.225, .160, .085), vec3(.435, .335, .192), smoothstep(.25, .8, bed)), smoothstep(0., .3, bed) * .9);
 gl_FragColor = vec4(k * mix(.90, 1.08, f), clamp(t / ${HI.toFixed(1)}, 0., 1.)); }`;
const MAPS = `${SUMMER}
uniform sampler2D uF; uniform vec4 uE[8]; uniform vec2 uSh; uniform float uShK;
float roadX(float z){ return 46. + 9. * sin(z * .018); }
float rut(vec2 p){ float r = abs(p.x - roadX(p.y)); if (r > 2.6) return 0.; float n = texture2D(uN, p * .09).g - .5, d = abs(abs(p.x - roadX(p.y) + n * .5) - .86); return 1. - smoothstep(.16, .52, d + n * .35); }
// dark under every elk; past the reach of the sharp shadow map each one still drags a soft long shadow
uniform vec4 uCar[2]; // place and heading of the parked car, half its width and length
float under(vec2 p){ vec2 e = p - uCar[0].xy; if (dot(e, e) > 9.) return 0.; e = abs(vec2(e.x * uCar[0].w - e.y * uCar[0].z, e.x * uCar[0].z + e.y * uCar[0].w)) - uCar[1].xy; return uCar[1].w * smoothstep(.12, -.30, max(e.x, e.y)); }
float hush(vec2 p){ float o = 1. - .80 * under(p); for (int i = 0; i < 8; i++) { vec2 e = p - uE[i].xy; o *= 1. - .55 * min(uE[i].w, 1.) * exp(-dot(e, e) / (uE[i].z * uE[i].z * 1.3)); } return o; }
float drag(vec2 p){ float o = 1., L = length(uSh); vec2 l = uSh / L; for (int i = 2; i < 8; i++) { vec2 e = p - uE[i].xy; float a = dot(e, l), b = abs(e.x * l.y - e.y * l.x); o *= 1. - .85 * uShK * step(.01, uE[i].w) * smoothstep(-.4, .3, a) * (1. - smoothstep(L * .55, L, a)) * (1. - smoothstep(.22, .62, b)); } return o; }
uniform vec3 uSunC, uSkyC, uSunW; uniform sampler2D uMask, uShM; uniform mat4 uShX; uniform float uSnow, uWet;
float unp(vec4 v){ return dot(v, vec4(255. / 256., 255. / 65536., 255. / 16777216., 1. / 16777216.)); }
float inbox(vec3 c){ vec2 e = abs(c.xy - .5) * 2.; return (1. - smoothstep(.86, .99, max(e.x, e.y))) * smoothstep(.998, .97, c.z); }
// Dry grass stands upright, so it takes a low sun side-on and lights up when you look into it.
vec3 grassLight(vec3 alb, vec3 wp, float sh, float ao){ float c = dot(normalize(wp - cameraPosition), uSunW), k = max(c, 0.), b = k * k; b *= b; return alb * .3183 * (uSunC * sh * (.44 + .62 * b + .16 * max(-c, 0.)) * mix(.35, 1., ao) + (uSkyC * .92 + vec3(.55, .42, .22) * (uSunC.g * .19)) * ao); }`;
const SUN_V =
  AIR +
  MAPS +
  `
float sunAt(vec3 p){ float s = texture2D(uMask, (p.xz - uSunW.xz / uSunW.y * p.y) / ${MASK_SIZE.toFixed(1)} + .5).r; vec3 c = (uShX * vec4(p, 1.)).xyz; float k = inbox(c); if (k > 0.) { c.z -= .0011; s *= mix(1., .5 * (step(c.z, unp(texture2D(uShM, c.xy))) + step(c.z, unp(texture2D(uShM, c.xy + vec2(.0011, .0016))))), k * uShK); } if (k < 1.) s *= mix(drag(p.xz), 1., k); return s; }`;
const OUT = `
#include <tonemapping_fragment>
#include <colorspace_fragment>
gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHz);`;
const PLACE = `
 vec2 w = at.xy + vec2(at.z * off.x - at.w * off.y, at.w * off.x + at.z * off.y); float dist = distance(w, cameraPosition.xz), dq = dist * uFar;`;
const GONE = '{ gl_Position = vec4(2., 2., 2., 1.); return; }';
// gusts run through the meadow as waves; grass that bends over shows its pale side
const WIND = `
 vec2 ga = airAt(w); vec2 wd = uWind.xy * ((ga.x * 1.12 - .10) * uWind.z * .52) + vec2(-uWind.y, uWind.x) * uWind.w * .5 * sin(uT * 2.3 + w.x * 1.1 - w.y * 1.4 + off.z * 5.) + uWind.xy * uWind.w * sin(uT * 3.1 + w.x * 1.3 + w.y * .9 + off.z * 6.);`;
// bodies press the grass down, legs push it aside; a leg that has moved on leaves a gap that closes again
const PRESS = `for (int i = 0; i < 8; i++) { vec2 e = w - uE[i].xy; float g = uE[i].w * smoothstep(uE[i].z, uE[i].z * .25, length(e)); q.xz += normalize(e + 1e-4) * g * t * hs * .5; q.y *= 1. - .45 * g; }
 if (dist < 14.) for (int i = 0; i < 8; i++) { vec2 e = w - uLeg[i].xy; float l = length(e), g = uLeg[i].w * smoothstep(.42, .10, l); q.xz += e / (l + 1e-4) * g * t * (.16 + hs * .35); q.y *= 1. - .5 * g; }
 // round the mouth of the one who feeds, and between it and a lens that is close, the grass gives way
 if (uMouth.w > .01) { vec2 m = w - uMouth.xy, l = cameraPosition.xz - uMouth.xy; float L = length(l), a = clamp(dot(m, l) / (L * L), 0., 1.) * smoothstep(4.6, 2.2, L), d = length(m - l * a), g = uMouth.w * smoothstep(mix(.60, .42, a), .16, d); q.xz += normalize(m - l * a + 1e-4) * g * t * hs * .30; q.y *= 1. - .84 * g; }
 float roof = under(w); q.y = min(q.y, mix(9., .16, roof));`;
const SNOWED = `float sn = uSnow * smoothstep(.0, .45, uSnow * 1.5 - .75 + t * .7 + (n3 - .5) * .9);`,
  LEGS = 'uniform vec4 uLeg[8], uMouth;';

const patchMesh = (geo, mat, order, cap) => {
  const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4);
  a.setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('at', a);
  geo.instanceCount = 0;
  const o = new THREE.Mesh(geo, mat);
  o.frustumCulled = false;
  o.renderOrder = order;
  o.matrixAutoUpdate = false;
  return o;
};

// ---- blades. SZ metre patches; the vertex order follows rank, so far patches simply draw the front part of the list
// `part` is the share of blades that the shader still shows where a level begins: (8 / distance) ^ 1.35, see rho
const SZ = 2.5,
  LEVELS = [
    { far: 3.5, T: [0, 0.35, 0.7, 1], part: 1, cap: 40 },
    { far: 9, T: [0, 0.55, 1], part: 1, cap: 90 },
    { far: 11.5, T: [0, 0.55, 1], part: 0.86, cap: 90 },
    { far: 13.5, T: [0, 0.55, 1], part: 0.63, cap: 90 },
    { far: 18, T: [0, 1], part: 0.5, face: 1, cap: 160 },
    { far: 25, T: [0, 1], part: 0.35, face: 1, cap: 280 },
    { far: 36, T: [0, 1], part: 0.225, face: 1, cap: 620 },
  ];
// room for the corners of triangles, and the square between the points a, a + 1 and b, b + 1
const indexOf = (points, n) => (points > 65535 ? new Uint32Array(n) : new Uint16Array(n)),
  twoTriangles = (ix, q, a, b) => {
    ix[q] = a;
    ix[q + 1] = ix[q + 3] = a + 1;
    ix[q + 2] = ix[q + 5] = b;
    ix[q + 4] = b + 1;
  };
let blades;
export const bladeGeos = perM => (blades ??= growBlades(perM));
function growBlades(perM) {
  const tufts = Math.round((perM * SZ * SZ) / 9),
    count = tufts * 9,
    R = rng(77),
    // one row of numbers per blade: place of the tuft (x, z), its random number, root of the blade (x, z), height, how far it leans and
    // which way (cosine, sine, angle), width, random number
    F = 12,
    B = new Float64Array(count * F),
    order = new Float64Array(count); // rank and number of a blade in one figure: numbers sort much faster than objects
  for (let i = 0, b = 0; i < tufts; i++) {
    const x = (R() - 0.5) * SZ,
      z = (R() - 0.5) * SZ,
      rnd = R(),
      turn = R() * 6.28,
      ct = Math.cos(turn),
      st = Math.sin(turn);
    for (let j = 0; j < 9; j++, b++) {
      const o = b * F,
        a = R() * 6.28 + turn,
        r1 = R(),
        bx = (R() - 0.5) * 0.15,
        bz = (R() - 0.5) * 0.15;
      B[o] = x;
      B[o + 1] = z;
      B[o + 2] = rnd;
      B[o + 3] = bx * ct - bz * st;
      B[o + 4] = bx * st + bz * ct;
      B[o + 5] = 0.45 + 0.62 * R();
      B[o + 6] = 0.1 + 0.55 * R() ** 1.5;
      B[o + 7] = 0.0034 + 0.0022 * R();
      B[o + 8] = a;
      B[o + 9] = r1;
      B[o + 10] = Math.cos(a);
      B[o + 11] = Math.sin(a);
      order[b] = R() * 2 ** 52 + b; // a random number has 32 bits, which leaves 20 for the blade
    }
  }
  order.sort();
  for (let i = 0; i < count; i++) order[i] = (order[i] % 2 ** 20) * F;
  return LEVELS.map(({ T, part, face }) => {
    const n = Math.ceil(count * part),
      nv = T.length * 2 - 1,
      p = new Float32Array(n * nv * 3),
      of = new Float32Array(n * nv * 4),
      sd = new Float32Array(n * nv * 4),
      ix = indexOf(n * nv, n * (nv - 2) * 3);
    let v = 0,
      q = 0;
    for (let i = 0; i < n; i++) {
      const o = order[i],
        k = v,
        h = B[o + 5],
        lean = B[o + 6],
        a = B[o + 8],
        c = B[o + 10],
        s = B[o + 11];
      for (let j = 0; j < nv; j++, v++) {
        const t = T[j >> 1],
          e = t < 1 ? (j & 1) * 2 - 1 : 0,
          x = v * 3,
          y = v * 4;
        p[x] = B[o + 3] + c * lean * t * t * h;
        p[x + 1] = h * (t - 0.16 * lean * t * t);
        p[x + 2] = B[o + 4] + s * lean * t * t * h;
        of[y] = B[o];
        of[y + 1] = B[o + 1];
        of[y + 2] = B[o + 2];
        of[y + 3] = (i + 0.5) / count;
        sd[y] = e * B[o + 7] * (1 - 0.3 * t * t - (t < 1 ? 0 : 0.7));
        sd[y + 1] = face ? 9 : a;
        sd[y + 2] = t;
        sd[y + 3] = B[o + 9];
      }
      for (let j = k; j < v - 3; j += 2, q += 6) twoTriangles(ix, q, j, j + 2);
      ix[q++] = v - 3;
      ix[q++] = v - 2;
      ix[q++] = v - 1;
    }
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('off', new THREE.BufferAttribute(of, 4));
    g.setAttribute('sd', new THREE.BufferAttribute(sd, 4));
    g.setIndex(new THREE.BufferAttribute(ix, 1));
    return g;
  });
}
// near: only the innermost cells hold blades so close to the lens that they need more than one colour across
const bladeMat = (u, near) =>
  new THREE.ShaderMaterial({
    defines: near ? { NEAR: '' } : {},
    side: THREE.DoubleSide,
    uniforms: u,
    vertexShader: `
attribute vec4 at, off, sd; uniform float uT, uFar, uWide; ${LEGS} varying vec3 vC; varying vec2 vHz; ${SUN_V} ${LAND} ${HAZE_V}
#ifdef NEAR
varying vec3 vE;
#endif
void main(){ ${PLACE}
 float rho = pow(8. / max(dq, .1), 1.35), k = clamp((rho - off.w) / (.32 * min(rho, 1.)), 0., 1.) * (1. - smoothstep(27., 35., dq)) * (1. - smoothstep(118., 130., length(w))) * smoothstep(.22, .6, distance(cameraPosition, vec3(w.x, cameraPosition.y - .45, w.y))); if (k <= 0.) ${GONE}
 k *= 1. - smoothstep(.10, .45, rut(w)); if (k <= 0.) ${GONE}
 vec4 F = texture2D(uF, w / ${AREA}. + .5); F.rgb = summer(F.rgb); float H = F.a * ${HI.toFixed(1)}; H *= 1. - .36 * uGreen * smoothstep(.1, .3, H); if (H < .03) ${GONE}
 float n3 = texture2D(uN, w * .071).g, t = sd.z, hs = H * (.60 + .75 * off.z) * (.72 + .62 * n3) * (1. - .2 * uSnow);
 vec2 cd = (cameraPosition.xz - w) / max(dist, .01), sdir = sd.y > 8. ? vec2(-cd.y, cd.x) : normalize(vec2(-sin(sd.y), cos(sd.y)) + vec2(-cd.y, cd.x) * sign(dot(vec2(-sin(sd.y), cos(sd.y)), vec2(-cd.y, cd.x)) + 1e-4) * smoothstep(3., 14., dist)); vec3 q = position; q.xz *= mix(1., hs * 2.6, t); q.y *= hs; float gy = landY(w), wide = 1.;
#ifdef NEAR
 float close = 1. - smoothstep(.6, min(2.8, 3.4 / uFar), length(vec2(dist, cameraPosition.y - gy - .7 * H))); wide -= .64 * close; vE = vec3(sign(sd.x), close, 1.) * vec3(t < 1. ? 1. : .001, 1., t < 1. ? 1. : .001);
#endif
 q.xz += sdir * sd.x * (1. + uWide * dist) * k * wide; ${WIND}
 q.xz += wd * t * t * hs * .9; ${PRESS}
 vec3 wp = vec3(w.x, gy - .01, w.y) + q; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
 float r1 = fract(off.z * 7.31 + sd.w * 3.7), r2 = fract(r1 * 5.7); vec3 mc = F.rgb; mc = mix(mc, mc * vec3(.62, .80, .50), step(.80, r1) * .7); mc = mix(mc, mc * vec3(1.28, 1.34, 1.52), step(r1, .28) * .7); mc *= .74 + .52 * r2; mc = mix(mc, vec3(.155, .165, .055), (1. - t) * .42 * (1. - .5 * r2));
 ${SNOWED} mc *= 1. - .30 * uWet; mc = mix(mc, vec3(.78, .82, .88), sn * smoothstep(.15, .8, t) * .9);
 vC = grassLight(mc * mix(.62, 1.12, t) * (1. + .22 * (ga.x - .45) * uWind.z * t), wp, sunAt(wp) * ga.y, mix(.30, 1., t)) * (1. - .86 * roof); vHz = haze(wp - cameraPosition, uSunW, 1.); }`,
    // close to the lens a blade is more than a ribbon: a dark rib in the middle, one half turned a little further away, thin bright edges
    fragmentShader: `varying vec3 vC; varying vec2 vHz; ${HAZE_F}
#ifdef NEAR
varying vec3 vE;
#endif
void main(){ vec3 c = vC;
#ifdef NEAR
 if (vE.y > .01) { float e = vE.x / vE.z, r = abs(e); c *= 1. + vE.y * (.13 * e - .46 * smoothstep(.36, .04, r) - .10 * smoothstep(.10, .0, abs(r - .62)) + .16 * smoothstep(.70, 1., r)); }
#endif
 gl_FragColor = vec4(c, 1.);${OUT}\n}`,
  });

// ---- strips of scanned dry grass: the body of the field from a few metres out to the trees
function cardGeo(size, perM, seg, seed) {
  const n = Math.round(size * size * perM),
    R = rng(seed),
    g = new THREE.InstancedBufferGeometry(),
    nv = (seg + 1) * 2,
    p = new Float32Array(n * nv * 3),
    of = new Float32Array(n * nv * 4),
    rk = new Float32Array(n * nv),
    ix = indexOf(n * nv, n * seg * 6);
  for (let i = 0, v = 0, q = 0; i < n; i++) {
    const x = (R() - 0.5) * size,
      z = (R() - 0.5) * size,
      turn = R() * 6.28,
      rnd = R(),
      r = R();
    for (let j = 0; j < seg; j++, q += 6) twoTriangles(ix, q, v + j * 2, v + j * 2 + 2);
    for (let j = 0; j < nv; j++, v++) {
      p[v * 3] = (j & 1) - 0.5;
      p[v * 3 + 1] = (j >> 1) / seg;
      of[v * 4] = x;
      of[v * 4 + 1] = z;
      of[v * 4 + 2] = turn;
      of[v * 4 + 3] = rnd;
      rk[v] = r;
    }
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('off', new THREE.BufferAttribute(of, 4));
  g.setAttribute('rank', new THREE.BufferAttribute(rk, 1));
  g.setIndex(new THREE.BufferAttribute(ix, 1));
  return g;
}
const cardMat = (u, tex, wide, tall, fade) => {
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...u, ...tex },
    vertexShader: `
attribute vec4 at, off; attribute float rank; uniform float uT, uFar; ${LEGS} varying vec3 vS; varying vec2 vQ, vHz; varying vec3 vK; ${SUN_V} ${LAND} ${HAZE_V}
void main(){ ${PLACE}
 float k = ${fade} * (1. - smoothstep(118., 128., length(w) + rank * 4.)); if (k <= .02) ${GONE} k *= 1. - smoothstep(.10, .45, rut(w)); if (k <= .02) ${GONE}
 vec4 F = texture2D(uF, w / ${AREA}. + .5); F.rgb = summer(F.rgb); float H = F.a * ${HI.toFixed(1)}; H *= 1. - .36 * uGreen * smoothstep(.1, .3, H); k *= smoothstep(.09, .17, H); if (k <= .02) ${GONE}
 float n3 = texture2D(uN, w * .071).g, row = floor(fract(off.w * 13.7) * 4.), t = position.y * (row < .5 ? 1. : row < 1.5 ? .73 : row < 2.5 ? .88 : .84), hs = (.05 + 1.05 * H) * (.70 + .55 * off.w) * (.76 + .5 * n3) * ${tall.toFixed(2)} * (1. - .2 * uSnow), W = ${wide.toFixed(2)} * (.8 + .5 * fract(off.w * 9.3));
 vec2 fc = normalize(cameraPosition.xz - w), dr = vec2(cos(off.z), sin(off.z)); dr *= sign(dot(dr, vec2(-fc.y, fc.x)) + 1e-5); dr = normalize(dr + vec2(-fc.y, fc.x) * .55); vec3 q = vec3(dr.x * position.x * W, t * hs, dr.y * position.x * W); ${WIND.replaceAll('off.z', 'off.w')}
 q.xz += wd * t * t * hs * .7; ${PRESS}
 vec3 wp = vec3(w.x, landY(w + dr * position.x * W) - .03, w.y) + q; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.);
 vQ = vec2(fract(off.w * 3.3) + (position.x + .5) * W * .5 * (fract(off.w * 17.) > .5 ? 1. : -1.), (row + .004 + t * .985) * .25); ${SNOWED} vK = vec3(k, t, sn * smoothstep(.1, .8, t));
 vS = grassLight(F.rgb * (.82 + .38 * fract(off.w * 5.1)) * (1. - .30 * uWet) * mix(.66, 1.12, t) * (1. + .22 * (ga.x - .45) * uWind.z * t), wp, sunAt(wp + vec3(0., .06, 0.)) * ga.y, mix(.34, 1., smoothstep(0., .75, t))) * (1. - .86 * roof); vHz = haze(wp - cameraPosition, uSunW, 1.); }`,
    fragmentShader: `varying vec3 vS, vK; varying vec2 vQ, vHz; uniform sampler2D tC; uniform vec3 uSunC, uSkyC; ${HAZE_F}
void main(){ vec2 g = texture2D(tC, vQ).rg; float a = g.y; a = clamp((a - .32) / max(fwidth(a), .08) + .5, 0., 1.) * vK.x * smoothstep(1., .84, vK.y); if (a < .08) discard; float lm = g.x / .22; vec3 c = vS * mix(lm, 1., .35); c = mix(c, vec3(dot(vS, vec3(.8))) * 1.5 + uSkyC * .10, vK.z * .8); gl_FragColor = vec4(c, 1.);${OUT} gl_FragColor.a = a; }`,
  });
  m.alphaToCoverage = true;
  return m;
};

// ---- everything else that grows: seed heads, sedge, reeds and flowers between the grass, and low shrubs
// order in the picture: sage, rabbitbrush, willow, rose, bunchgrass, sedge, reed, yarrow, dock, aster, clover. A cell stands for so many metres:
export const CELLS = [0.9, 0.9, 2.8, 1.1, 0.9, 1.0, 1.75, 0.74, 0.98, 0.62, 1.0];
const PLANT_F = `varying float vB; varying vec3 vS, vK; varying vec2 vQ, vHz; uniform sampler2D tP; uniform vec3 uSkyC; uniform float uGreen; ${NIGHT} ${HAZE_F}
void main(){ vec4 c = texture2D(tP, vQ); float a = clamp((c.a * 1.2 - .34) / max(fwidth(c.a), .34) + .5, 0., 1.) * vK.x; if (a < .08) discard; vec3 k = c.rgb * .62; k = mix(k, k * vec3(.62, .70, .80) + dot(k, vec3(.10)), clamp((k.r - k.g * 1.5) * 5., 0., 1.)); k = mix(k, vec3(.60, .92, .28) * max(k.g, k.r * .55), uGreen * .9);
 // what stands dry in autumn is in flower in June: white and yellow heads, red paintbrush, lupine blue
 if (vB > .5 && uGreen > .01) { vec3 f = vB < 1.5 ? vec3(.74, .73, .62) : vB < 2.5 ? vec3(.80, .47, .025) : vB < 3.5 ? mix(vec3(.26, .20, .05), vec3(.52, .095, .035), smoothstep(.42, .8, vK.y)) : vec3(.27, .20, .66); k = mix(k, f * clamp(.45 + 2.2 * dot(c.rgb, vec3(.33)), .5, 1.25), uGreen * (vB > 3.5 ? smoothstep(1., 1.25, c.b / max(c.g, .001)) : smoothstep(0., .05, vK.y - (vB < 2.5 ? .66 : .38)))); }
 k = nightly(k) * vS; k = mix(k, vS * .72, vK.z * smoothstep(.02, .2, dot(c.rgb, vec3(.4)))); gl_FragColor = vec4(k, 1.);${OUT} gl_FragColor.a = a; }`;
// the part of its cell that each plant fills (half the width, height): the empty rest is not worth drawing
const CELL_UV =
  'const vec2 FILL[11] = vec2[11](vec2(.40, .60), vec2(.37, .69), vec2(.46, .87), vec2(.40, .75), vec2(.45, .79), vec2(.50, .76), vec2(.29, 1.), vec2(.37, 1.), vec2(.26, .96), vec2(.37, .76), vec2(.50, .16)); vec2 cellAt(float id, vec2 e){ return vec2((mod(id, 4.) + clamp(e.x, .006, .994)) / 4., 1. - (floor(id / 4.) + 1. - clamp(e.y, .004, .994)) / 8.); }';
const forbMat = (u, tex) => {
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...u, ...tex },
    vertexShader: `
attribute vec4 at, off; attribute float rank; uniform float uT, uFar; ${LEGS} varying float vB; varying vec3 vS, vK; varying vec2 vQ, vHz; ${SUN_V} ${LAND} ${LAWNS} ${HAZE_V} ${CELL_UV}
void main(){ ${PLACE}
 float k = clamp((1.3 - rank - smoothstep(16., 40., dq) * 1.4) * 4., 0., 1.); if (k <= .02 || rut(w) > .1) ${GONE}
 vec4 F = texture2D(uF, w / ${AREA}. + .5); F.rgb = summer(F.rgb); float H = F.a * ${HI.toFixed(1)}, r = off.w, r2 = fract(r * 17.3), n3 = texture2D(uN, w * .071).g, n = texture2D(uN, w * .043 + .7).g; mat2x4 C = creekAt(w.y); float c = abs(w.x - C[0].x) - C[0].y, in1 = clamp(-(w.x - C[0].x) * C[1].x / C[0].y, -1., 1.);
 float kind = -1., s = 1.; if (c < .0) { if (c > -.5 && C[1].w < .3 && n > .54 && r < .7) kind = 6.; } else if (c < 1.7) { kind = r < .62 ? 5. : r < .66 && n > .54 ? 6. : -1.; if (in1 < -.3 && c < 1.2) kind = r < .44 ? 5. : -1.; } else if (c < 7.) kind = r < .16 ? 5. : r < .34 ? -1. : r < .37 ? 8. : r < .47 ? 9. : r < .60 ? 4. : -1.;
 else if (n > .52) kind = r < .34 ? 4. : r < .48 ? 7. : r < .505 ? 8. : r < .60 ? 9. : -1.; else kind = r < .18 ? 4. : r < .23 ? 7. : r > .994 ? 8. : -1.;
 float bloom = 0.; if (kind == 4. && fract(r * 71.) < .5) { kind = uGreen < .5 ? 4. : fract(r * 71.) < .035 ? 8. : fract(r * 71.) < .22 ? 7. : 9.; s = abs(uGreen * 2. - 1.); } // half of the bunchgrass makes way for flowers in June
 float lawn = lawnAt(w); if (lawn > .6 && c > 2.) kind = H < .034 ? -1. : r < .05 + .34 * cloverAt(w) ? 7. : r < .80 ? -1. : r < .93 ? 4. : 9.;
 if (kind < 0. || (H < .105 && lawn < .6 && (c > 2. || distance(w, vec2(${WALLOW.x.toFixed(1)}, ${WALLOW.z.toFixed(1)})) < 3.))) ${GONE} s *= kind < 4.5 ? .9 : kind < 5.5 ? 1. : kind < 6.5 ? 1.75 : kind < 7.5 ? .74 : kind < 8.5 ? .80 : kind < 9.5 ? .62 : .62; s *= (.72 + .5 * r2) * (1. - (kind == 8. ? .52 : .34) * uGreen); if (lawn > .6) s *= .29; if (kind > 6.5) bloom = kind < 7.5 ? (r2 < .5 ? 1. : 2.) : kind < 8.5 ? 3. : 4.;
 k *= kind == 6. ? smoothstep(1.1, 2.6, distance(cameraPosition.xz, w)) : smoothstep(.5, 1.2, distance(cameraPosition.xz, w)); // too close, a picture shows that it is one
 vec2 fill = FILL[int(kind + .5)]; float px = position.x * fill.x * 2., t = position.y * fill.y, hs = s; vec2 fc = normalize(cameraPosition.xz - w), dr = vec2(cos(off.z), sin(off.z)); dr *= sign(dot(dr, vec2(-fc.y, fc.x)) + 1e-5); dr = normalize(dr + vec2(-fc.y, fc.x) * .9); vec3 q = vec3(dr.x * px * s, t * s, dr.y * px * s); ${WIND.replaceAll('off.z', 'off.w')}
 q.xz += wd * t * t * hs * .42; ${PRESS}
 vec3 wp = vec3(w.x, landY(w) - .03, w.y) + q; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); vQ = cellAt(kind * 2. + step(.5, r2), vec2(px + .5, t)); ${SNOWED} vK = vec3(k, t, sn * smoothstep(.1, .7, t));
 vB = bloom; vS = grassLight(vec3(1.05) * (1. - .28 * uWet), wp, sunAt(wp + vec3(0., .06, 0.)) * ga.y, mix(.45, 1., smoothstep(0., .5, t))) * (1. - .86 * roof); vHz = haze(wp - cameraPosition, uSunW, 1.); }`,
    fragmentShader: PLANT_F,
  });
  m.alphaToCoverage = true;
  return m;
};
// shrubs have a list of their own: x, z, size, kind. Each is three upright pictures through one another
export function makeShrubs(list, u, tex) {
  const g = new THREE.InstancedBufferGeometry(),
    p = [],
    ix = [];
  for (let a = 0; a < 3; a++) for (let j = 0; j <= 2; j++) for (const e of [-0.5, 0.5]) p.push(e, j / 2, (a * Math.PI) / 3);
  for (let a = 0; a < 3; a++) for (let j = 0; j < 2; j++) ix.push(...[0, 1, 2, 1, 3, 2].map(v => v + a * 6 + j * 2));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  g.setAttribute('at', new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap(s => [s.x, s.z, s.s, s.kind])), 4));
  g.instanceCount = list.length;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: { ...u, ...tex },
    vertexShader: `
attribute vec4 at; uniform float uT; ${LEGS} varying float vB; varying vec3 vS, vK; varying vec2 vQ, vHz; ${SUN_V} ${LAND} ${HAZE_V} ${CELL_UV}
void main(){ vB = 0.; vec2 w = at.xy; float r = fract(at.x * 7.13 + at.y * 3.71), kind = at.w, s = at.z, dist = distance(w, cameraPosition.xz), px = position.x * FILL[int(kind + .5)].x * 2., t = position.y * FILL[int(kind + .5)].y, hs = s, n3 = texture2D(uN, w * .071).g; vec4 off = vec4(r); float a = position.z + r * 6.283; vec2 dr = vec2(cos(a), sin(a)), fc = (cameraPosition.xz - w) / max(dist, .01); float face = abs(dot(dr, vec2(-fc.y, fc.x)));
 vec3 q = vec3(dr.x * px * s, t * s, dr.y * px * s); ${WIND}
 q.xz += wd * t * t * min(hs, 1.4) * .22; ${PRESS.replace('.45 * g', '.25 * g')}
 vec3 wp = vec3(w.x, landY(w) - .05, w.y) + q; gl_Position = projectionMatrix * viewMatrix * vec4(wp, 1.); vQ = cellAt(kind * 2. + mod(floor(position.z * 1.2 + r * 9.), 2.), vec2(px + .5, t)); ${SNOWED} vK = vec3(smoothstep(.10, .42, face), t, sn * smoothstep(.1, .7, t));
 vec3 sd = normalize(vec3(q.x, s * .25, q.z)); float side = .62 + .5 * dot(sd, uSunW); vS = grassLight(vec3(1.) * (1. - .28 * uWet) * side, wp, texture2D(uMask, (w + uSunW.xz * (s * .55 + .3) - uSunW.xz / uSunW.y * .2) / ${MASK_SIZE.toFixed(1)} + .5).r * ga.y, mix(.5, 1., smoothstep(0., .5, t))); vHz = haze(wp - cameraPosition, uSunW, 1.); }`,
    fragmentShader: PLANT_F,
  });
  m.alphaToCoverage = true;
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 3.5;
  return o;
}

// ---- the ground: a grid whose columns follow the creek and the track, so that banks stay crisp and the open meadow stays cheap
export const ground = early(() => {
  const rows = [];
  for (let z = -215; z <= 215.01; z += Math.abs(z) < 82 ? 1 : Math.abs(z) < 118 ? 2 : 6) rows.push(z);
  // points across: wide apart at both ends, close together over the creek and the track
  const nc = 146,
    wide = Array.from({ length: 27 }, (_, i) => (i / 26) ** 1.5),
    n = rows.length * nc,
    P = new Float64Array(n * 3),
    dep = new Float32Array(n * 2),
    line = newLine();
  rows.forEach((z, j) => {
    const { c, road } = lineAt(z, line);
    let v = j * nc;
    const put = x => {
      const y = heightOn(line, x),
        // how deep under the creek; hollows elsewhere may lie lower than the water and are dry all the same
        d = waterLevel(x, z) - y;
      P[v * 3] = x;
      P[v * 3 + 1] = y;
      P[v * 3 + 2] = z;
      dep[v * 2] = clamp(Math.abs(x - c.x) < c.half + 1 ? d : Math.min(d, -0.3), -3, 3);
      dep[v * 2 + 1] = clamp((-(x - c.x) * c.bend) / c.half, 0, 1);
      v++;
    };
    for (let i = 0; i <= 26; i++) put(lerp(-215, c.x - 9.2, 1 - wide[26 - i]));
    for (let i = 1; i <= 44; i++) put(c.x - 9.2 + i * 0.418);
    for (let i = 1; i <= 38; i++) put(lerp(c.x + 9.2, road - 7.2, i / 38));
    for (let i = 1; i <= 11; i++) put(road - 7.2 + i * 1.31);
    for (let i = 1; i <= 26; i++) put(lerp(road + 7.2, 215, wide[i]));
  });
  // the grid lies in memory from north to south, in strips of ten rows: only the strips in view are drawn
  const strips = [],
    ix = indexOf(n, n * 6);
  let q = 0;
  for (let j = 0; j < rows.length - 1; j++) {
    if (j % 10 === 0) strips.push({ box: new THREE.Box3(), from: q, to: 0 });
    const s = strips[strips.length - 1],
      { min, max } = s.box;
    for (let a = j * nc; a < (j + 1) * nc - 1; a++) {
      const x = P[a * 3],
        z = P[a * 3 + 2];
      if (x * x + z * z > 222 * 222) continue;
      ix[q] = a;
      ix[q + 1] = ix[q + 4] = a + nc;
      ix[q + 2] = ix[q + 3] = a + 1;
      ix[q + 5] = a + nc + 1;
      q += 6;
      for (const k of [a, a + nc, a + 1, a + nc + 1]) {
        const o = k * 3;
        if (P[o] < min.x) min.x = P[o];
        if (P[o] > max.x) max.x = P[o];
        if (P[o + 1] < min.y) min.y = P[o + 1];
        if (P[o + 1] > max.y) max.y = P[o + 1];
        if (P[o + 2] < min.z) min.z = P[o + 2];
        if (P[o + 2] > max.z) max.z = P[o + 2];
      }
    }
    s.to = q;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('dep', new THREE.BufferAttribute(dep, 2)); // depth under the creek, and 1 on the cut bank at the outside of a bend
  g.setIndex(new THREE.BufferAttribute(ix.slice(0, q), 1));
  return { g, strips };
});
function groundMesh(T, u) {
  const { g, strips } = ground();
  const v = {};
  for (const [k, t] of Object.entries({ tG: 'grass', tGn: 'grassN', tT: 'trail', tTn: 'trailN', tP: 'pebble', tPn: 'pebbleN', tM: 'mud', tMn: 'mudN' }))
    v[k] = { value: T[t] };
  const m = new THREE.ShaderMaterial({
    uniforms: { ...u, ...v, uBed: { value: BEDS.map(b => new THREE.Vector3(b.x, b.z, b.r)) } },
    vertexShader: `attribute vec2 dep; varying vec3 vW; varying vec2 vHz; varying float vDep, vCut; uniform vec3 uSunW; ${HAZE_V} void main(){ vW = position; vDep = dep.x; vCut = dep.y; vHz = haze(vW - cameraPosition, uSunW, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec3 vW; varying vec2 vHz; varying float vDep, vCut; uniform sampler2D tG, tGn, tT, tTn, tP, tPn, tM, tMn, uIn; uniform float uFar; uniform vec3 uBed[${BEDS.length}]; ${AIR} ${LAWNS} ${MAPS} ${LAND} ${RIPPLE} ${HAZE_F}
vec3 up(vec3 t){ t = t * 2. - 1.; return normalize(vec3(t.x, 1.1, -t.y)); }
void main(){ vec2 q = vW.xz, dx = dFdx(q), dy = dFdy(q); vec3 v = vW - cameraPosition; float dist = length(v); v /= dist; float hz = smoothstep(13. / uFar, 48. / uFar, dist), hu = hush(q), sh = texture2D(uMask, (q - uSunW.xz / uSunW.y * vW.y) / ${MASK_SIZE.toFixed(1)} + .5, .8).r * airAt(q).y; vec4 F = texture2D(uF, q / ${AREA}. + .5); F.rgb = summer(F.rgb); vec4 I = max(abs(q.x), abs(q.y)) < ${(INNER / 2 - 0.5).toFixed(1)} ? textureGrad(uIn, q / ${INNER.toFixed(1)} + .5, dx / ${INNER.toFixed(1)}, dy / ${INNER.toFixed(1)}) : vec4(0.);
 vec3 c = (uShX * vec4(vW, 1.)).xyz; float kb = inbox(c); if (kb * uShK > 0.) { c.z -= .0009; vec2 x = vec2(.0011, .0022), y = vec2(-.0009, .0017); sh *= mix(1., .2 * (step(c.z, unp(texture2D(uShM, c.xy))) + step(c.z, unp(texture2D(uShM, c.xy + x))) + step(c.z, unp(texture2D(uShM, c.xy - x))) + step(c.z, unp(texture2D(uShM, c.xy + y))) + step(c.z, unp(texture2D(uShM, c.xy - y)))), kb * uShK); } if (kb < 1.) sh *= mix(drag(q), 1., kb);
 float R = max(rut(q), I.r), n1 = texture2D(uN, q * .23).g, n2 = texture2D(uN, q * .9 + .3).g, bed = smoothstep(mix(-.15, -.05, vCut), mix(-.01, .02, vCut), vDep + (n1 - .5) * mix(.16, .06, vCut)), H = F.a * ${HI.toFixed(1)};
 vec3 far = F.rgb * (.86 + .28 * n1) * mix(.92, 1.04, texture2D(uN, q * .6).b) * (1. - .28 * uWet), lit; float s0 = uSnow * smoothstep(.0, .25, uSnow * 1.5 - .62 + (n1 - .5) * .9 + (n2 - .5) * .5) * smoothstep(.015, -.03, vDep);
 if (hz < 1. || bed > 0. || R > .01) { mat2 M = mat2(.8, .6, -.6, .8); vec2 q2 = M * q; float k = smoothstep(.42, .58, texture2D(uN, q * .11).r), stand = smoothstep(.05, .30, H * (1. - R)); vec3 al, n; float ao = mix(mix(1., .48, stand), 1., hz) * hu, wet = uWet * .85;
  float nest = 0., lie = 0.; for (int i = 0; i < ${BEDS.length}; i++) { vec2 e = q - uBed[i].xy; float l = length(vec2(e.x + e.y * .5, e.y * 1.25)) / uBed[i].z; if (l < 1.3) { nest = max(nest, 1. - smoothstep(.85, 1.15, l + (n1 - .5) * .3)); float w = atan(e.y, e.x) * .3183 + n2 * .5, m = log2(1. + dist * .5); vec2 o = vec2(w * 3., (l + n1 * .7) * 2.6); lie = .5 * textureLod(uN, o, m).g + .5 * textureLod(uN, o * vec2(3., 3.4) + .3, m).b; } } // straw pressed flat, lying in a round
  float turf = max(lawnAt(q + (n1 - .5) * 1.2) * smoothstep(.04, .07, H) * (1. - max(R, I.g)), nest); // a lawn is dense down to the ground
  vec3 g = vec3(.332); al = vec3(.2); n = vec3(0., 1., 0.); if (bed < .999) { g = n = vec3(0.); if (k < .99) { g += (1. - k) * textureGrad(tG, q * .42, dx * .42, dy * .42).rgb; n += (1. - k) * textureGrad(tGn, q * .42, dx * .42, dy * .42).xyz; } if (k > .01) { g += k * textureGrad(tG, q2 * .31 + .37, M * dx * .31, M * dy * .31).rgb; n += k * textureGrad(tGn, q2 * .31 + .37, M * dx * .31, M * dy * .31).xyz; } al = mix(vec3(dot(g, vec3(.3, .6, .1))) / .332, g / vec3(.43, .309, .206), .5) * mix(F.rgb, vec3(.27, .205, .13), .5 - .42 * turf) * (.74 + .26 * turf); n = up(n); al *= mix(1., clamp(.96 + 1.9 * (lie - .5), .45, 1.5), nest);
   // clover: small round leaves close to the ground and, in June, white heads the size of a fingertip
   float clo = nest > 0. ? 0. : turf * cloverAt(q); if (clo > .01 && uGreen > .01) { vec2 o = q * 13., i = floor(o), h = fract(sin(vec2(dot(i, vec2(12.99, 78.23)), dot(i, vec2(39.35, 11.14)))) * 43758.5); float px = fwidth(o.x) + fwidth(o.y), l = length(o - i - .3 - .4 * h); al = mix(al, vec3(.62, .60, .53), clo * uGreen * step(.70, fract(h.x * 17.)) * (1. - smoothstep(.13 - px * .3, .15 + px * .3, l)) * smoothstep(.55, .15, px)); } }
  // needles under spruces, a scatter of gold under aspens
  float lum = dot(g, vec3(.3, .6, .1)) / .332; vec3 fallen = mix(vec3(.135, .085, .048), vec3(.42, .27, .055) * (.55 + .9 * n2), I.b * smoothstep(.40, .62, n2 * .6 + texture2D(uN, q * 2.3).g * .5)); al = mix(al, fallen * lum, I.g * .85); ao = mix(ao, hu, I.g * .4);
  // the track is gravel; a path trodden by hooves is finer earth, so the same picture lies there smaller and flatter
  if (R > .01) { float path = step(rut(q), I.r), S = mix(.55, 1.45, path); vec3 e = textureGrad(tT, q * S, dx * S, dy * S).rgb; e = mix(e, vec3(dot(e, vec3(.3, .6, .1))) * vec3(1.04, .98, .84), path * .8) * mix(1., .82, path); al = mix(al, e * mix(vec3(1.06, .94, .80), vec3(.86, .77, .66), I.r), R * mix(1. - .55 * hz, 1., I.r)); n = mix(n, normalize(up(textureGrad(tTn, q * S, dx * S, dy * S).xyz) * vec3(1. - .5 * path, 1., 1. - .5 * path)), R); ao = mix(ao, hu * .95, R); }
  // the cut bank is bare dark earth with roots of grass hanging over it
  float cut = vCut * smoothstep(-.34, -.22, vDep) * (1. - bed) * step(vDep, .1); al = mix(al, vec3(.105, .074, .046) * (.55 + .9 * n2) * lum, cut * .85); ao *= 1. - .35 * cut;
  float mud = clamp(I.a + bed * smoothstep(.60, .72, n1 * .6 + texture2D(uN, q * .031).r * .5) * .8, 0., 1.); vec2 b = q; float path = 0.; vec3 net = vec3(1.);
  if (vDep > 0.) { mat2x4 C = creekAt(q.y); vec4 f = flow(q, C, 1.); float cs = max(-v.y, .06), sn = sqrt(1. - cs * cs), st = sn / 1.33, ct = sqrt(1. - st * st); b = q - v.xz / cs * vDep + (sn > .01 ? v.xz / sn : vec2(0.)) * vDep * st / ct + (f.rg - .5) * vDep * mix(.13, .42, C[1].w); path = vDep / ct + vDep; net = vec3(1. + (flow(b, C, 1.35).a * 2.1 - .70) * smoothstep(.02, .18, vDep) * exp(-vDep * 1.1)); }
  if (bed > 0.) { vec3 st = textureGrad(tP, b * .82, dx * .82, dy * .82).rgb, big = textureGrad(tP, (M * b) * .40 + .4, M * dx * .40, M * dy * .40).rgb; st = mix(st, big, smoothstep(.46, .60, texture2D(uN, b * .07).g)) * vec3(1.12, 1.08, .98); st = mix(st, st * vec3(.74, .68, .42), smoothstep(.08, .5, vDep) * .8); al = mix(al, st, bed); n = mix(n, up(textureGrad(tPn, b * .82, dx * .82, dy * .82).xyz), bed); ao = mix(ao, hu, bed); wet = max(wet, smoothstep(-.09, -.015, vDep + (n2 - .5) * .05)); }
  if (mud > .01) { al = mix(al, textureGrad(tM, b * .45, dx * .45, dy * .45).rgb * vec3(.95, .82, .66), mud); n = mix(n, up(textureGrad(tMn, b * .45, dx * .45, dy * .45).xyz), mud); wet = max(wet, mud * .82); ao = mix(ao, hu, mud); }
  al *= 1. - .52 * wet; vec3 dirt = mix(al, vec3(.80, .84, .90), s0); n = normalize(mix(n, vec3(0., 1., 0.), s0 * .7)); ao = mix(ao, min(1., ao * 1.3), s0);
  float soft = max(R, max(bed, mud)); vec3 bare = dirt * .3183 * (uSunC * sh * max(0., dot(n, uSunW)) * 1.7 * net + uSkyC * ao); vec3 near = mix(grassLight(mix(al, far, hz), vW, sh, ao), bare, max(max(.55 * (1. - hz) * (1. - .75 * turf), soft), s0));
  if (path > 0.) { vec3 T1 = exp(-path * vec3(.74, .38, .52)); near = near * T1 + (1. - T1) * vec3(.048, .062, .043) * (uSkyC * .55 + uSunC * sh * .12); } if (wet > .02 && vDep < .04) { float fr = .02 + .5 * pow(1. - max(dot(n, -v), 0.), 5.); near += wet * (1. - s0) * smoothstep(.04, .0, vDep) * ((uSkyC * vec3(.13, .115, .085)) * fr + uSunC * sh * .12 * pow(max(dot(reflect(v, n), uSunW), 0.), 60.)); }
  lit = near;
 } else lit = mix(grassLight(far, vW, sh, hu), vec3(.80, .84, .90) * .3183 * (uSunC * sh * uSunW.y * 1.7 + uSkyC * hu), s0 * .85);
 gl_FragColor = vec4(lit, 1.);${OUT}
}`,
  });
  const o = new THREE.Mesh(g, m);
  o.renderOrder = 5;
  o.frustumCulled = false;
  o.userData.cull = fr => {
    let a = -1,
      b = 0;
    for (const s of strips)
      if (s.to > s.from && fr.intersectsBox(s.box)) {
        if (a < 0) a = s.from;
        b = s.to;
      }
    g.setDrawRange(Math.max(a, 0), Math.max(b - Math.max(a, 0), 0));
  };
  return o;
}

// ---- how much there is to eat, square by square. What is eaten shows, and grows back slowly
export const grazing = early(() => richMap(GRID, SPAN / GRID));
function makeFood(repaint) {
  const cell = SPAN / GRID,
    rich = grazing(),
    gone = new Float32Array(GRID * GRID),
    d = new Uint8Array(GRID * GRID * 4);
  for (let k = 0; k < GRID * GRID; k++) d[k * 4 + 1] = rich[k] * 255;
  const t = new THREE.DataTexture(d, GRID, GRID);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  let some = false,
    clock = 0,
    row = 0;
  const at = (A, x, z) => {
    const u = clamp((x + SPAN / 2) / cell - 0.5, 0, GRID - 1.01),
      v = clamp((z + SPAN / 2) / cell - 0.5, 0, GRID - 1.01),
      i = Math.floor(u),
      j = Math.floor(v),
      a = u - i,
      b = v - j,
      k = i + j * GRID;
    return (A[k] * (1 - a) + A[k + 1] * a) * (1 - b) + (A[k + GRID] * (1 - a) + A[k + GRID + 1] * a) * b;
  };
  return {
    tex: t,
    forage: (x, z) => (Math.abs(x) > SPAN / 2 - 1 || Math.abs(z) > SPAN / 2 - 1 ? 0.2 : at(rich, x, z) * (1 - at(gone, x, z))),
    eat(x, z, k = 0.09) {
      const i0 = Math.floor((x - 1.2 + SPAN / 2) / cell),
        j0 = Math.floor((z - 1.2 + SPAN / 2) / cell),
        n = Math.ceil(2.4 / cell) + 1;
      for (let j = j0; j < j0 + n; j++)
        for (let i = i0; i < i0 + n; i++) {
          if (i < 0 || j < 0 || i >= GRID || j >= GRID) continue;
          const e = Math.hypot((i + 0.5) * cell - SPAN / 2 - x, (j + 0.5) * cell - SPAN / 2 - z),
            q = i + j * GRID;
          gone[q] = Math.min(1, gone[q] + k * 1.15 * clamp(1.2 - e, 0, 1));
          d[q * 4] = gone[q] * 255;
        }
      some = true;
      t.needsUpdate = true;
      repaint(x - 2.2, z - 2.2, 4.4, 4.4);
    },
    // a strip of the meadow at a time: a bare patch needs about a quarter of an hour
    grow(dt) {
      if (!some || (clock += dt) < 1) return;
      const n = 8,
        by = (clock * (GRID / n)) / 900;
      clock = 0;
      let any = false;
      for (let q = row * GRID; q < (row + n) * GRID; q++)
        if (gone[q] > 0) {
          gone[q] = Math.max(0, gone[q] - by);
          d[q * 4] = gone[q] * 255;
          any = true;
        }
      if (any) {
        t.needsUpdate = true;
        repaint(-SPAN / 2, row * cell - SPAN / 2 - 1, SPAN, n * cell + 2);
      }
      row = (row + n) % GRID;
    },
  };
}

export function makeMeadow(renderer, q, T, u) {
  const k = Math.hypot(SUN.x, SUN.z) / SUN.y,
    paintU = {
      uN: { value: noise },
      uIn: { value: null },
      uEat: { value: null },
      uCk: { value: creekMap },
      uH: { value: null },
      uBed: { value: BEDS.map(b => new THREE.Vector3(b.x, b.z, b.r)) },
      uLawn: { value: MEADOWS.map(b => new THREE.Vector3(b.x, b.z, b.r)) },
    },
    field = target(1024),
    brush = quad(paintU, FIELD);
  paintU.uIn.value = innerMap(renderer);
  const px = 1024 / AREA,
    food = makeFood((x, z, w, h) =>
      paint(renderer, field, brush, [Math.floor((x + AREA / 2) * px), Math.floor((z + AREA / 2) * px), Math.ceil(w * px) + 1, Math.ceil(h * px) + 1]),
    );
  paintU.uEat.value = food.tex;
  paint(renderer, field, brush);
  Object.assign(u, uniforms, {
    uF: { value: field.texture },
    uIn: paintU.uIn,
    uH: { value: heightMap() },
    uCk: { value: creekMap },
    uT: { value: 0 },
    uE: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 1, 0)) },
    uLeg: { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 0, 0, 0)) },
    uMouth: { value: new THREE.Vector4(0, 0, 1, 0) },
    uCar: { value: [new THREE.Vector4(0, 0, 0, 1), new THREE.Vector4(1, 2, 0, 0)] },
    uSh: { value: new THREE.Vector2(-SUN.x, -SUN.z).normalize().multiplyScalar(1.5 * k) },
    uFar: { value: 1 },
    uWide: { value: q.wide },
    uRip: { value: ripples() },
    uFlow: { value: 0 },
  });
  const tex = { tC: { value: pack(renderer, T.card, T.cardA, 8, true) } },
    plant = { tP: { value: T.plants } },
    bm = [bladeMat(u, true), bladeMat(u)],
    out = [groundMesh(T, u)];
  const near = 'clamp((1.25 - rank - smoothstep(20., 46., dq) * 1.3) * 4., 0., 1.) * smoothstep(2.4 + rank * 2.5, 4.2 + rank * 3., dist)',
    // seen from high above, a standing picture of grass is only a dark line: there the ground shows instead
    far = 'clamp((smoothstep(12., 34., dist) * 1.25 - rank) * 4., 0., 1.) * (1. - smoothstep(.26, .46, cameraPosition.y / dist))';
  const sets = []; // {size, cells within reach, meshes by level}
  sets.push({
    size: SZ,
    reach: 36,
    scale: 1,
    lv: bladeGeos(q.blades).map((g, i) => ({ far: LEVELS[i].far, o: patchMesh(g, bm[Math.min(i, 1)], 1 + i * 0.1, LEVELS[i].cap) })),
  });
  sets.push({ size: 4, reach: 47, scale: 1, min: 2, lv: [{ far: 47, o: patchMesh(cardGeo(4, q.cards, 2, 5), cardMat(u, tex, 0.95, 1, near), 2, 480) }] });
  sets.push({
    size: 10,
    reach: 215,
    min: 11,
    lv: [
      { far: 70, o: patchMesh(cardGeo(10, q.far, 2, 9), cardMat(u, tex, 2.3, 1.12, far), 3, 260) },
      { far: 215, o: patchMesh(cardGeo(10, q.far, 1, 9), cardMat(u, tex, 2.3, 1.12, far), 3.1, 520) },
    ],
  });
  sets.push({ size: 5, reach: 42, scale: 1, lv: [{ far: 42, o: patchMesh(cardGeo(5, 3.4, 1, 21), forbMat(u, plant), 2.5, 330) }] });
  for (const s of sets) {
    s.n = Math.ceil(130 / s.size);
    const y = (s.y = new Float32Array((2 * s.n) ** 2)),
      edge = (130 + s.size * 0.71) ** 2,
      line = newLine();
    for (let j = -s.n, k = 0; j < s.n; j++) {
      const z = (j + 0.5) * s.size;
      lineAt(z, line);
      for (let i = -s.n; i < s.n; i++, k++) {
        const x = (i + 0.5) * s.size;
        y[k] = x * x + z * z > edge ? NaN : heightOn(line, x);
      }
    }
    for (const l of s.lv) out.push(l.o);
  }
  const fr = new THREE.Frustum(),
    pm = new THREE.Matrix4(),
    hit = Array.from({ length: 2000 }, () => ({ d: 0, x: 0, z: 0, h: 0 })),
    byD = (a, b) => a.d - b.d;
  const cull = cam => {
    fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    out[0].userData.cull(fr);
    const P = fr.planes,
      cx = cam.position.x,
      cz = cam.position.z,
      fk = 1 / u.uFar.value;
    for (const s of sets) {
      const S = s.size,
        hd = S * 0.71,
        reach = s.scale ? s.reach * fk : s.reach,
        i0 = Math.max(-s.n, Math.floor((cx - reach) / S)),
        i1 = Math.min(s.n - 1, Math.floor((cx + reach) / S)),
        j0 = Math.max(-s.n, Math.floor((cz - reach) / S)),
        j1 = Math.min(s.n - 1, Math.floor((cz + reach) / S)),
        R = hd + 1;
      let n = 0;
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const y = s.y[(j + s.n) * 2 * s.n + i + s.n];
          if (y !== y) continue;
          const x = (i + 0.5) * S,
            z = (j + 0.5) * S,
            d = Math.hypot(x - cx, z - cz);
          if (d - hd > reach || d + hd < (s.min || 0)) continue;
          let ok = true;
          for (let k = 0; k < 5; k++) {
            const p = P[k];
            if (p.normal.x * x + p.normal.y * (y + 0.4) + p.normal.z * z + p.constant < -R) {
              ok = false;
              break;
            }
          }
          if (!ok || n >= hit.length) continue;
          const h = hit[n++];
          h.d = d;
          h.x = x;
          h.z = z;
          h.h = ((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 3) & 3;
        }
      const list = hit.slice(0, n).sort(byD);
      let c = 0;
      for (const l of s.lv) {
        const a = l.o.geometry.attributes.at,
          A = a.array,
          cap = A.length / 4;
        let m = 0;
        for (; c < n; c++) {
          const h = list[c];
          if (h.d - hd > l.far * (s.scale ? fk : 1) && l !== s.lv[s.lv.length - 1]) break;
          if (m < cap) {
            A[m * 4] = h.x;
            A[m * 4 + 1] = h.z;
            A[m * 4 + 2] = h.h === 0 ? 1 : h.h === 1 ? -1 : 0;
            A[m * 4 + 3] = h.h === 2 ? 1 : h.h === 3 ? -1 : 0;
            m++;
          }
        }
        l.o.geometry.instanceCount = m;
        l.o.visible = m > 0;
        a.clearUpdateRanges();
        a.addUpdateRange(0, m * 4);
        a.needsUpdate = true;
      }
    }
  };
  return { objects: out, cull, sets, food, plant };
}
