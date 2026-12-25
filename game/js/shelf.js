// The shelf the sounds stand on. It has them made (by a worker, or on the page where workers are forbidden), keeps them small, unpacks the ones
// that are being played and forgets the ones nobody has asked for in a while. A phone gives a page little memory, and most of these sounds
// are rare: wolves, cars, June. Those belong to a set, and a set is made when somebody first needs it, which takes a few tenths of a second.
import { BOOK, make } from './book.js';
import { pack } from './synth.js';

const ROOM = 2.4e6, // bytes of unpacked sounds that may wait for their next use
  IDLE = 150, // seconds until a set nobody uses is thrown out
  key = (n, i) => n + ':' + i;

export class Shelf {
  // first: the names to make first, in order. known(name): what the page knows about a sound and the worker does not. came(name): one more is here
  constructor(first, known, came) {
    this.known = known;
    this.came = came;
    this.store = new Map(); // packed: { sr, ch: [Int16Array] }
    this.open = new Map(); // unpacked: { b, t, bytes }
    this.sets = {}; // the rare ones: { t: when last needed } once they are being made
    this.queue = [];
    this.out = new Map(); // being made right now
    this.time = 0;
    const often = Object.keys(BOOK).filter(n => !BOOK[n].in);
    for (const n of [...first, ...often.filter(n => !first.includes(n))]) this.push(n);
  }
  push(name) {
    for (let i = 0; i < BOOK[name].n; i++) this.queue.push([name, i]);
  }
  get busy() {
    return this.queue.length + this.out.size;
  }
  // a set is needed, now or soon
  want(set) {
    if (!set) return;
    const s = this.sets[set];
    if (s) {
      s.t = this.time;
      return;
    }
    const names = Object.keys(BOOK).filter(n => BOOK[n].in === set);
    if (!names.length) return;
    this.sets[set] = { t: this.time };
    const rest = this.queue;
    this.queue = [];
    names.forEach(n => this.push(n));
    // one take of each first: any of them is better than none
    this.queue.sort((a, b) => a[1] - b[1]);
    this.queue.push(...rest);
    this.run();
  }
  run() {
    if (!this.busy || this.going) return;
    this.going = true;
    clearTimeout(this.nap);
    if (this.alone) return this.here();
    if (this.worker) return this.feed();
    try {
      const w = (this.worker = new Worker(new URL('./book.js', import.meta.url), { type: 'module' }));
      let up = false;
      w.onmessage = e => {
        if (this.worker !== w) return;
        const { name, i, sr, ch } = e.data;
        if (e.data.up) up = true;
        else {
          this.out.delete(key(name, i));
          this.keep(name, i, { sr, ch });
        }
        this.feed();
      };
      const lost = () => {
        // no worker, or it died with something in its hands
        if (this.worker !== w) return;
        w.terminate();
        this.worker = null;
        this.alone = true;
        this.queue.unshift(...this.out.values());
        this.out.clear();
        this.here();
      };
      w.onerror = e => {
        e.preventDefault?.();
        lost();
      };
      w.postMessage({});
      setTimeout(() => up || lost(), 4000);
    } catch {
      this.worker = null;
      this.alone = true;
      this.here();
    }
  }
  feed() {
    while (this.queue.length && this.out.size < 3) {
      const [name, i] = this.queue.shift();
      this.out.set(key(name, i), [name, i]);
      this.worker.postMessage({ name, i, x: this.known(name) });
    }
    if (this.busy) return;
    this.finish();
    // a worker with nothing to do still takes its share of memory
    clearTimeout(this.nap);
    this.nap = setTimeout(() => {
      if (this.busy) return;
      this.worker?.terminate();
      this.worker = null;
    }, 8000);
  }
  here() {
    const one = () => {
      const [n, i] = this.queue.shift() || [];
      if (!n) return this.finish();
      const m = make(n, i, this.known(n));
      this.keep(n, i, { sr: m.sr, ch: m.ch.map(pack) });
      setTimeout(one, this.gentle ? 40 : 0);
    };
    setTimeout(one, 0);
  }
  keep(name, i, m) {
    const set = BOOK[name].in;
    if (set && !this.sets[set]) return; // thrown out again before it was finished
    this.store.set(key(name, i), m);
    this.came(name);
  }
  finish() {
    this.going = false;
    this.done?.();
    this.done = null;
  }
  // for tests: everything asked for is made before going on
  load(all) {
    if (all) for (const n in BOOK) this.want(BOOK[n].in);
    this.run();
    return this.busy ? new Promise(r => (this.done = r)) : Promise.resolve();
  }
  // one take, ready to play, or nothing yet
  get(ctx, name, i) {
    const k = key(name, i),
      o = this.open.get(k);
    if (o) {
      o.t = this.time;
      return o.b;
    }
    const m = this.store.get(k);
    if (!m) return null;
    const n = m.ch[0].length,
      b = ctx.createBuffer(m.ch.length, n, m.sr);
    m.ch.forEach((c, j) => {
      const d = b.getChannelData(j);
      for (let q = 0; q < n; q++) d[q] = c[q] / 32767;
    });
    this.open.set(k, { b, name, t: this.time, bytes: n * 4 * m.ch.length });
    return b;
  }
  // now and then: put back what has not been played for a while, the longest unused first. held(name): it is running
  tidy(time, held) {
    this.time = time;
    let sum = 0;
    const idle = [];
    for (const [k, o] of this.open) {
      if (held(o.name)) {
        o.t = time;
        continue;
      }
      sum += o.bytes;
      if (time - o.t > 3) idle.push([k, o]);
    }
    if (sum > ROOM) {
      idle.sort((a, b) => a[1].t - b[1].t);
      for (const [k, o] of idle) {
        if (sum < ROOM * 0.7) break;
        this.open.delete(k);
        sum -= o.bytes;
      }
    }
    for (const set in this.sets) {
      if (time - this.sets[set].t < IDLE || this.busy) continue;
      delete this.sets[set];
      for (const n in BOOK)
        if (BOOK[n].in === set)
          for (let i = 0; i < BOOK[n].n; i++) {
            this.store.delete(key(n, i));
            this.open.delete(key(n, i));
          }
    }
  }
  // bytes held, packed and unpacked
  weight() {
    let packed = 0,
      open = 0;
    for (const m of this.store.values()) for (const c of m.ch) packed += c.byteLength;
    for (const o of this.open.values()) open += o.bytes;
    return { packed, open };
  }
}
