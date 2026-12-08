import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readZip } from '../web/zip.js';

const wasm = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(wasm, 'web', file), 'utf8');
const css = () => read('style.css').replace(/\/\*[\s\S]*?\*\//g, '');

// the menu of the game writes its buttons in Fira Sans (3rdparty/mainui at 0659b939, font/FontManager.cpp: its "Trebuchet MS" is gfx/fonts/FiraSans-Regular.ttf of the engine's extras.pk3), and
// the page's menu is lettered the same: the file is that one, and comes with the licence it is under
test('the font of the page\'s menu is the engine\'s own Fira Sans, with its licence', async () => {
	const extras = await readZip(new Uint8Array(fs.readFileSync(path.resolve(wasm, '../docs/xash3d/valve/extras.pk3'))));
	for (const name of ['FiraSans-Regular.ttf', 'FiraSans-OFL.txt']) {
		const own = extras.find((file) => file.path === `gfx/fonts/${name}`);
		assert.ok(own, `${name} is in extras.pk3`);
		assert.deepEqual(new Uint8Array(fs.readFileSync(path.join(wasm, 'web/fonts', name))), own.bytes, name);
	}
});

// git would turn the line ends of the licence into the platform's (the warning "CRLF will be replaced by LF"), and a copy made on another system would not be the engine's file any more
test('git keeps the font files byte for byte', () => {
	assert.match(fs.readFileSync(path.join(wasm, 'web/fonts/.gitattributes'), 'utf8'), /^\* -text\s*$/m);
});

test('the style sheet gives the menu that font under a name of its own, and the page asks for the file before the style sheet needs it', () => {
	assert.match(css(), /@font-face\s*\{[^}]*font-family:\s*'Half-Life Menu'[^}]*url\(fonts\/FiraSans-Regular\.ttf\)/);
	assert.match(css(), /\.container[^{]*\{[^}]*font:[^;}]*'Half-Life Menu'/);
	assert.match(read('index.html'), /<link rel="preload" href="fonts\/FiraSans-Regular\.ttf" as="font" type="font\/ttf" crossorigin>/);
});

test('the HD background has a canvas of its own inside the menu, which is hidden until it is painted, and the older picture is behind it', () => {
	const html = read('index.html');
	assert.match(html, /<div class="container">\s*(?:<!--[^>]*-->\s*)?<canvas class="backdrop"><\/canvas>/);
	assert.match(css(), /\.container \.backdrop\s*\{[^}]*opacity:\s*0/);
	assert.match(css(), /\.container \.backdrop\.ready\s*\{[^}]*opacity:\s*1/);
	assert.match(css(), /html\s*\{[^}]*url\(images\/bg\.png\)/);
	assert.ok(fs.existsSync(path.join(wasm, 'web/images/bg.png')));
});

test('the glow of a button is the menu\'s: a light blur always, a heavy one while the cursor is on it, which fades out over half a second after it leaves', () => {
	const rules = css();
	assert.match(rules, /\.container \.menu button\s*\{[^}]*text-shadow:[^;}]+;[^}]*transition:\s*text-shadow 0?\.5s/);
	assert.match(rules, /\.container \.menu button:hover[^{]*\{[^}]*text-shadow:[^;}]*,[^;}]*,[^;}]+;[^}]*transition:\s*none/);
	assert.match(rules, /\.container \.menu button:active\s*\{[^}]*color:\s*#000/);
	assert.match(rules, /\.container \.menu button:disabled\s*\{[^}]*text-shadow:\s*none/);
});

test('the menu\'s colour is the game menu\'s own (uiPromptTextColor, 240 180 24), and the title is added to the background and not laid over it as a black box', () => {
	assert.match(css(), /\.container \.menu button\s*\{[^}]*color:\s*#f0b418/i);
	assert.match(css(), /\.container \.logo video\s*\{[^}]*mix-blend-mode:\s*screen/);
	// the film's black is 10 to 28, not 0: without the contrast the whole film would show as a lighter box on the background
	assert.match(css(), /\.container \.logo video\s*\{[^}]*filter:\s*contrast\(1\.[3-9]\d*\)/);
});

// the game's menu puts its buttons at the left edge of the window and its title in the middle of it, in units of the 4:3 picture that fits the window, from the top (mainui: Main.cpp
// VidInit hoffset 70 of 640, MovieBanner.cpp y 70): the page's menu does the same, so that it does not sit in a 4:3 box with the HD background around it. Nothing between the
// container and the title makes a stacking context (a transform would), or the title could not be blended with the background.
test('the menu is laid out from the window\'s top left in the units of the 4:3 picture, and nothing around the title isolates it from the background', () => {
	const rules = css();
	assert.match(rules, /\.container\s*\{[^}]*--u:\s*calc\(min\(100vw, 100vh \* 4 \/ 3\) \/ 640\)[^}]*width:\s*100%[^}]*height:\s*100%/);
	assert.match(rules, /\.container \.menu\s*\{[^}]*position:\s*absolute[^}]*left:\s*calc\(var\(--u\) \* 70\)/);
	assert.match(rules, /\.container \.logo\s*\{[^}]*left:\s*calc\(50% - var\(--u\) \* 320\)/);
	// (an entry that is too long for a narrow window wraps, and its lines start at the same edge)
	assert.match(rules, /\.container \.menu button\s*\{[^}]*text-align:\s*left/);
	for (const rule of [/\.container\s*\{[^}]*\}/.exec(rules)[0], /\.container \.logo\s*\{[^}]*\}/.exec(rules)[0]]) {
		assert.doesNotMatch(rule, /transform|opacity|isolation|z-index|filter|will-change/);
	}
});

test('the films of the intro are shown over the whole window, whole', () => {
	assert.match(css(), /\.container \.intro\s*\{[^}]*position:\s*fixed[^}]*object-fit:\s*contain/);
});
