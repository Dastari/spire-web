"""Modelling kit for hard things. Millimetres.

A model is a list of patches. A patch is a piece of surface with its own flat
picture: points, true normals, a place in the picture (also millimetres) and
triangles. Every edge that can catch a light is built with a bevel, and the
normals come from the shape, never from averaging triangles.
"""
from dataclasses import dataclass, field
from math import atan2, ceil, cos, hypot, pi, sin, sqrt

import numpy as np

X, Y, Z = np.eye(3)


def unit(a):
    a = np.asarray(a, float)
    return a / np.maximum(1e-12, np.linalg.norm(a, axis=-1, keepdims=True))


@dataclass
class Patch:
    name: str
    node: str
    mat: str
    P: np.ndarray
    N: np.ndarray
    UV: np.ndarray
    T: np.ndarray
    weight: float = 1.0  # share of picture detail
    tag: str = ""


class Model:
    """Collects patches. `fine` is the level of detail: 0 close, 1 play, 2 far."""

    def __init__(self, fine=0):
        self.fine = fine
        self.patches = []
        self.node = "frame"
        self.mat = "blued"
        self.weight = 1.0
        self.tag = ""
        self.stack = [np.eye(4)]
        self.names = {}

    # ---- where things go
    def at(self, m):
        return _Place(self, m)

    def using(self, **kw):
        return _Using(self, kw)

    def seg(self, r, turn=2 * pi, least=1, most=99):
        """Steps for an arc of radius r so that the corner stays under a set error."""
        err = (0.035, 0.12, 0.45)[self.fine]
        step = 2 * np.arccos(max(0.0, 1 - err / max(r, err * 1.0001)))
        step = min(step, (0.8, 1.1, 1.6)[self.fine])
        return int(min(most, max(least, ceil(turn / step))))

    def add(self, name, P, N, UV, T, weight=None):
        P, N, UV, T = (np.asarray(a, t) for a, t in ((P, float), (N, float), (UV, float), (T, int)))
        if not len(T):
            return
        m = self.stack[-1]
        P = P @ m[:3, :3].T + m[:3, 3]
        N = unit(N @ np.linalg.inv(m[:3, :3]))
        g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
        area = np.linalg.norm(g, axis=1)
        T, g = T[area > 1e-7], g[area > 1e-7]
        back = (g * N[T].sum(1)).sum(1) < 0
        T[back] = T[back][:, ::-1]
        if np.linalg.det(m[:3, :3]) < 0:  # a mirrored part keeps its writing readable
            UV = UV * [-1, 1]
        used, T = np.unique(T, return_inverse=True)
        T = T.reshape(-1, 3)
        i = self.names[name] = self.names.get(name, -1) + 1
        self.patches.append(Patch(f"{self.node}/{name}{i or ''}", self.node, self.mat, P[used], N[used], UV[used], T,
                                  self.weight if weight is None else weight * self.weight, self.tag))

    # ---- surfaces
    def grid(self, name, P, N, U, V, keep=None, weight=None):
        """Rows and columns of points."""
        P, N = np.asarray(P, float), np.asarray(N, float)
        h, w, _ = P.shape
        uv = np.stack(np.broadcast_arrays(U, V), -1).astype(float).reshape(-1, 2)
        k = np.arange((h - 1) * w).reshape(h - 1, w)[:, :-1].ravel()
        q = np.stack([k, k + 1, k + w + 1, k + w], 1)
        if keep is not None:
            q = q[np.asarray(keep).ravel()]
        # split along the shorter diagonal
        p = P.reshape(-1, 3)
        a = np.linalg.norm(p[q[:, 0]] - p[q[:, 2]], axis=1) <= np.linalg.norm(p[q[:, 1]] - p[q[:, 3]], axis=1)
        T = np.concatenate([np.where(a[:, None], q[:, [0, 1, 2]], q[:, [0, 1, 3]]), np.where(a[:, None], q[:, [0, 2, 3]], q[:, [1, 2, 3]])])
        self.add(name, p, N.reshape(-1, 3), uv, T, weight)

    def lathe(self, name, profile, n=None, turn=(0, 2 * pi), weight=None):
        """Turn a profile of (along x, radius[, fillet]) round the x axis. The
        outside of the profile is on its left hand when x falls."""
        p, nn, s = path(self, profile, closed=False)
        for e, w in ((0, 1), (-1, -2)):  # a tip on the axis looks along it
            if p[e, 1] < 0.1:
                nn[e] = [np.sign(nn[e, 0] or nn[w, 0]), 0]
        R = max(0.2, p[:, 1].max())
        n = n or max(3 if self.fine == 2 else 6, self.seg(R, turn[1] - turn[0]))
        a = np.linspace(*turn, n + 1)
        ca, sa = np.cos(a), np.sin(a)
        # Parts that look along the axis get a flat round picture, the rest a strip.
        flat = np.abs(nn[:, 0]) > 0.75
        at = 0
        while at < len(p) - 1:
            end = at + 1
            kind = flat[at] and flat[at + 1]
            while end < len(p) - 1 and (flat[end] and flat[end + 1]) == kind:
                end += 1
            q, m, d = p[at:end + 1], nn[at:end + 1], s[at:end + 1]
            P = np.stack([np.repeat(q[:, :1], n + 1, 1), q[:, 1:] * ca, q[:, 1:] * sa], -1)
            N = np.stack([np.repeat(m[:, :1], n + 1, 1), m[:, 1:] * ca, m[:, 1:] * sa], -1)
            if kind:
                r = q[:, 1:2] + 0
                U, V = r * ca, r * sa
            else:
                U, V = a[None, :] * max(q[:, 1].max(), 0.3), d[:, None]
            self.grid(name, P, N, U, V, weight=weight)
            at = end

    def tube(self, name, line, r, n=None, ends=(0, 0), weight=None):
        """A bent wire: points with bend radii, thickness r (or one per point)."""
        p = bend(self, line)
        t = unit(np.gradient(p, axis=0))
        n = n or max((8, 5, 3)[self.fine], self.seg(np.max(r)))
        a = np.linspace(0, 2 * pi, n + 1)
        u = unit(np.cross(t[0], Z if abs(t[0][2]) < 0.9 else Y))
        P, N, L = [], [], [0]
        rr = np.broadcast_to(r, (len(p),))
        for i in range(len(p)):
            u = unit(u - t[i] * (u @ t[i]))
            v = np.cross(t[i], u)
            d = np.cos(a)[:, None] * u + np.sin(a)[:, None] * v
            P.append(p[i] + rr[i] * d)
            N.append(d)
            if i:
                L.append(L[-1] + np.linalg.norm(p[i] - p[i - 1]))
        L, cut = np.array(L), [0]  # long wires take several strips of the picture
        for i in range(1, len(L)):
            if L[i] - L[cut[-1]] > 170 or i == len(L) - 1:
                cut.append(i)
        for i, j in zip(cut, cut[1:]):
            self.grid(name, P[i:j + 1], N[i:j + 1], a[None, :] * np.max(r), L[i:j + 1, None], weight=weight)
        for e, k in ((0, ends[0]), (-1, ends[1])):
            if k:
                w = -t[0] if e == 0 else t[-1]
                self.disc(name + " end", P[e][:-1], w)

    def disc(self, name, ring, normal):
        ring = np.asarray(ring, float)
        c = ring.mean(0)
        u = unit(ring[0] - c)
        v = np.cross(normal, u)
        P = np.vstack([c, ring])
        k = np.arange(len(ring))
        T = np.stack([0 * k, k + 1, (k + 1) % len(ring) + 1], 1)
        self.add(name, P, np.broadcast_to(normal, P.shape), np.stack([(P - c) @ u, (P - c) @ v], 1), T)

    def flat(self, name, outline, holes=(), z=0.0, up=1, weight=None):
        """A flat face in the xy plane."""
        P, T = fill(outline, holes)
        self.add(name, np.c_[P, np.full(len(P), z)], np.broadcast_to([0, 0, up], (len(P), 3)), P * [up, 1], T, weight)

    def plate(self, name, outline, z0, z1, bevel=0.4, holes=(), walls=True, faces=(1, 1), soft=1, skip=None, weight=None):
        """An outline of (x, y[, fillet]) with thickness. Holes are dicts: `path`,
        `depth` (none goes through), `side` 1 or 0 for the face it opens on,
        `bevel`, `floor` (False leaves the bottom open), `inner` a wall slope."""
        b = np.broadcast_to(bevel, (2,)).astype(float)
        if self.fine == 2:
            b = b * 0
        least = b.max() * 1.02
        o = np.array([q[:2] for q in outline], float)
        o = unit(np.roll(o, -1, 0) - o)
        sharp = (o * np.roll(o, 1, 0)).sum(1) < 0.94  # gentle corners of a curve stay one point
        outline = [tuple(q[:2]) + (max(q[2] if len(q) > 2 else 0, least if k else 0),) for q, k in zip(outline, sharp)]
        p, n, s = path(self, outline)
        steps = 1 if self.fine else soft
        for side, z, zi, up in ((0, z0, b[0], -1), (1, z1, b[1], 1)):
            if not faces[side]:
                continue
            cuts = []
            for h in holes:
                d = h.get("depth")
                if d is not None and h.get("side", 1) != side:
                    continue
                hb = 0 if self.fine == 2 else h.get("bevel", 0.3)
                q, m, t = path(self, h["path"])
                m = -m if area(q) > 0 else m  # out of the metal, into the hole
                cuts.append(q - m * hb)
                far = z - up * d if d is not None else z - up * abs(z1 - z0) * (0.5 if h.get("floor", True) is not False or True else 1)
                self._rim(name + " hole", q, m, t, hb, z, up, steps, inward=True)
                slope = h.get("slope", 0)
                self._wall(name + " bore", q, m, t, z - up * hb, far, slope, h.get("weight", 0.6))
                if d is not None and h.get("floor", True):
                    bottom = q + m * slope
                    self.flat(name + " floor", bottom, z=far, up=up, weight=h.get("weight", 0.8))
            inner = p - n * zi
            P, T = fill(inner, cuts)
            uv = P * [up, 1]
            self.add(name + " face", np.c_[P, np.full(len(P), z)], np.broadcast_to([0, 0, up], (len(P), 3)), uv, T, weight)
            if zi:
                self._rim(name + " edge", p, n, s, zi, z, up, steps)
        if walls:
            q, m, t = np.vstack([p, p[:1]]), np.vstack([n, n[:1]]), np.r_[s, s[-1] + np.linalg.norm(p[0] - p[-1])]
            for a, e in runs(q, m, skip):
                P = np.stack([np.c_[q[a:e], np.full(e - a, z0 + b[0])], np.c_[q[a:e], np.full(e - a, z1 - b[1])]])
                N = np.stack([np.c_[m[a:e], np.zeros(e - a)]] * 2)
                self.grid(name + " wall", P, N, t[None, a:e], np.array([[z0 + b[0]], [z1 - b[1]]]), weight=weight)

    def _rim(self, name, p, n, s, b, z, up, steps=1, inward=False):
        """The bevel between a face at z and the wall below it."""
        if b <= 0:
            return
        q, m, t = np.vstack([p, p[:1]]), np.vstack([n, n[:1]]), np.r_[s, s[-1] + np.linalg.norm(p[0] - p[-1])]
        rows = []
        for k in range(steps + 1):
            a = k / steps * pi / 2
            if steps == 1:
                off, down = (-b * (1 - k), -b * k)
            else:
                off, down = -b * (1 - sin(a)), -b * (1 - cos(a))
            # a hole's wall normal points into the hole, so the face lies against it too
            N = np.c_[m * sin(a), np.full(len(q), up * cos(a))]
            P = np.c_[q + m * off, np.full(len(q), z + up * down)]
            rows.append((P, N))
        for a, e in runs(q, m, None):
            self.grid(name, [r[0][a:e] for r in rows], [r[1][a:e] for r in rows], t[None, a:e], np.linspace(0, b * 1.4, steps + 1)[:, None])

    def _wall(self, name, p, n, s, za, zb, slope=0, weight=None):
        q, m, t = np.vstack([p, p[:1]]), np.vstack([n, n[:1]]), np.r_[s, s[-1] + np.linalg.norm(p[0] - p[-1])]
        lean = np.r_[abs(zb - za), slope * np.sign(za - zb)]
        for a, e in runs(q, m, None):
            P = [np.c_[q[a:e], np.full(e - a, za)], np.c_[q[a:e] + m[a:e] * slope, np.full(e - a, zb)]]
            N = [np.c_[m[a:e] * lean[0], np.full(e - a, lean[1])]] * 2
            self.grid(name, P, unit(np.array(N)), t[None, a:e], np.array([[0], [abs(zb - za)]]), weight=weight)

    def box(self, name, lo, hi, bevel=0.4, r=None, **kw):
        """A block with every edge bevelled."""
        (x0, y0, z0), (x1, y1, z1) = lo, hi
        r = max(bevel, 0.05) if r is None else r
        self.plate(name, [(x0, y0, r), (x1, y0, r), (x1, y1, r), (x0, y1, r)], z0, z1, bevel, **kw)

    def sheet(self, name, mapf, us, vs, areas=(), depth=0, uv=None, weight=None, keep=None, flip=1):
        """Bent sheet metal. `mapf(u, v)` gives points for flat places u, v. The
        net has lines at `us` and `vs`. In each area (rect, ways, holes) it follows
        `ways`, lists of points, instead. Holes are cut out and get an edge `depth`."""
        us, vs = np.unique(np.round(us, 4)), np.unique(np.round(vs, 4))
        U, V = np.meshgrid(us, vs, indexing="ij")
        if not areas:
            P, N = lift(mapf, U.ravel(), V.ravel())
            N = N * flip
            u, v = (U, V) if uv is None else uv(U, V)
            return self.grid(name, P.reshape(*U.shape, 3), N.reshape(*U.shape, 3), u, v, weight=weight, keep=keep)
        out, lines, cut = np.ones(U.shape, bool), [], []
        for (u0, v0, u1, v1), ways, holes in areas:
            out &= (U <= u0) | (U >= u1) | (V <= v0) | (V >= v1)
            lines += [np.asarray(w)[:, :2] for w in ways] + [np.vstack([h, h[:1]]) for h in holes]
            cut += [np.asarray(h) for h in holes]
        pts, T = net(np.c_[U[out], V[out]], lines, 0.45 if self.fine == 0 else 0.9)
        c = pts[T].mean(1)
        ok = np.ones(len(T), bool)
        for h in cut:
            ok &= ~inside(c, h)
        P, N = lift(mapf, pts[:, 0], pts[:, 1])
        uvs = pts if uv is None else np.stack(uv(pts[:, 0], pts[:, 1]), 1)
        self.add(name, P, N, uvs, T[ok], weight)
        for h in cut:
            if depth:
                h = h if area(h) > 0 else h[::-1]
                q = np.vstack([h, h[:1]])
                P, N = lift(mapf, q[:, 0], q[:, 1])
                t = unit(np.gradient(np.vstack([P[-2:-1], P, P[1:2]]), axis=0)[1:-1])
                m = np.cross(t, N)
                mid = P[:-1].mean(0)
                m *= np.sign(((mid - P) * m).sum(1).mean())
                s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
                self.grid(name + " lip", [P, P - N * depth], [m, m], s[None], np.array([[0], [depth]]), weight=weight)


