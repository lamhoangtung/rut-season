// The herds at the far edge of the meadow (js/far.js).
//   node --no-warnings --import ./sim-hook.mjs graze-far.mjs             Node: they feed, watch the player, leave in time and come back
//   ./slot.sh timeout 280 node graze-far.mjs <out folder>                page: from the middle of the meadow, through a long lens, leaving
const out = process.argv[2];
if (!out) {
  const { boot, seed } = await import('./sim.mjs');
  seed(3);
  const G = await boot();
  console.info = () => {};
  await G.guests();
  const F = G.wild.small.far,
    me = G.me.rig.pos,
    say = t =>
      console.log(
        t.padEnd(26),
        F.herds
          .map(
            H =>
              `${H.all.length} at ${((H.a * 57.3) | 0) + ' deg'}, ring ${H.all.map(q => Math.hypot(q.x, q.z).toFixed(0)).join(' ')}, nearest ${near(H).toFixed(0)} m, away ${H.away}`,
          )
          .join(' | '),
      ),
    near = H => Math.min(...H.all.map(q => Math.hypot(q.x - me.x, q.z - me.z)));
  let fast = 0,
    close = 99,
    apart = 99,
    trunk = 99,
    ms = 0,
    n = 0;
  const run = (s, f) => {
    for (let i = 0; i < s * 30; i++) {
      const was = F.herds.flatMap(H => H.all.map(q => [q, q.x, q.z]));
      f?.(i / 30);
      const t = performance.now();
      F.update(1 / 30);
      ms += performance.now() - t;
      n++;
      for (const [q, x, z] of was) fast = Math.max(fast, Math.hypot(q.x - x, q.z - z) * 30);
      for (const H of F.herds) {
        close = Math.min(close, near(H));
        if (!(n % 10)) for (const q of H.all) for (const t of G.world.trees) trunk = Math.min(trunk, Math.hypot(t.x - q.x, t.z - q.z));
        for (const a of H.all) for (const b of H.all) if (a !== b) apart = Math.min(apart, Math.hypot(a.x - b.x, a.z - b.z));
      }
    }
  };
  me.set(0, 0, 0);
  say('at first');
  run(240);
  say('four quiet minutes');
  // the player runs straight at each herd and stops at the edge of the world
  for (const H of F.herds) {
    run(12, t => me.set(Math.sin(H.a) * Math.min(76, t * 14), 0, Math.cos(H.a) * Math.min(76, t * 14)));
    say('ran at it');
    run(30);
    say('30 s later');
    me.set(-Math.sin(H.a) * 20, 0, -Math.cos(H.a) * 20);
    run(100);
    say('gone for 100 s');
  }
  console.log(
    `fastest ${fast.toFixed(1)} m/s, player never nearer than ${close.toFixed(0)} m, two of them never closer than ${apart.toFixed(1)} m, nearest trunk ${trunk.toFixed(1)} m, ${((ms / n) * 1000).toFixed(0)} us a frame`,
  );
  process.exit(0);
}
const { game, save } = await import('./serve.mjs'),
  { p, end, errors } = await game({ width: 960, height: 540 });
const url = await p.evaluate(async () => {
  const G = __game;
  G.pr = 1;
  G.size();
  await G.guests();
  G.wild.calm?.(true);
  G.playing = true;
  document.body.classList.add('play');
  const F = G.wild.small.far,
    { setSun } = await import(new URL('js/elk-model.js', location.href)),
    { SUN } = await import(new URL('js/world.js', location.href)),
    V = G.cam.position.constructor,
    sheet = Object.assign(document.createElement('canvas'), { width: 960 * 2, height: 540 * 4 }),
    x = sheet.getContext('2d');
  let n = 0;
  for (const h of G.all) if (!h.me) h.e.rig.place(h.e.rig.pos.x * 0.3 - 20, h.e.rig.pos.z * 0.3 - 30, 0);
  const shot = (a, r, fov) => {
    const c = G.cam;
    c.position.set(Math.sin(a) * r, 0, Math.cos(a) * r);
    c.position.y = G.height(c.position.x, c.position.z) + 2.1;
    c.fov = fov;
    c.lookAt(Math.sin(a) * 105, G.height(Math.sin(a) * 105, Math.cos(a) * 105) + 1, Math.cos(a) * 105);
    c.updateProjectionMatrix();
    c.updateMatrixWorld(true);
    G.world.cull(c);
    setSun(new V().copy(SUN).transformDirection(c.matrixWorldInverse), c);
    G.wild.show();
    G.render();
    x.drawImage(G.renderer.domElement, (n % 2) * 960, ((n / 2) | 0) * 540);
    n++;
  };
  for (const H of F.herds) {
    const me = G.me.rig;
    me.place(-Math.sin(H.a) * 12, -Math.cos(H.a) * 12, H.a);
    for (let i = 0; i < 600; i++) F.update(1 / 30);
    G.tick(1 / 60);
    shot(H.a, 10, 42);
    shot(H.a, 57, 16);
    me.place(Math.sin(H.a) * 64, Math.cos(H.a) * 64, H.a);
    for (let i = 0; i < 75; i++) F.update(1 / 30);
    shot(H.a, 60, 20);
    for (let i = 0; i < 9; i++) F.update(1 / 30);
    shot(H.a, 60, 10);
  }
  return sheet.toDataURL('image/jpeg', 0.92);
});
save(`${out}/far.jpg`, url);
console.log('errors', JSON.stringify(errors.filter(e => !/404/.test(e))));
await end();
