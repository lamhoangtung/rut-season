// Deer and bison as the game sees them: reads their meshes, registers them with the elk's kinds and looks after everything an animal
// on the elk's skeleton needs every frame. What they think is in deer.js and bison.js.
import * as THREE from 'three';
import { Elk, loadShared } from './elk-model.js';
import { KINDS } from './elk-kinds.js';
import { clamp, ss, wrap } from './elk-math.js';
import { Gestures } from './herd-pose.js';
import { LIMIT } from './world.js';
const V3 = THREE.Vector3;

const lin = c => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
// the bytes of a mesh file, unpacked (tools/graze_pack.mjs)
export async function bytes({ DATA, PACKED }) {
  const b = Uint8Array.fromBase64?.(DATA) || Uint8Array.from(atob(DATA), c => c.charCodeAt(0));
  return PACKED ? new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer() : b.buffer;
}
// the kinds of one species share triangles, weights, layout and colours; each has its own points and normals
export function reader(raw) {
  const shared = new Map(),
    once = (k, f) => shared.get(k) || (shared.set(k, f()), shared.get(k)),
    index = l => once('i' + l.i, () => new THREE.BufferAttribute(new Uint16Array(raw, l.i, l.t * 3), 1));
  return (M, p) => {
    const n = p.n,
      g = new THREE.BufferGeometry(),
      q = new Uint16Array(raw, p.p, n * 3),
      n8 = new Int8Array(raw, p.nr, n * 4),
      pos = new Float32Array(n * 3),
      nr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++)
      for (let k = 0; k < 3; k++) {
        pos[i * 3 + k] = M.lo[k] + (q[i * 3 + k] / 65535) * (M.hi[k] - M.lo[k]);
        nr[i * 3 + k] = n8[i * 4 + k] / 127;
      }
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nr, 3));
    const rest = once(p.name, () => {
      const uv = Float32Array.from(new Uint16Array(raw, p.uv, n * 2), x => x / 65535),
        c8 = new Uint8Array(raw, p.c, n * 4),
        f8 = new Int8Array(raw, p.f, n * 4),
        col = new Float32Array(n * 3),
        fur = new Float32Array(n * 4),
        gloss = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        for (let k = 0; k < 3; k++) {
          col[i * 3 + k] = lin(c8[i * 4 + k] / 255);
          fur[i * 4 + k] = f8[i * 4 + k] / 127;
        }
        fur[i * 4 + 3] = (f8[i * 4 + 3] / 127) * 0.12;
        gloss[i] = c8[i * 4 + 3] / 255;
      }
      return {
        uv: new THREE.BufferAttribute(uv, 2),
        color: new THREE.BufferAttribute(col, 3),
        fur: new THREE.BufferAttribute(fur, 4),
        gloss: new THREE.BufferAttribute(gloss, 1),
        skinIndex: new THREE.BufferAttribute(new Uint16Array(new Uint8Array(raw, p.k, n * 4)), 4),
        skinWeight: new THREE.BufferAttribute(
          Float32Array.from(new Uint8Array(raw, p.w, n * 4), x => x / 255),
          4,
        ),
      };
    });
    for (const k in rest) g.setAttribute(k, rest[k]);
    g.setIndex(index(p));
    const fewer = l => {
      const o = new THREE.BufferGeometry();
      for (const k in g.attributes) o.setAttribute(k, g.attributes[k]);
      return o.setIndex(index(l));
    };
    const lod = [g, ...(p.lod || []).map(fewer)];
    // the elk asks for three of them; a small animal has two, and wears the coarser one from there on
    if (p.lod) while (lod.length < 3) lod.push(lod.at(-1));
    g.userData.lod = lod;
    if (p.shell) g.userData.shell = p.shell.map(fewer);
    return g;
  };
}
const species = {};
// name: 'deer' or 'bison'. Resolves to what an Elk wants as its first argument
export function loadSpecies(name, touch) {
  return (species[name] ??= (async () => {
    const x = touch ? '_s' : '',
      L = new THREE.TextureLoader(),
      T = (f, srgb) =>
        L.loadAsync(`assets/grazers/${f}${x}.${srgb && !touch ? 'webp' : 'jpg'}`)
          .then(t => {
            t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
            t.anisotropy = 8;
            return t;
          })
          .catch(() => null),
      pictures = typeof Image === 'undefined' ? [] : [T(name + '_color', 1), T(name + '_normal'), T(name + '2_color', 1), T(name + '2_normal')],
      [mesh, elk, map, normalMap, map2, normalMap2] = await Promise.all([
        import(`../assets/grazers/${name}-mesh.js`),
        typeof Image === 'undefined' ? null : loadShared('assets/', touch),
        ...pictures,
      ]),
      { META } = mesh,
      read = reader(await bytes(mesh));
    // the solid shape, measured beforehand, has to be there before the first of them asks for it: measuring one takes a tenth of a second
    await import('./elk-hull.js').then(m => m.learnWild?.());
    for (const k in META) {
      let parts;
      KINDS[k] = { meta: META[k], parts: () => (parts ??= Object.fromEntries(META[k].parts.map(p => [p.name, read(META[k], p)]))) };
    }
    return { map, normalMap, map2, normalMap2, lock: elk?.lock, coatOf: () => Promise.resolve(null) };
  })());
}
// the painter of the elk's coat warms every coat a little; these pictures were not painted for that
export const plain = (r = 0.6, g = 0.58, b = 0.55) => new THREE.Color().setRGB(r / 0.665, g / 0.59, b / 0.5, THREE.LinearSRGBColorSpace);

