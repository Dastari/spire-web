# Damage

What a shot does to the city: marks with depth, chips and dust, crates and barrels that break, lamps that go out, and their sounds.
Everything is made by the scripts in `js/` and `pipeline/`. The sounds are recordings, all CC0 1.0: `sounds/CREDITS.txt`.

```sh
node tests/serve.cjs 8940      # then http://127.0.0.1:8940/damage/ for the lab, /site/ for the game with the changes in it
```

The server puts the newest `data/damage.js` in place of the game's. So what is changed here can be tried in the game before `pack.py site`.

Lab: a left click shoots at what is under the pointer, dragging with the right button turns, `W A S D` walks, `Q E` goes down and up, `Shift` is faster, `R` makes everything whole.
`?small` is the version for a phone, `?packed` takes `data/damage.js` in place of the single scripts.

## Files

| | |
| --- | --- |
| `js/space.js` | Vectors, turns, chance from a seed |
| `js/city.js` | `City`: the faces of the baked mesh in cells. What a line meets, and what it is made of |
| `js/scars.js` | `ScarBook`: draws the marks into a height picture when the page loads, three of each kind |
| `js/marks.js` | `Marks`: which marks there are, and drawing them |
| `js/bits.js` | `Bits`: chips, splinters, shards, sparks, dust, rings on water |
| `js/bodies.js` | `Bodies`: the rigid bodies. No drawing in it, and it knows nothing of barrels |
| `js/props.js` | `Props`: how a crate and a barrel are built, what holds them, how they give way |
| `js/things.js` | `Things`: draws the pieces, and takes the baked ones out of the city |
| `js/relight.js` | `Relight`: takes a lamp, or a crate's shadow, out of the baked light |
| `js/lamps.js` | `Lamps`: what glows in one piece, and how it goes out |
| `js/damage.js` | `DAMAGE`: all of it together |
| `js/lab.js`, `index.html`, `data/lab/` | The lab only |
| `data/props.json` | Where the 57 crates and barrels stand, by `pipeline/props.py` from the city's plan |
| `data/damage.js` | The scripts above without the lab, in one file that adds only `DAMAGE` to the page |
| `sounds/hits.mp3`, `sounds/hits.json` | The sounds, and where each lies: `name: [[start, length], ...]` |

## In the game

```js
const damage = DAMAGE.create(draw, { nav: cityNav });   // after the first picture. draw is the renderer
damage.on((name, more, at) => { /* sound */ });         // DAMAGE.ear(name, more) says which cut, how loud, how far it carries
await damage.ready;                                     // made in small steps, some seconds
draw.damage(damage);                                    // from here the renderer calls it in its passes

damage.shot(from, way);                                 // a bullet. Answers { at, far, normal, on } or null
damage.trace(from, way, far);                           // the same without doing anything
damage.step(dt, { x, y, z, vx, vy });                   // each picture, with her feet
damage.push(at, impulse, radius);                       // a shove, in kg m/s
damage.blast(at, strength, reach);                      // tried in the lab, nothing in the game uses it
damage.dark(at, radius);                                // lamps out without a shot
damage.reset();                                         // everything as it was
damage.rehearse(from);                                  // a hole, a broken crate, dust and sparks for pictures nobody sees, so every program is finished. Then reset
```

`create` takes `together` (make all programs at once, behind the title), `seed`, `small` (a phone: 40 marks, no relief, fewer chips), `props` and `marks` too.
The same seed and the same shots end the same way to the last digit.

The programs for the graphics card are made one after another, with a pause for the picture after each.
Some drivers link them in the thread that draws, so all at once would hold it up for seconds.

The renderer calls `marks`, `things`, `shadows`, `moving`, `air`, `out`, `stirred` and `clears`. `site/js/renderer.js` shows where.

| Event | `more` | |
| --- | --- | --- |
| `hit.brick`, `.stone`, `.plaster`, `.wood`, `.iron`, `.painted`, `.tin`, `.brass`, `.chrome`, `.enamel`, `.glass`, `.cloth`, `.paper`, `.fruit`, `.water` | `on` | a bullet |
| `wood.snap`, `wood.break`, `crate.break`, `barrel.break`, `hoop` | `size` | something gives way |
| `wood.knock`, `crate.knock`, `iron.knock` | `hard` | a piece lands |
| `lamp.burst`, `bulb.pop`, `crackle`, `glass.fall`, `bit.*` | | lamps, panes, chips on the floor |

