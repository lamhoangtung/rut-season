// The frame is drawn into our own multisampled buffer and then resolved onto a plain canvas. The browser's built-in
// antialiasing always takes 4 samples and keeps depth around; doing it here lets sharp screens use 2 and throws the depth
// away unread.
export function openScreen(keep, alpha = false, force = false) {
  const canvas = document.createElement('canvas'),
    g = canvas.getContext('webgl2', {
      alpha,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: keep,
    });
  if (!g) throw Error('no webgl2');
  const bind = g.bindFramebuffer.bind(g),
    bufs = g.drawBuffers.bind(g),
    most = g.getParameter(g.MAX_SAMPLES),
    guess = g.getParameter(g.ALPHA_BITS) ? g.RGBA8 : g.RGB8;
  let form = guess,
    way = 'blit',
    fb,
    col,
    dep,
    mid,
    tex,
    prog,
    vao,
    w = 0,
    h = 0,
    n = 0,
    want = 4;
  const make = () => {
    fb = g.createFramebuffer();
    col = g.createRenderbuffer();
    dep = g.createRenderbuffer();
    mid = tex = prog = null;
    w = 0;
  };
  make();
  canvas.addEventListener('webglcontextrestored', make);
  const fit = () => {
    const W = g.drawingBufferWidth,
      H = g.drawingBufferHeight,
      N = Math.min(want, most);
    if (W === w && H === h && n === N) return;
    w = W;
    h = H;
    n = N;
    bind(g.FRAMEBUFFER, fb);
    for (const [b, f, a] of [
      [col, form, g.COLOR_ATTACHMENT0],
      [dep, g.DEPTH_COMPONENT24, g.DEPTH_ATTACHMENT],
    ]) {
      g.bindRenderbuffer(g.RENDERBUFFER, b);
      g.renderbufferStorageMultisample(g.RENDERBUFFER, n, f, w, h);
      g.framebufferRenderbuffer(g.FRAMEBUFFER, a, g.RENDERBUFFER, b);
    }
    g.bindRenderbuffer(g.RENDERBUFFER, null);
    if (way === 'paint') {
      mid ||= g.createFramebuffer();
      if (tex) g.deleteTexture(tex);
      tex = g.createTexture();
      g.activeTexture(g.TEXTURE0);
      const was = g.getParameter(g.TEXTURE_BINDING_2D);
      g.bindTexture(g.TEXTURE_2D, tex);
      g.texStorage2D(g.TEXTURE_2D, 1, form, w, h);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MIN_FILTER, g.NEAREST);
      g.texParameteri(g.TEXTURE_2D, g.TEXTURE_MAG_FILTER, g.NEAREST);
      bind(g.FRAMEBUFFER, mid);
      g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, tex, 0);
      g.bindTexture(g.TEXTURE_2D, was);
      bind(g.FRAMEBUFFER, fb);
    }
  };
  const copy = () => g.blitFramebuffer(0, 0, w, h, 0, 0, w, h, g.COLOR_BUFFER_BIT, g.NEAREST);
  // where a direct copy onto the canvas is refused: copy into a texture and paint that. Leaves every bit of state as it was
  const paint = () => {
    bind(g.DRAW_FRAMEBUFFER, mid);
    copy();
    if (!prog) {
      prog = g.createProgram();
      for (const [t, c] of [
        [g.VERTEX_SHADER, '#version 300 es\nvoid main(){ gl_Position = vec4(vec2(gl_VertexID & 1, gl_VertexID >> 1) * 4. - 1., 0., 1.); }'],
        [
          g.FRAGMENT_SHADER,
          '#version 300 es\nprecision highp float; uniform sampler2D t; out vec4 o; void main(){ o = vec4(texelFetch(t, ivec2(gl_FragCoord.xy), 0).rgb, 1.); }',
        ],
      ]) {
        const x = g.createShader(t);
        g.shaderSource(x, c);
        g.compileShader(x);
        g.attachShader(prog, x);
      }
      g.linkProgram(prog);
      vao = g.createVertexArray();
    }
    const P = g.getParameter(g.CURRENT_PROGRAM),
      V = g.getParameter(g.VERTEX_ARRAY_BINDING),
      A = g.getParameter(g.ACTIVE_TEXTURE),
      vp = g.getParameter(g.VIEWPORT),
      caps = [g.DEPTH_TEST, g.CULL_FACE, g.BLEND, g.SAMPLE_ALPHA_TO_COVERAGE, g.STENCIL_TEST].filter(c => g.isEnabled(c)),
      mask = g.getParameter(g.COLOR_WRITEMASK);
    caps.forEach(c => g.disable(c));
    g.colorMask(true, true, true, true);
    g.activeTexture(g.TEXTURE0);
    const T = g.getParameter(g.TEXTURE_BINDING_2D);
    bind(g.FRAMEBUFFER, null);
    g.viewport(0, 0, w, h);
    g.useProgram(prog);
    g.bindVertexArray(vao);
    g.bindTexture(g.TEXTURE_2D, tex);
    g.drawArrays(g.TRIANGLES, 0, 3);
    g.bindTexture(g.TEXTURE_2D, T);
    g.activeTexture(A);
    g.bindVertexArray(V);
    g.useProgram(P);
    g.viewport(...vp);
    caps.forEach(c => g.enable(c));
    g.colorMask(...mask);
  };
  const show = () => {
    bind(g.READ_FRAMEBUFFER, fb);
    g.disable(g.SCISSOR_TEST);
    if (way === 'paint') paint();
    else {
      bind(g.DRAW_FRAMEBUFFER, null);
      copy();
    }
  };
  // browsers disagree about what an opaque canvas is made of, so try it once with a known colour and look at the result
  const works = (f, y) => {
    form = f;
    way = y;
    w = 0;
    while (g.getError());
    canvas.width = canvas.height = 16;
    fit();
    bind(g.FRAMEBUFFER, fb);
    g.clearColor(0.2, 0.6, 0.4, 1);
    g.clear(g.COLOR_BUFFER_BIT);
    show();
    const px = new Uint8Array(4);
    bind(g.FRAMEBUFFER, null);
    g.readPixels(8, 8, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px);
    const ok = !g.getError() && Math.abs(px[0] - 51) < 4 && Math.abs(px[1] - 153) < 4 && Math.abs(px[2] - 102) < 4;
    w = 0;
    return ok;
  };
  const other = guess === g.RGB8 ? g.RGBA8 : g.RGB8,
    tries = [
      [guess, 'blit'],
      [other, 'blit'],
      [g.RGBA8, 'paint'],
    ];
  if (force) tries.splice(0, tries.length, [g.RGBA8, 'paint']);
  const good = tries.find(t => works(...t));
  if (!good) [form, way] = [g.RGBA8, 'paint'];
  bind(g.FRAMEBUFFER, null);
  g.clearColor(0, 0, 0, 1);
  g.bindFramebuffer = (t, f) => bind(t, f || fb);
  g.drawBuffers = a => bufs(a[0] === g.BACK ? [g.COLOR_ATTACHMENT0] : a); // three.js asks for "the screen": give it the buffer
  const q = [];
  let stuck = 0;
  return {
    canvas,
    context: g,
    get how() {
      return way + (good ? '' : ' unproven') + (form === g.RGB8 ? ' rgb' : ' rgba');
    },
    // how many finished pictures the graphics chip still owes us; the loop waits when it is too far behind instead of piling up lag
    owed() {
      while (q.length && g.getSyncParameter(q[0], g.SYNC_STATUS) === g.SIGNALED) g.deleteSync(q.shift());
      if (q.length > 2 && ++stuck > 40) {
        q.splice(0).forEach(f => g.deleteSync(f));
      }
      if (q.length < 3) stuck = 0;
      return q.length;
    },
    set samples(v) {
      want = v;
    },
    get samples() {
      return want;
    },
    frame(draw) {
      fit();
      bind(g.FRAMEBUFFER, fb);
      draw();
      bind(g.READ_FRAMEBUFFER, fb);
      g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.DEPTH_ATTACHMENT]);
      show();
      bind(g.READ_FRAMEBUFFER, fb);
      g.invalidateFramebuffer(g.READ_FRAMEBUFFER, [g.COLOR_ATTACHMENT0]);
      bind(g.FRAMEBUFFER, fb);
      if (q.length < 4) q.push(g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0));
    },
  };
}
