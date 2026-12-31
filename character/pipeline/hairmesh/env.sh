cd "$(dirname "${BASH_SOURCE[0]}")"
export C="$(dirname "$PWD")"
export PATH="$C/env/bin:$PATH" OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=8 NUMBA_NUM_THREADS=8 MKL_NUM_THREADS=1 RAYON_NUM_THREADS=8 PYTHONDONTWRITEBYTECODE=1 TMPDIR="$PWD/work" NUMBA_CACHE_DIR="$PWD/work/cache" XDG_CACHE_HOME="$PWD/work/cache" HOME="$PWD/work"
mkdir -p work/cache out
run_hair(){ nice taskset -c 0-7 python -u "$@"; }
