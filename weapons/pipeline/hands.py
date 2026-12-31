"""Gloved hands for the lab, on the bones of the game's figure.

Bones carry the figure's names and places (Universal Animation Library), so a
finger pose made here turns the same joints there. Metres. The right hand lies
palm down with its fingers along -x and its thumb towards +z; the left mirrors it."""
from math import pi

import numpy as np

from shapes import turn, unit

BONES = {
    "hand": (-0.7389, 1.4408, -0.0654),
    "index_01": (-0.8372, 1.4392, -0.0401), "index_02": (-0.8706, 1.4392, -0.0401), "index_03": (-0.8991, 1.4392, -0.0401), "index_04": (-0.9238, 1.4392, -0.0401),
    "middle_01": (-0.8386, 1.4411, -0.0611), "middle_02": (-0.8733, 1.4411, -0.0611), "middle_03": (-0.9011, 1.4411, -0.0611), "middle_04": (-0.9293, 1.4411, -0.0611),
    "ring_01": (-0.8366, 1.4409, -0.0794), "ring_02": (-0.8688, 1.4409, -0.0794), "ring_03": (-0.8941, 1.4409, -0.0794), "ring_04": (-0.9202, 1.4409, -0.0794),
    "pinky_01": (-0.8272, 1.4395, -0.0989), "pinky_02": (-0.8602, 1.4395, -0.0989), "pinky_03": (-0.8828, 1.4395, -0.0989), "pinky_04": (-0.9059, 1.4395, -0.0989),
    "thumb_01": (-0.7575, 1.4253, -0.0426), "thumb_02": (-0.7807, 1.4122, -0.0305), "thumb_03": (-0.8072, 1.3973, -0.0168), "thumb_04": (-0.8293, 1.3850, -0.0054),
}
HOME = np.array(BONES["hand"])
AT = {k: np.array(v) - HOME for k, v in BONES.items()}
FINGERS = ("thumb", "index", "middle", "ring", "pinky")
ORDER = ["hand"] + [f"{f}_0{i}" for f in FINGERS for i in (1, 2, 3)] + ["lowerarm"]
RADII = {"thumb": (0.0122, 0.0108, 0.0097, 0.0084), "index": (0.0096, 0.0087, 0.0079, 0.0068), "middle": (0.0098, 0.0089, 0.0081, 0.0070), "ring": (0.0095, 0.0084, 0.0076, 0.0066), "pinky": (0.0087, 0.0074, 0.0067, 0.0059)}
T = unit(AT["thumb_03"] - AT["thumb_01"])
CURL = unit(np.cross(T, [0.0, -0.45, -0.9]))  # the thumb closes across the palm
AXES = {f: (np.array([0, 0, 1.0]), np.array([0, 1.0, 0])) for f in FINGERS[1:]}
AXES["thumb"] = (CURL, unit(np.cross(CURL, T)))


def pose(angles):
    """Bone matrices in the hand's own space. `angles` gives each finger
    (spread, curl 1, curl 2, curl 3) in degrees, the thumb the same."""
    out = {"hand": np.eye(4)}
    for f in FINGERS:
        a = angles.get(f, (0, 0, 0, 0))
        curl, spread = AXES[f]
        m = np.eye(4)
        for i in range(1, 4):
            p = AT[f"{f}_0{i}"]
            r = turn(curl, a[i])
            if i == 1:
                r = turn(spread, a[0]) @ r
            k = np.eye(4)
            k[:3, 3] = p
            b = np.eye(4)
            b[:3, 3] = -p
            m = m @ k @ r @ b
            out[f"{f}_0{i}"] = m.copy()
    return out


SPREAD = {"thumb": (0, 0, 0, 0), "index": (9, 0, 0, 0), "middle": (1.5, 0, 0, 0), "ring": (-6, 0, 0, 0), "pinky": (-14, 0, 0, 0)}


def capsules(angles):
    """Finger bones as thick lines after posing: (finger, joint, a, b, ra, rb)."""
    m = pose(angles)
    out = []
    for f in FINGERS:
        for i in (1, 2, 3):
            k = m[f"{f}_0{i}"]
            a, b = AT[f"{f}_0{i}"], AT[f"{f}_0{i + 1}"]
            out.append((f, i, (k @ [*a, 1])[:3], (k @ [*b, 1])[:3], RADII[f][i - 1], RADII[f][i]))
    return out


# ------------------------------------------------------------ the glove
def cone(p, a, b, ra, rb):
    ab = b - a
    t = np.clip(((p - a) @ ab) / (ab @ ab), 0, 1)
    return np.linalg.norm(p - a - t[..., None] * ab, axis=-1) - (ra + (rb - ra) * t)


def ell(p, c, r, m=None):
    q = p - c
    if m is not None:
        q = q @ m
    k = np.linalg.norm(q / r, axis=-1)
    return (k - 1) * min(r) * (0.5 + 0.5 * k / np.maximum(k, 1))


