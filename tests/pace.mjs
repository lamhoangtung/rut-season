// What the picture quality settles at on made-up machines, with the real Pace.   node pace.mjs
import { Pace } from '../game/js/pace.js';
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
let bad = 0;
// real(t) = the screen's refresh, need = what the full picture costs the chip in ms, cpu(t) = what the program costs, shy = the browser never shows a debt
function run(name, { native, real, touch, px, dpr, low, top, secs = 120, need = 1, cpu = () => 3, shy }, ok) {
  const beats = ms => (touch && ms < 9.5 ? 2 : 1), f = typeof real === 'function' ? real : () => real; // prettier-ignore
  let skip = beats(native), period = native * skip, level = 0, t = 0, seed = 7, worst = 9, lateN = 0, N = 0, gpuLeft = 0; // prettier-ignore
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), most = Math.min(dpr, top), start = clamp(Math.sqrt((touch ? 2.4e6 : (2.0e6 * period) / 8.33) / px), low, most); // prettier-ignore
  let scale = start;
  const p = new Pace({ period, scale: start, min: Math.min(low, most), max: most, levels: 5, floor: dpr >= 1.5 ? 1 : 0, apply: s => (scale = s), level: n => (level = n), turned: ms => { const one = ms / skip; skip = beats(one); return (period = one * skip); } }); // prettier-ignore
  level = p.level;
  while (t < secs * 1000) {
    const R = f(t), gpu = need * (scale / start) ** 2 * (1 - 0.08 * level), c = cpu(t, rnd), slot = R * skip; // prettier-ignore
    const ms = Math.max(1, Math.ceil(Math.max(gpu, c) / slot - 0.02)) * slot;
    t += ms;
    N++;
    if (ms > period * 1.45) lateN++;
    p.frame(ms, shy ? 0 : gpu / ms > 0.95 ? 1.8 : gpu / ms > 0.75 ? 1.1 : (0.7 * gpu) / ms);
    if (t > 20000) worst = Math.min(worst, scale);
  }
  const good = ok({ scale, start, level, period, late: lateN / N, worst });
  if (!good) bad++;
  console.log(`${good ? 'ok ' : 'BAD'} ${name.padEnd(62)} period ${period.toFixed(1)}  sharpness ${start.toFixed(2)} -> ${scale.toFixed(2)} (lowest after 20 s ${worst.toFixed(2)})  level ${level}  late ${(100 * lateN / N).toFixed(1)} %`); // prettier-ignore
}
const ph = { touch: true, px: 402 * 874, dpr: 3, low: 1, top: 2.6 }, mac = { touch: false, px: 1440 * 820, dpr: 2, low: 0.62, top: 2 }, ext = { touch: false, px: 3440 * 1300, dpr: 1, low: 0.62, top: 2 }; // prettier-ignore
const sharp = r => r.scale >= r.start * 0.97;
run('iPhone, 60 Hz', { ...ph, native: 16.7, real: 16.7, need: 8 }, sharp);
run('iPhone, page starts in low power mode (30 Hz)', { ...ph, native: 16.7, real: 33.3, need: 8 }, r => sharp(r) && Math.abs(r.period - 33.3) < 1);
run('iPhone, low power mode from 20 s to 60 s', { ...ph, native: 16.7, real: t => (t > 20000 && t < 60000 ? 33.3 : 16.7), need: 8 }, r => sharp(r) && Math.abs(r.period - 16.7) < 1); // prettier-ignore
run('phone at 120 Hz that drops to 60', { ...ph, native: 8.33, real: t => (t > 20000 ? 16.7 : 8.33), need: 8 }, r => sharp(r) && Math.abs(r.period - 16.7) < 1); // prettier-ignore
run('phone at 60 Hz that rises to 120', { ...ph, native: 16.7, real: t => (t > 20000 ? 8.33 : 16.7), need: 8 }, r => sharp(r) && Math.abs(r.period - 16.7) < 1); // prettier-ignore
run('Android, 90 Hz', { ...ph, native: 11.1, real: 11.1, need: 7 }, r => sharp(r) && Math.abs(r.period - 11.1) < 0.5);
run('desktop, 144 Hz', { ...ext, native: 6.94, real: 6.94, need: 4 }, sharp);
run('144 Hz screen to a 60 Hz one', { ...mac, native: 6.94, real: t => (t > 20000 ? 16.7 : 6.94), need: 4 }, r => sharp(r) && Math.abs(r.period - 16.7) < 1);
run('Mac, 120 Hz, chip has room', { ...mac, native: 8.33, real: 8.33, need: 5 }, sharp);
run('Mac, 120 Hz, the program is late in 3 % of frames', { ...mac, native: 8.33, real: 8.33, need: 5, cpu: (t, r) => (r() < 0.03 ? 13 : 4) }, sharp);
run('Mac, 120 Hz, the program is late in 9 % of frames', { ...mac, native: 8.33, real: 8.33, need: 5, cpu: (t, r) => (r() < 0.09 ? 13 : 4) }, r => r.scale > r.start * 0.9); // prettier-ignore
run('Mac, 120 Hz, half a second of trouble every 20 s', { ...mac, native: 8.33, real: 8.33, need: 5, cpu: t => (t % 20000 < 500 ? 13 : 4) }, r => r.scale > r.start * 0.75); // prettier-ignore
run('chip needs 14 ms at 120 Hz: must give way', { ...mac, native: 8.33, real: 8.33, need: 14 }, r => r.scale < r.start * 0.87 && r.late < 0.05);
run('chip needs 25 ms at 60 Hz: must give way', { ...ph, native: 16.7, real: 16.7, need: 25 }, r => r.scale < r.start * 0.87 && r.late < 0.05);
run('the same in a browser that never shows a debt', { ...ph, native: 16.7, real: 16.7, need: 25, shy: true }, r => r.scale < r.start * 0.87 && r.late < 0.09);
run('chip needs 60 ms at 60 Hz: gives way a lot', { ...ph, native: 16.7, real: 16.7, need: 60 }, r => r.scale <= 1.45 && r.late < 0.05);
run('chip hot from 40 s on, 9 -> 19 ms', { ...ph, native: 16.7, real: 16.7, need: 19 }, r => r.late < 0.05);
console.log(bad ? `${bad} BAD` : 'all fine');
process.exit(bad ? 1 : 0);
