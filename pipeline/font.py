"""Draws and builds Lowtown, the typeface of the interface.

    pip install --target /tmp/spire-fontlibs fonttools brotli skia-pathops
    PYTHONPATH=/tmp/spire-fontlibs python3 pipeline/font.py [output folder]

Every glyph is drawn here from bars, straight diagonals and quarter ellipses;
nothing is taken from another font. One set of drawings makes all three
weights: W(a, b) is a measure that is `a` in Regular and `b` in Bold.

What makes it Lowtown:
  - the capitals have a low waist (Pen.waist), shared by E F H P R B K and G;
  - where a capital's waist meets its stem there is a straight cut (P R B K);
  - points are flat (A M N V W v w y 1 4) and strokes end upright or level.
"""

import sys
from pathlib import Path

import pathops
from fontTools.cu2qu import curve_to_quadratic
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.transform import Transform
from fontTools.pens.cu2quPen import Cu2QuPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import newTable

WEIGHTS = {400: ("Regular", 0.0), 500: ("Medium", 0.44), 700: ("Bold", 1.0)}
# Drawn on 1000 units to the em, stored on 2000: with whole-unit points, the
# short curves of small round parts would otherwise show kinks at large sizes.
FINE = 2
UPM = 1000 * FINE
# The same line as Jost: with line-height 1 its middle is 347.5 above the
# baseline, the middle of a capital.
ASCENT, DESCENT = 1070, -375
CAP, XH, ASC, DESC = 700, 480, 750, -210
AXIS = 320  # the middle of + - = and their kind, set for figures
OVER = 10  # how far round letters pass the lines
ROUND = 0.565  # handle length of a quarter curve; 0.552 is a true circle
BIG = 4000

t = 0.0  # weight being drawn, set by build()


def W(regular, bold):
    return regular + (bold - regular) * t


# ---------------------------------------------------------------- drawing kit


class Shape:
    """An outline that can be added to, cut and moved."""

    def __init__(self, path=None):
        self.path = path or pathops.Path()

    def _op(self, other, kind):
        return Shape(pathops.op(self.path, other.path, kind, fix_winding=True))

    def __add__(self, other):
        return self._op(other, pathops.PathOp.UNION)

    def __sub__(self, other):
        return self._op(other, pathops.PathOp.DIFFERENCE)

    def __and__(self, other):
        return self._op(other, pathops.PathOp.INTERSECTION)

    def through(self, *matrix):
        out = pathops.Path()
        self.path.draw(TransformPen(out.getPen(), matrix))
        return Shape(out)

    def move(self, dx, dy=0):
        return self.through(1, 0, 0, 1, dx, dy)

    def scale(self, sx, sy=None):
        return self.through(sx, 0, 0, sx if sy is None else sy, 0, 0)

    def turn(self, cx, cy):
        """Half a turn about a point."""
        return self.through(-1, 0, 0, -1, 2 * cx, 2 * cy)

    def mirror(self, cx):
        return self.through(-1, 0, 0, 1, 2 * cx, 0)

    def flip(self, cy):
        return self.through(1, 0, 0, -1, 0, 2 * cy)

    @property
    def box(self):
        return self.path.bounds


def draw(start, *steps):
    """A closed outline. Steps:
    (x, y)                line
    ("v", x, y[, k])      quarter ellipse that leaves upright and arrives level
    ("h", x, y[, k])      quarter ellipse that leaves level and arrives upright
    ("c", x1,y1,x2,y2,x,y) any cubic
    """
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo(start)
    x0, y0 = start
    for step in steps:
        if not isinstance(step[0], str):
            pen.lineTo(step)
            x0, y0 = step
            continue
        kind, *n = step
        if kind == "c":
            a, b, (x, y) = (n[0], n[1]), (n[2], n[3]), n[4:]
        else:
            x, y = n[:2]
            k = n[2] if len(n) > 2 else ROUND
            if kind == "v":
                a, b = (x0, y0 + (y - y0) * k), (x - (x - x0) * k, y)
            else:
                a, b = (x0 + (x - x0) * k, y0), (x, y - (y - y0) * k)
        # Quadratic from the start: the boolean operations are exact on them,
        # and it is what the font stores.
        quad = curve_to_quadratic([(x0, y0), a, b, (x, y)], 0.25)
        pen.qCurveTo(*quad[1:])
        x0, y0 = x, y
    pen.closePath()
    return Shape(path)


def poly(*points):
    return draw(*points)


def bar(x0, y0, x1, y1):
    return poly((x0, y0), (x1, y0), (x1, y1), (x0, y1))


def egg(x0, y0, x1, y1, cx=None, cy=None, k=ROUND):
    """An ellipse whose widest and highest points may sit off centre."""
    cx = (x0 + x1) / 2 if cx is None else cx
    cy = (y0 + y1) / 2 if cy is None else cy
    return draw(
        (cx, y0), ("h", x1, cy, k), ("v", cx, y1, k), ("h", x0, cy, k), ("v", cx, y0, k)
    )


def ring(x0, y0, x1, y1, side, top, k=ROUND, right=None, bottom=None, cx=None, cy=None):
    right = side if right is None else right
    bottom = top if bottom is None else bottom
    cx = (x0 + x1) / 2 if cx is None else cx
    cy = (y0 + y1) / 2 if cy is None else cy
    return egg(x0, y0, x1, y1, cx, cy, k) - egg(
        x0 + side, y0 + bottom, x1 - right, y1 - top, cx, cy, k
    )


def level(run, rise, weight):
    """Length of the level cut through a diagonal stroke of a given weight."""
    return weight * (run * run + rise * rise) ** 0.5 / abs(rise)


def diag(xa, ya, xb, yb, weight):
    """Diagonal stroke with level ends; xa and xb are its left edges."""
    c = level(xb - xa, yb - ya, weight)
    return poly((xa, ya), (xa + c, ya), (xb + c, yb), (xb, yb))


def vee(x0, x1, top, bottom, flat, weight):
    """V with a flat point, drawn from its outer edges."""
    mid = (x0 + x1) / 2
    run = mid - flat / 2 - x0
    c = level(run, top - bottom, weight)
    inner = top - (mid - x0 - c) * (top - bottom) / run
    return poly(
        (x0, top), (mid - flat / 2, bottom), (mid + flat / 2, bottom), (x1, top),
        (x1 - c, top), (mid, inner), (x0 + c, top),
    )  # fmt: skip


def open_ring(x0, y0, cut, y1, side, top, cx, reach, left=False):
    """A ring with an upright cut on its right (or left) side.

    On the open side the curve is drawn wider than the letter, so the stroke is
    still close to level where it is cut and the letter stays open.
    """
    if left:
        shape = ring(cut - side - reach, y0, x0, y1, side, top, cx=cx)
        return shape - bar(-BIG, -BIG, cut, BIG)
    shape = ring(x0, y0, cut + side + reach, y1, side, top, cx=cx)
    return shape - bar(cut, -BIG, BIG, BIG)


def wedge(x, y, face, a, b, wa, wb):
    """Two strokes from an upright face at (x, y), as in K and <.

    a and b are the ends (left edge, height) of the upper and the lower stroke.
    """

    def inner(start, end, weight):
        c = level(end[0] - start[0], end[1] - start[1], weight)
        return c, (end[1] - start[1]) / (end[0] - start[0])

    top, low = (x, y + face / 2), (x, y - face / 2)
    ca, sa = inner(top, a, wa)
    cb, sb = inner(low, b, wb)
    # Where the two inner edges meet
    px = (b[1] - a[1] + sa * (a[0] + ca) - sb * (b[0] + cb)) / (sa - sb)
    py = a[1] + sa * (px - a[0] - ca)
    return poly(low, b, (b[0] + cb, b[1]), (px, py), (a[0] + ca, a[1]), a, top)


def zigzag(w, top, flat, weight):
    """W: two V that share their middle stroke ends exactly."""
    c = weight
    for _ in range(20):
        half = (w + c) / 2
        c = level(half / 2 - flat / 2, top, weight)
    return vee(0, half, top, 0, flat, weight) + vee(w - half, w, top, 0, flat, weight)


def nib(across, down, start, *curves):
    """A stroke along a centre line with an elliptical nib: `across` thick when
    it runs upright, `down` when it runs level."""
    k = across / down
    path = pathops.Path()
    pen = path.getPen()
    pen.moveTo((start[0], start[1] * k))
    for c in curves:
        if len(c) == 2:
            pen.lineTo((c[0], c[1] * k))
        else:
            pen.curveTo(*((c[i], c[i + 1] * k) for i in (0, 2, 4)))
    pen.endPath()
    path.stroke(across, pathops.LineCap.BUTT_CAP, pathops.LineJoin.ROUND_JOIN, 4)
    path.convertConicsToQuads(0.3)
    path.simplify(fix_winding=True)
    flat = pathops.Path()
    path.draw(Cu2QuPen(flat.getPen(), 0.4))
    return Shape(flat).scale(1, 1 / k)


def lobe(x0, y0, x1, y1, side, top, start=None, bottom=None, k=ROUND):
    """The bowl of D P B: level strokes from x0, closed by a half round."""
    bottom = top if bottom is None else bottom
    start = max(x0, x1 - (y1 - y0) / 2) if start is None else start
    cy = (y0 + y1) / 2
    outer = draw((x0, y0), (start, y0), ("h", x1, cy, k), ("v", start, y1, k), (x0, y1))
    inner = draw(
        (x0 - 1, y0 + bottom), (start, y0 + bottom), ("h", x1 - side, cy, k),
        ("v", start, y1 - top, k), (x0 - 1, y1 - top),
    )  # fmt: skip
    return outer - inner


