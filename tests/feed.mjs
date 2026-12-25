// the pack brings down a deer: does the meal end? argument near = the player walks up to them after a while, all = every wolf dies, bear = the bear dies
import { boot, seed } from './sim.mjs'; seed(5); const what = process.argv[2] || 'meal', V = (await import('three')).Vector3;
const G = await boot({ store: {} }); await G.guests(); G.pick = 'free'; G.play(); const run = (t, f) => { for (let i = 0; i < t * 15; i++) { G.tick(1 / 15); if (f?.()) return true; } return false; };
run(2); const S = G.wild, W = S.wolves, n = { kill: 0, driven: 0 }; for (const k in n) G.on(k, () => n[k]++);
const hurt = (h, by) => G.rival.harm(h, 900, new V(1, 0, 0), 0.5, false, by, { region: 'neck', kind: 'bite', p: null });
const say = t => console.log(what, t, `wolves ${W.phase} t ${W.t.toFixed(1)} about ${W.about}, bear ${S.bear?.phase} about ${S.bear?.about}, kill x${n.kill}, driven x${n.driven}`);
if (what === 'bear') { S.bear.send({ mood: 'roam' }); run(2); const b = S.bear.all[0]; hurt(b, G.pl); console.log('bear dead', b.dead); for (let i = 1; i < 4; i++) { run(20); say(i * 20 + ' s'); } }
else { const B = S.all.find(h => h.kind === 'deer' && !h.away && !h.dead), x = B.e.rig.pos.x * B.s, z = B.e.rig.pos.z * B.s; W.send({ n: 4, from: { x: x + 9, z: z + 6 }, target: what === 'all' ? 'player' : B, mood: 'hunt' }); run(1);
  if (what === 'all') { for (const h of W.pack()) hurt(h, G.pl); console.log('wolves alive', W.pack().length); G.me.rig.place(-x / G.pl.s, -z / G.pl.s, Math.atan2(-x, -z)); } else { hurt(B, W.all[0]); console.log('deer dead', B.dead); }
  for (let i = 1; i < 5; i++) { if (what === 'near' && i === 2) { const a = B.e.rig.pos; G.me.rig.place((a.x * B.s + 3) / G.pl.s, (a.z * B.s) / G.pl.s, 0); } run(20); say(i * 20 + ' s'); } }
console.log('errors', 0, G.fault || ''); process.exit();
