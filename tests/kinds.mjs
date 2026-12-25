// Bull, cow and calf without a browser: [KIND=calf] node --no-warnings --import ./three-hook.mjs kinds.mjs <out.png>
// Stands and walks each of them on its own joints and prints how its hooves meet the ground.
import * as THREE from 'three';
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
import { mesh, META, Skin, rig, run, seed } from './rig.mjs';
import { Sheet, elk } from './draw.mjs';
const { KINDS } = await import(pathToFileURL(gamePath('js/elk-kinds.js')).href),
  raw = Buffer.from(mesh.DATA, 'base64'),
  ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length);
// what readPart() of elk-model.js makes, as far as it matters here
const PARTS = Object.fromEntries(
  META.parts.map(p => {
    const g = new THREE.BufferGeometry(),
      q = new Uint16Array(ab, p.p, p.n * 3),
      A = (n, a, s) => g.setAttribute(n, new THREE.BufferAttribute(a, s)),
      n8 = new Int8Array(ab, p.nr, p.n * 4),
      f8 = new Int8Array(ab, p.f, p.n * 4);
    A(
      'position',
      Float32Array.from(q, (x, i) => META.lo[i % 3] + (x / 65535) * (META.hi[i % 3] - META.lo[i % 3])),
      3,
    );
    A(
      'normal',
      Float32Array.from({ length: p.n * 3 }, (_, i) => n8[((i / 3) | 0) * 4 + (i % 3)] / 127),
      3,
    );
    A(
      'fur',
      Float32Array.from(f8, (x, i) => (x / 127) * (i % 4 === 3 ? 0.12 : 1)),
      4,
    );
    A(
      'color',
      Float32Array.from(new Uint8Array(ab, p.c, p.n * 4), x => x / 255),
      4,
    );
    A('skinIndex', new Uint16Array(new Uint8Array(ab, p.k, p.n * 4)), 4);
    A(
      'skinWeight',
      Float32Array.from(new Uint8Array(ab, p.w, p.n * 4), x => x / 255),
      4,
    );
    g.setIndex(new THREE.BufferAttribute(new Uint16Array(ab, p.i, p.t * 3), 1));
    g.userData.lod = [
      g,
      ...(p.lod || []).map(l => (l => (h => (h.setIndex(l), h))(new THREE.BufferGeometry()))(new THREE.BufferAttribute(new Uint16Array(ab, l.i, l.t * 3), 1))),
    ];
    return [p.name, g];
  }),
);
const skins = {};
for (const k in KINDS) {
  const K = KINDS[k],
    t = performance.now(),
    P = K.parts(PARTS, THREE);
  if (k !== 'bull') console.log(k, 'built in', (performance.now() - t).toFixed(0), 'ms');
  skins[k] = Object.entries(P)
    .filter(([, g]) => g)
    .map(([n, g]) => {
      const s = new Skin(n, 1);
      s.v = Float32Array.from(g.attributes.position.array);
      s.META = K.meta;
      return [n, s];
    });
}
// draw.mjs knows the bull's skin only: a rig with skins of its own is drawn with those
const world = Skin.prototype.world;
Skin.prototype.world = function (r, scale) {
  const own = r.skins?.find(([, s]) => s.n === this.n);
  return world.call(own ? own[1] : this, r, scale);
};
const out = process.argv[2],
  s = new Sheet(4, 520, 420),
  want = process.env.KIND ? [process.env.KIND] : ['bull', 'cow', 'calf'];
for (const k of want) {
  seed(3);
  const r = rig({ meta: KINDS[k].meta, cow: k !== 'bull', kind: k }),
    parts = skins[k];
  r.skins = parts;
  const low = [];
  run(r, 2, { dir: 0, speed: 0 });
  const min = () => {
    const w = parts.find(p => p[0] === 'body')[1].world(r);
    let m = 9;
    for (let i = 1; i < w.length; i += 3) if (w[i] < m) m = w[i];
    return m * 100;
  };
  const shot = (yaw, label, dist = 5.2, y = 0.95, z = 0.1) =>
    s.shot([elk(r, { parts: parts.map(p => p[0]) })], { at: [r.pos.x, y, r.pos.z + z], dist, yaw: r.yaw + yaw, up: 0.15, fov: 30, label });
  low.push(min());
  shot(1.57, k);
  shot(0.6, k + ' 3/4');
  const h = r.P[r.ix.head];
  shot(1.2, 'head', 2.2, h.y - 0.1, h.z - r.pos.z + 0.12);
  // CLOSE=1: throat and nape, where a slim neck meets the head
  if (process.env.CLOSE)
    for (const [a, t] of [
      [1.57, 'throat'],
      [0.5, 'throat 3/4'],
      [2.5, 'nape'],
      [3.0, 'nape'],
    ])
      shot(a, t, 1.5, h.y - 0.08, h.z - r.pos.z + 0.02);
  run(r, 3, { dir: 0, speed: 1.4 });
  let m = 9;
  for (let i = 0; i < 20; i++) {
    run(r, 0.06, { dir: 0, speed: 1.4 });
    m = Math.min(m, min());
  }
  shot(1.57, 'walk');
  console.log(
    k,
    'lowest skin, standing',
    low[0].toFixed(1),
    'cm, walking',
    m.toFixed(1),
    'cm; hoof joints rest at',
    ['fhoofL', 'hhoofL'].map(n => KINDS[k].meta.joints[r.ix[n]][3].toFixed(3)).join(' '),
  );
}
s.save(out);
