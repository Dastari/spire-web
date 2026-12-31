"""Puts gloved hands on the gun: closes fingers until they touch, and reaches
for given points. The answers are plain angles and places, kept in moves.py."""
import numpy as np
from scipy.optimize import least_squares
from scipy.spatial import cKDTree

import hands
from shapes import frame, turn, unit

LIMIT = {"thumb": [(-32, 30), (-25, 45), (-8, 40), (-8, 45)], "index": [(-14, 14), (-15, 88), (0, 105), (0, 72)]}
for _f in ("middle", "ring", "pinky"):
    LIMIT[_f] = LIMIT["index"]


class Thing:
    """A solid as points with normals. Metres."""

    def __init__(self, patches, step=0.0011, seed=1):
        rng, P, N = np.random.default_rng(seed), [], []
        for p in patches:
            a, b, c = (p.P[p.T[:, i]] / 1000 for i in range(3))
            na, nb, nc = (p.N[p.T[:, i]] for i in range(3))
            area = np.linalg.norm(np.cross(b - a, c - a), axis=1) / 2
            k = np.maximum(1, rng.poisson(area / step ** 2))
            i = np.repeat(np.arange(len(k)), k)
            u, v = rng.random((2, len(i), 1))
            f = u + v > 1
            u, v = np.where(f, 1 - u, u), np.where(f, 1 - v, v)
            P.append(a[i] * (1 - u - v) + b[i] * u + c[i] * v)
            N.append(na[i] * (1 - u - v) + nb[i] * u + nc[i] * v)
        self.P, self.N = np.concatenate(P), unit(np.concatenate(N))
        self.tree = cKDTree(self.P)

    def far(self, q):
        d, i = self.tree.query(q)
        s = ((q - self.P[i]) * self.N[i]).sum(1)
        return np.where(s < 0, -d, d)


def place(right, wrist, fingers, palm):
    """The hand's frame from where its fingers point and its palm looks."""
    f = unit(fingers)
    n = unit(np.asarray(palm, float) - f * (f @ palm))
    x = -f if right else f
    return frame(x, -n, np.cross(x, -n), wrist)


MIRROR = np.diag([-1.0, 1, 1, 1])


def lines(right, M, angles):
    """Finger capsules in weapon space."""
    m = M if right else M @ MIRROR
    out = []
    for f, i, a, b, ra, rb in hands.capsules(angles):
        out.append((f, i, (m @ [*a, 1])[:3], (m @ [*b, 1])[:3], ra, rb))
    return out


PALM = [((-0.012, -0.002, z * 0.45), (x + 0.004, y - 0.002, z), 0.0165, r) for (x, y, z), r in ((hands.AT[f + "_01"], r) for f, r in (("index", 0.0132), ("middle", 0.0138), ("ring", 0.0132), ("pinky", 0.0118)))]
PALM += [((-0.014, -0.010, 0.012), tuple(hands.AT["thumb_02"]), 0.0125, 0.0095), ((0.0, 0, 0), (0.07, 0, 0), 0.022, 0.026)]


def samples(caps, n=6):
    t = np.linspace(0, 1, n)[:, None]
    P = np.concatenate([a + (b - a) * t for a, b, _, _ in caps])
    R = np.concatenate([ra + (rb - ra) * t[:, 0] for _, _, ra, rb in caps])
    return P, R


def palm(right, M):
    m = M if right else M @ MIRROR
    return [((m @ [*a, 1])[:3], (m @ [*b, 1])[:3], ra, rb) for a, b, ra, rb in PALM]


