// The moments of the season that belong to somebody else: cars on the track, a wolf pack, a bear at a carcass, deer, a bison. Each has
// something to win, something to lose and more than one way to do it, and each is left out (when) while the one it is about is not there.
import { clamp, wrap } from './elk-math.js';
import { X, Z, gap, own } from './roles.js';

const ease = c => c.G.level ?? 1,
  west = (c, h) => X(h) - c.G.roadX(Z(h)), // metres from the middle of the track, negative on the side of the meadow
  // everybody whole again and round one place, for another try
  gather = (c, list, x, z, r = 5) =>
    list.forEach((h, i) => {
      const a = i * 2.4 + 0.7;
      c.cast.place(h, x + Math.sin(a) * r * (0.5 + 0.12 * i), z + Math.cos(a) * r * (0.5 + 0.12 * i));
      Object.assign(h, { lord: c.pl, tail: null, doubt: 0, drift: null });
    });

// ---- the track. Cows follow him over it, and cars come. Most drivers brake for an elk in the road; one kind does not look

const DRIVERS = [
  { kind: 'hatch', who: 'hurry', dir: -1, say: 'A fast one that does not look. Let it pass' },
  { kind: 'pickup', who: 'farmer', dir: 1, say: 'This one is careful. Stand in its way in good time and it waits' },
  { kind: 'suv', who: 'hurry', dir: 1, say: 'Another fast one. Let it pass' },
  { kind: 'camper', who: 'tourist', dir: -1, say: 'A slow one. It stops for anybody on the road' },
];
export const cars = c => Object.keys(c.G.traffic?.pool || {}).length > 2;
const over = (c, h) => west(c, h) < -4.6;
export const ROAD = {
  id: 'road',
  when: c => c.m.road,
  goal(c) {
    const v = c.v;
    if (v.waits) return 'The car waits for you. Bring them across';
    if (v.car && v.eta < 8) return v.car.who === 'hurry' ? 'Let this one pass. Stand, and they stand' : 'A car is coming. Stand in its way, or let it pass';
    return over(c, c.pl) && v.over < v.all ? 'Call the others over' : 'Lead them across the road';
  },
  spot: c => ({ x: c.G.roadX(6) - 21, z: 6 }),
  n: c => [c.v.over || 0, c.v.all || 0],
  risk: c => c.v.k || null,
  hint: '{bugle} calls them after you. They wait for a gap, and cross when a car stands',
  why: 'A car is heavier than any bull.',
  from: c => [c.G.roadX(10) + 14, 10, -1.6],
  hp: 0.85,
  enter(c) {
    const l = (c.m.crossing ??= own(c));
    if (c.retry) gather(c, l, c.G.roadX(10) + 17, 11);
    Object.assign(c.v, { i: 0, w: 0.4, over: 0, all: l.length, k: 0, eta: 99 });
    c.cast.follow(l, 4);
  },
  tick(c, dt) {
    const { G, v, S } = c,
      T = G.traffic,
      z = c.r.pos.z;
    v.car = null;
    v.eta = 99;
    v.waits = false;
    for (const q of T.cars) {
      if (q === G.car || !q.at) continue;
      const d = (z - q.at.z) * q.dir,
        s = Math.abs(q.v);
      if (s < 0.6) v.waits ||= Math.abs(d) < 26;
      else if (d > -4 && d / s < v.eta) (v.eta = d / s), (v.car = q);
    }
    if (v.car && v.eta < 11) {
      const p = v.car.group.position;
      S.calls = [Object.assign((v.at ??= {}), { x: p.x, z: p.z })];
    } else if (S.calls.length) S.calls = [];
    // one after the other, with time to cross in between
    if (!v.car && !v.waits && (v.w -= dt) < 0) {
      const o = DRIVERS[v.i++ % DRIVERS.length];
      if (T.pool[o.kind]) T.call(o.kind, { who: o.who, dir: o.dir });
      v.say = o.say;
      // a whole herd needs its time to get over: after the first minute the road gets quieter
      v.w = [12, 9, 7][ease(c)] * (c.t > 60 ? 2 : 1);
    }
    v.k = T.danger(X(c.pl), Z(c.pl))?.k || 0;
    v.over = 0;
    for (const h of own(c)) {
      if (over(c, h)) v.over++;
      v.k = Math.max(v.k, T.danger(X(h), Z(h))?.k || 0);
    }
    if (v.hit) return false;
    return v.over >= v.all && over(c, c.pl);
  },
  on: {
    carcoming(c) {
      if (c.v.say) c.say(c.v.say, 5);
      c.v.say = null;
    },
    carhit(c, d) {
      if (d.pw > 0.25 && d.by !== c.pl && c.m.crossing.includes(d.by)) c.v.hit ??= c.t;
    },
  },
  fail: c => (c.v.hit && c.t > c.v.hit + 1.3 ? ['A car has hit one of them', 'Let the fast ones pass. The others wait for you.'] : null),
  mercy: 200,
};

