// Everything that is heard around a death, with the real mixer on a stand-in device.   node --no-warnings --import ./sim-hook.mjs dying.mjs [me|bull|cow|wolf|car|again] [seconds after]
import { boot, seed } from './sim.mjs';
const [who = 'me', after = 14, sd = 5] = process.argv.slice(2);
seed(+sd);
const G = await boot(), snd = G.snd, pl = G.pl, r = G.me.rig;
let now = 0;
const par = () => ({ value: 1, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} }), node = () => { const o = { connect: x => x, disconnect() {}, start() {}, stop() {} }; for (const k of ['gain', 'frequency', 'Q', 'pan', 'playbackRate', 'threshold', 'knee', 'ratio', 'attack', 'release']) o[k] = par(); return o; }; // prettier-ignore
const ctx = new Proxy({}, { get: (_, k) => (k === 'currentTime' ? now : k === 'sampleRate' ? 48000 : k === 'state' ? 'running' : typeof k === 'string' && k.startsWith('create') ? node : k === 'destination' ? {} : undefined) }); // prettier-ignore
const { BOOK } = await import('../game/js/book.js');
snd.prepare = () => {};
snd.start(ctx);
snd.echo.buffer = {};
snd.take = n => (BOOK[n] ? { duration: BOOK[n].s ?? 1, length: 1 } : (console.log('NO SUCH SOUND', n), null));
snd.buffer = snd.take;
const log = [], t0 = { v: null }, bus = o => (o.bus === snd.tune ? 'music ' : o.bus === snd.place ? 'place ' : '');
const shot = snd.shot.bind(snd);
snd.shot = (n, o = {}) => { if ((o.gain ?? 1) > 0.0008) log.push([now, `${bus(o)}${n}`, (o.gain ?? 1), o.pan || 0, o.at || 0]); return shot(n, o); }; // prettier-ignore
const step = 1 / 60, go = (t, f) => { for (let i = 0; i < Math.round(t * 60); i++) { f?.(); now += step; G.tick(step); } }; // prettier-ignore
if (process.env.GUESTS || who === 'wolf' || who === 'car') await G.guests();
G.play();
go(1);
const V = r.pos.constructor, near = (h, d = 2.3) => { h.e.rig.place((r.pos.x + Math.sin(r.yaw) * d) / h.s, (r.pos.z + Math.cos(r.yaw) * d) / h.s, r.yaw + Math.PI); }; // prettier-ignore
const bull = G.bulls.find(h => !h.away) || G.bulls[0], cow = G.cows.find(h => !h.away && !h.calf);
const X = who === 'cow' ? cow : bull;
near(X);
const mark = () => { t0.v ??= now; };
G.on('down', mark);
// a few seconds of blows first, so that the music and the heartbeat are where they are in a real fight
if (who !== 'cow') for (let i = 0; i < 5; i++) { G.rival.harm(i % 2 ? pl : bull, i % 2 ? 9 : 12, new V(Math.sin(r.yaw) * (i % 2 ? -1 : 1), 0, Math.cos(r.yaw) * (i % 2 ? -1 : 1)), 0.6, true, i % 2 ? bull : pl, { region: 'shoulder', kind: 'gore' }); go(1.1); } // prettier-ignore
const f = new V(Math.sin(r.yaw), 0, Math.cos(r.yaw));
if (who === 'me' || who === 'again') G.rival.harm(pl, 500, f.clone().negate(), 0.8, true, bull, { region: 'neck', kind: 'gore' });
else if (who === 'car') G.rival.harm(pl, 500, f.clone().negate(), 1.4, true, null, { region: 'flank', kind: 'crash', how: 'thrown' });
else if (who === 'wolf') { const w = G.wild.all.find(h => h.kind === 'wolf'); w.away = false; w.e.rig.place(r.pos.x / w.s, (r.pos.z + 1.5) / w.s, 3); G.rival.harm(pl, 500, f, 0.3, false, w, { region: 'rump', kind: 'bite' }); } // prettier-ignore
else G.rival.harm(X, 500, f, 0.9, true, pl, { region: 'neck', kind: 'gore' });
const ev = [], R = X === bull && who !== 'bull' ? r : X.e.rig, emit = R.emit.bind(R);
R.emit = (t, o) => { ev.push([now, t]); return emit(t, o); };
let mood = '', heat = [];
go(+after, () => { if (snd.score.mood !== mood) ev.push([now, `-- music: ${(mood = snd.score.mood)}`]); if (Math.abs(now % 1) < step) heat.push(snd.heat.toFixed(2)); }); // prettier-ignore
if (who === 'again') { console.log('up again'); G.herd.rise(); go(6); }
const bed = Object.entries(snd.beds).map(([k, b]) => k + ' ' + b.g.toFixed(3)).join(', ');
const all = [...log.map(([t, n, g, p, at]) => [t + at, `${n.padEnd(20)} gain ${g.toFixed(2)}${Math.abs(p) > 0.05 ? ' pan ' + p.toFixed(1) : ''}`]), ...ev.map(([t, n]) => [t, `      * ${n}`])].sort((a, b) => a[0] - b[0]); // prettier-ignore
for (const [t, s] of all) if (t > t0.v - 0.6) console.log((t - t0.v).toFixed(2).padStart(7), s);
console.log('heat each second:', heat.join(' '));
console.log('beds at the end:', bed);
process.exit();
