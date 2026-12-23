# Super Mario War & Super Cat Wars LITE for the NES and SNES Classic Edition

Both games run under RetroArch on consoles modded with hakchi2 CE. They share
one libretro core and differ only in their game data and launcher.

## Install

| Game | Package |
|---|---|
| Super Mario War | [CLV-H-SMWCE.clvg](https://classicmods.net/repo/.repo/clvg/CLV-H-SMWCE.clvg) |
| Super Cat Wars LITE | [CLV-H-SCWCE.clvg](https://classicmods.net/repo/.repo/clvg/CLV-H-SCWCE.clvg) |

1. Install the RetroArch mod in hakchi2 CE (made for RetroArch 1.9.10 Ozone).
2. Add the package to hakchi2 CE and sync.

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

Finished packages are written to `hakchi/out`. The package script takes the
game data and icons from the released packages above, because they are not
stored in this repository.

The released packages are built with these scripts, from the source in this
branch.

## What is here

- `smw/`, `scw/`: launcher and menu entry for each game
- `common/`: controller layouts and core info used by both
- `build-core.sh`: cross-compiles the core
- `build-package.sh`: assembles an installable package

## Credits

- Super Mario War: Florian Hufsky, Michael Schaffer (Two52) and contributors,
  after the original Mario War by Samuele Poletto
- Super Mario War 2.0: [mmatyas](https://github.com/mmatyas/supermariowar)
- [libretro core](https://github.com/libretro/superbroswar-libretro): Philippe Simons
- Super Cat Wars LITE: Hexelectron, based on Super Cat Tales by Neutronized
- NES and SNES Classic Edition packages: DNA64 (viral_dna)

This is an unofficial fan project, not affiliated with or endorsed by Nintendo.
