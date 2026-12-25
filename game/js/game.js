// Puts the game together: loads the world, builds every part, and runs them in order each frame.
// Each part is a make…(G) function in a file of its own; they talk through G and through its events.
import * as THREE from 'three';
import { Elk, loadShared, setSun } from './elk-model.js';
import { clamp } from './elk-math.js';
import { makeWorld, loadWorld, height, roadX, SUN } from './world.js';
import { EXPOSURE } from './light.js';
import { Contacts } from './contact.js';
import { makeSolid } from './solid.js';
import { makeFx } from './fx.js';
import { makeWounds } from './wounds.js';
import { makeHerd } from './herd.js';
import { makeRival } from './rival.js';
import { makeCourt } from './court.js';
import { makeNeeds } from './needs.js';
import { makeStory } from './story.js';
import { makeHud } from './hud.js';
import { makeInput } from './input.js';
import { makeView } from './view.js';
import { Pace, refreshPeriod } from './pace.js';
import { openScreen } from './screen.js';
import { Sound } from './audio.js';
import { Car } from './car.js';

const $ = i => document.getElementById(i),
  V3 = THREE.Vector3,
  ask = new URLSearchParams(location.search),
  touch = ask.get('tier') === 'phone' || matchMedia('(pointer: coarse)').matches,
  calm = matchMedia('(prefers-reduced-motion: reduce)').matches,
  test = ask.has('test');
const Q = touch
  ? { shadow: 2048, box: 16, mask: 1024, blades: 320, wide: 0.12, cards: 2.8, far: 0.38, trees: 1, layers: 8, cow: 4, pr: 2, low: 1, top: 2.6, locks: 2200 }
  : {
      shadow: 2048,
      box: 20,
      mask: 2048,
      blades: 380,
      wide: 0.1,
      cards: 3,
      far: 0.38,
      trees: 1,
      layers: 9,
      cow: 5,
      pr: Math.min(devicePixelRatio, 1.4),
      low: 0.62,
      top: 2,
      locks: 2800,
    };
const say = (t, p) => {
  $('load').textContent = t;
  $('bar').style.width = p + '%';
};
const wait = () => new Promise(r => setTimeout(r, 16));

