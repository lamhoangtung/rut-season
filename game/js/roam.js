// Free roam: the same meadow without a script. Every day another rival tries his luck, each a little better than the last, and
// the score counts what the bull holds together until he has been beaten three times. The four rivals keep their names, their habits
// and the scars he gave them, every day has a task of its own, and a season that was put away goes on where it was.
import { clamp } from './elk-math.js';
import { X, Z, aimed } from './roles.js';

const DAY = 140, // seconds
  BEST = 'rut-season-best', // normal. The other two levels have their own
  SAVE = 'rut-roam-1',
  TASK = 40, // points for the task of the day
  LEVELS = ['easy', 'normal', 'hard'],
  SKIES = ['clear', 'grey', 'fog', 'clear', 'storm', 'dawn', 'snow'];
// what each of the four is called: when he comes for the first time, and from then on. Whoever dies or has had enough makes room for the next name
const NAMES = {
  young: [
    ['A pale young bull', 'The pale bull'],
    ['A bull with one brow tine', 'The bull with one brow tine'],
    ['A young bull from the ridge', 'The bull from the ridge'],
  ],
  sat: [
    ['A stray bull', 'The stray bull'],
    ['A bull from the burn', 'The bull from the burn'],
    ['A bull with a split ear', 'The bull with the split ear'],
  ],
  scar: [
    ['A scarred bull', 'The scarred bull'],
    ['A bull from across the road', 'The bull from across the road'],
    ['A bull with a dark coat', 'The dark bull'],
  ],
  king: [
    ['An old herd bull', 'The old herd bull'],
    ['A heavy bull', 'The heavy bull'],
    ['A bull from the high valley', 'The bull from the high valley'],
  ],
};
// how each of them fights, taken from his plans in rival-mind.js
const HABIT = {
  young: 'He charges, and he swings wide',
  sat: 'He stabs first, then he swings',
  scar: 'He only pretends, and then he swings',
  king: 'He charges, and he goes low',
};
const LOST = {
  shed: 'find the antler in the grass',
  bed: 'find the bed of the other cows',
  fence: 'smell the wire at the fence',
  car: 'look into the car',
  stone: 'smell the biggest rock',
  road: 'smell the road',
};

// ---- what is kept
const read = k => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, x) => {
  try {
    if (x == null) localStorage.removeItem(k);
    else localStorage.setItem(k, x);
  } catch {
    /* nothing can be kept here */
  }
};
const best = (x, l = 1) => {
  const k = l === 1 ? BEST : BEST + '-' + LEVELS[l],
    b = +read(k) || 0;
  if (x > b) write(k, x);
  return Math.max(b, x || 0);
};
// the season that was put away, or null
export const kept = () => {
  try {
    const q = JSON.parse(read(SAVE) || 'null');
    return q?.v === 1 && q.day >= 1 && q.falls < 3 ? q : null;
  } catch {
    return null;
  }
};
export const forget = () => write(SAVE, null);
function keep(c) {
  const { m, pl } = c;
  write(
    SAVE,
    JSON.stringify({
      v: 1,
      level: m.level,
      day: m.day,
      clock: Math.round(m.clock),
      points: Math.round(m.points),
      n: m.n,
      falls: m.falls,
      cows: own(c),
      tasks: m.tasks,
      task: m.task,
      foes: m.foes,
      finds: c.S.stats.finds,
      hp: Math.round(pl.hp),
      food: +pl.food.toFixed(2),
      water: +pl.water.toFixed(2),
    }),
  );
}
const own = c => c.G.cows.filter(h => h.lord === c.pl && !h.dead && !h.away && !h.calf).length;
const score = c => Math.round(c.m.points || 0);
const herd = n => (n ? n + (n === 1 ? ' cow' : ' cows') + ' with you' : 'No cows yet');