def ess(w, y0, y1, side, end, spine, cut_top, cut_bottom, lean=0.0, k=ROUND, reach=0.5, ext=0.2):
    """S: one outline, so that the spine is a single smooth stroke.

    `lean` moves the waist up from the middle; `reach` is how flat the spine is.
    """
    mid = (y0 + y1) / 2 + lean
    left = W(12, 10) * w / 450
    up = (y1 + mid) / 2  # heights of the widest points of the two bowls
    down = (y0 + mid) / 2
    hand = (up - down) * reach
    dx, dy = w - side - left, (up - down) - hand
    size = (dx * dx + dy * dy) ** 0.5
    # Outside and inside, the widest points sit in the middle of their curves.
    out, into = up - spine * 0.23, up + spine / 4 - end / 2
    low_out, low_into = down + up - out, down + up - into
    # Leaving the outside later than the inside is what gives the spine its body.
    need = (spine - side * dy / size) * size / dx
    late = (need - (into - out)) * 2 / 3
    cx1, cx2 = w * 0.51, w * 0.49  # the top and the foot
    far, near = cut_top + side + w * ext, cut_bottom - side - w * ext
    body = draw(
        (far - side, up),
        ("v", cx1, y1 - end, k),
        ("h", left + side, into, k),
        ("c", left + side, into - hand + late, w, low_out + hand + late, w, low_out),
        ("v", cx2, y0, k),
        ("h", near, down, k),
        (near + side, down),
        ("v", cx2, y0 + end, k),
        ("h", w - side, low_into, k),
        ("c", w - side, low_into + hand - late, left, out - hand - late, left, out),
        ("v", cx1, y1, k),
        ("h", far, up, k),
    )
    return (
        body
        - bar(cut_top, up - 1, BIG, BIG)
        - bar(-BIG, -BIG, cut_bottom, down + 1)
    )


# ------------------------------------------------------------------- measures


class Pen:
    """Stroke weights for the weight being drawn."""

    def __init__(self):
        self.V = W(87, 158)  # capital stem
        self.H = W(75, 130)  # capital bar
        self.R = self.V * 1.04  # side of a round capital
        self.v = W(82, 146)  # the same for small letters
        self.h = W(71, 116)
        self.r = self.v * 1.03
        self.D = W(79, 142)  # capital diagonal
        self.d = W(74, 124)  # small diagonal
        # The waist rises a little with weight, to keep the lower counters open.
        self.waist = W(300, 312)
        self.cut = W(38, 40)  # the straight cut at the waist
        # Side bearings: upright, round, diagonal
        self.Cs, self.Cr, self.Cd = W(85, 77), W(43, 37), W(8, 5)
        self.ls, self.lr, self.ld = W(74, 65), W(37, 35), W(8, 6)
        self.dot = W(108, 170)
        self.fig = W(560, 626)  # width of every figure


GLYPHS = {}


def glyph(char, left, right, width=None):
    """Registers a drawing. left and right are side bearings: the name of a
    measure in Pen, a (regular, bold) pair or a number. width sets the advance
    instead and centres the drawing."""

    def add(fn):
        GLYPHS[char] = (fn, left, right, width)
        return fn

    return add


# ------------------------------------------------------------------- capitals


@glyph("A", "Cd", "Cd")
def _(p):
    w, y = W(640, 730), 205
    flat = W(92, 150)
    a = vee(0, w, CAP, 0, flat, p.D).flip(CAP / 2)
    inside = poly((0, 0), ((w - flat) / 2, CAP), ((w + flat) / 2, CAP), (w, 0))
    return a + (bar(0, y - p.H / 2, w, y + p.H / 2) & inside)


def slit(p):
    """The cut that frees the waist of P R B from the stem."""
    return bar(p.V, p.waist - p.H / 2 - 9, p.V + p.cut, p.waist + p.H / 2 + 9)


@glyph("B", "Cs", (44, 38))
def _(p):
    lo, hi, h = p.waist - p.H / 2, p.waist + p.H / 2, p.H * W(1, 0.93)
    top = lobe(p.V / 2, lo, W(408, 474), CAP, p.V, h, bottom=p.H)
    low = lobe(p.V / 2, 0, W(440, 516), hi, p.R, p.H, bottom=h)
    return bar(0, 0, p.V, CAP) + (top + low - slit(p))


@glyph("C", "Cr", (28, 24))
def _(p):
    return open_ring(0, -OVER, W(574, 604), CAP + OVER, p.R, p.H * 1.03, W(352, 370), W(110, 100))


@glyph("D", "Cs", "Cr")
def _(p):
    return bar(0, 0, p.V, CAP) + lobe(p.V / 2, 0, W(590, 640), CAP, p.R, p.H)


@glyph("E", "Cs", (50, 42))
def _(p):
    w = W(396, 440)
    return (
        bar(0, 0, p.V, CAP)
        + bar(0, 0, w, p.H)
        + bar(0, CAP - p.H, w, CAP)
        + bar(0, p.waist - p.H / 2, w * 0.86, p.waist + p.H / 2)
    )


@glyph("F", "Cs", (34, 28))
def _(p):
    w = W(384, 428)
    return (
        bar(0, 0, p.V, CAP)
        + bar(0, CAP - p.H, w, CAP)
        + bar(0, p.waist - p.H / 2, w * 0.86, p.waist + p.H / 2)
    )


@glyph("G", "Cr", (50, 44))
def _(p):
    w, cx, hi = W(684, 722), W(350, 368), p.waist + p.H / 2
    upper = open_ring(0, -OVER, W(584, 612), CAP + OVER, p.R, p.H * 1.03, cx, W(110, 100))
    upper = upper - bar(cx, -BIG, BIG, CAP / 2)
    disc = egg(0, -OVER, w, CAP + OVER, cx)
    lower = ring(0, -OVER, w, CAP + OVER, p.R, p.H * 1.03, cx=cx) - bar(cx, hi, BIG, BIG)
    return upper + lower + (bar(W(384, 384), hi - p.H, w - p.R / 2, hi) & disc)


@glyph("H", "Cs", "Cs")
def _(p):
    w = W(532, 604)
    return (
        bar(0, 0, p.V, CAP)
        + bar(w - p.V, 0, w, CAP)
        + bar(0, p.waist - p.H / 2, w, p.waist + p.H / 2)
    )


@glyph("I", "Cs", "Cs")
def _(p):
    return bar(0, 0, p.V, CAP)


@glyph("J", (22, 16), "Cs")
def _(p):
    w, y = W(326, 380), W(196, 212)
    hook = ring(-p.R - W(70, 70), -OVER, w, 2 * y + OVER, p.R, p.H, right=p.V, cx=W(122, 138))
    hook = hook - bar(-BIG, y, BIG, BIG) - bar(-BIG, -BIG, 0, BIG)
    return hook + bar(w - p.V, y - 1, w, CAP)


@glyph("K", "Cs", (6, 0))
def _(p):
    w, x = W(494, 590), p.V + p.cut
    a = w - W(14, 12) - level(290, 350, p.D)
    b = w - level(290, 260, p.D * 1.03)
    return bar(0, 0, p.V, CAP) + wedge(x, p.waist, W(96, 160), (a, CAP), (b, 0), p.D, p.D * 1.03)


@glyph("L", "Cs", (22, 16))
def _(p):
    return bar(0, 0, p.V, CAP) + bar(0, 0, W(360, 412), p.H)


@glyph("M", "Cs", "Cs")
def _(p):
    w = W(650, 724)
    mid = vee(0, w, CAP, W(150, 130), W(84, 136), p.D)
    return bar(0, 0, p.V, CAP) + bar(w - p.V, 0, w, CAP) + mid


@glyph("N", "Cs", "Cs")
def _(p):
    w = W(560, 620)
    c = level(w - p.V, CAP, p.D * 1.02)
    d = poly((0, CAP), (c, CAP), (w, 0), (w - c, 0))
    return bar(0, 0, p.V, CAP) + bar(w - p.V, 0, w, CAP) + d


@glyph("O", "Cr", "Cr")
def _(p):
    return ring(0, -OVER, W(700, 742), CAP + OVER, p.R, p.H * 1.03)


@glyph("P", "Cs", (36, 30))
def _(p):
    b = lobe(p.V / 2, p.waist - p.H / 2, W(428, 492), CAP, p.R, p.H)
    return bar(0, 0, p.V, CAP) + (b - slit(p))


@glyph("Q", "Cr", "Cr")
def _(p):
    w = W(700, 742)
    c = level(210, 220, p.D)
    tail = diag(w + W(12, 14) - c, -OVER - 22, w * W(0.57, 0.575), W(184, 166), p.D)
    return ring(0, -OVER, w, CAP + OVER, p.R, p.H * 1.03) + tail


@glyph("R", "Cs", (12, 8))
def _(p):
    w = W(432, 500)
    b = lobe(p.V / 2, p.waist - p.H / 2, w, CAP, p.R, p.H) - slit(p)
    c = level(200, 300, p.D * 1.03)
    leg = diag(w + W(22, 18) - c, 0, W(206, 214), p.waist, p.D * 1.03)
    return bar(0, 0, p.V, CAP) + b + leg


@glyph("S", (40, 34), (42, 36))
def _(p):
    w = W(452, 516)
    return ess(w, -OVER, CAP + OVER, p.V * W(1, 0.97), p.H * W(1, 0.95), W(83, 140), w * 0.9, w * 0.07, lean=8)


@glyph("T", (14, 10), (14, 10))
def _(p):
    w = W(462, 530)
    return bar(0, CAP - p.H, w, CAP) + bar(w / 2 - p.V / 2, 0, w / 2 + p.V / 2, CAP)


@glyph("U", (80, 70), (80, 70))
def _(p):
    w = W(494, 562)
    y = W(236, 262)
    u = ring(0, -OVER, w, 2 * y + OVER, p.V, p.H * 1.03) - bar(-BIG, y, BIG, BIG)
    return u + bar(0, y - 1, p.V, CAP) + bar(w - p.V, y - 1, w, CAP)


@glyph("V", "Cd", "Cd")
def _(p):
    return vee(0, W(630, 718), CAP, 0, W(88, 146), p.D)


