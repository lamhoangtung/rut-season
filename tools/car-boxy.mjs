// A square off-roader of the old school that has lived outdoors: steep screen, flat sides, round lamps in a black grille, steel wheels,
// a spare on the tail door and a loaded rack on the roof. This one stands beside the track, so it has nobody in it.
import { body, lerp } from './car-body.mjs';
import { sideP, rearP, rnd, V } from './car-lib.mjs';
import { wheel, roundLamp, plate, PART, LAMP } from './car-parts.mjs';
const { mad } = V;
const FZ = 1.41,
  RZ = -1.35,
  WR = 0.39,
  AR = 0.468,
  B = () => 1.135; // the line under the windows runs level
const s = {
  W: 0.868, FZ, RZ, WR, AR, zf: 2.1, zr: -2.08,
  side: [[0.3, 0.82], [0.42, 0.846, 0.05], [0.56, 0.858, 0.1], [0.985, 0.868, 0.05], [1.03, 0.852, 0.02], [1.13, 0.846, 0.03], [1.78, 0.762, 0.1], [2.0, 0.73]],
  top: [[-2.3, 1.82], [-1.9, 1.842, 0.2], [0.3, 1.85, 0.2], [0.555, 1.808, 0.1], [0.985, 1.19, 0.03], [1.04, 1.178, 0.04], [1.9, 1.135, 0.3], [2.03, 1.115, 0.05], [2.2, 1.04]],
  front: [[0.34, 1.98], [0.44, 2.05, 0.04], [0.68, 2.075, 0.05], [1.06, 2.09, 0.03], [1.14, 2.07, 0.03], [1.3, 1.95]],
  rear: [[0.34, -1.98], [0.46, -2.05, 0.04], [0.62, -2.075, 0.04], [1.1, -2.08, 0.05], [1.74, -2.045, 0.08], [1.95, -2.0]],
  belt: [[-3, B()], [3, B()]],
  cowl: [0.985, 1.19], screenTop: 0.545, sill: 0.475, low: 0.42, clad: 0.052, cladOff: 0.026, chin: 0.46, heel: 0.5, heelTop: 0.6, heelMat: 'black',
  lines: [0.985, 1.03], bow: 0.03, bowP: 3.4, bowR: 0.015, nose: 0.012, tail: 0.006, flare: 0.006, crown: 0.03, hoodCrown: 0.016, edge: 0.05, edgeHood: 0.034,
  rF: 0.035, rR: 0.045, screenBow: 0.02, cowlBow: 0.02,
  // the bonnet has a raised middle
  hood: (z, x) => 0.013 * Math.min(1, Math.max(0, (0.5 - x) * 22)) * Math.min(1, Math.max(0, (z - 1.06) * 14)) * Math.min(1, Math.max(0, (2.0 - z) * 14)),
  ribs: [[0.478, 0.478]],
  dlo: [[0.865, B() + 0.006, 0.012], [0.485, 1.708, 0.05], [0.36, 1.725, 0.04], [-1.9, 1.722, 0.045], [-1.915, B() + 0.006, 0.045]],
  panes: [
    { at: [[0.815, B() + 0.018, 0.015], [0.462, 1.69, 0.04], [0.02, 1.703, 0.025], [0.02, B() + 0.018, 0.025]] },
    { at: [[-0.075, B() + 0.018, 0.025], [-0.075, 1.703, 0.025], [-0.86, 1.701, 0.03], [-0.86, B() + 0.018, 0.03]] },
    { at: [[-0.965, B() + 0.018, 0.035], [-0.965, 1.7, 0.035], [-1.865, 1.698, 0.04], [-1.875, B() + 0.018, 0.04]] },
  ],
  doors: [
    { front: [[0.88, 0.475], [0.88, B()]], rear: [[-0.028, 0.475], [-0.028, B()]], handle: [0.1, 1.075] },
    { front: [[-0.028, 0.475], [-0.028, B()]], rear: [[-0.755, 0.475], [-0.785, 0.58], [-0.86, 0.74], [-0.912, 0.83], [-0.915, B()]], handle: [-0.79, 1.075] },
  ],
  foot: [[0.9, B() + 0.02]],
  footTop: [[0.878, B() + 0.004]],
  handles: 'black',
  lead: [[0, 1.092], [0.4, 1.092]],
  lampF: { top: [[0.712, 1.076], [0.77, 1.074], [0.872, 1.07]], bottom: [[0.872, 0.96], [0.77, 0.96], [0.712, 0.96]], wing: 1, r: 0.014, lens: 'amberglass', glow: LAMP.left, back: 'bowl', eyes: [[0.752, 1.017, 0.03, 'turn']] },
  mouths: [
    {
      at: [[0, 0.775], [0.705, 0.775], [0.705, 1.052], [0, 1.052]], r: 0.02, rim: 0.016, rimMat: 'black', deep: 0.085, back: 'black',
      bars(M, S, nose) {
        const at = y => S.hit(nose.ray(0, y))[2];
        for (let i = 0; i < 6; i++) M.box([0, 0.808 + i * 0.043, at(0.9) - 0.022], [0.83, 0.017, 0.03], 0.005, { mat: 'steel' });
        for (const x of [-0.425, -0.14, 0.14, 0.425]) M.box([x, 0.914, at(0.9) - 0.03], [0.014, 0.262, 0.04], 0.004, { mat: 'black' });
      },
    },
  ],
  bumpF: 30, bumpR: 34,
  hatch: [[0.625, 0.735, 0.02], [1.1, 0.74, 0.05], [1.775, 0.66]],
  tailWrap: 0.06,
  lampR: { top: [[0.752, 0.985], [{ z: -2.0 }, 0.985]], bottom: [[{ z: -2.0 }, 0.69], [0.752, 0.69]], r: 0.012 },
  rearWin: [[0, 1.2], [0.615, 1.2], [0.565, 1.665], [0, 1.67]], rearMat: 'window',
  plateF: 0, plateR: 0, pipe: [-0.62, 0.36], engine: 0.7,
  rows: [0.02, -0.86], seatY: 0.74, seatX: 0.38, wheelY: 1.12, floor: 0.52, dash: 0.75, wheelTilt: 0.55, people: false,
  mirror: [0.985, 1.24, 0.72], mirrorSize: [0.17, 0.21, 0.09], mirrorMat: 'black',
  wipers: [[0.52, 0.06], [-0.04, -0.52]],
  sides(M, o) {
    const { S } = o,
      on = (z, y, w = 0) => { const p = S.hit(sideP.ray(z, y)); return mad(p, S.N(p), w); },
      edge = z => S.hit(o.over.ray(...o.E(z)));
    // two stripes from another decade along the side, cut at the shut lines
    const band = (a, b) => {
      M.panel(S, sideP, [[a, 0.9], [a, 0.962], [b, 0.962], [b, 0.9]], { mat: 'paint2', off: 0.0012, thick: 0.001, bev: 0.0005, gap: 0.0045 });
      M.panel(S, sideP, [[a, 0.872], [a, 0.888], [b, 0.888], [b, 0.872]], { mat: 'paint2', off: 0.0012, thick: 0.001, bev: 0.0005, gap: 0.0045 });
    };
    band(0.88, -0.028);
    band(-0.028, -0.915);
    // rain gutter: down the front pillar, along the roof
    const gut = [];
    for (let i = 0; i <= 7; i++) gut.push(edge(lerp(0.955, 0.56, i / 7)));
    for (let i = 0; i <= 14; i++) gut.push(edge(lerp(0.5, -1.99, i / 14)));
    M.tube(gut.map(p => [p[0] + 0.012, p[1] + 0.002, p[2]]), 0.0125, { mat: 'paint', n: 7 });
    // hinges outside, on both doors
    for (const z of [0.875, -0.033]) for (const y of [0.66, 1.05]) {
      const p = on(z, y);
      M.box([p[0] + 0.006, y, z], [0.022, 0.055, 0.075], 0.006, { mat: 'paint' });
      M.fine(() => M.tube([[p[0] + 0.016, y - 0.034, z - 0.002], [p[0] + 0.016, y + 0.034, z - 0.002]], 0.009, { mat: 'steel', n: 8 }));
    }
    // step under the doors, on brackets
    M.box([0.885, 0.4, 0.0], [0.17, 0.028, 1.6], 0.01, { mat: 'black' });
    M.fine(() => { for (let i = 0; i < 18; i++) M.box([0.89, 0.416, -0.72 + i * 0.085], [0.11, 0.008, 0.03], 0.003, { mat: 'steel' }); });
    for (const z of [-0.62, 0.62]) M.box([0.76, 0.42, z], [0.2, 0.05, 0.05], 0.01, { mat: 'black' });
    // mud flaps
    M.box([0.79, 0.4, FZ - AR - 0.055], [0.23, 0.2, 0.012], 0.004, { mat: 'rubber' });
    M.box([0.79, 0.36, RZ - AR - 0.05], [0.23, 0.3, 0.012], 0.004, { mat: 'rubber' });
    // headlamps, and a pair of old fog lamps on the bumper
    const f = S.hit(o.nose.ray(0.565, 0.915));
    roundLamp(M, [0.565, 0.915, f[2] - 0.006], 0.092, [0, 0, 1], { ring: 'chrome', part: PART.lens });
    roundLamp(M, [0.44, 0.755, 2.255], 0.068, [0, 0, 1], { ring: 'black', part: PART.lens + 4, lamp: 0 });
    M.lathe([[0.07, -0.01], [0.074, -0.03], [0.055, -0.06], [0.0001, -0.07]], [0.44, 0.755, 2.255], { axis: [0, 0, 1], mat: 'black', n: 18 });
    M.tube([[0.44, 0.69, 2.225], [0.44, 0.65, 2.19]], 0.01, { mat: 'black', n: 6 });
    // corner of the rear bumper with its reflector
    M.box([0.66, 0.565, -2.19], [0.36, 0.13, 0.16], 0.014, { mat: 'steel' });
    M.box([0.72, 0.565, -2.273], [0.14, 0.05, 0.006], 0.002, { mat: 'red' });
    // boards for deep sand along the side of the rack
    M.as(PART.load2, () => {
      for (const x of [0.722, 0.742]) M.box([x, 1.985, -0.62], [0.012, 0.23, 1.24], 0.004, { mat: 'steel' });
      M.fine(() => { for (let i = 0; i < 11; i++) for (const y of [1.93, 2.04]) M.box([0.7492, y, -1.16 + i * 0.108], [0.002, 0.052, 0.062], 0.0008, { mat: 'dark' }); });
    });
  },
  tailMore(M, S, back) {
    // the spare on a swinging frame, a short ladder beside it, the plate moved to the other side
    const c = [-0.12, 1.0, -2.12];
    M.box([c[0], c[1], -2.1], [0.3, 0.3, 0.06], 0.012, { mat: 'black' });
    M.box([-0.44, 0.93, -2.096], [0.62, 0.05, 0.035], 0.008, { mat: 'black' });
    M.as(PART.load3, () => M.moved(([x, y, z], [a, b, d]) => [[c[0] + z, c[1] + y, c[2] - 0.125 - x], [d, b, -a]], () => wheel(M, { ...tyre, lugs: 24 })));
    M.tube([[0.5, 0.86, -2.085], [0.5, 0.88, -2.14], [0.5, 1.62, -2.115], [0.5, 1.68, -2.05]], 0.012, { mat: 'steel', n: 7 });
    M.tube([[0.68, 0.86, -2.085], [0.68, 0.88, -2.14], [0.66, 1.62, -2.115], [0.655, 1.68, -2.05]], 0.012, { mat: 'steel', n: 7 });
    for (let i = 0; i < 4; i++) M.tube([[0.5, 0.96 + i * 0.2, -2.138 + i * 0.006], [0.675 - i * 0.004, 0.96 + i * 0.2, -2.138 + i * 0.006]], 0.011, { mat: 'steel', n: 7 });
    M.box([-0.6, 0.76, -2.088], [0.05, 0.12, 0.03], 0.01, { mat: 'black' });
  },
  more(M, o) {
    const { S, top } = o,
      y = top(-0.6);
    // steel bumpers: a square front one with towing eyes, a flat step behind
    const bar = [[0.905, 2.02], [0.902, 2.075], [0.882, 2.13], [0.84, 2.172], [0.78, 2.186], [0.4, 2.19], [0, 2.19], [-0.4, 2.19], [-0.78, 2.186], [-0.84, 2.172], [-0.882, 2.13], [-0.902, 2.075], [-0.905, 2.02]];
    M.sweep(bar.map(([x, z]) => [x, 0.575, z]), [[-0.02, -0.078], [0.062, -0.078], [0.08, -0.06], [0.08, 0.06], [0.062, 0.078], [-0.02, 0.078]], { mat: 'steel', crease: 30 });
    for (const x of [-0.34, 0.34]) {
      M.box([x, 0.575, 2.272], [0.05, 0.09, 0.03], 0.008, { mat: 'black' });
      M.tube(Array.from({ length: 14 }, (_, i) => { const a = (2 * Math.PI * i) / 14; return [x, 0.55 + Math.cos(a) * 0.036, 2.3 + Math.sin(a) * 0.034]; }), 0.0085, { mat: 'rust', n: 6, closed: true });
    }
    plate(M, [0, 0.575, 2.272], [0, 0, 0], [0.36, 0.105]);
    M.box([0, 0.565, -2.19], [0.98, 0.13, 0.16], 0.014, { mat: 'steel' });
    plate(M, [0.0, 0.565, -2.276], [0, 0, 0], [0.36, 0.105]);
    M.box([0, 0.46, -2.21], [0.08, 0.07, 0.18], 0.01, { mat: 'dark' });
    M.tube([[0, 0.49, -2.29], [0, 0.535, -2.3]], [0.014, 0.024], { mat: 'chrome', n: 10 });
    // air intake up the right front pillar
    const pil = z => S.hit(o.over.ray(...o.E(z))),
      a = pil(0.93),
      b = pil(0.6);
    M.as(PART.load4, () => {
      M.box([-0.875, 1.08, 1.2], [0.05, 0.13, 0.24], 0.02, { mat: 'black' });
      M.tube([[-0.88, 1.08, 1.22], [-0.892, 1.12, 1.08], [-a[0] - 0.05, a[1] + 0.02, a[2] + 0.045], [-b[0] - 0.045, b[1] + 0.02, b[2] + 0.05], [-b[0] - 0.04, b[1] + 0.15, b[2] + 0.0]], 0.034, { mat: 'black', n: 12 });
      M.box([-b[0] - 0.04, b[1] + 0.21, b[2] + 0.02], [0.085, 0.13, 0.12], 0.024, { mat: 'black' });
      M.box([-b[0] - 0.04, b[1] + 0.21, b[2] + 0.082], [0.06, 0.09, 0.006], 0.004, { mat: 'dark' });
    });
    // aerial on the left wing
    M.tube([[0.74, 1.14, 1.1], [0.78, 1.78, 0.98]], [0.004, 0.0022], { mat: 'black', n: 5 });
    M.lathe([[0.014, 0], [0.012, 0.02], [0.0001, 0.03]], [0.74, 1.142, 1.1], { axis: [0, 1, 0], mat: 'black', n: 10 });
    // washers, vents and catches on the bonnet
    M.fine(() => {
      for (const q of [1, -1]) {
        M.box([q * 0.62, top(1.18) - 0.002, 1.18], [0.17, 0.008, 0.1], 0.003, { mat: 'black' });
        for (let i = 0; i < 4; i++) M.box([q * 0.62, top(1.18) + 0.004, 1.145 + i * 0.024], [0.15, 0.006, 0.01], 0.002, { mat: 'dark' });
        M.box([q * 0.55, top(2.0) + 0.004, 2.01], [0.04, 0.02, 0.07], 0.006, { mat: 'black' });
      }
    });
    // stickers people put on over the years, on the last side window and the tail
    const back = rearP(-1.2);
    M.fine(() => {
      const st = (pj, P, mat) => M.panel(S, pj, P, { mat, off: 0.0014, thick: 0.001, bev: 0.0004, gap: 0 }),
        disc = (u, v, r) => Array.from({ length: 16 }, (_, i) => [u + r * Math.cos((i * Math.PI) / 8), v + r * Math.sin((i * Math.PI) / 8)]);
      st(sideP, disc(-1.72, 1.27, 0.055), 'amber');
      st(sideP, [[-1.755, 1.245], [-1.72, 1.3], [-1.7, 1.272], [-1.69, 1.284], [-1.67, 1.245]], 'dark');
      st(sideP, rnd([[-1.6, 1.225], [-1.45, 1.225], [-1.45, 1.29], [-1.6, 1.29]], 0.012), 'blue');
      st(back, rnd([[0.2, 0.74], [0.36, 0.74], [0.36, 0.8], [0.2, 0.8]], 0.01), 'red');
      st(back, disc(-0.655, 1.08, 0.045), 'white');
    });
    // what one sees through the windows: the dog's blanket, a paper cup, maps on the dash
    M.loft([[[0.1, 0.88, -0.84], 0.62, 0.23, 4], [[0.1, 0.91, -0.83], 0.63, 0.24, 4], [[0.1, 0.918, -0.84], 0.55, 0.2, 3]], { mat: 'canvas', n: 18 });
    M.lathe([[0.03, 0], [0.041, 0.1], [0.038, 0.102], [0.0001, 0.09]], [0.12, 1.215, 0.76], { axis: [0, 1, 0], mat: 'white', n: 14 });
    M.box([-0.4, 1.225, 0.74], [0.3, 0.012, 0.2], 0.003, { mat: 'plate', rot: [0.04, 0.3, 0] });
    // ---- the rack
    const R0 = y + 0.1,
      R1 = y + 0.205,
      hw = 0.665,
      z0 = -1.86,
      z1 = 0.22,
      loop = h => [[hw - 0.07, h, z1], [hw, h, z1 - 0.07], [hw, h, z0 + 0.07], [hw - 0.07, h, z0], [-hw + 0.07, h, z0], [-hw, h, z0 + 0.07], [-hw, h, z1 - 0.07], [-hw + 0.07, h, z1]],
      long = P => P.flatMap((p, i) => { const q = P[(i + 1) % P.length], n = Math.hypot(p[0] - q[0], p[2] - q[2]) > 0.3 ? 3 : 1; return Array.from({ length: n }, (_, k) => p.map((v, j) => lerp(v, q[j], k / n))); });
    for (const h of [R0, R1]) M.tube(long(loop(h)), 0.0135, { mat: 'black', n: 8, closed: true });
    for (let i = 0; i < 6; i++) {
      const z = lerp(z1 - 0.08, z0 + 0.08, i / 5);
      for (const q of [1, -1]) M.tube([[q * hw, R0, z], [q * hw, R1, z]], 0.01, { mat: 'black', n: 6 });
      if (i % 5 === 0 || i === 2 || i === 3) for (const q of [1, -1]) M.box([q * (hw + 0.045), y + 0.03, z], [0.07, 0.15, 0.045], 0.008, { mat: 'black', rot: [0, 0, q * 0.5] });
    }
    for (const x of [-0.36, 0, 0.36]) for (const z of [z0, z1]) M.tube([[x, R0, z], [x, R1, z]], 0.01, { mat: 'black', n: 6 });
    for (let i = 0; i < 11; i++) M.box([0, R0 + 0.004, lerp(z1 - 0.1, z0 + 0.1, i / 10)], [hw * 2, 0.012, 0.055], 0.004, { mat: 'black' });
    M.as(PART.load1, () => {
      const f = R0 + 0.012;
      // a chest of boards
      for (let i = 0; i < 3; i++) for (const [cz, d] of [[0.06, 0.018], [-0.36, 0.018]]) M.box([-0.33, f + 0.045 + i * 0.088, cz], [0.54, 0.08, d], 0.004, { mat: 'wood' });
      for (let i = 0; i < 3; i++) for (const q of [-0.6, -0.06]) M.box([q, f + 0.045 + i * 0.088, -0.15], [0.018, 0.08, 0.4], 0.004, { mat: 'wood' });
      M.box([-0.33, f + 0.13, -0.15], [0.52, 0.22, 0.38], 0.03, { mat: 'canvas' });
      // two cans standing on their side, pressed with a cross
      for (const [x, m] of [[0.2, 'coat'], [0.43, 'coat']]) {
        M.box([x, f + 0.175, -0.13], [0.165, 0.34, 0.45], 0.03, { mat: m });
        M.fine(() => { for (const q of [0.55, -0.55]) for (const w of [1, -1]) M.box([x + w * 0.083, f + 0.175, -0.13], [0.008, 0.032, 0.42], 0.003, { mat: m, rot: [q, 0, 0] }); });
        for (const q of [-0.05, 0, 0.05]) M.tube([[x + q, f + 0.33, -0.02], [x + q, f + 0.375, -0.04], [x + q, f + 0.375, -0.2], [x + q, f + 0.33, -0.22]], 0.008, { mat: m, n: 6 });
        M.lathe([[0.026, 0], [0.026, 0.03], [0.0001, 0.034]], [x, f + 0.335, 0.05], { axis: [0, 1, 0.3], mat: 'black', n: 10 });
      }
      // a tarpaulin rolled round the tent, tied down
      const lump = (z, k, dx = 0, dy = 0) => [[dx - 0.02, f + 0.13 * k + dy, z], 0.54 * (0.86 + 0.14 * k), 0.135 * k, 2.9];
      M.loft([lump(-0.52, 0.72), lump(-0.56, 0.95, 0.01), lump(-0.7, 1.08, -0.01, 0.004), lump(-0.8, 1.0, 0.0), lump(-0.95, 1.12, 0.015, 0.005), lump(-1.1, 1.05, 0.0, 0), lump(-1.2, 0.98, -0.01), lump(-1.34, 1.06, 0.01), lump(-1.44, 0.92), lump(-1.48, 0.66)].map(r => r), { mat: 'canvas', axis: 'z', n: 26 });
      for (const [z, k] of [[-0.8, 1.0], [-1.2, 0.98]]) M.tube(Array.from({ length: 11 }, (_, i) => { const t = (i / 10) * Math.PI, c = Math.cos(t), q = Math.sin(t); return [-0.02 + 0.56 * Math.sign(c) * Math.abs(c) ** 0.69, f + 0.13 * k + 0.146 * k * q ** 0.69, z + 0.006 * Math.sin(i * 2)]; }), 0.007, { mat: 'amber', n: 5 });
      // a coil of rope
      for (let i = 0; i < 3; i++) M.tube(Array.from({ length: 20 }, (_, k) => { const t = (k / 20) * 2 * Math.PI, r = 0.125 - 0.012 * i; return [0.3 + r * Math.cos(t), f + 0.02 + 0.021 * i, -1.67 + r * Math.sin(t)]; }), 0.012, { mat: 'hay', n: 6, closed: true });
    });
    // spade along the right side of the rack
    M.tube([[-0.71, R1 - 0.03, 0.05], [-0.71, R1 - 0.03, -1.05]], 0.016, { mat: 'wood', n: 8 });
    M.loft([[[-0.715, R1 - 0.03, -1.03], 0.012, 0.03, 3], [[-0.72, R1 - 0.03, -1.12], 0.011, 0.095, 3], [[-0.722, R1 - 0.03, -1.3], 0.009, 0.092, 3], [[-0.722, R1 - 0.03, -1.4], 0.006, 0.02, 2.4]], { mat: 'steel', axis: 'z', n: 12 });
    // underneath: axles with their differentials, springs
    for (const [z, x] of [[FZ, 0.12], [RZ, 0.12]]) {
      M.tube([[-0.7, WR, z], [0.7, WR, z]], 0.045, { mat: 'dark', n: 10 });
      M.loft([[[x - 0.16, WR, z], 0.05, 0.05, 2], [[x - 0.07, WR, z], 0.13, 0.13, 2.2], [[x + 0.07, WR, z], 0.13, 0.13, 2.2], [[x + 0.16, WR, z], 0.05, 0.05, 2]], { axis: 'x', mat: 'dark', n: 14 });
      for (const q of [0.52, -0.52]) M.box([q, WR - 0.06, z], [0.07, 0.04, 0.95], 0.012, { mat: 'dark' });
    }
  },
};
const tyre = { R: WR, w: 0.232, rim: 0.215, style: 'steel', metal: 'white', offroad: true, lugs: 26, lugTurn: 0.17, lugLong: 0.7, slots: 8, nuts: 5, capMat: 'black', dish: 0.2 };
const o = body(s);
export default {
  make: o.make,
  wheel: M => wheel(M, tyre),
  info: {
    axles: [{ z: FZ, x: 0.755, r: WR, steer: 1 }, { z: RZ, x: 0.755, r: WR }],
    half: { x: 0.98, z: 2.28 },
    solid: [1.14, 2.3, -2.42, 2.3],
    height: 2.1, mass: 1950,
    lamps: { front: [0.565, 0.915, 2.1], rear: [0.8, 0.84, -2.08] },
    necks: [[0.38, 1.35, -0.1], [-0.38, 1.35, -0.1]],
    wipe: [1.24, 0.02, 0.52, 0.5],
    dirtTop: 1.15,
    variants: [
      { paint: [0.58, 0.55, 0.47, 0.5, 0, 0.5, 1, 1], paint2: [0.36, 0.13, 0.035, 0.55, 0, 0.3], coat: [0.075, 0.085, 0.045, 0.6], dirt: 1.2 },
    ],
  },
};
