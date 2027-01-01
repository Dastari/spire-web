"""Pressure mains, glazed lift landings, drainage ponds and the clock hall."""

from arcade import *

nickel = "afa9a0"
lamp = "e0d682"


def elbow_main(r, offset, first, last):
    # Sweep a constant-radius section over two changes of alignment.
    path = [(0, -2.29, -5)]
    for height, run, shift in [(first, 3.6, offset), (last, 3.4, -offset * 0.77)]:
        base = path[-1][1]
        for i in range(13):
            t = i / 12
            path.append((0, base - shift * (0.5 - 0.5 * cos(pi * t)), height + run * t))
    path.append((0, path[-1][1], 64))
    prev = None
    for i, p in enumerate(path):
        direction = unit(sub(path[min(i + 1, len(path) - 1)], path[max(i - 1, 0)]))
        # Straight tangents at each end of a bend.
        if i in (0, 1, 13, 14, 26, 27):
            direction = (0, 0, 1)
        v = cross(direction, (1, 0, 0))
        ring = [
            add(p, add((r * cos(a * pi / 9), 0, 0), mul(v, r * sin(a * pi / 9))))
            for a in range(18)
        ]
        if prev:
            for j in range(18):
                q(prev[j - 1], prev[j], ring[j], ring[j - 1], nickel, "alloy")
        prev = ring
    for z in [
        -0.1,
        first - 0.44,
        first + 4,
        first + 10,
        last - 0.42,
        last + 4,
        60.1,
        63.4,
    ]:
        y = -2.29 - offset * (0 if z < first else 1 if z < last else 0.23)
        cylinder(0, y, z, r + 0.102, 0.24, oxide, n=16)
        cylinder(0, y, z + 0.09, r + 0.117, 0.047, steel, n=16)
        if z < 9:
            for j in range(8):
                a = j * pi * 0.25
                cylinder(
                    (r + 0.05) * sin(a),
                    y + (r + 0.05) * cos(a),
                    z + 0.24,
                    0.036,
                    0.05,
                    nickel,
                    n=6,
                )


def siphon(side, low, high):
    """Twin bypass mains step around each other on the outside of the core."""
    r = 0.53 if side < 0 else 0.71
    points = []
    x = side * 1.08
    y = -6.17
    for h, step in [(low, side * 1.37), (high, -side * 1.37)]:
        for j in range(15):
            t = j / 14
            points.append((x + step * (0.5 - 0.5 * cos(t * pi)), y, h + t * 3.09))
        x += step
    points = [(side * 1.08, y, 9)] + points + [(side * 1.08, y, 61.2)]
    # A frame transported along a planar spline keeps the jacket circular.
    prev = None
    for i, p in enumerate(points):
        d = unit(sub(points[min(i + 1, len(points) - 1)], points[max(0, i - 1)]))
        if i in [0, 1, 15, 16, 30, 31]:
            d = (0, 0, 1)
        ring = []
        for j in range(24):
            a = pi * j / 12
            ring.append(add(p, (cos(a) * d[2] * r, r * sin(a), -cos(a) * d[0] * r)))
        if prev:
            for j in range(24):
                q(prev[j - 1], prev[j], ring[j], ring[j - 1], nickel, "alloy")
        prev = ring
    for h in [10.44, low - 0.22, low + 3.23, high - 0.29, high + 3.23, 60.57] + list(
        range(13, 60, 3)
    ):
        if low < h < low + 3.1 or high < h < high + 3.1:
            continue
        x = side * (2.45 if low < h < high else 1.08)
        heavy = h % 1 != 0 or h % 9 == 1
        cylinder(
            x,
            y,
            h,
            r + (0.108 if heavy else 0.027),
            0.19 if heavy else 0.056,
            oxide if heavy else steel,
            n=20,
            cap=heavy,
        )
        if heavy:
            cylinder(x, y, h + 0.147, r + 0.119, 0.042, bronze, n=20, cap=False)
            for j in range(7):
                a = (j - 3) * pi / 7
                cylinder(
                    x + sin(a) * (r + 0.06),
                    y - cos(a) * (r + 0.06),
                    h + 0.19,
                    0.046,
                    0.057,
                    steel,
                    n=6,
                )
    for z in [8.78, 61.13]:
        cylinder(side * 1.08, y, z, r + 0.19, 0.46, iron, n=24)
        box(side * 1.08, y + 1.29, z, r * 2, 2.6, 0.39, steel)