@glyph("W", (12, 6), (12, 6))
def _(p):
    return zigzag(W(940, 1060), CAP, W(86, 138), p.D)


@glyph("X", (12, 6), (12, 6))
def _(p):
    w = W(560, 660)
    c = level(w - 2 * p.D, CAP, p.D)
    inset = W(22, 22)
    return poly((0, 0), (c, 0), (w - inset, CAP), (w - inset - c, CAP)) + poly(
        (w, 0), (w - c, 0), (inset, CAP), (inset + c, CAP)
    )


@glyph("Y", (6, 2), (6, 2))
def _(p):
    w = W(570, 660)
    y = p.waist - W(34, 40)
    fork = vee(0, w, CAP, y, p.V, p.D)
    return fork + bar(w / 2 - p.V / 2, 0, w / 2 + p.V / 2, y + 1)


@glyph("Z", (32, 26), (32, 26))
def _(p):
    w = W(486, 556)
    c = level(w - p.D, CAP - 2 * p.H, p.D)
    d = poly((0, p.H), (c, p.H), (w, CAP - p.H), (w - c, CAP - p.H))
    return d + bar(0, 0, w, p.H) + bar(0, CAP - p.H, w, CAP)


# -------------------------------------------------------------- small letters


def bowl(p, w):
    """The round part of b d p q g, for a stem on the left.

    The counter runs a little way under the stem, so the round thins as it
    arrives and the join stays light.
    """
    bite = W(34, 40)
    cx = W(254, 276)
    outer = egg(p.v * 0.45, -OVER, w, XH + OVER, cx=cx)
    inner = egg(p.v - bite, p.h - OVER, w - p.r, XH + OVER - p.h, cx=cx - 6)
    return outer - inner - bar(-BIG, -BIG, p.v * 0.6, BIG)


@glyph("a", (32, 26), (66, 54))
def _(p):
    w = W(376, 424)
    top, low = W(334, 330), W(284, 298)
    roof = ring(W(36, 32) - p.v - W(70, 60), 2 * top - XH - OVER, w, XH + OVER, p.v, p.h, cx=W(196, 218))
    roof = roof - bar(-BIG, -BIG, W(36, 32), BIG) - bar(-BIG, -BIG, BIG, top)
    cy = (low - OVER) / 2
    outer = egg(0, -OVER, w + 40, low, cx=W(176, 200), cy=cy)
    inner = egg(p.r * 0.98, p.h * 0.95 - OVER, w - p.v + 60, low - p.h * W(0.9, 0.86), cx=W(186, 212), cy=cy)
    belly = outer - inner - bar(w - p.v / 2, -BIG, BIG, BIG)
    return roof + belly + bar(w - p.v, 0, w, top + 1)


@glyph("b", "ls", "lr")
def _(p):
    return bar(0, 0, p.v, ASC) + bowl(p, W(466, 512))


@glyph("c", "lr", (18, 14))
def _(p):
    return open_ring(0, -OVER, W(398, 436), XH + OVER, p.r, p.h * 1.02, W(244, 264), W(76, 66))


@glyph("d", "lr", "ls")
def _(p):
    w = W(466, 512)
    return (bar(0, 0, p.v, ASC) + bowl(p, w)).mirror(w / 2)


@glyph("e", "lr", (34, 28))
def _(p):
    w, cx = W(468, 512), W(234, 256)
    y = W(212, 194)  # underside of the bar
    upper = ring(0, -OVER, w, XH + OVER, p.r, p.h) - bar(cx, -BIG, BIG, y)
    lower = open_ring(0, -OVER, W(420, 460), XH + OVER, p.r, p.h * 1.02, cx, W(100, 80))
    lower = lower - bar(-BIG, W(180, 164), BIG, BIG)
    return upper + lower + bar(p.v / 2, y, w - p.v / 2, y + p.h * 0.93)


@glyph("f", (16, 12), (-4, -8))
def _(p):
    x, w, y, top = W(76, 70), W(292, 346), W(586, 576), ASC + OVER
    hook = open_ring(x, 2 * y - top, w, top, p.v, p.h, W(262, 304), W(60, 50))
    return (hook - bar(-BIG, -BIG, BIG, y)) + bar(x, 0, x + p.v, y + 1) + bar(0, XH - p.h, W(268, 324), XH)


@glyph("g", "lr", "ls")
def _(p):
    w, y, low = W(466, 512), W(-20, -16), DESC - OVER
    hook = open_ring(w, low, W(48, 46), 2 * y - low, p.v, p.h, W(226, 246), W(90, 70), left=True)
    hook = hook - bar(-BIG, y, BIG, BIG)
    return bowl(p, w).mirror(w / 2) + hook + bar(w - p.v, y - 1, w, XH)


def arch(p, w, x=0):
    """Shoulder and right leg of n m h, for a stem whose left edge is at x."""
    bite = W(30, 34)
    spring = W(286, 280)
    cx = x + p.v + (w - x - 2 * p.v) * W(0.5, 0.52)
    outer = draw(
        (x + p.v * 0.5, 0), (w, 0), (w, spring), ("v", cx + 6, XH + OVER),
        ("h", x + p.v * 0.5, spring - 40),
    )  # fmt: skip
    inner = draw(
        (x + p.v - bite, -1), (w - p.v, -1), (w - p.v, spring - 4),
        ("v", cx, XH + OVER - p.h), ("h", x + p.v - bite, spring - 56),
    )  # fmt: skip
    return outer - inner - bar(-BIG, -BIG, x + p.v * 0.6, BIG)


@glyph("h", "ls", (68, 56))
def _(p):
    return bar(0, 0, p.v, ASC) + arch(p, W(382, 440))


@glyph("i", "ls", "ls")
def _(p):
    r = p.dot / 2
    return bar(0, 0, p.v, XH) + egg(p.v / 2 - r, 640 - r, p.v / 2 + r, 640 + r)


@glyph("j", (-30, -30), "ls")
def _(p):
    w, r = W(178, 226), p.dot / 2
    y = W(-60, -50)
    hook = ring(W(-190, -190), DESC - OVER, w, 200, p.v, p.h, cx=W(-6, -6), cy=y)
    hook = hook - bar(-BIG, y, BIG, BIG) - bar(-BIG, -BIG, 0, BIG)
    x = w - p.v / 2
    return hook + bar(w - p.v, y - 1, w, XH) + egg(x - r, 640 - r, x + r, 640 + r)


@glyph("k", "ls", (4, 0))
def _(p):
    w = W(388, 466)
    a = w - W(14, 12) - level(260, 300, p.d)
    # The arm runs on under the stem, so its lower edge meets the stem cleanly.
    x, y = p.v - W(60, 90), W(146, 180)
    x, y = x - (a - x) * 0.4, y - (XH - y) * 0.4
    arm = diag(x, y, a, XH, p.d)
    leg = diag(w - level(190, 270, p.d * 1.05), 0, W(120, 142), W(286, 286), p.d * 1.05)
    under = poly((x, y), (a, XH), (w, XH), (w, 0), (x, 0))
    return bar(0, 0, p.v, ASC) + (arm - bar(-BIG, -BIG, p.v / 2, BIG) - bar(-BIG, -BIG, BIG, 0)) + (leg & under)


@glyph("l", "ls", (20, 16))
def _(p):
    w, y = W(176, 232), W(112, 134)
    tail = open_ring(0, 0, w, 2 * y, p.v, p.h, W(150, 196), W(60, 40)) - bar(-BIG, y, BIG, BIG)
    return tail + bar(0, y - 1, p.v, ASC)


@glyph("m", "ls", (68, 56))
def _(p):
    a, w = W(355, 400), W(638, 724)
    first = arch(p, a)
    return bar(0, 0, p.v, XH) + first + arch(p, w, a - p.v)


@glyph("n", "ls", (68, 56))
def _(p):
    return bar(0, 0, p.v, XH) + arch(p, W(382, 440))


@glyph("o", "lr", "lr")
def _(p):
    return ring(0, -OVER, W(490, 530), XH + OVER, p.r, p.h * 1.02)


@glyph("p", "ls", "lr")
def _(p):
    return bar(0, DESC, p.v, XH) + bowl(p, W(466, 512))


@glyph("q", "lr", "ls")
def _(p):
    w = W(466, 512)
    return (bar(0, DESC, p.v, XH) + bowl(p, w)).mirror(w / 2)


@glyph("r", "ls", (8, 4))
def _(p):
    w = W(256, 310)
    return bar(0, 0, p.v, XH) + (arch(p, W(410, 480)) - bar(w, -BIG, BIG, BIG) - bar(p.v, -BIG, BIG, 260))


@glyph("s", (30, 25), (30, 25))
def _(p):
    w = W(344, 392)
    return ess(w, -OVER, XH + OVER, p.v * W(1, 0.95), p.h * W(0.98, 0.93), W(76, 116), w * 0.9, w * 0.07, lean=5)


@glyph("t", (14, 10), (16, 12))
def _(p):
    x, w, y = W(76, 70), W(262, 314), W(120, 136)
    tail = open_ring(x, 0, w, 2 * y, p.v, p.h, x + W(158, 196), W(60, 40)) - bar(-BIG, y, BIG, BIG)
    return tail + bar(x, y - 1, x + p.v, 628) + bar(0, XH - p.h, W(256, 310), XH)


@glyph("u", (68, 56), "ls")
def _(p):
    w = W(382, 440)
    return (bar(0, 0, p.v, XH) + arch(p, w)).turn(w / 2, XH / 2)


@glyph("v", "ld", "ld")
def _(p):
    return vee(0, W(428, 500), XH, 0, W(80, 128), p.d)


@glyph("w", (10, 5), (10, 5))
def _(p):
    return zigzag(W(656, 766), XH, W(78, 118), p.d)


