// The truck of the people who look after the land: tall bonnet, long cab, open bed with a tool chest, warning lights on the roof.
// A plain coloured band is all the marking it has.
import { body, lerp } from './car-body.mjs';
import { skin, sideP, topP, overP, wrapP, rnd, arc, lift, into } from './car-lib.mjs';
import { wheel, lampBox, plate, PART, LAMP } from './car-parts.mjs';
const FZ = 1.86,
  RZ = -1.76,
  WR = 0.395,
  AR = 0.48,
  CAB = -0.62, // back wall of the cab
  RAIL = 1.245,
  B = z => 1.2 + 0.004 * z;
const s = {
  W: 0.985, FZ, RZ, WR, AR, zf: 2.74, zr: -2.92,
  side: [[0.24, 0.85], [0.38, 0.925, 0.06], [0.6, 0.945, 0.1], [0.98, 0.978, 0.2], [1.14, 0.968, 0.04], [1.24, 0.93, 0.04], [1.82, 0.735, 0.12, 0.01], [2.1, 0.62]],
  top: [[-3, 1.86], [-0.5, 1.88, 0.3], [0.45, 1.88, 0.3], [1.36, 1.275, 0.06], [1.44, 1.262, 0.05], [2.35, 1.2, 0.3], [2.68, 1.09, 0.08], [2.8, 0.9]],
  front: [[0.24, 2.5], [0.34, 2.68, 0.05], [0.6, 2.74, 0.05], [0.72, 2.7, 0.03], [1.06, 2.665, 0.06], [1.18, 2.56, 0.05], [1.35, 2.3]],
  rear: [[0.2, CAB], [1.2, CAB, 0.1], [1.95, CAB + 0.09]],
  belt: [[-3, B(-3)], [3, B(3)]],
  cowl: [1.36, 1.275], screenTop: 0.52, sill: 0.45, low: 0.38, clad: 0, chin: 0.32,
  bed: { cab: CAB, roof: CAB + 0.15 },
  lines: [0.98], bow: 0.13, bowP: 3.2, bowR: 0.02, nose: 0.04, tail: 0.03, flare: 0.03, crown: 0.05, hoodCrown: 0.03, edge: 0.07,
  hood: (z, x) => 0.018 * Math.min(1, Math.max(0, (0.5 - x) * 12)) * Math.min(1, Math.max(0, (z - 1.4) * 5)),
  dlo: [[1.14, B(1.14) + 0.006, 0.01], [0.5, 1.735, 0.06], [-0.1, 1.76, 0.3], [-0.42, 1.752, 0.06], [-0.46, B(-0.46) + 0.006, 0.04]],
  panes: [
    { at: [[1.08, B(1.08) + 0.016, 0.01], [0.49, 1.716, 0.04], [0.16, 1.74, 0.02], [0.16, B(0.16) + 0.016, 0.02]] },
    { at: [[0.07, B(0.07) + 0.016, 0.03], [0.07, 1.738, 0.03], [-0.39, 1.733, 0.05], [-0.43, B(-0.43) + 0.016, 0.03]], mat: 'privacy' },
  ],
  doors: [
    { front: [[1.24, 0.46], [1.24, 0.8], [1.18, B(1.18)]], rear: [[0.115, 0.46], [0.115, B(0.115)]], handle: [0.27, 1.03] },
    { front: [[0.115, 0.46], [0.115, B(0.115)]], rear: [[-0.51, 0.46], [-0.51, B(-0.51)]], handle: [-0.38, 1.03] },
  ],
  foot: [[1.22, B(1.22) + 0.02]],
  footTop: [[1.182, B(1.182) + 0.004]],
  handles: 'black',
  lead: [[0, 1.09], [0.5, 1.088]],
  lampF: { top: [[0.62, 1.075], [0.8, 1.078], [{ z: 2.44 }, 1.08]], bottom: [[{ z: 2.46 }, 0.8], [0.84, 0.79], [0.62, 0.79]], wing: 1, r: 0.02, back: 'black', eyes: [[0.74, 0.99, 0.052, 'eye'], [0.74, 0.865, 0.05, 'low'], [0.885, 0.9, 0.034, 'turn']] },
  mouths: [
    { at: [[0, 0.77], [0.575, 0.77], [0.575, 1.045], [0, 1.05]], r: 0.03, rim: 0.03, rimMat: 'black', deep: 0.06, bars(M, S, nose) { for (let i = 0; i < 3; i++) M.strip(S, nose, [[-0.56, 0.835 + i * 0.075], [0, 0.835 + i * 0.075], [0.56, 0.835 + i * 0.075]], { w: 0.026, h: 0.01, off: -0.02, mat: 'steel' }); } },
    { at: [[0, 0.42], [0.45, 0.42], [0.48, 0.56], [0, 0.565]], r: 0.03, deep: 0.05, bars(M, S, nose) { for (const y of [0.47, 0.515]) M.strip(S, nose, [[-0.45, y], [0, y], [0.45, y]], { w: 0.014, h: 0.006, off: -0.02, mat: 'black' }); } },
    { at: [[0.66, 0.46], [0.84, 0.46], [0.84, 0.56], [0.66, 0.56]], r: 0.03, pair: 1, deep: 0.04 },
  ],
  lip: [1.02, 0.4],
  bumpF: 34,
  lampR: { top: [[0.8, 1.1], [0.95, 1.1]], bottom: [[0.95, 0.8], [0.8, 0.8]] },
  plateF: 0.64,
  rows: [0.28, -0.32], seatY: 0.72, seatX: 0.42, wheelY: 1.13, floor: 0.5, dash: 1.06, people: [1, 1],
  mirror: [1.13, 1.32, 1.05], mirrorSize: [0.2, 0.24, 0.12], mirrorMat: 'black',
  rearEnd,
  sides(M, o) {
    // a coloured band along the side, cut at the shut lines
    const band = (S, a, b) => M.panel(S, sideP, [[a, 0.99], [a, 1.1], [b, 1.1], [b, 0.99]], { mat: 'paint2', off: 0.0012, thick: 0.001, bev: 0.0005, gap: 0.0045 });
    band(o.S, 2.36, 1.215);
    band(o.S, 1.205, 0.115);
    band(o.S, 0.115, -0.51);
    band(o.S, -0.515, CAB + 0.073);
    band(BED, CAB - 0.055, -2.7);
    // step along the sill
    M.tube([[0.93, 0.4, 1.14], [1.0, 0.385, 1.05], [1.0, 0.385, -0.4], [0.93, 0.4, -0.5]], 0.038, { mat: 'black', n: 10, flat: 0.7 });
  },
  more(M, o) {
    const y = o.top(0.05) - 0.01;
    // warning lights across the roof: two coloured halves, a clear middle
    for (const x of [-0.42, 0.42]) M.box([x, y + 0.02, 0.05], [0.05, 0.07, 0.14], 0.01, { mat: 'black' });
    M.box([0, y + 0.062, 0.05], [1.22, 0.028, 0.27], 0.01, { mat: 'black' });
    const dome = (x0, x1, mat, lamp) => M.lit(lamp, () => M.loft([[[x0, y + 0.105, 0.05], 0.115, 0.036, 3], [[x1, y + 0.105, 0.05], 0.115, 0.036, 3]], { mat, axis: 'x', n: 16 }));
    dome(-0.6, -0.16, 'amber', LAMP.blueR);
    dome(0.16, 0.6, 'amber', LAMP.blueL);
    dome(-0.155, 0.155, 'white', 0);
    M.box([0, y + 0.148, 0.05], [1.2, 0.012, 0.2], 0.004, { mat: 'black' });
    M.tube([[-0.5, y - 0.02, -0.38], [-0.5, y + 0.5, -0.42]], 0.003, { mat: 'black', n: 4 });
    // spade and rake handles standing in a rack behind the cab, and a row of cones
    M.as(PART.load1, () => {
      M.box([0, RAIL + 0.05, CAB - 0.2], [1.72, 0.05, 0.05], 0.01, { mat: 'black' });
      for (const q of [-0.84, 0.84]) M.box([q, RAIL + 0.32, CAB - 0.2], [0.05, 0.6, 0.05], 0.01, { mat: 'black' });
      M.box([0, RAIL + 0.62, CAB - 0.2], [1.72, 0.05, 0.05], 0.01, { mat: 'black' });
      M.fine(() => { for (let i = -5; i <= 5; i++) M.tube([[i * 0.14, RAIL + 0.06, CAB - 0.2], [i * 0.14, RAIL + 0.61, CAB - 0.2]], 0.006, { mat: 'black', n: 5, caps: false }); });
      for (let i = 0; i < 3; i++) M.lathe([[0.15, 0], [0.15, 0.02], [0.1, 0.022], [0.075, 0.18], [0.045, 0.36], [0.022, 0.5], [0.0001, 0.5]], [0.5, 0.79 + i * 0.07, -1.5], { axis: [0, 1, 0], mat: i % 2 ? 'amber' : 'amber', n: 16 });
      M.tube([[-0.55, 0.86, -1.3], [-0.5, 0.95, -2.75]], 0.018, { mat: 'wood' });
      M.box([-0.5, 0.96, -2.3], [0.22, 0.02, 0.3], 0.005, { mat: 'steel' });
      M.box([-0.2, 0.94, -2.15], [0.42, 0.3, 0.62], 0.04, { mat: 'canvas' });
    });
  },
};
const o = body(s),
  BED = skin({ hw: o.hw, top: () => RAIL, zf: () => CAB - 0.035, zr: (y, x) => -2.92 + 0.02 * (x / 0.98) ** 2, rT: 0.03, rF: 0.01, rR: 0.05 }),
  tail = wrapP(0.88, -2.82, 0.09, -1),
  back = wrapP(0.78, CAB + 0.12, 0.09, -1);
