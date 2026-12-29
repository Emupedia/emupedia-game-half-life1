# Change-detecting regression harness: implementation plan

> Executed natively in this session (superpowers:executing-plans), one fresh review at the end.

**Goal:** `wasm/regress.mjs` lists everything that differs between two builds of the page.
**Spec:** wasm/docs/specs/2026-12-28-regression-harness-design.md
**Architecture:** pure judging modules (tested with node --test) plus browser suites that collect records and hand them to them.

## Global constraints
- No commit or push (the user commits). No local paths or private folder names in repo files.
- Tests are self-contained: synthetic saves and BSPs, no game data. Temp folders through test/temp-fixture.mjs.
- One browser at work at a time; test browsers through launchChrome (hidden desktop, muted). Nothing left in Temp.
- wasm/docs, never docs/ (docs/ is the live site).

## Review Focus
1. A build that hangs or crashes on one map: that map fails, the run goes on.
2. A run stopped half way: --resume redoes only what has no record.
3. A baseline that differs from itself: reported as noise, not as a change, and counted.
4. A map or entity present in only one build: reported, not silently skipped.
5. A suite that observes nothing (empty list, parse failure): fails, never passes.

## Tasks
1. `regress/savefile.mjs`: `decodeSave(save: Buffer) → Map<map, Entity[]>`, `Entity = {index, classname, player, fields: Object<name, number|number[]|string>}`. Test `test/regress-save.test.mjs`: synthetic save (tokens, ETABLE, ENTVARS/BASE blocks); string, int, float, vector; empty slot.
2. `regress/compare.mjs`: `compareStates(base, own, {position = 2, health = 1}) → Diff[]` (`{kind: 'missing'|'added'|'field', key, field, base, own}`), `withoutNoise(diffs, noise) → {changes, noise}`, `summarise(diffs) → string`, `compareSets(base, own) → {added, removed}`. Tests: tolerance, time fields ignored, missing/added, noise subtraction, empty input.
3. `regress/expected.mjs` + report: `applyExpected(results, expected) → results` (status 'expected', reason); `report` lists unexplained first, expected apart; `verdict` ignores expected. Tests.
4. `regress/bsp.mjs`: `entityLump(bsp: Buffer) → Object[]`, `transitions(mapsByName) → [{from, to, landmark}]`. Test with synthetic BSP.
5. `regress/consolelists.mjs`: `cvarsIn(lines)`, `commandsIn(lines)`; suite `console`. Test parsers on real line shapes.
6. `regress/tour.mjs`: suite `tour` (records, noise rerun, cross-load, pictures both renderers, --resume).
7. `regress/journeys.mjs`: suites `transitions` and `moves`.
8. `regress/screens.mjs`: suites `menus`, `carryover`; `sound` also compares loaded sounds.
9. Wiring in `regress.mjs`: new suites, `--quick`, `--expected`, `--resume`, `changes.html`; README.
10. Quick run, fix what the harness gets wrong, full run in the background, triage, expected-june.json.
11. Fresh review of the diff (same model), one fix pass.
