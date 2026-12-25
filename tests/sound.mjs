// The sound of the game, measured. Nothing here is a listening test.
//   node sound.mjs table [pattern]            every take in Node: length, peak, true peak, loudness, centroid (no browser)
//   node sound.mjs sheet out.png name[:take]… spectrograms of single sounds (LOG=1 for a log scale, TOP=8000, COLS=4)
//   ./slot.sh node sound.mjs desk             the real mixer in a browser: odd arguments before and after start, start-up time, with and without a worker, mute
//   ./slot.sh node sound.mjs game             the real page: loads, plays some seconds, what hear() reads there, what one call costs
//   ./slot.sh node sound.mjs mix [out.png] [out.wav]   two minutes of play through it: peaks, loudness, nodes, clicks. SCENE=2: cars, other animals, courtship
import * as T from './sound-tools.mjs';
import path from 'path';
import fs from 'fs';
const root = path.resolve(import.meta.dirname, '..'),
  [, , mode = 'table', ...rest] = process.argv;
if (mode === 'table' || mode === 'sheet') {
  const { BOOK, make } = await import(path.join(root, 'game/js/book.js'));
  if (mode === 'sheet') {
    const [out, ...names] = rest,
      log = process.env.LOG === '1',
      top = +(process.env.TOP || 8000);
    T.sheet(
      out,
      names.map(s => {
        const [n, i = 0] = s.split(':'),
          m = make(n, +i),
          len = m.ch[0].length / m.sr;
        return { x: m.ch[0], sr: m.sr, name: `${n} #${i}`, top: Math.min(top, m.sr / 2), n: len < 0.7 ? 512 : len > 2.5 ? 2048 : 1024 };
      }),
      { cols: +(process.env.COLS || 4), w: 380, h: 200, log },
    );
  } else {
    const re = new RegExp(rest[0] || '.');
    let ms = 0,
      secs = 0,
      bytes = 0,
      bad = 0;
    const sets = {};
    console.log('sound           takes  rate  length     ms   peak  true  loudest.4s centroid    25%  50%  75%  95% of the energy lies below (Hz)');
    for (const n in BOOK) {
      if (!re.test(n)) continue;
      const b = BOOK[n],
        t0 = performance.now(),
        all = Array.from({ length: b.n }, (_, i) => make(n, i)),
        t = performance.now() - t0,
        x = all[0].ch[0];
      ms += t;
      for (const m of all)
        for (const c of m.ch) {
          secs += c.length / m.sr;
          bytes += c.length * 2;
          sets[b.in || 'always'] = (sets[b.in || 'always'] || 0) + c.length * 2;
          if (c.some(v => !Number.isFinite(v)) || (Math.abs(c[0]) > 1e-3 && !b.loop) || (Math.abs(c.at(-1)) > 1e-3 && !b.loop)) {
            bad++;
            console.log('BAD EDGE OR VALUE', n);
          }
        }
      console.log(
        n.padEnd(15),
        String(b.n).padStart(5),
        String(b.sr).padStart(6),
        (x.length / b.sr).toFixed(2).padStart(6),
        t.toFixed(1).padStart(7),
        T.peak(x).toFixed(2).padStart(6),
        T.truePeak(x.subarray(0, 96000)).toFixed(2).padStart(5),
        T.loud(all[0].ch, b.sr).M.toFixed(1).padStart(10),
        T.centroid(x, b.sr).toFixed(0).padStart(9),
        T.quart(x, b.sr)
          .map(v => String(v).padStart(6))
          .join(''),
      );
    }
    console.log(
      `${Object.keys(BOOK).length} sounds, ${secs.toFixed(0)} s, ${(bytes / 1e6).toFixed(1)} MB packed, made in ${ms.toFixed(0)} ms here, ${bad} bad`,
    );
    console.log(
      'packed, by set (MB):',
      Object.entries(sets)
        .map(([k, v]) => `${k} ${(v / 1e6).toFixed(2)}`)
        .join(', '),
    );
  }
  process.exit(0);
}
const { serve, open, game } = await import('./serve.mjs');
if (mode === 'game') {
  const g = await game({ width: 320, height: 200 });
  const o = await g.p.evaluate(async () => {
    const G = __game,
      s = G.snd;
    G.render = () => {};
    G.play();
    await s.load();
    for (let i = 0; i < 20 && s.ctx.state !== 'running'; i++) await new Promise(r => setTimeout(r, 50));
    let a = 0,
      b = 0;
    G.me.rig.bugle();
    for (let i = 0; i < 240; i++) {
      G.tick(1 / 60);
      let t = performance.now();
      const st = s.hear(G);
      a += performance.now() - t;
      t = performance.now();
      s.tick(1 / 60, st);
      b += performance.now() - t;
      if (i % 6 === 0) await new Promise(r => setTimeout(r, 1));
    }
    const near = { ...s.hear(G) };
    const w = G.world.water;
    let c = null;
    for (let x = -45; x < -20 && !c; x += 0.5) if (w.depth(x, 4) > 0.1) c = x;
    if (c != null) {
      G.me.rig.place(c + 3, 4, 0);
      for (let i = 0; i < 90; i++) {
        G.tick(1 / 60);
        s.tick(1 / 60, s.hear(G));
      }
    }
    return {
      state: s.ctx.state,
      voices: s.voices.length,
      most: s.most,
      beds: Object.keys(s.beds),
      near,
      creek: c,
      atCreek: { ...s.hear(G) },
      packedMB: s.shelf.weight().packed / 1e6,
      openMB: s.shelf.weight().open / 1e6,
      echoMB: ((s.echo.buffer?.length || 0) * 8) / 1e6,
      sets: Object.keys(s.shelf.sets).join(' '),
      hearUs: (a / 240) * 1000,
      tickUs: (b / 240) * 1000,
    };
  });
  console.log(
    JSON.stringify(o, (k, v) => (typeof v === 'number' ? +v.toFixed(2) : v), 1),
    'errors',
    g.errors.length,
    g.errors.slice(0, 3),
  );
  await g.end();
  process.exit(g.errors.length || o.state !== 'running' ? 1 : 0);
}
const s = await serve(),
  { b, p } = await open('about:blank'),
  errors = [];
