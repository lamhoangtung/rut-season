// A small herd of bison and a few deer at the far edge of the meadow, further out than anybody can walk. They feed there, one or another
// lifts its head or goes a few steps, and when the player comes that way they look at it and then leave over the crest, so nobody ever
// sees them from near. Some fifteen hundred triangles each, colours on the points, no bones: the graphics card lowers the heads and moves
// the legs, and all that is worked out here is where each one is.
import * as THREE from 'three';
import { bytes } from './graze-model.js';
import { clamp, wrap } from './elk-math.js';
import { uniforms } from './light.js';

const HERDS = [
    { who: ['bull', 'cow', 'cow', 'cow', 'cow', 'cow'], size: { bull: 1, cow: 0.97 }, room: 3.6, walk: 1.1, leave: 1.7, step: 1.5 },
    { who: ['buck', 'doe', 'doe', 'doe'], size: { buck: 1, doe: 0.95 }, room: 2.8, walk: 0.9, leave: 2.6, step: 1.15 },
  ],
  // metres from the middle of the meadow: where they feed, and where the ground hides them
  RING = [101, 110],
  GONE = 126,
  OUT = 27,
  // the player at this distance is watched, and at this one it is time to go
  WARY = 54,
  SHY = 47,
  PAGE = typeof Image !== 'undefined';