def power(center):
    with group(*center, 0):
        cylinder(0, 0, -7, 2.02, 14.8, dark, n=40)
        for i in range(12):
            with group(0, 0, 0, i * pi / 6):
                cylinder(0, -2, -5, 0.19, 12.8, oxide, n=10)
                box(0, -2.16, 0.18, 0.38, 0.05, 2.4, iron)
                for j in range(3):
                    panel(0, -2.194, 0.49 + j * 0.63, 0.25, 0.49, lamp, "pane", 1.8)
        for h in [-1.13, 4.9, 7.43]:
            cylinder(0, 0, h, 2.56, 0.38, steel, n=36)
            cylinder(0, 0, h + 0.32, 2.61, 0.062, bronze, n=36)
        # A flanged lower manifold is exposed when the cutaway lifts.
        cylinder(0, 0, 7.81, 2.47, 0.09, iron, n=40)
        for j in range(12):
            with group(0, 0, 0, j * pi / 6):
                cylinder(0, 1.67, 7.9, 0.39, 0.11, steel, n=12)
                cylinder(0, 1.67, 8.01, 0.32, 0.05, dark, n=12)
                for dx in [-0.16, 0, 0.16]:
                    box(dx, 1.67, 8.06, 0.054, 0.52, 0.052, bronze)
                cylinder(0, 2.28, 7.9, 0.089, 0.09, nickel, n=6)
        cylinder(0, 0, 7.9, 1.05, 0.22, steel, n=24)
        cylinder(0, 0, 8.12, 0.82, 0.04, lamp, "pane", 1.2, n=24)
        for dx in range(-3, 4):
            box(0.21 * dx, 0, 8.16, 0.064, 1.52, 0.08, iron)
        top = len(faces)
        cylinder(0, 0, 7.8, 2.82, 56.2, "413a36", n=40)
        for i in range(16):
            with group(0, 0, 0, i * pi / 8):
                cylinder(0, -2.82, 8, 0.27, 56, oxide if i % 3 else iron, n=10)
                cylinder(0.38, -2.84, 8, 0.11, 56, bronze, n=8)
        for j, h in enumerate([8.1, 25.23, 36.54, 49.2, 60.8]):
            r = 6.83 if j in [1, 2, 4] else 5.78
            cylinder(0, 0, h - 0.55, r, 0.55, iron, n=48)
            cylinder(0, 0, h - 0.14, r + 0.118, 0.13, steel, n=48)
            cylinder(0, 0, h, r - 0.49, 1.89, dark, n=48)
            cylinder(0, 0, h + 1.88, r - 0.22, 0.26, steel, n=48)
            for k in range(32):
                with group(0, 0, h, pi * k / 16):
                    w = (r - 0.47) * 0.191
                    panel(
                        0,
                        -r + 0.47,
                        0.31,
                        w * 0.91,
                        1.24,
                        local.choice(["ff9842", "ffbc65", "ffc673"]),
                        "pane",
                        local.choice([0.29, 0.8, 1.4, 2.2]),
                    )
                    box(0, -r + 0.433, 1.12, w, 0.054, 0.067, iron)
                    box(w * 0.5, -r + 0.44, 0.01, 0.094, 0.14, 1.88, iron)
                    box(0, -r + 0.13, 0, 0.069, 0.062, 0.88, steel)
                    beam(
                        (0, -r + 0.13, 0.87),
                        ((r - 0.13) * sin(pi / 16), -(r - 0.13) * cos(pi / 16), 0.87),
                        0.061,
                        0.062,
                        bronze,
                    )
                    if k % 2 == 0:
                        beam(
                            (0, -r + 0.11, -0.48), (0, -2.69, -2.66), 0.22, 0.21, steel
                        )
                    if k % 5 == 0:
                        light((0, -r - 0.46, 1), 5.3, 5)
        for i in range(8):
            with group(0, 0, 0, i * pi / 4):
                elbow_main(
                    0.45 if i % 2 else 0.54,
                    2.63 + i % 3 * 0.31,
                    4.1 + i % 3 * 1.7,
                    30.1 + (i * 7) % 20,
                )
                with group(0, 0, 0, 0.152):
                    cylinder(0, -3.2, 9, 0.136, 55, steel, n=8)
        for i in range(4):
            with group(0, 0, 0, pi / 16 * 2 + i * pi / 2):
                box(0, -5.17, 8, 1.54, 2.89, 56, oxide)
                for z in [11.3, 20.7, 29.31, 43, 56.66]:
                    box(0, -5.96, z, 1.82, 1.2, 0.28, iron)
                    for side in [-1, 1]:
                        light((side * 1.36, -6.3, z + 0.1), 9.4, 6, (1, 0.32, 0.09))
                with group(0, 0, 0, pi / 4):
                    siphon(-1, 12.27 + i * 2.8, 33.14 + i * 3.2)
                    siphon(1, 18.32 + i * 2.5, 41.59 + i * 3.6)
                    cylinder(0, -5.44, 9, 0.224, 54, oxide, n=12)
                    for z in [12, 22, 32, 42, 52, 62]:
                        box(0, -5.12, z, 5.57, 0.48, 0.34, iron)
                        panel(0, -5.74, z + 0.41, 0.26, 1.48, "ff750c", "pane", 2.64)
                for s in [-1, 1]:
                    box(0.79 * s, -6.68, 8, 0.18, 0.47, 56, iron)
                    cylinder(0.618 * s, -6.82, 8, 0.068, 56, nickel, n=8)
                for k in range(16):
                    box(0, -6.74, 8 + k * 3.55, 1.82, 0.45, 0.18, oxide)
                    if k % 3 == 0:
                        panel(0, -6.68, 8.4 + k * 3.55, 1.13, 1.38, lamp, "pane", 2)
                        for dx in [-0.27, 0.27]:
                            box(dx, -6.72, 8.4 + k * 3.55, 0.055, 0.15, 1.4, iron)
        for z, r in [(63, 6.61), (63.43, 6.2), (63.78, 5.43), (64.6, 4.08)]:
            cylinder(0, 0, z, r, 0.41, iron, n=48)
            cylinder(0, 0, z + 0.35, r + 0.04, 0.06, bronze, n=48)
        for i in range(12):
            with group(0, 0, 0, i * pi / 6):
                cylinder(0, 4.84, 64, 0.34, 0.57, steel, n=12)
                cylinder(0, 4.84, 64.57, 0.28, 0.05, dark, n=12)
                h = local.uniform(1.2, 4.3)
                cylinder(0, 2.37, 63, 0.32, h, steel, n=12)
                cylinder(0, 2.37, 63 + h, 0.37, 0.19, iron, n=12)
                if i % 3 == 0:
                    steam((0, 2.37, 63 + h), 1.18)
        cylinder(0, 0, 64, 1.98, 2.19, iron, n=32)
        cylinder(0, 0, 66.19, 1.61, 0.21, steel, n=32)
        cylinder(0, 0, 66.4, 0.16, 2.51, steel)
        cylinder(0, 0, 68.91, 0.23, 0.36, "ff2920", "pane", 8)
        column_decks()
        mark_section(top, 2)
        # Lift cars have their own draw ranges, so they can travel independently.
        for i in range(4):
            start = len(faces)
            with group(0, 0, 0, pi / 8 + i * pi / 2):
                box(0, -7.18, 0, 1.41, 0.76, 2.93, red)
                for x in [-0.435, 0, 0.435]:
                    panel(x, -7.567, 0.81, 0.35, 1.47, lamp, "pane", 5)
                for z in [0, 0.61, 2.29, 2.81]:
                    box(0, -7.18, z, 1.52, 0.88, 0.13, steel)
            mark_section(start, 4 + i)


