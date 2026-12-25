// What is written on the screen: a park sign with the goal, one prompt, a few bars that go away when nothing is the matter,
// and the boards that stop the game (pause, down, the end of the season).
import { Vector3 } from 'three';
import { clamp, wrap } from './elk-math.js';
import { kept, forget } from './roam.js';
const $ = i => document.getElementById(i),
  body = document.body;

// where each part of the animal sits on the small drawing
const SPOT = {
  head: [143, 71, 13],
  neck: [117, 80, 14],
  shoulder: [90, 86, 17],
  flank: [58, 92, 17],
  rump: [31, 80, 15],
  lf: [105, 120, 11],
  rf: [84, 118, 11],
  lh: [29, 118, 11],
  rh: [42, 118, 11],
};
// the two things in a fight that no button says
const MOMENT = [
  ['Yellow sign', 'Brace when he charges. The sign beside his head turns yellow: attack once, and his own weight throws him back'],
  ['He goes low', 'Bracing does not stop that one. Dodge'],
];
// keyboard and mouse, then gamepad, then touch. {names} are filled in by input.js
const CONTROLS = {
  keys: [
    ['W A S D', 'Walk'],
    ['Shift', 'Tap to trot, hold to gallop'],
    ['Mouse', 'Look around'],
    ['Space', 'Jump. In a fight: dodge the way you steer'],
    ['Click or F', 'Attack. Steer left or right to choose the side, hold to push on'],
    ['Right click or C', 'Brace: face the rival and step sideways'],
    ...MOMENT,
    ['E or Q', 'Bugle'],
    ['R or Enter', 'Use what the sign shows'],
    ['Tab', 'Look at another animal'],
    ['Wheel', 'Closer or further away'],
    ['Esc', 'Pause'],
    ['T', 'Slow motion'],
    ['V', 'Side camera'],
    ['P', 'Photo'],
    ['M', 'Sound'],
  ],
  pad: [
    ['Left stick', 'Walk and trot'],
    ['RT', 'Gallop'],
    ['Right stick', 'Look around'],
    ['A', 'Jump. In a fight: dodge the way you steer'],
    ['X', 'Attack. Steer left or right to choose the side, hold to push on'],
    ['LT', 'Brace: face the rival and step sideways'],
    ...MOMENT,
    ['Y', 'Bugle'],
    ['B', 'Use what the sign shows'],
    ['RB', 'Look at another animal'],
    ['Up', 'Slow motion'],
    ['Back', 'Side camera'],
    ['Start', 'Pause. On a board: cross or stick to choose, A to press'],
  ],
  touch: [
    ['Left thumb', 'Walk. Push further to trot, all the way to gallop'],
    ['Right side', 'Drag to look around. Two fingers: closer or further away'],
    ['Attack', 'Steer left or right to choose the side, hold to push on'],
    ['Jump', 'In a fight: dodge the way you steer'],
    ['Brace', 'Hold it to face the rival and step sideways'],
    ...MOMENT,
    ['Bugle', 'Call your cows, or answer a rival'],
    ['Yellow button', 'Graze, drink, lie down and more'],
  ],
};
const SETS = [
  ['sound', 'Sound'],
  ['music', 'Music'],
  ['steady', 'Steady camera'],
  ['invert', 'Invert look'],
  ['side', 'Side camera'],
  ['slow', 'Slow motion'],
];

// how much a rival can take on easy, normal and hard, as roles.js has it
const HEART = [0.85, 1, 1.25],
  HARD = { young: 1.4, scar: 1.45 },
  tough = (h, l) => (l === 2 && HARD[h.role]) || HEART[clamp(l ?? 1, 0, 2)];
// the sign beside his head turns yellow when he is so many seconds away, on easy, normal and hard. The moment for the counter-blow is the
// last 0.26, 0.18 and 0.13 s (rival-mind.js, parry), and between seeing and pressing a hand needs a fifth of a second
const MEET = [0.42, 0.4, 0.38],
  STAND = 1.8; // seconds a note stands at least

