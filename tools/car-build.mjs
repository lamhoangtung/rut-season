// node tools/car-build.mjs <model …>: makes tools/car-<model>.mjs into game/assets/cars/<model>.js. No Blender needed.
// Two levels of detail, light and shade worked out at every point, and a grid that says how far any place is from the bodywork.
import fs from 'fs';
import { gzipSync, gunzipSync } from 'zlib';
import { Maker, MATS, bvh, sky } from './car-lib.mjs';
const DRAFT = !!process.env.DRAFT, // quick look: rough shade, no contact grid
  GRID = !!process.env.GRID; // only works out the contact grid again and puts it into the file that is there
const OUT = new URL('../game/assets/cars/', import.meta.url);
fs.mkdirSync(OUT, { recursive: true });

// joins points that are the same in every respect
function weld(S) {
  const map = new Map(),
    p = [],
    n = [],
    k = [],
    id = [];
  for (let i = 0; i < S.p.length / 3; i++) {
    const key = [
      ...[0, 1, 2].map(j => Math.round(S.p[i * 3 + j] * 8000)),
      ...[0, 1, 2].map(j => Math.round(S.n[i * 3 + j] * 90)),
      ...S.k.slice(i * 4, i * 4 + 4),
    ].join();
    let q = map.get(key);
    if (q === undefined) {
      map.set(key, (q = p.length / 3));
      for (let j = 0; j < 3; j++) p.push(S.p[i * 3 + j]), n.push(S.n[i * 3 + j]);
      for (let j = 0; j < 4; j++) k.push(S.k[i * 4 + j]);
    }
    id.push(q);
  }
  const t = [];
  for (let i = 0; i < S.t.length; i += 3) {
    const [a, b, c] = [id[S.t[i]], id[S.t[i + 1]], id[S.t[i + 2]]];
    if (a !== b && b !== c && a !== c) t.push(a, b, c);
  }
  // points in the order the triangles ask for them: neighbours end up side by side, which packs far smaller
  const to = new Map(),
    order = [];
  for (const i of t) if (!to.has(i)) to.set(i, order.length), order.push(i);
  return {
    p: order.flatMap(i => p.slice(i * 3, i * 3 + 3)),
    n: order.flatMap(i => n.slice(i * 3, i * 3 + 3)),
    k: order.flatMap(i => k.slice(i * 4, i * 4 + 4)),
    t: t.map(i => to.get(i)),
  };
}
// numbers as steps from the one before, low bytes and high bytes apart: zip then finds the pattern. js/car-model.js puts them back
const steps = (a, width, bytes) => {
  const n = a.length / width,
    out = new Uint8Array(a.length * bytes),
    top = bytes === 2 ? 65535 : 255;
  for (let c = 0, at = 0; c < width; c++, at += n * bytes)
    for (let i = 0, was = 0; i < n; i++) {
      const v = a[i * width + c] & top,
        d = (v - was) & top;
      was = v;
      out[at + i] = d & 255;
      if (bytes === 2) out[at + n + i] = d >> 8;
    }
  return out;
};
// corners of triangles: how far back from the newest point, nought for a new one
const back = t => {
  const o = new Uint16Array(t.length);
  let top = 0;
  for (let i = 0; i < t.length; i++) {
    o[i] = top - t[i];
    if (t[i] === top) top++;
  }
  const out = new Uint8Array(o.length * 2);
  for (let i = 0; i < o.length; i++) (out[i] = o[i] & 255), (out[o.length + i] = o[i] >> 8);
  return out;
};
const flip = S => ({ p: S.p.map((v, i) => (i % 3 ? v : -v)), t: S.t.map((_, i) => S.t[i - (i % 3) + [0, 2, 1][i % 3]]) }),
  joinAll = list => {
    const P = [],
      T = [];
    for (const S of list) {
      const at = P.length / 3;
      for (const v of S.p) P.push(v);
      for (const v of S.t) T.push(v + at);
    }
    return { P: Float32Array.from(P), T: Uint32Array.from(T) };
  };
