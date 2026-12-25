// Fights: what a blow does, when it lands, antlers locked in a contest, and what the player can do in one.
// How a rival thinks is in rival-mind.js, how a body moves in elk-fight.js, how two racks of antlers hold each other in elk-lock.js.
import { Vector3 as V3 } from 'three';
import { facing } from './contact.js';
import { MOVES } from './elk-fight.js';
import { CLEAR, Lock } from './elk-lock.js';
import { clamp, lerp, wrap } from './elk-math.js';
import { rnd } from './fx.js';
import { at, dist, fwd } from './herd.js';
import { KINDS, X, Z, grade, makeRivalMind } from './rival-mind.js';

// what a blow does (of a hundred), what it costs, how far the animal carries itself into it (metres)
export const BLOWS = {
  jab: { dmg: 7.5, cost: 0.09, go: 0.62, pw: 0.42 },
  hook: { dmg: 15, cost: 0.15, go: 0.72, pw: 0.62 },
  gore: { dmg: 22, cost: 0.22, go: 0.7, pw: 0.85 },
  charge: { dmg: 12.5, cost: 0.2, go: 0, pw: 0.6 }, // and more the faster it is
  barge: { dmg: 6, cost: 0.13, go: 0, pw: 0.75 },
  strike: { dmg: 10, cost: 0.12, go: 0.4, pw: 0.5 },
  kick: { dmg: 16, cost: 0.14, go: 0, pw: 0.8 },
};
// where it lands matters most: the flank is soft, the neck and shoulder are thick with muscle, the skull is made for this
const REGION = { flank: 1.55, rump: 1.15, neck: 1.0, shoulder: 0.95, head: 0.42, lf: 0.8, rf: 0.8, lh: 0.85, rh: 0.85 };
const DODGE = 0.1,
  TIRED = 0.16; // under this a blow has nothing behind it

