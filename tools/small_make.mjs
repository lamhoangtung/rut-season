// node small_make.mjs <out .js> <meshoptimizer dir> [names]
// Hare, ground squirrel and grouse, sculpted in plain numbers: cones and ellipsoids that melt into each other, one bone each. The skin is
// taken off with surface nets, thinned out, and every point gets its bones, colour, shade, and the way its hair lies.
// Metres, nose along +z, left side at +x. Shapes and colours after public domain photographs of the US National Park Service.
import fs from 'fs';
import { pathToFileURL } from 'url';
const [, , OUT, MO, ONLY] = process.argv,
  { MeshoptSimplifier: MS } = await import(pathToFileURL(MO + '/meshopt_simplifier.module.js').href);
await MS.ready;
const lin = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a))),
  ss = (a, b, x) => ((x = lin(a, b, x)), x * x * (3 - 2 * x)),
  mix = (a, b, t) => a + (b - a) * t,
  add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k],
  sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = a => {
    const l = Math.hypot(...a) || 1;
    return a.map(v => v / l);
  },
  flip = p => [-p[0], p[1], p[2]],
  C = (a, b, w) => a.map((v, i) => mix(v, b[i], w));
const hash = (x, y, z) => {
  const s = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return s - Math.floor(s);
};
function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), S = t => t * t * (3 - 2 * t), a = S(x - i), b = S(y - j), c = S(z - k); // prettier-ignore
  const L = (d, e) => mix(hash(i, j + d, k + e), hash(i + 1, j + d, k + e), a);
  return mix(mix(L(0, 0), L(1, 0), b), mix(L(0, 1), L(1, 1), b), c);
}

// ---- shapes. cone: two balls and what lies between; flat: pressed together along n. egg: three half axes, nose down by pitch degrees
function cone(bone, a, b, ra, rb, o = {}) {
  const d = sub(b, a),
    l2 = dot(d, d);
  return {
    bone,
    k: 0.012,
    ...o,
    f(p) {
      const q = sub(p, a),
        t = lin(0, 1, dot(q, d) / l2),
        r = sub(q, d.map(v => v * t));
      let m = Math.hypot(...r);
      if (o.flat) {
        const s = dot(r, o.n);
        m = Math.hypot(Math.sqrt(Math.max(0, m * m - s * s)), s * o.flat);
      }
      return (m - mix(ra, rb, t)) / (o.flat ? 1 + (o.flat - 1) * 0.5 : 1);
    },
  };
}
function egg(bone, c, r, pitch = 0, o = {}) {
  const s = Math.sin((pitch * Math.PI) / 180),
    k = Math.cos((pitch * Math.PI) / 180),
    m = Math.min(...r);
  return {
    bone,
    k: 0.014,
    ...o,
    f(p) {
      const [x, y, z] = sub(p, c),
        q = [x / r[0], (y * k + z * s) / r[1], (z * k - y * s) / r[2]],
        l = Math.hypot(...q),
        g = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2]) || 1;
      return l < 1e-6 ? -m : (l * (l - 1)) / g;
    },
  };
}
// an ear: a leaf from a to b, hollow towards n
function leaf(bone, a, b, wide, thick, n, o = {}) {
  const d = sub(b, a),
    len = Math.hypot(...d),
    u = unit(d),
    w = unit(cross(u, n)),
    m = unit(cross(w, u));
  return {
    bone,
    k: 0.006,
    ear: { a, u, len, m },
    ...o,
    f(p) {
      const q = sub(p, a),
        t = dot(q, u) / len,
        x = dot(q, w),
        half = wide * Math.sqrt(Math.max(0.02, Math.sin(Math.PI * Math.min(0.97, Math.max(0.1, 0.16 + 0.84 * t))))),
        y = dot(q, m) - (o.cup ?? 0.35) * (x * x) / wide,
        e = Math.max(Math.abs(x) - half, (Math.abs(t - 0.5) - 0.5) * len);
      return Math.hypot(Math.max(0, e + thick), Math.max(0, Math.abs(y) - thick * 0.2)) - thick + Math.min(0, Math.max(e + thick, Math.abs(y) - thick * 0.2));
    },
  };
}
// shapes melt into each other
const melt = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const field = L => p => {
  let d = 1e3;
  for (const s of L) {
    const e = s.f(p);
    d = d > 900 ? e : melt(d, e, s.k);
  }
  return d;
};
const both = f => [f('L', p => p), f('R', flip)];

