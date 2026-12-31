"""Item pictures in the manner of THINGS in site/ui/icons.js, drawn from the
model's own measures: 48 x 48, live area 40 x 40, at most 1240 square units of
box, light from the top left, parts from the back to the front."""
import json
import os

import numpy as np

import ammo

DATA = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data")


def poly(*p):
    return [("M" if i == 0 else "L", [q]) for i, q in enumerate(p)] + [("z", [])]


def line(*p):
    return [("M" if i == 0 else "L", [q]) for i, q in enumerate(p)]


def path(*seg):
    """M x,y / L x,y / C x,y x,y x,y / z, points in millimetres."""
    return [(s[0], [tuple(q) for q in s[1:]]) for s in seg]


def round_(x, y, r):
    k = 0.5523 * r
    return path(("M", (x - r, y)), ("C", (x - r, y + k), (x - k, y + r), (x, y + r)), ("C", (x + k, y + r), (x + r, y + k), (x + r, y)), ("C", (x + r, y - k), (x + k, y - r), (x, y - r)), ("C", (x - k, y - r), (x - r, y - k), (x - r, y)), ("z",))


def mag_outline(a, b, d0=0.0, d1=31.5, n=7):
    """Down the front edge of a magazine and back up its rear edge."""
    at = lambda s, d: tuple(map(float, ammo.along(s, d)[:2]))
    return [at(s, d1) for s in np.linspace(a, b, n)] + [at(s, d0) for s in np.linspace(b, a, n)]


def gun():
    wire = path(("M", (-264, -2)), ("L", (-264, 12)), ("C", (-264, 30), (-256, 36), (-240, 36)), ("L", (-64, 36)), ("C", (-44, 36), (-37, 30), (-37, 14)), ("L", (-37, -26)), ("C", (-37, -46), (-7, -46), (-7, -26)), ("L", (-7, 6)), ("C", (-7, 22), (-30, 22), (-30, 8)))
    grip = path(("M", (-209, -36)), ("L", (-264, -34)), ("L", (-250, -62)), ("C", (-247, -82), (-254, -104), (-264, -128)), ("L", (-216, -136)), ("C", (-206, -112), (-206, -88), (-213, -66)), ("z",))
    return [
        ("coal", poly(*mag_outline(18, 127))),
        ("seam", line(*[q for q in mag_outline(48, 112, 12, 12)[:7]]), 5),
        ("steel", poly((-60, 7.5), (0, 7.5), (0, -7.5), (-60, -7.5))),
        ("steel", path(("M", (-160, -38)), ("C", (-161, -66), (-176, -72), (-208, -66))), 6),
        ("steel", path(("M", (-190, -36)), ("C", (-188, -46), (-192, -54), (-199, -57))), 6),
        ("leather", grip),
        ("seam", line((-243, -84), (-248, -118)), 5), ("seam", line((-232, -84), (-236, -120)), 5), ("seam", line((-221, -84), (-224, -122)), 5),
        ("steel", poly((-256, -8), (-64, -8), (-64, -16), (-114, -38), (-262, -38))),
        ("coal", poly((-256, 24), (-60, 24), (-46, 12), (-46, -10), (-256, -10))),
        ("coal", poly((-82, 24), (-60, 24), (-62, 42), (-80, 42))),
        ("steel", wire, 8),
        ("steel", round_(-84, 5, 8.5)),
        ("seam", line((-236, 21), (-236, -7)), 5), ("seam", line((-216, 21), (-216, -7)), 5), ("seam", line((-190, 8), (-112, 8)), 5),
        ("brass", round_(-222, -24, 6)),
    ]


def rounds_at(n, tip=0.0):
    """The top round seen from the side, in the lips of a magazine."""
    y = -1.0
    return [("brass", poly((-148, y + 4.6), (-131, y + 4.6), (-131, y - 4.4), (-148, y - 4.4))), ("leather", path(("M", (-131, y + 4.3)), ("C", (-126, y + 4.2), (-122, y + 2.5), (-122, y)), ("C", (-122, y - 2.5), (-126, y - 4.1), (-131, y - 4.1)), ("z",)))]


def magazine(long):
    end = ammo.LONG[20 if long else 10]
    slot = mag_outline(26, end - 16, 11, 11)[:7]
    return rounds_at(1) + [("coal", poly(*mag_outline(1.5, end))), ("seam", line(*slot), 1.9), ("seam", line(*[q for q in mag_outline(26, end - 16, 20, 20)[:7]]), 1.9), ("steel", poly(*mag_outline(end - 4, end + 1.5, -1.5, 33, 2)))]


