// node wolf_pack.mjs <animal> <work dir> <out dir> <meshoptimizer dir>
// Reads raw.json + raw.bin from wolf_skin.py, adds lower-detail index lists, the skin that carries hair, contact points and the
// underside it lies on, and writes <out dir>/<animal>-mesh.js next to the pictures of the coat.
import fs from 'fs';
import path from 'path';
import { pathToFileURL } from 'url';
const [, , NAME, IN, OUT, MO] = process.argv,
  { MeshoptSimplifier: MS } = await import(pathToFileURL(MO + '/meshopt_simplifier.module.js').href);
await MS.ready;
const META = JSON.parse(fs.readFileSync(IN + '/raw.json')),
  raw = fs.readFileSync(IN + '/raw.bin'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length),
  J = META.joints,
  out = [];
let off = 0;
const put = a => {
  while (off % 4) (out.push(Buffer.alloc(1)), off++);
  const b = Buffer.from(a.buffer.slice(a.byteOffset, a.byteOffset + a.byteLength)),
    o = off;
  out.push(b);
  off += b.length;
  return o;
};
const low = new Set(J.flatMap((j, i) => (/^(rad|mcar|fpas|fhoof|tib|mtar|hpas|hhoof|elb|knee|ffet|sti|hock|hfet)[LR]$/.test(j[0]) ? [i] : []))),
  mid = new Set(J.flatMap((j, i) => (/^(hum|fem|tri)[LR]$/.test(j[0]) ? [i] : [])));
// triangles wanted per region (see region() in the sdf module): body, foreleg, hind leg, head, feet, muzzle, creases, ears
const LOD = { body: [[2700, 1000, 1000, 1500, 1500, 1900, 1100, 600], [900, 300, 300, 420, 320, 420, 420, 200]], mouth: [0.4, 0.15], ears: [1, 0.4] };
function thin(ix, P, reg, want) {
  if (typeof want === 'number') return MS.simplify(ix, P, 3, Math.round((ix.length / 3) * want) * 3, 0.05, [])[0];
  const by = want.map(() => []),
    kept = [];
  for (let i = 0; i < ix.length; i += 3) by[Math.max(reg[ix[i]], reg[ix[i + 1]], reg[ix[i + 2]])].push(ix[i], ix[i + 1], ix[i + 2]);
  by.forEach((l, r) => l.length && kept.push(...MS.simplify(new Uint32Array(l), P, 3, Math.min(l.length, Math.round(want[r] * 1.08) * 3), 1, ['LockBorder'])[0]));
  return MS.simplify(new Uint32Array(kept), P, 3, Math.min(kept.length, want.reduce((a, b) => a + b) * 3), 1, [])[0];
}
const probes = [],
  made = [],
  keel = [];
