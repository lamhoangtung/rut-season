// Keyboard, mouse, touch and gamepad, turned into where the elk wants to go and what it wants to do.
// What is pressed a moment too early is kept for a moment and done as soon as the elk is free to do it.
import { clamp, lerp, wrap } from './elk-math.js';
const $ = i => document.getElementById(i);

const KEEP = 0.15, // seconds a press waits for its moment
  LATE = 0.15, // seconds after losing speed in which a jump still gets the run-up
  HOLD = 0.24; // seconds after which a press counts as held
export const PACE = { slow: 0.75, walk: 1.75, trot: 4.3, gallop: 10.8, side: 1.05, close: 1.5 }; // side = stepping sideways or backwards, close = walking at a rival he faces

// what the buttons are called, by what the player holds in their hands
const NAMES = {
  keys: { attack: 'Click', brace: 'Right click', jump: 'Space', dodge: 'Space', bugle: 'E', use: 'R', run: 'Shift', focus: 'Tab', walk: 'W A S D', slow: 'T' },
  pad: { attack: 'X', brace: 'LT', jump: 'A', dodge: 'A', bugle: 'Y', use: 'B', run: 'RT', focus: 'RB', walk: 'the left stick', slow: 'Up' },
  touch: {
    attack: 'Attack',
    brace: 'Brace',
    jump: 'Jump',
    dodge: 'Dodge',
    bugle: 'Bugle',
    use: 'the yellow button',
    run: 'push the stick all the way',
    focus: '',
    walk: 'the stick',
    slow: '',
  },
};

