// How a rival fights: who he is, how a duel goes from the first bugle to the chase, what he shows before he strikes, and what he learns.
// He sees what the player does only after a moment, like anybody, and every blow of his can be read before it comes.
import { clamp, wrap } from './elk-math.js';
import { dist, fwd } from './herd.js';

// space = metres he likes between them, wait = seconds he takes to make up his mind, tell = how long he shows a blow before it comes,
// evade / meet = how often he slips a blow or meets it head on, guard = how often his head is down in time, poise = how much it takes to shake him, lock = weight in a contest,
// grit = part of his health at which he has had enough, back = chance that he comes back once
export const KINDS = {
  young: {
    name: 'Young bull',
    hp: 72,
    scale: 0.86,
    power: 0.72,
    tough: 0.9,
    poise: 0.85,
    lock: 0.82,
    breath: 1.1,
    space: 5.2,
    wait: 1.1,
    tell: 1.15,
    evade: 0.12,
    meet: 0.12,
    react: 0.36,
    grit: 0.34,
    back: 0.2,
    guard: 0.5,
    parade: 0.15,
    cost: 1.15,
    at: [{}, { hurt: 1.4, tough: 1.1 }, { hurt: 1.75, tough: 1.1, feint: 0.35 }],
    plans: [
      [3, ['charge']],
      [3, ['hook']],
      [1, ['feint', 'charge']],
      [1.4, ['hook', 'hook']],
    ],
    late: [
      [3, ['charge']],
      [2, ['hook', 'jab']],
    ],
  },
  prime: {
    name: 'Rival bull',
    hp: 100,
    scale: 0.94,
    power: 1.12,
    tough: 1,
    poise: 1,
    lock: 0.97,
    breath: 1.25,
    space: 5.6,
    wait: 1.0,
    tell: 1,
    evade: 0.3,
    meet: 0.28,
    react: 0.3,
    grit: 0.24,
    back: 0.35,
    guard: 0.8,
    parade: 0.75,
    cost: 1,
    plans: [
      [3, ['charge']],
      [2, ['hook']],
      [2, ['jab', 'hook']],
      [1.5, ['feint', 'hook']],
      [1, ['gore']],
    ],
    late: [
      [2, ['feint', 'charge']],
      [3, ['jab', 'hook']],
      [2, ['gore']],
      [1, ['charge', 'hook']],
    ],
  },
  heavy: {
    name: 'Old heavyweight',
    hp: 118,
    scale: 1,
    power: 1.1,
    tough: 1.15,
    poise: 1.35,
    lock: 1.14,
    breath: 1.5,
    space: 4.8,
    wait: 1.9,
    tell: 1.12,
    evade: 0.14,
    meet: 0.42,
    react: 0.34,
    grit: 0.2,
    back: 0.1,
    guard: 0.92,
    parade: 1,
    cost: 1.1,
    plans: [
      [3, ['charge']],
      [3, ['gore']],
      [2, ['hook', 'jab']],
      [1, ['jab', 'gore']],
    ],
    late: [
      [3, ['gore']],
      [2, ['hook', 'gore']],
      [2, ['charge']],
    ],
  },
  dirty: {
    name: 'Scarface',
    hp: 96,
    scale: 0.92,
    power: 1.02,
    tough: 1,
    poise: 0.95,
    lock: 0.94,
    breath: 1.15,
    dirty: true,
    space: 5.4,
    wait: 1.0,
    tell: 0.88,
    evade: 0.42,
    meet: 0.16,
    react: 0.26,
    grit: 0.2,
    back: 0.8,
    guard: 0.75,
    parade: 0.4,
    cost: 0.9,
    at: [{ tough: 0.9 }, { hurt: 1.4, tough: 0.82 }, { hurt: 1.6, tough: 0.49 }],
    plans: [
      [2, ['feint', 'hook']],
      [3, ['jab', 'hook']],
      [2, ['feint', 'charge']],
      [1.5, ['hook']],
      [1, ['charge']],
    ],
    late: [
      [3, ['feint', 'gore']],
      [3, ['jab', 'jab', 'hook']],
      [2, ['feint', 'feint', 'charge']],
    ],
  },
  lord: {
    name: 'The herd bull',
    hp: 115,
    scale: 0.98,
    power: 1.08,
    tough: 1.12,
    poise: 1.2,
    lock: 1.08,
    breath: 1.3,
    space: 5.4,
    wait: 1.15,
    tell: 0.94,
    evade: 0.4,
    meet: 0.4,
    react: 0.27,
    grit: 0.18,
    back: 0.5,
    guard: 0.92,
    parade: 1,
    cost: 0.9,
    at: [
      { hurt: 0.6, tough: 0.7 },
      { hurt: 1.2, tough: 0.68 },
      { hurt: 1.4, tough: 0.57 },
    ],
    plans: [
      [3, ['charge']],
      [2, ['jab', 'hook']],
      [2, ['gore']],
      [2, ['feint', 'charge']],
      [1, ['hook']],
    ],
    late: [
      [2, ['hook', 'hook', 'gore']],
      [3, ['feint', 'hook']],
      [2, ['charge', 'hook']],
      [2, ['feint', 'gore']],
    ],
  },
};
// Easy, normal, hard: how much time there is to answer, how much he wants it, what his blows cost and how much he takes. feint = how often a blow is only shown
// first, punish = how often he comes at once when you have missed. A kind may have its own numbers in at[level]
export const LEVELS = [
  { parry: 0.26, tell: 1.3, wait: 1.35, wits: 0.6, beat: 0.36, push: 0.8, hurt: 0.75, tough: 1, open: 1.25, punish: 0.45, guard: 0.7, feint: 0 },
  { parry: 0.18, tell: 1, wait: 1, wits: 1, beat: 0.27, push: 1, hurt: 1, tough: 1, open: 1, punish: 0.75, guard: 1, feint: 0 },
  { parry: 0.13, tell: 0.82, wait: 0.72, wits: 1.25, beat: 0.2, push: 1.18, hurt: 1.12, tough: 1, open: 0.85, punish: 1.5, guard: 1.05, feint: 0.25 },
];
for (const K of Object.values(KINDS)) K.grade = LEVELS.map((L, i) => ({ ...L, ...K.at?.[i] }));
export const grade = (kind, n) => (KINDS[kind]?.grade ?? LEVELS)[clamp(n ?? 1, 0, 2)];
const LEAST = 0.27; // however quick he is: this long everything he does can be seen before it comes
const TELL = { charge: 0.95, hook: 0.58, gore: 0.7, jab: 0.36, barge: 0.42, feint: 0.4 }; // seconds he shows it
const REACH = { hook: 1.15, gore: 1.05, jab: 0.95 }; // metres his antlers may still be away from you
export const X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
const pick = (a, b) => a + Math.random() * (b - a);