def cartridge(x, y, a=0.0, spent=False):
    c, s = np.cos(np.radians(a)), np.sin(np.radians(a))
    t = lambda p: [(k, [(x + c * u - s * v, y + s * u + c * v) for u, v in q]) for k, q in p]
    out = [] if spent else [("leather", t(path(("M", (-3.9, 17)), ("C", (-3.9, 21.5), (-2.2, 25), (0, 25)), ("C", (2.2, 25), (3.9, 21.5), (3.9, 17)), ("z",))))]
    return out + [("brass", t(poly((-4.25, 2.6), (4.25, 2.6), (4.25, 17.3), (-4.25, 17.3)))), ("brass", t(poly((-4.5, 0), (4.5, 0), (4.5, 1.5), (-4.5, 1.5))))]


def cartridges():
    return cartridge(-7, 6) + cartridge(4, 6) + cartridge(15, 6) + cartridge(-14.5, 0.2, -78) + cartridge(14, -3.5, -101, True)


def box():
    top, side = poly((-49, 20), (22, 31), (49, 14), (-22, 2)), poly((-49, 20), (-22, 2), (-22, -25), (-49, -7))
    front = poly((-22, 2), (49, 14), (49, -13), (-22, -25))
    return [("bone", top), ("bone", side), ("bone", front), ("red", poly((-22, -4), (49, 8), (49, -2), (-22, -14))), ("red", poly((-49, 14), (-22, -4), (-22, -14), (-49, 4))), ("seam", line((-10, -17.4), (18, -12.7)), 1.6), ("seam", line((-30, 17.6), (40, 19.5)), 0.0001)][:6]


def fit(parts, tilt):
    """Turn, scale and centre; then boxes and text."""
    c, s = np.cos(np.radians(tilt)), np.sin(np.radians(tilt))
    turned = [(m, [(k, [(c * x - s * y, -(s * x + c * y)) for x, y in q]) for k, q in p], *w) for m, p, *w in parts]

    def points(p):
        out, at = [], None
        for k, q in p:
            if k == "C":
                t = np.linspace(0, 1, 24)[:, None]
                a, b, d, e = map(np.array, (at, *q))
                out += list((1 - t) ** 3 * a + 3 * (1 - t) ** 2 * t * b + 3 * (1 - t) * t * t * d + t ** 3 * e)
            else:
                out += q
            at = q[-1] if q else at
        return np.array(out)
    size = lambda p, w: (points(p).min(0) - w / 2, points(p).max(0) + w / 2)
    ends = [size(p, (w[0] if w else 0)) for _, p, *w in turned]
    lo, hi = np.min([e[0] for e in ends], 0), np.max([e[1] for e in ends], 0)
    wide, high = hi - lo
    k = min(40 / wide, 40 / high, (1240 / (wide * high)) ** 0.5)
    mid = (lo + hi) / 2
    n = lambda v: f"{round(float(v), 2):g}"
    out = [[0, 0, 1]]
    for m, p, *w in turned:
        q = [(a, [((x - mid[0]) * k + 24, (y - mid[1]) * k + 24) for x, y in b]) for a, b in p]
        a, b = points(q).min(0), points(q).max(0)
        d = "".join(c_ + " ".join(f"{n(x)} {n(y)}" for x, y in r) for c_, r in q)
        out.append([m, d, *[float(n(v)) for v in (*a, *(b - a))]] + ([max(1.1, round(w[0] * k, 2))] if w else []))
    return out


if __name__ == "__main__":
    things = {"skorpion": fit(gun(), 22), "magazine20": fit(magazine(True), 28), "magazine10": fit(magazine(False), 28), "cartridges": fit(cartridges(), 0), "cartridgebox": fit(box(), 0)}
    with open(os.path.join(DATA, "icons.js"), "w") as f:
        f.write("// Pictures of the weapon's things, for THINGS in site/ui/icons.js. Written by\n// pipeline/icons.py from the measures of the model.\nconst ARMS_THINGS = {\n")
        for name, rows in things.items():
            f.write(f"  {name}: [\n" + "".join("    " + json.dumps(r, separators=(",", ":")) + ",\n" for r in rows) + "  ],\n")
        f.write('};\nif (typeof THINGS !== "undefined") Object.assign(THINGS, ARMS_THINGS);\n')
    print({k: len(v) - 1 for k, v in things.items()})
