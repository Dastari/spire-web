"""Tileable surface colour and relief, generated at the same coordinates.

Every layer is S x S RGBA. For materials RGB is a light, near-neutral albedo
(the renderer multiplies it by a face tint) and A is height for parallax
mapping. Foliage and furniture use A as coverage, rooms use it as an emissive
mask and grime holds four unrelated wear masks. All generation is local and
seeded, and everything that tiles is built on wrapped coordinates.
"""

import io
import base64
from PIL import Image, ImageDraw, ImageFont
import numpy as np
from scipy.ndimage import (
    gaussian_filter,
    map_coordinates,
    distance_transform_edt,
)
from scipy.spatial import cKDTree

# Name, metres across, metres high, relief in metres, dry roughness, metallic fraction
materials = [
    ("iron", 2, 2, 0.012, 0.43, 0.64),
    ("paving", 3.5, 3.5, 0.055, 0.55, 0),
    ("brick", 3, 3, 0.045, 0.83, 0),
    ("render", 3, 3, 0.022, 0.77, 0),
    ("timber", 2, 2, 0.022, 0.64, 0),
    ("tin", 2, 2, 0.04, 0.48, 0.47),
    ("canvas", 1, 1, 0.012, 0.88, 0),
    ("pane", 1, 1, 0.002, 0.2, 0.1),
    ("sign", 1, 1, 0.003, 0.4, 0.25),
    ("print", 1, 1, 0.001, 0.8, 0),
    ("chrome", 2, 2, 0.006, 0.16, 1.0),
    ("ashlar", 3, 3, 0.05, 0.72, 0),
    ("terrazzo", 4, 4, 0.006, 0.18, 0),
    ("relief", 2, 2, 0.09, 0.6, 0.25),
    ("plate", 1, 1, 0.012, 0.4, 0.8),
    ("setts", 2, 2, 0.06, 0.6, 0),
    ("foliage", 1, 1, 0, 0.7, 0),
    ("rooms", 1, 1, 0, 0.8, 0),
    ("furniture", 1, 1, 0, 0.7, 0),
    ("grime", 4, 4, 0, 1, 0),
    ("banner", 2, 4, 0.02, 0.85, 0),
]
S = 1024
PY, PX = np.indices((S, S)).astype(np.float32)
rng = np.random.default_rng(44)


# ---------------------------------------------------------------- toolbox


def sat(a):
    return np.clip(a, 0, 1)


def smooth(a, b, x):
    t = sat((x - a) / (b - a))
    return t * t * (3 - 2 * t)


def col(h):
    return np.array([int(h[i : i + 2], 16) for i in (0, 2, 4)], np.float32) / 255


def mix(a, b, t):
    t = np.asarray(t, np.float32)[..., None]
    return a * (1 - t) + np.asarray(b, np.float32) * t


def lum(rgb):
    return rgb[..., 0] * 0.2126 + rgb[..., 1] * 0.7152 + rgb[..., 2] * 0.0722


def noise(lo, hi=None, beta=1.0, sx=1.0, sy=1.0):
    """Periodic band-limited noise with unit deviation, in cycles per tile.

    sx and sy stretch the features along that axis."""
    fx = np.fft.rfftfreq(S, 1 / S)[None, :] * sx
    fy = np.fft.fftfreq(S, 1 / S)[:, None] * sy
    f = np.sqrt(fx * fx + fy * fy)
    f[0, 0] = 1e9
    hi = hi or S / 2
    amp = (
        np.maximum(f, 0.5) ** -beta
        * smooth(lo * 0.6, lo, f)
        * (1 - smooth(hi, hi * 1.5, f))
    )
    amp[0, 0] = 0
    n = np.fft.irfft2(np.fft.rfft2(rng.standard_normal((S, S))) * amp, s=(S, S))
    return (n / (n.std() + 1e-12)).astype(np.float32)


def blur(a, s):
    return gaussian_filter(a, s, mode="wrap")


def sample(a, x, y, order=1):
    return map_coordinates(a, [y, x], order=order, mode="grid-wrap")


def worley(count, jitter=1.0, x=None, y=None):
    """Distances to the two nearest of count*count wrapped feature points."""
    cell = S / count
    g = np.indices((count, count)).reshape(2, -1).T
    pts = (g + 0.5 + (rng.random((len(g), 2)) - 0.5) * jitter) * cell % S
    tree = cKDTree(pts, boxsize=S)
    x = PX if x is None else x
    y = PY if y is None else y
    q = np.stack([y.ravel() % S, x.ravel() % S], 1)
    q[q >= S] = 0
    d, i = tree.query(q, k=2, workers=-1)
    d = d.reshape(S, S, 2).astype(np.float32)
    return d[..., 0], d[..., 1], i[:, 0].reshape(S, S), len(g)


def window(cx, cy, r):
    """Wrapped index window and offsets around a point."""
    xs = np.arange(int(np.floor(cx - r)), int(np.ceil(cx + r)) + 1)
    ys = np.arange(int(np.floor(cy - r)), int(np.ceil(cy + r)) + 1)
    return np.ix_(ys % S, xs % S), (xs - cx)[None, :], (ys - cy)[:, None]


def strokes(paths, k=2):
    """Antialiased wrapped polylines. paths are (points, width) in pixels."""
    out = Image.new("L", (S * k, S * k))
    d = ImageDraw.Draw(out)
    for pts, width in paths:
        pts = np.asarray(pts, float)
        lo, hi = pts.min(0), pts.max(0)
        for ox in (-S, 0, S):
            for oy in (-S, 0, S):
                if hi[0] + ox < -8 or lo[0] + ox > S + 8:
                    continue
                if hi[1] + oy < -8 or lo[1] + oy > S + 8:
                    continue
                d.line(
                    [((x + ox) * k, (y + oy) * k) for x, y in pts],
                    fill=255,
                    width=max(1, int(round(width * k))),
                    joint="curve",
                )
    return (
        np.asarray(out.resize((S, S), Image.Resampling.BOX), np.float32) / 255
    )


def walk(x, y, angle, steps, length, wander):
    pts = [(x, y)]
    for _ in range(steps):
        angle += rng.normal() * wander
        x += np.cos(angle) * length
        y += np.sin(angle) * length
        pts.append((x, y))
    return pts


def runs(src, length, jitter=2.0, spread=0.5):
    """Trails falling from a source mask, wrapping from bottom to top."""
    reach = length * np.exp(noise(6, 180, 0.3, sy=40)[0] * spread)
    decay = np.exp(-1 / np.maximum(reach, 2)).astype(np.float32)
    out = np.zeros((S, S), np.float32)
    row = np.zeros(S, np.float32)
    for i in range(S * 2):
        j = i % S
        row = np.maximum(src[j], row * decay)
        out[j] = row
    wobble = noise(5, 40, 1.0) * jitter
    return sample(out, PX + wobble, PY)


def tone(rgb, mean, mask=None):
    """Scale to a requested mean luminance with a soft shoulder."""
    for _ in range(2):
        m = lum(rgb)[mask].mean() if mask is not None else lum(rgb).mean()
        rgb = rgb * (mean / m)
        rgb = np.where(rgb > 0.86, 0.86 + 0.14 * np.tanh((rgb - 0.86) / 0.14), rgb)
    return sat(rgb)


def cavity(rgb, h, radius, amount):
    """Baked occlusion and crevice dirt from the height field."""
    c = sat((blur(h, radius) - h) * 3)
    return rgb * (1 - amount * c[..., None])


def courses(y, x, rows, cols):
    """Irregular masonry. rows are boundaries, cols one boundary list per row.

    Returns stone id, distances to the left, right, top and bottom joints,
    stone width and height, all in pixels."""
    y = y % S
    rows = np.asarray(rows, np.float32)
    r = np.clip(np.searchsorted(rows, y, "right") - 1, 0, len(rows) - 2)
    dt, db = y - rows[r], rows[r + 1] - y
    ids = np.zeros(y.shape, np.int32)
    dl = np.zeros(y.shape, np.float32)
    dr, w = dl.copy(), dl.copy()
    base = 0
    for k, e in enumerate(cols):
        e = np.asarray(e, np.float32)
        m = r == k
        xx = (x[m] - e[0]) % S + e[0]
        c = np.clip(np.searchsorted(e, xx, "right") - 1, 0, len(e) - 2)
        ids[m] = base + c
        dl[m], dr[m] = xx - e[c], e[c + 1] - xx
        w[m] = e[c + 1] - e[c]
        base += len(e) - 1
    return ids, dl, dr, dt, db, w, rows[r + 1] - rows[r], base


def rounded(dl, dr, dt, db, radius):
    dx, dy = np.minimum(dl, dr), np.minimum(dt, db)
    a, b = np.maximum(radius - dx, 0), np.maximum(radius - dy, 0)
    return np.where(
        (a > 0) & (b > 0), radius - np.sqrt(a * a + b * b), np.minimum(dx, dy)
    )


def splits(lo, hi):
    """Random boundaries spanning one tile, starting at a random phase."""
    widths = []
    while sum(widths) < S:
        widths.append(rng.uniform(lo, hi))
    if len(widths) > 1 and sum(widths) - S > widths[-1] * 0.5:
        widths.pop()
    edges = np.concatenate([[0], np.cumsum(widths)]) * S / sum(widths)
    return edges


# ---------------------------------------------------------------- materials


def iron():
    low, mid, fine = noise(2, 12, 1.4), noise(12, 90, 1.0), noise(120, 500, 0.3)
    warp = noise(30, 200, 1.0)
    # Lapped plates one metre tall, butt joints staggered row by row.
    rows = [0, 512, 1024]
    cols = [[24, 536, 1048], [280, 792, 1304]]
    ids, dl, dr, dt, db, w, hh, n = courses(PY - 40, PX, rows, cols)
    bow = rng.uniform(-1, 1, (n, 3)).astype(np.float32)[ids]
    u, v = dl / w - 0.5, dt / hh - 0.5
    h = 0.44 + bow[..., 0] * 0.015 + u * bow[..., 1] * 0.05 + v * bow[..., 2] * 0.05
    h += low * 0.012
    # Upper plate laps over the one below, butt joints are open grooves.
    lap = smooth(30, 33, dt)
    h += (1 - lap) * 0.13 * smooth(0, 2.5, dt)
    groove = 1 - smooth(1.0, 4.5, np.minimum(dl, dr))
    groove = np.maximum(groove, 1 - smooth(0.5, 4.0, np.abs(dt - 33)))
    groove = np.maximum(groove, 1 - smooth(0.5, 2.5, np.minimum(dt, db)))
    h -= groove * 0.2
    paint = mix(col("b4b2aa"), col("a5a9a4"), smooth(-1, 1, low))
    paint = paint * (1 + 0.035 * mid + 0.018 * fine)[..., None]
    panel = rng.uniform(0.93, 1.06, n).astype(np.float32)[ids]
    paint *= panel[..., None]

    rivets = []
    for gy in (40 + 58, 40 + 512 - 24, 552 + 58, 552 + 512 - 24):
        for x in range(32, S, 64):
            rivets.append((x + rng.uniform(-2, 2), (gy + rng.uniform(-2, 2)) % S))
    for k, row in enumerate(cols):
        for edge in row[:-1]:
            for side in (-24, 24):
                for y in range(142, 500, 64):
                    rivets.append(
                        (edge + side + rng.uniform(-2, 2), (y + k * 512) % S)
                    )
    rv = np.zeros((S, S), np.float32)
    ring = np.zeros((S, S), np.float32)
    drip = np.zeros((S, S), np.float32)
    for cx, cy in rivets:
        ix, dx, dy = window(cx, cy, 26)
        d = np.sqrt(dx * dx + dy * dy).astype(np.float32)
        dome = np.sqrt(sat(1 - (d / 12.5) ** 2)) * 0.8 + 0.2 * smooth(13.5, 11.5, d)
        rv[ix] = np.maximum(rv[ix], dome * smooth(13.5, 12, d))
        halo = np.exp(-(((d - 15) / 4.5) ** 2))
        ring[ix] = np.maximum(ring[ix], halo * rng.uniform(0.25, 1.0))
        if rng.random() < 0.55:
            src = smooth(6, 1, np.abs(dx + rng.uniform(-4, 4))) * smooth(
                4, 0, np.abs(dy - 11)
            )
            drip[ix] = np.maximum(drip[ix], src * rng.uniform(0.45, 1.0))
    seamline = np.exp(-(((dt - 36) / 3) ** 2))
    near = np.maximum(blur(ring, 8) * 2.2, blur(groove, 9) * 2.4)

    # Flaked paint: ragged islands gathered along joints and rivets.
    ragged = noise(9, 260, 1.15)
    flakes = ragged + 1.25 * sat(near) + 0.35 * low
    flake = smooth(2.0, 2.08, flakes)
    primer = smooth(1.83, 1.9, flakes) * (1 - flake)
    metal = mix(col("5f6365"), col("8a8a86"), smooth(-1, 1.4, noise(20, 300, 0.8)))
    rustmask = smooth(
        0.25, 1.35, noise(5, 140, 1.0) + 1.3 * sat(near) + 0.25 * fine - 0.35
    )
    rustcol = mix(col("62321c"), col("b86a32"), smooth(-1.2, 1.2, noise(24, 340, 0.6)))
    rustcol = mix(rustcol, col("d28f4a"), smooth(1.0, 2.0, noise(60, 400, 0.4)))
    bare = mix(metal, rustcol, rustmask)
    rgb = mix(paint, col("8d5641"), primer * 0.85)
    rgb = mix(rgb, bare, flake)
    # Thick paint leaves a lip around every flake.
    lip = sat(blur(flake, 1.6) * 2) * (1 - flake)
    rgb = rgb + (lip * 0.13)[..., None]
    h = h - flake * 0.07 - primer * 0.028 + lip * 0.018
    h += flake * rustmask * (0.012 * fine + 0.024 * smooth(0, 2, mid))

    blooms = noise(7, 60, 1.2) + 0.55 * noise(70, 420, 0.5)
    bloom = smooth(1.55, 2.6, blooms + 0.35 * sat(near) - 0.1)
    rgb = mix(rgb, rustcol, bloom * 0.9)
    h += bloom * (0.012 + 0.014 * fine)
    rgb = mix(rgb, col("8a4a28"), sat(ring * 0.75 * (0.6 + 0.4 * mid)) * (1 - flake))

    tail = runs(np.maximum(drip, seamline * smooth(0.9, 2.0, warp)), 90, 2.5, 0.7)
    tail *= 0.65 + 0.35 * sat(noise(40, 200, 0.5, sy=7) * 0.5 + 0.6)
    rgb = mix(rgb, mix(col("7b3b1c"), col("b5662f"), sat(1 - tail)), sat(tail) * 0.82)

    d1, _, _, _ = worley(90)
    pits = smooth(2.8, 1.2, d1) * smooth(0.5, 1.4, mid + 0.6 * low)
    h -= pits * 0.085
    rgb = mix(rgb, col("40291f"), pits * 0.8)
    paths = []
    for _ in range(150):
        x, y = rng.uniform(0, S, 2)
        a = rng.normal(0.25, 0.5) + (np.pi if rng.random() < 0.5 else 0)
        paths.append(
            (walk(x, y, a, 4, rng.uniform(4, 22), 0.07), rng.uniform(0.7, 1.7))
        )
    scratch = strokes(paths)
    rgb = mix(rgb, col("d6d4ce"), scratch * 0.55)
    h -= scratch * 0.022

    seat = sat(blur(rv, 3) * 1.6 - rv)
    rgb *= (1 - 0.34 * seat)[..., None]
    head = mix(col("b9b6ae"), rustcol, smooth(0.2, 1.4, noise(14, 200, 0.8) + 0.4))
    head = head * (0.9 + 0.2 * smooth(0.55, 1.0, rv))[..., None]
    rgb = mix(rgb, head, smooth(0.02, 0.2, rv))
    h += rv * 0.42
    rgb *= (1 - 0.4 * groove)[..., None]
    rgb *= (1 - 0.14 * sat(blur(groove, 7) * 3))[..., None]
    h += 0.004 * fine
    return tone(rgb, 0.64), h


def paving():
    wx = noise(5, 24, 1.3) * 3.5 + noise(30, 130, 1.0) * 1.5
    wy = noise(5, 24, 1.3) * 3.5 + noise(30, 130, 1.0) * 1.5
    heights = np.array([168, 212, 150, 196, 140, 158], float)
    rows = np.concatenate([[0], np.cumsum(heights)]) * S / heights.sum()
    cols = [splits(170, 330) + rng.uniform(0, 300) for _ in heights]
    ids, dl, dr, dt, db, w, hh, n = courses(PY + wy - 9, PX + wx, rows, cols)
    radius = rng.uniform(9, 26, n).astype(np.float32)[ids]
    d = rounded(dl, dr, dt, db, radius)
    bite = sat(noise(14, 60, 1.0) - 0.8)
    corner = sat(1 - np.hypot(np.minimum(dl, dr), np.minimum(dt, db)) / 52)
    d = d - bite * 4 - corner * sat(noise(10, 40, 1.0) - 0.2) * 17
    face = smooth(3.0, 6.5, d)
    arris = smooth(3.0, 22, d)
    p = rng.uniform(-1, 1, (n, 8)).astype(np.float32)[ids]
    u, v = dl / w - 0.5, dt / hh - 0.5
    mid, fine = noise(14, 90, 1.0), noise(150, 480, 0.3)
    low = noise(2, 9, 1.4)
    dish = sat(1 - (u * u + v * v) * 3.6)
    top = (
        0.74
        + p[..., 0] * 0.075
        + u * p[..., 1] * 0.07
        + v * p[..., 2] * 0.07
        - dish * (0.105 + 0.045 * p[..., 3])
        + noise(6, 30, 1.6) * 0.018
        + mid * 0.008
    )
    # Hand-split flags keep shallow spalls and laminations on their faces.
    flaw = noise(8, 80, 1.5)
    spall = smooth(1.35, 1.75, flaw)
    top -= spall * 0.038
    h = 0.08 + face * (top - 0.08 - (1 - arris) ** 2 * 0.2)
    h += (1 - face) * (0.02 * noise(90, 300, 0.4)) + fine * 0.006

    palette = np.array(
        [col(c) for c in ["aeaba4", "a0a2a1", "b7b1a6", "928f8a", "a69e95", "bab7b0"]]
    )
    pick = rng.integers(0, len(palette), n)[ids]
    rgb = palette[pick]
    cloudy = noise(5, 40, 1.4)
    rgb = rgb * (1 + 0.07 * cloudy + 0.035 * mid)[..., None]
    speck = noise(230, 512, 0.0)
    rgb = mix(rgb, col("e8e2d4"), smooth(1.5, 2.6, speck) * 0.55)
    rgb = mix(rgb, col("4a4845"), smooth(1.5, 2.6, -speck) * 0.5)
    # Sedimentary banding differs in direction from flag to flag.
    band = sample(noise(6, 90, 1.2, sx=9), PX + p[..., 4] * 400, PY + p[..., 5] * 400)
    rgb *= (1 + 0.05 * band * sat(p[..., 6] + 0.3))[..., None]
    rgb = mix(rgb, col("d5d0c4"), dish * arris * sat(0.45 + 0.3 * low) * 0.3)
    rgb = mix(rgb, col("7d766e"), spall * 0.22)
    edge_wear = arris * (1 - smooth(12, 30, d))
    rgb = rgb * (1 + 0.1 * edge_wear)[..., None]

    paths = []
    for _ in range(8):
        x, y = rng.uniform(0, S, 2)
        a = rng.uniform(0, 2 * np.pi)
        main = [(x, y)]
        for _ in range(int(rng.integers(30, 60))):
            turn = a + rng.normal() * 0.65
            x, y = x + np.cos(turn) * 6, y + np.sin(turn) * 6
            a += rng.normal() * 0.09
            main.append((x, y))
        half = len(main) // 2
        paths.append((main[: half + 1], 2.3))
        paths.append((main[half:], 1.4))
        paths.append((walk(*main[half], a + rng.choice([-1, 1]), 14, 5, 0.45), 1.0))
    crack = strokes(paths) * face
    h -= blur(crack, 1.0) * 0.22
    rgb = mix(rgb, col("2e2a27"), sat(crack * 1.2) * 0.85)

    grit = noise(100, 420, 0.4)
    dirt = mix(col("3d362f"), col("6d6255"), smooth(-0.6, 1.8, grit))
    d1, _, cell, m = worley(120)
    pebble = smooth(4.0, 2.2, d1) * (rng.random(m) < 0.3)[cell]
    dirt = mix(dirt, col("9a9184"), pebble * 0.8)
    h += (1 - face) * pebble * 0.05
    creep = sat((1 - smooth(5, 24, d)) * (0.55 + 0.45 * noise(8, 60, 1.0)))
    rgb = mix(rgb, col("5a5248"), creep * 0.6)
    rgb = mix(rgb, dirt, 1 - smooth(2.0, 5.5, d))
    stain = smooth(0.5, 2.0, noise(3, 20, 1.4) + 0.2 * mid)
    rgb = mix(rgb, rgb * col("9a8f82"), stain * 0.55)
    rgb = cavity(rgb, h, 7, 0.28)
    return tone(rgb, 0.64), h


def bricks():
    """Running bond at true size: 36 courses and 13 stretchers in 3 m."""
    ncourse, per = 36, 13
    pitch, bw = S / ncourse, S / per
    wx = noise(30, 110, 1.0) * 0.9 + noise(3, 9, 1.0) * 1.2
    wy = noise(30, 110, 1.0) * 0.9 + noise(3, 9, 1.0) * 1.2
    rows = np.arange(ncourse + 1) * pitch
    cols = []
    for r in range(ncourse):
        e = np.arange(per + 1) * bw + (r % 2) * bw / 2 + rng.uniform(-3, 3)
        e[1:-1] += rng.uniform(-2.5, 2.5, per - 1)
        cuts = list(e)
        # Snapped headers: a stretcher replaced by two half bricks.
        for k in rng.choice(per, rng.integers(1, 3), replace=False):
            cuts.append((e[k] + e[k + 1]) / 2)
        cols.append(np.sort(cuts))
    ids, dl, dr, dt, db, w, hh, n = courses(PY + wy - 2, PX + wx, rows, cols)
    d = rounded(dl, dr, dt, db, 3.5)
    chipnoise = noise(45, 200, 0.9)
    d = d - sat(chipnoise - 1.1) * 3.2
    face = smooth(1.5, 3.4, d)
    p = rng.uniform(-1, 1, (n, 10)).astype(np.float32)[ids]
    u, v = dl / w - 0.5, dt / hh - 0.5
    mid, fine = noise(40, 200, 0.8), noise(170, 500, 0.2)
    low = noise(1, 6, 1.3)
    header = w < bw * 0.7

    palette = np.array(
        [
            col(c)
            for c in [
                "b58c79",
                "bf9885",
                "a77a6d",
                "c6a390",
                "9f857e",
                "b08473",
                "cbaf9a",
                "8f7874",
            ]
        ]
    )
    pick = rng.integers(0, len(palette), n)[ids]
    kind = rng.random(n)[ids]
    rgb = palette[pick] * (1 + p[..., 0] * 0.08)[..., None]
    burnt = (header & (kind < 0.6)) | (kind > 0.93)
    rgb = mix(rgb, col("5c5052"), burnt * (0.82 + 0.12 * p[..., 1]))
    # Kiln flashing across a face.
    flash = sat((u * p[..., 2] + v * p[..., 3]) * 2 + 0.2 + mid * 0.15)
    rgb = mix(rgb, col("7c5f5c"), flash * (p[..., 4] > 0.35) * 0.55)
    rgb = rgb * (1 + 0.055 * mid + 0.04 * fine + 0.05 * noise(14, 60, 1.2))[..., None]
    speck = noise(200, 420, 0.0)
    rgb = mix(rgb, col("46352f"), smooth(1.6, 2.6, speck) * 0.6)
    rgb = mix(rgb, col("e3c4a4"), smooth(1.8, 2.8, -speck) * 0.55)

    top = (
        0.72
        + p[..., 5] * 0.07
        + u * p[..., 6] * 0.07
        + v * p[..., 7] * 0.09
        + mid * 0.012
    )
    top -= burnt * 0.025
    arris = smooth(1.5, 8, d)
    top -= (1 - arris) ** 2 * 0.12
    # Spalled faces break back to a rough raw core inside a surviving rim.
    spalled = (rng.random(n) < 0.045)[ids]
    broken = noise(16, 120, 1.1)
    breakmask = spalled * smooth(-0.45, -0.25, broken + (u * p[..., 8] + v) * 1.6)
    breakmask *= smooth(2, 7, d)
    rough = noise(25, 160, 0.9)
    top = top - breakmask * (0.18 + 0.045 * rough)
    rgb = mix(rgb, col("d09272") * (1 + 0.1 * rough)[..., None], breakmask * 0.85)
    pock = smooth(1.5, 2.3, noise(70, 200, 0.4)) * face
    top -= pock * 0.05
    rgb *= (1 - pock * 0.18)[..., None]

    grit = noise(120, 460, 0.3)
    mortar = col("aba9a4") * (1 + 0.09 * grit + 0.06 * noise(6, 40, 1.2))[..., None]
    mortar = mix(mortar, col("6f6a65"), smooth(0.2, 1.8, noise(5, 30, 1.3)) * 0.65)
    base = 0.27 + 0.025 * grit + 0.04 * noise(30, 90, 1.0)
    h = base * (1 - face) + top * face
    rgb = mix(mortar, rgb, face)
    # Mortar squeezed over the arris, and washed-out perpends.
    smear = smooth(0.9, 1.8, noise(30, 160, 1.0)) * (1 - smooth(3, 7, d)) * face
    rgb = mix(rgb, col("b0ada6"), smear * 0.7)

    soot = smooth(0.0, 2.6, low * 0.7 + 0.5 * noise(6, 90, 1.0, sy=3) + 0.3 * noise(30, 120, 1.0))
    rgb = mix(rgb, rgb * col("6b6462"), soot * 0.5)
    streak = smooth(0.4, 2.4, noise(8, 120, 0.9, sy=9))
    rgb *= (1 - 0.17 * streak)[..., None]
    salts = smooth(1.2, 2.8, noise(4, 30, 1.2) + 0.45 * noise(60, 300, 0.5))
    rgb = mix(rgb, col("d8d4cb"), salts * 0.38)
    # Grime settles on the ledge above each course joint.
    under = sat(1 - dt / 7) * face
    rgb *= (1 - 0.16 * under * sat(0.6 + 0.4 * noise(5, 60, 1.0)))[..., None]
    rgb = cavity(rgb, h, 4, 0.3)
    return tone(rgb, 0.6), h


def brickbed(scale=(36, 13)):
    """A plain recessed brick field for broken plaster."""
    ncourse, per = scale
    rows = np.arange(ncourse + 1) * S / ncourse
    cols = [np.arange(per + 1) * S / per + (r % 2) * S / per / 2 for r in range(ncourse)]
    wx, wy = noise(20, 100, 1.0), noise(20, 100, 1.0)
    ids, dl, dr, dt, db, w, hh, n = courses(PY + wy, PX + wx, rows, cols)
    d = rounded(dl, dr, dt, db, 3.5) - sat(noise(40, 160, 0.9) - 0.7) * 3
    face = smooth(1.5, 3.8, d)
    var = rng.uniform(-1, 1, n).astype(np.float32)[ids]
    return face, var


