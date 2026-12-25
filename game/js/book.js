// The book of all sounds, and the worker that plays them onto tape. Loaded twice: by the page, and by itself as a worker, so that
// a phone can draw its first frames while minutes of sound are being made beside it.
// in: the set a rare sound belongs to (see shelf.js). late: how many seconds after it was asked for it may still come.
import { Tape, finish, pack } from './synth.js';
import { SOUNDS } from './sounds.js';
import { VOICES } from './voices.js';
import { NOTES } from './music.js';
import { BEASTS } from './beasts.js';
import { MOTOR } from './motor.js';

export const BOOK = { ...SOUNDS, ...VOICES, ...NOTES, ...BEASTS, ...MOTOR };
// the same name always gives the same sound, whatever else is added to the book
const seed = name => {
  let h = 7;
  for (const c of name) h = (h * 31 + c.charCodeAt(0)) % 99991;
  return h;
};
// one take: { sr, ch: [left, right?] }. x carries what the page knows and the worker does not
export function make(name, i = 0, x = null) {
  const b = BOOK[name],
    tapes = [];
  for (let c = 0; c < (b.wide ? 2 : 1); c++) {
    const t = new Tape(b.sr, b.s, seed(name) + i * 11 + c * 5003);
    b.f(t, i, c, x);
    tapes.push(t);
  }
  return { sr: b.sr, ch: finish(tapes, b) };
}

if (typeof WorkerGlobalScope !== 'undefined' && self instanceof WorkerGlobalScope) {
  self.onmessage = e => {
    const { name, i, x } = e.data;
    if (!name) return self.postMessage({ up: 1 });
    const m = make(name, i, x),
      ch = m.ch.map(pack);
    self.postMessage(
      { name, i, sr: m.sr, ch },
      ch.map(c => c.buffer),
    );
  };
}