export const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
export const far = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b));
const still = { dir: null, speed: 0, face: null };

// ---- a troop: the animals of one file, moved, kept apart from everything and drawn with as much detail as their distance deserves
// apart: metres they like to keep between their coats; from there on they steer away from each other (0: they do not mind)
export function makeTroop(G, sh, think, { apart = 0 } = {}) {
  const all = [],
    seen = new THREE.Frustum(),
    m = new THREE.Matrix4(),
    ball = new THREE.Sphere(new V3(), 1),
    sway = new V3();
  let split = false,
    shown = false;
  // breed: which body, kind: what the rest of the game calls it
  function add(breed, x, z, { kind = breed, scale, pace = 1, hp = 60, style = null, tint = plain(), layers = G.Q.cow, look, self, ...o } = {}) {
    const s = scale,
      e = new Elk(sh, {
        kind: breed,
        layers,
        scale: s,
        tint,
        lockCount: G.Q.locks ? 1 : 0,
        ground: (a, b) => G.height(a * s, b * s) / s,
        x: x / s,
        z: z / s,
        yaw: Math.random() * 6.28,
        style,
        ...o,
      }),
      h = {
        e,
        s,
        kind,
        breed,
        pace,
        bull: false,
        hp,
        max: hp,
        since: 99,
        t: 0,
        mode: 'graze',
        dir: 0,
        home: new V3(x, 0, z),
        reply: 0,
        sore: 0,
        anger: 0,
        lord: null,
        look,
        heed: 0,
        graze: 0,
        owe: 0,
        dt: 0,
      };
    if (self) e.C.uSelf.value.set(...self);
    G.scene.add(e.group);
    e.rig.keep = T => G.contacts.hoof(h, T);
    h.say = new Gestures(h);
    all.push(h);
    return h;
  }
  const span = (h, p) => Math.hypot(X(h) - p.x, Z(h) - p.z),
    down = h => !!G.herd.mind.down(h) && h.e.rig.acts.name !== 'rise';
  // everybody on four legs, looked up once a frame
  const crowd = [];
  let at = -1;
  function others() {
    if (at === G.time) return crowd;
    at = G.time;
    crowd.length = 0;
    for (const h of G.every) if (!h.away) crowd.push(h);
    for (const h of G.wild?.all || all) if (h.e && !h.away) crowd.push(h);
    return crowd;
  }
  // nobody but its own kind anywhere near, and no car
  function alone(h) {
    const x = X(h),
      z = Z(h);
    for (const o of others()) if (Math.abs(X(o) - x) < 7 && Math.abs(Z(o) - z) < 7 && !all.includes(o)) return false;
    for (const c of G.traffic?.cars || []) {
      const p = c.group?.position;
      if (p && Math.abs(p.x - x) < 14 && Math.abs(p.z - z) < 14) return false;
    }
    return true;
  }
  // ---- An animal nobody sees and nobody can touch goes its way as a point on the map, some eight times a second. Standing, feeding or
  // lying it hardly moves at all. A step of the whole skeleton costs the same however far off it is, so the skeleton stays behind until
  // somebody is about to look.
  const BLIND = 0.12,
    IDLE = 0.5,
    STEP = 0.034,
    CALM = new Set(['graze', 'browse', 'drink', 'lie', 'rest', 'sleep']),
    // lying down takes its time, seen or not: who comes round the corner finds it lying and not just about to begin
    settled = a => CALM.has(a.name) && (a.down === 2 || !/lie|rest|sleep/.test(a.name));
  function roam(h, inp, dt) {
    const r = h.e.rig,
      t = dt * h.pace,
      want = inp.dir == null ? 0 : inp.speed || 0;
    if (r.mode || (!want && r.v < 0.3)) return h.e.pose(Math.min(t, STEP), inp);
    const v = r.v + clamp(want - r.v, -5 * t, 4 * t),
      yaw = inp.dir == null ? r.yaw : r.yaw + clamp(wrap(inp.dir - r.yaw), -1.7 * t, 1.7 * t);
    r.pos.x += Math.sin(yaw) * v * t;
    r.pos.z += Math.cos(yaw) * v * t;
    r.pos.y = G.height(X(h), Z(h)) / h.s;
    r.yaw = yaw;
    r.v = v;
    h.roamed = true;
  }
  // Points on a map do not feel each other. They keep their distance all the same, or they would stand inside one another when the camera
  // comes round: three circles along each body, haunch, chest and head
  const ALONG = [-0.55, 0.1, 0.6, 1.1],
    WIDE = [0.36, 0.38, 0.32, 0.2];
  const gap = { d: 0, x: 0, z: 0 };
  // how much air there is between two of them, less than nothing if they are into each other, and which way h gets out. over: too far off to matter
  function between(h, o, over) {
    const r = h.e.rig,
      q = o.e.rig,
      dx = X(h) - X(o),
      dz = Z(h) - Z(o);
    gap.d = over;
    if (dx * dx + dz * dz > (1.6 * (h.s + o.s) + over) ** 2) return gap;
    const sr = Math.sin(r.yaw) * h.s,
      cr = Math.cos(r.yaw) * h.s,
      sq = Math.sin(q.yaw) * o.s,
      cq = Math.cos(q.yaw) * o.s,
      // somebody who lies there has his legs beside him
      lies = (down(h) ? 0.16 * h.s : 0) + (down(o) ? 0.16 * o.s : 0);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 4; j++) {
        const x = dx + sr * ALONG[i] - sq * ALONG[j],
          z = dz + cr * ALONG[i] - cq * ALONG[j],
          l = Math.hypot(x, z) || 1e-3,
          d = l - WIDE[i] * h.s - WIDE[j] * o.s - lies;
        if (d < gap.d) (gap.d = d), (gap.x = x / l), (gap.z = z / l);
      }
    return gap;
  }
  function part(h) {
    const r = h.e.rig;
    let mx = 0,
      mz = 0;
    for (const o of all) {
      if (o === h || o.away || o.dead) continue;
      const g = between(h, o, 0.06);
      mx += g.x * (0.06 - g.d);
      mz += g.z * (0.06 - g.d);
    }
    if (!mx && !mz) return;
    r.shift(mx / h.s, mz / h.s);
    for (const L of r.legs) if (!L.swing) (L.T.x += mx / h.s), (L.T.z += mz / h.s);
  }
  // Big animals do not wait until their coats touch. Somebody close in the way: it goes along beside him and slower, and two that have come too
  // near all the same drift apart, a little in every frame, over feet that stay where they are
  const mild = { dir: 0, speed: 0, face: null },
    EASE = 1.1; // metres a second
  function polite(h, inp, dt) {
    const r = h.e.rig,
      lies = down(h);
    let out = inp,
      mx = 0,
      mz = 0;
    h.air = apart; // to the nearest of them
    for (const o of all) {
      if (o === h || o.away || o.dead) continue;
      const g = between(h, o, apart),
        k = 1 - Math.max(0, g.d) / apart;
      if (k <= 0) continue;
      h.air = Math.min(h.air, g.d);
      if (out.dir != null && out.speed > 0) {
        const x = Math.sin(out.dir),
          z = Math.cos(out.dir),
          off = x * g.x + z * g.z, // 1: straight away from him, -1: straight at him
          into = Math.max(0, -off),
          near = 1 - ss(0.05, 0.45, g.d),
          e = Math.min(1, 1.6 * k),
          // straight at him there are two ways round: the one it already leans to
          way = (Math.sign(x * g.z - z * g.x) || 1) * 0.5 * into * e,
          // close by the way always leads out a little, or a head follows the rump that turns away from it
          n = 1.15 * into * e + Math.max(0, 0.4 * near - Math.max(0, off)),
          first = o.wish > 0.1 && all.indexOf(h) > all.indexOf(o); // two on the move: one of them lets the other pass
        if (into || n > 0) {
          mild.face = out.face;
          mild.speed = out.speed * (1 - 0.65 * into * e) * (1 - near * clamp(0.8 - off, 0, 1) * (first ? 1 : 0.6));
          mild.dir = Math.atan2(x + g.x * n + g.z * way, z + g.z * n - g.x * way);
          out = mild;
        }
      }
      if (lies || g.d > 0.3) continue;
      const v = (0.3 - g.d) * 1.5;
      mx += g.x * v;
      mz += g.z * v;
    }
    if (mx || mz) {
      const l = Math.hypot(mx, mz),
        m = Math.min(l * dt, 0.012) / l / h.s;
      r.shift(mx * m, mz * m);
    }
    return out;
  }
  // Somebody is about to see it: it takes a run-up of a few steps, so its legs are in the middle of their stride
  const run = { dir: 0, speed: 0, face: null };
  function wake(h) {
    const r = h.e.rig,
      v = r.v,
      // flat out it takes longer until all four legs have found their order
      n = v > 4 ? 24 : v > 0.3 ? 14 : 0;
    let x, z;
    h.roamed = h.unseen = false;
    h.woke = G.time;
    part(h);
    G.solid.collide(h); // out of a tree it came too near to
    ({ x, z } = r.pos);
    if (!n) {
      r.place(x, z, r.yaw);
      h.e.pose(1 / 60, still);
      r.events.length = 0;
      h.e.finish(1e-4);
      return;
    }
    run.dir = r.yaw;
    run.speed = v;
    r.place(x - (Math.sin(r.yaw) * v * n) / 30, z - (Math.cos(r.yaw) * v * n) / 30, r.yaw);
    r.v = v;
    for (let i = 1; i < n; i++) r.update(1 / 30, run);
    h.e.pose(1 / 30, run); // the last step the long way, with the joints that round off knees and hocks
    r.events.length = 0;
    h.e.finish(1e-4);
  }
  function update(dt) {
    if (!(dt > 0)) return;
    const me = G.me.rig.pos,
      cam = G.cam.position,
      g = G.gust ?? 0.5;
    sway.set(0.01, 0, 0.007).multiplyScalar(g * (1 + 0.6 * Math.sin(G.time * 2.3)));
    for (let i = 0; i < all.length; i++) {
      const h = all[i];
      h.skip = true;
      if (h.away) continue;
      const r = h.e.rig,
        hidden = !h.e.group.visible;
      h.near = Math.min(span(h, me), span(h, cam));
      h.owe += dt;
      const busy = r.stot || r.mode === 'attack' || h.led,
        blind = hidden && !busy && h.near > 20 && !h.dead && (!r.mode || (r.mode === 'act' && settled(r.acts)));
      // far away it moves in longer steps; nobody sees the difference, and the frame has time for others
      if (blind && h.lonely) {
        if (h.owe < (h.wish || r.v > 0.3 ? BLIND : IDLE) * (1 + 0.07 * (i % 5))) continue;
      } else if (!busy && (h.near > 26 || (hidden && h.near > 9))) {
        if ((h.owe + dt) * h.pace <= STEP) continue;
      } else if (!busy && h.near > 14 && h.owe < 0.0155) continue;
      h.lonely = blind && alone(h);
      if (h.roamed && !h.lonely) wake(h);
      h.unseen = h.lonely;
      r.far = h.near > 26 || h.unseen;
      h.skip = false;
      h.dt = h.owe;
      h.owe = 0;
      r.wade = G.world.water.depth(X(h), Z(h)) / h.s;
      h.since += h.dt;
      if (h.dead) {
        h.gone = (h.gone || 0) + h.dt;
        if (h.gone < 12) h.e.pose(h.dt, still);
        continue;
      }
      if (h.since > 9) h.hp = Math.min(h.max, h.hp + 2 * h.dt);
      h.graze = h.heed = 0;
      r.lookAt = null;
      let inp = h.led || think(h, h.dt); // led: a scene walks it by hand
      if (apart && !h.unseen && h.mode !== 'charge') inp = polite(h, inp || still, h.dt);
      r.graze += ((r.v < 0.9 && !r.mode ? h.graze : 0) - r.graze) * (1 - Math.exp(-2.4 * h.dt));
      r.alert += (h.heed - r.alert) * (1 - Math.exp(-5 * h.dt));
      h.wish = inp?.dir != null ? inp.speed : 0;
      if (h.unseen) roam(h, inp || still, h.dt), part(h);
      else h.e.pose(h.dt * h.pace, inp || still);
      h.px = r.pos.x;
      h.pz = r.pos.z;
    }
    if (!split) settle(dt);
  }
  // The second half of a frame: nobody inside anybody, then the bones follow. Contacts are solved between the two halves, so the game
  // calls both; as long as nobody calls this one, update() does it at its end.
  function finish(dt) {
    split = true;
    settle(dt);
  }
  // Contacts part two bodies in one go. A ton of animal does not jump aside: what goes beyond two centimetres is left for the next frames
  function ease(h) {
    const r = h.e.rig,
      x = r.pos.x - h.px,
      z = r.pos.z - h.pz,
      l = Math.hypot(x, z) * h.s,
      k = Math.min(1, (EASE * Math.max(h.dt, 1 / 60)) / l) - 1;
    if (k < 0) r.shift(x * k, z * k);
  }
  function settle(dt) {
    if (!(dt > 0)) return;
    for (const h of all)
      if (!h.skip && !h.dead && !h.unseen) {
        G.solid.collide(h);
        G.rival.touch(h, h.dt);
        if (apart && h.air < 0.5) ease(h);
      }
    for (const h of all)
      if (!h.skip) {
        h.e.finish(h.dt, sway);
        G.herd.events(h, span(h, G.me.rig.pos));
      }
    for (const h of all) if (!h.away && !h.unseen) footing(G, h);
    if (!shown) draw();
  }
  // the game calls this when the camera has moved; until somebody does, finish() sees to it
  function show() {
    shown = true;
    draw();
  }
  function draw() {
    const cam = G.cam;
    seen.setFromProjectionMatrix(m.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const h of all) {
      const e = h.e,
        d = span(h, cam.position),
        p = e.rig.pos;
      // the camera may have yet to move this frame, so the net is cast a little wider
      ball.center.set(p.x * h.s, p.y * h.s + 1.1 * h.s, p.z * h.s);
      ball.radius = 2.9 * h.s + 0.6;
      e.group.visible = !h.away && (d < 5 || seen.intersectsSphere(ball));
      if (!e.group.visible) continue;
      if (h.roamed) wake(h);
      const k = d / h.s; // small animals need less, the big ones more
      e.shade(span(h, G.me.rig.pos) < (G.Q.box || 20) + 2);
      e.setDetail(k < 13 ? 1 : 2, d > 15 ? 0 : d > 9 ? 2 : d > 6 ? 3 : h.layers || G.Q.cow, k < 10 ? 0 : k < 26 ? 1 : 2);
      h.dress?.(k);
    }
  }
  return {
    all,
    add,
    update,
    finish,
    show,
    span,
    others,
    room: h => all.reduce((d, o) => (o === h || o.away || o.dead ? d : Math.min(d, between(h, o, 3).d)), 3),
  };
}

