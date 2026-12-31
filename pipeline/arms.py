"""Bring the gun into the site: its programs as one script, its files next to the city's.

Its programs are plain scripts in weapons/js, made and tested there. Here they go
into one that adds a single name, WEAPONS, and that asks the city for its files, so
they carry a stamp and also work in the single file that opens from disk.

    python3 pipeline/arms.py
"""

import json
import re
import shutil
from pathlib import Path

import plan

root = Path(__file__).resolve().parents[1]
source, site = root / "weapons", root / "site"
PARTS = ("space", "skorpion", "moves", "air", "carried")
NAMES = "V, Q, M, Handling, Falling, elbow, Carried"
FILES = ["skorpion.bin.gz", "hands.bin.gz", "skorpion.json", "poses.json", "moves.json"] + [
    f"skorpion-{s}-{k}.webp" for s in ("gun", "ammo") for k in ("colour", "surface", "height")
]
ASK = """/** The city's own files, blobs or base64 text, given as an answer from the web. */
const fetch = async (name) => {
  const file = await district["arms-" + name];
  return new Response(file instanceof Blob ? file : Uint8Array.from(atob(file), (c) => c.charCodeAt(0)));
};"""

body = "\n".join((source / f"js/{n}.js").read_text(encoding="utf8").replace('"use strict";\n', "").strip() for n in PARTS)
assert "</script" not in body
# Where each sound lies in gun.mp3, if they are there: name: [[start, length], ...].
sounds = source / "sounds/gun.json"
cuts = "null"
if sounds.exists():
    cuts = json.loads(sounds.read_text(encoding="utf8"))
    # The other three shots are of a second gun. In one burst the two would be heard apart.
    cuts["shot"] = [cuts["shot"][0], cuts["shot"][2]]
    cuts = json.dumps(cuts, separators=(",", ":"))
    shutil.copyfile(source / "sounds/gun.mp3", site / "data/gun.mp3")
    shutil.copyfile(source / "sounds/CREDITS.txt", site / "data/CREDITS-gun.txt")
(site / "js/weapons.js").write_text(
    f"// The Škorpion vz. 61: model, materials, movements. Put together by pipeline/arms.py\n// from weapons/js, so change it there and not here.\nconst WEAPONS = (() => {{\n{ASK}\n{body}\nreturn {{ {NAMES}, sounds: {cuts} }};\n}})();\n",
    encoding="utf8",
)
for name in FILES:
    to = site / f"data/arms-{name}"
    if name.endswith(".json"):
        to.write_text(json.dumps(json.loads((source / "data" / name).read_text(encoding="utf8")), separators=(",", ":"), ensure_ascii=False), encoding="utf8")
    else:
        shutil.copyfile(source / "data" / name, to)
# Its pictures go to the others, between two marks.
icons = site / "ui/icons.js"
text = icons.read_text(encoding="utf8")
first, last = "  // from weapons/data/icons.js, by pipeline/arms.py", "  // to here"
made = (source / "data/icons.js").read_text(encoding="utf8")
for name in ("THINGS", "MARKS"):
    own = re.search(rf"const ARMS_{name} = \{{\n(.*?)\n\}};", made, re.S)[1]
    at = text.index(f"const {name} = {{\n") + len(f"const {name} = {{\n")
    if text.startswith(first, at):
        text = text[:at] + text[text.index(last + "\n", at) + len(last) + 1 :]
    text = text[:at] + f"{first}\n{own}\n{last}\n" + text[at:]
icons.write_text(text, encoding="utf8")
print((site / "js/weapons.js").stat().st_size // 1024, "KB of script,", sum((site / f"data/arms-{n}").stat().st_size for n in FILES) // 1024, "KB of files")
plan.refresh()
