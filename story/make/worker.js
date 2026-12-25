// The files are static. Only the films pass through here: Safari plays a film only from a server that can send it in parts.
export default {
  async fetch(req, env) {
    const h = new Headers(req.headers), want = /^bytes=(\d*)-(\d*)$/.exec(h.get('range') || '');
    h.delete('range');
    const r = await env.ASSETS.fetch(new Request(req.url, { method: req.method, headers: h })), out = new Headers(r.headers);
    out.set('accept-ranges', 'bytes');
    if (!want || r.status !== 200 || req.method !== 'GET' || (!want[1] && !want[2])) return new Response(r.body, { status: r.status, headers: out });
    const all = await r.arrayBuffer(), n = all.byteLength;
    let a = want[1] ? +want[1] : Math.max(0, n - +want[2]), b = want[1] && want[2] ? Math.min(+want[2], n - 1) : n - 1;
    if (a >= n || a > b) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${n}` } });
    out.set('content-range', `bytes ${a}-${b}/${n}`);
    out.set('content-length', String(b - a + 1));
    return new Response(all.slice(a, b + 1), { status: 206, headers: out });
  },
};
