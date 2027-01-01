"""The galleria: concentric trading floors, their stairs and the bridges.

Every public level shares one 5.1 m storey, so each bridge is level and meets
a floor at both ends. All changes of height are made by stairs."""

from street import *
from neon import tubes, WORDS

GROUND, PROMENADE, GALLERY, SKYWAY, CROWN = -1.94, 3.16, 8.26, 13.36, 18.46
STOREY = 5.1
STEPS, TREAD = 30, 0.3
brass = "b58a4c"
silver = "c3c1ba"
stone = "8f8779"
pale = "b9ad93"
soot = "4e4a44"
brickred = "8a4a36"
AXES = [i * pi / 3 for i in range(6)]
TRACK = 47  # middle of the tram line
RAILS = (TRACK - 0.72, TRACK + 0.72)
amber = "e2d984"


def polar(r, a):
    return -r * sin(a), r * cos(a)


def around(a):
    """Local frame on a radius of the city. +Y points outward."""
    assert world((0, 0, 0))[:2] == (0, 0), "already inside a frame, so this would shift twice"
    return group(*CENTER, 0, a)


def sector(r0, r1, z, a0, a1, n, paint, tex, tile=4, emit=0, flip=False):
    """Level paving between two radii. Its courses follow the curve."""
    uv = ring_uv(tex, (r0 + r1) / 2, r0)
    for i in range(n):
        lo, hi = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        p = [(*polar(r, a), z) for r, a in [(r0, hi), (r0, lo), (r1, lo), (r1, hi)]]
        if flip:
            p = [p[1], p[0], p[3], p[2]]
        q(*p, paint, tex, emit, uv, RING_FLOOR)


def drum(r, z, h, a0, a1, n, paint, tex, inward=True, emit=0):
    """Vertical face of a ring, seen from the middle or from outside."""
    uv = ring_uv(tex, r, 0)
    for i in range(n):
        lo, hi = a0 + (a1 - a0) * i / n, a0 + (a1 - a0) * (i + 1) / n
        # Facing the column, increasing angle runs to the left.
        l, k = (hi, lo) if inward else (lo, hi)
        a, b = polar(r, l), polar(r, k)
        q((*a, z), (*b, z), (*b, z + h), (*a, z + h), paint, tex, emit, uv, RING_WALL)


def kerb(r0, r1, z, h, a0, a1, n, *mat):
    """A solid curved course: both faces, top and underside."""
    drum(r0, z, h, a0, a1, n, *mat)
    drum(r1, z, h, a0, a1, n, *mat, inward=False)
    sector(r0, r1, z + h, a0, a1, n, *mat, tile=2)
    sector(r0, r1, z, a0, a1, n, *mat, tile=2, flip=True)


def newel(x, y, z, h=1.12, lamp=False):
    box(x, y, z, 0.17, 0.17, h, iron, skip="u")
    box(x, y, z, 0.25, 0.25, 0.2, steel, skip="u")
    box(x, y, z + h, 0.23, 0.23, 0.07, silver, "chrome", skip="u")
    if lamp:
        cylinder(x, y, z + h + 0.07, 0.05, 0.1, silver, "chrome", n=12)
        globe = [(0.05, 0), (0.115, 0.035), (0.16, 0.1), (0.172, 0.17), (0.155, 0.24), (0.105, 0.305), (0, 0.342)]
        with smooth():
            lathe(x, y, z + h + 0.17, globe, "e6e09a", "pane", 7, n=20)
        light((x, y, z + h + 0.62), 5.4, 7, (0.84, 0.79, 0.3), 0.2)


def balustrade(a, b, posts=None, solid=True):
    """Level or raked guard between two points at floor height: chromed rail,
    iron uprights and a stepped deco panel in each bay."""
    run = hypot(b[0] - a[0], b[1] - a[1])
    if run < 0.15:
        return
    n = posts or max(1, round(run / 1.95))
    up = (0, 0, 1)

    def at(t, h):
        return add(add(mul(a, 1 - t), mul(b, t)), (0, 0, h))

    beam(at(0, 1.06), at(1, 1.06), 0.085, 0.06, silver, "chrome")
    beam(at(0, 0.95), at(1, 0.95), 0.035, 0.03, iron)
    beam(at(0, 0.13), at(1, 0.13), 0.045, 0.04, iron)
    for i in range(n + 1):
        x, y, z = at(i / n, 0)
        box(x, y, z, 0.07, 0.07, 1.03, iron, skip="u")
    if not solid:
        for i in range(n * 5):
            t = (i + 0.5) / (n * 5)
            beam(at(t, 0.13), at(t, 0.95), 0.018, 0.018, iron)
        return
    for i in range(n):
        for k, top in enumerate((0.95, 0.95, 0.95, 0.95, 0.95)):
            t = (i + (k + 1) / 6) / n
            beam(at(t, 0.13), at(t, top), 0.02, 0.02, iron)
        # A bronze chevron stepped across the middle bars.
        l, m, r = (i + 0.17) / n, (i + 0.5) / n, (i + 0.83) / n
        for h in (0.3, 0.42):
            beam(at(l, h), at(m, h + 0.27), 0.026, 0.03, brass, "chrome")
            beam(at(m, h + 0.27), at(r, h), 0.026, 0.03, brass, "chrome")


def balustrade_ring(r, z, a0, a1, solid=True, lamps_every=0):
    n = max(1, round(abs(a1 - a0) * r / 2.05))
    for i in range(n):
        p, k = [(*polar(r, a0 + (a1 - a0) * (i + j) / n), z) for j in (0, 1)]
        balustrade(p, k, 1, solid)
        if lamps_every and i % lamps_every == 0:
            newel(*p, lamp=True)


def flight(x, y, z, w, n=STEPS, tread=TREAD, rise=STOREY / STEPS, face=pale, tex="ashlar", guards="lr", solid=True, lamps_on=False, tuck=0):
    """A stair climbing along +Y from (y, z). Treads are level stone with a
    chromed nosing. It registers itself as walkable. The last `tuck` metres of
    the top tread dip under the edge of the floor it reaches, where that edge is
    curved. Everywhere else a floor has to begin where its stair ends."""
    run, height = n * tread, n * rise
    for i in range(n):
        yy, zz = y + i * tread, z + (i + 1) * rise
        l, r = x - w / 2, x + w / 2
        q((l, yy, zz - rise), (r, yy, zz - rise), (r, yy, zz), (l, yy, zz), face, tex)
        end = yy + tread - (tuck if i == n - 1 else 0)
        q((l, yy, zz), (r, yy, zz), (r, end, zz), (l, end, zz), face, tex, 0, (l, yy, w, end - yy))
        if end < yy + tread:
            q((l, end, zz - 0.015), (r, end, zz - 0.015), (r, yy + tread, zz - 0.06), (l, yy + tread, zz - 0.06), face, tex, 0, (l, end, w, tuck))
        box(x, yy + 0.018, zz - 0.018, w - 0.1, 0.05, 0.03, silver, "plate", skip="bu")
    if not solid:
        # Somebody may pass beneath.
        l, r, low, top = x - w / 2, x + w / 2, z - 0.05, z + height - 0.05
        q((l, y, low), (l, y + run, top), (r, y + run, top), (r, y, low), iron, "iron")
    for s in (-1, 1):
        X = x + s * (w / 2 + 0.11)
        beam((X, y - 0.1, z - 0.02), (X, y + run, z + height - 0.02), 0.22, 0.46, stone, "ashlar")
        if solid:
            # Side wall under the string, in courses so the texture stays true.
            for i in range(0, n, 3):
                yy, h = y + i * tread, i * rise
                if h > 0.1:
                    side = "r" if s < 0 else "l"
                    box(X, yy + 1.5 * tread, z, 0.18, 3 * tread, h, stone, "ashlar", skip="tufb" + side)
        if "lr"[s > 0] in guards:
            balustrade((X, y, z + 0.24), (X, y + run, z + height + 0.24), max(2, round(run / 2.2)), solid=False)
            newel(X, y - 0.16, z, 1.34, lamps_on)
            newel(X, y + run + 0.12, z + height, 1.34, lamps_on)
    walk(x - w / 2 + 0.3, y, x + w / 2 - 0.3, y + run, z, z + height)


