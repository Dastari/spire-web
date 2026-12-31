# Weapons

The Škorpion vz. 61, its magazines and cartridges: model, materials, movements, and a lab to look at them.
Everything is made by the scripts in `pipeline/`. Facts and their sources: `research/skorpion.md`.

```sh
python3 -m http.server 8932 --bind 127.0.0.1     # in the folder above, then http://localhost:8932/weapons/
```

Lab keys: `F` fire, `R` reload, `C` cock, `V` check, `B` selector, `X` stock, `I` inspect, `H` holster, `G` draw, `Q` aim.
Drag turns, right-drag moves, the wheel comes closer. In the Eye view a click fires and a right click aims.

## Files

| | |
| --- | --- |
| `data/skorpion.bin.gz` | Shapes: gun, two magazines, round, case, box, three levels each, a block for every moving part |
| `data/skorpion-{gun,ammo}-{colour,surface,height}.webp` | Pictures. `surface` is shade, roughness, metal. `height` is 0.8 mm from black to white |
| `data/hands.bin.gz` | The lab's gloves, on 17 bones |
| `data/skorpion.json` | Numbers for the game, how it is held, and `rig`: moving parts, points, grips |
| `data/poses.json` | Hands on the gun: wrist matrix and finger angles for each named hold |
| `data/grips.json` | The same holds as points: where each finger touches and which way the metal faces |
| `data/moves.json` | Stances, springs, clips, all in seconds, metres, degrees |
| `data/icons.js` | Five item pictures in the format of `THINGS`: `skorpion`, `magazine20`, `magazine10`, `cartridges`, `cartridgebox` |
| `js/space.js` | Vectors, turns, matrices |
| `js/moves.js` | `Handling`: what the gun does over time. `Falling`: cases and magazines on the floor. No drawing in it |
| `js/skorpion.js` | `Arms`: loads and draws, with the shaders |
| `js/air.js` | `Air`: muzzle flash. `Smoke`: puffs and the thread from a hot barrel |
| `js/carried.js` | `Carried`: all of it together for the game, with z up |
| `js/scene.js`, `js/lab.js` | The lab only |
| `data/weapons.js` | The scripts above without the lab, in one file that adds only `WEAPONS` to the page |

## Space

Metres. **x** forward with the muzzle at 0, **y** up from the bore, **z** right. The selector is on the left, z < 0.
`Handling` answers in the space of the eye: x forward, y up, z right, the eye at 0.

The game has z up. Her eye at `e`, looking along `yaw`: forward = (cos yaw, sin yaw, 0), up = (0, 0, 1), right = forward × up.
Those three as columns, with `e` as the place, take the gun into the world.

## How it is held

`rig.holds.one` is the default: one hand. `gun.hold = "two"` puts the left hand round the front of the magazine.
With the stock open and two hands, the butt goes to the shoulder.

`rig.grips` gives for each hold the hand, the bone it belongs to, the wrist's matrix in the gun's space,
the middle of the palm, the way the palm faces, and for each finger the point (`at`), the way out of the
metal (`out`), the tip and the four angles.

| Hold | Hand | Use |
| --- | --- | --- |
| `right_ready` | right | on the grip, finger along the frame |
| `right`, `right_pull` | right | finger on the trigger, trigger pulled |
| `right_selector` | right | thumb on the selector |
| `left_magazine` | left | round the magazine; also the second hand when firing |
| `left_release` | left | thumb on the button |
| `left_knobs` | left | over the top, on both cocking knobs |
| `left_strike`, `left_fold` | left | opens and folds the stock |

`rig.points`: `muzzle`, `breech`, `port`, `case`, `magazine`, `eye`, `sight_rear`, `sight_front`, `knob_left`, `knob_right`,
`selector`, `release`, `butt`, `butt_folded`, `stock_strike`, `lanyard`, `holster`, `balance`. Each has `at`, `forward`, `up` and
the part it rides on (`node`).

Bones carry the names of the Universal Animation Library (`hand_r`, `index_01_r`). For her own body:

