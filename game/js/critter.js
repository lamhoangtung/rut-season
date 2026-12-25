// The body of an animal the size of a boot: a few bones, legs that reach for the ground, and a coat of short hair or feathers.
// The big rig of the elk would be far too much for a hare. Here a gait is four moments in a stride: a foot that is down stays where it is
// in the world, a foot in the air flies to where the body will need it. Who does what and when is in small.js.
import * as THREE from 'three';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { plainMaterial, makeCoat, covered } from './coat.js';
import { bytes } from './graze-model.js';
const V3 = THREE.Vector3,
  Q4 = THREE.Quaternion,
  AX = new V3(1, 0, 0),
  AY = new V3(0, 1, 0),
  AZ = new V3(0, 0, 1);

// ---- the file with the meshes, unpacked
const lin = c => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4),
  TONE = Float32Array.from({ length: 256 }, (_, i) => lin(i / 255));
function read(M, raw, p) {
  const n = p.n,
    q = new Uint16Array(raw, p.p, n * 3),
    n8 = new Int8Array(raw, p.nr, n * 4),
    c8 = new Uint8Array(raw, p.c, n * 4),
    pos = new Float32Array(n * 3),
    nr = new Float32Array(n * 3),
    col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = M.lo[k] + (q[i * 3 + k] / 65535) * (M.hi[k] - M.lo[k]);
      nr[i * 3 + k] = n8[i * 4 + k] / 127;
      col[i * 3 + k] = TONE[c8[i * 4 + k]] * (0.45 + (0.55 * c8[i * 4 + 3]) / 255); // shade between the legs is painted in
    }
  const A = {
      position: new THREE.BufferAttribute(pos, 3),
      normal: new THREE.BufferAttribute(nr, 3),
      color: new THREE.BufferAttribute(col, 3),
      uv: new THREE.BufferAttribute(new Uint16Array(raw, p.uv, n * 2), 2, true),
      comb: new THREE.BufferAttribute(new Int8Array(raw, p.f, n * 4), 4, true),
      skinIndex: new THREE.BufferAttribute(new Uint8Array(raw, p.k, n * 4), 4),
      skinWeight: new THREE.BufferAttribute(new Uint8Array(raw, p.w, n * 4), 4, true),
    },
    geo = (l, G = THREE.BufferGeometry) => {
      const g = new G();
      for (const k in A) g.setAttribute(k, A[k]);
      return g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, l.i, l.t * 3), 1));
    };
  return { lod: [geo(p), ...p.lod.map(l => geo(l))], hair: () => geo(p, THREE.InstancedBufferGeometry) };
}
let file = null;
export const loadSmall = () =>
  (file ??= import('../assets/grazers/small-mesh.js').then(async mesh => {
    const { META } = mesh,
      raw = await bytes(mesh),
      K = {};
    for (const k in META) K[k] = { meta: META[k], parts: Object.fromEntries(META[k].parts.map(p => [p.name, read(META[k], raw, p)])) };
    return K;
  }));

// ---- coats. Hair: clumps in the skin itself, and shells above it that thin out towards the tips. The clumps are looked up by the place on the
// resting body, so they stay on the animal; from further away they grow together instead of flickering.
export const NOISE = `
  float h31(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
  vec3 h33(vec3 p) { p = fract(p * vec3(.1031, .1030, .0973)); p += dot(p, p.yxz + 33.33); return fract((p.xxy + p.yxx) * p.zyx); }
  // feathers over the body: which one covers this spot (each lies on the next one behind it), as distance from its middle, its own shade, and how
  // near its tip. Longer than wide, laid the way they are combed.
  vec3 feather(vec3 q, vec3 way, vec3 up) { vec3 b = floor(q - .5); float top = -9.; vec3 best = vec3(1., .5, 0.);
    for (int i = 0; i < 8; i++) { vec3 c = b + vec3(float(i & 1), float((i >> 1) & 1), float(i >> 2)), j = h33(c), e = q - c - .5 - (j - .5) * .5; e -= up * dot(e, up);
      float l = dot(e, way), r = length(vec2(length(e - way * l) * 1.25, l * .8)), front = l + j.x * .15 - 9. * step(.78, r); if (front > top) { top = front; best = vec3(r, j.y, l); } }
    return best; }
  float soft(vec3 p) { vec3 i = floor(p), f = fract(p); f *= f * (3. - 2. * f);
    return mix(mix(mix(h31(i), h31(i + vec3(1., 0., 0.)), f.x), mix(h31(i + vec3(0., 1., 0.)), h31(i + vec3(1., 1., 0.)), f.x), f.y), mix(mix(h31(i + vec3(0., 0., 1.)), h31(i + vec3(1., 0., 1.)), f.x), mix(h31(i + vec3(0., 1., 1.)), h31(i + vec3(1., 1., 1.)), f.x), f.y), f.z); }`;
