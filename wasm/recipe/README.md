# Reproducible WASM build: webxash3d-fwgs 1.2.2

Builds the three WASM packages of webxash3d-fwgs 1.2.2 from the sources in `../1.2.2-source`: `xash3d-fwgs` (engine WASM and TypeScript wrapper), `hlsdk-portable`, and `cs16-client`. The scripts are copies of the 1.2.1 ones in `../build`, with `BUILD-INFO.txt` reporting only the packages each run builds.

## Sources

`../1.2.2-source` is the monorepo at tag `xash3d-fwgs@1.2.2`, with every submodule at its pinned commit. No `.git` directories are included.

| Component | Path in the tree | Pin | Origin |
|---|---|---|---|
| Monorepo | `/` | tag `xash3d-fwgs@1.2.2` = `a2db71da` (tree `cbb31278`, 186 files) | Tag archive of `yohimik/webxash3d-fwgs`. The repo is now 404 on GitHub; Software Heritage has it. |
| Engine | `packages/xash3d-fwgs/xash3d-fwgs` | `f85aa0c8` (tree `fb1bdcc2`) | `ludufre/xash3d-fwgs`, branch `merged`: "Merge pull request #5 from ludufre/go-symbols" (2026-01-19). The monorepo's `.gitmodules` names `yohimik/xash3d-fwgs`, which is now deleted. |
| Engine submodules (15) | `packages/xash3d-fwgs/xash3d-fwgs/3rdparty/...` | Gitlinks of `f85aa0c8` | Each upstream repo, at its pinned commit. URLs as in the engine's `.gitmodules`. |
| Engine nested submodules (3) | `3rdparty/bzip2/bzip2/tests/input/bzip2-testfiles`, `3rdparty/mainui/miniutl`, `3rdparty/vgui_support/vgui-dev` | `35405e1f`, `5cdeff6c`, `93573075` | `gitlab.com/bzip2/bzip2-testfiles`, `FWGS/miniutl`, `FWGS/vgui-dev` |
| cs16-client | `packages/cs16-client/cs16-client` | `2490c5e9` (tree `1a95da80`) | `Velaron/cs16-client`, commit "feat: modules update" (2025-10-19). The monorepo's `.gitmodules` names `yohimik/cs16-client`, which is now deleted. |
| cs16-client nested | `3rdparty/ReGameDLL_CS` `1bffd442`; `3rdparty/ReGameDLL_CS/regamedll/extra/cssdk` `a09ee092`; `3rdparty/mainui_cpp` `e6d8da7e`; `3rdparty/mainui_cpp/miniutl` `66bb8ce9`; `3rdparty/miniutl` `66bb8ce9`; `3rdparty/yapb` `34772be5`; `3rdparty/yapb/ext/crlib` `b5f7ccc2`; `3rdparty/yapb/ext/linkage` `a21540a5` | Gitlinks of the cs16-client commit and of each nested commit | `s1lentq/ReGameDLL_CS`, `s1lentq/CSSDK`, `FWGS/mainui_cpp`, `FWGS/MiniUTL`, `yapb/yapb`, `yapb/crlib`, `yapb/linkage`. The `.gitmodules` files name `yohimik/ReGameDLL_CS` and `yohimik/mainui_cpp`, which are deleted. |
| hlsdk-portable | `packages/hlsdk-portable/hlsdk-portable` | `8f97b6c9` (tree `e49709e7`) | `FWGS/hlsdk-portable`, commit "feat: minify" (2025-10-19). The monorepo's `.gitmodules` names `yohimik/hlsdk-portable`, which is now deleted. |
| hlsdk-portable nested | `vgui_support` `99108598`; `vgui_support/vgui-dev` `93573075` | Gitlinks of the hlsdk-portable commit and of vgui_support | `FWGS/vgui_support`, `FWGS/vgui-dev` |

Engine submodule pins that changed from 1.2.1: `3rdparty/mainui` `68f60ee4` → `0659b939`, `3rdparty/maintui` `abe56ff6` → `e5f143ee`, and `3rdparty/library_suffix` is new (`73569f7c`). The other 12 are unchanged. cs16-client and hlsdk-portable keep the 1.2.1 pins.

How the tree was assembled:

1. Extract the tag archive into the monorepo folder (186 files).
2. For the engine, cs16-client, hlsdk-portable, and every nested submodule: `git init`, `git remote add origin <url>`, `git fetch --depth 1 origin <sha>`, then `git -c core.autocrlf=false -c core.eol=lf checkout FETCH_HEAD`. Fetching by SHA checks each object against its hash.
3. Copy each working tree into place without `.git`, placing each nested submodule at its path in its parent.

This is a normal git checkout, so files whose `.gitattributes` says `eol=crlf` have CRLF in the working tree, as they would on any platform. Examples: the C and C++ sources of ReGameDLL_CS, and the Visual Studio files of opus and opusfile. On Windows, bzip2, opus and opusfile set `* text=auto`, so their checkout needs `core.eol=lf`, or every text file gets CRLF.

