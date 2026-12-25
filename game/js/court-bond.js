// A cow he has won stays by him: walks behind his shoulder while he walks, feeds where he feeds, lies down beside him, comes when he
// calls, and now and then lays her cheek against his neck for no reason at all. She does not run after him, and she waits while he works.
import { clamp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';

const pick = (a, b) => a + (b - a) * Math.random();

export function makeBond(G, C, K, pair) {
  const { pl, herd } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    { still } = K,
    B = { list: [] },
    go = { dir: 0, speed: 0, face: null, alert: 0, graze: 0, look: null },
    BEHIND = { v: 1.2, stop: 0.7, slack: 1.6, on: true },
    CALLED = { v: 3, stop: 3.4, slack: 2, calm: false },
    BED = { v: 1.0, stop: 0.6, slack: 0.8 },
    LEAN = { side: 1, turn: 14 };
  let walked = 0, // for how long he has been walking calmly, standing, running
    stood = 0,
    ran = 0,
    works = false;

  B.tie = h => {
    if (!B.list.includes(h)) B.list.push(h);
    h.bond = { side: B.list.length % 2 ? 1 : -1, step: 'near', t: 0, next: pick(12, 22), P: null };
  };
  B.loose = h => {
    const i = B.list.indexOf(h);
    if (i >= 0) B.list.splice(i, 1);
    if (h.bond?.P) pair.part(h);
    h.bond = null;
  };
  // his voice: she lifts her head, answers and comes
  B.called = h => {
    if (h.bond && h.bond.step !== 'called' && dist(h, pl) > 5) to(h, 'called', 26);
  };
  B.shaken = h => to(h, 'near');
  const to = (h, step, t = 0) => {
    const b = h.bond;
    if (b.P) {
      pair.part(h);
      b.P = null;
    }
    b.step = step;
    b.from = G.time;
    b.hum = false;
    b.t = t;
    b.n = 0;
    h.way = null;
    h.there = false;
  };
  B.update = dt => {
    const v = me.v;
    walked = v > 0.35 && v < 2.7 ? Math.min(6, walked + dt) : Math.max(0, walked - 2 * dt);
    stood = v < 0.2 && !pl.dead ? stood + dt : 0;
    ran = v > 3.3 ? ran + dt : 0;
    // strays to be fetched, a cow to be turned back, a fight: she stays where she is and waits for him
    works =
      !!C.herding ||
      pl.mode === 'fight' ||
      !!pl.locked ||
      !!C.suit ||
      G.cows.some(h => !h.dead && !h.away && !h.calf && !h.lord && h.expecting && dist(h, pl) < 45);
    for (let i = B.list.length; i--; ) {
      const h = B.list[i];
      if (h.dead || h.away || h.lord !== pl) B.loose(h);
    }
  };

  B.think = (h, dt, d) => {
    const b = h.bond,
      r = h.e.rig,
      lying = !!G.needs?.lying;
    if (h.part || (h.mode === 'graze' && h.t > 0) || pl.dead) return b.step === 'near' ? null : (to(h, 'near'), null);
    b.t -= dt;
    b.next -= dt;
    still.alert = 0.15;
    still.graze = 0;
    still.look = null;
    // feeding near him means feeding near him
    const g = h.group;
    if (g && d < 16 && g.phase === 'feed' && g.m.every(o => o.bond)) {
      g.x += (X(pl) - g.x) * Math.min(1, dt * 0.4);
      g.z += (Z(pl) - g.z) * Math.min(1, dt * 0.4);
    }
    if (b.step === 'near' || b.step === 'wait') {
      if (b.step === 'wait' && d < 9) b.step = 'near';
      if (lying && d < 15) return to(h, 'lie'), still;
      if (works || mind.down(h)) return null;
      // She comes along when he goes on, or when he has long been standing somewhere else. Where she stops is well inside of where she
      // sets off, and she does not change her mind every moment
      const i = B.list.indexOf(h);
      if (b.step === 'near' && d < 16.5 && G.time - (b.from ?? -9) > 2)
        if ((d > 5.4 && stood === 0 && walked > 0.9 + 0.5 * i) || (stood > 5 && d > 8.5 + 1.7 * i)) return to(h, 'follow'), still;
      if (b.next < 0 && stood > 3 && d < 8 && !me.mode && !(me.graze > 0.3)) return to(h, 'nuzzle', 14), still;
      if (b.step === 'wait' && b.t > 0 && mind.act(h, null)) {
        // she looks after him
        h.say.say('wait', 0.8);
        return Object.assign(mind.regard(h, X(pl), Z(pl), 1.1), { alert: 0.6, graze: 0, look: null });
      }
      return null;
    }
    if (b.step !== 'lie' && !mind.act(h, null)) return still;
    return STEPS[b.step](h, dt, d, b, r, lying);
  };
  const STEPS = {
    follow(h, dt, d, b, r) {
      if (ran > 0.8 || d > 17 || works) {
        to(h, 'wait', 4.5);
        if (d < 40) mind.mew(h);
        return still;
      }
      const i = B.list.indexOf(h),
        a = me.yaw + Math.PI - b.side * 0.55,
        k = 3.7 + i * 1.7,
        x = X(pl) + Math.sin(a) * k,
        z = Z(pl) + Math.cos(a) * k,
        gap = Math.hypot(x - X(h), z - Z(h));
      if (stood > 1.2 && G.time - b.from > 1.5 && (d < 5 + i * 1.7 || gap < 1)) return to(h, 'near'), still;
      // she keeps the pace he keeps
      BEHIND.v = clamp(me.v * 0.9 + (gap - 0.8) * 0.45, 0.5, 2.7);
      const inp = nav.walk(h, x, z, BEHIND, dt, G.every);
      inp.look = null;
      return inp;
    },
    called(h, dt, d, b) {
      if (b.n) {
        // here I am
        h.say.say(b.t > 1.4 ? 'curious' : 'content', 0.9);
        if (b.t < 0) to(h, 'near');
        return Object.assign(mind.regard(h, X(pl), Z(pl), 0.8), { alert: 0.3, graze: 0, look: null });
      }
      if (b.t > 25.2) {
        still.look = Math.atan2(X(pl) - X(h), Z(pl) - Z(h));
        still.alert = 0.9;
        return still;
      }
      if (!b.said) {
        b.said = true;
        mind.mew(h, 1.4);
      }
      CALLED.v = d > 16 ? 3.6 : d > 8 ? 2.6 : 1.3;
      const inp = nav.walk(h, X(pl), Z(pl), CALLED, dt, G.every);
      inp.look = null;
      if (h.there || b.t < 0) {
        b.said = false;
        b.n = 1;
        b.t = 2.6;
      }
      return inp;
    },
    // a bed at his side
    lie(h, dt, d, b, r, lying) {
      if (!lying) {
        // he is up, so she gets up too, but not at once
        if (!b.n) {
          b.n = 1;
          b.t = pick(1, 2.6);
        }
        if (b.t < 0 && mind.act(h, null)) to(h, 'near');
        return still;
      }
      if (mind.down(h)) return still;
      const i = B.list.indexOf(h),
        k = (2.5 + 1.6 * (i >> 1)) * b.side,
        x = X(pl) + Math.cos(me.yaw) * k - Math.sin(me.yaw) * 0.5,
        z = Z(pl) - Math.sin(me.yaw) * k - Math.cos(me.yaw) * 0.5;
      if (!b.set) {
        if (!mind.act(h, null)) return still;
        const inp = nav.walk(h, x, z, BED, dt, G.every);
        inp.look = null;
        if (!h.there && b.t > -14) return inp;
        b.set = true;
      }
      const e = wrap(me.yaw + 0.3 * b.side - r.yaw);
      if (Math.abs(e) > 0.5 && b.t > -22) {
        go.dir = r.yaw + clamp(e, -0.34, 0.34);
        go.speed = 0.35;
        go.alert = 0.1;
        return go;
      }
      if (r.v < 0.12 && !mind.act(h, 'lie') && !r.mode) h.say.say('cud', 0.9);
      return still;
    },
    // to his shoulder, a few licks, her cheek against his neck
    nuzzle(h, dt, d, b) {
      const P = (b.P ??= { h: pl, o: h, side: pair.side(pl, h), yaw: me.yaw, wide: 0.78, lag: -0.8, in: false });
      if (stood === 0 || b.t < 0 || (me.mode && me.mode !== 'act')) {
        b.next = pick(30, 60);
        return to(h, 'near'), still;
      }
      P.yaw = me.yaw;
      if (!b.n) {
        const there = pair.come(P, go);
        if (P.in && !h.with) pair.join(h, pl);
        go.alert = 0;
        go.look = null;
        if (there) {
          b.n = 0.001;
          b.t = 9;
        }
        return go;
      }
      b.n += dt;
      if (b.n < 3.4) {
        if (!b.hum) {
          b.hum = true;
          mind.hum(h);
        }
        pair.muzzle(P, b, b.n, 'tongue', ss(2.9, 3.4, b.n), 0.5);
      } else {
        LEAN.side = -P.side;
        h.say.say('lean', 1, null, LEAN);
      }
      if (b.n > 6.5) {
        b.next = pick(35, 75);
        to(h, 'near');
      }
      return pair.hold(P, go);
    },
  };
  return B;
}
