// node tools/pack-props.mjs <shapes.json> <out.js> : writes shapes ({ name, tex, p, n, uv, i }) in the packed form that world.js reads
import fs from 'fs';
const [, , src, out] = process.argv, parts = [], META = []; let at = 0;
const put = a => { while (at % 4) { parts.push(Buffer.alloc(1)); at++; } const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), o = at; parts.push(b); at += b.length; return o; };
for (const s of JSON.parse(fs.readFileSync(src))) { const n = s.p.length / 3, lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; s.p.forEach((v, i) => { lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); });
  const p = Uint16Array.from(s.p, (v, i) => Math.round((v - lo[i % 3]) / (hi[i % 3] - lo[i % 3]) * 65535)), nr = new Int8Array(n * 4), uv = Uint16Array.from(s.uv, v => Math.round(Math.min(1, Math.max(0, v)) * 65535)); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) nr[i * 4 + k] = Math.round(s.n[i * 3 + k] * 127);
  META.push({ name: s.name, tex: s.tex, n, t: s.i.length / 3, lo: lo.map(v => +v.toFixed(5)), hi: hi.map(v => +v.toFixed(5)), p: put(p), nr: put(nr), uv: put(uv), i: put(Uint16Array.from(s.i)) }); }
fs.writeFileSync(out, `// The stones and logs of props.js again with a fraction of the triangles, for the distance (tools/props_far.py).\nexport const META = ${JSON.stringify(META)};\nexport const DATA =\n  '${Buffer.concat(parts).toString('base64')}';\n`);
console.log(META.map(m => `${m.name} ${m.t}`).join(', '), fs.statSync(out).size, 'bytes');