def slab(x, y, z, w, d, thick=0.42, top="flagstone", paint="9c968a", edge=iron, under=True):
    q(
        (x - w / 2, y - d / 2, z),
        (x + w / 2, y - d / 2, z),
        (x + w / 2, y + d / 2, z),
        (x - w / 2, y + d / 2, z),
        paint,
        top,
        0,
        (0, 0, w, d),
    )
    box(x, y, z - thick, w, d, thick - 0.004, edge, skip="t" if under else "tu")
    box(x, y, z - thick * 0.42, w + 0.07, d + 0.07, 0.07, silver, "chrome")


def lift_cage(x, y, z, h, w=1.9):
    """Open chromed lift shaft with a lit car inside."""
    for s in (-1, 1):
        for t in (-1, 1):
            box(x + s * w / 2, y + t * w / 2, z, 0.13, 0.13, h, silver, "chrome", skip="u")
    for k in range(int(h / 1.275) + 1):
        for t in (-1, 1):
            box(x, y + t * w / 2, z + k * 1.275, w, 0.05, 0.06, iron)
            box(x + t * w / 2, y, z + k * 1.275, 0.05, w, 0.06, iron)
    for s in (-1, 1):
        for k in range(1, 6):
            for t in (-1, 1):
                box(x + t * w / 2, y - w / 2 + k * w / 6, z, 0.022, 0.022, h, iron, skip="tu")
    box(x, y, z + 5.3, w - 0.3, w - 0.3, 2.5, red, skip="fb")
    with group(x, y, z + 5.3):
        for a in (0, pi):
            with group(0, 0, 0, a):
                panel(0, -w / 2 + 0.16, 0.1, w - 0.36, 2.2, "ffc27c", "pane", 2.6)
                for i in (-1, 0, 1):
                    box(i * 0.44, -w / 2 + 0.14, 0, 0.05, 0.05, 2.4, silver, "chrome")
    for h2 in (2.4, 7.5, 12.6):
        light((x, y, z + h2), 9, 7, (1, 0.62, 0.3), 0.5)


def horns(x, y, z):
    """Public address cluster. The Council speaks from every corner."""
    box(x, y, z - 0.05, 0.14, 0.14, 0.42, iron)
    for k in range(4):
        with group(x, y, z + 0.16, k * pi / 2 + 0.3):
            a, b = (0, -0.1, 0), (0, -0.34, 0.03)
            tube(a, b, 0.045, steel, n=8, cap=False)
            tube(b, (0, -0.62, 0.05), 0.07, silver, "chrome", n=12, end=0.23, cap=False)
            tube((0, -0.61, 0.05), (0, -0.35, 0.03), 0.215, dark, n=12, end=0.03, cap=False)


SHOPKINDS = ["shop", "shutter", "shop", "awning", "works", "shop", "posters", "awning", "tunnel", "shop"]


