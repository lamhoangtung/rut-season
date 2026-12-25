// Things every car has: wheels, lamps, seats, people, mirrors, wipers, plates. See tools/car-lib.mjs for the words used here.
import { V, clamp, lerp, ss, arc, rnd, prof, lift } from './car-lib.mjs';
const { mad, norm, cross } = V;
// parts that can be hidden, broken or turned one by one. The page knows the same numbers (js/car-model.js)
export const PART = { driver: 1, passenger: 2, head: 3, head2: 4, load1: 5, load2: 6, load3: 7, load4: 8, door: 9, pane: 16, lens: 40 };
export const LAMP = { low: 1, tail: 2, brake: 3, left: 4, right: 5, reverse: 6, blueL: 7, blueR: 8, cabin: 9 };
const spin = (c, a) => {
  const C = Math.cos(a),
    S = Math.sin(a),
    f = p => [p[0], C * p[1] - S * p[2], S * p[1] + C * p[2]];
  return (p, n) => {
    const q = f([p[0] - c[0], p[1] - c[1], p[2] - c[2]]);
    return [[q[0] + c[0], q[1] + c[1], q[2] + c[2]], f(n)];
  };
};

// ---- wheels: the axle runs along x through the middle, the outside is +x. o: { R, w, rim (radius of the metal), style }
export function wheel(M, o) {
  const { R, w, rim: q, style = 'steel' } = o,
    h = R - q,
    b = w / 2,
    lod = M.lod,
    c = [0, 0, 0],
    groove = o.offroad ? 0.0 : 0.006,
    tread = [];
  M.side = 'whole';
  if (!lod && groove)
    for (const x of [-0.5, 0, 0.5])
      tread.push(
        [R - 0.001, (x - 0.075) * b * 1.5],
        [R - groove, (x - 0.07) * b * 1.5],
        [R - groove, (x + 0.07) * b * 1.5],
        [R - 0.001, (x + 0.075) * b * 1.5],
      );
  const R0 = o.offroad && !lod ? R - 0.009 : R;
  M.lathe(
    [
      [q - 0.004, -b * 0.8],
      [q + 0.006, -b * 0.9],
      [q + 0.16 * h, -b * 0.95],
      [q + 0.45 * h, -b * 1.03],
      [q + 0.72 * h, -b * 1.0],
      [R0 - 0.1 * h, -b * 0.94],
      [R0 - 0.02 * h, -b * 0.84],
      [R0, -b * 0.7],
      ...tread,
      [R0, b * 0.7],
      [R0 - 0.02 * h, b * 0.84],
      [R0 - 0.1 * h, b * 0.94],
      [q + 0.72 * h, b * 1.0],
      [q + 0.66 * h, b * 1.022],
      [q + 0.45 * h, b * 1.03],
      [q + 0.3 * h, b * 1.012],
      [q + 0.16 * h, b * 0.97],
      [q + 0.05 * h, b * 0.93],
      [q - 0.004, b * 0.86],
    ],
    c,
    { mat: 'rubber', n: 44, crease: 30 },
  );
  if (o.offroad && !lod) {
    const n = o.lugs ?? 26;
    for (let i = 0; i < n; i++)
      for (const x of [-0.72, -0.24, 0.24, 0.72]) {
        const edge = Math.abs(x) > 0.5,
          a = (2 * Math.PI * (i + (Math.abs(x) > 0.5 ? 0.5 : 0) + (x > 0 ? 0.25 : 0))) / n;
        M.box([x * b * 1.08, 0, R - 0.007], [b * (edge ? 0.5 : 0.4), ((2 * Math.PI * R) / n) * (o.lugLong ?? (edge ? 0.58 : 0.66)), 0.018], 0.004, {
          mat: 'rubber',
          rot: [0, edge ? Math.sign(x) * (o.lugTurn ?? 0.34) : 0, edge ? 0 : Math.sign(x) * (o.lugTurn ?? 0.35)],
          move: spin(c, a),
        });
      }
  }
  // barrel, seen between the spokes, and the brake behind it
  const metal = o.metal ?? (style === 'steel' ? 'steel' : 'alloy');
  M.lathe(
    [
      [q + 0.004, b * 0.86],
      [q + 0.006, b * 0.9],
      [q - 0.004, b * 0.905],
      [q - 0.012, b * 0.86],
      [q - 0.02, b * 0.6],
      [q - 0.026, b * 0.2],
      [q - 0.03, -b * 0.8],
    ],
    c,
    { mat: metal, n: 36 },
  );
  M.lathe(
    [
      [q - 0.03, -b * 0.55],
      [0.001, -b * 0.55],
    ].reverse(),
    c,
    { mat: 'dark', n: 20 },
  );
  const nuts = (r, x, n, mat = 'chrome', s = 0.011) => {
    if (!lod)
      for (let i = 0; i < n; i++) {
        const a = (2 * Math.PI * (i + 0.5)) / n;
        M.lathe(
          [
            [s, x],
            [s, x + 0.014],
            [s * 0.7, x + 0.018],
            [0.0001, x + 0.018],
          ],
          [0, r * Math.cos(a), r * Math.sin(a)],
          { mat, n: 6 },
        );
      }
  };
  if (style === 'steel') {
    // pressed steel with slots, and a cap in the middle
    const x0 = b * (o.dish ?? 0.32);
    M.lathe(
      [
        [q - 0.018, b * 0.6],
        [q - 0.03, x0 + 0.004],
        [q * 0.8, x0],
        [q * 0.72, x0 + 0.02],
        [q * 0.6, x0 + 0.034],
        [q * 0.44, x0 + 0.03],
        [q * 0.4, x0 + 0.016],
        [0.0001, x0 + 0.014],
      ],
      c,
      { mat: metal, n: 36 },
    );
    if (!lod) {
      const n = o.slots ?? 10;
      for (let i = 0; i < n; i++)
        M.box([x0 + 0.004, 0, q * 0.79], [0.014, q * 0.27, q * 0.13], 0.012, { mat: 'dark', rot: [0, -0.2, 0], move: spin(c, (2 * Math.PI * (i + 0.5)) / n) });
    }
    nuts(q * 0.5, x0 + 0.024, o.nuts ?? 5);
    if (o.cap !== false)
      M.lathe(
        [
          [q * 0.34, x0 + 0.01],
          [q * 0.335, x0 + 0.04],
          [q * 0.29, x0 + 0.058],
          [q * 0.15, x0 + 0.068],
          [0.0001, x0 + 0.07],
        ],
        c,
        { mat: o.capMat ?? 'chrome', n: 26 },
      );
  } else {
    // cast spokes: five or more arms that split towards the rim
    const n = o.spokes ?? 5,
      pair = o.pair ?? 0.2,
      x1 = b * (o.face ?? 0.7),
      thick = 0.028,
      R1 = q - 0.016;
    for (let i = 0; i < n; i++)
      for (const s of pair ? [-1, 1] : [0]) {
        const a = (2 * Math.PI * i) / n,
          rings = [];
        for (let k = 0; k <= 4; k++) {
          const t = k / 4,
            r = lerp(0.05, R1, t),
            wd = lerp(o.root ?? 0.026, o.tip ?? 0.014, t);
          rings.push([
            [x1 - 0.022 * (1 - t) ** 2 - thick * 0.5 - 0.012 * t ** 3, s * lerp(0.008, pair * R1, t ** 1.15), r],
            thick * 0.5 * lerp(1.25, 0.8, t),
            wd,
            5,
          ]);
        }
        M.loft(rings, { mat: metal, axis: 'z', n: 10, move: spin(c, a) });
      }
    M.lathe(
      [
        [0.074, x1 - 0.05],
        [0.07, x1 - 0.02],
        [0.05, x1 - 0.012],
        [0.034, x1 - 0.012],
        [0.032, x1 - 0.004],
        [0.0001, x1 - 0.002],
      ],
      c,
      { mat: metal, n: 24 },
    );
    if (!lod)
      M.lathe(
        [
          [0.03, x1 - 0.004],
          [0.028, x1 + 0.002],
          [0.0001, x1 + 0.003],
        ],
        c,
        { mat: 'black', n: 18 },
      );
    nuts(0.052, x1 - 0.02, 5, 'dark', 0.008);
    // disc and caliper
    M.lathe(
      [
        [q * 0.8, -b * 0.1],
        [q * 0.8, 0.0],
        [0.075, 0.0],
        [0.07, 0.03],
        [0.0001, 0.03],
      ],
      c,
      { mat: 'steel', n: 30 },
    );
  }
}
// the caliper does not turn: it belongs to the body. Skipped where nobody would see it

