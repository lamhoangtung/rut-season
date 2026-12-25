// Cars. An engine is a row of small explosions: a four-stroke cylinder fires once in two turns, so eight of them at 650 turns a minute make
// 43 pulses a second. Each pulse runs down the exhaust, partly comes back from the open end, and leaves through the silencer; what tells
// one engine from another is the order the pulses come in, how unequal they are, and what rattles along. Every engine is made twice, idling
// and pulling, and the two are played faster or slower and mixed as the turns ask for. Under that the tyres on gravel, slow and fast.
import { curve, swell, pluck, clamp, lerp, TAU } from './synth.js';

// fire: what each cylinder adds, in firing order; late: how much later (seconds) and weaker the second bank of a V8 arrives.
// uneven: how much one stroke differs from the next at idle. pipe: metres of exhaust. muff: Hz above which the silencer swallows.
// knock, tick: diesel fuel going off all at once, which hits the block, and valves and injectors. rattle: how loud those are beside the exhaust
export const CARS = {
  pickup: { idle: 640, run: 2000, top: 4200, bank: [0, 1, 1, 0, 1, 0, 0, 1], late: 0.0031, n: 8, uneven: 0.34, pipe: 3.6, muff: 620, knock: 0, tick: 0.16, blow: 0.5, rattle: 0.2, loud: 1, tyre: 1 },
  camper: { idle: 790, run: 2100, top: 3900, n: 5, uneven: 0.16, pipe: 3.4, muff: 520, knock: 0.9, tick: 0.12, blow: 0.35, rattle: 0.75, loud: 0.95, tyre: 0.95 },
  suv: { idle: 720, run: 1900, top: 5200, n: 4, uneven: 0.07, pipe: 4, muff: 330, knock: 0.05, tick: 0.12, blow: 0.4, fan: 0.35, rattle: 0.17, loud: 0.62, tyre: 1 },
  small: { idle: 850, run: 2700, top: 5800, n: 3, uneven: 0.13, pipe: 2.7, muff: 760, knock: 0, tick: 0.26, blow: 0.4, rattle: 0.22, loud: 0.66, tyre: 0.72 },
  truck: { idle: 600, run: 1350, top: 2100, n: 6, uneven: 0.1, pipe: 2.6, muff: 430, knock: 1, tick: 0.1, blow: 0.6, turbo: 4100, rattle: 0.7, loud: 1.45, tyre: 1.5 },
}; // prettier-ignore
export const carKind = k => {
  const s = String(k ?? '').toLowerCase();
  if (/truck|lorry|log|semi|haul|bus/.test(s) && !/pick/.test(s)) return 'truck';
  if (/pick|old|ute|farm/.test(s)) return 'pickup';
  if (/camp|van|diesel|motorhome|rv/.test(s)) return 'camper';
  if (/small|hatch|compact|mini|sedan|estate|wagon|city/.test(s)) return 'small';
  return 'suv';
};

