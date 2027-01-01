#!/usr/bin/env python3
"""Builds hits.mp3, hits.json, measurements.txt and CREDITS.txt from originals/
(needs numpy and /usr/bin/ffmpeg).
Run:  python3 -I make.py
The originals are only ever read by ffmpeg. pages.json holds what each sound's own
page said on the day it was fetched: who made it, its title and its licence."""
import json, os, subprocess, sys
from urllib.parse import quote

sys.path[:0] = [p for p in ("/tmp/spire-libs",) if os.path.isdir(p)]
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "originals")
FF = "/usr/bin/ffmpeg"
SR = 44100
PAD = int(0.06 * SR)  # silence on each side of a take
ZERO = "http://creativecommons.org/publicdomain/zero/1.0/"

# name: (loudness of the first 90 ms in dB, low cut in Hz, [take, ...])
# A take is a list of layers: (Freesound number, time of the sound in it, length, dB, delay).
# The first layer is the blow itself, later ones are what comes down after it.
GROUPS = {
    # ---- a bullet meets a wall
    "hit.stone": (-19, 90, [
        [(567701, 1.56, .3), (569745, 1.19, .6, -13, .05)],
        [(77465, 25.69, .25), (179341, .45, .5, -16, .04)],
        [(179365, 4.39, .3), (569745, 1.59, .6, -13, .05)],
        [(567701, 12.40, .3), (569745, 2.71, .4, -13, .06)],
        [(179365, 10.05, .3), (179341, 2.36, .45, -17, .05)]]),
    "hit.brick": (-20, 90, [
        [(706979, .99, .3), (569745, .6, .4, -15, .05)],
        [(593473, .27, .16), (593473, .42, .4, -13, .06)],
        [(735273, 15.30, .3), (593473, .42, .4, -14, .05)],
        [(735273, 5.11, .3), (569745, .8, .4, -15, .05)]]),
    "hit.plaster": (-21, 170, [
        [(827432, 16.06, .3), (77465, 61.63, .08, -5), (179341, 9.93, .45, -14, .05)],
        [(827432, 12.75, .3), (735273, 19.11, .08, -6), (569745, 1.19, .6, -12, .05)],
        [(827432, 9.63, .3), (77465, 61.63, .08, -6), (179341, 11.34, .5, -15, .04)]]),
    "hit.wood": (-20, 90, [
        [(319226, .17, .22), (628398, 18.36, .14, -13, .015)],
        [(319227, .06, .3), (873248, 4.75, .15, -15, .01)],
        [(706978, 4.46, .28)],
        [(767326, 4.44, .22), (628398, 7.19, .2, -14, .02)],
        [(319228, .09, .22), (873248, 11.54, .25, -16, .015)]]),
    "hit.tin": (-18, 110, [
        [(547979, 15.46, .45)], [(262516, 0, .25)], [(806649, 31.18, .45)],
        [(829242, 41.42, .37)], [(547979, 1.78, .48)]]),
    "hit.iron": (-18, 90, [
        [(182263, 4.47, .5)], [(182263, 10.56, .42)], [(182263, 12.41, .55)], [(182263, 7.29, .4)]]),
    "hit.thick": (-20, 90, [[(784156, 0, .22)], [(386129, 0, .6)], [(182263, 2.45, .45)]]),
    "hit.glass": (-19, 110, [
        [(669721, .5, .32), (390735, .15, .3, -12, .09)],
        [(418194, 0, .25), (390731, .24, .4, -13, .1)],
        [(336425, 0, .42)]]),
    "hit.cloth": (-28, 90, [[(486396, 4, .2)], [(486396, 7, .2)], [(486396, 8, .22), (764888, 2.56, .3, -14, .01)]]),
    "hit.paper": (-25, 110, [[(855035, 23.75, .25)], [(855035, 3.42, .2)], [(855035, 27.5, .18)]]),
    "hit.water": (-21, 90, [[(675947, 4.22, .45)], [(675947, 6.89, .5)], [(675947, 8.58, .35)], [(675947, 11.09, .45)]]),
    # ---- wood gives way
    "wood.break": (-19, 80, [[(66777, .04, .6)], [(66778, 0, .3)], [(66779, .01, .7)], [(66780, .01, .5)]]),
    "wood.snap": (-22, 90, [[(873248, 4.75, .25)], [(873248, 13.11, .6)], [(628398, 7.19, .25)], [(628398, 14.53, .4)], [(400645, 58.31, .16)], [(400645, 60.78, .2)]]),
    "crate.break": (-17, 70, [
        [(241601, 0, 1.5), (589866, .67, .6, -9, .35)],
        [(66779, .01, .7), (66777, .04, .5, -3, .14), (589866, 5.36, .5, -5, .4)]]),
    "barrel.break": (-16, 60, [
        [(66772, .05, .95), (349273, .62, .44, -7, .5)],
        [(66772, .05, .95), (66780, .01, .5, -4, .1), (478238, 3.17, .5, -7, .45)]]),
    "hoop": (-20, 150, [[(453341, .14, .85)], [(453341, 9.73, .8)], [(453341, 16.35, .75)]]),
    # ---- what lies about knocks
    "wood.knock": (-27, 110, [[(589866, 2.90, .2)], [(589866, 8.46, .16)], [(589866, 10.77, .16)], [(186909, .24, .12)], [(186909, 6.64, .14)], [(349273, .45, .22)], [(511942, 2.79, .4)]]),
    "crate.knock": (-23, 60, [[(675975, 1.37, .32)], [(675975, 18.58, .36)], [(675975, 30.98, .32)]]),
    "iron.knock": (-28, 150, [[(188206, 29.24, .34)], [(188206, 31.74, .24)], [(816513, 2.10, .4)], [(399368, .47, .3)]]),
    # ---- glass and lamps
    "glass.fall": (-18, 110, [[(758207, .06, 1.1)], [(613879, .25, 1.5)], [(336425, 0, 1.9)]]),
    "lamp.burst": (-17, 110, [
        [(126465, 1.00, .95)],
        [(558969, 0, .8)],
        [(669721, .5, .32), (336425, .76, .9, -9, .12)]]),
    "bulb.pop": (-21, 110, [[(167695, .71, .3)], [(438320, 13.57, .4)], [(438320, 11.13, .36)]]),
    "crackle": (-30, 200, [[(396470, 3.16, 1.6)], [(396470, 7.95, .8)], [(449719, 44.27, .7)]]),
    # ---- small pieces come down
    "bit.glass": (-33, 200, [[(390731, .24, .35)], [(390732, .14, .5)], [(390735, .15, .35)], [(447673, 0, .16)], [(336425, 3.01, .18)]]),
    "bit.stone": (-37, 200, [[(569745, .36, .16)], [(569745, .6, .2)], [(569745, 2.71, .26)]]),
    "bit.wood": (-37, 200, [[(186909, .47, .1)], [(186909, 6.88, .12)], [(186909, 7.86, .1)]]),
    "bit.iron": (-36, 200, [[(399368, .57, .2)], [(816513, 2.56, .3)]]),
}
LONG = {"crackle", "glass.fall"}  # these die away slowly
cache, taken = {}, {}


