// The other animals: wolves, a bear, deer, bison and the small ones. Built with the same throat, whistle and noise as the elk, at their own size:
// a tract of L metres rings at 87.5/L Hz and every 175/L above it, so a wolf (0.23 m) growls near 380 Hz and a bison (0.75 m) near 117.
// Howls: 150 to 780 Hz, 1.1 to 12.8 s, few overtones (Palacios and others 2007). Growls and barks are noisy, 320 to 900 Hz.
// Fox barks 0.7 to 3.6 kHz. Ground squirrel chirps 3 to 8 kHz. A bird of one kilo beats its wings 11 times a second as it takes off, one
// of half a kilo 16 times (Tobalske and Dial 2000). For the bear, the deer and the bison no measurements were found: they follow from their size.
import { curve, swell, pluck, clamp, lerp, TAU } from './synth.js';
import { wet, swish, thud } from './sounds.js';

// ---- wolves. Points of [seconds, Hz] per howl; no two wolves sing the same line
const HOWLS = [
  // a full one: up in half a second, held, let down slowly
  { p: [[0, 262], [0.32, 392], [0.7, 452], [1.9, 462], [3.1, 438], [4.1, 402], [4.75, 318]], s: 4.8 },
  // the old male: low and long
  { p: [[0, 178], [0.5, 268], [1.1, 322], [2.6, 334], [4.0, 326], [4.9, 292], [5.45, 208]], s: 5.5 },
  // one that breaks: a sudden step down, as wolves do in a chorus
  { p: [[0, 318], [0.35, 512], [0.85, 588], [1.55, 574], [1.6, 446], [2.6, 462], [3.4, 420], [3.95, 322]], s: 4.0 },
  // a young one: high and unsteady
  { p: [[0, 402], [0.25, 590], [0.6, 668], [1.2, 612], [1.75, 676], [2.4, 596], [2.95, 420]], s: 3.0, wave: 0.03 },
]; // prettier-ignore
const howl = (t, i) => {
  const { p, s, wave = 0.006 } = HOWLS[i],
    f0 = curve(...p),
    ph = t.u(0, 6),
    f = x => f0(x) * (1 + wave * Math.sin(x * 8.3 + ph) + 0.004 * Math.sin(x * 31 + ph)),
    a = curve([0, 0], [0.22, 0.35], [0.8, 0.9], [s * 0.45, 1], [s * 0.8, 0.7], [s - 0.02, 0]);
  t.reed(0.01, s, {
    f,
    a,
    breath: curve([0, 0.35], [0.4, 0.05], [s * 0.8, 0.06], [s, 0.4]),
    chaos: curve([0, 0.16], [0.25, 0.004], [s * 0.86, 0.006], [s, 0.14]),
    len: 0.24,
    q: 0.35,
    tilt: 1.75,
    harm: 7,
    bright: [980, 330, 0.9], // lips pushed forward make a second hump near 1 kHz
  });
  // the throat before the voice catches, and the air under it
  t.throat(0.01, 0.4, { f: () => f0(0) * 0.5, a: swell(0.06, 0.25, 0.4), rough: () => 0.5, air: () => 0.7, len: 0.24, mouth: () => 0.4, amp: 0.12 });
  t.hiss(
    0.01,
    s,
    x => f(x) * 2.1,
    3,
    x => a(x),
    0.018,
  );
};
const growl = (t, d, { f = 82, open = 0.25, rough = 0.85, air = 1, len = 0.23, tilt = 2600, edge = 0.7, amp = 1, a = null }) => {
  const p = t.about(0.12),
    hz = t.u(3.2, 5.5);
  t.throat(0.01, d, {
    f: s => f * p * (1 + 0.1 * Math.sin(s * hz) + 0.05 * Math.sin(s * hz * 3.1)),
    a: a || (s => swell(0.12, 0.3, d)(s) * (0.75 + 0.25 * Math.sin(s * hz * 1.7 + 1))),
    rough: () => rough,
    air: () => air,
    len,
    mouth: () => open,
    poles: 9,
    tilt,
    edge,
    amp,
  });
};
// teeth on teeth: enamel, a very short hard tick over the hollow of the jaw
const teeth = (t, at, k, size = 1) => {
  const p = t.about(0.1) / size;
  t.strike(at, [[1350 * p, 0.013, 0.8], [2650 * p, 0.009, 1], [4200 * p, 0.006, 0.8], [6100 * p, 0.004, 0.4]], k, 0.00009); // prettier-ignore
  t.strike(at, [[310 * p, 0.03, 1], [560 * p, 0.022, 1], [870 * p, 0.014, 0.7]], 0.8 * k, 0.0006); // prettier-ignore
  t.hiss(at, 0.014, 3000, 0.6, pluck(0.0004, 0.012), 0.5 * k);
};
// air pushed out of a big chest through nose and lips
const huff = (t, at, d, lo, k, size) => {
  const e = curve([0, 0], [0.018, 1], [d * 0.35, 0.6], [d, 0]);
  for (const [m, q, a] of [[1, 2, 1], [2.35, 2.4, 0.75], [4.4, 2.6, 0.42], [7.6, 2, 0.2]]) t.hiss(at, d, curve([0, lo * m * 1.15], [d, lo * m * 0.8]), q, e, a * k); // prettier-ignore
  t.throat(at, d * 0.8, {
    f: curve([0, 58 / size], [d, 40 / size]),
    a: e,
    rough: () => 0.9,
    air: () => 1.5,
    len: 0.45 * size,
    mouth: () => 0.3,
    tilt: 900,
    amp: 0.4 * k,
  });
};

