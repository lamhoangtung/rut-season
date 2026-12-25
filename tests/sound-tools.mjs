// Measuring tools: FFT, spectrogram sheets as PNG, loudness, true peak, WAV files.
import fs from 'fs';
import zlib from 'zlib';
export function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let b = n >> 1;
    for (; j & b; b >>= 1) j ^= b;
    j ^= b;
    if (i < j) {
      let t = re[i];
      re[i] = re[j];
      re[j] = t;
      t = im[i];
      im[i] = im[j];
      im[j] = t;
    }
  }
  for (let L = 2; L <= n; L <<= 1) {
    const a = (-2 * Math.PI) / L,
      h = L >> 1;
    const cs = new Float64Array(h),
      sn = new Float64Array(h);
    for (let k = 0; k < h; k++) {
      cs[k] = Math.cos(a * k);
      sn[k] = Math.sin(a * k);
    }
    for (let i = 0; i < n; i += L)
      for (let k = 0; k < h; k++) {
        const p = i + k,
          q = p + h,
          xr = re[q] * cs[k] - im[q] * sn[k],
          xi = re[q] * sn[k] + im[q] * cs[k];
        re[q] = re[p] - xr;
        im[q] = im[p] - xi;
        re[p] += xr;
        im[p] += xi;
      }
  }
}
export function mags(x, at, n) {
  const re = new Float64Array(n),
    im = new Float64Array(n);
  for (let i = 0; i < n; i++) re[i] = (x[at + i] || 0) * (0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)));
  fft(re, im);
  const m = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) m[i] = (Math.hypot(re[i], im[i]) * 4) / n;
  return m;
}
export function avg(x, n = 4096) {
  const a = new Float64Array(n / 2);
  let c = 0;
  for (let i = 0; i < Math.max(1, x.length - n / 2); i += n / 2) {
    const m = mags(x, i, n);
    for (let k = 0; k < n / 2; k++) a[k] += m[k] * m[k];
    c++;
  }
  for (let k = 0; k < n / 2; k++) a[k] /= c;
  return a;
}
export function centroid(x, sr, lo = 30) {
  const p = avg(x),
    n = p.length * 2;
  let a = 0,
    b = 0;
  for (let k = Math.ceil((lo * n) / sr); k < p.length; k++) {
    a += (p[k] * k * sr) / n;
    b += p[k];
  }
  return a / b;
}
export function quart(x, sr, qs = [0.25, 0.5, 0.75, 0.95], lo = 30) {
  const p = avg(x),
    n = p.length * 2,
    k0 = Math.ceil((lo * n) / sr);
  let t = 0;
  for (let k = k0; k < p.length; k++) t += p[k];
  return qs.map(q => {
    let s = 0;
    for (let k = k0; k < p.length; k++) {
      s += p[k];
      if (s >= q * t) return Math.round((k * sr) / n);
    }
  });
}
export const peak = x => {
  let p = 0;
  for (const v of x) p = Math.max(p, Math.abs(v));
  return p;
};
export const db = v => 20 * Math.log10(Math.max(v, 1e-9));
// true peak, 4x with a windowed sinc
export function truePeak(x) {
  const T = 12,
    H = [];
  for (let p = 1; p < 4; p++) {
    const h = [];
    for (let i = -T; i < T; i++) {
      const u = i + p / 4 + 0,
        y = Math.PI * u;
      h.push((u === 0 ? 1 : Math.sin(y) / y) * (0.5 + 0.5 * Math.cos((Math.PI * u) / (T + 1))));
    }
    H.push(h);
  }
  let m = 0;
  for (let i = 0; i < x.length; i++) {
    const a = Math.abs(x[i]);
    if (a > m) m = a;
    if (a > 0.6 * m)
      for (const h of H) {
        let s = 0;
        for (let k = -T; k < T; k++) s += (x[i - k] || 0) * h[k + T];
        s = Math.abs(s);
        if (s > m) m = s;
      }
  }
  return m;
}
function biq(x, b0, b1, b2, a1, a2) {
  const y = new Float64Array(x.length);
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
// K weighting at any rate, then mean square per channel; gated loudness and the loudest 400 ms
export function kw(x, sr) {
  let f0 = 1681.974,
    G = 3.99984,
    Q = 0.70717,
    K = Math.tan((Math.PI * f0) / sr),
    Vh = 10 ** (G / 20),
    Vb = Vh ** 0.49967,
    a0 = 1 + K / Q + K * K;
  const y = biq(
    x,
    (Vh + (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - Vh)) / a0,
    (Vh - (Vb * K) / Q + K * K) / a0,
    (2 * (K * K - 1)) / a0,
    (1 - K / Q + K * K) / a0,
  );
  f0 = 38.1355;
  Q = 0.500327;
  K = Math.tan((Math.PI * f0) / sr);
  a0 = 1 + K / Q + K * K;
  return biq(y, 1, -2, 1, (2 * (K * K - 1)) / a0, (1 - K / Q + K * K) / a0);
}
export function loud(chs, sr) {
  const ks = chs.map(c => kw(c, sr)),
    w = Math.round(0.4 * sr),
    h = w >> 2,
    L = [];
  const N = ks[0].length;
  for (let i = 0; i + Math.min(w, N) <= N; i += h) {
    let s = 0;
    for (const k of ks) for (let j = i; j < i + w && j < N; j++) s += k[j] * k[j];
    L.push(s / w);
  }
  const lu = v => -0.691 + 10 * Math.log10(Math.max(v, 1e-12)),
    g1 = L.filter(v => lu(v) > -70);
  if (!g1.length) return { I: -99, M: -99, L: L.map(lu) };
  const m1 = g1.reduce((a, b) => a + b) / g1.length,
    g2 = g1.filter(v => lu(v) > lu(m1) - 10);
  return { I: lu(g2.reduce((a, b) => a + b) / g2.length), M: lu(Math.max(...L)), L: L.map(lu) };
}
export function wavRead(f) {
  const b = fs.readFileSync(f);
  let p = 12,
    ch = 1,
    sr = 0,
    bits = 16,
    d;
  while (p < b.length - 8) {
    const id = b.toString('latin1', p, p + 4),
      n = b.readUInt32LE(p + 4);
    if (id === 'fmt ') {
      ch = b.readUInt16LE(p + 10);
      sr = b.readUInt32LE(p + 12);
      bits = b.readUInt16LE(p + 22);
    }
    if (id === 'data') {
      d = b.subarray(p + 8, Math.min(b.length, p + 8 + n));
      break;
    }
    p += 8 + n + (n & 1);
  }
  const N = (d.length / (bits / 8) / ch) | 0,
    out = Array.from({ length: ch }, () => new Float32Array(N));
  for (let i = 0; i < N; i++) for (let c = 0; c < ch; c++) out[c][i] = bits === 32 ? d.readFloatLE((i * ch + c) * 4) : d.readInt16LE((i * ch + c) * 2) / 32768;
  return { sr, ch: out };
}
export function wavWrite(f, chs, sr) {
  const n = chs[0].length,
    c = chs.length,
    b = Buffer.alloc(44 + n * c * 2);
  b.write('RIFF', 0);
  b.writeUInt32LE(36 + n * c * 2, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(c, 22);
  b.writeUInt32LE(sr, 24);
  b.writeUInt32LE(sr * c * 2, 28);
  b.writeUInt16LE(c * 2, 32);
  b.writeUInt16LE(16, 34);
  b.write('data', 36);
  b.writeUInt32LE(n * c * 2, 40);
  for (let i = 0; i < n; i++)
    for (let k = 0; k < c; k++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chs[k][i] * 32767))), 44 + (i * c + k) * 2);
  fs.writeFileSync(f, b);
}
const FONT =
  '0000000000 00005F0000 0007000700 147F147F14 242A7F2A12 2313086462 3649562050 0008070300 001C224100 0041221C00 2A1C7F1C2A 08083E0808 0080703000 0808080808 0000606000 2010080402 3E5149453E 00427F4000 7249494946 2141494D33 1814127F10 2745454539 3C4A494931 4121110907 3649494936 464949291E 0000140000 0040340000 0008142241 1414141414 0041221408 0201590906 3E415D594E 7C1211127C 7F49494936 3E41414122 7F4141413E 7F49494941 7F09090901 3E41415173 7F0808087F 00417F4100 2040413F01 7F08142241 7F40404040 7F021C027F 7F0408107F 3E4141413E 7F09090906 3E4151215E 7F09192946 2649494932 03017F0103 3F4040403F 1F2040201F 3F4038403F 6314081463 0304780403 6159494D43'
    .split(' ')
    .map(s => s.match(/../g).map(h => parseInt(h, 16)));
