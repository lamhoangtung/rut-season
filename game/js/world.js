// The meadow put together: land, creek, trees, rocks and logs, the light of the hour, and what an elk can do with all of it.
import * as THREE from 'three';
import * as SHAPES from '../assets/props.js';
import * as FAR_SHAPES from '../assets/world/props-far.js';
import { SUN, SUN_COLOR, SUN_POWER, SKY_POWER, FOG, uniforms, environment, skyLight, bytes, early, HAZE_V, HAZE_F } from './light.js';
import {
  LIMIT,
  LAND,
  GROVES,
  YOUNG,
  RUBS,
  BEDS,
  PATCHES,
  WALLOW,
  roadX,
  height,
  creekX,
  creekHalf,
  creekAt,
  waterLevel,
  waterDepth,
  trailDist,
  creekMap,
  heightMap,
  MEADOWS,
  shortAt,
} from './land.js';
import { makeMeadow, makeShrubs, pack, CELLS, grazing, ground, bladeGeos } from './grass.js';
import { makeWater, ripples } from './water.js';
import { makeSky, MOODS } from './sky.js';
import { treeCards, nearTrees, builtTrees, shadowMask, sunlit } from './trees.js';
import { makeLife } from './life.js';
import * as MODEL from './elk-model.js';
import { clamp, lerp, ss } from './elk-math.js';
export { SUN, LIMIT, roadX, creekX, creekHalf, height, waterLevel, MOODS };
const V3 = THREE.Vector3;
const rng = s => () => (((s = Math.imul(s ^ (s >>> 15), 1 | s)), (s ^= s + Math.imul(s ^ (s >>> 7), 61 | s)), s ^ (s >>> 14)) >>> 0) / 4294967296;

// ---- scanned rocks and logs
function props({ META, DATA }) {
  const raw = bytes(DATA).buffer,
    O = {},
    // whole numbers up to `top` back to what they stood for: every a-th number of the list becomes every b-th one of the result
    open = (q, i, a, out, o, b, top, from = 0, size = 1) => {
      for (; o < out.length; i += a, o += b) out[o] = from + (q[i] / top) * size;
    };
  for (const m of META) {
    const q = new Uint16Array(raw, m.p, m.n * 3),
      nr = new Int8Array(raw, m.nr, m.n * 4),
      uq = new Uint16Array(raw, m.uv, m.n * 2),
      p = new Float32Array(m.n * 3),
      n = new Float32Array(m.n * 3),
      uv = new Float32Array(m.n * 2);
    for (let k = 0; k < 3; k++) {
      open(q, k, 3, p, k, 3, 65535, m.lo[k], m.hi[k] - m.lo[k]);
      open(nr, k, 4, n, k, 3, 127);
    }
    open(uq, 0, 1, uv, 0, 1, 65535);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(raw, m.i, m.t * 3), 1));
    O[m.name] = { g, m };
  }
  return O;
}

const stones = early(() => [props(SHAPES), props(FAR_SHAPES)]);

// q: the settings makeWorld() will be called with. Without them the blades of grass are left for later
export async function loadWorld(base, small, q) {
  const L = new THREE.TextureLoader(),
    x = small ? '_s' : '',
    T = (f, srgb, rep, an = 8, half = x) =>
      L.loadAsync(base + f + half + '.jpg').then(t => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        if (rep) t.wrapS = THREE.RepeatWrapping;
        if (rep === 1) t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = an;
        return t;
      });
  const names = {
    sky: ['world/sky', 1, 2, 1, ''],
    clouds: ['world/clouds', 0, 2, 1],
    ring: ['world/ring', 1, 2, 1],
    ringM: ['world/ring_a', 0, 2, 1],
    treesC: ['world/trees', 1, 0],
    treesA: ['world/trees_a', 0, 0],
    treesL: ['world/trees_l', 0, 0, 2],
    plantsC: ['world/plants', 1, 0],
    plantsA: ['world/plants_a', 0, 0],
    pebble: ['world/pebble', 1, 1],
    pebbleN: ['world/pebble_n', 0, 1],
    mud: ['world/mud', 1, 1],
    mudN: ['world/mud_n', 0, 1],
    grass: ['g_grass', 1, 1],
    grassN: ['g_grass_n', 0, 1],
    trail: ['g_trail', 1, 1],
    trailN: ['g_trail_n', 0, 1],
    card: ['cards', 1, 1],
    cardA: ['cards_a', 0, 1],
  };
  for (const p of ['rock', 'boulder', 'log', 'log2']) {
    names[p] = ['p_' + p, 1, 1];
    names[p + 'N'] = ['p_' + p + '_n', 0, 1];
  }
  const out = {},
    pictures = Promise.all(
      Object.entries(names).map(async ([k, a]) => {
        out[k] = await T(...a);
      }),
    );
  pictures.catch(() => {}); // it is waited for below, where a missing picture is reported
  // meanwhile the land is worked out, a piece at a time, so that nothing on the page stands still
  for (const job of [ripples, heightMap, grazing, ground, builtTrees, stones, skyLight, q && (() => bladeGeos(q.blades))]) {
    if (!globalThis.document?.hidden) await new Promise(r => setTimeout(r)); // a hidden page would wait a second each time
    job?.();
  }
  await pictures;
  // rows of the tree picture: three spruces, two aspens, two old firs; how tall they were; how bright the pictures are
  return Object.assign(out, { rows: 7, heights: [15.7, 12.7, 8.6, 11.9, 10.2, 19, 14.1], gain: 0.7494, ringGain: 1.541 });
}

