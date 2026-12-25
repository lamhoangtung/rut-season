// node --no-warnings --import ./sim-hook.mjs film.mjs: a film is ended by a new push of the stick, never by one still held from before it began
import { boot } from './sim.mjs';
const G = await boot({ store: {} }), B = (G.input.bot = {}), run = t => { for (let i = 0; i < t * 30; i++) G.tick(1 / 30); };
const eye = G.cam.position.clone().set(0, G.height(0, 0) + 3, 0), spot = eye.clone().set(5, G.height(5, 5) + 1, 5);
let skipped = null, bad = 0;
const film = () => G.view.cine({ from: () => eye, at: () => spot, time: 6, fov: 36 }, s => (skipped = !!s));
const say = (t, ok) => { console.log(ok ? 'ok  ' : 'BAD ', t); if (!ok) bad++; };
G.story.go('voice'); for (let i = 0; i < 40 && (G.view.busy || G.story.dark || !G.story.step); i++) { G.view.skip(); run(0.5); }
B.dir = 1; B.speed = 2; run(1); film(); run(4); say('walking on into the film does not end it', skipped === null && G.view.busy);
run(3); say('it ends by itself', skipped === false && !G.view.busy);
skipped = null; film(); run(1.5); B.dir = null; run(0.3); B.dir = 1; run(1); say('letting go and pushing again ends it', skipped === true);
skipped = null; B.dir = null; run(0.5); film(); run(0.6); B.dir = 1; run(1); say('a push that begins during the film ends it', skipped === true);
B.dir = null; process.exit(bad ? 1 : 0);
