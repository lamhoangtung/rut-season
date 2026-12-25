import { boot, seed } from './sim.mjs'; seed(4);
const G = await boot({ store: {} }); await G.guests(); G.pick = 'free'; G.play(); const run = t => { for (let i = 0; i < t * 30; i++) G.tick(1 / 30); }; run(1);
const r = G.me.rig; let W = null; G.wild.wolves.send({ n: 3, from: { x: r.pos.x + 12, z: r.pos.z + 6 }, target: 'player', mood: 'hunt' }); run(1.5); W = G.wild.wolves.pack()[0]; console.log('pack', G.wild.wolves.pack().length, G.wild.wolves.phase);
const side = (h, d) => h.e.rig.place((r.pos.x + Math.cos(r.yaw) * d) / h.s, (r.pos.z - Math.sin(r.yaw) * d) / h.s, r.yaw);
let ev = []; for (const k of ['hit', 'blow', 'parry']) G.on(k, e => ev.push(k + ' ' + (e?.who?.kind || e?.who?.role || (e?.who?.me ? 'me' : '?')) + ' -> ' + (e?.prey?.kind || e?.to?.kind || e?.foe?.kind || '')));
side(W, 1.6); const hp = W.hp; G.rival.player('attack'); console.log('wolf at the flank: blow', r.weapon, r.mode, r.kind || ''); run(1); console.log('wolf health', hp, '->', W.hp, ev.slice(0, 4));
for (const h of G.wild.wolves.all) h.away = true; const B = G.bulls.find(h => !h.away) || G.bulls[0]; B.away = false; side(B, 1.7); run(0.05); const hb = B.hp; G.pl.stam = 1; run(1.5); side(B, 1.6); G.rival.player('attack'); console.log('bull at the flank: mode', r.mode, r.weapon); run(1); console.log('bull health', hb, '->', B.hp, 'fault', G.fault || 'none'); process.exit();