// ---- lamps
// a round headlamp: ring, bowl, bulb, glass. d = the way it looks
export function roundLamp(M, c, r, d = [0, 0, 1], o = {}) {
  M.lathe(
    [
      [r * 1.0, -0.012],
      [r * 1.2, -0.012],
      [r * 1.2, 0.006],
      [r * 1.13, 0.016],
      [r * 1.03, 0.014],
      [r * 1.0, 0.004],
    ],
    c,
    { axis: d, mat: o.ring ?? 'chrome', n: 32 },
  );
  M.lit(o.lamp ?? LAMP.low, () => {
    M.lathe(
      [
        [r, 0.003],
        [r * 0.94, -0.022],
        [r * 0.78, -0.042],
        [r * 0.5, -0.06],
        [r * 0.2, -0.068],
        [0.0001, -0.069],
      ],
      c,
      { axis: d, mat: 'bowl', n: 28 },
    );
    M.fine(() =>
      M.lathe(
        [
          [0.0001, -0.02],
          [r * 0.16, -0.022],
          [r * 0.2, -0.032],
          [r * 0.14, -0.066],
        ].reverse(),
        c,
        { axis: d, mat: 'chrome', n: 12 },
      ),
    );
  });
  M.as(o.part ?? PART.lens, () =>
    M.lathe(
      [
        [r * 1.01, 0.004],
        [r * 0.9, 0.012],
        [r * 0.62, 0.021],
        [r * 0.3, 0.026],
        [0.0001, 0.027],
      ],
      c,
      { axis: d, mat: 'clear', n: 28 },
    ),
  );
}
// a recess in the body behind a lens: walls and a back, made from the same outline. Then f() fills it, then the lens closes it
export function lampBox(M, S, pj, outline, o, f) {
  const { depth = 0.07, wall = 'dark', back = 'black', lens = 'clear', part = PART.lens, bulge = 0.0 } = o;
  M.panel(S, pj, outline, { mat: wall, gap: 0.0005, bev: 0.0015, thick: depth, off: -0.004, holes: [shrink(outline, o.lip ?? 0.012)], cell: 0.08 });
  M.panel(S, pj, shrink(outline, 0.003), { mat: back, flat: true, off: -depth, cell: 0.09 });
  f?.();
  M.lit(o.glow ?? 0, () => M.as(part, () => M.panel(S, pj, outline, { mat: lens, gap: 0.0015, bev: 0.003, thick: 0.005, off: bulge, cell: 0.07 }))); // glow: the lamp that lights the whole lens
}
export const shrink = (P, d) => {
  const s = P.reduce((q, p, i) => q + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0) > 0 ? 1 : -1,
    N = P.length;
  return P.map((p, i) => {
    const a = P[(i + N - 1) % N],
      b = P[(i + 1) % N],
      t = [b[0] - a[0], b[1] - a[1]],
      l = Math.hypot(...t) || 1;
    return [p[0] - (s * t[1] * d) / l, p[1] + (s * t[0] * d) / l];
  });
};