def fittings(w, shop, market):
    # Letter slots, paste-ups, door numbers and electricity boxes.
    x = -w * 0.304
    box(x, -0.241, 0.69, 0.36, 0.036, 0.099, bronze)
    panel(x, -0.263, 0.72, 0.31, 0.035, dark)
    box(x, -0.264, 1.844, 0.31, 0.038, 0.127, iron)
    printed(x, -0.285, 1.852, 0.28, 0.112, local.randrange(8, 12))
    for h in [0.35, 1.53]:
        box(x + 0.469, -0.245, h, 0.16, 0.034, 0.065, bronze)
    if not market:
        printed(-0.74, -0.016, 0.89, 0.34, 0.62, local.randrange(8))
        printed(-0.69, -0.023, 0.63, 0.24, 0.34, local.randrange(8))
        if shop % 2 == 0:
            box(w * 0.379, -0.14, 1.08, 0.368, 0.26, 0.52, green)
            printed(w * 0.379, -0.28, 1.22, 0.32, 0.29, 13)
            valve_wheel(w * 0.415, -0.46, 0.69, 0.175)
    if market:
        for i in range(4):
            xx = (i - 1.5) * (w * 0.95 - 0.46) / 4
            box(xx, -1.95, 0.891, 0.281, 0.03, 0.129, oak)
            printed(xx, -1.97, 0.902, 0.255, 0.103, 12 + i)
        for h in [0.12, 0.66]:
            box(0, -1.935, h, w * 0.9, 0.06, 0.077, wood, "timber")
            for j in range(12):
                tube(
                    ((j - 5.5) * 0.39, -1.968, h + 0.036),
                    ((j - 5.5) * 0.39, -1.99, h + 0.036),
                    0.017,
                    steel,
                    n=6,
                )


