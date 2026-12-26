# Decisions

Format: reading taken — reason — how to change.

## Setup (step 0, 2026-10-13)
- **Dev OS:** WSL2 Ubuntu 24.04 on Windows. The player's machine is the Windows host, so the shipped export target is **Windows x86_64**; Linux is used for development and tests. — Change via `export_presets.cfg`.
- **Godot 4.7.2-stable** (latest stable at the time), installed to `~/.local/bin/godot`. — Pinned in README + `project.godot` features.
- **Screenshots work** through WSLg (`DISPLAY=:0`) on Mesa llvmpipe (software GL), so no xvfb is needed. Frame times measured under llvmpipe are **not** representative; the 60 fps check has to happen on the Windows build.
- **Python 3.12** with shapely, trimesh, numpy, pillow, scipy, mapbox_earcut, manifold3d. **cairosvg was skipped**: UI icons are drawn with Pillow polygons directly, so no system cairo is needed.
- **Audio format: WAV** (16-bit mono, 22.05 kHz). No OGG encoder is available, and the spec allows WAV. Loops use Godot's import loop flags.
- `reference/pixel_pipeline.md` is **absent**, so the helpers are written fresh (minimal `ease`, `pulse`, `wave`).
- References: there was no web research pass (budget). Design follows general known principles; this is flagged.

## Budget mode (user instruction)
- "Sacrifice details in favour of budget; beautify later." So: fewer kit pieces, simpler generators, procedural primitives where a generator adds little; polish is deferred to iteration rounds.
- Outlines: skipped for now (flat shading + fog carry readability).
- Retro mode: implemented as a viewport `scaling_3d` / stretch setting rather than a separate SubViewport tree (cheaper, same look).

## Gameplay readings
- "Hop" for hover = `steer_up` raises the target height (up to +6 m) and it springs back when released.
- Walls: the ship cannot pass through solid. Instead of physics, the runner checks the ship's cross-section position against the wall's gap polygon as the rail reaches the wall; if outside, the rail eases to a stop and the assist drifts the ship toward the gap after 3 s (levels 1–2: magnet always on).
- Collisions with terrain are handled analytically (corridor bounds per rail distance), not with physics bodies: cheaper and they can never trap the ship.

## Scope change (user, 2026-10-13)
- **Close at 2 levels.** Level 1 Meadow Canyon (AIR) and Level 2 Sunrise Dunes (HOVER) are complete. Levels 3–6 appear in the sticker book as "under construction" tiles (a crane/cone icon, not selectable). The ending + credits play after Level 2 for now. Adding a level = add a `level_N()` def in `tools/levels.py` + `DEFS` entry; the book unlocks it automatically when `levels/level_N.json` exists.
- Gate A was not held as a hard stop: with the smaller scope the user asked to close, so it proceeds to a complete build. A real playtest is still pending (see the playtest guide).
- **Pause-menu restart = last checkpoint** (gentle); keyboard `R` tap = checkpoint, hold 1 s = whole level.
- **Rail follower:** a custom frame from `Curve3D.sample_baked` instead of `PathFollow3D` (the up vector is always world-up, so the horizon never rolls).

## All levels (user, 2026-10-13, later)
- Levels 3–6 were added as data in `tools/levels.py`. Sliding gaps (L5) move the wall and its trim nodes and the gap polygon sideways, and a ship inside the thickness rides along. Colour unlocks are back to L2/L4/L6.
- **Guardian:** it drifts 70 m ahead of the ship and holds the rail before the Gate. Each hit lightens its material, and at hp 0 it "falls asleep": it shrinks and floats up to hang in the Gate as a small glowing lamp, and the Gate lights. If the child never fires, it dozes off after 45 s, so the ending is never blocked.
- **Bug found by the bad-pilot bot:** a ship parked at a wall's front face was treated as "inside the wall" and frozen. The fix applies the thickness rule only strictly inside the wall. Verified with 4 extra seeds × 6 levels.
- **Sound** "make it smooth": 32 kHz, sine voices, raised-cosine attacks, low-pass, small comb/allpass reverb, all peaks lowered by 4–6 dB, engine bed changed from a hum to soft wind, and runtime anti-stacking (70 ms per sound, max 2 copies).

## Round 8–10 (user feedback: "still crispy, squared digital hum", props, outlines, 150 %, pause bug)
- **Crispy** came from Godot's default lossy QOA WAV import (fixed earlier: `[importer_defaults] wav compress/mode=0`). The **periodic buzz** came from the feedback-comb reverb; it was replaced with convolution against a smooth noise impulse. Audio now renders at 44.1 kHz = Godot's mix rate.
- **Outlines** are baked inverted hulls (`meshkit.outline_shell`), not a material `grow` pass: flat-shaded meshes split apart under `grow`. Actor triangle budgets were doubled to include the shells.
- **Props** are merged per 400 m chunk (few draw calls). Each prop asserts it sits fully outside the corridor and is placed on the sampled terrain height.
- **Pause:** at most one pause screen; the parent menu owns input while open and returns to the existing pause screen. Covered by `--test`.
- **Tests pin `--speed=1.0`** so a family member's speed setting doesn't change the bot results.

## Rename (user, 2026-10-13)
- The game is now called **rail-shooter** (was the working title "Sky Skimmers"): window title, exe/binary names, README, credits. `PROMPT.md` keeps the original bootstrap prompt verbatim, so it still says "Sky Skimmers".
- Godot derives the user-data folder from `config/name`, so saves and bindings now live under `rail-shooter/`. Progress from the old "Sky Skimmers" folder is not migrated (only dev/test saves existed).

## Web version (user, 2026-12-26)
- **three.js without a build step, in `web/` on the `web` branch.** — Reasons and measurements in `docs/WEB.md`. — To undo: delete the branch; the Godot game is untouched.
- **rail-shooter goes first**, curious-for-speed after — it is the smaller one (one player, less code) and tests the art approach. — Order can be swapped, `art.js` helpers carry over.
- **Same rules and numbers as the Godot game** — a playtested feel should not change by accident; bot results match within a few seconds. — Constants are at the top of `web/game.js`.
- **Critters are drawn about 1.4x bigger and redesigned** (the crescent is now a bumblebee) — they were drawn less than half their hit size. — `web/art.js`.
- **Touch:** drag to steer, shooting is automatic while touching, a second finger honks — one hand is enough for a small child. — `web/main.js`, "Touch or mouse".
- **Title and sticker book are one screen** — one step less before playing. — `web/index.html`.
- **Unusual controllers are taught in the grown-up menu** (left, right, up, down, shoot, pause); a taught pad opens that menu by holding pause alone for 3 s — odd adapters have no reliable Select. — `web/pad.js`.
- **New ship colours open after levels 2 and 4**, like the Godot game. — `web/main.js`, `drawLevels`.
- **Published from `main`** (user, 2026-12-26) by a GitHub workflow that uploads only `web/` — the repo also holds the Godot project, which visitors don't need. — `.github/workflows/pages.yml`.
- **On a pad nobody has set up, Start or any unknown button works in the menus** — with the PS2 adapter, Start did nothing at first. — `web/main.js`, `readPad`.
