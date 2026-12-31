"""The Škorpion vz. 61. Millimetres: x forward with the muzzle at 0, y up from
the bore, z to the right. Sizes are read off photographs, see research/."""
from math import asin, cos, degrees, pi, radians, sin

import numpy as np

from shapes import Model, bend, bump, circle, ease, frame, lift, move, round_, stadium, turn, unit

RIGHT = lambda x, y, z=0: frame([0, 0, 1], [0, 1, 0], [-1, 0, 0], (x, y, z))
LEFT = lambda x, y, z=0: frame([0, 0, -1], [0, 1, 0], [1, 0, 0], (x, y, z))
MIRROR = np.diag([1.0, 1, -1, 1])

NOSE, TOP, SIDE, RIM = 13.9, 19.1, 14.0, -7.8
PORT = (-171.0, -129.0, 7.0)
RIBS = (-206.7, -224.6)
SLOT = (-161.8, -78.8, 6.9, 1.75)
TRAVEL = 74.0
KNOB = (-81.0, 6.9)
STOCK = (-264.5, -0.7)
STOCK_SWING = 190.0
TRIGGER = (-196.0, -33.5)
SELECTOR = (-221.7, -17.5)
REAR_SIGHT = (-215.6, 21.6)
HAMMER = (-198.1, -17.8)


def strip(points, half):
    """A flat band of even thickness along a line, as an outline."""
    p = np.asarray(points)
    t = unit(np.gradient(p, axis=0))
    n = np.c_[-t[:, 1], t[:, 0]]
    return [tuple(q) for q in np.r_[p + n * half, (p - n * half)[::-1]]]


# ------------------------------------------------------------ upper receiver
R = 4.5
FLAT = SIDE - R
ARC = R * pi / 2
DOWN = TOP - R - RIM
HALF = FLAT + ARC + DOWN
SWEEP = pi / 2 + asin(-RIM / NOSE)


def beads(u, v):
    """Height of the flat bead pressed round the port and along the roof, its
    corners filled where it meets itself and the cross ribs."""
    x0, x1, r = PORT
    cu = np.clip(u, x0 + r, x1 - r)
    d = np.abs(np.hypot(u - cu, v) - (r + 3.9)) - 1.9
    line = np.where((u > x1) | (u < x0), np.abs(v) - 2.7, 99)
    rib = np.where(u < x0, np.abs(u - RIBS[0]) - 0.6, 99)
    k = 5.0
    for q in (line, rib):
        t = np.clip(0.5 + 0.5 * (q - d) / k, 0, 1)
        d = q * (1 - t) + d * t - k * t * (1 - t)
    # inside the ring nothing is filled
    return ease((1.5 - np.maximum(d, np.where(np.hypot(u - cu, v) < r + 2, 2 + r - np.hypot(u - cu, v), -9))) / 1.5) * (u < -72)


def bead_edge(height, slack):
    """The outline of the beads at one height: half width for each place along
    the roof, thinned to the points that matter."""
    u = np.r_[np.linspace(RIBS[0] + 3.05, -73.5, 700)]
    low, high = np.full(len(u), 1.0), np.full(len(u), 17.0)
    x0, x1, r = PORT
    cu = np.clip(u, x0 + r, x1 - r)
    low = np.maximum(low, np.sqrt(np.maximum(0, (r + 3.9) ** 2 - (u - cu) ** 2)))
    for _ in range(30):
        mid = (low + high) / 2
        on = beads(u, mid) > height
        low, high = np.where(on, mid, low), np.where(on, high, mid)
    p = np.c_[u, low][low < 16.9]
    keep, todo = {0, len(p) - 1}, [(0, len(p) - 1)]
    while todo:
        a, b = todo.pop()
        if b - a < 2:
            continue
        t = unit(p[b] - p[a])
        d = np.abs((p[a:b, 0] - p[a, 0]) * t[1] - (p[a:b, 1] - p[a, 1]) * t[0])
        i = a + int(d.argmax())
        if d.max() > slack:
            keep.add(i)
            todo += [(a, i), (i, b)]
    return p[sorted(keep)]


def upper(u, v):
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    a, s = np.abs(v), np.sign(v)
    # the box
    ang = np.clip((a - FLAT) / R, 0, pi / 2)
    z = np.where(a < FLAT, a, FLAT + R * np.sin(ang))
    y = np.where(a < FLAT, TOP, TOP - R + R * np.cos(ang)) - np.maximum(0, a - FLAT - ARC)
    nz, ny = np.where(a < FLAT, 0, np.sin(ang)), np.where(a < FLAT, 1, np.cos(ang))
    # the round nose
    f = a / HALF * SWEEP
    t = ease((-u - 55.5 - 2.5 * ny) / 9.0)
    y, z = y * t + NOSE * np.cos(f) * (1 - t), z * t + NOSE * np.sin(f) * (1 - t)
    ny, nz = ny * t + np.cos(f) * (1 - t), nz * t + np.sin(f) * (1 - t)
    # pressed ridges
    low = ease((HALF - 0.6 - a) / 2.2)
    h = np.zeros(u.shape)
    for c in RIBS:
        h = np.maximum(h, 1.45 * bump(u - c, 0.5, 1.9) * low)
    h = np.maximum(h, 1.25 * beads(u, v) * (u > RIBS[0]))
    h = np.maximum(h, 0.75 * ease((-u - 237.6) / 3.2) * ease((HALF - a + 3) / 3))
    return np.stack([u + 0.0, y + h * ny, -s * (z + h * nz)], -1)


BELLY = [(-40, -13.9), (-60, -13.9), (-72, -15.6), (-86, -16.4), (-93, -18.4), (-100, -22.6), (-105.5, -25.6), (-114, -27.7)]