// ---- inside
export function seat(M, x, y, z, o = {}) {
  const { w = 0.25, back = 0.6, lean = 0.2, head = true, mat = 'cloth' } = o,
    b = t => [x, y + 0.1 + back * t * Math.cos(lean), z - 0.24 - back * t * Math.sin(lean)];
  M.loft(
    [
      [[x, y - 0.06, z], w * 0.9, 0.24, 4],
      [[x, y + 0.02, z], w, 0.26, 4],
      [[x, y + 0.08, z], w, 0.26, 4],
      [[x, y + 0.11, z], w * 0.86, 0.22, 4],
    ],
    { mat, n: 14 },
  );
  M.loft(
    [0, 0.12, 0.5, 0.85, 1].map(t => [b(t), w * lerp(1, 0.78, t ** 2) * (t > 0.98 ? 0.85 : 1), lerp(0.09, 0.055, t) * (t > 0.98 ? 0.6 : 1), 3.4]),
    { mat, n: 14 },
  );
  if (head) {
    const t = b(1),
      u = k => [x, t[1] + k * Math.cos(lean * 0.6), t[2] - k * Math.sin(lean * 0.6)];
    M.loft(
      [0.035, 0.06, 0.12, 0.17, 0.185].map((k, i) => [u(k), [0.09, 0.125, 0.13, 0.115, 0.08][i], [0.03, 0.05, 0.05, 0.04, 0.02][i], 3.4]),
      { mat, n: 12 },
    );
    M.fine(() => {
      for (const s of [-0.05, 0.05]) M.tube([mad(u(-0.03), [1, 0, 0], s), mad(u(0.06), [1, 0, 0], s)], 0.006, { mat: 'steel', n: 6 });
    });
  }
}
// somebody sitting: y is the seat, z the hips. hands = where the wheel is. Only ever seen as a shape behind glass
export function person(M, x, y, z, o = {}) {
  const { lean = 0.16, k = 1, shirt = 'shirt', hat = 0, hands = null, partBody = PART.driver, partHead = PART.head } = o,
    at = (h, f = 0, s = 0) => [x + s, y + h * k * Math.cos(lean) + f * Math.sin(lean), z - h * k * Math.sin(lean) + f * Math.cos(lean)];
  M.as(partBody, () => {
    M.loft(
      [
        [at(0.02), 0.17, 0.12, 2.4],
        [at(0.12), 0.175, 0.125, 2.4],
        [at(0.26, 0.01), 0.165, 0.115, 2.5],
        [at(0.38, 0.02), 0.19, 0.12, 2.5],
        [at(0.47, 0.015), 0.205, 0.105, 2.5],
        [at(0.53, 0.0), 0.19, 0.08, 2.4],
        [at(0.57, 0.0), 0.12, 0.062, 2.2],
        [at(0.6, 0.005), 0.062, 0.058, 2],
      ],
      { mat: shirt, n: 16 },
    );
    for (const s of [-1, 1]) {
      const sh = at(0.5, 0.0, s * 0.19),
        hand = hands ? [x + s * hands[0], hands[1], hands[2]] : [x + s * 0.13, y + 0.12, z + 0.34],
        el = [lerp(sh[0], hand[0], 0.5) + s * 0.085, Math.min(sh[1], hand[1]) - (hands ? 0.12 : -0.02), lerp(sh[2], hand[2], 0.45)],
        curve = Array.from({ length: 8 }, (_, i) => {
          const t = i / 7,
            u = 1 - t;
          return [0, 1, 2].map(j => sh[j] * u * u + el[j] * 2 * u * t + hand[j] * t * t);
        });
      M.tube(curve, [0.052, 0.056, 0.053, 0.048, 0.043, 0.038, 0.033, 0.028], { mat: shirt, n: 10 });
      M.loft(
        [
          [mad(hand, [0, 0, 1], -0.02), 0.028, 0.026, 2.2],
          [hand, 0.036, 0.034, 2.4],
          [mad(hand, [0, 0, 1], 0.045), 0.03, 0.03, 2.2],
        ],
        { mat: 'skin', n: 8, axis: 'z' },
      );
      M.tube([at(0.06, 0.05, s * 0.09), [x + s * 0.12, y + 0.13, z + 0.4], [x + s * 0.13, y - 0.12, z + 0.62]], [0.085, 0.07, 0.05], { mat: 'coat', n: 10 });
    }
  });
  M.as(partHead, () => {
    const h = 0.6 * k,
      c = (u, f = 0) => {
        const p = at(h, 0);
        return [p[0], p[1] + u, p[2] + f];
      };
    M.loft(
      [
        [c(-0.03, 0.0), 0.05, 0.052, 2],
        [c(0.03, 0.005), 0.05, 0.054, 2],
        [c(0.06, 0.022), 0.052, 0.068, 2.1],
        [c(0.085, 0.028), 0.062, 0.084, 2.2],
        [c(0.125, 0.026), 0.071, 0.094, 2.2],
        [c(0.165, 0.018), 0.075, 0.096, 2.2],
        [c(0.205, 0.008), 0.073, 0.094, 2.1],
        [c(0.24, 0.0), 0.06, 0.077, 2],
        [c(0.262, -0.005), 0.034, 0.044, 2],
      ],
      { mat: 'skin', n: 16 },
    );
    M.loft(
      [
        [c(0.11, 0.115), 0.012, 0.012, 2],
        [c(0.125, 0.118), 0.014, 0.018, 2],
        [c(0.155, 0.108), 0.009, 0.01, 2],
      ],
      { mat: 'skin', n: 6 },
    );
    if (hat === 0 || hat === 2)
      // hair, longer for 2
      M.loft(
        [
          ...(hat === 2
            ? [
                [c(0.0, -0.035), 0.075, 0.06, 2.2],
                [c(0.05, -0.035), 0.085, 0.072, 2.2],
              ]
            : []),
          [c(0.1, -0.034), 0.079, 0.074, 2.2],
          [c(0.16, -0.022), 0.083, 0.086, 2.2],
          [c(0.2, -0.008), 0.083, 0.1, 2.2],
          [c(0.24, -0.004), 0.073, 0.092, 2.1],
          [c(0.268, -0.008), 0.05, 0.06, 2],
          [c(0.28, -0.01), 0.02, 0.025, 2],
        ],
        { mat: 'hair', n: 14 },
      );
    if (hat === 1 || hat === 3) {
      // a cap with a peak, or a wide hat
      M.loft(
        [
          [c(0.185, 0.004), 0.081, 0.103, 2.2],
          [c(0.215, 0.002), 0.082, 0.104, 2.2],
          [c(hat === 3 ? 0.27 : 0.25, -0.002), 0.07, 0.088, 2.2],
          [c(hat === 3 ? 0.305 : 0.275, -0.006), 0.05, 0.06, 2.1],
          [c(hat === 3 ? 0.31 : 0.287, -0.008), 0.018, 0.02, 2],
        ],
        { mat: 'canvas', n: 16 },
      );
      if (hat === 1)
        M.loft(
          [
            [c(0.183, 0.115), 0.066, 0.055, 2.6],
            [c(0.191, 0.115), 0.064, 0.053, 2.6],
          ],
          { mat: 'canvas', n: 14 },
        );
      else
        M.loft(
          [
            [c(0.186, 0.0), 0.15, 0.178, 2.1],
            [c(0.194, 0.0), 0.148, 0.176, 2.1],
          ],
          { mat: 'canvas', n: 22 },
        );
    }
  });
}
export function steering(M, x, y, z, r = 0.185, tilt = 0.42) {
  const c = [x, y, z],
    ax = [0, Math.sin(tilt), -Math.cos(tilt)],
    up = [0, Math.cos(tilt), Math.sin(tilt)];
  M.tube(
    Array.from({ length: 24 }, (_, i) => {
      const a = (2 * Math.PI * i) / 24;
      return mad(mad(c, [1, 0, 0], r * Math.cos(a)), up, r * Math.sin(a));
    }),
    0.014,
    { mat: 'black', n: 6, closed: true },
  );
  M.lathe(
    [
      [0.055, 0.0],
      [0.05, 0.02],
      [0.0001, 0.026],
    ],
    mad(c, ax, -0.02),
    { axis: ax, mat: 'black', n: 14 },
  );
  for (const a of [0, Math.PI, -Math.PI / 2]) M.tube([c, mad(mad(c, [1, 0, 0], r * Math.cos(a)), up, r * Math.sin(a))], 0.012, { mat: 'black', n: 6 });
  M.tube([c, mad(c, ax, -0.4)], 0.03, { mat: 'black', n: 8 });
}