The 1.2.1 copy of cs16-client was not this checkout: its ReGameDLL_CS C and C++ files were LF, and its `regamedll/extra/cssdk` folder was empty. The 1.2.1 build compiled that copy. Building cs16-client from this tree gives byte-identical output at the same timestamp (see Results), so the difference did not change the build.

Verification (2026-10-11): each checkout was re-hashed through git's own index: `read-tree <commit>`, `add -A`, `write-tree`. The result matched the commit's tree id for the engine, its 15 submodules and 3 nested submodules, cs16-client and its 8 nested submodules, and hlsdk-portable with vgui_support and vgui-dev. The `write-tree` step normalizes line endings the way git does, so it confirms the content of every file. The monorepo's 186 files were checked blob by blob against the tree in Software Heritage's copy of tag 1.2.2 (`cbb31278`).

## Pins (`versions.env`)

| Input | Pin | Why |
|---|---|---|
| Compiler container, xash3d-fwgs | `emscripten/emsdk:4.0.23`, by digest `sha256:86537645…bcde62` | The image `packages/xash3d-fwgs/Dockerfile` uses at 1.2.2. |
| Compiler container, hlsdk-portable and cs16-client | `emscripten/emsdk:4.0.17`, by digest `sha256:10ee8f47…7825` | Their 1.2.2 Dockerfiles still use 4.0.17, as in 1.2.1. |
| `SOURCE_DATE_EPOCH` | 1768858129 (2026-01-19 21:28:49 UTC) | Committer time of `a2db71da`. Sets file times, `__DATE__`/`__TIME__`, and the cs16-client build date. A value already set in the environment overrides it. |
| YaPB graphs | `yapb/graph@49c16b38`, 25 files vendored under `vendor/yapb-graph` | Copied into the cs16-client build, so its CMake step does not download the moving `master` branch. Same as 1.2.1. |
| Node / pnpm | 22.23.3 / 10.34.6 | Same as the 1.2.1 build. |

Changes from the upstream Dockerfiles are the same as in 1.2.1. All three pin the base image by digest and copy in `build-date.h`, and `EMCC_CFLAGS` gains `-Wno-builtin-macro-redefined -include /build/build-date.h`. cs16-client also takes `SOURCE_DATE_EPOCH` as a build argument for its patch (`patches/cs16-client-appversion-source-date-epoch.patch`, which stamps the build date from it) and copies in the YaPB graphs. The engine keeps `-s USE_SDL=2`.

## Build

```bash
PACKAGES="xash3d-fwgs hlsdk-portable cs16-client" build-1.2.2/build-wasm.sh <1.2.2-source> <work-dir> <out-dir>
build-1.2.2/verify.sh <out-dir>
build-1.2.2/compare-npm.sh <out-dir> 1.2.2
```

`compare-npm.sh` checks the engine only, against the published npm package. To compare cs16-client or hlsdk-portable with the 1.2.1 build at the 1.2.1 timestamp:

```bash
SOURCE_DATE_EPOCH=1761161253 PACKAGES=cs16-client build-1.2.2/build-wasm.sh <1.2.2-source> <work-dir> <out-dir>
build-1.2.2/verify.sh <out-dir> ../build/out/final-a
```

Timing: the cs16-client container step took about 8 minutes (482 s), and the engine build took about 5 minutes, after the emsdk images were pulled. Both need Docker with Linux containers (Docker Desktop on Windows) and Git Bash.

## Results (2026-10-11)

Outputs: `out/run1` (xash3d-fwgs), `out/hlsdk-cs16-run1` (hlsdk-portable and cs16-client at the 1.2.2 timestamp), and `out/cs16-epoch121` (cs16-client at the 1.2.1 timestamp).

- **xash3d-fwgs.** `verify.sh` passes (27 files). Against the published `xash3d-fwgs@1.2.2` npm package, 26 of 27 files are byte-identical. That includes `xash.wasm` (3,923,825 bytes), `raw.js`, `libref_webgl2.wasm`, `libref_soft.wasm`, `libmenu.wasm`, `filesystem_stdio.wasm`, and every `.js` and `.d.ts`.
- **xash3d-fwgs, the one difference.** `valve/extras.pk3` has the same 118 entries in the same order, with the same CRCs and sizes. Only the timestamps differ. npm's copy has 2026-01-19 21:30:12, the publishing machine's clock. This build has 21:28:48, which is `SOURCE_DATE_EPOCH` rounded to the zip format's 2-second resolution. The 1.2.1 build showed the same difference. So the engine recreated at `f85aa0c8` compiles to the same `xash.wasm` as the published 1.2.2 package.
- **hlsdk-portable** (`valve/cl_dlls/client_emscripten_wasm32.wasm`, `valve/dlls/hl_emscripten_wasm32.wasm`). Both files are byte-identical to the 1.2.1 build. That holds even though `SOURCE_DATE_EPOCH` changed, because these binaries embed no build date.
- **cs16-client** (five files). At the 1.2.2 timestamp, `menu_emscripten_wasm32.wasm` is identical to 1.2.1. The client, cs, and yapb DLLs and `extras.pk3` differ only where the build date and time are embedded. For example, the cs DLL's `Build date: 19:27:33 Oct 22 2025` becomes `Build date: 21:28:49 Jan 19 2026`, and `extras.pk3` carries the new entry times. At the 1.2.1 timestamp, all five files are byte-identical to the 1.2.1 build. So the canonical tree produces the same cs16-client output as the copy the 1.2.1 build used.
- The cs16-client build logs `fatal: not a git repository` from ReGameDLL's `appversion.sh`, because the tree has no `.git`. The script falls back and the outputs are unaffected, as in 1.2.1.

