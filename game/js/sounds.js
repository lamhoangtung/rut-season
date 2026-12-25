// What makes noise without a voice: hooves on every ground, antlers, blows, eating, water, the car, and the place itself.
// Each entry: n takes that differ, s seconds, sr samples per second (dull sounds need fewer), f(tape, take) which plays it onto the tape.
import { pluck, swell, curve, lerp, clamp } from './synth.js';

// ---- hooves. An elk stands on two toes: they land some milliseconds apart, and horn on ground is a dull, short knock.
// hard: 0 a walking step, 1 a gallop
const toes = (t, at, hard, touch) => {
  const gap = lerp(0.013, 0.006, hard) * t.about(0.35);
  touch(at, 1);
  touch(at + gap, t.u(0.55, 0.85));
  // at a gallop the pastern sinks until the dewclaws tick as well
  if (hard) touch(at + gap + t.u(0.018, 0.03), 0.22, true);
};
export const thud = (t, at, k, contact, base = 1) => {
  const p = base * t.about(0.1);
  t.strike(
    at,
    [
      [71 * p, 0.09, 0.42],
      [118 * p, 0.08, 0.95],
      [187 * p, 0.06, 1],
      [276 * p, 0.045, 0.85],
      [402 * p, 0.032, 0.6],
      [590 * p, 0.022, 0.42],
      [860 * p, 0.014, 0.3],
    ],
    k,
    contact,
  );
};
const steps = {
  turf(t, hard) {
    const at = 0.022;
    toes(t, at, hard, (a, k, dew) => {
      if (dew)
        return t.strike(
          a,
          [
            [t.u(900, 1300), 0.012, 1],
            [t.u(1900, 2600), 0.007, 0.6],
          ],
          0.1 * k,
          0.0004,
        );
      thud(t, a, k * lerp(0.55, 1.1, hard), lerp(0.0021, 0.0012, hard), lerp(1.05, 0.85, hard));
      t.strike(
        a,
        [
          [t.u(520, 760), 0.018, 0.5],
          [t.u(1100, 1500), 0.01, 0.35],
        ],
        k * lerp(0.1, 0.24, hard),
        0.0007,
      );
      t.hiss(a, 0.05, t.u(420, 640), 0.7, pluck(0.002, 0.045), 0.5 * k, 1);
    });
    // blades bend first, then roots and soil give
    const g = lerp(0.2, 0.26, hard);
    t.hiss(0, 0.15, curve([0, 3600], [0.05, 2400], [0.15, 1500]), 0.6, swell(0.02, 0.11, 0.15), g);
    t.grains(
      0.004,
      0.13,
      s => 900 * Math.exp(-s * 18),
      () => [t.u(1300, 6200), t.u(0.0015, 0.005), t.u(0.2, 1)],
      g * 0.85,
    );
    if (hard)
      t.grains(
        0.1,
        0.24,
        s => 130 * Math.exp(-s * 7),
        () => [t.u(260, 1700), t.u(0.005, 0.014), t.u(0.2, 1)],
        0.16,
      );
  },
  mud(t, hard) {
    const at = 0.01;
    toes(t, at, hard, (a, k, dew) => dew || thud(t, a, k * 0.55, 0.004, 0.85));
    t.hiss(at, 0.12, curve([0, 1500], [0.12, 420]), 0.8, pluck(0.004, 0.11), 0.9, 0);
    for (let i = 0; i < 9; i++) t.bubble(at + 0.012 + 0.11 * t.r() ** 1.5, t.u(0.0032, 0.011), 0.3 * t.r(), 0.2, 2.6);
    // and the pull, as the ground lets go of the hoof
    const off = lerp(0.25, 0.16, hard) * t.about(0.1);
    t.hiss(off, 0.13, curve([0, 260], [0.1, 760], [0.13, 1500]), 3.2, swell(0.07, 0.02, 0.13), 0.62);
    for (let i = 0; i < 5; i++) t.bubble(off + 0.05 + 0.09 * t.r(), t.u(0.0025, 0.007), 0.3 * t.r(), 0.3, 2.2);
    t.ring(off + 0.125, 430 * t.about(0.2), 0.03, 0.3);
  },
  water(t, hard) {
    const at = 0.006;
    t.hiss(at, 0.09, curve([0, 3400], [0.09, 1100]), 0.5, pluck(0.0015, 0.07), 0.75);
    toes(
      t,
      at + 0.018,
      hard,
      (a, k, dew) =>
        dew ||
        (thud(t, a, 0.3 * k, 0.0025),
        t.strike(
          a,
          [
            [t.u(700, 1000), 0.02, 1],
            [t.u(1500, 2100), 0.012, 0.8],
          ],
          0.12 * k,
          0.0004,
        )),
    );
    // the hole the hoof made closes over trapped air
    t.bubble(at + t.u(0.04, 0.06), t.u(0.009, 0.014), 0.5, 0.2, 1.7);
    t.bubble(at + t.u(0.055, 0.09), t.u(0.0055, 0.009), 0.4, 0.2, 1.7);
    t.bubble(at + t.u(0.08, 0.14), t.u(0.004, 0.007), 0.26, 0.2, 1.6);
    const n = lerp(90, 190, hard);
    for (let i = 0; i < n; i++) t.bubble(at + 0.02 - 0.085 * Math.log(1 - 0.97 * t.r()), 0.0006 * (1 - t.r() * 0.97) ** -0.62, t.u(0.03, 0.24), 0.12);
    t.hiss(at + 0.03, 0.34, 4200, 0.5, pluck(0.03, 0.32), 0.17);
  },
  snow(t, hard) {
    // Packed crystals shear past each other. It gives in two or three goes, each a dense crackle, with a faint dry squeak in it
    const at = 0.012,
      dur = lerp(0.23, 0.15, hard),
      give = [0.02, dur * t.u(0.3, 0.42), dur * t.u(0.58, 0.7)].map((s, i) => [s, [0.7, 1, t.u(0.3, 0.7)][i], t.u(0.045, 0.08)]),
      load = s => {
        let e = 0.05;
        for (const [a, k, d] of give) if (s > a) e += k * Math.min(1, (s - a) / 0.008) * Math.exp((a - s) / (d * 0.42));
        return Math.min(1, e) * clamp((dur - s) / 0.05, 0, 1);
      };
    t.grains(
      at,
      dur,
      s => 260 + 3300 * load(s),
      s => [t.u(600, 4800) * (1 - 1.1 * s), t.u(0.0012, 0.005), t.u(0.1, 1) ** 2 * (0.15 + load(s))],
      0.62,
    );
    t.hiss(at, dur, curve([0, 1250], [dur, 1900]), 0.8, load, 0.34);
    t.hiss(at + dur * 0.25, dur * 0.5, curve([0, 950], [dur * 0.5, 1380]), 12, swell(0.03, 0.05, dur * 0.5), 0.16);
    toes(t, at + give[0][0], hard, (a, k, dew) => dew || thud(t, a, k * lerp(0.2, 0.45, hard), 0.003));
  },
  gravel(t, hard) {
    const at = 0.008,
      stone = () => [t.u(1700, 6800), t.u(0.003, 0.011), t.u(0.15, 1) ** 1.5];
    toes(t, at, hard, (a, k, dew) => {
      if (!dew) thud(t, a, k * lerp(0.24, 0.55, hard), 0.0016, 1.25);
      t.strike(
        a,
        [
          [t.u(800, 1200), 0.014, 1],
          [t.u(2000, 2700), 0.009, 0.8],
        ],
        0.3 * k,
        0.0003,
      );
    });
    t.grains(at, 0.22, s => 1500 * Math.exp(-s * 20) + 90, stone, 0.34);
    t.hiss(at, 0.12, curve([0, 2600], [0.12, 1700]), 0.7, pluck(0.006, 0.1), 0.24);
    if (hard) t.grains(at + 0.1, 0.22, () => 60, stone, 0.18);
  },
  road(t, hard) {
    const at = 0.004,
      p = t.about(0.09);
    toes(t, at, hard, (a, k, dew) => {
      const q = p * t.about(0.05) * (dew ? 1.5 : 1);
      t.strike(
        a,
        [
          [640 * q, 0.032, 0.8],
          [1080 * q, 0.03, 1],
          [1530 * q, 0.022, 0.55],
          [2350 * q, 0.015, 0.6],
          [3620 * q, 0.009, 0.4],
        ],
        k * 0.6,
        0.00028,
      );
      if (!dew)
        t.strike(
          a,
          [
            [156 * p, 0.03, 1],
            [262 * p, 0.026, 1],
            [415 * p, 0.02, 0.8],
          ],
          k * lerp(0.22, 0.5, hard),
          0.0008,
        );
      t.hiss(a, 0.014, 3800, 0.6, pluck(0.0005, 0.012), 0.35 * k);
    });
    t.hiss(at + 0.01, 0.07, 3000, 0.7, pluck(0.01, 0.06), 0.05);
  },
  wood(t, hard) {
    const at = 0.004,
      p = t.about(0.16);
    toes(t, at, hard, (a, k, dew) => {
      t.strike(
        a,
        [
          [133 * p, 0.09, 0.5],
          [219 * p, 0.11, 0.9],
          [391 * p, 0.075, 1],
          [617 * p, 0.05, 0.8],
          [905 * p, 0.033, 0.75],
          [1420 * p, 0.018, 0.6],
          [2140 * p, 0.01, 0.5],
        ],
        k * (dew ? 0.6 : 1),
        0.00036,
      );
      t.hiss(a, 0.02, 1900, 0.7, pluck(0.0006, 0.017), 0.22 * k);
    });
  },
};
const LONG = { mud: 0.44, water: 0.55, snow: 0.3, gravel: 0.38, turf: 0.36, road: 0.16, wood: 0.24 };

