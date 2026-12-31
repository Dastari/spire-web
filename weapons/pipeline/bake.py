"""Packs, bakes and paints. Writes data/skorpion.bin.gz and the pictures.

    python3 bake.py [quick]

Three pictures for each of the two sheets, gun and ammo: colour, surface
(occlusion, roughness, metal) and height."""
import json
import gzip
import hashlib
import os
import pickle
import re
import subprocess
import sys
import time
from concurrent.futures import ProcessPoolExecutor, ThreadPoolExecutor

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

import ammo
import paint
import skorpion
from shapes import unit

HERE = os.path.dirname(os.path.abspath(__file__))
DATA = os.path.join(HERE, "..", "data")
SHEETS = {"gun": (2048, ["gun"]), "ammo": (2048, ["mag20", "mag10", "round", "case", "box"])}
WEIGHT = {"round": 2.6, "case": 2.6, "box": 0.95, "mag20": 1.0, "mag10": 1.0, "gun": 1.0}
GUTTER = 3


def models():
    out = {}
    for lod in range(3):
        out["gun", lod] = skorpion.build(lod).patches
        for w in SHEETS["ammo"][1]:
            out[w, lod] = ammo.build(lod, w).patches
    return out


base = lambda n: re.sub(r"\d+$", "", n)


def pack(size, charts):
    """charts: list of (w mm, h mm, weight). Finds the largest scale that fits."""
    from rectpack import newPacker, MaxRectsBssf, PackingMode, PackingBin, SORT_AREA

    def attempt(k):
        p = newPacker(mode=PackingMode.Offline, bin_algo=PackingBin.BNF, pack_algo=MaxRectsBssf, sort_algo=SORT_AREA, rotation=False)
        for i, (w, h, g) in enumerate(charts):
            p.add_rect(int(np.ceil(w * g * k)) + 1 + 2 * GUTTER, int(np.ceil(h * g * k)) + 1 + 2 * GUTTER, i)
        p.add_bin(size, size)
        p.pack()
        r = p.rect_list()
        return {q[5]: (q[1] + GUTTER, q[2] + GUTTER) for q in r} if len(r) == len(charts) else None

    lo, hi, best = 1.0, 12.0, None
    for _ in range(9):
        k = (lo + hi) / 2
        r = attempt(k)
        if r:
            lo, best = k, (k, r)
        else:
            hi = k
    return best


def layout(parts, sheet):
    """Gives every corner a place in the sheet. Lower levels share the charts of
    the closest patch with the same name; the short magazine uses the long one's."""
    size, names = SHEETS[sheet]
    charts, owner = [], []
    for w in names:
        if w == "mag10":
            continue
        for i, p in enumerate(parts[w, 0]):
            lo, hi = p.UV.min(0), p.UV.max(0)
            charts.append((*(hi - lo), p.weight * WEIGHT[w]))
            owner.append((w, i, lo, hi))
    k, spot = pack(size, charts)
    print(f"{sheet}: {len(charts)} charts, {k:.2f} pixels to the millimetre")
    place = {}
    for c, (w, i, lo, hi) in enumerate(owner):
        place[w, i] = (np.array(spot[c], float) + 0.5, k * charts[c][2], lo, hi)
    for w in names:
        for lod in range(3):
            home = "mag20" if w == "mag10" else w
            ref = parts[home, 0]
            for i, p in enumerate(parts[w, lod]):
                j = i
                if lod or w == "mag10":
                    same = [q for q, r in enumerate(ref) if base(r.name) == base(p.name)] or [q for q, r in enumerate(ref) if r.mat == p.mat]
                    j = min(same, key=lambda q: np.linalg.norm(ref[q].P.mean(0) - p.P.mean(0)))
                at, s, lo, hi = place[home, j]
                uv = p.UV
                if lod:
                    a, b = p.UV.min(0), p.UV.max(0)
                    uv = lo + (p.UV - a) / np.maximum(1e-6, b - a) * (hi - lo)
                elif w == "mag10":
                    uv = np.clip(p.UV, lo, hi)
                p.px = at + (uv - lo) * s
    return size, k, [(w, i) for w, i, _, _ in owner]


