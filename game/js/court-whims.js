// The small things between her tests. She talks to him, slows down until he walks at her shoulder, takes a mouthful, hears something in
// the trees, trots ahead and looks back, shakes herself. Never the same one twice in a courtship, and each by her temper, so that something
// new happens every ten seconds or so and he always has something to answer.
import { clamp, wrap } from './elk-math.js';
import { X, Z } from './herd.js';

const pick = (a, b) => a + (b - a) * Math.random();
// how likely each of them is for one like her
const LIKE = {
  chat: h => 0.25 + h.voice,
  beside: h => 0.25 + 0.5 * h.warm + 0.3 * h.frank,
  nibble: h => 0.15 + 0.8 * h.slow,
  hark: h => 0.2 + 0.7 * h.wild,
  dash: h => 0.15 + 0.8 * h.play,
  shake: h => 0.35,
};

// kit: what the courtship lends: now() = the suit under way, to, leg, halt, away, look, toHim, earn, hint, still
export function makeWhims(G, kit) {
  const { pl, herd, snd } = G,
    me = pl.e.rig,
    { nav, mind } = herd,
    { now, to, leg, halt, away, look, toHim, earn, hint, still } = kit,
    SIDE = { v: 0.8, stop: 0.8, slack: 0.5 },
    TROT = { v: 2.3, stop: 1.2, slack: 1, calm: false, on: true },
    M = { steps: {} };
  let last = null;

  // time for something: true if she has thought of one
  M.start = (h, d) => {
    const S = now(),
      // room to trot ahead?
      a = h.e.rig.yaw + pick(-0.5, 0.5),
      o = nav.free(X(h) + Math.sin(a) * 8, Z(h) + Math.cos(a) * 8),
      clear = Math.hypot(o.x - X(h), o.z - Z(h)) > 5 && nav.clear(X(h), Z(h), o.x, o.z);
    let best = null,
      bq = 0;
    for (const k in LIKE) {
      if (S.whims.includes(k) || (k === 'beside' && d > 9) || (k === 'dash' && !clear)) continue;
      const q = LIKE[k](h) * pick(0.4, 1) * (k === last ? 0.2 : 1);
      if (q > bq) {
        bq = q;
        best = k;
      }
    }
    if (!best) return false;
    last = best;
    S.whims.push(best);
    S.rest = 0; // enough walking about for now
    if (best === 'dash') S.to = { x: o.x, z: o.z };
    to(best, { chat: 5.5, beside: 9, nibble: 4.6, hark: 3.6, dash: 5, shake: 5 }[best]);
    return true;
  };

  // his soft voice. A cow who likes voices comes nearer; one who does not steps aside, once
  M.talk = () => {
    const S = now();
    S.talked = G.time;
    S.reply = 1.1;
    snd.murmur?.(0, 1, pl);
    G.fire('murmur', { who: pl });
  };
  M.may = d => {
    const S = now();
    if (d > 13 || me.mode || G.time - (S.talked ?? -99) < 14) return false;
    return S.step === 'chat' || ((S.step === 'walk' || S.step === 'stop') && S.legs > 1 && (S.talks || 0) < 3);
  };
  M.hear = (h, d) => {
    const S = now();
    S.talks = (S.talks || 0) + 1;
    if (S.step === 'chat') {
      mind.hum(h);
      earn(h, 0.05 + 0.06 * h.voice);
      to('near', 8);
      return hint('voice', 'She likes your voice', 45);
    }
    if (S.step !== 'walk' && S.step !== 'stop') return;
    if (0.7 * h.voice + 0.6 * h.trust + 0.2 * h.warm > 0.45) {
      mind.hum(h);
      earn(h, 0.045);
      S.quiet = 0;
      hint('voice', 'She likes your voice', 45);
      // the first time she lets him come up to her shoulder; later on she only answers
      if (S.whims.includes('beside')) return;
      S.whims.push('beside');
      d < 9 ? to('beside', 8) : to('near', 8);
    } else {
      earn(h, -0.015);
      hint('quiet', 'She turns her ears away. She would rather have it quiet', 45);
      away(3.6);
      to('shy', 2.4);
    }
  };

  const T = M.steps;
  // a quiet word over her shoulder, and then she waits for one from him
  T.chat = (h, dt) => {
    const S = now();
    if (!S.n) {
      S.n = 1;
      mind.hum(h, 1.2);
      hint('chat', 'She is talking to you. Talk back, softly', 60);
    }
    h.say.say(S.all < 0.9 ? 'mew' : 'wait', 1);
    if (S.t < 0) leg();
    return look(h);
  };
  // she slows down until he is at her shoulder, and they go a few steps like that
  T.beside = (h, dt, d, v) => {
    const S = now(),
      r = h.e.rig;
    if (!S.n) {
      S.n = 1;
      S.near = 0;
      if (S.to && Math.hypot(S.to.x - X(h), S.to.z - Z(h)) < 6) {
        const o = nav.free(X(h) + Math.sin(r.yaw) * 9, Z(h) + Math.cos(r.yaw) * 9);
        S.to = { x: o.x, z: o.z };
      }
      hint('beside', 'She slows down for you. Walk beside her', 60);
    }
    // the farther behind he is, the slower she goes
    SIDE.v = clamp(1.05 - 0.09 * Math.max(0, d - 3), 0.45, 1);
    if (d < 5 && v > 0.3 && v < 2.2) S.near += dt;
    if (d < 1.5 && v > 0.7 && (S.crowd += dt) > 0.9) return halt(2.4), still;
    if (S.near > 2.6) {
      earn(h, 0.08);
      hint('sides', 'Side by side. She likes that', 60);
      leg(true);
      return still;
    }
    if (S.t < 0) return halt(2.6), still;
    const inp = nav.walk(h, S.to.x, S.to.z, SIDE, dt, G.every);
    inp.look = toHim(h);
    if (h.there) halt(2.6);
    return inp;
  };
  // a mouthful in passing, and a look at him while she chews
  T.nibble = (h, dt, d, v) => {
    const S = now();
    if (!S.n) {
      S.n = 1;
      hint('nibble', 'She takes a mouthful, and keeps an ear on you', 60);
    }
    if (S.t > 2.1) {
      still.graze = 1;
      still.alert = 0;
      return still;
    }
    if (!mind.act(h, null)) return still;
    h.say.say('cud', 1);
    if (S.t < 0) {
      if (v < 0.6) earn(h, 0.03);
      leg();
    }
    return look(h);
  };
  // something in the trees. She stands like a post, and so should he
  T.hark = (h, dt, d, v) => {
    const S = now(),
      r = h.e.rig;
    if (!S.n) {
      S.n = 1;
      const a = Math.atan2(X(h) - X(pl), Z(h) - Z(pl)),
        k = Math.sign(wrap(r.yaw - a)) || 1;
      S.hark = r.yaw + clamp(wrap(a + k * pick(0.2, 0.9) - r.yaw), -1.1, 1.1);
      hint('hark', 'She has heard something. Stand as still as she does', 60);
    }
    r.lookAt = still.look = S.hark + 0.1 * Math.sin(S.all * 1.1);
    still.alert = 1;
    if (S.all > 1 && v > 0.6 && (S.crowd += dt) > 0.8) {
      away(4);
      to('shy', 2.6);
      return still;
    }
    if (S.t < 0) {
      earn(h, 0.06);
      hint('nothing', 'It was nothing. She saw that you stood still', 60);
      halt(1.6, 0.6);
    }
    return still;
  };
  // a few quick steps, just to see whether he is coming
  T.dash = (h, dt) => {
    const S = now();
    if (!S.n) {
      S.n = 1;
      hint('dash', 'Off she trots, to see if you come along. Walk after her', 60);
    }
    const inp = nav.walk(h, S.to.x, S.to.z, TROT, dt, G.every);
    inp.look = null;
    inp.alert = 0.4;
    if (h.there || S.t < 0) {
      halt(3.2, -1.6);
      S.idle = 'wait';
    }
    return inp;
  };
  // she shakes the dust out of her coat, or stretches: nobody does that who is afraid
  T.shake = (h, dt) => {
    const S = now();
    if (!S.n) {
      S.n = 1;
      S.act = Math.random() < 0.6 ? 'shake' : 'stretch';
      mind.act(h, null);
      if (!mind.act(h, S.act)) S.act = null;
      hint('ease', S.act === 'stretch' ? 'She stretches. She is not afraid of you' : 'She shakes herself. She is not afraid of you', 60);
    }
    if (S.act && S.t > 0 && mind.acting(h, S.act)) return still;
    if (S.act || S.t < 2.5) {
      earn(h, 0.02);
      leg();
    }
    return look(h);
  };
  return M;
}
