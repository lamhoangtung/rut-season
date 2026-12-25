// node --no-warnings --import ./three-hook.mjs eyes.mjs <out.png> [degrees where the white begins]: the left eye, looking ahead of itself and
// turned as far as it goes. Prints how far from the middle of the pupil the open lids show the ball, and whether the ball leaves its socket.
import { rig, run, seed, META, Skin, mesh } from './rig.mjs';
import { Sheet } from './draw.mjs';
const [, , out, from = 64] = process.argv,
  W = 420,
  H = 320,
  AX = [0.86, -0.04, 0.5],
  raw = Buffer.from(mesh.DATA, 'base64'),
  cut = (a, n) => raw.buffer.slice(raw.byteOffset + a, raw.byteOffset + a + n),
  sub = (a, b) => a.map((v, i) => v - b[i]),
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  nz = a => a.map(v => v / (Math.hypot(...a) || 1)),
  ss = (a, b, x) => ((x = Math.min(1, Math.max(0, (x - a) / (b - a)))), x * x * (3 - 2 * x));
seed(3);
const r = rig(),
  E = META.joints.findIndex(j => j[0] === 'eyeL');
if (E < 0) throw Error('no eye joints in this mesh');
run(r, 2, { dir: null, speed: 0 });
const J = META.joints[E].slice(2),
  ax = nz(AX),
  rt = nz(cr([0, 1, 0], ax)),
  hi = cr(ax, rt);
const names = ['body', 'lids', 'eyes'],
  parts = names.map(name => {
    const p = META.parts.find(q => q.name === name);
    return { name, s: new Skin(name, 1), c: new Uint8Array(cut(p.c, p.n * 4)), t: new Uint16Array(cut(p.i, p.t * 6)) };
  });
const ball = parts[2].s.v;
let far = 0,
  near = 9;
for (let i = 0; i < ball.length; i += 3)
  if (ball[i] > 0) {
    const d = Math.hypot(ball[i] - J[0], ball[i + 1] - J[1], ball[i + 2] - J[2]);
    far = Math.max(far, d);
    near = Math.min(near, d);
  }
console.log(
  `ball: ${(near * 1000).toFixed(2)} to ${(far * 1000).toFixed(2)} mm from its joint, so turning it moves its surface by ${((far - near) * 1000).toFixed(2)} mm`,
);
const sheet = new Sheet(5, W, H),
  poses = [
    ['at rest', 0, 0],
    ['ahead 20', 20, 0],
    ['back 20', -20, 0],
    ['up 12', 0, 12],
    ['down 12', 0, -12],
  ];
