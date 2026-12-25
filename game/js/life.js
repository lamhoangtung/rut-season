// Small life: ravens and magpies that feed in the grass and fly up when somebody comes near, a hawk that circles, leaves let go by the
// wind, seeds and insects shining against the light, and another herd grazing on a far slope. Three draws for all of it.
import * as THREE from 'three';
import { HAZE_V, HAZE_F, AIR, PARS } from './light.js';
import { GROVES, height, LIMIT, waterDepth } from './land.js';
import { clamp, ss } from './elk-math.js';
const V3 = THREE.Vector3;

// One bird, nose along +z, wings along x. `part` says what a point belongs to (0 body, 1 tail, 2 wing, 3 beak, 4 leg) and where across
// it lies: from 0 at the trailing edge of a wing to 1 at the front, or the number of the tail feather
function birdGeo() {
  const p = [],
    n = [],
    part = [],
    ix = [],
    v = (x, y, z, k, c = 0, nx = 0, ny = 1, nz = 0) => {
      p.push(x, y, z);
      n.push(nx, ny, nz);
      part.push(k, c);
      return p.length / 3 - 1;
    },
    // z, half the width, height of the middle, taller than wide by
    ring = [
      [0.312, 0.003, 0.004, 1, 3],
      [0.275, 0.011, 0.016, 1.35, 3],
      [0.232, 0.017, 0.022, 1.25, 3],
      [0.226, 0.026, 0.024, 1, 0],
      [0.196, 0.036, 0.03, 1, 0],
      [0.158, 0.038, 0.026, 1.05, 0],
      [0.112, 0.048, 0.01, 1.12, 0],
      [0.045, 0.062, -0.002, 1.02, 0],
      [-0.04, 0.06, 0, 0.98, 0],
      [-0.12, 0.038, 0.008, 0.9, 0],
      [-0.19, 0.016, 0.012, 0.6, 0],
    ],
    M = 8;
  ring.forEach(([z, r, y, h, k], j) => {
    const a = ring[Math.max(0, j - 1)],
      b = ring[Math.min(ring.length - 1, j + 1)],
      lean = (a[1] - b[1]) / (b[0] - a[0]); // how much the skin faces forward here
    for (let i = 0; i < M; i++) {
      const c = Math.cos((i / M) * 2 * Math.PI),
        s = Math.sin((i / M) * 2 * Math.PI);
      v(c * r, y + s * r * h, z, k, 0, c, s / h, -lean);
    }
  });
  for (let j = 0; j < ring.length - 1; j++)
    for (let i = 0; i < M; i++) {
      const a = j * M + i,
        b = j * M + ((i + 1) % M);
      ix.push(a, a + M, b, b, a + M, b + M);
    }
  // a wedge of tail feathers
  const tail = [-1, -0.6, -0.2, 0.2, 0.6, 1].map((x, i) => [
    v(x * 0.018, 0.014, -0.13, 0, 0),
    v(x * 0.068, 0.012 - 0.01 * x * x, -0.385 + 0.055 * Math.abs(x) ** 1.5, 1, i),
  ]);
  for (let i = 0; i < 5; i++) ix.push(tail[i][0], tail[i][1], tail[i + 1][0], tail[i][1], tail[i + 1][1], tail[i + 1][0]);
  for (const s of [-1, 1]) {
    const w = [
      [0.04, 0.085, -0.095],
      [0.13, 0.125, -0.118],
      [0.23, 0.14, -0.122],
      [0.34, 0.112, -0.118],
      [0.44, 0.066, -0.122],
      [0.52, 0.008, -0.118],
      [0.575, -0.058, -0.108],
    ].map(([x, f, b]) => [0, 0.62, 1].map(c => v(s * x, 0.03 + 0.018 * (c - c * c * 0.85) * 4 * (1 - x), b + (f - b) * c, 2, c, 0, 1, (c - 0.45) * 0.55)));
    for (let i = 0; i < 6; i++) for (let c = 0; c < 2; c++) ix.push(w[i][c], w[i][c + 1], w[i + 1][c], w[i][c + 1], w[i + 1][c + 1], w[i + 1][c]);
    // a leg is two narrow boards through one another, a foot one lying flat
    const leg = (x, y, z, X, Y, Z) => {
      const a = [v(x, y, z, 4), v(X, y, Z, 4), v(x, Y, z, 4), v(X, Y, Z, 4)];
      ix.push(a[0], a[1], a[2], a[1], a[3], a[2]);
    };
    leg(s * 0.024 - 0.006, -0.03, -0.004, s * 0.024 + 0.006, -0.14, 0.004);
    leg(s * 0.024, -0.03, -0.008, s * 0.024, -0.14, 0.008);
    leg(s * 0.024, -0.13, -0.02, s * 0.024 + s * 0.004, -0.14, 0.036);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(ix);
  return g;
}

export function makeLife(scene, T, u, small) {
  // ---- birds
  const N = small ? 9 : 13,
    g = birdGeo(),
    at = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4),
    how = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4),
    sort = new THREE.InstancedBufferAttribute(new Float32Array(N * 2), 2);
  at.setUsage(THREE.DynamicDrawUsage);
  how.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('at', at); // place, heading
  g.setAttribute('how', how); // flap -1..1, spread 0 folded .. 1 open, nose up or down, roll
  g.setAttribute('sort', sort); // size, kind 0 raven 1 magpie 2 hawk
  g.instanceCount = N;
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    uniforms: u,
    vertexShader: `attribute vec2 part; attribute vec4 at, how; attribute vec2 sort; varying vec3 vP, vW, vN; varying vec2 vHz, vB; varying float vK, vO; uniform vec3 uSunW; ${HAZE_V}
vec3 turn(vec3 p){ float c, s; if (part.x < 3.5) { c = cos(how.z); s = sin(how.z); p.yz = mat2(c, s, -s, c) * p.yz; } c = cos(how.w); s = sin(how.w); p.xy = mat2(c, s, -s, c) * p.xy; c = cos(at.w); s = sin(at.w); p.xz = mat2(c, -s, s, c) * p.xz; return p; }
void main(){ vec3 p = position, n = normal; float open = how.y, pie = step(.5, sort.y) * step(sort.y, 1.5);
 // a folded wing lies round the side of the body with its tip on the tail, an open one beats, bent back towards the tip
 if (part.x > 1.5 && part.x < 2.5) { float s = sign(p.x), o = max(abs(p.x) - .04, 0.) * mix(1., .74, pie), a = how.x * (.62 + .85 * o), z = .10 - o * .80, e = mix(1.35, -.35, part.y) + o * .9 * part.y, R = mix(.068, .018, smoothstep(-.02, -.26, z));
  vec3 f = vec3(s * cos(e) * R, .004 + sin(e) * R * mix(1., 1.5, smoothstep(-.05, -.25, z)), z), w = vec3(s * (.04 + o * cos(a)), p.y + o * sin(a), p.z - .12 * o * o); p = mix(f, w, open); n = normalize(mix(vec3(s * cos(e), sin(e), -.15), vec3(-s * sin(a), cos(a), n.z), open)); }
 if (part.x > .5 && part.x < 1.5) { p.x *= mix(.42, 1.3, open) * (sort.y > 1.5 ? 1.5 : 1.); if (pie > .5) p.z -= .15 - .035 * abs(part.y - 2.5); n = vec3(p.x * 3., 1., 0.); }
 if (part.x > 3.5) p = open > .5 ? vec3(0., 0., -.05) : vec3(p.x, p.y < -.1 ? -.150 / sort.x + (p.y + .14) : p.y, p.z);
 vP = position; vK = sort.y; vB = part; vO = open; vN = turn(n); vW = at.xyz + turn(p) * sort.x; vHz = haze(vW - cameraPosition, uSunW, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.); }`,
    fragmentShader: `varying vec3 vP, vW, vN; varying vec2 vHz, vB; varying float vK, vO; uniform vec3 uSunC, uSkyC; ${PARS} ${HAZE_F}
void main(){ vec3 v = normalize(cameraPosition - vW), n = normalize(vN); if (vB.x > .5 && vB.x < 2.5 && dot(cross(dFdx(vW), dFdy(vW)), v) * dot(cross(dFdx(vW), dFdy(vW)), n) < 0.) n = -n;
 float x = abs(vP.x), wing = step(1.5, vB.x) * step(vB.x, 2.5), tail = step(.5, vB.x) * step(vB.x, 1.5), a = 1., vane = 0.; bool pie = vK > .5 && vK < 1.5;
 // the edges of single feathers: the arm of a wing has them side by side along the trailing edge, the hand spreads them like fingers
 if (wing > .5) { float hand = smoothstep(.36, .46, x), arm = x * 27. + vB.y * 2.2 + sin(x * 60.) * .16, f = mix(arm, vB.y * 6.5 + .3, hand); vane = fract(f); float px = max(fwidth(f), .02), e = abs(vane - .5) * 2.;
  a = min(clamp((vB.y - .055 * e * e * (1. - hand)) / max(fwidth(vB.y), .004), 0., 1.), 1. - vO * hand * smoothstep(.45, .56, x) * smoothstep(1. - 1.6 * px, 1., e + .42 * smoothstep(.44, .575, x)) ); vane = mix(vane, .5, smoothstep(.25, .7, px)); }
 if (tail > .5 || (vB.x < 1. && vP.z < -.2)) { vane = mix(fract(vB.y), .5, smoothstep(.25, .7, fwidth(vB.y))); }
 if (a < .1) discard;
 vec3 c = vec3(.021, .020, .023), gloss = vec3(.80, .84, 1.06); float shine = 1.;
 if (vK > 1.5) { gloss = vec3(1.); shine = .25; c = mix(vec3(.17, .10, .055), vec3(.36, .28, .19), smoothstep(.0, -.02, vP.y - .02) * (1. - wing) + wing * smoothstep(.75, .2, vB.y) * step(.25, fract(x * 9.)) * .6); if (tail > .5) c = vec3(.40, .15, .055); }
 else if (pie) { gloss = wing > .5 ? vec3(.35, .75, 1.35) : tail > .5 ? vec3(.40, 1.25, .75) : vec3(.8, .85, 1.); if ((vB.x < .5 && vP.y < .016 - 6. * vP.z * vP.z && vP.z > -.15) || (wing > .5 && ((x > .32 && vB.y > .10 && vB.y < .86) || x < .125 + .05 * vB.y))) { c = vec3(.66, .66, .64); shine = .15; } }
 if (vB.x > 2.5) { c = vec3(.016, .016, .018); gloss = vec3(1.); shine = vB.x > 3.5 ? .3 : 1.2; if (vK > 1.5) c = vec3(.30, .22, .06); } vec2 eye = vec2(vP.z - .204, vP.y - .036); float ed = length(eye); if (vB.x < .5 && x > .02 && ed < .0075) { c = vec3(.004); gloss = vec3(1.); shine = 1.6; n = normalize(n + vec3(0., eye.y, 0.) * 60.); }
 c *= mix(1., .72 + .56 * vane, wing + tail); n = normalize(n + (vane - .5) * .22 * (wing + tail) * vec3(1., 0., 1.));
 // black feathers are smooth: they show the sky along their edges and the sun as a broad soft streak, with a breath of blue in it
 float sh = treeShade(vW), nl = max(dot(n, uSunW), 0.), nh = max(dot(normalize(v + uSunW), n), 0.), fr = pow(1. - abs(dot(n, v)), 4.), up = .5 + .5 * n.y, thin = wing * max(-dot(n, uSunW), 0.) * .35;
 vec3 k = c * .3183 * (uSunC * sh * (nl + thin) + uSkyC * mix(.35, 1., up)) + gloss * shine * (uSunC * sh * nl * (.010 * pow(nh, 7.) + .030 * pow(nh, 34.)) + uSkyC * mix(.25, 1., up) * (.0055 + .050 * fr));
 gl_FragColor = vec4(k, 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHz); gl_FragColor.a = a; }`,
  });
  m.alphaToCoverage = true;
  const flock = new THREE.Mesh(g, m);
  flock.frustumCulled = false;
  flock.renderOrder = 0.8;
  scene.add(flock);
  const spot = near => {
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * 6.28,
          r = near ? 1 + Math.random() * 4 : 14 + Math.random() * (LIMIT - 20),
          x = (near ? near.x : 0) + Math.cos(a) * r,
          z = (near ? near.z : 0) + Math.sin(a) * r;
        if (Math.hypot(x, z) < LIMIT && waterDepth(x, z) < 0.03) return { x, z };
      }
      return { x: 20, z: 20 };
    },
    birds = Array.from({ length: N }, (_, i) => {
      const kind = i === 0 ? 2 : i % 3 === 0 ? 1 : 0;
      sort.setXY(i, kind === 2 ? 1.25 : kind ? 0.82 : 1.1, kind);
      return {
        i,
        kind,
        p: new V3(),
        v: new V3(),
        yaw: Math.random() * 6,
        mode: kind === 2 ? 'soar' : 'feed',
        t: Math.random() * 3,
        ph: Math.random() * 6,
        open: 0,
        roll: 0,
        to: new V3(),
        nod: 0,
        up: 0,
      };
    });
  // they feed in two or three loose groups
  const groups = [spot(), spot(), spot()].map(s => s);
  for (const b of birds) {
    b.g = b.i % (small ? 2 : 3);
    const s = spot(groups[b.g]);
    b.p.set(s.x, height(s.x, s.z), s.z);
  }
  const perch = GROVES.filter(t => t[3] > 6),
    d = new V3();
  function fly(b, from, S) {
    b.mode = 'fly';
    b.t = 0;
    b.up = 5 + Math.random() * 7;
    const a = Math.atan2(b.p.z - from.z, b.p.x - from.x) + (Math.random() - 0.5) * 1.2,
      r = 26 + Math.random() * 18;
    // all of a group leave for the same corner of the meadow
    if (!(S.groupT[b.g] > S.clock)) {
      let x = b.p.x + Math.cos(a) * r,
        z = b.p.z + Math.sin(a) * r;
      const l = Math.hypot(x, z);
      if (l > LIMIT - 8) {
        x *= -0.4;
        z *= -0.4;
      }
      groups[b.g] = { x, z };
      S.groupT[b.g] = S.clock + 6;
    }
    const tree = Math.random() < 0.3 && perch[(Math.random() * perch.length) | 0],
      s = tree ? { x: tree[0], z: tree[1] } : spot(groups[b.g]);
    b.tree = !!tree;
    b.to.set(s.x, height(s.x, s.z) + (tree ? tree[3] * 1.0 : 0), s.z);
    b.v.set(Math.cos(a) * 2, 2.6 + Math.random(), Math.sin(a) * 2);
  }
  // ---- leaves, seeds, insects: cards thrown about by the wind, all reckoned on the graphics chip
  const LN = small ? 180 : 300,
    lg = new THREE.InstancedBufferGeometry(),
    seed = new Float32Array(LN * 4),
    from = new Float32Array(LN * 4),
    gold = GROVES.filter(t => t[2] === 1);
  for (let i = 0; i < LN; i++) {
    for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random();
    const kind = i % 5 < 2 ? 0 : i % 5 === 2 ? 1 : 2,
      t = gold[(Math.random() * gold.length) | 0];
    from.set([t[0], height(t[0], t[1]), t[1], kind + t[3] / 100], i * 4);
  }
  lg.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
  lg.setIndex([0, 1, 2, 0, 2, 3]);
  lg.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  lg.setAttribute('home', new THREE.InstancedBufferAttribute(from, 4));
  lg.instanceCount = LN;
  const lm = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { ...u, uLive: { value: 1 }, uPx: { value: 0.002 } },
    vertexShader:
      `attribute vec4 seed, home; uniform float uT, uLive, uPx, uSnow, uWet; uniform vec3 uSunW, uSunC, uSkyC; varying vec4 vC; varying vec2 vQ, vHz; varying float vK; ${AIR} ${HAZE_V}
void main(){ float kind = floor(home.w), h = fract(home.w) * 100., A = 0.; vec3 c, x, y, col; vec3 rt = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]), up = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
 if (kind < .5) { // a leaf comes down from its tree, tumbling, further the harder it blows
  float T = 5. + 4. * seed.x, k = uT / T + seed.y, t = fract(k), r = fract(sin(floor(k) * 12.9 + seed.z * 78.2) * 43758.5), a = r * 6.283; c = home.xyz + vec3(cos(a) * h * .13, h * mix(.45, .95, seed.w) * (1. - t) * (1. + .04 * sin(t * 30.)), sin(a) * h * .13); float go = t * T * (.4 + 1.3 * uWind.z); c.xz += uWind.xy * go + vec2(-uWind.y, uWind.x) * (sin(t * 11. + r * 9.) * .8 + (r - .5) * go * .6); float s1 = uT * (3. + 4. * seed.x) + r * 6., s2 = uT * 2.3 + seed.z * 6.; x = vec3(cos(s1) * cos(s2), sin(s1), cos(s1) * sin(s2)); y = normalize(cross(x, vec3(sin(s2), .3, cos(s2)))); vec3 n = cross(x, y); float gust = airAt(home.xz).x; A = step(seed.w * .8 + .1, uWind.z * (.35 + .5 * gust)) * smoothstep(0., .05, t) * smoothstep(1., .93, t) * (1. - uGreenK);
  float sz = .026; vec3 v = normalize(c - cameraPosition); col = vec3(.62, .40, .05) * .3183 * (uSunC * (.25 + .6 * abs(dot(n, uSunW)) + .8 * pow(max(dot(v, uSunW), 0.), 4.)) + uSkyC); x *= sz; y *= sz * .9; vK = 0.; }
 else { vec3 B = vec3(18., 5., 18.); vec3 p = seed.xyz * B; if (kind < 1.5) { p += vec3(uWind.x * (.3 + uWind.z), .06 * sin(uT * .5 + seed.w * 6.), uWind.y * (.3 + uWind.z)) * uT * 1.3; vK = 1.; } else { float q = uT * (1.5 + seed.w * 2.) + seed.w * 40.; p += vec3(sin(q) + .4 * sin(q * 3.1), .5 * sin(q * 1.7) + .2 * sin(q * 4.3), cos(q * 1.2) + .4 * cos(q * 2.7)) * .28; vK = 2.; }
  c = mod(p - cameraPosition, B) - B * .5; float d = length(c); c += cameraPosition; vec3 v = (c - cameraPosition) / d; float glow = pow(max(dot(v, uSunW), 0.), 5.); float dayk = clamp(uSunC.g * .25, 0., 1.); A = smoothstep(1., 2.2, d) * smoothstep(9., 6., d) * dayk * uLive * (1. - uSnow) * (1. - uWet) * (kind < 1.5 ? .25 + glow : glow * 1.4 * (1. - smoothstep(.5, 1.2, uWind.z))); col = (uSunC * (.05 + .55 * glow) + uSkyC * .05); float sz = kind < 1.5 ? .010 : .0045; float W = max(sz, d * uPx * .8); A *= min(1., sz / W * 1.3); x = rt * W; y = up * W; }
 vec3 w = c + x * position.x + y * position.y; vC = vec4(col, A); vQ = position.xy; vHz = haze(w - cameraPosition, uSunW, 1.); gl_Position = A < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(w, 1.); }`
        .replace('uGreenK', 'uGreen')
        .replace('uniform float uT, uLive', 'uniform float uGreen, uT, uLive'),
    fragmentShader: `varying vec4 vC; varying vec2 vQ, vHz; varying float vK; ${HAZE_F}
void main(){ float r = length(vQ * vec2(1., vK < .5 ? 1. + .3 * vQ.y : 1.)), a = vK < .5 ? smoothstep(1., .85, r) : vK < 1.5 ? smoothstep(1., .0, r) * .8 + .5 * smoothstep(.35, .1, r) : smoothstep(1., .1, r); if (a < .02) discard; gl_FragColor = vec4(vC.rgb, 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHz); gl_FragColor.a = clamp(a, 0., 1.) * vC.a; }`,
  });
  const leaves = new THREE.Mesh(lg, lm);
  leaves.frustumCulled = false;
  leaves.renderOrder = 21;
  scene.add(leaves);
  // ---- another herd, far away on the open slope that belongs to the picture of the mountains
  const HN = 11,
    hg = new THREE.InstancedBufferGeometry(),
    hs = new Float32Array(HN * 4);
  for (let i = 0; i < HN; i++)
    hs.set([-50.5 + (i / HN - 0.5) * 9 + Math.random() * 0.9, -3.7 + 0.9 * Math.random(), Math.random(), Math.random() < 0.5 ? -1 : 1], i * 4);
  hg.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  hg.setIndex([0, 1, 2, 0, 2, 3]);
  hg.setAttribute('at', new THREE.InstancedBufferAttribute(hs, 4));
  hg.instanceCount = HN;
  const hm = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: u,
    vertexShader: `attribute vec4 at; uniform float uT; uniform vec3 uSunW; varying vec2 vQ; varying float vH, vG; void main(){ float go = sin(uT * .013 + at.z * 6.) * 1.1, a = radians(at.x + go), e = radians(at.y); vec3 d = vec3(cos(a) * cos(e), sin(e), sin(a) * cos(e)), s = vec3(-sin(a), 0., cos(a)); float R = 290.; vQ = position.xy; vH = smoothstep(-.2, .2, sin(uT * .11 + at.z * 20.)); vG = cos(uT * .013 + at.z * 6.) * at.w < 0. ? -1. : 1.; vec3 w = cameraPosition + d * R + s * position.x * vG * 1.45 + vec3(0., position.y * 2.1, 0.); vec4 p = projectionMatrix * viewMatrix * vec4(w, 1.); gl_Position = p.xyww; }`,
    fragmentShader: `varying vec2 vQ; varying float vH, vG; uniform vec3 uSunC, uSkyC; uniform float uHaze; uniform vec4 uMist; ${HAZE_F}
float ell(vec2 p, vec2 c, vec2 r){ return smoothstep(1.15, .85, length((p - c) / r)); }
void main(){ vec2 p = vQ; vec2 h = mix(vec2(.82, .84), vec2(.80, .16), vH); float body = ell(p, vec2(-.05, .60), vec2(.56, .17)), neck = 0.; for (int i = 0; i < 4; i++) neck = max(neck, ell(p, mix(vec2(.42, .64), h, float(i) / 3.), vec2(.10, .09))); float legs = step(p.y, .55) * max(max(smoothstep(.05, .02, abs(p.x + .5)), smoothstep(.05, .02, abs(p.x + .40))), max(smoothstep(.05, .02, abs(p.x - .32)), smoothstep(.05, .02, abs(p.x - .42)))); float a = max(max(body, neck), legs); if (a < .05) discard; vec3 c = mix(vec3(.34, .235, .14), vec3(.10, .062, .036), clamp(neck + legs, 0., 1.)); c = mix(c, vec3(.55, .46, .32), smoothstep(-.50, -.58, p.x) * body); gl_FragColor = vec4(c * .3183 * (uSunC * .55 + uSkyC), 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 float hz = 1. - exp(-pow(290. * uHaze, 1.4) - uMist.x * 40.); gl_FragColor.rgb = hazed(gl_FragColor.rgb, vec2(hz, 0.)); gl_FragColor.a = a; }`,
  });
  const herd = new THREE.Mesh(hg, hm);
  herd.frustumCulled = false;
  herd.renderOrder = 9.5;
  scene.add(herd);

  const S = {
    clock: 0,
    groupT: [0, 0, 0],
    birds,
    objects: [flock, leaves, herd],
    thin(on) {
      lg.instanceCount = on ? LN >> 1 : LN;
    },
    // who = everybody the birds might be afraid of: [{x, z, v}]
    update(dt, cam, who, sky) {
      S.clock += dt;
      lm.uniforms.uPx.value = sky.uniforms ? (2 * Math.tan((cam.fov * Math.PI) / 360)) / Math.max(1, innerHeight) : 0.002;
      lm.uniforms.uLive.value = clamp(1 - sky.now.rain * 3, 0, 1);
      const night = sky.dark > 0.6;
      let up = 0;
      for (const b of birds) {
        b.t += dt;
        b.ph += dt;
        let flap = 0,
          open = 1,
          nose = 0,
          roll = 0;
        if (b.kind === 2) {
          // the hawk hangs in wide circles and gives a few beats now and then
          const a = S.clock * 0.13 + 1,
            r = 34 + 9 * Math.sin(S.clock * 0.05);
          b.p.set(Math.cos(a) * r - 6, 33 + 7 * Math.sin(S.clock * 0.07), Math.sin(a) * r + 4);
          b.yaw = -a;
          const beat = Math.sin(S.clock * 0.35) > 0.86;
          flap = beat ? Math.sin(b.ph * 15) * 0.5 : 0.16 + 0.03 * Math.sin(b.ph * 1.3);
          roll = 0.3;
          open = night || sky.now.rain > 0.5 ? 0 : 1;
          if (!open) b.p.y = -60;
        } else if (b.mode === 'feed' || b.mode === 'perch') {
          open = 0;
          const gy = b.mode === 'perch' ? b.to.y : height(b.p.x, b.p.z);
          // hop a little, peck a little, look up a little
          const c = (b.ph * 0.45 + b.i * 0.37) % 1,
            hop = b.mode === 'feed' && c < 0.12;
          if (hop) {
            b.p.x += Math.sin(b.yaw) * dt * 0.8;
            b.p.z += Math.cos(b.yaw) * dt * 0.8;
          } else if (c > 0.97) b.yaw += (Math.random() - 0.5) * 12 * dt;
          b.p.y = gy + 0.16 + (hop ? Math.abs(Math.sin(c * 52)) * 0.05 : 0);
          b.nod += ((b.mode === 'feed' && c > 0.3 && c < 0.72 ? 0.75 + 0.35 * Math.sin(b.ph * 9) : -0.2) - b.nod) * Math.min(1, dt * 9);
          nose = b.nod;
          for (const w of who) {
            const q = Math.hypot(w.x - b.p.x, w.z - b.p.z);
            if (q < 6.5 + Math.min(10, (w.v || 0) * 1.3) && (b.mode === 'feed' || w.v > 5) && Math.random() < dt * 7) {
              fly(b, w, S);
              up++;
              break;
            }
          }
          if (b.mode !== 'fly' && b.t > 45 && Math.random() < dt * 0.03) fly(b, { x: b.p.x + Math.random() - 0.5, z: b.p.z + Math.random() - 0.5 }, S);
        } else {
          // up steeply, across, then down with set wings
          d.subVectors(b.to, b.p);
          const far = Math.hypot(d.x, d.z),
            want = clamp(b.up * ss(0, 16, far), 0, 12),
            gy = height(b.p.x, b.p.z);
          d.y = b.to.y + want - b.p.y;
          const sp = 8.5 * ss(-1, 7, far) + 1.2;
          d.normalize().multiplyScalar(sp);
          b.v.x += (d.x - b.v.x) * Math.min(1, dt * 1.6);
          b.v.z += (d.z - b.v.z) * Math.min(1, dt * 1.6);
          b.v.y += (d.y * 0.9 + (b.t < 0.8 ? 2 : 0) - b.v.y) * Math.min(1, dt * 2.4);
          b.p.addScaledVector(b.v, dt);
          if (b.p.y < gy + 0.2) b.p.y = gy + 0.2;
          let y = Math.atan2(b.v.x, b.v.z) - b.yaw;
          y -= Math.round(y / 6.2831853) * 6.2831853;
          b.yaw += y * Math.min(1, dt * 5);
          b.roll += (clamp(-y * 1.4, -0.8, 0.8) - b.roll) * Math.min(1, dt * 4);
          roll = b.roll;
          const glide = far < 11 && b.v.y < 0 && Math.sin(b.ph * 1.7) > -0.3;
          flap = glide ? 0.25 : Math.sin(b.ph * (b.kind ? 30 : 23)) * (b.t < 1.2 ? 1 : 0.72) + 0.12;
          nose = -clamp(b.v.y * 0.09, -0.5, 0.6) - (far < 2 ? 0.5 : 0);
          open = Math.min(1, b.t * 6);
          if (far < 0.7 && b.p.y < b.to.y + 0.7) {
            b.mode = b.tree ? 'perch' : 'feed';
            b.t = 0;
          }
        }
        b.open += (open - b.open) * Math.min(1, dt * 12);
        at.setXYZW(b.i, b.p.x, b.p.y, b.p.z, b.yaw);
        how.setXYZW(b.i, flap, b.open, nose, roll);
      }
      at.needsUpdate = how.needsUpdate = true;
      herd.visible = !night;
      return up; // how many took off in this very moment
    },
  };
  return S;
}
