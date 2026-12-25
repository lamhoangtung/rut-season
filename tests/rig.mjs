// The elk without a browser: the real rig and the real skin weights in plain Node. Import from a test and run it with
//   node --no-warnings --import ./three-hook.mjs mytest.mjs        (LANE=<lane> picks your own files over the last good state)
import fs from 'fs'; import path from 'path'; import { pathToFileURL } from 'url'; import { gamePath } from './serve.mjs';
const load = rel => import(pathToFileURL(gamePath(rel)).href);
export const mesh = await load('assets/elk-mesh.js'), { ElkRig } = await load('js/elk-anim.js'), META = mesh.META;
const raw = Buffer.from(mesh.DATA, 'base64'), ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
export const hills = (x, z) => .5 * Math.sin(x * .16) + .4 * Math.cos(z * .13 + 1), flat = () => 0;
export const seed = n => { let s = n || 7; Math.random = () => { s = (s * 16807) % 2147483647; return s / 2147483647; }; };
export const rig = (o = {}) => new ElkRig(o.meta || META, { ground: flat, ...o });
// run(rig, seconds, input per tick, look per tick, hz)
export const run = (r, T, inp, each, hz = 60) => { for (let i = 0; i < Math.round(T * hz); i++) { const t = i / hz, q = typeof inp === 'function' ? inp(t, r) : inp; r.update(1 / hz, q || { dir: null, speed: 0 }); const ev = r.events.splice(0); each?.(t, ev, r); for (const p of r.P) if (!(Math.abs(p.x + p.y + p.z) < 1e6)) throw Error('NaN at ' + t.toFixed(2)); } return r; };
// Skinned points of one part ('body', 'antlers', 'mouth', …), every step-th vertex: new Skin('body', 4).world(rig, scale) -> Float32Array xyz. .bone[i] = strongest joint
export class Skin {
  constructor(name = 'body', step = 1, M = mesh) {
    const A = M === mesh ? ab : (b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length))(Buffer.from(M.DATA, 'base64')), p = M.META.parts.find(q => q.name === name), q = new Uint16Array(A, p.p, p.n * 3), k = new Uint8Array(A, p.k, p.n * 4), w = new Uint8Array(A, p.w, p.n * 4); this.META = M.META; this.tri = new Uint16Array(A.slice(p.i, p.i + p.t * 6)); this.n = Math.ceil(p.n / step); this.id = []; this.v = new Float32Array(this.n * 3); this.k = new Uint8Array(this.n * 4); this.w = new Float32Array(this.n * 4); this.bone = []; this.out = new Float32Array(this.n * 3);
    for (let i = 0, j = 0; i < p.n; i += step, j++) { this.id[j] = i; let b = 0; for (let a = 0; a < 3; a++) this.v[j * 3 + a] = M.META.lo[a] + q[i * 3 + a] / 65535 * (M.META.hi[a] - M.META.lo[a]); for (let a = 0; a < 4; a++) { this.k[j * 4 + a] = k[i * 4 + a]; this.w[j * 4 + a] = w[i * 4 + a] / 255; if (w[i * 4 + a] > w[i * 4 + b]) b = a; } this.bone[j] = M.META.joints[k[i * 4 + b]][0]; }
  }
  world(r, scale = 1) {
    // follow the bones exactly as the page does: local rotations down the hierarchy, with the translations rig.apply() writes
    const J = this.META.joints, n = J.length, R = this.R ??= Array.from({ length: n }, () => new Float32Array(12)), B = this.B ??= J.map(j => ({ position: r.rest[0].clone(), quaternion: r.Q[0].clone() })); J.forEach((j, i) => { const q = j[1] < 0 ? [0, 0, 0, 0, 0] : J[j[1]]; B[i].position.set(j[2] - q[2], j[3] - q[3], j[4] - q[4]); }); r.apply(B); const P = this.P ??= J.map(() => r.rest[0].clone()), Q = this.Q ??= J.map(() => r.Q[0].clone());
    for (let i = 0; i < n; i++) { const p = J[i][1]; if (p < 0) { P[i].copy(B[i].position); Q[i].copy(B[i].quaternion); } else { P[i].copy(B[i].position).applyQuaternion(Q[p]).add(P[p]); Q[i].copy(Q[p]).multiply(B[i].quaternion); } const { x, y, z, w } = Q[i], m = R[i], [, , jx, jy, jz] = J[i]; m[0] = 1 - 2 * (y * y + z * z); m[1] = 2 * (x * y - z * w); m[2] = 2 * (x * z + y * w); m[4] = 2 * (x * y + z * w); m[5] = 1 - 2 * (x * x + z * z); m[6] = 2 * (y * z - x * w); m[8] = 2 * (x * z - y * w); m[9] = 2 * (y * z + x * w); m[10] = 1 - 2 * (x * x + y * y); m[3] = P[i].x - m[0] * jx - m[1] * jy - m[2] * jz; m[7] = P[i].y - m[4] * jx - m[5] * jy - m[6] * jz; m[11] = P[i].z - m[8] * jx - m[9] * jy - m[10] * jz; }
    const o = this.out, v = this.v; for (let i = 0; i < this.n; i++) { const x = v[i * 3], y = v[i * 3 + 1], z = v[i * 3 + 2]; let X = 0, Y = 0, Z = 0, W = 0; for (let a = 0; a < 4; a++) { const w = this.w[i * 4 + a]; if (!w) continue; const m = R[this.k[i * 4 + a]]; X += w * (m[0] * x + m[1] * y + m[2] * z + m[3]); Y += w * (m[4] * x + m[5] * y + m[6] * z + m[7]); Z += w * (m[8] * x + m[9] * y + m[10] * z + m[11]); W += w; } o[i * 3] = X / W * scale; o[i * 3 + 1] = Y / W * scale; o[i * 3 + 2] = Z / W * scale; } return o;
  }
}