// ---- a pack that has followed the tracks in the snow. They want the one that limps; the closer the herd stands, the sooner they give up

export const wolves = c => (c.G.wild?.wolves?.all?.length || 0) > 2;
export const WOLVES = {
  id: 'wolves',
  hunters: true,
  when: wolves,
  mood: 'tension',
  goal(c) {
    const { v } = c,
      W = c.G.wild.wolves;
    if (v.end) return 'Look round for them';
    if (W.target === c.pl) return 'They have turned on you. Keep your head towards them';
    if (c.d(v.her) > 7.5) return 'Go to the one that limps';
    return W.phase === 'ring' ? 'Stand by her. Turn to the one that crouches' : 'Stand by her, and let them see your antlers';
  },
  spot: c => (c.d(c.v.her) > 7.5 ? { x: X(c.v.her), z: Z(c.v.her) } : null),
  k: c => (c.v.heart ? 1 - clamp(c.G.wild.wolves.heart / c.v.heart, 0, 1) : 0),
  risk: c => (c.v.heart ? clamp(1.15 * (1 - c.v.her.hp / c.v.her.max), 0, 1) || null : null),
  hint: 'Where you stand the herd stands. Wolves leave a herd alone that keeps together',
  why: 'Alone you are only meat. Stand among the others.',
  hp: 0.85,
  enter(c) {
    const l = own(c).sort((a, b) => c.d(b) - c.d(a));
    if (c.retry && c.m.pack) gather(c, c.m.pack, c.r.pos.x + 5, c.r.pos.z + 4, 6);
    else c.m.pack = l;
    const her = (c.v.her = c.m.weak ??= l[0]);
    if (her.e.rig.hurt) her.e.rig.hurt.lh = 0.55;
    c.cast.follow(
      c.m.pack.filter(h => h !== her),
      3,
    );
    c.cast.stand(her, c.pl);
    c.sky('wolves', 16);
    c.say('One of them limps, and can’t go on', 5);
  },
  tick(c) {
    const { v, G } = c,
      W = G.wild.wolves,
      her = v.her;
    if (!v.howl && c.t > 3.2) {
      // out of the trees he has just left, behind his back
      const a = Math.atan2(-c.r.pos.x, -c.r.pos.z) + (G.view.yaw % 1) - 0.5,
        far = d => G.herd.nav.free(c.r.pos.x + Math.sin(a) * d, c.r.pos.z + Math.cos(a) * d);
      v.howl = far(46);
      howl(c, v.howl.x, v.howl.z, 'Wolves. They have followed your tracks');
    }
    if (!v.sent && c.t > 5.5) {
      v.sent = true;
      W.send({ n: 3 + ease(c), target: her, mood: 'hunt', from: v.howl });
      v.heart = W.heart;
    }
    // near him they stand their ground, and stand close. Alone they run, and that is what the pack is waiting for
    for (const h of c.m.pack)
      if (h.mode === 'flee' && c.d(h) < 10) {
        h.mode = 'graze';
        h.t = 0;
      }
    if (!v.sent) return false;
    if (/leave|away/.test(W.phase) && !v.lost) {
      if (!v.end) {
        v.end = c.t;
        S_calls(c);
        if (her.e.rig.hurt) her.e.rig.hurt.lh = 0.2;
        c.say(c.n.driven ? 'They have had enough' : 'They turn away', 4);
      }
      return c.t > v.end + 3;
    }
    if (W.phase === 'close') {
      // the first one is seen between the trees long before it is here
      const f = W.all.find(h => !h.away && !h.dead);
      if (f) c.S.calls = [Object.assign((v.at ??= {}), { x: X(f), z: Z(f) })];
      if (f && !v.near && c.d(f) < 30) {
        v.near = true;
        c.say(`${['No', 'One', 'Two', 'Three', 'Four', 'Five'][3 + ease(c)]} of them, in a line`, 4);
      }
    } else if (c.S.calls.length && c.t > 9) S_calls(c);
    if (W.phase === 'ring' && !v.ring) {
      v.ring = true;
      c.say('They go round you and look for a gap', 4);
    }
    return false;
  },
  on: {
    kill(c, d) {
      if (c.m.pack.includes(d.prey)) c.v.lost ??= c.t;
    },
    hit(c, d) {
      if (d.by === c.pl && d.to?.kind === 'wolf' && !c.v.told) {
        c.v.told = true;
        c.say('That one will think twice', 3);
      }
    },
  },
  fail: c => (c.v.lost && c.t > c.v.lost + 1.6 ? ['They have pulled one of them down', 'Stay within a few steps of the weak one.'] : null),
  mercy: 130,
};
const S_calls = c => (c.S.calls = []);
// a howl from somewhere: heard, marked at the top, and the herd lifts its heads
export function howl(c, x, z, text) {
  const { G } = c;
  G.snd.howl?.(G.view.pan?.({ x, y: 0, z }) ?? 0, 0.5, 'ridge', 2);
  G.herd.hear?.(x, z, 0.8);
  c.S.calls = [{ x, z }];
  c.wait(4.5, () => (c.S.calls = []));
  if (text) c.say(text, 5);
}

