// Next June: every cow he won has a calf. They keep to their mothers, race and butt heads, lie flat in the grass, come back to
// drink, and one of them wants to know who the big one with the antlers is.
import { Color, LinearSRGBColorSpace } from 'three';
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';
import { makeBirth } from './calf-birth.js';
import { makePair } from './court-pair.js';

const pick = (a, b) => a + (b - a) * Math.random();

export function makeCalves(G, sh, C) {
  const { pl, herd, snd, world } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    K = { on: false, list: [] },
    stand = { dir: null, speed: 0, face: null, alert: 0, graze: 0, look: null },
    away = []; // who is not in the meadow in June
  let game = null, // what they are playing: { kind, who, t, … }
    gameT = 6,
    told = 0;

  // ---- setting the scene
  // open grass with room to run, not far from water, away from the road. Short grass if there is some: they are small
  function meadow() {
    for (const m of world.land?.meadows || []) if (Math.hypot(m.x, m.z) < 40 && mind.good(m.x, m.z)) return { x: m.x, z: m.z, short: true };
    let best = { x: 14, z: 13 },
      bq = -1e9;
    for (let i = 0; i < 60; i++) {
      const a = Math.random() * 6.283,
        d = Math.sqrt(Math.random()) * 40,
        x = Math.sin(a) * d,
        z = Math.cos(a) * d;
      if (!mind.good(x, z)) continue;
      let q = Math.random();
      for (let k = 0; k < 12; k++)
        for (const r of [5, 9, 13]) {
          const px = x + Math.sin(k * 0.524) * r,
            pz = z + Math.cos(k * 0.524) * r;
          q += mind.good(px, pz) ? 0.3 : nav.wet(px, pz) ? 0.02 : -0.4;
        }
      if (Math.abs(x - G.roadX(z)) < 18) q -= 12; // cars
      if (q > bq) {
        bq = q;
        best = { x, z };
      }
    }
    return best;
  }
  // a calf of a few weeks stands a little over 80 cm at the shoulder, whatever size its model was made in
  let size = 0.52;
  function born(x, z, i, m, fresh) {
    // it takes after its mother
    const coat = m.coat ? new Color().setRGB(...m.coat.map((c, j) => lerp([1.2, 1.02, 0.82][j], c, 0.5)), LinearSRGBColorSpace) : 0xffffff,
      grown = fresh ? 0.87 : [1, 0.95, 1.04, 0.98, 0.92][i % 5],
      make = s => herd.add(x, z, { cow: true, kind: 'calf', scale: s, tint: coat });
    let h = make(size * grown);
    const own = h.e.K?.meta,
      chest = own && own !== G.me.K?.meta && own.joints.find(j => j[0] === 'chest');
    if (chest && !K.sized) {
      K.sized = true;
      const s = clamp(0.7 / chest[3], 0.3, 1.3);
      if (Math.abs(s / size - 1) > 0.04) {
        size = s;
        h.e.group.removeFromParent();
        h = make(size * grown);
      }
    }
    h.calf = true;
    // small bodies move quicker: with its clock sped up by this much a jump falls at the same rate as anybody's
    h.pace = clamp(1 / Math.sqrt(h.s), 1, 1.4);
    h.hp = h.max = 40;
    return h;
  }
  K.june = n => {
    if (K.on) return K.info;
    // one calf for every cow he won. If nobody has kept count, n of them; the others who stayed with him graze close by
    const alive = h => !h.dead && !h.calf,
      his = C.sired.filter(alive),
      others = [...C.harem, ...G.cows].filter((h, i, l) => alive(h) && !his.includes(h) && l.indexOf(h) === i),
      mothers = (his.length ? his : others.slice(0, n ?? Math.max(1, C.harem.length))).slice(-5),
      aunts = others.filter(h => !mothers.includes(h)).slice(0, clamp(5 - mothers.length, 0, G.touch ? 2 : 3)),
      c = meadow();
    for (const h of [...G.cows, ...G.bulls])
      if (!mothers.includes(h) && !aunts.includes(h) && !h.away) {
        away.push(h);
        herd.put(h, false);
      }
    K.on = true;
    K.list.length = 0;
    const settle = (h, x, z, yaw) => {
      h.e.rig.stopAct();
      h.e.rig.place(x / h.s, z / h.s, yaw);
      Object.assign(h, { mode: 'graze', t: 0, lord: pl, drift: null, courted: false, expecting: false, trust: 1, with: null, dread: 0, doubt: 0 });
      Object.assign(h.mind, {
        spot: null,
        bed: null,
        bank: null,
        foe: null,
        pal: null,
        thirst: 0.1 * Math.random(),
        fill: 0.1,
        late: 0,
        doing: 'graze',
        t: 2,
      });
    };
    // He stands at the edge of it, looking on, and from there the first picture is taken: a little to his side, thirteen metres from
    // what it looks at. Nobody stands between that lens and the youngest calf, or right in front of it
    const lens = 0.7,
      start = Math.random() * 6.283;
    let from = null;
    for (let i = 0; i < 16 && !from; i++) {
      const b = start + i * 0.39,
        x = c.x + Math.sin(b) * 17,
        z = c.z + Math.cos(b) * 17,
        lx = c.x + Math.sin(b + lens) * 9,
        lz = c.z + Math.cos(b + lens) * 9;
      if (mind.good(x, z) && nav.clear(x, z, c.x, c.z, 2) && mind.good(lx, lz) && nav.clear(lx, lz, c.x, c.z, 1.5)) from = b;
    }
    from ??= start;
    const view = from + lens,
      ring = Math.max(1, mothers.length - 1);
    mothers.forEach((h, i) => {
      // the last one he won calved last, this very morning: in the middle of the short grass
      const fresh = i === mothers.length - 1,
        a = view + ((i + 0.5) / ring) * 4.2 + 1.04 + pick(-0.2, 0.2),
        d = fresh ? 0 : pick(5, 6.5),
        p = nav.free(c.x + Math.sin(a) * d, c.z + Math.cos(a) * d),
        s = Math.random() < 0.5 ? 1 : -1,
        yaw = fresh ? view - s * 1.57 + pick(-0.25, 0.25) : Math.random() * 6.283; // she is seen from the side, her calf looks this way
      settle(h, p.x, p.z, yaw);
      const kx = fresh ? p.x + Math.sin(yaw) * 1.28 * h.s : p.x + Math.cos(yaw) * s * 1.1,
        kz = fresh ? p.z + Math.cos(yaw) * 1.28 * h.s : p.z - Math.sin(yaw) * s * 1.1,
        k = born(kx, kz, i, h, fresh);
      k.mother = h;
      k.name = `${h.look || 'one of the cows'}’s calf`;
      h.kid = k;
      herd.join(k);
      k.e.rig.place(kx / k.s, kz / k.s, fresh ? yaw + s * 1.5 : yaw + pick(-0.4, 0.4));
      k.k = {
        bold: i === 0 ? 1 : pick(0.1, 0.7), // the first is the curious one
        side: s,
        hunger: pick(0.1, 0.8),
        pep: pick(0.5, 1),
        tired: pick(0, 0.4),
        state: 'by',
        t: pick(1, 5),
        idle: 'look',
        idleT: 0,
        hop: pick(1, 3),
        shy: 0,
        met: 0,
        at: { x: 0, y: 0, z: 0 }, // where its nose is going
      };
      K.list.push(k);
      if (fresh) {
        birth.lawn(kx, kz, 3);
        birth.lay(k);
      }
    });
    aunts.forEach((h, i) => {
      const a = view + 1.4 + i * 1.5 + pick(0, 0.5),
        p = nav.free(c.x + Math.sin(a) * pick(8, 11), c.z + Math.cos(a) * pick(8, 11));
      settle(h, p.x, p.z, Math.random() * 6.283);
    });
    const at = nav.free(c.x + Math.sin(from) * 17, c.z + Math.cos(from) * 17);
    me.place(at.x, at.z, Math.atan2(c.x - at.x, c.z - at.z));
    gameT = pick(3, 6);
    G.view.snap?.();
    G.fire('june', { calves: K.list.length });
    // x, z = what the first picture looks at: a little behind the youngest, so that the lens is eight or nine metres from it
    const y = K.list.at(-1),
      aim = { x: c.x, z: c.z };
    for (let i = 0; i < 4; i++) {
      const a = Math.atan2(me.pos.x - aim.x, me.pos.z - aim.z) + lens;
      aim.x = X(y) - Math.sin(a) * 4.5;
      aim.z = Z(y) - Math.cos(a) * 4.5;
    }
    return (K.info = { x: aim.x, z: aim.z, calves: K.list, mothers });
  };
  // back to the rut: the calves go, the others return
  K.end = () => {
    if (!K.on) return;
    K.on = false;
    game = null;
    for (const h of K.list) {
      h.mother.kid = h.mother.with = null;
      herd.put(h, false);
      h.e.group.removeFromParent();
      G.cows.splice(G.cows.indexOf(h), 1);
    }
    K.list.length = 0;
    for (const h of away.splice(0)) herd.put(h, true);
  };

  // ---- moving
  const own = (h, v) => v / (h.s * h.pace); // metres a second of ours in the animal's own terms
  const out = { dir: 0, speed: 0, face: null, alert: 0, graze: 0, look: null };
  // running: steers for a heading, feelers out, tight turns allowed
  function run(h, a, v, dt, room = 0) {
    const k = h.k,
      r = h.e.rig;
    if ((k.feel = (k.feel || 0) - dt) < 0 || k.go == null) {
      k.feel = 0.09;
      k.go = nav.around(h, a, own(h, v) * 0.5, G.every, room);
    }
    out.dir = r.yaw + clamp(wrap(k.go - r.yaw), -0.95, 0.95);
    out.speed = own(h, v);
    out.alert = 0.4;
    out.graze = 0;
    out.look = null;
    return out;
  }
  const P = { v: 1, stop: 0.5, slack: 0.6 };
  // walking on legs that are still new: a little sway, a little hurry, a little stop
  function walk(h, x, z, v, stop, dt, calm = true) {
    P.v = own(h, v) * (1 + 0.12 * Math.sin(G.time * 2.3 + h.k.bold * 9));
    P.stop = stop;
    P.calm = calm;
    const inp = nav.walk(h, x, z, P, dt, G.every);
    if (inp.dir != null) inp.dir += 0.09 * Math.sin(G.time * 3.1 + h.k.bold * 20);
    inp.look = null;
    inp.alert = 0.2;
    inp.graze = 0;
    return inp;
  }
  const rest = (alert = 0.2, graze = 0) => {
    stand.alert = alert;
    stand.graze = graze;
    stand.look = null;
    return stand;
  };
  // jumps for the fun of it
  function hop(h, dt, every = 1.6) {
    const k = h.k,
      r = h.e.rig;
    if ((k.hop -= dt) < 0 && !r.mode && !r.air && r.v > 2.2 && r.v < 9) {
      k.hop = every * pick(0.6, 1.8);
      (Math.random() < 0.4 && r.act('buck') !== false && r.mode === 'act') || r.jump();
    }
  }
  const angle = (a, b) => Math.atan2(X(b) - X(a), Z(b) - Z(a));
  const set = (h, s, t = 0) => {
    h.k.state = s;
    h.k.t = t;
    h.k.n = 0;
    h.way = null;
    h.k.go = null;
    h.there = false;
    if (h.with) release(h);
  };
  // a car or its horn: milk and games are over for now, and it goes to its mother
  K.shaken = h => {
    if (game?.who.includes(h)) end();
    const c = h.calf ? h : h.kid;
    if (c?.k && !c.k.fresh && c.k.state === 'nurse') set(c, 'by', 3);
  };
  function release(h) {
    if (h.mother.with === h) h.mother.with = null;
    h.with = null;
    h.say.lead = null;
  }
  // the road is between them: that will not do
  const parted = (h, m) => (X(h) - G.roadX(Z(h))) * (X(m) - G.roadX(Z(m))) < 0 && Math.abs(X(m) - G.roadX(Z(m))) > 4;
  // the place beside her where it feels safe
  const beside = (h, out) => {
    const m = h.mother,
      a = m.e.rig.yaw,
      s = h.k.side;
    out.x = X(m) + Math.cos(a) * s * 1.05 - Math.sin(a) * 0.25;
    out.z = Z(m) - Math.sin(a) * s * 1.05 - Math.cos(a) * 0.25;
    return out;
  };
  const pt = { x: 0, y: 0, z: 0 },
    pt2 = { x: 0, y: 0, z: 0 };

  // ---- one calf, one moment
  K.think = (h, dt, ctx) => {
    const k = h.k,
      m = h.mother,
      r = h.e.rig,
      d = ctx.d;
    if (!k) return rest();
    k.t -= dt;
    k.hunger = Math.min(1, k.hunger + dt / 110);
    k.pep = Math.min(1, k.pep + dt / 40);
    k.tired = clamp(k.tired + dt / 150, 0, 1);
    k.shy = Math.max(0, k.shy - dt);
    if (h.mind.doing === 'up') h.mind.doing = 'graze';
    if (k.fresh) {
      h.mode = 'graze';
      return birth.think(h, dt, k, m, r, d);
    }
    // it bounces, it does not clear fences: less of a push than a grown animal gives
    if (r.air && !k.up) r.jumpV *= pick(0.62, 0.78);
    k.up = r.air;
    h.mode = 'graze';
    // hooves coming fast: home, or down into the grass if home is far
    if (!pl.dead && ((me.v > 4.4 && d < 9) || (me.mode === 'attack' && d < 6)) && k.state !== 'flat' && k.state !== 'bolt') {
      if (game?.who.includes(h)) end();
      const hide = dist(h, m) > 15 && Math.random() < 0.5;
      set(h, hide ? 'flat' : 'bolt', pick(4, 7));
      if (hide) k.n = 1;
      k.shy = pick(12, 20);
      mind.mew(h, 1.2);
    }
    if (k.state === 'game') return play(h, dt);
    return STATES[k.state](h, dt, k, m, r, d);
  };
  const STATES = {
    // near its mother: looks at everything, tries a blade of grass, scratches an ear with a hind hoof
    by(h, dt, k, m, r, d) {
      const p = beside(h, pt),
        gap = Math.hypot(p.x - X(h), p.z - Z(h)),
        phase = m.group?.phase;
      if (k.hunger > 0.75 && m.kid === h && gap < 14 && phase !== 'move' && phase !== 'drink' && m.e.rig.v < 0.6 && !mind.down(m))
        return set(h, 'nurse', 40), rest();
      if (k.bold > 0.9 && k.t < 0 && k.shy <= 0 && d < 34 && d > 2 && !pl.dead && me.v < 2.5 && phase !== 'move') {
        set(h, 'curious', 60);
        if (G.time - told > 60) {
          told = G.time;
          G.hud.note('One of the calves is coming to look at you. Stand still');
        }
        return rest(0.8);
      }
      if (k.tired > 0.8 && phase !== 'move' && gap < 4) return set(h, 'flat', pick(18, 34)), rest();
      if (gap > (k.near ? 2.6 : 1.1)) {
        k.near = false;
        if (!mind.act(h, null)) return rest();
        const v = m.e.rig.v * m.s;
        return walk(h, p.x, p.z, clamp(v * 1.05 + gap * 0.35, 0.5, gap > 7 ? 3.4 : 2.1), 0.5, dt);
      }
      k.near = true;
      if ((k.idleT -= dt) < 0) {
        const n = Math.random();
        k.idle = n < 0.35 ? 'nibble' : n < 0.62 ? 'look' : n < 0.78 ? 'sniff' : n < 0.88 ? 'shake' : 'scratch';
        k.idleT = k.idle === 'nibble' ? pick(3, 6) : pick(1.5, 4);
        k.side2 = pick(-1.2, 1.2);
        if (k.idle === 'shake' || k.idle === 'scratch') mind.act(h, null) && r.act(k.idle);
      }
      if (k.idle === 'nibble') return rest(0, 1);
      if (k.idle === 'sniff') {
        // its nose against her flank
        const q = m.e.rig;
        k.at.x = X(m) + Math.cos(q.yaw) * k.side * 0.26;
        k.at.y = q.pos.y * m.s + 0.95;
        k.at.z = Z(m) - Math.sin(q.yaw) * k.side * 0.26;
        if (!mind.act(h, 'nuzzle', { at: k.at })) h.say.say('reach', 0.9, k.at, SNIFF);
        return rest();
      }
      if (k.idle === 'look' && mind.act(h, null)) {
        rest(0.7);
        stand.look = r.yaw + k.side2;
      }
      return stand;
    },
    // under her flank, tail to her head: nose up at the udder, a push now and then to make the milk come
    nurse(h, dt, k, m, r) {
      if (m.with && m.with !== h) return set(h, 'by', 3), rest();
      if (k.n === 0) {
        if (k.t < 0 || mind.down(m)) return (k.hunger = 0.55), set(h, 'by', 3), rest();
        m.wait = 0.5;
        const q = slot(h, m, 0.5, pt),
          gap = Math.hypot(q.x - X(h), q.z - Z(h));
        if (gap > 5 && Math.random() < dt * 0.4) mind.mew(h);
        h.with = gap < 1.2 ? m : null;
        if (!mind.act(h, null)) return rest();
        if (gap > 0.42) return walk(h, q.x, q.z, clamp(gap * 0.7, 0.55, 2.8), 0.38, dt);
        const off = wrap(q.yaw - r.yaw);
        if (Math.abs(off) > 0.3) {
          out.dir = r.yaw + clamp(off, -0.4, 0.4);
          out.speed = 0.35;
          out.alert = out.graze = 0;
          out.look = null;
          return out;
        }
        k.n = 1;
        k.t = k.first ? 9 : pick(13, 22);
        h.with = m;
        m.with = h;
        k.suck = 0;
        h.say.lead = c => step(h, m, c);
      }
      m.wait = 0.5;
      k.suck += dt;
      k.hunger = Math.max(0, k.hunger - dt / 16);
      const q = m.e.rig,
        c = Math.cos(q.yaw),
        s = Math.sin(q.yaw),
        bump = k.suck % 4.3 < 0.4 ? 0.05 : 0;
      pt2.x = X(m) + c * k.side * UDDER.out * m.s - s * UDDER.back * m.s;
      pt2.z = Z(m) - s * k.side * UDDER.out * m.s - c * UDDER.back * m.s;
      pt2.y = q.pos.y * m.s + UDDER.up * m.s + bump;
      k.at.x = pt2.x;
      k.at.y = pt2.y;
      k.at.z = pt2.z;
      if (!mind.act(h, 'nurse', (k.drinks ??= { at: k.at, me: h, who: m }))) h.say.say('nurse', ss(0, 0.7, k.suck), k.at, UP);
      // it is she who ends it: a step away and that was that
      if (k.t < 0 || m.mode !== 'graze') {
        mind.act(h, null);
        k.hunger = 0;
        k.tired = Math.min(1, k.tired + 0.35);
        release(h);
        if (k.first) birth.fed(h, k);
        else m.off = 2.2;
        set(h, 'by', pick(3, 9));
      }
      return rest(0);
    },
    // flat in the grass, not a move
    flat(h, dt, k, m, r) {
      const far = dist(h, m);
      if (k.n === 0) {
        // a bed of its own, a few steps from her
        k.bed ||= bed(h, m);
        k.t += dt;
        if (!mind.act(h, null)) return rest();
        const inp = walk(h, k.bed.x, k.bed.z, 0.9, 0.45, dt);
        if (h.there || (k.walked = (k.walked || 0) + dt) > 12) {
          k.n = 1;
          k.bed = null;
          k.walked = 0;
          return rest(0);
        }
        return inp;
      }
      k.tired = Math.max(0, k.tired - dt / 26);
      if (k.t < 0 || far > 24 || parted(h, m) || m.group?.phase === 'move') {
        if (!mind.act(h, null)) return rest();
        k.tired = Math.min(k.tired, 0.3);
        k.pep = 1;
        return set(h, far > 6 ? 'home' : 'by', pick(2, 5)), rest();
      }
      if (r.v < 0.15 && !mind.act(h, 'lie') && !r.mode) h.say.say('flat', 1);
      return rest(0);
    },
    // frightened: straight to her
    bolt(h, dt, k, m, r, d) {
      const p = beside(h, pt),
        gap = Math.hypot(p.x - X(h), p.z - Z(h));
      if (!mind.act(h, null)) return rest(1);
      if (gap < 1.4 || k.t < 0) return set(h, gap < 3 ? 'by' : 'home', 6), rest(1);
      return run(h, Math.atan2(p.x - X(h), p.z - Z(h)), Math.min(5, 1.4 + gap), dt);
    },
    // done playing: back to her at a canter, and she smells whether it is the right one
    home(h, dt, k, m, r) {
      const p = beside(h, pt),
        gap = Math.hypot(p.x - X(h), p.z - Z(h));
      if (!mind.act(h, null)) return rest();
      if (gap < 1.2) {
        m.greet = 3;
        return set(h, 'by', pick(4, 12)), rest();
      }
      if (gap > 6) {
        hop(h, dt, 2.2);
        return run(h, Math.atan2(p.x - X(h), p.z - Z(h)), clamp(gap * 0.5, 2, 3.8), dt);
      }
      return walk(h, p.x, p.z, 0.7 + gap * 0.25, 0.6, dt);
    },
    // who is that? A few steps, a stop, a stretched neck, a few steps more
    curious(h, dt, k, m, r, d) {
      if (pl.dead || dist(h, m) > 45 || parted(h, m) || k.t < -20) return call(h), rest();
      if (!mind.act(h, null)) return rest();
      if (me.v > 2.2 && d < 7) {
        set(h, 'bolt', 3);
        k.shy = pick(5, 9);
        return rest(1);
      }
      const s = Math.sin(me.yaw),
        c = Math.cos(me.yaw),
        x = X(pl) + s * 1.62 + c * k.side * 0.45,
        z = Z(pl) + c * 1.62 - s * k.side * 0.45,
        gap = Math.hypot(x - X(h), z - Z(h));
      if (k.n === 0) {
        // the pause
        if ((k.idleT -= dt) < 0) {
          k.n = 1;
          k.far = Math.max(gap - pick(2.2, 4.2), 0);
        }
        h.say.say('curious', 1);
        return Object.assign(mind.regard(h, X(pl), Z(pl), 0.9), { alert: 0.9, graze: 0, look: angle(h, pl) });
      }
      if (gap < 0.5) {
        set(h, 'meet', pick(5, 7.5));
        if (!k.met++) G.fire('calfmeet', { who: h });
        return rest();
      }
      if (gap < k.far) {
        k.n = 0;
        k.idleT = pick(0.8, 2.4) * (gap < 6 ? 1.3 : 1);
        return rest(0.9);
      }
      return walk(h, x, z, clamp(0.55 + gap * 0.09, 0.55, 1.5), 0.45, dt);
    },
    // nose to nose
    meet(h, dt, k, m, r, d) {
      if (me.v > 1.6 || d > 3.6 || pl.dead) {
        set(h, me.v > 3 ? 'bolt' : 'tail', me.v > 3 ? 3 : pick(40, 60));
        return rest(1);
      }
      const n = pl.say.nose(pt2);
      k.sniff = (k.sniff || 0) + dt;
      n.y -= 0.05 + 0.03 * Math.sin(k.sniff * 5);
      h.say.say('reach', 1, n, NUZZLE);
      K.greeted = h; // he lowers his head to it, unless the player moves him
      if (k.t < 0) {
        set(h, 'tail', pick(40, 65));
        if (k.met === 1) G.hud.note('The calf goes where you go');
      }
      return Object.assign(mind.regard(h, X(pl) + Math.sin(me.yaw) * 1.1, Z(pl) + Math.cos(me.yaw) * 1.1, 0.5), { alert: 0.5, graze: 0, look: null });
    },
    // where he goes it goes, what he does it does
    tail(h, dt, k, m, r, d) {
      if (pl.dead || k.t < 0 || dist(h, m) > 48 || k.hunger > 0.97) return call(h), rest();
      if (me.v > 5.5 && d < 5) {
        set(h, 'bolt', 3);
        k.shy = 6;
        return rest(1);
      }
      const back = 1.75,
        x = X(pl) - Math.sin(me.yaw) * back + Math.cos(me.yaw) * k.side * 0.7,
        z = Z(pl) - Math.cos(me.yaw) * back - Math.sin(me.yaw) * k.side * 0.7,
        gap = Math.hypot(x - X(h), z - Z(h));
      if (gap > (k.near ? 1.7 : 0.8)) {
        k.near = false;
        if (!mind.act(h, null)) return rest();
        if (gap > 5) {
          hop(h, dt, 1.8);
          return run(h, Math.atan2(x - X(h), z - Z(h)), clamp(me.v + gap * 0.4, 2, 6), dt);
        }
        return walk(h, x, z, clamp(me.v + gap * 0.5, 0.5, 3.4), 0.6, dt);
      }
      k.near = true;
      if (me.mode === 'bugle' && me.t > 1.2 && !k.sang) {
        k.sang = true; // it tries that too
        k.idleT = 0;
        mind.mew(h, 1.5);
      } else if (!me.mode) k.sang = false;
      const eats = me.graze > 0.4 || (me.mode === 'act' && /graze|drink/.test(me.acts.name));
      if (eats) return rest(0, 1);
      if (!mind.act(h, null)) return rest();
      rest(0.7);
      stand.look = angle(h, pl);
      return stand;
    },
  };
  function bed(h, m) {
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 12; i++) {
      const a = Math.random() * 6.283,
        d = pick(3, 6),
        x = X(m) + Math.sin(a) * d,
        z = Z(m) + Math.cos(a) * d;
      if (!mind.good(x, z)) continue;
      let q = -Math.hypot(x - X(h), z - Z(h)) * 0.2;
      for (const o of G.every) if (o !== h) q -= Math.max(0, 3 - Math.hypot(X(o) - x, Z(o) - z)) * 2;
      if (q > bq) {
        bq = q;
        best = { x, z };
      }
    }
    return best || { x: X(h), z: Z(h) };
  }
  const SNIFF = { head: -20 },
    UP = { head: 2 },
    NUZZLE = { head: -12 };
  // she calls, it goes
  function call(h) {
    mind.mew(h.mother);
    h.mother.greet = 2;
    set(h, 'home', 0);
    h.k.shy = pick(24, 40);
  }
  // where it stands to drink: beside her flank, facing backwards and a little inwards. w = how far it still stands off
  const UDDER = { back: 0.2, out: 0.12, up: 0.5 }, // where the muzzle goes, metres from her heart: in front of the thigh, from below
    LEAN = 0.9;
  function slot(h, m, w, p) {
    const q = m.e.rig,
      s = h.k.side,
      c = Math.cos(q.yaw),
      k = Math.sin(q.yaw),
      L = 1.35 * h.s + w,
      x = s * UDDER.out * m.s + s * Math.sin(LEAN) * L,
      z = -UDDER.back * m.s + Math.cos(LEAN) * L;
    p.x = X(m) + c * x + k * z;
    p.z = Z(m) - k * x + c * z;
    p.yaw = q.yaw + Math.PI + s * LEAN;
    return p;
  }
  // the last half metre: straight in along that line
  function step(h, m, c) {
    const p = slot(h, m, 0, pt),
      ex = p.x - X(h),
      ez = p.z - Z(h),
      f = ex * Math.sin(p.yaw) + ez * Math.cos(p.yaw),
      l = ex * Math.cos(p.yaw) - ez * Math.sin(p.yaw);
    c.dir = p.yaw + clamp(l * 0.8, -0.2, 0.2);
    c.face = null;
    c.want = Math.abs(f) < 0.03 ? 0 : clamp(f * 2.4, -0.4, 0.7);
  }

  // ---- games
  const BROW = 1.32; // from the middle of the body to the forehead when the head is down
  function start() {
    const can = K.list.filter(h => !h.dead && h.k.state === 'by' && h.k.pep > 0.45 && !h.k.frail && h.k.shy <= 0 && h.k.hunger < 0.9 && dist(h, h.mother) < 9);
    if (!can.length) return;
    const a = can[(Math.random() * can.length) | 0],
      near = can.filter(o => o !== a && dist(o, a) < 18).sort((p, q) => dist(p, a) - dist(q, a)),
      n = Math.random(),
      kind = !near.length ? 'solo' : near.length > 1 && n < 0.4 ? 'race' : n < 0.72 ? 'tag' : 'butt',
      who = kind === 'solo' ? [a] : kind === 'race' ? [a, ...near.slice(0, 4)] : [a, near[0]];
    if (kind === 'solo' && a.k.pep < 0.8) return;
    let cx = 0,
      cz = 0;
    for (const h of K.list) {
      cx += X(h.mother) / K.list.length;
      cz += Z(h.mother) / K.list.length;
    }
    game = {
      kind,
      who,
      t: kind === 'race' ? pick(11, 16) : kind === 'solo' ? pick(5, 8) : pick(14, 22),
      it: 0,
      cx,
      cz,
      a: 0,
      turn: Math.random() < 0.5 ? 1 : -1,
      sw: 0,
      step: 0,
      all: 0,
    };
    game.a = Math.atan2(X(a) - cx, Z(a) - cz);
    for (const h of who) set(h, 'game');
    mind.mew(a, 0.8);
  }
  function end() {
    if (!game) return;
    for (const h of game.who) {
      if (h.k.state !== 'game') continue;
      release(h);
      h.k.pep *= 0.25;
      h.k.tired = Math.min(1, h.k.tired + 0.18);
      set(h, 'home');
    }
    game = null;
    gameT = pick(5, 13);
  }
  K.game = () => game;
  // keeps a runner in the meadow, away from trees and the player's hooves
  function home(h, a, R = 13) {
    let x = Math.sin(a),
      z = Math.cos(a);
    const ox = X(h) - game.cx,
      oz = Z(h) - game.cz,
      o = Math.hypot(ox, oz);
    if (o > R * 0.6) {
      const k = ((o - R * 0.6) / (R * 0.4)) * 1.1;
      x -= (ox / o) * k;
      z -= (oz / o) * k;
    }
    return Math.atan2(x, z);
  }
  function play(h, dt) {
    const g = game,
      k = h.k,
      r = h.e.rig;
    if (!g) return set(h, 'home'), rest();
    if (!mind.act(h, null) && r.mode === 'act') return rest();
    const i = g.who.indexOf(h),
      o = g.who[1 - i];
    if (g.kind === 'solo' || g.kind === 'race') {
      // round the mothers in a wide loop, the first one leads, the others try to pass
      if (i === 0) {
        const R = g.kind === 'race' ? 9.5 : 6.5,
          a = Math.atan2(X(h) - g.cx, Z(h) - g.cz) + g.turn * (5.2 / R),
          x = g.cx + Math.sin(a) * R,
          z = g.cz + Math.cos(a) * R;
        hop(h, dt, 1.7);
        return run(h, Math.atan2(x - X(h), z - Z(h)), 4.1 + 0.7 * Math.sin(G.time * 0.9), dt);
      }
      const L = g.who[0].e.rig,
        s = i % 2 ? 1 : -1,
        b = 0.9 + i * 0.75,
        x = X(g.who[0]) - Math.sin(L.yaw) * b + Math.cos(L.yaw) * s * 0.75,
        z = Z(g.who[0]) - Math.cos(L.yaw) * b - Math.sin(L.yaw) * s * 0.75,
        far = Math.hypot(x - X(h), z - Z(h));
      hop(h, dt, 2.1);
      return run(h, far < 1.2 ? L.yaw : Math.atan2(x - X(h), z - Z(h)), clamp(3.3 + far * 0.45, 2.6, 5.4), dt);
    }
    if (g.kind === 'tag') {
      const it = g.who[g.it],
        d = dist(h, o);
      if (h === it) {
        if (d < 1.05 && g.sw <= 0) {
          // got you: now you
          g.it = 1 - g.it;
          g.sw = 1.3;
          g.dodge = 0;
          if (r.v > 2 && !r.mode) r.jump();
          return run(h, r.yaw + 1.2 * g.turn, 4.6, dt);
        }
        if (g.sw > 0) return run(h, angle(h, o), 1.4, dt);
        return run(h, Math.atan2(X(o) + Math.sin(o.e.rig.yaw) * 0.6 - X(h), Z(o) + Math.cos(o.e.rig.yaw) * 0.6 - Z(h)), 4.7, dt, -0.5);
      }
      if (h !== it && (g.dodge = (g.dodge ?? 0) - dt) < 0) {
        g.dodge = pick(0.7, 1.7);
        g.turn = -g.turn;
      }
      hop(h, dt, 2.4);
      return run(h, home(h, angle(o, h) + g.turn * (d < 3 ? 0.9 : 0.45)), d < 5 ? 4.4 : 2.6, dt);
    }
    // foreheads together, pushing, then one of them has had enough and runs
    const to = angle(h, o),
      d = dist(h, o),
      reach = BROW * (h.s + o.s);
    if (g.step === 0) {
      if (d > reach + 0.5) return walk(h, X(o) - Math.sin(to) * reach, Z(o) - Math.cos(to) * reach, 1.2, 0.3, dt, false);
      g.step = 1;
      g.push = 0;
      g.t = pick(7, 12);
      g.x = (X(h) + X(o)) / 2;
      g.z = (Z(h) + Z(o)) / 2;
      h.with = o;
      o.with = h;
      for (const q of g.who) q.say.lead = c => shove(q, c);
    }
    h.say.say('butt', 1);
    return rest(0.3);
  }
  // both keep their foreheads on a point between them, and that point wanders to whoever is weaker just now
  function shove(h, c) {
    const g = game;
    if (!g || g.step !== 1) return void (h.say.lead = null);
    const o = g.who[1 - g.who.indexOf(h)],
      a = angle(h, o),
      s = h === g.who[0] ? 1 : -1,
      w = Math.sin(g.all * 1.3) * 0.3 * s,
      reach = BROW * h.s,
      f = (g.x - X(h)) * Math.sin(a) + (g.z - Z(h)) * Math.cos(a) - reach + w;
    c.dir = a + 0.16 * Math.sin(g.all * 0.9) * s;
    c.face = null;
    c.want = Math.abs(f) < 0.03 ? 0 : clamp(f * 3, -0.9, 1.1);
  }

  // ---- the mothers
  K.mother = (h, dt) => {
    const k = h.kid,
      r = h.e.rig;
    if (!k || k.away || h.mode !== 'graze') return null;
    h.wait = (h.wait || 0) - dt;
    h.greet = (h.greet || 0) - dt;
    h.off = (h.off || 0) - dt;
    if (k.k.fresh) return birth.mother(h, k, dt);
    const d = dist(h, k);
    if (h.wait > 0) {
      // stands still for it, now and then her nose goes round to smell it
      if (!mind.act(h, null)) return rest(0);
      rest(0);
      if (h.with === k) {
        if ((h.turn = (h.turn ?? 1) - dt) < -4) h.turn = pick(3, 6);
        if (h.turn < 0) {
          part(k, 'hips');
          pt2.x = V.x;
          pt2.y = V.y + 0.05;
          pt2.z = V.z;
          h.say.say('reach', 0.95, pt2, SMELL);
        } else h.say.say('content', 1);
      }
      return stand;
    }
    if (h.off > 0) {
      // enough milk: she walks out of it
      if (!mind.act(h, null)) return rest(0);
      out.dir = r.yaw - (k.k.side || 1) * 0.12;
      out.speed = 0.7;
      out.alert = out.graze = 0;
      out.look = null;
      return out;
    }
    if (mind.down(h)) return null;
    if (h.greet > 0 && d < 2.2) {
      if (!mind.act(h, null)) return rest(0);
      part(k, 'head');
      pt2.x = V.x;
      pt2.y = V.y + 0.1;
      pt2.z = V.z;
      if (Math.abs(wrap(angle(h, k) - r.yaw)) < 1.9) h.say.say('reach', 0.9, pt2, SMELL);
      return rest(0.3);
    }
    if (d > 19 && k.k.state !== 'curious' && k.k.state !== 'tail' && k.k.state !== 'meet' && h.group?.phase !== 'move') {
      if ((h.callT = (h.callT || 0) - dt) < 0) {
        h.callT = pick(5, 9);
        mind.mew(h);
        if (k.k.state === 'game') end();
      }
      if (!mind.act(h, null)) return rest(0);
      return Object.assign(mind.regard(h, X(k), Z(k), 1.2), { alert: 0.9, graze: 0, look: null });
    }
    return null;
  };
  const SMELL = { head: -34 },
    V = { x: 0, y: 0, z: 0 };
  // where a joint of it is, in the world
  function part(h, n) {
    const r = h.e.rig,
      p = r.P[r.ix[n]];
    V.x = p.x * h.s;
    V.y = p.y * h.s;
    V.z = p.z * h.s;
  }

  // they are low enough to run between a grown one's legs. Nobody wants to see that: legs count as a wall for them
  function apart(h, dt) {
    const r = h.e.rig,
      sy = Math.sin(r.yaw) * h.s * 0.5,
      cy = Math.cos(r.yaw) * h.s * 0.5;
    if (r.air) return;
    for (const o of G.every) {
      if (o === h || o === h.with || o.dead) continue;
      const q = o.e.rig,
        x = X(h) - X(o),
        z = Z(h) - Z(o);
      if (x * x + z * z > 5) continue;
      const s = Math.sin(q.yaw),
        c = Math.cos(q.yaw),
        L = 0.78 * o.s,
        wide = (o.bull ? 0.33 : 0.29) * o.s;
      for (const e of ALONG) {
        // four places along its own body, the last one its head, against the other's spine
        const px = x + sy * e,
          pz = z + cy * e,
          u = clamp(px * s + pz * c, -L, L),
          dx = px - s * u,
          dz = pz - c * u,
          d = Math.hypot(dx, dz) || 0.01,
          R = wide + (e > 1.2 ? 0.13 : 0.21) * h.s;
        if (d < R) {
          // gently at first, but never more than a hand deep
          const k = Math.max((R - d) * Math.min(1, dt * 9), R - d - 0.05) / d;
          r.shift((dx * k) / h.s, (dz * k) / h.s);
        }
      }
    }
  }
  const ALONG = [-1, 0, 1, 1.9];

  // whose it is, once for each of them, when he is near enough to tell the mothers apart
  let nameT = 0;
  function tell(dt) {
    if ((nameT -= dt) > 0 || G.view.busy) return;
    nameT = 0.5;
    for (const h of K.list)
      if (!h.told && !h.k.fresh && dist(h, pl) < 8 && !h.dead) {
        h.told = true;
        nameT = 9;
        if (!h.k.frail) G.hud.note(h.name[0].toUpperCase() + h.name.slice(1));
        return;
      }
  }

  const birth = makeBirth(G, K, { rest, walk, set, part, V, lick: makePair(G).lick });

  K.update = dt => {
    tell(dt);
    for (const h of K.list) {
      if (h.dead || !h.k.frail) continue;
      birth.update(h, dt);
      // nobody moves on while there is a newborn
      const g = h.mother.group;
      if (g) {
        for (const o of g.m) o.mind.thirst = Math.min(o.mind.thirst, 0.2);
        if (g.phase === 'move') g.phase = 'feed';
        g.t = Math.max(g.t, 25);
      }
    }
    for (const h of K.list) if (!h.dead) apart(h, dt);
    if (game) {
      game.t -= dt;
      game.all += dt;
      game.sw -= dt;
      if (game.kind === 'butt' && game.step === 1 && game.t < 0) {
        // the loser bolts and the winner goes after it
        for (const h of game.who) release(h);
        Object.assign(game, { kind: 'tag', t: pick(5, 9), it: Math.random() < 0.5 ? 0 : 1, sw: 0.5 });
      } else if (game.t < 0 || pl.dead) end();
    } else if ((gameT -= dt) < 0) {
      gameT = pick(3, 7);
      start();
    }
    // he bends down to the one that came to him
    const h = K.greeted;
    K.greeted = null;
    if (h && me.v < 0.3 && !me.mode && !(me.graze > 0.3)) {
      part(h, 'head');
      pt2.x = V.x;
      pt2.y = V.y + 0.12;
      pt2.z = V.z;
      pl.say.say('reach', 0.85, pt2, BEND);
    }
  };
  const BEND = { head: -52 };
  return K;
}
