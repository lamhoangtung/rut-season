// The season, chapter by chapter. A chapter sets the scene and lists its steps; a step says what to do, when it is done, when it
// has gone wrong, and what a sign says about it. All times are seconds, all distances metres.
// velvet: 1 while the antlers are still growing
// peace: no cars and no hunters for as long as it lasts, for a chapter or a step
// others: where the deer and the bison feed meanwhile, if not at the edge of things. hunters: wolves and bears may come
//   step: { id, when (left out if not), goal, spot, wants, hint, nudge: [after, text], n: [have, want], k (how far along), risk, clock, enter,
//           idle: [texts for when it has been quiet for ten seconds], tick -> done, fail -> why, mercy, loose (not a place to go on from after a break: the step before is) }
// herd: his cows walk with him, so after a break they stand where he stands. c.from in set(): the step he goes on from
import { clamp, lerp, wrap } from './elk-math.js';
import { X, Z, gap, aimed, own } from './roles.js';
import { ROAM } from './roam.js';
import { ROAD, WOLVES, BEAR, DEER, BISON, cars, wolves, bear, feast, howl, trail } from './guests.js';

// weather that belongs to one night or one day of this season. Everything else is called by its name (sky.js)
const air = (hour, fog, cloud, wind, rain = 0, snow = 0) => ({ hour, fog, cloud, wind, rain, snow, green: 0 });
export const SKY = {
  fog: air(8.4, 0.75, 0.5, 0.08),
  storm: air(20.6, 0.5, 1, 0.8, 0.85),
  snow: air(14.2, 0.28, 0.86, 0.22, 0, 1),
  wolves: air(17.7, 0.34, 0.72, 0.2, 0, 0.5), // the last light, with snow in it
};

// where things are, read from the meadow itself
export function places(G) {
  const { world, height } = G,
    W = world.water,
    bank = z => {
      // the east bank: walk west until the hooves would get wet
      let x = 0;
      while (x > -60 && W.depth(x, z) <= 0.03) x -= 0.25;
      return { x: x + 0.7, z };
    },
    dry = (x, z) => W.depth(x, z) <= 0 && !(G.herd.nav?.wall(x, z) || false) && Math.abs(x - G.roadX(z)) > 7;
  let hill = { x: 4, z: -30 },
    top = -1e9;
  for (let x = -14; x <= 32; x += 2)
    for (let z = -50; z <= 0; z += 2) {
      const y = height(x, z);
      if (Math.hypot(x, z) < 52 && y > top && dry(x, z)) {
        top = y;
        hill = { x, z };
      }
    }
  const rock = world.solids.filter(o => Math.hypot(o.x, o.z) < 54 && o.x < 30 && o.x > -50).sort((a, b) => b.r - a.r)[0] || { x: -30, z: -30, r: 1 },
    l = Math.hypot(rock.x, rock.z) || 1;
  return {
    bank,
    pool: bank(6),
    south: bank(26),
    north: bank(-22),
    hill,
    // the side of the big rock that faces away from the open meadow
    cover: { x: rock.x + (rock.x / l) * (rock.r + 1.6), z: rock.z + (rock.z / l) * (rock.r + 1.6) },
    rub: world.rubs[0],
    wallow: world.wallow,
    herd: { x: 16, z: 14 },
  };
}

// the cows he held at the end of September are the ones the next chapters are about
const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six'],
  AWAY = { x: 13, z: 8 }, // the way down to the trees that keeps clear of a bear
  held = c => Math.min(clamp(c.S.stats.held || 4, 2, 6), c.G.cows.filter(h => !h.calf).length);
const R = (a, b) => a + (b - a) * Math.random(),
  toward = (p, q) => Math.atan2(q.x - p.x, q.z - p.z),
  beaten = (c, h) => c.cast.beaten(h);

// ---- pieces that several chapters use

// a bull on his rounds who must not notice the player. Returns how much he suspects; when he knows, he comes, until he has lost him
function wary(c, h, dt, o = {}) {
  if (!c.cast.there(h)) return 0;
  if (h.mode === 'fight' || h.locked) {
    c.v.chase = (c.v.chase || 0) + dt;
    if (!h.locked && (c.d(h) > (o.lost || 28) || c.v.chase > 26)) {
      c.v.chase = 0;
      h.aware = 0;
      c.cast.calm(h);
      c.say(c.d(h) > 20 ? 'He has lost you' : 'He turns round. He has made his point');
      o.back?.();
    }
    return 1;
  }
  const a = c.cast.notice(h, dt, o);
  if (a > 0.5 && !h.warned) {
    h.warned = true;
    c.say(o.warn || 'He has heard something. Stand still');
  }
  if (a < 0.2) h.warned = false;
  if (a >= 1) {
    c.G.snd.roar?.(1, 0, 1);
    c.cast.fight(h);
    c.say(o.seen || 'He has seen you. Run');
    c.G.view.punch(0.6);
  }
  return a;
}
// he calls, the player answers when he has finished. want = how often
const duel = (who, want, o = {}) => ({
  goal: c => (c.v.on === 'answer' ? 'Answer him now' : c.v.on === 'call' ? 'Let him finish' : 'Wait for his call'),
  hint: 'When he has finished, answer him: {bugle}',
  n: c => [c.v.n || 0, want],
  risk: c => c.v.cross || null,
  enter(c) {
    Object.assign(c.v, { n: 0, w: o.first ?? 2.5, on: 'wait', s: 0, cross: 0 });
    const h = c.cast[who];
    o.enter?.(c, h);
  },
  tick(c, dt) {
    const v = c.v,
      h = c.cast[who],
      called = c.n.bugle > (v.seen || 0) && c.last.bugle?.who === c.pl;
    if (c.n.bugle) v.seen = c.n.bugle;
    if (h.mode === 'fight') return wary(c, h, dt, { back: () => o.enter?.(c, h) }) && false;
    v.cross = Math.max(0, v.cross - dt / 40);
    v.w -= dt;
    v.s += dt;
    if (v.on === 'wait' && v.w < 0) {
      h.e.rig.stopAct?.();
      if (h.e.rig.bugle() !== false) {
        v.on = 'call';
        v.s = 0;
        v.seen = (c.n.bugle || 0) + 1; // his own call is not an answer
        c.S.calls = [{ x: X(h), z: Z(h) }];
      } else v.w = 0.5;
    } else if (called && (v.on === 'call' ? v.s < 3.2 : v.on === 'wait')) {
      // over him, or out of turn
      if (v.on === 'call') {
        v.cross += 0.36;
        c.m.slip = true;
        c.say('You called over him. Let him finish');
        v.on = 'wait';
        v.w = 4.5;
        c.S.calls = [];
      }
    } else if (v.on === 'call' && v.s > 3.2) v.on = 'answer';
    if (v.on === 'answer') {
      if (called) {
        v.n++;
        v.on = 'wait';
        v.w = o.gap ?? 5.4;
        c.S.calls = [];
        c.say((o.says || ['He heard you', 'He is listening', 'That was as loud as his'])[Math.min(v.n - 1, 2)]);
        o.good?.(c, h, v.n);
      } else if (v.s > 9.5) {
        v.on = 'wait';
        v.w = 2.5;
        v.cross += 0.1;
        c.m.slip = true;
        c.S.calls = [];
        c.say('Too late. Wait for his next call');
      }
    }
    if (v.cross >= 1) {
      v.cross = 0.4;
      c.cast.fight(h);
      c.say('Now he is angry. He is coming for you');
    }
    return v.n >= want && v.w < (o.gap ?? 5.4) - 4.6;
  },
});
// two bulls walk side by side. Done when he gives way
const parade = (who, pts, o = {}) => ({
  goal: c => {
    const P = c.v.P;
    if (!P) return o.goal || 'Walk up beside him';
    return (
      { far: 'Walk up beside him', behind: 'Catch up with him', ahead: 'Let him come level', close: 'Not so close', turned: 'Walk the way he walks' }[P.why] ||
      'Stay level with him'
    );
  },
  hint: 'Walk beside him, a few steps apart, in the same direction',
  spot: c => ({ x: X(c.cast[who]), z: Z(c.cast[who]) }),
  k: c => c.v.P?.k || 0,
  risk: c => (c.v.P?.near > 0.15 ? c.v.P.near : null),
  mercy: o.late ? 0 : o.mercy || 150,
  enter(c) {
    o.enter?.(c);
  },
  tick(c, dt) {
    const h = c.cast[who],
      P = c.v.P;
    if (beaten(c, h)) return true;
    if (h.mode === 'fight') return false;
    if (o.calls && c.last.bugle?.who === c.pl && c.d(h) < 45) c.v.sung ??= c.t;
    if (c.v.sung && c.t > c.v.sung + 2.6) return true; // he knows that voice
    if (o.late && c.t > 60) {
      c.say(o.late);
      return (c.m.late = true);
    }
    if (!P) {
      if (c.d(h) < 17) c.v.P = c.cast.parade(h, pts(c), o.v);
      return false;
    }
    if (h.part == null) c.v.P = null; // after a fight that nobody won
    if (P.near >= 1) {
      c.cast.fight(h);
      c.say('Too close. He takes it as a challenge');
      c.v.P = null;
      return false;
    }
    if (P.k > 0.5 && !c.v.half) {
      c.v.half = true;
      c.say(o.half || 'He looks across at you. Keep going');
      h.e.rig.bugle();
    }
    return P.k >= 1;
  },
});
// the way back from a night, a storm or a long rest
const slept = (c, when, line, o, f) =>
  c.pass(when, line, () => {
    c.G.needs.stop();
    c.G.needs.set(o);
    c.G.wounds.heal?.(c.pl, o.heal ?? 0.5);
    f?.();
  });
// what a charge of his came to: braced, dodged, or neither. Returns the finished charge once, otherwise null
function charge(c, h) {
  const v = c.v,
    on = h.e.rig.mode === 'attack' || h.locked === c.pl;
  if (on) {
    v.A ??= { brace: 0, held: 0, dodge: 0, hit: 0, lock: 0, n: c.n.hit || 0, from: c.t, at: c.t };
    // held, not touched among other keys
    if (c.G.input.bracing) v.A.held += c.t - v.A.at;
    v.A.at = c.t;
    if (v.A.held > 0.15) v.A.brace = 1;
    // stepping aside at his warning counts as well as at the last moment
    if (c.r.mode === 'dodge' || v.dodged > v.A.from - 1.1) v.A.dodge = 1;
    if (h.locked) v.A.lock = 1;
    if ((c.n.hit || 0) > v.A.n && c.last.hit?.to === c.pl) v.A.hit = 1;
    return null;
  }
  const a = v.A;
  v.A = null;
  return a || null;
}
// the herd bull keeps close to his cows
const guard = (c, call = 34) => {
  const p = c.at.herd;
  c.cast.patrol(
    c.cast.king,
    [
      [-11, -7],
      [9, -9],
      [11, 8],
      [-8, 10],
    ].map(([x, z]) => ({ x: p.x + x, z: p.z + z })),
    { wait: 5, call },
  );
};

// what he should do, by what she is doing
const HER = {
  'walks ahead': 'Follow her at her pace',
  waits: 'Stop, and wait for her',
  'wants room': 'Stand still. She wants room',
  'trots off': 'Let her go a little',
  'stands for you': 'Go to her side',
  // from here on his feet find the way, and a push on the stick would break it off
  touch: 'Let go now. He walks up to her by himself',
  lean: 'Stand still. She is coming to you',
  near: 'Stand still. She is coming to you',
  // the small things in between
  chat: 'Talk to her softly',
  beside: 'Walk at her shoulder',
  nibble: 'Stand while she eats',
  hark: 'Stand still. She is listening',
  dash: 'Walk after her',
  shake: 'Stop, and wait for her',
  shy: 'Stand. Let her calm down',
  run: 'Run with her',
  call: 'Answer her',
  eat: 'Give her time to eat',
  circle: 'Stand still and let her look at you',
  pass: 'Stand still and let her look at you',
  face: 'Stand still and let her look at you',
};

// While she walks and waits there is time to look at her. Each of these is said once, when nothing else has been said for a while
const SEEN = [
  ['walk', 'She looks round to see if you still follow'],
  ['near', 'Let her do the walking. Go to meet her and she moves off'],
  ['stop', 'Every time you stand still for her, she trusts you more'],
  ['walk', 'The bar at the top shows how far she trusts you'],
];

