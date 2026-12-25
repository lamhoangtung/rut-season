// Who else is about in the meadow, when, and why. Most of a day nobody dangerous comes near: tracks, a howl from the ridge, a thin line
// of grey backs under the trees. The herd knows first. Hunters come in for a reason: blood, a limp, a calf, dusk.
//   G.wild.all        everybody here who is not an elk: { e, s, kind, hp, dead, away, … }
//   G.wild.foes()     those others are afraid of
//   G.wild.send('wolves', { n, from, target, mood }), send('bear', …), send('deer', …)
//   G.wild.calm(on)   no hunters during a scene; whoever is about leaves quietly
// Events: howl{who}, hunt{pack, prey}, kill{who, prey}, driven{who, by}, bear{who, mood}, tell{who, to, t}
import { clamp } from './elk-math.js';
import { makeWolves } from './wolf.js';

const rnd = (a, b) => a + (b - a) * Math.random();

export function makeWild(G) {
  const S = {
      all: [],
      foes,
      update,
      finish,
      send,
      calm,
      show: () => each('show'),
      quiet: 0, // how many have asked for calm
      day: 0,
      wolves: null,
      bear: null,
    },
    parts = [];
  // other files may be missing or fail; the meadow gets along without them
  const bring = (file, make, name) =>
    import(file)
      .then(async m => {
        const p = m[make](G);
        S[name] = p;
        parts.push(p);
        await p.ready;
        gather();
        return p;
      })
      .catch(e => console.info(`Nobody from ${file}:`, e.message));
  const wolves = (S.wolves = makeWolves(G));
  parts.push(wolves);
  S.ready = Promise.all([
    wolves.ready.then(gather),
    bring('./bear.js', 'makeBear', 'bear'),
    bring('./deer.js', 'makeDeer', 'deer'),
    bring('./bison.js', 'makeBison', 'bison'),
    bring('./small.js', 'makeSmall', 'small'),
  ]);
  let count = -1;
  function gather() {
    let n = 0;
    for (const p of parts) n += p.all?.length || 0;
    if (n === count) return;
    count = n;
    S.all.length = 0;
    for (const p of parts) for (const h of p.all || []) S.all.push(h);
  }
  // a mistake in one kind of animal must not stop the game: that kind goes home for the day
  function each(what, dt, when) {
    for (let i = parts.length; i--; )
      try {
        const t = when ? when(parts[i], dt) : dt;
        if (!when || t > 0) parts[i][what]?.(t);
      } catch (e) {
        console.error('An animal went wrong and was sent home:', e);
        for (const h of parts[i].all || []) {
          h.away = true;
          h.e.group.visible = false;
        }
        parts.splice(i, 1);
        gather();
      }
  }
  const danger = [];
  function foes() {
    danger.length = 0;
    for (const h of wolves.all) if (!h.away && !h.dead) danger.push(h);
    for (const h of S.bear?.all || []) if (!h.away && !h.dead) danger.push(h);
    return danger;
  }

  // ---- the plan of the day
  // when somebody will be heard, seen or met next, in seconds of play
  const plan = { howl: rnd(70, 160), pass: rnd(240, 420), hunt: rnd(420, 700), bear: rnd(700, 1200) },
    heat = { t: 0 };
  const hour = () => G.world?.now?.hour ?? 18,
    dusk = () => {
      const h = hour();
      return h > 17 || h < 8;
    };
  function send(kind, o = {}) {
    const k = String(kind);
    if (/^wol/.test(k)) return wolves.send(o);
    if (k === 'bear') return S.bear?.send?.(o);
    return S[k]?.send?.(o);
  }
  function calm(on) {
    S.quiet = Math.max(0, on ? 1 : 0);
    wolves.calm = !!on;
    if (!on) return;
    if (wolves.about) wolves.leave('gone');
    S.bear?.leave?.('gone');
    for (const k in plan) plan[k] = Math.max(plan[k], rnd(60, 120));
  }
  // how much there is to smell: blood carries far
  function scent() {
    let k = 0;
    for (const h of G.every) {
      if (h.away || h.dead) continue;
      const r = h.e.rig.hurt || {};
      k = Math.max(k, (h.bleed || 0) + 0.6 * Math.max(r.lh || 0, r.rh || 0, r.lf || 0, r.rf || 0) + (h.hp < 45 ? 0.4 : 0) - (h.me ? 0 : 0.2));
    }
    return k;
  }
  function days(dt) {
    if (S.quiet || !G.playing || G.pl.dead || G.fighting) return;
    const L = clamp(G.level ?? 1, 0, 2),
      fast = (dusk() ? 1.3 : 0.7) * [0.65, 1, 1.35][L];
    if ((heat.t -= dt) < 0) {
      heat.t = 4;
      heat.k = scent();
    }
    plan.howl -= dt * fast;
    plan.pass -= dt * fast;
    plan.hunt -= dt * fast * (1 + 2.2 * (heat.k || 0));
    plan.bear -= dt * fast;
    if (plan.hunt < 25 || plan.pass < 25) G.snd?.want?.('wolf');
    if (plan.bear < 25) G.snd?.want?.('bear');
    if (wolves.about || S.bear?.about) return;
    if (plan.howl < 0) {
      // from beyond the trees: nobody comes, not yet
      plan.howl = rnd(110, 260);
      G.snd?.howl?.(rnd(-0.9, 0.9), rnd(0.4, 0.6), 'ridge', Math.random() < 0.6 ? 2 : 0);
      G.fire('howl', { who: null });
      const a = Math.random() * 6.283;
      G.herd.hear?.(Math.sin(a) * 70, Math.cos(a) * 70, 0.9);
      plan.hunt = Math.max(plan.hunt, 40);
    } else if (plan.hunt < 0 && plan.howl > 12) {
      plan.hunt = rnd(480, 900);
      plan.pass = Math.max(plan.pass, 200);
      wolves.send({ n: 3 + (Math.random() < 0.3 + 0.3 * L) + (L > 1), mood: 'hunt' });
    } else if (plan.pass < 0) {
      plan.pass = rnd(320, 620);
      wolves.send({ n: 3 + ((Math.random() * 3) | 0), mood: 'pass' });
    } else if (plan.bear < 0 && S.bear) {
      plan.bear = rnd(900, 1500);
      S.bear.send({});
    }
  }

  // A kind of animal of which nobody is near takes its steps thirty times a second, however fast the pictures come
  const NEAR = 32,
    STEP = 1 / 34;
  let look = 0;
  function rest(p, dt) {
    p.owe = (p.owe || 0) + dt;
    p.rests = p.apart > NEAR && p.owe < STEP;
    if (p.rests) return 0;
    const t = p.owe;
    p.owe = 0;
    return t;
  }
  function apart(p) {
    const me = G.me.rig.pos,
      cam = G.cam?.position || me;
    let d = 1e9;
    for (const h of p.all || []) {
      if (h.away) continue;
      const q = h.e?.rig?.pos || h.pos;
      if (!q) return 0;
      const x = q.x * (h.s || 1),
        z = q.z * (h.s || 1);
      d = Math.min(d, Math.hypot(x - me.x, z - me.z), Math.hypot(x - cam.x, z - cam.z));
    }
    return d;
  }
  function update(dt) {
    if (!(dt > 0)) return;
    gather();
    days(dt);
    if ((look -= dt) < 0) {
      look = 0.2;
      for (const p of parts) p.apart = apart(p);
    }
    each('update', dt, rest);
  }
  // after contacts are solved: bones and pictures. As long as nobody calls it the parts do it for themselves
  function finish(dt) {
    each('finish', dt, p => (p.rests ? 0 : dt));
  }
  S.plan = plan;
  return S;
}
