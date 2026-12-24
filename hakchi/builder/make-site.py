"""Make the "build your own package" web site.

Usage: make-site.py out-folder smw.clvg scw.clvg smw-extra-folder scw-extra-folder

The first two are the finished packages from build-package.sh, so whatever the
site builds matches the released ones. The extra folders hold add-ons that the
released packages do not have, laid out like the game's data folder.

Needs: Pillow and ffmpeg (with libvorbis)

The site gets one compressed pack file for each group of game files, and a
catalog that says what each pack holds and what every map needs.
"""
import gzip, hashlib, io, json, os, re, shutil, subprocess, sys, tarfile
import tempfile
from concurrent.futures import ThreadPoolExecutor
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = sys.argv[1]
TILES, BACKS = "gfx/packs/Classic/tilesets/", "gfx/packs/Classic/backgrounds/"
# Not used while playing
SKIP = ("gfx/docs/", "gfx/leveleditor/", "maps/screenshots/", "screenshots/",
        "worlds/screenshots/", "scripts/")
# Old maps name these backgrounds by number, so they are always included
OLD_BACKS = """Battle_GoombaPillars Battle_Manor Bonus_HillsAtNight
Bonus_StarryNight Castle_CastlePillars Castle_Dungeon Castle_GoombaHall
Clouds_AboveTheClouds Clouds_Clouds Desert_Desert Desert_Pyramids
Ghost_GhostHouse Land_CastleWall Land_Classic Land_GreenHillsAndClouds
Land_GreenMountains Land_InTheTrees Platforms_BlueSpottedHills
Platforms_CloudsAndWaterfalls Platforms_GreenSpottedHills
Platforms_JaggedGreenStones Snow_SnowTrees Underground_BrownRockWall
Underground_Cave Underground_DarkPipes Underground_RockWallAndPlants""".split()

GAMES = {
    "smw": dict(code="CLV-H-SMWCE", dir="smwce", name="Super Bros War",
                launcher="smw", compact=True),
    "scw": dict(code="CLV-H-SCWCE", dir="scwce", name="Super Cat Wars",
                launcher="scw", compact=False),
}


def short(path):
    """Map name as the game shows it: no author, no extension"""
    n = os.path.basename(path)[:-4]
    n = n.split("_", 1)[1] if "_" in n else n
    return n[:1].upper() + n[1:]


def title(path):
    """(name, author) of a map, skin or world"""
    n = os.path.splitext(os.path.basename(path))[0]
    a, _, b = n.partition("_")
    return (b, a) if a and b else (n, "")


def lines(data):
    return [l.strip("\r") for l in data.decode("latin-1").split("\n")
            if l.strip() and not l.startswith(("#", " ", "\t"))]


def compact(data):
    with tempfile.TemporaryDirectory() as t:
        with open(t + "/a.ogg", "wb") as f:
            f.write(data)
        subprocess.run(["ffmpeg", "-v", "error", "-i", t + "/a.ogg", "-vn",
                        "-map_metadata", "-1", "-ar", "44100", "-ac", "2",
                        "-c:a", "libvorbis", "-q:a", "0", "-fflags",
                        "+bitexact", "-flags:a", "+bitexact", t + "/b.ogg"],
                       check=True)
        with open(t + "/b.ogg", "rb") as f:
            new = f.read()
    return new if len(new) < len(data) else data


def silence():
    """An album without music, for packages that leave all music out"""
    ogg = subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-t", "5",
                          "-i", "anullsrc=r=44100:cl=stereo", "-c:a",
                          "libvorbis", "-q:a", "0", "-map_metadata", "-1",
                          "-fflags", "+bitexact", "-flags:a", "+bitexact",
                          "-f", "ogg", "-"], check=True, capture_output=True)
    song = "silence.ogg\n"
    return {"music/game/None/Music.txt": (song * 4 + "".join(
                f"[{c}]\n{song}" for c in
                ("Land", "Underground", "Underwater", "Castle"))).encode(),
            "music/game/None/silence.ogg": ogg.stdout}


