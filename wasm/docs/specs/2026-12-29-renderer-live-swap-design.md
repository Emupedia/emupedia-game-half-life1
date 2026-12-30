# Half-Life: changing renderer while a game runs

## Why

Choosing the other renderer (the game bar's Renderer, or Apply in the game's Video modes) saves the game, loads the page anew and loads the save. The player sees the page go, loses fullscreen, and waits
for the game to start again. The owner asked for the renderer to change while the game runs.

## Goals

- WebGL 2 to Software and back in a running game: no reload, no save and load, the game carries on where it was, with fullscreen and the held mouse kept.
- In every entry, any number of times, in a map, in the menu and with the console open.
- What the player chose for the menu (Menu style, HD backgrounds) is kept; where nothing was chosen, the new renderer's own defaults apply at once (`menuDefaults` of `web/renderer.js`).

## Non-goals

- Changing renderer in the desktop builds, or to any other renderer.
- Any change to EmuShell or to the other games.

## Anti-goals

- A change that can end the game, or leave a picture with missing or wrong textures.
- Memory that grows with each change.
- A slower game for a player who never changes renderer.

## Constraints

- Engine changes are patches in `wasm/recipe/patches`, applied by `wasm/build.mjs`.
- The engine's memory is a fixed 256 MB (`engine-optimize-speed.patch` drops the growth), and it has run out before.
- A library that the browser has loaded cannot be unloaded: each renderer's variables live on after it is shut down, and it must start again from them.
- A canvas is for one kind of context for good: 2D (what the software renderer draws with today) or WebGL.
- The engine has no change of renderer while running (its `R_Shutdown` says so) and frees every model when a renderer goes, the map among them, which the server's game is standing on.

## Approaches

1. **Restart only the engine inside the page**: save, quit, start a new engine with the other renderer on a new canvas, load the save. Far less engine work; a few seconds of loading, and EmuShell has to take
   a new canvas.
2. **Change the renderer inside the running engine** (chosen by the owner, 2026-12-29, over 1): the engine and the game stay; only what the renderer holds is built again. Much more engine work and testing.

Within 2, two further choices, both the designer's:

- **The canvas.** The software renderer already has a second way out, `-glblit`, which puts its picture on the screen with WebGL. Tried on the web build it draws, sheared by a fault in how its rows are
  aligned. Used always, with its faults mended (below), both renderers draw on the one canvas and nothing outside the engine changes. A second canvas would have needed EmuShell to change.
- **What holds a texture.** The game, the menu's library, the HUD and every model keep textures as numbers. Either every one of those is found and reloaded, or the new renderer gives each texture the number it
  had. The second: one place to get right instead of many, and nothing to do in the game's or the menu's libraries.

## Design

- **The software renderer draws through WebGL** in the web build, always. Its path has to be mended first: the rows' alignment; it must draw with a draw call, or the game bar's frame counter reads nothing (it
  counts draw calls); and it must reuse or delete its texture and buffers, which it now makes anew each time its buffer is set up.
- **The window and the context stay.** Both renderers free the video as they shut down (`R_Free_Video`), which destroys the context and the window: during a change they keep both.
- **Speed is the first gate**, before anything is built on the path: the software renderer through WebGL is no slower than today's way beyond what two measurements of one build differ by (about 10%). If it
  cannot be made so, the work stops and the owner is asked.
- **Both renderer libraries are loaded when a game starts**, so that a change downloads nothing.
- **A record of the textures.** Each renderer says to the engine every texture it makes for the engine, a library or a model: its number, name, flags and what it was made from (a file's name, or a copy of the
  pixels and bytes used). A model's skins and the player's colour remaps hand their pixels in by a side pointer (`Image_SetMDLPointer`), not in the bytes passed: the record takes those. The copies are kept
  outside the engine's fixed memory (the browser's side, where the game's files are), and the 256 MB is not raised. A texture that is freed leaves the record. Textures a renderer makes for itself (lightmaps, its own tables) are not recorded.
- **The change**, between two frames, started by the choice the page already hears (asked while a map is loading, it waits until the map is up;
  dead, in a menu or in Deathmatch it happens like any other, since nothing is saved): the old renderer shuts down, keeping the models; the new one starts, makes the recorded textures again at their numbers, its
  own at numbers that are free; then it takes up the running map as at a map's start (lightmaps, polygons or surface cache, sky, decals) without the server noticing. Its settings come from its own configuration
  file, as at a start.
- **The page** keeps the choice and tells the menu its defaults. The save-and-reload path goes.
- **If the new renderer does not start**, the old one is started again and the page says the renderer could not be changed.

## Risks, to be tried first

1. A renderer starting a second time in the browser, with its old variables. A throwaway try (change from a renderer to itself) comes before anything is built on it.
2. A texture that reaches the screen without passing through the record.
3. The memory the record's copies take.

## Testing

- The patches apply in their order, and the record's rules (made, freed, made again at the same number) are tested in code where they can be.
- On the real engine: in every entry, a change in a map and back, and the picture after it held against the picture of a fresh start in that renderer; twenty changes in a row with memory read after each;
  a change in the menu, with the console open, during a level change and after loading a save.

## Calls made while writing, to check

- A change asked for while a map loads waits for the map; it is never turned into a reload.
- The memory stays at 256 MB; the record's copies live outside it.
- The software renderer's way through WebGL must pass the speed gate before anything else is built.

## Left to the builder

The shape of the record and of the calls between engine and renderers, where in the frame the change happens, and what the patches are called.
