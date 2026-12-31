"""Puts the parts the game needs into one script that adds a single name to the
page: WEAPONS. Writes data/weapons.js."""
import os

HERE = os.path.dirname(os.path.abspath(__file__))
NAMES = "V, Q, M, GLSL, Arms, Air, Smoke, Handling, Falling, elbow, boneMatrices, program, Carried"
body = "\n".join(open(os.path.join(HERE, "..", "js", f)).read().replace('"use strict";\n', "").strip() for f in ("space.js", "skorpion.js", "moves.js", "air.js", "carried.js"))
with open(os.path.join(HERE, "..", "data", "weapons.js"), "w") as f:
    f.write(f'// Written by weapons/pipeline/pack.py from weapons/js. Do not edit.\nconst WEAPONS = (() => {{\n"use strict";\n{body}\nreturn {{ {NAMES} }};\n}})();\n')
print(os.path.getsize(os.path.join(HERE, "..", "data", "weapons.js")) // 1024, "KB")
