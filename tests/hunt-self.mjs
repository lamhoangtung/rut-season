// The hunters against themselves: does the lower jaw go into the throat or the chest, does a forepaw go into the face?
//   LANE=hunters ALSO=… node --no-warnings --import ./three-hook.mjs hunt-self.mjs wolf|bear [only]
// Every attack and every posture, standing and running. In cm of the real animal; 0 = never touched.
// POINTS=1 prints instead what the rig needs to know about it: points on the skin of chest and throat, and points of the jaw
import { pathToFileURL } from 'url';
import * as THREE from 'three';
import { seed, Skin, flat } from './rig.mjs';
import { gamePath } from './serve.mjs';
const [, , who = 'bear', only] = process.argv,
  at = f => pathToFileURL(gamePath(f)).href,
  M = await import(at(`assets/hunters/${who}-mesh.js`)),
  { BeastRig } = await import(at('js/beast-rig.js')),
  spec = (await import(at(`js/${who}-body.js`)))[who.toUpperCase()],
  S = { wolf: 0.56, bear: 0.72 }[who],
  P = { wolf: 1.35, bear: 1.12 }[who],
  body = new Skin('body', 2, M),
  mouth = new Skin('mouth', 1, M),
  q = new THREE.Quaternion(),
  v = new THREE.Vector3(),
  n = new THREE.Vector3(),
  J = Object.fromEntries(M.META.joints.map(j => [j[0], j.slice(2, 5)]));
// the normals of the skin lie behind its points, a byte for each direction
{
  const p = M.META.parts.find(o => o.name === 'body'),
    raw = new Int8Array(Uint8Array.from(Buffer.from(M.DATA, 'base64')).buffer);
  body.nr = Float32Array.from({ length: body.n * 3 }, (_, k) => raw[p.nr + body.id[(k / 3) | 0] * 4 + (k % 3)] / 127);
}
// what must stay outside, and what it must stay outside of
const pick = (s, re, step = 1) => Array.from({ length: s.n }, (_, i) => i).filter(i => re.test(s.bone[i]) && i % step === 0),
  ahead = ([s, i]) => s.v[i * 3 + 2],
  apart = ([s, i], [o, j]) => Math.hypot(...[0, 1, 2].map(k => s.v[i * 3 + k] - o.v[j * 3 + k])),
  all = [...pick(mouth, /^(jaw|tongue)/).map(i => [mouth, i]), ...pick(body, /^(jaw|lipD)/).map(i => [body, i])],
  long = Math.max(...all.map(ahead)) - J.jaw[2],
  jaw = all.filter(o => ahead(o) - J.jaw[2] > long * 0.45), // its corner always lies against the throat
  paws = pick(body, /^(fpas|fhoof|mcar)/, 2).map(i => [body, i]),
  trunk = pick(body, /^(chest|spine|neck|scap|hum|mane)/).filter(i => all.every(o => apart(o, [body, i]) > 0.05)),
  face = pick(body, /^(head|nos|lipU)/);
// ---- the points for the rig
if (process.env.POINTS) {
  const r3 = x => +x.toFixed(3),
    // the two bones that hold a point most, and the share of the first
    held = ([s, i]) => {
      const w = [0, 1, 2, 3].map(a => [s.w[i * 4 + a], M.META.joints[s.k[i * 4 + a]][0]]).sort((x, y) => y[0] - x[0]);
      return [w[0][1], w[1][0] ? w[1][1] : w[0][1], r3(w[0][0] / (w[0][0] + w[1][0])), w[0][0] + w[1][0]];
    },
    // well spread: always the one that is furthest from those already taken. One side, the other is its mirror image
    spread = (list, k) => {
      const out = [list.reduce((a, b) => (ahead(b) > ahead(a) ? b : a))],
        d = list.map(o => apart(o, out[0]));
      while (out.length < Math.min(k, list.length)) {
        const i = d.indexOf(Math.max(...d));
        out.push(list[i]);
        list.forEach((o, j) => (d[j] = Math.min(d[j], apart(o, list[i]))));
      }
      return out;
    },
    half = ([s, i]) => s.v[i * 3] > -0.004,
    pos = ([s, i], from = [0, 0, 0]) => [0, 1, 2].map(c => r3(s.v[i * 3 + c] - from[c])),
    nr = i => [0, 1, 2].map(c => r3(body.nr[i * 3 + c])),
    front = trunk
      .map(i => [body, i])
      .filter(o => half(o) && /^(chest|neck)/.test(body.bone[o[1]]) && ahead(o) > 0.6 && nr(o[1])[2] * 0.9 - nr(o[1])[1] * 0.45 > 0.15 && held(o)[3] > 0.6);
  console.log('  throat: [\n' + spread(front, +(process.env.POINTS > 1 ? process.env.POINTS : 30)).map(o => `    ['${held(o).slice(0, 2).join("', '")}', ${[held(o)[2], ...pos(o), ...nr(o[1])].join(', ')}],`).join('\n') + '\n  ],'); // prettier-ignore
  console.log('  chin: [\n' + spread(jaw.filter(o => half(o) && !/tongue/.test(o[0].bone[o[1]])), 9).map(o => `    [${pos(o, J.jaw).join(', ')}],`).join('\n') + '\n  ],'); // prettier-ignore
  process.exit();
}
// ---- the scenes: speed, how it begins, how long, how it ends
const C = {};
for (const k in spec.postures) C['be ' + k] = [0, r => (r.be[k] = 1), 3, r => (r.be[k] = 0)];
for (const k in spec.moves)
  for (const [n, side] of [['left', 1], ['right', -1]]) // prettier-ignore
    for (const speed of [0, 9]) C[`${k} ${n}${speed ? ' running' : ''}`] = [speed, r => r.attack({ kind: k, side }), 2];