// ---- a task for every day. They take turns, and whatever cannot be done today is left out
const TASKS = [
  { id: 'cow', text: () => 'win a cow', can: c => own(c) < 6 },
  { id: 'keep', text: () => 'lose no cow', can: c => own(c) > 0, evening: (c, t) => own(c) >= t.had },
  { id: 'voice', text: () => 'send a rival away with your voice' },
  { id: 'marks', text: () => 'leave your scent in three places', need: 3 },
  { id: 'clean', text: () => 'beat a rival without being hit' },
  { id: 'find', text: c => LOST[Object.keys(LOST).find(k => !c.S.stats.finds.includes(k))], can: c => c.S.stats.finds.length < 6 },
  { id: 'walk', text: () => 'walk beside a rival until he gives way' },
  { id: 'turn', text: () => 'throw one blow back at a rival' },
];
function morning(c) {
  const { m } = c;
  let q = null;
  for (let i = 0; i < TASKS.length && !q; i++) {
    const t = TASKS[(m.turn = (m.turn ?? -1) + 1) % TASKS.length];
    if (!t.can || t.can(c)) q = t;
  }
  m.task = { id: q.id, text: q.text(c), need: q.need || 1, n: 0, had: own(c), found: c.S.stats.finds.length, turn: m.turn, done: false };
  m.marks = [];
}
function done(c, id) {
  const t = c.m.task;
  if (!t || t.done || t.id !== id || ++t.n < t.need) return;
  t.done = true;
  c.m.points += TASK;
  c.m.tasks++;
  c.say(`Done: ${t.text}. ${TASK} points`, 5);
  c.G.snd.chime?.('extra');
}
// three places, not three times the same one
const fresh = c => c.m.marks.every(p => Math.hypot(p[0] - c.r.pos.x, p[1] - c.r.pos.z) > 12);
const scents = c => {
  const { m, pl, r, G } = c;
  return (
    m.task?.id === 'marks' &&
    !m.task.done &&
    pl.food > 0.35 &&
    pl.water > 0.35 &&
    G.world.water.depth(r.pos.x, r.pos.z) < 0.02 &&
    fresh(c) &&
    !G.cows.some(h => !h.away && !h.dead && c.d(h) < 9)
  );
};
const today = c => {
  const t = c.m.task;
  return !t || t.done ? '' : `Today: ${t.text}${t.need > 1 && t.n ? `, ${t.n} of ${t.need}` : ''}`;
};

// ---- rivals. The four bulls take turns, and come back stronger
const foe = (c, h) => c.m.foes[h?.role];
function rival(c, n) {
  const { cast, G, m } = c,
    k = ['young', 'sat', 'scar', 'king'][n < 2 ? n : n % 4],
    h = cast[k],
    f = (m.foes[k] ??= { i: 0, met: 0, won: 0, lost: 0, scars: [] }),
    up = 1 + 0.06 * n;
  if (cast.there(h) && !h.dead) return null;
  const a = Math.random() * 6.28,
    x = clamp(c.r.pos.x + Math.sin(a) * 46, -20, 36),
    z = clamp(c.r.pos.z + Math.cos(a) * 46, -52, 52),
    name = NAMES[k][f.i % NAMES[k].length];
  h.base = Math.round({ king: 125, scar: 100, sat: 90, young: 72 }[k] * up);
  h.name = name[1];
  cast.bring(h, x, z);
  h.hp = h.max;
  h.part = null;
  h.sore = 0;
  // what he got last time can still be seen
  for (const q of f.scars) G.wounds.scar?.(h, q, 0.55);
  h.e.rig.bugle?.();
  c.say(!f.met ? `${name[0]} has come into the meadow` : `${name[1]} is back. ${f.lost ? 'Last time he put you down' : HABIT[k] + ', remember?'}`, 5);
  f.met++;
  f.hit = null;
  f.hurt = false; // has he hit the player today?
  come(c, h);
  return h;
}
// he goes, and is not the same when he comes back
function part(c, h, won) {
  const f = foe(c, h);
  if (!f) return;
  if (won) {
    f.won++;
    if (f.hit) f.scars = [...f.scars.filter(q => q !== f.hit), f.hit].slice(-3);
  }
  if (h.dead || f.won >= 3) c.m.foes[h.role] = { i: f.i + 1, met: 0, won: 0, lost: 0, scars: [] };
}

