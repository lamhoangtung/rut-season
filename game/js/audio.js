// What is heard and how loud: takes finished sounds from the shelf, places them left and right, near and far, and keeps the mix in order.
// Every sound is made on the player's own machine (see book.js); nothing is recorded, nothing is loaded.
import * as Acts from './elk-acts.js';
import { BOOK } from './book.js';
import { Shelf } from './shelf.js';
import { bugleTimes } from './voices.js';
import { Score, moodName } from './music.js';
import { Road, carKind } from './motor.js';

const num = (v, lo, hi, def) => {
    v = typeof v === 'boolean' ? +v : typeof v === 'number' ? v : parseFloat(v);
    return Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def;
  },
  some = (a, b) => a + (b - a) * Math.random();
const VOLUME = 0.95,
  NODES = 48, // the most that single sounds may use at one time; beds and buses are extra
  MUSIC = 0.34;
const GROUND = {
  turf: 'turf',
  grass: 'turf',
  mud: 'mud',
  water: 'water',
  snow: 'snow',
  gravel: 'gravel',
  stone: 'gravel',
  road: 'road',
  asphalt: 'road',
  wood: 'wood',
  log: 'wood',
};
// loudness of a walking step and of a gallop on each ground
const STEP = { turf: [0.2, 0.62], mud: [0.2, 0.5], water: [0.24, 0.55], snow: [0.2, 0.42], gravel: [0.17, 0.42], road: [0.2, 0.5], wood: [0.26, 0.6] };
// what has to be ready first; everything else follows
const FIRST = [
  'step.turf.0',
  'out',
  'in',
  'rush',
  'needles',
  'grass',
  'valley',
  'step.turf.1',
  'bugle.0',
  'tendon',
  'snort',
  'whoosh',
  'grunt',
  'thump',
  'clack',
  'knock',
  'oof',
  'fall',
  'knees',
  'headDown',
  'rackDown',
];
// which set of rare sounds goes with which animal, and with which music
const SET = { wolf: 'wolf', bear: 'bear', deer: 'deer', bison: 'bison', hare: 'small', squirrel: 'small', grouse: 'small', fox: 'small', bird: 'small' },
  WITH = { june: 'june', courtship: 'soft', tender: 'soft', dawn: 'soft' };
// The other animals: [level, rank when there are too many, share of echo, how much one animal's voice may differ from the next]
const BEAST = {
  growl: [0.5, 6, 0.04, 0.05],
  snarl: [0.6, 7, 0.08, 0.05],
  wolfBark: [0.6, 6, 0.3, 0.06],
  yelp: [0.55, 6, 0.24, 0.07],
  bite: [0.8, 7, 0.03, 0.03],
  jaws: [0.6, 6, 0.06, 0.05],
  huff: [0.62, 6, 0.1, 0.04],
  bearRoar: [0.95, 8, 0.3, 0.04],
  jawPop: [0.6, 6, 0.08, 0.05],
  deerSnort: [0.5, 5, 0.26, 0.06],
  bisonGrunt: [0.7, 5, 0.08, 0.05],
  bisonBlow: [0.6, 5, 0.06, 0.04],
  squirrel: [0.16, 3, 0.16, 0.08],
  grouse: [0.75, 6, 0.08, 0.04],
  foxBark: [0.5, 5, 0.34, 0.06],
};

export class Sound {
  constructor() {
    this.ready = false;
    this.muted = false;
    this.musicOn = true;
    try {
      this.musicOn = localStorage.getItem('elk.music') !== 'off';
    } catch {
      /* private window: just start with it on */
    }
    this.took = {};
    this.missed = []; // asked for before they were made
    this.shelf = new Shelf(
      FIRST,
      n => this.known(n),
      n => this.catchUp(n),
    );
    this.road = new Road(this);
    this.calls = new Map(); // which wolf howled when
    this.voices = [];
    this.used = 0; // nodes in use by them
    this.most = 0;
    this.later = [];
    this.beds = {};
    this.names = new WeakMap(); // which animal has which voice
    this.count = 0;
    this.heat = 0; // how hard it is fighting right now, from what is heard
    this.struck = -9;
    this.flaw = 0;
    this.lag = 0.5;
    this.bird = some(3, 9);
    this.owl = some(8, 40);
    this.bed = { creek: 0, rain: 0, snow: 0, night: 0 };
    this.score = new Score((name, take, rate, at, g, pan) =>
      this.after(at, () => this.shot(name, { take, rate, gain: g, pan, wet: 0.55, rank: 4, bus: this.tune })),
    );
    // a test page that never makes a sound should not spend time on one
    if (typeof location !== 'undefined' && !/[?&]test/.test(location.search)) this.prepare();
  }

  // ---- having the sounds made, beside the game if the browser lets us
  prepare() {
    this.shelf.run();
  }
  // a set of rare sounds will be needed soon: 'wolf', 'bear', 'deer', 'bison', 'small', 'car', 'june', 'soft'
  want(set) {
    this.shelf.want(SET[set] || WITH[set] || String(set));
  }
  // the player's bugle chuckles when the mouth does
  known(name) {
    const at = Acts.BUGLE_START;
    return name === 'bugle.0' && Array.isArray(Acts.CHUCKLES) && Number.isFinite(at) ? { chuckles: Acts.CHUCKLES.map(c => c - at) } : null;
  }
  // for tests: everything made before going on, and with `all` the rare sets too
  load(all) {
    return this.shelf.load(all);
  }
  take(name, i) {
    const n = BOOK[name]?.n;
    if (!n) return null;
    if (i == null) {
      // never the same take twice in a row
      i = (Math.random() * n) | 0;
      if (n > 1 && i === this.took[name]) i = (i + 1 + ((Math.random() * (n - 1)) | 0)) % n;
    }
    for (let k = 0; k < n; k++) {
      const j = (i + k) % n,
        b = this.buffer(name, j);
      if (b) {
        this.took[name] = j;
        return b;
      }
    }
    return null;
  }
  buffer(name, i) {
    if (BOOK[name].in) this.shelf.want(BOOK[name].in);
    return this.shelf.get(this.ctx, name, i);
  }
  // A sound that was not there when it was called may still come if it is not too late for it: a howl can wait, a bite cannot
  catchUp(name) {
    if (!this.missed.length) return;
    const t = this.ready ? this.ctx.currentTime : 0;
    this.missed = this.missed.filter(m => {
      if (t - m.t > (BOOK[m.name].late ?? 0.25)) return false;
      if (m.name !== name) return true;
      this.shot(m.name, m.o);
      return false;
    });
  }

