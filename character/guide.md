# Building a character

How to make a person for the game: from the sliders, from nothing, or from one
reference picture, with skin, hair, eyes and clothes in layers. Sable Marrow is
the worked example. `README.md` says how the game loads her, `research.md` where
the methods come from.

Rules that hold for everyone made here:

- Every character is a fictional adult. Do not fit the model to a real person's
  photograph, and do not build an upload for that.
- The body is one smooth surface without anatomy. The undergarments are part of
  the first layer and stay on.
- The interface shows names, numbers and labels only.

## Which way to go

| You want | Do this | Time goes into |
|---|---|---|
| One of many townspeople | `someone(seed)` in `js/character.js` | nothing |
| A person with a given look | the lab, then `c.save()` | the sliders |
| A main character from a picture | the pipeline, parts 2 to 7 | face, hair, clothes |

## 1. The parts of a person

A person is a plain object of settings. `DEFAULTS` in `js/character.js` lists all
of them, `PEOPLE` holds the ones that exist. Anything left out keeps its default.

```js
const c = createCharacter();
c.load(PEOPLE.Sable);
c.set({ melanin: 0.03, freckles: 0.4, freckleAt: { shoulders: 1, hands: 0.2 } });
c.blush({ cheeks: 1, ears: 0.6 }, 1.5);     // by place, over 1.5 seconds
const saved = c.save(); c.load(saved);
```

| Group | Settings | What it changes |
|---|---|---|
| Pigments | `melanin` 0.0008 to 0.39, `eu`, `blood`, `carotene`, `tan` | colour of the skin everywhere, and how far light travels in it |
| Years | `age` (0 is twenty, 1 is eighty), `sun`, `wrinkles`, `sagging`, `greying`, `lines` | lines, spots, thinner lips, larger ears, sagging, grey hair |
| Marks | `freckles`, `moles`, `sunspots`, `melasma`, `vitiligo`, `blemishes`, `bumps`, `scars`, `veins`, `circles` | drawn into the skin's pictures from `seed` |
| State | `air`, `wet`, `sweat`, `drops`, `mud`, `soot`, `pallor`, `cold`, `blushAt` | heat sheen, water, dirt, blood |
| Makeup | `makeup: { cheek, lip, shadow, liner, … }` | a layer over the skin, apart from her own blush |
| Eyes | `eyes: { left, right, rim, bloodshot, yellowing, … }` | iris from pigment, so albinism and odd eyes work |
| Hair | `hairMelanin`, `hairRed`, `grey`, `hair`, `brow`, `lashes` | hair and brows share the same two pigments |
| Shape | `face` (19 named controls), `modes` (22), `build`, `average`, `chest`, `legs`, `shoulders`, `foot` | the mesh |

`lines` is more or less of a line than the years bring, not the line itself.
Settings that change the skin's pictures repaint them. In the game that takes
about a second, one small tile a picture, so do not animate them.

### The lab

```
cd spire-web && python3 -m http.server 8931
```

Open `http://localhost:8931/character/index.html`. View, pose, light and every
setting above are in the panel. "Compare" puts her beside the earlier figure, or
the full shader beside the light one.

## 2. The body

The mesh and skeleton come from GNM Body, a parametric model by Google (Apache
2.0). It gives a smooth adult body, 64 joints and a face with 200 controls. It
does not give pictures for the skin, hair, clothes, toes, or corrections for bent
joints. Those are made here.

1. **Proportions.** Match the model's bone lengths to the game's skeleton first
   (`bodyfit2.py`), or every animation will be off by some centimetres.
2. **Outline.** Render the body in skin only, before any clothes, in the same
   view as the reference. Compare breadth and depth at each height and correct
   them as a smooth layer over the model (`shape.py`). Keep both sides alike.
3. **What the model smooths away.** Collar bones, the line of the ribs, knuckles
   and shins come back as millimetres along the surface (`sculpt.py`).
4. **Feet.** The model ends in a sock. `feet.py` models the front of the foot
   with five separate toes and nails and sews it on.