def clockhall():
    whole = len(faces)
    with group(7.9, -8.86, 0, pi):
        box(0, 2.81, -4, 10.65, 7, 4, steel, "brick")
        box(0, 2.96, 0, 9.77, 5.91, 4.37, "64594a", "brick")
        for s in [-1, 1]:
            box(s * 4.69, 2.95, 0, 0.61, 6.17, 5.12, iron)
            box(s * 4.69, 2.95, 5.12, 0.81, 6.26, 0.19, nickel)
            for k in range(3):
                panel(
                    s * (2.43 + k * 0.61), -0.108, 1, 0.49, 2.19, "e6c274", "pane", 1.1
                )
            light((s * 2.63, -0.58, 2.4), 5.5, 6)
        panel(0, -0.096, 0, 3.85, 3.56, "e8c67c", "pane", 1.5)
        for i in range(-4, 5):
            box(i * 0.47, -0.139, 0, 0.068, 0.11, 3.54, iron)
        for h in [0.19, 2.57, 3.48, 4.27]:
            box(0, -0.135, h, 9.72, 0.26, 0.168, iron)

        def arch(i, y):
            return (4.49 * cos(i * pi / 24), y, 4.41 + 3.54 * sin(i * pi / 24))

        for i in range(24):
            a, b = arch(i, 0), arch(i + 1, 0)
            q((a[0], 0, 4.33), a, b, (b[0], 0, 4.33), "dcb468", "pane", 0.95)
            q(a, arch(i, 6), arch(i + 1, 6), b, steel, "pane", 0.052)
            for y in [0, 1.5, 3, 4.5, 6]:
                beam(arch(i, y), arch(i + 1, y), 0.133, 0.18, iron)
            beam(a, (a[0], 0, 4.34), 0.062, 0.08, iron)
            if i % 2 == 0:
                beam(a, arch(i, 6), 0.084, 0.084, steel)
        dial(0, -0.32, 5.9, 1.22)
        box(0, -0.12, 4.4, 1.0, 0.2, 0.36, stone, "ashlar")
        for i in range(7):
            box((i - 3) * 1.5, -0.69, -4, 0.49, 0.62, 4, iron)
        # A quay with waiting benches, station canopy and cast-iron fence.
        box(0, -0.94, -0.33, 10.73, 1.89, 0.33, steel, "paving")
        box(0, -1.14, 3.47, 9.74, 2.3, 0.14, green, "tin")
        box(0, -2.29, 3.39, 9.79, 0.09, 0.22, bronze)
        sign(0, -2.32, 3, 3.17, 0.61, 12, 0.8)
        rail((-5.28, -1.83), (5.28, -1.83), 0, 9)
        for dx in [-4.53, -2, 2, 4.53]:
            cylinder(dx, -1.64, 0, 0.086, 3.47, iron)
            for z in [0, 0.29, 3.09, 3.31]:
                cylinder(dx, -1.64, z, 0.147, 0.16, bronze)
            light((dx, -1.52, 2.89), 5.9, 5)
            box(dx, -1.73, 2.81, 0.28, 0.36, 0.3, lamp, "pane", 6)
            beam((dx, -1.65, 2.27), (dx, -0.43, 3.43), 0.09, 0.09, steel)
        for dx in [-3.22, 3.22]:
            for j in range(4):
                box(dx, -0.52 + j * 0.108, 0.49, 1.7, 0.096, 0.071, wood, "timber")
            for s in [-1, 1]:
                box(dx + s * 0.62, -0.42, 0.01, 0.12, 0.47, 0.49, iron)
        for i in [-4, 4]:
            lantern(i, -0.42, 0, 5, True)
    mark_building(whole)


