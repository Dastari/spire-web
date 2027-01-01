"""The Warrens: housing stacked through the middle of the city.

A ring of streets stands on the tenements, houses crowd both sides of every
high bridge, more hang around the power column, and a few blocks stand on
piles in the canal. Each street is level, and stairs or lifts join them all."""

from towers import *
from math import tan
from ward import rooftop, service_entry, STILTS

HIGH = CROWN + 2 * STOREY
PLOT = pi / 24  # 48 plots around the ring
INNER, KERB0, SPLIT, KERB1, OUTER = 32.4, 35.4, 36.92, 38.8, 41.8
LOOKS = [
    ("7a4838", "brick", PAIR), ("8a806f", "render", CASEMENT), ("5c463c", "brick", SASH),
    ("6b6b64", "ashlar", PAIR), ("52605a", "tin", CASEMENT), ("6f5142", "brick", ARCH),
    ("8d7c64", "render", SASH), ("4f4a46", "brick", TRIPLE), ("7d7364", "ashlar", CASEMENT),
]
SPILL = (1, 0.55, 0.22)
BRIDGES = ["Tallow Bridge", "Cinder Bridge", "Permit Bridge", "Ration Bridge", "Siren Bridge", "Curfew Bridge"]


shop_fronts = []


def shop_label(x, seed):
    # Allocate enamel plates by sightline, including across the street.
    p = world((x, 0, 2.5))
    nearby = {label for pos, label in shop_fronts if length(sub(p, pos)) < 12}
    trades = (0, 1, 2, 4, 5, 6, 7, 9, 10, 11, 14, 15)
    label = next((trades[(seed + i) % len(trades)] for i in range(len(trades))
                  if trades[(seed + i) % len(trades)] not in nearby), trades[seed % len(trades)])
    shop_fronts.append((p, label))
    return label


