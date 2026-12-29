# Half-Life: Blue Shift on the page

## Why

Blue Shift is the one single-player Half-Life expansion that the page does not offer. The owner asked for it, as the full game: no official demo of it was found to offer in its place.

## Approaches

1. **A third build of the game code, as Opposing Force has one** (chosen). `hlsdk-portable` has a `bshift` branch that builds Blue Shift's two libraries. It costs one more build and two more files in the site, and nothing that Half-Life or Opposing Force use changes.
2. **Blue Shift's data with Half-Life's own libraries.** Nothing to build, and wrong: Blue Shift has game code of its own (its items, scientists and triggers).
3. **Only its opening, cut from the full game.** Puts less of the game online and takes more work to choose the files. The owner chose the full game.

## Design

- **Game code.** `wasm/recipe/versions.env` names `HLSDK_BSHIFT_COMMIT`, `8cffc250`: the `bshift` branch at its merge of the same `master` commit that the Opposing Force build has, so both are of one age on this engine. `wasm/build.mjs bshift` builds it into its own folder, and `wasm/pack-web.mjs` publishes `hlsdk/bshift/dlls/bshift_emscripten_wasm32.wasm` and `hlsdk/bshift/cl_dlls/client_emscripten_wasm32.wasm`.
- **Engine.** Nothing changes. It reads Blue Shift's map format (the swapped lumps), and asks for the library that `liblist.gam` names for Linux, `bshift`, which is the name the game code is built under.
- **The page.** An entry after Opposing Force: `bshift`, "Blue Shift", "The full game", the mod folder `bshift`, started on `ba_tram1`, with the Half-Life archive under it (`hl1.zip`), as Opposing Force has.
- **Data.** An archive of the owner's `bshift` folder, left out of it: the libraries, saved games, the player's own settings, Steam's and Windows' driver files, the music (Retail's archives have none) and every file that is byte for byte one that the Half-Life archives already give, except settings, key lists and texts, which stay so that the mod's folder says them itself. Added from the installed Half-Life: `sound/plats/vehicle_ignition.wav`, which Blue Shift asks for and the Half-Life archives lack. No HD models, as Retail has none. GitHub takes no file over 100 MB, so the maps go in a second archive if one would be too large.

## Non-goals

HD models, the music, the old page.

## Constraints

- The game data is published before the page that asks for it, and nothing is pushed without the owner's approval.
- A test opens no window on the desktop, takes no focus and makes no sound.

## Tasks

1. `HLSDK_BSHIFT_COMMIT` and the `bshift` target of `wasm/build.mjs`; the two files in `wasm/pack-web.mjs` (`--bshift=`). Tests: `build.test.mjs`, `pack.test.mjs`, `pack-shell.test.mjs`.
2. The entry in `wasm/web/games.js`, its libraries in `wasm/web/engine.js`, and what the page says about itself. Tests: `games.test.mjs`, `engine.test.mjs`, `shell-config.test.mjs`.
3. The data archives, and their sizes and SHA-256 in `games.js` (`wasm/check-data.mjs`).
4. Build, pack, and play it in a hidden browser: the maps load, the game code runs, a saved game is kept.
5. The README.