def blend(a, b, k):
    h = np.clip(0.5 + 0.5 * (b - a) / k, 0, 1)
    return b * (1 - h) + a * h - k * h * (1 - h)


def glove(p):
    """Signed distance in the hand's own space, right hand."""
    d = None
    for f in FINGERS[1:]:
        one = None
        for i in (1, 2, 3):
            a, b = AT[f"{f}_0{i}"], AT[f"{f}_0{i + 1}"]
            if i == 3:
                b = b + unit(b - a) * 0.001
            q = cone(p, a, b, RADII[f][i - 1], RADII[f][i])
            # pads under each bone, knuckles over each joint
            q = blend(q, ell(p, (a + b) / 2 + [0, -0.0022, 0], (np.linalg.norm(b - a) * 0.42, RADII[f][i] * 0.93, RADII[f][i] * 0.98)), 0.004)
            q = blend(q, np.linalg.norm(p - a - [0, 0.0006, 0], axis=-1) - RADII[f][i - 1] * 0.98, 0.004)
            one = q if one is None else np.minimum(one, q)
        d = one if d is None else blend(d, one, 0.0035)
    # palm: a slab from the wrist to the knuckles, hollowed below
    palm = None
    for f, r in (("index", 0.0132), ("middle", 0.0138), ("ring", 0.0132), ("pinky", 0.0118)):
        k = AT[f"{f}_01"]
        q = cone(p, np.array([-0.012, -0.002, (k[2]) * 0.45]), k + [0.004, -0.002, 0], 0.0165, r)
        palm = q if palm is None else blend(palm, q, 0.012)
    palm = blend(palm, ell(p, np.array([-0.045, -0.010, -0.022]), np.array([0.032, 0.013, 0.014])), 0.012)  # edge of the hand
    thumb = None
    for i in (1, 2, 3):
        a, b = AT[f"thumb_0{i}"], AT[f"thumb_0{i + 1}"]
        q = cone(p, a, b, RADII["thumb"][i - 1], RADII["thumb"][i])
        thumb = q if thumb is None else blend(thumb, q, 0.003)
    ball = cone(p, np.array([-0.014, -0.010, 0.012]), AT["thumb_02"] + [0.002, 0.001, -0.003], 0.0155, 0.0135)
    palm = blend(palm, ball, 0.013)
    d = blend(d, blend(palm, thumb, 0.012), 0.007)
    # wrist and cuff
    q = p * [1, 1.18, 0.92]
    arm = cone(q, np.array([0.0, 0.0, 0.0]), np.array([0.075, 0.0, 0.0]), 0.0235, 0.0275)
    hem = np.clip((q[..., 0] - 0.066) / 0.003, 0, 1)
    return blend(d, np.maximum(arm - 0.0018 * hem * hem * (3 - 2 * hem), p[..., 0] - 0.082), 0.012)


def nets(f, lo, hi, step):
    """Surface nets: one point to each cell the surface crosses."""
    axes = [np.arange(a, b + step, step) for a, b in zip(lo, hi)]
    G = np.stack(np.meshgrid(*axes, indexing="ij"), -1)
    v = f(G.reshape(-1, 3)).reshape(G.shape[:3])
    s = v < 0
    n = np.array(v.shape) - 1
    c = np.zeros(tuple(n), int)
    for i in range(8):
        o = [(i >> k) & 1 for k in range(3)]
        c += s[o[0]:o[0] + n[0], o[1]:o[1] + n[1], o[2]:o[2] + n[2]]
    cells = np.argwhere((c > 0) & (c < 8))
    index = -np.ones(tuple(n), int)
    index[tuple(cells.T)] = np.arange(len(cells))
    total, count = np.zeros((len(cells), 3)), np.zeros(len(cells))
    for ax in range(3):
        for i in range(4):
            o = np.zeros(3, int)
            o[(ax + 1) % 3], o[(ax + 2) % 3] = i & 1, i >> 1
            e = np.zeros(3, int)
            e[ax] = 1
            a, b = v[tuple((cells + o).T)], v[tuple((cells + o + e).T)]
            hit = (a < 0) != (b < 0)
            t = np.where(hit, a / np.where(hit, a - b, 1), 0)
            total[hit] += (cells + o + e * t[:, None])[hit]
            count += hit
    P = total / count[:, None] * step + lo
    Q = []
    for ax in range(3):
        u, w = (ax + 1) % 3, (ax + 2) % 3
        k = [slice(None)] * 3
        a, b = v[tuple(slice(0, -1) if i == ax else slice(1, -1) for i in range(3))], v[tuple(slice(1, None) if i == ax else slice(1, -1) for i in range(3))]
        g = np.argwhere((a < 0) != (b < 0))
        up = (a < 0)[tuple(g.T)]
        g = g + [0 if i == ax else 1 for i in range(3)]
        q = []
        for du, dw in ((1, 1), (0, 1), (0, 0), (1, 0)):
            c_ = g.copy()
            c_[:, u] -= du
            c_[:, w] -= dw
            q.append(index[tuple(c_.T)])
        q = np.stack(q, 1)
        q[~up] = q[~up][:, ::-1]
        Q.append(q)
    return P, np.concatenate(Q)


