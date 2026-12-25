import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module';
const root = path.resolve(import.meta.dirname, '..'), lib = path.join(import.meta.dirname, 'node_modules/three/build'), jsm = path.join(import.meta.dirname, 'node_modules/three/examples/jsm');
const T = { html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', jpg: 'image/jpeg', png: 'image/png', css: 'text/css', json: 'application/json', glb: 'model/gltf-binary' };
// LANE=<name> in the environment: files that lane owns (tests/lanes.json) come from the working copy, everything else from the last
// good state in $BASE, so somebody else's half-finished file never breaks your run. Without LANE everything is live.
const lane = process.env.LANE, own = lane ? JSON.parse(fs.readFileSync(path.join(import.meta.dirname, 'lanes.json')))[lane] : null, BASE = process.env.BASE || path.join(root, 'tests/base');
if (lane && !own) throw Error('unknown lane ' + lane);
export const gamePath = rel => { if (!own) return path.join(root, 'game', rel); const mine = own.some(o => o.endsWith('/') ? rel.startsWith(o) : rel === o) || (process.env.ALSO || '').split(',').includes(rel), b = path.join(BASE, rel); return mine || !fs.existsSync(b) ? path.join(root, 'game', rel) : b; };
export const serve = (port = +(process.env.SPORT || 0)) => new Promise(ok => { const s = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]); const f = u.startsWith('/lib/') ? path.join(lib, u.slice(5)) : u.startsWith('/jsm/') ? path.join(jsm, u.slice(5)) : u.startsWith('/game/') ? gamePath(u.slice(6)) : path.join(root, u); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); }).listen(port, '127.0.0.1', () => ok({ port: s.address().port, close: () => s.close() })); });
export async function open(url, vp = { width: 800, height: 600 }, opt = {}) {
  const require = createRequire((process.env.PW || import.meta.dirname) + '/x.js'), { chromium } = require('playwright-core'); const b = process.env.CDP ? await chromium.connectOverCDP(process.env.CDP) : await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: vp, ...opt })).newPage(); p.on('console', m => { if (/error|warn/.test(m.type()) && !/GPU stall|swiftshader|favicon|Automatic fallback/i.test(m.text())) console.log('[page]', m.text().slice(0, 600)); }); p.on('pageerror', e => console.log('[pageerror]', e.message)); await p.goto(url); return { b, p };
}
export const save = (f, d) => fs.writeFileSync(f, Buffer.from(d.split(',')[1], 'base64'));
// the real game page in test mode; gives up as soon as the page reports an error instead of waiting for a timeout
export async function game(vp, opt = {}) {
  const s = await serve(), html = fs.readFileSync(gamePath('index.html'), 'utf8').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, '/lib/three.module.js').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/examples\/jsm\//, '/jsm/'), { b, p } = await open('about:blank', vp, opt), errors = [];
  let fail; const bad = new Promise((_, j) => { fail = j; }); bad.catch(() => {}); p.on('pageerror', e => { errors.push(e.message); fail(e); }); p.on('console', m => { if (m.type() === 'error') { errors.push(m.text()); fail(Error(m.text().slice(0, 300))); } });
  await p.route('**/game/play.html*', r => r.fulfill({ contentType: 'text/html', body: html })); const end = async () => { await b.close(); s.close(); };
  const load = async () => { await p.goto(`http://127.0.0.1:${s.port}/game/play.html?test=1`); await Promise.race([p.waitForFunction('window.__game?.ready', null, { timeout: 180000 }), bad]); }; try { await load(); } catch (e) { console.log('LOAD FAILED', e.message); await end(); process.exit(1); } return { p, b, load, end, errors };
}