def arch_bay(i, w, blocked=False):
    """One arcade unit carrying the promenade. The frame origin is the middle
    of the opening at street level and the street is on the -Y side."""
    kind = "tunnel" if blocked else SHOPKINDS[i * 7 % len(SHOPKINDS)]
    half, spring, H = 1.42, 2.25, STOREY
    paint = brickred if i // 6 % 2 else "7d6a58"
    # Wall face around a true arch.
    n = 12
    edge = w / 2 + 0.02

    def curve(k):
        a = pi - pi * k / n
        return half * cos(a), spring + 1.3 * sin(a)

    for s in (-1, 1):
        l, r = sorted((s * half, s * edge))
        q((l, 0, 0), (r, 0, 0), (r, 0, H), (l, 0, H), paint, "brick", 0, (l + 3, 0, r - l, H))
    for k in range(n):
        (x0, z0), (x1, z1) = curve(k), curve(k + 1)
        q((x0, 0, z0), (x1, 0, z1), (x1, 0, H), (x0, 0, H), paint, "brick", 0, (x0 + 3, 0, x1 - x0, H - z0))
        # Dressed voussoirs stand proud of the brick.
        with smooth():
            q((x1, 0, z1), (x0, 0, z0), (x0, 1.15, z0), (x1, 1.15, z1), soot, "ashlar")
        ox, oz = x0 * 1.17, spring + (z0 - spring) * 1.18
        px, pz = x1 * 1.17, spring + (z1 - spring) * 1.18
        q((x0, -0.09, z0), (x1, -0.09, z1), (px, -0.09, pz), (ox, -0.09, oz), pale if k in (5, 6) else stone, "ashlar")
        q((ox, -0.09, oz), (px, -0.09, pz), (px, 0, pz), (ox, 0, oz), stone, "ashlar")
        q((x1, -0.09, z1), (x0, -0.09, z0), (x0, 0, z0), (x1, 0, z1), stone, "ashlar")
    for s in (-1, 1):
        # Reveals face one another across the opening.
        f, b = (0, 1.15) if s < 0 else (1.15, 0)
        X = s * half
        q((X, f, 0), (X, b, 0), (X, b, spring), (X, f, spring), soot, "ashlar")
    # Fluted pier between the units, with a stepped capital.
    X = w / 2
    box(X, -0.2, 0, 0.62, 0.42, 0.75, soot, "ashlar", skip="bu")
    box(X, -0.15, 0.75, 0.46, 0.32, 3.2, stone, "ashlar", skip="bu")
    for k in (-0.13, 0, 0.13):
        box(X + k, -0.33, 0.85, 0.055, 0.06, 2.95, pale, "render", skip="bu")
    for k, (ww, h) in enumerate([(0.56, 0.12), (0.68, 0.12), (0.8, 0.14)]):
        box(X, -0.2, 3.95 + k * 0.13, ww, 0.36 + k * 0.08, h, pale, "ashlar", skip="b")
    box(0, -0.1, 4.36, w, 0.2, 0.1, silver, "chrome", skip="b")
    if kind in ("tunnel", "works"):
        panel(0, -0.052, 4.47, w - 0.8, 0.5, bronze, "relief", 0, (i % 2, 0.5, w - 0.8, 0.5))
    else:
        sign(0, -0.07, 4.46, 2.5, 0.48, [5, 9, 4, 15, 7, 11, 2, 10, 6, 1, 0][i % 11], 0.3)
    if i % 2 == 0:
        with group(X, -0.42, 2.72):
            lantern(0, -0.1, 0, 4.2)
        beam((X, -0.3, 3.35), (X, -0.62, 3.36), 0.05, 0.05, iron)
    y = 1.12
    if kind in ("shop", "awning"):
        glazing(-0.42, y, 0.5, 1.95, 2.9, 1, 1, GLASS + SHOPS, "ffffff", local.choice([0.9, 1.3, 1.7]))
        box(-0.42, y - 0.06, 0, 2.02, 0.16, 0.5, choice(paint_shop), "timber", skip="b")
        for k in (-1.4, -0.75, -0.1, 0.55):
            box(k, y - 0.05, 0.5, 0.06, 0.1, 2.9, silver, "chrome", skip="b")
        box(-0.42, y - 0.05, 2.55, 2, 0.08, 0.07, silver, "chrome", skip="b")
        with group(0.98, y, 0):
            box(0, -0.05, 0, 0.82, 0.08, 2.35, choice(paint), "timber", skip="b")
            glazing(0, -0.098, 0.95, 0.56, 1.2, 1, 1, GLASS + SHOPS, "ffffff", 0.8)
            box(0.3, -0.14, 0.9, 0.05, 0.07, 0.3, silver, "chrome")
            box(0, -0.05, 2.35, 0.9, 0.12, 0.09, iron)
            glazing(0, -0.02, 2.46, 0.84, 0.9, 1, 1, GLASS + SHOPS, "ffffff", 0.8)
        if i % 5 == 0:
            tubes(0, 0.5, 2.62, WORDS[i // 5 % len(WORDS)], 0.42, i // 5)
        light((0, 0.35, 2.7), 5, 7, (1, 0.66, 0.34), 0.5)
        light((0, -0.9, 2.35), 3.4, 6, (1, 0.55, 0.25), 0.5)
        if kind == "awning":
            with group(0, -0.04, 0):
                awning(3.1, 1.7, local.choice(["7d2018", "8b2a1e", "5f1d18"]), 3.15)
                if i % 3:
                    for k in range(3):
                        crate(-1 + k * 0.8, -0.62, 0)
                    fruit(-1, -0.62, 0.56)
                    fruit(-0.2, -0.62, 0.56)
            block(0, -0.7, 2.6, 0.7)
    elif kind == "shutter":
        box(0, y - 0.08, 0, 2.8, 0.1, 3.3, choice([steel, green, "5a4a40"]), "tin", skip="b")
        box(0, y - 0.18, 0, 2.8, 0.1, 0.12, silver, "chrome", skip="b")
        printed(0.4, y - 0.14, 1.2, 0.62, 0.86, 15, 0.02)
        printed(-0.7, y - 0.14, 0.9, 0.7, 1.0, i % 8, 0.02)
        light((0, -0.5, 3), 2.2, 5, (0.66, 0.8, 1))
        box(0, -0.12, 3.62, 0.42, 0.22, 0.09, "d7e6ff", "pane", 4, skip="b")
    elif kind == "posters":
        box(0, y, 0, 2.8, 0.1, 3.5, soot, "brick", skip="b")
        for k in range(6):
            printed(-0.92 + k % 3 * 0.92, y - 0.06, 0.45 + k // 3 * 1.22, 0.84, 1.14, (k + i) % 8, 0.03)
        light((0, 0.1, 3.2), 5, 6, (1, 0.8, 0.55), 0.2)
        box(0, 0.35, 3.3, 1.8, 0.1, 0.07, "ffe2b0", "pane", 5)
    elif kind == "works":
        box(0, y, 0, 2.8, 0.1, 3.5, soot, "brick", skip="b")
        for k in range(4):
            cylinder(-0.95 + k * 0.42, y - 0.24, 0, 0.13 - k * 0.018, 3.6, silver if k % 2 else oxide, "chrome" if k % 2 else "iron", n=12)
            for h in (0.5, 1.9, 2.8):
                cylinder(-0.95 + k * 0.42, y - 0.24, h, 0.17 - k * 0.018, 0.09, steel, n=12)
        gauge(0.85, y - 0.1, 1.7)
        valve_wheel(0.8, y - 0.2, 1.0)
        light((0.3, 0.1, 2.9), 4, 6, (1, 0.3, 0.1), 0.2)
        box(0.8, y - 0.1, 2.9, 0.3, 0.16, 0.2, "ff5a26", "pane", 5)
        steam((-0.3, 0.6, 0.1), 0.35)
    else:
        box(0, y + 0.1, 0, 2.84, 0.1, 3.6, dark, "brick", skip="b")
        box(0, y - 0.02, 0, 1.3, 0.12, 2.3, "3a4446", "plate", skip="b")
        printed(0, y - 0.1, 1.35, 0.5, 0.42, 13, 0.02)
        light((0, 0.1, 2.9), 2.5, 5, (1, 0.5, 0.2))
        box(0, y - 0.05, 2.75, 0.3, 0.12, 0.16, amber, "pane", 4)
    q((-half, 0, 0.012), (half, 0, 0.012), (half, 1.15, 0.012), (-half, 1.15, 0.012), "847a6c", "setts")


paint_shop = ["2c3532", "3c1d18", "2b2622", "39332a"]
oxide = "6b3327"


def printed(x, y, z, w, h, index, glow=0.02):
    """A pasted poster or an enamel plate from the printed atlas."""
    panel(x, y, z, w, h, "ffffff", "print", glow, (index % 4 * 0.25 + 0.002, index // 4 * 0.25 + 0.002, 0.246, 0.246))


def fruit(x, y, z):
    col = choice(["a93f1f", "a86d24", "6d763a", "9c2e18"])
    for j in range(5):
        for k in range(4):
            lathe(x - 0.26 + j * 0.13, y - 0.19 + k * 0.125, z - 0.03 + rand(0, 0.03), [(0.03, 0), (0.066, 0.045), (0.05, 0.1), (0, 0.125)], col, "render", 0, n=6)


def gauge(x, y, z, r=0.2):
    tube((x, y + 0.08, z), (x, y, z), r, silver, "chrome", n=16)
    tube((x, y, z), (x, y - 0.012, z), r * 0.85, "f1dfb8", "pane", 0.5, n=16)
    a = rand(-2, 2)
    beam((x, y - 0.02, z), (x + r * 0.65 * sin(a), y - 0.02, z + r * 0.65 * cos(a)), 0.014, 0.01, dark)


def valve_wheel(x, y, z, r=0.2):
    tube((x, y + 0.2, z), (x, y - 0.05, z), 0.035, silver, "chrome", n=8)
    for i in range(16):
        a, b = i * pi / 8, (i + 1) * pi / 8
        tube((x + r * sin(a), y, z + r * cos(a)), (x + r * sin(b), y, z + r * cos(b)), 0.022, red, n=6, cap=False)
        if i % 4 == 0:
            beam((x, y, z), (x + r * sin(a), y, z + r * cos(a)), 0.03, 0.025, red)


def bench(x, y, z, yaw=0):
    with group(x, y, z, yaw):
        for k in range(4):
            box(0, -0.18 + k * 0.12, 0.44, 1.8, 0.095, 0.045, oak, "timber")
        for k in range(3):
            box(0, 0.27 + k * 0.02, 0.62 + k * 0.13, 1.8, 0.035, 0.1, oak, "timber")
        for s in (-1, 1):
            box(s * 0.74, 0, 0, 0.07, 0.42, 0.44, silver, "chrome")
            box(s * 0.74, 0.28, 0.44, 0.06, 0.05, 0.56, iron)
        block(0, 0.05, 1.9, 0.6)


def planter(x, y, z, r=0.42):
    lathe(x, y, z, [(r * 0.7, 0), (r * 0.72, 0.08), (r * 0.6, 0.14), (r, 0.5), (r * 1.08, 0.52), (r * 1.08, 0.6)], stone, "ashlar", n=12)
    cylinder(x, y, z + 0.54, r * 0.98, 0.02, "2d221a", "render", n=12)
    from gardens import leaves

    leaves(x, y, z + 0.95, r * 1.15, 0.5, 14)
    block(x, y, r * 2, r * 2)


def kiosk(x, y, z, yaw=0):
    """Octagonal news and ration kiosk with a chromed roof."""
    with group(x, y, z, yaw):
        for i in range(8):
            with group(0, 0, 0, i * pi / 4):
                box(0, -1.06, 0, 0.9, 0.1, 0.95, "3d1c18", "timber", skip="b")
                if i % 4 != 2:
                    glazing(0, -1.05, 0.95, 0.84, 1.1, 1, 1, GLASS + SHOPS, "ffffff", 1.3)
                else:
                    panel(0, -1.06, 0.95, 0.84, 1.1, dark)
                    printed(0, -1.075, 1.0, 0.76, 1.0, i, 0.1)
                box(0.44, -1.03, 0, 0.09, 0.12, 2.5, silver, "chrome", skip="u")
        lathe(0, 0, 2.05, [(1.1, 0), (1.34, 0.02), (1.38, 0.12), (1.2, 0.2), (0.86, 0.42), (0.45, 0.62), (0.16, 0.95), (0.05, 1.5), (0, 1.56)], "57615f", "chrome", n=16)
        for i in range(8):
            with group(0, 0, 0, i * pi / 4 + pi / 8):
                light((0, -1.9, 1.9), 1.7, 5, (1, 0.6, 0.29))
        block(0, 0, 2.2, 2.2)


def tram_line():
    """Sunken track along the edge of the promenade, with setts between rails.
    Drawn in the frame of the promenade, which already sits on the column."""
    sector(45.62, 48.42, PROMENADE - 0.02, 0, 2 * pi, 144, "7f776c", "setts", 2)
    for r in RAILS:
        kerb(r - 0.05, r + 0.05, PROMENADE - 0.05, 0.055, 0, 2 * pi, 144, silver, "chrome")
        sector(r - 0.13, r - 0.05, PROMENADE - 0.012, 0, 2 * pi, 144, dark, "iron")
    kerb(48.42, 48.86, PROMENADE - 0.2, 0.215, 0, 2 * pi, 144, pale, "ashlar")
    kerb(48.5, 48.62, PROMENADE + 0.004, 0.025, 0, 2 * pi, 144, "d8c27c", "plate")
    kerb(45.2, 45.62, PROMENADE - 0.3, 0.32, 0, 2 * pi, 144, pale, "ashlar")


def concourse():
    with around(0):
        sector(38.1, 45.36, GROUND, 0, 2 * pi, 144, "8d8377", "paving", 3.5)
        walk_ring(38.6, 44.75, GROUND)
        # Gutters with cast grates along both sides of the street.
        for r in (39.1, 44.5):
            kerb(r - 0.14, r + 0.14, GROUND - 0.02, 0.034, 0, 2 * pi, 144, steel, "plate")
        w = 2 * 45.3 * sin(pi / 72)
        for i in range(72):
            a = (i + 0.5) * pi / 36
            stairs_here = min(abs((a - x + pi) % (2 * pi) - pi) for x in AXES) < 0.27
            with group(0, 0, GROUND, a):
                with group(0, 45.3 * cos(pi / 72), 0):
                    arch_bay(i, w, stairs_here)
            if i % 4 == 0 and not stairs_here:
                with group(0, 0, GROUND, a + pi / 72):
                    lantern(0, 41.6, 0, 7, True)
            if i % 12 in (3, 9):  # clear of the Warren lifts
                with group(0, 0, GROUND, a):
                    bench(0, 39.8, 0, pi)
        for k, a in enumerate(AXES):
            with group(0, 0, GROUND, a + pi / 6):
                kiosk(0, 41.8, 0)
            with group(0, 0, GROUND, a - 0.4):
                cylinder(0, 41.2, 0, 0.09, 4.4, iron, n=10)
                horns(0, 41.2, 4.3)
                block(0, 41.2, 0.4, 0.4)
            for s in (-0.42, 0.42):
                with group(0, 0, GROUND, a + s):
                    steam((0, 44.5, 0.05), 0.5)


def fence_arc(r, thick, a0, a1, z, h):
    """Keeps walkers out of a curved wall that is only drawn."""
    n = max(1, ceil(abs(a1 - a0) * r / 0.7))
    for i in range(n):
        step = (a1 - a0) / n
        with group(0, 0, 0, a0 + (i + 0.5) * step):
            block(0, r, abs(step) * r + 0.04, thick, h, z)


def arc_flight(r0, r1, a0, a1, z, top, risers, solid=True, underside=False, lamps_on=False):
    """A stair that follows the curve of the city, climbing from a0 to a1."""
    rise, da = (top - z) / risers, (a1 - a0) / risers
    for j in range(risers):
        lo, hi = a0 + da * j, a0 + da * (j + 1)
        h = z + (j + 1) * rise
        l, k = min(lo, hi), max(lo, hi)
        sector(r0, r1, h, l, k, 1, pale, "ashlar")
        p, c = polar(r0, lo), polar(r1, lo)
        # It faces whoever climbs. Under an open stair it is seen from behind too.
        face = [(*p, h - rise), (*c, h - rise), (*c, h), (*p, h)]
        if da < 0:
            face = [face[1], face[0], face[3], face[2]]
        q(*face, pale, "ashlar")
        if underside:
            p, c = [polar(r, lo + (hi - lo) * 0.1) for r in (r0, r1)]
            low = h - rise - (0.13 if j else 0)
            face = [(*c, low), (*p, low), (*p, h - 0.01), (*c, h - 0.01)]
            if da < 0:
                face = [face[1], face[0], face[3], face[2]]
            q(*face, iron, "iron")
        beam((*p, h - 0.003), (*c, h - 0.003), 0.05, 0.03, silver, "plate")
        for r, inward in ((r0 - 0.08, True), (r1 + 0.08, False)):
            a, b = polar(r, lo), polar(r, hi)
            beam((*a, h - rise - 0.02), (*b, h - 0.02), 0.16, 0.4, stone, "ashlar")
            if solid and h - rise > z:
                drum(r - 0.06 if inward else r + 0.06, z, h - rise - z, l, k, 1, stone, "ashlar", inward)
        if underside:
            sector(r0, r1, h - 0.13, l, k, 1, iron, "iron", flip=True)
    # Nobody steps in through the side of a stair, nor under its low end.
    for j in range(0, risers, 3):
        high = j * rise
        if high > 0.45 and (solid or high < 2):
            r, thick = (r0 - 0.1, 0.12) if solid else ((r0 + r1) / 2, r1 - r0)
            fence_arc(r, thick, a0 + da * j, a0 + da * min(risers, j + 3), z, high)
    for r in (r0 - 0.08, r1 + 0.08):
        n = max(2, risers // 3)
        for j in range(n):
            t, u = j / n, (j + 1) / n
            a, b = polar(r, a0 + (a1 - a0) * t), polar(r, a0 + (a1 - a0) * u)
            balustrade((*a, z + (top - z) * t + 0.17), (*b, z + (top - z) * u + 0.17), 1, solid=False)
        for t, h in ((a0, z), (a1, top)):
            newel(*polar(r, t), h, 1.3, lamps_on and r == r0 - 0.08)
    ends = (a0, a1, z, top) if a1 > a0 else (a1, a0, top, z)
    walk_ring(r0 + 0.24, r1 - 0.24, ends[2], ends[0], ends[1], ends[3])


def imperial_stair():
    """Paired curved flights rising along the arcade to a landing on the axis."""
    r0, r1 = 42.95, 45.0
    half, going, rest = 2.35 / 44, 15 * TREAD / 44, 1.5 / 44
    middle = GROUND + STOREY / 2
    for s in (-1, 1):
        foot = s * (half + 2 * going + rest)
        arc_flight(r0, r1, foot, foot - s * going, GROUND, middle, 15, lamps_on=True)
        a, b = sorted((foot - s * going, foot - s * (going + rest)))
        sector(r0 - 0.16, r1 + 0.3, middle, a, b, 2, "a59f93", "flagstone")
        drum(r0 - 0.16, GROUND, STOREY / 2, a, b, 2, stone, "ashlar")
        fence_arc(r0 - 0.1, 0.12, a, b, GROUND, STOREY / 2)
        balustrade_ring(r0 - 0.08, middle, a, b, False)
        walk_ring(r0 + 0.24, r1 - 0.24, middle, a - 0.008, b + 0.008)
        arc_flight(r0, r1, s * (half + going), s * half, middle, PROMENADE, 15)
        a, b = sorted((s * (half + going), s * half))
        drum(r0 - 0.15, GROUND, STOREY / 2, a, b, 6, stone, "ashlar")
        fence_arc(r0 - 0.1, 0.12, a, b, GROUND, STOREY / 2)
        # The blank triangle under the lower flight closes at its foot.
    a = half + 0.004
    sector(r0 - 0.16, 45.7, PROMENADE, -half, half, 6, "a59f93", "flagstone")
    balustrade_ring(r0 - 0.08, PROMENADE, -a, a)
    walk_ring(r0 + 0.24, 46.4, PROMENADE, -a - 0.006, a + 0.006)
    drum(r0 - 0.16, GROUND, STOREY - 0.01, -a, a, 6, soot, "ashlar")
    with group(0, (r0 - 0.16) * cos(0.03), GROUND):
        box(0, -0.06, 0, 2.6, 0.16, 3.4, stone, "ashlar", skip="bu")
        glazing(0, -0.15, 0.1, 1.9, 2.7, 1, 1, GLASS + OFFICES, "ffffff", 1.1)
        for k in (-0.95, -0.32, 0.32, 0.95):
            box(k, -0.18, 0.1, 0.06, 0.07, 2.7, silver, "chrome")
        sign(0, -0.16, 2.95, 2.3, 0.44, 8, 0.6)
        light((0, -1, 2.9), 6, 7)
        for x in (-1.75, 1.75):
            lantern(x, -0.4, 2.1, 4)
    block(0, 44.0, 4.4, 2.3, STOREY - 0.3, GROUND)


def promenade():
    """First trading floor: flagged walk, tram stop, shopfronts under cover."""
    with around(0):
        tram_line()
        sector(48.86, 52.85, PROMENADE, 0, 2 * pi, 144, "a9a59b", "flagstone", 4)
        sector(52.85, 55.95, PROMENADE, 0, 2 * pi, 144, "8d7a6d", "brick", 3)
        kerb(52.72, 52.98, PROMENADE - 0.03, 0.042, 0, 2 * pi, 144, "7f7a72", "ashlar")
        walk_ring(45.85, 55.1, PROMENADE)
        opening = 2.45 / 45.4
        for a in AXES:
            balustrade_ring(45.4, PROMENADE + 0.02, a + opening, a + pi / 3 - opening, True, 4)
        for i in range(72):
            a = (i + 0.5) * pi / 36
            with group(0, 0, PROMENADE, a):
                # Colonnade carrying the upper gallery.
                near = min(abs((a - x + pi) % (2 * pi) - pi) for x in AXES)
                if near > 0.05:
                    with smooth():
                        lathe(0, 53.12, 0.24, [(0.2, 0), (0.19, 1.7), (0.18, 3.31)], pale, "ashlar", n=16)
                    lathe(0, 53.12, 0, [(0.3, 0), (0.3, 0.16), (0.21, 0.26)], pale, "ashlar", n=16)
                    lathe(0, 53.12, 3.54, [(0.18, 0), (0.24, 0.08), (0.2, 0.16), (0.31, 0.41), (0.31, 0.56)], pale, "ashlar", n=16)
                    for h in (0.27, 3.6):
                        cylinder(0, 53.12, h, 0.235, 0.05, silver, "chrome", n=12)
                    beam((0, 53.12, 4.1), (0, 52.9, 4.62), 0.24, 0.34, stone, "ashlar")
                    block(0, 53.12, 0.5, 0.5)
                # Opal globe between columns.
                with group(0, 0, 0, pi / 72):
                    cylinder(0, 54.2, 3.72, 0.022, 0.92, silver, "chrome", n=6)
                    if local.random() < 0.09:
                        lathe(0, 54.2, 3.36, [(0.02, 0), (0.17, 0.08), (0.2, 0.2), (0.15, 0.34), (0.05, 0.4)], "dfe3a4", "pane", 0.35, n=20)
                        failing((0, 54.2, 3.5), 11, 7, (1, 0.58, 0.27))
                    else:
                        lathe(0, 54.2, 3.36, [(0.02, 0), (0.17, 0.08), (0.2, 0.2), (0.15, 0.34), (0.05, 0.4)], "dfe3a4", "pane", 8, n=20)
                        light((0, 54.2, 3.24), 7, 7.5, (0.82, 0.82, 0.36), 0.25)
                stop = abs((a % (pi / 3)) - pi / 6) < 0.2
                if i % 3 == 1 and near > 0.12 and not stop:
                    lantern(0, 49.35, 0, 6, True)
                if i % 6 == 4 and near > 0.12 and not stop:
                    bench(0, 51.3, 0)
                    planter(-1.6, 51.4, 0)
                    planter(1.6, 51.4, 0)
        for k, a in enumerate(AXES):
            # Timbered crossing over the rails, with signal posts.
            with group(0, 0, PROMENADE, a):
                box(0, 47, -0.03, 4.5, 2.7, 0.052, oak, "timber", skip="u")
                for s in (-1, 1):
                    cylinder(s * 2.9, 48.95, 0, 0.055, 2.5, iron, n=8)
                    box(s * 2.9, 48.95, 2.5, 0.3, 0.24, 0.62, dark)
                    for h, col, e in ((2.58, "3bff9d", 0.1), (2.86, "ff3a1c", 6)):
                        tube((s * 2.9, 48.82, h + 0.1), (s * 2.9, 48.8, h + 0.1), 0.08, col, "pane", e, n=10)
                    block(s * 2.9, 48.95, 0.3, 0.3)
            # The tram halts midway between two crossings, so a standing train
            # never blocks the stairs.
            for s in (-1, 1):
                with group(0, 0, PROMENADE, a + pi / 6 + s * 0.13):
                    shelter()


def shelter():
    with group(0, 50.05, 0):
        for x in (-1.9, 1.9):
            cylinder(x, 0.35, 0, 0.07, 2.65, silver, "chrome", n=10)
        n = 8
        with smooth():
            for i in range(n):

                def at(t):
                    return -1.15 + 1.7 * t, 2.6 + 0.3 * sin(pi * t)

                (y0, z0), (y1, z1) = at(i / n), at((i + 1) / n)
                q((-2.3, y0, z0), (2.3, y0, z0), (2.3, y1, z1), (-2.3, y1, z1), silver, "chrome")
        box(0, -0.3, 2.5, 4.5, 1.6, 0.06, iron)
        box(0, -1.16, 2.5, 4.62, 0.06, 0.16, brass, "chrome")
        box(0, -0.35, 2.45, 3.6, 0.14, 0.05, "ffe0a8", "pane", 5)
        light((0, -0.4, 2.3), 7, 7, (1, 0.62, 0.32), 0.8)
        sign(0, -1.21, 2.72, 2.6, 0.5, 3, 0.8)
        box(0, 0.42, 0.5, 3.6, 0.05, 1.8, "39443f", skip="u")
        printed(-1.1, 0.39, 0.75, 0.95, 1.3, 2, 0.12)
        printed(0, 0.39, 0.75, 0.95, 1.3, 5, 0.12)
        printed(1.1, 0.39, 0.75, 0.95, 1.3, 7, 0.12)
        block(0, 0.42, 3.9, 0.25)
    with group(0, 50.1, 0):
        for k in range(3):
            box(0, -0.02 + k * 0.13, 0.45, 2.8, 0.1, 0.05, oak, "timber")
        for x in (-1.1, 1.1):
            box(x, 0.12, 0, 0.07, 0.4, 0.45, silver, "chrome")


def upper_gallery():
    """Second floor. A continuous balcony past the doors of the towers."""
    with around(0):
        z = GALLERY
        sector(52.62, 55.95, z, 0, 2 * pi, 144, "a59f93", "flagstone", 4)
        sector(52.62, 55.95, z - 0.42, 0, 2 * pi, 72, "6a6257", "relief", 2, flip=True)
        kerb(52.5, 52.66, z - 0.46, 0.5, 0, 2 * pi, 144, stone, "ashlar")
        kerb(52.42, 52.5, z - 0.2, 0.08, 0, 2 * pi, 144, silver, "chrome")
        walk_ring(53.0, 55.15, z)
        balustrade_ring(52.62, z + 0.03, 0, 2 * pi, True)
        for i in range(36):
            a = (i + 0.5) * pi / 18
            with group(0, 0, z, a):
                near = min(abs((a - x + pi) % (2 * pi) - pi) for x in AXES)
                newel(0, 52.62, 0.02, lamp=True)
                if i % 3 == 0 and near > 0.1:
                    banner(0, 52.44, -0.55, 1.5, 3.4, i // 3 % 4)


def grand_stair():
    """Promenade to the residential terraces, straight up the axis."""
    w = 6.1
    with group(0, 55.6, PROMENADE):
        walk(-w / 2 + 0.3, -1.2, w / 2 - 0.3, 0.1, 0)
        flight(0, 0, 0, w, 15, lamps_on=True, solid=False)
        flight(0, 6, 2.55, w, 15, lamps_on=True, solid=False, tuck=0.17)
        slab(0, 5.25, 2.55, w + 0.5, 1.5, 0.3)
        walk(-w / 2 + 0.3, 4.3, w / 2 - 0.3, 6.2, 2.55)
        for s in (-1, 1):
            # Galleries on both sides overlook the stair and stay level.
            X = s * (w / 2 + 1.42)
            slab(X, 5.3, STOREY, 2.3, 10.75, 0.4)
            walk(X - 0.85, -0.9, X + 0.85, 11.4, STOREY)
            inner = X - s * 1.12
            balustrade((inner, 0.1, STOREY), (inner, 10.4, STOREY))
            box(X, 5.2, 0, 2.2, 10.4, STOREY - 0.4, "6d4738", "brick", skip="tu")
            for k in range(4):
                with group(X - s * 1.1, 1.2 + k * 2.6, 0, -s * pi / 2 if s > 0 else pi / 2):
                    if k:
                        glazing(0, -0.02, 2.2 + k * 0.4, 1.3, 1.5, 1, 1, ARCH + WALL["brick"] + FLATS, "8a5a48")
            for k in (2.4, 8):
                box(X - s * 1.12, k, 3.9, 0.12, 0.3, 0.5, amber, "pane", 5)
                light((X - s * 1.7, k, 4.0), 5.5, 8, size=0.3)


def pylon():
    """Lift and stair tower on the axis. Switchback flights wrap a chromed
    shaft and open on to every level that a bridge reaches."""
    with group(0, 56.4, PROMENADE):
        walk(-2.85, -2, 2.85, 1.75, 0)
        address("Stair and lift tower", "The Promenade", 0, -0.4)
        address("Stair and lift tower", "The Skyway", 0, 0.4, STOREY * 2)
        lift_cage(0, 4.35, 0, STOREY * 3 + 3.6, 2.0)
        for f in range(3):
            z = f * STOREY
            # Out along the left, back along the right.
            flight(-2.15, 1.7, z, 1.55, 15, guards="lr", solid=False)
            slab(0, 7.25, z + 2.55, 6.3, 2.1, 0.34, "plate", steel)
            slab(0, 6.08, z + 2.55, 2.74, 0.24, 0.34, "plate", steel)
            walk(-2.8, 5.95, 2.8, 8.0, z + 2.55)
            balustrade((-3.05, 8.2, z + 2.57), (3.05, 8.2, z + 2.57))
            for s in (-1, 1):
                balustrade((s * 3.05, 6.2, z + 2.57), (s * 3.05, 8.2, z + 2.57), 1)
            with group(2.15, 6.2, z + 2.55, pi):
                flight(0, 0, 0, 1.55, 15, guards="lr", solid=False)
            level = z + STOREY
            slab(0, 0.375, level, 6.3, 2.65, 0.34, "flagstone")
            walk(-2.85, -1.6, 2.85, 1.9, level)
            for s in (-1, 1):
                if f:
                    balustrade((s * 3.05, -0.9, level), (s * 3.05, 1.7, level), 1)
                else:
                    # Level with the galleries, so there is a way through.
                    balustrade((s * 3.05, 1.24, level), (s * 3.05, 1.7, level), 1)
                    slab(s * 3.275, 0.6, level, 0.25, 1.2, 0.34, "flagstone")
            for s in (-1, 1):
                box(s * 0.9, 1.7, level + 3.1, 0.24, 0.2, 0.3, amber, "pane", 6)
                light((s * 0.9, 1.4, level + 3.1), 7, 7)
        # The gallery level also runs straight through to the terraces.
        for s in (-1, 1):
            X = s * 4.35
            slab(X, 4.75, STOREY, 1.9, 11.4, 0.36)
            walk(X - 0.62, -1.4, X + 0.62, 10.9, STOREY)
            balustrade((X + s * 0.86, -0.4, STOREY), (X + s * 0.86, 10.2, STOREY))
            balustrade((X - s * 0.86, 1.9, STOREY), (X - s * 0.86, 10.2, STOREY))
            for yy in (0.4, 5, 9.6):
                box(X, yy, 0, 0.5, 0.5, STOREY - 0.36, soot, "ashlar", skip="tu")
            l, r = sorted((s * 2.2, X + s * 0.4))
            walk(l, 0, r, 1.2, STOREY)
        H = STOREY * 3 + 4.1
        for s in (-1, 1):
            for yy in (-0.9, 8.4):
                box(s * 3.22, yy, 0, 0.42, 0.42, H, "5c3a2e", "brick", skip="u")
                box(s * 3.22, yy, 0, 0.62, 0.62, 1.1, soot, "ashlar", skip="u")
                for h in (STOREY, 2 * STOREY, 3 * STOREY):
                    box(s * 3.22, yy, h - 0.5, 0.52, 0.52, 0.24, silver, "chrome")
        box(0, 3.75, H, 7.6, 10.4, 0.4, stone, "ashlar")
        box(0, 3.75, H + 0.4, 6.4, 9, 0.5, soot, "ashlar", skip="u")
        box(0, 3.75, H + 0.9, 4.8, 7, 0.6, stone, "ashlar", skip="u")
        for k in range(6):
            with group(0, 3.75, H + 1.5, k * pi / 3):
                box(0, -1.5, 0, 0.3, 0.5, 2.6 - k % 2 * 0.7, silver, "chrome", skip="u")
        lathe(0, 3.75, H + 1.5, [(1.2, 0), (1.2, 1.4), (0.9, 1.8), (0.4, 2.2), (0.14, 3.4), (0.05, 5.6), (0, 5.8)], silver, "chrome", n=16)
        cylinder(0, 3.75, H + 1.8, 1.24, 0.7, "ff6a30", "pane", 3, n=16)
        light((0, 1.9, H + 2.4), 14, 9, (1, 0.35, 0.14), 0.5)
        light((0, 5.6, H + 2.4), 14, 9, (1, 0.35, 0.14), 0.5)
        beacons.append([*world((0, 3.75, H + 7.2)), 0])
        for s in (-1, 1):
            banner(s * 2.05, -1.1, H - 0.2, 1.5, 4.6, 1 + (s > 0) * 2)
        box(0, 0.35, H + 0.4, 3.6, 1.6, 3.3, "5c3a2e", "brick", skip="u")
        box(0, 0.35, H + 3.7, 4.0, 2.0, 0.22, stone, "ashlar")
        for k in (-1, 1):
            box(k * 1.7, -0.5, H + 0.4, 0.34, 0.3, 3.6, silver, "chrome", skip="u")
        dial(0, -0.47, H + 2.05, 1.32)


def sky_bridge(r0, r1, z, w=2.6, taken=(), piers=True):
    """A level bridge on riveted lattice girders, with lamps on every bay.
    `taken` lists (side, from, to) where a house stands in place of the rail."""
    L = r1 - r0
    y = (r0 + r1) / 2
    n = max(2, round(L / 3.2))
    # The ring streets carry their own paving across.
    for a, b in ((r0, min(r1, 32.4)), (41.8, r1)):
        if b > a:
            slab(0, (a + b) / 2, z, w, b - a, 0.3, "setts", "8b867d", under=True)
    taken = list(taken) + [(s, 32.4, 41.8) for s in (-1, 1)]
    walk(-w / 2 + 0.32, r0 - 1.2, w / 2 - 0.32, r1 + 1.2, z)
    for s in (-1, 1):
        X = s * (w / 2 + 0.02)
        at = r0
        for _, a, b in sorted(t for t in taken if t[0] == s) + [(s, r1, r1)]:
            if a - at > 0.15:
                balustrade((X, at, z), (X, min(a, r1), z), solid=False)
            at = b
        beam((X, r0, z - 0.42), (X, r1, z - 0.42), 0.16, 0.16, steel)
        beam((X, r0, z - 1.5), (X, r1, z - 1.5), 0.2, 0.2, steel)
        for i in range(n):
            a, b = r0 + i * L / n, r0 + (i + 1) * L / n
            beam((X, a, z - 1.45), (X, (a + b) / 2, z - 0.45), 0.1, 0.12, iron)
            beam((X, (a + b) / 2, z - 0.45), (X, b, z - 1.45), 0.1, 0.12, iron)
            box(X, a, z - 1.5, 0.13, 0.13, 1.1, steel)
            if i % 2 == s * 0.5 + 0.5 and 0 < i < n and not any(t[0] == s and t[1] < a < t[2] for t in taken):
                newel(X, a, z, lamp=True)
    for i in range(n + 1):
        box(0, r0 + i * L / n, z - 1.5, w, 0.12, 0.12, iron)
    # Compound arches spring from piers in the canal and the tenement ring.
    # The outer pair stands on the roof of the gateway, clear of its passage.
    for r, foot in ((18.5, -5.6), (33.9, GROUND + 7.4)):
        if piers and r0 + 4 < r < r1 - 4:
            for s in (-1, 1):
                box(s * 0.8, r, foot, 0.52, 0.9, z - 1.4 - foot, "554b44", "ashlar", skip="tu")
                box(s * 0.8, r, max(foot, -1.94), 0.9, 1.3, 0.34, stone, "ashlar", skip="u")
                for h in (z * 0.55, z * 0.72):
                    box(s * 0.8, r, h, 0.66, 1.04, 0.22, steel)
                for d in (-1, 1):
                    for k in range(5):
                        t, u = k / 5, (k + 1) / 5
                        ends = [
                            (s * 0.8, r + d * 5.2 * e, z - 1.55 - 3.0 * (1 - e) ** 2.2)
                            for e in (t, u)
                        ]
                        beam(*ends, 0.2, 0.24, steel)
            box(0, r, z * 0.6, 1.3, 0.36, 0.4, iron)


def crown_landing():
    """T-shaped landing that carries a high bridge to the towers either side."""
    z = CROWN
    span = 0.262
    sector(50.2, 53, z, -span - 0.03, span + 0.03, 14, "8b8a84", "plate", 1)
    sector(50.2, 53, z - 0.34, -span - 0.03, span + 0.03, 14, iron, "iron", 2, flip=True)
    kerb(50.1, 50.24, z - 0.6, 0.62, -span - 0.03, span + 0.03, 14, steel, "iron")
    kerb(52.96, 53.1, z - 0.6, 0.62, -span - 0.03, span + 0.03, 14, steel, "iron")
    walk_ring(50.55, 52.65, z, -span, span)
    gap = 1.36 / 50.2
    balustrade_ring(50.2, z, gap, span + 0.03)
    balustrade_ring(50.2, z, -span - 0.03, -gap)
    door = 1.35 / 53
    balustrade_ring(53.02, z, -span + door, span - door)
    for s in (-1, 1):
        with group(0, 0, 0, s * (span + 0.03)):
            balustrade((0, 50.2, z), (0, 53, z), 1)
        with group(0, 0, 0, s * span):
            slab(0, 54.7, z, 2.5, 3.6, 0.3, "plate", "8b8a84")
            walk(-0.95, 52, 0.95, 54.85, z)  # up to the door
            for t in (-1, 1):
                balustrade((t * 1.25, 53.0, z), (t * 1.25, 56.1, z), 2)
            newel(1.25, 53, z, lamp=True)
            newel(-1.25, 53, z, lamp=True)
            for t in (-1, 1):
                beam((t * 1, 53, z - 0.4), (t * 1, 56.6, z - 3.2), 0.24, 0.3, steel)
    for a in (-0.13, 0.13):
        with group(0, 0, 0, a):
            # Twin columns down to the promenade, clear of the tram.
            cylinder(0, 52.0, PROMENADE, 0.24, z - PROMENADE - 0.4, "5a5650", n=14)
            for h in (0, 5.2, 10, 14.3):
                cylinder(0, 52.0, PROMENADE + h, 0.33, 0.3, silver, "chrome", n=14)
            for s in (-1, 1):
                beam((0, 52, z - 2.4), (s * 2.6, 52, z - 0.5), 0.2, 0.24, steel)
            block(0, 52, 0.6, 0.6, 3, PROMENADE)


def quay_links():
    """The old market decks now meet the city around them."""
    # Wash Row runs on north and south; both ends step down to the quay.
    for y0, sgn in ((21, 1), (-10, -1)):
        reach = CENTER[1] + sgn * sqrt(27.9**2 - 7.8**2)
        with group(15.65, y0, 0, 0 if sgn > 0 else pi):
            L = abs(reach - y0)
            flat_part = L - 3.6
            slab(0, flat_part / 2, 0, 3.3, flat_part, 0.4, "paving", "8d8377")
            walk(-1.3, -1.2, 1.3, flat_part + 0.05, 0)
            for s in (-1, 1):
                balustrade((s * 1.6, 0.1, 0), (s * 1.6, flat_part, 0), solid=False)
                newel(s * 1.6, flat_part * 0.5, 0, lamp=True)
            for k in range(1, int(flat_part / 6) + 1):
                for s in (-1, 1):
                    cylinder(s * 1.2, k * 6 - 2, -6, 0.26, 5.6, iron, n=12)
                    cylinder(s * 1.2, k * 6 - 2, -0.72, 0.36, 0.3, steel, n=12)
            with group(0, L, GROUND, pi):
                flight(0, 0, 0, 2.9, 12, 0.3, -GROUND / 12, solid=False, lamps_on=True)
            walk(-1.2, L - 0.2, 1.2, L + 2, GROUND)
    # Lower Court opens west across a short bridge.
    x0 = CENTER[0] - sqrt(27.9**2 - 4.7**2)
    slab((x0 - 16) / 2, 16.3, GROUND, abs(x0 + 16) + 0.6, 2.7, 0.36, "paving", "8d8377")
    walk(x0 - 1.6, 15.3, -14.6, 17.3, GROUND)
    for s in (-1, 1):
        balustrade((x0, 16.3 + s * 1.3, GROUND), (-16, 16.3 + s * 1.3, GROUND), solid=False)


def dial(x, y, z, r):
    """A working clock. The face is drawn live and keeps the real time."""
    tube((x, y + 0.16, z), (x, y - 0.03, z), r * 1.1, silver, "chrome", n=36, cap=False)
    with smooth():
        n = 36
        for i in range(n):
            a, b = 2 * pi * i / n, 2 * pi * (i + 1) / n
            p = [(x + k * r * cos(t), h, z + k * r * sin(t)) for t, k, h in ((a, 1.1, y - 0.03), (b, 1.1, y - 0.03), (b, 0.99, y - 0.1), (a, 0.99, y - 0.1))]
            q(*p, silver, "chrome")
            p = [(x + k * r * cos(t), h, z + k * r * sin(t)) for t, k, h in ((a, 0.99, y - 0.1), (b, 0.99, y - 0.1), (b, 0.97, y), (a, 0.97, y))]
            q(*p, brass, "chrome")
    c, d = world((x, y - 0.012, z)), sub(world((0, -1, 0)), world((0, 0, 0)))
    clocks.append([*c, d[0], d[1], r * 0.98])
    light((x, y - 0.75, z), 5 * r, 5 + 3 * r, (1, 0.74, 0.42), r)


STOPS = ["Kettle Gate", "Assize", "Wash Row", "Ledger Cross", "Bell Square", "Glasshouse"]


def tramway():
    """Six stops, a hanging clock at each, and the train itself."""
    for k, a in enumerate(AXES):
        mid = a + pi / 6
        with group(*CENTER, 0, mid):
            stops.append([STOPS[k], round(mid, 4), *(round(v, 2) for v in world((0, 49.3, PROMENADE)))])
            address(STOPS[k] + " tram stop", "The Promenade", 0, 49.5, PROMENADE)
            with group(0, 49.75, PROMENADE):
                cylinder(0, 0, 0, 0.1, 4.0, iron, n=12)
                for h in (0, 1.1, 3.0):
                    cylinder(0, 0, h, 0.15, 0.1, silver, "chrome", n=12)
                block(0, 0, 0.3, 0.3)
                for s in (0, pi):
                    with group(0, 0, 0, s + pi / 2):
                        dial(0, -0.14, 3.55, 0.42)
                        sign(0, -0.12, 2.35, 1.9, 0.4, 3, 0.7)
            # Tactile strip and door markers where the cars pull up.
            for j in range(6):
                with group(0, 0, PROMENADE, (j - 2.5) * 0.1075):
                    box(0, 49.05, 0.0, 1.5, 0.3, 0.022, "e0b94e", "plate", skip="u")
    # The train stands at the first stop in the baked scene.
    start = len(faces)
    for j in range(6):
        with around(pi / 6 + (j - 2.5) * 0.1075):
            with group(0, TRACK, PROMENADE + 0.04):
                car(j)
    mark_section(start, 3)


def car(j):
    """Streamlined car with open windows, seats and a lit ceiling. Its floor
    is level with the platform, and the doors open on both sides."""
    L, W, H = 4.75, 2.2, 2.62
    glow = "ffcf94"
    box(0, 0, 0.02, L, W - 0.1, 0.2, dark)
    for s in (-1, 1):
        for x in (-1.55, 1.55):
            tube((x, s * 0.79, 0.24), (x, s * 0.66, 0.24), 0.27, silver, "chrome", n=14)
    q((-L / 2, -W / 2, 0.23), (L / 2, -W / 2, 0.23), (L / 2, W / 2, 0.23), (-L / 2, W / 2, 0.23), "4a3327", "timber", 0.12)
    for s in (0, pi):
        with group(0, 0, 0, s):
            y = -W / 2
            for x0, x1 in ((-L / 2, -0.62), (0.62, L / 2)):
                x, w = (x0 + x1) / 2, x1 - x0
                box(x, y, 0.12, w, 0.08, 0.92, "8c241b", "iron")
                panel_in(x, y + 0.045, 0.24, w, 0.8, "9a6a44", 0.22)
                box(x, y - 0.045, 0.3, w, 0.03, 0.06, silver, "chrome", skip="b")
                box(x, y - 0.045, 0.94, w, 0.03, 0.08, silver, "chrome", skip="b")
                for k in range(3):
                    box(x0 + 0.05 + k * (w - 0.1) / 2, y, 1.04, 0.09, 0.09, 1.02, "8c241b", "iron", skip="tu")
                # Longitudinal bench.
                box(x, y + 0.36, 0.23, w - 0.1, 0.46, 0.38, "33201a", "timber", skip="u")
                box(x, y + 0.36, 0.61, w - 0.1, 0.5, 0.08, "6b2219", "canvas")
                box(x, y + 0.13, 0.7, w - 0.1, 0.08, 0.36, "6b2219", "canvas")
            for x in (-0.66, 0.66):
                box(x, y - 0.01, 0.2, 0.08, 0.13, 1.92, silver, "chrome")
            box(0, y, 2.06, L, 0.1, 0.34, "8c241b", "iron")
            box(0, y - 0.055, 2.36, L, 0.03, 0.05, silver, "chrome", skip="b")
            panel_in(0, y + 0.055, 2.06, L, 0.3, "caa273", 0.4)
            sign(-1.45, y - 0.05, 2.1, 1.3, 0.24, 3, 0.8)
    n = 8
    with smooth():
        for k in range(n):

            def arc(t):
                return -W / 2 + W * t, 2.4 + 0.27 * sin(pi * t)

            (y0, z0), (y1, z1) = arc(k / n), arc((k + 1) / n)
            q((-L / 2, y0, z0), (L / 2, y0, z0), (L / 2, y1, z1), (-L / 2, y1, z1), "5d5c58", "chrome")
    q((-L / 2, W / 2, 2.38), (L / 2, W / 2, 2.38), (L / 2, -W / 2, 2.38), (-L / 2, -W / 2, 2.38), "a4a08b", "iron", 0.25)
    for x in (-2.17, -0.75, 0.75, 2.17):
        box(x, 0, 2.335, 0.055, W - 0.08, 0.054, steel, "chrome", skip="t")
    for y in (-0.86, 0.86):
        box(0, y, 2.3, L, 0.12, 0.085, "504e45", skip="t")
    for x in (-1.5, 1.5):
        box(x, 0, 2.63, 0.78, 0.51, 0.105, steel, skip="u")
        for i in range(-3, 4):
            box(x + i * 0.091, 0, 2.734, 0.046, 0.42, 0.027, dark, skip="u")
    for x in (-1.5, 0, 1.5):
        box(x, 0, 2.325, 1.0, 0.32, 0.06, brass, "chrome", skip="t")
        box(x, 0, 2.28, 0.9, 0.24, 0.08, glow, "pane", 5)
        for y in (-0.5, 0.5):
            box(x, y, 1.85, 0.03, 0.03, 0.52, silver, "chrome", skip="tu")
    for y in (-0.5, 0.5):
        box(0, y, 1.84, L - 0.3, 0.035, 0.035, silver, "chrome")
    for x in (-0.7, 0.7):
        cylinder(x, 0, 0.23, 0.022, 2.1, silver, "chrome", n=8)
    end = -1 if j == 0 else 1 if j == 5 else 0
    for s in (-1, 1):
        with group(s * L / 2, 0, 0, s * pi / 2):
            if s == end:
                # Rounded nose with a split windscreen and headlamp.
                m = 8
                with smooth():
                    for k in range(m):
                        a, b = -pi / 2 + pi * k / m, -pi / 2 + pi * (k + 1) / m
                        f = [(W / 2 * sin(t), -0.42 * cos(t)) for t in (a, b)]
                        q((*f[0], 0.12), (*f[1], 0.12), (*f[1], 1.05), (*f[0], 1.05), "8c241b", "iron")
                        q((*f[0], 2.0), (*f[1], 2.0), (*f[1], 2.42), (*f[0], 2.42), "8c241b", "iron")
                        q((*f[0], 0.86), (*f[1], 0.86), (*f[1], 0.96), (*f[0], 0.96), silver, "chrome")
                        q((*f[0], 2.42), (*f[1], 2.42), (f[1][0] * 0.4, 0, 2.62), (f[0][0] * 0.4, 0, 2.62), "5d5c58", "chrome")
                for k in range(0, m + 1, 2):
                    a = -pi / 2 + pi * k / m
                    box(W / 2 * sin(a), -0.42 * cos(a), 1.03, 0.07, 0.07, 1.0, silver, "chrome", skip="tu")
                tube((0, -0.4, 0.64), (0, -0.53, 0.64), 0.19, silver, "chrome", n=16)
                tube((0, -0.53, 0.64), (0, -0.545, 0.64), 0.155, "fff0cf" if end > 0 else "ff3a20", "pane", 14 if end > 0 else 6, n=16)
            else:
                for x in (-0.78, 0.78):
                    box(x, -0.02, 0.2, 0.62, 0.1, 2.2, "70201a", "iron")
                box(0, -0.16, 0.2, 1.0, 0.3, 0.06, dark)
                for x in (-0.5, 0.5):
                    box(x, -0.17, 0.2, 0.05, 0.36, 2.15, "221d1b", "canvas")


def panel_in(x, y, z, w, h, col, emit):
    """Lining on the inside of a car wall."""
    q((x + w / 2, y, z), (x - w / 2, y, z), (x - w / 2, y, z + h), (x + w / 2, y, z + h), col, "timber", emit)


def galleria():
    tramway()
    concourse()
    promenade()
    upper_gallery()
    for k, a in enumerate(AXES):
        with around(a):
            imperial_stair()
            if k % 2 == 0:
                grand_stair()
                start = len(faces)
                crown_landing()
                mark_section(start, 2)
            else:
                start = len(faces)
                pylon()
                mark_section(start, 1)
    quay_links()