class _Place:
    def __init__(self, model, m):
        self.model, self.m = model, m

    def __enter__(self):
        self.model.stack.append(self.model.stack[-1] @ self.m)

    def __exit__(self, *a):
        self.model.stack.pop()


class _Using:
    def __init__(self, model, kw):
        self.model, self.kw = model, kw

    def __enter__(self):
        self.old = {k: getattr(self.model, k) for k in self.kw}
        for k, v in self.kw.items():
            setattr(self.model, k, v)

    def __exit__(self, *a):
        for k, v in self.old.items():
            setattr(self.model, k, v)


# ---- places
def move(x=0, y=0, z=0):
    m = np.eye(4)
    m[:3, 3] = x, y, z
    return m


def turn(axis, degrees):
    a, (x, y, z) = np.radians(degrees), unit(axis)
    c, s, k = cos(a), sin(a), 1 - cos(a)
    m = np.eye(4)
    m[:3, :3] = [[c + x * x * k, x * y * k - z * s, x * z * k + y * s], [y * x * k + z * s, c + y * y * k, y * z * k - x * s], [z * x * k - y * s, z * y * k + x * s, c + z * z * k]]
    return m


def frame(x, y, z, o=(0, 0, 0)):
    """Columns: where the local axes point."""
    m = np.eye(4)
    m[:3, 0], m[:3, 1], m[:3, 2], m[:3, 3] = x, y, z, o
    return m