## The site's engine (`wasm/build.mjs engine`)

What is above is the record of how the published 1.2.2 package was built. The site's engine is a newer one, and it is this repository's own tree: Xash3D FWGS `c4107169` (2026-12-30), with the browser commits
of github `ololoken/xash3d-fwgs` (its master at `207430fc`, the same line of browser work as the branches the page ran before) merged in. Two things of ours go on top. That layer runs the engine in a blocking
loop with JSPI, which not every browser has: the port keeps the browser's frame loop (`emscripten_set_main_loop`) and tells the page of a written file without waiting for it. And one fix that the layer lacks
(`filesystem/sys.c`: the engine stays in the folder that the page put it in; without it every game shuts down as it starts). Its main menu has no Custom game button: the menu hides it where the engine cannot
start itself again, which a page's cannot. Its submodules that changed from 1.2.2: `3rdparty/mainui` `0659b939` → `a247761a` (with `miniutl` `261460a7`), `extras/xash-extras` `0c83a63d` → `f1d05ec1`,
`MultiEmulator` → `e369abc2`, `libbacktrace` → `0b9b49cf`, and `mpg123` `20c59b07`, new in it, which plays the MP3 files; mbedTLS is left out of the build (`--disable-mbedtls`: the engine's HTTPS is for a
desktop).
`xash.wasm`, `raw.js`, the renderers, the menu, the file system and `extras.pk3` are all of one build, of that tree with the patches of `patches/`, applied in the order of their names:

- `engine-cvar-export.patch` adds `Wasm_CvarValue(name)` to `engine/common/cvar.c`, exported like `Cmd_ExecuteString`: the value of a cvar (`Cvar_VariableValue`, which answers 0 for one that does not exist). The page reads
  the engine's `brightness` and `gamma` with it, a few times a second, to move the sliders of its game bar with those of the game's own Video options: `ccall('Wasm_CvarValue', 'number', ['string'], [name])`. It also adds
  `Wasm_CvarString(name)`, the text of a cvar (`Cvar_VariableString`; "" for one that does not exist), read with `ccall('Wasm_CvarString', 'string', ['string'], [name])`: the axis binding of the gamepad,
  `joy_axis_binding` ("sfpyrl", a letter for each axis), is text, and the game bar's Gamepad controls show it.
- `engine-key-binding-export.patch` adds `Wasm_KeyBinding(name)` to `engine/client/input/in_keys.c`, exported like `Cmd_ExecuteString`: what a key does, by the name the `bind` command knows it
  by (`Key_StringToKeynum` is static). The page reads the player's bindings with it for the game bar's Redefine keys, with `ccall('Wasm_KeyBinding', 'string', ['string'], [name])`.
- `engine-sound-smoothing.patch` makes smoothing the default (`s_lerping 1`). The mixer raises 11025 and 22050 Hz sounds to 44100 Hz; without smoothing it repeats each sample, which adds tones that the sounds
  do not have. This engine's mixer draws a straight line between two samples when asked, and is not asked by default. (The engine before it had no smoothing left, and the patch put the older code back, with a
  cubic curve: see below.)
- `engine-endian-define.patch` gives `XASH_BIG_ENDIAN` the value 0: this engine reads it as 0 or 1, and the pinned `3rdparty/library_suffix` defines it only where it is 1.
- `mainui-emscripten-build.patch` adds the lines that know Emscripten to the menu library's own copy of `build.h`, without which its build for the web stops.
- `mainui-button-art.patch` makes the menu draw the old button pictures of Retail's data (`gfx/shell/btns_main.bmp`, 156 x 26 pixels a picture, three states each) as they were meant
  to be drawn. The menu copies them into an atlas (`CBtnsManager::LoadBmpButtons` in `3rdparty/mainui/Btns.cpp`), which cleared a row of every picture and the gaps between them with zeros ("fix misaligned gearbox btns"), which is transparent
  black in the 32-bit art it was written for. In Retail's 8-bit strip the palette starts with yellow (255, 252, 0; black is 255), so every button had a yellow line under it the width of
  the button: it clears with the darkest colour of the palette now. The pictures were drawn 1.6 times as big or more (they are for 640 x 480 and the menu is laid out for 1024 x 768) by a
  fraction, which smeared every pixel; each pixel is made a square of 2 x 2 or 3 x 3 first (the least whole number that is not smaller than the enlargement), and the menu draws that a
  little smaller. The atlas is named with its zoom (`#btns_atlas_<page>_<zoom>x.bmp`), because the engine finds a picture again by its name and a new size of the window can have another
  zoom. So the atlas is made anew when the screen changes (`UI_VidInit`), and `CMenuPicButton::DrawButton` takes the one that is there each time it draws, not the one the button got when it
  was made (it would draw that with the rectangles of the new one, and every button would be its top left quarter when the menu is told to draw at a smaller size, the Scale of the game bar).
  `node wasm/menu-check.mjs` measures the buttons at 0.5x, 0.33x and 1x again.
