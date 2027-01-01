"""Pictures at half the width for telephones, which have little memory for them.

They take a quarter of the memory and of the download. The page asks for them
where a finger is the pointer, see `lean` in site/js/boot.js. Run it after a
picture has changed: mesh.py, sable.py and arms.py do not.

    python3 pipeline/small.py
"""

import gzip
import io
import json
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

from PIL import Image

import plan

site = Path(__file__).resolve().parents[1] / "site/data"
# Not a picture to look at but heights for every point, read one by one.
RAW = {"sculpt"}


def half(data, quality=88):
    im = Image.open(io.BytesIO(data))
    size = (im.width // 2, im.height // 2)
    # The channels are unrelated, so alpha must not weigh the colours.
    im = Image.merge(im.mode, [b.resize(size, Image.BOX) for b in im.split()])
    out = io.BytesIO()
    im.save(out, "WEBP", quality=quality, alpha_quality=95, method=6, exact=True, lossless=b"VP8L" in data[:64])
    return out.getvalue()


def body(data):
    """Her body, packed as in character/: a length, a plan, then the arrays one after the other."""
    raw = gzip.decompress(data)
    size = int.from_bytes(raw[:4], "little")
    pack, parts, at = json.loads(raw[4 : 4 + size]), [], 0
    for name, (kind, start, count) in pack["arrays"].items():
        width = int(kind[1])
        part = raw[4 + size + start :][: count * width]
        if name.startswith("image ") and name[6:] not in RAW:
            part = half(part)
            count = len(part)
            pack["images"][name[6:]] = [n // 2 for n in pack["images"][name[6:]]]
        pack["arrays"][name] = [kind, at, count]
        part += bytes(-len(part) % 8)
        parts.append(part)
        at += len(part)
    words = json.dumps(pack, separators=(",", ":")).encode()
    words += b" " * (-(4 + len(words)) % 8)
    return gzip.compress(len(words).to_bytes(4, "little") + words + b"".join(parts), 9, mtime=0)


def make(name):
    data = (site / name).read_bytes()
    (site / "small" / name).write_bytes(body(data) if name.endswith(".gz") else half(data))


if __name__ == "__main__":
    (site / "small").mkdir(exist_ok=True)
    names = [f.name for kind in ("surface-*.webp", "arms-*.webp", "sable-body.gz") for f in sorted(site.glob(kind))]
    for old in (site / "small").iterdir():
        if old.name not in names:
            old.unlink()
    with ProcessPoolExecutor(6) as pool:
        list(pool.map(make, names))
    print(f"{len(names)} files, {sum((site / 'small' / n).stat().st_size for n in names) / 1e6:.1f} instead of {sum((site / n).stat().st_size for n in names) / 1e6:.1f} MB")
    plan.refresh()
