// node graze_form.mjs <mesh from reshape.mjs> <out .js> <deer|bison>
// Deer and bison are sculpted round the elk's skeleton. Here they get their own proportions: length of trunk, legs and their joints,
// girth of legs and neck, size and shape of the head. All animals of a species share triangles, weights and texture; each kind
// (doe and buck, bison bull and cow) has its own points, normals and joints.
import fs from 'fs';
import { pathToFileURL } from 'url';
const [, , IN, OUT, WHO] = process.argv,
  { META, DATA } = await import(pathToFileURL(IN).href),
  { KINDS, TILT = -32 } = await import(new URL(`./${WHO}_form.mjs`, import.meta.url).href); // TILT: slope of the face as it was sculpted
const raw = Buffer.from(DATA, 'base64'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
  ss = (a, b, x) => ((x = lin(a, b, x)), x * x * (3 - 2 * x)),
  mix = (a, b, t) => a + (b - a) * t;
// smooth interpolation in a table [[x, y], ...] that never overshoots
function curve(T) {
  const n = T.length,
    h = [],
    d = [],
    m = Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) (h[i] = T[i + 1][0] - T[i][0]), (d[i] = (T[i + 1][1] - T[i][1]) / h[i]);
  for (let i = 1; i < n - 1; i++)
    if (d[i - 1] * d[i] > 0) {
      const a = 2 * h[i] + h[i - 1],
        b = h[i] + 2 * h[i - 1];
      m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
    }
  m[0] = d[0];
  m[n - 1] = d[n - 2];
  return x => {
    if (x <= T[0][0]) return T[0][1] + (x - T[0][0]) * d[0];
    if (x >= T[n - 1][0]) return T[n - 1][1] + (x - T[n - 1][0]) * d[n - 2];
    let i = 0;
    while (x > T[i + 1][0]) i++;
    const t = (x - T[i][0]) / h[i],
      u = t * t,
      v = u * t;
    return (2 * v - 3 * u + 1) * T[i][1] + (v - 2 * u + t) * h[i] * m[i] + (3 * u - 2 * v) * T[i + 1][1] + (v - u) * h[i] * m[i + 1];
  };
}
const J = META.joints,
  id = n => J.findIndex(j => j[0] === n),
  all = re => new Set(J.flatMap((j, i) => (re.test(j[0]) ? [i] : []))),
  low = all(/^(rad|mcar|fpas|fhoof|tib|mtar|hpas|hhoof|elb|knee|ffet|sti|hock|hfet)[LR]$/),
  mid = all(/^(hum|fem|tri)[LR]$/),
  headS = all(/^(head|jaw|ear|lid|tongue|lip|nos|eye)/),
  tail = all(/^tail/),
  at = n => J[id(n)].slice(2),
  legOf = i => (low.has(i) ? 1 : mid.has(i) ? 0.55 : 0);
// ---- the head in its own frame: u along the face, v out of the forehead, both from the poll (elk_sdf.py). reshape.mjs has moved it as a whole
const D = Math.PI / 180,
  hd = [Math.cos(TILT * D), Math.sin(TILT * D)],
  HEAD = at('head'),
  POLL = [HEAD[1] + (1.585 - 1.575), HEAD[2] + (1.1 - 1.085)], // y, z
  JH = [0.075, -0.055],
  CLOSE = ((14 + 3.2) * Math.PI) / 180,
  LIP = curve([
    [0.05, -0.05],
    [0.3, -0.047],
    [0.355, -0.0475],
    [0.385, -0.05],
    [0.42, -0.0505],
    [0.455, -0.048],
    [0.485, -0.043],
    [0.51, -0.0385],
  ]),
  turn = (u, v, a) => {
    const du = u - JH[0],
      dv = v - JH[1],
      c = Math.cos(a),
      s = Math.sin(a);
    return [JH[0] + c * du + s * dv, JH[1] - s * du + c * dv];
  },
  EYE = [0.0775, 0.141, 0.025];
