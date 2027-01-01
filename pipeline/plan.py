"""Tell the page about its files: sizes, content stamps and a small preview.

Run it after changing anything in site/data by hand. mesh.py runs it itself.
"""

import hashlib
import json
import os
from pathlib import Path

from PIL import Image

site = Path(__file__).resolve().parents[1] / "site/data"
output = Path(os.environ.get("SPIRE_OUT") or site)
SMALL = 64
# What the first picture needs. The rest arrives while one looks around.
FIRST = ["mesh", "lighting", "fog", "figure", "preview", "sable-", "item-"]


def refresh():
    path = output / "city.json"
    plan = json.loads(path.read_text(encoding="utf8"))
    tiles = [output / name for _, name in plan["surfaces"]]
    tiles = [t if t.exists() else site / t.name for t in tiles]  # a draft may lack some
    sheet = Image.new("RGBA", (SMALL, SMALL * len(tiles)))
    for i, tile in enumerate(tiles):
        # The channels are unrelated, so alpha must not weigh the colours.
        bands = [b.resize((SMALL, SMALL), Image.BOX) for b in Image.open(tile).convert("RGBA").split()]
        sheet.paste(Image.merge("RGBA", bands), (0, i * SMALL))
    sheet.save(output / "preview.webp", quality=88, method=6, exact=True)
    files = plan["files"]
    files["preview"] = "preview.webp"
    files.update({f.name: f.name for kind in ("sable-*", "arms-*", "item-*") for f in sorted(site.glob(kind))})  # see sable.py, arms.py and shots.cjs
    names = [n for n in [*files.values(), *(n for _, n in plan["surfaces"])] if (output / n).exists()]
    plan["first"] = [k for first in FIRST for k in files if k == first or (first[-1] == "-" and k.startswith(first))]
    plan["sizes"] = {n: (output / n).stat().st_size for n in names}
    plan["stamps"] = {n: hashlib.sha256((output / n).read_bytes()).hexdigest()[:10] for n in names}
    # The same at half the width, for telephones. See small.py.
    small = [f for n in names if (f := output / "small" / n).exists()]
    plan["small"] = {f.name: [f.stat().st_size, hashlib.sha256(f.read_bytes()).hexdigest()[:10]] for f in small}
    plan.pop("bytes", None)
    path.write_text(json.dumps(plan, separators=(",", ":")), encoding="utf8")
    first = sum(plan["sizes"].get(files[k], 0) for k in plan["first"])
    print(f"{first / 1e6:.1f} MB before the first picture, {sum(plan['sizes'].values()) / 1e6:.1f} MB in all")


if __name__ == "__main__":
    refresh()
