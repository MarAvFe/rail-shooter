# Web version

**Problem:** the game needs a Windows download, and its models are awkward to make and to change.
**For:** a small child, on the family PC with a controller, or a phone/tablet by touch. **Success:** open a link, play, same rules as before.

## Which stack

Measured 2026-12-26 on this game.

| | Godot, exported to web | three.js, no build step |
|---|---|---|
| Work | none, it exports and starts in Chrome as it is | rewrite of the game (`web/`, done) |
| Download | ~34 MB compressed (24 MB of it is WAV music that could shrink) | ~0.5 MB, plus ~3 MB of mp3 sound |
| Change a model | edit Python, rebuild `.glb`, import, export | edit `web/art.js`, reload `gallery.html` |
| All levels tested | minutes, in the engine | 7 s, in plain Node |
| Loses | - | editor, native exe, engine features |

**Choice: three.js.** The web alone did not justify a rewrite; the art did. The old look came from our Python generators, not from Godot:
they picked one of three colours per *triangle*, so shading came out jagged. The web version shades per *pixel*, so curves stay smooth.
The same fix is possible in Godot with a shader, but models would still pass through Python, files and an import step.

Not chosen: 2D sprites (ComfyUI) need every angle of every ship drawn consistently; Blender adds files only a person can edit; Babylon and PlayCanvas do the same job with more to learn.

## Files (`web/`)

- `art.js` every model as code. `world.js` canyon, walls, sky, scenery from `levels/*.json`. `game.js` the rules, no page needed. `main.js` screens and input. `pad.js` gamepads. `ending.js` the sunrise. `sound.js`.
- `levels/` is a copy of the Godot levels; `audio/` is the same sound as mp3; `vendor/` is three.js 0.188.0, unmodified except one import path in BufferGeometryUtils.
- Run: `python3 -m http.server 8000 -d web`, then http://localhost:8000 (models: `/gallery.html`). It needs a server; opening the file directly does not work.
- Check everything: `web/test.sh`.
- Live at https://marcelloavila.com/rail-shooter/. Every push to `main` publishes `web/` (`.github/workflows/pages.yml`).

## Left out

The retro pixel look, the credits card, offline use.
The level files still come from `tools/levels.py`.
