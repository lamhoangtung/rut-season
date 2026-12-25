// Draws deer and bison in plain Node, with their pictures on them if asked: a quick look at shape, coat and pose without a browser.
//   import { load, Album } from './graze-draw.mjs';
//   const deer = await load(file, 'doe', { pictures: folder + '/deer' });      // without pictures: vertex colours
//   const a = new Album(4, 420, 320); a.shot([{ who: deer, rig, scale: .66, at: [0, 0, 0] }], { look: [0, 1, 0], dist: 5, yaw: 1.57 }); a.save('out.png');
// Without a rig the animal stands as it was sculpted.
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import { Skin } from './rig.mjs';

export function picture(file) {
  const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {
    encoding: 'utf8',
  })
    .trim()
    .split(',')
    .map(Number);
  return { w, h, d: execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }) };
}
export async function load(file, kind, { pictures = null, parts = null } = {}) {
  const M = await import(pathToFileURL(path.resolve(file)).href + '?' + kind),
    META = M.META[kind] || M.META,
    raw = M.PACKED ? zlib.inflateSync(Buffer.from(M.DATA, 'base64')) : Buffer.from(M.DATA, 'base64'),
    ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
    pic =
      pictures && ['_color', '2_color'].map(x => ['.jpg', '.webp'].map(e => pictures + x + e).find(f => fs.existsSync(f))).map(f => (f ? picture(f) : null));
  return {
    META,
    parts: META.parts
      .filter(p => (parts ? parts.includes(p.name) : true))
      .map(p => ({
        name: p.name,
        skin: new Skin(p.name, 1, { META, DATA: raw.toString('base64') }),
        uv: new Uint16Array(ab, p.uv, p.n * 2),
        c: new Uint8Array(ab, p.c, p.n * 4),
        pic: pic && (p.name === 'body' ? pic[0] : /ears|antlers/.test(p.name) ? pic[1] : null),
        lod: [null, ...(p.lod || [])].map(l => l && new Uint16Array(ab, l.i, l.t * 3)),
      })),
  };
}
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit = a => a.map(x => x / (Math.hypot(...a) || 1));
export class Album {
  constructor(cols, w, h) {
    Object.assign(this, { cols, w, h, tiles: [] });
  }
  // who: from load(); level: detail level; clay: grey instead of colour
  shot(list, { look = [0, 0.9, 0], dist = 6, yaw = 1.57, up = 0.3, fov = 30, sun = null, clay = false, ground = () => 0, level = 0, gain = 1.35 } = {}) {
    const { w, h } = this,
      C = new Uint8Array(w * h * 3),
      Z = new Float32Array(w * h).fill(1e9),
      eye = [look[0] + Math.sin(yaw) * dist, look[1] + up, look[2] + Math.cos(yaw) * dist],
      f = unit(sub(look, eye)),
      r = unit(cross(f, [0, 1, 0])),
      u = cross(r, f),
      k = h / 2 / Math.tan((fov * Math.PI) / 360),
      L = unit(sun || [0.45 * r[0] + 0.75 * u[0] - 0.5 * f[0], 0.45 * r[1] + 0.75 * u[1] - 0.5 * f[1], 0.45 * r[2] + 0.75 * u[2] - 0.5 * f[2]]);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const i = y * w + x,
          a = (x - w / 2) / k,
          b = (h / 2 - y) / k,
          d = [0, 1, 2].map(e => f[e] + r[e] * a + u[e] * b);
        let c = [168, 180, 188];
        if (ground && d[1] < -1e-3) {
          let t = (ground(look[0], look[2]) - eye[1]) / d[1];
          for (let q = 0; q < 3; q++) t = (ground(eye[0] + d[0] * t, eye[2] + d[2] * t) - eye[1]) / d[1];
          if (t > 0 && t < 80) {
            const v = (Math.floor((eye[0] + d[0] * t) * 2) + Math.floor((eye[2] + d[2] * t) * 2)) & 1 ? 132 : 122;
            c = [v, v - 5, v - 26];
            Z[i] = t;
          }
        }
        C.set(c, i * 3);
      }
    for (const { who, rig = null, scale = 1 } of list)
      for (const p of who.parts) {
        const o = rig ? p.skin.world(rig, scale) : p.skin.v,
          T = p.lod[level] || p.skin.tri,
          n = p.skin.n,
          s = new Float32Array(n * 3),
          nn = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          const d = sub([o[i * 3], o[i * 3 + 1], o[i * 3 + 2]], eye),
            D = dot(d, f);
          s[i * 3] = w / 2 + (dot(d, r) / D) * k;
          s[i * 3 + 1] = h / 2 - (dot(d, u) / D) * k;
          s[i * 3 + 2] = D;
        }
        for (let t = 0; t < T.length; t += 3) {
          const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3],
            q = cross([o[b] - o[a], o[b + 1] - o[a + 1], o[b + 2] - o[a + 2]], [o[c] - o[a], o[c + 1] - o[a + 1], o[c + 2] - o[a + 2]]);
          for (const i of [a, b, c]) for (let e = 0; e < 3; e++) nn[i + e] += q[e];
        }
        const thin = p.name !== 'body' && p.name !== 'antlers';
        for (let t = 0; t < T.length; t += 3) {
          const [a, b, c] = [T[t], T[t + 1], T[t + 2]],
            x0 = s[a * 3],
            y0 = s[a * 3 + 1],
            x1 = s[b * 3],
            y1 = s[b * 3 + 1],
            x2 = s[c * 3],
            y2 = s[c * 3 + 1],
            A = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
          if (!A || (!thin && A > 0) || s[a * 3 + 2] < 0.05 || s[b * 3 + 2] < 0.05 || s[c * 3 + 2] < 0.05) continue;
          for (let y = Math.max(0, Math.ceil(Math.min(y0, y1, y2) - 0.5)); y <= Math.min(h - 1, Math.floor(Math.max(y0, y1, y2) - 0.5)); y++)
            for (let x = Math.max(0, Math.ceil(Math.min(x0, x1, x2) - 0.5)); x <= Math.min(w - 1, Math.floor(Math.max(x0, x1, x2) - 0.5)); x++) {
              const X = x + 0.5,
                Y = y + 0.5,
                g = ((x1 - X) * (y2 - Y) - (x2 - X) * (y1 - Y)) / A,
                m = ((x2 - X) * (y0 - Y) - (x0 - X) * (y2 - Y)) / A,
                e = 1 - g - m;
              if (g < 0 || m < 0 || e < 0) continue;
              const z = g * s[a * 3 + 2] + m * s[b * 3 + 2] + e * s[c * 3 + 2],
                i = y * w + x;
              if (z >= Z[i]) continue;
              Z[i] = z;
              let N = unit([0, 1, 2].map(j => g * nn[a * 3 + j] + m * nn[b * 3 + j] + e * nn[c * 3 + j]));
              if (thin && dot(N, f) > 0) N = N.map(v => -v);
              const lit = 0.3 + 0.24 * (N[1] * 0.5 + 0.5) + 0.7 * Math.max(0, dot(N, L));
              let col;
              if (clay) col = [176, 170, 162];
              else if (p.pic) {
                const U = (g * p.uv[a * 2] + m * p.uv[b * 2] + e * p.uv[c * 2]) / 65535,
                  V = 1 - (g * p.uv[a * 2 + 1] + m * p.uv[b * 2 + 1] + e * p.uv[c * 2 + 1]) / 65535,
                  j = (Math.min(p.pic.h - 1, (V * p.pic.h) | 0) * p.pic.w + Math.min(p.pic.w - 1, (U * p.pic.w) | 0)) * 3;
                col = [p.pic.d[j], p.pic.d[j + 1], p.pic.d[j + 2]];
              } else col = [0, 1, 2].map(j => g * p.c[a * 4 + j] + m * p.c[b * 4 + j] + e * p.c[c * 4 + j]);
              for (let j = 0; j < 3; j++) C[i * 3 + j] = Math.min(255, col[j] * lit * (clay ? 1 : gain));
            }
        }
      }
    this.tiles.push(C);
    return this;
  }
  save(file) {
    const { w, h, cols, tiles } = this,
      W = w * Math.min(cols, tiles.length),
      H = h * Math.ceil(tiles.length / cols),
      B = Buffer.alloc(W * H * 3);
    tiles.forEach((t, q) => {
      for (let y = 0; y < h; y++) Buffer.from(t.buffer, y * w * 3, w * 3).copy(B, ((Math.floor(q / cols) * h + y) * W + (q % cols) * w) * 3);
    });
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', '-q:v', '3', file], { input: B });
  }
}
