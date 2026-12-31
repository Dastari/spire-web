"""Magazines, cartridges and their box. Millimetres.

Magazines are drawn where they sit in the gun: `along(s, d, z)` takes the way
down from the top, the way forward from the rear edge, and the side. A cartridge
lies along x with its base at 0 and its nose at 25."""
from math import cos, pi, sin

import numpy as np

from shapes import Model, bend, circle, ease, frame, move, stadium, unit

REAR, HEAD, BEND, RADIUS = -150.5, -7.0, 12.0, 194.0
CENTRE = (REAR + RADIUS, HEAD - BEND)
DEEP, HALF, SLIM = 31.5, 8.7, 0.6
LONG = {10: 74.0, 20: 127.0}
FIRST, PITCH, STAGGER = 1.5, 5.0, 3.47
SEAT = 2.4  # base of a cartridge ahead of the rear edge


def along(s, d, z=0.0):
    s, d, z = np.broadcast_arrays(*(np.asarray(a, float) for a in (s, d, z)))
    a = np.maximum(0, s - BEND) / RADIUS
    r = RADIUS - d
    return np.stack([np.where(s < BEND, REAR + d, CENTRE[0] - r * np.cos(a)), np.where(s < BEND, HEAD - s, CENTRE[1] - r * np.sin(a)), z + 0.0], -1)


def place(s, d=0.0, z=0.0):
    """A frame on the magazine's path: x forward, y back up the path."""
    a = max(0.0, s - BEND) / RADIUS
    return frame([cos(a), sin(a), 0], [-sin(a), cos(a), 0], [0, 0, 1], along(s, d, z))


RB, RF = 1.9, 5.2  # corner radii, rear and front
SIDE0, SIDE1 = RB, DEEP - RF
W = np.cumsum([0, HALF - RB, RB * pi / 2, SIDE1 - SIDE0, RF * pi / 2, HALF - RF])


def ring(w, slim, shrink=0.0):
    """Half of the section: way w round it to (d, z)."""
    w = np.abs(w)
    k = [(w >= W[i]) & ((w < W[i + 1]) | (i == 4)) for i in range(5)]
    q = [w - W[i] for i in range(5)]
    d, z = np.zeros_like(w), np.zeros_like(w)
    d[k[0]], z[k[0]] = 0, q[0][k[0]]
    a = q[1] / RB
    d[k[1]], z[k[1]] = (RB - RB * np.cos(a))[k[1]], (HALF - RB + RB * np.sin(a))[k[1]]
    d[k[2]], z[k[2]] = (SIDE0 + q[2])[k[2]], HALF
    a = q[3] / RF
    d[k[3]], z[k[3]] = (SIDE1 + RF * np.sin(a))[k[3]], (HALF - RF + RF * np.cos(a))[k[3]]
    d[k[4]], z[k[4]] = DEEP, (HALF - RF - q[4])[k[4]]
    z = z - slim * ease((d - 18.6) / 1.5) * np.clip(z / 4, 0, 1)
    if shrink:
        z = z - shrink * np.clip(z / 3, 0, 1)
        d = np.clip(d, shrink, DEEP - shrink)
    return d, z


