# Changing renderer while a game runs: implementation plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** WebGL 2 to Software and back in a running game, with no page reload and no save and load.

**Architecture:** The software renderer draws through the same WebGL 2 context as the other one. The page keeps a record of every texture the engine, its libraries and the models had made (outside the engine's
fixed memory), and on a change the new renderer makes each one again at the number it had; the engine then unloads one renderer library, loads the other, keeps the window, the models and the server, and sets the
running map up again as at a map's start.

**Tech Stack:** Xash3D FWGS (C) patched by `wasm/recipe/patches`, built by `wasm/build.mjs` with Emscripten; the page in `wasm/web` (ES modules); `node --test`; browser guards in `wasm/guards-check.mjs`.

**Spec:** `wasm/docs/specs/2026-12-29-renderer-live-swap-design.md`

## Global Constraints

- The engine's memory stays at a fixed 256 MB; the texture record's copies live outside it, on the browser's side.
- Engine changes are patches in `wasm/recipe/patches`, applied by `wasm/build.mjs` in the order of their names: a patch that builds on another sorts after it. No edits to engine sources in the tree.
- The window and the WebGL context are made once and kept over a change; no change to EmuShell or to other games.
- Speed gate: the software renderer through WebGL is no slower than today's way beyond the 10% that two measurements of one build differ by. If it cannot be made so, stop and ask the owner.
- A change asked for while a map loads waits for the map; it is never turned into a reload of the page. Dead, in a menu or in Deathmatch it happens like any other: nothing is saved.
- What the player chose for the menu is kept; where nothing was chosen, the new renderer's defaults (`menuDefaults` in `wasm/web/renderer.js`) apply at once.
- Test-first: each task's test is seen failing before its code. A browser check opens no window on the desktop and makes no sound (`openBrowser` of `wasm/regress/browser.mjs`).
- No commit and no push unless the owner asks: a task ends with its tests green. No local paths, accounts or machine names in any file.

## Review Focus

1. A choice made during a level change or while loading: it waits until the map is up, then applies once (tested in Task 7).
2. Two choices before the change runs (a double click, WebGL → Software → WebGL): only the last applies, and none if it is what runs already (Task 7).
3. Bullet holes, sprites and the player's weapon in view at the change: all still there after it (Task 7).
4. The window resized or Scale changed, then a change: the software picture is the right size and not sheared (Tasks 2 and 7).
5. The page hidden or the game paused at the change: no black or stale picture left when it is shown again (Task 7).

---

### Task 1: A renderer starts a second time in the browser (a try that is thrown away)

**Files:** a temporary patch in `wasm/recipe/patches` (removed at the end of the task); no tests are kept.

**Interfaces:** Produces only what is learnt, written under "Found in Task 1" at the end of this plan: what a second `R_Init` of each renderer does, and every static that stopped it.

- [ ] **Step 1:** Add a temporary console command `page_renderer_again <name>` in `engine/client/dll_int/ref_common.c` that runs `R_UnloadProgs()` then `R_LoadProgs()` of that renderer's library (no model is freed; the textures
  will be wrong, which is expected).
- [ ] **Step 2:** Build (`node wasm/build.mjs engine`, `node wasm/pack-web.mjs`) and, in a game of each renderer (`session.command`), run it five times, then one change to the other library.
  Expected: no abort and no trap; "Renderer … initialized" each time; the frames go on. Note every error line and the engine's memory (`session.memory()`) before and after.
