// Measures the solid shape of every kind of animal beforehand, so the page does not have to at its start: writes game/assets/elk-hulls.js
// and wild-hulls.js.
//   node --no-warnings --import ./sim-hook.mjs hullbake.mjs          bake (after any change to a skin, to antlers or to joints)
//   node --no-warnings --import ./sim-hook.mjs hullbake.mjs wild     only wild-hulls.js: the elk's file stays as it is
//   node --no-warnings --import ./sim-hook.mjs hullbake.mjs check    is every kind in the file, and is it the same as measured afresh?
import fs from 'fs';
import zlib from 'zlib';
import { pathToFileURL } from 'url';
import { boot } from './sim.mjs';
import { gamePath } from './serve.mjs';
const load = rel => import(pathToFileURL(gamePath(rel)).href),
  file = n => new URL(`../game/assets/${n}-hulls.js`, import.meta.url),
  check = process.argv[2] === 'check';
const G = await boot({ store: {} }),
  { Elk } = await load('js/elk-model.js'),
  { KINDS } = await load('js/elk-kinds.js').catch(() => ({ KINDS: { bull: 0, cow: 0 } })),
  { bake, hullOf, learnWild } = await load('js/elk-hull.js'),
  bare = { map: null, normalMap: null, map2: null, normalMap2: null, lock: null },
  kinds = Object.keys(KINDS).map(kind => [kind, new Elk(bare, { kind })]);
// the other animals come as records, each skin once
await G.guests?.();
await learnWild?.();
const skins = new Set(),
  elks = kinds.length;
for (const h of G.wild?.all || []) {
  const p = h.e?.skin?.geometry.attributes.position;
  if (!p || !h.e.rig || skins.has(p)) continue;
  skins.add(p);
  kinds.push([h.kind, h.e]);
}
const OUT = { elk: [{}, {}], wild: [{}, {}] };
let bad = 0;
const same = (a, b) => {
  if (a === b) return true;
  if (!a || !b || typeof a !== 'object') return false;
  const k = Object.keys(a);
  return k.length === Object.keys(b).length && k.every(q => same(a[q], b[q]));
};
// the file that goes with the skins measured here: with LANE=… that may be the one in tests/base
const old = n =>
  load(`assets/${n}-hulls.js`).then(
    m => m.HULLS,
    () => ({}),
  );
const OLD = { ...(await old('elk')), ...(await old('wild')) };
for (const [j, [name, e]] of kinds.entries())
  for (const [i, [key, numbers, bytes]] of bake(e).entries()) {
    const [HULLS, DATA] = OUT[j < elks ? 'elk' : 'wild'];
    HULLS[key] = numbers;
    DATA[key] = zlib.deflateSync(bytes, { level: 9 }).toString('base64');
    if (!check) continue;
    // what the game gets, turned back into bytes, against what was just measured
    const h = hullOf(e),
      t = i ? h.horns : { ...h, ...h.pts },
      list = i ? ['seg', 'ball'] : ['D', 'A', 'B', 'U', 'w', 'off', 'rest', 'bone', 'group'];
    let at = 0,
      ok = !!OLD[key] && same(JSON.parse(JSON.stringify(numbers)), OLD[key]);
    for (const k of list) {
      const T = i ? t[k] : (h.pts[k] ?? h[k]);
      at = Math.ceil(at / 4) * 4;
      const want = new T.constructor(bytes.buffer, at, T.length);
      if (k === 'D') for (let q = 1; q < want.length; q++) want[q] += want[q - 1];
      ok &&= T.every((x, q) => x === want[q]);
      at += T.byteLength;
    }
    if (!ok) bad++;
    console.log(name.padEnd(6), i ? 'antlers' : 'flesh  ', OLD[key] ? (ok ? 'the same' : 'DIFFERS') : 'NOT IN THE FILE: bake again');
  }
if (!check)
  for (const [n, [HULLS, DATA]] of Object.entries(OUT)) {
    if (!Object.keys(HULLS).length || (process.argv[2] === 'wild' && n !== 'wild')) continue;
    const text = `// The solid shapes of the animals, read off their skins by tests/hullbake.mjs. js/elk-hull.js unpacks them.\nexport const HULLS = ${JSON.stringify(HULLS)};\nexport const DATA = ${JSON.stringify(DATA)};\n`;
    fs.writeFileSync(file(n), text);
    const names = kinds.slice(n === 'elk' ? 0 : elks, n === 'elk' ? elks : undefined).map(k => k[0]);
    console.log(names.join(', '), '->', (text.length / 1024).toFixed(0), 'KB');
  }
process.exit(bad ? 1 : 0);
