# Rut season

A third-person 3D game for the browser. You are a wild bull elk, from the first frost to the calves in June.

**[Play it](https://elk.lamhoangtung.io.vn/)** · [Watch the trailer](https://elk.lamhoangtung.io.vn/story/media/trailer.mp4) (54 seconds, with sound, [Full HD file](https://github.com/lamhoangtung/rut-season/releases/latest/download/rut-season-trailer.mp4)) · [How it was made](https://elk.lamhoangtung.io.vn/story/)

[![Rut season. Play it free in your browser](https://elk.lamhoangtung.io.vn/story/media/trailer.jpg)](https://elk.lamhoangtung.io.vn/story/media/trailer.mp4)

- Eleven chapters, about 20 to 30 minutes, with saved progress and three difficulty levels. After that, free roam with a task for every day.
- He walks, trots, gallops, sidesteps, jumps, grazes, drinks, lies down, rests and gets up. Every hoof is planted by the game itself, there are no recorded animations.
- Fights with antlers that lock. Wounds bleed, and where he is hurt changes how he walks.
- Courtship, a herd to hold, wolves, a bear, bison, deer, foxes, cars on the road, snow, fog, rain and night.
- Keyboard and mouse, touch, or gamepad.

## Run it on your computer

There is nothing to build. The page only has to come from a web server, because browsers do not load modules from a plain file.

```sh
git clone https://github.com/lamhoangtung/rut-season
cd rut-season
npx serve game        # or: python3 -m http.server 8000 --directory game
```

Then open the address it prints. The 3D library ([three.js](https://threejs.org) 0.170) and the font come from the internet.

## Controls

| | Keyboard and mouse | Gamepad | Touch |
|---|---|---|---|
| Walk | W A S D | Left stick | Left thumb |
| Trot, gallop | Tap Shift, hold Shift | RT | Push further |
| Look around | Mouse | Right stick | Drag on the right |
| Attack | Click or F | X | Attack |
| Brace, sidestep | Right click or C | LT | Hold Brace |
| Jump, dodge in a fight | Space | A | Jump |
| Bugle | E or Q | Y | Bugle |
| Use what the sign shows | R or Enter | B | Yellow button |
| Slow motion, side camera, photo | T, V, P | Up, Back | |
| Pause | Esc | Start | |

## What is where

| Folder | What it holds |
|---|---|
| `game/` | The whole game: `index.html`, plain JavaScript modules in `js/`, models and textures in `assets/` |
| `story/` | The page about how the game was made, with films and before and after pictures |
| `tools/` | The scripts that made the models and textures (Python with Blender, Node, a little C) |
| `trailer/` | The scripts that film the trailer out of the game and play its music |
| `tests/` | The checks: gait, clipping, fights, every chapter played by a program, sound, speed |
| `elk.glb` | The elk as a standard 3D file with 15 movements, for Blender or any game engine |

[ARCHITECTURE.md](ARCHITECTURE.md) explains how the code hangs together. [CREDITS.md](CREDITS.md) lists where the pictures come from.

## Tests

They need Node 22.15 or newer.

```sh
cd tests
npm install
./all.sh 4                     # every check without a browser, four at a time, some minutes
./all.sh 4 '^(gait|limp)\|'    # only some of them
node --no-warnings --import ./sim-hook.mjs season.mjs young play 7    # one chapter, played by a program
```

One of them is known to fail: `carclip` lets an antler tip into the bodywork of one of the cars by 3 cm, and the limit is 1 cm.

Checks that draw pictures need a browser: `npx playwright-core install chromium`.

## Known gaps

- Not tested on a real iPhone, in Safari or with a real gamepad.
- When he strikes a log, antlers or head can go in by up to 20 cm for a split second.
- Rocks look simple up close.

Made by one person with ideas and Claude, an AI, with the code.

## Licence

[MIT](LICENSE): use it, change it and share it, as long as the copyright notice stays with it. The pictures and scans from other people are public domain or CC0, see [CREDITS.md](CREDITS.md).
