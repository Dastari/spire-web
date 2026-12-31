"""Lowtown street furniture, shops and stacked flats."""

from mesh import *
from random import uniform as rand, choice, random, seed

local = Random(492)

seed(802)
iron = "494540"
steel = "65635d"
dark = "28292a"
bronze = "aa733b"
red = "8b3325"
wood = "91603b"
oak = "5c4031"
green = "355354"
ivory = "d6bc90"
wall = ["96795e", "917967", "786558", "8b8273", "7e7866", "6b6b5f"]
paint = [green, red, "62584a", "516159", "73412b", "847356", "3c4644"]
cloth = ["7d2a20", "8a5230", "5d3028", "6f665a", "35474a"]


def sign(x, y, z, w, h, i, glow=0.3):
    box(x, y, z, w + 0.08, 0.09, h + 0.08, bronze)
    panel(
        x,
        y - 0.05,
        z + 0.04,
        w,
        h,
        "ffffff",
        "sign",
        glow,
        (i % 2 * 0.5 + 0.003, i // 2 * 0.125 + 0.003, 0.494, 0.119),
    )


def rail(a, b, z, n=1):
    x, y = a
    u, v = b
    for h, r in ((0.2, 0.033), (0.59, 0.023), (0.99, 0.046)):
        beam(
            (x, y, z + h), (u, v, z + h), r * 1.6, r * 1.6, bronze if h > 0.9 else iron
        )
    for i in range(n + 1):
        px = x + (u - x) * i / n
        py = y + (v - y) * i / n
        box(px, py, z, 0.082, 0.082, 1.035, iron, skip="u")
        box(px, py, z, 0.16, 0.16, 0.17, steel, skip="u")
        if n < 15:
            box(px, py, z + 0.915, 0.12, 0.12, 0.065, bronze)
            box(px, py, z + 0.26, 0.101, 0.101, 0.062, steel)
            if i in (0, n):
                box(px, py, z + 1.035, 0.117, 0.117, 0.055, steel, "chrome", skip="u")
        if i < n and length((u - x, v - y)) / n > 1.19:
            for k in (0.25, 0.5, 0.75):
                box(
                    px + k * (u - x) / n,
                    py + k * (v - y) / n,
                    z + 0.18,
                    0.027,
                    0.027,
                    0.8,
                    iron,
                )


def lantern(x, y, z, power=5, post=False):
    bad = local.random() < 0.11
    with group(x, y, z):
        if post:
            lathe(
                0,
                0,
                0,
                [(0.2, 0), (0.2, 0.12), (0.15, 0.17), (0.13, 0.52), (0.16, 0.56), (0.16, 0.62)]
                + [(0.09, 0.7), (0.06, 0.9), (0.052, 2.05), (0.09, 2.1), (0.13, 2.18), (0.12, 2.32)],
                iron,
                n=12,
            )
            for h in (0.6, 1.45, 2.14):
                cylinder(0, 0, h, 0.1 if h != 0.6 else 0.17, 0.05, steel, "chrome", n=8)
        bottom = 2.32 if post else 0
        with group(0, 0, bottom):
            cylinder(0, 0, 0, 0.167, 0.07, iron, n=8)
            cylinder(0, 0, 0.07, 0.12, 0.36, "e4dc80", "pane", 0.4 if bad else 11, n=10, end=0.16, cap=False)
            cylinder(0, 0, 0.32, 0.162, 0.019, bronze, n=10, cap=False)
            for a in range(4):
                with group(0, 0, 0, a * pi / 2):
                    beam((0.1, 0.1, 0.04), (0.13, 0.13, 0.47), 0.024, 0.024, iron)
            cylinder(0, 0, 0.43, 0.25, 0.045, steel, "chrome", n=8)
            cylinder(0, 0, 0.475, 0.25, 0.14, iron, n=8, end=0.055)
            cylinder(0, 0, 0.615, 0.048, 0.08, bronze, n=8, end=0.012)
            if bad:
                failing((0, 0, 0.24), power * 1.6, 7)
            else:
                for i in (-1, 1):
                    light((i * 0.24, -0.08, 0.2), power * 0.62, 7.5, size=0.14)
                light((0, 0, -0.07), power * 0.7, 7.5, size=0.12)
        if post:
            block(0, 0, 0.3, 0.3)


def wire(a, b, sag, bulbs=False, laundry=False):
    line = cable(a, b, sag, 0.014 if bulbs or laundry else 0.021, 8 if bulbs else 0)
    for p in (a, b):
        # Porcelain insulators and the lashing that ties the line off.
        lathe(*add(p, (0, 0, -0.07)), [(0.02, 0), (0.05, 0.02), (0.032, 0.06), (0.05, 0.1), (0.02, 0.15)], "c9c0ad", "pane", 0, n=8)
    if laundry:
        at = 0.04
        span = length(sub(b, a))
        while at < 0.93:
            w = rand(0.45, 1.15) / span
            if random() < 0.86:
                cloth_on(line, at, at + w, rand(0.45, 1.25), choice(cloth + [ivory, "848672", "a39c8c"]))
            at += w + rand(0.06, 0.3) / span


def crate(x, y, z, w=0.71, d=0.57, h=0.56):
    with group(x, y, z):
        box(0, 0, 0.03, w - 0.04, d - 0.04, h - 0.06, oak, "timber")
        # Tension bands fold over the lid. A stamped dispatch ticket rides between.
        for s in (-1, 1):
            box(s * w * 0.28, 0, h - 0.027, 0.041, d + 0.06, 0.035, steel, skip="u")
            box(s * w * 0.28, -d / 2 - 0.033, 0, 0.041, 0.015, h - 0.01, steel, skip="b")
        q((-0.12, -0.1, h - 0.022), (0.1, -0.08, h - 0.022), (0.09, 0.07, h - 0.022),
          (-0.13, 0.05, h - 0.022), "c6b693", "print", 0, (0.003, 0.753, 0.244, 0.244))
        for side in [-1, 1]:
            for i in [0, h - 0.072]:
                box(0, side * d / 2, i, w, 0.052, 0.072, wood, "timber")
                box(side * (w - 0.04) / 2, 0, i, 0.05, d, 0.072, wood, "timber")
            box(side * (w - 0.076) / 2, -d / 2, 0, 0.068, 0.055, h, wood)
        beam(
            (-0.42 * w, -d / 2 - 0.03, 0.07),
            (0.42 * w, -d / 2 - 0.03, h - 0.07),
            0.034,
            0.074,
            wood,
            "timber",
        )


def barrel(x, y, z, r=0.29, h=0.83):
    with group(x, y, z):
        cylinder(0, 0, 0, r, h * 0.5, wood, "timber", n=12, end=r * 1.11)
        cylinder(0, 0, h * 0.5, r * 1.11, h * 0.5, wood, "timber", n=12, end=r)
        for i in [0.06, 0.26, 0.69, 0.91]:
            cylinder(0, 0, h * i, r * (1.05 + 0.19 * min(i, 1 - i)), 0.046, iron, n=12)
        block(0, 0, r * 2, r * 2)


def awning(w, length, col, h=3, stripe="cdb48f"):
    """Canvas stretched over ribs, slack between them, with a scalloped valance."""
    ribs = max(2, round(w / 1.15))
    n, m = ribs * 6, 7
    limp = local.uniform(0.6, 1.25)
    tilt = local.uniform(-0.03, 0.03)

    def point(i, j):
        t, s = i / n, j / m
        belly = abs(sin(pi * t * ribs)) ** 0.8 * sin(pi * min(1, s * 1.08)) * 0.085
        ripple = 0.012 * sin(t * 41 + s * 5) + 0.007 * sin(t * 97 - s * 9)
        return (
            (t - 0.5) * w,
            -0.1 - s * length,
            h
            - 0.6 * s * length / 1.3
            - 0.1 * sin(pi * s)
            - belly * limp
            + ripple * s
            + tilt * (t - 0.5) * s,
        )

    def cut(i, drop):
        x, y, z = point(i, m)
        scallop = 0.079 * abs(sin(pi * i / n * ribs * 2))
        return x, y - 0.015 * sin(i * 1.7) * drop, z - (0.2 + scallop) * drop

    def color(i):
        return col if int(i / n * ribs * 2) % 2 == 0 else stripe

    for back in (False, True):
        with smooth():
            for i in range(n):
                for j in range(m):
                    p = [point(i, j + 1), point(i + 1, j + 1), point(i + 1, j), point(i, j)]
                    uv = ((i + back) * w / n, (m - j - 1) * length / m, (-1 if back else 1) * w / n, length / m)
                    if back:
                        p = [p[1], p[0], p[3], p[2]]
                    q(*p, color(i), "canvas", 0, uv)
        with smooth():
            for i in range(n):
                p = [cut(i, 1), cut(i + 1, 1), point(i + 1, m), point(i, m)]
                if back:
                    p = [p[1], p[0], p[3], p[2]]
                q(*p, color(i), "canvas", 0, ((i + back) * w / n, -0.25, (-1 if back else 1) * w / n, 0.25))
    for i in range(n):
        beam(cut(i, 1), cut(i + 1, 1), 0.014, 0.016, ivory, "canvas")
    for k in range(ribs + 1):
        t = k / ribs
        a = ((t - 0.5) * w, -0.1, h - 0.02)
        z = h - 0.6 * length / 1.3 - 0.035
        b = ((t - 0.5) * w, -0.1 - length, z)
        beam(a, b, 0.026, 0.026, steel, "chrome")
        if k in (0, ribs):
            beam(b, (b[0], -0.08, z - 0.42), 0.03, 0.03, steel, "chrome")
            tube((b[0], -0.1, z - 0.42), (b[0], -0.02, z - 0.42), 0.055, bronze, n=8)
    beam(
        (-w / 2, -0.1 - length, h - 0.6 * length / 1.3 - 0.03),
        (w / 2, -0.1 - length, h - 0.6 * length / 1.3 - 0.03),
        0.034,
        0.034,
        steel,
        "chrome",
    )
    box(0, -0.09, h - 0.02, w + 0.08, 0.15, 0.12, iron)


def stall(w, shop):
    awning(w, 1.96, choice([red, "8c3023", "95542e"]))
    for s in [-1, 1]:
        cylinder(s * (w / 2 - 0.09), -2, 0, 0.047, 2.48, oak, n=8)
        beam(
            (s * (w / 2 - 0.09), -2, 1.83),
            (s * (w / 2 - 0.62), -2, 2.33),
            0.054,
            0.054,
            wood,
        )
    box(0, -1.54, 0.08, w - 0.27, 0.78, 0.73, oak, "timber")
    box(0, -1.54, 0.78, w - 0.14, 0.92, 0.088, wood, "timber")
    block(0, -1.55, w, 0.96)
    for i in range(4):
        with group((i - 1.5) * (w - 0.46) / 4, -1.55, 0.87):
            col = choice(["bf4824", "ba7b27", "798043", "b4351b", "ac9c51"])
            box(0, 0, 0, 0.91, 0.65, 0.089, oak)
            for s in [-1, 1]:
                box(0, s * 0.33, 0, 0.94, 0.033, 0.15, wood, "timber")
                box(s * 0.47, 0, 0, 0.03, 0.63, 0.15, wood)
            for j in range(6):
                for k in range(4):
                    x = (j - 2.5) * 0.145 + rand(-0.025, 0.025)
                    y = (k - 1.5) * 0.146 + rand(-0.02, 0.02)
                    z = rand(0.075, 0.14)
                    if shop == 5:
                        cylinder(
                            x,
                            y,
                            0.08,
                            0.047,
                            z * 2,
                            choice([green, oak, steel]),
                            n=6,
                            end=0.038,
                        )
                        cylinder(x, y, 0.08 + z * 2, 0.022, 0.083, bronze, n=6)
                    else:
                        cylinder(x, y, z, 0.064, 0.07, col, n=6, end=0.083)
                        cylinder(x, y, z + 0.07, 0.083, 0.056, col, n=6, end=0.042)
    for i in range(14):
        x = (i - 6.5) * 0.32
        if i % 3:
            beam((x, -1.1, 2.58), (x, -1.1, 2.04 + 0.03 * (i % 4)), 0.014, 0.014, oak)
            for j in range(3):
                cylinder(
                    x,
                    -1.1,
                    1.94 + 0.03 * (i % 4) + j * 0.105,
                    0.082,
                    0.115,
                    "a95d28",
                    n=6,
                    end=0.052,
                )
    for s in [-1, 1]:
        x = s * (w / 2 - 0.42)
        lantern(x, -1.94, 1.62, 2.75)
        beam((x, -1.94, 2.25), (x, -1.94, 2.43), 0.025, 0.025, iron)


def windows(x, z, w, h, lit, detail=True):
    for i in (-1, 1):
        box(x + i * (w / 2 + 0.055), -0.05, z - 0.075, 0.11, 0.17, h + 0.16, dark)
    glazing(
        x,
        -0.032,
        z,
        w,
        h,
        max(1, round(w / 2.2)),
        1,
        GLASS + (SHOPS if z < 0.8 and w > 2 else FLATS),
        "ffffff" if lit else "000000",
        lit * 0.8,
    )
    if lit and detail:
        light((x, -0.36, z + h * 0.5), lit * 1.6, 5, (1, 0.5, 0.2), size=0.36)
    n = max(2, round(w / 0.54))
    for i in range(n + 1):
        box(x - w / 2 + i * w / n, -0.065, z, 0.049, 0.064, h, iron)
    box(x, -0.068, z + h * 0.68, w, 0.074, 0.055, iron)
    if detail:
        box(x, -0.13, z - 0.12, w + 0.39, 0.34, 0.11, steel)
        box(x, -0.13, z + h, w + 0.31, 0.29, 0.11, oak)
        if random() < 0.44:
            for s in [-1, 1]:
                box(
                    x + s * w * 0.39,
                    -0.112,
                    z,
                    0.19 * w,
                    0.018,
                    h,
                    choice(cloth),
                    "canvas",
                )
        if random() < 0.48:
            for i in range(3):
                box(
                    x,
                    -0.21,
                    z + h - 0.082 * (i + 1),
                    w + 0.1,
                    0.061,
                    0.073,
                    oak,
                    "timber",
                )


def door(x):
    with group(x, 0, 0):
        box(0, -0.07, 0, 1.28, 0.16, 2.41, iron)
        box(0, -0.16, 0, 1.06, 0.063, 2.24, choice(paint), "timber")
        for i in [-1, 1]:
            box(0.43 * i, -0.21, 0.1, 0.072, 0.053, 2.04, oak)
        for i in [0.13, 0.95, 1.97]:
            box(0, -0.215, i, 1, 0.052, 0.081, oak)
        panel(0, -0.2, 1.21, 0.68, 0.57, "f8ae58", "pane", choice([0, 0.54, 1.15]))
        for i in [-1, 0, 1]:
            box(0.15 * i, -0.224, 1.2, 0.021, 0.04, 0.59, iron)
        box(-0.39, -0.252, 0.81, 0.12, 0.04, 0.27, bronze)
        tube((-0.39, -0.25, 0.94), (-0.39, -0.36, 0.94), 0.049, bronze)
        box(0, -0.29, 0, 1.45, 0.59, 0.114, steel, "render")
        block(0, -0.25, 1.45, 0.58)


def flat(w, level, shop=-1, market=False):
    ground = level == 0
    col = choice(wall)
    box(
        0,
        2.55,
        0,
        w,
        5.1,
        3.36,
        col,
        choice(["render", "brick", "render", "tin"]) if not ground else "brick",
    )
    box(0, -0.063, 3.14, w + 0.15, 0.35, 0.2, iron)
    for s in [-1, 1]:
        box(s * (w / 2 - 0.14), -0.08, 0, 0.2, 0.25, 3.3, choice(paint))
    if ground:
        from works import fittings

        fittings(w, shop, market)
        block(0, 2.25, w, 4.85)
        door(-w * 0.304)
        windows(w * 0.134, 0.76, w * 0.437, 1.52, rand(0.27, 0.94))
        if shop >= 0:
            if not market and shop not in [0, 11]:
                sign(
                    0.26,
                    -0.284,
                    2.49,
                    w * (0.41 if shop in [4, 8] else 0.67),
                    0.49,
                    shop,
                    0.28,
                )
            if market:
                stall(w * 0.95, shop)
            else:
                lantern(-w * 0.149, -0.49, 1.83, 3.5)
                beam(
                    (-w * 0.149, 0, 2.52), (-w * 0.149, -0.53, 2.52), 0.046, 0.05, iron
                )
        else:
            lantern(-w * 0.149, -0.46, 1.86, 2.1)
            beam((-w * 0.149, 0, 2.55), (-w * 0.149, -0.5, 2.55), 0.046, 0.05, iron)
    else:
        for s in [-1, 1]:
            windows(
                s * w * 0.225,
                0.81,
                w * rand(0.23, 0.32),
                rand(1.26, 1.69),
                rand(0.16, 1.35) if random() < 0.59 else 0,
                level < 4,
            )
        if random() < 0.6:
            box(0, -0.59, -0.02, w + 0.04, 1.25, 0.13, iron)
            rail((-w / 2, -1.17), (w / 2, -1.17), 0.11, 5)
            for s in [-1, 1]:
                beam(
                    (s * w * 0.46, -1.12, 0),
                    (s * w * 0.46, 0, -0.89),
                    0.086,
                    0.1,
                    steel,
                )
            if level < 4 and random() < 0.55:
                wire(
                    (-w * 0.49, -1.23, 2.85),
                    (w * 0.49, -1.27, 2.89),
                    0.29,
                    laundry=True,
                )
        elif random() < 0.55:
            awning(w * 0.92, 1.02, choice(cloth), 2.79)
    if level < 4:
        # Exterior service pipe and downspout.
        tube((-w * 0.5, -0.27, 3.02), (w * 0.5, -0.27, 3.02), 0.058, iron, n=6)
        if level < 3:
            for side in [-1, 1]:
                box(side * w * 0.466, -0.21, 2.78, 0.092, 0.42, 0.055, steel)
                beam(
                    (side * w * 0.466, -0.14, 2.56),
                    (side * w * 0.466, -0.32, 2.78),
                    0.042,
                    0.048,
                    iron,
                )
        xx = w * 0.416
        cylinder(xx, -0.23, 0, 0.082, 3.38, steel, n=8)
        for h in [0.26, 2.73]:
            cylinder(xx, -0.23, h, 0.11, 0.106, bronze, n=8)
    if level == 1 and shop in [0, 1, 4, 5, 15, 14]:
        with group(w * 0.29, -0.25, 0, -pi / 2):
            box(0.92, 0, 1.48, 2.12, 0.061, 0.077, iron)
            for i in [0.39, 1.74]:
                box(i, 0, 1.04, 0.038, 0.05, 0.48, iron)
            sign(1.08, 0, 0.46, 1.72, 0.62, shop, 0.64)
            with group(2.16, 0, 0, pi):
                sign(1.08, 0, 0.46, 1.72, 0.62, shop, 0.64)


def row(n, shops, markets=(), levels=5, w=5.3):
    for i in range(n):
        shop = shops[i % len(shops)]
        whole = len(faces)
        from ward import rooftop

        height = choice([2, 2, 3, 3]) if levels >= 5 else 2
        for j in range(height):
            if j == 1:
                upper = len(faces)
            with group(
                i * w, rand(-0.22, 0.22) if not j else rand(-0.57, 0.48), j * 3.34
            ):
                flat(w - 0.035, j, shop, i in markets)
                # Windows and service mains on the rear and exposed end walls.
                for dx, dy, angle in [
                    (0, 5.11, pi),
                    (-w / 2, 2.56, -pi / 2) if i == 0 else (w / 2, 2.56, pi / 2),
                ]:
                    if dx > 0 and i != n - 1:
                        continue
                    with group(dx, dy, 0, angle):
                        for side in [-1, 1]:
                            box(2.12 * side, -0.09, 0, 0.16, 0.23, 3.36, iron)
                            panel(1.02 * side, -0.035, 1.01, 1.58, 1.42, dark)
                            e = Random(10 * i + side + 5 * j + dy).choice(
                                [0.27, 0, 0, 0.63, 1.4]
                            )
                            glazing(
                                1.02 * side,
                                -0.05,
                                1.12,
                                1.29,
                                1.17,
                                1,
                                1,
                                GLASS + FLATS,
                                "ffffff" if e else "000000",
                                e,
                            )
                            for k in [-0.21, 0.21]:
                                box(
                                    1.02 * side + k, -0.07, 1.12, 0.04, 0.05, 1.17, iron
                                )
                        box(0, -0.21, 2.93, 4.97, 0.59, 0.23, steel)
                        if j == 0:
                            light((0, -0.83, 2.18), 4.4, 4.8)
                            box(0, -0.22, 2.16, 0.25, 0.36, 0.35, "e4d47c", "pane", 4)
                            box(0, -0.08, -5.7, 4.97, 0.22, 5.7, iron, "brick")
        with group(i * w, 0, height * 3.34):
            rooftop(0, 2.47, 0, w, 5.14)
        mark_section(upper, 1)
        mark_building(whole)
