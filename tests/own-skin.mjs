// Every animal in its own skin. rig.mjs only knows the bull's: after this import, Skin.world(rig) of a cow or a calf takes the cow's or the
// calf's places for the same points (js/elk-kinds.js: everything but place, normal and hair is the bull's). Whose rig it is shows in its joints.
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
import { Skin, META } from './rig.mjs';
const { HERD = {}, DATA } = await import(pathToFileURL(gamePath('assets/calf-mesh.js')).href).catch(() => ({}));
const kinds = new WeakMap(),
  J = META.joints;
let raw = null;
export const kindOf = rig => {
  if (kinds.has(rig)) return kinds.get(rig);
  let best = 'bull',
    bd = J.reduce((d, j, i) => d + Math.abs(j[3] - rig.rest[i]?.y) + Math.abs(j[4] - rig.rest[i]?.z), 0);
  for (const k in HERD) {
    const d = HERD[k].joints.reduce((s, j, i) => s + Math.abs(j[3] - rig.rest[i]?.y) + Math.abs(j[4] - rig.rest[i]?.z), 0);
    if (d < bd) (bd = d), (best = k);
  }
  kinds.set(rig, best);
  return best;
};
function own(skin, kind) {
  const all = (skin.kinds ??= {});
  if (kind in all) return all[kind];
  const p = META.parts.find(q => q.t * 3 === skin.tri.length && q.n > skin.id.at(-1) && Math.ceil(q.n / (skin.id[1] || 1)) === skin.n),
    K = HERD[kind],
    P = p && K.parts[p.name];
  if (!P) return (all[kind] = null);
  raw ??= (b => b.buffer.slice(b.byteOffset, b.byteOffset + b.length))(Buffer.from(DATA, 'base64'));
  const q = new Uint16Array(raw, P.p, P.n * 3),
    s = Object.assign(Object.create(Skin.prototype), skin, {
      META: { ...META, joints: K.joints },
      v: new Float32Array(skin.n * 3),
      out: new Float32Array(skin.n * 3),
    });
  s.B = s.P = s.Q = s.R = undefined;
  skin.id.forEach((i, j) => {
    for (let a = 0; a < 3; a++) s.v[j * 3 + a] = K.lo[a] + (q[i * 3 + a] / 65535) * (K.hi[a] - K.lo[a]);
  });
  return (all[kind] = s);
}
const world = Skin.prototype.world;
Skin.prototype.world = function (rig, scale) {
  const k = this.META === META ? kindOf(rig) : 'bull',
    s = k === 'bull' ? null : own(this, k);
  return world.call(s || this, rig, scale);
};
