// node --no-warnings --import ./fight-hook.mjs bots.mjs <player> <rival> [fights] [level] [seed]: can the fight be won by hammering a button?
// player: masher, turtle, dodger, skilled. rival: young, prime, heavy, dirty, lord, or one of the season with the health and size he has
// there (js/roles.js): .young, .scar, .sat, .king. The real game code without pictures, 30 steps a second.
// The bots press the same buttons as a person (G.rival.player) and see what a person sees (tell, stagger, the beat of a lock),
// everything after a reaction time of 220 ms, and never at quite the right moment.
import { arena, seed } from './arena.mjs';
const [, , who = 'skilled', kind = 'prime', count = 40, level = 1, from = 1] = process.argv;
const gauss = () => (Math.random() + Math.random() + Math.random() + Math.random() - 2) * 1.0; // about 0.58 wide
const REACT = 0.22;
const SEASON = {
  '.king': { kind: 'lord', hp: [136, 160, 200], scale: 1.04 },
  '.scar': { kind: 'dirty', hp: [100, 118, 171], scale: 0.92 },
  '.sat': { kind: 'prime', hp: [77, 90, 113], scale: 0.94 },
  '.young': { kind: 'young', hp: [61, 72, 101], scale: 0.88 },
}[kind];

const bots = {
  // hammers attack and walks at him
  masher(G, b) {
    let next = 0;
    return t => {
      G.go = { dir: b.to, speed: b.d > 2.6 ? 3.4 : 0.6, hold: false, face: null };
      if (t > next) {
        next = t + 0.16 + 0.1 * Math.random();
        G.rival.player('attack', { side: 0 });
      }
    };
  },
  // stands with lowered head and hits back now and then
  turtle(G, b) {
    let next = 3;
    G.rival.player('brace', { on: true });
    return t => {
      if (!G.me.rig.bracing) G.rival.player('brace', { on: true });
      G.go = { dir: b.to, speed: 0, hold: true, face: b.to };
      if (t > next) {
        next = t + 1.6 + Math.random();
        if (b.d < 4 || G.rival.lock) G.rival.player('attack', { side: 0 });
      }
    };
  },
  // gets out of the way of everything and seldom strikes
  dodger(G, b, see) {
    let done = null;
    return t => {
      const T = see(t);
      G.go = { dir: b.to + (b.d < 4.5 ? Math.PI : 1.4), speed: 1.4, hold: false, face: b.to };
      if (T && T.id !== done && T.eta < 0.42) {
        done = T.id;
        G.rival.player('dodge', { side: Math.random() < 0.5 ? 1 : -1, back: false });
      }
      if (G.rival.lock) G.rival.player('dodge', {});
      if (b.open(t) && b.d < 4 && Math.random() < 0.04) G.rival.player('left', { side: 1 });
    };
  },
  // reads him: meets the charge or lets it pass, steps back from a hook, strikes when he is open, gets his breath back in between
  skilled(G, b, see) {
    let done = null,
      plan = null,
      beat = -1,
      last = 0;
    return t => {
      const p = G.pl,
        T = see(t),
        K = G.rival.lock;
      if (K) {
        G.go = { dir: b.to, speed: 0, hold: false, face: null };
        // one push a breath, aimed at the middle of the field
        const mid = (K.window[0] + K.window[1]) / 2,
          n = Math.floor(t / 0.01);
        void n;
        if (beat < 0 && K.beat < 0.3) beat = mid + (gauss() * 0.075) / K.period;
        if (beat > 0 && K.beat >= beat) {
          beat = -1;
          G.rival.player('attack', { side: Math.random() < 0.6 ? K.side : 0 });
        }
        return;
      }
      beat = -1;
      if (T && T.id !== done) {
        done = T.id;
        const x = Math.random();
        // now and then he misreads it altogether
        if (x < 0.13) plan = null;
        else if (T.kind === 'charge') plan = x < 0.42 ? { do: 'meet', at: 0.1 + gauss() * 0.075 } : { do: 'side', at: 0.34 + gauss() * 0.1 };
        else plan = x < 0.75 ? { do: 'back', at: 0.24 + gauss() * 0.1 } : { do: 'side', at: 0.26 + gauss() * 0.1 };
        if (plan) plan.id = T.id;
      }
      if (plan && (!T || T.id !== plan.id)) plan = null;
      if (plan && T.eta <= plan.at) {
        const w = plan;
        plan = null;
        if (w.do === 'meet') G.rival.player('attack', { side: 0 });
        else if (w.do === 'back') G.rival.player('dodge', { back: true, side: 0 });
        else G.rival.player('dodge', { side: Math.random() < 0.5 ? 1 : -1, back: false });
        return;
      }
      const open = b.open(t);
      if (open && p.stam > 0.2 && b.d < 6) {
        G.go = { dir: b.to, speed: b.d > 2.7 ? 5 : 1, hold: false, face: null };
        if (b.gap < 1.2 && t - last > 0.25) {
          last = t;
          if (b.left > 0.55 && p.stam > 0.4) G.rival.player('gore', { side: 0 });
          else G.rival.player(Math.random() < 0.5 ? 'left' : 'right', { side: Math.random() < 0.5 ? 1 : -1 });
        }
        return;
      }
      // out of reach, moving to the side, face to him
      const e = Math.max(-1, Math.min(1, (b.d - 5) * 0.6));
      G.go = { dir: b.to + 1.57 - 1.2 * e, speed: 0.9 + 0.6 * Math.abs(e), hold: false, face: b.to };
      // he won't start: poke him, when there is breath to spare
      if (t - last > 5 && p.stam > 0.8 && b.gap < 1.6 && !T) {
        last = t;
        G.rival.player('left', { side: 1 });
      }
    };
  },
};

