"""Walk the whole city on foot before baking it. Every address must be
reachable from Market Walk without a gap, a locked level or a jump."""

from collections import deque
from math import atan2, floor, pi

import numpy as np

import mesh

STEP = 0.3


def inside(p, x, y):
    """Floor height of a path region under a point, or None."""
    if p[0] == 0:
        _, cx, cy, c, s, hx, hy, z0, z1 = p
        dx, dy = x - cx, y - cy
        u, v = c * dx + s * dy, -s * dx + c * dy
        if abs(u) > hx or abs(v) > hy:
            return None
        return z0 + (z1 - z0) * (v + hy) / (2 * hy)
    _, r0, r1, a0, span, _, _, z0, z1 = p
    dx, dy = x - mesh.CENTER[0], y - mesh.CENTER[1]
    r = (dx * dx + dy * dy) ** 0.5
    if not r0 <= r <= r1:
        return None
    a = (atan2(-dx, dy) - a0) % (2 * pi)
    if a > span:
        return None
    return z0 + (z1 - z0) * a / span


class Ground:
    CELL = 4

    def __init__(self):
        self.floors, self.walls = {}, {}
        for p in mesh.paths:
            if p[0] == 0:
                r = (p[5] ** 2 + p[6] ** 2) ** 0.5
                self.put(self.floors, p, p[1] - r, p[2] - r, p[1] + r, p[2] + r)
            else:
                self.put(self.floors, p, *(mesh.CENTER[i % 2] + (-1, -1, 1, 1)[i] * p[2] for i in range(4)))
        for w in mesh.blockers:
            r = (w[4] ** 2 + w[5] ** 2) ** 0.5 + 0.3
            self.put(self.walls, w, w[0] - r, w[1] - r, w[0] + r, w[1] + r)

    def put(self, table, item, x0, y0, x1, y1):
        for i in range(floor(x0 / self.CELL), floor(x1 / self.CELL) + 1):
            for j in range(floor(y0 / self.CELL), floor(y1 / self.CELL) + 1):
                table.setdefault((i, j), []).append(item)

    def stand(self, x, y, z, reach=0.5):
        key = floor(x / self.CELL), floor(y / self.CELL)
        best = None
        for p in self.floors.get(key, ()):
            h = inside(p, x, y)
            if h is not None and abs(h - z) <= reach and (best is None or h > best):
                best = h
        if best is None:
            return None
        for cx, cy, c, s, hx, hy, lo, hi in self.walls.get(key, ()):
            if hi < best + 0.2 or lo > best + 1.7:
                continue
            dx, dy = x - cx, y - cy
            if abs(c * dx + s * dy) < hx + 0.26 and abs(-s * dx + c * dy) < hy + 0.26:
                return None
        return best


def flood(ground, x, y, z):
    start = (round(x / STEP), round(y / STEP))
    h = ground.stand(start[0] * STEP, start[1] * STEP, z)
    assert h is not None, "the starting point is not on a floor"
    seen = {(*start, round(h / 1.2))}
    queue = deque([(*start, h)])
    reached = []
    while queue:
        i, j, h = queue.popleft()
        reached.append((i * STEP, j * STEP, h))
        for di, dj in ((1, 0), (-1, 0), (0, 1), (0, -1)):
            n = ground.stand((i + di) * STEP, (j + dj) * STEP, h, 0.42)
            if n is None:
                continue
            key = (i + di, j + dj, round(n / 1.2))
            if key not in seen:
                seen.add(key)
                queue.append((i + di, j + dj, n))
    return reached


def survey(x=-0.19, y=-1.65, z=0):
    ground = Ground()
    reached = flood(ground, x, y, z)
    grid = {}
    for p in reached:
        grid.setdefault((floor(p[0]), floor(p[1])), []).append(p)
    lost = []
    for name, quarter, px, py, pz in mesh.places:
        near = [
            p
            for i in (-1, 0, 1)
            for j in (-1, 0, 1)
            for p in grid.get((floor(px) + i, floor(py) + j), ())
        ]
        if not any(
            (p[0] - px) ** 2 + (p[1] - py) ** 2 < 1.1 and abs(p[2] - pz) < 0.7 for p in near
        ):
            lost.append((name, quarter, round(px, 1), round(py, 1), round(pz, 1)))
    area = len(reached) * STEP * STEP
    heights = sorted({round(p[2]) for p in reached})
    print(f"{area:.0f} m2 on foot, {len(mesh.places) - len(lost)} of {len(mesh.places)} addresses, floors at {heights}")
    # Every separate path must also be part of the network.
    orphans = []
    for p in mesh.paths:
        if p[0] == 0:
            px, py, pz = p[1], p[2], (p[7] + p[8]) / 2
        else:
            r, a = (p[1] + p[2]) / 2, p[3] + p[4] / 2
            from math import cos, sin

            px, py, pz = mesh.CENTER[0] - r * sin(a), mesh.CENTER[1] + r * cos(a), (p[7] + p[8]) / 2
        if ground.stand(px, py, pz) is None:
            continue
        near = [q for i in (-1, 0, 1) for j in (-1, 0, 1) for q in grid.get((floor(px) + i, floor(py) + j), ())]
        if not any((q[0] - px) ** 2 + (q[1] - py) ** 2 < 0.5 and abs(q[2] - pz) < 0.8 for q in near):
            orphans.append([round(v, 1) for v in (px, py, pz)])
    return lost, orphans, reached