def side(z=0, right=True):
    """For lathes: local x along +z on the right hand, along -z on the left."""
    return lambda x, y: frame([0, 0, 1], [0, 1, 0], [-1, 0, 0], (x, y, z)) if right else frame([0, 0, -1], [0, 1, 0], [1, 0, 0], (x, y, z))


# ---- flat curves
def area(p):
    x, y = np.asarray(p)[:, :2].T
    return 0.5 * float(np.sum(x * np.roll(y, -1) - np.roll(x, -1) * y))


def path(model, pts, closed=True):
    """Corner points (x, y[, fillet]) to points, outward normals and length. A
    corner without a fillet is kept sharp: its point is there twice."""
    pts = [tuple(map(float, q)) + (0.0,) * (3 - len(q)) for q in pts]
    pts = [q for i, q in enumerate(pts) if hypot(q[0] - pts[i - 1][0], q[1] - pts[i - 1][1]) > 1e-9 or (i == 0 and not closed)]
    if closed and sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1])) < 0:
        pts = pts[::-1]
    P, N = [], []
    n = len(pts)
    for i, (x, y, r) in enumerate(pts):
        a = pts[i - 1] if closed or i else None
        b = pts[(i + 1) % n] if closed or i < n - 1 else None
        c = np.array([x, y])
        if a is None or b is None:
            d = unit(np.subtract(b[:2], c) if a is None else np.subtract(c, a[:2]))
            P.append(c)
            N.append([d[1], -d[0]])
            continue
        d0, d1 = unit(np.subtract(c, a[:2])), unit(np.subtract(b[:2], c))
        n0, n1 = np.array([d0[1], -d0[0]]), np.array([d1[1], -d1[0]])
        bow = atan2(d0[0] * d1[1] - d0[1] * d1[0], d0 @ d1)
        if abs(bow) < 1e-3:
            P.append(c)
            N.append(unit(n0 + n1))
        elif r <= 0:
            if abs(bow) < 0.35:
                P.append(c)
                N.append(unit(n0 + n1))
            else:
                P += [c, c]
                N += [n0, n1]
        else:
            t = r * abs(np.tan(bow / 2))
            room = 0.499 * min(np.linalg.norm(np.subtract(c, a[:2])), np.linalg.norm(np.subtract(b[:2], c)))
            if t > room:
                r, t = r * room / t, room
            o = c - d0 * t - np.sign(bow) * n0 * r
            k = model.seg(r, abs(bow))
            for j in range(k + 1):
                w = bow * j / k
                m = np.array([n0[0] * cos(w) - n0[1] * sin(w), n0[0] * sin(w) + n0[1] * cos(w)])
                P.append(o + np.sign(bow) * m * r)
                N.append(m)
    P, N = np.array(P), np.array(N)
    s = np.r_[0, np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))]
    return P, N, s