- `mainui-menu-text.patch` adds the cvar `ui_render_text` (registered with 1, not saved) to the menu library: 1 makes the menu write its buttons and headings itself, in its own font,
  instead of drawing the pictures of the game, 0 makes it draw the pictures. The menu draws a button from the strip of pictures (`CMenuPicButton::Draw`) and a heading from a picture
  of its own (`CMenuBannerBitmap::Draw`) whenever there is one; the only way to ask for text was the gameinfo flag `render_picbutton_text`, read once at start and not covering the headings.
  `UI_RenderMenuText()` is that flag or the cvar, which is read every time something is drawn, so the switch acts at once, with the menu open, and the pictures stay loaded. A heading
  written as text is the name of the button that opened its screen (`banner.szName`), as the menu does when there is no picture. The page keeps the choice of the player and types the cvar
  into the engine (`wasm/web/menu-look.js`).
- `mainui-title-switch.patch` adds the cvar `ui_animated_title` (registered with 1, not saved) to the menu library: `CMenuAnimatedBanner::Draw` draws nothing when it is 0. The menu adds
  the animated title to the main menu once, when the game's gameinfo has `animated_title` and all its pictures are there (`controls/AnimatedBanner.cpp`), and drew it every frame with no way
  to turn it off; the cvar is read every time, so the switch acts at once and the pictures stay loaded. The background needs no patch: the menu's own cvar `ui_prefer_won_background`
  (0: the background of `resource/*BackgroundLayout.txt`, the HD one when the gameinfo says `hd_background`; 1: `gfx/shell/splash.bmp`) is read every time it draws. The page keeps both
  choices and types the cvars into the engine (`wasm/web/menu-art.js`).