// ---- a bear that has found a carcass beside the way. It is not to be fought. Whoever goes round it wide loses time and nothing else

export const bear = c => (c.G.wild?.bear?.all?.length || 0) > 0;
// it is there long before they come, so that it is seen from afar
export function feast(c) {
  const { G, m } = c,
    B = G.wild.bear;
  m.round = G.herd.nav.free(m.meal.x - 19.5, m.meal.z + 10.5);
  G.wild.send('bear', { ...m.meal, now: true, mood: 'carcass' });
  B.stay = 600;
}
// They follow him in a straight line, past its nose if need be. Here they have more sense: whoever would come too near goes round as well
function skirt(c, list) {
  const { meal, round } = c.m,
    o = { v: 2.4, stop: 1.5, slack: 2, calm: true };
  for (const h of list) {
    const follow = h.part;
    h.part = (h, dt) => {
      const x = X(h),
        z = Z(h),
        dx = X(c.pl) - x,
        dz = Z(c.pl) - z,
        k = clamp(((meal.x - x) * dx + (meal.z - z) * dz) / (dx * dx + dz * dz || 1), 0, 1),
        by = Math.hypot(x + dx * k - meal.x, z + dz * k - meal.z);
      if (k > 0 && by < 12.5 && h.mode === 'graze' && h.tail !== false && !h.e.rig.mode) return c.cast.walk(h, round.x, round.z, o, dt);
      return follow(h, dt);
    };
  }
}
// The last of them calls while she comes after him: that says how far back the end of the line is
export function trail(c, dt, l) {
  if ((c.v.w = (c.v.w ?? 5) - dt) > 0) return;
  c.v.w = 1.5;
  const h = l.reduce((a, b) => (b.dead || (a && c.d(a) > c.d(b)) ? a : b), null);
  if (!h || c.d(h) < 7) return;
  c.v.w = 7.5;
  c.G.herd.mind?.mew(h, 1.2);
  c.S.calls = [{ x: X(h), z: Z(h) }];
  c.wait(2.6, () => (c.S.calls = []));
}