// soft shade under everything that lies on the ground, and the prints of hooves. One batch, laid over the ground like a stain
function stains(list, prints, u) {
  const g = new THREE.InstancedBufferGeometry(),
    n = list.length + prints,
    a = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4),
    b = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4),
    p = [],
    ix = [];
  for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) p.push(i - 1, 0, j - 1);
  for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) ix.push(...[0, 3, 1, 1, 3, 4].map(v => v + j * 3 + i));
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setIndex(ix);
  list.forEach((s, i) => {
    a.setXYZW(i, s.x, s.z, s.rx, s.rz);
    b.setXYZW(i, s.a || 0, s.k, 0, 0);
  });
  g.setAttribute('at', a);
  g.setAttribute('how', b);
  g.instanceCount = n;
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    toneMapped: false,
    blending: THREE.MultiplyBlending,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -4,
    uniforms: u,
    vertexShader: `attribute vec4 at, how; varying vec2 vQ, vHz; varying vec2 vK; uniform vec3 uSunW; uniform float uT; ${LAND} ${HAZE_V} void main(){ float c = cos(how.x), s = sin(how.x); vec2 q = position.xz * at.zw, w = at.xy + vec2(c * q.x + s * q.y, -s * q.x + c * q.y); vec3 p = vec3(w.x, landY(w) + .012, w.y); vQ = position.xz; vK = vec2(how.y * (how.z > .5 ? smoothstep(90., 60., uT - how.w) : 1.), how.z); vK.x *= smoothstep(58., 40., distance(p, cameraPosition)); vHz = haze(p - cameraPosition, uSunW, 1.); gl_Position = vK.x < .01 ? vec4(2., 2., 2., 1.) : projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec2 vQ, vHz, vK; uniform float uSnow; void main(){ float k; if (vK.y > .5) { vec2 q = vQ * vec2(1.15, 1.); float x = abs(q.x); k = smoothstep(.14, .24, x + .10 * q.y) * smoothstep(1., .86, length(vec2((x - .42) / .46, q.y * .98 + .06))); } else { float r = length(vQ); k = smoothstep(1., .2, r); k *= k; } k *= vK.x * (1. - vHz.x); gl_FragColor = vec4(mix(vec3(1.), vK.y > .5 ? mix(vec3(.42, .38, .34), vec3(.66, .72, .82), uSnow) : vec3(.10, .09, .08), k), 1.); }`,
  });
  const o = new THREE.Mesh(g, m);
  o.frustumCulled = false;
  o.renderOrder = 5.5;
  let next = 0;
  return {
    mesh: o,
    print(x, z, yaw, k, t) {
      const i = list.length + next;
      next = (next + 1) % prints;
      a.setXYZW(i, x, z, 0.055, 0.075);
      b.setXYZW(i, yaw, k, 1, t);
      a.needsUpdate = b.needsUpdate = true;
    },
  };
}