- `mainui-underline-heading.patch` makes the menu in text mode (`ui_render_text 1`) look more like the pictures it replaces, in three ways. The pictures of the buttons have the letter of the button's hotkey
  underlined: `CMenuPicButton::DrawHotkeyUnderline` draws a line under the first letter of the name that is the hotkey (`g_hotkeys`), the width of the letter, below the baseline of the line
  that `UI_DrawString` writes (the font's ascent is the baseline), in the colour of the text, black while the button is pressed. A text button was lit when it was `ItemAtCursor()`, which is the last
  item the cursor was on and stays so when the cursor leaves them all, so it stayed lit; the pictures are lit by the flags that say the button has the cursor (the mouse is on it, or the keyboard
  is), and the text now uses the same state (`menu-check.mjs`: lit while the cursor is on it, and 0 pixels differ after it left, in both lettering modes). The picture of a screen's heading is big,
  bold and blurred (736 x 128 units); its text was written at the size of a button, and a font cannot be asked for another size here (`SCALE_FONTS` is not defined: a font is made for a size, and made
  again when the window's scale moves by more than a tenth, with every character of its set, which for fonts as big as the heading overflowed the engine's fixed 256 MB, `Aborted(OOM)`, when it was
  tried). So the heading is written with the fonts of the buttons, magnified: `CBaseFont::DrawCharacterScaled` draws a glyph at the height asked for (what `SCALE_FONTS` would do for every draw; a
  gaussian blur looks the same at any scale; it takes the cell of the glyph in by one texel on every side, as a texel is three pixels or more magnified, and the filter at the edge of the cell blended in the cell next to it in the atlas: a thin line under the characters; it leaves out the last two rows of the cell, not one (see `mainui-font-cell-bottom.patch`)), and `DrawHeadingText` draws each character with `DrawSpread`, which draws it where it is and in the places of a ring round it, each at a fraction of the
  colour; the copies of the core are laid over the screen (where they overlap the colour is more and more of it: the lines are thicker, as a bold face has them, and their edge is the font's). The glow is the heavily blurred font in 0x4EFF7400, the core the lightly blurred font in 0x7DFF9100 (the alpha of each of
  the 9 copies, 6 units off), and over them the hot colour of the inside of the strokes, the lightly blurred font in 0x71FFD900, added, 87 of the 128 units tall, 10 units further apart. The numbers were found on the real engine (a build that read them from cvars), against the picture of the same screen (Configuration and New game),
  one number at a time, to make the two differ least (the squared difference of the pixels, and of the looks: the distributions of the colours and of the sharpness, and the blurred mass), each screen on its own and then the mean of the two; the blur is the picture's (a gaussian of 2 to 3 pixels of its 460, measured on its stems, which the lightly blurred font gives), what is left is the face, which is not the picture's.
  In the animation from the button that opened the screen the box is smaller and the characters are as big as it allows.
- `mainui-video-options-live.patch` makes the sliders of the in-game Video options screen (Gamma and Brightness) follow their cvars while the screen is open (`CMenuVidOptions::Draw`: each frame it compares them
  with `gamma` and `brightness`, and reads them again, with the preview picture, when they are apart): the game bar's sliders set the cvars with console commands, and the screen heard of that only when it was opened again.
  The other way needs nothing here: the screen's sliders write the cvars as they are dragged (`UpdateConfig`), and the page reads them with `Wasm_CvarValue`.
- `mainui-banner-travel.patch` stops a screen from drawing a second heading while the first travels. A button opens a screen with a transition of 200 ms: the screen is drawn fading in
  (`CMenuBaseWindow::DrawAnimation`, an alpha factor that grows) and the name of the button is drawn as a heading at a rectangle between the button's and the heading's (`CMenuFramework::DrawAnimation`),
  so that the name seems to travel up and become the heading. The screen that was drawn fading in had its heading in it, at its place, from the first frame: a faint second heading that grew while the first
  was still on its way, and again backwards when the screen closes. `CMenuFramework::Draw` flags the banner hidden for the draw of its items while a banner animation is under way and the window is in
  transition (and puts the flag back as it was: a banner that a screen hides itself stays hidden); the heading that travels is drawn by `DrawAnimation`, which does not look at the flag. In the frame where the
  transition ends, `DrawAnimation` no longer draws it: it drew it once more, a little past its place, under the screen that the menu then draws as usual, so that one frame had two headings. On the real
  engine the box of the heading had 1.7 to 1.8 times as much orange in the frames of the transition as it has settled, in the pictures and in the text, opening and closing, and has 1.0 now:
  `node wasm/heading-travel-check.mjs` reads the frames (the screencast of Chrome).
- `mainui-font-cell-bottom.patch` stops a lit button from drawing a faint line under its lettering. `CBaseFont::DrawCharacter` drew the whole cell of a glyph out of the atlas of its font. The atlas copies one row less than the height of a cell
  (`UploadGlyphsForRanges`) and puts the cells of the next line one row under the cell, so the last two rows of a cell are meant to be empty. In the atlas of the heavily blurred font, which a button draws
  while the cursor is on it (and for half a second after), nine cells (`a`, `d`, `e` and `g` among them, at the scale of 1.19 where this was measured) have data in the last row: the first row of the cell below
  it. The filter at the bottom of the letters drew it, a line of one row about a sixth as bright as the lettering (17% orange), 33 pixels under the middle of a button, in the gap above the next button,
  under 9 of the 11 buttons of the main menu and of Save/load game. The cell is drawn two rows shorter at the bottom (the rectangle of the atlas and the size on the screen, so the scale is the same and the
  glyph stays where it was); `DrawCharacterScaled`, which draws the headings, crops the same two rows (`mainui-underline-heading.patch`). `node wasm/hover-check.mjs` hovers each button of the main
  menu and of Save/load game and compares the picture with the cursor parked: the rows under the lettering must be the same (a line of 1400 to 5000 in the sum of the differences of its row before, 0 now).
- `mainui-no-update.patch` takes the Update button out of the Configuration screen (`menus/Configuration.cpp`), with the question it asks ("Check the Internet for updates?"). On a desktop the button opens the
  engine's own releases page (`UI_OpenUpdatePage`: github.com/FWGS/xash3d-fwgs/releases/latest, which has nothing for Half-Life or for this page) and then quits the game (`ShellExecute` is called with
  `shouldExit`). In this build the page cannot be opened (`Platform_ShellExecute` is a `fork` and an `execvp` of `xdg-open`, and a WebAssembly build cannot fork), so Ok on the question only quit the game, back to
  the game list, as Quit does, with nothing opened: tried on the real engine with the library from before this patch. The button and its dialog are not made, and Done is the row that Update had.
  `node wasm/main-menu-check.mjs` counts the buttons of Configuration as well (6 now, 7 before).
- The build number: the engine counts it from the date of its source's commit, and a tree with no `.git` has none, so it called itself "build -1". `wasm/build.mjs` gives the engine the date of `c2f2ffca`
  (`ENGINE_COMMIT_DATE` in `versions.env`; build 4099), through `build-date.h`.
- `engine-console-quiet.patch` goes with the page's `-console` argument (`wasm/web/engine.js`), which lets the ` key open the engine's console and puts Console in the game's main menu. An allowed console
  also took the place of the Loading picture, its text over it, and printed every new line over the game for three seconds, missing-file errors among them. Both are for developer mode only now
  (`engine/client/console.c`).
- `engine-glconfig-write.patch` keeps what the Video options boxes set (`engine/common/con_utils.c`). The engine writes `opengl.cfg` only when a game is disconnected or the engine shuts down, and a closed tab does
  neither; `host_writeconfig`, which the page runs when it is hidden or left, writes it as well now.
- `mainui-video-options-webgl.patch` lets the boxes of Video options be used (`menus/VideoOptions.cpp`): Detail textures, Use VBO, Water ripples, Overbrights and Texture filtering were greyed, and took no clicks,
  unless the renderer's name began with "gl", and the web renderer is "webgl2". Names that begin with "webgl" count as GL now. `node wasm/video-options-check.mjs` clicks every box on the real engine.
