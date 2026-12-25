// Bull, cow and calf from one sculpt. A cow is not a bull without antlers and a calf is not a small cow: every joint has its own
// size, the bones have moved with it, and the skin follows both. So the joints always fit the shape the legs are solved for.
//   KINDS.calf = { meta, parts(PARTS, THREE), map }: meta like META of the mesh, parts() geometry like readPart() makes it,
//   map: name of the picture of the coat if it has one of its own (assets/<map>.jpg and <map>_s.jpg, same layout as elk_color)
// Hooves stand on the ground and lower legs keep their length, so an animal is made smaller with its scale, as before.
// The shapes are worked out beforehand (tools/kinds.mjs, tools/bake_kinds.mjs); everything but place, normal and hair is the bull's.
import { META } from '../assets/elk-mesh.js';
import { HERD, DATA } from '../assets/calf-mesh.js';

let raw = null; // unpacked when the first cow or calf is wanted
const bytes = () => {
  if (raw) return raw;
  const s = atob(DATA),
    b = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) b[i] = s.charCodeAt(i);
  return (raw = b.buffer);
};

function kind(name, hair, map) {
  const { joints, probes, keel, lo, hi, parts } = HERD[name];
  function dress(g, part, THREE) {
    const { n, p, nr } = parts[part],
      q = new Uint16Array(bytes(), p, n * 3),
      r = new Int8Array(bytes(), nr, n * 3),
      P = new Float32Array(n * 3),
      N = new Float32Array(n * 3),
      fur = g.attributes.fur.clone(),
      k = [0, 1, 2].map(a => (hi[a] - lo[a]) / 65535);
    for (let i = 0; i < P.length; i += 3) {
      const l = 1 / (Math.hypot(r[i], r[i + 1], r[i + 2]) || 1);
      for (let a = 0; a < 3; a++) {
        P[i + a] = lo[a] + q[i + a] * k[a];
        N[i + a] = r[i + a] * l;
      }
    }
    for (let i = 0; i < n; i++) fur.setW(i, hair(fur.getW(i)));
    const pos = new THREE.BufferAttribute(P, 3),
      nor = new THREE.BufferAttribute(N, 3),
      make = index => {
        const h = new THREE.BufferGeometry();
        for (const a in g.attributes) h.setAttribute(a, g.attributes[a]);
        h.setAttribute('position', pos);
        h.setAttribute('normal', nor);
        h.setAttribute('fur', fur);
        h.setIndex(index);
        return h;
      },
      o = make(g.index);
    o.userData.lod = (g.userData.lod || [g]).map((l, i) => (i ? make(l.index) : o));
    if (g.userData.shell) o.userData.shell = g.userData.shell.map(l => make(l.index));
    return o;
  }
  let made = null;
  return {
    meta: { ...META, joints, probes, keel },
    map,
    parts: (PARTS, THREE) => (made ||= Object.fromEntries(Object.entries(PARTS).map(([n, g]) => [n, n === 'antlers' ? null : dress(g, n, THREE)]))),
  };
}

// the hair of a cow is as long as his where his is short, and she has next to nothing of his mane; a calf is short all over
export const KINDS = {
  bull: { meta: META, parts: P => P },
  cow: kind('cow', L => (L < 0.03 ? L : 0.03 + (L - 0.03) * 0.12)),
  calf: kind('calf', L => (L < 0.016 ? L : 0.016 + (L - 0.016) * 0.06), 'elk_calf_color'),
};