export function makeHud(G) {
  const had = {},
    r = G.me.rig,
    KEY = 'rut-season-options',
    opt = { level: 1, sound: true, music: G.snd.musicOn ?? true, steady: G.calm, invert: false, side: false, slow: false, sense: 1 },
    v = new Vector3();
  let noteT = 0,
    hintT = 0,
    quiet = 0,
    fadeK = 0,
    fadeTo = 0,
    fadeV = 1,
    fadeDone = null,
    open = null, // the board that is up: 'pause' | 'end'
    last = null, // who had the focus before
    beatT = 0,
    tx = 0,
    ty = 0;

  // writes to the page only when something changed
  const set = (k, x, f) => {
    if (had[k] === x) return;
    had[k] = x;
    f(x);
  };
  const text = (id, t) => set(id + '.t', t, t => ($(id).textContent = t));
  const flag = (el, c, on) => set(el.id + '.' + c, !!on, on => el.classList.toggle(c, on));
  const prop = (id, k, x) => set(id + k, x, x => $(id).style.setProperty(k, x));

  // ---- words. {bugle} in a text becomes the key that does it
  function write(el, t) {
    el.replaceChildren();
    for (const part of t.split(/(\{\w+\})/)) {
      const m = part.match(/^\{(\w+)\}$/);
      if (!m) {
        if (part) el.append(part);
        continue;
      }
      const n = G.input?.name(m[1]) ?? m[1];
      if (!n) continue;
      const k = document.createElement('kbd');
      k.textContent = n;
      el.append(k);
    }
  }
  // the same thing is not said twice in a row, or it turns into nagging
  let lastNote = '',
    lastAt = -99;
  const often = {}, // how many times a note was shown lately, by its text
    line = []; // what waits for its turn: { t, time, now, w: seconds it has to wait at least }
  let stood = 9; // seconds the note on the screen has been there
  const again3 = t => t === lastNote && G.time - lastAt < 14 && G.time >= lastAt;
  function put(t, time, now) {
    if (!G.playing || again3(t)) return;
    lastNote = t;
    lastAt = G.time;
    // the same words three times in a row are enough, after that once a minute
    const o = (often[t] ??= { n: 0, at: 0 });
    if (Math.abs(G.time - o.at) > 60) o.n = Math.min(o.n, 2);
    if (!now && o.n > 2) return;
    o.n++;
    o.at = G.time;
    write($('note'), t);
    $('note').classList.add('on');
    noteT = Math.max(time, STAND);
    stood = 0;
    H.mute = 0;
  }
  const note = (t, time = 4, now = false) => {
    if (!t) {
      line.length = noteT = 0;
      return void $('note').classList.remove('on');
    }
    // while a chapter opens or closes, only the film itself has something to say
    if (!now && G.view.busy && G.story?.id && !G.story.goal) return;
    if (!G.playing || again3(t) || line.some(q => q.t === t)) return;
    // while he courts, her body speaks first and the sign follows
    const w = !now && G.court?.suit && !G.fighting ? 0.9 : 0;
    // what stands there can be read to the end first. In a fight only the newest word waits
    if (!w && !line.length && (noteT <= 0 || stood >= STAND)) return put(t, time, now);
    line.length = Math.min(line.length, G.fighting ? 0 : 1);
    line.push({ t, time, now: now || w > 0, w });
  };
  // a small sign that teaches one thing. It stays until it is taken away or its time is up
  const hint = (t, time = 9) => {
    H.said = t || '';
    if (!t) {
      hintT = 0;
      $('hint').classList.remove('on');
      return;
    }
    write($('hint'), t);
    $('hint').classList.add('on');
    hintT = time;
    H.mute = 0;
  };

  // ---- the strip at the top: north, and what matters around him
  const strip = $('compass'),
    letters = ['N', 'E', 'S', 'W'].map((l, i) => {
      const b = document.createElement('b');
      b.textContent = l;
      strip.append(b);
      return { el: b, a: Math.PI - (i * Math.PI) / 2, x: null }; // north is -z, east is +x... the sun rises over the road
    }),
    pins = Array.from({ length: 14 }, () => {
      const i = document.createElement('i');
      strip.append(i);
      return { el: i, x: null, c: '' };
    });
  let used = 0,
    wide = 400;
  const turn = a => wrap(a) * (-wide / 2 / 1.25); // 1.25 rad to each side
  const pin = (c, a, dim) => {
    if (used >= pins.length) return;
    const p = pins[used++],
      x = Math.round(clamp(turn(a), -wide / 2 + 14, wide / 2 - 14) * 2) / 2;
    if (p.c !== c) p.el.className = p.c = c;
    if (p.x !== x) p.el.style.transform = `translateX(${(p.x = x)}px)`;
    if (p.dim !== dim) p.el.style.opacity = p.dim = dim;
  };
  function compass() {
    const front = G.view.yaw + Math.PI,
      to = (x, z) => Math.atan2(x - r.pos.x, z - r.pos.z) - front;
    for (const l of letters) {
      const x = Math.round(turn(l.a - front) * 2) / 2;
      if (l.x !== x) l.el.style.transform = `translateX(${(l.x = x)}px)`;
    }
    used = 0;
    const g = G.story.goal;
    for (const h of G.cows)
      if (!h.dead && !h.away && !h.calf) {
        const mine = h.lord === G.pl,
          d = Math.hypot(h.e.rig.pos.x * h.s - r.pos.x, h.e.rig.pos.z * h.s - r.pos.z);
        if (mine || d < 45) pin(mine ? 'mine' : 'cow', to(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s), d < 25 ? 1 : 0.6);
      }
    if (G.pl.water < 0.35 && H.well) pin('water', to(H.well.x, H.well.z), 1);
    for (const h of G.bulls)
      if (!h.dead && !h.away && !h.veiled) {
        const d = Math.hypot(h.e.rig.pos.x * h.s - r.pos.x, h.e.rig.pos.z * h.s - r.pos.z);
        if (d < 60) pin('bull', to(h.e.rig.pos.x * h.s, h.e.rig.pos.z * h.s), h.mode === 'fight' ? 1 : d < 30 ? 0.9 : 0.55);
      }
    for (const c of G.story.calls || []) pin('call', to(c.x, c.z), 1);
    if (g?.spot) pin('goal', to(g.spot.x, g.spot.z), 1);
    for (let i = used; i < pins.length; i++)
      if (pins[i].c) {
        pins[i].el.className = pins[i].c = '';
        pins[i].el.style.opacity = pins[i].dim = 0;
      }
  }

  // ---- once per frame
  let beat = 0,
    known = 1e3, // calves he already knows about
    kinT = 0,
    inside = false; // a season was running a moment ago as well
  function update(raw) {
    const pl = G.pl,
      foe = G.playing ? G.rival.foe() : null,
      hunter = G.fighting && G.focus && HUNTER[G.focus.kind] ? G.focus : null,
      near =
        hunter || (foe && !foe.dead && Math.hypot(foe.e.rig.pos.x * foe.s - r.pos.x, foe.e.rig.pos.z * foe.s - r.pos.z) < 26 ? foe : foe?.dead ? foe : null),
      fight = !!near && (G.fighting || near.since < 6),
      story = G.story;
    set('fight', fight, on => body.classList.toggle('fight', on));
    set('locked', !!G.rival.lock, on => body.classList.toggle('locked', on));
    set('close', !fight && !!G.focus && G.focus.bull, on => body.classList.toggle('close', on));
    set('film', G.view.busy, on => body.classList.toggle('film', on));

    if ((beat = (beat + 1) % 2) === 0) {
      wide = had.w === innerWidth ? wide : ((had.w = innerWidth), $('compass').offsetWidth || 400);
      compass();
    }
    // the goal in one line, with how far it is or how much is left
    const g = story.goal;
    text('aim', g?.text || '');
    text('count', g?.n ? `${g.n[0]} of ${g.n[1]}` : g?.clock ? clock(g.clock) : '');
    text('far', g?.spot && g.far > 6 ? Math.round(g.far) + ' m' : '');
    set('goal', !!g?.text, on => ($('goal').hidden = !on));
    prop('part', '--v', g?.k == null ? 0 : clamp(g.k, 0, 1).toFixed(2));
    prop('risk', '--v', g?.risk == null ? 0 : clamp(g.risk, 0, 1).toFixed(2));

    // the rival: who, how he is doing, what he is about to do
    if (fight) {
      text('foename', near.name || HUNTER[near.kind] || (near.bull ? 'Rival bull' : 'Cow'));
      prop('foehp', '--v', clamp(near.hp / near.max, 0, 1).toFixed(3));
      prop('foest', '--v', clamp(near.stam ?? 1, 0, 1).toFixed(2));
      flag($('foest'), 'low', near.stam < 0.25);
      text('mood', near.dead ? 'Down' : near.stagger > 0 ? 'Open' : near.stam < 0.25 ? 'Tired' : near.hp < near.max * 0.35 ? 'Hurt' : '');
    }
    tell(fight ? near : null, raw);
    rhythm();

    // himself
    const poor = Math.min(pl.food, pl.water),
      hurt = pl.hp / pl.max;
    prop('hp', '--v', clamp(hurt, 0, 1).toFixed(3));
    prop('stam', '--v', clamp(pl.stam, 0, 1).toFixed(2));
    prop('stam', '--cap', pl.cap.toFixed(2));
    flag($('stam'), 'low', pl.stam < 0.2);
    let sore = 0;
    for (const k in spots) {
      const w = r.hurt[k] || 0;
      sore = Math.max(sore, w);
      set('w' + k, Math.round(clamp(w * 1.3, 0, 1) * 10) / 10, x => (spots[k].style.opacity = x));
    }
    const want = story.wants,
      eat = pl.food < 0.4 || G.needs.act === 'graze' || want === 'Graze',
      sip = pl.water < 0.4 || G.needs.act === 'drink' || want === 'Drink';
    quiet = fight || hurt < 0.98 || pl.stam < pl.cap - 0.03 || sore > 0.25 || eat || sip || story.mine > 0 ? 0 : quiet + raw;
    flag($('me'), 'quiet', quiet > 3);
    flag($('food'), 'off', !eat);
    flag($('food'), 'low', pl.food < 0.2);
    flag($('water'), 'off', !sip);
    flag($('water'), 'low', pl.water < 0.2);
    set('fv', pl.food.toFixed(2), x => $('food').style.setProperty('--v', x));
    set('wv', pl.water.toFixed(2), x => $('water').style.setProperty('--v', x));
    flag($('harem'), 'off', !(story.mine > 0));
    text('harem', story.mine === 1 ? '1 cow' : (story.mine || 0) + ' cows');
    // how many calves there will be: shown for a while whenever it has changed, and on the board
    const due = (story.id && story.id !== 'june' && story.stats.sired) || 0;
    if (due > known && inside) {
      kinT = 14;
      G.snd.chime?.('extra');
    }
    known = due;
    inside = !!story.id;
    kinT = Math.max(0, kinT - raw);
    flag($('kin'), 'off', !(kinT > 0 && due));
    text('kin', due === 1 ? '1 calf in June' : due + ' calves in June');
    const faint = G.playing && !pl.dead ? clamp((0.34 - hurt) / 0.3, 0, 1) : 0;
    set('faint', (faint * (0.75 + 0.25 * Math.sin(G.time * 5))).toFixed(1), x => ($('faint').style.opacity = x));
    if (faint > 0.2 && (beatT -= raw) < 0) {
      beatT = 1.1 - 0.4 * faint;
      G.snd.heart?.(faint);
    }

    // what can be done here
    const o = G.playing && !pl.dead && !G.view.busy ? G.offers() : null,
      verb = o?.verb || '';
    if (had.verb !== verb || had.dev !== G.input.device) {
      had.verb = verb;
      had.dev = G.input.device;
      const b = $('use'),
        t = $('touse');
      if (verb) {
        write(b, '{use} ' + verb);
        t.textContent = verb;
      }
      b.classList.toggle('off', !verb);
      t.hidden = !verb;
    }
    set('hop', fight ? 'Dodge' : 'Jump', t => ($('hop').textContent = t));
    set('held', G.input.bracing, on => document.querySelector('[data-act=brace]').classList.toggle('held', on));

    H.mute += raw;
    // the words wait while a board covers them
    const run = open ? 0 : raw;
    stood += run;
    for (const q of line) q.w -= run;
    if (line.length && line[0].w <= 0 && (noteT <= 0 || stood >= STAND)) {
      const q = line.shift();
      put(q.t, q.time, q.now);
    }
    if (noteT > 0 && (noteT -= run) <= 0) $('note').classList.remove('on');
    if (hintT > 0 && (hintT -= run) <= 0) hint(null);
    once(eat || sip, fight);
    set('gait', doing(), t => ($('gait').textContent = t));

    if (fadeK !== fadeTo) {
      fadeK = fadeTo > fadeK ? Math.min(fadeTo, fadeK + raw * fadeV) : Math.max(fadeTo, fadeK - raw * fadeV);
      $('fade').style.opacity = fadeK;
      if (fadeK === fadeTo && fadeDone) {
        const f = fadeDone;
        fadeDone = null;
        f();
      }
    }
    if (G.view.photo) set('still', G.view.idle > 2.5 && G.input.device !== 'pad', on => body.classList.toggle('still', on));
  }
  // three things that are said a single time, when nothing else is going on
  let warned = false,
    deaf = 0;
  function once(icons, fight) {
    if (!G.playing || open || fight || G.view.busy || G.pl.dead || noteT > 0 || line.length || !G.story.goal) return;
    if (frail && !warned) {
      warned = true;
      return note('This window forgets your season when you close it', 6);
    }
    // a browser gives sound only after a key or a click, and a gamepad is neither
    if (!deaf && G.input.device === 'pad' && opt.sound && G.snd.ctx?.state === 'suspended') {
      deaf = 1;
      return note('For sound, press any key or click once', 6);
    }
    if (icons && !opt.named && !H.said) {
      opt.named = true;
      keep();
      note('The drop is water, the grass is food. Red means: soon', 6);
    }
  }
  const clock = s => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const doing = () =>
    r.dead
      ? 'Down'
      : r.mode === 'lock'
        ? 'Locked on'
        : r.mode === 'hurt'
          ? 'Hurt'
          : r.air
            ? 'Leaping'
            : r.mode === 'attack'
              ? 'Charging'
              : r.mode === 'bugle'
                ? 'Bugling'
                : G.needs.act
                  ? { graze: 'Grazing', drink: 'Drinking', lie: 'Lying down', rub: 'Rubbing', wallow: 'Wallowing' }[G.needs.act] || 'Busy'
                  : r.v < 0.1
                    ? r.graze > 0.5
                      ? 'Grazing'
                      : 'Standing'
                    : r.v < 2.4
                      ? 'Walking'
                      : r.v < 6.6
                        ? 'Trotting'
                        : 'Galloping';

  // ---- the wounds on the drawing
  const spots = {},
    blob = document.querySelector('#elk g');
  for (const k in SPOT) {
    const c = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    ['cx', 'cy', 'r'].forEach((a, i) => c.setAttribute(a, SPOT[k][i]));
    blob.append(c);
    spots[k] = c;
  }

  // ---- what the rival is about to do, beside his head
  const SAY = { charge: 'He charges', hook: 'He swings', gore: 'He goes low', barge: 'He leans in', jab: 'He stabs', spring: 'It springs' },
    HUNTER = { wolf: 'Wolf', bear: 'Bear' },
    // a wolf that crouches is about to bite
    leap = { kind: 'spring', k: 0, eta: 0 },
    // from the last sign to the blow itself
    due = { who: null, kind: '', k: 1, eta: 0 },
    crouch = h => (h.do?.k === 'tell' && h.do.t > 0 ? Object.assign(leap, { k: h.do.t / h.do.T, eta: h.do.T - h.do.t }) : null);
  function tell(foe, raw) {
    let t = foe && !foe.dead && !G.rival.lock ? (G.rival.tell?.(foe) ?? crouch(foe)) : null;
    const el = $('tell');
    if (t) Object.assign(due, { who: foe, kind: t.kind, eta: t.eta ?? 1 });
    else if (foe && due.who === foe && !foe.dead && !G.rival.lock && foe.e.rig.mode === 'attack' && (due.eta -= G.dt) > 0) t = due;
    else due.who = null;
    if (!t) {
      flag(el, 'on', false);
      return;
    }
    foe.e.bonePos('head', v);
    v.y += 0.95 * foe.s;
    v.project(G.cam);
    const w = innerWidth,
      h = innerHeight,
      x = clamp(((v.x + 1) / 2) * w, 60, w - 60) - 34,
      y = clamp(((1 - v.y) / 2) * h, 130, h * 0.6);
    const k = had['tell.on'] ? 1 - Math.exp(-14 * raw) : 1;
    tx += (x - tx) * k;
    ty += (y - ty) * k;
    el.style.transform = `translate(${tx.toFixed(1)}px,${ty.toFixed(1)}px)`;
    text('telling', SAY[t.kind] || 'Watch his head');
    prop('tell', '--v', clamp(t.k ?? 0, 0, 1).toFixed(2));
    // red: it is coming. Yellow: he charges, and a blow now meets him head on and throws him back. A swing or a low blow cannot be
    // met like that (tried out: 0 of 18). Only for who faces him and has not hammered
    const eta = t.eta ?? 1,
      dx = foe.e.rig.pos.x * foe.s - r.pos.x,
      dz = foe.e.rig.pos.z * foe.s - r.pos.z;
    flag(
      el,
      'hot',
      !!foe.bull &&
        t.kind === 'charge' &&
        foe.e.rig.mode === 'attack' &&
        eta <= MEET[clamp(G.level ?? 1, 0, 2)] &&
        Math.abs(wrap(Math.atan2(dx, dz) - r.yaw)) < 0.45 &&
        !(G.time - G.input.tapped < 0.55),
    );
    flag(el, 'soon', !!t.now || eta < (t.kind === 'charge' ? 0.75 : 0.45));
    flag(el, 'on', v.z < 1);
  }
  // antlers locked: push while the mark is in the field. The line below shows who is giving way
  function rhythm() {
    const L = G.rival.lock,
      mine = L && (L.a === G.pl || L.b === G.pl);
    flag($('beat'), 'on', mine);
    if (!mine) return;
    const el = $('beat'),
      b = L.beat ?? null,
      w = L.window || [0.4, 0.6],
      u = el.querySelector('u'),
      s = el.querySelector('s'),
      e = el.querySelector('em');
    set('bw', b == null ? '' : w[0].toFixed(2) + w[1].toFixed(2), x => {
      u.style.left = w[0] * 100 + '%';
      u.style.right = (1 - w[1]) * 100 + '%';
      u.hidden = s.hidden = !x;
    });
    if (b != null) {
      s.style.left = (clamp(b, 0, 1) * 100).toFixed(1) + '%';
      flag(el, 'hit', b >= w[0] && b <= w[1]);
    }
    // which way his weight hangs: pushing to that side turns his head
    flag(el, 'left', L.side > 0);
    flag(el, 'right', L.side < 0);
    const adv = clamp(((L.a === G.pl ? L.adv : -L.adv) || 0) / (L.need || 1.7), -1, 1);
    e.style.transform = `scaleX(${adv.toFixed(2)})`;
  }

  // ---- boards
  const show = (id, on) => {
    $(id).classList.toggle('on', on);
    open = on ? id : null;
    H.open = !!open;
    body.classList.toggle('menu', on);
    if (on) {
      last = document.activeElement;
      document.exitPointerLock?.();
      G.input.release();
      $(id).querySelector('.main').focus?.({ preventScroll: true });
    } else last?.focus?.({ preventScroll: true });
  };
  let wasSlow = 1;
  function pause(on) {
    if (on === !!G.paused || (on && (!G.playing || open))) return;
    G.paused = on;
    if (on) {
      wasSlow = G.slowT;
      const c = CONTROLS[G.input.device];
      $('ctl').replaceChildren(
        ...c.flatMap(([k, t]) => {
          const a = document.createElement('dt'),
            b = document.createElement('dd');
          for (const part of k.split(/( or )/)) {
            if (part === ' or ') a.append(part);
            else {
              const e = document.createElement('kbd');
              e.textContent = G.input.key(part);
              a.append(e);
            }
          }
          b.textContent = t;
          return [a, b];
        }),
      );
      const { mine, stats, where } = G.story,
        due = stats.sired || 0;
      $('where').textContent = [where, mine > 0 && (mine === 1 ? '1 cow' : mine + ' cows'), due > 0 && (due === 1 ? '1 calf in June' : due + ' calves in June')]
        .filter(Boolean)
        .join(', ');
      $('retry').hidden = !G.story.id;
      $('retry').textContent = G.story.id === 'free' ? 'New free roam' : 'Start chapter again';
      G.snd.hold = true; // a phone call does not bring the sound back while the board is up
      G.snd.ctx?.suspend?.();
    } else {
      calm();
      G.snd.hold = false;
      if (!G.snd.muted) G.snd.ctx?.resume?.();
    }
    G.slow = G.slowT = on ? 0 : wasSlow;
    show('pause', on);
  }
  function photo(on) {
    if (on === G.view.photo || (on && G.view.busy)) return;
    if (on) {
      if (G.paused) pause(false);
      wasSlow = G.slowT;
      document.exitPointerLock?.();
    }
    G.view.photo = on;
    if (!on) G.view.zoom = 1;
    G.slow = G.slowT = on ? 0 : wasSlow;
    body.classList.toggle('photo', on);
    G.view.idle = 0;
  }
  // the season is over: what became of it
  function sums(title, line, rows, again) {
    $('et').textContent = title;
    $('says').textContent = line;
    $('sums').replaceChildren(
      ...rows.flatMap(([k, t]) => {
        const a = document.createElement('dt'),
          b = document.createElement('dd');
        a.textContent = k;
        b.textContent = t;
        return [a, b];
      }),
    );
    $('on').textContent = again || 'Free roam';
    show('end', true);
  }

  // ---- a chapter opens: its name over the picture
  const card = (when, name, line) => {
    $('card').classList.toggle('on', !!name);
    if (!name) return;
    $('when').textContent = when || '';
    $('name').textContent = name;
    $('line').textContent = line || '';
  };
  // to black (or back) in so many seconds, then done()
  const fade = (to, time = 0.8, done = null) => {
    fadeTo = to;
    fadeV = 1 / Math.max(time, 0.01);
    fadeDone = done;
    if (fadeK === to) {
      fadeDone = null;
      done?.();
    }
  };

  // ---- down
  const flash = () => {
    const e = $('hurt');
    e.classList.remove('on');
    void e.offsetWidth;
    e.classList.add('on');
  };
  const down = on => {
    body.classList.toggle('down', on);
    if (!on) return;
    note(null);
    hint(null);
    const w = G.story.fell?.() || { why: 'The meadow belongs to somebody else for now.', verb: 'Get up' };
    $('why').textContent = w.why;
    $('up').textContent = w.verb;
  };
  const again = () => {
    if (!G.pl.dead) return;
    if (G.story.again?.()) return;
    G.herd.rise();
  };

  // ---- options
  try {
    Object.assign(opt, JSON.parse(localStorage.getItem(KEY) || '{}'));
  } catch {
    /* storage is not available here: the options last until the page is closed */
  }
  opt.side = opt.slow = false;
  // does this window keep anything at all?
  let frail = false;
  try {
    localStorage.setItem('rut-season-try', '1');
    frail = localStorage.getItem('rut-season-try') !== '1';
    localStorage.removeItem('rut-season-try');
  } catch {
    frail = true;
  }
  const keep = () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(opt));
    } catch {
      /* same */
    }
  };
  const rows = {};
  for (const [k, t] of SETS) {
    const b = document.createElement('button'),
      s = document.createElement('b');
    b.className = 'set';
    b.append(t, s);
    b.addEventListener('click', () => option(k, !opt[k]));
    $('sets').append(b);
    rows[k] = { b, s };
  }
  function option(k, x) {
    opt[k] = x;
    const o = rows[k];
    if (o) {
      o.b.setAttribute('aria-pressed', !!x);
      o.s.textContent = x ? 'On' : 'Off';
    }
    if (k === 'sound') G.snd.mute(!x);
    if (k === 'music') G.snd.music?.(x);
    if (k === 'steady') {
      G.view.steady = x;
      body.classList.toggle('calm', x);
    }
    if (k === 'invert') G.view.invert = x;
    if (k === 'side') G.side = x;
    if (k === 'slow') {
      wasSlow = x ? 0.22 : 1;
      G.slowT = G.paused ? 0 : wasSlow;
    }
    if (k === 'sense') {
      G.view.sense = x;
      $('sense').value = x;
    }
    if (k === 'level') {
      // the bulls who are already there are measured again, and keep the same part of their health
      for (const h of G.bulls || []) {
        const q = h.role && h.max ? tough(h, x) / tough(h, G.level) : 1;
        if (q === 1) continue;
        const part = h.hp / h.max;
        h.max = Math.round(h.max * q);
        h.hp = h.max * part;
      }
      G.level = x;
      for (const b of document.querySelectorAll('[data-level]')) b.setAttribute('aria-pressed', +b.dataset.level === x);
    }
    if (k !== 'side' && k !== 'slow') keep();
  }
  for (const b of document.querySelectorAll('[data-level]')) b.addEventListener('click', () => option('level', +b.dataset.level));
  $('sense').addEventListener('input', () => option('sense', +$('sense').value));

  // ---- title and buttons. The first button is wired up again by game.js, which starts the game
  const start = pick => {
    G.input.grab?.();
    G.pick = pick;
    G.play();
  };
  // whatever would throw something away is asked once more: the first press changes the words, the second one does it
  const asked = [];
  const calm = () => asked.forEach(f => f());
  const sure = (b, ask, f, need) => {
    let was = '',
      at = 0,
      timer = 0;
    const back = () => {
      clearTimeout(timer);
      if (was) b.textContent = was;
      was = '';
    };
    asked.push(back);
    b.addEventListener('blur', back);
    b.addEventListener('click', () => {
      if (was && performance.now() - at < 350) return; // a double click is not an answer
      if (was || !need()) {
        back();
        return f();
      }
      was = b.textContent;
      b.textContent = ask;
      at = performance.now();
      timer = setTimeout(back, 6000);
    });
  };
  const quit = () => {
    G.story.keep?.();
    location.reload();
  };
  $('go').addEventListener('click', () => {
    G.input.grab?.();
    G.pick = G.test && !G.season ? null : G.story.saved ? 'on' : 'new';
  });
  sure(
    $('new'),
    'Really start over?',
    () => start('new'),
    () => !!G.story.saved,
  );
  $('free').addEventListener('click', () => start('free'));
  $('resume').addEventListener('click', () => {
    G.input.grab?.();
    pause(false);
  });
  sure(
    $('retry'),
    'Really start over?',
    () => {
      G.input.grab?.();
      pause(false);
      if (G.story.id === 'free') forget();
      G.story.go(G.story.id);
    },
    () => true,
  );
  $('snap').addEventListener('click', () => photo(true));
  $('leave').addEventListener('click', quit);
  $('back').addEventListener('click', () => photo(false));
  $('up').addEventListener('click', again);
  $('on').addEventListener('click', () => {
    G.input.grab?.();
    show('end', false);
    G.story.go('free');
  });
  $('over').addEventListener('click', quit);
  const things = el => [...el.querySelectorAll('button,input')].filter(b => !b.hidden && b.offsetParent !== null);
  // Tab stays inside a board that is up
  addEventListener('keydown', e => {
    if (e.code === 'Escape' && open === 'pause') {
      e.stopImmediatePropagation?.();
      e.preventDefault();
      return pause(false);
    }
    if (e.code !== 'Tab' || !open) return;
    const f = things($(open)),
      i = f.indexOf(document.activeElement);
    if (e.shiftKey ? i <= 0 : i === f.length - 1) {
      e.preventDefault();
      f[e.shiftKey ? f.length - 1 : 0].focus();
    }
  });
  // the title and the boards under a gamepad: cross or stick choose, A presses, B goes back, Start goes on
  const byPad = i => {
    const el = open ? $(open) : !G.playing && body.classList.contains('ready') ? $('title') : null;
    if (!el) return;
    const l = things(el),
      f = document.activeElement,
      at = l.indexOf(f),
      main = el.querySelector('.main');
    if (i === 1 || i === 9) {
      if (open === 'pause') pause(false);
      else if (i === 9 && !open) main.click();
      return;
    }
    if (i === 0) return (at < 0 ? main : f).click();
    if (i < 12) return;
    if (f === $('sense') && i > 13) return option('sense', clamp(Math.round(+f.value * 10 + (i === 15 ? 1 : -1)) / 10, 0.4, 2));
    if (at < 0) return main.focus();
    const d = i === 13 || i === 15 ? 1 : -1,
      group = b => b.closest?.('.pick');
    let n = at;
    // up and down leave a row of three in one step
    do n = (n + d + l.length) % l.length;
    while (i < 14 && n !== at && group(f) && group(f) === group(l[n]));
    l[n].focus();
  };
  // the right stick moves a board that is longer than the screen
  const scroll = y => {
    const el = open && $(open).firstElementChild;
    if (el) el.scrollTop += y;
  };
  // called once the story knows whether there is something to go on with
  const title = saved => {
    $('go').replaceChildren(saved ? 'Continue' : 'New season');
    if (saved) {
      const s = document.createElement('small');
      s.textContent = saved;
      $('go').append(s);
    }
    $('new').hidden = !saved;
    // a free roam that was put away goes on where it was
    const roam = kept();
    $('free').replaceChildren('Free roam');
    if (roam) {
      const s = document.createElement('small');
      s.textContent = 'Go on: day ' + roam.day;
      $('free').append(s);
    }
  };

  const H = {
    update,
    note,
    hint,
    said: '',
    mute: 0, // seconds since the last sign went up
    flash,
    down,
    again,
    card,
    fade,
    pause,
    photo,
    sums,
    option,
    title,
    pad: byPad,
    scroll,
    open: false,
    opt,
    well: null, // the nearest water, for the strip at the top
    get dark() {
      return fadeK;
    },
    ping() {
      const e = $('goal');
      e.classList.remove('ping');
      void e.offsetWidth;
      e.classList.add('ping');
    },
    // after everything else exists
    begin() {
      for (const k in opt) option(k, opt[k]);
    },
  };
  G.note = note;
  G.level = opt.level;
  return H;
}
