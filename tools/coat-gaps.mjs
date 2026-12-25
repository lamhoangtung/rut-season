// The pieces of a coat picture lie on a flat ground. Seen from further away (mipmaps) that ground bleeds in along the seams and draws a line
// there. This fills the gaps with the colours of the pieces next to them.
//   node coat-gaps.mjs <picture> <out> <ffmpeg options for the output ...>
import { execFileSync } from 'child_process';
const [, , src, out, ...opts] = process.argv,
  [W, H] = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', src]).toString().trim().split(',').map(Number),
  big = { maxBuffer: 1 << 28 },
  px = execFileSync('ffmpeg', ['-v', 'error', '-i', src, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], big);
// the ground is the commonest colour; a place belongs to it if everything around it has that colour too
const n = new Map();
for (let i = 0; i < px.length; i += 3) {
  const k = (px[i] << 16) | (px[i + 1] << 8) | px[i + 2];
  n.set(k, (n.get(k) || 0) + 1);
}
const top = [...n].sort((a, b) => b[1] - a[1])[0][0],
  G = [top >> 16, (top >> 8) & 255, top & 255],
  same = new Uint8Array(W * H),
  gap = new Uint8Array(W * H);
for (let i = 0; i < W * H; i++) same[i] = G.every((g, c) => Math.abs(px[i * 3 + c] - g) < 4) ? 1 : 0;
const all = (x, y, r) => {
  for (let b = Math.max(0, y - r); b <= Math.min(H - 1, y + r); b++)
    for (let a = Math.max(0, x - r); a <= Math.min(W - 1, x + r); a++) if (!same[b * W + a]) return false;
  return true;
};
for (let y = 0; y < H; y++)
  for (let x = 0; x < W; x++)
    if (same[y * W + x] && all(x, y, 2))
      // and the blurred edge of the piece with it
      for (let b = Math.max(0, y - 3); b <= Math.min(H - 1, y + 3); b++) for (let a = Math.max(0, x - 3); a <= Math.min(W - 1, x + 3); a++) gap[b * W + a] = 1;
// averages of what is there, coarser and coarser, then back down into the gaps
const levels = [{ w: W, h: H, d: Float32Array.from(px), k: Float32Array.from(gap, g => 1 - g) }];
while (levels.at(-1).w > 1 || levels.at(-1).h > 1) {
  const a = levels.at(-1),
    w = (a.w + 1) >> 1,
    h = (a.h + 1) >> 1,
    d = new Float32Array(w * h * 3),
    k = new Float32Array(w * h);
  for (let y = 0; y < a.h; y++)
    for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x,
        j = (y >> 1) * w + (x >> 1);
      if (!a.k[i]) continue;
      k[j] += a.k[i];
      for (let c = 0; c < 3; c++) d[j * 3 + c] += a.d[i * 3 + c] * a.k[i];
    }
  for (let j = 0; j < w * h; j++) {
    if (k[j]) for (let c = 0; c < 3; c++) d[j * 3 + c] /= k[j];
    k[j] = Math.min(1, k[j]);
  }
  levels.push({ w, h, d, k });
}
for (let l = levels.length - 2; l >= 0; l--) {
  const a = levels[l],
    b = levels[l + 1];
  for (let y = 0; y < a.h; y++)
    for (let x = 0; x < a.w; x++) {
      const i = y * a.w + x,
        j = (y >> 1) * b.w + (x >> 1);
      for (let c = 0; c < 3; c++) a.d[i * 3 + c] = a.d[i * 3 + c] * a.k[i] + b.d[j * 3 + c] * (1 - a.k[i]);
    }
}
const done = Buffer.from(Uint8Array.from(levels[0].d, v => Math.max(0, Math.min(255, Math.round(v)))));
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', `${W}x${H}`, '-i', '-', ...opts, out], { input: done, ...big });
console.log(src, W, H, 'ground', G.join(), ((100 * gap.reduce((a, b) => a + b)) / W / H).toFixed(1), '% filled');
