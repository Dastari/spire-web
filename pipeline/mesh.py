"""Metres, Z up. The front of a shop in local coordinates faces negative Y."""

import ctypes
import base64
import gzip
import json
import os
from contextlib import contextmanager
from math import sin, cos, pi, sqrt, ceil, atan2, hypot
from random import Random
from pathlib import Path
import numpy as np
from PIL import Image
from materials import materials, encode
from plan import refresh

# SPIRE_OUT sends a draft somewhere else, away from the page being served.
output = Path(os.environ.get("SPIRE_OUT") or Path(__file__).resolve().parents[1] / "site/data")
CENTER = (7.85, 11.55)
UNITS = 390  # stored steps per metre, measured from the column
faces, lamps, plumes, blockers = [], [], [], []
textures = {m[0]: i for i, m in enumerate(materials)}
textures["alloy"] = textures["chrome"]
textures["windows"] = 40
textures.setdefault("banner", 20)
outfalls = []
sections = []
buildings = []
# Floors one can stand on. Houses in the way are cut this far above them.
STREETS = [-2.1, -1.94, 0, 3.16, 8.26, 13.36, 18.46, 28.66]
CUT = 0.95
paths = []
# Parts that move are described here and built on the GPU every frame.
wires, cloths, clocks, faulty, pools, beacons = [], [], [], [], [], []
rods = {}  # cloth: the first face of the rod it hangs from
# Every address in the city: name, quarter and the spot in front of its door.
places, stops = [], []
UV = Random(361)

# Window layouts understood by the shader. Add WALL for the masonry between
# the openings, PANEL for cast ornament under the sill, ROOM for the interiors.
SASH, TRIPLE, CASEMENT, SHOP, ARCH, SLOT, PAIR, GLASS = range(8)
WALL = {"brick": 0, "ashlar": 8, "render": 16, "tin": 24}
PANEL = 32
FLATS, OFFICES, SHOPS = 0, 64, 128


def mark_section(start, kind):
    """Keep the faces of a cutaway feature together, including its trim."""
    if len(faces) > start:
        sections.append((start, len(faces), kind))


def mark_building(start):
    """One whole house. It steps aside when it stands before the player."""
    if len(faces) > start:
        buildings.append((start, len(faces)))


offset = (0, 0, 0)
cs, sn = 1, 0
soft = 0
_groups = 0


def world(p):
    x, y, z = p
    return offset[0] + cs * x - sn * y, offset[1] + sn * x + cs * y, offset[2] + z


@contextmanager
def group(x, y, z, yaw=0):
    global offset, cs, sn
    old = offset, cs, sn
    offset = world((x, y, z))
    cs, sn = cs * cos(yaw) - sn * sin(yaw), sn * cos(yaw) + cs * sin(yaw)
    yield
    offset, cs, sn = old


@contextmanager
def smooth():
    """Faces made inside share normals where their corners meet."""
    global soft, _groups
    old = soft
    _groups += 1
    soft = _groups
    yield
    soft = old


def turned():
    return atan2(sn, cs)


def walk(x1, y1, x2, y2, z, top=None):
    """A clear floor. With `top` it is a stair rising from y1 to y2."""
    x, y, h = world(((x1 + x2) / 2, (y1 + y2) / 2, z))
    paths.append(
        [0, x, y, cs, sn, abs(x2 - x1) / 2, (y2 - y1) / 2, h]
        + [h if top is None else h + top - z]
    )


def walk_ring(r0, r1, z, a0=0, a1=2 * pi, top=None):
    """Part of a gallery around the column. Angles run anticlockwise from +Y."""
    end = offset[2] + (z if top is None else top)
    paths.append([1, r0, r1, a0 + turned(), a1 - a0, 0, 0, offset[2] + z, end])


def address(name, quarter, x=0, y=-1.3, z=0):
    places.append([name, quarter, *(round(v, 2) for v in world((x, y, z)))])


def block(x, y, w, d, h=2.4, z=0):
    a = world((x, y, z))
    blockers.append([a[0], a[1], cs, sn, w / 2, d / 2, a[2], a[2] + h])


# Municipal lamps burn a sour yellow-green. Shops and rooms name their own.
MUNICIPAL = (0.83, 0.76, 0.27)


