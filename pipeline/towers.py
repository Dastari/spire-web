"""Art deco high-rises. Ten massings share one set of facade parts, so every
block has its own silhouette but the same storey heights and street doors."""

from arcade import *
from neon import blade

FLOOR = 3.2
BASE = 2 * STOREY  # two trading floors under every tower


class Skin:
    def __init__(self, paint, wall, style, bay, trim, accent=brass, piers=1, flags=0, depth=0.24):
        self.paint, self.wall, self.style, self.bay = paint, wall, style, bay
        self.trim, self.accent, self.piers = trim, accent, piers
        self.flags, self.depth = flags, depth

    @property
    def code(self):
        return self.style + WALL[self.wall] + self.flags


def sides(w, d, which="fblr"):
    """Yield (frame, span, letter) for each wall of a rectangular block."""
    for i, name in enumerate("frbl"):
        if name in which:
            span, deep = (w, d) if i % 2 == 0 else (d, w)
            yield i * pi / 2, span, deep, name


def flood(x, y, z, power=7, reach=9, color=(0.8, 0.8, 0.42)):
    """A chromed setback floodlight that washes the wall behind it."""
    with group(x, y, z):
        box(0, 0, 0, 0.34, 0.2, 0.2, silver, "chrome", skip="u")
        q((-0.14, 0.06, 0.206), (0.14, 0.06, 0.206), (0.14, 0.11, 0.206), (-0.14, 0.11, 0.206), "eef0c8", "pane", 9)
        light((0, -0.32, 0.5), power, reach, color, 0.2)


def mass(x, y, z, w, d, floors, skin, which="fblr", corner=0.55, cornice=1, detail=True, floods=0, crest=0.0):
    """A block of storeys. Returns the height of its roof."""
    h = floors * FLOOR
    with group(x, y, z):
        for angle, span, deep, name in sides(w, d, which):
            with group(0, 0, 0, angle):
                with group(0, -deep / 2, 0):
                    inside = span - 2 * corner
                    nx = max(1, round(inside / skin.bay))
                    bay = inside / nx
                    glazing(0, 0, 0, inside, h, nx, floors, skin.code, skin.paint)
                    if skin.piers:
                        for k in range(0, nx + 1, skin.piers):
                            px = k * bay - inside / 2
                            tall = h + crest * (1 - abs(px) / (inside / 2 + 0.01) * 0.6)
                            box(px, -skin.depth / 2, 0, 0.24, skin.depth, tall, skin.paint, skin.wall, skip="bu")
                            if crest:
                                box(px, -skin.depth / 2, tall, 0.17, skin.depth * 0.7, 0.22, silver, "chrome", skip="u")
                    if detail:
                        for f in range(floors):
                            box(0, -0.085, f * FLOOR + 0.62, inside, 0.17, 0.1, skin.trim, "ashlar", skip="blr")
                            if skin.style in (SASH, PAIR, TRIPLE, ARCH):
                                box(0, -0.05, f * FLOOR + 2.72, inside, 0.1, 0.13, skin.trim, "ashlar", skip="blr")
        for sx in (-1, 1):
            for sy in (-1, 1):
                box(sx * (w / 2 - corner / 2 + 0.03), sy * (d / 2 - corner / 2 + 0.03), 0, corner, corner, h + 0.35, skin.paint, skin.wall, skip="u")
        q((-w / 2, -d / 2, h), (w / 2, -d / 2, h), (w / 2, d / 2, h), (-w / 2, d / 2, h), "6b6f6e", "tin")
        # Standing seams, a duckboard walk and a lead gutter.
        for k in range(1, int(w / 1.25)):
            box(k * w / int(w / 1.25) - w / 2, 0, h, 0.07, d - 0.7, 0.09, "7d8482", "tin", skip="b")
        for s in (-1, 1):
            box(0, s * (d / 2 - 0.5), h, w - 0.6, 0.32, 0.12, "4a4f50", "iron", skip="b")
        if cornice:
            for k in range(cornice + 1):
                out = 0.14 + 0.13 * k
                hh = h - 0.3 + 0.2 * k
                for angle, span, deep, _ in sides(w, d, which):
                    with group(0, 0, hh, angle):
                        box(0, -deep / 2 + 0.05 - out / 2, 0, span + out * 2, out + 0.1, 0.21, skin.trim, "ashlar", skip="b")
            for angle, span, deep, _ in sides(w, d, which):
                with group(0, 0, h + 0.1 + 0.2 * cornice, angle):
                    box(0, -deep / 2 + 0.12, 0, span, 0.24, 0.6, skin.paint, skin.wall, skip="u")
                    box(0, -deep / 2 + 0.12, 0.6, span + 0.08, 0.34, 0.09, skin.trim, "ashlar")
                    for k in range(max(1, int(span / 2.4))):
                        px = (k + 0.5) * span / max(1, int(span / 2.4)) - span / 2
                        box(px, -deep / 2 + 0.02, 0.05, 0.46, 0.14, 0.86, skin.accent, "chrome", skip="bu")
        if floods:
            for angle, span, deep, _ in sides(w, d, which):
                with group(0, 0, h, angle):
                    for k in range(floods):
                        flood((k + 0.5) * span / floods - span / 2, -deep / 2 + 0.62, 0.02)
    return z + h


