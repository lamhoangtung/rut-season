// Trees. The woods around the meadow are pictures taken from eight sides, once by sunlight and once by skylight, so that any hour can be
// laid over them. The trees you can walk up to are built from trunks and photographed branches; far away they turn into pictures too.
import * as THREE from 'three';
import { SUN, MASK_SIZE, uniforms as U, HAZE_V, HAZE_F, AIR, RELIT, SUMMER, NIGHT, early } from './light.js';
import { height } from './land.js';
import { clamp } from './elk-math.js';
const V3 = THREE.Vector3;
const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296;
const SWAP = [35, 40, 45]; // the picture of a built tree fades in up to the second distance, the tree itself fades out up to the third

// list: {x, z, h, kind (row of the picture), lum, lit (0 = in the shade of others), near (1 = is a built tree when close)}
export function treeCards(list, T) {
  const g = new THREE.InstancedBufferGeometry(),
    p = [],
    ix = [],
    N = 4;
  for (let j = 0; j <= N; j++) for (const e of [-0.5, 0.5]) p.push(e, j / N, 0);
  for (let j = 0; j < N; j++) ix.push(j * 2, j * 2 + 1, j * 2 + 3, j * 2, j * 2 + 3, j * 2 + 2);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  const a = new Float32Array(list.length * 4),
    b = new Float32Array(list.length * 4);
  list.forEach((t, i) => {
    a.set([t.x, height(t.x, t.z) - 0.15, t.z, t.h], i * 4);
    // after the point: how much broader than its picture a built tree is, and whether its top is broken off
    b.set([t.kind + (t.near ? clamp((t.wide ?? 1) - 0.8, 0, 0.9) : 0), t.lum, t.lit ?? 1, t.near ? (t.torn ? 1.4 : 1) : 0], i * 4);
  });
  g.setAttribute('at', new THREE.InstancedBufferAttribute(a, 4));
  g.setAttribute('kd', new THREE.InstancedBufferAttribute(b, 4));
  g.instanceCount = list.length;
  const uniforms = { ...U, tC: { value: T.trees }, tL: { value: T.treesL }, uGain: { value: T.gain * 1.12 }, uEye: { value: new V3(-31, 0.6, 2) } },
    // view = true: as seen in the game. false: laid out all around the creek, colour or coverage, for the water to mirror
    make = pan =>
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        uniforms,
        toneMapped: !pan,
        vertexShader: `attribute vec4 at, kd; varying vec2 vUv, vHz; varying vec3 vK, vR; varying vec4 vL; uniform vec3 uSunW, uEye; uniform float uT; ${AIR} ${HAZE_V}
      void main(){ vec3 eye = ${pan ? 'uEye' : 'cameraPosition'}; vec2 f = normalize(eye.xz - at.xz); vec2 ga = airAt(at.xz); float y = position.y, dist = distance(eye.xz, at.xz), h1 = fract(sin(dot(at.xz, vec2(12.99, 78.23))) * 43758.5), h2 = fract(h1 * 57.3), row = floor(kd.x + .001), fir = 1. - step(2.5, row) * step(row, 4.5), nigh = step(.5, kd.w);
       // no two firs alike: some broad, some ragged, now and then one that has lost its top
       float wide = mix(1., nigh > .5 ? .8 + fract(kd.x + .001) : mix(.92, 1.55, h2 * h2), fir), torn = nigh > .5 ? step(.2, fract(kd.w)) : step(.86, h1); fir *= step(row, 2.5); vR = vec3(h1 * 7., fir * (nigh > .5 ? torn * .8 : mix(.1, 1., fract(h1 * 9.7))), torn * fir > .5 ? mix(.78, .92, h2) : 2.);
       vec3 p = at.xyz + vec3(f.y, 0., -f.x) * (position.x * at.w * .5 * wide) + vec3(0., y * at.w, 0.); p.xz += uWind.xy * (ga.x - .3) * uWind.z * y * y * at.w * .012;
       float a = fract(atan(f.x, f.y) / 6.2831853 + 1.) * 8.; vUv = vec2(position.x + .5, y); vK = vec3(floor(a), smoothstep(.25, .75, fract(a)), row); vL = vec4(kd.y, kd.z * ga.y, kd.w > .5 ? smoothstep(${SWAP[0].toFixed(1)}, ${SWAP[1].toFixed(1)}, dist) : 1., 0.); vHz = haze(p - eye, uSunW, 1.15);
       ${
         pan
           ? 'float c = atan(-f.y, -f.x), e = degrees(atan(p.y - eye.y, dist)); c += position.x * at.w * .5 * wide / dist; vL.z = 1.; gl_Position = vec4(c / 3.14159265, (e + 4.) / 20. - 1., clamp(dist / 300., 0., 1.) * 2. - 1., 1.);'
           : 'gl_Position = vL.z < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.);'
       } }`,
        fragmentShader: `varying vec2 vUv, vHz; varying vec3 vK, vR; varying vec4 vL; uniform sampler2D tC, tL, uN; uniform float uGain, uSnow, uWet; uniform vec3 uSunC, uSkyC; ${RELIT} ${NIGHT} ${SUMMER} ${HAZE_F}
      // the number of the view arrives as 7.9999 in some pixels: round it, or they look past the end of the row
      vec2 cell(float k){ return vec2((mod(floor(k + .5), 8.) + clamp(vUv.x, .004, .996)) / 8., 1. - (vK.z + 1. - clamp(vUv.y, .003, .997)) / ${T.rows.toFixed(1)}); }
      void main(){ vec2 a = cell(vK.x), b = cell(vK.x + 1.), s = vec2(.125, 1. / ${T.rows.toFixed(1)}), dx = dFdx(vUv) * s, dy = dFdy(vUv) * s; vec4 c = vec4(0.); vec2 l = vec2(0.); if (vK.y < .99) { c += textureGrad(tC, a, dx, dy) * (1. - vK.y); l += textureGrad(tL, a, dx, dy).rg * (1. - vK.y); } if (vK.y > .01) { c += textureGrad(tC, b, dx, dy) * vK.y; l += textureGrad(tL, b, dx, dy).rg * vK.y; }
       float al = clamp((c.a - .36) / max(fwidth(c.a), .10) + .5, 0., 1.); if (vL.z < 1.) al *= clamp((vL.z * .8 + .1 - texture2D(uN, vUv * vec2(1.6, 3.)).r) * 120., 0., 1.); if (vR.y > 0.) { // boughs of a spruce, storey by storey: some are short, but the trunk is always covered. A broken top leaves a dead spike
         float off = abs(vUv.x - .5), g = texture2D(uN, vec2(vR.x + (vUv.x > .5 ? .31 : 0.), (vUv.y + off * .3) * 3.6 + vR.x)).g; al *= clamp((1.2 - vR.y * .85 * smoothstep(.42, .60, g) - off / (mix(.24, .42, vK.z * .5) * (1.04 - vUv.y))) * 7., 0., 1.) * clamp((vR.z + (off < .011 ? .06 : .05 * g - .3 * off) - vUv.y) * 60., 0., 1.); }
       if (al < .06) discard; // bough by bough, not as a mist of dots
      ${
        pan === 1
          ? 'gl_FragColor = vec4(c.rgb * vL.x, 1.);'
          : pan === 2
            ? 'gl_FragColor = vec4(1., l.r * vL.y, 0., 1.);'
            : `vec3 k = nightly(summer(c.rgb)) * uGain * vL.x; k *= 1. + .75 * smoothstep(.10, .02, dot(k, vec3(.3, .6, .1))); k = relit(k, l.r) * (1. - .25 * uWet) * mix(vec3(1.), mix(uSkyK / max(uSkyK + uSunK, 1e-3), vec3(1.), vL.y), l.r); float sn = uSnow * smoothstep(.30, .75, l.g + uSnow * .30 - .12); k = mix(k, vec3(.80, .84, .90) * .3183 * (uSunC * l.r * vL.y * .7 + uSkyC * .95), sn * .85); gl_FragColor = vec4(k, 1.);
       #include <tonemapping_fragment>
       #include <colorspace_fragment>
       gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHz); gl_FragColor.a = al;`
      } }`,
      }),
    m = make(0);
  m.alphaToCoverage = true;
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 4;
  // nearest first, so the ones behind cost nothing
  const src = { a: a.slice(), b: b.slice() },
    ord = list.map((_, i) => i),
    D = new Float32Array(list.length);
  o.userData.sort = c => {
    for (let i = 0; i < D.length; i++) D[i] = (src.a[i * 4] - c.x) ** 2 + (src.a[i * 4 + 2] - c.z) ** 2;
    ord.sort((p, q) => D[p] - D[q]);
    ord.forEach((k, i) => {
      for (let e = 0; e < 4; e++) {
        a[i * 4 + e] = src.a[k * 4 + e];
        b[i * 4 + e] = src.b[k * 4 + e];
      }
    });
    g.attributes.at.needsUpdate = g.attributes.kd.needsUpdate = true;
  };
  // the woods as the water sees them: drawn once, all the way round
  o.userData.panorama = renderer => {
    const S = new THREE.Scene(),
      cam = new THREE.Camera(),
      tone = renderer.toneMapping,
      out = [];
    S.background = new THREE.Color(0, 0, 0);
    renderer.toneMapping = THREE.NoToneMapping;
    for (const k of [1, 2]) {
      const rt = new THREE.WebGLRenderTarget(1024, 160, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }),
        q = new THREE.Mesh(g, make(k));
      rt.texture.wrapS = THREE.RepeatWrapping;
      q.frustumCulled = false;
      S.add(q);
      renderer.setRenderTarget(rt);
      renderer.render(S, cam);
      S.remove(q);
      q.material.dispose();
      out.push(rt.texture);
    }
    renderer.setRenderTarget(null);
    renderer.toneMapping = tone;
    return out;
  };
  return o;
}

