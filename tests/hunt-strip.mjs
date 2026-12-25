// Strips of the hunters' gaits, postures and bites, without a browser:
//   LANE=hunters DRAW=… node --no-warnings --import ./three-hook.mjs hunt-strip.mjs <out.jpg> wolf trot gallop …     (COAT=grey, HAIR=1 for the long fur, CLAY=1)
import fs from 'fs';
import path from 'path';
import * as THREE from 'three';
import { seed } from './rig.mjs';
import { load, Film } from './hunt-draw.mjs';
import { gamePath } from './serve.mjs';
import { pathToFileURL } from 'url';
const [, , out, who, ...sets] = process.argv,
  at = f => pathToFileURL(gamePath(f)).href,
  A = path.dirname(gamePath(`assets/hunters/${who}-mesh.js`)) + '/',
  coat = process.env.COAT || (who === 'wolf' ? 'grey' : 'brown'),
  M = await import(at(`assets/hunters/${who}-mesh.js`)),
  { BeastRig } = await import(at('js/beast-rig.js')),
  body = await import(at(`js/${who}-body.js`)),
  spec = body[who.toUpperCase()],
  pic = f => (fs.existsSync(A + f) ? A + f : A + f.replace(/^[a-z]+/, f.includes('normal') ? 'wolf' : 'grey')), // not painted yet: any picture will do for clay
  model = load(M, { color: pic(coat + '_color.webp'), normal: pic(who + '_normal.webp'), furK: 0.55 });
if (process.env.HAIR) {
  const { tufts, lockPicture } = await import(at('js/beast-fur.js')),
    b = model.parts.find(p => p.name === 'body'),
    g = new THREE.BufferGeometry(),
    put = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(a, s));
  put('position', b.skin.v, 3),
    put('normal', b.nr, 3),
    put('fur', b.fur, 4),
    put('uv', b.uv, 2),
    put('color', new Float32Array(b.n * 3).fill(1), 3),
    put('skinIndex', Uint16Array.from(b.skin.k), 4),
    put('skinWeight', b.skin.w, 4);
  g.setIndex(new THREE.BufferAttribute(b.lists[0], 1));
  model.locks = tufts(g, +(process.env.N || 3600), {
    ...spec.fur,
    not: M.META.joints.flatMap((j, i) => (/^(jaw|lip|nos|tongue|throat)/.test(j[0]) ? [i] : [])),
  });
  model.lockPic = lockPicture();
}
export const rig = o => new BeastRig(M.META, spec, { ground: () => 0, ...o });
const id = { dir: null, speed: 0 },
  go = v => ({ dir: 0, speed: v }),
  side = { from: [11, 1.05, 0.3], to: [0, 0.85, 0.1], fov: 16 },
  tall = { from: [11, 1.4, 0.3], to: [0, 1.3, -0.1], fov: 19 },
  q = { from: [4.6, 1.5, 6.5], to: [0, 0.95, 0.1], fov: 20 },
  back = { from: [-4.5, 1.6, -6], to: [0, 0.8, 0], fov: 20 },
  be = o => r => Object.assign(r.be, o),
  rep = (n, d, i, v) => Array.from({ length: n }, () => [d, i, null, v]);
