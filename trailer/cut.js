// The order of the shots, their length in seconds, and what is written over them. One beat of the music is 0.75 s, and every cut is on a beat.
export const BEAT = 0.75;
const list = [
  ['dawn', 4.5], ['bugle', 4.5],
  ['walk', 1.5], ['run', 1.5], ['jump', 1.5], ['drink', 1.5], ['rest', 1.5],
  ['car', 3],
  ['stare', 1.5], ['clash', 2.25], ['lock', 2.25], ['win', 1.5],
  ['court', 6],
  ['wolves', 2.25], ['bear', 3],
  ['snow', 3.75], ['june', 4.5],
  ['end', 7.5],
];
let at = 0;
export const CUT = list.map(([name, secs]) => { const c = { name, at, secs }; at += secs; return c; });
export const LONG = at;
export const start = Object.fromEntries(CUT.map(c => [c.name, c.at]));
const s = start;
// from, to, words, kind
export const WORDS = [
  [1.1, 4.2, 'This is not a hunting game', 'line'],
  [5.6, 8.7, 'You are the elk', 'line'],
  [s.walk, s.run, 'Walk', 'word'], [s.run, s.jump, 'Run', 'word'], [s.jump, s.drink, 'Jump', 'word'], [s.drink, s.rest, 'Drink', 'word'], [s.rest, s.car, 'Rest', 'word'],
  [s.car + 0.2, s.stare - 0.15, 'Mind the road', 'line'],
  [s.clash + 0.25, s.win + 1.2, 'Fight for your herd', 'line'],
  [s.court + 1.2, s.wolves - 0.7, 'Win her over', 'line'],
  [s.wolves + 0.35, s.snow - 0.25, 'Stay alive', 'line'],
  [s.snow + 0.4, s.june - 0.25, 'Make it through the winter', 'line'],
  [s.june + 0.6, s.end - 0.4, 'Meet your calf in June', 'line'],
  [s.end + 0.5, LONG, 'Rut season', 'title'],
  [s.end + 2.1, LONG, 'Play it free in your browser', 'sub'],
  [s.end + 2.7, LONG, 'elk.lamhoangtung.io.vn', 'link'],
];
// black at the beginning, at the end, and for a breath before the quiet part: [from, to, dark at from, dark at to]
export const DARK = [[0, 0.9, 1, 0], [s.court - 0.35, s.court, 0, 1], [s.court, s.court + 0.7, 1, 0], [LONG - 1.1, LONG - 0.1, 0, 1], [LONG - 0.1, LONG, 1, 1]];
// sounds the shots do not make by themselves: [when, name of the game's sound, arguments]
export const EXTRA = [
  [s.car + 0.9, 'horn', [0.8, -0.2, 'pickup']],
  [s.stare + 0.05, 'heart', [0.8]], [s.stare + 0.55, 'heart', [0.9]], [s.stare + 1.05, 'heart', [1]],
  [s.win + 0.5, 'snort', [0, 0.9]],
  [s.wolves - 0.9, 'howl', [-0.5, 1.05, 'w1', 2]],
  [s.bear + 0.35, 'bearRoar', [0, 1, 'b1']],
  [s.june + 1.1, 'newborn', [0.1, 1, 'k1']], [s.june + 2.5, 'softMew', [-0.1, 1.2, 'm1']],
  [s.end + 5.6, 'answer', [0.5, 0.62, 0, 3]],
];
// how much louder or softer the sounds of the game are than in the game itself: [when, decibels], in between it glides
const G = { dawn: 8, bugle: 0, walk: 11, run: 9, jump: 8, drink: 10, rest: 9, car: 5, stare: 4, clash: 6, lock: 6, win: 6, court: 7, wolves: 1, bear: 1, snow: 8, june: 4, end: 0 };
export const LEVEL = CUT.flatMap(({ name, at, secs }) => [[at + 0.05, G[name]], [at + secs - 0.05, G[name]]]).filter(([t]) => !(t > s.wolves - 1.3 && t < s.wolves));
LEVEL.push([s.wolves - 1.3, G.court], [s.wolves - 0.95, G.wolves]); LEVEL.sort((a, b) => a[0] - b[0]);
// a shot of which only a part is shown: width, height, left, top. In June another elk walks past the camera at the end
export const CROP = { june: [1744, 981, 0, 99] };
