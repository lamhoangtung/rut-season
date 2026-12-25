// An old farm pickup: square shoulders, chrome bumper, round lamps, a bed that has carried everything. No make, no badge.
import { skin, prof, ss, sideP, topP, frontP, overP, wrapP, lift, into, rnd, arc, lerp } from './car-lib.mjs';
import { PART, LAMP, wheel, roundLamp, lampBox, seat, person, steering, mirror, wiper, plate, house } from './car-parts.mjs';
const FZ = 1.62,
  RZ = -1.5,
  WR = 0.37,
  AR = 0.462,
  WX = 0.8;
const side = prof([
    [0.2, 0.86],
    [0.46, 0.93, 0.08],
    [0.76, 0.972, 0.3],
    [0.99, 0.962, 0.02],
    [1.035, 0.935, 0.025],
    [1.14, 0.918, 0.05],
    [1.7, 0.742, 0.1, 0.006],
    [2, 0.65],
  ]),
  lip = (y, z) => {
    // the pressed edge round the wheels
    const a = Math.hypot(z - FZ, y - WR),
      b = Math.hypot(z - RZ, y - WR),
      d = Math.min(a, b) - AR;
    return y < 1 ? 0.014 * (1 - ss(0.02, 0.075, d)) : 0;
  },
  hw = (y, z) => side(y) * (1 - 0.055 * ss(1.4, 2.62, z) ** 1.6 - 0.025 * ss(1.2, 2.7, -z)) + lip(y, z),
  roof = prof([
    [-3, 1.75],
    [-0.75, 1.75, 0.02],
    [0.3, 1.765, 0.12],
    [0.97, 1.168, 0.03],
    [1.02, 1.166, 0.02],
    [2.3, 1.108, 0.3],
    [2.7, 1.05],
  ]);
const wall = prof([
  [0, -0.71],
  [1.15, -0.71, 0.05],
  [1.8, -0.635],
]);
const cab = skin({
  hw,
  top: (z, x) => roof(z) - (z > 0.9 ? 0.03 : 0.04) * (x / 0.9) ** 2 + (z > 1 ? 0.012 * (1 - ss(0.4, 0.46, x)) * ss(1.0, 1.2, z) : 0),
  zf: (y, x) => 2.545 - 0.035 * (x / 0.9) ** 2 + 0.02 * ss(0.6, 1.1, y),
  zr: (y, x) => wall(y) + 0.02 * (x / 0.8) ** 2,
  rT: z => (z > 0.9 ? 0.05 : 0.075),
  rF: 0.04,
  rR: 0.06,
});
const bed = skin({ hw, top: () => 1.115, zf: () => -0.735, zr: (y, x) => -2.62 + 0.012 * (x / 0.9) ** 2, rT: 0.03, rF: 0.01, rR: 0.035 });
const B0 = 0.45, // lower edge of the bodywork
  a0 = (Math.asin((B0 - WR) / AR) * 180) / Math.PI,
  over = overP(0.86, 1.05, 0.06),
  nose = wrapP(0.82, 2.46, 0.09, 1),
  back = wrapP(0.72, -0.6, 0.09, -1),
  tail = wrapP(0.84, -2.54, 0.07, -1),
  topV = x => 1.05 + 0.06 * (Math.PI / 2) + 0.86 - x;

