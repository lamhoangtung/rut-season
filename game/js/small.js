// Small life near the ground: a hare that trusts its colour until you nearly step on it, ground squirrels that whistle and are gone,
// grouse that burst out of the grass, a fox after mice (fox.js), and trout that rise in the pool.
//   G.wild.small.tiny     hare, squirrels and grouse: { kind, pos, yaw, mode, … }. Nobody can bump into them, they are not in `all`
//   send({ what: 'hare' | 'squirrel' | 'grouse' | 'fox', x, z })   puts one there
// Events: spook{who, from}
import * as THREE from 'three';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { LIMIT, TRAILS, trailDist, shortAt } from './land.js';
import { loadSmall, Critter, NOISE } from './critter.js';
import { uniforms } from './light.js';
import { makeFox } from './fox.js';
import { spotOf } from './graze-model.js';
const TAU = 6.2832,
  rnd = (a, b) => a + (b - a) * Math.random(),
  sin = Math.sin,
  cos = Math.cos;

// ---- how they run. A bound: hind feet together, a leap, one forefoot after the other, and the hind feet swing past them again.
// beat: when each foot comes down, in shares of a stride (fore left, fore right, hind left, hind right)
const bound = (k, o) => ({
  beat: [0.47, 0.57, 0, 0.03],
  size: k,
  quick: 12,
  brake: 9,
  heel: 0.95,
  step: 0.12,
  duty: v => lerp(0.5, 0.17, ss(0.5, 6, v / o.v)),
  pick: (L, v) => (L.fore ? 0.06 : 0.07) * k + 0.03 * k * ss(1, 7, v / o.v),
  lead: (L, v) => (L.fore ? -0.05 : 0.24) * k * ss(0.6, 7, v / o.v),
  body(c, p, v) {
    const w = v / o.v,
      a = ss(0.05, 1.2, w),
      b = ss(1, 7, w);
    return {
      y: k * (a * (0.03 + 0.15 * b) * (0.5 - 0.5 * cos(2 * TAU * (p - 0.07))) - 0.05 * b) - o.low * a,
      pitch: (0.1 * a + 0.14 * b) * sin(TAU * (p + 0.02)) + 0.1 * b,
      flex: (0.12 * a + 0.3 * b) * -cos(TAU * (p - 0.38)) + 0.1 * a,
      neck: -0.2 * b,
      head: -0.1 * b,
      tail: 0,
    };
  },
  ...o,
});
export const GAIT = {
  hare: bound(0.4, { v: 1.35, low: 0.012, stride: v => 0.28 + 0.25 * v }),
  squirrel: bound(0.15, { v: 0.55, low: 0.004, stride: v => 0.085 + 0.125 * v }),
  grouse: {
    beat: [0, 0.5],
    size: 0.3,
    v: 1,
    low: 0.022,
    quick: 6,
    brake: 8,
    heel: 0.5,
    step: 0.16,
    duty: v => lerp(0.66, 0.42, ss(0.3, 2.5, v)),
    stride: v => 0.11 + 0.26 * v,
    pick: () => 0.028,
    // the head stays where it is for half a step and is then thrown ahead
    body: (c, p, v) => ({
      y: (0.004 * cos(2 * TAU * p) - 0.022) * ss(0, 0.3, v),
      pitch: 0,
      flex: 0,
      roll: 0.03 * sin(TAU * p) * ss(0, 0.4, v),
      neck: 0.2 * sin(2 * TAU * p) * ss(0, 0.3, v) * (1 - ss(1.5, 3, v)),
    }),
  },
};

// how they hold themselves: metres and radians, added to the body at rest
export const POSE = {
  hare: {
    freeze: { y: -0.042, pitch: -0.06, neck: -0.55, head: -0.12, ear: 1.15 }, // flat on the ground, ears on the back
    look: { up: 1, pitch: 0.95, y: -0.012, flex: 0.15, neck: 0.1, head: 0.05, ear: -0.12 },
    feed: { y: -0.014, pitch: -0.13, flex: 0.12, neck: -0.85, head: -0.42, ear: 0.18 },
  },
  squirrel: {
    peek: { up: 1, pitch: 1.0, neck: 0.55 },
    stand: { up: 1, pitch: 1.32, y: -0.006, flex: -0.06, neck: 0.95, head: 0.03, tail: 0.25 }, // straight as a peg on its hind feet, hands on the chest
    sit: { up: 1, pitch: 0.85, y: -0.007, flex: 0.45, neck: 0.1, head: -0.35, tail: 0.2 },
  },
  grouse: {
    flat: { y: -0.062, neck: -0.5 },
    fly: { fold: 1, tuck: 1, pitch: 0.25, neck: -0.35, tail: -0.12 },
  },
};
// the open wing: shoulder, elbow and hand, each a little later than the one before, half closed on the way up
const qa = new THREE.Quaternion(),
  AY = new THREE.Vector3(0, 1, 0),
  AZ = new THREE.Vector3(0, 0, 1);
export function wing(n, i) {
  const side = n.endsWith('L') ? 1 : -1,
    f = this.flap,
    part = n[4];
  if (!f || this.now.fold < 0.05) return;
  const a = part === 'A',
    up = f.a * sin(f.p - (a ? 0 : part === 'B' ? 0.45 : 0.95)) * (a ? 1 : part === 'B' ? 0.45 : 0.6) + f.set * (a ? 1 : -0.35),
    back = a ? 0 : f.a * 0.35 * Math.max(0, cos(f.p - 0.6)) + 0.6 * (1 - ss(0.2, 0.9, this.now.fold));
  this.Q[i].multiply(qa.setFromAxisAngle(AZ, side * up)).multiply(qa.setFromAxisAngle(AY, side * back));
}

