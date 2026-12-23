#!/bin/sh
# Build an installable hakchi2 CE package from this branch.
#
# Usage:  hakchi/build-package.sh smw|scw
# Needs:  git, curl, python3, and hakchi/build-core.sh to have been run first
# Output: hakchi/out/<code>.clvg
#
# The launcher, menu entry, icons, controller configs and core come from this
# branch. The game files are downloaded from their public sources, pinned to an
# exact version. Files in <game>/overrides replace the originals.
set -eu
SMW_REPO=https://github.com/mmatyas/supermariowar-data
SMW_COMMIT=95fd8a10340802b86baa5e3e1443b309963f72e9
SCW_URL=https://github.com/DNA64/supermariowar/releases/download/scw-data-2.1.1/super-cat-wars-2.1.1-classic.zip
SCW_SHA256=92c25fd2e17c3d809afcdec49a44c7df1d09fa3a84024578e495e107df8d41dd

HERE=$(cd "$(dirname "$0")" && pwd)
OUT="$HERE/out"
case "${1:-}" in
    smw) CODE=CLV-H-SMWCE; DIR=smwce ;;
    scw) CODE=CLV-H-SCWCE; DIR=scwce ;;
    *)   echo "usage: $0 smw|scw" >&2; exit 2 ;;
esac
GAME=$1
CORE="$OUT/mmc_superbroswar_libretro.so"
[ -f "$CORE" ] || { echo "Run hakchi/build-core.sh first" >&2; exit 1; }

# Download the game files (kept in out/ for the next build)
if [ "$GAME" = smw ]; then
    DATA="$OUT/smw-data.git"
    [ -d "$DATA" ] || git init -q --bare "$DATA"
    git --git-dir="$DATA" cat-file -e "$SMW_COMMIT^{commit}" 2>/dev/null ||
        git --git-dir="$DATA" fetch -q --depth 1 "$SMW_REPO" "$SMW_COMMIT"
    git --git-dir="$DATA" archive --format=tar -o "$OUT/smw-data.tar" "$SMW_COMMIT"
    DATA="$OUT/smw-data.tar"
else
    DATA="$OUT/$(basename "$SCW_URL")"
    if [ ! -f "$DATA" ]; then
        curl -fsSL --retry 3 -o "$DATA.part" "$SCW_URL"
        mv "$DATA.part" "$DATA"
    fi
fi

# Date of the last commit, so that rebuilding a version gives the same file
STAMP=$(git -C "$HERE" log -1 --format=%ct)

python3 - "$GAME" "$HERE" "$DATA" "$CORE" "$CODE" "$DIR" "$STAMP" \
    "$SCW_SHA256" <<'PY'
import gzip, hashlib, io, os, sys, tarfile, zipfile

game, here, data, core, code, folder, stamp, scw_sha = sys.argv[1:]
files = {}


def add(name, path):
    with open(path, "rb") as f:
        files[name] = f.read()


def add_tree(prefix, root):
    for base, _, names in os.walk(root):
        for n in names:
            path = os.path.join(base, n)
            add(prefix + os.path.relpath(path, root).replace(os.sep, "/"), path)


if game == "smw":
    with tarfile.open(data) as t:
        for m in t:
            if m.isfile() and not m.name.endswith(".gitignore"):
                files[f"{folder}/{m.name}"] = t.extractfile(m).read()
    files[f"{folder}/smw.game"] = b""
else:
    with open(data, "rb") as f:
        if hashlib.sha256(f.read()).hexdigest() != scw_sha:
            sys.exit(f"{data}: unexpected contents, delete it and try again")
    with zipfile.ZipFile(data) as z:
        for i in z.infolist():
            if not i.is_dir():
                files[f"{folder}/{i.filename.split('/', 1)[1]}"] = z.read(i)

add_tree("", f"{here}/{game}/icons")
add(game, f"{here}/{game}/{game}")
add(f"{code}.desktop", f"{here}/{game}/{code}.desktop")
add_tree(f"{folder}/", f"{here}/common")
add_tree(f"{folder}/", f"{here}/{game}/overrides")
add(f"{folder}/{os.path.basename(core)}", core)

dirs = {n.rsplit("/", i)[0] for n in files for i in range(1, n.count("/") + 1)}


def entry(name):
    info = tarfile.TarInfo(name)
    info.mode, info.mtime = 0o777, int(stamp)
    info.uname = info.gname = "root"
    return info


out = f"{here}/out/{code}.clvg"
with open(out, "wb") as raw, gzip.GzipFile("", "wb", 9, raw, 0) as gz, \
        tarfile.open(fileobj=gz, mode="w", format=tarfile.GNU_FORMAT) as tar:
    for name in sorted(dirs | set(files), key=lambda n: ("/" in n or n in dirs, n)):
        info = entry(name)
        if name in dirs:
            info.type = tarfile.DIRTYPE
            tar.addfile(info)
        else:
            info.size = len(files[name])
            tar.addfile(info, io.BytesIO(files[name]))
print(f"Built {out} ({len(files)} files)")
PY
