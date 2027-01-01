"""The lab: a yard with every material of the city, built and baked by the city's own
pipeline, so what is seen there is what the game draws.

    BAKER=/tmp/bake.so python3 lab.py [rays]      # some seconds. Writes data/lab/
"""

import json
import os
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
os.environ["SPIRE_OUT"] = str(HERE.parent / "data/lab")
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE.parents[1] / "pipeline"), str(HERE)]

import mesh
import neon
import street
from mesh import *
from street import barrel, crate, lantern, rail, windows, wire

WALL = 8.0  # the wall with the samples stands here and faces negative y
BAY = 1.5
# name, texture, paint. The city's own paints.
BAYS = [
    ("brick", "brick", "96795e"),
    ("stone", "ashlar", "8b8273"),
    ("plaster", "render", "917967"),
    ("wood", "timber", "91603b"),
    ("iron", "iron", "494540"),
    ("red", "iron", "8b3325"),
    ("green", "iron", "355354"),
    ("tin", "tin", "62584a"),
    ("plate", "plate", "65635d"),
    ("bronze", "iron", "aa733b"),
    ("chrome", "chrome", "b9b6ae"),
    ("relief", "relief", "8b8273"),
    ("sign", "sign", "ffffff"),
    ("print", "print", "ffffff"),
    ("cloth", "canvas", "7d2a20"),
    ("glass", "pane", "8fa39a"),
]
LEFT = -4.0
places_ = {}


def bays():
    for i, (name, tex, col) in enumerate(BAYS):
        x = LEFT + BAY * (i + 0.5)
        uv = None
        behind = "render" if name != "print" else "brick"
        box(x, WALL + 0.35, 0, BAY, 0.5, 3.2, "786558", behind, skip="u")
        y = WALL + 0.1 if name == "print" else WALL
        if name not in ("print", "sign", "glass", "cloth"):
            box(x, WALL + 0.05, 0, BAY - 0.06, 0.1, 2.6, col, tex, skip="bu")
        elif name == "sign":
            panel(x, WALL, 0.9, 1.4, 0.7, col, tex, 0, (0.003, 0.003, 0.494, 0.119))
        elif name == "print":
            panel(x, y - 0.012, 0.8, 1.0, 1.0, col, tex, 0, (0.003, 0.003, 0.244, 0.244))
        elif name == "glass":
            panel(x, WALL - 0.02, 0.5, 1.2, 1.7, col, tex)
        else:
            panel(x, WALL - 0.02, 0.3, 1.3, 2.1, col, tex)
        places_[name] = [round(x, 3), round(y - 0.02 if name in ("cloth", "glass") else y, 3), 1.35, 0, -1]
    # One lamp close to the wall for every two bays, so its light rakes across.
    for i in range(0, len(BAYS) + 1, 2):
        x = LEFT + BAY * i
        beam((x, WALL, 2.35), (x, WALL - 0.5, 2.35), 0.04, 0.04, "494540")
        lantern(x, WALL - 0.5, 1.72, 4.4)


def floors():
    for x0, x1, tex, col in [(-5, 2, "paving", "91867a"), (2, 8, "flagstone", "9a9184"), (8, 14, "setts", "857d72"), (14, 21, "plate", "65635d")]:
        q((x0, -2, 0), (x1, -2, 0), (x1, WALL + 0.1, 0), (x0, WALL + 0.1, 0), col, tex, 0, (x0, -2, x1 - x0, WALL + 2.1))
        walk(x0, -1.9, x1, WALL, 0)
    box(8, 3, -0.6, 26, 10.2, 0.55, "494540", skip="t")
    # A basin with the canal's water in it, and a wall round it.
    q((-12, -2, -4), (-5, -2, -4), (-5, 8, -4), (-12, 8, -4), "6b6b5f", "render")
    for x, y, w, d in [(-12.2, 3, 0.4, 10), (-8.5, 8.2, 7, 0.4), (-8.5, -2.2, 7, 0.4)]:
        box(x, y, -4, w, d, 5, "8b8273", "ashlar")
    q((-5, -2, -4), (-5, 8, -4), (-5, 8, 0), (-5, -2, 0), "8b8273", "ashlar")
    # Steps to a landing.
    for k in range(6):
        box(22.2 + 0.32 * k, 3, 0, 0.34, 3, 0.17 * (k + 1), "918579", "render", skip="u")
    box(25.4, 3, 0, 3, 3, 1.02, "8b8273", "ashlar", skip="u")
    walk(21, 1.5, 22, 4.5, 0)
    q((21, 1.4, 0), (22.1, 1.4, 0), (22.1, 4.6, 0), (21, 4.6, 0), "91867a", "paving")
    walk(24, 1.5, 26.8, 4.5, 1.02)


