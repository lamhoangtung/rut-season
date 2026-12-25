// Wolves and the bear as the game sees them: reads their meshes, dresses them, and looks after everything such an animal needs every
// frame. What they do and why is in wolf.js and bear.js.
//   const d = await loadBeast('wolf', touch)        meshes and pictures, once
//   const T = makeTroop(G); T.add(d, { coat: 'grey', x, z, scale, … })      a record like the ones of the herd: { e, s, kind, hp, … }
//   T.update(dt, think), T.finish(dt)               think(h, dt) returns what the rig is told: { dir, speed, face }
import * as THREE from 'three';
import { Elk } from './elk-model.js';
import { KINDS } from './elk-kinds.js';
import { lockMaterial, plainMaterial, eyeMaterial, fleshMaterial } from './coat.js';
import { BeastRig } from './beast-rig.js';
import { clamp, wrap } from './elk-math.js';
import { tufts, tuftTexture, lockPicture } from './beast-fur.js';
import { selfShade } from './hide.js';
import { WOLF } from './wolf-body.js';
const V3 = THREE.Vector3,
  PAGE = typeof Image !== 'undefined', // tests in Node have no pictures
  BODY = { wolf: () => WOLF, bear: async () => (await import('./bear-body.js')).BEAR };

// ---- the mesh, unpacked
const lin = c => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
function read(M, raw, p) {
  const n = p.n,
    g = new THREE.BufferGeometry(),
    q = new Uint16Array(raw, p.p, n * 3),
    n8 = new Int8Array(raw, p.nr, n * 4),
    uq = new Uint16Array(raw, p.uv, n * 2),
    c8 = new Uint8Array(raw, p.c, n * 4),
    f8 = new Int8Array(raw, p.f, n * 4),
    pos = new Float32Array(n * 3),
    nr = new Float32Array(n * 3),
    col = new Float32Array(n * 3),
    fur = new Float32Array(n * 4),
    gloss = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      pos[i * 3 + k] = M.lo[k] + (q[i * 3 + k] / 65535) * (M.hi[k] - M.lo[k]);
      nr[i * 3 + k] = n8[i * 4 + k] / 127;
      col[i * 3 + k] = lin(c8[i * 4 + k] / 255);
      fur[i * 4 + k] = f8[i * 4 + k] / 127;
    }
    fur[i * 4 + 3] = (f8[i * 4 + 3] / 127) * 0.12;
    gloss[i] = c8[i * 4 + 3] / 255;
  }
  const put = (k, a, size) => g.setAttribute(k, new THREE.BufferAttribute(a, size)),
    byte = (at, f) => f.from(new Uint8Array(raw, at, n * 4), f === Float32Array ? x => x / 255 : x => x);
  put('position', pos, 3);
  put('normal', nr, 3);
  put('uv', Float32Array.from(uq, x => x / 65535), 2); // prettier-ignore
  put('color', col, 3);
  put('fur', fur, 4);
  put('gloss', gloss, 1);
  put('skinIndex', byte(p.k, Uint16Array), 4);
  put('skinWeight', byte(p.w, Float32Array), 4);
  const index = l => new THREE.BufferAttribute(new Uint16Array(raw, l.i, l.t * 3), 1),
    fewer = l => {
      const o = new THREE.BufferGeometry();
      for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
      return o.setIndex(index(l));
    };
  g.setIndex(index(p));
  if (p.lod) g.userData.lod = [g, ...p.lod.map(fewer)];
  if (p.shell) g.userData.shell = p.shell.map(fewer);
  return g;
}

