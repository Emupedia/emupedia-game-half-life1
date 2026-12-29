// Differences that are meant (wasm/regress/expected.mjs): a rule with a reason takes them out of what has to be looked at, one difference at a time, and the report lists them apart.
//
//   node --test wasm/test/regress-expected.test.mjs

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { changesPage, likelyChance, report, verdict } from '../regress/analyze.mjs';
import { applyExpected } from '../regress/expected.mjs';

const result = (suite, name, status, extra = {}) => ({ suite, name, build: 'now', status, detail: '', ...extra });
const diff = (classname, field, base = 1, own = 2) => ({ kind: 'field', key: `${classname}#1.${field}`, classname, field, base, own });

test('a result that a rule names is expected, with the rule\'s reason; one that passes is left alone', () => {
	const rules = [{ suite: 'menus', name: '^main$', reason: 'Custom game is gone' }];
	const [main, other, fine] = applyExpected([result('menus', 'main', 'fail'), result('menus', 'video', 'fail'), result('menus', 'main', 'pass')], rules);
	assert.equal(main.status, 'expected');
	assert.equal(main.reason, 'Custom game is gone');
	assert.equal(other.status, 'fail');
	assert.equal(fine.status, 'pass');
});

test('a rule about a detail asks for both the suite and the detail', () => {
	const rules = [{ suite: 'console', detail: 'removed: dsp_off', reason: 'gone upstream' }];
	const [yes, no] = applyExpected([result('console', 'variables', 'fail', { detail: 'removed: dsp_off' }), result('console', 'commands', 'fail', { detail: 'removed: x' })], rules);
	assert.deepEqual([yes.status, no.status], ['expected', 'fail']);
});

test('differences of a map are explained one by one: what no rule explains stays, and the line says how many were set aside', () => {
	const rules = [{ suite: 'tour', classname: '^monster_', field: '^sequence$', reason: 'monsters think at other times' }];
	const map = result('tour', 'hl1/c1a0', 'fail', { diffs: [diff('monster_scientist', 'sequence'), diff('player', 'health', 100, 80)] });
	const [judged] = applyExpected([map], rules);
	assert.equal(judged.status, 'fail');
	assert.match(judged.detail, /player\.health \(100→80\)/);
	assert.doesNotMatch(judged.detail, /sequence/);
	assert.match(judged.detail, /1 expected/);
	const [all] = applyExpected([result('tour', 'hl1/c1a0', 'fail', { diffs: [diff('monster_scientist', 'sequence')] })], rules);
	assert.equal(all.status, 'expected');
	assert.equal(all.reason, 'monsters think at other times');
});

test('a result with more than differences to show is not explained away by its differences alone', () => {
	const rules = [{ suite: 'tour', field: '.', reason: 'all fields' }];
	const [judged] = applyExpected([result('tour', 'hl1/c1a0', 'fail', { diffs: [diff('a', 'b')], also: ['pictures differ: front'] })], rules);
	assert.equal(judged.status, 'fail');
	assert.match(judged.detail, /pictures differ: front/);
});

test('a rule that names nothing to match is refused: it would explain everything away', () => {
	assert.throws(() => applyExpected([], [{ reason: 'no suite' }]), /suite/);
	assert.throws(() => applyExpected([], [{ suite: 'tour' }]), /reason/);
	assert.throws(() => applyExpected([], [{ suite: 'tour', reason: 'everything' }]), /says what it matches/);
});

test('the rules for the move to the June engine are well formed, and leave a change of health or ammunition to be looked at', () => {
	const rules = JSON.parse(fs.readFileSync(new URL('../regress/expected-june.json', import.meta.url), 'utf8'));
	const [map] = applyExpected([result('tour', 'hl1/c1a0', 'fail', { diffs: [diff('player', 'health'), diff('player', 'm_rgAmmo')] })], rules);
	assert.equal(map.status, 'fail');
});

