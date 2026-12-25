// One courtship. She walks, looks back, waits; he follows and shows that he has manners. Then she tries him out in ways of her own:
// walks round him, breaks into a run, calls, eats as if he were not there, comes to smell him. No two suits go alike, because every
// cow has her temper and never does twice running what she did last time. At the end he may lick her neck, or she comes and leans on him.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';
import { makeWhims } from './court-whims.js';

const pick = (a, b) => a + (b - a) * Math.random();
// wild: how soon she trots off · frank: how boldly she comes up to him · play: runs and kicks · voice: how much she cares for his calling
// slow: how long she takes over things · warm: how gladly she is touched
const TEMPER = [
  { wild: 0.35, frank: 0.4, play: 0.2, voice: 0.5, slow: 0.9, warm: 0.6 },
  { wild: 0.1, frank: 0.9, play: 0.5, voice: 0.7, slow: 0.3, warm: 0.9 },
  { wild: 0.8, frank: 0.3, play: 0.7, voice: 0.2, slow: 0.4, warm: 0.3 },
  { wild: 0.3, frank: 0.7, play: 1, voice: 0.6, slow: 0.1, warm: 0.7 },
  { wild: 0.6, frank: 0.5, play: 0.5, voice: 1, slow: 0.3, warm: 0.5 },
  { wild: 0.9, frank: 0.2, play: 0.1, voice: 0.3, slow: 0.8, warm: 0.2 },
];
export function temper(h, i) {
  const r = Math.random;
  return Object.assign(h, TEMPER[i] || { wild: r(), frank: r(), play: r(), voice: r(), slow: r(), warm: r() });
}
// what she may try him with, and how likely that is for one like her
const TESTS = {
  face: h => h.frank,
  circle: h => 0.25 + 0.5 * h.frank + 0.3 * h.slow,
  run: h => 0.15 + 0.8 * h.play + 0.2 * h.wild,
  call: h => 0.1 + h.voice,
  eat: h => 0.1 + 0.9 * h.slow,
  pass: h => 0.2 + 0.4 * h.frank + 0.4 * h.play,
};
// in the words the rest of the game knows
const WORDS = {
  walk: 'walks ahead',
  run: 'walks ahead',
  shy: 'walks ahead',
  off: 'trots off',
  refuse: 'wants room',
  ask: 'stands for you',
  touch: 'stands for you',
  stand: 'stands for you',
  beside: 'walks ahead',
  dash: 'walks ahead',
};