def plaster():
    low, mid, fine = noise(2, 10, 1.3), noise(12, 70, 1.1), noise(150, 500, 0.3)
    ragged = noise(5, 200, 1.45)
    field = noise(2, 7, 1.0) * 0.85 + ragged * 0.6
    blown = smooth(1.28, 1.31, field)
    rim = smooth(1.08, 1.29, field) * (1 - blown)
    face, var = brickbed()
    brick = mix(col("96705f"), col("b0907c"), sat(var * 0.5 + 0.5))
    brick = brick * (1 + 0.1 * noise(50, 300, 0.6))[..., None]
    brick = mix(col("8b867d") * (1 + 0.08 * fine)[..., None], brick, face)
    bh = 0.24 + face * (0.12 + 0.03 * var) + 0.015 * noise(80, 300, 0.5)

    trowel = noise(5, 24, 1.6)
    sand = noise(110, 400, 0.4)
    ph = 0.74 + trowel * 0.022 + mid * 0.007 + sand * 0.008 + rim * 0.035
    paint = mix(col("c6c0b2"), col("b3b0a6"), smooth(-1, 1, noise(3, 18, 1.4)))
    paint = paint * (1 + 0.028 * mid + 0.035 * sand + 0.025 * fine)[..., None]
    # Layers: a second ring of lost limewash around the blown patches.
    peel = smooth(0.72, 0.76, field + 0.35 * noise(20, 150, 1.0))
    ph -= peel * 0.04
    paint = mix(paint, col("a39b8d") * (1 + 0.09 * sand)[..., None], peel * (1 - blown))
    # Hairline cracking along warped cells, only in tired areas.
    wx = PX + noise(8, 60, 1.3) * 14
    wy = PY + noise(8, 60, 1.3) * 14
    f1, f2, _, _ = worley(6, 1.0, wx, wy)
    f3, f4, _, _ = worley(15, 1.0, wx, wy)
    crack = smooth(2.0, 0.3, f2 - f1) * smooth(-0.3, 0.8, noise(4, 16, 1.0))
    fine_crack = smooth(1.5, 0.2, f4 - f3) * smooth(0.8, 1.7, noise(6, 24, 1.0))
    halo = smooth(1.02, 1.29, field)
    crack = sat(crack + fine_crack * 0.7 + halo * smooth(2.4, 0.4, f4 - f3)) * (
        1 - blown
    )
    ph -= crack * 0.09
    paint = mix(paint, col("5d554b"), crack * 0.75)

    # The broken lip casts onto the brick below and right of it.
    cast = np.roll(np.roll(1 - blown, 9, 0), 6, 1) * blown
    cast = blur(cast, 2.0)
    brick *= (1 - 0.42 * cast)[..., None]
    rgb = mix(paint, brick, blown)
    h = ph * (1 - blown) + bh * blown
    lip = sat(blur(blown, 2.2) * 2.4) * (1 - blown)
    rgb = rgb + (lip * 0.09)[..., None]

    # Water staining: brown tide lines and drips.
    wet = noise(2, 9, 1.6) + 0.12 * noise(30, 120, 1.0)
    inside = smooth(0.85, 1.0, wet)
    tide = np.exp(-(((wet - 0.9) / 0.075) ** 2)) + 0.6 * np.exp(
        -(((wet - 1.55) / 0.06) ** 2)
    )
    rgb = mix(rgb, rgb * col("bfb096"), inside * 0.33)
    rgb = mix(rgb, col("806b4e"), sat(tide) * 0.34)
    drip = runs(tide * smooth(0.5, 1.8, noise(14, 80, 0.5)), 160, 3, 0.8)
    rgb = mix(rgb, col("776754"), drip * 0.45)
    streak = smooth(0.2, 2.4, noise(5, 160, 0.8, sy=12))
    rgb *= (1 - 0.2 * streak)[..., None]
    soot = smooth(0.2, 2.8, low * 0.7 + 0.4 * mid + 0.35 * noise(30, 160, 0.8))
    rgb = mix(rgb, rgb * col("827c75"), soot * 0.42)
    d1, _, cell, m = worley(34)
    hole = smooth(4.2, 2.0, d1) * (rng.random(m) < 0.05)[cell]
    h -= hole * 0.12
    rgb = mix(rgb, col("4f473e"), hole)
    rgb = cavity(rgb, h, 5, 0.28)
    return tone(rgb, 0.68), h


def timber():
    """Vertical boards, roughly 180 mm wide, with butt joints and nails."""
    widths = rng.uniform(0.82, 1.18, 11)
    edges = np.concatenate([[0], np.cumsum(widths)]) * S / widths.sum()
    wx = noise(2, 7, 1.0) * 2.2 + noise(20, 80, 1.0, sy=4) * 0.8
    x = (PX + wx) % S
    k = np.clip(np.searchsorted(edges, x, "right") - 1, 0, 10)
    dx = np.minimum(x - edges[k], edges[k + 1] - x)
    u = (x - edges[k]).astype(np.float32)
    w = (edges[k + 1] - edges[k]).astype(np.float32)
    joints = [np.sort(rng.uniform(0, S, int(rng.integers(1, 3)))) for _ in range(11)]
    board = np.zeros((S, S), np.int32)
    dy = np.full((S, S), 1e4, np.float32)
    y = PY + noise(40, 160, 0.8) * 1.0
    for i, js in enumerate(joints):
        m = k == i
        for j in js:
            dist = np.abs((y[m] - j + S / 2) % S - S / 2)
            dy[m] = np.minimum(dy[m], dist)
        seg = np.searchsorted(js, y[m] % S) % len(js)
        board[m] = i * 2 + seg
    nb = 22
    p = rng.uniform(-1, 1, (nb, 8)).astype(np.float32)[board]
    # Flat-sawn figure: growth rings cut obliquely make long nested arches.
    stretch = noise(3, 40, 1.3, sy=9)
    swirl = noise(10, 90, 1.2, sy=5)
    knots = []
    warp = np.zeros((S, S), np.float32)
    knot = np.zeros((S, S), np.float32)
    krad = np.full((S, S), 9.0, np.float32)
    for i in range(11):
        for _ in range(rng.integers(0, 3)):
            cx = (edges[i] + edges[i + 1]) / 2 + rng.uniform(-0.22, 0.22) * (
                edges[i + 1] - edges[i]
            )
            knots.append((i, cx, rng.uniform(0, S), rng.uniform(8, 18)))
    for i, cx, cy, r in knots:
        ddx = (PX + wx - cx + S / 2) % S - S / 2
        ddy = (PY - cy + S / 2) % S - S / 2
        inboard = k == i
        near = np.exp(-((ddx / (r * 2.2)) ** 2) - (ddy / (r * 6)) ** 2)
        warp += np.where(inboard, np.tanh(ddx / r) * near * r * 1.6, 0)
        rr = np.sqrt((ddx / r) ** 2 + (ddy / (r * 1.7)) ** 2)
        m = inboard & (rr < 1.6)
        knot[m] = np.maximum(knot[m], smooth(1.3, 0.85, rr[m]))
        krad[m] = rr[m]
    ring = (u - w / 2 - warp + stretch * 9 + swirl * 2.5 + p[..., 0] * 45) / 12.0
    arch = ((u - w / 2 - warp) / w) ** 2 * (p[..., 1] * 26)
    phase = ring + arch + stretch * 0.5 * p[..., 2]
    g = phase - np.floor(phase)
    late = smooth(0.45, 0.82, g) * (1 - smooth(0.88, 1.0, g))
    fibre = noise(60, 500, 0.6, sy=22)
    pores = smooth(1.5, 2.6, noise(150, 500, 0.1, sy=6))

    palette = np.array(
        [col(c) for c in ["b29a80", "9c8670", "bca58a", "8f7d6a", "a58b72", "998d7e"]]
    )
    pick = rng.integers(0, len(palette), nb)[board]
    rgb = palette[pick] * (1 + 0.07 * p[..., 3] + 0.06 * fibre)[..., None]
    rgb = mix(rgb, col("69482f"), late * (0.45 + 0.2 * p[..., 4]))
    rgb = mix(rgb, col("584434"), pores * 0.5)
    core = smooth(1.0, 0.55, krad) * (knot > 0)
    rings_k = 0.5 + 0.5 * np.cos(krad * 17)
    rgb = mix(rgb, col("6c4329"), knot * (0.55 + 0.3 * rings_k))
    rgb = mix(rgb, col("33241b"), core * 0.85)

    h = 0.66 + p[..., 5] * 0.06 + (((u / w) - 0.5) ** 2) * p[..., 6] * 0.18
    h += -late * 0.012 + fibre * 0.012 - pores * 0.016 + knot * 0.035

    # Worn varnish: glossy amber survives in places, grey bare wood elsewhere.
    wear = noise(3, 14, 1.3) + 0.45 * noise(20, 200, 0.8, sy=7)
    bare = smooth(0.55, 1.5, wear)
    rgb = mix(rgb * col("e6cdb0") * 1.04, mix(rgb, col("9e978a"), 0.4), bare)
    h -= bare * 0.015
    paths = []
    for _ in range(90):
        x0, y0 = rng.uniform(0, S, 2)
        a = rng.normal(np.pi / 2, 0.7)
        paths.append(
            (walk(x0, y0, a, 3, rng.uniform(5, 18), 0.08), rng.uniform(0.6, 1.5))
        )
    scratch = strokes(paths)
    rgb = mix(rgb, col("d8c6ac"), scratch * 0.55)
    h -= scratch * 0.02
    checks = strokes(
        [
            (walk(*rng.uniform(0, S, 2), np.pi / 2, 9, rng.uniform(6, 13), 0.09), 2.0)
            for _ in range(26)
        ]
    )
    rgb = mix(rgb, col("35271d"), checks * 0.85)
    h -= checks * 0.12

    gap = 1 - smooth(1.2, 4.2, dx)
    end = 1 - smooth(0.8, 3.4, dy)
    seam = np.maximum(gap, end)
    ease = smooth(1.5, 9, np.minimum(dx, dy))
    h -= (1 - ease) ** 2 * 0.1
    h = h * (1 - seam) + 0.08 * seam
    rgb = mix(rgb, col("2b211a"), seam * 0.95)
    dirt = sat(1 - np.minimum(dx, dy) / 17) * sat(0.6 + 0.4 * noise(6, 90, 1.0))
    rgb *= (1 - 0.24 * dirt)[..., None]

    nail = np.zeros((S, S), np.float32)
    stain = np.zeros((S, S), np.float32)
    spots = []
    for i, js in enumerate(joints):
        a, b = edges[i] + 19, edges[i + 1] - 19
        for j in js:
            spots += [(x0, j + s) for x0 in (a, b) for s in (-20, 20)]
    for yy in (96, 608):
        spots += [((edges[i] + edges[i + 1]) / 2, yy) for i in range(11)]
    for cx, cy in spots:
        cx += rng.uniform(-3, 3)
        cy += rng.uniform(-4, 4)
        ix, ddx, ddy = window(cx, cy, 24)
        r = np.sqrt(ddx**2 + ddy**2).astype(np.float32)
        nail[ix] = np.maximum(nail[ix], smooth(6.2, 4.8, r))
        halo = np.exp(-((ddx / 8.0) ** 2) - (np.maximum(ddy, -ddy * 2.5) / 17) ** 2)
        stain[ix] = np.maximum(stain[ix], halo)
    rgb = mix(rgb, col("3f2c20"), stain * 0.6 * (1 - nail))
    lit = blur(np.roll(nail, (2, 2), (0, 1)) - nail, 0.7)
    iron_rgb = col("554e47") * (1 + 0.15 * noise(40, 200, 0.6))[..., None]
    iron_rgb = mix(iron_rgb, col("8a5030"), smooth(0.2, 1.4, noise(20, 120, 0.8)))
    rgb = mix(rgb, iron_rgb, nail)
    rgb = sat(rgb - (lit * 0.4)[..., None])
    h += blur(nail, 1.6) * 0.075
    rgb = cavity(rgb, h, 5, 0.25)
    return tone(rgb, 0.6), h


def tin():
    """Galvanised corrugated sheet, 100 mm pitch, lapped and bolted."""
    ridges = 20
    pitch = S / ridges
    x = PX + noise(3, 12, 1.0) * 1.0
    wave = np.cos(2 * np.pi * x / pitch)
    low, mid, fine = noise(2, 10, 1.3), noise(14, 80, 1.0), noise(130, 480, 0.3)
    # Three sheets across and two down, the upper sheet over the lower.
    lapx = np.array([0, 7, 13]) * pitch + pitch * 0.5
    laps_y = [130, 642]
    dv = np.minimum.reduce([(PY - y) % S for y in laps_y])
    sheet_row = ((PY - laps_y[0]) % S >= 512).astype(int)
    xs = (PX + sheet_row * 3 * pitch) % S
    sheet = np.searchsorted(lapx, xs) % 3 + sheet_row * 3
    du = np.minimum.reduce([(xs - a) % S for a in lapx])
    h = 0.45 + 0.27 * wave
    h += low * 0.012 + mid * 0.006
    # Each sheet ramps up toward its free edge, which drops to the one below.
    above = (-dv) % S  # distance down to the next lap
    h += 0.11 * smooth(70, 0, above) + 0.07 * smooth(46, 0, (-du) % S)
    shadow = smooth(15, 1, dv) * smooth(-0.5, 1.5, dv)
    shade_u = smooth(9, 1, du) * smooth(-0.5, 1.5, du)
    dent = smooth(1.3, 2.6, noise(8, 26, 1.0))
    h -= dent * 0.07

    d1, _, cell, m = worley(26, 1.0, PX + noise(20, 90) * 5, PY + noise(20, 90) * 5)
    spangle = rng.uniform(-1, 1, m).astype(np.float32)[cell]
    rgb = col("b4b8b8") * (1 + 0.055 * spangle + 0.03 * mid + 0.02 * fine)[..., None]
    rgb = rgb * rng.uniform(0.9, 1.07, 6).astype(np.float32)[sheet][..., None]
    rgb = mix(rgb, col("8f9492"), smooth(-0.5, 2, noise(3, 30, 1.3)) * 0.55)
    valley = sat(-wave)
    rgb *= (1 - 0.17 * valley)[..., None]
    rgb *= (1 + 0.06 * smooth(0.5, 1.0, wave))[..., None]

    bolts = []
    for y in laps_y:
        row = int(((y + 20 - laps_y[0]) % S) >= 512)
        for i in range(0, ridges, 2):
            bolts.append((i * pitch, (y - 30) % S))
        for y2 in range(150, 460, 170):
            for a in lapx:
                bolts.append(
                    (
                        (round((a + 24 - row * 3 * pitch) / pitch) * pitch) % S,
                        (y + y2) % S,
                    )
                )
    washer = np.zeros((S, S), np.float32)
    head = np.zeros((S, S), np.float32)
    src = np.zeros((S, S), np.float32)
    halo = np.zeros((S, S), np.float32)
    for cx, cy in bolts:
        cx += rng.uniform(-3, 3)
        cy += rng.uniform(-3, 3)
        ix, dx, dy = window(cx, cy, 30)
        r = np.sqrt(dx * dx + dy * dy).astype(np.float32)
        washer[ix] = np.maximum(washer[ix], smooth(13.5, 11.5, r))
        hexr = np.maximum(
            np.abs(dx), np.abs(dx * 0.5 + dy * 0.866)
        )
        hexr = np.maximum(hexr, np.abs(dx * 0.5 - dy * 0.866)).astype(np.float32)
        head[ix] = np.maximum(head[ix], smooth(7.2, 5.8, hexr))
        halo[ix] = np.maximum(halo[ix], np.exp(-(((r - 13) / 8) ** 2)))
        if rng.random() < 0.8:
            s = smooth(10, 3, np.abs(dx)) * smooth(5, 0, np.abs(dy - 11))
            src[ix] = np.maximum(src[ix], s.astype(np.float32) * rng.uniform(0.5, 1))

    rustcol = mix(col("6d3920"), col("bd7139"), smooth(-1.2, 1.2, noise(30, 320, 0.6)))
    rustcol = mix(rustcol, col("d79a58"), smooth(1.0, 2.0, noise(70, 420, 0.3)))
    patch = noise(4, 140, 1.25) + 0.7 * smooth(60, 0, dv) - 0.3 * wave * 0.5
    patch += 0.6 * smooth(20, 0, du)
    rust = smooth(1.45, 2.05, patch + 0.22 * fine)
    stain = smooth(0.8, 1.6, patch)
    rgb = mix(rgb, col("a98a70"), stain * 0.55)
    rgb = mix(rgb, rustcol, rust)
    h += rust * (0.008 * fine + 0.012)
    edge_src = smooth(4, 0, np.abs(dv - 2)) * smooth(0.3, 1.8, noise(9, 90, 0.6))
    tail = runs(np.maximum(src, edge_src), 150, 1.6, 0.8)
    tail *= sat(0.75 + 0.3 * noise(50, 260, 0.5, sy=8))
    rgb = mix(rgb, mix(col("82431f"), col("b9743f"), sat(1 - tail)), sat(tail) * 0.85)
    rgb = mix(rgb, col("7c4527"), sat(halo * 0.75 * (0.6 + 0.4 * mid)) * (1 - washer))
    streak = smooth(0.2, 2.2, noise(10, 180, 0.8, sy=14))
    rgb *= (1 - 0.14 * streak)[..., None]

    h += washer * 0.07 + blur(head, 1.0) * 0.13
    rgb = mix(rgb, col("8f8a82"), washer)
    rgb = mix(rgb, col("aaa59b"), head)
    ringdark = sat(blur(washer, 3) * 1.5 - washer)
    rgb *= (1 - 0.3 * ringdark)[..., None]
    rgb *= (1 - 0.52 * shadow)[..., None]
    rgb *= (1 - 0.38 * shade_u)[..., None]
    rgb = mix(rgb, col("d9d6ce"), smooth(5, 0, above) * 0.4)
    return tone(rgb, 0.64), h