def dwelling(k, w, d, floors, ground=FLOOR, shop=False, door_on=True, roof=True, ends="lr", juts=True):
    """A narrow house. Its street front faces -Y and its floor is at zero.
    Without `juts` nothing stands out over the street, where a stair climbs past."""
    paint_, cover, look = LOOKS[k * 5 % len(LOOKS)]
    code = look + WALL[cover] + FLATS
    dice = Random(k * 7919 + 13)
    upper = (floors - 1) * FLOOR
    top = ground + upper
    trim = dice.choice([stone, "5d564d", "766d60"])
    nx = max(1, round(w / 1.9))
    side = -1 if k % 2 else 1
    # Street front, ground floor.
    panel(0, 0, 0, w, min(ground, FLOOR), "5a4a40" if shop else paint_, "brick" if shop or cover == "tin" else cover)
    if ground > FLOOR:
        glazing(0, 0, FLOOR, w, ground - FLOOR, nx + 1, 1, SLOT + WALL[cover] + FLATS, paint_)
    if door_on:
        with group(side * (w / 2 - 0.86), 0, 0):
            service_entry(k, dice.choice(paint))
            light((0, -0.62, 2.35), 4.2, 5.6, size=0.14)
    span = w - (2.0 if door_on else 0.7)
    x = -side * (w - span) / 2 + side * 0.25 if door_on else 0
    if shop:
        box(x, -0.05, 0, span, 0.14, 0.62, dice.choice(["3a2a24", "2f3a37", "431f1a"]), "timber", skip="bu")
        glazing(x, -0.03, 0.62, span - 0.1, 1.72, max(1, round(span / 1.5)), 1, GLASS + SHOPS, "ffffff", dice.choice([0.5, 0.8, 1.1]))
        for i in range(3):
            box(x + (i - 1) * (span - 0.1) / 2, -0.06, 0.62, 0.07, 0.1, 1.72, iron, skip="bu")
        light((x, -0.62, 1.5), 2.2, 4.6, SPILL, 0.5)
        pick = dice.randrange(6)
        if pick == 0:
            tubes(x, -0.2, 2.52, WORDS[k % len(WORDS)], 0.36, k // 2, faulty=False)
        else:
            sign(x, -0.12, 2.44, min(span, 2.5), 0.46, shop_label(x, dice.randrange(16)), 0.3)
        if pick in (1, 2):
            awning(span, 1.0, dice.choice(cloth), 2.42)
    else:
        with_light = dice.random() < 0.5
        windows(x, 0.85, min(1.7, span - 0.3), 1.35, 0.9 if with_light else 0, False)
        if with_light:
            light((x, -0.5, 1.5), 1.5, 4.4, SPILL, 0.4)
    sill = 0.62 if shop else 0.85
    width = span if shop else min(1.7, span - 0.3)
    box(x, -0.138, sill - 0.105, width + 0.21, 0.32, 0.095, trim, "ashlar", skip="b")
    box(x, -0.095, 2.35 if shop else 2.22, width + 0.19, 0.23, 0.074, iron, skip="b")
    # Everything above it, drawn by the facade shader in one face.
    if upper:
        glazing(0, 0, ground, w, upper, nx, floors - 1, code, paint_)
    for s in (-1, 1):
        box(s * (w / 2 - 0.08), -0.07, 0, 0.18, 0.16, top, trim, "ashlar", skip="bu")
    for f in range(floors):
        box(0, -0.07, ground + f * FLOOR - 0.12, w, 0.15, 0.15, trim, "ashlar", skip="blr")
    # Things people have bolted on since.
    if floors > 1:
        what = dice.randrange(5)
        bx = -side * w * 0.17
        if not juts:
            pass
        elif what == 0:
            tall = min(floors - 1, 1 + dice.randrange(3)) * FLOOR
            box(bx, -0.38, ground + 0.18, 1.7, 0.76, tall - 0.36, dice.choice([oak, "5b4a3e", "6f6a5f"]), "timber", skip="b")
            glazing(bx, -0.766, ground + 0.5, 1.5, tall - 0.95, 2, max(1, round(tall / FLOOR)), CASEMENT + WALL["tin"] + FLATS, "59605c")
            box(bx, -0.4, ground + tall - 0.18, 1.9, 0.92, 0.1, iron, "tin", skip="b")
        elif what in (1, 2):
            for f in range(min(floors - 1, what)):
                z = ground + f * FLOOR
                box(0, -0.5, z, w - 0.3, 1.0, 0.08, iron)
                rail((-w / 2 + 0.18, -0.96), (w / 2 - 0.18, -0.96), z + 0.08, 3)
                for s in (-1, 1):
                    beam((s * w * 0.4, -0.92, z), (s * w * 0.4, 0, z - 0.7), 0.06, 0.08, steel)
                if dice.random() < 0.4:
                    with group(0, 0, z):
                        wire((-w * 0.44, -1.0, 2.2), (w * 0.44, -1.0, 2.24), 0.12, laundry=True)
        elif what == 3:
            for f in range(floors - 1):
                if dice.random() < 0.7:
                    box(dice.uniform(-0.3, 0.3) * w, -0.22, ground + f * FLOOR + 0.12, 0.72, 0.4, 0.46, "6b6e6c", "tin", skip="b")
    px = side * (w / 2 - 0.26)
    cylinder(px, -0.17, 0, 0.055, top, dice.choice([steel, oxide, iron]), "iron", n=6, cap=False)
    # Rear and party walls.
    with group(0, d, 0, pi):
        glazing(0, 0, 0, w, top, nx, max(1, round(top / FLOOR)), code, paint_)
        for f in range(1, floors):
            box(0, -0.05, ground + (f - 1) * FLOOR, w, 0.12, 0.14, trim, "ashlar", skip="blr")
        if k % 3 == 0:
            cylinder(w * 0.3, -0.14, 0, 0.08, top, oxide, "iron", n=6, cap=False)
        if k % 4 == 1 and floors > 1:
            box(-w * 0.2, -0.42, FLOOR, 1.5, 0.84, 2.3, oak, "timber", skip="b")
            glazing(-w * 0.2, -0.846, FLOOR + 0.6, 1.25, 1.2, 2, 1, GLASS + FLATS, "ffffff", dice.choice([0, 0.7, 1]))
            for s in (-1, 1):
                beam((-w * 0.2 + s * 0.6, -0.8, FLOOR), (-w * 0.2 + s * 0.6, 0, FLOOR - 0.8), 0.08, 0.08, iron)
    for s, letter in ((-1, "l"), (1, "r")):
        if letter in ends:
            with group(s * w / 2, d / 2, 0, s * pi / 2):
                if floors > 1 and k % 2:
                    glazing(0, 0, 0, d, top, max(1, round(d / 2.4)), max(1, round(top / FLOOR)), code, paint_)
                else:
                    panel(0, 0, 0, d, top, paint_, cover)
    if roof:
        q((-w / 2, 0, top), (w / 2, 0, top), (w / 2, d, top), (-w / 2, d, top), "4b4a47", "tin")
        rooftop(0, d / 2, top, w, d)
        if k % 7 == 2:
            tank(-side * w * 0.18, d * 0.6, top + 0.3, 0.8)
        elif k % 5 == 1:
            chimney(side * w * 0.3, d * 0.75, top, 2.6, 0.3)
        elif k % 11 == 4:
            for j in range(4):
                beam((-0.5 + j * 0.07, d * 0.6, top + 1.2 + j * 0.4), (0.5 - j * 0.07, d * 0.6, top + 1.2 + j * 0.4), 0.02, 0.02, silver, "chrome")
            cylinder(0, d * 0.6, top + 0.2, 0.03, 3, iron, n=6)
    return top


def near_axis(a, which):
    return min(abs((a - x + pi) % (2 * pi) - pi) for x in which)


ODD, EVEN = AXES[1::2], AXES[::2]
GOING = 30 * TREAD / 36.3
LAND = 2.0 / 36.3
# One stair up from the arcade in each sector that follows an odd axis, and one
# long stair to the High Row in each sector that follows an even axis.
LOW_FOOT = [x + 0.16 for x in ODD]
TOP_HEAD = [x + pi / 3 - 3 * PLOT for x in EVEN]
TOP_FOOT = [x - 2 * GOING - LAND for x in TOP_HEAD]


def spread(a0, a1, holes):
    """The parts of an arc left between holes, as (start, end) pairs."""
    out, at = [], a0
    for lo, hi in sorted(holes):
        if hi <= at or lo >= a1:
            continue
        if lo > at:
            out.append((at, lo))
        at = max(at, hi)
    if at < a1:
        out.append((at, a1))
    return out


def deck_ring(z, a0, a1, holes, paint_, tex, soffit="relief"):
    """Floor plate of one level, open over the stairs that rise through it."""
    for r0, r1 in ((INNER, SPLIT), (SPLIT, OUTER)):
        cuts = spread(a0, a1, holes) if r0 == INNER else [(a0, a1)]
        for lo, hi in cuts:
            n = max(1, round((hi - lo) / 0.0436))
            sector(r0, r1, z, lo, hi, n, paint_, tex, 3)
            sector(r0, r1, z - 0.42, lo, hi, n, "4f4a43", soffit, 2, flip=True)
    for lo, hi in holes:
        n = max(1, round((hi - lo) / 0.0436))
        sector(INNER, KERB0 + 0.1, z, lo, hi, n, paint_, tex, 3)
        sector(INNER, KERB0 + 0.1, z - 0.42, lo, hi, n, "4f4a43", soffit, 2, flip=True)
        drum(KERB0 + 0.1, z - 0.42, 0.42, lo, hi, n, iron, "iron", inward=False)
        drum(SPLIT, z - 0.42, 0.42, lo, hi, n, iron, "iron")
    n = max(2, round((a1 - a0) / 0.0436))
    for r, inward in ((INNER, True), (OUTER, False)):
        drum(r, z - 0.42, 0.42, a0, a1, n, stone, "ashlar", inward)
        o = r - 0.1 if inward else r + 0.1
        kerb(min(r, o), max(r, o), z - 0.62, 0.3, a0, a1, n, iron, "iron")


def plot(j, z, row, floors, **kw):
    """A house on the inner (0) or outer (1) side of a ring street."""
    a = (j + 0.5) * PLOT
    with group(0, 0, z, a):
        if row:
            w = 2 * KERB1 * tan(PLOT / 2) - 0.06
            with group(0, KERB1, 0):
                height = dwelling(j * 2 + round(z), w, OUTER - KERB1, floors, **kw)
        else:
            w = 2 * INNER * tan(PLOT / 2) - 0.02
            with group(0, KERB0, 0, pi):
                height = dwelling(j * 2 + 1 + round(z), w, KERB0 - INNER, floors, **kw)
    if not row:
        # Party pier, closing the wedge between neighbours on the street side.
        with group(0, 0, z, j * PLOT):
            box(0, KERB0 - 0.16, 0, 0.52, 0.42, height if kw.get("roof", True) else min(height, 9.6), "57504a", "brick", skip="u")
    return height


def plaza(z, a, bridge_in, bridge_out, half=PLOT):
    """The open crossing where a bridge meets the ring."""
    walk_ring(INNER + 0.4, OUTER - 0.4, z, a - half + 0.018, a + half - 0.018)
    for r, through in ((INNER + 0.06, bridge_in), (OUTER - 0.06, bridge_out)):
        gap = 1.42 / r if through else 0
        if through:
            balustrade_ring(r, z, a - half, a - gap)
            balustrade_ring(r, z, a + gap, a + half)
        else:
            balustrade_ring(r, z, a - half, a + half)


def warrens():
    with around(0):
        numbers = {}

        def number(street, y=-1.0):
            numbers[street] = numbers.get(street, 0) + 1
            address(f"{numbers[street]} {street}", {"Warren Arcade": "The Warrens", "Crown Row": "Crown Row", "High Row": "The High Row"}[street], 0, y)

        def house(j, z, row, floors, street, **kw):
            start = len(faces)
            top = plot(j, z, row, floors, **kw)
            if kw.get("door_on", True):
                with group(0, 0, z, (j + 0.5) * PLOT):
                    with group(0, KERB1 if row else KERB0, 0, 0 if row else pi):
                        number(street)
            mark_section(start, 1)
            mark_building(start)
            return top

        low_open = [(x + 0.44 * GOING, x + GOING) for x in LOW_FOOT]
        for k in range(12):
            a0, a1 = k * pi / 6, (k + 1) * pi / 6
            for z, holes, paint_, tex in (
                (SKYWAY, [], "8f897e", "flagstone"),
                (CROWN, low_open, "858078", "setts"),
            ):
                start = len(faces)
                inside = [(max(lo, a0), min(hi, a1)) for lo, hi in holes if hi > a0 + 1e-6 and lo < a1 - 1e-6]
                deck_ring(z, a0, a1, inside, paint_, tex)
                mark_section(start, 2)
        # ------------------------------------------------ the covered arcade
        for a in ODD:
            plaza(SKYWAY, a, True, True)
        walk_ring(SPLIT + 0.2, KERB1 - 0.3, SKYWAY)
        ring = [x % (2 * pi) for x in LOW_FOOT]
        for lo, hi in spread(0, 2 * pi, [(x + 0.01, x + 0.52 * GOING) for x in ring]):
            walk_ring(KERB0 + 0.35, SPLIT + 0.25, SKYWAY, lo, hi)
        for lo, hi in spread(0, 2 * pi, [(x + 0.42 * GOING, x + GOING) for x in ring] + [(x % (2 * pi) - 0.004, x % (2 * pi) + 2 * GOING + LAND) for x in TOP_FOOT]):
            walk_ring(KERB0 + 0.35, SPLIT + 0.25, CROWN, lo, hi)
        walk_ring(SPLIT + 0.2, KERB1 - 0.3, CROWN)
        for j in range(48):
            a = (j + 0.5) * PLOT
            sector_, slot = j // 8, j % 8
            lift = sector_ % 2 == 0 and slot == 5
            # Level 13: shops under the vault.
            if near_axis(a, ODD) > PLOT:
                stair_here = any(x - 0.06 < a < x + GOING + 0.02 for x in LOW_FOOT)
                if not lift:
                    house(j, SKYWAY, 1, 1, "Warren Arcade", ground=4.66, shop=j % 3 != 1, roof=False)
                house(j, SKYWAY, 0, 1, "Warren Arcade", ground=4.66, shop=j % 4 != 2 and not stair_here, door_on=not stair_here, roof=False)
            with group(0, 0, SKYWAY, a):
                start = len(faces)
                # Where a stair comes up, the girder ends at the edge of its opening.
                inner = SPLIT if any(x + 0.3 * GOING < a < x + 1.1 * GOING for x in LOW_FOOT) else KERB0
                box(0, (inner + KERB1) / 2, 4.38, 0.34, KERB1 - inner, 0.3, "4f4a44", "iron", skip="t")
                if j % 2 == 0:
                    cylinder(0, 37.5, 3.3, 0.02, 1.1, iron, n=6)
                    lathe(0, 37.5, 3.02, [(0.05, 0.3), (0.3, 0.14), (0.31, 0.1)], green, "tin", n=14)
                    lathe(0, 37.5, 2.96, [(0, 0), (0.1, 0.03), (0.13, 0.12), (0.1, 0.2)], "e2dc90", "pane", 7, n=12)
                    light((0, 37.5, 2.85), 6, 7.5, size=0.2)
                elif j % 6 == 1:
                    for s in (0, pi):
                        with group(0, 37.4, 3.5, pi / 2 + s):
                            sign(0, -0.06, 0, 2.1, 0.5, (j * 5) % 16, 0.5)
                mark_section(start, 2)
            # Level 18: a street open to the Lid, roofed over near the odd axes.
            covered = near_axis(a, ODD) < 3 * PLOT
            on_axis = near_axis(a, EVEN) < PLOT
            stairs = any(x - 0.02 < a < x + 2 * GOING + LAND for x in TOP_FOOT)
            tall = 3 if covered else [4, 2, 5, 3, 4, 6, 3, 5][(j * 5 + 3) % 8]
            other = 3 if covered else [3, 5, 4, 2, 5, 3][(j * 7 + 1) % 6]
            if not on_axis:
                if not lift:
                    house(j, CROWN, 1, tall, "Crown Row", shop=j % 5 == 2, roof=not covered)
                opening = any(x + 0.4 * GOING < a < x + GOING for x in LOW_FOOT)
                house(j, CROWN, 0, other, "Crown Row", shop=j % 4 == 1 and not stairs, door_on=not stairs and not opening, roof=not covered,
                      juts=not any(x - PLOT / 2 < a < x + 2 * GOING + LAND + PLOT / 2 for x in TOP_FOOT))
                if not covered and min(tall, other) >= 3 and not stairs:
                    # Rooms that span the street from house to house.
                    start = len(faces)
                    with group(0, 0, CROWN + 2 * FLOOR, a):
                        for turn in (pi / 2, -pi / 2):
                            with group(0, 37.1, 0, turn):
                                glazing(0, -1.3, 0, KERB1 - KERB0, FLOOR, 2, 1, CASEMENT + WALL["brick"] + FLATS, "6a4a3c")
                        box(0, 37.1, -0.2, 2.8, KERB1 - KERB0, 0.22, iron, "iron", skip="fb")
                        box(0, 37.1, FLOOR, 2.9, KERB1 - KERB0, 0.16, "5a5751", "tin", skip="fb")
                        light((0, 37.1, -0.55), 4, 6)
                        box(0, 37.1, -0.3, 0.3, 0.3, 0.1, amber, "pane", 5, skip="t")
                    mark_section(start, 1)
                    mark_building(start)
            with group(0, 0, CROWN, a):
                start = len(faces)
                if j % 3 == 0 and not on_axis:
                    lantern(-1.6, KERB1 - 0.34, 0, 5.5, True)
                if covered:
                    box(0, 37.1, 2 * STOREY - 0.72, 0.34, KERB1 - KERB0, 0.3, "4f4a44", "iron", skip="t")
                if j % 5 == 3 and not covered and not stairs:
                    wire((0.6, KERB0 + 0.05, 5.6), (-0.4, KERB1 - 0.05, 5.9), 0.35, laundry=True)
                mark_section(start, 2)
        for a in EVEN:
            plaza(CROWN, a, True, True)
        # Stairs from the arcade to the street above it.
        for x in LOW_FOOT:
            start = len(faces)
            arc_flight(KERB0 + 0.2, SPLIT - 0.14, x, x + GOING, SKYWAY, CROWN, 30, solid=False, underside=True, lamps_on=True)
            balustrade_ring(SPLIT + 0.02, CROWN, x + 0.44 * GOING, x + GOING, False)
            p, k = polar(KERB0 + 0.1, x + 0.44 * GOING), polar(SPLIT, x + 0.44 * GOING)
            balustrade((*p, CROWN), (*k, CROWN), 1, False)
            mark_section(start, 2)
        # Long stairs climbing over Crown Row to the High Row.
        for x in TOP_FOOT:
            start = len(faces)
            mid = x + GOING
            arc_flight(KERB0 + 0.2, SPLIT - 0.14, x, mid, CROWN, CROWN + STOREY, 30, solid=False, underside=True, lamps_on=True)
            sector(KERB0 + 0.06, SPLIT, CROWN + STOREY, mid, mid + LAND, 2, "8d8880", "flagstone")
            sector(KERB0 + 0.06, SPLIT, CROWN + STOREY - 0.3, mid, mid + LAND, 2, iron, "iron", flip=True)
            walk_ring(KERB0 + 0.42, SPLIT - 0.36, CROWN + STOREY, mid - 0.006, mid + LAND + 0.006)
            balustrade_ring(SPLIT - 0.04, CROWN + STOREY, mid, mid + LAND, False)
            arc_flight(KERB0 + 0.2, SPLIT - 0.14, mid + LAND, mid + LAND + GOING, CROWN + STOREY, HIGH, 30, solid=False, underside=True, lamps_on=True)
            mark_section(start, 2)
        # ------------------------------------------------ the High Row
        for a in ODD:
            lo, hi = a - 3 * PLOT, a + 3 * PLOT
            for k in range(2):
                start = len(faces)
                deck_ring(HIGH, lo + k * 3 * PLOT, lo + (k + 1) * 3 * PLOT, [], "8a6f60", "brick", "iron")
                mark_section(start, 2)
            start = len(faces)
            for end, first in ((lo, True), (hi, False)):
                r = SPLIT if first else INNER
                p, k = polar(r, end), polar(OUTER, end)
                balustrade((*p, HIGH), (*k, HIGH), 3)
                if first:
                    p, k = polar(INNER, end), polar(KERB0 + 0.12, end)
                    balustrade((*p, HIGH), (*k, HIGH), 2)
            mark_section(start, 2)
            walk_ring(KERB0 + 0.35, KERB1 - 0.3, HIGH, lo - 0.004, hi - 0.012)
            plaza(HIGH, a, True, False)
            for j in range(round(lo / PLOT), round(hi / PLOT)):
                m = (j + 0.5) * PLOT
                if near_axis(m, [a]) < PLOT:
                    continue
                lift = (j % 48) // 8 % 2 == 0 and j % 8 == 5
                if not lift:
                    house(j, HIGH, 1, 2 + j % 3, "High Row", shop=j % 4 == 0)
                house(j, HIGH, 0, [3, 2, 4][j % 3], "High Row", shop=j % 5 == 0)
            with group(0, 0, HIGH, a):
                for s in (-1, 1):
                    lantern(s * 3.4, 39.6, 0, 7, True)
                horns(2.6, 41.1, 3.4)
                cylinder(2.6, 41.1, 0, 0.09, 3.4, iron, n=8)
                block(2.6, 41.1, 0.3, 0.3)
                kiosk(0, 39.9, 0)
        # ------------------------------------------------ lifts through every level
        for x in EVEN:
            a = x + 5.5 * PLOT
            with group(0, 0, 0, a):
                start = len(faces)
                lift_cage(0, 39.95, GROUND, HIGH + 3.6 - GROUND, 2.0)
                for z, s in ((GROUND, 1), (SKYWAY, -1), (CROWN, -1), (HIGH, -1)):
                    y = 39.95 + s * 1.06
                    with group(0, y, z, 0 if s < 0 else pi):
                        for t in (-1, 1):
                            box(t * 1.16, 0, 0, 0.26, 0.3, 3.1, "57504a", "brick", skip="u")
                        box(0, 0, 2.75, 2.5, 0.34, 0.5, stone, "ashlar")
                        sign(0, -0.2, 2.8, 1.6, 0.34, 3, 0.6)
                        light((0, -0.7, 2.6), 4.5, 6)
                    address("Warren lift", {GROUND: "Concourse", SKYWAY: "The Warrens", CROWN: "Crown Row", HIGH: "The High Row"}[z], 0, 39.95 + s * (1.75 if s > 0 else 1.7), z)
                block(0, 39.95, 2.2, 2.2, HIGH + 3 - GROUND, GROUND)
                mark_section(start, 1)
        undercroft()


def undercroft():
    """What the concourse sees of all this: columns, girders and hung lamps."""
    for k, x in enumerate(AXES):
        for deg in (11, 19, 33.5, 49):
            a = x + deg * pi / 180
            with group(0, 0, GROUND, a):
                h = SKYWAY - 0.42 - GROUND
                box(0, 41.35, 0, 0.7, 0.7, 0.9, stone, "ashlar", skip="u")
                box(0, 41.35, 0.9, 0.42, 0.42, h - 0.9, "4d4945", "iron", skip="tu")
                for z in (0.9, 4.4, 8.2, h - 1.3):
                    box(0, 41.35, z, 0.54, 0.54, 0.2, steel, "iron")
                for s in (-1, 1):
                    beam((s * 0.2, 41.35, h - 1.5), (s * 1.7, 41.35, h - 0.1), 0.16, 0.22, iron)
                beam((0, 41.2, h - 1.9), (0, 38.2, h - 0.15), 0.18, 0.26, iron)
                box(0, 39.9, h - 0.34, 0.3, 3.7, 0.34, iron, skip="t")
                block(0, 41.35, 0.7, 0.7)
                # A lamp on a long rod over the middle of the street.
                cylinder(0, 40.1, 6.1, 0.018, h - 6.3, iron, n=6)
                lathe(0, 40.1, 5.72, [(0.06, 0.42), (0.46, 0.16), (0.48, 0.1)], green, "tin", n=16)
                lathe(0, 40.1, 5.64, [(0, 0), (0.13, 0.03), (0.17, 0.14), (0.12, 0.26)], "e2dc90", "pane", 8, n=12)
                light((0, 40.1, 5.5), 9, 10, size=0.25)
        # The Council looks down on both sides.
        for deg, art in ((14.8, 0), (41.2, 1)):
            with group(0, 0, 0, x + (deg + (k % 2) * 3) * pi / 180):
                banner(0, INNER - 0.14, SKYWAY - 0.7, 2.0, 6.6, (art + k) % 4)
                with group(0, OUTER + 0.14, 0, pi):
                    banner(0, 0, SKYWAY - 0.7, 1.8, 5.6, (art + k + 2) % 4)


def bridge_plots(k):
    for i, y in enumerate((17.0, 21.45, 25.95, 30.05)):
        for s in (-1, 1):
            if (k * 5 + i * 3 + (s > 0)) % 7:
                yield i, y, s


def bridge_street(k, z):
    """Houses along both sides of a high bridge, as on old London Bridge."""
    n = 0
    start = len(faces)
    taken = [(s, y - 2.15, y + 2.15) for _, y, s in bridge_plots(k)]
    sky_bridge(10.3, [50.3, 55.5][k % 2], z, taken=taken)
    mark_section(start, 2)
    for i, y, s in bridge_plots(k):
        start = len(faces)
        floors = [2, 3, 4, 2, 3][(k + i * 2 + (s > 0)) % 5]
        seed_ = 100 + k * 16 + i * 2 + (s > 0)
        with group(s * 1.5, y, z, -s * pi / 2):
            w, d = 4.3, 2.9
            dwelling(seed_, w, d, floors, shop=(i + k + (s > 0)) % 2 == 0)
            n += 1
            address(f"{n} {BRIDGES[k]}", "High bridges", 0, -0.95)
            box(0, d / 2 - 0.05, -0.36, w + 0.1, d + 0.3, 0.36, iron, "iron", skip="t")
            for x in (-w * 0.36, w * 0.36):
                beam((x, d - 0.1, -0.36), (x, 0.1, -2.9), 0.2, 0.24, steel)
            if y > 22:
                # A room slung underneath, with a window on the water.
                box(0, d / 2 + 0.1, -2.9, w * 0.62, d - 0.6, 2.56, LOOKS[seed_ % 9][0], "tin", skip="t")
                with group(0, d - 0.2, -2.9, pi):
                    glazing(0, -0.012, 0.7, w * 0.5, 1.3, 2, 1, GLASS + FLATS, "ffffff", [0.9, 0, 1.2][seed_ % 3])
        mark_section(start, 2)
        mark_building(start)
    with group(0, 28.0, z):
        for s in (-1, 1):
            light((s * 0.9, -0.2, 2.5), 3, 6)


def rookery():
    """Houses packed around the power column on three levels."""
    for level, spokes in ((SKYWAY, ODD), (CROWN, EVEN), (HIGH, ODD)):
        n = 0
        for x in spokes:
            for i in range(5):
                if i == 2:
                    continue
                a = x + 0.168 + (i + 0.5) * (2 * pi / 3 - 0.336) / 5
                start = len(faces)
                floors, ground = (1, 4.66) if level == SKYWAY else (3, FLOOR) if level == CROWN else ([3, 2, 4, 3][(i * 3 + round(x)) % 4], FLOOR)
                seed_ = 300 + round(level) * 7 + round(x * 3) * 5 + i
                with group(0, 0, level, a):
                    with group(0, 10.86, 0):
                        dwelling(seed_, 3.66, 3.1, floors, ground, shop=i in (1, 3) and level != HIGH, roof=level == HIGH, juts=level != CROWN)
                        n += 1
                        address(f"{n} {['Rookery Low', 'The Rookery', 'Rookery Top'][[SKYWAY, CROWN, HIGH].index(level)]}", "The Rookery", 0, -1.1)
                        box(0, 1.5, -0.4, 3.8, 3.3, 0.4, iron, "iron", skip="t")
                        for t in (-1, 1):
                            beam((t * 1.3, 2.9, -0.3), (t * 0.5, -5.4 if level == SKYWAY else 0.2, -5.2 if level == SKYWAY else -2.6), 0.22, 0.28, steel)
                        if level == SKYWAY and i in (0, 3):
                            box(0, 1.6, -3.1, 2.4, 2.1, 2.7, "5d564c", "tin", skip="t")
                            with group(0, 2.66, -3.1, pi):
                                glazing(0, -0.012, 0.7, 1.9, 1.3, 2, 1, GLASS + FLATS, "ffffff", 1.0)
                mark_section(start, 2)
                mark_building(start)


def stilts():
    """Blocks on piles in the canal, each with its own footbridge."""
    n = 0
    for i, (deg, r, w) in enumerate(STILTS):
        with around(deg * pi / 180):
            with group(0, r, GROUND):
                W = 2 * w + 1.4
                box(0, 0, -0.34, W, 7.0, 0.34, "6d6256", "timber")
                for x in (-1, 0, 1):
                    for y in (-2.9, 0, 2.9):
                        cylinder(x * (W / 2 - 0.4), y, -4, 0.2, 3.7, oak, "timber", n=8)
                        cylinder(x * (W / 2 - 0.4), y, -0.85, 0.25, 0.14, iron, n=8)
                walk(-W / 2 + 0.3, 1.9, W / 2 - 0.3, 3.25, 0)
                L = 28.0 - (r + 3.4)
                slab(0, 3.4 + L / 2, 0, 1.9, L + 0.1, 0.26, "timber", "7a6a58")
                walk(-0.7, 3.0, 0.7, 3.4 + L + 0.9, 0)
                for s in (-1, 1):
                    rail((s * 0.92, 3.5), (s * 0.92, 27.4 - r), 0, 3)
                    rail((s * W / 2, 1.7), (s * W / 2, 3.45), 0, 2)
                    rail((s * 0.95, 3.45), (s * W / 2, 3.45), 0, 3)
                    start = len(faces)
                    floors = [[4, 3], [5, 4], [6, 4], [4, 6]][i][s > 0]
                    with group(s * (w / 2 + 0.05), 1.75, 0, pi):
                        top = dwelling(500 + i * 9 + (s > 0) * 4, w, 4.7, floors, shop=(i + (s > 0)) % 2 == 0)
                        n += 1
                        address(f"{n} Stilt Row", "Stilt Row", 0, -0.85)
                        # Lean-tos built out over the water.
                        with group(0, 4.7, FLOOR * (1 + i % 2)):
                            box(-s * 0.3, 0.7, 0, 2.3, 1.4, 2.5, "655446", "timber", skip="f")
                            with group(-s * 0.3, 1.41, 0, pi):
                                glazing(0, 0, 0.7, 1.8, 1.3, 2, 1, GLASS + FLATS, "ffffff", 0.8 * (s > 0))
                            for t in (-1, 1):
                                beam((-s * 0.3 + t, 1.3, 0), (-s * 0.3 + t, 0, -1.4), 0.1, 0.12, oak, "timber")
                    mark_section(start, 1)
                    mark_building(start)
                    lantern(s * (W / 2 - 0.2), 3.3, 0, 5, True)
    # Lodgings on the old service courts, beside the boilers.
    for x, y, turn, w, d, floors, k in (
        (25.0, -1.6, pi / 2, 4.6, 4.2, 5, 1), (25.0, 12.6, pi / 2, 4.8, 4.2, 4, 6),
        (-15.2, 8.6, -pi / 2, 5.0, 5.0, 5, 3),
    ):
        start = len(faces)
        with group(x, y, -2.2, turn):
            with group(0, -d / 2, 0):
                dwelling(600 + k, w, d, floors)
        mark_section(start, 1)
        mark_building(start)


def high_bridges():
    """The top level hangs from the column on stays."""
    for a in ODD:
        with around(a):
            start = len(faces)
            sky_bridge(10.3, 32.4, HIGH, piers=False)
            for s in (-1, 1):
                for r, z in ((16, 9), (21.5, 11.5), (27, 14)):
                    beam((s * 1.3, r, HIGH - 0.3), (s * 0.7, 2.7, HIGH + z), 0.075, 0.075, steel, "chrome")
            mark_section(start, 2)


def inner_city():
    for k, a in enumerate(AXES):
        with around(a):
            bridge_street(k, SKYWAY if k % 2 else CROWN)
    with around(0):
        rookery()
    high_bridges()
    warrens()
    stilts()