// the bones of the legs from top to bottom: where the middle of a limb runs
const bones = { f: ['hum', 'rad', 'mcar', 'fpas', 'fhoof'], h: ['fem', 'tib', 'mtar', 'hpas', 'hhoof'] },
  line = Object.fromEntries(Object.entries(bones).map(([k, l]) => [k, l.map(n => at(n + 'L'))]));
function middle(k, y) {
  const l = line[k];
  let i = 0;
  while (i < l.length - 2 && y < l[i + 1][1]) i++;
  const t = lin(l[i][1], l[i + 1][1], y);
  return [mix(l[i][0], l[i + 1][0], t), mix(l[i][2], l[i + 1][2], t)];
}
const NECK = [at('neck1'), at('head')];

function former(K) {
  const T = Object.fromEntries(
      [
        'girth',
        'sleeve',
        'fore',
        'hind',
        'trunk',
        'belly',
        'chest',
        'step',
        'long',
        'wide',
        'neckup',
        'neckdown',
        'neckwide',
        'above',
        'below',
        'jowl',
        'face',
      ].map(k => [k, K[k] && curve(K[k])]),
    ),
    // trunk, legs and neck. leg: how much of a limb this point is
    body = (x, y, z, leg) => {
      const s = Math.sign(x) || 1,
        k = z > -0.08 ? 'f' : 'h';
      let ax = Math.abs(x);
      if (leg) {
        const [cx, cz] = middle(k, y),
          g = mix(1, T.girth(y) * (T.sleeve && k === 'f' ? T.sleeve(y) : 1), leg);
        ax = cx + (ax - cx) * g;
        z = cz + (z - cz) * g;
      }
      // the neck grows round its own axis
      const dy = NECK[1][1] - NECK[0][1],
        dz = NECK[1][2] - NECK[0][2],
        l = Math.hypot(dy, dz),
        n = ((y - NECK[0][1]) * dy + (z - NECK[0][2]) * dz) / l / l,
        e = (-(y - NECK[0][1]) * -dz + (z - NECK[0][2]) * -dy) / l, // over 0: above the axis
        f = 1 - leg;
      if (T.neckup && n > -0.6) {
        const g = e > 0 ? (T.neckup(n) - 1) * f : (T.neckdown(n) - 1) * f,
          o = e * g;
        y += (o * dz) / l;
        z -= (o * dy) / l;
        ax *= 1 + (T.neckwide(n) - 1) * f;
      }
      const b = ss(0.12, -0.24, z),
        u = K.trunk ? mix(T.trunk(z) - 1, 0, leg) * Math.max(0, y - K.pivot) : 0;
      ax *= T.wide(z);
      // underline and brisket, drawn in where the trunk hangs free of the legs
      const low = T.belly ? T.belly(z) * ss(1.06, 0.78, y) * f : 0,
        front = T.chest ? T.chest(y) * ss(0.5, 0.74, z) * f : 0;
      const y0 = y,
        yy = mix(T.fore(y), T.hind(y), b) + u + low;
      return [s * ax, yy, T.long(z) - front + (T.step ? T.step(y0) * b * leg : 0)];
    },
    H = [0, 1, 2].map(a => body(...HEAD, 0)[a] + (K.lift?.[a] || 0)),
    // shape of the closed mouth's halves, straight above and below the line between the lips
    shut = (u, v) => {
      const l = LIP(u);
      return [JH[0] + T.face(Math.hypot(u - JH[0], 0)) * Math.sign(u - JH[0]), l + (v - l) * (v > l ? T.above(u) : T.below(u))];
    },
    flat = (x, u, v) => {
      const r = Math.hypot(u - JH[0], v - JH[1]),
        a = Math.atan2(v - JH[1], u - JH[0]),
        t = lin(0, 1, (Math.atan2(LIP(r + JH[0]) - JH[1], r) - a) / CLOSE) * ss(0.02, 0.1, r) * (u > JH[0] - 0.02 ? 1 : 0),
        up = shut(u, v),
        dn = t > 0 ? turn(...shut(...turn(u, v, -CLOSE)), CLOSE) : up,
        U = mix(up[0], dn[0], t),
        V = mix(up[1], dn[1], t);
      return [x * T.jowl(u), U, V].map(q => q * K.head);
    },
    eye = flat(...EYE),
    head = (x, y, z) => {
      const dz = z - POLL[1],
        dy = y - POLL[0],
        u = dz * hd[0] + dy * hd[1],
        v = -dz * hd[1] + dy * hd[0],
        s = Math.sign(x) || 1;
      let q = flat(Math.abs(x), u, v);
      // the eye keeps its shape and takes a size of its own
      const r = Math.hypot(Math.abs(x) - EYE[0], u - EYE[1], v - EYE[2]),
        w = 1 - ss(0.03, 0.066, r);
      if (w) q = q.map((c, a) => mix(c, eye[a] + ([Math.abs(x), u, v][a] - EYE[a]) * K.eye, w));
      return [s * q[0], H[1] + (POLL[0] - HEAD[1]) * K.head + q[1] * hd[1] + q[2] * hd[0], H[2] + (POLL[1] - HEAD[2]) * K.head + q[1] * hd[0] - q[2] * hd[1]];
    };
  return { body, head, H };
}
// ---- An animal that was sculpted with its head low (pose: slope of neck and face in that picture) is turned back to the elk's rest pose, neck 37
// degrees up and face 32 down. When the rig then lowers the head to the sculpted pose, it gets exactly the sculpted shape: the same shares per joint
// as in elk-anim.js, and the skinning undone point by point.
const TURNS = ['neck1', 'neck2', 'neck3', 'head'],
  owner = J.map((_, i) => {
    while (i > 0 && !TURNS.includes(J[i][0])) i = J[i][1];
    return i > 0 ? TURNS.indexOf(J[i][0]) : -1;
  });
