// Loader for sim.mjs: the game's own modules run in Node. 'three' becomes the real library with the graphics card left out, and every
// module of the game comes from gamePath(), so LANE= and ALSO= work the same way as in the browser tests.
import { registerHooks } from 'module'; import { pathToFileURL, fileURLToPath } from 'url'; import path from 'path'; import { gamePath } from './serve.mjs';
const here = import.meta.dirname, live = path.join(here, '../game') + '/', base = (process.env.BASE || path.join(here, 'base')) + '/';
const swap = { 'js/screen.js': path.join(here, 'sim-screen.mjs'), ...JSON.parse(process.env.STUBS || '{}') }; // {"js/court.js": "/path/stub.js"}
registerHooks({ resolve(s, c, n) {
  if (s === 'three') return { url: pathToFileURL(c.parentURL?.endsWith('/sim-three.mjs') ? path.join(here, 'node_modules/three/build/three.module.js') : path.join(here, 'sim-three.mjs')).href, shortCircuit: true };
  if (s.startsWith('.') && c.parentURL?.startsWith('file:')) { const f = path.resolve(path.dirname(fileURLToPath(c.parentURL)), s), rel = f.startsWith(live) ? f.slice(live.length) : f.startsWith(base) ? f.slice(base.length) : null; if (rel) return { url: pathToFileURL(swap[rel] || gamePath(rel)).href, shortCircuit: true }; }
  return n(s, c); } });