def original(number):
    for f in sorted(os.listdir(SRC)):
        if f.startswith("%d_" % number):
            return os.path.join(SRC, f)
    raise SystemExit("missing original %d" % number)


def decode(number, low):
    if (number, low) not in cache:
        out = subprocess.run([FF, "-v", "error", "-i", original(number), "-af",
                              "aformat=channel_layouts=mono,highpass=f=%d" % low, "-ar", str(SR), "-ac", "1",
                              "-f", "f32le", "-"], capture_output=True, check=True).stdout
        cache[number, low] = np.frombuffer(out, np.float32).astype(np.float64)
    return cache[number, low]


def cut(name, low, number, at, length):
    """One sound from its first edge on, peak 1."""
    x, n = decode(number, low), int(length * SR)
    a = max(int((at - .03) * SR), 0)
    search = np.abs(x[a:a + n + int(.03 * SR)])
    first = a + int(np.argmax(search > .12 * search.max()))
    lead = int(.003 * SR)
    start = max(first - lead, 0)
    y = np.pad(x[start:start + n], (0, max(0, start + n - len(x)))).copy()
    head, foot = max(16, min(lead, first - start)), int(n * (.75 if name in LONG else .35))
    y[:head] *= np.linspace(0, 1, head)
    y[-foot:] *= np.cos(np.linspace(0, np.pi / 2, foot)) ** 2
    return y / np.abs(y).max()


