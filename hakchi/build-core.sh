#!/bin/sh
# Cross-compile the libretro core for the NES/SNES Classic (Allwinner R16, Cortex-A7).
# Needs:  git, make, python3 and "pip install ziglang==0.17.1"
# Output: hakchi/out/mmc_superbroswar_libretro.so
set -eu
ROOT=$(cd "$(dirname "$0")/.." && pwd)
OUT="$ROOT/hakchi/out"
GLIBC=${GLIBC:-2.17}
JOBS=${JOBS:-$(getconf _NPROCESSORS_ONLN)}
mkdir -p "$OUT"
for t in cc c++; do
    printf '#!/bin/sh\nexec python3 -m ziglang %s -target arm-linux-gnueabihf.%s -mcpu=cortex_a7 "$@"\n' \
        "$t" "$GLIBC" > "$OUT/zig-$t"
    chmod +x "$OUT/zig-$t"
done
cd "$ROOT"
git submodule update --init
make -f Makefile.libretro platform=unix clean
# "-z lazy" is needed on the Genesis / Mega Drive Mini. With "-z now" (the
# compiler's default), glibc before 2.23 crashes while loading the core, because
# it expects .rel.dyn and .rel.plt to be next to each other.
LDFLAGS="-s -Wl,-z,lazy" make -f Makefile.libretro platform=unix \
    CC="$OUT/zig-cc" CXX="$OUT/zig-c++" -j"$JOBS"
mv superbroswar_libretro.so "$OUT/mmc_superbroswar_libretro.so"
echo "Built $OUT/mmc_superbroswar_libretro.so"
