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
