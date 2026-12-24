# Super Bros War & Super Cat Wars for the NES, SNES and Genesis Classic Edition

Both games run under RetroArch on consoles modded with hakchi2 CE. They share
one libretro core and differ only in their game data and launcher.

For downloads, prerequisites and installation, see the
[main README](../README.md).

## Supported consoles

The launcher is written for the NES Classic, Famicom Mini, Famicom Mini Shonen
Jump, SNES Classic, Super Famicom Mini and Genesis / Mega Drive Mini. It detects
the console and picks the matching controller layout. The same package works on
all of them.

The Mega Drive Mini 2 is not supported.

## Controls

| Action | SNES / Super Famicom | NES / Famicom / Shonen Jump | Genesis / Mega Drive Mini |
|---|---|---|---|
| Jump | A | A | C |
| Run / turbo | B | B | B |
| Use stored power-up | Y | D-pad Up | A |
| Pause | Start | Start | Start |
| Exit match | Select | Select | Mode (6-button pad only) |
| Back to the console menu | Select + Down | Select + Down | Reset button on the console (2x) |

To use your own layout, put a `smw_input_custom.cfg` in the game's data folder
(`smwce` or `scwce`). It overrides the built-in layouts.

If a game does not start, check `/tmp/CLV-H-SMWCE.log` or
`/tmp/CLV-H-SCWCE.log` on the console.

## Build from source

    pip install ziglang==0.17.1
    hakchi/build-core.sh
    hakchi/build-package.sh smw
    hakchi/build-package.sh scw

Finished packages are written to `hakchi/out`. The package script downloads the
game files from their public sources, pinned to an exact version:

- Super Bros War: [supermariowar-data](https://github.com/mmatyas/supermariowar-data/tree/95fd8a10340802b86baa5e3e1443b309963f72e9)
- Super Cat Wars 2.1.1: [console-sized game files](https://github.com/DNA64/supermariowar/releases/tag/scw-data-2.1.1),
  made from the [official download](https://gamejolt.com/games/supercatwars/627452) with `scw/prepare-data.py`

To change a game file, put your version in `overrides` inside that game's
folder, using the same path as the original.

## Make a release

Push a tag starting with `classic-mini-v`, and GitHub Actions builds the core
and both packages and attaches them to a draft release:

    git tag classic-mini-v1.0
    git push origin classic-mini-v1.0

Test the packages on a console, then publish the draft from the Releases page.

## The package builder page

`builder/` holds a web page where people choose their own maps, skins, music and
sounds, and can add files of their own. The browser puts the package together.

Each push to this branch that changes `hakchi/` makes the page again and puts it
on the `gh-pages` branch (see `.github/workflows/classic-mini-site.yml`). The
extra Super Cat Wars albums come from `super-cat-wars-2.1.1.7z`, the official
download, attached to the `scw-data-2.1.1` release.

`builder/previews/` holds one picture of every map. A new map without a picture
still works, but shows a blank tile.

## What is here

- `smw/`, `scw/`: launcher, menu entry, icons and file overrides for each game
- `common/`: controller layouts and core info used by both
- `build-core.sh`: cross-compiles the core
- `build-package.sh`: assembles an installable package
- `scw/prepare-data.py`: makes the console-sized Super Cat Wars files
- `builder/`: the package builder page and the script that makes it
- `RELEASE_NOTES.md`: text used for each GitHub release

## Credits

- Super Mario War: Florian Hufsky, Michael Schaffer (Two52) and contributors,
  after the original Mario War by Samuele Poletto
- Super Mario War 2.0: [mmatyas](https://github.com/mmatyas/supermariowar)
- [libretro core](https://github.com/libretro/superbroswar-libretro): Philippe Simons
- [Super Cat Wars](https://gamejolt.com/games/supercatwars/627452): EleCyon and Team SCW, based on
  Super Cat Tales by Neutronized
- NES, SNES and Genesis Classic Edition packages: DNA64 (viral_dna)

This is an unofficial fan project, not affiliated with or endorsed by Nintendo or SEGA.
