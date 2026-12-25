// What the acts, the face and the body cost per animal and tick: LANE=… node --no-warnings --expose-gc --import ./three-hook.mjs cost-acts.mjs [case …]
// Processor time of this process (not the clock on the wall), the same animal with and without them, taken in turns; and the bytes they leave behind.
// The middle of many short rounds counts. ALL=1: who leaves the bytes, over all files. FAR=1: as an animal far away. GROUND=hills: on uneven ground.
import { rig, seed, flat, hills } from './rig.mjs';
import inspector from 'inspector';
const STILL = { dir: null, speed: 0 },
  go = v => ({ dir: 0, speed: v }),
  ground = process.env.GROUND === 'hills' ? hills : flat,
  hz = 60;
// [name, act, options, seconds until it is in full swing, input]
const C = [
  ['stand', null, {}, 1, STILL],
  ['graze', 'graze', {}, 3, STILL],
  ['drink', 'drink', {}, 3, STILL],
  ['rest', 'lie', {}, 12, STILL],
  ['sleep', 'sleep', { time: 1e9 }, 16, STILL],
  ['shake', 'shake', {}, 0.5, STILL],
  ['neck', 'scratch', { part: 'neck' }, 1.2, STILL],
  ['rub', 'rub', { time: 1e9 }, 3, STILL],
  ['nuzzle', 'nuzzle', { x: 0.4, y: 1, z: 1.65 }, 2, STILL],
  ['walk', null, {}, 2, go(1.6)],
  ['gallop', null, {}, 3, go(11)],
];
const make = ([, act, o, warm, inp]) => {
  seed(4);
  const r = rig({ ground });
  r.far = !!process.env.FAR;
  const tick = n => {
    for (let i = 0; i < n; i++) {
      if (act && !r.acts.name) r.act(act, o);
      r.update(1 / hz, inp);
      r.events.length = 0;
    }
  };
  tick(warm * hz);
  return { r, tick };
};
const none = () => {};
const mid = a => a.sort((x, y) => x - y)[a.length >> 1];
for (const c of C) {
  if (process.argv.length > 2 && !process.argv.includes(c[0])) continue;
  // the bare one keeps the pose it was in when its acts and its face were taken away
  const A = make(c),
    B = make(c);
  Object.assign(B.r.acts, { steer: none, pose: none, trunk: none, settle: none, start: none });
  B.r.face.solve = none;
  const N = 120,
    a = [],
    d = [],
    cpu = process.threadCpuUsage?.bind(process) || process.cpuUsage.bind(process);
  // until the engine has compiled all of it for good
  for (let i = 0; i < 16; i++) A.tick(500), B.tick(500);
  const time = X => {
    const t = cpu();
    X.tick(N);
    const u = cpu(t);
    return (u.user + u.system) / N;
  };
  const end = performance.now() + (+process.env.SEC || 4) * 1000;
  while (performance.now() < end || a.length < 15) {
    // one after the other, so that both had the same share of a busy machine
    const x = time(A),
      y = time(B);
    a.push(x);
    d.push(x - y);
  }
  // bytes: everything the engine hands out during so many ticks, whether it is collected again or not
  const s = new inspector.Session();
  s.connect();
  const post = (m, p) => new Promise((ok, no) => s.post(m, p, (e, r) => (e ? no(e) : ok(r))));
  const bytes = async X => {
    await post('HeapProfiler.startSampling', { samplingInterval: 512, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
    const M = 2000;
    X.tick(M);
    const { profile } = await post('HeapProfiler.stopSampling');
    let sum = 0;
    const mine = new Map();
    const walk = q => {
      if (/^file/.test(q.callFrame.url)) sum += q.selfSize;
      if (process.env.ALL ? /^file/.test(q.callFrame.url) : /elk-(acts|body|face|touch)/.test(q.callFrame.url)) {
        const { url, lineNumber, functionName } = q.callFrame,
          name = `${url.match(/([\w.-]+)\.m?js$/)[1].replace('elk-', '')}:${lineNumber + 1} ${functionName}`;
        mine.set(name, (mine.get(name) || 0) + q.selfSize);
      }
      q.children.forEach(walk);
    };
    walk(profile.head);
    return { all: sum / M, mine: [...mine].map(([k, v]) => [k, v / M]).sort((x, y) => y[1] - x[1]) };
  };
  const h = await bytes(A);
  s.disconnect();
  const own = h.mine.reduce((x, y) => x + y[1], 0);
  console.log(
    c[0].padEnd(7),
    `mine ${mid(d).toFixed(1).padStart(5)} µs of ${mid(a).toFixed(1).padStart(5)}`,
    `| mine ${own.toFixed(0).padStart(5)} bytes a tick of ${h.all.toFixed(0)}`,
    '|',
    h.mine
      .slice(0, process.env.ALL ? 14 : 6)
      .map(([k, v]) => k + ' ' + v.toFixed(0))
      .join(', '),
  );
}