def light(p, power, r=6, color=MUNICIPAL, size=0.24):
    lamps.append([*world(p), *[power * c for c in color], size, r])


def failing(p, power, r=6, color=MUNICIPAL):
    """A lamp with a bad ballast. It is lit live instead of being baked."""
    faulty.append([*world(p), *[power * c for c in color], r])


def cable(a, b, sag, radius=0.016, bulbs=0):
    """A slack line that rides the breeze. Returns its index for hanging cloth."""
    wires.append([*world(a), *world(b), sag, radius, bulbs])
    for i in range(bulbs):
        t = (i + 0.5) / bulbs
        x, y, z = add(mul(a, 1 - t), mul(b, t))
        light((x, y, z - 4 * sag * t * (1 - t) - 0.3), 0.7, 3.6, (1, 0.6, 0.24), 0.06)
    return len(wires) - 1


def cloth_on(line, t0, t1, drop, paint, art=-1, weight=1.0):
    """Cloth pegged along a cable. `art` picks a printed banner."""
    c = int(paint, 16)
    cloths.append(
        [line, t0, t1, drop, *[round((c >> k & 255) / 255, 3) for k in (16, 8, 0)], art, weight]
    )


def banner(x, y, z, w, drop, art, weight=0.85):
    """A long cloth hung from a chromed rod. `z` is the rod."""
    a, b = (x - w / 2, y - 0.16, z), (x + w / 2, y - 0.16, z)
    beam(add(a, (-0.14, 0, 0)), add(b, (0.14, 0, 0)), 0.055, 0.055, steel_rod, "chrome")
    for p in (a, b):
        beam((p[0], y, z), p, 0.04, 0.04, steel_rod, "chrome")
    wires.append([*world(a), *world(b), 0, 0.0, 0])
    rods[len(cloths)] = len(faces) - 18
    cloth_on(len(wires) - 1, 0, 1, drop, "ffffff", art, weight)


def pull(first, by):
    """Draw a banner's rod away from its wall. The feet of its two arms stay there."""
    for i in range(first, first + 18):
        corners = [add(p, by) for p in faces[i][:4]]
        if i - first > 5:
            # beam(): four sides from its start to its end, then the cap of each.
            part = (i - first) % 6
            if part == 4:
                corners = faces[i][:4]
            elif part < 4:
                corners[:2] = faces[i][:2]
        faces[i] = (*corners, *faces[i][4:])


steel_rod = "b9b6ae"


def steam(p, size):
    plumes.append([*world(p), size])


def add(a, b):
    return tuple(x + y for x, y in zip(a, b))


def sub(a, b):
    return tuple(x - y for x, y in zip(a, b))


def mul(a, k):
    return tuple(x * k for x in a)


def cross(a, b):
    x, y, z = a
    u, v, w = b
    return y * w - z * v, z * u - x * w, x * v - y * u


def length(a):
    return sqrt(sum(x * x for x in a))


def unit(a):
    return mul(a, 1 / length(a))


def q(a, b, c, d, paint, tex="iron", emit=0, uv=None, style=0):
    if uv is None:
        uv = (UV.random(), UV.random(), length(sub(b, a)), length(sub(d, a)))
    faces.append(
        (
            world(a),
            world(b),
            world(c),
            world(d),
            paint,
            textures[tex],
            emit,
            uv,
            style,
            soft,
        )
    )


def panel(x, y, z, w, h, *mat, **kw):
    l, r = x - w / 2, x + w / 2
    q((l, y, z), (r, y, z), (r, y, z + h), (l, y, z + h), *mat, **kw)


def glazing(x, y, z, w, h, nx, nz, style, paint="ffffff", lit=0):
    """A wall of windows. The shader builds reveals, sashes and rooms behind it.
    `lit` forces every bay on. Zero leaves it to the tenants."""
    uv = (UV.randrange(-90, 60), UV.randrange(-90, 60), nx, nz)
    panel(x, y, z, w, h, paint, "windows", lit, uv, style)


# Middles of the planks in the timber texture, in metres. They run along v.
PLANKS = [0.098, 0.293, 0.473, 0.66, 0.84, 0.992, 1.168, 1.352, 1.523, 1.715, 1.906]