p.on('pageerror', e => errors.push(e.message));
await p.route('**/game/sound.html*', r =>
  r.fulfill({ contentType: 'text/html', body: `<script type="importmap">{"imports":{"three":"/lib/three.module.js","three/addons/":"/jsm/"}}</script><body>` }),
);
await p.goto(`http://127.0.0.1:${s.port}/game/sound.html?test=1`);
if (mode === 'desk') {
  const quick = await p.evaluate(async () => {
    const { Sound } = await import('./js/audio.js'),
      out = {},
      odd = [
        undefined,
        null,
        NaN,
        Infinity,
        -5,
        0,
        0.5,
        1,
        99,
        'x',
        '',
        true,
        false,
        {},
        [],
        { k: NaN, tired: 'a', long: null },
        'water',
        'nowhere',
        { speed: 9, dist: 20 },
        { gone: 1 },
        { kind: 'wolf', dist: 'q', rpm: -3 },
      ],
      calls = Object.getOwnPropertyNames(Sound.prototype).filter(
        n =>
          !/^(constructor|live|mute|music|start|prepare|load|catchUp|take|buffer|shot|room|sweep|after|loop|hollow|birds|known|blow|dip|far|who|pick|tick|wake|sleep|beast|ahead)$/.test(
            n,
          ),
      );
    out.calls = calls;
    const rest = ms => new Promise(r => setTimeout(r, ms)),
      fuzz = async snd => {
        let n = 0,
          bad = [];
        for (const c of calls) {
          if (snd.ready) await rest(12);
          for (let i = 0; i < 40; i++) {
            const a = Array.from({ length: i % 6 }, () => odd[(Math.random() * odd.length) | 0]);
            try {
              snd[c](...a);
              n++;
            } catch (e) {
              bad.push(c + '(' + a.map(String) + '): ' + e.message);
            }
          }
        }
        for (let i = 0; i < 60; i++) {
          const st = {};
          for (const k of ['gust', 'v', 'pant', 'breath', 'creek', 'creekPan', 'rain', 'snow', 'night', 'stam', 'hp', 'fight', 'sun'])
            if (Math.random() < 0.8) st[k] = odd[(Math.random() * odd.length) | 0];
          try {
            snd.tick(odd[(Math.random() * odd.length) | 0], i ? st : undefined);
            n++;
          } catch (e) {
            bad.push('tick ' + JSON.stringify(st) + e.message);
          }
        }
        return [n, bad.slice(0, 5), bad.length];
      };
    const a = new Sound();
    out.before = await fuzz(a);
    a.mute(false);
    a.music(true);
    const t0 = performance.now();
    a.start();
    out.startMs = performance.now() - t0;
    const t1 = performance.now();
    await a.load();
    out.loadMs = performance.now() - t1;
    out.early = a.shelf.weight();
    // the first howl nobody could have known of: how long until the wolves have a voice
    const t3 = performance.now();
    a.howl(0, 1, 'x');
    while (!a.shelf.store.has('howl:0') && performance.now() - t3 < 5000) await rest(4);
    out.howlMs = performance.now() - t3;
    await a.load(true);
    out.allMs = performance.now() - t3;
    out.all = a.shelf.weight();
    out.takes = a.shelf.store.size;
    await new Promise(r => setTimeout(r, 200));
    out.state = a.ctx.state;
    a.mute('x');
    a.mute(false);
    a.music(0);
    a.music(true);
    out.after = await fuzz(a);
    out.end = a.shelf.weight();
    out.most = a.most;
    out.beds = Object.keys(a.beds).join(' ');
    out.stolen = a.stolen || 0;
    await new Promise(r => setTimeout(r, 120));
    a.mute(true);
    for (let i = 0; i < 60; i++) a.tick(0.016, {});
    await new Promise(r => setTimeout(r, 80));
    out.muted = a.ctx.state;
    a.mute(false);
    await new Promise(r => setTimeout(r, 120));
    out.unmuted = a.ctx.state;
    await a.ctx.close();
    // and without a worker, as in a page that forbids them
    const W = window.Worker;
    window.Worker = class {
      constructor() {
        throw Error('no workers here');
      }
    };
    const c = new Sound(),
      t2 = performance.now();
    await c.load();
    out.noWorkerMs = performance.now() - t2;
    out.noWorker = c.shelf.store.size;
    window.Worker = W;
    return out;
  });
  console.log('methods checked:', quick.calls.join(' '));
  console.log('odd calls before start:', quick.before[0], 'fine,', quick.before[2], 'threw', quick.before[1].join('; '));
  console.log(
    'odd calls while running:',
    quick.after[0],
    'fine,',
    quick.after[2],
    'threw',
    quick.after[1].join('; '),
    '| most nodes',
    quick.most,
    '| stolen',
    quick.stolen,
    '| beds running:',
    quick.beds,
  );
  console.log(
    `start() ${quick.startMs.toFixed(1)} ms, usual sounds from the worker ${quick.loadMs.toFixed(0)} ms, first howl ${quick.howlMs.toFixed(0)} ms after it was called, all the rare ones ${quick.allMs.toFixed(0)} ms; without a worker the usual ones ${quick.noWorkerMs.toFixed(0)} ms (${quick.noWorker}) | context ${quick.state}, muted ${quick.muted}, again ${quick.unmuted}`,
  );
  const mb = w => `${(w.packed / 1e6).toFixed(1)} packed + ${(w.open / 1e6).toFixed(1)} open`;
  console.log(
    `memory in MB: usual sounds ${mb(quick.early)}; everything there is ${mb(quick.all)} (${quick.takes} takes); after all those calls ${mb(quick.end)}`,
  );
  await b.close();
  s.close();
  console.log('page errors:', errors.length, errors.slice(0, 3).join('; '));
  process.exit(quick.before[2] + quick.after[2] + errors.length || !quick.most ? 1 : 0);
}
// ---- two minutes of the game, drawn to a file through the real desk
const scene = fs.readFileSync(path.join(import.meta.dirname, process.env.SCENE === '2' ? 'sound-scene2.js' : 'sound-scene.js'), 'utf8');
const t0 = Date.now();
const run = await p.evaluate(async src => {
  const { Sound } = await import('./js/audio.js'),
    SR = 48000,
    script = new Function('S', src),
    S = { at: [], state: null, secs: 0, parts: [] };
  script(S);
  const ctx = new OfflineAudioContext(2, S.secs * SR, SR),
    snd = new Sound();
  await snd.load(true);
  snd.start(ctx);
  S.at.sort((a, b) => a[0] - b[0]);
  let last = 0,
    k = 0,
    spent = 0,
    ticks = 0,
    heavy = { packed: 0, open: 0 };
  const nodes = [],
    voices = [];
  const frame = t => {
    const q = performance.now();
    while (k < S.at.length && S.at[k][0] <= t) S.at[k++][1](snd);
    snd.tick(t - last || 1 / 60, S.state(t));
    spent += performance.now() - q;
    ticks++;
    last = t;
    nodes.push(snd.used);
    voices.push(snd.voices.length);
    if (ticks % 30 === 0) {
      const w = snd.shelf.weight();
      if (w.packed + w.open > heavy.packed + heavy.open) heavy = w;
    }
  };
  let next = 1 / 60;
  const arm = () => {
    if (next < S.secs - 0.02)
      ctx.suspend(next).then(() => {
        frame(ctx.currentTime);
        next += 1 / 60;
        arm();
        ctx.resume();
      });
  };
  arm();
  frame(0);
  const buf = await ctx.startRendering();
  window.mix = [0, 1].map(c => {
    const d = buf.getChannelData(c),
      o = new Int16Array(d.length);
    for (let i = 0; i < d.length; i++) o[i] = Math.max(-32768, Math.min(32767, Math.round(d[i] * 32767)));
    return new Uint8Array(o.buffer);
  });
  return {
    secs: S.secs,
    parts: S.parts,
    nodes: Math.max(...nodes),
    mean: nodes.reduce((a, b) => a + b) / nodes.length,
    voices: Math.max(...voices),
    stolen: snd.stolen || 0,
    perTick: spent / ticks,
    beds: Object.keys(snd.beds).length,
    heavy,
  };
}, scene);
const chs = [];
for (const c of [0, 1]) {
  const parts = [];
  for (let i = 0; ; i++) {
    const s64 = await p.evaluate(
      ([c, i]) => {
        const N = 3 << 20,
          a = window.mix[c].subarray(i * N, (i + 1) * N);
        let s = '';
        for (let j = 0; j < a.length; j += 32768) s += String.fromCharCode.apply(null, a.subarray(j, j + 32768));
        return btoa(s);
      },
      [c, i],
    );
    if (!s64) break;
    parts.push(Buffer.from(s64, 'base64'));
  }
  const raw = Buffer.concat(parts),
    f = new Float32Array(raw.length / 2);
  for (let i = 0; i < f.length; i++) f[i] = raw.readInt16LE(i * 2) / 32768;
  chs.push(f);
}
await b.close();
s.close();
console.log(
  `scene: ${run.secs} s drawn in ${((Date.now() - t0) / 1000).toFixed(1)} s | most nodes ${run.nodes}, mean ${run.mean.toFixed(1)}, most voices ${run.voices}, stolen ${run.stolen}, beds at the end ${run.beds} | script ${(run.perTick * 1000).toFixed(0)} µs a frame | memory at most ${(run.heavy.packed / 1e6).toFixed(1)} MB packed + ${(run.heavy.open / 1e6).toFixed(1)} open`,
);
console.log('part'.padEnd(26), 'from   to   peak dB  true dB  loudness  loudest .4 s');
const db = v => T.db(v).toFixed(1).padStart(8);
for (const [name, a, z] of [...run.parts, ['everything', 0, run.secs]]) {
  const c = chs.map(x => x.subarray(a * 48000, z * 48000)),
    l = T.loud(c, 48000);
  console.log(
    name.padEnd(26),
    String(a).padStart(4),
    String(z).padStart(4),
    db(Math.max(...c.map(T.peak))),
    db(Math.max(...c.map(T.truePeak))),
    l.I.toFixed(1).padStart(9),
    l.M.toFixed(1).padStart(10),
  );
}
// clicks: a jump between two samples far beyond what the sound around it does
let clicks = 0;
for (const x of chs) {
  let e = 0;
  for (let i = 2; i < x.length; i++) {
    const d = Math.abs(x[i] - 2 * x[i - 1] + x[i - 2]);
    if (d > 0.25 && d > e * 24) clicks++;
    e += (d - e) * 0.002;
  }
}
console.log('lone jumps (clicks):', clicks, '| page errors:', errors.length, errors.slice(0, 3).join('; '));
if (rest[0]) {
  const mono = chs[0].map((v, i) => (v + chs[1][i]) / 2),
    rows = 4,
    n = Math.ceil(run.secs / rows);
  T.sheet(
    rest[0],
    Array.from({ length: rows }, (_, i) => ({
      x: mono.subarray(i * n * 48000, (i + 1) * n * 48000),
      sr: 48000,
      name:
        `${i * n} to ${(i + 1) * n} s: ` +
        run.parts
          .filter(q => q[1] < (i + 1) * n && q[2] > i * n)
          .map(q => q[0] + ' ' + q[1])
          .join(', '),
      top: 14000,
      n: 2048,
      range: 85,
    })),
    { cols: 1, w: 1500, h: 200, log: true },
  );
  if (rest[1]) T.wavWrite(rest[1], chs, 48000);
}
process.exit(errors.length || clicks ? 1 : 0);
