// How well the hunters move, in numbers: feet that slide, joints that snap, skin under the ground.
//   LANE=hunters ALSO=… node --no-warnings --import ./three-hook.mjs hunt-check.mjs wolf [part/of]     (e.g. 1/3 runs every third case)
// slide: how far a standing foot drifts, in cm of the real animal. joint: fastest turn of a bone against its parent, rad/s.
// under: deepest point of the skin below the ground, cm. body: the same for the trunk while it lies
import path from 'path';
import { pathToFileURL } from 'url';
import * as THREE from 'three';
import { seed, Skin, hills, flat } from './rig.mjs';
import { gamePath } from './serve.mjs';
const [, , who = 'wolf', part = '1/1'] = process.argv,
  at = f => pathToFileURL(gamePath(f)).href,
  M = await import(at(`assets/hunters/${who}-mesh.js`)),
  { BeastRig } = await import(at('js/beast-rig.js')),
  spec = (await import(at(`js/${who}-body.js`)))[who.toUpperCase()],
  { hullOf } = await import(at('js/elk-hull.js')),
  S = { wolf: 0.56, bear: 0.72 }[who],
  P = { wolf: 1.35, bear: 1.12 }[who],
  skin = new Skin('body', 2, M),
  v = new THREE.Vector3(),
  q = new THREE.Quaternion();
const still = { dir: null, speed: 0 };
let shape = null;
try {
  // the solid shape of the game, if this animal's mesh can be read by it
  shape = hullOf.length ? null : null;
} catch {}
const go =
    (s, turn = 0) =>
    t => ({ dir: turn * t, speed: s }),
  be = o => r => Object.assign(r.be, o),
  C = {};
for (const s of [0.8, 1.5, 2.2, 3.4, 4.6, 5.8, 8, 11, 14, 14.5]) C['go ' + s] = [go(s)];
C['turn 1.5'] = [go(1.5, 0.6)];
C['turn 4.6'] = [go(4.6, 0.9)];
C['turn 12'] = [go(12, 0.8)];
C['hills 4.6'] = [go(4.6, 0.1), null, 0, hills];
C['hills 12'] = [go(12, 0.1), null, 0, hills];
C['start stop'] = [t => ({ dir: 0, speed: t % 3 < 1.5 ? 12 : 0 })];
for (const k in spec.postures) C['be ' + k] = [t => still, r => be({ [k]: 1 })(r), 2.6, flat, r => be({ [k]: 0 })(r)];
for (const k in spec.moves) {
  C[k] = [() => still, r => r.attack({ kind: k, side: 1 }), 1.2, flat, r => r.attack({ kind: k, side: -1 })];
  C[k + ' running'] = [go(9), r => r.attack({ kind: k, side: 1 }), 2, flat, r => r.attack({ kind: k, side: -1 })];
}
C.hurt = [() => still, r => r.knock(0.9, 0.3, 0.7, false, 'flank'), 1.5, flat, r => r.knock(-0.9, 0.3, 0.7, false, 'rump')];
C.bowled = [() => still, r => r.knock(1, 0, 1.1, false, 'flank'), 4, flat];
C.thrown = [go(6), r => r.knock(1, 0.3, 1.8, false, 'flank'), 5, flat];
C.die = [() => still, r => r.die(1, 0), 5, flat];
C.limp = [go(2.5), r => (r.hurt.rf = 0.8), 9, flat];
C.jump = [go(10), r => r.jump(), 9, flat];
const pick = process.env.ONLY && new RegExp(process.env.ONLY);
const [a, b] = part.split('/').map(Number),
  names = Object.keys(C)
    .filter(n => !pick || pick.test(n))
    .filter((_, i) => i % b === a - 1),
  hz = 60;
let bad = 0;
for (const n of names) {
  seed(5);
  const [inp, first, when = 0, ground = flat, second] = C[n],
    r = new BeastRig(M.META, spec, { ground }),
    was = [],
    foot = r.legs.map(() => null),
    top = { slide: 0, joint: 0, jn: '', under: 0, un: '', ut: 0, body: 9 };
  const T = when > 6 ? 5 : when ? 1.2 + when * 2 + 1 : 5;
  for (let i = 0; i < T * hz; i++) {
    const t = i / hz;
    if (first && i === Math.round(1.2 * hz)) first(r);
    if (second && i === Math.round((1.2 + when) * hz)) second(r);
    r.update((1 / hz) * P, inp(t));
    r.events.length = 0;
    if (t < 0.6) continue;
    for (let j = 0; j < r.n; j++) {
      if (/lip|nos|ear|lid|eye|tongue|jaw|throat/.test(r.names[j])) continue;
      if (was[j]) {
        const w = 2 * Math.acos(Math.min(1, Math.abs(q.copy(was[j]).dot(r.local[j])))) * hz;
        if (w > top.joint) (top.joint = w), (top.jn = r.names[j] + '@' + t.toFixed(2));
      }
      (was[j] ??= new THREE.Quaternion()).copy(r.local[j]);
    }
    r.legs.forEach((L, k) => {
      const on = !L.swing && !r.air && !r.down && !r.dead && !(L.fk && L.fk.w > 0);
      v.copy(L.h2t).negate().applyQuaternion(r.Q[L.j[4]]).add(r.P[L.j[4]]);
      if (!on) return (foot[k] = null);
      if (!foot[k]) return (foot[k] = { x: v.x, z: v.z, x1: v.x, z1: v.z, n: 0 });
      const f = foot[k];
      if (++f.n === 2) (f.x = v.x), (f.z = v.z); // the first tick on the ground still rolls it flat
      const far = f.n > 2 ? Math.hypot(v.x - f.x, v.z - f.z) * S * 100 : 0;
      if (far > top.slide) (top.slide = far), (top.leg = ['LH', 'LF', 'RH', 'RF'][k] + '@' + t.toFixed(2));
    });
    if (i % 2) continue;
    const o = skin.world(r);
    let low = 9;
    for (let j = 0; j < skin.n; j++) {
      const y = o[j * 3 + 1] - ground(o[j * 3], o[j * 3 + 2]);
      if (y < -top.under) (top.under = -y), (top.un = skin.bone[j]), (top.ut = t);
      low = Math.min(low, y);
    }
    if (r.dead || r.down) (top.body = Math.min(top.body === 9 ? low : top.body, 9)), (top.last = low);
  }
  const u = top.under * S * 100,
    no = top.slide > 2 || top.joint > 60 || u > 1;
  bad += no;
  console.log(
    `${no ? 'BAD ' : 'ok  '}${n.padEnd(14)} slide ${top.slide.toFixed(1)} ${(top.leg || '').padEnd(8)} joint ${top.joint.toFixed(0).padStart(3)} ${top.jn.padEnd(12)}  under ${u.toFixed(1)} ${top.un} ${top.ut.toFixed(2)}${top.last != null ? '  lies ' + (top.last * S * 100).toFixed(1) + ' above' : ''}`,
  );
}
console.log(who, part, bad ? bad + ' bad' : 'all fine', path.basename(gamePath('js/elk-fight.js')));
