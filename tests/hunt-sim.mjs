// Hunts without pictures: the real herd, the real fights, the real pack, and a player who is only a few rules long.
//   LANE=hunters ALSO=… node --no-warnings --import ./herd-hook.mjs hunt-sim.mjs [level 0|1|2] [first seed] [how many] [player|calf|open]
// `player`: he starts out limping and is what they want. `calf`: they go for a calf and he stands by it. `open`: they choose.
// env BOT=good|poor|none|run (reacts after .3 s, after .65 s, stands there, runs until he is out of breath), V=1 prints every event, LONG=seconds, HZ (30: twice as fast
// as the game's 60 and the fights come out the same), HERD=how many elk stay besides him (4: the rest only cost time)
(globalThis.document ??= {}).createElement ??= () => ({ getContext: () => null });
const { sim } = await import('./herd-sim.mjs');
const [, , LEVEL = 1, FIRST = 1, MANY = 3, WHAT = 'player'] = process.argv,
  HZ = +(process.env.HZ || 30),
  BOT = process.env.BOT || 'good',
  LAG = { good: 0.3, poor: 0.65, none: 99, run: 99 }[BOT],
  all = [];
for (let seed = +FIRST; seed < +FIRST + +MANY; seed++) all.push(await hunt(seed));
const n = all.length,
  avg = f => all.reduce((a, b) => a + f(b), 0) / n;
console.log(
  `level ${LEVEL} ${WHAT} ${BOT}: stood ${all.filter(a => !a.dead).length}/${n}, driven off ${all.filter(a => a.end === 'driven').length}, ` +
    `${avg(a => a.T).toFixed(0)} s on average, bites ${avg(a => a.bites).toFixed(1)}, his hits ${avg(a => a.hits).toFixed(1)}, health left ${avg(a => a.hp).toFixed(0)}, ` +
    `most at once ${Math.max(...all.map(a => a.most))}, shortest warning ${Math.min(...all.map(a => a.warn)).toFixed(2)} s, pack costs ${avg(a => a.ms).toFixed(3)} ms a frame`,
);

