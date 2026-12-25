import { registerHooks } from 'module'; import { pathToFileURL, fileURLToPath } from 'url'; import path from 'path'; import { gamePath } from './serve.mjs';
// 'three' comes from tests/node_modules; every file of the game goes through gamePath, so with LANE=<lane> the relative imports
// inside a module also get your own files live and everybody else's from the last good state
const dirs = [path.resolve(import.meta.dirname, '../game') + '/', (process.env.BASE || path.join(import.meta.dirname, 'base')).replace(/\/?$/, '/')];
registerHooks({ resolve(s, c, n) { if (s === 'three') return { url: pathToFileURL(import.meta.dirname + '/node_modules/three/build/three.module.js').href, shortCircuit: true }; const r = n(s, c); if (r.url?.startsWith('file:')) { const f = fileURLToPath(r.url), d = dirs.find(d => f.startsWith(d)); if (d) return { ...r, url: pathToFileURL(gamePath(f.slice(d.length))).href }; } return r; } });