// ---- antler: bone, 1.2 m beams about 5 cm thick with tines like clamped rods. Stiffness 7 to 17 GPa over 1.7 g/cm3 gives waves of
// 2 to 3 km/s; bending modes of a free beam and of the tines then lie close together from 90 Hz up, and all die within a tenth of a second.
const BEAM = [3.56, 9.82, 19.2, 31.8, 47.5, 66.3, 88.2, 113],
  TINE = [0.56, 3.51, 9.82, 19.2, 31.8];
export function antler(t, size = 1) {
  const m = [],
    c = 2450 * t.about(0.06),
    add = (f, w) => m.push([f, clamp(9 / (f * 0.034 + 62), 0.01, 0.1), w * Math.min(1, f / 420)]); // low modes move much but radiate little
  for (const k of BEAM) add(((k * 0.0125 * c) / (1.15 * size) ** 2) * t.about(0.05), t.u(0.35, 1));
  for (let i = 0; i < 6; i++) {
    const L = t.u(0.2, 0.36) * size;
    for (const k of TINE) add((k * 0.0058 * c) / L ** 2, t.u(0.15, 0.75));
  }
  return m;
}
const clash = (t, at, k, contact, hits) => {
  const a = antler(t),
    b = antler(t, 0.94);
  let s = 0,
    v = 1;
  for (let i = 0; i < hits; i++) {
    const c = contact * t.about(0.3) * (1 + 0.5 * (1 - v));
    t.strike(at + s, a, k * v, c);
    t.strike(at + s + 0.0004, b, k * v * 0.8, c);
    t.hiss(at + s, 0.012, 3300, 0.6, pluck(0.0004, 0.009), k * v * 1.6);
    // beams bounce and tines rattle into each other, quicker and weaker each time
    s += t.u(0.012, 0.055) * (1 - i / (hits + 3));
    v *= t.u(0.4, 0.82);
  }
};

