"""Paints the sheets: what each metal, the wood and the card look like, where
they are worn, and what is stamped into them. Colours are linear light."""
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import gaussian_filter

from noise import fbm, mix, noise, step

DEEP = 0.4  # millimetres of height for half the range of the height picture
FONT = "/usr/share/fonts/truetype/lato/Lato-Bold.ttf"
c = lambda *a: np.array(a, np.float32)
STEEL, BROWN = c(0.50, 0.485, 0.46), c(0.150, 0.100, 0.060)

# places that hands, sling and holster rub: x, y, z, radius, how much
RUBBED = [(-81, 6.9, 22, 9, .35), (-81, 6.9, -22, 9, .35), (-0, 0, 0, 12, .40), (-221.7, -33, -18, 7, .55), (-188, -55, 0, 13, .30), (-156, -21.5, -17, 6, .45), (-70, 29, 13, 8, .35), (-70, 29, -13, 8, .35),
          (-22, -44, 12, 16, .30), (-22, -44, -12, 16, .30), (-8, 14, 0, 14, .28), (-250, 20, 15, 12, .28), (-250, 20, -15, 12, .28), (-267, 0, 14, 8, .28), (-267, 0, -14, 8, .28), (-215, 28, 0, 9, .28), (-163, -67, 0, 12, .30), (-61, -11, 15, 6, .35), (-61, -11, -15, 6, .35)]


def glyphs(text, height, spread=0.0):
    """Text as a soft field: positive inside, in millimetres, at 24 to the mm."""
    k = 24
    f = ImageFont.truetype(FONT, int(height * k * 1.38))
    l, t, r, b = f.getbbox(text)
    im = Image.new("L", (r - l + 2 * k, b - t + 2 * k), 0)
    ImageDraw.Draw(im).text((k - l, k - t), text, 255, font=f)
    a = np.asarray(im, np.float32) / 255
    from scipy.ndimage import distance_transform_edt as edt
    return (edt(a > 0.5) - edt(a <= 0.5)) / k + spread, k


def diamond(w, h):
    k = 24
    y, x = np.mgrid[-h / 2 - 1:h / 2 + 1:1 / k, -w / 2 - 1:w / 2 + 1:1 / k]
    return (1 - np.abs(x) / (w / 2) - np.abs(y) / (h / 2)).astype(np.float32) * h / 2, k


def look(field, x, y, angle=0.0, flip=False):
    """Read a field at places given from its middle."""
    f, k = field
    a = np.radians(angle)
    u, v = x * np.cos(a) + y * np.sin(a), -x * np.sin(a) + y * np.cos(a)
    if flip:
        u = -u
    i, j = f.shape[0] / 2 - v * k, f.shape[1] / 2 + u * k
    from scipy.ndimage import map_coordinates
    return map_coordinates(f, [i, j], order=1, mode="constant", cval=-9)