export function makeRivalMind(G, { gap, lower, spend, level, kindOf, BLOWS, busy, note }) {
  const { pl, snd, herd } = G,
    { side, loud, flee } = herd,
    me = pl.e.rig,
    out = { dir: null, speed: 0, face: null, hold: false, alert: 1 },
    go = (dir, speed, face = null) => {
      out.dir = dir;
      out.speed = speed;
      out.face = face;
      return out;
    };

  // makes a bull somebody: his kind decides his size of heart, not his body
  function become(h, kind, name) {
    const K = KINDS[kind] ? kind : 'prime';
    if (h.kind !== K) {
      h.kind = K;
      const k = h.hp / h.max;
      h.max = KINDS[K].hp;
      h.hp = h.max * k;
    }
    h.name = name || h.name || KINDS[K].name;
    h.stam ??= 1;
    return h;
  }
  function duel(h) {
    if (!h.kind) become(h, h.s > 0.96 ? 'heavy' : h.s < 0.88 ? 'young' : 'prime');
    return (h.duel ??= {
      phase: 'come',
      t: 0,
      wait: 0.6,
      side: Math.random() < 0.5 ? 1 : -1,
      plan: [],
      seen: [],
      alarm: null,
      late: false,
      walked: false,
      sang: false,
      out: 0,
      landed: 0,
      missed: 0,
    });
  }
  const phase = (D, p, wait = 0) => {
    D.phase = p;
    D.t = 0;
    D.wait = wait;
  };
  function enter(h) {
    const D = duel(h);
    if (h.mode === 'fight') return D;
    h.mode = 'fight';
    h.fought = 0;
    h.reply = 0;
    h.e.rig.bracing = false;
    phase(D, dist(h, pl) > 13 && !D.sang ? 'call' : 'come');
    D.plan.length = 0;
    // the others stop and look
    for (const o of G.all) if (o !== h && !o.dead && o.mode !== 'fight' && o.mode !== 'flee' && dist(o, h) < 34) o.watching = h;
    return D;
  }
  function leave(h, how = 'watch') {
    const r = h.e.rig;
    r.tell = null;
    r.bracing = false;
    r.strutting = 0;
    r.winded = 0;
    h.stagger = 0;
    h.anger = 0;
    if (h.duel) h.duel.plan.length = 0;
    h.sore = Math.max(h.sore || 0, 15);
    for (const o of G.all) if (o.watching === h) o.watching = null;
    if (how === 'flee') flee(h, 9);
    else {
      h.mode = 'watch';
      h.t = 5;
    }
  }
  const gone = h => {
    for (const o of G.all) if (o.watching === h) o.watching = null;
  };

  // ---- a rival loses patience when you crowd him, and comes for you when you bugle at him. c = { d, toMe, off, since }
  function mood(h, dt, { d, since }) {
    const r = h.e.rig;
    if (h.spite || h.locked || h.knot) return;
    if (h.watching) {
      const o = h.watching;
      if (o.mode !== 'fight' || o.dead) h.watching = null;
      else if (h.mode === 'watch' || h.mode === 'graze') r.lookAt = Math.atan2(X(o) - X(h), Z(o) - Z(h));
    }
    if (h.bull && h.mode !== 'fight' && h.mode !== 'flee' && !h.sore && !pl.dead && G.playing) {
      h.anger = clamp((h.anger || 0) + dt * (d < 9 ? 0.3 : d < 14 ? 0.1 : -0.1), 0, 1);
      if (since < 25 && since > 6.2 && d < 75 && h.reply <= 0 && r.mode !== 'bugle' && h.told !== G.time - since) {
        h.told = G.time - since;
        h.anger = 1;
      }
      if (h.anger >= 1 && !G.all.some(o => o !== h && o.mode === 'fight' && o.bull)) {
        enter(h);
        if (!h.sat) note((h.name || 'A rival bull') + ' is coming for you');
      }
    }
    // he got away with his skin, thought about it, and is back
    if (
      h.duel?.again > 0 &&
      h.mode !== 'fight' &&
      !pl.dead &&
      (h.duel.again -= dt) <= 0 &&
      d < 70 &&
      !G.all.some(o => o !== h && o.mode === 'fight' && o.bull)
    ) {
      h.sore = 0;
      h.duel.again = 0;
      h.duel.back = true;
      h.hp = Math.max(h.hp, h.max * 0.45);
      enter(h);
      note((h.name || 'The rival') + ' is back');
    }
    if (h.mode === 'fight' && (pl.dead || d > 60 || (h.fought = (h.fought || 0) + dt) > 150)) leave(h);
  }

  // ---- what he sees of the player, a moment later
  function sees(h, what) {
    if (!h.bull || h.dead || h.mode !== 'fight') return;
    const D = duel(h);
    D.seen.push(G.time);
    while (D.seen.length && G.time - D.seen[0] > 7) D.seen.shift();
    if (!D.alarm) D.alarm = { what, at: G.time + kindOf(h).react * (0.85 + 0.4 * Math.random()) };
  }
  function alarmed(h, D, K, d) {
    const A = D.alarm,
      r = h.e.rig,
      L = level(h);
    if (!A || G.time < A.at) return false;
    // a charge from far off gives him time: he waits for it
    if (A.what === 'charge' && me.mode === 'attack' && me.charge && gap(pl, h) > 1.5 + me.v * 0.32) return false;
    D.alarm = null;
    if (h.stagger > 0 || r.down || r.mode === 'attack' || r.mode === 'dodge' || (r.mode === 'hurt' && r.t < 0.35) || (h.stam ?? 1) < 0.14) return false;
    if (gap(pl, h) > (A.what === 'charge' ? 4 : 1.7) || me.mode !== 'attack') return false;
    // whoever does the same thing again and again gets the same answer
    const known = clamp((D.seen.length - 2) * 0.16, 0, 0.6),
      x = Math.random(),
      meet = K.meet * L.wits * (A.what === 'charge' ? 1.3 : 0.7),
      slip = (K.evade * (D.late ? 1.25 : 1) + known) * L.wits;
    if (x < Math.min(0.92, slip)) {
      r.tell = null;
      const back = A.what !== 'charge' && Math.random() < 0.65;
      if (!r.dodge(back ? { back: true } : { side: Math.random() < 0.5 ? 1 : -1 })) return false;
      spend(h, 0.08);
      D.plan = Math.random() < L.punish ? [d < 5 && !back ? 'hook' : Math.random() < 0.6 ? 'hook' : 'charge'] : [];
      D.quick = true;
      phase(D, 'back', 0.42);
      return true;
    }
    if (x < slip + meet && Math.abs(wrap(Math.atan2(me.pos.x - X(h), me.pos.z - Z(h)) - r.yaw)) < 0.5) {
      // head down and into it, now and then in just the right moment
      if (Math.random() < 0.18 * L.wits) h.press = G.time + clamp(gap(pl, h) / Math.max(3, me.v), 0, 0.4) - 0.02;
      if (r.attack({ kind: 'jab', go: 1.2 })) {
        spend(h, BLOWS.jab.cost);
        phase(D, 'go');
        D.now = 'jab';
        return true;
      }
    }
    if (x < slip + meet + 0.22) {
      r.bracing = true;
      D.braced = 0.7;
    }
    return false;
  }

  // ---- what a fighting bull wants to do this moment
  function fight(h, dt, { d, toMe, off }) {
    const r = h.e.rig,
      D = duel(h),
      K = kindOf(h),
      L = level(h);
    r.lookAt = null;
    r.strutting = 0;
    r.tti = null;
    D.t += dt;
    D.wait -= dt;
    D.guard = clamp((D.guard || 0) + (me.bracing ? dt : -dt), 0, 5);
    if (h.knot) {
      D.phase = 'lock';
      r.tell = null;
      r.bracing = false;
      const o = h.knot.a === h ? h.knot.b : h.knot.a;
      return go(h.knot.state === 'locked' ? h.knot.line(h) : Math.atan2(X(o) - X(h), Z(o) - Z(h)), 0);
    }
    if (D.phase === 'lock') phase(D, 'back', 0.7);
    if (pl.dead) return go(null, 0);
    if (!D.late && h.hp < h.max * 0.5) {
      D.late = true; // from here on he fights differently
      D.plan.length = 0;
    }
    // hurt, thrown or empty: he can only stand there
    if (r.mode === 'hurt') {
      r.tell = null;
      r.bracing = false;
      if (D.phase !== 'back') phase(D, 'back', pick(0.3, 0.8));
      return go(toMe, 0);
    }
    r.winded = h.stagger > 0 || D.phase === 'blown' ? 1 : 0;
    if (h.stagger > 0) {
      r.tell = null;
      r.bracing = false;
      D.plan.length = 0;
      return go(null, 0);
    }
    if (h.hp < h.max * K.grit && !D.stand) return quit(h, D, K);
    if ((D.braced = (D.braced || 0) - dt) <= 0) r.bracing = false;
    if (alarmed(h, D, K, d)) return go(toMe, 0, toMe);
    if (r.mode === 'dodge') return go(toMe, 0, toMe);

    if (r.mode === 'attack') return strike(h, D, K, L, d, toMe);
    // shoulder to shoulder there is no room for antlers
    const flat = Math.abs(wrap(toMe - r.yaw));
    if (d < 2.1 && flat > 0.85 && flat < 2.2 && !r.mode && D.phase !== 'tell' && D.phase !== 'go' && h.stam > 0.25 && G.time > (D.leant ?? 0)) {
      D.leant = G.time + pick(3, 6);
      D.plan = ['barge'];
      return begin(h, D, K, L);
    }
    if (D.phase === 'go') {
      // the blow is over: the next one of the series, or out of there
      if (!D.hit) D.missed++;
      if (D.plan.length && h.stam > 0.15 && gap(h, pl) < 3) {
        D.quick = true;
        phase(D, 'pick');
      } else phase(D, 'back', pick(0.5, 1.1));
    }
    if ((h.stam ?? 1) < 0.13 && D.phase !== 'tell') phase(D, 'blown');

    switch (D.phase) {
      case 'call':
        // first he says who he is
        if (!D.sang && off < 0.7 && !r.mode) {
          D.sang = true;
          r.bugle();
          G.fire('challenge', { who: h });
        }
        if ((D.sang && r.mode !== 'bugle') || D.t > 7 || d < 8) phase(D, 'come');
        return go(toMe, 0);
      case 'come':
        if (d < 10 && !D.walked && Math.random() < K.parade && h.hp > h.max * 0.85 && me.mode !== 'attack') {
          D.walked = true;
          phase(D, 'walk', pick(3.4, 5.6));
        } else if (d < 10) {
          D.walked = true;
          phase(D, 'ring', pick(0.3, 0.9) * K.wait * L.wait);
        }
        return go(toMe, d > 22 ? 5.2 : d > 13 ? 3 : 1.6);
      case 'walk':
        return parade(h, D, d, toMe);
      case 'ring':
        return ring(h, D, K, L, d, toMe, off, dt);
      case 'pick':
        return aim(h, D, K, L, d, toMe, off);
      case 'tell':
        return show(h, D, K, L, d, toMe, dt);
      case 'blown':
        r.tell = null;
        if (h.stam > 0.42) phase(D, 'ring', 0.4);
        return go(toMe + (d < 5 ? Math.PI : 0), d < 5 ? 1 : 0, toMe);
      default: {
        // off, always with his head towards you
        r.tell = null;
        const far = d > K.space - 0.6;
        if (D.wait <= 0 && (far || D.t > 1.3 || D.plan.length)) phase(D, D.plan.length ? 'pick' : 'ring', D.plan.length ? 0 : pick(0.4, 1) * K.wait * L.wait);
        return go(far ? toMe + D.side * 1.5 : toMe + Math.PI + D.side * 0.35, far ? 0.9 : 1.7, toMe);
      }
    }
  }
  // side by side, tall and stiff, each looking the other one over
  function parade(h, D, d, toMe) {
    const r = h.e.rig;
    if (D.wait <= 0 || d < 2.9 || d > 15 || me.mode === 'attack' || me.v > 5) {
      phase(D, 'ring', pick(0.2, 0.7));
      return go(toMe, 0, toMe);
    }
    r.strutting = 1;
    // the same way the player is going; if he stands, round him
    const w = Math.abs(me.v) > 0.4 ? me.yaw : wrap(toMe + D.side * 1.45),
      wx = Math.sin(me.yaw + Math.PI / 2),
      wz = Math.cos(me.yaw + Math.PI / 2),
      s = Math.sign((X(h) - me.pos.x) * wx + (Z(h) - me.pos.z) * wz) || 1,
      ax = me.pos.x + wx * s * 4.6 + Math.sin(w) * 1.6 - X(h),
      az = me.pos.z + wz * s * 4.6 + Math.cos(w) * 1.6 - Z(h);
    if (Math.random() < 0.004) snd.snort(side(h), loud(h));
    if (Math.abs(me.v) > 0.4) return go(Math.atan2(ax, az), clamp(Math.hypot(ax, az) * 0.7, 0.5, 2.2));
    return go(w + clamp((d - 5) * 0.4, -0.7, 0.7) * -D.side, 1.15);
  }
  // keeps his distance, moves to the side, waits for his chance
  function ring(h, D, K, L, d, toMe, off, dt) {
    const r = h.e.rig,
      want = K.space * (D.late ? 0.92 : 1);
    if ((D.turn = (D.turn ?? 2) - dt) < 0) {
      D.turn = pick(1.2, 3.6);
      if (Math.random() < 0.5) D.side *= -1;
      if (Math.random() < 0.3) snd.snort(side(h), loud(h));
    }
    // you have just missed, or stand there gasping
    const helpless = (me.mode === 'attack' && !me.charge && me.t > 0.62) || me.winded > 0.4 || (me.mode === 'hurt' && me.t > 0.3);
    if (helpless && !D.greedy && d < 6 && h.stam > 0.3) {
      D.greedy = true;
      if (Math.random() < 0.55 * L.punish) {
        D.plan = [d > 4.6 ? 'charge' : 'hook'];
        D.quick = true;
        phase(D, 'pick');
        return go(toMe, 0, toMe);
      }
    } else if (!helpless) D.greedy = false;
    // turning your back on him is an invitation as well
    if (D.wait <= 0 && h.stam > 0.32) {
      let sum = 0;
      const list = D.late ? K.late : K.plans;
      for (const q of list) sum += q[0];
      let x = Math.random() * sum;
      const p = list.find(q => (x -= q[0]) <= 0) || list[0];
      D.plan = p[1].slice();
      if (L.feint && D.plan[0] !== 'feint' && D.plan[0] !== 'jab' && Math.random() < L.feint) D.plan.unshift('feint');
      // somebody who only stands there behind his antlers gets it from below
      if (D.guard > 2.5 && Math.random() < 0.6 * L.wits) D.plan = Math.random() < 0.35 ? ['feint', 'gore'] : ['gore'];
      phase(D, 'pick');
    }
    if (off > 1.0) return go(toMe, 0.3, toMe);
    const e = clamp((d - want) * 0.55, -1, 1);
    return go(toMe + D.side * (Math.PI / 2) * (1 - 0.85 * Math.abs(e)) + (e < 0 ? D.side * 1.4 * -e : 0), 0.85 + 0.75 * Math.abs(e), toMe);
  }
  // goes to where the next blow can start
  function aim(h, D, K, L, d, toMe, off) {
    const r = h.e.rig,
      what = D.plan[0],
      g = gap(h, pl);
    if (!what || D.t > 3.2) {
      phase(D, 'ring', pick(0.3, 0.8));
      return go(toMe, 0, toMe);
    }
    if (what === 'charge') {
      if (d > 5 && d < 11 && off < 0.45) return begin(h, D, K, L);
      if (d >= 11) return go(toMe, 3.4);
      return d <= 5 ? go(toMe + Math.PI + D.side * 0.3, 2, toMe) : go(toMe, 0.3, toMe);
    }
    const near = what === 'feint' ? 2.8 : (REACH[what] ?? 1) + (D.quick ? 0.5 : 0.25);
    if (g < near && off < 0.55) return begin(h, D, K, L);
    return go(toMe, off > 0.8 ? 0.4 : g > 2.5 ? 2.8 : 1.7, off > 0.8 ? toMe : null);
  }
  function begin(h, D, K, L) {
    const r = h.e.rig,
      what = D.plan.shift();
    // a feint looks like what comes most often after it
    const like = what === 'feint' ? (D.plan[0] === 'charge' ? 'charge' : 'hook') : what === 'jab' || what === 'barge' ? 'hook' : what;
    let T = TELL[what] * K.tell * L.tell * pick(0.92, 1.14);
    if (D.quick) T *= 0.72;
    T = Math.max(T, LEAST);
    D.quick = false;
    D.now = what;
    D.T = T;
    r.tell = { kind: like, side: Math.random() < 0.5 ? 1 : -1, time: 0, k: 0 };
    phase(D, 'tell');
    snd.snort(side(h), loud(h));
    G.fire('tell', { who: h, kind: like, T });
    return go(null, 0);
  }
  // everybody can see it now
  function show(h, D, K, L, d, toMe, dt) {
    const r = h.e.rig,
      T = r.tell;
    if (!T) {
      phase(D, 'back', 0.4);
      return go(toMe, 0, toMe);
    }
    T.time += dt;
    T.k = clamp(T.time / D.T, 0, 1);
    if (T.time < D.T) {
      // creeps after you while he winds up, so that a step back is not enough
      const g = gap(h, pl);
      if (D.now === 'barge') return go(null, 0);
      return go(toMe, D.now !== 'charge' && g > 0.7 ? clamp(g * 1.2, 0, 1.6) : 0, D.now !== 'charge' ? null : toMe);
    }
    const what = D.now,
      s = what === 'barge' ? Math.sign(wrap(toMe - r.yaw)) || 1 : T.side,
      g = gap(h, pl);
    r.tell = null;
    D.hit = false;
    if (what !== 'feint' && what !== 'charge' && g > (REACH[what] ?? 1) + 1.4) {
      // you are not there any more
      D.plan = Math.random() < 0.5 ? ['charge'] : [];
      phase(D, 'back', 0.3);
      return go(toMe, 0, toMe);
    }
    const S = BLOWS[what];
    if (!r.attack({ kind: what, side: s, go: S?.go ? clamp((g + 0.35) / S.go, 0.4, 2.1) : 1 })) {
      phase(D, 'back', 0.3);
      return go(toMe, 0, toMe);
    }
    if (S) spend(h, S.cost);
    else spend(h, 0.04);
    r.aim = what === 'charge';
    snd.whoosh(side(h), loud(h) * 0.6);
    phase(D, 'go');
    return strike(h, D, K, L, d, toMe);
  }
  function strike(h, D, K, L, d, toMe) {
    const r = h.e.rig,
      f = fwd(r),
      g = gap(h, pl);
    if (r.charge) {
      const x = me.pos.x - X(h),
        z = me.pos.z - Z(h),
        on = (x * f.x + z * f.z) / (d || 1),
        close = Math.max(2.5, r.v);
      r.tti = Math.max(0, g) / close;
      if (r.chargeT > 0.25 && on < 0.5 && d < 5) {
        // past you, and too fast to turn: his side is open until he has caught himself
        r.charge = false;
        r.t = 0.34;
        r.past = true;
        h.stagger = 1.7 * L.open;
        D.missed++;
        D.plan.length = 0;
        G.fire('overrun', { who: h });
        return go(null, 2.5);
      }
      const t = clamp(g / Math.max(5, r.v), 0, 0.4) * 0.8;
      return go(Math.atan2(x + (Math.sin(me.yaw) * me.v + Math.cos(me.yaw) * me.u) * t, z + (Math.cos(me.yaw) * me.v - Math.sin(me.yaw) * me.u) * t), 9.6);
    }
    r.fight.after(0, lower(r, me));
    return go(r.move === 'barge' ? null : toMe, 0);
  }
  // ---- how it went
  function landed(A, B, dmg) {
    const D = duel(A);
    void B;
    D.hit = true;
    D.landed += dmg;
    D.missed = 0;
  }
  function hurt(h, by, dmg, light = false) {
    const D = duel(h);
    if (!by) return;
    if (h.mode !== 'fight') enter(h);
    h.anger = 1;
    if (light) {
      // poked again and again: he has had enough of it and comes through
      D.poked = G.time - (D.pokeT ?? -9) < 3 ? (D.poked || 0) + 1 : 1;
      D.pokeT = G.time;
      const r = h.e.rig;
      if (
        (D.phase === 'ring' || D.phase === 'back' || D.phase === 'come' || D.phase === 'walk') &&
        !r.mode &&
        h.stam > 0.2 &&
        Math.random() < 0.35 + 0.25 * D.poked
      ) {
        D.plan = Math.random() < 0.3 ? ['gore'] : D.poked > 1 ? ['hook', 'hook'] : ['hook'];
        D.quick = true;
        phase(D, 'pick');
      }
      return;
    }
    D.alarm = null;
    if (dmg > 6) {
      h.e.rig.tell = null;
      D.plan.length = 0;
    }
    phase(D, 'back', pick(0.4, 0.9));
  }
  function trick(h) {
    const D = duel(h);
    D.plan = ['hook'];
    D.quick = true;
    phase(D, 'back', 0.36);
  }
  const rest = h => phase(duel(h), 'back', 1);
  function quit(h, D, K) {
    // enough. Some come back, once, and then it is to the end
    if (D.back || Math.random() < 0.25) {
      D.stand = true;
      return go(null, 0);
    }
    note((h.name || 'The rival') + ' breaks off and runs');
    if (Math.random() < K.back) D.again = pick(14, 26);
    G.fire('unlock', { win: h.by || null, lose: h });
    G.fire('yield', { who: h, to: h.by || null });
    leave(h, 'flee');
    h.sore = 50;
    return go(h.e.rig.yaw, 6);
  }

  // what is about to come, for the screen: { kind, side, k 0..1, eta in seconds, now }
  const told = { kind: 'charge', side: 0, k: 0, eta: 0, now: false };
  function tell(h) {
    const r = h?.e?.rig;
    if (!r || h.dead || h.mode !== 'fight') return null;
    if (r.tell) {
      const D = h.duel;
      told.kind = r.tell.kind;
      told.side = r.tell.side;
      told.k = r.tell.k * (r.tell.kind === 'charge' ? 0.6 : 1);
      told.eta = D.T - r.tell.time + (r.tell.kind === 'charge' ? 0.35 + Math.max(0, gap(h, pl)) / 5.2 : r.tell.kind === 'gore' ? 0.5 : 0.36);
      told.now = false;
      return told;
    }
    if (r.mode === 'attack' && r.charge) {
      told.kind = 'charge';
      told.side = 0;
      told.eta = h.knot ? Math.max(0, h.knot.d - h.knot.near) / h.knot.speed : (r.tti ?? 1);
      told.k = clamp(1.1 - told.eta * 0.6, 0.6, 1);
      told.now = told.eta < 0.45;
      return told;
    }
    return null;
  }

  // ---- for the story: a bull comes in from the trees
  function spawn({ kind = 'prime', x = 40, z = 40, name, level: lv, scale, tint } = {}) {
    const K = KINDS[kind] || KINDS.prime,
      h = herd.add(x, z, {
        scale: scale ?? K.scale * pick(0.985, 1.015),
        lockCount: G.Q?.locks ?? 0,
        tint: tint ?? { young: 0xf6e6d2, heavy: 0xe2cfbb, dirty: 0xd9c4b0, lord: 0xf1dcc4 }[kind] ?? 0xefe0cf,
      });
    h.bull = true;
    h.e.rig.place(x / h.s, z / h.s, Math.atan2(me.pos.x - x, me.pos.z - z));
    become(h, kind, name);
    if (lv) h.max = h.hp = K.hp * lv; // a stronger or weaker one of his kind
    h.stam = 1;
    herd.join?.(h);
    for (const L of [G.all, G.every, G.bulls]) if (!L.includes(h)) L.push(h);
    if (kind === 'dirty') for (let i = 0; i < 3; i++) G.wounds?.scar?.(h);
    return h;
  }
  function challenge(h) {
    if (!h || h.dead) return;
    h.sore = 0;
    h.anger = 1;
    const D = duel(h);
    D.sang = D.walked = false;
    enter(h);
  }
  function calm() {
    for (const h of G.all) if (h.mode === 'fight') leave(h);
  }
  return { mood, fight, sees, hurt, landed, trick, rest, leave, gone, tell, spawn, challenge, calm, become };
}