export const BEAR = {
  id: 'bear',
  hunters: true,
  when: c => !!c.m.meal,
  mood: 'tension',
  goal(c) {
    const does = c.v.bear?.do;
    if (c.G.wild.bear.phase === 'leave') return 'It gives the place up. Lead them on';
    if (does?.to === c.pl) {
      if (/charge|slam/.test(does.k)) return 'Stand still and face it. Don’t run';
      if (does.k === 'trail') return 'Go on backwards, slowly';
      if (/tell|go|blow/.test(does.k)) return 'This time it means it. Get out of its reach';
    }
    if (c.v.k > 0.5 && c.v.near) return c.v.near === 'me' ? 'Back away slowly. Don’t run' : 'One of them is too near. Call her away';
    return c.t < 6 ? 'A bear on a carcass. Don’t go near it' : 'Lead them round the bear';
  },
  // round it on the side of the creek. Who takes the short way past its nose does so of his own accord
  spot: c => (c.v.round ? c.m.way[1] : c.m.round),
  n: c => [c.v.past || 0, c.v.all || 0],
  risk: c => c.v.k || null,
  hint: 'It wants its meal, not you. Keep twenty steps away and it stays where it is',
  why: 'Stand when it charges, back away when it blows, and never run.',
  hp: 0.85,
  from: c => [c.m.way[0].x, c.m.way[0].z],
  enter(c) {
    const again = c.retry && c.m.pack,
      l = (c.m.pack = again || own(c)),
      a = c.m.way[0];
    if (again) gather(c, l, a.x + 6, a.z + 7);
    c.v.bear = c.G.wild.bear.all[0];
    c.v.all = l.length;
    c.v.k = 0;
    if (c.retry) feast(c);
    c.cast.follow(l, 5);
    skirt(c, l);
  },
  tick(c, dt) {
    const { v } = c,
      b = v.bear,
      w = c.m.way[1];
    if (b.dead || b.away) return true;
    trail(c, dt, c.m.pack);
    if (c.to(c.m.round) < 8 || c.to(w) < 14) v.round = true;
    let d = c.d(b);
    v.near = d < 17 ? 'me' : null;
    for (const h of c.m.pack)
      if (!h.dead && gap(h, b) + 3 < d) {
        d = gap(h, b) + 3;
        if (!v.near && d < 17) v.near = 'her';
      }
    v.k = b.temper != null ? clamp(b.temper, 0, 1) : clamp(v.k + (d < 9 ? 0.35 : d < 14 ? 0.12 : -0.2) * dt, 0, 1);
    if (v.k > 0.35 && v.near && !v.told) {
      v.told = true;
      c.say('It has lifted its head. That is as far as you go', 4);
    }
    const near = c.m.pack.filter(h => !h.dead && Math.hypot(X(h) - w.x, Z(h) - w.z) < 17);
    v.past = near.length;
    return c.to(w) < 8 && near.length >= Math.ceil(v.all * 0.8);
  },
  on: {
    hit(c, d) {
      if (d.to === c.v.bear && d.by === c.pl && !c.v.hit) {
        c.v.hit = true;
        c.say('Leave it. This is a fight nobody wins', 4);
      }
      if (d.by === c.v.bear && c.m.pack.includes(d.to)) c.v.lost ??= c.t;
    },
    // it can be stood down as well, by somebody who has the nerve twice
    driven(c, d) {
      if (d.who === 'bear' && d.how !== 'led') c.say('You have stood your ground, and it goes', 4);
    },
  },
  fail: c => (c.v.lost && c.t > c.v.lost + 1.3 ? ['It went for one of them', 'Lead them round it, further out.'] : null),
  mercy: 130,
};

