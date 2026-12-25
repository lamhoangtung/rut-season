// Everything with a throat: the bulls, the cows, the calves, and the birds of the valley.
// Pitches and lengths follow recordings of wapiti: bugles 2.95 s, high voice 0.6 to 2.4 kHz over a slow one near 160 Hz;
// cows 0.57 s, 0.5 to 2.1 kHz; calves 0.36 s, 0.74 to 1.9 kHz; newborns 0.67 s, 0.8 to 1.4 kHz (Romanow, Riede and Lingle 2025).
import { Tape, curve, swell, pluck, clamp, lerp, rng, TAU } from './synth.js';
import { wet } from './sounds.js';

// ---- the bugle. Shape read off a real bull: a low growl opens it, the voice jumps to 1.83 kHz and holds, breaks up to 2.1, climbs to
// 2.41, sinks and wavers, then the throat gives way: noise around the note, the slow voice loud below it, and a fall through 1.5 to 1 kHz.
// He came to his highest note early; most bulls climb for longer and reach it three quarters of the way through. crest: where it lies, 0..1.
export const BULLS = [
  // pitch, length, how rough, how many chuckles, how old 0..1
  { pitch: 1, long: 1, rough: 0.35, chuckles: 5, age: 0.6, crest: 0.73 }, // the player
  { pitch: 0.86, long: 1.18, rough: 0.8, chuckles: 7, age: 1, crest: 0.76 }, // an old herd bull: low, long, torn
  { pitch: 1.07, long: 0.9, rough: 0.3, chuckles: 3, age: 0.45, crest: 0.7 },
  { pitch: 1.2, long: 0.62, rough: 0.12, chuckles: 0, age: 0.1, crest: 0.6 }, // a spike trying it out
  { pitch: 0.94, long: 1.05, rough: 0.5, chuckles: 5, age: 0.8, crest: 0.78 },
  { pitch: 1.02, long: 0.78, rough: 0.95, chuckles: 4, age: 0.65, crest: 0.66 }, // hoarse from a long night
];
// when the chuckles come, counted from the first sound, for a bugle of this kind. The mouth can follow it.
export function bugleTimes({ k = 1, tired = 0, long = 1, chuckles = 5, times = null } = {}) {
  const end = 2.18 * long;
  if (times && long === 1 && chuckles === 5) return { end, chuckles: times };
  const c = [],
    gap = lerp(0.235, 0.33, tired);
  for (let i = 0, t = end + 0.08 + 0.25 * tired; i < chuckles; i++, t += gap * (1 - 0.035 * i)) c.push(t);
  return { end, chuckles: c };
}
export function bugle(t, o = {}) {
  const { pitch = 1, long = 1, rough = 0.35, k = 1, tired = 0, age = 0.6, crest = 0.73 } = o,
    r = t.r,
    L = long,
    v = s => 1 + (r() - 0.5) * s,
    top = pitch * lerp(0.86, 1, k) * (1 - 0.1 * tired),
    { end, chuckles } = bugleTimes(o),
    at = 0.01,
    jump = 0.44 + (r() - 0.5) * 0.12,
    high = clamp(2.18 * crest + (r() - 0.5) * 0.1, 0.9, 1.66);
  // the high voice
  const p = [
    [0, 560 * v(0.2)],
    [0.1, 980 * v(0.12)],
    [0.165, 1080],
    [0.18, 1835 * v(0.04)], // a jump, not a slide: the throat snaps into its whistle
    [0.36, 1820 * v(0.03)],
    [jump, 1800],
    [jump + 0.015, 2010 * v(0.03)],
    [lerp(jump, high, 0.3), 2060 * v(0.02)],
    [lerp(jump, high, 0.55), 2200 * v(0.025)],
    [lerp(jump, high, 0.8), 2300 * v(0.02)],
    [high, 2425 * v(0.025)],
    [high + 0.1, 2390 * v(0.015)],
    [high + 0.2, 2215 * v(0.03)],
    [Math.max(1.85, high + 0.23), 2170 * v(0.03)],
    [1.9, 2070 * v(0.04)],
    // then it does not slide down but breaks, step by step, into its lower notes
    [1.905, 1790 * v(0.05)],
    [1.955, 1720],
    [1.96, 2120 * v(0.05)],
    [2.0, 1980],
    [2.005, 1480 * v(0.05)],
    [2.07, 1430],
    [2.075, 1030 * v(0.05)],
    [2.18, 930],
  ].map(([s, f]) => [s * L, f * top]);
  const f = curve(...p),
    late = Math.max(high + 0.06, lerp(1.76, 1.5, clamp(rough + 0.4 * tired, 0, 1))) * L, // where the throat gives way
    wav = lerp(0.004, 0.013, tired),
    pp = r() * 6;
  const a = curve(
      [0, 0],
      [0.05 * L, 0.2],
      [0.16 * L, 0.42],
      [0.2 * L, 0.75],
      [0.45 * L, 0.7],
      [0.8 * L, 0.88],
      [high * L, 1],
      [Math.max(1.8, high + 0.14) * L, 0.75],
      [1.9 * L, 0.5],
      [1.96 * L, 0.32],
      [2.05 * L, 0.2],
      [2.08 * L, 0.3],
      [end, 0],
    ),
    ch = curve([0, 0.3 + 0.3 * rough], [0.19 * L, 0.03 * rough], [late, 0.015 + 0.13 * rough * rough], [late + 0.2 * L, 0.45 + 0.4 * rough], [end, 0.9]),
    low = curve([0, 128], [0.2 * L, 170], [1.2 * L, 178], [1.9 * L, 165], [end, 122]),
    slow = lerp(1.1, 0.88, age);
  const fv = s => f(s) * (1 + wav * Math.sin(s * 33 + pp) + 0.006 * Math.sin(s * 12.6 + pp)),
    lowV = s => low(s) * slow;
  t.reed(at, end, {
    f: fv,
    a: s => a(s) * lerp(0.55, 1, k),
    chaos: ch,
    breath: s => 0.1 + 0.55 * ch(s) + 0.25 * tired,
    low: lowV,
    lowK: s => 0.12 + 0.75 * ch(s),
    len: 0.62,
    q: 0.25,
    tilt: 2.5,
    harm: 4,
  });
  // the slow voice, loud at both ends and faint under the whistle: this is what tells a big chest
  const g = curve([0, 0], [0.03 * L, 0.9], [0.17 * L, 0.7], [0.32 * L, 0.11], [late, 0.09], [late + 0.22 * L, 0.85], [2.08 * L, 0.8], [end + 0.03, 0]);
  t.throat(at, end + 0.05, {
    f: lowV,
    a: s => g(s) * lerp(0.6, 1.15, age) * lerp(0.6, 1, k),
    rough: s => 0.35 + 0.5 * ch(s),
    air: () => 0.5 + 0.8 * tired,
    len: lerp(0.5, 0.66, age),
    mouth: () => 0.85,
    poles: 11,
    tilt: 3400,
    amp: 0.26,
  });
  t.hiss(at, end, fv, 5, s => a(s) * (0.05 + 0.5 * ch(s)), 0.75);
  chuckles.forEach((c, i) => chuckle(t, at + c, { pitch: pitch * (1 - 0.1 * tired), k: lerp(0.5, 1, k) * (1 - 0.09 * i), rough, age, tired }));
}
// one "ee-uh": a nearly pure 1.3 kHz, a drop through 0.8 kHz and a knock of the slow voice. hold: how long the note is kept
function chuckle(t, at, { pitch = 1, k = 1, rough = 0.35, age = 0.6, tired = 0, hold = 0 }) {
  const d = 0.12 * t.about(0.12) + hold,
    pure = hold > 0.02, // a note he has time to settle on is nearly a clean whistle
    top = 1330 * pitch * t.about(0.04),
    e = d + 0.045;
  t.reed(at, e, {
    f: curve([0, top * 0.84], [0.035, top * 0.985], [d - 0.05, top], [d - 0.02, top * 0.94], [d, top * 0.72], [e, top * 0.56]),
    a: curve([0, 0], [0.018, 0.75], [d - 0.04, 1], [d, 0.42], [e, 0]),
    chaos: curve([0, 0.12], [0.03, pure ? 0.0004 : 0.004], [d - 0.05, pure ? 0.0006 : 0.004 + 0.1 * rough * rough], [d, 0.7]),
    breath: curve([0, 0.4], [0.03, (pure ? 0.008 : 0.05) + 0.3 * tired], [d - 0.04, (pure ? 0.01 : 0.06) + 0.3 * tired], [d, 0.7]),
    low: () => 150,
    lowK: pure ? curve([0, 0.2], [0.05, 0.012], [d - 0.05, 0.012], [d, 0.4]) : () => 0.12 + 0.3 * rough,
    len: 0.62,
    q: 0.2,
    tilt: 3.1,
    harm: 4,
    amp: 0.75 * k,
  });
  t.throat(at + d - 0.055, 0.12, {
    f: curve([0, 165], [0.11, 96]),
    a: swell(0.02, 0.07, 0.12),
    rough: () => 0.5 + 0.4 * rough,
    air: () => 0.7,
    len: lerp(0.5, 0.66, age),
    mouth: () => 0.6,
    poles: 10,
    tilt: 3000,
    amp: 0.55 * k,
  });
}
// The other half, on the breath in: a quick chirp that falls from 2.3 to 0.8 kHz
const gulp = (t, at, k) => {
  const top = t.u(2100, 2450);
  t.reed(at, 0.075, {
    f: curve([0, top], [0.03, top * 0.72], [0.075, 820]),
    a: swell(0.012, 0.04, 0.075),
    chaos: () => 0.25,
    breath: () => 0.5,
    len: 0.62,
    q: 0.2,
    tilt: 3,
    harm: 2,
    amp: 0.42 * k,
  });
};

