// Winning over the cows, keeping them, and the calves that follow in June.
// Courtship is manners: come from behind and the side, slowly, go when she goes, stop when she stops, leave her room when she
// asks for it. Holding a harem is attention: cows drift, a rival calls, and you can only be in one place at a time.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';
import { makeCalves } from './calves.js';
import { makePair } from './court-pair.js';
import { makeSuit, temper } from './court-suit.js';
import { makeScene } from './court-scene.js';
import { makeBond } from './court-bond.js';

const pick = (a, b) => a + (b - a) * Math.random();

export function makeCourt(G, sh) {
  const { pl, herd, snd, world } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    still = { dir: null, speed: 0, face: null, alert: 0, graze: 0, look: null },
    note = t => G.hud.note(t),
    told = {}; // each hint is given once, then again only after a good while
  const hint = (id, t, again = 90) => {
    if (G.time - (told[id] ?? -1e9) < again) return;
    told[id] = G.time;
    note(t);
  };
  let clock = 0, // the season in days, unless the story keeps the calendar
    suit = null, // the courtship under way
    scene = null,
    slowT = 0,
    tuned = false; // the music of a courtship is on because of it, not because the story asked
  const home = { x: 14, z: 13, on: false }, // the middle of his harem
    C = { harem: [], day: 0, sired: [] }; // sired: the cows who will have a calf of his, in the order he won them

  // ---- the cows. trust 0..1 = how far he has got; ready 0..1 = how near her day is; doubt 0..1 = how close she is to leaving him
  function known(h) {
    if (h.trust == null) {
      h.trust = 0.05 + 0.1 * Math.random();
      h.doubt = 0;
      const i = G.cows.indexOf(h);
      h.peak = [1.6, 0.2, 2.6, 0.7, 3.4, 4.2][i] ?? pick(0, 4);
      temper(h, i); // nobody is like the other
      h.bugleT = 0;
    }
    return h;
  }
  const ready = h => (h.expecting || h.calf ? 0 : C.day < h.peak ? clamp(1 - (h.peak - C.day) * 0.42, 0.25, 1) : Math.max(0.65, 1 - (C.day - h.peak) * 0.2));
  const courting = h => !!suit && suit.h === h;
  // where he is, seen from her: 0 = in front of her nose, pi = right behind
  const bearing = h => Math.abs(wrap(Math.atan2(X(pl) - X(h), Z(pl) - Z(h)) - h.e.rig.yaw));
  const facing = (h, k = 1.1) => Math.abs(wrap(Math.atan2(X(h) - X(pl), Z(h) - Z(pl)) - me.yaw)) < k;
  const earn = (h, k) => {
    const top = courting(h) ? Math.max(h.trust, court.cap()) : 1; // some things have to happen first
    h.trust = clamp(h.trust + (k > 0 ? k * (0.6 + 0.4 * ready(h)) * (1.12 - 0.3 * h.wild) : k), 0, top);
    if (Math.abs(h.trust - (h.toldTrust ?? 0)) > 0.02) {
      h.toldTrust = h.trust;
      G.fire('court', { who: h, stage: h.trust });
    }
  };

  // mud and scent on his coat, taken once by each of them as soon as she is close enough for it
  let later = null; // { t, f }: something to be said when the words before it have been read
  const smells = h => {
    const k = Math.max(pl.mud || 0, pl.scent || 0);
    if (h.nosed || k < 0.2) return;
    h.nosed = true;
    h.trust = Math.min(1, h.trust + 0.15 * k);
    later = { t: 6.5, f: () => hint('smell', 'She likes the smell of you', 1e9) };
  };

  // ---- a suit: she walks, looks back, waits. He follows, stops, waits
  C.begin = h => {
    if (!h || h.dead || h.away || h.expecting || scene || !known(h)) return false;
    if (suit) stop(false);
    h.courted = true;
    h.mode = 'graze';
    h.t = 0;
    smells(h);
    court.begin(h);
    suit = court.on;
    if (snd.score?.mood === 'calm') {
      tuned = true;
      snd.mood('courtship', 0.4);
    }
    hint('pace', 'Follow at her pace. When she stops, you stop', 240);
    G.fire('court', { who: h, stage: h.trust });
    return true;
  };
  function stop(cold) {
    if (!suit) return;
    const h = suit.h;
    court.end();
    h.courted = false;
    if (h.mind) h.mind.spot = null;
    if (cold) h.trust = Math.min(h.trust, 0.5);
    if (tuned && snd.score.mood === 'courtship') snd.mood('calm');
    tuned = false;
    suit = null;
  }
  C.end = stop;
  // the story goes somewhere else: whatever the two were at is over, and nothing comes of it
  C.drop = () => {
    if (scene) film.cancel();
    stop(false);
    later = null;
  };

  // ---- cows of his who drift, are driven, or are led away
  const D = { v: 1.0, stop: 1, slack: 2.5 };
  function kept(h, dt, d) {
    const r = h.e.rig,
      S = h.drift;
    if (h.pressT > 0) {
      // the bull comes at her with his head low: she turns away from him and goes where he is not
      h.pressT -= dt;
      if (!mind.act(h, null)) return still;
      const px = X(h) - X(pl),
        pz = Z(h) - Z(pl),
        l = Math.hypot(px, pz) || 1,
        hx = home.x - X(h),
        hz = home.z - Z(h),
        k = Math.hypot(hx, hz) || 1,
        w = k > 6 ? 0.55 : 0;
      const a = Math.atan2(px / l + (hx / k) * w, pz / l + (hz / k) * w);
      if ((h.pressA = (h.pressA ?? 0) - dt) < 0) {
        h.pressA = 0.15;
        h.pressDir = nav.around(h, a, 1.6, G.every);
      }
      drive.dir = r.yaw + clamp(wrap(h.pressDir - r.yaw), -0.6, 0.6);
      drive.speed = clamp(3.1 - d * 0.28, 1.15, 2.8);
      return drive;
    }
    if (!S) return null;
    S.t -= dt;
    if (!mind.act(h, null)) return still;
    if (S.stand > 0) {
      // stops, looks about, listens for the other one
      S.stand -= dt;
      still.alert = 0.7;
      still.graze = 0;
      still.look = null;
      const b = S.to?.e ? S.to : null;
      if (b) return mind.regard(h, X(b), Z(b), 1.2);
      return still;
    }
    if (S.t < 0) {
      S.t = pick(6, 10);
      S.stand = pick(1.5, 3.5);
      aim(h);
      return still;
    }
    D.v = 0.95 + 0.5 * h.doubt;
    const inp = nav.walk(h, S.x, S.z, D, dt, G.every);
    if (h.there) aim(h);
    return inp;
  }
  const drive = { dir: 0, speed: 1.6, face: null, alert: 0.4, graze: 0, look: null };
  // which way a drifting cow is drawn: to the bull who calls her, or simply out
  function aim(h) {
    const S = h.drift,
      b = S.to && !S.to.dead ? S.to : null;
    let a = b ? Math.atan2(X(b) - X(h), Z(b) - Z(h)) : Math.atan2(X(h) - home.x, Z(h) - home.z) + (Math.random() - 0.5);
    const o = nav.free(X(h) + Math.sin(a) * 12, Z(h) + Math.cos(a) * 12);
    S.x = o.x;
    S.z = o.z;
  }
  function calmDown(h) {
    h.drift = null;
    h.doubt = 0;
    if (h.mind) h.mind.spot = null;
  }

  C.lose = (h, to = null) => {
    if (h.lord !== pl) return;
    const i = C.harem.indexOf(h);
    if (i >= 0) C.harem.splice(i, 1);
    h.lord = to;
    bond.loose(h);
    calmDown(h);
    h.trust = Math.min(h.trust, 0.6);
    note(to ? 'A rival has led one of your cows away' : 'One of your cows has wandered off');
    // the rest of them have seen it and stay closer for a while
    for (const o of C.harem) o.stroll = Math.max(o.stroll ?? 0, pick(40, 80));
    for (const b of G.bulls) if (b.sat) b.sat.next = Math.max(b.sat.next, pick(55, 90));
    G.fire('cowleave', { who: h, to });
  };
  C.join = h => {
    if (h.lord === pl || h.dead) return;
    h.lord = pl;
    calmDown(h);
    h.trust = Math.max(h.trust, 0.8);
    if (!C.harem.includes(h)) C.harem.push(h);
    G.fire('cowjoin', { who: h });
  };

  // ---- four times a second: who doubts, who is pressed, who is stolen
  function keep(dt) {
    let n = 0,
      cx = 0,
      cz = 0;
    for (const h of C.harem)
      if (!h.drift) {
        cx += X(h);
        cz += Z(h);
        n++;
      }
    if (n) {
      home.x = lerp(home.x, cx / n, home.on ? 0.25 : 1);
      home.z = lerp(home.z, cz / n, home.on ? 0.25 : 1);
      home.on = true;
    }
    const low = me.v < 3.6 && me.v > 0.25 && !suit && !scene && !pl.dead && !pl.locked && !me.mode;
    herding = null;
    let bd = 10;
    for (const h of G.cows) {
      if (h.dead || h.away || h.calf || h.courted) continue;
      known(h);
      const d = dist(h, pl),
        mineNow = h.lord === pl,
        strayed = !mineNow && h.expecting;
      if (h.mode === 'flee' || h.mode === 'fight') continue;
      // driven: his neck low, walking at her. It works on his own cows and on those he once had
      if ((mineNow || strayed) && low && d < bd && d > 1 && facing(h, 0.95) && (h.drift || strayed || (h.leanT = (h.leanT || 0) + dt) > 0.9)) {
        bd = d;
        herding = h;
      } else if (d > 10 || !facing(h, 1.2)) h.leanT = 0;
      if (!mineNow) continue;
      h.his = true;
      const safe = d < 14;
      // far from her bull, hungry or thirsty she is less sure of him; a cow already on her way gets surer of that
      let k = 0.002 + (d > 26 ? 0.004 : d > 18 ? 0.002 : 0) + (pl.dead ? 0.02 : 0) + (h.drift ? 0.003 : safe ? -0.01 : 0);
      if (world.forage(home.x, home.z) < 0.25) k += 0.002;
      if (h.mind?.thirst > 0.9) k += 0.002;
      if (suit || scene) k *= 0.5; // he cannot be everywhere
      if (h.bond && k > 0) k *= 0.4; // she knows whom she belongs to
      h.doubt = clamp(h.doubt + k * dt, 0, 1);
      // and even a contented one strolls off now and then, to see what is over there
      const lying = mind.down(h);
      if (!h.drift) h.stroll = (h.stroll ?? pick(45, 110)) - dt * (lying ? 0.25 : h.bond ? 0.3 : safe ? 0.8 : 1);
      if (!h.drift && !lying && (h.doubt > 0.55 || h.stroll < 0)) {
        h.stroll = pick(75, 150);
        h.doubt = Math.max(h.doubt, 0.45);
        h.drift = { t: 4, stand: 1.5, to: caller && G.time - callT < 40 ? caller : null, x: X(h), z: Z(h) };
        aim(h);
        if (d < 60) mind.mew(h);
        hint(
          'drift',
          C.harem.length > 1
            ? 'One of your cows is drifting off. Get round her, head low, and turn her back'
            : 'She is drifting off. Get round her, head low, and turn her back',
          45,
        );
      }
      if (h.drift && h.doubt >= 0.999 && d > 34 && !h.thief) C.lose(h, null);
    }
    if (herding) {
      const h = herding,
        d = bd,
        px = X(h) - X(pl),
        pz = Z(h) - Z(pl),
        hx = home.x - X(h),
        hz = home.z - Z(h),
        hl = Math.hypot(hx, hz) || 1,
        cos = (px * hx + pz * hz) / ((Math.hypot(px, pz) || 1) * hl);
      if (h.drift || h.lord !== pl) {
        h.pressT = 0.6;
        // one who is not his, or no longer, has to be talked round from the start
        if (h.lord !== pl && G.time - (h.herdT ?? -99) > 10) h.doubt = Math.max(h.doubt, 0.7);
        h.herdT = G.time;
        // pushing her home works, pushing her out makes it worse
        if (cos > 0.2 || hl < 7) h.doubt = clamp(h.doubt - (0.045 + 0.055 * Math.max(0, cos)) * dt * (d < 6 ? 1.3 : 1), 0, 1);
        else h.doubt = clamp(h.doubt + 0.03 * dt, 0, 1);
        if (h.lord !== pl) {
          h.doubt = Math.min(h.doubt, 0.8);
          if (h.doubt < (hl < 15 ? 0.3 : 0.05) && !(h.lord && !h.lord.dead && dist(h.lord, h) < 16)) {
            note(h.his ? 'She is back with you' : 'She stays with you');
            C.join(h);
          }
        } else if (h.doubt < 0.18 || (hl < 6 && cos > 0)) {
          calmDown(h);
          h.pressT = 0;
        }
      } else if (h.group && h.group.phase !== 'move' && G.time - (h.group.moved || -99) > 6) {
        // nobody is straying: he is moving the whole herd along
        const g = h.group,
          l = Math.hypot(px, pz) || 1,
          o = nav.free(g.cx + (px / l) * 13, g.cz + (pz / l) * 13);
        g.moved = G.time;
        mind.go(g, { x: o.x, z: o.z }, 'feed');
      }
    }
    // cows he can win: they get used to him if he behaves
    for (const h of G.cows) {
      if (h.dead || h.away || h.calf || h.expecting || h.courted) continue;
      h.cool = Math.max(0, (h.cool || 0) - dt);
      const d = dist(h, pl);
      if (d < 20 && me.v < 2.3 && !pl.dead && h.mode !== 'flee' && h.trust < 0.34 && bearing(h) > 0.8) earn(h, 0.012 * dt);
      // who keeps following one of them without a word is courting her
      if (!suit && !scene && !h.cool && d < 9 && d > 2 && me.v > 0.4 && me.v < 2.3 && facing(h, 0.6) && ready(h) > 0.5 && h.trust > 0.12 && !pl.locked) {
        if ((h.wooed = (h.wooed || 0) + dt) > 4) {
          h.wooed = 0;
          C.begin(h);
        }
      } else h.wooed = Math.max(0, (h.wooed || 0) - dt);
    }
    C.herding = herding;
  }
  let herding = null,
    caller = null, // the bull who called last, and when
    callT = -99;

  // ---- the others: bulls without cows circle, call, slip in when he is busy, and drive one off
  function sat(h) {
    const S = (h.sat ??= {
      step: 'circle',
      t: pick(3, 9),
      ang: null,
      turn: Math.random() < 0.5 ? 1 : -1,
      call: pick(8, 20),
      next: pick(25, 50),
      nerve: 0,
      cow: null,
    });
    S.nerve ??= 0; // the story hands out its own
    return S;
  }
  const R = { v: 1.35, stop: 1.2, slack: 3 };
  function prowl(h, dt, d) {
    if (!G.playing) return null;
    const S = sat(h),
      r = h.e.rig,
      own = G.cows.some(c => c.lord === h && !c.dead && !c.away),
      mark = C.harem.length ? home : null;
    if (h.sore > 0) {
      if (S.step !== 'circle' && S.step !== 'back') drop(h, S);
      return null;
    }
    if (own) {
      // he has cows of his own: he stays by them
      const g = mind.groups.get(h);
      if (!g) return null;
      h.home.set(g.cx, 0, g.cz);
      S.step = 'circle';
      S.t = 8;
      const l = Math.hypot(g.cx - X(h), g.cz - Z(h));
      if (l > 9) return nav.walk(h, g.cx, g.cz, R, dt, G.every);
      return null;
    }
    if (!mark) return null;
    if (r.mode && !mind.acting(h)) return still;
    if (!mind.act(h, null)) return still;
    S.t -= dt;
    S.next -= dt;
    S.call -= dt;
    S.nerve = Math.min(0.5, S.nerve + dt * 0.006);
    // the bull comes for him: he gives way, for now
    const chased = d < 9 || (d < 20 && me.v > 4 && Math.abs(wrap(Math.atan2(X(h) - X(pl), Z(h) - Z(pl)) - me.yaw)) < 0.7);
    if (chased && S.step !== 'back') {
      if (S.step !== 'circle') earnAll(0);
      drop(h, S);
      S.step = 'back';
      S.t = pick(5, 8);
      const a = Math.atan2(X(h) - X(pl), Z(h) - Z(pl)),
        o = nav.free(X(h) + Math.sin(a) * 26, Z(h) + Math.cos(a) * 26);
      S.x = o.x;
      S.z = o.z;
    }
    if (S.step === 'back') {
      if (S.t < 0) {
        S.step = 'circle';
        S.next = Math.max(S.next, pick(22, 38));
        S.ang = null;
        S.t = 0;
      }
      back.v = d < 16 ? 5.4 : 2.4;
      return nav.walk(h, S.x, S.z, back, dt, G.every);
    }
    if (S.step === 'circle') {
      if (S.next < 0 && !G.all.some(o => o !== h && o.sat && /slip|cut/.test(o.sat.step)) && !G.all.some(o => o.mode === 'fight')) {
        // the cow who is furthest from her bull and least sure of him
        let best = null,
          bq = 0.45 - S.nerve; // the longer he has been watching, the bolder
        for (const c of C.harem) {
          const q = c.doubt * 0.7 + dist(c, pl) / 34 + (suit ? 0.15 : 0) - dist(c, h) / 90;
          if (q > bq && dist(c, pl) > 8 && !scene) {
            bq = q;
            best = c;
          }
        }
        if (best) {
          S.cow = best;
          best.thief = h;
          S.step = 'slip';
          S.t = 30;
          S.nerve = 0;
          hint('thief', 'A rival is slipping in among your cows. Drive him off', 40);
        } else S.next = pick(3, 7);
      }
      if (S.call < 0 && r.v < 1.4 && d > 12) {
        S.call = pick(16, 30);
        r.stopAct();
        if (r.bugle()) {
          caller = h;
          callT = G.time;
          // his voice carries: every cow who is not sure of her own bull listens
          for (const c of C.harem) if (dist(c, h) < 55) c.doubt = clamp(c.doubt + 0.06 * (dist(c, pl) < 11 ? 0.3 : 1), 0, 1);
          return still;
        }
      }
      if (S.wait > 0) {
        S.wait -= dt;
        return mind.regard(h, mark.x, mark.z, 1.2);
      }
      if (S.ang == null || S.t < 0 || h.there) {
        const a = Math.atan2(X(h) - mark.x, Z(h) - mark.z);
        if (S.ang != null) S.wait = pick(3, 9);
        for (let i = 0; i < 6; i++) {
          S.ang = a + S.turn * pick(0.3, 0.7);
          const q = pick(27, 35),
            x = mark.x + Math.sin(S.ang) * q,
            z = mark.z + Math.cos(S.ang) * q;
          if (Math.hypot(x, z) < 66 && !nav.wall(x, z) && !nav.wet(x, z)) {
            S.x = x;
            S.z = z;
            break;
          }
          S.turn *= -1;
          S.x = X(h);
          S.z = Z(h);
        }
        S.t = 26;
        h.there = false;
      }
      return nav.walk(h, S.x, S.z, R, dt, G.every);
    }
    const c = S.cow;
    if (!c || c.dead || c.lord !== pl || c.courted || S.t < 0) {
      drop(h, S);
      return still;
    }
    const cx = X(c),
      cz = Z(c),
      hx = mark.x - cx,
      hz = mark.z - cz,
      hl = Math.hypot(hx, hz) || 1,
      dc = Math.hypot(cx - X(h), cz - Z(h));
    if (S.step === 'slip') {
      // round to the inner side of her, so that she can only go outwards
      const inner = hl > 3 ? [hx / hl, hz / hl] : [(X(pl) - cx) / (dist(c, pl) || 1), (Z(pl) - cz) / (dist(c, pl) || 1)],
        x = cx + inner[0] * 4.4,
        z = cz + inner[1] * 4.4;
      if (Math.hypot(x - X(h), z - Z(h)) < 2 || (dc < 5.5 && ((X(h) - cx) * inner[0] + (Z(h) - cz) * inner[1]) / dc > 0.3)) {
        S.step = 'cut';
        S.t = 32;
      }
      slip.v = dc > 16 ? 2.4 : 1.7;
      return nav.walk(h, x, z, slip, dt, G.every);
    }
    // cut: he drives her, neck low, and she goes, doubting more with every step
    h.say.say('herd', 1);
    c.doubt = clamp(c.doubt + 0.024 * dt, 0, 1);
    c.leadT = 0.4;
    c.leadBy = h;
    if (c.doubt >= 0.999 && hl > 20) {
      c.thief = null;
      S.cow = null;
      S.step = 'circle';
      S.next = pick(60, 90);
      S.t = 6;
      C.lose(c, h);
      return still;
    }
    const bx = X(h) - cx,
      bz = Z(h) - cz,
      k = 3.6 / (Math.hypot(bx, bz) || 1);
    return nav.walk(h, cx + bx * k, cz + bz * k, cut, dt, G.every);
  }
  const back = { v: 4.6, stop: 2, slack: 3, calm: false },
    slip = { v: 1.7, stop: 0.6, slack: 1.6 },
    cut = { v: 1.9, stop: 0.5, slack: 0.8 },
    led = { dir: 0, speed: 1.5, face: null, alert: 0.4, graze: 0, look: null };
  function drop(h, S) {
    if (S.cow) S.cow.thief = null;
    S.cow = null;
    S.step = 'circle';
    S.ang = null;
    S.next = pick(20, 34);
  }
  function earnAll(k, from = null, r = 45) {
    for (const h of G.cows) {
      if (h.dead || h.away || h.calf || (from && dist(h, from) > r)) continue;
      known(h);
      if (h.lord === pl) h.doubt = Math.max(0, h.doubt - k);
      else if (k && !h.expecting) earn(h, k);
    }
  }

  // ---- what a cow (or a bull without a fight) does because of the bull; null = the herd decides
  C.think = (h, dt, ctx) => {
    if (h.calf) return calves.think(h, dt, ctx);
    if (calves.on && !h.bull) return calves.mother(h, dt, ctx);
    if (h.bull) return prowl(h, dt, ctx.d);
    known(h);
    if (scene && scene.h === h) return film.her(h, dt);
    if (courting(h)) return court.answer(h, dt, ctx.d);
    if (h.mode !== 'graze') return null;
    if (h.leadT > 0 && !(h.pressT > 0)) {
      // the thief behind her
      h.leadT -= dt;
      if (!mind.act(h, null)) return still;
      const b = h.leadBy,
        r = h.e.rig,
        a = Math.atan2(X(h) - X(b), Z(h) - Z(b));
      if ((h.pressA = (h.pressA ?? 0) - dt) < 0) {
        h.pressA = 0.15;
        h.pressDir = nav.around(h, a, 1.5, G.every);
      }
      led.dir = r.yaw + clamp(wrap(h.pressDir - r.yaw), -0.5, 0.5);
      led.speed = clamp(2.6 - dist(h, b) * 0.25, 0.9, 2.2);
      return led;
    }
    return kept(h, dt, ctx.d) || (h.bond ? bond.think(h, dt, ctx.d) : null);
  };
  // the herd reports a fright he caused
  C.scared = (h, closing) => {
    if (h.calf || G.time - (h.scareT ?? -9) < 2) return;
    h.scareT = G.time;
    known(h);
    if (h.lord === pl) h.doubt = clamp(h.doubt + 0.12, 0, 1);
    else if (!h.expecting) earn(h, -0.16);
    if (courting(h)) {
      if (h.trust > 0.12) {
        hint('fast', 'Too fast. She has run off', 20);
        court.halt(4, -1);
      } else stop(true);
      h.cool = 6;
    }
  };
  // a car or its horn takes one of them away for a moment. What they were doing is not lost: it waits, and goes on afterwards
  C.shaken = h => {
    if (courting(h) && !scene) court.shaken();
    else if (h.bond?.P) bond.shaken(h);
    else if (calves.on) calves.shaken(h);
  };
  C.reborn = h => {
    h.trust = h.past = null;
    h.his = false;
    h.expecting = false;
    h.courted = false;
    h.drift = null;
    bond.loose(h);
    const i = C.sired.indexOf(h);
    if (i >= 0) C.sired.splice(i, 1);
    if (!h.bull) known(h);
  };

  // ---- voices and victories
  G.on('bugle', ({ who }) => {
    if (who !== pl) return;
    for (const h of G.cows) {
      if (h.dead || h.away || h.calf) continue;
      known(h);
      const d = dist(h, pl);
      if (h.lord === pl) {
        if (d < 50) h.doubt = Math.max(0, h.doubt - (h.drift ? 0.08 : 0.16));
        if (h.bond && d < 70 && !h.drift && !scene) bond.called(h);
        else if (d > 12 && d < 55 && !h.drift && h.mode === 'graze' && !mind.down(h)) {
          h.mode = 'come';
          h.comes = pick(6, 10);
          h.t = pick(7, 12);
        }
        continue;
      }
      if (h.expecting) continue;
      const S = courting(h) ? suit : null,
        asked = S?.step === 'call';
      if (S) court.sung(h, d);
      if (d < 6) {
        if (!asked) earn(h, -0.07); // right into her ear
      } else if (d < 32 && G.time - (h.bugleT || -99) > 14 && (h.sung || 0) < 4) {
        h.bugleT = G.time;
        h.sung = (h.sung || 0) + 1;
        earn(h, 0.02 + 0.08 * h.voice);
        if (!S && h.mode === 'graze' && !mind.down(h) && Math.random() < 0.35 + h.trust && d > 11) {
          h.mode = 'come';
          h.comes = pick(9, 13);
          h.t = pick(4, 7);
        }
      }
    }
    for (const h of G.bulls)
      if (h.sat && /slip|cut/.test(h.sat.step) && dist(h, pl) < 40 && Math.random() < 0.45) {
        drop(h, h.sat);
        h.sat.step = 'back';
        h.sat.t = 4;
        h.sat.x = X(h) + (X(h) - X(pl)) * 0.6;
        h.sat.z = Z(h) + (Z(h) - Z(pl)) * 0.6;
        const o = nav.free(h.sat.x, h.sat.z);
        h.sat.x = o.x;
        h.sat.z = o.z;
      }
  });
  // beating a rival where the cows can see it is worth more than a week of bugling
  function beaten(b) {
    if (!b || !b.bull || b.me || G.time - (b.beatT ?? -99) < 12) return;
    b.beatT = G.time;
    earnAll(0.3, pl, 50);
    if (suit && !scene && dist(suit.h, pl) < 45) suit.proud = 1.5; // she waits until it is really over
    for (const h of G.cows)
      if (h.lord === b) {
        h.lord = null;
        if (h.expecting && dist(h, pl) < 70) {
          C.join(h);
          h.mode = 'come';
          h.comes = 8;
          h.t = 14;
        }
      }
  }
  G.on('unlock', ({ win, lose }) => win?.me && beaten(lose));
  G.on('down', ({ who, by }) => {
    if (who?.bull && !who.me && (by?.me || dist(who, pl) < 14)) beaten(who);
    if (who === suit?.h) stop(true);
    const i = C.harem.indexOf(who);
    if (i >= 0) {
      C.harem.splice(i, 1);
      who.lord = null;
      G.fire('cowleave', { who, to: null });
    }
  });
  G.on('hit', ({ by, to }) => {
    if (scene && (by?.me || to?.me || to === scene.h)) film.cancel();
    if (to && by?.me && !to.bull && !to.me) {
      known(to);
      to.trust = 0;
      to.cool = 60;
      if (courting(to)) stop(true);
      if (to.lord === pl) to.doubt = clamp(to.doubt + 0.6, 0, 1);
      for (const o of G.cows) if (o !== to && !o.dead && dist(o, to) < 25 && o.trust != null && o.lord !== pl) o.trust = Math.max(0, o.trust - 0.2);
    }
  });

  // ---- what he can do right here
  G.offer(() => {
    if (!G.playing || scene || pl.dead || pl.locked) return null;
    if (suit) {
      const h = suit.h,
        d = dist(h, pl);
      if (suit.step === 'stand' && d < 7) return { verb: 'Lay your neck over hers', rank: 9, run: () => (scene = film.begin(h)) };
      const o = court.offer(d),
        s = suit.scent;
      if (o && o.rank > 7) return o;
      if (s && Math.hypot(s.x - X(pl), s.z - Z(pl)) < 2.1 && !me.mode) return { verb: 'Smell where she stood', rank: 7, run: smell };
      return o;
    }
    const n = C.near();
    if (n && n.d < 15 && n.ready > 0.5 && n.trust > 0.1 && !n.who.cool && me.v < 2.4) return { verb: 'Follow her', rank: 4, run: () => C.begin(n.who) };
    return null;
  });
  // nose down where she stood, then up with the lip curled: he reads whether her day has come. She stands and watches him do it
  function smell() {
    if (!suit?.scent || me.mode) return;
    suit.scent = null;
    suit.scents++;
    suit.quiet = 0;
    if (!(me.act('flehmen') !== false && me.mode === 'act')) curl = 4.4;
    earn(suit.h, suit.scents === 1 ? 0.13 : 0.08);
    if (suit.step === 'walk' || suit.step === 'stop') {
      court.halt(5.2, -4);
      suit.calm = 1;
    }
  }
  let curl = 0;

  const info = { who: null, d: 0, trust: 0, ready: 0, state: '', stage: 0 };
  // the closest cow worth courting, and how things stand with her
  C.near = () => {
    let best = suit?.h || null,
      bd = 40;
    if (!best)
      for (const h of G.cows) {
        if (h.dead || h.away || h.calf || h.expecting) continue;
        known(h);
        const d = dist(h, pl) + (ready(h) < 0.5 ? 12 : 0) + (facing(h, 0.9) ? 0 : 4);
        if (d < bd) {
          bd = d;
          best = h;
        }
      }
    if (!best) return null;
    info.who = best;
    info.d = dist(best, pl);
    info.trust = info.stage = best.trust;
    info.ready = ready(best);
    info.state = suit?.h === best ? court.word() : best.mode === 'flee' ? 'runs' : info.ready > 0.5 ? 'calm' : 'not yet';
    return info;
  };
  C.stage = h => (h.expecting ? 1 : (h.trust ?? 0));
  C.ready = ready;
  Object.defineProperties(C, { suit: { get: () => suit }, bond: { get: () => bond }, scene: { get: () => scene }, home: { get: () => home } });

  // ---- the bull's own part: neck stretched low when he drives or courts, and never faster than she walks
  me.acts && (pl.say.lead = lead);
  function lead(c, dt, inp) {
    if (scene) {
      film.him(c, dt);
      return;
    }
    if (suit && court.lead(c, dt, inp)) return;
    if (c.face != null && c.mine) c.face = c.mine = null;
    if (curl > 0) {
      c.want = 0;
      c.dir = null;
    } else if (suit && c.dir != null && c.want < 2.4) {
      // following her, he falls into her step
      const h = suit.h,
        d = dist(h, pl),
        a = Math.abs(wrap(Math.atan2(X(h) - X(pl), Z(h) - Z(pl)) - c.dir));
      if (a < 1.2 && d < 12) c.want = Math.min(c.want, clamp(h.e.rig.v * h.s + (d - 4.2) * 0.4, 0.55, 2.1));
    }
  }
  function posture(dt) {
    if (curl > 0) {
      curl -= dt;
      if (me.v > 1.5 || pl.dead) curl = 0;
      pl.say.say('curl', 1);
      return;
    }
    if (scene || pl.dead || me.mode || (suit && court.posture(dt))) return;
    const calmly = me.v > 0.35 && me.v < 3.6;
    if (suit && suit.h.mode !== 'flee') {
      const d = dist(suit.h, pl);
      if (d < 13 && facing(suit.h, 1.2) && me.v < 2.4) pl.say.say('court', me.v > 0.3 ? 1 : 0.7);
    } else if (herding && calmly) pl.say.say('herd', 1);
  }

  // ---- what he can count on, and what the two films need of the herd
  const NUM = ['no', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine'],
    K = {
      still,
      note,
      hint,
      earn,
      bearing,
      tuned: () => tuned,
      // his call has carried: whoever has no cows of his own turns this way
      heard() {
        let n = 0;
        for (const b of G.bulls) {
          if (b.dead || b.away || b.part || G.cows.some(c => c.lord === b && !c.dead && !c.away)) continue;
          const s = sat(b);
          b.sore = 0;
          s.nerve = 0.4;
          s.next = pick(6, 12) + 9 * n++;
          s.call = pick(3, 7);
          s.wait = 0;
          b.reply = 0;
        }
      },
    },
    pair = makePair(G),
    court = makeSuit(G, C, K, pair),
    film = makeScene(G, C, K, pair),
    bond = makeBond(G, C, K, pair);
  // the picture is dark: from now on she is with calf and stays with him
  C.won = (h, p) => {
    h.expecting = true;
    h.ready = 0;
    stop(false);
    clock += 0.8;
    for (const g of mind.groups.values()) g.t = Math.min(g.t, 30);
    home.x = p.x;
    home.z = p.z;
    if (!C.sired.includes(h)) C.sired.push(h);
    G.fire('courted', { who: h });
    C.join(h);
    G.fire('sired', { who: h, n: C.sired.length, look: h.look || 'the cow' });
  };
  // the film is over
  C.after = h => {
    scene = null;
    bond.tie(h);
    const n = C.sired.length,
      she = h.look || 'the cow';
    note(
      n > 1
        ? `${she[0].toUpperCase() + she.slice(1)} stays with you. In June there will be ${NUM[n] || n} calves`
        : `${she[0].toUpperCase() + she.slice(1)} stays with you. In June there will be a calf`,
    );
    later = { t: 5.5, f: () => hint('call', 'She goes where you go. If you lose her, call', 600) };
  };
  // it came to nothing: she still stands there
  C.again = h => {
    scene = null;
    h.courted = true;
    if (suit) suit.step = 'stand';
  };

  // two animals who lean on each other are let through by the rule that keeps bodies apart
  const solve = G.contacts.solve;
  G.contacts.solve = function (E, others) {
    return solve.call(this, E, E.with ? others.filter(o => o !== E.with) : others);
  };

  const calves = makeCalves(G, sh, C);
  C.june = n => calves.june(n);
  C.calves = calves;

  C.update = dt => {
    if (!G.playing && !calves.on) return;
    clock += dt / 110;
    if (later && !scene && (later.t -= dt) < 0) {
      const { f } = later;
      later = null;
      f();
    }
    C.day = typeof G.story?.day === 'number' ? G.story.day : clock;
    if (calves.on) calves.update(dt);
    else {
      if ((slowT += dt) > 0.12) {
        keep(slowT);
        slowT = 0;
      }
      if (suit && !scene) watch(dt);
      if (scene) film.play(dt);
      bond.update(dt);
    }
    posture(dt);
  };
  function watch(dt) {
    const S = suit,
      d = dist(S.h, pl);
    if (S.scent && (S.scent.t -= dt) < 0) S.scent = null;
    const busy = pl.locked || pl.mode === 'fight' || G.rival.foe?.()?.mode === 'fight';
    S.busy = busy || S.proud > 0; // she does not walk into a fight
    if (S.proud > 0 && !busy && (S.proud -= dt) <= 0) court.seen();
    // too far behind for too long and she goes back to her grass
    const comes = S.eager && S.step === 'near'; // it is she who is on her way
    S.lost = d > 24 && !S.h.road?.s && !comes ? S.lost + dt : Math.max(0, S.lost - dt);
    if (S.lost > (busy ? 45 : S.proud > 0 ? 20 : 8) || pl.dead) {
      earn(S.h, -0.08);
      hint('lost', 'You were too far behind. She has gone back to her grass', 30);
      S.h.cool = 4;
      stop(false);
    }
  }
  return C;
}
