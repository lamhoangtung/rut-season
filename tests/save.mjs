// Putting the season away and going on with it.
//   LANE=<lane> [GUESTS=1] node --no-warnings --import ./sim-hook.mjs save.mjs steps [frost,voice,…]   reload in the middle of every step, then Continue
//   LANE=<lane> node --no-warnings --import ./sim-hook.mjs save.mjs rest                               the last film, Start chapter again, June, a second season
import { boot, seed } from './sim.mjs';
import { gamePath } from './serve.mjs';
import { pathToFileURL } from 'node:url';
const what = process.argv[2] || 'steps', only = process.argv[3]?.split(','), hz = 30;
seed(+process.argv[4] || 4);
const { CHAPTERS } = await import(pathToFileURL(gamePath('js/season.js')).href);
let bad = 0, G, S, pl, r;
const ended = () => document.getElementById('end').classList.contains('on'), near = (a, b, e) => Math.abs(a - b) <= e, X = h => h.e.rig.pos.x * h.s, Z = h => h.e.rig.pos.z * h.s;
const is = (name, ok, more = '') => { if (!ok) bad++; console.log(ok ? 'ok ' : 'NO ', name, more); };
const run = (t, until) => { for (let i = 0; i < t * hz; i++) { G.tick(1 / hz); if (until?.()) return true; } return false; };
const page = async store => { G = await boot({ store }); if (process.env.GUESTS) await G.guests?.(); S = G.story; pl = G.pl; r = G.me.rig; return G; };
const press = pick => { G.pick = pick; G.play(); }, quit = store => { S.keep(); return JSON.parse(JSON.stringify(store)); };
const KEY = 'rut-season-1', mine = () => G.cows.filter(h => h.lord === pl && !h.dead && !h.away && !h.calf);
if (what === 'steps') {
  const cases = [], store = {};
  await page(store);
  for (const c of CHAPTERS) {
    if (c.id === 'free' || (only && !only.includes(c.id))) continue;
    for (const s of c.steps) {
      S.go(c.id, s.id); run(20, () => S.id === c.id && S.step === s.id && !S.dark && !G.view.busy);
      if (S.step !== s.id) { console.log('--  ', c.id, s.id, 'is left out here, the season goes on at', S.step); continue; } // somebody it needs is not in the meadow
      Object.assign(S.stats, { won: 2, cows: 3, sired: 3, falls: 1, finds: ['shed'] });
      G.wounds.at(pl, 'flank', 0.5, null, { open: 1, wet: 0, flow: 0, heal: 0.2, age: 60, end: true, by: 0.1 });
      Object.assign(pl, { food: 0.5, water: 0.6, mud: 0.4, sharp: 0.7 });
      const save = quit(store), k = JSON.parse(save[KEY] || 'null');
      cases.push({ id: c.id, step: s.id, loose: !!s.loose, save, k, cows: mine().length, x: r.pos.x, z: r.pos.z });
    }
  }
  for (const q of cases) {
    const { k } = q, name = `${q.id}/${q.step}`;
    if (!k) { is(name, false, 'nothing was kept'); continue; }
    await page(q.save); const words = S.saved; press('on');
    const there = run(24, () => S.id === k.ch && (!k.at || S.step === k.at) && !S.dark && !G.view.busy), was = { x: r.pos.x, z: r.pos.z }; run(1.5);
    const w = (pl.wounds || []).filter(w => w.heal < 1), n = mine().length, p = [];
    if (!there) p.push(`did not get there, stands at ${S.id}/${S.step}`);
    if (k.ch !== q.id || (k.at !== q.step && !q.loose)) p.push(`kept ${k.ch}/${k.at}`);
    if (!words) p.push('no Continue on the title');
    if (k.pos && Math.hypot(was.x - k.pos[0], was.z - k.pos[1]) > 4) p.push(`stands ${Math.hypot(was.x - k.pos[0], was.z - k.pos[1]).toFixed(0)} m from where he was`);
    if (S.stats.won !== k.stats.won || S.stats.finds.length !== 1) p.push(`counted ${JSON.stringify(S.stats)}`);
    if (!near(pl.food, k.body.food, 0.05) || !near(pl.water, k.body.water, 0.05) || !near(pl.mud, k.body.mud, 0.05)) p.push(`food ${pl.food.toFixed(2)} water ${pl.water.toFixed(2)} mud ${pl.mud.toFixed(2)}, kept ${JSON.stringify(k.body)}`);
    if (w.length < (k.hurt || []).filter(h => h[2] < 1).length) p.push(`${w.length} wounds of ${k.hurt.length}`);
    if (pl.dead || pl.hp < 30) p.push(`hp ${pl.hp | 0}`);
    if (n !== q.cows) p.push(`${n} cows, had ${q.cows}`);
    if (!S.goal?.text && !G.court.scene) p.push('no goal');
    if (G.herd.nav?.wall?.(r.pos.x, r.pos.z)) p.push('stands in a wall');
    is(name.padEnd(14), !p.length, `kept at ${k.at}, hp ${k.body.hp} > ${pl.hp | 0}, cows ${q.cows} > ${n}  ${p.join('; ')}`);
  }
} else {
  const store = {}, J = x => JSON.stringify(x), by = id => CHAPTERS.find(c => c.id === id), last = id => by(id).steps.at(-1);
  // the chapter's last step is done the moment it begins, so that its last picture comes up
  const finish = async id => { const s = last(id), t = s.tick; S.go(id, s.id); s.tick = () => true; const ok = run(12, () => S.step === 'end'); s.tick = t; return ok; };
  await page(store);
  is('a first visit offers no Continue', !S.saved);
  // the last picture of a chapter counts for the next one
  S.go('young'); run(3); Object.assign(S.stats, { won: 3, falls: 2 });
  is('the last picture is up', await finish('young'), S.id + '/' + S.step);
  Object.assign(pl, { hp: 41, food: 0.4 }); G.wounds.at(pl, 'neck', 0.6, null, { open: 1, wet: 0, flow: 0, heal: 0.1, age: 60, end: true, by: 0.1 });
  let s = quit(store); await page(s); is('Continue names the next chapter', S.saved === by('first').name, S.saved);
  press('on'); run(16, () => S.id === 'first' && S.goal?.text);
  is('and opens it from its beginning', S.id === 'first' && S.step === 'find', `${S.id}/${S.step} hp ${pl.hp | 0} food ${pl.food.toFixed(2)} wounds ${J((pl.wounds || []).map(w => [w.region, w.heal]))}`);
  is('with what he had won and lost', S.stats.won === 3 && S.stats.falls === 2, J([S.stats.won, S.stats.falls]));
  // the same chapter from its beginning: nothing counts twice
  Object.assign(S.stats, { won: 9, cows: 5 }); S.go('first'); run(4); is('Start chapter again takes back what was counted in it', S.stats.won === 3 && S.stats.cows === 0, J([S.stats.won, S.stats.cows]));
  // and the same after a break in the middle of it
  S.go('harem', 'hold'); run(10, () => S.step === 'hold' && !S.dark); Object.assign(S.stats, { cows: 4 }); s = quit(s); await page(s); press('on'); run(10, () => S.step === 'hold' && !S.dark);
  is('after a break he goes on where he was', S.id === 'harem' && S.step === 'hold', S.id + '/' + S.step);
  const had = J([S.stats.won, S.stats.cows]); S.go('harem'); run(4); is('Start chapter again after a break', S.stats.won === 3 && S.stats.cows === 0 && S.id === 'harem', had + ' > ' + J([S.stats.won, S.stats.cows]));
  // June, and what comes after it
  S.stats.sired = 3; S.go('june'); run(4); is('three calves in June', G.all.filter(h => h.calf && !h.away).length === 3, G.all.filter(h => h.calf && !h.away).length);
  await finish('june'); run(14, () => ended()); is('the board at the end', ended(), document.getElementById('sums').children.map(e => e.textContent).join(' | '));
  s = quit(s); is('the season is over: nothing is kept', !s[KEY], s[KEY]);
  document.getElementById('on').dispatch('click'); run(4); is('free roam from the board', S.id === 'free' && !ended(), S.id); s = quit(s); is('free roam is not kept as a season', !s[KEY], s[KEY]);
  await page(s); is('no Continue on the title afterwards', !S.saved, S.saved);
  press('new'); run(14, () => S.id === 'frost' && S.goal?.text);
  is('a second season begins at the beginning', S.id === 'frost' && S.stats.won === 0 && S.stats.sired === 0 && !S.stats.scars.length && !G.all.some(h => h.calf && !h.away) && !(pl.wounds || []).length, `${S.id}/${S.step} ${J(S.stats)} hp ${pl.hp | 0}`);
  s = quit(s); await page(s); is('and is kept again', S.saved === by('frost').name, S.saved);
  // whoever starts anew although a season is kept does begin anew
  press('new'); run(14, () => S.id === 'frost' && S.goal?.text); is('A new season leaves the kept one', S.id === 'frost' && !S.stats.won, S.id);
}
process.exit(bad ? 1 : 0);
