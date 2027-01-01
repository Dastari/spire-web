# Sable, for the game

Her new body, skin, hair and clothes, as one object the game loads and calls.

`guide.md` tells how to build a character, `research.md` where the methods come from.

## Files the game needs

Copy these with the same folders under one folder, for example `site/her/`:

    js/      game.js, and what it imports: ageing bake biology body brows
             character climate cloth embroidery eyes fabric feet files finish
             flow garments gl hair hands light motion pipe regions sculpt skin
             solver view wardrobe                           29 files, 390 kB
    data/    body.gz 1.75 MB, apothecary.gz 1.16 MB, hair.gz 363 kB,
             biology.gz 31 kB
    garments/filigree.svg 44 kB
    CREDITS.txt, LICENSE-GNM.txt

Not needed: `js/lab.js`, `index.html`, `lab.css`, `game/`, `tests/`, `pipeline/`.

All imports are static and relative. Every file is fetched through `load`, so a
build in one HTML file can hand them over from inside itself.

`tests/game.html` is a small stand-in for the game that does everything below.
`tests/game.html?detail=high` and `=low` show the other levels.

## Calls

```js
import { createHeroine } from "./her/js/game.js";
const her = await createHeroine(gl, {
  base: "her/",
  load: (name) => fetch(name).then((r) => r.arrayBuffer()), // may be left out
  rig,                     // the game's own, from loadFigure: skeleton and clips
  airlight: "precision highp sampler3D;\nconst vec2 CENTER=vec2(7.85,11.55);\n" + airlight, // from shaders.js
  lamplight,               // from shaders.js: which lamps the city hides from her
  detail: "medium",        // "high", "medium", "low"
});
```

The game's own texture units are 0 to 12, hers 13 to 31.

It rejects when the context is lost or there are no float targets; then keep
the present heroine. The game may go on drawing while she loads.

Each picture, after `walker.update(dt)` and `walker.pose()`:

```js
her.step(dt, f, { eye: cam.eye, walk: Math.min(1, speed / 0.6), calm, nits: 9 }); // f: { x, y, z, yaw }
her.lit({ lamps: herLamp, hues: herHue, open, shades, around: probe.color, fluence, dt });
// your shadow pictures of her, for the city: a frame buffer with depth only
her.mask(poser.subarray(i * 16, i * 16 + 16));
// into the frame, where programs.figure() was
if (f.floor !== undefined) her.draw({ block, mirror: f.floor,
  floor: { paints: scene.textures[1], normals: scene.textures[2], depths: scene.depths, w: width, h: height } });
her.draw({ block });       // the 44 numbers of View, as setView fills them
```

- `calm` is 1 while her arms may hang at her sides: standing, or walking slower
  than 2.2 m/s. It is 0 when she runs, crouches, is in the air or does anything
  else. For the lamp hand give `{ left, right }` with right = calm × (1 − lamp).
  Ease it over about 0.15 s. `calmOf` in `tests/game.html` does all this.
- `held` is 1 for an arm that holds something, as `{ left, right }`; ease it with
  `calm`, which is 0 then. Her shoulders hang lower than the skeleton's. Without
  `held` that rolls the hand by 11.5 degrees, left and right against each other;
  with it the hand keeps the turn the game gave it.
- `open` holds one number a lamp: 1 if her chest sees it, else 0, as
  `clearance` tells. It is only for the lamps too weak to cast her shadow.
- Instead of `fluence`, `sides` gives the light of the air as 24 numbers, worked
  out by the game: light on a wall that faces +x -x +y -y +z -z, four each. It
  saves the read-back.
- `f.ghost`: call `step` and `mask`, not `draw`.
- `mask` needs a frame buffer without colour bound.
- `dots: false` in `draw` when the frame is not smoothed over time.
- `loose: true` in `step` for the character screen: the cloth swings freer.
- The veil and the cut-away do not touch her.

Through her own eyes, and what her hands hold:

```js
her.draw({ block, own: true }); // no head, no neck above the collar, no hair; both levels
const { left, right } = her.wrists(); // after step: { at: [x, y, z], turn: 9 numbers, row by row }
```

- `own` is for a camera between her eyes with the near plane at 0.09 m. The neck
  is closed. `lit`, `mask` and her image in a wet floor still show all of her.
- `turn` has the axes of `hand_l` and `hand_r` in `rig.world`, turned into the
  world: a point q of that joint is at + turn × q.
- Her arms are not as long as the skeleton's. To bring a wrist to a point, move
  the skeleton's target by what `wrists()` was off in the picture before.

Clothes, in any mix, at any time while the game runs:

```js
her.wear({ outfit: true, belt: false, shoes: true }); // keys are the places
```

Off shows at once. On takes four pictures, and the cloth has settled when it
appears. The belt is different: the suit hangs loose without it and is drawn in
by it, in about a second, while she stands or walks. Beyond 14 m it is so at
once. The undergarments are part of her and always stay on.

    her.look("you" | "ahead" | "around" | [x, y, z])
    her.weather({ air: 20, wet: 0, sweat: 0 })   degrees, and 0 to 1