def across():
    """The other side of the yard: windows of every kind, and what stands before them."""
    with group(8, -2, 0, pi):
        for i, (style, wide, n, m) in enumerate([
            (SASH + WALL_["brick"] + PANEL, 4.8, 2, 1), (TRIPLE + WALL_["render"], 4.6, 1, 1), (CASEMENT + WALL_["ashlar"], 4.6, 1, 1),
            (SHOP + WALL_["brick"] + SHOPS, 4.6, 1, 1), (GLASS + SHOPS, 4.6, 2, 1)]):
            x = -10 + 4.9 * i
            box(x, 0.3, 0, 4.9, 0.5, 3.6, "786558", "brick", skip="u")
            glazing(x, 0.03, 0, wide, 3.3, n, m, style, "96795e" if i < 4 else "ffffff", 0.5 if i in (1, 3) else 0)
            places_[["sash", "triple", "casement", "shop", "pane"][i]] = [round(8 - x, 3), -2.03, 1.35, 0, 1]
    for i, x in enumerate((-2.5, 2.4, 7.3, 12.2, 17.1)):
        lantern(x, -1.35, 0, 5.5, True) if i % 2 else lantern(x, -1.6, 2.1, 5)


def props():
    for x, y, yaw, kind in [(-2.6, 0.7, 0.2, "pair"), (0.4, 0.9, -0.3, "tower"), (3.4, 0.6, 0.1, "row"), (6.6, 0.9, 0.4, "barrels"), (10.4, 0.8, 0, "low"), (13.4, 0.9, -0.5, "pair")]:
        with group(x, y, 0, yaw):
            if kind == "pair":
                barrel(0, 0, 0)
                crate(0.12, -0.7, 0)
                crate(0.16, -0.69, 0.56, 0.58, 0.48, 0.49)
            elif kind == "tower":
                crate(0, 0, 0)
                crate(0.03, 0.02, 0.57, 0.55, 0.5, 0.43)
            elif kind == "row":
                for k in range(3):
                    crate(-0.8 + k * 0.8, 0, 0)
            elif kind == "barrels":
                for k in range(3):
                    barrel(-0.7 + k * 0.7, 0.1 * (k % 2), 0)
            else:
                crate(0, 0, 0, 0.86, 0.6, 0.42)
    crate(25.2, 3.2, 1.02)
    barrel(25.6, 2.2, 1.02)


def lights():
    wire((-4, 5.5, 3.6), (8, 4.5, 3.6), 0.4, bulbs=True)
    # Street lanterns beside the crates and barrels: near, low and from one side.
    for x, y in [(1.75, 2.1), (5.0, 1.9), (12.0, 1.9)]:
        lantern(x, y, 0, 5.5, True)
    with group(17.5, -1.7, 0, pi):
        neon.tubes(0, 0, 2.6, neon.WORDS[0], 0.4, 1)
    light((25, 3, 3.4), 7, 7.5, size=0.14)
    box(25, 3, 3.4, 0.3, 0.3, 0.2, "e4d47c", "pane", 6)


WALL_ = mesh.WALL
floors()
bays()
across()
found = []
for kind in ("barrel", "crate"):
    plain = globals()[kind]

    def noted(x, y, z, *size, _plain=plain, _kind=kind):
        found.append([_kind, *(round(v, 4) for v in world((x, y, z))), round(turned(), 5), *size])
        _plain(x, y, z, *size)

    globals()[kind] = noted
props()
lights()
# The renderer asks for four overflows. These are out of sight.
outfalls.extend([[-60, -60, -20, 0, 1]] * 4)
out = Path(os.environ["SPIRE_OUT"])


def tell():
    """What plan.py does, with the pictures and the preview the site has already."""
    site = HERE.parents[1] / "site/data"
    (out / "preview.webp").write_bytes((site / "preview.webp").read_bytes())
    plan = json.loads((out / "city.json").read_text())
    plan["files"]["preview"] = "preview.webp"
    del plan["files"]["figure"]
    (out / "city.json").write_text(json.dumps(plan, separators=(",", ":")))


mesh.refresh = tell
mesh.pack(0, int(sys.argv[1]) if len(sys.argv) > 1 else 24)
(out / "places.json").write_text(json.dumps(dict(bays=places_, props=found), separators=(",", ":")))