def belly(u, v):
    from scipy.interpolate import PchipInterpolator
    u, v = np.broadcast_arrays(np.asarray(u, float), np.asarray(v, float))
    b = np.array(BELLY[::-1])
    yb = PchipInterpolator(b[:, 0], b[:, 1])(u)
    a, s = np.abs(v), np.sign(v)  # v runs from -1 to 1
    q, w = 3.0, 13.0
    ang = np.clip((a - 0.45) / 0.2, 0, 1) * pi / 2
    z = np.where(a < 0.45, a / 0.45 * (w - q), w - q + q * np.sin(ang))
    y = yb + q - q * np.cos(ang) + np.clip((a - 0.65) / 0.35, 0, 1) * (RIM - yb - q)
    f = a * (pi - SWEEP)
    t = ease((-u - 58) / 9)
    return np.stack([u + 0.0, y * t - NOSE * np.cos(f) * (1 - t), s * (z * t + NOSE * np.sin(f) * (1 - t))], -1)


def receiver_cover(m):
    f = m.fine
    around = {0: 26, 1: 14, 2: 7}[f]
    rib = {0: (-2.4, -1.75, -1.1, -0.5, 0.5, 1.1, 1.75, 2.4), 1: (-2.4, -1.4, -0.5, 0.5, 1.4, 2.4), 2: ()}[f]
    us = [-50, -69.5, -248.6, -100, -190] + [c + d for c in RIBS for d in rib]
    us += list(np.linspace(-68, -54, (9, 5, 3)[f])) + ([-237.6, -238.4, -239.2, -240, -240.8] if f == 0 else [-237.6, -240.8] if f == 1 else [])
    arc = np.linspace(0, 1, (6, 4, 2)[f])
    vs = np.r_[0, FLAT / 2, FLAT + ARC * arc, FLAT + ARC + DOWN * np.array([0.25, 0.5, 0.75, 1.0])]
    if f == 0:
        vs = np.r_[vs, HALF - np.array([0.6, 1.3, 2.0, 2.8])]
    elif f == 1:
        vs = np.r_[vs, HALF - np.array([0.6, 2.8])]
    vs = np.unique(np.r_[-vs, vs])
    x0, x1, r = PORT
    port = stadium(x0, x1, 0, r, around // 2)
    ways = []
    if f < 2:
        for d in (0.5, 1.2, 2.0) if f == 0 else (0.5, 2.0):
            q = stadium(x0 - d, x1 + d, 0, r + d, around // 2)
            ways.append(np.vstack([q, q[:1]]))
        for h in (0.03, 0.5, 0.97) if f == 0 else (0.05, 0.95):
            q = bead_edge(h, (0.08, 0.25)[f])
            ways += [q, q * [1, -1]]
    reach = bead_edge(0.03, 0.02) if f < 2 else None
    # the slots the cocking knobs run in, wider at the back
    sx0, sx1, sy, sr = SLOT
    sv = FLAT + ARC + (TOP - R - sy)
    big = 2.65
    a = np.linspace(-pi / 2, pi / 2, max(3, around // 3))
    slot = np.r_[np.c_[sx1 - sr + sr * np.cos(a), sr * np.sin(a)], np.c_[sx0 + 9.0, sr], np.c_[sx0 + 8.2, big], np.c_[sx0 + big - big * np.cos(a), -big * np.sin(a)][::1], np.c_[sx0 + 8.2, -big], np.c_[sx0 + 9.0, -sr]]
    # the rounded shoulders need lines of their own, clear of the ridge
    for w in vs[(np.abs(vs) >= FLAT - 1e-6) & (np.abs(vs) < FLAT + ARC + 1e-6)] if f < 2 else ():
        u = np.linspace(RIBS[0] + 3, -73, 400)
        clear = np.interp(u, reach[:, 0], reach[:, 1]) + 0.35 < abs(w)
        clear &= u > reach[0, 0] + 0.5 if abs(w) < 16 else True
        for k in np.split(np.arange(400), np.flatnonzero(np.diff(clear.astype(int))) + 1):
            if clear[k[0]] and len(k) > 1:
                ways.append(np.array([[u[k[0]], w], [u[k[-1]], w]]))
    wide = FLAT if f == 2 else FLAT + ARC
    areas = [((RIBS[0] + 3, -wide, -73, wide), ways, [port])]
    if f < 2:
        for s in (1, -1):
            areas.append(((sx0 - 3, min(s * (sv - 3.6), s * (sv + 3.6)), sx1 + 3, max(s * (sv - 3.6), s * (sv + 3.6))), [], [np.c_[slot[:, 0], s * (sv + slot[:, 1])]]))
        vs = np.r_[vs, sv - 3.6, sv + 3.6, -sv - 3.6, -sv + 3.6]
        us = us + [sx0 - 3, sx1 + 3, RIBS[0] + 3, -73]
    else:
        us += [RIBS[0] + 3, -73]
    m.sheet("cover", upper, us, vs, areas, depth=1.3)
    with m.using(weight=0.25, mat="inside"):  # its inner side, seen through the port
        for s in (1, -1):
            m.plate("cover inside", [(-245, -11.6), (-73, -11.6), (-73, 17), (-245, 17)], s * 12.75 - 0.01, s * 12.75 + 0.01, 0, faces=(s > 0, s < 0), walls=False)
        P = np.array([[-245, 17.4, -12.7], [-172, 17.4, -12.7], [-172, 17.4, 12.7], [-245, 17.4, 12.7], [-128, 17.4, -12.7], [-74, 17.4, -12.7], [-74, 17.4, 12.7], [-128, 17.4, 12.7]])
        m.add("cover inside", P, np.broadcast_to([0, -1, 0], P.shape), P[:, [0, 2]], [[0, 1, 2], [0, 2, 3], [4, 5, 6], [4, 6, 7]])
    m.sheet("belly", belly, np.r_[-50, np.linspace(-58, -68, (6, 4, 2)[f]), np.linspace(-68, -114, (14, 8, 4)[f])],
            np.unique(np.r_[np.linspace(0, 0.45, 3), np.linspace(0.45, 0.65, (5, 3, 2)[f]), 1] * np.array([[1], [-1]])), uv=lambda u, v: (u, v * 26))
    # the nose, turned, and the ring the barrel sits in
    m.lathe("nose", [(-40.7, 5.6), (-40.7, 8.9, 0.2), (-39.9, 8.9, 0.3), (-39.9, NOSE, 4.2), (-50, NOSE)], {0: 48, 1: 28, 2: 12}[f])
    if f < 2:
        # small hole on each flank above the front of the knob
        for M in (LEFT, RIGHT):
            with m.at(M(-68.9, 6.4, 13.98 if M is RIGHT else -13.98)):
                m.lathe("eye", [(-0.3, 0.05), (0.02, 1.0), (0.14, 1.5), (0.02, 1.75)], 14 if f == 0 else 6)


def flange(m):
    """The doubled lower edge of the cover, down to the ear of the hinge pin."""
    f = m.fine
    base = [(-61.5, -8.3, 0.6), (-61.5, -13.6, 2.5), (-68, -15.7, 4), (-87, -16.5, 6), (-95.5, -19.4, 8), (-104.6, -25.3, 6), (-114.2, -27.9, 0.8), (-114.2, -16.2, 0.8)]
    notch = [(-190.4, -16.2, 1.2), (-191.6, -12.3, 2.6), (-204.6, -12.3, 2.6), (-205.8, -16.2, 1.2)]
    sel = [(-212.6, -16.2, 0.8), (-213.2, -14.3, 0.8), (-229.3, -14.3, 0.8), (-229.6, -15.6, 0.8)]
    end = [(-233.0, -15.6, 3.6), (-233.0, -8.3, 3.6)]
    for left in (True, False):
        o = base + (notch if f < 2 else []) + (sel if left and f < 2 else [(-229.6, -16.2, 0.8)]) + end
        with m.at(np.eye(4) if not left else MIRROR):
            m.plate("flange", o, 12.6, 15.0, (0, 0.55), faces=(0, 1))
            if f < 2:
                for x in (-99.3, -109.4):
                    with m.at(RIGHT(x, -11.5, 15.0)):
                        m.lathe("weld", [(-0.35, 0.05), (-0.3, 0.8), (0.1, 1.35, 0.3), (0.02, 1.75)], 14 if f == 0 else 6)
            # fill behind, under the pressed rear part
            m.plate("cover foot", [(-248.6, -14.7, 0.4), (-229, -14.7, 0.4), (-229, -7, 0.4), (-248.6, -7, 0.4)], 12.0, 14.15, (0, 0.1), faces=(0, 1), walls=False)


def back_plate(m):
    f = m.fine
    with m.at(frame([0, 0, 1], [0, 1, 0], [-1, 0, 0], (-248.4, 0, 0))):  # local z backwards
        o = [(-15.6, -13, 0.8), (15.6, -13, 0.8), (15.6, 20.0, 4.6), (-15.6, 20.0, 4.6)]
        m.plate("back", o, 0, 4.6, (0.5, 0.8))
        if f < 2:
            for s in (-1, 1):  # heads of the two rods the return springs run on
                with m.at(frame([0, 0, 1], [0, 1, 0], [-1, 0, 0], (s * 9.6, 13.6, 4.6))):
                    m.lathe("rod head", [(-0.2, 0.05), (-0.2, 0.7), (0.25, 1.0, 0.2), (0.25, 2.3, 0.3), (-0.1, 2.4)], 16 if f == 0 else 8)
    for s in (1, -1):
        with m.at(np.eye(4) if s > 0 else MIRROR):
            m.plate("back foot", [(-252.9, -11.2, 0.5), (-245.2, -17.5, 0.8), (-235.2, -17.5, 0.8), (-235.2, -14.7, 0.6), (-243.0, -14.7, 5), (-248.2, -9, 1), (-248.2, 0), (-252.9, 0)], 11.5, 15.55, (0.2, 0.5), faces=(0, 1))


# ------------------------------------------------------------ lower receiver
WELL = (-152.8, -117.4, 9.5)
SLOPE = (36.3 - 28.1) / (156.5 - 114.6)


def bottom(x):
    return -28.1 - (-114.6 - x) * SLOPE if x > -156.5 else -36.3 - (-156.5 - x) * 0.05


def lower(m):
    f = m.fine
    o = [(-114.6, -11.4), (-114.6, -28.1, 1.0), (WELL[1], bottom(WELL[1])), (WELL[0], bottom(WELL[0])), (-168, -37.0, 9), (-176, -37.0), (-203.5, -37.0),
         (-262.2, -37.0, 0.9), (-262.2, -34.6, 1.6), (-259.8, -31.0, 2.5), (-255.6, -28.6, 4.5), (-253.5, -23.5, 5), (-253.5, -11.4)]
    dish = [(-146.9, -31.0, 1.2), (-116.9, -24.7, 1.2), (-116.9, -18.4, 1.2), (-146.9, -18.4, 1.2)]
    skip = lambda p, n: n[1] < -0.8 and (WELL[0] - 0.1 < p[0] < WELL[1] + 0.1 or -203.6 < p[0] < -175.9)
    for s in (1, -1):
        with m.at(np.eye(4) if s > 0 else MIRROR):
            holes = [dict(path=dish, depth=1.5, side=1, bevel=0.35, slope=0.5)] if f < 2 else []
            if s < 0 and f < 2:
                holes += [dict(path=round_(-209.0, -29.4, 1.8), depth=1.6, side=1, bevel=0.25),
                          dict(path=[(-229.8, -20.0, 0.5), (-229.8, -14.2, 0.5), (-227.0, -14.2, 0.5), (-227.0, -20.0, 1.3)], depth=1.0, side=1, bevel=0.2)]
            m.plate("lower", o, 0.0, 13.0, (0, 0.5), holes, faces=(0, 1), walls=True, skip=lambda p, n: skip(p, n) or n[1] > 0.9)
        if f < 2:  # what shows in the gap at the hinge
            with m.at(np.eye(4) if s > 0 else MIRROR), m.using(weight=0.3):
                m.plate("hinge block", [(-117, -26.6), (-104, -23), (-104, -11), (-117, -11)], 0, 12.55, 0, faces=(0, 1), walls=False)
    # underneath: the magazine well and the slot of the trigger
    c, s_ = 1 / np.hypot(1, SLOPE), SLOPE / np.hypot(1, SLOPE)
    y0 = bottom(WELL[1])
    long = (WELL[1] - WELL[0]) / c
    with m.at(frame([-c, -s_, 0], [0, 0, -1], [s_, -c, 0], (WELL[1], y0, 0))):
        well = [(1.0, -WELL[2], 2.2), (long - 1.0, -WELL[2], 1.2), (long - 1.0, WELL[2], 1.2), (1.0, WELL[2], 2.2)]
        m.plate("well", [(0, -13), (long, -13), (long, 13), (0, 13)], -26, 0, (0, 0), [dict(path=well, depth=24, side=1, bevel=0.6, floor=False, weight=0.35)], faces=(0, 1), walls=False)
    with m.at(frame([1, 0, 0], [0, 0, 1], [0, -1, 0], (0, -37.0, 0))):
        m.plate("underside", [(-203.5, -13), (-176, -13), (-176, 13), (-203.5, 13)], -8, 0, (0, 0), [dict(path=[(-201, -3.6, 0.6), (-184, -3.6, 0.6), (-184, 3.6, 0.6), (-201, 3.6, 0.6)], depth=7, side=1, bevel=0.3, weight=0.3)], faces=(0, 1), walls=False)
    if f == 2:
        return
    # pins that show on both flanks: hinge pin, hammer stop, trigger
    for M, z in ((LEFT, -1), (RIGHT, 1)):
        with m.using(mat="pin"):
            with m.at(M(-109.6, -21.6, 0)):
                if z < 0:
                    m.lathe("hinge pin", [(16.8, 0.05), (16.8, 4.1, 0.5), (14.5, 4.1)])
                else:
                    m.lathe("hinge pin", [(15.6, 0.05), (15.6, 2.3, 0.4), (15.1, 2.3), (15.1, 4.1, 0.4), (14.5, 4.1)])
            with m.at(M(-171.2, -24.7, 0)):
                m.lathe("trigger pin", [(12.75, 0.05), (12.75, 1.45, 0.3), (12.5, 1.75), (13.02, 1.95)])
            with m.at(M(HAMMER[0], HAMMER[1], 0)):
                m.lathe("hammer pin", [(14.6 if z < 0 else 14.2, 0.05), (14.6 if z < 0 else 14.2, 3.6 if z < 0 else 2.9, 0.5), (12.8, 3.6 if z < 0 else 2.9)])
    with m.using(mat="pin"):
        with m.at(RIGHT(-210.0, -30.2, 0)):
            m.lathe("cross pin", [(12.8, 0.05), (12.8, 1.8, 0.3), (12.5, 2.1), (13.02, 2.35)])
        with m.at(RIGHT(SELECTOR[0], SELECTOR[1], 0)):
            m.lathe("selector end", [(13.35, 0.05), (13.35, 4.0, 0.4), (12.8, 4.0)])
        with m.at(LEFT(SELECTOR[0], SELECTOR[1], 0)):
            m.lathe("selector seat", [(13.5, 1.0), (13.5, 4.6, 0.4), (12.8, 4.6)])
    # the plate on the right that holds the trigger group
    o = [(-201.2, -38.2, 0.8), (-201.2, -29.6, 1.2), (-178.5, -29.0, 1.5), (-174.5, -25.0, 2.0), (-167.2, -25.0, 2.5), (-164.6, -30.5, 1.5), (-162.4, -33.5, 1.0), (-162.4, -38.2, 0.8),
         (-166.2, -38.2, 0.5), (-166.2, -36.4, 0.6), (-176.6, -36.4, 0.6), (-176.6, -38.2, 0.5), (-181.4, -38.2, 0.5), (-181.4, -36.4, 0.6), (-196.2, -36.4, 0.6), (-196.2, -38.2, 0.5)]
    m.plate("side plate", o, 12.8, 14.3, (0, 0.35), faces=(0, 1))
    with m.using(mat="pin"):
        with m.at(RIGHT(-171.0, -25.6, 0)):
            m.lathe("latch", [(14.2, 0.05), (14.2, 2.4, 0.4), (12.8, 2.4)])


def barrel(m):
    f = m.fine
    with m.using(mat="barrel"):
        m.lathe("barrel", [(-18, 3.75), (-1.0, 3.75), (0.0, 4.75, 0.35), (0.0, 5.75, 1.0), (-34.6, 5.75, 0.3), (-34.9, 6.15, 0.25), (-36.5, 6.15, 0.2), (-36.7, 5.7), (-37.3, 5.7), (-37.5, 6.15, 0.2), (-41.0, 6.15)], {0: 36, 1: 18, 2: 8}[f])
    with m.using(mat="bore", weight=0.5):
        m.lathe("bore", [(-30, 0.05), (-30, 3.75), (-12, 3.75)], {0: 24, 1: 10, 2: 6}[f])
        # the breech, looking forward from the port
        m.lathe("breech", [(-115.2, 7.6), (-115.2, 4.6), (-114.0, 4.25), (-97, 4.2), (-97, 0.05)], {0: 28, 1: 12, 2: 6}[f])


def sights(m):
    f = m.fine
    y0 = TOP + 0.1
    with m.using(mat="blued"):
        with m.at(frame([1, 0, 0], [0, 0, -1], [0, 1, 0], (0, y0, 0))):  # local z up
            holes = [dict(path=round_(x, z, 1.55), depth=0.45, side=1, bevel=0.35, slope=0.5) for x in (-80.6, -76.6) for z in (-2.3, 2.3)] if f == 0 else []
            m.plate("front base", [(-83.4, -9.2, 1.5), (-65.6, -9.2, 4.0), (-65.6, 9.2, 4.0), (-83.4, 9.2, 1.5)], -1.2, 1.15, (0, 0.35), holes, faces=(0, 1))
        # ears: sheet turned up, over and outwards, so the stock wires snap under them
        for s in (1, -1):
            line = bend(m, [(8.7, y0 + 0.6, 0), (8.7, y0 + 9.4, 0, 2.0), (13.0, y0 + 9.4, 0, 2.0), (13.0, y0 + 5.4, 0, 1.9), (10.6, y0 + 5.2, 0)])[:, :2]
            o = strip(line, 0.55)
            with m.at(frame([0, 0, s], [0, 1, 0], [-1, 0, 0], (0, 0, 0))):
                m.plate("ear", o, 66.0, 77.4, 0.22)
        with m.at(frame([0, 1, 0], [1, 0, 0], [0, 0, -1], (-70.6, y0, 0))):
            m.lathe("post ring", [(1.6, 2.4), (2.3, 2.5, 0.3), (2.3, 4.0, 0.4), (0.9, 4.2)], {0: 24, 1: 12, 2: 6}[f])
            with m.using(mat="pin"):
                m.lathe("post", [(9.3, 0.05), (9.3, 1.05, 0.25), (4.4, 1.05, 0.3), (4.2, 1.9, 0.3), (1.2, 1.9)], {0: 18, 1: 9, 2: 5}[f])
        # rear: a welded cradle with two round cheeks, the leaf turns between them
        x, y = REAR_SIGHT
        for s in (1, -1):
            with m.at(np.eye(4) if s > 0 else MIRROR):
                m.plate("rear cheek", [(x - 6.4, y0 - 0.8, 0.5), (x + 6.4, y0 - 0.8, 0.5), (x + 6.5, y + 1.2, 1), (x + 6.5, y + 7.2, 6.4), (x - 6.5, y + 7.2, 6.4), (x - 6.5, y + 1.2, 1)], 6.6, 8.5, 0.4)
                if f < 2:
                    with m.at(RIGHT(x, y, 0)), m.using(mat="pin"):
                        m.lathe("rear pin", [(8.75, 0.05), (8.75, 1.0, 0.3), (8.4, 1.3)], 12 if f == 0 else 6)
    with m.using(node="rear sight", mat="blued"):
        # two leaves at a right angle round one hub, each with its notch
        with m.at(frame([0, 0, 1], [0, 1, 0], [-1, 0, 0], (x, y, 0))):  # local x right, z back
            with m.at(turn([1, 0, 0], 0)):
                m.plate("leaf", [(-6.4, -1.5, 0.4), (6.4, -1.5, 0.4), (6.4, 4.6, 0.5), (1.15, 4.6, 0.25), (1.15, 2.6, 0.5), (-1.15, 2.6, 0.5), (-1.15, 4.6, 0.25), (-6.4, 4.6, 0.5)], 1.7, 3.2, 0.25)
            with m.at(turn([1, 0, 0], 90)):
                m.plate("leaf", [(-6.4, -1.5, 0.4), (6.4, -1.5, 0.4), (6.4, 4.2, 0.5), (1.15, 4.2, 0.25), (1.15, 2.2, 0.5), (-1.15, 2.2, 0.5), (-1.15, 4.2, 0.25), (-6.4, 4.2, 0.5)], 1.7, 3.2, 0.25)
        with m.at(RIGHT(x, y, 0)):
            m.lathe("hub", [(6.4, 1.0), (6.4, 2.6, 0.3), (-6.4, 2.6, 0.3), (-6.4, 1.0)], {0: 18, 1: 8, 2: 5}[f])


GUARD = [(-203.2, -37.6, 0), (-203.2, -60.6, 0, 3.0), (-207.0, -65.6, 0, 5.0), (-180.0, -68.6, 0, 9), (-164.0, -67.0, 0, 13), (-161.8, -44.5, 0, 10.5), (-173.0, -37.9, 0, 6), (-178.5, -37.9, 0)]


def guard(m):
    line = [(-207.6, -65.0, 0), (-203.0, -66.8, 0, 6), (-178.0, -69.0, 0, 14), (-162.4, -65.0, 0, 13), (-162.4, -43.2, 0, 13), (-176.0, -37.8, 0, 5), (-181.0, -37.8, 0)]
    m.plate("guard", strip(bend(m, line)[:, :2], 0.75), -5.0, 5.0, 0.32)
    if m.fine < 2:
        with m.at(frame([0, -1, 0], [1, 0, 0], [0, 0, 1], (-178.6, -38.4, 0))), m.using(mat="pin"):
            m.lathe("guard rivet", [(0.9, 0.05), (0.75, 1.2), (0.0, 1.9)], 12)
        # the bolt catch, its ribbed foot behind the magazine
        with m.using(node="bolt catch", mat="blued"):
            teeth = []
            for i in range(9):
                x = -155.6 - i * 1.35
                teeth += [(x, -40.9, 0.12), (x - 0.65, -41.6, 0.12)]
            o = [(-154.6, -37.0, 0.5), (-154.6, -40.9, 0.4)] + (teeth if m.fine == 0 else []) + [(-168.4, -40.9, 0.4), (-169.6, -37.0, 0.5)]
            m.plate("bolt catch", o, -8.2, 6.0, 0.25)


def grip(m):
    """Turned and carved from one block of wood: flat cheeks above, a waist for
    the thumb, four flutes down each side."""
    from scipy.interpolate import PchipInterpolator
    f = m.fine
    rows = np.array([  # y, front x, back x, half width, front roundness, back roundness
        (-37.1, -207.0, -262.4, 14.7, 1.2, 1.6), (-41.5, -207.0, -262.0, 14.8, 1.2, 1.9), (-45.5, -207.0, -258.6, 14.8, 1.4, 3.5), (-50.0, -207.0, -254.7, 14.8, 1.5, 5.5),
        (-55.0, -207.0, -252.9, 14.8, 1.6, 7.0), (-60.0, -207.0, -252.7, 14.7, 1.8, 8.0), (-65.5, -207.2, -253.0, 14.5, 2.4, 9.5), (-69.0, -208.4, -253.4, 14.2, 4.5, 10.5),
        (-73.0, -211.3, -254.1, 13.9, 7.5, 11.0), (-78.0, -214.6, -255.2, 13.9, 9.0, 11.5), (-84.0, -216.6, -256.9, 14.2, 9.6, 11.8), (-92.0, -217.4, -259.3, 14.7, 9.8, 12.0),
        (-102.0, -217.2, -261.7, 15.2, 10.0, 12.2), (-112.0, -216.4, -263.6, 15.5, 10.2, 12.4), (-121.0, -215.6, -264.6, 15.6, 10.4, 12.6), (-127.5, -215.2, -264.9, 15.6, 10.4, 12.6)])
    shape = PchipInterpolator(-rows[:, 0], rows[:, 1:])
    flutes = [-234.6, -240.5, -246.4, -252.3]

    def section(y, t):
        """t from -1 (front middle) by 0 (side) to 1 (back middle), on one side."""
        x1, x0, w, r1, r0 = shape(-y).T
        r1, r0 = np.minimum(r1, w - 0.3), np.minimum(r0, w - 0.3)
        a1, a0 = r1 * pi / 2, r0 * pi / 2
        L = np.stack([w - r1, a1, (x1 - r1) - (x0 + r0), a0, w - r0])
        c = np.r_[np.zeros((1, len(y))), np.cumsum(L, 0)]
        s = (t + 1) / 2 * c[-1]
        x, z = np.zeros_like(s), np.zeros_like(s)
        k = [(s >= c[i]) & ((s < c[i + 1]) | (i == 4)) for i in range(5)]
        d = [s - c[i] for i in range(5)]
        x[k[0]], z[k[0]] = x1[k[0]], d[0][k[0]]
        g = d[1] / r1
        x[k[1]], z[k[1]] = (x1 - r1 + r1 * np.cos(g))[k[1]], (w - r1 + r1 * np.sin(g))[k[1]]
        x[k[2]], z[k[2]] = (x1 - r1 - d[2])[k[2]], w[k[2]]
        g = d[3] / r0
        x[k[3]], z[k[3]] = (x0 + r0 - r0 * np.sin(g))[k[3]], (w - r0 + r0 * np.cos(g))[k[3]]
        x[k[4]], z[k[4]] = x0[k[4]], (w - r0 - d[4])[k[4]]
        return x, z

    many = np.linspace(-1, 1, 4001)
    across = section(np.full(4001, -100.0), many)[0]
    mids = np.flatnonzero(np.abs(many) < 0.9)
    find = lambda x: np.array([many[mids[np.argmin(np.abs(across[mids] - q))]] for q in x])
    knots = np.array([c + d for c in flutes for d in (1.95, -1.95)])
    knots_t = find(knots)

    def surface(sgn):
        def mapf(u, v):
            shp = np.broadcast(u, v).shape
            y, t = (np.broadcast_to(a, shp).ravel().astype(float) for a in (u, v))
            t = np.clip(t, -1, 1)
            # the net follows the cut that leaves the cheek standing above the waist
            x = section(np.full(len(y), -60.0), t)[0]
            rise = 13.5 * np.clip((-216.0 - x) / 34, 0, 1.15) ** 1.35
            y = y + rise * np.interp(y, [-76.5, -70.5, -65, -40], [0, 1, 1, 0])
            # and lines straight down along the flutes
            to = np.clip(y, -127.5, -37.1)
            low, high = np.full((len(knots), len(y)), -1.0), np.ones((len(knots), len(y)))
            for _ in range(16):
                mid = (low + high) / 2
                over = np.array([section(to, q)[0] for q in mid]) > knots[:, None]
                low, high = np.where(over, mid, low), np.where(over, high, mid)
            w = ease((-70.0 - y) / 7)
            k = np.r_[[np.full(len(y), -1.0)], knots_t[:, None] + (low - knots_t[:, None]) * w, [np.ones(len(y))]]
            home = np.r_[-1, knots_t, 1]
            i = np.clip(np.searchsorted(home, t, "right") - 1, 0, len(home) - 2)
            j = np.arange(len(y))
            t = k[i, j] + (k[i + 1, j] - k[i, j]) * (t - home[i]) / (home[i + 1] - home[i])
            x, z = section(to, t)
            line = -66.8 + 13.5 * np.clip((-216.0 - x) / 34, 0, 1.15) ** 1.35
            below = line - y
            z = z - 1.5 * np.clip(z / 12, 0, 1) ** 2 * ease((below + 1.5) / 8.0) * (1 - ease((below - 8.0) / 16.0))
            _, bx, _, _, br = shape(-to).T
            was = x
            for c in flutes:
                top = -80.2 - (0 if c > -250 else 0.8)
                yy = np.clip(y, -119.6, top)
                # cut square to the wood, also where it turns towards the back
                sin = np.clip((bx + br - was) / br, 0, 0.9)
                d = np.hypot((was - c) / np.sqrt(1 - sin ** 2), y - yy)
                cut = 1.55 * np.clip(1 - (d / 1.9) ** 2, 0, 1) ** 0.75
                x, z = x + cut * sin, z - cut * np.sqrt(1 - sin ** 2)
            return np.stack([x, y, sgn * z], -1).reshape(*shp, 3)
        return mapf

    ys = np.unique([[-37.1, -41, -46, -52, -58, -64, -66.5, -67.3, -68.1, -69, -70.2, -72, -76.5, -78.2, -79, -80.2, -81.0, -81.9, -83.0, -85.7, -88, -96, -106, -116, -118.6, -120, -121.3, -123, -127.5],
                    [-37.1, -46, -58, -66.2, -67.6, -69, -70.4, -75, -80, -82, -87, -106, -119, -121, -127.5], [-37.1, -50, -66.5, -70, -90, -110, -127.5]][f])
    # Where the flutes run, the net gets lines along them.
    if f == 0:
        tt = find([c + d for d in (-1.95, -1.3, -0.5, 0.5, 1.3, 1.95) for c in flutes])
        ts = np.unique(np.r_[tt, -1, np.linspace(-0.88, -0.35, 7), -0.2, np.linspace(max(tt), 1, 6)[1:]])
    else:
        ts = np.linspace(-1, 1, (0, 21, 9)[f])
    with m.using(mat="wood"):
        for s in (1, -1):
            m.sheet("grip", surface(s), ys, ts, uv=lambda y, t: (t * 41, y), flip=s)
        # top and bottom
        for y, up in ((-37.1, 1), (-127.5, -1)):
            t = np.linspace(-1, 1, (25, 13, 7)[f])
            x, z = section(np.full(len(t), y), t)
            o = np.r_[np.c_[x, z], np.c_[x, -z][::-1][1:-1]]
            lip = 0 if up > 0 else 1.6
            c = np.array([(x.max() + x.min()) / 2, 0])
            P = np.c_[o[:, 0], np.full(len(o), y), o[:, 1]]
            if lip and f < 2:
                d = unit(o - c)
                n = np.c_[d[:, 0], 0 * d[:, 0], d[:, 1]]
                ring = np.vstack([P, P[:1]])
                nn = np.vstack([n, n[:1]])
                k = (3, 2)[f]
                w = np.linspace(0, pi / 2, k + 1)
                s_ = np.r_[0, np.cumsum(np.linalg.norm(np.diff(ring, axis=0), axis=1))]
                m.grid("grip lip", [ring - nn * lip * (1 - cos(a)) - [0, lip * sin(a), 0] for a in w], [nn * cos(a) - [0, sin(a), 0] for a in w], s_[None], np.linspace(0, 2.5, k + 1)[:, None])
                P = P - n * lip - [0, lip, 0]
            with m.using(weight=0.15 if up > 0 else 0.7):
                m.disc("grip end", P, [0, up, 0])
    # the steel cap below, its stud, and the loop for the lanyard
    with m.at(frame([1, 0, 0], [0, 0, 1], [0, -1, 0], (-239.8, -129.0, 0))):  # local z down
        o = [(14.5 * cos(a), 11.0 * sin(a)) for a in np.linspace(0, 2 * pi, (29, 15, 9)[f])[:-1]]
        m.plate("cap", o, -0.5, 0.9, (0, 0.35), faces=(0, 1))
        if f < 2:
            m.box("cap bar", (-4.0, -3.4, 0.6), (13.5, 3.4, 2.0), 0.4)
            with m.at(frame([0, 0, 1], [1, 0, 0], [0, 1, 0], (-1.0, 0, 0))), m.using(mat="pin"):
                m.lathe("cap stud", [(1.9, 0.05), (1.9, 1.0, 0.2), (2.9, 1.3, 0.2), (2.9, 2.6, 0.4), (1.9, 2.8)], (18, 9)[f])
            with m.using(mat="wire"):
                for x in (-7.5, 15.0):
                    a = np.linspace(0, 2 * pi, (15, 9)[f])[:-1]
                    P = [(x, 3.0 * np.sin(w), 1.3 + 1.9 - 1.9 * np.cos(w)) for w in np.r_[a, a[0]]]
                    m.tube("loop", P, 0.85, (6, 5)[f])


def moving(m):
    """Bolt, trigger, selector, buttons."""
    f = m.fine
    x0, x1, xf, w, yt = -167.5, -115.4, -72.0, 12.2, 16.6
    with m.using(node="bolt", mat="bright"):
        # the block behind the barrel, its face to the breech
        m.plate("bolt", [(x0, -3.4, 0.6), (x1, -3.4, 0.6), (x1, yt, 0.6), (x0, yt, 0.6)], -w, w, 0.7, weight=0.8)
        m.plate("bolt keel", [(x0, -7.0, 0.6), (x1, -7.0, 0.6), (x1, -3.0), (x0, -3.0)], -4.2, 4.2, 0.4, weight=0.3)
        if f < 2:
            with m.at(frame([1, 0, 0], [0, 1, 0], [0, 0, 1], (x1, 0, 0))), m.using(mat="pin"):
                m.lathe("bolt face", [(0.03, 0.05), (0.03, 0.9), (0.06, 0.95), (0.06, 4.6), (0.5, 4.9), (0.5, 5.6), (0.02, 5.8)], 20 if f == 0 else 8)
                m.box("extractor", (-9, 3.6, -1.8), (2.4, 6.4, 1.8), 0.4)
        # the hood round the barrel: roof with the way out for the cases, and cheeks
        with m.at(frame([1, 0, 0], [0, 0, -1], [0, 1, 0], (0, 0, 0))):
            m.plate("hood", [(x1 - 2, -w, 0.5), (xf, -w, 0.8), (xf, w, 0.8), (x1 - 2, w, 0.5)], 14.6, yt, 0.4, [dict(path=[tuple(q) for q in stadium(-111.5, -77.6, 0, 6.2, (9, 5, 3)[f])], bevel=0.35)], faces=(1, 1))
        for s in (1, -1):
            with m.at(np.eye(4) if s > 0 else MIRROR):
                m.plate("hood side", [(x1 - 2, -7.0, 0.5), (xf, -7.0, 1.0), (xf, yt, 1.0), (x1 - 2, yt, 0.5)], w - 2.0, w, 0.35, weight=0.4)
        for s, M in ((1, RIGHT), (-1, LEFT)):
            with m.at(M(*KNOB, 0)), m.using(mat="blued"):
                n = {0: 32, 1: 18, 2: 8}[f]
                steps, r, h = [], 1.9, 21.6
                if f < 2:
                    prof = [(h, 0.05), (h, 0.9), (h - 0.2, 1.25), (h - 0.55, 1.4)]
                    for k in range(6) if f == 0 else ():
                        r = 1.75 + k * 0.98
                        z = h - 0.3 - 0.042 * k * k * 1.35 - 0.12 * k
                        prof += [(z, r), (z - 0.08, r + 0.44), (z - 0.62, r + 0.62)]
                    prof += [] if f == 0 else [(20.6, 3.0), (19.6, 5.4)]
                    prof += [(17.6, 7.75), (17.1, 8.0), (16.2, 8.0), (15.4, 7.6), (15.3, 3.0)]
                else:
                    prof = [(h, 0.05), (20.0, 5.0), (17.2, 8.0), (15.4, 7.6)]
                m.lathe("knob", prof, n)
                m.lathe("knob stem", [(16, 1.7), (11, 1.7)], max(5, n // 4))
    with m.using(node="spring", mat="spring", weight=0.5):
        for s in (1, -1):
            m.tube("return spring", [(x0 + 0.2, 13.4, s * 9.8), (x0 - 40, 13.4, s * 9.8), (-248, 13.4, s * 9.8)], 1.5, (8, 5, 3)[f])
    with m.using(node="trigger", mat="blued"):
        o = [(-198.4, -35.5, 0.6), (-199.7, -42, 5), (-199.4, -49, 14), (-195.0, -56.5, 14), (-187.6, -63.6, 0.9), (-185.2, -61.9, 0.9), (-190.0, -54.5, 14), (-193.2, -47, 12), (-192.6, -40, 5), (-191.2, -35.5, 0.6)]
        m.plate("trigger", o, -3.3, 3.3, 1.0, soft=2)
    with m.using(node="selector", mat="blued"):  # drawn pointing straight down
        x, y = SELECTOR
        with m.at(LEFT(x, y, 0)):
            m.lathe("selector hub", [(15.6, 0.05), (15.6, 3.1, 0.5), (13.4, 3.1)], {0: 24, 1: 12, 2: 6}[f])
        with m.at(MIRROR):
            m.plate("selector", [(x - 2.9, y + 1.0, 1.5), (x + 2.9, y + 1.0, 1.5), (x + 2.45, y - 12.6, 0.8), (x - 2.45, y - 12.6, 0.8)], 14.0, 16.3, (0.2, 0.45))
            m.plate("selector tip", [(x - 2.7, y - 12.0, 0.6), (x + 2.7, y - 12.0, 0.6), (x + 2.55, y - 17.4, 1.1), (x - 2.55, y - 17.4, 1.1)], 14.2, 18.4, (0.3, 0.6))
            if f == 0:
                for i in range(4):
                    m.box("selector rib", (x - 1.95 + i * 1.12, y - 17.2, 18.1), (x - 1.45 + i * 1.12, y - 12.4, 18.95), 0.2)
    with m.using(node="mag button", mat="blued"):
        with m.at(LEFT(-156.0, -21.5, 0)):
            prof = [(17.3, 0.05), (17.3, 0.7), (17.05, 0.85), (17.05, 1.35), (17.35, 1.5), (17.35, 1.95), (17.05, 2.1), (17.05, 2.5), (17.3, 2.65), (17.3, 3.7), (16.7, 4.2), (12.6, 4.2)] if f == 0 else [(17.3, 0.05), (17.3, 3.7, 0.3), (16.6, 4.2, 0.3), (12.6, 4.2)]
            m.lathe("mag button", prof, {0: 24, 1: 14, 2: 7}[f])
        if f < 2:
            m.box("mag key", (-156.8, -17.6, -15.4), (-155.2, -14.8, -12.8), 0.25)


# ------------------------------------------------------------ folding stock
WIRE_Z = 12.4


def stock(m):
    """Drawn folded over the gun. Turns about the pivot by STOCK_SWING."""
    f = m.fine
    px, py = STOCK
    # brackets, fixed to the back plate
    horn = [(-251.0, 7.4, 0.3), (-253.0, 5.6, 0.8), (px, 5.4, 5.6), (-270.4, py, 5.6), (px, -6.8, 6), (-257, -9.2, 2), (-250.6, -10.8, 0.4), (-250.4, -7.0, 0.8), (-248.9, -4.6, 1.5), (-248.7, 1.6, 1.5), (-250.4, 4.2, 0.8)]
    screw = dict(path=[(px - 2.3, py - 0.42, 0.1), (px + 2.3, py - 0.42, 0.1), (px + 2.3, py + 0.42, 0.1), (px - 2.3, py + 0.42, 0.1)], depth=0.9, side=1, bevel=0.1)
    for s in (1, -1):
        with m.at(np.eye(4) if s > 0 else MIRROR):
            m.plate("bracket", horn, 12.4, 16.0, 0.55, soft=2, faces=(1, 1))
            if f < 2:
                with m.using(mat="pin"):
                    m.plate("bracket screw", [tuple(q) for q in circle(px, py, 2.75, (24, 12)[f])], 15.9, 16.25, (0, 0.2), [screw] if f == 0 else [], faces=(0, 1))
    with m.using(node="stock", mat="wire"):
        with m.at(RIGHT(px, py, 0)):
            m.lathe("knuckle", [(12.3, 0.05), (12.3, 5.1, 0.5), (3.2, 5.1, 0.4), (3.0, 4.3), (-3.0, 4.3), (-3.2, 5.1, 0.4), (-12.3, 5.1, 0.5), (-12.3, 0.05)], {0: 28, 1: 14, 2: 7}[f])
        cx = -262.6
        z = 9.0
        for s in (1, -1):
            with m.at(np.eye(4) if s > 0 else MIRROR):
                k = (12, 7, 4)[f]
                # collar, elbow, sleeve
                with m.at(frame([0, 1, 0], [1, 0, 0], [0, 0, -1], (cx, 0, z))):
                    m.lathe("collar", [(15.4, 3.2), (14.9, 4.5, 0.6), (3.0, 4.5)], {0: 26, 1: 12, 2: 6}[f])
                m.tube("elbow", [(cx, 12, z), (cx, 25.6, z + 1.2, 9.5), (-246, 26.2, WIRE_Z), (-240, 26.3, WIRE_Z)], [3.1] * 1, k)
                with m.at(frame(unit([1, -0.02, 0]), unit([0.02, 1, 0]), [0, 0, 1], (-247.4, 26.35, WIRE_Z))):
                    m.lathe("sleeve", [(16.2, 2.7), (16.0, 3.3, 0.5), (12.4, 4.2, 0.5), (1.4, 4.2, 0.4), (0.0, 3.8, 0.3), (-0.6, 3.0)], {0: 24, 1: 12, 2: 6}[f])
        # one wire from sleeve to sleeve: along the top, down, round, up, across, and back
        zz = WIRE_Z
        L = [(-233, 26.1, zz), (-120, 22.9, zz), (-35.8, 21.6, zz, 13.5), (-35.8, -41.4, zz, 13.8), (-8.0, -41.4, zz, 13.8), (-8.0, 14.2, zz, 12.3)]
        half = [np.r_[q, [0] * (4 - len(q))] for q in L]
        other = [np.r_[q[:2], -q[2], q[3]] for q in half[::-1]]
        m.tube("butt", half + other, 2.85, k)


def build(fine=0):
    m = Model(fine)
    for part in (receiver_cover, flange, back_plate, lower, barrel, sights, guard, grip, moving, stock):
        with m.using(tag=part.__name__, mat="milled" if part in (back_plate, lower) else "blued"):
            part(m)
    return m


if __name__ == "__main__":
    for q in range(3):
        m = build(q)
        n = {}
        for p in m.patches:
            n[p.tag] = n.get(p.tag, 0) + len(p.T)
        print(q, sum(n.values()), sum(len(p.P) for p in m.patches), n)