5. **Eyelids.** Closed, half closed and squinting shapes, kept off the eyeball
   (`blink.py`). Without them a blink cuts through the eye.
6. **Pictures of the skin.** `hi.py` and `maps.py` work out curvature, thickness,
   oil, sun, blood and pigment from the shape. No photograph is used.
7. **Cut down and pack.** `cut.py`, then `pack.py` write `data/body.gz`:
   15,100 points, 1.75 MB.

Check the bare first layer from the front, side and back, and in a walk, before
going on. Every error here is seen again in the clothes.

## 3. The face from one picture

A picture shows one view, so depth is always a guess. Work in this order:

1. **Camera.** Find the lens and the turn of the head from the eyes, ears, chin
   and nose. Fix it. All later comparisons use this one camera.
2. **Light.** Fit two or three lamps until shaded areas agree. A face under the
   wrong light looks like the wrong face.
3. **Named controls** (`face`, `modes`) for the large proportions.
4. **`sculpt`**: a list of soft pushes, `[x, y, z, size, right, up, ahead]` in
   metres and millimetres, mirrored. Sable has 26, for jaw, chin and
   lips. Aim at the outline and the corners of features, not at every pixel.
5. **`mouth`, `cleft`, `lidfold`, `brow`** and the ears (`earSet`).
6. **Look at it large, beside the picture, not over it.** An automatic fit to
   landmarks brought Sable's numbers down and made her look like someone else. It
   was undone. Small changes named by a person worked better.

What was reached for Sable: outline within 0.62 pixels and lips within 0.35 pixels
on average, in a picture 1024 pixels wide.

## 4. Skin

### Colour

Skin is not a painted colour. A table is worked out from what is in the skin:
melanin above, blood below, with the light followed at many wavelengths. The
shader reads it with melanin and blood at each point. So a blush on dark skin, a
pale scar or a tan come out right without extra colours.

To match a picture, change `melanin` first, then `blood`, then `carotene`. Judge
on the neck and the forearm, where there is little makeup.

### Light

- **Street** level: one pass, light wraps round curves by a table.
- **Full** level: light is kept apart from colour, spread over the screen by the
  distance the same table gives, then joined. Used in the lab and on the
  character screen.

### On top of the skin

Two lobes of reflection, one for oil and one for the surface. `air` above 21
degrees brings a sheen over the whole body and blood to cheeks, ears and nose; `drops` turns that into beads. `wet` lays a smooth film over it, darkens a
little and lets water run in lines that were traced down the mesh.

### Known limit

Dark skin is correct in colour against measurements, but its pictures are
too blotchy. Lower the unevenness of `maps.py` for high melanin first.

## 5. Eyes

An eyeball with a cornea that bends the view, an iris built from pigment and
fibres, and a pupil that answers to brightness (`nits`). `c.look.follow` is
`"you"`, `"ahead"`, `"around"` or `"point"`; the lids follow the gaze, and the
head turns when the eyes come near their limit. If she seems to look past the
camera, check the turn of the head before the eyes.

## 6. Hair

1. **A solid shape first.** Model the hair as locks: each a centre line with
   width and height (`hairmesh/sculpt.py`). Compare its outline with the picture. Too much
   volume at the crown reads as a hat.
2. **Loose locks** at temples and neck, as separate curves.
3. **Pack** (`lockframes.py`, `hairpack.py`): a frame along each of the 87 locks. The game grows
   hairs from those frames, 2,400 to 15,000 of them, over the solid shape.
4. **Movement.** Loose locks each hang on a soft spring, the bun moves as one.
5. **Far away** only the solid shape is drawn.
6. **Colour** comes from `hairMelanin` and `hairRed`. Dark hair in a picture is
   mostly shine: set the colour in shade, then the shine.

## 7. Clothes, layer by layer

### How the layers lie

