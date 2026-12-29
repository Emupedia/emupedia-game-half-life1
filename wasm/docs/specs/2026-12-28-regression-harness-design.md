# Regression harness: what changed between two builds

`node wasm/regress.mjs` plays two or more builds of the page side by side and lists what differs. It was extended for the move to the June 2026 engine (before: commit `5f99ca6d`; after: the branch since), and it takes any two builds.

## What it is for

To know every difference a player could notice between the build that was live and the one that replaces it, and to say which of them are intended.

## What it compares

| Suite | What it observes in each build |
| --- | --- |
| `static` | download sizes, the functions the page calls |
| `boot` | every entry starts; what the engine complains about |
| `console` | every console variable with its default value, every console command |
| `maps` | every map in one long session: a picture, the entity count, load time, memory |
| `tour` | every map in a fresh start with the same script, fixed time step, seeded random numbers and no sound: the saved game decoded (every entity and its fields, the player's weapons and ammunition), models and textures loaded, pictures to four sides in the WebGL and the software renderer, and the baseline's saved game of the map loaded by the candidate |
| `transitions` | every level change the maps define (`trigger_changelevel`), taken with weapons in hand: where the player arrives, with what, among which entities |
| `moves` | walking, strafing, turning, jumping and crouching (where the player is at each step); every weapon fired (ammunition left); a grenade at the player's feet (health left) |
| `menus` | a picture of every menu screen |
| `determinism` | the same scripted play, byte for byte (useful between builds of one engine) |
| `saves` | saved games cross-loaded |
| `speed` | frames a second |
| `sound` | how loud a scripted play is, and which sounds it loads |
| `carryover` | settings, key bindings, saved games and the page's own settings written by the baseline, then read by the candidate at the same address: what a player meets when the site updates |
| `checks` | the repository's page checks |

## How differences are judged

- **Game state** is compared field by field: entities are matched by their number and class, positions within 2 units, health within 1. Fields that hold times are left out: they move with the order in which things think.
- **Chance** is taken out: the engine seeds its random numbers from the clock, which the harness holds, so where a map differs the baseline plays it again with other seeds, and what it changes by itself is set aside and counted. A creature's field that chance changes anywhere in the run is reported as likely chance, a warning, where it differs: a few replays of one map cannot show every choice. Players, weapons and doors are judged where they are. Three things that are chance by themselves are kept out of the comparison: who is shot while a map comes up (the tour and the transitions play in god mode from the moment there is a player), the player's animation speed (the idle pose is picked at random as it spawns) and projectiles in flight at the frame a map is frozen. What the game itself cannot do in either build (a level change with no way back for its landmark) is skipped with the reason.
- **Expected differences** are written in a file (`wasm/regress/expected-june.json`), each with its reason. A result that matches one is reported apart, with the reason; everything else is at the top of the report.

## What it writes

`report.md` (unexplained differences first, then expected ones, then the figures), `changes.html` (the differing pictures side by side), `results.json`, and a record per map, so that a run that was stopped goes on with `--resume`.

## Running it

```
node wasm/regress.mjs --data=<the game data folder> --build=before=rev:5f99ca6d --build=now=site:docs --expected=wasm/regress/expected-june.json
```

`--quick` takes a few maps of each entry and leaves out the slow suites: minutes, to see that nothing is badly off. A full run goes through every map and level change in both renderers and takes overnight. `--suites=`, `--entries=` and `--maps=` narrow a run.

## Choices made

- **The harness already there was extended** rather than a new one written: its browser driving, servers, data handling and report carry over.
- **Replaying recorded demos** was not chosen: a demo replays what a server sent, so it tests drawing and little of the game.
- **Native builds side by side** were not chosen: fast, but not the code that players run.

## Not covered

Playing over a network, a person's judgement of how the game feels and sounds, and fixing what is found.
