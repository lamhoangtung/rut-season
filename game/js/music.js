// The music: a few notes, far apart, and mostly none at all. Four colours made here (bowed low strings, a far horn, a plucked string,
// a skin drum) and a small score that picks notes as it goes, so nothing ever comes round the same way twice.
import { TAU, curve, clamp } from './synth.js';

const D2 = 73.416,
  hz = n => D2 * 2 ** (n / 12); // notes are counted in semitones from the D two octaves below middle C's

// where each colour was recorded, so to speak: other notes are these played a little faster or slower
const AT = { bow: [0, 7, 12, 19, 26], horn: [0, 7, 14, 21], pluck: [12, 19, 26, 33], drum: [0, 0, 0] };

export const NOTES = {
  bow: {
    n: 5,
    s: 6.4,
    sr: 12000,
    in: 'music',
    late: 2,
    peak: 0.8,
    fade: 0.3,
    f(t, i) {
      // three players, never quite together: slow bows, vibrato that comes in late, rosin on the string, a wooden box around it
      const f = hz(AT.bow[i]),
        N = Math.min(36, Math.floor(5000 / f)),
        body = h =>
          0.35 +
          Math.exp(-(((h - 118) / 45) ** 2)) +
          0.9 * Math.exp(-(((h - 235) / 80) ** 2)) +
          0.8 * Math.exp(-(((h - 480) / 150) ** 2)) +
          0.5 * Math.exp(-(((h - 1050) / 330) ** 2)),
        x = t.x,
        env = curve([0, 0], [1.3, 0.8], [2.8, 1], [4.4, 0.75], [6.35, 0]);
      for (let v = 0; v < 3; v++) {
        const off = 1 + (v - 1) * 0.0021 + t.u(-0.0006, 0.0006),
          rate = t.u(4.6, 5.6),
          ph = t.u(0, 6),
          A = [];
        for (let h = 1; h <= N; h++) A.push((body(f * h) / h) * t.u(0.75, 1.2));
        let p = t.r();
        const G = new Float64Array(N);
        let e = 0,
          fr = f;
        for (let k = 0; k < x.length; k++) {
          if (k % 48 === 0) {
            const s = k / t.sr;
            e = env(s - 0.05 * v);
            fr = f * off * (1 + 0.0042 * clamp((s - 1.2) / 1.5, 0, 1) * Math.sin(TAU * rate * s + ph));
            // the harder the bow, the brighter the string
            for (let h = 0; h < N; h++) G[h] = A[h] * Math.exp((-(h * f) / 900) * (1.5 - e));
          }
          p += fr / t.sr;
          if (p >= 1) p -= 1;
          // overtones by turning one step at a time, cheaper than a sine for each
          const c = 2 * Math.cos(TAU * p);
          let a = 0,
            b = Math.sin(TAU * p),
            y = 0;
          for (let h = 0; h < N; h++) {
            y += G[h] * b;
            const n = c * b - a;
            a = b;
            b = n;
          }
          x[k] += y * e;
        }
      }
      t.hiss(0, 6.3, 1900, 0.7, s => env(s) * 0.5, 0.05);
    },
  },
  horn: {
    n: 4,
    s: 4.6,
    sr: 12000,
    in: 'music',
    late: 2,
    peak: 0.8,
    fade: 0.3,
    f(t, i) {
      const f = hz(AT.horn[i]),
        env = curve([0, 0], [0.35, 0.62], [1.4, 1], [2.6, 0.7], [4.5, 0]);
      for (const [off, vol] of [
        [1, 1],
        [1.0022, 0.3],
        [0.9969, 0.22],
      ]) {
        let p = t.r();
        const late = t.u(0, 0.05);
        for (let k = 0; k < t.x.length; k++) {
          const s = k / t.sr - late,
            e = env(s);
          p += (f * off * (1 - 0.018 * Math.exp(-Math.max(0, s) * 14))) / t.sr;
          if (p >= 1) p -= 1;
          // the louder, the more overtones: what makes brass brass
          const m = 0.3 + 1.5 * e;
          t.x[k] += vol * e * Math.sin(TAU * p + m * Math.sin(TAU * p) * 0.9 + m * 0.25 * Math.sin(TAU * 2 * p));
        }
      }
      t.dull(1400);
      t.hiss(0, 0.5, 900, 1, curve([0, 0], [0.06, 1], [0.5, 0]), 0.02);
    },
  },
  pluck: {
    n: 4,
    s: 3.6,
    sr: 20000,
    in: 'music',
    late: 0.5,
    peak: 0.8,
    fade: 0.3,
    f(t, i) {
      // gut string: a burst of noise going round a loop that takes the edge off it at every turn
      const f = hz(AT.pluck[i]),
        len = t.sr / f - 0.5,
        n = Math.floor(len),
        fr = len - n,
        line = new Float32Array(n + 2);
      let lp = 0;
      for (let k = 0; k < n; k++) line[k] = lp += (t.r() * 2 - 1 - lp) * 0.42;
      const pick = Math.floor(n * 0.21),
        src = line.slice();
      for (let k = 0; k < n; k++) line[k] = src[k] - src[(k + pick) % n]; // plucked a fifth of the way along
      let prev = 0,
        w = 0;
      const keep = Math.exp(-5.2 / (f * 2.6));
      for (let k = 0; k < t.x.length; k++) {
        const a = line[w],
          b = line[(w + 1) % n],
          y = a + (b - a) * fr;
        t.x[k] += y;
        line[w] = keep * (0.52 * y + 0.48 * prev);
        prev = y;
        w = (w + 1) % n;
      }
      t.strike(
        0,
        [
          [190, 0.09, 1],
          [410, 0.05, 0.7],
        ],
        0.25,
        0.001,
      );
      t.dull(3800);
    },
  },
  drum: {
    n: 3,
    s: 1.5,
    sr: 8000,
    in: 'music',
    late: 0.3,
    fade: 0.2,
    f(t) {
      // a wide skin struck softly: its modes are not harmonic, so it has weight but no tune
      const f = 57 * t.about(0.03);
      t.strike(
        0.002,
        [
          [f, 0.75, 1],
          [f * 1.594, 0.42, 0.8],
          [f * 2.136, 0.3, 0.6],
          [f * 2.653, 0.2, 0.45],
          [f * 3.16, 0.14, 0.3],
          [f * 4.1, 0.09, 0.3],
        ],
        1,
        0.0024,
      );
      t.hiss(0.002, 0.07, 420, 0.7, s => Math.exp(-s * 60), 0.35);
    },
  },
};

