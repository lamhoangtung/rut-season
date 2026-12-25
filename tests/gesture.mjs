// a gesture asked for while the animal is busy (hurt, jumping), then free again before its time runs out: used to crash the game
import { boot } from './sim.mjs'; const G = await boot({ store: {} }); G.play(); const h = G.cows[0], r = h.e.rig, A = h.say; let n = 0;
for (let k = 0; k < 40; k++) { A.w = 0; r.mode = 'hurt'; A.say(k % 2 ? 'cud' : 'mew', 1); for (let i = 0; i < 4; i++) { if (i === 2) r.mode = null; A.lay({ lat: 0, roll: 0, act: 0, neck: 0, head: 0, jaw: 0, lookY: 0, lookR: 0, ear: 0, y: 0, pitch: 0, dx: 0 }, 1 / 60); n++; } }
console.log('gesture ok', n);