const cycle = (K, rpm, sr) => Math.round((120 / rpm) * sr);
function engine(t, K, pull) {
  const { sr, x } = t,
    N = x.length,
    rpm = pull ? K.run : K.idle,
    cyc = cycle(K, rpm, sr),
    s = new Float64Array(N),
    even = Array.from({ length: K.n }, () => 1 + (t.r() - 0.5) * 0.26 * (pull ? 0.7 : 1)), // no cylinder is quite like its neighbour
    wild = K.uneven * (pull ? 0.35 : 1),
    rise = (pull ? 0.0009 : 0.0013) * sr,
    block = [[690, 0.016, 0.6], [1130, 0.013, 1], [1620, 0.011, 1], [2280, 0.009, 0.85], [3150, 0.007, 0.6], [4300, 0.005, 0.35]].map(m => [m[0] * t.about(0.06), m[1], m[2]]); // prettier-ignore
  for (let c = -1; c * cyc < N; c++)
    for (let j = 0; j < K.n; j++) {
      const b = K.bank?.[j] || 0,
        at = (c + j / K.n) * cyc + (t.r() - 0.5) * wild * 0.02 * cyc,
        k = even[j] * (1 + (t.r() - 0.5) * wild * 1.6) * (b ? 0.72 : 1),
        i0 = Math.round(at + (b ? K.late : 0) * sr);
      for (let i = 0; i < rise * 12; i++) {
        const q = i0 + i;
        if (q >= 0 && q < N) s[q] += k * (i / rise) * Math.exp(1 - i / rise);
      }
      // the bang inside comes before the exhaust valve opens
      const bang = at / sr - 0.3 / K.n / (rpm / 60);
      if (bang > 0.001) {
        if (K.knock) t.strike(bang, block, K.knock * (pull ? 0.2 : 0.3) * t.u(0.45, 1.3), 0.00016);
        if (K.tick) {
          const f = t.u(2300, 5200);
          t.strike(bang + t.u(0, 0.004), [[f, 0.0035, 1], [f * 1.62, 0.002, 0.6]], K.tick * t.u(0.15, 0.6), 0.00008); // prettier-ignore
        }
      }
    }
  const clatter = x.slice();
  x.fill(0);
  // the pipe: a wave down and back, turned upside down at the open end, losing its edge every time
  const D = Math.round(((2 * K.pipe) / 440) * sr),
    line = new Float64Array(D),
    lpk = 1 - Math.exp((-TAU * 820) / sr),
    mk = 1 - Math.exp((-TAU * K.muff * (pull ? 1.5 : 1)) / sr);
  let w = 0,
    lp = 0,
    m1 = 0,
    m2 = 0,
    was = 0,
    n1 = 0;
  for (let i = 0; i < N; i++) {
    lp += (line[w] - lp) * lpk;
    const y = s[i] - 0.52 * lp;
    line[w] = y;
    w = (w + 1) % D;
    m1 += (y - m1) * mk;
    m2 += (m1 - m2) * mk;
    const q = m2 * 0.9 + y * 0.12;
    // gas tearing at the end of the pipe, in time with the pulses
    n1 += (t.r() * 2 - 1 - n1) * 0.22;
    x[i] = (q - was) * 15 * (sr / 24000) + q * 1.3 + n1 * Math.max(0, m2) * K.blow * (pull ? 0.9 : 0.35);
    was = q;
  }
  t.thin(34);
  let m = 1e-9,
    c = 1e-9;
  for (const v of x) m = Math.max(m, Math.abs(v));
  for (const v of clatter) c = Math.max(c, Math.abs(v));
  for (let i = 0; i < N; i++) x[i] = x[i] / m + (clatter[i] / c) * K.rattle * (pull ? 0.6 : 1);
  const T = N / sr,
    whole = f => Math.round(f * (cyc / sr)) / (cyc / sr); // tones have to fit the loop
  if (K.fan) t.hiss(0, T, pull ? 760 : 520, 0.6, () => 1, K.fan * 0.32);
  // belt and alternator
  for (const [f, a] of [[whole((rpm / 60) * 2.6 * 12), 0.0028], [whole((rpm / 60) * 7), 0.005]]) for (let i = 0; i < N; i++) x[i] += a * Math.sin((TAU * f * i) / sr); // prettier-ignore
  if (K.turbo && pull) {
    const f = whole(K.turbo);
    for (let i = 0; i < N; i++) x[i] += 0.007 * Math.sin((TAU * f * i) / sr);
    t.hiss(0, T, K.turbo, 5, () => 1, 0.07);
  }
  t.hiss(0, T, pull ? 1100 : 700, 0.5, () => 1, 0.05);
}
const SR = 22050,
  LAP = 0.12;