if (typeof J[id('head')][1] !== 'number') throw Error('joints name their parent by number');
function unpose({ neck, head }, joints) {
  const nk = neck - 37,
    cum = nk < 0 ? [0.52, 0.82, 1] : [0.42, 0.74, 1],
    ang = [...[5, 1, -4.5].map((a, i) => -(nk * cum[i] + a) * D), -(head + 32) * D],
    // turning about the axis across the body
    rot = (a, [x, y, z]) => [x, Math.cos(a) * y - Math.sin(a) * z, Math.sin(a) * y + Math.cos(a) * z],
    P = TURNS.map(n => joints[id(n)].slice(2)),
    R = [P[0]];
  for (let i = 1; i < 4; i++) {
    const o = rot(
      -ang[i - 1],
      P[i].map((v, a) => v - P[i - 1][a]),
    );
    R.push(R[i - 1].map((v, a) => v + o[a]));
  }
  // weights of the four turning joints -> the blended matrix [c, s, y, z] and back
  const blend = w => {
    let c = 0,
      s = 0,
      y = 0,
      z = 0,
      rest = 1;
    for (let i = 0; i < 4; i++) {
      if (!w[i]) continue;
      const q = rot(ang[i], R[i]);
      c += w[i] * Math.cos(ang[i]);
      s += w[i] * Math.sin(ang[i]);
      y += w[i] * (P[i][1] - q[1]);
      z += w[i] * (P[i][2] - q[2]);
      rest -= w[i];
    }
    return [c + rest, s, y, z];
  };
  return {
    point: (w, [x, py, pz]) => {
      const [c, s, y, z] = blend(w),
        a = py - y,
        b = pz - z,
        l = c * c + s * s;
      return [x, (c * a + s * b) / l, (c * b - s * a) / l];
    },
    along: (w, [x, y, z]) => {
      const [c, s] = blend(w),
        l = Math.hypot(c, s);
      return [x, (c * y + s * z) / l, (c * z - s * y) / l];
    },
  };
}
const one = j => [0, 1, 2, 3].map(i => +(owner[j] === i));
const out = [];
let off = 0;
const put = a => {
  while (off % 4) out.push(Buffer.alloc(1)), off++;
  const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength),
    o = off;
  out.push(b);
  off += b.length;
  return o;
};
const cp = (o, n, T) => put(new T(ab.slice(o, o + n * T.BYTES_PER_ELEMENT))),
  shared = Object.fromEntries(
    META.parts.map(p => [
      p.name,
      {
        name: p.name,
        n: p.n,
        t: p.t,
        uv: cp(p.uv, p.n * 2, Uint16Array),
        c: cp(p.c, p.n * 4, Uint8Array),
        f: cp(p.f, p.n * 4, Uint8Array),
        k: cp(p.k, p.n * 4, Uint8Array),
        w: cp(p.w, p.n * 4, Uint8Array),
        i: cp(p.i, p.t * 3, Uint16Array),
        // thinned out, the two sides of an ear would cut through each other: from close by it keeps every triangle
        ...(p.lod && { lod: p.lod.map((l, i) => ((l = p.name === 'ears' && !i ? p : l), { t: l.t, i: cp(l.i, l.t * 3, Uint16Array) })) }),
        ...(p.shell && { shell: p.shell.map(l => ({ t: l.t, i: cp(l.i, l.t * 3, Uint16Array) })) }),
      },
    ]),
  );
