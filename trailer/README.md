# The trailer

Everything in it is made by the game: the pictures are filmed out of it frame by frame, the sounds are the ones it asks for while it is filmed, and the music is played with its four instruments.

| File | What it does |
|---|---|
| `cut.js` | The order and length of the shots, the words, the extra sounds |
| `shots.js` | How each shot is set up: place, light, animals, camera |
| `record.mjs` | Films the shots and notes every sound with its time |
| `score.js`, `mix.mjs` | The music, and the game's own mixer playing the noted sounds again |
| `text.html`, `text.mjs` | The words, drawn as see-through pictures |
| `build.mjs` | Puts it all together with ffmpeg |

```sh
cd tests && npm install && npx playwright-core install chromium && cd ../trailer
node record.mjs all 4    # quick: four frames of every shot on a sheet, in ../out/trailer
node record.mjs all      # the real thing. Slow without a graphics card, see CDP in record.mjs
node mix.mjs && node text.mjs && node build.mjs
```