const views = [
  ['side', 1.05, 0.0],
  ['ahead', 0.55, 0.05],
  ['behind', 1.75, 0.05],
];
for (const [vn, vy, up] of views)
  for (const [pn, yaw, pitch] of poses) {
    // ahead about the axis through the top of the skull, up about the one along the face
    const posed = Object.create(r);
    posed.apply = b => {
      r.apply(b);
      const a = (-yaw * Math.PI) / 360,
        p = (pitch * Math.PI) / 360,
        q = b[E].quaternion;
      q.set(0, Math.sin(a), 0, Math.cos(a));
      const q2 = q.clone().set(-rt[0] * Math.sin(p), -rt[1] * Math.sin(p), -rt[2] * Math.sin(p), Math.cos(p));
      q.multiply(q2);
    };
    const at = (s => [s.P[E].x, s.P[E].y, s.P[E].z])((parts[2].s.world(posed), parts[2].s));
    sheet.shot([], { at, dist: 0.3, yaw: r.yaw + vy, up, fov: 14, label: pn + ' ' + vn, ground: null });
    const C = sheet.tiles.at(-1),
      Z = new Float32Array(W * H).fill(1e9),
      eye = [at[0] + Math.sin(r.yaw + vy) * 0.3, at[1] + up, at[2] + Math.cos(r.yaw + vy) * 0.3],
      f = nz(sub(at, eye)),
      R = nz(cr(f, [0, 1, 0])),
      U = cr(R, f),
      k = H / 2 / Math.tan((14 * Math.PI) / 360),
      deg = new Float32Array(W * H).fill(-1);
    for (const p of parts) {
      const o = p.s.world(posed),
        v = p.s.v,
        q = new Float32Array(o.length);
      for (let i = 0; i < o.length; i += 3) {
        const d = [o[i] - eye[0], o[i + 1] - eye[1], o[i + 2] - eye[2]],
          D = dot(d, f);
        q.set([W / 2 + (dot(d, R) / D) * k, H / 2 - (dot(d, U) / D) * k, D], i);
      }
      for (let t = 0; t < p.t.length; t += 3) {
        const [a, b, c] = [p.t[t] * 3, p.t[t + 1] * 3, p.t[t + 2] * 3],
          A = (q[b] - q[a]) * (q[c + 1] - q[a + 1]) - (q[c] - q[a]) * (q[b + 1] - q[a + 1]);
        if (Math.min(q[a + 2], q[b + 2], q[c + 2]) < 0.05 || (A >= 0 && p.name === 'body') || Math.abs(A) < 1e-6) continue;
        const n = nz(cr(sub([o[b], o[b + 1], o[b + 2]], [o[a], o[a + 1], o[a + 2]]), sub([o[c], o[c + 1], o[c + 2]], [o[a], o[a + 1], o[a + 2]]))),
          l = 0.5 + 0.6 * Math.abs(dot(n, f));
        const x0 = Math.max(0, Math.floor(Math.min(q[a], q[b], q[c]))),
          x1 = Math.min(W - 1, Math.ceil(Math.max(q[a], q[b], q[c]))),
          y0 = Math.max(0, Math.floor(Math.min(q[a + 1], q[b + 1], q[c + 1]))),
          y1 = Math.min(H - 1, Math.ceil(Math.max(q[a + 1], q[b + 1], q[c + 1])));
        for (let y = y0; y <= y1; y++)
          for (let x = x0; x <= x1; x++) {
            const X = x + 0.5,
              Y = y + 0.5,
              w0 = ((q[b] - X) * (q[c + 1] - Y) - (q[c] - X) * (q[b + 1] - Y)) / A,
              w1 = ((q[c] - X) * (q[a + 1] - Y) - (q[a] - X) * (q[c + 1] - Y)) / A,
              w2 = 1 - w0 - w1,
              i = y * W + x;
            if (w0 < 0 || w1 < 0 || w2 < 0) continue;
            const z = w0 * q[a + 2] + w1 * q[b + 2] + w2 * q[c + 2];
            if (z >= Z[i]) continue;
            Z[i] = z;
            deg[i] = -1;
            let col = [0, 1, 2].map(e => w0 * p.c[(a / 3) * 4 + e] + w1 * p.c[(b / 3) * 4 + e] + w2 * p.c[(c / 3) * 4 + e]);
            if (p.name === 'body') col = [104, 82, 68];
            if (p.name === 'eyes') {
              const g = nz([0, 1, 2].map(e => w0 * v[a + e] + w1 * v[b + e] + w2 * v[c + e] - J[e])),
                e1 = dot(g, rt),
                e2 = dot(g, hi),
                m = Math.hypot(e1, e2),
                angle = (Math.acos(Math.min(1, dot(g, ax))) * 180) / Math.PI,
                bar = Math.hypot(Math.max(Math.abs(e1) - 0.3, 0), Math.max(Math.abs(e2) - 0.055, 0)) - 0.115,
                mix = (p, q, t) => p.map((s, j) => s + (q[j] - s) * t);
              deg[i] = angle;
              col = mix([58, 34, 22], [84, 52, 34], ss(0.75, 0.3, m));
              col = mix(col, [42, 32, 27], ss(0.74, 0.8, m) * +(angle < 90) + +(angle >= 90));
              col = mix(col, [178, 160, 148], ss(+from, +from + 5, angle));
              col = mix(col, [6, 6, 9], ss(0.03, -0.015, bar) * +(angle < 90));
            }
            for (let e = 0; e < 3; e++) C[i * 3 + e] = Math.min(255, col[e] * l);
          }
      }
    }
    const seen = deg.filter(d => d >= 0).sort();
    const q = s => (seen.length ? seen[Math.floor(s * (seen.length - 1))].toFixed(0) : '-');
    console.log(
      `${vn.padEnd(7)}${pn.padEnd(10)} opening ${String(seen.length).padStart(5)} px, farthest from the pupil: half ${q(0.5)}°, 95 % ${q(0.95)}°, all ${q(1)}°; white ${((100 * seen.filter(d => d > +from + 2.5).length) / (seen.length || 1)).toFixed(1)} %`,
    );
  }
sheet.save(out);
