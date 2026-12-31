"""Concentric foundations, outer tenements and armour belt of the lower ward."""

from arcade import *
from towers import Skin, mass, clutter, tank, chimney, fire_escape, skins, FLOOR


def band(inner, outer, z, h, col, tex="iron", emit=0, n=128):
    """Annular structural course, with both reveals and an unbroken top."""
    if inner > 0.1:
        drum(inner, z, h, 0, 2 * pi, n, col, tex, True, emit)
    drum(outer, z, h, 0, 2 * pi, n, col, tex, False, emit)
    sector(inner, outer, z + h, 0, 2 * pi, n, col, tex, emit=emit)


def rooftop(x, y, z, w, d):
    with group(x, y, z):
        box(0, 0, 0, w + 0.18, d + 0.19, 0.21, iron)
        box(
            0,
            0,
            0.22,
            w - 0.18,
            d - 0.23,
            0.039,
            choice([green, steel, "764532", "776555"]),
            "tin",
        )
        for side in [-1, 1]:
            box(side * w * 0.5, 0, 0.21, 0.116, d, 0.15, steel)
        if random() < 0.59:
            box(0.18, 0.48, 0.24, w * 0.56, d * 0.44, 0.62, oak, "timber")
            box(
                0.18,
                0.48,
                0.86,
                w * 0.62,
                d * 0.49,
                0.12,
                choice([red, green, steel]),
                "tin",
            )
            for i in [-1, 0, 1]:
                panel(
                    0.19 + i * 0.59,
                    0.47 - d * 0.22,
                    0.34,
                    0.47,
                    0.36,
                    "ffad54",
                    "pane",
                    1.42,
                )
            light((0.18, -d * 0.23, 0.59), 1.84, 3)
        for i in range(choice([1, 2, 3])):
            X = w * -0.33 + i * 0.44
            Y = d * 0.28
            h = rand(0.72, 2.4)
            cylinder(X, Y, 0.23, 0.156, h, iron, n=8)
            cylinder(X, Y, h + 0.14, 0.21, 0.135, steel, n=8)
            cylinder(X, Y, h + 0.28, 0.123, 0.018, dark, n=8)
        if random() < 0.41:
            steam((X, Y, h + 0.3), rand(0.31, 0.8))
        if random() < 0.65:
            for i in [-1, 1]:
                box(0, -d * 0.39 + i * 0.28, 0.27, w - 0.91, 0.38, 0.045, oak)
                for j in [-1, 0, 1]:
                    box(
                        j * 0.92,
                        -d * 0.39 + i * 0.28,
                        0.32,
                        0.86,
                        0.305,
                        0.026,
                        "ffaf58",
                        "pane",
                        0.45,
                    )


def boiler(x, y, z, r, height):
    with group(x, y, z):
        cylinder(0, 0, -7, r, height + 7, green, n=32)
        for h in [-1, 1, height * 0.56, height - 0.4]:
            cylinder(0, 0, h, r * 1.065, 0.29, steel, n=32)
            cylinder(0, 0, h + 0.21, r * 1.084, 0.068, bronze, n=32)
        for i in range(16):
            with group(0, 0, 0, pi * i / 8):
                cylinder(
                    0, -r, -5, 0.115, height + 5, bronze if i % 4 == 0 else steel, n=6
                )
                panel(
                    0,
                    -r - 0.09,
                    height * 0.62,
                    0.094,
                    height * 0.24,
                    "ff8429",
                    "pane",
                    4,
                )
        cylinder(0, 0, height, r * 1.12, 0.36, iron, n=32)
        for j in range(3):
            cylinder(
                0,
                0,
                height + 0.36 + j * 0.25,
                r * (0.94 - 0.18 * j),
                0.25,
                steel if j % 2 == 0 else bronze,
                n=32,
            )
        cylinder(0, 0, height + 1.13, r * 0.49, 0.08, "ff8839", "pane", 3, n=32)
        for i in range(-2, 3):
            box(i * r * 0.15, 0, height + 1.23, 0.089, r * 0.87, 0.11, iron)
        light((0, 0, height + 1.74), 10, 6)
        steam((0, 0, height + 1.38), r * 0.76)


