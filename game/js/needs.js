// Hunger, thirst and strength, and the things that restore them. Nothing here kills by a clock: what the bull has eaten and
// drunk decides how much strength he can bring to the next fight, how fast wounds close and how he carries himself.
import { clamp, lerp, ss, wrap } from './elk-math.js';

// Everything worth tuning. Seconds from full to empty, or from empty to full.
export const TUNE = {
  food: 760, // seconds a full paunch lasts at a walk
  water: 600,
  work: 1.6, // how much faster both go at a gallop
  eat: 30, // seconds of grazing in good grass from empty to full
  drink: 17,
  heal: 0.55, // health per second, standing, well fed
  lie: 4.2, // lying down heals this many times faster
  gain: 0.12, // strength per second, standing
  gallop: 0.05, // strength per second a gallop costs
  rub: 9, // seconds on a tree that count as sharpened
  wallow: 8,
  gut: 0.9, // food and water taken in before it wants out again
};
const LOOPS = { graze: 1, drink: 1, rub: 1, wallow: 1 }; // go on until stopped

export function makeNeeds(G) {
  const { pl, me, world, snd } = G,
    r = me.rig;
  Object.assign(pl, { food: 0.7, water: 0.6, stam: 1, cap: 1, scent: 0, sharp: 0 });
  let act = null, // what the player is doing on the spot: { name, t, own } (own = the rig has no such act, so it is kept time for here)
    gut = 0.3, // what wants out again
    wet = 0,
    dry = 0,
    itch = 40,
    hp = pl.hp;

  const N = {
    marks: [], // scent marks: { x, z, t }
    get act() {
      return act?.name || null;
    },
    get time() {
      return act?.t || 0;
    },
    get lying() {
      return act?.name === 'lie' || !!r.acts?.down;
    },
    get gut() {
      return gut;
    },
    // takes strength for an effort, 0..1. False when there isn't enough left (and then takes nothing)
    spend(B, k) {
      if ((B.stam ?? 1) < k) return false;
      B.stam = (B.stam ?? 1) - k;
      return true;
    },
    begin,
    stop,
    set(o) {
      Object.assign(pl, o);
      hp = pl.hp;
    },
    // the place in front of the muzzle
    mouth(d = 1.75) {
      return { x: r.pos.x + Math.sin(r.yaw) * d, z: r.pos.z + Math.cos(r.yaw) * d };
    },
    tree,
    update,
  };

  // ---- beginning and ending
  function begin(name, o) {
    if (act || pl.dead || (r.mode && r.mode !== 'act')) return false;
    const known = r.act(name, o) === true;
    act = { name, t: 0, bite: 0, own: !known, got: 0 };
    if (name === 'lie') G.fire('rest', { who: pl, on: true });
    if (name === 'rub') G.fire('rub', { who: pl });
    if (name === 'wallow') G.fire('wallow', { who: pl });
    if (name === 'shake') shook();
    return true;
  }
  // whoever wants to move is up in a good second. calm = he takes his time, for a film or a morning
  function stop(calm = false) {
    if (!act) return;
    const a = act;
    act = null;
    if (!a.own) {
      const low = a.name === 'lie' || r.acts?.down;
      if (!(low && r.act('rise', { quick: !calm }))) r.stopAct();
    }
    if (a.name === 'lie') G.fire('rest', { who: pl, on: false });
    r.graze = a.own ? 0 : r.graze;
  }
  const shook = () => {
    if (act.own) snd.shakeOff?.(0, 1);
    G.fire('shake', { who: pl });
    wet = 0;
    dry = 0;
  };

  // ---- what there is to do right here
  const calm = () => G.playing && !pl.dead && !r.air && !G.fighting && !r.mode && !act;
  function tree() {
    let best = null,
      bd = 2.6;
    for (const t of world.rubs || []) {
      const x = t.x - r.pos.x,
        z = t.z - r.pos.z,
        d = Math.hypot(x, z) - (t.r || 0.1);
      if (d < bd && Math.abs(wrap(Math.atan2(x, z) - r.yaw)) < 1.15) {
        bd = d;
        best = t;
      }
    }
    return best;
  }
  const wants = v => (G.story?.wants === v ? 8.5 : 0); // what the chapter waits for comes before a drink on the way
  G.offer(() => {
    if (act && LOOPS[act.name]) return { verb: 'Stop', rank: 9, run: () => stop(), act: act.name };
    if (act?.name === 'lie') return act.t > 2.5 ? { verb: 'Get up', rank: 9, run: () => stop(), act: 'lie' } : null;
    if (!calm() || r.v > 3) return null;
    const m = N.mouth(),
      deep = Math.max(world.water.depth(m.x, m.z), world.water.depth(r.pos.x, r.pos.z));
    if (deep > 0.04) return pl.water < 0.97 ? { verb: 'Drink', rank: 4 + 4 * (1 - pl.water) + wants('Drink'), run: () => begin('drink') } : null;
    const f = world.forage(m.x, m.z);
    return f > 0.12 && pl.food < 0.97 ? { verb: 'Graze', rank: 1.5 + 4 * (1 - pl.food) * ss(0.1, 0.5, f) + wants('Graze'), run: () => begin('graze') } : null;
  });
  G.offer(() => {
    if (!calm() || r.v > 1.5) return null;
    const t = tree();
    return t ? { verb: 'Rub antlers', rank: 6 + wants('Rub antlers'), run: () => begin('rub', { x: t.x, z: t.z, r: t.r }) } : null;
  });
  G.offer(() => {
    const w = world.wallow;
    return w && calm() && Math.hypot(w.x - r.pos.x, w.z - r.pos.z) < w.r + 0.4
      ? { verb: 'Wallow', rank: 6.5 + wants('Wallow'), run: () => begin('wallow', { x: w.x, z: w.z }) }
      : null;
  });
  G.offer(() => {
    if (!calm() || r.v > 1.2 || world.water.depth(r.pos.x, r.pos.z) > 0.02) return null;
    const tired = pl.hp < pl.max * 0.7 || pl.cap < 0.6,
      idle = G.rest > 6;
    return tired || idle || wants('Lie down') ? { verb: 'Lie down', rank: 0.8 + (tired ? 2 : 0) + wants('Lie down'), run: () => begin('lie') } : null;
  });
  G.offer(() => (calm() && r.v < 1.2 && gut > TUNE.gut ? { verb: 'Relieve yourself', rank: 1.6, run: () => begin('dung') } : null));
  G.offer(() => (calm() && r.v < 2.5 && wants('Leave your scent') ? { verb: 'Leave your scent', rank: 1.6 + 6, run: () => begin('pee') } : null));
  G.offer(() => (calm() && wet > 0.5 && dry > 1.2 ? { verb: 'Shake', rank: 3, run: () => begin('shake') } : null));
  G.offer(() => (calm() && G.rest > 5 && itch < 0 ? { verb: 'Scratch', rank: 0.5, run: () => begin('scratch') } : null));

  // ---- a mouthful
  function bite(k) {
    const m = N.mouth(1.55),
      f = world.forage(m.x, m.z),
      got = (k * lerp(0.35, 1, f)) / TUNE.eat;
    pl.food = Math.min(1, pl.food + got);
    pl.water = Math.min(1, pl.water + got * 0.06); // there is dew on it
    gut += got * 0.8;
    act.got += got;
    world.eat(m.x, m.z, 0.09);
    if (act.own) snd.tear?.(0.5 + 0.5 * f, 0, 0.8);
    G.fire('eat', { who: pl, k: got });
    if (f < 0.12 && act.got > 0) act.bare = (act.bare || 0) + 1;
  }
  function sip(k) {
    const got = k / TUNE.drink;
    pl.water = Math.min(1, pl.water + got);
    gut += got * 0.5;
    act.got += got;
    if (act.own) snd.sip?.(0, 0.8);
    G.fire('drink', { who: pl, k: got });
  }
  function out(kind) {
    gut = 0;
    mark(kind === 'pee' ? 1 : 0.5);
    G.fire('dung', { who: pl });
  }
  function mark(k) {
    const p = { x: r.pos.x - Math.sin(r.yaw) * 0.7, z: r.pos.z - Math.cos(r.yaw) * 0.7, t: G.time, k };
    N.marks.push(p);
    if (N.marks.length > 12) N.marks.shift();
    pl.scent = Math.min(1, pl.scent + 0.2 * k);
    G.fire('mark', { who: pl, x: p.x, z: p.z });
  }

  function going(dt) {
    const a = act,
      n = a.name;
    a.t += dt;
    a.bite += dt;
    // the rig says when it bites, sips and swallows; where it cannot, the time does
    let beat = a.own && a.bite > (n === 'graze' ? 1.15 : 0.95) && a.t > 0.9;
    for (const v of r.events) {
      if ((n === 'graze' && v.type === 'bite') || (n === 'drink' && v.type === 'sip')) beat = true;
      if (v.type === 'drop' && !a.out) {
        a.out = true;
        out(n);
      }
    }
    if (!a.own && r.mode !== 'act' && a.t > 0.3) {
      // the rig has finished, or something interrupted it
      act = null;
      if (n === 'lie') G.fire('rest', { who: pl, on: false });
      if ((n === 'dung' || n === 'pee') && a.t > 1.5 && !a.out) out(n);
      return;
    }
    if (n === 'graze') {
      if (a.own) r.graze += (1 - r.graze) * (1 - Math.exp(-3 * dt));
      if (beat) {
        bite(Math.min(a.bite, 2.5));
        a.bite = 0;
      }
      if (a.bare > 2 && G.story?.goal?.risk == null) G.hud.note('Eaten down to the ground here. Walk on a little');
      if (pl.food >= 0.995 || a.bare > 2) stop();
    } else if (n === 'drink') {
      if (a.own) r.graze += (1 - r.graze) * (1 - Math.exp(-3 * dt));
      if (beat) {
        sip(Math.min(a.bite, 2.5));
        a.bite = 0;
      }
      if (pl.water >= 0.995) stop();
    } else if (n === 'rub') {
      pl.sharp = Math.min(1, pl.sharp + dt / TUNE.rub);
      pl.scent = Math.min(1, pl.scent + dt / 40);
      if (a.own && a.bite > 0.55) {
        a.bite = 0;
        snd.rub?.(0.6, 0, 0.8);
      }
      if (pl.sharp >= 1 && a.t > 4) stop();
    } else if (n === 'wallow') {
      pl.mud = Math.min(1, (pl.mud || 0) + dt / TUNE.wallow);
      pl.scent = Math.min(1, pl.scent + dt / 14);
      wet = 1;
      if (pl.mud >= 1 && a.t > 5) stop();
    } else if (a.own && a.t > (n === 'lie' ? 1e9 : n === 'dung' || n === 'pee' ? 3.5 : 2)) {
      act = null;
      if (n === 'dung' || n === 'pee') out(n);
    }
  }

  // ---- once per frame
  function update(dt) {
    // healing is decided here, so small gifts of health from elsewhere are taken back
    if (pl.hp > hp && pl.hp - hp < 0.6) pl.hp = hp;
    const v = Math.abs(r.v),
      down = N.lying,
      // in a fight he feels neither hunger nor thirst: how long it takes must not make it harder still
      work = G.fighting ? 0.25 : 1 + TUNE.work * ss(4, 10, v) - (down ? 0.5 : 0);
    if (G.playing && !pl.dead && !G.idle) {
      pl.food = Math.max(0, pl.food - (dt / TUNE.food) * work);
      pl.water = Math.max(0, pl.water - (dt / TUNE.water) * work);
      gut += dt / 1500;
    }
    pl.sharp = Math.max(0, pl.sharp - dt / 900);
    pl.scent = Math.max(0, pl.scent - dt / 420);
    if (act) going(dt);
    if (pl.dead && act) act = null;
    // strength: a fed bull has all of it, a starved one a little over half
    const fed = Math.min(ss(0, 0.5, pl.food), ss(0, 0.5, pl.water));
    pl.cap = lerp(0.55, 1, fed);
    const gall = ss(6.5, 9.5, v);
    let gain = TUNE.gain * lerp(0.6, 1, fed) * (down ? 2.4 : v < 0.3 ? 1.35 : v < 5 ? 1 : 0.35) * (G.fighting ? 0.55 : 1);
    if (r.mode === 'attack' || r.mode === 'lock' || r.mode === 'dodge') gain = 0;
    pl.stam = clamp(pl.stam + (gain * (1 - gall) - TUNE.gallop * gall * (1 + 2 * Math.min(1, r.wade))) * dt, 0, Math.max(pl.cap, pl.stam - 0.1 * dt));
    if (pl.stam <= 0.01) pl.spent = true;
    if (pl.stam > 0.22) pl.spent = false;
    // wounds close when he is left alone, faster lying down with a full paunch
    if (!pl.dead && pl.since > 5 && !G.fighting) {
      const k = lerp(0.25, 1, fed) * (down ? TUNE.lie : v < 0.4 ? 1 : 0.35) * [1.35, 1, 0.75][G.level ?? 1];
      // but nobody gets his strength back while it is still running out of him. First the bleeding has to stop
      if (pl.hp < pl.max && !pl.bleed) pl.hp = Math.min(pl.max, pl.hp + TUNE.heal * k * dt);
      G.wounds.heal(pl, 0.0035 * k * dt);
    }
    hp = pl.hp;
    r.vigor = clamp(0.12 + 0.42 * pl.stam + 0.3 * (pl.hp / pl.max) + 0.16 * fed, 0, 1);
    for (const h of G.all) {
      h.stam = Math.min(1, (h.stam ?? 1) + 0.12 * dt);
      if (!h.vig) h.e.rig.vigor = clamp(0.2 + 0.4 * h.stam + 0.4 * (h.hp / h.max), 0, 1);
    }
    // wet from the creek, and an itch now and then
    if (r.wade > 0.3) {
      wet = Math.min(1, wet + dt / 3);
      dry = 0;
    } else if (wet > 0) {
      dry += dt;
      wet = Math.max(0, wet - dt / 70);
    }
    r.wet = wet;
    itch -= dt;
    if (itch < -25) itch = 50 + Math.random() * 60;
    // what must come out comes out, when he stands about with nothing better to do
    if (gut > TUNE.gut * 1.5 && calm() && G.rest > 4 && !G.view.busy) begin('dung');
  }
  return N;
}