const loops = {};
for (const k in CARS)
  for (const pull of [0, 1]) {
    const K = CARS[k],
      cyc = cycle(K, pull ? K.run : K.idle, SR),
      n = Math.round((pull ? 1.5 : 2.1) / (cyc / SR));
    loops[`${pull ? 'pull' : 'idle'}.${k}`] = { n: 1, s: (n * cyc) / SR + LAP, sr: SR, loop: LAP, in: 'car', f: t => engine(t, K, pull) };
  }

// ---- horns: steel discs. Each is a buzz rich in overtones that a small trumpet lifts near 2 kHz; most cars have two, a third apart
const HORN = {
  pickup: { f: [349, 440], s: 0.62, hum: 1900 },
  camper: { f: [404, 505], s: 0.5, hum: 2100 },
  suv: { f: [418, 526], s: 0.45, hum: 2300 },
  small: { f: [452], s: 0.34, hum: 2700 },
  truck: { f: [174, 220, 261], s: 1.15, hum: 1050, air: 1 }, // a chord of air trumpets
};
const horns = {};
for (const k in HORN)
  horns[`beep.${k}`] = {
    n: 1,
    s: HORN[k].s,
    sr: SR,
    in: k === 'suv' ? undefined : 'car', // the parked one may hoot before any other car has been seen
    late: 0.6,
    f(t) {
      const { f: tones, s: T, hum, air } = HORN[k],
        env = s => Math.min(1, s / (air ? 0.06 : 0.016), Math.max(0, (T - 0.01 - s) / (air ? 0.12 : 0.03)));
      for (const f0 of tones)
        for (let h = 1; h * f0 < 8000; h++) {
          const a = (Math.exp(-(((f0 * h - hum) / (hum * 0.55)) ** 2)) + 0.4 / h) * t.u(0.7, 1.2) * 0.3,
            ph = t.r() * TAU;
          for (let i = 0; i < t.x.length; i++) {
            const s = i / t.sr,
              bend = 1 - 0.02 * Math.exp(-s * (air ? 16 : 60)); // the disc needs a moment to find its note
            t.x[i] += a * env(s) * Math.sin(TAU * f0 * h * bend * s + ph);
          }
        }
      t.hiss(0, T, hum, 0.7, env, air ? 0.12 : 0.04);
    },
  };

// ---- everything else about them
const stones = (t, at, dur, rate, amp) =>
  t.grains(at, dur, rate, () => { const big = t.r() ** 3; return [lerp(5600, 900, big) * t.about(0.2), lerp(0.002, 0.011, big), 0.15 + 0.85 * t.r() ** 2]; }, amp); // prettier-ignore