// ---- soft things
export const wet = (t, at, dur, n, lo, hi, amp, thick = 1.5) => {
  for (let i = 0; i < n; i++) t.bubble(at + dur * t.r(), lo * (hi / lo) ** t.r(), amp * t.u(0.2, 1), 0.2, thick);
};
// ribs around two big lungs: a drum with a loose skin
export const ribs = (t, at, k, contact = 0.0018) => {
  const p = t.about(0.08);
  t.strike(
    at,
    [
      [68 * p, 0.13, 0.6],
      [109 * p, 0.12, 1],
      [174 * p, 0.09, 1.1],
      [252 * p, 0.065, 1],
      [338 * p, 0.05, 0.8],
      [521 * p, 0.03, 0.6],
      [810 * p, 0.018, 0.5],
    ],
    k,
    contact,
  );
  t.hiss(at, 0.05, curve([0, 900], [0.05, 380]), 0.7, pluck(0.0018, 0.04), k * 0.8);
};
// blades through the grass: a soft wash with single snaps in it
export const swish = (t, at, dur, amp, f = 3000) => {
  t.hiss(at, dur, curve([0, f * 0.8], [dur * 0.4, f * 1.25], [dur, f * 0.7]), 0.55, swell(dur * 0.4, dur * 0.55, dur), amp);
  t.grains(
    at,
    dur,
    s => 420 * Math.sin((Math.PI * s) / dur),
    () => [t.u(1700, 6500), t.u(0.0015, 0.005), t.u(0.1, 1)],
    amp * 0.8,
  );
};
// water thrown up and falling back
const spray = (t, at, dur, n, amp, big = 0.62) => {
  for (let i = 0; i < n; i++) t.bubble(at - dur * 0.3 * Math.log(1 - 0.965 * t.r()), 0.0006 * (1 - t.r() * 0.975) ** -big, amp * t.u(0.1, 1), 0.12);
};

