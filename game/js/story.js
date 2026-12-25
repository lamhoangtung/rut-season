// Runs the season: opens a chapter, walks through its steps, lets a step be tried again when it went wrong, keeps count, and
// remembers where the player was. What happens in the chapters is written down in season.js.
import { clamp, lerp } from './elk-math.js';
import { CHAPTERS, SKY, places } from './season.js';
import { makeRoles, X, Z, own } from './roles.js';
import { makeFinds } from './finds.js';
import { REGIONS } from './wounds.js';

const KEY = 'rut-season-1',
  COUNT = [
    'bugle',
    'hit',
    'lock',
    'unlock',
    'down',
    'dodge',
    'parry',
    'courted',
    'cowjoin',
    'cowleave',
    'mark',
    'dung',
    'rub',
    'wallow',
    'smash',
    'jump',
    'sired',
    'calfborn',
    'calfstands',
    'calffed',
    'calfmeet',
    // the others: cars, wolves, deer, a bison, a bear
    'carcoming',
    'carhit',
    'howl',
    'hunt',
    'driven',
    'kill',
    'stamp',
    'charge',
    'bear',
  ],
  fresh = () => ({ time: 0, won: 0, falls: 0, tries: 0, marks: 0, cows: 0, sired: 0, held: 0, scars: [], extras: [], finds: [] }),
  copy = o => JSON.parse(JSON.stringify(o));
// how many days lie between two chapters, read from their dates
const MONTH = { September: 0, October: 30, June: 270 },
  day = c => {
    const [d, m] = (c.date || '').split(' ');
    return (MONTH[m] ?? 0) + (+d || 0);
  };