export const MOTOR = {
  ...loops,
  ...horns,
  // tyres on gravel at walking pace: single stones crushed, shifted, flicked away
  'tyre.slow': {
    n: 1,
    s: 3.6,
    sr: 24000,
    loop: 0.5,
    in: 'car',
    f(t) {
      const a = t.u(5, 7),
        e = s => 0.7 + 0.2 * Math.sin(s * a) + 0.15 * Math.sin(s * a * 2.7 + 1);
      stones(t, 0, 3.6, s => 520 * e(s), 0.6);
      for (let s = 0; s < 3.55; s -= Math.log(1 - t.r()) / 17) t.strike(s, [[t.u(380, 900), 0.012, 1], [t.u(1300, 2600), 0.008, 0.9]], t.u(0.2, 0.9), 0.0002); // prettier-ignore
      t.hiss(0, 3.6, 1300, 0.6, e, 0.12);
      t.hiss(0, 3.6, 130, 0.7, e, 0.4, 1);
    },
  },
  // and at speed: one long roar with a hump near 800 Hz, and sand against the arches
  'tyre.fast': {
    n: 1,
    s: 3.4,
    sr: 24000,
    loop: 0.5,
    in: 'car',
    f(t) {
      const e = s => 0.82 + 0.12 * Math.sin(s * 23) + 0.1 * Math.sin(s * 9.1 + 1);
      t.hiss(0, 3.4, 170, 0.7, e, 0.9);
      t.hiss(0, 3.4, s => 800 + 60 * Math.sin(s * 5), 0.7, e, 0.9);
      t.hiss(0, 3.4, 2600, 0.6, e, 0.3);
      stones(t, 0, 3.4, () => 1500, 0.32);
    },
  },
  // a stone thrown against the floor or the wheel arch: thin steel, muffled by what is sprayed on it
  stone: {
    n: 5,
    s: 0.16,
    sr: 24000,
    in: 'car',
    f(t, i) {
      const p = t.about(0.25);
      for (let j = 0, at = 0.002; j < 1 + (i % 3); j++, at += t.u(0.018, 0.05))
        t.strike(at, [[430 * p, 0.028, 1], [810 * p, 0.022, 0.9], [1370 * p, 0.018, 0.9], [2250 * p, 0.012, 0.8], [3900 * p, 0.007, 0.6]], 1 - 0.35 * j, 0.00012); // prettier-ignore
    },
  },
  // wheels held fast, sliding on stones
  skid: {
    n: 2,
    s: 1.35,
    sr: 24000,
    in: 'car',
    f(t) {
      const d = t.u(0.9, 1.25),
        e = curve([0, 0], [0.06, 1], [d * 0.5, 0.75], [d * 0.85, 0.5], [d, 0]);
      stones(t, 0, d, s => 2400 * e(s) + 40, 0.7);
      t.hiss(0, d, curve([0, 1500], [d, 560]), 0.7, s => e(s) * (0.75 + 0.25 * Math.sin(s * 151)), 0.7);
      t.hiss(0, d, 190, 0.8, s => e(s) * (0.6 + 0.4 * Math.sin(s * 83)), 0.8);
      stones(t, d * 0.9, 0.12, () => 90, 0.3);
    },
  },
  // old pads just before standstill
  squeal: {
    n: 2,
    s: 0.8,
    sr: SR,
    in: 'car',
    f(t) {
      const d = t.u(0.5, 0.75),
        f = 1950 * t.about(0.14),
        a = s => swell(0.12, 0.1, d)(s) * (0.6 + 0.4 * Math.sin(s * t0));
      const t0 = t.u(60, 95);
      t.reed(0.004, d, {
        f: curve([0, f * 0.985], [d * 0.6, f], [d, f * 0.93]),
        a,
        chaos: () => 0.03,
        breath: () => 0.05,
        len: 0.06,
        q: 0,
        tilt: 1.2,
        harm: 4,
      });
      t.hiss(0.004, d, 820, 1, a, 0.12);
    },
  },
  // brake lines of a truck letting go
  air: {
    n: 2,
    s: 1.1,
    sr: 24000,
    in: 'car',
    f(t) {
      const d = t.u(0.5, 0.95);
      t.strike(0.002, [[620, 0.02, 1], [1700, 0.01, 1]], 0.5, 0.0002); // prettier-ignore
      t.hiss(0.002, d, curve([0, 5600], [d, 3400]), 0.7, curve([0, 0], [0.012, 1], [d * 0.6, 0.6], [d * 0.8, 0.25], [d, 0]), 1);
      t.hiss(0.002, d * 0.6, 1300, 0.8, pluck(0.008, d * 0.55), 0.4);
    },
  },
  door: {
    n: 2,
    s: 0.6,
    sr: 24000,
    in: 'car',
    f(t, i) {
      // rubber first, then steel into the latch, then the glass settling in its frame
      const at = 0.012;
      t.hiss(0, 0.05, 420, 0.8, pluck(0.008, 0.045), 0.5);
      t.strike(at, [[64, 0.11, 0.8], [97, 0.1, 1], [152, 0.075, 1], [236, 0.05, 0.8], [385, 0.03, 0.5]], 1.5, 0.002); // prettier-ignore
      t.strike(at + 0.004, [[930, 0.014, 1], [1720, 0.01, 1], [2900, 0.007, 0.7]], 0.5, 0.0001); // prettier-ignore
      t.strike(at + 0.021, [[1240, 0.01, 1], [2450, 0.007, 0.8]], 0.32, 0.0001); // prettier-ignore
      for (let s = 0.03; s < 0.16; s += t.u(0.012, 0.03)) t.strike(at + s, [[t.u(1500, 3600), 0.008, 1]], 0.14 * Math.exp(-s * 16) * (1 + i), 0.0002);
    },
  },
  // the starter turns it over, then it catches
  crank: {
    n: 1,
    s: 1.0,
    sr: SR,
    in: 'car',
    f(t) {
      const d = 0.78;
      for (let s = 0.03; s < d; s += t.about(0.06) / 9.5) {
        t.hiss(s, 0.09, 260, 1.2, swell(0.03, 0.05, 0.09), 0.6);
        t.strike(s, [[118, 0.05, 1], [240, 0.03, 0.8]], 0.4, 0.003); // prettier-ignore
      }
      t.reed(0.02, d, {
        f: s => 640 * (1 + 0.09 * Math.sin(TAU * 9.5 * s)) * (1 + 0.1 * s),
        a: swell(0.02, 0.06, d),
        chaos: () => 0.25,
        breath: () => 0.4,
        len: 0.1,
        tilt: 0.8,
        harm: 7,
        amp: 0.34,
      });
      t.strike(0.012, [[720, 0.02, 1], [1900, 0.01, 1]], 0.6, 0.0002); // prettier-ignore
    },
  },
};

