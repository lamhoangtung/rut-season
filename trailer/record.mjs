// Films the shots of the trailer out of the game itself, frame by frame with a fixed clock, and writes down every sound the game asks for.
//   node record.mjs <shot,shot|all> [stills]     stills=6: six frames of each shot on one sheet instead of the film
//   node record.mjs serve                        keeps one page open: GET /?shots=a,b&stills=6 (shots.js is read again every time)
// OUT=<folder> SIZE=1920x1080 FPS=60 AA=4. CHROME=<browser>, or CDP=<address of a running one, on a machine with a graphics card> and PAGE=<port>
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { execFileSync } from 'child_process';
const here = import.meta.dirname, GAME = process.env.GAME || here + '/../game', OUT = process.env.OUT || here + '/../out/trailer', FF = process.env.FFMPEG || 'ffmpeg', need = createRequire((process.env.PW || here + '/../tests') + '/x.js');
const [cw, ch] = (process.env.SIZE || '1920x1080').split('x').map(Number), FPS = +(process.env.FPS || 60), T = { html: 'text/html', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png', json: 'application/json' };
fs.mkdirSync(OUT, { recursive: true }); const three = path.dirname(need.resolve('three')) + '/..';
const site = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/lib/') ? three + '/build/' + u.slice(5) : u.startsWith('/jsm/') ? three + '/examples/jsm/' + u.slice(5) : path.join(GAME, u.replace(/^\/game\//, '')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); });
await new Promise(ok => site.listen(+(process.env.PAGE || 0), '127.0.0.1', ok));
const cdn = 'https://cdn.jsdelivr.net/npm/three@0.170.0/', html = fs.readFileSync(GAME + '/index.html', 'utf8').replace(cdn + 'build/three.module.min.js', '/lib/three.module.js').replace(cdn + 'examples/jsm/', '/jsm/');
const { chromium } = need('playwright-core');
const b = process.env.CDP ? await chromium.connectOverCDP(process.env.CDP) : await chromium.launch({ headless: true, executablePath: process.env.CHROME || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const p = await (await b.newContext({ viewport: { width: cw, height: ch }, deviceScaleFactor: 1 })).newPage();
let log = [], dir = '', n = 0; const say = (...a) => { log.push(a.join(' ')); console.log(...a); };
p.on('pageerror', e => say('ERROR', e.message.slice(0, 400))); p.on('console', m => { const t = m.text(); if (t.startsWith('>')) say(t.slice(0, 500)); else if (m.type() === 'error') say('CONSOLE', t.slice(0, 300)); });
await p.exposeFunction('keep', d => fs.promises.writeFile(`${dir}/${String(n++).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
await p.route('**/game/play.html*', r => r.fulfill({ contentType: 'text/html', body: html }));
const t0 = Date.now(); await p.goto(`http://127.0.0.1:${site.address().port}/game/play.html?test=1`); await p.waitForFunction('window.__game?.ready', null, { timeout: 280000 });
await p.evaluate(async () => {
  const G = __game; await G.guests(); await G.traffic?.ready; G.input.bot = {}; G.play(); G.pr = 1; G.size();
  const vu = G.view.update.bind(G.view); G.view.update = (...a) => { vu(...a); window.__cam?.(); };
  // left and right are where the trailer's camera sees them
  G.view.pan = q => { const e = G.cam.matrixWorldInverse.elements, x = e[0] * q.x + e[4] * (q.y || 0) + e[8] * q.z + e[12], z = e[2] * q.x + e[6] * (q.y || 0) + e[10] * q.z + e[14]; return Math.max(-1, Math.min(1, (0.8 * x) / (Math.hypot(x, z) + 1.5))); };
  // every call from the game to its sounds: [seconds, name, arguments]. An animal becomes {id, s, kind, bull}
  const S = G.snd, ids = new Map(), plain = v => { if (!v || typeof v !== 'object') return typeof v === 'function' ? null : v; if (v.e || v.group) { if (!ids.has(v)) ids.set(v, ids.size + 1); return { id: ids.get(v), s: v.s, kind: v.kind, bull: v.bull }; } return Object.fromEntries(Object.entries(v).filter(([, x]) => typeof x !== 'function' && typeof x !== 'object')); };
  let deep = 0; const no = /^(constructor|tick|hear|start|load|prepare|want|known|take|buffer|catchUp|wake|sleep|mute|music|after|room|sweep|dip|blow|who|pick|bugleShape|ahead|birds|loop|hollow|mood|chime)$/;
  for (const k of Object.getOwnPropertyNames(Object.getPrototypeOf(S))) { const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(S), k); if (no.test(k) || typeof d.value !== 'function') continue; S[k] = (...a) => { if (!deep && window.__heard) window.__heard.calls.push([+window.__t.toFixed(3), k, a.map(plain)]); deep++; try { return d.value.apply(S, a); } finally { deep--; } }; }
  const tk = S.tick; S.tick = (raw, st) => { tk.call(S, raw, st); if (window.__heard) window.__state = { ...st }; };
});
say('ready', ((Date.now() - t0) / 1000).toFixed(0), 's');
async function record(name, stills) {
  dir = `${OUT}/${name}${stills ? '_s' : ''}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); n = 0; const t = Date.now(), src = fs.readFileSync(here + '/shots.js', 'utf8');
  const { info, heard } = await p.evaluate(async ([src, name, FPS, stills, aa]) => {
    const G = __game; window.__t = 0; window.__heard = null;
    // the same shot comes out the same every time
    let q = 11; for (const c of name) q = (q * 31 + c.charCodeAt(0)) | 0; Math.random = () => { q = (q + 0x6d2b79f5) | 0; let t = Math.imul(q ^ (q >>> 15), 1 | q); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    const kit = new Function('G', 'return ' + src)(G), C = kit.shots[name]; if (!C) throw Error('no shot ' + name);
    kit.fresh(); G.screen.samples = stills ? 0 : aa; G.pr = stills ? 0.5 : 1; G.size(); const t0 = performance.now(), f = (await C.set(kit)) || (() => {}), N = Math.round(C.secs * FPS), v = document.querySelector('#view canvas'), t1 = performance.now();
    window.__heard = { secs: C.secs, calls: [], state: [], sky: { ...G.world.now }, wind: { ...G.world.wind } }; G.render(); // shaders that are met for the first time
    const every = stills ? Math.max(1, Math.floor(N / stills)) : 1, jobs = [];
    for (let i = 0; i < N; i++) {
      window.__t = i / FPS; f(i / FPS); const sub = Math.max(1, Math.round(60 / FPS)); for (let k = 0; k < sub; k++) { window.__t = (i + k / sub) / FPS; G.tick(1 / FPS / sub); }
      if (i % Math.max(1, FPS / 30) === 0) window.__heard.state.push(window.__state);
      if (i % every) continue; if (stills && i / every >= stills) continue; G.render(); jobs.push(window.keep(v.toDataURL('image/jpeg', 0.95))); if (jobs.length > 3) await jobs.shift();
    }
    await Promise.all(jobs); const heard = window.__heard; window.__heard = null; kit.fresh(); return { info: [N, v.width, v.height, Math.round(t1 - t0), Math.round(performance.now() - t1)], heard };
  }, [src, name, FPS, stills, +(process.env.AA || 4)]);
  if (!n) throw Error('no frames');
  if (stills) execFileSync(FF, ['-v', 'error', '-y', '-i', dir + '/%04d.jpg', '-vf', `scale=800:-2,tile=2x${Math.ceil(n / 2)}:padding=4`, '-frames:v', '1', '-q:v', '3', `${OUT}/${name}.jpg`]);
  else execFileSync(FF, ['-v', 'error', '-y', '-framerate', String(FPS), '-i', dir + '/%04d.jpg', '-c:v', 'libx264', '-preset', 'fast', '-threads', '3', '-crf', '14', '-pix_fmt', 'yuv420p', '-an', `${OUT}/${name}.mp4`]);
  fs.writeFileSync(`${OUT}/${name}.json`, JSON.stringify(heard)); const c = {}; for (const [, k] of heard.calls) c[k] = (c[k] || 0) + 1;
  say(name, n, 'frames', JSON.stringify(info), ((Date.now() - t) / 1000).toFixed(0), 's | sounds', JSON.stringify(c));
}
const many = async (list, stills) => { for (const c of list) try { await record(c, stills); } catch (e) { say('FAILED', c, e.message.slice(0, 500)); } };
const all = () => fs.readFileSync(here + '/shots.js', 'utf8').match(/^  \/\/ SHOTS: (.*)$/m)[1].trim().split(' ');
const [, , what = 'all', stills = 0] = process.argv, end = async () => { await p.close(); if (!process.env.CDP) await b.close(); process.exit(0); };
if (what === 'serve') http.createServer(async (q, r) => { const u = new URL(q.url, 'http://x').searchParams; if (u.get('quit')) { r.end('bye\n'); return end(); } log = []; const l = u.get('shots') || ''; await many(l === 'all' ? all() : l.split(',').filter(Boolean), +(u.get('stills') || 0)); r.end(log.join('\n') + '\n'); }).listen(+(process.env.PORT || 7790), '127.0.0.1');
else { await many(what === 'all' ? all() : what.split(','), +stills); await end(); }