  // ---- the desk
  start(ctx) {
    if (this.ready) {
      if (!this.muted) this.wake();
      return;
    }
    const C = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
    if (!ctx && !C) return;
    let x;
    try {
      x = this.ctx = ctx || new C({ latencyHint: 'interactive' });
    } catch {
      return; // no sound device: play on in silence
    }
    this.offline = !!ctx;
    const gain = v => {
      const g = x.createGain();
      g.gain.value = v;
      return g;
    };
    // everything runs through one limiter, tuned to stay out of the way until a clash
    this.master = gain(this.muted ? 0 : VOLUME);
    const lim = (this.lim = x.createDynamicsCompressor());
    lim.threshold.value = -9;
    lim.knee.value = 7;
    lim.ratio.value = 12;
    lim.attack.value = 0.002;
    lim.release.value = 0.16;
    const trim = gain(0.7), // browsers add their own make-up gain to a compressor, this takes it back
      top = x.createWaveShaper(),
      c = new Float32Array(2049);
    // straight up to two thirds, then bending: nothing gets past -1 dB
    for (let i = 0; i < c.length; i++) {
      const v = (i / 1024 - 1) * 1.5,
        a = Math.abs(v);
      c[i] = Math.sign(v) * (a < 0.62 ? a : 0.62 + 0.26 * Math.tanh((a - 0.62) / 0.26));
    }
    top.curve = c;
    const pre = gain(1 / 1.5);
    this.master.connect(lim).connect(trim).connect(pre).connect(top).connect(x.destination);
    this.near = gain(1);
    this.near.connect(this.master);
    this.duck = gain(1);
    this.duck.connect(this.master);
    this.place = gain(1); // wind, water, birds
    this.tune = gain(this.musicOn ? MUSIC : 0);
    this.hush = x.createBiquadFilter(); // snow in the air swallows the high notes
    this.hush.type = 'lowpass';
    this.hush.frequency.value = 20000;
    this.hush.Q.value = 0.3;
    this.place.connect(this.hush).connect(this.duck);
    this.tune.connect(this.duck);
    this.echo = x.createConvolver();
    const eg = gain(0.85);
    this.echo.connect(eg).connect(this.master);
    this.ready = true;
    this.prepare();
    if (typeof document !== 'undefined' && !this.offline)
      document.addEventListener('visibilitychange', () => {
        // a game that was paused when it was put away stays quiet when it comes back
        if (document.hidden) {
          this.sleep();
        } else if (!this.muted && !this.hold) this.wake();
      });
    // after a phone call or an alarm a phone gives the sound back only when the screen is touched
    if (typeof document !== 'undefined' && !this.offline)
      for (const n of ['pointerdown', 'touchend', 'keydown'])
        document.addEventListener(n, () => this.muted || this.hold || document.hidden || this.wake(), { capture: true, passive: true });
    this.wake();
  }
  wake() {
    if (this.offline || !this.ready || this.ctx.state === 'running' || this.ctx.state === 'closed') return;
    this.ctx.resume?.()?.catch?.(() => {});
  }
  sleep() {
    if (this.offline || !this.ready || this.ctx.state !== 'running') return;
    this.ctx.suspend?.()?.catch?.(() => {});
  }
  mute(m) {
    this.muted = !!m;
    if (!this.ready) return;
    this.master.gain.setTargetAtTime(m ? 0 : VOLUME, this.ctx.currentTime, 0.05);
    this.quiet = 0;
    if (!m) this.wake();
  }
  // the music alone, on or off
  music(on = !this.musicOn) {
    this.musicOn = !!on;
    try {
      localStorage.setItem('elk.music', on ? 'on' : 'off');
    } catch {
      /* not kept, then */
    }
    if (this.ready) this.tune.gain.setTargetAtTime(on ? MUSIC : 0, this.ctx.currentTime, 0.2);
    return this.musicOn;
  }
  get live() {
    return this.ready && !this.muted && (this.offline || this.ctx.state === 'running');
  }
  after(s, f) {
    if (this.live) this.later.push([this.ctx.currentTime + num(s, 0, 60, 0), f]);
  }

