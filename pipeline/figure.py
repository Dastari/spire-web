"""Pack the walker: skin, skeleton and every animation, from two GLB files.

    python3 figure.py UAL1_Standard.glb UAL1_Standard_RM.glb

The source is the Universal Animation Library by Quaternius (CC0). The second
file has root motion, which tells us how fast each clip covers the ground."""

import gzip
import json
import struct
import sys
from pathlib import Path

import numpy as np

FPS = 30
WIDTH = dict(SCALAR=1, VEC2=2, VEC3=3, VEC4=4, MAT4=16)
KIND = {5121: np.uint8, 5123: np.uint16, 5125: np.uint32, 5126: np.float32}


class Glb:
    def __init__(self, path):
        raw = Path(path).read_bytes()
        n = struct.unpack("<I", raw[12:16])[0]
        self.doc = json.loads(raw[20 : 20 + n])
        self.blob = raw[28 + n :]

    def read(self, i):
        a = self.doc["accessors"][i]
        v = self.doc["bufferViews"][a["bufferView"]]
        start = v.get("byteOffset", 0) + a.get("byteOffset", 0)
        kind, wide = KIND[a["componentType"]], WIDTH[a["type"]]
        assert "byteStride" not in v or v["byteStride"] == wide * kind().nbytes
        return np.frombuffer(self.blob, kind, a["count"] * wide, start).reshape(-1, wide)

    def clip(self, anim, frames, ends):
        """Resample every channel. Returns {(node, path): values}."""
        times = np.linspace(0, ends, frames)
        out = {}
        for ch in anim["channels"]:
            s = anim["samplers"][ch["sampler"]]
            t, v = self.read(s["input"])[:, 0], self.read(s["output"]).astype(np.float64)
            path = ch["target"]["path"]
            if path == "rotation":
                flips = np.sign(np.sum(v[1:] * v[:-1], 1))
                flips[flips == 0] = 1
                v = v * np.concatenate([[1], np.cumprod(flips)])[:, None]
            r = np.stack([np.interp(times, t, v[:, k]) for k in range(v.shape[1])], 1)
            if path == "rotation":
                r /= np.linalg.norm(r, axis=1)[:, None]
            out[ch["target"]["node"], path] = r
        return out

    def length(self, anim):
        return max(self.doc["accessors"][s["input"]]["max"][0] for s in anim["samplers"])


def main(still, moving, target):
    g, m = Glb(still), Glb(moving)
    doc = g.doc
    nodes, skin = doc["nodes"], doc["skins"][0]
    joints = skin["joints"]
    order = {n: i for i, n in enumerate(joints)}
    parents = [-1] * len(joints)
    for n, node in enumerate(nodes):
        for c in node.get("children", []):
            if c in order:
                parents[order[c]] = order.get(n, -1)
    assert all(p < i for i, p in enumerate(parents)), "parents must come first"
    rest_r = np.array([nodes[n].get("rotation", [0, 0, 0, 1]) for n in joints], np.float64)
    rest_t = np.array([nodes[n].get("translation", [0, 0, 0]) for n in joints], np.float64)
    inverse = g.read(skin["inverseBindMatrices"])

    # Skin. Both parts share one vertex list, the flag tells shell from joints.
    pos, nor, bone, weight, index, base = [], [], [], [], [], 0
    for part, p in enumerate(doc["meshes"][0]["primitives"]):
        a = p["attributes"]
        xyz = g.read(a["POSITION"])
        pos.append(np.column_stack([np.rint(xyz * 8192), np.full(len(xyz), part)]).astype(np.int16))
        nor.append(np.rint(g.read(a["NORMAL"]) * 127).astype(np.int8))
        bone.append(g.read(a["JOINTS_0"]))
        w = g.read(a["WEIGHTS_0"])
        w = np.rint(w / w.sum(1)[:, None] * 255)
        w[np.arange(len(w)), w.argmax(1)] += 255 - w.sum(1)
        weight.append(w.astype(np.uint8))
        index.append(g.read(p["indices"])[:, 0].astype(np.uint16) + base)
        base += len(xyz)
    pos, nor, bone, weight, index = map(np.concatenate, (pos, nor, bone, weight, index))
    nor = np.column_stack([nor, np.zeros(len(nor), np.int8)])

    names = {a["name"]: a for a in m.doc["animations"]}
    root_rm = next(i for i, n in enumerate(m.doc["nodes"]) if n.get("name") == "root")
    clips, body, at = [], [], 0
    for anim in doc["animations"]:
        ends = g.length(anim)
        frames = max(2, round(ends * FPS) + 1)
        tracks = g.clip(anim, frames, ends)
        clip = dict(name=anim["name"], frames=frames, length=round(ends, 4), at=at, turn=[], move=[])
        for path, rest, scale, key in (("rotation", rest_r, 32767, "turn"), ("translation", rest_t, 10000, "move")):
            for i, n in enumerate(joints):
                v = tracks.get((n, path))
                if v is None:
                    v = np.repeat(rest[i][None], frames, 0)
                if np.abs(v - rest[i]).max() < 2e-4 or path == "rotation" and np.abs(v + rest[i]).max() < 2e-4:
                    continue
                q = np.rint(v * scale).astype(np.int64)
                assert np.abs(q).max() < 32768
                d = np.diff(q, axis=0, prepend=0).astype(np.int16)
                clip[key].append(i)
                body.append(d.T.tobytes())
                at += d.size
        other = names[anim["name"]]
        path = m.clip(other, frames, ends).get((root_rm, "translation"))
        if path is not None:
            run = path - path[0]
            if np.abs(run).max() > 0.05:
                # glTF: Y up, facing +Z.
                clip["travel"] = np.round(run[:, 2], 3).tolist()
                clip["speed"] = round(float(np.hypot(run[-1, 0], run[-1, 2]) / ends), 3)
        clips.append(clip)
        print(f"{anim['name']:24}{frames:4} frames {len(clip['turn']):3} turning {clip['move']} {clip.get('speed', '')}")
    head = json.dumps(
        dict(
            vertices=len(pos), indices=len(index),
            joints=[nodes[n]["name"] for n in joints], parents=parents,
            turn=np.round(rest_r, 6).ravel().tolist(), move=np.round(rest_t, 6).ravel().tolist(),
            inverse=np.round(inverse.astype(float), 6).ravel().tolist(), clips=clips,
        ),
        separators=(",", ":"),
    ).encode()
    head += b" " * (-(len(head) + 4) % 4)
    blob = struct.pack("<I", len(head)) + head + pos.tobytes() + nor.tobytes() + bone.tobytes()
    blob += weight.tobytes() + b"".join(body) + index.tobytes()
    target.write_bytes(gzip.compress(blob, 9, mtime=0))
    print(target, target.stat().st_size // 1024, "KB,", len(clips), "clips")
    lo, hi = pos[:, :3].min(0) / 8192, pos[:, :3].max(0) / 8192
    print("bounds", lo, hi)


if __name__ == "__main__":
    main(*sys.argv[1:3], Path(__file__).resolve().parents[1] / "site/data/figure.gz")