// ---- three ways to meet him: answer his calls until he has heard enough, walk beside him until he gives way, or fight
const WALK = {
  far: 'Walk up beside him',
  behind: 'Catch up with him',
  ahead: 'Let him come level',
  close: 'Not so close',
  turned: 'Walk the way he walks',
};
function come(c, h) {
  c.m.way = { h, on: 'come', n: 0, w: 1.5, s: 0, t: 0, cross: 0, P: null };
  near(c, h);
}
// he comes within calling distance and stands there, facing the player
const near = (c, h) => c.cast.go(h, c.pl, { v: 1.8, stop: 15, face: c.pl });
function end(c) {
  c.m.way = null;
  c.S.calls = [];
}
function gives(c, h, points, words, id) {
  c.m.points += points;
  c.m.next = Math.max(c.m.next, 22);
  end(c);
  part(c, h, false);
  c.cast.leave(h, 3);
  c.say(`${h.name} ${words}. ${points} points`, 5);
  c.G.snd.chime?.('step');
  done(c, id);
}
function meet(c, dt) {
  const { m, cast, G } = c,
    W = m.way,
    h = W?.h;
  if (!W) return;
  if (!cast.there(h) || h.mode === 'fight' || h.mode === 'flee' || h.locked) return end(c);
  const d = c.d(h),
    called = c.n.bugle > (W.seen || 0) && c.last.bugle?.who === c.pl;
  if (c.n.bugle) W.seen = c.n.bugle;
  else W.seen = 0;
  if (!G.court?.suit) W.t += dt; // he does not break into a courtship
  W.s += dt;
  W.w -= dt;
  W.cross = Math.max(0, W.cross - dt / 40);
  if (!m.told && d < 26 && !c.G.view.busy) {
    m.told = true;
    c.hint('Three ways to be rid of him: answer his calls with {bugle}, walk beside him, or fight', 12);
  }
  // beside each other
  if (W.P) {
    if (h.part == null) W.P = null;
    else if (W.P.near >= 1) {
      end(c);
      cast.fight(h);
      return c.say('Too close. He takes it as a challenge');
    } else if (W.P.k >= 1) return gives(c, h, 20, 'gives way', 'walk');
    else if (d > 22) {
      W.P = null;
      W.on = 'come';
      near(c, h);
    } else {
      if (W.P.k > 0.5 && !W.half) {
        W.half = true;
        c.say('He looks across at you. Keep going');
      }
      if (W.t > 100) return tired(c, h);
      return;
    }
  } else if (d < 9 && c.r.v > 0.3 && c.r.v < 5 && !c.r.mode) {
    // whoever walks up to him is measured: he walks along slowly, across the line between them
    const a = aimed(h, c.pl) + 1.57,
      s = Math.hypot(X(h) + Math.sin(a) * 24 - 6, Z(h) + Math.cos(a) * 24) < Math.hypot(X(h) - Math.sin(a) * 24 - 6, Z(h) - Math.cos(a) * 24) ? 1 : -1,
      p = (u, v) => ({ x: clamp(X(h) + Math.sin(a) * u * s + Math.cos(a) * v, -24, 33), z: clamp(Z(h) + Math.cos(a) * u * s - Math.sin(a) * v, -50, 50) });
    W.P = cast.parade(h, [p(24, 0), p(24, 20), p(0, 20), p(0, 0)], 1.4);
    c.S.calls = [];
    W.on = 'walk';
    return;
  }
  if (W.on === 'walk') {
    W.on = 'come';
    near(c, h);
  }
  if (W.on === 'come') {
    if (h.there || d < 17) {
      W.on = 'wait';
      W.w = 1.5;
    }
  } else if (W.on === 'wait' && W.w < 0) {
    h.e.rig.stopAct?.();
    if (h.e.rig.bugle() !== false) {
      W.on = 'call';
      W.s = 0;
      W.seen = (c.n.bugle || 0) + 1; // his own call is not an answer
      c.S.calls = [{ x: X(h), z: Z(h) }];
    } else W.w = 0.5;
  } else if (W.on === 'call') {
    if (called) {
      W.cross += 0.4;
      W.on = 'wait';
      W.w = 4.5;
      c.S.calls = [];
      c.say('You called over him. Let him finish');
    } else if (W.s > 3.2) W.on = 'answer';
  } else if (W.on === 'answer') {
    if (called) {
      W.n++;
      W.on = 'wait';
      W.w = 5.4;
      c.S.calls = [];
      if (W.n >= 3) return gives(c, h, 10, 'has heard enough and goes', 'voice');
      c.say(['He heard you', 'He is listening'][W.n - 1]);
    } else if (W.s > 9.5) {
      W.on = 'wait';
      W.w = 2.5;
      c.S.calls = [];
    }
  }
  if (W.cross >= 1 || W.t > 45 + 15 * W.n) tired(c, h);
}
function tired(c, h) {
  end(c);
  c.cast.fight(h, true);
  c.say('He has waited long enough. He is coming for you');
}

