// node cost-pair.mjs <w> <h> <view...>: drawing cost of the base world (LANE=sound) against the one under test (LANE=world). Both pages are
// open at once and draw in turns, so whatever else the computer does slows both alike. Two browsers: start it with slot.sh -w 2.
// BASES=dirA,dirB compares two saved states of the game instead.
import { spawn } from 'child_process'; import { createInterface } from 'readline';
const args = process.argv.slice(2), views = args.slice(2), lanes = ['sound', 'world'], bases = process.env.BASES?.split(',');
const C = lanes.map((LANE, i) => { const c = spawn('node', ['world-cost.mjs', ...args], { cwd: import.meta.dirname, env: { ...process.env, LANE: bases ? 'sound' : LANE, ...(bases && { BASE: bases[i] }), TURN: '1' }, stdio: ['pipe', 'pipe', 'inherit'] }); return { c, it: createInterface({ input: c.stdout })[Symbol.asyncIterator]() }; });
const stop = () => C.forEach(({ c }) => c.kill()); process.on('SIGTERM', () => { stop(); process.exit(1); });
const go = async o => { o.c.stdin.write('go\n'); for (;;) { const { value, done } = await o.it.next(); if (done) { stop(); process.exit(1); } if (value.startsWith('T ')) return value.split(' ').slice(2).map(Number); console.log(value); } };
for (const v of views) { const sum = [0, 0], last = []; for (let r = 0; r < 4; r++) for (const i of r % 2 ? [1, 0] : [0, 1]) { const t = await go(C[i]); if (r) sum[i] += t[0]; last[i] = t; }
  console.log(`${v}: before ${(sum[0] / 3).toFixed(0)} ms ${last[0][1]} tris ${last[0][2]} calls, after ${(sum[1] / 3).toFixed(0)} ms ${last[1][1]} tris ${last[1][2]} calls, ratio ${(sum[1] / sum[0]).toFixed(2)}`); }
C.forEach(({ c }) => c.stdin.end()); await Promise.all(C.map(({ c }) => new Promise(ok => (c.exitCode === null ? c.on('exit', ok) : ok()))));