def board(a, b, c, d, paint, tex="iron", *mat):
    """One side of a box. Timber has its grain along the longer edge, and
    whatever is narrower than a plank is cut from a single one."""
    if tex != "timber":
        return q(a, b, c, d, paint, tex, *mat)
    if length(sub(b, a)) > 1.3 * length(sub(d, a)):
        a, b, c, d = b, c, d, a
    wide, long = length(sub(b, a)), length(sub(d, a))
    u, v = UV.random(), UV.random()
    if wide < 0.16:
        u = PLANKS[int(u * len(PLANKS))] - wide / 2
    q(a, b, c, d, paint, tex, *mat, uv=(u, v, wide, long))


def box(x, y, z, w, d, h, *mat, skip=""):
    """`skip` drops hidden sides: f(ront) b(ack) l(eft) r(ight) t(op) u(nder)."""
    l, r = x - w / 2, x + w / 2
    f, b = y - d / 2, y + d / 2
    t = z + h
    if "f" not in skip:
        board((l, f, z), (r, f, z), (r, f, t), (l, f, t), *mat)
    if "b" not in skip:
        board((r, b, z), (l, b, z), (l, b, t), (r, b, t), *mat)
    if "l" not in skip:
        board((l, b, z), (l, f, z), (l, f, t), (l, b, t), *mat)
    if "r" not in skip:
        board((r, f, z), (r, b, z), (r, b, t), (r, f, t), *mat)
    if "t" not in skip:
        board((l, f, t), (r, f, t), (r, b, t), (l, b, t), *mat)
    if "u" not in skip:
        board((l, b, z), (r, b, z), (r, f, z), (l, f, z), *mat)


def beam(a, b, w, d, *mat, up=(0, 0, 1)):
    axis = unit(sub(b, a))
    if abs(axis[2]) > 0.999:
        up = (0, 1, 0)
    u = mul(unit(cross(up, axis)), w / 2)
    v = mul(unit(cross(axis, u)), d / 2)
    r = [add(mul(u, i), mul(v, j)) for i, j in [(-1, -1), (1, -1), (1, 1), (-1, 1)]]
    for i in range(4):
        p, s = r[i - 1], r[i]
        q(add(a, p), add(a, s), add(b, s), add(b, p), *mat)
    q(*(add(a, k) for k in reversed(r)), *mat)
    q(*(add(b, k) for k in r), *mat)


def tube(a, b, r, *mat, n=10, end=None, cap=True):
    axis = unit(sub(b, a))
    u = unit(cross((0, 1, 0) if abs(axis[2]) > 0.99 else (0, 0, 1), axis))
    v = cross(axis, u)
    points = [
        add(mul(u, cos(i * 2 * pi / n)), mul(v, sin(i * 2 * pi / n))) for i in range(n)
    ]
    l = [add(a, mul(p, r)) for p in points]
    h = [add(b, mul(p, r if end is None else end)) for p in points]
    if n >= 8:
        with smooth():
            for i in range(n):
                q(l[i - 1], l[i], h[i], h[i - 1], *mat)
    else:
        for i in range(n):
            q(l[i - 1], l[i], h[i], h[i - 1], *mat)
    if cap:
        for i in range(1, n, 2):
            q(a, l[(i + 1) % n], l[i], l[i - 1], *mat)
            q(b, h[i - 1], h[i], h[(i + 1) % n], *mat)


def cylinder(x, y, z, r, h, *mat, **kwargs):
    tube((x, y, z), (x, y, z + h), r, *mat, **kwargs)


def lathe(x, y, z, profile, *mat, n=16):
    """Turn (radius, height) pairs into urns, finials, domes and balusters."""

    def at(i, r, h):
        a = 2 * pi * i / n
        return x + r * cos(a), y + r * sin(a), z + h

    for (r, h), (s, t) in zip(profile, profile[1:]):
        with smooth():
            for i in range(n):
                a, b, c, d = at(i, r, h), at(i + 1, r, h), at(i + 1, s, t), at(i, s, t)
                if r < 1e-4:
                    q(c, d, a, a, *mat)
                elif s < 1e-4:
                    q(a, b, c, c, *mat)
                else:
                    q(a, b, c, d, *mat)


