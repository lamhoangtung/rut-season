// Holds the display's own frame rate. It measures how fast the screen refreshes, starts from a pixel count an entry-level
// laptop chip can draw in that time, and then watches two things: did frames arrive on time, and how many pictures does the
// graphics chip still owe us when the next one starts (under one is relaxed, two is the limit). Trouble costs sharpness
// first, grass reach and fur last; real headroom buys it back.
const nextFrame = () => new Promise(requestAnimationFrame),
  mid = a => a.slice().sort((x, y) => x - y)[a.length >> 1];
export async function refreshPeriod() {
  // milliseconds between refreshes, from a few empty frames
  const d = [];
  let l = await nextFrame();
  for (let i = 0; i < 16; i++) {
    const t = await nextFrame();
    d.push(t - l);
    l = t;
  }
  const m = mid(d.slice(3));
  return m > 4 && m < 18 ? m : m <= 4 ? 4 : 16.7;
}
export class Pace {
  constructor({ period, scale, min, max, apply, level, levels, floor = 0, turned = null }) {
    Object.assign(this, {
      period,
      scale,
      min,
      max,
      apply,
      setLevel: level,
      levels,
      floor,
      turned,
      t: [],
      o: 0,
      cool: Math.round(1200 / period),
      good: 0,
      roof: Infinity,
      hold: 0,
      wait: 20,
      level: floor,
      fps: 0,
      late: 0,
      debt: 1,
      trial: null, // a smaller picture is being tried, and this is what there was before
      deaf: 0, // seconds in which late frames are known to have another cause
      pause: 30,
    });
  }
  size(s) {
    s = Math.min(this.max, Math.max(this.min, s));
    if (Math.abs(s / this.scale - 1) < 0.02) return false;
    this.scale = s;
    this.apply(s);
    this.rest(14);
    return true;
  }
  step(n) {
    n = Math.min(this.levels, Math.max(this.floor, n));
    if (n === this.level) return false;
    this.level = n;
    this.setLevel(n);
    this.rest(20);
    return true;
  }
  rest(n) {
    this.cool = n;
    this.t.length = 0;
    this.o = 0;
  }
  frame(ms, owed = 0) {
    // once per frame, before anything is drawn: time since the last one, and pictures still being drawn
    if (ms > 180) return this.rest(12);
    if (this.cool > 0) {
      this.cool--;
      return;
    }
    const P = this.period;
    this.t.push(ms);
    this.o += owed;
    if (this.t.length < Math.max(24, Math.min(110, 800 / P))) return;
    const n = this.t.length,
      late = this.t.filter(x => x > P * 1.45).length / n,
      sum = this.t.reduce((a, b) => a + b, 0),
      debt = (this.debt = this.o / n),
      usual = mid(this.t),
      even = this.t.filter(x => Math.abs(x / usual - 1) < 0.2).length / n > 0.7;
    this.fps = (1000 * n) / sum;
    this.late = late;
    this.t.length = 0;
    this.o = 0;
    this.hold -= sum / 1000;
    this.deaf -= sum / 1000;
    // the screen refreshes faster than it did: another monitor, or the battery saver was switched off
    if (even && usual < P * 0.75) return this.keep(usual);
    if (this.trial) return this.judge(late, usual, even);
    if (late > 0.07 || (late > 0.025 && debt > 1.6)) {
      this.good = 0;
      if (debt < 0.9) {
        // Late, and yet the graphics chip is waiting for work. Then it is most likely not the picture that costs the time:
        // take some of it away, look whether that helps, and give it back if it does not
        if (this.deaf > 0) return;
        const was = { scale: this.scale, level: this.level, late, n: 0 };
        if (this.size(this.scale * 0.8) || this.step(this.level + 1)) this.trial = was;
        else if (even && usual > P * 1.25) this.keep(usual);
        return;
      }
      // too much for this machine: remember where, and stay below it for a while
      if (this.grew) this.wait = Math.min(180, this.wait * 2);
      this.grew = false;
      this.roof = this.scale * 0.97;
      this.hold = this.wait;
      if (this.level === 0 && this.step(1)) return;
      if (!this.size(this.scale * (late > 0.5 ? 0.74 : late > 0.2 ? 0.84 : 0.92))) this.step(this.level + 1);
      return;
    }
    if (late > 0.025 || debt > 1.15) {
      this.good = 0;
      return;
    }
    this.good += sum / 1000;
    const easy = debt < 0.85;
    if (this.good < (easy ? 1.5 : 3)) return;
    this.good = 0;
    const top = this.hold > 0 ? Math.min(this.max, this.roof) : this.max;
    if (this.level > 1 && this.hold <= 0) {
      this.hold = this.wait;
      this.grew = this.step(this.level - 1);
      return;
    }
    if (this.scale < top * 0.98) {
      this.grew = this.size(Math.min(top, this.scale * (debt < 0.3 ? 1.25 : easy ? 1.1 : 1.07)));
      return;
    }
    this.grew = this.level > this.floor && this.hold <= 0 && this.step(this.level - 1);
  }
  judge(late, usual, even) {
    // did a smaller picture bring the frames in on time?
    const T = this.trial;
    if (late < T.late * 0.55) {
      this.trial = null;
      if (this.grew) this.wait = Math.min(180, this.wait * 2);
      this.grew = false;
      this.roof = T.scale * 0.97;
      this.hold = this.wait;
      return;
    }
    if (!T.n++ && this.size(this.scale * 0.7)) return;
    // no: something else holds them up. Back to the full picture, and leave it alone for a while
    this.trial = null;
    this.step(T.level);
    this.size(T.scale);
    this.rest(20);
    this.deaf = this.pause;
    this.pause = Math.min(600, this.pause * 2);
    if (even && usual > this.period * 1.25) this.keep(usual); // it is the screen itself that has slowed down
  }
  keep(ms) {
    // from now on this is what one refresh takes
    this.period = this.turned?.(ms) ?? ms;
    this.trial = null;
    this.deaf = 0;
    this.good = 0;
    this.hold = Math.min(this.hold, 2);
    this.roof = Infinity;
    this.rest(20);
  }
}
