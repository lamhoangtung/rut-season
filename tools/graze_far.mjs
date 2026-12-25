// Deer and bison for the far meadows, where nobody ever gets to: a few hundred triangles each, their colours painted on the points, every
// one in two poses over the same points, feeding and looking up. js/far.js blends between the two.
//   cd tests; node --no-warnings --import ./sim-hook.mjs ../tools/graze_far.mjs <out.js> <meshoptimizer dir> [triangles each]
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { pathToFileURL } from 'url';
const T = path.join(import.meta.dirname, '..', 'tests/'),
  A = path.join(import.meta.dirname, '..', 'game/assets/grazers/'),
  [, , out, MO, MOST = 1500] = process.argv,
  { MeshoptSimplifier: MS } = await import(pathToFileURL(MO + '/meshopt_simplifier.module.js').href),
  { boot, seed } = await import(pathToFileURL(T + 'sim.mjs').href),
  { picture } = await import(pathToFileURL(T + 'graze-draw.mjs').href);
await MS.ready;
MS.useExperimentalFeatures = true;
seed(4);
const G = await boot();
await G.guests();
G.play();
G.wild.calm(true);
const FIG = [
    ['bull', 'bison', 0],
    ['cow', 'bison', 1],
    ['doe', 'deer', 0],
    ['buck', 'deer', 1],
  ],
  still = { dir: null, speed: 0, face: null },
  lin = v => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4),
  META = {},
  bin = [];
let at = 0;
const put = a => {
  const o = at,
    b = Buffer.from(a.buffer, a.byteOffset, a.byteLength),
    pad = (4 - (b.length % 4)) % 4;
  bin.push(b, Buffer.alloc(pad));
  at += b.length + pad;
  return o;
};
for (const [name, kind, who] of FIG) {
  const h = G.wild[kind].all[who],
    e = h.e,
    r = e.rig,
    pics = ['', '2'].map(n => picture(`${A}${kind}${n}_color.webp`)),
    v = new r.pos.constructor(),
    step = (n, f) => {
      for (let i = 0; i < n; i++) f?.(), r.update(1 / 30, still);
      e.finish(1 / 30);
      e.group.updateMatrixWorld(true);
      e.skin.skeleton.update();
    },
    meshes = [e.skin, e.ears, e.antlers].filter(Boolean),
    full = meshes.map(m => m.geometry),
    P = [[], []],
    col = [],
    ix = [];
  h.away = false;
  r.place(0, 0, 0);
  for (const [q, pose] of [
    [0, () => (r.act('graze'), step(130))],
    [1, () => (r.stopAct(), step(75, () => (r.alert = 1)))],
  ]) {
    pose();
    let base = 0;
    for (const [k, m] of meshes.entries()) {
      const lod = full[k].userData.lod || e.K?.parts?.[['body', 'ears', 'antlers'][k]]?.userData.lod || [full[k]],
        g = lod.at(-1),
        used = new Map();
      m.geometry = g;
      for (const i of g.index.array) if (!used.has(i)) used.set(i, base + used.size);
      for (const i of used.keys()) {
        m.getVertexPosition(i, v).applyMatrix4(m.matrixWorld);
        P[q].push(v.x - r.pos.x * h.s, v.y - G.height(0, 0), v.z - r.pos.z * h.s);
        if (q) continue;
        const p = pics[k ? 1 : 0],
          uv = g.attributes.uv,
          x = Math.min(p.w - 1, Math.max(0, Math.round(uv.getX(i) * p.w))),
          y = Math.min(p.h - 1, Math.max(0, Math.round((1 - uv.getY(i)) * p.h))),
          c = [0, 0, 0];
        for (let a = -3; a <= 3; a++)
          for (let b = -3; b <= 3; b++) {
            const o = (Math.min(p.h - 1, Math.max(0, y + a * 2)) * p.w + Math.min(p.w - 1, Math.max(0, x + b * 2))) * 3;
            for (let d = 0; d < 3; d++) c[d] += lin(p.d[o + d] / 255) / 49;
          }
        const t = m.material.color;
        for (const [d, n] of ['r', 'g', 'b'].entries()) col.push(Math.round(255 * Math.sqrt(Math.min(1, c[d] * (t?.[n] ?? 1)))));
      }
      if (!q) for (const i of g.index.array) ix.push(used.get(i));
      base += used.size;
    }
  }
  meshes.forEach((m, k) => (m.geometry = full[k]));
  // points in one place become one, then the skin is thinned with an eye on both poses
  const same = new Map(),
    to = [],
    F = [],
    U = [],
    K = [];
  for (let i = 0; i < P[0].length / 3; i++) {
    const key = [0, 1, 2].map(a => Math.round(P[0][i * 3 + a] * 700) + '/' + Math.round(P[1][i * 3 + a] * 700)).join();
    if (!same.has(key))
      same.set(key, F.length / 3), F.push(...P[0].slice(i * 3, i * 3 + 3)), U.push(...P[1].slice(i * 3, i * 3 + 3)), K.push(...col.slice(i * 3, i * 3 + 3));
    to[i] = same.get(key);
  }
  let tri = [];
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [to[ix[i]], to[ix[i + 1]], to[ix[i + 2]]];
    if (a !== b && b !== c && c !== a) tri.push(a, b, c);
  }
  const [thin, err] = MS.simplifyWithAttributes(
    Uint32Array.from(tri),
    Float32Array.from(F),
    3,
    Float32Array.from(U),
    3,
    [1, 1, 1],
    null,
    MOST * 3,
    0.2,
    ['Permissive', 'Prune'].slice(1),
  );
  const left = new Map();
  for (const i of thin) if (!left.has(i)) left.set(i, left.size);
  const pick = l => [...left.keys()].flatMap(i => l.slice(i * 3, i * 3 + 3));
  (P[0] = pick(F)), (P[1] = pick(U));
  const paint = pick(K);
  ix.length = 0;
  for (const i of thin) ix.push(left.get(i));
  console.log(name, 'thinned with an error of', (err * 100).toFixed(1) + '%');
  const all = [...P[0], ...P[1]],
    lo = [0, 1, 2].map(a => all.reduce((s, x, i) => (i % 3 === a ? Math.min(s, x) : s), 9)),
    hi = [0, 1, 2].map(a => all.reduce((s, x, i) => (i % 3 === a ? Math.max(s, x) : s), -9)),
    pack = l => put(Uint16Array.from(l, (x, i) => Math.round(((x - lo[i % 3]) / (hi[i % 3] - lo[i % 3])) * 65535)));
  META[name] = {
    n: P[0].length / 3,
    t: ix.length / 3,
    lo: lo.map(x => +x.toFixed(4)),
    hi: hi.map(x => +x.toFixed(4)),
    feed: pack(P[0]),
    look: pack(P[1]),
    c: put(Uint8Array.from(paint)),
    i: put(Uint16Array.from(ix)),
  };
  console.log(name, META[name].n, 'points', META[name].t, 'triangles', lo.map(x => x.toFixed(2)).join(), hi.map(x => x.toFixed(2)).join());
}
const text = `// Generated by tools/graze_far.mjs: deer and bison for the far meadows, in two poses.\nexport const PACKED = true;\nexport const META = ${JSON.stringify(META)};\nexport const DATA = '${zlib.deflateSync(Buffer.concat(bin), { level: 9 }).toString('base64')}';\n`;
fs.writeFileSync(out, text);
console.log((text.length / 1024).toFixed(0), 'KB');
process.exit(0);