- `ref-webgl-vbo-overbright.patch` draws the overbrights of VBO in WebGL. The VBO path doubles the lightmaps with a texture combiner on the second unit (`GL_COMBINE` with `GL_RGB_SCALE` 2); the renderer's shader layer
  (`ref/gl/gl2_shim`) stands in for the fixed pipeline with GLSL but took no notice of `glTexEnv`, so the picture came out about half as bright. It now keeps that combiner and draws with a shader that doubles. The second
  overbright mode, `gl_vbo_overbrightmode 1`, also multiplies the texture by a constant two thirds in a combiner, and stopped the game ("null function"). It is the one that draws what the path without VBO draws (the
  first mode's lightmaps have their gamma applied after the scale: brighter), so WebGL draws it, with the constant as the current colour. `node wasm/video-options-check.mjs`
  compares the picture with VBO and without, pixel for pixel. What VBO is for: a view down a corridor of Hazard Course is about 1,200 draws of a few triangles each without it and about 130 with it, and the frame rate
  there follows the number of draws.
- `ref-webgl-vbo-page-fixes.patch` (on top of the overbright patch) is what the page needs of VBO besides (the engine project's own fixes of 2026, to vertex ranges, the flashlight's pass and the record of a
  texture unit, are in the engine). This engine keeps every cut-out surface out of the buffers (`e7fa45d5`), which doubled the draws of a view through grates, so they are taken back in, and one with a bullet mark is drawn
  the ordinary way while it has it (the buffers' decals are not cut, and a mark was painted across the holes of a grate); marks made before VBO was switched on disappeared; the buffers' draw set the fog's colour but not its density, which could be half of the map's;
  and the buffers' detail pass scales a detail texture with the texture matrix, which the shaders have not, so in WebGL a surface with a detail texture is drawn the ordinary way (the game data has no detail
  textures; a mod may). In fog the engine's buffers asked for the plain grey detail pass that the ordinary path lays over a surface without a detail texture, to fog it in three passes, over surfaces that
  they fog once, in full: the walls under water came out far paler with VBO, and they take no such pass. One difference is left, and meant: under water the buffers lay the fog once, where the path without them draws three passes that each have some of it and only comes near its colour. With
  fog off the two draw the same picture; in the fog they differ by about 3 of 255.
- `engine-web-vsync.patch` puts no limit of the engine's own on the frames under vsync (`engine/common/host.c`). Upstream limits them all the same, to 1000 a second alone and 200 in a match, for a driver
  that ignores vsync. In a page the browser calls the frames at the display's own rate: the match's limit skipped every other frame on a display faster than 200 Hz, and a skipped frame is waited for in a
  loop that holds the page, for ever under a clock that stands still. `node wasm/guards-check.mjs` (`pace`) counts one drawn frame for each call of the browser.
- `engine-local-no-download-check.patch` looks for no half-downloaded files of the engine's own server (`engine/client/cl_custom.c`). Upstream (`d33f27c8`) looks for each file a map lists in the downloads
  folder as it totals what the map needs, and does not leave out the local server, from which nothing is downloaded. Each look walks every search path, which in a page is a call into JavaScript: a map took
  a fifth longer to load.
- `ref-soft-studio-skin-count.patch` declares the count of a model's skins in the software renderer, which upstream's bounds checks use without declaring (FWGS/xash3d-fwgs `452a60bd`): the renderer does not compile
  otherwise. Upstream builds it only when asked (`--enable-soft`, which `build.mjs` passes), so it is not noticed there.
- `ref-webgl-vbo-default.patch` makes VBO the default in WebGL (`gl_vbo` 1; a player who unticks Use VBO keeps that, in `opengl.cfg`). The engine's own description of the setting, "known to be glitchy", dates from 2022,
  when it switched VBO off for memory corruption and wrong surfaces; it was repaired in 2023 and fixed further since. The page had saved the old default, 0, into every player's `opengl.cfg`, so it drops that line once
  (`wasm/web/settings.js`, version 4).
- `mainui-no-previews.patch` takes the Previews button out of the main menu (`menus/Main.cpp`). On a desktop it opens the address that the game's strings give for it (`IDS_MEDIA_PREVIEWURL`, "Find more about
  Valve's product lineup") with `ShellExecute`; in this build that cannot open anything (`Platform_ShellExecute` is a `fork` and an `execvp` of `xdg-open`, and a WebAssembly build cannot fork), so a click did
  nothing at all (the game ran on, and no page opened: tried on the real engine with the library from before this patch). The button is not made, not added to the menu and not drawn, and Quit takes the row that
  Previews had (the main menu is laid out from the bottom up: Quit, then the buttons above it, each `ygap` higher), so that every other button stays where it was.
- `mainui-software-cursor.patch` adds the cvar `ui_draw_cursor` (registered with 0 when the menu first draws, not saved): `UI_UpdateMenu` ends with `UI_DrawSoftwareCursor()`, which, when it is not 0 and
  the engine has not hidden the cursor (`UI_ShowCursor`), draws a black-edged white arrow of 12 x 18 pixels (as many times as large as the screen has 800 pixels in its height, from 1) with its tip at the cursor
  of the menu (`uiStatic.cursorX`, `cursorY`), with `FillRGBA`, over what the menu has drawn. A browser hides the pointer while a page holds it locked, and the menu, which still follows the relative movement (SDL adds
  it up as the position of its pointer: on the real engine, a faked lock and synthetic movement light the same buttons as real movement), then had nothing to show where it was. The page tells the cvar `1` when it holds
  the pointer and `0` when it lets go (`web/menu-cursor.js`); in a game the menu is not drawn. `node wasm/cursor-check.mjs` measures it on the real engine (the lock is faked there: a Chrome on a desktop of its own
  is given no pointer).
- `mainui-audio-live.patch` does the same for the three sliders of the in-game Audio screen (Sound effects, Music and Suit voice volume: `CMenuAudio::Draw` compares each with `volume`, `MP3Volume` and
  `suitvolume` every frame and reads it again when they are apart); the game bar's volume sliders are typed into the engine, and the other way the screen's sliders write the cvars as they are dragged
  (`WriteCvarCb`). `engine-cvar-export.patch`'s `Wasm_CvarValue` answers NaN for a cvar that does not exist yet, so that the page shows what the saved `config.cfg` has until the engine has made its cvars.
- `engine-optimize-speed.patch` builds the engine and its libraries for speed (`-O3`) where upstream builds them for size (`-Oz`). With the SDK that `build.mjs` uses, the size build drew the Hazard
  Course's first view some 7 to 15% slower than the published 1.2.2 build did; for speed it draws it at the same rate (`frame-check.mjs`, uncapped, alternating runs, 2026-12-27; the runs differ by about
  10% among themselves). It makes `xash.wasm` 57 KB and the renderer 50 KB larger.
