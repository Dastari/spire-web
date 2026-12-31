# Low swept updo

Run `bash run.sh` here to build the OBJs, loose curves and previews and repeat the checks. The scripts use the sibling character environment, existing any-hair native library and local preview helpers. All generated files go into work or out. The supplied input meshes and concept images stay unchanged.

The main controls are at the top of `sculpt.py`. The guide coordinates and volumes are in millimetres. Files in out use metres, +Y up and +Z forward. The head is absent from both exports. Use smooth vertex normals on import.

* The 115,000-face solid is the input for any-hair. Its crest is 23.4 mm above the skull. The bun clears a horizontal collar plane at 1.50 m by 24.4 mm.
* The reduced version reserves up to 2.6 mm of space above the outer surface for strands. The adjustment fades to zero near the scalp. Eight inner edge splits bring the final count to 6,016. Set GAME_INSET to zero to disable the outer adjustment.
* Loose curves are independent of the solver. Each of the 19 entries has 24 root-to-tip points and 24 radii. The loose curves are shown in turn, overlay and composite. The raw solver preview shows only the generated strands on the head.
* The solver arrays are in `work/run/strands.npz`. Use `xyz[:, [0, 2, 1]] * [1, 1, -1]` for Y up. The 12,000-strand request yielded 11,052 curves. The mesh and solver output should stay paired because changing tessellation affects coverage.

The overlay uses the supplied camera, with the reference, a translucent hair mask and a shaded model. The silhouette check measures the distance from 48 hand-picked contour points to the projected solid, excluding tendrils, at 1.35 mm per original pixel. It is an estimate from one view. The far side, back, depth of the bun and depth of loose curls are inferred.

The flow check estimates a ridge axis from local normal variation and compares it with projected strand tangents. It uses segments within 4 mm of a mesh vertex where the direction is distinct. It does not score gaps. Coverage remains thinner above the far ear and on parts of the bun. See composite for the reduced layer underneath. The preview uses the local diagnostic shader and does not predict final game lighting.