def deco_door(w=1.9, h=3.1, name=None, glow=1.4):
    """Stepped portal with chromed doors, transom sunburst and canopy lamps."""
    for k in range(3):
        o = 0.24 * (2 - k)
        for s in (-1, 1):
            box(s * (w / 2 + o + 0.12), -0.12 - 0.1 * k, 0, 0.24, 0.24 + 0.2 * k, h + 0.24 * (3 - k), [stone, pale, soot][k], "ashlar", skip="bu")
        box(0, -0.12 - 0.1 * k, h + 0.24 * (2 - k), w + 2 * o, 0.24 + 0.2 * k, 0.24, [stone, pale, soot][k], "ashlar", skip="b")
    glazing(0, -0.04, 0, w, h, 1, 1, GLASS + OFFICES, "ffffff", glow)
    for k in (-1, 1):
        box(k * w / 4, -0.08, 0, w / 2 - 0.06, 0.06, 0.55, silver, "chrome", skip="b")
        box(k * 0.12, -0.16, 0.9, 0.045, 0.05, 0.7, brass, "chrome")
        for j in (0.03, w / 2 - 0.05):
            box(k * j, -0.08, 0, 0.06, 0.07, 2.3, silver, "chrome", skip="b")
    box(0, -0.09, 2.3, w, 0.08, 0.09, silver, "chrome", skip="b")
    for k in range(7):
        a = (k + 0.5) * pi / 7
        r = min(w / 2 / max(0.2, abs(cos(a))), (h - 2.4) / max(0.2, sin(a)))
        beam((0, -0.075, 2.38), (r * cos(a), -0.075, 2.38 + r * sin(a)), 0.03, 0.03, brass, "chrome")
    box(0, -0.42, 0, w + 0.9, 0.84, 0.1, stone, "ashlar", skip="b")
    for s in (-1, 1):
        box(s * (w / 2 + 0.42), -0.42, 1.7, 0.16, 0.16, 0.6, silver, "chrome")
        box(s * (w / 2 + 0.42), -0.52, 1.76, 0.11, 0.06, 0.48, "ffd9a0", "pane", 7)
        light((s * (w / 2 + 0.42), -0.95, 2.0), 5.5, 7, (1, 0.6, 0.29), 0.2)
    if name is not None:
        sign(0, -0.46, h + 0.36, w + 0.7, 0.46, name, 0.5)


def marquee(w, d, z):
    """Theatre canopy: chromed edge with chasing bulbs, soffit full of light."""
    box(0, -d / 2, z, w, d, 0.42, dark, skip="b")
    for k in range(3):
        box(0, -d / 2 - 0.03, z + 0.03 + k * 0.14, w + 0.08, d + 0.06, 0.05, silver, "chrome", skip="b")
    n = int(w / 0.3)
    for k in range(n):
        x = (k + 0.5) * w / n - w / 2
        cylinder(x, -d - 0.07, z + 0.09, 0.03, 0.06, "ffdf9e", "pane", 9, n=6)
    q((-w / 2 + 0.2, -0.1, z - 0.008), (w / 2 - 0.2, -0.1, z - 0.008), (w / 2 - 0.2, -d + 0.2, z - 0.008), (-w / 2 + 0.2, -d + 0.2, z - 0.008), "ffd08a", "pane", 1.7)
    for s in (-1, 0, 1):
        light((s * w * 0.32, -d * 0.55, z - 0.35), 5.5, 6, (1, 0.62, 0.3), 0.5)
    for s in (-1, 1):
        beam((s * w * 0.42, -d + 0.1, z + 0.4), (s * w * 0.42, 0, z + 1.9), 0.035, 0.035, silver, "chrome")