export const SOUNDS = {
  // a tendon slipping over the ankle bone: walking elk click. Eland bulls, twice the weight, measure 2.8 to 3.6 kHz
  tendon: {
    n: 4,
    s: 0.03,
    sr: 32000,
    f: t =>
      t.strike(
        0.001,
        [
          [3450 * t.about(0.1), 0.007, 1],
          [2100 * t.about(0.1), 0.006, 0.4],
          [5600, 0.003, 0.3],
        ],
        1,
        0.0001,
      ),
  },
  clack: {
    n: 5,
    s: 0.42,
    sr: 32000,
    f(t) {
      clash(t, 0.002, 1, 0.00016, 5);
      t.strike(
        0.002,
        [
          [91, 0.09, 0.7],
          [147, 0.08, 1],
          [238, 0.06, 1],
        ],
        1.5,
        0.0009,
      ); // both necks take the blow
    },
  },
  // locked beams shifting: slower contact, so what is left is the hollow knock
  knock: {
    n: 5,
    s: 0.34,
    sr: 32000,
    f(t, i) {
      clash(t, 0.002, 0.8, 0.0005, 2 + (i % 3));
      t.strike(
        0.002,
        [
          [312 * t.about(0.12), 0.06, 1],
          [468 * t.about(0.12), 0.05, 1],
          [735 * t.about(0.12), 0.035, 0.8],
        ],
        1.7,
        0.0004,
      );
    },
  },
  // stick and slip along the beams: every slip is a small knock, the rate of them creaks up and down
  scrape: {
    n: 4,
    s: 0.85,
    sr: 32000,
    f(t) {
      const a = antler(t).filter(m => m[0] > 240),
        env = swell(0.12, 0.3, 0.82),
        rate = curve([0, t.u(38, 70)], [0.3, t.u(90, 160)], [0.55, t.u(50, 100)], [0.85, t.u(25, 45)]);
      for (let s = 0.01; s < 0.8; s += t.about(0.55) / rate(s)) {
        const few = a.filter(() => t.r() < 0.22);
        t.strike(s, few, 0.55 * env(s) * t.u(0.2, 1), 0.00035);
      }
      t.hiss(0, 0.82, curve([0, 1500], [0.35, 2500], [0.82, 1300]), 1.1, s => env(s) * (0.6 + 0.4 * Math.sin(s * 71) * Math.sin(s * 23)), 0.85);
    },
  },
  // skull on skull: the densest bone there is, nearly no ring
  skull: {
    n: 3,
    s: 0.4,
    sr: 32000,
    f(t) {
      const p = t.about(0.07);
      t.strike(
        0.002,
        [
          [720 * p, 0.022, 1],
          [1180 * p, 0.018, 1],
          [1690 * p, 0.013, 0.8],
          [2540 * p, 0.009, 0.7],
          [3700 * p, 0.006, 0.4],
        ],
        1.3,
        0.0002,
      );
      t.strike(
        0.0045,
        [
          [830 * p, 0.018, 1],
          [1420 * p, 0.012, 0.7],
        ],
        0.7,
        0.0003,
      );
      t.hiss(0.002, 0.012, 2600, 0.6, pluck(0.0004, 0.01), 1.2);
      ribs(t, 0.004, 0.55, 0.0016);
      clash(t, 0.02, 0.22, 0.0004, 2);
    },
  },
  thump: {
    n: 5,
    s: 0.5,
    sr: 24000,
    f(t) {
      ribs(t, 0.003, 1.3, 0.0011);
      ribs(t, 0.003 + t.u(0.012, 0.02), 0.4, 0.002);
      // the air goes out of the chest
      t.hiss(0.035, 0.24, curve([0, 760], [0.24, 430]), 1.1, pluck(0.02, 0.23), 0.5);
      t.hiss(0.035, 0.16, 1700, 0.8, pluck(0.02, 0.15), 0.12);
    },
  },
  // a tine into hide and muscle: a dull push, a short wet give, nothing more
  gore: {
    n: 4,
    s: 0.26,
    sr: 24000,
    f(t) {
      ribs(t, 0.003, 0.8, 0.0024);
      t.hiss(0.004, 0.09, curve([0, 620], [0.09, 260]), 0.9, pluck(0.006, 0.08), 0.9, 1);
      wet(t, 0.01, 0.07, 9, 0.003, 0.009, 0.16, 6);
      t.hiss(0.002, 0.03, 1500, 0.8, pluck(0.002, 0.026), 0.16);
    },
  },
  // 330 kg on its side: the barrel meets the turf at once, gives, and settles; what air was in it is pressed out
  fall: {
    n: 3,
    s: 1.2,
    sr: 24000,
    f(t) {
      const a = 0.006,
        p = t.about(0.07);
      t.strike(
        a,
        [
          [46 * p, 0.24, 0.6],
          [73 * p, 0.22, 0.95],
          [109 * p, 0.17, 1.1],
          [158 * p, 0.12, 1.1],
          [231 * p, 0.09, 1],
          [344 * p, 0.06, 0.8],
          [520 * p, 0.035, 0.6],
        ],
        2.4,
        0.0016,
      );
      t.hiss(a, 0.2, curve([0, 700], [0.2, 180]), 0.6, pluck(0.004, 0.18), 1.7, 1);
      t.hiss(a + 0.03, 0.38, curve([0, 620], [0.38, 380]), 1.2, pluck(0.03, 0.36), 0.7); // breath
      swish(t, 0, 0.75, 0.42, 2300);
      thud(t, a + t.u(0.13, 0.2), 0.32, 0.006, 0.8);
    },
  },
  // the knees go first, one a little after the other: dull, on grass, nothing hard in it
  knees: {
    n: 3,
    s: 0.6,
    sr: 24000,
    f(t) {
      thud(t, 0.006, 2.2, 0.004, 0.95);
      thud(t, 0.006 + t.u(0.05, 0.1), 1.6, 0.0045, 1.05);
      swish(t, 0, 0.42, 0.16, 2300);
    },
  },
  // the neck lets go and the head drops into the grass. No blow: soft, low, and once more a little when the jaw follows
  headDown: {
    n: 3,
    s: 0.7,
    sr: 24000,
    f(t) {
      thud(t, 0.006, 2, 0.005, 0.85);
      thud(t, 0.006 + t.u(0.1, 0.15), 0.6, 0.005, 1.2);
      t.hiss(0.006, 0.14, curve([0, 480], [0.14, 170]), 0.6, pluck(0.006, 0.12), 0.8, 1);
      swish(t, 0, 0.5, 0.1, 2000);
    },
  },
  // the same for a bull: the beams come to lie in the turf. Earth takes the ring out of them
  rackDown: {
    n: 3,
    s: 0.8,
    sr: 24000,
    f(t) {
      thud(t, 0.006, 2.1, 0.005, 0.85);
      thud(t, 0.006 + t.u(0.1, 0.15), 0.65, 0.005, 1.2);
      t.hiss(0.006, 0.14, curve([0, 480], [0.14, 170]), 0.6, pluck(0.006, 0.12), 0.8, 1);
      for (const [at, k] of [
        [0.02, 0.2],
        [t.u(0.07, 0.11), 0.12],
        [t.u(0.17, 0.24), 0.06],
      ])
        t.strike(
          at,
          antler(t).map(([f, d, w]) => [f * 0.8, Math.min(d, 0.022), w]),
          k,
          0.0024,
        );
      swish(t, 0, 0.56, 0.11, 2000);
    },
  },
  // lying down on purpose: the same weight, let down in stages
  lie: {
    n: 2,
    s: 1.9,
    sr: 24000,
    f(t) {
      thud(t, 0.05, 0.4, 0.006);
      thud(t, 0.13, 0.3, 0.006);
      thud(t, 0.86, 0.75, 0.007, 0.8);
      swish(t, 0, 0.55, 0.24);
      swish(t, 0.7, 0.75, 0.42, 2400);
      t.hiss(1.0, 0.75, curve([0, 640], [0.75, 330]), 1.3, swell(0.16, 0.5, 0.75), 0.4);
    },
  },
  // ---- eating and drinking, heard from half a metre
  tear: {
    n: 7,
    s: 0.42,
    sr: 32000,
    f(t) {
      // lips gather the blades, then a jerk of the head and the stems go one after another, faster and faster
      const go = t.u(0.09, 0.14),
        d = t.u(0.09, 0.17);
      swish(t, 0, go + 0.05, 0.12, 3400);
      t.grains(
        go,
        d,
        s => 130 + 1500 * (s / d) ** 2,
        s => [t.u(1100, 8800), t.u(0.0008, 0.0032), t.u(0.15, 1) * (0.45 + (0.55 * s) / d)],
        0.85,
      );
      t.hiss(go, d + 0.02, curve([0, 1900], [d, 4300]), 0.8, s => (s < d ? (s / d) ** 1.6 : Math.exp((d - s) * 260)), 0.5);
      t.strike(
        go + d * 0.97,
        [
          [t.u(900, 1400), 0.007, 1],
          [t.u(2300, 3300), 0.004, 0.9],
        ],
        0.55,
        0.0002,
      );
      swish(t, go + d, 0.16, 0.1, 2700);
      t.thin(300);
    },
  },
  chew: {
    n: 8,
    s: 0.42,
    sr: 32000,
    f(t, i) {
      // one stroke of the molars: crisp where stems give way, then a wet slide. Later strokes of a mouthful are wetter
      const w = i / 7,
        d = t.u(0.17, 0.25),
        e = swell(0.04, d * 0.6, d);
      t.strike(
        0.012,
        [
          [t.u(210, 270), 0.03, 1],
          [t.u(430, 560), 0.018, 0.6],
        ],
        0.5,
        0.002,
      );
      t.grains(
        0.01,
        d,
        s => (520 - 260 * w) * e(s),
        () => [lerp(t.u(500, 3600), t.u(400, 1900), w), t.u(0.002, 0.007), t.u(0.1, 1) ** 1.6],
        0.75,
      );
      t.hiss(0.01, d, curve([0, 850], [d * 0.5, 1250], [d, 620]), 1, s => e(s) * (0.7 + 0.3 * Math.sin(s * 190)), 0.36);
      wet(t, 0.05, d + 0.04, 4 + 12 * w, 0.0011, 0.0046, 0.07);
      t.hiss(d + 0.03, 0.05, curve([0, 1500], [0.05, 700]), 2, swell(0.012, 0.03, 0.05), 0.12 + 0.12 * w); // lips part
    },
  },
  swallow: {
    n: 3,
    s: 0.45,
    sr: 24000,
    f(t) {
      t.ring(0.02, 1050 * t.about(0.2), 0.01, 0.25);
      t.hiss(0.03, 0.12, curve([0, 520], [0.12, 210]), 3, swell(0.03, 0.08, 0.12), 0.8);
      t.bubble(0.07, t.u(0.009, 0.012), 0.5, 0.2, 2.4);
      t.bubble(0.115, t.u(0.012, 0.016), 0.4, 0.2, 2.4);
      t.hiss(0.2, 0.2, curve([0, 260], [0.2, 170]), 2.4, swell(0.05, 0.14, 0.2), 0.25);
    },
  },
  sip: {
    n: 6,
    s: 0.95,
    sr: 32000,
    f(t) {
      // lips just closed on the water: air slips in beside it, a thin suck that climbs, a small pop, and what runs off the chin
      const d = t.u(0.26, 0.4),
        up = curve([0, t.u(420, 560)], [d * 0.7, t.u(900, 1200)], [d, t.u(1400, 1900)]);
      t.hiss(0.02, d, up, 4.5, s => swell(0.07, 0.05, d)(s) * (0.55 + 0.45 * Math.sin(s * 163 + 3 * Math.sin(s * 41))), 1.1);
      t.hiss(0.02, d, s => up(s) * 2.6, 2, swell(0.1, 0.05, d), 0.16);
      for (let i = 0; i < 26; i++) t.bubble(0.03 + d * t.r(), t.u(0.0011, 0.0042), 0.09 * t.r(), 0.3);
      t.ring(0.02 + d, 620 * t.about(0.2), 0.022, 0.4);
      t.hiss(0.02 + d, 0.03, 1800, 1, pluck(0.002, 0.024), 0.25);
      let s = d + t.u(0.12, 0.2);
      for (let i = 0; i < 3 && s < 0.85; i++, s += t.u(0.07, 0.24)) {
        t.strike(s, [[t.u(3500, 5200), 0.004, 1]], 0.08, 0.0001);
        t.bubble(s + 0.007, t.u(0.00095, 0.0019), t.u(0.12, 0.3), 0.35);
      }
    },
  },
  // ---- water
  splash: {
    n: 4,
    s: 1.5,
    sr: 24000,
    f(t) {
      t.hiss(0.002, 0.16, curve([0, 2600], [0.16, 700]), 0.45, pluck(0.0025, 0.14), 1.5);
      thud(t, 0.004, 0.8, 0.002, 1.1);
      for (let i = 0; i < 5; i++) t.bubble(0.05 + 0.13 * t.r(), t.u(0.012, 0.024), t.u(0.3, 0.75), 0.3);
      spray(t, 0.03, 0.95, 420, 0.24);
      t.hiss(0.05, 1.2, curve([0, 2600], [1.2, 5200]), 0.5, pluck(0.12, 1.1), 0.3);
      spray(t, 0.34, 0.8, 200, 0.16, 0.5); // what went up comes down
    },
  },
  dip: {
    n: 4,
    s: 0.7,
    sr: 32000,
    f(t) {
      t.hiss(0.002, 0.06, curve([0, 2700], [0.06, 1100]), 0.5, pluck(0.002, 0.05), 0.5);
      t.bubble(0.03, t.u(0.007, 0.012), 0.6, 0.3);
      t.bubble(0.06, t.u(0.004, 0.007), 0.4, 0.3);
      spray(t, 0.02, 0.5, 90, 0.16);
    },
  },
  // a leg pushed through water: no slap, a fold of water that gurgles past the shin
  wade: {
    n: 6,
    s: 0.85,
    sr: 24000,
    f(t) {
      const e = swell(0.2, 0.45, 0.8);
      t.hiss(0, 0.8, curve([0, 500], [0.25, 1150], [0.8, 420]), 0.7, e, 0.55);
      t.hiss(0, 0.8, curve([0, 2300], [0.3, 3800], [0.8, 2400]), 0.6, e, 0.11);
      for (let i = 0; i < 130; i++) {
        const s = 0.78 * (0.5 * (t.r() + t.r()));
        t.bubble(s, 0.0009 * (1 - t.r() * 0.97) ** -0.66, 0.2 * e(s) * t.u(0.15, 1), 0.16);
      }
      for (let i = 0; i < 4; i++) t.bubble(t.u(0.2, 0.55), t.u(0.008, 0.015), t.u(0.12, 0.32), 0.25);
    },
  },
  plop: {
    n: 3,
    s: 1.0,
    sr: 32000,
    f(t) {
      for (let s = 0.004, i = 0; i < 7 && s < 0.9; i++, s += t.u(0.05, 0.19)) {
        const k = t.u(0.4, 1),
          p = t.about(0.25);
        t.strike(
          s,
          [
            [165 * p, 0.03, 1],
            [290 * p, 0.02, 0.9],
            [520 * p, 0.011, 0.6],
          ],
          k,
          0.0018,
        );
        t.hiss(s, 0.03, 900, 0.8, pluck(0.0015, 0.026), 0.35 * k, 1);
        t.grains(
          s,
          0.03,
          () => 260,
          () => [t.u(1500, 5000), 0.003, t.u(0.1, 1)],
          0.12 * k,
        );
      }
    },
  },
  mud: {
    n: 3,
    s: 0.9,
    sr: 24000,
    f(t) {
      thud(t, 0.004, 0.7, 0.005, 0.8);
      const e = swell(0.1, 0.5, 0.85);
      t.hiss(0, 0.85, curve([0, 900], [0.3, 480], [0.85, 760]), 1.1, s => e(s) * (0.5 + 0.5 * Math.sin(s * 44 + 2 * Math.sin(s * 17))), 0.8);
      for (let i = 0; i < 46; i++) {
        const s = 0.8 * t.r();
        t.bubble(s, t.u(0.003, 0.013), 0.25 * e(s) * t.r(), 0.3);
      }
    },
  },
  // ---- coat, bark, air
  // A 330 kg animal shakes itself about four times a second; loose skin and both ears swing round and slap at the end of each turn
  shake: {
    n: 2,
    s: 1.75,
    sr: 24000,
    f(t) {
      const hz = 3.9 * t.about(0.06),
        e = curve([0, 0], [0.2, 0.75], [0.6, 1], [1.2, 0.7], [1.6, 0]);
      t.hiss(
        0,
        1.65,
        s => 800 + 900 * Math.abs(Math.sin(Math.PI * hz * s)),
        0.6,
        s => e(s) * (0.14 + Math.abs(Math.sin(Math.PI * hz * s)) ** 2.2),
        0.75,
      );
      t.hiss(0, 1.65, 4200, 0.6, s => e(s) * Math.abs(Math.sin(Math.PI * hz * s)) ** 3, 0.16);
      for (let i = 0; i < 13; i++) {
        const s = (i + 0.96) / hz / 2 + t.u(-0.012, 0.012);
        if (s > 1.55) break;
        for (const d of [0, t.u(0.02, 0.045)])
          t.strike(
            s + d,
            [
              [t.u(520, 760), 0.013, 1],
              [t.u(1200, 1700), 0.008, 0.7],
              [t.u(2400, 3200), 0.004, 0.35],
            ],
            0.85 * e(s) * t.u(0.4, 1),
            0.0005,
          );
        t.hiss(s, 0.03, 1500, 0.7, pluck(0.001, 0.024), 0.6 * e(s));
      }
      for (let i = 0; i < 4; i++) thud(t, 0.25 + i * 0.27 + t.u(-0.05, 0.05), 0.2, 0.005);
    },
  },
  rub: {
    n: 5,
    s: 0.95,
    sr: 24000,
    f(t) {
      // tines dragged over bark: ridge after ridge, the trunk hums along, now and then a flake lets go
      const d = t.u(0.55, 0.85),
        e = swell(0.1, 0.2, d),
        p = t.about(0.2),
        trunk = [
          [148 * p, 0.09, 1],
          [263 * p, 0.07, 0.9],
          [431 * p, 0.045, 0.6],
        ],
        a = antler(t).filter(m => m[0] > 300 && m[0] < 3500);
      for (let s = 0.01; s < d; s += t.about(0.7) / 62) {
        const k = e(s) * t.u(0.15, 1);
        t.strike(s, trunk, 0.15 * k, 0.0009);
        t.strike(
          s,
          a.filter(() => t.r() < 0.12),
          0.18 * k,
          0.0005,
        );
      }
      t.grains(
        0,
        d,
        s => 1500 * e(s),
        () => [t.u(600, 4600), t.u(0.001, 0.004), t.u(0.1, 1) ** 2],
        0.6,
      );
      t.hiss(0, d, curve([0, 1300], [d / 2, 2100], [d, 1500]), 0.8, e, 0.3);
      for (let i = 0; i < 2; i++)
        t.strike(
          t.u(0.1, d),
          [
            [t.u(900, 1500), 0.012, 1],
            [t.u(2300, 3500), 0.007, 1],
          ],
          0.4,
          0.0002,
        );
    },
  },
  whoosh: {
    n: 3,
    s: 0.45,
    sr: 24000,
    f(t) {
      const p = t.about(0.15);
      t.hiss(0, 0.43, curve([0, 260 * p], [0.19, 780 * p], [0.43, 240 * p]), 1.1, swell(0.18, 0.22, 0.43), 1);
      t.hiss(0.05, 0.3, curve([0, 900], [0.13, 1900], [0.3, 900]), 1.4, swell(0.12, 0.16, 0.3), 0.18);
    },
  },
  heart: {
    n: 1,
    s: 0.6,
    sr: 24000,
    f(t) {
      for (const [at, k, p] of [
        [0.005, 1, 1],
        [0.24, 0.7, 1.3],
      ]) {
        t.strike(
          at,
          [
            [44 * p, 0.12, 1],
            [71 * p, 0.09, 1],
            [118 * p, 0.05, 0.6],
          ],
          k,
          0.006,
        );
        t.hiss(at, 0.09, 150, 0.8, pluck(0.012, 0.08), 0.35 * k, 1);
      }
    },
  },
  // ---- the car and the fence
  thunk: {
    n: 3,
    s: 0.9,
    sr: 32000,
    f(t) {
      // a door skin: thin sheet, dozens of modes, most of them damped by what hangs behind it
      const p = t.about(0.06);
      for (let i = 0; i < 26; i++)
        t.ring(0.002 + 0.002 * t.r(), 74 * p * (1 + i * 0.83 + t.u(-0.2, 0.2)), t.u(0.06, 0.34) / (1 + i * 0.07), t.u(0.3, 1) / (1 + i * 0.12));
      t.strike(
        0.002,
        [
          [52, 0.16, 1],
          [88, 0.13, 1],
        ],
        1.6,
        0.002,
      );
      t.hiss(0.002, 0.05, 1500, 0.6, pluck(0.0008, 0.04), 0.9);
      for (let s = 0.05; s < 0.4; s += t.u(0.014, 0.05))
        t.strike(
          s,
          [
            [t.u(900, 2600), 0.02, 1],
            [t.u(3000, 5200), 0.01, 0.6],
          ],
          0.16 * Math.exp(-s * 8),
          0.0002,
        );
    },
  },
  glass: {
    n: 2,
    s: 1.5,
    sr: 32000,
    f(t) {
      t.hiss(0.001, 0.05, 5200, 0.5, pluck(0.0005, 0.045), 1.1);
      t.strike(
        0.001,
        [
          [820, 0.02, 1],
          [1900, 0.014, 1],
          [3300, 0.01, 1],
        ],
        0.7,
        0.0002,
      );
      t.grains(
        0.002,
        0.3,
        s => 1500 * Math.exp(-s * 16),
        () => [t.u(2600, 14000), t.u(0.006, 0.05), t.u(0.05, 0.6)],
        0.3,
      );
      t.grains(
        0.16,
        1.2,
        s => 95 * Math.exp(-s * 2.6),
        () => [t.u(3000, 12500), t.u(0.02, 0.09), t.u(0.05, 1) ** 2],
        0.34,
      );
    },
  },
  crack: {
    n: 3,
    s: 0.7,
    sr: 32000,
    f(t) {
      // a dry rail: fibres go first, then the whole rail, then the halves knock together
      const p = t.about(0.12),
        rail = [
          [172 * p, 0.12, 1],
          [349 * p, 0.09, 1],
          [588 * p, 0.06, 0.9],
          [942 * p, 0.035, 0.7],
          [1530 * p, 0.02, 0.6],
          [2600 * p, 0.012, 0.5],
        ];
      t.grains(
        0,
        0.05,
        s => 200 + s * 9000,
        () => [t.u(900, 5200), t.u(0.002, 0.008), t.u(0.1, 1)],
        0.45,
      );
      t.strike(0.045, rail, 1.5, 0.00012);
      t.hiss(0.045, 0.05, 2300, 0.5, pluck(0.0005, 0.045), 1.4);
      t.grains(
        0.05,
        0.2,
        s => 700 * Math.exp(-s * 18),
        () => [t.u(700, 4600), t.u(0.002, 0.01), t.u(0.1, 1)],
        0.4,
      );
      t.strike(0.15 + t.u(0, 0.05), rail, 0.42, 0.0004);
      t.strike(0.31 + t.u(0, 0.1), rail, 0.24, 0.0006);
    },
  },
};
for (const g in steps)
  for (const hard of [0, 1])
    SOUNDS[`step.${g}.${hard}`] = {
      n: 5,
      s: LONG[g],
      sr: g === 'mud' || g === 'wood' ? 24000 : 32000,
      in: g === 'snow' ? 'snow' : undefined,
      f: t => steps[g](t, hard),
    };

