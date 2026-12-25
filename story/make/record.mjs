// Records the moving pictures of the story page from the game itself, frame by frame, with a fixed clock.
//   slot.sh node record.mjs <clip,clip|all> [stills]      GAME=<folder with index.html> OUT=<folder> FPS=24 SIZE=960x540
//   stills=6 takes six evenly spaced frames of each clip as one sheet instead of the film
//   slot.sh node record.mjs serve                          keeps one page open: GET /?clips=a,b&stills=6 (clips.js is read again every time)
import http from 'http'; import fs from 'fs'; import path from 'path'; import { createRequire } from 'module'; import { execFileSync } from 'child_process';
const here = import.meta.dirname, W = process.env.W || here + '/../..', GAME = process.env.GAME || W + '/game', OUT = process.env.OUT || here + '/../media', TMP = (process.env.S || '/tmp') + '/story/frames', FF = process.env.FFMPEG || 'ffmpeg';
const [cw, ch] = (process.env.SIZE || '960x540').split('x').map(Number), FPS = +(process.env.FPS || 24), T = { html: 'text/html', js: 'text/javascript', jpg: 'image/jpeg', png: 'image/png', json: 'application/json', css: 'text/css' };
const three = W + '/tests/node_modules/three';
const site = http.createServer((q, r) => { const u = decodeURIComponent(q.url.split('?')[0]), f = u.startsWith('/lib/') ? three + '/build/' + u.slice(5) : u.startsWith('/jsm/') ? three + '/examples/jsm/' + u.slice(5) : path.join(GAME, u.replace(/^\/game\//, '')); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[f.split('.').pop()] || 'application/octet-stream' }); r.end(d); }); });
await new Promise(ok => site.listen(0, '127.0.0.1', ok));
const html = fs.readFileSync(GAME + '/index.html', 'utf8').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, '/lib/three.module.js').replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/examples\/jsm\//, '/jsm/');
const { chromium } = createRequire((process.env.PW || W + '/tests') + '/x.js')('playwright-core');
const b = await chromium.launch({ headless: true, executablePath: process.env.CHROME, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }), p = await (await b.newContext({ viewport: { width: cw, height: ch }, deviceScaleFactor: 2 })).newPage();
let log = [], dir = '', n = 0; const say = (...a) => { log.push(a.join(' ')); console.log(...a); };
p.on('pageerror', e => say('ERROR', e.message.slice(0, 400))); p.on('console', m => { const t = m.text(); if (t.startsWith('>')) say(t.slice(0, 500)); else if (m.type() === 'error') say('CONSOLE', t.slice(0, 300)); });
await p.exposeFunction('keep', d => fs.writeFileSync(`${dir}/${String(n++).padStart(4, '0')}.jpg`, Buffer.from(d.split(',')[1], 'base64')));
await p.route('**/game/play.html*', r => r.fulfill({ contentType: 'text/html', body: html }));
const t0 = Date.now(); await p.goto(`http://127.0.0.1:${site.address().port}/game/play.html?test=1`); await p.waitForFunction('window.__game?.ready', null, { timeout: 280000 });
await p.evaluate(async () => { const G = __game; await G.guests(); G.input.bot = {}; G.play(); G.pr = 1; G.size(); const vu = G.view.update.bind(G.view); G.view.update = (...a) => { vu(...a); window.__cam?.(); }; });
if (process.env.AA) await p.evaluate(a => { window.__aa = +a; }, process.env.AA);
say('ready', ((Date.now() - t0) / 1000).toFixed(0), 's');
async function record(name, stills) {
  dir = `${TMP}/${name}${stills ? '_s' : ''}`; fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true }); n = 0; const t = Date.now(), clips = fs.readFileSync(here + '/clips.js', 'utf8');
  const info = await p.evaluate(async ([src, name, FPS0, stills]) => {
    const G = __game, r = G.me.rig, B = G.input.bot, S = G.story, cam = G.cam, X = h => ({ x: h.e.rig.pos.x * h.s, y: h.e.rig.pos.y * h.s, z: h.e.rig.pos.z * h.s, yaw: h.e.rig.yaw }), print = (...a) => console.log('>', ...a.map(v => (typeof v === 'string' ? v : JSON.stringify(v))));
    const go = (t, f, hz = 30) => { for (let i = 0; i < Math.round(t * hz); i++) f?.(i / hz), G.tick(1 / hz); };
    const eye = (x, y, z, tx, ty, tz, fov) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(x, Math.max(y, G.height(x, z) + 0.25), z); cam.lookAt(tx, ty, tz); };
    // beside an animal: yaw from its nose, distance, height of the eye and of the point it looks at
    const aim = (o, dist, yaw, up = 1.2, fov = 34, look = 1, ahead = 0) => { window.__cam = () => { const q = typeof o === 'function' ? o() : o.e ? X(o) : o, a = (q.yaw || 0) + yaw, g = q.y ?? G.height(q.x, q.z), tx = q.x + Math.sin(q.yaw || 0) * ahead, tz = q.z + Math.cos(q.yaw || 0) * ahead; eye(tx + Math.sin(a) * dist, g + up, tz + Math.cos(a) * dist, tx, g + look, tz, fov); }; };
    const bot = o => { for (const k in B) delete B[k]; Object.assign(B, o || {}); };
    const put = (x, z, yaw) => { r.place(x, z, yaw); G.view.yaw = yaw + Math.PI; G.view.snap(); };
    const fresh = () => { window.__hid?.forEach(m => (m.visible = true)); window.__hid = []; bot(); G.auto = null; window.__cam = null; if (r.mode === 'act') r.stopAct?.(); G.view.skip?.(); };
    const lawn = { x: -12, z: -9 }, air = (hour, fog = 0.15, cloud = 0.2, wind = 0.25, snow = 0, green = 0, rain = 0) => G.world.set({ hour, fog, cloud, wind, rain, snow, green }, 0);
    const place = (h, x, z, yaw) => { h.away = false; h.e.rig.place(x / h.s, z / h.s, yaw); }, clearing = (d = 26, q = r.pos) => { for (const h of G.all) if (Math.hypot(X(h).x - q.x, X(h).z - q.z) < d) place(h, X(h).x + 40, X(h).z + 34, 1); };
    const head = (o, dist, yaw, up = 0, fov = 34, back = 0.2, drop = 0) => { window.__cam = () => { const g = o.e ? o.e.rig : r, q = (o.e || G.me).headPoint(0, 0.25, 0), y0 = g.yaw, a = y0 + yaw, x = q.x - Math.sin(y0) * back, y = q.y - drop, z = q.z - Math.cos(y0) * back; eye(x + Math.sin(a) * dist, y + up, z + Math.cos(a) * dist, x, y, z, fov); }; };
    const bare = on => { window.__hid?.forEach(m => (m.visible = true)); window.__hid = []; if (on) G.me.group.parent.children.forEach(m => { if (m.renderOrder >= 1 && m.renderOrder < 4 && m.visible) { window.__hid.push(m); m.visible = false; } }); };
    const kind = k => G.wild.all.find(h => h.kind === k && !h.dead);
    const kit = { head, bare, kind, lawn, air, place, clearing, G, r, S, X, go, eye, aim, bot, put, fresh, print, cam, near: (l, q = r.pos) => l.filter(h => !h.away && !h.dead).sort((a, b) => Math.hypot(X(a).x - q.x, X(a).z - q.z) - Math.hypot(X(b).x - q.x, X(b).z - q.z)) };
    fresh(); const C = new Function('return ' + src)()[name]; if (!C) throw Error('no clip ' + name);
    const FPS = FPS0, one = C.still && !stills; G.screen.samples = stills ? 0 : one ? 4 : +(window.__aa ?? 4); G.pr = stills ? 0.6 : one ? C.pr || (innerWidth > 1200 ? 1.2 : 1.5) : 1; G.size(); const t = performance.now(), f = (await C.set(kit)) || (() => {}), N = C.still ? 1 : Math.round(C.secs * FPS), v = document.querySelector('#view canvas'); const t1 = performance.now();
    G.render(); // shaders that are met for the first time
    const every = stills ? Math.max(1, Math.floor(N / stills)) : 1;
    for (let i = 0; i < N; i++) { f(i / FPS); G.tick(0.5 / FPS); G.tick(0.5 / FPS); if (i % every) continue; if (stills && i / every >= stills) break; G.render(); await keep(v.toDataURL('image/jpeg', 0.94)); }
    fresh(); return [N, v.width, v.height, Math.round(t1 - t), Math.round(performance.now() - t1), !!C.still, FPS];
  }, [clips, name, FPS, stills]);
  if (!n) throw Error('no frames');
  if (stills) execFileSync(FF, ['-v', 'error', '-y', '-i', dir + '/%04d.jpg', '-vf', `scale=640:-2,tile=3x${Math.ceil(n / 3)}:padding=4`, '-frames:v', '1', '-q:v', '3', `${TMP}/${name}.jpg`]);
  else if (info[5]) execFileSync(FF, ['-v', 'error', '-y', '-i', dir + '/0000.jpg', '-q:v', '4', `${OUT}/${name}.jpg`]);
  else { const crf = process.env.CRF || '26'; execFileSync(FF, ['-v', 'error', '-y', '-framerate', info[6], '-i', dir + '/%04d.jpg', '-c:v', 'libx264', '-preset', 'slow', '-threads', '2', '-crf', crf, '-maxrate', process.env.MAXRATE || '3200k', '-bufsize', '6400k', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', '-an', `${OUT}/${name}.mp4`]); execFileSync(FF, ['-v', 'error', '-y', '-i', `${dir}/${String(Math.floor(n * 0.35)).padStart(4, '0')}.jpg`, '-q:v', '5', `${OUT}/${name}.jpg`]); }
  say(name, n, 'frames', JSON.stringify(info), ((Date.now() - t) / 1000).toFixed(0), 's');
}
const many = async (list, stills) => { for (const c of list) try { await record(c, stills); } catch (e) { say('FAILED', c, e.message.slice(0, 500)); } };
const all = () => Object.keys(new Function('return ' + fs.readFileSync(here + '/clips.js', 'utf8'))());
const [, , what = 'all', stills = 0] = process.argv;
if (what === 'serve') http.createServer(async (q, r) => { const u = new URL(q.url, 'http://x').searchParams; if (u.get('quit')) { r.end('bye\n'); await b.close(); process.exit(0); } log = []; if (u.get('look')) { try { const { look } = await import('./look.mjs?' + Date.now()); await look(b, process.env.S + '/story', u.get('look').split(','), say); } catch (e) { say('FAILED look', e.message.slice(0, 600)); } return r.end(log.join('\n') + '\n'); } await many((u.get('clips') || '').split(',').filter(Boolean), +(u.get('stills') || 0)); r.end(log.join('\n') + '\n'); }).listen(+(process.env.PORT || 7790), '127.0.0.1');
else { await many(what === 'all' ? all() : what.split(','), +stills); await b.close(); site.close(); process.exit(0); }