def magazine(m, size):
    f, long = m.fine, LONG[size]
    side_top = lambda d: np.interp(d, [0, 1.2, 2.4, 19.4, 20.4, 22.4, 23.6, 28.0, 30.5, 31.5], [2.2, 1.8, 1.5, 1.5, 2.6, 2.6, 1.0, 1.2, 3.8, 4.6])
    ds = {0: [2.4, 8, 14, 18.6, 19.1, 19.6, 20.1, 21.4, 22.4, 23.6], 1: [2.4, 18.6, 20.1, 23.6], 2: [18.6, 20.1]}[f]
    ws = np.unique(np.r_[0, W[1], np.linspace(W[1], W[2], (4, 3, 2)[f]), W[2] + np.array(ds) - SIDE0, np.linspace(W[3], W[4], (6, 4, 3)[f]), W[5]])
    ws = np.unique(np.r_[-ws, ws])
    end = long - (22 if size == 20 else 13)

    def slim(s):
        return SLIM * (1 - ease((s - end) / 3.0)) + 0.15 * (1 - ease((s - 27) / 1.2))

    def body(shrink=0.0):
        def mapf(u, w):
            shp = np.broadcast(u, w).shape
            u, w = (np.broadcast_to(a, shp).ravel().astype(float) for a in (u, w))
            t = side_top(ring(w, 0.0)[0])
            s = np.where(u < 12, t + (12 - t) * u / 12, u)
            d, z = ring(w, slim(s), shrink)
            return along(s, d, z * np.sign(w)).reshape(*shp, 3)
        return mapf

    rows = [np.arange(20, long, 8.0), np.arange(20, long, 16.0), np.linspace(12, long, 4)][f]
    us = np.unique(np.r_[0, 12, rows, long] if f else np.r_[0, 6, 12, 20, 26.9, 27.6, 28.3, rows[rows > 31], end, end + 1.0, end + 2.0, end + 3.0, long])
    with m.using(node="mag", mat="mag"):
        m.sheet("body", body(), us, ws, uv=lambda u, w: (w, -u))
        # the lips: the sides rolled over the topmost round
        top = HEAD - FIRST
        a1 = np.radians(64)
        for sgn in (1, -1):
            for name, r, up in (("lip", 5.23, 1), ("lip inside", 4.4, -1)):
                if f == 2 and up < 0:
                    continue
                a = np.linspace(0, a1, (6, 4, 2)[f])
                dd = np.array([2.4, 3.4, 18.6, 19.4]) if f < 2 else np.array([2.4, 19.4])
                D, A = np.meshgrid(dd, a, indexing="ij")
                cut = np.interp(D, [2.4, 3.4, 18.6, 19.4], [0.8, 1, 1, 0.8])
                A = A * cut
                P = np.stack([REAR + D, top + r * np.sin(A), sgn * (STAGGER + r * np.cos(A))], -1)
                N = np.stack([0 * A, np.sin(A), sgn * np.cos(A)], -1) * up
                m.grid(name, P, N, D, 40 * sgn + r * A, weight=1 if up > 0 else 0.5)
            if f < 2:  # the cut edge of the lip
                P = np.array([[[REAR + d, top + r * sin(a1 * c), sgn * (STAGGER + r * cos(a1 * c))] for d, c in ((2.4, .8), (3.4, 1), (18.6, 1), (19.4, .8))] for r in (4.4, 5.23)])
                m.grid("lip edge", P, np.broadcast_to([0, cos(a1), -sgn * sin(a1)], P.shape), np.array([[2.4, 3.4, 18.6, 19.4]]), np.array([[0], [0.8]]), weight=0.5)
        if f < 2:
            deep = 34.0
            with m.using(weight=0.35, mat="inside"):
                inner = np.unique(np.r_[0, 12, BEND, deep])
                m.sheet("body inside", body(0.55), inner, ws, uv=lambda u, w: (w, -u), flip=-1)
            e = np.array([body(q)(np.zeros(len(ws)), ws) for q in (0.0, 0.55)])
            m.grid("body edge", e, np.broadcast_to([0, 1.0, 0], e.shape), ws[None], np.array([[0], [0.8]]), weight=0.5)
        # the strip down the back, a folded channel, and the block the catch holds
        s = np.r_[29.8, rows[rows > 31], long - 1.0]
        half, deep = 4.0, 3.1
        prof = [(0.4, half), (-deep + 0.7, half), (-deep, half - 0.7), (-deep, -half + 0.7), (-deep + 0.7, -half), (0.4, -half)]
        P, N, U, V = [], [], [], []
        n = [(0, 1), (0, 1), (-0.9, 0.45), (-0.9, -0.45), (0, -1), (0, -1)]
        n = [(0, 1), (-0.38, 0.92), (-0.92, 0.38), (-0.92, -0.38), (-0.38, -0.92), (0, -1)]
        for q in s:
            M = place(q)
            P.append([(M @ [d, 0, z, 1])[:3] for d, z in prof])
            N.append([M[:3, :3] @ [d, 0, z] for d, z in n])
        m.grid("spine", P, N, np.array([[0, 2.8, 3.8, 10.4, 11.4, 14.2]]), -s[:, None])
        if f < 2:
            M = place(s[0])
            m.add("spine end", [(M @ [d, 0, z, 1])[:3] for d, z in prof], np.broadcast_to(M[:3, 1], (6, 3)), [(z, d) for d, z in prof], [[0, 1, 2], [0, 2, 3], [0, 3, 4], [0, 4, 5]])
            tooth = [(x + REAR + 154, y, r) for x, y, r in ((-153.6, -11.5, 0.3), (-155.9, -12.2, 0.4), (-157.3, -14.6, 0.4), (-156.2, -16.4, 0.6), (-155.4, -18.6, 0.8), (-156.6, -20.6, 0.4), (-157.6, -22.0, 0.4), (-157.4, -24.4, 0.4), (-155.4, -24.8, 0.4), (-155.4, -36.9, 0.2), (-153.6, -36.9, 0.2))]
            m.plate("tooth", tooth, -2.5, 2.5, 0.25)
        # floor plate: rails folded up over the foot of the body, two ribs, a square hole
        with m.at(place(long) @ frame([1, 0, 0], [0, 0, 1], [0, -1, 0])):  # local x forward, z down
            out = [(-0.4, -8.6, 1.6), (30.6, -8.6, 4.8), (30.6, 8.6, 4.8), (-0.4, 8.6, 1.6)]
            hole = [dict(path=[(12.4, -2.2, 0.4), (16.8, -2.2, 0.4), (16.8, 2.2, 0.4), (12.4, 2.2, 0.4)], depth=1.1, side=1, bevel=0.2)] if f == 0 else []
            m.plate("floor", out, -0.6, 0.9, (0, 0.4), hole, faces=(0, 1))
            for sgn in (1, -1):
                m.box("rail", (2.0, min(sgn * 8.2, sgn * 9.75), -2.3), (25.5, max(sgn * 8.2, sgn * 9.75), 0.75), 0.45)
                if f < 2:
                    m.plate("floor rib", [tuple(q) for q in stadium(3.4, 26.5, sgn * 5.0, 1.15, (7, 4)[f])], 0.7, 1.55, (0, 0.5), faces=(0, 1))
    with m.using(node="follower", mat="mag", weight=0.7):  # its rest: under the lips
        zz = np.linspace(-7.6, 7.6, (13, 7, 3)[f])
        h = -2.4 * np.sin(np.clip(zz / 5.2, -1, 1) * pi / 2)
        dh = np.gradient(h, zz)
        P = np.array([[[REAR + d, h[i] - drop, z] for i, z in enumerate(zz)] for d, drop in ((1.8, 0.6), (2.6, 0), (24.5, 0), (28.5, 2.6))])
        n = unit(np.stack([0 * zz, 0 * zz + 1, -dh], -1))
        N = np.array([unit(n + [-0.9, 0, 0]), n, unit(n + [0.2, 0, 0]), unit(n + [0.9, 0, 0])])
        m.grid("follower", P, N, zz[None], np.array([[0], [1], [23], [28]]))
        if f < 2:
            for z, u in ((-7.6, -1), (7.6, 1)):
                y = h[0] if z < 0 else h[-1]
                P = [[[REAR + 2, y - 0.1, z], [REAR + 28, y - 1.5, z]], [[REAR + 2, y - 9, z], [REAR + 28, y - 9, z]]]
                m.grid("follower side", P, np.broadcast_to([0, 0, u], (2, 2, 3)), [[2, 28]], [[0], [9]])


