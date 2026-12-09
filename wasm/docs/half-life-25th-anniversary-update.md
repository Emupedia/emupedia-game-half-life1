# Half-Life 25th Anniversary Update: what changed

A condensed change log of the update Valve released for Half-Life's 25th anniversary (November 2023), written in our own words from Valve's page at
<https://www.half-life.com/en/halflife/25th> (read on 2026-12-09). The page has the full list and the exact wording; this is a shorter summary for people working on this port. The page
shows its list under "Bug fixes and change notes", after a presentation of the headline features.

The Half-Life page of this repository runs the engine Xash3D FWGS, not Valve's engine, and the HD backgrounds and the animated game title of its menu are from this update (they are in the
data repository). So this is a record of what the update did, not of what this page does.

## The headline features

- **Uplink** (the standalone demo from 1998) is part of the game, in the New Game menu.
- **Four new Half-Life Deathmatch maps** by Valve's level designers: `contamination`, `pool_party`, `disposal` and `rocket_frenzy`.
- **Three older deathmatch maps** from the 1999 CD *Half-Life: Further Data*: `doublecross`, `rust_mill`, `xen_dm`.
- **Player models**: Ivan the Space Biker and Prototype Barney (from the alpha builds), and from Further Data the Skeleton (its eyes can be tinted now) and Too Much Coffee Man.
  Dozens of sprays from that CD too.
- **Graphics**: a widescreen field of view, a switch for texture smoothing in the OpenGL renderer, lighting fixes with the long-lost overbright of the GL renderer, and the software
  renderer on Linux.
- **Controllers and networking**: a gamepad configuration out of the box; Steam Networking (join a friend or take an invitation) and Steam Friends Rich Presence.
- **Steam Deck**: the game passes Valve's own "Verified" tests now, at 800p, with better controls and menus. The native Linux runtime is the default.
- **UI scaling** for higher resolutions: menus, dialogs, fonts and the HUD scale up.
- **Restored content**: the Valve logo intro video (skipped with `-novid`), a main menu in the style of the 1998 one with its original artwork, and the original (not "HD") models as the default.
- New interviews with the Half-Life team (a film by Secret Tape), and wallpapers.

## Gameplay and multiplayer

- Grenade throwing has better physics; the first spawn points in multiplayer are more random.
- Satchel charges: the primary button always throws a new one, the secondary always detonates.
- The .357 does 50 damage, not 40. The Hive Hand reloads in 0.3 s, not 0.5 s per shot, and is chosen over the pistol when picked up. The MP5 is full when picked up.
- A player no longer drops an empty weapon; a dropped one is loaded from the backpack of the player who died.
- Client prediction uses hitboxes, not only bounding boxes (fewer "ghost shots"), and the predicted crowbar damage is right.
- Characters no longer talk over important dialogue with their greetings; cyclers and func_button entities can be the target of a scripted sentence, and speak in multiplayer.
- The single-player auto-aim setting and the cvars `pausable` and `sv_maxspeed` no longer keep what a multiplayer game set.

## Fixes

- Pushable entities moved by the frame rate; players at a high frame rate froze when they died in multiplayer; the player could stick at some level transitions.
- View-bob angles; the red barrels at the start of Surface Tension that did not launch; snarks attacking func_wall type entities and failing to deploy when crouching and looking down.
- The flashlight HUD empty after loading a save; rockets in sky contents that did not always explode; wrong bullet impact sounds for NPCs; a loud noise from a gauss gun charged across a
  level change; singleplayer weapons that did not switch away when empty.
- Interpolation artifacts on animated models moved by other entities; a crash in mods that show key bindings in their UI; some buffer overflow exploits; other security fixes.
- Skyboxes and sky colours that carried over when the map changed in multiplayer; the game looking too dark after changing video settings; MSAA in a window; mipmaps on studio models;
  the gluon gun's sprite and noise; the application icon with the software renderer; player and spray pictures that did not update their colours on the settings screen.
- The software renderer: stretched at widescreen sizes, and crashing in fullscreen on systems without 16-bit colour. It now leaves out the resolutions it cannot use (unless the display has only one).

## Menus, HUD and settings

- The main menu and its buttons are reskinned and scale to the resolution without stretching; backgrounds up to 3840x1600 are supported.
- The HUD uses double or triple size sprites at high resolutions; the HEV suit display moved to the left and stays there at any size.
- New settings: "Enable texture filtering", "Allow widescreen Field of View" and "Lower Input Latency" (it makes the CPU and the GPU wait for each other).
- The settings screens were reorganised for legibility and controller navigation, and keyboard and controller navigation was improved everywhere. The pause menu knows the current mode.
- The default server name and player name come from the player's Steam persona. The Steam platform menu is gone (Steam has all of it). The "Low video quality" setting was removed.
- Input was rewritten, which fixes jerky mouse and joystick movement. Custom Steam Input configurations should be rebuilt from the new official one.
- Default resolution follows the desktop (not a 640x480 window); default gamma is 2.2, not 2.5.

## Engine limits and tools for mod makers

| Limit | Before | After |
| --- | --- | --- |
| Dynamic sound channels | 8 | 32 |
| Sentences in `sentences.txt` | 1536 | 2048 |
| `MAX_EDICTS` | 900 | 1200 |
| `MAX_PACKET_ENTITIES` | 256 | 1024 |
| `MAX_GLTEXTURES` | 4800 | 10000 |
| Software renderer: spans / surfaces / edges | 3000 / 2000 / 7200 | 6000 / 4000 / 14400 |

- UI sprites and textures can be larger than 256x256; UI fonts have two new render modes, "blur" and "additive"; font rendering is better.
- `func_vehicle` from Counter-Strike is in, for mod makers (the full SDK update was promised for later).
- OpenGL optimisations for the Steam Deck, and optimisations for the larger limits; localisation files updated; many stability and behaviour fixes.

## Versions

- The version before the update is kept as a public beta branch on Steam, `steam_legacy`, "Pre-25th Anniversary Build", for mods that misbehave with the new one.
- Valve calls the anniversary version the definitive Half-Life and the one it will support; Half-Life: Source stays available but is less visible on the Steam store.