library = None


# Curved ground and walls. The shader unrolls these from the angle around the
# column, so courses run on without a joint between segments.
RING_FLOOR, RING_WALL = 1, 2


def ring_uv(tex, r, base):
    """Tiles around the full circle, in fours so the pattern closes on itself."""
    size = materials[textures[tex]][1]
    return max(1, round(2 * pi * r / size / 4)), base, 0, 0


def baker():
    global library
    if library is None:
        library = ctypes.CDLL(os.environ.get("BAKER", "./bake.so"))
        library.bake.restype = library.volume.restype = None
    return library


def ptr(a):
    return ctypes.c_void_p(a.ctypes.data)


def quantise(points):
    return np.rint((points - np.float32([*CENTER, 0])) * UNITS)


def separate(data):
    """Lift coincident faces apart so nothing shimmers at grazing angles."""
    lib = baker()
    limit = 4_000_000
    pairs = np.zeros((limit, 2), np.int32)
    grid = np.float32([*CENTER, 0])
    for attempt in range(12):
        # Test the positions the renderer will actually receive.
        corners = data[:, :12].reshape(-1, 4, 3)
        corners[:] = quantise(corners) / UNITS + grid
        found = lib.coplanar(
            len(data), ptr(data), ctypes.c_float(0.0052), ptr(pairs), limit
        )
        if not found:
            print("no coincident faces after", attempt, "passes", flush=True)
            return
        ab = np.unique(np.sort(pairs[:found], axis=1), axis=0)
        u, v = corners[:, 1] - corners[:, 0], corners[:, 3] - corners[:, 0]
        normal = np.cross(u, v)
        area = np.linalg.norm(normal, axis=1)
        normal /= area[:, None] + 1e-12
        # The smaller face is the applied one: a plate, trim or decal.
        first = area[ab[:, 0]] < area[ab[:, 1]] * 0.999
        same = np.abs(area[ab[:, 0]] / (area[ab[:, 1]] + 1e-12) - 1) < 0.002
        first[same] = False
        small = np.where(first, ab[:, 0], ab[:, 1])
        move = np.unique(small)
        print("separating", len(move), "of", len(ab), "coincident pairs", flush=True)
        # Follow the dominant axis so the offset survives rounding.
        n = normal[move]
        n = n / np.abs(n).max(axis=1, keepdims=True)
        corners[move] += (n * 0.0072)[:, None]
    raise SystemExit(f"{len(ab)} coincident faces remain")


def compact(geo, batches, wanted):
    # Some very short arcs collapse to a single position at fixed-point
    # precision. Avoid zero-length shader tangents.
    keep = np.any(geo[:, :3] != geo[:, 3:6], axis=1) & np.any(
        geo[:, :3] != geo[:, 9:12], axis=1
    )
    keep &= wanted
    start = 0
    for batch in batches:
        stop = start + batch[0]
        batch[0] = int(keep[start:stop].sum())
        start = stop
    return keep, len(geo) - start - int((~keep[start:]).sum())


def halves(table):
    """Column by column, all low bytes before all high bytes. It packs better."""
    pairs = np.ascontiguousarray(table.T).view(np.uint8).reshape(table.shape[1], -1, 2)
    return pairs.transpose(0, 2, 1).tobytes()


def hull(points):
    """Convex outline, anticlockwise, without corners that hardly bend."""
    points = sorted({(round(float(x), 2), round(float(y), 2)) for x, y in points})
    if len(points) < 3:
        return []

    def half(points):
        line = []
        for p in points:
            while len(line) > 1:
                (ax, ay), (bx, by) = line[-2:]
                bend = (bx - ax) * (p[1] - ay) - (by - ay) * (p[0] - ax)
                if bend > 0.04 * hypot(p[0] - ax, p[1] - ay):
                    break
                line.pop()
            line.append(p)
        return line[:-1]

    return half(points) + half(points[::-1])


