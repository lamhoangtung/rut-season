// node graze_pack.mjs <mesh.js> <out.js> : the same mesh with its numbers deflated, about half the size. graze-model.js unpacks it.
import fs from 'fs';
import zlib from 'zlib';
import { pathToFileURL } from 'url';
import path from 'path';
const [, , IN, OUT] = process.argv,
  M = await import(pathToFileURL(path.resolve(IN)).href),
  raw = M.PACKED ? zlib.inflateSync(Buffer.from(M.DATA, 'base64')) : Buffer.from(M.DATA, 'base64'),
  short = (k, v) => (typeof v === 'number' && !Number.isInteger(v) ? +v.toFixed(5) : v),
  text = `// Points, normals, weights and colours, made by the scripts in tools/ and deflated by graze_pack.mjs.\nexport const PACKED = true;\nexport const META = ${JSON.stringify(M.META, short)};\nexport const DATA =\n  '${zlib.deflateSync(raw, { level: 9 }).toString('base64')}';\n`;
fs.writeFileSync(OUT + '.new', text);
const N = await import(pathToFileURL(path.resolve(OUT + '.new')).href + '?x').catch(() => null);
void N;
if (!zlib.inflateSync(Buffer.from(text.match(/'([^']+)';\n$/)[1], 'base64')).equals(raw)) throw Error('does not unpack to the same bytes');
fs.renameSync(OUT + '.new', OUT);
console.log(OUT.split('/').pop(), (fs.statSync(IN).size / 1024) | 0, '->', (text.length / 1024) | 0, 'KB');
