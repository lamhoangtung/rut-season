// A gamepad, a keyboard and both thumbs in Node: every button does what the board says, menus can be worked without a mouse, presses are kept
// for a moment, a season is remembered.   LANE=game node --no-warnings --import ./sim-hook.mjs pad.mjs
import { boot, seed } from './sim.mjs';
seed(4);
const store = {},
  G = await boot({ store }),
  r = G.me.rig,
  bad = [],
  $ = i => document.getElementById(i),
  run = (t, f) => {
    for (let i = 0; i < t * 60; i++) {
      f?.();
      G.tick(1 / 60);
    }
  },
  ok = (c, t) => {
    console.log(c ? '  ok ' : '  NO ', t);
    if (!c) bad.push(t);
  };
const key = (t, c, o = {}) => win.dispatch(t, { code: c, ...o }),
  press = c => {
    key('keydown', c);
    run(0.05);
    key('keyup', c);
  };
const P = { axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) },
  b = (i, on) => {
    P.buttons[i].pressed = on;
    P.buttons[i].value = on ? 1 : 0;
  },
  tap = i => {
    b(i, true);
    run(0.05);
    b(i, false);
    run(0.05);
  };
// a free place: nothing solid on the first 26 metres in any direction he is sent
const spot = (() => {
  let best = [-14, -30], far = 0;
  for (let x = -30; x <= 30; x += 2) for (let z = -44; z <= 44; z += 2) {
    if (G.world.water.depth(x, z) > 0.01) continue;
    let m = 99;
    for (const s of G.world.solids) m = Math.min(m, Math.hypot(s.x - x, s.z - z) - (s.r || 0));
    if (m > far && Math.abs(x) < 30) (far = m), (best = [x, z]);
  }
  console.log('  free place', best.join(' '), 'nearest solid', far.toFixed(1));
  return best;
})();
const clear = () => {
  G.story.go('voice', 'high');
  run(1.6);
  r.place(spot[0], spot[1], 0.9);
  for (const h of [...G.bulls])
    if (h.role) {
      h.part = null;
      G.herd.put?.(h, false);
    }
  run(0.1);
};
G.season = true;
$('go').click();
ok(G.playing && !G.story.id, 'the button starts the game');
run(0.1);
ok(G.story.id === 'frost', 'a new season begins with ' + G.story.id);
ok(G.view.busy, 'opening film');
press('KeyE');
run(0.1);
ok(!G.view.busy, 'any key skips it');
clear();
key('keydown', 'KeyW');
run(1.6);
ok(r.v > 1.2 && r.v < 2.3, 'W walks, ' + r.v.toFixed(1));
key('keydown', 'ShiftLeft');
run(2.4);
ok(r.v > 7, 'Shift gallops, ' + r.v.toFixed(1));
key('keyup', 'ShiftLeft');
run(0.02);
press('Space');
run(0.12);
ok(r.air || r.mode === 'jump', 'Space jumps');
run(2.5);
key('keydown', 'ShiftLeft');
run(0.1);
key('keyup', 'ShiftLeft');
run(2);
ok(r.v > 3 && r.v < 6, 'a tap on Shift trots, ' + r.v.toFixed(1));
key('keyup', 'KeyW');
run(3);
ok(r.v < 0.3, 'and he stops');
press('KeyF');
run(0.1);
ok(r.mode === 'attack', 'F attacks');
run(0.35);
const was = r.t;
while (r.mode === 'attack' && r.t < 0.9) {
  run(0.01);
}
run(2.4);
press('KeyE');
run(0.1);
ok(r.mode === 'bugle', 'E bugles');
run(6);
press('KeyT');
ok(G.slowT < 1, 'T slows time');
press('KeyT');
ok(G.slowT === 1, 'and back');
press('KeyV');
ok(G.side, 'V side camera');
press('KeyV');
press('KeyM');
ok(G.snd.muted, 'M mutes');
press('KeyM');
press('Escape');
ok(G.paused && G.slowT === 0, 'Escape pauses');
const t0 = G.time;
run(0.5);
ok(G.time === t0, 'nothing moves while paused');
press('Escape');
ok(!G.paused, 'and goes on');
globalThis.pads = [P];
r.place(spot[0], spot[1], 0.9);
run(0.2);
P.axes[1] = -0.5;
run(1.6);
const slow = r.v;
P.axes[1] = -1;
b(7, true);
run(2.5);
ok(
  slow > 0.5 && slow < 2.6 && r.v > 7,
  r.pos.x.toFixed(0) + ' ' + r.pos.z.toFixed(0) + ' ' + r.mode + ' ' + `stick walks ${slow.toFixed(1)}, RT gallops ${r.v.toFixed(1)}`,
);
b(7, false);
P.axes[1] = 0;
run(3);
tap(0);
ok(r.air || r.mode === 'jump', 'A jumps');
run(2);
tap(2);
run(0.05);
ok(r.mode === 'attack', 'X attacks');
run(3);
tap(3);
run(0.05);
ok(r.mode === 'bugle', 'Y bugles');
run(6);
b(6, true);
run(0.2);
ok(G.input.bracing, 'LT braces');
b(6, false);
run(0.2);
G.pl.food = 0.2;
r.place(-13, -26, 0.4);
run(0.6);
console.log('  offer here:', G.offers()?.verb);
tap(1);
run(0.3);
ok(G.needs.act === 'graze', 'B grazes: ' + G.needs.act);
run(1);
P.axes[1] = -0.6;
run(0.6);
ok(!G.needs.act, 'walking off ends it');
P.axes[1] = 0;
run(1);
tap(9);
ok(G.paused, 'Start pauses');
tap(13);
const f = document.activeElement?.id;
tap(1);
run(0.1);
ok(!G.paused, 'B leaves the board (cross moved to ' + f + ')');
globalThis.pads = [];
// circling: walking sideways near a rival keeps him in front
G.story.go('young', 'win');
run(1.5);
const y = G.bulls.find(h => h.role === 'young');
const at = d => {
  y.e.rig.place((r.pos.x + Math.sin(r.yaw) * d) / y.s, (r.pos.z + Math.cos(r.yaw) * d) / y.s, r.yaw + Math.PI);
};
at(5);
run(0.3);
let off = 0;
for (let i = 0; i < 90; i++) {
  const a = Math.atan2(y.e.rig.pos.x * y.s - r.pos.x, y.e.rig.pos.z * y.s - r.pos.z);
  if (!r.mode) {
    G.input.bot = { dir: a + Math.PI / 2, speed: 1.7 };
    off = Math.max(off, i > 45 ? Math.abs(Math.atan2(Math.sin(a - r.yaw), Math.cos(a - r.yaw))) : 0);
  }
  G.tick(1 / 60);
}
ok(off < 0.7, `sideways he keeps his head to the rival, off by ${off.toFixed(2)} at most`);
G.input.bot = null;
ok(!!store['rut-season-1'] && JSON.parse(store['rut-season-1']).ch === 'young', 'the chapter is remembered: ' + store['rut-season-1']?.slice(0, 40));
ok(G.story.save().season.ch === 'young', 'and in the live snapshot');
console.log(bad.length ? 'FAILED ' + bad.length : 'all fine');
process.exit(bad.length ? 1 : 0);