def canvas_cloth():
    """2 x 2 basket duck, 160 threads a metre, with one felled seam."""
    threads = 160
    pitch = S / threads
    cx = S * 0.5
    # Distance from the seam, wrapped.
    sd = (PX - cx + S / 2) % S - S / 2
    # Soft folds: long creases beside the seam, puckers pulled by the stitching.
    meander = noise(2, 8, 1.2, sy=3) * 16
    folds = np.zeros((S, S), np.float32)
    for off, width, amp in [
        (-118, 26, 0.19),
        (-66, 15, -0.14),
        (82, 20, 0.17),
        (150, 34, -0.13),
        (-300, 56, 0.15),
        (335, 68, -0.14),
    ]:
        along = sat(0.75 + 0.35 * noise(2, 7, 1.0, sy=2))
        folds += amp * along * np.exp(-(((sd + meander - off) / width) ** 2))
    pucker_env = np.exp(-(((np.abs(sd) - 52) / 30.0) ** 2))
    pn = sample(noise(9, 46, 0.7, sx=2.2), PX * 1.0, PY + np.abs(sd) * 0.35)
    pucker = pn * pucker_env * 0.055
    folds += pucker + noise(2, 6, 1.6) * 0.03

    # Threads are displaced by the same folds, and wander individually.
    xx = (PX + noise(5, 40, 1.0) * 1.3 + folds * 14) / pitch
    yy = (PY + noise(5, 40, 1.0) * 1.3 + folds * 9) / pitch
    i = np.floor(xx).astype(int) % threads
    j = np.floor(yy).astype(int) % threads
    fx, fy = xx - np.floor(xx), yy - np.floor(yy)
    wthick = rng.uniform(-1, 1, threads).astype(np.float32)
    hthick = rng.uniform(-1, 1, threads).astype(np.float32)

    def slub(seed_axis):
        base = rng.standard_normal((threads, 40)).astype(np.float32)
        base = gaussian_filter(base, (0, 0.7), mode="wrap")
        base /= base.std()
        line, pos = (i, PY) if seed_axis else (j, PX)
        return map_coordinates(
            base, [line.astype(np.float32), pos / S * 40], order=1, mode="grid-wrap"
        )

    sw, sh = slub(1), slub(0)
    wide_w = sat(0.93 + wthick[i] * 0.06 + sw * 0.1)
    wide_h = sat(0.93 + hthick[j] * 0.06 + sh * 0.1)
    profile = lambda f, wd: np.sqrt(
        sat(1 - ((f - 0.5) / (0.56 * np.maximum(wd, 0.45))) ** 2)
    )
    pw, ph_ = profile(fx, wide_w), profile(fy, wide_h)
    # Over two, under two, alternating by pair.
    warp_wave = np.sin(np.pi * yy / 2) * (1 - 2 * ((i // 2) % 2))
    weft_wave = -np.sin(np.pi * xx / 2) * (1 - 2 * ((j // 2) % 2))
    soft = lambda a: np.tanh(a * 2.6)
    warp_h = pw * (0.6 + 0.4 * soft(warp_wave))
    weft_h = ph_ * (0.6 + 0.4 * soft(weft_wave))
    top = np.maximum(warp_h, weft_h)
    is_warp = smooth(-0.08, 0.08, warp_h - weft_h)

    cw = col("c9c2b0") * (1 + 0.055 * wthick[i] + 0.055 * sw)[..., None]
    ch = col("bfb8a8") * (1 + 0.055 * hthick[j] + 0.055 * sh)[..., None]
    rgb = mix(ch, cw, is_warp)
    rgb *= (0.62 + 0.46 * sat(top))[..., None]
    fibre = noise(170, 512, 0.0)
    rgb *= (1 + 0.04 * fibre)[..., None]

    # Flat felled seam: a doubled band, two stitch rows and shadowed folds.
    band = smooth(27, 23, np.abs(sd + meander * 0.08))
    lay = sd + meander * 0.08
    seam_h = band * (0.14 + 0.03 * sat(1 - (lay / 25) ** 2))
    edge_dark = np.exp(-(((np.abs(lay) - 27) / 2.6) ** 2))
    ridge = np.exp(-(((np.abs(lay) - 22) / 3.0) ** 2))
    rgb = rgb * (1 + 0.07 * band + 0.11 * ridge - 0.3 * edge_dark)[..., None]
    stitch = np.zeros((S, S), np.float32)
    shade = np.zeros((S, S), np.float32)
    holes = np.zeros((S, S), np.float32)
    drift = meander[:, int(cx)] * 0.08
    step = 16
    for row in (-14, 14):
        for y in range(0, S, step):
            x0 = cx + row - drift[y] + rng.uniform(-0.8, 0.8)
            ix, dx, dy = window(x0, y + 6, 12)
            d = np.sqrt((dx / 2.4) ** 2 + (dy / 6.0) ** 2).astype(np.float32)
            stitch[ix] = np.maximum(stitch[ix], smooth(1.15, 0.7, d))
            ds = np.sqrt(((dx - 2) / 3.4) ** 2 + ((dy - 2) / 7.0) ** 2)
            shade[ix] = np.maximum(shade[ix], smooth(1.3, 0.6, ds.astype(np.float32)))
            for e in (-7, 7):
                de = np.sqrt(dx**2 + (dy - e) ** 2).astype(np.float32)
                holes[ix] = np.maximum(holes[ix], smooth(2.8, 1.0, de))
    rgb *= (1 - 0.35 * shade * (1 - stitch))[..., None]
    rgb *= (1 - 0.5 * holes * (1 - stitch))[..., None]
    twist = 0.9 + 0.13 * np.sin((PY + sd * 2) * 1.6)
    rgb = mix(rgb, col("ddd2b4") * twist[..., None], stitch)

    h = 0.38 + 0.15 * top + folds * 0.9 + seam_h - edge_dark * 0.05
    h += stitch * 0.07 - holes * 0.05
    # Folds read in colour as well.
    fold_light = folds - np.roll(folds, 9, 1)
    rgb *= (1 + 1.5 * np.clip(fold_light, -0.16, 0.16) + 0.22 * folds)[..., None]

    # Water tide marks, soot and mildew.
    wet = noise(3, 14, 1.3) + 0.14 * noise(30, 140, 1.0)
    tide = np.exp(-(((wet - 1.35) / 0.05) ** 2)) + 0.5 * np.exp(
        -(((wet - 1.9) / 0.04) ** 2)
    )
    rgb = mix(rgb, rgb * col("d3c4a6"), smooth(1.3, 1.45, wet) * 0.4)
    rgb = mix(rgb, col("7d6a4c"), tide * 0.32)
    soot = smooth(0.2, 3.0, noise(3, 16, 1.1) + 0.3 * noise(30, 200, 0.8))
    rgb = mix(rgb, rgb * col("7c776f"), soot * 0.45)
    streak = smooth(0.5, 2.4, noise(6, 90, 0.9, sy=8))
    rgb *= (1 - 0.13 * streak)[..., None]
    d1, _, cell, m = worley(85)
    size = rng.uniform(1.0, 4.0, m).astype(np.float32)[cell]
    speck = smooth(size + 1, size - 1, d1) * smooth(0.5, 1.6, noise(4, 20, 1.0))
    speck *= (rng.random(m) < 0.55)[cell]
    rgb = mix(rgb, col("4d5142"), speck * 0.7)
    return tone(rgb, 0.68), h


def pane():
    wave = noise(3, 10, 1.4, sy=1.8)
    ripple = noise(8, 22, 1.0, sy=2.5)
    h = 0.5 + wave * 0.11 + ripple * 0.035
    edge = np.minimum.reduce([PX, S - 1 - PX, PY, S - 1 - PY])
    bottom = smooth(S * 0.62, S, PY) + smooth(S * 0.05, 0, PY)
    grit = noise(40, 300, 0.7)
    gather = sat(0.85 * np.exp(-edge / 48) + 0.5 * bottom)
    gather = sat(gather * (0.95 + 0.2 * noise(6, 40, 1.0)) + 0.04 * grit * gather)
    rgb = np.broadcast_to(col("dbe0dc"), (S, S, 3)).astype(np.float32)
    rgb = rgb * (1 + 0.026 * wave + 0.022 * ripple)[..., None]
    rgb = mix(rgb, col("8d8373"), sat(gather * 0.85))
    drops = np.zeros((S, S), np.float32)
    for _ in range(70):
        x, y = rng.uniform(0, S, 2)
        ix, dx, dy = window(x, y, 6)
        d = np.sqrt(dx**2 + dy**2).astype(np.float32)
        drops[ix] = np.maximum(drops[ix], smooth(rng.uniform(2.5, 5), 0.5, d))
    tails = runs(drops, 130, 2.2, 0.8)
    rgb = mix(rgb, col("9e978a"), tails * 0.42)
    rgb = mix(rgb, col("f2f4ee"), np.roll(tails, 2, 1) * (1 - tails) * 0.5)
    # Wiped arcs where a cloth has dragged the dirt round.
    paths = []
    for _ in range(9):
        cx, cy = rng.uniform(0, S, 2)
        r, a = rng.uniform(70, 210), rng.uniform(0, 6.3)
        span = rng.uniform(0.7, 1.8)
        for k in range(18):
            t = np.linspace(a, a + span * rng.uniform(0.6, 1.0), 26)
            rr = r + k * 3.6 + rng.uniform(-2, 2)
            paths.append(
                (np.stack([cx + rr * np.cos(t), cy + rr * np.sin(t)], 1), 2.0)
            )
    wipes = blur(strokes(paths), 1.6)
    rgb = mix(rgb, col("f4f5f0"), wipes * 0.38)
    speck = smooth(2.0, 3.0, noise(150, 450, 0.0))
    rgb = mix(rgb, col("766e62"), speck * 0.55)
    haze = smooth(0.2, 2.2, noise(3, 16, 1.4))
    rgb = mix(rgb, col("b9b4a6"), haze * 0.33)
    return tone(rgb, 0.77), h


def chrome():
    """Plated steel: machining lines, pits, oxidation and one ring weld."""
    lines = noise(2, 512, 0.45, sx=260)
    finer = noise(90, 512, 0.2, sx=40)
    low, mid = noise(2, 9, 1.4), noise(10, 80, 1.1)
    rgb = col("dde1e3") * (1 + 0.022 * lines + 0.012 * finer)[..., None]
    h = 0.5 + 0.004 * lines + 0.008 * noise(2, 8, 1.5)

    cloud = noise(2, 30, 1.6) + 0.18 * noise(40, 200, 0.8)
    oxide = smooth(0.2, 2.6, cloud + 0.35 * noise(10, 90, 1.0))
    rgb = mix(rgb, rgb * col("bcc2c7"), oxide * 0.55)
    rgb = mix(
        rgb, col("c6b89c"), smooth(1.2, 2.3, cloud) * smooth(-0.6, 1.2, mid) * 0.45
    )

    weld_y = 0.63 * S
    wy = PY - weld_y + noise(3, 14, 1.0)[0][None, :] * 3
    bead = np.sqrt(sat(1 - (wy / 14.0) ** 2))
    phase = (PX + (wy / 14.0) ** 2 * 9) % 16 / 16
    ripple = np.sqrt(sat(1 - ((phase - 0.45) / 0.62) ** 2))
    bead_h = bead * (0.3 + 0.09 * ripple + 0.03 * noise(40, 160, 0.8))
    zone = np.exp(-(((np.abs(wy) - 24) / 11.0) ** 2))
    rgb = mix(rgb, col("a89a86"), zone * sat(0.6 + 0.3 * mid) * 0.75)
    blue = np.exp(-(((np.abs(wy) - 38) / 8.0) ** 2))
    rgb = mix(rgb, col("a9aec0"), blue * 0.4)
    weldcol = col("b9b5ac") * (0.74 + 0.34 * ripple + 0.06 * finer)[..., None]
    rgb = mix(rgb, weldcol, smooth(0.0, 0.3, bead))
    toe = np.exp(-(((np.abs(wy) - 14) / 2.8) ** 2))
    rgb = mix(rgb, col("6a4630"), toe * sat(0.65 + 0.4 * noise(8, 60, 1.0)) * 0.85)
    h = h + bead_h - toe * 0.045

    d1, _, cell, m = worley(58)
    keep = rng.random(m)
    cluster = noise(3, 14, 1.2)
    on = (keep[cell] < 0.035) | ((keep[cell] < 0.3) & (cluster > 1.55))
    size = rng.uniform(1.3, 3.6, m).astype(np.float32)[cell]
    pit = smooth(size + 0.8, size - 0.8, d1) * on
    halo = np.exp(-((d1 / (size * 2.6)) ** 2)) * on * (keep[cell] < 0.15)
    big = (rng.random(m) < 0.14)[cell]

    rustcol = mix(col("713a1c"), col("b4773f"), smooth(-1.1, 1.3, noise(25, 300, 0.7)))
    weld_src = toe * (wy > 0) * smooth(0.9, 2.2, noise(20, 140, 0.4))
    pit_src = np.roll(pit, 3, 0) * big * on
    tail = runs(sat(weld_src * 1.1 + pit_src * 0.85), 105, 1.4, 0.9)
    tail *= sat(0.72 + 0.32 * noise(60, 300, 0.4, sy=9))
    rgb = mix(rgb, mix(col("7d4523"), col("c59a6c"), sat(1 - tail)), sat(tail) * 0.82)
    bleed = smooth(1.95, 2.7, noise(8, 120, 1.2) + 0.9 * zone)
    rgb = mix(rgb, rustcol, bleed * 0.85)
    rgb = mix(rgb, col("9a6239"), sat(halo * 0.75) * (0.6 + 0.4 * sat(mid)))
    rgb = mix(rgb, col("43291b"), pit)
    h -= pit * 0.07
    h += bleed * 0.01 * noise(100, 400, 0.4)

    # Oily fingerprints: broken whorls, grouped as if by one hand.
    oil = np.zeros((S, S), np.float32)
    prints_at = []
    for gx, gy in [(230, 260), (730, 870), (850, 330)]:
        for k in range(3):
            prints_at.append((gx + k * 46 + rng.uniform(-12, 12), gy + abs(k - 1) * 22))
    for cx, cy in prints_at:
        ix, dx, dy = window(cx, cy, 34)
        a = rng.uniform(-0.6, 0.6)
        ux, uy = dx * np.cos(a) + dy * np.sin(a), dy * np.cos(a) - dx * np.sin(a)
        r = np.sqrt((ux / 17) ** 2 + (uy / 25) ** 2)
        rings = smooth(-0.2, 0.6, np.sin(r * 25 + np.arctan2(uy, ux) * 1.0))
        smudge = smooth(1.1, 0.55, r) * (0.3 + 0.7 * rings)
        oil[ix] = np.maximum(oil[ix], smudge.astype(np.float32))
    oil *= sat(0.7 + 0.35 * noise(20, 90, 0.8))
    rgb = mix(rgb, col("a39d8d"), oil * 0.42)
    drops = np.zeros((S, S), np.float32)
    for _ in range(16):
        x, y = rng.uniform(0, S, 2)
        ix, dx, dy = window(x, y, 10)
        d = np.sqrt(dx**2 + dy**2).astype(np.float32)
        drops[ix] = np.maximum(drops[ix], smooth(rng.uniform(4, 9), 1.5, d))
    drip = runs(drops, 170, 1.8, 0.7)
    rgb = mix(rgb, col("8c8672"), drip * 0.4)
    rgb = mix(rgb, col("f6f7f4"), sat(np.roll(drip, -2, 1) - drip) * 0.55)
    paths = [
        (walk(*rng.uniform(0, S, 2), rng.normal(0, 0.35), 3, 14, 0.05), 0.8)
        for _ in range(90)
    ]
    rgb = mix(rgb, col("f4f6f6"), strokes(paths) * 0.6)
    return tone(rgb, 0.79), h


def ashlar():
    """Limestone 750 x 500 mm with V-cut rustication."""
    nrow, ncol = 6, 4
    rh, bw = S / nrow, S / ncol
    wx, wy = noise(25, 100, 1.0) * 0.7, noise(25, 100, 1.0) * 0.7
    rows = np.arange(nrow + 1) * rh
    cols = [
        np.arange(ncol + 1) * bw + (r % 2) * bw / 2 + rng.uniform(-6, 6)
        for r in range(nrow)
    ]
    ids, dl, dr, dt, db, w, hh, n = courses(PY + wy - 6, PX + wx, rows, cols)
    d = np.minimum(np.minimum(dl, dr), np.minimum(dt, db))
    chips = sat(noise(18, 110, 1.1) - 1.5) * 9
    dd = d - chips * (d < 30)
    bevel = sat((dd - 2.0) / 17.0)
    face = smooth(18, 20, dd)
    p = rng.uniform(-1, 1, (n, 6)).astype(np.float32)[ids]
    u, v = dl / w - 0.5, dt / hh - 0.5
    mid, fine = noise(20, 120, 1.0), noise(140, 500, 0.3)
    low = noise(2, 9, 1.4)
    tool = noise(60, 420, 0.5, sy=1.0)
    top = 0.8 + p[..., 0] * 0.035 + u * p[..., 1] * 0.03 + v * p[..., 2] * 0.03
    h = 0.16 + bevel * (top - 0.16) + tool * 0.005 + mid * 0.006

    palette = np.array(
        [col(c) for c in ["d2c8b4", "c8bfae", "dad0ba", "bfb8aa", "cfc2a9"]]
    )
    pick = rng.integers(0, len(palette), n)[ids]
    rgb = palette[pick] * (1 + 0.035 * p[..., 3])[..., None]
    bed = sample(noise(3, 120, 1.3, sx=7), PX + p[..., 4] * 500, PY + p[..., 5] * 500)
    rgb *= (1 + 0.035 * bed + 0.028 * mid + 0.022 * fine + 0.018 * tool)[..., None]
    rgb = mix(rgb, col("b2a58c"), smooth(0.7, 1.9, noise(8, 70, 1.3)) * 0.4)
    # Vughs and shell fragments typical of the stone.
    d1, _, cell, m = worley(66)
    vug = smooth(2.8, 1.0, d1) * (rng.random(m) < 0.045)[cell]
    shell = smooth(1.6, 2.7, noise(90, 300, 0.2, sx=2.4)) * face
    h -= vug * 0.035
    rgb = mix(rgb, col("82765f"), vug * 0.65)
    rgb = mix(rgb, col("eee8d8"), shell * 0.55)
    crumbled = sat(chips / 4) * (d < 34)
    rgb = mix(rgb, col("b8ad98") * (1 + 0.1 * fine)[..., None], crumbled * 0.7)

    # Soot sits on upper arrises and bleeds down; rain washes pale lanes.
    drip = noise(8, 110, 0.7, sy=16)
    cover = sat(1 - dt / (52 + 62 * sat(noise(7, 60, 1.0, sy=3) * 0.6 + 0.4)))
    soot = sat(cover**1.1 * (0.82 + 0.3 * p[..., 4] + 0.35 * noise(10, 120, 0.9)))
    soot = sat(soot + 0.35 * sat(1 - dt / 150) * smooth(0.3, 1.8, drip))
    rgb = mix(rgb, col("433f3c"), soot * 0.88)
    sill = sat(1 - db / 20) * sat(0.5 + 0.5 * noise(8, 80, 1.0))
    rgb = mix(rgb, col("5f5a52"), sill * 0.55)
    pale = smooth(0.7, 2.2, noise(5, 80, 0.9, sy=14))
    rgb = mix(rgb, col("eae5d8"), pale * 0.42)
    dark = smooth(0.7, 2.4, -drip)
    rgb *= (1 - 0.14 * dark)[..., None]
    grime = smooth(0.0, 2.4, low + 0.3 * mid)
    rgb = mix(rgb, rgb * col("8a847b"), grime * 0.5)
    joint = 1 - smooth(1.0, 4.5, dd)
    rgb = mix(rgb, col("504a42"), joint * 0.85)
    slope = bevel * (1 - face)
    lower = (db < dt) & (db <= np.minimum(dl, dr))
    rgb *= (1 + slope * np.where(lower, 0.09, -0.07))[..., None]
    rgb = mix(rgb, col("ece6d6"), np.exp(-(((dd - 19) / 1.8) ** 2)) * 0.28)
    rgb = cavity(rgb, h, 7, 0.2)
    return tone(rgb, 0.68), h


def terrazzo():
    """A 4 m inlaid floor: sunburst medallions, chevrons and brass strips."""
    ppm = S / 4
    qx = np.abs(PX + 0.5 - S / 2) / ppm
    qy = np.abs(PY + 0.5 - S / 2) / ppm
    r = np.hypot(qx, qy)
    cream, black, green, ox, teal = 0, 1, 2, 3, 4
    region = np.full((S, S), green, np.int32)
    brass = np.full((S, S), 1e4, np.float32)

    def line(dist):
        np.minimum(brass, np.abs(dist) * ppm, out=brass)

    # Field: nested chevrons pointing into the medallion.
    zig = np.maximum(qx, qy) + 0.55 * np.minimum(qx, qy)
    band = np.floor(zig / 0.16).astype(int)
    region[:] = np.array([green, black, green, cream])[band % 4]
    bd = (zig / 0.16 - np.round(zig / 0.16)) * 0.16
    line(bd)
    diag = np.where((qx > 0) & (np.abs(qx - qy) < 10), qx - qy, 10)
    line(diag)

    # Medallion: stepped rings, 32 rays and a fan-petalled heart.
    theta = np.arctan2(qy, qx)
    med = r < 1.42
    brass[med] = 1e4
    step = theta / (np.pi / 32)
    ray = np.floor(step).astype(int)
    region[med] = black
    ring = (r < 1.34) & med
    scallop = 1.2 + 0.1 * np.abs(np.sin(theta * 16))
    region[ring] = teal
    rays = r < scallop
    region[rays] = np.where((ray % 2 == 0)[rays], cream, ox)
    for rr in (1.42, 1.34):
        line(np.where(np.abs(r - rr) < 0.05, r - rr, 10))
    line(np.where(np.abs(r - scallop) < 0.05, r - scallop, 10))
    angle_line = (step - np.round(step)) * (np.pi / 32) * r
    line(np.where((r < scallop) & (r > 0.56), angle_line, 10))
    mid_disc = r < 0.66
    region[mid_disc] = black
    line(np.where(np.abs(r - 0.66) < 0.05, r - 0.66, 10))
    line(np.where(np.abs(r - 0.56) < 0.05, r - 0.56, 10))
    petal = 0.36 + 0.17 * np.abs(np.cos(theta * 4)) ** 0.6
    pet = r < petal
    region[pet] = np.where((np.cos(theta * 8) > 0)[pet], cream, green)
    line(np.where(np.abs(r - petal) < 0.05, r - petal, 10))
    heart = r < 0.19
    region[heart] = ox
    line(np.where(np.abs(r - 0.19) < 0.05, r - 0.19, 10))
    star = (qx + qy + np.maximum(qx, qy)) - 0.19
    region[star < 0] = cream
    line(np.where(np.abs(star) < 0.06, star * 0.5, 10))

    # Corner diamonds meet across the tile edges.
    ex, ey = 2 - qx, 2 - qy
    dia = ex + ey
    for rr, c in [(0.86, black), (0.74, cream), (0.6, ox), (0.34, black), (0.2, cream)]:
        region[dia < rr] = c
        brass[dia < rr] = 1e4
        line(np.where(np.abs(dia - rr) < 0.05, (dia - rr) * 0.707, 10))
    fan = (dia < 0.6) & (dia > 0.34)
    a2 = np.arctan2(ey, ex) / (np.pi / 12)
    region[fan] = np.where((np.floor(a2).astype(int) % 2 == 0)[fan], ox, teal)
    line(np.where(fan, (a2 - np.round(a2)) * (np.pi / 12) * np.hypot(ex, ey), 10))
    # Border lanes between medallions.
    for e, o in ((ex, ey), (ey, ex)):
        lane = (e < 0.17) & (dia >= 0.86)
        region[lane] = np.where((e < 0.075)[lane], cream, black)
        brass[lane] = 1e4
        line(np.where(lane, np.minimum(np.abs(e - 0.075), np.abs(e - 0.17)), 10))
        ticks = lane & (e < 0.075)
        t = o / 0.14
        region[ticks] = np.where((np.floor(t).astype(int) % 2 == 0)[ticks], cream, ox)
        line(np.where(ticks, (t - np.round(t)) * 0.14, 10))
        line(np.where(np.abs(e - 0.17) < 0.04, e - 0.17, 10))

    bases = np.array(
        [col(c) for c in ["cfc3a4", "25272a", "2c5547", "713029", "3c6e68"]]
    )
    chips = np.array(
        [
            [col(c) for c in row]
            for row in [
                ["e9e0c8", "d8c8a0", "f1ecdd", "a99d85", "bfae8c", "ddd2b8"],
                ["45494d", "17181a", "5e5a55", "8a857b", "232629", "33363a"],
                ["417565", "1d3d33", "588a76", "9fb09a", "24493c", "356354"],
                ["924238", "53201c", "a85c48", "c4907a", "641f1b", "7f342b"],
                ["5d948b", "27504c", "86aea2", "c8cdb8", "356660", "47807a"],
            ]
        ]
    )
    rgb = bases[region].astype(np.float32)
    rgb *= (1 + 0.05 * noise(120, 500, 0.2))[..., None]
    for count, fill, shrink in [(115, 0.8, 0.9), (230, 0.55, 0.8)]:
        d1, d2, cell, m = worley(count)
        keep = (rng.random(m) < fill)[cell]
        chip = smooth(0.4, 1.6, (d2 - d1) - (1 - shrink) * S / count) * keep
        pick = rng.integers(0, 6, m)[cell]
        rgb = mix(rgb, chips[region, pick], chip * 0.92)
    rgb *= (1 + 0.035 * noise(5, 40, 1.4))[..., None]

    h = 0.6 + noise(2, 9, 1.6) * 0.02 + noise(180, 500, 0.2) * 0.004
    # Walking lanes dull the polish.
    worn = smooth(0.1, 1.9, noise(2, 10, 1.3) + 0.25 * noise(40, 200, 0.8))
    matt = mix(rgb, col("a39b8c"), 0.34)
    matt = matt * (1 + 0.09 * noise(150, 500, 0.0))[..., None]
    rgb = mix(rgb, matt, worn * 0.8)
    scuffs = strokes(
        [
            (walk(*rng.uniform(0, S, 2), rng.uniform(0, 6.3), 4, 9, 0.12), 0.8)
            for _ in range(240)
        ]
    )
    rgb = mix(rgb, col("cfc8b8"), scuffs * worn * 0.45)

    strip = smooth(3.0, 1.9, brass)
    gold = col("c7a256") * (1 + 0.1 * noise(10, 200, 0.8))[..., None]
    gold = mix(gold, col("7a6a3e"), smooth(0.4, 1.8, noise(12, 90, 1.0)) * 0.6)
    gold = mix(gold, col("f0d999"), smooth(1.2, 0.0, brass) * 0.5)
    groove = np.exp(-(((brass - 3.4) / 0.9) ** 2))
    rgb *= (1 - 0.3 * groove)[..., None]
    rgb = mix(rgb, gold, strip)
    h = h + strip * 0.07 - groove * 0.05
    grime = smooth(0.7, 2.4, noise(3, 30, 1.2))
    rgb = mix(rgb, col("40372c"), grime * 0.22)
    d1, _, cell, m = worley(22)
    gum = smooth(6, 3.5, d1) * (rng.random(m) < 0.05)[cell]
    rgb = mix(rgb, col("4a443c"), gum * 0.6)
    return sat(rgb), h


def segment(x, y, a, b):
    """Distance and parameter of points against a segment."""
    ax, ay = a
    bx, by = b
    vx, vy = bx - ax, by - ay
    t = sat(((x - ax) * vx + (y - ay) * vy) / (vx * vx + vy * vy + 1e-9))
    return np.hypot(x - ax - t * vx, y - ay - t * vy), t


def bezier(p, n=28):
    t = np.linspace(0, 1, n)[:, None]
    p = [np.array(q, float) for q in p]
    return (
        (1 - t) ** 3 * p[0]
        + 3 * (1 - t) ** 2 * t * p[1]
        + 3 * (1 - t) * t * t * p[2]
        + t**3 * p[3]
    )


def relief():
    """Four cast deco panels, a metre square each, sculpted at 2x."""
    n = 1024
    gy, gx = (np.indices((n, n)).astype(np.float32) + 0.5) / n  # 0..1 per panel
    x = gx * 2 - 1  # -1..1, y down
    y = gy * 2 - 1
    ax = np.abs(x)
    px = 2.0 / n

    def bevel(sd, width):
        """sd negative inside. Rises from 0 at the outline to 1 at width."""
        return smooth(0, 1, sat(-sd / width))

    def box(cx, cy, hw, hh):
        return np.maximum(np.abs(x - cx) - hw, np.abs(y - cy) - hh)

    def lift(h, sd, level, width=0.02):
        m = smooth(px, -px, sd)
        prof = level - 0.055 * (1 - bevel(sd, width)) ** 2
        return h * (1 - m) + np.maximum(h, prof) * m

    def place(h, sd, level, width=0.02):
        m = smooth(px, -px, sd)
        prof = level - 0.07 * (1 - bevel(sd, width)) ** 2
        return h * (1 - m) + prof * m

    def frame():
        e = np.maximum(ax, np.abs(y))
        h = np.full((n, n), 0.88, np.float32)
        h = place(h, e - 0.975, 0.66, 0.025)
        h = place(h, e - 0.91, 0.48, 0.025)
        h = place(h, e - 0.85, 0.2, 0.02)
        # Little corner blocks break the moulding.
        corner = np.maximum(np.abs(ax - 0.905), np.abs(np.abs(y) - 0.905)) - 0.07
        h = place(h, corner, 0.96, 0.03)
        h = place(h, corner + 0.035, 0.78, 0.015)
        h[e > 0.992] = 0.1
        return h, e < 0.85

    # A: stepped chevrons around a fluted spine.
    h, field = frame()
    v = y * 1.0 + ax * 0.72
    for i in range(7):
        c = -0.66 + i * 0.245
        sd = np.maximum(np.abs(v - c) * 0.81 - 0.082, ax - 0.8)
        sd = np.maximum(sd, np.abs(y) - 0.81)
        h = lift(h, sd, 0.52 + 0.05 * (i % 2) + 0.06, 0.03)
        inner = np.maximum(np.abs(v - c) * 0.81 - 0.03, ax - 0.74)
        inner = np.maximum(inner, np.abs(y) - 0.78)
        h = place(h, inner, 0.43, 0.012) if i % 2 else lift(h, inner, 0.76, 0.02)
    spine = box(0, 0.0, 0.17, 0.81)
    h = place(h, spine, 0.66, 0.03)
    for k in (-1, 0, 1):
        flute = np.maximum(np.abs(x - k * 0.095) - 0.04, np.abs(y - 0.06) - 0.66)
        h = place(h, flute, 0.9, 0.04)
    for k, (w, lv) in enumerate([(0.25, 0.78), (0.18, 0.9), (0.11, 1.0)]):
        h = lift(h, box(0, -0.72 + k * 0.055, w, 0.035), lv, 0.02)
        h = lift(h, box(0, 0.75 - k * 0.055, w, 0.03), lv, 0.02)
    dia = (ax + np.abs(y + 0.02) * 0.6) - 0.2
    h = lift(h, dia * 0.86, 0.9, 0.05)
    h = lift(h, (dia + 0.09) * 0.86, 1.0, 0.04)
    panels = [np.where(np.maximum(ax, np.abs(y)) > 0, h, h)]

    # B: sunburst rising from a half disc.
    h, field = frame()
    cy = 0.62
    r = np.hypot(x, y - cy)
    th = np.arctan2(-(y - cy), x)
    rays = 13
    s = th / np.pi * rays
    k = np.floor(s).astype(int)
    across = np.abs(s - k - 0.5) * np.pi / rays * r
    half = 0.5 * np.pi / rays * r
    sd = np.maximum(across - half * 0.8, -(r - 0.36))
    outer = np.where(k % 2 == 0, 1.42, 1.17)
    sd = np.maximum(sd, r - outer)
    sd = np.maximum(sd, np.maximum(ax - 0.8, np.abs(y) - 0.8))
    sd = np.maximum(sd, y - cy)
    crest = sat(1 - across / (half * 0.8 + 1e-5))
    m = smooth(px, -px, sd)
    prof = np.where(k % 2 == 0, 0.5 + 0.34 * crest, 0.4 + 0.2 * np.sqrt(crest))
    h = h * (1 - m) + prof * m
    for rr, lv, tk in [(0.93, 0.74, 0.035), (0.81, 0.66, 0.02)]:
        arc = np.maximum(np.abs(r - rr) - tk, y - cy)
        arc = np.maximum(arc, ax - 0.82)
        h = lift(h, arc, lv, 0.025)
    for rr, lv in [(0.37, 0.72), (0.29, 0.55), (0.22, 0.86)]:
        h = place(h, np.maximum(r - rr, y - cy), lv, 0.028)
    dome = sat(1 - (r / 0.155) ** 2)
    m = smooth(px, -px, np.maximum(r - 0.155, y - cy))
    h = h * (1 - m) + (0.78 + 0.22 * np.sqrt(dome)) * m
    h = lift(h, box(0, 0.665, 0.8, 0.035), 0.82, 0.025)
    for i, (w, lv) in enumerate([(0.8, 0.6), (0.62, 0.48)]):
        h = lift(h, box(0, 0.735 + i * 0.05, w, 0.022), lv, 0.015)
    panels.append(h)

    # C: fountain of fern fronds over scalloped basins.
    h, field = frame()
    stems = []
    for side in (-1, 1):
        for p, wd, lv in [
            ([(0.03, 0.34), (0.05, -0.5), (0.5, -0.85), (0.68, -0.34)], 0.052, 0.9),
            ([(0.05, 0.38), (0.12, -0.14), (0.55, -0.36), (0.74, 0.1)], 0.046, 0.78),
            ([(0.07, 0.42), (0.2, 0.14), (0.48, 0.06), (0.63, 0.38)], 0.038, 0.66),
        ]:
            q = [(a * side, b) for a, b in p]
            stems.append((bezier(q, 34), wd, lv, side))
    for pts, wd, lv, side in stems[::-1]:
        d = np.full((n, n), 9.0, np.float32)
        along = np.zeros((n, n), np.float32)
        for i in range(len(pts) - 1):
            di, t = segment(x, y, pts[i], pts[i + 1])
            better = di < d
            d = np.where(better, di, d)
            along = np.where(better, (i + t) / (len(pts) - 1), along)
        sd = d - wd * (1 - 0.72 * along)
        h = place(h, sd, lv, wd * 0.7)
        # Leaflets along each frond.
        for t in np.linspace(0.16, 0.92, 9):
            i = int(t * (len(pts) - 1))
            a = pts[i]
            tang = pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]
            tang /= np.linalg.norm(tang)
            nor = np.array([-tang[1], tang[0]])
            if nor[1] > 0:
                nor = -nor
            end = a + (nor * 0.8 + tang * 0.75) * 0.14 * (1.15 - t * 0.55)
            di, tt = segment(x, y, a, end)
            leaf = di - 0.033 * np.sin(np.pi * (0.12 + 0.82 * tt)) * (1.1 - 0.4 * t)
            h = lift(h, leaf, lv - 0.07, 0.028)
        e = pts[-1]
        rr = np.hypot(x - e[0], y - e[1] - 0.05)
        h = lift(h, rr - 0.047, lv, 0.045)
    for k in (-1, 0, 1):
        jet = np.maximum(
            np.abs(x - k * 0.055) - 0.022, np.abs(y + 0.12) - (0.5 - abs(k) * 0.12)
        )
        h = place(h, jet, 0.94 - abs(k) * 0.1, 0.022)
    h = lift(h, np.hypot(x, y + 0.7) - 0.065, 1.0, 0.06)
    for i, (dx_, dy_) in enumerate([(0.2, -0.72), (0.73, -0.1), (0.72, 0.56)]):
        rr = np.hypot((ax - dx_) * 1.35, y - dy_ - np.maximum(0, ax - dx_) * 0)
        h = lift(h, rr - 0.052, 0.7, 0.045)
    for cy_, hw, lv in [(0.42, 0.36, 0.88), (0.6, 0.55, 0.8), (0.76, 0.76, 0.72)]:
        bowl = np.maximum(
            np.maximum(np.hypot(x / hw, (y - cy_) / 0.13) - 1, cy_ - y) * 0.13,
            ax - hw,
        )
        m = smooth(px, -px, bowl)
        flute = np.abs(np.sin(x / hw * np.pi * 4.5))
        h = h * (1 - m) + (lv - 0.2 + 0.2 * flute**0.5 - 0.05) * m
        h = lift(h, box(0, cy_ - 0.008, hw + 0.025, 0.024), lv + 0.08, 0.018)
    panels.append(h)

    # D: a fluted ziggurat against a stepped sky.
    h, field = frame()
    r = np.hypot(x, y + 0.2)
    th = np.arctan2(y + 0.2, x)
    for rr, lv in [(0.6, 0.34), (0.46, 0.42)]:
        sd = np.maximum(r - rr, np.maximum(ax - 0.8, np.abs(y) - 0.8))
        h = place(h, sd, lv, 0.02)
    for k in range(-2, 3):
        hw, top = 0.07, -0.72 + abs(k) * 0.14
        cloud_bar = np.maximum(
            np.abs(np.abs(x) - 0.69) - 0.1, np.abs(y - (-0.6 + k * 0.1)) - 0.026
        )
        h = lift(h, cloud_bar, 0.5 - 0.03 * abs(k), 0.02)
    tiers = [
        (0.78, 0.36, 0.8, 0.56),
        (0.61, 0.08, 0.8, 0.66),
        (0.44, -0.2, 0.8, 0.77),
        (0.27, -0.46, 0.8, 0.88),
        (0.12, -0.7, 0.8, 0.98),
    ]
    for i, (hw, top, bottom, lv) in enumerate(tiers):
        sd = box(0, (top + bottom) / 2, hw, (bottom - top) / 2)
        h = place(h, sd, lv, 0.022)
        fw = 0.085 if i < 4 else 0.08
        count = max(1, int(hw * 2 / fw))
        fw = (hw * 2 - 0.05) / count
        s = (x + hw - 0.025) / fw
        fr = np.abs(s - np.floor(s) - 0.5) * 2
        chan = np.maximum((fr - 0.7) * fw / 2, box(0, (top + 0.07 + 0.74) / 2, hw - 0.025, (0.74 - top - 0.07) / 2))
        m = smooth(px, -px, chan)
        depth = np.sqrt(sat(1 - (fr / 0.7) ** 2))
        h = h - m * depth * 0.085
        h = lift(h, box(0, top + 0.025, hw + 0.022, 0.028), lv + 0.035, 0.018)
    door = np.maximum(np.hypot(x, np.minimum(y - 0.56, 0)) - 0.11, y - 0.8)
    h = place(h, door - 0.05, 0.86, 0.03)
    h = place(h, door, 0.42, 0.02)
    h = place(h, box(0, 0.68, 0.012, 0.12), 0.62, 0.008)
    h = lift(h, box(0, 0.8, 0.82, 0.035), 0.74, 0.02)
    h = lift(h, box(0, -0.76, 0.028, 0.07), 0.9, 0.02)
    h = lift(h, np.hypot(x, y + 0.81) - 0.035, 1.0, 0.03)
    panels.append(h)

    full = np.block([[panels[0], panels[1]], [panels[2], panels[3]]])
    h = np.asarray(
        Image.fromarray(full.astype(np.float32), "F").resize(
            (S, S), Image.Resampling.BOX
        ),
        np.float32,
    )
    low, mid, fine = noise(2, 10, 1.4), noise(14, 90, 1.0), noise(150, 500, 0.3)
    h = h + mid * 0.004 + fine * 0.004
    pitd = smooth(1.9, 2.7, noise(60, 240, 0.4))
    h = h - pitd * 0.03
    occl = sat((blur(h, 9) - h) * 4)
    crev = sat((blur(h, 3) - h) * 9)
    proud = sat((h - blur(h, 6)) * 8)
    rgb = col("c29878") * (1 + 0.055 * mid + 0.035 * fine)[..., None]
    rgb = mix(rgb, col("a87358"), smooth(-0.4, 1.6, noise(4, 30, 1.3)) * 0.55)
    rgb = mix(rgb, col("c9a070"), smooth(0.6, 2.0, noise(3, 20, 1.3)) * 0.5)
    # Verdigris collects in the hollows and runs from them.
    patch = noise(4, 60, 1.2) + 0.3 * noise(50, 260, 0.6)
    verd = sat(occl * 1.2 + 0.15) * smooth(0.25, 1.2, patch)
    tail = runs(sat(crev * smooth(0.9, 2.0, patch)), 55, 1.8, 0.7)
    rgb = mix(rgb, col("7fa89a"), sat(verd * 0.9 + tail * 0.6))
    rgb = mix(rgb, col("e8c9a0"), proud * sat(0.7 + 0.3 * mid) * 0.62)
    soot = sat(occl * 1.1 + crev * 0.5)
    rgb = mix(rgb, col("4d4039"), soot * 0.72)
    # Upward faces gather dust and soot.
    up = sat((np.roll(h, -4, 0) - h) * 7)
    rgb = mix(rgb, col("665c54"), sat((h - np.roll(h, 5, 0)) * 6) * 0.45)
    rgb = mix(rgb, col("dcc3a4"), up * 0.18)
    grime = smooth(0.1, 2.3, low + 0.3 * mid)
    rgb = mix(rgb, rgb * col("83786f"), grime * 0.5)
    streak = smooth(0.6, 2.4, noise(8, 140, 0.8, sy=12))
    rgb *= (1 - 0.18 * streak)[..., None]
    rgb = mix(rgb, col("6b5548"), pitd * 0.5)
    return tone(rgb, 0.63), h


def plate():
    """Chequer plate: alternating raised lozenges, bolted at the corners."""
    cells = 14
    c = S / cells
    wx, wy = noise(30, 120, 1.0) * 0.4, noise(30, 120, 1.0) * 0.4
    xx, yy = (PX + wx) / c, (PY + wy) / c
    i, j = np.floor(xx), np.floor(yy)
    u, v = (xx - i - 0.5) * c, (yy - j - 0.5) * c
    flip = 1 - 2 * ((i + j).astype(int) % 2)
    a = (u + v * flip) * 0.7071
    b = (v - u * flip) * 0.7071
    d = np.hypot(np.maximum(np.abs(a) - 21, 0), b)
    bar = smooth(9.5, 4.0, d)
    top = smooth(6.0, 3.5, d)
    low, mid, fine = noise(2, 10, 1.4), noise(14, 90, 1.0), noise(150, 500, 0.3)
    h = 0.3 + bar * 0.45 + top * 0.04 + mid * 0.006 + fine * 0.006 + low * 0.01
    grit = noise(80, 400, 0.6)
    base = col("7d7b76") * (1 + 0.07 * mid + 0.06 * grit)[..., None]
    dirt = smooth(-0.6, 1.4, noise(5, 60, 1.2) + 0.35 * grit)
    base = mix(base, col("554a3f"), dirt * 0.8)
    rustf = smooth(0.8, 2.1, noise(6, 160, 1.15) + 0.25 * grit)
    rustcol = mix(col("533222"), col("855234"), smooth(-1, 1.3, noise(30, 300, 0.6)))
    base = mix(base, rustcol, rustf * 0.85)
    near = smooth(17, 8, d) * (1 - bar)
    base = mix(base, col("3c322a"), near * 0.6)
    steel = col("cdced0") * (1 + 0.045 * noise(3, 200, 0.6, sx=20) + 0.02 * mid)[
        ..., None
    ]
    steel = mix(steel, col("a2a19c"), smooth(0.0, 2.0, noise(4, 40, 1.2)) * 0.7)
    flank = mix(col("8d8a84"), rustcol, rustf * 0.6)
    rgb = mix(base, flank, smooth(9.5, 7.0, d))
    rgb = mix(rgb, steel, top * sat(1.05 - 0.3 * dirt * (rustf > 0.5)))
    paths = [
        (walk(*rng.uniform(0, S, 2), rng.normal(0.9, 0.5), 3, 13, 0.07), 0.9)
        for _ in range(520)
    ]
    scr = strokes(paths) * sat(0.25 + top)
    rgb = mix(rgb, col("e4e4e0"), scr * 0.5)
    h -= scr * 0.012
    # Plate joint along the tile edge, then bolts.
    ex = np.minimum(PX + 0.5, S - PX - 0.5)
    ey = np.minimum(PY + 0.5, S - PY - 0.5)
    e = np.minimum(ex, ey)
    border = smooth(23, 20, e)
    edge_rgb = mix(col("9b9993"), rustcol, smooth(0.0, 1.5, noise(8, 120, 1.1)) * 0.8)
    edge_rgb = edge_rgb * (1 + 0.06 * grit)[..., None]
    rgb = mix(rgb, edge_rgb, border)
    h = h * (1 - border) + (0.46 + 0.004 * grit) * border
    gap = smooth(5, 2, e)
    rgb = mix(rgb, col("241e19"), gap)
    h = h * (1 - gap) + 0.06 * gap
    lipdirt = np.exp(-(((e - 25) / 4.0) ** 2))
    rgb = mix(rgb, col("4a3d32"), lipdirt * 0.6)
    bolt = np.zeros((S, S), np.float32)
    seat = np.zeros((S, S), np.float32)
    slot = np.zeros((S, S), np.float32)
    for cx in (48, S / 2, S - 48):
        for cy in (48, S - 48):
            ix, dx, dy = window(cx, cy, 30)
            r = np.hypot(dx, dy).astype(np.float32)
            seat[ix] = np.maximum(seat[ix], smooth(25, 22, r))
            dome = np.sqrt(sat(1 - (r / 17) ** 2)) * 0.55 + 0.45
            bolt[ix] = np.maximum(bolt[ix], dome.astype(np.float32) * smooth(17, 15, r))
            a0 = rng.uniform(0, 3.14)
            across = np.abs(-dx * np.sin(a0) + dy * np.cos(a0))
            slot[ix] = np.maximum(
                slot[ix], (smooth(3.4, 2.0, across) * smooth(13, 11, r)).astype(np.float32)
            )
    rgb = mix(rgb, col("6d5340"), seat)
    h = np.where(seat > 0, h * (1 - seat) + 0.5 * seat, h)
    rgb = mix(rgb, col("bdbab3") * (1 + 0.05 * grit)[..., None], smooth(0, 0.15, bolt))
    h = h + bolt * 0.34 - slot * 0.13
    rgb = mix(rgb, col("332a22"), slot)
    ring = sat(blur(smooth(0, 0.2, bolt), 3) * 1.6 - smooth(0, 0.2, bolt))
    rgb *= (1 - 0.45 * ring)[..., None]
    oil = smooth(1.2, 2.4, noise(3, 20, 1.3))
    rgb = mix(rgb, col("33291f"), oil * 0.45)
    rgb = cavity(rgb, h, 4, 0.35)
    return tone(rgb, 0.66), h


def setts():
    """Granite setts laid in segmental arcs, two bays in 2 m."""
    ncourse = 15
    pitch = S / ncourse
    arc = 58 * np.sin(np.pi * ((PX + 0.5) % 512) / 512)
    wx = noise(8, 40, 1.2) * 2.4 + noise(40, 160, 1.0) * 0.8
    wy = noise(8, 40, 1.2) * 2.4 + noise(40, 160, 1.0) * 0.8
    rows = np.arange(ncourse + 1) * pitch
    cols = []
    for r in range(ncourse):
        # Stones shorten toward the springing of each arc.
        e = []
        for bay in (0, 512):
            widths = rng.uniform(66, 108, 6)
            e += list(bay + np.concatenate([[0], np.cumsum(widths)])[:-1] * 512 / widths.sum())
        cols.append(np.array(e + [S], np.float32))
    ids, dl, dr, dt, db, w, hh, n = courses(PY + arc + wy, PX + wx, rows, cols)
    radius = rng.uniform(11, 22, n).astype(np.float32)[ids]
    d = rounded(dl, dr, dt, db, radius) - sat(noise(20, 80, 1.0) - 1.0) * 3
    p = rng.uniform(-1, 1, (n, 8)).astype(np.float32)[ids]
    u, v = dl / w - 0.5, dt / hh - 0.5
    face = smooth(2.6, 5.0, d)
    dome = np.sqrt(sat(1 - (1 - sat((d - 2.6) / 19)) ** 2))
    mid, fine = noise(20, 120, 1.0), noise(150, 500, 0.3)
    crown = sat(1 - (u * u + v * v) * 2.6)
    top = (
        0.52
        + p[..., 0] * 0.09
        + u * p[..., 1] * 0.14
        + v * p[..., 2] * 0.14
        + crown * 0.14
        + mid * 0.016
        + noise(10, 40, 1.4) * 0.018
    )
    joint = 0.08 + 0.03 * noise(40, 200, 0.7)
    h = joint * (1 - face) + face * (0.2 + (top - 0.2) * (0.25 + 0.75 * dome))
    h += fine * 0.008

    palette = np.array(
        [col(c) for c in ["9d9c9b", "8a8e93", "aba29a", "76777b", "a7998f", "b4b2ae"]]
    )
    pick = rng.integers(0, len(palette), n)[ids]
    rgb = palette[pick] * (1 + 0.05 * p[..., 3] + 0.04 * mid)[..., None]
    for count, chance, colour, amount in [
        (210, 0.26, "d4cfc6", 0.55),
        (190, 0.22, "3c3c42", 0.6),
        (150, 0.12, "ad8a7e", 0.55),
    ]:
        d1, _, cell, m = worley(count)
        grain = smooth(3.0, 1.4, d1) * (rng.random(m) < chance)[cell]
        rgb = mix(rgb, col(colour), grain * amount * face)
    polish = sat(dome * crown * 1.4) * face
    rgb = mix(rgb, col("cfccc4"), polish * sat(0.38 + 0.2 * p[..., 4]))
    rgb = rgb * (1 - 0.28 * (1 - dome) * face)[..., None]
    grit = noise(100, 420, 0.4)
    dirt = mix(col("2f2a25"), col("5e5347"), smooth(-0.8, 1.8, grit))
    d1, _, cell, m = worley(130)
    pebble = smooth(3.6, 2.0, d1) * (rng.random(m) < 0.28)[cell]
    dirt = mix(dirt, col("8d857a"), pebble * 0.8)
    h += (1 - face) * pebble * 0.07
    creep = sat((1 - smooth(4, 17, d)) * (0.55 + 0.45 * noise(8, 70, 1.0)))
    rgb = mix(rgb, col("4f473d"), creep * 0.6)
    rgb = mix(rgb, dirt, 1 - smooth(1.8, 4.6, d))
    wetdirt = smooth(0.3, 1.8, noise(3, 18, 1.4))
    rgb = mix(rgb, rgb * col("877c70"), wetdirt * 0.5)
    moss = smooth(1.1, 2.1, noise(4, 30, 1.2) + 0.4 * noise(90, 300, 0.4))
    rgb = mix(rgb, col("566040"), moss * (1 - smooth(3, 12, d)) * 0.7)
    rgb = cavity(rgb, h, 6, 0.3)
    return tone(rgb, 0.6), h


# ---------------------------------------------------------------- foliage


def bleed_colour(rgb, alpha):
    """Push opaque colour into transparent texels so filtering has no fringe."""
    empty = alpha < 0.5
    _, (iy, ix) = distance_transform_edt(empty, return_indices=True)
    spread = rgb[iy, ix]
    spread = np.stack([gaussian_filter(spread[..., c], 3) for c in range(3)], 2)
    return np.where((alpha < 0.02)[..., None], spread, rgb)


def foliage():
    k = 2
    n = S * k
    layer = Image.new("RGBA", (n, n), (0, 0, 0, 0))
    d = ImageDraw.Draw(layer)
    greens = [
        "24391f",
        "2f4a27",
        "3d5c2c",
        "4b6b31",
        "59763a",
        "31503a",
        "6b8440",
        "3a5134",
    ]
    centre = n / 2
    clusters = []
    for _ in range(200):
        a, r = rng.uniform(0, 2 * np.pi), np.sqrt(rng.random())
        lobe = 1 + 0.14 * np.sin(a * 5 + 1.3) + 0.09 * np.sin(a * 11)
        rad = r * 0.405 * n * lobe
        clusters.append((centre + np.cos(a) * rad, centre + np.sin(a) * rad, r))
    # Woody structure first.
    for cx, cy, _ in clusters[::3]:
        mx = (cx + centre) / 2 + rng.uniform(-60, 60)
        my = (cy + centre * 1.15) / 2 + rng.uniform(-60, 60)
        pts = [(centre, centre * 1.2), (mx, my), (cx, cy)]
        d.line(pts[:2], fill="#3a2c20ff", width=12)
        d.line(pts[1:], fill="#47372 6ff".replace(" ", ""), width=6)

    def leaf(x, y, ang, length, width, shade, light):
        base = col(greens[int(rng.integers(len(greens)))]) * light
        ca, sa = np.cos(ang), np.sin(ang)

        def pt(u, v):
            return (x + u * ca - v * sa, y + u * sa + v * ca)

        ts = np.linspace(0, 1, 9)
        prof = np.sin(np.pi * ts) ** 0.8 * (1 - 0.35 * ts) * width
        upper = [pt(t * length, p) for t, p in zip(ts, prof)]
        lower = [pt(t * length, -p) for t, p in zip(ts, prof)]
        mid = [pt(t * length, 0) for t in ts]

        def c(f):
            return tuple(int(v) for v in np.clip(base * f * 255, 0, 255)) + (255,)

        d.polygon(upper + lower[::-1], fill=c(0.72))
        d.polygon(upper + mid[::-1], fill=c(1.0 + shade))
        d.polygon(lower + mid[::-1], fill=c(0.82 + shade * 0.4))
        d.line(mid[:-1], fill=c(1.5), width=2)
        for t in (0.3, 0.5, 0.7):
            i = int(t * 8)
            for side in (upper, lower):
                d.line((mid[i - 1], side[min(i + 1, 8)]), fill=c(1.2), width=1)

    order = sorted(range(len(clusters)), key=lambda i: rng.random())
    for depth, light in enumerate([0.55, 0.78, 1.0, 1.18]):
        for i in order[depth::4] + order[(depth + 2) % 4 :: 9]:
            cx, cy, _ = clusters[i]
            a0 = rng.uniform(0, 2 * np.pi)
            for t in range(17):
                ang = a0 + t * 2.4 + rng.uniform(-0.4, 0.4)
                rr = rng.uniform(0, 62)
                x, y = cx + np.cos(ang) * rr, cy + np.sin(ang) * rr
                length = rng.uniform(48, 84)
                top = 1 + 0.22 * (centre - y) / centre
                leaf(
                    x,
                    y,
                    ang + rng.uniform(-0.5, 0.5),
                    length,
                    length * rng.uniform(0.2, 0.31),
                    rng.uniform(-0.05, 0.28),
                    light * top,
                )
    pre = np.asarray(layer, np.float32) / 255
    pre[..., :3] *= pre[..., 3:]
    pre = pre.reshape(S, k, S, k, 4).mean((1, 3))
    a = pre[..., 3]
    rgb = pre[..., :3] / np.maximum(a, 1e-3)[..., None]
    rgb = rgb * (1 + 0.07 * noise(60, 300, 0.4) + 0.08 * noise(4, 20, 1.3))[..., None]
    rgb = bleed_colour(sat(rgb), a)
    return sat(rgb), a


# ---------------------------------------------------------------- painting

# The interiors share one worn, dry-brush hand: slate, soot and nicotine with
# a rare blood red. Nothing is outlined and nothing bakes a pool of light,
# because the renderer lights these rooms itself.
SOOT, GUN, STEEL, BOTTLE, OXBLOOD = "1b1a19", "3b4044", "565c5e", "22362e", "42201d"
NICOTINE, PLASTER, IVORY, TARNISH, BLOOD = "7d6a44", "5f5c52", "a69c84", "7c6438", "861812"
WOOD, WOOD_DARK, IRON = "4a3222", "2c1e16", "23272a"


class Painter:
    """A small shaded canvas. Coordinates are in final pixels of one cell."""

    def __init__(self, w, h, k):
        self.k, self.w, self.h = k, w, h
        self.W, self.H = w * k, h * k
        self.rgb = np.zeros((self.H, self.W, 3), np.float32)
        self.a = np.zeros((self.H, self.W), np.float32)
        self.e = np.zeros((self.H, self.W), np.float32)
        self.lit = np.zeros((self.H, self.W, 3), np.float32)
        yy, xx = np.indices((self.H, self.W)).astype(np.float32)
        self.x, self.y = (xx + 0.5) / k, (yy + 0.5) / k
        self.grain = self.cloud(0.45)
        self.mottle = self.cloud(3.5)
        self.patch = self.cloud(13)
        self.ragged = self.cloud(1.3)
        self.brush = self.cloud(8, 0.7)

    def cloud(self, sy, sx=None):
        """Unit noise with a feature size in cell pixels."""
        g = rng.standard_normal((self.H, self.W)).astype(np.float32)
        a = gaussian_filter(g, (sy * self.k, (sy if sx is None else sx) * self.k))
        return a / (a.std() + 1e-9)

    def box(self, pts, pad):
        k = self.k
        xs = [p[0] for p in pts]
        ys = [p[1] for p in pts]
        x0, x1 = int((min(xs) - pad) * k), int((max(xs) + pad) * k) + 1
        y0, y1 = int((min(ys) - pad) * k), int((max(ys) + pad) * k) + 1
        return x0, y0, x1, y1

    def crop(self, m, x0, y0):
        cx0, cy0 = max(x0, 0), max(y0, 0)
        cx1, cy1 = min(x0 + m.shape[1], self.W), min(y0 + m.shape[0], self.H)
        if cx1 <= cx0 or cy1 <= cy0:
            return None
        return (slice(cy0, cy1), slice(cx0, cx1)), m[
            cy0 - y0 : cy1 - y0, cx0 - x0 : cx1 - x0
        ]

    def mask(self, kind, pts, width=1, radius=0):
        k = self.k
        x0, y0, x1, y1 = self.box(pts, width + 2)
        im = Image.new("L", (x1 - x0, y1 - y0))
        d = ImageDraw.Draw(im)
        q = [(x * k - x0, y * k - y0) for x, y in pts]
        if kind == "rect":
            d.rounded_rectangle(
                (q[0][0], q[0][1], q[1][0] - 1, q[1][1] - 1), radius * k, fill=255
            )
        elif kind == "ell":
            d.ellipse((q[0][0], q[0][1], q[1][0] - 1, q[1][1] - 1), fill=255)
        elif kind == "poly":
            d.polygon(q, fill=255)
        else:
            d.line(q, fill=255, width=max(1, int(width * k)), joint="curve")
        return self.crop(np.asarray(im, np.float32) / 255, x0, y0)

    def paint(
        self,
        found,
        colour,
        depth=0.0,
        grad=0.12,
        shadow=0.0,
        tex=1.0,
        alpha=1.0,
        emit=0.0,
        wear=0.0,
        rough=0.55,
        sheen=0.0,
    ):
        if found is None:
            return
        sl, m = found
        k = self.k
        ys, xs = sl
        if shadow:
            off = int(3.5 * k)
            pad = off * 3
            yo = slice(ys.start, min(ys.stop + pad, self.H))
            xo = slice(xs.start, min(xs.stop + pad, self.W))
            big = np.zeros((yo.stop - yo.start, xo.stop - xo.start), np.float32)
            part = m[: max(big.shape[0] - off, 0), : max(big.shape[1] - off, 0)]
            big[off : off + part.shape[0], off : off + part.shape[1]] = part
            big = gaussian_filter(big, k * 2.4, mode="constant")
            self.rgb[yo, xo] *= (1 - shadow * big)[..., None]
        area = m.sum() / max(1.0, float(sum(m.shape))) / k
        if rough and area > 3 and not emit:
            soft = gaussian_filter(m, k * 0.6)
            m = np.clip((soft - 0.5 + self.ragged[sl] * 0.11 * rough) * 3.5 + 0.5, 0, 1)
            m = m.astype(np.float32)
        c = np.broadcast_to(
            col(colour) if isinstance(colour, str) else colour, m.shape + (3,)
        ).astype(np.float32).copy()
        if grad:
            t = np.linspace(0.5, -0.5, m.shape[0], dtype=np.float32)
            c *= (1 + grad * t)[:, None, None]
        if sheen:
            t = np.linspace(-1, 1, m.shape[1], dtype=np.float32)
            c += (sheen * np.exp(-(((t + 0.4) / 0.2) ** 2)))[None, :, None]
        if (depth or wear) and min(m.shape) > 4:
            dist = distance_transform_edt(np.pad(m > 0.5, 1))[1:-1, 1:-1]
            dist = dist.astype(np.float32)
            if depth:
                b = depth * k
                prof = gaussian_filter(np.minimum(dist / b, 1), k * 0.7)
                slope = (np.gradient(prof, axis=0) + np.gradient(prof, axis=1)) * b
                c *= (1 + np.clip(slope * 0.2, -0.4, 0.28))[..., None]
                c *= (0.82 + 0.18 * prof)[..., None]
            if wear:
                worn = smooth(3.0 * k, 0.6 * k, dist) * smooth(
                    0.35, 1.5, self.mottle[sl] + 0.6 * self.grain[sl]
                )
                scuff = smooth(1.7, 2.6, self.patch[sl] * 0.5 + self.mottle[sl])
                worn = sat(worn * wear + scuff * wear * 0.6)
                c = c + worn[..., None] * (col("6c665a") - c) * 0.45
        if tex:
            v = (
                0.055 * self.grain[sl]
                + 0.055 * self.mottle[sl]
                + 0.06 * self.patch[sl]
                + 0.045 * self.brush[sl]
            )
            c *= np.clip(1 + tex * v, 0.55, 1.45)[..., None]
        m = m * alpha
        self.rgb[sl] = self.rgb[sl] * (1 - m[..., None]) + c * m[..., None]
        self.a[sl] = self.a[sl] + m * (1 - self.a[sl])
        self.e[sl] = self.e[sl] * (1 - m) + emit * m
        if emit:
            self.lit[sl] = self.lit[sl] * (1 - m[..., None]) + c * m[..., None]

    def rect(self, x0, y0, x1, y1, colour, r=0, **kw):
        self.paint(self.mask("rect", [(x0, y0), (x1, y1)], radius=r), colour, **kw)

    def ell(self, x0, y0, x1, y1, colour, **kw):
        self.paint(self.mask("ell", [(x0, y0), (x1, y1)]), colour, **kw)

    def disc(self, x, y, r, colour, **kw):
        self.ell(x - r, y - r, x + r, y + r, colour, **kw)

    def poly(self, pts, colour, **kw):
        self.paint(self.mask("poly", pts), colour, **kw)

    def line(self, pts, width, colour, **kw):
        kw.setdefault("rough", 0)
        self.paint(self.mask("line", pts, width=width), colour, **kw)

    def words(self, text, cx, cy, cap, widest, colour, **kw):
        k = self.k
        m = type_mask(text, cap * k, widest * k)
        a = np.asarray(m, np.float32) / 255
        found = self.crop(a, int(cx * k - m.width / 2), int(cy * k - m.height / 2))
        kw.setdefault("rough", 0)
        self.paint(found, colour, **kw)

    def mark(self, cx, cy, s, colour, **kw):
        """The Council's needle."""
        k = self.k
        x0, y0, x1, y1 = self.box([(cx - s, cy - s * 1.1), (cx + s, cy + s * 1.1)], 1)
        im = Image.new("L", (x1 - x0, y1 - y0))
        emblem(ImageDraw.Draw(im), cx * k - x0, cy * k - y0, s * k, 255)
        kw.setdefault("rough", 0)
        self.paint(self.crop(np.asarray(im, np.float32) / 255, x0, y0), colour, **kw)

    def shade(self, x0, y0, x1, y1, strength=0.5, soft=4.0, alpha=None):
        """Contact shadow or soot: darkens, and can lay coverage on nothing."""
        found = self.mask("ell", [(x0, y0), (x1, y1)])
        if found is None:
            return
        big = np.zeros((self.H, self.W), np.float32)
        big[found[0]] = found[1]
        big = gaussian_filter(big, soft * self.k, mode="constant")
        if alpha is None:
            self.rgb *= (1 - strength * big)[..., None]
        else:
            m = big * alpha
            self.rgb = self.rgb * (1 - m[..., None]) + col("0b0a09") * m[..., None]
            self.a = self.a + m * (1 - self.a)

    def down(self, rgb=None):
        k = self.k
        h, w = self.h, self.w
        rgb = self.rgb if rgb is None else rgb
        pre = rgb * self.a[..., None]
        pre = pre.reshape(h, k, w, k, 3).mean((1, 3))
        a = self.a.reshape(h, k, w, k).mean((1, 3))
        e = self.e.reshape(h, k, w, k).mean((1, 3))
        return sat(pre / np.maximum(a, 1e-3)[..., None]), a, e


def dabs(c, strength):
    """Broad, broken brush strokes over the finished surface."""
    W, H, k = c.W, c.H, c.k
    im = Image.new("L", (W, H), 128)
    d = ImageDraw.Draw(im)
    for _ in range(520):
        x, y = rng.uniform(0, W), rng.uniform(0, H)
        length, width = rng.uniform(8, 34) * k, rng.uniform(2, 8) * k
        a = np.pi / 2 + rng.normal() * 0.14
        ux, uy = np.cos(a) * length / 2, np.sin(a) * length / 2
        vx, vy = -np.sin(a) * width / 2, np.cos(a) * width / 2
        d.polygon(
            [(x - ux - vx, y - uy - vy), (x + ux - vx * 0.6, y + uy - vy * 0.6),
             (x + ux + vx, y + uy + vy), (x - ux + vx * 0.7, y - uy + vy * 0.7)],
            fill=int(128 + rng.normal() * 46),
        )  # fmt: skip
    f = (np.asarray(im, np.float32) - 128) / 128
    f = gaussian_filter(f + c.grain * 0.12 * (np.abs(f) > 0.04), 0.5 * k)
    return 1 + f * strength


def finish(rgb, emit, target):
    """Desaturate, cool the shadows, warm the lights and set the key."""
    grey = lum(rgb)[..., None]
    rgb = rgb * 0.8 + grey * 0.2
    dark = smooth(0.3, 0.04, grey[..., 0])[..., None]
    rgb = rgb * (1 + dark * np.array([-0.07, 0.0, 0.09], np.float32))
    rgb = rgb * (1 + (1 - dark) * np.array([0.035, 0.005, -0.045], np.float32))
    keep = emit < 0.3
    for _ in range(3):
        rgb = rgb * (target / lum(rgb)[keep].mean())
        rgb = np.where(rgb > 0.6, 0.6 + 0.3 * np.tanh((rgb - 0.6) / 0.3), rgb)
    return sat(rgb)


# ---------------------------------------------------------------- rooms


def plaster_wall(c, base, damp=1.0):
    c.rgb[:] = col(base)
    c.a[:] = 1
    v = 0.09 * c.patch + 0.07 * c.mottle + 0.05 * c.grain + 0.04 * c.brush
    c.rgb *= np.clip(1 + v, 0.6, 1.4)[..., None]
    wet = c.cloud(18) + 0.35 * c.cloud(3)
    c.rgb = mix(c.rgb, c.rgb * col("8d8a70"), smooth(0.7, 1.1, wet) * 0.55 * damp)
    c.rgb = mix(c.rgb, col("4f3f27"), np.exp(-(((wet - 0.85) / 0.09) ** 2)) * 0.4 * damp)
    mould = smooth(1.3, 2.4, c.cloud(6) + 0.8 * c.grain) * smooth(120, 256, c.y)
    c.rgb = mix(c.rgb, col("1e261d"), mould * 0.7 * damp)


def cracks(c, count, start=None):
    for _ in range(count):
        x, y = (rng.uniform(10, 246), rng.uniform(10, 200)) if start is None else start
        pts = walk(float(x), float(y), float(rng.uniform(0.4, 2.7)), 22, 5.0, 0.5)
        c.line(pts, 0.8, "181512", alpha=0.75)
        c.line([(px + 1, py + 0.6) for px, py in pts], 0.5, "8d877a", alpha=0.35)


def lath_hole(c, pts):
    """Plaster fallen away: split laths over a black cavity, a thick lip round."""
    sl, m = c.mask("poly", pts)
    k = c.k
    soft = gaussian_filter(m, k * 1.5)
    rough = c.ragged[sl] * 0.2 + c.mottle[sl] * 0.16
    hole = np.clip((soft - 0.5 + rough) * 5 + 0.5, 0, 1).astype(np.float32)
    x, y = c.x[sl], c.y[sl] + c.mottle[sl] * 0.8
    row = np.floor(y / 11).astype(int)
    tint = rng.uniform(0.75, 1.2, 64).astype(np.float32)[row % 64]
    across = y % 11
    lath = smooth(1.6, 2.4, across) * smooth(9.4, 8.6, across)
    grain = 1 + 0.22 * np.sin(x * 0.19 + y * 2.3 + c.mottle[sl] * 2) + 0.1 * c.grain[sl]
    wood_ = col("665138") * (tint * grain * (1.12 - 0.04 * across))[..., None]
    inside = mix(np.zeros_like(wood_) + col("0b0907"), wood_, lath)
    # Keys of old mortar squeezed between the laths.
    keys = smooth(0.6, 1.4, c.cloud(2.2)[sl]) * (1 - lath)
    inside = mix(inside, col("56524a"), keys * 0.8)
    off = int(6 * k)
    cast = hole * (1 - np.roll(hole, (off, off // 2), (0, 1)))
    inside *= (1 - 0.7 * gaussian_filter(cast, k * 1.5))[..., None]
    lip = sat(gaussian_filter(hole, k * 1.8) * 2.6) * (1 - hole)
    face = c.rgb[sl] + lip[..., None] * (col("a19c8c") - c.rgb[sl]) * 0.6
    c.rgb[sl] = face * (1 - hole[..., None]) + inside * hole[..., None]


def skirting(c, colour=WOOD_DARK):
    c.rect(0, 240, 256, 256, colour, depth=3, wear=0.8)
    c.rect(0, 238, 256, 241, "100d0b", rough=0)


def pipe(c, pts, width, colour="33383a"):
    c.line(pts, width, colour, shadow=0.55)
    c.line([(x - width * 0.22, y) for x, y in pts], width * 0.18, "7d8483", alpha=0.45)
    c.line([(x + width * 0.3, y) for x, y in pts], width * 0.3, "0e0f10", alpha=0.6)


def bracket(c, x, y, w):
    c.rect(x - w / 2 - 3, y - 3, x + w / 2 + 3, y + 3, IRON, depth=1.5, shadow=0.4)
    for s in (-1, 1):
        c.disc(x + s * (w / 2 + 1), y, 1.3, "6d5c42", rough=0)
    c.line([(x + 1, y + 3), (x + float(rng.uniform(-2, 3)), y + float(rng.uniform(20, 46)))], 2.4, "4d2a17", alpha=0.5)


def frame(c, x0, y0, x1, y1, colour=TARNISH, inner=SOOT, t=5):
    c.rect(x0, y0, x1, y1, colour, depth=3, wear=0.9, shadow=0.6)
    c.rect(x0 + t, y0 + t, x1 - t, y1 - t, inner, rough=0.3)


def paper(c, x, y, w, h, lean=0.0, colour="8f876f", lines=True):
    pts = [(x, y), (x + w, y + lean), (x + w - lean, y + h + lean), (x - lean, y + h)]
    c.poly(pts, colour, shadow=0.45, grad=0.2, rough=0.8)
    if lines:
        c.rect(x + 3, y + 3, x + w - 4, y + 7, "24201b", alpha=0.85, rough=0)
        for yy in np.arange(y + 11, y + h - 3, 3.0):
            c.line([(x + 3, yy), (x + w - 3 - float(rng.uniform(0, w * 0.3)), yy + lean * 0.5)], 0.9, "37322a", alpha=0.6)


def photograph(c, x, y, w, h):
    """A surveillance print of a building. No one is in it."""
    c.rect(x, y, x + w, y + h, "a39a83", shadow=0.45)
    c.rect(x + 2.5, y + 2.5, x + w - 2.5, y + h - 2.5, "55524a", grad=0.5, rough=0.2)
    if rng.random() < 0.4:  # one frontage, rows of blind windows
        c.rect(x + 8, y + 7, x + w - 8, y + h - 3, "23221f", rough=0.2)
        for wy in np.arange(y + 11, y + h - 12, 6.0):
            for wx in np.arange(x + 12, x + w - 14, 6.0):
                c.rect(wx, wy, wx + 3, wy + 3.4, "8b8676", rough=0, alpha=float(rng.uniform(0.3, 0.9)))
        c.ell(x + w / 2 - 5, y + h - 13, x + w / 2 + 5, y + h - 2, "0e0e0d", rough=0)
        return
    xx = x + 4
    while xx < x + w - 7:
        bw = float(rng.uniform(5, 11))
        bh = float(rng.uniform(0.35, 0.8)) * (h - 8)
        c.rect(xx, y + h - 3 - bh, min(xx + bw, x + w - 3), y + h - 3, "1d1d1c", rough=0.2)
        for wy in np.arange(y + h - bh, y + h - 6, 4.0):
            c.rect(xx + 1.5, wy, xx + 3, wy + 1.6, "8b8676", rough=0, alpha=0.7)
        xx += bw + 1


def pin(c, x, y, colour=BLOOD):
    c.disc(x, y, 2.4, colour, depth=1.6, shadow=0.6, rough=0)


def locks(c, x, y, kind):
    if kind == 0:  # rim latch
        c.rect(x - 14, y - 7, x + 4, y + 7, "5b5344", depth=2, shadow=0.55, wear=0.8)
        c.disc(x - 8, y, 2.6, "171412", rough=0)
    elif kind == 1:  # deadbolt
        c.rect(x - 18, y - 5, x + 8, y + 5, "3a3f41", depth=2, shadow=0.55, wear=0.8)
        c.rect(x - 4, y - 2.5, x + 15, y + 2.5, "7b7f7d", depth=1.5, sheen=0.12)
    else:  # hasp and padlock
        c.rect(x - 14, y - 3, x + 12, y + 3, "454a4c", depth=1.5, shadow=0.4)
        c.line([(x - 4, y + 3), (x - 4, y + 9), (x + 4, y + 9), (x + 4, y + 3)], 2.2, "7d807c")
        c.rect(x - 8, y + 8, x + 8, y + 21, TARNISH, r=3, depth=3, shadow=0.55, wear=0.7)


def can(c, x, base, w, h, colour, band=IVORY):
    c.rect(x, base - h, x + w, base, colour, r=1.5, depth=2, sheen=0.1, wear=0.7, shadow=0.4)
    c.rect(x + 1, base - h * 0.68, x + w - 1, base - h * 0.32, band, alpha=0.8, rough=0.2)
    c.mark(x + w / 2, base - h * 0.5, h * 0.14, SOOT, alpha=0.85)
    c.rect(x - 0.5, base - h - 1, x + w + 0.5, base - h + 1.2, "6f6f69", rough=0)


def bottle(c, x, base, w, h, colour, shadow=0.4):
    c.rect(x - w / 2, base - h * 0.66, x + w / 2, base, colour, r=w * 0.26, sheen=0.14, shadow=shadow, depth=1.5)
    c.rect(x - w * 0.17, base - h, x + w * 0.17, base - h * 0.6, colour, sheen=0.09)
    c.rect(x - w * 0.2, base - h - 1.5, x + w * 0.2, base - h + 2, "4a3a28", rough=0)
    c.rect(x - w / 2 + 0.8, base - h * 0.45, x + w / 2 - 0.8, base - h * 0.22, "8d8268", alpha=0.85, rough=0.3)


def shelf(c, x0, x1, y, colour=WOOD_DARK):
    c.rect(x0, y, x1, y + 6, colour, depth=1.5, wear=1.0, shadow=0.65)
    for x in (x0 + 9, x1 - 13):
        c.poly([(x, y + 6), (x + 4, y + 6), (x + 4, y + 17)], IRON, rough=0)


def dial(c, x, y, w, h, colour="d99a3e"):
    c.rect(x - w / 2 - 1.5, y - h / 2 - 1.5, x + w / 2 + 1.5, y + h / 2 + 1.5, "17130f", rough=0)
    c.rect(x - w / 2, y - h / 2, x + w / 2, y + h / 2, colour, r=1.5, emit=1.0, tex=0.25, grad=0.3)
    for t in np.arange(x - w / 2 + 2, x + w / 2 - 1, 3.0):
        c.line([(t, y - h / 2 + 1), (t, y)], 0.7, "3c2410", alpha=0.9)
    c.line([(x + w * 0.12, y - h / 2), (x + w * 0.12, y + h / 2)], 1.0, "6e120c")


def radio_set(c, x, base, w, h, lit=True):
    c.rect(x, base - h, x + w, base, "2f2018", r=w * 0.22, depth=4, wear=0.8, shadow=0.55, sheen=0.05)
    c.rect(x + w * 0.14, base - h * 0.84, x + w * 0.86, base - h * 0.45, "4c4232", r=3, depth=2)
    for t in np.arange(x + w * 0.2, x + w * 0.82, 3.6):
        c.line([(t, base - h * 0.82), (t, base - h * 0.47)], 1.3, "17120e")
    if lit:
        dial(c, x + w * 0.5, base - h * 0.28, w * 0.44, h * 0.15)
    else:
        c.rect(x + w * 0.28, base - h * 0.35, x + w * 0.72, base - h * 0.2, "3d3526", r=2)
    for t in (0.14, 0.86):
        c.disc(x + w * t, base - h * 0.22, 2.8, "6e5a36", depth=1.5, rough=0)


def clock_face(c, x, y, r):
    c.disc(x, y, r + 4, IRON, depth=3, shadow=0.55, wear=0.8)
    c.disc(x, y, r, "918a74", tex=0.8, rough=0.2)
    for i in range(12):
        a = i * np.pi / 6
        c.line([(x + np.cos(a) * r * 0.72, y + np.sin(a) * r * 0.72), (x + np.cos(a) * r * 0.9, y + np.sin(a) * r * 0.9)], 1.0, SOOT)
    c.line([(x, y), (x - r * 0.45, y - r * 0.2)], 2.0, SOOT)
    c.line([(x, y), (x + r * 0.1, y - r * 0.75)], 1.3, SOOT)
    c.disc(x, y, 1.6, BLOOD, rough=0)
    c.line([(x - r * 0.7, y - r * 0.4), (x + r * 0.2, y - r * 0.9)], 2.2, "d5d8d0", alpha=0.12)


def cabinet(c, x0, x1, y0, open_rows=()):
    c.rect(x0, y0, x1, 256, "363d3e", depth=3, wear=0.9, shadow=0.55)
    h = (250 - y0) / 4
    for r in range(4):
        y = y0 + 4 + r * h
        if r in open_rows:
            c.rect(x0 + 4, y, x1 - 4, y + h - 5, "0c0c0c", rough=0.3)
            for k, t in enumerate(np.arange(x0 + 8, x1 - 10, 5.0)):
                top = y + 2 + float(rng.uniform(-2, 8))
                c.rect(t, top, t + 3.6, y + h - 12, ["7c6c48", "928668", "5f5238"][k % 3], rough=0.5)
            y += 7
            c.rect(x0 + 1, y + 4, x1 - 1, y + h - 3, "464e4f", depth=3, wear=1.0, shadow=0.7)
        else:
            c.rect(x0 + 4, y, x1 - 4, y + h - 5, "424a4b", depth=2.5, wear=0.8)
        mid = (x0 + x1) / 2
        c.rect(mid - 9, y + h * 0.28, mid + 9, y + h * 0.28 + 8, "8e8367", rough=0.2)
        c.line([(mid - 6, y + h * 0.28 + 4), (mid + 4, y + h * 0.28 + 4)], 0.9, "2b2720")
        c.rect(mid - 8, y + h * 0.56, mid + 8, y + h * 0.56 + 4, TARNISH, r=2, depth=1.5, shadow=0.5, rough=0)


def room(i):
    c = Painter(256, 256, 3)
    target = 0.25
    if i == 0:  # damp plaster broken back to the lath, a pipe, the portrait
        plaster_wall(c, "6a675a", 1.2)
        lath_hole(c, [(18, 92), (44, 70), (70, 82), (94, 72), (108, 106), (90, 134), (100, 170), (72, 184), (56, 216), (28, 196), (36, 160), (14, 136)])
        cracks(c, 3, (100, 110))
        frame(c, 136, 58, 210, 148, TARNISH, "141312", 6)
        c.rect(145, 67, 201, 139, "6d6654", rough=0.3)
        c.rect(150, 72, 196, 134, "1a1917", rough=0.3)
        c.mark(173, 103, 26, IVORY)
        c.rect(150, 126, 196, 130, BLOOD, rough=0.2)
        c.line([(150, 70), (192, 138)], 6, "b9bdb6", alpha=0.07)
        c.line([(173, 58), (173, 30)], 0.9, "18150f")
        pipe(c, [(232, -4), (232, 196), (246, 210), (262, 210)], 9)
        for y in (34, 150):
            bracket(c, 232, y, 9)
        c.disc(232, 118, 9, "5d241a", depth=3, wear=1.0, shadow=0.5)
        c.disc(232, 118, 3, IRON)
        skirting(c)
    elif i == 1:  # striped paper and the ghost of a picture
        c.rgb[:] = col("202b24")
        c.a[:] = 1
        u = (c.x + c.mottle * 0.5) % 18
        c.rgb = mix(c.rgb, col("1a211d"), smooth(0.8, 0, np.abs(u - 5) - 3.4))
        c.rgb = mix(c.rgb, col("2e2f1f"), smooth(0.8, 0, np.abs(u - 12) - 0.8) * 0.4)
        c.rgb *= np.clip(1 + 0.09 * c.patch + 0.07 * c.mottle + 0.06 * c.grain, 0.6, 1.4)[..., None]
        # Paper gone to the plaster, low down and along one edge.
        for pts in [
            [(-4, 112), (26, 124), (44, 150), (34, 170), (48, 190), (22, 197), (-4, 197)],
            [(176, 150), (204, 138), (196, 158), (236, 174), (228, 197), (168, 197), (184, 176)],
        ]:
            c.poly([(x + 3, y - 3) for x, y in pts], "55513f", rough=2.0, grad=0)
            c.poly(pts, "626056", rough=2.0, tex=2.0, shadow=0.0)
        ghost = c.mask("rect", [(70, 54), (170, 128)])
        sl, m = ghost
        ghosted = gaussian_filter(m, 2.0) * sat(0.85 + 0.2 * c.patch[sl])
        c.rgb[sl] = mix(c.rgb[sl], c.rgb[sl] * 1.28 + col("0e0c06"), ghosted)
        c.line([(70, 54), (170, 54), (170, 128), (70, 128), (70, 54)], 1.6, "0e120e", alpha=0.45)
        c.disc(120, 46, 2.2, "0c0c0a", rough=0)
        c.line([(120, 46), (121, 62)], 1.4, "5d3a1e", alpha=0.6)
        for x, top, n in [(206, 0, 9), (30, 0, 6)]:
            strip = [(x, top), (x + 26, top), (x + 20, 40 + n * 4), (x + 12, 60 + n * 5), (x + 3, 46 + n * 3)]
            c.poly(strip, "3b382e", rough=1.5, shadow=0.6)
            c.poly([(x + 3, 46 + n * 3), (x + 12, 60 + n * 5), (x + 16, 38 + n * 4)], "57513c", rough=1.0, shadow=0.7)
        c.rect(206, 150, 224, 172, "1c1b19", depth=2, shadow=0.5, wear=0.8)
        c.disc(215, 158, 3.2, TARNISH, depth=2, rough=0)
        c.line([(215, 150), (215, 120), (219, 0)], 2.0, "121110", shadow=0.3)
        cracks(c, 4)
        c.rect(0, 196, 256, 201, WOOD_DARK, depth=1.5, shadow=0.45, wear=1.0)
        c.rect(0, 201, 256, 240, "1d1612", tex=1.2)
        skirting(c)
    elif i == 2:  # loudspeaker over an iron stove
        plaster_wall(c, "5b594d", 0.9)
        c.shade(96, -40, 196, 190, 0.5, 14)
        pipe(c, [(146, -6), (146, 168)], 17, "202325")
        for y in (40, 112):
            c.rect(135, y, 157, y + 6, IRON, depth=1.5, wear=0.8)
        c.rect(42, 38, 104, 100, "2b241c", r=6, depth=5, shadow=0.6, wear=0.9)
        c.disc(73, 69, 25, "15130f", depth=4)
        for y in np.arange(50, 90, 6.0):
            half = np.sqrt(max(625 - (y - 69) ** 2, 1)) - 1
            c.line([(73 - half, y), (73 + half, y)], 2.4, "6c5d3c", shadow=0.3)
        c.mark(73, 45, 6, TARNISH)
        c.disc(95, 93, 2.0, "e0321e", emit=1.0, tex=0)
        c.line([(60, 100), (52, 140), (20, 150), (-4, 146)], 1.8, "100f0d", shadow=0.35)
        c.rect(92, 166, 204, 236, "1d2021", depth=5, wear=0.8, shadow=0.6, sheen=0.04)
        c.rect(84, 158, 212, 170, "34383a", depth=2.5, wear=1.0)
        for x in (112, 176):
            c.ell(x - 18, 154, x + 18, 161, "141516", depth=1.5)
        c.rect(108, 184, 152, 222, "17191a", r=3, depth=3, wear=0.9)
        for y in (192, 198, 204):
            c.rect(114, y, 146, y + 2.4, "060606", rough=0)
        c.line([(150, 194), (150, 212)], 3, "7a6c4a", shadow=0.4)
        c.rect(160, 184, 194, 200, "262a2b", depth=2, wear=0.9)
        for x in (100, 196):
            c.poly([(x - 5, 236), (x + 5, 236), (x + 3, 256), (x - 3, 256)], "151718")
        c.rect(28, 214, 66, 256, "17120e", depth=3, wear=0.7, shadow=0.5)
        for _ in range(16):
            c.disc(float(rng.uniform(32, 62)), float(rng.uniform(208, 218)), float(rng.uniform(2.5, 5)), "101011", depth=2, sheen=0.1)
        cracks(c, 2)
        skirting(c)
    elif i == 3:  # boarded window, the sign outside coming through the slats
        plaster_wall(c, "4c4b43", 0.8)
        c.rect(48, 30, 208, 178, "1f1812", depth=4, wear=0.9, shadow=0.6)
        c.rect(57, 39, 199, 169, "120807", rough=0)
        for k, y in enumerate(np.arange(41, 165, 9.6)):
            fade = max(0.25, 1.0 - abs(y - 92) / 95 + float(rng.uniform(-0.12, 0.12)))
            c.rect(58, y, 198, y + 2.0, col("b4201a") * fade, emit=0.85, tex=1.4, grad=0)
            sag = float(rng.uniform(-1.2, 1.2))
            if k == 7:
                sag = 7.0
            c.poly([(57, y + 2.0), (199, y + 2.0 + sag * 0.5), (199, y + 9.2 + sag), (57, y + 9.2)], "2a2722", depth=1.2, grad=0.3, rough=0.25)
        for x in (84, 172):
            c.line([(x, 39), (x, 169)], 2.2, "4a4232")
        c.rect(122, 39, 133, 169, "1a130e", depth=2, rough=0.3)
        for pts in [[(34, 56), (222, 108)], [(36, 150), (220, 126)]]:
            c.line(pts, 15, "4a3723", shadow=0.65, rough=0.6, wear=0.8)
            for x, y in (pts[0], pts[1]):
                c.disc(x + (8 if x < 128 else -8), y, 2.0, "77706a", depth=1, rough=0)
        c.rect(42, 176, 214, 186, "2b2118", depth=2.5, wear=1.0, shadow=0.6)
        bottle(c, 66, 176, 9, 26, "1d2a22")
        c.rect(174, 168, 194, 176, "55514a", depth=2)
        cracks(c, 3)
        skirting(c)
        target = 0.21
    elif i == 4:  # a door with four locks
        plaster_wall(c, "55524a", 1.0)
        c.rect(60, 30, 196, 256, "1a1410", depth=3, shadow=0.6, wear=0.8)
        c.rect(70, 40, 186, 251, "3a2a1f", depth=2, tex=1.5, wear=0.6)
        for x0 in (80, 132):
            for y0, y1 in [(52, 118), (134, 236)]:
                c.rect(x0, y0, x0 + 44, y1, "2a1e16", depth=4, tex=1.6)
        c.disc(128, 70, 4.5, TARNISH, depth=2, shadow=0.4)
        c.disc(128, 70, 2, "050505", rough=0)
        for k, y in enumerate((92, 122, 172, 204)):
            locks(c, 174, y, [0, 1, 0, 2][k])
        c.disc(164, 146, 6, TARNISH, depth=4, shadow=0.55, sheen=0.1)
        for t in np.linspace(0, 1, 17):
            x = 74 + t * 116
            y = 146 + np.sin(np.pi * t) * 16 - t * 12
            c.ell(x - 4.4, y - 2.4, x + 4.4, y + 2.4, "7b7d77", depth=1.2, shadow=0.35, rough=0)
            c.ell(x - 1.8, y - 0.8, x + 1.8, y + 0.8, "211a14", rough=0)
        for y in (60, 200):
            c.rect(68, y, 74, y + 22, IRON, depth=1.5, wear=1.0)
        c.rect(70, 251.5, 186, 256, "f0b35a", emit=1.0, tex=0.3, grad=0)
        c.rect(96, 251.5, 118, 256, "3a2410", emit=0.25, rough=0)
        paper(c, 110, 232, 26, 14, 2.0, "8d8468", False)
        c.rect(22, 120, 40, 146, "1d1c1a", depth=2.5, shadow=0.5, wear=0.8)
        c.disc(31, 128, 3, BLOOD, depth=2)
        cracks(c, 3)
        c.rect(0, 240, 60, 256, WOOD_DARK, depth=3, wear=0.8)
        c.rect(196, 240, 256, 256, WOOD_DARK, depth=3, wear=0.8)
        target = 0.22
    elif i == 5:  # cuttings, photographs and red thread
        plaster_wall(c, "57544a", 0.7)
        pins = []
        for x, y, w, h, kind in [
            (20, 28, 48, 62, 0), (84, 20, 58, 40, 1), (162, 34, 40, 56, 0), (210, 22, 34, 44, 1),
            (34, 110, 60, 44, 1), (108, 78, 46, 60, 0), (174, 108, 62, 46, 1), (16, 170, 40, 52, 0),
            (74, 164, 54, 38, 1), (142, 156, 36, 50, 0), (194, 170, 44, 40, 0), (92, 212, 48, 26, 0),
        ]:  # fmt: skip
            if kind:
                photograph(c, x, y, w, h)
            else:
                paper(c, x, y, w, h, float(rng.uniform(-3, 3)))
            pins.append((x + w / 2 + float(rng.uniform(-5, 5)), y + 4))
        order = [0, 5, 2, 6, 10, 9, 5, 4, 7, 8, 5, 1, 3, 6]
        for a, b in zip(order[:-1], order[1:]):
            (x0, y0), (x1, y1) = pins[a], pins[b]
            c.line([(x0, y0), ((x0 + x1) / 2, (y0 + y1) / 2 + 3), (x1, y1)], 1.1, "8f1c14", shadow=0.4)
        for x, y in pins:
            pin(c, x, y, BLOOD if rng.random() < 0.3 else TARNISH)
        for x, y in [(196, 130), (108, 100)]:
            c.line([(x + np.cos(a) * 15, y + np.sin(a) * 12) for a in np.linspace(0.3, 6.7, 30)], 2.0, "9c1a12", alpha=0.85)
        c.line([(150, 164), (172, 200)], 3.0, "9c1a12", alpha=0.85)
        c.line([(172, 164), (150, 200)], 3.0, "9c1a12", alpha=0.85)
        skirting(c)
    elif i == 6:  # kitchenette: cracked tile, a gas ring, one shelf of tins
        plaster_wall(c, "55524a", 1.0)
        for row in range(7):
            for k in range(13):
                x, y = k * 20 - (row % 2) * 10, 112 + row * 20
                if rng.random() < 0.08 and row > 0:
                    c.rect(x + 1, y + 1, x + 19, y + 19, "2d261f", tex=2.0, rough=1.5)
                    continue
                tone_ = float(rng.uniform(0.86, 1.08))
                c.rect(x + 0.8, y + 0.8, x + 19.2, y + 19.2, col("7c7a68") * tone_, depth=1.6, sheen=0.05, rough=0.35)
        grout = c.cloud(9)
        c.rgb = mix(c.rgb, c.rgb * col("6e6248"), smooth(0.3, 1.6, grout) * 0.6 * (c.y > 112))
        for start in [(60, 120), (190, 150), (130, 200)]:
            cracks(c, 2, start)
        shelf(c, 24, 150, 76)
        x = 32.0
        for k in range(4):
            w = float(rng.uniform(15, 20))
            can(c, x, 76, w, float(rng.uniform(20, 29)), [OXBLOOD, GUN, BOTTLE, "5d4c2c"][k])
            x += w + float(rng.uniform(3, 12))
        pipe(c, [(196, -4), (196, 132), (182, 140), (182, 148)], 5, "4a4438")
        c.rect(174, 118, 192, 124, TARNISH, depth=1.5, shadow=0.4)
        for y0, length in [(152, 46), (164, 24)]:
            c.line([(182, y0), (183, y0 + length)], 2.6, "5c2f18", alpha=0.7)
        c.rect(152, 180, 220, 206, "8c8a7c", r=7, depth=7, shadow=0.65, wear=1.0)
        c.ell(158, 182, 214, 190, "1d1c19", rough=0.3)
        c.line([(186, 206), (186, 222), (206, 224), (208, 256)], 5, "383a36", shadow=0.4)
        c.rect(24, 172, 112, 180, "2e3234", depth=2, wear=1.0, shadow=0.65)
        c.rect(46, 162, 90, 172, "191b1c", r=2, depth=2, wear=0.8)
        c.ell(50, 158, 86, 166, "0d0e0e", depth=1.5)
        c.line([(46, 170), (30, 170), (20, 190), (20, 256)], 3, "57503c", shadow=0.4)
        c.ell(52, 146, 82, 162, "33383a", depth=5, sheen=0.12, wear=0.8)
        c.line([(82, 152), (102, 148)], 4, IRON)
        c.shade(30, 90, 110, 165, 0.42, 9)
    elif i == 7:  # wardrobe left ajar, a coat on its hook
        plaster_wall(c, "545046", 0.9)
        cracks(c, 3)
        c.rect(24, 30, 140, 250, "2a1c14", depth=3, shadow=0.65, wear=0.8)
        c.rect(32, 42, 132, 240, "070605", rough=0.2)
        c.line([(34, 62), (130, 62)], 2.2, "4a453a")
        for x, col_ in [(96, "1c1a19"), (110, "262624"), (122, "171819")]:
            c.line([(x, 62), (x, 72)], 1.2, "57503f")
            c.poly([(x - 2, 72), (x + 2, 72), (x + 11, 86), (x + 8, 208), (x - 7, 210), (x - 11, 86)], col_, grad=0.3, rough=1.0)
        c.rect(32, 42, 82, 240, "3a281b", depth=3, tex=1.7, wear=0.8, shadow=0.7)
        c.rect(40, 54, 74, 152, "251a12", depth=3, tex=1.6)
        c.rect(40, 164, 74, 228, "251a12", depth=3, tex=1.6)
        c.disc(76, 160, 2.8, TARNISH, depth=1.5, rough=0)
        c.rect(18, 22, 146, 34, "33231a", depth=2.5, wear=1.0, shadow=0.5)
        c.rect(154, 66, 250, 72, WOOD_DARK, depth=1.5, shadow=0.5)
        for x in (182, 232):
            c.line([(x, 70), (x, 80), (x + 5, 82)], 2.4, "8b7546", shadow=0.5)
        coat = [(178, 80), (188, 80), (197, 92), (209, 104), (212, 174), (204, 176), (200, 128), (205, 214), (192, 220), (174, 216), (160, 222), (166, 128), (162, 180), (154, 178), (156, 104), (170, 90)]
        c.poly(coat, "4a4232", shadow=0.7, grad=0.35, tex=1.5, rough=0.9)
        for pts, w in [([(180, 92), (183, 214)], 2.0), ([(172, 130), (168, 214)], 2.6), ([(194, 130), (198, 210)], 2.2)]:
            c.line(pts, w, "201c15", alpha=0.75)
        c.poly([(170, 90), (182, 94), (180, 122), (168, 108)], "352f24", depth=1.5, shadow=0.45)
        c.poly([(197, 92), (184, 94), (187, 122), (200, 108)], "352f24", depth=1.5, shadow=0.45)
        c.rect(162, 146, 204, 154, "241f17", depth=1.5, shadow=0.35)
        c.ell(216, 82, 248, 108, "1b1917", depth=6, shadow=0.6, wear=0.6)
        c.rect(216, 96, 248, 101, "0b0a09", rough=0.3)
        c.ell(207, 99, 256, 111, "211e1b", depth=2.5, shadow=0.55, wear=0.8)
        c.rect(160, 232, 222, 256, "1d1713", r=4, depth=3, wear=0.9, shadow=0.55)
        c.line([(162, 240), (220, 240)], 1.2, "0a0807")
        skirting(c)
    elif i == 8:  # interrogation room
        plaster_wall(c, "56564c", 0.6)
        for row in range(5):
            for k in range(14):
                x, y = k * 19 - 3, 152 + row * 19
                c.rect(x + 0.7, y + 0.7, x + 18.3, y + 18.3, col("1e2c27") * float(rng.uniform(0.85, 1.15)), depth=1.6, sheen=0.06, rough=0.3, wear=0.25)
        c.rect(0, 146, 256, 153, "14181a", depth=2, wear=1.0, shadow=0.5)
        c.rect(36, 58, 220, 132, "3d4345", depth=4, wear=0.9, shadow=0.6)
        c.rect(44, 66, 212, 124, "10181b", grad=0.6, rough=0)
        for x, w, a in [(62, 16, 0.14), (90, 5, 0.1), (168, 9, 0.08)]:
            c.line([(x, 124), (x + 44, 66)], w, "7c9094", alpha=a)
        c.rect(44, 66, 212, 68, "020303", rough=0)
        clock_face(c, 128, 30, 17)
        c.rect(228, 70, 248, 96, "22262a", r=3, depth=2, shadow=0.5, wear=0.8)
        for y in (76, 82, 88):
            c.line([(232, y), (244, y)], 2, "08090a")
        c.line([(238, 96), (240, 146)], 2, "131416")
        c.rect(8, 92, 22, 112, BLOOD, r=2, depth=3, shadow=0.55, wear=0.7)
        c.shade(62, 176, 116, 250, 0.35, 8)
        c.line([(84, 170), (90, 206), (87, 238)], 3.4, "4c140f", alpha=0.45)
        cracks(c, 2)
        c.rect(0, 247, 256, 256, "131616", tex=1.5)
        target = 0.22
    elif i == 9:  # records
        plaster_wall(c, "4d4d44", 0.6)
        for x0, opened in [(2, ()), (66, (1,)), (130, ()), (194, (0, 2))]:
            cabinet(c, x0, x0 + 60, 48, opened)
        x = 8.0
        while x < 244:
            w, h = float(rng.uniform(18, 34)), float(rng.uniform(8, 22))
            c.rect(x, 47 - h, x + w, 48, ["4d4230", "62563c", "383024", "55483a"][int(rng.integers(4))], depth=2, shadow=0.45, wear=0.8)
            for y in np.arange(47 - h + 3, 46, 3.4):
                c.line([(x + 2, y), (x + w - 2, y)], 0.7, "1d1912", alpha=0.6)
            x += w + float(rng.uniform(1, 9))
        paper(c, 92, 236, 26, 16, 4.0)
        paper(c, 160, 240, 22, 14, -3.0)
        c.rect(108, 8, 150, 20, "1b1b19", rough=0.3, shadow=0.4)
        c.words("L-Z", 129, 14, 7, 36, IVORY)
    elif i == 10:  # the listening wall
        plaster_wall(c, "353a38", 0.5)
        c.rect(10, 20, 246, 236, "2d3334", depth=4, wear=0.9, shadow=0.6)
        for x in (58, 140):
            c.rect(x - 40, 28, x + 40, 108, "42494a", depth=3, wear=0.8)
            c.disc(x, 68, 33, "6a6e69", depth=2.5, shadow=0.6, rough=0.2)
            c.disc(x, 68, 27, "29201a", depth=2, rough=0.2)
            phase = float(rng.uniform(0, 2))
            for k in range(3):
                a = phase + k * 2.094
                c.ell(x + np.cos(a) * 17 - 8, 68 + np.sin(a) * 17 - 8, x + np.cos(a) * 17 + 8, 68 + np.sin(a) * 17 + 8, "0d0d0d", rough=0)
            c.disc(x, 68, 7, "8b8d86", depth=3, rough=0)
            c.disc(x, 68, 2, "111111", rough=0)
        c.line([(58, 101), (80, 118), (118, 118), (140, 101)], 1.6, "3a2416")
        c.rect(186, 28, 238, 108, "222829", depth=3, wear=0.8)
        for row in range(4):
            for k in range(3):
                x, y = 196 + k * 16, 38 + row * 19
                c.disc(x, y, 4.6, "777a72", depth=2, rough=0)
                on = rng.random() < 0.5
                lamp = ["e8a23a", "d8301c", "5fc07a"][int(rng.integers(3))]
                c.disc(x, y, 2.2, lamp if on else "14120f", emit=1.0 if on else 0, tex=0, rough=0)
        c.rect(20, 122, 236, 226, "252a2b", depth=3, wear=0.9)
        jacks = []
        for row in range(5):
            y = 134 + row * 19
            for k in range(13):
                x = 34 + k * 15.6
                c.disc(x, y, 3.4, TARNISH, depth=1.5, rough=0)
                c.disc(x, y, 1.8, "060606", rough=0)
                jacks.append((x, y))
                if rng.random() < 0.09:
                    c.disc(x, y - 8, 1.8, "e8a23a" if rng.random() < 0.7 else "d8301c", emit=1.0, tex=0, rough=0)
            c.line([(28, y + 8), (228, y + 8)], 0.8, "0c0e0e")
        for k in range(9):
            a, b = (jacks[int(j)] for j in rng.choice(len(jacks), 2, replace=False))
            sag = min(max(a[1], b[1]) + float(rng.uniform(22, 56)), 234)
            pts = bezier([a, (a[0], sag), (b[0], sag), b], 30)
            c.line([tuple(p) for p in pts], 2.6, ["16120f", "5a1812", "1f2c26", "3d3424"][k % 4], shadow=0.5)
            for x, y in (a, b):
                c.rect(x - 2.6, y - 3, x + 2.6, y + 4, "83857d", r=1, depth=1.5, rough=0)
        c.rect(0, 238, 256, 256, "171a1a", depth=2, wear=0.8)
        target = 0.22
    elif i == 11:  # the city map under the needle
        plaster_wall(c, "454b43", 0.7)
        c.rect(98, 4, 158, 58, "5a130e", depth=2.5, shadow=0.6, wear=0.7)
        c.rect(102, 8, 154, 54, BLOOD, rough=0.3)
        c.mark(128, 31, 20, IVORY)
        c.rect(22, 66, 234, 218, "231a12", depth=4, wear=0.9, shadow=0.65)
        c.rect(30, 74, 226, 210, "7b7056", tex=1.3, rough=0.2)
        blot = c.cloud(10)
        inside = (c.x > 30) & (c.x < 226) & (c.y > 74) & (c.y < 210)
        c.rgb = mix(c.rgb, c.rgb * col("9c8a64"), smooth(0.4, 1.4, blot) * inside * 0.7)
        for r in (16, 32, 48, 63):
            c.line([(128 + np.cos(a) * r * 1.45, 142 + np.sin(a) * r) for a in np.linspace(0, 6.29, 64)], 1.6 if r == 63 else 0.9, "2e2a20", alpha=0.85)
        for k in range(12):
            a = k * np.pi / 6 + 0.1
            c.line([(128 + np.cos(a) * 23, 142 + np.sin(a) * 16), (128 + np.cos(a) * 91, 142 + np.sin(a) * 63)], 0.9, "2e2a20", alpha=0.8)
        for _ in range(130):
            a, r = rng.uniform(0, 6.29), np.sqrt(rng.uniform(0.04, 0.85))
            x, y = 128 + np.cos(a) * r * 90, 142 + np.sin(a) * r * 62
            c.rect(x - 2.6, y - 1.8, x + rng.uniform(1, 4), y + rng.uniform(1, 3), "554d39", alpha=0.75, rough=0.3)
        c.disc(128, 142, 9, "24211b", rough=0.4)
        c.mark(128, 142, 7, IVORY)
        for start in [(56, 100), (190, 118), (166, 184), (78, 176), (204, 92)]:
            c.line([start, (128, 142)], 1.1, "8f1c14", shadow=0.4)
            pin(c, *start)
        c.line([(56, 100), (78, 176), (166, 184), (190, 118), (204, 92)], 1.1, "8f1c14", shadow=0.4)
        paper(c, 36, 222, 30, 24, 2.0)
        paper(c, 72, 224, 24, 20, -2.0)
        skirting(c)
    elif i == 12:  # pawnbroker's cage
        plaster_wall(c, "3f3c33", 0.8)
        c.rect(8, 14, 248, 206, "161210", depth=3, shadow=0.5)
        for y in (68, 124, 182):
            shelf(c, 12, 244, y)
            x = 20.0
            while x < 226:
                kind = int(rng.integers(5))
                w = float(rng.uniform(20, 40))
                if kind == 0:  # suitcase
                    h = float(rng.uniform(20, 34))
                    c.rect(x, y - h, x + w, y, ["3d2819", "2c2f28", "3a1c16"][int(rng.integers(3))], r=3, depth=3, wear=1.0, shadow=0.5)
                    for t in (0.25, 0.75):
                        c.line([(x + w * t, y - h), (x + w * t, y)], 2.4, "17100b")
                    c.line([(x + w * 0.4, y - h), (x + w * 0.45, y - h - 4), (x + w * 0.55, y - h - 4), (x + w * 0.6, y - h)], 2, "17100b")
                elif kind == 1:  # carriage clock, case only
                    h = float(rng.uniform(24, 34))
                    w = 20.0
                    c.rect(x, y - h, x + w, y, TARNISH, r=2, depth=3, wear=0.9, shadow=0.5)
                    c.disc(x + w / 2, y - h * 0.55, 6.5, "8d8670", depth=1.5)
                    c.line([(x + w / 2, y - h * 0.55), (x + w / 2 + 3, y - h * 0.55 - 3)], 1.2, SOOT)
                elif kind == 2:
                    radio_set(c, x, y, w, float(rng.uniform(22, 30)), False)
                elif kind == 3:  # folded blankets
                    for k in range(int(rng.integers(2, 5))):
                        c.rect(x, y - 7 - k * 7, x + w, y - k * 7, ["4a473f", "35332e", "3f2a24", "2b3530"][(k + int(x)) % 4], r=3, depth=2.5, shadow=0.4)
                else:
                    w = 22.0
                    c.ell(x, y - 30, x + w, y - 8, "33383a", depth=6, sheen=0.12, shadow=0.5)
                    c.rect(x + 7, y - 10, x + 15, y, IRON, depth=1.5)
                tx = x + float(rng.uniform(4, max(w - 8, 5)))
                c.line([(tx, y - 4), (tx + 2, y + 10)], 0.7, "8d8468")
                c.rect(tx - 4, y + 9, tx + 9, y + 19, "9c9072", shadow=0.4, rough=0.3)
                c.words(str(int(rng.integers(12, 98))), tx + 2.5, y + 14, 6, 12, SOOT)
                x += w + float(rng.uniform(4, 9))
        for x in np.arange(14, 250, 18.0):
            c.line([(x, 8), (x, 210)], 2.6, "4a4f50", shadow=0.55)
            c.line([(x - 0.7, 8), (x - 0.7, 210)], 0.6, "8f9490", alpha=0.6)
        for y in (30, 96, 162, 208):
            c.rect(8, y - 2.5, 248, y + 2.5, "3b4042", depth=1.5, shadow=0.45, wear=1.0, rough=0.2)
            for x in np.arange(14, 250, 18.0):
                c.disc(x, y, 1.6, "83867f", rough=0)
        c.rect(0, 208, 256, 256, "2a1e16", depth=3, tex=1.5, wear=0.8, shadow=0.6)
        for x in (10, 94, 178):
            c.rect(x, 218, x + 68, 248, "20170f", depth=4, tex=1.5)
        c.rect(96, 2, 160, 18, SOOT, depth=2, shadow=0.5)
        c.words("PLEDGES", 128, 10, 9, 56, "9b8450")
        target = 0.23
    elif i == 13:  # bar back under a single tube
        plaster_wall(c, "2c3a32", 0.9)
        c.rect(14, 34, 242, 206, "24170f", depth=4, shadow=0.55, wear=0.8)
        c.rect(24, 44, 232, 196, "1a2224", grad=0.5, rough=0)
        for x in (50, 130, 190):
            c.line([(x, 196), (x + 36, 44)], float(rng.uniform(4, 12)), "55696a", alpha=0.14)
        c.rect(46, 18, 210, 28, "2a2e2c", depth=2, shadow=0.4)
        c.rect(54, 27, 202, 31, "d4ecd8", r=2, emit=1.0, tex=0.1, grad=0)
        for x in (50, 202):
            c.rect(x, 24, x + 6, 33, "55534a", depth=1.5, rough=0)
        glass = ["223a2a", "3e2413", "1f3036", "3c1a18", "57431c", "4a5048"]
        for y in (96, 146, 196):
            x = 30.0
            while x < 224:
                w = float(rng.uniform(10, 16))
                if rng.random() < 0.82:
                    bottle(c, x + w / 2, y, w, float(rng.uniform(26, 42)), glass[int(rng.integers(6))])
                x += w + float(rng.uniform(2, 7))
            shelf(c, 20, 236, y, "2f1f14")
        c.rect(0, 214, 256, 256, "1f160f", tex=1.6)
        for x in np.arange(0, 256, 26.0):
            c.rect(x + 2, 220, x + 24, 252, "241a12", depth=3, tex=1.5)
        paper(c, 222, 150, 24, 30, 1.0)
        c.mark(234, 170, 6, SOOT)
        target = 0.2
    elif i == 14:  # ration counter, shelves half empty
        plaster_wall(c, "58574a", 0.9)
        c.rect(58, 8, 198, 44, "14120f", depth=3, shadow=0.6, wear=0.8)
        c.rect(63, 13, 193, 39, "8e8569", rough=0.3, tex=1.3)
        c.words("BY COUPON", 128, 26, 17, 118, "5c120e")
        for y, fill in [(96, 0.55), (146, 0.35), (196, 0.6)]:
            shelf(c, 10, 246, y)
            x = 18.0
            while x < 224:
                w = float(rng.uniform(17, 23))
                if rng.random() < fill:
                    h = float(rng.uniform(22, 30))
                    colour = [OXBLOOD, GUN, BOTTLE, "58492a", "50534c"][int(rng.integers(5))]
                    can(c, x, y, w, h, colour, "8b8269")
                    if rng.random() < 0.3:
                        can(c, x + 1, y - h - 2, w - 2, 16, colour, "8b8269")
                else:
                    c.ell(x, y - 4, x + w, y + 1, "14120f", alpha=0.55)
                x += w + float(rng.uniform(3, 8))
            for x in (40, 130, 210):
                c.rect(x, y + 8, x + 20, y + 17, "8b8269", rough=0.3, shadow=0.4)
                c.line([(x + 3, y + 12), (x + 16, y + 12)], 1.0, SOOT)
        c.rect(0, 212, 256, 256, "2b332c", depth=3, wear=0.8, shadow=0.55)
        c.rect(14, 222, 68, 250, "0e0f0e", depth=2)
        cracks(c, 2)
    else:  # radios, all tuned
        plaster_wall(c, "38403b", 0.9)
        for y in (78, 138, 200):
            shelf(c, 8, 248, y)
            x = 16.0
            while x < 212:
                w = float(rng.uniform(34, 56))
                w = min(w, 240 - x)
                radio_set(c, x, y, w, float(rng.uniform(32, 46)), rng.random() < 0.6)
                c.line([(x + w * 0.8, y), (x + w * 0.9, y + 18), (x + w * 1.05, y + 30)], 1.2, "0e0d0c")
                x += w + float(rng.uniform(6, 12))
        c.rect(76, 8, 180, 26, SOOT, depth=2, shadow=0.55, wear=0.8)
        c.words("LICENSED SETS", 128, 17, 9, 96, "9b8450")
        c.rect(0, 212, 256, 256, "1e1712", tex=1.6, shadow=0.4)
        for x in (8, 92, 176):
            c.rect(x, 220, x + 72, 250, "261c14", depth=4, tex=1.5, wear=0.6)
        target = 0.23
    return weather(c, target)


def weather(c, target):
    """Stains, drips, soot and grime laid over a finished back wall."""
    x, y = c.x, c.y
    held = c.e > 0.01
    drips = Image.new("L", (c.W, c.H))
    d = ImageDraw.Draw(drips)
    for _ in range(46):
        px = rng.uniform(0, 256)
        py = rng.choice([rng.uniform(0, 12), rng.uniform(0, 150)])
        pts = [(px, py)]
        for _ in range(int(rng.integers(3, 12))):
            px, py = px + rng.normal() * 0.8, py + rng.uniform(5, 11)
            pts.append((px, py))
        d.line(
            [(a * c.k, b * c.k) for a, b in pts],
            fill=int(rng.uniform(40, 150)),
            width=int(rng.uniform(0.7, 3.2) * c.k),
        )
    drips = gaussian_filter(np.asarray(drips, np.float32) / 255, c.k * 0.8)
    rgb = mix(c.rgb, c.rgb * col("5a4a30"), drips * 0.85)
    nicotine = smooth(150, 0, y) * sat(0.7 + 0.35 * c.patch)
    rgb = mix(rgb, rgb * col("c9a45c") * 1.08, nicotine * 0.45)
    soot = sat(smooth(70, 0, y + c.patch * 12) * 0.6 + smooth(0.6, 2.2, c.cloud(22)) * 0.4)
    rgb *= (1 - 0.5 * soot)[..., None]
    splash = smooth(216, 256, y + c.mottle * 7)
    rgb *= (1 - 0.34 * splash)[..., None]
    # Corners and floor line: occlusion only, no pools of light.
    occ = 1 - 0.3 * np.exp(-x / 14) - 0.3 * np.exp(-(256 - x) / 14)
    occ *= 1 - 0.2 * np.exp(-y / 12)
    occ *= 1 - 0.22 * np.exp(-(256 - y) / 7)
    rgb *= occ[..., None]
    rgb *= dabs(c, 0.13)[..., None]
    specks = smooth(2.1, 3.0, c.cloud(0.8))
    rgb = mix(rgb, col("0f0d0b"), specks * 0.5)
    rgb *= (1 + 0.045 * c.grain)[..., None]
    emit = np.where(held, c.e, 0)
    rgb = finish(sat(rgb), emit, target)
    lit = c.lit / np.maximum(c.e, 1e-3)[..., None]
    rgb = mix(rgb, sat(np.minimum(lit, 1.0)), sat(emit))
    rgb, _, e = c.down(rgb)
    return rgb, e


def rooms():
    cells = [room(i) for i in range(16)]
    rgb = np.block(
        [[[cells[r * 4 + k][0]] for k in range(4)] for r in range(4)]
    )
    e = np.block([[cells[r * 4 + k][1] for k in range(4)] for r in range(4)])
    return rgb, e


# ---------------------------------------------------------------- furniture


def leg(c, x0, y0, x1, y1=255, width=4.5, colour=WOOD_DARK, **kw):
    kw.setdefault("sheen", 0.0)
    c.line([(x0, y0), (x1, y1)], width, colour, **kw)
    c.line([(x0 - width * 0.25, y0), (x1 - width * 0.25, y1)], width * 0.2, "8a8070", alpha=0.3)


def table(c, x0, x1, y, colour=WOOD, legs_=WOOD_DARK, thick=8):
    for x, lean in [(x0 + 9, -3), (x1 - 9, 3)]:
        leg(c, x, y, x + lean, width=6, colour=legs_)
    c.rect(x0 + 6, y + thick, x1 - 6, y + thick + 9, legs_, depth=1.5, wear=0.6)
    c.rect(x0, y, x1, y + thick, colour, depth=2, wear=1.0, tex=1.6, shadow=0.45)


def chair(c, x, face=1, colour="33241a"):
    """A plain wooden chair seen side on. face gives the side the seat points."""
    leg(c, x - 13 * face, 146, x - 17 * face, width=5, colour=colour)
    leg(c, x + 12 * face, 208, x + 15 * face, width=4.6, colour=colour)
    leg(c, x - 6 * face, 208, x - 8 * face, width=3.6, colour="201711")
    c.line([(x - 15 * face, 232), (x + 13 * face, 232)], 2.6, colour)
    for y in (152, 172):
        c.line([(x - 14 * face, y), (x - 9 * face, y + 1)], 8, colour, wear=0.8)
    c.rect(x - 18, 201, x + 17, 209, "3f2c1e", depth=2, wear=1.0, tex=1.5)


def glass(c, x, base, h=13, fill="6c4a1c"):
    c.poly([(x - 5, base - h), (x + 5, base - h), (x + 4, base), (x - 4, base)], "7f8a86", alpha=0.45, rough=0)
    c.rect(x - 3.8, base - h * 0.45, x + 3.8, base - 1.5, fill, alpha=0.85, rough=0)
    c.line([(x - 3, base - h + 2), (x - 2.5, base - 3)], 1.0, "d6dcd4", alpha=0.55)


def ashtray(c, x, base):
    c.ell(x - 11, base - 6, x + 11, base + 1, "5b5f5c", depth=2, shadow=0.45, rough=0)
    c.ell(x - 7, base - 5.5, x + 7, base - 2, "1c1b19", rough=0)
    for dx, dy in [(-3, -4), (2, -3.5), (5, -4.5)]:
        c.line([(x + dx, base + dy), (x + dx + 6, base + dy - 2)], 1.6, "a9a189")
    c.line([(x + 9, base - 8), (x + 7, base - 16), (x + 11, base - 24), (x + 8, base - 34)], 1.4, "9b9d9a", alpha=0.22)


def bulb(c, x, drop):
    """A bare lamp on a twisted flex."""
    c.line([(x, -2), (x + 1.5, drop * 0.5), (x, drop - 10)], 1.6, "0f0e0c")
    c.rect(x - 3.5, drop - 12, x + 3.5, drop - 3, "5c503a", depth=1.5, wear=0.8, rough=0)
    c.ell(x - 6, drop - 4, x + 6, drop + 12, "c8b98c", depth=4, tex=0.3, rough=0)
    c.line([(x - 2, drop + 1), (x, drop + 6), (x + 2, drop + 1)], 0.9, "7a3c14")
    c.disc(x - 2.4, drop + 1, 1.4, "efe9d6", rough=0)


def cone(c, x, drop, width=21, colour="1f2826"):
    c.line([(x, -2), (x, drop - 12)], 1.7, "0f0e0c")
    c.rect(x - 4, drop - 16, x + 4, drop - 8, IRON, depth=1.5, rough=0)
    c.poly([(x - 6, drop - 10), (x + 6, drop - 10), (x + width, drop + 6), (x - width, drop + 6)], colour, depth=3, sheen=0.1, wear=0.9)
    c.ell(x - 5, drop + 2, x + 5, drop + 11, "b9a878", depth=3, tex=0.3, rough=0)
    c.line([(x - width, drop + 6), (x + width, drop + 6)], 1.8, "6b6a5e")


def gooseneck(c, x, base, face=1):
    c.ell(x - 10, base - 6, x + 10, base + 1, IRON, depth=2.5, wear=0.9, rough=0)
    pts = bezier([(x, base - 4), (x - 10 * face, base - 30), (x - 2 * face, base - 52), (x + 18 * face, base - 40)], 26)
    c.line([tuple(p) for p in pts], 3.2, "3b4244", shadow=0.4)
    hx, hy = x + 18 * face, base - 40
    c.poly([(hx - 3 * face, hy - 7), (hx + 7 * face, hy - 5), (hx + 19 * face, hy + 9), (hx + 1 * face, hy + 14)], "2b3a33", depth=3, sheen=0.1, wear=0.9)
    c.line([(hx + 19 * face, hy + 9), (hx + 1 * face, hy + 14)], 3.4, "a99c70")


def files(c, x, base, w, count):
    for k in range(count):
        dx = float(rng.uniform(-3, 3))
        y = base - (k + 1) * 4.6
        c.rect(x + dx, y, x + w + dx, y + 4.6, ["74643f", "8b7f62", "5a4c34", "80704c"][k % 4], depth=1, wear=0.7, rough=0.3)
        if rng.random() < 0.4:
            c.rect(x + w + dx - 1, y + 1, x + w + dx + 4, y + 3, "9a9276", rough=0)


def castors(c, xs, y=250):
    for x in xs:
        c.disc(x, y, 5.6, "121313", depth=2, rough=0)
        c.disc(x, y, 1.8, "6b6e69", rough=0)


def cot(c, x0, x1, blanket="4c4f4c"):
    for x, top in [(x0, 150), (x1, 172)]:
        c.line([(x, 253), (x, top)], 5, IRON, shadow=0.35, wear=0.8)
        c.disc(x, top, 4, "3d4346", depth=2.5, rough=0)
    c.line([(x0, 160), (x0 + 26, 160)], 3, IRON)
    for x in (x0 + 9, x0 + 18, x0 + 26):
        c.line([(x, 160), (x, 214)], 2.4, IRON, wear=0.6)
    for x in np.arange(x0 + 8, x1 - 4, 9.0):
        c.line([(x, 222), (x + 5, 229)], 1.0, "6d6f69")
    c.rect(x0 + 2, 205, x1 - 2, 222, "6f6a5b", r=4, depth=4, tex=1.4)
    for x in np.arange(x0 + 10, x1 - 8, 11.0):
        c.line([(x, 207), (x, 220)], 2.0, "3c3f43", alpha=0.45)
    c.rect(x0 + 8, 191, x0 + 50, 208, "7c776a", r=7, depth=6, tex=1.4, shadow=0.45)
    c.poly([(x0 + 52, 201), (x1 - 4, 199), (x1 - 2, 232), (x1 - 30, 236), (x1 - 46, 228), (x0 + 74, 235), (x0 + 58, 224)], blanket, depth=5, shadow=0.55, tex=1.6, rough=1.1)
    c.poly([(x0 + 52, 200), (x0 + 70, 199), (x0 + 76, 214), (x0 + 58, 215)], "6a6d68", depth=2.5, tex=1.5)
    for x in np.arange(x0 + 88, x1 - 10, 22.0):
        c.line([(x, 203), (x + float(rng.uniform(-6, 6)), 230)], 2.6, "232524", alpha=0.6)
    c.rect(x0, 221, x1, 228, IRON, depth=1.5, wear=1.0)


def watch(c, x, y, r):
    c.disc(x, y, r + 1.6, TARNISH, depth=1.5, shadow=0.45, rough=0)
    c.disc(x, y, r, "8f8b78", rough=0)
    c.line([(x, y), (x + r * 0.5, y - r * 0.3)], 0.8, SOOT)
    c.line([(x, y), (x - r * 0.1, y - r * 0.8)], 0.7, SOOT)
    c.rect(x - 1.2, y - r - 3.5, x + 1.2, y - r - 1, TARNISH, rough=0)


def furnish(i):
    c = Painter(256, 256, 3)
    target = 0.25

    def ground(x0, x1, a=0.75):
        c.shade(x0, 248, x1, 262, soft=3.0, alpha=a)

    if i == 0:  # iron cot
        ground(34, 226, 0.65)
        cot(c, 36, 220)
        c.ell(186, 240, 212, 256, "33383a", depth=5, wear=1.0, shadow=0.4)
        c.ell(186, 239, 212, 246, "17191a", rough=0.2)
    elif i == 1:  # torn armchair, standing ashtray, a bottle
        ground(40, 180)
        ground(188, 236, 0.6)
        for x in (58, 152):
            leg(c, x, 236, x, width=9)
        c.rect(58, 140, 154, 222, "2c382f", r=18, depth=10, tex=1.6, wear=0.8)
        c.rect(64, 196, 148, 222, "354238", r=7, depth=6, tex=1.6, shadow=0.6)
        c.rect(56, 218, 156, 242, "26302a", r=4, depth=4, tex=1.6, wear=0.8)
        for x in (50, 162):
            c.rect(x - 14, 184, x + 14, 242, "2a352e", r=10, depth=8, tex=1.6, wear=1.0, shadow=0.5)
            c.disc(x, 193, 8, "323f35", depth=5, wear=1.0)
        tear = [(88, 199), (100, 204), (114, 201), (128, 208), (112, 209), (104, 215), (99, 208)]
        c.poly(tear, "0e0c0a", rough=1.2)
        for k in range(16):
            x, y = 92 + rng.uniform(0, 30), 203 + rng.uniform(0, 8)
            c.line([(x, y), (x + rng.uniform(-6, 6), y + rng.uniform(-5, 4))], 0.8, "9d9274", alpha=0.8)
        c.line([(96, 156), (100, 172), (94, 186)], 1.4, "111510", alpha=0.7)
        c.line([(212, 252), (212, 190)], 3.4, "4a4436", sheen=0.1)
        c.ell(198, 245, 226, 256, "3b362a", depth=3, wear=0.8, rough=0)
        ashtray(c, 212, 190)
        bottle(c, 186, 256, 13, 40, "1c2b22", 0.3)
        bulb(c, 196, 66)
    elif i == 2:  # wireless on a crate, a stool
        ground(56, 164)
        ground(176, 226, 0.6)
        c.rect(62, 196, 158, 255, "4a3b27", depth=2, tex=1.8, wear=0.9)
        for y in (198, 217, 236):
            c.rect(62, y, 158, y + 15, "55442c", depth=1.5, tex=1.8, wear=0.8)
        for x in (66, 150):
            c.line([(x, 197), (x, 254)], 8, "3b2e1e", wear=0.7)
            for y in (203, 226, 246):
                c.disc(x, y, 1.3, "9a968a", rough=0)
        c.words("RATION 7", 108, 224, 9, 66, "120f0c", alpha=0.8)
        radio_set(c, 76, 196, 68, 52, False)
        c.rect(96, 182, 124, 189, "6f6442", r=1.5, depth=1.5)
        c.line([(140, 160), (176, 112)], 1.0, "77786f")
        c.line([(142, 190), (164, 206), (170, 250), (186, 255)], 1.6, "0f0e0c")
        for x, lean in [(188, -5), (214, 5)]:
            leg(c, x, 214, x + lean, width=4.4)
        c.ell(180, 208, 222, 218, "3d2c1f", depth=2.5, wear=1.0, shadow=0.45)
    elif i == 3:  # bare table, one chair
        ground(52, 190)
        ground(188, 240, 0.6)
        chair(c, 212, -1)
        table(c, 54, 180, 188, "4f3a28")
        bottle(c, 76, 188, 13, 42, "1f3026", 0.3)
        glass(c, 96, 188)
        ashtray(c, 128, 187)
        for x, a in [(148, -0.2), (158, 0.15), (166, -0.05)]:
            c.poly([(x, 182 + a * 6), (x + 11, 182 - a * 6), (x + 14, 188), (x + 2, 188)], "a69c82", shadow=0.3, rough=0.2)
            c.disc(x + 7, 185, 1.3, BLOOD if a < 0 else SOOT, rough=0)
        bulb(c, 118, 78)
    elif i == 4:  # a chair and a packed suitcase
        ground(46, 98, 0.6)
        ground(128, 218)
        chair(c, 70, 1)
        c.rect(132, 206, 214, 253, "3a2518", r=5, depth=4, wear=1.0, tex=1.6)
        for x in (150, 196):
            c.rect(x - 4, 206, x + 4, 253, "1d1410", depth=1.5, wear=0.8)
            c.rect(x - 5, 222, x + 5, 229, TARNISH, depth=1.5, rough=0)
        c.line([(160, 206), (163, 198), (183, 198), (186, 206)], 3.6, "1d1410")
        c.rect(156, 236, 190, 246, "8b8269", rough=0.4)
        c.ell(58, 190, 86, 202, "1b1917", depth=5, wear=0.6, shadow=0.45)
        c.ell(50, 197, 94, 205, "211e1b", depth=2, wear=0.8)
    elif i == 5:  # washstand and enamel basin
        ground(74, 178)
        for x, lean in [(86, -5), (166, 5)]:
            leg(c, x, 190, x + lean, width=5, colour=IRON)
        c.line([(90, 232), (162, 232)], 3, IRON)
        c.rect(76, 186, 176, 194, "3a4042", depth=2, wear=1.0, shadow=0.4)
        c.poly([(92, 168), (150, 168), (140, 186), (102, 186)], "8d8d82", depth=5, wear=1.0, tex=1.2)
        c.line([(92, 168), (150, 168)], 2.6, "2b3438")
        c.poly([(156, 186), (152, 154), (158, 146), (170, 146), (174, 156), (170, 186)], "83837a", depth=6, wear=1.0, shadow=0.45)
        c.line([(172, 154), (182, 160), (171, 174)], 3, "6c6d66")
        c.poly([(104, 232), (122, 232), (120, 212), (108, 212)], "3b4042", depth=3, wear=1.0)
        c.poly([(128, 195), (148, 195), (152, 226), (140, 220), (126, 228)], "6f6b5c", depth=2, tex=1.6, rough=1.0, shadow=0.4)
        bulb(c, 66, 92)
    elif i == 6:  # kitchen table: pot, loaf end, bottle, one chair
        ground(84, 222)
        ground(36, 92, 0.6)
        chair(c, 58, 1)
        table(c, 88, 218, 186, "55503f", "2b2a24")
        c.rect(108, 162, 140, 186, "3e4446", r=5, depth=6, wear=1.0, shadow=0.45, sheen=0.1)
        c.ell(106, 157, 142, 167, "4a5052", depth=2.5, wear=0.9)
        c.disc(124, 157, 3, IRON, depth=2)
        c.ell(150, 174, 176, 187, "6a4e2c", depth=5, tex=2.0, shadow=0.45)
        c.line([(170, 184), (192, 183)], 2.2, "8c8f8a")
        bottle(c, 196, 186, 11, 34, "2b2114", 0.3)
        glass(c, 209, 186, 11, "55503a")
        cone(c, 154, 82, 22)
    elif i == 7:  # cot and boots
        ground(58, 242, 0.65)
        cot(c, 60, 236, "33403a")
        for x in (24, 40):
            c.rect(x - 6, 228, x + 6, 253, "16120f", r=3, depth=3, wear=0.9)
            c.ell(x - 8, 244, x + 13, 256, "1a1512", depth=3, wear=1.0)
        ground(14, 58, 0.55)
    elif i == 8:  # steel desk, the lamp turned on the empty chair
        ground(30, 170)
        ground(180, 236, 0.65)
        c.rect(36, 192, 82, 253, "3a4244", depth=3, wear=1.0)
        for y in (196, 215, 234):
            c.rect(40, y, 78, y + 16, "434b4d", depth=2, wear=0.9)
            c.rect(52, y + 6, 66, y + 9, "8b8d84", rough=0)
        leg(c, 156, 192, 156, width=7, colour="2e3436")
        c.rect(32, 182, 164, 193, "485052", depth=2.5, wear=1.0, shadow=0.5, sheen=0.04)
        paper(c, 88, 172, 24, 9, 1.0, "a19980", False)
        c.line([(116, 180), (132, 178)], 2.4, SOOT)
        gooseneck(c, 126, 182, 1)
        for x, lean in [(196, -3), (222, 3)]:
            leg(c, x, 210, x + lean, width=4.4, colour=IRON)
        leg(c, 224, 148, 222, 212, width=4.4, colour=IRON)
        c.rect(214, 150, 232, 168, "2f3638", r=3, depth=3, wear=1.0)
        c.rect(188, 206, 228, 213, "343b3d", depth=2, wear=1.0)
        cone(c, 206, 62, 23)
    elif i == 9:  # filing trolley
        ground(52, 206)
        castors(c, (66, 190))
        for x in (62, 194):
            c.line([(x, 248), (x, 152)], 4.4, "555b5c", shadow=0.3, wear=0.8)
        c.line([(194, 156), (212, 148)], 4.4, "555b5c")
        for y, n in [(190, 5), (236, 7)]:
            c.rect(56, y, 200, y + 7, "3b4244", depth=2, wear=1.0, shadow=0.5)
        for k, x in enumerate(np.arange(66, 186, 9.0)):
            h = float(rng.uniform(26, 36))
            lean = float(rng.uniform(-1.5, 3.5))
            c.poly([(x, 190), (x + lean, 190 - h), (x + lean + 7.6, 190 - h), (x + 7.6, 190)], ["6d5d3c", "857a5e", "4f432f", "736549", "3d1c18"][k % 5], depth=1.2, wear=0.7)
            c.rect(x + lean + 1.5, 190 - h + 5, x + lean + 6, 190 - h + 12, "a19980", rough=0)
        files(c, 70, 236, 48, 6)
        c.rect(132, 208, 186, 236, "2f3536", r=2, depth=3, wear=1.0)
        c.words("SEALED", 159, 222, 8, 44, "8d1a12")
    elif i == 10:  # tape recorder on a trolley
        ground(58, 200)
        castors(c, (74, 186))
        for x in (70, 190):
            c.line([(x, 248), (x, 188)], 4.6, "50565a", shadow=0.3, wear=0.8)
        for y in (188, 228):
            c.rect(62, y, 198, y + 6, "363d3f", depth=2, wear=1.0, shadow=0.45)
        c.rect(72, 138, 188, 188, "272d2e", r=4, depth=4, wear=1.0, shadow=0.5)
        for x in (102, 158):
            c.disc(x, 140, 24, "63675f", depth=2, shadow=0.5, rough=0.2)
            c.disc(x, 140, 19, "241b14", rough=0.2)
            for k in range(3):
                a = k * 2.094 + x
                c.disc(x + np.cos(a) * 12, 140 + np.sin(a) * 12, 5.6, "090909", rough=0)
            c.disc(x, 140, 5, "85877f", depth=2.5, rough=0)
        for x in np.arange(84, 124, 10.0):
            c.disc(x, 176, 3.6, "8a8c84", depth=2, rough=0)
        c.rect(134, 168, 176, 182, "8d8468", rough=0.2)
        c.line([(140, 180), (158, 171)], 1.0, BLOOD)
        c.rect(84, 204, 138, 228, "22282a", r=3, depth=3, wear=0.9)
        c.line([(120, 204), (132, 195), (150, 200), (162, 226), (150, 244), (118, 250), (96, 255)], 1.8, "0e0d0c")
        for x in (162, 178):
            c.disc(x, 217, 11, "4b4e48", depth=2, shadow=0.4, rough=0)
            c.disc(x, 217, 3, "0c0c0c", rough=0)
    elif i == 11:  # typewriter desk under stacked files
        ground(38, 222)
        for x, lean in [(52, -3), (132, 3)]:
            leg(c, x, 196, x + lean, width=6)
        c.rect(150, 196, 208, 253, "33241a", depth=3, wear=0.9, tex=1.6)
        for y in (200, 218, 236):
            c.rect(154, y, 204, y + 15, "3d2b1e", depth=2.5, wear=0.8, tex=1.6)
            c.disc(179, y + 7, 2.2, TARNISH, depth=1.2, rough=0)
        c.rect(40, 186, 214, 197, "4b3624", depth=2.5, wear=1.0, tex=1.6, shadow=0.45)
        c.poly([(68, 186), (76, 163), (128, 163), (136, 186)], "191b1c", depth=4, sheen=0.1, wear=0.9, shadow=0.4)
        c.rect(72, 154, 132, 164, "2b2e2f", r=4, depth=3, sheen=0.1, wear=0.8)
        c.rect(82, 132, 122, 156, "a89f87", rough=0.3, shadow=0.3)
        for y in range(137, 154, 4):
            c.line([(86, y), (112 + float(rng.uniform(-8, 6)), y)], 0.8, "3a342a")
        for row in range(3):
            for k in range(8 - row % 2):
                c.disc(80 + k * 6.6 + row % 2 * 3.3, 169 + row * 5.6, 2.2, "8f8a76", depth=1, rough=0)
        files(c, 148, 186, 40, 11)
        files(c, 192, 186, 20, 5)
        files(c, 54, 256, 42, 8)
        paper(c, 108, 240, 24, 12, 5.0)
        cone(c, 92, 72, 20, "20332a")
    elif i == 12:  # caged counter with till
        ground(8, 250, 0.7)
        c.rect(12, 184, 244, 255, "33241a", depth=3, tex=1.6, wear=0.8)
        for x in (20, 96, 172):
            c.rect(x, 196, x + 64, 244, "281c13", depth=5, tex=1.7, wear=0.7)
        c.rect(6, 176, 250, 188, "4a3422", depth=3, wear=1.0, tex=1.5, shadow=0.55)
        c.rect(40, 152, 92, 176, "6b552c", r=3, depth=4, wear=1.0, shadow=0.45)
        c.rect(44, 136, 88, 153, "7a6234", r=6, depth=4, wear=0.9)
        for row in range(2):
            for k in range(5):
                c.disc(52 + k * 7, 142 + row * 7, 2.4, "9a9278", depth=1.2, rough=0)
        c.rect(52, 122, 80, 137, "3c3020", r=2, depth=2)
        c.rect(56, 125, 76, 133, "948b6f", rough=0)
        c.line([(92, 160), (102, 150)], 2.6, TARNISH)
        c.disc(103, 149, 3.4, SOOT, depth=2, rough=0)
        for x in np.arange(12, 250, 17.0):
            if 118 < x < 170:
                c.line([(x, 118), (x, 148)], 3.0, "4c5153", shadow=0.3)
            else:
                c.line([(x, 118), (x, 176)], 3.0, "4c5153", shadow=0.3, wear=0.7)
        for y in (118, 148):
            c.rect(9, y - 2.5, 250, y + 2.5, "3b4042", depth=1.5, wear=1.0, rough=0.2)
        c.rect(154, 168, 176, 176, "8d8468", rough=0.3)
        c.words("NO CREDIT", 128, 220, 10, 70, "8d8468")
    elif i == 13:  # bar counter and stools
        ground(18, 240, 0.65)
        c.rect(26, 176, 232, 255, "2e1f15", depth=3, tex=1.7, wear=0.8)
        for x in np.arange(32, 224, 40.0):
            c.rect(x, 188, x + 34, 244, "241810", depth=5, tex=1.7)
        c.rect(18, 166, 240, 180, "3f2b1b", depth=4, wear=1.0, sheen=0.04, shadow=0.55)
        c.line([(24, 236), (234, 236)], 3.6, "6b5732", sheen=0.1, shadow=0.45)
        glass(c, 66, 166)
        glass(c, 166, 166, 10, "55503a")
        bottle(c, 86, 166, 12, 38, "1f3026", 0.3)
        ashtray(c, 196, 165)
        for x in (62, 128, 194):
            leg(c, x - 8, 208, x - 14, width=3.6, colour="44494b")
            leg(c, x + 8, 208, x + 14, width=3.6, colour="44494b")
            c.line([(x - 11, 236), (x + 11, 236)], 2.4, "44494b")
            c.ell(x - 18, 200, x + 18, 212, "3f1a17", depth=4, wear=1.0, shadow=0.6)
        cone(c, 140, 66, 19, "26231c")
    elif i == 14:  # ration scales and crates
        ground(10, 246, 0.7)
        for x, y, w, h in [(16, 210, 62, 45), (24, 170, 50, 40), (188, 218, 58, 37)]:
            c.rect(x, y, x + w, y + h, "46382a", depth=2, tex=1.8, wear=0.9, shadow=0.4)
            for k in range(1, 3):
                c.line([(x, y + h * k / 3), (x + w, y + h * k / 3)], 2.0, "17110c")
            for xx in (x + 3, x + w - 3):
                c.line([(xx, y + 1), (xx, y + h - 1)], 5, "33281d", wear=0.7)
            c.words("COUNCIL", x + w / 2, y + h / 2, 8, w - 16, "100d0a", alpha=0.8)
        table(c, 86, 182, 196, "4a3a2a")
        c.rect(108, 184, 160, 196, "4c5254", r=3, depth=4, wear=1.0, shadow=0.4)
        c.line([(134, 186), (134, 140)], 4.4, "565c5e", wear=0.8)
        c.disc(134, 146, 15, "6b552c", depth=3, wear=0.8, shadow=0.45)
        c.disc(134, 146, 11, "979079", rough=0.2)
        c.line([(134, 146), (141, 139)], 1.4, BLOOD)
        c.line([(98, 162), (170, 162)], 3.2, "6b552c")
        for x in (98, 170):
            c.line([(x, 162), (x - 11, 176)], 1.0, "7f7a68")
            c.line([(x, 162), (x + 11, 176)], 1.0, "7f7a68")
            c.poly([(x - 15, 175), (x + 15, 175), (x + 9, 182), (x - 9, 182)], "77653a", depth=2.5, wear=1.0)
        for x, w in [(94, 7), (102, 6)]:
            c.rect(x - w / 2, 170, x + w / 2, 175, IRON, depth=2)
        c.poly([(160, 174), (163, 166), (178, 165), (181, 174)], "7e7458", depth=3, tex=1.5)
    else:  # glass case of watches, each with its ticket
        ground(14, 244, 0.7)
        c.rect(24, 208, 232, 250, "2c1e14", depth=4, tex=1.6, wear=0.8)
        for x in (34, 100, 166):
            c.rect(x, 214, x + 56, 244, "241910", depth=4, tex=1.6)
        for x in (30, 226):
            leg(c, x, 248, x, width=8)
        c.rect(24, 142, 232, 208, "1c2a29", grad=0.4, depth=2)
        c.rect(28, 172, 228, 175, "5a6b66", rough=0)
        for row, y in enumerate((162, 196)):
            for k in range(8):
                x = 42 + k * 24.6 + float(rng.uniform(-2, 2))
                if rng.random() < 0.85:
                    watch(c, x, y, float(rng.uniform(4.5, 6.5)))
                c.line([(x + 6, y + 2), (x + 10, y + 7)], 0.6, "8d8468")
                c.rect(x + 7, y + 6, x + 14, y + 11, "9c9072", rough=0)
        for x in (52, 152):
            c.line([(x, 206), (x + 40, 144)], 9, "9fb4b0", alpha=0.12)
            c.line([(x + 18, 206), (x + 52, 152)], 3, "9fb4b0", alpha=0.14)
        for x in (24, 128, 232):
            c.line([(x, 141), (x, 208)], 3.6, "7a6334", sheen=0.08)
        for y in (141, 208):
            c.rect(21, y - 3, 235, y + 3, "6e5930", depth=2, wear=1.0, rough=0.2)
    # The same grime, brushwork and key as the walls behind.
    rgb = c.rgb * dabs(c, 0.11)[..., None]
    splash = smooth(226, 256, c.y + c.mottle * 6)
    rgb = mix(rgb, rgb * col("7a6c54"), splash * 0.6)
    rgb *= (1 + 0.05 * c.grain + 0.05 * c.patch)[..., None]
    covered = c.a > 0.6
    grey = lum(rgb)[..., None]
    rgb = rgb * 0.82 + grey * 0.18
    for _ in range(2):
        rgb = rgb * (target / max(float(lum(rgb)[covered].mean()), 1e-3))
        rgb = np.where(rgb > 0.6, 0.6 + 0.3 * np.tanh((rgb - 0.6) / 0.3), rgb)
    rgb, a, _ = c.down(sat(rgb))
    return rgb, a


def furniture():
    cells = [furnish(i) for i in range(16)]
    rgb = np.block(
        [[[cells[r * 4 + k][0]] for k in range(4)] for r in range(4)]
    )
    a = np.block([[cells[r * 4 + k][1] for k in range(4)] for r in range(4)])
    return bleed_colour(rgb, a), a


# ---------------------------------------------------------------- the Council
#
# Every sign, poster and banner belongs to one fictional regime: a needle
# spire with three stepped bars a side, sometimes over straight rays or above
# a lidless eye. Blood red, near black, bone, tarnished brass and a cold
# municipal green.

RED, BLACK, BONE, BRASS, GREEN = "#6e1410", "#121212", "#d8cdb4", "#9a7c3e", "#1f4a3e"


def rgb255(h):
    return col(h.lstrip("#"))


def emblem(d, cx, cy, s, fill):
    """The spire of the city's own mark. s is half its height.

    A needle between two shorter blades, with three slant-ended bars a side."""

    def poly(points):
        d.polygon([(cx + x * s, cy + y * s) for x, y in points], fill=fill)

    poly([(0, -1.04), (0.07, -0.7), (0.07, 0.72), (0, 1.04), (-0.07, 0.72), (-0.07, -0.7)])
    for side in (-1, 1):
        poly([(side * x, y) for x, y in [(0.18, -0.54), (0.25, -0.64), (0.25, 0.5), (0.18, 0.4)]])
        for y, outer, inner in [(-0.34, 0.94, 0.81), (-0.09, 0.76, 0.64), (0.16, 0.57, 0.46)]:
            poly([(side * x, v) for x, v in [(0.33, y), (outer, y), (inner, y + 0.13), (0.33, y + 0.13)]])


def rays(d, cx, cy, r0, r1, count, fill, duty=0.5):
    """A rising half disc of straight rays."""
    for i in range(count):
        a = np.pi + np.pi * (i + (1 - duty) / 2) / count
        b = a + np.pi * duty / count
        d.polygon(
            [(cx + np.cos(t) * r, cy + np.sin(t) * r) for t, r in
             ((a, r0), (a, r1), (b, r1), (b, r0))],
            fill=fill,
        )  # fmt: skip


def eye(d, cx, cy, w, h, fill, ground, line):
    """A lidless eye: a ring and pupil held in a lozenge."""

    def lozenge(k, colour):
        d.polygon(
            [(cx - w + k * w / h, cy), (cx, cy - h + k), (cx + w - k * w / h, cy),
             (cx, cy + h - k)],
            fill=colour,
        )  # fmt: skip

    lozenge(0, fill)
    lozenge(line, ground)
    inner = h * w / np.hypot(w, h) - line * 1.5
    for r, colour in [(inner, fill), (inner - line, ground), (inner * 0.4, fill)]:
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=colour)


def face(size, *names):
    for name in (*names, "DejaVuSans-Bold.ttf"):
        try:
            return ImageFont.truetype(name, size)
        except OSError:
            continue
    return ImageFont.load_default(size)


def heavy(size=240):
    return face(size, "Lato-Black.ttf", "Ubuntu-C.ttf", "DejaVuSansCondensed-Bold.ttf")


def type_mask(text, cap, widest, condense=0.72, tracking=0.035):
    """Heavy condensed capitals of an exact cap height."""
    font = heavy()
    probe = ImageDraw.Draw(Image.new("L", (8, 8)))
    _, top, _, bottom = probe.textbbox((0, 0), "H", font=font)
    ch = bottom - top
    gap = tracking * ch
    advance = [probe.textlength(c, font=font) for c in text]
    im = Image.new("L", (int(sum(advance) + gap * (len(text) - 1)) + 8, int(ch * 1.3)))
    d = ImageDraw.Draw(im)
    x = 4.0
    for c, a in zip(text, advance):
        d.text((x, int(ch * 0.15) - top), c, font=font, fill=255)
        x += a + gap
    height = int(round(cap * 1.3))
    width = int(round(min(widest, im.width * cap / ch * condense)))
    return im.resize((max(width, 1), height), Image.Resampling.LANCZOS)


def stamp(image, text, cx, cy, cap, widest, fill, **kw):
    m = type_mask(text, cap, widest, **kw)
    image.paste(fill, (int(cx - m.width / 2), int(cy - m.height / 2)), m)


labels = [
    "WARM BEDS",
    "RATION HALL",
    "PERMITS",
    "LOWTOWN · BAND 7",
    "RENT OFFICE",
    "PROVISIONS",
    "WASH HOUSE",
    "COAL BY COUPON",
    "ASSIZE",
    "LABOUR EXCHANGE",
    "BREAD · ONE PER CARD",
    "PAWN & FORFEIT",
    "KNOW YOUR LEVEL",
    "SILENCE AFTER BELL",
    "CLOCKS SET HERE",
    "COUNCIL MARKET",
]
official = {2: BLACK, 3: GREEN, 4: BLACK, 8: RED, 9: BLACK, 12: RED, 13: BLACK,
            14: BLACK, 15: RED}  # fmt: skip


def enamel(rgb, h, screws, chips=3):
    """Glaze, soot, fixing screws and chips through to rusting iron."""
    H, W = h.shape
    yy, xx = np.indices((H, W)).astype(np.float32)

    def cloud(sigma):
        a = gaussian_filter(rng.standard_normal((H, W)), sigma, mode="wrap")
        return (a / a.std()).astype(np.float32)

    peel, broad, fine, ragged = cloud(2.2), cloud(26), cloud(0.9), cloud(3.0)
    rgb = rgb * (1 + 0.014 * peel + 0.09 * broad)[..., None]
    glaze = np.exp(-(((xx * 0.42 + yy - H * 0.62) / (H * 0.17)) ** 2))
    rgb = rgb + (0.035 * glaze)[..., None]
    h = h + 0.004 * peel
    soot = sat(smooth(H * 0.55, H, yy) * (0.65 + 0.3 * broad) + 0.25 * smooth(0.6, 2.2, cloud(12)))
    rgb = mix(rgb, rgb * col("5d5348"), soot * 0.65)

    spots = []
    for _ in range(int(rng.integers(chips - 1, chips + 2))):
        if rng.random() < 0.5:
            x = rng.uniform(0, W)
            y = rng.choice([rng.uniform(0, 14), rng.uniform(H - 14, H)])
        else:
            x = rng.choice([rng.uniform(0, 20), rng.uniform(W - 20, W)])
            y = rng.uniform(0, H)
        spots.append((x, y, rng.uniform(5, 18)))
    for x, y in screws:
        if rng.random() < 0.3:
            spots.append((x, y, rng.uniform(12, 20)))
    spots.append((rng.uniform(W * 0.15, W * 0.85), rng.uniform(H * 0.1, H * 0.9), rng.uniform(5, 11)))
    dist = np.full((H, W), 1e4, np.float32)
    for x, y, r in spots:
        dist = np.minimum(dist, np.hypot(xx - x, yy - y) - r)
    dist = dist + ragged * 5.5
    halo = smooth(9, 0, dist)
    primer = smooth(4.5, 2.5, dist)
    chip = smooth(0.8, -0.8, dist)
    rgb = mix(rgb, col("8c4c24"), halo * 0.75 * sat(0.75 + 0.25 * fine))
    rgb = mix(rgb, col("a79c86"), primer * 0.75)
    iron_rgb = mix(np.zeros((H, W, 3)) + col("221a16"), col("71401f"), smooth(-0.3, 1.5, ragged + fine * 0.5))
    rgb = mix(rgb, iron_rgb, chip)
    h = h - primer * 0.08 - chip * 0.09 + chip * fine * 0.012
    drip = np.zeros((H, W), np.float32)
    row = np.zeros(W, np.float32)
    lane = gaussian_filter(rng.standard_normal(W), 3)
    lane = sat(lane / lane.std() * 0.45 + 0.55)
    for y in range(H):
        row = np.maximum(chip[y] * lane, row * 0.975)
        drip[y] = row
    rgb = mix(rgb, col("6e3a1c"), drip * (1 - chip) * 0.6)
    for x, y in screws:
        r = np.hypot(xx - x, yy - y)
        rgb = mix(rgb, col("7a3e1e"), smooth(24, 9, r) * 0.6)
        head = smooth(11, 9.5, r)
        a = rng.uniform(0, 3.14)
        slot = smooth(2.6, 1.4, np.abs(-(xx - x) * np.sin(a) + (yy - y) * np.cos(a))) * head
        dome = np.sqrt(sat(1 - (r / 11) ** 2))
        metal = col("7d7468") * (0.6 + 0.6 * sat((dome + (x - xx + y - yy) / 22)))[..., None]
        rgb = mix(rgb, metal, head)
        rgb = mix(rgb, col("1c1511"), slot * 0.85)
        h = h + dome * head * 0.22 - slot * 0.07
    return sat(rgb), sat(h)


def one_sign(i, text):
    W, H = 1024, 256
    civic = i in official
    ground = rgb255(official.get(i, "#0f1113"))
    yy, xx = np.indices((H, W)).astype(np.float32)
    rgb = np.zeros((H, W, 3), np.float32) + ground
    rgb *= (1.12 - 0.26 * yy / H)[..., None]
    h = np.full((H, W), 0.5, np.float32)

    def layer(draw):
        im = Image.new("L", (W, H))
        draw(ImageDraw.Draw(im), im)
        return np.asarray(im, np.float32) / 255

    def apply(m, colour, rise=0.0, shadow=0.55):
        nonlocal rgb, h
        if shadow:
            s = gaussian_filter(np.roll(m, (6, 5), (0, 1)), 2.0)
            rgb = rgb * (1 - shadow * s * (1 - m))[..., None]
        rgb = mix(rgb, colour, m)
        h = h + gaussian_filter(m, 1.4) * rise

    bone = mix(np.zeros((H, W, 3)) + rgb255(BONE), col("c4b694"), smooth(60, 200, yy))
    gilt = mix(np.zeros((H, W, 3)) + col("d3b56e"), col("7d6031"), smooth(60, 205, yy))
    gilt = gilt * (1 + 0.16 * np.sin(xx * 0.021 + yy * 0.047))[..., None]
    ink = bone if civic else gilt
    trim = rgb255(BONE) if civic else rgb255(BRASS)

    def border(d, im):
        if civic:
            d.rectangle((10, 10, W - 11, H - 11), outline=255, width=8)
        else:
            a, b, s = 12, H - 13, 18
            r = W - 1 - a
            pts = [(a + s, a), (r - s, a), (r - s, a + s), (r, a + s), (r, b - s),
                   (r - s, b - s), (r - s, b), (a + s, b), (a + s, b - s), (a, b - s),
                   (a, a + s), (a + s, a + s), (a + s, a)]  # fmt: skip
            d.line(pts, fill=255, width=7)
            d.rectangle((38, 38, W - 39, H - 39), outline=255, width=2)

    apply(layer(border), trim, 0.16)
    left = 250 if civic else 118
    right = W - 62 if civic else W - 118

    def furniture_(d, im):
        # Hard rules above and below the lettering.
        for y, w in [(48, 10), (66, 3), (H - 67, 3), (H - 49, 10)]:
            d.rectangle((left, y - w // 2, right, y + (w + 1) // 2), fill=255)
        if civic:
            d.rectangle((222, 34, 230, H - 35), fill=255)
            d.rectangle((236, 34, 238, H - 35), fill=255)
            emblem(d, 126, 130, 88, 255)
        else:
            for x, s in ((80, 1), (W - 80, -1)):
                for k, (reach, t) in enumerate([(14, 92), (28, 62), (42, 34)]):
                    a = x + s * (k * 12 - 14)
                    d.rectangle((a - 3, 128 - t / 2 - 8, a + 3, 128 + t / 2 + 8), fill=255)

    apply(layer(furniture_), trim, 0.1)

    def words(d, im):
        stamp(im, text, (left + right) / 2, 128, 100, right - left - 14, 255, condense=0.8)

    m = layer(words)
    if not civic:
        apply(sat(gaussian_filter(m, 2.2) * 3.2), col("050505"), 0.02, 0.0)
    apply(m, ink, 0.14, 0.6)
    if not civic:  # a dark inline through the gilding
        inner = smooth(0.6, 0.95, gaussian_filter(m, 2.2))
        line = inner * np.roll(inner, -13, 1) * (1 - np.roll(inner, 5, 1))
        rgb = mix(rgb, col("151109"), sat(gaussian_filter(line, 0.8) * 1.4) * 0.8)
    rgb, h = enamel(rgb, h, [(36, 34), (W - 36, 34), (36, H - 34), (W - 36, H - 34)])
    out = np.dstack([rgb, h]).astype(np.float32)
    return out.reshape(128, 2, 512, 2, 4).mean((1, 3))


def signs():
    out = np.zeros((S, S, 4), np.float32)
    for i, text in enumerate(labels):
        y, x = i // 2 * 128, i % 2 * 512
        out[y : y + 128, x : x + 512] = one_sign(i, text)
    return out[..., :3], out[..., 3]


# ---------------------------------------------------------------- posters

N = 768  # poster drawing size, three times its cell


def propaganda(i):
    """One large Council poster in flat screen-printed inks."""
    ground = [BONE, BLACK, BONE, BLACK, RED, BLACK, RED, BLACK][i]
    im = Image.new("RGB", (N, N), ground)
    d = ImageDraw.Draw(im)
    mid = N // 2

    def rules(top, colour):
        d.rectangle((44, top, N - 44, top + 10), fill=colour)
        d.rectangle((44, top + 17, N - 44, top + 21), fill=colour)

    def band(y0, y1, colour):
        d.rectangle((26, y0, N - 27, y1), fill=colour)

    def words(text, y, cap, colour, widest=N - 128, **kw):
        stamp(im, text, mid, y, cap, widest, colour, **kw)

    edge = BONE if ground != BONE else BLACK
    d.rectangle((20, 20, N - 21, N - 21), outline=edge, width=6)
    if i == 0:
        rays(d, mid, 570, 0, 370, 17, RED, 0.56)
        d.ellipse((mid - 150, 420, mid + 150, 720), fill=BONE)
        emblem(d, mid, 370, 196, BLACK)
        words("THE COUNCIL", 92, 84, BLACK)
        rules(148, BLACK)
        band(584, N - 27, BLACK)
        words("PROVIDES", 666, 116, BONE)
    elif i == 1:
        for r in (150, 215, 280, 345):
            d.arc((mid - r, 320 - r, mid + r, 320 + r), 135, 225, fill=RED, width=20)
            d.arc((mid - r, 320 - r, mid + r, 320 + r), -45, 45, fill=RED, width=20)
        d.rectangle((mid - 14, 130, mid + 14, 580), fill=BRASS)
        for side in (-1, 1):
            for y, reach, mouth in [(210, 210, 78), (400, 160, 58)]:
                x0, x1 = mid + side * 14, mid + side * reach
                d.polygon([(x0, y - 16), (x1, y - mouth), (x1, y + mouth), (x0, y + 16)], fill=BONE)
                xa, xb = x1 + side * 4, x1 + side * 26
                d.rectangle((min(xa, xb), y - mouth - 6, max(xa, xb), y + mouth + 6), fill=BRASS)
                d.polygon([(x0, y), (x1, y + mouth), (x1, y + mouth * 0.45), (x0, y + 8)], fill="#a89c82")
        for k, w in enumerate([150, 110, 70]):
            d.rectangle((mid - w // 2, 556 + k * 0, mid + w // 2, 578), fill=BRASS)
        emblem(d, mid, 96, 56, RED)
        band(596, N - 27, RED)
        words("THE ASSIZE HEARS", 672, 104, BONE, condense=0.66)
    elif i == 2:
        words("KNOW YOUR", 82, 76, BLACK)
        rules(132, BLACK)
        floors = 9
        for k in range(floors):
            y = 176 + k * 45
            w = 90 + k * 27 + (k % 2) * 8
            colour = RED if k == 6 else BLACK
            d.rectangle((mid - w, y, mid + w, y + 36), fill=colour)
            for x in range(mid - w + 14, mid + w - 20, 28):
                d.rectangle((x, y + 11, x + 9, y + 27), fill=BONE)
            d.rectangle((52, y + 14, 52 + 30 + (10 if k == 6 else 0), y + 22), fill=colour)
            if k == 6:
                d.polygon([(N - 52, y + 2), (N - 92, y + 18), (N - 52, y + 34)], fill=RED)
        d.rectangle((mid - 8, 150, mid + 8, 176), fill=BLACK)
        band(596, N - 27, BLACK)
        words("LEVEL", 672, 112, BONE)
    elif i == 3:
        words("IDLE HANDS", 82, 80, BONE)
        rules(134, RED)
        d.rectangle((mid - 6, 165, mid + 6, 280), fill=BRASS)
        for a in range(20, 161, 20):
            c_, s_ = np.cos(np.radians(a)), np.sin(np.radians(a))
            d.line((mid + c_ * 150, 385 + s_ * 120, mid + c_ * 250, 385 + s_ * 205), fill="#3a3733", width=16)
        d.polygon([(mid - 45, 272), (mid + 45, 272), (mid + 160, 390), (mid - 160, 390)], fill=BRASS)
        d.polygon([(mid - 26, 290), (mid + 26, 290), (mid + 92, 376), (mid - 92, 376)], fill="#6d5830")
        d.rectangle((mid - 176, 390, mid + 176, 410), fill=BONE)
        d.pieslice((mid - 70, 348, mid + 70, 488), 0, 180, fill="#43464a")
        d.arc((mid - 52, 366, mid + 52, 470), 25, 75, fill=BONE, width=8)
        d.line([(mid, 488), (mid, 500), (mid + 36, 512), (mid + 36, 530), (mid - 30, 544), (mid - 30, 566)], fill="#8a857a", width=9, joint="curve")
        band(590, N - 27, RED)
        words("DIM LAMPS", 670, 112, BONE)
    elif i == 4:
        words("PAY ON", 82, 82, BONE)
        rules(134, BONE)
        for r, colour in [(176, BLACK), (164, BRASS), (146, BLACK), (138, BRASS)]:
            d.ellipse((290 - r, 372 - r, 290 + r, 372 + r), fill=colour)
        emblem(d, 290, 372, 104, BLACK)
        for r, colour in [(146, BLACK), (134, BONE), (118, BLACK), (112, BONE)]:
            d.ellipse((510 - r, 440 - r, 510 + r, 440 + r), fill=colour)
        for k in range(12):
            a = k * np.pi / 6
            d.line((510 + np.cos(a) * 84, 440 + np.sin(a) * 84, 510 + np.cos(a) * 106, 440 + np.sin(a) * 106), fill=BLACK, width=10 if k % 3 == 0 else 5)
        d.line((510, 440, 510, 350), fill=BLACK, width=14)
        d.line((510, 440, 458, 470), fill=BLACK, width=18)
        d.ellipse((496, 426, 524, 454), fill=RED)
        band(594, N - 27, BLACK)
        words("RENT DAY", 672, 112, BONE)
    elif i == 5:
        rays(d, mid, 250, 150, 340, 21, RED, 0.45)
        eye(d, mid, 250, 250, 150, BONE, BLACK, 17)
        for k in range(8):
            y = 570 - k * 24
            w = 270 - k * 30
            d.rectangle((mid - w, y - 17, mid + w, y), fill="#2b2826")
            d.rectangle((mid - w, y - 20, mid + w, y - 15), fill=BONE)
        d.rectangle((mid - 22, 372, mid + 22, 410), fill=RED)
        rules(592, RED)
        words("WE SEE YOU HOME", 682, 96, BONE, condense=0.66)
    elif i == 6:
        words("ONE SPIRE", 90, 94, BONE)
        rules(150, BLACK)
        for row, (count, s, y) in enumerate([(9, 30, 215), (7, 40, 292), (5, 56, 388), (3, 80, 506)]):
            for k in range(count):
                x = mid + (k - (count - 1) / 2) * (N - 100) / count
                emblem(d, x, y, s, BLACK if row < 3 else BONE)
        band(596, N - 27, BLACK)
        words("ONE VOICE", 672, 112, BONE)
    else:
        d.rectangle((26, 26, N - 27, 470), fill=RED)
        for k, (w, t) in enumerate([(96, 210), (70, 158), (48, 112)]):
            for side in (-1, 1):
                x = mid + side * (232 + k * 40)
                d.rectangle((x - 10, 270 - t / 2, x + 10, 270 + t / 2), fill=BLACK)
        d.rectangle((mid - 26, 66, mid + 26, 110), fill=BLACK)
        d.pieslice((mid - 116, 100, mid + 116, 332), 180, 360, fill=BLACK)
        d.polygon([(mid - 116, 216), (mid + 116, 216), (mid + 168, 390), (mid - 168, 390)], fill=BLACK)
        d.rectangle((mid - 196, 390, mid + 196, 424), fill=BONE)
        d.ellipse((mid - 34, 420, mid + 34, 484), fill=BONE)
        for dx in (-70, -52):
            d.line((mid + dx, 140, mid + dx - 58, 372), fill=BRASS, width=7)
        emblem(d, mid, 280, 70, BONE)
        words("CURFEW", 572, 140, BONE)
        rules(656, RED)
        words("LAST BELL", 718, 54, BONE, tracking=0.2, condense=0.8)
    a = np.asarray(im, np.float32) / 255
    return a.reshape(256, 3, 256, 3, 3).mean((1, 3))


def pasted(i, art):
    """Paste, fade, tear and soot. An older sheet shows where this one tore."""
    n = 256
    yy, xx = np.indices((n, n)).astype(np.float32)

    def cloud(s):
        a = gaussian_filter(rng.standard_normal((n, n)), s, mode="wrap")
        return (a / a.std()).astype(np.float32)

    paper, fibre, blot, wrinkle, ragged = cloud(0.7), cloud(0.4), cloud(16), cloud(5), cloud(2.2)
    t = art[i].copy()
    t[..., 0] = np.roll(t[..., 0], 1, 1)
    screen = np.sin((xx + yy) * 1.3) * np.sin((xx - yy) * 1.3)
    t = t + (0.025 * screen + 0.02 * paper + 0.015 * fibre)[..., None]
    starve = smooth(1.1, 2.3, cloud(1.5) + 0.6 * cloud(11))
    t = mix(t, col("b7a98a"), starve * 0.28)
    t = mix(t, col("8d8069"), smooth(0.0, 2.2, blot) * 0.22)
    card = 0.62 + 0.012 * paper + 0.03 * wrinkle
    # Vertical paste wrinkles catch the light.
    for _ in range(4):
        x0, lean = rng.uniform(20, n - 20), rng.uniform(-0.25, 0.25)
        d = xx - x0 - lean * (yy - n / 2) + wrinkle * 2.2
        ridge = np.exp(-((d / 1.8) ** 2)) * sat(0.6 + 0.5 * cloud(22))
        t = t * (1 + 0.17 * ridge - 0.14 * np.roll(ridge, 4, 1))[..., None]
        card = card + ridge * 0.1
    old = art[(i + 3) % 8] * 0.62 + col("8a7a5c") * 0.3
    tear = np.full((n, n), 1e4, np.float32)
    corners = rng.permutation(4)[:2]
    for c in corners:
        cx, cy = (n - 1) * (c % 2), (n - 1) * (c // 2)
        tear = np.minimum(tear, np.abs(xx - cx) * rng.uniform(0.6, 1.3) + np.abs(yy - cy) - rng.uniform(18, 40))
    ex = rng.choice([0, n - 1])
    tear = np.minimum(tear, np.hypot((xx - ex) * 3.0, yy - rng.uniform(70, 170)) - rng.uniform(16, 32))
    tear = tear + ragged * 5.0
    lost = smooth(0.8, -0.8, tear)
    fray = smooth(5.5, 1.0, tear) * (1 - lost)
    shade = smooth(9, 0, np.roll(tear, (-3, -3), (0, 1))) * lost
    t = mix(t, col("d9cfb6") * (1 + 0.06 * fibre)[..., None], fray * 0.9)
    t = mix(t, old, lost)
    t *= (1 - 0.3 * shade)[..., None]
    # Parts of the older sheet have come away to the board.
    bare = lost * smooth(0.5, 0.9, cloud(7))
    t = mix(t, col("332d27") * (1 + 0.1 * paper)[..., None], bare)
    card = card - lost * 0.12 - bare * 0.1 + fray * 0.04
    edge = np.minimum.reduce([xx, n - 1 - xx, yy, n - 1 - yy])
    t = mix(t, col("2a231c"), sat(np.exp(-edge / 6) * (0.65 + 0.25 * blot)) * 0.75)
    soot = sat(smooth(0.8, 2.8, cloud(20) + 0.3 * cloud(4)) + smooth(n * 0.8, n, yy) * 0.25)
    t = mix(t, t * col("5a5046"), soot * 0.45)
    lane = gaussian_filter(rng.standard_normal(n), 2.0)
    lane = sat(lane / lane.std() - 0.9)
    t *= (1 - 0.3 * (lane[None, :] * smooth(0, 90 + 40 * blot, n - yy) * smooth(n, 0, yy)))[..., None]
    return sat(t), sat(card)


def small_plate(i):
    """Door numbers, prices and warnings in vitreous enamel."""
    W = 512
    text = ["Nº 16", "07 B", "419", "L · 3", "2½ d", "DANGER", "4 d", "CLOSED"][i - 8]
    ground = [GREEN, BLACK, GREEN, BLACK, BONE, BONE, BONE, RED][i - 8]
    ink = BLACK if ground == BONE else BONE
    base = Image.new("RGB", (W, W), ground)
    raised = Image.new("L", (W, W))
    d, r = ImageDraw.Draw(base), ImageDraw.Draw(raised)

    def rect(box, colour, lift=200, width=0):
        if width:
            d.rectangle(box, outline=colour, width=width)
            r.rectangle(box, outline=lift, width=width)
        else:
            d.rectangle(box, fill=colour)
            r.rectangle(box, fill=lift)

    def words(t, y, cap, colour=ink, widest=W - 90, **kw):
        stamp(base, t, W / 2, y, cap, widest, colour, **kw)
        stamp(raised, t, W / 2, y, cap, widest, 255, **kw)

    rect((14, 14, W - 15, W - 15), ink, width=12)
    rect((36, 36, W - 37, W - 37), BRASS if ground != BONE else RED, width=4)
    if i < 12:
        rect((62, 108, W - 63, 122), ink)
        rect((62, W - 123, W - 63, W - 109), ink)
        words(text, 256, 196, widest=W - 110, condense=0.74)
        words("LEVEL 7" if i % 2 else "DOOR", 74, 36, tracking=0.3)
        emblem(d, W / 2, W - 70, 34, ink)
        emblem(r, W / 2, W - 70, 34, 255)
    elif i in (12, 14):
        rect((62, 62, W - 63, 138), RED)
        words("BY COUPON", 100, 46, BONE, tracking=0.12)
        words(text, 290, 210, condense=0.8)
        rect((62, W - 110, W - 63, W - 96), BLACK)
    elif i == 13:
        rect((50, 50, W - 51, 154), RED)
        words(text, 102, 72, BONE)
        for draw, colour, k in ((d, BLACK, 1), (r, 255, 1)):
            draw.polygon(
                [(292, 172), (184, 318), (246, 318), (192, 424), (340, 268), (270, 268), (336, 172)],
                fill=colour,
            )  # fmt: skip
        words("H.V.", 448, 52, BLACK, tracking=0.2)
    else:
        emblem(d, W / 2, 128, 76, BONE)
        emblem(r, W / 2, 128, 76, 255)
        words("CLOSED", 278, 104)
        rect((36, 350, W - 37, 464), BLACK, 120)
        words("BY ORDER", 408, 70)
    rgb = np.asarray(base, np.float32) / 255
    h = 0.48 + gaussian_filter(np.asarray(raised, np.float32) / 255, 1.5) * 0.17
    screws = [(66, 66), (W - 66, 66), (66, W - 66), (W - 66, W - 66)]
    rgb, h = enamel(rgb, h, screws)
    out = np.dstack([rgb, h]).astype(np.float32)
    return out.reshape(256, 2, 256, 2, 4).mean((1, 3))


def prints():
    """Eight propaganda sheets above eight small enamel plates."""
    art = [propaganda(i) for i in range(8)]
    rgb = np.zeros((S, S, 3), np.float32)
    h = np.zeros((S, S), np.float32)
    for i in range(16):
        y, x = i // 4 * 256, i % 4 * 256
        if i < 8:
            a, b = pasted(i, art)
        else:
            tile = small_plate(i)
            a, b = tile[..., :3], tile[..., 3]
        rgb[y : y + 256, x : x + 256] = a
        h[y : y + 256, x : x + 256] = b
    return rgb, h


# ---------------------------------------------------------------- banners


def banner_art(i):
    """Drawn at 1:3, the proportion banners hang at, then squeezed into 1:4."""
    W, H = 768, 2304
    ground = [RED, BLACK, RED, BLACK][i]
    im = Image.new("RGB", (W, H), ground)
    d = ImageDraw.Draw(im)
    mid = W // 2

    def both_edges(x, w, colour):
        d.rectangle((x, 0, x + w, H), fill=colour)
        d.rectangle((W - x - w, 0, W - x, H), fill=colour)

    d.rectangle((0, 70, W, 100), fill=BRASS)
    d.rectangle((0, 2040, W, 2066), fill=BRASS)
    d.rectangle((0, 2092, W, 2104), fill=BRASS)
    if i == 0:
        d.rectangle((mid - 150, 100, mid + 150, 2040), fill=BLACK)
        both_edges(mid - 186, 14, BLACK)
        both_edges(36, 14, BONE)
        for r, colour in [(300, BONE), (282, RED), (262, BLACK)]:
            d.polygon([(mid - r, 620), (mid, 620 - r * 1.35), (mid + r, 620), (mid, 620 + r * 1.35)], fill=colour)
        emblem(d, mid, 620, 222, BONE)
        for k, w in enumerate([150, 112, 74]):
            d.rectangle((mid - w, 1080 + k * 56, mid + w, 1110 + k * 56), fill=BONE)
    elif i == 1:
        rays(d, mid, 860, 60, 800, 13, RED, 0.5)
        for r, colour in [(340, BLACK), (310, BONE), (294, BLACK)]:
            d.ellipse((mid - r, 660 - r, mid + r, 660 + r), fill=colour)
        emblem(d, mid, 660, 262, RED)
        d.rectangle((40, 1040, W - 40, 1064), fill=RED)
        for k, w in enumerate([300, 220, 140]):
            d.rectangle((mid - w, 1100 + k * 62, mid + w, 1134 + k * 62), fill=RED)
        d.polygon([(mid - 70, 1300), (mid + 70, 1300), (mid, 1900)], fill=RED)
        both_edges(30, 16, RED)
    else:
        word = "ORDER" if i == 2 else "OBEY"
        both_edges(30, 40, BLACK if i == 2 else RED)
        both_edges(86, 10, BLACK if i == 2 else RED)
        if i == 2:
            d.ellipse((mid - 270, 180, mid + 270, 720), fill=BLACK)
            emblem(d, mid, 450, 230, BONE)
        else:
            rays(d, mid, 430, 190, 350, 15, RED, 0.45)
            eye(d, mid, 430, 300, 220, BONE, BLACK, 24)
            d.rectangle((mid - 16, 680, mid + 16, 760), fill=RED)
        d.rectangle((mid - 190, 790, mid + 190, 2000), fill=BLACK if i == 2 else RED)
        d.rectangle((mid - 190, 790, mid + 190, 808), fill=BONE)
        d.rectangle((mid - 190, 1982, mid + 190, 2000), fill=BONE)
        step = 1160 / len(word)
        for k, ch in enumerate(word):
            stamp(im, ch, mid, 815 + step * (k + 0.5), step * 0.74, 300, BONE, condense=1.0)
    im = im.resize((256, 1024), Image.Resampling.LANCZOS)
    return np.asarray(im, np.float32) / 255


def banner():
    """Heavy wool hung in vertical folds, faded, sooted and frayed."""
    W, H = 256, 1024
    yy, xx = np.indices((H, W)).astype(np.float32)
    rgbs, hs = [], []
    for i in range(4):

        def cloud(s, sx=1.0):
            a = gaussian_filter(rng.standard_normal((H, W)), (s, s * sx), mode="nearest")
            return (a / a.std()).astype(np.float32)

        rgb = banner_art(i)
        u, v = xx / W, yy / H
        sway = cloud(60)
        phase = rng.uniform(0, 6.3, 3)
        depth = 0.35 + 0.65 * smooth(0.02, 0.5, v)
        folds = (
            np.sin(u * 2 * np.pi * 2.6 + phase[0] + 0.7 * sway + 0.8 * np.sin(v * 3.1 + i)) * 0.62
            + np.sin(u * 2 * np.pi * 4.7 + phase[1] - 0.5 * sway + v * 2.0) * 0.25
            + np.sin(u * 2 * np.pi * 1.1 + phase[2] + v * 4.0) * 0.3
        ) * depth
        # Coarse twill: diagonal ribs crossed with uneven yarns.
        yarn_x = cloud(0.5) + 1.6 * cloud(0.6, 0.2)
        yarn_y = cloud(0.5)
        twill = np.sin((xx + yy * 0.5) * np.pi / 2.2 + 0.7 * cloud(1.5))
        cross = np.sin(yy * np.pi / 2.0 + 0.5 * cloud(2.0))
        weave = 0.55 * twill + 0.3 * cross + 0.18 * yarn_x + 0.1 * yarn_y
        h = 0.55 + folds * 0.24 + weave * 0.045 + cloud(12) * 0.012
        slope = np.gradient(folds, axis=1) * W / 16
        rgb = rgb * (1 + np.clip(slope * 0.34 + folds * 0.1, -0.42, 0.34))[..., None]
        rgb = rgb * (1 + 0.075 * weave + 0.03 * cloud(1.0))[..., None]
        fade = smooth(-0.3, 2.0, cloud(45) + 0.3 * cloud(9))
        rgb = mix(rgb, rgb * 0.55 + col("8a7a68") * 0.45, fade * 0.5 * sat(1.1 - v))
        crest = sat(folds * 1.2) * sat(0.5 + 0.4 * cloud(14))
        rgb = mix(rgb, col("93867a"), crest * 0.14)
        stain = smooth(1.2, 2.2, cloud(11) + 0.35 * cloud(3))
        rgb = mix(rgb, rgb * col("655445"), stain * 0.55)
        tide = np.exp(-(((cloud(18) + 0.12 * cloud(3) - 1.1) / 0.07) ** 2))
        rgb = mix(rgb, col("8f7a5c"), tide * 0.22)
        streak = smooth(0.7, 2.4, cloud(1.2, 1) + 0 * xx)
        lane = gaussian_filter(rng.standard_normal(W), 3.0)
        lane = sat(lane / lane.std() - 0.4)
        rgb *= (1 - 0.3 * lane[None, :] * sat(1 - yy / (260 + 120 * sway)))[..., None]
        soot = sat(smooth(0.66, 1.03, v + 0.07 * cloud(9)) + 0.4 * smooth(0.06, 0.0, v))
        rgb = mix(rgb, col("14100d"), soot * 0.62)
        # Turned top hem and its stitching.
        hem = smooth(34, 30, yy)
        rgb *= (1 - 0.18 * hem)[..., None]
        h += hem * 0.08
        stitch = np.exp(-(((yy - 27) / 1.2) ** 2)) * (np.sin(xx * 0.9) > -0.3)
        rgb = mix(rgb, col("b5a586"), stitch * 0.5)
        # Frayed hem: ragged threads over the dark behind.
        length = gaussian_filter(rng.standard_normal(W), 0.7)
        length = length / length.std()
        slow = gaussian_filter(rng.standard_normal(W), 9)
        slow = slow / slow.std()
        cut = H - 56 + slow * 9 + length * 4
        thread = sat(0.5 + 1.4 * np.sin(np.arange(W) * np.pi / 2.0 + slow * 2))
        end = cut + 12 + 34 * sat(0.5 + 0.45 * length) * thread
        below = smooth(-1.2, 1.2, yy - cut[None, :])
        strand = thread[None, :] * smooth(1.5, -1.5, yy - end[None, :])
        hole = below * (1 - strand)
        rgb = mix(rgb, col("0b0908"), hole * 0.96)
        rgb = mix(rgb, rgb * 0.7 + col("4a3a30") * 0.5, below * strand)
        h = h * (1 - below * 0.35) - hole * 0.3
        # Moth holes.
        for _ in range(7):
            x, y = rng.uniform(20, W - 20), rng.uniform(H * 0.25, H * 0.93)
            r = np.hypot(xx - x, (yy - y) * 0.7) + cloud(2) * 1.6
            size = rng.uniform(2.5, 7)
            rgb = mix(rgb, col("b9a88a"), np.exp(-(((r - size - 1) / 1.4) ** 2)) * 0.35)
            gone = smooth(size + 0.7, size - 0.7, r)
            rgb = mix(rgb, col("0d0a09"), gone * 0.95)
            h -= gone * 0.2
        rgbs.append(sat(rgb))
        hs.append(sat(h))
    return np.hstack(rgbs), np.hstack(hs)


# ---------------------------------------------------------------- wear masks


def spread(m, mean=0.35):
    """Stretch a mask over 0..1, then bend it to the requested mean."""
    lo, hi = np.percentile(m, [0.3, 99.5])
    m = sat((m - lo) / (hi - lo))
    a, b = 0.1, 10.0
    for _ in range(30):
        g = np.sqrt(a * b)
        if (m[::4, ::4] ** g).mean() > mean:
            a = g
        else:
            b = g
    return (m ** np.float32(np.sqrt(a * b))).astype(np.float32)


def grime():
    # R: rust blooms with runs below them.
    wx = PX + noise(20, 90, 1.0) * 7
    wy = PY + noise(20, 90, 1.0) * 7
    field = sample(noise(4, 30, 1.2), wx, wy) + 0.4 * noise(30, 220, 0.8)
    bloom = smooth(0.7, 1.9, field)
    core = smooth(1.5, 2.2, field)
    grain = noise(90, 420, 0.3)
    tail = runs(core * smooth(-0.5, 1.2, noise(30, 160, 0.4)), 130, 2.5, 0.8)
    tail *= sat(0.75 + 0.35 * noise(40, 260, 0.5, sy=9))
    r = np.maximum(bloom * (0.75 + 0.18 * grain) + core * 0.25, tail * 0.85)
    r += 0.14 * sat(noise(3, 40, 1.2) * 0.5 + 0.5) + 0.04 * grain
    # G: long drips.
    g = (
        0.55 * noise(8, 220, 0.6, sy=22)
        + 0.4 * noise(3, 40, 1.0, sy=10)
        + 0.3 * noise(2, 10, 1.4)
    )
    src = smooth(1.7, 2.6, noise(16, 120, 0.3))
    drips = runs(src, 210, 1.6, 0.9)
    g = g + drips * 2.4 + 0.08 * noise(100, 400, 0.4)
    # B: soft patina clouds with speckle.
    b = noise(2, 40, 1.7) + 0.35 * noise(20, 150, 1.0) + 0.16 * noise(180, 500, 0.0)
    d1, _, cell, m = worley(95)
    size = rng.uniform(1.0, 3.6, m).astype(np.float32)[cell]
    b = b + smooth(size + 1, size - 1, d1) * (rng.random(m) < 0.16)[cell] * 1.3
    # A: fine scratches and swirls, every direction.
    paths = []
    for _ in range(1100):
        x, y = rng.uniform(0, S, 2)
        paths.append(
            (walk(x, y, rng.uniform(0, 6.3), 3, rng.uniform(5, 30), 0.1), 0.9)
        )
    fine = strokes(paths)
    swirls = []
    for _ in range(45):
        cx, cy = rng.uniform(0, S, 2)
        r0 = rng.uniform(18, 110)
        a0 = rng.uniform(0, 6.3)
        for k in range(int(rng.integers(3, 9))):
            t = np.linspace(a0, a0 + rng.uniform(0.8, 2.8), 22)
            rr = r0 + k * rng.uniform(2.5, 4.5)
            swirls.append(
                (np.stack([cx + rr * np.cos(t), cy + rr * np.sin(t)], 1), 0.8)
            )
    deep = strokes(
        [
            (walk(*rng.uniform(0, S, 2), rng.uniform(0, 6.3), 6, 34, 0.09), 1.8)
            for _ in range(70)
        ]
    )
    a = np.maximum.reduce(
        [fine * 0.85, strokes(swirls) * 0.65, deep]
    ) * sat(0.85 + 0.25 * noise(3, 20, 1.2))
    a = a + 0.22 * sat(noise(3, 24, 1.4) * 0.45 + 0.5) + 0.05 * noise(150, 450, 0.2)
    a = spread(a)
    rgb = np.dstack([spread(r), spread(g), spread(b)])
    return rgb, a


# ---------------------------------------------------------------- output

builders = {
    "iron": iron,
    "paving": paving,
    "brick": bricks,
    "render": plaster,
    "timber": timber,
    "tin": tin,
    "canvas": canvas_cloth,
    "pane": pane,
    "sign": signs,
    "print": prints,
    "chrome": chrome,
    "ashlar": ashlar,
    "terrazzo": terrazzo,
    "relief": relief,
    "plate": plate,
    "setts": setts,
    "foliage": foliage,
    "rooms": rooms,
    "furniture": furniture,
    "grime": grime,
    "banner": banner,
}


def surface(kind):
    """RGB in 0..1 and the alpha plane for one layer, seeded independently."""
    global rng
    rng = np.random.default_rng([44, list(builders).index(kind)])
    rgb, a = builders[kind]()
    return np.asarray(rgb, np.float32), np.asarray(a, np.float32)


def pixels(kind):
    rgb, a = surface(kind)
    return np.uint8(sat(np.dstack([rgb, a])) * 255 + 0.5)


def encode(image, quality, alpha_quality=100):
    f = io.BytesIO()
    image.save(
        f,
        format="WEBP",
        quality=quality,
        alpha_quality=alpha_quality,
        method=6,
        # Keep colour under zero alpha: height and masks share these texels.
        exact=True,
    )
    return base64.b64encode(f.getvalue()).decode()


def build(folder, names=None):
    from concurrent.futures import ProcessPoolExecutor

    names = names or [m[0] for m in materials]
    folder.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(max_workers=6) as pool:
        for name, blob in zip(names, pool.map(layer_blob, names)):
            (folder / f"surface-{name}.webp").write_bytes(base64.b64decode(blob))
            print(name, len(blob) * 3 // 4096, "KB", flush=True)


def layer_blob(name):
    if name == "grime":
        # Four unrelated masks. Lossy colour would bleed them into each other.
        coarse = pixels(name) // 12 * 12
        f = io.BytesIO()
        Image.fromarray(coarse).save(f, format="WEBP", lossless=True, exact=True, method=6)
        return base64.b64encode(f.getvalue()).decode()
    return encode(Image.fromarray(pixels(name)), 84, 75)


if __name__ == "__main__":
    import sys
    from pathlib import Path

    # Name layers to rebuild only those.
    build(Path(__file__).resolve().parents[1] / "site/data", sys.argv[1:])
