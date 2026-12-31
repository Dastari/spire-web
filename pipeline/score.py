"""Last Register. Render the original four-minute mono score with numpy, scipy and ffmpeg."""
import os
from pathlib import Path
import subprocess
import re

import numpy as np
from scipy import signal

SR, BEAT = 32000, 60 / 64
TAU = 2 * np.pi
rng = np.random.default_rng(781)
mix = np.zeros(240 * SR)


def band(x, lo, hi):
    return signal.sosfilt(signal.butter(2, [lo, hi], fs=SR, btype="bandpass", output="sos"), x)


def place(beat, x, level):
    start = round(beat * SR * BEAT)
    n = min(len(mix) - start, len(x))
    mix[start:start + n] += x[:n] * level


def play(voice, key, beat, duration, level):
    t = np.arange(round(duration * BEAT * SR)) / SR
    hz = 440 * 2 ** ((key - 69) / 12)
    flutter = np.sin(TAU * rng.uniform(4.4, 5.5) * t) * (1 - np.exp(-3 * t))
    angle = TAU * hz * t
    if voice == "piano":
        # Felt hammers, paired strings and a little inharmonicity. High
        # partials die away first, leaving space between the attacks.
        x = np.zeros_like(t)
        for h, weight in enumerate((1, 0.41, 0.19, 0.08, 0.043, 0.021), 1):
            p = angle * h * np.sqrt(1 + 0.00016 * h * h)
            x += weight * np.sin(p) * np.cos(0.0014 * p) * np.exp(-(0.98 + 0.45 * h) * t)
        x *= 1 - np.exp(-28 * t)
    elif voice == "bass":
        p = angle + 0.31 * (1 - np.exp(-36 * t))
        x = sum(np.sin(h * p) * np.exp(-(1.25 + 0.46 * h) * t) / h for h in range(1, 9))
        x += band(rng.normal(size=t.size), 380, 1900) * np.exp(-51 * t) * 0.42
    elif voice == "bars":
        x = (np.sin(angle) + 0.29 * np.sin(4.016 * angle) * np.exp(-6 * t)
             + 0.11 * np.sin(9.92 * angle) * np.exp(-15 * t))
        x *= np.exp(-1.4 * t) * (0.84 + 0.16 * np.cos(TAU * 4 * t))
    elif voice == "brush":
        x = band(rng.normal(size=t.size), 1100, 7400)
        x *= np.sin(np.pi * t / t[-1]) ** 2 * (0.6 + 0.4 * t / t[-1])
    else:
        # A shallow scoop into each sustained note. The mute favours the
        # upper partials while the stopped reed suppresses even harmonics.
        p = angle + hz * (0.0014 * flutter + 0.007 * np.exp(-14 * t))
        weights = ([1, 0.09, 0.46, 0.07, 0.21, 0.04, 0.09] if voice == "reed"
                   else [0.52, 0.67, 0.46, 0.44, 0.31, 0.24, 0.16, 0.11, 0.06])
        x = sum(a * np.sin((i + 1) * p) * (1 - np.exp(-(28 + 6 * i) * t))
                for i, a in enumerate(weights))
        x += band(rng.normal(size=t.size), 1250, 4400) * 0.05
        x *= (1 - np.exp(-19 * t)) * np.minimum(1, (t[-1] - t) / 0.19) * (1 + 0.07 * flutter)
        x *= np.maximum(0, np.sin(np.pi * t / t[-1])) ** 0.55
    x *= np.minimum(1, t / 0.035) * np.minimum(1, (t[-1] - t) / 0.085)
    place(beat, x, level)


