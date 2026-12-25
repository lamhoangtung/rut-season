(() => {
  // The shots of the trailer. Each one puts its scene together in set() and may return a function that runs before every frame.
  // SHOTS: dawn bugle walk run jump drink rest car stare clash lock win court wolves bear snow june end
  const r = G.me.rig, B = G.input.bot, S = G.story, cam = G.cam, lawn = { x: -12, z: -9 };
  const X = h => ({ x: h.e.rig.pos.x * h.s, y: h.e.rig.pos.y * h.s, z: h.e.rig.pos.z * h.s, yaw: h.e.rig.yaw }), print = (...a) => console.log('>', ...a.map(v => (typeof v === 'string' ? v : JSON.stringify(v))));
  const go = (t, f, hz = 30) => { for (let i = 0; i < Math.round(t * hz); i++) f?.(i / hz), G.tick(1 / hz); };
  const eye = (x, y, z, tx, ty, tz, fov) => { cam.fov = fov; cam.updateProjectionMatrix(); cam.position.set(x, Math.max(y, G.height(x, z) + 0.25), z); cam.lookAt(tx, ty, tz); };
  // The camera beside an animal: a > b over secs. yaw from its nose, d = distance, up = height of the eye, look = height of the point it looks at,
  // ahead = that point in front of its middle. A hand holds it, so it is never quite still
  const mix = (a, b, k) => a + (b - a) * k, ease = k => ((k = Math.min(1, Math.max(0, k))), k * k * (3 - 2 * k)), hand = (t, i) => Math.sin(t * 1.1 + i * 2) * 0.5 + Math.sin(t * 2.3 + i) * 0.3 + Math.sin(t * 3.9 + i * 3) * 0.12;
  const film = (o, a, b, secs, soft = 1) => {
    const F = { d: 5, yaw: 1, up: 1.2, fov: 34, look: 1.1, ahead: 0, ...a }, Z = { ...F, ...b }; let last = null;
    window.__cam = () => {
      const t = window.__t || 0, k = soft ? ease(t / secs) : t / secs, v = n => mix(F[n], Z[n], k), q = typeof o === 'function' ? o() : o.e ? X(o) : o, a = (q.yaw || 0) + v('yaw'), y0 = q.y ?? G.height(q.x, q.z); last = last == null ? y0 : last + (y0 - last) * 0.12;
      const tx = q.x + Math.sin(q.yaw || 0) * v('ahead'), tz = q.z + Math.cos(q.yaw || 0) * v('ahead'), w = 0.004 * v('d');
      eye(tx + Math.sin(a) * v('d') + hand(t, 1) * w, last + v('up') + hand(t, 2) * w, tz + Math.cos(a) * v('d') + hand(t, 3) * w, tx + hand(t, 4) * w, last + v('look') + hand(t, 5) * w, tz, v('fov'));
    };
  };
  const headOf = (h = G.pl) => () => { const q = (h.e || G.me).headPoint(0, 0.2, 0), g = h.e.rig.yaw; return { x: q.x, y: q.y, z: q.z, yaw: g }; };
  const bot = o => { for (const k in B) delete B[k]; Object.assign(B, o || {}); };
  const put = (x, z, yaw) => { r.place(x, z, yaw); G.view.yaw = yaw + Math.PI; G.view.snap(); };
  const place = (h, x, z, yaw) => { h.away = false; h.e.rig.place(x / h.s, z / h.s, yaw); };
  const clearing = (d = 26, q = r.pos) => { for (const h of G.all) if (h !== G.pl && Math.hypot(X(h).x - q.x, X(h).z - q.z) < d) place(h, X(h).x + 40, X(h).z + 34, 1); };
  const air = (hour, fog = 0.15, cloud = 0.2, wind = 0.25, snow = 0, green = 0, rain = 0) => G.world.set({ hour, fog, cloud, wind, rain, snow, green }, 0);
  const slow = k => { const t = (G.tick0 = G.tick); G.tick = d => t.call(G, d * k); };
  const kind = k => G.wild.all.find(h => h.kind === k && !h.dead);
  const free = (id = 'free', step) => { S.go(id, step); go(1.6); for (let i = 0; i < 12; i++) { if (G.view.busy) G.view.skip(); go(0.1); } };
  // before every shot the visitors of the last one go home and he is whole again
  const fresh = () => {
    if (G.tick0) { G.tick = G.tick0; G.tick0 = null; } bot(); G.auto = null; window.__cam = null; if (r.mode === 'act') r.stopAct?.(); G.view.skip?.();
    const sk = G.scene?.getObjectByName('spots')?.geometry.attributes.sk; if (sk) { for (let i = 0; i < sk.array.length; i += 4) if (sk.array[i] < 0.5) sk.array[i + 1] = -1e4; sk.needsUpdate = true; }
    G.wounds.clear?.(G.pl); G.pl.bleed = 0; G.pl.hp = G.pl.max || 100; for (const k in r.hurt || {}) r.hurt[k] = 0;
    const off = (h, z = -74) => { h.led = null; h.away = true; h.e.rig.place(-74 / h.s, z / h.s, 0); h.e.group.visible = false; }, bear = G.wild?.bear, wolves = G.wild?.wolves; if (bear?.all[0]) { bear.phase = 'away'; off(bear.all[0]); } if (wolves) { wolves.phase = 'away'; for (const [i, w] of G.wild.all.filter(o => o.kind === 'wolf').entries()) off(w, -60 + i * 3); }
    for (const o of G.wild?.all || []) { if (o.kind === 'wolf' || o.kind === 'bear') continue; const q = X(o); if (Math.hypot(q.x + 12, q.z + 9) < 34) o.e.rig.place((44 + Math.random() * 12) / o.s, (-52 - Math.random() * 12) / o.s, 1); }
  };
  const cows = () => G.cows.filter(h => !h.calf && !h.dead);
  // two bulls on the lawn, nose to nose along z
  const ring = (gap, hour = 17.4) => {
    S.go('young', 'win'); go(1.8); G.view.skip(); go(0.2); G.view.skip(); air(hour, 0.14, 0.3, 0.3); const foe = G.bulls.find(h => h.role === 'young') || G.bulls.find(h => !h.away && !h.dead); clearing(24, lawn); put(lawn.x, lawn.z - gap / 2, 0); place(foe, lawn.x, lawn.z + gap / 2, Math.PI); foe.hp = foe.max; foe.stam = 1; G.pl.hp = G.pl.max || 100; G.pl.stam = 1; return foe; };
  const between = foe => () => { const a = X(G.pl), b = X(foe), x = (a.x + b.x) / 2, z = (a.z + b.z) / 2; return { x, z, y: G.height(x, z), yaw: 0 }; };
  const shots = {
    // the herd in the mist, the sun not yet over the ridge
    dawn: { secs: 4.5, set() {
      free(); air(6.9, 0.75, 0.2, 0.12); put(lawn.x + 3, lawn.z - 6, -1.2); clearing(40); go(0.6); cows().slice(0, 7).forEach((h, j) => { place(h, lawn.x - 4 - j * 3.6 + (j % 2) * 2, lawn.z + 6 + (j % 3) * 4.5, -1.3 + ((j * 37) % 7) * 0.32); if (j % 3 !== 1) h.e.rig.act?.('graze'); });
      put(lawn.x + 3, lawn.z - 1, -1.25); bot({ dir: -1.25, speed: 1.4 }); go(1.2); film({ x: lawn.x - 7, z: lawn.z + 3, yaw: 0 }, { d: 15, yaw: 2.35, up: 1.5, fov: 40, look: 2.4 }, { d: 13.4, yaw: 2.18, up: 1.9 }, 4.5, 0); } },
    // his face, and then his voice
    bugle: { secs: 4.5, set() {
      free(); air(7.5, 0.4, 0.15, 0.05); put(lawn.x, lawn.z, 0.5); clearing(18); go(1.5); film(headOf(), { d: 3.7, yaw: 1.12, up: -0.2, fov: 37, look: 0.16, ahead: -0.4 }, { d: 2.7, yaw: 0.92, up: -0.3, look: 0.12 }, 4.5, 0); r.bugle(); go(0.25); } },
    walk: { secs: 1.5, set() {
      free(); air(8.4, 0.12, 0.2, 0.12); put(lawn.x - 1.5, lawn.z - 9, 0.02); clearing(16); bot({ dir: 0.02, speed: 1.5 }); go(3.4); film(G.pl, { d: 3.5, yaw: 0.95, up: 0.34, fov: 27, look: 0.52, ahead: 0.2 }, { yaw: 1.25, up: 0.4 }, 1.5, 0); } },
    run: { secs: 1.5, set() {
      free(); air(17.6, 0.08, 0.3, 0.3); G.traffic.hold?.(true); const R = z => G.roadX(z), D = () => Math.atan2(R(r.pos.z + 7) - r.pos.x, 7), pz = G.traffic.cars[0].group.position.z, z0 = pz > 0 ? -70 : pz + 9; put(R(z0), z0, 0); clearing(14); clearing(26, { x: R(z0 + 40), z: z0 + 40 }); const step = () => bot({ dir: D(), speed: 12 }); go(2.1, step); window.__cam = () => { const z = r.pos.z + 5.8, x = R(z) + 1.5; eye(x, G.height(x, z) + 0.62, z, r.pos.x - 0.2, r.pos.y + 1.15, r.pos.z + 0.6, 40); }; slow(0.72); return step; } },
    jump: { secs: 1.5, set() {
      free(); air(8.9, 0.15, 0.25, 0.2); const L = G.world.logs[2], a = L.a, nx = Math.sin(a), nz = Math.cos(a); put(L.x - nx * 13, L.z - nz * 13, a); clearing(24, L); const step = () => bot({ dir: a, speed: 8.5 }); let i = 0; for (; i < 90; i++) { step(); G.tick(1 / 30); if (Math.hypot(r.pos.x - L.x, r.pos.z - L.z) < 4.6) break; } print('jump from', Math.hypot(r.pos.x - L.x, r.pos.z - L.z), r.v);
      film({ x: L.x, z: L.z, yaw: a }, { d: 6, yaw: -0.85, up: 0.7, fov: 50, look: 1.6 }, { yaw: -0.98 }, 1.5, 0); slow(0.62); let n = 0; return t => { step(); if (n++ === 0) G.act('jump'); }; } },
    drink: { secs: 1.5, set() {
      free(); air(8.2, 0.3, 0.2, 0.08); G.pl.water = 0.4; put(-26.2, 7, -1.57); clearing(24); let x = -23; while (G.world.water.depth(x, 7) < 0.05 && x > -36) x -= 0.1; put(x + 0.55, 7, -1.57); print('creek', x); go(0.5); r.act('drink'); go(2.4); film(headOf(), { d: 3.5, yaw: 0.75, up: 0.5, fov: 38, look: 0.42, ahead: -0.4 }, { d: 3.1, yaw: 0.9 }, 1.5, 0); } },
    rest: { secs: 1.5, set() {
      free(); air(17.9, 0.15, 0.3, 0.12); put(lawn.x - 2.6, lawn.z + 1.6, 0.25); clearing(16); cows().slice(0, 2).forEach((h, j) => { place(h, lawn.x - 7 - j * 2, lawn.z + 6 - j * 5, 0.8 - j); h.e.rig.act?.('lie'); }); go(1); r.act('lie', { bed: 0 }); go(6); film(G.pl, { d: 4.6, yaw: 0.85, up: 0.9, fov: 36, look: 0.75, ahead: 0.3 }, { yaw: 1.0, d: 4.3 }, 1.5, 0); } },
    // he crosses in front of a pickup that comes round the bend
    car: { secs: 3, set() {
      free(); air(9.2, 0.15, 0.2, 0.2); G.traffic.hold?.(false); const rx = z => G.roadX(z); put(rx(30) - 14, 30, 0); clearing(60, { x: rx(0), z: 0 }); G.traffic.call('pickup'); let k = null; for (let i = 0; i < 2400; i++) { G.tick(1 / 30); k = G.traffic.cars.find(q => q !== G.traffic.cars[0] && q.v > 4 && Math.abs(q.group.position.z) < 26); if (k) break; } if (!k) return print('no car');
      const p0 = k.group.position.clone(); go(0.1); const s = Math.sign(k.group.position.z - p0.z) || 1; cows().slice(0, 4).forEach((h, j) => { const z = k.group.position.z + s * (9 + j * 6); place(h, rx(z) - 8 - (j % 2) * 3, z, 1.4 + j * 0.2); }); const z1 = k.group.position.z + s * 15; put(rx(z1) - 6.5, z1, 1.5); go(0.05); print('car', k.kind, k.v, s);
      window.__cam = () => { const t = window.__t, q = k.group.position, z = q.z + s * (6.6 - t * 0.5), x = rx(z) + 4.4; eye(x, G.height(x, z) + 1.25, z, q.x - 0.4, q.y + 0.95, q.z + s * 0.8, 46); }; } },
    // two bulls side by side, measuring each other
    stare: { secs: 1.5, set() { const foe = ring(5.4); foe.mode = 'stand'; go(0.3); put(lawn.x, lawn.z - 2.7, 0); place(foe, lawn.x, lawn.z + 2.7, Math.PI); go(0.1); print('foe', foe.role, foe.mode); film(between(foe), { d: 6.4, yaw: 1.75, up: 0.85, fov: 36, look: 1.25 }, { d: 5.9, yaw: 1.6 }, 1.5, 0); return () => bot({ dir: 0, speed: 0 }); } },
    clash: { secs: 2.25, set() { const foe = ring(5.2); foe.mode = 'fight'; foe.anger = 1; go(0.1); film(between(foe), { d: 5.4, yaw: 1.5, up: 1.0, fov: 38, look: 1.2 }, { d: 4.3, yaw: 1.3 }, 2.25, 0); let i = 0; slow(0.6); return () => { if (i++ % 20 === 0) { G.act('attack'); if (i < 3) foe.e.rig.attack?.({ kind: 'charge' }); } }; } },
    lock: { secs: 2.25, set() { const foe = ring(4.9); foe.mode = 'fight'; foe.anger = 1; for (let i = 0; i < 240 && !G.rival.lock; i++) { if (i % 20 === 0) G.act('attack'); foe.e.rig.attack?.({ kind: 'jab' }); G.tick(1 / 30); } go(0.3); print('lock', !!G.rival.lock); film(between(foe), { d: 3.5, yaw: 1.9, up: 0.95, fov: 36, look: 1.15 }, { d: 3.2, yaw: 1.45 }, 2.25, 0); let i = 0; return () => { if (i++ % 28 === 0) G.act('attack'); }; } },
    // it is over: the wounds, the breath, the other one leaving
    win: { secs: 1.5, set() {
      const foe = ring(5, 18.1); const V = r.pos.constructor, P = (n, dx, dy) => { const q = r.P[r.ix[n]].clone(); q.addScaledVector(new V(Math.cos(r.yaw), 0, -Math.sin(r.yaw)), dx); q.y += dy; return q; }; foe.mode = 'leave'; go(0.3); put(lawn.x, lawn.z, 0.05); place(foe, lawn.x - 7, lawn.z + 9, -0.7); G.cast?.leave?.(foe); G.wounds.add(G.pl, P('scapL', 0.3, -0.1), new V(-1, 0, 0), 0.8); G.wounds.add(G.pl, P('neck1', 0.35, 0), new V(-1, 0, 0), 1); G.pl.stam = 0.15; go(1.2);
      film(headOf(), { d: 3.0, yaw: 0.9, up: -0.1, fov: 34, look: -0.22, ahead: -0.45 }, { d: 2.7, yaw: 1.05 }, 1.5, 0); return () => { foe.e.rig.go?.({ dir: -0.7, speed: 3 }); }; } },
    // the game's own film of the two of them
    court: { secs: 6, set() {
      S.go('first', 'court'); go(3.6); const h = G.cows.find(o => !o.expecting && !o.calf && !o.away); r.place(h.e.rig.pos.x * h.s - 3, h.e.rig.pos.z * h.s - 3, 0.7); go(0.2); G.court.begin(h); h.trust = 1; Object.assign(G.court.suit, { touches: 3, did: [1, 2], step: 'stand' }); h.frank = 3; h.warm = 2; h.slow = -3; go(0.4); G.offers()?.run(); const seen = [];
      // the part where their noses meet
      for (let i = 0; i < 30 * 30 && G.court.scene; i++) { G.tick(1 / 30); const w = G.court.scene.step; if (w !== seen.at(-1)) seen.push(w); if (w === 'nose') break; } go(2.3); print('film', seen); } },
    wolves: { secs: 2.25, set() {
      free(); air(7.3, 0.6, 0.45, 0.15); put(lawn.x - 2, lawn.z, 0.4); clearing(22); G.level = 1; const W = G.wild.wolves; G.wild.calm?.(false); W.calm = false; W.phase = 'away'; W.send({ n: 4, from: { x: lawn.x - 3.5, z: lawn.z + 11 }, target: 'player' }); const w = () => G.wild.all.filter(h => h.kind === 'wolf' && !h.away && !h.dead), D = h => Math.hypot(X(h).x - r.pos.x, X(h).z - r.pos.z); for (let i = 0; i < 120; i++) { G.tick(1 / 30); if (Math.min(...w().map(D)) < 6.5) break; } print('wolves', W.phase, w().map(h => D(h).toFixed(1)));
      let q = null; window.__cam = () => { const a = X(G.pl), l = w().sort((u, v) => D(u) - D(v)).slice(0, 2).map(X), o = l.length ? { x: (l[0].x + l[l.length - 1].x) / 2 - a.x, z: (l[0].z + l[l.length - 1].z) / 2 - a.z } : { x: 0, z: 0 }, f = Math.min(0.5, 2.6 / (Math.hypot(o.x, o.z) || 1)), m = { x: a.x + o.x * f, z: a.z + o.z * f }; q = q ? { x: mix(q.x, m.x, 0.04), z: mix(q.z, m.z, 0.04) } : m; const y = G.height(q.x, q.z), t = window.__t; eye(q.x + 6.4 - t * 0.3, y + 0.85, q.z - 1.2 + t * 0.4, q.x, y + 0.85, q.z, 48); }; } },
    bear: { secs: 3, set() {
      free(); air(8.6, 0.4, 0.4, 0.15); put(lawn.x + 1, lawn.z - 10, 0); clearing(20); const W = G.wild.bear, h = W.all[0]; W.phase = 'led'; h.away = false; h.e.group.visible = true; h.e.rig.place((lawn.x - 2) / h.s, (lawn.z + 1) / h.s, 0.75); h.led = { dir: null, speed: 0, face: null, be: { threat: 1 } }; go(1.2); film(h, { d: 4.1, yaw: 0.62, up: 0.6, fov: 44, look: 1.15, ahead: 0.1 }, { d: 3.4, yaw: 0.5, up: 0.45, look: 1.55 }, 3, 0); let i = 0; return t => { if (t > 0.2 && !i++) h.led.be = { rear: 1 }; }; } },
    snow: { secs: 3.75, set() {
      free('snow'); air(9.4, 0.3, 0.8, 0.3, 1); put(lawn.x - 1.5, lawn.z - 9, 0.02); clearing(16); const white = () => G.world.snow(1, 0); white(); cows().slice(0, 5).forEach((h, j) => place(h, lawn.x - 1.2 + ((j % 2) * 2 - 1) * 1.1, lawn.z - 13.5 - j * 3.2, 0.02)); const step = () => { white(); bot({ dir: 0.02, speed: 1.5 }); cows().slice(0, 5).forEach(h => (h.led = { dir: 0.02, speed: 1.5 })); }; go(3.4, step); film(G.pl, { d: 6.6, yaw: 0.62, up: 1.05, fov: 36, look: 1.25, ahead: -0.6 }, { d: 5.8, yaw: 0.8 }, 3.75, 0); return step; } },
    june: { secs: 4.5, async set() {
      S.go('june'); go(1); G.view.skip(); await new Promise(ok => setTimeout(ok, 4000)); /* its spotted coat has to arrive first */ go(2.5); const h = G.all.find(c => c.calf && !c.away), m = cows().sort((a, b) => Math.hypot(X(a).x - X(h).x, X(a).z - X(h).z) - Math.hypot(X(b).x - X(h).x, X(b).z - X(h).z))[0]; print('mother', Math.hypot(X(m).x - X(h).x, X(m).z - X(h).z));
      const q0 = X(h), away = Math.atan2(X(h).x - X(m).x, X(h).z - X(m).z); let q = { x: q0.x, z: q0.z, yaw: 0 }; film(() => { const c = X(h); q.x = mix(q.x, c.x, 0.03); q.z = mix(q.z, c.z, 0.03); return { x: q.x, z: q.z, y: G.height(q.x, q.z), yaw: 0 }; }, { d: 4.0, yaw: away + 0.75, up: 0.8, fov: 36, look: 0.72 }, { d: 3.0, yaw: away + 0.45, up: 0.7, look: 0.56 }, 4.5, 0); } },
    // evening, from behind him: the herd and the mountains. The name of the game goes here
    end: { secs: 7.5, set() {
      free(); air(18.35, 0.4, 0.35, 0.15); put(lawn.x + 6, lawn.z, -1.45); clearing(12); go(1); cows().slice(0, 6).forEach((h, j) => { place(h, lawn.x - 13 - (j % 3) * 4, lawn.z + 10 - j * 4.6, 0.6 + j); if (j % 2) h.e.rig.act?.('graze'); }); go(0.6); put(lawn.x + 6, lawn.z, -1.45); go(0.1); film(() => ({ x: r.pos.x, y: r.pos.y, z: r.pos.z, yaw: -1.57 }), { d: 5.2, yaw: Math.PI + 0.42, up: 1.3, fov: 44, look: 1.9, ahead: 0.8 }, { d: 7.6, yaw: Math.PI + 0.3, up: 1.7, look: 2.3 }, 7.5, 0); let i = 0; return t => { if (t > 4.2 && !i++) r.bugle(); }; } },
  };
  return { shots, fresh };
})()
