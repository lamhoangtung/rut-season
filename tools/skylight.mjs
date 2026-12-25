// node tools/skylight.mjs: the light of the photographed sky (assets/sky-env.js) on a surface, as a function of the way it faces: nine
// colours that go with 1, x, y, z, xy, yz, xz, z*z*3-1, x*x-y*y. Paste the result into SKYLIGHT in js/coat.js when the photo changes.
import { ENV } from '../game/assets/sky-env.js';
const raw = Buffer.from(ENV.data, 'base64'),
  { w, h } = ENV,
  K = [0.282095, 0.488603, 0.488603, 0.488603, 1.092548, 1.092548, 1.092548, 0.315392, 0.546274],
  A = [Math.PI, 2.094395, 2.094395, 2.094395, 0.785398, 0.785398, 0.785398, 0.785398, 0.785398],
  base = (x, y, z) => [1, x, y, z, x * y, y * z, x * z, 3 * z * z - 1, x * x - y * y],
  sum = K.map(() => [0, 0, 0]),
  at = (px, py) => {
    const i = (py * w + px) * 4,
      k = 2 ** (raw[i + 3] - 128) / 255;
    return [raw[i] * k, raw[i + 1] * k, raw[i + 2] * k];
  },
  way = (px, py) => {
    const el = (0.5 - (py + 0.5) / h) * Math.PI, // the first row is the zenith
      az = ((px + 0.5) / w - 0.5) * 2 * Math.PI;
    return [Math.cos(el) * Math.cos(az), Math.sin(el), Math.cos(el) * Math.sin(az), Math.cos(el) * (Math.PI / h) * ((2 * Math.PI) / w)];
  };
for (let py = 0; py < h; py++)
  for (let px = 0; px < w; px++) {
    const [x, y, z, area] = way(px, py),
      c = at(px, py);
    base(x, y, z).forEach((b, i) => c.forEach((v, k) => (sum[i][k] += v * b * K[i] * area)));
  }
const out = sum.map((c, i) => c.map(v => +(v * K[i] * A[i]).toFixed(4)));
console.log(JSON.stringify(out));
// how good nine colours are: against the exact sum for a few directions
for (const n of [
  [0, 1, 0],
  [0, -1, 0],
  [0.8, 0, 0.6],
  [-0.8, 0, -0.6],
  [0.6, 0, -0.8],
]) {
  const e = [0, 0, 0];
  for (let py = 0; py < h; py++)
    for (let px = 0; px < w; px++) {
      const [x, y, z, area] = way(px, py),
        d = x * n[0] + y * n[1] + z * n[2];
      if (d > 0) at(px, py).forEach((v, k) => (e[k] += v * d * area));
    }
  const s = [0, 1, 2].map(k => base(...n).reduce((q, b, i) => q + b * out[i][k], 0));
  console.log(n.join(' '), 'exact', e.map(v => v.toFixed(2)).join(' '), 'nine', s.map(v => v.toFixed(2)).join(' '));
}
