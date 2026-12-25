// A red fox after mice. It trots along the trails, stops, listens with its head on one side, and comes down on the spot from above,
// forefeet and nose first. It takes its share of a carcass when nobody bigger is there, and it never lets an elk come close.
// The body is the wolf's, built smaller and lighter (tools/fox_make.mjs); it is moved and dressed by beast.js.
//   S.who     the record, like that of a wolf: { e, s, kind: 'fox', away, … }
//   send({ x, z, mood: 'mouse' | 'trot' })
import * as THREE from 'three';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { KINDS } from './elk-kinds.js';
import { LIMIT, TRAILS, trailDist } from './land.js';
import { makeTroop, X, Z } from './beast.js';
import { tuftTexture } from './beast-fur.js';
import { bytes, footing, reader, spotOf } from './graze-model.js';
import { WOLF } from './wolf-body.js';
const rnd = (a, b) => a + (b - a) * Math.random(),
  D = Math.PI / 180,
  PAGE = typeof Image !== 'undefined';

// the wolf in numbers, and where a fox is another animal: a level brush, a light foot, ears that hear a mouse under the grass
const FOX = {
  ...WOLF,
  kind: 'fox',
  coats: { red: {} },
  fur: { count: 4600, from: 0.02, long: 1.05, wide: 0.19, dark: 0.12, not: /^(jaw|lip|nos|tongue|throat)/, out: 0.55 },
  style: { ...WOLF.style, spine: 1.9, top: 16 },
  carry: { stand: [14, -24], walk: [0, -23], trot: [4, -21], run: [8, -16], alert: [18, 6], swing: 2, tail: [20, 50, 74] },
  face: { ...WOLF.face, brush: [0.13, 0.15, 0.14, 0.1] },
  postures: {
    ...WOLF.postures,
    // which way is it? The head tips from side to side, the feet do not move
    listen: {
      on: 6,
      off: 7,
      neck: 4,
      head: -42,
      ear: 1,
      tail: 30,
      live: (r, t) => ({ lookR: 21 * clamp(1.6 * Math.sin(t * 2.3), -1, 1), lookY: 7 * Math.sin(t * 1.4) }),
    },
    crouch: { on: 8, off: 14, y: -0.2, pitch: 3, dx: -0.07, neck: -4, head: -34, ear: 1, tail: 34 },
    dig: {
      on: 16,
      off: 5,
      y: -0.13,
      pitch: -8,
      neck: -46,
      head: -74,
      ear: -0.2,
      tail: 44,
      live: (r, t) => ({ lookY: 13 * Math.sin(t * 9), lookR: 9 * Math.sin(t * 13), jaw: 4 + 5 * Math.max(0, Math.sin(t * 11)) }),
    },
    // teeth in the hide, the body thrown back again and again until something gives; then it chews. rig.meal is the bite under way
    eat: {
      ...WOLF.postures.eat,
      off: 7,
      y: -0.1,
      pitch: -4,
      neck: -28,
      head: -30,
      live(r) {
        const m = r.meal || NOTHING;
        // it sinks back on its haunches and the neck goes long, so the muzzle stays where it is
        return {
          dx: m.lean - 0.08 * m.pull,
          y: -0.11 * m.pull,
          pitch: 4 * m.pull,
          neck: 7 * m.pull,
          head: 8 * m.pull,
          lookR: 15 * m.shake,
          tail: -8 * m.pull,
          ear: -0.4 * m.pull,
          jaw: m.jaw,
        };
      },
    },
    // swallowed in two bites, head up
    gulp: {
      on: 8,
      off: 6,
      neck: 14,
      head: -8,
      ear: 0.2,
      tail: 30,
      live: (r, t) => ({ jaw: 5 + 15 * Math.max(0, Math.sin(t * 15)), lookR: 6 * Math.sin(t * 7) }),
    },
  },
};
const SCALE = 0.27,
  ROOM = 0.42, // metres kept behind a carcass: a raised head needs them, and it leans over them to eat
  NOTHING = { lean: 0, pull: 0, shake: 0, jaw: 3 };

