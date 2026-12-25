// Does the first puff, spot of blood, splash or dropping build a shader while playing? It must not: everything has to be built with
// the first picture, behind the title. Reads the number of programs before and after each.
import { game } from './serve.mjs';
const { p, end, errors } = await game({ width: 480, height: 300 });
const out = await p.evaluate(() => {
  const G = window.__game,
    P = G.me.rig.pos,
    list = [],
    count = () => G.renderer.info.programs.length,
    known = new Set(),
    // which things of the scene wear a program: a name, or the names above it
    whose = q => {
      const l = new Set();
      G.scene.traverse(o => {
        for (const m of [].concat(o.material || [])) {
          const d = G.renderer.properties.get(m);
          if (d.currentProgram !== q && ![...(d.programs?.values() || [])].includes(q)) continue;
          let n = o.name,
            up = o.parent;
          for (; !n && up; up = up.parent) n = up.name && up.name + '/..';
          l.add(
            (n || o.type) +
              ':' +
              (m.name || m.type) +
              (n ? '' : ` #${m.color?.getHexString()} ${o.getWorldPosition(G.cam.position.clone()).distanceTo(G.cam.position).toFixed(0)} m away`),
          );
        }
      });
      return [...l].slice(0, 3).join(', ') || q.name + ' (shadow or screen)';
    },
    fresh = () =>
      G.renderer.info.programs
        .filter(q => !known.has(q) && known.add(q))
        .map(whose)
        .join(' + '),
    frames = n => {
      for (let i = 0; i < n; i++) G.tick(1 / 60);
      G.render();
    },
    front = () => G.me.headPoint(0, 0.5, 0, G.cam.position.clone()),
    foot = () => G.cam.position.clone().set(P.x + 0.6, G.height(P.x + 0.6, P.z), P.z),
    up = () => G.cam.position.clone().set(0, 1, 0),
    acts = {
      nothing: () => {},
      dust: () => G.fx.dust(foot(), 8),
      turf: () => G.fx.turf(foot(), 1, 0, 3),
      hair: () => G.fx.hair(front(), up()),
      blood: () => G.fx.blood(front(), up(), 1),
      'water drip': () => G.fx.drip(front()),
      splash: () => G.fx.splash(foot(), 1),
      print: () => G.fx.print(P.x, P.z, 0),
      droppings: () => G.fx.drops(front(), 5),
      ring: () => G.fx.ring(P.x, foot().y, P.z, 0.5),
    };
  fresh();
  list.push(['first picture', count(), count()]);
  for (const [name, f] of Object.entries(acts)) {
    const n = count();
    f();
    frames(1);
    frames(25);
    list.push([name, n, count(), fresh()]);
  }
  return { list, error: G.renderer.getContext().getError() };
});
const later = out.list.filter(l => l[2] > l[1]),
  built = later.filter(l => /\b(dust|spots|underfoot|droppings):/.test(l[3]));
console.log(out.list.map(l => `${l[0]} ${l[1]}${l[2] > l[1] ? ' -> ' + l[2] : ''}`).join(' | '));
console.log(
  built.length ? 'BUILT WHILE PLAYING: ' + built.map(l => `${l[0]} (${l[3]})`).join(', ') : 'of the effects nothing is built while playing',
  '| gl error',
  out.error,
  '| page errors',
  errors.length,
);
if (later.length) console.log('from other things that came into view:', later.map(l => `${l[0]}: ${l[3]}`).join(' | '));
await end();
process.exit(built.length || errors.length ? 1 : 0);
