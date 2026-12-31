#!/bin/bash
set -eu
source "$(dirname "$0")/env.sh"
mkdir -p work/run
cp in/head.obj work/head.obj
cp out/hair-solid.obj work/hair.obj
export ANYHAIR_NATIVE_LIB="$C/anyhair/libany_hair_core.so" PYTHONPATH="$C/dl/anyhair/repo"
sed "s/{.strand_count.:int(n),/{'flow_precision':'STANDARD','thread_count':8,'strand_count':int(n),/" "$C/scripts/groomrun.py" > work/groomfine.py
(cd work/run; run_hair ../groomfine.py ../hair.obj strands.npz 12000 NEG_Y > groom.log; head -c 340 groom.log)
(cd "$C"; run_hair scripts/groomview.py hairmesh/out/strands.png hairmesh/work/run/strands.npz)