- [ ] **Step 3:** If a renderer does not start again, find the static that stops it (`glw_state` is cleared by `GL_ClearExtensions`; `ref_soft`'s `R_Shutdown` frees neither `r_temppool` nor its commands) and write it down.
  If it cannot be made to start again with a patch, stop and ask the owner.
- [ ] **Step 4:** Remove the temporary patch; rebuild; `node --test wasm/test/*.test.mjs` passes.

---

### Task 2: The software renderer draws through WebGL (the speed gate)

**Files:**
- Create: `wasm/recipe/patches/ref-soft-gl-output.patch` (`ref/soft/r_main.c`, `ref/soft/r_glblit.c`)
- Create: `wasm/blit-speed-check.mjs` (one-time)
- Modify: `wasm/pack-web.mjs` (the file list's words for `xash3d/libref_soft.wasm`), `wasm/README.md`
- Test: `wasm/test/build.test.mjs`, `wasm/test/pack.test.mjs`, `wasm/guards-check.mjs`

**Interfaces:**
- Produces: in the browser build `ref_soft` always uses the GLES3 output (`glblit = !!Sys_CheckParm( "-glblit" ) || XASH_EMSCRIPTEN`); its `GL_SetupAttributes` asks what `ref/gl` asks (RGBA 8 bits each, depth 24,
  stencil 8, WebGL 2), since the context made first is the one both use; `R_Unlock_GLES3` puts the picture on screen with a draw call (the game bar counts those), with `glPixelStorei( GL_UNPACK_ALIGNMENT, 2 )`;
  one texture and buffer, made anew only when the size changes, the old ones deleted.

- [ ] **Step 1: Write the failing tests** in `build.test.mjs`, applying the `ref-soft-*` patches to a copy of `ref/soft` as the other renderer tests do:

```js
test('in the browser the software renderer draws through the WebGL context that the other renderer would have asked for', () => {
	// (tree: ref/soft with the ref-soft patches applied)
	assert.match(main, /glblit = [^;]*\|\| XASH_EMSCRIPTEN/);
	assert.match(blit, /REF_GL_DEPTH_SIZE, 24/);
	assert.match(blit, /REF_GL_STENCIL_SIZE, 8/);
	assert.match(blit, /GL_UNPACK_ALIGNMENT, 2/);
	assert.match(blit, /pglDrawArrays\(/);
	assert.match(blit, /pglDeleteTextures\(/);
});
```

  and in `guards-check.mjs` a guard `output`: in the software renderer at a window 1423 wide, the game bar's counter reads above 10, and the menu's band over the buttons differs from WebGL 2's by less than 8 levels
  (title off, as the `edge` guard does).
- [ ] **Step 2:** `node --test wasm/test/build.test.mjs` → the new test fails (no `XASH_EMSCRIPTEN` in `r_main.c`).
- [ ] **Step 3:** Write the patch; add its sentence to `pack-web.mjs` with a `pack.test.mjs` assertion for `ref-soft-gl-output.patch`.
- [ ] **Step 4:** `node wasm/build.mjs engine && node wasm/pack-web.mjs && node --test wasm/test/*.test.mjs` → all pass; `node wasm/guards-check.mjs --data=<folder> --only="edge|output"` → ok.
- [ ] **Step 5: The gate.** `blit-speed-check.mjs --data=<folder> --old=<site of the build before this task>` times the engine's frames (its `requestAnimationFrame` callbacks over 1 ms) in game, with the console
  open and on the menu, old and new in turn, three rounds, at 1421×978. Expected: each median of the new build ≤ 1.10 × the old one's. If not: speed up the output (`texSubImage2D` into the one texture first);
  still not: stop and ask.

---

### Task 3: The page's record of textures

**Files:**
- Create: `wasm/web/texture-record.js`
- Test: `wasm/test/texture-record.test.mjs`

**Interfaces:**
- Produces: `createTextureRecord()` → `{ made(entry), freed(num), has(num), count(), at(index) }`. `entry = { num, name, flags, width, height, type, picFlags, pixels, palette }`: `pixels` and `palette` are
  `Uint8Array` or null (null pixels: made from the file of `name`); `made` keeps copies; `at(index)` answers entries in rising `num`.

- [ ] **Step 1: Write the failing tests**

```js
import { createTextureRecord } from '../web/texture-record.js';
const entry = (num, extra = {}) => ({ num, name: `t${num}`, flags: 0, width: 2, height: 1, type: 1, picFlags: 0, pixels: Uint8Array.of(1, 2), palette: null, ...extra });

test('what was made and then freed is not kept', () => {
	const record = createTextureRecord();
	record.made(entry(3)); record.freed(3);
	assert.deepEqual([record.count(), record.has(3)], [0, false]);
});
test('a number made again holds the new texture, and the list is in the numbers\' order', () => {
	const record = createTextureRecord();
	record.made(entry(9)); record.made(entry(2)); record.made(entry(9, { name: 'again' }));
	assert.deepEqual([record.count(), record.at(0).num, record.at(1).name], [2, 2, 'again']);
});
test('the pixels are a copy: the engine\'s memory changes under it', () => {
	const record = createTextureRecord(), pixels = Uint8Array.of(1, 2);
	record.made(entry(1, { pixels })); pixels[0] = 9;
	assert.deepEqual([...record.at(0).pixels], [1, 2]);
});
```

- [ ] **Step 2:** `node --test wasm/test/texture-record.test.mjs` → fails: module not found.
- [ ] **Step 3:** Implement `createTextureRecord()`.
- [ ] **Step 4:** The test passes; so does `node --test wasm/test/*.test.mjs`.

---

### Task 4: The renderers report their textures, and make one at a given number

**Files:**
- Create: `wasm/recipe/patches/engine-swap-textures.patch` (`engine/ref_api.h`, `engine/client/dll_int/ref_common.c`)
- Create: `wasm/recipe/patches/ref-soft-swap-textures.patch` (`ref/soft/r_image.c`), `wasm/recipe/patches/ref-webgl-swap-textures.patch` (`ref/gl/gl_image.c`)
- Modify: `wasm/pack-web.mjs`, `wasm/web/engine.js` (the record of Task 3, made as a game starts, and its callbacks)
- Test: `wasm/test/build.test.mjs`, `wasm/test/pack.test.mjs`

**Interfaces:**
- Consumes: the record of Task 3 through `Module.callbacks`: `textureMade(entry)`, `textureFreed(num)`, `textureCount()`, `textureAt(index)`, `textureReserved(num)`.
- Produces (`ref_api.h`, `REF_API_VERSION` 18):
  - engine functions for renderers: `void (*R_TextureMade)( int texnum, const char *name, int flags, const rgbdata_t *pic )` (`pic` NULL: made from the file of this name), `void (*R_TextureFreed)( int texnum )`,
    `qboolean (*R_SlotReserved)( int texnum )`
  - renderer function: `int (*GL_MakeTextureAt)( int texnum, const char *name, int flags, rgbdata_t *pic )` → `texnum`, or 0 where it could not be made
- Rules: a renderer reports from `GL_LoadTexture`, `GL_LoadTextureFromBuffer`, `GL_CreateTexture` (the engine's and the models' textures, the built-in `*default`, `*white`, `*gray`, `*black`, `*particle` among them),
  with the picture as loaded, before `GL_ProcessImage` changes it (skins and remaps then carry their pixels). What it makes for itself through `GL_LoadTextureInternal` (`*lightmapN`, `*dlight`) is not reported.
  Its allocator does not give a number that `R_SlotReserved` answers true for, except to `GL_MakeTextureAt`.

- [ ] **Step 1: Write the failing tests:** `build.test.mjs` applies every `engine-*`, `ref-soft-*` and `ref-webgl-*` patch, in order, to copies of the files they touch, and asserts for both renderers'
  `r_image.c` / `gl_image.c`: `R_TextureMade(` in the three entry points and not in `GL_LoadTextureInternal`; `R_TextureFreed(` in `GL_DeleteTexture`; `R_SlotReserved(` in `GL_AllocTexture`; a `GL_MakeTextureAt`;
  and `#define REF_API_VERSION 18`.
- [ ] **Step 2:** Run it → fails: no such patches.
- [ ] **Step 3:** Write the three patches and the file list's words (`pack.test.mjs` asserts each patch's name).
- [ ] **Step 4:** `node wasm/build.mjs engine && node wasm/pack-web.mjs && node --test wasm/test/*.test.mjs` → pass; a game of each renderer starts as before (`guards-check.mjs --only="quit|colour|edge"` → ok). A map
  (`c1a0`, three rounds) loads no more than 10% slower than before this task, and the record's bytes after `c1a0`, `of1a1` and `crossfire` are written under "Found in Task 4" below.

---

### Task 5: The engine changes its renderer

**Files:**
- Create: `wasm/recipe/patches/engine-swap-renderer.patch` (`engine/client/dll_int/ref_common.c`, `engine/platform/sdl2/vid_sdl2.c`, `engine/client/cl_main.c`, `engine/ref_api.h`)
- Create: `wasm/recipe/patches/ref-soft-swap-renderer.patch`, `wasm/recipe/patches/ref-webgl-swap-renderer.patch`
- Modify: `wasm/pack-web.mjs`
- Test: `wasm/test/build.test.mjs`, `wasm/test/pack.test.mjs`

**Interfaces:**
- Consumes: Task 4's `GL_MakeTextureAt` and the record's callbacks; Task 1's list of statics.
- Produces:
  - `page_renderer <name>` (restricted, as now) calls `void R_QueueRenderer( const char *name )`: the last name queued wins; nothing is queued where it is the running one.
  - `void R_ApplyRenderer( void )`, at the start of `Host_ClientFrame`: does nothing while `cls.state` is `ca_connecting`, `ca_connected` or `ca_validate`, or a level change is under way; else
    `qboolean R_ChangeRenderer( const char *name )` and `Module.callbacks.rendererChanged( name, ok )`.
  - renderer function `void (*R_DropMapData)( void )`: forgets what it hangs on the map's surfaces (polygons, lightmap places, surface cache, decal geometry).
  - `qboolean vid_keep_window`: while set, `R_Free_Video` and `R_Init_Video` leave the window and the context as they are; `R_Init_Video` still runs the renderer's own settings file (`R_GetConfigName`).
- `R_ChangeRenderer`, in this order: decals kept with `R_CreateDecalList`; `R_DropMapData`; `vid_keep_window`; `R_UnloadProgs` (never `Mod_FreeAll`); `R_LoadProgs` of the new one without `R_CreateBuiltinTextures`
  and `SCR_Init`; every record made again with `GL_MakeTextureAt` in the numbers' order; in a running map `R_SetupSky( clgame.movevars.skyName )`, `R_NewMap()`, `Mod_LoadDetailTextures( cl.worldmodel )` and the
  decals shot again. If the new one does not start, the same with the old one, and `ok` is false.
- The renderers free what a second start would make twice (`ref_soft`'s `r_temppool` and commands among them, and what Task 1 found).

- [ ] **Step 1: Write the failing tests:** `build.test.mjs` asserts, on the patched files: `R_QueueRenderer` and `R_ApplyRenderer` exist; the text of `R_ChangeRenderer` holds no `Mod_FreeAll` and holds
  `R_CreateDecalList`, `GL_MakeTextureAt`, `R_NewMap`, `R_SetupSky`; `R_Free_Video` returns early under `vid_keep_window`; `ref_soft`'s `R_Shutdown` frees `r_temppool`.
- [ ] **Step 2:** Run → fails.
- [ ] **Step 3:** Write the patches and the file list's words.
- [ ] **Step 4:** Build, pack, `node --test wasm/test/*.test.mjs` → pass. On the engine, with the page's callbacks standing in from the console of a harness session: `page_renderer soft` in a map, then
  `page_renderer webgl2`; expected: `r_refdll_loaded` follows, no error line, the frames go on.

---

### Task 6: The page asks the engine, and no longer reloads

**Files:**
- Modify: `wasm/web/engine.js` (`librariesOf`: both renderer libraries; `rendererChanged`), `wasm/web/app.js` (`changeRenderer`), `wasm/web/renderer.js` (`restartGame` goes;
  `restartForUpdate` and `takeRestart` stay), `wasm/web/select-pref.js`, `wasm/web/menu-look.js`, `wasm/web/menu-art.js`, `wasm/README.md`
- Test: `wasm/test/engine.test.mjs`, `wasm/test/renderer.test.mjs`, `wasm/test/menu-look.test.mjs`, `wasm/test/menu-art.test.mjs`

**Interfaces:**
- Consumes: `page_renderer`, `Module.callbacks.rendererChanged( name, ok )`, `createTextureRecord()`.
- Produces:
  - `startEngine({ …, onRendererChanged })`; `engineFiles(game)` lists `libref_webgl2.wasm` and `libref_soft.wasm` both.
  - `renderer.js`: `rendererDone( name, ok, { prefs, running, menus, toast } )`: where `ok`, keeps `renderer` and calls `refresh()` then `apply()` of each of `menus`; else puts the kept renderer back to
    `running` and toasts "The renderer could not be changed.".
  - `bindSelectPref` / `bindTogglePref`: `fallback` may be a function, read each time; each answers a `refresh()` that sets its control from what is kept now.

- [ ] **Step 1: Write the failing tests**

```js
test('a renderer that took over is kept, and the menu is told its defaults', () => {
	const kept = new Map(), calls = [];
	const menu = { refresh: () => calls.push('refresh'), apply: () => calls.push('apply') };
	rendererDone('soft', true, { prefs: { set: (k, v) => kept.set(k, v) }, running: 'webgl2', menus: [menu], toast: () => calls.push('toast') });
	assert.deepEqual([kept.get('renderer'), calls], ['soft', ['refresh', 'apply']]);
});
test('one that did not is put back, and the player is told', () => {
	const kept = new Map(), said = [];
	rendererDone('soft', false, { prefs: { set: (k, v) => kept.set(k, v) }, running: 'webgl2', menus: [{ refresh: () => said.push('refresh'), apply: () => said.push('apply') }], toast: (text) => said.push(text) });
	assert.deepEqual([kept.get('renderer'), said], ['webgl2', ['The renderer could not be changed.']]);
});
test('with nothing chosen, the menu takes the new renderer\'s defaults', () => {
	const kept = new Map(), select = Object.assign(new EventTarget(), { value: '' });
	const look = bindMenuLook({ prefs: { get: (n, d) => kept.get(n) ?? d, set: (n, v) => kept.set(n, v) }, select, command: () => {} });
	kept.set('renderer', 'soft'); look.refresh();
	assert.equal(select.value, 'pictures');
});
test('both renderer libraries are fetched with a game', () => {
	for (const lib of ['./xash3d/libref_webgl2.wasm', './xash3d/libref_soft.wasm']) assert.ok(engineFiles(game('hc')).includes(lib), lib);
});
```

- [ ] **Step 2:** Run → fail.
- [ ] **Step 3:** Implement; the game bar's renderer choice and `page_renderer` from the game's Video modes then end in the same place.
- [ ] **Step 4:** All tests pass.

---

### Task 7: The change on the real engine, guarded

**Files:** Modify `wasm/guards-check.mjs` (guard `swap`), `wasm/README.md` (the guard's line).

**Interfaces:** Consumes everything above.

- [ ] **Step 1: Write the guard**, failing against the site from before Task 5 (`--docs=`): for each entry: its first map, 60 frames, paused, a picture; change to the other renderer; the picture held
  against a fresh start's in that renderer at the same place (mean difference under 3 levels, as the harness's `pixelDifference`); change back, held against the first. Then in Hazard Course: twenty changes, memory after
  the twentieth ≤ memory after the second + 5%; a change with the menu open and with the console open; `map t0a0a` and `page_renderer soft` in one line (applies after the map is up, once); two choices in one line
  (only the last); a saved game loaded, then a change; three shots at a wall, then a change (the holes still there); a resize to 1001×700, then a change; the page minimised, a change, restored.
- [ ] **Step 2:** `node wasm/guards-check.mjs --data=<folder> --only=swap --docs=<old site>` → MISS (the page reloads or the engine only reports the choice).
- [ ] **Step 3:** On the new site → every line ok; fix what is not, each fix test-first.
- [ ] **Step 4:** The whole of `node wasm/guards-check.mjs --data=<folder>` → ok.

## Found in Task 1

Both renderers start again in the browser: five restarts in a row of each, 60 frames a second, memory flat (268 MB). What it took, which Task 5 does properly:

- **ref_soft** keeps its statics: `vid` (blend tables, an assertion on the second start), `tr`, `swblit`, `glbuf`, `sc_base`/`sc_rover`. It forgets them as it starts, and Task 5 also frees what they held.
- **ref_gl (WebGL 2) must keep the window and the context** (rebuilt, the layer that emulates old OpenGL finds no drawing program): under `vid_keep_window`, `R_Free_Video` only calls `GL_ClearExtensions` and
  `R_Init_Video( REF_GL )` only calls `GL_InitExtensions`.
- **`gl2_shim`** keeps its objects, so its memory must not be in `r_temppool` (the renderer frees it: a pool of its own); it installs its replacements again after `GL_InitExtensions` (it did so only on the first
  start); installing again must not save a replacement as the original (it then called itself forever); its arrays are allocated once. Its `GL2_ShimShutdown` corrupts memory in this build: it is never called.
- A change between the renderers cannot be tried before Task 2: the software renderer draws on a 2D canvas until then.

## Found in Task 4

The record after a map (WebGL 2), in the browser's memory and not the engine's 256 MB: `c1a0` 924 textures and 39.1 MB of pictures, `of1a1` 1097 and 59.4 MB, `crossfire` 757 and 37.3 MB. It does not grow
with level changes. `c1a0` loads 4% slower with WebGL 2 (461 ms against 442) and 6% with the software renderer (177 against 167), inside the 10% limit.

An entry holds `depth`, `mips`, `encode` and `fog` beside the fields of Task 3. `width` 0 means: made from the file of its name; `pixels` null beside a width: an empty picture of that size (`*cintexture`).

For Task 5:

- The replay builds each picture in memory of the engine's (`Image_Process` may give a picture another buffer).
- The player colours (`GL_ProcessTexture` of a remap) are not in the record: clear the remaps (`CL_ClearAllRemaps`) before the replay, so that they are made again.
- `R_LoadProgs` calls the engine's `R_Shutdown` where a renderer does not start, which frees the client's sprites: a change that falls back must not lose them.
- What the old renderer frees is kept quiet only during its `R_Shutdown` (`r_unloading`).
