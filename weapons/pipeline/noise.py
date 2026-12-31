"""Smooth noise in space and small tools for painting. All repeatable."""
import numpy as np


def _hash(i, j, k, seed):
    h = (i * 374761393 + j * 668265263 + k * 2147483647 + seed * 144269) & 0xFFFFFFFF
    h = ((h ^ (h >> 13)) * 1274126177) & 0xFFFFFFFF
    return ((h ^ (h >> 16)) & 0xFFFFFF).astype(np.float32) / 0xFFFFFF


def noise(P, seed=0):
    """Value noise, 0 to 1. One unit is one cell."""
    f = np.floor(P)
    t = (P - f).astype(np.float32)
    t = t * t * (3 - 2 * t)
    i, j, k = (f[:, a].astype(np.int64) for a in range(3))
    out = np.zeros(len(P), np.float32)
    for a in (0, 1):
        for b in (0, 1):
            for c in (0, 1):
                w = (t[:, 0] if a else 1 - t[:, 0]) * (t[:, 1] if b else 1 - t[:, 1]) * (t[:, 2] if c else 1 - t[:, 2])
                out += w * _hash(i + a, j + b, k + c, seed)
    return out


def fbm(P, octaves=4, seed=0, fall=0.5):
    out, w, total = np.zeros(len(P), np.float32), 1.0, 0.0
    for o in range(octaves):
        out += w * noise(P * 2.03 ** o + 17.3 * o, seed + o)
        total += w
        w *= fall
    return out / total


def step(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def mix(a, b, t):
    """From a to b. Colours are rows of three; t may be one number for each."""
    a, b, t = np.asarray(a), np.asarray(b), np.asarray(t)
    if t.ndim == 1 and (a.shape[-1:] == (3,) or b.shape[-1:] == (3,)):
        t = t[:, None]
    return a * (1 - t) + b * t
