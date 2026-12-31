#!/bin/sh
# Builds solver.c into ../../js/solver.js. Needs clang with the wasm32 target and
# a linker for it: wasm-ld, or rust-lld from a Rust toolchain.
set -e
cd "$(dirname "$0")"
LD=${WASM_LD:-$(command -v wasm-ld || true)}
[ -n "$LD" ] || LD="$(rustc --print sysroot)/lib/rustlib/$(rustc -vV | sed -n 's/host: //p')/bin/rust-lld -flavor wasm"
T=$(mktemp -d)
clang --target=wasm32 -O3 -msimd128 -ffast-math -fno-builtin-memset -nostdlib -c solver.c -o "$T/solver.o"
$LD --no-entry --strip-all --initial-memory=2097152 -z stack-size=16384 "$T/solver.o" -o "$T/solver.wasm"
{ printf '// Built from pipeline/cloth/solver.c by build.sh: one step of the live cloth.\nexport const SOLVER =\n  "'; base64 -w0 "$T/solver.wasm"; printf '";\n'; } > ../../js/solver.js
wc -c "$T/solver.wasm"