// ---- cows and calves. seed: every animal keeps its own pitch, length and bend, and each call still comes out a little different.
// kind: what goes on in the throat, as often as counted in the recordings: 0 clean, 1 a jump, 2 a rough patch, 3 a second slow voice
function mew(t, { seed, lo, mid, hi, s, len = 0.42, air = 0.034, tilt = 0.9, bright, kind = 0, slow = 138, amp = 1 }) {
  const w = rng(seed),
    v = k => 1 + (w() - 0.5) * k, // the animal
    q = k => 1 + (t.r() - 0.5) * k, // this one call
    d = s * v(0.34) * q(0.2),
    top = hi * v(0.2) * q(0.07),
    m = mid * v(0.2) * q(0.06),
    b = lo * v(0.24) * q(0.1),
    pk = 0.29 * v(0.9) * q(0.3), // where the highest point lies
    flat = clamp(w() * 1.3 - 0.2, 0, 1), // some whine along, some just fall
    at = t.u(0.45, 0.62),
    f = curve(
      [0, lerp(b, top, 0.5 * w() + 0.12)],
      [d * pk * 0.5, lerp(b, top, 0.82)],
      [d * pk, top],
      [d * (pk + 0.12), lerp(top, m, 0.35 - 0.2 * flat)],
      [d * at, lerp(m, top, 0.55 * flat)],
      [d * (at + 0.03), lerp(m, top, 0.55 * flat) * (kind === 1 ? 0.78 : 0.985)],
      [d * 0.84, lerp(m, b, 0.3 + 0.35 * w())],
      [d * 0.95, b * 1.04],
      [d, b],
    );
  // a throat is never steady: a slow drift and a small quick tremble that comes and goes
  const d1 = t.u(5, 9),
    d2 = t.u(24, 38),
    c = t.u(0, 6);
  t.reed(0.006, d, {
    f: x => f(x) * (1 + 0.011 * Math.sin(x * d1 * 3 + c) + 0.006 * Math.sin(x * d2 * 6 + c) * Math.sin((Math.PI * x) / d)),
    a: curve([0, 0], [d * 0.08, 0.42], [d * pk, 1], [d * at, 0.8 * q(0.2)], [d * 0.86, 0.5], [d, 0]),
    chaos:
      kind === 2
        ? curve([0, 0.05], [d * pk, 0.16], [d * at, 0.42], [d * 0.8, 0.12], [d, 0.3])
        : curve([0, 0.03], [d * 0.14, 0.003], [d * 0.84, 0.004], [d, 0.08]),
    breath: curve([0, air * 3], [d * 0.15, air], [d * 0.8, air * 1.2], [d, air * 4]),
    low: kind === 3 ? x => slow * (1 + 0.06 * Math.sin(x * 11)) : null,
    lowK: curve([0, 0.6], [d * 0.3, 0.18], [d * 0.7, 0.4], [d, 0.7]),
    len: len * v(0.16),
    q: 0.75,
    tilt,
    bright: [bright[0] * v(0.2), bright[1], bright[2]],
    harm: 7,
    amp,
  });
  t.hiss(0.006, d, x => f(x) * 2, 0.8, swell(d * 0.2, d * 0.5, d), 0.008 + air * 0.35);
}
// a short push of voice from a big chest
const grunt = (t, at, d, f0, f1, o = {}) =>
  t.throat(at, d, {
    f: curve([0, f0 * 0.86], [d * 0.18, f0], [d, f1]),
    a: curve([0, 0], [d * 0.1, 1], [d * 0.45, 0.72], [d, 0]),
    rough: () => o.rough ?? 0.45,
    air: () => o.air ?? 0.6,
    len: o.len ?? 0.6,
    mouth: curve([0, o.m0 ?? 0.3], [d * 0.3, o.m1 ?? 0.75], [d, 0.25]),
    poles: 11,
    tilt: o.tilt ?? 2600,
    amp: o.amp ?? 1,
  });