// the ends of the lower teeth, seen from the joint of the jaw: the foremost ones and the longest on each side
function lowerTeeth(g, meta) {
  const at = meta.joints.findIndex(j => j[0] === 'jaw'),
    [, , x0, y0, z0] = meta.joints[at],
    { position: p, skinIndex: b, skinWeight: w } = g.attributes,
    best = [-9, -9, -9],
    out = [];
  for (let i = 0; i < p.count; i++) {
    if (b.getX(i) !== at || w.getX(i) < 0.6) continue;
    const x = p.getX(i) - x0,
      y = p.getY(i) - y0,
      z = p.getZ(i) - z0;
    [z, z + 2 * y + (x > 0.004 ? 0 : -9), z + 2 * y + (x < -0.004 ? 0 : -9)].forEach((v, k) => v > best[k] && ((best[k] = v), (out[k] = new V3(x, y, z))));
  }
  return out.filter(Boolean);
}
// long hair, and the same with less and less of it
function long(body, meta, h) {
  const no = meta.joints.flatMap((j, i) => (h.not.test(j[0]) ? [i] : [])),
    g = tufts(body, h.count, { ...h, not: no }),
    per = g.userData.per,
    some = k => {
      const o = new THREE.BufferGeometry();
      for (const a in g.attributes) o.setAttribute(a, g.attributes[a]);
      return o.setIndex(new THREE.BufferAttribute(g.index.array.slice(0, Math.round(h.count * k) * per), 1));
    };
  return [g, some(0.5), some(0.24), some(0.09)];
}
const breath = () => new Promise(f => setTimeout(f, PAGE ? 8 : 0));
const known = {};
export function loadBeast(name, touch) {
  return (known[name] ??= (async () => {
    const L = PAGE && new THREE.TextureLoader(),
      at = f => new URL(`../assets/hunters/${f}${touch ? '_s' : ''}.webp`, import.meta.url).href,
      picture = async (f, srgb) => {
        if (!PAGE) return null;
        const t = await L.loadAsync(at(f));
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        return t;
      },
      [{ META, DATA }, spec] = await Promise.all([import(`../assets/hunters/${name}-mesh.js`), BODY[name]()]),
      coats = Object.keys(spec.coats).filter(c => !spec.coats[c].of),
      [normal, ...maps] = await Promise.all([picture(name + '_normal'), ...coats.map(c => picture(c + '_color', true))]),
      raw = Uint8Array.from(atob(DATA), c => c.charCodeAt(0)).buffer;
    // the solid shape, measured beforehand, has to be there before the first of them asks for it: measuring one takes a tenth of a second
    await import('./elk-hull.js').then(m => m.learnWild?.());
    // the game is already running while this is unpacked, so it is done in pieces with a picture between them
    const parts = {};
    for (const p of META.parts) {
      await breath();
      parts[p.name] = read(META, raw, p);
    }
    await breath();
    const { body } = parts,
      open = selfShade(body);
    for (const g of [body, ...(body.userData.lod || []), ...(body.userData.shell || [])]) g.setAttribute('open', open);
    await breath();
    KINDS[name] = { meta: META, parts: () => parts };
    const lock = PAGE ? tuftTexture(lockPicture()) : null,
      flat = PAGE ? new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) : null;
    if (flat) flat.needsUpdate = true;
    return {
      name,
      meta: META,
      spec,
      flat,
      sh: Object.fromEntries(
        coats.map((c, i) => [c, { map: maps[i], normalMap: normal, map2: maps[i], normalMap2: normal, lock, coatOf: () => Promise.resolve(null) }]),
      ),
      hair: lock && spec.fur ? long(body, META, spec.fur) : null, // the same for everybody of this kind
    };
  })());
}