// ---- what brought him down, in one sentence. story.js knows it for bulls and cars, the hunters are added here
function reason(c) {
  const b = c.m.blow,
    kind = b && c.G.time - b.at < 14 ? b.by?.kind : '',
    why =
      kind === 'bear'
        ? 'The bear was stronger. Walk away from it early'
        : kind === 'wolf'
          ? 'The wolves got round you. Keep turning towards them'
          : c.S.because?.() || '';
  return why && why.replace(/[.]?$/, '. ');
}

export const ROAM = {
  id: 'free',
  name: 'Free roam',
  date: '',
  get line() {
    const q = kept();
    return q ? `Day ${q.day}. ${herd(q.cows)}, ${q.points} points.` : 'Hold as many cows as you can, for as long as you can. Three defeats end the season.';
  },
  day: undefined,
  wild: true,
  hunters: true,
  body: { hp: 100, food: 0.6, water: 0.6, stam: 1, sharp: 0.3 },
  from: () => [-8, -10, 0.9],
  set(c) {
    const { cast, G, S } = c,
      q = kept();
    cast.deal(q ? clamp(q.cows || 0, 0, G.cows.length) : 0, null);
    cast.scatter(16, 14, 9);
    Object.assign(c.m, {
      points: 0,
      n: 0,
      day: 1,
      falls: 0,
      next: 25,
      clock: DAY,
      tasks: 0,
      task: null,
      foes: {},
      way: null,
      saved: 0,
      marks: [],
      level: G.level ?? 1,
    });
    if (q) {
      for (const k of ['points', 'n', 'day', 'falls', 'clock', 'tasks', 'task', 'foes']) c.m[k] = q[k] ?? c.m[k];
      c.m.turn = q.task?.turn;
      c.m.level = Math.min(c.m.level, q.level ?? 1);
      c.m.told = q.n > 1;
      c.m.back = true;
      S.stats.finds = [...new Set([...S.stats.finds, ...(q.finds || [])])];
      // his cows stand where he stands
      const mine = G.cows.filter(h => h.lord === c.pl && !h.calf);
      if (mine.length) cast.scatter(c.r.pos.x - 5, c.r.pos.z - 5, 5, mine);
      G.needs.set({ hp: Math.max(60, q.hp || 0), food: Math.max(0.35, q.food || 0), water: Math.max(0.35, q.water || 0) });
      c.sky(SKIES[c.m.day % SKIES.length], 0);
    }
    if (!c.m.task) morning(c);
    c.m.best = best(0, c.m.level);
  },
  open: c => [c.cast.wide(-4, 0, 16, 14, { up: 2.4, fov: 42, time: 4.5, slide: 3 })],
  steps: [
    {
      id: 'roam',
      goal(c) {
        const { m } = c,
          W = m.way;
        if (W?.P) return WALK[W.P.why] || 'Stay level with him';
        if (W?.on === 'answer') return 'Answer him now';
        if (W?.on === 'call') return 'Let him finish';
        return [`Day ${m.day}`, own(c) || m.points >= 1 ? `${score(c)} points` : '', today(c)].filter(Boolean).join('. ');
      },
      clock: c => c.m.clock,
      n: c => (c.m.way && (c.m.way.n || c.m.way.on === 'answer') && !c.m.way.P ? [c.m.way.n, 3] : null),
      k: c => c.m.way?.P?.k ?? null,
      risk: c => (c.m.way?.P ? (c.m.way.P.near > 0.15 ? c.m.way.P.near : null) : c.m.way?.cross || null),
      // the rival he walks beside, or until he has a cow: where the nearest one is
      spot(c) {
        const W = c.m.way;
        if (W?.P) return { x: X(W.h), z: Z(W.h) };
        if (own(c)) return null;
        let b = null;
        for (const h of c.G.cows) if (!h.dead && !h.away && !h.calf && (!b || c.d(h) < c.d(b))) b = h;
        return b && { x: X(b), z: Z(b) };
      },
      hint(c) {
        if (c.retry) return null;
        const { m } = c;
        if (!m.back) {
          c.wait(13, () =>
            c.hint(m.best ? `Best season so far: ${m.best} points` : 'Cows you hold bring points every day, and so does every rival who leaves', 8),
          );
        }
        return today(c) ? `The task of the day is worth ${TASK} points` : null;
      },
      tick(c, dt) {
        const { m, cast, G, S } = c;
        m.points += own(c) * dt * 0.12;
        m.level = Math.min(m.level, G.level ?? 1); // the score counts for the easiest level it was played on
        if (m.task?.id === 'find' && S.stats.finds.length > m.task.found) done(c, 'find');
        if ((m.clock -= dt) <= 0) {
          const t = TASKS.find(q => q.id === m.task?.id);
          if (t?.evening?.(c, m.task)) done(c, t.id);
          m.clock = DAY;
          m.day++;
          const n = own(c);
          m.points += 10 + n * 10;
          c.sky(SKIES[m.day % SKIES.length], 20);
          c.say(`Day ${m.day}. ${herd(n)}`, 5);
          morning(c);
          c.hint(`A new day, a new task. It is worth ${TASK} points`, 9);
          best(score(c), m.level);
          keep(c);
        }
        S.wants = scents(c) ? 'Leave your scent' : null;
        meet(c, dt);
        if (!m.way && (m.next -= dt) < 0) {
          m.next = Math.max(28, 62 - m.n * 3) + 20 * Math.random();
          if (rival(c, m.n)) m.n++;
        }
        for (const h of cast.bulls()) if (h.dead && h.gone > 25 && cast.unseen(X(h), Z(h))) cast.away(h);
        // written down every few seconds, so that a closed page loses nothing
        if ((m.saved -= dt) < 0) {
          m.saved = 4;
          keep(c);
        }
        return false;
      },
      on: {
        hit(c, d) {
          const { m, pl } = c;
          if (d.to === pl) {
            m.blow = { by: d.by, at: c.G.time };
            const f = foe(c, d.by);
            if (f) f.hurt = true;
          } else if (d.by === pl && foe(c, d.to) && d.dmg > 8) foe(c, d.to).hit = d.region;
        },
        down(c, d) {
          const f = d.who === c.pl && foe(c, d.by);
          if (f) f.lost++;
        },
        parry(c, d) {
          if (d.who === c.pl) done(c, 'turn');
        },
        mark(c, d) {
          if (!fresh(c)) return;
          c.m.marks.push([d.x, d.z]);
          done(c, 'marks');
        },
        beaten(c, d) {
          const { m } = c,
            f = foe(c, d.who);
          m.points += 25 + 5 * m.n;
          c.say(`${d.who.name} ${d.who.dead ? 'will not get up' : 'gives up'}. ${25 + 5 * m.n} points`, 5);
          if (f && !f.hurt) done(c, 'clean');
          part(c, d.who, true);
          if (!d.who.dead) c.cast.leave(d.who);
          m.next = Math.max(m.next, 22);
          keep(c);
        },
        courted(c) {
          c.m.points += 30;
          done(c, 'cow');
        },
      },
      verb: 'Get up',
      why(c) {
        const { m } = c;
        m.falls++;
        end(c);
        // a third defeat is the end of it, also for whoever closes the page now
        if (m.falls >= 3) {
          best(score(c), m.level);
          forget();
          return `${reason(c)}Beaten for the third time. ${score(c)} points.`;
        }
        keep(c);
        return `${reason(c)}${['', 'One defeat', 'Two defeats'][m.falls]}. The third one ends the season.`;
      },
      // the third time there is no getting up: the account is settled
      after(c) {
        const { m, G } = c;
        if (m.falls < 3) return false;
        const p = score(c),
          was = m.best;
        forget();
        G.hud.down(false);
        G.hud.sums(
          'The season is over',
          p > was ? 'Your best one so far.' : 'The meadow belongs to somebody else now.',
          [
            ['Points', String(p)],
            [`Best on ${LEVELS[m.level]}`, String(best(p, m.level))],
            ['Days', String(m.day)],
            ['Tasks done', String(m.tasks)],
            ['Rivals met', String(m.n)],
          ],
          'Another season',
        );
        return true;
      },
    },
  ],
};
