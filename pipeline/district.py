"""Market walk, bridge, stair and lower court. Buildings outside the route use simpler shells."""

import sys
from towers import skyline
from gardens import terraces
from ward import *
from works import power, waterfront
from warrens import inner_city
from survey import climb, hang, survey, tram_path


def deck(x1, y1, x2, y2, z=0):
    w = x2 - x1
    d = y2 - y1
    x = x1 + w / 2
    y = y1 + d / 2
    box(x, y, z - 0.51, w, d, 0.48, iron)
    q(
        (x1, y1, z),
        (x2, y1, z),
        (x2, y2, z),
        (x1, y2, z),
        "91867a",
        "paving",
        0,
        (x1, y1, w, d),
    )
    for xx in (x1, x2):
        box(xx, y, z - 0.76, 0.22, d, 0.74, iron)
        box(xx, y, z - 0.17, 0.29, d, 0.18, steel)
    for yy in (y1, y2):
        box(x, yy, z - 0.59, w, 0.24, 0.56, iron)


def stair():
    for i in range(14):
        y = 10 + i * 0.32
        z = -0.15 * (i + 1)
        box(-1.6, y + 0.16, z - 0.24, 8, 0.325, 0.24, "918579", "render")
        box(-1.6, y + 0.024, z - 0.069, 8, 0.057, 0.081, steel)
        for x in (-3.83, 2.26):
            if i % 3 == 0:
                box(x, y, z, 0.089, 0.089, 1.15, iron)
    for x in (-3.83, 2.26):
        for h in (0.23, 0.61, 1):
            beam(
                (x, 10, h),
                (x, 14.48, h - 2.1),
                0.074,
                0.075,
                bronze if h == 1 else iron,
            )
        beam((x, 9.93, -0.19), (x, 14.64, -2.41), 0.28, 0.48, iron)


def overhead():
    """The Lid above street view: riveted dome ribs, coffers and work lamps."""
    with group(*CENTER, 0):
        drum(77.2, 17.8, 50, 0, 2 * pi, 96, "4a4744", "iron")
        for i in range(24):
            with group(0, 0, 0, i * pi / 12):
                box(0, 76.6, 17.5, 1.2, 1.4, 50, "57534d", "ashlar")
                last = (0, 76, 58)
                for k in range(1, 9):
                    t = k / 8
                    here = (0, 76 * (1 - t) + 6 * t, 58 + 11 * sin(t * pi / 2))
                    beam(last, here, 1.2, 2.2, iron)
                    last = here
                for z in (26, 38, 50):
                    box(0, 75.7, z, 0.7, 0.4, 1.0, amber, "pane", 5)
        for r, z in ((62, 62.6), (46, 66), (28, 68.4), (14, 69)):
            for i in range(48):
                a, b = polar(r, i * pi / 24), polar(r, (i + 1) * pi / 24)
                beam((*a, z), (*b, z), 0.9, 1.3, steel)
        sector(5, 77, 70.6, 0, 2 * pi, 48, "3f3d3a", "iron", flip=True)


