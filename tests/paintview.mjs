// node --no-warnings --import ./three-hook.mjs paintview.mjs <folder with elk-mesh.js and elk_color.jpg> <out.png>: the painted coat on the
// standing bull, close, without a browser: face, nose, hooves, legs, flank. BASE must point at a copy of the game that has that mesh.
import path from 'path';
import { execFileSync } from 'child_process';
import { rig, run, seed, META, Skin, mesh } from './rig.mjs';
import { Sheet } from './draw.mjs';
const [, , dir, out] = process.argv,
  S = +(process.env.TEX || 2048),
  W = 560,
  H = 440;
const read = f =>
  execFileSync(
    process.env.FFMPEG || 'ffmpeg',
    ['-v', 'error', '-i', path.join(dir, f), '-vf', `scale=${S}:${S}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    {
      maxBuffer: 3e8,
    },
  );
const raw = Buffer.from(mesh.DATA, 'base64'),
  cut = (a, n) => raw.buffer.slice(raw.byteOffset + a, raw.byteOffset + a + n);
seed(3);
const r = rig();
run(r, 2, { dir: null, speed: 0 });
const parts = ['body', 'mouth', 'lids', 'eyes', 'ears'].map(name => {
  const p = META.parts.find(q => q.name === name);
  return {
    name,
    o: Float32Array.from(new Skin(name, 1).world(r)),
    uv: new Uint16Array(cut(p.uv, p.n * 4)),
    c: new Uint8Array(cut(p.c, p.n * 4)),
    t: new Uint16Array(cut(p.i, p.t * 6)),
    map: name === 'body' ? read('elk_color.jpg') : name === 'ears' ? read('elk2_color.jpg') : null,
  };
});
const at = (n, x = 0, y = 0, z = 0) => {
  const p = r.P[r.ix[n]];
  return [p.x + x, p.y + y, p.z + z];
};
const s = new Sheet(4, W, H);
const view = (label, look, dist, yaw, up, fov) => {
  s.shot([], { at: look, dist, yaw, up, fov, label, ground: null });
  const C = s.tiles.at(-1),
    Z = new Float32Array(W * H).fill(1e9),
    sub = (a, b) => a.map((v, i) => v - b[i]),
    dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
    cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
    nz = a => a.map(v => v / (Math.hypot(...a) || 1)),
    eye = [look[0] + Math.sin(yaw) * dist, look[1] + up, look[2] + Math.cos(yaw) * dist],
    f = nz(sub(look, eye)),
    R = nz(cr(f, [0, 1, 0])),
    U = cr(R, f),
    k = H / 2 / Math.tan((fov * Math.PI) / 360),
    sun = nz([0, 1, 2].map(i => 0.5 * R[i] + 0.8 * U[i] - 0.6 * f[i]));
  for (const p of parts) {
    const n = p.o.length / 3,
      q = new Float32Array(n * 3),
      nn = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const d = [p.o[i * 3] - eye[0], p.o[i * 3 + 1] - eye[1], p.o[i * 3 + 2] - eye[2]],
        D = dot(d, f);
      q.set([W / 2 + (dot(d, R) / D) * k, H / 2 - (dot(d, U) / D) * k, D], i * 3);
    }
    const V = i => [p.o[i * 3], p.o[i * 3 + 1], p.o[i * 3 + 2]];
    for (let t = 0; t < p.t.length; t += 3) {
      const v = [p.t[t], p.t[t + 1], p.t[t + 2]],
        c = cr(sub(V(v[1]), V(v[0])), sub(V(v[2]), V(v[0])));
      for (const i of v) for (let e = 0; e < 3; e++) nn[i * 3 + e] += c[e];
    }
    const lit = i => {
      const m = nz([nn[i * 3], nn[i * 3 + 1], nn[i * 3 + 2]]);
      return 0.45 + 0.75 * Math.max(0, dot(m, sun));
    };
    for (let t = 0; t < p.t.length; t += 3) {
      const [a, b, c] = [p.t[t], p.t[t + 1], p.t[t + 2]],
        [x0, y0, z0, x1, y1, z1, x2, y2, z2] = [...q.subarray(a * 3, a * 3 + 3), ...q.subarray(b * 3, b * 3 + 3), ...q.subarray(c * 3, c * 3 + 3)],
        A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      if (Math.min(z0, z1, z2) < 0.05 || (A >= 0 && p.name === 'body') || Math.abs(A) < 1e-6) continue;
      const xa = Math.max(0, Math.floor(Math.min(x0, x1, x2))),
        xb = Math.min(W - 1, Math.ceil(Math.max(x0, x1, x2))),
        ya = Math.max(0, Math.floor(Math.min(y0, y1, y2))),
        yb = Math.min(H - 1, Math.ceil(Math.max(y0, y1, y2)));
      if (xa > xb || ya > yb) continue;
      const l = [lit(a), lit(b), lit(c)];
      for (let y = ya; y <= yb; y++)
        for (let x = xa; x <= xb; x++) {
          const X = x + 0.5,
            Y = y + 0.5,
            w0 = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) / A,
            w1 = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) / A,
            w2 = 1 - w0 - w1;
          if (w0 < 0 || w1 < 0 || w2 < 0) continue;
          const z = 1 / (w0 / z0 + w1 / z1 + w2 / z2),
            i = y * W + x;
          if (z >= Z[i]) continue;
          Z[i] = z;
          const [e0, e1, e2] = [(w0 / z0) * z, (w1 / z1) * z, (w2 / z2) * z],
            g = Math.min(1.25, w0 * l[0] + w1 * l[1] + w2 * l[2]);
          if (p.map) {
            const u = (e0 * p.uv[a * 2] + e1 * p.uv[b * 2] + e2 * p.uv[c * 2]) / 65535,
              v = (e0 * p.uv[a * 2 + 1] + e1 * p.uv[b * 2 + 1] + e2 * p.uv[c * 2 + 1]) / 65535,
              m = (Math.min(S - 1, ((1 - v) * S) | 0) * S + Math.min(S - 1, (u * S) | 0)) * 3;
            for (let e = 0; e < 3; e++) C[i * 3 + e] = Math.min(255, p.map[m + e] * g);
          } else for (let e = 0; e < 3; e++) C[i * 3 + e] = Math.min(255, (e0 * p.c[a * 4 + e] + e1 * p.c[b * 4 + e] + e2 * p.c[c * 4 + e]) * g);
        }
    }
  }
};
const D = r.yaw;
view('face', at('head', 0, -0.1, 0.17), 1.5, D + 1.3, 0.05, 24);
view('eye', at('lidL'), 0.7, D + 1.3, 0.02, 26);
view('nose', at('nosL', 0, -0.03, 0), 0.7, D + 0.7, 0.02, 26);
view('front', at('head', 0, -0.12, 0.2), 1.6, D + 0.05, 0.05, 22);
view('fore legs', at('kneeL', 0, -0.05, 0), 2.2, D + 1.2, 0.1, 28);
view('hind legs', at('hockL', 0, 0.02, 0), 2.2, D + 1.2, 0.1, 28);
view('fore hoof', at('fhoofL', 0, 0.06, 0), 0.8, D + 1.1, 0.15, 26);
view('whole', at('belly', 0, -0.1, 0.1), 5.5, D + 1.35, 0.2, 28);
s.save(out);
