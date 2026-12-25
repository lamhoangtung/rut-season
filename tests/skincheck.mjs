// MESH=<folder with elk-mesh.js> node --no-warnings --import ./three-hook.mjs skincheck.mjs: joints, weights and numbers of a built mesh, and the elk's own skin against the ground in every movement
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
import { rig, run, Skin, seed, hills, flat, mesh as live } from './rig.mjs';
const D = process.env.MESH,
  M = D ? await import(pathToFileURL(path.resolve(D, 'elk-mesh.js')).href) : live,
  { META } = M,
  raw = Buffer.from(M.DATA, 'base64');
const old = await import(pathToFileURL(path.resolve(import.meta.dirname, 'base/assets/elk-mesh.js')).href);
const same = old.META.joints.filter((j, i) => META.joints[i][0] !== j[0]);
console.log(
  'joints',
  META.joints.length,
  'old order kept',
  same.length === 0,
  ' new:',
  META.joints
    .slice(old.META.joints.length)
    .map(j => j[0])
    .join(' '),
);
for (const p of META.parts) {
  const w = raw.subarray(p.w, p.w + p.n * 4),
    k = raw.subarray(p.k, p.k + p.n * 4);
  let bad = 0;
  for (let i = 0; i < p.n; i++) {
    let s = 0;
    for (let j = 0; j < 4; j++) {
      s += w[i * 4 + j];
      if (k[i * 4 + j] >= META.joints.length) bad++;
    }
    if (s !== 255) bad++;
  }
  console.log(
    p.name.padEnd(8),
    'v',
    p.n,
    't',
    p.t,
    'lod',
    (p.lod || []).map(l => l.t).join('/'),
    'shell',
    (p.shell || []).map(l => l.t).join('/'),
    'bad weights',
    bad,
  );
}
const low = (r, K) => {
  const o = K.world(r);
  let d = 9,
    at = '';
  for (let i = 0; i < K.n; i++) {
    const h = o[i * 3 + 1] - r.ground(o[i * 3], o[i * 3 + 2]);
    if (h < d) {
      d = h;
      at = K.bone[i];
    }
  }
  return [d, at];
};
const S = new Skin('body', 5, M),
  cases = {
    stand: [2.5, () => ({ dir: null, speed: 0 })],
    walk: [3, () => ({ dir: 0, speed: 1.7 })],
    trot: [3, () => ({ dir: 0, speed: 4.2 })],
    gallop: [3, () => ({ dir: 0, speed: 10.8 })],
    jump: [
      3,
      (t, r) => {
        if (Math.abs(t - 1) < 0.001) r.jump();
        return { dir: 0, speed: 8 };
      },
    ],
  };
for (const [n, [T, f]] of Object.entries(cases)) {
  seed(5);
  const r = rig({ ground: hills, meta: META });
  let b = [9],
    i = 0;
  run(r, T, f, t => {
    if (i++ % 4 || t < 0.5) return;
    const x = low(r, S);
    if (x[0] < b[0]) b = [...x, t.toFixed(2)];
  });
  console.log(n.padEnd(7), 'lowest skin', (b[0] * 100).toFixed(1) + ' cm', b[1], 't' + b[2]);
}
