# Super Mario War & Super Cat Wars LITE for the NES and SNES Classic Edition

Both games run under RetroArch on consoles modded with hakchi2 CE. They share
one libretro core and differ only in their game data and launcher.

For downloads, prerequisites and installation, see the
[main README](../README.md).

## Supported consoles

The launcher is written for the NES Classic, Famicom Mini, Famicom Mini Shonen
Jump, SNES Classic and Super Famicom Mini. It detects the console and picks the
matching controller layout.

## Controls

| Action | SNES / Super Famicom | NES / Famicom / Shonen Jump |
|---|---|---|
| Jump | A | A |
| Run / turbo | B | B |
| Use stored power-up | Y | D-pad Up |
| Pause | Start | Start |
| Exit match | Select | Select |
| Back to the console menu | Select + Down | Select + Down |

To use your own layout, put a `smw_input_custom.cfg` in the game's data folder
(`smwce` or `scwce`). It overrides both built-in layouts.

If a game does not start, check `/tmp/CLV-H-SMWCE.log` or
`/tmp/CLV-H-SCWCE.log` on the console.

## Build from source

    pip install ziglang==0.17.1
    hakchi/build-core.sh
    hakchi/build-package.sh smw
    hakchi/build-package.sh scw

Finished packages are written to `hakchi/out`. The package script downloads the
game files from their public sources, pinned to an exact version:

- Super Mario War: [supermariowar-data](https://github.com/mmatyas/supermariowar-data/tree/c9e350c0c7ebdcb1ef9054f2d3acb63ff96091cd)
- Super Cat Wars LITE: [libretro content downloads](https://bot.libretro.com/assets/cores/Super%20Bros%20War/)

To change a game file, put your version in `overrides` inside that game's
folder, using the same path as the original.

## Make a release

Push a tag starting with `classic-mini-v`, and GitHub Actions builds the core
and both packages and attaches them to a draft release:

    git tag classic-mini-v1.0
    git push origin classic-mini-v1.0

Test the packages on a console, then publish the draft from the Releases page.

## What is here

- `smw/`, `scw/`: launcher, menu entry, icons and file overrides for each game
- `common/`: controller layouts and core info used by both
- `build-core.sh`: cross-compiles the core
- `build-package.sh`: assembles an installable package
- `RELEASE_NOTES.md`: text used for each GitHub release

## Credits

- Super Mario War: Florian Hufsky, Michael Schaffer (Two52) and contributors,
  after the original Mario War by Samuele Poletto
- Super Mario War 2.0: [mmatyas](https://github.com/mmatyas/supermariowar)
- [libretro core](https://github.com/libretro/superbroswar-libretro): Philippe Simons
- Super Cat Wars LITE: Hexelectron, based on Super Cat Tales by Neutronized
- NES and SNES Classic Edition packages: DNA64 (viral_dna)

This is an unofficial fan project, not affiliated with or endorsed by Nintendo.