def tenement(i, w, depth):
    """One plot of the inner ring: a stack of flats fronting the canal quay
    and the concourse behind it. The frame origin is its quay-side step."""
    levels = [2, 3, 2, 4, 3, 2, 3, 1, 4][i * 4 % 9]
    kind = i * 7 % 5
    shift = 0
    for j in range(levels):
        tone = choice(wall)
        cover = ["brick", "render", "tin", "brick", "timber"][(kind + j) % 5] if j else "brick"
        shift = rand(-0.35, 0.3) if j else 0
        ww = w - (0.6 if j == levels - 1 and j else 0)
        with group(rand(-0.25, 0.25) if j else 0, shift, j * 2.94):
            box(0, depth / 2, 0, ww, depth, 2.94, tone, cover)
            for front in (0, pi):
                with group(0, 0 if not front else depth, 0, front):
                    box(0, -0.12, 2.74, ww + 0.2, 0.5, 0.17, steel)
                    for s in (-1, 1):
                        box(s * (ww / 2 - 0.1), -0.1, 0, 0.16, 0.2, 2.74, choice([iron, oak]), "timber")
                        lit = choice([0, 0.5, 0.9, 1.2, 1.6])
                        wide = choice([1.2, 1.5, 1.8])
                        windows(s * w * 0.27, 0.78, wide, 1.35, lit, j < 3)
                    if j == 0:
                        box(0, -0.05, 0, 1.06, 0.12, 2.26, choice(paint), "timber")
                        for k in (0.25, 1.0, 1.95):
                            box(0, -0.12, k, 0.96, 0.03, 0.07, iron)
                        printed(0, -0.125, 1.5, 0.3, 0.13, 8 + (i + (front > 0)) % 4)
                        box(0, -0.3, 0, 1.3, 0.6, 0.1, stone, "ashlar")
                        box(0, -0.2, 2.3, 0.26, 0.34, 0.32, amber, "pane", 5)
                        light((0, -0.7, 2.2), 6.5, 6.5)
                        if front:
                            address(f"{i + 1} Concourse Row", "Concourse", 0, -1.0)
                            if i % 2:
                                awning(w * 0.8, 1.15, choice(cloth), 2.7)
                            elif i % 4 == 0:
                                tubes(-w * 0.24, -0.25, 2.3, WORDS[i // 4 % len(WORDS)], 0.36, i // 4 + 1)
                            else:
                                sign(w * 0.22, -0.16, 2.28, 1.9, 0.4, (i * 5) % 16, 0.3)
                        else:
                            address(f"{i + 1} Quayside", "The Quay", 0, -1.0)
                            if i % 3 == 0:
                                awning(w * 0.86, 1.3, choice(cloth), 2.75)
                                crate(w * 0.2, -0.7, 0)
                                barrel(-w * 0.32, -0.6, 0)
                    elif kind in (0, 3) and front == 0:
                        box(0, -0.55, 0, ww, 1.1, 0.12, iron)
                        rail((-ww / 2, -1.06), (ww / 2, -1.06), 0.12, 4)
                        for s in (-1, 1):
                            beam((s * ww * 0.44, -1.0, 0), (s * ww * 0.44, 0, -0.8), 0.08, 0.09, steel)
                        if j == 1:
                            wire((-ww * 0.46, -1.1, 2.3), (ww * 0.46, -1.1, 2.35), 0.12, laundry=True)
                    elif kind == 1 and j < 3:
                        # Jettied bay on struts.
                        box(0, -0.35, 0.2, 1.7, 0.7, 2.3, tone, "timber", skip="b")
                        glazing(0, -0.706, 0.75, 1.4, 1.4, 2, 1, GLASS + FLATS, "ffffff", rand(0.5, 1.4))
                        box(0, -0.72, 0.68, 1.6, 0.08, 0.08, pale, "ashlar")
                    if kind == 2 and j == 0:
                        for k in range(3):
                            cylinder(w * 0.44 - k * 0.2, -0.24, 0, 0.07, levels * 2.94, [silver, oxide, steel][k], ["chrome", "iron", "iron"][k], n=8)
        if j == 0:
            upper = len(faces)
    top = levels * 2.94
    with group(0, shift, 0):
        if kind == 4:
            for s in (-1, 1):
                # Pitched tin roof with a lit dormer.
                y0, y1 = (0, depth / 2) if s < 0 else (depth, depth / 2)
                p = [(-w / 2, y0 + s * 0.3, top), (w / 2, y0 + s * 0.3, top), (w / 2, y1, top + 1.5), (-w / 2, y1, top + 1.5)]
                q(*(p if s < 0 else [p[1], p[0], p[3], p[2]]), choice(["764532", "4d5a58"]), "tin")
            for s in (-1, 1):
                p = [(s * w / 2, -0.3, top), (s * w / 2, depth + 0.3, top), (s * w / 2, depth / 2, top + 1.5)]
                q(*(p + p[2:] if s > 0 else [p[1], p[0], p[2], p[2]]), "6d5648", "timber")
            box(0, 1.1, top + 0.3, 1.2, 1.4, 1.1, oak, "timber")
            glazing(0, 0.39, top + 0.45, 0.9, 0.75, 1, 1, GLASS + FLATS, "ffffff", 1.2)
        else:
            rooftop(0, depth / 2, top, w, depth)
        if i % 6 == 2:
            tank(w * 0.2, depth * 0.6, top + 0.2, 0.8)
        elif i % 6 == 5:
            chimney(-w * 0.3, depth * 0.7, top, 3.4, 0.36)
    if levels > 1:
        mark_section(upper, 1)
    block(0, depth / 2, w, depth, levels * 2.9)


def gateway(k):
    """Arched passage from the quay to the concourse, under a bridge of rooms."""
    w, d = 4.6, 6.0
    with group(0, 32.1, GROUND):
        for s in (-1, 1):
            box(s * (w / 2 + 0.45), d / 2, 0, 0.9, d, 7.2, "7b4636", "brick", skip="u")
            block(s * (w / 2 + 0.45), d / 2, 0.9, d)
            for yy in (1.2, 3, 4.8):
                box(s * (w / 2 - 0.05), yy, 0, 0.2, 0.4, 3.2, stone, "ashlar")
                box(s * (w / 2 - 0.2), yy, 2.2, 0.16, 0.22, 0.36, amber, "pane", 5)
                light((s * (w / 2 - 0.5), yy, 2.3), 4.5, 6)
        n = 12

        def vault(j, y):
            a = pi - pi * j / n
            return (w / 2 * cos(a), y, 3.2 + 1.35 * sin(a))

        with smooth():
            for j in range(n):
                q(vault(j + 1, 0), vault(j, 0), vault(j, d), vault(j + 1, d), "85503f", "brick")
        for y, turn in ((0, 0), (d, pi)):
            with group(0, y, 0, turn):
                for j in range(n):
                    a, b = vault(j, 0), vault(j + 1, 0)
                    q(a, b, (b[0], 0, 7.2), (a[0], 0, 7.2), "7b4636", "brick")
                    beam((a[0] * 1.06, -0.06, 3.2 + (a[2] - 3.2) * 1.08), (b[0] * 1.06, -0.06, 3.2 + (b[2] - 3.2) * 1.08), 0.26, 0.2, pale, "ashlar")
                panel(0, -0.03, 5.0, 3.4, 0.9, "9a7c50", "relief", 0, (0, 0, 3.4, 1))
                sign(0, -0.08, 4.72, 3.0, 0.42, [13, 12, 8][k % 3], 0.5)
                glazing(0, -0.02, 6.0, 4.4, 1.05, 4, 1, GLASS + OFFICES, "ffffff", 1.1)
                for s in (-1, 1):
                    banner(s * (w / 2 + 0.46), -0.02, 6.7, 0.95, 4.2, k % 4)
        box(0, d / 2, 7.2, w + 2.2, d + 0.4, 0.3, stone, "ashlar")
        for s in (-1, 1):
            horns(s * 2, 0.4, 7.7)
    walk(-1.85, 27.9, 1.85, 41, GROUND)


def perimeter():
    with group(7.85, 11.55, 0):
        # The quay: a continuous flagged ring outside the canal.
        band(27.5, 38.2, -5.68, 3.45, "615a50", "brick")
        band(27.42, 38.16, -2.23, 0.29, "90857a", "paving", n=144)
        walk_ring(28.0, 31.5, GROUND)
        links = [-0.2866, -2.855, 1.40]
        steps = []
        for i in range(36):
            a = 2 * pi * i / 36
            if i % 6 == 0:
                with group(0, 0, 0, a):
                    gateway(i // 6)
            else:
                with group(0, 0, GROUND, a):
                    with group(0, 32.3, 0):
                        tenement(i, 5.5, 5.5)
                    if i % 3 == 0:
                        lantern(0, 28.05, 0, 6, True)
                    if i % 6 == 4:
                        bench(1.2, 28.5, 0)
            # Water stairs, kept clear of the three link bridges.
            near = min(abs((a - x + pi) % (2 * pi) - pi) for x in links)
            if i % 6 == 3 and near > 0.2:
                steps.append(a)
                with group(0, 0, GROUND, a):
                    for j in range(10):
                        box(0, 27.3 - j * 0.3, -3.7, 3.04, 0.32, 3.7 - (j + 1) * 0.17, stone, "ashlar", skip="ub")
                    for s in (-1, 1):
                        beam((1.6 * s, 27.4, 0.0), (1.6 * s, 24.3, -1.75), 0.24, 0.4, stone, "ashlar")
        # Quay edge guard, open at the bridges and the water stairs.
        gaps = sorted([(x % (2 * pi), 1.72 / 27.6) for x in links] + [(x, 1.7 / 27.6) for x in steps])
        for (x, g), (y, h) in zip(gaps, gaps[1:] + [(gaps[0][0] + 2 * pi, gaps[0][1])]):
            balustrade_ring(27.62, GROUND, x + g, y - h, False)
    # The radial service courts behind the street.
    for x, y, r, h in [
        (-16, -5, 2.37, 5),
        (-17, 2.1, 2.89, 8.74),
        (25, 6, 1.87, 4.38),
        (9, -17, 3.3, 9.2),
        (3, -17, 1.64, 4.36),
        (-4, -15, 1.94, 2.24),
    ]:
        boiler(x, y, -1.91, r, h)
    for x, y, z, w, d in [
        (-8, 1, -2.38, 6, 22),
        (-6, 21, -5.77, 26, 14),
        (20, 6, -5.78, 6, 31),
        (-9, 1, -5.79, 8, 21),
        (-1, -12, -5.78, 11, 5),
    ]:
        box(x, y, z, w, d, abs(z) - 2.27, iron, "brick")
    for x, y, w, d, z in [
        (-16, 1, 10, 21, -2.13),
        (7, -17, 19, 9, -2.26),
        (25, 6, 5, 21, -2.23),
    ]:
        box(x, y, -5.7, w, d, 5.7 + z, steel, "paving")
        for s in [-1, 1]:
            rail((x - w * 0.5, y + d * 0.49 * s), (x + w * 0.5, y + d * 0.49 * s), z, 6)
            light((x, y + d * 0.5 * s, z + 2), 9, 5)


def utilities():
    # A trunk with flange bands and a 90 degree elbow down into the paving.
    for x, y, z, yaw, run in [
        (-16, -5, 0.58, 0, 5.8),
        (-17, 2.1, 2.58, 0, 6.74),
        (-17, 2.1, 4.4, pi / 2, 6.8),
        (9, -17, 3.43, pi / 2, 8.4),
        (9, -17, 0.22, pi, 5.58),
        (25, 6, 1.41, pi / 2, 6.66),
    ]:
        with group(x, y, z, yaw):
            for dy in [-0.33, 0.33]:
                r = 0.255
                tube((0, dy, 0), (run, dy, 0), r, steel, n=10)
                for k in range(2, int(run), 2):
                    tube((k, dy, 0), (k + 0.137, dy, 0), r * 1.24, bronze, n=10)

                def elbow(theta):
                    return (run + 0.64 * sin(theta), dy, 0.64 * (cos(theta) - 1))

                for i in range(7):
                    tube(
                        elbow(i * pi / 14 - 0.018),
                        elbow((i + 1) * pi / 14 + 0.018),
                        r,
                        steel,
                        n=10,
                        cap=False,
                    )
                cylinder(run + 0.64, dy, -6 - z, r, 5.36 + z, steel, n=10)
                cylinder(run + 0.64, dy, -0.88, r * 1.22, 0.134, bronze, n=10)
            light((run - 0.34, 0, 0.71), 3.34, 4)


def city_wall():
    """The outer shell: riveted plate, uplit ribs and the Council's banners."""
    with group(*CENTER, 0):
        band(77, 80, -10, 26.8, "4d4a46", "iron", n=192)
        for z in [-9, -3, 6.7, 14.7, 16.7]:
            band(76.86, 80.25, z, 0.44, iron, n=192)
            band(76.8, 80.31, z + 0.44, 0.12, steel, "chrome", n=192)
        for i in range(72):
            with group(0, 0, 0, i * pi / 36):
                box(0, -78.55, 17.24, 0.18, 3.73, 0.19, dark)
                box(0, -80.04, -9, 0.96, 0.97, 26.5, steel)
                box(0, -76.8, 8.2, 0.7, 0.5, 9.2, "5d5852", "ashlar", skip="b")
                for k, h in enumerate((16.3, 16.65, 17.0)):
                    box(0, -76.72 + k * 0.05, h, 0.9 + k * 0.22, 0.7, 0.3, stone, "ashlar", skip="b")
                for x in (-0.49, 0.49):
                    box(x, -80.27, -8, 0.13, 0.62, 25.38, iron)
                if i % 4 == 0:
                    box(0, -78.48, 17.32, 2.74, 4.3, 0.56, steel)
                    box(0, -78.48, 17.88, 2.11, 3.82, 0.23, iron)
                    box(0, -80.57, -9, 2.2, 1.28, 26.4, iron)
                    for h in [-5.2, 3.78, 11.93, 16.42]:
                        box(0, -80.61, h, 2.42, 1.52, 0.36, steel)
                    box(0, -81.24, 14.42, 0.71, 0.09, 0.32, "ff6a2a", "pane", 3)
                if i % 2 == 0:
                    box(0, -76.52, 14.8, 0.34, 0.24, 0.5, amber, "pane", 6)
                    light((0, -75.9, 15.0), 13, 9)
                if i % 6 == 3:
                    with group(0, -77.1, 0, pi):
                        banner(3.3, 0.0, 16.4, 2.1, 6.4, i // 6 % 4)
                for h in [-2.3, 8.43]:
                    panel(3.44, -80.2, h, 4.12, 2.36, "3d3b39")
                    for j in range(5):
                        box(3.44, -80.23, h + 0.2 + j * 0.46, 4.16, 0.16, 0.18, iron)
        # Foundation plate under the canal and the solid ground of the city.
        for r in range(0, 36, 6):
            band(max(0.01, r), r + 6, -10, 4.33, "82766b", "paving", n=96)