- `mainui-font-blur.patch` makes the menu's heavy font blur (`CBaseFont::ApplyBlur` in `3rdparty/mainui/font/BaseFontBackend.cpp`) two passes, one along the rows and one along the
  columns, instead of a sum over the whole square around every pixel. The kernel is a weight for x times a weight for y, so the result is the same; it costs `2 * (2 * blur)`
  multiplications a pixel instead of `(2 * blur) ^ 2`. The menu builds all its fonts again, in the game as well as in the menu, whenever the screen's height has moved by more than a tenth
  of 768 pixels since the last time (`CFontManager::VidInit`, reached from every resize of the window through `SCR_VidInit`), and the two fonts with a blur took most of the 0.3 to 2 s of
  the page's main thread that each new size cost.

Why upstream removed the sound smoothing, as it was found for the engine before this one. The PR says it was "to put upsampling filters out of scope in upcoming mixer rewrite", to get rid of "around 200 lines of code of dubious origin", and that
"it doesn't mean the feature won't come back". The two developers the maintainer asked had never used it, and a third said he had only seen it in tutorials. `s_lerping` was
off by default, so for everyone who had not turned it on the engine plays what it played before. Issue 2469 (February 2026, a build after the mixer rewrite) reports
crackle with `s_lerping 1`; the reporter says GoldSource and earlier Xash3D builds with interpolation did not crackle. The code restored then was from before that rewrite; the engine here has the
mixer as rewritten, whose smoothing is the straight line, and it has not been listened to for that crackle. The same
issue notes that the oldest sounds, 8-bit at 11025 Hz and many of them under `sound/ambience`, sound poor with or without interpolation: that is what the Hazard Course voice lines are.

`node wasm/build.mjs engine` builds it now, with the SDK on the computer and no container. Until 2026-12-27 a script here (`build-engine.sh`) built it in the container of `build-wasm.sh`, and the results below, of the 1.2.2 engine, are of that.
`raw.js` has to come from the same build as `xash.wasm`, because it names the places in the module where the engine's inline JavaScript is.

Results (2026-12-06, Docker Desktop, Windows):

- **Unpatched.** All seven files of the container's output (`raw.js`, `xash.wasm`, `filesystem_stdio.wasm`, `libmenu.wasm`, `libref_webgl2.wasm`, `libref_soft.wasm`,
  `valve/extras.pk3`) are byte-identical to `xash3d/` of the verified 1.2.2 build, so the copy of the source and a machine with the same tools reproduce the published engine.
- **Patched.** `xash.wasm` (3,923,825 bytes before, 3,924,876 after) and `raw.js` differ; the other five files are byte-identical to the unpatched build. `raw.js` has the same size
  and differs only in the 24 numbers that name where the module's inline JavaScript is, each 16 higher.
