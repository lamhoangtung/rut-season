// Puts the trailer together: the filmed shots, the words, the sound.   node build.mjs   reads $OUT, writes $OUT/rut-season-trailer.mp4 and a small one
import fs from 'fs'; import { execFileSync, spawnSync } from 'child_process'; import { CUT, LONG, CROP } from './cut.js';
const OUT = process.env.OUT || import.meta.dirname + '/../out/trailer', FF = process.env.FFMPEG || 'ffmpeg', FPS = process.env.FPS || 60, run = a => execFileSync(FF, ['-v', 'error', '-y', ...a], { stdio: 'inherit' });
// all pictures of all shots in one row of numbers, so picture, words and sound cannot drift apart
const row = () => {
  fs.mkdirSync(OUT + '/all', { recursive: true }); let k = 0;
  for (const { name, secs } of CUT) {
    let dir = `${OUT}/${name}`; if (CROP[name]) { fs.mkdirSync(dir + '.crop', { recursive: true }); run(['-start_number', '0', '-i', dir + '/%04d.jpg', '-vf', `crop=${CROP[name].join(':')},scale=1920:1080:flags=lanczos,setsar=1`, '-q:v', '1', '-start_number', '0', dir + '.crop/%04d.jpg']); dir += '.crop'; }
    for (let i = 0; i < Math.round(secs * FPS); i++) { const to = `${OUT}/all/${String(k++).padStart(5, '0')}.jpg`; fs.rmSync(to, { force: true }); fs.symlinkSync(`${dir}/${String(i).padStart(4, '0')}.jpg`, to); }
  }
  console.log(k, 'pictures');
};
const pic = ['-framerate', String(FPS), '-i', OUT + '/all/%05d.jpg', '-framerate', String(FPS), '-i', OUT + '/text/%05d.png', '-i', OUT + '/sound.wav'], over = '[0:v][1:v]overlay=format=auto', tail = ['-map', '[v]', '-map', '2:a', '-c:a', 'aac', '-t', String(LONG), '-pix_fmt', 'yuv420p', '-color_range', 'tv', '-movflags', '+faststart', '-metadata', 'title=Rut season'];
// sound: the music steps back a little while an animal calls, then everything is brought to -14 LUFS with peaks under -1 dB
const sound = () => {
  run(['-i', OUT + '/game.wav', '-i', OUT + '/music.wav', '-filter_complex', `[0]asplit[g][k];[1]volume=-1dB[m];[m][k]sidechaincompress=threshold=0.09:ratio=3:attack=30:release=500[d];[g][d]amix=inputs=2:normalize=0,afade=t=out:st=${LONG - 1.3}:d=1.3,atrim=0:${LONG}`, '-c:a', 'pcm_f32le', OUT + '/both.wav']);
  const m = JSON.parse(spawnSync(FF, ['-hide_banner', '-i', OUT + '/both.wav', '-af', 'loudnorm=I=-14:TP=-1.5:LRA=14:print_format=json', '-f', 'null', '-'], { encoding: 'utf8' }).stderr.match(/\{[^{}]*"input_i"[^{}]*\}/)[0]), gain = -14 - m.input_i;
  run(['-i', OUT + '/both.wav', '-af', `volume=${gain.toFixed(2)}dB,alimiter=limit=0.82:attack=3:release=60:level=0`, '-ar', '48000', '-c:a', 'pcm_s16le', OUT + '/sound.wav']); console.log('sound', m.input_i, 'LUFS, turned by', gain.toFixed(1), 'dB');
};
const make = { row, sound, full: () => run([...pic, '-filter_complex', over + ',scale=out_range=tv,format=yuv420p[v]', ...tail, '-b:a', '256k', '-c:v', 'libx264', '-preset', process.env.PRESET || 'medium', '-profile:v', 'high', '-crf', process.env.CRF || '20', '-maxrate', '11M', '-bufsize', '22M', OUT + '/rut-season-trailer.mp4']),
  small: () => run([...pic, '-filter_complex', over + ',scale=1280:-2:flags=lanczos:out_range=tv,format=yuv420p,fps=30[v]', ...tail, '-b:a', '160k', '-c:v', 'libx264', '-preset', process.env.PRESET || 'medium', '-crf', '24', '-maxrate', '3M', '-bufsize', '6M', OUT + '/rut-season-trailer-small.mp4']) };
for (const k of (process.argv[2] || 'row,sound,full,small').split(',')) make[k]();
for (const f of ['rut-season-trailer.mp4', 'rut-season-trailer-small.mp4']) if (fs.existsSync(OUT + '/' + f)) console.log(f, (fs.statSync(OUT + '/' + f).size / 1e6).toFixed(1), 'MB');