def base(w, d, skin, i, name, front=True):
    """Two trading floors in dressed stone, open to both public levels."""
    dark_stone = choice([soot, "5b554c", "3f3b38"])
    with group(0, 0, 0):
        for level in (0, 1):
            z = level * STOREY
            with group(0, -d / 2, z):
                for s in (-1, 1):
                    span = (w - 4.0) / 2
                    x = s * (2.0 + span / 2)
                    glazing(x, 0.12, 0.62, span - 0.5, 3.0, max(1, round(span / 2.3)), 1, GLASS + SHOPS, "ffffff", local.choice([0.8, 1.1, 1.5, 1.9]))
                    box(x, 0.05, 0, span - 0.4, 0.22, 0.62, dark_stone, "ashlar", skip="b")
                    n = max(1, round(span / 2.3))
                    for k in range(n + 1):
                        box(x + (k / n - 0.5) * (span - 0.5), 0.06, 0.62, 0.08, 0.13, 3.0, silver, "chrome", skip="bu")
                    box(x, 0.06, 2.75, span - 0.5, 0.1, 0.07, silver, "chrome", skip="b")
                    box(x, 0.02, 3.62, span - 0.3, 0.3, 0.72, dark_stone, "ashlar", skip="b")
                    if (i + level) % 2 == 0:
                        sign(x, -0.15, 3.72, min(3.2, span - 0.7), 0.52, (i * 3 + level * 5 + (s > 0) * 2) % 16, 0.35)
                    else:
                        tubes(x, -0.2, 3.76, WORDS[(i * 3 + level + (s > 0)) % len(WORDS)], 0.44, i + level * 2 + (s > 0))
                    if level == 0 or i % 3 == 0:
                        with group(x, -0.1, 0):
                            if (i + level + (s > 0)) % 3 != 2:
                                awning(span - 0.6, 1.25, local.choice(["7d2018", "7d2018", "3a4a40", "5f1d18", "6b4a24"]), 3.5)
                    light((x, 0.75, 2.9), 5, 6.5, (1, 0.62, 0.31), 0.6)
                    light((x, -0.9, 2.2), 2.4, 5.5, (1, 0.57, 0.27), 0.7)
                for s in (-1, 1):
                    box(s * (w / 2 - 0.2), -0.08, 0, 0.5, 0.42, STOREY, stone, "ashlar", skip="bu")
                    box(s * 1.92, -0.08, 0, 0.34, 0.42, STOREY, stone, "ashlar", skip="bu")
                    for k in (-0.1, 0.1):
                        box(s * 1.92 + k, -0.32, 0.4, 0.07, 0.08, 3.8, silver, "chrome", skip="bu")
                box(0, 0.05, 4.34, w, 0.36, 0.76, stone, "ashlar", skip="b")
                panel(0, -0.14, 4.44, w - 0.6, 0.5, "a0835a", "relief", 0, (0, 0.5, (w - 0.6), 0.5))
                box(0, -0.1, 4.98, w + 0.2, 0.36, 0.14, silver, "chrome", skip="b")
                box(0, 0.1, 0, 3.7, 0.1, 4.4, dark_stone, "ashlar", skip="b")
                with group(0, 0.04, 0):
                    deco_door(1.8, 3.0, name if level == 0 else None)
                    address(TITLES[i] + (", gallery door" if level else ""), ["The Promenade", "The Gallery"][level])
        for angle, span, deep, letter in sides(w, d, "blr"):
            with group(0, 0, 0, angle):
                with group(0, -deep / 2, 0):
                    n = max(1, round(span / 2.6))
                    glazing(0, 0, 0.0, span, BASE, n, 2, CASEMENT + WALL["ashlar"] + OFFICES, "7e776a")
                    for k in range(n + 1):
                        box((k / n - 0.5) * (span - 0.2), -0.09, 0, 0.3, 0.2, BASE, stone, "ashlar", skip="bu")
                    box(0, -0.06, STOREY - 0.2, span, 0.18, 0.3, stone, "ashlar", skip="b")
                    if letter == "b":
                        with group(0, -0.02, STOREY):
                            deco_door(1.5, 2.7, None, 1.0)
                            address(TITLES[i] + ", garden door", "The Terraces", 0, -1.4)
                        light((0, -1.6, STOREY + 2.6), 5, 7)
                    else:
                        # Service runs down the alleys.
                        for k in range(3):
                            cylinder(-span * 0.28 + k * 0.3, -0.2, 0, 0.09, BASE, [silver, oxide, steel][k], ["chrome", "iron", "iron"][k], n=10)
                        box(span * 0.22, -0.18, 2.6, 0.4, 0.26, 0.22, "ffd2a0" if i % 3 else "8fd8ff", "pane", 5)
                        light((span * 0.22, -0.75, 2.4), 6, 7, (1, 0.5, 0.2) if i % 3 else (0.22, 0.68, 1))
                        printed(span * 0.02, -0.03, 1.1, 0.8, 1.1, (i + 3) % 8)
                        box(-span * 0.05, -0.25, 7.6, 1.1, 0.5, 0.8, "6b6e6c", "tin")
        for angle, span, deep, _ in sides(w, d):
            with group(0, 0, BASE - 0.25, angle):
                box(0, -deep / 2 - 0.1, 0, span + 0.5, 0.5, 0.25, stone, "ashlar", skip="b")
                box(0, -deep / 2 - 0.16, 0.25, span + 0.7, 0.62, 0.12, skin.trim, "ashlar", skip="b")
        q((-w / 2, -d / 2, BASE), (w / 2, -d / 2, BASE), (w / 2, d / 2, BASE), (-w / 2, d / 2, BASE), "56524c", "render")
        block(0, 0.1, w, d - 0.1, BASE)
        if i % 4 == 1:
            with group(0, -d / 2 - 0.4, 0):
                marquee(4.2, 1.7, 3.62)


def tank(x, y, z, r=1.1):
    for a in range(4):
        with group(x, y, z, a * pi / 2 + pi / 4):
            beam((0, r * 1.05, 0), (0, r * 0.8, 1.7), 0.12, 0.12, iron)
            beam((-r * 0.74, r * 0.74, 0.1), (r * 0.7, r * 0.7, 1.5), 0.05, 0.05, iron)
    cylinder(x, y, z + 1.6, r * 1.05, 0.12, iron, n=16)
    cylinder(x, y, z + 1.72, r, 2.1, "6b4a35", "timber", n=16)
    for h in (0.2, 0.75, 1.35, 1.9):
        cylinder(x, y, z + 1.72 + h, r * 1.02, 0.05, steel, "chrome", n=16, cap=False)
    lathe(x, y, z + 3.82, [(r * 1.12, 0), (r * 0.6, 0.42), (0, 0.8)], "4f5a57", "tin", n=16)


def chimney(x, y, z, h=6, r=0.62):
    lathe(x, y, z, [(r * 1.5, 0), (r * 1.5, 0.5), (r * 1.15, 0.7), (r * 0.9, h - 0.9), (r * 1.15, h - 0.8), (r * 1.15, h - 0.45), (r * 0.98, h - 0.35), (r * 1.02, h)], "7a4434", "brick", n=14)
    cylinder(x, y, z + h - 0.02, r * 0.85, 0.03, "120d0b", "render", n=14)
    for k in (0.35, 0.6, 0.8):
        cylinder(x, y, z + h * k, r * 1.12, 0.09, iron, n=14, cap=False)
    steam((x, y, z + h + 0.3), 1.0)


