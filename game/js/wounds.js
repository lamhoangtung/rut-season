// Where an elk has been hit, how badly it bleeds, and what that does to the way it moves.
//
// A wound lives in the rest pose of the animal (a point on the skin and the joint that carries it), so it travels with the
// skin. The coat's shader draws it; this file opens it, lets the blood find its way down over the body as the animal stands
// or moves at that moment, lets it clot, dry and heal, and sums up the damage by region.
//
// What others can read on a record B: B.wounds (list), B.bleed 0..1 (how much it is losing now), B.limp 0..1 (worst leg),
// B.weak 0..1 (blood lost and pain together), B.e.rig.hurt[region] 0..1.
import * as THREE from 'three';
import { clamp, lerp, ss } from './elk-math.js';
import { WOUNDS, STEPS } from './coat.js';
const V3 = THREE.Vector3;

export const REGIONS = ['lf', 'rf', 'lh', 'rh', 'neck', 'head', 'flank', 'rump', 'shoulder'];
// one typical place per region, for old scars and for looking at wounds: the joint it goes by, and metres from there on a bull
const SITES = {
  flank: ['spine1', 0.26, -0.16, 0.19],
  shoulder: ['scapL', 0.14, -0.2, -0.04],
  neck: ['neck2', 0.17, -0.02, 0],
  rump: ['hips', 0.23, -0.01, -0.035],
  head: ['head', 0.08, -0.125, 0.19],
  lf: ['radL', 0.02, -0.08, 0.02],
  lh: ['tibL', 0.02, -0.05, -0.07],
  rf: ['radR', -0.02, -0.12, 0.02],
  rh: ['tibR', -0.02, -0.09, -0.09],
};
const BONE = [
  [/^(head|jaw|ear|lid|lip|nos|tongue)/, 'head'],
  [/^(neck|mane|throat)/, 'neck'],
  [/^(scap|hum|tri)/, 'shoulder'],
  [/^(rad|mcar|fpas|fhoof)L/, 'lf'],
  [/^(rad|mcar|fpas|fhoof)R/, 'rf'],
  [/^(tib|mtar|hpas|hhoof)L/, 'lh'],
  [/^(tib|mtar|hpas|hhoof)R/, 'rh'],
  [/^(fem|glu|hips|tail)/, 'rump'],
];
// Blood runs a longer step each time, so eight points are enough to get from the back of a bull to its belly
const STEP = [0.045, 0.06, 0.08, 0.1, 0.12, 0.14, 0.16];

