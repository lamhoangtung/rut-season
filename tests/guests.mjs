// The whole game with cars and animals for some minutes, no picture: nobody throws, nobody turns into NaN, what a frame costs.
//   node --no-warnings --import ./sim-hook.mjs guests.mjs [seconds] [seed] [touch]
import { boot, seed } from './sim.mjs';
const [sec = 120, sd = 3, touch] = process.argv.slice(2); seed(+sd);
const G = await boot({ touch: !!touch }), t0 = performance.now(), info = []; console.info = (...a) => info.push(a.join(' ')); console.warn = (...a) => info.push('WARN ' + a.join(' '));
await G.guests(); console.log('guests ready in', Math.round(performance.now() - t0), 'ms | cars', G.traffic?.cars.length, Object.keys(G.traffic?.pool || {}).join(), '| wild', G.wild?.all.map(h => h.kind).join(), '|', info.join(' ; '));
G.play(); const B = (G.input.bot = {}), ms = [], seen = new Set(), ev = {}; for (const e of ['carcoming', 'howl', 'hunt', 'kill', 'driven', 'tell']) G.on(e, d => { ev[e] = (ev[e] || 0) + 1; });
let bad = 0, cars = 0, dir = 0; const N = +sec * 60;
for (let i = 0; i < N; i++) {
  if (i % 240 === 0) { dir += 0.9; B.dir = Math.hypot(G.me.rig.pos.x, G.me.rig.pos.z) > 45 ? Math.atan2(-G.me.rig.pos.x, -G.me.rig.pos.z) : dir; B.speed = [0, 1.6, 4.5, 9][(i / 240) % 4 | 0]; }
  if (i === 600) G.traffic?.call?.(); if (i === 1200) G.wild?.send?.('deer', {}); if (i === 2400) G.wild?.send?.('wolves', { n: 4, mood: 'hunt' }); if (i === 3600) G.wild?.send?.('bison', {});
  const t = performance.now(); try { G.tick(1 / 60); } catch (e) { console.log('THROWS at', (i / 60).toFixed(1), e.stack.split('\n').slice(0, 5).join(' < ')); process.exitCode = 1; break; } ms.push(performance.now() - t);
  cars = Math.max(cars, G.traffic?.cars.length || 0); for (const h of G.wild?.all || []) { if (!h.away) seen.add(h.kind); if (!(h.e.rig.pos.x < 1e4) || !(h.hp <= 1e4)) bad++; } if (!(G.me.rig.pos.y < 1e4)) bad++;
  if (i % 1800 === 0) await new Promise(r => setTimeout(r, 5));
}
ms.sort((a, b) => a - b); console.log(`${sec} s: most cars ${cars - 1} driving, seen ${[...seen].join() || 'nobody'}, NaN ${bad}, events ${JSON.stringify(ev)}, ms median ${ms[ms.length >> 1].toFixed(2)} p99 ${ms[(ms.length * 0.99) | 0].toFixed(2)} worst ${ms.at(-1).toFixed(1)}`, info.length ? info : '');
process.exit();
