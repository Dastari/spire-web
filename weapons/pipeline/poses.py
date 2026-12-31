"""Works out how the hands hold the gun and writes the answers to
data/poses.json. Weapon space, metres. Run after a change of shape."""
import json
import os
import sys
from concurrent.futures import ProcessPoolExecutor

import numpy as np

import ammo
import grasp
import hands
import skorpion
from shapes import turn

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "data", "poses.json")
F4 = hands.FINGERS[1:]
mm = lambda *p: np.array(p) / 1000
UP = 32  # millimetres from a cartridge in the fingers down to its place in the magazine


def things():
    gun = [p for p in skorpion.build(1).patches if p.name.split("/")[-1].rstrip("0123456789") != "cover inside"]
    mag = [p for p in ammo.build(1, "mag20").patches if p.node == "mag"]
    return gun, mag


def curl(a, b, c, thumb=(0, 5, 12, 12)):
    return {f: (0, a, b, c) for f in F4} | {"thumb": thumb}


def spot(s, d, z):
    return ammo.along(s, d, z) / 1000


def right():
    gun, mag = things()
    all_ = grasp.Thing(gun, 0.0014)
    M = grasp.place(True, mm(-326, -66, 3), (1, -0.02, 0.24), (0.24, 0, -1))
    fingers = [("middle", mm(-228, -76, -14.0), (0, 0, -1)), ("ring", mm(-229, -93, -14.8), (0, 0, -1)), ("pinky", mm(-227, -109, -15.4), (0, 0, -1))]
    M, a = grasp.solve(all_, True, M, curl(38, 58, 36, (0, 0, 10, 10)), fingers + [("index", mm(-192.4, -50, 0), (1, 0, 0)), ("thumb", mm(-222, -44, -14.9), (0, 0, -1))], hold=0.6)
    a = grasp.rest(all_, True, M, a, mm(-222, -47, -14.9), (0, 0, -1))
    out = {"trigger": (M, a)}
    for name, goals in (("grip", [("index", mm(-172, -30.5, 14.5), (0, 0, 1))]), ("selector", [("thumb", mm(-222, -32, -19.0), (0, 0, -1)), ("index", mm(-172, -30.5, 14.5), (0, 0, 1))])):
        if name == "selector":  # the hand rides up a little to reach it
            K, b = grasp.solve(all_, True, M, out["grip"][1], fingers + goals, hold=0.3)
            out[name] = (K, grasp.rest(all_, True, K, b, *goals[0][1:]))
            continue
        _, b = grasp.solve(all_, True, M, a, goals, free=("fingers",), hold=0.15)
        out[name] = (M, {f: (b[f] if any(g[0] == f for g in goals) else a[f]) for f in hands.FINGERS})
    x, y = skorpion.TRIGGER
    back = np.eye(4)
    back[:2, 3] = x, y
    fro = np.linalg.inv(back)
    R = back @ turn([0, 0, 1], -11) @ fro
    q = R @ [-192.4, -50, 0, 1]
    _, b = grasp.solve(all_, True, M, a, [("index", q[:3] / 1000, (1, 0, 0))], free=("fingers",), hold=0.15, slack=-0.004)
    out["pull"] = (M, {f: (b[f] if f == "index" else a[f]) for f in hands.FINGERS})
    return out


def left_mag():
    gun, mag = things()
    all_ = grasp.Thing(gun + mag, 0.0014)
    M = grasp.place(False, mm(-196, -118, -52), (0.85, 0.42, 0.3), (-0.3, 0, 1))
    tips = [(f, spot(s, 9, 8.7), (0, 0, 1)) for f, s in zip(F4, (48, 65, 81, 96))]
    M, a = grasp.solve(all_, False, M, curl(45, 75, 45, (0, 0, 20, 20)), tips + [("thumb", spot(47, 12, -8.7), (0, 0, -1))], hold=1.3)
    return {"mag": (M, a)}


def left_release():
    gun, mag = things()
    all_ = grasp.Thing(gun + mag, 0.0014)
    M = grasp.place(False, mm(-203, -112, -48), (0.9, 0.34, 0.2), (-0.2, 0, 1))
    tips = [(f, spot(s, 15, 8.7), (0, 0, 1)) for f, s in zip(F4, (50, 67, 84, 99))]
    M, a = grasp.solve(all_, False, M, curl(45, 75, 45, (0, 0, 10, 10)), tips + [("thumb", mm(-157, -22.5, -17.4), (0, 0, -1))], hold=0.6)
    return {"release": (M, a)}


def left_knob():
    gun, mag = things()
    all_ = grasp.Thing([p for p in gun if p.node != "stock"], 0.0014)
    M = grasp.place(False, mm(-98, 52, -66), (0.18, -0.02, 1), (-0.1, -1, 0))
    M, a = grasp.solve(all_, False, M, curl(40, 45, 28, (0, 20, 15, 15)), [("index", mm(-73.5, 6.5, 18.5), (0.9, 0, 0.45)), ("middle", mm(-73.0, 6.0, 26), (1, 0, 0.2)), ("thumb", mm(-82, 6.9, -21.6), (0, 0, -1))], hold=0.4)
    return {"knob": (M, a)}


