// The fighting part of the game without a browser: the real rigs, herd, contacts, rival and solid modules on bare ground, ticked in the
// same order as js/game.js. Sound, camera and screen are stand-ins that remember what was asked of them.
//   const G = await arena({ ground: 'hills', bulls: [{ x: 0, z: 6, yaw: 3.14, scale: .9 }], cows: [...] }); G.tick(1 / 60)
import { pathToFileURL } from 'url';
import { gamePath } from './serve.mjs';
globalThis.document ??= {
  exitPointerLock() {},
  createElement: () => ({ style: {}, getContext: () => null }),
  getElementById: () => null,
  body: { classList: { add() {}, remove() {}, toggle() {} } },
};
globalThis.innerWidth ??= 1280;
globalThis.innerHeight ??= 720;
const load = rel => import(pathToFileURL(gamePath(rel)).href);
export const THREE = await import('three');
const [{ Elk }, { Contacts }, { makeSolid }, { makeHerd }, { makeRival }, { makeWounds }, { makeNeeds }, { makeCourt }] = await Promise.all(
  ['js/elk-model.js', 'js/contact.js', 'js/solid.js', 'js/herd.js', 'js/rival.js', 'js/wounds.js', 'js/needs.js', 'js/court.js'].map(load),
);
export const hills = (x, z) => 0.5 * Math.sin(x * 0.16) + 0.4 * Math.cos(z * 0.13 + 1),
  slope = (x, z) => 0.16 * x + 0.1 * z,
  grounds = { flat: () => 0, hills, slope };
export const seed = n => {
  let s = n || 7;
  Math.random = () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
};
const BARE = { map: null, normalMap: null, map2: null, normalMap2: null, lock: null }; // no pictures
const mute = (log, own = {}) => new Proxy(own, { get: (o, k) => (k in o ? o[k] : (...a) => void log?.push([k, ...a])) });

export function arena({ more = null, ground = 'flat', bulls = [], cows = [], me = {}, car = null, solids = [], logs = [], level = 1, needs = true } = {}) {
  const height = typeof ground === 'function' ? ground : grounds[ground],
    bus = {},
    scene = new THREE.Group(),
    cam = new THREE.PerspectiveCamera(46, 1, 0.12, 1600),
    G = {
      time: 0,
      dt: 0,
      slow: 1,
      slowT: 1,
      playing: true,
      scene,
      cam,
      height,
      level,
      touch: false,
      calm: false,
      test: true,
      holding: false,
      Q: { cow: 0, locks: 0, layers: 1 },
      said: [],
      heard: [],
      fired: [],
    };
  G.on = (n, f) => (bus[n] ??= []).push(f);
  G.fire = (n, d = {}) => {
    G.fired.push([+G.time.toFixed(3), n, d]);
    for (const f of bus[n] || []) f(d);
  };
  G.offer = () => {};
  G.roadX = () => 500;
  G.world = { solids, logs, rails: [], rubs: [], water: { depth: () => 0, level: () => -9 }, forage: () => 1, snow() {} };
  G.snd = mute(null);
  G.car = car || {
    group: Object.assign(new THREE.Group(), {}),
    dents: [],
    hits: 0,
    probe: () => null,
    hit: () => null,
    shove() {},
  };
  if (!car) G.car.group.position.set(500, 0, 500);
  G.contacts = new Contacts(more ? [G.car, ...more] : G.car, solids);
  G.fx = mute(G.heard);
  G.view = mute(null, { yaw: 0, pitch: 0, pan: () => 0 });
  G.hud = mute(null, { note: t => t && G.said.push([+G.time.toFixed(2), t]) });
  const e = (G.me = new Elk(BARE, { layers: 1, lockCount: 0, ground: height, x: me.x || 0, z: me.z || 0, yaw: me.yaw || 0 }));
  G.herd = makeHerd(G, BARE);
  // the herd the game starts with is replaced by the animals of this test
  G.all.length = G.cows.length = G.bulls.length = 0;
  G.every.length = 1;
  const add = (o, cow) => {
    const h = G.herd.add(o.x, o.z, { scale: o.scale || 1, cow, lockCount: 0 });
    h.e.rig.place(o.x / h.s, o.z / h.s, o.yaw || 0);
    G.herd.join?.(h);
    for (const L of [cow ? G.cows : G.bulls, G.all, G.every]) if (!L.includes(h)) L.push(h);
    return Object.assign(h, o.set);
  };
  G.addBull = o => add(o, false);
  G.addCow = o => add(o, true);
  G.wounds = makeWounds(G);
  G.rival = makeRival(G);
  G.solid = makeSolid(G);
  G.court = makeCourt(G, BARE);
  G.needs = makeNeeds(G);
  for (const o of bulls) add(o, false);
  for (const o of cows) add(o, true);
  G.go = { dir: null, speed: 0, hold: false, face: null }; // what the player asks for
  G.drive = new Map(); // animals that a test steers itself: record -> f(h, dt) => input
  const wind = new THREE.Vector3();
  G.tick = raw => {
    G.slow += (G.slowT - G.slow) * (1 - Math.exp(-9 * raw));
    const dt = (G.dt = Math.min(raw, 0.05) * G.slow),
      pl = G.pl;
    G.time += dt;
    const inp = { ...G.go };
    G.holding = inp.hold;
    G.rival.steer(pl, inp, dt);
    e.pose(dt, inp);
    if (needs) G.needs.update(dt);
    for (const h of G.all) {
      const f = G.drive.get(h);
      if (f && !h.dead) h.e.pose(dt, f(h, dt) || { dir: null, speed: 0 });
      else G.herd.think(h, dt);
    }
    G.rival.wrestle(dt);
    G.solid.collide(pl);
    G.rival.touch(pl, dt);
    for (const h of G.all)
      if (!h.dead) {
        G.solid.collide(h);
        G.rival.touch(h, dt);
      }
    G.wounds.update(dt);
    e.finish(dt, wind);
    for (const h of G.all) {
      h.e.finish(dt, wind);
      G.herd.events(h, 9);
    }
    G.herd.mine(dt);
    for (const h of G.every) for (const p of h.e.rig.P) if (!(Math.abs(p.x + p.y + p.z) < 1e6)) throw Error('NaN at ' + G.time.toFixed(2));
  };
  // run(seconds, each tick)
  G.run = (T, f, hz = 60) => {
    for (let i = 0; i < Math.round(T * hz); i++) {
      if (f?.(i / hz) === 'stop') return;
      G.tick(1 / hz);
      G.after?.();
    }
  };
  return G;
}
