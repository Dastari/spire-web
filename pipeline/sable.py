"""Bring Sable into the site: her programs as one script, her files next to the city's.

Her programs are modules. The site, and the single file that opens from disk, run
plain scripts, so each module becomes a function that is called once, in the order
they need each other. Nothing else is changed: the script stays readable.

    python3 pipeline/sable.py [folder]      the folder is character/ if left out
"""

import re
import shutil
import sys
from pathlib import Path

import plan

root = Path(__file__).resolve().parents[1]
source = Path(sys.argv[1]) if len(sys.argv) > 1 else root / "character"
site = root / "site"
IMPORT = re.compile(r'^import (?:\* as (\w+)|\{([^}]*)\}) from "\./([\w-]+)\.js";[ \t]*(?://.*)?$', re.M)
ENTRY = "game"
FILES = {"body.gz": "data", "apothecary.gz": "data", "hair.gz": "data", "biology.gz": "data", "filigree.svg": "garments"}

code, order, wanted = {}, [], {ENTRY: {"createHeroine", "begin", "DETAIL"}}


def visit(name, above=()):
    assert name not in above, "They need each other: " + " > ".join([*above, name])
    if name in order:
        return
    text = code[name] = (source / f"js/{name}.js").read_text(encoding="utf8")
    for space, names, other in IMPORT.findall(text):
        want = wanted.setdefault(other, set())
        if space:
            want.update(re.findall(rf"\b{space}\.(\w+)", text))
        else:
            want.update(n.split(" as ")[0].strip() for n in names.split(",") if n.strip())
        visit(other, (*above, name))
    order.append(name)


def plain(m):
    space, names, other = m.groups()
    if space:
        return f"const {space} = {other}_;"
    return "const { " + ", ".join(n.strip().replace(" as ", ": ") for n in names.split(",") if n.strip()) + f" }} = {other}_;"


visit(ENTRY)
parts = []
for name in order:
    text = re.sub(r"^export (?=const |let |function |async function |class )", "", IMPORT.sub(plain, code[name]), flags=re.M)
    left = re.findall(r"^(?:import|export)\b.*$", text, flags=re.M)
    assert not left, f"{name}.js: {left[0][:80]}"
    assert "</script" not in text, name
    parts.append(f"// ---------------------------------------------------------------- {name}.js\nconst {name}_ = (() => {{\n{text.strip()}\nreturn {{ {', '.join(sorted(wanted[name]))} }};\n}})();\n")
(site / "js/sable.js").write_text(
    "// Sable: her body, skin, hair and clothes. Put together by pipeline/sable.py,\n// so change it there and not here. Credits: data/SABLE.txt\nconst SABLE = (() => {\n"
    + "".join(parts)
    + f"return {ENTRY}_;\n}})();\n",
    encoding="utf8",
)
for name, folder in FILES.items():
    shutil.copyfile(source / folder / name, site / f"data/sable-{name}")
(site / "data/SABLE.txt").write_text(
    "\n".join((source / n).read_text(encoding="utf8").strip() + "\n" for n in ("CREDITS.txt", "LICENSE-GNM.txt")), encoding="utf8"
)
print(len(order), "modules,", (site / "js/sable.js").stat().st_size // 1024, "KB")
plan.refresh()
