// LANE=<lane> node --no-warnings --import ./sim-hook.mjs camcar.mjs walk|swing|pass|stand [kind,kind] [seed]
// The camera and the cars. walk: the elk goes round each car, near and far, while the player looks about. pass: he stands beside the track
// and lets each of them drive by, seen from eight sides. stand: on the track, in front of a car that has to stop. swing: he stands right against
// it and the player swings the picture to and fro. Counts the frames in which the camera is inside a car (must be 0), how near it came to the
// metal, and how far it moved in one frame (never over 0.35 m at 60 frames a second, apart from the metres he runs himself).
// SWING = how fast the player turns the picture, radians a second. HZ = frames a second
import { boot, seed } from './sim.mjs';
const how = process.argv[2] || 'walk', kinds = (process.argv[3] || '4x4,pickup,suv,camper,ranger,hatch').split(',');
seed(+process.argv[4] || 5);
const G = await boot({ store: {} }), S = G.story, r = G.me.rig, hz = +process.env.HZ || 60, dt = 1 / hz, most = 0.35 * 60 / hz, turn = +process.env.SWING || 0.7;
await G.guests(); await G.traffic.ready; G.traffic.hold?.(true); G.wild?.calm?.(true);
S.go('free'); for (let i = 0; i < 60 || ((G.view.busy || S.dark) && i < 900); i++) G.tick(1 / 30); G.traffic.hold?.(true); // free roam opens the road again
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), local = (c, p) => { const g = c.group, x = p.x - g.position.x, z = p.z - g.position.z, a = Math.cos(g.rotation.y), k = Math.sin(g.rotation.y); return [x * a - z * k, x * k + z * a]; };
let all = 0;
for (const kind of kinds) {
  let inside = 0, n = 0, near = 99, jump = 0, close = 0; const at = [], last = G.cam.position.clone(), was = r.pos.clone();
  const look = c => { // one frame has gone by: where is the camera
    const p = G.cam.position; n++;
    for (const v of G.traffic.cars) { const [x, z] = local(v, p), h = v.half, top = v.group.position.y + (v.meta?.height ?? 1.75), d = Math.max(Math.abs(x) - h.x, Math.abs(z) - h.z, p.y - top); if (d < near) near = d; if (d < 0) { inside++; if (at.length < 4) at.push(`${v.kind} ${d.toFixed(2)} at ${x.toFixed(1)},${z.toFixed(1)}`); } }
    const m = last.distanceTo(p) - was.distanceTo(r.pos); if (m > jump) jump = m; if (m > most) { close++; if (process.env.WHY) console.log('  step', m.toFixed(2), 'frame', n, 'elk', r.pos.x.toFixed(1), r.pos.z.toFixed(1), r.mode || '', 'camera', p.x.toFixed(1), p.y.toFixed(1), p.z.toFixed(1), G.traffic.cars.map(v => v.kind + ' ' + local(v, p).map(a => a.toFixed(1))).join(' | ')); } last.copy(p); was.copy(r.pos); };
  if (how === 'swing') {
    const c = kind === '4x4' ? G.car : G.traffic.send(kind, { z: 26, dir: 1, v: 0.01 }); if (!c) { console.log(kind, 'did not come'); all++; continue; }
    for (let q = 0; q < 8; q++) {
      const a = (q * Math.PI) / 4, X = Math.sin(a), Z = Math.cos(a), t = Math.min((c.half.x + 0.55) / Math.abs(X || 1e-6), (c.half.z + 0.55) / Math.abs(Z || 1e-6)), k = c.group.rotation.y, g = c.group.position;
      r.place(g.x + X * t * Math.cos(k) + Z * t * Math.sin(k), g.z - X * t * Math.sin(k) + Z * t * Math.cos(k), q * 2.1); G.view.snap(); G.input.bot = {}; for (let i = 0; i < 4; i++) { if (c !== G.car) c.v = 0; G.tick(dt); } last.copy(G.cam.position); was.copy(r.pos);
      for (let i = 0; i < 5 * hz; i++) { G.view.yaw += turn * dt * (i < 2.4 * hz ? 1 : -1); G.view.pitch = 0.14 + 0.12 * Math.sin(i / hz * 2); G.view.idle = 0; if (c !== G.car) c.v = 0; G.tick(dt); look(c); }
    }
    G.input.bot = null; if (c !== G.car) { c.group.position.z += 500; c.v = 3; c.cruise = 9; const i = G.traffic.cars.indexOf(c); if (i > 0) G.traffic.cars.splice(i, 1), (c.busy = false); }
  } else if (how === 'walk') {
    const c = kind === '4x4' ? G.car : G.traffic.send(kind, { z: 26, dir: 1, v: 0.01 }); if (!c) { console.log(kind, 'did not come'); all++; continue; }
    const g = c.group.position;
    if (c !== G.car) { c.v = 0; c.cruise = 0; c.mind.stop = null; }
    for (const out of [0.75, 1.8]) for (const dir of [1, -1]) {
      // round it along a line that keeps the same way off from the metal
      const w = c.half.x + out, l = c.half.z + out + 0.3, pts = [[w, l], [w, -l], [-w, -l], [-w, l]]; if (dir < 0) pts.reverse();
      const place = ([x, z]) => { const a = Math.cos(c.group.rotation.y), k = Math.sin(c.group.rotation.y); return [g.x + x * a + z * k, g.z - x * k + z * a]; };
      const s0 = place(pts[3]); r.place(s0[0], s0[1], 0); G.view.snap(); for (let i = 0; i < 4; i++) G.tick(dt); last.copy(G.cam.position); was.copy(r.pos);
      for (let i = 0, k = 0; k < 4 && i < 30 * hz; i++) {
        const [x, z] = place(pts[k]), dx = x - r.pos.x, dz = z - r.pos.z; if (Math.hypot(dx, dz) < 0.7) k++;
        G.input.bot = { dir: Math.atan2(dx, dz), speed: 2.6 }; if (out < 1) { G.view.yaw += turn * dt; G.view.idle = 0; } // looking about all the time
        if (c !== G.car) c.v = 0;
        G.tick(dt); look(c);
      }
    }
    G.input.bot = null; if (c !== G.car) { c.group.position.z += 500; c.v = 3; c.cruise = 9; const i = G.traffic.cars.indexOf(c); if (i > 0) G.traffic.cars.splice(i, 1), (c.busy = false); }
  } else {
    if (kind === '4x4') continue;
    const views = how === 'pass' ? 4 : 2;
    for (let q = 0; q < views; q++) {
      const z0 = 22, side = q % 2 ? 1 : -1, off = how === 'pass' ? side * (2.7 + (q >> 1)) : 0.4 * side, dir = q & 2 ? 1 : -1;
      r.place(G.roadX(z0) + off, z0, how === 'pass' ? (q * Math.PI) / 2 : dir > 0 ? 0 : Math.PI); G.view.snap(); if (how === 'pass') G.view.yaw = Math.atan2(off, 0) + (q - 1.5) * 0.5; G.input.bot = {}; for (let i = 0; i < 4; i++) G.tick(dt); last.copy(G.cam.position); was.copy(r.pos);
      const c = G.traffic.send(kind, { z: dir > 0 ? -30 : z0 + 26, dir, v: how === 'pass' ? 9 : 7, who: 'hurry' }); if (!c) { console.log(kind, 'did not come'); all++; continue; }
      for (let i = 0; i < 14 * hz; i++) {
        if (how === 'pass') { if (c.mind) c.mind.s = 'drive'; c.v = Math.max(c.v, 7); G.view.yaw = Math.atan2(off, 0) + (q - 1.5) * 0.5 + Math.sin(i / hz * 1.2); G.view.idle = 0; } // the camera hangs over the track
        G.tick(dt); look(c); if (dir * (c.group.position.z - z0) > 16) break;
      }
      const i = G.traffic.cars.indexOf(c); if (i > 0) G.traffic.cars.splice(i, 1), (c.busy = false); c.group.position.z += 500;
    }
  }
  all += inside; console.log(`${inside ? 'BAD' : 'ok '} ${how} ${kind.padEnd(7)} inside ${inside} of ${n} frames, nearest to the metal ${near.toFixed(2)} m, camera steps over ${most.toFixed(2)} m: ${close}, longest ${jump.toFixed(2)} m ${at.join(' | ')}`);
}
process.exit(all ? 1 : 0);
