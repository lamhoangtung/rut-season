// node --no-warnings --import ./fight-hook.mjs falls.mjs: does any skin or tine go into the ground in a blow, a hop, a stagger or a fall?
// Prints the deepest point of each in cm, flat and on hills. W=die picks one group
import { rig, run, Skin, seed, hills, flat } from './rig.mjs';
const S = new Skin('body', 3), A = new Skin('antlers', 3), C = new Skin('body', 3);
void C;
const slope = (x, z) => 0.24 * x + 0.1 * z;
const low = (r, K) => { const o = K.world(r); let d = 9, at = ''; for (let i = 0; i < K.n; i++) { const h = o[i * 3 + 1] - r.ground(o[i * 3], o[i * 3 + 2]); if (h < d) { d = h; at = K.bone[i]; } } return [d, at]; };
const at = (T, f) => { let done = false; return (t, r) => { if (!done && t >= T) { done = true; f(r); } return { dir: 0, speed: 0 }; }; };
const G = {
  blow: Object.fromEntries(['jab', 'hook', 'gore', 'barge', 'strike', 'kick', 'feint'].flatMap(k => [[k, [2.4, () => at(0.5, r => r.attack({ kind: k, side: 1 }))]]])),
  hop: { left: [1.6, () => at(0.5, r => r.dodge({ side: 1 }))], back: [1.6, () => at(0.5, r => r.dodge({ back: true }))], brace: [2, () => at(0.5, r => (r.bracing = true))] },
  hurt: Object.fromEntries(['flinch', 'stagger', 'spun', 'knees', 'bowled'].map(k => [k, [3.4, () => at(0.5, r => r.fight.knock(0.9, -0.4, k === 'flinch' ? 0.3 : 0.9, true, 'shoulder', k))]])),
  die: { fore: [4.5, () => at(0.5, r => r.fight.die(0.9, 0.3, 'neck'))], sit: [4.5, () => at(0.5, r => r.fight.die(-0.9, 0.3, 'rump'))], run: [4.8, () => at(0.5, r => { r.v = 4; r.fight.die(0.9, 0.3, 'flank'); })], plain: [4.5, () => at(0.5, r => r.fight.die(-0.3, -1))] },
};
for (const [g, set] of Object.entries(G)) if (!process.env.W || process.env.W === g) for (const [n, [T, mk]] of Object.entries(set)) {
  const line = [n.padEnd(8)];
  for (const [w, gr] of [['flat', flat], ['slope', slope], ['hills', hills]]) {
    let b = [9], a = [9];
    for (const sd of [5, 11]) { seed(sd); const r = rig({ ground: gr }); let i = 0; run(r, T, mk(), t => { if (i++ % 3) return; const x = low(r, S), y = low(r, A); if (x[0] < b[0]) b = [...x, (t - 0.5).toFixed(2)]; if (y[0] < a[0]) a = [...y, (t - 0.5).toFixed(2)]; }); }
    line.push(w, ('skin ' + (b[0] * 100).toFixed(1)).padEnd(10), (b[1] + ' t' + b[2]).padEnd(16), ('antler ' + (a[0] * 100).toFixed(1)).padEnd(13), 't' + a[2].padEnd(6));
  }
  console.log(line.join(' '));
}