@glyph("x", (10, 5), (10, 5))
def _(p):
    w = W(408, 494)
    c = level(w - 2 * p.d, XH, p.d)
    i = W(12, 12)
    return poly((0, 0), (c, 0), (w - i, XH), (w - i - c, XH)) + poly(
        (w, 0), (w - c, 0), (i, XH), (i + c, XH)
    )


@glyph("y", "ld", "ld")
def _(p):
    w, f = W(428, 500), W(80, 128)
    v = vee(0, w, XH, 0, f, p.d)
    run = w / 2 - f / 2
    c = level(run, XH, p.d)
    foot = w - run * (XH - DESC) / XH
    return v + poly((w - c, XH), (w, XH), (foot, DESC), (foot - c, DESC))


@glyph("z", (28, 22), (28, 22))
def _(p):
    w = W(372, 432)
    c = level(w - p.d, XH - 2 * p.h, p.d)
    d = poly((0, p.h), (c, p.h), (w, XH - p.h), (w - c, XH - p.h))
    return d + bar(0, 0, w, p.h) + bar(0, XH - p.h, w, XH)


# -------------------------------------------------------------------- figures
# All ten share one width. Drawn a touch lighter than capitals and centred.


@glyph("0", 0, 0, "fig")
def _(p):
    return ring(0, -OVER, W(456, 516), CAP + OVER, p.R, p.H, k=0.6)


@glyph("1", 0, 0, "fig")
def _(p):
    x, slope, thick = 176, 118, W(92, 152)  # stem, fall of the flag, its height
    flag = poly(
        (x + p.V, CAP), (x, CAP), (0, CAP - slope), (0, CAP - slope - thick),
        (x + 10, CAP - W(92, 146)), (x + p.V, CAP - 90),
    )  # fmt: skip
    return bar(x, 0, x + p.V, CAP) + flag


@glyph("2", 0, 0, "fig")
def _(p):
    w, top = W(440, 500), CAP + OVER
    r, yr = W(424, 484), W(502, 500)
    cx, cut = W(212, 240), W(26, 22)
    far = cut - p.V - W(70, 60)
    c = level(280, 300, p.D)
    body = draw(
        (far, yr), ("v", cx, top), ("h", r, yr),
        ("c", r, yr - W(130, 120), W(330, 390), W(330, 340), c, p.H), (0, p.H),
        ("c", W(270, 250), W(330, 320), r - p.V, yr - W(120, 80), r - p.V, yr),
        ("v", cx, top - p.H), ("h", far + p.V, yr),
    )  # fmt: skip
    return (body - bar(-BIG, yr - 1, cut, BIG) - bar(-BIG, yr - 1, far + p.V + 2, yr + 60)) + bar(0, 0, w, p.H)


@glyph("3", 0, 0, "fig")
def _(p):
    top, w1, w2 = CAP + OVER, W(424, 484), W(452, 514)
    mid, cx = W(376, 372), W(212, 240)
    u0, l1 = mid - p.H / 2, mid + p.H / 2
    a = open_ring(w1, u0, W(30, 24), top, p.V, p.H, cx, W(70, 60), left=True)
    a = a - bar(-BIG, -BIG, cx, (u0 + top) / 2)
    b = open_ring(w2, -OVER, 0, l1, p.R, p.H, cx, W(80, 66), left=True)
    b = b - bar(-BIG, (l1 - OVER) / 2, cx, BIG)
    return a + b + bar(W(140, 146), u0, cx + 1, l1)


@glyph("4", 0, 0, "fig")
def _(p):
    w, x, y = W(476, 546), W(300, 334), 158
    a, b = (0, y + p.H), (x - W(22, 30), CAP)
    c = level(b[0] - a[0], b[1] - a[1], p.D)
    d = poly(a, b, (b[0] + c, CAP), (c, y + p.H))
    return d + bar(0, y, w, y + p.H) + bar(x, 0, x + p.V, CAP)


@glyph("5", 0, 0, "fig")
def _(p):
    w, top, cx, x = W(450, 512), W(446, 452), W(206, 232), W(38, 28)
    cy = (top - OVER) / 2
    tail = open_ring(w, -OVER, 0, top, p.R, p.H, cx, W(80, 66), left=True)
    tail = tail - bar(-BIG, cy, cx, BIG)
    # The bowl leaves the upright almost level, and trims its foot.
    lead = open_ring(w, -OVER, x, top, p.R, p.H, cx, W(80, 66), left=True)
    lead = lead - bar(-BIG, -BIG, BIG, cy)
    return tail + lead + bar(x, W(380, 370), x + p.V * 0.96, CAP) + bar(x, CAP - p.H, W(418, 476), CAP)


@glyph("6", 0, 0, "fig")
def _(p):
    w, top, cx, cut = W(456, 520), W(440, 450), W(276, 310), W(404, 456)
    cy = (top - OVER) / 2
    # The back is the left side of the bowl carried on up to the top line.
    far = cut + p.R + W(120, 100)
    outer = draw((0, cy), ("v", cx, CAP + OVER, 0.59), ("h", far, cy), (0, cy - 1))
    inner = draw((p.R, cy - 2), ("v", cx, CAP + OVER - p.H, 0.59), ("h", far - p.R, cy - 2))
    back = outer - inner - bar(cut, -BIG, BIG, BIG) - bar(cx, -BIG, BIG, W(520, 520))
    return ring(0, -OVER, w, top, p.R, p.H) + back


@glyph("7", 0, 0, "fig")
def _(p):
    w = W(446, 510)
    x = W(96, 84)
    c = level(w - x - p.D, CAP, p.D * 1.04)
    s = (w - x - c) / CAP  # slope of the stroke
    return bar(0, CAP - p.H, w, CAP) + poly((x, 0), (x + c, 0), (w, CAP), (w - c, CAP))


@glyph("8", 0, 0, "fig")
def _(p):
    w, i, mid = W(460, 526), W(26, 26), W(372, 372)
    top = ring(i, mid - p.H * 0.48, w - i, CAP + OVER, p.V, p.H * 0.97)
    low = ring(0, -OVER, w, mid + p.H * 0.48, p.R, p.H)
    return top + low


@glyph("9", 0, 0, "fig")
def _(p):
    return GLYPHS["6"][0](p).turn(W(228, 260), CAP / 2)


# ------------------------------------------------- punctuation, signs, arrows


def dot(p, x, y, size=None):
    """A round dot; x is its left edge and y its foot."""
    d = size or p.dot
    return egg(x, y, x + d, y + d)


def tick(p, height=None, size=1.0):
    """The leaning wedge of comma and quotes, thick end up."""
    a, b, hgt = W(100, 160) * size, W(58, 92) * size, height or W(200, 236)
    lean = W(44, 40) * size
    return poly((0, 0), (b, 0), (lean + a, hgt), (lean, hgt))


@glyph(".", (66, 48), (66, 48))
def _(p):
    return dot(p, 0, -6)


@glyph(",", (44, 30), (66, 48))
def _(p):
    return tick(p).move(0, W(-106, -106))


@glyph(":", (74, 56), (74, 56))
def _(p):
    return dot(p, 0, -6) + dot(p, 0, XH - p.dot + 6)


@glyph(";", (50, 36), (74, 56))
def _(p):
    return tick(p).move(0, W(-106, -106)) + dot(p, W(40, 26), XH - p.dot + 6)


@glyph("…", (66, 48), (66, 48))
def _(p):
    s = W(236, 270)
    return dot(p, 0, -6) + dot(p, s, -6) + dot(p, 2 * s, -6)


@glyph("·", (66, 48), (66, 48))
def _(p):
    return dot(p, 0, AXIS - 20 - p.dot / 2)


@glyph("•", (66, 48), (66, 48))
def _(p):
    s = W(200, 240)
    return dot(p, 0, AXIS - 20 - s / 2, s)


@glyph("!", (80, 62), (80, 62))
def _(p):
    d, x = p.dot, p.V / 2
    return dot(p, 0, -6) + poly(
        (d / 2 - x * 0.82, W(196, 226)), (d / 2 + x * 0.82, W(196, 226)), (d / 2 + x * 1.08, CAP), (d / 2 - x * 1.08, CAP)
    )


@glyph("?", (28, 22), (40, 32))
def _(p):
    w, x = W(388, 456), W(150, 156)
    top = CAP + OVER
    cx, cy = W(184, 214), W(508, 502)
    hook = open_ring(w, 2 * cy - top, 0, top, p.V, p.H, cx, W(60, 50), left=True)
    hook = hook - bar(-BIG, -BIG, BIG, cy)
    # From the widest point the stroke turns back in and drops upright.
    turn = draw(
        (w, cy + 1), (w, cy), ("c", w, W(360, 340), x + p.V, W(376, 380), x + p.V, W(236, 262)),
        (x + p.V, W(196, 226)), (x, W(196, 226)), (x, W(236, 262)),
        ("c", x, W(420, 430), w - p.V, W(390, 380), w - p.V, cy), (w - p.V, cy + 1),
    )  # fmt: skip
    return hook + turn + dot(p, x + p.V / 2 - p.dot / 2, -6)


@glyph("'", (72, 54), (72, 54))
def _(p):
    a, b, y = W(84, 140), W(62, 104), W(486, 470)
    return poly((a / 2 - b / 2, y), (a / 2 + b / 2, y), (a, CAP), (0, CAP))


@glyph('"', (72, 54), (72, 54))
def _(p):
    one = GLYPHS["'"][0](p)
    return one + one.move(W(156, 226))


@glyph("’", (44, 30), (44, 30))
def _(p):
    h = W(200, 236)
    return tick(p, h).move(0, CAP + OVER - h)


@glyph("‘", (44, 30), (44, 30))
def _(p):
    return GLYPHS["’"][0](p).turn(W(72, 100), CAP + OVER - W(100, 118))


@glyph("”", (44, 30), (44, 30))
def _(p):
    one = GLYPHS["’"][0](p)
    return one + one.move(W(174, 232))


@glyph("“", (44, 30), (44, 30))
def _(p):
    one = GLYPHS["‘"][0](p)
    return one + one.move(W(174, 232))


