// The grizzly in numbers: how it carries itself at each pace, its postures and its blows. Angles in degrees, lengths in metres of a
// bear built as big as an elk (a real one is about three quarters of that).
import { Vector3 as V3 } from 'three';
import { ss, track } from './elk-math.js';
const k = (...a) => {
  const p = [];
  for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]);
  return track(p);
};
const O = () => 0,
  A = (-25 * Math.PI) / 180, // the face points this far down at rest
  up = new V3(0, Math.cos(A), -Math.sin(A)),
  ahead = new V3(0, Math.sin(A), Math.cos(A));

export const BEAR = {
  kind: 'bear',
  up,
  ahead,
  hinge: new V3().crossVectors(up, new V3(0.5, 0, 0).addScaledVector(ahead, 0.85)).normalize(),
  bite: new V3(0, 0, 0)
    .addScaledVector(ahead, 0.614)
    .addScaledVector(up, -0.123)
    .add(new V3(0, 0.01, 0.015)),
  coats: { brown: { tint: [0.84, 0.86, 0.9], self: [0, -0.4, 0, 1] } },
  eye: { deep: [0.034, 0.014, 0.005], pale: [0.125, 0.056, 0.019], big: 0.8 },
  shine: 0.5,
  fur: { count: 4800, from: 0.024, long: 1.65, wide: 0.2, dark: 0, not: /^(jaw|lip|nos|tongue|throat|ear|fhoof|hhoof)/, out: 0.6 },
  // Fore and hind foot of one side go almost together, so the whole animal rolls from side to side. It has no real trot, it paces faster.
  style: {
    lands: { slow: [0, 0.22, 0.5, 0.72], walk: [0, 0.18, 0.5, 0.68], trot: [0, 0.13, 0.5, 0.63], canter: [0, 0.42, 0.17, 0.6], gallop: [0, 0.46, 0.13, 0.59] },
    rate: 0.94,
    duty: 0.95,
    fold: 0.86,
    spine: 1.15,
    neck: 0,
    head: 0,
    top: 14.4,
    nimble: 1.25,
    fmin: [-0.4, -0.56],
  },
  track: { walk: 0.3, trot: 0.34, run: 0.3 },
  round: 0.05,
  heavy: 0.55, // how much of a blow it feels
  // it stands on the whole sole; the angle at which the long foot bones then lie, hind and fore
  sole: [1, 1],
  lie: [60.6, 28.4],
  heel: [0.18, 0.2], // height of the heel joint then
  lift: [0.03, 0.075],
  high: [0.36, 0.52], // a foot rises freely up to the first and never above the second
  // where the claws end, from the joint of the toes, hind and fore: innermost, middle, outermost
  claw: [
    [
      [-0.08, -0.03, 0.09, 0.004],
      [0, -0.03, 0.11, 0.004],
      [0.108, -0.03, 0.064, 0.004],
    ],
    [
      [-0.152, -0.03, 0.124, 0.004],
      [-0.062, -0.03, 0.186, 0.004],
      [0.046, -0.03, 0.18, 0.004],
    ],
  ],
  cheek: 0.05,
  skull: [0.11, 0.58, 0.23, 0.105], // the head as a cone: from, to along the face, and how thick there
  thick: [0.26, 0.175, 0.145, 0.14, 0.14],
  carry: { stand: [17, -37], walk: [11, -39], trot: [23, -36], run: [29, -31], alert: [15, 14], swing: 7, rollW: 3, tail: [0, 4, 8] },
  face: {
    gape: 38,
    shut: 2.6,
    chin: 0.006, // the lower lip is drawn up against the upper one while the mouth is shut
    lift: 0.02,
    lid: 58,
    ear: [-42, 10, 22, 12],
    tail: ['tail1', 'tail2'],
    share: [0.5, 0.3],
    brush: [0.06, 0.05],
    wag: 0,
  },
  postures: {
    // up on its hind legs to see over the grass: not a threat, it wants to know what you are
    rear: {
      on: 2.3,
      off: 2.7,
      y: 0.56,
      pitch: 78,
      dx: -0.44,
      neck: 92,
      head: -18,
      ear: 0.9,
      nw: 5,
      arms: { x: 0.96, z: 0.37, y: 1.24, b: 1.05 },
      live: (r, t) => ({ lookY: 16 * Math.sin(t * 0.8), roll: 1.6 * Math.sin(t * 1.1), pitch: 1.5 * Math.sin(t * 0.7 + 1), jaw: 2 }),
    },
    // head low, ears flat, breath blown through the lips: the last word before it comes
    threat: {
      on: 5,
      off: 4,
      y: -0.05,
      pitch: -2,
      neck: 8,
      head: -40,
      ear: -1,
      snarl: 0.55,
      nw: 7,
      live: (r, t) => ({ lookY: 7 * Math.sin(t * 1.9), jaw: 9 + 6 * Math.max(0, Math.sin(t * 5.2)) }),
    },
    // it stands side-on and looks big
    broad: { on: 3, off: 3, y: 0.015, neck: 20, head: -44, ear: -0.4 },
    sniff: { on: 3, off: 4, y: -0.06, pitch: -4, neck: -14, head: -62, ear: 0.3, live: (r, t) => ({ lookY: 13 * Math.sin(t * 0.9) }) },
    // at a carcass: a paw holds it down, the head tears upwards and back
    eat: {
      on: 2.6,
      off: 3.4,
      y: -0.1,
      pitch: -8,
      dx: 0.02,
      neck: -30,
      head: -72,
      ear: -0.2,
      nw: 6,
      live(r, t) {
        const p = t % 4.3,
          pull = ss(0, 0.3, p) * (1 - ss(1.2, 1.7, p)),
          chew = p > 1.8 ? Math.max(0, Math.sin((p - 1.8) * 10)) : 0;
        return {
          dx: -0.08 * pull,
          y: 0.03 * pull,
          neck: 14 * pull + 9 * ss(1.7, 2.1, p) * (1 - ss(3.7, 4.2, p)),
          head: 10 * pull,
          lookR: 12 * pull * Math.sin(t * 8),
          lookY: 9 * pull * Math.sin(t * 8),
          jaw: 3 + 10 * chew,
        };
      },
    },
    // digging for roots: the forepaws take turns, the nose follows
    dig: {
      on: 2.8,
      off: 3.2,
      y: -0.13,
      pitch: -8,
      neck: -5,
      head: -58,
      ear: 0,
      nw: 6,
      arms: {
        // one stroke: out and up, down into the ground, and back under the chest
        stroke(L, t, w) {
          const q = (t / 0.62 + (L.side > 0 ? 0 : 0.5)) % 1,
            out = q < 0.45 ? ss(0, 0.45, q) : 1 - ss(0.45, 1, q);
          return {
            x: L.n.x * (1 - 0.1 * w),
            z: L.n.z + w * (0.15 * out - 0.07),
            y: w * (q < 0.45 ? 0.16 * Math.sin((Math.PI * q) / 0.45) : 0),
            b: w * (0.5 * (1 - out)),
          };
        },
      },
      live: (r, t) => ({ dx: 0.02 * Math.sin(t * 20.3), roll: 2.2 * Math.sin(t * 10.13), lookR: 3 * Math.sin(t * 10.13) }),
    },
    shake: { on: 10, off: 8, ear: -0.4, live: (r, t) => ({ roll: 8 * Math.sin(t * 24), lookR: 26 * Math.sin(t * 24 + 0.7), lookY: 5 * Math.sin(t * 24) }) },
  },
  // T = all of it, hit = claws or teeth can land, grip = the moment that is held while the jaws are shut on something
  moves: {
    // a forepaw drawn back and swung across, claws first. One of these can break a neck
    swat: {
      T: 1.05,
      hit: [0.26, 0.46],
      aim: 0.36, // the paw is where it is meant to land
      runs: false,
      lips: 0.8,
      claws: true,
      w: k(0, 0, 0.12, 1, 0.62, 1, 1.05, 0),
      neck: k(0, 24, 0.16, 62, 0.3, 74, 0.42, 66, 0.62, 34, 1.05, 24), // the head goes up out of the way of the paw
      head: k(0, -36, 0.16, -26, 0.3, -12, 0.44, -14, 0.62, -28, 1.05, -36), // chin up: with the neck this steep the open jaw would lie on its own chest
      jaw: k(0, 5, 0.18, 22, 0.4, 28, 0.8, 8, 1.05, 4),
      yaw: k(0, 0, 0.18, -12, 0.42, -16, 0.7, -8, 1.05, 0),
      roll: k(0, 0, 0.2, -7, 0.36, 8, 1.05, 0),
      act: k(0, 0, 0.18, 0.16, 0.36, 0.15, 0.6, -0.02, 1.05, 0),
      dx: k(0, 0, 0.18, -0.1, 0.36, 0.16, 0.6, 0.08, 1.05, 0),
      pitch: k(0, 0, 0.2, 23, 0.36, 21, 0.62, 0, 1.05, 0), // half up on its hind legs, for the weight that comes down with the paw
      go: k(0, 0, 0.14, -0.3, 0.26, 2.3, 0.42, 1, 0.6, 0, 1.05, 0),
      paw: n => [
        {
          T: 0.86,
          x: k(0, n.x, 0.2, n.x * 1.75, 0.3, n.x * 1.1, 0.38, -n.x * 0.55, 0.52, -n.x * 0.1, 0.86, n.x),
          z: k(0, n.z, 0.2, n.z + 0.12, 0.3, n.z + 0.78, 0.38, n.z + 0.84, 0.52, n.z + 0.4, 0.86, n.z + 0.06),
          y: k(0, 0, 0.2, 0.9, 0.3, 1.14, 0.38, 1.02, 0.52, 0.5, 0.8, 0.02, 0.86, 0),
          b: k(0, 0, 0.2, 0.9, 0.3, -0.3, 0.38, 0.5, 0.52, 0.7, 0.86, 0),
        },
        // the other one leaves the ground for a moment
        {
          T: 0.62,
          wait: 0.03,
          fixed: true,
          x: k(0, n.x, 0.62, n.x),
          z: k(0, n.z, 0.3, n.z + 0.1, 0.62, n.z + 0.1),
          y: k(0, 0, 0.2, 0.3, 0.34, 0.34, 0.54, 0.05, 0.62, 0),
          b: k(0, 0, 0.2, 0.6, 0.4, 0.4, 0.62, 0),
        },
      ],
    },
    // at the end of a charge it does mean: both paws and all its weight
    maul: {
      T: 1.25,
      hit: [0.2, 0.62],
      aim: 0.36,
      bend: [0.16, 0], // both paws come down at once, one on each side of its head: they leave their course only so far
      runs: true,
      rest: 0.3, // so much of its speed is left once it has thrown itself on him
      lips: 1,
      claws: true,
      w: k(0, 0, 0.12, 1, 0.8, 1, 1.25, 0),
      neck: k(0, 28, 0.16, 62, 0.3, 80, 0.56, 78, 0.8, 36, 1.25, 22),
      head: k(0, -30, 0.16, -20, 0.3, -8, 0.56, -8, 0.8, -34, 1.25, -36),
      jaw: k(0, 8, 0.2, 34, 0.42, 38, 0.52, 9, 1.25, 5),
      yaw: O,
      roll: k(0, 0, 0.4, 10, 1.25, 0),
      act: k(0, 0, 0.2, 0.05, 0.45, -0.05, 1.25, 0),
      dx: k(0, 0, 0.2, 0.02, 0.42, 0.18, 0.8, 0.05, 1.25, 0),
      pitch: k(0, 0, 0.2, 18, 0.45, 11, 0.75, -3, 1.25, 0),
      go: k(0, 9, 0.3, 7.5, 0.5, 2.5, 0.8, 0, 1.25, 0),
      paw: n =>
        [0, 0.12].map(d => ({
          T: 0.92,
          wait: d,
          x: k(0, n.x, 0.18, n.x * 1.7, 0.3, n.x * 1.4, 0.4, n.x * 1.05, 0.92, n.x),
          z: k(0, n.z, 0.18, n.z + 0.26, 0.3, n.z + 0.76, 0.4, n.z + 0.78, 0.6, n.z + 0.38, 0.92, n.z + 0.08),
          y: k(0, 0, 0.18, 0.66, 0.3, 0.86, 0.4, 0.7, 0.6, 0.28, 0.84, 0.02, 0.92, 0),
          b: k(0, 0, 0.18, 0.8, 0.3, -0.2, 0.4, 0.5, 0.6, 0.6, 0.92, 0),
        })),
    },
    // the end of a charge it does not mean: stiff forelegs slammed down a few steps away, and a huff
    slam: {
      T: 1.05,
      hit: [0.34, 0.46],
      runs: false,
      brake: 21,
      lips: 0.7,
      w: k(0, 0, 0.1, 1, 0.7, 1, 1.05, 0),
      neck: k(0, 22, 0.22, 44, 0.42, 10, 1.05, 14),
      head: k(0, -32, 0.22, -20, 0.42, -46, 1.05, -40),
      jaw: k(0, 5, 0.26, 10, 0.42, 26, 0.56, 9, 0.7, 20, 1.05, 6),
      yaw: O,
      roll: O,
      act: k(0, 0, 0.2, 0.05, 0.42, -0.08, 0.66, -0.02, 1.05, 0),
      dx: k(0, 0, 0.2, -0.12, 0.42, 0.08, 1.05, 0),
      pitch: k(0, 0, 0.22, 21, 0.42, -5, 0.66, -1, 1.05, 0),
      go: k(0, 1, 0.2, 0.5, 0.42, 0, 1.05, 0),
      paw: n =>
        [0, 0.03].map(d => ({
          T: 0.42,
          wait: d,
          x: k(0, n.x, 0.2, n.x * 1.1, 0.42, n.x * 1.18),
          z: k(0, n.z, 0.2, n.z + 0.2, 0.42, n.z + 0.16),
          y: k(0, 0, 0.12, 0.3, 0.22, 0.52, 0.3, 0.44, 0.42, 0),
          b: k(0, 0, 0.2, 0.6, 0.34, 0.2, 0.42, 0),
        })),
    },
    // the jaws, for somebody it already has under its chest
    bite: {
      T: 0.95,
      hit: [0.24, 0.5],
      grip: 0.46,
      runs: false,
      lips: 1,
      w: k(0, 0, 0.14, 1, 0.65, 1, 0.95, 0),
      neck: k(0, 20, 0.18, 14, 0.4, 25, 0.65, 18, 0.95, 24),
      head: k(0, -34, 0.18, -24, 0.4, -34, 0.65, -40, 0.95, -36),
      jaw: k(0, 6, 0.16, 24, 0.36, 36, 0.43, 9, 0.6, 8, 0.95, 5),
      yaw: O,
      roll: k(0, 0, 0.34, 12, 0.65, 5, 0.95, 0),
      act: k(0, 0, 0.16, -0.05, 0.4, 0, 0.95, 0),
      dx: k(0, 0, 0.16, -0.1, 0.4, 0.2, 0.65, 0.05, 0.95, 0),
      pitch: k(0, 0, 0.16, -2, 0.4, 3, 0.95, 0),
      go: k(0, 0, 0.14, -0.3, 0.28, 2.3, 0.46, 0.8, 0.65, -0.9, 0.95, 0),
    },
  },
};
