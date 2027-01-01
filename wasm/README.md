# Half-Life in the browser

> [!IMPORTANT]
> ## Slopcoded with AI
>
> The web page, the packing script, the local server, the tests and the documents in this folder were written by an AI (Claude, through Claude Code), with a human giving
> the directions. It was not written by hand and has had no human code review. The engine and game code are other people's work: see
> [`docs/half-life-family.html`](docs/half-life-family.html).

Half-Life on Xash3D FWGS, compiled to WebAssembly with a WebGL2 renderer and the engine's software one. The published site is `docs/` at the root of the repository.

## Layout

| Path | What it is |
|---|---|
| `web/` | The page: menu (with the game menu's HD background and font: `backdrop.js`, `fonts/`), data loading, engine start, saved games, Export data and Import data (`data-files.js`, `idb-store.js`), the `sw.js` that retires the old service worker |
| `pack-web.mjs` | Writes `../docs/` from `web/` and the built engine and game libraries |
| `build.mjs`, `emsdk.mjs` | Build the engine and the game libraries with the Emscripten SDK on this computer |
| `not-found.mjs` | The lines that `docs/404.html` has first in its head (what Pages sends for an address that does not exist: the game, not an error page); `pack-web.mjs` writes it from `index.html` |
| `serve.mjs` | Local server for `../docs/` and the game data |
| `engine-hook.mjs` | For the checks on the real engine: keeps the module of the game that starts, whose script the page has not loaded yet while the menu is up |
| `guards-check.mjs` | One-time check, before a publish: Quit, the software renderer's colours and reload, missing files, the start page's layout, the frame limit, the change of renderer in a running game and the bots (see Comparing builds) |
| `regress.mjs`, `regress/` | The regression harness: several builds side by side on the real engine (see Comparing builds) |
| `test/` | Tests |
| `recipe/` | The patches of the engine, the versions, and the record of how the webxash3d-fwgs 1.2.2 package was built |
| `hlsdk-portable/` | The game libraries' source (submodule) |
| `docs/` | Design, plan, lineage page and the list of published files |

The root `docs/` is the website; `wasm/docs/` is about the project.

## Use

```bash
node --test "wasm/test/*.test.mjs"     # tests (Node 24); they need no other repository
node wasm/check-data.mjs               # one-time, when a data file changes: the sizes in web/games.js against the game data (--data=<folder>)
node wasm/bench-effects.mjs            # one-time, when the screen effects or the engine's drawing change: what each effect costs on the graphics card in use (--data=<folder>, --gpu-time), or with --brightness=<percent> what the Brightness setting costs
node wasm/video-options-check.mjs      # one-time, when recipe/patches/mainui-video-options-webgl.patch, ref-webgl-vbo-*.patch, the menu or the renderer change: every box of Video options takes a click on the real engine, VBO (on by default) draws the same picture as without it on several maps, in water, in the flashlight and with bullet marks, and nothing stops the game (--data=<folder>, --keep=<folder>)
node wasm/frame-check.mjs             # one-time, to compare two states of the computer (an update, a driver, a setting): how fast the real game draws one chosen view, the same way every time (--data=<folder>, --entry, --map, --view="<steps>" with measure:<name>, --mode=vsync|uncapped|both, --gl-stats counts the WebGL calls of a frame, --log=<file> adds a line of JSON with what the computer is)
node wasm/batch-cost-check.mjs        # one-time, with frame-check: what the engine's WebGL calls cost on this computer with no game in it (2,400 small batches a frame, alone and in parts), the quickest test to compare two states of the computer (--batches, --seconds, --log=<file>)
node wasm/resize-check.mjs             # one-time, when the engine's menu or web/resize-guard.js change: what resizing the window costs the page, on the real engine (--data=<folder>)
node wasm/menu-check.mjs              # one-time, when the engine's menu changes: how the full game's menu draws its old button pictures, on the real engine (--data=<folder>, --keep=<folder>)
node wasm/menu-art-check.mjs           # one-time, when web/animated-title.js, web/hd-background.js, web/menu-art.js, the entries of web/games.js or the engine's menu change: that every entry draws the menu's HD background and animated title and the game bar's options switch them, on the real engine (--data=<folder>, --entries=, --keep=<folder>)
node wasm/keys-check.mjs              # one-time, when web/keys.js, the launcher or the games' data change: that every entry starts with the keys of its kb_def.lst and no others, on the real engine (--data=<folder>)
node wasm/howto-touch-check.mjs       # one-time, when web/shell-config.js, web/touch.js or the shell change: How to play (the mouse, the clusters of keys, the key pictures) and the touch controls of the game bar, on the real engine (--data=<folder>, --keep=<folder>)
node wasm/video-check.mjs             # one-time, when web/shell-config.js, the shell or the engine's menu change: the game bar's Video (Renderer, Frame rate, Aspect ratio, Widescreen filler, Brightness, Gamma), Sound and About sections, on the real engine (--data=<folder>, --keep=<folder>)
node wasm/capture-check.mjs           # one-time, when web/shell-config.js, the shell or the engine change: the mouse capture of the game bar (the Capture mouse button, Capture mouse on click in Controls: on and off), on the real engine (--data=<folder>)
node wasm/heading-travel-check.mjs     # one-time, when the menu library (recipe/patches/mainui-banner-travel.patch) or the menu's headings change: the heading of a screen is drawn once while the button that opened it turns into it, and while it turns back, in the text and in the pictures, on the real engine (--data=<folder>, --keep=<folder>)
node wasm/cursor-check.mjs            # one-time, when web/menu-cursor.js, the menu library (recipe/patches/mainui-software-cursor.patch) or the shell's capture change: the arrow that the engine's menu draws while the page holds the mouse (the lock is faked), on the real engine (--data=<folder>, --keep=<folder>)
node wasm/main-menu-check.mjs        # one-time, when the menu library (recipe/patches/mainui-no-previews.patch) or the layout of its main menu change: the buttons of the main menu on the real engine, and Quit in the row that Previews had (--data=<folder>, --keep=<folder>, --expect=<number of buttons>)
node wasm/hover-check.mjs            # one-time, when the menu library (recipe/patches/mainui-font-cell-bottom.patch) or its fonts change: a lit button of the main menu and of Save/load game draws nothing under its lettering, on the real engine (--data=<folder>, --keep=<folder>, --size=<width,height>)
node wasm/mouse-check.mjs            # one-time, when web/mouse-rows.js or the game bar's Mouse controls change: Mouse controls on the real engine, each row against the cvar it sets (--data=<folder>, --keep=<folder>)
node wasm/controls-check.mjs         # one-time, when web/gamepad-rows.js, web/game-rows.js, the engine patch recipe/patches/engine-cvar-export.patch or the game bar's Controls change: the four lists, Gamepad controls and the Game section's Crosshair and Auto-aim on the real engine (--data=<folder>, --keep=<folder>)
node wasm/touch-check.mjs             # one-time, when web/touch-rows.js, web/settings.js, web/app.js or the engine build change: the game bar's touch settings on the real engine, kept across a reload, and a picture of the game's own Touch options screen (--data=<folder>, --keep=<folder>)
node wasm/roundtrip-check.mjs          # one-time, when export, import or the saved games' storage change: an export from one Chrome profile imported into another, on the real engine (--data=<folder>, --keep=<folder>)
node wasm/build.mjs                    # build the engine and the game libraries (engine, hlsdk, opfor, bshift, bots; see Building the engine and the game libraries)
node wasm/pack-web.mjs                 # write docs/ from what build.mjs built
node wasm/serve.mjs                    # http://127.0.0.1:8123/emupedia-game-half-life1/ ; --port=, --data=
```

The Brightness setting of the game bar is a CSS filter on what shows (the game's canvas, or the display while a screen effect shows). Measured with `--brightness=150` on a discrete graphics card (Direct3D 11) at 1920x1080, Hazard Course running at 72
frames a second, four alternating rounds of 12 s at 100% and at 150%, with no effect and with CRT: the median frame time moved by at most 0.03 ms, the 95th and 99th percentile by at most 0.05 ms, and the average rate and the share of
slow frames by less than the rounds at 100% differ among themselves. That spread was large (6 to 14 frames a second, 14 to 26 points of slow frames: the machine was not idle: video was playing on the same card), so a cost of a few percent could hide in it; the
filter does not show as a cost in the frame times, and it is applied only to what shows (the hidden game's canvas has none while an effect shows).

**Resizing the window.** The engine takes the size of its canvas again at every resize event of the window, and its menu then builds all its fonts again whenever the screen's height has moved by more than a
tenth of 768 pixels since the last time (mainui, `CFontManager::VidInit`), in the game as well as in the menu: a measured 0.3 to 2 s of the page's main thread for each new size, the game stopped. Dragging the edge of the window
asked for one every few steps. Two things changed it. `web/resize-guard.js` holds the window's resize events back from the engine until the window has been quiet for 300 ms (the shell's own listeners hear every one as before),
so a drag is one resize for the engine, and the game goes on drawing at the old size, stretched by the browser, meanwhile. And the menu's heavy font blur, most of what a rebuild took, is two passes instead of a sum over the whole square
around every pixel (`recipe/patches/mainui-font-blur.patch`, the same picture pixel for pixel), which made a rebuild 4 to 5 times cheaper. `node wasm/resize-check.mjs` measures it on the real engine: the first resize to each of five new
sizes blocked the page for at most 227 ms (with the old menu the same sizes blocked it for 874, 358, 111 and 519 ms, one under 50), and a drag of 25 steps changed the engine's canvas once, with no long task. The same script puts the window fullscreen for a moment and requires the canvas to be the whole frame, before the engine has taken the new size and after: while the guard held the resize back, the shell's fullscreen grid made the canvas as tall as its old picture's shape needed at the new width (2560x1630 on a 2560x1080 screen), the bottom of the game was cut off, and the engine took that box for its size; the shell's style sheet now makes the canvas of a game with its own canvas the whole frame there.

`pack-web.mjs` takes the engine, with its fonts and menu pictures (`extras.pk3`), and the game libraries from the folders that `build.mjs` wrote, and refuses any file that does not match its folder's `SHA256SUMS`.

`docs/404.html` is what GitHub Pages sends for an address that does not exist, so that a wrong or old link opens the game instead of GitHub's error page (the HTTP status stays 404). `pack-web.mjs` writes it from `index.html`, with the lines of `not-found.mjs` first in its head: Pages serves the file at the address that was asked for, whatever its depth (`/repository/a/b/c/`), and the page's relative addresses would start in the wrong folder, so the lines walk up from that address until a folder answers for `app.js`, make it the `<base>` and put the site's own address in the address bar (the query and the hash stay). `test/not-found.test.mjs` runs the lines against made-up addresses, and checks that `docs/404.html` is what the packer writes.

**A deploy does not mix files of two publishes.** The CDN in front of the site keeps a `.js` or `.css` file for 10 minutes, and a `.wasm` file and the page itself not at all, so after a deploy a visitor could be handed the engine's script of the build before with the engine of the new one, and that pair does not start. Every file is asked for under a version that `pack-web.mjs` works out from what it publishes; no file moves, and the server ignores the query. The engine's files (`raw.js`, its `.wasm`, the libraries it loads) are asked for under `?v=<engine>`, which `web/engine-files.js` reads from `docs/version.json` (never kept by the CDN, and asked for past the browser's cache) when a game starts, not when the page loads, so that a page left open across a deploy gets one build. The page's scripts and style sheets carry their own version in the tags of `index.html`, and an import map there gives it to every module that another one imports. The server ignores that query, so this keeps a new page from getting old files but not an old page from getting new ones: `version.json` therefore names the version of the page too, and a page that was loaded as another one loads itself anew when a game is chosen, before anything is downloaded, and then starts that entry (once for each published version, `web/renderer.js`). A publish while a game is running is not noticed. The game data is asked for under `?v=<start of its SHA-256>` for the same reason (`web/data.js`, which also takes no file but the one of that length and hash), so a data file that has changed is not answered with its old copy. The page fetches the engine's files itself, so that the bar can count them, and hands the engine what it fetched (`blob:` addresses), so nothing is downloaded twice. `version.json` also names the version of the whole site: after a push, wait until the published one is the local one before fetching anything else, or the CDN keeps the old file under the new address. `test/engine-files.test.mjs` and the last tests of `test/pack.test.mjs` try all this.

**A game that is being played alone is paused when the page is hidden** (`web/auto-pause.js`, wired in `web/engine.js`, and `recipe/patches/engine-pause-export.patch`). The browser stops the frames of a hidden page, so the game stands still anyway, but it would go on the moment the page is shown, before the player is back, in the middle of a fight. Xash3D does not pause by itself when its window loses the focus (it lets go of the mouse and the keys and, with `snd_mute_losefocus`, the sound), and the page did nothing when it was hidden but write the settings. The engine now has `Wasm_PausePlayingAlone()` (in `engine/server/sv_client.c`, next to `SV_TogglePause`): it pauses the game, as the pause command does, and answers 1, when a level of a single player game is running and not paused, with the menu and the console closed (they stop the game while they are open, and closing them must not leave it paused), not the menu's background map, a demo or the credits, and the game allows pausing (`sv_pausable`); otherwise it does nothing and answers 0, so that a game the player paused is not turned back on by the page (the pause command toggles, and nothing the page can read says whether the game is paused). The page calls it when it is hidden. The game is left paused when the page is shown again, and a click on the game, the one a player makes to take the mouse again, takes it up (`resumeOnClick` of `web/auto-pause.js` asks the engine a moment after the click, so that the engine has read the press and the release while the game is paused, or the click would fire a shot): `Wasm_ResumePausedByPage()` of the same patch unpauses only a pause that the page made. `SV_TogglePause` clears the page's mark each time the pause is toggled, so a pause that the player made, or the page's that the player ended and made again, stays the player's, and a menu or the console that is open is waited for. The game's own pause works as before: the Pause key (bound at the start, `PAUSE`), the Back button of a gamepad, or any key that the player has bound to `pause` in Redefine keyboard keys (the in-game menu's Resume game does not toggle the pause). Quake II's page does the same, with its own engine. `wasm/test/auto-pause.test.mjs` runs the page's part with a stand-in for the window and the engine, reads the export's conditions and checks that the patch applies; `node wasm/pause-check.mjs --data=<folder>` hides the window for real on the real engine and looks at three games: one that is being played, one that the player paused, one with the in-game menu open.

**A lost graphics context does not leave the screen black** (`web/lost-context.js`). The browser can take the game canvas's WebGL context away (its graphics process or the driver restarting, the computer waking, too many contexts), and everything drawn with it is gone: the screen stayed black while the game ran on. The engine cannot make it again in place (a change of renderer back to the one that ran reuses drawing programs that went with the context), so the page pauses and saves the game and, once the browser gives the context back, loads itself anew and takes the game up from that save. Where the context does not come back within ten seconds, or is lost again within a minute, the end screen says so, and its Restart does the same. The player's saves and settings are not touched. `wasm/test/lost-context.test.mjs` runs it with stand-ins; the `lost` guard forces a loss on the real engine with both renderers.

## Opposing Force

The demo is a mod: an entry of `web/games.js` with a `folder` (`gearbox`). The engine starts with `-game gearbox`, loads that folder's two game libraries (`web/engine.js`) and reads its files over the base game's, and the page does the same wherever it names a file: the mod's saved games, settings, key lists and chapter names are in `gearbox/` (`folderOf`), and its saves are exported as `opfor/gearbox/...`. The entry loads `hl1.zip` and `opfor.zip`, which is the demo's files with those of its `pak0.pak` unpacked, under `gearbox/`. The `kb_def.lst` in it is not the demo's: that one is a leftover of Team Fortress that binds F to a grenade, so the night vision could not be switched on; it is the base game's list with keys 6 and 7 for the mod's two extra weapon slots.

The demo's own files are all it has: the grapple, the displacer, the sniper rifle and the penguin have no models or sounds in it (`impulse 101` hands them out bare).

`node wasm/build.mjs opfor` builds the two libraries from the `opfor` branch of hlsdk-portable, at the commit that `recipe/versions.env` names (the checkout has to have the branch).

## The menu

`web/app.js` makes an entry for each game of `web/games.js`. The words beside an entry are written once, when the engine's sizes are known, so that no size is said and then another; the page shows black, then the older picture, which is the middle 4:3 of the HD background, just where that will be, then the HD one over it (with HD background Off, or not to be had, the older picture covers the window), and both of the menu's fonts are asked for with the page. The entry under the cursor, or with the keyboard's focus, shows its picture to the right of the menu: `web/images/entries/<id>.jpg`, 640 x 384, taken from the game itself with no HUD and no weapon.

## Deathmatch

A match against bots on `crossfire`, played alone: an entry of `web/games.js` that takes Half-Life's data (`hldm.zip`, and `hldm-bots.zip` with the sounds that the bots ask for and it lacks) and client with another server library (`libraries: 'bots'`, `web/engine.js`), starts a server of eight places (`args`) and writes `valve/bot.cfg` (`writes`), which the library reads on the server's first frame and which adds three bots after a pause of 5 s (a bot added before the player has joined breaks the connection: `Server use invalid protocol`); `addbot` in the console adds another. The library is botman's HPB bot on Half-Life's game code, the `emscripten-bots` branch of ololoken's fork of hlsdk-portable at the commit that `recipe/versions.env` names; `node wasm/build.mjs bots` builds it once the commit is fetched (the command is in that file). The build applies `recipe/game-patches/bots` to it first: a bot whose model has no taunt or cry of its own played whatever its sound buffer held. A change of renderer happens in the running match, with nothing saved.

## Blue Shift

The full game, a mod of the same kind: an entry of `web/games.js` with the `folder` `bshift`, which loads `hl1.zip` and `bshift.zip`. Its server library is `bshift`, the name that its `liblist.gam` gives for Linux, which is the one the engine reads on the web. `bshift.zip` is made from the `bshift` folder of an installed copy: without its libraries, saved games, personal settings, driver files and music, and without the files that are byte for byte those of the Half-Life archives (the engine takes what a mod lacks from the base game), with one file added that the game asks for and those archives lack, `sound/plats/vehicle_ignition.wav`. Its maps have two of their lumps swapped, which the engine knows. `node wasm/build.mjs bshift` builds the two libraries from the `bshift` branch of hlsdk-portable, at the commit that `recipe/versions.env` names.

## Saved games and settings

F6 saves quickly and F7 loads. The page binds both at the end of `valve/config.cfg` after unpacking, making that file where the data brings none (`web/keys.js`): the
`hc.zip` and `uplink.zip` configs leave the keys unbound, and in the other two the in-game menu could not tell which they were. The data files are not changed.

The in-game menu also expects Valve's `resource/gameui_english.txt` for much of its text. The page writes one with its own words, plus the chapter names that saved games are
listed under, taken from the game's `titles.txt` (`web/menu-text.js`).

**The animated title.** The menu library draws the game's title ("HΛLF-LIFE", with a glow that drifts and blinks) as a few pictures when the game's gameinfo says `animated_title 1`,
as the Half-Life 25th anniversary update does; without the key it looks for `media/logo.avi`, and this engine has no decoder for AVI (it is built without FFmpeg), so it drew nothing.
`animated-title.zip` of the game data brings the 11 pictures the menu loads (`valve/resource/logo.tga`, `logo_blip.tga`, `logo_blip2.tga`, `logo_big_blurred_0..3.tga` and
`logo_big_blurred_blip_0..3.tga`, 4.5 MB, 246 KB zipped; Valve's own, taken unchanged from the anniversary update's `valve/resource` and packed with `tar -a -c -f animated-title.zip valve`), every
entry of `web/games.js` lists it first, so that a game whose data brings its own pictures replaces them, and the launcher adds the key to `valve/gameinfo.txt` once the pictures are
there (`web/animated-title.js`; a game that says `animated_title` itself, with either value, keeps its word).

The software renderer needs `recipe/patches/ref-soft-picture-alpha.patch` for it: its blend maps know 8 levels of alpha and only the high bits of a colour, which drew the soft glows behind the title as hard rings tinted yellow and purple, and tinted purple all that a dialog darkens. A 2D picture's whole alpha is kept now, and pictures and fills are blended in the 5-6-5 of their colours, as the WebGL renderer shows them. `recipe/patches/ref-soft-picture-clip.patch` narrows what starts left of the screen, which was stretched over its whole width (the drifting glows, the background's left tiles). `recipe/patches/ref-soft-gl-output.patch` has it put its picture on the canvas through WebGL 2 (a draw call of one triangle from a texture that is kept), with the context that `ref/gl` asks for, so that both renderers can draw on the one canvas; it takes 8 to 19% less time a frame than through the 2D canvas (`blit-speed-check.mjs`).

What the anniversary update changed, condensed from Valve's page and with a link to it: `wasm/docs/half-life-25th-anniversary-update.md`.

**The progress bar** (`style.css`, `.container progress`, and the `.status` under it): what is fetched and unpacked is drawn as the controls of the game's menu are, and not with the browser's own bar: a dark track with a grey edge and
square corners, a bar in the menu's orange (255 170 0) that fades in towards its front, with a glow and a bright edge where it ends, and, while there is no length to show (before the first file, while a big file is unpacked and while the game starts: `web/launcher.js`,
`show.waiting`), a band of the same orange that moves along the track, bright in its middle and fading out on both sides (still for a player who asked for less motion). What it says is
in the font and the grey that the menu says what a button does in. `test/landing.test.mjs` checks the rules and `test/engine.test.mjs` when it sweeps. Under it the page says how much is there of everything the game needs before it can be seen (the engine's files as well as the data, the same total the menu gives for the entry), how fast it comes and how long the rest takes (`web/download-meter.js`); the sizes of the engine's files are in `version.json`.

**The HD background.** With `hd_background 1` the menu reads `resource/HD_BackgroundLayout.txt`, the wide picture of the anniversary update (3840 x 1600) cut in 256 x 256 tiles, and
draws it instead of the older background of the game (`gfx/shell/splash.bmp`), scaled to the height of the window and centred. `hd-background.zip` of the game data brings the layout and its
105 tiles (`valve/resource/background/21_9_*.tga`, 17.6 MB, 3.8 MB zipped; Valve's own, unchanged, packed with `tar -a -c --options zip:compression-level=9 -f hd-background.zip valve`);
every entry lists it second, and `web/hd-background.js` adds the key once the layout, read as the menu reads it, and every tile it names are there (the menu keeps the tiles it loaded before
a missing one and would draw part of a picture). The older 800 x 600 layout (`BackgroundLayout.txt`) is not brought: the menu falls back to it only when the HD layout is missing.

**Menu art options.** The game bar's Game section has Menu appearance (called In-game menu until 2026-12-10), a list with Menu style (Fonts or Bitmaps, below) and HD backgrounds and Animated game title, each of the two a switch, On (the default) or Off (`web/menu-art.js`; with the software renderer HD backgrounds is Off and Menu style is Bitmaps until the player says otherwise, `menuDefaults` of `web/renderer.js`; the switches were called HD background and Animated title until 2026-12-08, and are kept under the same names). They act at once, with the menu open: HD background
types the menu's own cvar `ui_prefer_won_background` (Off is 1, which prefers `splash.bmp`, in every entry's data), Animated title types `ui_animated_title`, a cvar that
`recipe/patches/mainui-title-switch.patch` adds to the menu library (0 draws no title). Both are kept in the shell's prefs (`half-life.hdbackground`, `half-life.animatedtitle`), go
with Export data, and are typed into the engine when it is up. `node wasm/menu-art-check.mjs` looks at the title, the background and the options on the real engine, in every entry.

**The page's own menu** (the list of entries before a game starts: `web/index.html`, `web/style.css`) is made after the game's, with the full games under one heading and then the demos (`demo` in `web/games.js`). Its background is the same HD background, painted onto a canvas
behind the menu from `hd-background.zip` (`web/backdrop.js`, with `web/tga.js` for the tiles and the layout parser of `web/hd-background.js`), which the browser then keeps for the game; the
canvas is scaled to cover the window, centred across and from the top down as the engine's menu does, fades in when it is painted, and is given back when a game starts. The older picture
(`images/bg.png`) is behind it until then, and stays, covering the window, only where the zip cannot be had. The game bar's HD backgrounds switch and the renderer are of the game's menu and change nothing here.
The entries are in the font of the game's menu, Fira Sans (`web/fonts/FiraSans-Regular.ttf` and its SIL OFL licence, the engine's own copies from `extras.pk3`, which a test compares), in the colour of the
menu's buttons (240, 180, 24), with the glow of its text: a light blur always, a heavy one while the cursor or the keyboard is on an entry, fading out over half a second after it leaves, and black on
the glow while it is pressed (`CMenuPicButton::Draw`). The layout is the game's too: units of the 4:3 picture that fits the window, from the window's top left, so that the entries stand at its left
edge (`hoffset` 70 of 640) and the title is in the middle. The title is drawn as the game's menu draws it (`web/title-banner.js`, a port of `CMenuAnimatedBanner`: the logo drifts between its two places and blinks, and a row of four large blurred
pictures goes with it, from the eleven pictures of `animated-title.zip`, which the browser then keeps for the game; on a canvas as big as the window in device pixels, laid out by the width of the window as
the engine lays it out, and with the numbers of its code), where the older page played the film `media/logo.mp4`, which was 640 x 100 and was cut off at the sides and soft when stretched. The film is the way out when
the pictures cannot be had, and with Animated title Off in the game bar there is no title, as in the game. The names of the entries are added to the picture (`mix-blend-mode: plus-lighter`), as the menu adds its text,
which is why the gold comes out as (255, 205, 50) over the background in both. The films of the intro (Sierra, Valve) are shown whole over the window, on black. `node wasm/menu-art-check.mjs` starts every entry from this menu.

