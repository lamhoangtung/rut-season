// Cars that come up the track, mind the animals, and drive on. Now and then one comes over the crest, keeps to its right, slows down for
// whatever stands near the road, waits, grumbles, and goes. What a driver does depends on who he is. The cars themselves are in
// js/car-drive.js (how they move) and js/car-model.js (what they look like).
import * as THREE from 'three';
import { CarModel } from './car-model.js';
import { Vehicle, Leaning, road } from './car-drive.js';
import { makeCarLight } from './car-light.js';
import { clamp, ss } from './elk-math.js';
const V3 = THREE.Vector3,
  END = 172, // here the track is far below the crest of the meadow: cars appear and vanish where nobody can see it
  VERGE = 2.9, // where a car stands that has pulled over: half in the grass, two others can still pass
  NARROW = 17, // metres before and behind the parked car where there is room for one only
  G0 = 6.5; // the hardest a car can brake on gravel

// who sits in them. v: metres a second on a clear track, sees: how far off he notices an animal, slow: how long until he brakes,
// firm: how he brakes, room: how much he leaves in front of him, fret: seconds until he flashes and sounds the horn, looks: how likely he stops to look
const PEOPLE = {
  calm: { v: [8.4, 10], sees: 60, slow: 0.7, firm: 2.3, room: 6, fret: 11, looks: 0.15 },
  tourist: { v: [7, 8.4], sees: 75, slow: 0.5, firm: 2, room: 8, fret: 34, looks: 0.85 },
  hurry: { v: [11.8, 12.8], sees: 27, slow: 0.9, firm: 4.6, room: 3.4, fret: 2.4, looks: 0 },
  farmer: { v: [8.8, 10.6], sees: 50, slow: 0.6, firm: 2.8, room: 4.2, fret: 5, looks: 0 },
  ranger: { v: [7.4, 8.8], sees: 80, slow: 0.4, firm: 2.1, room: 9, fret: 40, looks: 0.55 },
};
// file, who may drive it, how it sounds, how often it comes
const KINDS = {
  pickup: { who: ['farmer', 'farmer', 'calm'], sound: 'pickup', often: 1.2 },
  suv: { who: ['tourist', 'calm', 'hurry'], sound: 'suv', often: 1.2 },
  camper: { who: ['tourist', 'tourist', 'calm'], sound: 'camper', often: 1 },
  ranger: { who: ['ranger'], sound: 'pickup', often: 0.7 },
  hatch: { who: ['hurry', 'calm', 'hurry'], sound: 'small', often: 1.1 },
};
const FILES = {
  pickup: () => import('../assets/cars/pickup.js'),
  suv: () => import('../assets/cars/suv.js'),
  camper: () => import('../assets/cars/camper.js'),
  ranger: () => import('../assets/cars/ranger.js'),
  hatch: () => import('../assets/cars/hatch.js'),
};
const some = (a, b) => a + Math.random() * (b - a),
  pick = L => L[(Math.random() * L.length) | 0];

