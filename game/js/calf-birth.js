// The first hour of a calf, told in a minute. It lies wet in the short grass, its mother licks it dry, it tries its legs: the rump comes
// up, it shakes, it falls over; once more, one foreleg out, down again; then it stands. A few steps that go anywhere, the wrong end of
// its mother first, then the right one, and with milk in it it goes to see who the big one with the antlers is.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z, dist } from './herd.js';

const pick = (a, b) => a + (b - a) * Math.random();
// legs of an animal on the ground, degrees: upper leg, lower leg, cannon, pastern, hoof
const TUCK = [24, -76, 88, 124, 132],
  OUT = [-24, -84, -74, -58, -40],
  UNDER = [-36, 12, -84, -62, -52],
  OVER = [-46, -6, -80, -58, -48],
  FLOOR = [0, 1, 1, 1];

export function makeBirth(G, K, kit) {
  const { pl, herd, world, snd } = G,
    me = pl.e.rig,
    { mind } = herd,
    { rest, walk, set, part, V } = kit,
    B = {},
    pt = { x: 0, y: 0, z: 0 },
    NUDGE = { head: -58 },
    POKE = { head: -16 };

  let byHand = true; // it is all worked out here, because the body does not know it
  // ---- getting up, the way it goes the first times. n = 1, 2: it falls again. 3: it stays up
  function teach(A) {
    if (A.do_calf || !A.b?.go || !A.cue || !A.tuckIn) return !!A.do_calf;
    if (A.heave && A.on_newborn) {
      // the body knows how each of the three goes. In between it lies down again and is licked
      byHand = false;
      A.do_calf = o => {
        A.down = 2;
        A.splay = 0.55;
        A.wobble = 0;
        const t = A.heave(0, o.n);
        o.n < 3 ? A.cue(t + 0.4, () => A.begin('rest', {})) : A.cue(t + 0.7, () => A.end(0.8));
      };
      A.on_calf = dt => A.on_newborn(dt);
      return true;
    }
    const go = (k, v, T) => A.b.go(k, v, T);
    A.do_calf = o => {
      const L = A.b.legs,
        n = o.n,
        s = A.lead, // the haunch it lies on
        F1 = L[s > 0 ? 3 : 1],
        F2 = L[s > 0 ? 1 : 3],
        H1 = L[s > 0 ? 0 : 2],
        H2 = L[s > 0 ? 2 : 0],
        fold = T => {
          H1.pose(UNDER, 26 * s, T, FLOOR);
          H2.pose(OVER, -20 * s, T * 1.1, FLOOR);
          go('roll', pick(8, 11) * s, T);
          go('twist', pick(13, 17) * s, T);
          go('pitch', 0, T);
          go('dx', -0.12, T);
          go('y', -0.585, T * 0.8);
        },
        lies = t =>
          A.cue(t, () => {
            A.down = 2;
            A.r.emit('settle');
            go('neck', 26, 0.7);
            go('head', -22, 0.7);
          });
      A.down = 2;
      A.o.shake = 0;
      A.cue(0, () => {
        go('neck', 34, 0.45);
        go('head', -14, 0.45);
        go('lookY', 0, 0.4);
        go('lookR', 0, 0.4);
        go('dx', -0.15, 0.45);
        A.tuckIn(F1, 1);
        A.tuckIn(F2, 1);
      });
      A.cue(0.35, () => {
        go('roll', 2 * s, 0.6);
        go('twist', 5 * s, 0.6);
        H2.hoof(H2.L.n.x * 1.4, -0.4, 0.42, 0.04);
      });
      // the rump comes up first, nose almost in the grass
      A.cue(0.65, () => {
        H1.hoof(H1.L.n.x * 1.3, -0.52, 0.42, 0.03);
        go('dx', 0.1, 0.7);
        go('neck', -6, 0.6);
        go('head', -36, 0.6);
        go('y', -0.44, 0.45);
        go('pitch', -8, 0.5);
        A.o.shake = 0.5;
      });
      A.cue(1.1, () => {
        A.down = 1;
        go('y', n === 1 ? -0.27 : -0.2, 0.6);
        go('pitch', -17, 0.6);
        go('roll', 0, 0.5);
        go('twist', 0, 0.5);
        A.o.shake = 1;
      });
      if (n === 1) {
        // the hind legs are not up to it yet
        A.cue(1.75, () => {
          go('roll', -7 * s, 0.35);
          go('lat', -0.05 * s, 0.35);
        });
        A.cue(2.1, () => {
          go('lat', 0.05 * s, 0.4);
          fold(0.44);
          go('neck', 8, 0.35);
          A.o.shake = 0.3;
        });
        A.cue(2.3, () => {
          F1.pose(TUCK, 0, 0.4, FLOOR);
          F2.pose(TUCK, 0, 0.45, FLOOR);
        });
        lies(2.6);
        A.cue(3.5, () => A.begin('rest', {}));
        return;
      }
      A.cue(1.85, () => {
        F1.hoof(F1.L.n.x * 1.9, 0.76, 0.42, 0.1);
        go('roll', 4 * s, 0.4);
        go('neck', 20, 0.6);
        go('head', -26, 0.6);
      });
      A.cue(2.3, () => {
        go('y', -0.13, 0.5);
        go('pitch', -8, 0.5);
      });
      if (n === 2) {
        // that foreleg slides away and it sits down on its chest
        A.cue(3.0, () => {
          F1.hoof(F1.L.n.x * 2.6, 1.0, 0.3, 0);
          go('roll', -5 * s, 0.3);
          go('pitch', -13, 0.3);
        });
        A.cue(3.25, () => {
          F1.pose(OUT, 12 * s, 0.42, [0, 0, 1, 1]);
          F2.pose(TUCK, 0, 0.4, FLOOR);
          fold(0.5);
          go('neck', 4, 0.35);
          A.o.shake = 0.4;
        });
        lies(3.8);
        A.cue(4.4, () => A.tuckIn(F1, 1));
        A.cue(4.9, () => A.begin('rest', {}));
        return;
      }
      A.cue(2.75, () => {
        F2.hoof(F2.L.n.x * 1.8, 0.66, 0.42, 0.1);
        go('roll', 0, 0.4);
      });
      A.cue(3.1, () => {
        go('y', -0.03, 0.55);
        go('pitch', 0, 0.55);
        go('dx', 0, 0.6);
        go('lat', 0, 0.6);
        go('neck', 24, 0.7);
        go('head', -24, 0.7);
      });
      A.cue(4.0, () => {
        A.down = 0;
        A.r.emit('stood');
        A.end(0.6);
      });
    };
    A.on_calf = (dt, t) => {
      A.f.earL += 0.3 * Math.sin(t * 2.1);
      A.f.earR += 0.3 * Math.sin(t * 1.7 + 1);
    };
    return true;
  }

  // ---- short grass for it: where the meadow is short already, or where she has grazed all night
  B.lawn = (x, z, r = 2.6) => {
    if (!world.eat || world.land?.shortAt?.(x, z)) return;
    for (let q = 0; q <= r; q += 0.85)
      for (let i = 0, n = Math.max(1, Math.round((q * 6.283) / 0.95)); i < n; i++)
        world.eat(x + Math.sin((i / n) * 6.283) * q, z + Math.cos((i / n) * 6.283) * q, q > r - 0.7 ? 0.45 : 0.8);
  };
  // it lies there when the picture comes up
  B.lay = h => {
    const k = h.k,
      r = h.e.rig,
      A = r.acts;
    Object.assign(k, { state: 'fresh', fresh: { step: 'lies', t: 0, n: 0 }, frail: 1, hunger: 1, pep: 0, tired: 0.2, bold: 1 });
    k.able = teach(A) && r.act('lie', { quick: true }) !== false && r.mode === 'act';
    if (k.able) {
      const still = { dir: null, speed: 0, face: null };
      for (let i = 0; i < 150 && !(A.name === 'rest'); i++) r.update(1 / 30, still);
    }
    k.wide = 0;
    stance(h, 0.001);
  };
  // hooves set wide apart, like a trestle; narrower as it learns
  function stance(h, w) {
    const k = h.k;
    if (!byHand || Math.abs(w - k.wide) < 0.01) return;
    for (const L of h.e.rig.legs) {
      L.nx0 ??= L.n.x;
      L.n.x = L.nx0 * (1 + w);
    }
    k.wide = w;
  }
  const next = (k, step, t = 0) => Object.assign(k.fresh, { step, t, n: 0 });

  // ---- the calf
  B.think = (h, dt, k, m, r, d) => {
    const F = k.fresh;
    F.t += dt;
    F.all = (F.all || 0) + dt;
    const A = r.acts,
      shake =
        F.step === 'up'
          ? byHand && r.mode === 'act' && A.name === 'calf'
            ? A.o.shake || 0
            : 0
          : F.step === 'stands'
            ? 1 - 0.5 * ss(0, 3, F.t)
            : 0.5 * k.frail;
    h.say.tremble = F.step === 'lies' || F.step === 'again' ? 0.12 : shake;
    const out = STEP[F.step](h, dt, k, m, r, d, F);
    if (F.step !== 'lies' && F.step !== 'again' && F.step !== 'up') A.weak_ = k.frail > 0.3;
    return out;
  };
  const STEP = {
    // waits until somebody is there to see it, but not for ever
    lies(h, dt, k, m, r, d, F) {
      if (!k.able) h.say.say('flat', 1);
      if ((F.cry = (F.cry ?? 1.5) - dt) < 0) {
        F.cry = pick(4, 6);
        if (!k.voiced && snd.firstBleat) snd.firstBleat(herd.side(h), clamp(1.3 - herd.near(h) / 22, 0.15, 1), h);
        else mind.mew(h, 1.1);
        k.voiced = true;
      }
      if (d < 2.6 && me.v < 0.3) K.greeted = h;
      if (G.view.busy) F.t = Math.min(F.t, 1);
      if ((d < 17 && F.t > 2.5) || F.t > 24) {
        G.fire('calfborn', { who: h });
        G.hud.note(`${h.name[0].toUpperCase() + h.name.slice(1)}, born this morning. It wants to stand`);
        k.tries = 0;
        next(k, 'again');
      }
      return rest(0.3);
    },
    up(h, dt, k, m, r, d, F) {
      const A = r.acts;
      if (!k.able) return F.t > 1 && next(k, 'stands'), rest(0.4);
      if (!F.n) {
        F.n = 1;
        k.tries++;
        if (k.tries === 3) stance(h, 0.42);
        A.begin('calf', { n: k.tries });
        if (k.tries < 3) mind.mew(h, 0.9);
        return rest(0.4);
      }
      if (A.name === 'calf' && r.mode === 'act') return rest(0.4);
      if (k.tries < 3) next(k, 'again', 0);
      else {
        next(k, 'stands');
        G.fire('calfstands', { who: h });
        G.hud.note('It stands');
      }
      return rest(0.4);
    },
    // gets its breath, and a lick
    again(h, dt, k, m, r, d, F) {
      if (!k.tries && F.t > 0.5 && !k.sung) {
        // the music of this morning is at its fullest when it stands
        k.sung = true;
        snd.mood?.('dawn', 0.6);
      }
      if (F.t > (k.tries ? 3 : 2)) next(k, 'up');
      return rest(0.3);
    },
    // four legs, each with ideas of its own
    stands(h, dt, k, m, r, d, F) {
      if (F.t > 2.4) next(k, 'steps');
      return rest(0.5);
    },
    // the first steps: out to the side, a stop, a stumble
    steps(h, dt, k, m, r, d, F) {
      const q = m.e.rig,
        s = k.side,
        x = X(m) + Math.cos(q.yaw) * s * 1.15 + Math.sin(q.yaw) * 1.25,
        z = Z(m) - Math.sin(q.yaw) * s * 1.15 + Math.cos(q.yaw) * 1.25;
      if (F.t > 1.6 && !F.n) {
        F.n = 1;
        if (r.acts.weakT != null) r.acts.weakT = 0; // a knee gives
      }
      if (F.t > 2.2 && F.t < 3.2) return rest(0.4);
      const inp = walk(h, x, z, 0.4, 0.3, dt);
      if (inp.dir != null) inp.dir += 0.22 * Math.sin(G.time * 2.4);
      if (h.there || F.t > 9) next(k, 'seek');
      return inp;
    },
    // milk is somewhere here. Not behind the foreleg
    seek(h, dt, k, m, r, d, F) {
      const q = m.e.rig,
        s = k.side,
        c = Math.cos(q.yaw),
        n = Math.sin(q.yaw),
        x = X(m) + c * s * 0.86 + n * 0.42,
        z = Z(m) - n * s * 0.86 + c * 0.42;
      if (!F.n) {
        const inp = walk(h, x, z, 0.42, 0.24, dt);
        if (h.there || F.t > 7) {
          F.n = 1;
          F.t = 0;
        }
        return inp;
      }
      k.at.x = X(m) + c * s * 0.24 * m.s + n * 0.42 * m.s;
      k.at.y = q.pos.y * m.s + 0.86 * m.s + 0.05 * Math.sin(F.t * 5);
      k.at.z = Z(m) - n * s * 0.24 * m.s + c * 0.42 * m.s;
      h.say.say('reach', ss(0, 0.6, F.t), k.at, POKE);
      if (F.t > 2.6) {
        // she shows it the way
        k.first = true;
        k.fresh = null;
        h.say.tremble = 0.2;
        set(h, 'nurse', 40);
      }
      return Object.assign(mind.regard(h, k.at.x, k.at.z, 0.35), { alert: 0.3, graze: 0, look: null });
    },
  };
  // after the milk: stronger, and curious
  B.fed = (h, k) => {
    k.first = false;
    k.see = 2.5;
    h.mother.e.rig.face?.with?.(null);
    G.fire('calffed', { who: h });
  };
  B.update = (h, dt) => {
    const k = h.k;
    if (!k.frail || k.fresh) return;
    k.frail = Math.max(0, k.frail - dt / (k.first ? 60 : 30));
    h.say.tremble = 0.3 * k.frail;
    stance(h, 0.42 * k.frail);
    h.e.rig.acts.weak_ = k.frail > 0.55;
    if (k.see > 0 && (k.see -= dt) <= 0) {
      set(h, 'curious', 60);
      G.hud.note('It has seen you. Stand still');
    }
  };

  // ---- its mother: head down to it, licking; looks on when it tries; a nudge from behind
  B.mother = (m, h, dt) => {
    const k = h.k,
      F = k.fresh,
      r = m.e.rig;
    if (!mind.act(m, null)) return rest(0);
    r.face?.with?.(h.e.rig, 0.8);
    const d = dist(m, h);
    m.lickT = (m.lickT || 0) + dt;
    if ((m.callT = (m.callT ?? 2) - dt) < 0) {
      m.callT = pick(4, 7);
      mind.hum(m);
    }
    const lying = F.step === 'lies' || F.step === 'again',
      a = Math.atan2(X(h) - X(m), Z(h) - Z(m)),
      off = Math.abs(wrap(a - r.yaw));
    const c = m.lickT % 9,
      licks = lying && (F.step === 'again' || c < 6.5);
    m.lick = licks ? (m.lick || 0) + dt : 0;
    if (licks) {
      part(h, 'spine2' in h.e.rig.ix ? 'spine2' : 'chest');
      pt.x = V.x + 0.08 * Math.sin(m.lickT * 0.7);
      pt.y = V.y + 0.14;
      pt.z = V.z + 0.08 * Math.cos(m.lickT * 0.6);
      kit.lick(m, h, pt, m.lick, F.step === 'again' ? 0 : ss(5.7, 6.4, c));
    } else if (F.step === 'seek' && F.n && off > 0.5) {
      part(h, 'hips');
      pt.x = V.x;
      pt.y = V.y + 0.08;
      pt.z = V.z;
      m.say.say('reach', 0.9, pt, NUDGE);
    } else {
      // all ears
      part(h, 'head');
      pt.x = lerp(X(m), V.x, 0.72);
      pt.y = Math.max(V.y + 0.25, G.height(pt.x, pt.z) + 0.6);
      pt.z = lerp(Z(m), V.z, 0.72);
      if (off < 1.5 && d < 2.6) m.say.say('reach', 0.8, pt, NUDGE);
    }
    if (d > 2.2 && off > 0.9 && F.step !== 'seek') return Object.assign(mind.regard(m, X(h), Z(h), 0.8), { alert: 0.3, graze: 0, look: null });
    return rest(0.1);
  };
  return B;
}