// long shadows of everything that stands, laid flat on the meadow once
export function shadowMask(renderer, trees, T, blobs, size) {
  const S = new THREE.Scene(),
    cam = new THREE.OrthographicCamera(-MASK_SIZE / 2, MASK_SIZE / 2, MASK_SIZE / 2, -MASK_SIZE / 2, -1, 1),
    rt = new THREE.WebGLRenderTarget(size, size, {
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
      depthBuffer: false,
    }),
    k = -1 / SUN.y,
    L = new V3(SUN.x * k, 0, SUN.z * k),
    side = new V3(-SUN.z, 0, SUN.x).normalize();
  S.background = new THREE.Color(1, 1, 1);
  const p = [],
    uv = [],
    ix = [],
    q = [],
    view = Math.round(((Math.atan2(SUN.x, SUN.z) / 6.2831853 + 1) % 1) * 8) % 8;
  const quad = (x, y, z, h, w, u0, v0, u1, v1, a) => {
    const n = p.length / 3;
    for (const [e, t] of [
      [-1, 0],
      [1, 0],
      [1, 1],
      [-1, 1],
    ]) {
      p.push(x + L.x * (y + t * h) + side.x * e * w, z + L.z * (y + t * h) + side.z * e * w, 0);
      uv.push(e < 0 ? u0 : u1, t ? v1 : v0);
      q.push(a);
    }
    ix.push(n, n + 1, n + 2, n, n + 2, n + 3);
  };
  for (const t of trees)
    quad(
      t.x,
      height(t.x, t.z),
      t.z,
      t.h,
      t.h * 0.25,
      view / 8,
      1 - (t.kind + 1) / T.rows,
      (view + 1) / 8,
      1 - t.kind / T.rows,
      t.kind === 3 || t.kind === 4 ? 2 : 1,
    );
  for (const b of blobs) quad(b.x, height(b.x, b.z), b.z, b.h, b.w, -2, 0, 2, 1, b.k ?? 0.8);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('q', new THREE.Float32BufferAttribute(q, 1));
  g.setIndex(ix);
  const m = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    depthTest: false,
    depthWrite: false,
    blending: THREE.MultiplyBlending,
    transparent: true,
    toneMapped: false,
    uniforms: { tC: { value: T.trees } },
    vertexShader:
      'attribute float q; varying vec2 u; varying float k; void main(){ u = uv; k = q; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
    fragmentShader:
      'varying vec2 u; varying float k; uniform sampler2D tC; void main(){ float a = k > .9 ? smoothstep(.15, .6, texture2D(tC, u, -1.).a) * (k > 1.5 ? .80 : .96) : k * smoothstep(1., .45, abs(u.x) * .5 + max(0., u.y - .6) * 1.2); gl_FragColor = vec4(vec3(1. - a), 1.); }',
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  S.add(o);
  const tone = renderer.toneMapping;
  renderer.toneMapping = THREE.NoToneMapping;
  renderer.setRenderTarget(rt);
  renderer.render(S, cam);
  renderer.setRenderTarget(null);
  renderer.toneMapping = tone;
  g.dispose();
  m.dispose();
  return rt.texture;
}
// does the sun reach this place, h metres up, past all those trees?
export function sunlit(x, z, h, trees, me) {
  const l = Math.hypot(SUN.x, SUN.z),
    dx = SUN.x / l,
    dz = SUN.z / l,
    up = SUN.y / l;
  let s = 1;
  for (const t of trees) {
    if (t === me) continue;
    const a = (t.x - x) * dx + (t.z - z) * dz;
    if (a < 1 || a > 90) continue;
    const b = Math.abs((t.x - x) * dz - (t.z - z) * dx),
      over = (h + a * up) / t.h; // how high up the other tree the ray passes
    if (over < 1 && b < t.h * 0.16 * (1.1 - over * 0.8)) s *= 0.45;
  }
  return Math.max(0.12, s);
}

