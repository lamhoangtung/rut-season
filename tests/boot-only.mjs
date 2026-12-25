import { boot } from './sim.mjs'; const t = performance.now(); const G = await boot({ store: {} }); console.log('boot', Math.round(performance.now() - t)); process.exit(0);