const puffOut = (t, at, d, amp, f = 700) => {
  t.hiss(at, d, curve([0, f * 1.2], [d, f * 0.7]), 1.6, curve([0, 0], [d * 0.12, 1], [d * 0.5, 0.5], [d, 0]), amp);
  t.hiss(at, d, curve([0, f * 3], [d, f * 2.1]), 1.2, curve([0, 0], [d * 0.1, 1], [d * 0.4, 0.35], [d, 0]), amp * 0.4);
};

export const VOICES = {
  // the player: two takes, a short one, a long one, a tired one
  'bugle.0': { n: 2, s: 4.1, sr: 24000, f: (t, i, ch, x) => bugle(t, { ...BULLS[0], times: x?.chuckles }) },
  'bugle.short': { n: 1, s: 1.9, sr: 24000, f: t => bugle(t, { ...BULLS[0], long: 0.62, chuckles: 1, k: 0.55, rough: 0.2 }) },
  'bugle.long': { n: 1, s: 5.2, sr: 24000, f: t => bugle(t, { ...BULLS[0], long: 1.32, chuckles: 7, rough: 0.55 }) },
  'bugle.tired': { n: 1, s: 3.6, sr: 24000, f: t => bugle(t, { ...BULLS[0], long: 0.82, chuckles: 3, k: 0.6, tired: 1, rough: 0.7 }) },
  // the others, each with his own voice
  ...Object.fromEntries(
    BULLS.slice(1).map((b, i) => [
      `bull.${i + 1}`,
      { n: 1, s: bugleTimes(b).chuckles.reduce((a, c) => Math.max(a, c + 0.35), 2.3 * b.long + 0.1), sr: 24000, f: t => bugle(t, b) },
    ]),
  ),
  // two ways: a quick run, and the slow series of the bull in the clip: held notes first, one long one, then only gulps
  chuckle: {
    n: 2,
    s: 3.6,
    sr: 24000,
    f(t, i) {
      if (!i) return [0, 0.24, 0.47, 0.69, 0.9].forEach((c, j) => chuckle(t, 0.01 + c, { k: 1 - 0.1 * j, rough: 0.5 }));
      for (const [at, hold, k] of [
        [0.01, 0.03, 0.7],
        [0.4, 0.05, 0.85],
        [0.78, 0.07, 1],
        [1.14, 0.44, 1],
        [1.92, 0.06, 0.7],
      ])
        chuckle(t, at, { k, hold, rough: 0.3 });
      for (const [at, k] of [
        [0.3, 0.3],
        [0.68, 0.3],
        [1.04, 0.4],
        [1.8, 0.5],
        [2.22, 0.8],
        [2.5, 0.7],
        [2.82, 0.55],
        [3.12, 0.4],
        [3.38, 0.25],
      ])
        gulp(t, at, k);
    },
  },
  // the glunk: a hollow gulp deep in the throat, mouth shut, sometimes twice
  glunk: {
    n: 3,
    s: 0.75,
    sr: 24000,
    f(t, i) {
      for (let j = 0, at = 0.01; j < 1 + (i % 2); j++, at += 0.3) {
        t.throat(at, 0.16, {
          f: curve([0, 118], [0.05, 150], [0.16, 72]),
          a: curve([0, 0], [0.025, 1], [0.08, 0.5], [0.16, 0]),
          rough: () => 0.3,
          air: () => 0.2,
          len: 0.66,
          mouth: () => 0.05,
          poles: 7,
          tilt: 900,
          amp: 1.2,
        });
        t.hiss(at, 0.13, curve([0, 230], [0.05, 520], [0.13, 260]), 7, swell(0.03, 0.08, 0.13), 0.5);
        t.bubble(at + 0.045, 0.0095, 0.3, 0.35);
      }
    },
  },
  grunt: {
    n: 5,
    s: 0.5,
    sr: 24000,
    f(t) {
      const p = t.about(0.14);
      grunt(t, 0.005, t.u(0.24, 0.4), 142 * p, 78 * p, { rough: t.u(0.4, 0.8) });
      puffOut(t, 0.02, 0.3, 0.1);
    },
  },
  // the same from a cow: shorter tube, higher folds
  gruntCow: {
    n: 3,
    s: 0.42,
    sr: 24000,
    f(t) {
      const p = t.about(0.14);
      grunt(t, 0.005, t.u(0.2, 0.32), 268 * p, 170 * p, { rough: 0.4, len: 0.42, tilt: 3000 });
      puffOut(t, 0.01, 0.26, 0.1, 900);
    },
  },
  // knocked out of it by a blow: more air than voice
  oof: {
    n: 4,
    s: 0.55,
    sr: 24000,
    f(t) {
      const p = t.about(0.12);
      grunt(t, 0.005, t.u(0.16, 0.24), 158 * p, 82 * p, { rough: 0.7, air: 1.6, m0: 0.7, m1: 1 });
      puffOut(t, 0.004, t.u(0.3, 0.45), 0.3, 640);
    },
  },
  groan: {
    n: 4,
    s: 1.5,
    sr: 24000,
    f(t) {
      const d = t.u(0.95, 1.4),
        p = t.about(0.1),
        a = curve([0, 0], [0.1, 0.9], [d * 0.45, 1], [d * 0.6, 0.6], [d * 0.72, 0.75], [d, 0]);
      t.throat(0.01, d, {
        f: s => curve([0, 96 * p], [d * 0.3, 134 * p], [d * 0.6, 112 * p], [d, 61 * p])(s) * (1 + 0.03 * Math.sin(s * 34)),
        a,
        rough: curve([0, 0.75], [d * 0.3, 0.35], [d, 0.95]),
        air: () => 0.9,
        len: 0.63,
        mouth: curve([0, 0.1], [d * 0.35, 0.7], [d, 0.15]),
        poles: 11,
        tilt: 2100,
      });
      t.hiss(0.02, d, curve([0, 620], [d, 380]), 1.6, a, 0.07);
    },
  },
  // the same from a cow: shorter tube, higher folds, more air
  groanCow: {
    n: 3,
    s: 1.3,
    sr: 24000,
    f(t) {
      const d = t.u(0.8, 1.15),
        p = t.about(0.1),
        a = curve([0, 0], [0.1, 0.9], [d * 0.45, 1], [d * 0.6, 0.6], [d * 0.72, 0.7], [d, 0]);
      t.throat(0.01, d, {
        f: s => curve([0, 190 * p], [d * 0.3, 262 * p], [d * 0.6, 214 * p], [d, 126 * p])(s) * (1 + 0.03 * Math.sin(s * 37)),
        a,
        rough: curve([0, 0.6], [d * 0.3, 0.3], [d, 0.85]),
        air: () => 1,
        len: 0.45,
        mouth: curve([0, 0.1], [d * 0.35, 0.65], [d, 0.15]),
        poles: 10,
        tilt: 2500,
      });
      t.hiss(0.02, d, curve([0, 800], [d, 480]), 1.6, a, 0.08);
    },
  },
  // the last air going out of it: no voice left, only a long breath through slack nostrils, and it does not come back
  lastbreath: {
    n: 3,
    s: 2.1,
    sr: 24000,
    f(t) {
      const d = t.u(1.55, 1.85),
        p = t.about(0.1),
        a = curve([0, 0], [0.14, 1], [d * 0.4, 0.62], [d * 0.75, 0.2], [d, 0]);
      t.hiss(0.005, d, curve([0, 760 * p], [d * 0.4, 560 * p], [d, 330 * p]), 1.3, a, 1);
      t.hiss(0.005, d, curve([0, 1900 * p], [d, 1150 * p]), 1.1, s => a(s) ** 1.5, 0.28);
      t.throat(0.03, d * 0.6, {
        f: curve([0, 62 * p], [d * 0.6, 38 * p]),
        a: s => 0.35 * a(s),
        rough: () => 0.95,
        air: () => 1.6,
        len: 0.63,
        mouth: () => 0.2,
        poles: 7,
        tilt: 900,
        amp: 0.5,
      });
    },
  },
  // the threat: short, harsh, wide open, folds beating out of order
  roar: {
    n: 4,
    s: 1.15,
    sr: 24000,
    f(t) {
      const d = t.u(0.65, 1.05),
        p = t.about(0.12);
      t.throat(0.01, d, {
        f: s => curve([0, 110 * p], [d * 0.2, 176 * p], [d * 0.7, 150 * p], [d, 84 * p])(s) * (1 + 0.05 * Math.sin(s * 57)),
        a: curve([0, 0], [0.05, 1], [d * 0.6, 0.85], [d, 0]),
        rough: () => 0.95,
        air: () => 1.3,
        len: 0.64,
        mouth: () => 1,
        poles: 14,
        tilt: 5200,
        edge: 1.1,
      });
      t.hiss(0.01, d, curve([0, 900], [d * 0.3, 1500], [d, 800]), 1.1, curve([0, 0], [0.05, 1], [d * 0.6, 0.7], [d, 0]), 0.13);
    },
  },
  // before the charge: breath forced through the teeth, tongue against the palate
  hiss: {
    n: 3,
    s: 0.95,
    sr: 32000,
    f(t) {
      const d = t.u(0.5, 0.85);
      t.hiss(
        0.005,
        d,
        curve([0, 2300], [d * 0.4, 3300], [d, 2100]),
        1.1,
        s => curve([0, 0], [0.07, 1], [d * 0.7, 0.7], [d, 0])(s) * (0.85 + 0.15 * Math.sin(s * 210)),
        1,
      );
      t.hiss(0.005, d, curve([0, 700], [d, 520]), 1.5, swell(0.09, 0.3, d), 0.4);
      // and the grinding of the molars that goes with it
      for (let s = 0.12; s < d - 0.1; s += t.u(0.035, 0.09))
        t.strike(
          s,
          [
            [t.u(900, 1500), 0.009, 1],
            [t.u(2300, 3300), 0.006, 0.7],
          ],
          0.2 * t.r(),
          0.0003,
        );
    },
  },
  snort: {
    n: 5,
    s: 0.55,
    sr: 32000,
    f(t) {
      const d = t.u(0.24, 0.42),
        hz = t.u(26, 41), // loose nostrils flap
        e = curve([0, 0], [0.012, 1], [d * 0.35, 0.62], [d, 0]);
      const fl = s => e(s) * (0.62 + 0.38 * Math.sin(TAU * hz * s + 2 * Math.sin(s * 30)));
      for (const [f, q, a] of [
        [410, 2.4, 1],
        [880, 2.6, 0.9],
        [1560, 2.6, 0.62],
        [2450, 2, 0.42],
      ])
        t.hiss(0.004, d, curve([0, f * 1.12], [d, f * 0.86]), q, fl, a);
      t.hiss(0.004, d * 0.7, 4600, 0.6, e, 0.2);
      if (t.r() < 0.5) grunt(t, 0.01, d * 0.8, 88, 60, { amp: 0.25, rough: 0.9, m0: 0.1, m1: 0.1 });
    },
  },
  // cow elk: eight animals, two calls each
  mew: {
    n: 16,
    s: 0.86,
    sr: 24000,
    f: (t, i) => mew(t, { seed: 40 + (i >> 1), lo: 455, mid: 1330, hi: 2130, s: 0.61, bright: [2450, 750, 2.6], kind: [0, 0, 1, 0, 3, 0, 0, 2][i % 8] }),
  },
  // a calf of this spring in September, and the same calf in trouble
  calf: {
    n: 10,
    s: 0.62,
    sr: 24000,
    f: (t, i) =>
      mew(t, { seed: 70 + (i >> 1), lo: 640, mid: 1400, hi: 1930, s: 0.37, len: 0.27, bright: [2900, 800, 3.2], air: 0.022, kind: i % 5 === 3 ? 1 : 0 }),
  },
  bleat: {
    n: 6,
    s: 0.75,
    sr: 24000,
    f: (t, i) =>
      mew(t, {
        seed: 70 + (i >> 1),
        lo: 760,
        mid: 1600,
        hi: 2150,
        s: 0.45,
        len: 0.27,
        tilt: 0.7,
        bright: [3100, 900, 2.6],
        air: 0.12,
        kind: 1 + (i % 3),
        slow: 225,
      }),
  },
  // days old, in June: long, thin, very clean
  newborn: {
    in: 'june',
    n: 6,
    s: 0.95,
    sr: 24000,
    f: (t, i) => mew(t, { seed: 90 + (i >> 1), lo: 740, mid: 1230, hi: 1330, s: 0.72, len: 0.2, tilt: 0.8, bright: [3200, 900, 7], air: 0.007 }),
  },
  // two weak tries that break and leak air, a small cough, then the first whole call
  firstBleat: {
    in: 'june',
    late: 0.8,
    n: 2,
    s: 2.4,
    sr: 24000,
    f(t) {
      for (const [at, d, top, k] of [
        [0.02, 0.13, 900, 0.3],
        [0.42 * t.about(0.1), 0.2, 1080, 0.5],
      ]) {
        const f = curve([0, 610], [d * 0.4, top], [d * 0.7, top * 0.93], [d * 0.72, top * 0.6], [d, 520]);
        t.reed(at, d, {
          f,
          a: curve([0, 0], [d * 0.3, 1], [d * 0.7, 0.6], [d, 0]),
          chaos: curve([0, 0.3], [d * 0.4, 0.05], [d, 0.5]),
          breath: () => 0.4,
          len: 0.2,
          tilt: 1,
          harm: 6,
          amp: k,
        });
        t.hiss(at + d, 0.12, 1500, 1.2, pluck(0.02, 0.1), 0.05);
      }
      t.hiss(0.86, 0.09, curve([0, 1500], [0.09, 800]), 1, pluck(0.004, 0.08), 0.22);
      wet(t, 0.86, 0.12, 7, 0.0015, 0.004, 0.05);
      const s = new Tape(t.sr, 0.95, 5 + t.r() * 900);
      mew(s, { seed: 91, lo: 720, mid: 1190, hi: 1310, s: 0.72, len: 0.2, tilt: 0.85, bright: [3200, 900, 5], air: 0.02 });
      t.add(s, 0.9, 1.16);
    },
  },
  // ---- close and quiet
  // Hinds call to their calves with the mouth shut: 0.84 s, 139 Hz rising to 180 and sinking to 88 (measured in red deer). Over the hum
  // of the nose only a thread of the high voice
  softMew: {
    in: 'soft',
    n: 4,
    s: 0.95,
    sr: 16000,
    f(t, i) {
      const d = t.u(0.5, 0.8),
        p = t.about(0.08),
        a = curve([0, 0], [d * 0.25, 0.8], [d * 0.5, 1], [d, 0]),
        top = [760, 900, 680, 980][i] * p;
      t.throat(0.01, d, {
        f: curve([0, 139 * p], [d * 0.4, 180 * p], [d, 92 * p]),
        a,
        rough: () => 0.12,
        air: () => 0.25,
        len: 0.5,
        mouth: () => 0.02,
        poles: 7,
        tilt: 900,
        edge: 0.1,
        amp: 1,
      });
      t.reed(0.05, d * 0.85, {
        f: curve([0, top * 0.72], [d * 0.35, top], [d * 0.85, top * 0.66]),
        a: s => a(s) * 0.8,
        breath: () => 0.05,
        chaos: () => 0.003,
        len: 0.42,
        tilt: 2.2,
        harm: 4,
        amp: 0.62,
      });
      t.hiss(0.01, d, 700, 1.5, a, 0.05);
    },
  },
  // his breath let out in soft beats, seven or eight a second, a little voice under some of them
  murmur: {
    in: 'soft',
    n: 4,
    s: 1.3,
    sr: 16000,
    f(t) {
      const n = 5 + ((t.r() * 4) | 0),
        p = t.about(0.08);
      for (let j = 0, at = 0.02; j < n && at < 1.12; j++, at += t.u(0.115, 0.15)) {
        const k = Math.sin((Math.PI * (j + 0.8)) / (n + 0.8)) * t.u(0.75, 1),
          e = swell(0.025, 0.06, 0.105);
        t.throat(at, 0.105, {
          f: curve([0, 66 * p], [0.04, 84 * p], [0.105, 58 * p]),
          a: e,
          rough: () => 0.3,
          air: () => 0.8,
          len: 0.64,
          mouth: () => 0.05,
          poles: 7,
          tilt: 800,
          edge: 0.15,
          amp: 0.9 * k,
        });
        t.hiss(at, 0.12, curve([0, 420], [0.05, 640], [0.12, 380]), 1.8, swell(0.03, 0.08, 0.12), 0.42 * k);
        t.hiss(at, 0.12, 1500, 1, swell(0.03, 0.08, 0.12), 0.22 * k);
      }
      t.hiss(0.02, 1.2, 520, 1.2, swell(0.2, 0.7, 1.2), 0.07);
    },
  },
  // a rough warm tongue over hair: a soft drag that rises, and a small wet end
  lick: {
    in: 'soft',
    n: 5,
    s: 0.5,
    sr: 24000,
    f(t) {
      const d = t.u(0.24, 0.38),
        e = swell(d * 0.45, d * 0.4, d);
      t.hiss(0, d, curve([0, 1300], [d, 2500]), 0.8, e, 0.7);
      t.hiss(0, d, 520, 0.9, e, 0.3);
      t.grains(
        0,
        d,
        s => 700 * e(s),
        () => [t.u(1200, 4600), t.u(0.001, 0.003), t.u(0.1, 1) ** 2],
        0.4,
      );
      wet(t, d * 0.5, d * 0.6, 14, 0.0014, 0.0045, 0.1);
      t.hiss(d, 0.05, curve([0, 1300], [0.05, 700]), 2, pluck(0.004, 0.045), 0.35);
    },
  },
  // the alarm bark: abrupt, for everybody
  bark: {
    n: 3,
    s: 0.45,
    sr: 32000,
    f(t) {
      const d = t.u(0.16, 0.24),
        p = t.about(0.1);
      t.reed(0.004, d, {
        f: curve([0, 900 * p], [d * 0.2, 1750 * p], [d * 0.55, 1300 * p], [d, 560 * p]),
        a: curve([0, 0], [0.012, 1], [d * 0.5, 0.7], [d, 0]),
        chaos: () => 0.4,
        breath: () => 0.4,
        low: () => 170,
        lowK: () => 0.5,
        len: 0.42,
        tilt: 0.8,
        harm: 7,
      });
      grunt(t, 0.004, d + 0.06, 230, 120, { rough: 0.8, len: 0.45, amp: 0.9, m0: 0.8, m1: 1 });
    },
  },

  // ---- birds, as they sound close by: distance is added when they are placed
  raven: {
    n: 4,
    s: 1.5,
    sr: 24000,
    f(t) {
      const p = t.about(0.12),
        n = 1 + ((t.r() * 3) | 0);
      for (let i = 0, at = 0.01; i < n; i++, at += t.u(0.42, 0.5)) {
        const d = t.u(0.24, 0.34);
        // two rough halves: folds that beat out of step, about seventy times a second
        const q = p * t.about(0.05),
          hz = t.u(58, 82);
        t.throat(at, d, {
          f: curve([0, 330 * q], [d * t.u(0.25, 0.45), 400 * q], [d, t.u(270, 310) * q]),
          a: s => curve([0, 0], [0.03, 1], [d * 0.7, 0.8], [d, 0])(s) * (0.72 + 0.28 * Math.sin(TAU * hz * s)),
          rough: () => 0.85,
          air: () => 0.9,
          len: 0.1,
          mouth: curve([0, 0.1], [d * 0.4, 0.6], [d, 0.1]),
          poles: 5,
          tilt: 5200,
        });
      }
    },
  },
  // mountain chickadee: the thin whistled song of three or four notes, and the scolding call
  chickadee: {
    n: 4,
    s: 1.75,
    sr: 32000,
    f(t, i) {
      const p = t.about(0.04);
      if (i % 2) {
        const N = [
          [0.01, 0.34, 4350],
          [0.44, 0.3, 3720],
          [0.8, 0.29, 3690],
          [1.15, 0.3, 3660],
        ];
        for (const [at, d, f] of N)
          t.reed(at, d, { f: s => f * p * (1 + 0.004 * Math.sin(s * 19)), a: swell(0.035, 0.08, d), breath: () => 0.02, len: 0.02, q: 0, tilt: 4.5, harm: 2 });
      } else {
        for (const at of [0.01, 0.1])
          t.reed(at, 0.06, {
            f: curve([0, 5600 * p], [0.02, 7600 * p], [0.06, 5900 * p]),
            a: swell(0.012, 0.025, 0.06),
            len: 0.02,
            q: 0,
            tilt: 4,
            harm: 2,
            amp: 0.7,
          });
        for (let j = 0, at = 0.21; j < 3 + (i >> 1); j++, at += t.u(0.17, 0.2))
          for (let h = 7; h < 15; h++)
            t.reed(at, 0.145, {
              f: () => 465 * p * h,
              a: swell(0.012, 0.05, 0.145),
              chaos: () => 0.12,
              breath: () => 0.02,
              len: 0.02,
              q: 0,
              tilt: 5,
              harm: 1,
              amp: 0.22 * Math.exp(-(((h - 9) / 3.4) ** 2)),
            });
      }
    },
  },
  // Clark's nutcracker: a long, harsh "kraaa", strongest between 1.2 and 3.4 kHz
  nutcracker: {
    n: 3,
    s: 1.7,
    sr: 32000,
    f(t) {
      const p = t.about(0.08);
      for (let i = 0, at = 0.01; i < 2 + (t.r() < 0.4 ? 1 : 0); i++, at += t.u(0.5, 0.58)) {
        const d = t.u(0.32, 0.44);
        const e = curve([0, 0], [0.02, 1], [d * 0.8, 0.8], [d, 0]),
          hz = t.u(82, 104),
          rasp = s => e(s) * (0.55 + 0.45 * Math.sin(TAU * hz * s));
        t.throat(at, d, {
          f: curve([0, 380 * p], [d * 0.2, 455 * p], [d, 370 * p]),
          a: rasp,
          rough: () => 0.9,
          air: () => 1.4,
          len: 0.064,
          mouth: () => 0.35,
          poles: 4,
          tilt: 9000,
        });
        t.hiss(at, d, curve([0, 1700], [d * 0.3, 2300], [d, 1700]), 2.2, rasp, 0.3);
      }
    },
  },
  // northern flicker: one loud falling "klee-yer"
  flicker: {
    n: 2,
    s: 0.55,
    sr: 32000,
    f(t) {
      const p = t.about(0.05),
        d = 0.36;
      t.reed(0.008, d, {
        f: curve([0, 2300 * p], [0.05, 3350 * p], [0.16, 3150 * p], [d, 2050 * p]),
        a: curve([0, 0], [0.03, 1], [0.22, 0.85], [d, 0]),
        chaos: () => 0.06,
        breath: () => 0.06,
        len: 0.04,
        q: 0.5,
        tilt: 1.1,
        harm: 4,
      });
    },
  },
  // great horned owl, five soft hoots with the second and third close together
  owl: {
    in: 'night',
    late: 4,
    n: 2,
    s: 3.2,
    sr: 16000,
    f(t) {
      const p = t.about(0.08);
      for (const [at, d] of [
        [0.02, 0.28],
        [0.62, 0.12],
        [0.8, 0.34],
        [1.6, 0.36],
        [2.45, 0.4],
      ])
        t.reed(at, d, {
          f: curve([0, 310 * p], [d * 0.3, 342 * p], [d, 322 * p]),
          a: swell(0.05, d * 0.4, d),
          breath: () => 0.1,
          len: 0.3,
          q: 0,
          tilt: 3.4,
          harm: 3,
        });
    },
  },
};
