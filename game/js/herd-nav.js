// Finding the way: elk go round rocks, logs, the fence, the car and each other, and wade the creek where it is shallow.
// A coarse map of the meadow answers "which way", a handful of feelers answer "what is right in front of me".
import { clamp, ss, wrap } from './elk-math.js';
import { LIMIT } from './world.js';

const N = Math.ceil(LIMIT) * 2 + 1, // one cell per metre
  O = Math.ceil(LIMIT),
  WALL = 200;

export function makeNav(G) {
  const { world, car } = G,
    map = new Uint8Array(N * N), // what a step here costs on top of the distance; WALL = no way through
    bumps = new Map(); // solid things as round posts, sorted into squares of eight metres
  const cell = (x, z) => clamp(Math.round(x) + O, 0, N - 1) + N * clamp(Math.round(z) + O, 0, N - 1);
  const key = (x, z) => Math.floor(x / 8) * 1000 + Math.floor(z / 8);
  const block = (x, z, r) => {
    for (let i = Math.ceil(x - r); i <= x + r; i++)
      for (let j = Math.ceil(z - r); j <= z + r; j++) if (Math.hypot(i - x, j - z) <= r && Math.abs(i) <= O && Math.abs(j) <= O) map[cell(i, j)] = WALL;
  };
  const post = (x, z, r, was) => {
    const k = key(x, z);
    if (!bumps.has(k)) bumps.set(k, []);
    bumps.get(k).push({ x, z, r, was });
  };
  let at = null; // where the car stood when the map was drawn

  function draw() {
    bumps.clear();
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const x = i - O,
          z = j - O,
          d = world.water.depth(x, z);
        map[i + N * j] = Math.hypot(x, z) > LIMIT - 1.5 ? WALL : d > 0.03 ? 4 + 60 * d * d + 14 * d : Math.abs(x - G.roadX(z)) < 3.4 ? 1 : 0;
      }
    for (const o of world.solids) {
      block(o.x, o.z, o.r + 0.75);
      post(o.x, o.z, o.r, o);
    }
    for (const o of world.logs)
      for (let u = -o.L; u <= o.L + 0.01; u += o.L / 5) {
        block(o.x + Math.cos(o.a) * u, o.z - Math.sin(o.a) * u, o.r + 0.75);
        post(o.x + Math.cos(o.a) * u, o.z - Math.sin(o.a) * u, o.r + 0.1, o);
      }
    for (const o of world.rails)
      if (!o.broken)
        for (let u = 0; u <= 1; u += 0.25) {
          const x = o.a.x + (o.b.x - o.a.x) * u,
            z = o.a.z + (o.b.z - o.a.z) * u;
          block(x, z, 0.72);
          post(x, z, 0.2, o);
        }
    for (const o of world.rubs || []) post(o.x, o.z, o.r + 0.1, o);
    const p = car.group.position,
      a = car.group.rotation.y;
    for (const u of [-1.7, -0.6, 0.6, 1.7]) {
      block(p.x + Math.sin(a) * u, p.z + Math.cos(a) * u, 1.8);
      post(p.x + Math.sin(a) * u, p.z + Math.cos(a) * u, 1.15, car);
    }
    at = { x: p.x, z: p.z };
  }
  const fresh = () => {
    if (!at || Math.hypot(at.x - car.group.position.x, at.z - car.group.position.z) > 0.6) draw();
  };
  G.on('smash', () => (at = null));

  // can one walk straight there without climbing over anything or wading? tol = how much bad ground is accepted on the way
  function clear(x0, z0, x1, z1, tol = 3) {
    fresh();
    const l = Math.hypot(x1 - x0, z1 - z0),
      n = Math.ceil(l * 2);
    let bad = 0;
    for (let i = 1; i <= n; i++) {
      const c = map[cell(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n)];
      if (c >= WALL) {
        if (i > 3) return false; // already standing against something: let it walk away
      } else bad += c * 0.5;
    }
    return bad <= tol;
  }
  // nearest place to (x, z) where an elk can stand
  function free(x, z, out = {}) {
    fresh();
    const l = Math.hypot(x, z),
      k = l > LIMIT - 4 ? (LIMIT - 4) / l : 1;
    x *= k;
    z *= k;
    for (let r = 0; r < 9; r += 0.8)
      for (let i = 0, n = r ? 8 + r * 2 : 1; i < n; i++) {
        const a = (i / n) * 6.283,
          X = x + Math.cos(a) * r,
          Z = z + Math.sin(a) * r;
        if (map[cell(X, Z)] < 2) {
          out.x = X;
          out.z = Z;
          return out;
        }
      }
    out.x = x;
    out.z = z;
    return out;
  }

  // ---- A*, kept in flat arrays so that a search leaves no rubbish behind
  const cost = new Float32Array(N * N),
    from = new Int32Array(N * N),
    mark = new Uint32Array(N * N),
    heapI = new Int32Array(N * N),
    heapF = new Float32Array(N * N);
  let run = 0,
    size = 0;
  const push = (i, f) => {
    let k = size++;
    while (k > 0) {
      const p = (k - 1) >> 1;
      if (heapF[p] <= f) break;
      heapF[k] = heapF[p];
      heapI[k] = heapI[p];
      k = p;
    }
    heapF[k] = f;
    heapI[k] = i;
  };
  const pop = () => {
    const top = heapI[0],
      f = heapF[--size],
      i = heapI[size];
    let k = 0;
    for (;;) {
      let c = 2 * k + 1;
      if (c >= size) break;
      if (c + 1 < size && heapF[c + 1] < heapF[c]) c++;
      if (heapF[c] >= f) break;
      heapF[k] = heapF[c];
      heapI[k] = heapI[c];
      k = c;
    }
    heapF[k] = f;
    heapI[k] = i;
    return top;
  };
  const STEP = [1, 0, 1, 0, 1, 1, -1, 0, 1, 0, -1, 1, 1, 1, Math.SQRT2, 1, -1, Math.SQRT2, -1, 1, Math.SQRT2, -1, -1, Math.SQRT2];
  // corners to walk to, the last one is the goal itself. tame = false: they are in a hurry and mind the water less
  function path(x0, z0, x1, z1) {
    fresh();
    if (clear(x0, z0, x1, z1)) return [{ x: x1, z: z1 }];
    const a = cell(x0, z0),
      b = cell(x1, z1),
      bx = b % N,
      bz = (b / N) | 0;
    run++;
    size = 0;
    cost[a] = 0;
    from[a] = -1;
    mark[a] = run * 2;
    push(a, 0);
    let left = 14000,
      best = a,
      bestH = 1e9;
    while (size && left--) {
      const i = pop();
      if (mark[i] === run * 2 + 1) continue;
      mark[i] = run * 2 + 1;
      if (i === b) {
        best = b;
        break;
      }
      const X = i % N,
        Z = (i / N) | 0;
      for (let k = 0; k < 24; k += 3) {
        const x = X + STEP[k],
          z = Z + STEP[k + 1];
        if (x < 0 || z < 0 || x >= N || z >= N) continue;
        const j = x + N * z,
          c = map[j];
        if (mark[j] === run * 2 + 1 || (c >= WALL && j !== b && map[i] < WALL)) continue;
        const g = cost[i] + STEP[k + 2] * (1 + Math.min(c, 40));
        if (mark[j] === run * 2 && g >= cost[j]) continue;
        mark[j] = run * 2;
        cost[j] = g;
        from[j] = i;
        const h = Math.hypot(x - bx, z - bz);
        if (h < bestH) {
          bestH = h;
          best = j;
        }
        push(j, g + h * 1.05);
      }
    }
    const way = [];
    for (let i = best; i >= 0; i = from[i]) way.push({ x: (i % N) - O, z: ((i / N) | 0) - O, wet: map[i] > 3 && map[i] < WALL });
    way.reverse();
    if (best === b) way[way.length - 1] = { x: x1, z: z1 };
    // pull the string tight, but never across the creek: there the chosen ford counts
    const out = [];
    let i = 0;
    while (i < way.length - 1) {
      let j = Math.min(way.length - 1, i + 40);
      while (j > i + 1 && (way[i].wet !== way[j].wet || !clear(way[i].x, way[i].z, way[j].x, way[j].z, way[i].wet ? 40 : 1.5))) j--;
      out.push(way[j]);
      i = j;
    }
    return out.length ? out : [{ x: x1, z: z1 }];
  }

  // ---- what is right in front. Tries the wanted heading and others beside it and takes the cheapest
  const TRY = [0, 0.22, -0.22, 0.45, -0.45, 0.75, -0.75, 1.1, -1.1, 1.55, -1.55, 2.1, -2.1];
  // h walks towards `dir` at speed v; returns the heading it should really take. h.side remembers which way round it went last time
  function around(h, dir, v, all, room = 0, past = null) {
    fresh();
    const s = h.s,
      r = h.e.rig,
      x = r.pos.x * s,
      z = r.pos.z * s,
      L = clamp(1.6 + v * 1.3, 2.2, 9),
      kx = Math.floor(x / 8),
      kz = Math.floor(z / 8);
    let best = dir,
      least = 1e9,
      block = 0;
    near.length = 0;
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++) {
        const b = bumps.get((kx + i) * 1000 + kz + j);
        if (b)
          for (const o of b) if (o.was.broken !== true && (o.x - x) ** 2 + (o.z - z) ** 2 < (L + 2 + o.r) ** 2) near.push(o.x - x, o.z - z, o.r + 0.42 * s, 1);
      }
    // cars on the road that stand or creep. For the fast ones js/herd-cars.js waits
    const cars = G.traffic?.cars;
    if (cars)
      for (let i = 1; i < cars.length; i++) {
        const c = cars[i],
          p = c.group.position,
          ox = p.x - x,
          oz = p.z - z;
        if (Math.abs(c.v) > 4 || ox * ox + oz * oz > (L + 5) ** 2) continue;
        const sy = Math.sin(c.yaw),
          cy = Math.cos(c.yaw),
          t = c.v * clamp(Math.hypot(ox, oz) / Math.max(v, 1.2), 0, 1.5);
        for (let u = -1; u < 1.1; u += 2 / 3) {
          const l = u * (c.half.z - 0.7) + t;
          near.push(ox + sy * l, oz + cy * l, c.half.x + 0.5 + 0.42 * s, 1.4);
        }
      }
    for (const o of all)
      if (o !== h && !o.away && o !== h.with && o !== past) {
        const q = o.e.rig,
          ox = q.pos.x * o.s - x,
          oz = q.pos.z * o.s - z;
        if (ox * ox + oz * oz > (L + 3) ** 2) continue;
        // who walks on ahead at the same pace is not in the way
        const od = Math.hypot(ox, oz);
        if (
          od > 1.7 &&
          !o.dead &&
          ((Math.sin(dir) * v - Math.sin(q.yaw) * q.v * o.s) * ox + (Math.cos(dir) * v - Math.cos(q.yaw) * q.v * o.s) * oz) / od < 0.35
        )
          continue;
        // bodies are long: two circles each, moved to where they will be in a moment
        const sy = Math.sin(q.yaw) * o.s,
          cy = Math.cos(q.yaw) * o.s,
          t = clamp(Math.hypot(ox, oz) / Math.max(v, 1.2), 0, 1.4) * 0.6,
          mx = ox + sy * q.v * t,
          mz = oz + cy * q.v * t,
          R = (o.dead ? 1.0 : 0.62) * o.s + 0.42 * s + room;
        near.push(mx + sy * 0.6, mz + cy * 0.6, R, 0.8, mx - sy * 0.6, mz - cy * 0.6, R, 0.8);
      }
    for (const a of TRY) {
      const d = dir + a,
        dx = Math.sin(d),
        dz = Math.cos(d);
      let c = Math.abs(a) * 0.55 + Math.abs(wrap(d - r.yaw)) * 0.1 - (a && Math.sign(a) === h.side ? 0.18 : a < 0 ? 0.03 : 0);
      for (let i = 0; i < near.length; i += 4) {
        const px = near[i],
          pz = near[i + 1],
          R = near[i + 2],
          u = px * dx + pz * dz; // how far along
        if (u < -0.2 || u > L + R) continue;
        const off = Math.abs(px * dz - pz * dx),
          gap = off - R;
        if (gap < 0.25) c += (near[i + 3] * (gap < 0 ? 2.6 : 1.2 - gap * 4) * (1.15 - clamp((u - R) / L, 0, 1)) * Math.min(1, u + 0.4)) / 1;
      }
      const e = map[cell(x + dx * Math.min(L, 3), z + dz * Math.min(L, 3))];
      if (e >= WALL) c += 1.2;
      const far = Math.hypot(x + dx * L, z + dz * L);
      if (far > LIMIT - 5) c += (far - LIMIT + 5) * 0.5;
      if (c < least) {
        least = c;
        best = d;
        block = a;
      }
    }
    h.side = block ? Math.sign(block) : (h.side || 0) * (h.sideT-- > 0 ? 1 : 0);
    if (block) h.sideT = 12;
    h.jam = least;
    return best;
  }
  const near = [];

  // ---- walking there. Keeps its own notes in h.way. Fills and returns h.inp; h.there turns true on arrival
  // o: v speed, stop = how near is near enough, face = keep looking there, calm = false when frightened, slack = keep the old path until the goal moved this far, on = the goal itself is moving on, no need to slow down for it
  function walk(h, x, z, o, dt, all, past = null) {
    const r = h.e.rig,
      X = r.pos.x * h.s,
      Z = r.pos.z * h.s,
      inp = (h.inp ??= { dir: null, speed: 0, face: null }),
      W = (h.way ??= { x: 1e9, z: 0, p: null, i: 0, t: 0, d: 0, go: 0, last: 0, X, Z }),
      stop = o.stop ?? 0.6,
      calm = o.calm !== false;
    inp.face = o.face ?? null;
    inp.speed = 0;
    inp.dir = null;
    const d = Math.hypot(x - X, z - Z);
    h.there = d < stop;
    if (h.there) {
      W.go = 0;
      return inp;
    }
    if (Math.hypot(W.x - x, W.z - z) > (o.slack ?? 0.8) || !W.p || W.redo < 0) {
      W.x = x;
      W.z = z;
      W.p = path(X, Z, x, z);
      W.i = 0;
      W.redo = 7 + Math.random() * 3;
      W.t = 0;
    }
    W.redo -= dt;
    let g = W.p[W.i];
    while (W.i < W.p.length - 1 && Math.hypot(g.x - X, g.z - Z) < 1.1) g = W.p[++W.i];
    const last = W.i === W.p.length - 1,
      gx = last ? x : g.x,
      gz = last ? z : g.z,
      want = Math.atan2(gx - X, gz - Z);
    // the feelers are asked a few times a second, the heading in between is carried on
    if ((W.t -= dt) <= 0) {
      W.t = calm ? 0.16 : 0.1;
      W.d = wrap(around(h, want, Math.max(o.v, r.v), all, 0, past) - want);
    }
    W.k = (W.k || 0) + (W.d - (W.k || 0)) * (1 - Math.exp(-(calm ? 4 : 8) * dt));
    let dir = want + W.k,
      err = wrap(dir - r.yaw),
      v = o.v;
    // the head turns first, then the feet follow
    if (calm && !W.go && r.v < 0.2) {
      W.go = 0.0001;
      W.wait = Math.abs(err) > 0.5 ? 0.35 + Math.random() * 0.5 : 0.1;
    }
    if (W.go < 1) {
      W.wait -= dt;
      if (Math.abs(err) < 2.2) r.lookAt = dir;
      else r.lookAt = r.yaw + Math.sign(err) * 1.2;
      if (W.wait > 0) return inp;
      W.go = 1;
    }
    // turning is walking in a bow, slower the tighter it is. Past a right angle it keeps the side it started on
    if (Math.abs(err) > 2.3) {
      W.turn ||= Math.sign(err);
      if (Math.sign(err) !== W.turn) err += W.turn * Math.PI * 2;
    } else W.turn = 0;
    const lead = calm ? 0.36 : 0.75;
    if (last && !o.on) v = Math.min(v, 0.45 + Math.max(0, d - stop) * (calm ? 0.9 : 1.6));
    v *= 1 - 0.5 * ss(0.7, 2.2, Math.abs(err));
    if (last && !o.on && d < 1.6 && Math.abs(err) > 1.2) v = Math.min(v, 0.4);
    if (o.face == null) dir = r.yaw + clamp(err, -lead, lead);
    // two in each other's way: the one of lower rank lets the other pass
    inp.dir = dir;
    inp.speed = v;
    return inp;
  }
  return {
    path,
    clear,
    free,
    around,
    walk,
    wet: (x, z) => map[cell(x, z)] > 3 && map[cell(x, z)] < WALL,
    wall: (x, z) => (fresh(), map[cell(x, z)] >= WALL),
    redraw: () => (at = null),
  };
}