def cartridge(m, spent=False):
    f = m.fine
    n = (28, 14, 7)[f]
    node = "case" if spent else "round"
    body = [(17.25 if spent else 17.05, 4.26 if spent else 4.21), (16.4, 4.27), (2.75, 4.28), (2.4, 3.96), (1.35, 3.95), (1.15, 4.1), (1.1, 4.5), (0.95, 4.55), (0.2, 4.55), (0.0, 4.38), (0.0, 2.42), (0.16, 2.28), (0.2, 2.22)]
    if f == 1:
        body = [body[0], body[2], body[3], body[4], (1.1, 4.5), (0.1, 4.55), (0.0, 4.4), (0.0, 2.3)]
    elif f == 2:
        body = [body[0], (1.0, 4.4), (0, 4.4), (0, 2.2)]
    with m.using(node=node):
        with m.using(mat="brass"):
            m.lathe("case", body, n)
            if spent:
                m.lathe("mouth", [(17.0, 3.72), (17.2, 3.86), (17.25, 4.26)] if f == 0 else [(17.25, 3.75), (17.25, 4.26)], n)
        if spent:
            with m.using(mat="soot", weight=0.5):
                m.lathe("inside", [(3.4, 0.05), (3.4, 3.4), (4.4, 3.72), (17.0, 3.72)], n)
        with m.using(mat="primer"):
            dent = [(0.62, 0.05), (0.55, 0.45), (0.2, 0.95), (0.13, 1.2)] if spent else [(0.14, 0.05), (0.13, 1.2)]
            dent = [(x, r) for x, r in dent[::-1]]
            m.lathe("primer", [(0.3, 2.22), (0.16, 2.12), (0.13, 1.9)] + dent if f == 0 else [(0.1, 2.3), (0.1, 0.05)], n)
        if not spent:
            with m.using(mat="copper"):
                a = np.linspace(0, 1, (11, 6, 3)[f])
                nose = [(18.4 + 6.6 * cos(q * pi / 2), max(0.03, 3.93 * sin(q * pi / 2))) for q in a]
                m.lathe("bullet", nose + [(17.0, 3.93)], n)