export function makeSuit(G, C, K, pair) {
  const { pl, herd, snd } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    { hint, earn, bearing, still } = K,
    W = { v: 1.15, stop: 0.8, slack: 0.5 },
    T = { v: 3.6, stop: 1.2, slack: 0.5, calm: false },
    E = { v: 0.95, stop: 0.5, slack: 0.5 },
    ROUND = { v: 1.2, stop: 0.2, slack: 0.7, on: true },
    RUN = { v: 4.4, stop: 2, slack: 2, calm: false, on: true },
    SNIFF = { head: -24 },
    LEAN = { side: 1, turn: 14 },
    HIS = { head: -9 },
    HERS = { head: -26 },
    pt = { x: 0, y: 0, z: 0 },
    pt2 = { x: 0, y: 0, z: 0 },
    go = { dir: 0, speed: 0, face: null, alert: 0, graze: 0, look: null },
    U = { on: null, last: [] };
  let S = null;
  const pace = () => Math.abs(me.v) + Math.abs(me.u);

  U.begin = h => {
    // she has not forgotten how he behaved a while ago: nothing has to be gone through twice
    const p = h.past && G.time - h.past.at < 240 ? h.past : null;
    S = U.on = {
      h,
      step: 'walk',
      t: 0,
      legs: 0,
      scent: null,
      scents: 0,
      lost: 0,
      crowd: 0,
      calm: 0,
      side: Math.random() < 0.5 ? 1 : -1,
      from: G.time,
      plan: p?.plan || plan(h),
      did: p?.did || [], // which of them he has stood
      rest: 1, // legs to walk before the next one
      touches: p?.touches || 0,
      tame: p?.tame,
      sour: p?.sour, // it ended badly
      whims: p?.whims || [], // the small things she has done in between
      quiet: 0, // seconds since anything new
      need: p?.need ?? (h.warm > 0.55 || Math.random() < 0.4 ? 1 : 2), // how often he has to come close before she trusts him
      vain: {}, // what has come to nothing since he last got anywhere, and how often
    };
    leg();
  };
  U.end = () => {
    pair.part(S?.h);
    if (S) {
      U.last = S.plan;
      S.h.past = { at: G.time, plan: S.plan, did: S.did, touches: S.touches, tame: S.tame, sour: S.sour, whims: S.whims, need: S.need };
    }
    S = U.on = null;
  };
  U.word = () => WORDS[S.step] || 'waits';
  // three or four things out of six, the likeliest first more often than not, and not the same ones as last time
  function plan(h) {
    const left = Object.keys(TESTS),
      out = [],
      n = Math.random() < 0.25 + 0.5 * h.slow ? 4 : 3;
    while (out.length < n) {
      let all = 0;
      const w = left.map(k => {
        const q = TESTS[k](h) * (U.last[out.length] === k ? 0.05 : U.last.includes(k) ? 0.5 : 1);
        all += q;
        return q;
      });
      let r = Math.random() * all,
        i = 0;
      while (i < w.length - 1 && (r -= w[i]) > 0) i++;
      out.push(left.splice(i, 1)[0]);
    }
    return out;
  }
  // he is not trusted beyond this until he has stood two of her tests, and not altogether before she has let him touch her
  U.cap = () => (S.did.length < 2 ? 0.74 : S.touches < S.need ? 0.95 : 1);

  const to = (step, t = 0) => {
    if (!/walk|stop/.test(step) || !/walk|stop/.test(S.step)) S.quiet = 0; // something new began or ended
    S.step = step;
    S.t = t;
    S.all = 0;
    S.n = 0;
    S.crowd = S.calm = S.near = 0;
    S.along = S.eager = false;
    S.pull = S.push = null;
    S.h.way = null;
    S.h.there = false;
  };
  const halt = (t, since = 0) => {
    to('stop', t);
    S.since = since;
    S.idle = null;
  };
  U.halt = halt;
  // Something from outside disturbs her, a car for instance. If they were touching she lets go, and afterwards she stands for him again:
  // it was not his fault, and it does not count
  U.shaken = () => {
    S.h.way = null;
    if (!/touch|lean/.test(S.step)) return;
    pair.part(S.h);
    S.P = null;
    to('ask', 14);
  };
  // Nothing goes round in circles. The second time the same thing comes to nothing, with nothing gained in between, this is true,
  // and she does something else
  const vain = k => {
    const got = S.did.length + 10 * S.touches;
    if (S.got !== got) {
      S.got = got;
      S.vain = {};
    }
    return (S.vain[k] = (S.vain[k] || 0) + 1) > 1;
  };

  // over there is the road, or the way there leads across it: not the place for this
  const track = (x, z, px, pz) => {
    const a = x - G.roadX(z),
      b = px - G.roadX(pz);
    return Math.abs(b) < 9 || a * b < 0;
  };
  // where she goes next: away from him in an easy bow, over open ground, not too far from the others
  function leg(beside = false) {
    const h = S.h,
      x = X(h),
      z = Z(h),
      away = Math.atan2(x - X(pl), z - Z(pl)),
      r = h.e.rig;
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 18; i++) {
      const a = r.yaw + (Math.random() - 0.5) * (beside ? 1.2 : 2.4),
        d = pick(5, 8.5),
        px = x + Math.sin(a) * d,
        pz = z + Math.cos(a) * d;
      if (!mind.good(px, pz) || !nav.clear(x, z, px, pz)) continue;
      const q =
        Math.cos(a - away) * (beside ? 0.2 : 1.2) +
        Math.cos(a - r.yaw) -
        Math.hypot(px, pz) * 0.02 +
        Math.random() * 0.6 -
        (track(x, z, px, pz) ? 2 : 0) -
        G.all.reduce((n, o) => n + (o !== h && Math.hypot(X(o) - px, Z(o) - pz) < 4 ? 1 : 0), 0);
      if (q > bq) {
        bq = q;
        best = { x: px, z: pz };
      }
    }
    S.to = best || nav.free(x + Math.sin(away) * 6, z + Math.cos(away) * 6);
    to('walk', 14);
    S.legs++;
    S.fast = S.legs > 1 && !beside && Math.random() < h.wild * 0.5 ? pick(1.8, 2.3) : 0; // does he hurry after her, or keep his head?
  }
  // she has had enough of him for now and trots off a little way
  function off(k) {
    const h = S.h;
    earn(h, -k);
    away(11);
    to('off', 5);
    // one warning, and the second time she goes for good: he does not listen. If it was like that the last time too, she takes longer
    if (vain('off') || h.trust < 0.04) {
      G.hud.note('She has had enough of you for now. Keep a few steps away from her');
      h.cool = S.sour || h.trust < 0.04 ? 25 : 10;
      S.sour = !S.sour;
      C.end(true);
    }
  }
  function away(d) {
    const h = S.h,
      a = Math.atan2(X(h) - X(pl), Z(h) - Z(pl)),
      o = nav.free(X(h) + Math.sin(a) * d, Z(h) + Math.cos(a) * d);
    S.to = { x: o.x, z: o.z };
  }
  function refuse() {
    pair.part(S.h);
    to('refuse', 2.4);
    hint('room', 'Head low and swinging: she wants room. Stand still', 60);
    return still;
  }
  // he stood it, whatever it was
  function passed(k) {
    const n = S.step;
    if (!S.did.includes(n)) S.did.push(n);
    S.rest = 1;
    earn(S.h, k);
  }

  // something was in her way and she gave it up, but he stood there all the while: that counts
  function tried() {
    passed(0.08);
    leg();
  }
  // he spoiled it. She tries him once more, and after that she has seen what she wanted to see
  function spoiled(then) {
    if (vain(S.step)) {
      passed(0.02);
      leg();
    } else then();
    return still;
  }
  // They were to touch, and he walked off, or could not get there. She waits for him once more, and after that she does not insist
  function missed() {
    const h = S.h;
    pair.part(h);
    S.P = null;
    if (!vain('touch')) return halt(3);
    S.need = S.touches;
    earn(h, 0.12);
    leg(true);
    hint('easy', 'She does not mind. Walk on with her', 60);
  }
  // he keeps too far away, or does not dare: she comes to him instead
  function fetch() {
    to('near', 26);
    S.eager = true;
    mind.mew(S.h, 1.2);
  }

  // ---- her side of it
  U.answer = (h, dt, d) => {
    const v = pace();
    still.alert = 0.25;
    still.graze = 0;
    still.look = null;
    if (S.reply > 0 && (S.reply -= dt) <= 0) whims.hear(h, d);
    if (!/eat|nibble|shake/.test(S.step) && !mind.act(h, null)) return still;
    S.t -= dt;
    S.all += dt;
    S.quiet += dt;
    return STEPS[S.step](h, dt, d, v, h.e.rig);
  };
  const STEPS = {
    walk(h, dt, d, v, r) {
      if (d > 15) {
        // she stays where she is, and calls after him
        if ((S.cry = (S.cry ?? 4) - dt) < 0) {
          S.cry = pick(8, 12);
          mind.mew(h, 1.3);
        }
        if (S.all > 18 && !S.busy) return fetch(), still;
        return look(h);
      }
      if (close(h)) {
        // she has seen enough of him: no more long walks
        if (S.all > 3.5 && d < 10) return halt(2.2), still;
      } else if (S.quiet > 7.5 && S.all > 1.5 && d > 2.6 && d < 12 && !S.fast && whims.start(h, d)) return still;
      W.v = (d > 11 ? 0.7 : S.fast || 1.02 + 0.25 * h.wild - 0.1 * h.slow) + 0.1 * Math.sin(G.time * 0.7);
      // the right distance, behind her or at her flank, at her pace: that is what she likes
      if (d > 2.5 && d < 9 && v < 2.3 && bearing(h) > 0.9) earn(h, 0.017 * dt);
      else if (d < 2.3 && v > 0.6 && S.all > 3) {
        S.crowd += dt;
        if (S.crowd > 1.4) return refuse();
      }
      const inp = nav.walk(h, S.to.x, S.to.z, W, dt, G.every);
      // now and then she looks round for him on the way
      inp.look = (S.all + 2 * h.frank) % 5 < 1.1 && S.all > 1 ? toHim(h) : null;
      if (h.there || S.t < 0) h.trust >= 0.999 ? to('stand') : halt(pick(2.4, 3.8) + h.slow);
      return inp;
    },
    stop(h, dt, d, v, r) {
      S.since += dt;
      S.idle ??= Math.random() < 0.3 + 0.3 * h.slow ? 'cud' : 'wait';
      h.say.say(S.idle, 0.9);
      if (S.since > 1.0) {
        if (v > 0.45) S.crowd += dt * (d < 4 ? 1.6 : d < 7 ? 1 : 0.35);
        else if (d > 1.9) S.calm += dt;
        else if ((S.near += dt) > 2) return leg(), still; // he stands still, only too close: she makes room herself
        if (S.crowd > 1.1) return refuse();
      }
      if (S.t < -16 && !S.busy) return fetch(), still;
      if (S.t < 0 && d < 15) {
        const good = S.calm > 0.8;
        if (good) earn(h, 0.055);
        else hint('stop', 'Stand still when she stands. That is what she is waiting for', 45);
        // the grass where she stood keeps her scent
        S.scent = S.scents < 3 ? { x: X(h), z: Z(h), t: 14, yaw: r.yaw } : null;
        if (S.quiet < 9 || close(h) || !whims.start(h, d)) next(h, good, d);
      }
      return look(h);
    },
    // she comes up to him, nose out. He stands like a tree, or it is over
    face(h, dt, d, v) {
      const n = pl.say.nose(pt2),
        px = X(pl) + Math.sin(me.yaw) * 2.45,
        pz = Z(pl) + Math.cos(me.yaw) * 2.45,
        gap = Math.hypot(px - X(h), pz - Z(h));
      if (v > 0.5 && (S.crowd += dt) > 0.7) return spoiled(refuse);
      if (S.near || gap < 0.55) {
        S.near += dt;
        h.say.say('reach', ss(0, 0.8, S.near), n, SNIFF);
        if (S.near > 3.4) {
          passed(0.16);
          leg();
        }
        return Object.assign(mind.regard(h, X(pl) + Math.sin(me.yaw) * 1.2, Z(pl) + Math.cos(me.yaw) * 1.2, 0.35), CALM);
      }
      if (S.t < 0) return tried(), still;
      const inp = nav.walk(h, px, pz, E, dt, G.every);
      inp.look = null;
      return inp;
    },
    // once round him, an ear and an eye on him all the way
    circle(h, dt, d, v) {
      const a = Math.atan2(X(h) - X(pl), Z(h) - Z(pl)),
        R = S.R;
      if (!S.n) {
        S.n = 1;
        S.turn = Math.sign(wrap(h.e.rig.yaw - a)) || S.side;
        S.swept = 0;
        S.a = a;
      }
      S.swept += wrap(a - S.a) * S.turn;
      S.a = a;
      if (v > 0.6 && (S.crowd += dt) > 0.9) return spoiled(() => halt(3));
      const b = a + S.turn * (d > R + 1 ? 0.5 : 0.8),
        inp = nav.walk(h, X(pl) + Math.sin(b) * R, Z(pl) + Math.cos(b) * R, ROUND, dt, G.every);
      inp.look = toHim(h);
      inp.alert = 0.5;
      if (S.swept > S.goal || S.t < 0) {
        passed(S.swept > 2.2 ? 0.15 : 0.08);
        Math.random() < h.frank ? to('near', 7) : halt(2.6);
      }
      return inp;
    },
    // off she goes, and she wants him to come along
    run(h, dt, d, v, r) {
      if (S.all < 0.9) {
        h.say.say('play', 1);
        if (S.all > 0.5 && !S.n && h.play > 0.45) {
          S.n = 1;
          r.act('buck');
        }
        return still;
      }
      if (S.all < S.long) {
        if (me.v > 2.4 && d < 9) S.near += dt;
        const inp = nav.walk(h, S.to.x, S.to.z, RUN, dt, G.every);
        inp.look = null;
        inp.alert = 0.4;
        return inp;
      }
      if (S.near > 1.1) {
        passed(0.17);
        hint('ran', 'She liked that. Stand, and let her get her breath', 120);
      } else passed(0.05);
      halt(3.6, -1.6);
      S.idle = 'wait';
      return still;
    },
    // she calls him, softly. An answer would be nice
    call(h, dt, d) {
      if (S.n === 0 || (S.n === 1 && S.t < 4)) {
        S.n++;
        mind.mew(h, 1.5);
      }
      h.say.say(S.all % 4 < 0.9 ? 'mew' : 'wait', 1);
      if (S.sung) {
        S.sung = false;
        passed(0.17);
        to('near', 7);
      } else if (S.t < 0) {
        passed(0.04);
        leg();
      }
      return look(h);
    },
    // head down, eating, as if he were not there. Only her ear knows
    eat(h, dt, d, v, r) {
      if (S.t > 1.6) {
        still.graze = 1;
        still.alert = 0;
        if (d < 3.2 && v > 0.5 && (S.crowd += dt) > 0.9) return spoiled(refuse);
        if (v < 0.45) S.calm += dt;
        return still;
      }
      if (!mind.act(h, null)) return still;
      h.say.say('cud', 1);
      if (S.t < 0) {
        passed(S.calm > 2 ? 0.12 : 0.05);
        leg();
      }
      return look(h);
    },
    // across in front of him, close enough to be smelled
    pass(h, dt, d, v) {
      if (v > 0.6 && (S.crowd += dt) > 0.8) return spoiled(() => halt(3));
      const s = Math.sin(me.yaw),
        c = Math.cos(me.yaw),
        k = S.n ? -S.side : S.side,
        x = X(pl) + s * (S.n ? 2.8 : 3.3) + c * k * (S.n ? 4.2 : 2.6),
        z = Z(pl) + c * (S.n ? 2.8 : 3.3) - s * k * (S.n ? 4.2 : 2.6),
        inp = nav.walk(h, x, z, ROUND, dt, G.every);
      inp.look = null;
      if (Math.hypot(x - X(h), z - Z(h)) < 1.1) {
        h.way = null;
        if (S.n++) {
          passed(0.13);
          halt(2.8);
        }
      }
      if (S.t < 0) tried();
      return inp;
    },
    // she walks up to him, stops, stretches her neck
    near(h, dt, d, v) {
      if (S.near || d < 3.5) {
        S.near += dt;
        h.say.say('curious', 0.8);
        if (!S.n) {
          S.n = 1;
          mind.hum(h);
        }
        if (S.eager && S.near > 1.2 && v < 0.6) return test('face', h), still; // the smell of the fight is still on him
        if (S.near > 2 || (v > 1 && S.near > 0.6)) {
          earn(h, 0.05);
          leg();
        }
        return look(h);
      }
      if (S.t < 0) return leg(), still;
      // from far away she trots, and falls into a walk for the last of it
      E.v = S.eager ? clamp(0.8 + (d - 4.5) * 0.5, 0.8, 4) / h.s : 0.95;
      E.stop = 3.3;
      const inp = nav.walk(h, X(pl), Z(pl), E, dt, G.every);
      E.stop = 0.5;
      E.v = 0.95;
      inp.look = toHim(h);
      return inp;
    },
    // a few quick steps, then she turns her head: is he cross? No
    shy(h, dt) {
      if (S.all < 0.35) return h.say.say('flinch', 1), still;
      const inp = nav.walk(h, S.to.x, S.to.z, SHY, dt, G.every);
      inp.look = null;
      if (h.there || S.t < 0) halt(2.6, -0.6);
      return inp;
    },
    refuse(h, dt, d, v) {
      h.say.say('refuse', 1);
      if (v < 0.4 || d > 6) S.calm += dt;
      else S.crowd += dt;
      if (S.crowd > 0.9) off(0.1);
      else if (S.t < 0) d < 3 || vain('room') ? leg() : halt(2); // if he does not know where to go, she does
      return still;
    },
    off(h, dt) {
      const inp = nav.walk(h, S.to.x, S.to.z, T, dt, G.every);
      if (h.there || S.t < 0) halt(3.5, -0.5);
      return inp;
    },
    // side on to him, quite still: he may come close. If he does not dare, she does
    ask(h, dt, d, v) {
      h.say.say(S.all % 7 < 4.5 ? 'content' : 'cud', 1);
      hint('ask', 'She stands still for you. Go to her side, slowly', 60);
      if (S.t < 0 && d < 13 && v < 0.5) to('lean', 18);
      else if (S.all > 26) missed();
      return look(h, 1.9);
    },
    // he is at her neck
    touch(h, dt, d, v, r) {
      const P = S.P;
      if (!P?.in || !S.n) h.say.say('content', 1);
      else if (S.start && S.near > 0.9) {
        // not used to it: three quick steps, a look back
        S.start = false;
        S.tried = S.tame = true;
        pair.part(h);
        away(3.4);
        to('shy', 2.4);
        hint('start', 'She is not used to that. Wait, and try again', 90);
      } else if (S.nose) {
        S.near < 1.4 || S.near > 5 ? h.say.say('content', 1) : h.say.say('reach', ss(1.4, 2.3, S.near), pair.meet(P, S, -1, pt2), HERS);
      } else {
        LEAN.side = P.side;
        h.say.say(S.near > 0.8 ? 'lean' : 'content', 1, null, LEAN);
      }
      return still;
    },
    // she comes to his shoulder herself, and licks his neck
    lean(h, dt, d, v, r) {
      const P = (S.P ??= { h: pl, o: h, side: pair.side(pl, h), yaw: me.yaw, wide: 0.78, lag: -0.8, in: false });
      if (v > 0.55 && (S.crowd += dt) > 0.6) return missed(), still;
      P.yaw = me.yaw;
      if (!S.n) {
        if (S.t < 0) return missed(), still;
        const there = pair.come(P, go);
        if (P.in && !h.with) pair.join(h, pl);
        go.alert = 0.2;
        go.look = null;
        if (there) S.n = 1;
        return go;
      }
      S.near += dt;
      if (S.near < 4.6) pair.muzzle(P, S, S.near, 'tongue', ss(4, 4.6, S.near), 0.5);
      else h.say.say('content', 1);
      if (S.near > 5.2) done(0.3);
      return pair.hold(P, go);
    },
    // she has made up her mind: she waits for him
    stand(h, dt) {
      h.say.say(S.all % 8 < 5 ? 'wait' : 'cud', 1);
      hint('stand', 'She is waiting for you. Go to her side', 60);
      return look(h, 1.9);
    },
  };
  const CALM = { alert: 0.4, graze: 0, look: null },
    SHY = { v: 2.5, stop: 0.7, slack: 1, calm: false };
  function done(k) {
    pair.part(S.h);
    S.P = null;
    S.touches++;
    earn(S.h, k);
    S.h.trust >= 0.999 && S.touches >= S.need ? to('stand') : leg(true);
  }
  // near enough to let him touch her
  const close = h => S.did.length >= 2 && h.trust > 0.72 && S.touches < S.need;
  // she has stood long enough. What now?
  function next(h, good, d) {
    if (h.trust >= 0.999) return to('stand');
    const due = S.did.length < 2 ? h.trust > 0.26 + 0.13 * S.did.length : h.trust < 0.72 && S.did.length < S.plan.length && h.trust > 0.5;
    if (good && d < 10) {
      if (close(h)) {
        to('ask', S.tried ? 6 : pick(7, 9));
        S.tried = false;
        return;
      }
      if (due && (S.rest <= 0 || h.trust > 0.72)) {
        const k = S.plan.find(n => !S.did.includes(n) && (S.no !== n || S.did.length > 2)) || 'face';
        return test(k, h);
      }
    }
    if (good && d >= 10 && vain('far')) return fetch();
    S.rest--;
    leg();
  }
  function test(k, h) {
    if (k === 'run') {
      // straight on, over open ground, in a bow past him
      let best = null,
        bq = -1e9;
      const x = X(h),
        z = Z(h);
      for (let i = 0; i < 16; i++) {
        const a = h.e.rig.yaw + (Math.random() - 0.5) * 3,
          px = x + Math.sin(a) * 17,
          pz = z + Math.cos(a) * 17;
        if (!mind.good(px, pz) || !nav.clear(x, z, px, pz, 1)) continue;
        let q = Math.random() - Math.hypot(px, pz) * 0.02 - Math.abs(wrap(a - h.e.rig.yaw)) * 0.3;
        for (const o of G.all) if (o !== h && Math.hypot(X(o) - (x + px) / 2, Z(o) - (z + pz) / 2) < 8) q -= 1;
        if (track(x, z, px, pz)) q -= 3;
        if (q > bq) {
          bq = q;
          best = { x: px, z: pz };
        }
      }
      if (!best) return (S.no = k), leg();
      S.to = best;
      to('run', 9);
      S.long = pick(4.1, 4.7);
      return hint('run', 'She wants to run. Run with her', 40);
    }
    to(k, k === 'circle' ? 22 : k === 'eat' ? pick(5.5, 7.5) + 2 * h.slow : k === 'pass' ? 13 : k === 'call' ? 8 : 11);
    if (k === 'circle') {
      S.R = pick(2.9, 3.5);
      S.goal = pick(3.6, 5.9);
      hint('circle', 'She walks round you to have a look. Stand still', 60);
    } else if (k === 'pass') {
      S.side = pair.side(pl, h);
      hint('pass', 'She crosses in front of you. Stand still', 60);
    } else if (k === 'call') {
      S.sung = false;
      hint('call', 'She is calling you. Answer her', 60);
    } else if (k === 'eat') hint('eat', 'She eats as if you were not there. Give her time', 60);
    else hint('face', 'She turns to have a look at you. Stand still', 60);
  }

  // ---- what he does, and what she makes of it
  // he bugles while she is near
  U.sung = (h, d) => {
    if (S.step === 'call') return void (S.sung = true);
    if (S.step !== 'stop' && S.step !== 'walk') return;
    if (d < 6 || h.voice < 0.35) {
      // too loud for her
      if (vain('loud')) return void h.say.say('flinch', 1);
      away(4);
      to('shy', 3);
    } else if (d < 22 && Math.random() < 0.4 + h.voice * 0.6) {
      mind.mew(h, 1.2);
      if (!vain('song')) to('near', 8); // she comes for it once. After that she only answers
    }
  };
  // she has watched him drive another one off, and now it is she who comes to him
  U.seen = () => {
    const h = S.h;
    if (/touch|lean|stand|ask/.test(S.step)) return;
    pair.part(h);
    S.P = null;
    if (!S.did.includes('fight')) S.did.push('fight');
    S.rest = 0;
    S.lost = 0;
    to('near', 26);
    S.eager = true;
    mind.mew(h, 1.4);
    hint('seen', 'She has watched you. Stand, she is coming to you', 60);
  };
  U.offer = d => {
    const h = S.h;
    if (S.step === 'ask' && d < 6.5) return { verb: S.touches ? 'Touch her nose' : 'Lick her neck', rank: 9, run: touch };
    if (S.step === 'call' && !S.sung && !me.mode) return { verb: 'Answer her', rank: 8, run: () => (G.act ? G.act('bugle') : me.bugle()) };
    if (S.step === 'run' && !S.along && d < 14) return { verb: 'Run with her', rank: 8, run: () => ((S.along = true), (S.pull = S.push = null)) };
    if (whims.may(d)) return { verb: 'Talk to her softly', rank: S.step === 'chat' ? 8 : 5, run: whims.talk };
    return null;
  };
  function touch() {
    const h = S.h,
      nose = S.touches > 0;
    to('touch', 12);
    S.P = { h, o: pl, side: pair.side(h, pl), yaw: h.e.rig.yaw, wide: 0.74, lag: nose ? pair.lag(h, -0.42) : -0.8, in: false };
    S.nose = nose;
    S.low = false;
    S.out = 0.56;
    S.off = 0;
    S.start = !S.tame && !S.touches && Math.random() < 0.75 - h.warm;
  }
  // For how long he has been pushing away from her. A stick still held from walking up does not count, nor does a push towards her
  // or along the way they go. And a push that was towards her stays one when he arrives beside her and has her at his shoulder
  function leaves(inp, free, dt, way = null) {
    const h = S.h;
    if (!free) {
      S.pull = 0;
      S.push = null;
    } else if (S.pull != null) {
      const off = Math.abs(wrap(inp.dir - Math.atan2(X(h) - X(pl), Z(h) - Z(pl)))),
        same = S.push != null && Math.abs(wrap(inp.dir - S.push)) < 0.5;
      if (off < 1.3 || same || (way != null && Math.abs(wrap(inp.dir - way)) < 1.3)) {
        S.push = inp.dir;
        S.pull = Math.max(0, S.pull - dt);
      } else S.pull += dt;
    }
    return S.pull || 0;
  }
  // his feet meanwhile: he walks up to her side, or runs along with her. A push on the stick and he is his own master again
  U.lead = (c, dt, inp) => {
    const h = S.h,
      free = inp && inp.dir != null && inp.speed > 0.1;
    if (S.step === 'touch' && S.P) {
      if (leaves(inp, free, dt, S.n ? null : go.dir) > 0.4) return missed(), true;
      c.face = null;
      S.P.yaw = h.e.rig.yaw; // she may still have been turning
      if (!S.n) {
        const there = pair.come(S.P, go);
        if (S.P.in && !h.with) pair.join(h, pl);
        c.dir = go.dir;
        c.want = go.speed;
        c.face = go.face;
        c.mine = 1;
        if (S.P.in && !S.low) {
          S.low = true;
          snd.murmur?.(0, 0.9, pl);
        }
        if (there) S.n = 1;
        else if (S.all > 12) missed();
        return true;
      }
      pair.hold(S.P, go);
      c.dir = go.dir;
      c.want = go.speed;
      return true;
    }
    if (S.step === 'lean' && S.P) {
      // she is on her way to him: he stands for her, whatever the stick says, unless he turns away from her
      if (leaves(inp, free, dt) > 0.4) return missed(), false;
      c.dir = null;
      c.want = 0;
      return true;
    }
    if (S.along) {
      const r = h.e.rig;
      if (leaves(inp, free, dt, r.yaw) > 0.3 || S.step !== 'run') return (S.along = false);
      // beside her, two lengths of a neck off
      const k = pair.side(h, pl),
        s = Math.sin(r.yaw),
        q = Math.cos(r.yaw),
        x = X(h) + q * k * 2.3 + s * 0.2 - X(pl),
        z = Z(h) - s * k * 2.3 + q * 0.2 - Z(pl),
        f = x * s + z * q;
      c.dir = Math.hypot(x, z) > 2 ? Math.atan2(x, z) : r.yaw + clamp((x * q - z * s) * 0.3, -0.4, 0.4);
      c.want = clamp(r.v * h.s + f * 0.8, 0, 6.5);
      return true;
    }
    return false;
  };
  // his head: he licks her, and he watches her go round him
  U.posture = dt => {
    const h = S.h;
    if (S.step === 'touch' && S.n) {
      S.near += dt;
      const t = S.near;
      if (S.nose) {
        // head up and past her neck first
        if (t < 1.4 || t > 5) pl.say.say('proud', 0.8);
        else pl.say.say('reach', ss(1.7, 2.6, t), pair.meet(S.P, S, 1, pt), HIS);
      } else {
        pair.muzzle(S.P, S, t, 'tongue', ss(4, 5, t));
      }
      if (t > (S.nose ? 5.6 : 5)) done(S.nose ? 0.24 : 0.3);
      return true;
    }
    if (S.step === 'lean' && S.n) {
      pl.say.say('content', 0.8);
      return true;
    }
    if (/circle|pass|near|face|call|lean/.test(S.step) && me.v < 0.3) {
      // his eyes follow her
      const o = wrap(Math.atan2(X(h) - X(pl), Z(h) - Z(pl)) - me.yaw);
      S.gaze = lerp(S.gaze || 0, clamp(o, -1.15, 1.15), 1 - Math.exp(-3 * dt));
      me.lookAt = me.yaw + S.gaze;
      S.gazing = true;
      return false;
    }
    if (S.gazing) {
      S.gazing = false;
      me.lookAt = null;
    }
    return false;
  };

  // ---- small things
  const toHim = h => h.e.rig.yaw + clamp(wrap(Math.atan2(X(pl) - X(h), Z(pl) - Z(h)) - h.e.rig.yaw), -1.2, 1.2);
  const ease = { dir: 0, speed: 0.45, face: null, alert: 0.2, graze: 0, look: null };
  // looks round at him over her shoulder without turning her body more than it must
  function look(h, far = 2.3) {
    const r = h.e.rig,
      o = wrap(Math.atan2(X(pl) - X(h), Z(pl) - Z(h)) - r.yaw);
    r.lookAt = r.yaw + clamp(o, -1.25, 1.25);
    still.look = r.lookAt;
    if (Math.abs(o) > far + 0.25 && !h.eased) h.eased = Math.sign(o);
    if (Math.abs(o) < far) h.eased = 0;
    if (h.eased) {
      ease.dir = r.yaw + h.eased * 0.3;
      ease.look = r.lookAt;
      return ease;
    }
    return still;
  }
  const whims = makeWhims(G, { now: () => S, to, leg, halt, away, look, toHim, earn, hint, still });
  Object.assign(STEPS, whims.steps);
  return U;
}
