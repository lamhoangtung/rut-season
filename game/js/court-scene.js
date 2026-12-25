// The film of the two of them. He comes to her side, two quiet things out of four, and between them both look up at the same sound. They
// walk off together, she looks at him, they stop, she leans over to him and the picture goes dark. Some hours later they stand side by
// side, he calls over her, she moves closer, somebody far away has heard it, and they look at each other.
// Any key ends it at once.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';
import { makeShots } from './court-shots.js';

const pick = (a, b) => a + (b - a) * Math.random();
// where he stands beside her for each of them (metres ahead of her), how long it lasts, from where it is seen best (0 = from ahead of
// them, more = from his side, less = from hers), and who likes it
const QUIET = {
  over: { lag: -1.12, T: 4.5, from: [-0.8, -0.4, -1.2, 0.7], like: h => 0.9 },
  lick: { lag: -0.8, T: 4.6, from: [0.3, 0.6, -0.1, 1.0], like: h => 0.3 + h.warm },
  rest: { lag: -0.55, T: 4.2, from: [-0.15, 0.3, -0.5, 0.8], like: h => 0.3 + h.slow },
  nose: { lag: -0.42, T: 6.2, from: [0.15, -0.1, 0.4, -0.35], like: h => 0.2 + h.frank },
};
const WALK = -0.3; // and when they walk side by side
// Where their heads are once each part is under way, for a camera that has to choose its place before they get there: poll and lips,
// metres ahead of the heart, out to his side and above the ground, for an animal of size 1
const HEADS = {
  come: { his: [1.25, -0.03, 1.39, 1.76, -0.03, 1.42], hers: [1.01, 0.32, 1.54, 1.23, 0.75, 1.36] },
  over: { his: [1.03, -0.37, 1.5, 1.18, -0.79, 1.26], hers: [1.18, 0.01, 1.46, 1.64, 0.01, 1.24] },
  lick: { his: [1.29, -0.21, 1.31, 1.62, -0.55, 1.13], hers: [1.19, 0.05, 1.47, 1.63, 0.03, 1.23] },
  hark: { his: [1.12, -0.05, 1.61, 1.6, -0.1, 1.43], hers: [1.12, 0, 1.58, 1.6, 0, 1.42] },
  hark2: { his: [1.2, -0.11, 1.5, 1.64, -0.27, 1.28], hers: [1.12, 0.21, 1.5, 1.48, 0.5, 1.29] },
  rest: { his: [1.15, -0.44, 1.3, 1.56, -0.58, 1.04], hers: [1.18, -0.07, 1.47, 1.63, -0.12, 1.25] },
  nose: { his: [1.23, 0.1, 1.1, 1.7, 0.29, 1.03], hers: [1.1, 0.24, 1.52, 1.44, 0.55, 1.31] },
  walk: { his: [1.25, -0.06, 1.39, 1.7, -0.18, 1.19], hers: [1.12, 0.23, 1.47, 1.49, 0.52, 1.27] },
  walk2: { his: [1.22, -0.03, 1.47, 1.67, -0.1, 1.25], hers: [1.18, 0.14, 1.46, 1.62, 0.22, 1.22] },
  after: { his: [1.18, -0.03, 1.55, 1.63, -0.08, 1.45], hers: [1, 0.02, 0.6, 1.2, 0.02, 0.15] },
  after2: { his: [1.17, 0, 1.56, 1.6, 0.05, 1.38], hers: [1.14, 0.12, 1.52, 1.57, 0.3, 1.32] },
};

