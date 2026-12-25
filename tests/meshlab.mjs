// node meshlab.mjs <out.jpg> <w> <h> <cols> '<js or file: async body with L>'   MESHDIR=<folder> takes elk*.jpg and elk-mesh.js from there
import { serve, open, save } from './serve.mjs';
import fs from 'fs';
import path from 'path';
const [, , out, w, h, cols, src] = process.argv,
  D = process.env.MESHDIR,
  s = await serve(),
  { b, p } = await open('about:blank');
if (D)
  await p.route(/\/game\/assets\/elk[^/]*$/, r => {
    const f = path.join(D, r.request().url().split('/').pop());
    return fs.existsSync(f) ? r.fulfill({ path: f, contentType: f.endsWith('.js') ? 'text/javascript' : 'image/jpeg' }) : r.continue();
  });
await p.goto(`http://127.0.0.1:${s.port}/tests/meshlab.html`);
await p.waitForFunction('window.ready', null, { timeout: 40000 });
save(
  out,
  await p.evaluate(
    async ([src, w, h, cols]) => {
      L.w = w;
      L.h = h;
      await new (Object.getPrototypeOf(async function () {}).constructor)('L', src)(L);
      return L.sheet(cols);
    },
    [fs.existsSync(src) ? fs.readFileSync(src, 'utf8') : src, +w, +h, +cols],
  ),
);
await b.close();
s.close();
