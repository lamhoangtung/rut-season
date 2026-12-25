// node meshdraw.mjs <mesh folder> <out.png|jpg> <w> <h> <cols> '<js or file: body with L>': the sculpt with its textures, posed by hand, without a browser.
// Same calls as meshlab.mjs: L.pose({ jaw: L.jaw(20), mcarL: [90, 0, 0] }); L.shot(to, from, { fov, t, light, clay, lod })
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { execFileSync } from 'child_process';
import * as THREE from 'three';
const [, , D, out, w, h, cols, src] = process.argv,
  W = +w,
  H = +h,
  SS = 2;
const M = await import(pathToFileURL(path.resolve(D, process.env.FILE || 'elk-mesh.js')).href),
  { META } = M,
  buf = Buffer.from(M.DATA, 'base64'),
  ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length),
  J = META.joints,
  ix = Object.fromEntries(J.map((j, i) => [j[0], i]));
const FF = process.env.FFMPEG || 'ffmpeg',
  tex = n => {
    for (const f of [path.join(D, n + '.jpg'), path.join(import.meta.dirname, '../game/assets', n + '.jpg')])
      if (fs.existsSync(f)) {
        const s = fs.readFileSync(f);
        let i = 2;
        while (!(s[i] === 0xff && s[i + 1] >= 0xc0 && s[i + 1] <= 0xc2)) i += 2 + s.readUInt16BE(i + 2);
        const hh = s.readUInt16BE(i + 5),
          ww = s.readUInt16BE(i + 7);
        return { w: ww, h: hh, d: execFileSync(FF, ['-v', 'error', '-i', f, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1e9 }) };
      }
  };
const T = { body: [tex('elk_color'), tex('elk_normal')], antlers: [tex('elk2_color'), tex('elk2_normal')] };
T.ears = T.antlers;
const lin = new Float32Array(256).map((_, i) => ((i / 255 + (i > 10 ? 0.055 : 0)) / (i > 10 ? 1.055 : 12.92)) ** (i > 10 ? 2.4 : 1));
const parts = META.parts.map(p => {
  const q = new Uint16Array(ab, p.p, p.n * 3),
    v = new Float32Array(p.n * 3);
  for (let i = 0; i < p.n * 3; i++) v[i] = META.lo[i % 3] + (q[i] / 65535) * (META.hi[i % 3] - META.lo[i % 3]);
  return {
    name: p.name,
    n: p.n,
    v,
    nr: new Int8Array(ab, p.nr, p.n * 4),
    uv: new Uint16Array(ab, p.uv, p.n * 2),
    c: new Uint8Array(ab, p.c, p.n * 4),
    k: new Uint8Array(ab, p.k, p.n * 4),
    w: new Uint8Array(ab, p.w, p.n * 4),
    lists: [new Uint16Array(ab, p.i, p.t * 3), ...(p.lod || []).map(l => new Uint16Array(ab, l.i, l.t * 3))],
  };
});
const Q = (x, y, z) => new THREE.Quaternion().setFromEuler(new THREE.Euler((x * Math.PI) / 180, (y * Math.PI) / 180, (z * Math.PI) / 180, 'YXZ')),
  film = x => {
    x *= 1.2;
    const a = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return 255 * Math.min(1, Math.max(0, a)) ** (1 / 2.2);
  };