def make(game, package, extra):
    g = GAMES[game]
    root, files, stamp = {}, {}, 0
    with tarfile.open(package) as t:
        for m in t:
            stamp = max(stamp, m.mtime)
            if m.isfile():
                d = t.extractfile(m).read()
                if m.name.startswith(g["dir"] + "/"):
                    files[m.name[len(g["dir"]) + 1:]] = d
                else:
                    root[m.name] = d
    released = set(files)
    for base, _, names in os.walk(extra):
        for n in names:
            p = os.path.join(base, n)
            rel = os.path.relpath(p, extra).replace(os.sep, "/")
            if rel not in files:
                with open(p, "rb") as f:
                    files[rel] = f.read()
    files = {k: v for k, v in files.items() if not k.startswith(SKIP)}
    left = set(files)

    def take(test):
        r = sorted(p for p in left if test(p))
        left.difference_update(r)
        return r

    packs = {}
    tiles, backs = {}, {}
    for p in take(lambda p: p.startswith(TILES) and p.count("/") > 4):
        tiles.setdefault(p[len(TILES):].split("/")[0], []).append(p)
    for p in take(lambda p: p.startswith(BACKS)):
        backs[p[len(BACKS):]] = p
    packs["art"] = sum(tiles.values(), []) + list(backs.values())

    summary = files.get("maps/cache/mapsummary.txt", b"")
    left.discard("maps/cache/mapsummary.txt")
    allmaps = sorted(p for p in files if p.endswith(".map"))
    with open(f"{HERE}/previews/{game}.txt") as f:
        previews = {n: i for i, n in enumerate(f.read().splitlines())}

    def needs(p):
        d = files[p]
        return (["t:" + n for n in tiles if n.encode() + b"\0" in d] +
                ["b:" + n for n in backs if n.encode() + b"\0" in d])

    need = {p: needs(p) for p in allmaps}

    # Maps: one item for each; the special ones for minigames always go in
    maps = take(lambda p: re.fullmatch(r"maps/[^/]+\.map", p))
    cache = take(lambda p: p.startswith("maps/cache/"))
    packs["maps"] = maps + cache
    items = []
    for p in maps:
        n, a = title(p)
        f = [p] + [c for c in cache
                   if c == f"maps/cache/{os.path.basename(p)[:-4]}.png"]
        items.append(dict(id=p, n=n, a=a, f=f, d=need[p],
                          i=previews.get(p, -1)))
    unused = set(cache) - {f for i in items for f in i["f"]}
    packs["maps"] = [p for p in packs["maps"] if p not in unused]

    # Worlds and tours bring the maps that their stages name
    regular = {}
    for p in maps:
        regular.setdefault(short(p).lower(), p)
    folders = {}
    for p in take(lambda p: p.startswith("worlds/") and p.count("/") > 1):
        folders.setdefault(p.split("/")[1], []).append(p)
    inworld = {}
    for d, fs in folders.items():
        for p in fs:
            if p.endswith(".map"):
                inworld.setdefault(short(p).lower(), {}).setdefault(d, p)
    unclaimed = set(sum(folders.values(), []))

    def stage_item(p, names):
        n, a = title(p)
        # Prefer the folder that has most of the stages
        votes = [d for m in names for d in inworld.get(m, {})]
        best = max(sorted(set(votes)), key=votes.count, default=None)
        stages = {}
        for m in names:
            if m in inworld:
                stages[m] = inworld[m].get(best) or min(inworld[m].values())
        f = [p] + sorted(set(stages.values()))
        if votes.count(best) > 1:
            f += sorted(q for q in folders[best] if q in unclaimed - set(f)
                        and short(q).lower() not in used)
        unclaimed.difference_update(f)
        dep = sorted({x for q in f if q in need for x in need[q]})
        ms = sorted({regular[m] for m in names
                     if m not in stages and m in regular})
        pic = next((q for m in names for q in [stages.get(m, regular.get(m))]
                    if q in previews), None)
        return dict(id=p, n=n, a=a, f=f, d=dep, m=ms,
                    i=previews.get(pic, -1), c=len(names))

    wtxt = take(lambda p: re.fullmatch(r"worlds/[^/]+\.txt", p))
    ttxt = take(lambda p: re.fullmatch(r"tours/[^/]+\.txt", p))
    names = {}
    for p in wtxt:
        names[p] = [m.group(1).lower() for l in lines(files[p])
                    for m in [re.match(r"0,([^,]+),-?\d+,", l)]
                    if m and not re.fullmatch(r"-?\d*|-", m.group(1))]
    for p in ttxt:
        names[p] = [l.split(",")[0].lower() for l in lines(files[p])
                    if re.match(r"[^,]+,-?\d+,", l)]
    used = set(sum(names.values(), []))
    worlds = [stage_item(p, names[p]) for p in wtxt if "worldeditor" not in p]
    tours = [stage_item(p, names[p]) for p in ttxt]
    packs["worlds"] = wtxt + ttxt + sum(folders.values(), [])
    if unclaimed:
        print("In no world:", sorted(unclaimed))

    # Skins, with one picture of all of them for the page
    skins, sheet = [], []
    packs["skins"] = take(lambda p: re.fullmatch(r"gfx/skins/[^/]+\.bmp", p))
    for p in packs["skins"]:
        n, a = title(p)
        skins.append(dict(id=p, n=n, a=a, f=[p], i=len(sheet)))
        im = Image.open(io.BytesIO(files[p])).convert("RGBA").crop((0, 0, 32, 32))
        px = im.load()
        for x, y in ((x, y) for x in range(im.width) for y in range(im.height)):
            if px[x, y][:3] == (255, 0, 255):
                px[x, y] = (0, 0, 0, 0)
        sheet.append(im)
    atlas = Image.new("RGBA", (20 * 32, -(-len(sheet) // 20) * 32))
    for i, im in enumerate(sheet):
        atlas.paste(im, (i % 20 * 32, i // 20 * 32))
    atlas.save(f"{OUT}/{game}-skins.png")
    shutil.copy(f"{HERE}/previews/{game}.webp", f"{OUT}/{game}-maps.webp")
    with open(f"{OUT}/{game}-box.png", "wb") as f:
        f.write(root[g["code"] + "_original.png"])

    def folder_items(prefix, kind):
        got = {}
        for p in take(lambda p: p.startswith(prefix)
                      and p.count("/") > prefix.count("/")):
            got.setdefault(p[len(prefix):].split("/")[0], []).append(p)
        r = []
        for n, fs in sorted(got.items()):
            packs[f"{kind}-{re.sub('[^a-z0-9]+', '-', n.lower())}"] = fs
            r.append(dict(id=prefix + n, n=n, a="", f=fs,
                          r=any(p in released for p in fs),
                          c=sum(p.lower().endswith((".ogg", ".wav"))
                                for p in fs)))
        return r

    music = folder_items("music/game/", "music")
    # An album without a track list only holds songs for certain maps
    for m in music:
        m["o"] = f"{m['id']}/Music.txt" not in files
    # The list files must stay, or the game will not start
    wm = take(lambda p: p.startswith("music/world/") and p.endswith(".ogg"))
    packs["world-music"] = wm
    music.append(dict(id="music/world", n="World map music", a="", f=wm, o=True,
                      r=True, c=len(wm)))
    sfx = folder_items("sfx/packs/", "sfx")
    voices = []
    vf = take(lambda p: re.match(r"sfx/announcer/[^/]+/", p))
    for p in sorted(p for p in left if p.startswith("sfx/announcer/")):
        n = title(p)[0]
        own = [f for f in vf if f.split("/")[2] == n]
        if own:
            left.discard(p)
            packs["voice-" + re.sub("[^a-z0-9]+", "-", n.lower())] = [p] + own
            voices.append(dict(id=p, n=n, a="", f=[p] + own, r=p in released,
                               c=len(own)))
            vf = [f for f in vf if f not in own]
    left.update(vf)

    packs["base"] = sorted(left)
    fixed = sorted({x for p in left if p in need for x in need[p]} |
                   {"t:Classic"} |
                   {f"b:{b}.png" for b in OLD_BACKS if b + ".png" in backs})

    alt = {}
    if g["compact"]:
        ogg = [p for k, v in packs.items() if "music" in k for p in v
               if p.endswith(".ogg")]
        with ThreadPoolExecutor() as ex:
            alt = dict(zip(ogg, ex.map(lambda p: compact(files[p]), ogg)))

    cat = {k: g[k] for k in ("code", "dir", "name")}
    cat.update(stamp=int(stamp), packs={}, fixed=fixed, previews=len(previews),
               summary=summary.decode("latin-1"),
               art={**{"t:" + n: v for n, v in tiles.items()},
                    **{"b:" + n: [v] for n, v in backs.items()}},
               maps=items, worlds=worlds, tours=tours, skins=skins,
               music=music, sfx=sfx, voices=voices)

    def write(name, listing):
        raw = b"".join(d for _, d in listing)
        z = gzip.compress(raw, 9, mtime=0)
        fn = f"packs/{game}-{name}-{hashlib.sha256(z).hexdigest()[:10]}.pack"
        with open(f"{OUT}/{fn}", "wb") as f:
            f.write(z)
        cat["packs"][name] = dict(u=fn, z=len(z),
                                  f=[[p, len(d)] for p, d in listing])

    write("root", sorted(root.items()))
    write("silence", sorted(silence().items()))
    for k, v in packs.items():
        write(k, [(p, files[p]) for p in v])
        small = [(p, alt[p]) for p in v if p in alt]
        if small:
            write(k + "@small", small)
    assert sorted(sum(packs.values(), [])) == sorted(
        p for p in files if p not in unused and p != "maps/cache/mapsummary.txt")
    print(game, {k: len(cat[k]) for k in ("maps", "worlds", "tours", "skins",
                                          "music", "sfx", "voices")},
          f"{sum(p['z'] for p in cat['packs'].values()) / 1e6:.0f} MB of packs")
    return cat


os.makedirs(OUT + "/packs", exist_ok=True)
for n in ("index.html", "style.css", "app.js", "build.js", "font.woff2",
          "font-LICENSE.txt"):
    if os.path.exists(f"{HERE}/{n}"):
        shutil.copy(f"{HERE}/{n}", OUT)
open(OUT + "/.nojekyll", "w").close()
catalog = {"smw": make("smw", sys.argv[2], sys.argv[4]),
           "scw": make("scw", sys.argv[3], sys.argv[5])}
with open(OUT + "/catalog.json", "w") as f:
    json.dump(catalog, f, separators=(",", ":"), ensure_ascii=False)