def clutter(x, y, z, w, d, amount=3):
    """Things people forget about on roofs: vents, hatches, skylights, coils."""
    for k in range(amount):
        px, py = x + rand(-0.34, 0.34) * w, y + rand(-0.32, 0.32) * d
        kind = local.randrange(6)
        if kind == 0:
            box(px, py, z, 1.3, 1.0, 0.35, steel, skip="u")
            q((px - 0.55, py - 0.4, z + 0.356), (px + 0.55, py - 0.4, z + 0.356), (px + 0.55, py + 0.4, z + 0.356), (px - 0.55, py + 0.4, z + 0.356), "ffbc70", "pane", 0.9)
            for j in (-0.18, 0.18):
                box(px + j, py, z + 0.35, 0.04, 0.84, 0.05, iron)
        elif kind == 1:
            lathe(px, py, z, [(0.3, 0), (0.3, 0.6), (0.45, 0.62), (0.45, 0.72), (0.1, 1.0), (0, 1.02)], silver, "chrome", n=12)
        elif kind == 2:
            box(px, py, z, 1.5, 0.9, 0.95, "6d7270", "tin", skip="u")
            tube((px - 0.35, py, z + 0.95), (px - 0.35, py, z + 1.0), 0.3, dark, n=12)
            tube((px + 0.35, py, z + 0.95), (px + 0.35, py, z + 1.0), 0.3, dark, n=12)
        elif kind == 3:
            for j in range(3):
                cylinder(px + j * 0.36, py, z, 0.11, 0.8 + j * 0.45, iron, n=8)
                lathe(px + j * 0.36, py, z + 0.8 + j * 0.45, [(0.2, 0), (0.05, 0.18), (0, 0.19)], steel, "tin", n=8)
            if k == 0:
                steam((px, py, z + 1.4), 0.55)
        elif kind == 4:
            box(px, py, z, 1.7, 1.7, 2.1, "6f4a3b", "brick", skip="u")
            box(px, py, z + 2.1, 1.9, 1.9, 0.14, iron)
            box(px, py - 0.87, z, 0.85, 0.05, 1.8, "3a4446", "plate", skip="b")
            box(px, py - 0.92, z + 1.86, 0.2, 0.12, 0.12, amber, "pane", 5)
            light((px, py - 1.3, z + 1.7), 3, 4)
        else:
            cylinder(px, py, z, 0.062, 5.24, iron, n=6, end=0.02)
            for j in range(5):
                beam((px - 0.5 + j * 0.06, py, z + 1.4 + j * 0.42), (px + 0.5 - j * 0.06, py, z + 1.4 + j * 0.42), 0.02, 0.02, silver, "chrome")


def spire(x, y, z, h, r=0.4, light_top=True):
    lathe(x, y, z, [(r * 2, 0), (r * 2, 0.4), (r * 1.4, 0.5), (r * 1.4, h * 0.25), (r, h * 0.28), (r * 0.9, h * 0.5), (r * 0.5, h * 0.54), (r * 0.32, h * 0.85), (r * 0.1, h), (0, h + 0.02)], silver, "chrome", n=14)
    for k in (0.27, 0.52):
        cylinder(x, y, z + h * k, r * 1.7, 0.09, brass, "chrome", n=14)
    # Stepped copper fins flare out at the base of the needle.
    for i in range(8):
        with group(x, y, z, i * pi / 4):
            reach = h * (0.42 if i % 2 else 0.64)
            beam((0, r * 1.94, 0.33), (0, r * 0.48, reach), r * 0.36, r * 0.29, brass, "chrome")
    if light_top:
        beacons.append([*world((x, y, z + h + 0.1)), local.random()])


def fire_escape(x, z, floors, w=2.7):
    """Zigzag iron stairs hung on the facade, a landing at every floor."""
    for f in range(floors):
        zz = z + f * FLOOR + 0.5
        for k in range(8):
            box(x, -0.2 - k * 0.12, zz, w, 0.05, 0.03, iron, skip="u")
        for y in (-0.08, -1.1):
            box(x, y, zz - 0.07, w, 0.06, 0.09, iron)
        for h in (0.45, 0.9):
            box(x, -1.12, zz + h, w, 0.035, 0.035, iron)
            for s in (-1, 1):
                box(x + s * w / 2, -0.6, zz + h, 0.035, 1.05, 0.035, iron)
        for k in range(8):
            box(x - w / 2 + k * w / 7, -1.12, zz, 0.025, 0.025, 0.92, iron)
        if f < floors - 1:
            s = 1 if f % 2 else -1
            a, b = (x - s * w * 0.36, -0.72, zz), (x + s * w * 0.3, -0.72, zz + FLOOR)
            for y in (-0.42, -0.98):
                beam((a[0], y, a[2]), (b[0], y, b[2]), 0.04, 0.14, iron)
            for k in range(1, 12):
                p = add(mul(a, 1 - k / 12), mul(b, k / 12))
                box(p[0], p[1], p[2], 0.2, 0.56, 0.025, steel)
        for s in (-1, 1):
            beam((x + s * w * 0.42, -1.05, zz - 0.05), (x + s * w * 0.42, -0.02, zz - 0.85), 0.045, 0.045, iron)


def balcony(x, z, w, d=1.15, planted=True):
    box(x, -d / 2, z - 0.16, w, d, 0.16, pale, "ashlar", skip="b")
    box(x, -d - 0.02, z - 0.08, w + 0.06, 0.05, 0.07, silver, "chrome")
    a, b = (x - w / 2, -d + 0.06, z), (x + w / 2, -d + 0.06, z)
    balustrade(a, b, max(1, round(w / 1.8)))
    for p in (a, b):
        balustrade((p[0], -0.02, z), p, 1, solid=False)
    if planted:
        from gardens import leaves

        box(x - w * 0.24, -d + 0.26, z, w * 0.36, 0.24, 0.3, "5a3a2c", "timber", skip="u")
        leaves(x - w * 0.24, -d + 0.26, z + 0.46, w * 0.2, 0.2, 7)


# Massings. Each starts on the podium roof and returns its highest point.