const out = [];
const t0 = performance.now();
for (let f = 0; f < +count; f++) {
  seed(+from * 7919 + f * 104729);
  const G = arena({ ground: ['flat', 'hills', 'slope'][f % 3], level: +level }),
    h = G.rival.spawn({ kind: SEASON?.kind ?? kind, x: 0.5, z: 9, scale: SEASON?.scale });
  if (SEASON) (h.max = h.hp = SEASON.hp[+level]), (G.pl.sharp = 1);
  G.rival.challenge(h);
  h.duel.sang = true;
  G.fighting = true;
  const b = { to: 0, d: 9, gap: 9, left: 0, open: () => false },
    r = G.me.rig,
    q = h.e.rig,
    past = [];
  let id = 0,
    was = false,
    openT = -1;
  b.open = t => openT >= 0 && t - openT > REACT;
  // what he knew a reaction time ago, with the time to impact counted on
  const see = t => {
      while (past.length > 1 && past[1].t <= t - REACT) past.shift();
      const o = past[0];
      if (!o || o.t > t - REACT || !o.kind) return null;
      return { kind: o.kind, side: o.side, id: o.id, eta: o.eta - (t - o.t) };
    },
    bot = bots[who](G, b, see);
  let locks = 0,
    parries = 0,
    hurt = 0;
  G.on('lock', () => locks++);
  G.on('parry', e => e.who.me && parries++);
  let told = -9,
    untold = 0,
    toll = {};
  G.on('tell', () => (told = G.time));
  const log = []; // every hit: when, on whom, how much of his life
  G.on('hit', e => {
    log.push([+G.time.toFixed(1), e.to.me ? 0 : 1, +e.dmg.toFixed(1)]);
    if (!e.to.me) return;
    hurt++;
    toll[e.kind || 'clash'] = (toll[e.kind || 'clash'] || 0) + e.dmg;
    if (e.kind !== 'lock' && e.kind && G.time - told > (e.kind === 'charge' ? 3.5 : 1.6)) untold += e.dmg; // nobody could have seen that one coming
  });
  let end = null;
  if (process.env.LOG) {
    // LOG=1: the fight blow by blow
    const say = (...a) =>
      console.log(
        G.time.toFixed(2).padStart(6),
        ...a,
        ' | me',
        G.pl.hp.toFixed(0),
        G.pl.stam.toFixed(2),
        r.mode,
        '| he',
        h.hp.toFixed(0),
        h.stam.toFixed(2),
        q.mode,
        h.duel.phase,
        '| d',
        b.d.toFixed(1),
      );
    G.on('hit', e => say(e.by?.me ? 'I hit' : 'he hits', e.kind, e.region, e.dmg.toFixed(0)));
    globalThis.DBG = say;
    for (const n of ['tell', 'dodge', 'parry', 'lock', 'unlock', 'overrun', 'yield', 'down'])
      G.on(n, e => say(n, e.kind || '', e.who ? (e.who.me ? 'me' : 'he') : ''));
  }
  G.run(
    150,
    t => {
      const dx = q.pos.x * h.s - r.pos.x,
        dz = q.pos.z * h.s - r.pos.z;
      b.to = Math.atan2(dx, dz);
      b.d = Math.hypot(dx, dz);
      b.gap = G.rival.gap(G.pl, h);
      b.left = h.stagger || 0;
      const T = G.rival.tell(h),
        on = !!T;
      if (on && !was) id++;
      was = on;
      past.push(on ? { t, kind: T.kind, side: T.side, eta: T.eta, id } : { t, kind: null });
      const op = h.stagger > 0.1 || (q.mode === 'attack' && !q.charge && q.t > 0.55) || (q.mode === 'hurt' && q.down);
      if (op && openT < 0) openT = t;
      if (!op) openT = -1;
      if (G.pl.dead) end = 'lost';
      else if (h.dead) end = 'won';
      else if (h.mode === 'flee' || (h.mode !== 'fight' && t > 1 && !h.duel.again)) end = 'won';
      if (end) return 'stop';
      bot(t);
    },
    30,
  );
  out.push({ end: end || 'time', T: G.time, hp: G.pl.hp, foe: h.hp / h.max, locks, parries, hurt, untold, toll, log });
}
const won = out.filter(o => o.end === 'won'),
  avg = (L, k) => (L.length ? L.reduce((s, o) => s + o[k], 0) / L.length : 0),
  T = out.map(o => o.T).sort((a, b) => a - b),
  at = k => T[Math.floor((T.length - 1) * k)].toFixed(0);
if (process.env.JSON) console.log(JSON.stringify(out));
else
  console.log(
    `${who.padEnd(8)} ${kind.padEnd(6)} level ${level}  won ${((100 * won.length) / out.length).toFixed(0).padStart(3)} %  lost ${((100 * out.filter(o => o.end === 'lost').length) / out.length).toFixed(0)} %  length ${at(0.1)}-${at(0.5)}-${at(0.9)} s  health left when won ${avg(won, 'hp').toFixed(0)}, his when lost ${(
      100 *
      avg(
        out.filter(o => o.end === 'lost'),
        'foe',
      )
    ).toFixed(
      0,
    )} %  locks ${avg(out, 'locks').toFixed(1)}  parries ${avg(out, 'parries').toFixed(1)}  hits taken ${avg(out, 'hurt').toFixed(1)}  (${out.length} fights, ${((performance.now() - t0) / 1000).toFixed(0)} s)`,
  );