for (const p of META.parts) {
  const q = new Uint16Array(ab, p.p, p.n * 3),
    P = Float32Array.from(q, (v, i) => META.lo[i % 3] + (v / 65535) * (META.hi[i % 3] - META.lo[i % 3])),
    N = new Int8Array(ab, p.nr, p.n * 4),
    k = new Uint8Array(ab, p.k, p.n * 4),
    w = new Uint8Array(ab, p.w, p.n * 4),
    ix = new Uint16Array(ab, p.i, p.t * 3),
    m = { name: p.name, n: p.n, t: p.t, p: put(q), nr: put(N), uv: put(new Uint16Array(ab, p.uv, p.n * 2)), c: put(new Uint8Array(ab, p.c, p.n * 4)), f: put(new Uint8Array(ab, p.f, p.n * 4)), k: put(k), w: put(w), i: put(ix) };
  if (LOD[p.name]) {
    const reg = p.name === 'body' ? new Uint8Array(ab, p.reg, p.n) : null,
      lists = LOD[p.name].map(f => (f === 1 ? new Uint32Array(ix) : thin(new Uint32Array(ix), P, reg, f)));
    m.lod = lists.map(r => ({ t: r.length / 3, i: put(new Uint16Array(r)) }));
    console.log(p.name, p.t, '->', lists.map(l => l.length / 3).join(' '));
    if (p.name === 'body') {
      const f = new Int8Array(ab, p.f, p.n * 4);
      m.shell = lists.map(r => {
        const s = [];
        for (let i = 0; i < r.length; i += 3) if (f[r[i] * 4 + 3] + f[r[i + 1] * 4 + 3] + f[r[i + 2] * 4 + 3] > 6) s.push(r[i], r[i + 1], r[i + 2]);
        return { t: s.length / 3, i: put(new Uint16Array(s)) };
      });
      // contact points, evenly spread, closer together on face and neck
      const ok = [];
      for (let i = 0; i < p.n; i += 2) {
        let leg = 0,
          b = 0,
          bw = 0;
        for (let j = 0; j < 4; j++) {
          if (low.has(k[i * 4 + j])) leg += w[i * 4 + j];
          if (w[i * 4 + j] > bw) ((bw = w[i * 4 + j]), (b = k[i * 4 + j]));
        }
        if (leg < 40 && !/^(tail[34]|ear)/.test(J[b][0])) ok.push([i, b, reg[i] === 5 ? 2.2 : reg[i] === 3 ? 1.7 : P[i * 3 + 2] > 0.75 ? 1.25 : 1]);
      }
      const bone = i => (/^(lip|nos|tongue|throat|tri|glu|mane|belly)/.test(J[i][0]) ? J[i][1] : i),
        best = new Float32Array(ok.length).fill(1e9);
      let cur = 0;
      for (let c = 0; c < 104; c++) {
        const [i, b] = ok[cur];
        probes.push([bone(b), ...[0, 1, 2].map(a => +P[i * 3 + a].toFixed(3))]);
        let far = 0;
        ok.forEach(([q, , g], z) => {
          const d = Math.hypot(P[q * 3] - P[i * 3], P[q * 3 + 1] - P[i * 3 + 1], P[q * 3 + 2] - P[i * 3 + 2]) * g;
          if (d < best[z]) best[z] = d;
          if (best[z] > far) ((far = best[z]), (cur = z));
        });
      }
      const ribs = J.flatMap((j, i) => (/^(hips|spine1|spine2|chest)$/.test(j[0]) ? [i] : []));
      for (const z of [-0.36, -0.15, 0.1, 0.32, 0.52, 0.72])
        for (const x of [0, 0.09, 0.17]) {
          let best = -1;
          for (let i = 0; i < p.n; i++) {
            if (N[i * 4 + 1] > -32 || Math.abs(P[i * 3] - x) > 0.03 || Math.abs(P[i * 3 + 2] - z) > 0.045) continue;
            let leg = 0;
            for (let j = 0; j < 4; j++) if (low.has(k[i * 4 + j]) || mid.has(k[i * 4 + j])) leg += w[i * 4 + j];
            if (leg < 60 && (best < 0 || P[i * 3 + 1] < P[best * 3 + 1])) best = i;
          }
          if (best < 0) continue;
          let b = ribs[0],
            bw = -1;
          for (let j = 0; j < 4; j++) if (ribs.includes(k[best * 4 + j]) && w[best * 4 + j] > bw) ((bw = w[best * 4 + j]), (b = k[best * 4 + j]));
          keel.push([J[b][0], ...[0, 1, 2].map(a => +P[best * 3 + a].toFixed(3))]);
        }
    }
  }
  made.push(m);
}
const meta = { ...META, parts: made, probes, keel };
fs.mkdirSync(OUT, { recursive: true });
const b64 = Buffer.concat(out).toString('base64');
fs.writeFileSync(`${OUT}/${NAME}-mesh.js`, `// Generated by tools/wolf_pack.mjs: quantised mesh, skin weights and hair of the ${NAME}.\nexport const META = ${JSON.stringify(meta)};\nexport const DATA = "${b64}";\n`);
for (const f of fs.readdirSync(IN)) if (f.endsWith('.webp')) fs.copyFileSync(path.join(IN, f), path.join(OUT, f));
console.log(NAME, (b64.length / 1e6).toFixed(2), 'MB,', probes.length, 'probes,', keel.length, 'keel points');