export function makeWorld(scene, renderer, q, T) {
  const W = { solids: [], logs: [], rails: [], time: 0, water: null },
    R = rng(1234),
    R2 = rng(4711),
    M4 = new THREE.Matrix4(),
    Q = new THREE.Quaternion(),
    E = new THREE.Euler(),
    small = q.mask < 2000,
    u = (W.u = {});
  T.trees = pack(renderer, T.treesC, T.treesA, 4);
  T.plants = pack(renderer, T.plantsC, T.plantsA, 8);
  scene.fog = new THREE.FogExp2(0x9aa4aa, FOG);
  scene.environment = environment(renderer);
  scene.environmentIntensity = SKY_POWER;
  const sun = (W.sun = new THREE.DirectionalLight(SUN_COLOR, SUN_POWER));
  sun.castShadow = true;
  sun.shadow.mapSize.set(q.shadow, q.shadow / 2); // it covers twice as much across as up
  const SB = q.box;
  Object.assign(sun.shadow.camera, { left: -SB, right: SB, top: SB * 0.5, bottom: -SB * 0.5, near: 1, far: 90 });
  sun.shadow.bias = -0.00025;
  sun.shadow.normalBias = 0.012;
  sun.shadow.radius = 1.9;
  const bounce = new THREE.HemisphereLight(0x000000, new THREE.Color().setRGB(1, 0.7, 0.34, THREE.LinearSRGBColorSpace), 1.5);
  scene.add(sun, sun.target, bounce); // sunlit grass throws warm light up
  // trees stand in groves around the meadow; the sunny side stays open so their shadows can reach in
  const trees = [],
    deg = Math.PI / 180;
  // which tree grows here: aspens keep together, spruces fill the rest
  const kindAt = (x, z, r) => {
    const a = Math.sin(x * 0.043 + 1.1) * Math.cos(z * 0.039 - 0.4) + 0.5 * Math.sin(x * 0.11 + z * 0.07);
    return a > 0.42 ? 3 + ((r * 2) | 0) : r < 0.08 ? 5 + ((r * 25) | 0) : r < 0.42 ? 0 : r < 0.78 ? 1 : 2;
  };
  const add = (x, z, r, size, lum) => {
      const kind = kindAt(x, z, r);
      trees.push({ x, z, kind, h: T.heights[kind] * size, lum });
    },
    // does another tree stand closer than d?
    crowded = (x, z, d) => {
      for (const t of trees) if ((t.x - x) * (t.x - x) + (t.z - z) * (t.z - z) < d * d) return true;
      return false;
    };
  const grove = (a0, a1, r0, r1, n, dense = 3.4) => {
    let k = 0,
      c = 0;
    while (k < n && c++ < n * 30) {
      const a = lerp(a0, a1, R()) * deg,
        r = lerp(r0, r1, R() ** 1.3),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (Math.abs(x - roadX(z)) < 6 || crowded(x, z, dense)) continue;
      add(x, z, ((R() * 3) | 0) / 3 + 0.17, 0.62 + 0.55 * R(), 0.85 + 0.3 * R());
      k++;
    }
  };
  const f = q.trees;
  grove(62, 140, 90, 122, (70 * f) | 0);
  grove(-62, -30, 92, 120, (34 * f) | 0);
  grove(168, 196, 90, 116, (30 * f) | 0);
  grove(-128, -112, 96, 114, (12 * f) | 0);
  grove(8, 20, 88, 100, 5);
  grove(48, 60, 100, 118, 6);
  grove(-4, 2, 104, 112, 3);
  grove(-100, -98, 84, 88, 1);
  // more of them behind and between, in clumps, with young ones along the edge
  const more = (a0, a1, r0, r1, n, dense, lo, hi) => {
    for (let k = 0, c = 0; k < n && c < n * 14; c++) {
      const a = lerp(a0, a1, R2()) * deg,
        r = lerp(r0, r1, R2()),
        x = Math.cos(a) * r,
        z = Math.sin(a) * r;
      if (
        Math.sin(x * 0.09 + 2) * Math.sin(z * 0.083) + 0.4 * Math.sin(a * 23) < -0.1 ||
        Math.abs(x - roadX(z)) < 5 ||
        Math.abs(x - creekX(z)) < creekHalf(z) + 1.4 ||
        crowded(x, z, dense)
      )
        continue;
      add(x, z, R2(), lerp(lo, hi, R2()), 0.82 + 0.34 * R2());
      k++;
    }
  };
  more(58, 146, 96, 138, small ? 60 : 96, 2.3, 0.6, 1.1);
  more(60, 144, 83, 96, 22, 2.2, 0.22, 0.6);
  more(-66, -28, 98, 136, small ? 28 : 44, 2.3, 0.6, 1.1);
  more(162, 200, 94, 134, small ? 24 : 40, 2.3, 0.6, 1.1);
  more(-134, -106, 98, 130, small ? 14 : 24, 2.3, 0.6, 1.1);
  more(-180, 180, 86, 126, 26, 6, 0.25, 0.7);
  // Nobody has planted them: they stand in groups, the tall ones in the middle and the young along the edge, with clearings in between
  {
    const cell = 19,
      dice = (i, j, k) => (((Math.sin(i * 127.1 + j * 311.7 + k * 74.7) * 43758.5453) % 1) + 1) % 1,
      firs = [0, 1, 1, 1, 2, 2, 2, 5, 6];
    trees.forEach((t, n) => {
      const I = Math.floor(t.x / cell),
        J = Math.floor(t.z / cell);
      let near = 1e9,
        cx = t.x,
        cz = t.z;
      for (let i = I - 1; i <= I + 1; i++)
        for (let j = J - 1; j <= J + 1; j++) {
          if (dice(i, j, 0) < 0.3) continue; // a clearing
          const x = (i + 0.15 + 0.7 * dice(i, j, 1)) * cell,
            z = (j + 0.15 + 0.7 * dice(i, j, 2)) * cell,
            d = Math.hypot(x - t.x, z - t.z);
          if (d < near) (near = d), (cx = x), (cz = z);
        }
      for (const pull of [0.66, 0.5, 0.3]) {
        const x = lerp(t.x, cx, pull),
          z = lerp(t.z, cz, pull);
        if (Math.hypot(x, z) < 84 || Math.abs(x - roadX(z)) < 6 || Math.abs(x - creekX(z)) < creekHalf(z) + 1.8) continue;
        t.x = x;
        t.z = z;
        near *= 1 - pull;
        break;
      }
      const size = (t.h / T.heights[t.kind]) * lerp(1.16, 0.7, clamp(near / 8, 0, 1));
      if (t.kind < 3 || t.kind > 4) t.kind = firs[(dice(n, 7, 3) * firs.length) | 0];
      t.h = T.heights[t.kind] * size * (t.kind > 4 ? 0.86 : 1);
    });
  }
  for (const t of trees) t.lit = sunlit(t.x, t.z, t.h * 0.6, trees, t);
  // the ones inside the meadow can be walked up to
  const close = [];
  for (const [x, z, kind, h] of [...GROVES, ...RUBS, ...YOUNG]) {
    const n = close.length,
      torn = !kind && h > 5 && n % 3 === 1, // every third old spruce has lost its top
      wide = kind ? 1 : torn ? 1 : [0.8, 1.2, 1, 1.4][n & 3],
      t = { x, z, h, kind: kind ? 3 + (n & 1) : torn ? 2 : 1, wide, torn, lum: 1, near: 1, r: 0.05 + h * 0.012 };
    close.push(t);
    trees.push(t);
  }
  for (const t of close) t.lit = sunlit(t.x, t.z, t.h * 0.6, trees, t);
  W.trees = trees;
  const woods = treeCards(trees, T);
  scene.add(woods);
  // rocks
  const [P, PF] = stones(),
    std = (n, o = {}) =>
      new THREE.MeshStandardMaterial({ map: T[n], normalMap: T[n + 'N'], roughness: 0.92, envMapIntensity: 0.85, defines: { STANDARD: '', SNOWY: '' }, ...o }),
    grey = (m, k) => ((m.defines.GREY = k), m), // scanned in another country: less brown
    ROCK = new THREE.Color().setRGB(0.98, 0.94, 0.88, THREE.LinearSRGBColorSpace),
    BOULDER = new THREE.Color().setRGB(1, 0.95, 0.88, THREE.LinearSRGBColorSpace),
    rockM = grey(std('rock', { color: ROCK }), '.62'),
    bouM = grey(std('boulder', { color: BOULDER }), '.5'),
    shade = [],
    blobs = [],
    groups = {};
  for (let i = 0; i < 64; i++) {
    const c = i % 7 === 0,
      a = R() * 6.28,
      r = 12 + 84 * Math.sqrt(R()),
      n = c ? 1 : 1 + ((R() * 3) | 0);
    for (let j = 0; j < n; j++) {
      const x = Math.cos(a) * r + (R() - 0.5) * 3 * (j > 0),
        z = Math.sin(a) * r + (R() - 0.5) * 3 * (j > 0),
        s = c ? 0.7 + R() * 0.7 : (0.08 + 0.22 * R() ** 2) * (j ? 0.6 : 1);
      if (Math.abs(x - roadX(z)) < 5) continue;
      const k = c ? 'boulder' : 'rock' + (1 + ((R() * 6) | 0));
      (groups[k] ??= []).push({ x, z, s, a: R() * 6.28 });
      const m = P[k].m,
        w = Math.max(m.hi[0], m.hi[2]) * s;
      blobs.push({ x, z, h: m.hi[1] * s * 0.9, w: w * 0.8 });
      shade.push({ x, z, rx: w * 1.6, rz: w * 1.6, k: 0.8 });
      if (m.hi[1] * s > 0.42) W.solids.push({ x, z, r: w * 0.82, h: m.hi[1] * s, y: height(x, z) });
    }
  }
  // Stones are drawn in two versions: as scanned while anybody can tell, and further off with a seventh of the triangles. Only what is in
  // view is on the list for the graphics chip, and the list is sent again only when it changes.
  const strewn = [],
    lying = [],
    middle = new V3(),
    ball = new THREE.Sphere(),
    fr = new THREE.Frustum(),
    strew = (k, mat, list, cast) => {
      const [near, far] = [P, PF].map(from => {
          const o = new THREE.InstancedMesh(from[k].g, mat, list.length);
          o.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          o.receiveShadow = true;
          o.frustumCulled = false;
          scene.add(o);
          return o;
        }),
        { hi } = P[k].m,
        f = { list, cast, near, far, was: new Int16Array(list.length).fill(-1), kind: new Uint8Array(list.length), n: 0, nears: 0, casters: 0 };
      for (const t of list) Object.assign(t, { r: Math.max(hi[0], hi[1], hi[2]) * t.s, h: hi[1] * t.s, y: t.m.elements[13] });
      near.castShadow = cast;
      near.onBeforeShadow = () => (near.count = f.casters);
      near.onAfterShadow = () => (near.count = f.nears);
      strewn.push(f);
    };
  for (const k in groups) {
    for (const t of groups[k])
      t.m = new THREE.Matrix4().compose(
        new V3(t.x, height(t.x, t.z) - 0.1 * t.s, t.z),
        Q.setFromEuler(E.set((R() - 0.5) * 0.25, t.a, (R() - 0.5) * 0.25)),
        new V3(t.s, t.s, t.s),
      );
    strew(k, k === 'boulder' ? bouM : rockM, groups[k], true);
  }
  const pick = (cam, all) => {
    fr.setFromProjectionMatrix(M4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const { x, z } = cam.position,
      reach = (q.box + 3) ** 2;
    for (const f of strewn) {
      const { list, near, far, was, kind } = f;
      for (let i = 0; i < list.length; i++) {
        const t = list[i],
          d = (t.x - x) ** 2 + (t.z - z) ** 2;
        // 0: throws a sharp shadow, even from behind the camera. 1: near. 2: far. 3: nobody sees it
        let k = d < (t.r * 34) ** 2 ? 1 : 2;
        if (f.cast && t.h > 0.22 && (t.x - middle.x) ** 2 + (t.z - middle.z) ** 2 < reach) k = 0;
        else if (!all) {
          ball.center.set(t.x, t.y + t.h * 0.5, t.z);
          ball.radius = t.r * 1.5;
          if (d > (t.r * 700) ** 2 || !fr.intersectsSphere(ball)) k = 3;
        }
        kind[i] = k;
      }
      let n = 0,
        a = 0,
        changed = false;
      for (let k = 0; k < 3; k++) {
        for (let i = 0; i < list.length; i++) {
          if (kind[i] !== k) continue;
          const code = i * 2 + (k < 2 ? 1 : 0);
          if (was[n] !== code) {
            was[n] = code;
            changed = true;
          }
          n++;
        }
        if (!k) f.casters = n;
        if (k < 2) a = n;
      }
      if (changed || n !== f.n) {
        for (let i = 0; i < n; i++) (i < a ? near : far).setMatrixAt(i < a ? i : i - a, list[was[i] >> 1].m);
        near.instanceMatrix.needsUpdate = far.instanceMatrix.needsUpdate = true;
      }
      f.n = n;
      near.count = f.nears = a;
      far.count = n - a;
      near.visible = a > 0;
      far.visible = n > a;
    }
    for (const l of lying) l.o.geometry = Math.hypot(l.o.position.x - x, l.o.position.z - z) > 26 ? l.far : l.near;
  };
  // fallen logs to clear
  const bark = (r, g, b) => new THREE.Color().setRGB(r, g, b, THREE.LinearSRGBColorSpace),
    lm = grey(std('log', { color: bark(3.2, 2.9, 2.5) }), '.75'),
    lm2 = grey(std('log2', { color: bark(1.1, 1.02, 0.92) }), '.75');
  [
    [-9, 15, 0.35, 0],
    [13, 24, -0.5, 0],
    [-24, -14, 1.2, 1],
    [6, -26, 0.1, 0],
  ].forEach(([x, z, a, big]) => {
    const p = P[big ? 'log2' : 'log'],
      s = big ? 1.25 : 1.75,
      o = new THREE.Mesh(p.g, big ? lm2 : lm),
      c = Math.cos(a),
      k = Math.sin(a),
      L = p.m.hi[0] * s;
    o.scale.setScalar(s);
    o.position.set(x, height(x, z) - 0.03, z);
    o.rotation.set(0, a, Math.atan2(height(x + c * L, z - k * L) - height(x - c * L, z + k * L), 2 * L));
    o.castShadow = o.receiveShadow = true;
    scene.add(o);
    lying.push({ o, near: p.g, far: PF[big ? 'log2' : 'log'].g });
    W.logs.push({ x, z, a, L: L * 0.97, r: big ? 0.42 : 0.25, h: big ? 0.62 : 0.5, mesh: o, near: p.g });
    shade.push({ x, z, rx: L * 1.05, rz: 0.55, a, k: 0.85 });
    blobs.push({ x, z, h: 0.45, w: Math.abs(Math.cos(a) * SUN.z + Math.sin(a) * SUN.x) * L });
  });
  // split-rail fence beside the track: jump it or go through it
  const wm = T.log.clone(),
    wn = T.logN.clone();
  for (const t of [wm, wn]) {
    t.repeat.set(0.9, 0.5);
    t.needsUpdate = true;
  }
  const post = new THREE.CylinderGeometry(0.07, 0.085, 1.38, 9, 4),
    rail = new THREE.CylinderGeometry(0.042, 0.055, 2.75, 8, 6),
    wob = (g, k) => {
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const y = p.getY(i);
        p.setX(i, p.getX(i) * (1 + k * Math.sin(y * 9 + i)) + k * 0.1 * Math.sin(y * 2.3));
        p.setZ(i, p.getZ(i) + k * 0.1 * Math.cos(y * 3.1));
      }
      g.computeVertexNormals();
    };
  wob(post, 0.1);
  wob(rail, 0.16);
  rail.rotateX(Math.PI / 2);
  const wood = new THREE.MeshStandardMaterial({
      map: wm,
      normalMap: wn,
      color: new THREE.Color().setRGB(2.6, 2.3, 1.95, THREE.LinearSRGBColorSpace),
      roughness: 0.95,
      defines: { STANDARD: '', SNOWY: '' },
    }),
    at = i => {
      const z = 5 + i * 2.6,
        x = roadX(z) - 6.4;
      return new V3(x, height(x, z), z);
    };
  // posts and rails are drawn in two batches; a rail that breaks off keeps its place in the batch and flies on its own
  const O = new THREE.Object3D(),
    posts = new THREE.InstancedMesh(post, wood, 17),
    rails = new THREE.InstancedMesh(rail, wood, 32);
  let rn = 0;
  W.fence = rails;
  for (let i = 0; i < 17; i++) {
    const a = at(i);
    O.position.copy(a);
    O.position.y += 0.53;
    O.rotation.set((R() - 0.5) * 0.1, R() * 6, (R() - 0.5) * 0.1);
    O.updateMatrix();
    posts.setMatrixAt(i, O.matrix);
    if (i < 16 && i !== 8) {
      const b = at(i + 1),
        seg = { a, b, broken: false, m: [] };
      for (const h of [0.42, 0.86]) {
        const k = new THREE.Object3D();
        k.position.lerpVectors(a, b, 0.5);
        k.position.y += h;
        k.lookAt(b.x, b.y + h + (R() - 0.5) * 0.1, b.z);
        k.updateMatrix();
        const id = rn++;
        k.userData.place = () => {
          k.updateMatrix();
          rails.setMatrixAt(id, k.matrix);
          rails.instanceMatrix.needsUpdate = true;
        };
        k.userData.place();
        seg.m.push(k);
      }
      W.rails.push(seg);
    }
  }
  rails.count = rn;
  for (const o of [posts, rails]) {
    o.castShadow = o.receiveShadow = true;
    o.computeBoundingSphere();
    o.boundingSphere.radius += 8; // a rail that was knocked off lies a few metres away
    scene.add(o);
  }
  // stones in the creek and along it, more of them where it runs fast
  const wetStones = [],
    vLevel = m => {
      m.defines = { ...m.defines, SNOWY: '', CREEK: '' };
      m.onBeforeCompile = s => {
        Object.assign(s.uniforms, uniforms, { uCk: { value: creekMap } });
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nuniform highp sampler2D uCk; varying float vLevel;')
          .replace(
            '#include <begin_vertex>',
            '#include <begin_vertex>\n{ float t = (instanceMatrix[3].z + 225.) * 2.; vLevel = mix(texelFetch(uCk, ivec2(int(t), 0), 0).z, texelFetch(uCk, ivec2(int(t) + 1, 0), 0).z, fract(t)); }',
          );
      };
      return m;
    },
    rockC = vLevel(grey(std('rock', { color: ROCK }), '.66')),
    bouC = vLevel(grey(std('boulder', { color: BOULDER }), '.6')),
    creek = {};
  for (let i = 0; i < 150; i++) {
    const z = -84 + 168 * R2(),
      c = creekAt(z),
      e = (R2() * 2 - 1) ** 3 * 0.35 + (R2() * 2 - 1) * 0.75,
      x = c.x + e * (c.half + 0.9),
      big = i < 12 && Math.abs(z - 20.5) > 6 && Math.abs(z + 13.5) > 6 && Math.abs(z - 6) > 7,
      s = big ? 0.32 + 0.4 * R2() : 0.07 + 0.2 * R2() ** 2;
    if (!big && R2() > 0.45 + c.fast) continue;
    if (trailDist(x, z) < 1.4 && s > 0.14) continue;
    const k = big ? 'boulder' : 'rock' + (1 + ((R2() * 3) | 0)),
      m = P[k].m,
      w = Math.max(m.hi[0], m.hi[2]) * s,
      y = height(x, z) - 0.16 * m.hi[1] * s;
    (creek[k] ??= []).push({ x, z, y, s, a: R2() * 6.28 });
    if (y + m.hi[1] * s > c.level + 0.02 && Math.abs(x - c.x) < c.half) wetStones.push({ x, z, r: w * 0.62 });
    if (m.hi[1] * s > 0.42) W.solids.push({ x, z, r: w * 0.8, h: m.hi[1] * s, y: height(x, z) });
    if (Math.abs(x - c.x) > c.half) shade.push({ x, z, rx: w * 1.5, rz: w * 1.5, k: 0.7 });
  }
  wetStones.sort((a, b) => b.r - a.r);
  for (const k in creek) {
    for (const t of creek[k])
      t.m = new THREE.Matrix4().compose(
        new V3(t.x, t.y, t.z),
        Q.setFromEuler(E.set((R2() - 0.5) * 0.4, t.a, (R2() - 0.5) * 0.4)),
        new V3(t.s, t.s * 0.85, t.s),
      );
    strew(k, k === 'boulder' ? bouC : rockC, creek[k], false);
  }
  // low shrubs: sage and rabbitbrush on dry ground, rose near the trees, willow along the water
  const shrubs = [],
    bush = (x, z, kind, s) => shrubs.push({ x, z, kind, s: CELLS[kind] * s });
  for (let i = 0; i < 4200 && shrubs.length < (small ? 380 : 640); i++) {
    const a = R2() * 6.283,
      r = 128 * Math.sqrt(R2()),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r,
      n = Math.sin(x * 0.071 + 0.7) * Math.sin(z * 0.063 + 2) + 0.55 * Math.sin(x * 0.19 - z * 0.14);
    if (
      (n <= 0.3 && n >= -0.75) || // nothing grows here anyway
      r < 7 ||
      Math.abs(x - creekX(z)) - creekHalf(z) < 9 ||
      Math.abs(x - roadX(z)) < 4.5 ||
      MEADOWS.some(p => Math.hypot(p.x - x, p.z - z) < p.r * 1.2) ||
      PATCHES.some(p => Math.hypot(p.x - x, p.z - z) < p.r) ||
      trailDist(x, z) < 1.3
    )
      continue;
    if (n > 0.3) bush(x, z, R2() < 0.74 ? 0 : 1, 0.7 + 0.9 * R2());
    else if (n < -0.75 && R2() < 0.5) bush(x, z, 3, 0.8 + 0.7 * R2());
  }
  for (const [x, z, , h] of GROVES)
    for (let i = 0; i < 2; i++) {
      const a = R2() * 6.28,
        r = 1.2 + h * 0.16 + R2() * 1.6;
      if (R2() < 0.6 && !BEDS.some(b => Math.hypot(b.x - x - Math.cos(a) * r, b.z - z - Math.sin(a) * r) < b.r + 0.6))
        bush(x + Math.cos(a) * r, z + Math.sin(a) * r, 3, 0.7 + 0.6 * R2());
    }
  for (let z = -122; z < 122; z += 0.9) {
    const s = R2() < 0.5 ? -1 : 1,
      c = creekAt(z),
      n = Math.sin(z * 0.17 + s * 1.9) + 0.6 * Math.sin(z * 0.41 + s),
      x = c.x + s * (c.half + 1.1 + 3.4 * R2() ** 1.5);
    // the shore of the pool stays open towards the meadow: that is where they drink
    if (n < 0.25 || trailDist(x, z) < 1.9 || (z > -9 && z < 24 && s > 0) || Math.hypot(x - WALLOW.x, z - WALLOW.z) < 4) continue;
    bush(x, z, R2() < 0.82 ? 2 : 3, 0.55 + 0.6 * R2());
  }
  for (const s of shrubs) if (s.kind === 2) blobs.push({ x: s.x, z: s.z, h: s.s * 0.62, w: s.s * 0.34, k: 0.55 });
  for (const t of close) shade.push({ x: t.x, z: t.z, rx: t.h * 0.09, rz: t.h * 0.09, k: 0.65 });
  uniforms.uMask.value = shadowMask(renderer, trees, T, blobs, q.mask || 2048);
  const M = makeMeadow(renderer, q, T, u);
  scene.add(...M.objects);
  W.meadow = M;
  scene.add(makeShrubs(shrubs, u, M.plant));
  const near = nearTrees(
    close.map(t => Object.assign(t, { row: t.kind, kind: t.kind > 2 ? 1 : 0 })),
    T,
    u,
  );
  scene.add(...near.objects);
  const stain = stains(shade, 72, u);
  scene.add(stain.mesh);
  // trees to rub antlers on, and trees nobody can walk through
  // is the line from a to b free of trunks, branches, shrubs, boulders and hills? For cameras: `room` is how wide it has to be
  W.clear = (ax, ay, az, bx, by, bz, room = 0.12) => {
    const dx = bx - ax,
      dy = by - ay,
      dz = bz - az,
      l2 = dx * dx + dz * dz || 1e-6,
      // a cone standing on the ground: r0 wide at the foot, r1 at height h
      hit = (x, z, h, r0, r1) => {
        const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1),
          R = Math.max(r0, r1) + room,
          d2 = (ax + dx * t - x) ** 2 + (az + dz * t - z) ** 2;
        if (d2 > R * R) return false;
        const y = ay + dy * t - height(x, z);
        return y < h && d2 < (lerp(r0, r1, clamp(y / h, 0, 1)) + room) ** 2;
      };
    for (let i = 1; i < 10; i++) if (ay + dy * i * 0.1 < height(ax + dx * i * 0.1, az + dz * i * 0.1) + 0.03) return false;
    for (const t of trees) {
      // spruces are green to the ground, aspens carry their leaves above a thin stem
      const aspen = t.own ? t.kind === 1 : t.kind === 3 || t.kind === 4;
      if (!aspen && hit(t.x, t.z, t.h, t.h * 0.15, 0.05)) return false;
      if (aspen && (hit(t.x, t.z, t.h * 0.42, 0.16, 0.12) || (hit(t.x, t.z, t.h, 0.2, t.h * 0.15) && Math.max(ay, by) - height(t.x, t.z) > t.h * 0.36)))
        return false;
    }
    for (const s of shrubs) if (hit(s.x, s.z, s.s * 0.8, s.s * 0.4, s.s * 0.3)) return false;
    for (const s of W.solids) if (!s.tree && hit(s.x, s.z, s.h, s.r, s.r * 0.6)) return false;
    return true;
  };
  W.land = { meadows: MEADOWS, shortAt };
  close.forEach((t, i) => {
    const o = { x: t.x, z: t.z, r: t.r, h: t.h, y: height(t.x, t.z), tree: t };
    W.solids.push(o);
    if (i >= GROVES.length && i < GROVES.length + RUBS.length) (W.rubs ??= []).push(o);
  });
  // ---- sky, water, life
  const amb = MODEL.AMB,
    fogSpots = [];
  for (let i = 0; i < 26; i++) {
    const z = -62 + i * 5,
      c = creekAt(z);
    fogSpots.push([c.x + (R2() - 0.5) * 7, c.level - 0.1, z, R2()]);
  }
  for (let i = 0; i < 12; i++) {
    const a = R2() * 6.28,
      r = 30 + 60 * R2(),
      x = Math.cos(a) * r,
      z = Math.sin(a) * r;
    fogSpots.push([x, height(x, z) - 0.2, z, R2()]);
  }
  const S = makeSky(scene, renderer, q, T, { sun, bounce }, amb, fogSpots);
  W.sky = S.dome;
  const [pan, panM] = woods.userData.panorama(renderer),
    water = makeWater({ dome: S.uniforms, pan, panM, gain: T.gain }, wetStones, u);
  scene.add(water.mesh);
  W.water = { depth: waterDepth, level: waterLevel, touch: water.touch };
  const life = (W.life = makeLife(scene, T, u, small));
  // ---- hour and weather. set({ hour, fog, cloud, rain, wind, snow }, seconds) or the name of a mood
  let moodAt = -9;
  W.set = (p, secs) => (S.set(p, secs), W);
  W.weather = (name, secs = 8) => {
    if (secs < 0.1) moodAt = W.time;
    return W.set(name, secs);
  };
  // how much snow lies. Said right after a mood was put on all at once, it belongs to that picture and does not take its time either
  W.snow = (k, secs = W.time - moodAt < 0.5 ? 0 : 6) => W.set({ snow: k }, secs);
  W.now = S.now;
  W.wind = S.wind;
  // ---- food, bark, beds
  W.forage = (x, z) => (waterDepth(x, z) > 0 ? 0 : M.food.forage(x, z) * (1 - 0.55 * S.now.snow));
  W.eat = M.food.eat;
  W.wallow = WALLOW;
  W.beds = BEDS;
  W.patches = PATCHES;
  const shaking = new Map();
  W.rub = (i, k = 0.3) => {
    const o = typeof i === 'number' ? W.rubs[i] : i,
      t = o?.tree;
    if (!t) return;
    t.bare = Math.min(1.3, (t.bare || 0) + k * 0.12);
    near.set(t, 1, t.kind ? -1 - t.bare : t.bare);
    shaking.set(t, Math.min(1, (shaking.get(t) || 0) + k * 0.7));
  };
  const right = new V3().crossVectors(new V3(0, 1, 0), SUN).normalize(),
    up = new V3().crossVectors(SUN, right);
  let sorted = -9;
  W.detail = k => {
    u.uFar.value = 1 / k; // 1 = as designed; lower draws the single blades less far out
    S.thin = k < 0.7; // no sheets of mist, half the leaves
    life.thin(k < 0.7);
  };
  // where the player's hooves stand: they part the grass, leave prints and rings
  const legs = u.uLeg.value,
    down = [0, 0, 0, 0],
    who = [];
  const soft = (x, z) => {
    if (S.now.snow > 0.3 || Math.hypot(x - WALLOW.x, z - WALLOW.z) < 2.6 || waterDepth(x + 1.3, z) > 0 || waterDepth(x - 1.3, z) > 0) return 0.85;
    return trailDist(x, z) < 0.6 ? 0.6 : Math.abs(x - roadX(z)) < 1.6 ? 0.45 : 0;
  };
  function hooves(dt) {
    const G = window.__game,
      L = G?.me?.rig?.legs;
    if (!L) return;
    const r = G.me.rig;
    for (let i = 0; i < 4 && i < L.length; i++) {
      const p = L[i].T,
        on = !L[i].swing && !r.air ? 1 : 0;
      if (!p) return;
      if (on && !down[i]) {
        const d = waterDepth(p.x, p.z);
        if (d > 0.01) water.touch(p.x, p.z, clamp(0.2 + r.v * 0.05, 0.2, 0.5));
        else {
          const k = soft(p.x, p.z);
          if (k) stain.print(p.x, p.z, r.yaw, k, W.time);
        }
      } else if (!on && down[i]) legs[4 + i].set(legs[i].x, legs[i].y, 0, 1);
      down[i] = on;
      legs[i].set(p.x, p.z, 0, legs[i].w + ((on ? 1 : 0.55) - legs[i].w) * Math.min(1, dt * 14));
      legs[4 + i].w *= Math.exp(-dt * 2.4);
    }
    let n = 0;
    const see = (x, z, v) => {
      const w = (who[n++] ??= { x: 0, z: 0, v: 0 });
      w.x = x;
      w.z = z;
      w.v = v;
    };
    see(r.pos.x, r.pos.z, r.v);
    for (const h of G.all || []) if (!h.away && n < 9) see(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s, h.e.rig.v * 0.6);
    who.length = n;
  }
  // where he feeds the grass is pushed aside, so that his mouth can be seen
  function muzzle(dt, G) {
    const r = G.me.rig,
      m = u.uMouth.value,
      eats = !r.dead && (r.graze > 0.25 || (r.mode === 'act' && r.acts?.name === 'graze'));
    if (eats && G.needs) {
      const p = G.needs.mouth(1.55),
        k = m.w < 0.02 ? 1 : 1 - Math.exp(-dt * 3);
      m.x += (p.x - m.x) * k;
      m.y += (p.z - m.y) * k;
    }
    m.w += ((eats ? 1 : 0) - m.w) * (1 - Math.exp(-dt * 1.6));
    if (!eats && m.w < 0.005) m.w = 0;
  }
  let dressed = false;
  W.update = (dt, cam, focus, elks) => {
    W.time += dt;
    middle.copy(focus);
    // the car stands in the same rain and snow as everything else
    if (!dressed && window.__game?.car?.group) {
      dressed = true;
      window.__game.car.group.traverse(o => {
        for (const m of [o.material].flat())
          if (m?.isMeshStandardMaterial && !m.transparent && !m.defines?.SNOWY) (m.defines = { ...m.defines, SNOWY: '' }), (m.needsUpdate = true);
      });
    }
    u.uT.value = W.time;
    u.uFlow.value = W.time % 600;
    S.update(dt, cam, focus);
    W.white = S.now.snow;
    W.wet = S.now.wet;
    W.raining = S.now.rain;
    water.update(dt, S.now.rain * (1 - ss(0.02, 0.25, S.now.snow)));
    M.food.grow(dt);
    hooves(dt);
    const flew = life.update(dt, cam, who, S);
    if (flew) window.__game?.fire?.('birds', { n: flew });
    for (const [t, k] of shaking) {
      const n = k * Math.exp(-dt * 2.6);
      near.set(t, 0, n < 0.004 ? 0 : n);
      n < 0.004 ? shaking.delete(t) : shaking.set(t, n);
    }
    const G = window.__game;
    if (G?.me?.rig) muzzle(dt, G);
    if (G?.car?.group) {
      const { position: p, rotation: q } = G.car.group,
        [a, b] = u.uCar.value;
      a.set(p.x, p.z, Math.sin(q.y), Math.cos(q.y));
      b.set(G.car.half?.x ?? 0.98, G.car.half?.z ?? 2.28, 0, 1);
    }
    const E = u.uE.value;
    for (let i = 0; i < 8; i++) {
      const e = elks[i];
      e ? E[i].set(e.x, e.z, e.r, e.k) : E[i].set(0, 0, 1, 0);
    }
    if (W.time - sorted > 0.7 || W.time < sorted) {
      sorted = W.time;
      woods.userData.sort(cam.position);
    }
    if (sun.shadow.map) {
      uniforms.uShM.value = sun.shadow.map.texture;
      uniforms.uShX.value = sun.shadow.matrix;
      // Closed cloud leaves no sharp shadows. They fade with the sun, and once nothing is left of them the map need not be drawn either
      const k =
        (uniforms.uShK.value =
        sun.shadow.intensity =
          ss(0.29, 0.5, uniforms.uSunC.value.g / Math.max(uniforms.uSkyC.value.g, 1e-4)) * (1 - ss(0.45, 1, S.now.cloud) * S.dark));
      sun.shadow.autoUpdate = k > 0;
    }
    const st = (2 * SB) / q.shadow,
      a = Math.round(focus.dot(right) / st) * st,
      b = Math.round((focus.dot(up) + 1.0) / st) * st,
      c = focus.dot(SUN);
    sun.target.position.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(SUN, c);
    sun.position.copy(sun.target.position).addScaledVector(SUN, 45);
  };
  W.cull = cam => {
    M.cull(cam);
    near.cull(cam, W.time < 0.1);
    pick(cam, W.time < 0.1);
  };
  return W;
}