class Sheet:
    def __init__(self, size, k, patches, part, pid, xs, ys, full, pos, nor, ao, edge):
        self.__dict__.update(size=size, k=k, patches=patches, part=part, pid=pid, xs=xs, ys=ys, full=full, pos=pos, nor=nor, ao=ao, edge=edge)
        self.mat = np.array([p.mat for p in patches])[pid]
        self.name = np.array([p.name for p in patches])
        self.shade = np.ones(len(pos), np.float32)
        self.scratch = self.scratches()

    def scratches(self):
        rng = np.random.default_rng(5)
        im = Image.new("F", (self.size, self.size), 0)
        d = ImageDraw.Draw(im)
        for i, p in enumerate(self.patches):
            lo, hi = p.px.min(0), p.px.max(0)
            area = float(np.prod((hi - lo) / self.k))
            rate = {"blued": 0.022, "milled": 0.012, "mag": 0.016, "wire": 0.02, "barrel": 0.02, "bright": 0.03, "wood": 0.006, "brass": 0.02, "copper": 0.03, "card": 0.0}.get(p.mat, 0.01)
            for _ in range(rng.poisson(area * rate)):
                a = lo + rng.random(2) * (hi - lo)
                long = rng.pareto(1.6) * 2.0 + 1.0
                t = rng.normal(0, 0.35) + (np.pi / 2 if p.mat in ("mag", "wire") and rng.random() < 0.75 else 0) + (rng.random() * 3.1 if rng.random() < 0.3 else 0)
                b = a + np.array([np.cos(t), np.sin(t)]) * min(long, 28) * self.k
                bow = (a + b) / 2 + rng.normal(0, 0.03, 2) * min(long, 28) * self.k
                pts = [np.clip(q, lo, hi) for q in (a, (a + bow) / 2 * 0.5 + bow * 0.5, bow, (b + bow) / 2, b)]
                d.line([tuple(q) for q in pts], fill=float(rng.random() ** 1.6), width=1)
        a = np.asarray(im)
        return (0.65 * a + 0.35 * gaussian_filter(a, 0.7))[self.full]

    def on(self, *names):
        """Pixels of patches whose name starts so."""
        ok = np.array([any(n.startswith(q) for q in names) for n in self.name])
        return ok[self.pid]

    def paint(self):
        n = len(self.pos)
        P = self.pos
        colour, rough, metal, height = np.zeros((n, 3), np.float32), np.full(n, 0.5, np.float32), np.zeros(n, np.float32), np.zeros(n, np.float32)
        rub = np.zeros(n, np.float32)
        gun = self.part[self.pid] == "gun"
        for x, y, z, r, a in RUBBED:
            rub = np.maximum(rub, a * np.exp(-((P - c(x, y, z)) ** 2).sum(1) / (r * r)))
        rub *= gun
        big, mid, fine = fbm(P * 0.055, 4, 1), fbm(P * 0.35, 4, 9), fbm(P * 1.9, 3, 21)
        long = fbm(P * c(0.035, 0.42, 0.42), 4, 33)  # smears along the barrel
        dirt = step(0.62, 0.2, self.ao) * (0.55 + 0.45 * mid)
        for m in np.unique(self.mat):
            k = self.mat == m
            out = getattr(self, m)(k, P[k], self.nor[k], self.edge[k], rub[k], big[k], mid[k], fine[k], long[k], self.scratch[k], dirt[k])
            colour[k], rough[k], metal[k], height[k] = out
        self.stamps(colour, rough, metal, height)
        return np.clip(colour, 0, 1), np.clip(rough, 0.04, 1), np.clip(metal, 0, 1), height

    def coat(self, base, bare, edge, rub, big, mid, fine, scratch, rough, bare_rough, ease=0.0, brown=1.0):
        """An oxide or paint over steel. Goes brown where it thins, then bright."""
        w = edge * 1.25 + rub * 1.5 + (mid - 0.5) * 0.75 + (fine - 0.5) * 0.35 + (big - 0.5) * 0.4 + ease
        thin = step(0.34, 0.78, w)
        bright = np.maximum(step(0.66, 1.02, w), step(0.45, 0.95, scratch) * 0.75)
        col = mix(mix(base, BROWN * brown + base * (1 - brown), thin * 0.75), bare, bright)
        r = mix(rough + (fine - 0.5) * 0.12 + (mid - 0.5) * 0.10, bare_rough, bright)
        h = -0.012 * bright - 0.02 * step(0.4, 1, scratch) + (fine - 0.5) * 0.010
        return col, r - thin * 0.05, bright, h

    # ---- metals of the gun
    def blued(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.050, 0.058, 0.079), c(0.080, 0.084, 0.099), big[:, None] * 1.0)
        # the blue has gone to straw and brown in streaks along the sides
        straw = step(0.52, 0.74, long * 0.75 + mid * 0.25) * 0.8
        base = mix(base, c(0.150, 0.112, 0.066), straw * 0.45)
        col, r, b, h = self.coat(base, STEEL, edge, rub, big, mid, fine, scratch, 0.36, 0.30)
        r = r - straw * 0.03 + dirt * 0.28
        col = mix(col, c(0.012, 0.010, 0.008), dirt * 0.75)
        return col, r, 0.95 - dirt * 0.55, h + (mid - 0.5) * 0.02

    def milled(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.056, 0.058, 0.066), c(0.100, 0.086, 0.074), step(0.35, 0.7, big * 0.6 + long * 0.4))
        col, r, b, h = self.coat(base, STEEL, edge, rub, big, mid, fine, scratch, 0.44, 0.30, -0.05)
        line = noise(P * c(0.05, 3.1, 0.4), 77)
        col = mix(col, c(0.012, 0.010, 0.008), dirt * 0.8)
        return col * (0.86 + 0.28 * line[:, None]), r + dirt * 0.3 + (line - 0.5) * 0.12, 0.95 - dirt * 0.55, h + (line - 0.5) * 0.022

    def inside(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        o = np.ones(len(P), np.float32)
        return np.outer(0.6 + 0.8 * mid, c(0.016, 0.015, 0.015)), 0.52 + 0.2 * fine, o * 0.7, o * 0

    def pin(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.115, 0.110, 0.108), c(0.20, 0.185, 0.165), mid)
        col, r, b, h = self.coat(base, STEEL, edge, rub, big, mid, fine, scratch, 0.36, 0.26, 0.05)
        return mix(col, c(0.015, 0.012, 0.010), dirt * 0.8), r + dirt * 0.3, 0.97 - dirt * 0.5, h

    def barrel(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.044, 0.046, 0.052), c(0.066, 0.063, 0.064), big)
        hot = step(-26, -2, P[:, 0]) * (0.4 + 0.6 * mid)  # soot and heat near the muzzle
        col, r, b, h = self.coat(base, STEEL, edge, rub, big, mid, fine, scratch, 0.40, 0.28, -0.04)
        col = mix(col, c(0.055, 0.038, 0.030), hot * 0.5)
        return mix(col, c(0.010, 0.009, 0.009), dirt * 0.6), r + 0.12 * hot + dirt * 0.25, 0.9 - dirt * 0.4, h

    def bore(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        deep = step(0, -16, P[:, 0]) * (P[:, 0] > -40)
        return mix(c(0.20, 0.19, 0.18), c(0.008, 0.008, 0.008), deep) * (0.6 + 0.6 * mid)[:, None], 0.30 + 0.2 * mid, np.full(len(P), 0.9, np.float32), 0 * mid

    def wire(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.046, 0.048, 0.055), c(0.072, 0.069, 0.069), big)
        col, r, b, h = self.coat(base, STEEL, edge * 0.8, rub, big, mid, fine, scratch, 0.38, 0.28, -0.02)
        return mix(col, c(0.012, 0.010, 0.009), dirt * 0.6), r + dirt * 0.25, 0.93 - dirt * 0.4, h

    def bright(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.40, 0.385, 0.365), c(0.52, 0.51, 0.495), mid)
        smear = step(0.5, 0.75, long)
        col = mix(base, c(0.16, 0.12, 0.085), smear * 0.55 + dirt * 0.4)
        return col, 0.30 + 0.10 * (fine - 0.5) + smear * 0.12 + dirt * 0.2 - edge * 0.05, np.full(len(P), 0.98, np.float32), -0.02 * step(0.4, 1, scratch) + (fine - 0.5) * 0.006

    def spring(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        coil = 0.5 + 0.5 * np.cos(P[:, 0] * 2 * np.pi / 2.1 + np.arctan2(P[:, 1] - 13.4, np.abs(P[:, 2]) - 9.8))
        return np.outer(0.25 + coil, c(0.17, 0.145, 0.115)), 0.36 + 0.2 * (1 - coil), np.full(len(P), 0.9, np.float32), (coil - 0.5) * 0.6

    # ---- wood
    def wood(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        """Beech, sawn along the grip, stained and thickly varnished."""
        bend = fbm(P * c(0.03, 0.012, 0.03), 3, 51)
        q = P + (np.stack([bend, 0 * bend, bend], 1) - 0.5) * 16
        rings = q[:, 0] * 0.62 + q[:, 2] * 0.34 + q[:, 1] * 0.10 + (mid - 0.5) * 0.5
        ring = 0.5 + 0.5 * np.sin(rings * 2.3 + 2.2 * noise(q * 0.12, 7))
        grain = fbm(q * c(1.8, 0.055, 1.8), 4, 61)
        ray = step(0.68, 0.80, noise(P * c(0.55, 0.30, 2.6), 71)) * np.abs(N[:, 2])
        dark, pale = c(0.068, 0.031, 0.0110), c(0.240, 0.126, 0.044)
        t = np.clip(0.18 + 0.42 * ring + 0.75 * (grain - 0.35) + 0.25 * (big - 0.5), 0, 1)
        col = mix(dark, pale, t)
        col = mix(col, c(0.165, 0.078, 0.022), ray * 0.4)
        pore = step(0.70, 0.86, noise(q * c(3.4, 0.16, 3.4), 81))
        col = col * (1 - 0.45 * pore[:, None])
        # hands have darkened the waist and rubbed the edges pale
        hold = np.exp(-((P[:, 1] + 78) / 26) ** 2) * step(0.35, 0.7, big)
        col = mix(col, col * c(0.55, 0.48, 0.42), hold * 0.55 + dirt * 0.8)
        chip = step(0.70, 0.98, edge * 1.0 + (mid - 0.5) * 0.9 + (P[:, 1] < -119) * 0.18)
        col = mix(col, c(0.36, 0.205, 0.085), chip * 0.7)
        r = 0.42 + 0.2 * (grain - 0.5) + chip * 0.25 + dirt * 0.2
        h = -0.03 * pore + (grain - 0.5) * 0.03 - chip * 0.05 - 0.03 * step(0.4, 1, scratch)
        return col, r, 0 * r, h

    # ---- magazines and cartridges
    def mag(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        base = mix(c(0.058, 0.061, 0.066), c(0.108, 0.107, 0.104), fine * 0.65 + big * 0.35)
        low = step(-95, -125, P[:, 1]) * 0.08
        col, r, b, h = self.coat(base, c(0.42, 0.41, 0.39), edge * 1.1, rub, big, mid, fine, scratch * 0.9, 0.58, 0.34, low, 0.6)
        col = mix(col, c(0.014, 0.012, 0.010), dirt * 0.7)
        return col, r + dirt * 0.2, 0.85 - dirt * 0.4, h + (fine - 0.5) * 0.022

    def brass(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        spent = np.array([w == "case" for w in self.part])[self.pid[k]]
        base = mix(c(0.72, 0.50, 0.190), c(0.80, 0.585, 0.260), mid)
        spots = step(0.60, 0.80, fbm(P * 0.6, 4, 91)) * 0.4
        col = mix(base, c(0.36, 0.205, 0.075), spots * 0.7)
        soot = spent * step(8, 17.3, P[:, 0]) * step(0.25, 0.75, mid * 0.6 + step(9, 17, P[:, 0]) * 0.55)
        col = mix(col, c(0.045, 0.036, 0.028), soot * 0.72)
        r = 0.24 + 0.10 * (fine - 0.5) + 0.12 * spots + 0.28 * soot + 0.10 * spent
        line = noise(P * c(2.6, 0.2, 0.2), 95)
        return mix(col, c(0.05, 0.03, 0.012), dirt * 0.6), r + dirt * 0.2, 1 - soot * 0.35, (line - 0.5) * 0.008 - 0.02 * step(0.45, 1, scratch)

    def copper(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        col = mix(c(0.66, 0.330, 0.185), c(0.76, 0.430, 0.265), mid)
        spots = step(0.58, 0.8, fbm(P * 0.5, 4, 97)) * 0.5
        return mix(col, c(0.26, 0.115, 0.060), spots * 0.55 + dirt * 0.4), 0.27 + 0.12 * (fine - 0.5) + 0.1 * spots, np.ones(len(P), np.float32), -0.02 * step(0.45, 1, scratch)

    def primer(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        col = mix(c(0.58, 0.47, 0.27), c(0.66, 0.56, 0.36), mid)
        return mix(col, c(0.05, 0.04, 0.03), dirt * 0.7), 0.26 + 0.1 * fine, np.ones(len(P), np.float32), (fine - 0.5) * 0.004

    def soot(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        deep = step(17, 4, P[:, 0])
        return mix(c(0.12, 0.085, 0.045), c(0.012, 0.010, 0.009), np.clip(deep * 1.2 + (mid - 0.5) * 0.5, 0, 1)), 0.6 + 0.25 * mid, np.full(len(P), 0.4, np.float32), (fine - 0.5) * 0.02

    def card(self, k, P, N, edge, rub, big, mid, fine, long, scratch, dirt):
        fibre = fbm(P * c(1.1, 1.1, 1.1) * 1.6, 3, 101)
        col = mix(c(0.235, 0.195, 0.140), c(0.31, 0.262, 0.192), fibre)
        worn = step(0.45, 0.95, edge * 0.9 + (mid - 0.5) * 0.9)
        col = mix(col, c(0.42, 0.37, 0.29), worn * 0.6)
        stain = step(0.62, 0.75, big) * 0.35
        return mix(col, col * c(0.62, 0.55, 0.46), stain), 0.82 + 0.1 * (fine - 0.5), 0 * mid, (fibre - 0.5) * 0.05 - worn * 0.03

    # ---- letters and figures
    def cut(self, colour, rough, metal, height, k, d, deep, fill=None, worn=0.5, soft=0.14):
        """Press a field into the pixels k; `fill` is the paint left in it."""
        a = step(-soft, soft * 0.6, d)
        if deep:
            height[k] -= deep * a
            self.shade[k] *= 1 - 0.35 * a
        if fill is not None:
            left = a * step(worn - 0.25, worn + 0.15, fbm(self.pos[k] * 1.3, 3, 111) + 0.25)
            colour[k] = mix(colour[k], c(*fill), left)
            rough[k] = mix(rough[k], 0.7, left)
            metal[k] = metal[k] * (1 - left)

    def stamps(self, colour, rough, metal, height):
        P, N = self.pos, self.nor
        press = lambda *a, **q: self.cut(colour, rough, metal, height, *a, **q)
        bone = (0.52, 0.47, 0.38)
        if "gun" in self.part:
            k = np.flatnonzero(self.on("frame/lower face") & (P[:, 2] < -12) & (P[:, 0] < -200))
            x, y = -P[k, 0], P[k, 1]  # as seen from the left
            for text, at, tilt, fill in (("20", (209.3, -21.6), -40, bone), ("0", (217.9, -30.6), 0, bone), ("1", (232.2, -26.6), 28, bone)):
                press(k, look(glyphs(text, 3.7), x - at[0], y - at[1], tilt), 0.22, fill, 0.45)
            for at, tilt in (((213.6, -29.2), 58), ((238.6, -22.4), -38)):
                press(k, look(diamond(9.5, 2.3), x - at[0], y - at[1], tilt), 0.30)
            k = np.flatnonzero(self.on("frame/lower floor") & (P[:, 2] < 0))
            press(k, look(glyphs("4 0 7 1 9", 2.5), -P[k, 0] - 129.5, P[k, 1] + 21.6, -3), 0.14, bone, 0.62)
            k = np.flatnonzero(self.on("frame/flange face") & (P[:, 2] > 0))
            press(k, look(glyphs("4 0 7 1 9", 2.5), P[k, 0] + 136, P[k, 1] + 12.1), 0.14)
            k = np.flatnonzero(self.on("frame/lower face") & (P[:, 2] > 12))
            press(k, look(glyphs("7,65", 2.7), P[k, 0] + 237, P[k, 1] + 27), 0.16)
            for text, axis in (("75", 0), ("150", 1)):
                k = np.flatnonzero(self.on("rear sight/leaf face"))
                q = P[k] - c(-215.6, 21.6, 0)
                if axis == 0:  # upright leaf: read from behind
                    ok = (N[k, 0] < -0.8) & (q[:, 1] > -1)
                    press(k[ok], look(glyphs(text, 1.9), q[ok, 2] + 3.8, q[ok, 1] - 1.2), 0.10, bone, 0.4)
                else:
                    ok = N[k, 1] > 0.8
                    press(k[ok], look(glyphs(text, 1.9), q[ok, 2] + 3.8, q[ok, 0] * 1.0 - 1.4), 0.10, bone, 0.4)
        else:
            for w in ("round", "case"):
                k = np.flatnonzero((self.part[self.pid] == w) & self.on(w + "/case") & (N[:, 0] < -0.9) & (P[:, 0] < 0.02))
                r, a = np.hypot(P[k, 1], P[k, 2]), np.arctan2(P[k, 2], P[k, 1])
                d = np.full(len(k), -9.0)
                for text, at in (("7,65", 0.0), ("17", np.pi)):  # round the rim, tops outwards
                    b = (a - at + np.pi) % (2 * np.pi) - np.pi
                    d = np.maximum(d, look(glyphs(text, 1.05, 0.02), b * 3.25, r - 3.33))
                for at in (np.pi / 2, -np.pi / 2):
                    b = (a - at + np.pi) % (2 * np.pi) - np.pi
                    d = np.maximum(d, look(diamond(1.0, 1.0), b * 3.25, r - 3.33))
                press(k, d, 0.10, (0.06, 0.04, 0.02), 0.35, soft=0.06)
            red, ink, pale = (0.20, 0.022, 0.014), (0.018, 0.016, 0.014), (0.45, 0.40, 0.31)
            L, B, H = 98.0, 49.0, 29.5
            for name, u, v, wide, high in (("sleeve/sleeve top", 0, 2, L, B), ("sleeve/sleeve left", 0, 1, L, H), ("sleeve/sleeve right", 0, 1, L, H)):
                k = np.flatnonzero(self.on(name) & ~self.on(name + " inside"))
                x, y = P[k, 0], P[k, 2] if v == 2 else P[k, 1] - H / 2
                if name.endswith("left"):
                    x = -x
                if v == 2:
                    y = -y
                ink_on = lambda d, f, w=0.35: press(k, d, 0.0, f, w, soft=0.07)
                band = lambda x0, x1, y0, y1: np.minimum(np.minimum(x - x0, x1 - x), np.minimum(y - y0, y1 - y))
                if v == 2:
                    ink_on(band(-46, 46, 10.5, 21.5), red)
                    ink_on(look(glyphs("7,65 × 17", 7.4), x + 13, y - 16), pale)
                    ink_on(look(glyphs("50", 7.4), x - 36, y - 16), pale)
                    ink_on(np.maximum(band(-46, 46, 8.4, 9.0), band(-46, 46, -21.5, -20.9)), ink)
                    for i, t in enumerate(("4,75 g", "317 m/s")):
                        ink_on(look(glyphs(t, 3.4), x + 36 - i * 24, y + 0.5), ink)
                    ink_on(look(glyphs("71 — 4", 3.0), x - 36, y + 16.0), ink)
                    for i in range(5):  # a row of cartridges, drawn
                        q = x + 40 - i * 7.2
                        ink_on(np.maximum(band(-40 + i * 7.2 - 1.7, -40 + i * 7.2 + 1.7, -18.5, -11.5), 1.7 - np.hypot(q, (y + 11.5) * 0.75)) * (np.abs(q) < 3) - 9 * (np.abs(q) >= 3), ink)
                else:
                    ink_on(band(-46, 46, -1.5, 8.5), red)
                    ink_on(look(glyphs("7,65 × 17", 5.6), x + 18, y - 3.5), pale)
                    ink_on(look(glyphs("50", 5.6), x - 38, y - 3.5), pale)