def looker(through=()):
    """Look at the city: a function that casts rays, the way every face points,
    and what it is made of. Rays pass `through` some textures."""
    faces = np.zeros((len(mesh.faces), 20), np.float32)
    faces[:, :12] = np.array([f[:4] for f in mesh.faces], np.float32).reshape(-1, 12)
    quad = faces[:, :12].reshape(-1, 4, 3)
    normal = np.cross(quad[:, 1] - quad[:, 0], quad[:, 3] - quad[:, 0])
    normal /= np.linalg.norm(normal, axis=1)[:, None] + 1e-9
    names = {i: name for name, i in mesh.textures.items()}
    solid = np.array([names[f[5]] not in through for f in mesh.faces])
    faces, index = faces[solid], np.flatnonzero(solid)

    def cast(start, way):
        """The first face along each ray, and how much of the way it is off."""
        rays = np.concatenate(np.broadcast_arrays(start, way), 1).astype(np.float32)
        ids, far = np.full(len(rays), -1, np.int32), np.zeros(len(rays), np.float32)
        mesh.baker().cast(len(faces), mesh.ptr(faces), len(rays), mesh.ptr(rays), 1, mesh.ptr(ids), mesh.ptr(far))
        return np.where(ids < 0, -1, index[ids]), far

    return cast, normal, lambda i: names[mesh.faces[i][5]]


def hang(most=2.5, far_out=0.45):
    """Hang every cloth where it can move. What is behind a banner decides how far
    out its rod stands, and what juts out further below how long it is. Washing
    ends above whatever is under the line. What finds no room is left off. Each
    cloth then knows how far it can blow to either side, in metres."""
    cast, _, _ = looker(through=("foliage",))
    wires, cloths = np.array(mesh.wires, float), np.array(mesh.cloths, float)
    wire = wires[cloths[:, 0].astype(int)]
    a, b, sag, drop = wire[:, :3], wire[:, 3:6], wire[:, 6], cloths[:, 3].copy()
    along = (b - a) / np.linalg.norm(b - a, axis=1)[:, None]
    side = np.stack([-along[:, 1], along[:, 0], 0 * sag], -1)
    side /= np.linalg.norm(side, axis=1)[:, None]
    printed, n = cloths[:, 7] >= 0, len(cloths)

    def spot(u, down, k=slice(None)):
        """Points of a cloth in still air: across it from 0 to 1, and metres below its line."""
        t = cloths[k, 1, None] + (cloths[k, 2] - cloths[k, 1])[:, None] * u
        p = a[k, None] + (b - a)[k, None] * t[..., None]
        p[..., 2] -= 4 * sag[k, None] * t * (1 - t) + down
        return p

    def rays(start, way, shape):
        ids, far = cast(start.reshape(-1, 3), np.broadcast_to(way, start.shape).reshape(-1, 3))
        return np.where(ids < 0, np.inf, far).reshape(shape)

    u = np.linspace(0.02, 0.98, 9)
    v = np.linspace(0, 1, 25)
    grid = (n, len(u), len(v))
    U, V = [g.ravel() for g in np.meshgrid(u, v, indexing="ij")]
    # Banners: what stands out of the wall, seen from the street. `side` is the way to the wall.
    k = np.flatnonzero(printed)
    down = np.linspace(0, 1.02, 30)
    W, D = [g.ravel() for g in np.meshgrid(np.linspace(-0.05, 1.05, 13), down, indexing="ij")]
    start = spot(W, D * drop[k, None] - 0.04, k) - 0.9 * side[k, None]
    relief = 0.9 - 1.5 * rays(start, 1.5 * side[k, None], (len(k), 13, len(down))).min(1)
    keep = np.ones(n, bool)
    for i, rows in zip(k, relief):
        high = np.flatnonzero(rows > far_out)
        end = high[0] if len(high) else len(rows)
        if len(high):
            drop[i] = max(0, down[end] * drop[i] - 0.25)
        if drop[i] < 0.6 * cloths[i, 3]:
            keep[i] = False
            continue
        out = max(0, rows[:end].max() + 0.1)
        mesh.pull(mesh.rods[i], [round(float(x), 4) for x in -side[i] * out])
        a[i] -= side[i] * out
        b[i] -= side[i] * out
        mesh.wires[int(cloths[i, 0])][:6] = [float(x) for x in (*a[i], *b[i])]
    # Washing: down the cloth, and across it.
    k = np.flatnonzero(~printed)
    length = drop[k]
    first = spot(u, 0.05 + 0 * u, k)
    fall = np.stack([0 * length, 0 * length, -length], -1)
    under = (0.05 + rays(first, fall[:, None], (len(k), len(u))) * length[:, None]).min(1)
    rows = 0.05 + v * (length[:, None] - 0.05)
    left, right = spot(0 * v, rows, k), spot(0 * v + 1, rows, k)
    across = np.isfinite(rays(left, right - left, (len(k), len(v))))
    beside = np.where(across.any(1), np.take_along_axis(rows, across.argmax(1)[:, None], 1)[:, 0], np.inf)
    drop[k] = np.minimum(length, np.minimum(under, beside) - 0.06)
    keep[k] = drop[k] > 0.35
    # How far is it to either side?
    start = spot(U, 0.06 + (drop[:, None] - 0.06) * V)
    room = np.stack([rays(start, s * most * side[:, None], grid).min((1, 2)) for s in (1, -1)], -1)
    room = most * np.minimum(room, 1)
    keep &= room.min(1) > 0.04
    for c, d, r in zip(mesh.cloths, drop, room):
        c[3] = float(d)
        c[9:] = [float(x) for x in r]
    short = int((keep & (drop < cloths[:, 3] - 1e-6)).sum())
    print(f"{keep.sum()} cloths, {short} of them shorter than they were to be, {n - keep.sum()} left off")
    mesh.cloths[:] = [c for c, k in zip(mesh.cloths, keep) if k]