export function makeSmall(G) {
  const S = { all: [], tiny: [], holes: null, update, finish, show, send, ready: null, fox: null },
    seen = new THREE.Frustum(),
    M = new THREE.Matrix4(),
    ball = new THREE.Sphere(new THREE.Vector3(), 0.5),
    v1 = new THREE.Vector3(),
    ground = (x, z) => G.height(x, z),
    nav = () => G.herd.nav,
    me = () => G.me.rig,
    touch = !!G.touch;
  let K = null;

  // ---- where they are and who is near
  const wet = (x, z) => G.world.water.depth(x, z) > 0.02,
    road = (x, z) => Math.abs(x - G.roadX(z)) < 3.6,
    open = (x, z) => Math.hypot(x, z) < LIMIT - 2 && !nav().wall(x, z) && !wet(x, z),
    toMe = c => Math.hypot(c.pos.x - me().pos.x, c.pos.z - me().pos.z);
  // could anybody see something as small as this appear or vanish there?
  function hidden(x, z) {
    const c = G.cam?.position || me().pos,
      d = Math.hypot(x - c.x, z - c.z);
    if (d > 46) return true;
    if (d < 7) return false;
    v1.set(x, ground(x, z) + 0.15, z);
    ball.center.copy(v1);
    ball.radius = 0.7;
    return !!G.cam?.projectionMatrix && !seen.intersectsSphere(ball);
  }
  // what a small animal is afraid of here: { d, x, z, v, who }, the worst first. Big ones that walk are only in the way
  const worst = { k: 0, d: 99, x: 0, z: 0, v: 0, who: null };
  function fear(c, reach) {
    worst.k = 0;
    worst.d = 99;
    worst.who = null;
    const take = (who, x, z, v, kind) => {
      const dx = c.pos.x - x,
        dz = c.pos.z - z,
        d = Math.hypot(dx, dz);
      if (d > reach) return;
      const near = 1 - d / reach,
        k = near * kind + near * clamp(v / 8, 0, 1) * 1.1;
      if (k > worst.k) Object.assign(worst, { k, d, x, z, v, who });
    };
    for (const h of G.every) {
      if (h.away || h.dead) continue;
      const r = h.e.rig;
      take(h, r.pos.x * h.s, r.pos.z * h.s, Math.abs(r.v) * h.s, h.me ? 1 : 0.6);
    }
    for (const h of G.wild?.all || []) {
      if (h.away || h.dead) continue;
      const r = h.e.rig,
        hunter = h.kind === 'wolf' || h.kind === 'bear';
      take(h, r.pos.x * h.s, r.pos.z * h.s, Math.abs(r.v) * h.s, hunter ? 1.8 : 0.6);
    }
    const f = S.fox?.who;
    if (f && !f.away && c.kind !== 'grouse') take(f, f.e.rig.pos.x * f.s, f.e.rig.pos.z * f.s, 3, 1.6);
    for (const a of G.traffic?.cars || []) {
      const p = spotOf(a);
      if (Math.abs(a.v) > 1) take(a, p.x, p.z, Math.abs(a.v), 1);
    }
    return worst;
  }
  // a way round trees, water and big bodies: the direction nearest to the wanted one that is free
  function clearWay(c, dir, reach) {
    const free = a => {
      for (const k of [0.45, 1]) {
        const x = c.pos.x + sin(a) * reach * k,
          z = c.pos.z + cos(a) * reach * k;
        if (!open(x, z)) return false;
        for (const h of G.every) {
          if (h.away) continue;
          const r = h.e.rig;
          if (Math.hypot(r.pos.x * h.s - x, r.pos.z * h.s - z) < 1.1) return false;
        }
      }
      return true;
    };
    const first = Math.random() < 0.5 ? 1 : -1;
    for (let i = 0; i < 9; i++) {
      const a = dir + (i % 2 ? first : -first) * Math.ceil(i / 2) * 0.42;
      if (free(a)) return a;
    }
    return dir + Math.PI;
  }
  // somewhere along a trail, r0 to r1 metres from the player, where nobody sees it arrive. off: how far beside the bare earth
  function onTrail(r0, r1, off0, off1) {
    const p = me().pos;
    for (let i = 0; i < 40; i++) {
      const T = TRAILS[(Math.random() * TRAILS.length) | 0],
        q = T[(Math.random() * T.length) | 0],
        a = Math.random() * TAU,
        o = rnd(off0, off1),
        x = q[0] + sin(a) * o,
        z = q[1] + cos(a) * o,
        d = Math.hypot(x - p.x, z - p.z);
      if (d < r0 || d > r1 || !open(x, z) || road(x, z) || Math.abs(trailDist(x, z) - o) > 0.5 || !hidden(x, z)) continue;
      if (S.tiny.some(c => c.mode !== 'gone' && Math.hypot(c.pos.x - x, c.pos.z - z) < 3)) continue;
      return { x, z };
    }
    return null;
  }
  const pose = (c, o) =>
    Object.assign(c.want, { y: 0, pitch: 0, flex: 0, neck: 0, head: 0, look: 0, tilt: 0, ear: 0, tail: 0, up: 0, roll: 0, fold: 0, tuck: 0 }, o);
  const turnTo = (c, x, z) => clamp(wrap(Math.atan2(x - c.pos.x, z - c.pos.z) - c.yaw), -1.3, 1.3);
  // where something big has just died nobody whistles for a while
  let hush = 0;
  G.on?.('down', () => (hush = G.time + rnd(25, 40)));
  const cry = (c, name, g = 1) => {
    const d = toMe(c);
    if (name === 'squirrel' && G.time < hush) return;
    if (d < 45) G.snd?.[name]?.(G.view?.pan?.(c.pos) ?? 0, g * clamp(1.1 - d / 45, 0, 1), c);
  };
  function add(kind) {
    const c = new Critter(K, kind, { ground, gait: GAIT[kind], scale: rnd(0.95, 1.06), touch });
    // the same shape as everybody else's record, for those who ask where a sound or an event comes from
    c.s = 1;
    c.e = { group: c.group, rig: c };
    c.mode = 'gone';
    c.wait = 0;
    c.t0 = 0;
    c.asked = 0;
    c.twitch = [0, 0];
    G.scene?.add(c.group);
    S.tiny.push(c);
    return c;
  }
  const set = (c, mode, t = 0) => {
    c.mode = mode;
    c.wait = t;
    c.t0 = 0;
  };

  // ---- the hare. It feeds in the open, sits up, and freezes when something big comes. At arm's length its nerve breaks
  const HARE = {
    think(c, dt) {
      const d = toMe(c);
      if (c.mode === 'gone') {
        c.go(dt, null, 0);
        if (c.wait > 0) return;
        const o = c.forced || onTrail(17, 40, 0, 0.7);
        c.forced = null;
        if (!o) return void (c.wait = 1.5);
        c.place(o.x, o.z, Math.random() * TAU);
        c.nerve = rnd(2.1, 3.3);
        return set(c, 'feed', rnd(1, 3));
      }
      if (c.mode === 'bolt') return this.bolt(c, dt);
      if (d > 48 && hidden(c.pos.x, c.pos.z)) return set(c, 'gone', rnd(8, 30));
      if ((c.asked -= dt) < 0) {
        c.asked = 0.12;
        const f = fear(c, 11);
        // how close it lets somebody come depends on how fast they are
        if (f.who && (f.d < c.nerve + 0.45 * Math.max(0, f.v - 1.5) || f.k > 1.35)) return this.start(c, f);
        if (f.who && f.k > 0.42) {
          c.from = { x: f.x, z: f.z };
          if (c.mode !== 'freeze') set(c, 'freeze', rnd(3, 6));
          else c.wait = Math.max(c.wait, 1.5);
        }
      }
      if (c.mode === 'freeze') {
        // flat on the ground, ears on the back, one eye on you
        c.go(dt, null, 0);
        c.speed = 11;
        pose(c, { ...POSE.hare.freeze, look: 0.25 * turnTo(c, c.from.x, c.from.z) });
        if (c.wait < 0) set(c, 'look', rnd(1.5, 3));
        return;
      }
      if (c.mode === 'look') {
        c.go(dt, null, 0);
        c.speed = 5;
        pose(c, { ...POSE.hare.look, look: 0.9 * sin(c.t * 0.9 + c.scale * 90) });
        if (c.wait < 0) set(c, 'feed', rnd(2, 5));
        return;
      }
      if (c.mode === 'hop') {
        c.go(dt, c.dir, 0.75, 4);
        c.speed = 8;
        pose(c, { ear: 0.1 });
        if (c.wait < 0) set(c, 'feed', rnd(2.5, 7));
        return;
      }
      c.go(dt, null, 0);
      c.speed = 5;
      const chew = 0.03 * sin(c.t * 19) * ss(0.5, 0.8, 0.5 + 0.5 * sin(c.t * 0.8));
      pose(c, { ...POSE.hare.feed, head: POSE.hare.feed.head + chew, look: 0.18 * sin(c.t * 0.6) });
      if (c.wait < 0) {
        if (Math.random() < 0.35) return set(c, 'look', rnd(1.5, 4));
        // it keeps to the bare ground, where one can see far
        let best = null,
          q = 9;
        for (let i = 0; i < 7; i++) {
          const a = c.yaw + rnd(-1.6, 1.6),
            x = c.pos.x + sin(a) * 1.3,
            z = c.pos.z + cos(a) * 1.3,
            w = trailDist(x, z) + Math.abs(wrap(a - c.yaw)) * 0.15;
          if (open(x, z) && !road(x, z) && w < q) (q = w), (best = a);
        }
        if (best != null) (c.dir = best), set(c, 'hop', rnd(0.6, 1.9));
        else c.wait = 2;
      }
    },
    start(c, f) {
      set(c, 'bolt', rnd(3.4, 5));
      c.away = Math.atan2(c.pos.x - f.x, c.pos.z - f.z);
      c.dir = clearWay(c, c.away, 3.2);
      c.zig = Math.random() < 0.5 ? 1 : -1;
      c.turn = rnd(0.3, 0.6);
      G.fire('spook', { who: c, from: f.who, kind: 'hare', x: c.pos.x, z: c.pos.z });
      G.fx?.turf?.(v1.copy(c.pos), 0.25, c.dir, 1.2);
      if (G.time - (S.rustle || -9) > 2) G.snd?.rustle?.(G.view?.pan?.(c.pos) ?? 0, 0.5);
      S.rustle = G.time;
    },
    // away, throwing itself round every few leaps
    bolt(c, dt) {
      c.speed = 16;
      pose(c, { ear: 0.75, neck: -0.25 });
      if ((c.turn -= dt) < 0) {
        c.turn = rnd(0.32, 0.8);
        c.zig *= -1;
        const f = fear(c, 30);
        if (f.who) c.away = Math.atan2(c.pos.x - f.x, c.pos.z - f.z);
        c.dir = clearWay(c, c.away + c.zig * rnd(0.45, 0.95), 3.4);
        c.chk = 0.15;
      } else if ((c.chk = (c.chk ?? 0.15) - dt) < 0) {
        c.chk = 0.12;
        c.dir = clearWay(c, c.dir, 2.4);
      }
      c.go(dt, c.dir, c.wait < 0.7 ? 5 : 8.8, 9);
      if (c.wait < 0) {
        if (toMe(c) > 40 || (toMe(c) > 24 && hidden(c.pos.x, c.pos.z))) return set(c, 'gone', rnd(45, 120));
        if (toMe(c) > 16) return set(c, 'freeze', rnd(4, 8)), void (c.from = { x: me().pos.x, z: me().pos.z });
        c.wait = 1;
      }
    },
  };

  // ---- ground squirrels: a few holes in short grass. One of them always looks up; at its whistle everybody is on the way home
  const town = { holes: [], mesh: null, quiet: 0, call: 0, danger: 0 };
  function dig() {
    const out = [];
    // short grass by the creek first; else beside a trail
    for (let i = 0; i < 400 && out.length < 4; i++) {
      const x = rnd(-22, -3),
        z = rnd(-19, 0);
      if (
        !shortAt(x, z) ||
        !open(x, z) ||
        trailDist(x, z) < 1 ||
        Math.hypot(x + 12, z + 9) < 2.5 ||
        out.some(o => Math.hypot(o.x - x, o.z - z) < 1.7 || Math.hypot(o.x - x, o.z - z) > 6.5)
      )
        continue;
      out.push({ x, z, yaw: Math.random() * TAU, busy: null });
    }
    return out;
  }
  // a hole with the earth that was thrown out of it: a flat apron of dry crumbs, longest in front of the mouth. The meadow itself has no
  // hole in it, so the mouth is a little crater on top of it, black inside
  function burrows(holes) {
    const pos = [],
      col = [],
      ix = [],
      R = 15,
      A = 40,
      hash = (a, b) => (((sin(a * 127.1 + b * 311.7) * 43758.5453) % 1) + 1) % 1,
      soft = (x, z) => {
        const a = Math.floor(x),
          b = Math.floor(z),
          u = ss(0, 1, x - a),
          v = ss(0, 1, z - b);
        return lerp(lerp(hash(a, b), hash(a + 1, b), u), lerp(hash(a, b + 1), hash(a + 1, b + 1), u), v) - 0.5;
      },
      // dry earth from below: pale and yellow, as the sun is low and only grazes what lies flat
      soil = t => col.push(0.5 * t, 0.335 * t, 0.145 * t);
    for (const [n, h] of holes.entries()) {
      const o = pos.length / 3,
        c = cos(h.yaw),
        s = sin(h.yaw),
        at = (lx, lz, y) => {
          const x = h.x + lx * c + lz * s,
            z = h.z - lx * s + lz * c;
          pos.push(x, ground(x, z) + y, z);
        };
      for (let i = 0; i <= R; i++)
        for (let j = 0; j < A; j++) {
          const a = (j / A) * TAU,
            r = i / R,
            front = Math.max(0, cos(a)),
            far = 0.15 + 0.19 * front ** 1.5 + 0.09 * soft(cos(a) * 2.3 + n * 9, sin(a) * 2.3 + 5) + 0.05 * soft(cos(a) * 6 + n * 5, sin(a) * 6),
            mouth = 0.044 + 0.008 * soft(cos(a) * 1.7 + n * 3, sin(a) * 1.7),
            u = clamp((r - 0.3) / 0.7, 0, 1),
            q = r < 0.3 ? (r / 0.3) * mouth : lerp(mouth, far, u ** 1.2),
            lx = sin(a) * q,
            lz = cos(a) * q,
            clod = 0.5 * soft(lx * 38 + n * 17, lz * 38) + 0.5 * soft(lx * 95, lz * 95 + n * 7),
            // rim, higher behind the mouth than before it; from there the apron runs out into the grass
            rim = 0.036 - 0.014 * front,
            y = r < 0.3 ? lerp(0.003, rim, ss(0.45, 1, r / 0.3)) : lerp(rim, -0.012, u ** 0.8) + clod * 0.017 * (1 - 0.5 * u);
          at(lx, lz, y);
          const dark = ss(0.17, 0.34, r);
          soil(lerp(0.012, (0.86 + 0.75 * clod + 0.35 * soft(lx * 9 + n, lz * 9)) * lerp(0.72, 1.05, u), dark));
          if (i < R) {
            const a0 = o + i * A + j,
              b0 = o + i * A + ((j + 1) % A);
            ix.push(a0, a0 + A, b0, b0, a0 + A, b0 + A);
          }
        }
      // loose crumbs on it and round it
      for (let i = 0; i < 90; i++) {
        const a = (hash(i, n) - 0.5) * 4.4,
          q = 0.07 + 0.34 * hash(i + 7, n + 3) ** 1.4 * (0.6 + 0.4 * Math.max(0, cos(a))),
          k = 0.002 + 0.005 * hash(i + 3, n + 11) ** 2.5,
          v = pos.length / 3,
          t = 0.62 + 0.55 * hash(i + 1, n + 5),
          e = [
            [1, 0, 0],
            [-1, 0, 0],
            [0, 1, 0],
            [0, 0, 1],
            [0, 0, -1],
          ];
        for (const [m, d] of e.entries()) {
          const j = 0.7 + 0.6 * hash(i * 5 + m, n);
          at(sin(a) * q + d[0] * k * j, cos(a) * q + d[2] * k * j, Math.max(0, 0.018 * (1 - q / 0.3)) + (d[1] ? k * j * 0.6 : -0.001));
          soil(t * (d[1] ? 1 : 0.9));
        }
        ix.push(v + 2, v + 3, v, v + 2, v, v + 4, v + 2, v + 4, v + 1, v + 2, v + 1, v + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(ix);
    g.computeVertexNormals();
    const earth = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, side: THREE.DoubleSide }),
      m = new THREE.Mesh(g, earth);
    // freshly dug: grains, clods and the small shadows between them, by the place on the ground
    earth.onBeforeCompile = s => {
      Object.assign(s.uniforms, uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vSoil;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSoil = position;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>\nvarying vec3 vSoil; ${NOISE}
          float soil(vec3 p) { return .46 * soft(p * 38.) + .34 * soft(p * 95. + 7.) + .20 * soft(p * 230. + 3.); }`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          float grain = soil(vSoil); diffuseColor.rgb *= .42 + 1.15 * smoothstep(.22, .78, grain); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(1.18, 1.02, .82), h31(floor(vSoil * 160.)) * .6);`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          { vec3 slope = vec3(soil(vSoil + vec3(.003, 0., 0.)) - grain, 0., soil(vSoil + vec3(0., 0., .003)) - grain); normal = normalize(normal - (viewMatrix * vec4(slope, 0.)).xyz * 3.2); }`,
        );
    };
    earth.customProgramCacheKey = () => 'burrow1';
    return m;
  }
  const SQUIRREL = {
    think(c, dt) {
      const H = town.holes,
        d = toMe(c);
      if (!H.length) return;
      if (c.mode === 'gone') {
        // under the ground
        c.go(dt, null, 0);
        if (c.wait > 0) return;
        c.hole ??= H[(Math.random() * H.length) | 0];
        const f = fear(Object.assign(town.probe, { pos: c.hole }), 9);
        if (f.who || d > 44) return void (c.wait = rnd(3, 7));
        c.place(c.hole.x, c.hole.z, c.hole.yaw);
        return set(c, 'peek', rnd(1.6, 4));
      }
      const H0 = c.hole;
      if ((c.asked -= dt) < 0) {
        c.asked = 0.14;
        const f = fear(c, 17),
          busy = c.mode === 'dive' || c.mode === 'home';
        c.f = f.who ? { x: f.x, z: f.z, d: f.d, k: f.k } : null;
        if (f.who && !busy) {
          const close = f.d < 5.5 + 0.7 * Math.max(0, f.v - 1.5) || f.k > 1.25;
          if (close) {
            town.danger = 1;
            if (c.mode === 'peek') return set(c, 'dive', 0);
            this.home(c);
          } else if (f.k > 0.3 && c.mode !== 'stand' && c.mode !== 'peek') set(c, 'stand', rnd(4, 9));
          else if (c.mode === 'stand') c.wait = Math.max(c.wait, 2);
        }
      }
      // somebody has whistled in earnest
      if (town.danger > 0.9 && c.mode !== 'dive' && c.mode !== 'home') c.mode === 'peek' ? set(c, 'dive', 0) : this.home(c, rnd(0, 0.35));
      switch (c.mode) {
        case 'peek':
          c.go(dt, null, 0);
          c.speed = 7;
          // only the head is out
          c.lift = lerp(-0.13, -0.045, ss(0, 0.5, c.t0));
          pose(c, { ...POSE.squirrel.peek, look: 0.9 * sin(c.t * 1.7) });
          if (c.wait < 0) set(c, 'climb', 0.45);
          return;
        case 'climb':
          c.lift = lerp(-0.045, 0, ss(0, 0.45, c.t0));
          c.go(dt, c.hole.yaw, 0.35);
          c.speed = 10;
          pose(c, { up: 1 - ss(0.1, 0.4, c.t0), pitch: 1 - ss(0.1, 0.45, c.t0) });
          if (c.wait < 0) (c.lift = 0), set(c, Math.random() < 0.5 ? 'stand' : 'feed', rnd(2, 5));
          return;
        case 'stand': {
          // straight as a peg on its hind feet, hands on the chest, and a whistle that makes the tail jump
          c.go(dt, null, 0);
          c.speed = 9;
          const f = c.f;
          c.call = (c.call || 0) - dt;
          c.jerk = (c.jerk || 0) * Math.exp(-9 * dt);
          if (f && f.k > 0.3 && c.call < 0 && G.time - town.call > 0.5) {
            c.call = rnd(1.1, 2.6);
            town.call = G.time;
            c.jerk = 1;
            cry(c, 'squirrel', 0.9);
          }
          pose(c, {
            ...POSE.squirrel.stand,
            pitch: 1.32 + 0.05 * c.jerk,
            look: f ? turnTo(c, f.x, f.z) : 0.8 * sin(c.t * 0.8 + c.scale * 70),
            tail: 0.25 - 0.8 * c.jerk,
          });
          if (c.wait < 0) set(c, 'feed', rnd(2, 6));
          return;
        }
        case 'home': {
          const x = H0.x - c.pos.x,
            z = H0.z - c.pos.z,
            l = Math.hypot(x, z);
          c.speed = 15;
          pose(c, { ear: 0.5, tail: -0.25 });
          if (c.late > 0) return (c.late -= dt), c.go(dt, null, 0);
          c.go(dt, Math.atan2(x, z), Math.min(4.6, 0.6 + l * 5), 16);
          if (l < 0.07) set(c, 'dive', 0);
          else if (c.t0 > 5) set(c, 'gone', 6);
          return;
        }
        case 'dive':
          // head first into the dark
          c.speed = 22;
          pose(c, { pitch: -1.15, neck: -1.1, head: -1.2, ear: 0.8 });
          c.lift = -0.24 * ss(0.03, 0.34, c.t0);
          c.pos.x += (H0.x - c.pos.x) * (1 - Math.exp(-14 * dt));
          c.pos.z += (H0.z - c.pos.z) * (1 - Math.exp(-14 * dt));
          c.v = 0;
          if (c.t0 > 0.38) set(c, 'gone', rnd(9, 24)), (c.lift = -0.3), (c.hole = H[(Math.random() * H.length) | 0]);
          return;
        case 'hop': {
          c.go(dt, c.dir, 0.9, 9);
          c.speed = 12;
          pose(c, {});
          if (c.wait < 0) set(c, 'feed', rnd(1.2, 4));
          return;
        }
        default: {
          // sits up on its haunches and turns something in its hands, or noses about
          c.go(dt, null, 0);
          c.speed = 9;
          const sit = c.scale > 1 === sin(c.t * 0.35) > 0;
          if (sit) pose(c, { ...POSE.squirrel.sit, head: POSE.squirrel.sit.head + 0.07 * sin(c.t * 24) });
          else pose(c, { pitch: -0.1, neck: -0.7, head: -0.45, look: 0.4 * sin(c.t * 2.1), tail: 0.05 });
          if (c.wait < 0) {
            if (Math.random() < 0.3) return set(c, 'stand', rnd(2, 5));
            const home = Math.atan2(H0.x - c.pos.x, H0.z - c.pos.z),
              l = Math.hypot(H0.x - c.pos.x, H0.z - c.pos.z);
            c.dir = l > 2.2 ? home + rnd(-0.6, 0.6) : Math.random() * TAU;
            if (open(c.pos.x + sin(c.dir) * 0.8, c.pos.z + cos(c.dir) * 0.8)) set(c, 'hop', rnd(0.25, 0.8));
            else c.wait = 0.5;
          }
        }
      }
    },
    home(c, late = 0) {
      // to the nearest hole
      let q = 1e9;
      for (const h of town.holes) {
        const l = Math.hypot(h.x - c.pos.x, h.z - c.pos.z);
        if (l < q) (q = l), (c.hole = h);
      }
      cry(c, 'squirrel', 1);
      c.late = late;
      set(c, 'home', 0);
    },
  };

  // ---- grouse: invisible as long as they sit, and then all noise
  const GROUSE = {
    think(c, dt) {
      const d = toMe(c);
      if (c.mode === 'gone') {
        c.go(dt, null, 0);
        if (c.wait > 0) return;
        if (c.lead) {
          // the others of a covey sit within a few steps of the first
          const o = c.lead.mode === 'sit' && c.lead.t0 < 3 ? c.lead.pos : null;
          if (!o || !covey.on) return void (c.wait = 1);
          const a = Math.random() * TAU,
            x = o.x + sin(a) * rnd(0.6, 1.6),
            z = o.z + cos(a) * rnd(0.6, 1.6);
          if (!open(x, z) || !hidden(x, z)) return void (c.wait = 0.3);
          c.place(x, z, Math.random() * TAU);
        } else {
          const o = c.forced || onTrail(14, 34, 1.1, 2.6);
          c.forced = null;
          if (!o) return void (c.wait = 2);
          covey.on = Math.random() < 0.45;
          c.place(o.x, o.z, Math.random() * TAU);
        }
        c.nerve = rnd(1.9, 3.1);
        c.flap = null;
        return set(c, 'sit', rnd(4, 20));
      }
      if (c.mode === 'fly') return this.fly(c, dt);
      if (d > 46 && hidden(c.pos.x, c.pos.z)) return set(c, 'gone', c.lead ? 1 : rnd(20, 60));
      if ((c.asked -= dt) < 0) {
        c.asked = 0.1;
        const f = fear(c, 9);
        if (f.who && (f.d < c.nerve + 0.22 * Math.max(0, f.v - 2) || f.k > 1.3) && c.t0 > 0.5) return this.burst(c, f);
        c.near = f.who ? f.k : 0;
        if (f.k > 0.25) c.wait = Math.max(c.wait, 2);
        if (f.k > 0.25 && c.mode === 'walk') set(c, 'sit', rnd(3, 6));
      }
      // when one goes, the next ones follow
      if (covey.up && c !== covey.up && covey.t < 0.9 && (c.late -= dt) < 0) return this.burst(c, covey.f);
      if (c.mode === 'walk') {
        c.go(dt, c.dir, 0.45, 2.5);
        c.speed = 6;
        pose(c, { neck: 0.12, tail: 0 });
        if (c.wait < 0) set(c, 'sit', rnd(4, 12));
        return;
      }
      c.go(dt, null, 0);
      c.speed = 6;
      // flat in the grass if somebody is about, else it picks at seeds
      const pick = c.near > 0.2 ? 0 : ss(0.55, 0.75, sin(c.t * 0.7 + c.scale * 50)),
        tap = pick * (0.5 + 0.5 * sin(c.t * 9));
      pose(c, {
        y: c.near > 0.2 ? -0.062 : 0,
        neck: c.near > 0.2 ? -0.5 : -1.25 * pick - 0.3 * tap,
        head: -0.6 * pick,
        pitch: -0.18 * pick,
        look: 0.6 * sin(c.t * 0.9) * (1 - pick),
      });
      if (c.wait < 0) {
        c.dir = clearWay(c, Math.random() * TAU, 1);
        set(c, 'walk', rnd(1.5, 4));
      }
    },
    burst(c, f) {
      const from = { x: f.x, z: f.z },
        away = Math.atan2(c.pos.x - f.x, c.pos.z - f.z) + rnd(-0.5, 0.5);
      let best = null,
        q = -9;
      for (let i = 0; i < 11; i++) {
        const a = away + (i % 2 ? -1 : 1) * Math.ceil(i / 2) * 0.24,
          l = rnd(26, 42),
          x = c.pos.x + sin(a) * l,
          z = c.pos.z + cos(a) * l;
        if (!open(x, z) || road(x, z)) continue;
        const w = (nav().clear(c.pos.x, c.pos.z, x, z, 900) ? 2 : 0) - Math.abs(wrap(a - away)) + Math.random() * 0.3;
        if (w > q) (q = w), (best = { a, l });
      }
      best ??= { a: away, l: 14 };
      set(c, 'fly', 0);
      c.fly = { x: c.pos.x, z: c.pos.z, ...best, s: 0, v: 1.5, y0: 0, tall: rnd(2.1, 3.4), bend: rnd(-3, 3), from };
      c.flap = { a: 0, p: 0, set: 0.1 };
      cry(c, 'grouse', 1);
      G.fx?.turf?.(v1.copy(c.pos), 0.3, best.a, 1.5);
      if (!covey.up) {
        Object.assign(covey, { up: c, t: 0, f: { ...from, who: f.who } });
        for (const o of S.tiny) if (o.kind === 'grouse') o.late = rnd(0.12, 0.7);
        G.fire('spook', { who: c, from: f.who, kind: 'grouse', x: c.pos.x, z: c.pos.z });
        // a clap like that makes others look up as well
        G.herd?.hear?.(c.pos.x, c.pos.z, 0.5, null);
      }
    },
    fly(c, dt) {
      const F = c.fly,
        t = c.t0;
      F.v += (lerp(4.5, 11.5, ss(0, 0.9, t)) - F.v) * (1 - Math.exp(-5 * dt));
      const left = F.l - F.s;
      if (left < 7) F.v = Math.max(2.2, Math.min(F.v, 1.6 + left * 1.4));
      F.s = Math.min(F.l, F.s + F.v * dt);
      const u = F.s / F.l,
        side = F.bend * sin(Math.PI * u),
        x0 = c.pos.x,
        z0 = c.pos.z,
        y0 = c.pos.y + c.lift;
      c.pos.x = F.x + sin(F.a) * F.s + cos(F.a) * side;
      c.pos.z = F.z + cos(F.a) * F.s - sin(F.a) * side;
      c.pos.y = ground(c.pos.x, c.pos.z);
      // steep at first, then over the grass on stiff wings, and down
      c.lift = F.tall * ss(0, 0.32, u) * (1 - 0.45 * ss(0.4, 0.8, u)) * (1 - ss(0.78, 1, u)) + 0.02 * sin(c.t * 5) * ss(0.1, 0.3, u);
      const vy = (c.pos.y + c.lift - y0) / Math.max(dt, 1e-3),
        head = Math.atan2(c.pos.x - x0, c.pos.z - z0),
        was = c.yaw;
      if (Math.hypot(c.pos.x - x0, c.pos.z - z0) > 1e-4) c.yaw = wrap(c.yaw + clamp(wrap(head - c.yaw), -12 * dt, 12 * dt));
      const land = ss(0.86, 0.99, u),
        beat = 1 - ss(0.42, 0.55, u) + 0.7 * ss(0.62, 0.66, u) * (1 - ss(0.72, 0.76, u)) + 0.9 * land;
      c.v = 0;
      c.flap.p += TAU * lerp(9, 12.5, clamp(beat, 0, 1)) * dt;
      c.flap.a += (1.0 * clamp(beat, 0, 1) - c.flap.a) * (1 - Math.exp(-12 * dt));
      c.flap.set = 0.12 + 0.1 * (1 - beat);
      c.speed = 13;
      pose(c, {
        fold: 1,
        tuck: 1 - ss(0.8, 0.9, u) - ss(0.02, 0, u),
        pitch: clamp(Math.atan2(vy, F.v), -0.5, 0.9) * 0.8 + 0.55 * land,
        neck: -0.35 + 0.5 * land,
        head: 0,
        roll: clamp(-wrap(c.yaw - was) / Math.max(dt, 1e-3), -1.2, 1.2) * 0.3,
        tail: -0.12 - 0.5 * land,
      });
      if (u >= 0.999) {
        c.lift = 0;
        c.flap = null;
        c.place(c.pos.x, c.pos.z, c.yaw);
        pose(c, {});
        c.nerve = rnd(2.4, 3.6);
        set(c, 'sit', rnd(6, 12));
      }
    },
  };
  const covey = { on: false, up: null, t: 9, f: null };

  // ---- rings in the pool when the light is low: trout that take a fly from under the surface
  const pool = { spots: null, wait: 3 };
  function trout(dt) {
    if ((pool.wait -= dt) > 0) return;
    const hour = G.world?.now?.hour ?? 18,
      low = (ss(4.5, 5.5, hour) - ss(8, 10, hour)) + (ss(16, 17.5, hour) - ss(20.5, 21.5, hour)); // prettier-ignore
    pool.wait = rnd(1.2, 7) / (0.15 + Math.max(0, low)) ** 0.8;
    if (!pool.spots) {
      pool.spots = [];
      for (let z = -60; z <= 60; z += 1.5) for (let x = -52; x <= -14; x += 0.75) if (G.world.water.depth(x, z) > 0.42) pool.spots.push({ x, z }); // prettier-ignore
    }
    const p = me().pos,
      l = pool.spots.filter(o => Math.abs(Math.hypot(o.x - p.x, o.z - p.z) - 17) < 13);
    if (!l.length) return;
    const o = l[(Math.random() * l.length) | 0],
      x = o.x + rnd(-0.35, 0.35),
      z = o.z + rnd(-0.35, 0.35),
      y = G.world.water.level(x, z),
      far = clamp(1.05 - Math.hypot(x - p.x, z - p.z) / 28, 0, 1);
    v1.set(x, y, z);
    if (Math.random() < 0.16) G.fx?.splash?.(v1, 0.16, 0.4);
    else G.fx?.ring?.(x, y, z, rnd(0.25, 0.5), 0.8);
    G.snd?.plip?.(G.view?.pan?.(v1) ?? 0, far * 0.5);
  }

  // ---- everybody
  const MIND = { hare: HARE, squirrel: SQUIRREL, grouse: GROUSE };
  function update(dt) {
    if (!K || !(dt > 0)) return;
    if (G.cam?.projectionMatrix) seen.setFromProjectionMatrix(M.multiplyMatrices(G.cam.projectionMatrix, G.cam.matrixWorldInverse));
    town.danger = Math.max(0, town.danger - dt * 1.4);
    covey.t += dt;
    if (covey.t > 6) covey.up = null;
    for (const c of S.tiny) {
      c.wait -= dt;
      c.t0 += dt;
      // a scene or a test may have it on a lead
      if (c.led) c.led(c, dt);
      else MIND[c.kind].think(c, dt);
      // an ear that turns by itself
      if (Math.random() < dt * 0.7) c.twitch[(Math.random() * 2) | 0] = rnd(-0.35, 0.35);
    }
    trout(dt);
    S.fox?.update(dt);
    S.far?.update(dt);
  }
  function finish(dt) {
    if (!K || !(dt > 0)) return;
    for (const c of S.tiny) {
      if (c.mode === 'gone' || (typeof Image !== 'undefined' && c.mesh && !c.group.visible && toMe(c) > 12)) {
        c.stale = true;
        continue;
      }
      if (c.stale) for (const L of c.legs) if (c.mode !== 'fly') c.home(L, L.at), (L.swing = 0);
      c.stale = false;
      if (c.mode === 'fly') for (const L of c.legs) c.home(L, L.at), (L.swing = 0), (L.at.y += c.lift);
      else if (c.mode !== 'dive') c.feet(dt);
      c.pose(dt);
    }
    S.fox?.finish(dt);
  }
  function show() {
    const p = G.cam?.position;
    if (!K || !p) return;
    seen.setFromProjectionMatrix(M.multiplyMatrices(G.cam.projectionMatrix, G.cam.matrixWorldInverse));
    for (const c of S.tiny) {
      const d = p.distanceTo(c.pos);
      ball.center.copy(c.pos);
      ball.center.y += 0.15 + Math.max(0, c.lift);
      ball.radius = c.mode === 'fly' ? 0.7 : 0.4;
      const on = c.mode !== 'gone' && d < (c.kind === 'squirrel' ? 30 : 55) && seen.intersectsSphere(ball);
      c.show(d, on, d < 13);
      // the soft dark spot under it, fainter the higher it is
      const up = c.pos.y + (c.lift || 0) - G.height(c.pos.x, c.pos.z);
      if (on && d < 14 && up > -0.05 && up < 0.3)
        G.fx?.underfoot?.(c.pos.x, G.height(c.pos.x, c.pos.z), c.pos.z, (c.kind === 'squirrel' ? 0.07 : 0.13) * (1 + up * 2), 0.8 * (1 - up / 0.3));
    }
    if (town.mesh) town.mesh.visible = Math.hypot(p.x - town.holes[0].x, p.z - town.holes[0].z) < 42;
    S.fox?.show?.();
  }
  function send(o = {}) {
    if (!K) return;
    if (o.what === 'fox') return S.fox?.send(o);
    const c = S.tiny.find(q => q.kind === (o.what || 'hare') && !q.lead);
    if (!c) return;
    if (o.x != null) c.forced = { x: o.x, z: o.z };
    set(c, 'gone', 0);
    return c;
  }
  // for scenes: up it goes, away from (x, z) or in this direction
  S.flush = (c, dir) => GROUSE.burst(c, { x: c.pos.x - sin(dir), z: c.pos.z - cos(dir), who: null });
  S.ready = (async () => {
    K = await loadSmall();
    // not all at once: the first hare is a surprise, not a greeting
    add('hare').wait = rnd(4, 14);
    if (!touch) add('hare').wait = rnd(60, 120);
    S.holes = town.holes = dig();
    town.probe = { kind: 'squirrel', pos: null };
    if (town.holes.length) {
      for (let i = 0; i < (touch ? 2 : 3); i++) add('squirrel').wait = rnd(1, 6);
      if (typeof Image !== 'undefined') G.scene.add((town.mesh = burrows(town.holes)));
    }
    const first = add('grouse');
    first.wait = rnd(10, 40);
    for (let i = 0; i < 2; i++) add('grouse').lead = first;
    for (const c of S.tiny) if (c.kind === 'grouse') c.wing = wing;
    G.snd?.want?.('hare');
    S.far = await import('./far.js').then(m => m.makeFar(G)).catch(e => (console.info('Nobody on the far meadows:', e.message), null));
    S.fox = await makeFox(G).catch(e => (console.info('No fox today:', e.message), null));
    // the graphics card gets their programs now, not in the moment the first one jumps up
    const l = ['hare', 'squirrel', 'grouse'].map(k => S.tiny.find(c => c.kind === k)?.group);
    for (const o of [...l, town.mesh, S.fox?.who.e.group]) if (o) await G.renderer?.compileAsync?.(o, G.cam, G.scene).catch(() => {});
  })();
  return S;
}