if (spec.postures.threat) C['threat swat'] = [0, r => (r.be.threat = 1), 1.2, r => ((r.be.threat = 0), r.attack({ kind: 'swat', side: 1 }))];
// how deep the points of `a` are in the patch `b`: against its nearest point, along the normal there
const deep = (r, a, b, W) => {
  let most = 0;
  const mid = [0, 1, 2].map(k => a.reduce((sum, [s, i]) => sum + W.get(s)[i * 3 + k], 0) / a.length),
    B = W.get(body),
    list = b.filter(i => Math.hypot(B[i * 3] - mid[0], B[i * 3 + 1] - mid[1], B[i * 3 + 2] - mid[2]) < 0.45);
  for (const [s, i] of a) {
    const A = W.get(s);
    v.set(A[i * 3], A[i * 3 + 1], A[i * 3 + 2]);
    let best = 0.22 ** 2,
      to = -1;
    for (const j of list) {
      const d = (B[j * 3] - v.x) ** 2 + (B[j * 3 + 1] - v.y) ** 2 + (B[j * 3 + 2] - v.z) ** 2;
      if (d < best) (best = d), (to = j);
    }
    if (to < 0) continue;
    n.fromArray(body.nr, to * 3).applyQuaternion(q.copy(r.Q[r.ix[body.bone[to]]]));
    most = Math.max(most, -(v.x - B[to * 3]) * n.x - (v.y - B[to * 3 + 1]) * n.y - (v.z - B[to * 3 + 2]) * n.z);
  }
  return most;
};
let bad = 0;
for (const c in C) {
  if (only && !new RegExp(only).test(c)) continue;
  seed(4);
  const [speed, first, till, then] = C[c],
    r = new BeastRig(M.META, spec, { ground: flat }),
    top = { jaw: [0, 0], paw: [0, 0] },
    ends = Math.round((1 + till) * 60);
  let nod = 0,
    was = null;
  for (let i = 0; i < ends + (then ? 96 : 0); i++) {
    if (i === 60) first(r);
    if (then && i === ends) then(r);
    r.update(P / 60, speed ? { dir: 0, speed } : { dir: null, speed: 0 });
    r.events.length = 0;
    const head = r.local[r.ix.head];
    if (was) nod = Math.max(nod, 2 * Math.acos(Math.min(1, Math.abs(was.dot(head)))) * 60);
    (was ??= new THREE.Quaternion()).copy(head);
    if (i < 60 || i % 3) continue;
    const W = new Map([[body, body.world(r)], [mouth, mouth.world(r)]]); // prettier-ignore
    for (const [k, a, b] of [
      ['jaw', jaw, trunk],
      ['paw', paws, face],
    ]) {
      // prettier-ignore
      const d = deep(r, a, b, W);
      if (d > top[k][0]) top[k] = [d, i / 60 - 1];
    }
  }
  const [a, b] = [top.jaw[0] * S * 100, top.paw[0] * S * 100],
    no = a > 1 || b > 1;
  bad += no;
  console.log(
    `${no ? 'BAD ' : 'ok  '}${c.padEnd(22)} jaw in chest ${a.toFixed(1).padStart(4)} @${top.jaw[1].toFixed(2)}   paw in face ${b.toFixed(1).padStart(4)} @${top.paw[1].toFixed(2)}   head turns ${nod.toFixed(0)} rad/s`,
  );
}
console.log(who, bad ? bad + ' bad' : 'all fine');
process.exit();