- **The menu font blur (2026-12-08).** The source with the other two patches reversed (`git apply -R`, on the earlier build's copy of it) is the 1.2.2 engine, and the build from it with all
  three patches gives `raw.js`, `xash.wasm`, `filesystem_stdio.wasm`, `libref_webgl2.wasm`, `libref_soft.wasm` and `valve/extras.pk3` byte-identical to the two-patch build; only `libmenu.wasm`
  differs (same size, 284,681 bytes). On the real engine (Hazard Course, Chrome, a discrete graphics card, the same page with each `libmenu.wasm`, measured as `wasm/resize-check.mjs` does), the first resize to a size the engine had not had blocked the page's
  main thread for 874, 358, 111 and 519 ms with the old menu and 216, 83, 59 and 131 ms with the new one, and the engine's Load game screen, which has the blurred fonts, is the same picture
  pixel for pixel (the largest difference of any colour channel in 1,040,640 pixels is 0).
- **The old button pictures (2026-12-08).** With the other three patches already in, only `libmenu.wasm` differs (the other six files are byte-identical). On the real engine
  (Retail, in-game menu, `wasm/menu-check.mjs`): the longest run of pure yellow pixels in the column of buttons went from 264, 199 and 297 pixels (windows of 1280x813, 1000x613 and
  1500x913) to 0; the mean step between neighbouring gold pixels of the lettering, a measure of sharpness, from 68.1, 99.2 and 54.4 to 81.2, 107.1 and 72.2; Touch and Gamepad of
  Configuration are 82 and 128 pixels wide at 1500x913 (a first version of the zoom without the change to `PicButton.cpp` made them 41 and 64, which the check catches). Custom game is
  the picture 62 of the table of buttons and the strip has 62 pictures (0 to 61), so it is written as text, as it always was; the old art has no button for it.
- **The lettering switch (2026-12-08).** With the other four patches already in, only `libmenu.wasm` differs. On the real engine (Retail, in-game menu, `wasm/menu-check.mjs`), the game
  bar's Menu lettering (now Menu style of Menu appearance) set to Pictures (now Bitmaps) changes 18,509 pixels of the open menu's column of buttons at once, Text (now Fonts) brings the first picture back exactly (0 pixels differ), and the heading
  of Configuration, opened with a click as a player does, differs by 53,152 pixels between the two.
- **What it does to the sound.** The Hazard Course tutorial walked for 40 s in Chrome, with a recorder on what the engine hands to the browser. Relative to the content of the voice
  lines (0.1 to 5 kHz), what lies between 5.8 and 10.5 kHz went from -18.2 dB to -27.6 dB, and what lies between 10.5 and 16 kHz from -21.1 dB to -43.8 dB. Nothing in an 11025 Hz
  sound has any business up there: it is what repeated samples add. The peak stayed at 22907 and nothing reached full scale. Hazard Course, Uplink, Day One and Retail start with
  the sound running and no error.

## Why a native build does not give the published bytes, and when it does (2026-12-27, the 1.2.2 engine)

Docker still gives them: the unpatched engine built as `build-wasm.sh` builds it is, file for file, the published package's. A build on Windows with the SDK of `versions.env` (6.0.12) does not, and the compiler version is why the code differs: of the engine's 8,876 functions 949 came out the same (clang 24 against 22, `wasm-opt` 133 against 125).

With the same version (the Windows release of emsdk 4.0.23 for the engine, 4.0.17 for the game libraries, both downloaded from Google's release bucket into a folder of their own), the code is the same: all four game libraries are identical to the Docker ones byte for byte, and so are `xash.wasm`, `raw.js`, `filesystem_stdio.wasm`, `libref_webgl2.wasm`, `libref_soft.wasm` and `libmenu.wasm` of the unpatched engine, once:

| What differs on Windows | Where it shows | What gave the published bytes again |
|---|---|---|
| waf hands the compiler paths with `\` | `__FILE__` in the data of every module | `build.mjs` makes waf use `/` |
| clang joins an include folder and a header with `\` (`-ffile-reproducible` does not change that, in clang 22 or 24) | 7 header paths in the menu, 1 in the engine | `-ffile-prefix-map` for those folders (given in `EMCC_CFLAGS`) |
| the SDK's prebuilt system libraries are Google's Windows builds, and its port builder compiles SDL2 with `\` | paths of SDL2, libc++abi and compiler-rt, and one function of compiler-rt (`__multc3`, the order of two variables on the stack) | the libraries of the Docker image copied over the SDK's (`cache/sysroot/lib`) |
| the engine's script is written with CR LF | `raw.js`, 2 bytes | `build.mjs` writes it with LF |
| `extras.pk3` keeps the files' times as local time, and the host's kind of file attributes | the zip's headers; its 118 files are the same | the build runs in UTC; the attributes stay |
| SDKs before 5 start with `.bat` files, and `cmd.exe` reads `-DALLOCA_H=<alloca.h>` as a redirection | the build stops | `build.mjs` runs the script behind the `.bat` |

The game libraries also need the date of `SOURCE_DATE_EPOCH`, which the 1.2.2 build gives them, where `build.mjs` gives its commit's. Node, Python and zlib make no difference to the modules (the native builds ran on Node 24 and Python 3.12, the Docker ones on Node 22.16 and Python 3.10).

## Limits

- No published 1.2.2 copy of hlsdk-portable or cs16-client exists to compare against. Their only cross-check is the 1.2.1 build (above). Their checksums are in each package's `SHA256SUMS`.
- The cs16-client outputs embed the build date and time, so their checksums change with `SOURCE_DATE_EPOCH`. They are reproducible for a given timestamp, and the default is the 1.2.2 tag time.
- The engine build records no git commit (`build_vcs` reads "not found") because the tree has no `.git`. The published package has the same property.
- The yohimik repositories named in the monorepo's `.gitmodules` are gone from GitHub. The same commits are on the upstream repositories listed above.