def grad(f, P, h=4e-4):
    return unit(np.stack([f(P + h * e) - f(P - h * e) for e in np.eye(3)], 1))


def build(step=0.0031):
    """The mesh is made with the fingers spread, then brought back together."""
    global AT
    home, m = AT, pose(SPREAD)
    AT = {k: v if k == "hand" else (m[k if k in m else k[:-1] + "3"] @ [*v, 1])[:3] for k, v in home.items()}
    f = glove
    lo, hi = np.array([-0.205, -0.075, -0.075]), np.array([0.09, 0.035, 0.078])
    P, Q = nets(f, lo, hi, step)
    assert (P.min(0) > lo + 2 * step).all() and (P.max(0) < hi - 2 * step).all(), "the glove is cut off by the box"
    for _ in range(4):  # even the net out, then back onto the glove
        s, k = np.zeros_like(P), np.zeros(len(P))
        for i in range(4):
            a, b = Q[:, i], Q[:, (i + 1) % 4]
            np.add.at(s, a, P[b]); np.add.at(k, a, 1)
            np.add.at(s, b, P[a]); np.add.at(k, b, 1)
        P = 0.5 * P + 0.5 * s / np.maximum(1, k)[:, None]
        for _ in range(2):
            P = P - grad(f, P) * f(P)[:, None] * 0.9
    N = grad(f, P, 7e-4)
    T_ = np.concatenate([Q[:, [0, 1, 2]], Q[:, [0, 2, 3]]])
    g = np.cross(P[T_[:, 1]] - P[T_[:, 0]], P[T_[:, 2]] - P[T_[:, 0]])
    if (g * N[T_].sum(1)).sum() < 0:
        T_ = T_[:, ::-1]
    # weights: how near each bone is, soft where bones meet
    names = ORDER
    D = np.full((len(P), len(names)), 9.0)
    for j, n in enumerate(names):
        if n == "hand":
            D[:, j] = np.minimum(np.minimum.reduce([cone(P, np.array([-0.012, 0, 0]), AT[f"{q}_01"] * [0.9, 1, 1], 0.017, 0.0135) for q in FINGERS[1:]]), cone(P, np.array([0.004, 0, 0]), np.array([-0.02, 0, 0]), 0.022, 0.018))
        elif n == "lowerarm":
            D[:, j] = cone(P, np.array([0.016, 0, 0]), np.array([0.09, 0, 0]), 0.024, 0.028)
        else:
            q, i = n[:-3], int(n[-1])
            D[:, j] = cone(P, AT[n], AT[f"{q}_0{i + 1}"], RADII[q][i - 1], RADII[q][i])
    W = np.exp(-(D - D.min(1, keepdims=True)) / 0.0016)
    top = np.argsort(-W, 1)[:, :4]
    w = np.take_along_axis(W, top, 1)
    w /= w.sum(1, keepdims=True)
    AT = home
    m["lowerarm"] = np.eye(4)
    M = np.einsum("vk,vkij->vij", w, np.array([m[n] for n in names])[top])
    I = np.linalg.inv(M)
    P = np.einsum("vij,vj->vi", I, np.c_[P, np.ones(len(P))])[:, :3]
    N = unit(np.einsum("vji,vj->vi", M[:, :3, :3], N))
    return dict(P=P, N=N, T=T_, J=top, W=w, bones=names)


def skin(h, angles, arm=np.eye(4)):
    m = pose(angles)
    m["lowerarm"] = arm
    M = np.array([m[n] for n in h["bones"]])
    P = np.c_[h["P"], np.ones(len(h["P"]))]
    p = np.einsum("vk,vkij,vj->vi", h["W"], M[h["J"]], P)[:, :3]
    n = unit(np.einsum("vk,vkij,vj->vi", h["W"], M[h["J"]][..., :3, :3], h["N"]))
    return p, n


