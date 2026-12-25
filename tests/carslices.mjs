// node --no-warnings --import ./three-hook.mjs carslices.mjs [older js/car-model.js]: how long a new car stops the page while it is unpacked,
// and that unpacking in slices gives the same numbers as in one go (and as an older version did)
import { pathToFileURL } from 'url'; import { gamePath } from './serve.mjs'; import fs from 'fs'; import crypto from 'crypto';
const load = f => import(pathToFileURL(gamePath(f)).href), cpu = () => process.cpuUsage().user / 1000, M = await load('js/car-model.js'); let old = null, bad = 0;
if (process.argv[2]) { const twin = new URL('./.car-model-old.mjs', import.meta.url).pathname; fs.writeFileSync(twin, fs.readFileSync(process.argv[2], 'utf8').replace(/from '\.\/([^']+)'/g, (m, f) => `from '${pathToFileURL(gamePath('js/' + f)).href}'`)); try { old = await import(pathToFileURL(twin).href); } finally { fs.unlinkSync(twin); } }
const sum = d => { const h = crypto.createHash('md5'); for (const k of ['body', 'glass', 'wheel']) for (const q of ['pos', 'nor', 'kind', 'index']) h.update(new Uint8Array(d[k][q].buffer)); h.update(JSON.stringify([d.body.ranges, d.glass.ranges, d.wheel.ranges])); h.update(new Uint8Array(d.field.cm.buffer)); return h.digest('hex'); };
for (const k of ['pickup', 'suv', 'camper', 'ranger', 'hatch']) {
  const { META, DATA } = await load(`assets/cars/${k}.js`); let t = cpu(); const raw = await M.unzip(DATA), a = cpu() - t;
  // one step at a time, measured in computing time
  const g = M.everything(META, raw); let worst = 0, all = 0, n = 0, d; for (;;) { const q = cpu(), s = g.next(), e = cpu() - q; worst = Math.max(worst, e); all += e; n++; if (s.done) { d = s.value; break; } }
  const one = sum(d), two = sum(await M.calmly(M.everything(META, raw))), was = old ? sum({ ...old.unpack(META, raw), field: old.unfield(META.field, raw) }) : one; if (one !== two || one !== was) bad++;
  console.log(k.padEnd(7), 'text and zip', a.toFixed(1), 'ms, unpacking', all.toFixed(1), 'ms in', n, 'steps, longest', worst.toFixed(2), 'ms', one === two && one === was ? '| same numbers' : '| NOT THE SAME');
}
process.exit(bad);
