// The music of the trailer, written for its cut and played with the four instruments the game makes for itself: bowed strings, a far horn,
// a plucked string and a skin drum (js/music.js). Notes are counted in semitones from the low D.
// play({ note, drum, hush }, at): note(instrument, semitones, when, loudness, { dur, from, pan, rel }), drum(when, loudness, rate)
export function play({ note, drum, rise }, s, LONG) {
  const B = 0.75, E = B / 2;
  const long = (n, at, g, pan = 0, dur = 6) => note('bow', n, at, g, { pan, dur, rel: 0.8 });
  // a short stroke of the bow: the middle of a long one
  const stroke = (n, at, g, pan = 0, dur = 0.24) => note('bow', n, at, g, { from: 1.5, dur, rel: 0.09, att: 0.012, pan });
  const pluck = (n, at, g, pan = 0) => note('pluck', n, at, g, { pan });
  const horn = (n, at, g, dur = 4.4, pan = 0.1) => note('horn', n, at, g, { dur, rel: 0.7, pan });
  const boom = (at, g = 1) => { drum(at, g, 0.62); drum(at + 0.004, g * 0.8, 1); long(0, at - 0.05, g * 0.35, 0, 2.2); };

  // 1. mist: a low fifth that opens
  long(0, 0.1, 0.42, -0.2); long(7, 1.6, 0.3, 0.25); long(12, 2.9, 0.26, -0.1); long(0, 4.1, 0.45, 0.1); pluck(19, 1.5, 0.22, 0.2); pluck(24, 2.25, 0.2, -0.2); pluck(22, 3.0, 0.18, 0.2);
  // his call stands alone over the low string, then the strings gather
  drum(s.bugle, 0.5, 0.7); long(7, s.bugle + 1.6, 0.3, 0.2); long(14, s.bugle + 2.4, 0.26, -0.2); long(15, s.bugle + 3.0, 0.24, 0.2, 2); rise(s.walk - 1.3, s.walk, 0.5);

  // 2. one word, one picture, one chord
  const chords = [[0, 12, 19, 24, 27], [-4, 8, 20, 24, 27], [3, 15, 19, 22, 27], [-2, 10, 17, 22, 26], [0, 12, 19, 24, 27]];
  chords.forEach(([root, ...c], i) => {
    const at = s.walk + i * 2 * B; boom(at, 0.62 + i * 0.07); long(root + 12, at - 0.35, 0.3, -0.25, 2); long(c[1], at - 0.3, 0.22, 0.25, 2);
    [c[0], c[1], c[2], c[3], c[2], c[1]].slice(0, 4).forEach((n, k) => (pluck(n, at + k * E, k ? 0.34 : 0.44, k % 2 ? 0.25 : -0.25), stroke(n - 12, at + k * E, 0.2, k % 2 ? -0.2 : 0.2)));
  });
  // the tune, slow, over all of it
  [[19, 0], [24, 2], [27, 4], [26, 6], [24, 8]].forEach(([n, b]) => horn(n - 0, s.walk + b * B, 0.3, 2.1));

  // 3. the road: a pulse and a wrong note
  for (let k = 0; k < 8; k++) { stroke(0, s.car + k * E, 0.34 + 0.02 * k, -0.2); if (k % 2) stroke(k > 4 ? 13 : 12, s.car + k * E, 0.2, 0.25); if (k % 4 === 0) drum(s.car + k * E, 0.6, 0.8); }
  long(1, s.car + 0.4, 0.2, 0.3, 2.4); rise(s.stare - 1.2, s.stare, 0.35);

  // 4. nothing but a high string while they look at each other. Then it breaks
  long(24, s.stare - 0.6, 0.16, 0.2, 2.2); long(25, s.stare + 0.1, 0.12, -0.2, 1.5); rise(s.clash - 0.9, s.clash, 0.5);
  const F0 = s.clash, beats = Math.round((s.win - F0) / E), low = [0, 0, -4, -4, -2, -2, 0, 0];
  for (let k = 0; k < beats; k++) {
    const at = F0 + k * E, n = low[Math.floor(k / 2) % 8]; stroke(n + 12, at, k % 2 ? 0.26 : 0.4, -0.2); stroke(n + (k % 4 === 3 ? 15 : 19), at, 0.24, 0.2); if (k % 4 === 0) boom(at, 0.85); else if (k % 2 === 0) drum(at, 0.6, 0.9); else if (k % 8 > 4) drum(at, 0.42, 1.15);
  }
  [[0, 0], [-4, 2], [-2, 4]].forEach(([n, b]) => { horn(n + 12, F0 + b * B, 0.4, 1.9, -0.2); horn(n + 19, F0 + b * B, 0.32, 1.9, 0.25); });
  boom(s.win, 1); horn(12, s.win, 0.36, 1.7); horn(19, s.win + 0.03, 0.3, 1.7); long(0, s.win, 0.4, 0, 2); long(16, s.win + 0.1, 0.2, 0.2, 2);

  // 5. the two of them: major, close, hardly moving
  const c = s.court + 0.25; [[0, -0.25, 0, 0.32], [16, 0.2, 0.3, 0.26], [19, -0.1, 0.9, 0.24], [26, 0.15, 1.8, 0.16]].forEach(([n, p, t, g]) => long(n, c + t, g, p, 4.4)); [[7, -0.25, 3, 0.32], [14, 0.2, 3.1, 0.26], [19, -0.1, 3.4, 0.22], [23, 0.1, 3.6, 0.18]].forEach(([n, p, t, g]) => long(n, c + t, g, p, 3));
  [[28, 1.25], [31, 2], [33, 2.75], [31, 3.5], [26, 4.25]].forEach(([n, t], i) => pluck(n, c + t, 0.26, i % 2 ? 0.25 : -0.2));

  // 6. the dark side of it
  boom(s.wolves, 0.8); long(0, s.wolves - 0.4, 0.4, -0.2, 4); long(1, s.wolves + 0.4, 0.26, 0.3, 3); long(25, s.wolves + 0.3, 0.12, 0, 2.2);
  for (let k = 0; k < 14; k++) { const at = s.wolves + k * E; if (at >= s.snow - 0.01) break; if (k % 2 === 0) stroke(k < 6 ? 0 : 1, at, 0.26 + k * 0.012, -0.15); if (k > 5) stroke(12, at, 0.18, 0.2); }
  boom(s.bear, 1); horn(0, s.bear, 0.42, 2.4, -0.2); horn(6, s.bear + 0.02, 0.3, 2.4, 0.2); drum(s.bear + 2 * B, 0.7, 0.8); drum(s.bear + 3 * B, 0.8, 0.8); rise(s.snow - 1.1, s.snow, 0.35);

  // 7. snow: the fifth from the beginning, far away
  drum(s.snow, 0.5, 0.62); long(0, s.snow - 0.3, 0.34, -0.2, 4); long(7, s.snow + 0.1, 0.26, 0.25, 4); horn(12, s.snow + 0.75, 0.26, 2.2); horn(19, s.snow + 2.25, 0.28, 2.4); [[31, 0.75], [26, 1.5], [24, 2.25], [26, 3]].forEach(([n, t], i) => pluck(n, s.snow + t, 0.2, i % 2 ? 0.3 : -0.3));
  // 8. June: the same notes, and the third is major now
  long(0, s.june - 0.35, 0.36, -0.2, 5); long(16, s.june - 0.3, 0.3, 0.2, 4); long(19, s.june + 0.4, 0.26, -0.1, 4); long(24, s.june + 1.6, 0.24, 0.15, 3.4); [12, 19, 24, 28, 31, 28, 24, 19, 14, 21, 26, 31].forEach((n, k) => pluck(n, s.june + k * E, 0.24 + k * 0.008, k % 2 ? 0.25 : -0.25));
  horn(16, s.june + 1.5, 0.28, 2.2); horn(21, s.june + 3, 0.32, 2); long(7, s.june + 2.8, 0.32, 0.2, 2.4); rise(s.end - 1.4, s.end, 0.5);

  // 9. the name
  const e = s.end; boom(e, 1); [[0, -0.3, 0.5], [12, 0.3, 0.4], [16, -0.1, 0.32], [19, 0.15, 0.32], [24, 0, 0.26]].forEach(([n, p, g]) => long(n, e - 0.45, g, p, 4.6)); horn(12, e, 0.4, 3, -0.2); horn(19, e + 0.02, 0.4, 2.4); horn(24, e + 1.5, 0.42, 2.6); horn(28, e + 3, 0.36, 3);
  [12, 19, 24, 28, 31, 28, 24, 19].forEach((n, k) => pluck(n, e + k * E, 0.26, k % 2 ? 0.25 : -0.25)); drum(e + 2 * B, 0.5, 0.8); boom(e + 4 * B, 0.6); long(0, e + 2.8, 0.4, -0.2, 4.2); long(7, e + 2.9, 0.3, 0.2, 4.2); long(16, e + 3.1, 0.24, 0, 4); pluck(24, e + 4.5, 0.2, 0.2); pluck(36, e + 5.25, 0.1, -0.2);
}
