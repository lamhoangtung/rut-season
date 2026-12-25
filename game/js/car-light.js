// What cars do to the light around them: the shade under them, the long shadow where the sharp shadow map does not reach, the pool of
// light in front of them at night, and the glare of their lamps. One draw call each for all cars together. No real lights are added.
import * as THREE from 'three';
import { PARS, SUN, uniforms } from './light.js';
import { clamp, ss } from './elk-math.js';
const NX = 7,
  NZ = 19,
  CARS = 5,
  WIDE = 2.1, // metres: how far the soft shade reaches from the car
  SEEN = 260, // metres from the eye: further away nobody misses it
  GLARE = CARS * 6;

// ---- A cloth laid over the ground around cars. Whatever the sky does, a car keeps light from the ground: hardly any gets under it,
// none to where a tyre stands, and beside it part of the sky is hidden. On top of that comes the shadow the sun throws.
let stuff = null; // one material for all of them
const cover = () =>
  (stuff ??= new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    uniforms,
    vertexShader: `attribute vec2 at; attribute vec4 car, axle; attribute vec3 how; varying vec2 vA; varying vec4 vC, vX; varying vec3 vH, vW; varying float vF; uniform float uHaze;
      void main(){ vA = at; vC = car; vH = how; vX = axle; vW = position; vF = exp(-pow(length(cameraPosition - position) * uHaze, 1.4)); gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
    fragmentShader: `varying vec2 vA; varying vec4 vC, vX; varying vec3 vH, vW; varying float vF; uniform vec3 uSunK, uSkyK; ${PARS}
      float box(vec2 p, vec2 b){ vec2 q = abs(p) - b; return length(max(q, 0.)) + min(max(q.x, q.y), 0.); }
      void main(){
        // the shadow of something shaped like a car: wide at the foot, narrower and shorter towards the roof
        float s = 0.; for (int i = 1; i < 6; i++) { float t = float(i) * .2; s = max(s, smoothstep(.10 + .35 * t, -.12, box(vA - vH.xy * t, vec2(vC.x * (1. - .22 * t), vC.y * (1. - .42 * t * t)) - .1))); }
        // share of the light here that comes from the whole sky and not straight from the sun
        float open = treeShade(vW), sun = dot(uSunK, vec3(.25)) * open * (1. - s), soft = dot(uSkyK, vec3(.09)); soft /= soft + sun + 1e-4;
        float d = box(vA, vC.xy - .10), h = 1.5, under = d < 0. ? 1. - .48 * exp(d * 3.4) : .52 * h * h / (h * h + d * d * 5.) * smoothstep(${WIDE.toFixed(1)}, .5, d) * mix(mix(.35, 1., soft), 1., exp(-d * 6.));
        under *= .95;
        vec2 q = vec2(abs(vA.x) - vX.x, min(abs(vA.y - vX.y), abs(vA.y - vX.z))); under = 1. - (1. - under) * (1. - .85 * smoothstep(.20, -.03, box(q, vec2(vX.w, .07))));
        under = 1. - (1. - under) * (1. - s * .42 * vC.z * open);
        vec3 lit = vec3(0.);
        if (vH.z > .01) { float z = vA.y - vC.y; if (z > 0.) { float w = .42 + z * .20, a = exp(-pow((vA.x - vC.x * .68) / w, 2.)) + exp(-pow((vA.x + vC.x * .68) / w, 2.)); lit = vec3(1., .84, .62) * a * vH.z * .42 * smoothstep(.2, 3.4, z) * exp(-z * .15) * (.75 + .5 * texture2D(uN, vW.xz * .35).b); } }
        gl_FragColor = vec4(lit, under * vC.w * vF);
      }`,
  }));
const flat = Math.hypot(SUN.x, SUN.z) || 1;
// room for n cars. lay(c, sun, night, seen) puts the next one down: how much of the sun's shadow is drawn here, how strong its lamps are,
// how much of all this is seen from so far away
export function makeCloth(n, height) {
  const N = NX * NZ * n,
    pos = new Float32Array(N * 3),
    at = new Float32Array(N * 2), // the same place seen from the car
    car = new Float32Array(N * 4), // half width, half length, sun, seen
    axle = new Float32Array(N * 4), // where the tyres stand: to the side, front, rear, half their width
    how = new Float32Array(N * 3), // where the shadow of the roof falls seen from the car, strength of the lamps
    ix = [],
    g = new THREE.BufferGeometry();
  for (let c = 0; c < n; c++)
    for (let j = 0; j < NZ - 1; j++)
      for (let i = 0; i < NX - 1; i++) {
        const a = c * NX * NZ + j * NX + i;
        ix.push(a, a + NX, a + 1, a + 1, a + NX, a + NX + 1);
      }
  const all = { position: [pos, 3], at: [at, 2], car: [car, 4], axle: [axle, 4], how: [how, 3] };
  for (const [k, [a, s]] of Object.entries(all))
    g.setAttribute(k, new THREE.BufferAttribute(a, s).setUsage(n > 1 ? THREE.DynamicDrawUsage : THREE.StaticDrawUsage));
  g.setIndex(ix);
  g.setDrawRange(0, 0);
  const cloth = new THREE.Mesh(g, cover());
  cloth.frustumCulled = false;
  cloth.renderOrder = 1;
  let m = 0;
  cloth.userData.lay = (c, sun = 0, night = 0, seen = 1) => {
    if (m >= n) return;
    const p = c.group.position,
      co = Math.cos(c.yaw),
      s = Math.sin(c.yaw),
      hx = c.half.x,
      hz = c.half.z,
      [F, R] = c.meta.axles,
      long = ((c.meta.height || 1.7) * flat) / Math.max(SUN.y, 0.12),
      sx = (-SUN.x / flat) * long,
      sz = (-SUN.z / flat) * long,
      lx = sx * co - sz * s,
      lz = sx * s + sz * co,
      x0 = -hx - WIDE + (sun > 0 ? Math.min(0, lx) : 0) - night * 2,
      x1 = hx + WIDE + (sun > 0 ? Math.max(0, lx) : 0) + night * 2,
      z0 = -hz - WIDE + (sun > 0 ? Math.min(0, lz) : 0),
      z1 = hz + WIDE + Math.max(night * 25, sun > 0 ? Math.max(0, lz) : 0);
    // lines across and along: close together under the car, where the cloth is lifted between the wheels to cover the grass that stands there
    const k0 = F.x - 0.14,
      xs = [x0, -k0, 0.12 - k0, 0, k0 - 0.12, k0, x1],
      zs = [];
    for (let j = 0; j < 4; j++) zs.push(z0 + ((0.3 - hz - z0) * j) / 4);
    zs.push(0.3 - hz, 0.55 - hz, 0, hz - 0.55, hz - 0.3);
    for (let j = 1; j <= 10; j++) zs.push(hz - 0.3 + ((z1 - hz + 0.3) * j) / 10);
    for (let j = 0; j < NZ; j++)
      for (let i = 0; i < NX; i++) {
        const k = m * NX * NZ + j * NX + i,
          x = xs[i],
          z = zs[j],
          X = p.x + x * co + z * s,
          Z = p.z - x * s + z * co;
        pos[k * 3] = X;
        // far out, where the ground is drawn in wide steps, it lies a little higher
        pos[k * 3 + 1] = height(X, Z) + (i > 1 && i < 5 && j > 4 && j < 8 ? 0.13 : Math.abs(Z) > 114 ? 0.05 : 0.014);
        pos[k * 3 + 2] = Z;
        at[k * 2] = x;
        at[k * 2 + 1] = z;
        car.set([hx, hz, sun, seen], k * 4);
        axle.set([F.x, F.z, R.z, 0.1], k * 4);
        how.set([lx, lz, night], k * 3);
      }
    m++;
  };
  // all of them are down: hands them to the graphics chip and starts again
  cloth.userData.done = () => {
    g.setDrawRange(0, m * (NX - 1) * (NZ - 1) * 6);
    cloth.visible = m > 0;
    if (m) for (const k of Object.keys(all)) g.attributes[k].needsUpdate = true;
    m = 0;
  };
  return cloth;
}

export function makeCarLight(G) {
  const cloth = makeCloth(CARS, G.height),
    { lay, done } = cloth.userData;
  G.scene.add(cloth);

  // ---- glare: small discs that face the eye, and beams that hang in haze, rain and snow
  const q = new THREE.InstancedBufferGeometry(),
    A = new Float32Array(GLARE * 4), // place, size
    B = new Float32Array(GLARE * 4), // way it shines, length of the beam (0 = a disc)
    C = new Float32Array(GLARE * 4); // colour, strength
  q.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  q.setIndex([0, 1, 2, 0, 2, 3]);
  for (const [n, a] of [
    ['pa', A],
    ['pb', B],
    ['pc', C],
  ])
    q.setAttribute(n, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
  q.instanceCount = 0;
  const glare = new THREE.Mesh(
    q,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
      uniforms,
      vertexShader: `attribute vec4 pa, pb, pc; varying vec2 vQ; varying vec4 vC; varying float vL; uniform float uHaze;
        void main(){ vec3 e = cameraPosition - pa.xyz; float far = length(e); e /= far; float f = dot(e, pb.xyz); vQ = position.xy; vC = pc; vL = pb.w; vec3 p;
          if (pb.w > 0.) { float t = position.y * .5 + .5; vec3 s = normalize(cross(pb.xyz, e)); p = pa.xyz + pb.xyz * pb.w * t + s * position.x * mix(pa.w, pa.w + pb.w * .17, t); vC.a *= 1. - .55 * abs(f); }
          else { vC.a *= smoothstep(.02, .75, f); vec3 s = normalize(cross(vec3(0., 1., 0.), e)), u = cross(e, s); float r = pa.w * (1. + far * .018); p = pa.xyz + e * .10 + (s * position.x + u * position.y) * r; }
          vC.a *= exp(-far * uHaze * .7); gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); if (vC.a < .004) gl_Position = vec4(2., 2., 2., 1.); }`,
      fragmentShader: `varying vec2 vQ; varying vec4 vC; varying float vL;
        void main(){ float a; if (vL > 0.) { float t = vQ.y * .5 + .5; a = pow(max(0., 1. - abs(vQ.x)), 1.6) * smoothstep(0., .05, t) * pow(1. - t, 1.7) * .34; } else { float r = length(vQ); if (r > 1.) discard; a = .85 * exp(-r * r * 26.) + .20 * pow(1. - r, 3.); } gl_FragColor = vec4(vC.rgb * a * vC.a, 1.); }`,
    }),
  );
  glare.frustumCulled = false;
  glare.renderOrder = 10;
  G.scene.add(glare);
  const P = new THREE.Vector3();
  let n = 0;
  const lamp = (c, x, y, z, size, len, r, gg, b, k) => {
    if (n >= GLARE || k < 0.01) return;
    c.world(x, y, z, P);
    const i = n++ * 4,
      way = z > 0 ? 1 : -1,
      dip = z > 0 ? -0.05 : 0;
    A[i] = P.x;
    A[i + 1] = P.y;
    A[i + 2] = P.z;
    A[i + 3] = size;
    B[i] = Math.sin(c.yaw) * way;
    B[i + 1] = dip;
    B[i + 2] = Math.cos(c.yaw) * way;
    B[i + 3] = len;
    C[i] = r;
    C[i + 1] = gg;
    C[i + 2] = b;
    C[i + 3] = k;
  };
  const L = { cloth, glare, wind: uniforms.uWind?.value };
  L.update = (cars, dark) => {
    n = 0;
    if (G.car?.shade) G.car.shade.visible = false; // from now on it is one of many
    const box = G.Q?.box ?? 20,
      now = G.world?.now || {},
      murk = clamp((now.fog || 0) * 0.9 + (now.rain || 0) * 0.6 + (now.snow || 0) * 0.5, 0, 1),
      cloud = 1 - ss(0.55, 0.95, now.cloud || 0),
      day = 1 - dark;
    for (const c of cars) {
      if (c.eye > SEEN || !c.meta) continue;
      const hz = c.half.z,
        beam = c.beam || 0,
        // the sharp shadow map takes over near the player
        sun = day * cloud * ss(box * 0.62, box * 0.9, c.far);
      lay(c, sun, beam * ss(0.1, 0.7, dark), 1 - ss(SEEN * 0.75, SEEN, c.eye));
      // lamps
      const F = c.meta.lamps?.front || [0.65, 0.8, hz],
        R = c.meta.lamps?.rear || [0.8, 0.9, -hz],
        dim = 0.35 + 0.65 * dark;
      for (const q of [1, -1]) {
        if (c.look.gone?.(q > 0 ? 40 : c.kind === 'pickup' ? 41 : 52)) continue;
        lamp(c, q * F[0], F[1], F[2], 0.34, 0, 1, 0.86, 0.66, beam * dim);
        lamp(c, q * F[0], F[1], F[2], 0.08, 15, 1, 0.88, 0.7, beam * Math.max(dark * 0.28, murk * 0.55));
      }
      const red = (beam ? 0.35 * dim : 0) + (c.braking ? 0.9 * dim : 0);
      for (const q of [1, -1]) if (!c.look.gone?.(q > 0 ? 42 : 54)) lamp(c, q * R[0], R[1], R[2], 0.24, 0, 1, 0.06, 0.02, red);
    }
    done();
    q.instanceCount = n;
    glare.visible = n > 0;
    if (n) for (const k of ['pa', 'pb', 'pc']) q.attributes[k].needsUpdate = true;
  };
  return L;
}
