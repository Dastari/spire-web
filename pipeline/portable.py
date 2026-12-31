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
surfaces = [[props, text(name)] for props, name in plan["surfaces"]]
order = re.search(r"scripts = (\[.*?\])", (site / "js/boot.js").read_text(encoding="utf8"))
code = "".join(
    "<script>\n" + (site / f"js/{name}.js").read_text(encoding="utf8") + "</script>\n"
    for name in json.loads(order[1])
)
data = (
    "<script>\nwindow.surfaces = "
    + json.dumps(surfaces, separators=(",", ":"))
    + ";\nwindow.district = "
    + json.dumps(district, separators=(",", ":"))
    + ";\n</script>\n"
)
style = re.sub(
    r'url\("(fonts/[^"]+)"\)',
    lambda m: "url(data:font/woff2;base64," + base64.b64encode((site / m[1]).read_bytes()).decode() + ")",
    (site / "style.css").read_text(encoding="utf8"),
)
for pattern, inline in [
    (r'<script src="js/boot.js"></script>', data + code),
    (r'<link rel="preload"[^>]*>\s*', ""),
    (r'<link rel="stylesheet" href="style.css"\s*/?>', "<style>\n" + style + "</style>"),
]:
    html, found = re.subn(pattern, lambda _: inline, html)
    assert found, "index.html has changed: " + pattern
target = root / "build/Lowtown.html"
target.parent.mkdir(exist_ok=True)
target.write_text(html, encoding="utf8")
print(target, target.stat().st_size // 1024, "KB")
