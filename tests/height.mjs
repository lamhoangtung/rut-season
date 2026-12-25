// node height.mjs: the land is written twice, in JavaScript and in GLSL. Draws the GLSL one into a float picture and compares
import { game } from './serve.mjs';
const { p, end } = await game({ width: 160, height: 90 });
const r = await p.evaluate(async () => {
  const THREE = await import('three'), L = await import('/game/js/land.js'), G = __game, N = 512, out = {}, u = { uCk: { value: L.creekMap }, uH: { value: G.world.u.uH.value } };
  for (const [name, x0, z0, w, h] of [['meadow', -80, -80, 160, 160], ['creek', -48, -40, 28, 80], ['pool and wallow', -40, -9, 16, 16], ['far', -149, -149, 298, 298]]) {
    const rt = new THREE.WebGLRenderTarget(N, N, { type: THREE.FloatType, depthBuffer: false }), m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: u, vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0., 1.); }', fragmentShader: `${L.LAND} void main(){ vec2 p = vec2(${x0}., ${z0}.) + gl_FragCoord.xy / ${N}. * vec2(${w}., ${h}.); gl_FragColor = vec4(landY(p), 0., 0., 1.); }` })), S = new THREE.Scene(); m.frustumCulled = false; S.add(m);
    const tone = G.renderer.toneMapping; G.renderer.toneMapping = THREE.NoToneMapping; G.renderer.setRenderTarget(rt); G.renderer.render(S, new THREE.Camera()); const d = new Float32Array(N * N * 4); G.renderer.readRenderTargetPixels(rt, 0, 0, N, N, d); G.renderer.setRenderTarget(null); G.renderer.toneMapping = tone;
    let worst = 0, at, sum = 0; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const x = x0 + (i + .5) / N * w, z = z0 + (j + .5) / N * h, e = Math.abs(d[(i + j * N) * 4] - L.height(x, z)); sum += e; if (e > worst) { worst = e; at = [x.toFixed(2), z.toFixed(2)]; } }
    out[name] = { 'worst mm': +(worst * 1000).toFixed(3), 'mean mm': +(sum / N / N * 1000).toFixed(4), at };
  } return out; });
console.log(JSON.stringify(r, null, 1)); await end(); process.exit(Object.entries(r).every(([k, v]) => k === 'far' || v['worst mm'] < 1) ? 0 : 1);