export function makeScene(G, C, K, pair) {
  const { pl, herd, snd, world, height } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    { still, note } = K,
    shots = makeShots(G),
    pt = { x: 0, y: 0, z: 0 },
    pt2 = { x: 0, y: 0, z: 0 },
    hersAt = { x: 0, y: 0, z: 0 },
    go = { dir: 0, speed: 0, face: null },
    stroll = { dir: 0, speed: 1.0, face: null, alert: 0, graze: 0, look: null },
    NOSE = { head: -26 },
    HIS = { head: -9 },
    OVER = { head: -30 },
    LEAN = { side: 1, turn: 14 },
    M = { on: null };
  let S = null,
    before = null, // the music that was playing
    was = []; // what they did last time

  M.begin = h => {
    const side = pair.side(h, pl);
    S = M.on = {
      h,
      P: { h, o: pl, side, yaw: h.e.rig.yaw, wide: 0.72, lag: -1.12, in: false },
      step: 'come',
      t: 0,
      all: 0,
      i: -1,
      dark: false,
      skip: false,
    };
    S.list = choose(h);
    for (const b of G.bulls) b.sore = Math.max(b.sore || 0, 40); // nobody disturbs them
    shots.begin();
    before = K.tuned() ? 'calm' : snd.score?.mood;
    stage();
    S.P.lag = lag(S.list[0]);
    pair.join(h, pl);
    cut('wide', [0.85, -0.85, 0.5, -0.5, 1.2], 0.3, 0.35, { fresh: true });
    G.fire('court', { who: h, stage: 1 });
    return S;
  };
  // two of the four, by her temper, not the same two as last time; he moves up along her side from one to the next
  function choose(h) {
    let best = null,
      bq = -1;
    const n = Object.keys(QUIET);
    for (const a of n)
      for (const b of n) {
        if (QUIET[a].lag >= QUIET[b].lag) continue;
        const q =
          (QUIET[a].like(h) + QUIET[b].like(h)) *
          (0.5 + Math.random()) *
          (was.includes(a) && was.includes(b) ? 0.2 : was.includes(a) || was.includes(b) ? 0.7 : 1);
        if (q > bq) {
          bq = q;
          best = [a, b];
        }
      }
    return (was = best);
  }
  const lag = n => (n === 'nose' ? pair.lag(S.h, QUIET[n].lag) : QUIET[n].lag);
  // The film starts with a cut, so they may as well stand where the ground is open and the grass short, with the low sun beside
  // or behind them: whoever looks into their faces then sees their breath and a bright edge round both
  function stage() {
    const { h, P } = S;
    let best = null,
      bq = -1e9;
    const x0 = X(h),
      z0 = Z(h),
      spots = [[x0, z0, 0]];
    for (let i = 0; i < 26; i++) {
      const a = Math.random() * 6.283,
        d = 2 + Math.random() * 11;
      spots.push([x0 + Math.sin(a) * d, z0 + Math.cos(a) * d, d]);
    }
    for (const m of world.land?.meadows || [])
      for (let i = 0; i < 5; i++) {
        const x = m.x + pick(-0.45, 0.45) * m.r,
          z = m.z + pick(-0.45, 0.45) * m.r,
          d = Math.hypot(x - x0, z - z0);
        if (d < 26) spots.push([x, z, d * 0.5]);
      }
    for (const [x, z, d] of spots) {
      if (d && (!mind.good(x, z) || !nav.clear(x0, z0, x, z, 6))) continue;
      const yaw = shots.sun + pick(1.75, 2.35) * (Math.random() < 0.5 ? -1 : 1),
        q = -d * 0.05 + (world.land?.shortAt?.(x, z) ? 0.9 : 0) - open(x, z) + (nav.clear(x, z, x + Math.sin(yaw) * 8, z + Math.cos(yaw) * 8, 0.5) ? 1.1 : 0);
      if (q > bq) {
        bq = q;
        best = { x, z, yaw };
      }
    }
    best ||= { x: x0, z: z0, yaw: h.e.rig.yaw };
    h.e.rig.stopAct?.();
    h.e.rig.place(best.x / h.s, best.z / h.s, best.yaw);
    h.way = null;
    P.yaw = best.yaw;
    P.in = true;
    const p = pair.place(P, -2.5, 0.78);
    me.place(p.x, p.z, best.yaw);
  }
  // how much stands about within a camera's reach
  function open(x, z) {
    let n = 0;
    for (const o of world.solids) {
      const d = Math.hypot(o.x - x, o.z - z);
      if (d < 9 && (o.h || 1) > 0.5) n += d < 3 ? 1.5 : 0.35;
    }
    if (!world.solids.some(o => o.tree)) for (const o of world.trees || []) if (Math.hypot(o.x - x, o.z - z) < 9) n += 0.35;
    // the others may graze behind them, but another bull does not belong in this picture
    for (const o of G.all)
      if (o !== S?.h && !o.away) n += o.bull ? Math.max(0, 20 - Math.hypot(X(o) - x, Z(o) - z)) * 0.16 : Math.max(0, 7 - Math.hypot(X(o) - x, Z(o) - z)) * 0.12;
    const p = G.car?.group?.position;
    if (p) n += Math.max(0, 12 - Math.hypot(p.x - x, p.z - z)) * 0.3;
    return n + Math.max(0, 15 - Math.abs(x - G.roadX(z))) * 0.4;
  }

  // ---- pictures
  let cutting = false;
  const A = { x: 0, y: 0, z: 0 },
    F = { x: 0, y: 0, z: 0 },
    N = { x: 0, y: 0, z: 0 },
    H1 = { x: 0, y: 0, z: 0 },
    H2 = { x: 0, y: 0, z: 0 },
    his = {},
    hers = {},
    two = [pl, null];
  // a head as the camera's place finder wants it: poll, lips, size
  const skull = (q, out) => {
    const p = q.e.rig.P[q.e.rig.ix.head],
      n = q.say.nose(N);
    out.x = p.x * q.s;
    out.y = p.y * q.s;
    out.z = p.z * q.s;
    out.nx = n.x;
    out.ny = n.y;
    out.nz = n.z;
    out.s = q.s;
    out.horn = q === pl;
    return out;
  };
  // the same for a head that is not there yet: k = a line of HEADS, (x, z) = where its heart will be
  const will = (q, k, x, z, yaw, side) => {
    const s = Math.sin(yaw),
      c = Math.cos(yaw),
      g = q.s,
      y = height(x, z),
      o = side;
    return {
      x: x + (s * k[0] + c * o * k[1]) * g,
      y: y + k[2] * g,
      z: z + (c * k[0] - s * o * k[1]) * g,
      nx: x + (s * k[3] + c * o * k[4]) * g,
      ny: y + k[5] * g,
      nz: z + (c * k[3] - s * o * k[4]) * g,
      s: g,
      horn: q === pl,
    };
  };
  const mix = (a, b) => {
    const o = { ...a };
    for (const n of ['x', 'y', 'z', 'nx', 'ny', 'nz']) o[n] = lerp(a[n], b[n], 0.5);
    return o;
  };
  // Both heads at the beginning, in the middle and at the end of the picture that starts now. fresh = they have only just been put
  // there, so their bones still are where they were. gone = metres they come towards the lens meanwhile
  function heads(fresh, gone) {
    const { h, P, Q } = S,
      T = HEADS[S.step] || HEADS.come,
      E = HEADS[S.step + '2'] || T,
      yaw = P.yaw,
      a = Q ? { x: X(pl), z: Z(pl) } : { ...pair.place(P, S.step === 'walk' ? WALK : P.lag) },
      b = Q ? { ...pair.place(Q, -0.75, 1) } : { x: X(h), z: Z(h) },
      end = { his: will(pl, E.his, a.x, a.z, yaw, P.side), hers: will(h, E.hers, b.x, b.z, yaw, P.side), on: gone },
      now = fresh
        ? { his: will(pl, T.his, X(pl), Z(pl), yaw, P.side), hers: will(h, T.hers, X(h), Z(h), yaw, P.side), on: 0 }
        : { his: skull(pl, {}), hers: skull(h, {}), on: 0 },
      half =
        S.step === 'walk'
          ? { his: will(pl, T.his, a.x, a.z, yaw, P.side), hers: will(h, T.hers, b.x, b.z, yaw, P.side) }
          : { his: mix(now.his, end.his), hers: mix(now.hers, end.hers) };
    half.on = gone * 0.5;
    return [now, half, end];
  }
  // A new picture. from = wished angles as in QUIET, fwd = how far ahead of her heart it looks (metres), slide = how far the camera
  // drifts, along = it goes with them, gone = how far they walk. faces = it looks at their heads instead: 0 hers, 1 his, in between both
  function cut(kind, from, fwd, slide = 0.3, o = {}) {
    const { h, P } = S,
      mid = out => {
        const s = Math.sin(P.yaw),
          c = Math.cos(P.yaw);
        out.x = lerp(X(h), X(pl), 0.5) + s * fwd;
        out.z = lerp(Z(h), Z(pl), 0.5) + c * fwd;
        out.y = height(out.x, out.z) + (o.y ?? 1.25);
        return out;
      },
      head = (q, out) => {
        skull(q, out);
        out.x = lerp(out.x, out.nx, 0.4);
        out.y = lerp(out.y, out.ny, 0.4);
        out.z = lerp(out.z, out.nz, 0.4);
        return out;
      },
      both = out => {
        head(pl, H1);
        head(h, H2);
        for (const n in out) out[n] = lerp(H2[n], H1[n], o.faces);
        out.y += 0.06;
        return out;
      },
      at = o.faces == null ? mid({}) : both({ x: 0, y: 0, z: 0 }),
      eye = o.faces == null ? null : { ...at },
      when = heads(o.fresh, (o.gone || 0) * (1 - (o.along || 0))),
      b = shots.find(
        kind,
        at,
        P.yaw,
        from.map(w => w * P.side),
        ((two[1] = h), two),
        when,
        o,
      ),
      t0 = S.all,
      x0 = at.x,
      z0 = at.z,
      D = { a: 0, v: 0, k: 0, wait: 0, room: QUIET[S.step] ? 0.03 : 0.15, yaw: P.yaw }; // where they touch there is hardly any air
    // it drifts to the side where they come further apart
    const drift = k => {
      F.x = b.x + Math.cos(b.a) * slide * k;
      F.y = b.y;
      F.z = b.z - Math.sin(b.a) * slide * k;
      return shots.gap(F, when[2].his, when[2].hers);
    };
    const l = drift(-1),
      e = drift(1),
      k = Math.abs(l - e) < 0.01 ? (Math.random() < 0.5 ? -1 : 1) : l > e ? -1 : 1;
    let look = at;
    S.cuts = (S.cuts || 0) + 1;
    cutting = true;
    S.shot = {
      kind,
      fov: b.fov,
      time: 90,
      sway: 0.6,
      at() {
        if (!eye) return (look = mid(A));
        // it follows the heads as a hand would, a little late
        both(A);
        const w = 1 - Math.exp(-2.6 * (G.dt || 0.016));
        for (const n in eye) eye[n] += (A[n] - eye[n]) * w;
        return (look = eye);
      },
      a: b.a,
      from() {
        const u = (S?.all ?? t0) - t0,
          d = slide * (u / 5) * k,
          m = o.along ? mid(H1) : null;
        F.x = b.x + Math.cos(b.a) * d + (m ? (m.x - x0) * o.along : 0);
        F.z = b.z - Math.sin(b.a) * d + (m ? (m.z - z0) * o.along : 0);
        F.y = Math.max(height(F.x, F.z) + b.u, b.y - 0.4);
        // and when they move and one head comes over the other, it walks round them a little
        return shots.round(D, F, look, skull(pl, his), skull(h, hers), G.dt || 0.016, two);
      },
    };
    // whoever moves the stick or presses anything during a film has seen enough
    G.view.cine?.(S.shot, () => {
      if (!cutting && S) S.skip = true;
    });
    cutting = false;
  }
  const fade = (on, t = 1.2) => {
    if (G.hud.fade) return G.hud.fade(on ? 1 : 0, t);
    if (typeof document === 'undefined' || !document.body) return;
    if (!cloth) {
      cloth = document.createElement('div');
      cloth.style.cssText = 'position:fixed;inset:0;background:#120b06;opacity:0;pointer-events:none;z-index:5';
      document.body.append(cloth);
    }
    cloth.style.transition = `opacity ${t}s ease-in-out`;
    void cloth.offsetWidth;
    cloth.style.opacity = on ? 1 : 0;
  };
  let cloth = null; // the page's own if it has one

  // ---- his part and hers
  M.him = (c, dt) => {
    const { h, P } = S;
    c.face = null;
    if (S.step === 'come') {
      if (pair.come(P, go)) quiet();
    } else if (S.step === 'after' || S.step === 'gone') {
      c.dir = null;
      c.want = 0;
      return;
    } else pair.hold(P, go, S.step === 'walk' ? WALK : P.lag, h.e.rig.v * h.s);
    c.dir = go.dir;
    c.want = go.speed;
    c.face = go.face;
    c.mine = 1;
  };
  M.her = (h, dt) => {
    const { P, t } = S,
      r = h.e.rig;
    still.alert = 0;
    still.graze = 0;
    still.look = null;
    if (!mind.act(h, null)) return still;
    LEAN.side = P.side;
    if (S.step === 'come') {
      still.look = toHim(h, 1.2);
      h.say.say('wait', 0.7);
    } else if (S.step === 'hark') {
      // she has heard it first, and it is she who turns back to him first
      if (t > 0.5) still.look = t < 1.9 ? S.hear : toHim(h, 0.6);
      h.say.say(t < 2.1 ? 'wait' : 'content', 1);
    } else if (S.step === 'over') h.say.say('content', 1);
    else if (S.step === 'lick') h.say.say(t < 0.7 ? 'content' : 'lean', 1, null, LEAN);
    else if (S.step === 'rest')
      me.acts.touch || t < 0.7 ? h.say.say('content', 1) : h.say.say('lean', 1, null, LEAN); // she keeps still for his cheek
    else if (S.step === 'nose') t < 1.6 ? h.say.say('content', 1) : h.say.say('reach', ss(1.6, 2.5, t), pair.meet(P, S, -1, hersAt), NOSE);
    else if (S.step === 'walk') {
      P.yaw = r.yaw;
      S.course ??= S.dir = r.yaw;
      if ((S.look = (S.look || 0) - dt) < 0) {
        S.look = 0.2;
        // a step round a stone if need be, but always back to the way they set out on
        S.dir = S.course + clamp(wrap(nav.around(h, S.course, 1.2, G.all) - S.course), -0.5, 0.5);
      }
      stroll.dir = r.yaw + clamp(wrap(S.dir - r.yaw), -0.2, 0.2);
      stroll.speed = 1 - ss(3, 3.8, t);
      // on the way she turns her head to him. Then they stop, and she leans over
      stroll.look = t > 0.9 && t < 2.7 ? toHim(h, 0.7) : null;
      if (stroll.speed > 0.05) return stroll;
      h.say.say('lean', ss(3.7, 4.4, t), null, LEAN);
    } else if (S.step === 'after') return beside(h, dt);
    return still;
  };
  // where he is for her eyes, as far as her neck turns without effort
  const toHim = (h, most) => {
    const y = h.e.rig.yaw,
      p = me.P[me.ix.head];
    return y + clamp(wrap(Math.atan2(p.x * pl.s - X(h) - Math.sin(y) * h.s, p.z * pl.s - Z(h) - Math.cos(y) * h.s) - y), -most, most);
  };
  // he only turns a little: there are antlers on that head
  const toHer = most => {
    const y = me.yaw,
      p = S.h.e.rig.P[S.h.e.rig.ix.head],
      m = me.P[me.ix.head];
    return y + clamp(wrap(Math.atan2(p.x * S.h.s - m.x * pl.s, p.z * S.h.s - m.z * pl.s) - y), -most, most);
  };
  const look = a => {
    if (a != null || S.looks) me.lookAt = a;
    S.looks = a != null;
  };
  const next = step => {
    S.step = step;
    S.t = 0;
    S.half = false;
  };
  // the next of the quiet things, or off they go
  function quiet() {
    if (!S.i && S.step !== 'hark') {
      // but first both have heard something. He has let go of her and comes up beside her head
      S.P.lag = lag(S.list[1]);
      next('hark');
      return cut('heads', [0.3, -0.3, 0.65, -0.65], 0, 0.25, { faces: 0.5, fov: 29 });
    }
    const n = S.list[++S.i],
      q = QUIET[n];
    if (!n) {
      next('walk');
      // from ahead of them and a little to the side: two faces, two breaths, and the light behind
      return cut('ahead', [0.4, -0.4, 0.15, -0.65, 0.65], 0.75, 0.2, { along: 0.8, gone: 3.4, y: 1.3 });
    }
    S.P.lag = lag(n);
    next(n);
    if (S.i) cut('heads', q.from, 0, 0.35, { faces: 0.5 });
    else cut('both', q.from, 0.6, 0.35);
  }

  M.play = dt => {
    const { h, P } = S;
    S.t += dt;
    S.all += dt;
    snd.mood?.('tender', 0.35 + 0.5 * ss(0, 11, S.all));
    if (G.rest > 20) G.rest = 20; // or he would begin to graze, as he does when nobody plays
    if (pl.dead || h.dead) return M.cancel();
    if (S.skip && !S.won) {
      // straight to the end of it
      fade(true, 0.15);
      settle(h, true);
      fade(false, 0.7);
      return end();
    }
    if (S.skip) return end();
    const t = S.t,
      k = QUIET[S.step];
    if (S.step === 'come') {
      pl.say.say('court', 1);
      if (!S.low && t > 0.6) {
        S.low = true;
        snd.murmur?.(0, 0.9, pl);
      }
      if (t > 5) quiet(); // held up by something
    } else if (S.step === 'hark') {
      if (!S.hear && t > 0.2) {
        // a raven somewhere over there, past the camera and not into it
        const off = wrap(S.shot.a - P.yaw);
        S.hear = P.yaw + (off > 0 ? -1 : 1) * pick(0.35, 0.55);
        snd.far?.('raven', 0.8 * Math.sin(S.hear - S.shot.a), 0.8, { gain: 0.2, rank: 5, wet: 0.14 });
      }
      pl.say.say(t < 2.3 ? 'proud' : 'content', 1);
      look(t < 0.7 ? null : t < 2.3 ? S.hear : toHer(0.12));
      if (t > 3.3) quiet();
    } else if (k) {
      look(null);
      if (S.i && !S.word && t > 1.8) {
        // a word from her
        S.word = true;
        mind.hum(h);
      }
      if (S.step === 'over') {
        // his head goes up and over, then his throat comes down on her back, just behind the withers
        const up = 1 - ss(0.8, 2.1, t) + ss(k.T - 0.7, k.T, t);
        pair.withers(h, -P.side * 0.26, 0.5 * up, pt);
        pl.say.say('reach', ss(0, 0.8, t), pt, OVER);
      } else if (S.step === 'lick') {
        pair.muzzle(P, S, t, 'tongue', ss(k.T - 0.7, k.T, t));
      } else if (S.step === 'rest') me.acts.touch ? pair.muzzle(P, S, t, 'cheek', ss(k.T - 0.7, k.T, t), 0.5) : pl.say.say('content', 1);
      else if (t < 1.6)
        pl.say.say('proud', 1); // up and past her neck first
      else pl.say.say('reach', ss(1.9, 2.8, t), pair.meet(P, S, 1, pt), HIS);
      if (!S.i && !S.half && t > k.T * 0.52) {
        // once closer in the middle of the first
        S.half = true;
        if (S.step === 'over') cut('close', [-0.7, -1.1, -0.35], 0, 0.15, { faces: 1, one: 0 });
        else cut('close', [0.55, 0.95, 0.2, -0.2], 0, 0.15, { faces: 0.55 });
      }
      if (t > k.T) quiet();
    } else if (S.step === 'walk') {
      look(t > 1.7 && t < 2.9 ? toHer(0.15) : null);
      if (t > 3.6) pl.say.say('content', ss(3.6, 4.4, t));
      if (t > 5 && !S.dark) {
        S.dark = true;
        fade(true, 1.3);
      }
      if (t > 6.4) {
        settle(h, false);
        next('after');
        S.dark = false;
        S.seen = 0;
        cut('wide', [-0.75, -1.3, 0.7, 1.3], 0.35, 0.5, { y: 1.35, fresh: true });
        fade(false, 1.4);
      }
    } else if (S.step === 'after') {
      if (t > 2 && !S.seen) {
        // he calls, so that everybody knows
        S.seen = 1;
        me.bugle();
      }
      if (S.seen === 1 && t > 4.4) {
        S.seen = 2;
        cut('both', [-0.9, -0.45, -1.3, 0.6], 0.8, 0.3, { faces: 0.5, fov: 28 });
      }
      if (S.seen === 2 && t > 7) {
        // and somebody has heard it
        S.seen = 3;
        snd.answer?.(pick(-0.7, 0.7), 0.5, 0, null);
        // over there, past the camera and not into it
        const off = wrap(S.shot.a - P.yaw);
        S.far = P.yaw + (off > 0 ? -1 : 1) * pick(0.45, 0.85);
        K.heard();
      }
      if (S.far != null) {
        look(t < 9.3 ? S.far : toHer(0.35));
        pl.say.say(t < 9.3 ? 'proud' : 'content', 0.8);
      }
      if (t > 11.6) end();
    }
  };
  // afterwards she stands half a length behind his shoulder, crops a mouthful, and steps closer when he calls
  function beside(h, dt) {
    const r = h.e.rig,
      P = S.Q;
    if (S.t < 3.2) {
      still.graze = 1;
      return still;
    }
    P.yaw = me.yaw;
    const f = pair.hold(P, go, -0.75);
    if (Math.abs(P.wide - 0.86) > 0.01) P.wide = lerp(P.wide, 0.86, 1 - Math.exp(-0.9 * dt));
    stroll.dir = f.speed ? f.dir : null;
    stroll.speed = Math.max(0, f.speed);
    stroll.look = null;
    LEAN.side = -P.side; // he is on that side of her
    if (S.t > 5) {
      h.say.say('lean', ss(5, 6, S.t), null, LEAN);
    } else h.say.say('wait', 0.8);
    if (S.far != null) {
      // she listens too, but not for as long as he does
      still.look = S.t < 8.7 ? r.yaw + clamp(wrap(S.far - r.yaw), -1, 1) : toHim(h, 0.9);
      h.say.say(S.t < 8.9 ? 'wait' : 'content', 1);
      return still;
    }
    return f.speed > 0.02 ? stroll : still;
  }
  // it is later in the day, they have moved on a little, and she is his
  function settle(h, quick) {
    S.won = true;
    pair.part(h);
    const side = S.P.side;
    later();
    // open ground again, he looks past the light, she stands on the far side of him
    let best = null,
      bq = -1e9;
    for (let i = 0; i < 32; i++) {
      const a = Math.random() * 6.283,
        d = i ? 3 + Math.random() * 13 : 0,
        x = X(h) + Math.sin(a) * d,
        z = Z(h) + Math.cos(a) * d;
      if (i && !mind.good(x, z)) continue;
      const q = (world.land?.shortAt?.(x, z) ? 0.8 : 0) - open(x, z) - d * 0.02;
      if (!best || q > bq) {
        bq = q;
        best = nav.free(x, z);
      }
    }
    const yaw = shots.sun + (Math.random() < 0.5 ? 1 : -1) * pick(1.3, 2);
    me.place(best.x, best.z, yaw);
    const Q = (S.Q = { h: pl, o: h, side: -side, yaw, wide: 1.35, lag: -0.75, in: true }),
      p = pair.place(Q, -1.15);
    h.e.rig.place(p.x / h.s, p.z / h.s, yaw + side * 0.12);
    h.way = null;
    if (!quick) pair.join(pl, h);
    S.P = { ...S.P, yaw };
    if (quick) G.view.snap?.();
    C.won(h, p);
  }
  // the light moves on by some hours
  function later() {
    const n = world.now;
    if (!n || !world.weather) return;
    const t = n.hour ?? 12,
      s = t < 5 ? 'dawn' : t < 11 ? 'clear' : t < 16.8 ? 'golden' : t < 18.6 ? 'dusk' : 'dawn';
    if (n.snow > 0.2) world.set?.({ hour: t < 16 ? 17.4 : 19 }, 0);
    else world.weather(s, 0);
  }
  function end() {
    const h = S.h;
    pair.part(h);
    pair.part(pl);
    me.lookAt = null;
    h.way = null;
    S = M.on = null;
    cutting = true;
    if (G.view.busy) G.view.cine?.(null);
    cutting = false;
    if (before) snd.mood?.(before, 0.5);
    C.after(h);
  }
  M.cancel = () => {
    const h = S.h,
      won = S.won;
    pair.part(h);
    pair.part(pl);
    me.lookAt = null;
    fade(false, 0.4);
    S = M.on = null;
    cutting = true;
    if (G.view.busy || !('busy' in G.view)) G.view.cine?.(null);
    cutting = false;
    if (before) snd.mood?.(before, 0.5);
    if (won) C.after(h);
    else C.again(h);
  };
  return M;
}