export const CHAPTERS = [
  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'frost',
    peace: true,
    name: 'First frost',
    date: '12 September',
    line: 'The herd bull beat you a week ago. You have hardly eaten since.',
    sky: 'frost',
    day: -2,
    body: { hp: 44, food: 0.12, water: 0.1, stam: 0.3 },
    why: 'Too weak for a fight. Keep out of their way until you have eaten.',
    from: c => [-8, -44, toward({ x: -8, z: -44 }, c.at.pool)],
    set(c) {
      const { cast, at } = c;
      cast.deal(0, cast.king);
      cast.scatter(at.herd.x, at.herd.z, 9);
      cast.place(cast.king, at.herd.x - 4, at.herd.z - 6);
      guard(c);
      if (!c.from || c.from === 'up') c.G.needs.begin('lie');
    },
    open: c => [
      c.cast.wide(-2, -8, c.at.herd.x, c.at.herd.z, { up: 1.6, fov: 38, time: 4.2, slide: 2.5 }),
      { ...c.cast.shot(c.cast.king, { turn: 0.9, dist: 6.5, up: 1.2, fov: 30, time: 2.8 }), on: () => c.cast.king.e.rig.bugle() },
      c.cast.shot(c.pl, { turn: 0.75, dist: 5.2, up: 0.9, fov: 34, time: 3.6 }),
    ],
    side: {
      text: 'drive the stray bull off instead of hiding from him',
      after: 70,
      done: c => c.m.stood,
    },
    steps: [
      {
        id: 'up',
        goal: 'Get up',
        wants: 'Get up',
        hint: 'Start walking to get up, or press {use}',
        nudge: [12, 'Walk with {walk}'],
        tick: c => c.t > 1 && !c.G.needs.lying && c.r.v > 0.2,
        mercy: 40,
      },
      {
        id: 'drink',
        goal: 'Drink at the creek',
        spot: c => ({ x: c.at.pool.x - 1.6, z: c.at.pool.z }), // hooves in the water
        wants: 'Drink',
        k: c => c.pl.water / 0.75,
        hint: 'The yellow mark at the top shows the way. To gallop: {run}',
        nudge: [40, 'Stand in the water or at its edge, then press {use}'],
        from: c => [-8, -40],
        tick(c) {
          if (c.t > 9 && !c.m.heard) {
            c.m.heard = true;
            c.cast.king.e.rig.stopAct?.();
            c.cast.king.e.rig.bugle();
            c.say('That is the herd bull. Not today', 6);
          }
          return c.pl.water >= 0.75;
        },
      },
      {
        id: 'graze',
        goal: 'Eat your fill in the grass by the creek',
        wants: 'Graze',
        spot: c => (c.G.needs.act === 'graze' ? null : pasture(c)),
        k: c => c.pl.food / 0.42,
        hint: 'Food decides how much strength you have, and how fast you heal',
        idle: ['Frost on the grass. It is still food', 'Bite after bite. The summer is over'],
        tick(c) {
          // while he eats: what all of this is for
          const { king } = c.cast;
          if (c.pl.food > 0.2 && c.t > 7 && !c.v.told && !king.e.rig.mode && king.e.rig.bugle() !== false) {
            c.v.told = true;
            c.S.calls = [{ x: X(king), z: Z(king) }];
            c.wait(4, () => (c.S.calls = []));
            c.say('He calls, and all the cows are with him', 5);
          }
          return c.pl.food >= 0.42;
        },
      },
      {
        id: 'hide',
        goal(c) {
          const s = c.cast.sat;
          if (s.mode === 'fight') return 'Get away from him, or stand your ground';
          if (c.v.off) return 'He goes. Let him get well away';
          if (c.v.look) return 'He lifts his head. Don’t move';
          if (c.v.at) return 'He drinks. Stay where you are';
          return c.t > 4 && c.d(s) < 24 ? 'He is close. Don’t move' : 'A stray bull comes to drink. Don’t let him notice you';
        },
        wants: 'Lie down',
        risk: c => c.v.risk,
        hint: 'Lie down or stand still, and he will hardly see you',
        why: 'He found you before you were strong again.',
        mood: 'tension',
        hp: 0.55,
        enter(c) {
          const { cast, at } = c,
            z = c.r.pos.z,
            side = z > 18 ? -1 : 1,
            p = at.bank(z + 11 * side), // he comes to the water a stone's throw from the player, and never walks over him
            s = cast.bring(cast.sat, p.x + 17, p.z + 9 * side, true);
          s.hp = s.max * 0.75;
          const drink = () => {
            c.v.at = 1;
            s.part = null;
            s.e.rig.act?.('drink');
            const on = f => () => s.mode !== 'fight' && c.S.step === 'hide' && f();
            // two swallows, a look about with the water running from his mouth, and he goes
            c.wait(
              3.4,
              on(() => {
                s.e.rig.stopAct?.();
                c.v.look = true;
                cast.stand(s);
              }),
            );
            c.wait(
              6,
              on(() => {
                c.v.look = false;
                c.v.off = true;
                c.say('He goes on. He has not seen you');
                cast.leave(s, 2.6);
              }),
            );
            cast.stand(s, { x: p.x - 9, z: p.z });
          };
          // at a jog out of the trees, and slower the closer the water is
          const near = () => cast.go(s, p.x + 1, p.z, { v: 1.9, then: drink });
          cast.go(s, p.x + 8, p.z + 4 * side, { v: 2.9, stop: 3, then: near });
          // seen for a moment as he comes out of the trees, so that the player knows whom to look for
          if (!c.retry) c.film([{ ...cast.shot(s, { turn: 0.55, dist: 6.5, up: 1.1, fov: 32, time: 2.8 }), on: () => c.G.snd.crack?.() }]);
        },
        tick(c, dt) {
          const s = c.cast.sat;
          if (beaten(c, s)) {
            c.m.stood = true;
            c.cast.leave(s);
            return true;
          }
          c.v.risk = wary(c, s, dt, { range: 21, cone: 1, back: () => c.cast.leave(s, 1.9), seen: 'He has seen you. Run, or stand your ground' });
          return (c.v.off && c.t > 6 && c.d(s) > 15) || !c.cast.there(s);
        },
        mercy: 110,
      },
      {
        id: 'rest',
        goal: c => (c.d(c.cast.king) < 24 ? 'Go further away from the herd bull' : 'Lie down somewhere quiet'),
        wants: 'Lie down',
        hint: 'Lying down heals. Press {use} when the sign shows',
        k: c => (c.G.needs.lying ? c.G.needs.time / 5 : 0),
        tick(c) {
          if (c.v.slept) return true;
          if (c.G.needs.lying && c.G.needs.time > 5 && c.d(c.cast.king) >= 24) {
            c.v.slept = true;
            slept(c, '16 September', 'Four days of grass and sleep', { hp: 88, food: 0.72, water: 0.66, stam: 1 }, () => c.cast.away(c.cast.sat));
          }
          return false;
        },
      },
      {
        id: 'answer',
        goal: 'Call. Let them hear that you are back',
        hint: 'Press {bugle}',
        tick(c) {
          if (c.n.bugle && !c.v.t) c.v.t = c.t;
          return c.v.t && c.t - c.v.t > 4.6;
        },
      },
    ],
    end: c => [
      {
        ...c.cast.shot(c.cast.king, { turn: 0.5, dist: 5.5, up: 1.2, time: 5.2, fov: 32 }),
        on: () => (c.cast.king.e.rig.stopAct?.(), c.cast.king.e.rig.bugle(), c.say('He heard you', 5)),
      },
    ],
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'voice',
    peace: true,
    name: 'Find your voice',
    date: '17 September',
    line: 'A bull is heard long before he is seen.',
    sky: 'dawn',
    day: -1,
    body: { hp: 92, food: 0.66, water: 0.6 },
    why: 'He is twice as strong as you are now. Run while you still can.',
    from: () => [-14, -6, 2.4],
    set(c) {
      const { cast, at } = c;
      cast.deal(0, cast.king);
      cast.scatter(at.herd.x, at.herd.z, 9);
      cast.place(cast.king, at.herd.x - 5, at.herd.z - 7);
      guard(c, 0);
    },
    open: c => [
      c.cast.wide(c.at.hill.x + 6, c.at.hill.z + 9, c.at.hill.x, c.at.hill.z, { up: 1.2, aim: 1, time: 3.6 }),
      c.cast.shot(c.pl, { turn: -0.8, dist: 5, up: 1.1, time: 3.4 }),
    ],
    side: { text: 'answer all three calls without a mistake', done: c => c.m.clean },
    steps: [
      {
        id: 'high',
        goal: 'Climb the rise. A call carries further from up there',
        spot: c => c.at.hill,
        hint: 'To gallop: {run}. It costs strength, the lower bar',
        tick: c => c.to(c.at.hill) < 5,
      },
      {
        id: 'echo',
        ...duel('king', 3, {
          enter: (c, h) => cast_face(c, h),
          good: (c, h, n) => n === 3 && !c.m.slip && (c.m.clean = true),
          says: ['He heard you', 'He is looking for you now', 'He has had enough. He is coming up'],
        }),
        from: c => [c.at.hill.x, c.at.hill.z],
      },
      {
        id: 'move',
        goal: c => (c.cast.king.mode === 'fight' ? 'Run. Get far away from him' : 'Be gone before he is here'),
        spot: c => c.v.to,
        risk: c => c.v.risk,
        hint: 'Calling again now would tell him where you are',
        mood: 'tension',
        from: c => [c.at.hill.x, c.at.hill.z],
        enter(c) {
          const { cast, at } = c,
            k = cast.king,
            a = toward(at.herd, at.hill) - 0.7;
          let d = 34;
          while (d > 12 && Math.hypot(at.hill.x + Math.sin(a) * d, at.hill.z + Math.cos(a) * d) > 58) d -= 2;
          c.v.to = { x: at.hill.x + Math.sin(a) * d, z: at.hill.z + Math.cos(a) * d };
          if (c.retry) cast.place(k, at.herd.x - 5, at.herd.z - 7);
          c.v.come = () =>
            cast.go(k, at.hill.x, at.hill.z, {
              v: 2.6,
              stop: 3,
              then: () => (c.say('He is on the rise. He listens'), cast.patrol(k, [at.hill, { x: at.hill.x + 6, z: at.hill.z - 5 }], { wait: 6 })),
            });
          c.v.come();
        },
        tick(c, dt) {
          const k = c.cast.king;
          c.v.risk = c.t < 5 ? 0 : wary(c, k, dt, { range: 26, ear: 0.7, back: () => guard(c, 0) });
          if (c.n.bugle && c.last.bugle?.who === c.pl) k.aware = Math.min(0.95, (k.aware || 0) + 0.02);
          if (c.t > 40 && !c.v.came && (c.m.hunted || 0) < 2 && k.mode !== 'fight' && c.to(c.v.to) > 7) {
            // still standing about: he does not wait to be noticed. After two beatings he lets it be
            c.v.came = true;
            c.m.hunted = (c.m.hunted || 0) + 1;
            c.say('He has found your tracks', 5);
            c.cast.go(k, c.pl, 0, {
              v: 3.4,
              stop: 8,
              then() {
                if (c.S.step !== 'move') return;
                c.G.snd.roar?.(1, 0, 1);
                c.cast.fight(k);
                c.say('There he is. Run');
              },
            });
          }
          if (k.mode === 'fight') return false;
          return (c.to(c.v.to) < 7 && c.d(k) > 14) || c.t > 130;
        },
      },
      {
        id: 'listen',
        goal: c => (c.v.told ? 'Go to the highest, thinnest voice' : 'Call, and listen who answers'),
        hint: 'Press {bugle}. The marks at the top show where each answer comes from',
        nudge: [45, 'An old bull starts low and ends in grunts. A young one only squeals'],
        why: 'That was not the weakest one.',
        enter(c) {
          const { cast, at } = c,
            p = c.r.pos;
          guard(c, 0);
          if (c.retry) cast.place(cast.king, at.herd.x - 5, at.herd.z - 7);
          // three of them, in three directions, far enough apart to be told from each other
          const away = Math.atan2(-p.x, -p.z);
          [
            ['scar', -0.95, 42],
            ['young', 0.05, 40],
            ['sat', 0.95, 42],
          ].forEach(([k, a, d]) => {
            const x = clamp(p.x + Math.sin(away + a) * d, -20, 34),
              z = clamp(p.z + Math.cos(away + a) * d, -50, 52);
            cast.place(cast[k], x, z);
            cast.patrol(cast[k], [
              { x: x + 3, z },
              { x: x - 3, z: z + 2 },
            ]);
          });
        },
        tick(c, dt) {
          const { cast, v } = c;
          if (c.n.bugle && c.last.bugle?.who === c.pl && !(v.busy > 0)) {
            v.busy = 13;
            const say = [
              ['sat', 'Rough and flat. A grown bull'],
              ['young', 'High and thin. A young one'],
              ['scar', 'Low, with a rattle in it. Stay away from him'],
            ];
            say.forEach(([k, t], i) =>
              c.wait(3 + i * 3.6, () => {
                const h = cast[k];
                if (c.S.step !== 'listen' || !cast.there(h)) return;
                h.e.rig.stopAct?.();
                h.e.rig.bugle();
                c.S.calls = [{ x: X(h), z: Z(h) }];
                c.say(t, 3.4);
              }),
            );
            c.wait(14.4, () => {
              c.S.calls = [];
              v.told = true;
            });
          }
          v.busy = (v.busy || 0) - dt;
          for (const k of ['scar', 'sat']) {
            const h = cast[k];
            if (h.mode !== 'fight' && c.d(h) < 11 && !beaten(c, h)) {
              cast.fight(h);
              c.say('Not this one. He wants a fight');
            }
          }
          return c.d(cast.young) < 17;
        },
        mercy: 200,
      },
      {
        id: 'drive',
        ...duel('young', 3, {
          first: 1.2,
          gap: 5.6,
          enter: (c, h) => (c.retry && c.cast.place(h, c.r.pos.x + 11, c.r.pos.z + 8), c.cast.stand(h)),
          good(c, h, n) {
            // every answer moves him back a little
            const a = aimed(c.pl, h);
            c.cast.go(h, X(h) + Math.sin(a) * 7, Z(h) + Math.cos(a) * 7, { v: n > 1 ? 2.6 : 1.5, stop: 1.2, face: c.pl });
          },
          says: ['He takes a few steps back', 'He is not so sure any more', 'He gives up the place. You never touched him'],
        }),
        hint: 'Send him off with your voice alone. Answer when he has finished: {bugle}',
      },
    ],
    end: c => [{ ...c.cast.shot(c.cast.young, { turn: 0.6, dist: 5, up: 1.1, time: 4.6 }), on: () => c.say('He will remember you', 5) }],
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'mud',
    peace: true,
    name: 'Mud and bark',
    date: '19 September',
    line: 'Cows judge a bull by his voice first, and then by his smell.',
    sky: 'morning',
    day: 0,
    body: { hp: 100, food: 0.6, water: 0.5, sharp: 0, mud: 0, scent: 0 },
    why: 'You are still too close to his cows for a fight you can’t win.',
    from: c => [c.at.rub.x + 14, c.at.rub.z + 14, toward({ x: 14, z: 14 }, { x: 0, z: 0 })],
    set(c) {
      const { cast, at } = c;
      cast.deal(0, cast.king);
      cast.scatter(at.herd.x, at.herd.z, 9);
      cast.place(cast.king, at.herd.x - 5, at.herd.z - 7);
      guard(c);
      cast.place(cast.sat, at.wallow.x + 0.5, at.wallow.z - 1, 1.4);
      cast.stand(cast.sat, { x: 0, z: 0 });
    },
    // on the side of the wallow where nobody has to pass them later
    others: c => ({ bison: { x: c.at.wallow.x - 6, z: c.at.wallow.z - 14 } }),
    open: c => [c.cast.shot(c.cast.sat, { turn: 0.9, dist: 6, up: 1, time: 3.4 }), c.cast.shot(c.pl, { turn: 0.7, dist: 4.6, up: 1.2, time: 3.4 })],
    side: { text: 'leave all three marks without the herd bull looking up', last: true, done: (c, end) => end && !c.m.stir },
    steps: [
      {
        id: 'rub',
        goal: 'Rub your antlers on the young tree',
        wants: 'Rub antlers',
        spot: c => c.at.rub,
        k: c => c.pl.sharp,
        hint: 'Clean, sharp points hit harder. Walk up to the tree, then press {use}',
        tick: c => c.pl.sharp >= 0.96,
      },
      {
        id: 'bluff',
        ...parade(
          'sat',
          c => [
            { x: c.at.wallow.x + 8, z: c.at.wallow.z + 11 },
            { x: c.at.wallow.x + 8, z: c.at.wallow.z - 16 },
          ],
          {
            goal: 'A stray bull stands in your wallow. Walk up beside him',
            enter(c) {
              if (c.retry || !c.cast.there(c.cast.sat)) c.cast.place(c.cast.sat, c.at.wallow.x + 0.5, c.at.wallow.z - 1, 1.4);
              c.cast.stand(c.cast.sat);
            },
          },
        ),
        why: 'He was fresher than you. Try it without a fight.',
        on: { beaten: c => c.say('He gives up the wallow') },
      },
      {
        id: 'wallow',
        goal: c => BISON.goal(c) || 'Roll in the mud',
        risk: BISON.risk,
        wants: 'Wallow',
        spot: c => c.at.wallow,
        k: c => c.pl.mud || 0,
        hint: 'Mud holds your scent for days',
        idle: ['Flies, and the smell of wet earth', 'Other bulls have rolled here before you', 'Wet mud cools, and it keeps the flies off'],
        enter(c) {
          if (c.cast.there(c.cast.sat)) {
            c.say('He gives way. The wallow is yours');
            c.cast.leave(c.cast.sat, 3.4);
          }
          BISON.enter(c);
        },
        tick(c, dt) {
          BISON.tick(c, dt);
          return (c.pl.mud || 0) >= 0.96;
        },
      },
      {
        id: 'marks',
        goal: c => (c.cast.king.mode === 'fight' ? 'Run. Get far away from him' : 'Leave your scent around his herd, unseen'),
        wants: null,
        spot: c => c.v.p?.[c.v.i],
        n: c => [c.v.i, 3],
        risk: c => c.v.risk,
        hint: 'Watch where he looks. Go when he turns his back',
        idle: ['A mark says how old you are, and how strong', 'He walks round his cows, stops, and looks about'],
        mood: 'tension',
        enter(c) {
          const p = c.at.herd;
          c.v.i = c.m.i || 0;
          c.v.p = [
            { x: p.x - 22, z: p.z + 10 },
            { x: p.x - 19, z: p.z - 18 },
            { x: p.x + 4, z: p.z - 25 },
          ].map(q => c.G.herd.nav?.free(q.x, q.z) || q);
          if (c.retry) c.cast.place(c.cast.king, p.x + 6, p.z + 4);
          guard(c, 13);
        },
        tick(c, dt) {
          const v = c.v,
            k = c.cast.king;
          v.risk = wary(c, k, dt, { range: 27, back: () => guard(c, 13) });
          if (v.risk > 0.6) c.m.stir = true;
          const here = c.to(v.p[v.i]) < 5.5;
          c.S.wants = here ? 'Leave your scent' : null;
          if (c.n.mark > (v.n || 0)) {
            v.n = c.n.mark;
            if (here) {
              c.m.i = ++v.i;
              if (v.i < 3) c.say(['', 'One of the cows lifts her nose', 'Two of them are sniffing the air'][v.i]);
            }
          }
          return v.i >= 3;
        },
      },
    ],
    end: c => {
      const h = c.cast.cows()[0];
      return [{ ...c.cast.shot(h, { turn: 0.55, dist: 3.4, up: 1.1, time: 4.8, fov: 30 }), on: () => c.say('They know there is another bull now', 5) }];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'young',
    peace: true,
    name: 'The young bull',
    date: '21 September',
    line: 'He has followed you for days. Today he wants to know.',
    sky: 'clear',
    day: 0,
    mood: 'tension',
    body: { hp: 100, food: 0.7, water: 0.7, sharp: 1 },
    why: 'Watch his head. He lowers it before he comes.',
    fights: true,
    from: () => [-2, -12, 0.2],
    set(c) {
      const { cast, at } = c;
      cast.deal(0, cast.king);
      cast.scatter(at.herd.x + 6, at.herd.z + 2, 8);
      cast.place(cast.king, at.herd.x + 6, at.herd.z);
      cast.graze(cast.king);
      cast.place(cast.young, -5, 9);
      cast.stand(cast.young);
    },
    open: c => [
      c.cast.shot(c.cast.young, { turn: 0.5, dist: 4.4, up: 1, time: 3.6 }),
      { ...c.cast.shot(c.pl, { turn: -0.6, dist: 4.6, up: 1.2, time: 3 }), on: () => c.cast.young.e.rig.bugle() },
    ],
    side: { text: 'beat him without being hit once', last: true, done: (c, end) => end && !c.m.hurt },
    tick(c) {
      if (c.n.hit && c.last.hit.to === c.pl) c.m.hurt = true;
    },
    steps: [
      {
        id: 'meet',
        goal: 'Go to him',
        spot: c => ({ x: X(c.cast.young), z: Z(c.cast.young) }),
        hint: 'Your eyes go to him by themselves. The marks at the top show where he is',
        tick: c => c.d(c.cast.young) < 11,
      },
      lesson('brace', 3, {
        goal: 'Brace when he lowers his head',
        hint: 'Hold {brace}. You face him and take the blow on your antlers',
        good: a => a.brace,
        yes: ['Good. That is how a blow is taken', 'He felt that more than you did', 'Now he is careful'],
        no: 'Too late. Hold {brace} before he reaches you',
      }),
      lesson('dodge', 2, {
        goal: 'Now step out of his way',
        hint: 'Steer to one side and press {dodge} when he comes',
        good: a => a.dodge && !a.hit,
        yes: ['He ran past you', 'Now you are beside him and he is not looking'],
        no: 'Wait until he comes, then press {dodge}',
      }),
      {
        // the best answer of all, and the hardest: his own weight goes back into him
        id: 'clash',
        goal: 'Meet him head-on: attack at the last moment',
        n: c => [c.v.n || 0, 1],
        hint: 'When the sign beside his head turns yellow, press once: {attack}',
        nudge: [16, 'Red is too early. Wait for yellow, then one press. Several in a row don’t count'],
        mood: 'fight',
        enter: c => again(c),
        on: {
          hit: (c, d) => d.to === c.pl && !c.pl.dead && (c.pl.hp = Math.min(100, c.pl.hp + (d.dmg || 8) * 0.5)),
          parry(c, d) {
            if (d.who !== c.pl) return;
            c.v.n = 1;
            c.G.snd.chime?.('good');
          },
        },
        tick(c, dt) {
          const y = c.cast.young;
          keepUp(c, y, dt);
          return y.dead || c.v.n > 0;
        },
        mercy: 40,
      },
      {
        id: 'hook',
        goal: 'Hit him in the side',
        n: c => [c.v.n || 0, 3],
        hint: 'After he has missed you: {attack}. In the ribs it hurts more than on the antlers',
        enter: c => again(c),
        tick(c, dt) {
          const y = c.cast.young;
          keepUp(c, y, dt);
          return y.dead || (c.v.n || 0) >= 3;
        },
        on: {
          hit(c, d) {
            if (d.by !== c.pl || d.to !== c.cast.young) return;
            const y = c.cast.young,
              side = Math.abs(wrap(aimed(y, c.pl) - y.e.rig.yaw)) > 0.75 || /flank|rump|shoulder/.test(d.region || '');
            if (side || c.t > 35) c.v.n = (c.v.n || 0) + 1;
            else c.say('Against his forehead. Get beside him first');
          },
        },
        mercy: 80,
      },
      {
        id: 'win',
        goal: 'Drive him off',
        hint: 'Antlers locked: {attack} while the mark is in the yellow. An arrow means: steer that way as well',
        enter(c) {
          const y = c.cast.young;
          y.hp = Math.max(y.hp, y.max * 0.8);
          again(c);
        },
        tick(c, dt) {
          const y = c.cast.young;
          if (beaten(c, y)) return true;
          keepUp(c, y, dt, true);
          return false;
        },
        mercy: 150,
      },
    ],
    end(c) {
      const y = c.cast.young;
      y.sore = 60;
      return [
        {
          ...c.cast.shot(c.pl, { turn: 0.6, dist: 4.4, up: 1, time: 3.4 }),
          on: () => (y.dead || c.cast.leave(y), c.say(y.dead ? 'He will not get up. The cows have watched' : 'He runs. The cows have watched', 5)),
        },
        c.cast.shot(c.cast.cows()[0], { turn: 0.4, dist: 4, up: 1.1, time: 3 }),
      ];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'first',
    peace: true,
    name: 'The first cow',
    date: '24 September',
    line: 'One of them has left the herd bull. She is not looking for the next fight.',
    sky: 'golden',
    day: 0.4,
    mood: 'courtship',
    body: { hp: 100, food: 0.7, water: 0.6 },
    why: 'Not in front of her.',
    from: () => [-16, -22, 0.5],
    set(c) {
      const { cast, at } = c;
      cast.deal(0, cast.king);
      const l = cast.cows(); // the first of them is the one whose day has come
      cast.scatter(at.herd.x + 12, at.herd.z - 2, 7, l.slice(1));
      cast.place(cast.king, at.herd.x + 12, at.herd.z);
      cast.graze(cast.king);
      Object.assign(l[0], { lord: null, expecting: false, trust: 0.3, cool: 0 });
      cast.scatter(-4, 34, 1, [l[0]]);
      c.m.her = l[0];
      c.m.seen = [];
    },
    open: c => [c.cast.shot(c.m.her, { turn: 0.7, dist: 5.5, up: 1.1, fov: 32, time: 4.2 }), c.cast.shot(c.pl, { turn: 0.8, dist: 5, up: 1.2, time: 3 })],
    side: { text: 'win her without frightening her', last: true, done: (c, end) => end && !c.m.scared },
    steps: [
      {
        id: 'find',
        goal: 'A cow is calling somewhere. Find her',
        spot: c => (c.t > 75 ? { x: X(c.m.her), z: Z(c.m.her) } : null),
        hint: 'Listen. The mark at the top shows her for as long as she calls',
        enter(c) {
          c.v.w = 2;
          if (c.retry) c.cast.scatter(-4, 34, 1, [c.m.her]);
        },
        fail(c) {
          // struck down before he has even walked beside her: begin again, with her on her feet
          if (!c.m.her.dead) return null;
          Object.assign(c.m.her, { dead: false, gone: 0, hp: c.m.her.max, trust: 0.3, cool: 0 });
          c.G.wounds.clear?.(c.m.her);
          c.m.scared = true;
          return ['You have hurt her', 'Keep your antlers away from her. Walk beside her, and wait.'];
        },
        tick(c, dt) {
          const h = c.m.her;
          if ((c.v.w -= dt) < 0) {
            c.v.w = 6.5;
            c.G.herd.mind?.mew ? c.G.herd.mind.mew(h) : c.G.snd.mew?.(0, 0.6);
            c.S.calls = [{ x: X(h), z: Z(h) }];
            c.wait(3.2, () => (c.S.calls = []));
          }
          return c.d(h) < 15;
        },
      },
      {
        id: 'court',
        goal(c) {
          const h = c.m.her,
            sat = c.cast.sat;
          if (c.G.court.scene) return '';
          if (c.v.sat && c.cast.there(sat) && !beaten(c, sat)) return 'Drive the stray bull off before he takes her away';
          // what she does is seen first, and read a moment later
          const n = c.G.court.near?.(),
            suit = c.G.court.suit;
          if (!c.v.said || !suit || suit.all > 0.9)
            c.v.said = (n?.who === h && (HER[suit?.step] || HER[n.state])) || 'Walk up slowly, from behind and to one side';
          return c.v.said;
        },
        spot: c => ({ x: X(c.m.her), z: Z(c.m.her) }),
        k: c => c.G.court.stage?.(c.m.her) ?? c.v.k ?? 0,
        risk: c => c.v.risk || null,
        hint: 'Walk, don’t trot. Stay a few steps behind her, to one side',
        mood: 'courtship',
        hp: 0.9,
        from: c => [X(c.m.her) - 12, Z(c.m.her) - 9, 0.9],
        enter(c) {
          const h = c.m.her;
          c.G.near = true;
          if (c.retry) {
            c.cast.away(c.cast.sat);
            c.cast.scatter(-4, 34, 1, [h]);
            // whatever happened to her, this is another try and she is whole again
            Object.assign(h, { dead: false, gone: 0, hp: h.max, lord: null, cool: 0, courted: false, expecting: false });
            h.trust = Math.max(0.3, Math.min(h.trust || 0, 0.6));
            c.G.wounds.clear?.(h);
          }
        },
        on: {
          hit(c, d) {
            if (d.to === c.m.her && d.by === c.pl) c.v.struck = true;
          },
        },
        tick(c, dt) {
          const { cast, v, G } = c,
            s = cast.sat;
          // it is his choice which of them he follows
          const suit = G.court.suit;
          if (suit?.h && suit.h !== c.m.her && !suit.h.expecting) c.m.her = suit.h;
          const h = c.m.her,
            k = G.court.stage?.(h) ?? 0;
          if (c.n.courted) {
            G.near = false;
            return !G.court.scene;
          }
          if (h.mode === 'flee') c.m.scared = true;
          // running after her, or standing on her heels: she takes that for a while and no longer
          const d = c.d(h),
            rush = d < 16 && c.r.v > 3 && h.e.rig.v > 2.4 && suit?.step !== 'run',
            press = d < 2.4 && G.court.near?.()?.state !== 'stands for you' && !suit;
          v.chase = clamp((v.chase || 0) + (rush ? dt : press ? dt * 0.5 : -dt * 0.3), 0, 9);
          if (!G.court.begin) {
            // no manners to be had here: time spent near her has to do
            v.k = (v.k || 0) + (c.d(h) < 10 && c.d(h) > 2.5 && c.r.v < 2.4 ? dt / 24 : 0);
            if (v.k >= 1) {
              h.lord = c.pl;
              h.expecting = true;
              return true;
            }
          }
          if (Math.max(k, v.k || 0) > 0.5 && !c.m.sat) {
            c.m.sat = v.sat = true;
            cast.bring(s, X(h) + 24, Z(h) + 16);
            cast.go(s, h, 0, { v: 1.8, stop: 3.4, face: h });
            c.say('Another bull has smelled her');
          }
          // the music warms with her, is at its softest when the two touch, and stops being soft when somebody has to be driven off
          const m = v.sat && s.mode === 'fight' ? 'fight' : suit && suit.n && /touch|lean/.test(suit.step) ? 'tender' : 'courtship',
            loud = m === 'courtship' ? 0.35 + 0.5 * Math.round(k * 5) * 0.2 : 0.55;
          if (!G.court.scene && (m !== v.mood || loud !== v.loud)) G.snd.mood?.((v.mood = m), (v.loud = loud));
          if (v.sat && suit) suit.lost = suit.crowd = 0; // she waits while he sees to the other one, and does not mind him running
          if (suit?.step === 'near' && c.d(h) > 9 && (v.mew = (v.mew ?? 3) - dt) < 0) {
            // she comes back to him from wherever the fight has left her: heard, and marked at the top
            v.mew = 4.5;
            G.herd.mind?.mew(h, 1.3);
            c.S.calls = [{ x: X(h), z: Z(h) }];
            c.wait(2.6, () => (c.S.calls = []));
          }
          if (!v.sat && suit && suit.all > 1.5 && G.hud.mute > (suit.step === 'near' ? 5 : 8)) {
            const i = SEEN.findIndex((q, i) => q[0] === suit.step && !c.m.seen.includes(i));
            if (i >= 0) c.m.seen.push(i), c.say(SEEN[i][1], 5);
          }
          if (v.sat && cast.there(s)) {
            if (beaten(c, s)) {
              v.sat = false;
              v.risk = 0;
              cast.leave(s);
              c.say('He runs. She has seen it');
            } else if (s.mode !== 'fight') {
              if (c.d(s) < 9) {
                cast.fight(s);
                s.hp = Math.min(s.hp, s.max * 0.7);
              }
              v.risk = clamp((v.risk || 0) + (gap(s, h) < 6 ? dt / 14 : -dt / 20), 0, 1);
            }
          }
          h.cool > 20 && !v.sat ? (v.cold = (v.cold || 0) + dt) : (v.cold = 0);
          return false;
        },
        fail(c) {
          if (c.v.risk >= 1) return ['He has led her away', 'Drive him off before he reaches her.'];
          if (c.v.chase > 7 || c.v.cold > 3 || c.m.her.dead) {
            c.m.scared = true;
            if (c.v.struck) return ['You have hurt her', 'Keep your antlers away from her. Walk beside her, and wait.'];
            return ['She has had enough of you', 'Walk when she walks. Stand when she stands.'];
          }
          return null;
        },
      },
      {
        id: 'stay',
        loose: true,
        goal: c => (c.v.there ? 'Stand. She comes to you' : 'Walk towards the creek. She comes with you'),
        spot: c => (c.v.there ? null : c.v.on),
        hint: 'Keep to a walk. {bugle} calls her closer',
        mood: 'courtship',
        enter(c) {
          // she walks at his shoulder of her own accord (court-bond.js)
          c.G.near = true;
          c.cast.free(c.m.her);
          // not the whole way, if they have wandered far
          const p = c.at.south,
            k = Math.min(1, 22 / Math.max(c.to(p), 1));
          c.v.on = c.G.herd.nav.free(lerp(c.r.pos.x, p.x, k), lerp(c.r.pos.z, p.z, k));
        },
        tick(c, dt) {
          const { v } = c,
            h = c.m.her,
            b = h.bond;
          if (!v.there && c.to(v.on) < 6 && c.d(h) < 14 && c.t > 6) {
            v.there = c.t;
            if (b) b.next = 0;
            // her voice first, and then she comes
            c.G.herd.mind?.mew(h, 1.3);
            c.S.calls = [{ x: X(h), z: Z(h) }];
            c.wait(2.6, () => (c.S.calls = []));
          }
          if (!v.there) return false;
          // she would think about it for a while longer. Not this time
          v.still = c.r.v < 0.2 ? (v.still || 0) + 1 : 0;
          if (b && !b.P && !v.close && v.still > 20 && c.d(h) < 9 && /near|follow/.test(b.step)) Object.assign(b, { step: 'nuzzle', t: 14, n: 0, hum: false });
          // her cheek against his neck, for no reason but that she wants to
          if (b?.step === 'nuzzle' && b.n > 0 && !v.close) {
            v.close = c.t;
            c.G.snd.mood?.('tender', 0.6);
          }
          // and he can lean back
          c.offer =
            v.close && !v.lean && c.t > v.close + 1
              ? () => ({ verb: 'Lean against her', rank: 9, run: () => (v.lean = { t: 0, side: b?.P?.side ?? 1, turn: 14 }) })
              : null;
          if (v.lean) {
            if (!v.lean.t) c.G.herd.mind?.hum(h);
            v.lean.t += dt;
            c.pl.say?.say('lean', 1, null, v.lean);
          }
          return v.lean ? v.lean.t > 3 : v.close ? c.t > v.close + 5.5 : c.t > v.there + 18;
        },
        mercy: 90,
      },
    ],
    end: c => [{ ...c.cast.shot(c.m.her, { turn: 0.9, dist: 5.5, up: 1.2, time: 5, fov: 36 }), on: () => c.say('She stays with you', 5) }],
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'harem',
    name: 'Hold them',
    date: '28 September',
    line: 'The herd bull is busy with another one. His cows are standing about alone.',
    sky: 'clear',
    day: 1.6,
    wild: true,
    body: { hp: 100, food: 0.7, water: 0.7, stam: 1 },
    why: 'You can’t be everywhere. Drive one off, then go to the next.',
    fights: true,
    from: () => [2, 4, 0.8],
    set(c) {
      const { cast } = c,
        won = c.from && c.from !== 'gather' ? 4 : 1, // back after a break: the ones he had gathered
        l = (cast.deal(won, null), cast.cows());
      cast.scatter(6, 8, 4, l.slice(0, won));
      c.m.out = l.slice(1);
      if (won > 1) return;
      [
        [-10, 31],
        [24, -16],
        [25, 31],
        [-3, -28],
        [28, 8],
      ].forEach(([x, z], i) => c.m.out[i] && stray(c, c.m.out[i], x, z));
    },
    open: c => [c.cast.wide(2, 26, 10, 2, { up: 3, fov: 44, time: 4, slide: 3 }), c.cast.shot(c.pl, { turn: 0.8, dist: 5, up: 1.2, time: 3 })],
    side: { text: 'lose none of them', last: true, done: (c, end) => end && !c.m.lost },
    steps: [
      {
        id: 'gather',
        wild: false,
        goal: 'Bring three more cows to the first one',
        spot(c) {
          // the nearest who is not with him yet
          let b = null;
          for (const h of c.m.out) if (!home(c, h) && !h.dead && (!b || c.d(h) < c.d(b))) b = h;
          return b && { x: X(b), z: Z(b) };
        },
        n: c => [Math.min(3, c.m.out.filter(h => home(c, h)).length), 3],
        hint: 'Walk up behind her, slowly, until she gives in. Then lead her home',
        nudge: [50, 'If they run, you were too fast'],
        idle: ['Behind her and a little to one side: then she walks on', 'They stay where nobody hurries them', 'A cow on her own is easy prey. She knows it'],
        tick(c, dt) {
          if (!c.G.court.begin) for (const h of c.m.out) if (h.lord !== c.pl && c.d(h) < 3.5) (h.lord = c.pl), c.G.fire('cowjoin', { who: h });
          if ((c.v.w = (c.v.w || 0) - dt) < 0) {
            // the nearest of those who are still alone calls, and the mark at the top shows where
            c.v.w = 7;
            const l = c.m.out.filter(h => h.lord !== c.pl && !h.dead).sort((a, b) => c.d(a) - c.d(b));
            if (l[0] && !c.m.out.some(h => h.part && h.lord === c.pl)) {
              c.G.herd.mind?.mew(l[0], 1.3);
              c.S.calls = [{ x: X(l[0]), z: Z(l[0]) }];
              c.wait(3.2, () => (c.S.calls = []));
            }
          }
          rivalAtStray(c, dt);
          if (c.t > (c.v.own ??= 170)) {
            // Whoever can't get them to come is not left standing for ever, but nothing is given to him behind his back either:
            // one after the other they make up their minds and walk over by themselves
            c.v.own = c.t + 30;
            const h = c.m.out.filter(h => !h.dead && !h.away && !home(c, h) && h.mode !== 'flee').sort((a, b) => c.d(a) - c.d(b))[0];
            if (h) {
              c.v.self = true;
              if (h.lord !== c.pl) c.G.court.join?.(h);
              c.v.self = false;
              c.cast.go(h, c.cast.cows()[0], 0, { v: 1.7, stop: 5 });
              c.G.herd.mind?.mew(h, 1.3);
              c.say('One of them has made up her mind');
            }
          }
          for (const h of c.m.out)
            if (h.part && home(c, h)) {
              h.part = null;
              c.say('She stays with the others');
            }
          return c.m.out.filter(h => home(c, h)).length >= 3;
        },
        on: {
          cowjoin(c, d) {
            if (d.who === c.cast.cows()[0] || c.v.self) return;
            if (home(c, d.who)) return void c.say('She stays with the others');
            c.say('She comes along now. Lead her to the others');
            d.who.tail = true;
            c.cast.follow([d.who], 4);
          },
        },
        mercy: 330,
      },
      {
        // not every cow has to be asked. One of the three has watched him work and comes to her own conclusion
        id: 'second',
        peace: true,
        wild: false,
        when: c => !!c.G.court.begin && !!second(c),
        goal(c) {
          const suit = c.G.court.suit;
          if (c.G.court.scene) return '';
          if (!c.v.said || !suit || suit.all > 0.9)
            c.v.said = (suit?.h === c.v.her && (HER[suit.step] || HER[c.G.court.near?.()?.state])) || 'One of them keeps looking at you. Go to her';
          return c.v.said;
        },
        spot: c => ({ x: X(c.v.her), z: Z(c.v.her) }),
        k: c => c.G.court.stage?.(c.v.her) ?? 0,
        hint: 'She has watched you for days. She will not ask for much',
        mood: 'courtship',
        enter(c) {
          const h = (c.v.her = second(c));
          c.G.near = true;
          h.part = null;
          // she knows him: what a stranger has to prove is behind them
          Object.assign(h, { expecting: false, courted: false, cool: 0, trust: 0.73, drift: null, doubt: 0 });
          h.past = { at: c.G.time, plan: ['face', 'eat', 'pass'], did: ['face', 'eat'], touches: 0, tame: true, sour: false, whims: [], need: 1 };
          c.cast.free(h);
          c.cast.stand(h);
          c.G.herd.mind?.mew(h, 1.4);
        },
        tick(c, dt) {
          const { v, G } = c,
            h = v.her;
          if (h.part && c.d(h) < 9) {
            h.part = null;
            G.court.begin(h);
          }
          if (h.part && (v.w = (v.w ?? 5) - dt) < 0) {
            v.w = 7;
            G.herd.mind?.mew(h, 1.4);
          }
          if (c.n.courted) return !G.court.scene;
          if (h.dead || h.mode === 'flee' || h.cool > 8) return true;
          return false;
        },
        // she does not insist
        mercy: 75,
      },
      {
        id: 'hold',
        goal: c => (c.v.first ? 'Keep the other bulls away from your cows' : 'They have been seen. Two bulls are coming'),
        clock: c => Math.max(0, c.v.end - c.t),
        hint: c => `Gallop at a rival and he gives way. Keep at least ${c.G.level ? 'three' : 'two'} cows`,
        mood: 'tension',
        enter(c) {
          const { cast } = c,
            h = own(c)[0] || cast.cows()[0];
          c.v.end = [70, 90, 115][c.G.level ?? 1];
          c.G.near = false;
          for (const q of c.cast.cows()) if (q.lord === c.pl) q.expecting = true;
          if (c.retry) {
            // the cows he had, back in one place
            const n = Math.max(4, c.m.had || 4);
            cast.deal(n, null);
            cast.scatter(6, 8, 6, cast.cows().slice(0, n));
            cast.away(cast.sat);
            cast.away(cast.young);
          }
          c.m.had = own(c).length;
          c.v.home = { x: X(h), z: Z(h) };
        },
        from: () => [8, 2, 0.5],
        tick(c, dt) {
          const { cast, v } = c;
          const send = (h, side) => {
            const p = v.home,
              a = side + R(-0.3, 0.3);
            cast.bring(h, clamp(p.x + Math.sin(a) * 34, -18, 36), clamp(p.z + Math.cos(a) * 34, -50, 52));
            h.part = null;
            h.sore = 0;
            h.sat = { step: 'circle', t: 3, ang: null, turn: 1, call: 4, next: 7, cow: null };
          };
          if (c.t > 4 && !v.first) {
            v.first = true;
            send(cast.sat, 0.4);
            c.say('A stray bull circles your cows');
          }
          if (c.t > v.end * 0.42 && !v.second) {
            v.second = true;
            send(cast.young, 3.4);
            c.say('The young bull is back, on the other side');
          }
          if (c.t > v.end * 0.72 && !v.third) {
            v.third = true;
            for (const h of [cast.sat, cast.young]) if (!cast.there(h) || beaten(c, h)) h.dead || cast.place(h, X(h), Z(h)), send(h, R(0, 6));
            c.say('Both of them now');
          }
          if (own(c).length < c.m.had) c.m.lost = true;
          // nobody there and nobody straying: the next one does not wait for the clock
          const busy = [cast.sat, cast.young].some(h => cast.there(h) && !beaten(c, h)) || c.G.cows.some(h => h.drift);
          v.calm = busy ? 0 : (v.calm || 0) + dt;
          if (v.calm > 3 && c.t < v.end - 14 && v.second) {
            v.calm = 0;
            const h = R(0, 1) < 0.5 ? cast.sat : cast.young;
            if (!h.dead) {
              cast.place(h, X(h), Z(h));
              send(h, R(0, 6));
              c.say(h === cast.sat ? 'The stray bull tries again' : 'The young bull tries again');
            }
          }
          if (c.t > v.end - 9 && !v.last) {
            v.last = true;
            c.say('Not much longer. Keep them close');
          }
          if (c.t > (v.call ??= 8) && c.t < v.end - 4) {
            // they are heard before they come: that says where to look next
            v.call = c.t + 0.5;
            const b = [cast.sat, cast.young]
              .filter(h => cast.there(h) && !beaten(c, h) && h.mode !== 'fight' && !h.e.rig.mode)
              .sort((p, q) => c.d(q) - c.d(p))[0];
            if (b && b.e.rig.bugle() !== false) {
              v.call = c.t + R(6, 7.5);
              c.S.calls = [{ x: X(b), z: Z(b) }];
              c.wait(2.6, () => (c.S.calls = []));
            }
          }
          if (c.t > (v.next ??= 13)) {
            // one of them slips in, or a cow wanders off by herself
            v.next = c.t + 12;
            const far = own(c).sort((a, b) => c.d(b) - c.d(a))[0],
              b = [cast.sat, cast.young].filter(h => cast.there(h) && !beaten(c, h) && h.mode !== 'fight' && h.sat && !/slip|cut/.test(h.sat.step))[0];
            if (far && b) {
              Object.assign(b.sat, { step: 'slip', cow: far, t: 30 });
              far.thief = b;
              c.say('He is going for the one on the outside');
            } else if (far) far.doubt = 0.6;
          }
          // nobody is taken out of a fight in the middle of it
          return c.t >= v.end && (!c.pl.locked || c.t > v.end + 10);
        },
        // fewer than three is no harem
        fail: c => (own(c).length < (c.G.level ? 3 : 2) ? ['They went with the others', 'A cow you keep near you stays.'] : null),
      },
    ],
    end(c) {
      for (const h of [c.cast.sat, c.cast.young]) c.cast.there(h) && !h.dead && c.cast.leave(h);
      const n = own(c).length;
      return [
        {
          ...c.cast.wide(X(c.pl) - 9, Z(c.pl) - 7, X(c.pl), Z(c.pl), { up: 2, fov: 42, time: 4.6 }),
          on() {
            c.say(`${['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][n]} ${n === 1 ? 'cow is' : 'cows are'} yours tonight`, 5);
            c.S.sire(own(c));
            c.S.stats.held = n; // the chapters that follow count on them
          },
        },
      ];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'fog',
    name: 'The long night',
    date: '3 October',
    line: c => `The scarred bull came with the storm. Nobody could have held him. Your leg is torn, and your ${NUM[held(c)]} cows are gone.`,
    sky: 'storm',
    day: 2,
    mood: 'tension',
    body: { hp: 46, food: 0.5, water: 0.4, stam: 0.7 },
    why: 'He hears every step. Walk while he calls, stand when he is quiet.',
    from: () => [8, -8, -1.6],
    set(c) {
      const { cast, at, G, r } = c;
      c.m.had = held(c);
      cast.deal(c.m.had, null);
      for (const h of cast.cows()) cast.away(h);
      tear(c);
      cast.place(cast.scar, (at.pool.x + 8) / 2, 14);
      G.world.wind?.(1);
      r.lookAt = null;
    },
    open: c => [c.cast.shot(c.cast.scar, { turn: 0.6, dist: 4.6, up: 1, time: 3.8, fov: 32 }), c.cast.shot(c.pl, { turn: 1.2, dist: 4.6, up: 0.7, time: 3.8 })],
    side: { text: 'get through the night without the scarred bull hearing you', last: true, done: (c, end) => end && !c.m.stir },
    steps: [
      night('water', {
        goal: 'Get to the creek. Cold water will help the leg',
        spot: c => c.at.pool,
        hint: 'He listens. Walk while he calls, stand still when he is quiet',
        round: c => [
          { x: c.at.pool.x + 13, z: c.at.pool.z + 8 },
          { x: c.at.pool.x + 11, z: c.at.pool.z - 10 },
        ],
        done: c => c.to(c.at.pool) < 4.5,
      }),
      night('cool', {
        goal: 'Stand in the water',
        spot: c => ({ x: c.at.pool.x - 3, z: c.at.pool.z }),
        k: c => (c.v.cool || 0) / 11,
        hint: 'Stand still. The cold takes the swelling out of the leg',
        round: c => [
          { x: c.at.pool.x + 15, z: c.at.pool.z + 14 },
          { x: c.at.pool.x + 12, z: c.at.pool.z - 4 },
        ],
        done(c, dt) {
          if (c.G.world.water.depth(c.r.pos.x, c.r.pos.z) > 0.1 && c.r.v < 0.4) c.v.cool = (c.v.cool || 0) + dt;
          if (c.v.cool < 11 || !c.v.cool) return false;
          c.G.wounds.heal?.(c.pl, 0.45);
          c.G.needs.set({ hp: Math.min(100, c.pl.hp + 14) });
          c.say('The leg carries you a little better');
          return true;
        },
      }),
      night('rock', {
        goal: 'Find shelter behind the big rock',
        spot: c => c.at.cover,
        hint: 'He walks faster now. Let him pass, then go',
        round: c => [
          { x: c.at.cover.x * 0.6, z: c.at.cover.z * 0.6 + 6 },
          { x: (c.at.pool.x + c.at.cover.x) / 2 + 7, z: (c.at.pool.z + c.at.cover.z) / 2 },
          { x: c.at.pool.x + 12, z: c.at.pool.z + 6 },
        ],
        v: 1.7,
        done: c => c.to(c.at.cover) < 3.6,
      }),
      night('last', {
        goal: c => (c.G.needs.lying ? (c.v.pass && c.d(c.cast.scar) < 14 ? 'Don’t move' : 'Stay down until it gets light') : 'Lie down'),
        wants: 'Lie down',
        clock: c => Math.max(0, 28 - (c.v.down || 0)),
        hint: null,
        round: c => [
          { x: c.at.cover.x * 0.7, z: c.at.cover.z * 0.7 },
          { x: c.at.cover.x * 0.5 + 9, z: c.at.cover.z * 0.5 },
        ],
        done(c, dt) {
          const v = c.v,
            s = c.cast.scar;
          if (c.G.needs.lying) v.down = (v.down || 0) + dt;
          if (v.down > 3 && !v.a) (v.a = true), c.say('The rain covers your steps, and his');
          if (v.down > 14.5 && !v.wolf && c.G.wild) (v.wolf = true), howl(c, -40, -70, 'Wolves, a long way off');
          if (v.down > 24 && !v.b) (v.b = true), c.say('A grey line over the hills');
          if (v.down > 7 && !v.pass) {
            v.pass = true;
            c.say('Hooves. He is coming this way');
            c.cast.go(s, c.r.pos.x + 5, c.r.pos.z + 3, {
              v: clamp((c.d(s) - 4) / 9, 1.3, 2.6), // here before the night is over, wherever he was
              stop: 1.5,
              then: () => c.wait(3.5, () => c.S.step === 'last' && s.mode !== 'fight' && (c.say('He goes on'), c.cast.leave(s, 1.8))),
            });
          }
          if (v.pass && c.d(s) < 9) c.G.snd.heart?.(0.7);
          return v.down > 28;
        },
      }),
    ],
    end(c) {
      const { cast } = c;
      cast.away(cast.scar);
      c.sky('dawn', 0);
      return [
        {
          ...cast.shot(c.pl, { turn: 0.8, dist: 5, up: 0.9, time: 4.4 }),
          on() {
            c.G.needs.stop(true); // he takes his time this morning
            cast.deal(c.m.had, null);
            const p = c.r.pos,
              a = Math.atan2(-p.x, -p.z);
            cast.scatter(p.x + Math.sin(a) * 13, p.z + Math.cos(a) * 13, 5, cast.cows().slice(0, c.m.had));
          },
        },
        {
          ...cast.wide(c.at.cover.x * 0.86, c.at.cover.z * 0.86, c.at.cover.x * 0.5, c.at.cover.z * 0.5, { up: 1.8, fov: 40, time: 4.6 }),
          on: () => c.say('Morning. They have come looking for you', 5),
        },
      ];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'scar',
    name: 'The scarred bull',
    date: '6 October',
    line: c => `He is back, and he never comes from the front. Your ${NUM[held(c)]} cows are watching.`,
    sky: 'grey',
    day: 2.6,
    mood: 'tension',
    body: { hp: 100, food: 0.75, water: 0.7, stam: 1, sharp: 1 },
    why: 'He goes for the side and the legs. Keep your head towards him.',
    fights: true,
    from: () => [6, 4, 3.4],
    set(c) {
      const { cast } = c;
      cast.deal(held(c), null);
      cast.scatter(12, 14, 6);
      cast.scar.veiled = false;
      c.m.i = 0;
      const nav = c.G.herd.nav;
      c.m.signs = [
        { x: 3, z: -20, verb: 'Smell the blood', text: 'Blood and hair in the grass. Not his' },
        { x: c.at.rub.x + 2, z: c.at.rub.z + 2.4, verb: 'Smell the bark', text: 'Bark torn off higher than you can reach. An hour old' },
        { x: c.at.wallow.x + 9, z: c.at.wallow.z - 9, verb: 'Smell the ground', text: 'Fresh mud, still warm. He was lying here' },
      ].map(p => Object.assign(p, nav?.free(p.x, p.z)));
      c.m.deer = true;
    },
    others: c => ({ deer: { x: c.m.signs[2].x + 13, z: c.m.signs[2].z - 9 } }),
    open: c => [c.cast.wide(20, 26, 12, 14, { up: 1.5, time: 3.4 }), c.cast.shot(c.pl, { turn: 0.5, dist: 4.4, up: 1.2, time: 3.4 })],
    side: { text: 'let him run into the car', done: c => c.m.car },
    steps: [
      {
        id: 'signs',
        goal: 'He is close. Follow his signs',
        spot: c => c.m.signs[c.m.i],
        n: c => [c.m.i, 3],
        hint: 'Walk to the mark, then press {use}',
        enter(c) {
          c.offer = () => {
            const p = c.m.signs[c.m.i];
            return p && c.to(p) < 3.4
              ? {
                  verb: p.verb,
                  rank: 9,
                  run() {
                    c.m.i++;
                    c.say(p.text, 6);
                  },
                }
              : null;
          };
        },
        tick: c => c.m.i >= 3 && c.t > (c.v.t ??= c.t + 1.8),
      },
      DEER,
      {
        id: 'fight',
        goal: 'Don’t turn your back on him',
        hint: 'Hold {brace} to face him wherever he goes',
        mood: 'fight',
        hp: 0.85,
        from: c => [c.m.signs[2].x, c.m.signs[2].z],
        enter(c) {
          if (c.m.saw && !c.retry) {
            // found out before he was close: no blow from behind, and his heart is not in it
            const s = c.cast.scar;
            s.veiled = false;
            s.hp = s.max * 0.88;
            c.cast.fight(s, true);
            c.say('You saw him first. Now he has to come from the front', 5);
            return;
          }
          const { cast, r } = c,
            a = r.yaw + Math.PI + 0.35,
            o = c.G.herd.nav?.free(r.pos.x + Math.sin(a) * 17, r.pos.z + Math.cos(a) * 17) || { x: r.pos.x + Math.sin(a) * 17, z: r.pos.z + Math.cos(a) * 17 };
          cast.place(cast.scar, o.x, o.z, Math.atan2(r.pos.x - o.x, r.pos.z - o.z));
          c.G.snd.roar?.(1, 0, 1);
          cast.fight(cast.scar);
          c.say('Behind you');
          c.G.view.shake(0.3);
        },
        tick(c) {
          const s = c.cast.scar;
          stayMad(c, s);
          return s.dead || s.hp < s.max * 0.55;
        },
      },
      {
        id: 'gone',
        goal: 'He is going for your cows. Get between them',
        spot: c => ({ x: X(c.cast.scar), z: Z(c.cast.scar) }),
        risk: c => c.v.risk || null,
        mood: 'tension',
        from: c => [c.m.signs[2].x, c.m.signs[2].z],
        enter(c) {
          const s = c.cast.scar;
          if (s.dead) return;
          if (c.retry) c.cast.place(s, c.r.pos.x + 12, c.r.pos.z + 14);
          else c.cast.calm(s);
          c.say('He breaks off. He has seen your cows');
          const h = own(c)[0] || c.cast.cows()[0];
          c.v.her = h;
          c.cast.go(s, h, 0, { v: 4.2, stop: 3, face: h });
        },
        tick(c, dt) {
          const s = c.cast.scar;
          if (s.dead) return true;
          if (gap(s, c.v.her) < 7) c.v.risk = (c.v.risk || 0) + dt / 16;
          return c.t > 3 && c.d(s) < 8;
        },
        fail: c => (c.v.risk >= 1 ? ['He has scattered your cows', 'Don’t let him out of your sight.'] : null),
      },
      {
        id: 'finish',
        goal: 'Finish it',
        mood: 'fight',
        hint: 'Your cows are watching. Press {dodge} when he comes for your side',
        hp: 0.85,
        enter(c) {
          const s = c.cast.scar;
          if (s.dead) return;
          if (c.retry) c.cast.place(s, c.r.pos.x + 15, c.r.pos.z + 9);
          // on Hard he has far more to lose from the start, and this second fight must not go on for ever
          s.hp = s.max * (c.G.level === 2 ? 0.5 : 0.62);
          c.cast.fight(s);
          c.G.snd.roar?.(1, 0, 1);
        },
        tick(c) {
          const s = c.cast.scar;
          if (beaten(c, s)) return true;
          stayMad(c, s);
          return false;
        },
      },
    ],
    tick(c) {
      const s = c.cast.scar;
      if (c.cast.there(s) && s.mode === 'fight') {
        const p = c.G.car.group.position,
          hit = c.G.car.hits ?? 0;
        // his skull against the metal: the car has been hit and he was the one next to it
        if (hit > (c.m.hits ?? hit) && Math.hypot(X(s) - p.x, Z(s) - p.z) < 5) c.m.car = true;
        c.m.hits = hit;
      }
    },
    end(c) {
      const s = c.cast.scar;
      if (!s.dead) c.cast.leave(s, 3.2);
      return [
        {
          ...c.cast.shot(s, { turn: 2.5, dist: 6, up: 1.1, time: 4, creep: -0.2 }),
          on: () => c.say(s.dead ? 'He will not get up again' : 'He limps away. Nobody follows him', 5),
        },
        c.cast.shot(c.pl, { turn: 0.5, dist: 4, up: 1.1, time: 3.4 }),
      ];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'king',
    name: 'The herd bull',
    date: '9 October',
    line: c => `There is one bull left, and he has been waiting for you. You have ${NUM[held(c)]} cows to lose.`,
    sky: 'golden',
    day: 3.4,
    mood: 'tension',
    body: { hp: 100, food: 0.9, water: 0.85, stam: 1, sharp: 1 },
    why: 'He is heavier than you. Let him tire himself out before you push.',
    fights: true,
    from: c => [c.at.south.x + 34, 8, -1.2],
    set(c) {
      const { cast, at } = c;
      const n = held(c);
      cast.deal(n, cast.king);
      const l = cast.cows();
      cast.scatter(at.south.x + 36, 16, 6, l.slice(0, n));
      if (l.length > n) cast.scatter(at.south.x + 10, at.south.z + 12, 5, l.slice(n));
      cast.place(cast.king, at.south.x + 7, at.south.z, 1.4);
      cast.stand(cast.king);
    },
    open: c => [
      { ...c.cast.shot(c.cast.king, { turn: 0.55, dist: 5, up: 0.9, time: 5, fov: 32 }), on: () => c.cast.king.e.rig.bugle() },
      c.cast.shot(c.pl, { turn: -0.6, dist: 4.4, up: 1, time: 3.2 }),
    ],
    side: { text: 'beat him on the first try', last: true, done: (c, end) => end && !c.m.again },
    steps: [
      {
        id: 'roar',
        ...duel('king', 2, {
          first: 1.5,
          gap: 4.6,
          enter: (c, h) => (c.retry && c.cast.place(h, c.at.south.x + 7, c.at.south.z), c.cast.stand(h)),
          says: ['He turns to face you', 'He comes to meet you'],
        }),
      },
      {
        id: 'walk',
        ...parade(
          'king',
          c => [
            { x: c.at.south.x + 9, z: c.at.south.z - 22 },
            { x: c.at.south.x + 9, z: c.at.south.z + 6 },
          ],
          { v: 1.5, half: 'He measures you from the side. Stay level', late: 'He has waited long enough' },
        ),
        why: 'He was not ready to fight fair yet. Keep your distance while you walk.',
      },
      phase('one', 1, 0.7, { goal: 'Hold your ground', hint: 'Hold {brace} when he comes, then {attack}' }),
      phase('two', 0.7, 0.44, {
        goal: 'He is angry now. Don’t let him turn you',
        hint: 'He charges twice in a row. Press {dodge} again for the second one',
        says: 'He is bleeding. That makes him worse',
      }),
      phase('three', 0.44, 0, {
        goal: 'Wear him down, and push him into the creek',
        hint: 'He is tired. Lock antlers and push, or hit him in the side',
        says: 'He is breathing hard. So are you',
        creek: true,
      }),
    ],
    end(c) {
      const k = c.cast.king;
      if (!k.dead) c.cast.leave(k, 2);
      c.G.snd.mood?.('victory', 1);
      return [
        {
          ...c.cast.shot(k, { turn: 2.6, dist: 6.5, up: 1.4, time: 4.6, creep: -0.25 }),
          on: () =>
            c.say(
              k.dead
                ? 'He will not get up. The meadow is yours'
                : c.G.world.water.depth(X(k), Z(k)) > 0.05
                  ? 'He walks away through the water. He does not look back'
                  : 'He walks away. He does not look back',
              6,
            ),
        },
        { ...c.cast.shot(c.pl, { turn: 0.5, dist: 4.6, up: 0.9, time: 5.2 }), on: () => (c.r.stopAct?.(), c.r.bugle()) },
      ];
    },
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'snow',
    name: 'First snow',
    date: '21 October',
    line: 'The grass up here is finished. They look at you now.',
    sky: 'snow',
    day: 5,
    herd: true,
    body: { hp: 78, food: 0.45, water: 0.5, stam: 0.9, sharp: 0.5 },
    why: 'Not now. They still need you.',
    needs: c => cars(c) && wolves(c) && bear(c),
    // they have been feeding on the far side of the road, if there is any traffic to speak of
    from: c => (cars(c) ? ROAD.from(c) : [18, 22, 3.6]),
    set(c) {
      const { cast, G } = c;
      cast.deal(9, null);
      c.m.road = cars(c);
      if (c.m.road) cast.scatter(G.roadX(11) + 16, 11, 5);
      else cast.scatter(14, 16, 6);
      G.world.snow?.((c.m.snow = 0.15), 0);
      const meal = bear(c);
      if (meal) c.m.meal = G.herd.nav.free(7, -12);
      c.m.way = [
        meal ? AWAY : { x: 4, z: -4 },
        { x: -6, z: -25 },
        { x: c.at.north.x + 1, z: c.at.north.z },
        { x: far(G, c.at.north.x, c.at.north.z) - 9, z: c.at.north.z - 5 },
      ].map(p => G.herd.nav?.free(p.x, p.z) || p);
    },
    open: c => [
      c.m.road
        ? c.cast.wide(c.G.roadX(10) + 1, 24, c.G.roadX(10) + 15, 10, { up: 2.1, fov: 42, time: 4.4, slide: 3 })
        : c.cast.wide(4, 0, 14, 16, { up: 2.4, fov: 40, time: 4.4, slide: 3 }),
      c.cast.shot(c.pl, { turn: 0.9, dist: 4.6, up: 1.1, time: 3.4 }),
    ],
    others: c => void (c.m.meal && feast(c)),
    side: { text: 'bring every one of them', last: true, done: (c, end) => end && !c.m.lost },
    tick(c, dt) {
      if (!c.m.meal && c.i < 2 && bear(c)) {
        // it has come while he was already on his way, and its step is still to come
        c.m.meal = c.G.herd.nav.free(7, -12);
        c.m.way[0] = c.G.herd.nav.free(AWAY.x, AWAY.z);
        feast(c);
      }
      if (c.m.snow < 1) c.G.world.snow?.((c.m.snow = Math.min(1, c.m.snow + dt / 150)));
    },
    steps: [
      ROAD,
      lead('lead', 0, 'Lead them down to the trees', '{bugle} gathers them. Then walk ahead, and wait for the slow ones'),
      BEAR,
      { ...lead('trees', 1, 'On, before the snow gets deep', null), when: c => !c.m.meal },
      {
        id: 'stand',
        ...parade(
          'young',
          c => [
            { x: c.m.way[1].x - 9, z: c.m.way[1].z - 4 },
            { x: c.m.way[1].x + 10, z: c.m.way[1].z - 12 },
          ],
          {
            goal: 'The young bull stands in the way. Make him step aside',
            half: 'He remembers you',
            calls: true, // one call is enough for somebody who remembers it
            enter(c) {
              const y = c.cast.young,
                w = c.m.way[1];
              y.base = 84;
              c.cast.place(y, w.x - 6, w.z - 17, 0);
              y.e.rig.bugle();
              c.cast.stand(y);
              c.say('He has grown since September');
            },
          },
        ),
        hint: 'He knows your voice: {bugle}. Or walk beside him, a few steps apart',
        why: 'He is stronger now, and you are tired. Call, or walk beside him.',
      },
      {
        ...lead('creek', 2, 'Bring them to the creek', null),
        enter(c) {
          c.cast.follow(own(c), 6);
          const y = c.cast.young;
          if (c.cast.there(y) && !y.dead) {
            c.cast.leave(y, 2.4);
            c.say('He steps aside. This year he does');
          }
        },
      },
      lead('over', 3, 'Cross first. They will follow', 'Tomorrow there will be ice on it'),
      WOLVES,
      {
        id: 'bed',
        goal: 'Lie down among them',
        wants: 'Lie down',
        spot: c => (c.G.world.water.depth(c.r.pos.x, c.r.pos.z) > 0.02 ? c.m.way[3] : null), // not in the creek
        hint: null,
        k: c => (c.G.needs.lying ? c.G.needs.time / 7 : 0),
        enter(c) {
          c.v.w = 0;
        },
        tick(c) {
          if (!c.v.bed && c.G.needs.lying) {
            c.v.bed = true;
            for (const h of own(c)) h.e.rig.act?.('lie');
          }
          return c.G.needs.lying && c.G.needs.time > 7;
        },
      },
    ],
    end: c => [
      { ...c.cast.shot(c.pl, { turn: 0.8, dist: 5.4, up: 0.8, time: 5 }), on: () => c.say('It snows until morning', 6) },
      { ...c.cast.wide(c.r.pos.x + 13, c.r.pos.z + 10, c.r.pos.x, c.r.pos.z, { up: 3.2, aim: 0.6, fov: 38, time: 5.4 }) },
    ],
  },

  // ------------------------------------------------------------------------------------------------------------------------
  {
    id: 'june',
    peace: true,
    velvet: 1,
    name: 'Next June',
    date: '8 June',
    line: 'The snow is gone, the antlers are growing again, and there are more of you than before.',
    sky: 'june',
    day: 9,
    mood: 'june',
    body: { hp: 100, food: 0.7, water: 0.8, stam: 1, sharp: 0, mud: 0 },
    from: () => [-6, -8, 0.8],
    set(c) {
      const { cast, G } = c;
      G.idle = true;
      // as many calves as cows who were his in September
      const n = clamp(c.S.stats.sired || c.S.stats.cows, 1, 5);
      cast.deal(0, null);
      cast.scatter(12, 14, 6);
      c.S.sire(cast.cows(), n);
      // the meadow where they stand, and he is put at the edge of it
      const J = G.court.june?.(n);
      c.m.meadow = J?.x != null ? J : { x: 12, z: 14 };
      c.m.calves = J?.calves?.length ?? n;
      for (const h of G.cows) if (!h.calf) Object.assign(h, { lord: c.pl, expecting: true }); // nobody is courted in June
      c.S.stats.calves = c.m.calves;
    },
    open(c) {
      const { x, z } = c.m.meadow,
        a = toward({ x, z }, c.r.pos) + 0.7,
        k = kid(c);
      return [
        c.cast.wide(x + Math.sin(a) * 13, z + Math.cos(a) * 13, x, z, { up: 1.3, aim: 0.8, fov: 34, time: 4, slide: 3 }),
        // it calls, its mother answers, and he hears both
        k && {
          ...c.cast.shot(k, { turn: 0.8, dist: 3.6, up: 0.8, fov: 30, time: 3, aim: 'chest' }),
          on: () => {
            c.wait(0.5, () => c.G.herd.mind?.mew?.(k, 1.3));
            c.wait(2.2, () => (k.mother || c.cast.cows()[0]) && c.G.herd.mind?.mew?.(k.mother || c.cast.cows()[0], 1.3));
          },
        },
        c.cast.shot(c.pl, { turn: 0.8, dist: 5, up: 1.2, time: 2.8 }),
      ].filter(Boolean);
    },
    steps: [
      {
        id: 'see',
        goal: 'Go and see them',
        spot: c => {
          const h = fresh(c) || kid(c) || c.cast.cows()[0];
          return { x: X(h), z: Z(h) };
        },
        hint: 'Slowly. They have never seen you',
        on: {
          calfborn: (c, d) => (c.m.born = d.who),
        },
        tick(c, dt) {
          const h = fresh(c) || kid(c) || c.cast.cows()[0];
          if (c.d(h) < 9 && c.r.v < 1.6) c.v.near = (c.v.near || 0) + dt;
          if (c.m.born) return true;
          return c.v.near > (fresh(c) ? 14 : 7);
        },
        mercy: 90,
      },
      {
        // the first hour of a calf. All he should do is stand there. It is slower than anything else in the season, so the words go
        // with every step it takes, and once it is curious there is something he can do: a lowered head is less to be afraid of
        id: 'still',
        goal: c => (c.v.drunk > 5 ? 'Stand still. It will want to see you next' : HOUR[hour(c)][0]),
        k: c => (HOUR[hour(c)][1] + clamp((c.v.met || 0) / 5, 0, 1)) / 6,
        on: {
          calffed: c => (c.v.fed = true),
        },
        tick(c, dt) {
          const { v, m } = c,
            h = kid(c),
            k = m.born?.k,
            at = hour(c);
          if (k && at === 'up' && k.tries > (v.tries || 0)) {
            v.tries = k.tries;
            if (k.tries > 1) c.say(k.tries > 2 ? 'Once more' : 'Down again. That is how they all do it');
          }
          v.drunk = at === 'drink' ? (v.drunk || 0) + dt : 0;
          c.S.wants = at === 'look' ? 'Graze' : null;
          if (k && at === 'look') {
            // it stops and thinks it over at every few steps, and not for as long when his head is down
            if (c.G.needs.act === 'graze' && k.n === 0 && k.idleT > 0.25) k.idleT = 0.25;
            if (c.d(m.born) < 3) c.G.needs.stop();
            if (k.n === 0 && !v.halt && c.d(m.born) < 8) {
              v.halt = true;
              c.say('It stops, and thinks about it');
            }
          }
          // its mother talks to it all the while, and to him
          if (m.born?.mother && at !== 'up' && (v.hum = (v.hum ?? 4) - dt) < 0) {
            v.hum = R(5, 7);
            c.G.herd.mind?.hum?.(m.born.mother);
          }
          if ((!m.born || v.fed || c.n.calfmeet) && h && c.d(h) < 3.4 && c.r.v < 0.5) v.met = (v.met || 0) + dt;
          return v.met > 5;
        },
        mercy: 120,
      },
      {
        id: 'along',
        goal: 'Walk on a little, and look who comes',
        k: c => (c.v.way || 0) / 16,
        hint: 'Slowly, so that it can keep up',
        enter: c => (c.v.at = { x: c.r.pos.x, z: c.r.pos.z }),
        tick(c, dt) {
          const { v } = c,
            k = kid(c);
          if (c.r.v > 0.4 && c.r.v < 2.4 && (!k || c.d(k) < 12)) v.way = (v.way || 0) + c.r.v * dt;
          if (v.way > 6 && !v.told) {
            v.told = true;
            c.say(k && c.d(k) < 9 ? 'Short legs behind you' : 'Not so fast. It wants to come along');
            if (k) c.G.herd.mind?.mew?.(k, 1.1);
          }
          return v.way > 16;
        },
        mercy: 45,
      },
      {
        id: 'rest',
        goal: 'Nobody to fight today. Lie down',
        wants: 'Lie down',
        k: c => (c.G.needs.lying ? c.G.needs.time / 7 : 0),
        tick(c) {
          if (c.G.needs.lying && !c.v.low) {
            c.v.low = true;
            c.G.snd.mood?.('dawn', 0.6);
          }
          return c.G.needs.lying && c.G.needs.time > 7;
        },
        mercy: 50,
      },
    ],
    end: c => [c.cast.wide(c.r.pos.x + 9, c.r.pos.z - 7, c.r.pos.x, c.r.pos.z, { up: 1.2, fov: 36, time: 6, slide: 2 })],
    over(c) {
      c.S.done();
      const q = c.S.stats,
        names = { lf: 'left foreleg', rf: 'right foreleg', lh: 'left hind leg', rh: 'right hind leg' };
      c.G.hud.sums(
        'One rut',
        'From the first frost to the first snow, and what came of it.',
        [
          ['Calves', String(q.calves ?? 0)],
          ['Cows won', String(q.cows)],
          ['Rivals beaten', String(q.won)],
          ['Beaten yourself', q.falls === 0 ? 'never' : q.falls === 1 ? 'once' : q.falls + ' times'],
          ['Scars', q.scars.length ? q.scars.map(s => names[s] || s).join(', ') : 'none'],
          ['Extras done', `${q.extras.length} of ${CHAPTERS.filter(h => h.side).length}`],
          ['Things found', `${q.finds.length} of 6`],
          ['Time', Math.max(1, Math.round(q.time / 60)) + ' minutes'],
        ],
        'Free roam',
      );
    },
  },

  ROAM,
];

// ---- longer pieces of the steps above

function cast_face(c, h) {
  if (c.retry) c.cast.place(h, c.at.herd.x - 5, c.at.herd.z - 7);
  c.cast.stand(h);
}
// one thing to learn in a fight: n times, however long it takes
function lesson(id, want, o) {
  return {
    id,
    goal: o.goal,
    hint: o.hint,
    n: c => [c.v.n || 0, want],
    mood: 'fight',
    enter: c => again(c),
    on: {
      dodge: c => (c.v.dodged = c.t),
      // he is learning: a mistake here costs half
      hit: (c, d) => d.to === c.pl && !c.pl.dead && (c.pl.hp = Math.min(100, c.pl.hp + (d.dmg || 8) * 0.5)),
    },
    tick(c, dt) {
      const y = c.cast.young,
        a = charge(c, y);
      if (a) {
        if (o.good(a)) {
          c.v.n = (c.v.n || 0) + 1;
          c.say(o.yes[Math.min(c.v.n, o.yes.length) - 1]);
          c.G.snd.chime?.('good');
        } else if (a.hit || a.lock) c.hint(o.no);
      }
      keepUp(c, y, dt);
      return y.dead || (c.v.n || 0) >= want;
    },
    mercy: 75,
  };
}
// the young bull comes back for more, and rests him when he is badly hurt
function again(c) {
  const y = c.cast.young;
  if (c.retry) c.cast.place(y, c.r.pos.x + 9, c.r.pos.z + 5);
  if (!y.dead) c.cast.fight(y, c.t < 1 && c.S.step === 'brace');
}
function keepUp(c, y, dt, last) {
  if (!last && !y.dead && y.hp < y.max * 0.55) {
    // he learns as well: hurt, he shakes himself and comes back
    y.hp = y.max * 0.55;
    if (y.mode === 'flee') {
      c.cast.calm(y);
      c.say('He shakes his head and turns round again');
    }
  }
  if (y.mode !== 'fight' && !y.locked && !y.dead) {
    if (c.pl.hp < 38 && !last) {
      if (!c.v.rest) {
        c.v.rest = c.t;
        c.say('He waits. Get your breath back');
        c.cast.stand(y);
      }
      c.pl.hp += 7.2 * dt;
      c.G.needs.set({ hp: c.pl.hp });
      if (c.t - c.v.rest < 7) return;
      c.v.rest = 0;
    }
    c.cast.fight(y);
  } else if (c.pl.hp < 30 && !last && !y.locked && y.e.rig.mode !== 'attack') c.cast.calm(y);
}
// a rival who has a reason to fight does not lose interest after a minute
function stayMad(c, h) {
  h.fought = 0;
  if (h.duel) h.duel.again = 0;
  if (!h.dead && h.mode !== 'fight' && !h.locked && h.e.rig.mode !== 'hurt') c.cast.fight(h);
}
// He has lost, and knows it. He goes back step by step in front of the one who comes after him, until his hooves are in the water
function backs(c, k, dt) {
  const { v } = c,
    W = c.G.world.water,
    wet = W.depth(X(k), Z(k)) > 0.12;
  if (!v.back || k.mode !== 'graze' || !k.part) {
    // the creek runs along the west side: straight across from where he stands
    const z = clamp(Z(k), -34, 40);
    let x = X(k);
    while (x > -60 && W.depth(x, z) < 0.2) x -= 0.5;
    v.back ??= x > -60 ? { x: x - 0.6, z } : { x: c.at.south.x - 2, z: c.at.south.z };
    c.cast.calm(k);
    k.hp = Math.max(k.hp, k.max * 0.05);
    c.cast.go(k, v.back.x, v.back.z, { v: 3, stop: 0.8, face: c.pl });
    v.walk = k.part;
    k.part = (h, dt, ctx) => (v.on ? v.walk(h, dt, ctx) : null);
  }
  k.sore = 30;
  k.since = 0; // he does not come back for more
  k.by = c.pl;
  // he stands and blows until somebody comes for him, and does not wait for ever
  v.on = c.d(k) < 11 || c.t > v.gives + 9;
  v.wet = wet ? (v.wet || 0) + dt : 0;
  return v.wet > 0.5 || c.t > v.gives + 40;
}
// one round of the last fight, down to a share of his health. Between rounds both draw breath
function phase(id, from, to, o) {
  return {
    id,
    goal: c => (c.v.pause > 0 ? 'Draw breath' : c.v.gives ? 'He gives way. Drive him into the creek' : o.goal),
    spot: c => (o.creek && !(c.v.pause > 0) ? c.at.south : null),
    hint: o.hint,
    mood: 'fight',
    hp: 0.8,
    on: {
      // the last blow does not kill him. It ends his autumn
      hit(c, d) {
        const k = c.cast.king;
        if (o.creek && d.to === k && d.by === c.pl && k.hp <= 0) k.hp = k.max * 0.05;
      },
    },
    from: c => [c.at.south.x + 14, c.at.south.z - 6, -1.2],
    enter(c) {
      const k = c.cast.king;
      if (c.retry) {
        c.m.again = true;
        c.cast.place(k, c.at.south.x + 5, c.at.south.z);
      }
      k.hp = k.max * from;
      k.fresh = true;
      c.v.pause = o.says ? 4.5 : 0;
      if (o.says) {
        c.say(o.says, 5);
        const a = aimed(c.pl, k),
          x = o.creek ? c.at.south.x + 2 : X(k) + Math.sin(a) * 7,
          z = o.creek ? c.at.south.z : Z(k) + Math.cos(a) * 7;
        c.cast.calm(k);
        c.cast.go(k, x, z, { v: 2.6, stop: 1.5, face: c.pl, then: () => k.e.rig.bugle() });
      } else c.cast.fight(k, !c.m.late);
    },
    tick(c, dt) {
      const k = c.cast.king;
      if (c.v.pause > 0) {
        if ((c.v.pause -= dt) <= 0) c.cast.fight(k);
        return false;
      }
      if (k.dead) return true;
      if (c.v.gives) return backs(c, k, dt);
      if (to > 0) {
        if (k.hp <= k.max * to) return true;
      } else if (beaten(c, k)) {
        c.v.gives = c.t;
        c.say('He gives way. Stay on him', 5);
        return backs(c, k, dt);
      }
      stayMad(c, k);
      return false;
    },
  };
}
// while he gathers them somebody else finds one. The longer the stranger stands with her, the further he takes her
function rivalAtStray(c, dt) {
  const { cast, v } = c,
    b = cast.sat;
  if (!v.her && c.t > 30) {
    const l = c.m.out.filter(h => h.lord !== c.pl && !h.dead).sort((p, q) => c.d(q) - c.d(p));
    if (!l.length) return;
    v.her = l[0];
    cast.bring(b, X(v.her) * 1.4, Z(v.her) * 1.4);
    b.hp = b.max * 0.7;
    cast.go(b, v.her, 0, { v: 1.8, stop: 3, face: v.her });
    c.say('A stray bull has found one of them');
    return;
  }
  if (!v.her || v.off || !cast.there(b)) return;
  if (beaten(c, b)) {
    v.off = true;
    cast.leave(b);
    c.say('He leaves her to you');
  } else if (b.mode !== 'fight' && b.part) {
    const d = c.d(b);
    if (d < 13 && c.r.v > 6) {
      v.off = true;
      cast.leave(b);
      c.say('He gives way. A bull at a gallop is enough for him');
    } else if (d < 6) cast.fight(b);
  }
}
// the one who comes to him: his, close by, and not the first. The warm ones before the shy ones
const second = c => {
  const [first, ...l] = c.cast.cows();
  return l
    .filter(h => h.lord === c.pl && !h.dead && !h.away && !c.G.court.sired?.includes(h) && gap(h, first) < 22)
    .sort((a, b) => (b.warm || 0) - (a.warm || 0))[0];
};
// she is his, and near his first cow
const home = (c, h) => h.lord === c.pl && gap(h, c.cast.cows()[0]) < 17;
// a cow on her own who can be driven to the others
function stray(c, h, x, z) {
  c.cast.scatter(x, z, 1, [h]);
  Object.assign(h, { lord: null, expecting: true, doubt: 0.75, courted: false });
}
// the other bank of the creek
function far(G, x, z) {
  let q = x - 2;
  while (q > -60 && G.world.water.depth(q, z) > 0.02) q -= 0.25;
  return q;
}
// the leg he hurt in the storm
function tear(c) {
  const { G, pl, r } = c,
    p = r.P[r.ix.mcarL] || r.P[r.ix.radL];
  if (p && G.wounds.add) G.wounds.add(pl, p.clone(), p.clone().set(-Math.cos(r.yaw), 0, Math.sin(r.yaw)), 0.85);
  else if (r.hurt) r.hurt.lf = 0.7;
}
// a stretch of the night. He walks his round in the dark and listens; his own calls drown every step
function night(id, o) {
  return {
    id,
    goal: c => (c.cast.scar.mode === 'fight' ? 'He has you. Get away from him' : typeof o.goal === 'function' ? o.goal(c) : o.goal),
    spot: o.spot,
    wants: o.wants,
    k: o.k,
    clock: o.clock,
    hint: o.hint,
    hp: 0.5,
    risk: c => c.v.risk || 0,
    enter(c) {
      const s = c.cast.scar,
        p = o.round(c);
      c.v.round = () => c.cast.patrol(s, p, { v: o.v || 1.35, wait: 3 });
      if (c.retry || !c.cast.there(s) || c.d(s) > 45) c.cast.place(s, p[0].x, p[0].z);
      c.v.round();
      c.v.call = 5;
      // he can't see far in this
      s.veiled = true;
    },
    tick(c, dt) {
      const s = c.cast.scar,
        v = c.v,
        loud = s.e.rig.mode === 'bugle';
      if (c.cast.there(s) && s.mode !== 'fight' && (v.call -= dt) < 0) {
        s.e.rig.stopAct?.();
        if (s.e.rig.v < 2 && s.e.rig.bugle() !== false) {
          v.call = 9.5;
          c.S.calls = [{ x: X(s), z: Z(s) }];
          c.wait(4.8, () => (c.S.calls = []));
        } else v.call = 0.6;
      }
      if (c.cast.there(s))
        v.risk = wary(c, s, dt, {
          range: 11,
          cone: 0.9,
          ear: loud ? 0.05 : 1.15,
          lost: 22,
          warn: 'He has stopped. Stand still',
          seen: 'He has found you. Get away',
          back: v.round,
        });
      else v.risk = 0;
      if (v.risk >= 1) c.m.stir = true;
      return o.done(c, dt) && s.mode !== 'fight';
    },
    mercy: o.wants ? 160 : 130,
  };
}
// the cows follow him to the next place
function lead(id, i, goal, hint) {
  return {
    id,
    goal,
    hint,
    spot: c => c.m.way[i],
    n(c) {
      const l = own(c);
      return [l.filter(h => Math.hypot(X(h) - c.m.way[i].x, Z(h) - c.m.way[i].z) < 19).length, l.length];
    },
    enter: c => c.cast.follow(own(c), 6),
    tick(c, dt) {
      const w = c.m.way[i],
        l = own(c);
      trail(c, dt, l);
      if (l.length < (c.m.all ??= l.length)) c.m.lost = true;
      if (l.some(h => h.tail === false) && c.t > (c.v.told || 0)) {
        c.v.told = c.t + 25;
        c.say('One of them has stopped. Call her, or go back for her');
      }
      return c.to(w) < 8 && l.filter(h => Math.hypot(X(h) - w.x, Z(h) - w.z) < 19).length >= Math.ceil(l.length * 0.8);
    },
    mercy: 130,
  };
}
// good grass near the creek, and another patch once this one is eaten down
function pasture(c) {
  const p = c.at.pool,
    food = c.G.world.forage || (() => 1),
    old = c.m.pasture;
  if (old && (c.t < c.m.look || food(old.x, old.z) > 0.3)) return old;
  c.m.look = c.t + 3;
  let best = { x: p.x + 7, z: p.z + 5 },
    most = -9;
  for (let x = 3; x <= 15; x += 1.5)
    for (let z = -4; z <= 14; z += 1.5) {
      const q = { x: p.x + x, z: p.z + z },
        k = food(q.x, q.z) - 0.02 * c.to(q);
      if (k > most) {
        most = k;
        best = q;
      }
    }
  return (c.m.pasture = best);
}
// how far the one born this morning has come, what to do meanwhile, and how much of its hour is over
const HOUR = {
  up: ['Leave it room. It is trying to get up', 0],
  walk: ['It stands. Leave it room, its legs go where they like', 1],
  seek: ['It is looking for milk. Leave it room', 2],
  drink: ['It has found the milk. Let it drink', 3],
  look: ['It wants to know who you are. Put your head down', 4],
  meet: ['Stand still', 5],
};
function hour(c) {
  const k = c.m.born?.k;
  if (!k || c.n.calfmeet) return c.n.calfmeet || (c.v.met || 0) > 0.3 ? 'meet' : 'look';
  if (k.fresh) return /lies|again|up/.test(k.fresh.step) ? 'up' : k.fresh.step === 'seek' ? 'seek' : 'walk';
  return k.first ? 'drink' : (c.v.met || 0) > 1 ? 'meet' : 'look';
}
// the one born this morning, as long as it has everything still to learn
const fresh = c => c.G.cows.find(h => h.calf && !h.away && h.k?.fresh);
const kid = c => {
  let b = null;
  for (const h of c.G.cows) if (h.calf && !h.away && (!b || c.d(h) < c.d(b))) b = h;
  return b;
};
