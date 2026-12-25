// elksame.mjs <old copy of the game folder> [new one]: builds a bull, a cow and a calf from both and compares every list of numbers in
// them (points, colours, hair, loose locks, joints, the small pictures of the particles). Says what differs and by how much, and the
// processor time each part took. Run: node --no-warnings --import ./herd-hook.mjs elksame.mjs <folder>
import { execFileSync } from 'child_process';
import { pathToFileURL } from 'url';
import fs from 'fs';
import os from 'os';
import path from 'path';
const here = import.meta.dirname;
if (process.argv[2] === '-dump') {
  const { gamePath } = await import('./serve.mjs');
  let s = 7;
  Math.random = () => (s = Math.imul(s, 48271) & 0x7fffffff) / 0x7fffffff;
  const out = {},
    ms = {},
    cpu = () => {
      const c = process.cpuUsage();
      return (c.user + c.system) / 1000;
    },
    timed = async (n, f) => {
      const t = cpu(),
        r = await f();
      ms[n] = Math.round(cpu() - t);
      return r;
    };
  const take = (n, a) => {
    if (a?.array) a = a.array;
    if (a?.length) out[n] = { type: a.constructor.name, b: Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString('base64') };
  };
  const geo = (n, g, all = true) => {
    if (!g) return;
    if (all) for (const k in g.attributes) take(n + '.' + k, g.attributes[k]);
    take(n + '.index', g.index);
  };
  const at = f => import(pathToFileURL(gamePath('js/' + f)).href);
  await import('three');
  await timed('mesh file', () => import(pathToFileURL(gamePath('assets/elk-mesh.js')).href));
  await timed('kinds, rig', async () => {
    await at('elk-kinds.js');
    await at('elk-anim.js');
    await at('coat.js');
  });
  const { Elk } = await timed('unpacking', () => at('elk-model.js'));
  const { hideOf } = await at('hide.js');
  for (const kind of ['bull', 'cow', 'calf']) {
    const e = await timed(kind, () => new Elk({}, { kind, lockCount: kind === 'bull' ? 2600 : 10, seed: 3 }));
    for (const n in e.K.parts) {
      geo(kind + '.' + n, e.K.parts[n]);
      (e.K.parts[n]?.userData.lod || []).forEach((g, i) => geo(`${kind}.${n}.lod${i}`, g, false));
      (e.K.parts[n]?.userData.shell || []).forEach((g, i) => geo(`${kind}.${n}.shell${i}`, g, false));
    }
    geo(kind + '.locks', e.K.locks);
    (e.K.locks?.userData.lod || []).forEach((g, i) => geo(`${kind}.locks.lod${i}`, g, false));
    const h = await timed(kind + ' places', () => hideOf(e.K.parts.body, e.K.meta));
    for (const k of ['start', 'ids', 'bone']) take(kind + '.hide.' + k, h[k]);
  }
  const THREE = await import('three'),
    { makeFx } = await at('fx.js'),
    G = { scene: new THREE.Scene(), on() {}, ground: () => 0, world: {} };
  s = 7; // making an elk draws numbers too, and not equally many
  try {
    await timed('particles', () => makeFx(G));
  } catch (e) {
    out.note = String(e).slice(0, 200);
  }
  G.scene.traverse(o => {
    const t = o.material?.uniforms?.tA?.value;
    if (t?.image?.data) take('atlas', t.image.data);
  });
  fs.writeFileSync(process.argv[3], JSON.stringify({ out, ms }));
  process.exit(0);
}
const live = path.join(here, '../game'),
  sides = [path.resolve(process.argv[2]), path.resolve(process.argv[3] || live)],
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'elksame-'));
const [a, b] = sides.map((s, i) => {
  const f = path.join(tmp, i + '.json');
  execFileSync('node', ['--no-warnings', '--import', './herd-hook.mjs', 'elksame.mjs', '-dump', f], {
    cwd: here,
    stdio: 'inherit',
    env: { ...process.env, LANE: 'sound', ALSO: '', BASE: s },
  });
  return JSON.parse(fs.readFileSync(f));
});
fs.rmSync(tmp, { recursive: true });
const T = { Float32Array, Uint8Array, Uint16Array, Uint32Array, Int32Array },
  list = q => {
    const u = Buffer.from(q.b, 'base64'),
      A = T[q.type],
      c = new Uint8Array(u);
    return new A(c.buffer);
  };
let same = 0,
  bad = 0;
for (const n of new Set([...Object.keys(a.out), ...Object.keys(b.out)])) {
  const x = a.out[n],
    y = b.out[n];
  if (n === 'note') {
    console.log('note', x, y);
    continue;
  }
  if (!x || !y) {
    console.log('only in', x ? 'old' : 'new', n);
    bad++;
    continue;
  }
  if (x.b === y.b && x.type === y.type) {
    same++;
    continue;
  }
  const p = list(x),
    q = list(y);
  let worst = 0,
    many = 0;
  for (let i = 0; i < Math.min(p.length, q.length); i++) {
    const d = Math.abs(p[i] - q[i]);
    if (d > 0) many++;
    if (d > worst) worst = d;
  }
  if (p.length === q.length && !many) {
    same++;
    continue;
  }
  bad++;
  console.log(`differs: ${n} ${x.type} ${p.length} / ${y.type} ${q.length}, ${many} numbers, at most by ${worst}`);
}
console.log(`${same} lists the same, ${bad} not`);
if (a.ms) for (const n in a.ms) console.log(n.padEnd(12), 'processor ms', a.ms[n], '->', b.ms[n]);