export function makeWounds(G) {
  const p1 = new V3(),
    p2 = new V3(),
    n1 = new V3(),
    d1 = new V3(),
    lo = new V3(),
    hi = new V3();

  const region = (B, id) => {
    const h = B.e.hide,
      name = h.joints[h.bone[id]][0],
      hit = BONE.find(b => b[0].test(name));
    if (hit) return hit[1];
    return h.p[id * 3 + 2] > 0.4 ? 'shoulder' : 'flank';
  };
  const regionOf = (B, p) => region(B, B.e.hide.hit(p, null, B.e.rig, B.s));

  // ---- the numbers the shader reads
  const four = (u, k, x, y, z, w) => {
    const a = u.value;
    a[k] = x;
    a[k + 1] = y;
    a[k + 2] = z;
    a[k + 3] = w;
  };
  const show = (C, i, w) => {
    four(C.uWA, i * 4, w.a.x, w.a.y, w.a.z, w.hl);
    four(C.uWX, i * 4, w.x.x, w.x.y, w.x.z, w.hw);
    four(C.uWS, i * 4, w.open * w.open * (3 - 2 * w.open), w.wet, w.reach, w.heal);
  };
  // a ball around the wound and everything that has run out of it
  const bound = (C, i, w) => {
    const P = C.uWP.value;
    lo.copy(w.a);
    hi.copy(w.a);
    for (let j = 0; j < w.steps; j++) {
      const o = (i * STEPS + j) * 4;
      p1.set(P[o], P[o + 1], P[o + 2]);
      lo.min(p1);
      hi.max(p1);
    }
    p1.copy(lo).add(hi).multiplyScalar(0.5);
    four(C.uWB, i * 4, p1.x, p1.y, p1.z, p1.distanceTo(hi) + w.hl + 0.11);
  };
  const point = (C, i, w, p, far) => {
    const o = (i * STEPS + w.steps) * 4,
      P = C.uWP.value;
    P[o] = p.x;
    P[o + 1] = p.y;
    P[o + 2] = p.z;
    P[o + 3] = far;
    if (w.steps + 1 < STEPS) P[o + 7] = 0; // marks the end of the way
    w.steps++;
    w.far = far;
  };

  // The front of the blood has come to the last known point: find the next one, downhill as the animal holds itself right now
  function trace(B, C, i, w) {
    if (w.steps >= STEPS) return (w.end = true);
    const h = B.e.hide,
      len = STEP[w.steps - 1],
      n = Math.ceil(len / 0.03);
    p2.copy(w.tip);
    let id = w.tipId,
      gone = 0;
    for (let k = 0; k < n; k++) {
      h.down(h.bone[id], B.e.rig, d1);
      const face = d1.dot(w.tipN); // 1 = this skin looks straight down
      if (face > 0.86) break;
      d1.addScaledVector(w.tipN, -face);
      // hair leads it a little way back along the coat
      const a = id * 4;
      p1.set(h.fur[a], h.fur[a + 1], h.fur[a + 2]);
      if (p1.dot(d1) > -0.2) d1.addScaledVector(p1.normalize(), 0.14);
      d1.addScaledVector(w.tipN, -d1.dot(w.tipN));
      if (d1.length() < 0.12) break;
      p1.copy(p2).addScaledVector(d1.normalize(), len / n);
      n1.copy(w.tipN);
      const next = h.snap(p1, n1);
      if (next < 0 || p1.distanceTo(p2) > (len / n) * 2.2 || p1.distanceTo(p2) < (len / n) * 0.2) break;
      gone += p1.distanceTo(p2);
      p2.copy(p1);
      w.tipN.copy(n1);
      id = next;
    }
    if (gone < 0.012) return (w.end = true);
    w.tip.copy(p2);
    w.tipId = id;
    point(C, i, w, p2, w.far + gone);
    bound(C, i, w);
    return false;
  }

  // ---- making and unmaking
  function open(B, id, at, dir, k, how = {}) {
    const C = B.e.C,
      h = B.e.hide,
      list = (B.wounds ??= []);
    h.normal(id, n1);
    // a second blow on the same spot makes the first wound worse
    const old = list.find(w => w.heal < 0.5 && w.a.distanceTo(at) < 0.055);
    if (old) {
      old.k = Math.min(1, old.k + 0.55 * k);
      old.to[0] = Math.min(0.11, old.to[0] + 0.02 * k);
      old.to[1] = Math.min(0.017, old.to[1] + 0.003 * k);
      old.age *= 0.3;
      old.wet = 1;
      old.heal = Math.min(old.heal, 0.05);
      return old;
    }
    let i = list.length;
    if (i >= WOUNDS) {
      // no room: the oldest scar goes, or the smallest of the others
      let least = 9;
      list.forEach((w, j) => {
        const v = w.k * (1 - w.heal) + (w.flow > 0.05 ? 1 : 0);
        if (v < least) {
          least = v;
          i = j;
        }
      });
    }
    // a point drives a hole, a sweep tears a gash along the way it went
    const along = d1.copy(dir).applyQuaternion(p1q.copy(B.e.rig.Q[h.bone[id]]).invert());
    along.addScaledVector(n1, -along.dot(n1));
    const rake = clamp(along.length(), 0, 1);
    if (rake < 0.15) along.set(0, -0.5, -0.8).addScaledVector(n1, -(-0.5 * n1.y - 0.8 * n1.z));
    const hl = lerp(0.007 + 0.009 * k, 0.026 + 0.06 * k, ss(0.25, 0.85, rake)),
      hw = lerp(0.005 + 0.0065 * k, 0.0036 + 0.0066 * k, ss(0.25, 0.85, rake)),
      w = {
        id,
        a: at.clone(),
        x: along.clone().normalize(),
        n: n1.clone(),
        hl: hl * 0.5,
        hw: hw * 0.5,
        to: [hl, hw],
        k,
        region: region(B, id),
        open: 0,
        wet: 1,
        flow: k,
        reach: 0,
        heal: 0,
        age: 0,
        due: 0,
        steps: 0,
        far: 0,
        end: false,
        tip: at.clone(),
        tipN: n1.clone(),
        tipId: id,
        ...how,
      };
    list[i] = w;
    C.uWn.value = list.length;
    point(C, i, w, at, 0);
    bound(C, i, w);
    show(C, i, w);
    return w;
  }
  function add(B, p, dir, k = 0.5) {
    const h = B.e.hide,
      rig = B.e.rig;
    k = clamp(k, 0.05, 1);
    d1.copy(dir || p1.set(0, 0, 1)).normalize();
    dir = d1.clone();
    if (!p) p = B.e.bonePos('chest', new V3()).addScaledVector(dir, -0.4 * B.s);
    const id = h.hit(p, dir, rig, B.s),
      j = h.bone[id],
      at = p2.set(h.p[id * 3], h.p[id * 3 + 1], h.p[id * 3 + 2]).clone();
    // the exact spot between the vertices, if the blow was that close to the skin
    p1.copy(p).divideScalar(B.s).sub(rig.P[j]).applyQuaternion(p1q.copy(rig.Q[j]).invert()).add(rig.rest[j]);
    h.normal(id, n1);
    p1.addScaledVector(n1, -(p1.dot(n1) - at.dot(n1)));
    if (p1.distanceTo(at) < 0.03) at.copy(p1);
    const w = open(B, id, at, dir, k);
    sum(B);
    G.fire('wound', { who: B, region: w.region, k });
    return w.region;
  }
  function heal(B, k) {
    const list = B.wounds || NONE;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w.heal >= 1) continue;
      w.age += 40 * k;
      w.wet = Math.max(0, w.wet - 1.5 * k);
      w.heal = Math.min(1, w.heal + k);
      show(B.e.C, i, w);
    }
    sum(B);
  }
  function clear(B) {
    if (!B.wounds) return;
    B.wounds.length = 0;
    B.e.C.uWn.value = 0;
    B.bleed = B.limp = B.weak = 0;
    sum(B);
  }
  // whoever drove its antlers in carries some of it away
  G.on?.('hit', d => {
    if (d.by?.e?.antlers && d.to?.e) d.by.e.setCoat({ gore: d.by.e.coat.gore + 0.35 + 0.4 * (d.pw || 0.5) });
  });
  // several blows to one region add up, but never past 1. A torn shoulder or haunch spares its leg as well
  const pains = new Float64Array(REGIONS.length),
    nth = Object.fromEntries(REGIONS.map((n, i) => [n, i])),
    both = (a, b) => 1 - (1 - a) * (1 - b);
  function sum(B) {
    const H = B.e.rig.hurt;
    if (!H) return;
    pains.fill(0);
    let bleed = 0;
    const list = B.wounds || NONE;
    for (let i = 0; i < list.length; i++) {
      const w = list[i],
        at = nth[w.region],
        left = w.a.x > 0;
      // it hurts most at first; what stays is stiffness until it has healed
      const pain = w.k * (1 - ss(0.1, 0.95, w.heal)) * (0.62 + 0.38 * Math.exp(-w.age / 30)),
        leg = w.region === 'shoulder' ? (left ? 0 : 1) : w.region === 'rump' ? (left ? 2 : 3) : -1;
      pains[at] = both(pains[at], pain);
      if (leg >= 0) pains[leg] = both(pains[leg], pain * 0.45);
      bleed = both(bleed, w.flow * (w.heal < 1 ? 0.8 : 0));
    }
    // written only when it has changed enough to matter: this runs every frame for every bleeding animal
    for (let i = 0; i < pains.length; i++) {
      const n = REGIONS[i],
        v = pains[i];
      if (Math.abs(H[n] - v) > 0.004 || (v === 0 && H[n] !== 0)) H[n] = v;
    }
    if (bleed < 0.01) bleed = 0;
    if (Math.abs((B.bleed || 0) - bleed) > 0.004 || bleed === 0) B.bleed = bleed;
    B.limp = Math.max(H.lf, H.rf, H.lh, H.rh);
    B.weak = clamp(0.75 * (1 - B.hp / B.max) + 0.25 * bleed + 0.2 * Math.max(H.flank, H.neck, H.shoulder), 0, 1);
  }

  function update(dt) {
    if (dt <= 0) return;
    for (const B of G.every) {
      const list = B.wounds;
      if (!list || !list.length || B.away) continue;
      const e = B.e,
        r = e.rig,
        C = e.C,
        near = B.me || p1.copy(r.pos).multiplyScalar(B.s).distanceToSquared(G.cam.position) < 1600;
      // the heart: slow at rest, racing after a run or a fight, weaker once it has stopped
      const rate = B.dead ? 0 : 0.9 + 1.3 * clamp(r.v / 9, 0, 1) + 0.7 * (r.s.pant || 0) + (B.locked ? 0.7 : 0);
      B.beat = ((B.beat || 0) + dt * rate) % 1;
      const push = B.dead ? 0.25 : 0.45 + 1.1 * Math.exp(-((B.beat - 0.15) ** 2) * 60);
      let live = false;
      for (let i = 0; i < list.length; i++) {
        const w = list[i];
        if (w.heal >= 1 && w.open >= 1) continue;
        live = true;
        w.open = Math.min(1, w.open + dt * 11);
        w.hl += (w.to[0] - w.hl) * (1 - Math.exp(-16 * dt));
        w.hw += (w.to[1] - w.hw) * (1 - Math.exp(-16 * dt));
        w.age += dt * (r.v > 4 ? 0.6 : 1); // running keeps it open
        w.flow = w.heal > 0.3 ? 0 : w.k * Math.exp(-w.age / (12 + 26 * w.k));
        if (w.flow < 0.035) w.flow = 0;
        if (w.flow) {
          // quick at first, then a slow creep through the hair
          if (!w.end || w.reach < w.far) w.reach += dt * push * w.flow * (0.085 * Math.exp(-w.reach * 1.6) + 0.012);
          if (w.reach > w.far - 0.012 && !w.end) trace(B, C, i, w);
          if (w.end) w.reach = Math.min(w.reach, w.far);
          const loose = w.end && w.reach > w.far - 0.02;
          if (near && (loose || (w.k > 0.55 && w.age < 5))) {
            w.due += dt * push * w.flow * (0.7 + 2.6 * w.k) * (loose ? 1 : 0.6);
            while (w.due > 1) {
              w.due -= 0.7 + 0.6 * Math.random();
              if (loose) e.hide.world(w.tipId, w.tip, r, B.s, p2);
              else e.hide.world(w.id, w.a, r, B.s, p2);
              G.fx.drip(p2, r.v > 0.3 ? p1.set(Math.sin(r.yaw) * r.v * 0.8, 0, Math.cos(r.yaw) * r.v * 0.8) : null, 'blood');
            }
          }
        } else {
          w.wet = Math.max(0, w.wet - dt / 75);
          if (w.wet < 0.3 && !B.dead) w.heal = Math.min(1, w.heal + dt / 420);
        }
        show(C, i, w);
      }
      if (!live) {
        B.bleed = 0;
        continue;
      }
      sum(B);
      if (B.bleed && !B.dead) B.hp = Math.max(Math.min(B.hp, B.max * 0.08), B.hp - dt * 0.55 * B.bleed);
    }
  }

  // ---- for looking at them, and for old scars
  // dir is seen from the animal: x to its left, z forward
  const at = (B, name, k = 0.7, dir = null, how) => {
    const h = B.e.hide,
      J = n => h.joints.find(j => j[0] === n),
      [joint, ...off] = SITES[name],
      j = J(joint),
      size = J('scapL')[3] / 1.319, // against a grown bull
      s = [0, 1, 2].map(i => j[i + 2] + off[i] * size);
    let id = -1;
    const by = how?.by || 0, // a spread in metres, and either side of the animal
      sd = by && Math.random() < 0.5 ? -1 : 1,
      dy = (Math.random() - 0.5) * by,
      dz = (Math.random() - 0.5) * by * 2;
    for (let r = 0; r < 6 && id < 0; r++) id = h.near(sd * s[0] * (1 - r * 0.12), s[1] + dy - r * 0.05, s[2] + dz - r * 0.03, sd * Math.sign(s[0]), 0, 0);
    if (id < 0) return null;
    const w = open(
      B,
      id,
      new V3(h.p[id * 3], h.p[id * 3 + 1], h.p[id * 3 + 2]),
      new V3()
        .copy(dir || { x: 0, y: -0.45, z: -1 })
        .normalize()
        .applyAxisAngle(UP, B.e.rig.yaw),
      k,
      how,
    );
    sum(B);
    return w;
  };
  // one wound of depth k in every region, as many as fit
  const everywhere = (B, k = 0.7) => {
    clear(B);
    for (const n of Object.keys(SITES).slice(0, WOUNDS)) at(B, n, k);
  };
  // a mark from another autumn, long healed. name is a region; without one it lands wherever bulls usually get hurt
  const PAST = ['neck', 'shoulder', 'flank', 'rump', 'neck', 'shoulder', 'rh', 'lh'];
  const scar = (B, name = PAST[(Math.random() * PAST.length) | 0], k = 0.35 + 0.3 * Math.random()) =>
    at(B, name, k, { x: 0, y: Math.random() - 0.5, z: -1 }, { open: 1, wet: 0, flow: 0, heal: 1, age: 999, end: true, by: 0.16 });
  // bulls carry the marks of other autumns
  for (const [i, B] of (G.bulls || []).entries()) for (const n of i % 2 ? ['neck', 'rump'] : ['shoulder', 'flank', 'rh']) scar(B, n);
  return { add, heal, clear, update, scar, regionOf, at, everywhere, REGIONS };
}
const NONE = [],
  p1q = new THREE.Quaternion(),
  UP = new V3(0, 1, 0);