# Bass and three notes for the pianist's right hand.
chords = {
    "Dm9": (38, 53, 60, 64), "Dm6": (38, 53, 57, 59),
    "Gm9": (31, 53, 58, 62), "A7b9": (33, 55, 58, 61),
    "DmM7": (38, 53, 57, 61), "Em7b5": (40, 55, 58, 62),
    "Bbm6": (34, 53, 55, 61), "Cm9": (36, 51, 58, 62),
    "CmM7": (36, 51, 55, 59), "Gm6": (31, 52, 58, 62),
    "Ebdim": (39, 54, 57, 60), "D7b9": (38, 54, 60, 63),
    "GmM7": (31, 54, 58, 62), "A7alt": (33, 55, 61, 65),
}

# Ten short cues. Each starts on its own beat, with chord changes four
# beats apart. The melody entries give onset, pitch and duration in beats.
cues = [
    (2, "mute", "DmM7 Dm9 Gm6 A7alt",
     [(1.4, 65, 1.55), (3.4, 64, 0.65), (4.4, 60, 1.7), (9.1, 58, 1.1), (13, 57, 1.5)]),
    (26, "piano", "Dm6 Ebdim DmM7",
     [(1.6, 59, 1.5), (4.7, 60, 1.5), (7.3, 54, 0.8), (9.1, 53, 1.9)]),
    (49, "reed", "CmM7 Cm9 D7b9 GmM7",
     [(1.7, 63, 1.5), (4.5, 62, 1.2), (8.4, 60, 0.65), (9.3, 57, 1.15), (13, 54, 1.6)]),
    (78, "bars", "Em7b5 A7b9 Dm6",
     [(2.3, 62, 1.6), (5.5, 58, 1.9), (9.1, 57, 2)]),
    (99, "mute", "GmM7 Gm9 D7b9 Gm6",
     [(2, 62, 1.3), (4.7, 58, 1.5), (8, 57, 0.6), (9.1, 54, 1.25), (13.2, 55, 1.25)]),
    (128, "piano", "Bbm6 A7b9",
     [(1.2, 61, 1.6), (3.4, 58, 1.2), (5.8, 55, 1.7)]),
    (147, "reed", "DmM7 Dm9 Gm6 Em7b5 A7alt",
     [(1.5, 57, 1.1), (3, 61, 0.7), (4.6, 60, 1.5), (9.9, 58, 1.25),
      (12.3, 55, 1.2), (17.1, 53, 1.55)]),
    (178, "piano", "Dm6 Bbm6 GmM7",
     [(1.6, 65, 1.5), (4.9, 61, 1.7), (6.7, 58, 1.2), (9.5, 54, 1.9)]),
    (203, "mute", "Cm9 CmM7 Ebdim A7b9",
     [(1.7, 62, 1.3), (4.7, 59, 1.6), (9, 60, 1.35), (13.4, 58, 1.4)]),
    (231, "piano", "DmM7 Dm9 A7alt Dm6",
     [(1.4, 65, 1.8), (3.4, 64, 1.2), (5, 60, 1.9), (9.4, 57, 1.6), (13, 53, 2.3)]),
]


def arrange():
    levels = {"piano": 0.13, "bars": 0.091, "reed": 0.061, "mute": 0.043}
    for index, (start, voice, changes, line) in enumerate(cues):
        for bar, name in enumerate(changes.split()):
            beat = start + bar * 4
            root, *notes = chords[name]
            if bar % 2 == 0 or voice == "mute":
                play("bass", root, beat, 1.55, 0.17)
            delay = rng.uniform(0.11, 0.34) if bar % 2 == 0 else rng.uniform(0.5, 1.1)
            for i, key in enumerate(notes):
                play("piano", key, beat + delay + 0.043 * i, 2.2, rng.uniform(0.057, 0.079))
            if index in (1, 4, 6, 8) and bar % 2 == 0:
                play("brush", 0, beat + 2.45, 0.72, 0.009)
        for off, key, duration in line:
            play(voice, key, start + off, duration, levels[voice] * rng.uniform(0.82, 1.06))
    t = np.arange(3 * SR) / SR
    room = band(rng.normal(size=t.size), 150, 3600) * np.exp(-2.5 * t)
    room[t < 0.047] = 0
    mix[:] += signal.oaconvolve(mix, room / np.linalg.norm(room))[:mix.size] * 0.31
    mix[:] = np.tanh(1.32 * mix)
    # A breath between movements also covers codec priming at the loop point.
    for edge in (mix, mix[::-1]):
        edge[:SR] *= np.clip((np.arange(SR) / SR - 0.09) / 0.91, 0, 1) ** 2


