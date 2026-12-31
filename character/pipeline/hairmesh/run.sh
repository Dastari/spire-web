#!/bin/bash
# Run from any directory with bash /path/to/hairmesh/run.sh
set -eu
source "$(dirname "$0")/env.sh"
run_hair sculpt.py
run_hair tendrils.py
run_hair views.py
run_hair check.py
run_hair cross.py
run_hair validate.py
bash test.sh
run_hair flow.py
(cd "$C"; run_hair hairmesh/composite.py)