def climb():
    """Go up every stair in the body of a walker. Lists beams, rails and bay
    windows that stand across most of it, steps one can see through, and floors
    that begin before the stair below them has ended, which flicker."""
    cast, normal, what = looker()

    def at(p, along, side):
        """A point of a stair, in metres from its foot and in halves of its width."""
        ring, length = p[0], reach(p)
        t = along / length if p[8] > p[7] else 1 - along / length
        z = p[7] + (p[8] - p[7]) * np.clip(t, 0, 1)
        if ring:
            a, r = p[3] + p[4] * t, (p[1] + p[2]) / 2 + side * (p[2] - p[1]) / 2
            return np.stack([mesh.CENTER[0] - r * np.sin(a), mesh.CENTER[1] + r * np.cos(a), z], -1)
        u, v = side * p[5], (2 * t - 1) * p[6]
        return np.stack([p[1] + p[3] * u - p[4] * v, p[2] + p[4] * u + p[3] * v, z], -1)

    def reach(p):
        return p[4] * (p[1] + p[2]) / 2 if p[0] else 2 * p[6]

    stairs = [p for p in mesh.paths if abs(p[7] - p[8]) > 0.3]
    places = [f"the stair at {at(p, reach(p) / 2, 0.0).round(1).tolist()}" for p in stairs]

    def rows(steps, more=0):
        """Seven abreast on every stair at once: whose, how far up, and where."""
        whose, far, spot, next_ = [], [], [], []
        for k, p in enumerate(stairs):
            along, side = [a.ravel() for a in np.meshgrid(steps(reach(p)), np.linspace(-0.9, 0.9, 7), indexing="ij")]
            whose.append(np.full(len(along), k))
            far.append(along)
            spot.append(at(p, along, side))
            next_.append(at(p, along + more, side))
        return [np.concatenate(a) for a in (whose, far, spot, next_)]

    wrong = []
    # A head and a body pass everywhere.
    whose, far, here, _ = rows(lambda length: np.arange(0.06, length, 0.12))
    around = [(0.16, 0), (-0.16, 0), (0, 0.16), (0, -0.16)]
    start = [here + [0, 0, 1.72]] + [here + [0, 0, h] for h in (0.55, 0.95, 1.3, 1.6) for _ in around]
    way = [[0, 0, -1.32]] + [[dx, dy, 0] for _ in range(4) for dx, dy in around]
    ids = cast(np.concatenate(start), np.repeat(way, len(here), 0))[0].reshape(len(way), -1)
    hit, met = (ids >= 0).any(0), ids.max(0)
    shut = np.repeat(hit.reshape(-1, 7).mean(1) > 0.5, 7)
    for k in np.unique(whose[shut]):
        here_ = shut & (whose == k)
        wrong.append(f"{places[k]}: {' and '.join(sorted({what(i) for i in met[here_ & hit]}))} across it, {far[here_][0]:.1f} m from its foot")
    # A climber looks at the next steps, and sees no face from behind.
    whose, far, here, then = rows(lambda length: np.arange(0, length - 1.3, 0.11), 1.3)
    eyes = here + [0, 0, 1]
    way = (then + [0, 0, 0.02] - eyes) * 1.6
    ids = cast(eyes, way)[0]
    for k in np.unique(whose[(ids >= 0) & ((normal[ids] * way).sum(1) > 0)]):
        wrong.append(f"{places[k]}: steps seen from behind")
    # A floor begins where the stair to it ends. Two faces in the very same place
    # show when one ray comes from above and one from below.
    edge = np.arange(-0.5, 0.5, 0.03)
    whose, far, here, _ = rows(lambda length: np.concatenate([edge, length + edge]))
    (top, a), (low, b) = [cast(here + [0, 0, s * 0.3], [[0, 0, -s * 0.6]]) for s in (1, -1)]
    both = (top >= 0) & (low >= 0) & (top != low) & (abs(0.6 - 0.6 * (a + b)) < 0.004)
    both &= (normal[top, 2] > 0.9) & (normal[low, 2] > 0.9)
    for k in np.flatnonzero(np.bincount(whose[both], minlength=len(stairs)) > 20):
        i = np.flatnonzero(both & (whose == k))[0]
        wrong.append(f"{places[k]}: two floors in one place, {what(top[i])} and {what(low[i])}")
    print(len(stairs), "stairs", "with something wrong" if wrong else "clear, each with its steps and its landings")
    return wrong