export function makeStory(G) {
  const { pl, hud, view, snd, world } = G,
    me = pl.e.rig,
    by = Object.fromEntries(CHAPTERS.map(c => [c.id, c]));
  let ch = null, // the chapter being played
    s = null, // its step
    dark = false, // between two pictures: nothing counts
    first = null, // what had been counted when this chapter began
    pack = null, // what he brings along from a season that was put away: { body, hurt, pos }
    timers = [],
    sky = null;

  const S = {
    id: null,
    step: null,
    goal: null, // { text, spot, far, n: [have, want], clock, k: how far along 0..1, risk 0..1 }
    wants: null, // the verb the step is waiting for
    calls: [], // { x, z }: where a voice is coming from right now
    mine: 0,
    day: undefined,
    where: '',
    saved: null, // what Continue would go on with, in words
    stats: fresh(),
    chapters: CHAPTERS.map(c => c.id),
    go,
    update,
    again,
    fell,
    keep,
    save: () => ({ season: over ? null : kept }),
    get dark() {
      return dark;
    },
  };
  const goal = { text: '', spot: null, far: 0, n: null, clock: 0, k: null, risk: null };

  // ---- what a chapter gets to work with
  const c = {
    G,
    pl,
    r: me,
    S,
    t: 0, // seconds in this step
    T: 0, // seconds in this chapter
    v: {}, // the step's own notes
    m: {}, // the chapter's own notes
    n: {}, // what has happened since the step began, by event
    last: {},
    retry: false,
    cast: null,
    at: null,
    say: (t, time) => hud.note(t, time, view.busy),
    hint: (t, time) => hud.hint(t, time),
    d: h => Math.hypot(X(h) - me.pos.x, Z(h) - me.pos.z),
    to: p => Math.hypot(p.x - me.pos.x, p.z - me.pos.z),
    wait: (t, f) => timers.push({ t, f }),
    offer: null, // the step's own thing to do: () => ({ verb, rank, run })
    // moves the player somewhere while nobody looks
    put(x, z, yaw) {
      const o = G.herd.nav ? G.herd.nav.free(x, z) : { x, z };
      me.place(o.x, o.z, yaw ?? Math.atan2(-o.x, -o.z));
      view.snap();
    },
    // time passes: dark, a line of text, and light again
    pass(when, name, f, hold = 1.7) {
      dark = true;
      hud.fade(1, 0.9, () => {
        f?.();
        hud.card(when, name, '');
        c.wait(hold, () => {
          hud.card();
          dark = false;
          view.snap();
          hud.fade(0, 1.1);
        });
      });
    },
    sky: weather,
    film(list, then) {
      view.cine(list.filter(Boolean), then);
    },
  };
  // the cows who will have a calf of his: those he has won, and those who were still with him when the night was over
  S.sire = (list, want = list.length) => {
    const L = G.court.sired;
    if (L) {
      for (const h of list) if (L.length < want && !h.dead && !h.calf && !L.includes(h)) L.push(h);
    }
    S.stats.sired = Math.max(S.stats.sired || 0, L ? L.length : want);
  };
  // what the last blows had in common, for the board when he goes down
  const blows = [],
    WHY = {
      car: 'A car. Look before you cross',
      low: 'He came from below. Jump aside when he goes low',
      side: 'He got round you. Keep turning towards him',
      breath: 'You were out of breath. Two blows, then rest',
    };
  function taken({ by, dmg, region, kind }) {
    if (!by?.bull) return;
    if (blows.length > 5) blows.shift();
    const why = kind === 'gore' ? 'low' : /flank|rump|^.h$/.test(region) ? 'side' : pl.stam < 0.16 ? 'breath' : '';
    blows.push({ t: G.time, dmg, why });
  }
  function because() {
    const sum = {};
    let all = 0,
      best = '';
    for (const q of blows)
      if (G.time - q.t < 14) {
        all += q.dmg;
        sum[q.why] = (sum[q.why] || 0) + q.dmg;
        if (q.why && (!best || sum[q.why] > sum[best])) best = q.why;
      }
    return best && sum[best] > all * 0.4 ? WHY[best] : '';
  }
  S.because = because; // '' when nothing stands out
  for (const e of COUNT)
    G.on(e, d => {
      c.n[e] = (c.n[e] || 0) + 1;
      c.last[e] = d;
      if (!S.id) return;
      if (e === 'mark') S.stats.marks++;
      if (e === 'courted') S.stats.cows++;
      if (e === 'hit' && d.to === pl) taken(d);
      if (e === 'carhit' && d.by === pl && d.pw > 0.2) blows.push({ t: G.time, dmg: 99, why: 'car' });
      if (e === 'sired') S.stats.sired = Math.max(S.stats.sired || 0, d.n || 0);
      s?.on?.[e]?.(c, d);
    });
  // old wounds stay on him as scars, and in the account at the end
  G.on('wound', ({ who, region, k }) => {
    if (who === pl && S.id && k > 0.25 && region && !S.stats.scars.includes(region)) S.stats.scars.push(region);
  });

  // ---- light and weather
  function weather(name, secs = 8) {
    if (sky === name) return;
    sky = name;
    const p = SKY[name];
    if (p) world.set?.(p, secs);
    else world.weather?.(name, secs);
  }

  // ---- opening a chapter
  // antlers that are caught come apart at once: whoever leaves a fight by the menu must not drag it into the next picture
  function apart() {
    for (const h of G.every) {
      const K = h.knot;
      if (!K) continue;
      K.on = false;
      K.step = () => 'free';
      G.rival.wrestle(0);
    }
  }
  function clean() {
    timers = [];
    apart();
    S.calls = [];
    S.wants = null;
    c.offer = null;
    G.court.drop?.();
    G.idle = G.near = G.fighting = false;
    G.focus = null;
    G.court.calves?.end?.();
    c.cast ??= makeRoles(G);
    c.at ??= places(G);
    for (const k of ['scar', 'sat', 'king', 'young']) {
      c.cast[k].base = null;
      c.cast.away(c.cast[k]);
    }
    G.needs.stop();
    // the film that is running belongs to what is left behind: what should follow it must not happen any more
    view.drop ? view.drop() : view.cine(null);
    hud.card();
    hud.hint(null);
    hud.note(null);
  }
  function up() {
    if (pl.dead) G.herd.rise();
    Object.assign(pl, { dead: false, gone: 0, since: 99 });
  }
  function go(id, at) {
    const next = by[id] || CHAPTERS[0];
    if (id === CHAPTERS[0].id && !at && S.id !== id) {
      S.stats = fresh();
      if (G.court.sired) G.court.sired.length = 0;
    } else if (S.id === id && !at && first) {
      // the same chapter once more: what was won in it does not count twice
      S.stats = { ...copy(first), finds: S.stats.finds };
      if (G.court.sired) G.court.sired.length = Math.min(G.court.sired.length, first.sired || 0);
    } else if (id === 'free' && S.id !== id) {
      // a September of its own: nothing is carried over but what he has already found
      S.stats = Object.assign(fresh(), { finds: S.stats.finds });
      if (G.court.sired) G.court.sired.length = 0;
    }
    if (!G.playing) {
      G.pick = null;
      G.play();
    }
    if (id !== 'free') over = false;
    dark = true;
    s = null;
    S.goal = null;
    waiting = null;
    hud.fade(1, S.id ? 0.8 : 0.01, () => {
      // Continue, pressed at once: the cars and the animals this chapter is about may still be on their way
      if (!next.needs || next.needs(c) || performance.now() - born > 40000) return open(next, at);
      waiting = { next, at, t: 9 };
      S.id = next.id;
      hud.card(next.date, next.name, '');
    });
  }
  const born = performance.now();
  let waiting = null;
  // His body between two chapters: the days heal and feed him, but not everything. A deep wound is a scab after three days and a scar
  // in June, and whoever comes hungry and hurt out of one chapter begins the next a little lower
  const BODY = ['food', 'water', 'sharp', 'mud', 'scent'];
  function carry(next, was) {
    const old = pack?.body || (was && CHAPTERS.indexOf(next) === CHAPTERS.indexOf(was) + 1 ? { hp: pl.hp, food: pl.food, water: pl.water } : null),
      days = was ? Math.max(0, day(next) - day(was)) : 0,
      mend = clamp(0.45 + days * 0.07, 0, 1),
      o = { hp: 100, food: 0.7, water: 0.7, stam: 1, ...next.body };
    if (pack) {
      G.wounds.clear(pl);
      for (const [region, k, heal] of pack.hurt || [])
        G.wounds.at?.(pl, region, k, null, { open: 1, wet: 0, flow: 0, heal: Math.min(1, pack.at ? heal : heal + mend), age: 99, end: true, by: 0.1 });
    } else if (old) G.wounds.heal(pl, mend);
    else G.wounds.clear(pl);
    if (pack?.at) return Object.assign(o, old, { hp: Math.max(old.hp, (next.body?.hp ?? 100) * 0.7) });
    if (!old) return o;
    const k = clamp(0.5 - days * 0.05, 0, 0.45);
    o.hp = Math.min(o.hp, Math.max(lerp(o.hp, old.hp, k), o.hp - 12));
    o.food = clamp(lerp(o.food, old.food, k), Math.min(o.food, 0.35), 1);
    o.water = clamp(lerp(o.water, old.water, k), Math.min(o.water, 0.35), 1);
    return o;
  }
  function open(next, at) {
    const was = S.step === 'end' || pack ? ch : null; // he comes straight from there
    S.step = null;
    clean();
    up();
    ch = next;
    // in June the antlers of every bull are still growing. A chapter begins behind a dark picture, so nobody sees them change
    for (const h of [pl, ...G.bulls]) h.e.velvet?.(ch.velvet || 0);
    if (!at) first = copy(S.stats);
    road = wild = null;
    S.id = ch.id;
    S.where = ch.name;
    S.day = ch.day;
    c.m = {};
    c.T = 0;
    pl.max = 100;
    G.needs.set(carry(ch, was));
    if (ch.from) c.put(...ch.from(c));
    weather(ch.sky || 'clear', 0);
    c.from = at || null;
    ch.set?.(c);
    if (at && pack?.pos) resume(pack.pos);
    const again = !!pack;
    pack = null;
    S.mine = c.cast.mine();
    snd.mood?.(ch.mood || 'calm', 0.5);
    if (!at) keep();
    const i = at
        ? Math.max(
            0,
            ch.steps.findIndex(q => q.id === at),
          )
        : 0,
      start = () => {
        hud.card();
        dark = false;
        begin(i, !!at);
        if (ch.side && !S.stats.extras.includes(ch.id)) tell(ch, ch.side.after ?? 14);
      };
    if (at && again) {
      // back after a while: where and when this is, and there he stands
      hud.card(ch.date, ch.name, '');
      hud.fade(0, 1.2);
      return view.cine([c.cast.shot(pl, { turn: 0.8, dist: 5, up: 1.1, time: 3.2 })], start);
    }
    if (at || !ch.open) {
      hud.fade(0, 0.8);
      return start();
    }
    hud.card(ch.date, ch.name, typeof ch.line === 'function' ? ch.line(c) : ch.line);
    hud.fade(0, 1.4);
    view.cine(ch.open(c), start);
  }

  // the place where he was, and his cows around him
  function resume([x, z, yaw]) {
    c.put(x, z, yaw);
    const l = own(c);
    if (l.length > 1 && ch.herd) c.cast.scatter(x + Math.sin(yaw) * -7, z + Math.cos(yaw) * -7, 5, l);
  }

  // the deer and the bison feed at the edge of things as long as nothing is told about them
  function others() {
    const at = ch.others?.(c) || {};
    G.wild?.send?.('deer', { x: 30, z: -44, now: true, phase: 'meadow', time: 600, ...at.deer });
    G.wild?.send?.('bison', { x: -50, z: 5, now: true, phase: 'graze', time: 600, ...at.bison });
  }

  // the side goal is mentioned once, when no other sign is up
  function tell(q, t) {
    c.wait(t, () => {
      if (S.id !== q.id || !s || S.stats.extras.includes(q.id)) return;
      if (hud.said || G.fighting || view.busy) tell(q, 5);
      else hud.hint('If you like: ' + q.side.text);
    });
  }

  // ---- steps
  function begin(i, retry) {
    // a step about somebody who is not in the meadow is left out
    while (ch.steps[i]?.when && !ch.steps[i].when(c)) i++;
    s = ch.steps[i];
    if (!s) return close();
    hush();
    c.i = i;
    c.t = 0;
    c.v = {};
    c.n = {};
    c.last = {};
    c.retry = retry;
    c.offer = null;
    S.calls = [];
    S.step = s.id;
    S.goal = Object.assign(goal, { text: '', spot: null, far: 0, n: null, clock: 0, k: null, risk: null });
    s.enter?.(c);
    c.start = retry && c.start ? c.start : { x: me.pos.x, z: me.pos.z, yaw: me.yaw, hp: pl.hp / pl.max };
    S.wants = s.wants || null;
    if (s.hint) hud.hint(typeof s.hint === 'function' ? s.hint(c) : s.hint);
    else hud.hint(null);
    snd.mood?.(s.mood || ch.mood || 'calm', 0.5);
    read();
    if (!s.loose) keep(ch.id, s.id);
    G.fire('stage', { id: ch.id + '/' + s.id, retry });
  }
  const ask = (k, d) => (typeof s[k] === 'function' ? s[k](c) : (s[k] ?? d));
  function read() {
    goal.text = ask('goal', '');
    goal.spot = ask('spot', null);
    goal.far = goal.spot ? c.to(goal.spot) : 0;
    goal.n = ask('n', null);
    goal.k = ask('k', null);
    goal.risk = ask('risk', null);
    goal.clock = ask('clock', 0);
  }
  function next(to) {
    snd.chime?.('step');
    c.start = null;
    const i = typeof to === 'string' ? ch.steps.findIndex(q => q.id === to) : c.i + 1;
    if (i >= ch.steps.length || i < 0) return close();
    begin(i, false);
  }
  // the chapter is done: a last picture, then the next one
  function close() {
    const was = ch,
      n = CHAPTERS[CHAPTERS.indexOf(ch) + 1];
    s = null;
    S.goal = null;
    S.wants = null;
    S.step = 'end';
    S.calls = [];
    c.offer = null;
    if (was.side && !S.stats.extras.includes(was.id) && was.side.done(c, true)) extra(was, 2.8);
    hud.hint(null);
    snd.chime?.('chapter');
    const on = () => {
      if (was.over) return was.over(c);
      go(n ? n.id : 'free');
    };
    end = n || null;
    if (n) keep(n.id);
    const list = was.end?.(c);
    if (list?.length) view.cine(list.filter(Boolean), on);
    else on();
  }
  // the season is over: nothing is left to go on with
  S.done = () => {
    over = true;
    kept = null;
    S.saved = null;
    try {
      localStorage.removeItem(KEY);
    } catch {
      /* nothing was kept here */
    }
  };
  // later = after what the last picture has to say
  const extra = (q, later = 0) => {
    S.stats.extras.push(q.id);
    c.wait(later, () => {
      c.say('Done: ' + q.side.text[0].toLowerCase() + q.side.text.slice(1), 5);
      snd.chime?.('extra');
    });
  };

  // ---- it went wrong. Whatever it was, the same step begins again within a few seconds
  function lose(why, line = '') {
    dark = true;
    S.stats.tries++;
    hud.hint(null);
    hud.fade(1, 0.9, () => {
      hud.card('', why, line);
      c.wait(2.1, () => {
        hud.card();
        back();
      });
    });
  }
  function back() {
    const q = c.start || {};
    timers = [];
    blows.length = 0;
    G.needs.stop();
    up();
    G.wounds.heal?.(pl, 0.6);
    for (const h of c.cast.bulls()) if (c.cast.there(h)) c.cast.calm(h);
    G.needs.set({ hp: Math.max(q.hp || 0, s.hp ?? 0.72) * pl.max, stam: 1, food: Math.max(pl.food, 0.4), water: Math.max(pl.water, 0.4) });
    if (s.from) c.put(...s.from(c));
    else if (q.x != null) c.put(q.x, q.z, q.yaw);
    dark = false;
    begin(c.i, true);
    hud.fade(0, 0.8);
  }
  function fell() {
    if (!S.id || !s) return null;
    S.stats.falls++;
    // where a fight is what the step is about, he is told what went wrong in it. Elsewhere it is that he got into one
    const own = typeof s.why === 'function' ? s.why(c) : s.why,
      fought = s.mood === 'fight' || ch.fights || because() === WHY.car;
    return { why: own || (fought && because()) || ch.why || 'You were beaten.', verb: s.verb || 'Try again' };
  }
  // the button on the board
  function again() {
    if (!S.id || !s || dark) return !!S.id;
    if (s.after?.(c)) return true;
    dark = true;
    hud.fade(1, 0.45, back);
    return true;
  }

  // ---- a rival is beaten once, however he goes down
  let lows = 0,
    lowT = -99;
  function tally() {
    for (const h of G.bulls) {
      if (h.away) continue;
      // the one blow that a set head does not stop is named the first two times it is seen coming
      if (lows < 2 && (ch.fights || ch.id === 'free') && h.mode === 'fight' && G.time - lowT > 6 && c.d(h) < 7 && G.rival.tell?.(h)?.kind === 'gore') {
        lows++;
        lowT = G.time;
        hud.note('He goes low. Bracing won’t stop that, jump aside', 4, true);
      }
      if (h.fresh && c.cast.beaten(h)) {
        h.fresh = false;
        S.stats.won++;
        G.fire('beaten', { who: h });
        s?.on?.beaten?.(c, { who: h });
      } else if ((h.mode === 'fight' || h.locked) && h.hp > h.max * 0.4) h.fresh = true;
    }
  }

  // the road stays empty while he learns, courts or a film runs. Hunters come in the season only when a step is about them,
  // and at any other time in free roam
  let road = null,
    wild = null,
    duel = -99; // when two bulls last had something to settle: nobody else comes into that
  function hush() {
    if (G.fighting && G.focus?.bull) duel = G.time;
    const on = dark || view.busy || !!(ch?.peace || s?.peace || G.court.scene || G.court.suit),
      calm = on || !(s?.hunters || ch?.hunters) || G.time - duel < 6;
    if (G.traffic && on !== road) G.traffic.hold?.((road = on));
    if (G.wild && calm !== wild) {
      // called off first, and only then put where this chapter has them
      const first = wild === null;
      G.wild.calm?.((wild = calm));
      if (first && ch && ch.id !== 'free') others();
    }
  }

  // ---- once per frame
  let slow = 0;
  function update(dt) {
    if (waiting) {
      if ((waiting.t -= dt) > 0 && !waiting.next.needs(c)) return;
      const { next, at } = waiting;
      waiting = null;
      open(next, at);
    }
    if (!S.id) return;
    hush();
    const raw = G.paused || view.photo ? 0 : Math.max(dt, G.slow < 0.9 && dt > 0 ? dt / Math.max(G.slow, 0.1) : dt);
    for (let i = 0; i < timers.length; i++) {
      const q = timers[i];
      if ((q.t -= raw) > 0) continue;
      timers.splice(i--, 1);
      q.f();
      if (!timers.length) break;
    }
    if ((slow += dt) > 0.25) {
      slow = 0;
      S.mine = c.cast.mine();
      // bulls who have no part in this don't join in by themselves,
      if (!(s?.wild ?? ch?.wild)) {
        for (const h of G.bulls) if (!h.away && h.mode !== 'fight' && !h.locked) h.sore = Math.max(h.sore || 0, 1.5);
        // and his cows stay where they are while he has something else to do
        for (const h of G.cows) if (h.lord === pl) (h.doubt = 0), (h.drift = null), (h.stroll = Math.max(h.stroll || 0, 30));
      }
    }
    if (dark || dt <= 0 || !s || view.busy) return;
    tally();
    if (pl.dead) return;
    c.t += dt;
    c.T += dt;
    S.stats.time += dt;
    const now = s;
    let done = s.tick ? s.tick(c, dt) : true;
    if (s !== now || dark) return; // the step has changed the scene itself
    if (!done && s.mercy && c.t > s.mercy) done = true;
    if (done) return next(done);
    const why = s.fail?.(c);
    if (why) return Array.isArray(why) ? lose(...why) : lose(why);
    // a long quiet walk or wait: something to look at, each once
    if (s.idle && hud.mute > 10 && c.t > 10 && !G.fighting && (c.m.idle ??= {})[s.id] !== s.idle.length) {
      const i = c.m.idle[s.id] || 0;
      c.m.idle[s.id] = i + 1;
      c.say(s.idle[i], 5);
    }
    if (s.nudge && c.t > s.nudge[0] && !c.v.nudged) {
      c.v.nudged = true;
      hud.hint(s.nudge[1]);
    }
    read();
    if (ch.side && !ch.side.last && !S.stats.extras.includes(ch.id) && ch.side.done(c)) extra(ch);
    ch.tick?.(c, dt);
  }

  // ---- remembering. Kept with every step: the step, what has been counted, and the state he is in
  let end = null, // the chapter that follows, while the last picture of this one is up
    over = false;
  const two = x => Math.round((x || 0) * 100) / 100,
    snapshot = (id = S.id, at = null) => {
      if (!id || !by[id] || id === 'free' || over) return null;
      const p = me.pos,
        hurt = (pl.wounds || []).slice(-6).map(w => [w.region, two(w.k), two(w.heal)]),
        body = { hp: Math.round(pl.hp), ...Object.fromEntries(BODY.map(k => [k, two(pl[k])])) };
      return { ch: id, at, level: G.level ?? 1, stats: S.stats, first: at ? first : null, body, hurt, pos: at && [two(p.x), two(p.z), two(me.yaw)] };
    };
  // Without a word about which: what is there already stays, because it was kept when the step began. Only the last film of a chapter
  // counts for the next one
  let kept = null;
  function keep(id, at) {
    const q = id ? snapshot(id, at) : S.step === 'end' && end ? snapshot(end.id) : null;
    if (!q && !kept) return;
    // what he has found is his, wherever the step stands
    if (!q) kept.stats.finds = [...S.stats.finds];
    else kept = copy(q);
    try {
      localStorage.setItem(KEY, JSON.stringify(kept));
    } catch {
      /* no storage here: the season lasts as long as the page is open */
    }
  }
  function recall() {
    const hot = window.claude?.hot?.data?.season;
    if (hot?.ch) return sound(hot);
    try {
      return sound(JSON.parse(localStorage.getItem(KEY) || 'null'));
    } catch {
      return null;
    }
  }
  // a damaged one is mended where that is possible: a missing number is an ordinary day, and a wound nobody knows is none
  function sound(q) {
    if (!by[q?.ch]) return null;
    const real = Number.isFinite,
      list = l => (Array.isArray(l) ? l.filter(x => typeof x === 'string') : []),
      count = o => {
        const n = fresh();
        for (const k in { ...n, ...o }) n[k] = Array.isArray(n[k]) ? list(o?.[k]) : real(o?.[k]) ? o[k] : 0;
        return n;
      },
      B = q.body && { hp: 100, food: 0.7, water: 0.7, sharp: 0, mud: 0, scent: 0 };
    for (const k in B) if (real(q.body[k])) B[k] = clamp(q.body[k], 0, k === 'hp' ? 100 : 1);
    if (B) B.hp = Math.max(B.hp, 1);
    return {
      ...q,
      stats: count(q.stats),
      first: q.first ? count(q.first) : null,
      body: B || null,
      hurt: (Array.isArray(q.hurt) ? q.hurt : []).filter(w => REGIONS.includes(w?.[0]) && real(w[1]) && real(w[2])),
      pos: q.pos?.length === 3 && q.pos.every(real) ? q.pos : null,
    };
  }
  const old = recall();
  if (old && by[old.ch]) S.saved = by[old.ch].name;
  G.offer(() => (S.id && !dark && !G.fighting ? c.offer?.() || null : null));
  makeFinds(G, S);
  G.on('play', () => {
    const pick = G.pick;
    G.pick = null;
    if (pick === 'on' && old) {
      S.stats = { ...fresh(), ...old.stats };
      if (old.body) pack = old;
      ch = CHAPTERS[CHAPTERS.indexOf(by[old.ch]) - 1] || null;
      go(old.ch, old.at && by[old.ch].steps.some(q => q.id === old.at) ? old.at : undefined);
      first = copy(old.first || S.stats);
    } else if (pick === 'free') go('free');
    else if (pick) go(CHAPTERS[0].id);
  });
  G.story = S;
  hud.begin?.();
  hud.title?.(S.saved);
  return S;
}