def runs(q, m, skip):
    """Stretches of a closed path between sharp corners."""
    a = 0
    for i in range(1, len(q)):
        same = np.linalg.norm(q[i] - q[i - 1]) < 1e-9
        out = skip is not None and skip(0.5 * (q[i] + q[i - 1]), m[i])
        if same or out:
            if i - a > 1:
                yield a, i
            a = i
    if len(q) - a > 1:
        yield a, len(q)


def circle(x, y, r, n=24, turn_=0.0):
    a = np.linspace(0, 2 * pi, n, endpoint=False) + turn_
    return np.c_[x + r * np.cos(a), y + r * np.sin(a)]


def round_(x, y, r):
    """A circle for `path`: four corners of a square, filleted all the way."""
    return [(x - r, y - r, r * 0.9999), (x + r, y - r, r * 0.9999), (x + r, y + r, r * 0.9999), (x - r, y + r, r * 0.9999)]


def stadium(x0, x1, y, r, n=12):
    """A long hole along x, its ends at x0 and x1."""
    a = np.linspace(-pi / 2, pi / 2, n)
    return np.r_[np.c_[x1 - r + r * np.cos(a), y + r * np.sin(a)], np.c_[x0 + r - r * np.cos(a), y - r * np.sin(a)]]


def inside(p, poly):
    x, y = p[:, 0], p[:, 1]
    c = np.zeros(len(p), bool)
    poly = np.asarray(poly)
    for (x0, y0), (x1, y1) in zip(poly, np.roll(poly, -1, 0)):
        if y0 == y1:
            continue
        c ^= ((y0 > y) != (y1 > y)) & (x < (x1 - x0) * (y - y0) / (y1 - y0) + x0)
    return c