// normals packed into two numbers (octahedron)
const oct = (x, y, z) => {
  const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let a = x / s,
    b = y / s;
  if (z < 0) [a, b] = [(1 - Math.abs(b)) * (a < 0 ? -1 : 1), (1 - Math.abs(a)) * (b < 0 ? -1 : 1)];
  return [Math.round(a * 32767), Math.round(b * 32767)];
};

export async function build(name) {
  const t0 = performance.now(),
    model = (await import(`./car-${name}.mjs`)).default,
    blob = [],
    meta = { name, lods: [], wheel: [], ...model.info };
  let off = 0;
  const put = a => {
    const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength),
      at = off;
    blob.push(b);
    off += b.length;
    const pad = -off & 3;
    if (pad) blob.push(Buffer.alloc(pad)), (off += pad);
    return at;
  };
  const made = [0, 1].map(lod => {
    const M = new Maker(lod),
      W = new Maker(lod);
    model.make(M);
    model.wheel(W);
    const f = o => Object.fromEntries(Object.entries(o.sets).map(([k, s]) => [k, weld(s)]));
    return { body: f(M), wheel: f(W) };
  });
  const t1 = performance.now();
  // everything solid, for shade and for contact
  const PLATE = MATS.indexOf('plate'), // hangs free in front of the paint: its shade would be smeared over the points around it
    full = (o, glass) => {
      const L = [];
      for (const [k, all] of Object.entries(o.body)) {
        if (k.endsWith('Glass') && !glass) continue;
        const s = { p: all.p, t: all.t.filter((_, i) => all.k[all.t[i - (i % 3)] * 4] !== PLATE) };
        L.push(s);
        if (k.startsWith('half')) L.push(flip(s));
      }
      return L;
    };
  const wheels = model.info.axles.flatMap(a =>
      [1, -1].map(s => {
        const w = Object.values(made[0].wheel)[0];
        return { p: w.p.map((v, i) => (i % 3 === 0 ? s * (v + a.x) : i % 3 === 1 ? v + a.r : v * s + a.z)), t: w.t };
      }),
    ),
    solid = joinAll([...full(made[0]), ...wheels]),
    hard = joinAll([...full(made[0], true), ...wheels]), // light comes in through the windows, an elk does not
    ray = bvh(solid.P, solid.T),
    wAll = joinAll([Object.values(made[0].wheel)[0]]),
    wray = bvh(wAll.P, wAll.T);
  if (GRID) return regrid(name, field(hard, model.info));
  const shade = (s, r, glass) => {
    for (let i = 0; i < s.p.length / 3; i++) s.k[i * 4 + 1] = glass ? 255 : Math.round(255 * r(s.p.slice(i * 3, i * 3 + 3), s.n.slice(i * 3, i * 3 + 3)));
  };
  // shared scale: one step is the same length in every direction
  let far = 0;
  for (const v of solid.P) far = Math.max(far, Math.abs(v));
  const enc = (s, scale) => {
    const n = s.p.length / 3,
      q = new Uint16Array(n * 3),
      o = new Int16Array(n * 2);
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < 3; k++) q[i * 3 + k] = Math.max(0, Math.min(65535, Math.round((s.p[i * 3 + k] / scale) * 32767 + 32767)));
      const [a, b] = oct(s.n[i * 3], s.n[i * 3 + 1], s.n[i * 3 + 2]);
      o[i * 2] = a;
      o[i * 2 + 1] = b;
    }
    if (n > 65535) throw Error('too many points');
    return { n, t: s.t.length / 3, p: put(steps(q, 3, 2)), o: put(steps(o, 2, 2)), k: put(steps(Uint8Array.from(s.k), 4, 1)), i: put(back(s.t)) };
  };
  // where every window and lamp glass is, so that a blow finds the one it breaks. Front screens (22) crack in place and stay
  meta.glass = [];
  for (const [k, q] of Object.entries(made[0].body)) {
    if (!k.endsWith('Glass')) continue;
    const by = {};
    for (let i = 0; i < q.p.length / 3; i++) {
      const g = (by[q.k[i * 4 + 2]] ??= [0, 0, 0, 0]);
      for (let j = 0; j < 3; j++) g[j] += q.p[i * 3 + j];
      g[3]++;
    }
    for (const [id, g] of Object.entries(by)) {
      if (id < 16) continue;
      const c = [0, 1, 2].map(j => +(g[j] / g[3]).toFixed(2));
      meta.glass.push([+id, ...c]);
      if (k.startsWith('half')) meta.glass.push([+id + 12, -c[0], c[1], c[2]]);
    }
  }
  meta.scale = Math.ceil(far * 100 + 1) / 100;
  meta.wscale = Math.ceil(model.info.axles[0].r * 100 + 4) / 100;
  for (const m of made) {
    const L = {};
    for (const [k, s] of Object.entries(m.body)) {
      shade(s, (p, n) => sky(ray, p, n, 1.7, DRAFT ? 4 : 1), k.endsWith('Glass'));
      L[k] = enc(s, meta.scale);
    }
    meta.lods.push(L);
    const w = Object.values(m.wheel)[0];
    // a wheel turns: what shades it from outside is left to the page
    shade(
      w,
      (p, n) =>
        sky(
          wray,
          [p[0], p[1] + 9, p[2]].map((v, i) => (i === 1 ? v - 9 : v)),
          n,
          0.5,
          DRAFT ? 4 : 1,
        ),
      false,
    );
    meta.wheel.push(enc(w, meta.wscale));
  }
  const t2 = performance.now();
  // --- how far a place is from the bodywork
  const F = DRAFT ? { head: { h: 0.06, o: [0, 0, 0], n: [1, 1, 1] }, pack: new Uint8Array(1) } : field(hard, model.info);
  // centimetres to the bodywork on a grid, negative inside. Each step along x fits in four bits: distance never changes faster than one moves
  meta.field = { ...F.head, at: put(F.pack) };
  const lines = [
    '// Generated by tools/car-build.mjs from tools/car-' + name + '.mjs. Left half stored, right half mirrored by js/car-model.js.',
    'export const META = ' + JSON.stringify(meta) + ';',
    'export const DATA = "' + gzipSync(Buffer.concat(blob), { level: 9 }).toString('base64') + '";',
    '',
  ];
  fs.writeFileSync(new URL(name + '.js', OUT), lines.join('\n'));
  const tri = (L, g) => Object.entries(L).reduce((s, [k, v]) => s + (k.endsWith('Glass') === g ? v.t * (k.startsWith('half') ? 2 : 1) : 0), 0);
  console.log(
    name,
    'triangles',
    meta.lods.map((L, i) => `lod${i}: body ${tri(L, false)} glass ${tri(L, true)} wheel ${meta.wheel[i].t}`).join(' | '),
    '| KB',
    Math.round(fs.statSync(new URL(name + '.js', OUT)).size / 1000),
    'field',
    F.head.n.join('x'),
    '|',
    [t1 - t0, t2 - t1, performance.now() - t2].map(t => (t / 1000).toFixed(1)).join(' + ') + ' s',
  );
  return meta;
}

