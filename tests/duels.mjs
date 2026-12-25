// node --no-warnings --import ./fight-hook.mjs duels.mjs <out.png> [scene...]: two bulls together, one row from the side and one from above.
// scenes: clash (both charge, antlers lock, the player wins the contest), parry, pass (a charge let past and punished from the side), death
import { arena, seed } from './arena.mjs';
import { Sheet, elk } from './draw.mjs';
const [, , out = 'duels.png', ...only] = process.argv,
  PI = Math.PI,
  N = 8;
const charge = b => (b.e.rig.attack({ kind: 'charge' }), (b.e.rig.charge = b.e.rig.aim = true));
const scenes = {
  clash: {
    from: 'hit it',
    T: [0, 0.25, 0.6, 1.2, 2, 2.8, 3.6, 4.2],
    start: G => (G.on('lock', () => (G.zero = G.time - 0.1)), charge(G.bulls[0]), G.rival.player('attack')),
    step: G => {
      const K = G.rival.lock;
      if (K && K.beat > (K.window[0] + K.window[1]) / 2 && !G.pushed) (G.pushed = true), G.rival.player('attack', { side: K.side });
      if (K && K.beat < 0.3) G.pushed = false;
    },
  },
  parry: {
    T: [-0.35, -0.1, 0.05, 0.2, 0.4, 0.7, 1, 1.4],
    start: G => (G.on('parry', () => (G.zero = G.time)), charge(G.bulls[0])),
    step: G => {
      const T = G.rival.tell(G.bulls[0]);
      if (T && T.eta < 0.1 && !G.met) (G.met = true), G.rival.player('attack');
    },
  },
  pass: {
    T: [0.05, 0.3, 0.55, 0.75, 0.95, 1.15, 1.35, 1.7],
    start: G => (G.on('dodge', () => (G.zero = G.time)), charge(G.bulls[0])),
    step: G => {
      const b = G.bulls[0],
        T = G.rival.tell(b);
      if (T && T.eta < 0.42 && !G.out) (G.out = true), G.rival.player('dodge', { side: 1 });
      if (b.stagger > 0) G.late ??= G.time + 0.4;
      if (G.time > G.late && !G.me.rig.mode && !G.paid) (G.paid = true), G.rival.player('right', { side: -1 });
    },
  },
  death: {
    T: [-0.1, 0.15, 0.4, 0.8, 1.2, 1.7, 2.3, 3.2],
    start: G => (
      G.on('down', () => (G.zero = G.time)),
      (G.bulls[0].hp = 6),
      G.drive.set(G.bulls[0], () => ({ dir: null, speed: 0 })),
      G.bulls[0].e.rig.place(0, 3.3, PI / 2),
      G.rival.player('gore')
    ),
    step() {},
  },
};
const S = new Sheet(N, 330, 250);
for (const [n, D] of Object.entries(scenes)) {
  if (only.length && !only.includes(n)) continue;
  // the moment it happens is only known afterwards: once to find it, then once for each view
  let zero = null;
  for (const view of ['', 'side', 'above']) {
    seed(3);
    const G = arena({ bulls: [{ x: 0.1, z: 9, yaw: PI, scale: 0.94 }] }),
      b = G.bulls[0];
    b.mode = 'fight';
    b.anger = 1;
    G.zero = null;
    let k = 0;
    G.after = () => {
      if (!view || zero == null || k >= N || G.time < zero + D.T[k]) return;
      const a = G.me.rig.pos,
        q = b.e.rig.pos,
        c = [(a.x + q.x * b.s) / 2, 0.95, (a.z + q.z * b.s) / 2];
      S.shot([elk(G.me.rig), elk(b.e.rig, { scale: b.s, tint: [1.15, 0.95, 0.8] })], {
        at: c,
        dist: view === 'side' ? 7.6 : 7,
        yaw: view === 'side' ? 1.45 : 1.57,
        up: view === 'side' ? 0.5 : 11,
        fov: 36,
        label: view === 'side' ? `${n} ${D.T[k].toFixed(2)}` : 'above',
      });
      k++;
    };
    G.run(9, t => {
      if (t > 0.05 && !G.did) (G.did = true), D.start(G);
      G.pl.hp = 100;
      D.step(G);
      if (view && k >= N) return 'stop';
      if (!view && G.zero != null) return 'stop';
    });
    if (!view) zero = G.zero;
    if (zero == null) console.log(n, 'did not happen');
  }
}
S.save(out);
