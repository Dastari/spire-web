"""Where the crates and barrels of the city stand: data/props.json. The city is built
once more by its own pipeline, without any bake (half a minute), and every call of
street.crate and street.barrel is written down. Each is then looked up in the baked
mesh, so the table is known to fit the light that is there.

    BAKER=/tmp/bake.so python3 props.py
"""

import json
import sys
from pathlib import Path

import numpy as np

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path[:0] = [str(HERE.parents[1] / "pipeline"), str(HERE.parent / "tests")]

import mesh
import street
import truth

found = []


def noted(kind, make):
    def call(x, y, z, *size, **more):
        found.append([kind, *(round(float(v), 4) for v in mesh.world((x, y, z))), round(mesh.turned(), 5), *size])
        make(x, y, z, *size, **more)
    return call


own = {kind: noted(kind, getattr(street, kind)) for kind in ("crate", "barrel")}
for kind, call in own.items():
    setattr(street, kind, call)
import arcade
import district
import ward

for module in (arcade, ward, district):
    for kind, call in own.items():
        if hasattr(module, kind):
            setattr(module, kind, call)
district.build()

_, p, _, tint, layer, _ = truth.city(HERE.parents[1] / "site/data")
kept = []
for kind, x, y, z, yaw, *size in found:
    w, d, h = size or (0.71, 0.57, 0.56)
    q = p - np.float32([x, y, z])
    a, b = q[..., 0] * np.cos(yaw) + q[..., 1] * np.sin(yaw), q[..., 1] * np.cos(yaw) - q[..., 0] * np.sin(yaw)
    inside = (np.hypot(a, b) < 0.37) & (q[..., 2] > -0.02) & (q[..., 2] < 0.86) if kind == "barrel" else (abs(a) < w / 2 + 0.03) & (abs(b) < d / 2 + 0.08) & (q[..., 2] > -0.02) & (q[..., 2] < h + 0.035)
    n = int((inside.all(1) & np.isin(layer, [0, 4, 9])).sum())
    if n < (60 if kind == "crate" else 100):
        print("not in the baked mesh:", kind, x, y, z, n)
        continue
    kept.append([kind, x, y, z, yaw, *size])
(HERE.parent / "data/props.json").write_text(json.dumps(kept, separators=(",", ":")))
print(len(kept), "of", len(found), "crates and barrels stand in the baked mesh")