// ================================================================ the animals
const KINDS = {
  hare: {
    voxel: 0.0034,
    tris: [3600, 900],
    bones: [
      ['hips', null, 0, 0.135, -0.075],
      ['spine', 'hips', 0, 0.148, 0.005],
      ['chest', 'spine', 0, 0.132, 0.085],
      ['neck', 'chest', 0, 0.15, 0.125],
      ['head', 'neck', 0, 0.188, 0.158],
      ['tail', 'hips', 0, 0.14, -0.15],
      ...both((s, m) => ['ear' + s, 'head', ...m([0.013, 0.212, 0.15])]),
      ...both((s, m) => ['armA' + s, 'chest', ...m([0.03, 0.108, 0.095])]),
      ...both((s, m) => ['armB' + s, 'armA' + s, ...m([0.034, 0.066, 0.07])]),
      ...both((s, m) => ['armC' + s, 'armB' + s, ...m([0.031, 0.018, 0.094])]),
      ...both((s, m) => ['legA' + s, 'hips', ...m([0.034, 0.122, -0.07])]),
      ...both((s, m) => ['legB' + s, 'legA' + s, ...m([0.054, 0.074, -0.012])]),
      ...both((s, m) => ['legC' + s, 'legB' + s, ...m([0.048, 0.03, -0.112])]),
    ],
    toes: { arm: [0.031, 0.004, 0.128], leg: [0.05, 0.004, 0.01] },
    eye: [0.0278, 0.199, 0.182, 0.0074],
    shapes: [
      egg('hips', [0, 0.131, -0.06], [0.064, 0.077, 0.09], 0, { k: 0.02 }),
      egg('spine', [0, 0.13, 0.015], [0.058, 0.07, 0.085], 0, { k: 0.034 }),
      egg('chest', [0, 0.122, 0.083], [0.05, 0.059, 0.056], 0, { k: 0.026 }),
      cone('neck', [0, 0.142, 0.095], [0, 0.182, 0.146], 0.047, 0.034, { k: 0.028 }),
      egg('head', [0, 0.194, 0.17], [0.0275, 0.0305, 0.039], 24, { k: 0.014 }),
      egg('head', [0, 0.1815, 0.202], [0.0185, 0.0185, 0.0245], 24, { k: 0.014 }),
      egg('head', [0, 0.172, 0.2], [0.013, 0.012, 0.018], 15, { k: 0.008 }),
      ...both((s, m) => egg('head', m([0.015, 0.179, 0.18]), [0.0145, 0.019, 0.022], 20, { k: 0.012 })),
      egg('tail', [0, 0.145, -0.158], [0.019, 0.025, 0.018], 0, { k: 0.008 }),
      ...both((s, m) => leaf('ear' + s, m([0.013, 0.206, 0.152]), m([0.034, 0.302, 0.118]), 0.0165, 0.0036, unit(m([0.45, 0.25, 0.85])))),
      ...both((s, m) => cone('armA' + s, m([0.03, 0.11, 0.098]), m([0.034, 0.066, 0.07]), 0.024, 0.014, { k: 0.014 })),
      ...both((s, m) => cone('armB' + s, m([0.034, 0.066, 0.07]), m([0.031, 0.018, 0.094]), 0.0135, 0.0105, { k: 0.01 })),
      ...both((s, m) => cone('armC' + s, m([0.031, 0.0135, 0.097]), m([0.031, 0.0125, 0.12]), 0.0118, 0.0118, { k: 0.01 })),
      ...both((s, m) => egg('legA' + s, m([0.048, 0.095, -0.052]), [0.028, 0.056, 0.058], -12, { k: 0.02 })),
      ...both((s, m) => cone('legB' + s, m([0.053, 0.072, -0.016]), m([0.048, 0.034, -0.106]), 0.024, 0.0135, { k: 0.018 })),
      ...both((s, m) => cone('legC' + s, m([0.048, 0.0185, -0.11]), m([0.049, 0.0165, -0.045]), 0.0125, 0.0135, { k: 0.014 })),
      ...both((s, m) => egg('legC' + s, m([0.05, 0.0145, -0.018]), [0.0165, 0.0135, 0.03], 3, { k: 0.016 })),
    ],
    // brown above, ticked with black and grey; white feet, belly and rims of the ears, as in October when the winter coat begins from below
    paint(p, n, w, ear) {
      const [x, y, z] = p,
        a = noise(p[0] * 90, p[1] * 90, p[2] * 90) - 0.5,
        b = noise(p[0] * 26 + 5, p[1] * 26, p[2] * 26) - 0.5;
      let c = C([112, 95, 78], [80, 67, 56], ss(0.15, 0.19, y + b * 0.03) * ss(0.1, 0.05, z));
      c = C(c, [136, 120, 102], ss(-0.02, 0.35, -n[1]) * 0.6 + 0.5 * Math.max(0, b));
      c = C(c, [58, 50, 44], 0.9 * Math.max(0, -b) * ss(0.1, 0.16, y));
      c = C(c, [206, 199, 188], ss(0.35, 0.85, -n[1] + b * 0.4) * ss(0.115, 0.09, y));
      if (w.head || w.neck) {
        c = C(c, [122, 98, 76], 0.5 * (w.head || 0));
        const eye = Math.hypot(Math.abs(x) - 0.026, y - 0.198, z - 0.183);
        c = C(c, [196, 178, 152], ss(0.02, 0.011, eye) * 0.75);
        c = C(c, [186, 176, 162], ss(0.176, 0.166, y) * ss(0.15, 0.18, z));
        c = C(c, [70, 52, 46], ss(0.2235, 0.227, z) * ss(0.006, 0.003, Math.abs(x)) * ss(0.172, 0.178, y));
      }
      c = C(c, [186, 176, 162], ss(0.045, 0.02, y + b * 0.045) * 0.8);
      if (w.tail) c = C(c, [220, 216, 208], w.tail * ss(0.15, 0.135, y));
      if (ear) {
        const inner = ear.side > 0.1;
        c = inner ? C([146, 116, 100], [170, 154, 138], ss(0.2, 0.9, ear.t)) : C([106, 90, 74], [94, 78, 64], ear.t);
        c = C(c, [30, 25, 24], ss(0.84, 0.93, ear.t));
      }
      return c.map(v => v * (1 + 0.28 * a));
    },
    hair: (p, w, ear) => (ear ? 0.0016 : mix(0.0105, 0.0045, Math.min(1, ss(0.06, 0.03, p[1]) + 0.65 * (w.head || 0)))) + 0.01 * (w.tail || 0),
  },
  squirrel: {
    voxel: 0.0019,
    tris: [2800, 700],
    bones: [
      ['hips', null, 0, 0.05, -0.045],
      ['spine', 'hips', 0, 0.055, -0.005],
      ['chest', 'spine', 0, 0.049, 0.036],
      ['neck', 'chest', 0, 0.057, 0.055],
      ['head', 'neck', 0, 0.069, 0.071],
      ['tail', 'hips', 0, 0.045, -0.082],
      ['tail2', 'tail', 0, 0.04, -0.125],
      ...both((s, m) => ['ear' + s, 'head', ...m([0.0105, 0.082, 0.07])]),
      ...both((s, m) => ['armA' + s, 'chest', ...m([0.016, 0.042, 0.042])]),
      ...both((s, m) => ['armB' + s, 'armA' + s, ...m([0.02, 0.026, 0.031])]),
      ...both((s, m) => ['armC' + s, 'armB' + s, ...m([0.0185, 0.008, 0.041])]),
      ...both((s, m) => ['legA' + s, 'hips', ...m([0.018, 0.046, -0.044])]),
      ...both((s, m) => ['legB' + s, 'legA' + s, ...m([0.028, 0.026, -0.022])]),
      ...both((s, m) => ['legC' + s, 'legB' + s, ...m([0.024, 0.01, -0.06])]),
    ],
    toes: { arm: [0.0185, 0.002, 0.056], leg: [0.025, 0.002, -0.022] },
    eye: [0.0142, 0.0738, 0.0838, 0.0039],
    shapes: [
      egg('hips', [0, 0.046, -0.04], [0.033, 0.035, 0.044], 0, { k: 0.012 }),
      egg('spine', [0, 0.045, 0], [0.031, 0.031, 0.044], 0, { k: 0.016 }),
      egg('chest', [0, 0.045, 0.034], [0.026, 0.028, 0.03], 0, { k: 0.014 }),
      cone('neck', [0, 0.051, 0.042], [0, 0.065, 0.066], 0.0235, 0.0175, { k: 0.013 }),
      egg('head', [0, 0.0695, 0.0765], [0.0158, 0.0158, 0.021], 20, { k: 0.008 }),
      egg('head', [0, 0.0635, 0.0935], [0.0092, 0.0088, 0.0125], 24, { k: 0.008 }),
      ...both((s, m) => egg('head', m([0.0085, 0.0615, 0.079]), [0.0088, 0.0092, 0.0125], 18, { k: 0.007 })),
      cone('tail', [0, 0.045, -0.078], [0, 0.041, -0.125], 0.0095, 0.0115, { k: 0.01 }),
      cone('tail2', [0, 0.041, -0.125], [0, 0.036, -0.158], 0.0115, 0.0065, { k: 0.01 }),
      ...both((s, m) => leaf('ear' + s, m([0.0105, 0.079, 0.0705]), m([0.0145, 0.0925, 0.0675]), 0.0055, 0.0018, unit(m([0.55, 0.15, 0.8])), { k: 0.003 })),
      ...both((s, m) => cone('armA' + s, m([0.016, 0.042, 0.042]), m([0.02, 0.026, 0.031]), 0.0115, 0.0068, { k: 0.007 })),
      ...both((s, m) => cone('armB' + s, m([0.02, 0.026, 0.031]), m([0.0185, 0.008, 0.041]), 0.0062, 0.0042, { k: 0.004 })),
      ...both((s, m) => cone('armC' + s, m([0.0185, 0.0055, 0.043]), m([0.0185, 0.0045, 0.0535]), 0.0044, 0.0042, { k: 0.004 })),
      ...both((s, m) => egg('legA' + s, m([0.0235, 0.036, -0.038]), [0.0125, 0.021, 0.022], -10, { k: 0.009 })),
      ...both((s, m) => cone('legB' + s, m([0.027, 0.025, -0.023]), m([0.024, 0.012, -0.057]), 0.0095, 0.0055, { k: 0.007 })),
      ...both((s, m) => cone('legC' + s, m([0.024, 0.0065, -0.06]), m([0.025, 0.0048, -0.026]), 0.005, 0.0052, { k: 0.004 })),
    ],
    stripes: (p, w) => ss(0.052, 0.036, p[2]) * ss(-0.082, -0.066, p[2]) * (1 - (w.tail || 0)) * (1 - Math.min(1, (w.legAL || 0) + (w.legAR || 0)) * 0.3),
    // golden-mantled ground squirrel: copper head and shoulders, on each flank a white stripe between two black ones
    paint(p, n, w) {
      const [x, y, z] = p,
        ax = Math.abs(x),
        a = noise(x * 210, y * 210, z * 210) - 0.5,
        b = noise(x * 60 + 5, y * 60, z * 60) - 0.5;
      let c = C([122, 109, 94], [98, 87, 75], ss(0.06, 0.072, y));
      const band = Math.atan2(ax, y - 0.044), // 0 on the back, 1.57 on the side
        on = ss(0.052, 0.036, z) * ss(-0.082, -0.066, z) * (1 - (w.tail || 0));
      c = C(c, [150, 132, 110], ss(1.3, 1.6, band) * on * 0.6);
      c = C(c, [198, 182, 156], ss(0.2, 0.7, -n[1] + b * 0.3) * (1 - 0.7 * (w.tail || 0)));
      const gold = Math.max(w.head || 0, w.neck || 0, ss(0.03, 0.055, z)) * ss(0.25, -0.15, -n[1]);
      c = C(c, [140, 100, 66], gold * 0.85);
      if (w.head) {
        const eye = Math.hypot(ax - 0.0125, y - 0.0735, z - 0.083);
        c = C(c, [214, 194, 160], ss(0.0085, 0.0055, eye) * 0.8);
        c = C(c, [204, 186, 158], ss(0.0625, 0.057, y) * ss(0.07, 0.085, z) * 0.8);
        c = C(c, [66, 46, 42], ss(0.1035, 0.105, z));
      }
      const t = (w.tail || 0) + (w.tail2 || 0);
      if (t) c = C(c, C([112, 86, 62], [54, 42, 36], ss(-0.1, -0.16, z + a * 0.02) * 0.6), t * 0.8);
      return c.map(v => v * (1 + 0.26 * a));
    },
    hair: (p, w, ear) => (ear ? 0.0008 : mix(0.0038, 0.0016, Math.min(1, ss(0.02, 0.01, p[1]) + 0.6 * (w.head || 0)))) + 0.01 * ((w.tail || 0) + (w.tail2 || 0)),
  },
  grouse: {
    voxel: 0.0034,
    tris: [3400, 800],
    feathers: true,
    bones: [
      ['hips', null, 0, 0.165, -0.02],
      ['chest', 'hips', 0, 0.175, 0.045],
      ['neck', 'chest', 0, 0.205, 0.085],
      ['neck2', 'neck', 0, 0.25, 0.11],
      ['head', 'neck2', 0, 0.284, 0.122],
      ['tail', 'hips', 0, 0.165, -0.11],
      ...both((s, m) => ['wingA' + s, 'chest', ...m([0.045, 0.2, 0.045])]),
      ...both((s, m) => ['wingB' + s, 'wingA' + s, ...m([0.13, 0.2, 0.03])]),
      ...both((s, m) => ['wingC' + s, 'wingB' + s, ...m([0.215, 0.2, 0.05])]),
      ...both((s, m) => ['legA' + s, 'hips', ...m([0.032, 0.125, 0.0])]),
      ...both((s, m) => ['legB' + s, 'legA' + s, ...m([0.034, 0.066, -0.016])]),
      ...both((s, m) => ['legC' + s, 'legB' + s, ...m([0.034, 0.012, 0.004])]),
    ],
    toes: { leg: [0.034, 0.003, 0.042] },
    eye: [0.0182, 0.2945, 0.1375, 0.0043],
    shapes: [
      egg('hips', [0, 0.158, -0.035], [0.066, 0.064, 0.095], -8, { k: 0.02 }),
      egg('chest', [0, 0.166, 0.042], [0.063, 0.068, 0.072], 0, { k: 0.02 }),
      cone('neck', [0, 0.185, 0.06], [0, 0.246, 0.104], 0.052, 0.03, { k: 0.034 }),
      egg('hips', [0, 0.158, -0.105], [0.044, 0.036, 0.07], -14, { k: 0.034 }),
      cone('neck2', [0, 0.245, 0.105], [0, 0.284, 0.12], 0.028, 0.0195, { k: 0.016 }),
      egg('head', [0, 0.29, 0.129], [0.0185, 0.0185, 0.0255], 8, { k: 0.01 }),
      cone('head', [0, 0.2875, 0.149], [0, 0.281, 0.1665], 0.0072, 0.0022, { k: 0.004 }),
      cone('head', [0, 0.304, 0.122], [0, 0.311, 0.103], 0.006, 0.002, { k: 0.006 }),
      cone('tail', [0, 0.15, -0.125], [0, 0.124, -0.235], 0.03, 0.05, { k: 0.022, n: unit([0, 1, -0.22]), flat: 6.5 }),
      ...both((s, m) => egg('legA' + s, m([0.033, 0.1, -0.006]), [0.021, 0.038, 0.027], -14, { k: 0.014 })),
      ...both((s, m) => cone('legB' + s, m([0.034, 0.068, -0.016]), m([0.034, 0.012, 0.004]), 0.0085, 0.005, { k: 0.006 })),
      ...both((s, m) => cone('legC' + s, m([0.034, 0.0085, 0.004]), m([0.034, 0.005, 0.046]), 0.0052, 0.0034, { k: 0.003 })),
      ...both((s, m) => cone('legC' + s, m([0.034, 0.0085, 0.005]), m([0.052, 0.005, 0.036]), 0.0045, 0.0032, { k: 0.003 })),
      ...both((s, m) => cone('legC' + s, m([0.034, 0.0085, 0.005]), m([0.016, 0.005, 0.036]), 0.0045, 0.0032, { k: 0.003 })),
    ],
    // the folded wing lies on the side as a shape of its own; in the air it is put away and the open wings come out
    folded: both((s, m) => {
      // whatever lies within its outline, seen from the side, half a centimetre above the body
      const under = field([egg('', [0, 0.158, -0.035], [0.066, 0.064, 0.095], -8, { k: 0.02 }), egg('', [0, 0.166, 0.042], [0.063, 0.068, 0.072], 0, { k: 0.03 }), egg('', [0, 0.156, -0.12], [0.05, 0.034, 0.09], -14, { k: 0.05 })]);
      return {
        bone: 'chest',
        k: 0.006,
        f(p) {
          const q = m(p),
            y = q[1] - 0.176,
            z = q[2] + 0.045,
            c = Math.cos(0.2),
            n = Math.sin(0.2),
            a = (z * c + y * n) / 0.128,
            b = (y * c - z * n) / (0.047 * (1 + 0.35 * a)),
            l = Math.hypot(a, b),
            edge = (l - 1) * 0.04,
            top = under(p) - 0.0065 * Math.sqrt(Math.max(0.02, 1 - Math.min(1, l) ** 6)),
            h = Math.max(0.008 - Math.abs(edge - top), 0) / 0.008;
          return Math.max(edge, top, 0.012 - q[0]) + h * h * 0.002;
        },
      };
    }),
    // brown, black and buff in bars; dark band across the tail
    paint(p, n, w) {
      const [x, y, z] = p,
        a = noise(x * 120, y * 120, z * 120) - 0.5,
        b = noise(x * 34 + 5, y * 34, z * 34) - 0.5;
      let c = C([112, 95, 77], [80, 66, 54], ss(0.19, 0.225, y + b * 0.03));
      c = C(c, [164, 150, 128], ss(0.17, 0.12, y + b * 0.03) * 0.8);
      const neck = Math.max(w.neck || 0, w.neck2 || 0);
      c = C(c, [126, 106, 84], neck * 0.6);
      c = C(c, [40, 32, 28], (w.neck || 0) * ss(0.02, 0.034, Math.abs(x)) * ss(0.2, 0.225, y) * 0.8);
      if (w.head) {
        c = C(c, [108, 88, 68], w.head);
        c = C(c, [198, 178, 146], w.head * ss(0.007, 0.004, Math.abs(y - 0.2835 - 0.1 * (z - 0.13))) * ss(0.008, 0.012, Math.abs(x)) * 0.7);
        c = C(c, [58, 52, 46], ss(0.1525, 0.1555, z));
      }
      if (w.tail) {
        const l = lin(-0.115, -0.283, z);
        c = C(c, C([118, 98, 78], [66, 54, 45], 0.5 + 0.5 * Math.sin(l * 46 + 3 * b)), w.tail);
        c = C(c, [30, 25, 23], w.tail * ss(0.8, 0.84, l) * ss(0.95, 0.92, l));
        c = C(c, [134, 122, 108], w.tail * ss(0.94, 0.97, l));
      }
      c = C(c, [150, 134, 108], ss(0.03, 0.02, y));
      return c.map(v => v * (1 + 0.24 * a));
    },
    hair: () => 0,
  },
};