const H3 = (x, u, v) => [x, POLL[0] + u * hd[1] + v * hd[0], POLL[1] + u * hd[0] - v * hd[1]];
const kinds = {};
for (const [name, K] of Object.entries(KINDS)) {
  const F = former(K),
    lo = [9, 9, 9],
    hi = [-9, -9, -9],
    joints = J.map((j, i) => (i ? [j[0], j[1], ...(headS.has(i) ? F.head(...j.slice(2)) : F.body(...j.slice(2), legOf(i)))] : j)),
    back = K.pose && unpose(K.pose, joints),
    made = [];
  for (const p of META.parts) {
    if (K.without?.includes(p.name)) continue;
    const q = new Uint16Array(ab, p.p, p.n * 3),
      nr = new Int8Array(ab, p.nr, p.n * 4),
      k = new Uint8Array(ab, p.k, p.n * 4),
      w = new Uint8Array(ab, p.w, p.n * 4),
      fd = new Int8Array(ab, p.f, p.n * 4),
      P = new Float32Array(p.n * 3),
      N = new Int8Array(p.n * 4),
      FU = back && new Int8Array(p.n * 4);
    for (let i = 0; i < p.n; i++) {
      const o = [0, 1, 2].map(a => META.lo[a] + (q[i * 3 + a] / 65535) * (META.hi[a] - META.lo[a])),
        n = [0, 1, 2].map(a => nr[i * 4 + a] / 127);
      let leg = 0,
        h = 0,
        t = 0;
      for (let j = 0; j < 4; j++) {
        const s = w[i * 4 + j] / 255,
          b = k[i * 4 + j];
        leg += s * legOf(b);
        if (headS.has(b)) h += s;
        if (tail.has(b)) t += s;
      }
      let f;
      if (p.name === 'ears' || p.name === 'antlers') {
        // grown on: they keep their shape and only follow the place they stand on
        const S = o[0] > 0 ? 'L' : 'R',
          from = p.name === 'ears' ? at('ear' + S) : H3(...(o[0] > 0 ? K.horn : [-K.horn[0], K.horn[1], K.horn[2]])),
          to = F.head(...from),
          g = p.name === 'ears' ? K.ear : K.horns;
        f = (x, y, z) => [to[0] + (x - from[0]) * g, to[1] + (y - from[1]) * g, to[2] + (z - from[2]) * g];
      } else
        f = (x, y, z) => {
          const a = h < 1 ? F.body(x, y, z, leg) : null,
            b = h > 0 ? F.head(x, y, z) : a;
          const r = a ? a.map((c, e) => mix(c, b[e], h)) : b;
          if (K.shape && h < 1) K.shape(r, { x, y, z, leg, head: h, tail: t, n });
          return r;
        };
      const c = f(...o),
        e = 0.002,
        D = [0, 1, 2].map(a => {
          const r = o.slice();
          r[a] += e;
          return f(...r).map((v, b) => (v - c[b]) / e);
        }),
        cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
        A = [cr(D[1], D[2]), cr(D[2], D[0]), cr(D[0], D[1])],
        m = [0, 1, 2].map(a => A[0][a] * n[0] + A[1][a] * n[1] + A[2][a] * n[2]),
        l = Math.hypot(...m) || 1;
      let at_ = c,
        no = m.map(v => v / l);
      if (back) {
        const W4 = [0, 0, 0, 0];
        for (let j = 0; j < 4; j++) if (owner[k[i * 4 + j]] >= 0) W4[owner[k[i * 4 + j]]] += w[i * 4 + j] / 255;
        at_ = back.point(W4, c);
        no = back.along(W4, no);
        const d = back.along(
          W4,
          [0, 1, 2].map(a => fd[i * 4 + a] / 127),
        );
        for (let a = 0; a < 3; a++) FU[i * 4 + a] = Math.round(d[a] * 127);
        FU[i * 4 + 3] = fd[i * 4 + 3];
      }
      for (let a = 0; a < 3; a++) {
        P[i * 3 + a] = at_[a];
        N[i * 4 + a] = Math.round(no[a] * 127);
        lo[a] = Math.min(lo[a], at_[a]);
        hi[a] = Math.max(hi[a], at_[a]);
      }
      N[i * 4 + 3] = nr[i * 4 + 3];
    }
    made.push([p, P, N, FU]);
  }
  const bend = (j, q) => {
    const r = headS.has(j) ? F.head(...q) : F.body(...q, legOf(j));
    return (back ? back.point(one(j), r) : r).map(x => +x.toFixed(3));
  };
  const show = n =>
    joints[id(n)]
      .slice(2)
      .map(x => x.toFixed(3))
      .join(' '); // as sculpted
  kinds[name] = {
    joints: joints.map((j, i) => [j[0], j[1], ...(back && i ? back.point(one(i), j.slice(2)) : j.slice(2)).map(x => +x.toFixed(5))]),
    jawOpen: META.jawOpen,
    half: META.half,
    lo,
    hi,
    parts: made.map(([p, P, N, FU]) => ({
      ...shared[p.name],
      ...(FU && { f: put(FU) }),
      p: put(Uint16Array.from(P, (x, i) => Math.round(((x - lo[i % 3]) / (hi[i % 3] - lo[i % 3])) * 65535))),
      nr: put(N),
    })),
    probes: META.probes.filter((_, i) => i < 112 || !K.without?.includes('antlers')).map(([j, ...q]) => [j, ...bend(j, q)]),
    keel: META.keel.map(([j, ...q]) => [j, ...bend(j, q)]),
    ...(K.style && { style: K.style }),
  };
  console.log(
    name,
    'size',
    hi.map((x, a) => (x - lo[a]).toFixed(2)).join(' x '),
    '| hips',
    show('hips'),
    '| knee',
    show('mcarL'),
    '| elbow',
    show('radL'),
    '| hock',
    show('mtarL'),
    '| stifle',
    show('tibL'),
    '| neck',
    show('neck1'),
    '| head',
    show('head'),
  );
}
const J5 = x => JSON.stringify(x, (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v));
fs.writeFileSync(
  OUT,
  `// Generated by tools/graze_build.py, reshape.mjs and graze_form.mjs: quantised ${WHO} meshes, one set of points for each kind.\nexport const META = ${J5(kinds)};\nexport const DATA =\n  '${Buffer.concat(out).toString('base64')}';\n`,
);
console.log((fs.statSync(OUT).size / 1e6).toFixed(2), 'MB');
