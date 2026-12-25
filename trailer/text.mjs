// Draws the words of the trailer (text.html) as see-through pictures, one for every frame.   node text.mjs [from,to in seconds] [step]
import http from 'http'; import fs from 'fs'; import { createRequire } from 'module'; import { LONG } from './cut.js';
const here = import.meta.dirname, OUT = (process.env.OUT || here + '/../out/trailer') + '/text', FPS = +(process.env.FPS || 60), need = createRequire((process.env.PW || here + '/../tests') + '/x.js'), [a, z] = (process.argv[2] || `0,${LONG}`).split(',').map(Number), step = +(process.argv[3] || 1);
fs.mkdirSync(OUT, { recursive: true }); const site = http.createServer((q, r) => fs.readFile(here + q.url.split('?')[0], (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': q.url.endsWith('.js') ? 'text/javascript' : 'text/html' }); r.end(d); })); await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const { chromium } = need('playwright-core'), b = await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined }), N = Math.round(LONG * FPS), first = Math.round(a * FPS), end = Math.min(N, Math.round(z * FPS)); let next = first, t0 = Date.now(), n = 0, none = null;
await Promise.all([0, 1, 2, 3].map(async () => {
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } }); p.on('pageerror', e => console.log('ERROR', e.message)); await p.goto(`http://127.0.0.1:${site.address().port}/text.html`); await p.waitForFunction('window.ready');
  while (next < end) { const i = next; next += step; const any = await p.evaluate(t => window.at(t), i / FPS), f = `${OUT}/${String(i).padStart(5, '0')}.png`; if (!any && none) { fs.writeFileSync(f, none); continue; } const d = await p.screenshot({ omitBackground: true, type: 'png' }); if (!any) none = d; fs.writeFileSync(f, d); n++; }
}));
console.log(n, 'pictures,', ((Date.now() - t0) / 1000).toFixed(0), 's'); await b.close(); site.close();