// ---- the deer see the scarred bull first. Their heads point at him wherever he creeps; who runs loses them, and is taken from behind

export const deer = c => (c.G.wild?.deer?.all?.filter(h => !h.dead && !h.away).length || 0) > 1;
export const DEER = {
  id: 'deer',
  when: c => deer(c) && c.m.deer && near(c) < 40,
  mood: 'tension',
  goal: c => (c.v.stamped ? 'They all look the same way. Turn to where they look' : 'The deer have stopped feeding. Watch them'),
  spot: c => c.v.herd,
  risk: c => (c.v.stamped ? c.v.k : null),
  hint: 'Walk, don’t run. If you run, they run as well',
  enter(c) {
    const { v, G } = c,
      s = c.cast.scar,
      B = G.wild.deer.band,
      a = G.view.yaw + 0.25;
    v.r = 30;
    v.k = 0;
    v.herd = { x: B.x, z: B.z };
    const o = G.herd.nav.free(c.r.pos.x + Math.sin(a) * v.r, c.r.pos.z + Math.cos(a) * v.r);
    c.cast.place(s, o.x, o.z);
    s.veiled = true;
    s.part = (h, dt) => creep(c, h, dt);
    B.calls = 0;
    B.first = G.wild.deer.all.find(h => h.lead) || G.wild.deer.all[0];
    B.next = 1;
    for (const h of G.wild.deer.all) h.late = h === B.first ? 0 : 0.4 + Math.random();
  },
  tick(c, dt) {
    const { v, G } = c,
      s = c.cast.scar,
      D = G.wild.deer,
      B = D.band,
      d = c.d(s);
    const l = D.all.find(h => !h.dead && h.mode !== 'flee');
    if (l) {
      v.herd.x = X(l);
      v.herd.z = Z(l);
      if (!B.foe || B.foe.kind !== 'bull') B.foe = { who: s, x: X(s), z: Z(s), kind: 'bull', d };
      B.alarm = 3;
    } else if (!v.gone) {
      v.gone = true;
      c.hint('They are gone. Now nobody watches your back');
    }
    // he comes closer as long as nobody looks at him
    v.r = Math.max(7, v.r - dt * [0.7, 0.95, 1.2][ease(c)] * (v.gone ? 1.6 : 1));
    v.k = clamp(1 - (d - 9) / 22, 0, 1);
    // seen: in the middle of the picture, or straight in front of him, with nothing in between
    const to = Math.atan2(X(s) - c.r.pos.x, Z(s) - c.r.pos.z),
      off = Math.min(Math.abs(wrap(to - G.view.yaw - Math.PI)), Math.abs(wrap(to - c.r.yaw)) * 0.8);
    v.see = off < 0.36 && d < 34 && G.herd.nav.clear(c.r.pos.x, c.r.pos.z, X(s), Z(s)) ? (v.see || 0) + dt : 0;
    if (c.t > 2.5 && v.see > 0.45) return (c.m.saw = true);
    return d < 9.5 && c.t > 4;
  },
  on: {
    stamp(c, d) {
      if (!c.v.stamped) c.say('A doe stamps. She has seen something you have not', 4);
      c.v.stamped = true;
      c.S.calls = [d.at];
      c.wait(0.8, () => (c.S.calls = []));
    },
  },
  mercy: 45,
};
const near = c => {
  let d = 1e9;
  for (const h of c.G.wild.deer.all) if (!h.dead && !h.away) d = Math.min(d, c.d(h));
  return d;
};
// always in his back, and still as soon as he looks round
function creep(c, h, dt) {
  const { G, v } = c,
    back = G.view.yaw + 0.35,
    nav = G.herd.nav,
    o = (v.o ??= { v: 2.4, stop: 1.5, slack: 2, calm: true });
  v.think = (v.think || 0) - dt;
  if (v.think < 0 || !v.goal) {
    v.think = 0.5;
    v.goal = nav.free(c.r.pos.x + Math.sin(back) * v.r, c.r.pos.z + Math.cos(back) * v.r);
  }
  o.v = c.d(h) > v.r + 6 ? 4.4 : 2.2;
  return nav.walk(h, v.goal.x, v.goal.z, o, dt, G.every);
}

