// Every word the player can read, file by file, for reading them all in one go.   node tools/texts.mjs [game/js/season.js …]
import { readFileSync } from 'node:fs';
const files = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ['season', 'guests', 'roam', 'finds', 'needs', 'roles', 'story', 'hud', 'input'].map(f => `game/js/${f}.js`).concat('game/index.html');
let words = 0;
for (const f of files) {
  const s = readFileSync(f, 'utf8'),
    out = new Set();
  if (f.endsWith('.html')) {
    const body = s.slice(s.indexOf('<body')).replace(/<(script|style|svg)[\s\S]*?<\/\1>/g, '');
    for (const m of body.matchAll(/>([^<>]*[a-z][^<>]*)</gi)) out.add(m[1].trim().replace(/\s+/g, ' '));
    for (const m of s.matchAll(/(?:aria-label|content|title)="([^"]{4,})"/g)) out.add(m[1]);
  } else {
    // strings only: comments are skipped, code between them is not looked at
    for (const m of s.matchAll(/\/\/[^\n]*|'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`((?:[^`\\]|\\.)*)`/g)) {
      const t = (m[1] ?? m[2] ?? m[3] ?? '').replace(/\\(.)/g, '$1');
      if (/^[A-Z{].*[a-z]/.test(t) && (/ /.test(t) || /^[A-Z][a-z]+$/.test(t)) && !/^(Key|Arrow|Shift|Control)[A-Z]/.test(t)) out.add(t);
      else if (/^[a-z][a-z’]+( [a-z’,]+){2,}/.test(t)) out.add(t);
    }
  }
  console.log(`\n== ${f}`);
  for (const t of out) {
    console.log(t);
    words += t.split(/\s+/).length;
  }
}
console.log(`\n${words} words`);
