"""The Terraces: the better addresses, on the level above the galleries."""

from arcade import *

R0, R1 = 66.0, 76.9


def leaves(x, y, z, rx, rz, n, paint=None):
    """A clump of leaf cards. Shading normals point out of the clump."""
    for _ in range(n):
        a, u = local.uniform(0, 2 * pi), local.uniform(-0.8, 1)
        k = sqrt(max(0, 1 - u * u)) * local.uniform(0.55, 1)
        c = (x + rx * k * cos(a), y + rx * k * sin(a), z + rz * u * local.uniform(0.6, 1))
        s = max(rx, rz) * local.uniform(0.42, 0.66)
        t = local.uniform(0, 2 * pi)
        tilt = local.uniform(0.2, 1.1)
        e = (cos(t), sin(t), 0)
        f = (-sin(t) * cos(tilt), cos(t) * cos(tilt), sin(tilt))
        p = [add(c, add(mul(e, i * s), mul(f, j * s))) for i, j in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        q(*p, paint or local.choice(["55683a", "44562f", "64713f", "3d4d2e"]), "foliage", 0, (0, 0, 1, 1))


def tree(x, y, z, s=1.0, paint=None):
    """Branching trunk under layered crowns."""
    with group(x, y, z, local.uniform(0, 6)):
        lathe(0, 0, 0, [(0.34 * s, 0), (0.2 * s, 0.3 * s), (0.16 * s, 1.5 * s), (0.13 * s, 2.3 * s)], "4a3a2e", "timber", n=10)
        for k in range(6):
            a = k * 1.05 + local.uniform(-0.2, 0.2)
            r, h = local.uniform(0.9, 1.5) * s, local.uniform(3.0, 4.2) * s
            mid = (r * 0.45 * cos(a), r * 0.45 * sin(a), 2.75 * s)
            tip = (r * cos(a), r * sin(a), h)
            tube((0, 0, 2.0 * s), mid, 0.085 * s, "4a3a2e", "timber", n=6, end=0.06 * s, cap=False)
            tube(mid, tip, 0.06 * s, "4a3a2e", "timber", n=6, end=0.025 * s, cap=False)
            leaves(*tip, 0.95 * s, 0.7 * s, 17, paint)
        leaves(0, 0, 4.1 * s, 1.25 * s, 0.9 * s, 26, paint)


def hedge(x, y, z, w, d, h=0.8):
    box(x, y, z, w - 0.1, d - 0.08, h - 0.08, "1f2a18", "render", skip="u")
    for k in range(max(1, int(w / 0.45))):
        px = x - w / 2 + (k + 0.5) * w / max(1, int(w / 0.45))
        for yy, zz in ((-d / 2, h * 0.55), (0, h), (d / 2, h * 0.55)):
            leaves(px, y + yy, z + zz, 0.27, 0.24, 3)


def pond(x, y, z, r):
    """Raised pool with a stone rim and a bronze jet."""
    lathe(x, y, z, [(r + 0.4, 0), (r + 0.4, 0.34), (r + 0.46, 0.38), (r + 0.46, 0.48), (r + 0.02, 0.5), (r, 0.46), (r, 0.05)], pale, "ashlar", n=32)
    cylinder(x, y, z + 0.03, r, 0.02, "1b3a3a", "flagstone", n=32)
    lathe(x, y, z, [(0.34, 0.05), (0.3, 0.55), (0.12, 0.68), (0.1, 1.05), (0.46, 1.2), (0.5, 1.26), (0.1, 1.22), (0.06, 1.62), (0, 1.66)], "7d8a72", "chrome", n=16)
    pools.append([*world((x, y, z + 0.36)), r])
    for k in range(4):
        a = k * pi / 2 + 0.4
        px, py = x + (r - 0.3) * cos(a), y + (r - 0.3) * sin(a)
        cylinder(px, py, z + 0.1, 0.1, 0.05, "a8fff0", "pane", 5, n=8)
        light((px, py, z + 0.75), 3.4, 5, (0.1, 0.86, 0.8), 0.2)
    block(x, y, 2 * r + 0.8, 2 * r + 0.8)


def gazebo(x, y, z):
    with group(x, y, z):
        cylinder(0, 0, 0, 2.5, 0.17, pale, "ashlar", n=32)
        cylinder(0, 0, 0.17, 2.2, 0.17, "a59f93", "flagstone", n=32)
        for k in range(8):
            with group(0, 0, 0.34, k * pi / 4):
                lathe(0, -1.95, 0, [(0.15, 0), (0.15, 0.2), (0.09, 0.3), (0.08, 2.4), (0.15, 2.55), (0.15, 2.7)], silver, "chrome", n=10)
                box(0, -1.95, 2.62, 0.2, 0.2, 0.16, brass, "chrome")
        cylinder(0, 0, 3.02, 2.3, 0.2, pale, "ashlar", n=32)
        lathe(0, 0, 3.22, [(2.4, 0), (2.42, 0.08), (2.0, 0.5), (1.2, 1.0), (0.42, 1.22), (0.42, 1.7), (0.5, 1.75), (0.1, 2.2), (0.03, 3), (0, 3.02)], "4f7568", "chrome", n=32)
        lathe(0, 0, 2.4, [(0.02, 0), (0.22, 0.1), (0.26, 0.26), (0.18, 0.44), (0.05, 0.5)], "e4e6b0", "pane", 7, n=20)
        light((0, 0, 2.3), 10, 8, (0.82, 0.86, 0.42), 0.3)
        for k in range(4):
            with group(0, 0, 0.34, k * pi / 2 + pi / 4):
                for j in range(3):
                    box(0, -1.45 + j * 0.13, 0.42, 1.1, 0.1, 0.05, oak, "timber")


def villa(w, i):
    """Moderne terraced house with a bowed bay, porch and roof deck."""
    d = 4.6
    tone, wall_kind = [("b9ad95", "render"), ("a29680", "ashlar"), ("93604c", "brick"), ("8e9a8f", "render"), ("c0ad8a", "render")][i % 5]
    floors = [2, 3, 2, 2, 3][i % 5]
    H = 3.0
    code = [PAIR, TRIPLE, SASH, CASEMENT, TRIPLE][i % 5] + WALL[wall_kind] + FLATS
    with group(0, d / 2, 0):
        for angle, span, deep in ((0, w, d), (pi / 2, d, w), (-pi / 2, d, w)):
            with group(0, 0, 0, angle):
                glazing(0, -deep / 2, 0.4, span, floors * H, max(1, round(span / 2.6)), floors, code, tone)
        box(0, 0, 0, w + 0.1, d, 0.4, soot, "ashlar", skip="tub")
        top = floors * H + 0.4
        q((-w / 2, -d / 2, top), (w / 2, -d / 2, top), (w / 2, d / 2, top), (-w / 2, d / 2, top), "5d5850", "render")
        for f in range(1, floors + 1):
            box(0, -d / 2 - 0.05, f * H + 0.2, w + 0.14, 0.18, 0.1, pale, "ashlar", skip="b")
            box(0, -d / 2 - 0.05, f * H + 0.42, w + 0.14, 0.14, 0.06, silver, "chrome", skip="b")
        for s in (-1, 1):
            box(s * w / 2, -d / 2, 0, 0.32, 0.36, top + 0.5, pale, "ashlar", skip="u")
        with group(-w * 0.24, -d / 2 - 0.02, 0.4):
            deco_entry()
        # Bowed bay with curved glass and its own balcony on top.
        bx, r = w * 0.2, 1.15
        with smooth():
            for k in range(8):
                a, b = pi + pi * k / 8, pi + pi * (k + 1) / 8
                p, s = (bx + r * cos(a), -d / 2 + r * sin(a) * 0.8), (bx + r * cos(b), -d / 2 + r * sin(b) * 0.8)
                q((*p, 0), (*s, 0), (*s, 1.1), (*p, 1.1), tone, "ashlar")
                q((*p, 1.1), (*s, 1.1), (*s, 2.9), (*p, 2.9), "ffffff", "windows", 1.3, (UV.randrange(-90, 60), 3, 0.34, 1), GLASS + FLATS)
        for k in range(9):
            a = pi + pi * k / 8
            box(bx + r * cos(a), -d / 2 + r * sin(a) * 0.8, 1.05, 0.06, 0.06, 1.9, silver, "chrome")
        cylinder(bx, -d / 2, 2.9, r + 0.12, 0.2, pale, "ashlar", n=24)
        cylinder(bx, -d / 2, 1.0, r + 0.08, 0.1, pale, "ashlar", n=24)
        for k in range(8):
            a, b = pi + pi * k / 8, pi + pi * (k + 1) / 8
            balustrade(*[(bx + 1.1 * cos(t), -d / 2 + 0.95 * sin(t), 3.1) for t in (a, b)], 1, solid=False)
        light((bx, -d / 2 - 1.6, 2.1), 4.4, 6, (1, 0.6, 0.29), 0.6)
        # Roof deck.
        balustrade((-w / 2 + 0.2, -d / 2 + 0.2, top), (w / 2 - 0.2, -d / 2 + 0.2, top))
        if i % 2:
            tree(w * 0.3, -0.3, top, 0.42)
            for j in range(2):
                box(-0.8 + j * 0.9, -0.6, top, 0.7, 0.7, 0.42, oak, "timber", skip="u")
        else:
            box(w * 0.2, 0.6, top, 2, 2, 2.1, tone, wall_kind if wall_kind != "render" else "render", skip="u")
            box(w * 0.2, 0.6, top + 2.1, 2.3, 2.3, 0.14, pale, "ashlar")
            glazing(w * 0.2, -0.42, top + 0.3, 1.5, 1.5, 1, 1, GLASS + FLATS, "ffffff", 1)
        light((0, -d / 2 + 0.8, top + 1.8), 3, 6)
        block(0, 0, w, d, 6)
    return top


def deco_entry():
    from towers import deco_door

    deco_door(1.05, 2.35, None, 1.1)


def front_garden(w, i):
    """Lawn, path and wall between the terrace walk and a villa's step."""
    x = -w * 0.24
    for s in (-1, 1):
        l, r = sorted((x + s * 0.75, s * (w / 2 - 0.1)))
        if r - l > 0.6:
            box((l + r) / 2, -1.55, 0, r - l, 2.5, 0.16, "2c3a20", "render", skip="u")
            hedge((l + r) / 2, -2.75, 0.02, r - l, 0.42, 0.82)
            box((l + r) / 2, -3.06, 0, r - l, 0.18, 0.5, pale, "ashlar", skip="u")
            for k in range(int((r - l) * 2)):
                leaves(local.uniform(l + 0.2, r - 0.2), local.uniform(-2.3, -0.5), 0.2, 0.22, 0.12, 2, local.choice(["6d7a45", "7e4636", "8a7440"]))
    q((x - 0.7, -3.1, 0.02), (x + 0.7, -3.1, 0.02), (x + 0.7, 0, 0.02), (x - 0.7, 0, 0.02), "9b958a", "flagstone")
    for k in range(2):
        box(x, -0.4 - k * 0.34, 0, 1.9, 0.36, 0.4 - (k + 0) * 0.2, pale, "ashlar", skip="u")
    for s in (-1, 1):
        newel(x + s * 0.92, -3.05, 0, 1.2, lamp=s > 0)
    if i % 3 == 0:
        tree(w * 0.33, -1.5, 0.15, 0.62)
    block(0, -1.4, w, 3.4)


def winter_garden():
    """Glasshouse on the pylon axes: ribs, lit planting, vaulted ends."""
    w, L, h = 6.4, 8.6, 3.0
    with group(0, 72.4, GALLERY):
        box(0, 0, 0, L, w, 0.6, pale, "ashlar", skip="u")
        n = 12

        def rib(k):
            a = pi * k / n
            return (-w / 2 * cos(a), h + 2.3 * sin(a))

        for k in range(n):
            (y0, z0), (y1, z1) = rib(k), rib(k + 1)
            q((L / 2, y0, z0), (L / 2, y1, z1), (-L / 2, y1, z1), (-L / 2, y0, z0), "9fd0a8", "pane", 0.32)
        for s in (-1, 1):
            with group(0, 0, 0, 0 if s < 0 else pi):
                glazing(0, -w / 2, 0.6, L, h - 0.6, 6, 1, GLASS + SHOPS, "ffffff", 1.2)
                for k in range(7):
                    box((k / 6 - 0.5) * L, -w / 2 - 0.04, 0.6, 0.08, 0.1, h - 0.6, silver, "chrome")
                box(0, -w / 2 - 0.02, h - 0.05, L + 0.2, 0.2, 0.14, silver, "chrome")
            with group(s * L / 2, 0, 0, s * pi / 2):
                glazing(0, 0, 0.6, w, h - 0.6, 4, 1, GLASS + SHOPS, "ffffff", 1.2)
                for k in range(n):
                    (y0, z0), (y1, z1) = rib(k), rib(k + 1)
                    q((y0, 0, h), (y1, 0, h), (y1, 0, z1), (y0, 0, z0), "ffd590", "pane", 0.9)
                    beam((0, -0.03, h), (y0, -0.03, z0), 0.05, 0.05, silver, "chrome")
                box(0, -0.05, h - 0.06, w, 0.12, 0.13, silver, "chrome")
        for k in range(9):
            x = (k / 8 - 0.5) * L
            for j in range(n):
                (y0, z0), (y1, z1) = rib(j), rib(j + 1)
                beam((x, y0, z0 + 0.03), (x, y1, z1 + 0.03), 0.07, 0.08, silver, "chrome")
        for j in (2, 6, 10):
            y0, z0 = rib(j)
            beam((-L / 2, y0, z0 + 0.04), (L / 2, y0, z0 + 0.04), 0.06, 0.06, silver, "chrome")
        lathe(0, 0, h + 2.3, [(0.5, 0), (0.5, 0.4), (0.3, 0.6), (0.06, 1.8), (0, 1.82)], silver, "chrome", n=12)
        for x in (-3, 0, 3):
            for s in (-1, 1):
                light((x, s * (w / 2 + 0.9), 2.1), 6, 7, (0.62, 1, 0.5), 0.7)
            light((x, 0, h + 2.9), 5, 6, (0.55, 1, 0.6), 0.6)
        with group(0, -w / 2 - 0.02, 0.0):
            deco_entry()
            address("Winter Garden", "The Terraces")
            tubes(0, -0.3, 3.35, "TONIC", 0.5, 3)
        block(0, 0, L, w, 5)


def square():
    """Garden square at the head of each grand stair."""
    with group(0, 72.0, GALLERY):
        for s in (-1, 1):
            box(s * 4.6, 0.4, 0, 4.0, 6.4, 0.22, "2c3a20", "render", skip="u")
            tree(s * 4.7, 0.9, 0.2, 1.15)
            for t in (-1, 1):
                hedge(s * 4.6, 0.4 + t * 3.3, 0.1, 4.1, 0.4, 0.7)
            for k in range(14):
                leaves(s * 4.6 + rand(-1.6, 1.6), 0.4 + rand(-2.6, 2.6), 0.3, 0.3, 0.16, 2, choice(["6d7a45", "7e4636", "56683a"]))
            block(s * 4.6, 0.4, 4.2, 7)
            bench(s * 2.12, -2.75, 0, -s * pi / 2)  # beside the pond, facing it
        gazebo(0, 1.6, 0)
        address("Garden square", "The Terraces", 0, -4.4)
        pond(0, -2.6, 0, 1.1)
        for s in (-1, 1):
            lantern(s * 2.1, -1.35, 0, 7, True)
            banner(s * 3.3, 4.55, 6.6, 1.7, 5.4, 0 if s < 0 else 1)


def terraces():
    """Villas, squares and glasshouses around the outer wall."""
    with around(0):
        n = 144
        # The edge stands a little proud, but not where a grand stair arrives.
        for a in AXES[::2]:
            d = 4 * pi / n
            kerb(65.7, 66.05, PROMENADE, STOREY - 0.08, a - d / 2, a + d / 2, 2, "7a4c3c", "brick")
            kerb(65.7, 66.05, PROMENADE, STOREY + 0.05, a + d / 2, a + 2 * pi / 3 - d / 2, n // 3 - 2, "7a4c3c", "brick")
        # Paving with a border of flags let into it, all at one level.
        sector(66.0, 66.3, GALLERY, 0, 2 * pi, n, "c9bca5", "paving", 3.5)
        sector(66.3, 67.0, GALLERY, 0, 2 * pi, n, "9b958a", "flagstone", 4)
        sector(67.0, 77.4, GALLERY, 0, 2 * pi, n, "c9bca5", "paving", 3.5)
        # Yard behind the towers at promenade level.
        sector(55.95, 65.8, PROMENADE, 0, 2 * pi, 96, "7e766b", "setts", 2)
        walk_ring(66.4, 68.9, GALLERY)
        for k, a in enumerate(AXES):
            gap = 0.094 if k % 2 == 0 else 0.079
            other = 0.079 if k % 2 == 0 else 0.094
            # Guarded edge, broken where each tower's garden door opens on to it.
            cuts = [a + gap] + [a + j * pi / 12 + s * 0.022 for j in (1, 2, 3) for s in (-1, 1)] + [a + pi / 3 - other]
            for lo, hi in zip(cuts[::2], cuts[1::2]):
                balustrade_ring(65.9, GALLERY + 0.05, lo, hi)
            if k % 2 == 0:
                # Head of the stair stays open between the side galleries.
                walk_ring(65.6, 66.8, GALLERY, a - gap, a + gap)
                walk_ring(66.4, 70.0, GALLERY, a - 0.04, a + 0.04)
        house = 0
        for i in range(60):
            a = (i + 0.5) * pi / 30
            near = min(abs((a - x + pi) % (2 * pi) - pi) for x in AXES)
            if near < 0.13:
                continue
            with group(0, 0, GALLERY, a):
                with group(0, 72.25, 0):
                    whole = len(faces)
                    villa(7.0, house)
                    mark_building(whole)
                    address(f"{house + 1} Terrace Row", "The Terraces", -7.0 * 0.24, -3.9)
                    front_garden(7.0, house)
                if i % 2:
                    lantern(0, 66.75, 0, 6.5, True)
                else:
                    bench(0, 66.7, 0, pi)
            house += 1
        for k, a in enumerate(AXES):
            with group(0, 0, 0, a):
                square() if k % 2 == 0 else winter_garden()