def level_bar(width):
    def fn(p):
        return bar(0, 262 - p.h / 2, width, 262 + p.h / 2)

    return fn


glyph("-", (44, 34), (44, 34))(level_bar(236))
glyph("–", 40, 40)(level_bar(440))
glyph("—", 40, 40)(level_bar(840))


@glyph("_", 0, 0)
def _(p):
    return bar(0, -130 - p.h, 500, -130)


def chevron(w, height, weight, y):
    """Pointing left, its point cut flat."""
    c = level(w, height / 2, weight)
    return wedge(0, y, weight * 0.7, (w - c, y + height / 2), (w - c, y - height / 2), weight, weight)


@glyph("‹", (44, 34), (56, 42))
def _(p):
    return chevron(W(212, 244), W(400, 420), p.h * 0.95, 250)


@glyph("›", (56, 42), (44, 34))
def _(p):
    return GLYPHS["‹"][0](p).mirror(W(106, 122))


@glyph("«", (44, 34), (56, 42))
def _(p):
    one = GLYPHS["‹"][0](p)
    return one + one.move(W(196, 236))


@glyph("»", (56, 42), (44, 34))
def _(p):
    one = GLYPHS["›"][0](p)
    return one + one.move(W(196, 236))


@glyph("(", (60, 46), (26, 18))
def _(p):
    r = ring(0, -170, W(420, 480), 800, p.V * 0.94, p.H, k=0.52, cx=W(330, 380))
    return r - bar(W(190, 226), -BIG, BIG, BIG)


@glyph(")", (26, 18), (60, 46))
def _(p):
    return GLYPHS["("][0](p).mirror(W(95, 113))


@glyph("[", (80, 66), (28, 20))
def _(p):
    s = p.V * 0.92
    return bar(0, -150, s, 780) + bar(0, -150, W(186, 224), -150 + p.h) + bar(0, 780 - p.h, W(186, 224), 780)


@glyph("]", (28, 20), (80, 66))
def _(p):
    return GLYPHS["["][0](p).mirror(W(93, 112))


@glyph("{", (30, 22), (28, 20))
def _(p):
    s, x, w, m = p.V * 0.9, W(84, 84), W(250, 300), 315
    f = p.h * 0.95
    top = draw(
        (w, 780), (x + s * 0.9, 780), ("h", x, 780 - W(110, 130)), (x, m + W(120, 130)), ("v", 0, m + f / 2, 0.7),
        (0, m), (x + s, m), (x + s, 780 - f - W(46, 40)), ("v", x + s + W(46, 40), 780 - f), (w, 780 - f),
    )  # fmt: skip
    return top + top.flip(m)


@glyph("}", (28, 20), (30, 22))
def _(p):
    return GLYPHS["{"][0](p).mirror(W(125, 150))


@glyph("/", (18, 12), (18, 12))
def _(p):
    return diag(0, -110, W(300, 320), 780, p.D * 0.96)


@glyph("\\", (18, 12), (18, 12))
def _(p):
    return diag(W(300, 320), -110, 0, 780, p.D * 0.96)


@glyph("|", (90, 76), (90, 76))
def _(p):
    return bar(0, -170, p.V * 0.9, 800)


def sign(p):
    """Half length and weight of the arithmetic signs."""
    return W(216, 236), W(76, 126)


@glyph("+", 0, 0, "fig")
def _(p):
    a, s = sign(p)
    return bar(0, AXIS - s / 2, 2 * a, AXIS + s / 2) + bar(a - s / 2, AXIS - a, a + s / 2, AXIS + a)


@glyph("−", 0, 0, "fig")
def _(p):
    a, s = sign(p)
    return bar(0, AXIS - s / 2, 2 * a, AXIS + s / 2)


@glyph("=", 0, 0, "fig")
def _(p):
    a, s = sign(p)
    g = W(92, 104)
    return bar(0, AXIS + g - s / 2, 2 * a, AXIS + g + s / 2) + bar(0, AXIS - g - s / 2, 2 * a, AXIS - g + s / 2)


@glyph("±", 0, 0, "fig")
def _(p):
    a, s = sign(p)
    y = AXIS + 60
    return bar(0, 0, 2 * a, s) + bar(0, y - s / 2, 2 * a, y + s / 2) + bar(a - s / 2, y - a * 0.86, a + s / 2, y + a * 0.94)


@glyph("÷", 0, 0, "fig")
def _(p):
    a, s = sign(p)
    d, g = p.dot * W(1, 0.88), W(190, 210)
    return bar(0, AXIS - s / 2, 2 * a, AXIS + s / 2) + dot(p, a - d / 2, AXIS + g - d / 2, d) + dot(p, a - d / 2, AXIS - g - d / 2, d)


def cross(half, weight, y):
    """A plus sign turned an eighth; half is the length of an arm."""
    plus = bar(-half, -weight / 2, half, weight / 2) + bar(-weight / 2, -half, weight / 2, half)
    c = 0.5**0.5
    return plus.through(c, c, -c, c, 0, y)


@glyph("×", 0, 0, "fig")
def _(p):
    return cross(W(212, 232), sign(p)[1], AXIS)


@glyph("<", 0, 0, "fig")
def _(p):
    return chevron(W(400, 440), W(430, 480), sign(p)[1], AXIS)


@glyph(">", 0, 0, "fig")
def _(p):
    return GLYPHS["<"][0](p).mirror(W(200, 220))


@glyph("~", 0, 0, "fig")
def _(p):
    return wave(W(420, 460), W(150, 190), W(76, 126)).move(0, AXIS - W(75, 95))


def wave(w, height, s):
    """Tilde: a level S curve of even weight, ends cut upright."""
    lo, hi = s / 2, height - s / 2
    line = nib(
        s, s, (-w * 0.12, lo - height * 0.3), (w * 0.08, hi * 1.1, w * 0.26, hi * 1.12, w * 0.5, height / 2),
        (w * 0.74, lo - hi * 0.12, w * 0.92, lo - hi * 0.1, w * 1.12, hi + height * 0.3),
    )  # fmt: skip
    return line & bar(0, -BIG, w, BIG)


@glyph("^", 0, 0, "fig")
def _(p):
    return vee(0, W(380, 440), 300, 0, W(76, 120), p.D).flip(150).move(0, 400)


@glyph("*", (40, 30), (40, 30))
def _(p):
    r, s = W(170, 196), W(62, 104)
    one = bar(-s / 2, 0, s / 2, r)
    out = one
    for a in range(1, 5):
        m = Transform().rotate(a * 2 * 3.14159265 / 5)
        out = out + one.through(*m)
    return out.move(r, 530)


@glyph("#", (30, 24), (30, 24))
def _(p):
    s = p.D * 0.9
    x, l = W(120, 128), W(100, 90)
    a = diag(x - W(50, 50), 0, x + l - W(10, 20), CAP, s)
    f = p.H * 0.92
    return a + a.move(W(196, 232)) + bar(W(16, 16), 440, W(520, 600), 440 + f) + bar(0, 180, W(504, 584), 180 + f)


@glyph("%", (34, 28), (34, 28))
def _(p):
    a, s = W(290, 336), p.V * W(0.88, 0.8)
    o = ring(0, 0, a, W(350, 372), s, p.H * W(0.88, 0.8))
    w = W(760, 870)
    return o.move(0, CAP + OVER - W(350, 372)) + o.move(w - a, -OVER) + diag(W(196, 210), 0, W(480, 530), CAP, p.D * 0.88)


@glyph("‰", (34, 28), (34, 28))
def _(p):
    a, s = W(290, 336), p.V * W(0.88, 0.8)
    return GLYPHS["%"][0](p) + ring(0, -OVER, a, W(340, 362), s, p.H * W(0.88, 0.8)).move(W(810, 900))


@glyph("°", (40, 30), (40, 30))
def _(p):
    a = W(250, 284)
    return ring(0, CAP + OVER - a, a, CAP + OVER, p.v * W(0.74, 0.68), p.h * W(0.8, 0.74))


@glyph("$", 0, 0, "fig")
def _(p):
    w = W(436, 500)
    s = GLYPHS["S"][0](p).scale(w / W(452, 516), 1)
    x, a = w / 2, p.V * 0.86
    return s + bar(x - a / 2, CAP - 10, x + a / 2, CAP + 96) + bar(x - a / 2, -96, x + a / 2, 10)


@glyph("€", 0, 0, "fig")
def _(p):
    o = open_ring(W(56, 56), -OVER, W(484, 540), CAP + OVER, p.R, p.H, W(330, 364), W(90, 76))
    f = p.H * W(0.86, 0.72)
    return o + bar(0, 398, W(396, 430), 398 + f) + bar(0, 238, W(396, 430), 238 + f)


@glyph("£", 0, 0, "fig")
def _(p):
    x, w, y = W(92, 88), W(450, 520), W(530, 520)
    top = CAP + OVER
    hook = open_ring(x, 2 * y - top, W(424, 490), top, p.V, p.H, W(284, 326), W(70, 60))
    hook = hook - bar(-BIG, -BIG, BIG, y)
    return hook + bar(x, 0, x + p.V, y + 1) + bar(0, 0, w, p.H) + bar(0, 320 - p.H / 2, W(370, 420), 320 + p.H / 2)