def raster(size, tris):
    """For every pixel: which triangle, and where in it."""
    who = np.full((size, size), -1, np.int32)
    bary = np.zeros((size, size, 2), np.float32)
    a, b, c = tris[:, 0], tris[:, 1], tris[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (b[:, 1] - a[:, 1]) * (c[:, 0] - a[:, 0])
    lo = np.maximum(0, np.floor(tris.min(1) - 0.5)).astype(int)
    hi = np.minimum(size - 1, np.ceil(tris.max(1) + 0.5)).astype(int)
    for i in np.flatnonzero(np.abs(det) > 1e-9):
        x0, y0 = lo[i]
        x1, y1 = hi[i]
        X, Y = np.meshgrid(np.arange(x0, x1 + 1), np.arange(y0, y1 + 1))
        px, py = X - a[i, 0], Y - a[i, 1]
        u = (px * (c[i, 1] - a[i, 1]) - py * (c[i, 0] - a[i, 0])) / det[i]
        v = (py * (b[i, 0] - a[i, 0]) - px * (b[i, 1] - a[i, 1])) / det[i]
        e = 0.6 / max(1.0, np.sqrt(abs(det[i])))
        ok = (u >= -e) & (v >= -e) & (u + v <= 1 + e)
        q = ok & (who[y0:y1 + 1, x0:x1 + 1] < 0)
        who[y0:y1 + 1, x0:x1 + 1][q] = i
        bary[y0:y1 + 1, x0:x1 + 1][q] = np.stack([u, v], -1)[q]
    return who, bary


# ------------------------------------------------------------ rays
def _rays(job):
    from embreex import rtcore_scene as rtcs
    from embreex.mesh_construction import TriangleMesh
    solid, own, P, N, reach, count, seed = job
    rng = np.random.default_rng(seed)
    scene = rtcs.EmbreeScene()
    TriangleMesh(scene, solid.astype(np.float32))
    me = rtcs.EmbreeScene()
    TriangleMesh(me, own.astype(np.float32))
    t = unit(np.cross(N, np.where(np.abs(N[:, 2:3]) < 0.9, [0, 0, 1.0], [0, 1.0, 0])))
    b = np.cross(N, t)
    ao, edge, away = np.zeros(len(P)), np.zeros(len(P)), np.zeros(len(P))
    turn = rng.random(len(P)) * 2 * np.pi
    for i in range(count):
        r, a = np.sqrt((i + 0.5) / count), i * 2.39996 + turn
        d = t * (r * np.cos(a))[:, None] + b * (r * np.sin(a))[:, None] + N * np.sqrt(1 - r * r)
        z = scene.run((P + N * 0.04).astype(np.float32), d.astype(np.float32), output=1)["tfar"]
        ao += np.clip(1 - z / reach, 0, 1) ** 0.6 * (z < reach)
        away += z > 400
    k = max(8, count // 3)
    for i in range(k):
        a = i * 2 * np.pi / k + turn
        d = t * np.cos(a)[:, None] + b * np.sin(a)[:, None] - N * 0.22
        z = me.run((P - N * 0.05).astype(np.float32), unit(d).astype(np.float32), output=1)["tfar"]
        edge += np.clip(1 - z / 1.5, 0, 1)
    # inside a closed housing nothing gets in, however far the walls are
    return (1 - ao / count) * np.clip(away / count / 0.14, 0, 1) ** 0.8, edge / k


SEES = {"frame": ("frame", "rear sight", "bolt catch", "mag button"), "bolt": ("frame", "bolt", "rear sight"), "spring": ("frame", "bolt"), "stock": ("stock",), "round": ("round",), "case": ("case",),
        "sleeve": ("sleeve",), "tray": ("tray",), "mag": ("mag",), "follower": ("mag", "follower")}


def light(jobs_in, count, pool):
    """Occlusion and edges for a list of (parts, node, P, N)."""
    jobs, back = [], []
    for n, (parts, node, P, N) in enumerate(jobs_in):
        see = SEES.get(node, ("frame", node))
        solid = np.concatenate([p.P[p.T] for p in parts if p.node in see])
        own = np.concatenate([p.P[p.T] for p in parts if p.node == node])
        for a in range(0, len(P), 60000):
            jobs.append((solid, own, P[a:a + 60000], N[a:a + 60000], 26.0, count, a + n))
            back.append(n)
    out = [[] for _ in jobs_in]
    for n, r in zip(back, pool.map(_rays, jobs)):
        out[n].append(r)
    return [tuple(np.concatenate(q) for q in zip(*r)) for r in out]


def rays(parts, patches, owners, pid, xs, ys, pos, nor, size, st, full, quick):
    half = np.flatnonzero((ys % 2 == 0) & (xs % 2 == 0)) if not quick else np.flatnonzero((ys % 4 == 0) & (xs % 4 == 0))
    node = np.array([p.node for p in patches])
    part = np.array([w for w, _ in owners])
    keys = sorted({(a, b) for a, b in zip(part, node)})
    jobs, sel = [], []
    for a, b in keys:
        m = half[(part[pid[half]] == a) & (node[pid[half]] == b)]
        if len(m):
            jobs.append((parts[a, 0], b, pos[m].astype(float), nor[m].astype(float)))
            sel.append(m)
    ao_s, edge_s = np.zeros((size // st, size // st), np.float32), np.zeros((size // st, size // st), np.float32)
    seen = np.zeros_like(ao_s, bool)
    with ProcessPoolExecutor(4) as pool:
        lit = light(jobs, 24 if quick else 64, pool)
    for m, (a, e) in zip(sel, lit):
        ao_s[ys[m] // st, xs[m] // st], edge_s[ys[m] // st, xs[m] // st], seen[ys[m] // st, xs[m] // st] = a, e, True
    near = distance_transform_edt(~seen, return_distances=False, return_indices=True)
    grow = lambda q: zoom(q[tuple(near)], st, order=1, grid_mode=True, mode="nearest")
    return np.clip(grow(ao_s), 0, 1)[full], np.clip(grow(edge_s), 0, 1)[full]


def sheet(name, quick=False):
    """One sheet, start to end. Returns where the corners went."""
    t0 = time.time()
    parts = {k: v for k, v in models().items() if k[0] in SHEETS[name][1]}
    size, k, owners = layout(parts, name)
    patches = [parts[w, 0][i] for w, i in owners]
    tris, P, N, who_patch = [], [], [], []
    for i, p in enumerate(patches):
        tris.append(p.px[p.T])
        P.append(p.P[p.T])
        N.append(p.N[p.T])
        who_patch.append(np.full(len(p.T), i))
    tris, P, N, who_patch = map(np.concatenate, (tris, P, N, who_patch))
    # shape work is kept, so that painting again is quick
    key = hashlib.md5(b"".join(np.round(q, 3).astype(np.float32).tobytes() for q in (tris, P, N)) + bytes([quick, 2])).hexdigest()
    kept = f"/tmp/skorpion-{name}-{key[:12]}.npz"
    old = np.load(kept) if os.path.exists(kept) else None
    who, bary = (old["who"], old["bary"]) if old else raster(size, tris)
    full = who >= 0
    print(f"{name}: raster {time.time() - t0:.0f} s, {full.mean():.0%} used")
    ys, xs = np.nonzero(full)
    tri = who[full]
    w = np.c_[1 - bary[full].sum(1), bary[full]]
    pos = np.einsum("nk,nkj->nj", w, P[tri]).astype(np.float32)
    nor = unit(np.einsum("nk,nkj->nj", w, N[tri])).astype(np.float32)
    pid = who_patch[tri]
    # rays at half size
    st = 4 if quick else 2
    if old:
        ao, edge = old['ao'], old['edge']
    else:
        ao, edge = rays(parts, patches, owners, pid, xs, ys, pos, nor, size, st, full, quick)
        np.savez(kept, who=who, bary=bary, ao=ao, edge=edge)
    print(f"{name}: rays {time.time() - t0:.0f} s")
    part = np.array([w for w, _ in owners])
    ctx = paint.Sheet(size, k, patches, part, pid, xs, ys, full, pos, nor, ao, edge)
    colour, rough, metal, height = ctx.paint()
    ao = np.clip(ao * ctx.shade, 0, 1)
    near = distance_transform_edt(~full, return_distances=False, return_indices=True)

    def image(v):
        im = np.zeros((size, size) + v.shape[1:], np.float32)
        im[full] = v
        return im[tuple(near)]
    srgb = lambda c: np.where(c < 0.0031308, c * 12.92, 1.055 * np.maximum(c, 1e-6) ** (1 / 2.4) - 0.055)
    to = lambda q: (np.clip(q, 0, 1) * 255 + 0.5).astype(np.uint8)
    out = {"colour": Image.fromarray(to(srgb(image(colour)))), "surface": Image.fromarray(to(np.stack([image(ao), image(rough), image(metal)], -1))), "height": Image.fromarray(to(image(height) / paint.DEEP * 0.5 + 0.5))}
    for q, im in out.items():
        im.save(os.path.join(DATA, f"skorpion-{name}-{q}.webp"), quality={"colour": 90, "surface": 90, "height": 95}[q], method=6 if not quick else 2)
    print(f"{name}: painted {time.time() - t0:.0f} s")
    return size, k, {q: [p.px for p in v] for q, v in parts.items()}


# ------------------------------------------------------------ the file
MATS = ["blued", "milled", "inside", "pin", "barrel", "bore", "wood", "wire", "bright", "spring", "mag", "brass", "copper", "primer", "soot", "card"]


def octa(n):
    n = n / np.abs(n).sum(1, keepdims=True)
    f = np.where(n[:, 2:] < 0, (1 - np.abs(n[:, 1::-1])) * np.where(n[:, :2] >= 0, 1, -1), n[:, :2])
    return np.round(np.clip(f, -1, 1) * 127).astype(np.int8)


def write(parts, sheets):
    """One block of corners (16 bytes: place 3 x int16, material, bit, picture
    2 x uint16, normal 2 x int8, spare 2) and one of triangles (uint16) for each
    part, level and node."""
    verts, faces, head, at_v, at_f = [], [], [], 0, 0
    for (w, lod), ps in parts.items():
        size = sheets["gun" if w == "gun" else "ammo"][0]
        for node in dict.fromkeys(p.node for p in ps):
            q = [p for p in ps if p.node == node]
            P = np.concatenate([p.P for p in q])
            lo, hi = P.min(0), P.max(0)
            mid, r = (lo + hi) / 2, max(1e-3, float((hi - lo).max() / 2))
            v = np.zeros(len(P), np.dtype([("p", "<i2", 3), ("m", "u1"), ("s", "u1"), ("u", "<u2", 2), ("n", "i1", 2), ("x", "u1", 2)]))
            v["p"] = np.round((P - mid) / r * 32767)
            v["m"] = np.concatenate([np.full(len(p.P), MATS.index(p.mat)) for p in q])
            v["u"] = np.round(np.clip((np.concatenate([p.px for p in q]) + 0.5) / size, 0, 1) * 65535)
            v["n"] = octa(np.concatenate([p.N for p in q]))
            o, T = 0, []
            for p in q:
                T.append(p.T + o)
                o += len(p.P)
            T = np.concatenate(T)
            assert o < 65536
            # neighbours next to each other: packs smaller, draws faster
            T = T[np.argsort(T.min(1), kind="stable")]
            head.append(dict(part=w, lod=lod, node=node, sheet="gun" if w == "gun" else "ammo", mid=np.round(mid / 1000, 7).tolist(), r=round(r / 1000, 8), verts=[at_v, len(v)], tris=[at_f, len(T)]))
            verts.append(v)
            faces.append(T.astype("<u2"))
            at_v += len(v)
            at_f += len(T)
    V, F = np.concatenate(verts), np.concatenate(faces)
    # bytes of a kind together, for the packer
    planes = b"".join(V[c].tobytes() for c in ("p", "m", "s", "u", "n", "x"))
    delta = np.diff(np.r_[0, F.ravel().astype(int)]).astype("<i2")
    info = json.dumps(dict(verts=len(V), tris=len(F), mats=MATS, parts=head, sheets={k: dict(size=s, scale=round(q, 4)) for k, (s, q) in sheets.items()}, deep=paint.DEEP / 1000), separators=(",", ":")).encode()
    info += b" " * (-len(info) % 4)
    blob = len(info).to_bytes(4, "little") + info + planes + delta.tobytes()
    with open(os.path.join(DATA, "skorpion.bin.gz"), "wb") as f:
        f.write(gzip.compress(blob, 9, mtime=0))
    n = {}
    for h in head:
        n[h["part"], h["lod"]] = n.get((h["part"], h["lod"]), 0) + h["tris"][1]
    print({f"{a} {b}": c for (a, b), c in n.items()})


if __name__ == "__main__":
    quick = "quick" in sys.argv
    os.makedirs(DATA, exist_ok=True)
    if "sheet" in sys.argv:
        n = sys.argv[sys.argv.index("sheet") + 1]
        pickle.dump(sheet(n, quick), open(f"/tmp/skorpion-{n}.pkl", "wb"))
        sys.exit()
    parts, sheets = models(), {}
    with ThreadPoolExecutor(2) as two:  # each sheet in a process of its own
        jobs = {n: two.submit(lambda n: subprocess.run([sys.executable, __file__, "sheet", n] + (["quick"] if quick else []), check=True), n) for n in SHEETS}
        for n, j in jobs.items():
            j.result()
            size, k, px = pickle.load(open(f"/tmp/skorpion-{n}.pkl", "rb"))
            sheets[n] = (size, k)
            for q, v in px.items():
                for p, u in zip(parts[q], v):
                    p.px = u
    write(parts, sheets)
    for f in sorted(os.listdir(DATA)):
        print(f"{os.path.getsize(os.path.join(DATA, f)) / 1024:8.0f} KB  {f}")
