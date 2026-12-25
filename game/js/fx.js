// Everything small that flies or falls, and the marks it leaves: turf, dust, breath, hair, glass, blood, water, mud, snow,
// droppings, hoof prints. Three batches at most: what is in the air, what lies flat on the ground, and the pellets.
import * as THREE from 'three';
import { uniforms, MASK_SIZE } from './light.js';
import { AREA } from './land.js';
const V3 = THREE.Vector3;
export const rnd = (a = 1) => (Math.random() - 0.5) * 2 * a;
const M = 1086; // size of one metre at one metre's distance, in the units of `s`

// pictures for the bits in the air: how solid (R) and how bright (G). Drawn by formula, so there is nothing to download
const SOFT = 0,
  BIT = 1,
  STRAND = 2,
  DROP = 3,
  SPRAY = 4,
  SHARD = 5,
  FLAKE = 6;
function atlas() {
  const S = 64,
    d = new Uint8Array(S * 4 * S * 2 * 4),
    some = Float64Array.from({ length: 3456 }, (_, n) => {
      const x = Math.sin((n - 256) * 127.1) * 43758.5453;
      return x - Math.floor(x);
    }),
    dots = Array.from({ length: 34 }, (_, i) => [rnd(0.72), rnd(0.72), 0.02 + 0.055 * some[i + 259] ** 2]),
    val = (x, y) => {
      const i = Math.floor(x),
        j = Math.floor(y),
        p = x - i,
        q = y - j,
        u = p * p * (3 - 2 * p),
        w = q * q * (3 - 2 * q),
        n = i + j * 57 + 257;
      return (some[n] * (1 - u) + some[n + 1] * u) * (1 - w) + (some[n + 57] * (1 - u) + some[n + 58] * u) * w;
    },
    cl = x => Math.min(1, Math.max(0, x)),
    ss = (a, b, x) => ((x = cl((x - a) / (b - a))), x * x * (3 - 2 * x));
  for (let o = 1; o < d.length; o += 4) (d[o] = 127), (d[o + 2] = 255);
  for (let k = 0; k < 7; k++)
    for (let y = 0; y < S; y++)
      for (let x = 0; x < S; x++) {
        const u = ((x + 0.5) / S) * 2 - 1,
          v = ((y + 0.5) / S) * 2 - 1,
          r = Math.sqrt(u * u + v * v),
          an = k === BIT || k === FLAKE ? Math.atan2(v, u) : 0;
        let a = 0,
          l = 1;
        if (k === SOFT) {
          const n = val(u * 2.2 + 9, v * 2.2 + 9) * 0.6 + val(u * 5 + 20, v * 5 + 20) * 0.3 + val(u * 11, v * 11 + 40) * 0.1;
          a = ss(1, 0.05, r + (n - 0.5) * 0.7) * ss(1, 0.8, r);
          l = 0.8 + 0.4 * n;
        } else if (k === BIT) {
          const e = 0.62 + 0.13 * Math.sin(an * 3 + 1) + 0.1 * Math.sin(an * 5 + 2) + 0.06 * Math.sin(an * 11);
          a = ss(e, e - 0.12, r);
          l = 0.75 + 0.45 * -v + 0.3 * (val(u * 6 + 3, v * 6 + 3) - 0.5);
        } else if (k === STRAND) {
          const c = 0.22 * Math.sin(v * 2.2);
          a = ss(0.11, 0.02, Math.abs(u - c) / (1.05 - 0.75 * Math.abs(v))) * ss(0.96, 0.8, Math.abs(v));
          l = 0.85 + 0.3 * v;
        } else if (k === DROP) {
          a = ss(0.86, 0.7, r);
          l = 0.55 + 0.35 * ss(0.3, 0.8, r) + 1.9 * ss(0.26, 0.1, Math.sqrt((u + 0.25) ** 2 + (v + 0.3) ** 2));
        } else if (k === SPRAY) {
          for (const e of dots) {
            const p = u - e[0],
              q = v - e[1],
              w = e[2];
            if (p * p + q * q < w * w) a = Math.max(a, ss(w, w * 0.4, Math.sqrt(p * p + q * q)));
          }
        } else if (k === SHARD) {
          a = u + v * 0.3 > -0.5 && v - u * 0.7 < 0.55 && -v - u * 0.1 < 0.6 && u * 0.9 + v * 0.8 < 0.6 ? 1 : 0;
          l = 0.8 + 0.5 * u;
        } else if (k === FLAKE) a = ss(0.8, 0.2, r + 0.12 * Math.sin(an * 6));
        const o = (((k >> 2) * S + y) * S * 4 + (k & 3) * S + x) * 4;
        d[o] = 255 * a;
        d[o + 1] = 127 * cl(l / 2) * 2;
      }
  const t = new THREE.DataTexture(d, S * 4, S * 2);
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export function makeFx(G) {
  // ---- in the air
  const N = 900,
    // per particle: place 3, speed 3, life, whole life, size, growth, colour 3, alpha, fall, drag, picture, turn, spin, what it does when it lands
    F = 20,
    D = new Float32Array(N * F),
    pos = new Float32Array(N * 3),
    vel = new Float32Array(N * 3),
    col = new Float32Array(N * 4),
    kin = new Float32Array(N * 4),
    g = new THREE.BufferGeometry(),
    attr = (n, a, s) => {
      const b = new THREE.BufferAttribute(a, s);
      b.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(n, b);
      return b;
    },
    live = [attr('position', pos, 3), attr('vel', vel, 3), attr('c', col, 4), attr('q', kin, 4)];
  let next = 0,
    top = 0; // particles beyond this index are all spent
  const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { ...uniforms, k: { value: 1 }, tA: { value: atlas() } },
      vertexShader: `attribute vec3 vel; attribute vec4 c, q; varying vec4 v; varying vec3 vK; varying vec2 vT; uniform float k; uniform sampler2D uMask; uniform vec3 uSunW;
        void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); gl_Position = projectionMatrix * p; gl_PointSize = max(q.x * k / -p.z, 1.); v = c; if (q.x <= 0. || p.z > -.12) gl_Position = vec4(2., 2., 2., 1.);
        // drops stretch along their flight, the rest just turns
        vec4 a = projectionMatrix * vec4(p.xyz + mat3(viewMatrix) * vel * .02, 1.); vec2 f = a.xy / a.w - gl_Position.xy / gl_Position.w; float fast = length(vel); bool drop = abs(q.y - ${DROP}.) < .5; float an = drop && fast > .3 ? atan(f.x, f.y) : q.z; vT = vec2(cos(an), sin(an)); vK = vec3(mod(q.y, 4.), floor(q.y * .25), drop ? 1. + min(1.4, fast * .28) : 1.);
        // the same low sun as everything else, and a glow when it stands behind dust, breath or spray
        float lit = texture2D(uMask, (position.xz - uSunW.xz / uSunW.y * position.y) / ${MASK_SIZE.toFixed(1)} + .5).r, back = pow(max(0., dot(normalize(position - cameraPosition), uSunW)), 9.); v.rgb = c.rgb * (.58 + .52 * lit) + vec3(1., .74, .46) * back * lit * q.w; }`,
      fragmentShader: `varying vec4 v; varying vec3 vK; varying vec2 vT; uniform sampler2D tA;
        void main(){ vec2 q = gl_PointCoord - .5; q = vec2(q.x * vT.x + q.y * vT.y, -q.x * vT.y + q.y * vT.x); q.x *= vK.z; if (max(abs(q.x), abs(q.y)) > .5) discard; vec2 t = texture2D(tA, (vK.xy + clamp(q + .5, .02, .98)) * vec2(.25, .5)).rg; float a = v.a * t.x; if (a < .01) discard; gl_FragColor = vec4(v.rgb * t.y * 2., a);
        #include <colorspace_fragment>
        }`,
    }),
    pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.renderOrder = 9;
  pts.name = 'dust';
  G.scene.add(pts);

  // p, v: where and how fast. l life, s size, gs growth, c colour, a alpha (negative = a solid bit), g gravity, d drag,
  // and optionally k which picture, spin, glow (how much it lights up against the sun), land (what it leaves on the ground)
  const puff = (p, v, o) => put(p.x, p.y, p.z, v.x, v.y, v.z, o);
  const put = (x, y, z, vx, vy, vz, o) => {
    next = (next + 1) % N;
    const i = next * F,
      soft = o.a >= 0;
    if (next >= top) top = next + 1;
    D[i] = x;
    D[i + 1] = y;
    D[i + 2] = z;
    D[i + 3] = vx;
    D[i + 4] = vy;
    D[i + 5] = vz;
    D[i + 6] = D[i + 7] = o.l;
    D[i + 8] = o.s;
    D[i + 9] = o.gs ?? 0;
    D[i + 10] = o.c[0];
    D[i + 11] = o.c[1];
    D[i + 12] = o.c[2];
    D[i + 13] = o.a;
    D[i + 14] = o.g ?? 0;
    D[i + 15] = o.d ?? 1;
    D[i + 16] = o.k ?? (soft ? SOFT : BIT);
    D[i + 17] = Math.random() * 6.28;
    D[i + 18] = o.spin ?? (soft ? rnd(0.5) : rnd(9));
    D[i + 19] = (o.land ?? 0) + (o.glow ?? (soft ? 0.5 : 0.04)) * 0.1; // whole part: what it leaves; the rest: how it glows
  };
  const BLOODY = 1,
    WATERY = 2;

  // ---- flat on the ground. Every mark tints what is already there, so soil, grass and shadow show through it. Blood
  // that falls into standing grass is caught by the blades: smears on the upper half and the tips, most of what one sees of a trail
  const K = 260,
    PARTS = 25, // the spot itself and the blades it can reach
    sp = new Float32Array(K * 4),
    sn = new Float32Array(K * 4),
    sk = new Float32Array(K * 4), // kind, born, strength, seed
    sg = new THREE.InstancedBufferGeometry(),
    clock = { value: 0 },
    snowy = { value: 0 }, // 1 = the ground is white
    washed = { value: 0 }, // how much rain has come down so far, in seconds of a dry day's fading
    tall = { value: null }; // the meadow's own map of how high the grass stands (alpha, 1 = 1.7 m)
  let marks = 0,
    mark = 0;
  {
    const p = [],
      ix = [];
    for (let part = 0; part < PARTS; part++) {
      const b = part * 6;
      for (const y of [-1, 0, 1]) p.push(-1, y, part, 1, y, part);
      ix.push(b, b + 1, b + 3, b, b + 3, b + 2, b + 2, b + 3, b + 5, b + 2, b + 5, b + 4);
    }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    sg.setIndex(ix);
    for (const [n, a] of [
      ['sp', sp],
      ['sn', sn],
      ['sk', sk],
    ])
      sg.setAttribute(n, new THREE.InstancedBufferAttribute(a, 4).setUsage(THREE.DynamicDrawUsage));
    sg.instanceCount = 0;
  }
  const BARE = 0.25, // blood (0) where no grass stands
    PRINT = 1,
    PAW = 1.4,
    RING = 2,
    DAMP = 3,
    UNDER = 4;
  const short = new THREE.DataTexture(new Uint8Array([0, 0, 0, 20]), 1, 1); // where there is no such map
  short.needsUpdate = true;
  tall.value = short;
  const sm = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
      blending: THREE.CustomBlending,
      blendSrc: THREE.DstColorFactor,
      blendDst: THREE.SrcColorFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
      uniforms: { ...uniforms, uNow: clock, uWash: washed, uWhite: snowy, uF: tall },
      vertexShader: `attribute vec4 sp, sn, sk; varying vec2 vP; varying vec4 vS; varying float vPart, vAge, vR, vWash; varying vec2 vSunP; uniform float uNow, uWash; uniform vec3 uSunW; uniform sampler2D uF;
        float h1(float n){ return fract(sin(n * 91.7 + sk.w * 57.3) * 43758.5); }
        void main(){ float part = position.z; vPart = part; vS = sk; vAge = uNow - sk.y; vR = sp.w; vWash = uWash - sn.y; vec3 n = vec3(sn.x, sqrt(max(.01, 1. - sn.x * sn.x - sn.z * sn.z)), sn.z), t = normalize(cross(n, vec3(cos(sn.w), 0., -sin(sn.w)))), b = cross(t, n), w; vP = position.xy; vSunP = vec2(dot(uSunW, b), dot(uSunW, t));
          if (part < .5) { float r = sp.w; if (abs(sk.x - ${RING}.) < .5) r *= .15 + .85 * sqrt(clamp(vAge / 1.5, 0., 1.)); w = sp.xyz + (b * position.x + t * position.y) * r; }
          else { // the stained upper half of a blade: bent and pointed like the blade, never thinner than the eye can hold a little way off
            float a = h1(part + 7.) * 6.28, d = sp.w * .5 + .09 * h1(part + 13.); vec3 c = sp.xyz + vec3(cos(a) * d, 0., sin(a) * d); float far = distance(cameraPosition, c), H = min(1., texture2D(uF, c.xz / ${AREA}. + .5).a * 1.7);
            if (sk.x > .1 || h1(part) > .12 + .46 * sk.z || H < .04 || far > 26.) { gl_Position = vec4(2., 2., 2., 1.); return; }
            float ln = min(.42 * H + .01, .018 + .050 * h1(part + 23.)), hh = max(ln, H * mix(.40, 1.05, sqrt(h1(part + 19.))) - ln), wd = max(.0028 + .0020 * h1(part + 29.), min(.0100, far * .0014)), s = position.y * .5 + .5, a2 = a * 3.;
            vec3 up = normalize(vec3(.40 * cos(a2), 1., .40 * sin(a2))), sd = normalize(cross(up, normalize(cameraPosition - c))); w = c + up * (hh + position.y * ln) + vec3(cos(a2), -.4, sin(a2)) * (s * s * ln * .40) + sd * position.x * wd; }
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `varying vec2 vP; varying vec4 vS; varying float vPart, vAge, vR, vWash; varying vec2 vSunP; uniform float uNow, uWhite;
        float n2(vec2 p){ return sin(p.x + 1.7 * sin(p.y * .9 + vS.w * 9.)) * sin(p.y * 1.1 + 1.3 * sin(p.x * 1.2)); }
        void main(){ vec3 f = vec3(1.); float r = length(vP), a = atan(vP.y, vP.x) + vS.w * 6.28;
          if (vS.x < .5) { // blood: dark red and wet, brown within a minute, then rained and trodden away
            float gone = (1. - smoothstep(200., 290., vAge + vWash)) * (1. - .55 * smoothstep(0., 200., vWash)), dry = smoothstep(10., 55., vAge), wet = 0.; vec3 red = mix(mix(vec3(.24, .024, .019), vec3(.50, .045, .040), uWhite), vec3(.30, .165, .115), dry); float k;
            if (vPart > .5) { k = smoothstep(1., .55, abs(vP.x) / (1. - .85 * smoothstep(.1, 1., vP.y))) * smoothstep(-1., -.2 + .5 * sin(vPart * 5.), vP.y + .25 * sin(vP.x * 2. + vPart * 3.)) * (.82 + .18 * sin(vP.y * 7. + vPart * 5.)); red = mix(vec3(.50, .050, .040), vec3(.46, .235, .165), dry); wet = smoothstep(.22, .05, abs(vP.x + .3)) * smoothstep(.2, .8, sin(vP.y * 5. + vPart * 9.)) * .45; }
            else { float e = .52 + .07 * sin(a * 3. + vS.w * 11.) + .05 * sin(a * 7. + vS.w * 23.) + .045 * sin(a * 13.) + .05 * n2(vP * 9.); k = smoothstep(e, e - .10, r);
              for (int i = 0; i < 5; i++) { float q = float(i) * 1.257 + vS.w * 31.; vec2 c = vec2(cos(q), sin(q)) * (.70 + .22 * sin(q * 5.)); k = max(k, smoothstep(.075, .03, length(vP - c) * (1. + .6 * sin(q * 3.)))); }
              wet = smoothstep(.72, .95, n2(vP * vR * 420. + 3.)) * smoothstep(.9, 1., k); k *= .80 + .20 * n2(vP * vR * 900.); }
            red += vec3(.62, .40, .37) * wet * (1. - dry) * (1. - dry); // wet: a gleam here and there
            f = mix(vec3(1.), red, k * gone * min(1., .55 + vS.z * .6)); if (k * gone < .02) discard; }
          else if (vS.x < 1.5) { // a cloven hoof in soft ground: two pressed halves, lit rim away from the sun, shade under the near one
            vec2 p = vP * vec2(1., .92), m = vec2(.27, 0.); p.x = abs(p.x); float d = 1. - length(vec2((p.x - .27 - .05 * p.y) / (.21 - .07 * p.y), p.y / .74));
            if (vS.x > 1.2) { // or a paw: a pad and four toes
              float a1 = 1. - length((p - vec2(.18, .50)) / vec2(.17, .29)), a2 = 1. - length((p - vec2(.48, .14)) / vec2(.16, .27)); d = 1. - length((p - vec2(0., -.36 - .25 * p.x * p.x)) / vec2(.46 + .22 * p.y, .33)); m = vec2(0., -.36); if (a1 > d) { d = a1; m = vec2(.18, .50); } if (a2 > d) { d = a2; m = vec2(.48, .14); } }
            float inn = smoothstep(0., .22, d), rim = smoothstep(-.42, -.04, d) * (1. - inn);
            vec2 out_ = normalize(vec2(sign(vP.x) * (p.x - m.x), (p.y - m.y) * (vS.x > 1.2 ? 1. : .4)) + 1e-4); float lean = dot(out_, normalize(vSunP + 1e-4)), wall = smoothstep(0., .12, d) * (1. - smoothstep(.12, .5, d)); float gone = 1. - smoothstep(150., 230., vAge);
            // in snow light comes through the walls: the hollow is blue and never black, and the rim is hardly brighter than the snow around it
            f = vec3(1.) + gone * vS.z * (-mix(vec3(.42, .45, .48), vec3(.27, .20, .11), uWhite) * inn - mix(vec3(.35), vec3(.17, .14, .09), uWhite) * wall * lean + rim * (.05 + .30 * lean) * (1. - .72 * uWhite)); if (inn + rim < .02) discard; }
          else if (vS.x < 2.5) { float t = vAge / 1.5; if (t > 1. || r > 1.) discard; float w = sin((r - 1.) * 26.) * smoothstep(1., .86, r) * smoothstep(.25, .8, r); f = vec3(1.) + w * (1. - t) * vS.z * .55; }
          else if (vS.x > 3.5) { float k = max(0., 1. - r * r); f = vec3(1.) - mix(vec3(.80, .80, .76), vec3(.52, .47, .38), uWhite) * vS.z * k * k; } // the dark under a hoof
          else { float e = .7 + .1 * sin(a * 3. + vS.w * 9.) + .1 * sin(a * 7.), k = smoothstep(e, e - .3, r) * (1. - smoothstep(10., 40., vAge)); if (k < .02) discard; f = mix(vec3(1.), vec3(.58, .55, .52), k * vS.z); }
          gl_FragColor = vec4(f * .5, 1.); }`,
    }),
    spots = new THREE.Mesh(sg, sm);
  spots.frustumCulled = false;
  spots.renderOrder = 6;
  spots.visible = false;
  spots.name = 'spots';
  G.scene.add(spots);
  // ---- the dark where something heavy stands on the ground: no light gets in there, and without it a hoof seems to float. Laid
  // anew in every frame, all of them in one draw, by the same shader as the marks
  const U = 72,
    ug = new THREE.InstancedBufferGeometry(),
    [uAt, uLie, uLook] = [0, 1, 2].map(() => new THREE.InstancedBufferAttribute(new Float32Array(U * 4), 4).setUsage(THREE.DynamicDrawUsage)),
    dark = new THREE.Mesh(ug, sm);
  let unders = 0;
  ug.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  ug.setIndex([0, 1, 2, 0, 2, 3]);
  ug.setAttribute('sp', uAt);
  ug.setAttribute('sn', uLie);
  ug.setAttribute('sk', uLook);
  ug.instanceCount = 0;
  dark.frustumCulled = false;
  dark.visible = false;
  dark.renderOrder = 5;
  dark.name = 'underfoot';
  G.scene.add(dark);
  // r = its radius, k = how dark 0..1, nx and nz = slope of the ground there (if known). Counts for one frame
  const underfoot = (x, y, z, r, k, nx = 0, nz = 0) => {
    if (unders >= U || k < 0.02) return;
    const a = unders++ * 4,
      l = Math.hypot(nx, 1, nz);
    uAt.array[a] = x;
    uAt.array[a + 1] = y + 0.006;
    uAt.array[a + 2] = z;
    uAt.array[a + 3] = r;
    uLie.array[a] = nx / l;
    uLie.array[a + 1] = 1 / l;
    uLie.array[a + 2] = nz / l;
    uLook.array[a] = UNDER;
    uLook.array[a + 2] = Math.min(1, k);
  };
  const layDark = () => {
    dark.visible = unders > 0;
    ug.instanceCount = unders;
    if (unders) uAt.needsUpdate = uLie.needsUpdate = uLook.needsUpdate = true;
    unders = 0;
  };
  // all four hooves of an animal: darkest where one stands, gone when it is a hand's breadth up
  const hooves = (h, r, s) => {
    const ix = r.ix;
    if (ix.fhoofL == null) return;
    const X = r.pos.x * s,
      Z = r.pos.z * s,
      g = G.height,
      nx = g(X - 0.5, Z) - g(X + 0.5, Z),
      nz = g(X, Z - 0.5) - g(X, Z + 0.5),
      fx = Math.sin(r.yaw) * 0.02 * s,
      fz = Math.cos(r.yaw) * 0.02 * s,
      size = (h.e.kind === 'calf' ? 0.075 : 0.115) * s;
    for (let i = 0; i < 4; i++) {
      const p = r.P[i === 0 ? ix.fhoofL : i === 1 ? ix.fhoofR : i === 2 ? ix.hhoofL : ix.hhoofR],
        x = p.x * s + fx,
        z = p.z * s + fz,
        y = g(x, z),
        off = Math.max(0, p.y * s - y - 0.055 * s) / 0.11;
      if (off < 1) underfoot(x, y, z, size * (1 + 0.8 * off), (1 - off) * (1 - off) * 0.95, nx, nz);
    }
  };
  // lays a mark on the ground and returns its number
  const lay = (x, y, z, r, kind, yaw, strength) => {
    const i = mark,
      h = G.height,
      e = Math.max(0.12, r);
    mark = (mark + 1) % K;
    marks = Math.max(marks, i + 1);
    let nx = 0,
      nz = 0;
    if (y == null) {
      y = h(x, z) + 0.012;
      nx = (h(x - e, z) - h(x + e, z)) / (2 * e);
      nz = (h(x, z - e) - h(x, z + e)) / (2 * e);
    }
    const l = Math.hypot(nx, 1, nz),
      a = i * 4;
    sp[a] = x;
    sp[a + 1] = y;
    sp[a + 2] = z;
    sp[a + 3] = r;
    sn[a] = nx / l;
    sn[a + 1] = washed.value; // (the third part of the normal follows from the other two)
    sn[a + 2] = nz / l;
    sn[a + 3] = yaw;
    sk[a] = kind;
    sk[a + 1] = clock.value;
    sk[a + 2] = strength;
    sk[a + 3] = Math.random();
    dirty();
    return i;
  };
  const dirty = () => {
    sg.instanceCount = marks;
    spots.visible = true;
    sg.attributes.sp.needsUpdate = sg.attributes.sn.needsUpdate = sg.attributes.sk.needsUpdate = true;
  };
  // blood that falls on blood makes one bigger spot, up to a small pool
  const spot = (x, z, r) => {
    for (let n = 1; n < 40 && n <= marks; n++) {
      const i = (mark - n + K) % K,
        a = i * 4;
      if (sk[a] > 0.5 || clock.value - sk[a + 1] > 60) continue;
      const d = Math.hypot(sp[a] - x, sp[a + 2] - z);
      if (d < sp[a + 3] * 0.6 + 0.012) {
        sp[a + 3] = Math.min(0.15, Math.cbrt(sp[a + 3] ** 3 + (r * 1.15) ** 3) + 0.0006);
        sk[a + 2] = Math.min(1, sk[a + 2] + 0.06);
        dirty();
        return;
      }
    }
    // on the trail, in the wallow and in snow there are no blades to smear
    const w = G.world,
      bare = (w.forage?.(x, z) ?? 1) < 0.12 || (w.wallow && Math.hypot(x - w.wallow.x, z - w.wallow.z) < w.wallow.r) || whiteGround() > 0.4;
    lay(x, null, z, r, bare ? BARE : 0, Math.random() * 6.28, 0.35 + 0.4 * Math.random());
  };
  const water = (x, z) => G.world.water?.depth(x, z) || 0;
  // ground that takes a print: the banks of the creek, the wallow, the dust of the track, snow
  const softness = (x, z) => {
    const w = G.world,
      wal = w.wallow;
    if (wal && Math.hypot(x - wal.x, z - wal.z) < wal.r + 0.6) return 1;
    if (Math.abs(x - G.roadX(z)) < 1.6) return 0.45;
    if (w.water && (water(x + 1.3, z) > 0 || water(x - 1.3, z) > 0)) return 0.95;
    return whiteGround();
  };
  const print = (x, z, yaw, k = 1, size = 1, paw = false) => lay(x, null, z, 0.082 * size, paw ? PAW : PRINT, yaw, k);
  // the creek draws big rings itself where it can (it has room for a dozen); those of single drops are laid on top
  const ring = (x, y, z, r, k = 1) => {
    const w = G.world.water;
    if (w?.touch && r > 0.15 && water(x, z) > 0) w.touch(x, z, Math.min(1.2, r * 1.3 * k + 0.05));
    else lay(x, y + 0.006, z, r, RING, 0, k);
  };

  // ---- what others ask for
  const DUST = { l: 1, s: 1, gs: 1, c: [0.62, 0.55, 0.42], a: 0.16, d: 1.8, glow: 0.55 };
  const dust = (p, n, k = 1) => {
    for (let i = 0; i < n; i++) {
      DUST.l = 1 + Math.random() * 0.8;
      DUST.s = 220 * k;
      DUST.gs = 620 * k;
      DUST.a = 0.17;
      put(p.x + rnd(0.5), p.y + 0.05 + Math.random() * 0.2, p.z + rnd(0.5), rnd(1.1), 0.3 + Math.random() * 0.6, rnd(1.1), DUST);
    }
  };
  // a hoof tears up turf: f = 0..1, yaw and v of the animal. What flies depends on what it stands on
  const EARTH = [
      [0.17, 0.125, 0.08],
      [0.3, 0.3, 0.11],
      [0.42, 0.34, 0.2],
    ],
    MUD = [
      [0.1, 0.074, 0.05],
      [0.13, 0.1, 0.066],
      [0.08, 0.06, 0.042],
    ],
    SNOW = [
      [0.8, 0.84, 0.9],
      [0.7, 0.76, 0.84],
      [0.86, 0.88, 0.92],
    ],
    CLOD = { l: 1, s: 1, g: 9, c: EARTH[0], a: -1, d: 0.7 },
    BLADE = { l: 1, s: 1, g: 5, c: EARTH[2], a: -0.95, d: 1.9, k: STRAND };
  const turf = (p, f, yaw, v) => {
    if (water(p.x, p.z) > 0.02) return;
    const white = whiteGround() > 0.4,
      wet = !white && softness(p.x, p.z) > 0.9,
      from = white ? SNOW : wet ? MUD : EARTH,
      bx = -Math.sin(yaw) * v * 0.18,
      bz = -Math.cos(yaw) * v * 0.18;
    for (let i = 0; i < 3 + 7 * f; i++) {
      const grass = !white && !wet && Math.random() < 0.5,
        o = grass ? BLADE : CLOD;
      o.l = 0.7 + Math.random() * 0.6;
      o.s = grass ? 34 + Math.random() * 50 : (8 + Math.random() * 20) * (wet ? 1.2 : 1);
      o.c = grass ? EARTH[(1 + Math.random() * 2) | 0] : from[(Math.random() * 3) | 0];
      put(p.x + rnd(0.08), p.y + 0.03, p.z + rnd(0.08), bx + rnd(0.9), 1.1 + Math.random() * 2 * f, bz + rnd(0.9), o);
    }
    if (wet) return;
    DUST.l = 1.2;
    DUST.s = 240 * f;
    DUST.gs = 640 * f;
    DUST.a = (white ? 0.22 : 0.1) * f;
    const c = DUST.c;
    if (white) DUST.c = SNOW[0];
    put(p.x, p.y + 0.08, p.z, rnd(0.3), 0.35, rnd(0.3), DUST);
    DUST.c = c;
  };
  // hair flies where a blow lands: single strands and small tufts that hang in the air for a moment
  const TUFT = { l: 1, s: 1, g: 2.6, c: null, a: -0.95, d: 2.6, k: STRAND },
    HAIRS = [
      [0.46, 0.37, 0.27],
      [0.3, 0.22, 0.15],
      [0.17, 0.115, 0.08],
    ];
  const hair = (p, dir, n = 14) => {
    for (let i = 0; i < n * 1.6; i++) {
      TUFT.l = 0.9 + Math.random() * 1.1;
      TUFT.s = 26 + Math.random() * 40;
      TUFT.c = HAIRS[(Math.random() * 3) | 0];
      put(
        p.x - dir.x * 0.25 + rnd(0.14),
        p.y - dir.y * 0.25 + rnd(0.18),
        p.z - dir.z * 0.25 + rnd(0.14),
        rnd(1.3) + dir.x * 1.1,
        Math.random() * 1.6,
        rnd(1.3) + dir.z * 1.1,
        TUFT,
      );
    }
  };
  // k = 0..1. p on the skin, dir the way it sprays: a handful of heavy drops that fall in arcs, and a breath of mist
  const RED = [0.12, 0.005, 0.004],
    HEAVY = { l: 1.6, s: 1, g: 9.8, c: RED, a: -1, d: 0.25, k: DROP, land: BLOODY },
    MIST = { l: 1, s: 1, gs: 1, c: [0.15, 0.008, 0.007], a: 0.5, d: 5, g: 2.5, k: SPRAY, glow: 0 };
  const blood = (p, dir, k = 0.5) => {
    const n = 4 + Math.round(12 * k);
    for (let i = 0; i < n; i++) {
      const u = 0.6 + Math.random() * (1.1 + 1.7 * k),
        w = 0.35 + 0.5 * Math.random();
      HEAVY.s = 4.5 + 12 * Math.random() ** 2.2;
      put(
        p.x + rnd(0.025),
        p.y + rnd(0.025),
        p.z + rnd(0.025),
        dir.x * u + rnd(w),
        (dir.y || 0) * u + 0.35 + Math.random() * (0.5 + 1.1 * k),
        dir.z * u + rnd(w),
        HEAVY,
      );
    }
    for (let i = 0; i < 2 + 3 * k; i++) {
      MIST.l = 0.22 + 0.2 * Math.random();
      MIST.s = 40 + 40 * Math.random();
      MIST.gs = 160 + 200 * k;
      MIST.a = 0.3 + 0.35 * k;
      const u = 1.2 + 1.8 * Math.random();
      put(p.x, p.y, p.z, dir.x * u + rnd(0.5), (dir.y || 0) * u + 0.3 + rnd(0.4), dir.z * u + rnd(0.5), MIST);
    }
  };
  // one drop falls and leaves a spot on the ground: clear water from a chin, or blood from a wound.
  // v = how fast the skin it falls from is moving
  const drip = (p, v = null, what = 'water') => {
    const o = what === 'blood' ? HEAVY : LEAK;
    o.s = o === HEAVY ? 4.6 + 2.6 * Math.random() : 2.8 + 2.4 * Math.random();
    put(p.x + rnd(0.004), p.y - 0.006, p.z + rnd(0.004), v ? v.x : 0, v ? v.y : 0, v ? v.z : 0, o);
  };
  // a hoof, a muzzle or a whole body in water: a crown of drops thrown up and out, spray, and rings that run away from it
  const BEAD = { l: 1.4, s: 1, g: 9.8, c: [0.6, 0.66, 0.69], a: -0.8, d: 0.35, k: DROP, glow: 0.8, land: WATERY },
    SPLASH = { l: 1, s: 1, gs: 1, c: [0.72, 0.77, 0.79], a: 0.4, d: 2.6, g: 4.5, k: SPRAY, glow: 0.9 };
  const FOAM = { l: 1, s: 1, gs: 1, c: [0.78, 0.82, 0.84], a: 0.4, d: 3, g: 5, glow: 0.7 };
  let splashed = -9;
  const splash = (p, k = 0.5, v = null) => {
    const lv = water(p.x, p.z) > 0 ? G.world.water.level(p.x, p.z) : p.y,
      vx = v ? v.x * 0.35 : 0,
      vz = v ? v.z * 0.35 : 0,
      n = 8 + Math.round(52 * k);
    splashed = G.time;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.28,
        o = (0.35 + 0.65 * Math.random()) * (0.5 + 1.5 * k),
        r = 0.03 + 0.08 * k;
      // most are drops, a few are torn lumps of water as big as a plum
      BEAD.s = 6.5 + (12 + 28 * k) * Math.random() ** 2.6;
      put(p.x + Math.cos(a) * r, lv + 0.01, p.z + Math.sin(a) * r, Math.cos(a) * o + vx, (0.7 + Math.random()) * (0.7 + 2.1 * k), Math.sin(a) * o + vz, BEAD);
    }
    // the wall of spray that stands up around the hoof and opens like a flower
    for (let i = 0; i < 3 + 13 * k; i++) {
      const a = Math.random() * 6.28,
        o = (0.25 + 0.5 * Math.random()) * (0.4 + 1.1 * k);
      SPLASH.l = 0.34 + 0.36 * Math.random();
      SPLASH.s = 60 + 110 * k * Math.random();
      SPLASH.gs = 200 + 330 * k;
      SPLASH.a = 0.42 + 0.35 * k;
      put(
        p.x + Math.cos(a) * 0.05,
        lv + 0.04,
        p.z + Math.sin(a) * 0.05,
        Math.cos(a) * o + vx,
        0.8 + 2.1 * k * (0.4 + 0.6 * Math.random()),
        Math.sin(a) * o + vz,
        SPLASH,
      );
    }
    // white water at its foot
    for (let i = 0; i < 6 * k; i++) {
      FOAM.l = 0.35 + 0.3 * Math.random();
      FOAM.s = 60 + 120 * k;
      FOAM.gs = 260 * k;
      FOAM.a = 0.34 + 0.2 * k;
      put(p.x + rnd(0.1), lv + 0.05, p.z + rnd(0.1), rnd(0.5) + vx, 0.5 + 1.3 * k * Math.random(), rnd(0.5) + vz, FOAM);
    }
    if (water(p.x, p.z) <= 0) return; // a puddle in the wallow, not the creek
    ring(p.x, lv, p.z, 0.35 + 0.8 * k, 0.5 + 0.5 * k);
    if (k > 0.35) ring(p.x + vx * 0.1, lv, p.z + vz * 0.1, 0.2 + 0.45 * k, 0.8);
  };

  // ---- droppings: small dark pellets that fall, bounce, roll and stay
  const PN = 160,
    pellet = new THREE.IcosahedronGeometry(1, 1),
    pm = new THREE.InstancedMesh(pellet, new THREE.MeshStandardMaterial({ color: 0x2a2116, roughness: 0.5, envMapIntensity: 0.8 }), PN),
    pd = Array.from({ length: PN }, () => ({ p: new V3(), v: new V3(), q: new THREE.Quaternion(), w: new V3(), s: 0, on: false })),
    pt = new THREE.Matrix4(),
    ps = new V3(),
    pq = new THREE.Quaternion(),
    ax = new V3();
  let pn = 0,
    pcount = 0,
    rolling = 0;
  pm.name = 'droppings';
  pm.count = 0;
  pm.instanceMatrix.array.fill(0);
  pm.visible = false;
  pm.frustumCulled = false;
  pm.receiveShadow = true;
  G.scene.add(pm);
  const drops = (p, n = 1, v = null) => {
    for (let i = 0; i < n; i++) {
      const o = pd[pn];
      if (!o.on) rolling++;
      o.on = true;
      o.i = pn;
      pn = (pn + 1) % PN;
      pcount = Math.min(PN, pcount + 1);
      o.p.set(p.x + rnd(0.014), p.y + rnd(0.02) - i * 0.004, p.z + rnd(0.014));
      o.v.set(rnd(0.16) + (v ? v.x : 0), -0.2 * Math.random(), rnd(0.16) + (v ? v.z : 0));
      o.w.set(rnd(9), rnd(9), rnd(9));
      o.q.set(rnd(), rnd(), rnd(), rnd()).normalize();
      o.s = 0.0052 + 0.0018 * Math.random();
    }
    pm.count = pcount;
    pm.visible = true;
  };
  function roll(dt) {
    if (!rolling) return;
    rolling = 0;
    for (let i = 0; i < pcount; i++) {
      const o = pd[i];
      if (!o.on) continue;
      o.v.y -= 9.8 * dt;
      o.p.addScaledVector(o.v, dt);
      const y = G.height(o.p.x, o.p.z) + o.s * 0.9;
      if (o.p.y < y) {
        o.p.y = y;
        const hit = -o.v.y;
        o.v.y = hit > 0.35 ? hit * 0.24 : 0;
        o.v.x = o.v.x * 0.72 + (hit > 0.5 ? rnd(0.3) : 0);
        o.v.z = o.v.z * 0.72 + (hit > 0.5 ? rnd(0.3) : 0);
        o.w.set(o.v.z / o.s, rnd(1), -o.v.x / o.s).multiplyScalar(0.6);
        if (o.v.lengthSq() < 0.0009) o.on = false;
      }
      if (o.on) rolling++;
      const l = o.w.length() * dt;
      if (l > 1e-5) o.q.premultiply(pq.setFromAxisAngle(ax.copy(o.w).normalize(), Math.min(l, 1)));
      pm.setMatrixAt(i, pt.compose(o.p, o.q, ps.set(o.s, o.s * 1.36, o.s)));
    }
    pm.instanceMatrix.needsUpdate = true;
  }

  // ---- what bodies do by themselves: prints in soft ground, a splash where nobody else made one, water running off a wet coat
  const low = new WeakMap(),
    q1 = new V3(),
    q2 = new V3(),
    shakes = [],
    LEAK = { l: 1.2, s: 4, g: 9.8, c: [0.62, 0.68, 0.71], a: -0.65, d: 0.2, k: DROP, glow: 0.7, land: WATERY },
    FLING = { l: 0.9, s: 4, g: 8, c: [0.66, 0.71, 0.73], a: -0.7, d: 1.6, k: DROP, glow: 0.9 },
    CRUMB = { l: 0.9, s: 9, g: 9, c: MUD[1], a: -1, d: 1.2 },
    POWDER = { l: 0.7, s: 60, gs: 260, c: SNOW[1], a: 0.2, d: 2.4, g: 1.4, glow: 0.4 };
  // points on the underside, where water gathers
  const under = e => {
    let l = low.get(e.hide);
    if (!l) {
      const h = e.hide;
      l = [];
      for (let i = 0; i < h.count; i += 3) if (h.n[i * 3 + 1] < -0.55 && h.p[i * 3 + 1] < 1.0 && h.p[i * 3 + 1] > 0.1) l.push(i);
      low.set(h, l);
    }
    return l;
  };
  // rain wets every coat and falling snow settles on it. The world keeps the hour's weather in `now`
  const weather = () => G.world.now || G.sky?.now || null;
  const whiteGround = () => G.world.snowing || G.world.white || weather()?.snow || 0;
  // wolves and bears have paws: how big they are next to an elk's hoof
  const PAWS = { wolf: 1.5, bear: 2, fox: 1 };
  function bodies(dt) {
    if (G.every) each(G.every, dt, false);
    // the wild ones draw the dark under their feet themselves, but nobody else sees to their dust and splashes
    if (G.wild?.all) each(G.wild.all, dt, true);
    shaken(dt);
  }
  function each(list, dt, wild) {
    const sky = weather();
    for (const h of list) {
      if (wild && !h.e?.rig?.legs) continue;
      const e = h.e,
        r = e.rig,
        s = h.s;
      if (h.away || !e.group.visible || (!h.me && q1.copy(r.pos).multiplyScalar(s).distanceToSquared(G.cam.position) > 900)) continue;
      const far = q1.copy(r.pos).multiplyScalar(s).distanceToSquared(G.cam.position);
      if (far < 400 && !wild) hooves(h, r, s);
      let up = 0;
      for (let i = 0; i < 4; i++) {
        const L = r.legs[i];
        if (L.swing || r.air) up |= 1 << i;
        else if (h.steps & (1 << i)) {
          const x = L.T.x * s,
            z = L.T.z * s,
            d = water(x, z);
          if (d > 0.03) {
            if (G.time - splashed > 0.12) {
              q1.set(x, 0, z);
              q2.set(Math.sin(r.yaw) * r.v, 0, Math.cos(r.yaw) * r.v);
              splash(q1, Math.min(1, (0.1 + r.v * 0.09) * (wild ? Math.min(1, 0.3 + 0.7 * s) : 1)), q2);
            }
            continue;
          }
          if (wild && r.v * s > 2.6 && far < 576) {
            const k = Math.min(1, Math.max(0.3, (r.v * s) / 10)) * Math.min(1, 0.7 * s);
            q1.set(x, G.height(x, z) + 0.03, z);
            if (Math.abs(x - G.roadX(z)) < 3.4 && whiteGround() < 0.4) dust(q1, 1, k);
            else turf(q1, k, r.yaw, r.v * s);
          }
          if (!(h.me && G.world.water?.touch)) {
            // (that world presses the player's own hooves into the ground itself)
            const k = softness(x, z);
            if (k > 0.2) print(x, z, r.yaw, k * (0.75 + 0.25 * Math.min(1, r.v / 4)), s * ((wild && PAWS[h.kind]) || 1), wild && h.kind in PAWS);
          }
        }
      }
      h.steps = up;
      const c = e.coat;
      if (c && sky) {
        const cold = sky.snow > 0.15;
        c.rain = cold ? 0 : sky.rain || 0;
        c.snowTo = cold ? Math.min(0.85, Math.max(sky.flakes || 0, 0.6 * sky.snow)) : 0;
      }
      if (c && c.drip > 0.03) {
        h.leak = (h.leak || 0) + dt * 34 * c.drip * c.drip;
        const l = under(e),
          H = e.hide;
        while (h.leak > 1) {
          h.leak--;
          const i = l[(Math.random() * l.length) | 0];
          if (H.p[i * 3 + 1] > c.line + 0.05 && c.all < 0.3) continue;
          H.world(i, q2.set(H.p[i * 3], H.p[i * 3 + 1], H.p[i * 3 + 2]), r, s, q1);
          LEAK.s = 2.6 + 2.4 * Math.random();
          put(q1.x, q1.y, q1.z, Math.sin(r.yaw) * r.v * 0.7, 0, Math.cos(r.yaw) * r.v * 0.7, LEAK);
        }
      }
    }
  }
  // shaking: whatever is on the coat flies off sideways
  function shaken(dt) {
    for (let j = shakes.length - 1; j >= 0; j--) {
      const o = shakes[j],
        e = o.h.e,
        c = e.coat,
        H = e.hide;
      o.t -= dt;
      const wet = Math.max(c.wet, c.all),
        white = o.snow > 0.2,
        n = 260 * dt * (0.15 + Math.max(wet, c.mud, 1.6 * c.snow));
      if (white) c.snow = Math.min(c.snow, o.snow * (0.15 + 0.94 * Math.max(0, o.t)));
      for (let i = 0; i < n; i++) {
        const v = (Math.random() * H.count) | 0;
        if (H.p[v * 3 + 1] < 0.8) continue;
        H.world(v, q2.set(H.p[v * 3], H.p[v * 3 + 1], H.p[v * 3 + 2]), e.rig, o.h.s, q1);
        const sd = (Math.random() < 0.5 ? -1 : 1) * (1.2 + 2.2 * Math.random()),
          x = Math.cos(e.rig.yaw) * sd,
          z = -Math.sin(e.rig.yaw) * sd,
          b = white ? (Math.random() < 0.16 ? POWDER : CRUMB) : wet > 0.15 ? FLING : CRUMB;
        CRUMB.c = white ? SNOW[0] : c.mud > 0.1 ? MUD[1] : EARTH[2];
        CRUMB.s = 3 + 7 * Math.random();
        FLING.s = 2.5 + 3.5 * Math.random();
        put(q1.x, q1.y, q1.z, x + rnd(0.6), 0.4 + 1.6 * Math.random(), z + rnd(0.6), b);
      }
      if (o.t <= 0) {
        if (white) c.snow = o.snow;
        e.shakeOff();
        shakes.splice(j, 1);
      }
    }
  }
  G.on?.('shake', d => d.who?.e && shakes.push({ h: d.who, t: 0.9, snow: d.who.e.coat?.snow || 0 }));
  G.on?.('wallow', d => d.who?.e?.setCoat?.({ mud: 1 }));

  // The browser builds a shader when something is first drawn with it, and that takes long enough to be seen. So the first pictures,
  // still behind the title, draw one piece of everything here, of no size: dust, a mark, the dark under a hoof, a dropping
  let early = 3;
  const rehearse = () => {
    const on = --early > 0;
    pts.visible = on || top > 0;
    spots.visible = on || marks > 0;
    dark.visible = on || dark.visible;
    pm.visible = on || pcount > 0;
    g.setDrawRange(0, Math.max(top, +on));
    sg.instanceCount = Math.max(marks, +on);
    ug.instanceCount = Math.max(ug.instanceCount, +on);
    pm.count = Math.max(pcount, +on);
  };

  function update(dt) {
    clock.value += dt;
    snowy.value = Math.min(1, whiteGround());
    washed.value += dt * 5 * (weather()?.rain || 0);
    tall.value = G.world.u?.uF?.value || short;
    bodies(dt);
    layDark();
    roll(dt);
    let last = 0;
    for (let i = 0; i < top; i++) {
      const o = i * F,
        a3 = i * 3,
        a4 = i * 4;
      if (D[o + 6] <= 0) {
        kin[a4] = 0;
        continue;
      }
      D[o + 6] -= dt;
      const drag = Math.exp(-D[o + 15] * dt),
        grav = D[o + 14],
        land = Math.floor(D[o + 19]);
      D[o + 4] -= grav * dt;
      D[o + 3] *= drag;
      D[o + 4] *= drag;
      D[o + 5] *= drag;
      D[o] += D[o + 3] * dt;
      D[o + 1] += D[o + 4] * dt;
      D[o + 2] += D[o + 5] * dt;
      if (grav > 1) {
        const x = D[o],
          z = D[o + 2];
        let y = G.height(x, z) + 0.01;
        const deep = land || D[o + 16] === DROP ? water(x, z) : 0;
        if (deep > 0.02) y += deep;
        if (D[o + 1] < y) {
          if (deep > 0.02) {
            if (D[o + 8] > 6.5) ring(x, y - 0.01, z, 0.05 + 0.006 * D[o + 8], 0.45);
            D[o + 6] = 0;
          } else if (land) {
            // the size of a drop decides the size of its spot
            if (land === BLOODY) spot(x, z, 0.007 + (D[o + 8] / M) * 2.6);
            else if (D[o + 8] > 6 && Math.random() < 0.35) lay(x, null, z, 0.02 + (D[o + 8] / M) * 3, DAMP, 0, 0.5);
            D[o + 6] = 0;
          } else {
            D[o + 1] = y;
            D[o + 3] *= 0.3;
            D[o + 5] *= 0.3;
            D[o + 4] = Math.abs(D[o + 4]) * 0.25;
            D[o + 18] *= 0.3;
          }
          if (D[o + 6] <= 0) {
            kin[a4] = 0;
            continue;
          }
        }
      }
      last = i + 1;
      const left = D[o + 6],
        t = 1 - left / D[o + 7],
        a = D[o + 13];
      D[o + 17] += D[o + 18] * dt;
      pos[a3] = D[o];
      pos[a3 + 1] = D[o + 1];
      pos[a3 + 2] = D[o + 2];
      vel[a3] = D[o + 3];
      vel[a3 + 1] = D[o + 4];
      vel[a3 + 2] = D[o + 5];
      col[a4] = D[o + 10];
      col[a4 + 1] = D[o + 11];
      col[a4 + 2] = D[o + 12];
      col[a4 + 3] = a < 0 ? -a * (left < 0.25 ? left / 0.25 : 1) : a * Math.min(1, t * 8) * (1 - t);
      kin[a4] = D[o + 8] + D[o + 9] * t;
      kin[a4 + 1] = D[o + 16];
      kin[a4 + 2] = D[o + 17];
      kin[a4 + 3] = (D[o + 19] - land) * 10;
    }
    top = last;
    pts.visible = top > 0;
    g.setDrawRange(0, top);
    if (top)
      for (const b of live) {
        b.clearUpdateRanges();
        b.addUpdateRange(0, top * b.itemSize);
        b.needsUpdate = true;
      }
    if (early > 0) rehearse();
  }
  return { puff, dust, turf, hair, blood, drip, splash, drops, spot, print, ring, underfoot, update, size: h => (m.uniforms.k.value = h / 900) };
}
