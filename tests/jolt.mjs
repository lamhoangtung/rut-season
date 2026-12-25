// Jolts at real picture rates: how far the trunk moves in one frame beyond what the frame before promised, and the fastest leg joint, for jumps and attacks started
// at any speed and moment. LANE=... node --no-warnings --import ./three-hook.mjs jolt.mjs [jump|attack|shove] [hz]
import { rig, seed, hills } from './rig.mjs';
const [, , only, HZ = 60] = process.argv, hz = +HZ;
for (const act of ['jump', 'attack']) {
  if (only && only !== act) continue;
  for (const v of [0, 1.7, 4.6, 7, 10.8])
    for (const g of [null, hills]) {
      const top = [];
      for (let k = 0; k < 14; k++) {
        seed(k * 31 + 7);
        const r = rig(g ? { ground: g } : {}), at = 2 + k * 0.047;
        let done = false, py = null, pv = 0, best = [0, ''], ang = [0, ''];
        const pq = r.Q.map(q => q.clone()), pl = r.par, rel = (i, A) => (pl[i] < 0 ? A[i].clone() : A[pl[i]].clone().invert().multiply(A[i]));
        for (let i = 0; i < hz * 5; i++) {
          const t = i / hz;
          if (!done && t >= at) (done = true), r[act]();
          r.update(1 / hz, { dir: 0, speed: v });
          const ev = r.events.splice(0).map(e => e.type).join();
          const y = r.P[r.ix.hips].y, c = r.P[r.ix.chest].y;
          if (t > at) {
            if (py) for (const [n, a, b, w] of [['hips', y, py[0], pv[0]], ['chest', c, py[1], pv[1]]]) { const d = Math.abs(a - b - w) * 100; if (d > best[0]) best = [d, `${n} ${(t - at).toFixed(2)}s ${r.air ? 'air' : r.mode || '-'} moved ${((a - b) * 100).toFixed(1)} after ${(w * 100).toFixed(1)} ${ev}`]; }
            for (let b = 1; b < 40; b++) { if (/lid|ear|tail|jaw|lip|tong/.test(r.names[b])) continue; const an = rel(b, r.Q).angleTo(rel(b, pq)) * hz; if (an > ang[0]) ang = [an, `${r.names[b]} ${(t - at).toFixed(2)}s ${r.mode || '-'}`]; }
          }
          pv = py ? [y - py[0], c - py[1]] : [0, 0];
          py = [y, c];
          r.Q.forEach((q, b) => pq[b].copy(q));
        }
        top.push([k, best, ang]);
      }
      const a = top.reduce((x, y) => (y[1][0] > x[1][0] ? y : x)), b = top.reduce((x, y) => (y[2][0] > x[2][0] ? y : x));
      console.log(act.padEnd(6), String(v).padEnd(4), g ? 'hills' : 'flat ', `trunk ${a[1][0].toFixed(1)} cm (k${a[0]} ${a[1][1]})`.padEnd(74), `joint ${b[2][0].toFixed(0)} rad/s (k${b[0]} ${b[2][1]})`);
    }
}