def outline(corners, wall, heights):
    """[middle, direction, half size, bottom, top] of a house, and its plan at
    every height where the page may have to cut it."""
    ring = hull(corners[wall].reshape(-1, 3)[:, :2])
    if len(ring) < 3:
        return None
    best = None
    ring = np.array(ring)
    for a, b in zip(ring, np.roll(ring, -1, 0)):
        c, s = (b - a) / np.linalg.norm(b - a)
        x, y = ring @ [c, s], ring @ [-s, c]
        area = np.ptp(x) * np.ptp(y)
        if best is None or area < best[0]:
            mx, my = (x.min() + x.max()) / 2, (y.min() + y.max()) / 2
            best = area, [mx * c - my * s, mx * s + my * c, c, s, np.ptp(x) / 2, np.ptp(y) / 2]
    low, high = corners[wall][:, :, 2].min(), corners[:, :, 2].max()
    plans = []
    a = corners[wall].reshape(-1, 3)
    b = np.roll(corners[wall], -1, 1).reshape(-1, 3)
    for k, z in enumerate(heights):
        across = (a[:, 2] - z) * (b[:, 2] - z) < 0
        t = (z - a[across, 2]) / (b[across, 2] - a[across, 2])
        plan = hull(a[across, :2] + (b[across, :2] - a[across, :2]) * t[:, None])
        if len(plan) > 2:
            plans.append([k, *(round(v, 2) for p in plan for v in p)])
    return [*(round(float(v), 3) for v in (*best[1], low, high)), plans]


def footing(corners, normal, tex):
    """What each floor is made of, for the sound of steps on it."""
    kinds = dict(brick=1, setts=1, iron=2, plate=2, chrome=2, tin=2, grille=2, timber=3, furniture=3, rooms=3)
    names = {i: name for name, i in textures.items() if name not in ("alloy", "windows")}
    up = np.flatnonzero(normal[:, 2] > 0.9)
    a, u, v = corners[up, 0], corners[up, 1] - corners[up, 0], corners[up, 3] - corners[up, 0]
    area = u[:, 0] * v[:, 1] - u[:, 1] * v[:, 0] + 1e-9
    out = []
    for kind, p1, p2, p3, p4, p5, p6, h, top in paths:
        votes = {}
        for s, t in ((0, 0), (-0.6, -0.5), (0.6, 0.5), (0.5, -0.6), (-0.5, 0.6), (0, 0.8), (0, -0.8)):
            if kind:
                r, turn = p1 + (p2 - p1) * (0.5 + s / 2.2), p3 + p4 * (0.5 + t / 2.2)
                x, y, z = CENTER[0] - r * sin(turn), CENTER[1] + r * cos(turn), h + (top - h) * (0.5 + t / 2.2)
            else:
                x = p1 + p3 * s * p5 - p4 * t * p6
                y = p2 + p4 * s * p5 + p3 * t * p6
                z = h + (top - h) * (0.5 + t / 2)
            dx, dy = x - a[:, 0], y - a[:, 1]
            m = (dx * v[:, 1] - dy * v[:, 0]) / area
            n = (dy * u[:, 0] - dx * u[:, 1]) / area
            on = (m > -0.02) & (m < 1.02) & (n > -0.02) & (n < 1.02)
            on &= abs(a[:, 2] - z) < (0.09 if top == h else 0.3)
            hit = np.flatnonzero(on)
            if len(hit):
                name = names.get(int(tex[up[hit[np.argmax(a[hit, 2])]]]) , "")
                votes[kinds.get(name, 0)] = votes.get(kinds.get(name, 0), 0) + 1
        out.append(max(votes, key=votes.get) if votes else 0)
    return out


def light_volume(data, lights, clouds=60):
    """Lamp fluence for the fog, stored as a sheet of horizontal slices."""
    size = np.array([128, 128, 40], np.int32)
    lo = np.float32([CENTER[0] - 80, CENTER[1] - 80, -3])
    step = np.float32([160 / 128, 160 / 128, 1.6])
    out = np.zeros((40, 128, 128, 3), np.float32)
    baker().volume(
        len(data), ptr(data), len(lights), ptr(lights), ptr(size), ptr(lo), ptr(step), ptr(out)
    )
    packed = np.uint8(np.minimum(255, np.log2(1 + out * 64) * 25))
    sheet = packed.reshape(5, 8, 128, 128, 3).swapaxes(1, 2).reshape(640, 1024, 3)
    return encode(Image.fromarray(sheet), 92)