## The character screen

She has two levels. "street" is what `detail` says. "full" is what the lab
shows: finest skin, 15,000 hairs, light that spreads under the skin, depth in
the weave, smooth edges.

```js
her.prepare();                 // early, when there is time: 1.4 to 3.4 s in the background
her.programs();                // only the programs of that, behind a title for instance
await her.detail("full");      // when the screen opens; until it is ready she stays as she was
await her.detail("street");    // when it closes; gives back the memory of her large pictures
```

`her.detailNow` says which it is, `her.pictureOfHer` the size of the picture she
is drawn in and its samples a point. The calls for a picture stay the same.
Beyond 14 m and in a wet floor "full" draws as "street" does.

Turning her: change `yaw` of the figure given to `step` as fast as the hand
turns it, with `loose: true`. Cloth and hair follow from that alone.

## Things

| Place | Name | Key in THINGS | Picture |
|---|---|---|---|
| outfit | The Apocathary Suit | suit | icons/the-apocathary-suit.webp |
| belt | Double Strap Belt | straps | icons/double-strap-belt.webp |
| shoes | Heeled Combat Boots | heels | icons/heeled-combat-boots.webp |

`icons/things.js` holds the three entries for THINGS in `site/ui/icons.js`,
drawn by its rules. The pictures are 512 × 512 with a clear ground.

## What moves

Skirt, underskirt, apron, its flap and the hanging bands are cloth, worked out
in steps of 1/120 s by a small program in WebAssembly (`js/solver.js`, made from
`pipeline/cloth/solver.c`), or by the same in JavaScript where that is missing.
A late picture gets at most five longer steps, so it can never make the next
one later still. They lie on her legs and on each other. Blouse,
waistcoat, belt and boots follow her bones. Loose locks of hair swing one by
one, the bun as a whole.

Everything takes its weight from the world: `yaw` clockwise from above, in
radians. Turning at 9 rad/s, a flick, a sudden stop and a turn back were
checked at 30, 60 and 144 pictures a second. The hem flares from 30 to 45 cm,
trails by up to 24 degrees and settles in about a second. Cloth went at most
2.4 mm into a leg.

Checked on the new body: standing, formal walk, walk, jog, sprint, crouch,
crouched walk, jump, lamp hand, sitting, aiming, dancing. Not checked: uneven
ground and stairs, where the game's own foot and look adjustments act before
she is posed. The rig has no clip for climbing.

## The pipe

`step`, `lit`, `mask` and `draw` leave frame buffer, viewport, scissor, blend,
cull, depth, masks, vertex array, program, active unit and pixel store as they
were. She uses texture units 13 to 31 and leaves her own textures on them, and
uniform buffer binding 7. No material reads more than 16 textures, the limit
of many Windows browsers.

## Cost

Measured on an RTX 4080 Laptop at 1920 × 1080, level "medium", with the machine
busy with other work, so the processor times are high.

| Distance | step, processor | shadows | image in the floor | herself |
|---|---|---|---|---|
| up to 14 m | 3 ms, of it cloth 1.0 to 1.8 | 0.2 to 0.5 ms | 0.2 to 0.3 ms | 0.5 to 1.2 ms |
| 14 to 30 m | 0.6 ms | 0.1 ms | 0.3 ms | 0.3 ms |
| beyond | 0.6 to 1.7 ms | 0.1 ms | 0.2 ms | 0.2 ms |

"full": 2.4 to 6.9 ms at 1920 × 1080, 4.3 to 7.6 ms at 3840 × 2160. Memory of the
card: skin pictures about 420 MB at `maps: 1`, a quarter of that at 0.5; her
large picture up to 500 MB at 3840 × 2160.

Weaker cards were not measured. To turn down: `detail: "low"`, no `mirror`,
or an object such as `{ live: 6, hairs: 2000, lamps: 1 }`. Where memory is short,
give `lean: 1` as well and load the body from `site/data/small/`, which
`pipeline/small.py` makes: her pictures then take about a third.

Loading, measured with the stand-in on the same busy machine in a browser that
had never seen her: 6.0 s at "high", 6.5 s at "medium", while the game goes on.
About 1.2 s of that is work of the page, in pieces of about 10 ms, longer where
the game itself is slow. The rest is the graphics driver building programs. The
longest single wait is 0.7 to 1.0 s: the first use of the two programs that
paint her skin. Load her behind the menu or the first black.

What was built for that, to keep when anything is changed:

- Pictures go to the card before any program is asked for.
- Nothing is asked of the card while she loads, except once a program is ready.
- Loops in programs that paint once are written `i<27+none`. `none` is always 0;
  without it the driver writes every round out and takes two to four times as
  long. In programs that draw every picture it costs speed, so not there.
- `settings.breath()` after a step that is long for the card, `settings.easy()`
  inside work of the processor.