def solve(thing, right, M, angles, goals=(), free=("place", "fingers"), slack=0.0012, hold=1.0, rounds=60):
    """Bring finger tips to goals, (finger, point, normal[, joint]), without
    going through the thing. Stays near the first guess."""
    names = list(hands.FINGERS)
    a0 = np.array([angles[f] for f in names], float).ravel()

    def open_(q):
        m = M.copy()
        if "place" in free:
            m = np.eye(4)
            m[:3, :3] = turn(unit(q[:3] + 1e-9), np.degrees(np.linalg.norm(q[:3]))) [:3, :3] @ M[:3, :3]
            m[:3, 3] = M[:3, 3] + q[3:6] * 0.01
        return m, dict(zip(names, (a0 + q[6:] * 10).reshape(5, 4)))

    lim = np.array([LIMIT[f] for f in names], float).reshape(-1, 2)

    def cost(q):
        m, a = open_(q)
        caps = lines(right, m, a)
        P, R = samples([c[2:] for c in caps] + palm(right, m))
        r = [np.minimum(0, thing.far(P) - R + slack) * 900]
        for g in goals:
            f, point, normal = g[:3]
            j = g[3] if len(g) > 3 else 3
            c = next(c for c in caps if c[0] == f and c[1] == j)
            r.append((c[3] - (np.asarray(point) + unit(normal) * (c[5] - 0.0006))) * 700)
        v = np.array(list(a.values())).ravel()
        r.append(np.minimum(0, v - lim[:, 0]) * 0.3)
        r.append(np.maximum(0, v - lim[:, 1]) * 0.3)
        w = np.where(np.arange(20) % 4 == 0, 0.12, 0.035)
        w[1:4] = 0.06
        r.append(q[6:] * 10 * w * hold)
        # the last joint follows the middle one
        k = v.reshape(5, 4)
        r.append((k[1:, 3] - 0.62 * k[1:, 2]) * 0.03)
        r.append(q[:3] * 2.0 * hold)
        r.append(q[3:6] * 0.5 * hold)
        return np.concatenate(r)

    s = least_squares(cost, np.zeros(26), max_nfev=rounds, diff_step=1e-3)
    m, a = open_(s.x)
    return m, {f: np.clip(a[f], *np.array(LIMIT[f]).T) for f in names}


def close(thing, right, M, angles, fingers, most=None, slack=0.0010, step=2.0):
    """Curl fingers until each bone rests on the thing."""
    angles = {k: np.array(v, float) for k, v in angles.items()}
    for f in fingers:
        done = [False] * 4
        for _ in range(80):
            for j in (1, 2, 3):
                if done[j]:
                    continue
                rate = step * (1, 1.15, 0.8)[j - 1] if f != "thumb" else step * 0.6
                trial = angles[f].copy()
                trial[j] += rate
                caps = [c for c in lines(right, M, {**angles, f: trial}) if c[0] == f and c[1] >= j]
                P, R = samples([c[2:] for c in caps], 8)
                gap = thing.far(P) - R + slack
                if gap.min() < 0 or trial[j] > (most or {}).get(f, LIMIT[f][j][1]) and trial[j] > LIMIT[f][j][1]:
                    k = int(gap.argmin()) // 8 + j
                    for i in range(j, min(3, k) + 1 if gap.min() < 0 else j + 1):
                        done[i] = True
                else:
                    angles[f] = trial
            if all(done[1:]):
                break
    return angles


def rest(thing, right, M, angles, point, normal, press=0.0012):
    """Lay the thumb on the thing near a point; the flesh gives a little."""
    best, a0 = None, np.array(angles["thumb"], float)
    for a in np.arange(-15, 26, 5.0):
        for b in np.arange(-20, 11, 5.0):
            for c in (-8, 0, 10, 22):
                for d in (-8, 2, 14, 28):
                    t = [a0[0] + a, a0[1] + b, c, d]
                    caps = [k for k in lines(right, M, {**angles, "thumb": t}) if k[0] == "thumb"]
                    P, R = samples([k[2:] for k in caps], 4)
                    gap = thing.far(P) - R
                    tip = caps[2][3] - (np.asarray(point) + unit(normal) * caps[2][5])
                    score = (abs(gap[-1] + press) * 1000) ** 2 + 6 * np.sum(np.minimum(0, gap * 1000 + 1.8) ** 2) + 0.08 * np.sum((tip * 1000) ** 2) + 0.004 * (a * a + b * b) + 0.002 * ((c - 8) ** 2 + (d - 8) ** 2)
                    if best is None or score < best[0]:
                        best = (score, t)
    return {**angles, "thumb": np.array(best[1])}
