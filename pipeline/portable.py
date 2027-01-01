"""Bundle the site into one HTML file that opens from disk without a server."""

import base64
import json
import re
from pathlib import Path

root = Path(__file__).resolve().parents[1]
site = root / "site"
html = (site / "index.html").read_text(encoding="utf8")
plan = json.loads((site / "data/city.json").read_text(encoding="utf8"))


def text(name):
    return base64.b64encode((site / "data" / name).read_bytes()).decode()


district = dict(plan["district"], **{k: text(n) for k, n in plan["files"].items()})
district["score"] = text("register.mp3")
district["steps"] = text("steps.mp3")
district["steps-bare"] = text("steps-bare.mp3")
district["gun"] = text("gun.mp3")
district["hits"] = text("hits.mp3")
surfaces = [[props, text(name)] for props, name in plan["surfaces"]]
order = re.search(r"scripts = (\[.*?\])", (site / "js/boot.js").read_text(encoding="utf8"))
names = json.loads(order[1])
code = {
    name: "<script>\n" + (site / f"{name}.js").read_text(encoding="utf8") + "</script>\n"
    for name in names + ["ui/guide"]
}
# The title first, then the city, so there is something to see meanwhile.
title, rest = names[:8], names[8:-1] + ["ui/guide", names[-1]]
fonts = {
    w: "data:font/woff2;base64," + base64.b64encode((site / f"fonts/lowtown-{w}.woff2").read_bytes()).decode()
    for w in (400, 500, 700)
}
data = (
    "<script>\nwindow.lean = 0;\nwindow.surfaces = "
    + json.dumps(surfaces, separators=(",", ":"))
    + ";\nwindow.district = "
    + json.dumps(district, separators=(",", ":"))
    + ";\n</script>\n"
)
inline = (
    f"<script>\nconst FONTS = {json.dumps(fonts)};\nwindow.fontAddress = (weight) => FONTS[weight];\n</script>\n"
    + "".join(code[n] for n in title)
    + data
    + "".join(code[n] for n in rest)
)
html, found = re.subn(r'<script>.*<script src="js/boot.js"[^>]*></script>', lambda _: inline, html, flags=re.S)
assert found, "index.html has changed"
target = root / "build/Lowtown.html"
target.parent.mkdir(exist_ok=True)
target.write_text(html, encoding="utf8")
print(target, target.stat().st_size // 1024, "KB")