| Here | GNM |
| --- | --- |
| `hand` | `right_hand`, `left_hand` |
| `thumb_01` to `_03` | `right_hand_thumb_1` to `_3` |
| `index_01` to `_03`, and so on | `right_hand_index_1` to `_3`, and so on |
| `lowerarm` | `right_elbow` to `right_hand` |

Finger angles are spread, then curl at the three joints, in degrees; the axes for each finger are `curl` and `spread` in the head of
`hands.bin.gz`. `boneMatrices()` and `elbow()` in `moves.js` show how to use them; `elbow()` swings the elbow until the wrist is nearly straight.

## In the game

`data/weapons.js` adds one name, `WEAPONS`. The files in `js/` are for the lab and have names the site uses too (`clamp`, `M`).

```js
const gun = await WEAPONS.Carried.load(gl, "data/");          // skorpion*, poses.json, moves.json beside each other
gun.on((name, more, at) => { /* sound */ });

// each picture, where the game does the same for her
const now = gun.step(dt, { eye, yaw, pitch, floor });         // the middle of her eyes, where she aims, the floor under her
gun.lit({ lamps: herLamp, hues: herHue, around: probe.color });
gun.mask(matrix);                                             // into each lamp's depth picture, after hers
gun.draw({ block });                                          // after hers. The level follows from the size on screen
gun.haze({ block });                                          // flash and smoke, last

gun.gun.press(); gun.gun.release();                           // the trigger
gun.gun.aim = true; gun.gun.pace = 2;                         // 0 stand, 1 walk, 2 run
gun.gun.play("reload");                                       // picks the empty one by itself
```

`step` answers in the world: `right` and `left` with `wrist` (matrix), `fingers` (degrees) and `on`; `muzzle`, `way`, and `flash`
(`at`, `hue`, `reach` in the game's units) or null. `on` runs from 0, the arm is her own, to 1, the hand is on the gun; mix by it. In one hand
the left is 0 except in a clip, and both are 0 when the gun is in the holster.

A wrist's matrix has its middle in the wrist. **y** points out of the back of the hand and **z** to the thumb, on both hands. **x** points to the
elbow on the right hand and to the fingers on the left.

Clips: `reload`, `reload empty`, `reload kept` (instead of it with `gun.keep = true`: the empty magazine goes into the pocket), `cock`, `check`, `selector`, `stock out`, `stock in`, `draw`, `holster`, `dry`, `inspect`.
Idle, aim, walk, run, fire and recoil need no clip.

`gun.fresh` is how many rounds the next magazine has, or null for a full one. `gun.loaded` counts the shots left.
With the gun away, `gun.fill({ size, rounds, room })` lets her press `room` cartridges into a magazine, and `gun.leave()` ends that early.

Events: `shot`, `case out`, `bolt back`, `feeds`, `bolt forward`, `bolt stays back`, `dry click`, `safe`, `release`, `magazine out`,
`pouch`, `magazine touches`, `magazine in`, `magazine dropped`, `drops magazine`, `grab`, `round out`, `selector`, `stock struck`, `stock locks`, `stock freed`,
`stock latches`, `leaves holster`, `ready`, `holster touches`, `in holster`, `loads` for every cartridge pressed in, and `begins …` and `ends …` for each clip and for `filling`.

## Make it again

```sh
pip install numpy scipy pillow embreex
cd /tmp                                          # nothing is written here but caches
W=…/weapons/pipeline
python3 $W/poses.py       # hands on the gun, 12 s
python3 $W/hands.py       # gloves
python3 $W/bake.py quick  # shapes and pictures: a draft, 1 minute. Without quick: 64 rays, 3 minutes, up to 8 cores
python3 $W/facts.py       # skorpion.json with the rig
python3 $W/icons.py       # item pictures
python3 $W/pack.py        # weapons.js, after any change in js/
```

## Checks

```sh
node tests/moves.js       # rate, counts, events, nothing jumps, wrists, falling cases. No browser
node tests/lab.js         # every control, no errors, download. Needs PLAYWRIGHT and CHROME
node tests/pack.js        # weapons.js as the game uses it: z up, its lamps, its names, no broken points
node tests/cost.js        # milliseconds on the graphics card for each level
```