// ---- trees you can walk up to, ten units tall; a branch or a twig is a small bent card cut from the picture of plants
class Bag {
  p = [];
  n = [];
  uv = [];
  k = []; // what it is (0 bark, 1 needles, 2 leaves), how freely it swings, shade inside the crown, own phase
  ix = [];
  v(p, n, u, v, k) {
    this.p.push(p.x, p.y, p.z);
    this.n.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.k.push(...k);
    return this.p.length / 3 - 1;
  }
  tube(P, R, sides, ph) {
    const base = this.p.length / 3,
      n = new V3(),
      q = new V3();
    let run = 0;
    P.forEach((c, i) => {
      if (i) run += c.distanceTo(P[i - 1]);
      for (let s = 0; s <= sides; s++) {
        const a = (s / sides) * 6.2831853;
        n.set(Math.cos(a), 0, Math.sin(a));
        this.v(q.copy(c).addScaledVector(n, R[i]), n, s / sides, run, [0, c.y / 10, 1, ph]);
      }
    });
    for (let i = 0; i < P.length - 1; i++)
      for (let s = 0; s < sides; s++) {
        const a = base + i * (sides + 1) + s;
        this.ix.push(a, a + sides + 1, a + 1, a + 1, a + sides + 1, a + sides + 2);
      }
  }
  // root, direction it grows in, direction of its width, length, width, cell [u0, v0, u1, v1], turned = picture grows along u
  card(o, d, w, L, W, c, turned, droop, k, mid, n = 2) {
    const base = this.p.length / 3,
      q = new V3(),
      N = new V3();
    for (let i = 0; i <= n; i++)
      for (const e of [-0.5, 0.5]) {
        const t = i / n;
        q.copy(o)
          .addScaledVector(d, L * t)
          .addScaledVector(w, W * e);
        q.y -= droop * t * t * L;
        N.copy(q)
          .sub(mid)
          .setY((q.y - mid.y) * 0.35 + 0.8)
          .normalize();
        const [u, v] = turned ? [t, e + 0.5] : [e + 0.5, t];
        this.v(q, N, c[0] + (c[2] - c[0]) * u, c[1] + (c[3] - c[1]) * v, [k[0], k[1] * (0.4 + 0.6 * t), k[2] + (1 - k[2]) * t, k[3]]);
      }
    for (let i = 0; i < n; i++) {
      const a = base + i * 2;
      this.ix.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  geo() {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('kd', new THREE.Float32BufferAttribute(this.k, 4));
    g.setIndex(this.ix);
    return g;
  }
}
const BRANCH = [
    [0.004, 0.004, 0.496, 0.121],
    [0.504, 0.004, 0.996, 0.121],
  ],
  TWIG = [22, 23, 24].map(i => [((i % 4) + 0.01) / 4, 1 - (Math.floor(i / 4) + 0.99) / 8, ((i % 4) + 0.99) / 4, 1 - (Math.floor(i / 4) + 0.02) / 8]);
// ragged: broad, with missing boughs and a top that broke off in some winter
function spruce(seed, whorls, ragged) {
  const R = rng(seed),
    B = new Bag(),
    P = [],
    Q = [],
    o = new V3(),
    d = new V3(),
    w = new V3(),
    mid = new V3();
  for (let i = 0; i <= 8; i++) {
    P.push(new V3(0.03 * Math.sin(i * 1.3), (i / 8) * 9.9 - 0.2, 0.03 * Math.cos(i)));
    Q.push(0.15 * (1 - (i / 8) * 0.95) + (i ? 0 : 0.05));
  }
  if (ragged) for (const i of [7, 8]) (P[i].y = i === 7 ? 8.3 : 8.75), (P[i].x += 0.05 * (i - 6)), (Q[i] = i === 7 ? 0.045 : 0.022);
  B.tube(P, Q, 7, 0);
  for (let j = 0; j < whorls; j++) {
    const t = 0.045 + 0.93 * (j / (whorls - 1)) ** 0.92,
      reach = (2.15 * (1 - t) ** (ragged ? 0.62 : 0.82) + 0.1) * (ragged ? 0.72 + 0.62 * R() : 0.85 + 0.3 * R()),
      m = t > 0.85 ? 4 : t > 0.5 ? 7 : 8,
      turn = R() * 6.28,
      bald = R() * 6.28; // the side where this storey has lost its boughs
    if (ragged && t > 0.86) break;
    for (let i = 0; i < m; i++) {
      const a = turn + ((i + R() * 0.7) / m) * 6.28,
        L = reach * (0.75 + 0.45 * R()) * (ragged && Math.cos(a - bald) > 0.45 ? 0.34 : 1),
        rise = 0.1 - 0.42 * (1 - t) + 0.5 * Math.max(0, t - 0.75) + (R() - 0.5) * 0.18;
      o.set(0, t * 9.8 + (R() - 0.5) * 0.2, 0);
      d.set(Math.cos(a), rise, Math.sin(a)).normalize();
      mid.set(0, o.y - L * 0.5, 0);
      const c = BRANCH[(R() * 2) | 0],
        ph = R(),
        k = [1, 0.35 + 0.65 * (1 - t), 0.34, ph];
      // one card lies across the branch, one hangs from it, so that it has body from every side
      const roll = (R() - 0.5) * 0.9;
      w.set(-Math.sin(a) * Math.cos(roll), Math.sin(roll), Math.cos(a) * Math.cos(roll));
      B.card(o, d, w, L, L * 0.5, c, true, 0.12, k, mid);
      const s = R() < 0.5 ? 1 : -1;
      w.set(-Math.sin(a) * 0.6 * s, 0.8, Math.cos(a) * 0.6 * s).normalize();
      o.y -= L * 0.05;
      B.card(o, d, w, L * 0.94, L * 0.34, c, true, 0.16, k, mid);
    }
  }
  return B.geo();
}
function aspen(seed) {
  const R = rng(seed),
    B = new Bag(),
    P = [],
    Q = [],
    bx = R() * 6,
    axis = t => new V3(0.22 * Math.sin(t * 3.1 + bx) * t + 0.1 * Math.sin(t * 7 + bx), t * 9.6 - 0.2, 0.2 * Math.cos(t * 2.7 + bx) * t);
  for (let i = 0; i <= 12; i++) {
    P.push(axis(i / 12));
    Q.push(0.105 * (1 - (i / 12) * 0.86) + (i ? 0 : 0.035));
  }
  B.tube(P, Q, 9, 0);
  const o = new V3(),
    d = new V3(),
    w = new V3(),
    mid = new V3(),
    limbs = [];
  for (let i = 0; i < 17; i++) {
    const t = 0.36 + 0.56 * (i / 16) + (R() - 0.5) * 0.03,
      a = i * 2.4 + R(),
      L = (1.5 * Math.sin(Math.min(1, (1.03 - t) * 1.9) * 1.5) + 0.25) * (0.75 + 0.5 * R()),
      s = axis(t),
      e = s.clone().add(new V3(Math.cos(a) * L, L * (0.45 + 0.4 * R()), Math.sin(a) * L)),
      m = s.clone().lerp(e, 0.5);
    m.y -= 0.08 * L;
    B.tube([s, m, e], [0.032 * (1.15 - t), 0.02 * (1.15 - t), 0.005], 4, R());
    limbs.push([s, m, e]);
  }
  for (const [s, m, e] of limbs)
    for (let i = 0; i < 26; i++) {
      const u = 0.2 + 0.86 * R(),
        a = R() * 6.28,
        z = 0.29 + 0.32 * R();
      u < 0.5 ? o.lerpVectors(s, m, u * 2) : o.lerpVectors(m, e, Math.min(1, u * 2 - 1));
      o.x += (R() - 0.5) * 0.8;
      o.z += (R() - 0.5) * 0.8;
      o.y += (R() - 0.55) * 0.85;
      // every which way, so that from any side enough of them are seen flat on
      d.set(Math.cos(a) * 0.8, 1.7 * R() - 0.45, Math.sin(a) * 0.8).normalize();
      w.set(R() - 0.5, R() - 0.5, R() - 0.5)
        .cross(d)
        .normalize();
      mid.set(0, 6.4, 0);
      B.card(o, d, w, z * 1.15, z * 1.15, TWIG[(R() * 3) | 0], false, 0, [2, 1, 0.55, R()], mid, 1);
    }
  return B.geo();
}

// list: {x, z, h, kind 0 spruce / 1 aspen, lit}
export const builtTrees = early(() => [spruce(5, 30), spruce(23, 30, true), aspen(7), aspen(31)]);
export function nearTrees(list, T, u) {
  const [a, b, c, d] = builtTrees(),
    sets = [
      { geo: a, of: list.filter((t, i) => t.kind === 0 && !t.torn) },
      { geo: b, of: list.filter((t, i) => t.kind === 0 && t.torn) },
      { geo: c, of: list.filter((t, i) => t.kind === 1 && i % 2 === 0) },
      { geo: d, of: list.filter((t, i) => t.kind === 1 && i % 2 === 1) },
    ],
    m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      uniforms: { ...u, tP: { value: T.plants }, tB: { value: T.log } },
      vertexShader: `attribute vec4 kd, at, st; varying vec4 vK, vS; varying vec3 vN, vW, vO; varying vec2 vUv, vHz; uniform vec3 uSunW; uniform float uT; ${AIR} ${HAZE_V}
void main(){ float dist = distance(cameraPosition.xz, at.xz), k = 1. - smoothstep(${SWAP[1].toFixed(1)}, ${SWAP[2].toFixed(1)}, dist); if (k < .01) { gl_Position = vec4(2., 2., 2., 1.); return; } float s = at.w * .1, r = fract(st.w) * 6.283, cr = cos(r), sr = sin(r); vec3 p = position; if (kd.x > .5) p.xz *= .8 + floor(st.w) * .1; p.xz = mat2(cr, sr, -sr, cr) * p.xz; vec3 n = normal; n.xz = mat2(cr, sr, -sr, cr) * n.xz; vec2 ga = airAt(at.xz); float y = position.y * .1, g = (ga.x - .25) * uWind.z;
 p.xz += uWind.xy * g * y * y * .55; float ph = kd.w * 6.283 + position.y; if (kd.x > .5) { float f = kd.y * uWind.z; p.y += f * .07 * sin(uT * (kd.x > 1.5 ? 2.6 : 1.7) + ph) * (.4 + ga.x); p.xz += uWind.yx * vec2(-1., 1.) * f * .05 * sin(uT * 2.1 + ph * 1.7); if (kd.x > 1.5) p += n * .035 * sin(uT * 9. + ph * 5. + position.x * 9.) * (.3 + ga.x * uWind.z); }
 // somebody rubs against it: the whole tree whips to and fro and calms down
 p.xz += st.x * vec2(sin(uT * 17.), cos(uT * 14.3)) * y * (.35 + y) * .9; vec3 w = at.xyz + p * s; vK = kd; vS = vec4(st.y, st.z * ga.y, k, position.y * s); vN = n; vW = w; vO = position; vUv = uv; vHz = haze(w - cameraPosition, uSunW, 1.); gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }`,
      fragmentShader: `varying vec4 vK, vS; varying vec3 vN, vW, vO; varying vec2 vUv, vHz; uniform sampler2D tP, tB, uN; uniform vec3 uSunW, uSunC, uSkyC; uniform float uSnow, uWet; ${NIGHT} ${SUMMER} ${HAZE_F}
void main(){ vec3 v = normalize(vW - cameraPosition), n = normalize(vN), c; float a = 1., nl = dot(n, uSunW), sun, ao = vK.z, back = pow(max(dot(v, uSunW), 0.), 3.), up = n.y;
 if (vK.x > .5) { vec4 t = texture2D(tP, vUv, -.6); if (vK.x < 1.5) t.a -= .02 + .55 * texture2D(uN, vUv * vec2(3., 12.)).g; float flat1 = abs(dot(normalize(cross(dFdx(vW), dFdy(vW))), v)); a = clamp((t.a - .36) / max(fwidth(t.a), .10) + .5, 0., 1.) * smoothstep(.10, .34, flat1); c = nightly(summer(t.rgb)) * .62; if (vK.x > 1.5) { c *= mix(vec3(.80, .66, .55), vec3(1.10, 1.14, 1.25), fract(vK.w * 7.3)); sun = .34 + .42 * max(nl, 0.) + .75 * back; ao = mix(.6, 1., ao); } else { c *= vec3(1.62, 1.42, 1.12) * (.8 + .4 * fract(vK.w * 5.1)); sun = smoothstep(-.35, .9, nl) * .78 * mix(.35, 1., ao) + .22 * back * ao; } }
 else { vec2 q = vec2(vUv.x, vUv.y); float g = texture2D(uN, vec2(q.x * .5, q.y * .35)).g, h = texture2D(uN, vec2(q.x * .35 + .2, q.y * 1.9)).g, f = texture2D(uN, vec2(q.x * 1.5, q.y * .5)).b; if (vS.x < 0.) { // the pale bark of aspens with its dark scars
   c = mix(vec3(.50, .49, .40), vec3(.60, .60, .53), g); c = mix(c, vec3(.42, .43, .28), smoothstep(.5, .7, texture2D(uN, vec2(q.x * .25 + .6, q.y * .11)).r) * .6); float scar = smoothstep(.62, .70, h * .75 + g * .25) + smoothstep(.66, .72, texture2D(uN, vec2(q.x * .5 + .4, q.y * .75)).r); c = mix(c, vec3(.035, .032, .028), clamp(scar, 0., 1.) * .9); c = mix(c, vec3(.085, .078, .066), smoothstep(1.1, .1, vS.w + g * .8 - .4) * .85); }
  else c = texture2D(tB, vec2(q.x * .8, q.y * .55)).rgb * vec3(1.05, .92, .82) + .012; float rub = abs(vS.x) - (vS.x < 0. ? 1. : 0.), bare = smoothstep(.0, .12, rub - .25 - .75 * g + .35 * h) * smoothstep(.35, .6, vS.w) * smoothstep(1.95, 1.6, vS.w); c = mix(c, mix(vec3(.46, .235, .095), vec3(.62, .42, .21), f * .6 + h * .5), bare); sun = max(nl, 0.) * (vS.x < 0. ? 1. : .5); ao = .55 + .45 * smoothstep(0., .8, vS.w); }
 if (vS.z < 1.) a *= clamp((vS.z * .8 + .1 - texture2D(uN, vec2(vO.x + vO.z, vO.y) * .16).r) * 120., 0., 1.); if (a < .08) discard; c *= 1. - .3 * uWet * (vK.x < .5 ? 1.5 : 1.); float s = uSnow * smoothstep(.15, .7, up * .8 + uSnow * .12 + (texture2D(uN, vW.xz * .7 + vW.y * .4).g - .5) * 1.2 - (vK.x > .5 && vK.x < 1.5 ? .16 : 0.)) * (vK.x > .5 ? smoothstep(.2, .7, ao) : .5); c = mix(c, vec3(.80, .84, .90), s * (vK.x > 1.5 ? .38 : .68));
 gl_FragColor = vec4(c * .3183 * (uSunC * sun * vS.y + (uSkyC * (.62 + .38 * up) + vec3(.55, .42, .22) * uSunC.g * .10) * ao * 1.05), 1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 gl_FragColor.rgb = hazed(gl_FragColor.rgb, vHz); gl_FragColor.a = a; }`,
    });
  m.alphaToCoverage = true;
  const objects = [],
    R = rng(9);
  for (const s of sets) {
    if (!s.of.length) continue;
    // what is known of every tree. st: shaking, bark rubbed off (below zero: an aspen, counted from -1), sunlight that reaches it, turn
    s.of.forEach(
      t =>
        (t.own = {
          at: [t.x, height(t.x, t.z), t.z, t.h],
          st: [0, t.kind ? -1 : 0, t.lit ?? 1, R() * 0.999 + Math.round(clamp((t.wide ?? 1) - 0.8, 0, 0.9) * 10)],
        }),
    ); // before the point: how broad
    const at = new THREE.InstancedBufferAttribute(new Float32Array(s.of.flatMap(t => t.own.at)), 4),
      st = new THREE.InstancedBufferAttribute(new Float32Array(s.of.flatMap(t => t.own.st)), 4);
    at.setUsage(THREE.DynamicDrawUsage);
    st.setUsage(THREE.DynamicDrawUsage);
    s.geo.setAttribute('at', at);
    s.geo.setAttribute('st', st);
    s.geo.instanceCount = s.of.length;
    const o = new THREE.Mesh(s.geo, m);
    o.frustumCulled = false;
    o.renderOrder = 0.5;
    objects.push(o);
    s.o = o;
  }
  const set = (t, k, v) => (t.own.st[k] = v),
    ball = new THREE.Sphere(),
    fr = new THREE.Frustum(),
    pm = new THREE.Matrix4();
  return {
    objects,
    set,
    // only trees that are near and in view are drawn; at the very start all of them, so that no shader has to be built later
    cull(cam, all) {
      fr.setFromProjectionMatrix(pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
      for (const s of sets) {
        if (!s.o) continue;
        const { at, st } = s.geo.attributes;
        let n = 0;
        for (const t of s.of) {
          if (!all) {
            if (Math.hypot(t.x - cam.position.x, t.z - cam.position.z) > SWAP[2]) continue;
            ball.center.set(t.x, t.own.at[1] + t.h * 0.5, t.z);
            ball.radius = t.h * 0.64 + 0.5;
            if (!fr.intersectsSphere(ball)) continue;
          }
          for (let k = 0; k < 4; k++) {
            at.array[n * 4 + k] = t.own.at[k];
            st.array[n * 4 + k] = t.own.st[k];
          }
          n++;
        }
        s.o.visible = n > 0;
        s.geo.instanceCount = n;
        at.needsUpdate = st.needsUpdate = n > 0;
      }
    },
  };
}