def ziggurat(w, d, n, skin):
    z = mass(0, 0, BASE, w, d, max(2, n // 2), skin, floods=2)
    z = mass(0, 0.2, z, w * 0.8, d * 0.82, max(1, n // 4), skin, floods=1)
    top = mass(0, 0.3, z, w * 0.58, d * 0.62, max(1, n - n // 2 - n // 4), skin, floods=1, crest=0.8)
    for k in range(3):
        f = 0.46 - k * 0.12
        box(0, 0.3, top + k * 0.95, w * f, d * f, 0.95, skin.paint, skin.wall, skip="u")
        box(0, 0.3, top + k * 0.95 + 0.84, w * f + 0.2, d * f + 0.2, 0.14, skin.trim, "ashlar")
    spire(0, 0.3, top + 2.85, 5.6, 0.3)
    for s in (-1, 1):
        clutter(s * w * 0.42, 0, BASE + max(2, n // 2) * FLOOR, 1.2, d * 0.5, 1)
    return top


def cruciform(w, d, n, skin):
    low = mass(0, 0, BASE, w, d * 0.62, n // 2, skin, floods=2)
    mass(0, 0, BASE, w * 0.6, d, n // 2 + 1, skin, which="fb", floods=1)
    mass(0, 0, BASE, w * 0.6, d, n // 2 + 1, skin, which="lr", floods=0, cornice=0, detail=False)
    top = mass(0, 0, low, w * 0.56, d * 0.56, n - n // 2, skin, crest=1.1, floods=1)
    for i in range(8):
        with group(0, 0, top, i * pi / 4):
            glazing(0, -w * 0.17, 0.5, w * 0.13, 2.6, 1, 1, GLASS + OFFICES, "ffffff", 2.4)
            box(w * 0.07, -w * 0.17, 0, 0.16, 0.3, 3.6, silver, "chrome", skip="u")
            light((0, -w * 0.17 - 1.0, 1.5), 4.5, 6, (1, 0.66, 0.34), 0.4)
    lathe(0, 0, top + 3.2, [(w * 0.2, 0), (w * 0.2, 0.3), (w * 0.15, 0.5), (w * 0.14, 0.9), (w * 0.08, 1.4)], "5f7a70", "chrome", n=16)
    spire(0, 0, top + 4.5, 5, 0.26)
    return top


def finned(w, d, n, skin):
    skin.depth = 0.5
    top = mass(0, 0, BASE, w * 0.94, d * 0.82, n, skin, crest=3.4, cornice=0, detail=False, floods=0)
    for angle, span, deep, _ in sides(w * 0.94, d * 0.82):
        with group(0, 0, top, angle):
            # Light trapped between the fins of the crown.
            box(0, -deep / 2 + 0.5, 0, span - 1.2, 0.14, 2.1, "cfd488", "pane", 0.9, skip="ub")
            for k in range(3):
                light(((k - 1) * span * 0.3, -deep / 2 - 0.55, 0.7), 6, 8, (0.78, 0.8, 0.32), 0.4)
        with group(0, 0, BASE, angle):
            for k in range(2):
                flood((k - 0.5) * span * 0.55, -deep / 2 - 0.55, 0, 15, 13)
    box(0, 0, top + 0.1, w * 0.6, d * 0.5, 3.2, skin.paint, skin.wall, skip="u")
    box(0, 0, top + 3.3, w * 0.44, d * 0.36, 1.5, soot, "ashlar", skip="u")
    spire(0, 0, top + 4.8, 7, 0.34)
    return top


def twins(w, d, n, skin):
    low = mass(0, 0, BASE, w, d, 2, skin, floods=0)
    a = mass(-w * 0.31, 0, low, w * 0.38, d * 0.72, n - 2, skin, floods=1, crest=0.7)
    b = mass(w * 0.31, 0, low, w * 0.38, d * 0.72, n - 4, skin, floods=1, crest=0.7)
    z = low + (n - 6) * FLOOR
    box(0, 0, z, w * 0.24, 2.6, 0.3, steel)
    for s in (-1, 1):
        with group(0, s * 1.3, z + 0.3, 0 if s < 0 else pi):
            glazing(0, 0, 0, w * 0.24, 2.4, 3, 1, GLASS + OFFICES, "ffffff", 1.4)
            for k in range(4):
                box((k / 3 - 0.5) * w * 0.24, -0.04, 0, 0.07, 0.1, 2.4, silver, "chrome")
    box(0, 0, z + 2.7, w * 0.24, 2.8, 0.25, silver, "chrome")
    light((0, -2, z + 0.4), 6, 7)
    for x, t in ((-w * 0.31, a), (w * 0.31, b)):
        lathe(x, 0, t, [(w * 0.15, 0), (w * 0.15, 0.9), (w * 0.12, 1.0), (w * 0.11, 1.9), (w * 0.05, 2.5), (0.05, 5), (0, 5.02)], "8f9a94", "chrome", n=12)
        light((x, -d * 0.3, t + 1.5), 7, 6, (1, 0.5, 0.2))
    clutter(0, d * 0.3, low, w * 0.6, 2, 2)
    return a


def streamline(w, d, n, skin):
    """Moderne corner block: ribbon windows sweep round a drum."""
    r = 3.3
    h = n * FLOOR
    mass(1.1, 0.0, BASE, w - 2.2, d, n, skin, which="brl", cornice=1)
    with group(0, 0, BASE):
        # Front wall ends in the drum on the left.
        span = w - 2.2 - r
        glazing(w / 2 - span / 2, -d / 2, 0, span, h, round(span / 2.4), n, skin.code, skin.paint)
        cx, cy = -w / 2 + r, -d / 2 + r
        parts = 14
        with smooth():
            for k in range(parts):
                a, b = pi * (0.5 + 1.5 * k / parts), pi * (0.5 + 1.5 * (k + 1) / parts)
                p, s = (cx + r * cos(a), cy + r * sin(a)), (cx + r * cos(b), cy + r * sin(b))
                q((*p, 0), (*s, 0), (*s, h + 1), (*p, h + 1), skin.paint, "windows", 0, (UV.randrange(-90, 60), UV.randrange(-90, 60), 0.62, n + 1 / FLOOR), skin.code)
        for f in range(n + 1):
            zz = f * FLOOR
            for o, hh in ((0.0, 0.1), (0.24, 0.1), (0.48, 0.1)):
                box(w / 2 - span / 2, -d / 2 - 0.09, zz + o - 0.2, span, 0.18, hh, skin.trim, "ashlar", skip="b")
                cylinder(cx, cy, zz + o - 0.2, r + 0.17, hh, skin.trim, "ashlar", n=28)
        cylinder(cx, cy, h + 1, r + 0.3, 0.25, skin.trim, "ashlar", n=28)
        for k in range(3):
            cylinder(cx, cy, h + 1.25 + k * 0.7, r * (0.82 - k * 0.2), 0.7, skin.paint, "render", n=24)
            cylinder(cx, cy, h + 1.86 + k * 0.7, r * (0.86 - k * 0.2), 0.1, silver, "chrome", n=24)
        for k in range(6):
            a = pi * (0.6 + 1.3 * k / 5)
            light((cx + (r + 0.5) * cos(a), cy + (r + 0.5) * sin(a), h + 0.6), 4.5, 6, (1, 0.5, 0.2))
        spire(cx, cy, h + 3.3, 4.5, 0.24)
        # Tall fin and vertical neon between drum and wall.
        box(cx + r + 0.1, -d / 2 - 0.35, 2, 0.45, 1.1, h + 2.6, soot, "ashlar")
        blade(cx + r + 0.1, -d / 2 - 1.35, h - 0.4, choice(["HOTEL", "ROOMS", "LATE BAR"]), 1.5, local.randrange(6))
    clutter(1, 1, BASE + h, w * 0.6, d * 0.5, 3)
    return BASE + h


def octagon(w, d, n, skin):
    low = mass(0, 0, BASE, w, d, max(2, n // 3), skin, floods=0, crest=0.5)
    r = min(w, d) * 0.44
    rest = n - max(2, n // 3)
    h = rest * FLOOR
    side = 2 * r * math_tan(pi / 8)
    for k in range(8):
        with group(0, 0, low, k * pi / 4):
            glazing(0, -r, 0, side, h, 2, rest, skin.code, skin.paint)
            with group(0, 0, 0, pi / 8):
                R = r / cos(pi / 8)
                cylinder(0, -R + 0.05, 0, 0.2, h + 0.8, skin.trim, "ashlar", n=8)
                lathe(0, -R + 0.05, h + 0.8, [(0.24, 0), (0.24, 0.2), (0.1, 0.35), (0, 0.9)], silver, "chrome", n=8)
            for f in range(rest + 1):
                box(0, -r - 0.05, f * FLOOR - 0.12, side, 0.22, 0.24, skin.trim, "ashlar", skip="b")
            if k % 2 == 0:
                flood(0, -r - 0.9, 0.02, 14, 12)
    lathe(0, 0, low + h, [(r * 1.06, 0), (r * 1.06, 0.4), (r * 0.9, 0.5), (r * 0.9, 1.4), (r * 0.94, 1.5), (r * 0.86, 2.3), (r * 0.66, 3.3), (r * 0.36, 4.0), (r * 0.2, 4.2), (r * 0.2, 5.1), (r * 0.24, 5.2), (0.05, 6.1), (0, 6.12)], "55776a", "chrome", n=24)
    for k in range(16):
        with group(0, 0, low + h, k * pi / 8):
            panel(0, -r * 0.905, 0.62, 0.52, 0.66, "ffc070", "pane", 2.6)
            if k % 4 == 0:
                light((0, -r - 0.9, 1.0), 6, 6)
    spire(0, 0, low + h + 6, 3.4, 0.16)
    return low + h


def math_tan(a):
    return sin(a) / cos(a)


def loft(w, d, n, skin):
    """Clothing works: big steel casements, fire escapes, saw-tooth roof."""
    n = min(n, 7)
    top = mass(0, 0, BASE, w, d, n, skin, cornice=1)
    with group(0, -d / 2, BASE):
        fire_escape(-w * 0.26, 0, n)
    with group(w / 2, 0, BASE, pi / 2):
        fire_escape(0.6, 0, n)
    teeth = 4
    for k in range(teeth):
        y0 = -d * 0.42 + k * d * 0.84 / teeth
        y1 = y0 + d * 0.84 / teeth
        x = w * 0.42
        glazing(0, y0, top + 0.1, 2 * x, 1.7, 7, 1, GLASS + OFFICES, "ffffff", 1.5)
        for j in range(8):
            box(-x + j * 2 * x / 7, y0 - 0.03, top + 0.1, 0.06, 0.08, 1.7, iron)
        q((-x, y0, top + 1.8), (x, y0, top + 1.8), (x, y1, top + 0.1), (-x, y1, top + 0.1), "51504c", "tin")
        for s in (-1, 1):
            p = [(s * x, y0, top + 0.1), (s * x, y1, top + 0.1), (s * x, y0, top + 1.8)]
            q(*(p + p[2:] if s > 0 else [p[1], p[0], p[2], p[2]]), skin.paint, "brick")
        light((0, y0 - 0.7, top + 1.1), 4, 6, (0.85, 0.95, 0.8), 0.8)
    for s in (-1, 1):
        chimney(s * w * 0.36, d * 0.36, top, 8.5 + s * 1.2, 0.7)
    tank(-w * 0.3, -d * 0.1, top + 1.6, 1.15)
    return top


def civic(w, d, n, skin):
    """The Assize: a blank, weighty front of giant pilasters and banners."""
    z = mass(0, 0, BASE, w, d, n, skin, cornice=2, detail=False, floods=0)
    with group(0, -d / 2, BASE):
        for k in range(6):
            x = (k - 2.5) * (w - 1.4) / 5
            lathe(x, -0.15, 0, [(0.56, 0), (0.56, 0.4), (0.44, 0.5), (0.4, 1), (0.36, n * FLOOR - 1.1), (0.46, n * FLOOR - 1), (0.56, n * FLOOR - 0.5), (0.56, n * FLOOR - 0.4)], pale, "ashlar", n=14)
            flood(x, -1.0, 0.0, 12, 13, (0.7, 0.92, 0.78))
        for s in (-1, 1):
            banner(s * (w - 1.4) / 5, -0.55, n * FLOOR - 1.2, 1.9, n * FLOOR - 3.2, 0 if s < 0 else 3)
        box(0, -0.3, n * FLOOR + 0.2, w - 1, 0.5, 1.5, stone, "ashlar", skip="b")
        panel(0, -0.56, n * FLOOR + 0.3, w - 1.4, 1.3, "a78a5e", "relief", 0, (0, 0, w - 1.4, 1.0))
    for k in range(4):
        f = 0.8 - k * 0.17
        box(0, 0, z + k * 1.3, w * f, d * f, 1.3, skin.paint, "ashlar", skip="u")
        box(0, 0, z + k * 1.3 + 1.15, w * f + 0.24, d * f + 0.24, 0.17, skin.trim, "ashlar")
        for s in (-1, 1):
            light((s * w * f * 0.3, -d * f / 2 - 0.55, z + k * 1.3 + 0.3), 6, 6, (1, 0.28, 0.1))
    lathe(0, 0, z + 5.2, [(1.0, 0), (1.0, 0.3), (0.8, 0.4), (0.8, 1.9), (1.0, 2.0), (0.6, 2.4), (0.12, 3.4), (0.04, 6), (0, 6.05)], silver, "chrome", n=16)
    cylinder(0, 0, z + 5.8, 0.84, 1.2, "ff4422", "pane", 4, n=16)
    light((0, -1.6, z + 6.2), 16, 9, (1, 0.16, 0.06), 0.6)
    for s in (-1, 1):
        horns(s * w * 0.38, -d * 0.36, z + 1.4)
        box(s * w * 0.38, -d * 0.36, z, 0.2, 0.2, 1.5, iron)
    beacons.append([*world((0, 0, z + 11.3)), 0.2])
    return z


def residence(w, d, n, skin):
    """Better addresses: every second floor steps back behind a planted deck."""
    from gardens import leaves, tree

    z, deep, k = BASE, d, 0
    left = n
    while left > 0:
        f = min(2, left)
        ww, dd = w - k * 1.5, deep - k * 1.25
        if dd < 3.4 or ww < 4:
            break
        shift = (d - dd) / 2 * 0.8
        z2 = mass(0, shift, z, ww, dd, f, skin, cornice=0)
        with group(0, shift - dd / 2, z):
            for g in range(f):
                for s in (-1, 1):
                    balcony(s * ww * 0.27, g * FLOOR + 0.1, ww * 0.3, 0.95, g % 2 == 0)
        # Terrace edge with clipped planting.
        with group(0, shift, z2):
            for angle, span, side, letter in sides(ww, dd, "flr"):
                with group(0, 0, 0, angle):
                    balustrade((-span / 2 + 0.1, -side / 2 + 0.1, 0.02), (span / 2 - 0.1, -side / 2 + 0.1, 0.02))
                    box(0, -side / 2 + 0.42, 0.02, span * 0.7, 0.34, 0.36, "4e4640", "ashlar", skip="u")
                    for j in range(max(1, int(span * 0.7 / 0.9))):
                        leaves((j + 0.5) * 0.9 - span * 0.35, -side / 2 + 0.42, 0.55, 0.48, 0.3, 6)
            if k % 2 == 0:
                tree(ww * 0.38, -dd * 0.36, 0, 0.55)
            light((0, -dd / 2 + 0.7, 1.4), 5, 7)
            light((-ww * 0.38, -dd / 2 + 0.7, 1.2), 3.6, 6)
        z = z2
        left -= f
        k += 1
    # Penthouse behind glass, with a pergola.
    ph = min(w, d) * 0.4
    shift = (d - ph) / 2 * 0.5
    for angle, span, deep, _ in sides(ph * 1.2, ph):
        with group(0, shift, z, angle):
            glazing(0, -deep / 2, 0.1, span, 2.6, max(2, round(span / 1.5)), 1, GLASS + FLATS, "ffffff", 1.4)
            for j in range(4):
                box((j / 3 - 0.5) * span, -deep / 2 - 0.03, 0, 0.09, 0.12, 2.7, silver, "chrome")
            light((0, -deep / 2 - 1, 1.9), 5, 7)
    box(0, shift, z + 2.7, ph * 1.2 + 1.1, ph + 1.1, 0.22, pale, "render")
    box(0, shift, z + 2.75, ph * 1.2 + 1.2, ph + 1.2, 0.07, silver, "chrome")
    return z


def drumtower(w, d, n, skin):
    """Round shaft banded in chrome over a square shoulder."""
    low = mass(0, 0, BASE, w, d, max(2, n // 3), skin, floods=1)
    rest = n - max(2, n // 3)
    r = min(w, d) * 0.43
    h = rest * FLOOR
    parts = 20
    with smooth():
        for k in range(parts):
            a, b = 2 * pi * k / parts, 2 * pi * (k + 1) / parts
            p, s = (r * cos(a), r * sin(a)), (r * cos(b), r * sin(b))
            q((*p, low), (*s, low), (*s, low + h), (*p, low + h), skin.paint, "windows", 0, (UV.randrange(-90, 60), UV.randrange(-90, 60), 1, rest), skin.code)
    for f in range(rest + 1):
        cylinder(0, 0, low + f * FLOOR - 0.16, r + 0.12, 0.3, skin.trim if f % 3 else silver, "ashlar" if f % 3 else "chrome", n=32)
    for k in range(10):
        with group(0, 0, low, k * pi / 5):
            box(0, -r - 0.1, 0, 0.3, 0.42, h + 1.4, skin.trim, "ashlar", skip="u")
            if k % 2 == 0:
                flood(0, -r - 0.8, 0.02, 13, 12, (1, 0.5, 0.2) if k % 4 else (0.2, 0.75, 1))
    lathe(0, 0, low + h, [(r * 0.94, 0), (r * 0.94, 1.6), (r * 0.7, 1.8), (r * 0.66, 3.2), (r * 0.4, 3.4), (r * 0.36, 4.6), (0.2, 5.0), (0.05, 9), (0, 9.05)], silver, "chrome", n=28)
    cylinder(0, 0, low + h + 3.5, r * 0.375, 0.9, "6fe0ff", "pane", 2.6, n=24)
    for k in range(4):
        with group(0, 0, low + h, k * pi / 2):
            light((0, -r * 0.8, 3.9), 9, 8, (0.16, 0.7, 1), 0.5)
    beacons.append([*world((0, 0, low + h + 9.2)), 0.6])
    return low + h


def skins():
    return dict(
        brick=Skin("8c4a38", "brick", PAIR, 2.0, pale, brass, 1, PANEL),
        umber=Skin("6e4535", "brick", SASH, 1.75, stone, silver, 2, PANEL),
        clinker=Skin("55392f", "brick", SLOT, 1.35, stone, brass, 1, PANEL),
        buff=Skin("a08a6b", "brick", TRIPLE, 2.7, "6c6355", brass, 1),
        soot=Skin("5c5955", "ashlar", SLOT, 1.45, "8a857b", silver, 1, PANEL + OFFICES),
        lime=Skin("a59a85", "ashlar", PAIR, 2.1, "c3b79d", brass, 1, PANEL + OFFICES),
        cream=Skin("b7aa8e", "render", TRIPLE, 2.8, "8d8371", silver, 0),
        green=Skin("4b665b", "ashlar", CASEMENT, 2.4, "a3957b", brass, 1, PANEL + OFFICES),
        works=Skin("74402f", "brick", CASEMENT, 2.9, "7d7466", iron, 1, OFFICES),
        rose=Skin("94604c", "brick", ARCH, 2.2, pale, brass, 1),
    )


# Three lots between each pair of axes. Taller towers stand beside the lift
# pylons, and terraced residences step down towards the grand stairs.
LOTS = [
    (residence, "cream", 6), (ziggurat, "brick", 10), (cruciform, "soot", 13),
    (finned, "clinker", 12), (loft, "works", 6), (streamline, "buff", 6),
    (octagon, "green", 7), (twins, "umber", 12), (drumtower, "lime", 12),
    (ziggurat, "clinker", 13), (civic, "soot", 5), (residence, "rose", 6),
    (streamline, "cream", 7), (loft, "umber", 7), (octagon, "brick", 11),
    (cruciform, "buff", 12), (finned, "green", 10), (drumtower, "umber", 7),
]


TITLES = [
    "Tallow Court", "Brasswright House", "Marchbank House",
    "Ledger House", "The Clothing Works", "Hotel Meridian",
    "Horologers' Hall", "Twin Assay", "Pressure House",
    "Permit Office", "The Assize", "Rosewall Mansions",
    "The Streamline", "Coupon Printworks", "Almsgate Tower",
    "Broadcasting House", "Phlogiston Exchange", "Wardens' Lodge",
]


def skyline():
    lot = 0
    for i in range(24):
        if i % 4 == 0:
            continue
        make, look, floors = LOTS[lot]
        a = i * pi / 12
        w = 12.0 + 0.5 * sin(i * 2.3)
        d = 10.0
        with around(a):
            whole = len(faces)
            with group(0, 55.62 + d / 2, PROMENADE):
                base(w, d, skins()[look], lot, [9, 0, 2, 5, 9, 0, 14, 4, 2, 1, 8, 4, 0, 9, 4, 2, 9, 1][lot])
                start = len(faces)
                make(w - 0.3, d - 0.3, floors, skins()[look])
                if i % 4 != 2:
                    # Sky lobby for the high-level landing.
                    step = i // 4 * 4
                    axis = step if i % 4 == 1 else step + 4
                    if axis // 4 % 2 == 0:
                        with group(0, -d / 2 + 0.02, CROWN - PROMENADE):
                            box(0, -0.05, -0.2, 3.6, 0.5, 4.2, soot, "ashlar", skip="b")
                            with group(0, -0.32, 0):
                                deco_door(1.7, 2.8, 3)
                                address(TITLES[lot] + ", sky lobby", "High bridges", 0, -1.0)
                mark_section(start, 1)
            mark_building(whole)
        lot += 1