// The hindquarters of somebody who lies there dead, as points of his skin in metres: x, y, z and whether that is hide to bite into (1), a
// leg (0) or the tail (2). He lies still, so it is read once per meal and not every frame
function rump(o) {
  const g = o.e.skin.geometry.attributes,
    v = g.position.array,
    k = g.skinIndex.array,
    w = g.skinWeight.array,
    { P, Q, ix, rest } = o.e.rig,
    hips = ix.hips,
    near = P.map(q => q.distanceTo(P[hips]) < 0.75),
    tail = o.e.rig.names.map(n => /tail/.test(n)),
    b = new THREE.Vector3(),
    c = new THREE.Vector3(),
    out = [];
  for (let i = 0; i < v.length / 3; i++) {
    const n = i * 4;
    let top = n,
      W = 0;
    for (let a = n + 1; a < n + 4; a++) if (w[a] > w[top]) top = a;
    if (!near[k[top]]) continue;
    b.set(0, 0, 0);
    for (let a = n; a < n + 4; a++) {
      const j = k[a];
      if (!w[a]) continue;
      c.set(v[i * 3] - rest[j].x, v[i * 3 + 1] - rest[j].y, v[i * 3 + 2] - rest[j].z);
      b.addScaledVector(c.applyQuaternion(Q[j]).add(P[j]), w[a]);
      W += w[a];
    }
    b.multiplyScalar(o.s / W);
    out.push(b.x, b.y, b.z, k[top] === hips ? 1 : tail[k[top]] ? 2 : 0);
  }
  return out;
}

async function loadFox(touch) {
  const T = (f, srgb) =>
      PAGE &&
      new THREE.TextureLoader().loadAsync(new URL(`../assets/grazers/${f}${touch ? '_s.jpg' : srgb ? '.webp' : '.jpg'}`, import.meta.url).href).then(t => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.anisotropy = 8;
        return t;
      }),
    [mesh, map, normalMap] = await Promise.all([import('../assets/grazers/fox-mesh.js'), T('fox_color', true), T('fox_normal')]),
    { META } = mesh,
    read = reader(await bytes(mesh));
  let parts;
  KINDS.fox = { meta: META, parts: () => (parts ??= Object.fromEntries(META.parts.map(p => [p.name, read(META, p)]))) };
  const flat = PAGE ? new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1) : null;
  if (flat) flat.needsUpdate = true;
  return {
    name: 'fox',
    meta: META,
    spec: FOX,
    flat,
    hair: null,
    sh: { red: { map, normalMap, map2: map, normalMap2: normalMap, lock: PAGE ? tuftTexture() : null, coatOf: () => Promise.resolve(null) } },
  };
}