@glyph("&", (38, 30), (8, 4))
def _(p):
    # One line, as written: foot, up the long stroke, round the loop, down into
    # the bowl and out to the arm.
    s, h = p.V * 0.98, p.H * 0.98
    l, r = W(118, 142), W(330, 368)  # sides of the loop
    top, b, base = CAP + OVER - h / 2, s / 2, h / 2 - OVER
    line = nib(
        s, h, (W(590, 700), -60), (W(170, 210), W(440, 420)),
        (W(138, 170), W(478, 462), l, W(506, 500), l, W(554, 552)),
        (l, W(626, 618), W(160, 190), top, W(224, 256), top),
        (W(290, 324), top, r, W(632, 624), r, W(568, 566)),
        (r, W(488, 484), W(262, 300), W(440, 440), W(190, 214), W(396, 394)),
        (W(96, 120), W(340, 336), b, W(290, 290), b, W(192, 196)),
        (b, W(92, 100), W(112, 136), base, W(218, 246), base),
        (W(352, 390), base, W(446, 540), W(130, 134), W(462, 580), W(330, 350)),
    )  # fmt: skip
    return line - bar(-BIG, -BIG, BIG, -OVER - 1) - bar(W(400, 470), -BIG, BIG, 0) - bar(W(380, 470), W(300, 306), BIG, W(420, 440))


@glyph("@", (40, 34), (40, 34))
def _(p):
    s, f = W(62, 96), W(58, 88)
    w, y0, y1 = W(800, 840), -120, 690
    o = ring(0, y0, w, y1, s * 1.05, f)
    cy = (y0 + y1) / 2
    gap = bar(w / 2, -BIG, BIG, W(150, 150)) - bar(-BIG, -BIG, W(560, 580), y0 + 160)
    o = o - bar(w / 2 + W(180, 180), y0 - 10, BIG, W(196, 190))
    a = ring(W(200, 196), 96, W(556, 584), 474, s * 1.08, f * 1.05)
    x = W(520, 530)
    stem = bar(x, W(196, 190), x + s, 466)
    y = W(196, 190)
    foot = ring(x, 96, w, 2 * y - 96, s, f, right=s) - bar(-BIG, y, BIG, BIG)
    side = bar(w - s * 1.05, y - 1, w, cy)
    return o + a + stem + foot + side


@glyph("`", (60, 46), (60, 46))
def _(p):
    return MARKS["grave"](p)


@glyph("™", (30, 24), (30, 24))
def _(p):
    s, f, y0 = W(56, 84), W(50, 70), 360
    tee = bar(0, CAP - f, W(260, 296), CAP) + bar(W(130, 148) - s / 2, y0, W(130, 148) + s / 2, CAP)
    w = W(330, 380)
    em = bar(0, y0, s, CAP) + bar(w - s, y0, w, CAP) + vee(0, w, CAP, y0 + 90, s * 0.95, s * 0.9)
    return tee + em.move(W(310, 340))


@glyph("©", (36, 30), (36, 30))
def _(p):
    s, f, w = W(56, 80), W(52, 74), 740
    o = ring(0, -20, w, 720, s, f)
    c = ring(W(188, 180), 168, W(574, 590), 532, s * 1.15, f * 1.15) - bar(W(500, 512), -BIG, BIG, BIG)
    return o + c


@glyph("®", (36, 30), (36, 30))
def _(p):
    s, f = W(46, 66), W(42, 58)
    o = ring(0, 0, 500, 500, s, f)
    r = bar(160, 116, 160 + s, 384) + lobe(170, 226, 344, 384, s, f) + diag(344 - s * 1.2, 116, 236, 240, s)
    return (o + r).move(0, 220)


@glyph("§", (44, 36), (44, 36))
def _(p):
    s, h, x, m = p.V * 0.86, p.H * 0.86, W(214, 240), 300
    top = CAP + OVER - h / 2
    l, r = W(80, 100), W(366, 408)
    half = nib(
        s, h, (W(420, 480), top - W(60, 60)),
        (W(350, 400), top - W(16, 16), W(290, 330), top, W(222, 250), top),
        (W(134, 152), top, l, W(640, 634), l, W(576, 572)),
        (l, W(490, 490), W(176, 196), W(476, 476), W(250, 280), W(440, 440)),
        (W(326, 360), W(404, 404), r, W(376, 376), r, W(310, 310)),
        (r, W(236, 236), W(270, 300), W(200, 200), 2 * x - W(250, 280), 2 * m - W(440, 440)),
    )  # fmt: skip
    half = half - bar(W(338, 384), W(500, 500), BIG, BIG)
    return half + half.turn(x, m)


@glyph("¶", (30, 24), (80, 66))
def _(p):
    w, s = W(480, 610), p.V * W(0.9, 0.86)
    head = draw((W(230, 260), 330), (W(230, 260), CAP), ("h", 0, 515), ("v", W(230, 260), 330))
    return head + bar(W(220, 250), -100, W(220, 250) + s, CAP) + bar(w - s, -100, w, CAP) + bar(W(220, 250), CAP - p.H, w, CAP)


@glyph("¡", (80, 62), (80, 62))
def _(p):
    return GLYPHS["!"][0](p).flip(XH / 2 + 5)


@glyph("¿", (40, 32), (28, 22))
def _(p):
    return GLYPHS["?"][0](p).turn(W(194, 228), XH / 2 + 5)


def arrow(p, dx, dy):
    """Shaft and open head, the point cut flat. Drawn pointing right."""
    half, s, head = W(280, 294), W(72, 112), W(196, 216)
    c = s * 2**0.5
    arm = poly((half, 0), (half - head, head), (half - head - c, head), (half - c, 0))
    shape = arm + arm.flip(0) + bar(-half, -s / 2, half - c / 2, s / 2)
    shape = shape - bar(half - W(14, 26), -BIG, BIG, BIG)
    return shape.through(dx, dy, -dy, dx, 0, 0)


@glyph("→", 50, 50)
def _(p):
    return arrow(p, 1, 0).move(0, CAP / 2)


@glyph("←", 50, 50)
def _(p):
    return arrow(p, -1, 0).move(0, CAP / 2)


@glyph("↑", 60, 60)
def _(p):
    return arrow(p, 0, 1).move(0, CAP / 2)


@glyph("↓", 60, 60)
def _(p):
    return arrow(p, 0, -1).move(0, CAP / 2)


@glyph("✓", 50, 50)
def _(p):
    s = W(80, 126)
    long, short = bar(-s / 2, 0, s / 2, W(640, 640)), bar(-s / 2, 0, s / 2, W(250, 270))
    turn = Transform().translate(W(230, 250), W(70, 90))
    tip = bar(-s / 2, -s / 2, s / 2, s / 2)
    a, b = turn.rotate(-0.62), turn.rotate(0.95)  # right and left, in radians
    return (long + tip).through(*a) + (short).through(*b)


@glyph("✕", 60, 60)
def _(p):
    return cross(W(384, 396), W(78, 124), CAP / 2)


@glyph("□", 60, 60)
def _(p):
    s = W(76, 122)
    return bar(0, 60, 580, 640) - bar(s, 60 + s, 580 - s, 640 - s)


@glyph("○", 50, 50)
def _(p):
    s = W(76, 122)
    return ring(0, 25, 650, 675, s, s)


@glyph("△", 40, 40)
def _(p):
    s, w, y = W(76, 122), 700, 62
    top = y + w * 0.866
    outer = poly((0, y), (w, y), (w / 2, top))
    inset = s * 3**0.5
    return outer - poly((inset, y + s), (w - inset, y + s), (w / 2, top - 2 * s))


@glyph("\ufffd", 60, 60)
def _(p):
    s = W(60, 90)
    return bar(0, 0, 440, CAP) - bar(s, s, 440 - s, CAP - s)


# ------------------------------------------------------ letters beyond English


@glyph("ß", "ls", (36, 30))
def _(p):
    w = W(450, 516)
    x = W(400, 460)
    top = ASC + OVER
    mid = W(420, 420)
    roof = ring(0, 200, x, top, p.v, p.h, cx=W(204, 236), cy=W(566, 566))
    left = roof - bar(-BIG, -BIG, BIG, W(566, 566))
    upper = lobe(W(190, 220), mid - p.h / 2, x, top, p.v, p.h, start=W(204, 236))
    upper = upper - bar(-BIG, W(540, 540), W(204, 236), BIG)
    low = lobe(W(190, 220), -OVER, w, mid + p.h / 2, p.r, p.h, start=W(240, 270))
    return left + upper + low + bar(0, 0, p.v, W(567, 567))


@glyph("æ", (32, 26), (34, 28))
def _(p):
    a, e = GLYPHS["a"][0](p), GLYPHS["e"][0](p)
    shift = W(376, 424) - p.v
    shell = egg(shift, -OVER, shift + W(468, 512), XH + OVER)
    return (a - shell) + e.move(shift)


@glyph("œ", "lr", (34, 28))
def _(p):
    o, e = GLYPHS["o"][0](p), GLYPHS["e"][0](p)
    shift = W(490, 530) - p.r
    return o + e.move(shift)


@glyph("Æ", (4, 0), (50, 42))
def _(p):
    x, w = W(392, 440), W(770, 876)
    y = 205
    c = level(x, CAP, p.D)
    leg = poly((0, 0), (c, 0), (x + c * 0.4, CAP), (x - c * 0.6, CAP))
    right = bar(x, 0, x + p.V, CAP) + bar(x, 0, w, p.H) + bar(x - c * 0.6, CAP - p.H, w, CAP) + bar(x, p.waist - p.H / 2, w - W(50, 56), p.waist + p.H / 2)
    s = (x - c * 0.6) / CAP
    return leg + right + bar(s * y + c / 2, y - p.H / 2, x + 10, y + p.H / 2)


@glyph("Œ", "Cr", (50, 42))
def _(p):
    x, w = W(420, 440), W(860, 940)
    o = ring(0, -OVER, W(700, 742), CAP + OVER, p.R, p.H * 1.03) - bar(W(350, 371), -BIG, BIG, BIG)
    o = (o - bar(-BIG, -BIG, BIG, 0)) - bar(-BIG, CAP, BIG, BIG)
    e = bar(x, 0, x + p.V, CAP) + bar(W(340, 360), 0, w, p.H) + bar(W(340, 360), CAP - p.H, w, CAP) + bar(x, p.waist - p.H / 2, w - W(50, 56), p.waist + p.H / 2)
    return o + e