// ---- dressing: the elk's own materials, told a few things about this animal
const also = (m, key, change) => {
  const first = m.onBeforeCompile,
    k = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    first(s, r);
    change(s);
  };
  m.customProgramCacheKey = () => k + key;
  return m;
};
// the coat of the painter was mixed for elk in evening light; these pictures are right as they are
const plain = (r, g, b) => new THREE.Color().setRGB(r / 0.665, g / 0.59, b / 0.5, THREE.LinearSRGBColorSpace);
// ring and middle of the iris: amber for a wolf, and what else its file says
const iris = (ball, look, { deep = [0.3, 0.125, 0.018], pale = [0.52, 0.3, 0.07], big = 0.86 } = {}) =>
  also(eyeMaterial(ball), 'round' + deep + pale + big, s => {
    const num = x => x.toFixed(4),
      rgb = c => `vec3(${c.map(num).join(', ')})`;
    // a round pupil in an iris of threads, pale in the middle, with a dark ring round it
    s.fragmentShader = s.fragmentShader.replace(
      /\/\/ the ball rolls[\s\S]*?, pupil\);/,
      `vec3 ax = normalize(vec3(${look.map(num).join(', ')})), rt = normalize(cross(vec3(0., 1., 0.), ax)), hi = cross(ax, rt); vec2 e = vec2(dot(look, rt), dot(look, hi)); float r = length(e) * ${num(1 / big)}, an = atan(e.y, e.x);
        float fib = .5 + .25 * sin(an * 41. + 3. * sin(an * 7.)) + .25 * sin(an * 97. + r * 26.), iris = smoothstep(.72, .67, r), pupil = smoothstep(.235, .205, r);
        vec3 c = mix(${rgb(deep)}, ${rgb(pale)}, fib * .7 + .3 * smoothstep(.62, .28, r)); c *= mix(1., .16, smoothstep(.50, .70, r)); c = mix(vec3(.022, .015, .012), c, iris); c = mix(c, vec3(.0022, .0024, .0030), pupil);`,
    );
  });
function dress(e, d, coat) {
  const { spec } = d,
    sh = d.sh[coat],
    C = e.C;
  // dark hair throws back less of the sun than the coat of an elk
  const shine = (spec.shine ?? 1).toFixed(2),
    dull = s => (s.fragmentShader = s.fragmentShader.replace('shine = 1.;\n', `shine = ${shine};\n`));
  // a black nose, not the brown one of an elk
  also(e.skin.material, 'nose' + shine, s => {
    dull(s);
    s.fragmentShader = s.fragmentShader.replace('vec3(.030, .022, .020), vec3(.060, .047, .043)', 'vec3(.007, .006, .006), vec3(.018, .015, .015)');
  });
  // winter hair stands out further than the elk's
  also(e.furM, 'long' + shine, s => {
    dull(s);
    s.vertexShader = s.vertexShader.replace('min(fur.w, .055)', 'min(fur.w, .11)');
  });
  e.furM.userData.u.uFurK.value = spec.fur?.out ?? 0.5;
  e.small[0].material = iris(e.K.ball, d.meta.look, spec.eye);
  // the mouth lies further back than an elk's, and lids are not inside of it
  // and no light gets into a mouth that is shut
  e.gape = { value: 1 };
  for (const m of e.small.slice(1)) {
    const lids = m.geometry === e.K.parts.lids;
    m.material = also(fleshMaterial({ side: lids ? THREE.DoubleSide : THREE.FrontSide }), lids ? 'lid' : 'maw', s => {
      s.vertexShader = s.vertexShader.replace('smoothstep(1.40, 1.64, position.z)', lids ? '1.' : 'smoothstep(1.10, 1.36, position.z)');
      if (lids) return;
      s.uniforms.uGape = e.gape;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform float uGape;')
        .replace('mix(.22, .80, vDeep);', 'mix(.22, .80, vDeep) * uGape;')
        .replace('mix(.45, .85, vDeep);', 'mix(.45, .85, vDeep) * uGape; reflectedLight.directSpecular *= uGape;');
    });
  }
  e.ears.material = plainMaterial({ normalMap: d.flat, vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }, { rim: '.5', thin: true, key: 'cup1' }, C);
  // hair cards over the short shells: this is what gives the outline of a wolf
  if (d.hair) {
    const m = (e.lockM = also(lockMaterial(sh, e.skin.material.color, C), 'guard' + shine, s => {
        dull(s);
        // the coat under a tuft without its painted hairs: otherwise a tuft that stands on a dark one is dark all over, like a scale.
        // Black ends belong to single guard hairs, so the darker strands get them and the others stay as they are
        s.fragmentShader = s.fragmentShader
          .replace('textureSize(uCoat, 0).x)) - 9.)', 'textureSize(uCoat, 0).x)) - 6.)')
          .replace('#include <color_fragment>', 'diffuseColor.rgb *= vColor.r * mix(1., vColor.g, smoothstep(.8, .25, strand));');
      })),
      s = (e.mane = new THREE.SkinnedMesh(d.hair[0], m));
    e.hairs = d.hair;
    s.bind(e.skeleton, new THREE.Matrix4());
    s.frustumCulled = false;
    s.receiveShadow = true;
    e.group.add(s);
  }
}

