// Small maths shared by everything that moves.
import { Vector3 as V3, Quaternion as Q4 } from 'three';

export const D = Math.PI / 180,
  TAU = Math.PI * 2;
export const AX = new V3(1, 0, 0),
  AY = new V3(0, 1, 0),
  AZ = new V3(0, 0, 1);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const ss = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const frac = x => x - Math.floor(x);
export const wrap = a => a - TAU * Math.round(a / TAU);

// every spring keeps its speed beside it, under the same name with _v. The names are looked up, not put together anew each time
const speeds = new Map();
function speed(k) {
  let v = speeds.get(k);
  if (v === undefined) speeds.set(k, (v = k + '_v'));
  return v;
}
// exact critically damped spring: the same motion at 30 or 120 fps
export function spring(o, k, target, w, dt) {
  const v = speed(k),
    x = o[k] - target,
    e = Math.exp(-w * dt),
    u = o[v] || 0,
    t = (u + w * x) * dt;
  o[v] = (u - w * t) * e;
  return (o[k] = target + (x + t) * e);
}
// underdamped version for things that wobble (mane, belly, tail, antler weight)
export function wobble(o, k, target, w, z, dt) {
  const v = speed(k);
  let n = Math.max(1, Math.ceil((dt * w) / 0.25)),
    x = o[k] ?? 0,
    u = o[v] ?? 0;
  const h = dt / n;
  while (n--) {
    u += (-w * w * (x - target) - 2 * z * w * u) * h;
    x += u * h;
  }
  o[v] = u;
  return (o[k] = x);
}
// piecewise linear table, and a smooth keyframe track
export const tab = (xs, ys, x) => {
  let i = 1;
  while (i < xs.length - 1 && x > xs[i]) i++;
  return lerp(ys[i - 1], ys[i], clamp((x - xs[i - 1]) / (xs[i] - xs[i - 1]), 0, 1));
};
export function track(keys) {
  const n = keys.length,
    x = keys.map(k => k[0]),
    y = keys.map(k => k[1]),
    d = [],
    m = Array(n).fill(0);
  for (let i = 0; i < n - 1; i++) d[i] = (y[i + 1] - y[i]) / (x[i + 1] - x[i]);
  for (let i = 1; i < n - 1; i++)
    if (d[i - 1] * d[i] > 0) {
      const h0 = x[i] - x[i - 1],
        h1 = x[i + 1] - x[i],
        a = 2 * h1 + h0,
        b = h1 + 2 * h0;
      m[i] = (a + b) / (a / d[i - 1] + b / d[i]);
    }
  return t => {
    if (t <= x[0]) return y[0];
    if (t >= x[n - 1]) return y[n - 1];
    let i = 0;
    while (t > x[i + 1]) i++;
    const h = x[i + 1] - x[i],
      u = (t - x[i]) / h,
      u2 = u * u,
      u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * y[i] + (u3 - 2 * u2 + u) * h * m[i] + (3 * u2 - 2 * u3) * y[i + 1] + (u3 - u2) * h * m[i + 1];
  };
}

// yaw * pitch * roll; rx, ry in radians, rz in degrees
const qe = new Q4(),
  qe2 = new Q4();
export function eu(rx, ry, rz) {
  return qe
    .setFromAxisAngle(AY, ry)
    .multiply(qe2.setFromAxisAngle(AX, rx))
    .multiply(qe2.setFromAxisAngle(AZ, rz * D));
}