export const BEASTS = {
  howl: { n: 4, s: 5.6, sr: 16000, in: 'wolf', late: 4, fade: 0.05, f: howl },
  growl: {
    n: 3,
    s: 1.9,
    sr: 16000,
    in: 'wolf',
    f(t) {
      const d = t.u(1.3, 1.8);
      growl(t, d, { f: 78 });
      t.hiss(0.01, d, 420, 2.2, swell(0.15, 0.3, d), 0.05);
    },
  },
  // the lips go up: more edge, more air, and the voice cracks upwards at the end
  snarl: {
    n: 3,
    s: 1,
    sr: 22050,
    in: 'wolf',
    f(t) {
      const d = t.u(0.5, 0.9),
        a = curve([0, 0], [0.05, 1], [d * 0.55, 0.8], [d * 0.7, 1], [d, 0]);
      growl(t, d, { f: 118, open: 0.9, rough: 1, air: 1.7, tilt: 5200, edge: 1.2, a });
      t.hiss(0.01, d, curve([0, 1500], [d * 0.7, 2500], [d, 1700]), 1.2, s => a(s) * (0.7 + 0.3 * Math.sin(s * 740)), 0.12);
    },
  },
  wolfBark: {
    n: 4,
    s: 0.4,
    sr: 22050,
    in: 'wolf',
    f(t) {
      const d = t.u(0.12, 0.19),
        p = t.about(0.12),
        f = curve([0, 330 * p], [d * 0.25, 640 * p], [d * 0.6, 520 * p], [d, 300 * p]),
        a = curve([0, 0], [0.012, 1], [d * 0.5, 0.7], [d, 0]);
      t.throat(0.004, d, { f, a, rough: () => 0.8, air: () => 1.6, len: 0.22, mouth: curve([0, 0.2], [d * 0.3, 1], [d, 0.3]), poles: 8, tilt: 5000, edge: 1 });
      t.reed(0.004, d, { f, a, chaos: () => 0.5, breath: () => 0.5, len: 0.23, tilt: 1.1, harm: 5, amp: 0.14 });
      t.hiss(0.004, d, 1500, 1, a, 0.1);
    },
  },
  // hurt: thin, high, falling, and often twice
  yelp: {
    n: 3,
    s: 0.75,
    sr: 22050,
    in: 'wolf',
    f(t, i) {
      for (let j = 0, at = 0.004; j < 1 + (i % 3); j++, at += t.u(0.17, 0.24)) {
        const d = t.u(0.1, 0.17),
          p = t.about(0.12) * (1 - 0.1 * j);
        t.reed(at, d, {
          f: curve([0, 700 * p], [d * 0.2, 1420 * p], [d * 0.55, 1180 * p], [d, 620 * p]),
          a: curve([0, 0], [0.012, 1], [d * 0.6, 0.7], [d, 0]),
          chaos: curve([0, 0.2], [d * 0.3, 0.02], [d, 0.4]),
          breath: () => 0.12,
          len: 0.22,
          tilt: 1.1,
          harm: 6,
          bright: [2700, 900, 1.6],
          amp: 1 - 0.3 * j,
        });
      }
    },
  },
  // jaws closing on hide: teeth, a thick grip, hair and skin pulled
  bite: {
    n: 4,
    s: 0.55,
    sr: 22050,
    in: 'wolf',
    f(t) {
      teeth(t, 0.003, 0.35);
      thud(t, 0.004, 0.7, 0.002, 1.25);
      t.hiss(0.004, 0.08, curve([0, 900], [0.08, 380]), 0.9, pluck(0.003, 0.07), 0.9);
      wet(t, 0.02, 0.16, 12, 0.002, 0.006, 0.12, 4);
      const d = t.u(0.2, 0.34);
      t.grains(0.09, d, s => 260 + 900 * (s / d), () => [t.u(420, 2600), t.u(0.002, 0.006), t.u(0.1, 1) ** 1.6], 0.34); // prettier-ignore
      t.hiss(0.09, d, curve([0, 620], [d, 1250]), 1.1, swell(0.08, 0.08, d), 0.3);
    },
  },
  // and closing on nothing
  jaws: {
    n: 4,
    s: 0.3,
    sr: 32000,
    in: 'wolf',
    f(t, i) {
      teeth(t, 0.002, 1);
      if (i % 2) teeth(t, 0.002 + t.u(0.07, 0.14), 0.6);
    },
  },
  // ---- the bear
  huff: {
    n: 4,
    s: 1.15,
    sr: 16000,
    in: 'bear',
    f(t, i) {
      for (let j = 0, at = 0.004; j < 1 + (i % 3); j++, at += t.u(0.3, 0.38)) huff(t, at, t.u(0.2, 0.3), 235 * t.about(0.08), 1 - 0.18 * j, 1);
    },
  },
  bearRoar: {
    n: 3,
    s: 2.5,
    sr: 22050,
    in: 'bear',
    late: 0.6,
    f(t) {
      const d = t.u(1.6, 2.3),
        p = t.about(0.1),
        a = curve([0, 0], [0.09, 0.85], [d * 0.3, 1], [d * 0.55, 0.75], [d * 0.65, 0.95], [d, 0]);
      t.throat(0.01, d, {
        f: s => curve([0, 72 * p], [d * 0.25, 128 * p], [d * 0.6, 112 * p], [d, 58 * p])(s) * (1 + 0.05 * Math.sin(s * 43)),
        a,
        rough: () => 1,
        air: () => 1.6,
        len: 0.4,
        mouth: curve([0, 0.2], [d * 0.2, 1], [d * 0.8, 0.9], [d, 0.2]),
        poles: 11,
        tilt: 4200,
        edge: 1.1,
      });
      // a second fold beating against the first is what makes it tear
      t.throat(0.01, d, {
        f: s => 47 * p * (1 + 0.08 * Math.sin(s * 19)),
        a,
        rough: () => 1,
        air: () => 0.6,
        len: 0.4,
        mouth: () => 0.8,
        poles: 9,
        tilt: 2600,
        amp: 0.6,
      });
      t.hiss(0.01, d, curve([0, 700], [d * 0.3, 1250], [d, 600]), 1, a, 0.09);
    },
  },
  // Lips and jaw popped shut on a hollow mouth, fast and uneven: the last warning
  jawPop: {
    n: 3,
    s: 1.2,
    sr: 22050,
    in: 'bear',
    f(t) {
      const n = 3 + ((t.r() * 4) | 0);
      for (let i = 0, at = 0.004; i < n && at < 1.05; i++, at += t.u(0.11, 0.27)) {
        const k = t.u(0.45, 1),
          p = t.about(0.14);
        t.strike(at, [[395 * p, 0.03, 1], [690 * p, 0.024, 1], [1120 * p, 0.015, 0.7], [1900 * p, 0.008, 0.4]], k, 0.0003); // prettier-ignore
        teeth(t, at + 0.002, 0.3 * k, 1.7);
        t.bubble(at + 0.006, t.u(0.005, 0.0075), 0.16 * k, 0.3, 3);
        t.hiss(at + 0.01, 0.06, 900, 1.3, pluck(0.01, 0.05), 0.12 * k);
      }
    },
  },
  // ---- deer: the alarm is one hard blow through a narrow nose, with a whistle in it
  deerSnort: {
    n: 4,
    s: 0.55,
    sr: 32000,
    in: 'deer',
    f(t) {
      const d = t.u(0.2, 0.36),
        p = t.about(0.1),
        e = curve([0, 0], [0.009, 1], [d * 0.3, 0.6], [d, 0]);
      for (const [f, q, a] of [[760, 2.4, 0.6], [1650, 3, 1], [2900, 3.4, 0.95], [4700, 2.4, 0.5]]) t.hiss(0.003, d, curve([0, f * p * 1.15], [d, f * p * 0.86]), q, e, a); // prettier-ignore
      t.hiss(0.003, d, curve([0, 2350 * p], [d * 0.2, 2750 * p], [d, 1900 * p]), 22, s => e(s) * (0.6 + 0.4 * Math.sin(s * 160)), 0.55);
      t.hiss(0.003, 0.05, 6200, 0.6, pluck(0.001, 0.04), 0.4);
    },
  },
  // ---- bison: a ton of animal, everything an octave below the elk
  bisonGrunt: {
    n: 4,
    s: 0.8,
    sr: 16000,
    in: 'bison',
    f(t) {
      const d = t.u(0.38, 0.7),
        p = t.about(0.14);
      t.throat(0.008, d, {
        f: curve([0, 44 * p], [d * 0.25, 62 * p], [d, 36 * p]),
        a: curve([0, 0], [0.05, 1], [d * 0.5, 0.75], [d, 0]),
        rough: () => 0.75,
        air: () => 0.9,
        len: 0.75,
        mouth: curve([0, 0.05], [d * 0.3, 0.4], [d, 0.05]),
        poles: 12,
        tilt: 2400,
        edge: 1,
      });
      t.hiss(0.01, d, 330, 1.6, swell(0.05, d * 0.6, d), 0.05);
      t.hiss(0.01, d, 1100, 1, swell(0.05, d * 0.6, d), 0.04);
    },
  },
  bisonBlow: {
    n: 3,
    s: 1.1,
    sr: 22050,
    in: 'bison',
    f(t) {
      const d = t.u(0.65, 1),
        hz = t.u(17, 25),
        e = s => curve([0, 0], [0.04, 1], [d * 0.4, 0.55], [d, 0])(s) * (0.68 + 0.32 * Math.sin(TAU * hz * s + 2 * Math.sin(s * 21)));
      for (const [f, q, a] of [[190, 1.8, 1], [470, 2.2, 1], [930, 2.4, 0.7], [1650, 2, 0.4]]) t.hiss(0.004, d, curve([0, f * 1.15], [d, f * 0.8]), q, e, a); // prettier-ignore
      t.hiss(0.004, d, 3000, 0.6, e, 0.12);
      t.throat(0.01, d * 0.7, { f: () => 38, a: swell(0.05, 0.3, d * 0.7), rough: () => 1, air: () => 1, len: 0.75, mouth: () => 0.05, tilt: 800, amp: 0.4 });
    },
  },
  // ---- the small ones
  squirrel: {
    n: 3,
    s: 1.3,
    sr: 24000,
    in: 'small',
    f(t, i) {
      // one sharp chirp, or a few in a row that lose heart
      const n = [1, 3, 5][i];
      for (let j = 0, at = 0.004; j < n; j++, at += t.u(0.19, 0.25)) {
        const d = t.u(0.05, 0.085),
          f = 4700 * t.about(0.05) * (1 - 0.015 * j);
        t.reed(at, d, {
          f: curve([0, f * 0.86], [d * 0.18, f * 1.06], [d * 0.6, f], [d, f * 0.72]),
          a: curve([0, 0], [0.004, 1], [d * 0.5, 0.75], [d, 0]),
          chaos: () => 0.01,
          breath: () => 0.03,
          len: 0.05,
          q: 0,
          tilt: 2.2,
          harm: 2,
          amp: 1 - 0.13 * j,
        });
      }
    },
  },
  // A grouse goes up from under your nose. Stiff short wings: every stroke is a push of air and a slap of feathers
  grouse: {
    n: 2,
    s: 2.3,
    sr: 22050,
    in: 'small',
    f(t) {
      const hz = t.u(13, 15.5);
      swish(t, 0, 0.3, 0.6, 2600);
      for (let s = 0.02, i = 0; s < 2.1; s += t.about(0.04) / (hz * (1 - 0.1 * clamp(s, 0, 1))), i++) {
        const k = Math.min(1, 0.55 + i * 0.12) * Math.exp(-Math.max(0, s - 0.35) * 1.9);
        t.strike(s, [[74, 0.05, 1], [128, 0.04, 1], [215, 0.03, 0.8], [360, 0.02, 0.6]], 0.75 * k, 0.0024); // prettier-ignore
        t.hiss(s, 0.045, curve([0, 1100], [0.02, 2300], [0.045, 900]), 0.8, swell(0.012, 0.03, 0.045), 0.95 * k);
        t.hiss(s + 0.03, 0.03, 1500, 0.8, swell(0.01, 0.018, 0.03), 0.4 * k); // the way back up
        if (t.r() < 0.5) t.strike(s + 0.004, [[t.u(1700, 3600), 0.004, 1]], 0.3 * k, 0.0002);
      }
    },
  },
  // "wow-wow-wow": three or four quick hoarse barks, each a little lower
  foxBark: {
    n: 3,
    s: 1.1,
    sr: 22050,
    in: 'small',
    f(t, i) {
      const n = 3 + (i % 2),
        p = t.about(0.1);
      for (let j = 0, at = 0.004; j < n; j++, at += t.u(0.19, 0.24)) {
        const d = t.u(0.09, 0.13),
          q = p * (1 - 0.05 * j),
          f = curve([0, 520 * q], [d * 0.3, 930 * q], [d * 0.6, 820 * q], [d, 470 * q]),
          a = curve([0, 0], [0.012, 1], [d * 0.55, 0.75], [d, 0]);
        t.reed(at, d, { f, a, chaos: () => 0.28, breath: () => 0.4, len: 0.14, tilt: 0.7, harm: 6, bright: [1900, 700, 1.4], amp: 0.8 * (1 - 0.1 * j) });
        t.throat(at, d, {
          f: s => f(s) * 0.5,
          a,
          rough: () => 0.7,
          air: () => 1.4,
          len: 0.14,
          mouth: curve([0, 0.1], [d * 0.4, 1], [d, 0.2]),
          tilt: 5200,
          amp: 0.5,
        });
      }
    },
  },
};