export function makeInput(G) {
  const keys = {},
    stick = { x: 0, y: 0, on: false },
    { view, me, renderer, pl } = G,
    r = me.rig,
    inp = { dir: null, speed: 0, hold: false, face: null, brace: false },
    queue = { n: null, t: 0, o: null },
    want = { x: 0, z: 0, m: 0 }; // direction asked for, in the view: x right, z towards the camera
  let hold = 0, // seconds the attack button has been down, 0 = up
    down = false,
    gored = false,
    braceKey = false,
    braceTouch = false,
    bracing = false,
    trot = false, // tapping the run key keeps him trotting
    runT = 0,
    fast = 0, // speed he had a moment ago
    fastT = 0,
    moving = 0,
    film = false, // a film was running at the last look
    stale = false, // the stick or a walking key has been held since before it began
    device = G.touch ? 'touch' : 'keys',
    padB = [];

  const I = {
    keys,
    stick,
    bot: null, // tests put what a player would do here: { x, z, run, brace } in the view, or { dir, speed }
    get device() {
      return device;
    },
    tapped: -9, // when attack was pressed last
    // where the mouse cannot be held (a page in a frame) the sure key for a blow is F
    name: k => (k === 'attack' && device === 'keys' && G.dragging ? I.key('F') : I.key(NAMES[device][k] ?? k)),
    // a letter as it is printed on this keyboard: the keys go by their place
    key: s => (device === 'keys' && /^[A-Z]( [A-Z])*$/.test(s) ? s.replace(/[A-Z]/g, l => letters?.get('Key' + l)?.toUpperCase() || l) : s),
    // the click that starts or resumes the game also catches the mouse. Where that is refused nothing is lost: the next click asks again
    grab() {
      if (device !== 'keys' || G.touch || locked()) return;
      try {
        el.requestPointerLock?.()?.catch?.(refused);
      } catch {
        refused();
      }
    },
    act,
    read,
    release,
    get bracing() {
      return bracing;
    },
    get want() {
      return want;
    },
  };
  G.focus = null; // the animal the bull has his eye on
  G.fighting = false;
  // while a rival is at him, and a moment longer, there is nothing else to do: no grazing, no courting
  const offers = G.offers;
  let busy = 0;
  G.offers = () => (busy > 0 ? null : offers());
  const use = d => {
    if (device === d) return;
    device = d;
    document.body.classList.toggle('padded', d === 'pad');
    corner();
    G.fire('device', { d });
  };

  // ---- doing things
  // which side of the elk the player is steering to: 1 its left, -1 its right, 0 neither. back = how much backwards
  function lean() {
    if (want.m < 0.3) return { side: 0, back: 0 };
    const a = wrap(Math.atan2(want.x, want.z) + view.yaw - (G.focus && G.fighting ? bearing(G.focus) : r.yaw)),
      s = Math.sin(a);
    return { side: Math.abs(s) > 0.38 ? Math.sign(s) : 0, back: -Math.cos(a) };
  }
  const bearing = h => Math.atan2(h.e.rig.pos.x * h.s - r.pos.x, h.e.rig.pos.z * h.s - r.pos.z);
  const range = h => Math.hypot(h.e.rig.pos.x * h.s - r.pos.x, h.e.rig.pos.z * h.s - r.pos.z);
  const DO = {
    attack() {
      if (G.rival.lock) {
        G.rival.player('attack', { side: lean().side });
        return true;
      }
      if (r.mode && r.mode !== 'bugle' && r.mode !== 'hurt') return false;
      const { side } = lean();
      G.rival.player(side > 0 ? 'left' : side < 0 ? 'right' : 'attack', { side, hold: down });
      return r.mode === 'attack';
    },
    gore() {
      G.rival.player('gore', { side: lean().side, hold: true });
      return true;
    },
    jump() {
      if (G.focus && G.fighting && range(G.focus) < 13 && !(r.v > 7)) return DO.dodge();
      if (G.rival.lock) return DO.dodge();
      // lost his speed against the log a blink ago: he still has the run-up
      if (fastT > 0 && fast > r.v && !r.mode) r.v = lerp(r.v, fast, 0.85);
      return r.jump() !== false;
    },
    dodge() {
      if (r.mode === 'attack' && r.t < 0.5) return false;
      const { side, back } = lean(),
        o = { side: side || 0, back: !side && back > -0.3 };
      if (!o.side && !o.back) o.side = Math.random() < 0.5 ? 1 : -1;
      if (G.rival.tell) {
        const was = r.mode;
        G.rival.player('dodge', o);
        return r.mode !== was || r.mode === 'dodge' || G.rival.lock;
      }
      return r.dodge(o) !== false;
    },
    bugle: () => r.bugle() !== false,
    use() {
      const o = G.offers();
      if (!o) return false;
      o.run();
      return true;
    },
  };
  function press(n, o) {
    if (n === 'attack') I.tapped = G.time;
    if (DO[n](o)) return;
    queue.n = n;
    queue.t = KEEP;
    queue.o = o;
  }
  function act(n) {
    if (view.photo) {
      if (n === 'photo' || n === 'pause') G.hud.photo(false);
      return;
    }
    if (!G.playing) return;
    if (n === 'pause') return G.hud.pause(!G.paused);
    if (G.paused) return;
    if (view.busy) {
      if (n !== 'slow' && n !== 'mute' && n !== 'side') view.skip();
      return;
    }
    if (pl.dead) {
      if (pl.gone > 1.6 && (n === 'jump' || n === 'attack' || n === 'use')) G.hud.again();
      return;
    }
    if (n === 'slow') {
      G.slowT = G.slowT < 1 ? 1 : 0.22;
      G.hud.option('slow', G.slowT < 1);
    } else if (n === 'side') {
      G.side = !G.side;
      G.hud.option('side', G.side);
    } else if (n === 'mute') G.hud.option('sound', G.snd.muted);
    else if (n === 'photo') G.hud.photo(true);
    else if (n === 'focus') next();
    else if (n === 'brace') braceTouch = true;
    else if (DO[n]) {
      if (n !== 'use' && G.needs.act) {
        // busy grazing or lying down: get out of it first, then do what was asked
        G.needs.stop();
        queue.n = n;
        queue.t = 1.6;
        return;
      }
      press(n);
    }
  }

  // ---- whom he has his eye on
  const seen = h => !h.dead && !h.away && h !== pl;
  function next() {
    // the next animal to the right, starting from the one he is looking at
    const a0 = view.yaw + Math.PI,
      list = G.all.filter(h => seen(h) && range(h) < 45).map(h => ({ h, a: wrap(a0 - bearing(h)) }));
    if (!list.length) return (G.focus = null);
    list.sort((p, q) => p.a - q.a);
    const i = list.findIndex(o => o.h === G.focus);
    G.focus = i < 0 ? list.reduce((p, q) => (Math.abs(q.a) < Math.abs(p.a) ? q : p)).h : list[(i + 1) % list.length].h;
    G.focusT = 0;
    G.fire('focus', { who: G.focus });
  }
  function watch(dt) {
    const lock = G.rival.lock,
      foe = lock ? (lock.a === pl ? lock.b : lock.a) : null;
    let near = foe,
      nd = 24;
    if (!foe)
      for (const h of G.all)
        if (seen(h) && h.mode === 'fight') {
          const d = range(h) * (h === G.focus ? 0.7 : 1); // no flicking between two of them
          if (d < nd) {
            nd = d;
            near = h;
          }
        }
    // wolves and bears are not in the herd's list. The one that crouches to spring counts as the nearest
    let springs = false;
    if (!foe && G.wild?.foes)
      for (const h of G.wild.foes()) {
        if (h.mode !== 'fight') continue;
        const now = h.do?.k === 'tell',
          d = range(h) * (now ? 0.6 : h === G.focus ? 0.8 : 1);
        if (d < Math.min(nd, 9)) {
          nd = d;
          near = h;
          springs = now;
        }
      }
    G.fighting = !!near && !pl.dead;
    busy = G.fighting ? 1.5 : Math.max(0, busy - dt);
    if (near && (G.focus !== near || !G.focus) && (foe || springs || !G.focus || G.focus.mode !== 'fight' || range(G.focus) > nd + 3)) G.focus = near;
    if (G.focus && (!seen(G.focus) || range(G.focus) > 50)) G.focus = null;
    // he forgets about it when nothing happens
    G.focusT = G.fighting || bracing ? 0 : (G.focusT || 0) + dt;
    if (G.focus && G.focusT > 6) G.focus = null;
  }
  // bracing without a rival: the likeliest animal in front of him
  function pickup() {
    if (G.focus) return;
    let best = null,
      bq = 22;
    for (const h of G.all)
      if (seen(h)) {
        const q = range(h) * (1 + 1.4 * Math.abs(wrap(view.yaw + Math.PI - bearing(h)))) * (h.bull ? 0.6 : 1.2);
        if (q < bq) {
          bq = q;
          best = h;
        }
      }
    G.focus = best;
  }

  // ---- keyboard
  let letters = null;
  try {
    navigator.keyboard
      ?.getLayoutMap?.()
      ?.then(m => (letters = m))
      ?.catch(() => {});
  } catch {
    /* the letters of an American keyboard it is */
  }
  const map = {
    Space: 'jump',
    KeyF: 'attack',
    KeyE: 'bugle',
    KeyQ: 'bugle',
    KeyR: 'use',
    Enter: 'use',
    Tab: 'focus',
    KeyT: 'slow',
    KeyV: 'side',
    KeyM: 'mute',
    KeyP: 'photo',
    Escape: 'pause',
  };
  addEventListener('keydown', e => {
    if (e.metaKey || e.altKey || e.ctrlKey) return; // those belong to the browser
    if (e.code === 'Escape' && G.playing) {
      e.preventDefault();
      if (!e.repeat) act('pause');
      return;
    }
    if (!G.playing || G.paused || G.hud.open) return; // menus are ordinary buttons
    if (/^(Arrow|Space|Tab)/.test(e.code)) e.preventDefault();
    if (e.repeat) return;
    use('keys');
    keys[e.code] = 1;
    if (e.code === 'KeyF') push(true);
    if (/^Shift/.test(e.code)) runT = G.time;
    if (map[e.code]) act(map[e.code]);
  });
  addEventListener('keyup', e => {
    // a Mac does not say that a letter was let go while Cmd was down
    if (/^Meta/.test(e.code)) return release();
    keys[e.code] = 0;
    if (e.code === 'KeyF') push(false);
    if (/^Shift/.test(e.code) && G.time - runT < 0.26 * Math.max(G.slow, 0.2)) trot = !trot || r.v > 6;
  });
  const push = on => {
    down = on;
    hold = 0;
    gored = false;
  };
  // the stick waits in its corner until it has been pushed once, then it comes up wherever the thumb lands
  let learned = false;
  function corner() {
    const s = $('stick'),
      wait = !learned && device === 'touch';
    s.style.cssText = wait ? '' : 'opacity:0';
    s.classList.toggle('wait', wait);
  }
  corner();
  function release() {
    for (const k in keys) keys[k] = 0;
    push(false);
    braceKey = braceTouch = false;
    stick.x = stick.y = 0;
    stick.on = false;
    queue.n = null;
    // a thumb that stays on the glass takes hold again with its next move
    for (const k in T) delete T[k];
    pinch = 0;
    corner();
  }
  addEventListener('blur', release);

  // ---- mouse: locked to the view where allowed, dragged where not
  const el = renderer.domElement;
  let drag = null,
    tap = 0; // when the button went down on a view that does not hold the mouse
  const locked = () => document.pointerLockElement === el;
  // framed: drag to look instead, and attack with F or a short click. Right after Escape a browser also says no, but only for a second
  let held = false;
  const refused = () => {
    if (!held) G.dragging = true;
  };
  el.addEventListener('pointerdown', e => {
    if (!G.playing || e.pointerType === 'touch' || G.paused) return;
    use('keys');
    if (view.busy) return act('attack');
    if (e.button === 2) {
      braceKey = true;
      if (!locked()) drag = { x: e.clientX, y: e.clientY };
      return;
    }
    if (locked() || (view.photo && !drag)) {
      if (e.button === 0 && !view.photo) {
        push(true);
        act('attack');
      } else drag = { x: e.clientX, y: e.clientY };
      return;
    }
    drag = { x: e.clientX, y: e.clientY };
    tap = e.button === 0 && !view.photo ? performance.now() : 0;
    try {
      el.requestPointerLock?.()?.catch?.(refused);
    } catch {
      refused();
    }
  });
  addEventListener('pointermove', e => {
    if (locked()) view.look(e.movementX, e.movementY, 0.0024);
    else if (drag && e.pointerType !== 'touch') {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) > 5) tap = 0;
      view.look(e.clientX - drag.x, e.clientY - drag.y, 0.0045);
      drag.x = e.clientX;
      drag.y = e.clientY;
    }
  });
  addEventListener('pointerup', e => {
    if (e.pointerType === 'touch') return;
    if (e.button === 2) braceKey = false;
    else push(false);
    // where the mouse cannot be held, a short click without a drag is the attack
    if (tap && drag && e.button === 0 && !locked() && performance.now() - tap < 260) act('attack');
    tap = 0;
    drag = null;
  });
  document.addEventListener('pointerlockchange', () => {
    if (locked()) {
      drag = null;
      held = true;
      G.dragging = false;
    } else if (G.playing && !G.paused && !pl.dead && !view.photo && !G.hud.open && !document.hidden && !G.test && device === 'keys') G.hud.pause(true); // Escape gave the mouse back
  });
  el.addEventListener('contextmenu', e => e.preventDefault());
  el.addEventListener('wheel', e => G.playing && view.nearer(1 + clamp(e.deltaY, -120, 120) * 0.0009), { passive: true });

  // ---- touch: the left side steers, the right side looks
  const T = {};
  let pinch = 0;
  const spread = () => {
    const l = Object.values(T).filter(q => !q.L);
    return l.length > 1 ? Math.hypot(l[0].x - l[1].x, l[0].y - l[1].y) : 0;
  };
  function land(t) {
    const L = t.clientX < innerWidth * 0.46 && !stick.on && !view.photo;
    if (L) {
      stick.on = true;
      $('stick').classList.remove('wait');
      $('stick').style.cssText = `left:${t.clientX}px;top:${t.clientY}px;opacity:1`;
    }
    return (T[t.identifier] = { L, x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, at: performance.now() });
  }
  el.addEventListener(
    'touchstart',
    e => {
      e.preventDefault();
      if (!G.playing) return;
      use('touch');
      for (const t of e.changedTouches) land(t);
      pinch = spread();
    },
    { passive: false },
  );
  el.addEventListener(
    'touchmove',
    e => {
      e.preventDefault();
      for (const t of e.changedTouches) {
        const q = T[t.identifier] || (G.playing && !G.paused && !G.hud.open && !pl.dead ? land(t) : null);
        if (!q) continue;
        if (q.L) {
          const dx = t.clientX - q.x,
            dy = t.clientY - q.y,
            l = Math.hypot(dx, dy) || 1,
            m = Math.min(1, l / 62);
          if (m > 0.5 && !view.busy) learned = true;
          stick.x = (dx / l) * m;
          stick.y = (dy / l) * m;
          // whoever pushes the stick during a film wants to walk
          if (view.busy && film && !stale && m > 0.6) view.skip();
          $('nub').style.transform = `translate(${stick.x * 44}px,${stick.y * 44}px)`;
          // the ring follows a thumb that wanders off
          if (l > 84) {
            q.x += (dx / l) * (l - 84);
            q.y += (dy / l) * (l - 84);
            $('stick').style.left = q.x + 'px';
            $('stick').style.top = q.y + 'px';
          }
        } else {
          view.look(t.clientX - q.x, t.clientY - q.y, 0.0062);
          q.x = t.clientX;
          q.y = t.clientY;
        }
      }
      const s = spread();
      if (s && pinch) view.nearer(pinch / s);
      pinch = s;
    },
    { passive: false },
  );
  const lift = e => {
    for (const t of e.changedTouches) {
      const q = T[t.identifier];
      if (q?.L) {
        stick.on = false;
        stick.x = stick.y = 0;
        $('nub').style.transform = '';
        corner();
      }
      if (q && view.busy && e.type === 'touchend' && performance.now() - q.at < 400 && Math.hypot(t.clientX - q.x0, t.clientY - q.y0) < 14) view.skip();
      delete T[t.identifier];
    }
    pinch = 0;
  };
  el.addEventListener('touchend', lift);
  el.addEventListener('touchcancel', lift);

  // ---- buttons on the screen
  for (const b of document.querySelectorAll('[data-act]')) {
    const n = b.dataset.act;
    b.addEventListener('pointerdown', e => {
      e.preventDefault();
      if (e.pointerType === 'touch') use('touch');
      if (n === 'attack') push(true);
      act(n);
    });
    for (const k of ['pointerup', 'pointerleave', 'pointercancel'])
      b.addEventListener(k, () => {
        if (n === 'attack') push(false);
        if (n === 'brace') braceTouch = false;
      });
    b.addEventListener('keydown', e => {
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        e.stopPropagation();
        act(n);
      }
    });
  }

  // ---- gamepad
  const PAD = { 0: 'jump', 1: 'use', 2: 'attack', 3: 'bugle', 5: 'focus', 9: 'pause', 8: 'side', 12: 'slow', 13: '', 14: '', 15: '' },
    dz = v => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85),
    G0 = { x: 0, y: 0, run: 0, brace: false };
  let went = 0, // where the stick pointed on a board, and how long until it counts once more
    again = 0;
  function board(p, raw) {
    const x = p.axes[0] || 0,
      y = p.axes[1] || 0,
      d = Math.abs(y) > 0.6 ? (y > 0 ? 13 : 12) : Math.abs(x) > 0.6 ? (x > 0 ? 15 : 14) : 0;
    if (d && (d !== went || (again -= raw) <= 0)) {
      again = d === went ? 0.16 : 0.42;
      use('pad');
      G.hud.pad?.(d);
    }
    went = d;
    const s = dz(p.axes[3] || 0);
    if (s) G.hud.scroll?.(s * 700 * raw);
  }
  function pad(raw) {
    let p = null;
    for (const q of navigator.getGamepads?.() || []) if (q && (q.mapping ?? 'standard') === 'standard') p ||= q; // on others the axes are somewhere else
    if (!p) return null;
    const menu = !G.playing || G.hud.open,
      lx = dz(p.axes[2] || 0),
      ly = dz(p.axes[3] || 0);
    if (menu) board(p, raw);
    else if (lx || ly) view.look(lx * Math.abs(lx) * 900 * raw, ly * Math.abs(ly) * 620 * raw, 0.0028);
    let any = lx || ly;
    for (const i in PAD) {
      const on = !!p.buttons[i]?.pressed;
      if (on && !padB[i]) {
        any = true;
        use('pad');
        if (menu) G.hud.pad?.(+i);
        else {
          if (i === '2') push(true);
          if (view.photo && i === '1') G.hud.photo(false);
          else if (PAD[i]) act(PAD[i]);
        }
      }
      if (!on && padB[i] && i === '2') push(false);
      padB[i] = on;
    }
    G0.x = dz(p.axes[0]);
    G0.y = dz(p.axes[1]);
    G0.run = p.buttons[7]?.value || (p.buttons[10]?.pressed ? 1 : 0);
    G0.brace = (p.buttons[6]?.value || 0) > 0.4;
    if (any || G0.x || G0.y || G0.run || G0.brace) use('pad');
    return G0;
  }

  // ---- what the elk is asked to do this frame: { dir: world yaw or null, speed: m/s, hold, face: world yaw to keep facing or null }
  function read(dt, raw) {
    let x = 0,
      z = 0,
      run = 0,
      sp = 0,
      ana = false;
    const g = pad(raw),
      B = I.bot;
    if (G.playing && !G.paused && !view.photo) {
      x = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
      z = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
      run = keys.ShiftLeft || keys.ShiftRight ? 1 : 0;
      if (device === 'pad' && g) {
        run = Math.max(run, g.run);
        if (g.x || g.y) {
          x = g.x;
          z = g.y;
          ana = true;
        }
      }
      if (stick.on) {
        x = stick.x;
        z = stick.y;
        ana = true;
      }
      if (B) {
        x = B.x || 0;
        z = B.z || 0;
        run = B.run || 0;
        if (B.dir != null) {
          x = Math.sin(B.dir - view.yaw);
          z = Math.cos(B.dir - view.yaw);
        }
      }
    }
    const m = Math.min(1, Math.hypot(x, z));
    want.x = x;
    want.z = z;
    want.m = m;
    watch(dt);
    const brace = G.playing && !pl.dead && (braceKey || braceTouch || keys.KeyC || (device === 'pad' && g?.brace) || !!B?.brace);
    if (brace !== bracing) {
      bracing = brace;
      if (brace) {
        if (G.needs.act) G.needs.stop();
        pickup();
      }
      if (G.rival.tell) G.rival.player('brace', { on: brace });
    }
    // who was still walking when the film began has not asked for its end
    if (view.busy !== film) {
      film = view.busy;
      stale = film && m > 0.12;
    } else if (m <= 0.12) stale = false;
    if (m > 0.12) {
      if (ana)
        sp =
          m < 0.55 ? lerp(PACE.slow, 1.95, (m - 0.12) / 0.43) : m < 0.93 ? lerp(3.4, 6, (m - 0.55) / 0.38) : device === 'touch' || run > 0.5 ? PACE.gallop : 6;
      else sp = run ? PACE.gallop : trot ? PACE.trot : PACE.walk;
      if (ana && device === 'pad' && run > 0.1) sp = Math.max(sp, lerp(4, PACE.gallop, run));
      if (B?.speed != null) sp = B.speed;
      moving += raw;
    } else {
      moving = 0;
      if (r.v < 0.5) trot = false;
    }
    if (pl.spent) sp = Math.min(sp, 5); // out of breath
    // near a rival he keeps his head towards him and steps sideways or back, as long as he isn't asked to run
    const near = G.fighting && G.focus && range(G.focus) < 8 && !G.rival.lock,
      facing = bracing || (near && sp && sp < 2.2);
    if (facing) {
      const to = G.focus ? bearing(G.focus) : view.yaw + Math.PI,
        off = Math.abs(wrap(Math.atan2(x, z) + view.yaw - to));
      sp = Math.min(sp, lerp(PACE.close, PACE.side, clamp(off / 0.9, 0, 1)));
    }
    // a film shot is watched, not steered; whoever insists gets the controls back
    if (view.busy) {
      if (moving > 0.45 && !stale) view.skip();
      sp = 0;
    }
    // moving off ends whatever he was doing on the spot
    if (sp && G.needs.act && moving > (G.needs.lying ? 0.35 : 0.12)) G.needs.stop();
    if (G.needs.act) sp = 0;

    // buttons: held, and pressed too early
    if (down) {
      hold += raw;
      if (hold > HOLD && !gored && !G.rival.lock && G.focus && G.fighting && range(G.focus) < 4.2 && G.rival.tell) {
        gored = true;
        press('gore');
      }
    }
    if (queue.n) {
      queue.t -= raw;
      if (!pl.dead && !G.needs.act && DO[queue.n](queue.o)) queue.n = null;
      else if (queue.t <= 0) queue.n = null;
    }
    if (r.v > 5) {
      fast = r.v;
      fastT = LATE;
    } else fastT -= dt;

    G.holding = down || !!B?.hold;
    if (sp || r.mode) G.rest = 0;
    else G.rest = (G.rest || 0) + dt;
    r.alert += ((G.rest > 1 && G.rest < 14 ? 0.55 : 0) - r.alert) * (1 - Math.exp(-2 * dt));
    // left alone for long he starts to nibble by himself
    if (!G.needs.act)
      r.graze += ((G.rest > 26 && !G.fighting && !G.idle && G.world.water.depth(r.pos.x, r.pos.z) < 0.02 ? 1 : 0) - r.graze) * (1 - Math.exp(-1.6 * dt));
    // eyes: on the rival, or where the camera looks
    const front = view.yaw + Math.PI;
    if (!G.playing) r.lookAt = Math.abs(wrap(view.yaw - r.yaw)) < 1.2 ? view.yaw : null;
    else if (G.focus && range(G.focus) < 40 && Math.abs(wrap(bearing(G.focus) - r.yaw)) < 1.9) r.lookAt = bearing(G.focus);
    else r.lookAt = !sp && view.idle < 6 && !r.mode && Math.abs(wrap(front - r.yaw)) < 1.3 ? front : null;

    inp.dir = sp ? Math.atan2(x, z) + view.yaw : null;
    inp.speed = sp;
    inp.hold = G.holding;
    inp.brace = bracing;
    inp.face = facing ? (G.focus ? bearing(G.focus) : front) : null;
    if (inp.face != null && inp.dir == null) {
      // stands and turns to face it
      if (Math.abs(wrap(inp.face - r.yaw)) > 0.2) inp.dir = inp.face;
      inp.face = null;
    }
    if (B && B.dir != null) inp.dir = sp ? B.dir : inp.dir;
    return inp;
  }
  I.focusNext = next;
  return I;
}
