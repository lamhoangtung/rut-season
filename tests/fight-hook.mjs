// Loads the game's modules in Node the way serve.mjs serves them to a browser: with LANE set, every file comes from its owner's
// working copy or from the last good state, also when one module imports another.   node --import ./fight-hook.mjs <test>.mjs
import { registerHooks } from 'module';
import path from 'path';
import { pathToFileURL, fileURLToPath } from 'url';
import { gamePath } from './serve.mjs';
const three = pathToFileURL(import.meta.dirname + '/node_modules/three/build/three.module.js').href,
  roots = [path.resolve(import.meta.dirname, 'base'), path.resolve(import.meta.dirname, '../game')];
registerHooks({
  resolve(s, c, next) {
    if (s === 'three') return { url: three, shortCircuit: true };
    const r = next(s, c);
    if (r.url.startsWith('file:')) {
      const f = fileURLToPath(r.url),
        root = roots.find(q => f.startsWith(q + path.sep));
      if (root && !f.includes('node_modules')) return { ...r, url: pathToFileURL(gamePath(path.relative(root, f))).href, format: 'module' };
    }
    return r;
  },
});
