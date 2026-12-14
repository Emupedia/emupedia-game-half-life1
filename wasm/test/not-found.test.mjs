// docs/404.html (wasm/not-found.mjs): the page of the game with the lines that find the site's root first in its head.  No browser: the lines are run against a made-up address and a made-up
// server, as a browser would run them, and the base they make is what is checked.  And the file in docs/ is what pack-web.mjs would write from the index.html next to it.
//
//   node wasm/test/run.mjs      (or: node --test wasm/test/*.test.mjs)

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { notFoundPage } from '../not-found.mjs';

const MARKER = 'app.js';                        // the file of the site's root that pack-web.mjs asks for (and that no other folder of the site has)
const SITE = '/emupedia-game-half-life1/';
const PAGE = '<!doctype html>\n<html lang="en">\n<head>\n\t<meta charset="utf-8">\n\t<title>A game</title>\n\t<link rel="stylesheet" href="shell/style.css">\n</head>\n<body></body>\n</html>\n';
const lines = (html) => /<script>([\s\S]*?)<\/script>/.exec(html)[1];

// the base the lines make when the page was asked for at `pathname` and the site's root is at `site` (a folder that answers 200 for the marker; anything else is a 404)
function baseAt(html, pathname, site, { search = '', hash = '', refuse = false } = {}) {
	const written = [], asked = [], replaced = [];
	class Request { open(method, url) { this.url = url; asked.push(`${method} ${url}`); } send() { this.status = this.url === `${site}${MARKER}` ? 200 : 404; } }
	const history = { replaceState: (...args) => { if (refuse) throw new Error('SecurityError'); replaced.push(args); } };
	vm.runInNewContext(lines(html), { location: { pathname, search, hash }, history, XMLHttpRequest: Request, document: { write: (text) => written.push(text) } });
	assert.equal(written.length, 1, `one <base> expected, got ${JSON.stringify(written)}`);
	return { base: /href="([^"]*)"/.exec(written[0])[1], asked, replaced };
}

const page = notFoundPage(PAGE, MARKER);

test('404.html is the same page, with the lines right after the charset and nothing else changed', () => {
	assert.ok(page.startsWith('<!doctype html>\n<html lang="en">\n<head>\n\t<meta charset="utf-8">\n\t<script>\n'));
	assert.equal(page.replace(/\t<script>[\s\S]*?<\/script>\n/, ''), PAGE);
	assert.equal([...page.matchAll(/<script>/g)].length, 1);
});

test('at the site\'s own folder, one level, three levels and a file name below it, the base is the site\'s root', () => {
	for (const pathname of [SITE, `${SITE}old-page`, `${SITE}a/`, `${SITE}a/b/c/`, `${SITE}a/b/page.html`, `${SITE}shell/nothing.js`]) assert.equal(baseAt(page, pathname, SITE).base, SITE, pathname);
});

test('a site at the root of a host is found too, and the walk goes up one folder at a time', () => {
	assert.equal(baseAt(page, '/a/b/', '/').base, '/');
	assert.deepEqual(baseAt(page, '/g/a/b/', '/g/').asked, [`HEAD /g/a/b/${MARKER}`, `HEAD /g/a/${MARKER}`, `HEAD /g/${MARKER}`]);
});

test('a site that nobody answers for ends at the root of the host and does not walk for ever', () => {
	assert.equal(baseAt(page, '/a/b/c/', '/nowhere/').base, '/');
});

test('the address in the bar becomes the address of the site, with its query and hash, and stays when the root is not found or the browser refuses', () => {
	assert.deepEqual(baseAt(page, `${SITE}a/b/c/`, SITE, { search: '?x=1', hash: '#top' }).replaced, [[null, '', `${SITE}?x=1#top`]]);
	assert.deepEqual(baseAt(page, '/a/b/c/', '/nowhere/').replaced, []);
	assert.equal(baseAt(page, '/g/a/', '/g/', { refuse: true }).base, '/g/');
});

test('a marker that is not a file name is refused, and so is a page with no charset to put the lines after', () => {
	assert.throws(() => notFoundPage(PAGE, "host.js'+alert(1)+'"), /name of a file/);
	assert.throws(() => notFoundPage('<html><head></head></html>', MARKER), /no <meta charset/);
});

test('a page indented with spaces gets lines indented with spaces', () => {
	const spaces = notFoundPage('<head>\n  <meta charset="utf-8">\n  <title>x</title>\n</head>\n', MARKER);
	assert.match(spaces, /\n {2}<script>\n {4}\/\/ 404\.html/);
	assert.ok(!/\t/.test(spaces));
});

test('docs/404.html is what the packer writes from docs/index.html', () => {
	const docs = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs');
	assert.equal(fs.readFileSync(path.join(docs, '404.html'), 'utf8'), notFoundPage(fs.readFileSync(path.join(docs, 'index.html'), 'utf8'), MARKER));
});