export const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
export const far = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b));
const still = { dir: null, speed: 0, face: null };

// ---- getting somewhere. crowd() = everybody who may stand in the way
//   F.told(h)                         nothing at all: stands where it is
//   F.walk(h, x, z, v, dt, {…})       towards a place at v metres a second, round whatever stands there
//   F.turnTo(h, o, yaw)               looks that way, and steps round if the neck alone does not do it
export function feet(nav, crowd) {
  // on: running flat out at somebody. Only trees, rocks and those named in it are gone round, a shoulder is not
  const none = [],
    inps = new WeakMap();
  function told(h) {
    let o = inps.get(h);
    if (!o) inps.set(h, (o = { dir: null, speed: 0, face: null }));
    o.dir = o.face = null;
    o.speed = 0;
    return o;
  }
  function walk(h, x, z, v, dt, { stop = 0.4, face = null, past = null, room = 0.1, on = false, sharp = false } = {}) {
    const o = told(h),
      r = h.e.rig,
      d = Math.hypot(x - X(h), z - Z(h)),
      want = Math.atan2(x - X(h), z - Z(h)),
      k = 1 / (h.s * h.pace);
    if (d < stop) {
      if (face != null) turnTo(h, o, face);
      return o;
    }
    if ((h.feel = (h.feel || 0) - dt) < 0) {
      h.feel = 0.1 + 0.05 * Math.random();
      h.dev = wrap(nav.around(h, want, Math.max(v, 1), on ? (on.length ? on : none) : crowd(), room, past) - want);
    }
    h.devS = (h.devS || 0) + ((h.dev || 0) - (h.devS || 0)) * (1 - Math.exp(-9 * dt));
    const err = wrap(want + h.devS - r.yaw);
    o.dir = face != null ? want + h.devS : r.yaw + clamp(err, -1, 1);
    // beside somebody who runs there is no slowing down for a place that runs along
    o.speed =
      (on ? v : Math.min(v, 0.5 + (d - stop) * 2.2 + (v > 6 ? 4 : 0))) *
      k *
      (face != null ? 1 : 1 - (sharp ? (0.85 * clamp(Math.abs(err) - 0.35, 0, 0.9)) / 0.9 : 0.45 * clamp(Math.abs(err) - 0.8, 0, 1)));
    o.face = face;
    return o;
  }
  function turnTo(h, o, a) {
    const r = h.e.rig;
    if (Math.abs(wrap(a - r.yaw)) > 0.5 || (h.turning && Math.abs(wrap(a - r.yaw)) > 0.12)) {
      h.turning = true;
      o.dir = a;
      o.speed = 0.5;
    } else h.turning = false;
    r.lookAt = r.yaw + clamp(wrap(a - r.yaw), -1.2, 1.2);
    return o;
  }
  return { told, walk, turnTo };
}