test('a creature\'s field that chance changes somewhere in the run is likely chance where it differs: a warning, not a failure; the player is judged where it is', () => {
	const results = likelyChance([
		result('tour', 'a', 'pass', { chance: ['monster_barney.sequence', 'player.health'] }),
		result('transitions', 'b', 'fail', { diffs: [diff('monster_barney', 'sequence')] }),
		result('tour', 'c', 'fail', { diffs: [diff('monster_barney', 'sequence'), diff('player', 'health')] }),
		result('tour', 'd', 'fail', { diffs: [diff('monster_barney', 'sequence')], also: ['the picture ahead differs'] })
	]);
	assert.deepEqual(results.map((r) => r.status), ['pass', 'warn', 'fail', 'fail']);
	assert.match(results[1].detail, /likely chance: monster_barney\.sequence/);
	assert.match(results[2].detail, /player\.health/);
	assert.match(results[2].detail, /1 likely chance/);
	assert.match(results[3].detail, /the picture ahead differs/);
});

test('the report sums up what differs over all maps: each class and field once, with the number of places it differs in', () => {
	const maps = ['a', 'b', 'c'].map((map) => result('tour', map, 'fail', { diffs: [diff('monster_barney', 'sequence'), diff('monster_barney', 'sequence'), ...(map === 'c' ? [diff('player', 'health')] : [])] }));
	const text = report({ baseline: 'old', builds: ['old', 'now'], results: [...maps, result('tour', 'd', 'expected', { reason: 'x', diffs: [diff('player', 'health')] })], seconds: 1 });
	assert.match(text, /### Over all of them\n\n- tour monster_barney\.sequence: in 3 \(a, b, c\)\n- tour player\.health: in 1 \(c\)/);
	const gone = (name) => ({ kind: 'unloaded', key: name, classname: 'texture', field: name });
	const loads = report({ baseline: 'old', builds: ['old', 'now'], results: [result('tour', 'a', 'fail', { diffs: [gone('#x'), gone('#y')] }), result('tour', 'b', 'fail', { diffs: [gone('#x'), diff('player', 'health')] })], seconds: 1 });
	assert.match(loads, /- tour textures no longer loaded: in 2 \(a, b\): #x #y\n/);
});

test('the page of changes shows the pictures of both builds side by side, what has to be looked at first, with the text made harmless', () => {
	const results = [
		result('menus', 'audio', 'expected', { reason: 'new look', pictures: [['screen', 'pictures/a-old.png', 'pictures/a-now.png']] }),
		result('tour', 'hc/t0a0', 'fail', { detail: '<b> & differs', pictures: [['ahead', 'pictures/t-old.png', 'pictures/t-now.png']] }),
		result('boot', 'hc', 'pass')
	];
	const page = changesPage(results);
	assert.match(page, /<img[^>]+src="pictures\/t-old\.png"[^>]*>\s*<img[^>]+src="pictures\/t-now\.png"/);
	assert.match(page, /&lt;b&gt; &amp; differs/);
	assert.ok(page.indexOf('hc/t0a0') < page.indexOf('menus audio'), 'the failure comes before the expected one');
	assert.doesNotMatch(page, /boot hc/);
});

test('the report puts what has to be looked at first and what is expected apart, by reason; expected differences do not stop a verdict', () => {
	const results = [result('boot', 'hc', 'pass'), result('menus', 'main', 'expected', { reason: 'Custom game is gone' }), result('menus', 'audio', 'expected', { reason: 'Custom game is gone' })];
	assert.equal(verdict(results).word, 'ready');
	const text = report({ baseline: 'old', builds: ['old', 'now'], results, seconds: 5 });
	assert.match(text, /2 expected/);
	assert.match(text, /### Expected\n\n- Custom game is gone \(2\): menus main, menus audio/);
	const bad = report({ baseline: 'old', builds: ['old', 'now'], results: [...results, result('tour', 'x', 'fail', { detail: 'player.health' })], seconds: 5 });
	assert.ok(bad.indexOf('**FAIL** tour x') < bad.indexOf('### Expected'));
});