def write_city(result):
    """Split the bake into cacheable binaries and one readable plan."""
    output.mkdir(parents=True, exist_ok=True)
    kinds = dict(mesh="mesh.gz", lighting="lighting.webp", heading="heading.webp", fog="fog.webp")
    for key, name in kinds.items():
        blob = base64.b64decode(result.pop(key))
        (output / name).write_bytes(blob)
        print(name, len(blob) // 1024, "KB")
    layers = [[list(m[1:]), f"surface-{m[0]}.webp"] for m in materials]
    kinds["figure"] = "figure.gz"  # made by figure.py
    plan = dict(files=kinds, surfaces=layers, district=result)
    with open(output / "city.json", "w") as file:
        json.dump(plan, file, separators=(",", ":"))
    refresh()


def pack(roof_count, samples=32):
    if samples < 1:
        raise ValueError("At least one sample per texel is required")
    count = len(faces)
    print(count, "quads,", len(lamps), "lights", flush=True)
    coords = np.asarray([f[:4] for f in faces], np.float32)
    tex = np.array([f[5] for f in faces])
    emit = np.array([f[6] for f in faces], np.float32)
    style = np.array([f[8] for f in faces], np.uint8)
    softness = np.array([f[9] for f in faces])
    colors = np.array([int(f[4], 16) for f in faces])
    tint = ((colors[:, None] >> [16, 8, 0]) & 255).astype(np.uint8)
    data = np.zeros((count, 20), np.float32)
    data[:, :12] = coords.reshape(count, 12)
    data[:, 12:15] = (tint / 255) ** 2 * 0.5
    glass = tex == textures["windows"]
    data[glass, 12:15] = [0.05, 0.034, 0.024]
    # Average glow of a facade: about two bays in five have somebody home.
    data[glass, 15] = np.where(emit[glass] > 0, 7 * emit[glass], 2.4)
    data[~glass, 15] = np.where(emit[~glass] < 4.2, emit[~glass], 0)
    data[tex == textures["canvas"], 16] = 0.34
    data[tex == textures["foliage"], 16] = 1
    separate(data)
    hidden = np.zeros(count, np.uint8)
    baker().buried(count, ptr(data), ptr(hidden))
    hidden[:] &= tex != textures["foliage"]
    print("dropping", int(hidden.sum()), "buried faces", flush=True)
    coords = data[:, :12].reshape(count, 4, 3).copy()
    center = coords.mean(1)
    width, height = [
        np.linalg.norm(coords[:, i] - coords[:, 0], axis=1) for i in (1, 3)
    ]
    normal = np.cross(coords[:, 1] - coords[:, 0], coords[:, 3] - coords[:, 0])
    normal /= np.linalg.norm(normal, axis=1)[:, None] + 1e-9
    distance = np.linalg.norm(
        np.maximum(np.abs(center - [2, 7, 0]) - [9, 14, 2], 0), axis=1
    )
    density = np.clip(16 / (1 + 0.21 * distance), 4.2, 16)
    # Contact shadows matter most where the camera can stand.
    floor = (normal[:, 2] > 0.9) & (center[:, 2] < 14) & (width * height > 0.3)
    density[floor] = np.maximum(density[floor], 8)
    density[glass] = np.where(center[glass, 2] < 14, 3.2, 1.7)
    floor_high = (center[:, 2] > 14) & (center[:, 2] < 31)
    density[(center[:, 2] > 24) & ~glass] = 1.9
    # The Warrens are walked too.
    inner = np.hypot(center[:, 0] - CENTER[0], center[:, 1] - CENTER[1]) < 43
    density[inner & floor_high & (normal[:, 2] > 0.9)] = 5
    density[inner & floor_high & (abs(normal[:, 2]) < 0.9) & ~glass & (width * height > 0.3)] = 3
    density[center[:, 2] < -5.6] = 0.5
    density[np.maximum(width, height) > 42] = 0.8
    density[(emit > 0) & ~glass] = 0.7
    if roof_count:
        density[-roof_count:] = 0.6
    dims = np.maximum(
        1, np.ceil(np.stack([width, height], axis=1) * density[:, None])
    ).astype(np.int32)
    dims = np.minimum(dims, 1024)
    dims[hidden > 0] = 1
    # Shelf packing, sorting by height avoids vertical fragmentation. Sample at texel
    # centres so linear filtering never reads the next face's lighting.
    size = 4096
    rects = np.zeros((count, 4), np.uint16)
    x = y = row = 0
    for i in np.argsort(-dims[:, 1], kind="stable"):
        w, h = map(int, dims[i])
        if x + w > size:
            x = 0
            y += row
            row = 0
        rects[i] = [x, y, w, h]
        row = max(row, h)
        x += w
    rows = (y + row + 7) // 8 * 8
    print(size, rows, "light atlas", flush=True)
    assert rows <= 8192
    pixels = dims.prod(1)
    whole = data.view(np.int32)
    whole[:, 17:19] = dims
    whole[:, 19] = np.cumsum(pixels) - pixels
    lights = np.array(lamps, np.float32)
    direct = np.empty((pixels.sum(), 3), np.float32)
    lit, heading = np.empty_like(direct), np.empty_like(direct)
    lib = baker()
    lib.bake(
        count, ptr(data), len(lamps), ptr(lights), ptr(direct), ptr(lit), ptr(heading), samples
    )
    print("transport complete", flush=True)
    atlas = np.zeros((rows, size, 3), np.uint8)
    packed = np.uint8(np.minimum(255, np.log2(1 + lit * 64) * 25))
    strength = np.linalg.norm(heading, axis=1)
    # Tangent-space tilt of the brightest light, shortened where it is diffuse.
    tilt = heading[:, :2] / (strength[:, None] + 1e-6)
    tilt *= np.clip(strength[:, None] * 1.15, 0, 1)
    tilt = np.uint8(np.clip(128 + tilt * 127, 0, 255))
    tall = np.zeros((2, rows, size), np.uint8) + 128
    for i, (x, y, w, h) in enumerate(rects.astype(int)):
        start = whole[i, 19]
        part = slice(start, start + w * h)
        atlas[y : y + h, x : x + w] = packed[part].reshape(h, w, 3)
        tall[:, y : y + h, x : x + w] = tilt[part].reshape(h, w, 2).transpose(2, 0, 1)
    # Fixed-point storage is independent of the renderer's GPU layout.
    points = quantise(coords).astype(np.int32)
    assert np.abs(points).max() < 32767
    geo = np.zeros((count, 24), np.int16)
    geo[:, :12] = points.reshape(count, 12)
    geo[:, 12:16] = rects.view(np.int16)
    geo[:, 16:20] = np.clip(np.rint(np.array([f[7] for f in faces]) * 256), -32767, 32767)
    attr = geo.view(np.uint8)
    attr[:, 40:43] = tint
    attr[:, 43] = tex + 64 * (softness > 0)
    attr[:, 44] = np.clip(np.rint(emit * 16), 0, 255)
    # Maximum projected size of the detail in centimetres. Long thin wires
    # and emissive surfaces stay visible when their area is small.
    extent = np.maximum(width, height)
    detail = np.sqrt(width * height)
    attr[:, 45] = np.where(
        (attr[:, 44] > 0) & (tex != textures["print"]),
        255,
        np.clip(np.ceil(100 * np.maximum(detail, extent * 0.24)), 1, 255),
    )
    attr[:, 46] = style
    # Shared normals for turned and swept parts.
    ids = np.flatnonzero(softness)
    corner = points[ids].reshape(-1, 3).astype(np.int64)
    key = (corner[:, 0] + 40000) * 2**34 + (corner[:, 1] + 40000) * 2**17
    key += corner[:, 2] + 40000
    key = np.stack([np.repeat(softness[ids], 4), key], 1)
    _, inverse = np.unique(key, axis=0, return_inverse=True)
    inverse = inverse.ravel()
    weighted = np.repeat(normal[ids], 4, axis=0)
    total = np.stack(
        [np.bincount(inverse, weighted[:, k]) for k in range(3)], 1
    )[inverse]
    total /= np.linalg.norm(total, axis=1)[:, None] + 1e-9
    curved = np.zeros((count, 4, 3), np.int8)
    curved[ids] = np.rint(total * 127).reshape(-1, 4, 3)
    # Whole houses, so one that hides the player can be taken away.
    owner = np.zeros(count, np.uint16)
    houses = []
    wall = (width * height > 1.2) & (abs(normal[:, 2]) < 0.5)
    for start, stop in buildings:
        plan = outline(coords[start:stop], wall[start:stop], [z + CUT for z in STREETS])
        if plan:
            houses.append(plan)
            owner[start:stop] = len(houses)
    print(len(houses), "houses")
    # Contiguous ranges can be culled at street zoom without walking triangles in JS.
    group_ids = np.zeros(count, np.int32)
    roles = [0]
    for start, stop, kind in sections:
        group_ids[start:stop] = len(roles)
        roles.append(kind)
    cells = np.floor(center / 12).astype(int)
    keys = -1 - ((cells[:, 0] + 12) * 1024 + (cells[:, 1] + 12) * 32 + cells[:, 2] + 12)
    keys[group_ids > 0] = group_ids[group_ids > 0]
    solid = count - roof_count
    order = np.concatenate(
        [np.argsort(keys[:solid], kind="stable"), np.arange(solid, count)]
    )
    keys = keys[order]
    cuts = np.flatnonzero(np.diff(keys[:solid])) + 1
    batches = []
    for ids in np.split(order[:solid], cuts):
        group_id = group_ids[ids[0]]
        points = coords[ids].reshape(-1, 3)
        lo = points.min(axis=0)
        hi = points.max(axis=0)
        batches.append(
            [
                len(ids),
                roles[group_id],
                *np.round(((lo + hi) / 2).astype(float), 2).tolist(),
                *np.round(((hi - lo) / 2 + 0.04).astype(float), 2).tolist(),
            ]
        )
    keep, roof_left = compact(geo[order], batches, hidden[order] == 0)
    batches = [b for b in batches if b[0]]
    geo, curved, owner = geo[order][keep], curved[order][keep], owner[order][keep]
    bent = curved[(geo.view(np.uint8)[:, 43] & 64) > 0]
    # Edges instead of absolute corners, column by column, compress far better.
    table = geo.copy()
    table[:, 9:12] = geo[:, 9:12] - geo[:, 0:3]
    table[:, 6:9] = geo[:, 6:9] - geo[:, 3:6] - table[:, 9:12]
    table[:, 3:6] = geo[:, 3:6] - geo[:, 0:3]
    table[1:, :3] = np.diff(geo[:, :3], axis=0)
    table[1:, 12] = np.diff(geo[:, 12])
    blob = base64.b64encode(
        gzip.compress(
            halves(table[:, :20])
            + table[:, 20:].copy().view(np.uint8).T.tobytes()
            + bent.reshape(-1, 12).T.tobytes()
            + halves(owner[:, None]),
            compresslevel=9,
            mtime=0,
        )
    ).decode()
    print(len(geo), "faces,", len(bent), "curved,", len(blob) // 1024, "KB mesh")
    result = dict(
        count=len(geo),
        curved=len(bent),
        roof=roof_left,
        split=1,
        houses=houses,
        cuts=dict(streets=STREETS, above=CUT),
        units=UNITS,
        batches=batches,
        paths=[[*(round(float(v), 3) for v in p), k] for p, k in zip(paths, footing(coords, normal, tex))],
        walls=[[round(float(v), 3) for v in p] for p in blockers],
        places=places,
        stops=stops,
        outfalls=[[round(float(v), 3) for v in p] for p in outfalls],
        lights=np.round(lights.astype(float), 2).tolist(),
        **{
            name: [[round(float(v), 3) for v in p] for p in rows]
            for name, rows in dict(
                wires=wires,
                cloths=cloths,
                clocks=clocks,
                faulty=faulty,
                pools=pools,
                beacons=beacons,
            ).items()
        },
        steam=[[round(float(v), 2) for v in p] for p in plumes],
        mesh=blob,
        lighting=encode(Image.fromarray(atlas), 90),
        heading=encode(Image.fromarray(np.concatenate(list(tall), 0)), 72),
        fog=light_volume(data, lights),
    )
    write_city(result)