function rearEnd(M) {
  const Y0 = s.sill,
    a0 = (Math.asin((Y0 - WR) / AR) * 180) / Math.PI,
    top = RAIL - 0.055,
    R = 0.055,
    over = overP(0.875, top, R),
    v = top + R * (Math.PI / 2) + 0.035,
    lines = [{ pts: [[-3, 0.98], [3, 0.98]] }];
  M.panel(BED, over, [[CAB - 0.045, Y0], [CAB - 0.045, v], [-2.83, v], [-2.83, Y0 + 0.02], ...arc(RZ, WR, AR, 180 - a0, a0, 22)], { mat: 'paint', back: true, lines });
  M.box([0.86, RAIL - 0.004, -1.78], [0.13, 0.024, 2.2], 0.009, { mat: 'black' });
  M.box([0.825, 0.98, -1.78], [0.02, 0.54, 2.2], 0.004, { mat: 'black' });
  M.box([0.72, 0.9, RZ], [0.24, 0.26, 0.92], 0.05, { mat: 'black' });
  // the rounded corner of the cab, from the back wall to the side
  // (the cab gets narrower towards the roof, so the view turns about a line that leans with it)
  const wall = y => CAB + 0.12 * Math.max(0, y - 1.2),
    cx = y => o.hw(y, CAB + 0.15) - 0.09,
    q = 0.09 * (Math.PI / 2),
    turn = {
      ray(a, y) {
        const x = cx(y),
          z = wall(y) + 0.1,
          t = a / 0.09;
        return a <= 0 ? [x + a, y, z, 0, 0, -1] : a < q ? [x, y, z, Math.sin(t), 0, -Math.cos(t)] : [0, y, z + a - q, 1, 0, 0];
      },
      inv(p) {
        const x = p[0] - cx(p[1]),
          z = wall(p[1]) + 0.1 - p[2];
        return [x <= 0 ? x : z <= 0 ? q - z : 0.09 * Math.atan2(x, z), p[1]];
      },
    },
    side = into(turn, lift(o.S, sideP, Array.from({ length: 9 }, (_, i) => (y => [wall(y) + 0.068, y])(lerp(Y0, o.yc(o.zR) + 0.02, i / 8))), 0.2)),
    inner = into(turn, lift(o.S, back, [[0.8, Y0], [0.8, 1.15], [0.735, 1.75]], 0.2));
  M.panel(o.S, turn, [...side, ...inner.reverse()], { mat: 'paint', back: true, gap: 0.0006, bev: 0.0015, cell: 0.045 });
  const band = y => into(turn, lift(o.S, sideP, [[CAB + 0.069, y]]))[0][0];
  M.panel(o.S, turn, [[0.004, 0.99], [0.004, 1.1], [band(1.1), 1.1], [band(0.99), 0.99]], { mat: 'paint2', off: 0.0022, thick: 0.002, bev: 0.0005, gap: 0.0005, cell: 0.02 });
  // tail lamp, tall, round the corner
  const u = tail.at(-2.8),
    lamp = rnd([[0.785, 0.82], [u - 0.012, 0.82], [u - 0.012, 1.14], [0.785, 1.14]], 0.02);
  M.panel(BED, tail, [[0.768, Y0 + 0.14], [u, Y0 + 0.14], [u, RAIL - 0.03], [0.768, RAIL - 0.03]], { mat: 'paint', back: true, holes: [lamp] });
  lampBox(M, BED, tail, lamp, { lens: 'redglass', part: PART.lens + 2, depth: 0.05, bulge: 0.004, back: 'bowl' }, () => {
    for (const [y, l, mat] of [[1.07, LAMP.tail, 'red'], [0.98, LAMP.brake, 'red'], [0.88, LAMP.left, 'amber']]) {
      const p = BED.hit(tail.ray(0.87, y));
      M.lit(l, () => M.box([p[0], p[1], p[2] + 0.03], [0.13, 0.055, 0.014], 0.005, { mat }));
    }
  });
  M.whole(() => {
    // back wall of the cab
    const w = 0.8,
      hole = rnd([[-0.6, 1.3], [0.6, 1.3], [0.56, 1.7], [-0.56, 1.7]], 0.07, 6);
    M.panel(o.S, back, [[-w, 0.7], [w, 0.7], [w, 1.15], [w - 0.07, 1.8], [-w + 0.07, 1.8], [-w, 1.15]], { mat: 'paint', holes: [hole], back: true });
    M.panel(o.S, back, hole, { mat: 'black', holes: [rnd(hole.map(p => [p[0] * 0.94, 1.5 + (p[1] - 1.5) * 0.86]), 0)], off: -0.004, gap: 0.001, bev: 0.0015, thick: 0.012 });
    M.as(PART.pane + 7, () => M.panel(o.S, back, hole.map(p => [p[0] * 0.95, 1.5 + (p[1] - 1.5) * 0.88]), { mat: 'privacy', off: -0.006, gap: 0, bev: 0.001, thick: 0.004, cell: 0.25 }));
    // tailgate, floor, walls
    M.panel(BED, tail, [[-0.764, 0.66], [0.764, 0.66], [0.764, RAIL - 0.02], [-0.764, RAIL - 0.02]], { mat: 'paint', back: true, lines: [{ pts: [[-0.7, 0.98], [0.7, 0.98]] }] });
    M.panel(BED, tail, [[-0.75, 0.995], [0.75, 0.995], [0.75, 1.1], [-0.75, 1.1]], { mat: 'paint2', off: 0.0012, thick: 0.001, bev: 0.0005, gap: 0 });
    M.box([0, 1.17, -2.925], [0.24, 0.055, 0.02], 0.01, { mat: 'black' });
    M.box([0, RAIL - 0.006, -2.885], [1.54, 0.026, 0.06], 0.009, { mat: 'black' });
    M.box([0, 0.98, -2.85], [1.54, 0.52, 0.02], 0.004, { mat: 'black' });
    M.box([0, 0.745, -1.78], [1.68, 0.03, 2.2], 0.004, { mat: 'black' });
    M.fine(() => { for (let i = -5; i <= 5; i++) M.box([i * 0.14, 0.764, -1.78], [0.05, 0.012, 2.18], 0.004, { mat: 'black' }); });
    M.box([0, 0.98, CAB - 0.06], [1.68, 0.54, 0.03], 0.006, { mat: 'black' });
    // tool chest across the bed
    M.box([0, 1.14, CAB - 0.44], [1.66, 0.36, 0.42], 0.02, { mat: 'steel' });
    M.box([0, 1.335, CAB - 0.44], [1.7, 0.03, 0.46], 0.01, { mat: 'steel' });
    for (const q of [-0.5, 0.5]) M.box([q, 1.25, CAB - 0.66], [0.12, 0.05, 0.014], 0.005, { mat: 'black' });
    // rear bumper: chrome step with corners
    M.loft([[[-0.93, 0.6, -2.84], 0.1, 0.09, 4], [[-0.84, 0.6, -2.965], 0.09, 0.1, 4], [[0, 0.6, -2.985], 0.085, 0.1, 4], [[0.84, 0.6, -2.965], 0.09, 0.1, 4], [[0.93, 0.6, -2.84], 0.1, 0.09, 4]], { mat: 'chrome', axis: 'x', n: 16 });
    M.box([0, 0.697, -2.965], [1.6, 0.012, 0.13], 0.004, { mat: 'black' });
    plate(M, [0, 0.6, -3.076], [0, 0, 0], [0.3, 0.13]);
    M.box([0, 0.47, -2.95], [0.09, 0.09, 0.16], 0.01, { mat: 'dark' });
    M.box([0, 0.5, -1.7], [0.9, 0.16, 2.4], 0.03, { mat: 'dark' });
    M.loft([[[-0.2, WR, RZ], 0.05, 0.05, 2], [[-0.09, WR, RZ], 0.15, 0.14, 2.2], [[0.09, WR, RZ], 0.15, 0.14, 2.2], [[0.2, WR, RZ], 0.05, 0.05, 2]], { axis: 'x', mat: 'dark', n: 14 });
    M.tube([[-0.55, 0.36, 0.6], [-0.55, 0.36, -0.9], [-0.7, 0.42, -2.2], [-0.86, 0.42, -2.4]], 0.032, { mat: 'rust' });
  });
  M.box([0.86, 0.38, RZ - 0.6], [0.26, 0.32, 0.012], 0.004, { mat: 'rubber' });
}
void [topP, lift, into, lerp];
export default {
  make: o.make,
  wheel: M => wheel(M, { R: WR, w: 0.265, rim: 0.228, style: 'alloy', spokes: 6, pair: 0.16, face: 0.6, metal: 'steel', offroad: true, lugs: 26 }),
  info: {
    axles: [{ z: FZ, x: 0.83, r: WR, steer: 1 }, { z: RZ, x: 0.83, r: WR }],
    half: { x: 1.0, z: 2.9 },
    solid: [1.25, 2.04, -3.08, 2.74],
    height: 2.03, mass: 2500,
    lamps: { front: [0.74, 0.99, 2.66], rear: [0.88, 1.02, -2.9] },
    necks: [[0.42, 1.38, 0.1], [-0.42, 1.38, 0.06]],
    wipe: [1.33, 0.02, 0.64, 0.6],
    dirtTop: 1.15,
    variants: [
      { paint: [0.58, 0.58, 0.55, 0.4, 0, 0.9], paint2: [0.03, 0.09, 0.045, 0.4, 0, 0.8], dirt: 1.0, hide: [2, 4] },
      { paint: [0.09, 0.12, 0.075, 0.42, 0, 0.8], paint2: [0.5, 0.46, 0.33, 0.4, 0, 0.8], dirt: 1.1 },
    ],
  },
};
