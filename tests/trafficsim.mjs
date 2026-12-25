// node --no-warnings --import ./three-hook.mjs trafficsim.mjs [minutes=20] [seed=1] [animals=7] [-v]
// The road without a browser: real land, real drivers, animals that wander over the track without looking. Counts what must never happen.
import { pathToFileURL } from 'url'; import { gamePath } from './serve.mjs';
const [min = 20, sd = 1, many = 7] = process.argv.slice(2).filter(a => a !== '-v').map(Number), talk = process.argv.includes('-v');
let s0 = sd * 7919 + 13; Math.random = () => ((s0 = (s0 * 16807) % 2147483647), s0 / 2147483647);
const load = f => import(pathToFileURL(gamePath(f)).href), THREE = await import('three');
const [{ makeTraffic }, { height, roadX }, { unzip, unfield }] = await Promise.all(['js/traffic.js', 'js/land.js', 'js/car-model.js'].map(load));
const metas = {}; const look = async k => { const { META, DATA } = await load(`assets/cars/${k}.js`), group = null; return { meta: META, field: unfield(META.field, await unzip(DATA)), dents: [] }; };
const parked = { group: new THREE.Group(), body: new THREE.Group(), probe: () => null, dents: [] }; parked.group.position.set(roadX(-4) - 1.65, height(roadX(-4), -4), -4); parked.group.rotation.y = Math.atan2(9 * .018 * Math.cos(.072), 1);
const log = {}, G = { time: 0, car: parked, height, roadX, every: [], fire: (n, d) => { log[n] = (log[n] || 0) + 1; if (n === 'carstop') log['stop:' + d.why] = (log['stop:' + d.why] || 0) + 1; if (n === 'carhorn') for (const a of A) if (!a.me && Math.hypot(a.e.rig.pos.x - d.car.group.position.x, a.e.rig.pos.z - d.car.group.position.z) < 11 && Math.random() < .5) aim(a); events.push([n, d]); }, world: { now: { hour: 12 } } }, events = [];
// animals: walk to a place, stand there for a while. Half of the places are on the track
const A = Array.from({ length: many }, (_, i) => ({ me: i === 0, s: 1, r: null, t: 0, e: { rig: { pos: new THREE.Vector3(roadX(0) - 14 - 6 * i, 0, (i - 3) * 14), yaw: 0, v: 0, mode: 'free' } } })); G.every = A; G.pl = A[0]; G.me = A[0].e;
const aim = a => { const z = (Math.random() - .5) * 110, on = Math.random() < .3; a.to = [roadX(z) + (on ? (Math.random() - .5) * 3 : (Math.random() < .5 ? 1 : -1) * (5 + Math.random() * 14)), z]; a.t = on ? 4 + Math.random() * (Math.random() < .2 ? 120 : 26) : 5 + Math.random() * 30; a.pace = Math.random() < .12 ? 7 : 1.3; };
A.forEach(aim);
const walk = (a, dt) => { const r = a.e.rig, dx = a.to[0] - r.pos.x, dz = a.to[1] - r.pos.z, l = Math.hypot(dx, dz); if (l < .4) { r.v = 0; if ((a.t -= dt) < 0) aim(a); return; } r.yaw = Math.atan2(dx, dz); r.v = a.pace; r.pos.x += dx / l * r.v * dt; r.pos.z += dz / l * r.v * dt;
  // they do not walk through each other
  for (const b of A) if (b !== a) { const ex = r.pos.x - b.e.rig.pos.x, ez = r.pos.z - b.e.rig.pos.z, q = Math.hypot(ex, ez); if (q < 1.3 && q > 0) { r.pos.x += ex / q * (1.3 - q) * .5; r.pos.z += ez / q * (1.3 - q) * .5; } } };