@glyph("Ø", "Cr", "Cr")
def _(p):
    w = W(700, 742)
    c = p.D * 1.25
    return GLYPHS["O"][0](p) + diag(W(50, 40), -36, w - W(50, 40) - c, CAP + 36, p.D * 0.86)


@glyph("ø", (30, 24), (30, 24))
def _(p):
    w = W(490, 530)
    c = p.d * 1.3
    return GLYPHS["o"][0](p) + diag(W(6, 0), -34, w - W(6, 0) - c, XH + 34, p.d * 0.86)


@glyph("Ð", (30, 24), "Cr")
def _(p):
    x = W(54, 48)
    return GLYPHS["D"][0](p).move(x) + bar(0, 350 - p.H / 2, x + W(290, 320), 350 + p.H / 2)


@glyph("ð", "lr", "lr")
def _(p):
    w = W(490, 530)
    o = ring(0, -OVER, w, W(462, 466), p.r, p.h)
    # The back runs up from the right side and leans to the left.
    back = draw(
        (w, 226), ("c", w, W(430, 440), W(330, 350), W(640, 650), W(150, 150), ASC),
        (W(48, 0), ASC), ("c", W(250, 220), W(620, 620), w - p.r, W(430, 420), w - p.r, 226),
    )  # fmt: skip
    return o + back + poly((W(96, 70), W(560, 540)), (W(380, 420), W(680, 690)), (W(380, 420), W(680, 690) - p.h * 1.05), (W(96, 70), W(560, 540) - p.h * 1.05)).move(0, 24)


@glyph("Þ", "Cs", (36, 30))
def _(p):
    b = lobe(p.V / 2, 132, W(428, 492), 566, p.R, p.H)
    return bar(0, 0, p.V, CAP) + b


@glyph("þ", "ls", "lr")
def _(p):
    return bar(0, DESC, p.v, ASC) + bowl(p, W(466, 512))


@glyph("¢", 0, 0, "fig")
def _(p):
    c = GLYPHS["c"][0](p)
    x, a = W(236, 250), p.v * 0.86
    return c.move(0, 100) + bar(x - a / 2, 10, x + a / 2, 110) + bar(x - a / 2, 570, x + a / 2, 670)


@glyph("¥", 0, 0, "fig")
def _(p):
    w, f = W(500, 580), p.H * W(0.84, 0.72)
    y = GLYPHS["Y"][0](p).scale(w / W(570, 660), 1)
    return y + bar(W(60, 60), 262, w - W(60, 60), 262 + f) + bar(W(60, 60), 116, w - W(60, 60), 116 + f)


# Marks sit over x-height, centred on 0; capitals lift them.


def _acute(p):
    a, b = W(96, 150), W(62, 96)
    return poly((-W(56, 80), 566), (-W(56, 80) + b, 566), (W(76, 100), 700), (W(76, 100) - a, 700))


def _hat(p):
    w, s = W(256, 306), W(60, 94)
    return vee(-w / 2, w / 2, 700, 566, W(76, 108), s).flip(633)


def _ring(p):
    a = W(196, 236)
    return ring(-a / 2, 550, a / 2, 550 + a, W(54, 76), W(50, 66))


def _two(p):
    d, g = p.dot * W(0.92, 0.8), W(92, 106)
    return egg(-g - d / 2, 640 - d / 2, -g + d / 2, 640 + d / 2) + egg(g - d / 2, 640 - d / 2, g + d / 2, 640 + d / 2)


def _cedilla(p):
    s, f, y0, y1 = W(54, 84), W(46, 66), -216, W(-62, -46)
    hook = lobe(-W(76, 96), y0, W(82, 102), y1, s, f, start=0)
    return bar(-s / 2, y1 - f / 2, s / 2, 10) + (hook - bar(-BIG, (y0 + y1) / 2, -s / 2, BIG))


MARKS = {
    "acute": _acute,
    "grave": lambda p: _acute(p).mirror(0),
    "hat": _hat,
    "tilde": lambda p: wave(W(280, 330), W(118, 150), W(58, 92)).move(-W(140, 165), 572),
    "two": _two,
    "ring": _ring,
}

ACCENTED = {
    "À": "A grave", "Á": "A acute", "Â": "A hat", "Ã": "A tilde", "Ä": "A two", "Å": "A ring",
    "È": "E grave", "É": "E acute", "Ê": "E hat", "Ë": "E two",
    "Ì": "I grave", "Í": "I acute", "Î": "I hat", "Ï": "I two", "Ñ": "N tilde",
    "Ò": "O grave", "Ó": "O acute", "Ô": "O hat", "Õ": "O tilde", "Ö": "O two",
    "Ù": "U grave", "Ú": "U acute", "Û": "U hat", "Ü": "U two", "Ý": "Y acute", "Ÿ": "Y two",
    "à": "a grave", "á": "a acute", "â": "a hat", "ã": "a tilde", "ä": "a two", "å": "a ring",
    "è": "e grave", "é": "e acute", "ê": "e hat", "ë": "e two",
    "ì": "ı grave", "í": "ı acute", "î": "ı hat", "ï": "ı two", "ñ": "n tilde",
    "ò": "o grave", "ó": "o acute", "ô": "o hat", "õ": "o tilde", "ö": "o two",
    "ù": "u grave", "ú": "u acute", "û": "u hat", "ü": "u two", "ý": "y acute", "ÿ": "y two",
}  # fmt: skip


@glyph("ı", "ls", "ls")
def _(p):
    return bar(0, 0, p.v, XH)


@glyph("Ç", "Cr", (30, 26))
def _(p):
    return GLYPHS["C"][0](p) + _cedilla(p).move(W(350, 366))


@glyph("ç", "lr", (22, 18))
def _(p):
    return GLYPHS["c"][0](p) + _cedilla(p).move(W(244, 264))


# Small figures are the figures drawn heavier, then reduced, so that they keep
# the colour of the text around them.
SMALL = 0.6


def small(char):
    global t
    keep, t = t, W(0.42, 1.25)
    shape = GLYPHS[char][0](Pen()).scale(SMALL)
    t = keep
    x0, _, x1, _ = shape.box
    return shape.move(-x0), x1 - x0


def raised(char):
    return lambda p: small(char)[0].move(0, CAP * (1 - SMALL))


glyph("²", (24, 20), (24, 20))(raised("2"))
glyph("³", (24, 20), (24, 20))(raised("3"))
glyph("¹", (24, 20), (40, 34))(raised("1"))


def fraction(a, b):
    def fn(p):
        up, wu = small(a)
        down, wd = small(b)
        x = wu + W(34, 26)
        run = W(230, 230)
        slash = diag(x, 0, x + run, CAP, p.D * 0.84)
        return up.move(0, CAP * (1 - SMALL)) + slash + down.move(x + run - W(12, -38))

    return fn


glyph("½", (30, 24), (30, 24))(fraction("1", "2"))
glyph("¼", (30, 24), (30, 24))(fraction("1", "4"))
glyph("¾", (24, 20), (30, 24))(fraction("3", "4"))


# -------------------------------------------------------------------- kerning
# Classes by the shape of the side that faces the neighbour, then the pairs, in
# thousandths of an em at Regular.

LEFT = {  # what the first letter of a pair looks like on its right
    "A": "A À Á Â Ã Ä Å",
    "round": "O Ò Ó Ô Õ Ö Ø D Ð Q",
    "C": "C Ç G",
    "E": "E È É Ê Ë Æ Œ",
    "F": "F",
    "J": "J U Ù Ú Û Ü",
    "K": "K",
    "L": "L",
    "P": "P Þ",
    "R": "R",
    "S": "S",
    "T": "T",
    "V": "V W",
    "X": "X",
    "Y": "Y Ý Ÿ",
    "Z": "Z",
    "o": "o ò ó ô õ ö ø b p e è é ê ë æ œ þ",
    "c": "c ç",
    "f": "f",
    "k": "k x",
    "r": "r",
    "t": "t",
    "v": "v w y ý ÿ",
    "n": "a à á â ã ä å h m n ñ",
    "quote": "’ ” ‘ “ ' \\\"",
    "stop": ". , …",
    "dash": "- – —",
}
RIGHT = {  # what the second looks like on its left
    "A": "A À Á Â Ã Ä Å Æ",
    "round": "O Ò Ó Ô Õ Ö Ø C Ç G Q Œ",
    "J": "J",
    "S": "S",
    "T": "T",
    "V": "V W",
    "X": "X",
    "Y": "Y Ý Ÿ",
    "Z": "Z",
    "a": "a à á â ã ä å æ",
    "o": "o ò ó ô õ ö ø c ç d e è é ê ë g q œ",
    "s": "s",
    "f": "f",
    "t": "t",
    "v": "v w y ý ÿ",
    "x": "x",
    "z": "z",
    "n": "m n ñ p r u ù ú û ü ı",
    "quote": "’ ” ‘ “ ' \\\"",
    "stop": ". , …",
    "dash": "- – —",
}
KERN = """
A: round -18, T -62, V -54, Y -66, v -22, o -8, t -10, quote -70, J 10
round: A -18, T -24, V -14, X -24, Y -28, Z -14, J -20, stop -20
C: round -10, A -6
E: round -8, v -8
F: A -52, J -70, a -24, o -16, stop -90, s -14
J: A -6
K: round -28, v -24, o -16, dash -24, a -6
L: T -78, V -62, Y -78, round -26, v -34, quote -96, dash -16
P: A -56, J -76, stop -112, a -14, o -14, dash -10, X -10, Y -8
R: T -14, V -10, Y -18, round -10, o -8, v -2
S: T -8, V -6, Y -10
T: A -62, J -76, a -72, o -72, s -66, n -52, v -46, x -46, z -52, stop -80, dash -64, round -24
V: A -54, J -58, a -40, o -36, s -32, n -22, v -8, stop -80, dash -28, round -14
X: round -24, o -18, v -20, dash -20
Y: A -66, J -70, a -66, o -64, s -56, n -42, v -28, x -28, z -36, stop -90, dash -56, round -28, S -10
Z: round -14, o -8, v -10, dash -14
o: v -10, x -12, z -6, quote -20, T -72, V -36, Y -64, f -4, stop -8
c: o -8, T -60, Y -44, V -20
f: a -10, o -12, stop -40, quote 34, dash -16, T 20, V 24, Y 20
k: o -16, a -8, dash -18, T -46, Y -28
r: a -18, o -16, stop -66, dash -20, v 6, t 6, f 6, s -6, quote 10, z -4, T -44, Y -28
t: o -6, dash -8, T -40, Y -24
v: a -12, o -10, stop -58, s -6, dash -8, T -46, Y -28, V -8, A -22
n: T -56, V -26, Y -44, v -6, quote -20
quote: A -70, J -60, o -34, a -26, s -26, stop -60
stop: T -80, V -80, Y -90, quote -60, v -58, round -20
dash: T -64, V -28, Y -56, X -20, A -10, J -30, v -8, x -14
"""


