"""Bent glass lettering. Every sign is a real tube with its own coloured light."""

from street import *

# Single strokes on a 4 by 6 grid.
STROKES = {
    "A": ["0,0 0,4 2,6 4,4 4,0", "0,2.4 4,2.4"],
    "B": ["0,0 0,6 3,6 4,5 4,4 3,3 0,3", "3,3 4,2 4,1 3,0 0,0"],
    "C": ["4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1"],
    "D": ["0,0 0,6 2.6,6 4,4.6 4,1.4 2.6,0 0,0"],
    "E": ["4,6 0,6 0,0 4,0", "0,3 3,3"],
    "F": ["4,6 0,6 0,0", "0,3 3,3"],
    "G": ["4,5 3,6 1,6 0,5 0,1 1,0 3,0 4,1 4,2.8 2.3,2.8"],
    "H": ["0,0 0,6", "4,0 4,6", "0,3 4,3"],
    "I": ["2,0 2,6"],
    "K": ["0,0 0,6", "4,6 0,2.6", "1.3,3.6 4,0"],
    "L": ["0,6 0,0 4,0"],
    "M": ["0,0 0,6 2,3 4,6 4,0"],
    "N": ["0,0 0,6 4,0 4,6"],
    "O": ["1,0 0,1 0,5 1,6 3,6 4,5 4,1 3,0 1,0"],
    "P": ["0,0 0,6 3,6 4,5 4,4 3,3 0,3"],
    "R": ["0,0 0,6 3,6 4,5 4,4 3,3 0,3", "2.2,3 4,0"],
    "S": ["4,5 3,6 1,6 0,5 0,4 1,3 3,3 4,2 4,1 3,0 1,0 0,1"],
    "T": ["0,6 4,6", "2,6 2,0"],
    "U": ["0,6 0,1 1,0 3,0 4,1 4,6"],
    "V": ["0,6 2,0 4,6"],
    "W": ["0,6 1,0 2,3.4 3,0 4,6"],
    "X": ["0,0 4,6", "0,6 4,0"],
    "Y": ["0,6 2,3 4,6", "2,3 2,0"],
    "7": ["0,6 4,6 1.6,0"],
    " ": [],
}
WORDS = ["BAR", "GIN", "ROOMS", "PAWN", "RADIO", "TONIC", "LATE", "HOTEL", "SMOKES", "CAFE"]
GAS = [
    ("ff2a1c", (1, 0.1, 0.05)),
    ("22d6ff", (0.1, 0.72, 1)),
    ("ff3a8c", (1, 0.12, 0.38)),
    ("3dffb0", (0.14, 1, 0.55)),
    ("ff7a18", (1, 0.32, 0.05)),
    ("8a6bff", (0.36, 0.22, 1)),
]
FLICKER = 9  # batches of this kind are redrawn with an unsteady supply


def stroke(points, r, col, emit):
    for a, b in zip(points, points[1:]):
        beam(a, b, r * 2, r * 2, col, "pane", emit)


def tubes(x, y, z, word, size, gas, vertical=False, faulty=None):
    """Lettering centred on x with its feet at z. `size` is the cap height."""
    col, rgb = GAS[gas % len(GAS)]
    k = size / 6
    step = 5.5 * k
    total = step * len(word) - 1.5 * k
    faulty = local.random() < 0.3 if faulty is None else faulty
    r = max(0.012, size * 0.034)
    start = len(faces)
    for i, letter in enumerate(word):
        ox = x - 2 * k if vertical else x - total / 2 + i * step
        oz = z - i * 7.6 * k if vertical else z
        for line in STROKES[letter]:
            points = []
            for pair in line.split():
                u, v = map(float, pair.split(","))
                points.append((ox + u * k, y, oz + v * k))
            stroke(points, r, col, 7)
    if faulty:
        mark_section(start, FLICKER)
    # Stand-offs and the painted tin behind the glass.
    w, h = (6 * k, 7.6 * k * len(word)) if vertical else (total + 3 * k, 8 * k)
    bottom = z - 7.6 * k * (len(word) - 1) - k if vertical else z - k
    box(x, y + 0.1, bottom, w, 0.06, h, "191a1c", "iron")
    for s in (-1, 1):
        box(x + s * w * 0.42, y + 0.05, bottom + h / 2, 0.02, 0.1, 0.02, steel)
    power = 3.2 * size * max(1, len(word) * 0.5)
    spots = max(1, round((h if vertical else w) / 1.6))
    for i in range(spots):
        t = (i + 0.5) / spots
        p = (x, y - 0.35, bottom + h * t) if vertical else (x - w / 2 + w * t, y - 0.35, bottom + h / 2)
        put = failing if faulty else light
        put(p, power * 2.2 / spots + 1.2, 6 + size * 3, rgb)


def blade(x, y, z, word, size, gas):
    """A projecting vertical sign, lettered on both sides."""
    drop = 7.6 * size / 6 * len(word)
    for a in (-pi / 2, pi / 2):
        with group(x, y, z, a):
            tubes(0, -0.14, 0, word, size, gas, True, faulty=False)
    for h in (0.5, -drop * 0.5, -drop + size):
        box(x, y + size * 0.62, z + h, 0.07, size * 0.7, 0.07, "b9b6ae", "chrome")
    box(x, y, z + size * 1.18, 0.24, size * 1.05, 0.12, "b9b6ae", "chrome")