// what other parts of the game may call it
const NAMES = [
  [/dawn|sunrise|swell/, 'dawn'],
  [/tender|soft|gentle/, 'tender'],
  [/vict|won|win/, 'victory'],
  [/defeat|lost|lose|dead|death|down/, 'defeat'],
  [/court|love|mate|cow/, 'courtship'],
  [/june|calf|spring|summer|\bend/, 'june'],
  [/fight|clash|lock|battle/, 'fight'],
  [/tens|rival|shadow|threat|near|hunt/, 'tension'],
  [/off|none|silen/, 'off'],
];
export const moodName = n => {
  const s = String(n ?? '').toLowerCase();
  for (const [r, m] of NAMES) if (r.test(s)) return m;
  return 'calm';
};

const pick = a => a[(Math.random() * a.length) | 0],
  some = (a, b) => a + (b - a) * Math.random();
// a step along a scale of n notes; at its ends it turns round instead of standing still
const walk = (i, by, n) => (i + by < 0 || i + by >= n ? i - by : i + by);
const DORIAN = [0, 2, 3, 5, 7, 9, 10, 12, 14, 15, 17, 19];

export class Score {
  // play(name, take, rate, at seconds from now, gain, pan)
  constructor(play) {
    this.play = play;
    this.mood = 'calm';
    this.k = 0.5;
    this.wait = 45;
    this.beat = 0;
    this.last = null;
    this.hot = 0; // seconds since the last blow
    this.clock = 0;
    this.asked = 'calm';
    this.askedAt = -99;
    this.own = false; // the fight music came by itself
  }
  note(name, n, at, g, pan = 0) {
    const home = AT[name];
    let b = 0;
    for (let i = 1; i < home.length; i++) if (Math.abs(home[i] - n) < Math.abs(home[b] - n)) b = i;
    this.play(name, b, 2 ** ((n - home[b]) / 12), at + some(0, 0.03), g * some(0.85, 1.1), pan);
  }
  // What the story asks for. It may ask every frame: only a change counts, and the short pieces play once
  set(name, k) {
    const m = moodName(name),
      once = m === 'victory' || m === 'defeat' || m === 'dawn';
    if (this.mood === m) this.k = k;
    if (m === this.asked && !(once && this.clock - this.askedAt > 25)) return;
    this.asked = m;
    this.askedAt = this.clock;
    // a fight that is being fought is not interrupted by a wish for calm
    if (this.mood === 'fight' && this.own && (m === 'calm' || m === 'tension')) return;
    this.own = false;
    this.go(m, k);
  }
  go(m, k) {
    if (m === this.mood) return;
    const after = this.mood === 'fight';
    this.mood = m;
    this.k = k;
    this.beat = this.hot = 0;
    this.wait = {
      calm: after ? some(60, 110) : some(40, 90),
      tension: some(0.4, 1.5),
      fight: 0.1,
      victory: 0.4,
      defeat: 0.9,
      courtship: some(1, 2.5),
      tender: some(0.6, 1.4),
      dawn: 0.2,
      june: some(1, 2.5),
      off: 1e9,
    }[m];
  }
  // a death ends whatever was being played. For the player's own there are two low notes after a while, for others nothing
  rest(me) {
    this.own = false;
    this.asked = me ? 'defeat' : 'calm';
    this.askedAt = this.clock;
    this.mood = '';
    this.go(this.asked, 0.5);
    this.wait = me ? 3.4 : some(50, 100);
  }
  // heat 0..1: how hard the fight is right now
  tick(dt, heat) {
    this.clock += dt;
    // a fight brings its own music and takes it away again, also when nobody asks for it
    if (heat > 0.35 && (this.mood === 'calm' || this.mood === 'tension')) {
      this.own = true;
      this.go('fight', heat);
    }
    if (this.mood === 'fight') {
      this.hot = heat > 0.06 ? 0 : this.hot + dt;
      if (heat > 0.06 || this.own) this.k += (Math.max(heat, 0.15) - this.k) * Math.min(1, dt * 1.5);
      if (this.hot > (this.own ? 6 : 20)) this.go(this.own && this.asked === 'tension' ? 'tension' : 'calm', 0.5);
    }
    this.wait -= dt;
    if (this.wait < 0) this.wait = this[this.mood]?.() ?? 1e9;
  }
  calm() {
    // three or four notes of a tune nobody finishes, over an open fifth or over nothing
    const n = 2 + ((Math.random() * 3) | 0),
      low = Math.random() < 0.55,
      voice = Math.random() < 0.6 ? 'bow' : 'pluck';
    let i = 4 + ((Math.random() * 5) | 0),
      at = 0.1;
    if (i === this.last) i = (i + 2) % DORIAN.length;
    this.last = i;
    if (low) {
      this.note('bow', 0, 0, 0.3, -0.25);
      if (Math.random() < 0.6) this.note('bow', 7, some(0.8, 1.8), 0.2, 0.2);
      at += some(1.5, 2.8);
    }
    for (let j = 0; j < n; j++) {
      this.note(voice, 12 + DORIAN[i], at, voice === 'bow' ? 0.2 : 0.3, 0.15);
      at += voice === 'bow' ? some(2.1, 3.6) : pick([0.7, 1.05, 1.4, 2.1]) * some(0.94, 1.06);
      i = walk(i, pick([-2, -1, -1, 1, 2]), DORIAN.length);
    }
    return at + some(75, 160);
  }
  tension() {
    // two low strings a semitone apart, sometimes a third one high up, sometimes a single beat of the drum
    const g = 0.28 + 0.3 * this.k;
    this.note('bow', pick([0, 0, -2]), 0, g, -0.3);
    if (Math.random() < 0.6) this.note('bow', 1, some(0.9, 2.2), g * 0.6, 0.3);
    if (Math.random() < 0.35 + 0.3 * this.k) this.note('bow', pick([24, 25, 20]), some(1.5, 3), g * 0.3, 0.1);
    if (Math.random() < 0.4 + 0.4 * this.k) this.play('drum', (Math.random() * 3) | 0, some(0.94, 1.02), some(0.2, 2.5), g * 0.8, 0);
    return some(5, 9) - 2 * this.k;
  }
  fight() {
    // a pulse with holes in it. It quickens and fills up as the fight does
    const k = this.k,
      b = this.beat++,
      strong = b % 4 === 0;
    if (strong || Math.random() < 0.25 + 0.5 * k) this.play('drum', b % 3, strong ? 0.96 : some(1, 1.09), 0, (strong ? 0.75 : 0.42) * (0.45 + 0.55 * k), 0);
    if (b % 8 === 0) this.note('bow', pick([0, 0, 1, -2]), 0, 0.3 + 0.35 * k, -0.2);
    if (k > 0.55 && b % 16 === 6) {
      const n = pick([0, 1, 3, -2]);
      this.note('horn', n, 0, 0.34 * k, 0.25);
      this.note('horn', n + 7, 0.05, 0.26 * k, 0.3);
    }
    return (0.66 - 0.24 * k) * some(0.97, 1.03);
  }
  victory() {
    this.note('bow', 0, 0, 0.55, -0.3);
    this.note('bow', 7, 0.1, 0.4, 0.3);
    let at = 0.25;
    for (const n of pick([
      [12, 19, 24, 28],
      [7, 12, 19, 16],
      [12, 16, 19, 24],
    ])) {
      this.note('horn', n, at, 0.46, 0.1);
      at += some(0.75, 1.05);
    }
    this.note('bow', 12, at - 0.6, 0.4, -0.1);
    this.note('bow', 28, at - 0.4, 0.22, 0.2);
    this.play('drum', 0, 0.95, 0.2, 0.5, 0);
    this.go('calm', 0.5);
    return this.wait;
  }
  defeat() {
    // no tune: a low fifth that sinks once and is gone
    this.note('bow', 0, 0, 0.34, -0.2);
    this.note('bow', 7, some(0.4, 0.8), 0.2, 0.2);
    this.note('bow', -2, some(3.6, 4.2), 0.3, -0.2);
    this.note('bow', 3, some(4.4, 5), 0.16, 0.2);
    this.go('calm', 0.5);
    return this.wait;
  }
  courtship() {
    // two voices leaning towards each other
    const [a, b] = pick([
      [19, 28],
      [21, 26],
      [16, 24],
      [19, 23],
      [14, 21],
    ]);
    this.note('bow', a, 0, 0.3, -0.25);
    this.note('bow', b, some(0.7, 1.4), 0.24, 0.25);
    let at = some(1.6, 2.6);
    for (let i = 0; i < 1 + this.k * 2; i++, at += pick([0.55, 0.8, 1.1])) this.note('pluck', pick([24, 26, 28, 31, 33]), at, 0.3, some(-0.2, 0.2));
    if (Math.random() < 0.5) this.note('bow', pick([0, 7]), 0.4, 0.3, 0);
    return some(9, 15);
  }
  // Warm and close, no plucked strings and hardly a tune: two or three low voices that move one at a time, always within one soft chord
  tender() {
    const c = [
        [0, 16, 19, 26],
        [5, 14, 21, 24],
        [7, 14, 19, 23],
        [9, 16, 21, 28],
      ],
      j = (this.chord = ((this.chord ?? -1) + pick([1, 1, 2, 3])) % c.length),
      [root, a, b, high] = c[j],
      g = 0.2 + 0.18 * this.k;
    this.note('bow', root, 0, g * 0.95, -0.25);
    this.note('bow', a, some(0.5, 1.1), g * 0.9, 0.2);
    this.note('bow', b, some(1.6, 2.4), g * 0.75, -0.1);
    if (Math.random() < 0.35 + 0.5 * this.k) this.note('bow', high, some(2.8, 3.8), g * 0.5, 0.15);
    if (Math.random() < 0.3) this.note('pluck', high + 7, some(4, 5), g * 0.4, 0.25);
    return some(5.2, 6.6); // the next chord comes in under the end of this one
  }
  // The sun comes over the ridge: one low note, a voice more every few seconds, horns at the top, and then it lets go. Half a minute, once
  dawn() {
    const k = 0.75 + 0.35 * this.k,
      put = (n, at, g, pan, name = 'bow') => this.note(name, n, at, g * k, pan);
    put(0, 0, 0.16, -0.2);
    put(7, 2.2, 0.17, 0.2);
    put(0, 4.2, 0.24, -0.3);
    put(12, 5, 0.2, 0.1);
    put(16, 7.4, 0.24, -0.1);
    put(7, 8.4, 0.27, 0.25);
    put(19, 10, 0.27, 0.15);
    put(0, 11.6, 0.36, -0.25);
    put(12, 12.2, 0.32, 0);
    put(21, 13, 0.28, -0.15);
    put(12, 14, 0.24, 0.2, 'horn');
    put(24, 15.4, 0.32, 0.1);
    put(16, 16, 0.3, -0.2);
    put(19, 16.6, 0.32, 0.25, 'horn');
    put(0, 17.6, 0.5, -0.25);
    put(7, 17.7, 0.42, 0.25);
    put(24, 18.6, 0.4, 0.1, 'horn');
    put(28, 18.8, 0.36, -0.1);
    put(12, 19, 0.42, 0);
    this.play('drum', 0, 0.9, 18.6, 0.4 * k, 0);
    put(19, 21.6, 0.32, 0.15);
    put(0, 23, 0.3, -0.2);
    put(16, 24, 0.24, 0.1);
    put(12, 26.4, 0.18, 0);
    for (const [n, at] of [
      [31, 25.4],
      [28, 26.6],
      [24, 28.2],
    ])
      put(n, at, 0.2, 0.2, 'pluck');
    this.go('calm', 0.5);
    return this.wait;
  }
  june() {
    let at = 0;
    const s = [24, 26, 28, 31, 33, 36];
    let i = (Math.random() * 4) | 0;
    for (let j = 0; j < 4 + Math.random() * 3; j++) {
      this.note('pluck', s[i], at, 0.36, some(-0.25, 0.25));
      at += pick([0.42, 0.42, 0.63, 0.84, 1.26]);
      i = walk(i, pick([-2, -1, 1, 1, 2]), s.length);
    }
    this.note('bow', pick([12, 7]), 0.2, 0.32, -0.2);
    this.note('bow', pick([19, 16, 23]), some(1.2, 2), 0.24, 0.2);
    return at + some(12, 24);
  }
}
