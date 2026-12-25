// Small things lying about in the meadow. Nobody asks for them; whoever comes close enough can look or smell.
import * as THREE from 'three';
import { PARTS } from './elk-model.js';

const THINGS = [
  { id: 'shed', x: 21, z: -31, verb: 'Smell the antler', text: 'His antler, shed last March. Six points, and mice have been at it' },
  { id: 'bed', x: -9, z: 41, verb: 'Smell the old bed', text: 'Pressed grass, a few days old. Three cows and a calf slept here' },
  { id: 'fence', x: 37.2, z: 17, verb: 'Smell the wire', text: 'Hair on the wire. Somebody went through here in a hurry' },
  { id: 'car', verb: 'Look into the car', text: 'The seats smell of dog and old coffee. The engine is cold' },
  { id: 'stone', cover: true, verb: 'Smell the rock', text: 'A coyote has been here before you, more than once' },
  { id: 'road', x: 45, z: 33, verb: 'Smell the road', text: 'Oil, rubber, salt. The salt is worth a lick in spring' },
];

export function makeFinds(G, S) {
  const r = G.me.rig,
    list = THINGS.map(t => ({ ...t }));
  for (const t of list) {
    if (t.id === 'car') {
      const p = G.car.group.position;
      Object.defineProperties(t, { x: { get: () => p.x }, z: { get: () => p.z } });
    }
    if (t.cover) {
      // the biggest rock out in the open
      const o = G.world.solids.filter(o => Math.hypot(o.x, o.z) < 52).sort((a, b) => b.r - a.r)[0];
      Object.assign(t, o ? { x: o.x, z: o.z, r: o.r } : { x: -30, z: -30 });
    }
    t.near = t.id === 'car' ? 4.2 : t.id === 'road' ? 3.4 : 2.4 + (t.r || 0);
  }
  shed(G, list[0]);

  G.offer(() => {
    if (!G.playing || !S.id || G.fighting || r.mode || r.v > 2.5 || G.needs.act) return null;
    for (const t of list) {
      if (S.stats.finds.includes(t.id) || Math.hypot(t.x - r.pos.x, t.z - r.pos.z) > t.near) continue;
      return {
        verb: t.verb,
        rank: 5,
        run() {
          S.stats.finds.push(t.id);
          G.snd.chime?.('find');
          G.hud.note(t.text, 7);
        },
      };
    }
    return null;
  });
  return list;
}

// one antler in the grass, taken from the bull's own pair
function shed(G, at) {
  const g = PARTS.antlers;
  if (!g?.attributes?.position) return;
  const p = g.attributes.position,
    ix = g.index,
    keep = [],
    n = ix ? ix.count : p.count,
    id = i => (ix ? ix.getX(i) : i);
  let ax = 0,
    ay = 1e9,
    az = 0;
  for (let i = 0; i + 2 < n; i += 3) if (p.getX(id(i)) > 0 && p.getX(id(i + 1)) > 0 && p.getX(id(i + 2)) > 0) keep.push(id(i), id(i + 1), id(i + 2));
  if (!keep.length) return;
  for (const i of keep)
    if (p.getY(i) < ay) {
      ax = p.getX(i);
      ay = p.getY(i);
      az = p.getZ(i);
    }
  const o = new THREE.BufferGeometry();
  o.setAttribute('position', p);
  if (g.attributes.normal) o.setAttribute('normal', g.attributes.normal);
  o.setIndex(keep);
  if (!g.attributes.normal) o.computeVertexNormals();
  const m = new THREE.Mesh(o, new THREE.MeshStandardMaterial({ color: 0x8d7a60, roughness: 0.82 })),
    a = new THREE.Group();
  m.position.set(-ax, -ay, -az);
  a.add(m);
  // lies on its side, the way it fell
  a.rotation.set(-0.5, 1.1, 1.25);
  a.position.set(at.x, G.height(at.x, at.z) + 0.1, at.z);
  a.scale.setScalar(1.02);
  G.scene.add(a);
  at.mesh = a;
}
