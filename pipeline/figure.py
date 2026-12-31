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


def poise(name, tracks, joints, parents, rest_r, rest_t, inverse, frames):
    """Fit the three everyday poses to the dress. Work in bind-space metres,
    then store ordinary local joint rotations for the existing clip mixer."""
    from scipy.spatial.transform import Rotation

    idle = name == "Idle_Loop"
    formal = name == "Walk_Formal_Loop"
    bind = np.linalg.inv(inverse.reshape(-1, 4, 4).transpose(0, 2, 1))
    rot = bind[:, :3, :3]
    at = bind[:, :3, 3]
    out = {}
    def axis(a, degrees):
        return Rotation.from_euler(a, degrees, degrees=True).as_matrix()

    def aim(source, target):
        # Shortest arc retains the twist around the arm or leg.
        a, b = source / np.linalg.norm(source), target / np.linalg.norm(target)
        return Rotation.from_quat([*np.cross(a, b), 1 + a @ b]).as_matrix()

    for f in range(frames):
        u = f / (frames - 1)
        t = 2 * np.pi * u
        breath = np.sin(3*t + .22*np.sin(t))
        shift = np.sin(t) * .011
        glance = 15 * np.exp(8*(np.cos(t-2)-1)) - 12 * np.exp(6*(np.cos(t-4.9)-1))
        # Glances lead the shoulder turn, with a quiet pause between them.
        yaw = -6 + .17*glance if idle else 2.8*np.cos(t)
        chest = axis("yxz", [yaw, -2 + .7*breath if idle else -1, 2 if idle else .8*np.sin(t)])
        world = np.empty_like(bind, dtype=float)
        targets = {}
        for j, node in enumerate(joints):
            if j > 62:
                break
            p = parents[j]
            frame = 0 if idle else f
            q = tracks.get((node, "rotation"))
            v = tracks.get((node, "translation"))
            local = Rotation.from_quat(rest_r[j] if q is None else q[frame]).as_matrix()
            move = rest_t[j] if v is None else v[frame]
            if p < 0:
                world[j, :3, :3], world[j, :3, 3] = local, move
                continue
            parent = world[p, :3, :3]
            if idle and j == 1:
                move = parent.T @ (np.array([.014 + shift, .905, -.054]) - world[p,:3,3])
                out.setdefault((node, "translation"), []).append(move)
            pos = world[j, :3, 3] = world[p, :3, 3] + parent @ move
            if j == 1 and idle:
                targets[j] = axis("yz", [7, -1.2 + 38*shift])
            elif j in (2, 3, 4):
                targets[j] = chest if j == 4 else axis("yxz", [yaw*(j-1)/3, -1, 0])
            elif j == 5:
                targets[j] = chest
            elif j == 6:
                targets[j] = axis("yxz", [glance+4, -5+.8*breath, -4-80*shift] if idle
                                  else [1.1*np.cos(t), -2+.7*np.cos(2*t), -.7])
            elif j in (7, 31):
                targets[j] = chest
            elif j in (8, 32):
                s = 1 if j == 8 else -1
                if idle:
                    # Two elbows out, wrists converging in front of the waist.
                    wrist = world[2, :3, 3] + chest @ [s*.124, -.03+s*.013+.006*breath, .214+s*.024]
                    delta = wrist-pos
                    pole = chest @ [s*.53, -1., -.62]
                    pole -= delta*(pole @ delta)/(delta @ delta)
                    elbow = delta*.5 + pole/np.linalg.norm(pole)*np.sqrt(max(0,.273**2-delta@delta*.25))
                    targets[j] = aim(at[j+1]-at[j], elbow)
                    targets[j+1] = aim(at[j+2]-at[j+1], delta-elbow)
                    direction = np.array([-1.,-.54*s,.39*s])
                    direction /= np.linalg.norm(direction)
                    back = np.cross([0.,1.,.12], direction)
                    back /= np.linalg.norm(back)
                    targets[j+2] = chest @ np.column_stack((direction,back,np.cross(direction,back)))
                else:
                    swing = s*np.cos(t-.48)*(.19 if formal else .32)
                    targets[j] = aim(at[j+1]-at[j], np.array([s*.17,-1.,-swing-.1]))
                    targets[j+1] = aim(at[j+2]-at[j+1], np.array([s*(.08 if s>0 else .26),-1.,.28-swing]))
                    targets[j+2] = aim(at[j+1]-at[j], np.array([s*.04,-1.,.29-swing]))
            elif j in (55,60) and idle:
                s = 1 if j == 55 else -1
                ankle = np.array([s*.069,.104,-.044+s*.077])
                delta = ankle-pos
                d = np.linalg.norm(delta)
                along = (d*d+.4**2-.429**2)/(2*d)
                pole = np.array([s*.15,0.,1.])
                pole -= delta*(pole@delta)/(d*d)
                knee = delta*(along/d)+pole/np.linalg.norm(pole)*np.sqrt(max(0,.4**2-along**2))
                targets[j] = aim(at[j+1]-at[j], knee)
                targets[j+1] = aim(at[j+2]-at[j+1], delta-knee)
                targets[j+2] = axis("y", s*9)
            if j in targets:
                local = parent.T @ targets[j] @ rot[j]
            elif 11 <= j <= 30 or 35 <= j <= 54:
                # Uncurl the fists and leave the fingertips naturally bent.
                rest = Rotation.from_quat(rest_r[j]).as_matrix()
                digit, segment = divmod((j-11)%24,4)
                curl = (.41,.48,.63,.56,.52)[digit] if idle else .44
                local = rest @ Rotation.from_rotvec(Rotation.from_matrix(rest.T @ local).as_rotvec()*curl).as_matrix()
            else:
                world[j, :3, :3] = parent @ local
                continue
            world[j, :3, :3] = parent @ local
            out.setdefault((node, "rotation"), []).append(Rotation.from_matrix(local).as_quat())
    for key, values in out.items():
        a = np.asarray(values)
        if key[1] == "rotation":
            flips = np.where((a[1:]*a[:-1]).sum(axis=1)<0, -1, 1)
            a[1:] *= np.cumprod(flips)[:,None]
        tracks[key] = a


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

    # Fit the large stock hands to the figure. Shorten every finger segment
    # and move its inverse bind by the same amount, preserving all rotations.
    palms = (10, 34)
    fingers = [i for wrist in palms for i in range(wrist+1, wrist+21)]
    bind = np.linalg.inv(inverse.reshape(-1, 4, 4))
    for wrist in palms:
        for i in range(wrist+1,wrist+21):
            bind[i,3,:3] = bind[wrist,3,:3]+(.68 if i>=wrist+17 else .82)*(bind[i,3,:3]-bind[wrist,3,:3])
    finger_scale = np.array([.68 if (i-11)%24>=16 else .82 for i in fingers])
    rest_t[fingers] *= finger_scale[:,None]
    inverse = np.linalg.inv(bind).reshape(inverse.shape)

    from heroine import dress
    pos, nor, bone, weight, index, detail, images = dress(
        [nodes[n]["name"] for n in joints], inverse, target.parent
    )

    names = {a["name"]: a for a in m.doc["animations"]}
    root_rm = next(i for i, n in enumerate(m.doc["nodes"]) if n.get("name") == "root")
    clips, body, at = [], [], 0
    for anim in doc["animations"]:
        ends = g.length(anim)
        frames = max(2, round(ends * FPS) + 1)
        tracks = g.clip(anim, frames, ends)
        for i, factor in zip(fingers, finger_scale):
            if (joints[i], "translation") in tracks:
                tracks[joints[i], "translation"] *= factor
        if anim["name"] in ("Idle_Loop", "Walk_Loop", "Walk_Formal_Loop"):
            if anim["name"] == "Idle_Loop":
                ends, frames = 12., 181
                # All other idle joints hold the initial pose.
                tracks = {k: np.repeat(v[:1], frames, axis=0) for k,v in tracks.items()}
            poise(anim["name"], tracks, joints, parents, rest_r, rest_t, inverse, frames)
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
            atlas=list(map(len, images)), vertices=len(pos), indices=len(index),
            joints=[nodes[n]["name"] for n in joints], parents=parents,
            turn=np.round(rest_r, 6).ravel().tolist(), move=np.round(rest_t, 6).ravel().tolist(),
            inverse=np.round(inverse.astype(float), 6).ravel().tolist(), clips=clips,
        ),
        separators=(",", ":"),
    ).encode()
    head += b" " * (-(len(head) + 4) % 4)
    blob = struct.pack("<I", len(head)) + head + pos.tobytes() + nor.tobytes() + bone.tobytes()
    blob += weight.tobytes() + detail.tobytes() + b"".join(body) + index.tobytes() + b"".join(images)
    target.write_bytes(gzip.compress(blob, 9, mtime=0))
    print(target, target.stat().st_size // 1024, "KB,", len(clips), "clips")
    lo, hi = pos[:, :3].min(0) / 8192, pos[:, :3].max(0) / 8192
    print("bounds", lo, hi)


if __name__ == "__main__":
    main(*sys.argv[1:3], Path(__file__).resolve().parents[1] / "site/data/figure.gz")