// each cell: seconds since the last one, input, what is done first, view
const S = {
  stand: [
    [1.5, id, null, side],
    [0.01, id, null, q],
    [0.01, id, null, back],
    [0.01, id, null, { from: [0, 1.3, 8], to: [0, 0.95, 0], fov: 16 }],
  ],
  face: [
    [1.5, id, r => (r.alert = 1), { from: [3.4, 1.55, 1.1], to: [0, 1.4, 1.1], fov: 16 }],
    [0.01, id, null, { from: [1.9, 1.75, 3.6], to: [0, 1.42, 1.1], fov: 16 }],
    [0.01, id, null, { from: [0, 1.55, 4.4], to: [0, 1.42, 1.1], fov: 13 }],
    [0.01, id, null, { from: [1.1, 1.62, 2.4], to: [0.04, 1.5, 1.2], fov: 11 }],
  ],
  walk: [[3, go(1.7), null, side], ...rep(7, 0.12, go(1.7), side)],
  trot: [[3, go(4.6), null, side], ...rep(7, 0.075, go(4.6), side)],
  gallop: [[4, go(13), null, side], ...rep(11, 0.036, go(13), side)],
  sprint: [[5, go(17.5), null, side], ...rep(11, 0.034, go(17.5), side)],
  stalk: [
    [1, id, be({ stalk: 1 }), side],
    [2, go(0.9), null, side],
    [0.3, go(0.9), null, side],
    [0.01, go(0.9), null, q],
  ],
  sit: [
    [1, id, be({ sit: 1 }), side],
    [0.3, id, null, side],
    [0.4, id, null, side],
    [1.5, id, null, side],
    [0.01, id, null, q],
    [0.01, id, null, back],
    [0.25, id, be({ sit: 0 }), side],
    [1.6, id, null, side],
  ],
  lie: [
    [0.4, id, be({ lie: 1 }), side],
    [0.5, id, null, side],
    [0.5, id, null, side],
    [2.5, id, null, side],
    [0.01, id, null, q],
    [0.01, id, null, back],
    [0.5, id, be({ lie: 0 }), side],
    [1.6, id, null, side],
  ],
  howl: [
    [1, id, be({ howl: 1 }), side],
    [1.6, id, null, side],
    [0.01, id, null, q],
    [1, id, be({ sit: 1 }), side],
    [2, id, null, side],
    [0.01, id, null, { from: [3, 1.6, 4], to: [0, 1.1, 0.5], fov: 24 }],
  ],
  snarl: [
    [1.2, id, be({ snarl: 1, stalk: 0.5 }), side],
    [0.01, id, null, q],
    [0.01, id, null, { from: [2.2, 1.2, 3.4], to: [0, 1.0, 1], fov: 22 }],
    [0.01, id, null, { from: [0.2, 1.1, 4.2], to: [0, 1.0, 1], fov: 17 }],
  ],
  eat: [
    [2.5, id, be({ eat: 1 }), side],
    [0.5, id, null, side],
    [0.01, id, null, q],
    [0.7, id, null, side],
  ],
  sniff: [
    [2, go(1), be({ sniff: 1 }), side],
    [0.5, go(1), null, q],
  ],
  tuck: [
    [4, go(12), be({ tuck: 1 }), side],
    [0.1, go(12), null, side],
    [0.1, go(12), null, back],
  ],
  bite: [[1.5, id, be({ stalk: 0.6, snarl: 1 }), side], [0.01, id, r => r.attack({ kind: 'bite', side: 1 }), side], ...rep(10, 0.07, id, side)],
  lunge: [[3, go(11), null, side], [0.01, go(11), r => r.attack({ kind: 'lunge', side: 1 }), side], ...rep(10, 0.085, go(11), side)],
  feint: [[1.5, id, be({ stalk: 0.6, snarl: 1 }), side], [0.01, id, r => r.attack({ kind: 'feint', side: 1 }), side], ...rep(6, 0.1, id, side)],
  hurt: [[1, id, null, side], [0.08, id, r => r.knock(0.9, 0.3, 0.7, false, 'flank'), side], ...rep(6, 0.13, id, side)],
  bowled: [[1, id, null, q], [0.1, id, r => r.knock(1, 0, 1.1, false, 'flank'), q], ...rep(10, 0.23, id, q)],
  thrown: [[2, go(6), null, q], [0.1, id, r => r.knock(1, 0.3, 1.8, false, 'flank'), q], ...rep(10, 0.25, id, q)],
  die: [
    [1, id, null, q],
    [0.2, id, r => r.die(1, 0), q],
    ...rep(8, 0.2, id, q),
    [2, id, null, q],
    [0.01, id, null, { from: [2, 5, 1], to: [0.3, 0, 0], fov: 26 }],
  ],
  limp: [[3, go(2.5), r => (r.hurt.rf = 0.8), side], ...rep(5, 0.14, go(2.5), side)],
  // the bear's
  amble: [[3, go(3.6), null, side], ...rep(7, 0.09, go(3.6), side)],
  rear: [
    [0.5, id, be({ rear: 1 }), tall],
    [0.4, id, null, tall],
    [0.4, id, null, tall],
    [2.5, id, null, tall],
    [0.01, id, null, { from: [4.6, 1.9, 8], to: [0, 1.35, 0], fov: 24 }],
    [0.01, id, null, { from: [0, 1.7, 10], to: [0, 1.35, 0], fov: 20 }],
    [0.6, id, be({ rear: 0 }), tall],
    [0.5, id, null, tall],
    [1.5, id, null, tall],
  ],
  threat: [
    [1.2, id, be({ threat: 1 }), side],
    [0.01, id, null, q],
    [0.1, id, null, { from: [2.4, 1.2, 4.2], to: [0, 1.0, 1], fov: 22 }],
    [0.01, id, null, { from: [0.2, 1.1, 5], to: [0, 0.95, 1], fov: 17 }],
  ],
  dig: [[1.5, id, be({ dig: 1 }), side], ...rep(7, 0.09, id, side)],
  broad: [
    [1.5, id, be({ broad: 1 }), side],
    [0.01, id, null, q],
  ],
  shake: [[0.4, id, be({ shake: 1 }), q], ...rep(3, 0.07, id, q)],
  swat: [[1.5, id, be({ threat: 1 }), q], [0.01, id, r => r.attack({ kind: 'swat', side: 1 }), q], ...rep(10, 0.085, id, q)],
  swats: [[1.5, id, be({ threat: 1 }), side], [0.01, id, r => r.attack({ kind: 'swat', side: 1 }), side], ...rep(10, 0.085, id, side)],
  maul: [[3, go(11), null, side], [0.01, go(11), r => r.attack({ kind: 'maul', side: 1 }), side], ...rep(10, 0.1, go(11), side)],
  slam: [[3, go(9), null, side], [0.01, go(9), r => r.attack({ kind: 'slam', side: 1 }), side], ...rep(10, 0.08, id, side)],
  jump: [[4, go(10), null, side], [0.01, go(10), r => r.jump(), side], ...rep(8, 0.13, go(10), side)],
};
const n = Math.max(...sets.map(s => Math.min(+process.env.COLS || 6, S[s].length))),
  film = new Film(n, +(process.env.TW || 340), +(process.env.TH || 240), +(process.env.SS || 2));
for (const s of sets) {
  seed(+(process.env.SEED || 3));
  const r = rig();
  let row = 0;
  for (const [t, inp, act, v] of S[s]) {
    act?.(r);
    for (let left = t; left > 1e-6; left -= 1 / 120) r.update(Math.min(left, 1 / 120), inp);
    r.events.length = 0;
    const p = r.pos;
    film.shot([{ who: model, rig: r }], {
      ...v,
      to: [v.to[0] + p.x, v.to[1], v.to[2] + p.z],
      from: [v.from[0] + p.x, v.from[1], v.from[2] + p.z],
      strong: 0.82,
      layers: 10,
      clay: !!process.env.CLAY,
      level: +(process.env.LOD || 0),
    });
    row++;
  }
  while (row++ % n) film.tiles.push(Buffer.alloc(film.w * film.ss * film.h * film.ss * 3, 60));
}
film.save(out);