// ---- a bison that wants the wallow as well. He can be quick, or give it room and come back; to stand there costs him his ribs

const herdOf = c => c.G.wild?.bison?.all?.filter(h => !h.dead && !h.away) || [];
export const BISON = {
  enter(c) {
    const p = c.at.wallow,
      l = herdOf(c);
    if (!l.length) return;
    // the next one of them wants to roll, and it is at the wallow about as soon as he is
    if (!l.some(h => gapTo(h, p) < 22) && c.cast.unseen(p.x - 3, p.z - 11)) c.G.wild.send('bison', { x: p.x - 3, z: p.z - 11, now: true });
    const b = l.reduce((a, h) => (gapTo(h, p) < gapTo(a, p) ? h : a));
    if (gapTo(b, p) > 30) return;
    Object.assign(c.G.wild.bison.band, { phase: 'dust', t: 90, t0: c.G.time, roller: b });
    roll(b, p);
    c.v.bison = b;
    c.wait(1.5, () => !c.v.done && c.say('A bison wants the wallow too. Be quick, or give it room', 6));
  },
  tick(c, dt) {
    const { v } = c,
      b = v.bison,
      p = c.at.wallow;
    if (!b) return;
    // afterwards they are not angry with anybody who does not walk right into them, and go
    if (v.done) return soothe(c, c.G.wild.bison.all);
    // whoever makes it charge and steps aside has the wallow to himself for a while
    if (b.mode === 'charge') v.ran = true;
    else if (v.ran) {
      // it has made its point. It does not follow anybody over the meadow, it goes back for its roll
      v.ran = false;
      v.calm = 12;
      if (gapTo(b, p) > 7 && c.to(p) < 25) c.say('It has run past you. Now, before it comes back', 4);
    }
    // nor does it stop and stare at somebody who keeps his distance and waits
    v.calm = Math.max(0, (v.calm || 0) - dt);
    if (v.calm > 0 || c.d(b) > 8.5) soothe(c, c.G.wild.bison.all);
    const down = b.e.rig.mode === 'act' && b.spot?.left <= 0;
    if (down && !v.down) c.say('It goes down on its knees and rolls', 5);
    if (down) v.down = (v.down || 0) + dt;
    // it has rolled long enough, or lost interest: up again and back to the grass
    if (v.down > 6 || c.t > 50) {
      v.done = true;
      c.G.herd.mind.act(b, null);
      c.G.wild.send('bison', { x: p.x - 4, z: p.z - 34, phase: 'graze', time: 400 });
      b.spot = null;
      c.say(v.down ? 'It has had its roll. The mud is yours again' : 'It has lost interest. The mud is yours', 5);
    } else if (!b.spot?.dust && b.mode === 'graze') roll(b, p);
  },
  goal(c) {
    const { v } = c,
      b = v.bison;
    if (!b) return null;
    if (b.mode === 'charge') return 'Step aside';
    if (b.temper > 0.42 && c.d(b) < 10) return 'Its tail is up. Go back a few steps';
    if (v.done) return gapTo(b, c.at.wallow) < 3.5 && c.d(b) > 5 ? 'Let it get up and go' : null;
    return c.d(b) > 5 && gapTo(b, c.at.wallow) < 5 ? 'Wait until it has rolled' : null;
  },
  risk: c => (c.v.bison ? clamp(c.v.bison.temper || 0, 0, 1) || null : null),
};
const soothe = (c, l) => {
  for (const h of l) if (h.mode === 'graze' && c.d(h) > 3.5) h.temper = Math.min(h.temper || 0, 0.03);
};
const roll = (b, p) => Object.assign(b, { spot: { x: p.x, z: p.z, dust: true, left: 1 }, way: null });
const gapTo = (h, p) => Math.hypot(X(h) - p.x, Z(h) - p.z);
