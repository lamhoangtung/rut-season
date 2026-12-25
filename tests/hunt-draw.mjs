// Draws the hunters (or any animal on the elk's skeleton) with coat, fur and shadow, without a browser. Needs hunt-draw.c compiled: DRAW=<binary>.
//   import { load, Film } from './hunt-draw.mjs';
//   const wolf = load(await import('…/wolf-mesh.js'), { color: 'grey_color.webp', normal: 'wolf_normal.webp' });
//   const a = new Film(4, 420, 320); a.shot([{ who: wolf, rig, scale: .55, at: [0, 0, 0], yaw: 0 }], { to: [0, 1, 0], from: [5, 1, 0], fov: 24 }); a.save('out.jpg');
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFileSync } from 'child_process';
import * as THREE from 'three';
import { Skin } from './rig.mjs';
const BIN = process.env.DRAW || path.join(os.tmpdir(), 'hunt-draw'),
  lin = c => (c < 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const pics = new Map();
export function picture(file) {
  if (!pics.has(file)) {
    const [w, h] = execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', file], {
      encoding: 'utf8',
    })
      .trim()
      .split(',')
      .map(Number);
    pics.set(file, { w, h, ch: 3, d: execFileSync('ffmpeg', ['-v', 'error', '-i', file, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }) });
  }
  return pics.get(file);
}
// M: the mesh module; locks: a BufferGeometry of hair cards; lockPic: { w, h, ch: 4, d }
export function load(M, { color, normal, locks = null, lockPic = null, META = M.META, tint = [1, 1, 1], furK = 0.42, eye = null, open = null } = {}) {
  const raw = Buffer.from(M.DATA, 'base64'),
    ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
  return {
    META,
    color: color && picture(color),
    normal: normal && picture(normal),
    locks,
    lockPic,
    tint,
    furK,
    parts: META.parts.map(p => {
      const c8 = new Uint8Array(ab, p.c, p.n * 4),
        f8 = new Int8Array(ab, p.f, p.n * 4),
        n8 = new Int8Array(ab, p.nr, p.n * 4),
        lists = [[p.t, p.i], ...(p.lod || []).map(l => [l.t, l.i])].map(([t, i]) => Uint32Array.from(new Uint16Array(ab, i, t * 3))),
        c = Float32Array.from(c8, (v, i) => (i % 4 < 3 ? lin(v / 255) : v / 255)),
        skin = new Skin(p.name, 1, { META, DATA: M.DATA });
      if (p.name === 'eyes' && eye) eye(skin, c, META);
      return {
        name: p.name,
        skin,
        n: p.n,
        c,
        uv: Float32Array.from(new Uint16Array(ab, p.uv, p.n * 2), v => v / 65535),
        nr: Float32Array.from({ length: p.n * 3 }, (_, i) => n8[((i / 3) | 0) * 4 + (i % 3)] / 127),
        fur: Float32Array.from(f8, (v, i) => (i % 4 < 3 ? v / 127 : (v / 127) * 0.12)),
        open: p.name === 'body' && open ? open(p, skin, lists[0]) : null,
        lists,
        shell: (p.shell || []).map(l => Uint32Array.from(new Uint16Array(ab, l.i, l.t * 3))),
      };
    }),
  };
}
const turn = (R, k, w, v, n, st, out) => {
  // directions follow the bones: turned, not moved
  for (let i = 0; i < n; i++) {
    let X = 0,
      Y = 0,
      Z = 0;
    const x = v[i * st],
      y = v[i * st + 1],
      z = v[i * st + 2];
    for (let a = 0; a < 4; a++) {
      const g = w[i * 4 + a];
      if (!g) continue;
      const m = R[k[i * 4 + a]];
      X += g * (m[0] * x + m[1] * y + m[2] * z);
      Y += g * (m[4] * x + m[5] * y + m[6] * z);
      Z += g * (m[8] * x + m[9] * y + m[10] * z);
    }
    out[i * st] = X;
    out[i * st + 1] = Y;
    out[i * st + 2] = Z;
    if (st === 4) out[i * 4 + 3] = v[i * 4 + 3];
  }
  return out;
};
export class Film {
  constructor(cols, w, h, ss = 2) {
    Object.assign(this, { cols, w, h, ss, tiles: [] });
  }
  shot(
    list,
    {
      to = [0, 0.9, 0],
      from = [6, 1, 0],
      fov = 24,
      sun = [0.7, 0.75, 0.45],
      strong = 1,
      sky = 1,
      level = 0,
      layers = 12,
      clay = false,
      ground = true,
      only = null,
      span = 5,
      hair = true,
    } = {},
  ) {
    const W = this.w * this.ss,
      H = this.h * this.ss,
      B = [],
      I = (...a) => B.push(Buffer.from(Int32Array.from(a).buffer)),
      Fl = (...a) => B.push(Buffer.from(Float32Array.from(a).buffer)),
      A = a => B.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)),
      V = a => new THREE.Vector3(...a),
      eye = V(from),
      f = V(to).sub(eye).normalize(),
      r = f
        .clone()
        .cross(V([0, 1, 0]))
        .normalize(),
      u = r.clone().cross(f),
      tex = [],
      T = t => (t ? (tex.includes(t) || tex.push(t), tex.indexOf(t)) : -1),
      mesh = [];
    for (const { who, rig = null, scale = 1, at = [0, 0, 0], yaw = 0 } of list) {
      const cy = Math.cos(yaw),
        sy = Math.sin(yaw),
        put = (o, n, st, move) => {
          if (yaw || at[0] || at[1] || at[2])
            for (let i = 0; i < n; i++) {
              const x = o[i * st],
                z = o[i * st + 2];
              o[i * st] = x * cy + z * sy + (move ? at[0] : 0);
              o[i * st + 1] += move ? at[1] : 0;
              o[i * st + 2] = -x * sy + z * cy + (move ? at[2] : 0);
            }
          return o;
        };
      let body;
      for (const p of who.parts) {
        if (only && !only.includes(p.name)) continue;
        const s = p.skin,
          P = put(Float32Array.from(rig ? s.world(rig, scale) : s.v, rig ? v => v : v => v * scale), p.n, 3, 1),
          N = put(rig ? turn(s.R, s.k, s.w, p.nr, p.n, 3, new Float32Array(p.n * 3)) : Float32Array.from(p.nr), p.n, 3),
          G = put(rig ? turn(s.R, s.k, s.w, p.fur, p.n, 4, new Float32Array(p.n * 4)) : Float32Array.from(p.fur), p.n, 4),
          x = new Float32Array(p.n * 4).fill(1),
          list_ = p.lists[Math.min(level, p.lists.length - 1)];
        for (let i = 0; i < p.n; i++) {
          G[i * 4 + 3] *= scale;
          if (p.open) x[i * 4] = p.open[i];
        }
        if (p.name === 'body') {
          body = p;
          mesh.push([1, p.n, list_, 1, T(who.color), T(who.normal), 0, 1, 1, who.tint, P, N, p.uv, p.c, G, x]);
          if (hair && p.shell.length)
            mesh.push([
              2,
              p.n,
              p.shell[Math.max(0, Math.min(level, 2) - 1)],
              layers,
              T(who.color),
              T(who.normal),
              0,
              who.furK,
              1,
              who.tint,
              P,
              N,
              p.uv,
              p.c,
              G,
              x,
            ]);
        } else
          mesh.push([
            p.name === 'eyes' ? 5 : 4,
            p.n,
            list_,
            1,
            -1,
            -1,
            p.name === 'ears' || p.name === 'lids' ? 1 : 0,
            0,
            p.name === 'eyes' ? 0.25 : p.name === 'mouth' ? 0.45 : 0.8,
            [1, 1, 1],
            P,
            N,
            p.uv,
            p.c,
            G,
            x,
          ]);
      }
      if (hair && who.locks && (!only || only.includes('locks'))) {
        const a = who.locks.attributes,
          n = a.position.count,
          R = body.skin.R,
          k = a.skinIndex.array,
          w = a.skinWeight.array,
          P = new Float32Array(n * 3),
          v = a.position.array;
        if (rig)
          for (let i = 0; i < n; i++)
            for (let q = 0; q < 4; q++) {
              const g = w[i * 4 + q];
              if (!g) continue;
              const m = R[k[i * 4 + q]];
              for (let e = 0; e < 3; e++)
                P[i * 3 + e] += g * scale * (m[e * 4] * v[i * 3] + m[e * 4 + 1] * v[i * 3 + 1] + m[e * 4 + 2] * v[i * 3 + 2] + m[e * 4 + 3]);
            }
        else for (let i = 0; i < n * 3; i++) P[i] = v[i] * scale;
        const N = rig ? turn(R, k, w, a.normal.array, n, 3, new Float32Array(n * 3)) : Float32Array.from(a.normal.array),
          c = new Float32Array(n * 4),
          x = new Float32Array(n * 4);
        for (let i = 0; i < n; i++) {
          for (let e = 0; e < 3; e++) c[i * 4 + e] = a.color.array[i * 3 + e];
          x[i * 4] = a.sway.array[i * 3 + 2];
          x[i * 4 + 1] = a.sway.array[i * 3 + 1];
          x[i * 4 + 2] = a.root.array[i * 2];
          x[i * 4 + 3] = a.root.array[i * 2 + 1];
        }
        mesh.push([
          3,
          n,
          Uint32Array.from(who.locks.index.array),
          1,
          T(who.color),
          T(who.lockPic),
          1,
          0,
          1,
          who.tint.map((t, i) => t * [2.0, 2.12, 2.3][i]),
          put(P, n, 3, 1),
          put(N, n, 3),
          a.uv.array,
          c,
          new Float32Array(n * 4),
          x,
        ]);
      }
    }
    I(W, H, tex.length, mesh.length, clay ? 1 : 0, ground ? 1 : 0);
    Fl(...eye, ...f, ...r, ...u, ...sun, H / 2 / Math.tan((fov * Math.PI) / 360), strong, sky, ...to, span);
    for (const t of tex) {
      I(t.w, t.h, t.ch);
      A(t.d);
    }
    for (const [ty, n, i, la, tc, tn, two, k, ro, tint, P, N, uv, c, G, x] of mesh) {
      I(ty, n, i.length / 3, la, tc, tn, two);
      Fl(k, ro, ...tint);
      [P, N, uv, c, G, x, i].forEach(A);
    }
    this.tiles.push(execFileSync(BIN, { input: Buffer.concat(B), maxBuffer: 1 << 28 }));
    return this;
  }
  save(file) {
    const { w, h, ss, cols, tiles } = this,
      W = w * ss,
      H = h * ss,
      n = Math.min(cols, tiles.length),
      R = Math.ceil(tiles.length / n),
      O = Buffer.alloc(W * n * H * R * 3, 40);
    tiles.forEach((t, q) => {
      for (let y = 0; y < H; y++) t.copy(O, ((Math.floor(q / n) * H + y) * W * n + (q % n) * W) * 3, y * W * 3, (y + 1) * W * 3);
    });
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    execFileSync(
      'ffmpeg',
      [
        '-v',
        'error',
        '-y',
        '-f',
        'rawvideo',
        '-pix_fmt',
        'rgb24',
        '-s',
        `${W * n}x${H * R}`,
        '-i',
        '-',
        '-vf',
        `scale=${w * n}:${h * R}:flags=area`,
        '-q:v',
        '2',
        file,
      ],
      { input: O },
    );
  }
}