  // ---- one sound: pan -1..1, gain, rate, at (seconds from now), lp (duller above this), wet (how much of it the valley gives back)
  // rank: who has to go first when there are too many
  shot(name, { take, pan = 0, gain = 1, rate = 1, at = 0, lp = 0, wet = 0, rank = 3, bus = this.near } = {}) {
    if (!this.live || !(gain > 0.0008)) return null;
    const b = this.take(name, take);
    if (!b) {
      if (BOOK[name] && this.missed.length < 16) this.missed.push({ name, t: this.ctx.currentTime, o: { take, pan, gain, rate, at, lp, wet, rank, bus } });
      return null;
    }
    const x = this.ctx,
      side = Math.abs(pan) > 0.02 && !!x.createStereoPanner,
      dull = lp > 0 && lp < 15000,
      n = 2 + side + dull + (wet > 0.01);
    if (!this.room(n, rank)) return null;
    const src = x.createBufferSource(),
      g = x.createGain(),
      all = [src, g];
    src.buffer = b;
    src.playbackRate.value = rate;
    g.gain.value = gain;
    src.connect(g);
    let o = g;
    const then = m => {
      o.connect(m);
      all.push(m);
      return m;
    };
    if (dull) {
      const f = x.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = lp;
      f.Q.value = 0.4;
      o = then(f);
    }
    if (side) {
      const p = x.createStereoPanner();
      p.pan.value = pan;
      o = then(p);
    }
    o.connect(bus);
    if (wet > 0.01) {
      const w = x.createGain();
      w.gain.value = wet;
      then(w).connect(this.echo);
    }
    const t = x.currentTime + at;
    src.start(t);
    const v = { src, g, all, rank, n, gain, from: t, end: t + b.duration / rate + 0.05 };
    this.voices.push(v);
    this.used += n;
    this.most = Math.max(this.most, this.used);
    return v;
  }
  // make room for n nodes: finished ones first, then the least important, the oldest among equals
  room(n, rank) {
    this.sweep();
    while (this.used + n > NODES) {
      let w = null;
      for (const v of this.voices) if (v.rank <= rank && (!w || v.rank < w.rank || (v.rank === w.rank && v.from < w.from))) w = v;
      if (!w) return false;
      const t = this.ctx.currentTime;
      w.g.gain.cancelScheduledValues(t);
      w.g.gain.setTargetAtTime(0, t, 0.006); // a quick fade, never a cut
      try {
        w.src.stop(t + 0.045);
      } catch {
        /* already over */
      }
      this.voices.splice(this.voices.indexOf(w), 1);
      this.used -= w.n;
      this.stolen = (this.stolen || 0) + 1;
    }
    return true;
  }
  sweep() {
    const t = this.ctx.currentTime;
    for (let i = this.voices.length - 1; i >= 0; i--) {
      const v = this.voices[i];
      if (v.end > t) continue;
      for (const n of v.all) n.disconnect();
      this.used -= v.n;
      this.voices[i] = this.voices[this.voices.length - 1];
      this.voices.pop();
    }
  }
  // something out there: g says how near it is. The further, the duller and the more of it is echo
  far(name, pan, g, o = {}) {
    pan = num(pan, -1, 1, 0);
    g = num(g, 0, 1.5, 1);
    if (g < 0.004) return null;
    return this.shot(name, { ...o, pan, gain: g * (o.gain ?? 1), lp: o.lp ?? 3200 + 15000 * g ** 0.7, wet: (o.wet ?? 0.1) + 0.12 * Math.max(0, 1 - g) });
  }
  // the place steps back for a moment
  dip(k) {
    const t = this.ctx.currentTime,
      a = this.duck.gain;
    if (this.dipped > t && this.dipK >= k) return;
    this.dipped = t + 0.3;
    this.dipK = k;
    a.cancelScheduledValues(t);
    a.setTargetAtTime(1 - 0.55 * k, t, 0.018);
    a.setTargetAtTime(1, t + 0.22 + 0.2 * k, 0.45);
  }
  blow(k) {
    if (!this.live) return;
    if (this.ctx.currentTime > (this.still || 0)) this.heat = Math.min(1, this.heat + 0.34 * k);
    this.dip(Math.min(1, k));
  }
  // every animal keeps the voice it first spoke with
  who(w, of) {
    if (w == null) return (Math.random() * of) | 0;
    if (typeof w === 'object') {
      if (!this.names.has(w)) this.names.set(w, this.count++);
      w = this.names.get(w);
    }
    return Math.abs(Math.round(num(w, -1e6, 1e6, 0))) % of;
  }

