// The other half of the game: cars on the road, wolves in the evening, a bear, deer and bison, and the quiet end of a courtship
const at = (t, f) => S.at.push([t, f]),
  r = (a, b) => a + (b - a) * Math.random(),
  lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)),
  wolf = [1, 2, 3, 4].map(n => ({ kind: 'wolf', n })),
  cow = {},
  calf = {};
S.secs = 132;
S.parts = [
  ['pickup passes, 14 m/s', 0, 13],
  ['truck brakes, stops, goes', 13, 33],
  ['two cars meet', 33, 45],
  ['wolves howl, far', 45, 63],
  ['wolves attack', 63, 75],
  ['bear', 75, 84],
  ['deer, bison, small ones', 84, 98],
  ['courtship, tender', 98, 122],
  ['newborn', 122, 132],
];
// a car on a straight road that passes d metres from the listener at second t0
const pass = (id, kind, a, b, t0, v, d, side = 1) => {
  for (let t = a; t < b; t += 1 / 60) {
    const x = (t - t0) * v;
    at(t, s => s.car(id, { kind, speed: v, dist: Math.hypot(x, d), pan: (side * x) / Math.hypot(x, d + 3) }));
  }
};
pass('a', 'old pickup', 0.5, 12.5, 6, 14, 7);
at(4.6, s => s.horn(0.5, -0.8, 'pickup'));
// the truck: comes, sees the elk, stops nine metres away, a door, then on
{
  let x = -95,
    v = 15;
  for (let t = 13.2; t < 32.5; t += 1 / 60) {
    const stop = -9 - x;
    if (t < 26) v = Math.max(0, stop < 22 ? Math.min(v, Math.sqrt(Math.max(0, 2 * 5.2 * stop))) - (stop < 0.3 ? 1 : 0) : v);
    else v = Math.min(9, v + 1.3 / 60);
    x += v / 60;
    const q = { kind: 'truck', speed: v, dist: Math.hypot(x, 5), pan: x / Math.hypot(x, 8), door: t > 22.5 && t < 23 };
    at(t, s => s.car('b', q));
  }
}
at(19.4, s => s.horn(1, -0.4, 'truck'));
pass('c', 'suv', 33.3, 44.5, 38, 17, 8);
pass('d', 'small car', 33.8, 44.5, 39.5, 12, 11, -1);
at(46, s => s.mood('calm'));
at(46.5, s => s.howl(-0.6, 0.6));
at(56, s => s.howl(0.5, 0.75, wolf[0]));
at(57.2, s => s.howl(0.6, 0.7, wolf[1]));
at(58.1, s => s.howl(0.3, 0.7, wolf[2]));
at(60, s => s.wolfBark(0.5, 0.4, wolf[1]));
for (let t = 63.3, i = 0; t < 74; t += r(0.35, 0.9), i++)
  at(
    t,
    [
      s => s.growl(-0.4, 0.8, wolf[0]),
      s => s.jaws(0.3, 0.8, wolf[1]),
      s => s.snarl(0.4, 0.9, wolf[2]),
      s => (s.bite(0, 1, wolf[1]), s.grunt(0, 1, 1)),
      s => (s.thump(0.8, 0.3, 0.9), s.yelp(0.3, 0.8, wolf[1])),
      s => s.bark(-0.3, 0.8, wolf[3]),
    ][i % 6],
  );
for (let t = 63; t < 74; t += 0.13) at(t + r(0, 0.03), s => s.step(r(0.4, 1), 0, 0, 1, 'turf'));
at(75.5, s => s.huff(0.3, 0.7, 'b'));
at(77, s => s.jawPop(0.3, 0.8, 'b'));
at(78.6, s => s.huff(0.25, 0.9, 'b'));
at(79.6, s => s.bearRoar(0.2, 1, 'b'));
at(80.2, s => s.snort(0, 1));
at(82, s => (s.bearRoar(0.1, 0.9, 'b'), s.mood('calm')));
at(84.5, s => s.deerStamp(0.6, 0.6));
at(85.2, s => s.deerStamp(0.6, 0.6));
at(85.9, s => s.deerSnort(0.6, 0.7, 'd'));
at(87.4, s => s.grouse(-0.5, 0.9));
at(90, s => s.bisonGrunt(0.4, 0.8, 1));
at(91.2, s => s.bisonGrunt(0.5, 0.6, 2));
at(92.3, s => s.bisonBlow(0.4, 0.8, 1));
at(94, s => s.squirrel(-0.7, 0.8, 3));
at(95.6, s => s.squirrel(-0.7, 0.7, 3));
at(96.6, s => s.foxBark(0.8, 0.4, 3));
at(98.2, s => s.mood('tender', 0.6));
for (const [t, f] of [
  [100, s => s.murmur(0.15, 1)],
  [102.2, s => s.softMew(-0.1, 1, cow)],
  [104, s => s.lick(0, 1)],
  [104.9, s => s.lick(0, 1)],
  [105.7, s => s.lick(0, 0.9)],
  [107.4, s => s.murmur(0.15, 0.9)],
  [109.5, s => s.softMew(-0.1, 1, cow)],
  [112, s => s.lick(0, 1)],
  [113, s => s.lick(0, 1)],
  [115, s => s.murmur(0.1, 1)],
  [122.6, s => s.firstBleat(0.2, 1, calf)],
  [125.4, s => s.softMew(-0.1, 1, cow)],
  [126.4, s => s.lick(0, 1)],
  [128, s => s.newborn(0.2, 1, calf)],
  [129.4, s => s.softMew(-0.1, 0.9, cow)],
])
  at(t, f);
S.state = t => ({
  gust: 0.35 + 0.3 * Math.sin(t * 0.31),
  v: t > 63 && t < 74 ? 5 : 0,
  pant: t > 63 && t < 90 ? lerp(0.8, 0.1, (t - 74) / 14) : 0.04,
  breath: Math.sin(t * (t > 63 && t < 80 ? 6 : 1.5)),
  creek: 0,
  night: t > 46 && t < 75 ? 0.9 : 0,
});
