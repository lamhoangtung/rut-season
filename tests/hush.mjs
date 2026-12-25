// The road is empty and the hunters are quiet when they should be.   LANE=game node --no-warnings --import ./sim-hook.mjs hush.mjs
import { boot, seed } from './sim.mjs';
seed(2);
const G = await boot({ store: {} }),
  now = {};
G.traffic ??= { cars: [], update() {} };
G.wild ??= { all: [], update() {} };
G.traffic.hold = on => (now.hold = on);
G.wild.calm = on => (now.calm = on);
const run = t => {
  for (let i = 0; i < t * 30; i++) G.tick(1 / 30);
};
let bad = 0;
// where, seconds to wait, the road held, the hunters calm
for (const [at, t, hold, calm] of [
  ['frost', 2.5, true, true],
  ['frost/drink', 2.5, true, true],
  ['harem/hold', 2.5, false, true],
  ['king/one', 2.5, false, true],
  ['king', 2.5, true, true],
  ['first/court', 2.5, true, true],
  ['june/along', 2.5, true, true],
  ['snow/stand', 12, false, true] /* the chapter waits up to nine seconds for the wolves and the bear */,
  ['free', 9, false, false],
]) {
  G.story.go(...at.split('/'));
  run(t);
  const ok = now.hold === hold && now.calm === calm;
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'NO ', at, G.story.id + '/' + G.story.step, JSON.stringify(now));
}
// nothing but the fight is offered while a rival is at him, and other things come back afterwards
G.offer(() => ({ verb: 'Follow her', rank: 99, run() {} }));
G.story.go('king', 'one');
let fought = 0,
  shown = 0;
for (let i = 0; i < 30 * 25; i++) {
  G.tick(1 / 30);
  if (!G.fighting && !G.rival.lock) continue;
  fought++;
  if (G.offers()) shown++;
}
G.story.go('voice');
run(6);
const back = G.offers()?.verb === 'Follow her';
// in free roam the hunters leave two fighting bulls alone, and come back when it is settled
G.story.go('free');
run(9);
const rival = G.bulls.find(h => !h.away) || G.bulls[0];
if (!G.all.includes(rival)) G.all.push(rival);
rival.e.group.visible = true;
Object.assign(rival, { away: false, dead: false, gone: 0, hp: rival.max, stam: 1, sore: 0 });
rival.e.rig.place((G.me.rig.pos.x + 6) / rival.s, G.me.rig.pos.z / rival.s, -1.57);
G.rival.challenge(rival);
run(1.5);
const kept = G.fighting && now.calm;
if (!kept) bad++;
console.log(kept ? 'ok ' : 'NO ', `free roam: fighting ${G.fighting}, hunters calm ${now.calm}`);
if (!fought || shown || !back) bad++;
console.log(fought && !shown && back ? 'ok ' : 'NO ', `offers: ${shown} of ${fought} frames of a fight, back afterwards: ${back}`);
process.exit(bad ? 1 : 0);
