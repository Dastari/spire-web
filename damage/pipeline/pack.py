"""The scripts in js/ as one file that adds a single name, DAMAGE, to the page, with the
table of crates and barrels and the places of the sounds in it.

    python3 pack.py            # damage/data/damage.js, for the lab with ?packed and the tests
    python3 pack.py site       # into the game: site/js/damage.js, site/data/hits.mp3 and its credits
"""

import json
import re
import shutil
import sys
from pathlib import Path

here = Path(__file__).resolve().parents[1]
PARTS = ("space", "city", "scars", "marks", "bits", "bodies", "props", "things", "relight", "lamps", "damage")

body = "\n".join((here / f"js/{n}.js").read_text(encoding="utf8").replace('"use strict";\n', "").strip() for n in PARTS)
# What only the lab may set.
body = re.sub(r'^const DEBUG = .*$', 'const DEBUG = "";', body, flags=re.M)
assert "typeof lab" not in body and "</script" not in body
props = json.loads((here / "data/props.json").read_text())
sounds = json.loads((here / "sounds/hits.json").read_text())
short = lambda v: json.dumps(v, separators=(",", ":"))
text = (
    "// What shots do to the city: marks, crates and barrels, lamps. Put together by\n"
    "// damage/pipeline/pack.py from damage/js, so change it there and not here.\n"
    f'"use strict";\nconst DAMAGE = (() => {{\n{body}\nreturn Object.assign(DAMAGE, {{ props: {short(props)}, sounds: {short(sounds)} }});\n}})();\n'
)
out = here / "data/damage.js"
if "site" in sys.argv[1:]:
    site = here.parent / "site"
    out = site / "js/damage.js"
    shutil.copyfile(here / "sounds/hits.mp3", site / "data/hits.mp3")
    shutil.copyfile(here / "sounds/CREDITS.txt", site / "data/CREDITS-hits.txt")
out.write_text(text, encoding="utf8")
print(out, len(text) // 1024, "KB,", len(props), "crates and barrels")
