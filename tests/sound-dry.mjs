// The mixer without a browser: a stand-in audio device that only counts. Every call with odd arguments, two passing cars, a pack of wolves,
// rare sets made on demand and thrown out again. Seconds, no slot needed.   node sound-dry.mjs
import path from 'path';
const root = path.resolve(import.meta.dirname, '..');
let made = 0,
  gone = 0;
const bad = [];
const param = (value = 1) => {
  const p = { value, was: [] };
  p.setTargetAtTime = (v, t, k) => {
    if (![v, t, k].every(Number.isFinite)) bad.push(`setTargetAtTime ${v} ${t} ${k}`);
    p.value = v;
  };
  p.cancelScheduledValues = () => {};
  return p;
};
class Fake {
  constructor() {
    this.sampleRate = 48000;
    this.state = 'running';
    this.currentTime = 0;
    this.destination = {};
    for (const n of ['Gain', 'BiquadFilter', 'StereoPanner', 'WaveShaper', 'Convolver', 'DynamicsCompressor', 'BufferSource'])
      this['create' + n] = () => {
        made++;
        const o = { connect: x => x, disconnect: () => gone++, start() {}, stop() {} };
        for (const k of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) o[k] = param();
        return o;
      };
  }
  createBuffer(ch, n, sr) {
    if (!(n > 0) || !(sr >= 8000 && sr <= 96000)) bad.push(`createBuffer ${ch} ${n} ${sr}`);
    const c = Array.from({ length: ch }, () => new Float32Array(n));
    return { duration: n / sr, length: n, getChannelData: k => c[k] };
  }
  resume() {
    this.state = 'running';
    return Promise.resolve();
  }
  suspend() {
    this.state = 'suspended';
    return Promise.resolve();
  }
}
globalThis.location = { search: '?test' };
const { register } = await import('node:module');
if (process.env.LANE) register?.('./three-hook.mjs', import.meta.url);
const { Sound } = await import(path.join(root, 'game/js/audio.js'));
const odd = [undefined, null, NaN, Infinity, -5, 0, 0.5, 1, 99, 'x', '', true, false, {}, [], { k: NaN, tired: 'a', long: null }, 'water', { speed: 9, dist: 20 }, { gone: 1 }, { kind: 'wolf', dist: 'q', rpm: -3 }]; // prettier-ignore
const any = () => odd[(Math.random() * odd.length) | 0];
const inner = /^(constructor|live|mute|music|start|prepare|load|catchUp|take|buffer|shot|room|sweep|after|loop|hollow|birds|known|blow|dip|far|who|pick|tick|wake|sleep|beast|ahead)$/; // prettier-ignore
const calls = Object.getOwnPropertyNames(Sound.prototype).filter(n => !inner.test(n));
const s = new Sound();
let n = 0,
  threw = [];
const fuzz = () => {
  for (const c of calls)
    for (let i = 0; i < 50; i++) {
      const a = Array.from({ length: i % 6 }, any);
      n++;
      try {
        s[c](...a);
      } catch (e) {
        threw.push(c + ': ' + e.message);
      }
      if (s.ctx) s.ctx.currentTime += 0.003;
    }
};
fuzz();
console.log('before start:', n, 'calls,', threw.length, 'threw', [...new Set(threw)].slice(0, 6).join(' | '));
const t0 = performance.now();
s.start(new Fake());
await s.load();
const mb = () => {
  const w = s.shelf.weight();
  return `${(w.packed / 1e6).toFixed(1)} packed + ${(w.open / 1e6).toFixed(1)} open MB, sets: ${Object.keys(s.shelf.sets).join(' ') || 'none'}`;
};
console.log('usual sounds in', (performance.now() - t0).toFixed(0), 'ms:', mb());
const run = async (secs, f, st = {}) => {
  for (let k = 0; k < secs * 60; k++) {
    s.ctx.currentTime += 1 / 60;
    f?.(k / 60, k);
    s.tick(1 / 60, st);
    if (k % 30 === 0) await new Promise(r => setTimeout(r, 0));
  }
};
// a car comes and goes; what its pitch and gears do
const seen = [];
s.want('car');
await s.load();
await run(12, t => {
  const x = (t - 6) * 14;
  for (const [id, dx, kind] of [
    ['a', 0, 'pickup'],
    ['b', 40, 'truck'],
    ['c', 300, 'suv'],
  ])
    s.car(id, { speed: 14, dist: Math.hypot(x + dx, 7), pan: Math.sign(x), kind });
  const c = s.road.cars.get('a');
  if (c && Math.abs((t * 2) % 1) < 0.017) seen.push(`${(343 / (343 + c.near)).toFixed(3)}/${c.rpm.toFixed(0)}`);
});
console.log('passing at 14 m/s, pitch factor/turns:', seen.join(' '), '| cars at once', s.road.cars.size);
await run(2);
console.log('a second after nobody mentions them:', s.road.cars.size);
threw = [];
n = 0;
fuzz();
console.log('running:', n, 'calls,', threw.length, 'threw', [...new Set(threw)].slice(0, 6).join(' | '));
await s.load(true);
await run(10);
console.log('with everything made:', mb());
for (const w of [1, 2, 3]) s.howl(0, 1, { w });
await run(6);
await run(200);
console.log('three and a half quiet minutes later:', mb());
await run(1);
console.log('nodes in use', s.used, 'most', s.most, '| impossible values', bad.length, [...new Set(bad)].slice(0, 4).join(' | '));
process.exit(threw.length || bad.length ? 1 : 0);
