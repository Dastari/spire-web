"""Write site/ui/theme.js: every design value of the interface in one place.
Change a value here, run this, and the game and the guide both follow.
Fails when a pair of colours is too close to read."""

import json
from pathlib import Path

RAMPS = dict(
    # Surfaces, darkest first. 0 is the page, 1 to 3 are raised, 4 and 5 are fills and lines.
    ink=["#000000", "#0a0908", "#12100e", "#1b1815", "#2a2621", "#403a32", "#5d5648", "#7d7462"],
    # Text and primary actions. 3 is the text colour.
    bone=["#6f6857", "#9d9581", "#c4baa4", "#e9e0cb", "#f8f3e7"],
    # Marks what is chosen. Never the fill of a button.
    red=["#260b08", "#571812", "#8f261e", "#c8332a", "#e9695c"],
    # Value, gain and money.
    brass=["#211808", "#4a3816", "#8a6a2c", "#d3a043", "#eccb87"],
    # Each status: 0 ground, 1 fill, 2 line, 3 solid, 4 text.
    error=["#240c08", "#5b1c13", "#b03a29", "#e4553f", "#ff9584"],
    warning=["#241305", "#59300a", "#b06216", "#ec8c2c", "#ffbe7d"],
    success=["#081c15", "#174232", "#33775b", "#5fb38d", "#a3dfc4"],
    info=["#0b1722", "#1e3a52", "#3f6a90", "#7aa8d0", "#b9d7ef"],
)
# What components ask for before they reach for a ramp.
ROLES = dict(
    page="#000000", raised="#12100e", over="#0a0908", fg="#e9e0cb", dim="#9d9581", faint="#6f6857", accent="#c8332a",
    line="#e9e0cb24", strong="#e9e0cb52", hover="#e9e0cb14", press="#e9e0cb24", veil="#000000b0", clear="#e9e0cb00", white="#ffffff", black="#000000",
)
# What a thing is for. Only tints its tile.
KINDS = dict(weapon="#8c3427", armour="#4d6b80", clothing="#7c6826", use="#3b6b58", paper="#66557c")
SCALE = dict(
    space={"0": 0, "px": 1, "0.5": 2, "1": 4, "1.5": 6, "2": 8, "3": 12, "4": 16, "5": 20, "6": 24, "7": 28, "8": 32, "10": 40, "12": 48, "16": 64, "20": 80},
    radius={"none": 0, "sm": 2, "md": 4, "lg": 6, "xl": 10, "full": 999},
    text={"xs": 13, "sm": 14, "base": 16, "lg": 18, "xl": 21, "2xl": 25, "3xl": 32, "4xl": 44, "5xl": 60},
    leading=dict(none=1, tight=1.2, normal=1.4),
    tracking=dict(normal=0, label=0.14, title=0.2),
    weight=dict(regular=400, medium=500, bold=700),
    control=dict(sm=32, md=40, lg=48),
    slot=dict(sm=44, md=60, lg=76, xl=104),
    icon=dict(sm=16, md=20, lg=24),
    # Offset down, blur, darkness
    shadow={"1": [1, 3, 0.6], "2": [6, 18, 0.7], "3": [18, 48, 0.85]},
    time=dict(fast=90, base=180, slow=320),
    width=dict(xs=240, sm=360, md=480, lg=640, xl=800, prose=560),
    screens=dict(sm=480, md=760, lg=1080),
)

rgb = lambda c: [int(c[i : i + 2], 16) for i in range(1, len(c), 2)]
hexed = lambda v: "#" + "".join(f"{round(x):02x}" for x in v)
mix = lambda a, b, k: hexed(x + (y - x) * k for x, y in zip(rgb(a), rgb(b)))


def tone(ground, fill, line, solid, text):
    """A tone carries its own hover and press steps, so no component mixes any."""
    return dict(
        ground=ground, fill=fill, fill2=mix(fill, solid, 0.16), fill3=ground, line=line, line2=mix(line, solid, 0.4),
        solid=solid, solid2=mix(solid, "#ffffff", 0.32), solid3=mix(solid, "#000000", 0.22), text=text,
    )


R = RAMPS
TONES = dict(neutral=tone(R["ink"][2], R["ink"][4], R["ink"][6], R["bone"][3], R["bone"][3]))
TONES |= {n: tone(*R[n]) for n in ("error", "warning", "success", "info", "brass", "red")}
color = {f"{n}-{i}": c for n, ramp in RAMPS.items() for i, c in enumerate(ramp)}
color |= ROLES | {f"kind-{k}": c for k, c in KINDS.items()}
theme = dict(color=color, tones=TONES, **SCALE)
target = Path(__file__).resolve().parents[1] / "site/ui/theme.js"
target.parent.mkdir(exist_ok=True)
body = ",\n".join(f"  {k}: {json.dumps(v)}" for k, v in theme.items())
target.write_text(f"// Written by pipeline/ui.py. Change the values there.\nconst THEME = {{\n{body},\n}};\n", encoding="utf8")
print(target, target.stat().st_size, "bytes")


def light(c):
    v = [x / 255 for x in rgb(c)[:3]]
    v = [x / 12.92 if x <= 0.03928 else ((x + 0.055) / 1.055) ** 2.4 for x in v]
    return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]


def contrast(a, b):
    a, b = sorted((light(a), light(b)))
    return (b + 0.05) / (a + 0.05)


STATUS = ("error", "warning", "success", "info")
for what, front, back, least in [
    ("text on the page", R["bone"][3], R["ink"][0], 7), ("text on a raised card", R["bone"][3], R["ink"][3], 7),
    ("dim text on the page", R["bone"][1], R["ink"][0], 4.5), ("dim text on a raised card", R["bone"][1], R["ink"][3], 4.5),
    ("accent mark on the page", R["red"][3], R["ink"][0], 3),
    *[(f"{n} text on its {part}", TONES[n]["text"], TONES[n][part], 4.5) for n in STATUS for part in ("ground", "fill", "fill2")],
    *[(f"black on {n} {part}", TONES[n][part], "#000000", 4.5) for n in (*STATUS, "neutral", "brass") for part in ("solid", "solid2")],
]:
    c = contrast(front, back)
    assert c >= least, f"{what}: {c:.1f}, needs {least}"
print("contrast holds")