  // ---- hooves
  step(f, road, pan = 0, g = 1, ground) {
    f = num(f, 0, 1.6, 0.5);
    g = num(g, 0, 1.5, 1);
    pan = num(pan, -1, 1, 0);
    const kind = GROUND[ground] || (road ? 'road' : 'turf'),
      hard = f > 0.6 ? 1 : 0,
      [lo, hi] = STEP[kind],
      k = lo * 0.45 + (hi - lo * 0.45) * Math.min(1.15, f) ** 1.25,
      own = g > 0.95 && Math.abs(pan) < 0.2;
    this.far(`step.${kind}.${hard}`, pan, g, {
      gain: k,
      rate: some(0.93, 1.07) * (own ? 1 : 1.05),
      rank: own ? 5 : 2,
      wet: own ? 0.015 : 0.05,
      lp: own ? 0 : undefined,
    });
    if (f > 0.08 && f < 0.55 && kind !== 'water' && Math.random() < (own ? 0.3 : 0.12))
      this.far('tendon', pan, g, { gain: 0.045, at: some(0.05, 0.11), rate: some(0.9, 1.1), rank: 1 });
  }
  // ---- breath and voices
  snort(pan = 0, g = 1) {
    this.far('snort', pan, g, { gain: 0.42, rate: some(0.92, 1.06), rank: 6, wet: 0.08 });
  }
  hiss(pan = 0, g = 1) {
    this.far('hiss', pan, g, { gain: 0.3, rate: some(0.93, 1.07), rank: 6, wet: 0.05 });
  }
  grunt(pan = 0, g = 1, deep = 1, long = 0.34) {
    if (!this.live) return;
    // right after a blow the air is knocked out of it
    const hit = this.ctx.currentTime - this.struck < 0.12,
      rate = num(0.34 / num(long, 0.1, 2, 0.34), 0.8, 1.15, 1) * some(0.93, 1.06);
    this.far(deep ? (hit ? 'oof' : 'grunt') : 'gruntCow', pan, g, { gain: hit ? 0.62 : 0.5, rate, at: hit ? 0.045 : 0, rank: 6, wet: 0.12 });
  }
  groan(pan = 0, g = 1, bull = true) {
    this.far(bull ? 'groan' : 'groanCow', pan, g, { gain: 0.72, rate: some(0.93, 1.07), rank: 6, wet: 0.14 });
  }
  roar(k = 1, pan = 0, g = 1) {
    k = num(k, 0, 1, 1);
    this.far('roar', pan, g, { gain: 0.46 + 0.54 * k, rate: some(0.94, 1.04) * (1.08 - 0.08 * k), rank: 7, wet: 0.22 });
  }
  glunk(pan = 0, g = 1) {
    this.far('glunk', pan, g, { gain: 0.5, rate: some(0.94, 1.06), rank: 5, wet: 0.12 });
  }
  chuckle(pan = 0, g = 1) {
    this.far('chuckle', pan, g, { gain: 0.6, rate: some(0.96, 1.04), rank: 6, wet: 0.3 });
  }
  // when this bugle ends and when its chuckles come, in seconds from its first sound: for the mouth
  bugleShape(o = {}) {
    const n = this.pick(o);
    return bugleTimes(
      {
        short: { long: 0.62, chuckles: 1 },
        long: { long: 1.32, chuckles: 7 },
        tired: { long: 0.82, chuckles: 3, tired: 1 },
        0: { times: this.known('bugle.0')?.chuckles },
      }[n],
    );
  }
  pick(o) {
    const { k = 1, tired = 0, long = 1 } = o && typeof o === 'object' ? o : {},
      l = long === true ? 1.3 : long === false ? 0.6 : num(long, 0, 3, 1);
    return num(tired, 0, 1, 0) > 0.5 ? 'tired' : num(k, 0, 1, 1) < 0.45 || l < 0.8 ? 'short' : l > 1.15 ? 'long' : 0;
  }
  bugle(pan = 0, o = {}) {
    const k = num(o?.k, 0, 1, 1);
    this.shot('bugle.' + this.pick(o), { pan: num(pan, -1, 1, 0), gain: 0.21 + 0.17 * k, wet: 0.2 + 0.14 * k, rank: 9 });
    if (this.live) this.dip(0.5);
  }
  // Another bull, far off or near (far .5 .. 1.2). who: his record, or any number that stays his
  answer(pan = 0, far = 1, at = 0, who) {
    far = num(far, 0, 1.5, 1);
    pan = num(pan, -1, 1, 0);
    // a bull nobody names is taken for the one that called last, unless that was long ago
    const now = this.ready ? this.ctx.currentTime : 0;
    if (who == null && now - (this.strangerAt ?? -99) < 60) who = this.stranger;
    const v = 1 + this.who(who, 5),
      s = num(who?.s, 0.6, 1.3, 1);
    // a big bull is a little lower still
    const go = () =>
      this.shot(`bull.${v}`, {
        pan,
        gain: 0.03 + 0.2 * far ** 2,
        wet: 0.14 + 0.17 * far,
        lp: 1500 + 5200 * far,
        rate: some(0.985, 1.015) * (1 + (1 - s) * 0.5),
        rank: 7,
        bus: this.near,
      });
    this.stranger = who ?? v - 1;
    this.strangerAt = now;
    at = num(at, 0, 30, 0);
    if (at > 0.05) this.after(at, go);
    else go();
  }
  mew(pan = 0, g = 1, who) {
    this.far('mew', pan, g, { take: this.who(who, 8) * 2 + (Math.random() < 0.5 ? 1 : 0), gain: 0.55, rate: some(0.98, 1.02), rank: 4, wet: 0.16 });
  }
  calf(pan = 0, g = 1, who) {
    this.far('calf', pan, g, { take: this.who(who, 5) * 2 + (Math.random() < 0.5 ? 1 : 0), gain: 0.42, rate: some(0.98, 1.03), rank: 4, wet: 0.14 });
  }
  // a calf in trouble, or one that has lost its mother
  bleat(pan = 0, g = 1, who) {
    this.far('bleat', pan, g, { take: this.who(who, 3) * 2 + (Math.random() < 0.5 ? 1 : 0), gain: 0.52, rate: some(0.97, 1.03), rank: 5, wet: 0.2 });
  }
  // days old, in June
  newborn(pan = 0, g = 1, who) {
    this.far('newborn', pan, g, { take: this.who(who, 3) * 2 + (Math.random() < 0.5 ? 1 : 0), gain: 0.36, rate: some(0.98, 1.02), rank: 5, wet: 0.12 });
  }
  bark(pan = 0, g = 1, who) {
    if (who?.kind === 'wolf') return this.wolfBark(pan, g, who);
    if (who?.kind === 'fox') return this.foxBark(pan, g, who);
    this.far('bark', pan, g, { gain: 0.62, rate: some(0.94, 1.06), rank: 6, wet: 0.35 });
  }

  // ---- close and quiet: for the two of them, and for a mother and her calf
  // his breath as he comes up to her, broken into a low soft chuckle
  murmur(pan = 0, g = 1, who) {
    this.far('murmur', pan, g, { gain: 0.3, rate: some(0.97, 1.03) * (1 + 0.03 * (this.who(who, 5) - 2)), rank: 5, wet: 0.02 });
  }
  lick(pan = 0, g = 1) {
    this.far('lick', pan, g, { gain: 0.13, rate: some(0.9, 1.1), rank: 4, wet: 0 });
  }
  // a cow's quiet word to him or to her calf, mouth nearly shut
  softMew(pan = 0, g = 1, who) {
    this.far('softMew', pan, g, { gain: 0.24, rate: some(0.985, 1.015) * (1 + 0.035 * (this.who(who, 7) - 3)), rank: 5, wet: 0.04 });
  }
  // the first sound it ever makes: two tries, then a voice
  firstBleat(pan = 0, g = 1, who) {
    this.far('firstBleat', pan, g, { gain: 0.26, rate: 1 + 0.04 * (this.who(who, 3) - 1), rank: 6, wet: 0.04 });
  }

