// The wolf in numbers: how it carries itself at each pace, its postures and its bites. Angles in degrees, lengths in metres of a wolf
// built as big as an elk (a real one is a little over half of that).
import { Vector3 as V3 } from 'three';
import { ss, track } from './elk-math.js';
const k = (...a) => {
  const p = [];
  for (let i = 0; i < a.length; i += 2) p.push([a[i], a[i + 1]]);
  return track(p);
};
const O = () => 0,
  A = (-32 * Math.PI) / 180, // the face points this far down at rest
  up = new V3(0, Math.cos(A), -Math.sin(A)),
  ahead = new V3(0, Math.sin(A), Math.cos(A));

export const WOLF = {
  kind: 'wolf',
  up,
  ahead,
  // the eye looks forward and out; its upper lid turns about the line across that
  hinge: new V3().crossVectors(up, new V3(0.55, 0, 0).addScaledVector(ahead, 0.81)).normalize(),
  bite: new V3(0, 0, 0)
    .addScaledVector(ahead, 0.485)
    .addScaledVector(up, -0.075)
    .add(new V3(0, 0.01, 0.015)),
  // pictures of the coat, and coats that are one of them seen in another light
  // (tint: the low sun of the meadow is strong and yellow; painted at full value the pale parts would burn out)
  coats: {
    grey: { tint: [0.64, 0.645, 0.665], self: [0, -0.5, 0, 1] },
    black: { tint: [0.86, 0.86, 0.88], self: [0, -0.4, 0, 1] },
    tawny: { of: 'grey', tint: [0.76, 0.61, 0.45], self: [-0.04, 0.35, 0.05, 1] },
  },
  // long hair: how many cards, which joints have none, and how far the short fur stands out
  fur: { count: 4200, from: 0.02, long: 1.65, wide: 0.2, dark: 0.2, not: /^(jaw|lip|nos|tongue|throat|ear)/, out: 0.6 },
  eye: { deep: [0.12, 0.068, 0.02], pale: [0.3, 0.2, 0.07], big: 0.95 },
  // rhythm: hind foot into the print of the fore foot, and a gallop that flies twice in a stride
  style: {
    lands: { slow: [0, 0.27, 0.5, 0.77], walk: [0, 0.35, 0.5, 0.85], trot: [0, 0.54, 0.5, 1.04], canter: [0, 0.52, 0.16, 0.34], gallop: [0, 0.57, 0.11, 0.43] },
    rate: 1,
    duty: 0.82,
    fold: 0.92,
    spine: 1.7,
    neck: 0,
    head: 0,
    top: 14.2,
    nimble: 1.9, // how much quicker than an elk it gets going, stops and turns
    fmin: [-0.42, -0.62],
  },
  track: { walk: 0.72, trot: 0.8, run: 0.5 },
  round: 0.035,
  cheek: 0.016,
  thick: [0.075, 0.062, 0.072, 0.086, 0.082],
  carry: { stand: [25, -27], walk: [2, -25], trot: [7, -23], run: [10, -17], alert: [18, 8], swing: 3, tail: [6, 26, 46] },
  face: {
    gape: 46,
    shut: 2.6,
    lift: 0.017,
    lid: 52,
    ear: [-54, 12, 26, 14],
    tail: ['tail1', 'tail2', 'tail3', 'tail4'],
    share: [0.55, 0.3, 0.12, 0.05],
    brush: [0.1, 0.1, 0.09, 0.07], // half as thick as it is at each joint's end
    wag: 1,
  },
  postures: {
    // low between the shoulders, head on a line with the back, eyes on you
    stalk: { on: 4, off: 5, y: -0.17, pitch: -1.5, dx: 0.03, neck: -12, head: -13, ear: 0.7, tail: 2, nw: 7 },
    snarl: { on: 9, off: 5, snarl: 1, jaw: 7, ear: -1, neck: -4, head: -20, tail: 30, y: -0.05, dx: -0.03 },
    tuck: { on: 5, off: 4, tail: -34, curl: -14, ear: -0.9, y: -0.07, neck: 4, head: -30 },
    howl: {
      on: 2.6,
      off: 3.2,
      neck: 52,
      head: 40,
      jaw: 13,
      ear: -0.75,
      tail: 4,
      nw: 4,
      lids: 0.45,
      live: (r, t) => ({ head: 2.5 * Math.sin(t * 1.7), jaw: 2 * Math.sin(t * 2.3) }),
    },
    sit: {
      on: 2.6,
      off: 3.4,
      y: -0.362,
      pitch: 40,
      dx: 0.075,
      neck: 24,
      head: -24,
      tail: 34,
      curl: 10,
      feet: [0.42, -0.02, [0.03, 0]],
      flat: [1, 0],
      step: 0.36,
    },
    lie: {
      on: 1.9,
      off: 2.6,
      y: -0.665,
      pitch: 0.5,
      dx: 0,
      neck: 24,
      head: -28,
      tail: 40,
      curl: 16,
      feet: [0.31, 0.4, [0.05, 0.02]],
      flat: [1, 1],
      step: 0.42,
    },
    // nose to the ground on a trail
    sniff: { on: 3.5, off: 4, y: -0.12, pitch: -5, neck: -34, head: -52, ear: 0.4, tail: 10, live: (r, t) => ({ lookY: 9 * Math.sin(t * 1.3), jaw: 0 }) },
    // at a carcass: forefeet set, pulls and swallows
    eat: {
      on: 3.5,
      off: 4,
      y: -0.17,
      pitch: -8,
      dx: 0.02,
      neck: -46,
      head: -62,
      ear: -0.3,
      tail: 6,
      live(r, t) {
        const p = t % 3.1,
          pull = ss(0, 0.2, p) * (1 - ss(0.9, 1.2, p)),
          chew = p > 1.25 ? Math.max(0, Math.sin((p - 1.25) * 15)) : 0;
        return {
          dx: -0.06 * pull,
          neck: 9 * pull + 5 * ss(1.2, 1.5, p) * (1 - ss(2.7, 3, p)),
          lookR: 13 * pull * Math.sin(t * 13),
          lookY: 8 * pull * Math.sin(t * 13),
          jaw: 3 + 9 * chew,
        };
      },
    },
    shake: { on: 14, off: 9, ear: -0.4, live: (r, t) => ({ roll: 9 * Math.sin(t * 34), lookR: 34 * Math.sin(t * 34 + 0.7), lookY: 7 * Math.sin(t * 34) }) },
  },
  // what comes before each of these, for all to see, is played by the stalk and snarl postures and r.tell. T = all of it, hit = teeth
  // can land, grip = the moment that is held while the jaws are shut on something
  moves: {
    // from a stand or a trot: down, in, shut
    bite: {
      T: 0.72,
      hit: [0.18, 0.4],
      grip: 0.36,
      runs: false,
      lips: 1,
      w: k(0, 0, 0.1, 1, 0.5, 1, 0.72, 0),
      neck: k(0, 2, 0.13, -8, 0.3, 9, 0.5, 4, 0.72, 8),
      head: k(0, -22, 0.13, -14, 0.3, -20, 0.5, -28, 0.72, -26),
      jaw: k(0, 6, 0.12, 24, 0.27, 40, 0.33, 7, 0.46, 6, 0.72, 5),
      yaw: O,
      roll: k(0, 0, 0.26, 14, 0.5, 5, 0.72, 0),
      act: k(0, 0, 0.12, -0.1, 0.3, 0.0, 0.5, -0.05, 0.72, 0),
      dx: k(0, 0, 0.12, -0.13, 0.3, 0.19, 0.5, 0.03, 0.72, 0),
      pitch: k(0, 0, 0.12, -3, 0.3, 5, 0.5, 0, 0.72, 0),
      go: k(0, 0, 0.1, -0.4, 0.22, 4.6, 0.36, 1.5, 0.5, -2.4, 0.72, -1),
    },
    // at a run, for a flank or a hind leg
    lunge: {
      T: 0.95,
      hit: [0.16, 0.56],
      grip: 0.46,
      runs: true,
      lips: 1,
      w: k(0, 0, 0.12, 1, 0.64, 1, 0.95, 0),
      neck: k(0, 8, 0.16, 2, 0.4, 17, 0.6, 12, 0.95, 10),
      head: k(0, -18, 0.16, -10, 0.4, -14, 0.6, -24, 0.95, -20),
      jaw: k(0, 8, 0.2, 34, 0.38, 42, 0.45, 7, 0.6, 6, 0.95, 6),
      yaw: O,
      roll: k(0, 0, 0.36, 18, 0.6, 6, 0.95, 0),
      act: k(0, 0, 0.12, -0.07, 0.36, 0.07, 0.6, 0, 0.95, 0),
      dx: k(0, 0, 0.14, -0.06, 0.4, 0.17, 0.6, 0.04, 0.95, 0),
      pitch: k(0, 0, 0.14, -3, 0.38, 9, 0.62, -2, 0.95, 0),
      go: k(0, 9, 0.4, 10, 0.6, 4, 0.95, 4),
    },
    // comes on and is gone again: jaws clap shut on nothing
    feint: {
      T: 0.7,
      hit: [0.15, 0.3],
      runs: false,
      lips: 1,
      w: k(0, 0, 0.1, 1, 0.44, 1, 0.7, 0),
      neck: k(0, 2, 0.16, 2, 0.3, 12, 0.7, 10),
      head: k(0, -22, 0.16, -12, 0.3, -8, 0.7, -22),
      jaw: k(0, 6, 0.16, 30, 0.24, 6, 0.34, 26, 0.42, 6, 0.7, 5),
      yaw: O,
      roll: O,
      act: k(0, 0, 0.14, -0.1, 0.3, -0.05, 0.7, 0),
      dx: k(0, 0, 0.14, 0.1, 0.32, -0.12, 0.7, 0),
      pitch: k(0, 0, 0.16, -4, 0.32, 5, 0.7, 0),
      go: k(0, 0, 0.12, 4.4, 0.22, 1.5, 0.32, -4.2, 0.55, -2, 0.7, 0),
    },
  },
};
