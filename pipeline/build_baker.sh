#!/bin/sh
# Usage: build_baker.sh OUTPUT [EMBREE_PREFIX]
set -e
prefix=${2:-/usr}
lib=$prefix/lib/x86_64-linux-gnu
g++ -std=c++17 -shared -fPIC -O3 -ffast-math -march=native -fopenmp \
  -I"$prefix/include" "$(dirname "$0")/bake.cpp" -L"$lib" -lembree3 \
  -Wl,-rpath,"$lib" -Wl,--allow-shlib-undefined -o "$1"