  // ---- the other animals. Every one of them as (pan, g, id), except the howl
  beast(name, pan, g, id) {
    const [gain, rank, wet, wide] = BEAST[name];
    this.far(name, pan, g, { gain, rank, wet, rate: some(0.98, 1.02) * (1 + (wide * (this.who(id, 7) - 3)) / 3) });
  }
  // far as for answer(): .5 is far off, 1.2 near. A wolf called by name sings alone if others sing too; if he is the only one to be heard in a
  // while, or has no name, the pack falls in: more = how many (none: 0). They start while the others still sing, and never on the same note
  howl(pan = 0, far = 1, id, more) {
    if (!this.live) return;
    pan = num(pan, -1, 1, 0);
    far = num(far, 0, 1.5, 1);
    const t = this.ctx.currentTime,
      me = id == null ? 'w' + ((Math.random() * 4) | 0) : id;
    for (const [w, s] of this.calls) if (t - s > 25) this.calls.delete(w);
    const others = [...this.calls.keys()].some(w => w !== me);
    this.calls.set(me, t);
    const v = this.who(id, 4),
      sing = (n, k, p, at) => {
        const o = {
          take: n % 4,
          pan: num(p, -1, 1, 0),
          gain: (0.05 + 0.24 * far ** 2) * k,
          rate: some(0.97, 1.03) * (1 + 0.045 * ((n >> 2) % 3)),
          lp: 900 + 5200 * far,
          wet: 0.16 + 0.16 * far,
          rank: 7,
        };
        if (at) this.after(at, () => this.shot('howl', o));
        else this.shot('howl', o);
      };
    sing(v, 1, pan, 0);
    const n = more == null ? (others ? 0 : 2 + ((Math.random() * 2) | 0)) : Math.round(num(more, 0, 6, 0));
    for (let i = 1, at = some(1.1, 2.6); i <= n; i++, at += some(0.5, 2.2)) sing(v + i, some(0.45, 0.85), pan + some(-0.28, 0.28), at);
  }
  // the warning stamp of a deer's forefoot
  deerStamp(pan = 0, g = 1) {
    this.far('step.turf.1', pan, g, { gain: 0.5, rate: some(1.25, 1.4), rank: 4, wet: 0.1 });
  }

