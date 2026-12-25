// The whole meadow without pictures: real rigs, herd, court, fights and collisions in plain Node, about a hundred times faster than a browser.
//   LANE=herd node --no-warnings --import ./herd-hook.mjs mytest.mjs
// const s = await sim({ seed: 3 }); s.go(10, t => …); s.G is what the page calls __game. s.log collects events, notes and sounds.
import fs from 'fs';
import { gamePath } from './serve.mjs';
import { pathToFileURL } from 'url';
const load = rel => import(pathToFileURL(gamePath(rel)).href);
export const seed = n => {
  let s = n || 7;
  Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
};
export async function sim(o = {}) {
  seed(o.seed);
  console.warn = () => {}; // materials without pictures
  globalThis.document ??= {}; // some parts ask it to give the mouse back
  document.createElement ??= () => ({ getContext: () => null }); // and there are no pictures here
  const THREE = await import('three'),
    { height, roadX, creekX, waterLevel } = await load('js/world.js'),
    { Elk } = await load('js/elk-model.js'),
    { Contacts } = await load('js/contact.js'),
    { makeSolid } = await load('js/solid.js'),
    { makeHerd } = await load('js/herd.js'),
    { makeRival } = await load('js/rival.js'),
    { makeCourt } = await load('js/court.js'),
    { makeWounds } = await load('js/wounds.js'),
    { makeNeeds } = await load('js/needs.js'),
    { Car } = await load('js/car.js'),
    D = JSON.parse(fs.readFileSync(new URL('./herd-world.json', import.meta.url))),
    V3 = THREE.Vector3,
    v = a => new V3(...a),
    log = [],
    bus = {},
    half = z => 1.7 + 3.2 * Math.exp(-(((z - 6) / 6) ** 2));
  const world = {
    solids: D.solids,
    logs: D.logs,
    rails: D.rails.map(r => ({ a: v(r.a), b: v(r.b), broken: false, m: [] })),
    rubs: D.rubs,
    wallow: D.wallow,
    water: { depth: (x, z) => (Math.abs(x - creekX(z)) < half(z) + 1.6 ? Math.max(0, waterLevel(x, z) - height(x, z)) : 0), level: waterLevel },
    forage: (x, z) => (world.water.depth(x, z) > 0 || Math.abs(x - roadX(z)) < 3.4 ? 0 : 1),
    eat() {},
    snow() {},
  };
  const count = {},
    noise = name =>
      new Proxy(
        {},
        {
          get:
            (_, k) =>
            (...a) => ((count[name + '.' + String(k)] = (count[name + '.' + String(k)] || 0) + 1), o.trace?.(name, k, a), undefined),
        },
      );
  const group = new THREE.Group();
  group.position.set(D.car[0], D.car[1], D.car[2]);
  group.rotation.y = D.car[3];
  group.updateMatrixWorld(true);
  const car = { group, dents: [], hits: 0, probe: Car.prototype.probe, local: Car.prototype.local, hit: () => (car.hits++, null), shove() {} };
  const cam = new THREE.PerspectiveCamera(46, 1.6, 0.1, 500);
  const G = {
    time: 0,
    dt: 0,
    slow: 1,
    slowT: 1,
    playing: true,
    scene: new THREE.Scene(),
    renderer: { domElement: {} },
    cam,
    snd: noise('snd'),
    world,
    height,
    roadX,
    touch: false,
    calm: false,
    test: true,
    Q: { layers: 9, cow: 5, locks: 0, box: 20 },
    car,
    log,
    count,
  };
  G.on = (n, f) => (bus[n] ??= []).push(f);
  G.fire = (n, d = {}) => {
    log.push([+G.time.toFixed(2), n, d]);
    for (const f of bus[n] || []) f(d);
  };
  const offers = [];
  G.offer = f => offers.push(f);
  G.offers = () =>
    offers
      .map(f => f())
      .filter(Boolean)
      .sort((a, b) => b.rank - a.rank)[0] || null;
  const me = (G.me = new Elk({}, { layers: 9, lockCount: 0, ground: height, x: o.x ?? 0, z: o.z ?? 0, yaw: o.yaw ?? 2.4 })),
    r = me.rig;
  G.scene.add(me.group);
  G.contacts = new Contacts(car, world.solids);
  G.fx = noise('fx');
  G.view = { ...Object.fromEntries(['shake', 'look', 'snap', 'begin'].map(k => [k, () => {}])), pan: () => 0, yaw: 0, pitch: 0, idle: 9 };
  // the film shots a scene asks for, played without a picture: G.view.eye() is where the camera would stand now
  let film = null;
  G.view.cine = (list, done) => {
    if (film) stopFilm(true);
    film = list ? { l: [].concat(list), i: 0, t: 0, done } : null;
    if (film) film.l[0].on?.();
  };
  const stopFilm = k => {
    const f = film;
    film = null;
    f?.done?.(k);
  };
  G.view.skip = () => film && stopFilm(true);
  Object.defineProperty(G.view, 'busy', { get: () => !!film });
  G.view.eye = () => {
    const s = film?.l[film.i];
    if (!s) return null;
    const u = Math.min(1, film.t / (s.time || 3)),
      f = x => (typeof x === 'function' ? s[x === s.at ? 'at' : x === s.to ? 'to' : 'from'](u) : x);
    return { at: { ...f(s.at) }, from: { ...f(s.from) }, fov: s.fov ?? 34, kind: s.kind };
  };
  G.hud = { note: t => t && log.push([+G.time.toFixed(2), 'note', t]), flash() {}, down() {} };
  G.note = G.hud.note;
  G.input = { release() {}, act() {} };
  G.story = {};
  G.herd = makeHerd(G, {});
  G.wounds = makeWounds(G);
  G.rival = makeRival(G);
  G.solid = makeSolid(G);
  G.court = makeCourt(G, {});
  G.needs = makeNeeds(G);
  const { herd, wounds, rival, solid, court, needs, pl } = G,
    span = (h, p) => Math.hypot(h.e.rig.pos.x * h.s - p.x, h.e.rig.pos.z * h.s - p.z),
    wind = new V3();
  let beat = 0;
  const cost = { think: 0, n: 0, tick: 0, k: 0 };
  // the same order as tick() in game.js
  G.tick = raw => {
    const T0 = performance.now();
    G.slow += (G.slowT - G.slow) * (1 - Math.exp(-9 * raw));
    const dt = (G.dt = Math.min(raw, 0.05) * G.slow);
    G.time += dt;
    const inp = { dir: null, speed: 0, hold: false, face: null, ...(typeof G.auto === 'function' ? G.auto() : G.auto) };
    r.wade = world.water.depth(r.pos.x, r.pos.z);
    rival.steer(pl, inp, dt);
    me.pose(dt, inp);
    needs.update(dt);
    const t0 = performance.now();
    for (let i = 0; i < G.all.length; i++) {
      const h = G.all[i],
        d = span(h, r.pos);
      h.owe = (h.owe || 0) + dt;
      h.skip = dt < 0.025 && h.owe < 0.045 && d > 18 && h.mode !== 'fight' && (d > 50 || !h.e.group.visible) && (beat + i) % 2 === 1;
      if (h.skip) continue;
      h.dt = h.owe;
      h.owe = 0;
      h.e.rig.wade = world.water.depth(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s) / h.s;
      herd.think(h, h.dt);
      cost.n++;
    }
    cost.think += performance.now() - t0;
    beat++;
    rival.wrestle(dt);
    court.update(dt);
    solid.collide(pl);
    rival.touch(pl, dt);
    for (const h of G.all)
      if (!h.dead && !h.skip) {
        solid.collide(h);
        rival.touch(h, h.dt);
      }
    wounds.update(dt);
    if (o.bones) me.finish(dt, wind);
    for (const h of G.all)
      if (!h.skip) {
        if (o.bones) h.e.finish(h.dt, wind);
        herd.events(h, span(h, r.pos));
      }
    herd.mine(dt);
    herd.treads();
    cam.position.set(r.pos.x - Math.sin(r.yaw) * 6, r.pos.y + 2, r.pos.z - Math.cos(r.yaw) * 6);
    cam.lookAt(r.pos.x, r.pos.y + 1.3, r.pos.z);
    cam.updateMatrixWorld();
    if (film && (film.t += raw) > (film.l[film.i].time || 3)) {
      film.t = 0;
      if (++film.i >= film.l.length) stopFilm(false);
      else film.l[film.i].on?.();
    }
    cost.tick += performance.now() - T0;
    cost.k++;
    for (const h of G.every)
      if (!(Math.abs(h.e.rig.pos.x + h.e.rig.pos.z + h.e.rig.P[8].y) < 1e5)) throw Error('NaN at ' + G.time.toFixed(2) + ' ' + G.every.indexOf(h));
  };
  const go = (t, f, hz = o.hz || 60) => {
    for (let i = 0, n = Math.round(t * hz); i < n; i++) {
      const stop = f?.(i / hz);
      if (stop === true) return i / hz;
      G.tick(1 / hz);
    }
    return t;
  };
  for (const [n, f] of Object.entries(o.also || {})) await f(G, load);
  return { G, go, log, count, cost, THREE, load };
}