def sleeve(rows=26, n=28):
    """The coat's sleeve, from the cuff to the elbow, on the forearm's bone."""
    rng = np.random.default_rng(3)
    t = np.linspace(0, 1, rows)
    x = 0.052 + 0.225 * t
    a = np.linspace(0, 2 * pi, n + 1)
    phase = rng.random(6) * 6.28

    def rad(x_, a_):
        u = (x_ - 0.052) / 0.225
        fold = sum(np.sin(x_ * f + a_ * k + p) * s for f, k, p, s in zip((120, 85, 160, 60, 210, 140), (1, -1, 2, 1, -2, 3), phase, (1, 1, .7, 1, .5, .4)))
        return 0.0345 + 0.0135 * u + 0.0011 * fold * np.minimum(1, u * 4 + 0.25) + 0.0016 * np.exp(-((u - 0.012) / 0.02) ** 2)
    X_, A = np.meshgrid(x, a, indexing="ij")
    at = lambda X_, A: np.stack([X_, rad(X_, A) * np.cos(A) * 0.96, rad(X_, A) * np.sin(A) * 1.04], -1)
    P = at(X_, A)
    bow = np.radians([20, 42, 64, 80, 90])[:, None, None]  # the elbow, closed and round
    last = P[-1] * [0, 1, 1]
    cap = np.where(np.arange(3) == 0, x[-1] + 0.047 * np.sin(bow), last * np.maximum(np.cos(bow), 0.002))
    N = unit(np.cross(at(X_ + 1e-4, A) - at(X_ - 1e-4, A), at(X_, A + 1e-3) - at(X_, A - 1e-3)))
    N *= np.sign((N * (P * [0, 1, 1])).sum(-1).mean())
    P = np.concatenate([P, cap])
    N = np.concatenate([N, unit(np.where(np.arange(3) == 0, np.sin(bow), unit(last) * np.cos(bow)))])
    rows += 5
    k = np.arange((rows - 1) * (n + 1)).reshape(rows - 1, n + 1)[:, :-1].ravel()
    T = np.r_[np.c_[k, k + 1, k + n + 1], np.c_[k + 1, k + n + 2, k + n + 1]]
    # the mouth: turned in, dark
    m = len(P.reshape(-1, 3))
    r1 = P[0] * [1, 0.90, 0.90]
    r2 = r1 * [1, 0.92, 0.92] + [0.02, 0, 0]
    P = np.concatenate([P.reshape(-1, 3), P[0], r1, r2])
    N = np.concatenate([N.reshape(-1, 3)] + [np.tile([-1.0, 0, 0], (n + 1, 1))] * 3)
    j = np.arange(n)
    for q in (m, m + n + 1):
        T = np.r_[T, np.c_[j + q, j + q + 1, j + q + n + 1], np.c_[j + q + 1, j + q + n + 2, j + q + n + 1]]
    g = np.cross(P[T[:, 1]] - P[T[:, 0]], P[T[:, 2]] - P[T[:, 0]])
    f = (g * N[T].sum(1)).sum(1) < 0
    T[f] = T[f][:, ::-1]
    return P, N, T


def write(path):
    """A block for the page: 20 bytes a corner, planes one after the other:
    place 3 x int16, normal 2 x int8, bones 4 x uint8, weights 4 x uint8, picture
    2 x uint16 (way round and way along, millimetres)."""
    import gzip
    import json
    from bake import octa
    h = build()
    P, N, T_ = sleeve()
    arm = ORDER.index("lowerarm")
    J = np.r_[h["J"], np.full((len(P), 4), arm)]
    W = np.r_[h["W"], np.tile([1.0, 0, 0, 0], (len(P), 1))]
    F = np.r_[h["T"], T_ + len(h["P"])]
    P, N = np.r_[h["P"], P], np.r_[h["N"], N]
    # round and along: enough for seams and for the leather's grain
    a = np.arctan2(P[:, 2] + 0.025, P[:, 1]) * 16
    uv = np.c_[(a + 100) / 200, (P[:, 0] * 1000 + 250) / 400 * 1.0]
    lo, hi = P.min(0), P.max(0)
    mid, r = (lo + hi) / 2, float((hi - lo).max() / 2)
    out = [np.round((P - mid) / r * 32767).astype("<i2"), octa(N), J.astype(np.uint8), np.round(W * 255).astype(np.uint8), np.round(np.clip(uv, 0, 1) * 65535).astype("<u2")]
    F = F[np.argsort(F.min(1), kind="stable")]
    info = json.dumps(dict(verts=len(P), tris=len(F), mid=mid.round(6).tolist(), r=round(r, 7), bones=ORDER, sleeve=len(h["P"]), at={k: np.round(v, 5).tolist() for k, v in AT.items()},
                           curl={k: np.round(v[0], 5).tolist() for k, v in AXES.items()}, spread={k: np.round(v[1], 5).tolist() for k, v in AXES.items()}), separators=(",", ":")).encode()
    info += b" " * (-len(info) % 4)
    with open(path, "wb") as f:
        f.write(gzip.compress(len(info).to_bytes(4, "little") + info + b"".join(q.tobytes() for q in out) + F.astype("<u2").tobytes(), 9, mtime=0))
    print(len(P), "corners", len(F), "triangles")


if __name__ == "__main__":
    import os
    write(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "hands.bin.gz"))