def wireless():
    """A worn 78 played through a small valve radio in the next room."""
    # The needle wanders slowly. The tiny faster motion is motor flutter.
    time = np.arange(mix.size) / SR
    drift = 0.00044 * np.sin(TAU * 1.3 * time) + 0.000037 * np.sin(TAU * 7.4 * time)
    mix[:] = np.interp(time + drift, time, mix)
    # Surface hiss breathes with the turntable. A sparse dust layer and
    # occasional larger scratches go through the pickup with the music.
    groove = rng.normal(size=mix.size)
    groove *= 0.003 + 0.0007 * np.sin(TAU * 1.3 * time)
    for rate, amplitude in ((16, 0.064), (1.6, 0.155)):
        marks = rng.integers(0, mix.size, round(240 * rate))
        groove[marks] += amplitude * rng.uniform(-1, 1, len(marks))
    mix[:] = np.tanh(1.55 * mix + groove)
    # A narrow IF passband, valve compression, and a paper cone resonance.
    carrier = band(mix, 245, 3130)
    carrier += 0.45 * band(carrier, 740, 1460)
    carrier += 0.004 * band(rng.normal(size=mix.size), 470, 3200)
    mix[:] = band(np.tanh(2.25 * carrier), 230, 3150)
    # Across the alley: little direct sound reaches the listener. Reflections
    # from brick lose more treble on each return, including the needle noise.
    speaker = band(mix, 185, 1580)
    mix[:] = 0.35 * speaker
    for delay, gain, cutoff in ((0.042, 0.27, 1350), (0.093, 0.21, 980), (0.163, 0.14, 760)):
        n = round(delay * SR)
        mix[n:] += gain * band(speaker[:-n], 175, cutoff)
    t = np.arange(2 * SR) / SR
    tail = band(rng.normal(size=t.size), 170, 1140) * np.exp(-3.7 * t)
    tail *= np.clip((t - 0.055) / 0.1, 0, 1)
    mix[:] += 0.18 * signal.oaconvolve(speaker, tail / np.linalg.norm(tail))[:mix.size]
    # Avoid a click where the uncorrelated static wraps. The groove noise
    # continues through the longer musical breath between movements.
    fade = np.sin(np.linspace(0, np.pi / 2, SR // 80)) ** 2
    for edge in (mix, mix[::-1]):
        edge[:len(fade)] *= fade


def render():
    arrange()
    wireless()
    folder = Path(os.environ.get("SPIRE_OUT") or Path(__file__).resolve().parents[1] / "site/data")
    folder.mkdir(parents=True, exist_ok=True)
    target = folder / "register.mp3"
    cmd = ["ffmpeg", "-hide_banner", "-y", "-f", "f32le", "-ar", str(SR), "-ac", "1", "-i", "-"]
    raw = mix.astype("<f4").tobytes()
    check = subprocess.run(cmd + ["-af", "ebur128=peak=true", "-f", "null", "-"],
                           input=raw, capture_output=True, check=True).stderr.decode()
    loudness = float(re.findall(r"I:\s+(-?[\d.]+) LUFS", check)[-1])
    peak = float(re.findall(r"Peak:\s+(-?[\d.]+) dBFS", check)[-1])
    gain = min(-29.5 - loudness, -2.5 - peak)
    subprocess.run(cmd + ["-loglevel", "error", "-af", f"volume={gain}dB", "-b:a", "80k", str(target)],
                   input=raw, check=True)
    print(target, target.stat().st_size)


if __name__ == "__main__":
    render()
