// The camera. It follows from behind, breathes with the gait, looks into turns, frames both animals in a fight, circles a
// resting bull, and plays short film shots for the story. It never ends up inside something.
import * as THREE from 'three';
import { clamp, lerp, ss, wrap, spring } from './elk-math.js';
const V3 = THREE.Vector3;

export function makeView(G) {
  const { me, cam, height, calm } = G,
    r = me.rig,
    tgt = r.pos.clone().add(new V3(0, 1.3, 0)),
    S = { d: 6.2, f: 46, off: 0, lead: 0, side: 0, fight: 0, rest: 0, up: 0, woo: 0 }, // everything that eases
    pos = new V3(),
    aim = new V3(),
    chest = new V3(),
    a1 = new V3(),
    p0 = new V3(),
    p1 = new V3(),
    was = new V3(), // where the camera stood in the last frame,
    piv = new V3(); // and the place it turned round
  let shk = 0,
    fov1 = 46,
    free = 9, // metres to the first thing in the way
    hand = 1, // which shoulder the camera looks over
    turn = 1, // which way it drifts when it has no room
    film = null, // the shots being shown
    back = 1, // 0 = still where the film ended, 1 = with the player again
    home = 0.9, // seconds that way takes
    cut = 2, // 2 = another picture altogether, 1 = straight out of a film: nothing to glide from
    kick = 0;

  const A = {
    yaw: r.yaw + 1.57, // where the camera stands, seen from the elk
    pitch: 0.06,
    zoom: 1,
    idle: 9, // seconds since the player last moved the camera
    sense: 1,
    invert: false,
    steady: false, // no shaking, no swaying
    photo: false,
    begin() {
      A.idle = 0;
      A.pitch = 0.14;
      A.yaw = r.yaw + Math.PI + wrap(A.yaw - r.yaw - Math.PI) * 0.35;
    },
    look(dx, dy, k) {
      if (film) return;
      A.yaw -= dx * k * A.sense;
      A.pitch = clamp(A.pitch + dy * k * 0.8 * A.sense * (A.invert ? -1 : 1), -0.12, 1.15);
      A.idle = 0;
    },
    nearer(k) {
      A.zoom = clamp(A.zoom * k, A.photo ? 0.45 : 0.7, A.photo ? 3 : 1.5);
    },
    shake(k) {
      shk = Math.max(shk, calm || A.steady ? k * 0.12 : k);
    },
    // a short squeeze of the lens when something important lands
    punch(k = 1) {
      if (!calm && !A.steady) kick = Math.max(kick, k);
    },
    // where a point in the world sits between the left and right ear, -1..1
    pan(p) {
      return clamp(-Math.sin(Math.atan2(p.x - cam.position.x, p.z - cam.position.z) - Math.atan2(aim.x - cam.position.x, aim.z - cam.position.z)) * 0.8, -1, 1);
    },
    // cut straight behind the elk
    snap() {
      A.yaw = r.yaw + Math.PI;
      A.pitch = 0.14;
      tgt.set(r.pos.x, height(r.pos.x, r.pos.z) + 1.3, r.pos.z);
      S.off = S.lead = S.fight = S.rest = S.up = S.woo = 0;
      S.off_v = S.lead_v = 0;
      free = 9;
      back = 1;
      cut = 2;
    },
    // Plays one shot or a list of them. at() = what to look at, from() = where the camera stands, to() = where it ends up (optional),
    // fov / fov2 = lens at the start and end, time = seconds, ease = seconds to glide in from the shot before (0 = cut), on() = runs as it starts.
    // done(skipped) runs at the end
    cine(list, done) {
      if (film) finish(true);
      film = { list: Array.isArray(list) ? list : [list], i: -1, t: 0, done };
      next();
    },
    get busy() {
      return !!film;
    },
    get shot() {
      return film ? film.i : -1;
    },
    skip() {
      if (film) finish(true);
    },
    // ends a film that nobody waits for any more: what should have followed it does not
    drop() {
      if (!film) return;
      film.done = null;
      finish(true);
    },
    update,
  };

  // ---- film
  function next() {
    film.i++;
    film.t = 0;
    const s = (film.s = film.list[film.i]);
    if (!s) return finish(false);
    film.e = s.ease ?? 0;
    p1.copy(cam.position);
    a1.copy(aim);
    fov1 = cam.fov;
    s.on?.();
  }
  function finish(skipped) {
    const f = film;
    film = null;
    if (!f) return;
    // glide back to the player from close by, cut from far away
    const way = cam.position.distanceTo(tgt);
    back = skipped || way > 14 ? 1 : 0;
    home = Math.max(0.9, way / 11);
    cut = back ? 2 : 1;
    p1.copy(cam.position);
    a1.copy(aim);
    fov1 = cam.fov;
    tgt.set(r.pos.x, height(r.pos.x, r.pos.z) + 1.3, r.pos.z);
    free = 9;
    f.done?.(skipped);
  }
  function play(raw) {
    const s = film.s,
      T = s.time ?? 3;
    film.t += raw;
    const u = clamp(film.t / T, 0, 1),
      e = s.linear ? u : lerp(u, ss(0, 1, u), 0.6),
      a = typeof s.at === 'function' ? s.at(u) : s.at,
      f = typeof s.from === 'function' ? s.from(u) : s.from,
      g = s.to && (typeof s.to === 'function' ? s.to(u) : s.to);
    if (!a || !f) return finish(false);
    aim.set(a.x, a.y, a.z);
    pos.set(f.x, f.y, f.z);
    if (g) pos.lerp(p0.set(g.x, g.y, g.z), e);
    pos.y = Math.max(pos.y, height(pos.x, pos.z) + 0.16);
    clearOfCars();
    let fov = lerp(s.fov ?? 34, s.fov2 ?? s.fov ?? 34, e);
    if (innerWidth < innerHeight) fov = Math.min(78, fov * 1.45); // tall screens need a wider lens to hold the same picture
    if (film.e > 0 && film.t < film.e) {
      const k = ss(0, film.e, film.t);
      pos.lerpVectors(p1, pos, k);
      aim.lerpVectors(a1, aim, k);
      fov = lerp(fov1, fov, k);
    }
    if (!calm && !A.steady && s.sway !== 0) sway(0.012 * (s.sway ?? 1), 0.6);
    put(fov, s.clip ?? 0.8); // a blade of grass right in front of a long lens is a bar across the picture
    was.copy(pos);
    if (film.t >= T) next();
  }

  // ---- what stands between the camera and the elk. Returns how far from the elk (0..want) the camera may go
  const seg = (ox, oz, dx, dz, cx, cz, R) => {
    // first hit of a flat ray with a circle, as a distance, or 99
    const x = cx - ox,
      z = cz - oz,
      b = x * dx + z * dz;
    if (b < 0) return 99;
    const c = x * x + z * z - b * b;
    if (c > R * R) return 99;
    return b - Math.sqrt(R * R - c);
  };
  // The cars, each as a box of its own size, the parked one and those that drive by
  const lone = [null],
    cars = () => G.traffic?.cars || ((lone[0] = G.car), lone),
    HALF = { x: 0.98, z: 2.28 },
    roof = c => c.group.position.y + (c.meta?.height ?? 1.75);
  // where a flat ray goes into a box that lies along z, or 99
  const enter = (x, z, dx, dz, side, back, front) => {
    const x0 = (-side - x) / dx,
      x1 = (side - x) / dx,
      z0 = (-back - z) / dz,
      z1 = (front - z) / dz,
      a = Math.max(Math.min(x0, x1), Math.min(z0, z1));
    return a > 0 && a < Math.min(Math.max(x0, x1), Math.max(z0, z1)) ? a : 99;
  };
  let steel = 99; // how far from him the nearest metal is on that line, whatever the camera has made of it so far
  function car(ox, oz, dx, dz, lim, top) {
    steel = 99;
    for (const v of cars()) {
      const g = v?.group;
      if (!g || Math.abs(ox - g.position.x) > 14 || Math.abs(oz - g.position.z) > 14) continue;
      const x = ox - g.position.x,
        z = oz - g.position.z,
        c = Math.cos(g.rotation.y),
        k = Math.sin(g.rotation.y),
        X = x * c - z * k,
        Z = x * k + z * c,
        U = dx * c - dz * k || 1e-6,
        V = dx * k + dz * c || 1e-6,
        h = v.half || HALF,
        side = h.x + 0.35,
        long = h.z + 0.35,
        high = roof(v) + 0.35,
        go = (v.v || 0) * 0.45; // one that drives is already where it will be in a moment, so that the camera makes room in time
      let d = enter(X, Z, U, V, side, long, long);
      if (d < steel && top(d) < high) steel = d;
      if (go) d = Math.min(d, enter(X, Z, U, V, side, long + Math.max(0, -go), long + Math.max(0, go)));
      if (d < lim && top(d) < high) lim = d;
    }
    return lim;
  }
  // and if one is there all the same: out at the side where the elk is, or over the roof if that is nearer
  function clearOfCars() {
    for (const v of cars()) {
      const g = v?.group;
      if (!g || Math.abs(pos.x - g.position.x) > 6 || Math.abs(pos.z - g.position.z) > 6) continue;
      const h = v.half || HALF,
        c = Math.cos(g.rotation.y),
        k = Math.sin(g.rotation.y),
        x = pos.x - g.position.x,
        z = pos.z - g.position.z,
        side = h.x + 0.2,
        long = h.z + 0.2,
        up = roof(v) + 0.2 - pos.y;
      let X = x * c - z * k,
        Z = x * k + z * c;
      if (up <= 0 || Math.abs(X) >= side || Math.abs(Z) >= long) continue;
      if (up < 0.5) {
        pos.y += up;
        continue;
      }
      const ex = tgt.x - g.position.x,
        ez = tgt.z - g.position.z,
        EX = ex * c - ez * k,
        EZ = ex * k + ez * c;
      if (Math.abs(EX) - side > Math.abs(EZ) - long) X = EX < 0 ? -side : side;
      else Z = EZ < 0 ? -long : long;
      pos.x = g.position.x + X * c + Z * k;
      pos.z = g.position.z - X * k + Z * c;
    }
  }
  // How far from the pivot the metal begins in a direction, for a camera at this height. Above the roofs there is none
  function metal(a, y) {
    const dx = Math.sin(a) || 1e-6,
      dz = Math.cos(a) || 1e-6;
    let d = 99;
    for (const v of cars()) {
      const g = v?.group;
      if (!g || Math.abs(p0.x - g.position.x) > 14 || Math.abs(p0.z - g.position.z) > 14 || y > roof(v) + 0.24) continue;
      d = Math.min(d, through(v, p0.x, p0.z, dx, dz));
    }
    return d;
  }
  const through = (v, ox, oz, dx, dz) => {
    const g = v.group,
      h = v.half || HALF,
      x = ox - g.position.x,
      z = oz - g.position.z,
      c = Math.cos(g.rotation.y),
      k = Math.sin(g.rotation.y);
    return enter(x * c - z * k, x * k + z * c, dx * c - dz * k || 1e-6, dx * k + dz * c || 1e-6, h.x + 0.21, h.z + 0.21, h.z + 0.21);
  };
  // The camera has weight. Nothing but a cut moves it further than a good foot in a frame, apart from what he walks and, out in the
  // open, what the player's own hand turns it. Beside a car it goes round the metal: first closer to him, then round the corner. And if
  // the car has come between the two of them, it goes up and over the roof.
  let y0 = 0,
    q0 = 0; // which way it was asked to look in the last frame
  function glide(raw, yaw, pitch) {
    const f = Math.min(raw * 60, 4),
      hand = Math.abs(wrap(yaw - y0)) + Math.abs(pitch - q0);
    y0 = yaw;
    q0 = pitch;
    if (cut === 1) piv.copy(p0);
    if (cut < 2 && f > 0) {
      const ox = was.x - piv.x,
        oz = was.z - piv.z,
        walked = Math.hypot(p0.x - piv.x, p0.z - piv.z),
        B = clamp(0.3 * f - walked, 0.14 * f, 0.3 * f);
      let a = Math.atan2(ox, oz),
        l = Math.hypot(ox, oz),
        y = was.y + p0.y - piv.y,
        high = pos.y,
        close = false;
      const tx = pos.x - p0.x,
        tz = pos.z - p0.z,
        ta = Math.atan2(tx, tz),
        tl = Math.hypot(tx, tz),
        wx = tx - ox,
        wz = tz - oz,
        far = Math.hypot(wx, wz) || 1e-6;
      for (const v of cars()) {
        const g = v?.group,
          h = v?.half || HALF;
        if (!g) continue;
        if (Math.hypot(p0.x - g.position.x, p0.z - g.position.z) > Math.max(l, tl) + Math.hypot(h.x, h.z) + 1) continue;
        close = true;
        // the way there leads over this car: stay above it until it is behind
        if (y > roof(v) && through(v, p0.x + ox - (wx / far) * 0.3, p0.z + oz - (wz / far) * 0.3, wx / far, wz / far) < far + 0.3)
          high = Math.max(high, roof(v) + 0.3);
      }
      if (!close) {
        a = ta;
        l += clamp(tl - l, -B, B);
      } else {
        const da = clamp(wrap(ta - a), -B / Math.max(l, 0.8), B / Math.max(l, 0.8)),
          here = metal(a, y),
          there = metal(a + da, y);
        if (l > here + 0.02 || there < 0.4) high = Math.max(high, y + 1);
        else if (l > there) {
          const to = Math.max(there, l - B * 0.9);
          if (to <= there) a += da * 0.4;
          l = to;
        } else {
          a += da;
          l += clamp(tl - l, -1, 1) * Math.min(1, Math.sqrt(Math.max(0, B * B - da * da * l * l)) / Math.max(1e-6, Math.abs(clamp(tl - l, -1, 1))));
          l = Math.min(l, Math.max(0.4, metal(a, y)));
        }
      }
      const up = 0.17 * f + (close ? 0 : hand * l);
      y += clamp(high - y, -up, up);
      pos.set(p0.x + Math.sin(a) * l, Math.max(y, height(p0.x + Math.sin(a) * l, p0.z + Math.cos(a) * l) + 0.3), p0.z + Math.cos(a) * l);
    }
    cut = 0;
    outside();
    clearOfCars();
    was.copy(pos);
    piv.copy(p0);
  }
  function room(o, x, y, z, want) {
    const l = Math.hypot(x, z) || 0.001,
      dx = x / l,
      dz = z / l,
      flat = want * l;
    let lim = flat;
    const top = d => o.y + (y / l) * d; // height of the ray after d metres
    for (const s of G.world.solids) {
      if (Math.abs(s.x - o.x) > 12 || Math.abs(s.z - o.z) > 12) continue;
      const d = seg(o.x, o.z, dx, dz, s.x, s.z, s.r + 0.3);
      if (d < lim && top(d) < (s.y ?? height(s.x, s.z)) + (s.h || 1) + 0.25) lim = d;
    }
    for (const list of [G.world.trees, G.world.rubs])
      if (list)
        for (const s of list) {
          if (Math.abs(s.x - o.x) > 14 || Math.abs(s.z - o.z) > 14) continue;
          // a spruce is as broad down here as its lowest boughs. Whoever stands among them has the camera no closer for it
          let R = (s.r ?? 0.35) + 0.35;
          if (s.near && s.kind < 3) R = Math.max(R, Math.min(1.5, 0.35 + 0.11 * s.h * (s.wide || 1), Math.hypot(s.x - o.x, s.z - o.z) - 0.9));
          const d = seg(o.x, o.z, dx, dz, s.x, s.z, R);
          if (d < lim) lim = d;
        }
    lim = car(o.x, o.z, dx, dz, lim, top);
    for (const h of G.all) {
      if (h.away || h === G.focus) continue;
      const q = h.e.rig,
        hx = q.pos.x * h.s,
        hz = q.pos.z * h.s;
      if (Math.abs(hx - o.x) > 11 || Math.abs(hz - o.z) > 11) continue;
      const sx = Math.sin(q.yaw) * h.s,
        sz = Math.cos(q.yaw) * h.s,
        tall = q.pos.y * h.s + (h.dead || q.acts?.down ? 0.9 : 1.55) * h.s;
      for (let k = -0.7; k < 1.5; k += 0.7) {
        const d = seg(o.x, o.z, dx, dz, hx + sx * k, hz + sz * k, 0.55 * h.s + 0.2);
        if (d < lim && d > 0.8 && top(d) < tall) lim = d;
      }
    }
    return Math.max(1.6, lim) / l;
  }
  // Courting: what she thinks of him is seen on her, so she stays in the picture wherever she walks while he stands still. When the
  // two touch, the camera goes round to where both heads are seen, and is behind him again before he walks on
  let round = 0,
    wooing = 0, // both of them belong in the picture
    looked = 0, // seconds until the next look whether a tree is in the way
    wx = 0, // from him to her
    wz = 0;
  const leans = h => h.bond?.step === 'nuzzle' && h.bond.n > 0; // one who is his already, and does it for no reason
  function suitor(raw, port) {
    const s = G.court?.suit,
      hers = s ? null : G.court?.harem?.find(leans),
      met = s || hers || !G.near ? null : G.court?.near?.(), // not yet, but he is on his way to her
      h = s?.h || hers || (met?.ready > 0.5 && !met.who.cool ? met.who : null);
    if (!h || !G.playing || G.side || A.photo) return (round = wooing = 0), false;
    const x = h.e.rig.pos.x * h.s - r.pos.x,
      z = h.e.rig.pos.z * h.s - r.pos.z,
      d = Math.hypot(x, z),
      ease = k => 1 - Math.exp(-k * raw);
    if (A.idle < 0.9) {
      // the player is looking about: his angle, and both of them still in it
      round = 0;
      if (d > 17) wooing = 0;
      else if (wooing) (wx = x), (wz = z);
      return false;
    }
    wooing = d < 17 ? 1 : 0;
    wx = x;
    wz = z;
    if (hers || (s && /touch|lean/.test(s.step) && s.n && s.near < 4.4)) {
      // While he touches her: from his free side, a little ahead of them. When she comes to him she stands at his shoulder, so
      // that side would hide all of her: then from her side, and far enough in front to see both heads.
      const left = x * Math.cos(r.yaw) - z * Math.sin(r.yaw) > 0 ? 1 : -1;
      if (!round) (round = hers ? left : -left), (looked = 0);
      const at = k => r.yaw + k * (hers ? 0.8 : port ? 0.95 : 1.15);
      if ((looked -= raw) < 0) {
        // a tree in the way there: from the other side then, or from further back
        looked = 0.7;
        const clear = k => room(p0, Math.sin(at(k)), 0.1, Math.cos(at(k)), S.d),
          side = Math.sign(round);
        if (clear(round) < 3.6) {
          let most = 0;
          for (const k of [side, -side, side * 1.9, -side * 1.9]) {
            const free = Math.min(clear(k), 4.5);
            if (free > most + 0.3) (most = free), (round = k);
          }
        }
      }
      A.yaw += clamp(wrap(at(round) - A.yaw), -1.5, 1.5) * ease(1.6);
      A.pitch += (0.06 - A.pitch) * ease(1);
      return true;
    }
    if (round) {
      const off = wrap(r.yaw + Math.PI - Math.sign(round) * 0.4 - A.yaw);
      A.yaw += clamp(off, -1.5, 1.5) * ease(2.2);
      if (Math.abs(off) < 0.3 || r.v > 1.5) round = 0;
      return true;
    }
    const line = Math.atan2(x, z);
    // on his way to somewhere else he is followed as always
    if (d < 1.6 || (r.v > 0.6 && Math.abs(wrap(line - r.yaw)) > 1.1)) wooing = 0;
    if (!wooing) return false;
    // Straight behind him his own rump and antlers hide her. So the camera stands a little to one side of the line through the two,
    // and leaves the player's own angle alone as long as she is free of him
    const now = wrap(A.yaw - line - Math.PI),
      // so far round that she stands clear of him by a good hand's breadth of the picture: the nearer she is, the further
      from = Math.max(2, free),
      side = d * 0.09 + 0.14 * from + 0.95, // the last one is half the width of his antlers, and a little air
      least = Math.asin(clamp((side * (port ? 1.12 : 1)) / d, 0.25, 0.82)),
      most = least + (port ? 0.1 : 0.22);
    if (Math.abs(now) > 0.1) hand = Math.sign(now);
    const off = now * hand;
    if (off < least) A.yaw += hand * Math.min(least - off, 0.9) * ease(1.3);
    else if (off > most) A.yaw -= hand * Math.min(off - most, 0.9) * ease(1.5);
    return true;
  }
  // even a camera that is allowed to stand there must not stand inside an animal
  function outside() {
    for (const h of G.every) {
      if (h.away) continue;
      const q = h.e.rig,
        hx = q.pos.x * h.s,
        hz = q.pos.z * h.s;
      if (Math.abs(hx - pos.x) > 3 || Math.abs(hz - pos.z) > 3 || pos.y > q.pos.y * h.s + 1.9 * h.s) continue;
      for (let k = -0.7; k < 1.5; k += 0.7) {
        const x = pos.x - hx - Math.sin(q.yaw) * h.s * k,
          z = pos.z - hz - Math.cos(q.yaw) * h.s * k,
          l = Math.hypot(x, z) || 0.01,
          R = 0.62 * h.s + 0.2;
        if (l < R) {
          pos.x += (x / l) * (R - l);
          pos.z += (z / l) * (R - l);
        }
      }
    }
  }

  const sway = (k, f = 1) => {
    // a camera held by somebody who breathes
    const t = G.time * f;
    aim.x += k * (Math.sin(t * 0.9) + 0.5 * Math.sin(t * 2.3 + 1));
    aim.y += k * 0.8 * (Math.sin(t * 1.17 + 2) + 0.4 * Math.sin(t * 2.9));
    aim.z += k * (Math.sin(t * 0.77 + 4) + 0.5 * Math.sin(t * 1.9));
  };
  let near = cam.near;
  // over = how far the picture is moved to the left, up = and upwards, in parts of its size
  const frame = { enabled: false, fullWidth: 1, fullHeight: 1, offsetX: 0, offsetY: 0, width: 1, height: 1 };
  function put(fov, clip = 0.3, over = 0, up = 0) {
    if (shk > 0.001) {
      const n = G.time * 31;
      aim.x += Math.sin(n) * shk * 0.1;
      aim.y += Math.sin(n * 1.31) * shk * 0.1;
      aim.z += Math.cos(n * 0.9) * shk * 0.08;
    }
    cam.position.copy(pos);
    cam.lookAt(aim);
    if (Math.abs(cam.fov - fov) > 0.01 || near !== clip || Math.abs(frame.offsetX - over) > 0.001) {
      cam.view = frame;
      frame.enabled = over > 0;
      frame.offsetX = over;
      frame.offsetY = up;
      cam.fov = fov;
      cam.near = near = clip;
      cam.updateProjectionMatrix();
    }
  }

  // ---- one frame
  function update(dt, raw) {
    shk *= Math.exp(-6 * raw);
    kick *= Math.exp(-5 * raw);
    if (film) {
      play(raw);
      if (film) return;
    }
    const port = innerWidth < innerHeight,
      go = 1 - Math.exp(-20 * raw),
      sy = Math.sin(r.yaw),
      cy = Math.cos(r.yaw),
      low = r.acts?.down ? 0.55 : r.dead ? 0.7 : 0; // lying down
    me.bonePos('chest', chest);
    A.idle += raw;
    // the withers carry the camera: a little of every step comes through, more of it at a gallop
    const gx = r.pos.x + sy * 0.35,
      gz = r.pos.z + cy * 0.35,
      gy = lerp(chest.y, r.pos.y + 1.2 + (r.air ? r.jumpY : 0), 0.75) + 0.16;
    tgt.x = lerp(tgt.x, gx + (chest.x - r.pos.x - sy * 0.35) * 0.2, go);
    tgt.z = lerp(tgt.z, gz + (chest.z - r.pos.z - cy * 0.35) * 0.2, go);
    tgt.y = lerp(tgt.y, gy - low * 0.35, 1 - Math.exp(-7 * raw));

    // ---- which kind of picture this is
    const foe = G.playing && !A.photo && G.focus && !G.focus.dead && G.fighting ? G.focus : null,
      run = ss(3, 11, r.v),
      rest = G.playing && !foe && !G.side && !A.photo && (low || (G.rest > 14 && A.idle > 8)) ? 1 : 0;
    S.fight += ((foe ? 1 : 0) - S.fight) * (1 - Math.exp(-(foe ? 3 : 1.6) * raw));
    S.rest += (rest - S.rest) * (1 - Math.exp(-0.8 * raw));
    S.woo += ((foe || !G.playing ? 0 : wooing) - S.woo) * (1 - Math.exp(-1.7 * raw));
    S.side += ((G.side ? 1 : 0) - S.side) * (1 - Math.exp(-5 * raw));
    let ex = 0,
      ez = 0,
      gap = 0;
    if (foe) {
      ex = foe.e.rig.pos.x * foe.s + Math.sin(foe.e.rig.yaw) * 0.3 - tgt.x;
      ez = foe.e.rig.pos.z * foe.s + Math.cos(foe.e.rig.yaw) * 0.3 - tgt.z;
      gap = Math.hypot(ex, ez);
    }
    if (!G.playing) {
      A.yaw = r.yaw + 1.52 + (calm ? 0 : 0.3 * Math.sin(G.time * 0.13));
      A.pitch = 0.05;
    } else if (foe && gap < 22) {
      // over the shoulder: the rival past one side of the player's neck. Antlers locked = further round to the side
      const line = Math.atan2(ex, ez) + Math.PI,
        now = wrap(A.yaw - line),
        lock = r.mode === 'lock',
        wide = (lock ? (port ? 0.8 : 1.15) : port ? 0.36 : 0.6) * (1 + 0.25 * ss(5, 2.5, gap));
      if (Math.abs(now) > 0.12) hand = Math.sign(now);
      if (A.idle > 0.5) A.yaw += clamp(wrap(line + hand * wide - A.yaw), -1.4, 1.4) * (1 - Math.exp(-(lock ? 2.2 : 3.2) * raw * ss(0.5, 1.4, A.idle)));
      if (A.idle > 1.2) A.pitch += ((port ? 0.2 : 0.1) - A.pitch) * (1 - Math.exp(-1.6 * raw));
    } else if (suitor(raw, port)) {
      // she has the picture
    } else if (/^(rub|wallow)$/.test(G.needs?.act) && !G.side && !A.photo) {
      // from the side, past the tree
      const line = r.yaw + Math.PI,
        now = wrap(A.yaw - line);
      if (Math.abs(now) > 0.12) hand = Math.sign(now);
      if (A.idle > 0.8) A.yaw += clamp(wrap(line + hand * 1.15 - A.yaw), -1.2, 1.2) * (1 - Math.exp(-1.5 * raw));
    } else if (rest) {
      if (!calm && A.idle > 3) A.yaw += 0.055 * raw * hand;
      if (A.idle > 3) A.pitch += (0.07 - A.pitch) * (1 - Math.exp(-0.5 * raw));
    } else if (A.idle > 1.4 && r.v > 0.8 && !G.side && !A.photo) A.yaw += wrap(r.yaw + Math.PI - A.yaw) * (1 - Math.exp(-raw * clamp(r.v * 0.28, 0.35, 1.7)));

    let y2 = A.yaw,
      p2 = A.pitch;
    if (S.side > 0.001) {
      y2 = A.yaw + wrap(r.yaw + Math.PI * 0.5 - A.yaw) * S.side;
      p2 = lerp(A.pitch, 0.04, S.side);
      if (G.side && S.side > 0.98) A.yaw = r.yaw + Math.PI * 0.5;
    }
    // flat out the camera drops towards the grass
    if (G.playing && !foe) p2 -= run * 0.055 * (1 - S.side) * ss(0.02, 0.12, p2);

    // ---- distance and lens
    const title = !G.playing;
    let d = (port ? 7.2 : 5.1) + run * 0.9 + (r.mode === 'bugle' ? -0.9 : 0) + (title ? (port ? 1.2 : -0.1) : 0) + S.side * 0.8 - S.rest * (port ? 1.1 : 0.4),
      f = (port ? 56 : 45) + run * 11 - S.rest * 5;
    if (foe) {
      d = (port ? 6.4 : 4.7) + Math.min(gap, 12) * (port ? 0.42 : 0.3) + (r.mode === 'lock' ? 0.7 : 0);
      f = port ? 60 : 48;
    }
    if (G.near) {
      // courting and close work: a longer lens, closer in
      d *= 0.84;
      f -= 5;
    }
    if (port) d += 2.6 * S.woo; // a tall screen is narrow, and there are two of them, each with a long neck
    spring(S, 'd', d * (title ? 1 : A.zoom), 4, raw);
    spring(S, 'f', f, 4, raw);
    // look a little ahead into the turn, and past the shoulder in a fight
    spring(S, 'lead', A.steady ? 0 : clamp(r.w * 0.55, -0.8, 0.8) * ss(0.5, 3, r.v) * (1 - S.fight), 3.5, raw);
    // on a wide title the elk stands beside the sign, not behind it. On a small phone the sign takes nearly half of the picture
    const beside = title && !port ? -(innerHeight < 480 ? 0.32 : 0.2) * 2 * d * Math.tan((f * Math.PI) / 360) * Math.min(cam.aspect, 2.2) : 0;
    if (title) S.off = beside;
    else spring(S, 'off', A.photo ? 0 : (S.fight * (port ? 0.225 : 0.5) + (round ? 0 : S.woo * (1 - S.fight) * 0.6)) * hand, 4, raw);

    const cp = Math.cos(p2),
      bx = Math.sin(y2) * cp,
      by = Math.sin(p2),
      bz = Math.cos(y2) * cp,
      rx = Math.cos(y2), // the camera's own right hand
      rz = -Math.sin(y2);
    aim.set(tgt.x - rx * S.lead, tgt.y + (title && port ? -0.42 : port ? 0.15 : 0.1), tgt.z - rz * S.lead);
    if (title) {
      aim.x += rx * S.off;
      aim.z += rz * S.off;
    }
    if (S.woo > 0.01 && !foe) {
      // halfway between him and her, as the camera sees them
      const cx = rx * S.off + bx * free,
        cz = rz * S.off + bz * free,
        l = Math.hypot(cx, cz) || 1,
        m = Math.hypot(wx - cx, wz - cz) || 1,
        dx = -cx / l + (wx - cx) / m,
        dz = -cz / l + (wz - cz) / m,
        k = l / (Math.hypot(dx, dz) || 1);
      aim.x = lerp(aim.x, tgt.x + cx + dx * k, S.woo);
      aim.z = lerp(aim.z, tgt.z + cz + dz * k, S.woo);
    }
    if (S.fight > 0.01 && foe) {
      // look at the place between the two, nearer to the player
      const k = S.fight * (r.mode === 'lock' ? 0.5 : clamp(0.34 + gap * 0.012, 0, 0.46)) * Math.min(1, 9 / Math.max(gap, 1));
      aim.x += ex * k;
      aim.z += ez * k;
      aim.y += (foe.e.rig.pos.y * foe.s - r.pos.y) * k + (port ? 0.1 : 0.02);
    }
    p0.set(tgt.x + rx * S.off, tgt.y + 0.1, tgt.z + rz * S.off);
    const can = Math.min(S.d, room(p0, bx, by, bz, S.d));
    free = can < free ? lerp(free, can, 1 - Math.exp(-26 * raw)) : lerp(free, can, 1 - Math.exp(-2.6 * raw));
    if (free > can + 0.6) free = can + 0.6;
    if (free * cp > steel) free = Math.max(1, steel) / cp;
    // no room behind him: look over his back, and drift to the side that has some
    const tight = title || A.photo ? 0 : ss(3.2, 1.8, can / Math.max(1, S.d / 5.5));
    S.lift = (S.lift || 0) + (tight * (1 - S.side) - (S.lift || 0)) * (1 - Math.exp(-5 * raw));
    if (tight > 0.2 && A.idle > 0.6 && !foe && !G.side) {
      const q = room(p0, Math.sin(y2 + 0.7) * cp, by, Math.cos(y2 + 0.7) * cp, S.d) - room(p0, Math.sin(y2 - 0.7) * cp, by, Math.cos(y2 - 0.7) * cp, S.d);
      if (Math.abs(q) > 0.3) turn = Math.sign(q);
      A.yaw += turn * tight * raw * 1.1;
    }
    pos.set(p0.x + bx * free, p0.y + 0.12 + by * free + S.lift * 1.05, p0.z + bz * free);
    outside();
    // over the ground, and over the brow of the hill between the two
    let up = height(pos.x, pos.z) + 0.38 - pos.y;
    for (let k = 0.3; k < 0.95; k += 0.2) {
      const x = lerp(tgt.x, pos.x, k),
        z = lerp(tgt.z, pos.z, k);
      up = Math.max(up, (height(x, z) + 0.3 - lerp(tgt.y, pos.y, k)) / k);
    }
    S.up = up > S.up ? Math.max(up, 0) : lerp(S.up, Math.max(up, 0), 1 - Math.exp(-3 * raw));
    pos.y += S.up;
    if (!calm && !A.steady && !A.photo) sway(0.006 + 0.02 * run + 0.006 * S.rest, 1 + run);
    let fov = S.f - kick * 5;
    if (back < 1) {
      // coming back from a film shot
      back = Math.min(1, back + raw / home);
      const k = ss(0, 1, back);
      pos.lerpVectors(p1, pos, k);
      aim.lerpVectors(a1, aim, k);
      fov = lerp(fov1, fov, k);
    }
    clearOfCars();
    if (title || A.photo) cut = 2;
    glide(raw, y2, p2);
    // on a phone held sideways the buttons take the right third of a fight: the two move over into what is free
    const side = G.touch && !port && innerHeight < 480 ? S.fight * back : 0;
    put(fov, 0.3, side < 0.01 ? 0 : side * Math.min(0.16, 104 / innerWidth), side * 0.1);
  }
  return A;
}