export function makeRival(G) {
  const { pl, car, height, snd, fx, contacts, herd, view } = G,
    { puff, dust } = fx,
    { side, loud, flee } = herd,
    me = pl.e.rig,
    shake = k => k > 0.02 && view.shake(Math.min(1, k) * (G.calm ? 0.35 : 1)),
    note = t => t && G.hud.note(t),
    level = h => grade(h?.kind, G.level), // how hard this one makes it
    kindOf = h => KINDS[h.kind] || KINDS.prime,
    p = new V3(),
    d1 = new V3();
  let knot = null, // two bulls on their way into each other, locked, or coming apart
    press = { t: -9, kind: '', side: 0, clean: true }, // the player's last wish
    tapped = -9, // when he last asked for a blow, granted or not
    prey = null,
    hopped = -9, // when he last got out of somebody's way
    puffed = 0,
    taught = 0, // locks he has been told what to do in
    heat = 0, // blow after blow without a breath between them costs more and more
    slowLeft = 0;

  G.on?.('stage', d => d.id?.startsWith('frost/') && (taught = 0)); // a new season, maybe a new player
  const spend = (h, k) => {
    if (h.me) return G.needs.spend ? G.needs.spend(h, k) : true;
    h.stam = Math.max(0, (h.stam ?? 1) - k * (kindOf(h).cost ?? 1));
    return true;
  };
  // time holds its breath for a moment
  function beat(k) {
    if (G.calm || (G.slowT !== 1 && slowLeft <= 0)) return;
    G.slowT = 0.32;
    slowLeft = Math.max(slowLeft, k);
  }

  // everybody with a body: the herd, the player, and whatever else walks about on four legs
  const crowd = [];
  function bodies() {
    const L = G.wild?.all;
    if (!L?.length) return G.every;
    crowd.length = 0;
    crowd.push(...G.every);
    // those who are still on their way have their solid shapes made meanwhile
    for (const h of L) if (h.solid !== false && contacts.known(h) && !h.away && !crowd.includes(h)) crowd.push(h);
    return crowd;
  }
  const wild = B => !B.me && !!G.wild?.all?.includes(B);
  // their solid shapes are ready before the first tick, not in it
  contacts.meet(bodies());
  const him = G.every.find(h => h !== pl && h.form?.horn);
  if (him && pl.form.horn) {
    contacts.rehearse(pl, him);
    for (let i = 0; i < 12; i++) new Lock(pl, him, 5);
  }

  // ---- a blow has landed
  // o = { p: where, region, kind, open: he wasn't ready for it }
  function harm(B, dmg, dir, pw, front, by, o = {}) {
    if (B.dead) return;
    const r = B.e.rig,
      k = kindOf(B),
      q = o.p ? p.copy(o.p) : p.copy(at(B)).setY(at(B).y + 1);
    dmg *= 0.85 + 0.3 * Math.random(); // no two blows sit alike
    if (B.me) dmg *= level(by).hurt;
    else if (B.bull) dmg /= (k.tough ?? 1) * level(B).tough;
    const region = o.region || null;
    B.hp -= dmg;
    B.since = 0;
    B.by = by;
    snd.thump(clamp(pw, 0.3, 1), side(B), loud(B));
    if (o.kind && o.kind !== 'barge' && o.kind !== 'crash') {
      const w = clamp(dmg / 34, 0.08, 1);
      G.wounds?.add?.(B, q, dir, w);
      if (o.kind !== 'kick' && o.kind !== 'strike') {
        snd.gore?.(w, side(B), loud(B));
        fx.blood?.(q, dir, w * 0.8);
      }
    }
    if (dmg > 12) snd.groan?.(side(B), loud(B), !!B.bull || !!B.me);
    else snd.grunt(side(B), loud(B), B.bull);
    fx.hair(q, dir, 6 + Math.round(12 * pw));
    if (B.me) {
      shake(0.3 + 0.55 * pw);
      G.hud.flash();
    } else if (by?.me) shake(0.12 + 0.3 * pw);
    G.fire('hit', { by, to: B, dmg, region, pw, kind: o.kind || null });
    if (B.hp <= 0) {
      B.hp = 0;
      down(B, dir, region, pw);
      return;
    }
    if ((B.me || by?.me) && (dmg > 21 || o.open)) beat(0.13);
    if (B.bull && !B.me && dmg < 6 && !o.how) {
      // a scratch on the skull does not stop a bull. It makes him angry
      r.fight.knock(dir.x, dir.z, 0.16, front, region);
      mind.hurt(B, by, dmg, true);
      return;
    }
    r.fight.knock(dir.x, dir.z, o.how === 'thrown' || pw > 1.3 ? pw : clamp(pw / (B.me ? 1 : (k.poise ?? 1)), 0.2, 1.15), front, region, o.how);
    if (B.me || wild(B)) return; // whoever leads the wolves hears of it by the event
    if (B.bull) mind.hurt(B, by, dmg);
    else answer(B, by, dir);
    for (const h of G.all) if (h !== B && !h.bull && !h.dead && h.mode !== 'fight' && dist(h, B) < 14 && !h.locked) flee(h, 2.5 + Math.random() * 2);
  }
  function down(B, dir, region, pw = 0) {
    B.dead = true;
    B.gone = 0;
    B.anger = 0;
    B.stagger = 0;
    if (knot && (knot.a === B || knot.b === B)) loose(knot, knot.a === B ? knot.b : knot.a, B);
    B.e.rig.fight.die(dir.x, dir.z, region, pw);
    if (B.me || B.by?.me) beat(0.3);
    snd.fallen?.(
      !!B.me,
      G.bulls.some(h => h !== B && !h.dead && !h.away && h.mode === 'fight'),
    );
    G.fire('down', { who: B, by: B.by || null });
    if (B.me) {
      G.hud.down(true);
      document.exitPointerLock?.();
      G.input?.release();
      for (const h of G.all) if (h.mode === 'fight') mind.leave(h, 'watch');
    } else if (wild(B)) {
      if (B.by?.me) note(`The ${B.kind || 'animal'} is down`);
    } else {
      note(!B.bull ? 'A cow is down' : B.kind === 'lord' ? 'The herd bull is down. The meadow is yours' : 'He is down');
      mind.gone(B);
    }
  }
  // a cow is not helpless: she kicks at what is behind her and strikes at what stands in front, or she runs
  function answer(B, by, dir) {
    const r = B.e.rig;
    B.sore = 50;
    if (by && !by.dead && Math.random() < 0.55) {
      const a = wrap(Math.atan2(X(by) - X(B), Z(by) - Z(B)) - r.yaw);
      B.mode = 'fight';
      B.reply = 0;
      B.spite = { to: by, t: 2.2, kind: Math.abs(a) > 1.7 ? 'kick' : Math.abs(a) < 0.9 ? 'strike' : null, wait: 0.42 + 0.2 * Math.random() };
      if (B.spite.kind) return;
      B.spite = null;
    }
    B.mode = 'watch';
    void dir;
    flee(B, 5.5, by);
  }
  function spite(h, dt) {
    const S = h.spite,
      r = h.e.rig,
      to = Math.atan2(X(S.to) - X(h), Z(S.to) - Z(h));
    S.t -= dt;
    if (r.mode === 'hurt') return { dir: null, speed: 0 };
    // hooves do not reach far: she steps up to him, or backs up, until they do
    const far = reach(h, S.to) - 1.08 * h.s;
    if ((S.wait -= dt) < 0 && !S.done && far < (S.kind === 'kick' ? 0.3 : 0.7)) {
      S.done = true;
      r.attack({ kind: S.kind, go: S.kind === 'kick' ? clamp(far / 0.3 + 0.4, 0, 1.4) : clamp(1 + far / 0.45, 0.4, 2.4) });
    }
    if ((S.done && r.mode !== 'attack') || S.t < 0 || S.to.dead) {
      h.spite = null;
      h.mode = 'watch';
      flee(h, 5, S.to);
    }
    const come = S.done || far < (S.kind === 'kick' ? 0.1 : 0.5) ? 0 : S.kind === 'kick' ? 1.7 : 2.4;
    if (S.kind === 'kick') return come ? { dir: to, speed: come, face: to + Math.PI } : { dir: to + Math.PI, speed: 0 };
    return { dir: to, speed: come };
  }
  // metres from the middle of A to the nearest side of B
  function reach(A, B) {
    const dx = X(B) - X(A),
      dz = Z(B) - Z(A),
      l = Math.hypot(dx, dz) || 1,
      c = (Math.sin(B.e.rig.yaw) * dx + Math.cos(B.e.rig.yaw) * dz) / l;
    return l - Math.hypot(1.25 * c, 0.3) * B.s;
  }

  // ---- does something of A land on B this moment? c = what contact.js found
  function lands(A, c) {
    const r = A.e.rig,
      w = r.weapon;
    if (!w || r.hit || c.B.dead) return false;
    if (w === 'horn') return c.horn || c.head;
    if (w === 'body') return c.g > 0 || r.t > 0.3; // side by side the antlers may touch first
    if (w === 'fore') return c.g === 4 || c.g === 6;
    return c.g === 3 || c.g === 5;
  }
  function blow(A, B, c) {
    const a = A.e.rig,
      b = B.e.rig,
      M = BLOWS[a.move] || BLOWS.hook,
      fast = Math.max(a.v, c.v, 0),
      K = A.me ? null : kindOf(A),
      f = a.weapon === 'hind' ? d1.copy(fwd(a)).negate().clone() : a.weapon === 'body' ? new V3(-c.n.x, 0, -c.n.z) : fwd(a),
      toA = at(A).sub(at(B)).setY(0).normalize(),
      ahead = toA.dot(fwd(b)),
      region = a.weapon === 'body' && c.g === 0 ? 'shoulder' : c.region || 'shoulder';
    // his antlers are there one step before the clash has formed: a clean blow in the right moment counts here as well
    if (
      B.me &&
      A.bull &&
      a.charge &&
      region === 'head' &&
      ahead > 0.7 &&
      press.clean &&
      press.kind !== 'brace' &&
      press.kind !== 'dodge' &&
      G.time - press.t <= level(A).parry
    ) {
      a.impact(true);
      snd.clack(1, side(A));
      shake(0.5);
      return turned(null, B, A);
    }
    let dmg = M.dmg * (0.9 + 0.2 * Math.random()) * (K ? (K.power ?? 1) : A.bull ? 1 : 0.8),
      pw = M.pw;
    if (a.move === 'charge') {
      dmg += 1.7 * Math.max(0, fast - 2.5);
      pw = clamp(0.4 + fast * 0.075, 0.45, 1.15);
    }
    if (A.me && !B.bull) dmg *= 1.25;
    if (pl.sharp > 0 && A.me) dmg *= 1 + 0.15 * pl.sharp;
    if (a.weak) (dmg *= 0.35), (pw *= 0.5);
    const face = a.weapon !== 'body' && (c.both || (c.part === 'head' && ahead > 0.3));
    dmg *= face ? 0.35 : (REGION[region] ?? 1);
    // he was turned the wrong way, reeling or out of breath
    const open = !face && (B.stagger > 0 || (b.mode === 'attack' && b.t > 0.45 && !b.weapon));
    if (open) {
      dmg *= B.stagger > 0 ? 2 : 1.35;
      pw = Math.min(1.1, pw * 1.25);
    }
    const guard = b.bracing && ahead > 0.45;
    if (guard) {
      // legs set and head down stop everything but a blow from below
      const low = a.move === 'gore';
      dmg *= low ? 0.85 : 0.3;
      pw *= low ? 0.9 : 0.45;
      spend(B, low ? 0.16 : 0.1);
    }
    a.impact(false);
    a.v *= 0.45;
    a.u *= 0.4;
    // what he runs into stops him as well
    a.s.hp_v = (a.s.hp_v || 0) - 0.5 * pw;
    if (c.both || c.part === 'head') snd.clack(loud(B), side(B));
    if (guard) snd.scrape?.(0.6, side(B), loud(B));
    harm(B, dmg, f, pw, ahead > 0 || region === 'shoulder' || region === 'neck' || region === 'head', A, {
      p: c.p,
      region,
      kind: a.move,
      open: open && B.stagger > 0,
    });
    if (!A.me) mind.landed(A, B, dmg);
    if (B.stagger > 0) B.stagger = Math.min(B.stagger, 0.35); // that chance is used up
  }

  // ---- head on: from here the antlers have to find their way into each other
  const horned = h => {
    const r = h.e.rig;
    return r.mode === 'attack' && (r.charge || (MOVES[r.move].part === 'horn' && r.t < MOVES[r.move].hit[1]));
  };
  const prick = (a, b) => contacts.prick(a, b);
  // somebody stands between these two heads: antlers cannot be drawn together through him
  function parted(A, B) {
    const a = A.e.rig,
      b = B.e.rig,
      ha = a.P[a.ix.head],
      hb = b.P[b.ix.head],
      x0 = ha.x * A.s,
      z0 = ha.z * A.s,
      dx = hb.x * B.s - x0,
      dz = hb.z * B.s - z0,
      l2 = dx * dx + dz * dz || 1e-6;
    for (const E of bodies()) {
      if (E === A || E === B || E.dead) continue;
      const r = E.e.rig,
        s = E.s,
        ex = r.pos.x * s - x0,
        ez = r.pos.z * s - z0;
      if (Math.abs(ex) + Math.abs(ez) > 5) continue;
      // along his back, from the rump to the chest, and his skull
      for (let i = -2; i < 4; i++) {
        const h = r.P[r.ix.head],
          x = i < 3 ? ex + Math.sin(r.yaw) * i * 0.42 * s : h.x * s - x0,
          z = i < 3 ? ez + Math.cos(r.yaw) * i * 0.42 * s : h.z * s - z0,
          k = clamp((x * dx + z * dz) / l2, -0.1, 1.1);
        if (Math.hypot(x - dx * k, z - dz * k) < (i < 3 ? 0.42 : 0.25) * s) return true;
      }
    }
    return false;
  }
  function meet() {
    if (knot) return;
    const L = G.every;
    for (let i = 0; i < L.length; i++) {
      const A = L[i],
        a = A.e.rig;
      if (!A.bull || A.dead || a.air || a.down || a.mode === 'dodge') continue;
      for (let j = i + 1; j < L.length; j++) {
        const B = L[j],
          b = B.e.rig;
        if (!B.bull || B.dead || b.air || b.down || b.mode === 'dodge') continue;
        if (!horned(A) && !horned(B)) continue;
        const dx = X(B) - X(A),
          dz = Z(B) - Z(A),
          l = Math.hypot(dx, dz);
        if (l > 8 || facing(a, b) > -0.72) continue;
        const ha = a.P[a.ix.head],
          hb = b.P[b.ix.head],
          ex = hb.x * B.s - ha.x * A.s,
          ez = hb.z * B.s - ha.z * A.s,
          D = Math.hypot(ex, ez),
          ux = dx / l,
          uz = dz / l,
          va = Math.sin(a.yaw) * a.v * ux + Math.cos(a.yaw) * a.v * uz,
          vb = Math.sin(b.yaw) * b.v * ux + Math.cos(b.yaw) * b.v * uz,
          close = va - vb;
        // both have to look down the same line, near enough
        if (Math.sin(a.yaw) * ux + Math.cos(a.yaw) * uz < 0.88 || Math.sin(b.yaw) * ux + Math.cos(b.yaw) * uz > -0.8) continue;
        if (ex * ux + ez * uz < 0.3 || D > CLEAR + 0.12 + Math.max(close, 1.6) * 0.12) continue;
        if (D < CLEAR - 0.3 || (close < 0.4 && D > CLEAR) || parted(A, B)) continue;
        knot = new Lock(A, B, close, prick);
        // who came with what: the blow may be over by the time they meet
        knot.came = [horned(A) ? a.move : null, horned(B) ? b.move : null];
        A.knot = B.knot = knot;
        A.locked = B;
        B.locked = A;
        return;
      }
    }
  }
  const strength = h => h.s * (0.42 + 0.48 * (h.stam ?? 1) + 0.2 * (h.hp / h.max)) * (h.me ? 1.05 : (kindOf(h).lock ?? 1));
  // the antlers have met: who was ready for it?
  function crashIn(K) {
    const { a, b } = K,
      A = a.e.rig,
      B = b.e.rig,
      v = K.speed,
      pw = clamp(0.35 + v * 0.06, 0.35, 1.1),
      win = level(a.me ? b : a).parry,
      state = h => {
        const r = h.e.rig,
          age = h.me ? G.time - press.t : G.time - (h.press ?? -9);
        if (age >= 0 && age <= win && (h.me ? press.clean && press.kind !== 'brace' && press.kind !== 'dodge' : true)) return 'parry';
        if (h.stagger > 0) return 'open';
        if (horned(h) || K.came[h === a ? 0 : 1]) return 'blow';
        if (r.bracing) return 'brace';
        // a rival who has his wits about him gets his head down in time
        return !h.me && r.mode !== 'hurt' && !(r.winded > 0.3) && Math.random() < kindOf(h).guard * level(h).guard ? 'brace' : 'open';
      },
      sa = state(a),
      sb = state(b);
    snd.clack(1, side(a.me ? b : a));
    snd.skull?.(pw, side(a.me ? b : a), loud(b));
    snd.thump(0.6 * pw, side(b), loud(b));
    at(a).lerp(at(b), 0.5);
    p.copy(K.c);
    p.y = height(p.x, p.z) + 0.1;
    dust(p, 4 + Math.round(6 * pw), 1);
    fx.hair(K.c, d1.set(rnd(1), 0.5, rnd(1)), 5);
    if (a.me || b.me) shake(0.25 + 0.5 * pw);
    // the shock runs back through both bodies
    for (const h of [a, b]) {
      const s = h.e.rig.s;
      s.dx_v = (s.dx_v || 0) + 0.16 * v;
      s.hp_v = (s.hp_v || 0) - 0.055 * v;
      s.actY_v = (s.actY_v || 0) - 0.05 * v;
    }
    const ma = a.s ** 3 * Math.max(0, A.v),
      mb = b.s ** 3 * Math.max(0, B.v);
    K.v = clamp((ma - mb) / (a.s ** 3 + b.s ** 3), -2.6, 2.6) * 0.5;
    K.pw = pw;
    for (const h of [a, b]) {
      h.e.rig.lock(true);
      h.e.rig.v *= 0.2;
      h.since = 0;
      h.by = h === a ? b : a;
    }
    const other = h => (h === a ? b : a);
    if (sa === 'parry' && sb !== 'parry' && sb !== 'open') return turned(K, a, b);
    if (sb === 'parry' && sa !== 'parry' && sa !== 'open') return turned(K, b, a);
    for (const [h, st] of [
      [a, sa],
      [b, sb],
    ])
      if (st === 'open' && horned2(other(h), h === a ? sb : sa)) {
        // head up and not ready: it goes through between his antlers into the neck
        const o = other(h),
          f = fwd(o.e.rig),
          reel = h.stagger > 0,
          M = BLOWS[K.came[o === a ? 0 : 1]] || BLOWS.jab;
        loose(K, o, null, 3.4);
        harm(h, Math.max(M.dmg, 9 + 1.5 * v) * (o.me ? 1 : (kindOf(o).power ?? 1)) * (reel ? 2 : 1), f, Math.max(pw, M.pw), true, o, {
          p: at(h)
            .setY(K.c.y)
            .addScaledVector(fwd(h.e.rig), 0.9 * h.s),
          region: 'neck',
          kind: 'charge',
          open: reel,
        });
        h.stagger = Math.min(h.stagger || 0, 0.35);
        if (!o.me) mind.landed(o, h, 12);
        return;
      }
    contest(K, sa, sb);
  }
  const horned2 = (h, st) => st === 'blow' || st === 'parry';
  // met in the right moment: his own weight goes back into him
  function turned(K, W, L) {
    const f = fwd(W.e.rig);
    if (K) loose(K, W, null, 4.2);
    else L.e.rig.v = -1.9;
    G.fire('parry', { who: W, foe: L });
    if (W.me) {
      note('Well met. He is open');
      beat(0.16);
    }
    harm(L, 8, f, 0.78, true, W, {
      p: K
        ? K.c.clone()
        : at(W)
            .lerp(at(L), 0.5)
            .setY(1.4 * L.s),
      region: 'head',
      kind: null,
      how: Math.random() < 0.5 ? 'stagger' : 'knees',
    });
    if (!L.dead) L.stagger = Math.max(L.stagger || 0, 1.8 * (L.me ? 0.7 : level(L).open));
    if (W.me && G.needs.spend) pl.stam = Math.min(1, pl.stam + 0.08);
  }
  function contest(K, sa, sb) {
    const { a, b } = K,
      ka = a.me ? null : kindOf(a),
      kb = b.me ? null : kindOf(b),
      foe = a.me ? kb : ka || kb;
    K.adv = 0; // metres a has driven b back
    K.need = 1.4;
    K.push = K.v;
    K.p = K.q = 0; // what is left of the last shove
    K.beat = 0.95;
    K.period = foe.breath ?? 1.25;
    K.w0 = level(a.me ? b : a).beat;
    K.window = [0.56 - K.w0 / 2 + 0.06, 0.56 + K.w0 / 2 + 0.06];
    K.throw = 0;
    K.side = 0;
    K.sideT = 1.4;
    K.shoves = 0;
    K.on = true;
    if (sa === 'brace') K.adv -= 0.35;
    if (sb === 'brace') K.adv += 0.35;
    G.fire('lock', { a, b });
    // until he knows it
    if ((a.me || b.me) && taught++ < 2) note(G.touch ? 'Antlers locked. Push when he draws breath' : 'Antlers locked. Attack when he draws breath');
  }
  // the player leans into it: in the moment the other one breathes in, or for nothing
  function shove(s) {
    const K = knot,
      mine = K.a.me ? 1 : -1,
      foe = K.a.me ? K.b : K.a;
    if (G.time - (K.last ?? -9) < 0.26) return;
    K.last = G.time;
    const good = K.beat >= K.window[0] && K.beat <= K.window[1],
      ok = spend(pl, good ? 0.04 : 0.075);
    snd.snort();
    if (!ok) {
      K.q -= mine * 0.8;
      return;
    }
    if (good) {
      K.p += mine * 2.3;
      K.shoves++;
      foe.stam = Math.max(0, (foe.stam ?? 1) - 0.07);
      snd.grunt(0, 1, true);
      shake(0.16);
      // his weight hangs to one side: turn his head that way and he has to follow it
      if (s && s === K.side) K.throw += 0.4;
    } else K.p -= mine * 1.2;
  }
  function wrestle(dt) {
    puffed -= dt;
    heat = Math.max(0, heat - 0.62 * dt);
    if (slowLeft > 0 && (slowLeft -= dt / Math.max(0.1, G.slow)) <= 0) G.slowT = 1;
    for (const h of G.every) if (h.stagger > 0) h.stagger = h.dead ? 0 : Math.max(0, h.stagger - dt);
    me.winded = Math.max(0, (me.winded || 0) - dt * (pl.stam > 0.25 ? 2.5 : 0.5));
    if (pl.dead) brace(false);
    contacts.begin(
      bodies(),
      dt,
      G.every.findLast(h => !h.dead && !h.skip),
    );
    if (!knot) meet();
    const K = knot;
    if (!K) return;
    if ((K.a.dead || K.b.dead) && K.state !== 'part') K.part(3);
    else if (K.state !== 'part' && parted(K.a, K.b)) K.on ? loose(K, null, null) : K.part(3);
    if (K.on) work(K, dt);
    const ev = K.step(dt, height);
    if (ev === 'hit') crashIn(K);
    else if (ev === 'slip') {
      const m = 0.4 + 0.5 * Math.random(),
        o = K.a.me ? K.b : K.a;
      snd.clack(m, clamp(side(o), -1, 1), loud(o));
      snd.scrape?.(m, clamp(side(o), -1, 1), loud(o));
      if (K.a.me || K.b.me) shake(0.1);
      K.v += rnd(0.5);
    } else if (ev === 'free') untie(K);
  }
  function untie(K) {
    for (const h of [K.a, K.b]) {
      if (h.knot === K) h.knot = null;
      h.locked = null;
      if (h.e.rig.mode === 'lock') h.e.rig.lock(false);
      h.e.rig.push = 0;
      h.e.rig.caught = 0;
    }
    if (knot === K) knot = null;
  }
  // the contest is over (win may be null): heads come apart
  function loose(K, win, lose, speed = 3.4) {
    const was = K.on;
    K.on = false;
    K.part(speed);
    K.twist = 0;
    for (const h of [K.a, K.b]) {
      h.locked = null;
      if (h.e.rig.mode === 'lock') h.e.rig.lock(false);
      h.e.rig.push = 0;
      h.e.rig.v = -speed * (h === win ? 0.12 : 0.45); // thrown back by it, whoever won it hardly at all
    }
    if (was) G.fire('unlock', { win: win || null, lose: lose || null });
  }
  function work(K, dt) {
    const { a, b } = K,
      A = a.e.rig,
      B = b.e.rig,
      mine = a.me ? 1 : b.me ? -1 : 0,
      foe = a.me ? b : a,
      kf = kindOf(foe),
      hold = mine && (G.holding || me.bracing);
    K.time = (K.time || 0) + dt;
    K.beat = (K.beat + dt / (K.period * lerp(1.35, 1, clamp((foe.stam ?? 1) * 2, 0, 1)))) % 1;
    const heave = K.beat < 0.34 ? Math.sin((Math.PI * K.beat) / 0.34) : 0;
    let F = (strength(a) - strength(b)) * 1.1;
    if (mine) {
      // he puts his weight into it with every breath out. Whoever sets his legs against it loses less ground
      F -= mine * heave * (0.95 + 0.25 * kf.lock) * level(foe).push * (hold && pl.stam > 0.05 ? 0.7 : 1);
      if (hold) pl.stam = Math.max(0, pl.stam - 0.07 * dt);
      foe.stam = Math.max(0, (foe.stam ?? 1) - 0.05 * dt - 0.12 * dt);
    } else F += 0.7 * heave - 0.7 * Math.max(0, Math.sin(K.beat * 6.28 + 2.4));
    F += K.p + K.q;
    K.p *= Math.exp(-4.2 * dt);
    K.q *= Math.exp(-3 * dt);
    K.push += (clamp(F, -2.4, 2.4) - K.push) * (1 - Math.exp(-9 * dt));
    if (!K.plan) K.adv += K.push * dt;
    K.v = K.push;
    if (heave > 0 && !K.heaved) {
      K.heaved = true;
      const o = mine ? foe : a;
      snd.grunt(side(o), 0.7 * loud(o), true);
      p.copy(at(o));
      p.y = height(p.x, p.z) + 0.05;
      dust(p, 3, 0.7);
    } else if (!heave) K.heaved = false;
    // the weight goes from one side to the other: both heads twist with it, both bodies walk round
    if ((K.sideT -= dt) < 0) {
      K.side = K.side ? 0 : Math.random() < 0.5 ? 1 : -1;
      K.sideT = K.side ? 1.5 + Math.random() : 0.7 + Math.random();
      K.throw *= 0.5;
    }
    const s = K.side * (mine || 1);
    K.twist = s * (0.2 + 0.16 * K.throw) + 0.07 * Math.sin(K.time * 2.3) + 0.05 * Math.sin(K.time * 5.1);
    K.nod = 0.035 * Math.sin(K.time * 3.1) - 0.05 * clamp(K.push, -1, 1);
    K.lift = 0.05 * Math.sin(K.time * 1.7) - 0.05 * Math.abs(heave);
    const turn = mine ? (K.steer || 0) * 0.35 : 0;
    K.spin += (clamp(s * 0.34 + turn + 0.12 * Math.sin(K.time * 0.9), -0.7, 0.7) - K.spin) * (1 - Math.exp(-4 * dt));
    A.push = lerp(A.push || 0, K.push, 1 - Math.exp(-12 * dt));
    B.push = lerp(B.push || 0, -K.push, 1 - Math.exp(-12 * dt));
    A.rack = K.roll;
    B.rack = -K.roll;
    if (mine && K.throw >= 1) return settle(K, pl, foe, true);
    if (Math.abs(K.adv) > K.need) return settle(K, K.adv > 0 ? a : b, K.adv > 0 ? b : a, false);
    if (mine && !foe.dead && K.time > 2.4 && kf.dirty && Math.random() < dt * 0.35) {
      // that one does not fight fair: he lets go when the other one pushes, and hooks
      loose(K, null, null, 2.9);
      mind.trick(foe);
      return;
    }
    if (K.time > (mine ? 9 : 6)) {
      loose(K, null, null, 2.8);
      for (const h of [a, b])
        if (!h.me) {
          mind.rest(h);
          // pushed himself empty: for a moment he only stands there and blows
          if (mine && h.stam < 0.16) h.stagger = Math.max(h.stagger || 0, 1.1 * level(h).open);
        }
    }
  }
  function settle(K, W, L, thrown) {
    const f = fwd(W.e.rig),
      k = W.me ? 1 : (kindOf(W).power ?? 1);
    loose(K, W, L, 3.8);
    snd.clack(0.8, side(L));
    harm(L, (thrown ? 20 : 15) * k, f, thrown ? 0.95 : 0.82, true, W, {
      p: at(L)
        .setY(K.c.y)
        .addScaledVector(fwd(L.e.rig), 0.85 * L.s),
      region: thrown ? 'neck' : 'shoulder',
      kind: 'lock',
      how: thrown ? 'spun' : null,
    });
    if (L.dead) return;
    L.stagger = Math.max(L.stagger || 0, (thrown ? 1.7 : 1.2) * (L.me ? 0.7 : level(L).open));
    if (W.me) note(thrown ? 'You threw his head round' : 'You drove him back');
    else mind.landed(W, L, 15);
  }

  // ---- the player
  // something to hit: an elk roughly ahead, or the car. Returns what to aim at
  function ahead(r, far = 9) {
    const f = fwd(r);
    let best = null,
      bd = far;
    for (const h of G.wild?.all?.length ? crowd : G.all) {
      if (h.dead || h.me) continue;
      const x = X(h) - r.pos.x,
        z = Z(h) - r.pos.z,
        l = Math.hypot(x, z),
        q = l * (h === G.focus || h.mode === 'fight' ? 0.7 : 1),
        c = (x * f.x + z * f.z) / (l || 1);
      // somebody who has just stumbled past him is worth turning round for
      if (q < bd && c > (h.stagger > 0 && l < 5.5 ? -2 : h.mode === 'fight' || h === G.focus ? 0.1 : 0.55)) {
        bd = q;
        best = h;
      }
    }
    if (best) return best;
    for (const q of contacts.cars) {
      const g = q.group.position;
      if (Math.hypot(g.x - r.pos.x, g.z - r.pos.z) < 12) for (let k = 2.4; k < 7; k += 0.4) if (q.probe(r.pos.x + f.x * k, r.pos.z + f.z * k, 0.25)) return q;
    }
    return null;
  }
  // somebody shoulder to shoulder with him, too close for antlers
  function beside(r) {
    for (const h of G.wild?.wolves?.all?.length ? [...G.all, ...G.wild.wolves.all] : G.all) {
      if (h.dead || h.away || dist(pl, h) > 2.2) continue;
      const a = wrap(Math.atan2(X(h) - r.pos.x, Z(h) - r.pos.z) - r.yaw);
      if (Math.abs(a) > 0.85 && Math.abs(a) < 2.2) return h;
    }
    return null;
  }
  // metres between the points of A's antlers and the nearest side of B
  const gap = (A, B) => reach(A, B) - 2.0 * A.s;
  function brace(on) {
    me.bracing = !!on && !pl.dead;
  }
  function player(kind = 'attack', o = {}) {
    if (pl.dead) return;
    if (kind === 'brace') {
      brace(o.on ?? true);
      if (me.bracing) press = { t: G.time - 9, kind, side: 0 };
      return;
    }
    // the right moment has to be meant: a press among many others is not one
    const clean = G.time - tapped > 0.55;
    if (kind !== 'dodge') tapped = G.time;
    const K = knot && (knot.a.me || knot.b.me) && knot;
    if (K && K.state === 'locked' && K.on) {
      if (kind === 'dodge') {
        // out of it, at a price
        if (!spend(pl, 0.14)) return;
        loose(K, null, null, 3.6);
        return;
      }
      shove(Math.sign(o.side || (kind === 'left' ? 1 : kind === 'right' ? -1 : 0)));
      return;
    }
    if (K && K.state === 'meet' && kind === 'dodge' && K.d > 1.7 && pl.stam >= DODGE) untie(K);
    else if (K && K.state === 'meet') {
      if (G.time - press.t > 0.5) press = { t: G.time, kind, side: o.side || 0, clean };
      return;
    }
    if (kind === 'dodge') {
      if (!enough(DODGE)) return;
      if (!me.dodge(o)) return;
      spend(pl, DODGE);
      snd.whoosh();
      G.fire('dodge', { who: pl });
      return;
    }
    const s = Math.sign(o.side || (kind === 'left' ? 1 : kind === 'right' ? -1 : 0));
    prey = ahead(me);
    const n = kind === 'gore' || me.v > 3.6 ? null : beside(me),
      turnTo = n ? Math.sign(wrap(Math.atan2(X(n) - me.pos.x, Z(n) - me.pos.z) - me.yaw)) || 1 : 0,
      // a shoulder for whoever stands beside him, unless there is somebody to fight in front of him
      push = n && (s === turnTo || !prey?.e || prey === n || (n.mode === 'fight' && prey.mode !== 'fight') || gap(pl, prey) > 1.3);
    if (push) prey = n;
    const B = prey?.e ? prey : null,
      g = B ? gap(pl, B) : 9;
    let what = kind === 'gore' ? 'gore' : kind === 'left' || kind === 'right' ? 'hook' : 'jab';
    if (push) what = 'barge';
    else if (kind !== 'gore' && (me.v > 3.6 || !prey || g > (B && !B.bull ? 0.8 : kind === 'attack' ? 1.0 : 1.3))) what = 'charge'; // a cow does not wait
    const cost = BLOWS[what].cost * (1 + 0.55 * heat),
      busy = me.mode && me.mode !== 'bugle' && !(me.mode === 'hurt' && me.t > 0.32 && !me.down);
    if (busy || !enough(cost)) return;
    if (
      !me.attack({
        kind: what,
        side: push ? turnTo : s,
        go: push ? clamp((dist(pl, n) - 0.45) / 0.8, 0.8, 1.5) : BLOWS[what].go ? clamp((g + 0.3) / BLOWS[what].go, 0.35, 2.1) : 1,
      })
    )
      return;
    press = { t: G.time, kind: what, side: s, clean };
    spend(pl, cost);
    heat = Math.min(5, heat + 1);
    me.weak = pl.stam < TIRED;
    if (what === 'charge') me.aim = !!prey;
    snd.snort();
    snd.whoosh();
    if (B) mind.sees(B, what);
    for (const h of G.all) if (h !== B && h.mode === 'fight' && !h.dead && dist(h, pl) < 9) mind.sees(h, what);
  }
  // nothing left: he only blows and drops his head, and everybody can see it
  function enough(k) {
    if (pl.stam >= k) return true;
    if (puffed <= 0) {
      puffed = 1.4;
      me.winded = 1;
      snd.snort();
      note('Out of breath');
    }
    return false;
  }
  // a flank is lower than a raised head, and a rump lower still
  const lower = (r, q) => clamp(1.4 + 1.6 * facing(r, q), 0, 1) + clamp(2 * facing(r, q) - 0.8, 0, 1);
  // bends what the player asks for towards what is being fought. Called with the player before it moves
  function steer(h, inp, dt) {
    const r = h.e.rig;
    void dt;
    if (knot && (knot.a === h || knot.b === h) && knot.state !== 'part') {
      const o = knot.a === h ? knot.b : knot.a,
        to = knot.state === 'locked' ? knot.line(h) : Math.atan2(X(o) - X(h), Z(o) - Z(h));
      if (h.me) knot.steer = inp.dir == null || !inp.speed ? 0 : clamp(Math.sin(wrap(inp.dir - to)), -1, 1) * (knot.a === h ? 1 : 1);
      inp.dir = to;
      inp.face = null;
      inp.speed = 0;
      return;
    }
    r.tti = null;
    // out of the way of a charge and round after him in one movement
    const o = h.me && (r.mode === 'dodge' ? r.hop === 'side' : !r.mode && G.time - hopped < 1.6) ? foe() : null;
    if (o && !o.dead && dist(o, h) < 6 && (r.mode || o.stagger > 0)) {
      if (r.mode) hopped = G.time;
      const to = Math.atan2(X(o) - X(h), Z(o) - Z(h));
      // unless he wants to be somewhere else
      if (r.mode || inp.dir == null || Math.abs(wrap(inp.dir - to)) < 1.3) r.fight.wheel(to);
    } else if (h.me && prey?.e && prey.stagger > 0 && r.mode === 'attack' && r.move !== 'barge' && !r.hit)
      r.fight.wheel(Math.atan2(X(prey) - X(h), Z(prey) - Z(h)));
    if (r.mode !== 'attack' || r.move === 'barge' || !prey?.e || prey.dead) return;
    const B = prey,
      q = B.e.rig,
      g = gap(h, B),
      lead = r.charge ? clamp(g / Math.max(4, r.v), 0, 0.5) : 0,
      x = X(B) + (Math.sin(q.yaw) * q.v + Math.cos(q.yaw) * q.u) * B.s * lead,
      z = Z(B) + (Math.cos(q.yaw) * q.v - Math.sin(q.yaw) * q.u) * B.s * lead;
    inp.dir = Math.atan2(x - r.pos.x, z - r.pos.z);
    inp.face = null;
    if (r.charge) r.tti = Math.max(0, g) / Math.max(3, r.v);
    else if (!r.hit && MOVES[r.move].hit) {
      // it is getting away from him: he goes after it, as far as one lunge carries
      const l = Math.hypot(x - r.pos.x, z - r.pos.z) || 1,
        away = (q.v * (Math.sin(q.yaw) * (x - r.pos.x) + Math.cos(q.yaw) * (z - r.pos.z)) * B.s) / l,
        [t0, t1] = MOVES[r.move].hit,
        left = Math.max(0.12, t0 + 0.38 * (t1 - t0) - r.t);
      r.fight.after(clamp(away + (g + 0.55) / left, 0, 4), lower(r, q));
    }
  }

  // ---- touching: car, rocks, each other
  const spark = { l: 1, s: 26, g: 7, c: [0.3, 0.24, 0.17], a: -1, d: 1 },
    shard = { l: 2, s: 20, g: 9.5, c: [0.72, 0.84, 0.86], a: -0.9, d: 0.4 },
    pv = new V3();
  function touch(E, dt) {
    meets(E, dt);
    if (E === contacts.end && G.wild?.all?.length) others();
  }
  function meets(E, dt) {
    const r = E.e.rig,
      c = contacts.solve(E, G.wild?.all?.length ? crowd : G.every),
      att = r.mode === 'attack' && !r.hit && r.weapon === 'horn';
    E.bump = Math.max(0, (E.bump || 0) - dt);
    if (c.car) {
      const k = c.car,
        car = k.car,
        f = fwd(r);
      if (k.push > 1.5) struck(E, k);
      else if (att && k.head) {
        const pw = clamp(0.45 + Math.max(k.v, r.v) * 0.07, 0.4, 1.15);
        r.impact(true);
        r.v = Math.min(0.9, k.v * 0.15);
        const w = car.hit(k.p, f, pw),
          g = loud(E);
        snd.thunk(pw * g);
        if (E.me) shake(0.9 * pw);
        if (w) {
          snd.glass();
          for (let i = 0; i < 90; i++) {
            shard.l = 1.6 + Math.random() * 1.6;
            shard.s = 12 + Math.random() * 16;
            puff(p.set(w.x + rnd(0.25), w.y + rnd(0.2), w.z + rnd(0.25)), pv.set(rnd(2.4), 1 + Math.random() * 2.6, rnd(2.4)).addScaledVector(f, -1.2), shard);
          }
        }
      } else if (r.mode === 'attack' && r.hit && r.shove > 0) car.shove?.(f, dt * 3.2 * Math.sin(G.time * 9));
      else if (k.close > 5 && !E.bump) crash(E, k, true);
    }
    if (c.rock) {
      const k = c.rock;
      if (att && k.head) {
        r.impact(true);
        snd.clack(loud(E));
        snd.thunk(0.35 * loud(E));
        if (E.me) shake(0.45);
        for (let i = 0; i < 22; i++) {
          spark.l = 0.8 + Math.random();
          puff(p.set(k.p.x + rnd(0.2), k.p.y + rnd(0.4), k.p.z + rnd(0.2)), pv.set(rnd(1.6), Math.random() * 2, rnd(1.6)), spark);
        }
      } else if (k.close > 5.5 && !E.bump) crash(E, k, false);
    }
    if (E.knot) return;
    if (c.elk && lands(E, c.elk)) blow(E, c.elk.B, c.elk);
    else if (c.by && c.by.A !== E && lands(c.by.A, c.by) && !c.by.A.knot) blow(c.by.A, E, c.by);
    else if (c.elk) {
      const k = c.elk;
      if (k.close > 5 && !E.bump && !k.B.dead && !k.B.bump) {
        E.bump = 1;
        k.B.bump = 0.6;
        k.B.e.rig.knock(-k.n.x, -k.n.z, 0.35, false);
        E.e.rig.knock(k.n.x, k.n.z, 0.25, true);
        snd.thump(0.4, side(E), loud(E));
        if (!k.B.bull && !k.B.me && !wild(k.B)) flee(k.B, 3);
      }
    }
  }
  // the other animals, when all elks have had their turn: out of cars, rocks and each other. What their bites and blows do they know themselves
  function others() {
    if (crowd.length <= G.every.length) return;
    for (let i = G.every.length; i < crowd.length; i++) {
      const h = crowd[i];
      if (h.dead || h.e.rig.far) continue;
      const k = contacts.solve(h, crowd).car;
      if (k?.push > 1.5) struck(h, k);
    }
  }
  // a car that drives has run into somebody. Walking pace is a shove, faster than that he goes over, and at 35 km/h he flies
  function struck(E, k) {
    if (E.struck > G.time) return;
    E.struck = G.time + 1.5;
    E.bump = 1.2;
    const v = Math.max(k.close, 0.5),
      pw = clamp(v / 7, 0.3, 2.2),
      dir = new V3(k.n.x, 0, k.n.z),
      ahead = (k.p.x - X(E)) * Math.sin(E.e.rig.yaw) + (k.p.z - Z(E)) * Math.cos(E.e.rig.yaw) > 0;
    k.car.hit?.(k.p, dir.clone().negate(), clamp(v / 12, 0.1, 1.2), E);
    snd.thunk(clamp(pw * 0.7, 0.2, 1.2) * loud(E));
    if (E.me) shake(clamp(0.5 * pw, 0.2, 1.2));
    if (v < 2.2) {
      E.e.rig.fight.knock(dir.x, dir.z, 0.3, ahead, k.region);
      twist(E, k, v);
      return;
    }
    if (E.me && v > 7) beat(0.25);
    harm(E, 0.3 * v * v, dir, pw, ahead, null, { p: k.p, region: k.region, kind: 'crash', how: v > 9 ? 'thrown' : v > 5.5 ? 'bowled' : 'stagger' });
    twist(E, k, v);
  }
  // hit at the shoulder or the rump, not in the middle: that turns him
  function twist(E, k, v) {
    const r = E.e.rig,
      a = r.P[r.ix.hips],
      b = r.P[r.ix.chest],
      x = k.p.x / E.s - (a.x + b.x) / 2,
      z = k.p.z / E.s - (a.z + b.z) / 2;
    r.fight.turned(((z * k.n.x - x * k.n.z) * v) / 0.6);
  }
  // running flat out into something hard hurts
  function crash(E, k, metal) {
    E.bump = 1.2;
    const pw = clamp((k.close - 4) * 0.13, 0.25, 0.85);
    if (metal) {
      k.car.hit(k.p, new V3(-k.n.x, 0, -k.n.z), pw * 0.5);
      snd.thunk(pw * loud(E));
    }
    harm(E, E.me ? 6 + 10 * pw : 4, new V3(k.n.x, 0, k.n.z), pw, true, null, { p: k.p, region: 'shoulder', kind: 'crash' });
  }

  const mind = makeRivalMind(G, { gap, lower, spend, level, kindOf, BLOWS, busy: () => !!knot, note });
  // whoever the player is up against, for the health bar
  let last = null,
    lastT = -1;
  function foe() {
    if (knot?.a.me) return knot.b;
    if (knot?.b.me) return knot.a;
    if (lastT === G.time) return last;
    lastT = G.time;
    last = null;
    let bd = 1e9;
    for (const h of G.all)
      if ((h.mode === 'fight' || (h.since < 6 && h.by?.me)) && (!h.dead || h.gone < 2.5)) {
        const d = dist(h, pl) + (h.dead ? 6 : 0);
        if (d < bd) {
          bd = d;
          last = h;
        }
      }
    return last;
  }
  const state = { foe: null, distance: 0, stam: 1, tell: null, lock: null };
  return {
    mood: mind.mood,
    fight: (h, dt, c) => (h.spite ? spite(h, dt) : mind.fight(h, dt, c)),
    player,
    steer,
    touch,
    wrestle,
    harm,
    foe,
    tell: mind.tell,
    // a bull comes in from the trees to fight. kind: young, heavy, dirty, lord or prime
    spawn: mind.spawn,
    // this one is angry with you now
    challenge: mind.challenge,
    // everybody breaks off
    calm: mind.calm,
    gap,
    // the contest, once antlers have caught: { a, b, adv (metres a has driven b back), need, beat 0..1, window, side }
    get lock() {
      return knot && knot.on ? knot : null;
    },
    get state() {
      const h = foe();
      state.foe = h;
      state.distance = h ? dist(h, pl) : 0;
      state.stam = h ? (h.stam ?? 1) : 1;
      state.tell = h ? mind.tell(h) : null;
      state.lock = knot?.on ? { push: (knot.a.me ? knot.adv : -knot.adv) / knot.need, side: knot.side, beat: knot.beat, window: knot.window } : null;
      return state;
    },
  };
}