const FLAT = () => {
  const t = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  t.needsUpdate = true;
  return t;
};
const LAYERS = 9;
function materials(kind) {
  const C = makeCoat();
  // dry and clean: left alone, the last of the four numbers would be one, which is a cap of snow and a sweat
  C.uDirt.value.set(0, 0, 0, 0);
  C.uSoak.value.set(0, 0, 0, 0);
  const normalMap = FLAT(),
    grain = { hare: 330, squirrel: 620, grouse: 300 }[kind].toFixed(1),
    paint = {
      hare: '',
      // two black lines and a white one between them down each flank
      squirrel: `float band = vMark.y * 3.1416 + (soft(vBase * 260.) - .5) * .10, on = vMark.x;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.018, .012, .010), on * smoothstep(.50, .56, band) * smoothstep(1.28, 1.22, band)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .54, .43), on * smoothstep(.72, .77, band) * smoothstep(1.05, 1.0, band));`,
      // feathers lie over each other the way they are combed: a dark bar, a pale rim, dark where the next one covers them; small on the neck
      grouse: `{ float neck = smoothstep(.205, .245, vBase.y + .25 * max(0., vBase.z - .05)), seen = smoothstep(1.2, .4, length(fwidth(vBase)) * 80.) * uTile; vec3 way = normalize(vComb + 1e-4), up = normalize(vRestN);
        vec3 f = mix(feather(vBase * 78., way, up), feather(vBase * 165. + 40., way, up), step(.5, neck)); float r = f.x, tip = smoothstep(-.25, .15, f.z);
        float bar = smoothstep(.26, .36, r) * smoothstep(.56, .46, r) * tip, rim = smoothstep(.50, .62, r) * tip, root = smoothstep(.1, -.45, f.z); seen *= 1. - .45 * neck;
        diffuseColor.rgb *= mix(1., (.78 + .44 * f.y) * (1. - .45 * root), seen); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * .34, bar * .85 * seen); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 1.45 + vec3(.05, .042, .03), rim * .6 * seen); }`,
    }[kind],
    make = (shell, tile = 1, side = THREE.FrontSide) => {
      const m = plainMaterial(
          { vertexColors: true, roughness: 0.88, normalMap, side },
          { rim: shell ? '.7' : '.4', thin: false, key: `critter ${kind} ${shell} ${side}` },
          C,
        ),
        first = m.onBeforeCompile,
        u = { uTile: { value: tile }, uLayers: { value: LAYERS } };
      m.onBeforeCompile = (s, r) => {
        first(s, r);
        Object.assign(s.uniforms, u);
        s.vertexShader = s.vertexShader
          .replace(
            '#include <common>',
            '#include <common>\nattribute vec4 comb; uniform float uLayers; varying vec3 vBase, vComb; varying vec2 vMark; varying float vUpon;',
          )
          .replace(
            '#include <begin_vertex>',
            `#include <begin_vertex>\nvBase = position; vComb = comb.xyz; vMark = uv; vUpon = 0.;
            ${shell ? 'vUpon = (float(gl_InstanceID) + 1.) / uLayers; transformed += (normalize(normal * (1. - .45 * vUpon) + comb.xyz * 1.1 * vUpon) * vUpon) * comb.w * .02;' : ''}`,
          );
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nuniform float uTile; varying vec3 vBase, vComb; varying vec2 vMark; varying float vUpon;${NOISE}`)
          .replace(
            '#include <color_fragment>',
            `#include <color_fragment>
            { vec3 p = vBase * ${grain}, d = normalize(vComb + 1e-4); float px = max(length(dFdx(p)), length(dFdy(p))), o = exp2(max(0., ceil(log2(px * 1.35))));
              ${paint}
              vec3 q = (p - d * dot(p, d) * ${shell ? '.55' : '.80'}) / o; float lock = soft(q * .45 + 7.);
              ${
                shell
                  ? `vec3 c = floor(q), j = h33(c) - .5, e = q - c - .5 - j * .55; float hair = h31(c + 11.); e -= vRestN * dot(e, vRestN);
              if (length(e) > mix(.62, .16, vUpon) || hair < vUpon * .82 - .06 || vUpon > .55 + .75 * lock) discard;
              diffuseColor.rgb *= (.58 + .62 * vUpon) * (.72 + .56 * hair);`
                  : 'diffuseColor.rgb *= .70 + .30 * lock + .32 * soft(q);'
              }
            }`,
          );
      };
      return m;
    };
  return { make, C };
}
let bead = null;
const dress = {};

// ---- joints and what hangs on them
const v1 = new V3(), v2 = new V3(), v3 = new V3(), v4 = new V3(), q1 = new Q4(), q2 = new Q4(); // prettier-ignore
// a bone that points along d, with its hinge across the animal: no other way of turning it there is free of sudden twists
const bx = new V3(), bz = new V3(), bm = new THREE.Matrix4(); // prettier-ignore
function frame(d, out) {
  d.normalize();
  bx.set(1, 0, 0).addScaledVector(d, -d.x).normalize();
  return out.setFromRotationMatrix(bm.makeBasis(bx, d, bz.crossVectors(bx, d)));
}
const REACH = 0.995;
export class Critter {
  // ground(x, z): height of the ground. at: { x, z, yaw }
  constructor(K, kind, { ground, scale = 1, gait, touch = false }) {
    const J = (this.J = K[kind].meta.joints);
    Object.assign(this, { kind, ground, gait, scale, meta: K[kind].meta });
    this.ix = Object.fromEntries(J.map((j, i) => [j[0], i]));
    this.rest = J.map(j => new V3(...j.slice(2)));
    this.Q = J.map(() => new Q4());
    this.P = this.rest.map(p => p.clone());
    this.group = new THREE.Group();
    this.group.scale.setScalar(scale);
    this.group.visible = false;
    const bones = (this.bones = J.map((j, i) => {
      const b = new THREE.Bone();
      b.position.copy(this.rest[i]);
      if (j[1] >= 0) b.position.sub(this.rest[j[1]]);
      return b;
    }));
    J.forEach((j, i) => (j[1] >= 0 ? bones[j[1]].add(bones[i]) : this.group.add(bones[i])));
    // everything is posed in the animal's own space; the group carries it to its place
    this.pos = new V3();
    this.yaw = this.v = this.t = this.phase = 0;
    // what the pose is made of, each on its way to what is asked for
    this.now = { y: 0, pitch: 0, flex: 0, neck: 0, head: 0, look: 0, tilt: 0, ear: 0, tail: 0, up: 0, roll: 0, fold: 0, tuck: 0 };
    this.want = { ...this.now };
    this.speed = 9;
    this.lift = 0; // metres above the ground: flight, or down a hole
    this.legs = [];
    const T = this.meta.toes;
    for (const [n, a] of [['arm', T.arm], ['leg', T.leg]]) // prettier-ignore
      if (a)
        for (const s of ['L', 'R']) {
          const j = ['A', 'B', 'C'].map(k => this.ix[n + k + s]),
            [A, B, D] = j.map(i => this.rest[i]),
            toe = new V3(s === 'L' ? a[0] : -a[0], a[1], a[2]);
          this.legs.push({
            fore: n === 'arm',
            side: s === 'L' ? 1 : -1,
            j,
            toe,
            a: B.clone().sub(A),
            b: D.clone().sub(B),
            c: toe.clone().sub(D),
            qa: frame(B.clone().sub(A), new Q4()).invert(),
            qb: frame(D.clone().sub(B), new Q4()).invert(),
            la: A.distanceTo(B),
            lb: B.distanceTo(D),
            // the foot: how long, and how far its heel is up at rest
            lc: Math.hypot(toe.y - D.y, toe.z - D.z),
            tip: Math.atan2(D.y - toe.y, toe.z - D.z),
            at: new V3(), // in the world
            from: new V3(),
            swing: 0,
            k: 0,
            heel: 0,
            heel0: 0,
            // how far from under the hip the foot can stand
            far: Math.sqrt(Math.max(1e-5, ((A.distanceTo(B) + B.distanceTo(D)) * 0.985) ** 2 - (A.y - D.y - (gait.low || 0)) ** 2)),
            bend: n === 'arm' || kind === 'grouse' ? -1 : 1,
          });
        }
    if (typeof Image !== 'undefined') this.dress(K, touch);
  }
  dress(K, touch) {
    const k = this.kind,
      parts = K[k].parts,
      m = (dress[k] ??= (() => {
        const { make } = materials(k);
        return { skin: make(false), hair: k === 'grouse' ? null : covered(make(true)), wing: k === 'grouse' ? make(false, 0, THREE.DoubleSide) : null };
      })());
    this.group.updateMatrixWorld(true);
    const inv = this.rest.map(p => new THREE.Matrix4().makeTranslation(-p.x, -p.y, -p.z)),
      sk = (this.skeleton = new THREE.Skeleton(this.bones, inv)),
      put = (g, mat) => {
        const s = new THREE.SkinnedMesh(g, mat);
        s.bind(sk, new THREE.Matrix4());
        s.frustumCulled = false;
        s.receiveShadow = true;
        this.group.add(s);
        return s;
      };
    bead ??= new THREE.MeshStandardMaterial({ color: 0x0b0806, roughness: 0.08, envMapIntensity: 1.4 });
    this.mesh = { body: put(parts.body.lod[0], m.skin), eyes: put(parts.eyes.lod[0], bead) };
    this.parts = parts;
    if (parts.folded) {
      this.mesh.folded = put(parts.folded.lod[0], m.skin);
      this.mesh.spread = put(parts.spread.lod[0], m.wing);
      this.mesh.spread.visible = false;
    }
    if (m.hair && !touch) {
      const g = (parts.hairy ??= parts.body.hair());
      g.instanceCount = LAYERS;
      this.mesh.hair = put(g, m.hair);
    }
  }
  place(x, z, yaw = 0) {
    this.pos.set(x, this.ground(x, z), z);
    this.yaw = yaw;
    this.v = this.lift = this.phase = 0;
    for (const L of this.legs) {
      this.home(L, L.at);
      L.swing = L.heel = 0;
      L.u = undefined;
    }
  }
  // the point on the ground below a hip, as the animal stands; ahead: metres further on
  home(L, out, ahead = 0) {
    const s = this.scale,
      c = Math.cos(this.yaw),
      d = Math.sin(this.yaw),
      x = L.toe.x * s,
      z = L.toe.z * s + ahead;
    out.set(this.pos.x + x * c + z * d, 0, this.pos.z - x * d + z * c);
    out.y = this.ground(out.x, out.z);
    return out;
  }
  // dir: where to (null: stay), speed in metres a second; turn: how fast it can turn
  go(dt, dir, speed, turn = 7) {
    const G = this.gait;
    this.t += dt;
    this.v += (Math.max(0, dir == null ? 0 : speed) - this.v) * (1 - Math.exp(-(speed > this.v ? G.quick : G.brake) * dt));
    if (this.v < 0.02 && dir == null) this.v = 0;
    if (dir != null) this.yaw = wrap(this.yaw + clamp(wrap(dir - this.yaw), -turn * dt, turn * dt));
    this.pos.x += Math.sin(this.yaw) * this.v * dt;
    this.pos.z += Math.cos(this.yaw) * this.v * dt;
    this.pos.y = this.ground(this.pos.x, this.pos.z);
  }
  // Feet. A planted one stays put for its share of the stride, or until the leg is stretched (limb() lifts it then). One in the air flies
  // to the place the hip will be over when its beat comes round again
  feet(dt) {
    const G = this.gait,
      v = this.v,
      stride = G.stride(v),
      T = stride / Math.max(v, 0.25),
      moving = v > 0.06;
    if (moving) this.phase = (this.phase + dt / T) % 1;
    this.legs.forEach((L, i) => {
      const u = (this.phase - G.beat[i] + 1) % 1,
        duty = Math.min(G.duty(v), (1.7 * L.far * this.scale) / stride),
        beat = moving && u < (L.u ?? u) - 0.5; // it is due right now
      L.u = u;
      if (moving) {
        if (!L.swing) {
          if (u < duty) {
            L.heel = L.fore ? 0 : ss(0.45, 1, u / duty) * G.heel * Math.min(1, v / G.v / 1.2);
            return;
          }
          this.raise(L);
        }
        const left = Math.max((1 - u) * T, 1e-4),
          ahead = Math.min(v * T * duty * 0.5 + (G.lead?.(L, v) || 0) * this.scale, 0.85 * L.far * this.scale);
        L.k = beat ? 1 : Math.min(1, L.k + ((1 - L.k) * dt) / (left + dt));
        this.home(L, v1, ahead);
        this.swing(L, v1, G.pick(L, v));
        L.heel = L.fore ? 0.5 * Math.sin(Math.PI * L.k) : lerp(L.heel0, 0, ss(0.1, 0.8, L.k));
        if (beat) this.plant(L);
      } else {
        // standing: a foot that is no longer under its hip takes a small step of its own, not all of them at once
        this.home(L, v1);
        if (!L.swing && Math.hypot(v1.x - L.at.x, v1.z - L.at.z) > 0.1 * G.size && this.legs.filter(o => o.swing).length < 2) this.raise(L);
        if (L.swing) {
          L.k = Math.min(1, L.k + dt / G.step);
          this.swing(L, v1, 0.1 * G.size);
          L.heel = lerp(L.heel0, 0, L.k);
          if (L.k >= 1) this.plant(L);
        } else {
          L.at.y = this.ground(L.at.x, L.at.z);
          L.heel *= Math.exp(-14 * dt);
        }
      }
    });
  }
  raise(L) {
    L.swing = 1;
    L.k = 0;
    L.heel0 = L.heel;
    this.mark(L);
  }
  // where it left the ground, seen from the body: from there it swings to where it is needed
  mark(L) {
    const x = L.at.x - this.pos.x,
      z = L.at.z - this.pos.z,
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw);
    L.from.set(x * c - z * s, L.at.y - this.pos.y, x * s + z * c);
  }
  plant(L) {
    L.swing = 0;
    L.at.y = this.ground(L.at.x, L.at.z);
  }
  swing(L, to, high) {
    const e = ss(0, 1, L.k),
      c = Math.cos(this.yaw),
      s = Math.sin(this.yaw),
      F = L.from;
    L.at.set(this.pos.x + F.x * c + F.z * s, this.pos.y + F.y, this.pos.z - F.x * s + F.z * c).lerp(to, e);
    L.at.y = Math.max(L.at.y, this.ground(L.at.x, L.at.z)) + Math.sin(Math.PI * L.k) * high * this.scale;
  }
  turnTo(n, q) {
    this.Q[this.ix[n]].copy(q);
  }
  // body, then legs, then the bones themselves
  pose(dt) {
    const N = this.now,
      W = this.want,
      k = 1 - Math.exp(-this.speed * dt),
      { ix, P, Q, rest, J } = this,
      G = this.gait;
    for (const n in N) N[n] += (W[n] - N[n]) * k;
    const B = G.body(this, this.phase, this.v), // { y, pitch, flex, z } of this moment of the stride
      s = this.scale,
      // the lie of the land under it
      f = 0.09 * (G.size / 0.4) * 1.2,
      sx = Math.sin(this.yaw),
      cx = Math.cos(this.yaw),
      slope =
        this.lift > 0.03 || N.up > 0.5
          ? 0
          : Math.atan2(this.ground(this.pos.x + sx * f, this.pos.z + cx * f) - this.ground(this.pos.x - sx * f, this.pos.z - cx * f), 2 * f),
      pitch = N.pitch + B.pitch + slope,
      h = ix.hips,
      H = P[h].copy(rest[h]);
    H.y += (N.y + B.y) / 1 + this.lift / s;
    H.z += B.z || 0;
    if (this.settle) this.settle(H, N);
    Q[h].setFromAxisAngle(AX, -pitch).multiply(q1.setFromAxisAngle(AZ, N.roll + (B.roll || 0)));
    const flex = N.flex + B.flex;
    J.forEach((j, i) => {
      if (i === h || /^(arm|leg)/.test(j[0])) return;
      const p = j[1];
      P[i].copy(rest[i]).sub(rest[p]).applyQuaternion(Q[p]).add(P[p]);
      Q[i].copy(Q[p]);
      const n = j[0];
      if (n === 'spine') Q[i].multiply(q1.setFromAxisAngle(AX, flex * 0.6));
      else if (n === 'chest') Q[i].multiply(q1.setFromAxisAngle(AX, flex * (ix.spine == null ? 0.5 : 0.4)));
      else if (n === 'neck' || n === 'neck2') {
        // neck and head are carried against the horizon, not against the trunk
        const share = n === 'neck2' || ix.neck2 == null ? 0.85 : 0.45;
        q2.setFromAxisAngle(AY, N.look * share * 0.5).multiply(q1.setFromAxisAngle(AX, -(N.neck + (B.neck || 0)) * share));
        Q[i].slerp(q2, ix.neck2 == null ? 0.8 : 0.85);
      } else if (n === 'head')
        Q[i].setFromAxisAngle(AY, N.look).multiply(q1.setFromAxisAngle(AX, -(N.head + (B.head || 0)))).multiply(q1.setFromAxisAngle(AZ, N.tilt)); // prettier-ignore
      else if (n.startsWith('ear')) {
        const L = n === 'earL' ? 1 : -1;
        Q[i].multiply(q1.setFromAxisAngle(AX, -(N.ear + (this.twitch?.[L > 0 ? 0 : 1] || 0)))).multiply(q1.setFromAxisAngle(AZ, -L * 0.1 * N.ear));
      } else if (n === 'tail')
        Q[i].multiply(q1.setFromAxisAngle(AX, N.tail + (B.tail || 0) - Math.max(0, pitch - slope) * (this.kind === 'squirrel' ? -0.95 : 0)));
      else if (n === 'tail2') Q[i].multiply(q1.setFromAxisAngle(AX, (N.tail + (B.tail || 0)) * 0.6));
      else if (n.startsWith('wing')) this.wing?.(n, i);
    });
    for (const L of this.legs) this.limb(L, N);
    for (let i = 0; i < J.length; i++) {
      const p = J[i][1],
        b = this.bones[i];
      if (p < 0) b.position.copy(P[i]), b.quaternion.copy(Q[i]);
      else b.quaternion.copy(q1.copy(Q[p]).conjugate()).multiply(Q[i]);
    }
    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }
  limb(L, N) {
    const { P, Q, rest, J } = this,
      [a, b, c] = L.j,
      p = J[a][1],
      A = P[a].copy(rest[a]).sub(rest[p]).applyQuaternion(Q[p]).add(P[p]),
      cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw);
    // where the toes are, in the animal's own space
    const x0 = L.at.x - this.pos.x,
      z0 = L.at.z - this.pos.z,
      T = v2.set(x0 * cy - z0 * sy, L.at.y - this.pos.y, x0 * sy + z0 * cy).divideScalar(this.scale);
    T.y += L.toe.y;
    let heel = L.heel;
    if (L.fore && N.up > 0.01) {
      // standing up the hands hang in front of the chest
      v3.set(L.side * 0.55 * Math.abs(L.toe.x), -0.42 * (L.la + L.lb), 0.75 * (L.la + L.lb));
      v3.applyQuaternion(q1.setFromAxisAngle(AX, -0.35 * N.up)).add(A);
      T.lerp(v3, ss(0.05, 0.75, N.up));
      heel = lerp(heel, 1.1, N.up);
    }
    if (N.tuck > 0.01) {
      // in the air the feet are drawn up under the tail
      v3.set(L.toe.x * 0.7, A.y - 0.052, A.z - 0.05);
      T.lerp(v3, N.tuck);
      heel = lerp(heel, 1.9, N.tuck);
    }
    // a leg folds only so far: the heel stays well below the hip, or the knee would whirl round as the foot passes under it
    const most = (L.la + L.lb) * REACH,
      dz = T.z - A.z,
      room = A.y - 0.4 * most * Math.sqrt(Math.max(0, 1 - (dz / most) ** 2)) - T.y;
    if (N.tuck < 0.5) heel = Math.min(heel, Math.max(0, Math.asin(clamp(room / L.lc, 0, 1)) - L.tip));
    Q[c].setFromAxisAngle(AX, heel);
    const C = v3.copy(T).sub(v4.copy(L.c).applyQuaternion(Q[c])),
      d = v4.copy(C).sub(A);
    let l = d.length();
    const least = Math.abs(L.la - L.lb) * 1.05 + 1e-4;
    if (l > most || l < least) {
      const long = l > most;
      d.multiplyScalar(clamp(l, least, most) / l);
      l = clamp(l, least, most);
      C.copy(A).add(d);
      if (long && !L.swing && !(L.fore && N.up > 0.01)) {
        // stretched to its end: this foot leaves the ground here and now
        L.swing = 1;
        L.k = 0;
        L.heel0 = L.heel;
        v1.copy(L.c).applyQuaternion(Q[c]).add(C);
        v1.y -= L.toe.y;
        v1.multiplyScalar(this.scale);
        L.at.set(this.pos.x + v1.x * cy + v1.z * sy, this.pos.y + v1.y, this.pos.z - v1.x * sy + v1.z * cy);
        this.mark(L);
      }
    }
    d.divideScalar(l);
    const x = (L.la * L.la - L.lb * L.lb + l * l) / (2 * l),
      y = Math.sqrt(Math.max(0, L.la * L.la - x * x)),
      // the knee points ahead, the elbow back, both a little outwards
      side = v1.set(L.side * 0.22, d.z * L.bend, -d.y * L.bend);
    side.addScaledVector(d, -side.dot(d)).normalize();
    const M = P[b].copy(A).addScaledVector(d, x).addScaledVector(side, y);
    P[c].copy(C);
    frame(v2.copy(M).sub(A), Q[a]).multiply(L.qa);
    frame(v2.copy(C).sub(M), Q[b]).multiply(L.qb);
  }
  // as much of it as the distance deserves
  show(d, seen, shadow) {
    this.group.visible = seen;
    const M = this.mesh;
    if (!seen || !M) return;
    const s = this.gait.size,
      l = d > 34 * s ? 1 : 0;
    M.body.geometry = this.parts.body.lod[l];
    M.body.castShadow = shadow;
    M.eyes.visible = d < 45 * s;
    if (M.hair) M.hair.visible = d < 20 * s;
    if (M.folded) {
      const fly = this.now.fold > 0.35;
      M.folded.visible = !fly;
      M.spread.visible = fly;
      M.folded.castShadow = M.spread.castShadow = shadow;
    }
  }
}