| Layer | Pieces | Moves by |
|---|---|---|
| 0 | the body's own surface, hidden where something covers it well | bones |
| 1 | bra and briefs, always on, drawn only where nothing lies over them | bones |
| 2 | blouse, sleeves, cuffs, collar | bones |
| 3 | waistcoat, shoulder bands with piping | bones |
| 4 | underskirt, skirt, apron, its flap, hanging bands | live cloth |
| 5 | belt, straps, buckles, clasp | bones |
| 6 | boots, soles, laces, eyelets | bones |

Each layer is cut on top of the one beneath, with a gap of its own thickness. The
order of building is the order of dressing.

### Making a garment

1. **The dress form** (`tailor/form.py`). The body in its rest pose, with a
   distance field round it. `foundation` in `upper.py` laces the waist
   and lifts the front, as stays would. Outer clothes are cut on this laced form,
   the first layer on the body itself.
2. **Fitted pieces** (`upper.py`, `under.py`). Draw the edge of the piece as a
   function on the body, push the surface out, relax it so that it runs taut
   across hollows, and never let it nearer than its gap.
3. **Gathered pieces** (`sleeve.py`). Cut more cloth than the arm needs and let it
   settle, so the folds come from the extra length. Most of the look of a sleeve
   is there, not in the shader.
4. **Hanging pieces** (`lower.py`). A net of rows and columns, closed for a
   skirt, open for an apron. It holds where cloth is sewn on. The fine folds
   between the points of the net are added when it is drawn.
5. **Hard pieces** (`trims.py`, `boots.py`). Belt, buckles, buttons, soles.
   A belt follows the outline of everything beneath it plus its own thickness.
6. **Pack** (`packup.py`): weights from the body beneath, three levels
   of detail, and for every point the eight nearest points of the body with their
   shares. Those are what refit the clothes when the body changes. Writes
   `data/apothecary.gz`.
7. **Check** with `gapcheck.py` that no layer cuts another, then look at
   walk, run, crouch and a fast turn.

To put it in the wardrobe, add its name to `WARDROBE` in `js/garments.js`, its
cloth to `CLOTHS` and its seams to `CUTS` and `TAILORING` in `js/fabric.js`.

### Materials

One entry of `CLOTHS`:

```js
wool: { dye: [0.0016, 0.0014, 0.0014], rough: 0.78, weave: "twill", tile: 0.0230, depth: 0.00034,
        nap: 0.00045, shine: 0.0054, finish: "slub", tone: 1.15, relief: 0.0006, floats: 0.2 },
```

- `dye` is linear colour. Black cloth is about 0.0015, jet black about 0.00012.
  If black looks grey, lower `nap` and `shine` before the dye.
- `weave`, `tile` and `depth` are the threads. Close up the view is followed down
  into them, so threads hide and shade each other.
- `finish` is the larger pattern: damask, stripe, slub, waxed, melton, lawn, hide,
  calf. Give each garment another one, or an all-black costume reads as one piece.
- `metal: 1` for brass and bronze. Leather takes any `dye`.
- A costume can change the colour of each cloth in `costume.colour`.

### Embroidery

1. Draw or trace the lines as SVG (`tailor/trace.py` traces a strip of a picture).
2. Name the groups as in `garments/filigree.svg`.
3. `sew()` in `js/embroidery.js` lays single stitches along each line, with
   length, angle and small faults. `createMachine` draws them into a picture of
   height and thread direction.
4. The shader lights them as satin thread: bright across the thread, dark along
   it. That is what makes it look sewn and not printed.

### Weather

`wet` darkens cloth and leather, flattens the nap and adds a film; hair darkens
and shines. Wind is `[x, y]` in metres a second squared.

### Levels of detail

| Distance | Cloth | Triangles, costume |
|---|---|---|
| near | live | 76,600 |
| middle | the shape it hangs in, moved by bones | 22,300 |
| far | the same, coarser | 4,200 |

## 8. Into the game

- Pictures of the things: 512 × 512, clear ground, names and keys in
  `icons/things.js`.
- Check standing, both walks, jog, sprint, crouch, jump, sitting, aiming and each
  mix of clothes on and off.
