"""Is the light right after a lamp went out or a crate is gone? The baker of the city is
asked for the lab yard once as it is, once without that lamp and once without that crate,
and each point of light is compared with what js/relight.js made of the map.

    BAKER=/tmp/bake.so python3 truth.py map0.png map1.png lamps     # numbers of the lights that are out
    BAKER=/tmp/bake.so python3 truth.py map0.png map1.png prop 3    # number of the prop that is gone

The maps are the light map before and after, read back from the page by tests/light.js."""

import ctypes
import gzip
import hashlib
import json
import os
import sys
import tempfile
from pathlib import Path

import numpy as np
from PIL import Image

LAB = Path(__file__).resolve().parents[1] / "data/lab"
UNIT = 390


def city(folder):
    plan = json.loads((folder / "city.json").read_text())["district"]
    n = plan["count"]
    raw = np.frombuffer(gzip.decompress((folder / "mesh.gz").read_bytes()), np.uint8)
    col = [(raw[k * 2 * n : k * 2 * n + n].astype(np.uint16) | raw[k * 2 * n + n : k * 2 * n + 2 * n].astype(np.uint16) << 8).view(np.int16) for k in range(20)]
    for k in (0, 1, 2, 12):
        col[k] = np.cumsum(col[k].astype(np.int64)).astype(np.int16)
    a, u, w, v = (np.stack(col[k : k + 3], 1).astype(np.float32) for k in (0, 3, 6, 9))
    p = np.stack([a, a + u, a + u + w + v, a + v], 1) / UNIT + np.float32([7.85, 11.55, 0])
    att = [raw[(40 + k) * n : (41 + k) * n] for k in range(7)]
    return plan, p, np.stack(col[12:16], 1).view(np.uint16).astype(int), np.stack(att[:3], 1), att[3] & 63, att[4] / 16.0


def bake(p, rect, tint, layer, emit, lights, gone=(), samples=24):
    # The same question gets the same answer, so it is asked once.
    told = hashlib.sha256(p.tobytes() + rect.tobytes() + repr((lights, list(gone), samples)).encode()).hexdigest()[:16]
    kept = Path(tempfile.gettempdir()) / f"lowtown-damage/truth-{told}.npz"
    if kept.exists():
        return tuple(np.load(kept)[k] for k in "abc")
    out = ask(p, rect, tint, layer, emit, lights, gone, samples)
    kept.parent.mkdir(exist_ok=True)
    np.savez(kept, a=out[0], b=out[1], c=out[2])
    return out


def ask(p, rect, tint, layer, emit, lights, gone, samples):
    n = len(p)
    data = np.zeros((n, 20), np.float32)
    data[:, :12] = p.reshape(n, 12)
    data[:, 12:15] = (tint / 255) ** 2 * 0.5
    glass = layer == 40
    data[glass, 12:15] = [0.05, 0.034, 0.024]
    data[glass, 15] = np.where(emit[glass] > 0, 7 * emit[glass], 2.4)
    data[~glass, 15] = np.where(emit[~glass] < 4.2, emit[~glass], 0)
    data[layer == 6, 16] = 0.34
    data[layer == 16, 16] = 1
    data[list(gone), 16] = 1  # lets everything through
    whole = data.view(np.int32)
    whole[:, 17:19] = rect[:, 2:]
    size = rect[:, 2] * rect[:, 3]
    whole[:, 19] = np.cumsum(size) - size
    lamps = np.array(lights, np.float32)
    direct, lit, way = (np.empty((size.sum(), 3), np.float32) for _ in range(3))
    lib = ctypes.CDLL(os.environ.get("BAKER", "./bake.so"))
    at = lambda x: ctypes.c_void_p(x.ctypes.data)
    lib.bake(n, at(data), len(lamps), at(lamps), at(direct), at(lit), at(way), samples)
    return lit, direct, whole[:, 19].copy()


if __name__ == "__main__":
    plan, p, rect, tint, layer, emit = city(LAB)
    maps = [(2 ** (np.asarray(Image.open(f).convert("RGB")) / 255 * 10.2) - 1) / 64 for f in sys.argv[1:3]]
    where = np.concatenate([(np.arange(y, y + h)[:, None] * maps[0].shape[1] + np.arange(x, x + w)).ravel() for x, y, w, h in rect])
    got = [m.reshape(-1, 3)[where] for m in maps]
    lights, gone, own = plan["lights"], [], []
    # The faces crates and barrels had in the mesh are no longer drawn, so their light does not count.
    for i, (kind, x, y, z, yaw, *size) in enumerate(json.loads((LAB / "places.json").read_text())["props"]):
        w, d, h = size or (0.71, 0.57, 0.56)
        q = p - np.float32([x, y, z])
        a, b = q[..., 0] * np.cos(yaw) + q[..., 1] * np.sin(yaw), q[..., 1] * np.cos(yaw) - q[..., 0] * np.sin(yaw)
        inside = (np.hypot(a, b) < 0.37) & (q[..., 2] > -0.02) & (q[..., 2] < 0.86) if kind == "barrel" else (abs(a) < w / 2 + 0.03) & (abs(b) < d / 2 + 0.08) & (q[..., 2] > -0.02) & (q[..., 2] < h + 0.035)
        mine = np.flatnonzero(inside.all(1) & np.isin(layer, [0, 4, 9]))
        own.extend(mine)
        if sys.argv[3] == "prop" and i == int(sys.argv[4]):
            gone = mine
    if sys.argv[3] == "prop":
        after = bake(p, rect, tint, layer, emit, lights, gone)
    else:
        out = {int(i) for i in sys.argv[4:]}
        after = bake(p, rect, tint, layer, emit, [l for i, l in enumerate(lights) if i not in out])
    before = bake(p, rect, tint, layer, emit, lights)
    lum = np.array([0.3, 0.55, 0.15])
    B, A, G0, G1 = before[0] @ lum, after[0] @ lum, got[0] @ lum, got[1] @ lum
    owner = np.repeat(np.arange(len(rect)), rect[:, 2] * rect[:, 3])
    near = ~np.isin(owner, own)
    code = lambda v: np.log2(1 + 64 * v) / 10.2 * 255
    m = near & (abs(code(B) - code(A)) > 8)
    ind = lambda r: (r[0] - r[1]) @ lum
    print("points where the light changed:", int(m.sum()), "of", int(near.sum()), "| buried or gone faces left out:", len(gone))
    print("the bake itself against its own second run, in steps of 255: median %.1f, 95%% %.1f" % tuple(np.percentile(abs(code(G0) - code(B))[m], [50, 95])))
    e = code(G1) - code(A)
    print("after the change against the true bake: median %.1f, mean %.1f, 5%% %.1f, 95%% %.1f, worst %.1f %.1f" % (np.median(abs(e[m])), e[m].mean(), *np.percentile(e[m], [5, 95]), e[m].min(), e[m].max()))
    print("change that was wanted, median %.1f steps; light left, true %.4f, made %.4f; before %.4f" % (np.median((code(A) - code(B))[m]), A[m].mean(), G1[m].mean(), B[m].mean()))
    still = near & (abs(code(B) - code(A)) < 1.5)
    print("points that should not change: worst 1%% off by %.1f steps" % np.percentile(abs(code(G1) - code(G0))[still], 99))
    gi = np.clip(B - A - (before[1] - after[1]) @ lum, -1, None)
    print("of the lamp's light, by way of other walls: %.3f of %.3f" % (gi[m].mean(), (B - A)[m].mean()))
