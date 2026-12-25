// node --no-warnings --import ./fight-hook.mjs moves.mjs <group> <out.png>: one row per movement of a lone elk, seen from the side and from above
// groups: blows, cow, hops, hits, falls
import { rig, seed, flat, hills, mesh } from './rig.mjs'; import { Sheet, elk } from './draw.mjs';
const [, , group = 'blows', out = 'moves.png'] = process.argv;
const at = (r, k) => r.attack(k);
const rows = {
  blows: ['jab', 'hook', 'gore', 'barge', 'feint'].map(k => [k, r => at(r, { kind: k, side: 1 }), k === 'gore' ? 1.3 : 1.05]).concat([['charge', r => { at(r, { kind: 'charge' }); r.aim = true; r.tti = 1; }, 2.4]]),
  cow: ['strike', 'kick'].map(k => [k, r => at(r, { kind: k, side: 1 }), k === 'strike' ? 1.4 : 0.95]),
  hops: [['side', r => r.dodge({ side: 1 }), 0.75], ['back', r => r.dodge({ back: true }), 0.75], ['brace', r => (r.bracing = true), 0.9], ['paw', r => (r.tell = { kind: 'charge', side: 1, time: 0 }), 1.1], ['hook tell', r => (r.tell = { kind: 'hook', side: 1, time: 0 }), 0.6], ['strut', r => (r.strutting = 1), 1.5], ['winded', r => (r.winded = 1), 1.2]],
  hits: ['flinch', 'stagger', 'spun', 'knees', 'bowled'].map(k => [k, r => r.fight.knock(0.95, -0.3, k === 'flinch' ? 0.3 : 0.9, true, 'shoulder', k), { flinch: 0.5, stagger: 1.1, spun: 1.1, knees: 1.5, bowled: 2.5 }[k]]),
  falls: [['fore', r => r.fight.die(0.9, 0.3, 'neck'), 2.2], ['sit', r => r.fight.die(0.9, 0.3, 'rump'), 2.4], ['run', r => { r.v = 4; r.fight.die(0.9, 0.3, 'flank'); }, 2.6]],
}[group];
const N = 8, S = new Sheet(N, 300, 230), cow = group === 'cow';
for (const [n, f, T] of rows) {
  for (const view of ['side', 'top']) {
    seed(5); const r = rig({ ground: flat, cow }); for (let i = 0; i < 40; i++) r.update(1 / 60, { dir: null, speed: 0 });
    f(r); let k = 0; const steps = Math.round(T * 60);
    for (let i = 0; i <= steps; i++) {
      if (i >= Math.round((k * steps) / (N - 1))) { k++; const p = r.P[r.ix.chest]; S.shot([elk(r, { antlers: !cow })], view === 'side' ? { at: [p.x, 1, p.z], dist: 5.2, yaw: Math.PI / 2 + 0.25, up: 0.12, label: `${n} ${(i / 60).toFixed(2)}` } : { at: [p.x, 0.8, p.z], dist: 1.6, yaw: Math.PI / 2, up: 5.2, label: 'above' }); }
      if (r.tell) r.tell.time += 1 / 60; if (r.tti != null) r.tti -= 1 / 60;
      r.update(1 / 60, { dir: n === 'charge' ? 0 : null, speed: 0 }); r.events.length = 0;
    }
  }
}
S.save(out);