function shape(m, raw) {
  const points = o => {
      const q = new Uint16Array(raw, o, m.n * 3),
        p = new Float32Array(m.n * 3);
      for (let i = 0; i < p.length; i++) p[i] = m.lo[i % 3] + (q[i] / 65535) * (m.hi[i % 3] - m.lo[i % 3]);
      return new THREE.BufferAttribute(p, 3);
    },
    g = new THREE.BufferGeometry().setIndex(new THREE.BufferAttribute(new Uint16Array(raw, m.i, m.t * 3), 1));
  g.setAttribute('position', points(m.look));
  g.computeVertexNormals();
  g.setAttribute('lookN', g.attributes.normal);
  g.setAttribute('look', g.attributes.position);
  g.deleteAttribute('normal');
  g.setAttribute('position', points(m.feed));
  g.computeVertexNormals();
  g.setAttribute(
    'color',
    new THREE.BufferAttribute(
      Float32Array.from(new Uint8Array(raw, m.c, m.n * 3), v => (v / 255) ** 2),
      3,
    ),
  );
  return g;
}
function coat(tall) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, uniforms, { uTall: { value: tall } });
    // now: how far the head is up, how much it walks, and where in the stride it is. The legs swing from hip and shoulder, one after the
    // other: left hind, left fore, right hind, right fore
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 look, lookN, now; uniform float uTall;')
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(mix(normal, lookN, now.x));')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed = mix(position, look, now.x);
        { float leg = smoothstep(.40, .06, look.y / uTall), a = 6.2832 * (now.z + (look.x < 0. ? .5 : 0.) + (look.z > 0. ? .75 : 0.));
          transformed.z += sin(a) * leg * .15 * uTall * now.y; transformed.y += (max(0., cos(a)) * leg * .07 + sin(a * 2.) * .004) * uTall * now.y; }`,
      );
  };
  m.customProgramCacheKey = () => 'far2';
  return m;
}
// level ground out there that can be seen from the middle of the meadow: the direction with the fewest trees in the way
function meadow(G, taken) {
  const { trees = [], water } = G.world,
    r = (RING[0] + RING[1]) / 2;
  let best = null;
  for (let i = 0; i < 72; i++) {
    const a = (i / 72) * Math.PI * 2;
    if (taken.some(b => Math.cos(a - b.a) > 0.5)) continue;
    let hides = 0;
    for (const w of [-0.09, 0, 0.09]) {
      const x = Math.sin(a + w) * r,
        z = Math.cos(a + w) * r;
      if (water.depth(x, z) > 0 || Math.abs(x - G.roadX(z)) < 12) hides += 50;
    }
    for (const t of trees) {
      const s = t.x * Math.sin(a) + t.z * Math.cos(a),
        off = Math.abs(t.x * Math.cos(a) - t.z * Math.sin(a));
      if (s > 20 && s < 122 && off < 4 + s * 0.09) hides += s > 60 ? 1 : 0.5;
    }
    if (!best || hides < best.hides) best = { a, hides };
  }
  return best;
}
export async function makeFar(G) {
  const mesh = await import('../assets/grazers/far-mesh.js'),
    raw = await bytes(mesh),
    herds = [],
    M = new THREE.Matrix4(),
    at = new THREE.Vector3(),
    turn = new THREE.Quaternion(),
    up = new THREE.Vector3(0, 1, 0),
    big = new THREE.Vector3(),
    rnd = (a, b) => a + (b - a) * Math.random(),
    put = q => {
      q.I.setMatrixAt(q.i, M.compose(at.set(q.x, G.height(q.x, q.z) - 0.02, q.z), turn.setFromAxisAngle(up, q.yaw), big.setScalar(q.s)));
      q.I.instanceMatrix.needsUpdate = true;
    },
    // a free place between two rings, near the middle of the herd's own piece of meadow
    place = (H, r0, r1, wide, me) => {
      for (let n = 0; n < 40; n++) {
        const a = H.a + rnd(-wide, wide),
          r = rnd(r0, r1),
          x = Math.sin(a) * r,
          z = Math.cos(a) * r;
        if (G.world.water.depth(x, z) > 0 || H.all.some(o => o !== me && Math.hypot(o.tx - x, o.tz - z) < H.room)) continue;
        // no trunk beside it, nor on its way out over the crest
        const blocked = t => {
          const along = clamp((t.x - x) * Math.sin(H.a) + (t.z - z) * Math.cos(H.a), 0, OUT);
          return Math.hypot(x + Math.sin(H.a) * along - t.x, z + Math.cos(H.a) * along - t.z) < 2.2;
        };
        if ((G.world.trees || []).some(blocked)) continue;
        return { x, z };
      }
      return null;
    };
  // all of them together, over the crest or back: side by side they never cross each other's way
  const go = (H, by, late) => {
      for (const q of H.all) {
        q.tx += Math.sin(H.a) * by;
        q.tz += Math.cos(H.a) * by;
        q.wait = rnd(0, late);
      }
    },
    // how near the way from q to p comes to o, or to where o is going
    passes = (q, p, o) => {
      const dx = p.x - q.x,
        dz = p.z - q.z,
        l2 = dx * dx + dz * dz || 1,
        off = (x, z) => {
          const t = clamp(((x - q.x) * dx + (z - q.z) * dz) / l2, 0, 1);
          return Math.hypot(q.x + dx * t - x, q.z + dz * t - z);
        };
      return Math.min(off(o.x, o.z), off(o.tx, o.tz));
    };
  for (const kind of HERDS) {
    const spot = meadow(G, herds);
    if (!spot) continue;
    const H = { ...kind, a: spot.a, all: [], away: false, calm: 0 };
    for (const who of kind.who) {
      const p = place(H, ...RING, 0.13);
      if (p)
        H.all.push({
          who,
          x: p.x,
          z: p.z,
          tx: p.x,
          tz: p.z,
          yaw: rnd(0, 6.28),
          s: kind.size[who] * rnd(0.95, 1.04),
          up: 0,
          to: 0,
          t: rnd(2, 25),
          go: 0,
          ph: rnd(0, 1),
          v: 0,
        });
    }
    for (const who of new Set(H.all.map(q => q.who))) {
      const mine = H.all.filter(q => q.who === who),
        g = shape(mesh.META[who], raw),
        I = new THREE.InstancedMesh(g, coat(mesh.META[who].hi[1]), mine.length);
      g.setAttribute('now', new THREE.InstancedBufferAttribute(new Float32Array(mine.length * 3), 3));
      I.frustumCulled = false; // it walks about, and there are only a handful
      mine.forEach((q, i) => (Object.assign(q, { I, i }), put(q)));
      G.scene.add(I);
      (H.meshes ??= []).push(I);
    }
    herds.push(H);
  }
  function update(dt) {
    const me = G.me.rig.pos;
    for (const H of herds) {
      let near = 1e9;
      for (const q of H.all) near = Math.min(near, Math.hypot(q.x - me.x, q.z - me.z));
      // home again when nobody has been that way for a while
      const home = Math.hypot(Math.sin(H.a) * 105 - me.x, Math.cos(H.a) * 105 - me.z);
      H.calm = home > 72 ? H.calm + dt : 0;
      if (!H.away && near < SHY) {
        H.away = true;
        go(H, OUT, 1.2);
      } else if (H.away && H.calm > 40) {
        H.away = false;
        go(H, -OUT, 1.2);
      }
      for (const q of H.all) {
        const dx = q.tx - q.x,
          dz = q.tz - q.z,
          d = Math.hypot(dx, dz);
        q.t -= dt;
        if (q.t < 0) {
          q.to = q.to ? 0 : 1;
          q.t = q.to ? rnd(4, 9) : rnd(14, 40);
          // sometimes it takes a few steps to better grass before the head goes down again
          if (!q.to && !H.away && d < 0.5 && Math.random() < 0.6) {
            const p = place(H, ...RING, 0.13, q);
            if (p && Math.hypot(p.x - q.x, p.z - q.z) < 9 && H.all.every(o => o === q || passes(q, p, o) > 2.6)) (q.tx = p.x), (q.tz = p.z);
          }
        }
        q.wait = Math.max(0, (q.wait || 0) - dt);
        const off = d > 0.5 ? wrap(Math.atan2(dx, dz) - q.yaw) : 0,
          want = d > 0.5 && !q.wait ? (H.away ? H.leave : H.walk) * (Math.abs(off) > 0.9 ? 0.4 : 1) : 0,
          head = near < WARY || H.away || want ? 1 : q.to,
          was = q.v + q.up * (1 - q.up);
        q.v += clamp(want - q.v, -1.6 * dt, 1.2 * dt);
        q.up = clamp(q.up + (head > q.up ? 1.1 : -0.7) * dt, 0, 1);
        if (was + q.v + q.up * (1 - q.up) < 1e-4) continue;
        if (q.v > 1e-3) {
          q.yaw += clamp(off, -0.9 * dt, 0.9 * dt);
          q.x += Math.sin(q.yaw) * q.v * dt;
          q.z += Math.cos(q.yaw) * q.v * dt;
          q.ph = (q.ph + (q.v * dt) / H.step) % 1;
          put(q);
        }
        const now = q.I.geometry.attributes.now;
        now.setXYZ(q.i, q.up * q.up * (3 - 2 * q.up) * (q.v > 0.05 && !H.away ? 0.75 : 1), clamp(q.v / 0.8, 0, 1), q.ph);
        now.needsUpdate = true;
      }
      // behind the crest there is nothing to draw
      const seen = H.all.some(q => Math.hypot(q.x, q.z) < GONE);
      for (const I of H.meshes) I.visible = seen;
    }
  }
  if (PAGE) await G.renderer?.compileAsync?.(herds[0]?.meshes[0] || new THREE.Group(), G.cam, G.scene).catch(() => {});
  return { herds, update };
}
