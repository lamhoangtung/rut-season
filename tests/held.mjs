// The stick is still held when he presses "Lay your neck over hers": the film has to go on. Real input code, no picture.
//   LANE=herd node --no-warnings --import ./sim-hook.mjs held.mjs [seed] [touch|film|all] [first] [last]
// The films take a while on a busy computer: "film 0 1" plays only the first two, so that the rest can run beside it.
// Five players: one lets go after a second, one never lets go, one lets go and pushes again, one presses a button while still pushing,
// one does not push. Before that the same with "Lick her neck": pushing towards her, or on the way he came, must not call it off.
import { boot, seed } from './sim.mjs';
const [, , sd = 5, part = 'all', first = 0, last = 9] = process.argv;
seed(+sd);
const G = await boot({ store: {} }),
  r = G.me.rig,
  B = (G.input.bot = {}),
  X = h => h.e.rig.pos.x * h.s,
  Z = h => h.e.rig.pos.z * h.s;
G.play();
G.story.go?.('free');
let bad = 0;
const go = (secs, stop) => {
  for (let i = 0; i < secs * 60; i++) {
    G.tick(1 / 60);
    if (stop?.()) return i / 60;
  }
  return secs;
};
// no rival may come in between: during a fight nothing else is offered
const alone = () => [...G.bulls].forEach(b => G.herd.put(b, false));
alone();
go(1);
const cow = () => G.cows.filter(c => !c.expecting && !c.dead && !c.away)[0];
for (const [name, away, ahead, want] of [
  ['pushes towards her all the time', 0, false, 1],
  ['keeps pushing the way he came', 0, true, 1],
  ['lets go, then turns away', Math.PI, false, 0],
]) {
  if (part === 'film') break;
  const h = cow(),
    at = () => Math.atan2(X(h) - r.pos.x, Z(h) - r.pos.z);
  G.court.end();
  h.past = null;
  r.place(X(h) - Math.sin(h.e.rig.yaw + 0.5) * 5, Z(h) - Math.cos(h.e.rig.yaw + 0.5) * 5, h.e.rig.yaw);
  G.court.begin(h);
  const s = G.court.suit;
  Object.assign(s, { step: 'ask', t: 9, all: 0, did: ['face', 'eat'], tame: true });
  h.trust = 0.8;
  const from = at();
  B.speed = 1.4;
  B.dir = from;
  go(0.6);
  const verb = G.offers()?.verb;
  G.offers()?.run();
  if (away) (B.dir = null), go(0.5);
  go(16, () => ((B.dir = ahead ? from : at() + away), s.touches > 0 || (s.step !== 'touch' && s.step !== 'shy')));
  B.dir = null;
  const ok = s.touches === want && /Lick/.test(verb);
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name + ':', verb, '- touches', s.touches, 'then', s.step);
  go(0.5);
}
G.court.end();
const cases = [
  ['lets go after a second', t => t < 1, false, [12, 60]],
  ['never lets go', () => true, false, [12, 60]],
  ['pushes again after two seconds', t => t < 1 || t > 2, false, [2, 3.2]],
  ['presses a button while pushing', () => true, 1.5, [1.2, 2]],
  ['does not push at all', () => false, false, [12, 60]],
];
for (const [i, [name, push, press, [lo, hi]]] of cases.entries()) {
  if (part === 'touch' || i < +first || i > +last) continue;
  alone();
  go(2);
  const h = cow();
  h.past = null;
  if (G.view.busy) G.view.skip();
  B.dir = null;
  B.speed = 0;
  r.place(X(h) - Math.sin(h.e.rig.yaw) * 6, Z(h) - Math.cos(h.e.rig.yaw) * 6, h.e.rig.yaw);
  G.court.begin(h);
  h.trust = 1;
  G.court.suit.step = 'stand';
  const at = () => Math.atan2(X(h) - r.pos.x, Z(h) - r.pos.z);
  B.speed = 1.4;
  go(1.2, () => ((B.dir = at()), false));
  if (i === 4) (B.dir = null), go(0.3);
  G.offers()?.run();
  const scene = G.court.scene,
    dir = B.dir;
  let t = 0,
    pressed = false;
  const skipped = go(40, () => {
    t += 1 / 60;
    B.dir = push(t) ? (dir ?? 0) : null;
    if (press && t > press && !pressed) (pressed = true), G.act('use');
    return !G.court.scene;
  });
  const ok = !!scene && skipped >= lo && skipped <= hi && h.expecting;
  if (!ok) bad++;
  console.log(ok ? 'ok ' : 'BAD', name + ':', 'the film lasted', skipped.toFixed(1), 's, won', !!h.expecting);
  B.dir = null;
  go(2);
}
console.log(bad ? 'FAILED ' + bad : 'all fine');
process.exit(bad ? 1 : 0);
