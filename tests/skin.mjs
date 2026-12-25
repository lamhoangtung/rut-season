// LANE=skin ./slot.sh node skin.mjs <out folder> <scene,scene,...> [w h] [phone]: contact sheets of the coat, wounds and effects.
// Scenes are functions in skin-scenes.js; all of them run in one page, so several cost little more than one.
import { serve, open, gamePath } from './serve.mjs';
import fs from 'fs';
const [, , out, names, w = 900, h = 700, tier] = process.argv,
  src = fs.readFileSync(new URL('./skin-scenes.js', import.meta.url), 'utf8');
fs.mkdirSync(out, { recursive: true });
const s = await serve(),
  html = fs
    .readFileSync(gamePath('index.html'), 'utf8')
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/build\/three\.module\.min\.js/, '/lib/three.module.js')
    .replace(/https:\/\/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/examples\/jsm\//, '/jsm/'),
  { b, p } = await open('about:blank', { width: +w, height: +h });
p.on('console', m => m.type() === 'log' && console.log(m.text()));
await p.route('**/game/play.html*', r => r.fulfill({ contentType: 'text/html', body: html }));
const t0 = Date.now();
await p.goto(`http://127.0.0.1:${s.port}/game/play.html?test=1${tier ? '&tier=' + tier : ''}`);
await p.waitForFunction('window.__game?.ready', null, { timeout: 60000 });
await p.addScriptTag({ content: src });
console.log('loaded', ((Date.now() - t0) / 1000).toFixed(1), 's');
for (const n of names.split(',')) {
  const t = Date.now(),
    u = await p.evaluate(n => window.runScene(n), n).catch(e => (console.log(n, 'FAILED', e.message.slice(0, 400)), null));
  if (u) fs.writeFileSync(`${out}/${n}.jpg`, Buffer.from(u.split(',')[1], 'base64'));
  console.log(n, ((Date.now() - t) / 1000).toFixed(1), 's');
}
console.log(
  await p.evaluate(() => {
    const G = __game,
      i = G.renderer.info;
    return `programs ${i.programs.length}, calls ${i.render.calls}, broken programs ${i.programs.filter(q => !G.renderer.getContext().getProgramParameter(q.program, 35714)).length}`;
  }),
);
await b.close();
s.close();
process.exit(0);