export async function boot() {
  let renderer, screen;
  try {
    screen = openScreen(test, ask.has('alpha'), ask.has('paint'));
    renderer = new THREE.WebGLRenderer({ canvas: screen.canvas, context: screen.context });
  } catch {
    say('This browser can’t start WebGL, which the game needs.', 0);
    return;
  }
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = EXPOSURE;
  $('view').append(renderer.domElement);
  const scene = new THREE.Scene(),
    cam = new THREE.PerspectiveCamera(46, 1, 0.12, 1600),
    snd = new Sound();
  say('Combing the coat', 25);
  await wait();
  const [sh, plants] = await Promise.all([loadShared('assets/', touch), loadWorld('assets/', touch, Q)]);
  say('Growing the meadow', 55);
  await wait();
  const world = makeWorld(scene, renderer, Q, plants);
  say('Calling the herd', 75);
  await wait();

  const bus = {},
    G = (window.__game = {
      time: 0,
      dt: 0,
      slow: 1,
      slowT: 1,
      playing: false,
      side: false,
      scene,
      renderer,
      cam,
      snd,
      world,
      height,
      roadX,
      touch,
      calm,
      test,
      Q,
      screen,
    });
  G.on = (name, f) => (bus[name] ??= []).push(f);
  G.fire = (name, d = {}) => {
    for (const f of bus[name] || []) f(d);
  };
  // things the elk could do right here: providers return { verb, rank, run } or null, the best one is shown and run by the use key
  const offers = [];
  G.offer = f => offers.push(f);
  G.offers = () => {
    let best = null;
    for (const f of offers) {
      const o = f();
      if (o && (!best || o.rank > best.rank)) best = o;
    }
    return best;
  };
  const saved = window.claude?.hot?.data?.elk;
  const me = (G.me = new Elk(sh, { layers: Q.layers, lockCount: Q.locks, ground: height, x: saved?.x ?? 0, z: saved?.z ?? 0, yaw: saved?.yaw ?? 2.4 })),
    r = me.rig;
  scene.add(me.group);
  const cz = -4,
    car = (G.car = new Car(roadX(cz) - 1.65, height(roadX(cz), cz), cz, Math.atan2(9 * 0.018 * Math.cos(cz * 0.018), 1)));
  scene.add(car.group);
  G.contacts = new Contacts(car, world.solids);
  G.fx = makeFx(G);
  G.view = makeView(G);
  G.hud = makeHud(G);
  G.herd = makeHerd(G, sh); // the player's own record G.pl, G.cows, G.bulls, G.all (without the player), G.every (with)
  G.wounds = makeWounds(G);
  G.rival = makeRival(G);
  G.solid = makeSolid(G);
  G.court = makeCourt(G, sh);
  G.needs = makeNeeds(G);
  G.input = makeInput(G);
  G.story = makeStory(G);
  G.act = n => G.input.act(n);
  snd.sky = world; // the hour, rain and wind the sounds follow
  // cars on the track and everybody in the meadow who is not an elk. They come after the first picture; without them the game goes on
  let guests = null;
  G.guests = () =>
    (guests ??= Promise.all([
      import('./traffic.js')
        .then(m => {
          const t = m.makeTraffic(G);
          G.contacts.cars = t.cars;
          G.traffic = t;
          return t.ready;
        })
        .catch(e => console.info('No cars today:', e.message)),
      import('./wild.js').then(m => (G.wild = m.makeWild(G)).ready).catch(e => console.info('No other animals today:', e.message)),
    ]));
  const { fx, view, hud, herd, wounds, rival, solid, court, needs, input, story, pl } = G;
  window.claude?.hot?.snapshot?.(() => ({ elk: { x: r.pos.x, z: r.pos.z, yaw: r.yaw }, ...story.save?.() }));

  // ---- one frame
  const sunV = new V3(),
    gustV = new V3(),
    seen = new THREE.Frustum(),
    seenM = new THREE.Matrix4(),
    ball = new THREE.Sphere(new V3(), 2.6);
  let beat = 0;
  const span = (h, p) => Math.hypot(h.e.rig.pos.x * h.s - p.x, h.e.rig.pos.z * h.s - p.z);
  function tick(raw) {
    G.slow += (G.slowT - G.slow) * (1 - Math.exp(-9 * raw));
    const dt = (G.dt = Math.min(raw, 0.05) * G.slow);
    G.time += dt;
    const gust = (G.gust = 0.5 + 0.5 * Math.sin(G.time * 0.31) * Math.sin(G.time * 0.13 + 1));
    gustV.set(0.01, 0, 0.007).multiplyScalar(gust * (1 + 0.6 * Math.sin(G.time * 2.3)));
    const inp = G.auto || input.read(dt, raw);
    if (dt > 0) {
      // everyone moves, then nobody may end up inside anything, then the bones follow
      r.wade = world.water.depth(r.pos.x, r.pos.z);
      rival.steer(pl, inp, dt); // a charge bends towards what it aims at
      me.pose(dt, inp);
      needs.update(dt);
      for (let i = 0; i < G.all.length; i++) {
        const h = G.all[i],
          d = span(h, r.pos);
        h.owe = (h.owe || 0) + dt; // herd members out of sight or far away move every other frame
        h.skip = dt < 0.025 && h.owe < 0.045 && d > 18 && h.mode !== 'fight' && (d > 50 || !h.e.group.visible) && (beat + i) % 2 === 1;
        if (h.skip) continue;
        h.dt = h.owe;
        h.owe = 0;
        h.e.rig.wade = world.water.depth(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s) / h.s;
        herd.think(h, h.dt);
      }
      beat++;
      G.traffic?.update(dt);
      G.wild?.update?.(dt);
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
      me.finish(dt, gustV);
      for (const h of G.all)
        if (!h.skip) {
          h.e.finish(h.dt, gustV);
          herd.events(h, span(h, r.pos));
        }
      G.wild?.finish?.(dt);
      herd.mine(dt); // what the player's own body does: hoof falls, breath, calls
    }
    solid.update(dt); // broken rails in flight
    if (!G.traffic) {
      const cd = Math.hypot(car.group.position.x - r.pos.x, car.group.position.z - r.pos.z);
      car.update(dt, snd, view.pan(car.group.position), clamp(1.1 - cd / 70, 0.08, 1));
    }
    story.update(dt);
    fx.update(dt);
    view.update(dt, raw);
    world.update(dt, cam, r.pos, herd.treads());
    cam.updateMatrixWorld();
    world.cull(cam);
    setSun(sunV.copy(SUN).transformDirection(cam.matrixWorldInverse), cam);
    seen.setFromProjectionMatrix(seenM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    me.setDetail(me.bonePos('chest').distanceTo(cam.position) < 3.4 ? 0 : 1, me.layers, 0);
    for (const h of G.all) {
      const p = h.e.rig.pos,
        d = span(h, cam.position),
        dm = span(h, r.pos);
      ball.center.set(p.x * h.s, p.y * h.s + 1.1, p.z * h.s);
      h.e.group.visible = !h.away && (dm < 9 || seen.intersectsSphere(ball));
      // nobody sees an eyelid at thirty metres, unless the film looks through a long lens: the face then thinks a third as often
      const near = (d * cam.fov) / 50;
      h.e.rig.far = near > (h.e.rig.far ? 24 : 28);
      if (!h.e.group.visible) continue;
      h.e.shade(dm < Q.box + 2);
      h.e.setDetail(d < 13 ? 1 : 2, d > 26 ? 0 : Q.cow, d < 8 ? 0 : d < 24 ? 1 : 2);
      if (h.e.locks) h.e.locks.visible = d < 45;
    }
    G.wild?.show?.();
    snd.tick(raw, snd.hear(G));
    hud.update(raw);
  }
  G.tick = tick;

  const size = () => {
    const w = innerWidth,
      h = innerHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, G.pr ?? Q.pr));
    renderer.setSize(w, h);
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    fx.size(renderer.domElement.height);
  };
  G.size = size;
  addEventListener('resize', size);
  size();
  G.play = () => {
    if (G.playing) return;
    G.playing = true;
    snd.start();
    document.body.classList.add('play');
    view.begin();
    G.fire('play');
  };
  $('go').addEventListener('click', G.play);
  const draw = () => renderer.render(scene, cam);
  screen.samples = +ask.get('aa') || (devicePixelRatio >= 1.5 ? 2 : 4);
  G.render = () => screen.frame(draw);
  say('Ready', 100);
  tick(1 / 60);
  G.render();
  if (!test || ask.has('guests')) setTimeout(G.guests, 400);
  if (test || ask.has('bench')) {
    document.body.classList.add('ready');
    G.ready = true;
    return;
  }

  // frame loop. Steps are snapped to whole refreshes, so motion stays even when the clock jitters
  // Phones run at an even 60, also when the screen could do 120: steady and cool beats fast and throttled.
  const hz = +ask.get('hz'),
    beats = ms => (touch && ms < 9.5 ? 2 : 1),
    native = hz ? 1000 / hz : await refreshPeriod();
  let skip = beats(native),
    period = native * skip;
  const px = innerWidth * innerHeight,
    most = Math.min(devicePixelRatio, Q.top),
    start = clamp(Math.sqrt((touch ? 2.4e6 : (2.0e6 * period) / 8.33) / px), Q.low, most),
    many = screen.samples;
  G.pr = start;
  size();
  const pace = (G.pace = new Pace({
    period,
    scale: start,
    min: Math.min(Q.low, most),
    max: most,
    levels: 5,
    floor: many > 2 ? 0 : 1,
    // the screen itself has become slower or faster: battery saver, another monitor
    turned: ms => {
      const one = ms / skip;
      skip = beats(one);
      return (period = one * skip);
    },
    apply: s => {
      G.pr = s;
      size();
    },
    level: n => {
      screen.samples = n ? 2 : many;
      world.detail(n < 2 ? 1 : n === 2 ? 0.8 : 0.62);
      me.setDetail(1, n < 4 ? Q.layers : n === 4 ? 6 : 4, 0);
    },
  }));
  let last = 0,
    turn = 0;
  // The system can take the graphics chip away (another heavy app, a long sleep). What was painted into textures at the start is
  // lost with it, so the page starts afresh as soon as the chip is back; the season is kept and goes on with Continue
  const glass = renderer.domElement;
  glass.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    G.blind = true;
    G.hud?.card?.('One moment', 'The picture was lost. It comes back by itself.');
  });
  glass.addEventListener('webglcontextrestored', () => setTimeout(() => location.reload(), 250));
  renderer.setAnimationLoop(t => {
    if (G.blind || (skip > 1 && ++turn % skip)) return;
    const owed = screen.owed();
    if (owed > 2) return;
    let ms = last ? t - last : period;
    last = t;
    if (!document.hidden) pace.frame(ms, owed);
    const n = Math.round(ms / period);
    if (n > 0 && n < 5 && Math.abs(ms - n * period) < period * 0.3) ms = n * period;
    // one bad frame must not stop the game: say so once and go on
    try {
      tick(Math.min(0.1, Math.max(0.001, ms / 1000)));
    } catch (e) {
      if (!G.fault) console.error((G.fault = e));
    }
    try {
      G.render();
    } catch (e) {
      if (!G.fault) console.error((G.fault = e));
    }
  });
  document.body.classList.add('ready');
  G.ready = true;
}