// The soft dark spots where feet meet the ground, only near the camera: a hoof that stands is darkest, one a hand's breadth up has none.
// rest: how high above the ground that joint is when the foot stands, size: radius of the spot, both at the size of an elk
const eye = new V3();
export function footing(G, h, rest = 0.055, size = 0.115) {
  const dark = G.fx?.underfoot,
    r = h.e.rig,
    ix = r.ix,
    s = h.s,
    cam = G.cam?.position;
  if (!dark || !cam || !h.e.group.visible || ix.fhoofL == null || eye.copy(r.pos).multiplyScalar(s).distanceToSquared(cam) > 400) return;
  const g = G.height,
    x0 = r.pos.x * s,
    z0 = r.pos.z * s,
    nx = g(x0 - 0.5, z0) - g(x0 + 0.5, z0),
    nz = g(x0, z0 - 0.5) - g(x0, z0 + 0.5),
    fx = Math.sin(r.yaw) * 0.02 * s,
    fz = Math.cos(r.yaw) * 0.02 * s;
  for (const i of [ix.fhoofL, ix.fhoofR, ix.hhoofL, ix.hhoofR]) {
    const p = r.P[i],
      x = p.x * s + fx,
      z = p.z * s + fz,
      y = g(x, z),
      off = Math.max(0, p.y * s - y - rest * s) / (0.11 * Math.min(1, s));
    if (off < 1) dark(x, y, z, size * s * (1 + 0.8 * off), (1 - off) * (1 - off) * 0.95, nx, nz);
  }
}

