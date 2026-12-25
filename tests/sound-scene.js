// Two minutes of play as the game would call it. S.at: [second, what], S.state(t): what the frame loop passes on, S.parts: names for the table
const at = (t, f) => S.at.push([t, f]),
  r = (a, b) => a + (b - a) * Math.random(),
  lerp = (a, b, t) => a + (b - a) * Math.min(1, Math.max(0, t)),
  cow = {},
  calf = {},
  old = { s: 1.08 };
S.secs = 128;
S.parts = [
  ['walking', 0, 18],
  ['grazing among cows', 18, 36],
  ['to the creek, drinking', 36, 54],
  ['bugle and answer', 54, 68],
  ['trot, gallop', 68, 80],
  ['fight', 80, 108],
  ['he goes down, victory', 108, 116],
  ['after, rain begins', 116, 128],
];
const pace = (a, b, gap, f, o) => {
  for (let t = a, i = 0; t < b; t += gap * r(0.92, 1.08), i++) at(t, s => s.step(f * r(0.85, 1.12), o === 'road', (i % 2 ? 1 : -1) * 0.06, 1, o));
};
pace(0.5, 12, 0.34, 0.36, 'turf');
pace(12, 15, 0.34, 0.36, 'gravel');
pace(15, 18, 0.34, 0.36, 'road');
pace(18.4, 20, 0.4, 0.3, 'turf');
for (let t = 1; t < 50; t += 0.9) at(t + r(0, 0.5), s => s.step(0.3, 0, 0.5, 0.2));
for (let t = 20.5, i = 0; t < 34; t += r(0.7, 0.95), i++) at(t, i % 5 < 2 ? s => s.tear(r(0.4, 0.9), 0, 0.8) : s => s.chew(0, 0.8));
at(27, s => s.swallow(0, 0.7));
at(34.5, s => s.swallow(0, 0.7));
for (let t = 19; t < 36; t += 1.05) at(t, s => s.chew(-0.5, 0.25));
at(22, s => s.mew(-0.6, 0.3, cow));
at(25.3, s => s.calf(0.5, 0.35, calf));
at(26.4, s => s.mew(-0.55, 0.35, cow));
at(31, s => s.bleat(0.7, 0.3, calf));
at(33, s => s.plop(0, 0.8));
pace(36, 43, 0.36, 0.36, 'turf');
pace(43, 45.5, 0.42, 0.36, 'water');
for (let t = 43; t < 45.5; t += 0.5) at(t, s => s.wade(0.4, 0, 1));
for (let t = 46.2; t < 52; t += 0.85) at(t, s => s.sip(0, 0.9));
for (let t = 47.6; t < 52; t += 1.7) at(t, s => s.swallow(0, 0.7));
at(52.8, s => s.shakeOff(0, 1));
at(55, s => s.bugle(0, { k: 1 }));
at(61, s => s.answer(0.7, 0.8, 0, old));
at(65, s => s.glunk(0, 1));
at(66, s => s.hiss(0, 1));
pace(68, 73, 0.19, 0.56, 'turf');
pace(73, 80, 0.115, 0.92, 'turf');
pace(74, 80, 0.12, 0.6, 'turf');
at(79.4, s => s.roar(1, 0.1, 1));
for (let t = 80, i = 0; t < 107; t += r(0.35, 1.1), i++) {
  const k = r(0.4, 1);
  at(
    t,
    [
      s => (s.clack(k, r(-0.2, 0.2)), s.thump(k * 0.6, 0.15, 0.9)),
      s => (s.thump(k, 0.1, 1), s.grunt(0.1, 1, 1)),
      s => s.scrape(k, 0.05, 1),
      s => s.clack(k * 0.5, 0),
      s => (s.gore(k, 0, 1), s.groan(0, 0.8)),
      s => (s.skull(1, 0), s.clack(1, 0)),
      s => s.grunt(0, 0.8),
    ][i % 7],
  );
}
pace(80, 107, 0.17, 0.75, 'turf');
pace(80, 107, 0.19, 0.7, 'turf');
at(92, s => s.crack());
for (let t = 96; t < 104; t += 0.62) at(t, s => s.heart(0.7));
at(98, s => s.bugle(0, { tired: 1, k: 0.5 }));
at(108, s => (s.thump(1, 0.2, 1), s.grunt(0.2, 1)));
at(108.4, s => s.body(0.2, 0.9));
at(109.4, s => s.mood('victory'));
at(111, s => s.chime('done'));
at(113, s => s.bugle(0, { long: 1.4 }));
at(119, s => s.shakeOff(0, 1));
at(122, s => s.splash(0.9, 0.2, 0.8));
at(124, s => s.lie(0, 1));
S.state = t => {
  const v = t < 18 ? 1.4 : t < 36 ? 0.1 : t < 45 ? 1.2 : t < 68 ? 0 : t < 73 ? 4 : t < 80 ? 10 : t < 108 ? 2 : 0,
    pant = t < 73 ? 0.05 : t < 80 ? lerp(0.1, 0.9, (t - 73) / 7) : lerp(0.9, 0.2, (t - 100) / 25);
  return {
    gust: 0.5 + 0.5 * Math.sin(t * 0.31) * Math.sin(t * 0.13 + 1),
    v,
    pant,
    breath: Math.sin(t * (1.5 + 5.5 * pant)),
    creek: t < 36 ? 0 : t < 45 ? lerp(0.1, 1, (t - 36) / 9) : lerp(1, 0.1, (t - 68) / 6),
    creekPan: 0.4,
    rain: lerp(0, 0.8, (t - 118) / 6),
    stam: t < 80 ? 1 : lerp(0.9, 0.15, (t - 80) / 26),
    hp: t < 84 ? 100 : 45,
    fight: t > 80 && t < 108 ? 0.5 + 0.5 * Math.sin((t - 80) / 9) : 0,
  };
};