let mats;
const tiles = [];
const L = {
  META,
  ix,
  make() {},
  jaw: d => [d * 1.12 - 3.2 - (META.jawOpen * 180) / Math.PI, 0, 0],
  pose(p = {}) {
    const G = [],
      q = J.map(j => (j[0] in p ? Q(...p[j[0]]) : new THREE.Quaternion()));
    for (const [i, j, k] of META.half || []) if (!(J[i][0] in p)) q[i].slerp(q[j], k);
    mats = J.map((j, i) => {
      const o = new THREE.Vector3(j[2], j[3], j[4]),
        r = j[1] < 0 ? o.clone() : o.clone().sub(new THREE.Vector3(...J[j[1]].slice(2)));
      if (p[j[0]]?.[3] !== undefined) r.add(new THREE.Vector3(...p[j[0]].slice(3)));
      const m = new THREE.Matrix4().compose(r, q[i], new THREE.Vector3(1, 1, 1));
      G[i] = j[1] < 0 ? m : G[j[1]].clone().multiply(m);
      return G[i].clone().multiply(new THREE.Matrix4().makeTranslation(-o.x, -o.y, -o.z)).elements;
    });
  },
  at: n => {
    const e = mats[ix[n]],
      j = J[ix[n]];
    return [0, 1, 2].map(a => e[a] * j[2] + e[a + 4] * j[3] + e[a + 8] * j[4] + e[a + 12]);
  },
  shot(to, from, { fov = 24, t = '', light = [5, 3, 2.4], clay = false, lod = +(process.env.LOD || 0), only, wire = false } = {}) {
    const w = W * SS,
      h = H * SS,
      C = new Float32Array(w * h * 3),
      Z = new Float32Array(w * h).fill(1e9),
      V = (...a) => new THREE.Vector3(...a),
      at = V(...to),
      eye = V(...from).add(at),
      f = at.clone().sub(eye).normalize(),
      r = f
        .clone()
        .cross(V(0, 1, 0))
        .normalize(),
      u = r.clone().cross(f),
      k = h / 2 / Math.tan((fov * Math.PI) / 360),
      S = V(...light).normalize();
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 3,
          a = (x - w / 2) / k,
          b = (h / 2 - y) / k,
          dy = f.y + r.y * a + u.y * b;
        let c = [0.32, 0.38, 0.4];
        if (dy < -1e-3) {
          const q = -eye.y / dy;
          if (q < 40) c = [0.22, 0.18, 0.11];
        }
        C[i] = c[0];
        C[i + 1] = c[1];
        C[i + 2] = c[2];
      }
    for (const p of parts) {
      if (only && !only.includes(p.name)) continue;
      const n = p.n,
        P = new Float32Array(n * 3),
        N = new Float32Array(n * 3),
        sx = new Float32Array(n * 3),
        tx = clay ? null : T[p.name],
        I = p.lists[Math.min(lod, p.lists.length - 1)];
      for (let i = 0; i < n; i++) {
        const x = p.v[i * 3],
          y = p.v[i * 3 + 1],
          z = p.v[i * 3 + 2],
          a = p.nr[i * 4] / 127,
          b = p.nr[i * 4 + 1] / 127,
          c = p.nr[i * 4 + 2] / 127;
        for (let j = 0; j < 4; j++) {
          const g = p.w[i * 4 + j] / 255;
          if (!g) continue;
          const m = mats[p.k[i * 4 + j]];
          for (let e = 0; e < 3; e++) {
            P[i * 3 + e] += g * (m[e] * x + m[e + 4] * y + m[e + 8] * z + m[e + 12]);
            N[i * 3 + e] += g * (m[e] * a + m[e + 4] * b + m[e + 8] * c);
          }
        }
        const X = P[i * 3] - eye.x,
          Y = P[i * 3 + 1] - eye.y,
          G = P[i * 3 + 2] - eye.z,
          d = X * f.x + Y * f.y + G * f.z;
        sx[i * 3] = w / 2 + ((X * r.x + Y * r.y + G * r.z) / d) * k;
        sx[i * 3 + 1] = h / 2 - ((X * u.x + Y * u.y + G * u.z) / d) * k;
        sx[i * 3 + 2] = d;
      }
      const two = !/body|antlers/.test(p.name);
      for (let q = 0; q < I.length; q += 3) {
        const a = I[q],
          b = I[q + 1],
          c = I[q + 2],
          x0 = sx[a * 3],
          y0 = sx[a * 3 + 1],
          z0 = sx[a * 3 + 2],
          x1 = sx[b * 3],
          y1 = sx[b * 3 + 1],
          z1 = sx[b * 3 + 2],
          x2 = sx[c * 3],
          y2 = sx[c * 3 + 1],
          z2 = sx[c * 3 + 2];
        if (z0 < 0.05 || z1 < 0.05 || z2 < 0.05) continue;
        const A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
        if (!A || (!two && A > 0)) continue;
        const xa = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)),
          xb = Math.min(w - 1, Math.floor(Math.max(x0, x1, x2) - 0.5)),
          ya = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)),
          yb = Math.min(h - 1, Math.floor(Math.max(y0, y1, y2) - 0.5));
        if (xa > xb || ya > yb) continue;
        let tg, bt;
        if (tx) {
          const U = i => [p.uv[i * 2] / 65535, p.uv[i * 2 + 1] / 65535],
            [u0, v0] = U(a),
            [u1, v1] = U(b),
            [u2, v2] = U(c),
            e1 = [u1 - u0, v1 - v0],
            e2 = [u2 - u0, v2 - v0],
            dt = e1[0] * e2[1] - e1[1] * e2[0] || 1e-12,
            E = e => [P[b * 3 + e] - P[a * 3 + e], P[c * 3 + e] - P[a * 3 + e]];
          tg = [0, 1, 2].map(e => {
            const [m, l] = E(e);
            return (m * e2[1] - l * e1[1]) / dt;
          });
          bt = [0, 1, 2].map(e => {
            const [m, l] = E(e);
            return (l * e1[0] - m * e2[0]) / dt;
          });
        }
        for (let y = ya; y <= yb; y++)
          for (let x = xa; x <= xb; x++) {
            const X = x + 0.5,
              Y = y + 0.5;
            let g0 = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) / A,
              g1 = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) / A,
              g2 = 1 - g0 - g1;
            if (g0 < 0 || g1 < 0 || g2 < 0) continue;
            const iz = g0 / z0 + g1 / z1 + g2 / z2,
              z = 1 / iz,
              i = y * w + x;
            if (z >= Z[i]) continue;
            Z[i] = z;
            g0 *= z / z0;
            g1 *= z / z1;
            g2 *= z / z2;
            let nx = g0 * N[a * 3] + g1 * N[b * 3] + g2 * N[c * 3],
              ny = g0 * N[a * 3 + 1] + g1 * N[b * 3 + 1] + g2 * N[c * 3 + 1],
              nz = g0 * N[a * 3 + 2] + g1 * N[b * 3 + 2] + g2 * N[c * 3 + 2],
              l = Math.hypot(nx, ny, nz) || 1;
            nx /= l;
            ny /= l;
            nz /= l;
            let R,
              Gg,
              B,
              gl = 0.15 * 0 + (g0 * p.c[a * 4 + 3] + g1 * p.c[b * 4 + 3] + g2 * p.c[c * 4 + 3]) / 255;
            if (tx) {
              const uu = (g0 * p.uv[a * 2] + g1 * p.uv[b * 2] + g2 * p.uv[c * 2]) / 65535,
                vv = 1 - (g0 * p.uv[a * 2 + 1] + g1 * p.uv[b * 2 + 1] + g2 * p.uv[c * 2 + 1]) / 65535,
                [cm, nm] = tx,
                s = t => (Math.min(t.h - 1, (vv * t.h) | 0) * t.w + Math.min(t.w - 1, (uu * t.w) | 0)) * 3,
                j = s(cm),
                o = s(nm);
              R = lin[cm.d[j]] * 0.72;
              Gg = lin[cm.d[j + 1]] * 0.72;
              B = lin[cm.d[j + 2]] * 0.72;
              const mx = (nm.d[o] / 127.5 - 1) * 0.9,
                my = (nm.d[o + 1] / 127.5 - 1) * 0.9,
                mz = Math.sqrt(Math.max(0.05, 1 - mx * mx - my * my));
              const dp = tg[0] * nx + tg[1] * ny + tg[2] * nz,
                t0 = tg[0] - nx * dp,
                t1 = tg[1] - ny * dp,
                t2 = tg[2] - nz * dp,
                tl = Math.hypot(t0, t1, t2) || 1;
              let b0 = ny * t2 - nz * t1,
                b1 = nz * t0 - nx * t2,
                b2 = nx * t1 - ny * t0;
              const bl = (Math.hypot(b0, b1, b2) || 1) * Math.sign(b0 * bt[0] + b1 * bt[1] + b2 * bt[2] || 1);
              nx = nx * mz + (t0 / tl) * mx + (b0 / bl) * my;
              ny = ny * mz + (t1 / tl) * mx + (b1 / bl) * my;
              nz = nz * mz + (t2 / tl) * mx + (b2 / bl) * my;
              l = Math.hypot(nx, ny, nz);
              nx /= l;
              ny /= l;
              nz /= l;
            } else if (clay) {
              R = Gg = B = 0.42;
              gl = 0;
            } else {
              R = lin[Math.round(g0 * p.c[a * 4] + g1 * p.c[b * 4] + g2 * p.c[c * 4])];
              Gg = lin[Math.round(g0 * p.c[a * 4 + 1] + g1 * p.c[b * 4 + 1] + g2 * p.c[c * 4 + 1])];
              B = lin[Math.round(g0 * p.c[a * 4 + 2] + g1 * p.c[b * 4 + 2] + g2 * p.c[c * 4 + 2])];
            }
            let vx = eye.x - (g0 * P[a * 3] + g1 * P[b * 3] + g2 * P[c * 3]),
              vy = eye.y - (g0 * P[a * 3 + 1] + g1 * P[b * 3 + 1] + g2 * P[c * 3 + 1]),
              vz = eye.z - (g0 * P[a * 3 + 2] + g1 * P[b * 3 + 2] + g2 * P[c * 3 + 2]);
            l = Math.hypot(vx, vy, vz);
            vx /= l;
            vy /= l;
            vz /= l;
            if (two && nx * vx + ny * vy + nz * vz < 0) {
              nx = -nx;
              ny = -ny;
              nz = -nz;
            }
            const d = Math.max(0, nx * S.x + ny * S.y + nz * S.z),
              hm = 0.5 + 0.5 * ny;
            let hx = S.x + vx,
              hy = S.y + vy,
              hz = S.z + vz;
            l = Math.hypot(hx, hy, hz);
            const nh = Math.max(0, (nx * hx + ny * hy + nz * hz) / l),
              ex = p.name === 'body' ? 12 + 60 * gl : 40,
              sp = d > 0 ? (0.035 + (p.name === 'body' ? 0.12 * gl : 0.08 * gl)) * (ex / 12) ** 0.7 * nh ** ex * d : 0,
              fr = 0.04 * (1 - Math.max(0, nx * vx + ny * vy + nz * vz)) ** 4;
            const amb = [0.42 + 0.1 * (1 - hm) + 0.1 * hm, 0.4 + 0.14 * hm, 0.3 + 0.3 * hm];
            let col = [
              R * (amb[0] * (0.55 + 0.45 * hm) + 2.3 * d) + sp + fr,
              Gg * (amb[1] * (0.55 + 0.45 * hm) + 2.05 * d) + sp * 0.9 + fr,
              B * (amb[2] * (0.55 + 0.45 * hm) + 1.7 * d) + sp * 0.75 + fr,
            ];
            if (wire && Math.min(g0, g1, g2) < 0.035) col = [0.02, 0.02, 0.02];
            C[i * 3] = col[0];
            C[i * 3 + 1] = col[1];
            C[i * 3 + 2] = col[2];
          }
      }
    }
    const o = Buffer.alloc(W * H * 3);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        for (let e = 0; e < 3; e++) {
          let s = 0;
          for (let a = 0; a < SS; a++) for (let b = 0; b < SS; b++) s += film(C[((y * SS + a) * w + x * SS + b) * 3 + e]);
          o[(y * W + x) * 3 + e] = s / SS / SS;
        }
    tiles.push([o, t]);
  },
};
await new (Object.getPrototypeOf(async function () {}).constructor)('L', fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : src)(L);
const rows = Math.ceil(tiles.length / cols),
  B = Buffer.alloc(W * cols * H * rows * 3);
tiles.forEach(([o], i) => {
  for (let y = 0; y < H; y++) o.copy(B, ((Math.floor(i / cols) * H + y) * W * cols + (i % cols) * W) * 3, y * W * 3, (y + 1) * W * 3);
});
execFileSync(FF, ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W * cols}x${H * rows}`, '-i', '-', '-q:v', '2', out], {
  input: B,
  maxBuffer: 1e9,
});
console.log(tiles.map(([, t], i) => i + ':' + t).join(' '));