def build():
    # Housing frontages
    with group(-5.05, -6.7, 0, pi / 2):
        row(4, [14, -1, 15, 0], [2], 6)
    with group(0.13, -9, 0, pi):
        row(2, [2, -1], levels=5)
    with group(17.56, 18.7, 0, -pi / 2):
        row(6, [6, -1, 4, 5, -1, 12], [3], 6)
    with group(-13.2, 23, -2.1):
        row(5, [-1, 0, 1, 3, -1], [2], 5)
    with group(-7.8, 14.65, -2.1, pi):
        row(2, [15, 7], levels=4)
    box(-6.46, 13.1, -3, 3.68, 3.06, 10, "796553", "brick")
    with group(-4.56, 13.24, -1.38, pi / 2):
        for height in [0, 3.4, 6.8]:
            windows(0, height, 1.88, 1.24, 0.5)
        for x in (-1.23, 1.19):
            cylinder(x, -0.08, -1, 0.104, 9.44, iron)
    box(-4.58, 10.56, -2.75, 1.85, 3.1, 2.71, "665752", "brick")

    # Playable surfaces
    deck(-5.6, -9.4, 2.4, 10)
    deck(2.4, 5, 13.3, 8.6)
    deck(13.3, -10, 18, 21)
    deck(-16, 14.48, 8, 23.55, -2.1)
    stair()
    # The clock hall quay joins both streets at their southern ends.
    for a, b, n in [(-9.4, -8.75, 1), (-6.95, 5, 6), (8.6, 10, 1)]:
        rail((2.27, a), (2.27, b), 0, n)
    for a, b, n in [(-10, -8.75, 1), (-6.95, 5, 6), (8.6, 21, 7)]:
        rail((13.46, a), (13.46, b), 0, n)
    for y in [-10, 21]:
        rail((13.46, y), (13.95, y), 0, 1)
        rail((17.3, y), (17.55, y), 0, 1)
    for y in [5.12, 8.48]:
        rail((2.31, y), (13.45, y), 0, 8)
        for x in (2.34, 13.4):
            box(x, y, -16, 0.54, 0.53, 15.6, iron)
            beam((x, y, -3.2), (x + (3 if x < 5 else -3), y, -0.54), 0.33, 0.28, iron)
    rail((8, 14.58), (8, 23), -2.1, 6)
    rail((2.26, 14.58), (8, 14.58), -2.1, 4)
    for x, y, z in [
        (2.21, -6, 0),
        (2.21, 4.81, 0),
        (2.21, 9.78, 0),
        (13.52, 8.9, 0),
        (13.52, -1, 0),
        (13.52, 18, 0),
        (2.26, 14.76, -2.1),
        (7.8, 20, -2.1),
        (-9.2, 16.1, -2.1),
    ]:
        lantern(x, y, z, 6.1, True)
    for x, y in [
        (-3.5, -4),
        (-2.36, 7.84),
        (2.43, 7.6),
        (3.12, 21.9),
        (-8.4, 16.4),
        (14.3, 2.7),
        (16.4, 17),
    ]:
        with group(x, y, 0 if x > -4 and y < 20 else -2.1, rand(-0.24, 0.24)):
            barrel(0, 0, 0)
            crate(0.12, -0.7, 0)
            block(0.12, -0.71, 0.72, 0.61)
            if random() < 0.6:
                crate(0.16, -0.69, 0.56, 0.58, 0.48, 0.49)
    # Grated gutters along both sides of Market Walk
    for x in [-3.08, 1.77]:
        box(x, 0.35, 0, 0.22, 19.24, 0.021, dark)
        for i in range(170):
            box(x, i * 0.111 - 9.2, 0.02, 0.202, 0.049, 0.012, steel)

    # The central tap and its ring galleries
    power(CENTER)
    waterfront()
    city_wall()
    perimeter()
    for x in (-3, 13.7):
        for y in (-7, 13):
            cylinder(x, y, -20, 0.34, 19, iron, n=12)

    # Clear floors of the old quarter.
    walk(-4.7, -8.6, 2.0, 10.2, 0)
    walk(-3.5, 10, 1.96, 14.5, 0, -2.1)
    walk(1.7, 5.4, 14, 8.2, 0)
    walk(13.75, -9.8, 17.2, 20.8, 0)
    walk(-15.8, 14.4, 7.65, 22.7, -2.1)
    walk(1.6, -8.7, 14.2, -7.05, 0)
    address("Market Walk", "Old quarter", -1.2, 1.0)
    address("Clock Hall", "Old quarter", 7.9, -7.6)
    address("Wash Row", "Old quarter", 15.6, 8.0)
    address("Lower Court", "Old quarter", 0, 18.0, -2.1)
    utilities()
    galleria()
    inner_city()
    skyline()
    terraces()
    street_only = len(faces)
    overhead()
    cutoff = len(faces)
    # Droppers and sagging power lines, well above the route
    for a, b, z, s in [
        (-4, 15, 10, 2),
        (6, 3, 7, 2.25),
        (8, 3, 7.4, 2.38),
        (12, 19, 12, 3.6),
        (-4, -8, 7, 2),
        (14, 12, 8, 2),
    ]:
        wire((-5.1, a, z), (17.5, b, z + 1), s)
    wire((-5, 7.2, 5.85), (2.28, 9.79, 3.03), 0.81, bulbs=True)
    wire((-4.8, 16, 3), (7.88, 20, 0.91), 0.89, bulbs=True)
    wire((-5, 2.3, 7.77), (17.5, 4.5, 9.86), 1.72, laundry=True)
    for i in range(8):
        wire(
            (rand(-5, 6), -10, rand(6, 10)), (rand(1, 12), 22, rand(7, 11)), rand(1, 3)
        )
    for x, y, z, r in [
        (3, 13, -3, 1.6),
        (11, 5, -4, 1.7),
        (6, 23, -2, 1.7),
        (-3.14, 8.97, 0.1, 0.55),
        (13, 16, -1, 1),
        (-11, 21, -2, 0.74),
        (8, 26, 8, 2.4),
        (4, -8, -1, 1.3),
    ]:
        steam((x, y, z), r)
    # Freestanding risers and the insulated distribution mains.
    for x, y, z in [
        (3.12, 3.27, 0),
        (12.62, 10.46, 0),
        (8.54, 20, -2.1),
        (12.6, -3, 0),
    ]:
        for j in range(3):
            with group(x, y + j * 0.47, z):
                cylinder(0, 0, -9, 0.21 - j * 0.04, 17, green if j == 0 else iron, n=14)
                for h in [-4, -0.45, 0.38, 3.61, 6.8, 7.88]:
                    cylinder(0, 0, h, 0.258 - j * 0.04, 0.14, steel, n=14)
                    cylinder(0, 0, h + 0.045, 0.267 - j * 0.04, 0.035, bronze, n=14)
        for h in [0, 3.56, 7]:
            box(x, y + 0.47, h, 0.57, 1.53, 0.11, iron)
    for x in (2.52, 13.21):
        for z in (-0.41, -0.82, -1.12):
            tube((x, -9, z), (x, 10, z), 0.138, steel if z == -0.41 else iron, n=12)
    for y in (4.97, 8.65):
        tube((2.36, y, -0.56), (13.32, y, -0.56), 0.16, green, n=14)
        for x in range(3, 14):
            tube((x, y, -0.56), (x + 0.095, y, -0.56), 0.19, steel, n=12)
    for y in (-8.97, 20.8):
        with group(15.52, y, 0, pi if y < 0 else 0):
            for i in [-0.78, 0.78]:
                crate(i, 0, 0)
                block(i, 0, 0.76, 0.62)
    wire((-5, 8.8, 9.1), (16, 12, 5.4), 1.25, laundry=True)
    wire((-5, 18.5, 4.2), (7.7, 22.9, 2.56), 0.82, laundry=True)
    wire((2.25, 4.8, 2.99), (13.51, 8.91, 2.99), 0.41, bulbs=True)
    for x in [-3.3, 0.46]:
        cylinder(x, -8.57, 0, 0.146, 9, iron)
        block(x, -8.57, 0.33, 0.33)
    for x, y, z, yaw in [
        (-3.54, -1.46, 0, pi / 2),
        (-3.8, 8.66, 0, pi / 2),
        (-13.3, 21.9, -2.1, 0),
        (16.34, 10.77, 0, -pi / 2),
    ]:
        with group(x, y, z, yaw):
            crate(0.03, 0.22, 0)
            crate(0.03, 0.24, 0.57, 0.55, 0.5, 0.43)
            crate(-0.87, 0.16, 0, 0.86, 0.6, 0.42)
            block(-0.4, 0.16, 1.63, 0.7)
    # Small stone fragments and scraps blown to the edges of the road.
    for i in range(560):
        x, y, z = choice(
            [
                (-2.62, rand(-8, 9), 0),
                (1.66, rand(-8, 4.6), 0),
                (14.14, rand(-8, 20), 0),
                (rand(-14, 7), 20.6, -2.1),
            ]
        )
        with group(
            x + rand(-0.69, 0.72), y + rand(-0.32, 0.3), z + 0.006, rand(-pi, pi)
        ):
            w = rand(0.009, 0.064)
            if i % 10:
                box(
                    0,
                    0,
                    0,
                    w,
                    w * 1.55,
                    w * 0.36,
                    choice([iron, oak, "85817b"]),
                    "render",
                )
            else:
                q(
                    (0, 0, 0.001),
                    (0.13, 0, 0.004),
                    (0.145, 0.18, 0.015),
                    (0, 0.2, 0.003),
                    "bc9c75",
                    "canvas",
                )
    hang()
    faces.extend(faces[street_only:cutoff])
    del faces[street_only:cutoff]
    for section in sections + buildings:
        assert section[0] < street_only
    return cutoff - street_only


def main():
    lids = build()
    lost, orphans, _ = survey()
    if lost or orphans:
        raise SystemExit(f"Unreachable: {lost[:12]} {orphans[:12]}")
    line = tram_path(TRACK, RAILS, PROMENADE)
    if line:
        raise SystemExit(f"The tram line is not clear: {line}")
    stairs = climb()
    if stairs:
        raise SystemExit("\n".join(["Nobody gets up here without trouble:", *stairs]))
    pack(lids, int(sys.argv[1]) if len(sys.argv) > 1 else 48)


if __name__ == "__main__":
    main()