// ---- the cars that are being heard right now, two at most: the nearest
const num = (v, lo, hi, def) => (Number.isFinite((v = typeof v === 'boolean' ? +v : parseFloat(v))) ? clamp(v, lo, hi) : def),
  up = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); }; // prettier-ignore
const SOUND = 343, // metres a second
  fade = d => 1 / (1 + (d / 8) ** 1.3), // how loud it is at d metres
  GEARS = [4, 7.5, 12, 18, 27, 40]; // where each one ends, m/s
export class Road {
  // desk: the Sound that plays them
  constructor(desk) {
    this.desk = desk;
    this.cars = new Map();
  }
  // once a frame for every car near enough to matter. o: speed (m/s), dist (m), pan; and if known rpm (0: engine off), kind, brake, door, gone
  drive(id, o) {
    const D = this.desk;
    if (!D.live) return;
    if (!o || typeof o !== 'object') o = {};
    let c = this.cars.get(id);
    if (o.gone) {
      if (c) this.leave(c, 0.5);
      return;
    }
    const t = D.ctx.currentTime,
      dist = num(o.dist, 0, 3000, c ? c.dist : 80),
      v = Math.abs(num(o.speed, -60, 60, c ? c.v : 0)),
      pan = num(o.pan, -1, 1, 0);
    D.shelf.want('car');
    if (!c) {
      if (dist > 280 || o.rpm === 0) return;
      if (this.cars.size > 1) {
        const f = [...this.cars.values()].reduce((a, b) => (b.dist > a.dist ? b : a));
        if (f.dist < dist + 6) return;
        this.leave(f, 0.3);
      }
      c = this.arrive(id, carKind(o.kind), dist, v, pan, t);
      if (!c) return;
    }
    const K = CARS[c.kind],
      dt = Math.min(0.2, t - c.t);
    if (dt > 0.001) {
      // how fast it comes nearer, for the pitch; a car that was simply put somewhere else must not howl
      const near = clamp((dist - c.dist) / dt, -45, 45);
      c.near += (Math.abs(dist - c.dist) > 6 ? -c.near : near - c.near) * Math.min(1, dt * 9);
      c.push += (clamp((v - c.v) / dt, -12, 8) - c.push) * Math.min(1, dt * 5);
      c.dist = dist;
      c.t = t;
      this.turn(c, K, o, v, dt);
      this.events(c, K, o, v, pan, dt, t);
      c.v = v;
    }
    const bend = SOUND / (SOUND + c.near),
      g = fade(dist),
      load = clamp(0.32 + 0.22 * c.push + 0.012 * v, 0.12, 1),
      w = up(K.idle * 1.2, K.idle * 1.9, c.rpm),
      on = c.off ? 0 : 1.2 * K.loud * (0.42 + 0.58 * load) * (0.55 + 0.45 * Math.min(1, c.rpm / K.top)),
      roll = 1.02 * K.tyre;
    this.set(c, 'idle', on * Math.cos(w * 1.5708), (c.rpm / K.idle) * bend);
    this.set(c, 'pull', on * 0.85 * Math.sin(w * 1.5708), (c.rpm / K.run) * bend);
    this.set(c, 'slow', roll * 0.9 * Math.min(1, v / 3.5) ** 0.8 * (1 - 0.8 * up(6, 14, v)), (0.72 + 0.075 * Math.min(v, 9)) * bend);
    this.set(c, 'fast', roll * up(3, 13, v) * Math.min(1.5, v / 14), (0.76 + 0.022 * v) * bend);
    // near by it is all there; far off only the low half of it comes over the hill
    this.put(c, 'level', c.bus.gain, g, 0.06);
    this.put(c, 'lp', c.lp.frequency, 750 + 15000 * Math.exp(-dist / 42), 0.08);
    this.put(c, 'wet', c.wet.gain, 0.05 + 0.2 * (1 - g), 0.2);
    if (c.pan && Math.abs(pan - (c.at.pan ?? 9)) > 0.01) c.pan.pan.setTargetAtTime((c.at.pan = pan), t, 0.04);
  }
  // turns a minute: as told, or from a gearbox that shifts up when it must and back down when it can
  turn(c, K, o, v, dt) {
    let r = o.rpm == null ? NaN : num(o.rpm, 0, 9000, NaN);
    if (r < 120) {
      if (!c.off) c.off = 1;
      r = K.idle * 0.7;
    } else if (Number.isNaN(r)) {
      if (v < 1.2) r = K.idle;
      else {
        const k = K.top / 4500,
          n = GEARS.length - 1;
        while (c.gear < n && v > GEARS[c.gear] * (0.8 + 0.2 * clamp(c.push / 2, 0, 1))) c.gear++;
        while (c.gear > 0 && v < GEARS[c.gear - 1] * 0.6) c.gear--;
        r = Math.max(K.idle * 1.15, 3300 * k * (v / GEARS[c.gear]) + 260 * k * Math.max(0, c.push));
      }
    }
    if (r >= 120 && c.off && !(o.rpm < 120)) {
      c.off = 0;
      this.say(c, 'crank', 0.4);
    }
    c.rpm += (r - c.rpm) * Math.min(1, dt * 7);
  }
  events(c, K, o, v, pan, dt, t) {
    // stones flung against the floor: the faster, the more, and a whole handful when it brakes or pulls away
    c.stone -= dt * clamp(v / 5 + Math.abs(c.push) * 0.25 * Math.min(1, v), 0, 5);
    if (c.stone < 0) {
      c.stone = 0.2 - Math.log(1 - Math.random() * 0.98);
      if (c.dist < 34) this.say(c, 'stone', (0.07 + 0.2 * Math.random() ** 2) * Math.min(1, 0.3 + v / 14), 0.85 + 0.4 * Math.random(), pan, 1);
    }
    const hard = Math.max(num(o.brake, 0, 1, 0), clamp((-c.push - 2.4) / 4, 0, 1));
    if (hard > 0.15 && v > 2.5 && t > c.held) {
      c.held = t + 1.1;
      this.say(c, 'skid', 0.2 + 0.5 * hard, 0.92 + 0.16 * Math.random(), pan, 5);
    }
    if (v < 2.6 && v > 0.3 && c.push < -0.7 && t > c.sang && (c.kind === 'pickup' || c.kind === 'camper')) {
      c.sang = t + 6;
      this.say(c, 'squeal', 0.07, 0.94 + 0.12 * Math.random(), pan, 3);
    }
    if (v < 0.25 && c.v >= 0.25 && c.kind === 'truck') this.say(c, 'air', 0.3, 1, pan, 4);
    if (o.door && !c.door) this.say(c, 'door', 0.55, 1, pan, 5);
    c.door = !!o.door;
  }
  say(c, name, gain, rate = 1, pan = c.at.pan || 0, rank = 4) {
    const g = fade(c.dist);
    this.desk.shot(name, { gain: gain * g, rate, pan, lp: 900 + 15000 * Math.exp(-c.dist / 42), wet: 0.04 + 0.16 * (1 - g), rank });
  }
  arrive(id, kind, dist, v, pan, t) {
    const D = this.desk,
      x = D.ctx,
      b = {};
    for (const [n, name] of [['idle', 'idle.' + kind], ['pull', 'pull.' + kind], ['slow', 'tyre.slow'], ['fast', 'tyre.fast']]) if (!(b[n] = D.shelf.get(x, name, 0))) return null; // prettier-ignore
    const K = CARS[kind],
      c = { id, kind, dist, v, t, near: 0, push: 0, rpm: K.idle, gear: 0, stone: 0.4, held: 0, sang: 0, off: 0, at: { pan }, src: {}, amp: {} };
    c.bus = x.createGain();
    c.bus.gain.value = 0;
    c.lp = x.createBiquadFilter();
    c.lp.type = 'lowpass';
    c.lp.Q.value = 0.3;
    c.wet = x.createGain();
    c.wet.gain.value = 0;
    let o = c.bus.connect(c.lp);
    if (x.createStereoPanner) {
      c.pan = x.createStereoPanner();
      c.pan.pan.value = pan;
      o = o.connect(c.pan);
    }
    o.connect(D.duck);
    o.connect(c.wet).connect(D.echo);
    for (const n in b) {
      const s = (c.src[n] = x.createBufferSource()),
        a = (c.amp[n] = x.createGain());
      s.buffer = b[n];
      s.loop = true;
      a.gain.value = 0;
      s.connect(a).connect(c.bus);
      s.start(t, Math.random() * b[n].duration);
    }
    this.cars.set(id, c);
    return c;
  }
  // only touch the machine when something changed
  put(c, key, param, v, tau) {
    const was = c.at[key] ?? -1;
    if (Math.abs(v - was) > 0.015 * Math.max(Math.abs(v), Math.abs(was)) + 0.0001) param.setTargetAtTime((c.at[key] = v), this.desk.ctx.currentTime, tau);
  }
  set(c, n, g, rate) {
    this.put(c, n, c.amp[n].gain, Math.max(0, g), 0.05);
    const was = c.at[n + 'r'] ?? -1,
      r = clamp(rate, 0.25, 4);
    if (Math.abs(r - was) > 0.0025 * r) c.src[n].playbackRate.setTargetAtTime((c.at[n + 'r'] = r), this.desk.ctx.currentTime, 0.035);
  }
  leave(c, s) {
    const t = this.desk.ctx.currentTime;
    this.cars.delete(c.id);
    c.bus.gain.cancelScheduledValues(t);
    c.bus.gain.setTargetAtTime(0, t, s / 4);
    for (const n in c.src) c.src[n].stop(t + s * 1.6);
    c.src.idle.onended = () => {
      for (const n in c.src) {
        c.src[n].disconnect();
        c.amp[n].disconnect();
      }
      for (const n of [c.bus, c.lp, c.pan, c.wet]) n?.disconnect();
    };
  }
  // a car nobody speaks of any more has driven off
  tick() {
    const t = this.desk.ctx.currentTime;
    for (const c of this.cars.values()) if (t - c.t > 0.7) this.leave(c, 0.8);
  }
}
