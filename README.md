# rail-shooter

**A calm, wordless 3D rail-flying game for small children: you can't fail, can't lose, and need no reading.**

## ▶ [Play it in your browser](https://marcelloavila.com/rail-shooter/)

Nothing to install. It works with a keyboard, a gamepad or touch.

You fly a little skimmer ship through soft pastel canyons. You pop grumpy puff-critters, collect glowing orbs and thread through gaps in giant walls across the sky. At the end you wake the Sky Gate so the sun rises.

![Six levels](docs/media/levels.png)

Every ship, critter, canyon, sound effect and music loop is made by code in this repository. There is no hand-made or third-party art or audio.

---

## Made for a 4-year-old
- **No fail state.** Bumps are soft boops. Nothing is ever lost, and if the child stops steering the ship keeps flying.
- **No text.** Every menu is a big icon, and meaning comes from shape, colour, motion and sound.
- **Gentle on the body.** The horizon never rolls, there's no screen shake or flashing, speed changes are eased, and the pace is slow.
- **Invisible help.** If the child keeps bumping into things, the game quietly widens the help and slows down. It never gets harder because the child is doing well.
- **Button-mash proof.** Any unbound button just honks.
- **A grown-up menu**, hidden behind a 3-second hold, holds settings, controller setup, reset and quit (English and Spanish).

## Play
Open **[marcelloavila.com/rail-shooter](https://marcelloavila.com/rail-shooter/)**.

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Steer | W A S D / arrows | left stick / d-pad | drag |
| Fire | hold Space | hold A / Cross | while touching |
| Honk | any other key | any other button | second finger |
| Pause | Esc | Start | ⏸ |
| Back to checkpoint | R | pause menu ↻ | pause menu ↻ |
| Grown-up menu | **hold F1 for 3 s** | **hold Start + Select for 3 s** | **hold ⚙ for 3 s** |

In hover levels, pushing up makes the ship **hop**. For unusual controllers such as a PS2-to-USB adapter, open the grown-up menu, choose **Set up an unusual controller** and press each button when asked. After that, holding the pause button for 3 s opens the menu. Progress and settings are saved in the browser you play in.

**Offline on Windows or Linux:** the original Godot version, with the older look, is on the [Releases](../../releases) page.

## Levels
| # | Level | Vehicle | Idea |
|---|---|---|---|
| 1 | Meadow Canyon | Kite (air) | learn to steer and fire; one huge gap |
| 2 | Sunrise Dunes | Sled (hover) | ride the dunes, hop over rocks |
| 3 | Cloud Ridge | Kite | three walls, each gap a bit smaller |
| 4 | Crystal River | Sled | narrow pink gorge, crystals, arches |
| 5 | Mist Peaks | Kite | floating islands, slowly sliding gaps |
| 6 | Sky Gate | Kite | the first canyon, giant-sized, at sunrise; the sleepy Guardian lights the Gate |

Each level takes about 3 minutes, with checkpoints along the way. The title screen marks finished levels with a star and unlocks ship colours.

---

## How it's made
**The web version** (`web/`) is plain JavaScript with [three.js](https://threejs.org) and no build step. Every model is a few lines in [`web/art.js`](web/art.js); see them all in the [model gallery](https://marcelloavila.com/rail-shooter/gallery.html). To run it yourself: `python3 -m http.server 8000 -d web`. To check it: `web/test.sh`. Why it was rewritten: [`docs/WEB.md`](docs/WEB.md).

![Every model](docs/media/models.png)

**The original Godot version** is the rest of the repository:


```
tools/*.py ──► assets/*.glb, levels/*.json, assets/audio/*.wav, assets/ui/*.png ──► Godot 4 (GDScript) ──► one .exe
```

- **Geometry:** ships and critters are built from 2D silhouettes (Shapely). These are extruded, intersected, lathed and lofted with trimesh, then flat-shaded into one hue-shifted pastel palette as vertex colours. Textures aren't used anywhere.
- **Levels are data.** A spline rail plus a width/height profile produces a carved canyon ribbon with walls, gaps, rocks and islands. One generic loader in Godot plays any level JSON.
- **Audio:** sine voices, soft envelopes, low-pass filtering and a small reverb. The music is a pentatonic loop per level, an integer number of bars long so it loops seamlessly.
- **Checks:** budget, geometry and audio checks fail the build if anything is too heavy, too sharp, too narrow or too loud.
- **Test bots:** they play every level only through input actions. A "good pilot" follows the orbs; a "bad pilot" mashes at random. Both must finish every level.

![Review sheet](docs/media/pipeline.png)

## Build the Godot version from source
Requirements: [Godot 4.7.2](https://godotengine.org/download) (as `godot` on PATH), Python 3.10+.

```bash
pip install shapely trimesh numpy scipy pillow mapbox_earcut manifold3d
python3 tools/build_all.py          # regenerate every asset, level and sound (+ budget/geometry/audio checks)
tools/run_tests.sh                  # import, compile check, input/save fuzz, bots on every level, screenshots
godot --path .                      # play from source
godot --headless --export-release "Windows" build/windows/rail-shooter.exe   # needs export templates
```

Useful flags (after `--`): `--level=N` starts a level directly, `--bot=good|bad` runs an autopilot, `--shots` takes a screenshot tour, `--check` compile-checks all scripts, and `--test` runs the input/save self-test.

### Add a level
1. In `tools/levels.py`, add a `level_N()` function: rail control points, a corridor profile, walls with gaps, orbs and critters (using the `orb_line` / `orb_ring` / `group` helpers), and checkpoints. Then add it to `DEFS`.
2. Add a palette block in `tools/palette.py`.
3. Run `python3 tools/build_all.py`. The game picks the level up automatically.

### Project layout
```
tools/      Python generators, build_all.py, run_tests.sh
scripts/    systems/ (Save, Bindings, AudioBus, Game) · game/ (level runner, ship, enemy) · ui/
scenes/     title, level runner, sticker book, parent menu, ending
assets/     generated meshes, audio, icons, palette   levels/  generated level JSON
tests/      bot pilot                                   docs/    design, decisions, iteration log, screenshots
```

## Status and ideas
It's playable start to finish, with outlines, biome props (trees, boulders, crystals, clouds, an old crashed ship) and bird flocks. Ideas for later:
- Richer, human-composed music.
- More critter behaviours and a bigger celebration at each level's end.

The design notes and the full decision log are in [`docs/`](docs/).

## License & credits
- **Code and generated assets:** [MIT](LICENSE).
- **How it was made:** the prompt that created this project is in [`PROMPT.md`](PROMPT.md).
- **Third-party components:** see [`LICENSES.md`](LICENSES.md).
- **Built with** [three.js](https://threejs.org) (web) and [Godot Engine](https://godotengine.org) (original), both MIT.