// ---- beds that run for as long as the game does. wide: left and right are made separately, so they never collapse into the middle
Object.assign(SOUNDS, {
  // Needles hum where air breaks off them: 0.2 x speed / thickness, some 400 to 1600 Hz for a millimetre. Many trees, many tones
  needles: {
    n: 1,
    s: 11.5,
    sr: 12000,
    wide: 1,
    loop: 1.5,
    f(t) {
      for (let i = 0; i < 7; i++) {
        const f = 330 * 1.33 ** i,
          a = t.u(0.2, 0.5),
          b = t.u(0.5, 1.1),
          c = t.u(0, 6);
        t.hiss(
          0,
          11.5,
          s => f * (1 + 0.16 * Math.sin(s * b + c)),
          1.6,
          s => 0.65 + 0.35 * Math.sin(s * a * 3 + c * 2),
          1 / (1 + i * 0.42),
        );
      }
      t.hiss(0, 11.5, 170, 0.5, () => 1, 0.9, 1);
    },
  },
  // dry autumn grass: thin blades hiss high and tick against each other
  grass: {
    n: 1,
    s: 6.6,
    sr: 22050,
    wide: 1,
    loop: 1.2,
    f(t) {
      const w = [t.u(0.8, 1.4), t.u(2, 3.1), t.u(4, 6)];
      const e = s => 0.6 + 0.2 * Math.sin(s * w[0]) + 0.13 * Math.sin(s * w[1] + 1) + 0.1 * Math.sin(s * w[2] + 2);
      t.hiss(0, 6.6, s => 3300 + 900 * Math.sin(s * w[0] + 1), 0.6, e, 0.8);
      t.hiss(0, 6.6, 6800, 0.7, s => e(s) ** 2, 0.4);
      t.grains(
        0,
        6.6,
        s => 170 * e(s) ** 2,
        () => [t.u(1900, 7800), t.u(0.001, 0.005), t.u(0.05, 1) ** 2],
        0.8,
      );
    },
  },
  creek: {
    n: 1,
    s: 9,
    sr: 22050,
    wide: 1,
    loop: 1.5,
    f(t) {
      // bubbles by the thousand, small ones far more common than big ones, in riffles that swell and fade; under them the rush
      const w = [t.u(0.5, 0.9), t.u(1.3, 2.3), t.u(3.4, 5)],
        e = s => 0.55 + 0.22 * Math.sin(s * w[0]) + 0.17 * Math.sin(s * w[1] + 2) + 0.12 * Math.sin(s * w[2]);
      for (let s = 0; s < 8.95; s -= Math.log(1 - t.r()) / (820 * e(s))) t.bubble(s, 0.00068 * (1 - t.r() * 0.985) ** -0.6, 0.16 * t.r() ** 1.6, 0.1);
      for (let s = 0; s < 8.8; s -= Math.log(1 - t.r()) / (16 * e(s) ** 2)) {
        // a gurgle: one pocket of air giving up a few bubbles, each a little smaller
        let r = t.u(0.005, 0.0115);
        for (let i = 0, q = s; i < 4 && q < 8.8; i++, q += t.u(0.014, 0.05), r *= t.u(0.75, 0.97)) t.bubble(q, r, t.u(0.05, 0.22), 0.2);
      }
      t.hiss(0, 9, 520, 0.5, s => 0.8 + 0.2 * Math.sin(s * w[1]), 0.17);
      t.hiss(0, 9, 2600, 0.5, e, 0.055);
    },
  },
  rain: {
    n: 1,
    s: 6.2,
    sr: 24000,
    in: 'rain',
    wide: 1,
    loop: 1,
    f(t) {
      t.hiss(0, 6.2, 5200, 0.45, () => 1, 0.22);
      t.hiss(0, 6.2, 900, 0.5, () => 1, 0.05);
      t.grains(
        0,
        6.2,
        () => 420,
        () => [t.u(900, 7000), t.u(0.0012, 0.006), 0.05 + 0.95 * t.r() ** 5],
        0.5,
      );
      for (let i = 0; i < 26; i++)
        t.strike(
          6.1 * t.r(),
          [
            [t.u(420, 900), 0.012, 1],
            [t.u(1500, 2600), 0.007, 0.8],
          ],
          0.3 * t.r(),
          0.0005,
        );
    },
  },
  // One of the insects in the reference clip: short ticks near 5.6 kHz, about nine a second. Several of them, none in step
  insects: {
    n: 1,
    s: 6.2,
    sr: 20000,
    wide: 1,
    loop: 0.8,
    f(t) {
      for (let k = 0; k < 6; k++) {
        const f = t.u(5000, 7400),
          hz = t.u(7.5, 11.5),
          a = 0.12 + 0.88 * t.r() ** 2,
          on = t.u(2.4, 5),
          c = t.u(0, 9);
        for (let s = t.r(); s < 6.1; s += t.about(0.05) / hz) {
          const e = clamp(Math.sin(((s + c) / on) * 2) * 3 + 1.4, 0, 1);
          if (e > 0.02) for (let j = 0; j < 4; j++) t.ring(s + j * 0.0052, f * t.about(0.01), 0.009, a * e * 0.4);
        }
      }
      // a grasshopper takes off now and then, wings snapping
      for (const at of [t.u(1, 3), t.u(3.7, 4.8)]) {
        const k = t.u(0.1, 0.4),
          d = t.u(0.5, 1.1);
        for (let s = 0; s < d; s += t.about(0.1) / 38)
          t.strike(
            at + s,
            [
              [t.u(2600, 3600), 0.005, 1],
              [t.u(5200, 7600), 0.003, 1],
            ],
            k * Math.sin((Math.PI * s) / d),
            0.0001,
          );
      }
    },
  },
  // the player's lungs. A big chest through a long nose: out is lower and fuller than in
  out: { n: 1, s: 5.2, sr: 24000, loop: 0.6, f: t => nose(t, 1, 5.2) },
  in: { n: 1, s: 4.7, sr: 24000, loop: 0.6, f: t => nose(t, 1.45, 4.7) },
  rasp: {
    n: 1,
    s: 4.3,
    sr: 24000,
    loop: 0.5,
    f(t) {
      // a dry throat rattling at the edge of voice
      t.throat(0, 4.3, { f: s => 47 + 9 * Math.sin(s * 5.1) + 5 * Math.sin(s * 13), a: () => 1, rough: () => 1, air: () => 1.4, len: 0.58, mouth: () => 0.8 });
    },
  },
  // hide, legs and air when it runs
  rush: {
    n: 1,
    s: 6.1,
    sr: 22050,
    loop: 0.6,
    f(t) {
      t.hiss(
        0,
        6.1,
        s => 520 + 160 * Math.sin(s * 3.7),
        0.6,
        s => 0.8 + 0.2 * Math.sin(s * 9.3),
        1,
      );
      t.hiss(0, 6.1, 2900, 0.5, s => 0.7 + 0.3 * Math.sin(s * 6.1 + 1), 0.26);
      t.grains(
        0,
        6.1,
        () => 150,
        () => [t.u(1500, 6500), t.u(0.001, 0.004), t.u(0.05, 1) ** 2],
        0.8,
      );
    },
  },
  // The valley answers. In the reference clip the call hangs among the trees some 18 dB under itself and takes 2.1 s to die at 2.2 kHz.
  // On top of that, single slaps: the near trees, the far ones, the slope behind them. Air eats the highest notes on the way
  valley: {
    n: 1,
    s: 3.8,
    sr: 24000,
    wide: 1,
    f(t, i, ch) {
      const slap = (at, k, spread, f) => t.hiss(at + (ch ? 0.011 : 0), spread * 4, f, 0.5, pluck(spread * 0.35, spread * 3), k, 1);
      t.hiss(0.03, 3.7, curve([0, 5200], [0.8, 3600], [2, 2300], [3.7, 1300]), 0.5, pluck(0.05, 2.1), 0.34, 1);
      slap(0.31, 0.42, 0.045, 4600);
      slap(0.52, 0.34, 0.06, 3900);
      slap(0.86, 0.4, 0.09, 3200);
      slap(1.37, 0.2, 0.15, 2300);
      t.thin(210).thin(210); // open ground gives no low notes back
    },
  },
});
function nose(t, up, dur) {
  // turbulence at the nostrils, coloured by the passages behind them, and never quite even
  const e = s => 0.8 + 0.12 * Math.sin(s * 21) + 0.1 * Math.sin(s * 47 + 1);
  for (const [f, q, a] of [
    [330, 3, 1],
    [720, 3.5, 0.75],
    [1180, 4, 0.5],
    [1750, 4, 0.34],
    [2600, 3, 0.2],
  ])
    t.hiss(0, dur, s => f * up * (1 + 0.03 * Math.sin(s * 7 + f)), q, e, a);
  t.hiss(0, dur, 3600 * up, 0.5, e, 0.12);
}