**The entries are made as the game's own buttons** (`web/landing-menu.js`, the look in `web/style.css`, measured against the real engine's menu in the same window: `mainui`, `menus/Main.cpp`, `controls/PicButton.cpp`, `font/FontManager.cpp`). Each is a short name (`name` and `about` of `web/games.js`) with a few words beside it in grey, as the game's menu says what each button does. The layout is in the units of the game's own 1024 x 768 picture (`--s`, a 1.6th of the 640 x 480 unit `--u`): the entries 112 units from the left, a button every 49, the name 7 units into its button (a pixel less, found on the real engine), the words 290 units from the button's left (in the engine's own Tahoma, `web/fonts/tahoma.ttf`, Wine's, with its licence). In a window narrower than 4:3 the game centres its menu in its height (`yOffset`) and the title stays: the entries do the same (`--yoff`). The font is the game's Fira Sans at the size its font code makes (the height `26 * scale` as a whole number, plus 4 pixels, over 1.2: `stb_truetype` scales the face by its ascent and descent), where the old page had it a quarter larger. A name is two layers, as the game draws it: the glyph blurred with a gaussian of half its radius and brightened (a layer of its own, added to the picture), and a sharp one that carries only the underline of the hotkey, which the game draws as a line of its own (a twelfth of the font's height below the baseline, a sixteenth thick, as wide as the letter); and, while the cursor or the keyboard is on the button, a heavily blurred copy behind them, which fades out over half a second after the cursor leaves. The two gains (1.25 and 3, where the game's weights come to 1.56 and 4) and the size of the notes (95% of the console font's 18 units, 1.4 units apart) were found against the game's picture of the same menu, one number at a time, to make the two differ least: at 1280 x 813 the names are within a pixel of the game's in top and left, and the words within a pixel in place and a few in width.

The hotkey of each entry is the first letter of its name that no entry before it has (`hotkeysOf`; the letter that is underlined), and pressing it starts the entry, as it does in the game's menu (not while a film of the intro is over the menu, with a modifier held, or in a field). **A pressed entry clicks**: the page plays `launch_select2.wav`, the sound that the game's menu makes when a button is released (`CMenuPicButton::_Event` plays `SND_LAUNCH`; the menu makes none for the cursor moving over a button), at the volume of the game bar's Master times the engine's 0.7 for Sound FX. It is a loose file of the data's folder (`MENU_SOUND` of `web/games.js`, 18 KB, from `valve/sound/common` of the full game), fetched and decoded when the page is ready, and played from the click (a browser starts audio asleep until the page has been clicked: `web/menu-sound.js`); where the file or the audio is not there the click is as silent as it was. A grayed entry does not click.

**The title of the page** while a game runs is the one the engine gives its window (the `title` of the game's own gameinfo; the browser shows it): "Half-Life: Uplink", "Half-Life: Day One", "Half-Life" for the retail game, and "Hazard Course" for the tutorial, which does not say whose it is. `web/page-title.js` puts the name of the series in front of a title that does not have it (`series` of `web/games.js`, 'Half-Life' for every entry of this page; the check is at a word's end and in any case, so "Half-Life Deathmatch" is left and "Half-Lifeline" is not), and watches the page's title so that it stays so when the engine sets it again. A mod that is part of no series (Counter-Strike) has no `series` and keeps the title it gives. `node wasm/title-check.mjs` starts each entry and says what the engine set and what stayed.

Saved games are kept in the visitor's browser (IndexedDB), one database per menu entry, named `/emupedia-half-life-saves/<entry>`; see `web/saves.js`.

Key bindings and settings are kept per entry too, in localStorage under `emupedia-half-life-settings/<entry>`; see `web/settings.js`. They are copies of the engine's
`config.cfg`, `opengl.cfg` and `touch.cfg` (the touch settings and the places of the touch buttons, below), taken when the engine writes one of them, when the game quits, and when the tab is hidden or closed. Screen size and window mode are not kept.

Clearing the site's data, which on emupedia.net covers every page there, removes both. With two tabs on the same entry, the one that writes last decides what is stored.

**Export data and Import data** (the game bar's Game section, in Saved Data, which says how many games the engine has saved and lists them; `engine.js` reads them from `valve/save`; `web/data-files.js`) take the saved games and the stored settings of every menu entry, the one that runs and the others, in one ZIP:
`<entry>/valve/save/NAME.sav` and `NAME.bmp` for each saved game, `<entry>/valve/config.cfg`, `opengl.cfg` and `touch.cfg` for the stored settings (the engine's own text), and the shell's
`half-life-web-settings.json` for the choices of the game bar. The folders are named as the game's own, so one can be unpacked into a native Half-Life folder. The saved games of the entries that
do not run are read straight from their IndexedDB databases (`web/idb-store.js`, which writes IDBFS's own record shape: version 21, the object store `FILE_DATA` with no key path and an index on
`timestamp`, a record for each file at its full path with `{ timestamp, mode: 33206, contents }`). An export first asks the running engine to write its settings, so that a key bound a moment ago is in
it, and a stored copy from before the page's version 2 has its old `s_lerping` line dropped when it is read, as when a game starts with it. An import takes the ZIP file of an export (the picker offers
`.zip` and `.json`: a saved game or a config on its own cannot be imported, the folders say which entry it is of) and only the names above. The page gives the shell's ZIP reader its limits (`data.limits`: 8 MB a file, 256 MB together): a file over
them is refused by name before anything is unpacked, a file that inflates to more than its header says is damaged and is stopped at that size. Each file is checked (a saved game starts with `JSAV`
and is at most 8 MB, a picture starts with `BM`, is at most 4 MB and has its saved game, a config is text of at most 64 KB that the engine wrote, with its `Generated by Xash3D FWGS`
header; what fails is listed as not used), and the question names the saved games that replace one of the same name (in any case) that is there now. An entry's saved games are one all-or-nothing
write, which also removes what the import makes stale (the name in another case, the picture of a saved game that comes without one; the other saved games stay), and its settings follow them. The
page's writers for the running entry (its settings as the page closes, the saved games' store passes, with the pass that was running waited for, for the time a flush waits) are stopped first, or they
would undo it; the page then reloads. If the import fails (or the pass does not end in time, before anything is written), the running game may write again, the player is told why and which entries'
saved games had already been imported, and the entry that failed has its saved games unchanged. An export gives what it can: an entry that cannot be read is left out with a note, which the bar says
after the download. `node wasm/roundtrip-check.mjs` runs an export and an import between two Chrome profiles on the real engine (the second with a game running) and checks the saved games, the stored
settings with the binding, the choice of the game bar, the key and the saved games in the engine afterwards, that a key bound a moment before the export is in it, and that a ZIP with nothing
usable changes nothing; with `--keep` it also leaves a picture of the engine's own Load game screen, which is looked at by eye. That a saved game of the same name is replaced and the others
stay, that what is stale is removed, that a write fails all or nothing, that the saved games' writer stays stopped and that a failed import lets the game write again are checked by the unit tests (`data-files.test.mjs`, `idb-store.test.mjs`, `saves.test.mjs`), not by that run.

Copies kept before the sound smoothing came back (version 2 of the stored copy, below) hold `s_lerping "0"`: the engine wrote its default into every config.cfg while the setting did
nothing. The first visit after the change drops that line from the copy once, so the engine's default applies; what a player sets from then on is kept like any other setting.

Copies kept before version 3 hold the movement keys as the data of the game has them: the arrows turn, and the comma and the period step to the sides (the page arranges a new game's keys the other way: the arrows step and the comma and the
period turn, `arrangeMovementKeys`). The first visit after the change gives such a copy the page's keys once (`arrangeStoredMovementKeys`, the version 3 step of `settings.js`) when all four are still the data's: a player who set any
of them keeps all four as they are, and so does one who changes them back later (the copy is of version 3 then). `node wasm/keys-check.mjs` starts each entry with a new profile, with the engine's own keys kept, and with such a copy, and
asks the engine what every key does.

**Mouse controls** (the game bar's Controls, `web/mouse-rows.js`, `web/shell-config.js`). Redefine mouse buttons, Capture mouse on click and Raw input are the shell's (`wasm/shell/web/capture.js`, `bar.js`); the page adds the
mouse settings of the game's own Advanced controls screen that change what the mouse does in this build, on the same cvars, so that the two screens agree: Mouse sensitivity (`sensitivity`, 0 to 20), Reverse mouse (a negative
`m_pitch`) and Mouse filter (`look_filter`, and `m_filter` with it). The panel reads them from the engine when it is drawn (from the saved config.cfg until the engine is up), and a change is a console command; the game's
screen reads the cvars when it opens and writes them when it closes. Not in the game bar: Mouse look, Look spring and Look strafe, which change nothing here: the
client of this page (hlsdk-portable) has the engine collect the mouse itself (`IN_ClientLookEvent`; `IN_CollectInput` in the engine turns the view with `m_pitch`, `m_yaw`, `look_filter` and the sensitivity) and never asks
the client's `in_mlook` button, `lookspring` or `lookstrafe`; on the real engine the view turned by the same picture with the button up and down and with lookstrafe on, while the sensitivity (0 gives no turn) and the sign of
`m_pitch` changed it. Raw input is the shell's setting of how the browser is asked for the lock (`unadjustedMovement`, below) and the engine's `m_rawinput` as well: the page says `capture: { raw }`
(`web/shell-config.js`), the cvar is the value while the engine is up, a choice made before it was up reaches the cvar when it starts (`web/app.js`), and the engine's own checkbox changes what the next lock asks for.
(The engine reads `m_rawinput` only on Windows builds; in this build the cvar changes nothing in the engine itself, and the browser's lock is where Raw input matters.) `node wasm/mouse-check.mjs` checks the rows on the real
engine.

**Controls and the Game section** (the game bar, `web/shell-config.js`). Controls is four lists in this order, each a row that opens a list of its own: Mouse controls (above), Keyboard controls (the built-in on-screen keyboard, `osk_enable`, `web/keyboard-rows.js`; after a separator Redefine keyboard keys), Touch controls
(Show controls and the touch settings, below) and Gamepad controls. Gamepad controls (`web/gamepad-rows.js`) are the settings of the game's own Gamepad screen that are about the gamepad (its on-screen keyboard is the keyboard's), on the same cvars, so that the two screens agree (the check opens the game's screen after the bar has
changed them): the axis binding map, six axes (`joy_axis_binding`, a string with a letter for each axis, `sfpyrl` at the start: Side, Forward, Yaw, Pitch, Right Trigger, Left Trigger, or Not bound; the game's screen writes `p` for
its Yaw and `y` for its Pitch, as the engine names its horizontal look pitch), and the sensitivity of Side and Forward (0 to 1), Look X and Look Y (0 to 200; `joy_side`, `joy_forward`,
`joy_pitch`, `joy_yaw`) with an Invert for each (the cvar is negative). The binding is text, which `Wasm_CvarValue` cannot give: `Wasm_CvarString` of `engine-cvar-export.patch` reads it. The Game section starts with Crosshair (the
engine's `crosshair`) and Auto-aim (`sv_aim` of the game), the two settings of the Advanced controls screen that are not about the mouse (`web/game-rows.js`), then Menu appearance and Saved Data. `node wasm/controls-check.mjs` checks
all this on the real engine.

The mouse. In Chrome on Windows the browser's pointer lock works out how far the mouse moved from the cursor, which it keeps putting back in the middle of the window, and a quick move
arrives as single events of hundreds of pixels. A console check on this page (a listener for `mousemove`, with the mouse locked) saw events of 490, 670 and 150 to 290 pixels in
both directions; the game turns the view 0.066 degrees for each pixel, so one of 490 is a jump of 32 degrees. The shell's SDL kit (`wasm/shell/web/sdl/pointer.js`) makes the page's lock
requests ask for `unadjustedMovement`, which has the browser read the mouse itself, and asks again the ordinary way where the platform cannot do that.

Ctrl+W. Half-Life ducks with Ctrl and walks forward with W, and Ctrl+W is also the browser's "close tab", which a page cannot cancel. The shell's page code (`wasm/shell/web/page.js`) does
two things. In fullscreen, which the game bar's Fullscreen button starts, it asks Chrome's Keyboard Lock for Escape, W, T and N (`fullscreenKeys` in `web/shell-config.js`): Chrome and Edge only,
only while the page is fullscreen, and only for keys the system lets go of (neither the specification nor Chrome's guide says outright that the close-tab shortcut is among them, and this has
not been tested with a real Ctrl+W). And while a game runs the page has the browser ask "Leave site?" before the tab is closed or reloaded, which also covers a normal window and other
browsers; the question is switched off before the page reloads itself after Quit, and by the setting "Ask before closing the page" in the game bar.

The engine's sound goes through a ScriptProcessorNode (Emscripten's SDL2) whose buffers the browser asks the page's main thread to fill; a buffer that arrives late is played as
silence, a click, and the sound then runs that much behind. The page has the node ask for buffers of 2048 frames and gives the engine them in the two pieces of 1024 it asks for
(`wasm/shell/web/sdl/audio.js`, which also puts the game bar's volume and mute on the engine's output). Measured with a recorder on the node's output, in Chrome on a discrete graphics card and with the page made busy for 35 ms every 120 ms: 195 of 884 buffers were damaged
before and 4 after; with the page busy for 20 ms, 70 before and none after. The cost is one more piece of delay, 23 ms.

The voices are rough in themselves: the Hazard Course lines are 8-bit at 11025 Hz and hold sharp spikes, about three a second. The engine mixes such sounds up to 44100 Hz by
doubling the rate twice, and upstream's engine repeats each sample unless `s_lerping` asks for smoothing (1 linear, 2 cubic; default 0), code it removed in `7217c7f1`. Repeated samples add
tones above half the original rate, 5.5 kHz, that no 11025 Hz sound has. The engine of this page is that code put back, with cubic as the default: `raw.js` and `xash.wasm` are
rebuilt from this repository's engine with `recipe/patches/engine-sound-smoothing.patch` (and the two other patches of that folder, which `libmenu.wasm` and the key bindings need) by
`node wasm/build.mjs engine`, and checked by `pack-web.mjs` against their own SHA256SUMS.
Measured on the tutorial's voice lines: what lies between 5.8 and 10.5 kHz fell from -18 to -28 dB relative to the voice, and between 10.5 and 16 kHz from -21 to -44 dB. Why upstream
removed it, and how the rebuild was checked, are in `recipe/README.md`. `s_lerping 0` in the console brings the old sound back.

the full game's data (`hl1.zip`) carries the menu art of the first Xash3D under `valve/gfx/shell`: a strip of 62 buttons with their words in it (`btns_main.bmp`, 156 x 26 pixels a picture) and a picture for the heading of each screen (25 `head_*.bmp`). The menu draws a button or heading from them whenever they are there; the other four entries have none and the menu finds the strip of `extras.pk3`, with 71 buttons in another lettering. Drawn as the engine did, the old buttons had a yellow line under each of them (a row cleared with palette colour 0, which is yellow in this strip) and were drawn at 1.6 times their size or more by a fraction, so that every pixel was smeared. `recipe/patches/mainui-button-art.patch` clears with black and zooms the pictures by whole pixels; the lettering is still the old art's own ("Resum e" has its gap in the picture). `node wasm/menu-check.mjs` measures it on the real engine. The headings are the old art's own soft orange glows.

**Menu style** (the Menu appearance list of the game bar's Game section, called Menu lettering with the choices Text and Pictures until 2026-12-08 and Renderer until 2026-12-10, the values kept are the same; `web/menu-look.js`, `recipe/patches/mainui-menu-text.patch`) chooses how the engine's own menu is rendered: **Fonts** (the default), where it writes its buttons and headings itself in one font, the same in every entry, or **Bitmaps** (the default with the software renderer), where it draws the bitmap pictures that the game has for them (the full game's old ones, the other entries the engine's own from `extras.pk3`). The choice is kept with the game bar's others (and goes with Export data), typed into the engine as the cvar `ui_render_text` when it is up and at every change, and acts at once with the menu open. The text is made to look like the pictures it replaces. Its words are those of the full game's pictures (`web/menu-text.js`: Configuration and not Options, Difficult and not Hard, Create game, Use Defaults, Ok, Gamepad, Advanced controls, Advanced options, Internet games, Save/load game; a test holds the list). The letter of each button's hotkey is underlined, as the pictures have it (`recipe/patches/mainui-underline-heading.patch`: under the first letter of the name that is the hotkey, below the baseline, in the colour of the text), and the heading of a screen is as big and blurred as the picture of it, written in two fonts of its own, of 72% of the height of the heading's box and blurred by two degrees (the heading is the name of the button that opened its screen; while it travels from the button to its place it is written in the buttons' fonts, as before). `node wasm/menu-check.mjs` measures all three on the real engine.

Day One's `gameinfo.txt` names a training map that `dayone.zip` does not have, and choosing "Hazard course" in the in-game menu then never loaded. The page drops that line
after unpacking when the map is missing (`web/training.js`). Hazard Course has its own entry on the page.

## The Emupedia shell

Once a game starts, the page is the Emupedia shell (EmuShell, the submodule `shell/`, its `canvas-shell.js` entry) around the engine's own canvas: the game bar with Fullscreen and Capture mouse,
the settings panel with the master volume and mute, an Ask before closing the page choice and Forget data. `web/shell-config.js` is what the page tells it about the game: the
**Music**, **Sound FX** and **Suit voice** volumes (the engine's `MP3Volume`, `volume` and `suitvolume`, typed into the running engine as console commands and started from what the entry's saved `config.cfg` has), the
About text, what Forget data deletes (the saved games, the key bindings and settings of all entries, and the choices of the bar; the downloaded game files stay) and the keys to lock in fullscreen.

**Keys.** The game bar's Controls has Redefine keyboard keys and Redefine mouse buttons, on the engine's own bindings (`web/engine-keys.js`). What a key can do is the entry's own
`valve/gfx/shell/kb_act.lst` and the keys a new game starts with its `kb_def.lst` (`web/key-lists.js`; Day One has its own list and no defaults, and gets the engine's `resetkeys`);
A new game starts with the keys of its `kb_def.lst` and no others, as the Use Defaults button of the in-game Controls screen leaves them (`web/keys.js`, `addDefaultKeys`): the engine starts with its own keys
(the keypad's arrows, the gamepad's buttons) and the startup file of the full game, Hazard Course and Uplink never runs their `default.cfg`, so a game started without WASD. The gamepad's buttons keep what the engine gives them
(`unbindall` would take them) unless the file binds the button itself, and Quick save and Quick load are bound by the page in the words that the menu looks them up by.
A game played before that has the engine's own table of keys in the stored `config.cfg` (the page keeps a copy of what the engine writes, and it goes over the data's config), which would have kept it
without WASD for ever: a stored config whose keys are those of the engine's table and no others (`engineKeysOnly`) is the engine's and not the player's, so it is put after the data's config without its keys
(`keysFromData`, from `settings.js`), and the entry's keys count; a config with a key of the player's in it is used whole, as before. `node wasm/keys-check.mjs` looks at both a new profile and one with the old keys stored.
`web/key-names.js` turns a browser key into the engine's name for it. The bindings are read with one function added to the engine, `Wasm_KeyBinding` (`recipe/patches/engine-key-binding-export.patch`),
and written with the console commands `bind` and `unbind`; after each change the engine writes its config and the page keeps its copy (`settings.js`), so the keys are there after a reload.

**Movement keys.** WASD and the arrows both walk and step to the sides (strafe), and the comma and the period turn. The data of the game has it the other way (the arrows turn, the comma and the period step), so `web/keys.js` (`arrangeMovementKeys`, which the launcher runs before `addDefaultKeys`) changes those four lines of `valve/gfx/shell/kb_def.lst`, and, for Day One, which has no list, of `valve/default.cfg`, in the copy of the files that the engine gets: the Use Defaults of the in-game Controls screen, a new game, the game bar's Reset the keys and How to play all read the same keys. A line that binds one of the four keys to something else is left alone, and the player's own keys (the config that the engine saved) are theirs. How to play (`howToKeyboard` of `web/shell-config.js`) draws WASD and the arrows as two clusters, "Walk forward and back, and strafe left and right", and under them the keys that turn, "Turn left and right" (the shell's `kit.caps`); a game whose arrows turn (keys bound as the game once had them) has the arrows as "Walk forward and back, and turn".

**The menu's own arrow while the mouse is held.** A browser hides the pointer while a page holds it (the Capture mouse button of the game bar, Capture mouse on click, or the game itself), and the engine's menu, which still follows the relative movement, had nothing to show where it was. `web/menu-cursor.js` tells the engine `ui_draw_cursor 1` while the page holds the pointer and `0` when it lets go, and the menu library (`recipe/patches/mainui-software-cursor.patch`) draws an arrow of its own at the position of its cursor then; in a game the menu is not drawn, so nothing shows there.

**How to play** is laid out as Raptor's is (the shell draws it from the engine's bindings when it opens): a picture of the mouse with its buttons in the colour of what they do, the list of them with the same dots and the note
of `web/shell-config.js`; a Keyboard section with the movement as the clusters of a keyboard (`howToKeyboard`: WASD, which steps sideways, and the arrows, which turn; a place with no key is blank), and below them, as
groups, the keys that no cluster drew; Esc and the touch screen; and the page's own keys. The key pictures are the shell's (`shell/web/keys/`, the speedflips set, see its README).

**Touch controls** (Controls, Touch controls, Show controls: Automatic, On or Off; `web/touch.js`) switch the engine's own touch layer, its `touch_enable`: its buttons over the picture, the left half of the screen to move and the
right half to look. The engine starts with it off on the web, as on a desktop; Automatic turns it on for a device whose main pointer is a finger (`(pointer: coarse)`), On always, Off never. It is typed into the engine when it
is up and at every change (a game on a network keeps the input devices it connected with; the menu and a single-player game take a change at once), kept in the shell's prefs (`half-life.touch`) and in Export data.

After Show controls and a separator come the settings of the game's own Touch options screen (Configuration, Touch; `web/touch-rows.js`), on the same cvars: Look X and Look Y (`touch_yaw`, `touch_pitch`), Side and Forward (`touch_sidezone`, `touch_forwardzone`: how far the finger goes to move at full speed),
Ignore mouse (`m_ignore`), Enable acceleration (`touch_nonlinear_look`) with Power factor, Power multiplier and Exponent (`touch_pow_factor`, `touch_pow_mult`, `touch_exp_mult`), Grid and Grid size (`touch_grid_enable`, `touch_grid_count`), and Reset sensitivity, which asks for a second click. The screen's profiles (Activate, Delete, New
Profile, Save) are not in the bar: they need a name to be typed. Its Enable touch is Show controls. The engine keeps all of these but `m_ignore` in `touch.cfg`, with the buttons, and not in `config.cfg`; it writes that file by itself only when the buttons have been moved, and loads it only when it first draws the touch
controls. So a change in the bar is followed by `touch_exportconfig "touch.cfg"`, the page keeps the file as it keeps `config.cfg`, and the engine is told to load it (`touch_list`) when the game starts with one kept, and before the bar reads or changes a setting. A value set only in the game's own screen is not written by the engine,
and is gone after a reload unless the bar or the button editor writes the file afterwards. `node wasm/touch-check.mjs` checks this on the real engine.

**Video, Sound and About** are laid out as Raptor's are. Video: Renderer (WebGL 2, the default, or Software), which changes in the running game with nothing loaded anew: the page asks the engine (`page_renderer`, which the Renderer of the game's own Video modes screen sends too, on Apply), and at the start of its next frame, or once the map that is loading is up, the engine unloads one renderer's library and loads the other, on the same canvas and WebGL 2 context, with the models and the server kept. Every texture the engine, its libraries and the models had made is made again at its number from a record that the page keeps in the browser's memory (`web/texture-record.js`, 37 to 60 MB on a large map), the running map is set up again as at its start, with its decals, and the menu takes the new renderer's defaults where the player chose none. The software renderer draws at most 1920 by 1200 (its tables, and its fixed point across the screen): in a larger window it draws half of it each way, or a third, and that picture is put over the whole window, so that its pixels stay square. The HUD, the menu and the mouse go by the size that is drawn. Both libraries are fetched and loaded with a game (the second takes 8.5 or 25.6 MB of the engine's 256, whose largest maps use about 145). The patches: `recipe/patches/engine-swap-textures.patch`, `engine-window-kept.patch`, `ref-soft-swap-textures.patch`, `ref-soft-window-kept.patch`, `ref-webgl-swap-textures.patch`, `ref-webgl-window-kept.patch`, `ref-common-window-kept.patch`, `engine-renderer-choice.patch`, `mainui-renderer-apply.patch`), Frame rate (30, 45, 60, 90 or 120 fps, which is `gl_vsync 0` with `fps_max`, and, last, as in Raptor's list, Display rate, which is `gl_vsync 1`: the engine draws when
the browser asks for a picture, with the rate of the screen in its name, "Display rate (144 fps)"; kept as `half-life.framerate` and typed into the engine when it is up and at every change), Aspect ratio (the
shell's: Stretch to fill, the start, or 4:3, 16:10, 16:9, 21:9, with Widescreen filler for the bars; the engine is asked to draw at the size of the shape with its `width` and `height`, as for Scale),
Scale (1x, 0.5x, 0.33x, 0.25x, each label with the resolution it gives for the window as it is now, "0.5x (960×540)": the size the engine is asked for times the device pixel ratio, which is the size of its canvas; `picture.density` of `web/shell-config.js` says so to the shell, and `node wasm/video-check.mjs` compares every label with the real canvas, also with `--dpr=1.5`), Scaler (how a smaller picture is enlarged: Pixelated, or one of the GPU scalers of the shell's list, FSR 1 among them, with cleanEdge's settings; at 1x only FSR 1 does something, sharpening the picture; a screen effect draws the picture instead), Effects, and the game's own Brightness and Gamma: the engine's `brightness` (0 to 3) and `gamma` (1.8 to 3), as the 0 to 100 of the sliders of its Video options have them, starting from what the
entry's saved `config.cfg` has (the engine keeps them there). They move both ways while the game runs: the game bar's sliders are typed into the engine (`brightness`, `gamma`), the sliders of the in-game Video
options screen follow those cvars (`mainui-video-options-live.patch`), and the game bar reads the cvars back every 120 ms (`Wasm_CvarValue`, `engine-cvar-export.patch`) to move its own sliders with the in-game ones, even
while they are dragged; the two sliders have labels of the same width, so they are as wide as each other. Sound: Master, Music (`MP3Volume`), Sound FX (`volume`) and Suit voice (`suitvolume`), with the icons that Raptor's rows have (and the same three move both ways, as Brightness and Gamma do: the sliders of the in-game Audio screen follow the game bar's, `mainui-audio-live.patch`, and the game bar reads the cvars back every 120 ms). The rows that have a button in the game bar (Aspect ratio, Widescreen filler, Master) have the drawing of the button. About Half-Life has the icon of the game
(`web/images/half-life-icon.png`, the icon of Half-Life on the EmuOS desktop), its name and four paragraphs. `node wasm/video-check.mjs` looks at all of it on the real engine.

