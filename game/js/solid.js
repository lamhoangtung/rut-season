// The meadow pushes back: rocks, logs, fence rails and the edge of the valley.
import * as THREE from 'three';
import { clamp, lerp } from './elk-math.js';
import { LIMIT } from './world.js';
import { rnd } from './fx.js';
const V3 = THREE.Vector3;

export function makeSolid(G) {
  const { world, height, snd } = G,
    debris = []; // fence rails in flight
  let who = null; // whose turn it is
  const v = new V3(),
    logs = world.logs.map(shape),
    bars = world.rails.map(of => {
      const { a, b } = of,
        l = Math.hypot(b.x - a.x, b.z - a.z),
        c = (b.x - a.x) / l,
        k = (a.z - b.z) / l,
        lo = Math.min(a.y, b.y),
        o = { of, x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, z: (a.z + b.z) / 2, c, k, half: l / 2, rise: (b.y - a.y) / l, reach: l / 2 };
      return Object.assign(o, {
        x0: Math.min(a.x, b.x) - 0.4,
        x1: Math.max(a.x, b.x) + 0.4,
        y0: lo + 0.3,
        y1: lo + Math.abs(b.y - a.y) + 1,
        z0: Math.min(a.z, b.z) - 0.4,
        z1: Math.max(a.z, b.z) + 0.4,
      });
    }),
    posts = [];
  // a post at each end of each pair of rails, and it stays when they are gone
  for (const { a, b } of world.rails)
    for (const p of [a, b]) if (!posts.some(o => Math.hypot(o.x - p.x, o.z - p.z) < 0.1)) posts.push({ x: p.x, y: p.y, z: p.z, r: 0.09, top: p.y + 1.21 });
  G.contacts.wood = { logs, bars, posts, smash, knock, z0: Math.min(...posts.map(o => o.z)), z1: Math.max(...posts.map(o => o.z)) };
  // What a fallen log looks like: every quarter metre along it where its middle is (sideways, height) and how far it reaches from there (sideways, up and down)
  function shape(o) {
    const c = Math.cos(o.a),
      k = Math.sin(o.a),
      P = [];
    if (o.near) {
      o.mesh.updateMatrixWorld(true);
      const p = o.near.attributes.position;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).applyMatrix4(o.mesh.matrixWorld);
        const x = v.x - o.x,
          z = v.z - o.z;
        P.push([x * c - z * k, x * k + z * c, v.y]);
      }
    }
    const y = height(o.x, o.z),
      u0 = P.reduce((m, p) => Math.min(m, p[0]), P.length ? 1e9 : -o.L),
      u1 = P.reduce((m, p) => Math.max(m, p[0]), P.length ? -1e9 : o.L),
      n = Math.round((u1 - u0) / 0.25),
      step = (u1 - u0) / n,
      sec = new Float32Array(n * 4 + 4);
    let y0 = 1e9,
      y1 = -1e9,
      side = 0;
    for (let i = 0; i <= n; i++) {
      let a = 1e9,
        b = -1e9,
        lo = 1e9,
        hi = -1e9;
      for (const [u, w, h] of P)
        if (Math.abs(u - u0 - i * step) < step * 0.55) (a = Math.min(a, w)), (b = Math.max(b, w)), (lo = Math.min(lo, h)), (hi = Math.max(hi, h));
      if (a > b) (a = -o.r), (b = o.r), (lo = y), (hi = y + o.h);
      sec.set([(a + b) / 2, (lo + hi) / 2, Math.max(0.05, (b - a) / 2), Math.max(0.05, (hi - lo) / 2)], i * 4);
      y0 = Math.min(y0, lo);
      y1 = Math.max(y1, hi);
      side = Math.max(side, -a, b);
    }
    const R = 0.05,
      ex = Math.max(-u0, u1) * Math.abs(c) + side * Math.abs(k) + R,
      ez = Math.max(-u0, u1) * Math.abs(k) + side * Math.abs(c) + R;
    return {
      x: o.x,
      z: o.z,
      c,
      k,
      u0,
      u1,
      n,
      step,
      sec,
      reach: Math.max(ex, ez),
      h: o.h,
      x0: o.x - ex,
      x1: o.x + ex,
      y0: y0 - R,
      y1: y1 + R,
      z0: o.z - ez,
      z1: o.z + ez,
    };
  }
  // he ran his head or his antlers into wood
  function knock(E, k) {
    const r = E.e.rig,
      far = E.me ? 1 : clamp(1 - Math.hypot(r.pos.x * E.s - G.me.rig.pos.x, r.pos.z * E.s - G.me.rig.pos.z) / 40, 0, 1);
    if (k.head && r.mode === 'attack' && !r.hit && r.weapon === 'horn') {
      r.impact(true);
      snd.thunk(0.6 * far);
      snd.clack(0.5 * far);
    } else if (k.close > 5.5 && !E.bump && !r.air) {
      E.bump = 1;
      snd.thump?.(0.5, 0, far);
    } else return;
    if (E.me) G.view.shake(0.4);
    for (let i = 0; i < 10; i++)
      G.fx.puff(
        new V3(k.p.x + rnd(0.12), k.p.y + rnd(0.1), k.p.z + rnd(0.12)),
        new V3(k.n.x * 1.4 + rnd(1.2), 0.6 + Math.random() * 1.6, k.n.z * 1.4 + rnd(1.2)),
        { l: 0.8 + Math.random() * 0.6, s: 16, g: 9, c: [0.42, 0.33, 0.24], a: -1, d: 0.6 },
      );
  }
  const push = (r, nx, nz, d) => {
    // antlers locked: what stops one stops both
    if (who?.knot?.w > 0) G.contacts.slide(who, nx * d * who.s, nz * d * who.s), G.contacts.settle(who);
    else r.shift(nx * d, nz * d);
    const h = Math.sin(r.yaw) * nx + Math.cos(r.yaw) * nz;
    if (h < 0 && !r.air) r.v *= Math.max(0, 1 + h * 0.55);
  };
  function collide(E) {
    const r = E.e.rig,
      s = E.s;
    if (r.dead) return;
    who = E;
    const fx = Math.sin(r.yaw),
      fz = Math.cos(r.yaw),
      att = r.mode === 'attack',
      // who comes down half on top of something slides off it, he is not put beside it
      most = 0.06 + Math.hypot(r.v, r.u) * s * (G.dt || 0),
      off = (r.air ? r.jumpY + r.y0 - r.ground(r.pos.x, r.pos.z) : 0) * s;
    for (const [z, rad] of [
      [1.18, 0.2],
      [0.55, 0.36],
      [-0.42, 0.34],
    ]) {
      if (att && z > 1) continue;
      const at = () => [r.pos.x * s + fx * z * s, r.pos.z * s + fz * z * s],
        R = rad * s;
      let [x, y] = at();
      for (const o of world.solids) {
        const dx = x - o.x,
          dz = y - o.z,
          q = o.r + R;
        if (Math.abs(dx) < q && Math.abs(dz) < q && !(o.h && off > o.h)) {
          const d = Math.hypot(dx, dz) || 0.01;
          if (d < q) {
            push(r, dx / d, dz / d, Math.min(q - d, most) / s);
            [x, y] = at();
          }
        }
      }
      for (const o of logs) {
        if (off > o.h - 0.22) continue;
        const { c, k, sec } = o,
          dx = x - o.x,
          dz = y - o.z;
        if (Math.abs(dx) > o.reach + 1 || Math.abs(dz) > o.reach + 1) continue;
        const u = clamp(dx * c - dz * k, o.u0 + 0.15, o.u1 - 0.15),
          t = Math.min((u - o.u0) / o.step, o.n - 0.001),
          i = Math.floor(t) * 4,
          f = t % 1,
          mid = sec[i] + (sec[i + 4] - sec[i]) * f,
          ex = dx - u * c - mid * k,
          ez = dz + u * k - mid * c,
          d = Math.hypot(ex, ez) || 0.01,
          q = sec[i + 2] + (sec[i + 6] - sec[i + 2]) * f + R;
        if (d < q) {
          push(r, ex / d, ez / d, Math.min(q - d, most) / s);
          [x, y] = at();
        }
      }
      for (const o of posts) {
        const dx = x - o.x,
          dz = y - o.z,
          d = Math.hypot(dx, dz) || 0.01;
        if (d < o.r + R && off < 0.72) {
          push(r, dx / d, dz / d, Math.min(o.r + R - d, most) / s);
          [x, y] = at();
        }
      }
      for (const o of world.rails) {
        if (o.broken || off > 0.72) continue;
        const ax = o.b.x - o.a.x,
          az = o.b.z - o.a.z,
          u = clamp(((x - o.a.x) * ax + (y - o.a.z) * az) / (ax * ax + az * az), 0, 1),
          ex = x - o.a.x - ax * u,
          ez = y - o.a.z - az * u,
          d = Math.hypot(ex, ez) || 0.01;
        if (d < R + 0.1) {
          if (E.me && (att || r.v > 6.5)) smash(o, r);
          else {
            push(r, ex / d, ez / d, Math.min(R + 0.1 - d, most) / s);
            [x, y] = at();
          }
        }
      }
    }
    const d = Math.hypot(r.pos.x, r.pos.z) * s;
    if (d > LIMIT) push(r, (-r.pos.x / d) * s, (-r.pos.z / d) * s, (d - LIMIT) / s);
  }
  function smash(o, r) {
    o.broken = true;
    snd.crack();
    G.view.shake(0.35);
    r.impact(false);
    G.fire('smash', { what: 'fence' });
    for (const m of o.m) {
      const v = new V3(Math.sin(r.yaw), 0, Math.cos(r.yaw)).multiplyScalar(2 + r.v * 0.55).add(new V3(rnd(1.2), 2 + Math.random() * 2, rnd(1.2)));
      debris.push({ m, v, w: new V3(rnd(6), rnd(3), rnd(6)), t: 0 });
      for (let i = 0; i < 12; i++)
        G.fx.puff(
          m.position.clone().add(new V3(rnd(0.8), rnd(0.1), rnd(0.8))),
          v
            .clone()
            .multiplyScalar(0.6)
            .add(new V3(rnd(2), rnd(2), rnd(2))),
          { l: 1 + Math.random(), s: 34, g: 9, c: [0.42, 0.33, 0.24], a: -1, d: 0.6 },
        );
    }
  }
  function update(dt) {
    for (const d of debris) {
      if (d.t > 3) continue;
      d.t += dt;
      d.v.y -= 9.8 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.w.x * dt;
      d.m.rotation.y += d.w.y * dt;
      d.m.rotation.z += d.w.z * dt;
      const g = height(d.m.position.x, d.m.position.z) + 0.06;
      if (d.m.position.y < g) {
        d.m.position.y = g;
        d.v.multiplyScalar(0.35);
        d.v.y = Math.abs(d.v.y) * 0.35;
        d.w.multiplyScalar(0.35);
        d.m.rotation.x = lerp(d.m.rotation.x, Math.round(d.m.rotation.x / Math.PI) * Math.PI, 0.3);
      }
      d.m.userData.place();
    }
  }
  return { collide, update, push };
}
