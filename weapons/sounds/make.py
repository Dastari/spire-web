#!/usr/bin/env python3
"""Builds gun.mp3 and gun.json from originals/ (needs numpy and /usr/bin/ffmpeg).
Run:  python3 make.py
The originals are only ever read by ffmpeg."""
import json, os, subprocess
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "originals")
FF = "/usr/bin/ffmpeg"
SR = 44100
PAD = int(0.085 * SR)  # silence on each side of a take

# name: (peak dBFS, [(original, time of the sound in it, cut length), ...])
# An original is named by its Freesound number; *.wav are from the firearm library.
GROUPS = {
    "shot": (-1.0, [("F_47P.wav", .334, .42), ("G_31P.wav", .31, .38), ("F_47P.wav", 4.418, .42),
                    ("G_31P.wav", 3.508, .38), ("G_31P.wav", 6.742, .38)]),
    "tail": (-9.0, [("F_41P.wav", .438, 1.7), ("F_41P.wav", 4.818, 1.7)]),
    "dry": (-11.0, [("842748", .002, .16), ("674568", .026, .22)]),
    "selector": (-13.0, [("803265", 1.348, .16), ("803265", 4.386, .18)]),
    "release": (-10.0, [("589845", .11, .2)]),
    "magout": (-8.0, [("719243", .008, .45), ("674743", 4.49, .45)]),
    "magin": (-6.0, [("674743", 2.114, .65), ("674743", 6.384, .65)]),
    "magdrop": (-6.0, [("460853", .602, .9), ("460853", 7.782, .6)]),
    "boltback": (-9.0, [("90965", .258, .22), ("90965", 1.472, .22)]),
    "boltforward": (-6.0, [("827946", .004, .11), ("233320", .05, .24)]),
    "stock": (-8.0, [("719242", .336, .52), ("719242", .944, .34)]),
    "holster": (-12.0, [("388819", .214, .4), ("767312", 6.05, .48)]),
    "grab": (-12.0, [("704968", 3.44, .45)]),
    "case": (-12.0, [("210102", .06, .45), ("210102", 2.336, .5), ("210102", 4.108, .68),
                     ("210102", 7.634, .55), ("210102", 9.958, .68)]),
    "casemetal": (-11.0, [("872962", .07, .55), ("475087", .014, .4), ("475087", 9.03, .5)]),
    "hitstone": (-5.0, [("554148", .024, .65), ("554148", 4.272, .65), ("554148", 8.018, .65),
                        ("321478", .458, .4)]),
    "hitmetal": (-5.0, [("182263", 4.47, .36), ("182263", 7.3, .36), ("182263", 12.44, .38),
                        ("675954", 10.698, .7, -5.0)]),
    "hitwood": (-6.0, [("319226", .172, .22), ("319227", .068, .3)]),
    "hitwater": (-7.0, [("675947", .956, .45), ("675947", 2.79, .55)]),
    "load": (-15.0, [("873155", .276, .14), ("873155", 2.68, .14), ("873155", 4.3, .14),
                     ("873155", 6.22, .14)]),
}

cache = {}


def original(key):
    for f in sorted(os.listdir(SRC)):
        if f == key or f.startswith(key + "_"):
            return os.path.join(SRC, f)
    raise SystemExit("missing original " + key)


def decode(key, filters):
    if (key, filters) not in cache:
        # The library recordings are spaced stereo pairs: one side only, so nothing combs.
        side = "pan=mono|c0=c0," if key.endswith(".wav") else "aformat=channel_layouts=mono,"
        out = subprocess.run([FF, "-v", "error", "-i", original(key), "-af", side + filters,
                              "-ar", str(SR), "-ac", "1", "-f", "f32le", "-"],
                             capture_output=True, check=True).stdout
        cache[key, filters] = np.frombuffer(out, np.float32).astype(np.float64)
    return cache[key, filters]


def cut(name, key, at, length):
    n = int(length * SR)
    if name == "tail":
        # The echo only: start after the crack has died, soften what is left of the edge.
        x = decode(key, "highpass=f=90,lowpass=f=5500")
        a = int((at + 0.085) * SR)
        y = x[a:a + n].copy()
        fade(y, int(.012 * SR), int(.8 * SR))
        return y
    x = decode(key, "highpass=f=%d" % (70 if name == "shot" or name.startswith("hit") else 110))
    a = max(int((at - .03) * SR), 0)
    search = np.abs(x[a:a + n + int(.03 * SR)])
    first = a + int(np.argmax(search > (.2 if name == "shot" else .12) * search.max()))
    lead = int((.0015 if name == "shot" else .003) * SR)
    start = max(first - lead, 0)
    y = np.pad(x[start:start + n], (0, max(0, start + n - len(x))))
    fade(y, min(lead, first - start) or 16, int(n * (.6 if name == "shot" else .35)))
    return y


def fade(y, head, foot):
    y[:head] *= np.linspace(0, 1, head)
    y[-foot:] *= np.cos(np.linspace(0, np.pi / 2, foot)) ** 2


def body(y, target):
    """Soft-saturate a peak-normalised shot until its first 60 ms are as loud as the others'."""
    level = lambda z: 10 * np.log10(np.mean(z[:int(.06 * SR)] ** 2))
    low, high = 1e-3, 4.0
    if level(y) >= target:
        return y
    for _ in range(40):
        k = (low + high) / 2
        low, high = (k, high) if level(np.tanh(k * y) / np.tanh(k)) < target else (low, k)
    return np.tanh(low * y) / np.tanh(low)


def main():
    sheet, index, at = [np.zeros(PAD)], {}, PAD
    for name, (peak, takes) in GROUPS.items():
        for key, t, length, *trim in takes:
            y = cut(name, key, t, length)
            y /= np.abs(y).max()
            if name == "shot":
                y = body(y, -14.2)
            y *= 10 ** ((peak + sum(trim)) / 20)
            index.setdefault(name, []).append([round(at / SR, 4), round(len(y) / SR, 4)])
            sheet += [y, np.zeros(2 * PAD)]
            at += len(y) + 2 * PAD
    pcm = np.concatenate(sheet[:-1] + [np.zeros(PAD)]).astype(np.float32)
    subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1",
                    os.path.join(HERE, "gun.mp3")], input=pcm.tobytes(), check=True)
    with open(os.path.join(HERE, "gun.json"), "w") as f:
        f.write("{\n" + ",\n".join('  "%s": %s' % (k, json.dumps(v)) for k, v in index.items()) + "\n}\n")


if __name__ == "__main__":
    main()