const T = makeTraffic(G, { look }); await T.ready;
// how far two boxes are apart (less than nothing: they overlap)
const box = c => { const g = c.group.position, a = c.group.rotation.y; return { x: g.x, z: g.z, u: [Math.cos(a), -Math.sin(a)], f: [Math.sin(a), Math.cos(a)], hx: c.half.x, hz: c.half.z }; };
const apart = (a, b) => { let best = -9; for (const n of [a.u, a.f, b.u, b.f]) { const d = Math.abs((b.x - a.x) * n[0] + (b.z - a.z) * n[1]), r = q => q.hx * Math.abs(q.u[0] * n[0] + q.u[1] * n[1]) + q.hz * Math.abs(q.f[0] * n[0] + q.f[1] * n[1]); best = Math.max(best, d - r(a) - r(b)); } return best; };
const R = { cars: 0, by: {}, gap: 9, gapWho: '', run: [], bump: 0, longest: 0, ms: 0, msN: 0, worst: 0, w: 0, still: 0, a: 0, kmh: 0, away: 0, empty: 0, emptyMax: 0 }; const born = new Map(), live = new Map(); let last = 0, none = 0; const took = [];
const dt = 1 / 60, N = Math.round(min * 60 / dt);
for (let i = 0; i < N; i++) {
  G.time += dt; for (const a of A) walk(a, dt);
  const t0 = performance.now(); T.update(dt); const t1 = performance.now() - t0; if (T.cars.length > 1) took.push(t1);
  for (const c of T.cars) if (c !== parked && !live.has(c)) { live.set(c, { t: G.time, still: 0, z: c.at.z }); R.cars++; const k = c.kind + '/' + c.who; R.by[k] = (R.by[k] || 0) + 1; if (talk) console.log(G.time.toFixed(0) + ' s', k, c.dir, 'gap', (G.time - last).toFixed(0)); last = G.time; }
  for (const [c, q] of live) if (!T.cars.includes(c)) { R.longest = Math.max(R.longest, G.time - q.t); if (talk) console.log('   ', c.kind, 'gone after', (G.time - q.t).toFixed(0), 's at', c.at.z.toFixed(0), 'stood', q.still.toFixed(0)); live.delete(c); }
  if (process.env.AT && G.time > process.env.AT - 9 && G.time < +process.env.AT + 1 && i % 45 === 0) { console.log('t', G.time.toFixed(1), 'gate', T.gate.dir); for (const c of T.cars) if (c !== parked) console.log('   ', c.kind, c.who, c.dir, 'z', c.at.z.toFixed(1), 'w', c.at.w.toFixed(2), 'want', c.want.toFixed(2), 'v', c.v.toFixed(1), 'ask', c.ask.toFixed(1), c.mind.s, c.mind.told, 'still', c.mind.still.toFixed(0), 'firm', c.firm.toFixed(1), 'a', c.a.toFixed(1), 'hx', c.half.x, 'turned', (Math.sin(c.yaw - Math.atan(.162 * Math.cos(.018 * c.at.z)))).toFixed(2)); }
  if (T.cars.length === 1) { none += dt; R.emptyMax = Math.max(R.emptyMax, none); R.empty += dt; } else none = 0;
  for (const c of T.cars) { if (c === parked) continue; if (process.env.WHY && c.v === 0 && Math.round(G.time * 60) % 1200 === 0) console.log(G.time.toFixed(0), c.id, c.kind, c.dir, "z", c.at.z.toFixed(1), "w", c.at.w.toFixed(2), "want", c.want.toFixed(2), "ask", c.ask.toFixed(1), c.mind.s, "why", c.mind.told, "still", c.mind.still.toFixed(0), "gate", T.gate?.dir); const q = live.get(c); if (Math.abs(c.v) < .05) q.still += dt; R.still = Math.max(R.still, q.still); R.w = Math.max(R.w, Math.abs(c.at.w)); R.a = Math.max(R.a, Math.abs(c.a)); R.kmh = Math.max(R.kmh, Math.abs(c.v) * 3.6);
    if (!Number.isFinite(c.v + c.yaw + c.r.pitch + c.r.roll + c.group.position.x)) throw Error('NaN');
    const B = box(c); for (const k of T.cars) if (k !== c) { const d = apart(B, box(k)); if (d < R.gap) { R.gap = d; R.gapWho = `${c.kind} and ${k.kind} at z ${c.at.z.toFixed(0)}, ${(c.v * 3.6).toFixed(0)} and ${(k.v * 3.6).toFixed(0)} km/h, t ${G.time.toFixed(0)}`; } }
    for (const a of A) { const r = a.e.rig, ax = Math.sin(r.yaw), az = Math.cos(r.yaw); let push = 0, n = null; for (const k of [-.7, 0, .7]) { const p = c.probe(r.pos.x + ax * k, r.pos.z + az * k, .32); if (p && p.push > push) { push = p.push; n = p.n; } }
      if (!n) { a.out = G.time; continue; }
      const f = c.group.rotation.y, rel = (c.vel.x - ax * r.v) * n.x + (c.vel.z - az * r.v) * n.z, front = n.x * Math.sin(f) + n.z * Math.cos(f) > .7 ? c.v > 0 : n.x * Math.sin(f) + n.z * Math.cos(f) < -.7 ? c.v < 0 : false;
      r.pos.x += n.x * push; r.pos.z += n.z * push; // like the page, where solid things push animals out
      a.lean = (a.lean || 0) + dt; if (a.lean > 2.5) { a.lean = 0; aim(a); } // nobody pushes against a car for ever
      if (front && rel > 1 && G.time - (a.hit || -9) > 3) { a.hit = G.time; R.bump++; R.run.push(`${c.kind}/${c.who} ${(rel * 3.6).toFixed(0)} km/h, animal ${(r.v * 3.6).toFixed(0)} km/h, z ${c.at.z.toFixed(0)}, t ${G.time.toFixed(0)}`); c.hit({ x: r.pos.x - n.x * .4, y: height(r.pos.x, r.pos.z) + 1, z: r.pos.z - n.z * .4 }, new THREE.Vector3(-n.x, 0, -n.z), Math.min(1.2, rel / 12), a); a.to = [r.pos.x + n.x * 6, r.pos.z + n.z * 6]; } } }
}
// can anybody in the meadow see the place where cars appear? Line of sight from eyes 3 m up to the roof of the highest car
let seen = 0, looks = 0, clear = -99; for (const z of [-T.end, T.end]) for (let i = 0; i < 700; i++) { const r = 76 * Math.sqrt((i + .5) / 700), a = i * 2.39996, ex = r * Math.sin(a), ez = r * Math.cos(a), ey = height(ex, ez) + 3, cx = roadX(z), cy = height(cx, z) + 2.9; looks++; let hid = -99; for (let k = 1; k < 120; k++) { const t = k / 120, y = ey + (cy - ey) * t; hid = Math.max(hid, height(ex + (cx - ex) * t, ez + (z - ez) * t) - y); } if (hid < 0) seen++; clear = Math.max(clear, -hid); }
console.log(`${min} min, seed ${sd}, ${many} animals: ${R.cars} cars`, JSON.stringify(R.by)); console.log('events', JSON.stringify(log));
console.log('closest two cars', R.gap.toFixed(2), 'm:', R.gapWho, '| animals run into', R.bump, R.run.length ? '\n  ' + R.run.join('\n  ') : '');
console.log('longest visit', R.longest.toFixed(0), 's, longest stand', R.still.toFixed(0), 's, on the road now', T.cars.length - 1, '| empty road', (100 * R.empty / (min * 60)).toFixed(0), '% longest', R.emptyMax.toFixed(0), 's');
console.log('widest off the middle', R.w.toFixed(2), 'm, hardest pedal', R.a.toFixed(1), 'm/s2, fastest', R.kmh.toFixed(0), 'km/h', '| ms per frame with cars: half below', took.sort((a, b) => a - b)[took.length >> 1].toFixed(3), '95 of 100 below', took[took.length * .95 | 0].toFixed(3));
console.log('places in the meadow from which a car can be seen appearing:', seen, 'of', looks, '| least hidden by', (-clear).toFixed(2), 'm');
