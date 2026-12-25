// Like three-hook.mjs, and every import between the game's own files is sent through gamePath too: with LANE set, a lane's file
// that imports somebody else's gets the last good state of it, exactly as the page does.
import { registerHooks } from 'module';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { gamePath } from './serve.mjs';
const three = pathToFileURL(import.meta.dirname + '/node_modules/three/build/three.module.js').href,
  roots = [path.resolve(import.meta.dirname, '../game'), process.env.BASE || path.resolve(import.meta.dirname, 'base')];
registerHooks({
  resolve(s, c, next) {
    if (s === 'three') return { url: three, shortCircuit: true };
    const r = next(s, c);
    if (r.url.startsWith('file:')) {
      const f = fileURLToPath(r.url),
        root = roots.find(d => f.startsWith(d + '/'));
      if (root && !f.includes('node_modules')) return { ...r, url: pathToFileURL(gamePath(path.relative(root, f))).href };
    }
    return r;
  },
});