def column_decks():
    """Three ring platforms around the column, joined by helical stairs. The
    bridges land here and the Rookery backs on to them."""
    high = CROWN + 2 * STOREY
    lifts = [pi / 8 + i * pi / 2 + pi for i in range(4)]
    climb, risers, rest = 0.76, 28, 0.12
    first = [x + 0.15 for x in AXES[1::2]]
    second = [x + 0.15 for x in AXES[::2]]
    decks = (
        (SKYWAY, AXES[1::2], []),
        (CROWN, AXES[::2], [(x + 0.24, x + climb) for x in first]),
        (high, AXES[1::2], [(x + climb + rest + 0.36, x + 2 * climb + rest) for x in second]),
    )
    for level, spokes, holes in decks:
        sector(7.9, 9.3, level, 0, 2 * pi, 72, "8f897e", "flagstone")
        sector(7.9, 9.3, level - 0.4, 0, 2 * pi, 72, iron, "iron", flip=True)
        walk_ring(8.25, 9.35, level)
        arcs = [(0, 2 * pi)]
        if holes:
            arcs = [(a[1], b[0]) for a, b in zip(holes, holes[1:] + [(holes[0][0] + 2 * pi, 0)])]
            for lo, hi in holes:
                # Guard the opening over the stair.
                balustrade_ring(9.32, level, lo, hi, False)
                l, r = polar(9.32, lo), polar(10.55, lo)
                balustrade((*l, level), (*r, level), 1, False)
        for a0, a1 in arcs:
            n = max(6, round((a1 - a0) * 11))
            sector(9.3, 10.6, level, a0, a1, n, "8f897e", "flagstone")
            sector(9.3, 10.6, level - 0.4, a0, a1, n, iron, "iron", flip=True)
            walk_ring(9.2, 10.25, level, a0 + 0.02, a1 - (0.02 if a1 < 6 or holes else 0))
        kerb(10.6, 10.72, level - 0.45, 0.5, 0, 2 * pi, 72, stone, "ashlar")
        kerb(7.8, 7.92, level - 0.4, 0.44, 0, 2 * pi, 72, steel, "iron")
        for x in spokes:
            # One plot in five stays open as a lookout.
            balustrade_ring(10.6, level, x + pi / 3 - 0.19, x + pi / 3 + 0.19)
            for s in (-1, 1):
                newel(*polar(10.62, x + s * 0.15), level, lamp=True)
        balustrade_ring(7.95, level, 0, 2 * pi, False)
        for i in range(24):
            a = (i + 0.5) * pi / 12
            # Under an opening a bracket carries the inner walk only, so the
            # stair that comes up there has its headroom.
            open_ = any((a - lo + 0.1) % (2 * pi) < hi - lo + 0.13 for lo, hi in holes)
            with group(0, 0, level, a):
                beam((0, 9.14 if open_ else 10.5, -0.45), (0, 3.0, -3.4), 0.2, 0.24, steel)
                if i % 4 == 0:
                    box(0, 8.7 if open_ else 9.0, -0.47, 0.3, 0.9, 0.06, "e6e2ac", "pane", 4)
                    light((0, 9.0, -0.7), 6, 7, size=0.4)
        for x in lifts:
            with group(0, 0, level, x):
                for s in (-1, 1):
                    box(s * 0.95, 7.86, 0, 0.14, 0.16, 2.9, silver, "chrome")
                box(0, 7.86, 2.75, 2.05, 0.2, 0.32, stone, "ashlar")
                address("Column lift", {SKYWAY: "The Skyway", CROWN: "High bridges"}.get(level, "The Rookery"), 0, 8.7)
    for x in first:
        arc_flight(9.42, 10.46, x, x + climb, SKYWAY, CROWN, risers, solid=False, underside=True)
    for x in second:
        half = CROWN + STOREY
        arc_flight(9.42, 10.46, x, x + climb, CROWN, half, risers, solid=False, underside=True)
        lo, hi = x + climb, x + climb + rest
        sector(9.34, 10.54, half, lo, hi, 2, "8f897e", "flagstone")
        sector(9.34, 10.54, half - 0.3, lo, hi, 2, iron, "iron", flip=True)
        walk_ring(9.66, 10.22, half, lo - 0.02, hi + 0.02)
        for r in (9.34, 10.54):
            balustrade_ring(r, half, lo, hi, False)
        arc_flight(9.42, 10.46, hi, hi + climb, half, high, risers, solid=False, underside=True)