def features(name_of):
    lines = []
    for side, table in ("L", LEFT), ("R", RIGHT):
        for key, chars in table.items():
            names = " ".join(name_of[c.replace("\\", "")] for c in chars.split())
            lines.append(f"@{side}_{key} = [{names}];")
    lines.append("feature kern {")
    for row in KERN.strip().splitlines():
        first, pairs = row.split(": ")
        for pair in pairs.split(", "):
            second, value = pair.split()
            lines.append(f"  pos @L_{first} @R_{second} {int(value) * FINE};")
    lines.append("} kern;")
    return "\n".join(lines)


# ------------------------------------------------------------------- the build


def glyph_name(char):
    return f"uni{ord(char):04X}" if ord(char) < 0x10000 else f"u{ord(char):X}"


def outline(shape):
    """To TrueType points on whole units, without the crumbs booleans leave."""
    path = pathops.Path()
    shape.scale(FINE).path.draw(path.getPen())
    path.simplify(fix_winding=True, clockwise=True)
    pen = TTGlyphPen(None)
    for contour in path.contours:
        points = []  # (x, y, on the curve)
        for verb, pts in contour:
            if verb in (pathops.PathVerb.MOVE, pathops.PathVerb.LINE):
                points.append((*pts[0], True))
            elif verb == pathops.PathVerb.QUAD:
                points += [(*pts[0], False), (*pts[1], True)]
            elif verb != pathops.PathVerb.CLOSE:
                raise ValueError(f"{verb} in a quadratic font")
        points = tidy([(round(x), round(y), on) for x, y, on in imply(points)])
        if len(points) > 2:
            put(pen, points)
    return pen.glyph()


def imply(points):
    """Drops curve points midway between their handles, before rounding.

    TrueType puts them back at exactly the middle, so the curve stays smooth.
    The highest and widest points are kept: their handles are level already.
    """
    if points[0][2] and points[-1][2] and abs(points[0][0] - points[-1][0]) + abs(points[0][1] - points[-1][1]) < 0.01:
        points = points[:-1]
    # A cut close to the end of a curve leaves a sliver of it: let the
    # neighbouring curve run on to the corner instead.
    i = 0
    while i < len(points):
        n = len(points)
        a, b, c = points[i - 1], points[i], points[(i + 1) % n]
        if a[2] and not b[2] and c[2] and abs(a[0] - c[0]) + abs(a[1] - c[1]) < 30:
            after = points[(i + 2) % n]
            smooth = (i + 1) % n if not after[2] else (i - 1) % n
            points = [q for j, q in enumerate(points) if j not in (i, smooth)]
            i = 0
            continue
        i += 1
    out = []
    for i, b in enumerate(points):
        a, c = points[i - 1], points[(i + 1) % len(points)]
        if b[2] and not a[2] and not c[2]:
            off = abs((a[0] + c[0]) / 2 - b[0]) + abs((a[1] + c[1]) / 2 - b[1])
            extreme = min(abs(a[0] - c[0]), abs(a[1] - c[1])) < 0.02
            if off < 0.5 and not extreme:
                continue
        out.append(b)
    return out


def tidy(points):
    """Drops doubled points and points in the middle of a straight line."""
    changed = True
    while changed and len(points) > 2:
        changed = False
        for i in range(len(points)):
            a, b, c = points[i - 1], points[i], points[(i + 1) % len(points)]
            near = abs(a[0] - b[0]) + abs(a[1] - b[1])
            flat = abs((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]))
            span = ((c[0] - a[0]) ** 2 + (c[1] - a[1]) ** 2) ** 0.5 or 1
            if (near <= 5 and a[2] and b[2]) or (a[2] and b[2] and c[2] and flat / span < 1):
                points.pop(i)
                changed = True
                break
    return points


def put(pen, points):
    first = next(i for i, q in enumerate(points) if q[2])
    points = points[first:] + points[:first]
    pen.moveTo(points[0][:2])
    off = []
    for x, y, on in points[1:]:
        if not on:
            off.append((x, y))
        elif off:
            pen.qCurveTo(*off, (x, y))
            off = []
        else:
            pen.lineTo((x, y))
    if off:
        pen.qCurveTo(*off, points[0][:2])
    pen.closePath()


def build(weight, folder):
    global t
    style, t = WEIGHTS[weight]
    p = Pen()

    def size(s):
        return getattr(p, s) if isinstance(s, str) else W(*s) if isinstance(s, tuple) else s


    order, cmap, table, metrics, centre = [".notdef"], {}, {}, {}, {}
    name_of = {}

    def put_glyph(name, tt, advance, char=None):
        table[name] = tt
        metrics[name] = (advance, 0)
        if name not in order:
            order.append(name)
        if char:
            cmap[ord(char)] = name
            name_of[char] = name

    for char, (fn, left, right, width) in GLYPHS.items():
        shape = fn(p)
        x0, _, x1, _ = shape.box
        if width:
            advance = size(width)
            dx = (advance - (x1 - x0)) / 2 - x0 + NUDGE.get(char, 0)
        else:
            dx = size(left) - x0
            advance = size(left) + (x1 - x0) + size(right)
        name = ".notdef" if char == "\ufffd" else glyph_name(char)
        put_glyph(name, outline(shape.move(dx)), round(advance * FINE), None if char == "\ufffd" else char)
        centre[char] = dx + (x0 + x1) / 2

    for mark, fn in MARKS.items():
        put_glyph("mark." + mark, outline(fn(p)), 0)
    for char, recipe in ACCENTED.items():
        base, mark = recipe.split()
        pen = TTGlyphPen(table)
        pen.addComponent(name_of[base], (1, 0, 0, 1, 0, 0))
        lift = CAP - XH + 6 if base.isupper() else 0
        pen.addComponent("mark." + mark, (1, 0, 0, 1, round(centre[base] * FINE), lift * FINE))
        put_glyph(glyph_name(char), pen.glyph(), metrics[name_of[base]][0], char)

    empty = TTGlyphPen(None).glyph()
    put_glyph("space", empty, 262 * FINE, " ")
    cmap[0xA0] = "space"

    fb = FontBuilder(UPM, isTTF=True)
    fb.setupGlyphOrder(order)
    fb.setupCharacterMap(cmap)
    fb.setupGlyf(table)
    glyf = fb.font["glyf"]
    fb.setupHorizontalMetrics({n: (a, getattr(glyf[n], "xMin", 0)) for n, (a, _) in metrics.items()})
    fb.setupHorizontalHeader(ascent=ASCENT * FINE, descent=DESCENT * FINE)
    full = "Lowtown" if weight == 400 else f"Lowtown {style}"
    ribbi = style in ("Regular", "Bold")
    names = {
        "familyName": "Lowtown" if ribbi else full,
        "styleName": style if ribbi else "Regular",
        "uniqueFontIdentifier": f"Lowtown-{style}-1.000",
        "fullName": full,
        "psName": f"Lowtown-{style}",
        "version": "Version 1.000",
    }
    if not ribbi:
        names |= {"typographicFamily": "Lowtown", "typographicSubfamily": style}
    fb.setupNameTable(names, mac=False)
    fb.setupOS2(
        version=4,
        usWeightClass=weight,
        fsType=0,
        fsSelection=(1 << 7) | (1 << 5 if weight == 700 else 1 << 6),
        sTypoAscender=ASCENT * FINE,
        sTypoDescender=DESCENT * FINE,
        sTypoLineGap=0,
        usWinAscent=ASCENT * FINE,
        usWinDescent=-DESCENT * FINE,
        sxHeight=XH * FINE,
        sCapHeight=CAP * FINE,
        achVendID="LOWT",
    )
    fb.font["OS/2"].recalcAvgCharWidth(fb.font)
    if weight == 700:
        fb.font["head"].macStyle = 1
    fb.setupPost(underlinePosition=-130 * FINE, underlineThickness=round(p.h * 0.8 * FINE), keepGlyphNames=False)
    # No hinting: ask for smoothing both ways at every size.
    gasp = fb.font["gasp"] = newTable("gasp")
    gasp.version, gasp.gaspRange = 1, {0xFFFF: 0x000A}
    addOpenTypeFeaturesFromString(fb.font, features(name_of))
    # A fixed date, so that building again changes nothing.
    fb.font.recalcTimestamp = False
    fb.font["head"].created = fb.font["head"].modified = 3881606400  # 1 January 2027
    fb.font.flavor = "woff2"
    out = folder / f"lowtown-{weight}.woff2"
    fb.save(out)
    print(f"{out}  {out.stat().st_size / 1024:.1f} KB  {len(order)} glyphs")


# Figures that look central a little to one side of the middle.
NUDGE = {"1": -18, "4": -6, "7": 4}

if __name__ == "__main__":
    here = Path(__file__).resolve().parent.parent / "site" / "fonts"
    target = Path(sys.argv[1]) if len(sys.argv) > 1 else here
    for w in WEIGHTS:
        build(w, target)