export async function makeFox(G) {
  const d = await loadFox(!!G.touch),
    // it is small and quick and goes round everybody by itself: nobody has to be kept from walking into it
    free = Object.create(G, { solid: { value: null }, rival: { value: null }, contacts: { value: null } }),
    troop = makeTroop(free),
    h = troop.add(d, { coat: 'red', x: 0, z: -40, scale: SCALE, pace: 1.45, hp: 12 }),
    r = h.e.rig,
    S = { who: h, update: dt => troop.update(dt, think), finish: dt => (troop.finish(dt), h.away || footing(G, h, 0.041, 0.1)), show: troop.show, send };
  // the painted red is that of a fox in bright sun; the light of the meadow is warm enough by itself
  for (const m of new Set([h.e.skin.material, h.e.furM, h.e.lockM])) m?.color.multiply(new THREE.Color().setRGB(0.86, 0.95, 1.06, THREE.LinearSRGBColorSpace));
  h.away = true;
  h.e.group.visible = false;
  h.wait = rnd(30, 90);
  h.mode = 'gone';
  h.t = 0;
  h.asked = 0;
  h.trail = null;
  // nose down at the end of the leap
  const acts = r.acts,
    pose = acts.pose;
  acts.pose = function (po, dt) {
    pose.call(this, po, dt);
    if (r.mode === 'jump' && r.air) po.pitch -= 34 * D * ss(0.35, 0.95, r.airT / r.Tair);
  };
  // One bite: the muzzle goes to the hide and closes on it, two tugs with the whole weight, it comes free with a jerk, and is chewed
  // a hand's breadth away. Each time a little beside the last one
  const meal = (r.meal = { ...NOTHING }),
    goal = new THREE.Vector3(),
    mouth = new THREE.Vector3(),
    goal2 = new THREE.Vector3(),
    LONG = 3.4,
    LIP = 0.011; // the nose is this much further forward than the point the rig calls its mouth
  function bite(h, o, dt, leaves) {
    const sn = Math.sin(r.yaw),
      cs = Math.cos(r.yaw);
    let g = h.gnaw;
    if (!g || (g.t >= LONG && !leaves)) {
      const L = g?.hide || rump(o),
        x = X(h),
        z = Z(h),
        y = G.height(x, z),
        aside = rnd(-0.05, 0.05),
        W = []; // the same points as the fox sees them: to its left, up, ahead
      let best = 9,
        t0 = 9,
        t1 = -9;
      g = h.gnaw = { t: g ? 0 : -0.3, at: new THREE.Vector3(), hide: L, tail: g?.tail || [] };
      if (!g.tail.length) for (let i = 0, n = 0; i < L.length; i += 4) if (L[i + 3] === 2 && n++ % 5 === 0) g.tail.push(L[i], L[i + 1], L[i + 2]);
      for (let i = 0; i < L.length; i += 4) {
        const dx = L[i] - x,
          dz = L[i + 2] - z,
          left = dx * cs - dz * sn,
          up = L[i + 1] - y;
        if (Math.abs(left) > 0.34 || up > 0.55) continue;
        W.push(left, up, dx * sn + dz * cs, L[i + 3]);
        // the tail hangs down in the middle of it and would end up in the fox's face
        if (L[i + 3] === 2 && up < 0.4) (t0 = Math.min(t0, left)), (t1 = Math.max(t1, left));
      }
      const every = Math.max(4, 4 * Math.floor(W.length / 4 / 260));
      for (let i = 0; i < W.length; i += every) {
        const left = W[i],
          up = W[i + 1],
          deep = W[i + 2];
        if (W[i + 3] !== 1 || up < 0.13 || up > 0.35 || Math.abs(left) > 0.27) continue;
        // how far a head can come there: it is wider than the muzzle and higher, but only further back
        let room = deep;
        for (let k = 0; k < W.length; k += 4)
          room = Math.min(room, W[k + 2] + 0.8 * Math.max(0, Math.abs(W[k] - left) - 0.03) + 0.8 * Math.max(0, W[k + 1] - up - 0.03));
        const q =
          3 * (deep - room) + 0.4 * deep + 0.12 * Math.abs(left - aside) + 1.2 * Math.abs(up - 0.22) + 4 * clamp(Math.min(left - t0, t1 - left) + 0.1, 0, 0.14);
        if (q < best) (best = q), g.at.set(x + sn * room + cs * left, y + up, z + cs * room - sn * left);
      }
      if (best === 9) return (h.gnaw = null);
    }
    // it does not close its teeth before the muzzle is in front of the spot
    g.wait = (g.wait || 0) + dt;
    if (g.t < 0 || g.off < 0.012 || g.wait > 1.5) g.t += dt;
    if (g.t > 0.05) g.wait = 9;
    if (leaves) g.t = Math.max(g.t, 2.05);
    const t = g.t,
      grip = ss(0, 0.32, t) * (1 - ss(1.95, 2.05, t)),
      tug = t > 0.6 && t < 2 ? Math.sin(((t - 0.6) / 1.4) * Math.PI * 2) ** 2 : 0;
    meal.pull = tug * grip;
    meal.shake = grip * tug * Math.sin(t * 27);
    meal.jaw = t < 0.42 ? 17 * ss(-0.1, 0.25, t) * (1 - ss(0.32, 0.42, t)) : t < 2 ? 4 : 3 + 9 * Math.max(0, Math.sin((t - 2.1) * 14)) * (1 - ss(3, 3.3, t));
    goal.copy(g.at).divideScalar(h.s);
    // forward and back is a matter of the whole body, the rig sees to height and side
    r.muzzle(mouth);
    const e = (goal.x - mouth.x) * sn + (goal.z - mouth.z) * cs,
      // the distance to the hide is measured, not guessed: all of the head stays outside, and the teeth end at the hairs
      air = clear(o, g.tail) ?? e * h.s - LIP,
      soon = air + (g.air == null || !dt ? 0 : clamp((air - g.air) / dt, -1, 1) * 0.09),
      miss = clamp(soon - (leaves ? 0.1 : lerp(0.07, 0.005, grip)), -0.08, 0.05) / h.s;
    g.air = air;
    meal.lean = clamp(meal.lean + miss * (1 - Math.exp(-(miss < 0 ? 20 : 6.5) * h.pace * dt)), -0.2, 0.9);
    goal.x -= sn * e;
    goal.z -= cs * e;
    g.off = Math.hypot(goal.x - mouth.x, goal.y - mouth.y, goal.z - mouth.z) * h.s;
    return goal;
  }
  // metres between the fox's head and the skin of o, less than nothing inside; null while nobody knows his solid shape
  let skull = null;
  const under = {};
  function clear(o, tail) {
    if (!G.contacts?.known?.(o)) return null;
    const F = G.contacts.form(o),
      j = r.ix.head;
    skull ??= points();
    let d = 0.1;
    for (const p of skull) {
      goal2.copy(p).applyQuaternion(r.Q[j]).add(r.P[j]).multiplyScalar(h.s);
      d = Math.min(d, F.depth(goal2.x, goal2.y, goal2.z, 127, under));
      // the solid shape knows no tail
      for (let i = 0; i < tail.length; i += 3) d = Math.min(d, Math.hypot(tail[i] - goal2.x, tail[i + 1] - goal2.y, tail[i + 2] - goal2.z) - 0.008);
    }
    return d;
  }
  // some points spread over the front of its head, seen from the bone of the skull
  function points() {
    const g = h.e.skin.geometry.attributes,
      v = g.position.array,
      k = g.skinIndex.array,
      w = g.skinWeight.array,
      o = r.rest[r.ix.head],
      ok = r.names.map(n => /^(head|jaw|lip|nos)/.test(n)),
      L = [];
    for (let i = 0; i < v.length / 3; i++) {
      let top = i * 4;
      for (let a = top + 1; a < i * 4 + 4; a++) if (w[a] > w[top]) top = a;
      if (ok[k[top]]) L.push(new THREE.Vector3(v[i * 3] - o.x, v[i * 3 + 1] - o.y, v[i * 3 + 2] - o.z));
    }
    // the nose first, then always the one furthest from all that are taken
    const out = [L.reduce((a, b) => (b.z > a.z ? b : a))],
      far = L.map(() => 9);
    while (out.length < 28) {
      let q = 0;
      L.forEach((p, i) => ((far[i] = Math.min(far[i], p.distanceTo(out[out.length - 1]))), far[i] > far[q] && (q = i)));
      out.push(L[q]);
    }
    return out;
  }
  const be = (o = {}) => {
      for (const k in FOX.postures) r.be[k] = o[k] || 0;
    },
    still = { dir: null, speed: 0, face: null },
    set = (mode, t = 0) => {
      h.mode = mode;
      h.wait = t;
      h.t = 0;
      h.way = null;
    },
    toMe = () => troop.span(h, G.me.rig.pos),
    inView = (x, z) => {
      const c = G.cam;
      if (!c?.projectionMatrix) return false;
      v.set(x, G.height(x, z) + 0.3, z).project(c);
      return v.z < 1 && Math.abs(v.x) < 1.15 && Math.abs(v.y) < 1.3;
    },
    v = new THREE.Vector3(),
    unseen = (x, z) => Math.hypot(x - G.me.rig.pos.x, z - G.me.rig.pos.z) > 48 || !inView(x, z);
  // metres a second to the rig's own measure
  const go = (x, z, speed, o) => {
    const i = G.herd.nav.walk(h, x, z, { v: speed, stop: 0.5, calm: speed < 3, ...o }, h.dt, everybody, o?.past);
    i.speed /= SCALE * h.pace;
    return i;
  };
  let everybody = G.every;

  // who comes too near, and how near is that
  function danger() {
    let best = null,
      k = 0;
    const take = (who, x, z, speed, room) => {
      const l = Math.hypot(X(h) - x, Z(h) - z),
        q = (room + 0.9 * Math.max(0, speed - 1.6)) / Math.max(l, 0.2);
      if (q > k) (k = q), (best = { who, x, z, d: l, k: q });
    };
    for (const o of G.every) if (!o.away && !o.dead) take(o, X(o), Z(o), Math.abs(o.e.rig.v) * o.s, o.me ? 8 : 3.2);
    for (const o of G.wild?.all || [])
      if (!o.away && !o.dead) take(o, X(o), Z(o), Math.abs(o.e.rig.v) * o.s, o.kind === 'wolf' ? 22 : o.kind === 'bear' ? 16 : 3.2);
    for (const c of G.traffic?.cars || []) if (Math.abs(c.v) > 1) take(c, spotOf(c).x, spotOf(c).z, Math.abs(c.v), 9);
    return best;
  }
  function carcass() {
    let b = null,
      l = 75;
    for (const o of [...G.every, ...(G.wild?.all || [])]) {
      if (!o.dead || o.away || o.me) continue;
      const q = Math.hypot(X(o) - X(h), Z(o) - Z(h));
      if (q < l) (l = q), (b = o);
    }
    return b;
  }
  // the next stretch of trail, on from here
  function onward() {
    let best = null,
      q = 1e9;
    for (const T of TRAILS)
      for (let i = 0; i < T.length; i++) {
        const l = Math.hypot(T[i][0] - X(h), T[i][1] - Z(h));
        if (l < q && Math.hypot(...T[i]) < LIMIT - 6) (q = l), (best = { T, i });
      }
    const turn = h.trail?.T === best.T ? h.trail.k : Math.random() < 0.5 ? 1 : -1;
    let k = turn,
      i = best.i + k * (3 + ((Math.random() * 4) | 0)),
      p = best.T[i];
    if (!p || Math.hypot(p[0], p[1]) > LIMIT - 7) (k = -k), (i = best.i + k * 4), (p = best.T[i] || best.T[best.i]);
    h.trail = { T: best.T, k };
    return { x: p[0] + rnd(-0.6, 0.6), z: p[1] + rnd(-0.6, 0.6) };
  }
  function arrive() {
    const p = G.me.rig.pos;
    let o = h.at;
    h.at = null;
    for (let i = 0; i < 30 && !o; i++) {
      const T = TRAILS[(Math.random() * TRAILS.length) | 0],
        q = T[(Math.random() * T.length) | 0],
        l = Math.hypot(q[0] - p.x, q[1] - p.z);
      if (l > 24 && l < 58 && Math.hypot(q[0], q[1]) < LIMIT - 6 && unseen(q[0], q[1]) && !G.herd.nav.wall(q[0], q[1])) o = { x: q[0], z: q[1] };
    }
    if (!o) return (h.wait = 3);
    r.mode = null;
    r.place(o.x / SCALE, o.z / SCALE, Math.random() * 6.28);
    h.away = false;
    h.bark = Math.random() < 0.5;
    set(h.mood || 'trot', 0);
    h.mood = null;
    h.next = rnd(4, 10);
    h.goal = null;
  }

  function think(_, dt) {
    h.t += dt;
    h.wait -= dt;
    h.pace = r.mode === 'jump' ? 1.8 : h.mode === 'flee' ? 1.7 : 1.45;
    r.reach = null;
    if (r.mode === 'jump') return still;
    everybody = G.wild?.all?.length ? [...G.every, ...G.wild.all] : G.every;
    if ((h.asked -= dt) < 0) {
      h.asked = 0.15;
      const f = danger();
      h.f = f;
      if (f && f.k > 1 && h.mode !== 'flee') {
        const a = Math.atan2(X(h) - f.x, Z(h) - f.z);
        set('flee', rnd(3, 6));
        h.from = f;
        h.run = a;
        if (h.bark && f.who?.me) (h.bark = false), (h.yap = 1.2);
      }
    }
    if (h.yap && (h.yap -= dt) <= 0) (h.yap = 0), G.snd?.foxBark?.(troop.pan(h), troop.loud(h, 60), h);
    const near = toMe();
    if (near > 60 && unseen(X(h), Z(h)) && h.t > 5) {
      h.away = true;
      be();
      set('gone', rnd(60, 180) * ((G.world?.now?.hour ?? 18) > 16 ? 0.7 : 1.2));
      return still;
    }
    switch (h.mode) {
      case 'flee': {
        be();
        const f = h.f && h.f.k > 0.35 ? h.f : h.from;
        if (!h.goal || h.there || h.t > (h.again ?? 0)) {
          h.again = h.t + 1.6;
          const away = Math.atan2(X(h) - f.x, Z(h) - f.z);
          let q = -9;
          for (let i = 0; i < 12; i++) {
            const a = away + (i - 5.5) * 0.24,
              x = X(h) + Math.sin(a) * 17,
              z = Z(h) + Math.cos(a) * 17;
            if (Math.hypot(x, z) > LIMIT - 5 || G.herd.nav.wall(x, z)) continue;
            const w = Math.cos(a - away) + (G.herd.nav.clear(X(h), Z(h), x, z, 25) ? 0.7 : 0) - (G.herd.nav.wet(x, z) ? 0.6 : 0) + 0.3 * Math.random();
            if (w > q) (q = w), (h.goal = { x, z });
          }
          h.goal ??= { x: X(h) * 0.5, z: Z(h) * 0.5 };
        }
        if (h.wait < 0 && (!h.f || h.f.k < 0.55)) {
          h.goal = null;
          return set('watch', rnd(2, 5)), still;
        }
        return go(h.goal.x, h.goal.z, 6.6, { on: true });
      }
      case 'watch': {
        // from a safe distance it looks back, and sits down if nothing follows
        be({ sit: h.t > 1.6 && h.wait > 0.9 && (h.f?.k || 0) < 0.6 ? 1 : 0 });
        const f = h.f || h.from;
        if (f) {
          const off = wrap(Math.atan2(f.x - X(h), f.z - Z(h)) - r.yaw);
          r.lookAt = r.yaw + clamp(off, -1.3, 1.3);
        }
        if (h.wait < 0 && r.acts.up !== false) (h.next = rnd(3, 8)), set('trot');
        return still;
      }
      case 'listen': {
        be({ listen: 1 });
        r.lookAt = null;
        if (h.wait < 0) set('crouch', rnd(0.35, 0.6));
        return still;
      }
      case 'crouch': {
        be({ crouch: 1, listen: 0 });
        if (h.wait < 0 && !r.mode) {
          be();
          if (r.jump()) {
            r.jumpRun = false;
            r.launchV = rnd(2.6, 3.5);
            G.fx?.turf?.(v.set(X(h), r.pos.y * SCALE, Z(h)), 0.15, r.yaw, 1);
            set('dig', rnd(1.2, 2.2));
            h.caught = Math.random() < 0.45;
          } else set('trot');
        }
        return still;
      }
      case 'dig':
        // the clock starts when it is down again
        be({ dig: h.wait > 0 ? 1 : 0, gulp: h.wait <= 0 && h.caught ? 1 : 0 });
        if (h.wait < (h.caught ? -1.8 : -0.4)) (h.next = rnd(5, 16)), set('trot');
        return still;
      case 'eat': {
        const o = h.food;
        if (!o || !o.dead || o.away) return set('trot'), still;
        // from behind, at the hindquarters: no legs in the way there
        const q = o.e.rig,
          hip = q.P[q.ix.hips],
          chest = q.P[q.ix.chest],
          back = Math.hypot(hip.x - chest.x, hip.z - chest.z) || 1,
          ux = (hip.x - chest.x) / back,
          uz = (hip.z - chest.z) / back,
          x = (hip.x + ux * 0.2) * o.s + ux * ROOM,
          z = (hip.z + uz * 0.2) * o.s + uz * ROOM,
          l = Math.hypot(x - X(h), z - Z(h));
        if (l > (h.fed ? 0.4 : 0.2)) {
          h.fed = false;
          h.meals = meal.lean = 0;
          h.gnaw = null;
          be({ sniff: l < 4 ? 0.5 : 0 });
          // first to a spot straight behind the body, going round it, then in on a line. Only on that line may it come so close
          const line = Math.abs(wrap(Math.atan2(x - X(h), z - Z(h)) - Math.atan2(-ux, -uz)));
          if (l > 2.4 || line > (h.lined ? 0.9 : 0.45)) {
            h.lined = false;
            return go(x + ux * 1.7, z + uz * 1.7, l > 8 ? 2.1 : 0.9, { stop: 0.1, on: true });
          }
          h.lined = true;
          return go(x, z, 0.6, { stop: 0.15, past: o });
        }
        h.fed = true;
        const off = wrap(Math.atan2(-ux, -uz) - r.yaw);
        // every few bites the head comes up
        h.meals = (h.meals || 0) + dt;
        const when = (h.meals % 13.5) / 13.5,
          up = when > 0.78,
          eats = Math.abs(off) < 0.75 && !up;
        be({ eat: eats ? 1 : 0 });
        r.lookAt = up ? r.yaw + Math.sin(h.t * 0.9) : null;
        if (!eats) meal.lean *= Math.exp(-5 * dt);
        r.reach = eats ? bite(h, o, dt, when > 0.72) : (h.gnaw = null);
        if (h.t > 70) set('trot');
        return Math.abs(off) > 0.7 ? Object.assign((h.turn ??= { face: null }), { dir: r.yaw + clamp(off, -0.5, 0.5), speed: 0.3 }) : still;
      }
      case 'gone':
        return still;
      default: {
        // on its way: a trot from one place to the next, nose low now and then
        const quiet = !h.f || h.f.k < 0.55;
        h.next -= dt;
        if (!quiet && h.f.who?.me && h.f.d < 24 && h.t > 3 && Math.random() < dt * 0.5) return (h.from = h.f), set('watch', rnd(1.5, 3)), still;
        if (h.next < 0 && quiet) {
          const c = carcass();
          if (c && Math.random() < 0.8 && !(G.wild?.foes?.() || []).some(w => Math.hypot(X(w) - X(c), Z(w) - Z(c)) < 25)) {
            h.food = c;
            h.next = 90;
            return set('eat'), still;
          }
          h.next = rnd(5, 14);
          if (Math.random() < 0.75 && r.v * SCALE < 3 && trailDist(X(h), Z(h)) < 6) return set('listen', rnd(1.6, 3.2)), be({ listen: 1 }), still;
        }
        if (!h.goal || h.there) h.goal = onward();
        be({ sniff: Math.sin(h.t * 0.6 + h.s * 40) > 0.72 ? 0.7 : 0 });
        return go(h.goal.x, h.goal.z, 1.95, { on: true });
      }
    }
  }
  // it comes back by itself after a while
  const step = S.update;
  S.update = dt => {
    if (h.away && (h.wait -= dt) < 0) arrive();
    step(dt);
  };
  function send(o = {}) {
    if (o.x != null) h.at = { x: o.x, z: o.z };
    h.mood = o.mood === 'mouse' ? 'listen' : 'trot';
    h.away = true;
    h.wait = 0;
    arrive();
    if (h.mode === 'listen') h.wait = 2;
    return h;
  }
  return S;
}