export class Img {
  constructor(w, h, c = [16, 17, 20]) {
    this.w = w;
    this.h = h;
    this.d = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) this.d.set(c, i * 3);
  }
  px(x, y, c) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.d.set(c, ((y | 0) * this.w + (x | 0)) * 3);
  }
  text(s, x, y, c = [230, 230, 225]) {
    for (const ch of String(s).toUpperCase()) {
      const g = FONT[ch.charCodeAt(0) - 32] || FONT[0];
      g.forEach((col, i) => {
        for (let b = 0; b < 8; b++) if ((col >> b) & 1) this.px(x + i, y + b, c);
      });
      x += 6;
    }
  }
  save(f) {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) this.d.copy(raw, y * (this.w * 3 + 1) + 1, y * this.w * 3, (y + 1) * this.w * 3);
    const crcT = Array.from({ length: 256 }, (_, n) => {
        for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
        return n >>> 0;
      }),
      crc = b => {
        let c = ~0;
        for (const v of b) c = crcT[(c ^ v) & 255] ^ (c >>> 8);
        return ~c >>> 0;
      };
    const ck = (t, d) => {
      const b = Buffer.alloc(12 + d.length);
      b.writeUInt32BE(d.length, 0);
      b.write(t, 4, 'latin1');
      d.copy(b, 8);
      b.writeUInt32BE(crc(b.subarray(4, 8 + d.length)), 8 + d.length);
      return b;
    };
    const hd = Buffer.alloc(13);
    hd.writeUInt32BE(this.w, 0);
    hd.writeUInt32BE(this.h, 4);
    hd[8] = 8;
    hd[9] = 2;
    fs.writeFileSync(
      f,
      Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), ck('IHDR', hd), ck('IDAT', zlib.deflateSync(raw)), ck('IEND', Buffer.alloc(0))]),
    );
  }
}
const heat = t => {
  t = Math.max(0, Math.min(1, t));
  const P = [
      [0, 0, 4],
      [40, 11, 84],
      [101, 21, 110],
      [159, 42, 99],
      [212, 72, 66],
      [245, 125, 21],
      [250, 193, 39],
      [252, 255, 164],
    ],
    u = t * 7,
    i = Math.min(6, u | 0),
    f = u - i;
  return P[i].map((a, k) => a + (P[i + 1][k] - a) * f);
};
// tiles: [{ x, sr, name, top (Hz), n (window), span (s) }]
export function sheet(file, tiles, { w = 440, h = 230, cols = 4, range = 70, log = false } = {}) {
  const L = 34,
    T = 14,
    B = 14,
    W = w + L + 6,
    H = h + T + B,
    im = new Img(W * cols, H * Math.ceil(tiles.length / cols));
  tiles.forEach((t, i) => {
    const ox = W * (i % cols) + L,
      oy = H * ((i / cols) | 0) + T,
      n = t.n || 1024,
      span = t.span || t.x.length / t.sr,
      top = t.top || 8000,
      lo = 50;
    const M = [];
    let mx = 0;
    for (let c = 0; c < w; c++) {
      const m = mags(t.x, Math.round((c / w) * span * t.sr) - n / 2, n);
      M.push(m);
      for (const v of m) mx = Math.max(mx, v);
    }
    for (let c = 0; c < w; c++)
      for (let r = 0; r < h; r++) {
        const fr = u => (log ? lo * (top / lo) ** u : u * top),
          k0 = Math.floor((fr(1 - (r + 1) / h) * n) / t.sr),
          k1 = Math.max(k0 + 1, Math.ceil((fr(1 - r / h) * n) / t.sr));
        let v = 0;
        for (let k = k0; k < k1 && k < n / 2; k++) v = Math.max(v, M[c][k]);
        im.px(ox + c, oy + r, heat(1 + db(v / mx) / (t.range || range)));
      }
    im.text(t.name, ox, oy - 11);
    const fs_ = log ? [100, 300, 1000, 3000, 10000].filter(f => f < top) : [1, 2, 3, 4].map(k => (k * top) / 5);
    for (const f of fs_) {
      const y = oy + h - (log ? Math.log(f / lo) / Math.log(top / lo) : f / top) * h;
      im.text(f >= 1000 ? (f / 1000).toFixed(1) + 'K' : Math.round(f), ox - 30, y - 3, [150, 150, 150]);
      for (let q = 0; q < w; q += 8) im.px(ox + q, y, [90, 90, 90]);
    }
    for (let q = 0; q <= 4; q++) im.text(((span * q) / 4).toFixed(2), ox + (w * q) / 4 - (q === 4 ? 24 : 0), oy + h + 4, [150, 150, 150]);
  });
  im.save(file);
}
// envelope with a one-pole follower, in dB, sampled every 'step' s
export function env(x, sr, step = 0.01) {
  const n = Math.round(step * sr),
    o = [];
  for (let i = 0; i < x.length; i += n) {
    let s = 0;
    for (let j = i; j < i + n && j < x.length; j++) s += x[j] * x[j];
    o.push(Math.sqrt(s / n));
  }
  return o;
}
// strongest partial between lo and hi, per frame
export function ridge(x, sr, lo, hi, step = 0.02, n = 2048) {
  const o = [];
  for (let t = 0; t < x.length / sr; t += step) {
    const m = mags(x, Math.round(t * sr) - n / 2, n);
    let b = 0,
      bk = 0;
    for (let k = Math.ceil((lo * n) / sr); k < (hi * n) / sr; k++)
      if (m[k] > b) {
        b = m[k];
        bk = k;
      }
    const a = m[bk - 1] || 0,
      c = m[bk + 1] || 0,
      d = a - 2 * b + c;
    o.push([t, ((bk + (d ? (a - c) / 2 / d : 0)) * sr) / n, b]);
  }
  return o;
}