**How to play** is drawn from the engine's bindings as they are when it opens (the provider's `code(key)` is `codeOf` of `web/key-names.js`, the reverse of `engineKey`), with the key pictures of the shell's `keys/`
folder: Kai Noack's [Free Keyboard Graphics and Key Icons for Screencasts](https://github.com/q2apro/keyboard-keys-speedflips) (speedflips, 2014, public domain), 98 SVG files that the shell names in code and `pack-web.mjs` therefore
copies as a folder. `web/shell-config.js` adds the page's own row (Esc is the game's menu) and words Ask before closing for Half-Life.

`pack-web.mjs` copies only the files of the shell that `canvas-shell.js` imports, its style sheet and the key pictures, to `docs/shell/`. To move to another version of the shell: `git -C wasm/shell checkout <commit>`,
`node wasm/pack-web.mjs`, and commit `wasm/shell` and `docs/`.

## Game data

None belongs here. The page loads its game data from `DATA_BASE` (`web/games.js`), which needs `animated-title.zip`, `hd-background.zip`, `hc.zip`, `uplink.zip`, `dayone.zip`, `hl1.zip`, `hl1maps.zip`, `opfor.zip`, `op4.zip`, `op4maps.zip`, `bshift.zip`, `hldm.zip`, `hldm-bots.zip`, the `-extras.zip` of `hl1`, `uplink`, `dayone` and `opfor` (what each entry's maps and weapons ask for and its own data lacks) and `media/`. The sizes and SHA-256 hashes in
`web/games.js` must be those of the files: change both together, or the page rejects the download. `node wasm/check-data.mjs` says whether they do.

## Publishing

Push `wasm-port`. The workflow `.github/workflows/pages.yml` deploys `docs/` when the push changes it, and not otherwise: a deployment gives every file a new `ETag`, and a browser then downloads even the unchanged ones again. To deploy by hand:
Actions, Pages, Run workflow. Do not put `[skip ci]` on a commit that changes `docs/`: it would not be published.

This needs two settings of the repository, which a push cannot make: Settings, Pages, Source is GitHub Actions; and in Actions the workflow Build & Deploy Engine (`c-cpp.yml`, inherited from upstream) is disabled, as it runs on every push and replaces
releases. In a new fork it starts by itself with the first push that adds a workflow: cancel that run and disable it at once.

## Building the engine and the game libraries

```bash
node wasm/build.mjs                 # all five: engine, hlsdk (Half-Life's game libraries), opfor, bshift, bots
node wasm/build.mjs engine          # or one of them; --jobs=<n> (half of the processors, for compiling and linking), --work=<folder>, --engine-source=<folder>, --skip-patch=<names>
node wasm/pack-web.mjs
```

The engine needs these of its submodules (a build without one of them leaves that part out without a word, so `build.mjs` stops instead):

```bash
git submodule update --init --recursive 3rdparty/mainui 3rdparty/MultiEmulator 3rdparty/extras/xash-extras 3rdparty/library_suffix 3rdparty/libbacktrace/libbacktrace 3rdparty/bzip2/bzip2 3rdparty/libogg/libogg 3rdparty/opus/opus 3rdparty/opusfile/opusfile 3rdparty/vorbis/vorbis-src
```

It needs the [Emscripten SDK](https://emscripten.org/docs/getting_started/downloads.html), Node, Git and nothing else: no container, make or ninja (the projects' own `waf` runs under the SDK's Python). `EMSDK` names the SDK's folder where it is not the usual one (`C:\emsdk`, `~/emsdk`), and `recipe/versions.env` names the version that the builds were tried with. The engine's source is this repository itself: what git tracks of it outside `wasm/` and `docs/`, with those submodules (see [`recipe/README.md`](recipe/README.md)); the game libraries' is `hlsdk-portable/`. All are copied, never written to. The results go to `../hl1-engine-build/{patched,hlsdk,opfor}/dist`, each with a `SHA256SUMS` that `pack-web.mjs` checks.

The engine is built for speed (`recipe/patches/engine-optimize-speed.patch`): built for size, as the 1.2.2 package was, this compiler made the engine of that time slower than the published one.

The engine and every library are built by one SDK: Emscripten does not promise that a library of one version loads into an engine of another.

## Comparing builds

Before an engine built another way (another compiler, other options) goes to players, `node wasm/regress.mjs` plays several builds side by side and judges each against the first, the baseline:

```bash
node wasm/regress.mjs --data=<folder> --build=published=rev:<commit> --build=speed=site:docs --build=size=work:../hl1-engine-build/size
```

A build is a commit's `docs/` (`rev:`), a folder that `build.mjs --work=` wrote into (`work:`, packed for the run) or a site folder (`site:`). A build whose page names an older data file than the one there now gets that version from the data folder's history (`regress/data.mjs`). To see everything that changed between two engines, not only how fast they are, the design is in `docs/specs/2026-12-28-regression-harness-design.md`; for the move to the June 2026 engine:

```bash
node wasm/regress.mjs --data=<folder> --build=before=rev:5f99ca6d --build=now=site:docs --expected=wasm/regress/expected-june.json
```

`--quick` takes two maps of each entry and leaves out the slow suites; `--only=<regular expression>` holds the tour and the transitions to the maps and level changes it names, to look at one again; `--resume` with the same `--out=` goes on with a stopped run; `--expected=` names the differences that are meant, each with its reason, which the report lists apart. The suites (`--suites=`, all by default):

- **static**: the modules' sizes as downloaded, the functions the page calls, no names of folders of the computer that built them.
- **boot**: every entry starts and says nothing that the baseline does not; the game goes on while a demo is recorded and with a frame rate limit.
- **console**: the console's variables with their values, and its commands.
- **maps**: every map of every entry loads, runs 40 fixed steps and is frozen: the same picture as the baseline's (`--maps=<n>` takes the first few, for a quick look).
- **determinism**: the same scripted play, run by the engine as it starts, at a fixed step, the random numbers seeded alike (the page's clock held) and the frame clock moving one step a frame, with no sound, ends in the same saved game, byte for byte.
- **saves**: saved games made by one build load in the other, where the player stood.
- **speed**: 1100 frames of the same scripted play on five maps, timed in each build in turn, in a changing order, when the computer is quiet (`--rounds=`, `--quiet=`): a candidate fails when the whole 95% interval is more than 5% slower.
- **tour**: every map in a fresh start with the same script, no sound, a fixed time step and a held clock: the saved game's entities field by field (positions within 2 units, health within 1, times left out), the models and textures loaded, pictures to four sides in the WebGL and the software renderer, and what each build makes of the baseline's saved game. A difference that the baseline also has against itself with another random seed (a monster's choice of animation, where a cockroach runs) is set aside as chance; a creature's field that chance changes anywhere in the run is a warning, not a failure, where it differs. A difference that all five seeds failed to explain is not replayed for when it comes again, to the letter, on another map (an intended change shows on all of them); it is reported each time.
- **transitions**: every level change the maps define, taken with weapons in hand: the map arrived at, and what is in it. Where the game itself stops both builds the same way (a map with no way back for the landmark, a player killed on arriving), that is the data's or the script's, and the change is skipped with the reason; the tour does the same with a map that kills the player where they start.
- **moves**: walking, strafing, turning, jumping and crouching; every weapon fired; a grenade at the player's feet.
- **menus**: a picture of every menu screen.
- **carryover**: settings, key bindings, a saved game and the page's own settings written by the baseline, read by the candidate at the same address.
- **sound**: a scene's sound is about as loud as the baseline's and loads the same sounds, counting a difference only if replays of both builds with other seeds show it too.
- **checks**: the one-time checks of the patched parts, on each candidate.
- **guards**: the faults that got past the tests and past this comparison, each with a check of its own (`guards-check.mjs`), judged on each candidate by itself, since a fault that two builds share shows in no
  comparison of them; the baseline is asked only about what a candidate missed. It also runs alone, on one site, before a publish: `node wasm/guards-check.mjs --data=<folder>` (`--only=<regular expression>` takes some of them). A fault found late gets its guard there. `swap` changes the renderer in every entry and holds the picture against a start in the other renderer, then in Hazard Course twenty changes, bullet holes, the menu, the console, a map that loads, a saved game, a resize, a hidden page and Quit; and windows larger than the software renderer draws, with a click on the menu in one.

In the playthrough, the level changes and the moves, the builds draw the same random numbers: the harness puts its own behind the two pointers through which the game asks for them (`regress/random.mjs`), in any build as it is. A number depends on the seed, on the range asked and on how often that range was asked since the map began, so a build that draws one more of its own does not give every creature after it another choice. The engine's own first numbers are read before that and compared between the builds.

A difference in a picture or a saved game is tried against the baseline again before it counts. The report (`report.md`, `changes.html` with the differing pictures side by side, `results.json`, the checks' logs) goes to `../hl1-engine-build/regress/`. A full run takes many hours and needs a computer doing little else.

Most of the time of the playthrough and the level changes goes into starting the game, once for each map and build. `--per-game=8` plays eight maps, or level changes, in one game a build, one after another: several times faster, with both builds playing them in the same order. A map where anything differs is then looked at in games of its own, as without, and what showed only after other maps is said too. A visit to the baseline kept from an earlier run is used only for the games of their own.

The playthrough and the level changes are worked on by two browsers at once (`--workers=`; more than two was no faster); speed is measured alone. The run says as it starts how long it is likely to take, and every minute how far it is and when it will end, from how long each step took in the runs before (`--timings=`, by default `regress/timings.json` in the engine's work folder); the same is in `status.json` beside the report. The playthrough and the level changes plan every map and change before they start: one never timed is taken to last as the others of its game do, and one whose visit to the baseline is kept from before has a time of its own. A long step says how far it is: the suites by what they have done, the checks and guards by what they print. The first run on a computer has no times to plan from.

Every check says its own progress too, with or without the harness: `progress 12/40 | 95 s so far | about 210 s left`, by when each step of it was done the time before (`regress/check-timings.json` beside the harness's), and at the end its slowest steps. The unit tests say the same through a reporter of their own, beside the ordinary one:

```bash
node --test --test-reporter=spec --test-reporter-destination=stdout --test-reporter=./wasm/test/progress-reporter.mjs --test-reporter-destination=stderr "wasm/test/*.test.mjs"
```

`recipe/build-wasm.sh`, `recipe/dockerfiles/` and `recipe/README.md` are the record of how the published 1.2.2 package was built (in containers, with the older SDKs named there). Nothing here runs them, and a build by `build.mjs` does not give that package's bytes.
