// ./slot.sh node carlab.mjs <out.jpg> <model[:variant]> <w> <h> <cols> '<yaw,dist,up,lookx,looky,lookz,fov[,yaw of the car[,js]]; …>': one car, no meadow, in the page's own light. Default: six sides
import { serve, open } from './serve.mjs'; import fs from 'fs';
const [, , out, which, w = 640, h = 400, cols = 3, views = '0.75,7.2,.7;2.4,7.2,.7;1.571,8,.3;0,7.5,.2;3.1416,7.5,.2;0.5,6.5,3.4'] = process.argv, [name, v = 0] = which.split(':');
const s = await serve(), { b, p } = await open(`http://127.0.0.1:${s.port}/tests/carlab.html`, { width: 400, height: 300 }).then(async r => r.p ? r : { p: r.page || r, b: r.b || r.browser });
p.on('console', m => /error/.test(m.type()) && console.log('[page]', m.text().slice(0, 1500))); await p.waitForFunction('window.ready', null, { timeout: 60000 });
const u = await p.evaluate(async ([name, v, w, h, cols, views]) => { const c = await lab.car(name, +v), T = views.split(';').filter(Boolean).map(s => s.split(',')), k = document.createElement('canvas'), x = k.getContext('2d'); k.width = w * cols; k.height = h * Math.ceil(T.length / cols);
  T.forEach((t, i) => { const [yaw, d, up, lx = 0, ly = 0.75, lz = 0, fov = 38, turn = 0] = t.map(Number); c.group.rotation.y = turn || 0; if (t[8]) new Function('c', 'lab', t.slice(8).join(','))(c, lab); x.drawImage(lab.shot(w, h, yaw, d, up, [lx, ly, lz], fov), w * (i % cols), h * (i / cols | 0)); }); return k.toDataURL('image/jpeg', 0.9); }, [name, v, +w, +h, +cols, views]);
fs.writeFileSync(out, Buffer.from(u.split(',')[1], 'base64')); await b.close(); s.close();
