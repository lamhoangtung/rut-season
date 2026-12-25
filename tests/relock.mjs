// Leaving a fight by the menu: antlers locked, chapter started again, and he must be free to run.   LANE=game node --no-warnings --import ./sim-hook.mjs relock.mjs
import { boot, seed } from './sim.mjs';
seed(5);
const G = await boot({ store: {} }),
  r = G.me.rig,
  run = t => {
    for (let i = 0; i < t * 30; i++) G.tick(1 / 30);
  };
let bad = 0;
for (const [when, ch] of [
  ['lock', 'voice/high'],
  ['attack', 'voice/high'],
  ['dead', 'voice/high'],
  ['lie', 'voice/high'],
  ['lock', 'free'],
]) {
  G.input.bot = null;
  G.story.go('young', 'win');
  run(1.4);
  const y = G.bulls.find(h => h.role === 'young'),
    a = r.yaw;
  y.e.rig.place((r.pos.x + Math.sin(a) * 4) / y.s, (r.pos.z + Math.cos(a) * 4) / y.s, a + Math.PI);
  y.mode = 'fight';
  y.anger = 1;
  if (when === 'lock')
    for (let i = 0; i < 400 && !G.rival.lock; i++) {
      if (i % 20 === 0) G.act('attack');
      G.tick(1 / 30);
    }
  if (when === 'attack') {
    G.act('attack');
    run(0.1);
  }
  if (when === 'dead') {
    G.rival.harm(G.pl, 500, new r.pos.constructor(0, 0, 1), 0.8, true, y);
    run(1);
  }
  if (when === 'lie') {
    G.story.go('voice', 'high');
    run(1);
    G.needs.begin('lie');
    run(4);
  }
  const was = `${!!G.rival.lock} ${r.mode}`,
    [c, s] = ch.split('/');
  G.story.go(c, s);
  run(1.5);
  G.view.skip();
  const x = r.pos.x,
    z = r.pos.z;
  G.input.bot = { dir: Math.atan2(-x, -z), speed: 6 };
  run(2.5);
  const d = Math.hypot(r.pos.x - x, r.pos.z - z),
    ok = d > (when === 'lie' ? 4 : 6) && !G.rival.lock && !G.pl.locked;
  if (!ok) bad++;
  console.log(
    ok ? 'ok ' : 'NO ',
    when.padEnd(7),
    '->',
    ch.padEnd(11),
    'was',
    was,
    '| ran',
    d.toFixed(1),
    'm, mode',
    r.mode,
    'locked',
    !!G.pl.locked,
    'knot',
    !!G.pl.knot,
  );
}
process.exit(bad ? 1 : 0);
