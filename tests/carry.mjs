// What goes along from one game to the next: free roam after the season starts from nothing, and a new season too.
//   LANE=game node --no-warnings --import ./sim-hook.mjs carry.mjs
import { boot, seed } from './sim.mjs';
seed(3);
const G = await boot({ store: {} }),
  S = G.story,
  $ = i => document.getElementById(i),
  run = t => {
    for (let i = 0; i < t * 30; i++) G.tick(1 / 30);
  };
let bad = 0;
const is = (what, a, b) => {
  const ok = JSON.stringify(a) === JSON.stringify(b);
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'NO ', what, a, ok ? '' : 'instead of ' + b);
};
S.go('harem', 'hold');
run(3);
S.sire(G.cows.filter(c => !c.calf && !c.dead).slice(0, 3));
Object.assign(S.stats, { won: 4, falls: 1, finds: ['shed'] });
run(1);
is('calves due in the season', [S.stats.sired, $('kin').textContent], [3, '3 calves in June']);
S.go('june', 'still');
run(6);
is(
  'calves in the meadow',
  G.all.some(h => h.calf && !h.away),
  true,
);
G.hud.note('A line from June', 30);
S.go('free');
run(3);
is('a new September', [S.stats.sired, S.stats.won, S.stats.falls, G.court.sired?.length ?? 0], [0, 0, 0, 0]);
is('found things stay found', S.stats.finds, ['shed']);
is('no line from June is left', $('note').textContent === 'A line from June' && $('note').classList.contains('on'), false);
is('no chip', $('kin').classList.contains('off'), true);
is('calves left behind from June', G.every.filter(h => h.k?.fresh).length, 0);
S.go('frost');
run(3);
is('a new season', [S.stats.sired, S.stats.finds.length], [0, 0]);
process.exit(bad ? 1 : 0);
