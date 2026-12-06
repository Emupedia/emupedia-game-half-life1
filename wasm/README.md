# Half-Life in the browser

> [!IMPORTANT]
> ## Slopcoded with AI
>
> The web page, the packing script, the local server, the tests and the documents in this folder were written by an AI (Claude, through Claude Code), with a human giving
> the directions. It was not written by hand and has had no human code review. The engine and game code are other people's work: see
> [`docs/half-life-family.html`](docs/half-life-family.html).

Half-Life on Xash3D FWGS, compiled to WebAssembly with a WebGL2 renderer. The published site is `docs/` at the root of the repository.

## Layout

| Path | What it is |
|---|---|
| `web/` | The page: menu, data loading, engine start, saved games, the `sw.js` that retires the old service worker |
| `pack-web.mjs` | Writes `../docs/` from `web/` and the verified engine build |
| `serve.mjs` | Local server for `../docs/` and the game data |
| `test/` | Tests |
| `recipe/` | The webxash3d-fwgs 1.2.2 build recipe, copied unchanged |
| `hlsdk-portable/` | The game libraries' source (submodule) |
| `docs/` | Design, plan, lineage page and the list of published files |

The root `docs/` is the website; `wasm/docs/` is about the project.

## Use

```bash
node --test "wasm/test/*.test.mjs"     # tests (Node 24); they need the game data folder (HL_DATA)
node wasm/pack-web.mjs                 # write docs/ ; --engine=<folder> for another copy of the verified build
node wasm/serve.mjs                    # http://127.0.0.1:8123/emupedia-game-half-life1/ ; --port=, --data=
```

`pack-web.mjs` takes the engine from `../xash3d-fwgs-yohimik.git/browser-1.2.2` by default and refuses any file that does not match that folder's `SHA256SUMS`.

## Saved games and settings

F6 saves quickly and F7 loads. The page binds both at the end of `valve/config.cfg` after unpacking, making that file where the data brings none (`web/keys.js`): the
`hc.zip` and `uplink.zip` configs leave the keys unbound, and in the other two the in-game menu could not tell which they were. The data files are not changed.

The in-game menu also expects Valve's `resource/gameui_english.txt` for much of its text. The page writes one with its own words, plus the chapter names that saved games are
listed under, taken from the game's `titles.txt` (`web/menu-text.js`).

Saved games are kept in the visitor's browser (IndexedDB), one database per menu entry, named `/emupedia-half-life-saves/<entry>`; see `web/saves.js`.

Key bindings and settings are kept per entry too, in localStorage under `emupedia-half-life-settings/<entry>`; see `web/settings.js`. They are copies of the engine's
`config.cfg` and `opengl.cfg`, taken when a settings screen is confirmed, when the game quits, and when the tab is hidden or closed. Screen size and window mode are not kept.

Clearing the site's data, which on emupedia.net covers every page there, removes both. With two tabs on the same entry, the one that writes last decides what is stored.

The engine's sound goes through a ScriptProcessorNode (Emscripten's SDL2) whose buffers the browser asks the page's main thread to fill; a buffer that arrives late is played as
silence, a click, and the sound then runs that much behind. The page has the node ask for buffers of 2048 frames and gives the engine them in the two pieces of 1024 it asks for
(`web/audio.js`). Measured with a recorder on the node's output, in Chrome on a an older laptop GPU and with the page made busy for 35 ms every 120 ms: 195 of 884 buffers were damaged
before and 4 after; with the page busy for 20 ms, 70 before and none after. The cost is one more piece of delay, 23 ms. What is left of the roughness of the voices is in the
sound files and the engine: they are 8-bit at 11025 Hz, and the engine upsamples them by repeating samples (upstream removed its linear and cubic upsampling in `7217c7f1`).

Day One's `gameinfo.txt` names a training map that `dayone.zip` does not have, and choosing "Hazard course" in the in-game menu then never loaded. The page drops that line
after unpacking when the map is missing (`web/training.js`). Hazard Course has its own entry on the page.

## Game data

None belongs here. The page loads its game data from `DATA_BASE` (`web/games.js`), which needs `hc.zip`, `uplink.zip`, `dayone.zip`, `hl1.zip`, `hl1maps.zip`, `hc-gfx.wad` and `media/`. The sizes in
`web/games.js` must equal the files: change both together, or the page rejects the download.

## Publishing

1. Push `wasm-port`.
2. On GitHub: Settings, Pages, Deploy from a branch, `wasm-port`, folder `/docs`.
3. Make sure `hc-gfx.wad` is published in the game data.

## Building the engine

`recipe/` is a byte-for-byte copy of the scripts that produced the published binaries. It expects the layout of the webxash3d-fwgs 1.2.2 monorepo, not of this repository, and has
**not** been run from here. It needs Docker.