def tram_path(track, rails, floor_):
    """Sweep the outline of the train round its ring. Lists what stands in the
    way, and where a rail is missing under the wheels."""
    faces = np.array([f[:4] for f in mesh.faces], float)
    faces[..., :2] -= mesh.CENTER[:2]
    train = np.zeros(len(faces), bool)
    for start, stop, kind in mesh.sections:
        train[start:stop] |= kind == 3
    r = np.hypot(faces[..., 0], faces[..., 1])
    reach = np.linalg.norm(np.ptp(faces, axis=1), axis=1)
    near = ~train & (r.min(1) - reach < track + 1.25) & (r.max(1) + reach > track - 1.2)
    near &= (faces[..., 2].max(1) > floor_ - 0.1) & (faces[..., 2].min(1) < floor_ + 2.85)
    wrong, found = set(), [set() for _ in rails]
    for a, b, c, d in faces[near]:
        n = [min(300, 2 + int(max(np.linalg.norm(p), np.linalg.norm(q)) / 0.05)) for p, q in ((b - a, c - d), (d - a, c - b))]
        u, v = np.linspace(0, 1, n[0])[:, None, None], np.linspace(0, 1, n[1])[None, :, None]
        p = (a * (1 - u) + b * u) * (1 - v) + (d * (1 - u) + c * u) * v
        r, h = np.hypot(p[..., 0], p[..., 1]), p[..., 2] - floor_
        turn = np.degrees(np.arctan2(-p[..., 0], p[..., 1])) % 360
        hit = (r > track - 1.2) & (r < track + 1.25) & (h > 0.09) & (h < 2.85)
        if hit.any():
            wrong.add(f"something at {turn[hit][0]:.0f} degrees, {h[hit].min():.1f} m up")
        for rail, seen in zip(rails, found):
            on = (abs(r - rail) < 0.04) & (h > -0.008) & (h < 0.02)
            seen.update(turn[on].astype(int).tolist())
    for rail, seen in zip(rails, found):
        if len(seen) < 360:
            wrong.add(f"no rail at radius {rail:.2f} for {360 - len(seen)} of 360 degrees")
    print("tram line", "blocked" if wrong else "clear, with rails all the way round")
    return sorted(wrong)[:12]


if __name__ == "__main__":
    import district

    district.build()
    lost, orphans, reached = survey()
    for item in lost[:40]:
        print("unreachable", item)
    print(len(orphans), "isolated paths", orphans[:30])