def right_load():
    """A cartridge between thumb and first finger, over the magazine, and the
    thumb that has pushed it under the lips. In the magazine's own place; the
    cartridge lies in the middle, UP above where it ends."""
    from shapes import Model
    mag = [p for p in ammo.build(1, "mag20").patches if p.node == "mag"]
    m = Model()
    ammo.cartridge(m)
    base = ammo.along(ammo.FIRST, ammo.SEAT)
    shell = grasp.Thing(m.patches, 0.0006)
    def lies(up):
        t = grasp.Thing(mag, 0.0014)
        t.P = np.concatenate([t.P, shell.P + (base + [0, up, 0]) / 1000])
        t.N = np.concatenate([t.N, shell.N])
        t.tree = grasp.cKDTree(t.P)
        return t
    x, y = base[0], base[1]
    rest = curl(38, 62, 40, (0, 10, 12, 14))
    M = grasp.place(True, mm(x - 38, y + UP + 34, 92), (0.42, -0.24, -1), (0.05, -1, 0.2))
    pinch, a = grasp.solve(lies(UP), True, M, rest, [("thumb", mm(x + 8, y + UP + 4.2, 0), (-0.2, 1, 0.1)), ("index", mm(x + 17, y + UP - 4.0, 0), (0.25, -1, 0))], hold=0.5)
    press, b = grasp.solve(lies(0), True, pinch - np.array([[0, 0, 0, 0], [0, 0, 0, UP / 1000], [0, 0, 0, 0], [0, 0, 0, 0]]), a, [("thumb", mm(x + 8, y + 4.2, 0), (-0.1, 1, 0)), ("index", mm(ammo.REAR + ammo.DEEP, y - 12, 2), (1, 0, 0.1))], hold=0.5)
    return {"pinch": (pinch, a), "press": (press, b)}


def left_free():
    return {"open": (grasp.place(False, mm(-200, -190, -90), (0.85, 0.35, 0.2), (-0.2, 0.1, 1)), curl(16, 24, 15, (0, -5, 10, 10))),
            "fold": (grasp.place(False, mm(-78, 58, -92), (0.10, -0.06, 1), (0, -1, -0.05)), curl(28, 38, 24, (0, 15, 20, 20))),
            "palm": (grasp.place(False, mm(-92, -92, -46), (0.86, 0.22, 0.42), (-0.15, 1, 0.1)), curl(8, 14, 9, (6, -10, 5, 8)))}


def grips(poses):
    """Where the weapon is held: for every pose the hand's own place, and for
    each finger the point it touches and the way out of the metal there."""
    gun, mag = things()
    thing = grasp.Thing(gun + mag, 0.0014)
    out = {}
    for k, (M, a) in poses.items():
        r = k in RIGHT
        d = dict(hand="right" if r else "left", wrist=np.round(M[:3, 3], 5).tolist(), fingers={})
        w = M if r else M @ grasp.MIRROR
        palm = (w @ [-0.062, -0.0165, -0.024, 1])[:3]
        d["palm"], d["palm_faces"] = np.round(palm, 5).tolist(), np.round(-w[:3, 1], 4).tolist()
        d["thumb_side"] = np.round(w[:3, 2], 4).tolist()
        for f, i, p, q, _, rad in grasp.lines(r, M, a):
            if i == 3:
                far, n = thing.tree.query(q)
                d["fingers"][f] = dict(tip=np.round(q, 5).tolist(), touches=bool(far < rad + 0.003))
                if far < rad + 0.003:
                    d["fingers"][f].update(point=np.round(thing.P[n], 5).tolist(), normal=np.round(thing.N[n], 3).tolist())
        out[k] = d
    return out


RIGHT = ("trigger", "grip", "selector", "pull", "pinch", "press")


def job(name):
    return globals()[name]()


def build(which=("right", "left_mag", "left_release", "left_knob", "left_free", "right_load")):
    out = {}
    with ProcessPoolExecutor(6) as pool:
        for r in pool.map(job, which):
            out.update(r)
    return out


def save(out, path=OUT):
    data = {}
    if os.path.exists(path):
        data = json.load(open(path))
    for k, (M, a) in out.items():
        data[k] = dict(hand="right" if k in RIGHT else "left", at=np.round(M[:3], 5).tolist(),
                       fingers={f: np.round(np.asarray(v, float), 1).tolist() for f, v in a.items()})
    with open(path, "w") as f:
        f.write("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in data.items()) + "\n}\n")


    held = grips(load(path))
    with open(path.replace("poses", "grips"), "w") as f:
        f.write("{\n" + ",\n".join(f" {json.dumps(k)}: {json.dumps(v)}" for k, v in held.items()) + "\n}\n")


def load(path=OUT):
    return {k: (np.vstack([v["at"], [0, 0, 0, 1]]), v["fingers"]) for k, v in json.load(open(path)).items()}


if __name__ == "__main__":
    save(build(sys.argv[1:] or ("right", "left_mag", "left_release", "left_knob", "left_free", "right_load")))
