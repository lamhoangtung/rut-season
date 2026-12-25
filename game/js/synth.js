// The workshop for every sound in the game: a strip of samples (Tape) and the few physical things that make noise on it:
// struck solids that ring (modes), bubbles, noise pushed through a moving band, crumbling grains, a throat.
// Nothing here touches the page or the audio device, so it runs the same in a worker, on the page and in the tests.
export const TAU = Math.PI * 2;
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;

export function rng(seed) {
  let s = (seed * 7919 + 13) | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// a curve through points, eased between them, flat outside
export const curve = (...k) => {
  const n = k.length;
  let i = 0;
  return t => {
    if (t <= k[0][0]) return k[0][1];
    if (t >= k[n - 1][0]) return k[n - 1][1];
    if (t < k[i][0]) i = 0;
    while (t > k[i + 1][0]) i++;
    const u = (t - k[i][0]) / (k[i + 1][0] - k[i][0]);
    return lerp(k[i][1], k[i + 1][1], u * u * (3 - 2 * u));
  };
};
// up in a seconds, then dying away to a thousandth in d seconds
export const pluck = (a, d) => t => (t < a ? t / a : Math.exp((-6.9 * (t - a)) / d));
// up, stay, down, with soft shoulders
export const swell = (a, b, end) => t => {
  const u = clamp(t / a, 0, 1),
    v = clamp((end - t) / b, 0, 1);
  return u * u * (3 - 2 * u) * v * v * (3 - 2 * v);
};

const STEP = 16; // samples between two looks at a slow control curve

export class Tape {
  constructor(sr, secs, seed) {
    this.sr = sr;
    this.x = new Float32Array(Math.ceil(sr * secs));
    this.r = rng(seed);
  }
  u(a, b) {
    return a + (b - a) * this.r();
  }
  // spread around 1, for things that are never quite the same twice
  about(k) {
    return Math.exp((this.r() + this.r() - 1) * k);
  }
  // one damped sine. It starts at zero, so it cannot click
  ring(at, f, t60, amp) {
    const { sr, x } = this;
    if (f > sr * 0.47 || f < 15) return;
    const d = Math.exp(-6.908 / (t60 * sr)),
      w = (TAU * f) / sr,
      c = 2 * d * Math.cos(w),
      e = d * d,
      i0 = Math.max(0, Math.round(at * sr)),
      n = Math.min(x.length - i0, Math.ceil(t60 * sr * 1.35));
    let y1 = amp * d * Math.sin(w),
      y2 = 0;
    for (let i = 1; i < n; i++) {
      x[i0 + i] += y1;
      const y = c * y1 - e * y2;
      y2 = y1;
      y1 = y;
    }
  }
  // a solid hit once: modes are [Hz, seconds to die, weight], contact is how long the two touch. A long, soft contact cannot excite high modes
  strike(at, modes, amp, contact) {
    for (const [f, t60, a] of modes) this.ring(at, f, t60, (amp * a) / (1 + (1.9 * f * contact) ** 2));
  }
  // an air bubble in water: 3 m/s over the radius gives its pitch, which climbs as it nears the surface (van den Doel 2005)
  // Near a surface, in mud or among stones it dies sooner than in the open: thick
  bubble(at, r, amp, rise = 0.1, thick = 1) {
    const { sr, x } = this,
      f = 3 / r,
      d = (0.13 / r + 0.0072 * r ** -1.5 + (r > 0.003 ? 14 : 0)) * thick,
      i0 = Math.round(at * sr),
      n = Math.min(x.length - i0, Math.ceil((6 / d) * sr));
    if (f > sr * 0.28 || i0 < 0) return;
    const dec = Math.exp(-d / sr),
      up = (TAU * f * rise * d) / sr / sr;
    let a = amp,
      w = (TAU * f) / sr,
      s = 0,
      c = 1;
    for (let i = 0; i < n; i++) {
      x[i0 + i] += a * s;
      a *= dec;
      if (w < 1.8) w += up;
      const q = s + c * w; // a rotation that stays stable while its speed changes
      c -= q * w;
      s = q;
    }
  }
  // noise through a band that may move: f and env are numbers or curves of time since `at`. kind: 0 band, 1 low, 2 high
  hiss(at, dur, f, q, env, amp, kind = 0) {
    const { sr, x, r } = this,
      i0 = Math.max(0, Math.round(at * sr)),
      n = Math.min(x.length - i0, Math.round(dur * sr)),
      F = typeof f === 'function' ? f : null,
      k = 1 / q;
    let a = 0,
      a1 = env(0),
      s1 = 0,
      s2 = 0,
      g = Math.tan((Math.PI * clamp(F ? F(0) : f, 20, sr * 0.46)) / sr),
      h = 1 / (1 + g * (g + k));
    for (let i = 0; i < n; i++) {
      if (i % STEP === 0) {
        const t = i / sr;
        a = a1;
        a1 = env(t + STEP / sr);
        if (F) {
          g = Math.tan((Math.PI * clamp(F(t), 20, sr * 0.46)) / sr);
          h = 1 / (1 + g * (g + k));
        }
      }
      const v = r() * 2 - 1,
        hp = (v - (g + k) * s1 - s2) * h,
        bp = g * hp + s1,
        lp = g * bp + s2;
      s1 = g * hp + bp;
      s2 = g * bp + lp;
      x[i0 + i] += (a + ((a1 - a) * (i % STEP)) / STEP) * amp * (kind === 1 ? lp : kind === 2 ? hp : bp * k);
    }
  }
  // many small breaks, each a tiny ring: gravel, snow, fibres. rate(t) per second, tone() gives [Hz, seconds, weight]
  grains(at, dur, rate, tone, amp) {
    let t = 0;
    for (;;) {
      t += -Math.log(1 - this.r()) / Math.max(1, rate(t));
      if (t > dur) return;
      const [f, d, a] = tone(t);
      this.ring(at + t, f, d, amp * a);
    }
  }
  // Vocal folds and a tube. f, a, rough, air: curves. len: length of the tract in metres, which sets the resonances
  // (a quarter-wave tube: 87.5/len Hz, then every 175/len). mouth 0..1 opens the lips, which flares the tube and lifts the lowest two.
  // edge: how hard the folds slam shut, which is what carries a roar across a valley
  throat(at, dur, { f, a, rough = () => 0, air = () => 0.1, len = 0.6, mouth = () => 0.5, poles = 9, tilt = 2200, edge = 0.4, amp = 1 }) {
    const { sr, x, r } = this,
      i0 = Math.round(at * sr),
      n = Math.min(x.length - i0, Math.round(dur * sr)),
      N = poles,
      A = new Float64Array(N),
      B = new Float64Array(N),
      C = new Float64Array(N),
      Y1 = new Float64Array(N),
      Y2 = new Float64Array(N),
      det = Array.from({ length: N }, () => 1 + (r() - 0.5) * 0.09),
      lk = 1 - Math.exp((-TAU * tilt) / sr);
    let p = 0,
      per = 1,
      lvl = 1,
      odd = 0,
      gain = 0,
      ro = 0,
      br = 0,
      f0 = 100,
      gl = 0,
      gl2 = 0,
      wob = 0,
      wobT = 0,
      was = 0;
    const slam = (edge * 6 * sr) / 24000;
    for (let i = 0; i < n; i++) {
      if (i % 64 === 0) {
        const t = i / sr,
          m = mouth(t);
        f0 = f(t);
        gain = a(t);
        ro = rough(t);
        br = air(t);
        wobT = r() * 2 - 1;
        for (let j = 0; j < N; j++) {
          const fj = ((87.5 + 175 * j) / len) * det[j] * (j === 0 ? 1.15 + 0.8 * m : j === 1 ? 0.92 + 0.22 * m : 1),
            bw = 62 + 0.05 * fj + 40 * m,
            R = Math.exp((-Math.PI * bw) / sr);
          if (fj > sr * 0.44) {
            A[j] = 1;
            B[j] = C[j] = 0;
            continue;
          }
          B[j] = 2 * R * Math.cos((TAU * fj) / sr);
          C[j] = -R * R;
          A[j] = 1 - B[j] - C[j];
        }
      }
      wob += (wobT - wob) * 0.003;
      p += (f0 * per * (1 + 0.05 * wob)) / sr;
      if (p >= 1) {
        // each opening of the folds differs a little; a rough voice also stumbles on every other one
        p -= 1;
        odd ^= 1;
        per = 1 + (r() - 0.5) * (0.02 + 0.34 * ro * ro);
        lvl = (1 - (odd ? 0.55 : 0) * ro) * (1 + (r() - 0.5) * (0.08 + 0.7 * ro));
      }
      const open = p < 0.62 ? p / 0.62 : 0,
        flow = open * open * (1 - open),
        v = p < 0.62 ? (2 * open - 3 * open * open) * lvl : 0,
        nz = r() * 2 - 1;
      let y = v + slam * (v - was) + nz * br * (0.12 + 2.2 * flow);
      was = v;
      gl += (y - gl) * lk;
      gl2 += (gl - gl2) * lk;
      y = gl2 * 0.5 + gl * 0.4 + y * 0.1;
      for (let j = 0; j < N; j++) {
        const w = A[j] * y + B[j] * Y1[j] + C[j] * Y2[j];
        Y2[j] = Y1[j];
        Y1[j] = w;
        y = w;
      }
      x[i0 + i] += y * gain * amp;
    }
  }
  // A clean high voice built from its overtones, so it stays pure at any pitch. The overtones ring where the tract does.
  // f, a, breath, chaos: curves. low: a second, slow source under it that the high one rides on (two voices at once, as elk do)
  reed(at, dur, { f, a, breath = () => 0.05, chaos = () => 0, low = null, lowK = () => 0, len = 0.4, tilt = 1.4, harm = 8, q = 0.5, bright = null, amp = 1 }) {
    const { sr, x, r } = this,
      i0 = Math.round(at * sr),
      n = Math.min(x.length - i0, Math.round(dur * sr)),
      G = new Float64Array(harm + 1),
      D = new Float64Array(harm + 1),
      space = 175 / len;
    let p = 0,
      pl = 0,
      f0 = f(0),
      ga = 0,
      dg = 0,
      br = 0,
      ch = 0,
      lk = 0,
      lf = 100,
      jit = 0,
      jt = 0,
      shim = 0,
      s1 = 0,
      s2 = 0;
    for (let i = 0; i < n; i++) {
      if (i % 64 === 0) {
        const t = i / sr,
          t1 = t + 64 / sr;
        f0 = f(t);
        ga = i ? ga : a(0);
        dg = (a(t1) - ga) / 64;
        br = breath(t);
        ch = chaos(t);
        jt = r() * 2 - 1;
        if (low) {
          lf = low(t);
          lk = lowK(t);
        }
        for (let h = 1; h <= harm; h++) {
          const fh = f0 * h,
            // resonances of an open tube: strongest at odd quarters
            res = 1 - q + q * (0.5 - 0.5 * Math.cos((TAU * fh) / space)),
            // bright: [Hz, width, how much], where this animal's mouth and nose favour an overtone
            v = fh > sr * 0.45 ? 0 : res * h ** -tilt * (bright ? 1 + bright[2] * Math.exp(-(((fh - bright[0]) / bright[1]) ** 2)) : 1);
          D[h] = (v - (i ? G[h] : v)) / 64;
          if (!i) G[h] = v;
        }
      }
      jit += (jt - jit) * 0.006;
      shim += (r() * 2 - 1 - shim) * 0.004;
      const nz = r() * 2 - 1;
      p += (f0 * (1 + 0.006 * jit + ch * (0.05 * jit + 0.09 * nz))) / sr;
      if (p >= 1) p -= 1;
      let y = 0;
      const w = p * TAU;
      for (let h = 1; h <= harm; h++) {
        G[h] += D[h];
        if (G[h] > 1e-4) y += G[h] * Math.sin(w * h);
      }
      // the low source opens and closes the way for the high one
      if (low) {
        pl += (lf * (1 + 0.03 * jit)) / sr;
        if (pl >= 1) pl -= 1;
        y *= 1 - lk + lk * 1.7 * (0.5 - 0.5 * Math.cos(TAU * pl)) ** 2;
      }
      if (ch > 0.02) y *= 1 + ch * 1.2 * Math.sin(w * 0.5);
      // air rushing past the source, coloured by it
      const g = Math.min(0.9, (Math.PI * f0) / sr) * 1.02;
      s1 += g * (nz - s2 - 0.16 * s1);
      s2 += g * s1;
      ga += dg;
      x[i0 + i] += (y * (1 + 0.7 * shim) + s1 * br * 0.5) * ga * amp;
    }
  }
  add(t, k = 1, at = 0) {
    const o = Math.round(at * this.sr),
      n = Math.min(t.x.length, this.x.length - o);
    for (let i = 0; i < n; i++) this.x[o + i] += t.x[i] * k;
    return this;
  }
  // everything duller above f
  dull(f, times = 1) {
    const k = 1 - Math.exp((-TAU * f) / this.sr);
    while (times--) {
      let y = 0;
      for (let i = 0; i < this.x.length; i++) this.x[i] = y += (this.x[i] - y) * k;
    }
    return this;
  }
  // everything thinner below f
  thin(f) {
    const k = 1 - Math.exp((-TAU * f) / this.sr);
    let y = 0;
    for (let i = 0; i < this.x.length; i++) {
      y += (this.x[i] - y) * k;
      this.x[i] -= y;
    }
    return this;
  }
  // gentle overload, as a throat or a small speaker cone gives
  press(k) {
    let m = 1e-9;
    for (const v of this.x) m = Math.max(m, Math.abs(v));
    for (let i = 0; i < this.x.length; i++) this.x[i] = Math.tanh((this.x[i] / m) * k) / Math.tanh(k);
    return this;
  }
}

// ends at zero on both sides, no rumble below hearing, all takes equally loud at their highest point
export function finish(tapes, { peak = 0.9, loop = 0, fade = 0.012 } = {}) {
  let m = 1e-9;
  const out = tapes.map(t => {
    t.thin(22);
    let x = t.x;
    const sr = t.sr;
    if (loop) {
      // the end flows back into the beginning, so a bed can run for ever without a seam
      const o = Math.round(loop * sr),
        n = x.length - o,
        y = x.slice(0, n);
      for (let i = 0; i < o; i++) {
        const u = (i / o) * Math.PI * 0.5;
        y[i] = x[i] * Math.sin(u) + x[n + i] * Math.cos(u);
      }
      x = y;
    } else {
      const a = Math.min(24, x.length >> 2),
        b = Math.min(Math.round(fade * sr), x.length >> 1);
      for (let i = 0; i < a; i++) x[i] *= i / a;
      for (let i = 0; i < b; i++) x[x.length - 1 - i] *= i / b;
    }
    for (const v of x) m = Math.max(m, Math.abs(v));
    return x;
  });
  // what is left once a sound has died away to a fifteen-hundredth would only cost memory
  let n = out[0].length;
  if (!loop) {
    const low = m / 1500;
    n = 0;
    for (const x of out) {
      let i = x.length;
      while (i > n && Math.abs(x[i - 1]) < low) i--;
      n = Math.max(n, i);
    }
    n = Math.min(out[0].length, n + 160);
  }
  return out.map(x => {
    const y = n < x.length ? x.slice(0, n) : x;
    for (let i = 0; i < n; i++) y[i] *= peak / m;
    if (n < x.length) for (let i = 1; i <= 160; i++) y[n - i] *= (i - 1) / 160;
    return y;
  });
}
// sixteen bits are plenty for sounds that all peak near full scale, and half of what the audio device wants
export const pack = x => {
  const y = new Int16Array(x.length);
  for (let i = 0; i < x.length; i++) y[i] = Math.round(clamp(x[i], -1, 1) * 32767);
  return y;
};