def fill(outline, holes=()):
    """Triangles for a flat shape with holes, by clipping ears."""
    ring = [np.asarray(outline, float)]
    ring[0] = ring[0] if area(ring[0]) > 0 else ring[0][::-1]
    for h in holes:
        h = np.asarray(h, float)
        ring.append(h[::-1] if area(h) > 0 else h)
    pts = np.vstack(ring)
    at = np.cumsum([0] + [len(r) for r in ring])
    loop = list(range(len(ring[0])))
    # Bridge each hole to the outline, the rightmost first.
    for k in sorted(range(1, len(ring)), key=lambda k: -ring[k][:, 0].max()):
        h = list(range(at[k], at[k + 1]))
        i = max(h, key=lambda j: pts[j][0])
        p = pts[i]
        best = None
        order = sorted(range(len(loop)), key=lambda j: np.sum((pts[loop[j]] - p) ** 2))
        edges = [(loop[j], loop[(j + 1) % len(loop)]) for j in range(len(loop))]
        rest = [(at[m] + j, at[m] + (j + 1) % len(ring[m])) for m in range(1, len(ring)) for j in range(len(ring[m]))]
        for j in order:
            q = pts[loop[j]]
            if not any(cross_(p, q, pts[a], pts[b]) for a, b in edges + rest):
                a, b, c = pts[loop[j - 1]], q, pts[loop[(j + 1) % len(loop)]]
                if wedge(a, b, c, p):
                    best = j
                    break
        best = order[0] if best is None else best
        s = h.index(i)
        loop = loop[:best + 1] + h[s:] + h[:s + 1] + loop[best:]
    T = []
    guard = 0
    n = len(loop)
    xy = pts
    i = 0
    while len(loop) > 3 and guard < 2 * len(loop) + 5:
        m = len(loop)
        a, b, c = loop[(i - 1) % m], loop[i % m], loop[(i + 1) % m]
        A, B, C = xy[a], xy[b], xy[c]
        det = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0])
        ok = det > 1e-10
        if ok:
            o = np.array([j for j in loop if j not in (a, b, c)])
            q = xy[o]
            same = (np.abs(q - A).max(1) < 1e-9) | (np.abs(q - B).max(1) < 1e-9) | (np.abs(q - C).max(1) < 1e-9)
            q = q[~same]
            e = lambda u, v: (v[0] - u[0]) * (q[:, 1] - u[1]) - (v[1] - u[1]) * (q[:, 0] - u[0])
            ok = not np.any((e(A, B) >= -1e-10) & (e(B, C) >= -1e-10) & (e(C, A) >= -1e-10))
        elif abs(det) <= 1e-10:
            loop.pop(i % m)  # nothing there to cut
            guard = 0
            continue
        if ok:
            T.append((a, b, c))
            loop.pop(i % m)
            guard = 0
            i += 1  # move on, so that the pieces do not all fan out from one corner
        else:
            guard += 1
            i += 1
        i %= max(1, len(loop))
    if len(loop) == 3:
        T.append(tuple(loop))
    elif len(loop) > 3:
        raise ValueError(f"could not fill a shape, {len(loop)} corners left")
    return pts, np.array(T)


