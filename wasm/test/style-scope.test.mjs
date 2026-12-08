import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// The shell's stage and bar share the page with the menu, and use class names of their own (its Emupedia logo is `.logo`, its progress is a `<progress>`). A rule of the
// menu that names such a class without `.container` in front moves a part of the shell: `.logo { position: relative; top: 70px }` once put the logo of the bar out of sight.
test('the page\'s style sheet styles the menu under .container, so that it cannot reach the shell\'s bar and stage', () => {
	const css = fs.readFileSync(new URL('../web/style.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
	const selectors = [...css.matchAll(/([^{}]+)\{/g)].flatMap((match) => match[1].split(',').map((selector) => selector.trim()));
	// (@font-face names a family of the page's own: no element of the shell can be reached through it)
	const ofThePage = new Set(['html', 'body', '[hidden]', '#shell-mount', '@font-face']);
	assert.deepEqual(selectors.filter((selector) => selector && !selector.startsWith('.container') && !ofThePage.has(selector)), []);
	assert.ok(selectors.some((selector) => selector.startsWith('.container .menu')), 'the menu is styled');
});