def waterfront():
    clockhall()
    for x, y, angle in [(2.35, -1.58, pi / 2), (13.36, -1.58, -pi / 2)]:
        with group(x, y, 0, angle):
            box(0, 0.51, -5, 13.35, 1, 4.46, iron, "brick")
            for i in range(-2, 3):
                xx = i * 2.61
                box(xx, -0.09, -3, 0.43, 0.4, 2.52, steel)
                if i % 2:
                    tube((xx, 0, -1.05), (xx, -0.48, -1.05), 0.32, bronze, n=16)
                    tube((xx, -0.48, -1.05), (xx, -0.502, -1.05), 0.26, dark, n=16)
                    outfalls.append(
                        [
                            *world((xx, -0.51, -1.05)),
                            *sub(world((0, -1, 0)), world((0, 0, 0)))[:2],
                        ]
                    )
                box(xx, -0.32, -0.592, 0.34, 0.23, 0.165, lamp, "pane", 5.4)
                light((xx, -0.54, -0.75), 3, 5)
    for x, y, h in [(2.21, 4.81, 0), (13.52, 8.9, 0), (2.26, 14.76, -2.1)]:
        with group(x, y, h):
            for j in range(4):
                with group(0, 0, 0, j * pi / 2):
                    tube((0, -0.13, 0.32), (0, -0.17, 0.32), 0.027, bronze, n=6)
    for x, y, z in [
        (3.1, 3.5, -1),
        (12.69, 1, -1),
        (6, -7, -1),
        (12, 11, -1.9),
        (-14, -7, -2),
    ]:
        light((x, y, z), 2.6, 6, (0.3, 0.62, 0.4))
    for y in [i * 0.73 - 9 for i in range(26)]:
        for x in [-1.47, 0.04]:
            box(x, y, 0.014, 0.159, 0.093, 0.018, iron)
            for dx in [-0.059, 0.059]:
                cylinder(x + dx, y, 0.032, 0.021, 0.017, steel, n=6)
    for x, y, z, angle in [
        (3.1, 3.54, 0, -pi / 2),
        (12.64, 10.7, 0, pi / 2),
        (8.52, 20, -2.1, -pi / 2),
    ]:
        with group(x, y, z, angle):
            box(0, -0.3, 1.42, 0.65, 0.25, 0.8, green)
            printed(0, -0.432, 1.53, 0.53, 0.55, 13)
            valve_wheel(0, -0.44, 1, 0.31)