def cross_(p, q, a, b):
    d = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    if min(np.abs(p - a).max(), np.abs(p - b).max(), np.abs(q - a).max(), np.abs(q - b).max()) < 1e-9:
        return False
    return d(p, q, a) * d(p, q, b) < 0 and d(a, b, p) * d(a, b, q) < 0


def wedge(a, b, c, p):
    d = lambda u, v, w: (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0])
    if d(a, b, c) >= 0:
        return d(a, b, p) >= 0 and d(b, c, p) >= 0
    return not (d(a, b, p) < 0 and d(b, c, p) < 0)


def bend(model, line):
    """Points (x, y, z[, bend radius]) to a smooth line."""
    line = [np.asarray(q, float) for q in line]
    out = [line[0][:3]]
    for a, b, c in zip(line, line[1:], line[2:]):
        r = b[3] if len(b) > 3 else 0
        a, c, o = a[:3], c[:3], b[:3]
        d0, d1 = unit(o - a), unit(c - o)
        w = np.arccos(np.clip(d0 @ d1, -1, 1))
        if r <= 0 or w < 1e-3:
            out.append(o)
            continue
        t = r * np.tan(w / 2)
        n = unit(d1 - d0 * (d0 @ d1))
        m = o - d0 * t + n * r
        k = max(2, model.seg(r + 2, w))
        out += [m - n * r * cos(w * j / k) + d0 * r * sin(w * j / k) for j in range(k + 1)]
    out.append(line[-1][:3])
    keep = [0] + [i for i in range(1, len(out)) if np.linalg.norm(out[i] - out[i - 1]) > 1e-6]
    return np.array(out)[keep]