// o.look(kind) => CarModel or { meta, field }: for tests without pictures
export function makeTraffic(G, o = {}) {
  const parked = G.car,
    cars = [parked],
    R = road(G),
    pool = {}, // kind -> the one car of that kind
    light = o.look ? null : makeCarLight(G),
    T = { cars, light, end: END };
  Object.assign(parked, { kind: '4x4', v: 0, vel: new V3(), half: parked.half || { x: 0.98, z: 2.28 } });
  let held = false,
    next = some(12, 30), // seconds to the next car
    queue = []; // cars that have been called: { kind, o, t }

  // ---- getting the models: one after the other, so that the page never stops for long
  const loads = {};
  let warm = null;
  // the shaders are the same for all cars: the first one pays for them, long before it is seen
  async function heat(look) {
    const g = G.renderer;
    if (!g?.compileAsync) return;
    const make = async (o, target) => {
      const was = g.getRenderTarget(),
        fog = G.scene.fog,
        seen = o.visible;
      let wait;
      o.visible = true;
      try {
        g.setRenderTarget(target || null);
        if (target) G.scene.fog = null; // there is no fog in the shadow map, and that makes it another shader
        wait = g.compileAsync(o, G.cam, G.scene);
      } finally {
        g.setRenderTarget(was);
        G.scene.fog = fog;
        o.visible = seen;
      }
      await wait.catch(() => {});
      await new Promise(r => setTimeout(r, 30));
    };
    for (const o of [look.shell, look.wheels, look.glass]) await make(o);
    // what they look like to the shadow map, which is a picture of its own
    const small = new THREE.WebGLRenderTarget(1, 1),
      wheels = new THREE.InstancedMesh(look.wheels.geometry, look.wheels.customDepthMaterial, 4);
    await make(new THREE.Mesh(look.shell.geometry, look.shell.customDepthMaterial), small);
    await make(wheels, small);
    wheels.dispose();
    small.dispose();
    await make(light.cloth);
    await make(light.glare);
  }
  const fetchCar = kind =>
    (loads[kind] ??= (async () => {
      const look = o.look ? await o.look(kind) : await CarModel.load(await FILES[kind]());
      if (look.group) {
        look.group.visible = false;
        for (const m of [look.shell, look.glass, look.wheels]) m.frustumCulled = true;
        G.scene.add(look.group);
        if (!warm) await (warm = heat(look).catch(() => {})); // without it the first car is only a little late
      }
      const c = (pool[kind] = new Vehicle(G, kind, look));
      c.sound = KINDS[kind].sound;
      c.onhit = (p, d, power, by) => struck(c, p, d, power, by);
      c.busy = false;
      return c;
    })().catch(e => {
      console.warn('no ' + kind + ' today:', e?.message || e);
      return null;
    }));
  T.ready = (async () => {
    const rest = ms => new Promise(r => setTimeout(r, o.look ? 0 : ms));
    await rest(1800); // the page has enough to do while it starts
    for (const k of Object.keys(KINDS)) {
      await fetchCar(k);
      await rest(120);
    }
    return T;
  })();

  // ---- one car sets off
  function send(kind, { dir = Math.random() < 0.5 ? 1 : -1, z = -dir * END, who, look, v, stop } = {}) {
    const free = Object.keys(pool).filter(k => !pool[k].busy);
    if (kind && !free.includes(kind)) return null;
    if (!kind) {
      let sum = 0;
      for (const k of free) sum += KINDS[k].often * (k === last ? 0.15 : 1);
      let r = Math.random() * sum;
      for (const k of free) if ((r -= KINDS[k].often * (k === last ? 0.15 : 1)) <= 0) (kind = k), (r = 1e9);
    }
    if (!kind) return null;
    for (const c of cars) if (c.mind?.out && c.dir === dir) return null; // somebody is backing out that way
    for (const c of cars) if (Math.abs(c.group.position.z - z) < 24 && Math.abs(c.group.position.x - G.roadX(z)) < 8) return null; // somebody is right there
    last = kind;
    const c = pool[kind],
      type = who || pick(KINDS[kind].who),
      P = PEOPLE[type];
    c.busy = true;
    c.who = type;
    c.P = P;
    c.cruise = v ?? some(...P.v);
    c.keep = some(0.15, 0.4);
    c.mind = {
      s: 'drive',
      t: 0,
      still: 0,
      jam: 0,
      squeeze: 0,
      sees: 0,
      wait: 0,
      honks: 0,
      horn: 0,
      flash: 0,
      look: some(0, 1) < P.looks,
      scare: 0,
      shock: 0,
      told: '',
      heard: false,
      stop,
      off: false,
      quiet: 0,
    };
    c.wink = 0;
    c.lamps = false;
    c.lampT = some(0, 3);
    c.dustT = 0;
    c.place(z, dir, -dir * c.keep, Math.min(c.cruise, 8));
    if (c.look.dress) {
      const V = c.meta.variants || [{}];
      c.look.dress(V[look ?? (c.nth = ((c.nth ?? (Math.random() * V.length) | 0) + 1) % V.length)]);
      c.group.visible = true;
    }
    if (G.contacts?.shells && !G.contacts.shells.has(c)) G.contacts.shells.set(c, new Leaning(c));
    plan(c, false);
    cars.push(c);
    return c;
  }
  let last = '';
  function gone(c) {
    c.busy = false;
    c.v = 0;
    c.group.visible = false;
    cars.splice(cars.indexOf(c), 1);
    G.snd?.car?.(c.id, { gone: true, speed: 0, dist: 999, pan: 0, kind: c.sound });
  }
  if (G.contacts?.shells && parked.body && !G.contacts.shells.has(parked)) G.contacts.shells.set(parked, new Leaning(parked));

  // ---- what he sees. Animals as places along and across the track
  const seen = [],
    spot = { z: 0, w: 0, x: 0 };
  function look() {
    let n = 0;
    const add = h => {
      if (!h || h.away || h.gone > 30 || h.kind === 'small') return;
      const r = h.e?.rig,
        s = h.s ?? 1,
        x = r ? r.pos.x * s : h.x,
        z = r ? r.pos.z * s : h.z;
      if (!(Math.abs(x - G.roadX(z)) < 32)) return;
      const q = (seen[n++] ??= {});
      R.find(x, z, spot);
      q.h = h;
      q.x = x;
      q.y = z; // where it is in the world, and along the track
      q.z = spot.z;
      q.w = spot.w;
      const yaw = r ? r.yaw : (h.yaw ?? 0),
        k = Math.atan(R.slope(spot.z)),
        a = yaw - k,
        v = r ? r.v * s : (h.v ?? 0),
        dead = !!h.dead;
      q.vw = Math.sin(a) * v;
      q.vz = Math.cos(a) * v;
      q.across = 0.4 + (dead ? 0.9 : 1.05) * s * Math.abs(Math.sin(a));
      q.along = 0.4 + (dead ? 0.9 : 1.05) * s * Math.abs(Math.cos(a));
      q.v = v;
      q.dead = dead;
      q.wild = !!r && (r.mode === 'attack' || v > 3.5);
      q.me = !!h.me;
    };
    const all = G.every || [],
      wild = G.wild?.all || [];
    for (let i = 0; i < all.length; i++) add(all[i]);
    for (let i = 0; i < wild.length; i++) if (!all.includes(wild[i])) add(wild[i]);
    seen.n = n;
  }

  const say = (c, why) => {
    if (c.mind.told === why) return;
    c.mind.told = why;
    G.fire?.('carstop', { car: c, why });
  };
  const near = c => clamp(1.1 - c.far / 80, 0.06, 1);
  function horn(c) {
    c.mind.horn = c.who === 'hurry' ? 0.9 : 0.4;
    c.mind.honks++;
    G.snd?.horn?.(near(c), G.view?.pan?.(c.group.position) ?? 0, c.sound);
    G.fire?.('carhorn', { car: c });
  }

  // ---- the narrow place beside the parked car belongs to one direction at a time
  const gate = { z: 0, w: 0, reach: parked.half.z + NARROW, dir: 0 };
  function porter() {
    R.find(parked.group.position.x, parked.group.position.z, spot);
    gate.z = spot.z;
    gate.w = spot.w;
    let inside = 0,
      best = 0,
      bt = 1e9,
      stay = false;
    for (let i = 1; i < cars.length; i++) {
      const c = cars[i],
        d = (gate.z - c.at.z) * c.dir,
        e = d - gate.reach - c.half.z;
      if (d < -(parked.half.z + c.half.z + NARROW * 0.7)) continue;
      if (e <= 0) {
        if (!inside || c.dir === gate.dir) inside = c.dir;
        continue;
      }
      if (e > 60) continue;
      const t = e / Math.max(Math.abs(c.v), 1.5) + (c.mind.s !== 'drive' || c.mind.still > 5 ? 500 : 0);
      if (t < bt) {
        bt = t;
        best = c.dir;
      }
      if (c.dir === gate.dir && t < 25) stay = true;
    }
    gate.dir = inside || (stay ? gate.dir : best);
  }

  // ---- the line each car is going to drive: how far to the side it will be after 0, 0.5, 1 ... metres, and how much it is turned there
  const FAR = 80, // half metres
    ROOM = 0.22, // metres that must be left between two cars
    JAM = 6; // seconds two cars stand in each other's way before they squeeze past
  function plan(c, back) {
    const P = (c.line ??= { w: new Float32Array(FAR + 1), h: new Float32Array(FAR + 1), back: false }),
      k = R.slope(c.at.z),
      L = clamp(3.6 + Math.abs(c.v) * 0.75, 4.2, 12);
    let h = ((Math.sin(c.yaw) - k * Math.cos(c.yaw)) / Math.hypot(1, k)) * (back ? -1 : 1),
      w = c.at.w,
      q = (Math.tan(c.steer) / c.base) * c.dir; // how sharp the bend is, towards +w
    const turn = 0.375 / Math.max(Math.abs(c.v), 1.5) / c.base; // and how much of that the hands can change on half a metre
    P.back = back;
    for (let i = 0; i <= FAR; i++) {
      P.w[i] = w;
      P.h[i] = h;
      q += clamp(clamp((2 * (c.want - w - h * L)) / (L * L), -0.21, 0.21) - q, -turn, turn);
      h = clamp(h + q * 0.5, -0.5, 0.5);
      w += h * 0.5;
    }
  }
  // how far apart two boxes are that lie s along and w across from each other, turned by a and b. Less than nothing: they overlap
  function apart(s, w, a, A, b, B) {
    const ca = Math.sqrt(1 - a * a),
      cb = Math.sqrt(1 - b * b),
      c = Math.abs(ca * cb + a * b),
      d = Math.abs(ca * b - a * cb);
    return Math.max(
      Math.abs(s * ca + w * a) - A.z - B.z * c - B.x * d,
      Math.abs(w * ca - s * a) - A.x - B.x * c - B.z * d,
      Math.abs(s * cb + w * b) - B.z - A.z * c - A.x * d,
      Math.abs(w * cb - s * b) - B.x - A.x * c - A.z * d,
    );
  }
  let beside = 1e9; // how near room() found the two right now
  // how far this car can go on its line before it comes too near to k, if k goes on along its own, or if k stops where it is
  function room(c, k) {
    const A = c.line,
      B = k.line,
      sgn = A.back ? -c.dir : c.dir,
      still = k === parked,
      kz = still ? gate.z : k.at.z,
      kw = still ? gate.w : k.at.w,
      ds = (kz - c.at.z) * sgn,
      len = c.half.z + k.half.z + 1;
    beside = 1e9;
    if (ds < -len || ds > FAR) return 1e9;
    const same = still ? 0 : sgn * (B.back ? -k.dir : k.dir), // the way it goes, seen from here
      kh = still ? 0 : B.h[0] * same,
      kv = still ? 0 : Math.abs(k.v),
      mv = Math.max(Math.abs(c.v), 1.5),
      stays = same <= 0 || kv < 1,
      comes = same < 0 && kv > 0.3;
    let at0 = 1e9,
      to0 = 1e9,
      squeeze = false; // the two have stood side by side for a while: now a hand's breadth has to do
    for (let i = 0; i <= FAR; i++) {
      const d = i / 2;
      if (stays && Math.abs(ds - d) < len) {
        const q = apart(ds - d, kw - A.w[i], A.h[i], c.half, kh, k.half);
        if (i === 0) {
          at0 = q;
          beside = q;
          squeeze = q < ROOM + 0.1 && c.mind.squeeze > 0;
        }
        if (squeeze) {
          if (q < 0.04 && q < at0 - 0.002) return d;
          continue;
        }
        // already very near: going on is all right as long as it does not get nearer
        if (q < ROOM && (at0 >= ROOM || i > 0) && q < at0 - 0.01) return d;
        if (i === 2 && at0 < ROOM && q < at0 + 0.002 && q < 0.1) return 0;
      }
      if (comes) {
        const m = (kv * d) / mv,
          j = Math.min(FAR, (m * 2) | 0);
        if (Math.abs(ds - m - d) < len) {
          const q = apart(ds - m - d, B.w[j] - A.w[i], A.h[i], c.half, -B.h[j], k.half);
          if (i === 0) to0 = q;
          if (q < ROOM && q < to0 - 0.01) return d;
        }
      }
    }
    return 1e9;
  }

  // stuck beside another car: whichever way of turning the wheel gets him furthest
  function wriggle(c, back) {
    const now = c.at.w,
      mean = c.want;
    let best = -1,
      take = mean;
    for (const w of [mean, now, now + 0.35, now - 0.35, now + 0.9, now - 0.9]) {
      c.want = clamp(w, -4, 4);
      plan(c, back);
      let d = FAR / 2;
      for (const k of cars) if (k !== c) d = Math.min(d, room(c, k));
      if (d > best + 0.3) (best = d), (take = c.want);
    }
    c.want = take;
    plan(c, back);
    return take;
  }

  // ---- behind the wheel
  function drive(c, dt) {
    const M = c.mind,
      P = c.P,
      dir = c.dir,
      z = c.at.z,
      hz = c.half.z,
      hx = c.half.x,
      v = Math.abs(c.v);
    M.t += dt;
    M.shock = Math.max(0, M.shock - dt);
    let top = c.cruise * (0.93 + 0.07 * Math.sin(z * 0.043 + c.keep * 20)),
      want = 0,
      firm = P.firm,
      gap = 1e9, // to whatever he has to stop for
      why = '';
    const need = (d, w) => {
      if (d < gap) {
        gap = d;
        why = w;
      }
    };
    if (Math.abs(z) > 118) top = Math.min(top, 9); // steep
    // ---- other cars. Sideways everything is counted towards his own right here
    const right = -dir,
      my = c.at.w * right;
    let to = c.keep, // where he wants to be, metres right of the middle
      most = 3, // as far right as he may go
      least = -9,
      oncoming = null,
      ahead = null,
      od = 1e9;
    // the parked one leaves room for one car only: who comes first goes first, the other waits further back
    const px = (gate.z - z) * dir,
      enter = px - gate.reach - hz,
      narrow = Math.abs(px) < gate.reach + hz + 1,
      along = parked.half.z + hz, // so near that the two stand side by side
      past = hx + parked.half.x + 0.42,
      pw = gate.w * right;
    let wall = 9, // the parked one stands to his right, or to his left: that limit is made of metal
      edge = -9;
    if (Math.abs(px) < along + 20 && (px > -along - 1 || M.s === 'back')) {
      if (pw > 0) wall = pw - past;
      else edge = pw + past;
      if (px < along + 13) top = Math.min(top, 6.2);
      const short = past - 0.3 - Math.abs(c.at.w - gate.w),
        g = px - along;
      if (g > 0 && short > 0 && g < 2.5 + 4.5 * short) {
        // too late to swing round it: stop, back up a little, try again
        need(g - 0.9, 'car');
        if (v < 0.1 && g < 2.6 && M.s === 'drive' && clear(c) > 5) {
          M.s = 'back';
          M.t = 5;
        }
      }
    }
    if (enter > 0 && enter < 60 && gate.dir && gate.dir !== dir) {
      need(enter - 0.5, 'car');
      to = 1.3;
    }
    for (const k of cars) {
      if (k === c || k === parked) continue;
      const ds = (k.at.z - z) * dir,
        len = hz + k.half.z,
        g = ds - len;
      if (g < -2 * len || g > 75) continue;
      const slow = Math.abs(k.v) < 1.5,
        w = (slow ? k.at.w : k.want) * right,
        now = k.at.w * right,
        wide = hx + k.half.x + 0.38;
      if (k.dir === dir) {
        if (k.mind.s === 'look' || (k.mind.s === 'over' && k.at.w * right > 2)) {
          // it stands at the edge: past it
          if (g < 24) most = Math.min(most, w - wide);
          if (g < 14) top = Math.min(top, 6);
        } else if (ds > 0) {
          // behind it, as far as it takes for both to stop
          const f = Math.max(0, k.v),
            keep = 3.2 + v * 0.7;
          top = Math.min(top, Math.sqrt(Math.max(0, f * f + 2 * 2.2 * (g - keep))) + (g < keep ? 0 : 0.2));
          if (f < 0.3 && g < 12) {
            need(g - 3.2, 'car');
            ahead = k;
          }
        }
      } else if (ds > -len) {
        if (ds < od) {
          od = ds;
          oncoming = k;
        }
        if (ds > 52) continue;
        // somebody comes the other way: both keep right and slow down
        to = Math.max(to, 1.36);
        if (ds < 34) least = Math.max(least, Math.min(Math.max(w, now) + wide, 3));
        top = Math.min(top, ds < 26 ? 5 : 7.5);
      }
    }
    // the way round the parked one is taken: stay on this side until the other has gone by
    if (least > wall && px > along + 5) {
      need(px - along - 6, 'car');
      wall = 9;
    }
    const where = () => {
      const t = clamp(to, least, Math.max(least, most));
      return right * Math.max(edge, Math.min(wall, t));
    };
    // ---- animals
    let close = null,
      cd = 1e9,
      near8 = 99,
      behind = 1e9,
      pinch = false;
    const sees = P.sees * (M.sees > 0 ? 1.4 : 1),
      way = c.at.w,
      mean = where();
    want = mean;
    for (let i = 0; i < seen.n; i++) {
      const q = seen[i],
        ds = (q.z - z) * dir,
        side = q.w - way;
      const d = Math.hypot(ds, side);
      if (!q.dead && d < cd && ds > -8) {
        cd = d;
        close = q;
      }
      if (ds > sees || ds < -26) continue;
      const g = ds - hz - q.along,
        t = Math.min(1.8, Math.max(0, g) / Math.max(v, 3)),
        later = side + q.vw * t,
        free = hx + q.across + (q.dead ? 0.3 : 0.55),
        lane = Math.abs(mean - way) > 0.2 ? Math.min(Math.abs(q.w - mean), Math.abs(side)) : Math.abs(side),
        cross = side * later < 0;
      if (ds > -hz) {
        // round somebody who does not move at all, if he has waited long enough
        const round = (M.still > (q.dead ? 4 : 38) || M.round > 0) && q.v < 0.4;
        if (round && g < 14) {
          const wide = hx + q.across + 0.6,
            a = q.w - wide,
            b = q.w + wide,
            to = Math.abs(a) < Math.abs(b) ? a : b;
          if (Math.abs(to) < 3.9 && !oncoming && to * right < wall && to * right > edge) {
            want = to;
            top = Math.min(top, 1.8);
            M.round = 4;
            if (Math.abs(way - to) > 0.5 && g < 2.2) need(g - 0.6, 'elk');
            continue;
          }
        }
        if (lane < free || Math.abs(later) < free || cross) {
          if (g > -0.2 || Math.abs(side) < hx + 0.1) need(g - (v < 0.5 && M.near ? 2.2 : P.room), 'elk');
          else if (Math.abs(side) > hx + q.across + 0.12) top = Math.min(top, 1.2);
          else {
            // right beside the doors: not an inch, at first
            pinch = true;
            top = Math.min(top, M.still > 9 ? 0.45 : 0);
          }
        } else if (ds < 40) {
          const s = Math.abs(side) - hx - q.across;
          if (s < 3.2) top = Math.min(top, c.who === 'hurry' ? 6.5 : 3.6);
          else if (s < 8) top = Math.min(top, c.who === 'hurry' ? 9.5 : 6.4);
        }
      } else if (Math.abs(side) < free) behind = Math.min(behind, -ds - hz - q.along);
      if (d < near8) near8 = d;
    }
    M.round = Math.max(0, (M.round || 0) - dt);
    if (pinch && !why) why = 'elk';
    // it takes him a moment to understand what he sees
    if (why === 'elk') M.sees = Math.min(P.slow + 1.5, M.sees + dt);
    else M.sees = Math.max(0, M.sees - dt * 0.5);
    const awake = why !== 'elk' || M.sees > P.slow || v < 3;
    // whoever waits for an animal keeps right, so that others get past
    if (why === 'elk' && !narrow && gap > 1.5 && M.round <= 0) {
      to = Math.max(to, 1.15);
      want = where();
    }
    c.want = clamp(want, -4, 4);
    plan(c, false);
    if (M.squeeze > 0) {
      M.squeeze -= dt;
      want = wriggle(c, false);
      top = Math.min(top, 0.9);
    }
    let block = null,
      tight = 1e9;
    for (const k of cars) {
      if (k === c) continue;
      const d = room(c, k);
      if (d < 1e8) {
        const g = d - 1 - v * 0.4; // a foot needs a moment
        if (g < gap) (block = k), (tight = beside);
        need(g, 'car');
      }
    }
    if (block && block !== parked && tight < ROOM + 0.1 && v < 0.3 && Math.abs(block.v) < 0.3) M.jam += dt;
    else M.jam = Math.max(0, M.jam - dt);
    if (M.jam > JAM) {
      M.squeeze = 12;
      M.jam = 0;
    }
    // the two of them stand nose to nose: one has to go back a little
    if (block && gap < 1.5 && v < 0.3 && Math.abs(block.v) < 0.3 && M.s === 'drive') {
      M.nose = (M.nose || 0) + dt;
      const can = clear(c) > 6,
        other = block !== parked && block.dir !== dir && block.mind.s !== 'look' && clear(block) > 6;
      if (M.nose > 1.6 && can && block.mind?.s !== 'back' && (dir < 0 || !other)) {
        M.s = 'back';
        M.t = block === parked ? 6 : 0;
        M.nose = 0;
        M.polite = block === parked || block.dir === dir ? null : block;
      }
    } else M.nose = 0;
    if (gap < 1e8 && awake) {
      const g = Math.max(0, gap),
        soft = Math.sqrt(2 * P.firm * 0.82 * g);
      top = Math.min(top, g < 0.12 ? 0 : soft);
      const must = (v * v) / (2 * Math.max(0.25, g + (why === 'elk' ? P.room - 1 : 1.5)));
      if (must > P.firm) firm = clamp(must * 1.25, P.firm, G0); // now he stands on it
    }

    // ---- what he makes of it
    const threat = close && (close.wild || (close.me && G.pl?.e?.rig?.mode === 'attack')) && cd < 11;
    switch (M.s) {
      case 'drive': {
        if (M.stop != null && Math.abs(M.stop - z) < 34 && (M.stop - z) * dir > 0) M.look = true;
        // something to look at, room at the side, nobody behind: pull over
        const good =
          M.look &&
          !held &&
          close &&
          cd < 46 &&
          cd > 11 &&
          gap > 24 &&
          Math.abs(z) < 60 &&
          Math.abs(z + dir * 14 - gate.z) > gate.reach + 6 &&
          !oncoming &&
          Math.abs(close.w) > 6;
        if (good && !cars.some(k => k !== c && k !== parked && Math.abs(k.at.z - z) < 30)) {
          M.s = 'over';
          M.t = 0;
          M.look = false;
          M.at = z + dir * (v * v * 0.28 + 7);
        }
        break;
      }
      case 'over': {
        c.wink = -1;
        want = -dir * VERGE;
        const g = (M.at - z) * dir;
        top = Math.min(top, Math.max(1.4, Math.sqrt(Math.max(0, 2 * 1.5 * g))));
        if (g < 0.3 && Math.abs(Math.abs(c.at.w) - VERGE) < 0.35) top = 0;
        if (v === 0 && g < 0.5) {
          M.s = 'look';
          M.t = 0;
          M.wait = some(26, 70);
          M.off = Math.random() < 0.6;
          c.wink = 0;
          G.fire?.('carstop', { car: c, why: 'look' });
        } else if (M.t > 25) M.s = 'drive';
        break;
      }
      case 'look':
        want = c.at.w;
        top = 0;
        if (threat || held || (close?.me && cd < 5.5)) M.wait = Math.min(M.wait, M.t + (threat ? 0.3 : 1));
        if (M.t > M.wait - 2.5) M.off = false;
        if (M.t > M.wait - 1.6) c.wink = 1;
        if (M.t > M.wait) {
          M.s = 'drive';
          M.t = 0;
          M.still = 0;
          M.winkT = 3;
          if (threat) M.scare = 6;
        }
        break;
      case 'hit':
        // he sits there and shakes, then rolls on carefully
        top = 0;
        firm = G0;
        want = c.at.w;
        c.wink = 2;
        if (M.t > M.wait && v === 0) {
          M.s = 'drive';
          M.t = 0;
          M.scare = 0;
          M.slow = 14;
          c.wink = 0;
        }
        break;
      case 'back': {
        // away from here, the way he came
        to = M.polite ? 1.3 : 0.4;
        most = 3;
        least = -9;
        want = where();
        c.want = want;
        plan(c, true);
        if (M.squeeze > 0) want = wriggle(c, true);
        let free = Math.min(behind - 1.5, clear(c));
        for (const k of cars) if (k !== c) free = Math.min(free, room(c, k) - 1 - v * 0.4);
        c.ask = -clamp(Math.sqrt(2 * 1.6 * Math.max(0, free)), 0, M.out ? 4.2 : 3.4);
        c.firm = 3;
        c.pull = 2;
        const enough = M.polite ? !cars.includes(M.polite) || Math.abs(M.polite.at.z - z) > 19 || M.t > 14 : near8 > 21 || M.t > 9;
        M.stuck = v < 0.05 ? (M.stuck || 0) + dt : 0;
        if ((!M.out && enough) || M.stuck > 6) {
          // far enough, or there is no way back either
          if (M.stuck > 6) M.still = Math.min(M.still, 70);
          M.out = false;
          M.stuck = 0;
          M.polite = null;
          M.s = 'drive';
          M.t = 0;
          M.wait = 0;
        }
        return;
      }
    }
    if (M.slow > 0) {
      M.slow -= dt;
      top = Math.min(top, 5.5);
    }
    if (M.winkT > 0 && (M.winkT -= dt) <= 0) c.wink = 0;
    if (held && M.s === 'over') M.s = 'drive';
    // an angry bull in front of him, or at his door
    if (threat && M.s === 'drive' && v < 2.5 && c.who !== 'hurry') {
      M.scare += dt * (cd < 6 ? 2.4 : 1);
      if (M.scare > 1.3 && why === 'elk' && clear(c) > 9 && behind > 9) {
        M.s = 'back';
        M.t = 0;
        M.scare = 0;
        G.fire?.('carstop', { car: c, why: 'flee' });
      }
    }
    // ---- waiting. First he just stands, then lights, then the horn, then he creeps up
    const waits = M.s === 'drive' && why && (gap < 2.5 || pinch) && v < 0.6;
    if (waits) {
      M.still += dt;
      if (v < 0.1) say(c, why);
      if (why === 'elk') {
        M.wait += dt;
        const f = P.fret * (1 + 0.8 * M.honks);
        if (M.wait > f * 0.6 && !M.lit) {
          M.lit = true;
          M.flash = 0.9;
        }
        if (M.wait > f && !held) {
          M.wait = f * 0.35;
          M.lit = false;
          M.near = true; // from now on he comes closer
          if (P.fret < 1e8) horn(c);
        }
        if (P.fret > 1e8 && M.wait > 14) M.near = true;
      }
      // nothing helps: he gives up and backs out
      if ((M.still > 95 || (ahead?.mind.out && M.still > 1)) && behind > 12 && clear(c) > 14) {
        M.s = 'back';
        M.out = true;
        M.t = 0;
      } else if (M.still > 95)
        for (const k of cars)
          if (k !== c && k.dir === dir && k.mind?.s === 'drive' && (z - k.at.z) * dir > 0 && Math.abs(k.at.z - z) < 40)
            k.mind.still = Math.max(k.mind.still, 94); // the ones behind him have to go first
    } else if (v > 1.5 || !why) {
      M.still = Math.max(0, M.still - dt * 3);
      if (!why) {
        M.wait = 0;
        M.near = M.lit = false;
        M.honks = Math.max(0, M.honks - dt * 0.1);
        if (v > 3) M.told = '';
      }
    }
    // creeping up to them
    if (why === 'elk' && M.near && v < 1.2) top = Math.min(top, 0.75);
    if (why === 'elk' && M.s === 'drive' && v > 6 && firm > 4.4 && M.horn <= 0 && c.P.fret < 8 && M.honks < 1) horn(c);
    c.ask = top;
    c.want = clamp(want, -4, 4);
    c.firm = firm;
    c.pull = M.scare > 0 && M.s === 'drive' ? 2.8 : c.who === 'hurry' ? 2.4 : 1.4;
  }
  // free track behind him
  function clear(c) {
    let d = 1e9;
    for (const k of cars) {
      if (k === c) continue;
      const q = k === parked ? R.find(k.group.position.x, k.group.position.z, spot) : k.at,
        ds = (c.at.z - q.z) * c.dir;
      if (ds > 0 && Math.abs(q.w - c.at.w) < c.half.x + k.half.x + 0.3) d = Math.min(d, ds - c.half.z - k.half.z - 1.5);
    }
    return d;
  }
  // it has happened
  function struck(c, p, d, power, by) {
    const M = c.mind;
    if (!M) return;
    if (by) {
      c.v *= 1 - clamp((0.55 * 330) / c.mass, 0.05, 0.3); // an animal weighs something
      const W = G.fx,
        sky = G.world?.now || {};
      if (power > 0.3 && W?.puff) {
        // glass and dirt fly
        const o = { l: 1, s: 16, g: 9.5, c: [0.72, 0.84, 0.86], a: -0.9, d: 0.4 },
          e = { l: 1.7, s: 1, gs: 1, g: 0.1, c: EARTH, a: 1, d: 2 },
          q = new V3(),
          u = new V3(),
          white = (sky.snow || 0) > 0.25,
          thin = Math.max(sky.wet || 0, sky.rain || 0) > 0.4 ? 0.35 : 1; // wet earth hardly flies
        for (let i = 0; i < 26 * power; i++) {
          o.l = some(0.8, 1.8);
          o.s = some(9, 20);
          W.puff(
            q.set(p.x + some(-0.3, 0.3), p.y + some(-0.2, 0.2), p.z + some(-0.3, 0.3)),
            u
              .copy(c.vel)
              .multiplyScalar(0.6)
              .add(q0(some(-2, 2), some(0.6, 3), some(-2, 2))),
            o,
          );
        }
        // and earth from under the locked wheels, in darker and lighter clouds
        for (let i = 0; i < 16; i++) {
          const k = white ? some(0.85, 1.05) : some(0.45, 1.1);
          e.c = (white ? WHITE : EARTH).map(x => x * k);
          e.s = some(500, 900);
          e.gs = some(1400, 2600);
          e.a = some(0.35, 0.62) * thin;
          W.puff(
            q.set(p.x + some(-0.9, 0.9), c.group.position.y + some(0.1, 0.6), p.z + some(-0.9, 0.9)),
            u
              .copy(c.vel)
              .multiplyScalar(some(0.1, 0.5))
              .add(q0(some(-1.4, 1.4), some(0.3, 1.8), some(-1.4, 1.4))),
            e,
          );
        }
      }
      if (power > 0.3) {
        M.s = 'hit';
        M.t = 0;
        M.wait = some(6, 12);
      }
    } else if (power > 0.3) {
      // rammed while standing, or in passing
      M.scare = 3;
      if (M.s === 'look') M.wait = Math.min(M.wait, M.t + 0.4);
      if (M.s === 'over') M.s = 'drive';
      if (P0(c) && Math.random() < 0.5) horn(c);
    }
    G.fire?.('carhit', { car: c, by: by || G.pl, pw: power });
  }
  const P0 = c => c.P.fret < 1e8,
    qv = new V3(),
    q0 = (x, y, z) => qv.set(x, y, z);

  // ---- light, dust, noise
  const puffV = new V3(),
    puffP = new V3(),
    puffO = { l: 2, s: 30, gs: 60, g: -0.02, c: [0.5, 0.42, 0.31], a: 0.1, d: 1.1, glow: 0.7 };
  function show(c, dt, dark) {
    const M = c.mind,
      L = c.look,
      now = G.world?.now || {},
      v = Math.abs(c.v);
    // lamps on when others would switch them on, each at his own moment
    const dim = dark > 0.12 || now.fog > 0.26 || now.rain > 0.12 || now.snow > 0.2;
    if (dim !== c.lamps && (c.lampT -= dt) < 0) {
      c.lamps = dim;
      c.lampT = some(0.5, 5);
    }
    M.horn = Math.max(0, M.horn - dt);
    M.flash = Math.max(0, M.flash - dt);
    const beam = M.flash > 0 && (M.flash * 3.4) % 1 > 0.45 ? 1.7 : c.lamps && !(M.off && M.s === 'look') ? 1 : 0,
      tick = (G.time * 1.45) % 1 < 0.52 ? 1 : 0,
      w = c.wink,
      left = w === 1 || w === 2 ? tick : 0,
      right = w === -1 || w === 2 ? tick : 0;
    c.beam = beam;
    if (L.lamp) {
      L.lamp(1, beam * 7);
      L.lamp(2, beam ? 1.1 : 0);
      L.lamp(3, c.braking ? 5 : 0);
      L.lamp(4, left * 4);
      L.lamp(5, right * 4);
      L.lamp(6, c.v < -0.05 ? 4 : 0);
      const blue = c.kind === 'ranger' && (M.s === 'look' || M.s === 'hit' || M.still > 3);
      L.lamp(7, blue && (G.time * 1.9) % 1 < 0.45 ? 6 : 0);
      L.lamp(8, blue && (G.time * 1.9 + 0.5) % 1 < 0.45 ? 6 : 0);
      // heads turn to what there is to see
      const e = L.u.uLook.value,
        t = M.s === 'look' || v < 3 ? M.close : null;
      let a = 0;
      if (t) {
        const l = c.local(q0(t.x, 0, t.y), puffP);
        a = clamp(Math.atan2(l.x, l.z), -1.35, 1.35);
      }
      const k = 1 - Math.exp(-3.2 * dt);
      e.x += ((t ? a : 0.12 * Math.sin(G.time * 0.7 + c.keep * 30)) - e.x) * k;
      e.z += ((t ? a : 0.2 * Math.sin(G.time * 0.43 + c.keep * 50)) - e.z) * k * 0.8;
      const d = c.eye;
      if (L.level === 0 ? d > 36 : d < 31) L.detail(L.level ? 0 : 1);
    }
    c.shake = c.sound === 'pickup' || c.sound === 'camper' ? (M.off ? 0 : 0.0007 * Math.sin(G.time * 71)) : 0;
    // dust behind the wheels: dry it hangs in the air, wet it is spray, on snow it is powder
    const fx = G.fx,
      wet = Math.max(now.wet || 0, now.rain || 0),
      snow = now.snow || 0;
    if (fx?.puff && c.eye < 110 && v > 1.6) {
      c.dustT += dt * Math.min(40, (6 + v * 2.8) * (1 - 0.5 * wet) * (c.eye > 60 ? 0.55 : 1) * (c.braking > 0.6 ? 1.6 : 1));
      while (c.dustT > 1) {
        c.dustT--;
        const s = Math.random() < 0.5 ? 1 : -1;
        c.world(s * c.meta.axles[1].x + some(-0.2, 0.2), some(0.12, 0.3), c.rear - 0.35 * Math.sign(c.v), puffP);
        const u = THREE.MathUtils.clamp(v / 10, 0.2, 1.2),
          W = light?.wind;
        puffV.copy(c.vel).multiplyScalar(some(0.12, 0.34));
        puffV.x += some(-0.5, 0.5) + (W ? W.x * W.z * 1.1 : 0);
        puffV.z += some(-0.5, 0.5) + (W ? W.y * W.z * 1.1 : 0);
        puffV.y = some(0.35, 1.5) * u;
        const white = snow > 0.25;
        puffO.l = some(1.4, 3.4) * (wet > 0.4 ? 0.35 : 1);
        // a thousand is a metre, but the edges fade: less than half of it is seen. Knee-high when it leaves the wheel, as high as
        // the car when it is gone
        puffO.s = some(420, 760) * (0.4 + 0.6 * u) * (wet > 0.4 ? 0.6 : 1);
        puffO.gs = some(1100, 2300) * u * (wet > 0.4 ? 0.4 : 1);
        puffO.a = (white ? 0.62 : wet > 0.4 ? 0.36 : 0.62) * (0.25 + 0.75 * u) * some(0.6, 1.2);
        puffO.c = white ? WHITE : wet > 0.4 ? GREY : EARTH;
        puffO.g = wet > 0.4 ? 3 : 0.02;
        fx.puff(puffP, puffV, puffO);
      }
    }
    if (c.far < 280) {
      const S = c.say || (c.say = {});
      S.speed = v;
      S.dist = c.far;
      S.pan = G.view?.pan?.(c.group.position) ?? 0;
      S.kind = c.sound;
      S.brake = c.braking || 0;
      S.rpm = M.off ? 0 : undefined;
      G.snd?.car?.(c.id, S);
    }
  }
  const EARTH = [0.66, 0.57, 0.44], // dry dust is far lighter than the track it comes from
    WHITE = [0.86, 0.89, 0.94],
    GREY = [0.55, 0.56, 0.57];

  // ---- every frame, before anybody is tested against the cars
  T.update = dt => {
    if (!(dt > 0)) return;
    const me = G.me?.rig?.pos,
      eye = G.cam?.position || me;
    // the parked one rocks, honks and blinks as ever
    const pp = parked.group.position;
    parked.far = me ? Math.hypot(pp.x - me.x, pp.z - me.z) : 0;
    parked.eye = eye ? Math.hypot(pp.x - eye.x, pp.z - eye.z) : 0;
    parked.update?.(dt, G.snd, G.view?.pan?.(pp) ?? 0, clamp(1.1 - parked.far / 70, 0.08, 1));
    // who comes next
    if (!held && !T.off) {
      next -= dt;
      if (next < 0 && cars.length < 4) {
        const c = send();
        const r = Math.random();
        next = r < 0.2 ? some(130, 230) : some(40, 120); // now and then the road is quiet for a long time
        if (c) {
          const q = Math.random();
          if (q < 0.18) queue.push({ o: { dir: c.dir }, t: some(3.4, 6) });
          else if (q < 0.3) queue.push({ o: { dir: -c.dir }, t: some(0, 5) });
        } else next = 10;
      }
    }
    for (let i = queue.length - 1; i >= 0; i--) {
      const q = queue[i];
      if ((q.t -= dt) > 0) continue;
      if (pool[q.kind] || !q.kind) {
        const c = send(q.kind, q.o);
        if (c || (q.tries = (q.tries || 0) + 1) > 20) queue.splice(i, 1);
        else q.t = 1.5;
        if (c) q.on?.(c);
      }
    }
    if (cars.length > 1) {
      look();
      porter();
    }
    const h = G.world?.now?.hour ?? 12,
      dark = Math.max(ss(18.2, 19.6, h), 1 - ss(5.6, 7.6, h));
    T.dark = dark;
    for (let i = cars.length - 1; i > 0; i--) {
      const c = cars[i],
        p = c.group.position;
      c.far = me ? Math.hypot(p.x - me.x, p.z - me.z) : 50;
      c.eye = eye ? Math.hypot(p.x - eye.x, p.z - eye.z) : 50;
      drive(c, dt);
      let q = null,
        qd = 60;
      for (let j = 0; j < seen.n; j++) {
        const d = Math.hypot(seen[j].z - c.at.z, seen[j].w - c.at.w) * (seen[j].me ? 0.6 : 1);
        if (!seen[j].dead && d < qd) (qd = d), (q = seen[j]);
      }
      c.mind.close = q;
      c.update(dt);
      show(c, dt, dark);
      if (!c.mind.heard && Math.abs(c.at.z) < 112) {
        c.mind.heard = true;
        G.fire?.('carcoming', { car: c });
      }
      if (Math.abs(c.at.z) > END + 1 && Math.sign(c.at.z) === (c.v < 0 ? -c.dir : c.dir)) gone(c);
    }
    light?.update(cars, dark);
  };
  // sends for a car. kind: pickup, suv, camper, ranger, hatch, or nothing for any. o: dir 1 or -1, z where it starts, who drives,
  // look which paint, v speed, stop: z where they mean to pull over and look. Returns the car, or null if it comes as soon as it can
  T.call = (kind, q = {}) => {
    const c = (!kind || pool[kind]) && send(kind, q);
    if (!c) queue.push({ kind, o: q, t: 1, on: q.on });
    return c || null;
  };
  // true: no new cars, and the ones on the track do not stop to look any more
  T.hold = on => {
    held = !!on;
    if (!held) next = Math.max(next, some(8, 30));
  };
  // is a car about to come past here? null, or { k: how urgent 0..1, t: seconds until then, x, z: which way is off the road, car }
  const alarm = { k: 0, t: 0, x: 0, z: 0, car: null },
    where = { z: 0, w: 0, x: 0 };
  T.danger = (x, z) => {
    let best = null;
    for (let i = 1; i < cars.length; i++) {
      const c = cars[i],
        v = Math.abs(c.v);
      if (v < 0.8) continue;
      const m = c.v < 0 ? -c.dir : c.dir;
      if (Math.abs(z - c.at.z) > 90) continue;
      R.find(x, z, where);
      const ds = (where.z - c.at.z) * m,
        t = Math.max(0, ds - c.half.z) / v,
        w = where.w - c.at.w,
        k = (1 - ss(1.6, 4.2, Math.abs(w))) * (1 - ss(2, 7.5, t));
      if (ds < -c.half.z || k < 0.02 || (best && best.k > k)) continue;
      const s = w === 0 ? 1 : Math.sign(w),
        q = R.slope(where.z),
        l = Math.hypot(1, q);
      best = alarm;
      alarm.k = k;
      alarm.t = t;
      alarm.x = s / l;
      alarm.z = (-s * q) / l;
      alarm.car = c;
    }
    return best;
  };
  T.pool = pool;
  T.gate = gate;
  T.send = send;
  return T;
}