// where a log is felt: how far ahead of the middle, how thick, in the animal's own metres
const BUFFER = {
  wolf: [
    [1.5, 0.2],
    [0.95, 0.42],
    [-0.75, 0.3],
  ],
  bear: [
    [1.4, 0.26],
    [0.95, 0.5],
    [-0.6, 0.55],
  ],
};
// ---- everybody of one file: moved, kept apart from everything, drawn with as much detail as the distance deserves
export function makeTroop(G) {
  const all = [],
    seen = new THREE.Frustum(),
    m = new THREE.Matrix4(),
    ball = new THREE.Sphere(new V3(), 1),
    sway = new V3(),
    spot = new V3();
  let beat = 0,
    split = false,
    late = false;
  function add(d, { coat, x = 0, z = 0, yaw = 0, scale = 0.56, pace = 1, hp = 60, tint, self, ...o } = {}) {
    const s = scale,
      ground = (a, b) => G.height(a * s, b * s) / s,
      K = d.spec.coats[coat],
      e = new Elk(d.sh[K.of || coat], {
        kind: d.name,
        layers: 1 + Math.min(6, G.Q?.cow ?? 5),
        scale: s,
        tint: plain(...(tint || K.tint || [1, 1, 1])),
        lockCount: 0,
        ground,
        x: x / s,
        z: z / s,
        yaw,
      });
    e.rig = new BeastRig(d.meta, d.spec, { ground, x: x / s, z: z / s, yaw });
    if (PAGE) dress(e, d, K.of || coat);
    e.C.uSelf.value.set(...(self || K.self || [0, 0, 0, 1]));
    d.tips ??= lowerTeeth(e.K.parts.mouth, d.meta);
    const h = {
      e,
      s,
      kind: d.name,
      tips: d.tips,
      coat,
      pace,
      bull: false,
      hp,
      max: hp,
      since: 99,
      t: 0,
      dir: yaw,
      home: new V3(x, 0, z),
      owe: 0,
      dt: 0,
      near: 99,
      ...o,
    };
    G.scene?.add(e.group);
    e.rig.keep = T => {
      G.contacts?.hoof(h, T);
      clear(h, T);
    };
    all.push(h);
    return h;
  }
  const span = (h, p) => Math.hypot(X(h) - p.x, Z(h) - p.z),
    pan = h => G.view?.pan?.(spot.set(X(h), h.e.rig.pos.y * h.s, Z(h))) ?? 0,
    loud = (h, reach = 40) => Math.max(0, Math.min(1, 1.12 - h.near / reach));
  // soft feet: a wolf is heard when it runs, and close by
  function noises(h) {
    const r = h.e.rig,
      { snd, fx } = G,
      heavy = h.kind === 'bear';
    for (const v of r.events) {
      if (v.type === 'step') {
        const g = loud(h, heavy ? 30 : 17) * (heavy ? 0.9 : 0.42);
        if (g > 0.03) {
          const x = v.x * h.s,
            z = v.z * h.s,
            deep = G.world?.water?.depth(x, z) || 0;
          if (deep > 0.04) snd?.splash?.(0.25 + 0.4 * v.force, pan(h), g);
          else snd?.step?.(v.force * (heavy ? 0.8 : 0.4), Math.abs(x - G.roadX(z)) < 3.2, pan(h), g);
        }
      } else if (v.type === 'fall') {
        snd?.body?.(pan(h), loud(h) * (heavy ? 1 : 0.6));
        fx?.dust?.(spot.set(X(h), h.e.rig.pos.y * h.s, Z(h)), 6);
      } else if (v.type === 'headfall') snd?.head?.(pan(h), loud(h), false);
      h.hear?.(v);
    }
    r.events.length = 0;
  }
  // a paw presses the grass down and keeps the light from the ground below it, and lets go of it when it is a hand's breadth up
  function shades(h) {
    const r = h.e.rig,
      s = h.s,
      put = G.fx?.underfoot;
    if (!put || h.near > 20 || !h.e.group.visible || r.dead || r.down) return;
    const g = G.height,
      x0 = X(h),
      z0 = Z(h),
      nx = g(x0 - 0.5, z0) - g(x0 + 0.5, z0),
      nz = g(x0, z0 - 0.5) - g(x0, z0 + 0.5),
      heavy = h.kind === 'bear',
      size = (heavy ? 0.17 : 0.1) * s;
    // a bear stands on its whole hind foot
    for (const L of r.legs)
      for (let i = 4; i > (heavy && !L.front ? 2 : 3); i--) {
        const p = r.P[L.j[i]],
          x = p.x * s,
          z = p.z * s,
          y = g(x, z),
          off = Math.max(0, p.y - y / s - r.rest[L.j[i]].y - 0.01) / 0.16;
        if (off < 1) put(x, y, z, size * (1 + 0.8 * off), (1 - off) * (1 - off) * 0.9, nx, nz);
      }
  }
  function update(dt, think) {
    if (!(dt > 0)) return;
    beat++;
    const me = G.me.rig.pos,
      cam = G.cam?.position || me,
      g = G.gust ?? 0.5;
    sway.set(0.01, 0, 0.007).multiplyScalar(g * (1 + 0.6 * Math.sin(G.time * 2.3)));
    for (let i = 0; i < all.length; i++) {
      const h = all[i];
      h.skip = true;
      if (h.away) continue;
      const r = h.e.rig;
      h.near = Math.min(span(h, me), span(h, cam));
      h.owe += dt;
      // far off or out of sight it moves in longer steps, and nobody sees the difference
      const out = !h.e.group.visible,
        every = r.mode === 'attack' ? 1 : h.near > 45 ? 4 : h.near > 26 ? (out ? 4 : 2) : out && h.near > 9 ? 2 : 1;
      r.far = h.near > 40;
      if (every > 1 && (beat + i) % every && h.owe < 0.075) continue;
      h.skip = false;
      h.dt = h.owe;
      h.owe = 0;
      r.wade = (G.world?.water?.depth(X(h), Z(h)) || 0) / h.s;
      h.since += h.dt;
      if (h.dead) {
        h.gone = (h.gone || 0) + h.dt;
        h.e.pose(h.dt * h.pace, still);
        continue;
      }
      r.lookAt = null;
      // somebody else may have it on a lead: a scene, a test. { dir, speed, face, be: { howl: 1 } }
      if (h.led) for (const k in r.spec.postures) r.be[k] = h.led.be?.[k] || 0;
      const inp = h.led || think(h, h.dt) || still;
      h.wish = inp.dir != null ? inp.speed : 0;
      h.e.pose(h.dt * h.pace, inp);
    }
    if (!split) settle(dt);
  }
  // The second half of a frame: nobody inside anybody, then the bones follow. The game may call it once contacts are solved; as long as
  // it does not, update() ends with it
  function finish(dt) {
    split = true;
    settle(dt);
  }
  // no paw comes down in a log
  function clear(h, T) {
    const s = h.s,
      room = (h.kind === 'bear' ? 0.2 : 0.13) * s;
    for (const o of G.world?.logs || []) {
      const x = T.x * s - o.x,
        y = T.z * s - o.z;
      if (Math.abs(x) > o.L + 1 || Math.abs(y) > o.L + 1) continue;
      const c = Math.cos(o.a),
        k = Math.sin(o.a),
        u = clamp(x * c - y * k, -o.L, o.L);
      let ex = x - u * c,
        ez = y + u * k;
      const d = Math.hypot(ex, ez),
        gap = o.r + room - d;
      if (gap <= 0) continue;
      // back to the side the animal is on
      const mx = X(h) - o.x,
        mz = Z(h) - o.z,
        v = clamp(mx * c - mz * k, -o.L, o.L),
        bx = mx - v * c,
        bz = mz + v * k,
        b = Math.hypot(bx, bz) || 1;
      if (ex * bx + ez * bz < 0 || d < 0.02) (ex = (bx / b) * d), (ez = (bz / b) * d), (T.x = (o.x + u * c + ex) / s), (T.z = (o.z - u * k + ez) / s);
      T.x += ((bx / b) * gap) / s;
      T.z += ((bz / b) * gap) / s;
    }
  }
  // Fallen logs are as high as these two carry their heads and forelegs: they stop a head's length before one, not with the chest against it
  function fend(h) {
    const r = h.e.rig,
      s = h.s,
      logs = G.world?.logs;
    if (!logs || r.dead || h.near > 40) return;
    const up = r.air ? (r.jumpY + r.y0 - r.ground(r.pos.x, r.pos.z)) * s : 0;
    for (const o of logs) {
      if (Math.abs(o.x - X(h)) > o.L + 2 || Math.abs(o.z - Z(h)) > o.L + 2 || up > o.h - 0.22) continue;
      const c = Math.cos(o.a),
        k = Math.sin(o.a);
      for (const [z, thick] of h.kind === 'bear' ? BUFFER.bear : BUFFER.wolf) {
        const x = X(h) + Math.sin(r.yaw) * z * s - o.x,
          y = Z(h) + Math.cos(r.yaw) * z * s - o.z,
          u = clamp(x * c - y * k, -o.L, o.L),
          ex = x - u * c,
          ez = y + u * k,
          d = Math.hypot(ex, ez) || 0.01,
          gap = d - o.r - 0.04 - thick * s;
        if (gap < 0) G.solid.push(r, ex / d, ez / d, -gap / s);
      }
    }
  }
  // an open mouth reaches further than the solid shape, which was measured with the mouth shut
  const deep = {};
  function mouth(h) {
    const r = h.e.rig;
    if (h.bite || r.latch > 0 || h.near > 30 || !(r.face.x.jaw > 3) || (r.mode === 'attack' && !r.spec.moves[r.move]?.paw)) return;
    for (const L of [G.every, G.wild?.all || all])
      for (const o of L) {
        if (o === h || o.away || !o.e?.rig || far(h, o) > 1.9 * (h.s + o.s)) continue;
        const F = G.contacts?.form?.(o);
        if (F) r.face.clench(h.tips, p => F.depth(p.x * h.s, p.y * h.s, p.z * h.s, 127, deep) < 0.004);
      }
  }
  function settle(dt) {
    if (!(dt > 0)) return;
    for (const h of all)
      if (!h.skip && !h.dead && !h.away) {
        G.solid?.collide(h);
        if (G.solid?.push) fend(h);
        G.rival?.touch(h, h.dt);
      }
    for (const h of all)
      if (!h.skip && !h.away) {
        h.after?.(h.dt);
        if (G.every) mouth(h);
        h.e.finish(h.dt, sway);
        noises(h);
      }
    for (const h of all) if (!h.away) shades(h);
    if (!late) show();
  }
  function show() {
    const cam = G.cam;
    if (!cam?.projectionMatrix) return;
    seen.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const h of all) {
      const e = h.e,
        p = e.rig.pos,
        d = span(h, cam.position),
        k = d / h.s;
      ball.center.set(p.x * h.s, p.y * h.s + h.s, p.z * h.s);
      ball.radius = 2.6 * h.s + 0.6;
      e.group.visible = !h.away && (d < 4 || seen.intersectsSphere(ball));
      if (!e.group.visible) continue;
      // The long hair gives the outline, the shells only what lies between: from a few metres on two or three of them do, and later none.
      // Standing right on a border must not make it flicker
      if (Math.abs(k - (h.seenAt ?? 99)) > 0.05 * k) h.seenAt = k;
      const o = h.seenAt;
      e.shade(span(h, G.me.rig.pos) < Math.min(G.Q.box || 20, 15));
      e.setDetail(o < 5 ? 0 : o < 12 ? 1 : 2, Math.min(1 + Math.min(6, G.Q.cow), o < 5 ? 6 : o < 9 ? 4 : o < 14 ? 3 : o < 22 ? 2 : o < 30 ? 1 : 0), 2);
      if (e.gape) e.gape.value = clamp(0.12 + (e.rig.face.x.jaw - 1) / 7, 0.12, 1);
      // the pale hair in the cup of an ear lies in the fold when the ear is laid back, and hardly any light gets there
      const lit = 0.72 - 0.5 * clamp(-e.rig.face.x.ear * 1.3, 0, 1);
      e.ears.material.color.setRGB(lit, lit * 0.93, lit * 0.8, THREE.LinearSRGBColorSpace);
      if (e.mane) {
        e.mane.visible = o < 48;
        e.mane.geometry = e.hairs[o < 6 ? 0 : o < 11 ? 1 : o < 20 ? 2 : 3];
      }
    }
  }
  // who is in the picture, and how finely drawn. The camera moves last, so the game asks for this at the very end of a frame
  const seenBy = () => ((late = true), show());
  return { all, add, update, finish, show: seenBy, span, pan, loud };
}
