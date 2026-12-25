// node --no-warnings --import ./three-hook.mjs motion.mjs   objective motion checks: hoof slip, ground penetration, joint smoothness, limb reach.
import { ElkRig, META, seed } from './rig.mjs'; import { Vector3 as V3 } from 'three';
const hill = (x, z) => .5 * Math.sin(x * .13) * Math.cos(z * .11) + .12 * Math.sin(x * .5 + z * .4), flat = () => 0, FPS = 120, dt = 1 / FPS, deg = 180 / Math.PI;
export function run(name, ground, secs, input, act = {}) {
  seed(5); const e = new ElkRig(META, { ground }); const st = { slip: 0, slipAt: 0, pen: 0, over: 0, overAt: '', acc: 0, accAt: '', knee: 9, reach: 0, ankle: 0, ankAt: '', stretch: 0, bodyJ: 0 }; let prev = null, plant = new Map(), pv = null; const N = Math.round(secs * FPS);
  for (let i = 0; i < N; i++) {
    const t = i * dt; for (const k in act) if (Math.abs(t - k) < dt / 2) act[k](e); e.update(dt, input(t, e)); e.events.length = 0;
    for (const L of e.legs) {
      const toe = L.toe.clone().sub(e.rest[L.j[4]]).applyQuaternion(e.Q[L.j[4]]).add(e.P[L.j[4]]), g = ground(toe.x, toe.z);
      if (t > .3) st.pen = Math.max(st.pen, g - toe.y);
      const id = L; if (!L.swing && !e.air) { const a = plant.get(id); if (a) { const d = Math.hypot(toe.x - a.x, toe.z - a.z); if (d > st.slip) { st.slip = d; st.slipAt = t; } } else plant.set(id, toe.clone()); if (L.over > st.over) { st.over = L.over; st.overAt = t.toFixed(2) + (L.front ? 'F' : 'H'); } } else plant.delete(id);
    }
    const lq = e.local.map(q => q.clone()); if (prev) { const vel = lq.map((q, k) => 2 * Math.acos(Math.min(1, Math.abs(q.dot(prev[k])))) * FPS); if (pv && t > .3) vel.forEach((v, k) => { const a = Math.abs(v - pv[k]) * FPS; if (!/ear|lid|tail|hoof|pas/.test(e.names[k]) && a > st.acc) { st.acc = a; st.accAt = e.names[k] + '@' + t.toFixed(2); } if (/pas|hoof/.test(e.names[k]) && a > st.ankle) { st.ankle = a; st.ankAt = e.names[k] + '@' + t.toFixed(2); } }); pv = vel; } prev = lq;
    if (e.local.some(q => Number.isNaN(q.x)) || e.P.some(q => Number.isNaN(q.x))) { console.log(name, 'NaN at', t); process.exit(1); }
  }
  console.log(name.padEnd(16), `slip ${(st.slip * 100).toFixed(1)}cm@${st.slipAt.toFixed(2)}`, `pen ${(st.pen * 100).toFixed(1)}cm`, `overreach ${(st.over * 100).toFixed(1)}cm@${st.overAt}`, `limbAcc ${st.acc.toFixed(0)}rad/s2 ${st.accAt}`, `footAcc ${st.ankle.toFixed(0)} ${st.ankAt}`, `v=${e.v.toFixed(1)}`); return st;
}
const only = process.argv[2], all = run;
if (process.argv[1].endsWith('motion.mjs')) { const run = (n, ...a) => (only && !n.includes(only) ? 0 : all(n, ...a));
  const go = v => () => ({ dir: 0, speed: v });
  run('idle', flat, 4, () => ({ dir: null, speed: 0 })); run('walk', flat, 8, go(1.7)); run('trot', flat, 8, go(4.6)); run('gallop', flat, 9, go(10.5)); run('walk hills', hill, 10, go(1.7)); run('gallop hills', hill, 10, go(10.5));
  run('turn in place', flat, 5, () => ({ dir: 2.6, speed: 0 })); run('circle walk', flat, 9, t => ({ dir: t * .8, speed: 1.7 })); run('weave gallop', flat, 9, t => ({ dir: Math.sin(t * .9) * 1.2, speed: 10 })); run('start/stop', flat, 12, t => ({ dir: 0, speed: t % 4 < 2 ? 9 : 0 }));
  run('attack', flat, 3, () => ({ dir: 0, speed: 0 }), { .5: e => e.attack(1) }); run('charge', flat, 5, t => ({ dir: 0, speed: t < 3 ? 9 : 0 }), { 2: e => e.attack(1) }); run('standcharge', flat, 5, () => ({ dir: 0, speed: 0 }), { 1: e => { e.attack(1); e.charge = e.aim = true; } }); run('bugle', flat, 6, go(0), { .5: e => e.bugle() });
  run('jump stand', flat, 4, go(0), { 1: e => e.jump() }); run('jump gallop', flat, 6, go(10), { 3: e => e.jump(), 4.55: e => e.jump() });
}