- Check a flick of the camera and a sudden stop on the character screen.

## The pipeline

`pipeline/` holds the scripts as they were used for Sable. They are working
tools, not a finished product: numbers for her are written into them.

```
mkdir work && cp -r pipeline/* work/ && cd work && mkdir out dl
python3 -m venv env && env/bin/pip install numpy scipy numba pillow trimesh embreex \
  meshoptimizer scikit-image opencv-python-headless xatlas fast-simplification networkx
export WORK=. DATA=../data/ FIGURE=../../site/data/figure.gz
```

Put the GNM v4 model files in `dl/models/`. The order:

1. Body: `corr`, `bodyfit2`, `shape`, `hi`, `blink`, `chest`, `feet`, `cut`.
2. Hair: `hairmesh/run.sh`, `lockframes`, `hairpack`. Before the pictures of the
   skin, because hair shades the scalp.
3. Pictures of the skin: `maps 0`, `maps 1`, `maps 2`.
4. Clothes: `tailor/upper`, `sleeve`, `trims`, `under`, `boots`, `lower`.
5. Pack: `scripts/pack`, `tailor/packup`. After `upper`, which makes the laced form.

`light/` follows photons through skin
and `bio`, `table`, `export_bio` turn that into `data/biology.gz`, which is the
same for everyone. `cloth/build.sh` makes `js/solver.js`.

I have not run this order from an empty folder in one go. Some steps read files
that were made by hand along the way, such as the camera of the picture.

## How garments act on each other

`js/layers.js` says what each garment is and what a worn thing does to the cloth
beneath it. There is no rule for a belt in particular.

```js
Waistcoat: { layer: 2, sewn: "suit", stiff: 0.45 },
Apron: { layer: 4, sewn: "suit", stiff: 0.6, keeps: "width", tucked: 2 },
Belt: { layer: 8, stiff: 1, over: "suit", presses: { at: [1.152, 1.206], reach: [0.3, 0.36], deep: 0 } },
```

1. The pieces are cut close, as they lie when something holds them.
2. A sewn group has **slack**: her own width at the waist, which lacing takes
   away, and half of the hollow between chest and hips, which loose cloth
   bridges. `slackOf` works it out from the body it is worn on.
3. What presses takes slack away: all of it where it lies, less and less over
   its `reach`. `at` is for what goes round her, `line` for a strap along a path.
   A taut strap goes straight over a hollow, and the cloth comes in no further
   than to it. `firm` below 1 is for a coat that only lies over the rest.
4. The cloth does not become less. What has no room lies in folds: their depth
   comes from the length left over, they stand at right angles to what presses,
   and stiff cloth has fewer. They are drawn in the material, not in the mesh.
5. All layers move by one smooth rule, so none can go through another.
   Embroidered bands keep their width, buttons and brass move as one.

Something else over the suit, such as a strap, is one call. Nothing in the game
uses it yet:

```js
garments.over("strap", { layer: 9, over: "suit", presses: { line, closed: true, wide: 0.036, reach: [0.003, 0.05], deep: 0.005 } });
garments.over("strap", null);
```

Two states are on the card and she is between them: 1.1 s when something is put
on, 1.5 s when it is taken off. The live cloth keeps going: its rest shape
changes with it, and what each point lies on is handed over in the same time.
At rest this costs nothing. The state one change away is worked out while
nothing else happens, so the first picture of a change takes 3 to 9 ms more.

Round the waistcoat at its narrowest: 63 cm with the belt on and 83 without, at
the height of the belt itself 70 and 84. With the belt on every piece lies where
it did before there was any slack.

## What comes next for the clothes

Asked for, not built:

- **Clothes that fit any body by themselves.** Refitting works today for changes
  of build on this mesh, by the eight nearest points. Larger bodies need the cut
  worked out anew: a garment stored as edges, ease and seams on the body's own
  surface, not as finished points, then settled as cloth once for each body.
- Mud and dirt on cloth, and a colour of its own for each garment.