def net(free, lines, near):
    """Triangles over loose points and lines. A line that the net does not
    follow gets a point in its middle, again and again, until it does."""
    from scipy.spatial import Delaunay, cKDTree
    pts, segs = [], []
    index = {}

    def number(q):
        k = (round(float(q[0]), 3), round(float(q[1]), 3))
        if k not in index:
            index[k] = len(pts)
            pts.append(k)
        return index[k]

    for w in lines:
        k = [number(q) for q in w]
        segs += [(a, b) for a, b in zip(k, k[1:]) if a != b]
    a, b = (np.array([pts[s[i]] for s in segs]) for i in (0, 1))
    lo, hi = free.min(0), free.max(0)
    for q in free:
        t = np.clip(((q - a) * (b - a)).sum(1) / ((b - a) ** 2).sum(1), 0, 1)
        border = np.any(np.abs(q - lo) < 1e-6) or np.any(np.abs(q - hi) < 1e-6)
        if border or np.min(np.linalg.norm(a + (b - a) * t[:, None] - q, axis=1)) > near:
            number(q)
    while True:
        T = Delaunay(np.array(pts), qhull_options="Qbb Qc Qz Q12").simplices
        have = {(min(i, j), max(i, j)) for t in T for i, j in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
        more, again = [], False
        for i, j in segs:
            if (min(i, j), max(i, j)) in have or np.hypot(*np.subtract(pts[i], pts[j])) < 0.05:
                more.append((i, j))
            else:
                k = number((np.array(pts[i]) + pts[j]) / 2)
                more += [(i, k), (k, j)]
                again = True
        segs = more
        if not again:
            return np.array(pts), T


def lift(mapf, u, v, h=0.02):
    """Points and normals of a mapped surface."""
    P = mapf(u, v)
    du = mapf(u + h, v) - mapf(u - h, v)
    dv = mapf(u, v + h) - mapf(u, v - h)
    return P, unit(np.cross(du, dv))


def ease(t):
    t = np.clip(t, 0, 1)
    return t * t * (3 - 2 * t)


def bump(d, half, soft):
    """1 within `half`, falling off smoothly over `soft`."""
    return ease((half + soft - np.abs(d)) / soft)