// ---- outside
// a wing mirror: c = middle of the housing, s = [width, height, depth]
export function mirror(M, c, s, foot, o = {}) {
  const [w, h, d] = s,
    e = o.e ?? 3.4;
  M.loft(
    [
      [[c[0] - w * 0.5, c[1] - 0.004, c[2]], d * 0.32, h * 0.36, e],
      [[c[0] - w * 0.42, c[1], c[2]], d * 0.44, h * 0.46, e],
      [[c[0] - w * 0.1, c[1] + 0.002, c[2]], d * 0.5, h * 0.5, e],
      [[c[0] + w * 0.3, c[1], c[2] - 0.004], d * 0.46, h * 0.47, e],
      [[c[0] + w * 0.46, c[1] - 0.004, c[2] - 0.012], d * 0.34, h * 0.38, e],
      [[c[0] + w * 0.5, c[1] - 0.006, c[2] - 0.016], d * 0.2, h * 0.26, e],
    ],
    { mat: o.mat ?? 'black', axis: 'x', n: 18 },
  );
  // the glass faces back
  const zb = c[2] - d * 0.47;
  M.box([c[0], c[1], zb], [w * 0.8, h * 0.78, 0.012], 0.005, { mat: 'chrome' });
  if (foot)
    M.tube(
      [foot, [lerp(foot[0], c[0], 0.5), lerp(foot[1], c[1], 0.4) - 0.01, lerp(foot[2], c[2], 0.5)], [c[0] - w * 0.3, c[1] - h * 0.3, c[2]]],
      o.arm ?? 0.018,
      { mat: o.armMat ?? 'black', n: 8 },
    );
}
export function wiper(M, S, pj, from, to, o = {}) {
  const pts = Array.from({ length: 9 }, (_, i) => [lerp(from[0], to[0], i / 8), lerp(from[1], to[1], i / 8)]),
    on = (p, w) => {
      const q = S.hit(pj.ray(p[0], p[1]));
      return mad(q, S.N(q), w);
    };
  M.tube(
    pts.slice(2).map(p => on(p, 0.012)),
    0.005,
    { mat: 'rubber', n: 5 },
  );
  M.tube([on(o.root ?? pts[0], 0.018), on(pts[3], 0.034), on(pts[5], 0.024)], [0.009, 0.007, 0.005], { mat: 'black', n: 6 });
}
export const plate = (M, c, rot = [0, 0, 0], s = [0.36, 0.12]) => {
  M.box(c, [s[0], s[1], 0.008], 0.003, { mat: 'plate', rot });
};
// inner wheel house
export const house = (M, x0, x1, y, z, r) =>
  M.lathe(
    [
      [r, x1],
      [r, x0],
      [0.02, x0],
    ],
    [0, y, z],
    { mat: 'dark', from: 168, to: 372, n: 20 },
  );
export { norm, cross, clamp, ss, arc, rnd, prof, lift };
