# How the code hangs together

Plain ES modules, WebGL 2, three.js 0.170, no build step. Every part is a function `makeX(G)` and is found on `G`, the one shared object.

## One frame

`game/js/game.js` starts everything and runs `tick(dt)` in this order:

input → fights steer → the player's pose → needs → the herd thinks → cars and other animals → locked antlers → courtship → contacts (animals, cars, logs, rocks, trees) → wounds → bones and hair → story → effects → camera → world → signs on the screen → sound

## Animals

- `G.pl` is the player, `G.cows`, `G.bulls`, `G.all` (all but the player), `G.every`. Wolves, bears, deer, bison and small animals are in `G.wild.all`.
- One record per animal: `{ e, s, bull, hp, max, stam, mode, wounds, bleed, food, water, … }`. `e.rig` is its skeleton.
- **Positions in a rig are in the animal's own scale.** Multiply by `s` for the world.
- All four-legged animals share one skeleton, so walking, limping, falling, contacts, wounds and coat work for each of them.

## Movement

| File | What it does |
|---|---|
| `elk-anim.js` | The core: steering, spine, neck, legs, jumps |
| `elk-gait.js` | When each hoof lifts and lands, and how much weight it carries |
| `elk-limp.js` | How a hurt leg changes the walk |
| `elk-acts.js`, `elk-body.js`, `elk-touch.js` | Grazing, drinking, lying down, getting up, scratching, touching somebody |
| `elk-face.js` | Jaw, lips, tongue, nostrils, eyes, ears, breath |
| `elk-fight.js`, `elk-lock.js` | Blows, dodges, falls, antlers that lock |

- Input for a rig: `{ dir, speed, face }`. `face` makes it sidestep, circle or back off.
- `rig.act(name, options)` begins an act: `graze`, `drink`, `lie`, `rise`, `rub`, `shake` and others.
- A hoof on the ground stays where it is. The trunk is a mass carried by the legs.

## Nothing goes through anything

`elk-hull.js` holds the shapes for contact (antlers, head, neck, trunk, legs), baked into `assets/elk-hulls.js` and `assets/wild-hulls.js`. `contact.js` pushes animals, cars and wood apart. `solid.js` knows the logs, rails, rocks and trees. `herd-nav.js` finds ways around them.

## World

`world.js` ties together `land.js`, `grass.js`, `trees.js`, `water.js`, `sky.js` and `light.js`. Useful calls: `G.height(x, z)`, `G.world.water.depth(x, z)`, `G.world.set({ hour, fog, cloud, wind, rain, snow, green }, seconds)`, `G.world.weather(name, seconds)`.

## Story

`story.js` runs chapters and saves progress. `season.js` holds the eleven chapters, `roam.js` the free roam, `roles.js` the animals with a part in the story. A chapter is a list of steps, each with a goal, a sign, a place and a rule for when it is done.

## Other parts talk through events

`G.on(name, f)` and `G.fire(name, data)`: `bugle`, `jump`, `land`, `hit`, `down`, `lock`, `unlock`, `dodge`, `eat`, `drink`, `rest`, `courted`, `cowjoin`, `cowleave`, `wound`, `howl`, `carcoming`, `carhit` and more.

## Speed

- `pace.js` watches the frame times and changes the sharpness, so that the picture keeps up with the screen.
- `game.js` and `screen.js` choose lighter settings for phones.
- Far animals think and move with less detail (`rig.far`). Sounds and shapes that take long are made ahead of time.
- No code that runs in every frame should make garbage: vectors are reused.