## What each thing does when it is hit

| | Mark | What flies |
| --- | --- | --- |
| Brick | a broad crater, red inside | red dust, crumbs. No sparks |
| Stone, paving | a shallow cone, pale inside, cracks | grey dust, flakes |
| Plaster | a flake off, the brick shows | white dust, thin flakes |
| Wood | a small torn hole, wider at the back | long pale splinters, little dust |
| Iron | a dent with a bright edge, paint and rust off round it | sparks, a few flakes of rust |
| Painted steel, enamel | a dent, paint chipped off round it | sparks, chips in its own colour |
| Tin | a hole with its edge bent in | fewer sparks, chips of paint |
| Brass, bronze, chrome | a soft bright dent | brass none, chrome a few sparks |
| Glass | a hole with rays, or the pane breaks | shards |
| Cloth, paper | a hole with frayed edges | fibres |
| Fruit | it bursts | flesh and skin in its colour, and the rest rolls away |
| Water | none | a spout, drops, rings |

A lead bullet does not strike sparks from brick, stone or wood. It mostly takes steel.
A slanting shot leaves a long groove.

## Marks

A mark is not a picture laid on top. The faces it lies on are drawn once more with the city's own shader, at the same depth,
and at `//@mark` the shader takes the mark's height into its own: relief, shadow in the crater, wet and dry, all as on the wall.
So nothing floats or flickers, and it ends where the face ends. 96 at most. From there on the oldest fade.

## Crates and barrels

A barrel is 18 staves, two heads of boards, four hoops and a bung. A crate has posts, rails, boards, braces, bands and a lid.
Each joint holds up to a load. A shot takes from the joints near it, and holes close together break a board across.
What hangs together is one body, and falls apart into more as joints go.

- The bullet has 4.7 g and 317 m/s, so 1.49 kg m/s. `PUNCH` in `js/props.js` is the one number that makes it more than that for the look.
- Fixed steps of 1/60 s in four parts, three when very much touches, soft contacts, friction, sleep for heaps at rest.
- A crate falls when a quarter of its boards are gone. What stands on it comes down. One in four keeps a corner standing.
- At most 260 loose pieces, 90 on a phone. From there on the oldest fade out in a second and a half.

The baked crate leaves the mesh (its faces shrink to nothing), the light map, the coarse 3D picture and the walls she walks against,
at the first shot that changes it. `reset()` puts all of it back.

## Lamps

The light of the city is baked: all lamps in one map. For a lamp that goes out, `js/relight.js` works out its share once more with the
formula of `pipeline/bake.cpp`, with shadows, on the graphics card, and takes it from the map, the air and the reflections. Nothing more to load, no new bake.
What came back from other walls is an estimate: `BOUNCE`, set by comparing with the baker (`tests/truth.py`).

Windows in the far fronts stay lit. They are rooms and not lamps.

## Making it again

```sh
cd pipeline                # BAKER is the baker of ../pipeline as a library, PYTHONPATH needs numpy and PIL
python3 props.py         # data/props.json from the city's plan, only when crates or barrels were moved. Needs the libraries of ../pipeline
python3 lab.py           # the lab's yard, baked by itself, under a minute
python3 pack.py          # data/damage.js
python3 pack.py site     # the same into the game, with hits.mp3 and its credits
cd ../sounds && python3 make.py
```

After a new bake with crates or barrels in other places: `props.py`, then `pack.py site`. It checks each against the mesh.

## Tests

```sh
export PLAYWRIGHT=/path/to/playwright-core CHROME=/path/to/chromium
node tests/physics.cjs                 # without a browser: break stairs stack same push hold
node tests/page.cjs lab                # marks pool lamps props same cost
node tests/page.cjs city               # the game itself with the changes in it
node tests/shots.cjs                   # shots/
```
