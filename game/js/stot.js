// Stotting: a mule deer in flight does not gallop, it bounces. All four hooves leave the ground together, the legs hang stiff, and all four
// come down together a few metres further on, where it can throw itself round in any direction.
// The rig knows a jump that lands on one foreleg and gallops on. This is the other kind, laid over the same call: the body flies by
// itself, on the ground it is caught and thrown up again by legs that are planted, and the last bound hands over to the gait.
import { clamp, lerp, ss, tab, wrap } from './elk-math.js';

const AIR = [0, 0.16, 0.5, 0.84, 1],
  FORE = { z: [-1, -0.85, -0.05, 0.86, 1], y: [0, 0.11, 0.2, 0.07, -0.01] }, // where the hooves hang, in shares of the reach and in metres
  HIND = { z: [-1, -0.95, -0.4, 0.72, 1], y: [0, 0.05, 0.13, 0.05, -0.01] };
const LIFT = 0.0636; // the rig crouches this much by itself in the pose that is borrowed here

export function makeStot(r, scale) {
  const G = 9.81 / scale, // a small animal falls faster, measured in its own length
    jump = r.stepJump;
  let S = null;
  // how far the trunk has to sink so that every leg still reaches the ground this far ahead or behind
  const sink = reach => {
    let d = 0;
    for (const L of r.legs) {
      const h = r.rest[L.j[0]].y - r.rest[L.j[3]].y;
      d = Math.max(d, h - Math.sqrt(Math.max(0.2, (L.Lmax - 0.006) ** 2 - reach * reach)));
    }
    return d;
  };
  const span = () => {
    S.Ts = clamp(0.92 / Math.max(r.v, 6), 0.075, 0.12); // seconds on the ground: what the legs can cover
    S.reach = clamp(r.v * S.Ts * 0.5, 0.05, 0.46);
    S.low = Math.max(0.01, sink(S.reach) + 0.03 - LIFT); // it comes down on legs that are already a little bent: a straight one would snap
  };
  const ground = () => r.ground(r.pos.x, r.pos.z);
  function takeOff() {
    S.phase = 'air';
    S.air = S.hang * (0.9 + 0.2 * Math.random());
    S.vy = 0.5 * G * S.air;
    S.t = 0;
    S.left--;
    r.emit('jump');
  }
  function plant() {
    S.phase = 'stand';
    S.t = 0;
    S.from = r.jumpY - ground();
    S.fall = clamp(S.vy, -8, -1);
    S.up = 0.5 * G * S.hang;
    S.turned = 0;
    for (const L of r.legs) if (L.swing) r.touch(L, 0.9);
  }
  function leave() {
    // down for the last time: the gait takes over from here
    const low = r.jumpY - ground();
    r.air = false;
    r.stage = 2;
    r.jumpY = r.y0 = 0;
    r.landV = Math.min(4.5, -S.vy);
    r.s.crouch += low;
    r.s.crouch_v = -0.6 * r.landV;
    r.s.landT = r.time;
    r.mode = null;
    S = r.stot = null;
    r.emit('land');
    r.gait.land(r.landV, r.legs[1]);
    for (const L of r.legs) {
      L.jump = 0;
      L.hop = false;
      L.ry = null;
    }
  }
  // a hoof in the air, seen from the body
  function hang(L, dt, u) {
    r.guide(L, dt);
    const T = L.front ? FORE : HIND,
      z = L.n.z + S.reach * tab(AIR, T.z, u) + (L.side > 0 ? 0.03 : -0.03),
      y = tab(AIR, T.y, u) + (L.side > 0 ? 0 : 0.02) * Math.sin(Math.PI * u),
      b = r.toBody(L.T),
      k = 1 - Math.exp(-lerp(16, 42, ss(0.55, 1, u)) * ss(0, 0.06, (L.led += dt)) * dt);
    b.z += r.v * dt;
    b.x += (L.n.x * 0.92 - b.x) * k;
    b.z += (z - b.z) * k;
    if (L.ry == null) L.ry = b.y - r.jumpY;
    L.ry += (y - L.ry) * k;
    L.s = 0.5;
    b.y = r.jumpY + L.ry;
    r.toWorld(b, L.T);
    // on a slope each hoof reaches for the ground that is under it, not for the ground under the belly
    const g = r.ground(L.T.x, L.T.z);
    L.T.y = Math.max(L.T.y + (g - ground()) * ss(0.35, 0.95, u), g);
    L.yaw += wrap(r.yaw - L.yaw) * (1 - Math.exp(-16 * dt)); // planted, it had stayed behind while the body turned
    const bend = L.front ? tab(AIR, [62, 80, 60, 8, -4], u) : tab(AIR, [62, 66, 42, 10, -2], u),
      D = Math.PI / 180;
    L.beta += (bend * D - L.beta) * k;
    L.past += (bend * 0.8 * D - L.past) * k;
    L.sw += (0.55 * Math.sin(Math.PI * u) - L.sw) * k;
    L.load = 0;
  }
  // will this leg still reach its hoof after the step that is about to be taken?
  const short = (L, dt, rise) => {
    const back = clamp((L.n.z - r.toBody(L.T).z) / 1.0, -0.6, 0.6);
    return L.over + rise * Math.sqrt(1 - back * back) + r.v * dt * back > -0.002;
  };
  // a hoof on the ground: the pastern gives under the weight, then the heel comes up and the leg pushes off over the toe
  function stand(L, dt, u) {
    const k = 1 - Math.exp(-30 * dt),
      off = Math.max(ss(0.6, 1, u), L.over > 0.004 ? 1 : 0);
    L.past += (lerp(-0.42 * Math.sin(Math.PI * clamp(u, 0, 1)), 0.5, off) - L.past) * k;
    L.beta += (0.62 * off - L.beta) * k;
    L.sw *= 1 - k;
  }
  r.stepJump = dt => {
    if (!S) return jump.call(r, dt);
    r.stage = 0; // the pose of a gathered elk, held still: level trunk, head up
    r.Tc = 1;
    r.t = 0.43;
    r.airT = 0.12;
    r.Tair = 1;
    S.t += dt;
    const want = S.end ? r.v : S.v;
    if (S.phase === 'push') {
      // out of whatever it was doing: down on the legs and up
      const q = clamp(S.t / S.T, 0, 1),
        w = 0.5 * G * S.hang;
      const y0 = r.jumpY;
      r.jumpY = ground() + S.from * (1 - q) ** 2 * (1 + 2 * q) + w * S.T * (q ** 3 - q ** 2);
      for (const L of r.legs)
        if (L.swing) hang(L, dt, 0.3);
        else {
          stand(L, dt, q);
          if (q > 0.5 && short(L, dt, r.jumpY - y0)) r.liftOff(L), (L.ry = null);
        }
      r.v += clamp(want - r.v, -9 * dt, 16 * dt);
      if (q >= 1) {
        span();
        takeOff();
      }
    } else if (S.phase === 'air') {
      const h0 = r.jumpY - ground();
      S.vy -= G * dt;
      r.jumpY += S.vy * dt;
      const h = r.jumpY - ground(),
        // time still to fly
        rest = (S.vy + Math.sqrt(Math.max(0, S.vy * S.vy + 2 * G * Math.max(0, h + S.low)))) / G,
        u = clamp(S.t / (S.t + rest), 0, 1);
      for (const L of r.legs) {
        if (!L.swing) {
          stand(L, dt, 1);
          if (S.t > 0.03 || short(L, dt, S.vy * dt)) r.liftOff(L), (L.ry = null);
        } else hang(L, dt, u);
      }
      if (S.vy < 0 && h <= -S.low && h0 > h) {
        if (S.left <= 0 || S.end) return leave();
        plant();
      }
    } else {
      const q = clamp(S.t / S.Ts, 0, 1),
        a = S.fall * S.Ts,
        b = S.up * S.Ts,
        q2 = q * q,
        q3 = q2 * q;
      const y0 = r.jumpY;
      r.jumpY = ground() + (2 * q3 - 3 * q2 + 1) * S.from + (q3 - 2 * q2 + q) * a + (3 * q2 - 2 * q3) * -S.low * 0.7 + (q3 - q2) * b;
      // here it can turn: the whole body swings round over its feet
      if (S.dir != null) {
        const w = clamp(wrap(S.dir - r.yaw), -3.2 * dt, 3.2 * dt);
        if (Math.abs(S.turned + w) < 0.4) {
          S.turned += w;
          r.yaw = wrap(r.yaw + w);
        }
      }
      r.v += clamp(want - r.v, -12 * dt, 14 * dt);
      for (const L of r.legs)
        if (L.swing) hang(L, dt, 0.1);
        else {
          stand(L, dt, q);
          if (q > 0.5 && short(L, dt, r.jumpY - y0)) r.liftOff(L), (L.ry = null);
        }
      if (q >= 1) {
        span();
        takeOff();
      }
    }
  };
  return {
    get on() {
      return !!S;
    },
    // n bounds at speed v (in the animal's own scale), each of them `hang` seconds in the air
    go(n, v, hangs = 0.54) {
      if (r.dead || (r.mode && r.mode !== 'bugle') || r.graze > 0.6) return false;
      S = r.stot = { phase: 'push', t: 0, T: r.v > 3 ? 0.14 : 0.2, left: n, v, hang: hangs, from: 0, dir: null, vy: 0, Ts: 0.1, reach: 0.3, low: 0.05 };
      r.mode = 'jump';
      r.jumpRun = true;
      r.stage = 0;
      r.air = true;
      r.y0 = 0;
      r.jumpY = ground();
      r.moving = true;
      for (const L of r.legs) L.ry = null;
      return true;
    },
    // which way, asked for every tick; the bounds end when speed is 0
    steer(dir, v) {
      if (!S) return;
      S.dir = dir;
      if (v > 0) S.v = v;
      else S.end = true;
    },
    stop() {
      if (S) S.end = true;
    },
    // it has been put somewhere else: as if nothing had been
    drop() {
      S = r.stot = null;
    },
  };
}
