{
  const $ = (s, o = document) => o.querySelector(s), el = (t, a = {}, ...c) => { const e = document.createElement(t); for (const k in a) if (k === 'text') e.textContent = a[k]; else e.setAttribute(k, a[k]); e.append(...c); return e; };
  const calm = matchMedia('(prefers-reduced-motion: reduce)'), M = 'media/';

  // ---- the walk through the day
  const day = [
    ['09:34', 'old_clay', 'A body', 'A grey shape made by a script. Two stumps mark where the antlers will grow.'],
    ['09:46', 'old_float1', 'No legs', 'The first colours, and the legs are missing. He floats over a green field.'],
    ['10:01', 'old_title', 'A button to start', 'Green carpet, toy trees and six elk. This is the draft that got the first verdict.'],
    ['10:37', 'v1_gold', 'Gold', 'Light and sky now come from a real photograph, and the grass stands in blades. The trees are still flat.'],
    ['11:01', 'v1_herd', 'Version one', 'A herd, a sunrise and an old car that you can ram. At 11:04 it opened from a link for the first time.'],
    ['11:47', 'bug_head', 'Only a head', 'Some mistakes are funny. For a moment just his head and antlers were drawn.'],
    ['12:18', 'v2_lock', 'Version two', 'Two bulls lock antlers and push. Now there is damage, and the car is as solid as it looks.'],
    ['13:28', 'regions', 'Version three begins', 'Eight helpers start at the same time. One of them divides the bull into regions, so that a wound knows where it is.'],
    ['14:03', 'aspens', 'A real valley', 'Aspens in their autumn colour, spruces, and mountains built from public height data.'],
    ['15:46', 'fight3', 'A fight you can read', 'The rival shows what he is about to do. You have a moment to answer.'],
    ['17:49', 'bug_wolf', 'The white wolf', 'The wolves arrive. A fault in the fur turns them into ghosts for a while.'],
    ['18:06', 'bugle_v3', 'The call', 'Neck out, antlers back, mouth wide open. The whole throat works.'],
    ['22:54', 'snow_dig', 'Snow', 'The grass is covered, so he digs for it with a foreleg.'],
    ['Today', 's_end', 'The morning after', 'Almost a day after the wish. Four reviewers have looked for mistakes, and the helpers have repaired what they could.'],
  ];
  const reel = $('#reel'), clock = $('#clock');
  const li = day.map(([t, src, h, p]) => { const li = el('li', {}, el('div', { class: 'pic' }, el('img', { src: M + src + '.jpg', alt: h, loading: 'lazy' })), el('time', { text: t }), el('h3', { text: h }), el('p', { text: p })); reel.append(li); return li; });
  const left = i => li[i].offsetLeft - li[0].offsetLeft, step = d => go(Math.max(0, Math.min(li.length - 1, at + d)));
  let at = 0;
  const go = i => { reel.scrollTo({ left: left(i), behavior: calm.matches ? 'auto' : 'smooth' }); mark(i); };
  const back = el('button', { type: 'button', class: 'step', text: 'Back' }), next = el('button', { type: 'button', class: 'step', text: 'Next' });
  back.onclick = () => step(-1); next.onclick = () => step(1); clock.append(back, next);
  const stops = day.map(([t, , h], i) => { const b = el('button', { type: 'button', 'aria-label': t + ', ' + h, text: t }); b.onclick = () => go(i); clock.append(b); return b; });
  const mark = i => { at = i; stops.forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current'))); back.disabled = i === 0; next.disabled = i === li.length - 1; };
  let wait; reel.addEventListener('scroll', () => { clearTimeout(wait); wait = setTimeout(() => { let b = 0, d = 1e9; const x = reel.scrollLeft, end = x > reel.scrollWidth - reel.clientWidth - 4; li.forEach((e, i) => { const q = Math.abs(left(i) - x); if (q < d) (d = q), (b = i); }); mark(end ? Math.max(b, at) : b); }, 90); }, { passive: true });
  reel.addEventListener('keydown', e => { if (e.key === 'ArrowRight') step(1); else if (e.key === 'ArrowLeft') step(-1); else return; e.preventDefault(); });
  mark(0);

  // ---- before and after
  for (const c of document.querySelectorAll('.cmp')) {
    const d = c.dataset, r = el('input', { type: 'range', min: 0, max: 100, value: 50, step: 1, 'aria-label': d.name });
    const say = () => { c.style.setProperty('--x', r.value + '%'); r.setAttribute('aria-valuetext', `${r.value} % ${d.l}, ${100 - r.value} % ${d.r}`); };
    c.append(el('img', { src: M + d.new + '.jpg', alt: d.r, loading: 'lazy', draggable: 'false' }), el('img', { class: 'old', src: M + d.old + '.jpg', alt: d.l, loading: 'lazy', draggable: 'false' }), el('i'), el('span', { class: 'l', text: d.l }), el('span', { class: 'r', text: d.r }), r);
    // the range would only follow its small thumb, so the line follows the finger itself
    const drag = e => { const b = c.getBoundingClientRect(); r.value = Math.round(((e.clientX - b.left) / b.width) * 100); say(); };
    r.addEventListener('pointerdown', e => { drag(e); r.setPointerCapture?.(e.pointerId); const mv = q => drag(q), up = () => { r.removeEventListener('pointermove', mv); r.removeEventListener('pointerup', up); r.removeEventListener('pointercancel', up); say(); }; r.addEventListener('pointermove', mv); r.addEventListener('pointerup', up); r.addEventListener('pointercancel', up); });
    r.addEventListener('input', say); say();
  }

  // ---- the valley
  const mos = [
    ['w3', 'film:bear', 'A grizzly bear stands up on his hind legs', 'The grizzly stands up to see and smell better. Back off slowly.'],
    ['w3', 'film:wolves', 'Wolves come close to the bull', 'Wolves come in a pack and test him from several sides.'],
    ['w4', 'film:car', 'A pickup drives along the track past a parked off-roader, elk behind it', 'Behind the wheel sit calm people, tourists, farmers, a ranger and people in a hurry.'],
    ['', 's_wolf', 'A grey wolf in the grass', 'A grey wolf in winter fur.'],
    ['', 's_bison', 'A bison', 'Bison roll in the dust.'],
    ['', 's_deer', 'A mule deer', 'Mule deer flee in high leaps.'],
    ['last', 's_calf', 'A spotted calf lies in the grass in front of its mother', 'A calf in June, with its mother.'],
  ];
  for (const [w, src, alt, cap] of mos) { const f = el('figure', { class: w }); if (src.startsWith('film:')) f.append(el('div', { class: 'film', 'data-film': src.slice(5), 'data-label': alt })); else f.append(el('img', { src: M + src + '.jpg', alt, loading: 'lazy' })); f.append(el('figcaption', { text: cap })); $('#mos').append(f); }

  // ---- moving pictures: loaded near the screen, played on it
  const sign = on => (on ? '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 2h4v12H3zM9 2h4v12H9z"/></svg>' : '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 1.5v13l11-6.5z"/></svg>');
  const near = new IntersectionObserver(l => l.forEach(e => { if (e.isIntersecting && !e.target.src) { e.target.src = e.target.dataset.src; e.target.load(); near.unobserve(e.target); if (e.target.want) e.target.play().catch(() => {}); } }), { rootMargin: '500px 0px' });
  const seen = new IntersectionObserver(l => l.forEach(e => { const v = e.target; v.want = e.isIntersecting && !v.held; if (v.want && v.src) v.play().catch(() => {}); else if (!v.want) v.pause(); }), { threshold: 0.2 });
  const films = new Set([/*films*/]);
  for (const f of document.querySelectorAll('.film')) {
    const n = f.dataset.film;
    if (!films.has(n)) { f.append(el('img', { src: M + n + '.jpg', alt: f.dataset.label })); continue; }
    const v = el('video', { poster: M + n + '.jpg', muted: '', playsinline: '', loop: '', preload: 'none', 'aria-label': f.dataset.label, 'data-src': M + n + '.mp4' }), b = el('button', { type: 'button' });
    v.muted = true; v.held = calm.matches; const show = () => { b.innerHTML = sign(!v.paused); b.setAttribute('aria-label', (v.paused ? 'Play' : 'Pause') + ' this film'); };
    b.onclick = () => { if (v.paused) { v.held = false; v.want = true; if (!v.src) { v.src = v.dataset.src; v.load(); } v.play().catch(() => {}); } else { v.held = true; v.pause(); } };
    // Safari wants films in parts, and not every server can do that: then the whole film is fetched first
    v.addEventListener('error', () => { if (v.whole || !v.src) return; v.whole = true; fetch(v.dataset.src).then(r => (r.ok ? r.blob() : Promise.reject())).then(d => { v.src = URL.createObjectURL(new Blob([d], { type: 'video/mp4' })); if (v.want) v.play().catch(() => {}); }).catch(() => {}); });
    v.addEventListener('play', show); v.addEventListener('pause', show); show(); f.append(v, b); near.observe(v); seen.observe(v);
  }

  // ---- eleven chapters
  const chap = [
    ['12 September', 'First frost', 'The herd bull beat you a week ago. You have hardly eaten since.'],
    ['17 September', 'Find your voice', 'A bull is heard long before he is seen.'],
    ['19 September', 'Mud and bark', 'Cows judge a bull by his voice first, and then by his smell.'],
    ['21 September', 'The young bull', 'He has followed you for days. Today he wants to know.'],
    ['24 September', 'The first cow', 'One of them has left the herd bull. She is not looking for the next fight.'],
    ['28 September', 'Hold them', 'The herd bull is busy with another one. His cows are standing about alone.'],
    ['3 October', 'The long night', 'The scarred bull came with the storm. Nobody could have held him.'],
    ['6 October', 'The scarred bull', 'He is back, and he never comes from the front.'],
    ['9 October', 'The herd bull', 'There is one bull left, and he has been waiting for you.'],
    ['21 October', 'First snow', 'The grass up here is finished. They look at you now.'],
    ['8 June', 'Next June', 'The snow is gone, the antlers are growing again, and there are more of you than before.'],
  ];
  $('#chap').append(...chap.map(([d, n, t]) => el('li', {}, el('time', { text: d }), el('b', { text: n }), el('span', { text: t }))));

  // ---- everything
  const map = [
    ['Body', '67 joints, a spine that bends in the gallop, shoulders that slide under the skin.'],
    ['Gait', 'Walk, trot, canter and gallop from one set of rules. Hooves stay where they stand, also on slopes and in water.'],
    ['Weight', 'Every push of a leg lifts and tips the trunk. Landing after a jump sinks him deep.'],
    ['Face', 'Lids, ears, nostrils, lips, jaw and tongue. The face shows fear, anger, tiredness and tenderness.'],
    ['Coat', 'Short hair on the flank, a long mane at the neck. It gets wet, muddy and white with snow.'],
    ['Blood', 'Wounds open where he was hit, run, dry and heal. Each place changes how he moves.'],
    ['Small habits', 'Scratching, shaking, licking, rubbing, pawing, rolling, kicking out behind.'],
    ['The herd', 'Cows graze, rest, chew and warn. They take fright one after the other, never all at once.'],
    ['Love', 'Smell, wait, touch, walk side by side. She can say no.'],
    ['Calves', 'They fall, get up, drink and follow. They need their mother.'],
    ['Fights', 'Signs before every blow, bracing, side steps, turning and locked antlers. Rivals have habits, and they come back with their scars.'],
    ['Needs', 'Food, water, rest, relief and mud. Eaten grass stays eaten.'],
    ['The land', 'A creek with a pool, a track, a fence, fallen logs, woods with clearings, meadows of bitten and of tall grass.'],
    ['Light', 'Low sun, mist, storm light, dusk and moon. The hour moves the shadows.'],
    ['Weather', 'Wind bends the grass, rain wets the coat, snow covers the ground and the backs.'],
    ['Other animals', 'Wolves, a grizzly, bison, mule deer, a fox, hares, squirrels, grouse, ravens and insects.'],
    ['Cars', 'Five kinds that drive and one that is parked. Drivers with tempers, brakes, lights and horns.'],
    ['Sound', 'Calculated in the browser, placed left and right, near and far.'],
    ['Music', 'Quiet, and it can be turned off.'],
    ['Camera', 'It looks for a free view, keeps the rival in the picture and makes films of the big moments.'],
    ['Controls', 'Touch, keyboard with mouse, and gamepad. The hints on the screen follow what you use.'],
    ['Story', 'Eleven chapters with goals. After that a free valley, with a new task for every day.'],
    ['Difficulty', 'Easy, normal and hard change how the rivals think. After a loss you try again within 2.4 seconds.'],
    ['Saving', 'Every one of the 52 steps can be continued later, and so can life in the free valley.'],
    ['Speed', 'If a device gets slow, the game lowers fine detail bit by bit.'],
    ['Honesty', 'What was not tested is written down. You find it further below.'],
  ];
  $('#map').append(...map.map(([h, p]) => el('div', {}, el('h3', { text: h }), el('p', { text: p }))));

  // ---- the work in numbers
  const nums = [['51,000', 'lines of code in the game, in readable form'], ['159', 'test programs written next to it'], ['1,462', 'pictures in the record of the work'], ['184', 'broken off movements, none of them ended in a fall'], ['0.34 m', 'the longest jump of the camera in a whole season'], ['46 MB', 'the whole game with pictures and shapes']];
  $('#nums').append(...nums.map(([n, t]) => el('div', {}, el('dt', { text: n }), el('dd', { text: t }))));

  // ---- the reviewers
  const found = [
    ['The night was so dark that you could not see the bull.', 'Moon and sky give more light now. The last picture on this page shows it.'],
    ['Two dark bands lay across his back.', 'Light now runs softly through the hair, so there is no hard edge any more.'],
    ['Blood on the grass was bright red like paint.', 'It is darker now and turns brown within a minute.'],
    ['From behind, his hind legs stood like the frame of a door.', 'The thighs were built again. The gap between them shrank from 17 to 4 centimetres.'],
    ['His antlers went 123 centimetres deep into a fallen log while he grazed.', 'Logs, rails and posts are solid now. The same test shows 0.'],
    ['In the love scene one head often hid the other.', 'Both faces can be seen for 97 to 100 % of the scene.'],
    ['One chapter could never be finished if the cow died.', 'The chapter now finds a way on.'],
    ['On a phone you could not see where the thumb stick was.', 'The stick is visible.'],
    ['The best move in a fight was never explained.', 'The game now tells you, and a yellow sign shows the right moment.'],
    ['Some phones with quick screens would have shown only 45 pictures a second.', 'The game now finds the right beat.'],
  ];
  $('#found').append(...found.map(([a, b]) => el('li', {}, el('b', { text: a }), el('span', { text: b }))));

  // ---- charts
  const NS = 'http://www.w3.org/2000/svg', css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const svg = (box, h, draw) => { const paint = () => { const w = box.clientWidth; if (!w) return; const s = document.createElementNS(NS, 'svg'); s.setAttribute('viewBox', `0 0 ${w} ${h}`); s.setAttribute('height', h); s.setAttribute('role', 'img'); const add = (t, a, txt) => { const e = document.createElementNS(NS, t); for (const k in a) e.setAttribute(k, a[k]); if (txt != null) e.textContent = txt; s.append(e); return e; }; draw(add, w, s); box.replaceChildren(s); }; const chartSize = new ResizeObserver(paint); chartSize.observe(box); };
  const tip = (e, t) => { const q = document.createElementNS(NS, 'title'); q.textContent = t; e.append(q); };
  // a bar that is square at its foot and round at its end
  const bar = (add, x, y, w, h, fill) => { const r = Math.min(4, w / 2, h / 2); return add('path', { d: `M${x} ${y}h${Math.max(0, w - r)}q${r} 0 ${r} ${r}v${h - 2 * r}q0 ${r} ${-r} ${r}h${-Math.max(0, w - r)}z`, fill }); };

  { // hooves on the ground
    const G = [['Walk', 0.63, 0.63, [0, 0.385, 0.5, 0.885]], ['Trot', 0.41, 0.41, [0, 0.59, 0.5, 0.09]], ['Gallop', 0.25, 0.27, [0, 0.45, 0.08, 0.21]]], legs = [['left hind', 0], ['left fore', 1], ['right fore', 3], ['right hind', 2]];
    svg($('#feet > div'), 330, (add, w, s) => {
      s.setAttribute('aria-label', 'Which hooves are on the ground in walk, trot and gallop'); const x0 = 82, W = w - x0;
      G.forEach(([n, dF, dH, at], g) => { const y0 = 24 + g * 108; add('text', { x: 0, y: y0 - 6 }, n);
        legs.forEach(([l, i], j) => { const y = y0 + 6 + j * 18, d = i % 2 ? dF : dH; add('text', { x: x0 - 10, y: y + 11, 'text-anchor': 'end', class: 'dim', 'font-size': 13 }, l); add('rect', { x: x0, y, width: W, height: 12, fill: css('--haze-2') });
          for (let k = -1; k < 2; k++) { const a = Math.max(0, (at[i] + k) / 2), b = Math.min(1, (at[i] + k + d) / 2); if (b > a) tip(add('rect', { x: x0 + a * W, y, width: (b - a) * W, height: 12, rx: 3, fill: i % 2 ? css('--g3') : css('--g2') }), `${n}, ${l}: on the ground for ${Math.round(d * 100)} % of the stride`); } }); });
    });
    $('#feet').append(el('ul', { class: 'key' }, el('li', {}, el('b', { style: 'background:var(--g2)' }), 'Hind legs'), el('li', {}, el('b', { style: 'background:var(--g3)' }), 'Forelegs')));
  }
  { // pitch, real and calculated
    const P = [['Bull, bugle', [618, 1773, 2359], [497, 1954, 2421]], ['Cow', [503, 1500, 2114], [629, 1325, 1783]], ['Calf', [744, 1419, 1899], [909, 1447, 1833]]];
    svg($('#pitch > div'), 268, (add, w, s) => {
      s.setAttribute('aria-label', 'Pitch of real calls and of the calls in the game'); const x = f => 6 + ((f - 300) / 2300) * (w - 34);
      for (const f of [500, 1000, 1500, 2000, 2500]) { add('line', { x1: x(f), x2: x(f), y1: 6, y2: 236, stroke: css('--line'), 'stroke-width': 1 }); add('text', { x: x(f), y: 258, 'text-anchor': 'middle', class: 'dim', 'font-size': 13 }, f.toLocaleString('en')); }
      P.forEach(([n, real, ours], i) => { const y = 24 + i * 78; add('text', { x: 0, y, 'paint-order': 'stroke', stroke: css('--haze'), 'stroke-width': 5 }, n); [[real, y + 18, css('--was'), 'real'], [ours, y + 36, css('--g2'), 'game']].forEach(([v, yy, c, who]) => { add('line', { x1: x(v[0]), x2: x(v[2]), y1: yy, y2: yy, stroke: c, 'stroke-width': 2 }); v.forEach(f => tip(add('circle', { cx: x(f), cy: yy, r: 5.5, fill: c, stroke: css('--haze'), 'stroke-width': 2 }), `${n}, ${who}: ${f} hertz`)); }); });
    });
    $('#pitch').append(el('ul', { class: 'key' }, el('li', {}, el('b', { style: 'background:var(--was)' }), 'Real elk, mean of a published study'), el('li', {}, el('b', { style: 'background:var(--g2)' }), 'The game')));
  }
  { // wins
    const R = [['The young bull', [100, 83, 68]], ['The scarred bull', [100, 58, 41]], ['The herd bull', [96, 33, 17]]], C = ['--g1', '--g2', '--g3'], D = ['Easy', 'Normal', 'Hard'];
    svg($('#wins > div'), 294, (add, w, s) => { s.setAttribute('aria-label', 'Share of fights won against three bulls'); const W = w - 52; R.forEach(([n, v], i) => { const y = 16 + i * 98; add('text', { x: 0, y }, n); v.forEach((k, j) => { const yy = y + 10 + j * 22; tip(bar(add, 0, yy, Math.max(4, (W * k) / 100), 18, css(C[j])), `${n}, ${D[j]}: ${k} of 100 fights won`); add('text', { x: (W * k) / 100 + 8, y: yy + 14, 'font-size': 14 }, k + ' %'); }); }); });
  }
  { // depth
    const R = [['Head on', 18.5, 0], ['Dead animal on the ground', 17.2, 0.5], ['Cow from the front', 16.2, 1.4], ['Three bulls at once', 14.4, 2.7], ['Locked antlers', 7.9, 0], ['Hit from behind', 7.8, 3.4], ['Broadside', 5.3, 0.4], ['Hit from the side', 1.4, 3.2]];
    svg($('#clip > div'), R.length * 43 + 4, (add, w, s) => { s.setAttribute('aria-label', 'Depth of antlers in a body before and after, in centimetres'); const W = w - 60; R.forEach(([n, a, b], i) => { const y = 14 + i * 43, x = v => 4 + (v / 18.5) * W; add('text', { x: 0, y, 'font-size': 14, class: 'dim' }, n); add('line', { x1: x(Math.min(a, b)), x2: x(Math.max(a, b)), y1: y + 11, y2: y + 11, stroke: css('--line'), 'stroke-width': 2 }); tip(add('circle', { cx: x(a), cy: y + 11, r: 5.5, fill: css('--was') }), `${n}: before ${a} cm`); tip(add('circle', { cx: x(b), cy: y + 11, r: 5.5, fill: css('--g2') }), `${n}: after ${b} cm`); const hi = Math.max(a, b); add('text', { x: x(hi) + 11, y: y + 16, 'font-size': 14 }, hi === a ? `${a} to ${b}` : `${a} to ${b}`); }); });
  }
  { // frame times
    const R = [['Standing', [6.7, 4.9, 5.3]], ['In a fight', [9.3, 6.4, 6.7]], ['In the herd', [8, 6.7, 6.3]], ['Beside moving cars', [null, 5, 5.4]], ['Wolves and deer', [null, 8, 7.7]], ['Wolves, bear, bison and deer', [null, null, 7.4]]], C = ['--was', '--g1', '--g2'], B = ['Build 1', 'Build 2', 'Build 4'];
    let H = 26; const Y = R.map(([, v]) => { const y = H; H += 26 + v.filter(k => k != null).length * 20; return y; });
    svg($('#speed > div'), H + 4, (add, w, s) => { s.setAttribute('aria-label', 'Time per picture on an M1 laptop, in milliseconds'); const W = w - 44, x = v => (v / 9.5) * W, late = []; R.forEach(([n, v], i) => { let y = Y[i] + 8; add('text', { x: 0, y }, n); y += 8; v.forEach((k, j) => { if (k == null) return; tip(bar(add, 0, y, x(k), 16, css(C[j])), `${n}, ${B[j]}: ${k} ms`); late.push([x(k) + 8, y + 13, k.toFixed(1)]); y += 20; }); }); add('line', { x1: x(8.3), x2: x(8.3), y1: 18, y2: H, stroke: css('--ink'), 'stroke-width': 1.5, 'stroke-dasharray': '4 4' }); add('text', { x: x(8.3), y: 12, 'text-anchor': 'middle', 'font-size': 13 }, '8.3'); late.forEach(([x, y, t]) => add('text', { x, y, 'font-size': 14, 'paint-order': 'stroke', stroke: css('--haze'), 'stroke-width': 6, 'stroke-linejoin': 'round' }, t)); });
  }
}
