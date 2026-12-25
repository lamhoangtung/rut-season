// Two animals very close together: where one stands beside the other, how it gets there, and where necks, shoulders and noses are.
import { clamp, lerp, ss, wrap } from './elk-math.js';
import { X, Z } from './herd.js';

// A pair is { h: the one who stands, o: the one who comes, side: 1 or -1 (which hand of h it is on), yaw: where h faces,
// wide: metres between the two spines, lag: how far o stands ahead of h, in: it is already walking up along her side }
export function makePair(G) {
  const K = {},
    a = { x: 0, y: 0, z: 0 },
    b = { x: 0, y: 0, z: 0 },
    p = { x: 0, y: 0, z: 0 },
    q = { x: 0, y: 0, z: 0 };
  // which side of h does o stand on
  K.side = (h, o) => {
    const y = h.e.rig.yaw;
    return (X(o) - X(h)) * Math.cos(y) - (Z(o) - Z(h)) * Math.sin(y) >= 0 ? 1 : -1;
  };
  // o as h sees it: metres ahead of her, metres out on that side
  K.seen = P => {
    const x = X(P.o) - X(P.h),
      z = Z(P.o) - Z(P.h),
      s = Math.sin(P.yaw),
      c = Math.cos(P.yaw);
    P.along = x * s + z * c;
    P.across = (x * c - z * s) * P.side;
    return P;
  };
  K.place = (P, lag, wide = P.wide, out = p) => {
    const c = Math.cos(P.yaw),
      s = Math.sin(P.yaw);
    out.x = X(P.h) + c * P.side * wide + s * lag;
    out.z = Z(P.h) - s * P.side * wide + c * lag;
    return out;
  };
  // how far ahead he stands to bring his nose to hers: a small cow has it nearer to her heart
  K.lag = (h, lag) => lag - 1.5 * (0.87 - h.s);
  // where on her neck he licks (0 at the shoulder, 1 at the jaw): higher up on a small one, he does not go down to her
  K.spot = (h, t) => 0.55 + clamp(2.2 * (0.87 - h.s), 0, 0.2) + 0.07 * Math.sin(t * 0.9);
  // walks up beside her: out to that side and behind her flank first, then forward along her. Fills go.dir, go.speed and go.face; true = there
  K.come = (P, go) => {
    const r = P.o.e.rig;
    K.seen(P);
    if (!P.in && P.across > (P.h.bull ? 0.68 : 0.4) && P.across < 1.45 && P.along < Math.max(-0.35, P.lag + 0.25) && Math.abs(wrap(P.yaw - r.yaw)) < 0.7)
      P.in = true;
    let dir;
    go.face = null;
    if (P.in) {
      const left = P.lag - P.along,
        out = P.wide - P.across;
      if (Math.abs(left) < 0.08 && Math.abs(out) < 0.05) {
        go.dir = P.yaw;
        go.speed = 0;
        return true;
      }
      if (left < 0.5 && (Math.abs(out) > 0.04 || left < 0)) {
        // the last bit is done in small steps to the side
        const t = K.place(P, P.lag);
        go.face = P.yaw;
        go.dir = Math.atan2(t.x - X(P.o), t.z - Z(P.o));
        go.speed = clamp(Math.hypot(left, out) * 1.5, 0.22, 0.65);
        return false;
      }
      // his head is a good way ahead of his feet: he does not swing it into her flank
      dir = P.yaw + clamp(out * 0.9, -0.26, 0.5) * P.side;
      go.speed = clamp(left * 1.3, 0.12, 0.95);
      go.dir = r.yaw + clamp(wrap(dir - r.yaw), -0.5, 0.5);
      return false;
    }
    // from ahead of her he goes round in a bow, he does not walk through her
    const t = P.along > -1.5 ? K.place(P, P.along - 1.4, 2.0) : K.place(P, -2.5, P.wide + (P.h.bull ? 0.1 : 0.2)),
      d = Math.hypot(t.x - X(P.o), t.z - Z(P.o));
    dir = Math.atan2(t.x - X(P.o), t.z - Z(P.o));
    if (d < 0.5 && P.along < -1.5) dir = P.yaw;
    const e = wrap(dir - r.yaw);
    go.dir = r.yaw + clamp(e, -0.5, 0.5);
    go.speed = clamp(d * 0.9, 0.5, 1.5) * (1 - 0.5 * ss(0.8, 2.2, Math.abs(e)));
    return false;
  };
  // stays there, and walks when she walks. v = how fast she goes
  K.hold = (P, go, lag = P.lag, v = 0) => {
    go.face = null;
    const t = K.place(P, lag),
      x = t.x - X(P.o),
      z = t.z - Z(P.o),
      s = Math.sin(P.yaw),
      c = Math.cos(P.yaw),
      f = x * s + z * c,
      l = x * c - z * s;
    go.dir = P.yaw + (v > 0.3 ? clamp(l * 0.8, -0.3, 0.3) : clamp(l * 0.6, -0.12, 0.12));
    go.speed = v > 0.1 ? clamp(v + f * 0.9, 0, 1.7) : Math.abs(f) < 0.05 ? 0 : clamp(f * 1.4, -0.4, 0.7);
    return go;
  };

  // ---- places on a body, in the world
  // the side of the neck: u = 0 at the shoulder, 1 at the jaw, off = metres away from the skin
  K.neck = (h, side, u, out, off = 0) => {
    const r = h.e.rig,
      s = h.s,
      m = r.P[r.ix.neck1],
      n = r.P[r.ix.head],
      w = lerp(0.25, 0.14, u) * s * (h.bull ? 1.35 : 1) + off,
      dx = n.x - m.x,
      dz = n.z - m.z,
      l = Math.hypot(dx, dz) || 1;
    out.x = lerp(m.x, n.x, u) * s + (dz / l) * side * w;
    out.y = lerp(m.y, n.y, u) * s;
    out.z = lerp(m.z, n.z, u) * s - (dx / l) * side * w;
    return out;
  };
  // over the back, just behind the withers: up = metres above the skin, off = metres to that side
  K.withers = (h, off, up, out) => {
    const r = h.e.rig,
      s = h.s,
      c = Math.cos(r.yaw),
      n = Math.sin(r.yaw);
    out.x = X(h) + n * 0.16 * s + c * off;
    out.z = Z(h) + c * 0.16 * s - n * off;
    out.y = (r.P[r.ix.chest].y + 0.34) * s + up;
    return out;
  };
  // how far off the muzzle still is after t seconds: it comes in from outside, never along the shoulder
  K.near = t => lerp(0.42, 0.015, ss(0.7, 2.0, t));
  // one stroke of the tongue after another, upwards along the hair. Moves the point and returns how far the tongue is out
  K.stroke = (at, t, k = 0.09) => {
    const u = (t * 1.35) % 1,
      w = u < 0.62 ? u / 0.62 : 1 - (u - 0.62) / 0.38;
    at.y += (w - 0.5) * k;
    return u < 0.62 ? ss(1.5, 2, t) * Math.sin((Math.PI * u) / 0.62) ** 0.7 : 0; // the mouth opens when he is there, not before
  };
  // three balls make a head, from the poll to the lips
  const BALL = [0.125, 0.11, 0.072];
  // a muzzle at her neck: moves the point out as far as his cheek needs, so that hair touches hair and no more. m.off = how far that is
  K.cheek = (P, m, out) => {
    const { h, o, side } = P,
      r = h.e.rig,
      s = h.s,
      i0 = r.P[r.ix.neck1],
      i1 = r.P[r.ix.head],
      j = o.e.rig.P[o.e.rig.ix.head],
      dx = (i1.x - i0.x) * s,
      dz = (i1.z - i0.z) * s,
      l = Math.hypot(dx, dz) || 1;
    o.say.nose(a);
    let deep = -0.2;
    for (let i = 0; i < 3; i++) {
      const x = lerp(j.x * o.s, a.x, i * 0.45) - i0.x * s,
        z = lerp(j.z * o.s, a.z, i * 0.45) - i0.z * s,
        u = clamp((x * dx + z * dz) / (l * l), 0, 1);
      deep = Math.max(deep, lerp(0.25, 0.14, u) * s * (h.bull ? 1.35 : 1) + BALL[i] * o.s * 0.9 - ((x * dz - z * dx) / l) * side);
    }
    m.off = clamp((m.off || 0) + deep * 0.1, 0, 0.12);
    out.x += (dz / l) * side * m.off;
    out.z -= (dx / l) * side * m.off;
    // the tongue wants to know where the coat is, in the measure of its owner
    const c = o.e.rig.face?.coat;
    if (c) {
      const u = clamp(((out.x - i0.x * s) * dx + (out.z - i0.z * s) * dz) / (l * l), 0, 1),
        w = lerp(0.25, 0.14, u) * s * (h.bull ? 1.35 : 1);
      c.nx = (dz / l) * side;
      c.ny = 0;
      c.nz = (-dx / l) * side;
      c.x = (i0.x * s + dx * u + c.nx * w) / o.s;
      c.y = out.y / o.s;
      c.z = (i0.z * s + dz * u + c.nz * w) / o.s;
      c.k = 1;
    }
    return out;
  };
  // His muzzle on her neck (or hers on his). part = 'tongue' | 'lips' | 'cheek', t = seconds since it began, away 0..1 = he takes it back,
  // u = where on the neck. The body finds the skin by itself where it knows how; if not, the point is worked out here
  const HOW = { tongue: -30, lips: -30, cheek: -34 };
  K.muzzle = (P, m, t, part = 'tongue', away = 0, u = K.spot(P.h, t)) => {
    const { h, o, side } = P,
      A = o.e.rig.acts,
      way = (m.way ??= { head: -30, tongue: 0, roll: 0 });
    way.head = HOW[part];
    way.roll = side * 8;
    way.tongue = 0;
    if (A.touch) {
      K.neck(h, side, u, p, K.near(t) + 0.25 * away);
      const to = A.touch(o, h, p, part, ss(1.4, 2.2, t) * (1 - away)),
        w = 1 - A.hand.w;
      if (part === 'cheek' && w > 0) {
        // his nose goes past the place, along her neck, or he would turn his face into hers
        K.neck(h, side, u + 0.42, q, 0.1 + K.near(t) + 0.25 * away);
        to.x += (q.x - to.x) * w;
        to.y += (q.y - to.y) * w;
        to.z += (q.z - to.z) * w;
      }
      o.say.say('lick', ss(0, 0.8, t), to, way);
      if (part === 'tongue') sound(o, m, away);
      return;
    }
    K.neck(h, side, u, p, K.near(t) + 0.3 * away);
    K.cheek(P, m, p);
    if (part === 'tongue' && away < 0.3) way.tongue = K.stroke(p, t);
    o.say.say('lick', ss(0, 0.8, t), p, way);
  };
  // a mother's tongue on the back of her calf: at = a point near its coat, t = seconds since she put her head down
  const DOWN = { head: -62, tongue: 0, roll: 0 };
  K.lick = (m, h, at, t, away = 0) => {
    const A = m.e.rig.acts;
    DOWN.tongue = 0;
    let to = at;
    if (A.touch) {
      const T = (m.tongue ??= {}),
        H = A.hand;
      // she smells it first. Her tongue comes out when her lips are there, or it would have to be half a metre long
      if (t < 0.1) T.on = false;
      else if (t > 3.5 || (H?.part === 'lips' && H.w > 0.6 && H.miss < 0.055)) T.on = true;
      to = A.touch(m, h, at, T.on ? 'tongue' : 'lips', ss(0.2, 0.9, t) * (1 - away));
      if (T.on) sound(m, T, away);
    } else DOWN.tongue = K.stroke(at, t, 0.08);
    m.say.say('lick', 1, to, DOWN);
  };
  // a rough warm sound with every stroke. m keeps where the last one was
  function sound(o, m, away) {
    const T = o.e.rig.acts.hand;
    if (!T) return;
    if (T.u < (m.u ?? 9) && !(T.pause > 0) && T.miss < 0.1 && away < 0.3) G.snd.lick?.(G.herd.side(o), clamp(1.2 - G.herd.near(o) / 9, 0, 1));
    m.u = T.pause > 0 ? 9 : T.u;
  }
  // how deep one head is in the other, metres; below nought = how far they are apart
  K.squeeze = (h, o) => {
    const m = o.e.rig.P[o.e.rig.ix.head],
      n = h.e.rig.P[h.e.rig.ix.head];
    o.say.nose(a);
    h.say.nose(b);
    let deep = -1;
    for (let i = 0; i < 3; i++)
      for (let j = 0; j < 3; j++) {
        const u = i * 0.45,
          v = j * 0.45,
          d = Math.hypot(
            lerp(m.x * o.s, a.x, u) - lerp(n.x * h.s, b.x, v),
            lerp(m.y * o.s, a.y, u) - lerp(n.y * h.s, b.y, v),
            lerp(m.z * o.s, a.z, u) - lerp(n.z * h.s, b.z, v),
          );
        deep = Math.max(deep, BALL[i] * o.s + BALL[j] * h.s + 0.055 - d);
      }
    return deep;
  };
  // where two noses touch, side by side: she turns hers to his side (w = -1), he brings his to it (w = 1). m.out = how far apart they are
  K.meet = (P, m, w, out) => {
    const { h, o } = P,
      c = Math.cos(P.yaw),
      s = Math.sin(P.yaw);
    if (w < 0) {
      const b = P.side * 0.34;
      out.x = X(h) + s * 1.3 * h.s + c * b;
      out.z = Z(h) + c * 1.3 * h.s - s * b;
      out.y = (h.e.rig.pos.y + 1.3) * h.s + 0.02 * Math.sin(G.time * 2.1);
    } else {
      // beside hers, and once both are there, closer and closer, but never cheek in cheek
      // (her neck is short: she comes to within a hand or two of her place, and he does the rest)
      const there = (o.say.miss ?? 1) < 0.13 && (h.say.miss ?? 1) < 0.27,
        b = P.side * (m.out = clamp((m.out ?? 0.5) + clamp(K.squeeze(h, o), there ? -0.045 : 0, 0.1) * 0.12, 0.18, 0.56));
      h.say.nose(out);
      out.x += c * b - s * 0.02;
      out.z -= s * b + c * 0.02;
      out.y += 0.03 + 0.02 * Math.sin(G.time * 1.7);
    }
    return out;
  };
  // leaning on each other: the rule that keeps bodies apart lets these two through
  K.join = (h, o) => {
    h.with = o;
    o.with = h;
    h.e.rig.face?.with?.(o.e.rig, 0.9);
    o.e.rig.face?.with?.(h.e.rig, 0.9);
  };
  K.part = h => {
    if (!h?.with) return;
    h.e.rig.face?.with?.(null);
    h.with.e.rig.face?.with?.(null);
    h.with.with = null;
    h.with = null;
  };
  return K;
}