BOX = (98.0, 49.0, 29.5)


def cartons(m):
    """Fifty to a box, bases up, in a tray that slides out of a sleeve."""
    L, B, H = BOX
    t, f = 0.7, m.fine
    with m.using(node="sleeve", mat="card"):
        for q, (a, b) in enumerate((((-B / 2, B / 2), (0, 0)), ((-B / 2, B / 2), (H, H)), ((-B / 2, -B / 2), (0, H)), ((B / 2, B / 2), (0, H)))):
            n = [[0, -1, 0], [0, 1, 0], [0, 0, -1], [0, 0, 1]][q]
            e = 0.9
            z0, z1 = a
            y0, y1 = b
            if q < 2:
                z0, z1 = z0 + e, z1 - e
                P = [[[-L / 2, y0, z0], [-L / 2, y0, z1]], [[L / 2, y0, z0], [L / 2, y0, z1]]]
                uv = (np.array([[z0, z1]]) * n[1], np.array([[-L / 2], [L / 2]]))
            else:
                y0, y1 = y0 + e, y1 - e
                P = [[[-L / 2, y0, z0], [L / 2, y0, z0]], [[-L / 2, y1, z0], [L / 2, y1, z0]]]
                uv = (np.array([[-L / 2, L / 2]]) * n[2], np.array([[y0], [y1]]))
            name = ("sleeve below", "sleeve top", "sleeve left", "sleeve right")[q]
            m.grid(name, P, np.broadcast_to(n, (2, 2, 3)), *uv)
            m.grid(name + " inside", np.array(P) - np.array(n) * t, -np.broadcast_to(n, (2, 2, 3)).astype(float), *uv, weight=0.25)
        for sy, y in ((-1, 0), (1, H)):  # folds
            for sz in (-1, 1):
                k = (4, 2, 1)[f]
                a = np.linspace(0, pi / 2, k + 1)
                c = np.array([0, y - sy * e, sz * (B / 2 - e)])
                d = np.stack([0 * a, sy * np.sin(a), sz * np.cos(a)], -1)
                P = np.array([c + d * e + [x, 0, 0] for x in (-L / 2, L / 2)])
                m.grid("sleeve fold", P, np.array([d, d]), a[None] * e, np.array([[-L / 2], [L / 2]]))
        if f < 2:
            for x in (-1, 1):  # raw edges
                o = [(-B / 2, 0), (B / 2, 0), (B / 2, H), (-B / 2, H)]
                i = [(a - np.sign(a) * t, min(max(b, t), H - t)) for a, b in o]
                P = np.array([[[x * L / 2, q[1], q[0]] for q in r + r[:1]] for r in (o, i)])
                m.grid("sleeve rim", P, np.broadcast_to([x, 0, 0], P.shape), np.array([[0, 49, 78, 127, 156]]), np.array([[0], [t]]), weight=0.6)
    L, B, H2 = L - 1.4, B - 2.0, 21.0
    with m.using(node="tray", mat="card"):
        with m.at(move(0, t + 0.25, 0)):
            m.add("tray below", [[-L / 2, 0, -B / 2], [L / 2, 0, -B / 2], [L / 2, 0, B / 2], [-L / 2, 0, B / 2]], [[0, -1, 0]] * 4, [[-L / 2, -B / 2], [L / 2, -B / 2], [L / 2, B / 2], [-L / 2, B / 2]], [[0, 1, 2], [0, 2, 3]], 0.4)
            for ax, s in ((0, 1), (0, -1), (2, 1), (2, -1)):
                n = np.zeros(3)
                n[ax] = s
                far, wide = (L / 2, B / 2) if ax == 0 else (B / 2, L / 2)
                q = lambda w, y, k: ([s * (far - k), y, w] if ax == 0 else [w, y, s * (far - k)])
                m.grid("tray side", [[q(-wide, 0, 0), q(wide, 0, 0)], [q(-wide, H2, 0), q(wide, H2, 0)]], np.broadcast_to(n, (2, 2, 3)), np.array([[-wide, wide]]) * s * (1 if ax else -1), [[0], [H2]], weight=0.6)
                m.grid("tray inside", [[q(-wide, 9, t), q(wide, 9, t)], [q(-wide, H2, t), q(wide, H2, t)]], np.broadcast_to(-n, (2, 2, 3)), [[-wide, wide]], [[0], [12]], weight=0.4)
                m.grid("tray rim", [[q(-wide, H2, 0), q(wide, H2, 0)], [q(-wide, H2, t), q(wide, H2, t)]], np.broadcast_to([0, 1.0, 0], (2, 2, 3)), [[-wide, wide]], [[0], [t]], weight=0.6)
            m.add("tray comb", [[-L / 2, 17.6, -B / 2], [L / 2, 17.6, -B / 2], [L / 2, 17.6, B / 2], [-L / 2, 17.6, B / 2]], [[0, 1, 0]] * 4, [[-L / 2, B / 2], [L / 2, B / 2], [L / 2, -B / 2], [-L / 2, -B / 2]], [[0, 1, 2], [0, 2, 3]], 0.7)


def spots():
    """Where the bases of the fifty stand in the tray, all pointing down."""
    L, B, _ = BOX
    return [((i - 4.5) * 9.5, 26.3, (j - 2) * 9.2) for i in range(10) for j in range(5)]


def build(fine=0, what="mag20"):
    m = Model(fine)
    if what.startswith("mag"):
        magazine(m, int(what[3:]))
    elif what == "box":
        cartons(m)
    else:
        cartridge(m, what == "case")
    return m


if __name__ == "__main__":
    for w in ("mag20", "mag10", "round", "case", "box"):
        print(w, [(sum(len(p.T) for p in m.patches), sum(len(p.P) for p in m.patches)) for m in (build(q, w) for q in range(3))])