  // ---- blows
  // antler on antler. A light one is the hollow knock of beams that are already locked
  clack(k = 1, pan = 0, g = 1) {
    k = num(k, 0, 1.5, 1);
    g = num(g, 0, 1.5, 1);
    this.far(k > 0.55 ? 'clack' : 'knock', pan, g, { gain: k > 0.55 ? 0.35 + 0.85 * k : 0.2 + 0.9 * k, rate: some(0.93, 1.07), rank: 8, wet: 0.16 + 0.2 * k });
    this.blow(k * g);
  }
  scrape(k = 0.5, pan = 0, g = 1) {
    k = num(k, 0, 1, 0.5);
    this.far('scrape', pan, g, { gain: 0.14 + 0.42 * k, rate: some(0.86, 1.02) + 0.12 * k, rank: 5, wet: 0.1 });
  }
  skull(k = 1, pan = 0, g = 1) {
    k = num(k, 0, 1.2, 1);
    this.far('skull', pan, g, { gain: 0.35 + 0.9 * k, rate: some(0.95, 1.05), rank: 8, wet: 0.25 });
    this.blow(k * num(g, 0, 1, 1));
  }
  // a blow on the ribs
  thump(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1.2, 0.6);
    this.far('thump', pan, g, { gain: 0.2 + 1.0 * k, rate: some(0.94, 1.06) * (1.1 - 0.12 * k), rank: 7, wet: 0.1 });
    if (this.live) this.struck = this.ctx.currentTime;
    this.blow(0.7 * k * num(g, 0, 1, 1));
  }
  gore(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1.2, 0.6);
    this.far('gore', pan, g, { gain: 0.25 + 0.6 * k, rate: some(0.92, 1.06), rank: 7, wet: 0.03 });
    if (this.live) this.struck = this.ctx.currentTime;
    this.blow(0.6 * k * num(g, 0, 1, 1));
  }
  body(pan = 0, g = 1) {
    this.far('fall', pan, g, { gain: 0.95, rate: some(0.96, 1.04), rank: 7, wet: 0.16 });
    if (this.live) this.dip(0.7 * num(g, 0, 1, 1));
  }
  // the two before and after it: down on the knees, and at last the head
  knees(pan = 0, g = 1) {
    this.far('knees', pan, g, { gain: 0.5, rate: some(0.94, 1.05), rank: 6, wet: 0.06 });
  }
  head(pan = 0, g = 1, bull = true) {
    this.far(bull ? 'rackDown' : 'headDown', pan, g, { gain: 0.5, rate: some(0.95, 1.05), rank: 6, wet: 0.08 });
  }
  lastBreath(pan = 0, g = 1, bull = true) {
    this.far('lastbreath', pan, g, { gain: 0.34, rate: (bull ? 1 : 1.18) * some(0.95, 1.05), rank: 7, wet: 0.05 });
  }
  // Somebody has died. The drums stop at once and what was still ringing fades: for a while there is only the place.
  // me: it was the player. on: another one is still fighting him, then nothing stops
  fallen(me = false, on = false) {
    if (!this.live || (on && !me)) return;
    const t = this.ctx.currentTime;
    this.heat = 0;
    this.bird = Math.max(this.bird, some(9, 16));
    this.still = t + 5; // blows on something that lies there are not a fight
    this.score.rest(me);
    if (!this.musicOn) return;
    const a = this.tune.gain;
    a.cancelScheduledValues(t);
    a.setTargetAtTime(0, t, 0.25);
    a.setTargetAtTime(MUSIC, t + 2.6, 0.3);
  }
  // lying down on purpose
  lie(pan = 0, g = 1) {
    this.far('lie', pan, g, { gain: 0.42, rate: some(0.96, 1.04), rank: 5, wet: 0.03 });
  }
  whoosh(pan = 0, g = 1) {
    this.far('whoosh', pan, g, { gain: 0.22, rate: some(0.9, 1.1), rank: 4, wet: 0.02 });
  }
  thunk(k = 1, pan = 0, g = 1) {
    k = num(k, 0, 1.3, 1);
    this.far('thunk', pan, g, { gain: 0.25 + 0.75 * k, rate: some(0.94, 1.05) * (1.12 - 0.12 * k), rank: 7, wet: 0.22 });
    this.blow(0.5 * k);
  }
  glass(pan = 0, g = 1) {
    this.far('glass', pan, g, { gain: 0.42, rate: some(0.95, 1.05), rank: 7, wet: 0.2 });
  }
  // a rail gives way
  crack(pan = 0, g = 1) {
    this.far('crack', pan, g, { gain: 0.85, rate: some(0.92, 1.08), rank: 7, wet: 0.35 });
  }
  // kind: which car (see motor.js)
  horn(g = 1, pan = 0, kind) {
    const k = carKind(kind);
    this.far('beep.' + k, pan, g, { gain: k === 'truck' ? 0.6 : 0.4, rate: some(0.99, 1.01), rank: 6, wet: 0.3 });
  }
  // every frame for every car that can be heard: { speed, dist, pan } and if known { rpm, kind, brake, door, gone }
  car(id, o) {
    this.road.drive(id, o);
  }
  door(pan = 0, g = 1) {
    this.far('door', pan, g, { gain: 0.55, rate: some(0.95, 1.05), rank: 5, wet: 0.12 });
  }

  // ---- eating, drinking, water, coat
  tear(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1, 0.6);
    this.far('tear', pan, g, { gain: 0.14 + 0.24 * k, rate: some(0.88, 1.08), rank: 4, wet: 0 });
  }
  chew(pan = 0, g = 1) {
    // a mouthful starts crisp and ends as pulp
    const t = this.ready ? this.ctx.currentTime : 0;
    this.cud = t - (this.cudT ?? -9) > 3.5 ? 0 : Math.min(7, (this.cud || 0) + some(0.2, 1.1));
    this.cudT = t;
    this.far('chew', pan, g, { take: Math.round(this.cud) % 8, gain: 0.2, rate: some(0.88, 1.1), rank: 3, wet: 0 });
  }
  swallow(pan = 0, g = 1) {
    this.far('swallow', pan, g, { gain: 0.3, rate: some(0.92, 1.06), rank: 3, wet: 0 });
  }
  sip(pan = 0, g = 1) {
    this.far('sip', pan, g, { gain: 0.24, rate: some(0.92, 1.08), rank: 4, wet: 0.01 });
  }
  splash(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1.2, 0.6);
    this.far(k > 0.45 ? 'splash' : 'dip', pan, g, {
      gain: k > 0.45 ? 0.2 + 0.6 * k : 0.12 + 0.6 * k,
      rate: some(0.93, 1.08) * (1.12 - 0.14 * k),
      rank: 5,
      wet: 0.06,
    });
  }
  wade(k = 0.5, pan = 0, g = 1) {
    k = num(k, 0, 1, 0.5);
    this.far('wade', pan, g, { gain: 0.08 + 0.3 * k, rate: some(0.88, 1.08) + 0.12 * k, rank: 3, wet: 0.02 });
  }
  plop(pan = 0, g = 1) {
    this.far('plop', pan, g, { gain: 0.3, rate: some(0.94, 1.06), rank: 3, wet: 0 });
  }
  // rolling or stamping in the wallow
  mud(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1, 0.6);
    this.far('mud', pan, g, { gain: 0.14 + 0.4 * k, rate: some(0.9, 1.08), rank: 4, wet: 0.02 });
  }
  shakeOff(pan = 0, g = 1) {
    this.far('shake', pan, g, { gain: 0.42, rate: some(0.97, 1.04), rank: 5, wet: 0.03 });
  }
  rub(k = 0.6, pan = 0, g = 1) {
    k = num(k, 0, 1, 0.6);
    this.far('rub', pan, g, { gain: 0.14 + 0.32 * k, rate: some(0.92, 1.06), rank: 4, wet: 0.07 });
  }
  // The player's own heart. Called once a beat it beats once; called every frame it keeps its own time
  heart(k = 1) {
    if (!this.live) return;
    k = num(k, 0, 1, 1);
    const t = this.ctx.currentTime,
      held = t - (this.heartCall ?? -9) < 0.2;
    this.heartCall = t;
    if (held && t - this.heartBeat < 60 / (78 + 62 * k)) return;
    this.heartBeat = t;
    this.shot('heart', { gain: 0.2 + 0.5 * k, rank: 6 });
  }

  // ---- signs and music
  // step: one thing done. chapter: a part of the story done. extra: something nobody asked for. new, fail: as they say
  chime(kind = 'step') {
    if (!this.live) return;
    const s = String(kind ?? '').toLowerCase(),
      put = (take, n, at, gain, name = 'pluck') => this.shot(name, { take, rate: 2 ** (n / 12), at, gain, wet: 0.3, rank: 6 });
    if (/fail|lost|bad/.test(s)) {
      put(1, -4, 0, 0.26);
      put(0, 1, 0.24, 0.26);
    } else if (/new|next|start|hint/.test(s)) put(2, 0, 0, 0.2);
    else if (/chapter|all|end/.test(s)) {
      put(0, 0, 0, 0.26);
      put(1, 0, 0.2, 0.22);
      put(2, 0, 0.42, 0.22);
      put(3, -5, 0.68, 0.17);
      put(2, 0, 0.05, 0.12, 'bow');
    } else if (/extra|bonus|secret|find/.test(s)) {
      put(3, 0, 0, 0.13);
      put(3, 2, 0.13, 0.13);
      put(3, 5, 0.3, 0.13);
    } else {
      put(1, 0, 0, 0.22);
      put(2, 0, 0.17, 0.22);
    }
  }
  // calm, tension, fight, victory, defeat, courtship, tender, dawn, june, off
  // tender goes under two animals standing close; dawn swells once, for half a minute, and dies away
  mood(name = 'calm', k = 0.5) {
    const m = moodName(name);
    if (WITH[m]) this.shelf.want(WITH[m]);
    this.score.set(name, num(k, 0, 1, 0.5));
    return m;
  }

  // ---- what there is to hear where the player stands, read from the game: snd.tick(raw, snd.hear(G)). Parts that are missing stay silent
  hear(G) {
    const st = (this.st ??= {
        gust: 0.4,
        v: 0,
        pant: 0,
        breath: 0,
        creek: 0,
        creekPan: 0,
        rain: 0,
        snow: 0,
        night: 0,
        sun: 0.6,
        stam: 1,
        hp: 1,
        fight: undefined,
      }),
      r = G?.me?.rig,
      pl = G?.pl,
      w = G?.world;
    if (!r?.pos || !w) return st;
    st.v = pl?.dead ? 0 : r.v;
    st.pant = r.s?.pant || 0;
    st.breath = pl?.dead ? 0 : (G.herd?.breath ?? 0);
    st.stam = pl?.stam ?? 1;
    st.hp = pl ? pl.hp / (pl.max || 100) : 1;
    st.fight = G.rival?.lock ? Math.max(0.6, this.heat) : undefined;
    this.ahead(G);
    // the sky, wherever the world keeps it
    if (!this.sky && (this.look = (this.look || 0) + 1) % 60 === 1)
      this.sky = Object.values(w).find(o => o && typeof o === 'object' && Number.isFinite(o.now?.hour)) || null;
    const n = this.sky?.now,
      up = (a, b, x) => Math.min(1, Math.max(0, (x - a) / (b - a)));
    if (n) {
      st.rain = n.rain * (1 - (n.snow || 0));
      st.snow = Math.max(n.flakes || 0, n.snow || 0);
      st.night = Math.max(1 - up(5.6, 7.2, n.hour), up(19, 20.8, n.hour));
      st.sun = up(9, 11.5, n.hour) * (1 - up(15.5, 18, n.hour)) * (1 - 0.8 * (n.cloud || 0));
    }
    const wind = this.sky?.wind;
    st.gust = Number.isFinite(wind?.gust) ? Math.min(1, (wind.k ?? 0.4) * (0.45 + 1.1 * wind.gust)) : (G.gust ?? 0.4);
    // Where is the nearest water? A few looks each frame, in rings around the player, are enough to know within a fifth of a second
    const f = this.found || (this.found = { i: 0, d: 99, x: 0, z: 0, bd: 99, bx: 0, bz: 0 });
    for (let k = 0; k < 7 && typeof w.water?.depth === 'function'; k++) {
      const ring = [0, 3, 6, 10, 15, 21, 28][(f.i / 12) | 0],
        a = (f.i % 12) * 0.5236,
        x = r.pos.x + Math.sin(a) * ring,
        z = r.pos.z + Math.cos(a) * ring;
      if (ring < f.bd && w.water.depth(x, z) > 0.03) {
        f.bd = ring;
        f.bx = x;
        f.bz = z;
      }
      if (++f.i >= 84) {
        f.d = f.bd;
        f.x = f.bx;
        f.z = f.bz;
        f.i = 0;
        f.bd = 99;
      }
    }
    st.creek = Math.max(0, 1 - f.d / 32) ** 1.4;
    if (f.d < 99 && typeof G.view?.pan === 'function') {
      const p = (this.at ??= { x: 0, y: 0, z: 0 });
      p.x = f.x;
      p.y = r.pos.y || 0;
      p.z = f.z;
      st.creekPan = f.d < 1 ? 0 : num(G.view.pan(p), -1, 1, 0);
    }
    return st;
  }
  // whoever is about will be heard sooner or later, so his voice is made now
  ahead(G) {
    if ((this.seen = (this.seen || 0) + 1) % 97) return;
    for (const h of Array.isArray(G.wild?.all) ? G.wild.all : []) if (h && !h.away && SET[h.kind]) this.shelf.want(SET[h.kind]);
    for (const c of Array.isArray(G.traffic?.cars) ? G.traffic.cars : []) if (Math.abs(c?.v) > 0.5) this.shelf.want('car');
  }
  // ---- the place, every frame
  tick(dt, st) {
    if (!this.ready) return;
    dt = num(dt, 0, 0.25, 0.016);
    st = st || {};
    if (this.muted) {
      this.quiet = (this.quiet || 0) + dt;
      this.later.length = 0;
      if (this.quiet > 0.5) this.sleep(); // nobody listens, so save the battery
      return;
    }
    if (!this.live) {
      // a phone call or a lost device can stop us; ask again now and then
      this.again = (this.again || 0) - dt;
      if (this.again < 0 && this.ctx.state !== 'suspended') {
        this.again = 1.5;
        this.wake();
      }
      return;
    }
    const now = this.ctx.currentTime,
      B = this.bed,
      gust = num(st.gust, 0, 1, 0.4),
      v = num(st.v, 0, 20, 0),
      pant = num(st.pant, 0, 1, 0),
      br = num(st.breath, -1, 1, 0),
      stam = num(st.stam, 0, 1, 1),
      hp = num(st.hp, 0, 100, 100) / (num(st.hp, 0, 100, 100) > 1 ? 100 : 1),
      ease = (k, x) => (B[k] += (x - B[k]) * Math.min(1, dt * 1.5));
    if (!this.echo.buffer) this.hollow();
    if (this.used) this.sweep();
    this.road.tick();
    if ((this.dust = (this.dust || 0) + dt) > 1) {
      this.dust = 0;
      this.shelf.tidy(now, n => !!this.beds[n]);
    }
    for (let i = this.later.length - 1; i >= 0; i--)
      if (this.later[i][0] <= now) {
        const f = this.later[i][1];
        this.later.splice(i, 1);
        f();
      }
    const snow = ease('snow', num(st.snow, 0, 1, 0)),
      rain = ease('rain', num(st.rain, 0, 1, 0)),
      night = ease('night', num(st.night, 0, 1, 0)),
      creek = ease('creek', num(st.creek, 0, 1, 0));
    // The grass near by answers a gust at once, the trees at the edge a little later and deeper
    this.flaw += (Math.random() - 0.5) * dt * 1.6 - this.flaw * dt * 0.7;
    const here = num(gust + this.flaw * 0.35, 0, 1.2, 0.4);
    this.lag += (gust - this.lag) * Math.min(1, dt / 1.4);
    this.loop('needles', 0.028 + 0.12 * this.lag ** 1.8, 0.5, { rate: 0.82 + 0.42 * this.lag });
    this.loop('grass', (0.006 + 0.05 * here ** 2.2) * (1 - 0.7 * snow), 0.25, { rate: 0.92 + 0.14 * here });
    this.loop('creek', 0.32 * creek ** 1.7, 0.3, { lp: 700 + 13000 * creek ** 1.6, pan: num(st.creekPan, -1, 1, 0) * (1 - 0.5 * creek) });
    this.loop('rain', 0.26 * rain, 0.6);
    const sun = num(st.sun, 0, 1, 0.55 + 0.45 * Math.sin(now * 0.021)) * (1 - night) * (1 - rain) * (1 - snow);
    this.loop('insects', 0.022 * sun ** 2 * (1 - 0.6 * gust), 1);
    if (Math.abs(snow - (this.snowy ?? 0)) > 0.02) {
      this.snowy = snow;
      this.hush.frequency.setTargetAtTime(20000 * 0.17 ** snow, now, 0.4);
    }
    // its own chest: close and dry. Tired, the breath gets a rattle in it
    const out = Math.max(0, br) ** 1.3,
      inn = Math.max(0, -br) ** 1.3,
      worn = Math.max(0, 1 - stam / 0.4) * 0.8 + Math.max(0, 1 - hp / 0.3) * 0.5;
    this.loop('out', (0.012 + 0.2 * pant) * out, 0.035, { own: 1 });
    this.loop('in', (0.006 + 0.12 * pant) * inn, 0.035, { own: 1 });
    this.loop('rasp', Math.min(1, worn) * (0.03 + 0.2 * pant) * out, 0.04, { own: 1 });
    this.loop('rush', Math.min(0.2, 0.0025 * v + 0.0012 * v * v), 0.15, { own: 1, rate: 0.85 + 0.03 * v });
    this.heat *= Math.exp(-dt / 5);
    const heat = Math.max(num(st.fight, 0, 1, 0), st.fight == null ? this.heat : 0);
    this.birds(dt, heat, sun, night, rain, snow);
    if (this.musicOn) this.score.tick(dt, heat);
  }
  birds(dt, heat, sun, night, rain, snow) {
    if (heat > 0.25) this.bird = Math.max(this.bird, some(8, 16)); // a fight clears the trees
    this.bird -= dt * (1 - night) * (1 - 0.8 * rain) * (1 - 0.6 * snow);
    if (this.bird < 0) {
      this.bird = some(9, 27);
      const r = Math.random(),
        near = some(0.1, 1) ** 2,
        pan = some(-0.95, 0.95),
        [name, gain] = r < 0.34 ? ['raven', 0.2] : r < 0.66 ? ['chickadee', 0.075] : r < 0.84 ? ['nutcracker', 0.15] : ['flicker', 0.12],
        o = { gain: gain * (0.25 + 0.75 * near), pan, lp: 2600 + 9000 * near, wet: 0.06 + 0.1 * (1 - near), rank: 1, bus: this.place };
      this.shot(name, { ...o, rate: some(0.96, 1.04) });
      // it often calls again, a raven from further along its way
      if (Math.random() < 0.45)
        this.after(some(2.6, 5.5), () =>
          this.shot(name, { ...o, pan: num(pan + (name === 'raven' ? some(-0.5, 0.5) : 0), -1, 1, 0), gain: o.gain * 0.75, rate: some(0.96, 1.04) }),
        );
    }
    this.owl -= dt * night * (1 - rain);
    if (this.owl < 0) {
      this.owl = some(45, 110);
      this.shot('owl', { gain: 0.12, pan: some(-0.9, 0.9), lp: 900, wet: 0.2, rank: 1, bus: this.place });
    }
  }
  // a bed that runs on. It starts when it is first heard and stops when it has been silent for a while
  loop(name, g, tau, { rate = 1, lp = 0, pan = 0, own = 0 } = {}) {
    let b = this.beds[name];
    const t = this.ctx.currentTime;
    if (!b) {
      if (g < 0.0006) return;
      const buf = this.buffer(name, 0);
      if (!buf) return;
      const x = this.ctx,
        src = x.createBufferSource(),
        a = x.createGain();
      src.buffer = buf;
      src.loop = true;
      a.gain.value = 0;
      b = this.beds[name] = { src, a, g: 0, rate: 0, lp: 0, pan: 0, idle: 0 };
      let o = src.connect(a);
      if (lp) {
        b.f = x.createBiquadFilter();
        b.f.type = 'lowpass';
        b.f.Q.value = 0.3;
        b.f.frequency.value = lp;
        o = o.connect(b.f);
      }
      if (name === 'creek' && x.createStereoPanner) o = o.connect((b.p = x.createStereoPanner()));
      o.connect(own ? this.near : this.place);
      src.start(t, Math.random() * buf.duration * 0.8);
    }
    // only touch the machine when something changed
    if (Math.abs(g - b.g) > 0.02 * Math.max(g, b.g) + 0.0001) b.a.gain.setTargetAtTime((b.g = g), t, tau);
    if (Math.abs(rate - b.rate) > 0.008) b.src.playbackRate.setTargetAtTime((b.rate = rate), t, 0.3);
    if (b.f && Math.abs(lp - b.lp) > 0.03 * b.lp) b.f.frequency.setTargetAtTime((b.lp = lp), t, 0.2);
    if (b.p && Math.abs(pan - b.pan) > 0.02) b.p.pan.setTargetAtTime((b.pan = pan), t, 0.15);
    if (g < 0.0006) {
      if (!b.idle) b.idle = t;
      else if (t - b.idle > 6) {
        b.src.stop();
        for (const n of [b.src, b.a, b.f, b.p]) n?.disconnect();
        delete this.beds[name];
      }
    } else b.idle = 0;
  }
  // the valley's answer has to be at the device's own rate
  hollow() {
    const m = this.shelf.store.get('valley:0');
    if (!m) return;
    this.shelf.store.delete('valley:0');
    const sr = this.ctx.sampleRate,
      n = Math.floor((m.ch[0].length * sr) / m.sr) - 2,
      b = this.ctx.createBuffer(2, n, sr);
    m.ch.forEach((c, k) => {
      const d = b.getChannelData(k),
        q = m.sr / sr;
      for (let i = 0; i < n; i++) {
        const p = i * q,
          j = p | 0;
        d[i] = (c[j] + (c[j + 1] - c[j]) * (p - j)) / 32767;
      }
    });
    this.echo.buffer = b;
  }
}
for (const name in BEAST)
  Sound.prototype[name] = function (pan, g, id) {
    this.beast(name, pan, g, id);
  };
// said the short way
Sound.prototype.pop = Sound.prototype.jawPop;
