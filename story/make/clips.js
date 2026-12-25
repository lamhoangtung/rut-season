(() => {
// before every clip the visitors of the last one go home
// slow(G, 0.5): from here on the film shows time at half its speed
const slow = (G, k) => { const t = (G.tick0 = G.tick); G.tick = d => t.call(G, d * k); };
// a chapter opens behind a dark screen of 0.8 s and with a film of its own: wait for both, then put him where the clip wants him
const free = (G, go, id = 'free') => { G.story.go(id); go(1.6); for (let i = 0; i < 12; i++) { if (G.view.busy) G.view.skip(); go(0.1); } if (G.view.busy) console.log('> still a film'); };
const home = G => { const sk = G.scene?.getObjectByName('spots')?.geometry.attributes.sk; if (sk) { for (let i = 0; i < sk.array.length; i += 4) if (sk.array[i] < 0.5) sk.array[i + 1] = -1e4; sk.needsUpdate = true; } if (G.tick0) { G.tick = G.tick0; G.tick0 = null; } G.wounds.clear?.(G.pl); G.pl.bleed = 0; G.pl.hp = G.pl.max || 100; for (const k in G.me.rig.hurt || {}) G.me.rig.hurt[k] = 0; const B = G.wild?.bear, h = B?.all[0]; if (h) { h.led = null; B.phase = 'away'; h.away = true; h.e.rig.place(-74 / h.s, -74 / h.s, 0); h.e.group.visible = false; } const W = G.wild?.wolves; if (W) { W.phase = 'away'; for (const w of W.all || G.wild.all.filter(o => o.kind === 'wolf')) { w.away = true; w.e.rig.place(-74 / w.s, (-60 + Math.random() * 8) / w.s, 0); w.e.group.visible = false; } } for (const o of G.wild?.all || []) { if (o.kind === 'wolf' || o.kind === 'bear') continue; const q = o.e.rig.pos; if (Math.hypot(q.x * o.s + 12, q.z * o.s + 9) < 34) o.e.rig.place((44 + Math.random() * 12) / o.s, (-52 - Math.random() * 12) / o.s, 1); } };
const C = {
  // Every clip: secs = length, set() puts the scene together and may return a function that is called before every frame.
  // him walking over the bitten lawn in the first light, seen from the side, all four legs in view
  walk: { secs: 5.5, set: ({ G, r, go, aim, bot, put, air, clearing, lawn }) => {
    free(G, go); air(7.7, 0.3, 0.2, 0.15); put(lawn.x - 1, lawn.z - 9, 0.02); clearing(16); bot({ dir: 0.02, speed: 1.6 }); go(3.2); aim(G.pl, 6.4, 1.3, 1.0, 35, 1.16, 0.35); } },
  // the same walk, low and close, so that only the legs and hooves matter
  legs: { secs: 4.5, set: ({ G, r, go, aim, bot, put, air, clearing, lawn }) => {
    free(G, go); air(8.4, 0.12, 0.2, 0.12); put(lawn.x - 1.5, lawn.z - 9, 0.02); clearing(16); bot({ dir: 0.02, speed: 1.45 }); go(3.4); aim(G.pl, 4, 1.25, 0.4, 25, 0.56, 0.12); slow(G, 0.6); } },
  // flat out along the track, where no grass hides the hooves
  gallop: { secs: 4.5, set: ({ G, r, print, go, eye, aim, bot, put, air, clearing, B }) => {
    free(G, go); air(17.6, 0.08, 0.3, 0.3); G.traffic.hold?.(true); const X = z => G.roadX(z), D = () => Math.atan2(X(r.pos.z + 7) - r.pos.x, 7); const pz = G.traffic.cars[0].group.position.z, z0 = pz > 0 ? -70 : pz + 9; print('parked', pz); put(X(z0), z0, 0); clearing(14); clearing(26, { x: X(z0 + 40), z: z0 + 40 }); const step = () => bot({ dir: D(), speed: 12 }); go(1.9, step); print('z', r.pos.z); window.__cam = () => { const z = r.pos.z + 6.4, x = X(z) + 1.3; eye(x, G.height(x, z) + 0.85, z, r.pos.x - 0.25, r.pos.y + 1.1, r.pos.z + 0.6, 38); }; slow(G, 0.5); return step; } },
  // two bulls with their antlers locked
  lock: { secs: 5, set: ({ G, r, S, go, eye, place, put, air, X, lawn, print }) => {
    S.go('young', 'win'); go(1.8); G.view.skip(); go(0.2); G.view.skip(); air(17.4, 0.12, 0.3, 0.3); const foe = G.bulls.find(h => h.role === 'young') || G.every.find(h => h.role === 'young') || G.bulls.find(h => !h.away && !h.dead); print('foe', G.bulls.map(h => [h.role, !!h.away, !!h.dead])); put(lawn.x, lawn.z - 2.4, 0); place(foe, lawn.x, lawn.z + 2.6, Math.PI); foe.mode = 'fight'; foe.anger = 1; foe.hp = foe.max; G.pl.hp = G.pl.max || 100;
    for (let i = 0; i < 240 && !G.rival.lock; i++) { if (i % 20 === 0) G.act('attack'); foe.e.rig.attack?.({ kind: 'jab' }); G.tick(1 / 30); }
    window.__cam = () => { const a = X(G.pl), b = X(foe), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2, y = G.height(x, z); eye(x + 6.4, y + 1.15, z + 1.6, x, y + 1.15, z, 38); }; go(0.2);
    let i = 0; return () => { if (i++ % 14 === 0) G.act('attack'); }; } },
  // the approach: he comes to her, noses meet, they walk side by side. The game's own film of it
  court: { secs: 7, set: ({ G, r, S, go, print }) => {
    S.go('first', 'court'); go(3.6); const h = G.cows.find(o => !o.expecting && !o.calf && !o.away); r.place(h.e.rig.pos.x * h.s - 3, h.e.rig.pos.z * h.s - 3, 0.7); go(0.2); G.court.begin(h); h.trust = 1; Object.assign(G.court.suit, { touches: 3, did: [1, 2], step: 'stand' }); go(0.4); G.offers()?.run(); print('film', !!G.court.scene); go(3.0); } },
  lie: { secs: 6, set: ({ G, r, go, aim, put, air, clearing, lawn }) => {
    free(G, go); air(17.9, 0.15, 0.3, 0.12); put(lawn.x - 2.6, lawn.z + 1.6, 0.25); clearing(16); go(1); r.act('lie', { bed: 0 }); go(1.1); aim(G.pl, 5.2, 1.2, 1.2, 38, 0.8, 0.1); } },
  // a pickup comes along the track while the herd waits beside it
  car: { secs: 4.5, set: ({ G, r, go, eye, place, put, air, X, print, clearing }) => {
    free(G, go); air(9.2, 0.15, 0.2, 0.2); G.traffic.hold?.(false); const rx = z => G.roadX(z); put(rx(30) - 14, 30, 0); clearing(60, { x: rx(0), z: 0 }); G.traffic.call('pickup'); let k = null; const cows = G.cows.filter(h => !h.calf).slice(0, 4);
    for (let i = 0; i < 2400; i++) { G.tick(1 / 30); k = G.traffic.cars.find(q => q !== G.traffic.cars[0] && q.v > 4 && Math.abs(q.group.position.z) < 26); if (k) break; }
    if (!k) return print('no car'); let p = k.group.position.clone(); go(0.1); const s = Math.sign(k.group.position.z - p.z) || 1; cows.forEach((h, j) => { const z = k.group.position.z + s * (9 + j * 6); place(h, rx(z) - 9 - (j % 2) * 3, z, 1.4 + j * 0.2); }); print('car', k.kind, k.v, s);
    window.__cam = () => { const q = k.group.position, z = q.z + s * 6.2, x = rx(z) + 4.6; eye(x, G.height(x, z) + 1.35, z, q.x - 0.3, q.y + 0.95, q.z + s * 0.6, 44); }; } },
  bear: { secs: 4.5, set: ({ G, r, go, aim, put, air, clearing, lawn }) => {
    free(G, go); air(8.6, 0.35, 0.4, 0.15); put(lawn.x + 1, lawn.z - 10, 0); clearing(20); const B = G.wild.bear, h = B.all[0]; B.phase = 'led'; h.away = false; h.e.group.visible = true; h.e.rig.place((lawn.x - 2) / h.s, (lawn.z + 1) / h.s, 0.75); h.led = { dir: null, speed: 0, face: null, be: { threat: 1 } }; go(1.2); aim(h, 5.4, 0.7, 0.85, 38, 1.3, 0.1);
    let i = 0; return () => { if (i++ === 16) h.led.be = { rear: 1 }; }; } },
  wolves: { secs: 5, set: ({ G, r, go, eye, put, air, X, clearing, lawn, print }) => {
    free(G, go); air(8.1, 0.45, 0.35, 0.15); put(lawn.x - 2, lawn.z, 0.4); clearing(22); G.level = 1; G.pl.hp = 90; const W = G.wild.wolves; G.wild.calm?.(false); W.calm = false; W.phase = 'away'; W.send({ n: 4, from: { x: lawn.x - 3.5, z: lawn.z + 11 }, target: 'player' }); print('sent', W.phase, !!W.target); const w = () => G.wild.all.filter(h => h.kind === 'wolf' && !h.away && !h.dead), D = h => Math.hypot(X(h).x - r.pos.x, X(h).z - r.pos.z); for (let i = 0; i < 90; i++) { G.tick(1 / 30); if (Math.min(...w().map(D)) < 8) break; }
    print('wolves', W.phase, w().map(h => D(h).toFixed(1))); let q = null; window.__cam = () => { const a = X(G.pl), l = w().sort((u, v) => D(u) - D(v)).slice(0, 2).map(X), o = l.length ? { x: (l[0].x + l[l.length - 1].x) / 2 - a.x, z: (l[0].z + l[l.length - 1].z) / 2 - a.z } : { x: 0, z: 0 }, f = Math.min(0.5, 2.8 / (Math.hypot(o.x, o.z) || 1)), m = { x: a.x + o.x * f, z: a.z + o.z * f }; q = q ? { x: q.x + (m.x - q.x) * 0.05, z: q.z + (m.z - q.z) * 0.05 } : m; const y = G.height(q.x, q.z); eye(q.x + 7.4, y + 1.25, q.z - 1.5, q.x, y + 0.9, q.z, 50); }; } },
  snow: { secs: 5, set: ({ G, r, print, go, aim, bot, put, air, clearing, lawn }) => {
    free(G, go, 'snow'); air(9.4, 0.22, 0.75, 0.2, 1); put(lawn.x - 1.5, lawn.z - 9, 0.02); clearing(16); bot({ dir: 0.02, speed: 1.5 }); const white = () => G.world.snow(1, 0); white(); go(3.4, white); print('snow', G.world.white); aim(G.pl, 6.4, 0.95, 1.15, 35, 1.15, 0.35); return white; } },
  june: { secs: 6.5, set: ({ S, go }) => { S.go('june'); go(7.6); } },
  bugle: { secs: 5, set: ({ G, r, go, put, air, eye, clearing, lawn }) => {
    free(G, go); air(7.4, 0.45, 0.15, 0.05); put(lawn.x, lawn.z, 0.5); clearing(18); go(1); window.__cam = () => { const q = G.me.headPoint ? G.me.headPoint(0, 0.2, 0) : r.P[r.ix.head], a = r.yaw + 1.15; eye(q.x + Math.sin(a) * 2.6, q.y - 0.1, q.z + Math.cos(a) * 2.6, q.x - Math.sin(r.yaw) * 0.25, q.y, q.z - Math.cos(r.yaw) * 0.25, 32); }; r.bugle(); go(0.8); } },

  // ---- single pictures (one frame, larger) ----
  // the same view as the very first playable minute: from behind, the herd ahead, aspens on the left
  s_own: { still: 1, set: ({ G, r, print, go, aim, put, air, place, clearing, lawn }) => { free(G, go); air(8.9, 0.12, 0.25, 0.2); put(lawn.x + 6, lawn.z, -1.57); clearing(12); go(1); const c = G.cows.filter(h => !h.calf).slice(0, 5); c.forEach((h, j) => place(h, lawn.x - 14 - (j % 3) * 4, lawn.z + 13 - j * 5.5, 0.6 + j)); go(0.6); put(lawn.x + 6, lawn.z, -1.57); go(0.1); print('yaw', r.yaw); aim(() => ({ x: r.pos.x, y: r.pos.y, z: r.pos.z, yaw: -1.57 }), 7, Math.PI, 2.5, 40, 1.5, 0.6); } },
  // the head from the side, mouth a little open, as in the first coloured draft
  s_head: { still: 1, set: ({ G, r, go, head, put, air, clearing, lawn }) => { free(G, go); air(8.4, 0.1, 0.2, 0.1); put(lawn.x, lawn.z, 0.05); clearing(18); go(1.6); head(G.pl, 2.3, 1.45, 0.05, 32, 0.02, 0.24); } },
  s_legs: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn }) => { free(G, go); air(8.4, 0.1, 0.2, 0.1); put(lawn.x - 2.2, lawn.z + 1.6, 0.05); clearing(18); go(1.6); aim(G.pl, 3.1, 1.0, 0.55, 27, 0.5, 0.02); } },
  s_wound: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn, print }) => { free(G, go); air(8.4, 0.1, 0.2, 0.1); put(lawn.x, lawn.z, 0.05); clearing(18); go(1); const V = r.pos.constructor, P = (n, dx, dy) => { const q = r.P[r.ix[n]].clone(); q.addScaledVector(new V(Math.cos(r.yaw), 0, -Math.sin(r.yaw)), dx); q.y += dy; return q; }; print(G.wounds.add(G.pl, P('hips', 0.35, -0.05), new V(-1, 0, 0), 0.9), G.wounds.add(G.pl, P('scapL', 0.3, -0.1), new V(-1, 0, 0), 0.7), G.wounds.add(G.pl, P('neck1', 0.35, 0), new V(-1, 0, 0), 1)); go(5); aim(G.pl, 2.9, 1.5, 1.3, 31, 1.14, -0.28); } },
  s_moon: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn }) => { free(G, go); air(23, 0.1, 0.12, 0.2); put(lawn.x, lawn.z, 0.05); clearing(18); go(1.2); aim(G.pl, 6.2, 1.3, 0.9, 36, 1.2, 0.2); } },
  s_eye: { still: 1, set: ({ G, r, go, eye, put, air, clearing, lawn }) => { free(G, go); air(8.4, 0.1, 0.2, 0.1); put(lawn.x, lawn.z, 0.05); clearing(30); go(1.6); window.__cam = () => { const V = r.pos.constructor, a = G.me.headPoint(2.3, 0.2, 0.02, new V()), b = G.me.headPoint(0, 0.2, 0.02, new V()); eye(a.x, a.y, a.z, b.x, b.y, b.z, 9.5); }; } },
  s_wolf: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn, kind }) => { free(G, go); air(8.6, 0.15, 0.3, 0.1); put(lawn.x, lawn.z - 30, 0); clearing(18, { x: lawn.x, z: lawn.z }); const h = kind('wolf'); G.wild.wolves.phase = 'led'; h.away = false; h.e.group.visible = true; h.e.rig.place(lawn.x / h.s, lawn.z / h.s, 0.2); go(0.3); h.e.rig.place(lawn.x / h.s, lawn.z / h.s, 0.2); go(0.05); aim(h, 2.9, 0.95, 0.75, 30, 0.6, 0.15); } },
  s_bear: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn }) => { free(G, go); air(8.6, 0.15, 0.3, 0.1); put(lawn.x, lawn.z - 9, 0); clearing(18); const B = G.wild.bear, h = B.all[0]; B.phase = 'led'; h.away = false; h.e.group.visible = true; h.e.rig.place((lawn.x - 2) / h.s, lawn.z / h.s, 0.75); h.led = { dir: null, speed: 0, face: null, be: { rear: 1 } }; go(1.7); aim(h, 5.2, 0.75, 0.9, 36, 1.35, 0.1); } },
  s_bison: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn, kind }) => { free(G, go); air(8.6, 0.15, 0.3, 0.1); put(lawn.x, lawn.z - 30, 0); clearing(18, { x: lawn.x, z: lawn.z }); const h = kind('bison'); h.away = false; h.e.group.visible = true; h.e.rig.place(lawn.x / h.s, lawn.z / h.s, 0.2); go(0.4); aim(h, 5, 1.0, 1.0, 32, 0.95, 0.1); } },
  s_deer: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn, kind }) => { free(G, go); air(8.6, 0.15, 0.3, 0.1); put(lawn.x, lawn.z - 40, 0); clearing(18, { x: lawn.x, z: lawn.z }); const h = kind('deer'); h.away = false; h.e.group.visible = true; h.e.rig.place((lawn.x - 1.5) / h.s, lawn.z / h.s, 0.2); go(0.3); aim(h, 3.3, 1.1, 0.8, 32, 0.72, 0.1); } },
  s_graze: { still: 1, set: ({ G, r, go, aim, put, air, clearing, lawn, print }) => { free(G, go); air(9.1, 0.18, 0.25, 0.15); put(lawn.x - 3.4, lawn.z + 1, 0.1); clearing(16); go(0.6); print(G.offers()?.verb); G.offers()?.run(); go(3.6); aim(G.pl, 4.6, 1.15, 0.8, 33, 0.72, 0.55); } },
  s_aspen: { still: 1, set: ({ G, r, go, aim, put, air, lawn }) => { free(G, go); air(8.9, 0.1, 0.25, 0.2); put(-29, -47, -0.9); go(1); aim(G.pl, 9, 1.9, 1.2, 46, 1.9, 0); } },
  // the last picture: evening, him from behind, the herd and the mountains ahead
  s_end: { still: 1, set: ({ G, r, go, aim, put, air, place, clearing, lawn }) => { free(G, go); air(18.3, 0.35, 0.35, 0.15); put(lawn.x + 6, lawn.z, -1.45); clearing(12); go(1); G.cows.filter(h => !h.calf).slice(0, 5).forEach((h, j) => place(h, lawn.x - 13 - (j % 3) * 3, lawn.z + 9 - j * 5, 0.6 + j)); go(0.6); put(lawn.x + 6, lawn.z, -1.45); go(0.1); aim(() => ({ x: r.pos.x, y: r.pos.y, z: r.pos.z, yaw: -1.57 }), 5.6, Math.PI + 0.42, 1.35, 44, 1.5, 0.8); } },
  s_calf: { still: 1, set: ({ S, G, X, go, eye }) => { S.go('june'); go(1); G.view.skip(); go(2); const h = G.cows.find(c => c.calf && !c.away) || G.all.find(c => c.calf && !c.away), q = X(h); window.__cam = () => { const q = X(h), a = q.yaw + 1.2; eye(q.x + Math.sin(a) * 3.4, G.height(q.x, q.z) + 0.9, q.z + Math.cos(a) * 3.4, q.x, G.height(q.x, q.z) + 0.65, q.z, 36); }; } },
};
// p_<film>: one large picture out of the film, a third of the way in
for (const n of Object.keys(C)) if (!C[n].still) C['p_' + n] = { still: 1, set: k => { const f = C[n].film(k) || (() => {}), N = Math.round(C[n].secs * 24 * (C[n].peak ?? 0.35)); for (let i = 0; i < N; i++) { f(i / 24); k.G.tick(1 / 48); k.G.tick(1 / 48); } } };
for (const c of Object.values(C)) c.film = c.set;
for (const c of Object.values(C)) { const f = c.set; c.set = k => { home(k.G); return f(k); }; }
return C;
})()