// ---- wits they share
export const spotOf = o => (o?.e ? { x: X(o), z: Z(o) } : o?.group?.position || o?.pos || o);
// everything that frightens them, with its distance: hunters, and cars that move
const list = [];
export function threats(G, x, z, reach) {
  list.length = 0;
  for (const f of G.wild?.foes?.() || []) {
    if (!f || f.dead || f.away) continue;
    const p = spotOf(f),
      d = Math.hypot(p.x - x, p.z - z);
    if (d < reach) list.push({ who: f, kind: f.kind || 'wolf', x: p.x, z: p.z, d, v: f.e ? f.e.rig.v * f.s : 0 });
  }
  for (const c of G.traffic?.cars || []) {
    if (!(Math.abs(c.v) > 2.5)) continue;
    const p = spotOf(c),
      d = Math.hypot(p.x - x, p.z - z);
    if (d < reach) list.push({ who: c, kind: 'car', x: p.x, z: p.z, d, v: Math.abs(c.v) });
  }
  return list.sort((a, b) => a.d - b.d);
}
// which way to run from (x, z): over open ground, not into a corner
export function escape(G, h, x, z, reach = 40) {
  const px = X(h),
    pz = Z(h),
    away = Math.atan2(px - x, pz - z),
    nav = G.herd.nav;
  let best = null,
    bq = -1e9;
  for (let i = 0; i < 18; i++) {
    const a = away + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.26;
    for (const d of [reach, reach * 0.65, reach * 0.4]) {
      const tx = px + Math.sin(a) * d,
        tz = pz + Math.cos(a) * d;
      if (Math.hypot(tx, tz) > LIMIT - 5) continue;
      const q = Math.cos(a - away) * 1.5 + d / reach + (nav.clear(px, pz, tx, tz, 20) ? 0.8 : 0) - (nav.wet(tx, tz) ? 1 : 0) - Math.random() * 0.15;
      if (q > bq) (bq = q), (best = { x: tx, z: tz, a });
      break;
    }
  }
  return best || { x: px * 0.4, z: pz * 0.4, a: Math.atan2(-px, -pz) };
}
// turn towards something and look at it
export function regard(h, x, z, far = 1.15) {
  const r = h.e.rig,
    to = Math.atan2(x - X(h), z - Z(h)),
    off = wrap(to - r.yaw),
    inp = (h.inp ??= { dir: null, speed: 0, face: null });
  inp.face = inp.dir = null;
  inp.speed = 0;
  if (!h.turning && Math.abs(off) > far + 0.45) h.turning = Math.sign(off);
  if (h.turning && Math.abs(off) < far * 0.75) h.turning = 0;
  r.lookAt = r.yaw + clamp(off, -1.25, 1.25);
  if (h.turning && !r.mode) {
    inp.dir = r.yaw + h.turning * 0.4;
    inp.speed = 0.55;
  }
  return inp;
}
// a free place near (x, z) that no other animal has chosen
// room for a whole body, whichever way it turns: nothing solid within reach of nose and rump
export function roomy(G, s, x, z) {
  const nav = G.herd.nav;
  if (nav.wall(x, z) || nav.wet(x, z)) return false;
  for (let i = 0; i < 8; i++) if (nav.wall(x + Math.sin(i * 0.785) * 0.95 * s, z + Math.cos(i * 0.785) * 0.95 * s)) return false;
  return true;
}
// Sets one down at a place, or as near to it as there is room: not into a trunk, not into the next one of its kind
export function setDown(G, h, x, z, yaw, all) {
  let p = null;
  for (let r = 0; r < 14 && !p; r += 0.9)
    for (let i = 0, n = r ? Math.round(6 + r * 2) : 1; i < n && !p; i++) {
      const a = (i / n) * 6.283,
        X_ = x + Math.sin(a) * r,
        Z_ = z + Math.cos(a) * r;
      if (Math.hypot(X_, Z_) < LIMIT - 5 && roomy(G, h.s, X_, Z_) && !all.some(o => o !== h && !o.away && Math.hypot(X(o) - X_, Z(o) - Z_) < 1.5 * (h.s + o.s)))
        p = { x: X_, z: Z_ };
    }
  p ??= G.herd.nav.free(x, z, {});
  h.e.rig.place(p.x / h.s, p.z / h.s, yaw);
}
export function placeNear(G, h, x, z, r0, r1, all, room = 2.2, tries = 14) {
  const nav = G.herd.nav,
    o = {};
  for (let i = 0; i < tries; i++) {
    const a = Math.random() * 6.283,
      d = r0 + (r1 - r0) * Math.sqrt(Math.random());
    nav.free(x + Math.sin(a) * d, z + Math.cos(a) * d, o);
    if (!roomy(G, h?.s ?? 1.2, o.x, o.z) || Math.abs(o.x - G.roadX(o.z)) < 4.5) continue;
    let ok = true;
    for (const q of all) if (q !== h && !q.away && Math.hypot((q.spot?.x ?? X(q)) - o.x, (q.spot?.z ?? Z(q)) - o.z) < room) ok = false;
    if (ok) return o;
  }
  return null;
}
// where the creek can be reached: [x, z on the bank, and a point in the water before it]
let banks = null;
export function shores(G) {
  if (banks) return banks;
  banks = [];
  const { depth } = G.world.water,
    nav = G.herd.nav;
  for (let z = -58; z <= 58; z += 3) {
    let was = depth(-70, z);
    for (let x = -69; x <= 70; x++) {
      const d = depth(x, z);
      if (d > 0.02 !== was > 0.02 && Math.hypot(x, z) < LIMIT - 8) {
        const s = d > was ? 1 : -1, // the water lies on this side
          bx = d > was ? x - 1 : x;
        if (!nav.wall(bx - s * 0.6, z) && Math.abs(bx - G.roadX(z)) > 7) banks.push({ x: bx - s * 0.5, z, wx: bx + s * 1.4, wz: z });
      }
      was = d;
    }
  }
  return banks;
}