def loud(y):
    """How loud the first 90 ms are, roughly as the ear has it: what lies low counts less."""
    z = y[:int(.09 * SR)]
    w = np.abs(np.fft.rfft(z, 8192)) ** 2
    f = np.fft.rfftfreq(8192, 1 / SR)
    return 10 * np.log10((w * (f ** 2 / (f ** 2 + 300 ** 2))).sum() / 8192 / len(z) * 2 + 1e-12)


def level(y, target):
    """To one loudness. A sharp peak that would stick out over -2 dB is rounded off, but no more than 9 dB."""
    top, drive = 10 ** (-2 / 20), 10 ** ((target - loud(y)) / 20)
    for _ in range(12):
        z = top * np.tanh(drive * y / top)
        drive *= 10 ** ((target - loud(z)) / 20)
        drive = min(drive, top * 10 ** (9 / 20) / np.abs(y).max())
    return top * np.tanh(drive * y / top)


def main():
    pages = json.load(open(os.path.join(HERE, "pages.json"), encoding="utf8"))
    sheet, index, at, told, uses = [np.zeros(PAD)], {}, PAD, [], {}
    for name, (peak, low, takes) in GROUPS.items():
        made = []
        for layers in takes:
            parts = []
            for number, t, length, *more in layers:
                gain, late = (more + [0, 0])[:2] if more else (0, 0)
                parts.append((int(late * SR), cut(name, low, number, t, length) * 10 ** (gain / 20)))
            y = np.zeros(max(o + len(p) for o, p in parts))
            for o, p in parts:
                y[o:o + len(p)] += p
            made.append(y / np.abs(y).max())
        made = [level(y, peak) for y in made]
        for k, (y, layers) in enumerate(zip(made, takes)):
            index.setdefault(name, []).append([round(at / SR, 4), round(len(y) / SR, 4)])
            told.append("%-13s %d  %5.2f s  peak %5.1f dB  loud %5.1f dB" % (name, k + 1, len(y) / SR, 20 * np.log10(np.abs(y).max()), loud(y)))
            for number, t, length, *more in layers:
                uses.setdefault(number, []).append("%s %d: %.3f -> %.3f" % (name, k + 1, t, at / SR + (more[1] if len(more) > 1 else 0)))
            sheet += [y, np.zeros(2 * PAD)]
            at += len(y) + 2 * PAD
    pcm = np.concatenate(sheet[:-1] + [np.zeros(PAD)]).astype(np.float32)
    subprocess.run([FF, "-v", "error", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-",
                    "-c:a", "libmp3lame", "-b:a", "96k", "-map_metadata", "-1",
                    os.path.join(HERE, "hits.mp3")], input=pcm.tobytes(), check=True)
    with open(os.path.join(HERE, "hits.json"), "w") as f:
        f.write("{\n" + ",\n".join('  "%s": %s' % (k, json.dumps(v)) for k, v in index.items()) + "\n}\n")
    with open(os.path.join(HERE, "measurements.txt"), "w") as f:
        f.write("\n".join(told) + "\n")
    lines = ["Lowtown | what breaks and what is hit", "",
             "Every recording is dedicated to the public domain under CC0 1.0",
             "https://creativecommons.org/publicdomain/zero/1.0/", "",
             "The only derived files are hits.mp3 and hits.json. make.py rebuilds them.",
             "All takes were trimmed, filtered, level matched, faded and converted to mono, and some",
             "were laid over one another. The files are Freesound's public MP3 previews. Each below:",
             "title, maker, page, file, then where it is used: its start in the original -> its start",
             "in hits.mp3, in seconds.", ""]
    for number in sorted(uses):
        p = pages[str(number)]
        if p["licence"] != [ZERO]:
            raise SystemExit("%d is not CC0: %s" % (number, p["licence"]))
        title = p["title"].removeprefix("Freesound - ").removesuffix(" by " + p["who"])
        lines += [title, "%s | CC0 1.0" % p["who"], "https://freesound.org/people/%s/sounds/%d/" % (quote(p["who"]), number),
                  os.path.basename(original(number)), "; ".join(uses[number]), ""]
    with open(os.path.join(HERE, "CREDITS.txt"), "w", encoding="utf8") as f:
        f.write("\n".join(lines))
    print("%d takes, %.1f s, %d KB, %d recordings" % (len(told), at / SR, os.path.getsize(os.path.join(HERE, "hits.mp3")) // 1024, len(uses)))


if __name__ == "__main__":
    main()