async function hunt(seed) {
  let W,
    ms = 0,
    frames = 0;
  const s = await sim({
    seed: seed * 977 + 5,
    hz: HZ,
    bones: false,
    also: {
      wild: async (G, load) => {
        G.level = +LEVEL;
        G.world.now = { hour: 18.5, snow: 0 };
        const { makeWolves } = await load('js/wolf.js');
        G.wild = { all: [], foes: () => W.all.filter(h => !h.away && !h.dead), calm() {} };
        W = makeWolves(G);
        await W.ready;
        G.wild.all = W.all;
        for (const h of W.all) h.e.finish = () => {}; // nobody looks: no bones
        const wrestle = G.rival.wrestle,
          mine = G.herd.mine,
          timed = f => {
            const t = process.threadCpuUsage(); // the box is busy: a clock on the wall would measure the neighbours
            f();
            const u = process.threadCpuUsage(t);
            ms += (u.user + u.system) / 1000;
          };
        G.rival.wrestle = dt => (timed(() => W.update(dt)), wrestle(dt));
        G.herd.mine = dt => (timed(() => W.finish(dt)), mine(dt));
      },
    },
  });
  const { G } = s,
    me = G.pl,
    r = me.e.rig,
    X = h => h.e.rig.pos.x * h.s,
    Z = h => h.e.rig.pos.z * h.s,
    dist = (a, b) => Math.hypot(X(a) - X(b), Z(a) - Z(b)),
    wrap = a => Math.atan2(Math.sin(a), Math.cos(a)),
    st = { bites: 0, hits: 0, most: 0, warn: 9, tells: 0, end: '', T: 0 };
  let seen = null,
    tired = false,
    seenT = 0,
    calf = null;
  // only the elk close to the fight: the calf's mother, a few cows
  G.scene.updateMatrixWorld(true);
  const keep = G.all.filter(h => !h.bull).slice(0, +(process.env.HERD || 4));
  for (const list of [G.all, G.every]) for (let i = list.length; i--; ) if (list[i] !== me && !keep.includes(list[i])) list.splice(i, 1);
  keep.forEach((h, i) => h.e.rig.place((-5 - 2.4 * (i % 2)) / h.s, (-6 - 2.2 * i) / h.s, i));
  if (WHAT === 'calf') {
    calf = keep[0]; // a small cow is told she is one
    calf.calf = true;
    calf.hp = calf.max = 40;
  }
  const told = new Map();
  G.on('tell', e => {
    st.tells++;
    told.set(e.who, G.time);
    if (e.to === me && !seen) (seen = e.who), (seenT = G.time + LAG);
  });
  G.on('hit', e => {
    if (e.by?.kind === 'wolf') {
      st.bites++;
      if (told.has(e.by)) st.warn = Math.min(st.warn, G.time - told.get(e.by));
    }
    if (e.to?.kind === 'wolf') st.hits++;
    if (process.env.V)
      console.log(
        G.time.toFixed(1),
        'hit',
        e.by?.look || (e.by?.me ? 'player' : 'elk'),
        '->',
        e.to.look || (e.to.me ? 'player' : 'elk'),
        e.dmg?.toFixed(1),
        e.kind || '',
        'hp',
        e.to.hp.toFixed(0),
        'heart',
        W.heart.toFixed(1),
      );
  });
  G.on('driven', () => (st.end = 'driven'));
  if (WHAT === 'player') {
    me.hp = 80;
    if (r.hurt) r.hurt.lh = 0.3;
  }
  // what a person would do: face the one that growls, thrust when it is before him, step towards the nearest one otherwise
  G.auto = () => {
    const near = W.all.filter(h => !h.away && !h.dead).sort((a, b) => dist(a, me) - dist(b, me));
    if (!near.length || BOT === 'none') return { dir: null, speed: 0 };
    if (BOT === 'run') {
      tired = me.stam < 0.08 ? true : me.stam > 0.6 ? false : tired;
      // a wide round through the open; further out are the trees
      const x = X(me),
        z = Z(me),
        l = Math.hypot(x, z) || 1;
      return { dir: Math.atan2(x, z) + 1.57 + Math.max(-1, Math.min(1, (l - 34) / 14)), speed: tired ? 1.7 : 10.8 };
    }
    if (seen && (seen.dead || seen.away || seen.fear > 0 || dist(seen, me) > 9 || G.time - seenT > 2.2)) seen = null;
    const to = seen && G.time > seenT ? seen : near[0],
      a = Math.atan2(X(to) - X(me), Z(to) - Z(me)),
      off = wrap(a - r.yaw);
    if (WHAT === 'calf' && calf && dist(calf, me) > 4) return { dir: Math.atan2(X(calf) - X(me), Z(calf) - Z(me)), speed: 4.3 };
    if (dist(to, me) < 3.6 && Math.abs(off) < 0.7 && !r.mode && me.stam > 0.25 && Math.random() < (BOT === 'good' ? 6 : 2.5) / HZ) G.rival.player('attack');
    if (dist(to, me) > 9) return { dir: null, speed: 0 };
    return { dir: a, speed: Math.abs(off) > 0.4 ? 1.2 : 0.9, face: Math.abs(off) < 1.4 ? a : null };
  };
  W.send({ n: +LEVEL ? 4 : 3, from: { x: 26, z: 18 }, target: WHAT === 'player' ? 'player' : WHAT === 'calf' ? calf : null, mood: 'hunt' });
  let last = '';
  const flips = [];
  s.go(+(process.env.LONG || 240), () => {
    const at = W.all.filter(h => h.do && (h.do.k === 'dash' || h.do.k === 'jaws')).length;
    st.most = Math.max(st.most, at);
    if (W.phase !== last) flips.push(`${G.time.toFixed(0)}:${(last = W.phase)}`);
    frames++;
    if (process.env.JAWS && frames % 3 === 0)
      for (const h of W.all)
        if (!h.away && h.do && /dash|jaws/.test(h.do.k)) {
          const q = h.e.rig,
            m = q.muzzle((s.tip ??= q.pos.clone())).multiplyScalar(h.s),
            a = wrap(Math.atan2(X(h) - X(me), Z(h) - Z(me)) - r.yaw);
          console.log(
            `${G.time.toFixed(2)} ${h.look} ${h.do.k} ${h.do.t.toFixed(2)} ${q.mode || '-'}/${q.t?.toFixed(2)} v ${(q.v * h.s * h.pace).toFixed(1)} he ${r.v.toFixed(1)} apart ${dist(h, me).toFixed(2)} at ${((a * 180) / 3.1416).toFixed(0)}° teeth to skin ${G.contacts.form(me).depth(m.x, m.y, m.z, 127, {}).toFixed(2)} ${h.do.where || ''}`,
          );
        }
    if (process.env.TRACE && frames % HZ === 0)
      console.log(
        G.time.toFixed(0),
        W.phase,
        'he',
        (r.v || 0).toFixed(1),
        'breath',
        me.stam.toFixed(2),
        W.all
          .filter(h => !h.away)
          .map(h => `${dist(h, me).toFixed(1)}m ${(h.e.rig.v * h.s * h.pace).toFixed(1)}m/s ${h.do?.k || (h.fear > 0 ? 'fear' : '-')}${h.quit ? ' quit' : ''}`)
          .join(' | '),
        'heart',
        W.heart.toFixed(1),
      );
    st.T = G.time;
    return me.dead || W.phase === 'away' || W.phase === 'leave';
  });
  Object.assign(st, { dead: me.dead, hp: me.hp, ms: ms / frames, end: st.end || W.why || W.phase });
  console.log(
    `  seed ${seed} ${st.dead ? 'KILLED' : 'stood '} ${st.T.toFixed(0)} s, ${st.end}, bites ${st.bites}/${st.tells} tells, his hits ${st.hits}, hp ${me.hp.toFixed(0)}, wolves ${W.all.map(h => (h.away ? '-' : h.hp.toFixed(0))).join('/')}  ${flips.join(' ')}`,
  );
  return st;
}