// looking at the front pillar from in front, above and the side at once: along it, and across it (less than nothing: towards the screen)
const SLANT = (() => {
  const sub = (a, b) => a.map((v, i) => v - b[i]),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    unit = a => a.map(v => v / Math.hypot(...a)),
    low = cab.hit(sideP.ray(0.83, 1.16)),
    along = unit(sub(cab.hit(sideP.ray(0.34, 1.68)), low)),
    across = unit(cross(along, [0.64, 0.62, 0.45])),
    out = unit(cross(across, along));
  return {
    ray: (u, v) => [...low.map((q, i) => q + along[i] * u + across[i] * v - out[i] * 0.3), ...out],
    inv: p => [dot(sub(p, low), along), dot(sub(p, low), across)],
  };
})();
const IN = [
  [-0.02, -0.08],
  [0.735, -0.055],
]; // where the frame of the screen begins
function make(M) {
  const crease = [
    {
      pts: [
        [-3, 0.99],
        [3, 0.99],
      ],
    },
    {
      pts: [
        [-3, 1.035],
        [3, 1.035],
      ],
    },
  ];
  // front wing, door, the corner of the cab, the side of the bed
  M.panel(cab, over, [[0.862, B0], ...arc(FZ, WR, AR, 180 - a0, a0, 22), [2.452, B0 + 0.03], [2.452, topV(0.815)], [0.972, topV(0.815)], [0.862, 1.13]], {
    mat: 'paint',
    back: true,
    lines: crease,
  });
  const pillar = [
      [0.855, 1.135],
      [0.79, 1.195],
      [0.34, 1.672, 0.03],
    ],
    door = [[0.858, B0], ...pillar, [-0.48, 1.688, 0.03], [-0.52, 1.62], [-0.52, B0]],
    glass = [
      [0.7, 1.198, 0.02],
      [0.7, 1.225, 0.02],
      [0.31, 1.632, 0.04],
      [-0.455, 1.645, 0.04],
      [-0.455, 1.198, 0.03],
    ];
  M.panel(cab, sideP, rnd(door, 0.004), { mat: 'paint', back: true, holes: [rnd(glass)], lines: crease });
  M.panel(
    cab,
    sideP,
    [
      [-0.524, B0],
      [-0.524, 1.688],
      [-0.585, 1.688],
      [-0.63, 1.45],
      [-0.655, 1.15],
      [-0.7, 1.1],
      [-0.7, B0],
    ],
    { mat: 'paint', back: true, lines: crease },
  );
  // the front pillar, between the door and the frame of the screen, seen from outside at a slant
  {
    const door = into(
        SLANT,
        lift(
          cab,
          sideP,
          [
            [0.853, 1.142],
            [0.79, 1.203],
            [0.345, 1.675],
          ],
          0.1,
        ),
      ),
      foot = into(
        SLANT,
        lift(
          cab,
          topP,
          [
            [0.8, 0.97],
            [0.812, 0.985],
          ],
          0.1,
        ),
      );
    M.panel(cab, SLANT, [...door, [door.at(-1)[0], IN[1][1] + 0.001], [IN[0][0], IN[0][1] + 0.001], ...foot], {
      mat: 'paint',
      back: false,
      cell: 0.05,
      gap: 0.0005,
    });
  }
  // side glass in two pieces with a bar between, and rubber round it
  const bar = 0.43,
    yb = 1.505;
  M.as(PART.pane, () => {
    M.panel(
      cab,
      sideP,
      rnd(
        [
          [0.715, 1.19],
          [0.715, 1.23],
          [bar + 0.008, yb + 0.03],
          [bar + 0.008, 1.19],
        ],
        0.012,
      ),
      { mat: 'window', off: -0.016, thick: 0.004, bev: 0.001, cell: 0.3 },
    );
    M.panel(
      cab,
      sideP,
      rnd(
        [
          [bar - 0.008, 1.19],
          [bar - 0.008, yb + 0.048],
          [0.312, 1.642],
          [-0.465, 1.655],
          [-0.465, 1.19],
        ],
        0.02,
      ),
      { mat: 'window', off: -0.016, thick: 0.004, bev: 0.001, cell: 0.3 },
    );
  });
  M.strip(cab, sideP, rnd(glass), { w: 0.02, h: -0.002, mat: 'rubber', closed: true });
  M.strip(
    cab,
    sideP,
    [
      [bar, 1.2],
      [bar, yb + 0.005],
    ],
    { w: 0.022, h: 0.0, off: -0.008, mat: 'black' },
  );
  M.strip(
    cab,
    sideP,
    [
      [0.7, 1.19],
      [-0.47, 1.19],
    ],
    { w: 0.014, h: 0.004, mat: 'chrome' },
  );
  // roof gutter
  M.strip(
    cab,
    sideP,
    [
      [0.845, 1.16],
      [0.79, 1.212],
      [0.34, 1.688],
      [0.28, 1.7],
      [-0.55, 1.703],
      [-0.6, 1.66],
      [-0.625, 1.5],
    ],
    { w: 0.02, h: 0.014, mat: 'paint2', step: 0.05 },
  );
  // handle, lock
  M.box([hw(1.075, -0.4) + 0.022, 1.075, -0.39], [0.016, 0.022, 0.15], 0.007, { mat: 'chrome' });
  M.fine(() => {
    M.box([hw(1.075, -0.33) + 0.008, 1.075, -0.325], [0.02, 0.02, 0.02], 0.004, { mat: 'chrome' });
    M.lathe(
      [
        [0.012, 0],
        [0.011, 0.006],
        [0.0001, 0.006],
      ],
      [hw(1.02, -0.4) + 0.004, 1.02, -0.44],
      { mat: 'chrome', n: 10 },
    );
  });
  // bed
  M.panel(
    bed,
    overP(0.88, 1.05, 0.06),
    [[-0.742, B0], [-0.742, 1.05 + 0.094], [-2.53, 1.05 + 0.094], [-2.53, B0 + 0.03], ...arc(RZ, WR, AR, 180 - a0, a0, 22)].reverse(),
    { mat: 'paint', back: true, lines: crease },
  );
  // top rail and the inside of the bed
  M.box([0.862, 1.108, -1.655], [0.09, 0.022, 1.82], 0.008, { mat: 'paint' });
  M.box([0.825, 0.87, -1.655], [0.02, 0.48, 1.82], 0.004, { mat: 'paint2' });
  M.box([0.72, 0.79, RZ], [0.24, 0.22, 0.86], 0.04, { mat: 'paint2' });
  M.fine(() => {
    for (const z of [-0.95, -1.35, -1.75, -2.15]) M.box([0.812, 0.88, z], [0.014, 0.44, 0.05], 0.004, { mat: 'paint2' });
    for (const z of [-0.9, -1.65, -2.4]) M.box([0.868, 1.105, z], [0.045, 0.04, 0.05], 0.004, { mat: 'dark' });
  });
  // round the wheels
  house(M, 0.42, 0.9, WR, FZ, AR - 0.004);
  house(M, 0.42, 0.9, WR, RZ, AR - 0.004);
  // tail lamp: a tall red box at the corner with white glass below
  {
    const u = tail.at(-2.535),
      o = [
        [0.775, 0.7],
        [u - 0.012, 0.7],
        [u - 0.012, 0.985],
        [0.775, 0.985],
      ],
      w = [
        [0.775, 0.615],
        [u - 0.012, 0.615],
        [u - 0.012, 0.692],
        [0.775, 0.692],
      ];
    M.panel(
      bed,
      tail,
      [
        [0.742, B0 + 0.03],
        [u, B0 + 0.03],
        [u, 1.06],
        [0.742, 1.06],
      ],
      { mat: 'paint', back: true, holes: [rnd([...o.slice(2), ...w.slice(0, 2)], 0.016)] },
    );
    lampBox(M, bed, tail, rnd(o, 0.016), { lens: 'redglass', part: PART.lens + 2, depth: 0.05, bulge: 0.008, back: 'bowl' }, () =>
      M.lit(LAMP.tail, () => {
        const p = bed.hit(tail.ray(0.86, 0.9));
        M.lathe(
          [
            [0.045, 0.0],
            [0.03, -0.02],
            [0.0001, -0.026],
          ],
          [p[0], p[1], p[2] + 0.03],
          { axis: [0.2, 0, -1], mat: 'red', n: 14 },
        );
        M.lit(LAMP.brake, () =>
          M.lathe(
            [
              [0.045, 0.0],
              [0.03, -0.02],
              [0.0001, -0.026],
            ],
            [p[0], p[1] - 0.12, p[2] + 0.03],
            { axis: [0.2, 0, -1], mat: 'red', n: 14 },
          ),
        );
      }),
    );
    lampBox(M, bed, tail, rnd(w, 0.012), { lens: 'clear', part: PART.lens + 2, depth: 0.045, bulge: 0.006, back: 'bowl' });
    M.strip(bed, tail, rnd([...o.slice(2), ...w.slice(0, 2)], 0.016), { w: 0.014, h: 0.01, mat: 'chrome', closed: true });
  }
  // grille with its lamps
  M.whole(() => {
    const u = nose.at(2.457),
      mouth = rnd(
        [
          [-0.8, 0.7],
          [0.8, 0.7],
          [0.8, 0.985],
          [-0.8, 0.985],
        ],
        0.03,
      ),
      lampX = 0.655,
      ly = 0.842;
    M.panel(
      cab,
      nose,
      [
        [-u, 0.6],
        [u, 0.6],
        [u, 1.075],
        [-u, 1.075],
      ],
      { mat: 'paint', holes: [mouth], back: false, thick: 0.05 },
    );
    M.strip(cab, nose, mouth, { w: 0.026, h: 0.012, mat: 'chrome', closed: true });
    M.box([0, 0.84, 2.462], [1.62, 0.31, 0.02], 0.004, { mat: 'dark' });
    M.box([0, 0.8425, 2.53], [0.98, 0.285, 0.012], 0.004, { mat: 'chrome', fine: true });
    // bars standing in front of the dark
    for (let i = 0; i < 6; i++) M.box([0, 0.722 + i * 0.048, 2.548], [1.0, 0.014, 0.03], 0.005, { mat: 'chrome' });
    M.box([0, 0.8425, 2.538], [0.97, 0.262, 0.012], 0.002, { mat: 'dark' });
    for (const x of [-0.333, 0, 0.333]) M.box([x, 0.8425, 2.553], [0.014, 0.27, 0.028], 0.004, { mat: 'chrome' });
    for (const s of [-1, 1]) {
      // the plate the lamp sits in, with a round hole for the bowl: from the back edge over the rim to the edge of the hole
      const n = M.lod ? 24 : 48,
        ring = (f, z) =>
          Array.from({ length: n + 1 }, (_, i) => {
            const a = (i / n) * 2 * Math.PI,
              [x, y] = f(Math.cos(a), Math.sin(a));
            return [s * lampX + x, ly + y, z];
          }),
        square = d => (c, q) => {
          const k = 1 / ((Math.abs(c) / (0.14 - d)) ** 9 + (Math.abs(q) / (0.135 - d)) ** 9) ** (1 / 9);
          return [c * k, q * k];
        };
      M.sheet(
        [
          ring(square(0), 2.4975),
          ring(square(0), 2.524),
          ring(square(0.002), 2.53),
          ring(square(0.008), 2.5325),
          ring((c, q) => [c * 0.12, q * 0.12], 2.5325),
          ring((c, q) => [c * 0.093, q * 0.093], 2.5325),
        ],
        { mat: 'paint2', two: false },
      );
      roundLamp(M, [s * lampX, ly, 2.545], 0.09, [s * 0.02, 0, 1], { part: PART.lens + (s > 0 ? 0 : 1) });
      M.lit(s > 0 ? LAMP.left : LAMP.right, () => M.box([s * lampX, 0.652, 2.536], [0.2, 0.05, 0.03], 0.01, { mat: 'amber' }));
    }
    // bonnet, roof, screens
    const hood = [
      [-0.812, 0.975],
      [0.812, 0.975],
      ...lift(
        cab,
        over,
        [
          [0.985, topV(0.812)],
          [2.45, topV(0.812)],
        ],
        0.2,
      ).map(p => [0.812, p[2]]),
      [0.8, 2.505],
      [0.4, 2.53],
      [0, 2.536],
      [-0.4, 2.53],
      [-0.8, 2.505],
      [-0.812, 2.45],
    ];
    M.panel(cab, topP, rnd(hood, 0.012), {
      mat: 'paint',
      back: true,
      lines: [
        {
          pts: [
            [0.43, 1.05],
            [0.43, 2.48],
          ],
          du: 1,
          dv: 0,
        },
        {
          pts: [
            [-0.43, 1.05],
            [-0.43, 2.48],
          ],
          du: 1,
          dv: 0,
        },
        {
          pts: [
            [-0.78, 2.47],
            [0.78, 2.47],
          ],
          at: [0, 0.03],
        },
      ],
    });
    // air slots in front of the screen
    M.fine(() => {
      for (let i = -9; i <= 9; i++) if (i) M.box([i * 0.062, roof(1.06) + 0.008, 1.075], [0.036, 0.006, 0.05], 0.002, { mat: 'dark' });
    });
    const edge = into(topP, lift(cab, SLANT, IN, 0.09)),
      ring = [...edge, ...edge.map(p => [-p[0], p[1]]).reverse()],
      pane = rnd(
        [
          [-0.735, 0.912],
          [0.735, 0.912],
          [0.612, 0.385],
          [-0.612, 0.385],
        ],
        0.05,
        6,
      ),
      screen = [[-0.8, 0.968], [0.8, 0.968], ...ring];
    M.panel(cab, topP, screen, { mat: 'paint', back: false, holes: [pane], cell: 0.12 });
    M.strip(cab, topP, pane, { w: 0.034, h: 0.006, mat: 'rubber', closed: true });
    M.strip(cab, topP, pane, { w: 0.008, h: 0.009, mat: 'chrome', closed: true });
    M.as(PART.pane + 6, () =>
      M.panel(
        cab,
        topP,
        rnd(
          [
            [-0.745, 0.92],
            [0.745, 0.92],
            [0.622, 0.375],
            [-0.622, 0.375],
          ],
          0.05,
          6,
        ),
        { mat: 'window', off: -0.006, thick: 0.004, bev: 0.001, cell: 0.16 },
      ),
    );
    for (const x of [0.02, 0.62]) wiper(M, cab, topP, [x, 0.93], [x - 0.5, 0.86], { root: [x - 0.02, 0.965] });
    const rx = lift(
      cab,
      sideP,
      [
        [0.335, 1.694],
        [-0.555, 1.696],
      ],
      0.1,
    ).map(p => [p[0], p[2]]);
    M.panel(cab, topP, [...rx, [0.6, -0.605], [-0.6, -0.605], ...rx.map(p => [-p[0], p[1]]).reverse()], { mat: 'paint2', back: true, cell: 0.15 });
    // back wall of the cab with its window
    const w = 0.74,
      hole = rnd(
        [
          [-0.56, 1.24],
          [0.56, 1.24],
          [0.52, 1.6],
          [-0.52, 1.6],
        ],
        0.07,
        6,
      );
    M.panel(
      cab,
      back,
      [
        [-w, 0.72],
        [w, 0.72],
        [w, 1.1],
        [w - 0.02, 1.68],
        [-w + 0.02, 1.68],
        [-w, 1.1],
      ],
      { mat: 'paint', holes: [hole], back: true },
    );
    M.strip(cab, back, hole, { w: 0.03, h: 0.008, mat: 'rubber', closed: true });
    M.as(PART.pane + 7, () =>
      M.panel(
        cab,
        back,
        rnd(
          [
            [-0.57, 1.23],
            [0.57, 1.23],
            [0.53, 1.61],
            [-0.53, 1.61],
          ],
          0.07,
          6,
        ),
        { mat: 'window', off: -0.004, thick: 0.004, bev: 0.001, cell: 0.25 },
      ),
    );
    // tailgate, floor of the bed, front of the bed
    M.panel(
      bed,
      tail,
      [
        [-0.736, 0.6],
        [0.736, 0.6],
        [0.736, 1.1],
        [-0.736, 1.1],
      ],
      { mat: 'paint', back: true },
    );
    M.panel(
      bed,
      tail,
      rnd(
        [
          [-0.62, 0.69],
          [0.62, 0.69],
          [0.62, 0.95],
          [-0.62, 0.95],
        ],
        0.03,
      ),
      { mat: 'paint2', off: 0.003, bev: 0.004, gap: 0.0, thick: 0.004 },
    );
    M.box([0, 1.025, -2.632], [0.2, 0.05, 0.016], 0.01, { mat: 'black' });
    M.box([0, 1.106, -2.592], [1.48, 0.024, 0.05], 0.008, { mat: 'paint' });
    M.box([0, 0.86, -2.565], [1.48, 0.48, 0.02], 0.004, { mat: 'paint2' });
    M.box([0, 0.655, -1.655], [1.66, 0.03, 1.82], 0.004, { mat: 'steel' });
    M.fine(() => {
      for (let i = -5; i <= 5; i++) M.box([i * 0.14, 0.674, -1.655], [0.05, 0.012, 1.8], 0.004, { mat: 'steel' });
    });
    M.box([0, 0.86, -0.77], [1.66, 0.5, 0.03], 0.006, { mat: 'paint2' });
    {
      // the outside of that wall, facing the cab, as wide as the bed is at every height
      const edge = [];
      for (let y = B0 + 0.01; y < 1.1; y += 0.06) edge.push([hw(y, -0.75) - 0.012, y]);
      edge.push([hw(1.1, -0.75) - 0.02, 1.1]);
      M.panel(bed, frontP(-1.2), [...edge, ...edge.map(p => [-p[0], p[1]]).reverse()], { mat: 'paint', back: true, cell: 0.3, gap: 0.001 });
    }
    // bumpers: a bent chrome beam in front, a painted step at the back
    const plan = z0 => {
      const p = [];
      for (let i = -14; i <= 14; i++) {
        const x = (i / 14) * 0.985,
          e = Math.abs(x);
        p.push([x, 0, z0 - 0.05 * (e / 0.985) ** 2 - 0.11 * ss(0.84, 0.99, e) ** 2]);
      }
      return p;
    };
    M.sweep(
      plan(2.665)
        .map(p => [p[0], 0.545, p[2]])
        .reverse(),
      [
        [-0.035, -0.085],
        [0.0, -0.082],
        [0.012, -0.066],
        [0.018, -0.02],
        [0.03, 0.0],
        [0.018, 0.024],
        [0.012, 0.064],
        [0.0, 0.08],
        [-0.035, 0.083],
      ],
      { mat: 'chrome', open: true },
    );
    M.box([0, 0.545, 2.6], [1.7, 0.13, 0.04], 0.01, { mat: 'dark' });
    for (const s of [-1, 1]) {
      M.box([s * 0.42, 0.53, 2.5], [0.07, 0.1, 0.26], 0.01, { mat: 'dark' });
      M.box([s * 0.5, 0.545, 2.688], [0.05, 0.19, 0.035], 0.014, { mat: 'black' });
    }
    M.box([0, 0.5, -2.72], [1.78, 0.17, 0.2], 0.02, { mat: 'white' });
    M.box([0, 0.588, -2.72], [1.74, 0.008, 0.17], 0.003, { mat: 'black' });
    M.fine(() => {
      M.tube(
        [
          [0, 0.46, -2.8],
          [0, 0.46, -2.9],
          [0, 0.5, -2.91],
        ],
        0.018,
        { mat: 'steel' },
      );
      M.lathe(
        [
          [0.0001, 0.05],
          [0.02, 0.044],
          [0.025, 0.025],
          [0.018, 0.004],
          [0.012, 0],
        ].reverse(),
        [0, 0.5, -2.91],
        { axis: [0, 1, 0], mat: 'steel', n: 14 },
      );
    });
    plate(M, [0, 0.51, 2.7], [0, 0, 0], [0.3, 0.15]);
    plate(M, [0, 0.505, -2.826], [0, 0, 0], [0.3, 0.13]);
    // underneath
    M.box([0, 0.42, 0.1], [0.86, 0.14, 4.9], 0.02, { mat: 'dark' });
    M.box([0, 0.55, 0.12], [1.6, 0.14, 1.5], 0.03, { mat: 'dark' });
    M.box([0, 0.72, 1.7], [1.05, 0.62, 1.4], 0.05, { mat: 'dark' });
    M.tube(
      [
        [-0.42, WR, RZ],
        [0.42, WR, RZ],
      ],
      0.045,
      { mat: 'dark' },
    );
    M.tube(
      [
        [-0.42, WR - 0.02, FZ],
        [0.42, WR - 0.02, FZ],
      ],
      0.045,
      { mat: 'dark' },
    );
    M.loft(
      [
        [[-0.17, WR, RZ], 0.05, 0.05, 2],
        [[-0.08, WR, RZ], 0.14, 0.13, 2.2],
        [[0.08, WR, RZ], 0.14, 0.13, 2.2],
        [[0.17, WR, RZ], 0.05, 0.05, 2],
      ],
      { axis: 'x', mat: 'dark', n: 14 },
    );
    M.tube(
      [
        [-0.5, 0.33, 0.6],
        [-0.5, 0.33, -0.9],
        [-0.62, 0.36, -1.1],
        [-0.8, 0.36, -1.2],
      ],
      0.028,
      { mat: 'rust' },
    );
    // inside
    M.box([0, 0.66, 0.1], [1.56, 0.06, 1.55], 0.02, { mat: 'dark' });
    M.box([0, 0.92, -0.56], [1.5, 0.6, 0.06], 0.02, { mat: 'dark' });
    M.loft(
      [
        [[0, 0.62, -0.12], 0.7, 0.26, 6],
        [[0, 0.71, -0.12], 0.72, 0.28, 6],
        [[0, 0.78, -0.12], 0.7, 0.27, 6],
        [[0, 0.8, -0.12], 0.62, 0.2, 6],
      ],
      { mat: 'cloth', n: 26 },
    );
    M.loft(
      [
        [[0, 0.78, -0.38], 0.72, 0.09, 6],
        [[0, 1.08, -0.45], 0.72, 0.08, 6],
        [[0, 1.27, -0.49], 0.7, 0.07, 6],
        [[0, 1.31, -0.5], 0.64, 0.04, 6],
      ],
      { mat: 'cloth', n: 26 },
    );
    M.loft(
      [
        [[-0.76, 1.05, 0.72], 0.12, 0.1, 4],
        [[-0.7, 1.05, 0.7], 0.17, 0.12, 4],
        [[0.7, 1.05, 0.7], 0.17, 0.12, 4],
        [[0.76, 1.05, 0.72], 0.12, 0.1, 4],
      ],
      { mat: 'black', axis: 'x', n: 12 },
    );
    M.box([0.36, 1.16, 0.7], [0.34, 0.07, 0.16], 0.03, { mat: 'black' });
    steering(M, 0.36, 1.09, 0.36, 0.2, 0.5);
    person(M, 0.36, 0.81, -0.22, { hat: 1, hands: [0.14, 1.15, 0.34], lean: 0.2, k: 0.94 });
    person(M, -0.36, 0.81, -0.22, { k: 0.92, hat: 3, shirt: 'coat', partBody: PART.passenger, partHead: PART.head2, lean: 0.24 });
    M.box([0, 1.6, 0.28], [0.22, 0.05, 0.015], 0.008, { mat: 'black' });
    M.box([0.05, 1.22, -0.61], [1.0, 0.02, 0.03], 0.006, { mat: 'wood', fine: true });
    // what lies in the bed: bales of hay, or a dog cage with tools
    M.as(PART.load1, () => {
      const bale = (x, y, z, r = 0, k = 1) => {
        M.box([x, y, z], [0.46 * k, 0.36, 0.92], 0.035, { mat: 'hay', rot: [0, r, 0] });
        M.fine(() => {
          const c = Math.cos(r),
            s = Math.sin(r);
          for (const q of [-0.22, 0.22]) M.box([x + s * q, y, z + c * q], [0.468 * k, 0.366, 0.008], 0.002, { mat: 'rust', rot: [0, r, 0] });
        });
      };
      bale(-0.33, 0.87, -1.3, 0.02);
      bale(0.17, 0.87, -1.28, -0.02);
      bale(-0.32, 0.87, -2.1, -0.03, 0.98);
      bale(0.15, 0.87, -2.08, 0.05);
      bale(-0.02, 1.235, -1.35, 0.08);
      bale(-0.28, 1.235, -2.0, Math.PI / 2 + 0.1);
    });
    M.as(PART.load2, () => {
      const [x0, x1, y0, y1, z0, z1] = [-0.62, 0.3, 0.68, 1.42, -1.62, -0.86];
      for (const x of [x0, x1]) for (const z of [z0, z1]) M.box([x, (y0 + y1) / 2, z], [0.03, y1 - y0, 0.03], 0.004, { mat: 'steel' });
      for (const y of [y0 + 0.02, y1]) {
        for (const x of [x0, x1]) M.box([x, y, (z0 + z1) / 2], [0.03, 0.03, z1 - z0], 0.004, { mat: 'steel' });
        for (const z of [z0, z1]) M.box([(x0 + x1) / 2, y, z], [x1 - x0, 0.03, 0.03], 0.004, { mat: 'steel' });
      }
      M.box([(x0 + x1) / 2, y1 + 0.012, (z0 + z1) / 2], [x1 - x0, 0.012, z1 - z0], 0.003, { mat: 'steel' });
      M.fine(() => {
        for (let i = 1; i < 10; i++)
          for (const z of [z0, z1])
            M.tube(
              [
                [lerp(x0, x1, i / 10), y0, z],
                [lerp(x0, x1, i / 10), y1, z],
              ],
              0.005,
              { mat: 'steel', n: 5, caps: false },
            );
        for (let i = 1; i < 9; i++)
          for (const x of [x0, x1])
            M.tube(
              [
                [x, y0, lerp(z0, z1, i / 9)],
                [x, y1, lerp(z0, z1, i / 9)],
              ],
              0.005,
              { mat: 'steel', n: 5, caps: false },
            );
      });
      // a dog lying in it
      M.loft(
        [
          [[-0.45, 0.78, -1.25], 0.05, 0.06, 2],
          [[-0.35, 0.82, -1.25], 0.13, 0.12, 2.2],
          [[-0.1, 0.84, -1.24], 0.14, 0.14, 2.2],
          [[0.08, 0.86, -1.22], 0.12, 0.14, 2.2],
          [[0.16, 0.9, -1.2], 0.07, 0.08, 2],
        ],
        { mat: 'hair', axis: 'x', n: 12 },
      );
      M.loft(
        [
          [[0.13, 0.98, -1.26], 0.05, 0.05, 2],
          [[0.13, 1.02, -1.18], 0.065, 0.07, 2],
          [[0.13, 1.03, -1.1], 0.06, 0.06, 2],
          [[0.13, 1.0, -1.03], 0.032, 0.032, 2],
          [[0.13, 0.995, -0.96], 0.024, 0.022, 2],
        ],
        { mat: 'hair', axis: 'z', n: 10 },
      );
      // spade, fork, posts, a coil of wire, a box of tools
      M.tube(
        [
          [0.5, 0.72, -0.95],
          [0.58, 0.76, -2.3],
        ],
        0.017,
        { mat: 'wood' },
      );
      M.box([0.58, 0.77, -2.42], [0.2, 0.015, 0.28], 0.004, { mat: 'steel', rot: [0.05, 0, 0.1] });
      M.tube(
        [
          [0.42, 0.72, -0.9],
          [0.44, 0.74, -2.5],
        ],
        0.018,
        { mat: 'wood' },
      );
      for (let i = 0; i < 4; i++)
        M.tube(
          [
            [-0.55 + i * 0.12, 0.73 + (i % 2) * 0.05, -1.72],
            [-0.5 + i * 0.13, 0.74 + (i % 2) * 0.05, -2.52],
          ],
          0.05,
          { mat: 'wood', n: 9 },
        );
      M.box([0.28, 0.78, -2.05], [0.24, 0.2, 0.46], 0.015, { mat: 'red' });
      M.tube(
        Array.from({ length: 20 }, (_, i) => [0.03 + 0.2 * Math.cos(i * 0.314), 0.72, -2.1 + 0.2 * Math.sin(i * 0.314)]),
        0.035,
        { mat: 'steel', closed: true },
      );
    });
  });
  // mirror on a frame of bent rod
  mirror(M, [1.09, 1.3, 0.66], [0.17, 0.2, 0.06], null, { mat: 'chrome', e: 3 });
  M.tube(
    [
      [0.93, 1.13, 0.68],
      [1.06, 1.17, 0.66],
      [1.07, 1.42, 0.65],
      [0.86, 1.5, 0.5],
    ],
    0.009,
    { mat: 'chrome', n: 6 },
  );
  // mud flap, step, rust where it always starts
  M.box([0.84, 0.36, RZ - 0.56], [0.24, 0.34, 0.012], 0.004, { mat: 'rubber' });
  M.box([0.88, 0.4, 0.12], [0.14, 0.05, 1.5], 0.012, { mat: 'black' });
}
export default {
  make,
  wheel: M => wheel(M, { R: WR, w: 0.225, rim: 0.205, style: 'steel', offroad: true, lugs: 26, metal: 'white', slots: 8, nuts: 5 }),
  info: {
    axles: [
      { z: FZ, x: WX, r: WR, steer: 1 },
      { z: RZ, x: WX, r: WR },
    ],
    half: { x: 0.99, z: 2.72 },
    solid: [1.18, 1.8, -2.92, 2.72], // half width with mirrors, height, ends
    height: 1.77,
    mass: 1900,
    lamps: { front: [0.655, 0.842, 2.56], rear: [0.87, 0.85, -2.64] },
    necks: [
      [0.36, 1.36, -0.33],
      [-0.36, 1.35, -0.35],
    ],
    roof: [0.62, 1.76, -0.62, 0.34],
    // paint, what it carries, who sits in it
    variants: [
      { paint: [0.17, 0.27, 0.27, 0.5, 0, 0.55], paint2: [0.56, 0.54, 0.47, 0.5, 0, 0.5], hide: [2, 4, 6], dirt: 1.15 },
      { paint: [0.27, 0.075, 0.045, 0.55, 0, 0.45], paint2: [0.27, 0.075, 0.045, 0.55, 0, 0.45], hide: [5], dirt: 1.25 },
      { paint: [0.44, 0.36, 0.22, 0.5, 0, 0.5], paint2: [0.13, 0.085, 0.05, 0.55, 0, 0.45], hide: [2, 4, 5], dirt: 1.05 },
    ],
  },
};