function regrid(name, F) {
  const to = new URL(name + '.js', OUT),
    text = fs.readFileSync(to, 'utf8'),
    meta = JSON.parse(text.match(/^export const META = (.*);$/m)[1]),
    raw = gunzipSync(Buffer.from(text.match(/^export const DATA = "(.*)";$/m)[1], 'base64'));
  if (String(meta.field.n) !== String(F.head.n)) throw new Error(name + ': another grid, the whole model has to be made again');
  raw.set(F.pack, meta.field.at);
  Object.assign(meta.field, F.head);
  const line = (what, value) => 'export const ' + what + ' = ' + value + ';';
  fs.writeFileSync(
    to,
    text
      .replace(/^export const META = .*;$/m, () => line('META', JSON.stringify(meta)))
      .replace(/^export const DATA = .*;$/m, () => line('DATA', '"' + gzipSync(raw, { level: 9 }).toString('base64') + '"')),
  );
  console.log(name, 'new contact grid', F.head.n.join('x'), '| KB', Math.round(fs.statSync(to).size / 1000));
}

function field({ P, T }, info) {
  const h = 0.03,
    H = 0.06,
    [hx, hy, z0, z1] = info.solid, // half width, height and ends of what counts as solid
    M = [Math.ceil((hx + 0.45) / H), Math.ceil((hy + 0.35) / H), Math.ceil((z1 - z0 + 1) / H)],
    O = [0, 0, +((z0 + z1) / 2 - ((M[2] - 1) * H) / 2).toFixed(3)],
    lo = [-((M[0] + 1) * H), -h, O[2] - 0.09],
    N = [2 * Math.ceil(-lo[0] / h), Math.ceil(((M[1] + 1) * H) / h) + 1, Math.ceil(((M[2] + 2) * H) / h)],
    id = (i, j, k) => i + N[0] * (j + N[1] * k),
    all = N[0] * N[1] * N[2],
    wall = new Uint8Array(all);
  for (let t = 0; t < T.length; t += 3) {
    const [a, b, c] = [0, 1, 2].map(k => [P[T[t + k] * 3], P[T[t + k] * 3 + 1], P[T[t + k] * 3 + 2]]),
      L = Math.max(
        ...[
          [a, b],
          [b, c],
          [a, c],
        ].map(([p, r]) => Math.hypot(p[0] - r[0], p[1] - r[1], p[2] - r[2])),
      ),
      n = Math.max(1, Math.ceil(L / 0.014));
    for (let u = 0; u <= n; u++)
      for (let v = 0; v <= n - u; v++) {
        const x = [0, 1, 2].map(k => a[k] + ((b[k] - a[k]) * u) / n + ((c[k] - a[k]) * v) / n);
        for (const s of [1, -1]) {
          const i = Math.floor((s * x[0] - lo[0]) / h),
            j = Math.floor((x[1] - lo[1]) / h),
            k = Math.floor((x[2] - lo[2]) / h);
          if (i >= 0 && j >= 0 && k >= 0 && i < N[0] && j < N[1] && k < N[2]) wall[id(i, j, k)] = 1;
        }
      }
  }
  const INF = 1e9,
    edt = on => {
      const f = Float64Array.from(on, x => (x ? 0 : INF)),
        line = (n, o, st) => {
          const g = new Float64Array(n),
            v = new Int32Array(n),
            z = new Float64Array(n + 1);
          for (let q = 0; q < n; q++) g[q] = f[o + q * st];
          let k = 0;
          z[0] = -INF;
          z[1] = INF;
          for (let q = 1; q < n; q++) {
            let s;
            do {
              const r = v[k];
              s = (g[q] + q * q - (g[r] + r * r)) / (2 * q - 2 * r);
            } while (s <= z[k] && --k >= 0);
            k++;
            v[k] = q;
            z[k] = s;
            z[k + 1] = INF;
          }
          k = 0;
          for (let q = 0; q < n; q++) {
            while (z[k + 1] < q) k++;
            f[o + q * st] = (q - v[k]) ** 2 + g[v[k]];
          }
        };
      for (let k = 0; k < N[2]; k++) for (let j = 0; j < N[1]; j++) line(N[0], id(0, j, k), 1);
      for (let k = 0; k < N[2]; k++) for (let i = 0; i < N[0]; i++) line(N[1], id(i, 0, k), N[0]);
      for (let j = 0; j < N[1]; j++) for (let i = 0; i < N[0]; i++) line(N[2], id(i, j, 0), N[0] * N[1]);
      return f;
    };
  // nothing walks underneath: below the bodywork is solid down to the road. Seen from above, what the low parts of the body go round
  // is the car too, even where it has no floor and the first thing over the road is the bonnet or the roof
  const low = new Int16Array(N[0] * N[2]).fill(-1);
  for (let k = 0; k < N[2]; k++)
    for (let i = 0; i < N[0]; i++) {
      let j = 0;
      while (j < N[1] && !wall[id(i, j, k)]) j++;
      if (j < N[1]) low[i + N[0] * k] = j;
    }
  const open = new Uint8Array(N[0] * N[2]),
    walk = [0];
  open[0] = 1;
  while (walk.length) {
    const c = walk.pop(),
      i = c % N[0],
      k = (c / N[0]) | 0;
    for (const [a, b] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const x = i + a,
        z = k + b,
        e = x + N[0] * z;
      if (x < 0 || z < 0 || x >= N[0] || z >= N[2] || open[e] || (low[e] >= 0 && low[e] * h < 0.95)) continue;
      open[e] = 1;
      walk.push(e);
    }
  }
  for (let k = 0; k < N[2]; k++)
    for (let i = 0; i < N[0]; i++) if (!open[i + N[0] * k]) for (let j = 0; j < Math.max(low[i + N[0] * k], 0.45 / h); j++) wall[id(i, j, k)] = 1;
  // outside is what a 14 cm ball can reach from afar, so gaps, wheel arches and windows count as body
  const R = 2.4,
    near = edt(wall),
    out = new Uint8Array(all),
    st = [0];
  out[0] = 1;
  while (st.length) {
    const c = st.pop(),
      i = c % N[0],
      j = ((c / N[0]) | 0) % N[1],
      k = (c / (N[0] * N[1])) | 0;
    for (const [a, b, d] of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, 1],
      [0, 0, -1],
    ]) {
      const x = i + a,
        y = j + b,
        z = k + d;
      if (x < 0 || y < 0 || z < 0 || x >= N[0] || y >= N[1] || z >= N[2]) continue;
      const e = id(x, y, z);
      if (!out[e] && near[e] > R * R) {
        out[e] = 1;
        st.push(e);
      }
    }
  }
  const back = edt(out),
    solid = new Uint8Array(all);
  for (let e = 0; e < all; e++) solid[e] = wall[e] || back[e] > (R + 0.6) ** 2 ? 1 : 0;
  const a = edt(solid),
    b = edt(solid.map(x => 1 - x)),
    D = e => (solid[e] ? -(Math.sqrt(b[e]) - 0.5) * h : (Math.sqrt(a[e]) - 0.5) * h),
    at = (x, y, z) => {
      const f = [x, y, z].map((q, k) => Math.min(N[k] - 1.001, Math.max(0, (q - lo[k]) / h - 0.5))),
        i = f.map(Math.floor),
        w = f.map((q, k) => q - i[k]);
      let s = 0;
      for (let c = 0; c < 8; c++) {
        const e = [c & 1, (c >> 1) & 1, c >> 2];
        s += D(id(i[0] + e[0], i[1] + e[1], i[2] + e[2])) * e.reduce((p, q, k) => p * (q ? w[k] : 1 - w[k]), 1);
      }
      return s;
    },
    cm = new Int8Array(M[0] * M[1] * M[2]);
  for (let k = 0; k < M[2]; k++)
    for (let j = 0; j < M[1]; j++)
      for (let i = 0; i < M[0]; i++)
        cm[i + M[0] * (j + M[1] * k)] = Math.max(-120, Math.min(120, Math.round(at(O[0] + i * H, O[1] + j * H, O[2] + k * H) * 100)));
  // first of every row as it is, then steps of -8..7
  const row = 1 + Math.ceil((M[0] - 1) / 2),
    pack = new Uint8Array(row * M[1] * M[2]);
  let lost = 0;
  for (let r = 0; r < M[1] * M[2]; r++) {
    let v = cm[r * M[0]];
    pack[r * row] = v & 255;
    for (let i = 1; i < M[0]; i++) {
      const d = Math.max(-8, Math.min(7, cm[r * M[0] + i] - v));
      v += d;
      lost = Math.max(lost, Math.abs(cm[r * M[0] + i] - v));
      pack[r * row + 1 + ((i - 1) >> 1)] |= (d + 8) << ((i - 1) & 1 ? 4 : 0);
    }
  }
  if (lost > 1) console.log('field: packing lost', lost, 'cm');
  return { head: { h: H, o: O, n: M }, pack, cm };
}
if (process.argv[1].endsWith('car-build.mjs')) for (const n of process.argv.slice(2)) await build(n);