// ---- the skin of a shape: surface nets over the melted distances
function skin(L, h) {
  const f = field(L),
    lo = [9, 9, 9],
    hi = [-9, -9, -9];
  // the box: every shape is asked along the axes from far away
  const probe = 0.01;
  for (let x = -0.14; x <= 0.14; x += probe) for (let y = -0.02; y <= 0.36; y += probe) for (let z = -0.3; z <= 0.3; z += probe) if (f([x, y, z]) < probe) [x, y, z].forEach((v, a) => ((lo[a] = Math.min(lo[a], v)), (hi[a] = Math.max(hi[a], v)))); // prettier-ignore
  for (let a = 0; a < 3; a++) (lo[a] -= 0.014), (hi[a] += 0.014);
  const n = [0, 1, 2].map(a => Math.ceil((hi[a] - lo[a]) / h) + 1),
    id = (i, j, k) => (k * n[1] + j) * n[0] + i,
    D = new Float32Array(n[0] * n[1] * n[2]);
  for (let k = 0; k < n[2]; k++) for (let j = 0; j < n[1]; j++) for (let i = 0; i < n[0]; i++) D[id(i, j, k)] = f([lo[0] + i * h, lo[1] + j * h, lo[2] + k * h]);
  const V = new Int32Array(D.length).fill(-1),
    P = [],
    I = [];
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        let m = 0,
          s = [0, 0, 0];
        for (let e = 0; e < 12; e++) {
          const a = e >> 2,
            b = (a + 1) % 3,
            c = (a + 2) % 3,
            o = [0, 0, 0];
          o[b] = e & 1;
          o[c] = (e >> 1) & 1;
          const q = o.slice();
          q[a] = 1;
          const d0 = D[id(i + o[0], j + o[1], k + o[2])],
            d1 = D[id(i + q[0], j + q[1], k + q[2])];
          if (d0 < 0 === d1 < 0) continue;
          const t = d0 / (d0 - d1);
          s = s.map((v, x) => v + (x === a ? t : o[x]));
          m++;
        }
        if (!m) continue;
        V[id(i, j, k)] = P.length;
        P.push([lo[0] + (i + s[0] / m) * h, lo[1] + (j + s[1] / m) * h, lo[2] + (k + s[2] / m) * h]);
      }
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++)
        for (let a = 0; a < 3; a++) {
          const o = [0, 0, 0];
          o[a] = 1;
          const d0 = D[id(i, j, k)],
            d1 = D[id(i + o[0], j + o[1], k + o[2])];
          if (d0 < 0 === d1 < 0) continue;
          const b = [0, 0, 0],
            c = [0, 0, 0];
          b[(a + 1) % 3] = 1;
          c[(a + 2) % 3] = 1;
          const q = [V[id(i, j, k)], V[id(i - b[0], j - b[1], k - b[2])], V[id(i - b[0] - c[0], j - b[1] - c[1], k - b[2] - c[2])], V[id(i - c[0], j - c[1], k - c[2])]];
          if (d0 < 0) I.push(q[0], q[1], q[2], q[0], q[2], q[3]);
          else I.push(q[0], q[2], q[1], q[0], q[3], q[2]);
        }
  return { P, I, f };
}
const grad = (f, p, e = 0.0012) => unit([0, 1, 2].map(a => f(add(p, [0, 1, 2].map(b => (a === b ? e : 0)))) - f(add(p, [0, 1, 2].map(b => (a === b ? -e : 0))))));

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
const META = {};
for (const [name, K] of Object.entries(KINDS)) {
  if (ONLY && !ONLY.split(',').includes(name)) continue;
  const J = K.bones,
    jid = n => J.findIndex(j => j[0] === n),
    parts = [],
    whole = field([...K.shapes, ...(K.folded || [])]);
  const part = (label, L, want, alone) => {
    const { P, I, f } = skin(L, K.voxel),
      flatP = Float32Array.from(P.flat()),
      // quads that meet the surface: put the points right on it first
      fix = P.map(p => {
        for (let i = 0; i < 2; i++) p = add(p, grad(f, p), -f(p));
        return p;
      });
    fix.forEach((p, i) => flatP.set(p, i * 3));
    const open = label === 'folded' ? field(K.shapes) : null,
      hid = open && fix.map(p => open(p) < -0.004),
      all = open ? I.filter((_, i) => !(hid[I[i - (i % 3)]] && hid[I[i - (i % 3) + 1]] && hid[I[i - (i % 3) + 2]])) : I;
    let ix = MS.simplify(new Uint32Array(all), flatP, 3, want[0] * 3, 0.02, [])[0];
    const keep = new Map(),
      re = l => Uint16Array.from(l, i => (keep.has(i) || keep.set(i, keep.size), keep.get(i)));
    const a0 = re(ix),
      a1 = re(MS.simplify(ix, flatP, 3, want[1] * 3, 0.06, [])[0]),
      n = keep.size,
      pos = new Float32Array(n * 3),
      nr = new Int8Array(n * 4),
      col = new Uint8Array(n * 4),
      comb = new Int8Array(n * 4),
      k4 = new Uint8Array(n * 4),
      w4 = new Uint8Array(n * 4),
      uv = new Uint16Array(n * 2);
    for (const [o, i] of keep) {
      const p = fix[o],
        N = grad(f, p),
        W = {};
      let ear = null,
        sum = 0;
      for (const s of L) {
        const d = Math.max(0, s.f(p)),
          e = Math.exp(-((d / (s.k * 0.55 + 0.0015)) ** 1.3));
        W[s.bone] = Math.max(W[s.bone] || 0, e);
        if (s.ear && s.f(p) < 0.0012) ear = { t: dot(sub(p, s.ear.a), s.ear.u) / s.ear.len, side: dot(N, s.ear.m) };
      }
      const T = Object.entries(W)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);
      sum = T.reduce((a, b) => a + b[1], 0);
      const w = Object.fromEntries(T.map(([b, v]) => [b, v / sum]));
      let left = 255;
      T.forEach(([b, v], j) => {
        const q = j === T.length - 1 ? left : Math.min(left, Math.round((v / sum) * 255));
        k4[i * 4 + j] = jid(b);
        w4[i * 4 + j] = q;
        left -= q;
      });
      // how much sky a point sees: distances along the normal against those of open air
      let shade = 0;
      for (let q = 1; q <= 5; q++) shade += Math.max(0, q * 0.007 * (K.voxel / 0.0034) - whole(add(p, N, q * 0.007 * (K.voxel / 0.0034)))) / 2 ** q;
      shade = Math.max(0.3, 1 - 60 * shade * (0.0034 / K.voxel)) * (0.78 + 0.22 * ss(-0.9, 0.3, N[1]));
      const c = (alone || K.paint)(p, N, w, ear);
      // hair lies from the nose to the tail and a little down, on the legs down to the toes
      const limb = Object.entries(w).reduce((a, [b, v]) => a + (/^(arm|leg)[BC]/.test(b) ? v : 0), 0);
      let d = [0, -0.35 - limb, -1 + limb * 0.9];
      if (ear) d = [0, 1, -0.3];
      d = unit(add(d, N, -dot(d, N)));
      pos.set(p, i * 3);
      for (let a = 0; a < 3; a++) {
        nr[i * 4 + a] = Math.round(N[a] * 127);
        col[i * 4 + a] = Math.min(255, Math.max(3, c[a]));
        comb[i * 4 + a] = Math.round(d[a] * 127);
      }
      col[i * 4 + 3] = Math.round(shade * 255);
      comb[i * 4 + 3] = Math.min(127, Math.round((K.hair(p, w, ear) / 0.02) * 127));
      // for the pattern of feathers: along the body and round it
      uv[i * 2] = Math.round(lin(-0.3, 0.2, p[2] - 0.6 * (p[1] - 0.17)) * 65535);
      uv[i * 2 + 1] = Math.round((Math.atan2(Math.abs(p[0]), p[1] - 0.16) / Math.PI) * 65535);
      if (K.stripes) {
        // how strongly a stripe shows here, and the angle round the body
        uv[i * 2] = Math.round(K.stripes(p, w) * 65535);
        uv[i * 2 + 1] = Math.round((Math.atan2(Math.abs(p[0]), p[1] - 0.044) / Math.PI) * 65535);
      }
    }
    parts.push({ name: label, n, pos, nr, col, comb, k4, w4, uv, lod: [a0, a1] });
  };
  part('body', K.shapes, K.tris);
  if (K.folded)
    part('folded', K.folded, [700, 200], (p, N) => {
      const [x, y, z] = p,
        l = lin(0.09, -0.148, z),
        a = noise(x * 120, y * 120, z * 120) - 0.5;
      let c = C([104, 88, 71], [72, 59, 48], 0.5 + 0.5 * Math.sin(l * 34 + y * 90 + 4 * a));
      c = C(c, [172, 160, 140], ss(0.55, 0.9, Math.sin(l * 21 + y * 160)) * 0.55 * ss(0.05, 0.2, l) * ss(0.75, 0.5, l));
      c = C(c, [70, 58, 48], ss(0.62, 0.8, l));
      return c.map(v => v * (1 + 0.24 * a));
    });
  if (K.feathers) parts.push(plumes(jid));
  // eyes: dark beads that shine
  parts.push(beads(K.eye, jid('head')));
  const lo = [9, 9, 9],
    hi = [-9, -9, -9];
  for (const p of parts) p.pos.forEach((v, i) => ((lo[i % 3] = Math.min(lo[i % 3], v)), (hi[i % 3] = Math.max(hi[i % 3], v))));
  META[name] = {
    lo: lo.map(v => +v.toFixed(5)),
    hi: hi.map(v => +v.toFixed(5)),
    joints: J.map(j => [j[0], j[1] == null ? -1 : jid(j[1]), ...j.slice(2)]),
    toes: K.toes,
    parts: parts.map(p => ({
      name: p.name,
      n: p.n,
      p: put(Uint16Array.from(p.pos, (v, i) => Math.round(((v - lo[i % 3]) / (hi[i % 3] - lo[i % 3])) * 65535))),
      nr: put(p.nr),
      c: put(p.col),
      f: put(p.comb),
      k: put(p.k4),
      w: put(p.w4),
      uv: put(p.uv),
      t: p.lod[0].length / 3,
      i: put(p.lod[0]),
      lod: p.lod.slice(1).map(l => ({ t: l.length / 3, i: put(l) })),
    })),
  };
  console.log(name, hi.map((v, a) => (v - lo[a]).toFixed(3)).join(' x '), parts.map(p => `${p.name} ${p.n} v ${p.lod.map(l => l.length / 3).join('/')} t`).join(', '));
}
// ---- open wings and a tail spread like a fan: single feathers, each a strip bent a little
function plumes(jid) {
  const pos = [], nr = [], col = [], k4 = [], w4 = [], uv = [], ix = []; // prettier-ignore
  const feather = (bone, bone2, root, tip, wide, up, dark, sort) => {
    const d = sub(tip, root),
      w = unit(cross(up, d)),
      o = pos.length / 3,
      S = 5;
    for (let i = 0; i <= S; i++) {
      const t = i / S,
        half = wide * (0.32 + 0.68 * ss(0, 0.35, t)) * (1 - 0.85 * ss(0.86, 1.02, t) * 0.9),
        c = add(add(root, d, t), up, -0.05 * t * t * Math.hypot(...d));
      for (const s of [-1, 1]) {
        pos.push(...add(c, w, s * half * (s > 0 ? 0.8 : 1.15)));
        nr.push(...unit(add(up, w, s * 0.35)).map(v => Math.round(v * 127)), 0);
        let q = sort === 'tail' ? C([118, 98, 78], [66, 54, 45], 0.5 + 0.5 * Math.sin(t * 40)) : C([104, 84, 66], [70, 57, 47], dark);
        if (sort === 'tail') q = C(C(q, [30, 25, 23], ss(0.78, 0.84, t) * ss(0.96, 0.93, t)), [134, 122, 108], ss(0.95, 0.99, t));
        else q = C(q, [176, 160, 136], 0.5 * ss(0.5, 1, Math.sin(t * 26 + dark * 5)) * (s < 0 ? 1 : 0.35));
        col.push(...q.map(v => Math.round(v)), Math.round(255 * mix(0.62, 0.95, t)));
        k4.push(jid(bone), jid(bone2), 0, 0);
        const m = Math.round(255 * (bone === bone2 ? 1 : 0.7));
        w4.push(m, 255 - m, 0, 0);
        uv.push(Math.round(t * 65535), s > 0 ? 65535 : 0);
      }
      if (i < S) ix.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2);
    }
  };
  for (const s of [1, -1]) {
    const m = p => (s > 0 ? p : flip(p)),
      S = s > 0 ? 'L' : 'R',
      up = [0, 1, 0];
    // hand: ten long ones, spread like fingers at the end; forearm: ten broad ones; the small feathers above them in two rows
    for (let i = 0; i < 10; i++) {
      const u = i / 9,
        a = mix(-0.35, 1.32, u); // from straight back to nearly straight out
      const r = [mix(0.14, 0.222, ss(0, 0.8, u)), 0.2 + 0.0012 * i, mix(0.028, 0.058, u)],
        l = mix(0.125, 0.168, Math.sin(u * 2.4));
      feather('wingC' + S, 'wingB' + S, m(r), m(add(r, [Math.sin(a) * l, 0, -Math.cos(a) * l])), 0.0155, up, 0.7 + 0.3 * u, 'hand');
    }
    for (let i = 0; i < 9; i++) {
      const u = i / 8,
        r = [mix(0.035, 0.15, u), 0.1995 - 0.001 * i, 0.032];
      feather(u < 0.45 ? 'wingA' + S : 'wingB' + S, 'wingB' + S, m(r), m(add(r, [0.012 - 0.03 * (1 - u), 0, -0.13])), 0.0165, up, 0.35, 'arm');
    }
    for (let i = 0; i < 13; i++) {
      const u = i / 12,
        r = [mix(0.03, 0.225, u), 0.2055, mix(0.058, 0.066, Math.sin(u * 3))];
      feather(u < 0.35 ? 'wingA' + S : u < 0.7 ? 'wingB' + S : 'wingC' + S, 'wingB' + S, m(r), m(add(r, [0.012 + 0.03 * u, 0.001, -0.075])), 0.0145, up, 0.1 + 0.5 * (i % 2), 'cover');
    }
    for (let i = 0; i < 7; i++) {
      const a = mix(0.03, 0.62, i / 6),
        r = [0.006 + 0.012 * (i / 6), 0.158 - 0.0012 * i, -0.105];
      feather('tail', 'tail', m(r), m(add(r, [Math.sin(a) * 0.165, -0.012, -Math.cos(a) * 0.165])), 0.0145, unit([0, 1, -0.1]), 0, 'tail');
    }
  }
  const n = pos.length / 3;
  return { name: 'spread', n, pos: Float32Array.from(pos), nr: Int8Array.from(nr), col: Uint8Array.from(col), comb: new Int8Array(n * 4), k4: Uint8Array.from(k4), w4: Uint8Array.from(w4), uv: Uint16Array.from(uv), lod: [Uint16Array.from(ix), Uint16Array.from(ix)] };
}
function beads([ex, ey, ez, er], bone) {
  const pos = [], nr = [], ix = []; // prettier-ignore
  for (const s of [1, -1]) {
    const o = pos.length / 3;
    for (let i = 0; i <= 6; i++)
      for (let j = 0; j < 10; j++) {
        const a = (i / 6) * Math.PI,
          b = (j / 10) * 2 * Math.PI,
          n = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)];
        pos.push(s * (ex - er * 0.45) + n[0] * er, ey + n[1] * er, ez + n[2] * er);
        nr.push(...n.map(v => Math.round(v * 127)), 0);
        if (i < 6) {
          const p = o + i * 10 + j,
            q = o + i * 10 + ((j + 1) % 10);
          ix.push(p, q, p + 10, q, q + 10, p + 10);
        }
      }
  }
  const n = pos.length / 3,
    f = (k, v) => Uint8Array.from({ length: n * 4 }, (_, i) => v[i % 4]);
  return { name: 'eyes', n, pos: Float32Array.from(pos), nr: Int8Array.from(nr), col: f(4, [16, 12, 10, 255]), comb: new Int8Array(n * 4), k4: f(4, [bone, 0, 0, 0]), w4: f(4, [255, 0, 0, 0]), uv: new Uint16Array(n * 2), lod: [Uint16Array.from(ix), Uint16Array.from(ix)] };
}
fs.writeFileSync(
  OUT,
  `// Generated by tools/small_make.mjs: hare, ground squirrel and grouse, quantised.\nexport const META = ${JSON.stringify(META, (k, v) => (typeof v === 'number' ? +v.toFixed(5) : v))};\nexport const DATA =\n  '${Buffer.concat(out).toString('base64')}';\n`,
);
console.log((fs.statSync(OUT).size / 1024).toFixed(0), 'KB');
