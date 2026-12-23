#!/bin/sh
# Build an installable hakchi2 CE package from this branch.
#
# Usage: hakchi/build-package.sh smw|scw [base.clvg]
#
# Game data and icons are not stored in this repository. They come from the
# released package, which is downloaded unless you pass a local copy. Its
# archive layout is kept as is (entry order, permissions and dates). Only the
# launcher, menu entry, controller configs and core are replaced, and only
# where they differ.
# Needs:  python3, curl, and hakchi/build-core.sh to have been run first
# Output: hakchi/out/<code>.clvg
set -eu
HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/out"
case "${1:-}" in
    smw) CODE=CLV-H-SMWCE; DIR=smwce ;;
    scw) CODE=CLV-H-SCWCE; DIR=scwce ;;
    *)   echo "usage: $0 smw|scw [base.clvg]" >&2; exit 2 ;;
esac
GAME=$1
CORE=${CORE:-$OUT/mmc_superbroswar_libretro.so}
[ -f "$CORE" ] || { echo "Run hakchi/build-core.sh first" >&2; exit 1; }
mkdir -p "$OUT"

BASE=${2:-$OUT/base-$CODE.clvg}
if [ $# -lt 2 ] && [ ! -f "$BASE" ]; then
    curl -fL -o "$BASE.part" "https://classicmods.net/repo/.repo/clvg/$CODE.clvg"
    mv "$BASE.part" "$BASE"
fi

python3 - "$BASE" "$OUT/$CODE.clvg" \
    "$GAME=$HERE/$GAME/$GAME" \
    "$CODE.desktop=$HERE/$GAME/$CODE.desktop" \
    "$DIR/smw_input_nes.cfg=$HERE/common/smw_input_nes.cfg" \
    "$DIR/smw_input_snes.cfg=$HERE/common/smw_input_snes.cfg" \
    "$DIR/mmc_superbroswar_libretro.info=$HERE/common/mmc_superbroswar_libretro.info" \
    "$DIR/mmc_superbroswar_libretro.so=$CORE" <<'PY'
import gzip, io, os, sys, tarfile

base, out = sys.argv[1:3]
new = dict(a.split("=", 1) for a in sys.argv[3:])
if os.path.abspath(base) == os.path.abspath(out):
    sys.exit("base and output must be different files")
with tarfile.open(base) as src, open(out, "wb") as raw, \
        gzip.GzipFile("", "wb", 9, raw, 0) as gz, \
        tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as dst:
    for m in src:
        data = src.extractfile(m).read() if m.isfile() else None
        path = new.pop(m.name, None)
        if path:
            with open(path, "rb") as f:
                repl = f.read()
            if repl != data:
                print("replaced", m.name)
                data, m.size, m.mtime = repl, len(repl), int(os.path.getmtime(path))
        dst.addfile(m, io.BytesIO(data) if data is not None else None)
if new:
    os.remove(out)
    sys.exit("not found in base package: " + ", ".join(new))
PY
echo "Built $OUT/$CODE.clvg"
